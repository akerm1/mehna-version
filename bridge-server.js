#!/usr/bin/env node
/**
 * Bridge Server - Connects opencode to a web browser console
 * Uses only built-in Node.js modules (no external ws dependency)
 * Communication via HTTP with polling-based protocol
 * 
 * Usage:
 * 1. Run: node bridge-server.js
 * 2. Add the bookmarklet to your browser (see browser-bookmarklet.js)
 * 3. opencode can send commands via bridge-cli.js
 * 
 * Protocol:
 *   opencode -> bridge:   POST http://localhost:8080/command  {type, ...}
 *   bridge -> browser:    Bookmarklet polls GET http://localhost:8080/commands
 *   browser -> opencode:  Bookmarklet sends state to POST http://localhost:8080/state
 */

const http = require('http');
const url = require('url');
const fs = require('fs');

const PORT = process.env.BRIDGE_PORT || 8080;

// Store pending commands and connected browser identifiers
const pendingCommands = []; // queue of commands waiting for browsers
const connectedBrowsers = new Set(); // set of browser identifiers (URL hashes)

// Helper: create a simple ID for tracking
function makeId() { return 'c' + Math.random().toString(36).substr(2, 9); }

// Create HTTP server
const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname || '/';
  const method = req.method;
  
  // HEAD /commands - bookmarklet checks for new commands
  if (method === 'GET' && pathname === '/commands') {
    // Return the oldest pending command, or empty if none
    if (pendingCommands.length > 0) {
      const cmd = pendingCommands[0];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(cmd));
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ type: 'none', id: makeId() }));
    }
    return;
  }
  
  // POST /command - opencode sends a command
  if (method === 'POST' && pathname === '/command') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        // Add to pending queue for browsers to pick up
        data.id = data.id || makeId();
        pendingCommands.push(data);
        // Keep queue manageable (max 50 commands)
        if (pendingCommands.length > 50) { pendingCommands.shift(); }
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', id: data.id }));
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }
  
  // POST /state - browser sends page state back
  if (method === 'POST' && pathname === '/state') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        console.log('📊 Page state from browser:', data.type, ':', data.state?.url || data.state?.title);
        // Could forward to opencode via some mechanism
        // For now, just log it
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'received' }));
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }
  
  // GET / - simple status page
  if (method === 'GET' && pathname === '/' || pathname === '/status') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(`
Bridge Status:
  Port: ${PORT}
  Pending commands: ${pendingCommands.length}
  Connected browsers: ${connectedBrowsers.size}
  
Opencode usage:
  POST http://localhost:${PORT}/command  {type:"click",selector:"#elem"}
  POST http://localhost:${PORT}/command  {type:"type",selector:"#inp",text:"hello"}
  POST http://localhost:${PORT}/command  {type:"goto",url:"https://example.com"}
  POST http://localhost:${PORT}/command  {type:"eval",code:"document.title"}
  
Browser bookmarklet: Add browser-bookmarklet.js as a bookmark
    `);
    return;
  }
  
  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Bridge server running on port ${PORT}`);
  console.log();
  console.log('Protocol:');
  console.log('  opencode -> bridge:   POST http://localhost:' + PORT + '/command  {type, ...}');
  console.log('  bridge -> browser:    Bookmarklet polls GET http://localhost:' + PORT + '/commands');
  console.log('  browser -> opencode:  Bookmarklet sends state to POST http://localhost:' + PORT + '/state');
  console.log();
  console.log('Commands opencode can send:');
  console.log('  { type: "click", selector: "#element" }');
  console.log('  { type: "type", selector: "#input", text: "some text" }');
  console.log('  { type: "goto", url: "https://example.com" }');
  console.log('  { type: "eval", code: "document.title" }');
  console.log('  { type: "getState" } - request page state');
  console.log();
  console.log('To connect browser:');
  console.log('  1. Open your browser');
  console.log('  2. Add the bookmarklet from browser-bookmarklet.js (drag to bookmarks bar)');
  console.log('  3. opencode can now control the page');
  console.log();
  console.log('Example from opencode:');
  console.log('  node bridge-cli.js status');
  console.log('  node bridge-cli.js click "#submit-btn"');
  console.log('  node bridge-cli.js getState');
  console.log();
});

console.log('Bridge server starting on port ' + PORT + '...');
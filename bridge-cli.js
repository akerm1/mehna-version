#!/usr/bin/env node
/**
 * opencode-bridge-cli - Connect opencode to web console via bridge server
 * 
 * Usage examples:
 *   node bridge-cli.js status                    # Check bridge status
 *   node bridge-cli.js click "#element"         # Click element
 *   node bridge-cli.js type "#input" "text"     # Type text
 *   node bridge-cli.js goto "https://example.com" # Navigate
 *   node bridge-cli.js getState                  # Get page state
 *   node bridge-cli.js eval "document.title"    # Evaluate JS
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE = 'http://localhost:8080';
const PORT = 8080;

function makeRequest(cmd) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(cmd);
    const options = {
      hostname: 'localhost',
      port: PORT,
      path: '/command',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk.toString(); });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          resolve(body);
        }
      });
    });

    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function status() {
  try {
    const result = await makeRequest({ type: 'status' });
    console.log('Bridge status:', result);
  } catch (e) {
    console.error('Bridge not running or not connected. Start bridge-server.js first.');
  }
}

async function click(selector) {
  const result = await makeRequest({ type: 'click', selector });
  console.log('Click result:', result);
}

async function typeText(selector, text) {
  const result = await makeRequest({ type: 'type', selector, text });
  console.log('Type result:', result);
}

async function goto(url) {
  const result = await makeRequest({ type: 'goto', url });
  console.log('Navigate result:', result);
}

async function getState() {
  try {
    const result = await makeRequest({ type: 'getState' });
    console.log('Page state:');
    console.log('  URL:', result.state?.url);
    console.log('  Title:', result.state?.title);
    console.log('  Ready state:', result.state?.readyState);
  } catch (e) {
    console.error('Error getting state:', e.message);
  }
}

async function evalJS(code) {
  try {
    const result = await makeRequest({ type: 'eval', code });
    console.log('Eval result:', result.result ?? result);
  } catch (e) {
    console.error('Eval error:', e.message);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  switch (cmd) {
    case 'status':
      await status();
      break;
    case 'click':
      await click(args[1]);
      break;
    case 'type':
      await typeText(args[1], args[2]);
      break;
    case 'goto':
      await goto(args[1]);
      break;
    case 'getState':
      await getState();
      break;
    case 'eval':
      await evalJS(args[1]);
      break;
    default:
      console.log(`
Usage: node bridge-cli.js <command> [args]

Commands:
  status       - Check bridge connection status
  click <sel>  - Click CSS selector
  type <sel> <txt> - Type text into element
  goto <url>   - Navigate to URL
  getState     - Get current page state
  eval <code>  - Evaluate JavaScript

Examples:
  node bridge-cli.js status
  node bridge-cli.js click "#submit-btn"
  node bridge-cli.js type "#name" "John Doe"
  node bridge-cli.js goto "https://example.com"
  node bridge-cli.js getState
  node bridge-cli.js eval "document.title"
      `);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
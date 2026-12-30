/**
 * Browser Bookmarklet - Connects your web app to the opencode bridge server
 * Uses HTTP polling (no WebSocket dependency)
 * 
 * 1. Copy this code and create a new bookmark in your browser
 * 2. The bookmarklet will poll the bridge server for commands
 * 3. opencode can then control the page via bridge-cli.js
 */

(function() {
  // Configuration - match your bridge-server.js port
  const BASE_URL = 'http://localhost:8080';
  const POLL_INTERVAL = 1500; // ms
  
  // State tracking
  let lastCmdId = 0;
  let isInitialized = false;
  
  // Poll for commands from the bridge server
  function pollCommands() {
    fetch(`${BASE_URL}/commands`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' }
    })
    .then(resp => resp.json())
    .then(data => {
      if (data && data.type && data.id > lastCmdId) {
        lastCmdId = data.id;
        executeCommand(data);
      }
      // Poll again
      setTimeout(pollCommands, POLL_INTERVAL);
    })
    .catch(err => {
      // Server might not be ready yet, retry
      setTimeout(pollCommands, POLL_INTERVAL);
    });
  }
  
  // Execute a command received from the bridge
  function executeCommand(cmd) {
    const { type, selector, value, args } = cmd;
    try {
      switch (type) {
        case 'click':
          const elClick = document.querySelector(selector);
          if (elClick) { elClick.click(); }
          break;
        case 'type':
          const elType = document.querySelector(selector);
          if (elType) { 
            elType.value = value || '';
            elType.dispatchEvent(new Event('input', { bubbles: true }));
            elType.dispatchEvent(new Event('change', { bubbles: true }));
          }
          break;
        case 'goto':
          window.location.href = value || '';
          break;
        case 'eval':
          try { 
            const result = eval(value || ''); 
            // Could send result back, but we'll just log
            console.log('Eval result:', result); 
          } catch(e) { console.error('Eval error:', e); }
          break;
        case 'getState':
          sendStateToBridge();
          break;
        default:
          console.log('Unknown command type:', type);
      }
    } catch (e) {
      console.error('Command execution error:', e);
    }
  }
  
  // Send current page state to the bridge server
  function sendStateToBridge() {
    const state = {
      url: window.location.href,
      title: document.title,
      pathname: window.location.pathname,
      hostname: window.location.hostname,
      readyState: document.readyState,
      selectorCount: document.querySelectorAll('*').length,
      timestamp: Date.now()
    };
    
    fetch(`${BASE_URL}/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'state', state })
    })
    .catch(err => console.error('Failed to send state:', err));
  }
  
  // Initialize when the bookmarklet loads
  function init() {
    if (isInitialized) return;
    isInitialized = true;
    
    // Immediately send initial state
    sendStateToBridge();
    
    // Start polling for commands
    pollCommands();
    
    // Also listen for manual commands via window.opencodeBridge
    window.opencodeBridge = {
      click: function(selector) {
        return fetch(`${BASE_URL}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'click', selector, id: Date.now() })
        });
      },
      
      type: function(selector, text) {
        return fetch(`${BASE_URL}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'type', selector, text, id: Date.now() })
        });
      },
      
      goto: function(url) {
        window.location.href = url;
        return fetch(`${BASE_URL}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'goto', url, id: Date.now() })
        });
      },
      
      eval: function(code) {
        return fetch(`${BASE_URL}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'eval', code, id: Date.now() })
        });
      },
      
      getState: function() {
        return fetch(`${BASE_URL}/state`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'getState' })
        });
      }
    };
    
    console.log('Opencode bridge bookmarklet active. Use window.opencodeBridge.* commands.');
  }
  
  // Auto-initialize after a short delay
  setTimeout(init, 500);
})();
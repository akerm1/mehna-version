# opencode + Web Console Bridge - Quick Start Guide

This setup lets your opencode agent control a web browser/console and read page state, in addition to its normal shell/filesystem access.

## Files Created

1. **`bridge-server.js`** - Node.js HTTP bridge server (runs in terminal)
2. **`browser-bookmarklet.js`** - JavaScript bookmarklet (add to browser)
3. **`bridge-cli.js`** - Simple CLI tool for opencode to send commands

## How It Works

```
┌─────────────────┐      HTTP POST        ┌────────────────────┐
│   opencode      │ ──────────────────→ │  bridge-server.js  │
│  (terminal)     │  {type:"click",...}   │  (port 8080)       │
└─────────────────┘                      └────────────────────┘
          │                                  ▲
          │                                  │
          │ GET /commands                      │ POST /state
          ▼                                  │  {state:...}
┌─────────────────┐                  ┌────────────────────┐
│  browser        │  ←─←←←←←←←←←←←←←←←←←─│  bookmarklet.js    │
│  (web app)      │  Polled every ~1.5s      │  (bookmark)       │
└─────────────────┘                  └────────────────────┘
```

## Setup Instructions

### 1. Start the bridge server
```bash
node bridge-server.js
```

You should see:
```
Bridge server running on port 8080

Protocol:
  opencode -> bridge:   POST http://localhost:8080/command  {type, ...}
  bridge -> browser:    Bookmarklet polls GET http://localhost:8080/commands
  browser -> opencode:  Bookmarklet sends state to POST http://localhost:8080/state

Commands opencode can send: ...
To connect browser:
  1. Open your browser
  2. Add the bookmarklet from browser-bookmarklet.js (drag to bookmarks bar)
  3. opencode can now control the page
```

### 2. Add the bookmarklet to your browser
1. Drag `browser-bookmarklet.js` to your bookmarks bar (or create a new bookmark and paste the code)
2. Click the bookmarklet when on any web page/web console
3. You'll see "🔗 Opencode Bridge" indicator appear (optional UI)

### 3. Use opencode to control the page

From opencode, use `bridge-cli.js`:

```bash
# Check if bridge is running and browser is connected
node bridge-cli.js status

# Click an element
node bridge-cli.js click "#submit-btn"

# Type text into a field
node bridge-cli.js type "#username" "john_doe"

# Navigate to a new page
node bridge-cli.js goto "https://example.com"

# Get current page state (URL, title, DOM info)
node bridge-cli.js getState

# Evaluate JavaScript in the page context
node bridge-cli.js eval "document.title"
```

## Example Use Cases

### Automate form filling:
```bash
node bridge-cli.js type "#username" "johndoe"
node bridge-cli.js type "#password" "s3cr3t"
node bridge-cli.js click "#login-btn"
```

### Read page context for opencode:
```bash
node bridge-cli.js getState
# Output: URL, title, readyState, number of elements, etc.
```

### Navigate and inspect:
```bash
node bridge-cli.js goto "https://your-web-app.com"
node bridge-cli.js click "#some-interactive-element"
node bridge-cli.js eval "document.querySelector('h1').textContent"
```

## How It Integrates with the SamtexChabet POS

The POS app runs from `index.html` locally. You can use this bridge with it:

```bash
# Start the bridge
node bridge-server.js

# Add the bookmarklet, click it while on the POS app

# Now opencode can interact with the POS:
node bridge-cli.js click "#manual-barcode"  # Focus barcode input
node bridge-cli.js type "#manual-barcode" "123456789"  # Type a code
node bridge-cli.js click "#btn-manual-scan"  # "Add" it
node bridge-cli.js getState  # Read current cart state, etc.
```

## Technical Notes

- **Port**: Default 8080, configurable via `BRIDGE_PORT` env var
- **Protocol**: HTTP polling (no WebSocket dependencies - uses only built-in Node.js modules)
- **Browser support**: Chrome, Edge, Firefox, Safari (all modern browsers)
- **Security**: Bridge only listens on `localhost` - only processes commands from the same machine
- **No external dependencies**: Both server and bookmarklet use only standard JavaScript APIs

## Troubleshooting

- **"Bridge not running"**: Start `node bridge-server.js` first
- **"Bookmarklet not connecting"**: Make sure the bridge server is running, then click the bookmarklet again
- **Commands not executing**: Ensure the browser bookmarklet is active (clicked) on the target page
- **CORS issues**: The bridge only accepts connections from `localhost` - this is by design

## Customization

- Change the port: `BRIDGE_PORT=9090 node bridge-server.js`
- Change poll interval: Edit `POLL_INTERVAL` in `browser-bookmarklet.js` (default 1500ms)
- Add more command types: Extend the `switch` in `browser-bookmarklet.js` and `bridge-cli.js`
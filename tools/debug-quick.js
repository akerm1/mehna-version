// Debug test for quick boxes rendering
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = process.cwd();

// Create sandbox identically to test-harness
function makeSandbox() {
  const elements = {};
  const documentStub = {
    readyState: 'loading', hidden: false, head: { id: 'head', tagName: 'HEAD' },
    body: { id: 'body', tagName: 'BODY', innerHTML: '', dataset: {}, classList: { add:()=>{}, contains:()=>false }, children: [], parentNode: null },
    getElementById(id) { if (!elements[id]) elements[id] = { id, tagName: 'DIV', innerHTML: '', dataset: {}, style: {}, classList: { add:()=>{}, contains:()=>false }, children: [], parentNode: null }; return elements[id]; },
    querySelector() { return null; }, querySelectorAll() { return []; },
    createElement(t) { const el = { id: '', tagName: t, innerHTML: '', dataset: {}, style: {}, classList: { add:()=>{}, contains:()=>false }, children: [], parentNode: null }; el.tagName = t.toUpperCase(); return el; },
    createTextNode(t) { return { textContent: t }; },
    createEvent() { return { dataTransfer: null }; },
    execCommand() {},
    addEventListener:()=>{}, removeEventListener:(){}, dispatchEvent:()=>{ return true; },
    cloneNode:()=> makeElement('div'), remove:()=>{}, focus:()=>{}, select:()=>{}, blur:()=>{}, scrollIntoView:()=>{}, click:()=>{},
    closest:()=> null, requestFullscreen:()=>{},
    set selectionStart(v) { }, get selectionStart() { return 0; },
    set selectionEnd(v) { }, get selectionEnd() { return 0; },
  };
  const windowStub = {
    document: documentStub, addEventListener:()=>{}, removeEventListener:()=>{},
    devicePixelRatio: 1, getComputedStyle:()=>({ getPropertyValue:()=>'' }),
    innerWidth: 1024, innerHeight: 768, location: { href: '' },
    localStorage: {}, sessionStorage: {},
    requestAnimationFrame: cb => setTimeout(cb, 0),
    URL: { createObjectURL:()=> 'blob:x', revokeObjectURL:()=>{} },
    Blob: function() {}, FileReader: function() { this.readAsDataURL = ()=>{}; this.readAsText =()=>{}; },
    matchMedia: ()=>({ matches: false, addEventListener:()=>{} }),
  };
  windowStub.window = windowStub;
  const sandbox = { window: windowStub, document: documentStub, navigator: { userAgent: 'smoke' }, console, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math, JSON, Object, Array, String, Number, Boolean, parseInt, parseFloat, isNaN, isFinite, Promise, Map, Set, RegExp, Error, Event: function(){} , Symbol, Proxy, Reflect, TextEncoder: function(){ this.encode = s=>{ const b=[]; for(let i=0; s.length; i++) b.push(s.charCodeAt(i)&0xff); return b; }; }, TextDecoder: function(){}, Uint8Array, Float32Array, ArrayBuffer, requestAnimationFrame: cb=>setTimeout(cb,0), performance: { now:()=>Date.now(), mark:()=>{}, measure:()=>{} }, location: { href: '' }, queueMicrotask: fn=>Promise.resolve().then(fn), localStorage: null, sessionStorage: null, crypto: { getRandomValues: arr=>{ for(let i=0; i<arr.length; i++) arr[i]=Math.floor(Math.random()*256); return arr; } }, AudioContext: function(){ return { state:'running', currentTime:0, destination:{}, createOscillator:()=>({type:'', frequency:{value:0}, connect:()=>{}, start:()=>{}, stop:()=>{} }, createGain:()=>({ gain:{value:0, setValueAtTime:()=>{}, exponentialRampToValueAtTime:()=>{} }, connect:(){} }) }; }, indexedDB: { open:()=>{ const req={}; req.onsuccess=null; req.onerror=null; req.onupgradeneeded=null; setTimeout(()=>{ if(req.onsuccess) req.onsuccess(); },0); return req; } } };
  sandbox.globalThis = sandbox; sandbox.self = sandbox; sandbox.top = sandbox; sandbox.window = windowStub; sandbox.document = documentStub; sandbox.localStorage = windowStub.localStorage; sandbox.sessionStorage = windowStub.sessionStorage; return sandbox;
}

const sandbox = makeSandbox();
const ctx = vm.createContext(sandbox);

// Load quick-boxes.js
const qbPath = path.join(DIR, 'js', 'cart', 'quick-boxes.js');
console.log('Loading:', qbPath);
vm.runInContext(fs.readFileSync(qbPath, 'utf8'), ctx, { filename: qbPath });

// Set up settings and products
ctx.settings = {
  quickBoxesEnabled: true,
  quickBoxesModern: true,
  quickBoxesShowImage: true,
  quickBoxesShowName: true,
  quickBoxesShowPrice: true,
};
ctx.window._productsCache = [{ barcode: 'TEST001', name: 'Test Product', price: 100, stock: 10 }];

console.log('Settings set, products set');

// Init and render
if (ctx.window.initQuickBoxes) {
  console.log('Calling initQuickBoxes...');
  ctx.window.initQuickBoxes();
  console.log('After initQuickBoxes:');
  const row = document.getElementById('quick-boxes-row');
  console.log('row exists:', !!row);
  if (row) console.log('row innerHTML length:', row.innerHTML.length);
  console.log('row innerHTML start:', row.innerHTML.substring(0, min(200, row.innerHTML.length)));
} else {
  console.log('initQuickBoxes not found');
}

// Also try renderQuickBoxes directly
if (ctx.window.renderQuickBoxes) {
  console.log('Calling renderQuickBoxes...');
  ctx.window.renderQuickBoxes().then(() => {
    const row = document.getElementById('quick-boxes-row');
    console.log('After renderQuickBoxes:');
    if (row) {
      console.log('row innerHTML length:', row.innerHTML.length);
      console.log('row innerHTML start:', row.innerHTML.substring(0, min(200, row.innerHTML.length)));
    } else {
      console.log('row is null after render');
    }
  }).catch(e => console.error('renderQuickBoxes error:', e));
}

// Helper
function min(a,b) { return a < b ? a : b; }
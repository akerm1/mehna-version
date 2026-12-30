#!/usr/bin/env node
// ============================================================
// i18n-inventory.js — read-only audit for the Arabic i18n work
// Usage: node tools/i18n-inventory.js
//
// Scans index.html, js/**/*.js, electron/*.js (and tools/ separately)
// and counts user-visible strings per file:
//   - hardcoded : French/Latin UI text that is NOT in the dictionary
//   - keyed     : dictionary references (t('key') / data-i18n*)
//   - dev/log   : console.* messages (not user-visible)
// Output: table on stdout + full list in qa/i18n-inventory.json
// NOTE: heuristic. obfuscated files keep strings as literals (\xNN escapes),
// so they are decoded and classified like normal strings.
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const OUT_JSON = path.join(ROOT, 'qa', 'i18n-inventory.json');

const ACCENT = /[àâäçéèêëîïôöùûüÿœæÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆ’«»]/;
const LETTER = /[A-Za-zÀ-ÖØ-öø-ÿ]/;
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;

const HTML_ATTRS = new Set([
  'placeholder', 'title', 'aria-label', 'alt', 'aria-description',
  'data-tooltip', 'data-title', 'data-confirm', 'data-placeholder',
]);
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const KEY_NAMES = new Set(['Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift', 'Control', 'Alt', 'CapsLock', 'Home', 'End', 'PageUp', 'PageDown', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12']);
const CSSISH = /gradient\(|rgba?\(|cubic-bezier|sans-serif|monospace|\b\d+(?:\.\d+)?px\b|#[0-9a-fA-F]{3,8}|var\(--/i;
const DICT_FILE = 'js/core/language-data.js';

function decodeEscapes(raw) {
  return raw.replace(/\\(x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|[nrtbfv0'"\\/])/g, (m, g) => {
    if (g[0] === 'x') return String.fromCharCode(parseInt(g.slice(1), 16));
    if (g[0] === 'u') {
      const hex = g[1] === '{' ? g.slice(2, -1) : g.slice(1);
      return String.fromCodePoint(parseInt(hex, 16));
    }
    const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0', '\\': '\\', "'": "'", '"': '"', '/': '/' };
    return map[g] !== undefined ? map[g] : g;
  });
}

// ---------- shared classifier ----------
function isCandidate(text) {
  const v = String(text).replace(/\s+/g, ' ').trim();
  if (!v || v.length < 2) return false;
  if (!LETTER.test(v)) return false;                 // no Latin letters => no French UI text
  if (!/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(v)) return false;
  if (/^https?:\/\/|^mailto:|^data:|^blob:|^file:/i.test(v)) return false;
  if (/^[#.@\[>]/.test(v)) return false;             // selector
  if (/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/.test(v)) return false; // dotted key
  if (/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(v)) return false;            // kebab key/class
  if (/[{};]\s*$/.test(v) && !ACCENT.test(v)) return false;
  if (/^[0-9A-Z\/\-.:%, ]+$/.test(v)) return false;  // date masks, codes
  if (/^(fr|ar|en)(-[A-Z]{2})?$/.test(v)) return false;
  if (/^(numeric|long|short|2-digit|button|submit|text|number|email|tel|password|checkbox|hidden|file|date|time|search|reset)$/.test(v)) return false;
  if (v === 'use strict' || KEY_NAMES.has(v)) return false;
  if (CSSISH.test(v)) return false;
  const hasSpace = /\s/.test(v);
  if (!hasSpace) {
    // single token: keep only accented/emoji tokens or Capitalized words (labels)
    if (ACCENT.test(v) || EMOJI.test(v) || /^[A-ZÀ-Ý][a-zà-öø-ÿ]+$/.test(v)) return true;
    return false;
  }
  return true;
}

// ---------- HTML fragment extraction ----------
// Stack-based so text inside an element that has data-i18n is counted as
// keyed (it is replaced at runtime), not as hardcoded.
function htmlUnits(markup) {
  const units = [];
  const src = markup
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<!DOCTYPE[^>]*>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ');
  const tokenRe = /<\/?\s*([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/g;
  const stack = [];
  let m;
  while ((m = tokenRe.exec(src))) {
    const rawTag = m[0];
    if (m[3] !== undefined) {
      const text = m[3].replace(/&nbsp;/g, ' ').trim();
      if (!text) continue;
      const inKeyed = stack.some(s => s.keyedText);
      if (inKeyed) { units.push({ kind: 'html-keyed-text', text }); continue; }
      units.push({ kind: 'html-text', text });
      continue;
    }
    if (/^<!/.test(rawTag)) continue;
    const tagName = m[1].toLowerCase();
    const attrs = m[2] || '';
    if (rawTag.startsWith('</')) {
      for (let k = stack.length - 1; k >= 0; k--) { if (stack[k].tag === tagName) { stack.length = k; break; } }
      continue;
    }
    const hasI18nText = /\bdata-i18n\s*=/.test(attrs);
    // attributes
    const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;
    let a;
    while ((a = attrRe.exec(attrs))) {
      const name = a[1].toLowerCase();
      const val = a[2];
      if (HTML_ATTRS.has(name) || (name === 'value' && (tagName === 'button' || tagName === 'input'))) {
        if (name === 'value' && tagName === 'input' && !/type\s*=\s*"(submit|button)"/i.test(attrs)) continue;
        const keyedAttr = name === 'placeholder' ? 'data-i18n-placeholder' : name === 'title' ? 'data-i18n-title' : null;
        const keyed = keyedAttr && new RegExp('\\b' + keyedAttr + '\\s*=').test(attrs);
        // aria-label -> data-i18n-aria-label (not currently used, treat as hardcoded)
        if (val && val.trim()) units.push({ kind: (keyed ? 'html-keyed-attr:' : 'html-attr:') + name, text: val });
      }
      if (/^on[a-z]+$/.test(name)) {
        const q = /'([^']*)'|"([^"]*)"/g; let s;
        while ((s = q.exec(val))) {
          const t = s[1] !== undefined ? s[1] : s[2];
          if (t && t.trim()) units.push({ kind: 'inline-js', text: t });
        }
      }
    }
    if (VOID_TAGS.has(tagName)) continue;
    const selfClose = /\/\s*$/.test(attrs) || rawTag.endsWith('/>');
    if (selfClose) continue;
    stack.push({ tag: tagName, keyedText: hasI18nText });
  }
  return units;
}

// ---------- JS string extraction ----------
function extractStrings(src) {
  const out = [];
  const n = src.length;
  let i = 0;
  let prevSig = '';
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; let j = i + 1; let raw = '';
      while (j < n) {
        const d = src[j];
        if (d === '\\') { raw += d + (src[j + 1] || ''); j += 2; continue; }
        if (d === q) break;
        raw += d; j++;
      }
      const start = i, end = j + 1;
      let k = end; while (k < n && /\s/.test(src[k])) k++;
      let b = start - 1; while (b >= 0 && /\s/.test(src[b])) b--;
      const isProp = src[b] === '[' && src[k] === ']';
      const isKey = src[k] === ':' && (src[b] === '{' || src[b] === ',');
      const before = src.slice(Math.max(0, start - 48), start);
      if (!isProp && !isKey) out.push({ raw, value: decodeEscapes(raw), ctx: before, quote: q });
      i = end; prevSig = q; continue;
    }
    if (c === '/' && /[(,=:[!&|?{};+\-*%^~<>]|^$/.test(prevSig)) {
      let j = i + 1, inClass = false;
      while (j < n) {
        const d = src[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '[') inClass = true; else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) break;
        else if (d === '\n') break;
        j++;
      }
      i = j + 1; prevSig = '/'; continue;
    }
    if (!/\s/.test(c)) prevSig = c;
    i++;
  }
  return out;
}

function isDevCtx(ctx) {
  return /console\s*(?:\.\s*(?:log|warn|error|info|debug)\s*\(|\[\s*['"](?:log|warn|error|info|debug)['"]\s*\]\s*\()\s*$/.test(ctx);
}
function isTCall(ctx) {
  return /(^|[^\w$.])t\s*\(\s*$/.test(ctx);
}

// ---------- file scanners ----------
function scanHtml(file) {
  const src = fs.readFileSync(file, 'utf8');
  const units = htmlUnits(src);
  const res = { file, hardcoded: [], keyedAttrs: 0, keyedText: 0, dev: [] };
  for (const u of units) {
    if (u.kind.startsWith('html-keyed')) continue;
    if (isCandidate(u.text)) res.hardcoded.push({ kind: u.kind, text: u.text.trim(), where: 'html' });
  }
  res.keyedText = (src.match(/data-i18n\s*=/g) || []).length;
  res.keyedAttrs = (src.match(/data-i18n-(?:placeholder|title|aria-label)\s*=/g) || []).length;
  return res;
}

function scanJs(file) {
  if (rel(file) === DICT_FILE) return scanDictionary(file);
  const src = fs.readFileSync(file, 'utf8');
  const strs = extractStrings(src);
  const res = { file, hardcoded: [], keyed: 0, dev: [], usedKeys: new Set() };
  for (const s of strs) {
    if (isTCall(s.ctx)) { res.keyed++; res.usedKeys.add(s.value); continue; }
    if (isDevCtx(s.ctx)) {
      if (LETTER.test(s.value) && /\s/.test(s.value)) res.dev.push(s.value.trim());
      continue;
    }
    const val = s.value;
    if (/<[a-zA-Z][^>]*>/.test(val)) {
      for (const u of htmlUnits(val)) {
        if (isCandidate(u.text)) res.hardcoded.push({ kind: u.kind, text: u.text.trim(), where: 'js-html' });
      }
      continue;
    }
    if (isCandidate(val)) res.hardcoded.push({ kind: 'js-string', text: val.trim(), where: 'js' });
  }
  return res;
}

function scanDictionary(file) {
  // The dictionary itself is not "hardcoded text"; just report its size.
  const src = fs.readFileSync(file, 'utf8');
  let keys = 0, leaked = 0;
  try {
    const vm = require('vm');
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(src + ';this.__t=translations;', ctx, { timeout: 2000 });
    const t = ctx.__t;
    keys = Object.keys(t.fr || {}).length;
    leaked = Object.keys(t).filter(k => k !== 'fr').length;
  } catch (e) { /* ignore */ }
  return { file, hardcoded: [], keyed: 0, dev: [], dictFrKeys: keys, dictLeakedKeys: leaked };
}

function walk(dir, ext) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, ext));
    else if (e.name.endsWith(ext)) out.push(p);
  }
  return out;
}

const rel = p => path.relative(ROOT, p).replace(/\\/g, '/');

const results = [];
results.push(scanHtml(path.join(ROOT, 'index.html')));
for (const f of walk(path.join(ROOT, 'js'), '.js').sort()) results.push(scanJs(f));
for (const f of ['electron/main.js', 'electron/preload.js']) results.push(scanJs(path.join(ROOT, f)));
const toolResults = [];
for (const f of [path.join(ROOT, 'tools/index.html')].filter(fs.existsSync)) toolResults.push(scanHtml(f));
for (const f of walk(path.join(ROOT, 'tools'), '.js').sort()) toolResults.push(scanJs(f));

// ---------- report ----------
function summarize(list) {
  const rows = list.map(r => {
    const texts = r.hardcoded.map(h => h.text);
    const uniq = new Set(texts);
    return {
      file: rel(r.file),
      hardcoded: texts.length,
      unique: uniq.size,
      keyed: (r.keyed || 0) + (r.keyedText || 0) + (r.keyedAttrs || 0),
      dev: r.dev ? r.dev.length : 0,
      samples: [...uniq].slice(0, 8),
      note: r.dictFrKeys !== undefined ? ('DICTIONARY: ' + r.dictFrKeys + ' fr keys + ' + r.dictLeakedKeys + ' leaked top-level keys') : '',
    };
  }).sort((a, b) => b.hardcoded - a.hardcoded || a.file.localeCompare(b.file));
  return rows;
}

const rows = summarize(results);
const toolRows = summarize(toolResults);

const pad = (s, n) => String(s).padEnd(n);
const padL = (s, n) => String(s).padStart(n);

console.log('=== VOLLAR POS — i18n INVENTORY (read-only audit) ===\n');
console.log(pad('file', 46) + padL('hard', 7) + padL('uniq', 7) + padL('keyed', 7) + padL('log', 6) + '  note');
console.log('-'.repeat(80));
for (const r of rows) console.log(pad(r.file, 46) + padL(r.hardcoded, 7) + padL(r.unique, 7) + padL(r.keyed, 7) + padL(r.dev, 6) + (r.note ? '  ' + r.note : ''));
console.log('-'.repeat(80));
const totals = rows.reduce((a, r) => ({ hardcoded: a.hardcoded + r.hardcoded, unique: a.unique + r.unique, keyed: a.keyed + r.keyed, dev: a.dev + r.dev }), { hardcoded: 0, unique: 0, keyed: 0, dev: 0 });
console.log(pad('TOTAL app (' + rows.length + ' files)', 46) + padL(totals.hardcoded, 7) + padL(totals.unique, 7) + padL(totals.keyed, 7) + padL(totals.dev, 6));

console.log('\n--- internal tools (tools/, NOT shipped in the installer) ---');
for (const r of toolRows) console.log(pad(r.file, 46) + padL(r.hardcoded, 7) + padL(r.unique, 7) + padL(r.keyed, 7) + padL(r.dev, 6));

// per-folder totals
const folders = {};
for (const r of rows) {
  const parts = r.file.split('/');
  const key = parts.length === 1 ? '(root)' : parts.slice(0, parts.length - 1).join('/');
  folders[key] = folders[key] || { files: 0, hardcoded: 0, unique: 0, keyed: 0 };
  folders[key].files++; folders[key].hardcoded += r.hardcoded; folders[key].unique += r.unique; folders[key].keyed += r.keyed;
}
console.log('\n--- per folder ---');
console.log(pad('folder', 34) + padL('files', 6) + padL('hard', 7) + padL('uniq', 7) + padL('keyed', 7));
for (const [k, v] of Object.entries(folders).sort((a, b) => b[1].hardcoded - a[1].hardcoded)) {
  console.log(pad(k, 34) + padL(v.files, 6) + padL(v.hardcoded, 7) + padL(v.unique, 7) + padL(v.keyed, 7));
}

// all unique hardcoded strings
const allTexts = new Map();
for (const r of results) for (const h of r.hardcoded) allTexts.set(h.text, (allTexts.get(h.text) || 0) + 1);
console.log('\nTotal occurrences: ' + totals.hardcoded + ' | distinct strings: ' + allTexts.size);

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify({
  generatedAt: new Date().toISOString(),
  totals,
  files: rows.map(r => {
    const raw = results.find(x => rel(x.file) === r.file);
    return { ...r, samples: undefined, strings: raw.hardcoded.map(h => ({ kind: h.kind, text: h.text })) };
  }),
  tools: toolRows.map(r => ({ ...r })),
  distinct: [...allTexts.entries()].sort((a, b) => b[1] - a[1]).map(([text, count]) => ({ text, count })),
}, null, 2));
console.log('Full list written to ' + rel(OUT_JSON));

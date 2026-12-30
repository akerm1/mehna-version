'use strict';
// Step 3 codemod: replace hardcoded French UI strings with t('key') / data-i18n.
// Reads tools/i18n-step3/catalog.json (text -> {key, ar}). Idempotent.
const fs = require('fs');
const path = require('path');
const catalog = require('./i18n-step3/catalog.json');

const norm = s => String(s).replace(/\s+/g, ' ').trim();
const lookup = text => catalog[norm(text)] || null;
const jsStr = s => JSON.stringify(s);

// ---------- JS string scanner ----------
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
function extractStrings(src) {
  const out = [];
  const n = src.length;
  let i = 0, prevSig = '';
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; let j = i + 1, raw = '', hasExpr = false;
      while (j < n) {
        const d = src[j];
        if (d === '\\') { raw += d + (src[j + 1] || ''); j += 2; continue; }
        if (q === '`' && d === '$' && src[j + 1] === '{') {
          hasExpr = true;
          let depth = 1; j += 2;
          while (j < n && depth > 0) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
          raw += '${}'; continue;
        }
        if (d === q) break;
        raw += d; j++;
      }
      const start = i, end = j + 1;
      let k = end; while (k < n && /\s/.test(src[k])) k++;
      let b = start - 1; while (b >= 0 && /\s/.test(src[b])) b--;
      const isProp = src[b] === '[' && src[k] === ']';
      const isKey = src[k] === ':' && (src[b] === '{' || src[b] === ',');
      const before = src.slice(Math.max(0, start - 48), start);
      const after = src.slice(Math.min(n, end), end + 24);
      if (!isProp && !isKey) out.push({ raw, value: decodeEscapes(raw), ctx: before, after, quote: q, start, end, hasExpr });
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
function isDevCtx(ctx) { return /console\s*(?:\.\s*(?:log|warn|error|info|debug)\s*\(|\[\s*['"](?:log|warn|error|info|debug)['"]\s*\]\s*\()\s*$/.test(ctx); }
function isTCall(ctx) { return /(^|[^\w$.])t\s*\(\s*$/.test(ctx); }
function isLogicCtx(before, after) {
  if (/(?:===?|!==?|<=|>=)\s*$/.test(before)) return true;
  if (/^\s*(?:===?|!==?|<=|>=)/.test(after)) return true;
  if (/(?:case|typeof|delete|in|instanceof)\s*$/.test(before)) return true;
  if (/\.(?:includes|indexOf|startsWith|endsWith|match|test|querySelector|querySelectorAll|getElementById|closest)\s*\(\s*$/.test(before)) return true;
  if (/(?:classList|className)\s*[!=]==?\s*$/.test(before)) return true;
  return false;
}

// ---------- HTML span finder inside a decoded JS string ----------
function htmlSpans(markup) {
  const spans = [];
  const tokenRe = /<\/?\s*([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(markup))) {
    if (m[3] !== undefined) {
      const raw = m[3];
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const lead = raw.indexOf(trimmed);
      spans.push({ start: m.index + lead, end: m.index + lead + trimmed.length, text: trimmed, kind: 'text' });
      continue;
    }
    if (/^<\//.test(m[0])) continue;
    const tagName = m[1].toLowerCase();
    const attrs = m[2] || '';
    const attrsBase = m.index + m[0].indexOf(attrs);
    const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;
    let a;
    while ((a = attrRe.exec(attrs))) {
      const name = a[1].toLowerCase();
      if (['placeholder', 'title', 'aria-label', 'alt'].includes(name)) {
        const val = a[2];
        if (!val.trim()) continue;
        const valStartInMatch = a.index + a[0].indexOf('"') + 1;
        const lead = val.indexOf(val.trim());
        spans.push({ start: attrsBase + valStartInMatch + lead, end: attrsBase + valStartInMatch + lead + val.trim().length, text: val.trim(), kind: name });
      }
    }
  }
  return spans;
}

function fragmentSpans(markup) {
  const out = [];
  for (const a of markup.matchAll(/(?:placeholder|title|aria-label|alt)="([^"]+)"/g)) {
    const val = a[1];
    const lead = val.length - val.trimStart().length;
    const core = val.trim();
    if (!core) continue;
    const start = a.index + a[0].indexOf('"') + 1 + lead;
    out.push({ start, end: start + core.length, text: core, kind: 'frag-attr' });
  }
  for (const t of markup.matchAll(/>([^<>]+)(?=<|$)/g)) {
    const val = t[1];
    const lead = val.length - val.trimStart().length;
    const core = val.trim();
    if (!core) continue;
    const start = t.index + 1 + lead;
    out.push({ start, end: start + core.length, text: core, kind: 'frag-text' });
  }
  return out;
}
function transformLiteral(s) {
  const value = s.value;
  const before = s.ctx, after = s.after;
  if (s.hasExpr && s.quote === '`') return null; // handled later if needed
  const rawSpans = /<[a-zA-Z][^>]*>/.test(value) ? htmlSpans(value) : [];
  const allSpans = rawSpans.concat(fragmentSpans(value));
  const spans = allSpans
    .map(sp => ({ ...sp, entry: lookup(sp.text) }))
    .filter(sp => sp.entry && sp.end > sp.start)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  if (spans.length) {
    // drop overlaps
    const clean = [];
    let last = 0;
    for (const sp of spans) { if (sp.start < last) continue; clean.push(sp); last = sp.end; }
    const parts = [];
    let pos = 0;
    for (const sp of clean) {
      if (sp.start > pos) parts.push(jsStr(value.slice(pos, sp.start)));
      parts.push(`t(${jsStr(sp.entry.key)})`);
      pos = sp.end;
    }
    if (pos < value.length) parts.push(jsStr(value.slice(pos)));
    return '(' + parts.join(' + ') + ')';
  }
  if (/<[a-zA-Z][^>]*>/.test(value)) return null;
  if (isLogicCtx(before, after)) return null;
  const entry = lookup(value);
  if (!entry) return null;
  const lead = (value.match(/^\s*/) || [''])[0];
  const trail = (value.match(/\s*$/) || [''])[0];
  const parts = [];
  if (lead) parts.push(jsStr(lead));
  parts.push(`t(${jsStr(entry.key)})`);
  if (trail) parts.push(jsStr(trail));
  return parts.length === 1 ? parts[0] : '(' + parts.join(' + ') + ')';
}

function applyJs(file) {
  const src = fs.readFileSync(file, 'utf8');
  const toks = extractStrings(src);
  const edits = [];
  for (const s of toks) {
    if (isTCall(s.ctx) || isDevCtx(s.ctx)) continue;
    const rep = transformLiteral(s);
    if (rep !== null && rep !== src.slice(s.start, s.end)) edits.push({ start: s.start, end: s.end, rep });
  }
  if (!edits.length) return { file, edits: 0 };
  edits.sort((a, b) => b.start - a.start);
  let out = src;
  for (const e of edits) out = out.slice(0, e.start) + e.rep + out.slice(e.end);
  fs.writeFileSync(file, out);
  return { file, edits: edits.length };
}

// ---------- index.html transformer ----------
function applyHtml(file) {
  const src = fs.readFileSync(file, 'utf8');
  const tokens = [];
  const re = /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/\s*([a-zA-Z][\w-]*)\s*>|<\s*([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[0].startsWith('<!--') || m[0].startsWith('<!')) continue;
    if (m[1]) tokens.push({ type: 'close', tag: m[1].toLowerCase(), start: m.index, end: re.lastIndex });
    else if (m[2]) tokens.push({ type: 'open', tag: m[2].toLowerCase(), attrs: m[3] || '', selfClose: !!m[4] || /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(m[2].toLowerCase()), start: m.index, end: re.lastIndex, text: m[0] });
    else if (m[5] !== undefined) tokens.push({ type: 'text', text: m[5], start: m.index, end: re.lastIndex });
  }
  const edits = [];
  const stack = [];
  const SKIP = new Set(['html', 'head', 'script', 'style', 'title']);
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  for (const tok of tokens) {
    if (tok.type === 'open') {
      if (VOID.has(tok.tag) || tok.selfClose) {
        if (stack.length) stack[stack.length - 1].children.push({ tag: tok.tag });
        addAttrEdits(tok, edits);
        continue;
      }
      const el = { tag: tok.tag, open: tok, children: [], textChildren: [], keyed: /\bdata-i18n\s*=/.test(tok.attrs || '') };
      if (stack.length) stack[stack.length - 1].children.push(el);
      addAttrEdits(tok, edits);
      stack.push(el);
    } else if (tok.type === 'text') {
      const parent = stack[stack.length - 1];
      if (!parent) continue;
      if (SKIP.has(parent.tag) || parent.keyed) continue;
      const trimmed = tok.text.trim();
      if (!trimmed) continue;
      const entry = lookup(trimmed);
      if (!entry) continue;
      parent.textChildren.push({ tok, entry });
    } else if (tok.type === 'close') {
      let idx = -1;
      for (let k = stack.length - 1; k >= 0; k--) { if (stack[k].tag === tok.tag) { idx = k; break; } }
      if (idx < 0) continue;
      // close intermediates? pop only matching (HTML valid)
      const el = stack[idx];
      stack.length = idx;
      if (SKIP.has(el.tag) || el.keyed) continue;
      if (el.textChildren.length === 0) continue;
      const hasChildElements = el.children && el.children.length > 0;
      // if only one text child and no child elements -> put data-i18n on parent tag
      if (!hasChildElements && el.textChildren.length === 1) {
        const tc = el.textChildren[0];
        const insertAt = el.open.text.lastIndexOf('>');
        const attr = ` data-i18n="${tc.entry.key}"`;
        edits.push({ start: el.open.start + insertAt, end: el.open.start + insertAt, rep: attr });
      } else {
        // mixed content: wrap text nodes in spans (preserve outer whitespace)
        for (const tc of el.textChildren) {
          const raw = tc.tok.text;
          const mm = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
          const lead = mm ? mm[1] : '', core = mm ? mm[2] : raw, trail = mm ? mm[3] : '';
          if (!core.trim()) continue;
          edits.push({ start: tc.tok.start, end: tc.tok.end, rep: lead + `<span data-i18n="${tc.entry.key}">` + core + '</span>' + trail });
        }
      }
    }
  }
  if (!edits.length) return { file, edits: 0 };
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = src;
  for (const e of edits) out = out.slice(0, e.start) + e.rep + out.slice(e.end);
  fs.writeFileSync(file, out);
  return { file, edits: edits.length };
}
function addAttrEdits(tok, edits) {
  const attrs = tok.attrs || '';
  const map = { placeholder: 'data-i18n-placeholder', title: 'data-i18n-title', 'aria-label': 'data-i18n-aria-label', alt: 'data-i18n-alt' };
  const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;
  let a;
  while ((a = attrRe.exec(attrs))) {
    const name = a[1].toLowerCase();
    if (!map[name]) continue;
    const keyAttr = map[name];
    if (new RegExp('\\b' + keyAttr + '\\s*=').test(attrs)) continue;
    const val = a[2];
    const entry = lookup(val);
    if (!entry) continue;
    const insertAt = tok.start + tok.text.lastIndexOf('>');
    edits.push({ start: insertAt, end: insertAt, rep: ` ${keyAttr}="${entry.key}"` });
  }
}

// ---------- main ----------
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
const results = [];
results.push(applyHtml('index.html'));
for (const f of walk('js', '.js')) {
  const base = path.basename(f);
  if (base === 'language-data.js' || base === 'i18n-fr.js' || base === 'i18n-ar.js') continue;
  results.push(applyJs(f));
}
const changed = results.filter(r => r.edits > 0);
console.log('files changed:', changed.length, '| total edits:', changed.reduce((a, r) => a + r.edits, 0));
for (const r of changed) console.log(String(r.edits).padStart(4), r.file);

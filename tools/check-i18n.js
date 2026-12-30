// ============================================================
// CHECK I18N — Vollar POS translation checker
// Usage: node tools/check-i18n.js
//
// Checks:
//   1. DICTIONARIES — i18n-fr.js and i18n-ar.js load, have no duplicate keys
//   2. PARITY       — both dictionaries contain the same key set
//   3. VALUES       — no empty text, placeholders match, no untranslated Arabic
//   4. USAGE        — every t('key') and data-i18n* key exists in both languages
//
// Exit code 0 = all good, 1 = at least one problem.
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = process.cwd();
const FR_FILE = path.join(ROOT, 'js/core/i18n-fr.js');
const AR_FILE = path.join(ROOT, 'js/core/i18n-ar.js');
const HTML_FILE = path.join(ROOT, 'index.html');
const JS_DIR = path.join(ROOT, 'js');

// Brand names, locale codes, and symbol-only labels that are the same in both languages.
// Arabic singular/dual/zero forms embed the count, so they do not need {{count}}.
const ALLOW_COUNT_OMIT = new Set([
  'receiptItemsCount_zero',
  'receiptItemsCount_one',
  'receiptItemsCount_two'
]);

const ALLOW_SAME_LATIN = new Set([
  'appName',
  'pageTitle',
  'langFr',
  'langAr',
  'currencyDA',
  'payCCP',
  'payBaridiMob',
  'dateLocale',
  'currencyShort',
  'quickBoxesLayerLabel',
  'fastPreset500',
  'fastPreset1000',
  'fastPreset1500',
  'fastPreset2000'
]);

let failures = 0;
function fail(msg) { failures++; console.log('FAIL ' + msg); }
function ok(msg) { console.log('  ok ' + msg); }
function preview(list, n) {
  return list.slice(0, n || 12).join(', ') + (list.length > (n || 12) ? ', ...' : '');
}

function loadDictionary(file, constName) {
  if (!fs.existsSync(file)) throw new Error('file not found: ' + file);
  const context = {};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(file, 'utf8') + ';this.__dict=' + constName + ';', context, { filename: path.basename(file) });
  return context.__dict;
}

function duplicateKeys(file) {
  const seen = new Set();
  const duplicates = [];
  const lines = fs.readFileSync(file, 'utf8').replace(/\r/g, '').split('\n');
  for (const line of lines) {
    const m = line.match(/^\s*"((?:\\.|[^"\\])+)"\s*:/);
    if (!m) continue;
    const key = m[1];
    if (seen.has(key)) duplicates.push(key);
    seen.add(key);
  }
  return duplicates;
}

function placeholders(text) {
  const out = [];
  const re = /\{\{\s*([^}]+?)\s*\}\}/g;
  let m;
  while ((m = re.exec(String(text)))) out.push(m[1].trim());
  return out.sort();
}

function listJsFiles(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(listJsFiles(p));
    else if (entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}

function decodeKey(raw) {
  return raw
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\(.)/g, '$1');
}

function collectUsedKeys() {
  const usage = new Map();
  let callSites = 0;
  let htmlAttrs = 0;

  function add(key, where) {
    if (!key) return;
    if (!usage.has(key)) usage.set(key, []);
    usage.get(key).push(where);
  }

  const jsFiles = listJsFiles(JS_DIR);
  for (const file of jsFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf8');
    const callRe = /\bt\s*\(\s*(['"])([^'"]+)\1\s*[,)]/g;
    let m;
    while ((m = callRe.exec(src))) {
      callSites++;
      add(decodeKey(m[2]), rel);
    }
  }

  if (fs.existsSync(HTML_FILE)) {
    const html = fs.readFileSync(HTML_FILE, 'utf8');
    const attrRe = /\bdata-i18n(?:-[a-z-]+)?\s*=\s*(["'])([^"']*)\1/g;
    let m;
    while ((m = attrRe.exec(html))) {
      htmlAttrs++;
      add(m[2], 'index.html');
    }
  }

  return { usage, callSites, htmlAttrs, jsFileCount: jsFiles.length };
}

// ------------------------------------------------------------
// MAIN
// ------------------------------------------------------------
console.log('I18N CHECK — Vollar POS');

let fr = {};
let ar = {};
let dictionariesOk = true;

console.log('\n[1/4] Dictionaries');
try {
  fr = loadDictionary(FR_FILE, 'I18N_FR');
  ar = loadDictionary(AR_FILE, 'I18N_AR');
  const frKeys = Object.keys(fr);
  const arKeys = Object.keys(ar);
  ok('fr dictionary: ' + frKeys.length + ' keys');
  ok('ar dictionary: ' + arKeys.length + ' keys');
  const dupFr = duplicateKeys(FR_FILE);
  const dupAr = duplicateKeys(AR_FILE);
  if (dupFr.length) { dictionariesOk = false; fail('duplicate French keys: ' + preview(dupFr)); }
  if (dupAr.length) { dictionariesOk = false; fail('duplicate Arabic keys: ' + preview(dupAr)); }
  if (!dupFr.length && !dupAr.length) ok('no duplicate keys');
} catch (e) {
  dictionariesOk = false;
  fail('dictionary load error: ' + e.message);
}

if (dictionariesOk) {
  console.log('\n[2/4] Key parity');
  const frKeys = Object.keys(fr);
  const arKeys = Object.keys(ar);
  const frSet = new Set(frKeys);
  const arSet = new Set(arKeys);
  const missingAr = frKeys.filter(k => !arSet.has(k));
  const missingFr = arKeys.filter(k => !frSet.has(k));
  if (missingAr.length) fail('keys missing in ar: ' + preview(missingAr));
  if (missingFr.length) fail('keys missing in fr: ' + preview(missingFr));
  if (!missingAr.length && !missingFr.length) ok(frKeys.length + ' keys exist in both fr and ar');

  console.log('\n[3/4] Values and placeholders');
  const empty = [];
  const badPlaceholders = [];
  const untranslated = [];
  const latinRe = /[A-Za-z\u00C0-\u024F]/;
  const arabicRe = /[\u0600-\u06FF]/;
  for (const key of frKeys) {
    if (typeof fr[key] !== 'string' || !fr[key].trim()) empty.push('fr:' + key);
    if (!(key in ar)) continue;
    if (typeof ar[key] !== 'string' || !ar[key].trim()) empty.push('ar:' + key);
    const fp = placeholders(fr[key]);
    const ap = placeholders(ar[key]);
    if (fp.join('|') !== ap.join('|')) {
      if (!(ALLOW_COUNT_OMIT.has(key) && ap.length === 0)) {
        badPlaceholders.push(key + ' (' + fp.join(',') + ' <> ' + ap.join(',') + ')');
      }
    }
    if (latinRe.test(ar[key]) && !arabicRe.test(ar[key])) {
      if (ar[key] === fr[key] && ALLOW_SAME_LATIN.has(key)) continue;
      untranslated.push(key + ' = "' + ar[key] + '"');
    }
  }
  if (empty.length) fail('empty translations: ' + preview(empty));
  else ok('no empty translations');
  if (badPlaceholders.length) fail('placeholder mismatch: ' + preview(badPlaceholders, 8));
  else ok('placeholders match between fr and ar');
  if (untranslated.length) fail('Arabic value looks untranslated: ' + preview(untranslated, 8));
  else ok('no untranslated Arabic values (brand/locale allowlist used)');

  console.log('\n[4/4] Key usage (js t() calls + index.html data-i18n*)');
  const used = collectUsedKeys();
  const missing = [];
  for (const [key, places] of used.usage) {
    if (key === '') { missing.push('(empty key) in ' + places[0]); continue; }
    const noFr = !(key in fr);
    const noAr = !(key in ar);
    if (noFr || noAr) {
      missing.push(key + ' [' + (noFr ? 'fr missing' : '') + (noFr && noAr ? ',' : '') + (noAr ? 'ar missing' : '') + '] in ' + places.slice(0, 3).join(', '));
    }
  }
  if (missing.length) fail('used keys missing from dictionary: ' + preview(missing, 10));
  else ok(used.callSites + ' t() calls and ' + used.htmlAttrs + ' data-i18n* attributes resolve in fr and ar');
  console.log('  info scanned ' + used.jsFileCount + ' JS files; ' + used.usage.size + ' distinct keys used');
  const unused = Object.keys(fr).filter(k => !used.usage.has(k));
  console.log('  info ' + unused.length + ' dictionary keys are not referenced by static t()/data-i18n (not an error)');
}

console.log('\n' + '='.repeat(56));
if (failures === 0) {
  console.log('I18N CHECK PASSED');
  process.exit(0);
} else {
  console.log(failures + ' PROBLEM(S) FOUND');
  process.exit(1);
}

'use strict';
// Build Step 3 Arabic dictionary additions + catalog from translated TSVs.
const fs = require('fs');
const crypto = require('crypto');
const vm = require('vm');

const worklist = require('../qa/step3-worklist.json');
const tr = {};
for (const f of fs.readdirSync('tools/i18n-step3').filter(x => /^ar-\d+\.tsv$/.test(x)).sort()) {
  for (const line of fs.readFileSync('tools/i18n-step3/' + f, 'utf8').replace(/\r/g, '').split('\n')) {
    if (!line) continue;
    const m = line.match(/^(\d{4})\t(.*)$/);
    if (!m) { console.log('BAD LINE', f, JSON.stringify(line)); continue; }
    tr[m[1]] = m[2].replace(/\\n/g, '\n');
  }
}

const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync('js/core/i18n-fr.js', 'utf8') + ';this.f=I18N_FR;', ctx);
const ctxAr = {}; vm.createContext(ctxAr);
vm.runInContext(fs.readFileSync('js/core/i18n-ar.js', 'utf8') + ';this.a=I18N_AR;', ctxAr);
const fr = ctx.f;
const ar = ctxAr.a;

const valueToAr = new Map();
const entries = [];
for (let i = 0; i < worklist.length; i++) {
  const idx = String(i + 1).padStart(4, '0');
  const e = worklist[i];
  const val = tr[idx];
  if (val === undefined) { console.log('MISSING TSV', idx, e.text); continue; }
  e.ar = val;
  e.changed = val !== e.text && !/^[a-z0-9\-\s]+$/i.test(val); // skip CSS/class/no-op lines (same latin text)
  entries.push(e);
  if (val !== e.text) valueToAr.set(e.text, val);
}

const findExistingKey = text => {
  for (const k of Object.keys(fr)) if (fr[k] === text) return k;
  return null;
};
const catalog = {};
const newKeys = [];
for (const e of entries) {
  if (!e.changed) continue;
  let key = e.kind === 'existing' ? findExistingKey(e.text) : null;
  if (!key) key = findExistingKey(e.text);
  if (!key) {
    const hash = crypto.createHash('sha1').update(e.text).digest('hex').slice(0, 8);
    key = (e.area || 'common') + '.' + hash;
    let n = 1;
    while ((key in fr && fr[key] !== e.text) || (key in ar && ar[key] !== e.ar)) {
      key = (e.area || 'common') + '.' + hash + '_' + n++;
    }
    fr[key] = e.text;
    ar[key] = e.ar;
    newKeys.push(key);
  } else {
    ar[key] = e.ar;
  }
  catalog[e.text] = { key, ar: e.ar, area: e.area || (e.kind === 'existing' ? 'common' : 'common') };
}

// Extra leftover entries (colon prompts, fragment labels, etc.).
for (const extraFile of ['extra.json', 'extra2.json', 'extra3.json', 'extra4.json', 'extra5.json']) {
  const extraPath = 'tools/i18n-step3/' + extraFile;
  if (!fs.existsSync(extraPath)) continue;
  const extra = JSON.parse(fs.readFileSync(extraPath, 'utf8'));
  for (const [text, info] of Object.entries(extra)) {
    if (!info || !info.ar || info.ar === text) continue;
    const frText = (typeof info.fr === 'string' && info.fr.length > 0) ? info.fr : text;
    let key = info.key || findExistingKey(frText);
    if (!key) {
      const hash = crypto.createHash('sha1').update(text).digest('hex').slice(0, 8);
      key = (info.area || 'common') + '.' + hash;
      let n = 1;
      while ((key in fr && fr[key] !== frText) || (key in ar && ar[key] !== info.ar)) key = (info.area || 'common') + '.' + hash + '_' + n++;
      fr[key] = frText;
      newKeys.push(key);
    } else if (!(key in fr)) {
      fr[key] = frText;
      newKeys.push(key);
    } else if (info.fr && fr[key] !== frText) {
      fr[key] = frText;
    }
    ar[key] = info.ar;
    catalog[text] = { key, ar: info.ar, area: info.area || 'common' };
    valueToAr.set(text, info.ar);
  }
}

// All used keys must have Arabic; unused legacy keys get a key entry (French fallback) for parity.
for (const k of Object.keys(fr)) {
  if (ar[k] === undefined) {
    const fromMap = valueToAr.get(fr[k]);
    ar[k] = fromMap !== undefined ? fromMap : fr[k];
  }
}
// Extra key-by-key translations for dynamically referenced keys.
for (const f of fs.readdirSync('tools/i18n-step3').filter(x => /^ar-missing-\d+\.tsv$/.test(x)).sort()) {
  for (const line of fs.readFileSync('tools/i18n-step3/' + f, 'utf8').replace(/\r/g, '').split('\n')) {
    if (!line) continue;
    const idx = line.indexOf('\t');
    if (idx < 0) { console.log('BAD MISSING LINE', f, JSON.stringify(line)); continue; }
    const k = line.slice(0, idx), v = line.slice(idx + 1).replace(/\\n/g, '\n');
    if (!(k in fr)) { console.log('UNKNOWN KEY', k); continue; }
    ar[k] = v;
  }
}

fs.writeFileSync('js/core/i18n-fr.js', '// French dictionary (default language). Keys are stable identifiers for t(key).\nconst I18N_FR = ' + JSON.stringify(fr, null, 2) + ';\n');
fs.writeFileSync('js/core/i18n-ar.js', '// Arabic dictionary (Modern Standard Arabic). Missing keys fall back to French.\nconst I18N_AR = ' + JSON.stringify(ar, null, 2) + ';\n');
fs.writeFileSync('tools/i18n-step3/catalog.json', JSON.stringify(catalog, null, 2));
console.log('translations:', entries.length, '| catalog entries:', Object.keys(catalog).length, '| new keys:', newKeys.length, '| fr:', Object.keys(fr).length, '| ar:', Object.keys(ar).length);
const skipped = entries.filter(e => !e.changed);
console.log('skipped unchanged/no-op:', skipped.length);

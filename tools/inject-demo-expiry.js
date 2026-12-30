'use strict';
// One-off: inject obfuscated demo-expiry snippet into the DEPLOY COPY only.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const STAGE = path.join(ROOT, '_build_staging_1798063156988');
const DEPLOY = path.join(process.env.TEMP, 'opencode', 'vollar-deploy');
const snippet = fs.readFileSync(path.join(process.env.TEMP, 'opencode', 'expiry-snippet.js'), 'utf8');
const JavaScriptObfuscator = require(path.join(ROOT, 'node_modules', 'javascript-obfuscator'));
const code = JavaScriptObfuscator.obfuscate(snippet, {
  compact: true,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  selfDefending: false,
  stringArray: false,
  target: 'browser',
}).getObfuscatedCode();
const target = path.join(DEPLOY, 'js', 'core', 'state.js');
const before = fs.readFileSync(target, 'utf8');
if (before.indexOf('vollar_demo_seen') !== -1) { console.log('already injected'); process.exit(0); }
fs.writeFileSync(target, code + ';\n' + before, 'utf8');
console.log('injected into state.js, new size:', fs.statSync(target).size);

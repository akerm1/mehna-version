#!/usr/bin/env node
// =============================================================================
// ACTIVATION KEY GENERATOR — Ed25519 (internal tool, NEVER shipped)
//
//   node tools/keygen.js --init                              generate keypair once
//   node tools/keygen.js --shop "Boutique Amira" --machine ABCD-EFGH-IJKL-MNOP
//   node tools/keygen.js --verify VLL1....
//
// Private key: tools/license-private.pem (gitignored, outside build.files).
// Public key: embedded in js/core/license-data.js.
// Signed payload: VLL1.<base64url(shop)>.<base64url(machine)> — no expiry,
// no renewal. The machine code is displayed by the app on activation.
// =============================================================================
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { LICENSE_CONFIG, LICENSE_PUBLIC_KEY } = require('../js/core/license-data.js');

const PRIVATE_KEY_FILE = path.join(__dirname, 'license-private.pem');
const PREFIX = LICENSE_CONFIG.tokenPrefix;

function publicKey() {
  return crypto.createPublicKey({
    key: Buffer.from(LICENSE_PUBLIC_KEY, 'base64'),
    format: 'der',
    type: 'spki'
  });
}

function privateKey() {
  if (!fs.existsSync(PRIVATE_KEY_FILE)) {
    throw new Error('Private key missing — run: node tools/keygen.js --init');
  }
  return crypto.createPrivateKey(fs.readFileSync(PRIVATE_KEY_FILE, 'utf8'));
}

function b64url(value) {
  return Buffer.from(String(value), 'utf8').toString('base64url');
}

function generate(force) {
  if (fs.existsSync(PRIVATE_KEY_FILE) && !force) {
    throw new Error('Private key already exists — use --force to replace it (old keys stop working)');
  }
  const pair = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(PRIVATE_KEY_FILE, pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  console.log('Private key: ' + PRIVATE_KEY_FILE + ' (keep it private, never commit it)');
  console.log('Paste this into LICENSE_PUBLIC_KEY in js/core/license-data.js:');
  console.log(pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
}

function sign(shop, machine) {
  const name = String(shop || '').trim();
  const code = String(machine || '').trim().toUpperCase();
  if (!name) throw new Error('Missing --shop "Nom exact du magasin"');
  if (!code) throw new Error('Missing --machine CODE (shown by the app)');
  const data = [PREFIX, b64url(name), b64url(code)].join('.');
  const sig = crypto.sign(null, Buffer.from(data, 'utf8'), privateKey()).toString('base64url');
  console.log(data + '.' + sig);
}

function verify(token) {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  const data = parts.slice(0, 3).join('.');
  let sig;
  try { sig = Buffer.from(parts[3], 'base64url'); } catch (e) { return null; }
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(data, 'utf8'), publicKey(), sig); } catch (e) { ok = false; }
  if (!ok) return null;
  try {
    return {
      shop: Buffer.from(parts[1], 'base64url').toString('utf8'),
      machine: Buffer.from(parts[2], 'base64url').toString('utf8')
    };
  } catch (e) {
    return null;
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--init') args.init = true;
    else if (a === '--force') args.force = true;
    else if (a === '--shop') args.shop = argv[++i];
    else if (a === '--machine') args.machine = argv[++i];
    else if (a === '--verify') args.verify = argv[++i];
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error('Unknown option: ' + a);
  }
  return args;
}

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help || (!args.init && !args.shop && !args.verify)) {
      console.log('Usage: node tools/keygen.js --init [--force] | --shop "Nom du magasin" --machine CODE | --verify TOKEN');
      return;
    }
    if (args.init) generate(args.force);
    if (args.shop) sign(args.shop, args.machine);
    if (args.verify) {
      const result = verify(args.verify);
      if (result === null) {
        console.log('INVALID');
        process.exitCode = 1;
      } else {
        console.log('VALID — magasin: ' + result.shop + ' — machine: ' + result.machine);
      }
    }
  } catch (err) {
    console.error('keygen: ' + err.message);
    process.exitCode = 1;
  }
}

main();

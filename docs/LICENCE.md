# Licence & activation

**One key per shop and per machine, entered once, valid forever.** No expiry,
no renewal, no server, no network call. The app works fully offline.

## What the shop sees

1. Fresh install → activation screen: **exact shop name + activation key**, plus
   the **machine code** to send to the reseller.
2. Key accepted → a proof file is written in the app's userData and the app
   never asks again on that machine.
3. If the key was issued for another shop or another PC, the French error shows
   the machine code again.

## Generate a key (your machine only, once per key pair)

```bash
node tools/keygen.js --init                              # creates tools/license-private.pem
node tools/keygen.js --shop "Boutique Amira" --machine ABCD-EFGH-IJKL-MNOP
node tools/keygen.js --verify VLL1....                   # check a key before sending it
```

`--init` prints the public key: paste it into `LICENSE_PUBLIC_KEY` in
`js/core/license-data.js` (and re-run the build). Use `--init --force` only to
rotate — every key already issued stops working.

The private key stays in `tools/license-private.pem` (gitignored). `tools/` is
not in `build.files`, so no installer ever contains it. **Never commit or share
it.**

## Key format and checks

`VLL1.<base64url(shop)>.<base64url(machine code)>.<base64url(Ed25519 signature)>`
— signed with Node's built-in `crypto`, verified in `electron/main.js` with the
public key only. The machine code is a stable hash of OS, architecture, CPU
model, RAM size and the Windows `MachineGuid` (no stored secret, so copying
userData to another PC cannot reuse the key).

At every startup, before the app window is created, `electron/main.js` reads
`license.proof.json` from userData and verifies the Ed25519 signature against
the current machine code. An invalid proof shows a dialog with the machine code
and falls through to the activation screen. No proof = fresh install
(activation screen).

## Existing installs

There is no unsigned migration path: installs activated before machine binding
must enter a newly signed key once. Generate it with `tools/keygen.js` using
the machine code shown on the activation screen.

## Limits (honest version)

- Changing the CPU/RAM or reinstalling Windows (new `MachineGuid`) may change
  the machine code; ask for a new key in that case.
- Offline means no remote revocation. A determined technician with local admin
  rights can still bypass any client-side check.

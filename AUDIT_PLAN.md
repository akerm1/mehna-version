# Vollar POS — Productization Plan

**Goal:** turn a working single-shop POS into a product that can be sold, licensed and supported
for other fabric/textile retailers.

**Status today:** v2.0.41, functionally strong (sales, stock, debts, suppliers, Z-report, backups,
roles, analytics). The missing work is commercial, not functional: licensing that can't be bypassed,
catalogue onboarding, packaging, and a real pilot.

**Target buyer:** fabric shops, *merceries*, curtain/upholstery retailers — 1 till, 1–3 staff.

### Already in place — do not rebuild

Sales by metre with decimals and the quantity prompt · variants with own barcode · pack/roll
conversion · HID scanner + manual + name search · parallel "fast client" carts · discounts and
promotions · cash/cheque/CCP/BaridiMob/credit with partial payments · customer debts and debt
payments · categories, low-stock alerts, batches, negative-stock policy · supplier receptions that
increment stock · expenses with recurring entries · Z-report with opening float and cash-in-drawer,
day closing + day lock · roles/permissions/PIN hashing/recovery codes · audit log · analytics,
margin, CSV/JSON/PDF day export · auto-backup on close, hourly export, mirror folder, Telegram,
restore with safety checks and crash recovery · receipt with logo/VAT/QR, 58/80 mm and A4 ·
two front-ends, themes, accessibility settings · offline Electron build with obfuscation.

The audit found **no missing day-to-day selling feature**. Everything below is about selling it,
onboarding real catalogues, and closing commercial gaps.

---

## 0. Principles

1. **One till, one shop, one licence.** No multi-tenant, no cloud, no subscription server.
   Offline-first is the selling point; don't compromise it.
2. **Never ship a version that can lose a sale.** Every phase ends with `node tools/verify.js`,
   an Electron smoke test, and a backup/restore round-trip.
3. **No feature is "done" until a cashier can use it without being told.**
4. **Keep the architecture.** Classic `<script>` tags, shared globals, obfuscated release build,
   `renameGlobals:false` / `stringArray:false`. No bundler, no framework.

### Decisions taken in this plan (change only with a reason)

| Decision | Choice | Why |
|---|---|---|
| Licence model | **One code, entered once, valid forever.** No expiry, no renewal, no licence server. | A shop that can't reach you must never be locked out of its own till. |
| Catalogue onboarding | **CSV import + paid setup service** | Shops will not type 800 references; import is mandatory, and setup is billable. |
| Update channel | Public **releases-only** repo (`vollar-releases`), source stays private | `electron-updater` works without exposing code or the key secret. |
| Multi-till / LAN | **Out of scope for v1** | Only build if 3+ shops ask. Owner reporting covers most of the need. |
| Languages | French only in v1 | Arabic deferred to Phase 5. |

---

## 1. Definition of v1.0 (sellable)

v1.0 ships when **all** of these are true:

- [ ] Source code is private; no licence secret, key or customer data in the public repo or the bundle.
- [ ] A key can be generated only by you, and a copied install cannot be activated with a grabbed key.
- [ ] Auto-update works end-to-end: install 2.0.x, publish 2.0.x+1, app updates itself.
- [ ] A new shop can go from installer → first sale in under 15 minutes, with an empty database.
- [ ] A shop's catalogue can be imported from CSV, with a preview and a duplicate policy.
- [ ] Installer is either signed, or ships with a documented SmartScreen walkthrough.
- [ ] French documentation exists for install, first run, daily use, backup and restore.
- [ ] Full acceptance checklist (Phase 3) passes on a clean Windows machine.
- [ ] One real shop has run it for 30 days with zero data-loss incidents.

---

## 2. Phase 0 — Close the commercial holes (blocking)

**Cannot take money before this phase is finished.** Nothing here is optional.

| ID | Task | Files / area | Acceptance | Effort |
|---|---|---|---|---|
| P0-1 | Make `akerm1/vollar` private (or delete it). Verify no shipped artefact or release points at it. | GitHub repo settings | Repo returns 404 for anonymous users; `npm run dist` still works | S |
| P0-2 | Create public `vollar-releases` repo (artifacts only, no source, no config). | GitHub | Repo contains only `latest.yml` + installers | S |
| P0-3 ✅ | **Rotate the licence secret** (done in source: new 48-hex secret). Keep it out of any public repo. | `js/core/license-data.js` | No public artefact contains the secret | M |
| P0-4 ✅ | **One-time permanent code**: activation asks only shop name + code. No expiry, no renewal screen, no «licence expirée» overlay. Existing activated installs keep working (`license.activated`). | `js/core/license.js`, `index.html` | Code entered once, app never asks again | S |
| P0-5 ✅ | `tools/keygen.js`: `--count`, `--out codes.csv`, `--note`, `--verify`. HMAC-SHA256 identical to the app, never included in `build.files`. | `tools/keygen.js` (new) | `keygen` → code activates a fresh install; tampered code rejected | S |
| P0-6 | Repoint the updater to `vollar-releases`, verify offline behaviour (no hang, no scary error). | `package.json` → `build.publish`, `electron/main.js`, `js/bootstrap/app-update.js` | Toggle test: release 2.0.x+1 → app updates; offline → silent, retry later | M |
| P0-7 | Decide on code signing. If deferred, write the SmartScreen walkthrough with screenshots. | `package.json`, `docs/` | Installer guide exists either way | S |
| P0-8 | Secrets sweep: `git log -p` for tokens, phone numbers, customer names, DB dumps. Remove stray files (`rsl*.txt`, `supsect.txt`, `tmp_suppliers.txt`, `AUDIT_REPORT.md` if it contains data). | repo root | No customer data or credentials in history or working tree | S |
| P0-9 | Commit the current uncommitted fixes (cart race guard, metre-prompt guard, `dbGetAll` return, HTML repairs) so the baseline is reproducible before any release work starts. | working tree | `git status` clean, `node tools/verify.js` green | S |

**✅ = implemented in the working tree, not yet released.** The new secret only becomes
safe once P0-1 is done (private repo). Do not push while `akerm1/vollar` is public.

**Exit criteria:** the app can be licensed, cannot be trivially cloned, and updates.

---

## 3. Phase 1 — Make it installable by a stranger

**Goal:** installer → welcome → first sale, without you on the phone.

| ID | Task | Files / area | Acceptance | Effort |
|---|---|---|---|---|
| P1-1 | First-run sequence: activation → shop name/phone → forced PIN change → optional demo catalogue → checkout. Remove any Samtex-era defaults. | `js/bootstrap/app-bootstrap.js`, `app-welcome.js`, `js/auth/auth.js` | Fresh profile on clean Windows reaches checkout in <5 min | M |
| P1-2 | **CSV product import**: UTF-8 (with/without BOM), auto delimiter `;`/`,`, header mapping, preview of first 20 rows, per-row error report, duplicate policy (skip / update / fail). | `js/inventory/inventory-import.js` (new), inventory view button, script tag before `app-*.js` | 500 rows imported in one go; bad rows reported, good rows saved | L |
| P1-3 | **CSV product export** (round-trip with P1-2) | `js/inventory/inventory-exports.js` | Export → edit in Excel → re-import works | S |
| P1-4 | Demo catalogue loader («Charger des données de démonstration») and «Repartir de zéro» reset, admin-only, both behind a confirm. | `js/settings/settings.js`, `js/bootstrap/app-setup.js` | Demo data can be loaded and fully removed | M |
| P1-5 | Branding pass: one product name everywhere (`Vollar` vs `Voyllar` inconsistency), support phone, icon, About panel showing version + licence + last backup. | `js/core/license-data.js`, `index.html`, `electron/main.js` | No placeholder or Samtex text visible anywhere | S |
| P1-6 | Rewrite docs for the installed product: `GUIDE-INSTALLATION.md`, `GUIDE-UTILISATION.md`, `SAUVEGARDE-RESTAURATION.md`, one-page quick start. Drop browser-only instructions from `LISEZ-MOI.md`. | `docs/` | Non-technical reader can install and sell unaided | M |
| P1-7 | Receipt/ticket sanity pass: shop name, address, phone, fiscal ID, VAT block, logo, 58/80 mm and A4 all render correctly on a real printer. | `js/transactions/print.js` | Printed ticket matches settings | M |
| P1-8 | Packaging: version bump rule, installer + portable, verify both launch and run a sale. | `package.json`, `tools/build-release.js` | Both artefacts install/run clean | S |

**Exit criteria:** v0.9 — installable and usable by someone who has never seen the app.

---

## 4. Phase 2 — Prove it, then sell it

**Goal:** no surprises in a real shop.

| ID | Task | Acceptance | Effort |
|---|---|---|---|
| P2-1 | Clean-machine install test: Windows 10 and 11, no Node, no dev tools. | Installer, activation, first sale all work | S |
| P2-2 | Hardware test: HID scanner, 58 mm thermal printer, 80 mm printer, A4. | All print paths verified physically | M |
| P2-3 | Acceptance script (run, don't skim): metre sale with 2.5 m · decimal quantity · variant sale · line discount · credit sale · partial debt payment · return with reason · Z-report + day lock · backup → restore on a second machine · caissier permission limits · licence activation · update check. | Every step passes; screenshots kept as evidence | M |
| P2-4 | Load test: 1 000 products, 5 000 sales, 500 customers. | Checkout and analytics stay responsive (<1 s render) | M |
| P2-5 | Pilot shop #1, 30 days, paid or heavily discounted. Weekly feedback log. | Daily use, zero data loss, restore exercised at least once | L |
| P2-6 | Fix defects from the pilot; cut v1.0. | Issue list closed or explicitly deferred | L |

**Exit criteria:** v1.0 released, first invoice paid.

---

## 5. Phase 3 — Features that win the next deals

Ordered by how often a shopkeeper will ask for them.

| ID | Feature | Detail | Effort |
|---|---|---|---|
| P3-1 | **Sequential document numbers** | Daily counter in `settings`; sale gets `docNumber` (`2026-000123`), printed as «Ticket n°». Invoice mode adds customer name + NIF/RC. Returns get `AV-2026-000045`. Old sales fall back to their id. | M |
| P3-2 | **Price / barcode labels** | A4 label sheets + 58/80 mm label. Code 128 rendered as inline SVG (no library). Fields: name, price, unit, barcode, shop name. | M |
| P3-3 | **Stock take** | Session → count per product → variance report → apply adjustments (audit-logged) → export. | M |
| P3-4 | **Debt reminders + credit limit** | Printable reminder list per customer, `wa.me` prefilled message, optional credit limit with warn/block at checkout. | S |
| P3-5 | **Deposits (acompte)** | Order line with deposit paid and balance due; counted in cash drawer and Z-report as cash-in, balance stays as debt. | M |
| P3-6 | **Supplier payments ledger** | Payable per supplier, payment records, cash-out reflected in Z-report. | M |
| P3-7 | **Owner daily report** | Scheduled Telegram/PDF summary: sales, margin, top items, debts, low stock, cash position. | S |

**Exit criteria:** v1.1 — answers the four most common "can it do…?" questions without custom work.

---

## 6. Phase 4 — Scale (only with evidence)

Build nothing here until at least three shops ask for it, in writing.

| ID | Feature | Trigger | Effort |
|---|---|---|---|
| P4-1 | LAN / multi-till sync | A shop opens a second till, or the owner wants live figures | XL |
| P4-2 | Arabic UI + RTL | A region or reseller demands it | L |
| P4-3 | Cash-drawer kick (ESC/POS via Electron main) | Shop buys a drawer | S |
| P4-4 | Customer display (second window) | Shop asks | M |
| P4-5 | Scale integration | Shop sells by weight | M |
| P4-6 | Reseller kit: licence admin tool, price list, demo build, co-branding | You sign a grossiste or POS reseller | M |

---

## 7. Phase 5 — Only if the licence model changes

If perpetual turns out to be the wrong choice, the subscription path is: compare
`license.expiry` to today inside `requireActivation()` (the overlay and the expiry field already
exist, only the comparison is missing), add a renewal grace period, and ship a keygen that issues
dated keys. **Do not** add a phone-home server without deciding who pays for it.

---

## 8. Out of scope (deliberately)

Restaurant mode, gift cards, e-commerce, cloud SaaS, mobile app, multi-currency, loyalty points,
accounting export for the tax authority, marketplace integrations. Each adds cost without adding
a fabric-shop buyer.

---

## 9. Order and dependencies

```
Phase 0 ──▶ Phase 1 ──▶ Phase 2 ──▶ v1.0 (sell)
   │            │           │
   │            └── P1-2 import feeds every later install
   │
   └── P0-3/P0-5 must land together (rotate secret + keygen), or existing keys break
                    │
                    ▼
              Phase 3 ──▶ v1.1 ──▶ Phase 4 (only if triggered)
```

Hard rules:

- P0-3 and P0-5 are one change. Rotating the secret without the keygen invalidates every key you
  have already handed out (Samtex included).
- P1-2 (import) before P2-5 (pilot), otherwise onboarding the pilot shop costs you days.
- P3-1 (numbering) before any wholesale customer, or they cannot file the invoice.
- Phase 4 never starts before v1.1 is paid for.

---

## 10. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Rotating the secret locks out the existing shop | Lost reference customer | Regenerate keys for known installs before shipping the new build; keep a mapping file |
| Unsigned installer scares buyers away | Lost sales at install | Sign, or ship a screenshot walkthrough; put it in the sales conversation |
| Pilot shop hits a data-loss bug | Reputation, word of mouth | Backups already strong: verify restore on their machine before go-live, keep 30-day daily exports |
| CSV import corrupts a catalogue | Very expensive | Preview + dry-run + duplicate report + automatic backup before import |
| Scope creep into LAN/cloud | Months lost | Phase 4 gate: three written requests |
| One-person support load | Burnout, churn | 12-month support window, documented guides, Telegram diagnostics |

---

## 11. Tracking

| Phase | Milestone | Exit criteria met | Status |
|---|---|---|---|
| 0 | Commercially safe | Private repo, rotated secret, keygen, working updates | ☐ |
| 1 | Installable | Stranger reaches first sale unaided | ☐ |
| 2 | Validated | Acceptance script + 30-day pilot, v1.0 sold | ☐ |
| 3 | Competitive | v1.1 with numbering, labels, stock take, reminders, deposits | ☐ |
| 4 | Scalable | Triggered only by demand | ☐ |
| 5 | Optional | Only if licence model changes | ☐ |

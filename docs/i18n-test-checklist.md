# i18n Test Checklist — French / Arabic

Use this checklist for a full manual review of the French (default) and Arabic (RTL) versions.

## 0. Automated checks
- [ ] Run `node tools/verify.js`. Expected: `ALL CHECKS PASSED — 95 scripts, 95 js files`.
- [ ] Run `node tools/check-i18n.js`. Expected: `I18N CHECK PASSED`.
- [ ] Run `node tools/verify.js` again after any source change.

## 1. Language selection
- [ ] Open the app. Default language is French.
- [ ] Go to Paramètres / الإعدادات and change Langue / اللغة to Arabic. UI switches to Arabic without clearing the cart.
- [ ] Reload the app. Arabic language persists.
- [ ] Switch back to French. UI returns to French.
- [ ] Switch language with items in the cart. Cart items, prices, and totals remain unchanged.
- [ ] No browser console error about a missing translation key.
- [ ] In Electron, OS dialogs (file open, save, backup restore) use the selected language.

## 2. RTL layout in Arabic
- [ ] Main layout, sidebar, header, footer, and cards flow right-to-left.
- [ ] Forms, modals, toasts, tables, and dropdowns align right.
- [ ] Numbers, prices, and DA / currency symbols display left-to-right.
- [ ] Arabic text is not clipped, overlapping, or broken.
- [ ] French layout is unchanged when language is French.
- [ ] Charts, tables, and analytics labels remain readable.

## 3. Receipts and printing
- [ ] Complete a cash sale in Arabic. Receipt preview is RTL, Arabic font, and labels are Arabic.
- [ ] Complete a sale with credit/debt. Receipt shows the unpaid status label.
- [ ] Complete a return sale. Receipt shows the return status label.
- [ ] Receipt with VAT enabled shows the VAT line and total.
- [ ] Receipt with QR code enabled shows the QR code.
- [ ] Receipt item count plural text is correct for 1, 2, and 5 items.
- [ ] Printing sends the receipt to the selected printer without errors.
- [ ] Repeat the receipt checks in French. Output matches the previous French behavior.

## 4. Z and X reports
- [ ] Print a Z report in Arabic. Title, opening label, totals, and payments are Arabic; numbers and currency are readable.
- [ ] Print an X report in Arabic. Title and totals are Arabic.
- [ ] Repeat Z and X report checks in French.

## 5. Data integrity
- [ ] Product names, customer names, notes, and descriptions are not translated.
- [ ] Sales, stock, customer debt, and supplier balances do not change when language changes.
- [ ] IndexedDB schema and backups remain unchanged.
- [ ] Backup export and restore work in both languages.
- [ ] Language setting survives backup restore or is reset only by a full restore.

## 6. Feature smoke tests in Arabic and French
- [ ] Login with PIN and user switching.
- [ ] Scanner focus, barcode search, and product suggestions.
- [ ] Add, edit, remove, and clear cart items. Respect negative stock setting.
- [ ] Payment flow: cash, card, cheque, transfer, CCP, BaridiMob, and credit.
- [ ] Apply and remove promotions and discounts.
- [ ] Inventory: add, edit, delete, import, export, and category filters.
- [ ] Customers: add, edit, detail, payment, and debt.
- [ ] Suppliers: add, edit, bills, and payments.
- [ ] Expenses: add, edit, filter, recurring, pause/resume, and totals.
- [ ] Analytics: charts, filters, and exports.
- [ ] Promotions, users, audit log, and settings.
- [ ] License and activation flow.

## 7. Edge cases
- [ ] Long Arabic product or customer names do not break receipt or table layout.
- [ ] Decimal quantities (unit = mètre) display and print correctly.
- [ ] Scanner input is not blocked by form inputs.
- [ ] Switching language while a modal is open does not break the modal.
- [ ] No untranslated French UI text remains in Arabic except brand names and technical terms listed in `docs/i18n-glossary.md`.

## 8. Electron desktop
- [ ] F11 toggles full screen. F12 and other developer shortcuts are disabled.
- [ ] Auto-update check respects `settings.updateCheckEnabled` and `settings.autoUpdateEnabled`.
- [ ] Installer, portable build, and app load correctly after `npm run dist`.

## Exit criteria
- [ ] All automated checks pass.
- [ ] All manual checks above pass in French and Arabic.
- [ ] No regression in sales, stock, payments, backups, or printing.
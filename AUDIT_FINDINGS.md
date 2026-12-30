# Vollar POS — Audit Findings

**Date:** 2026-12-27  
**Recheck:** 2026-12-27 — all 30 findings were rechecked against the code. Corrections were applied to findings 17 and 30. Findings 6, 14, 21, 24, and 29 are conditional or low severity, as noted in each item.  
**Second review:** 2026-12-27 — findings 31–39 were added after a new code search. They were rechecked against the same code before being added.  
**Third review:** 2026-12-27 — findings 40–43 were added after another code search. Finding 32 was extended to cover bulk customer delete.  
**Fourth review:** 2026-12-27 — findings 44–46 were added after a further code search on promotions and supplier reception.  
**Fifth review:** 2026-12-27 — findings 47–49 were added after a further code search on day locks, variants, and planned expenses. Finding 31 was extended to cover bulk product delete.  
**Sixth review:** 2026-12-27 — findings 50–51 were added after a review of the remaining modules. Finding 26 was extended to cover single reception item delete.  
**Seventh review:** 2026-12-27 — finding 52 was added after tracing common user actions in the code.
**Scope:** Static review of the current working tree. No files were changed during the audit. The POS was not run, so these are code-level findings, not observed runtime failures. Many files are single-line obfuscated code, so behavior was traced from source.

---

## Critical: returns and money

### 1. A product can be returned more than it was sold
`js/transactions/returns.js` — `_validateAndLinkSale`

The code calculates `available = soldQty - returnedQty`, but clamps only when `available > 0 && qty > available`. When nothing was sold, or everything was already returned, `available` is `0`, so the limit is skipped and the return stays allowed. There is also no hard block after the warning.

### 2. Returns are always recorded as cash, even for credit sales
`js/transactions/returns.js` — `_processReturns`

Returns are created with `paymentMethod: 'especes'`, `customerId: null`, and never update `customers.debts`. Returning a credit sale refunds cash and leaves the customer debt unpaid. This affects the customer balance, Z-report cash drawer, and analytics.

### 3. Variant returns are matched against any variant of the same product
`js/transactions/returns.js` — `_validateAndLinkSale`

The check `if (si.barcode === barcode)` runs before the `variantKey` check. A variant line carries the parent barcode, so the function can link to a sale of another variant and take that variant's price. Return limits and refunded price can be wrong.

### 4. Return validation is asynchronous and races with checkout
`js/transactions/returns.js` — `_addReturnLine` / `_validateAndLinkSale`

`_addReturnLine` calls `_validateAndLinkSale(...)` without `await`. The user can finalize before price linking and quantity clamping finish. The refund then uses the current price and current purchase price, not the original sale data.

### 5. Return cost uses the current purchase price, not the original cost
`js/transactions/returns.js` — `_addReturnLine`

The return line takes `product.purchasePrice`. The original sale stores `purchasePrice` per item, but the return does not copy it from the original sale. Profit reversal and net-profit reports can be wrong after a supplier price change.

### 6. Mixed cart: displayed refund and recorded refund can differ
`js/transactions/returns.js` — `_completeMixed`, `_decorateReturns`

`_completeMixed` computes `promoMap` but never uses it, and sets `_promoDisc = 0` on return lines. `_decorateReturns` subtracts the return total including promotions. If an active promotion applies to a return line, the screen can show a lower refund than the return record actually refunds. This happens when the return line has no original discount (`reducedPrice`), so the current promotion is added to the display only.

### 7. Deleting a variant return leaves the parent product stock inflated
`js/transactions/returns.js` — `_stockDownOps`, `deleteReturn`

Creating a variant return increases both the variant stock and the parent product stock. `_stockDownOps` used by `deleteReturn` decreases only the variant stock. Every deleted variant return leaves extra parent stock behind.

### 8. Return refunds are not sent to the cash session
`js/transactions/returns.js`, `js/cash/cash-session.js`

`returns.js` never calls `logCashMovement('refund', ...)`, although `cash-session.js` defines that movement type. The open cash session expected amount stays too high after a refund.

---

## Critical: sale edit and delete

### 9. Editing a sale breaks customer debt
`js/analytics/analytics-ui.js` — `saveSaleEdit`

An existing debt entry is rewritten with the old `amountPaid` and old `remainingAmount`, not values recalculated from the new total. Example: debt of 100 edited to a total of 200 still stores `remainingAmount: 100`. Paying 100 later marks it paid, and analytics then treats the full 200 as collected.

### 10. Editing a sale destroys its financial history
`js/analytics/analytics-ui.js` — `saveSaleEdit`

`saveSaleEdit` does not update `subtotal`, `vat`, or `discount`. It sets each edited item's `originalPrice` to the new sold price, so old discounts disappear. It replaces each item's purchase cost with the current product purchase price, or a guessed `price * 0.7` when the product is not found. Profit history is rewritten with current or guessed data.

### 11. Editing a variant sale loses the variant link
`js/analytics/analytics-ui.js` — `saveSaleEdit`

New items built by `saveSaleEdit` do not contain `variantKey` or `variantName`, even though the function builds old/new variant maps. After the edit, the line is treated as a normal product line. Variant stock and parent stock no longer match the sale.

### 12. Sale edit adjusts stock outside one transaction and clamps at zero
`js/analytics/analytics-ui.js` — `saveSaleEdit`

Each stock change is a separate `dbGet`/`dbPut`, with `Math.max(0, stock + delta)`. A failure mid-edit leaves partial stock changes. If stock is lower than the quantity to deduct, it silently becomes zero instead of failing.

### 13. Sale edit, sale move, and sale delete ignore day locks
`js/analytics/analytics-ui.js`, `js/transactions/returns.js`

`isDayLocked` is checked when creating a sale or return, but not in `saveSaleEdit`, `moveSaleToDate`, `deleteSale`, or `deleteReturn`. A closed day with a Z-report can still be changed. `moveSaleToDate` can also move a sale into or out of a locked day. The Z-report snapshot then no longer matches analytics, day export, or stock.

### 14. Sale IDs can collide
`js/transactions/transaction.js`, `js/transactions/returns.js`

Local sales and returns use `Date.now()` as the primary key. Two writes in the same millisecond, or mixed numeric/UUID records, can collide or break assumptions about key order. This is low probability on one till, but it is a fragile key choice.

**Severity:** low; theoretical on a single till.

---

## Z-report and cash sessions disagree

### 15. Z-report cash-in-drawer is not the full cash movement
`js/transactions/zreport.js` — `generateZReport`

The formula is `openingFloat + paymentBreakdown.especes - cashExpenses`. It ignores manual cash in/out from the cash session. It also ignores debt repayments on sales whose original method was `credit`, because `paymentBreakdown` is keyed by the sale's original payment method and `actualRevenue` for those sales is credited to `credit`, not `especes`.

### 16. Z-report opening float is separate from the cash session float
`js/transactions/zreport.js`, `js/cash/cash-session.js`

Z-report uses `settings.openingFloat`; the cash session uses its own `openingFloat`. Closing one does not close the other. The POS can show two different expected drawer amounts for the same shift.

### 17. The cash session misses several cash events
`js/cash/cash-session.js`, `js/expenses/expenses-ui.js`, `js/expenses/expenses.js`, `js/transactions/transaction.js`

- Returns do not log `refund`.
- Editing an expense does not adjust or reverse its cash movement; only creating and deleting do.
- If an expense is edited from cash to card, deleting it does not log cash-in. The old cash-out stays, so expected cash is too low.
- If an expense is edited from card to cash, deleting it logs cash-in with no matching cash-out, so expected cash is too high.
- Auto-generated recurring expenses do not log cash movements.
- Sales in LAN client mode do not log cash movements because the client transaction path does not call `__logCashSale`.

Expected cash therefore drifts from real cash.

### 18. Debt payments are reported on the wrong day
`js/analytics/analytics-core.js`, `js/transactions/zreport.js`, `js/analytics/day-export.js`

`calculateActualRevenueAndProfit` reads the current customer debt. Debt paid today on an old credit sale changes the revenue/profit shown for the old sale date in analytics and day export, but today's Z-report does not include it because Z-report filters sales by the sale timestamp. Result: the payment day has no Z revenue for the payment, while the old day's reports change after closing.

### 19. A missed day close cannot be recovered
`js/transactions/zreport.js` — `performClosing`

`performClosing` always uses `_todayString()`. If the shop forgets to close yesterday, there is no path in the code to generate and lock yesterday's Z-report later. The old sales stay unlocked and editable.

---

## Time and date errors

### 20. Promotions use the UTC date instead of the local date
`js/transactions/promotions.js` — `getActivePromotions`

`getActivePromotions` uses `new Date().toISOString().split('T')[0]`. Sales, Z-report, and day keys use local `dayKeyLocal`. In Algeria (UTC+1), between local midnight and 01:00, promotions still use yesterday's UTC date: a promotion starting today is not active yet, and one that ended yesterday can still apply.

### 21. Analytics can serve yesterday's "today" numbers after midnight
`js/analytics/analytics-optimized.js`

`cacheDate` is compared and stored using the UTC date. With no new writes, the cached previous-day "today" metrics stay valid until the UTC date changes (01:00 local in UTC+1).

**Condition:** no data writes after midnight. Any write changes the version signature and forces a refresh.

### 22. Recurring expenses only generate at startup
`js/expenses/expenses.js`, `js/bootstrap/app-init.js`

`generateRecurringExpenses` is called from `app-init.js` at startup only. If the POS stays open past midnight, new daily/weekly/monthly expenses do not appear until restart.

### 23. Paused recurring templates still generate expenses
`js/expenses/expenses.js`, `js/expenses/expenses-ui.js`

`expenses-ui.js` saves `recurringPaused`, but the generator in `js/expenses/expenses.js` filters only with `isExpenseRecurring` and never checks `recurringPaused`. Generated instances also copy only the legacy `paymentMethod` label, not `paymentMethodId`. In a non-French label or Arabic UI, Z-report's cash-expense test (`paymentMethod === 'Espèces'`) can fail to recognise them as cash expenses.

### 24. Backup filenames use UTC time
`js/bootstrap/app-backup.js`

Hourly and shutdown backups use `toISOString()` for filenames. In UTC+1, files created between local midnight and 01:00 carry the previous local day in their name. This is mostly cosmetic because cleanup uses file modification time.

**Severity:** cosmetic; cleanup uses file modification time, so no backup is deleted or lost because of the name.

---

## Supplier stock errors

### 25. Editing a supplier reception can inflate stock
`js/suppliers/suppliers.js` — `saveReception`

Edit mode removes old quantities with `Math.max(0, stock - oldQty)` and then adds the new quantities. Example: receive 10, sell 8 (stock 2), edit reception to 12. Stock becomes `max(0, 2 - 10) + 12 = 12`, but it should be 4. The clamp hides the missing stock and creates phantom inventory.

### 26. Deleting a supplier reception has the same clamp problem
`js/suppliers/suppliers.js` — `deletePurchase`

Deleting a reception subtracts received quantity with `Math.max(0, stock - qty)`. If some goods were already sold, deletion zeroes stock instead of going negative or blocking the deletion. `deleteReceptionItem` in the same file has the same clamp problem when one item is deleted from a reception.

---

## Other confirmed calculation and data issues

### 27. Multiple cart promotions can exceed the subtotal
`js/transactions/promotions.js` — `calculateCartDiscounts`

Each cart-level promotion is calculated on the same item base and added to the same discount map. Two 60% cart promotions create a 120% discount. `calculateTotals` floors `grandTotal` at zero, but `discount` and analytics discount totals can be larger than the subtotal.

### 28. Backup payload is not an atomic snapshot
`js/bootstrap/app-backup.js` — `buildBackupPayload`

Each store is read with separate `dbGetAll` calls. An hourly backup running during a sale can read new `sales` but old `customers`, producing a backup where the sale exists and the customer debt does not. Restore is safer (snapshot + rollback), but the backup itself can be inconsistent.

### 29. LAN/server mode looks incomplete
`electron/server-store.js`, `js/transactions/transaction.js` — `_completeTransactionClientMode`

- Client stock check ignores cumulative duplicate lines; two lines of the same barcode can pass individually and then drive stock negative.
- Client mode sends only barcode and quantity, so variant stock is ignored on the server.
- Server records do not store profit, customer debt, cash-session data, or return handling.
- `voidSale` marks a sale voided but does not restore stock, and `getSales` still returns voided sales.
- `reserveStock` logs only `items[0]` in the WAL, so replay can lose stock changes for other items.

**Condition:** these matter only if the POS is run in server/client mode.

### 30. Smaller robustness issues
- The day-lock check in `completeTransaction` and `_processReturns` is wrapped in `try/catch` and silently continues if the check throws. A database error makes the lock fail open.
- A cash sale with `pm-cash-received = 0` is still recorded as fully paid (`_effectivePaid = _payTotal`), while `__logCashSale` receives `paid = 0` and logs no cash sale movement.
- `tools/license-private.pem` is present in the project folder, but it is not tracked by Git. It is not in the app build files. It is still a risk if the project folder is copied or shared.
- Most application logic in the working tree is already obfuscated single-line code. This makes future fixes and audits much harder, and `tools/verify.js` only checks load and syntax, not runtime behaviour.

---

## Additional findings from second review

### 31. Barcode edits and product deletes break old sales and variants
`js/inventory/inventory-edit.js`, `js/inventory/inventory-delete.js`

`migrateBarcodeReferences` updates purchases, linked pack products, and variant barcodes. It does not update `product_variants.parentBarcode`, `sales.items[].barcode`, or the open cart. After a barcode change, the variants no longer load under the product. Returns cannot link old sales to the new barcode, and sale edit or delete cannot restore stock for old sales because the product is looked up by the old barcode. `deleteProduct` also deletes a product and its variants without checking old sales, so those same operations fail for previous sales. `bulkDeleteProducts` in `js/inventory/inventory-delete.js` has the same problem: it runs `dbClear('products')` and `dbClear('product_variants')` without checking old sales.

### 32. Deleting a customer can erase debt history
`js/customers/customers-detail.js`, `js/analytics/analytics-core.js`

Customer delete has no check for unpaid debts or linked sales. Debt payments update only `customers.debts`, not the sale record. If the customer is deleted, `getActualPaymentStatus` falls back to the sale fields. A debt paid later can then look unpaid again, and partial payments are lost. Delete also does not refresh analytics. Bulk customer delete has the same problem: `setupBulkDeleteCustomers` runs `dbClear('customers')` without checking debts or linked sales.

### 33. Supplier delete leaves orphan bills
`js/suppliers/suppliers.js`

`deleteSupplier` does not check for purchases. Bills and expenses keep the old `supplierId`, but the supplier record is gone. `openSupplierDetail` returns `supplierNotFound` for a missing supplier, so those bills can no longer be opened from the supplier screen.

### 34. Daily breakdown drops expenses on days with no sales
`js/analytics/analytics-ui.js` — `renderDailyBreakdown`

The table builds its day list from sales only. It reads expenses only inside that sales-day loop. An expense on a day with no sale has no row, is missing from the table's total expenses, and is missing from its net profit and margin totals. The main cards can still count it, so the table and cards can disagree.

### 35. Payment breakdown does not count debt repayments as cash
`js/analytics/analytics-ui.js` — `renderPaymentDetails`  
`js/analytics/analytics-core.js` — `getActualPaymentStatus`

For a credit sale, `amountPaid` becomes the full paid amount after later payments, but `sale.paymentMethod` stays `credit`. The payment table groups that money under Credit, not cash or card. Cash and card totals do not increase when a customer pays a credit debt.

### 36. Auto-printed receipt can use the wrong data
`js/transactions/transaction.js`, `js/transactions/print.js`

After checkout, `printReceipt(null)` does not receive the completed sale.

- On a normal sale, the cart is empty, so the fallback rebuilds the receipt from the last saved sale. That rebuilt object does not include `paymentDetails`. The auto-printed receipt shows Paid but not cash received or change.
- On a quick-customer sale, the main cart is restored before the print timer runs. If the main cart is not empty, `getCartData()` returns that restored cart and the receipt prints the main cart instead of the quick sale just completed.

### 37. Pack unit lookup by name can link the wrong product
`js/inventory/pack-conversion.js` — `resolveOrCreateUnitProduct`

The code finds the unit product by name only, ignoring category, supplier, and existing pack links. If another product already has the same name, the pack links to the first match. Its purchase price is then overwritten, and pack conversion or auto-open adds stock to it.

### 38. Failed sale after auto-opening a pack keeps the new unit cost
`js/inventory/pack-conversion.js` — `ensureUnitStockForSale`, `rollbackUnitOpens`

Auto-opening a pack sets the unit product `purchasePrice` and saves it. If the sale then fails, `rollbackUnitOpens` restores stock only. The changed purchase price stays. Rollback also clamps unit stock at zero.

### 39. Exposed `printSale` uses current data for old sales
`js/transactions/print.js` — `printSale`, `createReceiptHTML`

`printSale` treats `amountPaid` as cash received for every payment method, so a card sale can show cash received and change. It does not pass the sale timestamp. `createReceiptHTML` uses the current date and current `settings.vatRate`, not the sale date or stored sale VAT amount. No UI caller for `printSale` was found, so this affects direct use of that function.

### 40. Delete all sales and clear sales leave customer debts behind
`js/analytics/analytics-delete-stock.js` — `window.deleteAllSales`

The active `deleteAllSales` restores stock and opened packs, then clears the `sales` store. It never removes entries from `customers.debts`. The old function did remove them, and single `deleteSale` still removes them. After clearing all sales, customers keep debts linked to missing sale IDs. Customer debt totals stay wrong, and later debt payments are logged against a sale that no longer exists.

### 41. Return sales can be restored or edited like normal sales
`js/analytics/analytics-ui.js` — `restoreTransactionToCart`, `openEditSaleModal`, `saveSaleEdit`

Return rows show the normal restore and edit buttons. There is no return guard in these functions.

- **Restore:** `restoreTransactionToCart` copies the return items as they are. Their quantity is negative, so the cart gets negative quantities.
- **Edit:** The edit form has no return check. `saveSaleEdit` accepts only items with quantity above zero and has no `isReturn` handling. Saving a return with changed positive quantities adjusts stock using the negative old quantity and leaves the record marked as a return.

### 42. New supplier reception date defaults to the UTC date
`js/suppliers/suppliers.js`, `js/suppliers/supplier-bills-hub.js`

Several reception and add-stock forms set the default date with `new Date().toISOString().split('T')[0]`. In UTC+1, between local midnight and 01:00, the default date is yesterday. A reception saved without changing the date goes into the wrong day.

### 43. Promotion discount stats use a UTC today and a Sunday week
`js/transactions/promotions.js` — `getDiscountStats`

The today total compares UTC dates, so it resets at 01:00 local instead of local midnight. The week total starts on Sunday, while analytics uses Monday as the first day of the week.

### 44. Buy X get Y promotion can make too many items free
`js/transactions/promotions.js` — `applyPromotionsToItem`

The free quantity is calculated as `floor(qty / buyQty) * getQty`. It does not include the paid items in the group size. Examples:

- Buy 1 get 1 with quantity 1: the single item becomes free.
- Buy 1 get 1 with quantity 2: both items become free.
- Buy 2 get 1 with quantity 4: 2 items become free instead of 1.

The free quantity should use groups of `buyQty + getQty` and must require enough items in each group.

### 45. Supplier reception save never updates the linked unit product cost
`js/suppliers/suppliers.js` — `saveReception`

When a received product is a pack, the code tries to sync the linked unit product price with `if (_ni.linkedUnitProductId) await syncUnitPurchasePrice(_ni)`. But `_ni` is the purchase item: `{ barcode, name, qty, purchasePrice }`. It has no `linkedUnitProductId`. The condition is always false, so the linked unit product keeps its old purchase price after a reception. Unit sale profit and pack cost stay stale.

### 46. Editing a reception item gives a wrong average cost after some stock was sold
`js/suppliers/suppliers.js` — `openSupplierReceptionEdit`

The edit form calculates the new average cost as `(currentStock * currentAvg - oldQty * oldPrice + newQty * newPrice) / (currentStock - oldQty + newQty)`. This subtracts the full old received quantity from the remaining stock value. If some of the old quantity was already sold, the result is too high.

Example: received 10 at 100, sold 8, stock is 2 at 100. Edit the reception to 12 at 200. The code gives `(2*100 - 10*100 + 12*200) / 4 = 400`. The remaining average should be `(2*100 + 2*200) / 4 = 150`.

### 47. Expenses can change a closed day
`js/expenses/expenses-ui.js` — `saveExpense`, `deleteExpense`, `moveExpense`

The Z-report includes the day's expenses. But expense create, edit, delete, and move never call `isDayLocked`. After a day is closed, you can still add, change, or delete an expense for that day. The locked Z-report then does not match the expense totals, analytics, or day export. Example: close the day with 0 DA expenses, then add a 5,000 DA expense dated that same day.

### 48. A variant barcode can duplicate another barcode
`js/transactions/variants.js` — `setupVariantForm`  
`js/scanner/scanner-barcode.js` — `addProductByBarcode`

The variant form saves the barcode with no uniqueness check. Product forms call `assertBarcodeAvailable`, but the variant form does not. The scanner checks variant barcodes before product barcodes. If a variant barcode equals a product barcode, scanning that code adds the variant instead of the product. Two variants can also get the same barcode, and the scanner always picks the first one.

### 49. Planned future expenses reduce current analytics profit
`js/analytics/analytics-optimized.js` — `loadAnalyticsOptimized`

The code adds every expense to the period totals by date range only. A planned expense dated later in the current week or month is counted in week and month net profit now. Any planned expense in the future is counted in total net profit now. Today net profit does not include it. Example: add a planned expense for tomorrow. Today net profit stays the same, but week, month, and total net profit drop today. The expenses screen itself separates planned expenses.

### 50. Reset all data does not clear cash sessions
`js/bootstrap/app-setup.js` — `RESET_ALL_STORES`, `factoryReset`

Reset all data clears 13 stores. The database has 14 stores. `cashsessions` is missing from the list. After reset, old cash session history stays in the database. An old open session can also stay open with its old movements and expected cash. Reset should clear `cashsessions` too.

### 51. An admin can remove their own admin role
`js/auth/users.js` — `saveUser`, `openEditUserModal`

The edit button is shown for the current user too. The role list is not disabled. If the only admin changes their own role to Caissier or Gérant, `currentUser.role` updates at once. There is no other admin to change it back. The user list and admin settings are then locked. The default admin is only recreated when the users store is empty, so recovery needs a restore or reset.

### 52. Variant stock changes do not update the parent product stock
`js/transactions/variants.js` — `setupVariantForm`, variant delete handler  
`js/transactions/transaction.js` — sale and return stock code

User steps: create a product with stock 0, add a variant with stock 5, then sell 1 item of that variant. The variant stock becomes 4, and the parent product stock becomes -1. The variant form does not add variant stock to the parent product. Deleting a variant also does not remove its stock from the parent product.

Sales and returns change both the variant stock and the parent stock. So the parent stock only stays correct if the user manually keeps it equal to the sum of all variant stocks. The app does not enforce this.

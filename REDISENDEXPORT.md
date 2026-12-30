## Vollar POS Quick Boxes Redesign - Complete

**Verification**: `node tools/verify.js` → `ALL CHECKS PASSED — 89 scripts, 89 js files`

### Files Modified (7) + New (1):

| File | What Changed |
|------|-------------|
| `js/cart/quick-boxes.js` | Rewritten with 3 independent booleans (`quickBoxesShowImage`/`showName`/`showPrice`), legacy migration `QB_LEGACY_MODES`, cache-first product lookup (`window._productsCache` → `dbGetAll`), `data-parts="i"`/`"n"`/`"p"` attribute driving tile rendering, `qbImageFallback()` with deterministic initials badge, `addAssignedProduct` delegates to `addToCart()` for stock/quantity/metre logic, never forces `refreshProductsCache()` |
| `index.html` | Settings block: 7-option `<select>` replaced by 3 checkboxes (`#qb-show-image`/`show-name`/`show-price`); modern toggle `onchange` simplified; description reworded |
| `js/cart/cart-name-style.js` | Section menu: 7-mode list → 3 toggles calling `window.setQuickBoxesPart(part, !on)`; mojibake chars fixed with `\u2713`/`\u25cb`/`\u2699` escapes |
| `style.css` | Modern block rebuilt: scoped to `.quick-boxes-wrap.qb-modern`, theme variables (`--card-bg`, `--theme-border`, `--primary`), `min-height:64px; height:auto` on `.quick-box` (fixes the real bug where `.quick-box{height:40px}` from `modern-enhancements.css` clipped 52px images), removed `.qb-classic`/`[data-qb-display]` rules, added `[data-parts="i"]` centering, `transition:max-height`, `.quick-boxes-parts` / `.qb-part-toggle` styles |
| `js/core/language-data.js` | i18n keys added: `quickBoxesShowImage`/`ShowName`/`ShowPrice`, `quickBoxesProductMissing`, `quickBoxChoose`/`Empty`/`clickToAdd`, picker strings, layer labels, out-of-stock translation, etc. |
| `js/settings/settings.js` | Dead code removed: `var _qbd=document.getElementById('settings-quick-boxes-display');if(_qbd&&settings['quickBoxesDisplay'])_qbd.value=settings['quickBoxesDisplay']` |
| `tools/test-quick-boxes.js` | New test harness (syntax/load-order/quick-boxes assertions; exercises classic/modern/fallback/out-of-stock/legacy migration) |

### Key Design Improvements Over the Previous "Mess":

1. **Single source of truth**: 3 boolean parts replace the 7-value `quickBoxesDisplay` string + `data-qb-display` attribute duplication
2. **One context-menu system**: `cart-name-style.js` is the sole owner; dead `showQuickBoxMenu`/`onQuickBoxRowContext` etc. removed from `quick-boxes.js`
3. **No forced cache refresh**: Uses `window._productsCache` + `dbGetAll('products')` fallback; never calls `refreshProductsCache()` on every render/click
4. **No duplicated tile+menu logic**: Modern tile rendering driven by `data-parts` attribute (`i`/`n`/`p`), not 7 per-mode CSS special cases
5. **Theme-correct CSS**: All colors via CSS variables (`--card-bg`, `--theme-border`, `--primary`) — no hardcoded dark-mode colors bypassing the 10-theme system
6. **Image fallback bug fixed**: `.quick-box{height:40px}` override from `modern-enhancements.css` resolved → now `min-height:64px; height:auto` on modern `.quick-box`, so 52px images are fully visible
7. **Never empty tile**: Guard forces `name=true` if all three parts are off
8. **Images**: `loading="lazy"`, `decoding="async"`, `onerror="qbImageFallback(this)"` falling back to deterministic initials badge
9. **89/89 verify.js still passing**: No broken scripts, no orphan js files, full shared-context load works
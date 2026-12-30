console['log']('🖨️\x20print.js\x20loading...');typeof window['printCart']!=='function'&&(window['printCart']=async function(){console['log']('🖨️\x20printCart\x20called\x20via\x20window'),await printReceipt(null);});function getCartData(){if(typeof window['cart']!=='undefined'&&window['cart']){if(Array['isArray'](window['cart'])&&window['cart']['length']>0x0)return window['cart'];}if(typeof window['getCart']==='function'){const _0xe9ae61=window['getCart']();if(_0xe9ae61&&Array['isArray'](_0xe9ae61)&&_0xe9ae61['length']>0x0)return _0xe9ae61;}return[];}function buildSaleDataFromCart(_0x3a4215){if(!_0x3a4215||_0x3a4215['length']===0x0)return null;const _0x4be792=_0x3a4215['map'](_0x47303f=>{const _0x32afe3=_0x47303f['reducedPrice']!==null&&_0x47303f['reducedPrice']!==undefined&&_0x47303f['reducedPrice']<_0x47303f['price'],_0x4aa908=_0x32afe3?_0x47303f['reducedPrice']:_0x47303f['price'],_0x3769f6=_0x47303f['qty']||0x1;return{'name':_0x47303f['name']||t("product"),'reference':_0x47303f['reference']||'—','qty':_0x3769f6,'originalPrice':_0x47303f['price']||0x0,'reducedPrice':_0x32afe3?_0x47303f['reducedPrice']:null,'soldPrice':_0x4aa908};}),_0x5747d5=typeof calculateTotals==='function'?calculateTotals('main'):null,_0x35d6e7=_0x5747d5?_0x5747d5['subtotal']:_0x4be792['reduce']((_0x550895,_0x59bfb9)=>_0x550895+_0x59bfb9['soldPrice']*_0x59bfb9['qty'],0x0),_0x38c64f=_0x5747d5?_0x5747d5['grandTotal']:_0x35d6e7;let _0x480c51=t('regularCustomer');const _0x22f938=document['getElementById']('checkout-customer-name');_0x22f938&&(_0x480c51=_0x22f938['textContent']||t('regularCustomer'));let _0x9fc25a=_0x38c64f,_0x1f5456=![];const _0x5bfda6=typeof getPaymentMethodData==='function'?getPaymentMethodData():null,_0x419871=_0x5bfda6&&_0x5bfda6['method']?_0x5bfda6['method']:null;if(_0x419871==='especes'){const _0x287be8=typeof DOM!=='undefined'&&DOM['amountPaidInput']?parseFloat(DOM['amountPaidInput']['value'])||0x0:0x0,_0x1991de=Math['min'](_0x287be8,_0x38c64f);if(_0x1991de>0x0&&_0x1991de<_0x38c64f)_0x9fc25a=_0x1991de,_0x1f5456=!![];else _0x1991de>0x0&&(_0x9fc25a=_0x38c64f);}else _0x419871==='credit'&&(_0x9fc25a=0x0,_0x1f5456=!![]);const _0x3fb9b3=_0x1f5456?Math['max'](0x0,_0x38c64f-_0x9fc25a):0x0,_0x287be8=typeof DOM!=='undefined'&&DOM['amountPaidInput']?parseFloat(DOM['amountPaidInput']['value'])||0x0:0x0,_0x7e3b54=Math['max'](0x0,_0x287be8-_0x38c64f);return{'items':_0x4be792,'subtotal':_0x35d6e7,'grandTotal':_0x38c64f,'isDebt':_0x1f5456,'remainingAmount':_0x3fb9b3,'customerName':_0x480c51,'amountPaid':_0x9fc25a,'paymentDetails':{'cashReceived':_0x287be8,'changeDue':_0x7e3b54}};}function createReceiptHTML(sale) {
  const lang = (typeof getCurrentLanguage === 'function') ? getCurrentLanguage() : 'fr';
  const rtl = (typeof isRtlLanguage === 'function') ? isRtlLanguage(lang) : false;
  const dir = rtl ? 'rtl' : 'ltr';
  const locale = (typeof getLocale === 'function') ? getLocale() : (rtl ? 'ar-DZ' : getLocale());
  const now = new Date();
  let dateStr;
  let timeStr;
  try {
    dateStr = now.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
    timeStr = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    dateStr = now.toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
    timeStr = now.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' });
  }
  const currency = (typeof getCurrency === 'function') ? getCurrency() : 'DA';
  const shopName = (typeof getShopName === 'function') ? getShopName() : 'VOLLAR';
  const showShop = window['__printLogoEnabled'] !== false;
  const showVat = window['__printVATDetailsEnabled'] === true;
  const showQr = window['__printQREnabled'] === true;
  const vatRate = (typeof settings !== 'undefined' && settings && settings['vatRate']) ? settings['vatRate'] : 0;
  const font = rtl
    ? "'Segoe UI', Tahoma, 'Noto Sans Arabic', Arial, sans-serif"
    : "'Courier New', Courier, monospace";
  const nameMax = rtl ? 26 : 18;
  const isReturn = !!sale['isReturnReceipt'];
  let itemsHtml = '';
  (sale['items'] || []).forEach(function (item) {
    const original = item['originalPrice'] != null ? item['originalPrice'] : (item['soldPrice'] != null ? item['soldPrice'] : 0);
    const reduced = (item['reducedPrice'] !== null && item['reducedPrice'] !== undefined) ? item['reducedPrice'] : null;
    const sold = item['soldPrice'] != null ? item['soldPrice'] : (reduced !== null ? reduced : original);
    const qty = item['qty'] || 1;
    const lineTotal = sold * qty;
    const name = (item['name'] || t('product')) + (item['variantName'] ? ' (' + item['variantName'] + ')' : '');
    const clipped = escapeHtml(name).substring(0, nameMax);
    const qtyText = qty % 1 === 0 ? qty.toString() : qty.toFixed(1);
    itemsHtml += '<div class="item"><span class="item-name">' + clipped +
      '</span><span class="item-price"><span dir="ltr">' + sold + ' x' + qtyText + '</span></span>' +
      '<span class="item-total"><span dir="ltr">' + formatPrice(lineTotal) + '</span></span></div>';
  });
  const grandTotal = sale['grandTotal'] || 0;
  const isDebt = sale['isDebt'] || false;
  const customerName = sale['customerName'] || t('regularCustomer');
  const amountPaid = sale['amountPaid'] || 0;
  const remaining = sale['remainingAmount'] || 0;
  const itemCount = (sale['items'] || []).reduce(function (sum, item) { return sum + (item['qty'] || 1); }, 0);
  let qrHtml = '';
  if (showQr && typeof window['qrToTable'] === 'function') {
    const payload = [shopName,
      t('date') + ': ' + dateStr + ' ' + timeStr,
      t('total') + ': ' + formatPrice(grandTotal) + ' ' + currency,
      '#N' + String(Math.floor(Date.now() / 1000)).slice(-6)].join(' | ');
    const qrTable = window['qrToTable'](payload);
    qrHtml = '<div class="qr-wrapper">' + qrTable + '<div class="qr-caption">' + t('receipt.c4bfa44e') + '</div></div>';
  }
  const number = String(Math.floor(Date.now() / 1000)).slice(-6);
  const curHtml = escapeHtml(currency);
  let vatHtml = '';
  if (showVat && vatRate > 0) {
    const ht = grandTotal / (1 + vatRate / 100);
    vatHtml = '<div class="hr"></div>' +
      '<div style="display:flex;justify-content:space-between;font-size:7pt"><span>' + t('receipt.2ca17ae6') + '</span><span dir="ltr">' + ht.toFixed(2) + ' ' + curHtml + '</span></div>' +
      '<div style="display:flex;justify-content:space-between;font-size:7pt"><span>' + t('receiptVatLabel') + ' ' + vatRate + '%</span><span dir="ltr">' + (grandTotal - ht).toFixed(2) + ' ' + curHtml + '</span></div>' +
      '<div class="hr"></div>';
  }
  let payHtml = '';
  const pd = sale['paymentDetails'] || {};
  const cashReceived = Number(pd['cashReceived']) || 0;
  const changeDue = Number(pd['changeDue']) || 0;
  function amountBox(label, value) {
    return '<div class="amount-box">' + label + ' <span dir="ltr">' + formatPrice(value) + ' ' + curHtml + '</span></div>';
  }
  if (isDebt) {
    if (amountPaid > 0) payHtml += amountBox(t('receiptPaidLabel'), amountPaid);
    payHtml += amountBox(t('receipt.2561e014'), remaining);
  } else {
    payHtml += amountBox(t('receiptPaidLabel'), amountPaid);
    if (cashReceived > 0) {
      payHtml += amountBox(t('receiptCashReceived'), cashReceived);
      payHtml += amountBox(t('receiptChangeDue'), changeDue);
    }
  }
  const statusClass = isReturn ? 'return' : (isDebt ? 'debt' : 'paid');
  const statusText = isReturn ? t('receiptStatusReturn') : (isDebt ? t('receiptStatusDebt') : t('receiptStatusPaid'));
  const css =
    '*{margin:0;padding:0;box-sizing:border-box}' +
    'body{margin:0;padding:0;background:#fff;color:#000;font-family:' + font + ';font-size:9pt;line-height:' + (rtl ? '1.45' : '1.2') + ';direction:' + dir + '}' +
    '.receipt{width:72mm;max-width:100%;margin:0 auto;padding:2mm 3mm;overflow:hidden;font-family:' + font + ';direction:' + dir + '}' +
    '.hr{border:none;border-top:1px dashed #000;margin:2px 0}' +
    '.hr-thick{border:none;border-top:2px solid #000;margin:3px 0}' +
    '.shop-name{font-size:11pt;font-weight:900;text-align:center;letter-spacing:1px;text-transform:uppercase}' +
    '.tagline{font-size:7pt;font-weight:700;text-align:center;letter-spacing:1px;padding:1px 0}' +
    '.datetime{font-size:7pt;text-align:center}' +
    '.customer-row{padding:1px 0;font-size:8pt;border-bottom:1px solid #000;margin-bottom:2px;overflow:hidden;white-space:nowrap}' +
    '.customer-row .label{font-weight:600}' +
    '.customer-row .value{font-weight:700}' +
    '.items-header{display:flex;justify-content:space-between;font-size:7pt;font-weight:700;padding:1px 0;border-bottom:1px solid #000;margin-bottom:1px}' +
    '.item{display:flex;justify-content:space-between;align-items:baseline;padding:1px 0;font-size:8pt;border-bottom:1px dotted #ccc}' +
    '.item:last-child{border-bottom:1px solid #000}' +
    '.item-name{flex:1 1 auto;font-size:8pt;font-weight:600;padding:0 2px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}' +
    '.item-price{flex:0 0 32%;font-size:7pt;text-align:center;white-space:nowrap}' +
    '.item-total{flex:0 0 24%;font-size:8pt;text-align:end;font-weight:700;white-space:nowrap}' +
    '.items-count{text-align:end;font-size:6pt;color:#666;padding:1px 0}' +
    '.grand-total{border-top:2px solid #000;border-bottom:2px solid #000;padding:2px 4px;margin:3px 0;font-size:11pt;font-weight:900;display:flex;justify-content:space-between}' +
    '.grand-total span:first-child{text-transform:uppercase}' +
    '.amount-box{font-size:8pt;font-weight:700;text-align:center;padding:2px;border:1px solid #000;margin:2px 0}' +
    '.status{text-align:center;font-weight:900;font-size:9pt;letter-spacing:1px;padding:2px;border:1px solid #000;margin:2px 0}' +
    '.status.paid{border-style:double}' +
    '.status.debt{border:2px solid #000}' +
    '.status.return{border:2px solid #e74c3c;color:#e74c3c;font-weight:900}' +
    '.footer{margin-top:3px;text-align:center;border-top:1px solid #000;padding-top:2px}' +
    '.footer .thanks{font-size:9pt;font-weight:900}' +
    '.footer .small{font-size:6pt;color:#666}' +
    '.footer .number{font-size:6pt;color:#999}' +
    '.stars{text-align:center;font-size:6pt;color:#888;letter-spacing:2px;padding:1px 0}' +
    '.qr-wrapper{text-align:center;margin:3px 0;padding:2px;border:1px solid #000}' +
    '.qr-wrapper .qr-grid{image-rendering:pixelated;width:96px;height:96px;margin:0 auto}' +
    '.qr-caption{font-size:6pt;font-weight:700;letter-spacing:2px;margin-top:1px}' +
    (rtl ? 'html[dir="rtl"] *{letter-spacing:normal!important}' : '') +
    '@page{size:auto;margin:0}' +
    '@media print{body{padding:2mm 3mm}.item{break-inside:avoid}}';
  return '<!DOCTYPE html><html lang="' + escapeHtml(lang) + '" dir="' + dir + '"><head><meta charset="UTF-8"><title>' +
    t(isReturn ? 'receipt.403bec41' : 'receipt.5c009455') + '</title><style>' + css + '</style></head><body><div class="receipt">' +
    (showShop ? '<div class="shop-name">' + escapeHtml(shopName) + '</div>' : '') +
    '<div class="tagline">' + (isReturn ? t('receipt.403bec41') : t('receipt.b8c90aea')) + '</div>' +
    '<div class="datetime">' + escapeHtml(dateStr) + '  ' + escapeHtml(timeStr) + '</div>' +
    '<div class="hr-thick"></div>' +
    '<div class="customer-row"><span class="label">' + t('receipt.9c5b4ff1') + ' </span><span class="value">' + escapeHtml(customerName) + '</span></div>' +
    '<div class="hr"></div>' +
    '<div class="items-header"><span style="flex:1 1 auto">' + t('receipt.4360c2dc') + '</span>' +
    '<span style="flex:0 0 32%;text-align:center">' + t('analytics.2d5eddef') + '</span>' +
    '<span style="flex:0 0 24%;text-align:end">' + t('total') + '</span></div>' +
    itemsHtml +
    '<div class="items-count">' + t('receiptItemsCount', { count: itemCount }) + '</div>' +
    '<div class="grand-total"><span>' + (isReturn ? t('returnRefundLabel') : t('total')) + '</span><span dir="ltr">' + formatPrice(grandTotal) + ' ' + curHtml + '</span></div>' +
    vatHtml + payHtml + qrHtml +
    '<div class="hr-thick"></div>' +
    '<div class="status ' + statusClass + '">' + statusText + '</div>' +
    '<div class="hr-thick"></div>' +
    '<div class="stars">- - - - - - - - - - - - - - - -</div>' +
    '<div class="footer">' +
    '<div class="thanks">' + t('receiptThanks') + '</div>' +
    '<div class="small">' + t('receipt.f087465f') + '</div>' +
    '<div class="number">#' + number + '</div>' +
    '</div></div></body></html>';
}
let printIframe=null;function getPrintIframe(){return!printIframe&&(printIframe=document['createElement']('iframe'),printIframe['id']='print-iframe',printIframe['setAttribute']('title',t("receipt.e4fa3788")),printIframe['style']['cssText']='position:fixed;left:-9999px;top:0;width:80mm;height:297mm;border:none;background:#fff;',document['body']['appendChild'](printIframe),console['log']('🖨️\x20Print\x20iframe\x20created')),printIframe;}function loadPrintIframe(_0x2cac0d){return new Promise(function(_0xf59002){const _0xfa79f0=getPrintIframe();let _0x182256=![];function _0x50ee2c(){if(_0x182256)return;_0x182256=!![],_0xf59002(_0xfa79f0);}_0xfa79f0['addEventListener']('load',_0x50ee2c,{'once':!![]}),_0xfa79f0['srcdoc']=_0x2cac0d,setTimeout(_0x50ee2c,0x190);});}function _extractPrintCSS(html) {
  const m = String(html).match(/<style>([\s\S]*?)<\/style>/i);
  if (!m) return '';
  let css = m[1];
  let out = '';
  let i = 0;
  while (i < css.length) {
    const rest = css.slice(i);
    const idx = rest.search(/@media\s+print\s*\{/i);
    if (idx < 0) { out += rest; break; }
    const start = i + idx;
    out += css.slice(i, start);
    let j = css.indexOf('{', start) + 1;
    let depth = 1;
    while (j < css.length && depth > 0) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') depth--;
      j++;
    }
    i = j;
  }
  return out.replace(/@page\s*\{[^{}]*\}/gi, '').trim();
}
function _extractPrintBody(html) {
  const m = String(html).match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  return m ? m[1].trim() : String(html);
}
function _extractHtmlAttr(html, name) {
  const m = String(html).match(/<html\b[^>]*\bdir="([^"]+)"/i);
  if (name === 'dir') return m ? m[1] : '';
  const l = String(html).match(/<html\b[^>]*\blang="([^"]+)"/i);
  return name === 'lang' && l ? l[1] : '';
}
function buildPrintSnippet(html) {
  const css = _extractPrintCSS(html);
  return '<style>@page{size:auto;margin:0}' +
    '@media print{' + css + '.item{break-inside:avoid}}</style>' +
    _extractPrintBody(html);
}
function printHTML(html, copies, silent) {
  const root = document.createElement('div');
  root.id = 'print-root';
  const dir = _extractHtmlAttr(html, 'dir');
  const lang = _extractHtmlAttr(html, 'lang');
  if (dir) root.setAttribute('dir', dir);
  if (lang) root.setAttribute('lang', lang);
  document.body.appendChild(root);
  root.innerHTML = buildPrintSnippet(html);
  const totalCopies = copies || 1;
  let remaining = totalCopies;
  let printed = 0;
  let closed = false;
  function closeRoot() {
    if (closed) return;
    closed = true;
    if (root.parentNode) root.parentNode.removeChild(root);
  }
  function onAfterPrint() {
    printed++;
    if (printed >= totalCopies) closeRoot();
  }
  if (window.addEventListener) window.addEventListener('afterprint', onAfterPrint);
  setTimeout(closeRoot, Math.max(5000, totalCopies * 8000));
  function doPrint() {
    window.focus();
    try {
      if (silent && window['vollarApp'] && typeof window['vollarApp']['printSilent'] === 'function') {
        window['vollarApp']['printSilent']({ printer: localStorage.getItem('posLastPrinter') || '' }).then(function (r) {
          if (r && r.ok === false) {
            console.error('Silent print error:', r.error);
            showToast(t('printError'), 'error');
          }
        }).catch(function (err) {
          console.error('Silent print error:', err);
          showToast(t('printError'), 'error');
        });
      } else {
        window.focus();
        window.print();
      }
    } catch (e) {
      console.error('Print error:', e);
      showToast(t('printError'), 'error');
    }
    remaining--;
    if (remaining > 0) setTimeout(doPrint, 1200);
  }
  setTimeout(doPrint, 60);
  return true;
}
window['printHTML']=printHTML;async function printReceipt(_0x32d88a,_0x32d88b){try{console['log']('🖨️\x20Direct\x20printing...');let _0x52e317=null;if(_0x32d88a&&_0x32d88a['items']&&_0x32d88a['items']['length']>0x0)_0x52e317=_0x32d88a;else{const _0x504275=getCartData();if(_0x504275&&_0x504275['length']>0x0)_0x52e317=buildSaleDataFromCart(_0x504275);else{if(typeof window['dbGetAll']==='function')try{const _0x58c72c=await window['dbGetAll']('sales');if(_0x58c72c&&_0x58c72c['length']>0x0){const _0x29721c=_0x58c72c[_0x58c72c['length']-0x1];_0x29721c['items']&&_0x29721c['items']['length']>0x0&&(_0x52e317={'items':_0x29721c['items']['map'](_0x35e6da=>({'name':_0x35e6da['name']||t("product"),'reference':_0x35e6da['reference']||'—','qty':_0x35e6da['qty']||0x1,'originalPrice':_0x35e6da['originalPrice']||_0x35e6da['soldPrice']||0x0,'reducedPrice':_0x35e6da['reducedPrice']!==null&&_0x35e6da['reducedPrice']!==undefined&&_0x35e6da['reducedPrice']<_0x35e6da['originalPrice']?_0x35e6da['reducedPrice']:null,'soldPrice':_0x35e6da['soldPrice']||_0x35e6da['originalPrice']||0x0,'variantName':_0x35e6da['variantName']||undefined})),'grandTotal':_0x29721c['grandTotal']||0x0,'subtotal':_0x29721c['subtotal']||0x0,'amountPaid':_0x29721c['amountPaid']||0x0,'isDebt':_0x29721c['isDebt']||![],'remainingAmount':_0x29721c['remainingAmount']||0x0,'customerName':_0x29721c['customerName']||t('regularCustomer')});}}catch(_0x795e45){console['error']('DB\x20error:',_0x795e45);}}}if(!_0x52e317||!_0x52e317['items']||_0x52e317['items']['length']===0x0)return showToast(t('noArticlesPrint'),'error'),{'success':![]};const _0x5da328=createReceiptHTML(_0x52e317),_0x97c842=window['__printTwoCopies']===!![],_0x15a174=typeof window['printHTML']==='function'&&window['printHTML'](_0x5da328,_0x97c842?0x2:0x1,_0x32d88b==='silent');if(!_0x15a174){const _0x56c10c=await loadPrintIframe(_0x5da328);setTimeout(function(){try{const _0x1b2a3d=_0x56c10c['contentWindow'];_0x1b2a3d&&_0x1b2a3d['document']&&_0x1b2a3d['document']['body']&&typeof _0x1b2a3d['print']==='function'?(_0x1b2a3d['focus'](),_0x1b2a3d['print'](),_0x97c842&&setTimeout(function(){try{_0x1b2a3d['print']();}catch(_0x413594){console['error']('Second\x20print\x20error:',_0x413594);}},0x2bc)):window['print'](),showToast(t('printSent'),'success');}catch(_0x1c48a1){console['error']('Print\x20error:',_0x1c48a1),showToast(t('printError'),'error');}finally{try{if(_0x56c10c)_0x56c10c['srcdoc']='';}catch(_0x4cdc6a){}}},0x12c);}return showToast(t('printSent'),'success'),{'success':!![]};}catch(_0x68c720){return console['error']('Print\x20error:',_0x68c720),showToast(t('error')+':\x20'+_0x68c720['message'],'error'),{'success':![]};}}window['printSale']=async function(_0x878fbd){if(!_0x878fbd||!_0x878fbd['items']){showToast(t('printFunctionUnavailable'),'error');return;}let _0x580553=_0x878fbd['items'];if(typeof _0x580553==='string')try{_0x580553=JSON['parse'](_0x580553);}catch{_0x580553=[];}if(!_0x580553||_0x580553['length']===0x0){showToast(t('noArticlesPrint'),'error');return;}const _cashReceived=_0x878fbd['amountPaid']||0x0,_chg=Math['max'](0x0,_cashReceived-(_0x878fbd['grandTotal']||0x0));const _0x162bd8={'items':_0x580553['map'](_0x24b0f4=>({'name':_0x24b0f4['name']||t("product"),'reference':_0x24b0f4['reference']||_0x24b0f4['barcode']||'—','qty':_0x24b0f4['qty']||_0x24b0f4['quantity']||0x1,'originalPrice':_0x24b0f4['originalPrice']!=null?_0x24b0f4['originalPrice']:_0x24b0f4['soldPrice']!=null?_0x24b0f4['soldPrice']:_0x24b0f4['price']||0x0,'reducedPrice':_0x24b0f4['reducedPrice']!==null&&_0x24b0f4['reducedPrice']!==undefined&&_0x24b0f4['reducedPrice']<(_0x24b0f4['originalPrice']!=null?_0x24b0f4['originalPrice']:_0x24b0f4['soldPrice']!=null?_0x24b0f4['soldPrice']:_0x24b0f4['price'])?_0x24b0f4['reducedPrice']:null,'soldPrice':_0x24b0f4['soldPrice']!=null?_0x24b0f4['soldPrice']:_0x24b0f4['price']||0x0,'variantName':_0x24b0f4['variantName']||undefined})),'grandTotal':_0x878fbd['grandTotal']||0x0,'subtotal':_0x878fbd['subtotal']||0x0,'amountPaid':_cashReceived,'isDebt':_0x878fbd['isDebt']||![],'remainingAmount':_0x878fbd['remainingAmount']||0x0,'customerName':_0x878fbd['customerName']||t('regularCustomer'),'paymentDetails':{'cashReceived':_cashReceived,'changeDue':_chg}};await printReceipt(_0x162bd8);},window['printReceipt']=printReceipt,window['loadPrintIframe']=loadPrintIframe,window['printCart']=async function(){console['log']('🖨️\x20printCart\x20called\x20-\x20Direct\x20print'),await printReceipt(null);},window['testPrint']=async function(){console['log']('🖨️\x20testPrint\x20called');const _0xdd101d={'grandTotal':0x5e6,'amountPaid':0x5e6,'isDebt':![],'remainingAmount':0x0,'customerName':'Fatima\x20Benali','items':[{'name':'Mouchoir\x2050pcs','reference':'MO-050','qty':0x2,'originalPrice':0x96,'reducedPrice':null},{'name':'Écharpe\x20en\x20soie','reference':'EC-SOIE-12','qty':0x1,'originalPrice':0x3b6,'reducedPrice':0x352},{'name':'Ruban\x20satiné\x203m','reference':'RB-SAT-3M','qty':0x3,'originalPrice':0x78,'reducedPrice':null},{'name':'Boutons\x20perle\x20lot','reference':'BP-010','qty':0x4,'originalPrice':0x55,'reducedPrice':0x4b}]};await printReceipt(_0xdd101d);},console['log']('🖨️\x20Print\x20module\x20loaded\x20-\x20IFRAME\x20srcdoc\x20(isolated\x20document)'),console['log']('💡\x20Type\x20testPrint()\x20to\x20test'),console['log']('💡\x20Type\x20printCart()\x20to\x20print\x20current\x20cart'),console['log']('💡\x20Press\x20Down\x20Arrow\x20⬇️\x20to\x20print');
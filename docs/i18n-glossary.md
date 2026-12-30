# i18n Glossary — French → Arabic (Modern Standard Arabic, retail/POS)

Use these terms consistently in `js/core/i18n-ar.js` and in new UI strings.
French stays the default language. Stored data (product names, customer names, notes) is never translated.

| Français | العربية | Notes |
|---|---|---|
| Caisse / Point de vente | الصندوق / نقطة البيع | "Caisse" = الصندوق; "vue Caisse" = شاشة الصندوق |
| Vente | البيع / عملية بيع | action = البيع; sale record = عملية بيع |
| Articles | المقالات | items in cart/sale; singular receipt label = المقال |
| Panier | السلة | |
| Produit | المنتج | |
| Stock | المخزون | |
| Inventaire | الجرد | stocktake = الجرد |
| Client | العميل | plural العملاء |
| Fournisseur | المورّد | plural المورّدون |
| Dépense | المصروف | plural المصاريف |
| Recette / Chiffre d'affaires | الإيرادات / رقم الأعمال | use الإيرادات in charts and Z-report |
| Bénéfice / Profit | الربح | net profit = الربح الصافي |
| Marge | الهامش | |
| Remise | الخصم | |
| Promotion | العرض الترويجي | plural العروض |
| Prix | السعر | purchase price = سعر الشراء; sale price = سعر البيع |
| Quantité | الكمية | |
| Sous-total | المجموع الفرعي | |
| Total | الإجمالي | grand total = الإجمالي العام |
| Payé | مدفوع | unpaid = غير مدفوع; partial = جزئي |
| Crédit / Dette | آجل / دين | payment method "Crédit" = آجل; debt = دين |
| Espèces | نقداً | payment method |
| Carte | بطاقة | |
| Virement | تحويل | |
| Chèque | شيك | |
| Paiement | الدفع | payment method = وسيلة الدفع |
| Monnaie / Rendu | الباقي | change returned; receipt labels: المدفوع / المستلم / الباقي |
| Retour | الإرجاع | return record = إرجاع; return receipt = إيصال إرجاع |
| Remboursement | الاسترداد | refunded = مسترد |
| Ticket / Reçu | الإيصال | ticket de caisse = إيصال البيع |
| Imprimante | الطابعة | |
| Scanner | الماسح الضوئي | scan = مسح |
| Code-barres | الرمز الشريطي | barcode |
| Variante | المتغير | product variant |
| Lot / Péremption | الدفعة / انتهاء الصلاحية | |
| Unité | الوحدة | pièce = قطعة; mètre = متر |
| Paquet / Pack | العبوة | |
| Seuil stock bas | الحد الأدنى للمخزون المنخفض | |
| Stock négatif | المخزون السالب | |
| Session de caisse | جلسة الصندوق | |
| Fond de caisse | عهدة الصندوق | opening float = رصيد الصندوق الافتتاحي |
| Mouvement | الحركة | cash in/out = إدخال/مخرج |
| Clôture | الإغلاق | close day = إغلاق اليوم |
| Rapport Z / X | تقرير Z / X | |
| TVA | الرسم على القيمة المضافة | HT = بدون رسم; TTC = مع الرسم; short receipt line = الرسم |
| HT / TTC | بدون رسم / مع الرسم | |
| Arrondi | التقريب | |
| Sauvegarde | النسخة الاحتياطية | backup |
| Restauration | الاستعادة | restore |
| Exporter / Importer | تصدير / استيراد | |
| Paramètres | الإعدادات | |
| Utilisateur | المستخدم | |
| Administrateur / Caissier / Gérant | مسؤول / أمين صندوق / مسيّر | |
| PIN | رمز PIN | never translated to "PIN" alone if clarity needed |
| Code de récupération | رمز الاسترداد | |
| Licence / Activation | الترخيص / التفعيل | |
| Statistiques | الإحصائيات | |
| Tableau de bord | لوحة المعلومات | |
| Période | الفترة | |
| Aujourd'hui | اليوم | |
| Ce mois / Mois dernier | هذا الشهر / الشهر الماضي | |
| Client rapide | العميل السريع | |
| Bouton | الزر | |
| Actions irréversibles | إجراءات لا رجعة فيها | |

## Untranslated by design

- Brand and product names: `Vollar`, `Vollar POS`, `Shopify`, `Lightspeed`, `BaridiMob`, `CCP`, `WhatsApp`, `Telegram`, `GitHub`, `Windows`.
- Physical keyboard key names shown in shortcut UIs: `Escape`, `Enter`, `Tab`, `Backspace`, `Delete`, `Shift`, `Control`, `Alt`, `Meta`, `Caps Lk`, `Space`, `Spacebar`, function keys.
- Font names in the button style picker: `Tahoma`, `Serif`, `Georgia`, `Mono`, `Impact`.
- Demo/sample names in the receipt preview (`Fatima Benali`, sample product names).
- Technical console/IDB log messages and CSS class names.

## Step 6 labels (expenses and receipt counts)

| Français | العربية | Notes |
|---|---|---|
| Planifiée | مخطّط لها | badge for a future expense date |
| Récurrente | متكرر | badge for a recurring expense |
| En pause | متوقف مؤقتاً | recurring expense paused |
| Prochaine date | التاريخ القادم | next occurrence label |
| Reprendre la récurrence | استئناف التكرار | button title |
| Mettre la récurrence en pause | إيقاف التكرار مؤقتاً | button title |
| Tous les paiements | كل وسائل الدفع | filter option |
| Aucune dépense | لا توجد مصاريف | empty chart tooltip |
| vs mois dernier | مقارنة بالشهر الماضي | month comparison |
| {{count}} dépense(s) | {{count}} مصروف/مصاريف | count labels |

## Rules

- Every new user-visible string uses `t('area.key')` in JS and `data-i18n*` in HTML. Do not hardcode French.
- Keep `{{param}}` placeholders identical in French and Arabic.
- Numbers: Western digits by default; the optional `settings.digits = 'arabic'` setting controls Arabic-Indic digits.
- Currency symbol comes from `settings.currency` (default `DA`) and is never translated.

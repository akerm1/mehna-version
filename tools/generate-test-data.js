// === TEST DATA GENERATOR: 2 years of POS data =================================
// Generates a large backup JSON file to test performance/lag.
// Run: node tools/generate-test-data.js
// Output: test_backup_2years_<timestamp>.json in repo root
// Import via Settings -> "Restaurer sauvegarde (.json)" or "Sauvegarde complète" -> Import
// ============================================================================

const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// CONFIGURATION - adjust these to control data volume
// ---------------------------------------------------------------------------
const CONFIG = {
  days: 730,                    // 2 years
  productsCount: 500,           // number of products
  customersCount: 200,          // number of customers
  suppliersCount: 20,           // number of suppliers
  salesPerDay: { min: 30, max: 80 },  // sales per day (random in range)
  itemsPerSale: { min: 1, max: 8 },   // items per sale
  expensesCount: 2500,          // total expenses over 2 years
  purchasesCount: 1000,         // total purchase orders over 2 years
  vatRate: 19,                  // VAT %
  currency: 'DA',
  startDate: new Date('2024-01-01'),
  // --- Visual checkout (Step 4) ---
  imageDataCount: 400,          // products carrying an imageData data URL
  imageMinKB: 4,                // data URL size range (matches the ≤60KB import pipeline)
  imageMaxKB: 55,
};

// Run with --no-images to generate the baseline fixture (no imageData).
const NO_IMAGES = process.argv.includes('--no-images');

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randItem(arr) { return arr[randInt(0, arr.length - 1)]; }
function randDate(start, end) { return new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime())); }
function formatDate(d) { return d.toISOString(); }
function formatDateShort(d) { return d.toISOString().slice(0, 10); }
function addDays(date, days) { const d = new Date(date); d.setDate(d.getDate() + days); return d; }

// ---------------------------------------------------------------------------
// SEED DATA
// ---------------------------------------------------------------------------
const CATEGORIES = [
  { name: 'Tissus', unit: 'mètre' },
  { name: 'Mercerie', unit: 'pièce' },
  { name: 'Accessoires', unit: 'pièce' },
  { name: 'Couture', unit: 'mètre' },
  { name: 'Linge de maison', unit: 'pièce' },
  { name: 'Enfant', unit: 'pièce' },
  { name: 'Broderie', unit: 'pièce' },
  { name: 'Robes & Prêt-à-porter', unit: 'pièce' }
];

const PRODUCT_POOL = [
  { cat: 'Tissus', names: ['Tissu satin uni', 'Tissu crêpe', 'Tissu georgette', 'Tissu coton popeline', 'Tissu soie pure', 'Tissu velours', 'Tissu dentelle', 'Tissu mousseline', 'Tissu organza', 'Tissu toilé', 'Tissu jean', 'Tissu lin', 'Tissu gabardine', 'Tissu polyester', 'Tissu viscose', 'Tissu sherpa', 'Tissu tulle', 'Tissu brocart', 'Tissu doublure', 'Tissu éponge', 'Tissu jacquard', 'Tissu chambray', 'Tissu flanelle', 'Tissu denim', 'Tissu cuir', 'Tissu simili', 'Tissu micropolaire', 'Tissu nid d\'abeille', 'Tissu wax', 'Tissu bazin'], base: 450 },
  { cat: 'Mercerie', names: ['Bobine fil à coudre', 'Aiguilles à coudre', 'Paquet aiguilles machine', 'Ruban mètre ruban', 'Épingles de couture', 'Ciseaux de couture', 'Dé à coudre', 'Fil à broder', 'Élastique en rouleau', 'Boutons assortis', 'Zips métalliques', 'Craie tailleur', 'Enfile-aiguille', 'Bobine fil overlock', 'Velcro autocollant', 'Tirette zip', 'Patron de couture', 'Marqueur textile', 'Règle de couture', 'Aiguilles à tricoter', 'Crochet tricot', 'Anneaux marqueurs', 'Compteur rangs', 'Aiguilles circulaires', 'Câble aiguilles', 'Butoir mailles', 'Ruban adhésif', 'Colle textile', 'Thermocollant', 'Entredouble'], base: 90 },
  { cat: 'Accessoires', names: ['Perles de rocaille', 'Strass thermocollants', 'Biais en coton', 'Galon de finition', 'Passementerie', 'Rubans satin', 'Fermeture invisible', 'Soutache', 'Bande de boutonnière', 'Ruban dentelle', 'Paillettes', 'Perles en bois', 'Chaîne dorée', 'Antenne de sac', 'Carré de mousseline', 'Turban prêt à porter', 'Ruban velours', 'Médaillon décoratif', 'Franges', 'Bride de sac', 'Pompons', 'Glands', 'Appliqués floraux', 'Boutons nacrés', 'Boutons jean', 'Pressions', 'Œillets', 'Crochets', 'Agrafes', 'Baleines'], base: 140 },
  { cat: 'Couture', names: ['Mètre de soie', 'Mètre de coton', 'Mètre de lin', 'Mètre de polyester', 'Mètre de crêpe', 'Mètre de satin', 'Mètre de tulle', 'Mètre de velours', 'Mètre de georgette', 'Mètre de popeline', 'Mètre de gabardine', 'Mètre de mousseline', 'Mètre de viscose', 'Mètre de brocart', 'Mètre de dentelle', 'Mètre d\'organza', 'Mètre de sherpa', 'Mètre de doublure', 'Mètre de toilé', 'Mètre de jean', 'Mètre de chambray', 'Mètre de flanelle', 'Mètre de denim', 'Mètre de cuir', 'Mètre de simili'], base: 520 },
  { cat: 'Linge de maison', names: ['Plaid tissé', 'Serviette de bain', 'Nappe en coton', 'Housse d\'oreiller', 'Drap-housse', 'Taie d\'oreiller', 'Rideau prêt à poser', 'Tapis de bain', 'Housse de couette', 'Sac de rangement', 'Couverture polaire', 'Manchette de cuisine', 'Linge vaisselle', 'Tapis de couloir', 'Coussin décoratif', 'Jeté de lit', 'Parure de lit', 'Essuie-mains', 'Confection serviette', 'Torchon', 'Nappe enduit', 'Housse de chaise', 'Cache-sommier', 'Protège-matelas'], base: 380 },
  { cat: 'Enfant', names: ['Popeline enfant', 'Tissu coton enfant', 'Vichy enfant', 'Motif mignon', 'Mousseline bébé', 'Éponge bébé', 'Satin enfant', 'Tulle enfant', 'Velours enfant', 'Imprimé ours', 'Coton minky', 'Soupline enfant', 'Gaze bébé', 'Flanelle enfant', 'Tissu broderie anglaise', 'Jacquard enfant', 'Coton biologique', 'Molleton enfant', 'Voilage enfant', 'Crêpe de Chine enfant', 'Tissu dinosaures', 'Tissu licornes', 'Tissu voitures', 'Tissu fleurs'], base: 310 },
  { cat: 'Broderie', names: ['Broderie anglaise', 'Ruban brodé', 'Tulle brodé', 'Bordure brodée', 'Apprêt broderie', 'Mètre broderie main', 'Dentelle brodée', 'Filet brodé', 'Organza brodé', 'Satin brodé', 'Voile brodé', 'Ajouré', 'Passepoil brodé', 'Galon brodé', 'Feston brodé', 'Mousseline brodée', 'Coton brodé', 'Séquins brodés', 'Braies brodées', 'Étamine brodée', 'Point de croix', 'Canevas', 'Toile à broder', 'Fil mouliné', 'Métallique'], base: 230 },
  { cat: 'Robes & Prêt-à-porter', names: ['Robe caftan', 'Robe karakou', 'Robe soirée', 'Robe de cérémonie', 'Blouse tunisienne', 'Costume traditionnel', 'Robe de mariage', 'Caftan de fête', 'Robe de ville', 'Ensemble gandoura', 'Robe brodée', 'Cape féminine', 'Robe enfant fête', 'Robe de printemps', 'Caftan moderne', 'Robe d\'été', 'Ensemble karakou', 'Robe de bal', 'Gandoura de nuit', 'Robe chaby', 'Veste traditionnelle', 'Pantalon large', 'Tunique brodée', 'Jupe longue'], base: 1800 }
];

const CUSTOMER_FIRST = ['Ahmed', 'Fatima', 'Mohamed', 'Aicha', 'Karim', 'Leila', 'Youssef', 'Samia', 'Omar', 'Nadia', 'Rachid', 'Amina', 'Hassan', 'Khadija', 'Ali', 'Zineb', 'Mehdi', 'Salima', 'Tarik', 'Houda'];
const CUSTOMER_LAST = ['Benali', 'Bouazza', 'Cherif', 'Djelloul', 'Ferhat', 'Guennoun', 'Haddad', 'Ibrahim', 'Jabri', 'Khelifi', 'Larbi', 'Mansouri', 'Nait', 'Ouali', 'Rahmani', 'Saadi', 'Toumi', 'Yahia', 'Zerrouki', 'Boumediene'];
const CUSTOMER_CITIES = ['Alger', 'Oran', 'Constantine', 'Annaba', 'Blida', 'Batna', 'Sétif', 'Sidi Bel Abbès', 'Béjaïa', 'Tlemcen', 'Ouargla', 'Tizi Ouzou', 'Béchar', 'Mostaganem', 'Bordj Bou Arreridj', 'Bouira', 'El Oued', 'Khenchela', 'Tébessa', 'Saïda'];

const SUPPLIER_NAMES = [
  'Tissus Atlas Blida', 'Soieries Modernes Alger', 'Textile Sahel Oran',
  'Grand Textile Constantine', 'Tissus Tlemcen Tissu', 'Dépôt Tissus Annaba',
  'Fournitures Sétif', 'Textile Béjaïa', 'Tissus Batna', 'Soie & Coton Alger',
  'Textile Sahara Ouargla', 'Tissus Kabylie Tizi-Ouzou', 'Import Cloth Tlemcen',
  'Laine & Tissus Chlef', 'Textile Est Constantine', 'Tissus Centre Alger',
  'Velours & Dentelle Oran', 'Mercerie Universelle Alger', 'Fournitures Couture Sétif',
  'Tissus Prestige Algérois'
];

const EXPENSE_CATEGORIES = ['Loyer', 'Électricité', 'Eau', 'Gaz', 'Salaires', 'Transport', 'Fournitures', 'Maintenance', 'Impôts / Taxes', 'Publicité', 'Assurance', 'Autre'];
const PAYMENT_METHODS = ['Espèces', 'Carte', 'Virement', 'Chèque', 'Crédit'];

// ---------------------------------------------------------------------------
// GENERATORS
// ---------------------------------------------------------------------------

function generateCategories() {
  return CATEGORIES.map((c, i) => ({ id: i + 1, name: c.name, unit: c.unit, sortOrder: i }));
}

function generateSuppliers() {
  return SUPPLIER_NAMES.slice(0, CONFIG.suppliersCount).map((name, i) => {
    const id = i + 1;
    return {
      id: id,
      name: name,
      phone: '0' + (5 + (id % 3)) + ' ' + String(10000000 + id * 777777).slice(0, 8),
      address: 'Zone industrielle, ' + CUSTOMER_CITIES[i % CUSTOMER_CITIES.length],
      email: 'contact' + id + '@' + name.toLowerCase().replace(/[^a-z0-9]+/g, '') + '.dz',
      nif: String(2000000000 + id * 111).slice(0, 10),
      createdAt: addDays(CONFIG.startDate, -randInt(30, 365)).toISOString()
    };
  });
}

function generateProducts(suppliers) {
  const products = [];
  let barcode = 200000001;
  let id = 1;

  // Deterministic fake JPEG data URLs for the visual checkout grid. Base64
  // decodes to a JPEG "FF D8 FF" prefix + filler, sized in [imageMinKB, imageMaxKB].
  function makeImageData(i) {
    const kb = CONFIG.imageMinKB + (i * 7) % (CONFIG.imageMaxKB - CONFIG.imageMinKB);
    const n = kb * 1024;
    let b64 = 'data:image/jpeg;base64,';
    const chunk = '/9j/4AAQSkZJRgABAQAAAQABAAD';
    while (b64.length < n) b64 += chunk;
    return b64.slice(0, n);
  }

  const perCat = Math.ceil(CONFIG.productsCount / CATEGORIES.length);
  for (const cat of CATEGORIES) {
    const pool = PRODUCT_POOL.find(p => p.cat === cat.name);
    const names = pool.names;
    for (let j = 0; j < perCat && id <= CONFIG.productsCount; j++) {
      const name = names[j % names.length] + (j >= names.length ? ` ${Math.floor(j / names.length) + 1}` : '');
      const supplier = randItem(suppliers);
      const purchasePrice = Math.round(pool.base * (0.4 + Math.random() * 0.3));
      const salePrice = Math.round(purchasePrice * (1.5 + Math.random() * 1.0));
      const stock = randInt(0, 200);
      const lowStock = cat.unit === 'mètre' ? randInt(3, 10) : randInt(5, 20);

      products.push({
        id: id++,
        barcode: String(barcode++),
        reference: 'REF-' + String(id).padStart(5, '0'),
        name: name,
        category: cat.name,
        unit: cat.unit,
        price: salePrice,
        purchasePrice: purchasePrice,
        stock: stock,
        lowStockThreshold: lowStock,
        vatRate: CONFIG.vatRate,
        supplierId: supplier.id,
        description: '',
        image: '',
        createdAt: addDays(CONFIG.startDate, -randInt(0, 365)).toISOString(),
        updatedAt: new Date().toISOString()
      });
    }
  }
  // Attach imageData + favourite flags for the visual checkout grid (Step 4).
  if (!NO_IMAGES) {
    products.forEach((p, i) => {
      if (i < CONFIG.imageDataCount) p.imageData = makeImageData(i);
      if (i % 5 === 0) p.favorite = true;   // 80 favourites across categories
    });
  }
  return products.slice(0, CONFIG.productsCount);
}

function generateCustomers() {
  const customers = [];
  for (let i = 1; i <= CONFIG.customersCount; i++) {
    const first = randItem(CUSTOMER_FIRST);
    const last = randItem(CUSTOMER_LAST);
    const city = randItem(CUSTOMER_CITIES);
    const isPro = Math.random() < 0.3;
    customers.push({
      id: i,
      name: first + ' ' + last,
      phone: '0' + (5 + (i % 3)) + ' ' + String(10000000 + i * 77777).slice(0, 8),
      email: (first.toLowerCase() + '.' + last.toLowerCase() + i + '@email.dz').replace(/\s/g, ''),
      address: randInt(1, 200) + ' Rue ' + randItem(['Didouche Mourad', 'Larbi Ben Mhidi', 'Hassiba Ben Bouali', 'Franklin Roosevelt', 'Mohamed V']) + ', ' + city,
      city: city,
      nif: isPro ? String(1000000000 + i * 13).slice(0, 10) : '',
      rc: isPro ? String(500000 + i * 7).slice(0, 6) : '',
      ice: isPro ? String(800000000 + i * 17).slice(0, 9) : '',
      totalDebt: 0,
      creditLimit: isPro ? randInt(50000, 500000) : 0,
      isActive: true,
      createdAt: addDays(CONFIG.startDate, -randInt(0, 700)).toISOString(),
      notes: ''
    });
  }
  return customers;
}

function generateSales(products, customers) {
  const sales = [];
  let saleId = 1;
  const endDate = addDays(CONFIG.startDate, CONFIG.days);

  for (let day = 0; day < CONFIG.days; day++) {
    const date = addDays(CONFIG.startDate, day);
    const isWeekend = date.getDay() === 5 || date.getDay() === 6;
    const dailySales = randInt(
      isWeekend ? CONFIG.salesPerDay.min : CONFIG.salesPerDay.min,
      isWeekend ? CONFIG.salesPerDay.max : CONFIG.salesPerDay.max
    );

    for (let s = 0; s < dailySales; s++) {
      const saleTime = new Date(date);
      saleTime.setHours(randInt(8, 20), randInt(0, 59), randInt(0, 59));

      const customer = Math.random() < 0.4 ? randItem(customers) : null;
      const itemCount = randInt(CONFIG.itemsPerSale.min, CONFIG.itemsPerSale.max);
      const items = [];
      let subtotal = 0;

      for (let k = 0; k < itemCount; k++) {
        const product = randItem(products);
        const qty = product.unit === 'mètre' ? (Math.floor(Math.random() * 50) + 1) / 10 : randInt(1, 10);
        const unitPrice = product.price;
        const lineTotal = Math.round(unitPrice * qty * 100) / 100;
        subtotal += lineTotal;
        items.push({
          productId: product.id,
          barcode: product.barcode,
          name: product.name,
          unit: product.unit,
          qty: qty,
          unitPrice: unitPrice,
          vatRate: product.vatRate,
          discount: 0,
          lineTotal: lineTotal,
          purchasePrice: product.purchasePrice
        });
      }

      const discount = Math.random() < 0.1 ? Math.round(subtotal * 0.05 * 100) / 100 : 0;
      const vat = Math.round((subtotal - discount) * (CONFIG.vatRate / 100) * 100) / 100;
      const grandTotal = Math.round((subtotal - discount + vat) * 100) / 100;

      const isDebt = customer && Math.random() < 0.2;
      const amountPaid = isDebt ? Math.round(grandTotal * (0.3 + Math.random() * 0.4) * 100) / 100 : grandTotal;
      const remainingAmount = Math.round((grandTotal - amountPaid) * 100) / 100;
      const paymentMethod = randItem(PAYMENT_METHODS);

      sales.push({
        id: saleId++,
        timestamp: saleTime.toISOString(),
        customerId: customer ? customer.id : null,
        customerName: customer ? customer.name : 'Client rapide',
        items: items,
        subtotal: Math.round(subtotal * 100) / 100,
        vat: vat,
        discount: discount,
        grandTotal: grandTotal,
        amountPaid: amountPaid,
        remainingAmount: remainingAmount,
        isDebt: isDebt,
        paymentMethod: paymentMethod,
        userId: 1,
        notes: ''
      });
    }
  }
  return sales;
}

function generateExpenses(suppliers) {
  const expenses = [];
  for (let day = 0; day < CONFIG.days; day += Math.max(1, Math.floor(CONFIG.days / (CONFIG.expensesCount / 30)))) {
    const date = addDays(CONFIG.startDate, day);
    for (let e = 0; e < 3 && expenses.length < CONFIG.expensesCount; e++) {
      expenses.push({
        id: expenses.length + 1,
        date: formatDateShort(date),
        category: randItem(EXPENSE_CATEGORIES),
        label: 'Dépense ' + randItem(['Mensuelle', 'Ponctuelle', 'Urgent', 'Prévue']),
        amount: randInt(5000, 200000),
        paymentMethod: randItem(PAYMENT_METHODS),
        supplierId: Math.random() < 0.3 ? randItem(suppliers).id : null,
        reference: 'REF-' + String(expenses.length + 1).padStart(6, '0'),
        notes: '',
        createdAt: date.toISOString()
      });
    }
  }
  return expenses.slice(0, CONFIG.expensesCount);
}

function generatePurchases(products, suppliers) {
  const purchases = [];
  for (let i = 1; i <= CONFIG.purchasesCount; i++) {
    const supplier = randItem(suppliers);
    const itemCount = randInt(1, 10);
    const items = [];
    let totalCost = 0;
    for (let k = 0; k < itemCount; k++) {
      const product = randItem(products.filter(p => p.supplierId === supplier.id)) || randItem(products);
      const qty = product.unit === 'mètre' ? randInt(5, 100) : randInt(10, 200);
      const cost = product.purchasePrice || Math.round(product.price * 0.5);
      const lineCost = Math.round(cost * qty * 100) / 100;
      totalCost += lineCost;
      items.push({
        productId: product.id,
        name: product.name,
        qty: qty,
        unitCost: cost,
        lineTotal: lineCost
      });
    }
    const date = randDate(CONFIG.startDate, addDays(CONFIG.startDate, CONFIG.days));
    purchases.push({
      id: i,
      type: 'reception',
      supplierId: supplier.id,
      supplierName: supplier.name,
      date: formatDateShort(date),
      totalCost: totalCost,
      items: items,
      status: 'received',
      reference: 'BC-' + String(i).padStart(6, '0'),
      notes: '',
      createdAt: date.toISOString()
    });
  }
  return purchases;
}

function generateSettings() {
  return [
    { key: 'vatRate', value: CONFIG.vatRate },
    { key: 'lowStockThreshold', value: 5 },
    { key: 'currency', value: CONFIG.currency },
    { key: 'shopName', value: 'Samtex Chabet - Test Data' },
    { key: 'shopAddress', value: 'Alger, Algérie' },
    { key: 'shopPhone', value: '021 12 34 56' },
    { key: 'shopEmail', value: 'contact@samtex.dz' },
    { key: 'locale', value: 'fr-FR' },
    { key: 'timezone', value: 'Africa/Algiers' },
    { key: 'dateFormat', value: 'DD/MM/YYYY' },
    { key: 'vatInclusive', value: true },
    { key: 'fiscalId', value: '' },
    { key: 'negativeStock', value: 'allow' },
    { key: 'defaultUnit', value: 'pièce' },
    { key: 'businessDomain', value: 'retail' },
    { key: 'allowDecimals', value: true },
    { key: 'hourlyExportEnabled', value: false },
    { key: 'hourlyExportMinutes', value: 60 },
    { key: 'hourlyExportRetention', value: 60 },
    { key: 'autoBackupEnabled', value: true },
    { key: 'autoUpdateEnabled', value: true },
    { key: 'quickCustomerName', value: 'Client rapide' },
    { key: 'receiptHeader', value: 'SAMTEX CHABET' },
    { key: 'receiptFooter', value: 'Merci de votre visite' },
    { key: 'printerType', value: 'thermal' },
    { key: 'printerWidth', value: '80' }
  ];
}

function generateUsers() {
  return [
    { id: 1, name: 'Administrateur', role: 'admin', pinHash: '$2b$10$dummyhash', mustChangePin: false, isActive: true, createdAt: CONFIG.startDate.toISOString() },
    { id: 2, name: 'Caissier 1', role: 'caissier', pinHash: '$2b$10$dummyhash', mustChangePin: true, isActive: true, createdAt: CONFIG.startDate.toISOString() },
    { id: 3, name: 'Gérant', role: 'gerant', pinHash: '$2b$10$dummyhash', mustChangePin: false, isActive: true, createdAt: CONFIG.startDate.toISOString() }
  ];
}

function generateAuditLog(salesCount) {
  const log = [];
  const actions = ['CREATE_SALE', 'UPDATE_PRODUCT', 'CREATE_CUSTOMER', 'DELETE_SALE', 'EXPORT_BACKUP', 'IMPORT_BACKUP', 'SETTINGS_CHANGE'];
  for (let i = 0; i < Math.min(salesCount, 10000); i++) {
    log.push({
      id: i + 1,
      timestamp: randDate(CONFIG.startDate, new Date()).toISOString(),
      userId: randInt(1, 3),
      action: randItem(actions),
      entity: randItem(['sales', 'products', 'customers', 'settings']),
      entityId: randInt(1, 1000),
      details: 'Action automatisée',
      ip: '127.0.0.1'
    });
  }
  return log;
}

function generateZReports(sales) {
  const reports = [];
  const salesByDay = {};
  sales.forEach(s => {
    const day = s.timestamp.slice(0, 10);
    if (!salesByDay[day]) salesByDay[day] = [];
    salesByDay[day].push(s);
  });

  let id = 1;
  for (const [day, daySales] of Object.entries(salesByDay)) {
    const total = daySales.reduce((sum, s) => sum + s.grandTotal, 0);
    const count = daySales.length;
    const cash = daySales.filter(s => s.paymentMethod === 'Espèces').reduce((sum, s) => sum + s.amountPaid, 0);
    const card = daySales.filter(s => s.paymentMethod === 'Carte').reduce((sum, s) => sum + s.amountPaid, 0);
    reports.push({
      id: id++,
      date: day,
      totalSales: count,
      totalRevenue: Math.round(total * 100) / 100,
      cashAmount: Math.round(cash * 100) / 100,
      cardAmount: Math.round(card * 100) / 100,
      otherAmount: 0,
      openingFloat: 0,
      closingFloat: Math.round((cash + card) * 100) / 100,
      userId: 1,
      createdAt: day + 'T23:59:59.000Z'
    });
  }
  return reports;
}

function generatePromotions() {
  const promos = [];
  for (let i = 1; i <= 20; i++) {
    const start = randDate(CONFIG.startDate, addDays(CONFIG.startDate, CONFIG.days - 30));
    const end = addDays(start, randInt(7, 30));
    promos.push({
      id: i,
      name: 'Promo ' + randItem(['Été', 'Hiver', 'Rentrée', 'Fête', 'Weekend', 'Spéciale']),
      type: randItem(['percentage', 'fixed']),
      value: randItem([5, 10, 15, 20, 25, 30, 500, 1000, 2000]),
      startDate: formatDateShort(start),
      endDate: formatDateShort(end),
      applicableTo: randItem(['all', 'category', 'product']),
      targetId: null,
      isActive: end > new Date(),
      createdAt: start.toISOString()
    });
  }
  return promos;
}

function generateProductVariants(products) {
  const variants = [];
  let id = 1;
  products.slice(0, 50).forEach(p => {
    if (p.unit === 'mètre') return;
    const colors = ['Rouge', 'Bleu', 'Vert', 'Noir', 'Blanc', 'Beige', 'Gris', 'Rose'];
    const sizes = ['S', 'M', 'L', 'XL', 'XXL'];
    colors.slice(0, 3).forEach(color => {
      sizes.slice(0, 3).forEach(size => {
        variants.push({
          id: id++,
          productId: p.id,
          barcode: String(300000000 + id),
          attributes: { Couleur: color, Taille: size },
          stock: randInt(0, 50),
          priceAdjustment: randInt(-200, 500),
          purchasePriceAdjustment: 0
        });
      });
    });
  });
  return variants;
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
async function main() {
  console.log('🔧 Generating 2-year test data...');
  console.log('   Days:', CONFIG.days);
  console.log('   Products:', CONFIG.productsCount, NO_IMAGES ? '(no images)' : '(with ' + CONFIG.imageDataCount + ' imageData)');
  console.log('   Customers:', CONFIG.customersCount);
  console.log('   Suppliers:', CONFIG.suppliersCount);
  console.log('   Sales/day:', CONFIG.salesPerDay.min, '-', CONFIG.salesPerDay.max);

  const suppliers = generateSuppliers();
  console.log('✅ Suppliers:', suppliers.length);

  const products = generateProducts(suppliers);
  console.log('✅ Products:', products.length);

  const customers = generateCustomers();
  console.log('✅ Customers:', customers.length);

  const sales = generateSales(products, customers);
  console.log('✅ Sales:', sales.length, '(~' + Math.round(sales.length / CONFIG.days) + '/day)');

  const expenses = generateExpenses(suppliers);
  console.log('✅ Expenses:', expenses.length);

  const purchases = generatePurchases(products, suppliers);
  console.log('✅ Purchases:', purchases.length);

  const categories = generateCategories();
  console.log('✅ Categories:', categories.length);

  const settings = generateSettings();
  console.log('✅ Settings:', settings.length);

  const users = generateUsers();
  console.log('✅ Users:', users.length);

  const auditlog = generateAuditLog(sales.length);
  console.log('✅ Audit log:', auditlog.length);

  const zreports = generateZReports(sales);
  console.log('✅ Z-reports:', zreports.length);

  const promotions = generatePromotions();
  console.log('✅ Promotions:', promotions.length);

  const product_variants = generateProductVariants(products);
  console.log('✅ Product variants:', product_variants.length);

  // Build backup payload (matching buildBackupPayload format)
  const payload = {
    version: '2.0',
    timestamp: new Date().toISOString(),
    exportType: 'test-data',
    products: products,
    sales: sales,
    customers: customers,
    settings: settings,
    promotions: promotions,
    expenses: expenses,
    suppliers: suppliers,
    purchases: purchases,
    zreports: zreports,
    users: users,
    categories: categories,
    product_variants: product_variants,
    auditlog: auditlog,
    totalProducts: products.length,
    totalSales: sales.length,
    totalCustomers: customers.length
  };

  const filename = 'test_backup_2years_' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16) + '.json';
  const filepath = path.join(__dirname, '..', filename);

  fs.writeFileSync(filepath, JSON.stringify(payload, null, 2));
  console.log('\n📁 Written:', filename);
  console.log('   Size:', (fs.statSync(filepath).size / 1024 / 1024).toFixed(2), 'MB');
  console.log('\n📥 To import: Settings -> "Restaurer sauvegarde (.json)" -> select file');
  console.log('   Or: Settings -> Backup panel -> "Sauvegarde complète" -> Import');
}

main().catch(e => { console.error('❌ Error:', e); process.exit(1); });
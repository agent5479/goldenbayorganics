import catalogData from '../../data/catalog.json'
import type {
  Account,
  BankTransaction,
  Customer,
  Item,
  JournalEntry,
  PosMenuButton,
  PosMenuLayout,
  PurchaseOrder,
  SimDatabase,
  Supplier,
  TaxCode,
} from './types'

function seededRand(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

export function createSeedDatabase(): SimDatabase {
  const today = new Date().toISOString().slice(0, 10)
  const nowIso = new Date().toISOString()

  const taxCodes: TaxCode[] = [
    { id: 'S', name: 'GST 15% (Standard)', rate: 0.15 },
    { id: 'Z', name: 'GST 0% (Zero-Rated)', rate: 0 },
    { id: 'E', name: 'Exempt', rate: 0 },
    { id: 'N', name: 'No Tax / Out of Scope', rate: 0 },
  ]

  const accounts: Account[] = [
    { id: 'acc-bank-main', code: '1000', name: 'Operating Bank Account (Demo)', type: 'Bank', normalBalance: 'debit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-cash-till', code: '1010', name: 'Cash Register Funds', type: 'Bank', normalBalance: 'debit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-eftpos', code: '1020', name: 'Undeposited EFTPOS Funds', type: 'Bank', normalBalance: 'debit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-ar', code: '1200', name: 'Accounts Receivable', type: 'AR', normalBalance: 'debit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-inv', code: '1400', name: 'Inventory Asset', type: 'Inventory', normalBalance: 'debit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-ap', code: '2000', name: 'Accounts Payable', type: 'AP', normalBalance: 'credit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-vouchers', code: '2150', name: 'Gift Vouchers Liability', type: 'Liability', normalBalance: 'credit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-gst-col', code: '2200', name: 'GST Collected (Output)', type: 'GST', normalBalance: 'credit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-gst-paid', code: '2210', name: 'GST Paid (Input)', type: 'GST', normalBalance: 'debit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-equity', code: '3000', name: 'Owner Equity / Opening Balance', type: 'Equity', normalBalance: 'credit', defaultTaxCodeId: 'N', isSystemAccount: true },
    { id: 'acc-sales', code: '4000', name: 'Sales', type: 'Income', normalBalance: 'credit', defaultTaxCodeId: 'S' },
    { id: 'acc-sales-shop', code: '4010', name: 'Shop Retail', parentAccountId: 'acc-sales', type: 'Income', normalBalance: 'credit', defaultTaxCodeId: 'S' },
    { id: 'acc-sales-produce', code: '4020', name: 'Fresh Produce', parentAccountId: 'acc-sales', type: 'Income', normalBalance: 'credit', defaultTaxCodeId: 'S' },
    { id: 'acc-sales-bulk', code: '4030', name: 'Bulk & Refill', parentAccountId: 'acc-sales', type: 'Income', normalBalance: 'credit', defaultTaxCodeId: 'S' },
    { id: 'acc-surcharge', code: '4200', name: 'Credit Card Surcharge', type: 'Income', normalBalance: 'credit', defaultTaxCodeId: 'S' },
    { id: 'acc-discounts', code: '4910', name: 'Cash & Loyalty Discounts', type: 'Income', normalBalance: 'debit', defaultTaxCodeId: 'S' },
    { id: 'acc-cogs', code: '5000', name: 'Cost of Goods Sold', type: 'COGS', normalBalance: 'debit', defaultTaxCodeId: 'S', isSystemAccount: true },
    { id: 'acc-shrinkage', code: '5100', name: 'Stock Shrinkage & Wastage', type: 'Expense', normalBalance: 'debit', defaultTaxCodeId: 'N' },
    { id: 'acc-rounding', code: '6040', name: 'Rounding (NZ 10c)', type: 'Expense', normalBalance: 'debit', defaultTaxCodeId: 'N' },
    { id: 'acc-till-var', code: '6050', name: 'Till Cash Over/Short', type: 'Expense', normalBalance: 'debit', defaultTaxCodeId: 'N' },
    { id: 'acc-premises', code: '6100', name: 'Premises & Plant', type: 'Expense', normalBalance: 'debit', defaultTaxCodeId: 'S' },
    { id: 'acc-rent', code: '6110', name: 'Rent Front Shop', parentAccountId: 'acc-premises', type: 'Expense', normalBalance: 'debit', defaultTaxCodeId: 'S' },
    { id: 'acc-power', code: '6120', name: 'Power & Utilities', parentAccountId: 'acc-premises', type: 'Expense', normalBalance: 'debit', defaultTaxCodeId: 'S' },
  ]

  const suppliers: Supplier[] = [
    { id: 'sup-1', name: 'Tasman Organic Wholesalers (Demo)', gstNumber: '000-000-001', email: 'orders@tasman-demo.nz', phone: '03-555-0101', termsDays: 20 },
    { id: 'sup-2', name: 'Golden Bay Growers Co-op (Demo)', gstNumber: '000-000-002', email: 'produce@gbgrowers-demo.nz', phone: '03-555-0102', termsDays: 7 },
    { id: 'sup-3', name: 'Aotearoa Wholefoods Ltd (Demo)', gstNumber: '000-000-003', email: 'accounts@wholefoods-demo.nz', phone: '09-555-0199', termsDays: 30 },
  ]

  const customers: Customer[] = [
    { id: 'cust-1', name: 'Takaka Cafe & Kitchen (Demo)', email: 'kitchen@takakacafe-demo.nz', phone: '03-555-0201', priceTier: 2, termsDays: 14 },
    { id: 'cust-2', name: 'Pohara Eco Lodge (Demo)', email: 'accounts@poharalodge-demo.nz', phone: '03-555-0202', priceTier: 2, termsDays: 20 },
  ]

  const rawCatalog = catalogData.items.slice(0, 220)
  const items: Item[] = rawCatalog.map((raw, idx) => {
    const category = raw.path.join(' : ') || 'General'
    const priceIncCents = Math.round((raw.price ?? 5 + seededRand(idx + 1) * 18) * 100)
    const priceExCents = Math.round(priceIncCents / 1.15)
    const costRatio = 0.58 + seededRand(idx + 100) * 0.1
    const avgCostMicro = Math.round(priceExCents * costRatio * 100)
    const isBulk = /bulk|apple|potato|onion|carrot|oat|rice|flour|bean|lentil/i.test(raw.name + ' ' + category)
    const qohMilli = isBulk
      ? Math.round((2.5 + seededRand(idx + 200) * 25) * 10000)
      : Math.floor(3 + seededRand(idx + 200) * 24) * 10000

    const isProduce = /produce|fruit|veg|apple|potato|avocado/i.test(category + ' ' + raw.name)
    const incomeAccountId = isProduce ? 'acc-sales-produce' : isBulk ? 'acc-sales-bulk' : 'acc-sales-shop'

    return {
      id: raw.id,
      sku: `GBO-${String(1001 + idx)}`,
      name: raw.name,
      category,
      type: 'STOCK',
      barcode: `9400${String(10000000 + idx).slice(0, 8)}`,
      priceExGstCents: priceExCents,
      priceIncGstCents: priceIncCents,
      price2Cents: Math.round(priceIncCents * 0.9),
      avgCostMicro,
      qohMilli,
      reorderPointMilli: isBulk ? 50000 : 40000,
      taxCodeId: 'S',
      incomeAccountId,
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: suppliers[idx % suppliers.length].id,
      isWeighted: isBulk,
      itemPrompt: isBulk ? 'Enter weight (kg)' : undefined,
    }
  })

  const signatureItems: Item[] = [
    {
      id: 'demo-agria-potato',
      sku: 'PRD-001',
      name: 'Agria Potatoes (kg)',
      category: 'PRODUCE',
      type: 'STOCK',
      barcode: '2001001',
      priceExGstCents: 435,
      priceIncGstCents: 500,
      price2Cents: 450,
      avgCostMicro: 26000,
      qohMilli: 425000,
      reorderPointMilli: 150000,
      taxCodeId: 'S',
      incomeAccountId: 'acc-sales-produce',
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: 'sup-2',
      isWeighted: true,
      itemPrompt: 'Enter weight (kg)',
    },
    {
      id: 'demo-organic-apples',
      sku: 'PRD-002',
      name: 'Organic Apples (kg)',
      category: 'PRODUCE',
      type: 'STOCK',
      barcode: '2001002',
      priceExGstCents: 565,
      priceIncGstCents: 650,
      price2Cents: 585,
      avgCostMicro: 34000,
      qohMilli: 310000,
      reorderPointMilli: 100000,
      taxCodeId: 'S',
      incomeAccountId: 'acc-sales-produce',
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: 'sup-2',
      isWeighted: true,
      itemPrompt: 'Enter weight (kg)',
    },
    {
      id: 'demo-sourdough',
      sku: 'BAK-001',
      name: 'Artisan Sourdough Loaf',
      category: 'BAKERY',
      type: 'STOCK',
      barcode: '2002001',
      priceExGstCents: 783,
      priceIncGstCents: 900,
      price2Cents: 810,
      avgCostMicro: 48000,
      qohMilli: 140000,
      reorderPointMilli: 40000,
      taxCodeId: 'S',
      incomeAccountId: 'acc-sales-shop',
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: 'sup-1',
    },
    {
      id: 'demo-bulk-oats',
      sku: 'BLK-001',
      name: 'Organic Rolled Oats (Bulk kg)',
      category: 'BULK',
      type: 'STOCK',
      barcode: '2003001',
      priceExGstCents: 609,
      priceIncGstCents: 700,
      price2Cents: 630,
      avgCostMicro: 38000,
      qohMilli: 285000,
      reorderPointMilli: 100000,
      taxCodeId: 'S',
      incomeAccountId: 'acc-sales-bulk',
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: 'sup-3',
      isWeighted: true,
      itemPrompt: 'Enter weight (kg)',
    },
    {
      id: 'demo-bag-500g',
      sku: 'PKG-500',
      name: 'Ziplock Bag 500g (Pack Fresh)',
      category: 'PACKAGING',
      type: 'STOCK',
      barcode: '2009001',
      priceExGstCents: 22,
      priceIncGstCents: 25,
      price2Cents: 25,
      avgCostMicro: 1500,
      qohMilli: 1200000,
      reorderPointMilli: 200000,
      taxCodeId: 'S',
      incomeAccountId: 'acc-sales-shop',
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: 'sup-1',
    },
    {
      id: 'demo-asm-oats-500g',
      sku: 'KIT-001',
      name: 'Rolled Oats 500g Retail Pack',
      fullName: 'KITCHEN : Rolled Oats 500g Retail Pack',
      category: 'KITCHEN',
      type: 'ASSEMBLY',
      barcode: '2004001',
      priceExGstCents: 391,
      priceIncGstCents: 450,
      price2Cents: 405,
      avgCostMicro: 20500,
      qohMilli: 80000,
      reorderPointMilli: 50000,
      taxCodeId: 'S',
      incomeAccountId: 'acc-sales-shop',
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: 'sup-1',
      bomComponents: [
        { itemId: 'demo-bulk-oats', qtyMilli: 5000 }, // 0.5 kg
        { itemId: 'demo-bag-500g', qtyMilli: 10000 }, // 1 bag
      ],
    },
  ]

  const allItems = [...signatureItems, ...items]
  const totalInvCents = Math.round(
    allItems.reduce((sum, it) => sum + (it.qohMilli / 10000) * (it.avgCostMicro / 100), 0),
  )
  const totalOpeningEquityCents = 1450000 + 40000 + totalInvCents

  const openingJournal: JournalEntry = {
    id: 'je-opening',
    entryNo: 'JE-0001',
    postingDate: today,
    sourceType: 'opening',
    sourceId: 'opening-balance',
    memo: 'Opening Trial Balance (Simulated Demo Baseline)',
    createdAt: nowIso,
    lines: [
      { accountId: 'acc-bank-main', debitCents: 1450000, creditCents: 0, memo: 'Opening Bank Balance' },
      { accountId: 'acc-cash-till', debitCents: 40000, creditCents: 0, memo: 'Till 1 Opening Float' },
      { accountId: 'acc-inv', debitCents: totalInvCents, creditCents: 0, memo: 'Opening Inventory Valuation' },
      { accountId: 'acc-equity', debitCents: 0, creditCents: totalOpeningEquityCents, memo: 'Opening Equity' },
    ],
  }

  const buttons: PosMenuButton[] = [
    { id: 'btn-1', pageId: 'page-produce', row: 0, col: 0, label: 'Agria Potatoes', message: 'Local • Weigh in kg', bgColor: '#dcfce7', textColor: '#166534', action: 'add_item', targetItemId: 'demo-agria-potato' },
    { id: 'btn-2', pageId: 'page-produce', row: 0, col: 1, label: 'Organic Apples', message: 'Spray-free • Weigh kg', bgColor: '#dcfce7', textColor: '#166534', action: 'add_item', targetItemId: 'demo-organic-apples' },
    { id: 'btn-3', pageId: 'page-produce', row: 0, col: 2, label: 'Sourdough Loaf', message: 'Baked fresh daily', bgColor: '#fef3c7', textColor: '#92400e', action: 'add_item', targetItemId: 'demo-sourdough' },
    { id: 'btn-4', pageId: 'page-produce', row: 0, col: 3, label: 'Bulk Oats (kg)', message: 'Ask for jar tare', bgColor: '#e0f2fe', textColor: '#075985', action: 'add_item', targetItemId: 'demo-bulk-oats' },
    { id: 'btn-5', pageId: 'page-produce', row: 1, col: 0, label: 'Oats 500g Pack', message: 'Pre-packed kitchen', bgColor: '#ede9fe', textColor: '#5b21b6', action: 'add_item', targetItemId: 'demo-asm-oats-500g' },
    { id: 'btn-folder-herbs', pageId: 'page-produce', row: 1, col: 1, label: 'Herbs & Greens', message: 'Sub-menu (4 items)', bgColor: '#bbf7d0', textColor: '#14532d', action: 'open_page', targetPageId: 'page-herbs' },
    ...allItems.slice(6, 16).map((it, i) => ({
      id: `btn-auto-${i}`,
      pageId: 'page-produce',
      row: Math.floor((i + 6) / 4),
      col: (i + 6) % 4,
      label: it.name.slice(0, 22),
      bgColor: '#f1f5f9',
      textColor: '#1e293b',
      action: 'add_item' as const,
      targetItemId: it.id,
    })),
    ...allItems.slice(16, 20).map((it, i) => ({
      id: `btn-herbs-${i}`,
      pageId: 'page-herbs',
      row: 0,
      col: i,
      label: it.name.slice(0, 22),
      message: 'Fresh bunch / pack',
      bgColor: '#dcfce7',
      textColor: '#166534',
      action: 'add_item' as const,
      targetItemId: it.id,
    })),
    ...allItems.slice(20, 32).map((it, i) => ({
      id: `btn-cat2-${i}`,
      pageId: 'page-groceries',
      row: Math.floor(i / 4),
      col: i % 4,
      label: it.name.slice(0, 22),
      bgColor: '#f3e8ff',
      textColor: '#6b21a8',
      action: 'add_item' as const,
      targetItemId: it.id,
    })),
    ...allItems.slice(32, 44).map((it, i) => ({
      id: `btn-cat3-${i}`,
      pageId: 'page-bulk',
      row: Math.floor(i / 4),
      col: i % 4,
      label: it.name.slice(0, 22),
      message: 'Refill / Bulk',
      bgColor: '#e0f2fe',
      textColor: '#075985',
      action: 'add_item' as const,
      targetItemId: it.id,
    })),
  ]

  const menuLayout: PosMenuLayout = {
    id: 'layout-main',
    name: 'Main Shop Till (Reckon Touch Tree)',
    gridCols: 4,
    pages: [
      { id: 'page-produce', title: 'Produce & Quick', color: '#16a34a', sortOrder: 1 },
      { id: 'page-herbs', title: 'Herbs & Greens', parentPageId: 'page-produce', color: '#15803d', sortOrder: 1 },
      { id: 'page-groceries', title: 'Shop Groceries', color: '#7c3aed', sortOrder: 2 },
      { id: 'page-bulk', title: 'Bulk & Refill', color: '#0284c7', sortOrder: 3 },
    ],
    buttons,
  }

  const purchaseOrders: PurchaseOrder[] = [
    {
      id: 'po-1001',
      poNumber: 'PO-1001',
      supplierId: 'sup-2',
      orderDate: today,
      status: 'sent',
      lines: [
        { itemId: 'demo-agria-potato', itemName: 'Agria Potatoes (kg)', qtyOrderedMilli: 250000, qtyReceivedMilli: 0, unitCostExGstCents: 260, taxCodeId: 'S' },
        { itemId: 'demo-organic-apples', itemName: 'Organic Apples (kg)', qtyOrderedMilli: 200000, qtyReceivedMilli: 0, unitCostExGstCents: 340, taxCodeId: 'S' },
      ],
      totalExGstCents: 13300,
    },
  ]

  const bankTransactions: BankTransaction[] = [
    { id: 'bt-1', bankAccountId: 'acc-bank-main', date: today, payee: 'EFTPOS Settlement', memo: 'Daily Terminal Batch (Demo)', amountCents: 64250, status: 'unmatched' },
    { id: 'bt-2', bankAccountId: 'acc-bank-main', date: today, payee: 'Tasman Organic Wholesalers', memo: 'INV-44910', amountCents: -38500, status: 'unmatched' },
  ]

  return {
    meta: {
      version: 2,
      mode: 'simulated-firebase',
      gstBasis: 'payments',
      seededAt: nowIso,
      nextReceiptSeq: 1001,
      nextPoSeq: 1002,
      nextInvSeq: 2001,
      nextJeSeq: 2,
      lockedBeforeDate: '2026-03-31',
    },
    taxCodes,
    accounts,
    items: allItems,
    stockMovements: [],
    menuLayout,
    shifts: [
      {
        id: 'shift-1',
        tillId: 'Till 1 (Main Counter)',
        openedBy: 'Demo Cashier',
        openedAt: nowIso,
        openingFloatCents: 40000,
        cashSalesCents: 0,
        eftposSalesCents: 0,
        voucherSalesCents: 0,
        accountSalesCents: 0,
        roundingTotalCents: 0,
        expectedCashCents: 40000,
        status: 'open',
      },
    ],
    sales: [],
    suppliers,
    purchaseOrders,
    supplierBills: [],
    customers,
    invoices: [],
    journalEntries: [openingJournal],
    bankTransactions,
  }
}

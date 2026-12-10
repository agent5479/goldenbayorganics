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

const round2 = (n: number) => Math.round(n * 100) / 100

/** Deterministic pseudo-random helper so demo data is stable across resets */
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
    { id: 'acc-bank-main', code: '1000', name: 'Operating Bank Account (Demo)', type: 'Bank', normalBalance: 'debit', defaultTaxCodeId: 'N', openingBalance: 14500, isSystemAccount: true },
    { id: 'acc-cash-till', code: '1010', name: 'Till Cash Clearing', type: 'Bank', normalBalance: 'debit', defaultTaxCodeId: 'N', openingBalance: 400, isSystemAccount: true },
    { id: 'acc-eftpos', code: '1020', name: 'EFTPOS Clearing', type: 'Bank', normalBalance: 'debit', defaultTaxCodeId: 'N', openingBalance: 0, isSystemAccount: true },
    { id: 'acc-ar', code: '1200', name: 'Accounts Receivable', type: 'AR', normalBalance: 'debit', defaultTaxCodeId: 'N', openingBalance: 0, isSystemAccount: true },
    { id: 'acc-inv', code: '1400', name: 'Inventory Asset', type: 'Inventory', normalBalance: 'debit', defaultTaxCodeId: 'N', openingBalance: 0, isSystemAccount: true },
    { id: 'acc-ap', code: '2000', name: 'Accounts Payable', type: 'AP', normalBalance: 'credit', defaultTaxCodeId: 'N', openingBalance: 0, isSystemAccount: true },
    { id: 'acc-gst-col', code: '2200', name: 'GST Collected (Output)', type: 'GST', normalBalance: 'credit', defaultTaxCodeId: 'N', openingBalance: 0, isSystemAccount: true },
    { id: 'acc-gst-paid', code: '2210', name: 'GST Paid (Input)', type: 'GST', normalBalance: 'debit', defaultTaxCodeId: 'N', openingBalance: 0, isSystemAccount: true },
    { id: 'acc-equity', code: '3000', name: 'Owner Equity / Opening Balance', type: 'Equity', normalBalance: 'credit', defaultTaxCodeId: 'N', openingBalance: 0, isSystemAccount: true },
    { id: 'acc-sales-shop', code: '4000', name: 'Sales: Shop Retail', type: 'Income', normalBalance: 'credit', defaultTaxCodeId: 'S', openingBalance: 0 },
    { id: 'acc-sales-produce', code: '4010', name: 'Sales: Fresh Produce', type: 'Income', normalBalance: 'credit', defaultTaxCodeId: 'S', openingBalance: 0 },
    { id: 'acc-sales-bulk', code: '4020', name: 'Sales: Bulk & Refill', type: 'Income', normalBalance: 'credit', defaultTaxCodeId: 'S', openingBalance: 0 },
    { id: 'acc-cogs', code: '5000', name: 'Cost of Goods Sold', type: 'COGS', normalBalance: 'debit', defaultTaxCodeId: 'S', openingBalance: 0, isSystemAccount: true },
    { id: 'acc-shrinkage', code: '5100', name: 'Stock Shrinkage & Wastage', type: 'Expense', normalBalance: 'debit', defaultTaxCodeId: 'N', openingBalance: 0 },
    { id: 'acc-rent', code: '6100', name: 'Premises & Rent', type: 'Expense', normalBalance: 'debit', defaultTaxCodeId: 'S', openingBalance: 0 },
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

  // Build synthetic stock items using ONLY public names/categories/sell prices from catalog.json
  const rawCatalog = catalogData.items.slice(0, 260)
  const items: Item[] = rawCatalog.map((raw, idx) => {
    const category = raw.path.join(' : ') || 'General'
    const priceIncGst = raw.price ?? round2(5 + seededRand(idx + 1) * 18)
    const priceExGst = round2(priceIncGst / 1.15)
    // Synthetic demo cost (58-68% of ex-GST) & synthetic demo QOH
    const costRatio = 0.58 + seededRand(idx + 100) * 0.1
    const avgCost = round2(priceExGst * costRatio)
    const isBulk = /bulk|apple|potato|onion|carrot|oat|rice|flour|bean|lentil/i.test(raw.name + ' ' + category)
    const qoh = isBulk
      ? round2(2.5 + seededRand(idx + 200) * 25)
      : Math.floor(3 + seededRand(idx + 200) * 24)

    const isProduce = /produce|fruit|veg|apple|potato|avocado/i.test(category + ' ' + raw.name)
    const incomeAccountId = isProduce ? 'acc-sales-produce' : isBulk ? 'acc-sales-bulk' : 'acc-sales-shop'

    return {
      id: raw.id,
      sku: `GBO-${String(1001 + idx)}`,
      name: raw.name,
      category,
      type: 'STOCK',
      barcode: `9400${String(10000000 + idx).slice(0, 8)}`,
      priceExGst,
      priceIncGst,
      price2: round2(priceIncGst * 0.9), // 10% member/wholesale tier
      avgCost,
      qoh,
      reorderPoint: isBulk ? 5 : 4,
      taxCodeId: 'S',
      incomeAccountId,
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: suppliers[idx % suppliers.length].id,
      isWeighted: isBulk,
      itemPrompt: isBulk ? 'Enter weight (kg)' : undefined,
    }
  })

  // Ensure a few signature produce/bulk/bakery items exist for the POS Touch Menu
  const signatureItems: Item[] = [
    {
      id: 'demo-agria-potato',
      sku: 'PRD-001',
      name: 'Agria Potatoes (kg)',
      category: 'PRODUCE',
      type: 'STOCK',
      barcode: '2001001',
      priceExGst: 4.35,
      priceIncGst: 5.0,
      price2: 4.5,
      avgCost: 2.6,
      qoh: 42.5,
      reorderPoint: 15,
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
      priceExGst: 5.65,
      priceIncGst: 6.5,
      price2: 5.85,
      avgCost: 3.4,
      qoh: 31.0,
      reorderPoint: 10,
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
      priceExGst: 7.83,
      priceIncGst: 9.0,
      price2: 8.1,
      avgCost: 4.8,
      qoh: 14,
      reorderPoint: 4,
      taxCodeId: 'S',
      incomeAccountId: 'acc-sales-shop',
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: 'sup-1',
    },
    {
      id: 'demo-bulk-oats',
      sku: 'BLK-001',
      name: 'Organic Rolled Oats (kg)',
      category: 'BULK',
      type: 'STOCK',
      barcode: '2003001',
      priceExGst: 6.09,
      priceIncGst: 7.0,
      price2: 6.3,
      avgCost: 3.8,
      qoh: 28.5,
      reorderPoint: 10,
      taxCodeId: 'S',
      incomeAccountId: 'acc-sales-bulk',
      assetAccountId: 'acc-inv',
      cogsAccountId: 'acc-cogs',
      preferredSupplierId: 'sup-3',
      isWeighted: true,
      itemPrompt: 'Enter weight (kg)',
    },
  ]

  const allItems = [...signatureItems, ...items]
  const totalInvValue = round2(allItems.reduce((sum, it) => sum + it.qoh * it.avgCost, 0))
  const totalOpeningEquity = round2(14500 + 400 + totalInvValue)

  const openingJournal: JournalEntry = {
    id: 'je-opening',
    entryNo: 'JE-0001',
    postingDate: today,
    sourceType: 'opening',
    sourceId: 'opening-balance',
    memo: 'Opening Trial Balance (Simulated Demo Baseline)',
    createdAt: nowIso,
    lines: [
      { accountId: 'acc-bank-main', debit: 14500, credit: 0, memo: 'Opening Bank Balance' },
      { accountId: 'acc-cash-till', debit: 400, credit: 0, memo: 'Till 1 Opening Float' },
      { accountId: 'acc-inv', debit: totalInvValue, credit: 0, memo: 'Opening Inventory Valuation' },
      { accountId: 'acc-equity', debit: 0, credit: totalOpeningEquity, memo: 'Opening Equity' },
    ],
  }

  // Reckon-style Touch Menu Layout
  const buttons: PosMenuButton[] = [
    { id: 'btn-1', pageId: 'page-produce', row: 0, col: 0, label: 'Agria Potatoes', sublabel: '$5.00 / kg', bgColor: '#dcfce7', textColor: '#166534', action: 'add_item', targetItemId: 'demo-agria-potato' },
    { id: 'btn-2', pageId: 'page-produce', row: 0, col: 1, label: 'Organic Apples', sublabel: '$6.50 / kg', bgColor: '#dcfce7', textColor: '#166534', action: 'add_item', targetItemId: 'demo-organic-apples' },
    { id: 'btn-3', pageId: 'page-produce', row: 0, col: 2, label: 'Sourdough Loaf', sublabel: '$9.00 ea', bgColor: '#fef3c7', textColor: '#92400e', action: 'add_item', targetItemId: 'demo-sourdough' },
    { id: 'btn-4', pageId: 'page-produce', row: 0, col: 3, label: 'Rolled Oats', sublabel: '$7.00 / kg', bgColor: '#e0f2fe', textColor: '#075985', action: 'add_item', targetItemId: 'demo-bulk-oats' },
    ...allItems.slice(4, 12).map((it, i) => ({
      id: `btn-auto-${i}`,
      pageId: 'page-produce',
      row: Math.floor((i + 4) / 4),
      col: (i + 4) % 4,
      label: it.name.slice(0, 22),
      sublabel: `$${it.priceIncGst.toFixed(2)}`,
      bgColor: '#f1f5f9',
      textColor: '#1e293b',
      action: 'add_item' as const,
      targetItemId: it.id,
    })),
    ...allItems.slice(12, 24).map((it, i) => ({
      id: `btn-cat2-${i}`,
      pageId: 'page-groceries',
      row: Math.floor(i / 4),
      col: i % 4,
      label: it.name.slice(0, 22),
      sublabel: `$${it.priceIncGst.toFixed(2)}`,
      bgColor: '#f3e8ff',
      textColor: '#6b21a8',
      action: 'add_item' as const,
      targetItemId: it.id,
    })),
    ...allItems.slice(24, 36).map((it, i) => ({
      id: `btn-cat3-${i}`,
      pageId: 'page-bulk',
      row: Math.floor(i / 4),
      col: i % 4,
      label: it.name.slice(0, 22),
      sublabel: `$${it.priceIncGst.toFixed(2)}`,
      bgColor: '#e0f2fe',
      textColor: '#075985',
      action: 'add_item' as const,
      targetItemId: it.id,
    })),
  ]

  const menuLayout: PosMenuLayout = {
    id: 'layout-main',
    name: 'Main Shop Till (Reckon Touch Import)',
    gridCols: 4,
    pages: [
      { id: 'page-produce', title: 'Produce & Quick', color: '#16a34a', sortOrder: 1 },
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
        { itemId: 'demo-agria-potato', itemName: 'Agria Potatoes (kg)', qtyOrdered: 25, qtyReceived: 0, unitCostExGst: 2.6, taxCodeId: 'S' },
        { itemId: 'demo-organic-apples', itemName: 'Organic Apples (kg)', qtyOrdered: 20, qtyReceived: 0, unitCostExGst: 3.4, taxCodeId: 'S' },
      ],
      totalExGst: 133.0,
    },
  ]

  const bankTransactions: BankTransaction[] = [
    { id: 'bt-1', bankAccountId: 'acc-bank-main', date: today, payee: 'EFTPOS Settlement', memo: 'Daily Terminal Batch (Demo)', amount: 642.5, status: 'unmatched' },
    { id: 'bt-2', bankAccountId: 'acc-bank-main', date: today, payee: 'Tasman Organic Wholesalers', memo: 'INV-44910', amount: -385.0, status: 'unmatched' },
  ]

  return {
    meta: {
      mode: 'simulated-firebase',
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
        openingFloat: 400,
        cashSales: 0,
        eftposSales: 0,
        accountSales: 0,
        expectedCash: 400,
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

import { useEffect, useState } from 'react'
import { createSeedDatabase } from './seed'
import type {
  Invoice,
  JournalEntry,
  JournalLine,
  PosSale,
  PurchaseOrder,
  SimDatabase,
  StockMovement,
  SupplierBill,
} from './types'

const STORAGE_KEY = 'gbo_phase3_firebase_sim_v1'
const round2 = (n: number) => Math.round(n * 100) / 100

let memoryDb: SimDatabase | null = null
const listeners = new Set<(db: SimDatabase) => void>()

function loadDb(): SimDatabase {
  if (memoryDb) return memoryDb
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        memoryDb = JSON.parse(raw) as SimDatabase
        return memoryDb
      }
    } catch {
      // fall through to seed
    }
  }
  memoryDb = createSeedDatabase()
  saveDb(memoryDb)
  return memoryDb
}

function saveDb(next: SimDatabase) {
  memoryDb = next
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore quota errors
    }
  }
  listeners.forEach((fn) => fn(next))
}

function updateDb(mutator: (draft: SimDatabase) => void): SimDatabase {
  const current = loadDb()
  const draft: SimDatabase = JSON.parse(JSON.stringify(current))
  mutator(draft)
  saveDb(draft)
  return draft
}

export function resetDemoDatabase(): SimDatabase {
  const fresh = createSeedDatabase()
  saveDb(fresh)
  return fresh
}

export function useSimDb(): SimDatabase {
  const [db, setDb] = useState<SimDatabase>(() => loadDb())
  useEffect(() => {
    setDb(loadDb())
    listeners.add(setDb)
    return () => {
      listeners.delete(setDb)
    }
  }, [])
  return db
}

function postJournal(
  draft: SimDatabase,
  params: {
    postingDate: string
    sourceType: JournalEntry['sourceType']
    sourceId: string
    memo: string
    lines: JournalLine[]
  },
): JournalEntry {
  // Enforce double-entry invariant
  const totalDr = round2(params.lines.reduce((s, l) => s + l.debit, 0))
  const totalCr = round2(params.lines.reduce((s, l) => s + l.credit, 0))
  const diff = round2(totalDr - totalCr)
  const lines = [...params.lines]
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.05) {
    // Absorb 1-cent rounding drift on first credit/debit line
    if (diff > 0) lines[lines.length - 1].credit = round2(lines[lines.length - 1].credit + diff)
    else lines[lines.length - 1].debit = round2(lines[lines.length - 1].debit + Math.abs(diff))
  } else if (Math.abs(diff) > 0.05) {
    throw new Error(`Unbalanced journal entry: Dr=${totalDr} Cr=${totalCr}`)
  }

  const seq = draft.meta.nextJeSeq++
  const entry: JournalEntry = {
    id: `je-${seq}`,
    entryNo: `JE-${String(seq).padStart(4, '0')}`,
    postingDate: params.postingDate,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    memo: params.memo,
    lines: lines.filter((l) => l.debit > 0 || l.credit > 0),
    createdAt: new Date().toISOString(),
  }
  draft.journalEntries.unshift(entry)
  return entry
}

export function completePosSale(params: {
  cart: { itemId: string; qty: number; unitPriceIncGst: number }[]
  payments: { cash: number; eftpos: number; account: number }
  customerId?: string
}): PosSale {
  let createdSale!: PosSale
  updateDb((draft) => {
    const openShift = draft.shifts.find((s) => s.status === 'open')
    if (!openShift) throw new Error('No open till shift. Open a shift first.')

    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()
    const receiptSeq = draft.meta.nextReceiptSeq++
    const saleId = `sale-${receiptSeq}`
    const receiptNo = `RCPT-${receiptSeq}`

    const saleLines: PosSale['lines'] = []
    const incomeByAccount = new Map<string, number>()
    let totalIncGst = 0
    let gstTotal = 0
    let totalCogs = 0

    for (const c of params.cart) {
      const item = draft.items.find((i) => i.id === c.itemId)
      if (!item) continue
      const lineTotal = round2(c.qty * c.unitPriceIncGst)
      const rate = item.taxCodeId === 'S' ? 0.15 : 0
      const lineEx = round2(lineTotal / (1 + rate))
      const lineGst = round2(lineTotal - lineEx)
      const lineCost = round2(c.qty * item.avgCost)

      totalIncGst = round2(totalIncGst + lineTotal)
      gstTotal = round2(gstTotal + lineGst)
      totalCogs = round2(totalCogs + lineCost)

      incomeByAccount.set(
        item.incomeAccountId,
        round2((incomeByAccount.get(item.incomeAccountId) ?? 0) + lineEx),
      )

      item.qoh = round2(item.qoh - c.qty)

      const mv: StockMovement = {
        id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: item.id,
        itemName: item.name,
        deltaQty: -c.qty,
        unitCost: item.avgCost,
        totalCost: -lineCost,
        reason: 'sale',
        sourceType: 'pos_sale',
        sourceId: saleId,
        createdAt: nowIso,
      }
      draft.stockMovements.unshift(mv)

      saleLines.push({
        itemId: item.id,
        name: item.name,
        qty: c.qty,
        unitPriceIncGst: c.unitPriceIncGst,
        gstAmount: lineGst,
        lineTotalIncGst: lineTotal,
        lineCost,
        taxCodeId: item.taxCodeId,
      })
    }

    const jeLines: JournalLine[] = []
    if (params.payments.cash > 0) {
      jeLines.push({ accountId: 'acc-cash-till', debit: params.payments.cash, credit: 0, memo: `${receiptNo} Cash` })
    }
    if (params.payments.eftpos > 0) {
      jeLines.push({ accountId: 'acc-eftpos', debit: params.payments.eftpos, credit: 0, memo: `${receiptNo} EFTPOS` })
    }
    if (params.payments.account > 0) {
      jeLines.push({ accountId: 'acc-ar', debit: params.payments.account, credit: 0, memo: `${receiptNo} On Account` })
    }

    for (const [accId, amt] of incomeByAccount.entries()) {
      jeLines.push({ accountId: accId, debit: 0, credit: amt, taxCodeId: 'S', memo: `${receiptNo} Sales` })
    }
    if (gstTotal > 0) {
      jeLines.push({ accountId: 'acc-gst-col', debit: 0, credit: gstTotal, taxCodeId: 'S', memo: `${receiptNo} GST` })
    }
    if (totalCogs > 0) {
      jeLines.push({ accountId: 'acc-cogs', debit: totalCogs, credit: 0, memo: `${receiptNo} COGS` })
      jeLines.push({ accountId: 'acc-inv', debit: 0, credit: totalCogs, memo: `${receiptNo} Inventory Relief` })
    }

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'pos_sale',
      sourceId: saleId,
      memo: `POS Sale ${receiptNo}`,
      lines: jeLines,
    })

    openShift.cashSales = round2(openShift.cashSales + params.payments.cash)
    openShift.eftposSales = round2(openShift.eftposSales + params.payments.eftpos)
    openShift.accountSales = round2(openShift.accountSales + params.payments.account)
    openShift.expectedCash = round2(openShift.openingFloat + openShift.cashSales)

    createdSale = {
      id: saleId,
      receiptNo,
      shiftId: openShift.id,
      tillId: openShift.tillId,
      customerId: params.customerId,
      lines: saleLines,
      payments: params.payments,
      totalIncGst,
      gstTotal,
      status: 'completed',
      journalEntryId: je.id,
      createdAt: nowIso,
    }
    draft.sales.unshift(createdSale)
  })
  return createdSale
}

export function closeAndReopenShift(countedCash: number): void {
  updateDb((draft) => {
    const openShift = draft.shifts.find((s) => s.status === 'open')
    if (openShift) {
      openShift.countedCash = countedCash
      openShift.variance = round2(countedCash - openShift.expectedCash)
      openShift.status = 'closed'
      openShift.closedAt = new Date().toISOString()
    }
    draft.shifts.unshift({
      id: `shift-${draft.shifts.length + 1}`,
      tillId: 'Till 1 (Main Counter)',
      openedBy: 'Demo Cashier',
      openedAt: new Date().toISOString(),
      openingFloat: countedCash || 400,
      cashSales: 0,
      eftposSales: 0,
      accountSales: 0,
      expectedCash: countedCash || 400,
      status: 'open',
    })
  })
}

export function createPurchaseOrder(params: {
  supplierId: string
  lines: { itemId: string; qtyOrdered: number; unitCostExGst: number }[]
}): PurchaseOrder {
  let po!: PurchaseOrder
  updateDb((draft) => {
    const seq = draft.meta.nextPoSeq++
    const poLines = params.lines.map((l) => {
      const item = draft.items.find((i) => i.id === l.itemId)!
      return {
        itemId: item.id,
        itemName: item.name,
        qtyOrdered: l.qtyOrdered,
        qtyReceived: 0,
        unitCostExGst: l.unitCostExGst,
        taxCodeId: item.taxCodeId,
      }
    })
    po = {
      id: `po-${seq}`,
      poNumber: `PO-${seq}`,
      supplierId: params.supplierId,
      orderDate: new Date().toISOString().slice(0, 10),
      status: 'sent',
      lines: poLines,
      totalExGst: round2(poLines.reduce((s, l) => s + l.qtyOrdered * l.unitCostExGst, 0)),
    }
    draft.purchaseOrders.unshift(po)
  })
  return po
}

export function receivePurchaseOrderAsBill(poId: string, supplierInvoiceNo: string): SupplierBill {
  let bill!: SupplierBill
  updateDb((draft) => {
    const po = draft.purchaseOrders.find((p) => p.id === poId)
    if (!po) throw new Error('PO not found')
    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()
    const billId = `bill-${Date.now()}`

    let totalEx = 0
    let gstTotal = 0
    const billLines: SupplierBill['lines'] = []

    for (const l of po.lines) {
      const qty = l.qtyOrdered - l.qtyReceived
      if (qty <= 0) continue
      l.qtyReceived = l.qtyOrdered
      const item = draft.items.find((i) => i.id === l.itemId)
      const lineEx = round2(qty * l.unitCostExGst)
      const lineGst = l.taxCodeId === 'S' ? round2(lineEx * 0.15) : 0
      totalEx = round2(totalEx + lineEx)
      gstTotal = round2(gstTotal + lineGst)

      if (item) {
        const oldVal = Math.max(0, item.qoh) * item.avgCost
        const newQty = round2(item.qoh + qty)
        item.avgCost = newQty > 0 ? round2((oldVal + lineEx) / newQty) : l.unitCostExGst
        item.qoh = newQty
        draft.stockMovements.unshift({
          id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          itemId: item.id,
          itemName: item.name,
          deltaQty: qty,
          unitCost: l.unitCostExGst,
          totalCost: lineEx,
          reason: 'bill_receive',
          sourceType: 'supplier_bill',
          sourceId: billId,
          createdAt: nowIso,
        })
      }

      billLines.push({
        itemId: l.itemId,
        accountId: 'acc-inv',
        description: l.itemName,
        qty,
        unitCostExGst: l.unitCostExGst,
        taxCodeId: l.taxCodeId,
        gstAmount: lineGst,
        lineTotalIncGst: round2(lineEx + lineGst),
      })
    }

    po.status = 'closed'
    const totalIncGst = round2(totalEx + gstTotal)

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'supplier_bill',
      sourceId: billId,
      memo: `Supplier Bill ${supplierInvoiceNo} (${po.poNumber})`,
      lines: [
        { accountId: 'acc-inv', debit: totalEx, credit: 0, taxCodeId: 'S', memo: 'Stock Received' },
        ...(gstTotal > 0 ? [{ accountId: 'acc-gst-paid', debit: gstTotal, credit: 0, taxCodeId: 'S' as const, memo: 'GST Paid' }] : []),
        { accountId: 'acc-ap', debit: 0, credit: totalIncGst, memo: 'Accounts Payable' },
      ],
    })

    bill = {
      id: billId,
      supplierInvoiceNo,
      supplierId: po.supplierId,
      poId: po.id,
      billDate: today,
      dueDate: today,
      lines: billLines,
      totalIncGst,
      gstTotal,
      balanceDue: totalIncGst,
      status: 'open',
      journalEntryId: je.id,
    }
    draft.supplierBills.unshift(bill)
  })
  return bill
}

export function paySupplierBill(billId: string): void {
  updateDb((draft) => {
    const bill = draft.supplierBills.find((b) => b.id === billId)
    if (!bill || bill.balanceDue <= 0) return
    const amt = bill.balanceDue
    bill.balanceDue = 0
    bill.status = 'paid'
    postJournal(draft, {
      postingDate: new Date().toISOString().slice(0, 10),
      sourceType: 'bill_payment',
      sourceId: bill.id,
      memo: `Pay Supplier Bill ${bill.supplierInvoiceNo}`,
      lines: [
        { accountId: 'acc-ap', debit: amt, credit: 0, memo: 'Clear AP' },
        { accountId: 'acc-bank-main', debit: 0, credit: amt, memo: 'Bank Payment' },
      ],
    })
  })
}

export function createCustomerInvoice(params: {
  customerId: string
  lines: { itemId: string; qty: number; unitPriceIncGst: number }[]
}): Invoice {
  let inv!: Invoice
  updateDb((draft) => {
    const seq = draft.meta.nextInvSeq++
    const invId = `inv-${seq}`
    const invoiceNo = `INV-${seq}`
    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()

    let totalIncGst = 0
    let gstTotal = 0
    let totalCogs = 0
    const incomeMap = new Map<string, number>()
    const invLines: Invoice['lines'] = []

    for (const l of params.lines) {
      const item = draft.items.find((i) => i.id === l.itemId)!
      const lineTotal = round2(l.qty * l.unitPriceIncGst)
      const lineEx = round2(lineTotal / 1.15)
      const lineGst = round2(lineTotal - lineEx)
      const lineCost = round2(l.qty * item.avgCost)

      totalIncGst = round2(totalIncGst + lineTotal)
      gstTotal = round2(gstTotal + lineGst)
      totalCogs = round2(totalCogs + lineCost)
      incomeMap.set(item.incomeAccountId, round2((incomeMap.get(item.incomeAccountId) ?? 0) + lineEx))

      item.qoh = round2(item.qoh - l.qty)
      draft.stockMovements.unshift({
        id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: item.id,
        itemName: item.name,
        deltaQty: -l.qty,
        unitCost: item.avgCost,
        totalCost: -lineCost,
        reason: 'sale',
        sourceType: 'invoice',
        sourceId: invId,
        createdAt: nowIso,
      })

      invLines.push({
        itemId: item.id,
        description: item.name,
        qty: l.qty,
        unitPriceIncGst: l.unitPriceIncGst,
        taxCodeId: item.taxCodeId,
        gstAmount: lineGst,
        lineTotalIncGst: lineTotal,
        lineCost,
      })
    }

    const jeLines: JournalLine[] = [
      { accountId: 'acc-ar', debit: totalIncGst, credit: 0, memo: `${invoiceNo} AR` },
      ...[...incomeMap.entries()].map(([accId, amt]) => ({
        accountId: accId,
        debit: 0,
        credit: amt,
        taxCodeId: 'S' as const,
        memo: `${invoiceNo} Sales`,
      })),
      ...(gstTotal > 0 ? [{ accountId: 'acc-gst-col', debit: 0, credit: gstTotal, taxCodeId: 'S' as const, memo: `${invoiceNo} GST` }] : []),
      ...(totalCogs > 0
        ? [
            { accountId: 'acc-cogs', debit: totalCogs, credit: 0, memo: `${invoiceNo} COGS` },
            { accountId: 'acc-inv', debit: 0, credit: totalCogs, memo: `${invoiceNo} Inventory` },
          ]
        : []),
    ]

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'invoice',
      sourceId: invId,
      memo: `Tax Invoice ${invoiceNo}`,
      lines: jeLines,
    })

    inv = {
      id: invId,
      invoiceNo,
      customerId: params.customerId,
      issueDate: today,
      dueDate: today,
      isCreditNote: false,
      lines: invLines,
      totalIncGst,
      gstTotal,
      balanceDue: totalIncGst,
      status: 'open',
      journalEntryId: je.id,
    }
    draft.invoices.unshift(inv)
  })
  return inv
}

export function receiveCustomerPayment(invoiceId: string): void {
  updateDb((draft) => {
    const inv = draft.invoices.find((i) => i.id === invoiceId)
    if (!inv || inv.balanceDue <= 0) return
    const amt = inv.balanceDue
    inv.balanceDue = 0
    inv.status = 'paid'
    postJournal(draft, {
      postingDate: new Date().toISOString().slice(0, 10),
      sourceType: 'customer_receipt',
      sourceId: inv.id,
      memo: `Customer Payment for ${inv.invoiceNo}`,
      lines: [
        { accountId: 'acc-bank-main', debit: amt, credit: 0, memo: 'Bank Deposit' },
        { accountId: 'acc-ar', debit: 0, credit: amt, memo: 'Clear AR' },
      ],
    })
  })
}

export function adjustStock(itemId: string, newCount: number, reason: 'stocktake' | 'wastage'): void {
  updateDb((draft) => {
    const item = draft.items.find((i) => i.id === itemId)
    if (!item) return
    const delta = round2(newCount - item.qoh)
    if (delta === 0) return
    const valDelta = round2(Math.abs(delta) * item.avgCost)
    item.qoh = round2(newCount)

    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'stocktake',
      sourceId: item.id,
      memo: `${reason === 'wastage' ? 'Wastage' : 'Stocktake'} ${item.name} (${delta > 0 ? '+' : ''}${delta})`,
      lines:
        delta < 0
          ? [
              { accountId: 'acc-shrinkage', debit: valDelta, credit: 0, memo: 'Stock write-down' },
              { accountId: 'acc-inv', debit: 0, credit: valDelta, memo: 'Inventory Asset' },
            ]
          : [
              { accountId: 'acc-inv', debit: valDelta, credit: 0, memo: 'Inventory Asset' },
              { accountId: 'acc-shrinkage', debit: 0, credit: valDelta, memo: 'Stocktake gain' },
            ],
    })

    draft.stockMovements.unshift({
      id: `mv-${Date.now()}`,
      itemId: item.id,
      itemName: item.name,
      deltaQty: delta,
      unitCost: item.avgCost,
      totalCost: round2(delta * item.avgCost),
      reason,
      sourceType: 'stocktake',
      sourceId: item.id,
      journalEntryId: je.id,
      createdAt: nowIso,
    })
  })
}

export function matchBankTransaction(txId: string): void {
  updateDb((draft) => {
    const tx = draft.bankTransactions.find((t) => t.id === txId)
    if (!tx) return
    tx.status = tx.status === 'reconciled' ? 'unmatched' : 'reconciled'
  })
}

export function computeAccountBalances(db: SimDatabase): Map<string, number> {
  const balances = new Map<string, number>()
  for (const acc of db.accounts) {
    balances.set(acc.id, 0)
  }
  for (const je of db.journalEntries) {
    for (const line of je.lines) {
      const acc = db.accounts.find((a) => a.id === line.accountId)
      if (!acc) continue
      const cur = balances.get(acc.id) ?? 0
      const delta = acc.normalBalance === 'debit' ? line.debit - line.credit : line.credit - line.debit
      balances.set(acc.id, round2(cur + delta))
    }
  }
  return balances
}

export function computeFinancialStatements(db: SimDatabase) {
  const bal = computeAccountBalances(db)
  const byType = (type: string) =>
    db.accounts
      .filter((a) => a.type === type)
      .map((a) => ({ ...a, balance: bal.get(a.id) ?? 0 }))

  const income = byType('Income')
  const cogs = byType('COGS')
  const expenses = byType('Expense')
  const totalIncome = round2(income.reduce((s, a) => s + a.balance, 0))
  const totalCogs = round2(cogs.reduce((s, a) => s + a.balance, 0))
  const grossProfit = round2(totalIncome - totalCogs)
  const totalExpenses = round2(expenses.reduce((s, a) => s + a.balance, 0))
  const netProfit = round2(grossProfit - totalExpenses)

  const gstCollected = bal.get('acc-gst-col') ?? 0
  const gstPaid = bal.get('acc-gst-paid') ?? 0
  const netGstOwing = round2(gstCollected - gstPaid)

  const assets = [...byType('Bank'), ...byType('AR'), ...byType('Inventory')]
  const liabilities = [...byType('AP'), { id: 'net-gst', code: '2299', name: 'Net GST Payable', type: 'GST', normalBalance: 'credit', defaultTaxCodeId: 'N', openingBalance: 0, balance: netGstOwing }]
  const equity = [...byType('Equity'), { id: 'cur-earn', code: '3900', name: 'Current Year Earnings', type: 'Equity', normalBalance: 'credit', defaultTaxCodeId: 'N', openingBalance: 0, balance: netProfit }]

  return {
    income,
    cogs,
    expenses,
    totalIncome,
    totalCogs,
    grossProfit,
    totalExpenses,
    netProfit,
    gstCollected,
    gstPaid,
    netGstOwing,
    assets,
    liabilities,
    equity,
    totalAssets: round2(assets.reduce((s, a) => s + a.balance, 0)),
    totalLiabilities: round2(liabilities.reduce((s, a) => s + a.balance, 0)),
    totalEquity: round2(equity.reduce((s, a) => s + a.balance, 0)),
  }
}

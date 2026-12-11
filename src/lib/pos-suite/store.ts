import { useEffect, useState } from 'react'
import type { ParsedIifResult } from './iif-parser'
import { createSeedDatabase } from './seed'
import type { ParsedTkbResult } from './tkb-parser'
import type {
  BankTransaction,
  BugReport,
  GstBasis,
  Invoice,
  JournalEntry,
  JournalLine,
  PosMenuButton,
  PosMenuLayout,
  PosMenuPage,
  PosSale,
  PurchaseOrder,
  SimDatabase,
  SupplierBill,
  TaxCodeId,
} from './types'

const STORAGE_KEY = 'gbo_phase3_firebase_sim_v3'

export const fmtMoney = (cents: number) => {
  const sign = cents < 0 ? '-' : ''
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`
}

export const fmtQty = (milli: number) => {
  const val = milli / 10000
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/0$/, '')
}

/** NZ 10c Swedish rounding: 1-4c down, 5-9c up */
export const swedishRound10Cents = (cents: number) => {
  const rem = ((cents % 10) + 10) % 10
  return rem < 5 ? cents - rem : cents + (10 - rem)
}

let memoryDb: SimDatabase | null = null
const listeners = new Set<(db: SimDatabase) => void>()

function loadDb(): SimDatabase {
  if (memoryDb) return memoryDb
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as SimDatabase
        if (parsed?.meta?.version === 2) {
          memoryDb = parsed
          return memoryDb
        }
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
      // ignore quota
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

export function logBugReport(params: {
  message: string
  stack?: string
  componentStack?: string
  source: BugReport['source']
}): void {
  try {
    updateDb((draft) => {
      const list = draft.bugReports ?? []
      list.unshift({
        id: `bug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        route: typeof window !== 'undefined' ? window.location.pathname : '',
        user:
          (typeof window !== 'undefined' && window.sessionStorage.getItem('gbo_demo_portal_user')) ||
          'anonymous',
        message: params.message,
        stack: params.stack?.slice(0, 2000),
        componentStack: params.componentStack?.slice(0, 1500),
        source: params.source,
        status: 'open',
      })
      draft.bugReports = list.slice(0, 100)
    })
  } catch {
    // never throw inside bug logger
  }
}

export function resolveBugReport(bugId: string): void {
  updateDb((draft) => {
    const bug = draft.bugReports?.find((b) => b.id === bugId)
    if (bug) bug.status = bug.status === 'open' ? 'resolved' : 'open'
  })
}

export function useSimDb(): SimDatabase {
  const [db, setDb] = useState<SimDatabase>(() => createSeedDatabase())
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
  const cleanLines = params.lines.filter((l) => l.debitCents > 0 || l.creditCents > 0)
  const totalDr = cleanLines.reduce((s, l) => s + l.debitCents, 0)
  const totalCr = cleanLines.reduce((s, l) => s + l.creditCents, 0)
  if (totalDr !== totalCr) {
    throw new Error(`Unbalanced journal entry: Dr=${totalDr}c Cr=${totalCr}c`)
  }
  if (params.postingDate <= draft.meta.lockedBeforeDate) {
    throw new Error(`Period locked on or before ${draft.meta.lockedBeforeDate}`)
  }

  const seq = draft.meta.nextJeSeq++
  const entry: JournalEntry = {
    id: `je-${seq}`,
    entryNo: `JE-${String(seq).padStart(4, '0')}`,
    postingDate: params.postingDate,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    memo: params.memo,
    lines: cleanLines,
    createdAt: new Date().toISOString(),
  }
  draft.journalEntries.unshift(entry)
  return entry
}

export function setGstBasis(basis: GstBasis): void {
  updateDb((draft) => {
    draft.meta.gstBasis = basis
  })
}

export function updateTouchMenuButton(buttonId: string, targetItemId: string, label?: string): void {
  updateDb((draft) => {
    const btn = draft.menuLayout.buttons.find((b) => b.id === buttonId)
    const item = draft.items.find((i) => i.id === targetItemId)
    if (!btn || !item) return
    btn.action = 'add_item'
    btn.targetItemId = item.id
    btn.label = (label?.trim() || item.name).slice(0, 22)
  })
}

export function upsertTouchPage(page: Omit<PosMenuPage, 'sortOrder'> & { sortOrder?: number }): void {
  updateDb((draft) => {
    const idx = draft.menuLayout.pages.findIndex((p) => p.id === page.id)
    if (idx >= 0) {
      draft.menuLayout.pages[idx] = { ...draft.menuLayout.pages[idx], ...page }
    } else {
      draft.menuLayout.pages.push({
        ...page,
        sortOrder: page.sortOrder ?? draft.menuLayout.pages.length + 1,
      })
    }
  })
}

export function deleteTouchPage(pageId: string): void {
  updateDb((draft) => {
    draft.menuLayout.pages = draft.menuLayout.pages.filter((p) => p.id !== pageId && p.parentPageId !== pageId)
    draft.menuLayout.buttons = draft.menuLayout.buttons.filter((b) => b.pageId !== pageId && b.targetPageId !== pageId)
  })
}

export function upsertTouchButton(btn: PosMenuButton): void {
  updateDb((draft) => {
    const idx = draft.menuLayout.buttons.findIndex((b) => b.id === btn.id)
    if (idx >= 0) {
      draft.menuLayout.buttons[idx] = btn
    } else {
      draft.menuLayout.buttons.push(btn)
    }
  })
}

export function deleteTouchButton(buttonId: string): void {
  updateDb((draft) => {
    draft.menuLayout.buttons = draft.menuLayout.buttons.filter((b) => b.id !== buttonId)
  })
}

export function moveTouchButton(buttonId: string, delta: -1 | 1): void {
  updateDb((draft) => {
    const btn = draft.menuLayout.buttons.find((b) => b.id === buttonId)
    if (!btn) return
    const samePage = draft.menuLayout.buttons.filter((b) => b.pageId === btn.pageId)
    const pos = samePage.findIndex((b) => b.id === buttonId)
    const swapPos = pos + delta
    if (swapPos < 0 || swapPos >= samePage.length) return
    const other = samePage[swapPos]
    const idxA = draft.menuLayout.buttons.findIndex((b) => b.id === btn.id)
    const idxB = draft.menuLayout.buttons.findIndex((b) => b.id === other.id)
    const temp = draft.menuLayout.buttons[idxA]
    draft.menuLayout.buttons[idxA] = draft.menuLayout.buttons[idxB]
    draft.menuLayout.buttons[idxB] = temp
  })
}

export function importTouchMenuJson(jsonText: string): void {
  const parsed = JSON.parse(jsonText) as PosMenuLayout
  if (!parsed?.pages || !parsed?.buttons) throw new Error('Invalid Touch Menu JSON')
  updateDb((draft) => {
    draft.menuLayout = parsed
  })
}

export function importParsedTkb(parsed: ParsedTkbResult): void {
  updateDb((draft) => {
    draft.menuLayout = parsed.layout
  })
}

export function completePosSale(params: {
  cart: {
    itemId: string
    qtyMilli: number
    unitPriceIncGstCents: number
    discountPct?: number
    tareGrams?: number
  }[]
  payments: {
    cashTenderedCents: number
    eftposCents: number
    voucherCents: number
    accountCents: number
  }
  surchargeCents?: number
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
    const incomeExByAccount = new Map<string, number>()
    let totalIncGstCents = 0
    let gstTotalCents = 0
    let totalDiscountExCents = 0
    let totalCogsCents = 0

    for (const c of params.cart) {
      const item = draft.items.find((i) => i.id === c.itemId)
      if (!item) continue

      const grossLineCents = Math.round((c.qtyMilli / 10000) * c.unitPriceIncGstCents)
      const discCents = c.discountPct ? Math.round((grossLineCents * c.discountPct) / 100) : 0
      const netLineIncCents = grossLineCents - discCents

      const isTaxable = item.taxCodeId === 'S'
      const grossExCents = isTaxable ? Math.round((grossLineCents * 100) / 115) : grossLineCents
      const netExCents = isTaxable ? Math.round((netLineIncCents * 100) / 115) : netLineIncCents
      const lineGstCents = netLineIncCents - netExCents
      const discExCents = grossExCents - netExCents
      const lineCostCents = Math.round((c.qtyMilli / 10000) * (item.avgCostMicro / 100))

      totalIncGstCents += netLineIncCents
      gstTotalCents += lineGstCents
      totalDiscountExCents += discExCents
      totalCogsCents += lineCostCents

      incomeExByAccount.set(
        item.incomeAccountId,
        (incomeExByAccount.get(item.incomeAccountId) ?? 0) + grossExCents,
      )

      item.qohMilli -= c.qtyMilli

      draft.stockMovements.unshift({
        id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: item.id,
        itemName: item.name,
        deltaMilli: -c.qtyMilli,
        unitCostMicro: item.avgCostMicro,
        totalCostCents: -lineCostCents,
        reason: 'sale',
        sourceType: 'pos_sale',
        sourceId: saleId,
        createdAt: nowIso,
      })

      saleLines.push({
        itemId: item.id,
        name: item.name,
        qtyMilli: c.qtyMilli,
        unitPriceIncGstCents: c.unitPriceIncGstCents,
        discountCents: discCents,
        tareGrams: c.tareGrams,
        gstCents: lineGstCents,
        lineTotalIncGstCents: netLineIncCents,
        lineCostCents,
        taxCodeId: item.taxCodeId,
      })
    }

    const surchargeCents = params.surchargeCents ?? 0
    const surchargeExCents = surchargeCents > 0 ? Math.round((surchargeCents * 100) / 115) : 0
    const surchargeGstCents = surchargeCents - surchargeExCents
    totalIncGstCents += surchargeCents
    gstTotalCents += surchargeGstCents

    // Cash applied after non-cash tenders, with NZ 10c Swedish rounding if cash > 0
    const nonCashCents = params.payments.eftposCents + params.payments.voucherCents + params.payments.accountCents
    const cashDueUnrounded = Math.max(0, totalIncGstCents - nonCashCents)
    const cashAppliedCents = cashDueUnrounded > 0 ? swedishRound10Cents(cashDueUnrounded) : 0
    const roundingCents = cashAppliedCents - cashDueUnrounded // + means customer paid extra 1-5c, - means rounded down 1-4c

    const jeLines: JournalLine[] = []
    if (cashAppliedCents > 0) {
      jeLines.push({ accountId: 'acc-cash-till', debitCents: cashAppliedCents, creditCents: 0, memo: `${receiptNo} Cash` })
    }
    if (params.payments.eftposCents > 0) {
      jeLines.push({ accountId: 'acc-eftpos', debitCents: params.payments.eftposCents, creditCents: 0, memo: `${receiptNo} EFTPOS` })
    }
    if (params.payments.voucherCents > 0) {
      jeLines.push({ accountId: 'acc-vouchers', debitCents: params.payments.voucherCents, creditCents: 0, memo: `${receiptNo} Voucher Redeemed` })
    }
    if (params.payments.accountCents > 0) {
      jeLines.push({ accountId: 'acc-ar', debitCents: params.payments.accountCents, creditCents: 0, memo: `${receiptNo} On Account` })
    }

    if (totalDiscountExCents > 0) {
      jeLines.push({ accountId: 'acc-discounts', debitCents: totalDiscountExCents, creditCents: 0, taxCodeId: 'S', memo: `${receiptNo} Discount` })
    }

    // Rounding delta: if cashApplied > cashDueUnrounded (+), credit Rounding expense/income
    if (roundingCents > 0) {
      jeLines.push({ accountId: 'acc-rounding', debitCents: 0, creditCents: roundingCents, memo: `${receiptNo} NZ 10c Rounding` })
    } else if (roundingCents < 0) {
      jeLines.push({ accountId: 'acc-rounding', debitCents: Math.abs(roundingCents), creditCents: 0, memo: `${receiptNo} NZ 10c Rounding` })
    }

    for (const [accId, amt] of incomeExByAccount.entries()) {
      jeLines.push({ accountId: accId, debitCents: 0, creditCents: amt, taxCodeId: 'S', memo: `${receiptNo} Sales` })
    }
    if (surchargeExCents > 0) {
      jeLines.push({ accountId: 'acc-surcharge', debitCents: 0, creditCents: surchargeExCents, taxCodeId: 'S', memo: `${receiptNo} Card Surcharge` })
    }
    if (gstTotalCents > 0) {
      jeLines.push({ accountId: 'acc-gst-col', debitCents: 0, creditCents: gstTotalCents, taxCodeId: 'S', memo: `${receiptNo} GST` })
    }
    if (totalCogsCents > 0) {
      jeLines.push({ accountId: 'acc-cogs', debitCents: totalCogsCents, creditCents: 0, memo: `${receiptNo} COGS` })
      jeLines.push({ accountId: 'acc-inv', debitCents: 0, creditCents: totalCogsCents, memo: `${receiptNo} Inventory Relief` })
    }

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'pos_sale',
      sourceId: saleId,
      memo: `POS Sale ${receiptNo}`,
      lines: jeLines,
    })

    openShift.cashSalesCents += cashAppliedCents
    openShift.eftposSalesCents += params.payments.eftposCents
    openShift.voucherSalesCents += params.payments.voucherCents
    openShift.accountSalesCents += params.payments.accountCents
    openShift.roundingTotalCents += roundingCents
    openShift.expectedCashCents = openShift.openingFloatCents + openShift.cashSalesCents

    createdSale = {
      id: saleId,
      receiptNo,
      shiftId: openShift.id,
      tillId: openShift.tillId,
      customerId: params.customerId,
      lines: saleLines,
      payments: {
        cashTenderedCents: params.payments.cashTenderedCents,
        cashAppliedCents,
        roundingCents,
        eftposCents: params.payments.eftposCents,
        voucherCents: params.payments.voucherCents,
        accountCents: params.payments.accountCents,
      },
      surchargeCents,
      totalIncGstCents,
      gstTotalCents,
      journalEntryId: je.id,
      createdAt: nowIso,
    }
    draft.sales.unshift(createdSale)
  })
  return createdSale
}

export function refundPosSale(saleId: string, reason: 'restock' | 'wastage'): PosSale {
  let refundSale!: PosSale
  updateDb((draft) => {
    const orig = draft.sales.find((s) => s.id === saleId)
    const openShift = draft.shifts.find((s) => s.status === 'open')
    if (!orig || !openShift) throw new Error('Original sale or open shift not found')

    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()
    const seq = draft.meta.nextReceiptSeq++
    const refundId = `refund-${seq}`
    const receiptNo = `RFND-${seq}`

    let totalCogsCents = 0
    for (const l of orig.lines) {
      totalCogsCents += l.lineCostCents
      const item = draft.items.find((i) => i.id === l.itemId)
      if (item && reason === 'restock') {
        item.qohMilli += l.qtyMilli
        draft.stockMovements.unshift({
          id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          itemId: item.id,
          itemName: item.name,
          deltaMilli: l.qtyMilli,
          unitCostMicro: item.avgCostMicro,
          totalCostCents: l.lineCostCents,
          reason: 'refund',
          sourceType: 'pos_refund',
          sourceId: refundId,
          createdAt: nowIso,
        })
      } else if (item && reason === 'wastage') {
        draft.stockMovements.unshift({
          id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          itemId: item.id,
          itemName: item.name,
          deltaMilli: 0,
          unitCostMicro: item.avgCostMicro,
          totalCostCents: -l.lineCostCents,
          reason: 'wastage',
          sourceType: 'pos_refund',
          sourceId: refundId,
          createdAt: nowIso,
        })
      }
    }

    const salesExCents = orig.totalIncGstCents - orig.gstTotalCents
    const jeLines: JournalLine[] = [
      { accountId: 'acc-sales-shop', debitCents: salesExCents, creditCents: 0, taxCodeId: 'S', memo: `${receiptNo} Refund` },
      ...(orig.gstTotalCents > 0 ? [{ accountId: 'acc-gst-col', debitCents: orig.gstTotalCents, creditCents: 0, taxCodeId: 'S' as const, memo: `${receiptNo} GST` }] : []),
      { accountId: 'acc-cash-till', debitCents: 0, creditCents: orig.totalIncGstCents, memo: `${receiptNo} Cash Refund` },
    ]
    if (totalCogsCents > 0) {
      jeLines.push({
        accountId: reason === 'restock' ? 'acc-inv' : 'acc-shrinkage',
        debitCents: totalCogsCents,
        creditCents: 0,
        memo: `${receiptNo} ${reason === 'restock' ? 'Restock' : 'Spoiled/Wastage'}`,
      })
      jeLines.push({ accountId: 'acc-cogs', debitCents: 0, creditCents: totalCogsCents, memo: `${receiptNo} Reverse COGS` })
    }

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'pos_refund',
      sourceId: refundId,
      memo: `POS Refund ${receiptNo} (orig ${orig.receiptNo})`,
      lines: jeLines,
    })

    openShift.cashSalesCents -= orig.totalIncGstCents
    openShift.expectedCashCents = openShift.openingFloatCents + openShift.cashSalesCents

    refundSale = {
      ...orig,
      id: refundId,
      receiptNo,
      isRefund: true,
      refundReason: reason,
      journalEntryId: je.id,
      createdAt: nowIso,
    }
    draft.sales.unshift(refundSale)
  })
  return refundSale
}

export function closeAndReopenShift(countedCashCents: number, keepFloatCents = 40000): void {
  updateDb((draft) => {
    const openShift = draft.shifts.find((s) => s.status === 'open')
    const today = new Date().toISOString().slice(0, 10)
    if (openShift) {
      const varianceCents = countedCashCents - openShift.expectedCashCents
      const bankDropCents = Math.max(0, countedCashCents - keepFloatCents)
      openShift.countedCashCents = countedCashCents
      openShift.varianceCents = varianceCents
      openShift.bankDropCents = bankDropCents
      openShift.status = 'closed'
      openShift.closedAt = new Date().toISOString()

      const jeLines: JournalLine[] = []
      if (varianceCents > 0) {
        jeLines.push({ accountId: 'acc-cash-till', debitCents: varianceCents, creditCents: 0, memo: 'Till Cash Over' })
        jeLines.push({ accountId: 'acc-till-var', debitCents: 0, creditCents: varianceCents, memo: 'Till Over/Short' })
      } else if (varianceCents < 0) {
        jeLines.push({ accountId: 'acc-till-var', debitCents: Math.abs(varianceCents), creditCents: 0, memo: 'Till Over/Short' })
        jeLines.push({ accountId: 'acc-cash-till', debitCents: 0, creditCents: Math.abs(varianceCents), memo: 'Till Cash Short' })
      }
      if (bankDropCents > 0) {
        jeLines.push({ accountId: 'acc-bank-main', debitCents: bankDropCents, creditCents: 0, memo: 'Cash Banking Drop' })
        jeLines.push({ accountId: 'acc-cash-till', debitCents: 0, creditCents: bankDropCents, memo: 'Cash Register Drop' })
        draft.bankTransactions.unshift({
          id: `bt-cash-${Date.now()}`,
          bankAccountId: 'acc-bank-main',
          date: today,
          payee: 'Cash Banking Deposit',
          memo: `Z-Read ${openShift.tillId} Cash Drop`,
          amountCents: bankDropCents,
          status: 'matched',
          matchedSourceType: 'shift_close',
          matchedSourceId: openShift.id,
        })
      }
      if (openShift.eftposSalesCents > 0) {
        jeLines.push({ accountId: 'acc-bank-main', debitCents: openShift.eftposSalesCents, creditCents: 0, memo: 'EFTPOS Settlement' })
        jeLines.push({ accountId: 'acc-eftpos', debitCents: 0, creditCents: openShift.eftposSalesCents, memo: 'Clear Undeposited EFTPOS' })
        draft.bankTransactions.unshift({
          id: `bt-eft-${Date.now()}`,
          bankAccountId: 'acc-bank-main',
          date: today,
          payee: 'EFTPOS Daily Settlement',
          memo: `Z-Read ${openShift.tillId} EFTPOS Batch`,
          amountCents: openShift.eftposSalesCents,
          status: 'matched',
          matchedSourceType: 'shift_close',
          matchedSourceId: openShift.id,
        })
      }
      if (jeLines.length > 0) {
        postJournal(draft, {
          postingDate: today,
          sourceType: 'shift_close',
          sourceId: openShift.id,
          memo: `Shift Z-Read ${openShift.tillId}`,
          lines: jeLines,
        })
      }
    }

    const nextFloat = openShift ? Math.min(countedCashCents, keepFloatCents) : keepFloatCents
    draft.shifts.unshift({
      id: `shift-${draft.shifts.length + 1}`,
      tillId: 'Till 1 (Main Counter)',
      openedBy: 'Demo Cashier',
      openedAt: new Date().toISOString(),
      openingFloatCents: nextFloat,
      cashSalesCents: 0,
      eftposSalesCents: 0,
      voucherSalesCents: 0,
      accountSalesCents: 0,
      roundingTotalCents: 0,
      expectedCashCents: nextFloat,
      status: 'open',
    })
  })
}

export function buildAssembly(assemblyItemId: string, unitsToBuild: number): void {
  updateDb((draft) => {
    const parent = draft.items.find((i) => i.id === assemblyItemId)
    if (!parent || !parent.bomComponents?.length || unitsToBuild <= 0) return

    const nowIso = new Date().toISOString()
    const today = nowIso.slice(0, 10)
    const buildId = `asm-${Date.now()}`
    let totalBuildCostCents = 0

    for (const comp of parent.bomComponents) {
      const compItem = draft.items.find((i) => i.id === comp.itemId)
      if (!compItem) continue
      const consumedMilli = Math.round(comp.qtyMilli * unitsToBuild)
      const compCostCents = Math.round((consumedMilli / 10000) * (compItem.avgCostMicro / 100))
      totalBuildCostCents += compCostCents
      compItem.qohMilli -= consumedMilli

      draft.stockMovements.unshift({
        id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: compItem.id,
        itemName: compItem.name,
        deltaMilli: -consumedMilli,
        unitCostMicro: compItem.avgCostMicro,
        totalCostCents: -compCostCents,
        reason: 'assembly_consume',
        sourceType: 'assembly_build',
        sourceId: buildId,
        createdAt: nowIso,
      })
    }

    const addedMilli = Math.round(unitsToBuild * 10000)
    const unitCostMicro = Math.round((totalBuildCostCents * 100) / unitsToBuild)
    const oldValCents = Math.max(0, parent.qohMilli / 10000) * (parent.avgCostMicro / 100)
    const newQtyUnits = (parent.qohMilli + addedMilli) / 10000
    parent.avgCostMicro = newQtyUnits > 0 ? Math.round(((oldValCents + totalBuildCostCents) / newQtyUnits) * 100) : unitCostMicro
    parent.qohMilli += addedMilli

    draft.stockMovements.unshift({
      id: `mv-${Date.now()}-parent`,
      itemId: parent.id,
      itemName: parent.name,
      deltaMilli: addedMilli,
      unitCostMicro,
      totalCostCents: totalBuildCostCents,
      reason: 'assembly_build',
      sourceType: 'assembly_build',
      sourceId: buildId,
      createdAt: nowIso,
    })

    // Inventory Asset ↔ Inventory Asset reclassification memo for audit trail
    if (totalBuildCostCents > 0) {
      postJournal(draft, {
        postingDate: today,
        sourceType: 'assembly_build',
        sourceId: buildId,
        memo: `Built ${unitsToBuild}× ${parent.name}`,
        lines: [
          { accountId: parent.assetAccountId, debitCents: totalBuildCostCents, creditCents: 0, memo: 'Finished Pack' },
          { accountId: 'acc-inv', debitCents: 0, creditCents: totalBuildCostCents, memo: 'Consumed Bulk & Packaging' },
        ],
      })
    }
  })
}

export function createPurchaseOrder(params: {
  supplierId: string
  lines: { itemId: string; qtyOrderedMilli: number; unitCostExGstCents: number }[]
}): PurchaseOrder {
  let po!: PurchaseOrder
  updateDb((draft) => {
    const seq = draft.meta.nextPoSeq++
    const poLines = params.lines.map((l) => {
      const item = draft.items.find((i) => i.id === l.itemId)!
      return {
        itemId: item.id,
        itemName: item.name,
        qtyOrderedMilli: l.qtyOrderedMilli,
        qtyReceivedMilli: 0,
        unitCostExGstCents: l.unitCostExGstCents,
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
      totalExGstCents: poLines.reduce(
        (s, l) => s + Math.round((l.qtyOrderedMilli / 10000) * l.unitCostExGstCents),
        0,
      ),
    }
    draft.purchaseOrders.unshift(po)
  })
  return po
}

export function autoGenerateReorderPos(): number {
  let created = 0
  updateDb((draft) => {
    const lowItems = draft.items.filter((i) => i.type === 'STOCK' && i.qohMilli <= i.reorderPointMilli)
    const bySup = new Map<string, typeof lowItems>()
    for (const it of lowItems) {
      const arr = bySup.get(it.preferredSupplierId) ?? []
      arr.push(it)
      bySup.set(it.preferredSupplierId, arr)
    }
    const today = new Date().toISOString().slice(0, 10)
    for (const [supplierId, list] of bySup.entries()) {
      const seq = draft.meta.nextPoSeq++
      const lines = list.slice(0, 15).map((it) => {
        const orderUnits = Math.max(5, Math.ceil((it.reorderPointMilli * 2 - it.qohMilli) / 10000))
        return {
          itemId: it.id,
          itemName: it.name,
          qtyOrderedMilli: orderUnits * 10000,
          qtyReceivedMilli: 0,
          unitCostExGstCents: Math.round(it.avgCostMicro / 100),
          taxCodeId: it.taxCodeId,
        }
      })
      draft.purchaseOrders.unshift({
        id: `po-${seq}`,
        poNumber: `PO-${seq}`,
        supplierId,
        orderDate: today,
        status: 'draft',
        lines,
        totalExGstCents: lines.reduce(
          (s, l) => s + Math.round((l.qtyOrderedMilli / 10000) * l.unitCostExGstCents),
          0,
        ),
      })
      created++
    }
  })
  return created
}

export function receivePurchaseOrderAsBill(
  poId: string,
  supplierInvoiceNo: string,
  receiveFraction = 1,
): SupplierBill {
  let bill!: SupplierBill
  updateDb((draft) => {
    const po = draft.purchaseOrders.find((p) => p.id === poId)
    if (!po) throw new Error('PO not found')
    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()
    const billId = `bill-${Date.now()}`

    let totalExCents = 0
    let gstTotalCents = 0
    const billLines: SupplierBill['lines'] = []

    for (const l of po.lines) {
      const remaining = l.qtyOrderedMilli - l.qtyReceivedMilli
      if (remaining <= 0) continue
      const qtyMilli = Math.round(remaining * receiveFraction)
      if (qtyMilli <= 0) continue
      l.qtyReceivedMilli += qtyMilli

      const item = draft.items.find((i) => i.id === l.itemId)
      const lineExCents = Math.round((qtyMilli / 10000) * l.unitCostExGstCents)
      const lineGstCents = l.taxCodeId === 'S' ? Math.round(lineExCents * 0.15) : 0
      totalExCents += lineExCents
      gstTotalCents += lineGstCents

      if (item) {
        const oldValCents = Math.max(0, item.qohMilli / 10000) * (item.avgCostMicro / 100)
        const newQtyUnits = (item.qohMilli + qtyMilli) / 10000
        item.avgCostMicro =
          newQtyUnits > 0
            ? Math.round(((oldValCents + lineExCents) / newQtyUnits) * 100)
            : l.unitCostExGstCents * 100
        item.qohMilli += qtyMilli
        draft.stockMovements.unshift({
          id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          itemId: item.id,
          itemName: item.name,
          deltaMilli: qtyMilli,
          unitCostMicro: l.unitCostExGstCents * 100,
          totalCostCents: lineExCents,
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
        qtyMilli,
        unitCostExGstCents: l.unitCostExGstCents,
        taxCodeId: l.taxCodeId,
        gstCents: lineGstCents,
        lineTotalIncGstCents: lineExCents + lineGstCents,
      })
    }

    const allDone = po.lines.every((l) => l.qtyReceivedMilli >= l.qtyOrderedMilli)
    po.status = allDone ? 'closed' : 'partial'
    const totalIncGstCents = totalExCents + gstTotalCents

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'supplier_bill',
      sourceId: billId,
      memo: `Supplier Bill ${supplierInvoiceNo} (${po.poNumber})`,
      lines: [
        { accountId: 'acc-inv', debitCents: totalExCents, creditCents: 0, taxCodeId: 'S', memo: 'Stock Received' },
        ...(gstTotalCents > 0 ? [{ accountId: 'acc-gst-paid', debitCents: gstTotalCents, creditCents: 0, taxCodeId: 'S' as const, memo: 'GST Paid' }] : []),
        { accountId: 'acc-ap', debitCents: 0, creditCents: totalIncGstCents, memo: 'Accounts Payable' },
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
      totalIncGstCents,
      gstTotalCents,
      balanceDueCents: totalIncGstCents,
      status: 'open',
      journalEntryId: je.id,
    }
    draft.supplierBills.unshift(bill)
  })
  return bill
}

export function createDirectSupplierBill(params: {
  supplierId: string
  supplierInvoiceNo: string
  lines: { accountId: string; description: string; amountExGstCents: number; taxCodeId: TaxCodeId }[]
}): SupplierBill {
  let bill!: SupplierBill
  updateDb((draft) => {
    const today = new Date().toISOString().slice(0, 10)
    const billId = `bill-${Date.now()}`
    let totalIncGstCents = 0
    let gstTotalCents = 0
    const jeLines: JournalLine[] = []
    const billLines: SupplierBill['lines'] = []

    for (const l of params.lines) {
      const gst = l.taxCodeId === 'S' ? Math.round(l.amountExGstCents * 0.15) : 0
      totalIncGstCents += l.amountExGstCents + gst
      gstTotalCents += gst
      jeLines.push({ accountId: l.accountId, debitCents: l.amountExGstCents, creditCents: 0, taxCodeId: l.taxCodeId, memo: l.description })
      billLines.push({
        accountId: l.accountId,
        description: l.description,
        qtyMilli: 10000,
        unitCostExGstCents: l.amountExGstCents,
        taxCodeId: l.taxCodeId,
        gstCents: gst,
        lineTotalIncGstCents: l.amountExGstCents + gst,
      })
    }
    if (gstTotalCents > 0) {
      jeLines.push({ accountId: 'acc-gst-paid', debitCents: gstTotalCents, creditCents: 0, taxCodeId: 'S', memo: 'GST Paid' })
    }
    jeLines.push({ accountId: 'acc-ap', debitCents: 0, creditCents: totalIncGstCents, memo: 'Accounts Payable' })

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'supplier_bill',
      sourceId: billId,
      memo: `Expense Bill ${params.supplierInvoiceNo}`,
      lines: jeLines,
    })

    bill = {
      id: billId,
      supplierInvoiceNo: params.supplierInvoiceNo,
      supplierId: params.supplierId,
      billDate: today,
      dueDate: today,
      lines: billLines,
      totalIncGstCents,
      gstTotalCents,
      balanceDueCents: totalIncGstCents,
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
    if (!bill || bill.balanceDueCents <= 0) return
    const amt = bill.balanceDueCents
    const today = new Date().toISOString().slice(0, 10)
    bill.balanceDueCents = 0
    bill.paidDate = today
    bill.status = 'paid'
    postJournal(draft, {
      postingDate: today,
      sourceType: 'bill_payment',
      sourceId: bill.id,
      memo: `Pay Supplier Bill ${bill.supplierInvoiceNo}`,
      lines: [
        { accountId: 'acc-ap', debitCents: amt, creditCents: 0, memo: 'Clear AP' },
        { accountId: 'acc-bank-main', debitCents: 0, creditCents: amt, memo: 'Bank Payment' },
      ],
    })
  })
}

export function createCustomerInvoice(params: {
  customerId: string
  isCreditNote?: boolean
  lines: { itemId: string; qtyMilli: number; unitPriceIncGstCents: number }[]
}): Invoice {
  let inv!: Invoice
  updateDb((draft) => {
    const seq = draft.meta.nextInvSeq++
    const isCN = Boolean(params.isCreditNote)
    const invId = `${isCN ? 'cn' : 'inv'}-${seq}`
    const invoiceNo = `${isCN ? 'CRN' : 'INV'}-${seq}`
    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()

    let totalIncGstCents = 0
    let gstTotalCents = 0
    let totalCogsCents = 0
    const incomeMap = new Map<string, number>()
    const invLines: Invoice['lines'] = []

    for (const l of params.lines) {
      const item = draft.items.find((i) => i.id === l.itemId)!
      const lineTotal = Math.round((l.qtyMilli / 10000) * l.unitPriceIncGstCents)
      const lineEx = item.taxCodeId === 'S' ? Math.round((lineTotal * 100) / 115) : lineTotal
      const lineGst = lineTotal - lineEx
      const lineCost = Math.round((l.qtyMilli / 10000) * (item.avgCostMicro / 100))

      totalIncGstCents += lineTotal
      gstTotalCents += lineGst
      totalCogsCents += lineCost
      incomeMap.set(item.incomeAccountId, (incomeMap.get(item.incomeAccountId) ?? 0) + lineEx)

      item.qohMilli += isCN ? l.qtyMilli : -l.qtyMilli
      draft.stockMovements.unshift({
        id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: item.id,
        itemName: item.name,
        deltaMilli: isCN ? l.qtyMilli : -l.qtyMilli,
        unitCostMicro: item.avgCostMicro,
        totalCostCents: isCN ? lineCost : -lineCost,
        reason: isCN ? 'refund' : 'sale',
        sourceType: 'invoice',
        sourceId: invId,
        createdAt: nowIso,
      })

      invLines.push({
        itemId: item.id,
        description: item.name,
        qtyMilli: l.qtyMilli,
        unitPriceIncGstCents: l.unitPriceIncGstCents,
        taxCodeId: item.taxCodeId,
        gstCents: lineGst,
        lineTotalIncGstCents: lineTotal,
        lineCostCents: lineCost,
      })
    }

    const jeLines: JournalLine[] = isCN
      ? [
          ...[...incomeMap.entries()].map(([accId, amt]) => ({ accountId: accId, debitCents: amt, creditCents: 0, taxCodeId: 'S' as const, memo: `${invoiceNo} Credit` })),
          ...(gstTotalCents > 0 ? [{ accountId: 'acc-gst-col', debitCents: gstTotalCents, creditCents: 0, taxCodeId: 'S' as const, memo: `${invoiceNo} GST` }] : []),
          { accountId: 'acc-ar', debitCents: 0, creditCents: totalIncGstCents, memo: `${invoiceNo} AR Credit` },
          ...(totalCogsCents > 0
            ? [
                { accountId: 'acc-inv', debitCents: totalCogsCents, creditCents: 0, memo: `${invoiceNo} Restock` },
                { accountId: 'acc-cogs', debitCents: 0, creditCents: totalCogsCents, memo: `${invoiceNo} Reverse COGS` },
              ]
            : []),
        ]
      : [
          { accountId: 'acc-ar', debitCents: totalIncGstCents, creditCents: 0, memo: `${invoiceNo} AR` },
          ...[...incomeMap.entries()].map(([accId, amt]) => ({ accountId: accId, debitCents: 0, creditCents: amt, taxCodeId: 'S' as const, memo: `${invoiceNo} Sales` })),
          ...(gstTotalCents > 0 ? [{ accountId: 'acc-gst-col', debitCents: 0, creditCents: gstTotalCents, taxCodeId: 'S' as const, memo: `${invoiceNo} GST` }] : []),
          ...(totalCogsCents > 0
            ? [
                { accountId: 'acc-cogs', debitCents: totalCogsCents, creditCents: 0, memo: `${invoiceNo} COGS` },
                { accountId: 'acc-inv', debitCents: 0, creditCents: totalCogsCents, memo: `${invoiceNo} Inventory` },
              ]
            : []),
        ]

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'invoice',
      sourceId: invId,
      memo: `${isCN ? 'Credit Note' : 'Tax Invoice'} ${invoiceNo}`,
      lines: jeLines,
    })

    inv = {
      id: invId,
      invoiceNo,
      customerId: params.customerId,
      issueDate: today,
      dueDate: today,
      isCreditNote: isCN,
      lines: invLines,
      totalIncGstCents,
      gstTotalCents,
      balanceDueCents: isCN ? 0 : totalIncGstCents,
      status: isCN ? 'paid' : 'open',
      journalEntryId: je.id,
    }
    draft.invoices.unshift(inv)
  })
  return inv
}

export function receiveCustomerPayment(invoiceId: string): void {
  updateDb((draft) => {
    const inv = draft.invoices.find((i) => i.id === invoiceId)
    if (!inv || inv.balanceDueCents <= 0) return
    const amt = inv.balanceDueCents
    const today = new Date().toISOString().slice(0, 10)
    inv.balanceDueCents = 0
    inv.paidDate = today
    inv.status = 'paid'
    postJournal(draft, {
      postingDate: today,
      sourceType: 'customer_receipt',
      sourceId: inv.id,
      memo: `Customer Payment for ${inv.invoiceNo}`,
      lines: [
        { accountId: 'acc-bank-main', debitCents: amt, creditCents: 0, memo: 'Bank Deposit' },
        { accountId: 'acc-ar', debitCents: 0, creditCents: amt, memo: 'Clear AR' },
      ],
    })
  })
}

export function createManualJournal(memo: string, lines: JournalLine[]): void {
  updateDb((draft) => {
    postJournal(draft, {
      postingDate: new Date().toISOString().slice(0, 10),
      sourceType: 'manual',
      sourceId: `manual-${Date.now()}`,
      memo: memo || 'Manual General Journal',
      lines,
    })
  })
}

export function adjustStock(itemId: string, newCountMilli: number, reason: 'stocktake' | 'wastage'): void {
  updateDb((draft) => {
    const item = draft.items.find((i) => i.id === itemId)
    if (!item) return
    const deltaMilli = newCountMilli - item.qohMilli
    if (deltaMilli === 0) return
    const valDeltaCents = Math.round((Math.abs(deltaMilli) / 10000) * (item.avgCostMicro / 100))
    item.qohMilli = newCountMilli

    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()

    const je = postJournal(draft, {
      postingDate: today,
      sourceType: 'stocktake',
      sourceId: item.id,
      memo: `${reason === 'wastage' ? 'Wastage' : 'Stocktake'} ${item.name}`,
      lines:
        deltaMilli < 0
          ? [
              { accountId: 'acc-shrinkage', debitCents: valDeltaCents, creditCents: 0, memo: 'Stock write-down' },
              { accountId: 'acc-inv', debitCents: 0, creditCents: valDeltaCents, memo: 'Inventory Asset' },
            ]
          : [
              { accountId: 'acc-inv', debitCents: valDeltaCents, creditCents: 0, memo: 'Inventory Asset' },
              { accountId: 'acc-shrinkage', debitCents: 0, creditCents: valDeltaCents, memo: 'Stocktake gain' },
            ],
    })

    draft.stockMovements.unshift({
      id: `mv-${Date.now()}`,
      itemId: item.id,
      itemName: item.name,
      deltaMilli,
      unitCostMicro: item.avgCostMicro,
      totalCostCents: Math.round((deltaMilli / 10000) * (item.avgCostMicro / 100)),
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

export function importBankCsv(csvText: string): number {
  let count = 0
  updateDb((draft) => {
    const lines = csvText.split(/\r?\n/).filter((l) => l.trim())
    for (const line of lines) {
      const [date, payee, memo, amountRaw] = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''))
      const amt = Number(amountRaw)
      if (!date || !payee || !Number.isFinite(amt)) continue
      const amountCents = Math.round(amt * 100)
      const bt: BankTransaction = {
        id: `bt-csv-${Date.now()}-${count}`,
        bankAccountId: 'acc-bank-main',
        date,
        payee,
        memo: memo || 'Imported CSV',
        amountCents,
        status: 'unmatched',
      }
      draft.bankTransactions.unshift(bt)
      count++
    }
  })
  return count
}

export function importParsedIif(parsed: ParsedIifResult, sanitizeForDemo: boolean): void {
  updateDb((draft) => {
    const today = new Date().toISOString().slice(0, 10)
    const nowIso = new Date().toISOString()

    const importedItems = parsed.items.map((it, idx) => {
      if (!sanitizeForDemo) return it
      // Sanitize sensitive cost/QOH/barcode when running in public demo mode
      return {
        ...it,
        barcode: `9499${String(10000000 + idx).slice(0, 8)}`,
        avgCostMicro: Math.round(it.priceExGstCents * 0.62 * 100),
        qohMilli: it.isWeighted ? 125000 : 120000,
      }
    })

    draft.items = importedItems
    const totalInvCents = Math.round(
      importedItems.reduce((sum, it) => sum + (it.qohMilli / 10000) * (it.avgCostMicro / 100), 0),
    )
    const totalOpeningEquityCents = 1450000 + 40000 + totalInvCents
    draft.journalEntries = [
      {
        id: 'je-opening',
        entryNo: 'JE-0001',
        postingDate: today,
        sourceType: 'opening',
        sourceId: 'iif-import',
        memo: `Reckon IIF Import (${parsed.items.length} items, ${parsed.boms.length} BOMs)`,
        createdAt: nowIso,
        lines: [
          { accountId: 'acc-bank-main', debitCents: 1450000, creditCents: 0, memo: 'Opening Bank' },
          { accountId: 'acc-cash-till', debitCents: 40000, creditCents: 0, memo: 'Till Float' },
          { accountId: 'acc-inv', debitCents: totalInvCents, creditCents: 0, memo: 'Imported Inventory' },
          { accountId: 'acc-equity', debitCents: 0, creditCents: totalOpeningEquityCents, memo: 'Opening Equity' },
        ],
      },
    ]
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
      const delta =
        acc.normalBalance === 'debit'
          ? line.debitCents - line.creditCents
          : line.creditCents - line.debitCents
      balances.set(acc.id, cur + delta)
    }
  }
  return balances
}

export function computeFinancialStatements(db: SimDatabase) {
  const bal = computeAccountBalances(db)
  const byType = (type: string) =>
    db.accounts
      .filter((a) => a.type === type)
      .map((a) => ({ ...a, balanceCents: bal.get(a.id) ?? 0 }))

  const income = byType('Income')
  const cogs = byType('COGS')
  const expenses = byType('Expense')
  const totalIncomeCents = income.reduce(
    (s, a) => s + (a.normalBalance === 'credit' ? a.balanceCents : -a.balanceCents),
    0,
  )
  const totalCogsCents = cogs.reduce((s, a) => s + a.balanceCents, 0)
  const grossProfitCents = totalIncomeCents - totalCogsCents
  const totalExpensesCents = expenses.reduce((s, a) => s + a.balanceCents, 0)
  const netProfitCents = grossProfitCents - totalExpensesCents

  // IRD GST101A Calculation respecting gstBasis ('payments' vs 'invoice')
  const posSalesTotalCents = db.sales.reduce(
    (s, sale) => s + (sale.isRefund ? -sale.totalIncGstCents : sale.totalIncGstCents),
    0,
  )
  const posGstCents = db.sales.reduce(
    (s, sale) => s + (sale.isRefund ? -sale.gstTotalCents : sale.gstTotalCents),
    0,
  )

  const eligibleInvoices =
    db.meta.gstBasis === 'payments'
      ? db.invoices.filter((i) => i.status === 'paid' && !i.isCreditNote)
      : db.invoices.filter((i) => !i.isCreditNote)
  const invSalesCents = eligibleInvoices.reduce((s, i) => s + i.totalIncGstCents, 0)
  const invGstCents = eligibleInvoices.reduce((s, i) => s + i.gstTotalCents, 0)

  const eligibleBills =
    db.meta.gstBasis === 'payments'
      ? db.supplierBills.filter((b) => b.status === 'paid')
      : db.supplierBills
  const billPurchasesCents = eligibleBills.reduce((s, b) => s + b.totalIncGstCents, 0)
  const billGstCents = eligibleBills.reduce((s, b) => s + b.gstTotalCents, 0)

  const gstBox5TotalSalesCents = posSalesTotalCents + invSalesCents
  const gstBox9GstCollectedCents = posGstCents + invGstCents
  const gstBox11PurchasesCents = billPurchasesCents
  const gstBox13GstPaidCents = billGstCents
  const gstBox15NetPayableCents = gstBox9GstCollectedCents - gstBox13GstPaidCents

  const glGstCollected = bal.get('acc-gst-col') ?? 0
  const glGstPaid = bal.get('acc-gst-paid') ?? 0
  const glNetGst = glGstCollected - glGstPaid

  const assets = [...byType('Bank'), ...byType('AR'), ...byType('Inventory')]
  const liabilities = [
    ...byType('AP'),
    ...byType('Liability'),
    {
      id: 'net-gst',
      code: '2299',
      name: 'Net GST Payable (GL)',
      type: 'GST' as const,
      normalBalance: 'credit' as const,
      defaultTaxCodeId: 'N' as const,
      balanceCents: glNetGst,
    },
  ]
  const equity = [
    ...byType('Equity'),
    {
      id: 'cur-earn',
      code: '3900',
      name: 'Current Year Earnings',
      type: 'Equity' as const,
      normalBalance: 'credit' as const,
      defaultTaxCodeId: 'N' as const,
      balanceCents: netProfitCents,
    },
  ]

  return {
    totalIncomeCents,
    totalCogsCents,
    grossProfitCents,
    totalExpensesCents,
    netProfitCents,
    gstBox5TotalSalesCents,
    gstBox9GstCollectedCents,
    gstBox11PurchasesCents,
    gstBox13GstPaidCents,
    gstBox15NetPayableCents,
    glNetGst,
    totalAssetsCents: assets.reduce((s, a) => s + a.balanceCents, 0),
    totalLiabilitiesCents: liabilities.reduce((s, a) => s + a.balanceCents, 0),
    totalEquityCents: equity.reduce((s, a) => s + a.balanceCents, 0),
    assets,
    liabilities,
    equity,
  }
}

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DemoLoginGate } from '../components/pos-suite/DemoLoginGate'
import { PosErrorBoundary } from '../components/pos-suite/PosErrorBoundary'
import { TouchMenuDesigner } from '../components/pos-suite/TouchMenuDesigner'
import { parseReckonIif, type ParsedIifResult } from '../lib/pos-suite/iif-parser'
import {
  adjustStock,
  autoGenerateReorderPos,
  buildAssembly,
  computeAccountBalances,
  computeFinancialStatements,
  createCustomerInvoice,
  createDirectSupplierBill,
  createManualJournal,
  createPurchaseOrder,
  fmtMoney,
  fmtQty,
  importBankCsv,
  importParsedIif,
  matchBankTransaction,
  paySupplierBill,
  receiveCustomerPayment,
  receivePurchaseOrderAsBill,
  resetDemoDatabase,
  resolveBugReport,
  setGstBasis,
  useSimDb,
} from '../lib/pos-suite/store'
import type { TaxCodeId } from '../lib/pos-suite/types'
import './PosTerminal.css'
import './AccountingSuite.css'

type TabId = 'home' | 'customers' | 'suppliers' | 'inventory' | 'banking' | 'accounts' | 'touchmenu'

export function Component() {
  const db = useSimDb()
  const [tab, setTab] = useState<TabId>('home')
  const [itemFilter, setItemFilter] = useState('')
  const [stocktakeDraft, setStocktakeDraft] = useState<Record<string, string>>({})
  const [drillAccountId, setDrillAccountId] = useState<string | null>(null)
  const [showBugModal, setShowBugModal] = useState(false)

  // IIF Import Wizard state
  const [iifPreview, setIifPreview] = useState<ParsedIifResult | null>(null)
  const [sanitizeImport, setSanitizeImport] = useState(true)

  // Assembly build qty
  const [asmBuildQty, setAsmBuildQty] = useState<Record<string, string>>({})

  // Multi-line PO state
  const [poSupplierId, setPoSupplierId] = useState(db.suppliers[0]?.id ?? '')
  const [poLines, setPoLines] = useState<{ itemId: string; qty: string; cost: string }[]>([
    { itemId: db.items[0]?.id ?? '', qty: '10', cost: '3.00' },
  ])

  // Direct Expense Bill state
  const [expSupId, setExpSupId] = useState(db.suppliers[0]?.id ?? '')
  const [expInvNo, setExpInvNo] = useState('PWR-901')
  const [expAccId, setExpAccId] = useState('acc-power')
  const [expDesc, setExpDesc] = useState('Monthly Power')
  const [expAmt, setExpAmt] = useState('240.00')
  const [expTax, setExpTax] = useState<TaxCodeId>('S')

  // Multi-line Invoice / Credit Note state
  const [invCustId, setInvCustId] = useState(db.customers[0]?.id ?? '')
  const [invIsCredit, setInvIsCredit] = useState(false)
  const [invLines, setInvLines] = useState<{ itemId: string; qty: string }[]>([
    { itemId: db.items[0]?.id ?? '', qty: '2' },
  ])

  // Bank CSV import
  const [bankCsv, setBankCsv] = useState('2026-12-10,Golden Bay Power,Direct Debit,-240.00')

  // Manual Journal state
  const [mjMemo, setMjMemo] = useState('Month-end accrual')
  const [mjDrAcc, setMjDrAcc] = useState('acc-power')
  const [mjCrAcc, setMjCrAcc] = useState('acc-ap')
  const [mjAmt, setMjAmt] = useState('150.00')

  const balances = useMemo(() => computeAccountBalances(db), [db])
  const fin = useMemo(() => computeFinancialStatements(db), [db])

  const filteredItems = useMemo(() => {
    const q = itemFilter.trim().toLowerCase()
    const list = q
      ? db.items.filter(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.sku.toLowerCase().includes(q) ||
            i.barcode.includes(q),
        )
      : db.items
    return list.slice(0, 60)
  }, [db.items, itemFilter])

  const assemblies = useMemo(() => db.items.filter((i) => i.type === 'ASSEMBLY' && i.bomComponents?.length), [db.items])
  const lowStockCount = db.items.filter((i) => i.type === 'STOCK' && i.qohMilli <= i.reorderPointMilli).length
  const drillAccount = db.accounts.find((a) => a.id === drillAccountId)

  const handleIifUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setIifPreview(parseReckonIif(text))
  }

  const openBugsCount = (db.bugReports ?? []).filter((b) => b.status === 'open').length

  return (
    <PosErrorBoundary>
      <DemoLoginGate portalName="Golden Bay Organics — Modernised Reckon Suite" defaultUsername="manager">
        <div className="acct-shell">
          <header className="sim-topbar">
            <div className="sim-topbar-brand">
              <span>Golden Bay Organics — Modernised Reckon Suite</span>
              <span className="sim-badge">SIMULATED FIREBASE • DEMO DATA</span>
            </div>
            <nav className="sim-nav">
              <Link to="/pos">POS Till</Link>
              <Link to="/accounting" className="active">Accounting Suite</Link>
              <Link to="/">Website</Link>
              <button type="button" onClick={() => setShowBugModal(true)}>
                Bug Log ({openBugsCount})
              </button>
              <button type="button" className="danger" onClick={() => resetDemoDatabase()}>
                Reset Demo
              </button>
            </nav>
          </header>

        <nav className="acct-tabs">
          {[
            { id: 'home', label: '1. Home (Workflow Map)' },
            { id: 'customers', label: '2. Customers & Sales' },
            { id: 'suppliers', label: '3. Suppliers & Purchases' },
            { id: 'inventory', label: '4. Inventory, BOMs & Import' },
            { id: 'banking', label: '5. Banking & Z-Reads' },
            { id: 'accounts', label: '6. Accounts, GST101A & Reports' },
            { id: 'touchmenu', label: '7. Touch Menu Tree' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              className={`acct-tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id as TabId)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <main className="acct-main">
          {/* KPI Strip */}
          <section className="acct-kpi-row">
            <div className="acct-kpi">
              <div className="acct-kpi-label">Operating Bank</div>
              <div className="acct-kpi-val">{fmtMoney(balances.get('acc-bank-main') ?? 0)}</div>
            </div>
            <div className="acct-kpi">
              <div className="acct-kpi-label">Inventory Asset</div>
              <div className="acct-kpi-val">{fmtMoney(balances.get('acc-inv') ?? 0)}</div>
            </div>
            <div className="acct-kpi">
              <div className="acct-kpi-label">Net Profit (Sim)</div>
              <div className="acct-kpi-val">{fmtMoney(fin.netProfitCents)}</div>
            </div>
            <div className="acct-kpi">
              <div className="acct-kpi-label">GST101A ({db.meta.gstBasis})</div>
              <div className="acct-kpi-val">{fmtMoney(fin.gstBox15NetPayableCents)}</div>
            </div>
            <div className="acct-kpi">
              <div className="acct-kpi-label">Low Stock Alerts</div>
              <div className="acct-kpi-val">{lowStockCount}</div>
            </div>
          </section>

          {/* TAB 1: HOME */}
          {tab === 'home' && (
            <section className="acct-card">
              <h2>Reckon-Style Workflow Map</h2>
              <div className="acct-workflow-grid">
                <div className="acct-flow-box">
                  <strong>Suppliers &amp; Purchasing</strong>
                  <div className="acct-flow-steps">
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('suppliers')}>Purchase Orders ({db.purchaseOrders.length})</button>
                    <span>→</span>
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('suppliers')}>Receive / Expense Bills ({db.supplierBills.length})</button>
                    <span>→</span>
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('suppliers')}>Pay Bills</button>
                  </div>
                </div>

                <div className="acct-flow-box">
                  <strong>Customers &amp; POS</strong>
                  <div className="acct-flow-steps">
                    <Link to="/pos" className="acct-flow-btn" style={{ textDecoration: 'none' }}>Open POS Till ({db.sales.length})</Link>
                    <span>•</span>
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('customers')}>Invoices &amp; Credits ({db.invoices.length})</button>
                    <span>→</span>
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('customers')}>Receive Payments</button>
                  </div>
                </div>

                <div className="acct-flow-box">
                  <strong>Inventory, Kitchen BOMs &amp; Imports</strong>
                  <div className="acct-flow-steps">
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('inventory')}>Build Assemblies ({assemblies.length})</button>
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('inventory')}>Stocktake</button>
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('inventory')}>Import Reckon .IIF</button>
                  </div>
                </div>

                <div className="acct-flow-box">
                  <strong>Banking, NZ GST &amp; Reports</strong>
                  <div className="acct-flow-steps">
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('banking')}>Bank Feed &amp; Z-Reads</button>
                    <button type="button" className="acct-flow-btn" onClick={() => setTab('accounts')}>GST101A &amp; Drill-Down Reports</button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* TAB 2: CUSTOMERS & SALES */}
          {tab === 'customers' && (
            <>
              <section className="acct-card">
                <h2>Create Multi-Line Tax Invoice / Credit Note</h2>
                <div className="acct-form-row">
                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem' }}>Customer</label>
                    <select className="acct-select" value={invCustId} onChange={(e) => setInvCustId(e.target.value)}>
                      {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
                    <input type="checkbox" checked={invIsCredit} onChange={(e) => setInvIsCredit(e.target.checked)} />
                    Credit Note (Restocks &amp; Credits AR)
                  </label>
                </div>

                {invLines.map((line, idx) => (
                  <div key={idx} className="acct-form-row" style={{ marginBottom: '0.4rem' }}>
                    <select
                      className="acct-select"
                      value={line.itemId}
                      onChange={(e) => setInvLines((prev) => prev.map((l, i) => (i === idx ? { ...l, itemId: e.target.value } : l)))}
                    >
                      {db.items.slice(0, 60).map((i) => <option key={i.id} value={i.id}>{i.name} ({fmtMoney(i.price2Cents)})</option>)}
                    </select>
                    <input
                      className="acct-input"
                      type="number"
                      step="0.5"
                      value={line.qty}
                      onChange={(e) => setInvLines((prev) => prev.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l)))}
                      style={{ width: '80px' }}
                    />
                    {invLines.length > 1 && (
                      <button type="button" className="acct-btn secondary" onClick={() => setInvLines((prev) => prev.filter((_, i) => i !== idx))}>×</button>
                    )}
                  </div>
                ))}

                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
                  <button
                    type="button"
                    className="acct-btn secondary"
                    onClick={() => setInvLines((prev) => [...prev, { itemId: db.items[0]?.id ?? '', qty: '1' }])}
                  >
                    + Add Line
                  </button>
                  <button
                    type="button"
                    className="acct-btn"
                    onClick={() => {
                      const valid = invLines
                        .map((l) => {
                          const it = db.items.find((i) => i.id === l.itemId)
                          const q = parseFloat(l.qty)
                          return it && Number.isFinite(q) && q > 0
                            ? { itemId: it.id, qtyMilli: Math.round(q * 10000), unitPriceIncGstCents: it.price2Cents }
                            : null
                        })
                        .filter((x): x is NonNullable<typeof x> => x !== null)
                      if (valid.length > 0) createCustomerInvoice({ customerId: invCustId, isCreditNote: invIsCredit, lines: valid })
                    }}
                  >
                    {invIsCredit ? 'Issue Credit Note' : 'Issue Tax Invoice'}
                  </button>
                </div>

                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>Doc #</th><th>Customer</th><th>Date</th><th className="num">Total</th><th className="num">Balance Due</th><th>Status</th><th>Action</th></tr>
                    </thead>
                    <tbody>
                      {db.invoices.length === 0 ? (
                        <tr><td colSpan={7} style={{ color: '#64748b' }}>No invoices issued yet.</td></tr>
                      ) : (
                        db.invoices.map((inv) => (
                          <tr key={inv.id}>
                            <td><strong>{inv.invoiceNo}</strong></td>
                            <td>{db.customers.find((c) => c.id === inv.customerId)?.name}</td>
                            <td>{inv.issueDate}</td>
                            <td className="num">{fmtMoney(inv.totalIncGstCents)}</td>
                            <td className="num">{fmtMoney(inv.balanceDueCents)}</td>
                            <td><span className={`acct-badge ${inv.status}`}>{inv.status}</span></td>
                            <td>
                              {inv.status === 'open' && (
                                <button type="button" className="acct-btn green" onClick={() => receiveCustomerPayment(inv.id)}>
                                  Receive Payment
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="acct-card">
                <h3>Recent POS Receipts &amp; Refunds</h3>
                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>Receipt #</th><th>Items</th><th className="num">Rounding</th><th className="num">GST</th><th className="num">Total</th><th>Journal</th></tr>
                    </thead>
                    <tbody>
                      {db.sales.length === 0 ? (
                        <tr><td colSpan={6} style={{ color: '#64748b' }}>No POS sales yet.</td></tr>
                      ) : (
                        db.sales.map((s) => (
                          <tr key={s.id}>
                            <td><strong>{s.receiptNo}</strong></td>
                            <td>{s.lines.map((l) => `${fmtQty(l.qtyMilli)}× ${l.name}`).join(', ')}</td>
                            <td className="num">{fmtMoney(s.payments.roundingCents)}</td>
                            <td className="num">{fmtMoney(s.gstTotalCents)}</td>
                            <td className="num">{fmtMoney(s.isRefund ? -s.totalIncGstCents : s.totalIncGstCents)}</td>
                            <td>{s.journalEntryId}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 3: SUPPLIERS & PURCHASES */}
          {tab === 'suppliers' && (
            <>
              <section className="acct-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <h2 style={{ margin: 0 }}>Purchase Orders (Multi-Line + Auto-Reorder)</h2>
                  <button type="button" className="acct-btn green" onClick={() => autoGenerateReorderPos()}>
                    Auto-Generate Low-Stock POs ({lowStockCount} low)
                  </button>
                </div>

                <div className="acct-form-row" style={{ marginTop: '0.75rem' }}>
                  <select className="acct-select" value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)}>
                    {db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                {poLines.map((line, idx) => (
                  <div key={idx} className="acct-form-row" style={{ marginBottom: '0.4rem' }}>
                    <select
                      className="acct-select"
                      value={line.itemId}
                      onChange={(e) => setPoLines((prev) => prev.map((l, i) => (i === idx ? { ...l, itemId: e.target.value } : l)))}
                    >
                      {db.items.slice(0, 60).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                    </select>
                    <input className="acct-input" type="number" value={line.qty} onChange={(e) => setPoLines((prev) => prev.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l)))} style={{ width: '75px' }} />
                    <input className="acct-input" type="number" step="0.01" value={line.cost} onChange={(e) => setPoLines((prev) => prev.map((l, i) => (i === idx ? { ...l, cost: e.target.value } : l)))} style={{ width: '95px' }} />
                    {poLines.length > 1 && <button type="button" className="acct-btn secondary" onClick={() => setPoLines((prev) => prev.filter((_, i) => i !== idx))}>×</button>}
                  </div>
                ))}
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
                  <button type="button" className="acct-btn secondary" onClick={() => setPoLines((p) => [...p, { itemId: db.items[0]?.id ?? '', qty: '5', cost: '3.00' }])}>+ Add Line</button>
                  <button
                    type="button"
                    className="acct-btn"
                    onClick={() => {
                      const valid = poLines
                        .map((l) => {
                          const q = parseFloat(l.qty)
                          const c = parseFloat(l.cost)
                          return Number.isFinite(q) && q > 0 && Number.isFinite(c)
                            ? { itemId: l.itemId, qtyOrderedMilli: Math.round(q * 10000), unitCostExGstCents: Math.round(c * 100) }
                            : null
                        })
                        .filter((x): x is NonNullable<typeof x> => x !== null)
                      if (valid.length > 0) createPurchaseOrder({ supplierId: poSupplierId, lines: valid })
                    }}
                  >
                    Create PO
                  </button>
                </div>

                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>PO #</th><th>Supplier</th><th>Lines</th><th className="num">Total ex GST</th><th>Status</th><th>Receive</th></tr>
                    </thead>
                    <tbody>
                      {db.purchaseOrders.map((po) => (
                        <tr key={po.id}>
                          <td><strong>{po.poNumber}</strong></td>
                          <td>{db.suppliers.find((s) => s.id === po.supplierId)?.name}</td>
                          <td>{po.lines.map((l) => `${fmtQty(l.qtyReceivedMilli)}/${fmtQty(l.qtyOrderedMilli)}× ${l.itemName}`).join(', ')}</td>
                          <td className="num">{fmtMoney(po.totalExGstCents)}</td>
                          <td><span className={`acct-badge ${po.status === 'closed' ? 'paid' : 'open'}`}>{po.status}</span></td>
                          <td style={{ display: 'flex', gap: '0.35rem' }}>
                            {po.status !== 'closed' && (
                              <>
                                <button type="button" className="acct-btn secondary" onClick={() => receivePurchaseOrderAsBill(po.id, `SINV-${po.poNumber}-P`, 0.5)}>
                                  50% Partial
                                </button>
                                <button type="button" className="acct-btn green" onClick={() => receivePurchaseOrderAsBill(po.id, `SINV-${po.poNumber}`, 1)}>
                                  Receive All &amp; Bill
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="acct-card">
                <h3>Enter Direct Expense Bill (Power, Rent, Freight)</h3>
                <div className="acct-form-row">
                  <select className="acct-select" value={expSupId} onChange={(e) => setExpSupId(e.target.value)}>
                    {db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <input className="acct-input" value={expInvNo} onChange={(e) => setExpInvNo(e.target.value)} placeholder="Inv #" style={{ width: '95px' }} />
                  <select className="acct-select" value={expAccId} onChange={(e) => setExpAccId(e.target.value)}>
                    {db.accounts.filter((a) => a.type === 'Expense' || a.type === 'COGS').map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                  </select>
                  <input className="acct-input" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description" />
                  <input className="acct-input" type="number" step="0.01" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} style={{ width: '95px' }} />
                  <select className="acct-select" value={expTax} onChange={(e) => setExpTax(e.target.value as TaxCodeId)}>
                    <option value="S">S (15%)</option>
                    <option value="Z">Z (0%)</option>
                    <option value="E">E (Exempt)</option>
                  </select>
                  <button
                    type="button"
                    className="acct-btn"
                    onClick={() => {
                      const cents = Math.round((parseFloat(expAmt) || 0) * 100)
                      if (cents <= 0) return
                      createDirectSupplierBill({
                        supplierId: expSupId,
                        supplierInvoiceNo: expInvNo,
                        lines: [{ accountId: expAccId, description: expDesc, amountExGstCents: cents, taxCodeId: expTax }],
                      })
                    }}
                  >
                    Enter Bill
                  </button>
                </div>

                <h3>Supplier Bills (Accounts Payable)</h3>
                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>Supplier Inv #</th><th>Supplier</th><th className="num">Total inc GST</th><th className="num">Balance Due</th><th>Status</th><th>Action</th></tr>
                    </thead>
                    <tbody>
                      {db.supplierBills.length === 0 ? (
                        <tr><td colSpan={6} style={{ color: '#64748b' }}>No supplier bills yet.</td></tr>
                      ) : (
                        db.supplierBills.map((b) => (
                          <tr key={b.id}>
                            <td><strong>{b.supplierInvoiceNo}</strong></td>
                            <td>{db.suppliers.find((s) => s.id === b.supplierId)?.name}</td>
                            <td className="num">{fmtMoney(b.totalIncGstCents)}</td>
                            <td className="num">{fmtMoney(b.balanceDueCents)}</td>
                            <td><span className={`acct-badge ${b.status}`}>{b.status}</span></td>
                            <td>
                              {b.status === 'open' && (
                                <button type="button" className="acct-btn" onClick={() => paySupplierBill(b.id)}>Pay Bill</button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 4: INVENTORY, KITCHEN BOMs & RECKON IIF IMPORT */}
          {tab === 'inventory' && (
            <>
              <section className="acct-card">
                <h2>Reckon .IIF Import Wizard (Future Exports Ready)</h2>
                <p style={{ fontSize: '0.85rem', color: '#475569', marginTop: 0 }}>
                  Drop any Reckon Accounts <code>.IIF</code> export to parse <code>STOCK</code>, <code>ASSEMBLY</code> BOMs, <code>SERV</code>, and account mappings directly in your browser.
                </p>
                <div className="acct-form-row">
                  <input type="file" accept=".iif,.IIF" onChange={handleIifUpload} />
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
                    <input type="checkbox" checked={sanitizeImport} onChange={(e) => setSanitizeImport(e.target.checked)} />
                    Sanitize cost/QOH/barcodes for public demo testing
                  </label>
                </div>
                {iifPreview && (
                  <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', padding: '0.75rem', fontSize: '0.85rem' }}>
                    <strong>Parsed {iifPreview.reckonVersion}</strong> (exported {iifPreview.exportedAt}):{' '}
                    <strong>{iifPreview.stats.stockCount}</strong> STOCK,{' '}
                    <strong>{iifPreview.stats.assemblyCount}</strong> ASSEMBLY (<strong>{iifPreview.stats.bomCount}</strong> BOM recipes),{' '}
                    <strong>{iifPreview.stats.nonZeroQntyCount}</strong> non-zero QOH,{' '}
                    <strong>{iifPreview.accountNames.length}</strong> GL accounts.
                    <button
                      type="button"
                      className="acct-btn green"
                      style={{ marginLeft: '0.75rem' }}
                      onClick={() => {
                        importParsedIif(iifPreview, sanitizeImport)
                        setIifPreview(null)
                      }}
                    >
                      Apply to Browser Sandbox
                    </button>
                  </div>
                )}
              </section>

              <section className="acct-card">
                <h2>Kitchen &amp; Bulk Repackaging — Build Assemblies ({assemblies.length})</h2>
                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>Assembly Pack</th><th>BOM Recipe (Ingredients &amp; Packaging)</th><th className="num">QOH</th><th>Build Batch</th></tr>
                    </thead>
                    <tbody>
                      {assemblies.slice(0, 20).map((asm) => (
                        <tr key={asm.id}>
                          <td><strong>{asm.name}</strong><br /><small style={{ color: '#64748b' }}>Avg Cost: {fmtMoney(Math.round(asm.avgCostMicro / 100))}</small></td>
                          <td>
                            {asm.bomComponents?.map((c) => {
                              const comp = db.items.find((i) => i.id === c.itemId)
                              return (
                                <div key={c.itemId} style={{ fontSize: '0.78rem' }}>
                                  {fmtQty(c.qtyMilli)} × {comp?.name ?? c.itemId} (avail: {comp ? fmtQty(comp.qohMilli) : '?'})
                                </div>
                              )
                            })}
                          </td>
                          <td className="num"><strong>{fmtQty(asm.qohMilli)}</strong></td>
                          <td>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <input
                                type="number"
                                min="1"
                                className="acct-input"
                                style={{ width: '64px' }}
                                placeholder="10"
                                value={asmBuildQty[asm.id] ?? '10'}
                                onChange={(e) => setAsmBuildQty({ ...asmBuildQty, [asm.id]: e.target.value })}
                              />
                              <button
                                type="button"
                                className="acct-btn green"
                                onClick={() => {
                                  const units = parseFloat(asmBuildQty[asm.id] ?? '10')
                                  if (Number.isFinite(units) && units > 0) buildAssembly(asm.id, units)
                                }}
                              >
                                Build
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="acct-card">
                <h3>Item List &amp; Stocktake (Top 60 of {db.items.length})</h3>
                <div className="acct-form-row">
                  <input className="acct-input" placeholder="Filter by name, SKU, or barcode..." value={itemFilter} onChange={(e) => setItemFilter(e.target.value)} style={{ minWidth: '280px' }} />
                </div>
                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>SKU</th><th>Item</th><th>Barcode</th><th className="num">Avg Cost</th><th className="num">Retail</th><th className="num">QOH</th><th>Stocktake</th></tr>
                    </thead>
                    <tbody>
                      {filteredItems.map((it) => (
                        <tr key={it.id}>
                          <td>{it.sku}</td>
                          <td><strong>{it.name}</strong><br /><small style={{ color: '#64748b' }}>{it.category}</small></td>
                          <td><code>{it.barcode}</code></td>
                          <td className="num">{fmtMoney(Math.round(it.avgCostMicro / 100))}</td>
                          <td className="num">{fmtMoney(it.priceIncGstCents)}</td>
                          <td className="num" style={{ color: it.qohMilli <= it.reorderPointMilli ? '#dc2626' : '#0f172a', fontWeight: 700 }}>{fmtQty(it.qohMilli)}</td>
                          <td>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                              <input
                                type="number"
                                step="0.5"
                                className="acct-input"
                                style={{ width: '74px' }}
                                placeholder={fmtQty(it.qohMilli)}
                                value={stocktakeDraft[it.id] ?? ''}
                                onChange={(e) => setStocktakeDraft({ ...stocktakeDraft, [it.id]: e.target.value })}
                              />
                              <button
                                type="button"
                                className="acct-btn secondary"
                                onClick={() => {
                                  const val = parseFloat(stocktakeDraft[it.id] ?? '')
                                  if (Number.isFinite(val)) {
                                    adjustStock(it.id, Math.round(val * 10000), 'stocktake')
                                    setStocktakeDraft({ ...stocktakeDraft, [it.id]: '' })
                                  }
                                }}
                              >
                                Set
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 5: BANKING & REGISTER */}
          {tab === 'banking' && (
            <>
              <section className="acct-card">
                <h2>NZ Bank Feed CSV Importer &amp; Reconciliation</h2>
                <div className="acct-form-row">
                  <input className="acct-input" value={bankCsv} onChange={(e) => setBankCsv(e.target.value)} style={{ flex: 1, minWidth: '260px' }} />
                  <button type="button" className="acct-btn" onClick={() => importBankCsv(bankCsv)}>Import CSV Line</button>
                </div>
                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>Date</th><th>Payee</th><th>Memo</th><th className="num">Amount</th><th>Status</th><th>Action</th></tr>
                    </thead>
                    <tbody>
                      {db.bankTransactions.map((bt) => (
                        <tr key={bt.id}>
                          <td>{bt.date}</td>
                          <td><strong>{bt.payee}</strong></td>
                          <td>{bt.memo}</td>
                          <td className="num" style={{ color: bt.amountCents >= 0 ? '#16a34a' : '#dc2626', fontWeight: 700 }}>{fmtMoney(bt.amountCents)}</td>
                          <td><span className={`acct-badge ${bt.status === 'reconciled' ? 'paid' : 'open'}`}>{bt.status}</span></td>
                          <td>
                            <button type="button" className="acct-btn secondary" onClick={() => matchBankTransaction(bt.id)}>
                              {bt.status === 'reconciled' ? 'Unmatch' : 'Reconcile'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="acct-card">
                <h3>Till Shifts &amp; Z-Read Batches</h3>
                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>Till</th><th>Status</th><th className="num">Float</th><th className="num">Cash</th><th className="num">EFTPOS</th><th className="num">Bank Drop</th><th className="num">Variance</th></tr>
                    </thead>
                    <tbody>
                      {db.shifts.map((sh) => (
                        <tr key={sh.id}>
                          <td><strong>{sh.tillId}</strong></td>
                          <td><span className={`acct-badge ${sh.status === 'open' ? 'open' : 'paid'}`}>{sh.status}</span></td>
                          <td className="num">{fmtMoney(sh.openingFloatCents)}</td>
                          <td className="num">{fmtMoney(sh.cashSalesCents)}</td>
                          <td className="num">{fmtMoney(sh.eftposSalesCents)}</td>
                          <td className="num">{sh.bankDropCents != null ? fmtMoney(sh.bankDropCents) : '-'}</td>
                          <td className="num">{sh.varianceCents != null ? fmtMoney(sh.varianceCents) : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 6: ACCOUNTS, GST101A & DRILL-DOWN REPORTS */}
          {tab === 'accounts' && (
            <>
              <section className="acct-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                  <h2 style={{ margin: 0 }}>Financial Statements &amp; IRD GST101A</h2>
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem' }}>
                    <strong>NZ GST Basis:</strong>
                    <button type="button" className={`acct-btn ${db.meta.gstBasis === 'payments' ? '' : 'secondary'}`} onClick={() => setGstBasis('payments')}>Payments (Cash)</button>
                    <button type="button" className={`acct-btn ${db.meta.gstBasis === 'invoice' ? '' : 'secondary'}`} onClick={() => setGstBasis('invoice')}>Invoice (Accrual)</button>
                  </div>
                </div>

                <div className="acct-workflow-grid">
                  <div className="acct-flow-box">
                    <strong>Profit &amp; Loss</strong>
                    <div>Total Income (ex GST): <strong>{fmtMoney(fin.totalIncomeCents)}</strong></div>
                    <div>Cost of Goods Sold: <strong>{fmtMoney(fin.totalCogsCents)}</strong></div>
                    <div>Gross Profit: <strong>{fmtMoney(fin.grossProfitCents)}</strong></div>
                    <div>Operating Expenses: <strong>{fmtMoney(fin.totalExpensesCents)}</strong></div>
                    <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem' }}>Net Profit: <strong>{fmtMoney(fin.netProfitCents)}</strong></div>
                  </div>

                  <div className="acct-flow-box">
                    <strong>Balance Sheet</strong>
                    <div>Total Assets: <strong>{fmtMoney(fin.totalAssetsCents)}</strong></div>
                    <div>Total Liabilities: <strong>{fmtMoney(fin.totalLiabilitiesCents)}</strong></div>
                    <div>Total Equity: <strong>{fmtMoney(fin.totalEquityCents)}</strong></div>
                    <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem', fontSize: '0.82rem', color: '#166534' }}>
                      Balance Check: {fmtMoney(fin.totalAssetsCents - fin.totalLiabilitiesCents - fin.totalEquityCents)}
                    </div>
                  </div>

                  <div className="acct-flow-box">
                    <strong>IRD GST101A ({db.meta.gstBasis.toUpperCase()} BASIS)</strong>
                    <div>Box 5 Total Sales (inc GST): <strong>{fmtMoney(fin.gstBox5TotalSalesCents)}</strong></div>
                    <div>Box 9 GST Collected: <strong>{fmtMoney(fin.gstBox9GstCollectedCents)}</strong></div>
                    <div>Box 11 Purchases (inc GST): <strong>{fmtMoney(fin.gstBox11PurchasesCents)}</strong></div>
                    <div>Box 13 GST Paid: <strong>{fmtMoney(fin.gstBox13GstPaidCents)}</strong></div>
                    <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem' }}>
                      Box 15 Net GST Payable: <strong>{fmtMoney(fin.gstBox15NetPayableCents)}</strong>
                    </div>
                  </div>
                </div>
              </section>

              <section className="acct-card">
                <h3>Manual General Journal</h3>
                <div className="acct-form-row">
                  <input className="acct-input" value={mjMemo} onChange={(e) => setMjMemo(e.target.value)} placeholder="Memo" />
                  <select className="acct-select" value={mjDrAcc} onChange={(e) => setMjDrAcc(e.target.value)}>
                    {db.accounts.map((a) => <option key={a.id} value={a.id}>Dr: {a.code} {a.name}</option>)}
                  </select>
                  <select className="acct-select" value={mjCrAcc} onChange={(e) => setMjCrAcc(e.target.value)}>
                    {db.accounts.map((a) => <option key={a.id} value={a.id}>Cr: {a.code} {a.name}</option>)}
                  </select>
                  <input className="acct-input" type="number" step="0.01" value={mjAmt} onChange={(e) => setMjAmt(e.target.value)} style={{ width: '95px' }} />
                  <button
                    type="button"
                    className="acct-btn"
                    onClick={() => {
                      const cents = Math.round((parseFloat(mjAmt) || 0) * 100)
                      if (cents <= 0) return
                      createManualJournal(mjMemo, [
                        { accountId: mjDrAcc, debitCents: cents, creditCents: 0, memo: mjMemo },
                        { accountId: mjCrAcc, debitCents: 0, creditCents: cents, memo: mjMemo },
                      ])
                    }}
                  >
                    Post Balanced Journal
                  </button>
                </div>

                <h3>Chart of Accounts (Click any row to Drill Down)</h3>
                <div className="acct-table-wrap">
                  <table className="acct-table">
                    <thead>
                      <tr><th>Code</th><th>Account Name</th><th>Type</th><th>Normal</th><th className="num">Live Balance</th></tr>
                    </thead>
                    <tbody>
                      {db.accounts.map((acc) => (
                        <tr key={acc.id} onClick={() => setDrillAccountId(acc.id)} style={{ cursor: 'pointer' }}>
                          <td><code>{acc.code}</code></td>
                          <td style={{ paddingLeft: acc.parentAccountId ? '1.75rem' : undefined }}>
                            <strong>{acc.parentAccountId ? `↳ ${acc.name}` : acc.name}</strong>
                          </td>
                          <td>{acc.type}</td>
                          <td>{acc.normalBalance}</td>
                          <td className="num"><strong>{fmtMoney(balances.get(acc.id) ?? 0)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* TAB 7: TOUCH MENU TREE DESIGNER */}
          {tab === 'touchmenu' && <TouchMenuDesigner db={db} />}
        </main>

        {/* Account Register Drill-Down Modal */}
        {drillAccount && (
          <div className="pos-modal-backdrop" onClick={() => setDrillAccountId(null)}>
            <div className="pos-modal" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Account Register: {drillAccount.code} {drillAccount.name}</h3>
              <div className="acct-table-wrap" style={{ maxHeight: '380px', overflowY: 'auto' }}>
                <table className="acct-table">
                  <thead>
                    <tr><th>Entry #</th><th>Date</th><th>Memo</th><th className="num">Dr</th><th className="num">Cr</th></tr>
                  </thead>
                  <tbody>
                    {db.journalEntries
                      .filter((je) => je.lines.some((l) => l.accountId === drillAccount.id))
                      .map((je) => {
                        const line = je.lines.find((l) => l.accountId === drillAccount.id)!
                        return (
                          <tr key={je.id}>
                            <td><strong>{je.entryNo}</strong></td>
                            <td>{je.postingDate}</td>
                            <td>{je.memo}</td>
                            <td className="num">{line.debitCents > 0 ? fmtMoney(line.debitCents) : '-'}</td>
                            <td className="num">{line.creditCents > 0 ? fmtMoney(line.creditCents) : '-'}</td>
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                <button type="button" className="acct-btn secondary" onClick={() => setDrillAccountId(null)}>Close</button>
              </div>
            </div>
          </div>
        )}
        {/* Bug Reports Modal (Auto-Logged for Agent Autofix) */}
        {showBugModal && (
          <div className="pos-modal-backdrop" onClick={() => setShowBugModal(false)}>
            <div className="pos-modal" style={{ maxWidth: '760px' }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3 style={{ margin: 0 }}>Auto-Logged Bug Reports (bug_reports)</h3>
                <button
                  type="button"
                  className="acct-btn secondary"
                  onClick={() => navigator.clipboard?.writeText(JSON.stringify(db.bugReports ?? [], null, 2))}
                >
                  Copy JSON for Agent
                </button>
              </div>
              <div className="acct-table-wrap" style={{ maxHeight: '380px', overflowY: 'auto' }}>
                <table className="acct-table">
                  <thead>
                    <tr><th>Time</th><th>Route</th><th>Source</th><th>Message</th><th>Status</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {(db.bugReports ?? []).length === 0 ? (
                      <tr><td colSpan={6} style={{ color: '#64748b' }}>No errors logged yet.</td></tr>
                    ) : (
                      (db.bugReports ?? []).map((b) => (
                        <tr key={b.id}>
                          <td>{b.timestamp.slice(11, 19)}</td>
                          <td><code>{b.route}</code></td>
                          <td>{b.source}</td>
                          <td>
                            <strong>{b.message}</strong>
                            {b.stack && <div style={{ fontSize: '0.7rem', color: '#64748b', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.stack}</div>}
                          </td>
                          <td><span className={`acct-badge ${b.status === 'resolved' ? 'paid' : 'open'}`}>{b.status}</span></td>
                          <td>
                            <button type="button" className="acct-btn secondary" onClick={() => resolveBugReport(b.id)}>
                              {b.status === 'open' ? 'Resolve' : 'Reopen'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                <button type="button" className="acct-btn secondary" onClick={() => setShowBugModal(false)}>Close</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DemoLoginGate>
    </PosErrorBoundary>
  )
}

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DemoLoginGate } from '../components/pos-suite/DemoLoginGate'
import {
  adjustStock,
  computeAccountBalances,
  computeFinancialStatements,
  createCustomerInvoice,
  createPurchaseOrder,
  matchBankTransaction,
  paySupplierBill,
  receiveCustomerPayment,
  receivePurchaseOrderAsBill,
  resetDemoDatabase,
  useSimDb,
} from '../lib/pos-suite/store'
import './PosTerminal.css'
import './AccountingSuite.css'

type TabId = 'home' | 'customers' | 'suppliers' | 'inventory' | 'banking' | 'accounts'

export function Component() {
  const db = useSimDb()
  const [tab, setTab] = useState<TabId>('home')
  const [itemFilter, setItemFilter] = useState('')
  const [stocktakeDraft, setStocktakeDraft] = useState<Record<string, string>>({})

  // Quick PO form state
  const [poSupplierId, setPoSupplierId] = useState(db.suppliers[0]?.id ?? '')
  const [poItemId, setPoItemId] = useState(db.items[0]?.id ?? '')
  const [poQty, setPoQty] = useState('10')
  const [poCost, setPoCost] = useState('3.00')

  // Quick Invoice form state
  const [invCustId, setInvCustId] = useState(db.customers[0]?.id ?? '')
  const [invItemId, setInvItemId] = useState(db.items[0]?.id ?? '')
  const [invQty, setInvQty] = useState('2')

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

  const lowStockCount = db.items.filter((i) => i.qoh <= i.reorderPoint).length

  return (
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
          <Link to="/">Public Website</Link>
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
          { id: 'inventory', label: '4. Inventory & Stocktake' },
          { id: 'banking', label: '5. Banking & Register' },
          { id: 'accounts', label: '6. Accounts, Journals & Reports' },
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
            <div className="acct-kpi-val">${(balances.get('acc-bank-main') ?? 0).toFixed(2)}</div>
          </div>
          <div className="acct-kpi">
            <div className="acct-kpi-label">Inventory Asset</div>
            <div className="acct-kpi-val">${(balances.get('acc-inv') ?? 0).toFixed(2)}</div>
          </div>
          <div className="acct-kpi">
            <div className="acct-kpi-label">Net Profit (YTD Sim)</div>
            <div className="acct-kpi-val">${fin.netProfit.toFixed(2)}</div>
          </div>
          <div className="acct-kpi">
            <div className="acct-kpi-label">Net GST Payable</div>
            <div className="acct-kpi-val">${fin.netGstOwing.toFixed(2)}</div>
          </div>
          <div className="acct-kpi">
            <div className="acct-kpi-label">Low Stock Alerts</div>
            <div className="acct-kpi-val">{lowStockCount}</div>
          </div>
        </section>

        {/* TAB 1: HOME WORKFLOW MAP */}
        {tab === 'home' && (
          <section className="acct-card">
            <h2>Reckon-Style Workflow Map</h2>
            <div className="acct-workflow-grid">
              <div className="acct-flow-box">
                <strong>Suppliers &amp; Purchasing</strong>
                <div className="acct-flow-steps">
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('suppliers')}>Purchase Orders ({db.purchaseOrders.length})</button>
                  <span>→</span>
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('suppliers')}>Receive / Enter Bills ({db.supplierBills.length})</button>
                  <span>→</span>
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('suppliers')}>Pay Bills</button>
                </div>
              </div>

              <div className="acct-flow-box">
                <strong>Customers &amp; POS</strong>
                <div className="acct-flow-steps">
                  <Link to="/pos" className="acct-flow-btn" style={{ textDecoration: 'none' }}>Open POS Till ({db.sales.length} sales)</Link>
                  <span>•</span>
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('customers')}>Tax Invoices ({db.invoices.length})</button>
                  <span>→</span>
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('customers')}>Receive Payments</button>
                </div>
              </div>

              <div className="acct-flow-box">
                <strong>Inventory &amp; Banking</strong>
                <div className="acct-flow-steps">
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('inventory')}>Item List ({db.items.length})</button>
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('inventory')}>Stocktake ({db.stockMovements.length} moves)</button>
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('banking')}>Bank Feed &amp; Z-Reads</button>
                </div>
              </div>

              <div className="acct-flow-box">
                <strong>Compliance &amp; Reports</strong>
                <div className="acct-flow-steps">
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('accounts')}>Chart of Accounts</button>
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('accounts')}>Journal Ledger ({db.journalEntries.length})</button>
                  <button type="button" className="acct-flow-btn" onClick={() => setTab('accounts')}>P&amp;L / Balance Sheet / NZ GST</button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* TAB 2: CUSTOMERS & SALES */}
        {tab === 'customers' && (
          <>
            <section className="acct-card">
              <h2>Create Tax Invoice (Updates Stock, AR, Sales, GST &amp; COGS)</h2>
              <div className="acct-form-row">
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem' }}>Customer</label>
                  <select className="acct-select" value={invCustId} onChange={(e) => setInvCustId(e.target.value)}>
                    {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem' }}>Item</label>
                  <select className="acct-select" value={invItemId} onChange={(e) => setInvItemId(e.target.value)}>
                    {db.items.slice(0, 40).map((i) => <option key={i.id} value={i.id}>{i.name} (${i.price2.toFixed(2)})</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem' }}>Qty</label>
                  <input className="acct-input" type="number" step="0.5" value={invQty} onChange={(e) => setInvQty(e.target.value)} style={{ width: '80px' }} />
                </div>
                <button
                  type="button"
                  className="acct-btn"
                  onClick={() => {
                    const item = db.items.find((i) => i.id === invItemId)
                    const q = parseFloat(invQty)
                    if (!item || !Number.isFinite(q) || q <= 0) return
                    createCustomerInvoice({
                      customerId: invCustId,
                      lines: [{ itemId: item.id, qty: q, unitPriceIncGst: item.price2 }],
                    })
                  }}
                >
                  Issue Invoice
                </button>
              </div>

              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>Invoice #</th>
                      <th>Customer</th>
                      <th>Date</th>
                      <th className="num">Total</th>
                      <th className="num">Balance Due</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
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
                          <td className="num">${inv.totalIncGst.toFixed(2)}</td>
                          <td className="num">${inv.balanceDue.toFixed(2)}</td>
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
              <h3>Recent POS Receipts</h3>
              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>Receipt #</th>
                      <th>Till</th>
                      <th>Items</th>
                      <th className="num">GST</th>
                      <th className="num">Total</th>
                      <th>Journal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.sales.length === 0 ? (
                      <tr><td colSpan={6} style={{ color: '#64748b' }}>No POS sales yet — ring up a sale on the POS Till tab!</td></tr>
                    ) : (
                      db.sales.map((s) => (
                        <tr key={s.id}>
                          <td><strong>{s.receiptNo}</strong></td>
                          <td>{s.tillId}</td>
                          <td>{s.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</td>
                          <td className="num">${s.gstTotal.toFixed(2)}</td>
                          <td className="num">${s.totalIncGst.toFixed(2)}</td>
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
              <h2>Create Purchase Order</h2>
              <div className="acct-form-row">
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem' }}>Supplier</label>
                  <select className="acct-select" value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)}>
                    {db.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem' }}>Item</label>
                  <select className="acct-select" value={poItemId} onChange={(e) => setPoItemId(e.target.value)}>
                    {db.items.slice(0, 40).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem' }}>Qty</label>
                  <input className="acct-input" type="number" value={poQty} onChange={(e) => setPoQty(e.target.value)} style={{ width: '80px' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem' }}>Unit Cost (ex GST)</label>
                  <input className="acct-input" type="number" step="0.01" value={poCost} onChange={(e) => setPoCost(e.target.value)} style={{ width: '100px' }} />
                </div>
                <button
                  type="button"
                  className="acct-btn"
                  onClick={() => {
                    const q = parseFloat(poQty)
                    const c = parseFloat(poCost)
                    if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(c)) return
                    createPurchaseOrder({ supplierId: poSupplierId, lines: [{ itemId: poItemId, qtyOrdered: q, unitCostExGst: c }] })
                  }}
                >
                  Create PO
                </button>
              </div>

              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>PO #</th>
                      <th>Supplier</th>
                      <th>Lines</th>
                      <th className="num">Total ex GST</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.purchaseOrders.map((po) => (
                      <tr key={po.id}>
                        <td><strong>{po.poNumber}</strong></td>
                        <td>{db.suppliers.find((s) => s.id === po.supplierId)?.name}</td>
                        <td>{po.lines.map((l) => `${l.qtyOrdered}× ${l.itemName}`).join(', ')}</td>
                        <td className="num">${po.totalExGst.toFixed(2)}</td>
                        <td><span className={`acct-badge ${po.status === 'closed' ? 'paid' : 'open'}`}>{po.status}</span></td>
                        <td>
                          {po.status !== 'closed' && (
                            <button
                              type="button"
                              className="acct-btn green"
                              onClick={() => receivePurchaseOrderAsBill(po.id, `SINV-${po.poNumber}`)}
                            >
                              Receive Stock &amp; Bill
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="acct-card">
              <h3>Supplier Bills (Accounts Payable)</h3>
              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>Supplier Inv #</th>
                      <th>Supplier</th>
                      <th>PO</th>
                      <th className="num">Total inc GST</th>
                      <th className="num">Balance Due</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.supplierBills.length === 0 ? (
                      <tr><td colSpan={7} style={{ color: '#64748b' }}>No supplier bills yet. Receive a PO above to generate one.</td></tr>
                    ) : (
                      db.supplierBills.map((b) => (
                        <tr key={b.id}>
                          <td><strong>{b.supplierInvoiceNo}</strong></td>
                          <td>{db.suppliers.find((s) => s.id === b.supplierId)?.name}</td>
                          <td>{b.poId ?? '-'}</td>
                          <td className="num">${b.totalIncGst.toFixed(2)}</td>
                          <td className="num">${b.balanceDue.toFixed(2)}</td>
                          <td><span className={`acct-badge ${b.status}`}>{b.status}</span></td>
                          <td>
                            {b.status === 'open' && (
                              <button type="button" className="acct-btn" onClick={() => paySupplierBill(b.id)}>
                                Pay Bill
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
          </>
        )}

        {/* TAB 4: INVENTORY & STOCKTAKE */}
        {tab === 'inventory' && (
          <>
            <section className="acct-card">
              <h2>Inventory &amp; Stocktake (Showing top 60 of {db.items.length} demo items)</h2>
              <div className="acct-form-row">
                <input
                  className="acct-input"
                  placeholder="Filter by name, SKU, or barcode..."
                  value={itemFilter}
                  onChange={(e) => setItemFilter(e.target.value)}
                  style={{ minWidth: '280px' }}
                />
              </div>
              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Item</th>
                      <th>Barcode</th>
                      <th className="num">Avg Cost</th>
                      <th className="num">Retail (inc GST)</th>
                      <th className="num">QOH</th>
                      <th>Stocktake Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((it) => (
                      <tr key={it.id}>
                        <td>{it.sku}</td>
                        <td><strong>{it.name}</strong><br /><small style={{ color: '#64748b' }}>{it.category}</small></td>
                        <td><code>{it.barcode}</code></td>
                        <td className="num">${it.avgCost.toFixed(2)}</td>
                        <td className="num">${it.priceIncGst.toFixed(2)}</td>
                        <td className="num" style={{ color: it.qoh <= it.reorderPoint ? '#dc2626' : '#0f172a', fontWeight: 700 }}>
                          {it.qoh}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem' }}>
                            <input
                              type="number"
                              step="0.5"
                              className="acct-input"
                              style={{ width: '74px' }}
                              placeholder={String(it.qoh)}
                              value={stocktakeDraft[it.id] ?? ''}
                              onChange={(e) => setStocktakeDraft({ ...stocktakeDraft, [it.id]: e.target.value })}
                            />
                            <button
                              type="button"
                              className="acct-btn secondary"
                              onClick={() => {
                                const val = parseFloat(stocktakeDraft[it.id] ?? '')
                                if (Number.isFinite(val)) {
                                  adjustStock(it.id, val, 'stocktake')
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

            <section className="acct-card">
              <h3>Recent Stock Movements (Audit Trail)</h3>
              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Item</th>
                      <th>Reason</th>
                      <th className="num">Delta Qty</th>
                      <th className="num">Cost Impact</th>
                      <th>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.stockMovements.length === 0 ? (
                      <tr><td colSpan={6} style={{ color: '#64748b' }}>No stock movements recorded yet in this session.</td></tr>
                    ) : (
                      db.stockMovements.slice(0, 25).map((m) => (
                        <tr key={m.id}>
                          <td>{m.createdAt.slice(11, 19)}</td>
                          <td>{m.itemName}</td>
                          <td>{m.reason}</td>
                          <td className="num" style={{ color: m.deltaQty < 0 ? '#dc2626' : '#16a34a', fontWeight: 700 }}>
                            {m.deltaQty > 0 ? `+${m.deltaQty}` : m.deltaQty}
                          </td>
                          <td className="num">${m.totalCost.toFixed(2)}</td>
                          <td>{m.sourceType} ({m.sourceId})</td>
                        </tr>
                      ))
                    )}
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
              <h2>Bank Feed &amp; Reconciliation (Demo)</h2>
              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Payee</th>
                      <th>Memo</th>
                      <th className="num">Amount</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.bankTransactions.map((bt) => (
                      <tr key={bt.id}>
                        <td>{bt.date}</td>
                        <td><strong>{bt.payee}</strong></td>
                        <td>{bt.memo}</td>
                        <td className="num" style={{ color: bt.amount >= 0 ? '#16a34a' : '#dc2626', fontWeight: 700 }}>
                          {bt.amount >= 0 ? `+$${bt.amount.toFixed(2)}` : `-$${Math.abs(bt.amount).toFixed(2)}`}
                        </td>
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
              <h3>Till Shifts (Z-Read History)</h3>
              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>Till</th>
                      <th>Status</th>
                      <th className="num">Float</th>
                      <th className="num">Cash Sales</th>
                      <th className="num">EFTPOS Sales</th>
                      <th className="num">Expected Cash</th>
                      <th className="num">Variance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.shifts.map((sh) => (
                      <tr key={sh.id}>
                        <td><strong>{sh.tillId}</strong></td>
                        <td><span className={`acct-badge ${sh.status === 'open' ? 'open' : 'paid'}`}>{sh.status}</span></td>
                        <td className="num">${sh.openingFloat.toFixed(2)}</td>
                        <td className="num">${sh.cashSales.toFixed(2)}</td>
                        <td className="num">${sh.eftposSales.toFixed(2)}</td>
                        <td className="num">${sh.expectedCash.toFixed(2)}</td>
                        <td className="num">{sh.variance != null ? `$${sh.variance.toFixed(2)}` : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* TAB 6: ACCOUNTS, JOURNALS & REPORTS */}
        {tab === 'accounts' && (
          <>
            <section className="acct-card">
              <h2>Financial Statements &amp; NZ GST Summary (Live from Double-Entry Ledger)</h2>
              <div className="acct-workflow-grid">
                <div className="acct-flow-box">
                  <strong>Profit &amp; Loss</strong>
                  <div>Total Income (ex GST): <strong>${fin.totalIncome.toFixed(2)}</strong></div>
                  <div>Cost of Goods Sold: <strong>${fin.totalCogs.toFixed(2)}</strong></div>
                  <div>Gross Profit: <strong>${fin.grossProfit.toFixed(2)}</strong></div>
                  <div>Operating Expenses: <strong>${fin.totalExpenses.toFixed(2)}</strong></div>
                  <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem' }}>
                    Net Profit: <strong>${fin.netProfit.toFixed(2)}</strong>
                  </div>
                </div>

                <div className="acct-flow-box">
                  <strong>Balance Sheet</strong>
                  <div>Total Assets: <strong>${fin.totalAssets.toFixed(2)}</strong></div>
                  <div>Total Liabilities: <strong>${fin.totalLiabilities.toFixed(2)}</strong></div>
                  <div>Total Equity: <strong>${fin.totalEquity.toFixed(2)}</strong></div>
                  <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem', fontSize: '0.82rem', color: '#166534' }}>
                    Check (Assets − Liabilities − Equity): ${(fin.totalAssets - fin.totalLiabilities - fin.totalEquity).toFixed(2)}
                  </div>
                </div>

                <div className="acct-flow-box">
                  <strong>NZ GST Return Summary</strong>
                  <div>GST Collected (Sales): <strong>${fin.gstCollected.toFixed(2)}</strong></div>
                  <div>GST Paid (Purchases): <strong>${fin.gstPaid.toFixed(2)}</strong></div>
                  <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '0.35rem' }}>
                    Net GST Payable: <strong>${fin.netGstOwing.toFixed(2)}</strong>
                  </div>
                </div>
              </div>
            </section>

            <section className="acct-card">
              <h3>Chart of Accounts</h3>
              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Account Name</th>
                      <th>Type</th>
                      <th>Normal</th>
                      <th className="num">Live Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.accounts.map((acc) => (
                      <tr key={acc.id}>
                        <td><code>{acc.code}</code></td>
                        <td><strong>{acc.name}</strong></td>
                        <td>{acc.type}</td>
                        <td>{acc.normalBalance}</td>
                        <td className="num">${(balances.get(acc.id) ?? 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="acct-card">
              <h3>Double-Entry Journal Ledger (Immutable Audit Trail)</h3>
              <div className="acct-table-wrap">
                <table className="acct-table">
                  <thead>
                    <tr>
                      <th>Entry #</th>
                      <th>Date</th>
                      <th>Source</th>
                      <th>Memo</th>
                      <th>Lines (Account • Dr / Cr)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.journalEntries.map((je) => (
                      <tr key={je.id}>
                        <td><strong>{je.entryNo}</strong></td>
                        <td>{je.postingDate}</td>
                        <td>{je.sourceType}</td>
                        <td>{je.memo}</td>
                        <td>
                          {je.lines.map((l, idx) => {
                            const acc = db.accounts.find((a) => a.id === l.accountId)
                            return (
                              <div key={idx} style={{ fontSize: '0.78rem' }}>
                                {acc?.code} {acc?.name}:{' '}
                                {l.debit > 0 ? <strong style={{ color: '#1d4ed8' }}>Dr ${l.debit.toFixed(2)}</strong> : null}
                                {l.credit > 0 ? <strong style={{ color: '#15803d' }}>Cr ${l.credit.toFixed(2)}</strong> : null}
                              </div>
                            )
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
    </DemoLoginGate>
  )
}

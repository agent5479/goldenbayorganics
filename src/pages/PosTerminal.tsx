import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DemoLoginGate } from '../components/pos-suite/DemoLoginGate'
import {
  closeAndReopenShift,
  completePosSale,
  resetDemoDatabase,
  useSimDb,
} from '../lib/pos-suite/store'
import type { Item, PosSale } from '../lib/pos-suite/types'
import './PosTerminal.css'

interface CartLine {
  itemId: string
  name: string
  qty: number
  unitPriceIncGst: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function Component() {
  const db = useSimDb()
  const [search, setSearch] = useState('')
  const [priceTier, setPriceTier] = useState<1 | 2>(1)
  const [cart, setCart] = useState<CartLine[]>([])
  const [activePageId, setActivePageId] = useState(db.menuLayout.pages[0]?.id ?? 'page-produce')
  const [weightPrompt, setWeightPrompt] = useState<{ item: Item; qtyText: string } | null>(null)
  const [lastReceipt, setLastReceipt] = useState<PosSale | null>(null)
  const [showShiftModal, setShowShiftModal] = useState(false)
  const [countedCash, setCountedCash] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState(db.customers[0]?.id ?? '')

  const openShift = db.shifts.find((s) => s.status === 'open')

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return []
    return db.items
      .filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.barcode.toLowerCase().includes(q) ||
          it.sku.toLowerCase().includes(q),
      )
      .slice(0, 12)
  }, [db.items, search])

  const pageButtons = useMemo(
    () => db.menuLayout.buttons.filter((b) => b.pageId === activePageId),
    [db.menuLayout.buttons, activePageId],
  )

  const addItemToCart = (item: Item, qty = 1) => {
    const unitPrice = priceTier === 2 ? item.price2 : item.priceIncGst
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.itemId === item.id)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = { ...copy[idx], qty: round2(copy[idx].qty + qty) }
        return copy
      }
      return [...prev, { itemId: item.id, name: item.name, qty, unitPriceIncGst: unitPrice }]
    })
  }

  const handleItemTrigger = (item: Item) => {
    if (item.isWeighted || item.itemPrompt) {
      setWeightPrompt({ item, qtyText: '1.00' })
    } else {
      addItemToCart(item, 1)
    }
    setSearch('')
  }

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      const exactBarcode = db.items.find((i) => i.barcode === search.trim() || i.sku === search.trim())
      if (exactBarcode) {
        handleItemTrigger(exactBarcode)
        return
      }
      if (searchResults.length > 0) {
        handleItemTrigger(searchResults[0])
      }
    }
  }

  const totalIncGst = round2(cart.reduce((s, c) => s + c.qty * c.unitPriceIncGst, 0))
  const gstIncluded = round2(totalIncGst - totalIncGst / 1.15)

  const checkout = (method: 'cash' | 'eftpos' | 'account') => {
    if (cart.length === 0) return
    const sale = completePosSale({
      cart,
      payments: {
        cash: method === 'cash' ? totalIncGst : 0,
        eftpos: method === 'eftpos' ? totalIncGst : 0,
        account: method === 'account' ? totalIncGst : 0,
      },
      customerId: method === 'account' ? selectedCustomerId : undefined,
    })
    setCart([])
    setLastReceipt(sale)
  }

  return (
    <DemoLoginGate portalName="Golden Bay Organics — POS Till" defaultUsername="cashier">
      <div className="pos-shell">
      <header className="sim-topbar">
        <div className="sim-topbar-brand">
          <span>Golden Bay Organics — POS Till</span>
          <span className="sim-badge">SIMULATED FIREBASE • DEMO DATA</span>
        </div>
        <nav className="sim-nav">
          <Link to="/pos" className="active">POS Till</Link>
          <Link to="/accounting">Accounting Suite</Link>
          <Link to="/">Public Website</Link>
          <button type="button" onClick={() => setShowShiftModal(true)}>
            Shift Z-Read (${openShift ? openShift.expectedCash.toFixed(2) : '0.00'})
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              resetDemoDatabase()
              setCart([])
              setLastReceipt(null)
            }}
          >
            Reset Demo
          </button>
        </nav>
      </header>

      <main className="pos-grid">
        {/* LEFT: Cart & Tender */}
        <section className="pos-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{openShift?.tillId ?? 'Till 1'}</strong>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button
                type="button"
                className="pos-btn pos-btn-secondary"
                style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem' }}
                onClick={() => setPriceTier(priceTier === 1 ? 2 : 1)}
              >
                Tier: {priceTier === 1 ? 'Retail' : 'Price 2 (-10%)'}
              </button>
              <button
                type="button"
                className="pos-btn pos-btn-secondary"
                style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem' }}
                onClick={() => setCart([])}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="pos-search-box">
            <input
              className="pos-search-input"
              placeholder="Scan barcode or search item name (Enter to add)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              autoFocus
            />
            {searchResults.length > 0 && (
              <div className="pos-search-dropdown">
                {searchResults.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    className="pos-search-row"
                    onClick={() => handleItemTrigger(it)}
                  >
                    <span>
                      <strong>{it.name}</strong>{' '}
                      <small style={{ color: '#64748b' }}>({it.sku} • QOH {it.qoh})</small>
                    </span>
                    <strong>${(priceTier === 2 ? it.price2 : it.priceIncGst).toFixed(2)}</strong>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pos-cart-list">
            {cart.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#64748b', padding: '2.5rem 1rem', fontSize: '0.9rem' }}>
                Tap a Touch Menu button or scan a barcode to start a sale.
              </div>
            ) : (
              cart.map((line) => (
                <div key={line.itemId} className="pos-cart-item">
                  <div>
                    <div style={{ fontWeight: 600 }}>{line.name}</div>
                    <small style={{ color: '#64748b' }}>${line.unitPriceIncGst.toFixed(2)} ea</small>
                  </div>
                  <input
                    type="number"
                    step="0.05"
                    min="0.01"
                    className="pos-qty-input"
                    value={line.qty}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value)
                      if (!Number.isFinite(val) || val <= 0) return
                      setCart((prev) =>
                        prev.map((c) => (c.itemId === line.itemId ? { ...c, qty: val } : c)),
                      )
                    }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <strong>${(line.qty * line.unitPriceIncGst).toFixed(2)}</strong>
                    <button
                      type="button"
                      onClick={() => setCart((prev) => prev.filter((c) => c.itemId !== line.itemId))}
                      style={{ border: 'none', background: 'none', color: '#dc2626', cursor: 'pointer', fontWeight: 700 }}
                      title="Remove line"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pos-totals">
            <div className="pos-total-row">
              <span style={{ color: '#64748b' }}>GST Included (15%)</span>
              <span>${gstIncluded.toFixed(2)}</span>
            </div>
            <div className="pos-total-row pos-total-grand">
              <span>TOTAL</span>
              <span>${totalIncGst.toFixed(2)}</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem' }}>
            <label htmlFor="pos-cust">Account Customer:</label>
            <select
              id="pos-cust"
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              style={{ flex: 1, padding: '0.3rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            >
              {db.customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="pos-tender-grid">
            <button
              type="button"
              className="pos-btn pos-btn-cash"
              disabled={cart.length === 0}
              onClick={() => checkout('cash')}
            >
              CASH
            </button>
            <button
              type="button"
              className="pos-btn pos-btn-eftpos"
              disabled={cart.length === 0}
              onClick={() => checkout('eftpos')}
            >
              EFTPOS
            </button>
            <button
              type="button"
              className="pos-btn pos-btn-account"
              disabled={cart.length === 0}
              onClick={() => checkout('account')}
            >
              ON ACCOUNT
            </button>
          </div>
        </section>

        {/* RIGHT: Imported Reckon Touch Menu */}
        <section className="pos-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <strong>Touch Menu:</strong>{' '}
              <span style={{ color: '#475569', fontSize: '0.88rem' }}>{db.menuLayout.name}</span>
            </div>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Sales today: <strong>{db.sales.length}</strong> • Ledger entries: <strong>{db.journalEntries.length}</strong>
            </span>
          </div>

          <div className="pos-page-tabs">
            {db.menuLayout.pages.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`pos-page-tab ${activePageId === p.id ? 'active' : ''}`}
                style={{ backgroundColor: p.color }}
                onClick={() => setActivePageId(p.id)}
              >
                {p.title}
              </button>
            ))}
          </div>

          <div className="pos-touch-grid">
            {pageButtons.map((btn) => {
              const item = db.items.find((i) => i.id === btn.targetItemId)
              if (!item) return null
              const displayPrice = priceTier === 2 ? item.price2 : item.priceIncGst
              return (
                <button
                  key={btn.id}
                  type="button"
                  className="pos-touch-btn"
                  style={{ backgroundColor: btn.bgColor, color: btn.textColor }}
                  onClick={() => handleItemTrigger(item)}
                >
                  <span className="pos-touch-label">{btn.label}</span>
                  <div className="pos-touch-meta">
                    <span>${displayPrice.toFixed(2)}{item.isWeighted ? '/kg' : ''}</span>
                    <span style={{ opacity: 0.75 }}>QOH: {item.qoh}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      </main>

      {/* Weight / Item Prompt Modal */}
      {weightPrompt && (
        <div className="pos-modal-backdrop" onClick={() => setWeightPrompt(null)}>
          <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{weightPrompt.item.name}</h3>
            <p style={{ color: '#475569', fontSize: '0.9rem' }}>
              {weightPrompt.item.itemPrompt ?? 'Enter quantity / weight (kg)'} — $
              {(priceTier === 2 ? weightPrompt.item.price2 : weightPrompt.item.priceIncGst).toFixed(2)}/kg
            </p>
            <input
              type="number"
              step="0.01"
              min="0.01"
              className="pos-search-input"
              value={weightPrompt.qtyText}
              onChange={(e) => setWeightPrompt({ ...weightPrompt, qtyText: e.target.value })}
              autoFocus
            />
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
              {['0.25', '0.50', '1.00', '1.50', '2.00'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="pos-btn pos-btn-secondary"
                  style={{ padding: '0.45rem 0.75rem', fontSize: '0.82rem' }}
                  onClick={() => setWeightPrompt({ ...weightPrompt, qtyText: preset })}
                >
                  {preset} kg
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
              <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setWeightPrompt(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="pos-btn pos-btn-cash"
                onClick={() => {
                  const q = parseFloat(weightPrompt.qtyText)
                  if (Number.isFinite(q) && q > 0) {
                    addItemToCart(weightPrompt.item, round2(q))
                    setWeightPrompt(null)
                  }
                }}
              >
                Add to Sale
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {lastReceipt && (
        <div className="pos-modal-backdrop" onClick={() => setLastReceipt(null)}>
          <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Sale Completed — {lastReceipt.receiptNo}</h3>
            <p style={{ fontSize: '0.82rem', color: '#475569' }}>
              Stock decremented &amp; double-entry journal posted ({lastReceipt.journalEntryId}).
            </p>
            <div style={{ borderTop: '1px dashed #94a3b8', borderBottom: '1px dashed #94a3b8', padding: '0.6rem 0', fontSize: '0.85rem' }}>
              {lastReceipt.lines.map((l) => (
                <div key={l.itemId} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <span>{l.qty} × {l.name}</span>
                  <span>${l.lineTotalIncGst.toFixed(2)}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, marginTop: '0.6rem' }}>
              <span>Total Paid (inc GST ${lastReceipt.gstTotal.toFixed(2)})</span>
              <span>${lastReceipt.totalIncGst.toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
              <Link to="/accounting" className="pos-btn pos-btn-eftpos" style={{ textDecoration: 'none', padding: '0.6rem 0.9rem' }}>
                View in Accounting →
              </Link>
              <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setLastReceipt(null)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shift Z-Read Modal */}
      {showShiftModal && openShift && (
        <div className="pos-modal-backdrop" onClick={() => setShowShiftModal(false)}>
          <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Shift Z-Read — {openShift.tillId}</h3>
            <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.9rem', marginBottom: '0.85rem' }}>
              <div>Opening Float: <strong>${openShift.openingFloat.toFixed(2)}</strong></div>
              <div>Cash Sales: <strong>${openShift.cashSales.toFixed(2)}</strong></div>
              <div>EFTPOS Sales: <strong>${openShift.eftposSales.toFixed(2)}</strong></div>
              <div>On-Account Sales: <strong>${openShift.accountSales.toFixed(2)}</strong></div>
              <div>Expected Cash in Drawer: <strong>${openShift.expectedCash.toFixed(2)}</strong></div>
            </div>
            <input
              type="number"
              className="pos-search-input"
              placeholder="Enter counted cash to close & start new shift..."
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
              <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setShowShiftModal(false)}>
                Close
              </button>
              <button
                type="button"
                className="pos-btn pos-btn-cash"
                onClick={() => {
                  const val = parseFloat(countedCash)
                  if (Number.isFinite(val)) {
                    closeAndReopenShift(val)
                    setCountedCash('')
                    setShowShiftModal(false)
                  }
                }}
              >
                Close Shift &amp; Z-Read
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </DemoLoginGate>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CameraScannerModal } from '../components/pos-suite/CameraScannerModal'
import { DemoLoginGate } from '../components/pos-suite/DemoLoginGate'
import {
  closeAndReopenShift,
  completePosSale,
  fmtMoney,
  fmtQty,
  refundPosSale,
  resetDemoDatabase,
  swedishRound10Cents,
  updateTouchMenuButton,
  useSimDb,
} from '../lib/pos-suite/store'
import type { Item, PosMenuButton, PosSale } from '../lib/pos-suite/types'
import './PosTerminal.css'

interface CartLine {
  itemId: string
  name: string
  qtyMilli: number
  unitPriceIncGstCents: number
  discountPct: number
  tareGrams?: number
}

interface ParkedCart {
  id: string
  label: string
  lines: CartLine[]
}

export function Component() {
  const db = useSimDb()
  const searchRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [priceTier, setPriceTier] = useState<1 | 2>(1)
  const [cart, setCart] = useState<CartLine[]>([])
  const [parked, setParked] = useState<ParkedCart[]>([])
  const [activePageId, setActivePageId] = useState(db.menuLayout.pages[0]?.id ?? 'page-produce')
  const [showNumpad, setShowNumpad] = useState(false)
  const [editMenuMode, setEditMenuMode] = useState(false)
  const [editingBtn, setEditingBtn] = useState<PosMenuButton | null>(null)
  const [editItemId, setEditItemId] = useState('')

  const [weightPrompt, setWeightPrompt] = useState<{ item: Item; grossKg: string; tareGrams: string } | null>(null)
  const [splitModal, setSplitModal] = useState(false)
  const [splitCash, setSplitCash] = useState('')
  const [splitEftpos, setSplitEftpos] = useState('')
  const [splitVoucher, setSplitVoucher] = useState('')
  const [splitAccount, setSplitAccount] = useState('')
  const [applySurcharge, setApplySurcharge] = useState(false)

  const [refundModal, setRefundModal] = useState(false)
  const [refundPin, setRefundPin] = useState('')
  const [refundSaleId, setRefundSaleId] = useState('')
  const [refundReason, setRefundReason] = useState<'restock' | 'wastage'>('restock')

  const [lastReceipt, setLastReceipt] = useState<PosSale | null>(null)
  const [showShiftModal, setShowShiftModal] = useState(false)
  const [showCameraModal, setShowCameraModal] = useState(false)
  const [scanNotice, setScanNotice] = useState<string | null>(null)
  const [countedCash, setCountedCash] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState(db.customers[0]?.id ?? '')

  const openShift = db.shifts.find((s) => s.status === 'open')

  const cartTotalCents = useMemo(() => {
    return cart.reduce((s, c) => {
      const gross = Math.round((c.qtyMilli / 10000) * c.unitPriceIncGstCents)
      const disc = c.discountPct ? Math.round((gross * c.discountPct) / 100) : 0
      return s + (gross - disc)
    }, 0)
  }, [cart])

  const cashRoundedCents = cartTotalCents > 0 ? swedishRound10Cents(cartTotalCents) : 0
  const roundingDeltaCents = cashRoundedCents - cartTotalCents
  const gstIncludedCents = cartTotalCents - Math.round((cartTotalCents * 100) / 115)

  // Keyboard F-key shortcuts (F1 search, F4 park, F8 Cash, F9 EFTPOS)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'F4' && cart.length > 0) {
        e.preventDefault()
        setParked((p) => [...p, { id: `park-${Date.now()}`, label: `Cart #${p.length + 1} (${fmtMoney(cartTotalCents)})`, lines: cart }])
        setCart([])
      } else if (e.key === 'F8' && cart.length > 0) {
        e.preventDefault()
        quickCheckout('cash')
      } else if (e.key === 'F9' && cart.length > 0) {
        e.preventDefault()
        quickCheckout('eftpos')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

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

  const rootPages = useMemo(
    () => db.menuLayout.pages.filter((p) => !p.parentPageId),
    [db.menuLayout.pages],
  )

  const resolvedPageId = db.menuLayout.pages.some((p) => p.id === activePageId)
    ? activePageId
    : (rootPages[0]?.id ?? db.menuLayout.pages[0]?.id ?? '')

  const pageButtons = useMemo(
    () => db.menuLayout.buttons.filter((b) => b.pageId === resolvedPageId),
    [db.menuLayout.buttons, resolvedPageId],
  )

  const activePage = db.menuLayout.pages.find((p) => p.id === resolvedPageId)
  const parentPage = activePage?.parentPageId
    ? db.menuLayout.pages.find((p) => p.id === activePage.parentPageId)
    : null

  const addItemToCart = (item: Item, qtyMilli = 10000, tareGrams?: number) => {
    const unitPriceCents = priceTier === 2 ? item.price2Cents : item.priceIncGstCents
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.itemId === item.id && !tareGrams)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = { ...copy[idx], qtyMilli: copy[idx].qtyMilli + qtyMilli }
        return copy
      }
      return [...prev, { itemId: item.id, name: item.name, qtyMilli, unitPriceIncGstCents: unitPriceCents, discountPct: 0, tareGrams }]
    })
  }

  const handleItemTrigger = useCallback((item: Item) => {
    if (item.isWeighted || item.itemPrompt) {
      setWeightPrompt({ item, grossKg: '1.00', tareGrams: '0' })
    } else {
      addItemToCart(item, 10000)
    }
    setSearch('')
  }, [priceTier])

  const handleBarcodeScan = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim()
      if (!code) return
      const match = db.items.find((i) => i.barcode === code || i.sku.toLowerCase() === code.toLowerCase())
      if (match) {
        handleItemTrigger(match)
        setScanNotice(`Scanned: ${match.name}`)
      } else {
        setScanNotice(`Unknown barcode: ${code}`)
      }
      setTimeout(() => setScanNotice(null), 2500)
    },
    [db.items, handleItemTrigger],
  )

  // Global USB / Bluetooth HID barcode scanner listener (works even when search input isn't focused)
  useEffect(() => {
    let buffer = ''
    let lastKeyTime = 0
    const onHidKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.ctrlKey || e.altKey || e.metaKey) return

      const now = Date.now()
      if (now - lastKeyTime > 80) buffer = ''
      lastKeyTime = now

      if (e.key === 'Enter' && buffer.length >= 4) {
        e.preventDefault()
        const code = buffer
        buffer = ''
        handleBarcodeScan(code)
      } else if (e.key.length === 1) {
        buffer += e.key
      }
    }
    window.addEventListener('keydown', onHidKey)
    return () => window.removeEventListener('keydown', onHidKey)
  }, [handleBarcodeScan])

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      const exact = db.items.find((i) => i.barcode === search.trim() || i.sku === search.trim())
      if (exact) {
        handleItemTrigger(exact)
        return
      }
      if (searchResults.length > 0) handleItemTrigger(searchResults[0])
    }
  }

  const quickCheckout = (method: 'cash' | 'eftpos') => {
    if (cart.length === 0) return
    const sale = completePosSale({
      cart,
      payments: {
        cashTenderedCents: method === 'cash' ? cashRoundedCents : 0,
        eftposCents: method === 'eftpos' ? cartTotalCents : 0,
        voucherCents: 0,
        accountCents: 0,
      },
    })
    setCart([])
    setLastReceipt(sale)
  }

  const openSplitModal = () => {
    setSplitCash('0')
    setSplitEftpos((cartTotalCents / 100).toFixed(2))
    setSplitVoucher('0')
    setSplitAccount('0')
    setApplySurcharge(false)
    setSplitModal(true)
  }

  const submitSplitTender = () => {
    const surchargeCents = applySurcharge ? Math.round(cartTotalCents * 0.015) : 0
    const eftposCents = Math.round((parseFloat(splitEftpos) || 0) * 100)
    const voucherCents = Math.round((parseFloat(splitVoucher) || 0) * 100)
    const accountCents = Math.round((parseFloat(splitAccount) || 0) * 100)
    const cashTenderedCents = Math.round((parseFloat(splitCash) || 0) * 100)

    const sale = completePosSale({
      cart,
      payments: { cashTenderedCents, eftposCents, voucherCents, accountCents },
      surchargeCents,
      customerId: accountCents > 0 ? selectedCustomerId : undefined,
    })
    setCart([])
    setSplitModal(false)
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
            <Link to="/">Website</Link>
            <button type="button" onClick={() => setShowShiftModal(true)}>
              Z-Read ({fmtMoney(openShift?.expectedCashCents ?? 0)})
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                resetDemoDatabase()
                setCart([])
                setParked([])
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <strong>{openShift?.tillId ?? 'Till 1'}</strong>
              <div style={{ display: 'flex', gap: '0.3rem' }}>
                <button
                  type="button"
                  className="pos-btn pos-btn-secondary"
                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.76rem' }}
                  onClick={() => setPriceTier(priceTier === 1 ? 2 : 1)}
                >
                  {priceTier === 1 ? 'Tier: Retail' : 'Tier: Price 2 (-10%)'}
                </button>
                <button
                  type="button"
                  className="pos-btn pos-btn-secondary"
                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.76rem' }}
                  disabled={cart.length === 0}
                  onClick={() => {
                    setParked((p) => [...p, { id: `park-${Date.now()}`, label: `Cart #${p.length + 1} (${fmtMoney(cartTotalCents)})`, lines: cart }])
                    setCart([])
                  }}
                >
                  Park (F4)
                </button>
                <button
                  type="button"
                  className="pos-btn pos-btn-secondary"
                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.76rem' }}
                  onClick={() => setCart([])}
                >
                  Clear
                </button>
              </div>
            </div>

            {parked.length > 0 && (
              <div className="pos-park-strip">
                {parked.map((pk) => (
                  <button
                    key={pk.id}
                    type="button"
                    className="pos-park-pill"
                    onClick={() => {
                      if (cart.length > 0) {
                        setParked((p) => [...p.filter((x) => x.id !== pk.id), { id: `park-${Date.now()}`, label: `Cart (${fmtMoney(cartTotalCents)})`, lines: cart }])
                      } else {
                        setParked((p) => p.filter((x) => x.id !== pk.id))
                      }
                      setCart(pk.lines)
                    }}
                  >
                    Resume {pk.label}
                  </button>
                ))}
              </div>
            )}

            <div className="pos-search-box" style={{ display: 'flex', gap: '0.4rem' }}>
              <input
                ref={searchRef}
                className="pos-search-input"
                placeholder="Scan USB/Bluetooth barcode or search item (F1)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                autoFocus
              />
              <button
                type="button"
                className="pos-btn pos-btn-secondary"
                style={{ padding: '0 0.75rem', whiteSpace: 'nowrap' }}
                title="Scan barcode with device camera"
                onClick={() => setShowCameraModal(true)}
              >
                📷 Cam
              </button>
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
                        <small style={{ color: '#64748b' }}>({it.sku} • QOH {fmtQty(it.qohMilli)})</small>
                      </span>
                      <strong>{fmtMoney(priceTier === 2 ? it.price2Cents : it.priceIncGstCents)}</strong>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {scanNotice && (
              <div style={{ background: '#dcfce7', color: '#166534', padding: '0.35rem 0.65rem', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 700 }}>
                {scanNotice}
              </div>
            )}

            <div className="pos-cart-list">
              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#64748b', padding: '2.2rem 1rem', fontSize: '0.88rem' }}>
                  Tap a Touch Menu button or scan a barcode to start a sale.
                </div>
              ) : (
                cart.map((line, idx) => {
                  const gross = Math.round((line.qtyMilli / 10000) * line.unitPriceIncGstCents)
                  const disc = line.discountPct ? Math.round((gross * line.discountPct) / 100) : 0
                  return (
                    <div key={`${line.itemId}-${idx}`} className="pos-cart-item">
                      <div>
                        <div style={{ fontWeight: 600 }}>{line.name}</div>
                        <small style={{ color: '#64748b' }}>
                          {fmtMoney(line.unitPriceIncGstCents)}
                          {line.tareGrams ? ` • Tare -${line.tareGrams}g` : ''}
                          {line.discountPct ? ` • -${line.discountPct}%` : ''}
                        </small>
                      </div>
                      <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                        <input
                          type="number"
                          step="0.05"
                          min="0.01"
                          className="pos-qty-input"
                          value={Number((line.qtyMilli / 10000).toFixed(3))}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value)
                            if (!Number.isFinite(val) || val <= 0) return
                            setCart((prev) =>
                              prev.map((c, i) => (i === idx ? { ...c, qtyMilli: Math.round(val * 10000) } : c)),
                            )
                          }}
                        />
                        <button
                          type="button"
                          title="Toggle 10% line discount"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((c, i) => (i === idx ? { ...c, discountPct: c.discountPct ? 0 : 10 } : c)),
                            )
                          }
                          style={{ fontSize: '0.7rem', padding: '0.2rem 0.35rem', borderRadius: '4px', border: '1px solid #cbd5e1', background: line.discountPct ? '#fef3c7' : '#fff', cursor: 'pointer' }}
                        >
                          %
                        </button>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <strong>{fmtMoney(gross - disc)}</strong>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                          style={{ border: 'none', background: 'none', color: '#dc2626', cursor: 'pointer', fontWeight: 700 }}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            <div className="pos-totals">
              <div className="pos-total-row">
                <span style={{ color: '#64748b' }}>GST Included (15%)</span>
                <span>{fmtMoney(gstIncludedCents)}</span>
              </div>
              {roundingDeltaCents !== 0 && (
                <div className="pos-total-row">
                  <span style={{ color: '#64748b' }}>Cash NZ 10c Rounding</span>
                  <span>{fmtMoney(roundingDeltaCents)}</span>
                </div>
              )}
              <div className="pos-total-row pos-total-grand">
                <span>TOTAL</span>
                <span>{fmtMoney(cartTotalCents)}</span>
              </div>
            </div>

            <div className="pos-tender-grid">
              <button
                type="button"
                className="pos-btn pos-btn-cash"
                disabled={cart.length === 0}
                onClick={() => quickCheckout('cash')}
              >
                CASH {cart.length > 0 ? fmtMoney(cashRoundedCents) : ''} (F8)
              </button>
              <button
                type="button"
                className="pos-btn pos-btn-eftpos"
                disabled={cart.length === 0}
                onClick={() => quickCheckout('eftpos')}
              >
                EFTPOS (F9)
              </button>
              <button
                type="button"
                className="pos-btn pos-btn-account"
                disabled={cart.length === 0}
                onClick={openSplitModal}
              >
                SPLIT / MORE
              </button>
            </div>
          </section>

          {/* RIGHT: Imported Reckon Touch Menu */}
          <section className="pos-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <strong>{db.menuLayout.name}</strong>{' '}
                <small style={{ color: '#64748b' }}>({db.sales.length} sales today)</small>
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="pos-btn pos-btn-secondary"
                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                  onClick={() => setShowNumpad(!showNumpad)}
                >
                  {showNumpad ? 'Hide Numpad' : 'Touch Numpad'}
                </button>
                <button
                  type="button"
                  className="pos-btn pos-btn-secondary"
                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem', background: editMenuMode ? '#dbeafe' : undefined }}
                  onClick={() => setEditMenuMode(!editMenuMode)}
                >
                  {editMenuMode ? 'Done Editing' : 'Edit Menu'}
                </button>
                <button
                  type="button"
                  className="pos-btn pos-btn-secondary"
                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem', color: '#991b1b' }}
                  onClick={() => {
                    setRefundPin('')
                    setRefundSaleId(db.sales.find((s) => !s.isRefund)?.id ?? '')
                    setRefundModal(true)
                  }}
                >
                  Refund
                </button>
              </div>
            </div>

            {showNumpad && (
              <div className="pos-numpad">
                {['7', '8', '9', '⌫', '4', '5', '6', 'CLR', '1', '2', '3', 'ENTER', '0', '.', '00', 'F1'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      if (k === 'CLR') setSearch('')
                      else if (k === '⌫') setSearch((s) => s.slice(0, -1))
                      else if (k === 'ENTER') {
                        const exact = db.items.find((i) => i.barcode === search.trim() || i.sku === search.trim())
                        if (exact) handleItemTrigger(exact)
                        else if (searchResults.length > 0) handleItemTrigger(searchResults[0])
                      } else if (k === 'F1') searchRef.current?.focus()
                      else setSearch((s) => s + k)
                    }}
                  >
                    {k}
                  </button>
                ))}
              </div>
            )}

            <div className="pos-page-tabs">
              {rootPages.map((p) => {
                const isSelected = resolvedPageId === p.id || activePage?.parentPageId === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`pos-page-tab ${isSelected ? 'active' : ''}`}
                    style={{ backgroundColor: p.color }}
                    onClick={() => setActivePageId(p.id)}
                  >
                    {p.title}
                  </button>
                )
              })}
            </div>

            {parentPage && activePage && (
              <div className="pos-breadcrumb">
                <button
                  type="button"
                  className="pos-btn pos-btn-secondary"
                  style={{ padding: '0.2rem 0.55rem', fontSize: '0.76rem' }}
                  onClick={() => setActivePageId(parentPage.id)}
                >
                  ← Back
                </button>
                <span>
                  {parentPage.title} › <strong>{activePage.title}</strong>
                </span>
              </div>
            )}

            <div className="pos-touch-grid">
              {pageButtons.map((btn) => {
                if (btn.action === 'open_page' && btn.targetPageId) {
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      className={`pos-touch-btn ${editMenuMode ? 'editing' : ''}`}
                      style={{ backgroundColor: btn.bgColor, color: btn.textColor, borderWidth: '2px' }}
                      onClick={() => {
                        if (!editMenuMode && btn.targetPageId) setActivePageId(btn.targetPageId)
                      }}
                    >
                      <div>
                        <div className="pos-touch-label">📁 {btn.label}</div>
                        {btn.message && <div className="pos-touch-msg">{btn.message}</div>}
                      </div>
                      <div className="pos-touch-meta">
                        <span>Open Sub-Menu →</span>
                      </div>
                    </button>
                  )
                }

                const item = db.items.find((i) => i.id === btn.targetItemId)
                if (!item) return null
                const displayPriceCents = priceTier === 2 ? item.price2Cents : item.priceIncGstCents
                return (
                  <button
                    key={btn.id}
                    type="button"
                    className={`pos-touch-btn ${editMenuMode ? 'editing' : ''}`}
                    style={{ backgroundColor: btn.bgColor, color: btn.textColor }}
                    onClick={() => {
                      if (editMenuMode) {
                        setEditingBtn(btn)
                        setEditItemId(item.id)
                      } else {
                        handleItemTrigger(item)
                      }
                    }}
                  >
                    <div>
                      <div className="pos-touch-label">{btn.label}</div>
                      {btn.message && <div className="pos-touch-msg">{btn.message}</div>}
                    </div>
                    <div className="pos-touch-meta">
                      <span>{fmtMoney(displayPriceCents)}{item.isWeighted ? '/kg' : ''}</span>
                      <span style={{ opacity: 0.75 }}>QOH: {fmtQty(item.qohMilli)}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        </main>

        {/* Weight + Bulk Jar Tare Modal */}
        {weightPrompt && (
          <div className="pos-modal-backdrop" onClick={() => setWeightPrompt(null)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>{weightPrompt.item.name}</h3>
              <p style={{ color: '#475569', fontSize: '0.88rem' }}>
                {fmtMoney(priceTier === 2 ? weightPrompt.item.price2Cents : weightPrompt.item.priceIncGstCents)}/kg
              </p>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600 }}>Gross Weight (kg)</label>
              <input
                type="number"
                step="0.01"
                className="pos-search-input"
                value={weightPrompt.grossKg}
                onChange={(e) => setWeightPrompt({ ...weightPrompt, grossKg: e.target.value })}
                autoFocus
              />
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginTop: '0.65rem' }}>
                Customer Jar Tare (grams, optional)
              </label>
              <input
                type="number"
                step="10"
                className="pos-search-input"
                value={weightPrompt.tareGrams}
                onChange={(e) => setWeightPrompt({ ...weightPrompt, tareGrams: e.target.value })}
              />
              <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                {['0', '150', '350', '500'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="pos-btn pos-btn-secondary"
                    style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                    onClick={() => setWeightPrompt({ ...weightPrompt, tareGrams: t })}
                  >
                    Tare {t}g
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setWeightPrompt(null)}>Cancel</button>
                <button
                  type="button"
                  className="pos-btn pos-btn-cash"
                  onClick={() => {
                    const gross = parseFloat(weightPrompt.grossKg) || 0
                    const tareKg = (parseFloat(weightPrompt.tareGrams) || 0) / 1000
                    const netKg = Math.max(0.01, gross - tareKg)
                    addItemToCart(
                      weightPrompt.item,
                      Math.round(netKg * 10000),
                      tareKg > 0 ? Math.round(tareKg * 1000) : undefined,
                    )
                    setWeightPrompt(null)
                  }}
                >
                  Add Net Weight
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Split Tender / Voucher / Account Modal */}
        {splitModal && (
          <div className="pos-modal-backdrop" onClick={() => setSplitModal(false)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Split Tender — Total {fmtMoney(cartTotalCents)}</h3>
              <div style={{ display: 'grid', gap: '0.55rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>EFTPOS ($)</label>
                  <input type="number" step="0.01" className="pos-search-input" value={splitEftpos} onChange={(e) => setSplitEftpos(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Cash Tendered ($)</label>
                  <input type="number" step="0.10" className="pos-search-input" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Gift Voucher ($)</label>
                  <input type="number" step="0.01" className="pos-search-input" value={splitVoucher} onChange={(e) => setSplitVoucher(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>On Account ($)</label>
                  <input type="number" step="0.01" className="pos-search-input" value={splitAccount} onChange={(e) => setSplitAccount(e.target.value)} />
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    style={{ width: '100%', marginTop: '0.3rem', padding: '0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  >
                    {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
                  <input type="checkbox" checked={applySurcharge} onChange={(e) => setApplySurcharge(e.target.checked)} />
                  Add 1.5% Credit Card Surcharge ({fmtMoney(Math.round(cartTotalCents * 0.015))})
                </label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setSplitModal(false)}>Cancel</button>
                <button type="button" className="pos-btn pos-btn-cash" onClick={submitSplitTender}>Complete Split Sale</button>
              </div>
            </div>
          </div>
        )}

        {/* Refund Modal */}
        {refundModal && (
          <div className="pos-modal-backdrop" onClick={() => setRefundModal(false)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Process Refund</h3>
              <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Manager PIN (demo: 1234)</label>
              <input type="password" className="pos-search-input" value={refundPin} onChange={(e) => setRefundPin(e.target.value)} />
              <label style={{ fontSize: '0.8rem', fontWeight: 600, display: 'block', marginTop: '0.6rem' }}>Receipt to Refund</label>
              <select
                className="pos-search-input"
                value={refundSaleId}
                onChange={(e) => setRefundSaleId(e.target.value)}
              >
                {db.sales.filter((s) => !s.isRefund).map((s) => (
                  <option key={s.id} value={s.id}>{s.receiptNo} — {fmtMoney(s.totalIncGstCents)}</option>
                ))}
              </select>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, display: 'block', marginTop: '0.6rem' }}>Stock Handling</label>
              <select className="pos-search-input" value={refundReason} onChange={(e) => setRefundReason(e.target.value as 'restock' | 'wastage')}>
                <option value="restock">Restock to Shelf (Reverses COGS)</option>
                <option value="wastage">Spoiled / Damaged (Routes to Wastage)</option>
              </select>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setRefundModal(false)}>Cancel</button>
                <button
                  type="button"
                  className="pos-btn pos-btn-cash"
                  disabled={refundPin !== '1234' || !refundSaleId}
                  onClick={() => {
                    const rf = refundPosSale(refundSaleId, refundReason)
                    setRefundModal(false)
                    setLastReceipt(rf)
                  }}
                >
                  Confirm Refund
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Touch Button Editor Modal */}
        {editingBtn && (
          <div className="pos-modal-backdrop" onClick={() => setEditingBtn(null)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Assign Touch Button</h3>
              <select className="pos-search-input" value={editItemId} onChange={(e) => setEditItemId(e.target.value)}>
                {db.items.slice(0, 80).map((it) => (
                  <option key={it.id} value={it.id}>{it.name} ({fmtMoney(it.priceIncGstCents)})</option>
                ))}
              </select>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setEditingBtn(null)}>Cancel</button>
                <button
                  type="button"
                  className="pos-btn pos-btn-eftpos"
                  onClick={() => {
                    updateTouchMenuButton(editingBtn.id, editItemId)
                    setEditingBtn(null)
                  }}
                >
                  Save Button
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Receipt Preview Modal */}
        {lastReceipt && (
          <div className="pos-modal-backdrop" onClick={() => setLastReceipt(null)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>
                {lastReceipt.isRefund ? 'Refund Issued' : 'Sale Completed'} — {lastReceipt.receiptNo}
              </h3>
              <p style={{ fontSize: '0.82rem', color: '#475569' }}>
                Posted to inventory &amp; double-entry ledger ({lastReceipt.journalEntryId}).
              </p>
              <div style={{ borderTop: '1px dashed #94a3b8', borderBottom: '1px dashed #94a3b8', padding: '0.6rem 0', fontSize: '0.85rem' }}>
                {lastReceipt.lines.map((l, i) => (
                  <div key={`${l.itemId}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                    <span>{fmtQty(l.qtyMilli)} × {l.name}</span>
                    <span>{fmtMoney(l.lineTotalIncGstCents)}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, marginTop: '0.6rem' }}>
                <span>Total (inc GST {fmtMoney(lastReceipt.gstTotalCents)})</span>
                <span>{fmtMoney(lastReceipt.totalIncGstCents)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <Link to="/accounting" className="pos-btn pos-btn-eftpos" style={{ textDecoration: 'none', padding: '0.6rem 0.9rem' }}>
                  View in Accounting →
                </Link>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setLastReceipt(null)}>Done</button>
              </div>
            </div>
          </div>
        )}

        {/* Camera Barcode Scanner Modal */}
        {showCameraModal && (
          <CameraScannerModal
            onDetected={(code) => handleBarcodeScan(code)}
            onClose={() => setShowCameraModal(false)}
          />
        )}

        {/* Shift Z-Read Modal */}
        {showShiftModal && openShift && (
          <div className="pos-modal-backdrop" onClick={() => setShowShiftModal(false)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Shift Z-Read — {openShift.tillId}</h3>
              <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.88rem', marginBottom: '0.85rem' }}>
                <div>Opening Float: <strong>{fmtMoney(openShift.openingFloatCents)}</strong></div>
                <div>Cash Sales (Net of Rounding): <strong>{fmtMoney(openShift.cashSalesCents)}</strong></div>
                <div>EFTPOS Batch (Undeposited): <strong>{fmtMoney(openShift.eftposSalesCents)}</strong></div>
                <div>Vouchers Redeemed: <strong>{fmtMoney(openShift.voucherSalesCents)}</strong></div>
                <div>Expected Cash in Drawer: <strong>{fmtMoney(openShift.expectedCashCents)}</strong></div>
              </div>
              <input
                type="number"
                step="0.10"
                className="pos-search-input"
                placeholder="Blind counted cash ($) to close & batch deposits..."
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setShowShiftModal(false)}>Close</button>
                <button
                  type="button"
                  className="pos-btn pos-btn-cash"
                  onClick={() => {
                    const val = parseFloat(countedCash)
                    if (Number.isFinite(val)) {
                      closeAndReopenShift(Math.round(val * 100))
                      setCountedCash('')
                      setShowShiftModal(false)
                    }
                  }}
                >
                  Close Shift &amp; Create Bank Batches
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DemoLoginGate>
  )
}

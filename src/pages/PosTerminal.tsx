import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CameraScannerModal } from '../components/pos-suite/CameraScannerModal'
import { DemoLoginGate } from '../components/pos-suite/DemoLoginGate'
import { PosErrorBoundary } from '../components/pos-suite/PosErrorBoundary'
import {
  closeAndReopenShift,
  completePosSale,
  fmtMoney,
  fmtQty,
  refundPosSale,
  resetDemoDatabase,
  swedishRound10Cents,
  useSimDb,
} from '../lib/pos-suite/store'
import type { Item, PosSale } from '../lib/pos-suite/types'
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
  const [numpadBuf, setNumpadBuf] = useState('')
  const [priceTier, setPriceTier] = useState<1 | 2>(1)
  const [cart, setCart] = useState<CartLine[]>([])
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)
  const [parked, setParked] = useState<ParkedCart[]>([])
  const [activePageId, setActivePageId] = useState(db.menuLayout.pages[0]?.id ?? 'layer-1')
  const [applyCardSurcharge, setApplyCardSurcharge] = useState(false)
  const [receiptOn, setReceiptOn] = useState(true)

  const [weightPrompt, setWeightPrompt] = useState<{ item: Item; grossKg: string; tareGrams: string } | null>(null)
  const [splitModal, setSplitModal] = useState(false)
  const [splitCash, setSplitCash] = useState('')
  const [splitEftpos, setSplitEftpos] = useState('')
  const [splitAccount, setSplitAccount] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState(db.customers[0]?.id ?? '')

  const [refundModal, setRefundModal] = useState(false)
  const [refundPin, setRefundPin] = useState('')
  const [refundSaleId, setRefundSaleId] = useState('')
  const [refundReason, setRefundReason] = useState<'restock' | 'wastage'>('restock')

  const [lastReceipt, setLastReceipt] = useState<PosSale | null>(null)
  const [showReceiptModal, setShowReceiptModal] = useState(false)
  const [showShiftModal, setShowShiftModal] = useState(false)
  const [showCameraModal, setShowCameraModal] = useState(false)
  const [scanNotice, setScanNotice] = useState<string | null>(null)
  const [countedCash, setCountedCash] = useState('')

  const openShift = db.shifts.find((s) => s.status === 'open')

  const subtotalCents = useMemo(() => {
    return cart.reduce((s, c) => {
      const gross = Math.round((c.qtyMilli / 10000) * c.unitPriceIncGstCents)
      const disc = c.discountPct ? Math.round((gross * c.discountPct) / 100) : 0
      return s + (gross - disc)
    }, 0)
  }, [cart])

  const surchargeCents = applyCardSurcharge ? Math.round(subtotalCents * 0.03) : 0
  const totalCents = subtotalCents + surchargeCents
  const cashRoundedCents = totalCents > 0 ? swedishRound10Cents(totalCents) : 0
  const gstIncludedCents = totalCents - Math.round((totalCents * 100) / 115)

  const rootPages = useMemo(() => db.menuLayout.pages.filter((p) => !p.parentPageId), [db.menuLayout.pages])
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

  const addItemToCart = useCallback(
    (item: Item, qtyMilli = 10000, tareGrams?: number) => {
      const unitPriceCents = priceTier === 2 ? item.price2Cents : item.priceIncGstCents
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.itemId === item.id && !tareGrams)
        if (idx >= 0) {
          const copy = [...prev]
          copy[idx] = { ...copy[idx], qtyMilli: copy[idx].qtyMilli + qtyMilli }
          setSelectedIdx(idx)
          return copy
        }
        const next = [
          ...prev,
          { itemId: item.id, name: item.name, qtyMilli, unitPriceIncGstCents: unitPriceCents, discountPct: 0, tareGrams },
        ]
        setSelectedIdx(next.length - 1)
        return next
      })
    },
    [priceTier],
  )

  const handleItemTrigger = useCallback(
    (item: Item) => {
      const typedQty = parseFloat(numpadBuf)
      if (Number.isFinite(typedQty) && typedQty > 0) {
        addItemToCart(item, Math.round(typedQty * 10000))
        setNumpadBuf('')
      } else if (item.isWeighted || item.itemPrompt) {
        setWeightPrompt({ item, grossKg: '1.00', tareGrams: '0' })
      } else {
        addItemToCart(item, 10000)
      }
      setSearch('')
    },
    [addItemToCart, numpadBuf],
  )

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

  const applyNumpadQtyToSelected = () => {
    const val = parseFloat(numpadBuf)
    if (!Number.isFinite(val) || val <= 0 || cart.length === 0) return
    const targetIdx = selectedIdx != null && cart[selectedIdx] ? selectedIdx : cart.length - 1
    setCart((prev) => prev.map((c, i) => (i === targetIdx ? { ...c, qtyMilli: Math.round(val * 10000) } : c)))
    setNumpadBuf('')
  }

  const quickCheckout = (method: 'cash' | 'eftpos') => {
    if (cart.length === 0) return
    const sale = completePosSale({
      cart,
      payments: {
        cashTenderedCents: method === 'cash' ? cashRoundedCents : 0,
        eftposCents: method === 'eftpos' ? totalCents : 0,
        voucherCents: 0,
        accountCents: 0,
      },
      surchargeCents,
    })
    setCart([])
    setSelectedIdx(null)
    setApplyCardSurcharge(false)
    setLastReceipt(sale)
    if (receiptOn) setShowReceiptModal(true)
  }

  return (
    <PosErrorBoundary>
      <DemoLoginGate portalName="Golden Bay Organics — POS Terminal" defaultUsername="cashier">
      <div className="pos-shell">
        <header className="sim-topbar">
          <div className="sim-topbar-brand">
            <span>Point of Sale Terminal — Golden Bay Organics</span>
            <span className="sim-badge">SIMULATED FIREBASE • DEMO DATA</span>
          </div>
          <nav className="sim-nav">
            <Link to="/pos" className="active">POS Till</Link>
            <Link to="/accounting">Accounting Suite</Link>
            <Link to="/">Website</Link>
            <button type="button" onClick={() => setShowCameraModal(true)}>📷 Cam Scan</button>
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

        {/* Top Customer / Total Banner matching example screen.png */}
        <div className="pos-banner">
          <div className="pos-banner-status">
            {cart.length > 0
              ? numpadBuf
                ? `ENTRY: ${numpadBuf}`
                : `SUBTOTAL (${cart.length} ${cart.length === 1 ? 'Item' : 'Items'})`
              : lastReceipt
                ? `${lastReceipt.payments.eftposCents > 0 ? 'EFTPOS' : 'CASH'} — ${lastReceipt.receiptNo}`
                : 'READY'}
          </div>
          <div className="pos-banner-amount">
            {fmtMoney(cart.length > 0 ? totalCents : (lastReceipt?.totalIncGstCents ?? 0))}
          </div>
        </div>

        {/* 4-Zone POS Workspace matching example screen.png */}
        <main className="pos-workspace">
          {/* ZONE 1: Left Receipt Tape */}
          <section className="pos-tape-col">
            <div className="pos-tape-header">
              <span>{cart.length > 0 ? 'Current Sale' : 'Last Transaction'}</span>
              <span>{priceTier === 2 ? 'Tier 2 (-10%)' : 'Retail'}</span>
            </div>
            <div className="pos-tape-body">
              {cart.length > 0 ? (
                <>
                  {cart.map((line, idx) => {
                    const gross = Math.round((line.qtyMilli / 10000) * line.unitPriceIncGstCents)
                    const disc = line.discountPct ? Math.round((gross * line.discountPct) / 100) : 0
                    return (
                      <div
                        key={`${line.itemId}-${idx}`}
                        className={`pos-tape-line ${selectedIdx === idx ? 'selected' : ''}`}
                        onClick={() => setSelectedIdx(idx)}
                      >
                        <div>
                          <div>{line.name}</div>
                          <div style={{ color: '#475569', fontSize: '0.72rem' }}>
                            {fmtQty(line.qtyMilli)} @ {fmtMoney(line.unitPriceIncGstCents)}
                            {line.tareGrams ? ` (Tare -${line.tareGrams}g)` : ''}
                            {line.discountPct ? ` (-${line.discountPct}%)` : ''}
                          </div>
                        </div>
                        <strong>{fmtMoney(gross - disc)} T</strong>
                      </div>
                    )
                  })}
                  <div style={{ borderTop: '1px dashed #64748b', marginTop: 'auto', paddingTop: '0.4rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Total Ex Tax</span>
                      <span>{fmtMoney(totalCents - gstIncludedCents)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Tax (GST 15%)</span>
                      <span>{fmtMoney(gstIncludedCents)}</span>
                    </div>
                    {applyCardSurcharge && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>3% Surcharge</span>
                        <span>{fmtMoney(surchargeCents)}</span>
                      </div>
                    )}
                  </div>
                </>
              ) : lastReceipt ? (
                <>
                  {lastReceipt.lines.map((l, i) => (
                    <div key={`${l.itemId}-${i}`} className="pos-tape-line">
                      <div>
                        <div>{l.name}</div>
                        <div style={{ color: '#475569', fontSize: '0.72rem' }}>
                          {fmtQty(l.qtyMilli)} @ {fmtMoney(l.unitPriceIncGstCents)}
                        </div>
                      </div>
                      <span>{fmtMoney(l.lineTotalIncGstCents)} T</span>
                    </div>
                  ))}
                  <div style={{ borderTop: '1px dashed #64748b', marginTop: 'auto', paddingTop: '0.4rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Total</span>
                      <strong>{fmtMoney(lastReceipt.totalIncGstCents)}</strong>
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ color: '#64748b', textAlign: 'center', marginTop: '2rem' }}>
                  Scan barcode or tap Touch Grid →
                </div>
              )}
            </div>
            <div className="pos-tape-footer">
              <span>Subtotal</span>
              <span>{fmtMoney(totalCents)}</span>
            </div>
          </section>

          {/* ZONE 2: Center-Left Function Keys & Numpad */}
          <section className="pos-func-col">
            <div className="pos-func-top">
              <button type="button" className="pos-key pos-key-eod" onClick={() => setShowShiftModal(true)}>End of Day</button>
              <button type="button" className="pos-key pos-key-sky" onClick={() => setSplitModal(true)}>Account Payment</button>
              <button
                type="button"
                className="pos-key pos-key-sky"
                onClick={() => {
                  if (cart.length === 0) return
                  setParked((p) => [...p, { id: `park-${Date.now()}`, label: `Hold #${p.length + 1} (${fmtMoney(totalCents)})`, lines: cart }])
                  setCart([])
                }}
              >
                Hold
              </button>
              <button type="button" className="pos-key pos-key-sky" onClick={() => setPriceTier(priceTier === 1 ? 2 : 1)}>Price Override</button>
              <button type="button" className="pos-key pos-key-blue" onClick={() => setScanNotice('Manager Override Ready')}>Manager Override</button>
              <button type="button" className="pos-key pos-key-blue" onClick={() => setScanNotice('Cash Drawer Kick Sent')}>No Sale</button>

              <button type="button" className="pos-key pos-key-blue" onClick={() => setSplitModal(true)}>Cust. Account</button>
              <button type="button" className="pos-key pos-key-blue" onClick={() => setSplitModal(true)}>Charge</button>
              <button
                type="button"
                className="pos-key pos-key-blue"
                onClick={() => {
                  if (parked.length === 0) return
                  const [first, ...rest] = parked
                  setCart(first.lines)
                  setParked(rest)
                }}
              >
                Retrieve ({parked.length})
              </button>
              <button
                type="button"
                className="pos-key pos-key-blue"
                onClick={() => {
                  const idx = selectedIdx ?? cart.length - 1
                  if (idx >= 0 && cart[idx]) {
                    setCart((p) => p.map((c, i) => (i === idx ? { ...c, discountPct: c.discountPct ? 0 : 10 } : c)))
                  }
                }}
              >
                % Discount
              </button>
              <button type="button" className="pos-key pos-key-blue" onClick={() => setSplitModal(true)}>$ Discount</button>
              <Link to="/accounting" className="pos-key pos-key-blue" style={{ textDecoration: 'none' }}>Trans History</Link>
            </div>

            <div className="pos-func-mid">
              <div className="pos-func-stack">
                <button type="button" className="pos-key pos-key-red" style={{ flex: 1 }} onClick={() => { setCart([]); setSelectedIdx(null) }}>Cancel</button>
                <button type="button" className="pos-key pos-key-gold" style={{ flex: 1 }} onClick={() => { setRefundPin(''); setRefundSaleId(db.sales.find((s) => !s.isRefund)?.id ?? ''); setRefundModal(true) }}>Refund</button>
                <button
                  type="button"
                  className="pos-key pos-key-gold"
                  style={{ flex: 1 }}
                  onClick={() => {
                    const idx = selectedIdx ?? cart.length - 1
                    if (idx >= 0) setCart((p) => p.filter((_, i) => i !== idx))
                  }}
                >
                  Correct Entry
                </button>
                <button type="button" className="pos-key pos-key-gold" style={{ flex: 1 }} onClick={() => setCart((p) => p.slice(0, -1))}>Cancel Last Entry</button>
                <button type="button" className="pos-key pos-key-gold" onClick={() => setReceiptOn(!receiptOn)}>
                  Receipt {receiptOn ? 'On' : 'Off'}
                </button>
              </div>

              <div className="pos-func-stack">
                <button type="button" className="pos-key pos-key-green" style={{ flex: 1 }} onClick={() => setNumpadBuf('')}>Clear</button>
                <button type="button" className="pos-key pos-key-green" style={{ flex: 1 }} onClick={() => setNumpadBuf((s) => s.slice(0, -1))}>Back Space</button>
                <button type="button" className="pos-key pos-key-green" style={{ flex: 1 }} onClick={applyNumpadQtyToSelected}>Quantity X</button>
                <button type="button" className="pos-key pos-key-green" style={{ flex: 1 }} onClick={() => searchRef.current?.focus()}>Barcode Number</button>
                <button
                  type="button"
                  className="pos-key pos-key-orange"
                  onClick={() => {
                    const idx = selectedIdx ?? cart.length - 1
                    const target = cart[idx]
                    const item = target ? db.items.find((i) => i.id === target.itemId) : db.items[0]
                    if (item) setWeightPrompt({ item, grossKg: '1.00', tareGrams: '250' })
                  }}
                >
                  Preset Tare
                </button>
              </div>

              <div className="pos-numpad-grid">
                {['7', '8', '9', '4', '5', '6', '1', '2', '3'].map((d) => (
                  <button key={d} type="button" className="pos-key pos-key-num" onClick={() => setNumpadBuf((s) => s + d)}>
                    {d}
                  </button>
                ))}
                <button type="button" className="pos-key pos-key-num" onClick={() => setNumpadBuf((s) => s + '0')}>0</button>
                <button type="button" className="pos-key pos-key-num" style={{ gridColumn: 'span 2' }} onClick={() => setNumpadBuf((s) => s + '00')}>00</button>
                <button type="button" className="pos-key pos-key-blue" onClick={() => setNumpadBuf((s) => (s.includes('.') ? s : s + '.'))}>Decimal Point .</button>
                <button type="button" className="pos-key pos-key-blue" style={{ gridColumn: 'span 2' }} onClick={applyNumpadQtyToSelected}>WEIGHT KG</button>
              </div>
            </div>
          </section>

          {/* ZONE 3: Center-Right Search & Payment Stack */}
          <section className="pos-pay-col">
            <button type="button" className="pos-pay-btn pos-key-green" onClick={() => searchRef.current?.focus()}>PRODUCT SEARCH</button>
            <button
              type="button"
              className="pos-pay-btn pos-key-blue"
              style={{ outline: applyCardSurcharge ? '3px solid #0f172a' : undefined }}
              onClick={() => setApplyCardSurcharge(!applyCardSurcharge)}
            >
              3% Card Surcharge {applyCardSurcharge ? '(ON)' : ''}
            </button>
            <button type="button" className="pos-pay-btn" style={{ background: '#fef08a', color: '#0f172a' }} onClick={() => setScanNotice(`Subtotal: ${fmtMoney(totalCents)}`)}>
              SUB TOTAL
            </button>
            <button type="button" className="pos-pay-btn" style={{ background: '#ffffff', color: '#0f172a' }} disabled={cart.length === 0} onClick={() => quickCheckout('eftpos')}>
              EFTPOS
            </button>
            <button type="button" className="pos-pay-btn" style={{ background: '#1e293b', color: '#ffffff', flex: 1 }} disabled={cart.length === 0} onClick={() => quickCheckout('cash')}>
              CASH
              {cart.length > 0 && <small style={{ fontSize: '0.72rem' }}>{fmtMoney(cashRoundedCents)}</small>}
            </button>
            <button type="button" className="pos-pay-btn pos-key-green" onClick={() => lastReceipt && setShowReceiptModal(true)}>Print Receipt</button>
          </section>

          {/* ZONE 4: Right Golden-Mustard 4-Col Touch Grid */}
          <section className="pos-touch-col">
            <div className="pos-search-bar">
              <input
                ref={searchRef}
                className="pos-search-input"
                placeholder="Scan USB/Bluetooth barcode or type product name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && search.trim()) {
                    const exact = db.items.find((i) => i.barcode === search.trim() || i.sku === search.trim())
                    if (exact) handleItemTrigger(exact)
                    else if (searchResults.length > 0) handleItemTrigger(searchResults[0])
                  }
                }}
              />
              <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setShowCameraModal(true)}>📷</button>
              {searchResults.length > 0 && (
                <div className="pos-search-dropdown">
                  {searchResults.map((it) => (
                    <button key={it.id} type="button" className="pos-search-row" onClick={() => handleItemTrigger(it)}>
                      <span><strong>{it.name}</strong> <small style={{ color: '#64748b' }}>({it.sku} • QOH {fmtQty(it.qohMilli)})</small></span>
                      <strong>{fmtMoney(priceTier === 2 ? it.price2Cents : it.priceIncGstCents)}</strong>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {scanNotice && (
              <div style={{ background: '#dcfce7', color: '#166534', padding: '0.3rem 0.6rem', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 700 }}>
                {scanNotice}
              </div>
            )}

            {parentPage && activePage && (
              <div className="pos-breadcrumb">
                <button type="button" className="pos-btn pos-btn-secondary" style={{ padding: '0.2rem 0.55rem', fontSize: '0.78rem' }} onClick={() => setActivePageId(parentPage.id)}>
                  ← Back to {parentPage.title}
                </button>
                <span><strong>{activePage.title}</strong></span>
              </div>
            )}

            <div className="pos-touch-grid">
              {pageButtons.map((btn) => {
                if (btn.action === 'open_page' && btn.targetPageId) {
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      className="pos-touch-btn"
                      style={{ backgroundColor: btn.bgColor, color: btn.textColor }}
                      onClick={() => btn.targetPageId && setActivePageId(btn.targetPageId)}
                    >
                      <div className="pos-touch-label">{btn.label}</div>
                      <div className="pos-touch-meta"><span>Sub-Menu →</span></div>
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
                    className="pos-touch-btn"
                    style={{ backgroundColor: btn.bgColor, color: btn.textColor }}
                    onClick={() => handleItemTrigger(item)}
                  >
                    <div>
                      <div className="pos-touch-label">{btn.label}</div>
                      {btn.message && <div className="pos-touch-msg">{btn.message}</div>}
                    </div>
                    <div className="pos-touch-meta">
                      <span>{fmtMoney(displayPriceCents)}{item.isWeighted ? '/kg' : ''}</span>
                      <span>{fmtQty(item.qohMilli)}</span>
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
              <input type="number" step="0.01" className="pos-search-input" style={{ width: '100%' }} value={weightPrompt.grossKg} onChange={(e) => setWeightPrompt({ ...weightPrompt, grossKg: e.target.value })} autoFocus />
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginTop: '0.6rem' }}>Preset Jar Tare (grams)</label>
              <input type="number" step="10" className="pos-search-input" style={{ width: '100%' }} value={weightPrompt.tareGrams} onChange={(e) => setWeightPrompt({ ...weightPrompt, tareGrams: e.target.value })} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setWeightPrompt(null)}>Cancel</button>
                <button
                  type="button"
                  className="pos-btn pos-btn-cash"
                  onClick={() => {
                    const gross = parseFloat(weightPrompt.grossKg) || 0
                    const tareKg = (parseFloat(weightPrompt.tareGrams) || 0) / 1000
                    const netKg = Math.max(0.01, gross - tareKg)
                    addItemToCart(weightPrompt.item, Math.round(netKg * 10000), tareKg > 0 ? Math.round(tareKg * 1000) : undefined)
                    setWeightPrompt(null)
                  }}
                >
                  Add Net Weight
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Split Tender / Customer Account Modal */}
        {splitModal && (
          <div className="pos-modal-backdrop" onClick={() => setSplitModal(false)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Split Tender / Account — {fmtMoney(totalCents)}</h3>
              <div style={{ display: 'grid', gap: '0.5rem' }}>
                <input type="number" step="0.01" className="pos-search-input" placeholder="EFTPOS ($)" value={splitEftpos} onChange={(e) => setSplitEftpos(e.target.value)} />
                <input type="number" step="0.10" className="pos-search-input" placeholder="Cash ($)" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} />
                <input type="number" step="0.01" className="pos-search-input" placeholder="On Account ($)" value={splitAccount} onChange={(e) => setSplitAccount(e.target.value)} />
                <select value={selectedCustomerId} onChange={(e) => setSelectedCustomerId(e.target.value)} style={{ padding: '0.45rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                  {db.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setSplitModal(false)}>Cancel</button>
                <button
                  type="button"
                  className="pos-btn pos-btn-cash"
                  disabled={cart.length === 0}
                  onClick={() => {
                    const eft = Math.round((parseFloat(splitEftpos) || 0) * 100)
                    const cash = Math.round((parseFloat(splitCash) || 0) * 100)
                    const acct = Math.round((parseFloat(splitAccount) || 0) * 100)
                    const sale = completePosSale({
                      cart,
                      payments: { cashTenderedCents: cash, eftposCents: eft, voucherCents: 0, accountCents: acct },
                      surchargeCents,
                      customerId: acct > 0 ? selectedCustomerId : undefined,
                    })
                    setCart([])
                    setSplitModal(false)
                    setLastReceipt(sale)
                    if (receiptOn) setShowReceiptModal(true)
                  }}
                >
                  Complete Sale
                </button>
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
              <input type="password" className="pos-search-input" style={{ width: '100%' }} value={refundPin} onChange={(e) => setRefundPin(e.target.value)} />
              <select className="pos-search-input" style={{ width: '100%', marginTop: '0.5rem' }} value={refundSaleId} onChange={(e) => setRefundSaleId(e.target.value)}>
                {db.sales.filter((s) => !s.isRefund).map((s) => <option key={s.id} value={s.id}>{s.receiptNo} — {fmtMoney(s.totalIncGstCents)}</option>)}
              </select>
              <select className="pos-search-input" style={{ width: '100%', marginTop: '0.5rem' }} value={refundReason} onChange={(e) => setRefundReason(e.target.value as 'restock' | 'wastage')}>
                <option value="restock">Restock to Shelf</option>
                <option value="wastage">Spoiled / Wastage</option>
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
                    setShowReceiptModal(true)
                  }}
                >
                  Confirm Refund
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Receipt Preview Modal */}
        {showReceiptModal && lastReceipt && (
          <div className="pos-modal-backdrop" onClick={() => setShowReceiptModal(false)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>{lastReceipt.isRefund ? 'Refund' : 'Receipt'} — {lastReceipt.receiptNo}</h3>
              <div style={{ borderTop: '1px dashed #94a3b8', borderBottom: '1px dashed #94a3b8', padding: '0.6rem 0', fontSize: '0.85rem' }}>
                {lastReceipt.lines.map((l, i) => (
                  <div key={`${l.itemId}-${i}`} style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{fmtQty(l.qtyMilli)} × {l.name}</span>
                    <span>{fmtMoney(l.lineTotalIncGstCents)}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, marginTop: '0.6rem' }}>
                <span>Total (GST {fmtMoney(lastReceipt.gstTotalCents)})</span>
                <span>{fmtMoney(lastReceipt.totalIncGstCents)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                <Link to="/accounting" className="pos-btn pos-btn-eftpos" style={{ textDecoration: 'none' }}>View in Accounting →</Link>
                <button type="button" className="pos-btn pos-btn-secondary" onClick={() => setShowReceiptModal(false)}>Done</button>
              </div>
            </div>
          </div>
        )}

        {showCameraModal && (
          <CameraScannerModal onDetected={(code) => handleBarcodeScan(code)} onClose={() => setShowCameraModal(false)} />
        )}

        {/* Shift Z-Read Modal */}
        {showShiftModal && openShift && (
          <div className="pos-modal-backdrop" onClick={() => setShowShiftModal(false)}>
            <div className="pos-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>End of Day Z-Read — {openShift.tillId}</h3>
              <div style={{ display: 'grid', gap: '0.35rem', fontSize: '0.88rem', marginBottom: '0.85rem' }}>
                <div>Opening Float: <strong>{fmtMoney(openShift.openingFloatCents)}</strong></div>
                <div>Cash Sales: <strong>{fmtMoney(openShift.cashSalesCents)}</strong></div>
                <div>EFTPOS Batch: <strong>{fmtMoney(openShift.eftposSalesCents)}</strong></div>
                <div>Expected Cash: <strong>{fmtMoney(openShift.expectedCashCents)}</strong></div>
              </div>
              <input type="number" step="0.10" className="pos-search-input" style={{ width: '100%' }} placeholder="Counted cash ($)..." value={countedCash} onChange={(e) => setCountedCash(e.target.value)} />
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
                  Close Shift &amp; Batch Deposits
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DemoLoginGate>
    </PosErrorBoundary>
  )
}

import { useState } from 'react'
import {
  deleteTouchButton,
  deleteTouchPage,
  importParsedTkb,
  importTouchMenuJson,
  moveTouchButton,
  upsertTouchButton,
  upsertTouchPage,
} from '../../lib/pos-suite/store'
import { parseReckonTkb, type ParsedTkbResult } from '../../lib/pos-suite/tkb-parser'
import type { PosMenuButton, SimDatabase } from '../../lib/pos-suite/types'

const COLOR_PRESETS = [
  { name: 'Produce Green', bg: '#dcfce7', text: '#166534' },
  { name: 'Bakery Amber', bg: '#fef3c7', text: '#92400e' },
  { name: 'Bulk Sky', bg: '#e0f2fe', text: '#075985' },
  { name: 'Kitchen Violet', bg: '#ede9fe', text: '#5b21b6' },
  { name: 'Folder Mint', bg: '#bbf7d0', text: '#14532d' },
  { name: 'Neutral Slate', bg: '#f1f5f9', text: '#1e293b' },
]

export function TouchMenuDesigner({ db }: { db: SimDatabase }) {
  const [selectedPageId, setSelectedPageId] = useState(db.menuLayout.pages[0]?.id ?? '')
  const [newPageTitle, setNewPageTitle] = useState('')
  const [newPageParent, setNewPageParent] = useState('')
  const [newPageColor, setNewPageColor] = useState('#16a34a')

  const [cardAction, setCardAction] = useState<'add_item' | 'open_page'>('add_item')
  const [cardLabel, setCardLabel] = useState('')
  const [cardMsg, setCardMsg] = useState('')
  const [cardItemId, setCardItemId] = useState(db.items[0]?.id ?? '')
  const [cardTargetPageId, setCardTargetPageId] = useState(db.menuLayout.pages[1]?.id ?? '')
  const [cardPresetIdx, setCardPresetIdx] = useState(0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [jsonText, setJsonText] = useState('')
  const [tkbPreview, setTkbPreview] = useState<ParsedTkbResult | null>(null)

  const rootPages = db.menuLayout.pages.filter((p) => !p.parentPageId)
  const resolvedPageId = db.menuLayout.pages.some((p) => p.id === selectedPageId)
    ? selectedPageId
    : (rootPages[0]?.id ?? db.menuLayout.pages[0]?.id ?? '')
  const pageButtons = db.menuLayout.buttons.filter((b) => b.pageId === resolvedPageId)

  const handleTkbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setTkbPreview(parseReckonTkb(text, db.items))
  }

  const handleSaveCard = () => {
    if (!selectedPageId || !cardLabel.trim()) return
    const preset = COLOR_PRESETS[cardPresetIdx] ?? COLOR_PRESETS[0]
    const btn: PosMenuButton = {
      id: editingId ?? `btn-${Date.now()}`,
      pageId: resolvedPageId,
      row: Math.floor(pageButtons.length / 4),
      col: pageButtons.length % 4,
      label: cardLabel.trim().slice(0, 24),
      message: cardMsg.trim() || undefined,
      bgColor: preset.bg,
      textColor: preset.text,
      action: cardAction,
      targetItemId: cardAction === 'add_item' ? cardItemId : undefined,
      targetPageId: cardAction === 'open_page' ? cardTargetPageId : undefined,
    }
    upsertTouchButton(btn)
    setEditingId(null)
    setCardLabel('')
    setCardMsg('')
  }

  return (
    <>
      <section className="acct-card">
        <h2>Import Reckon POS Touch Layout (.TKB)</h2>
        <p style={{ fontSize: '0.85rem', color: '#475569', marginTop: 0 }}>
          Upload <code>POS1.TKB</code> to automatically import all touch layers, nested sub-menus, VB6 button colors, and Reckon product links.
        </p>
        <div className="acct-form-row">
          <input type="file" accept=".tkb,.TKB" onChange={handleTkbUpload} />
        </div>
        {tkbPreview && (
          <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', padding: '0.75rem', fontSize: '0.85rem' }}>
            <strong>Parsed .TKB Layout:</strong>{' '}
            <strong>{tkbPreview.stats.layerCount}</strong> Touch Layers,{' '}
            <strong>{tkbPreview.stats.folderButtonCount}</strong> Sub-Menu Folder Cards,{' '}
            <strong>{tkbPreview.stats.productButtonCount}</strong> Product Cards (
            <strong>{tkbPreview.stats.matchedItemsCount}</strong> matched to catalog items).
            <button
              type="button"
              className="acct-btn green"
              style={{ marginLeft: '0.75rem' }}
              onClick={() => {
                importParsedTkb(tkbPreview)
                setSelectedPageId(tkbPreview.layout.pages[0]?.id ?? '')
                setTkbPreview(null)
              }}
            >
              Apply .TKB to POS Till
            </button>
          </div>
        )}
      </section>

      <section className="acct-card">
        <h2>Touch Menu Tree Designer (Desktop Management → Live on POS Till)</h2>
        <p style={{ fontSize: '0.85rem', color: '#475569', marginTop: 0 }}>
          Organize your POS touch tabs as a hierarchical tree (root tabs + nested sub-menus) and customize messaged cards based on shop preference and purchase frequency.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '1rem', alignItems: 'start' }}>
          {/* LEFT: Touch Tabs Tree */}
          <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.75rem', background: '#f8fafc' }}>
            <strong style={{ fontSize: '0.85rem' }}>1. Touch Tabs Tree</strong>
            <div style={{ display: 'grid', gap: '0.35rem', marginTop: '0.6rem' }}>
              {rootPages.map((root) => {
                const children = db.menuLayout.pages.filter((p) => p.parentPageId === root.id)
                return (
                  <div key={root.id}>
                    <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedPageId(root.id)}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          padding: '0.45rem 0.6rem',
                          borderRadius: '6px',
                          border: selectedPageId === root.id ? '2px solid #0f172a' : '1px solid #cbd5e1',
                          background: root.color,
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                        }}
                      >
                        {root.title}
                      </button>
                      {rootPages.length > 1 && (
                        <button
                          type="button"
                          className="acct-btn secondary"
                          style={{ padding: '0.3rem 0.5rem' }}
                          onClick={() => deleteTouchPage(root.id)}
                          title="Delete tab"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    {children.map((child) => (
                      <div key={child.id} style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', marginLeft: '1rem', marginTop: '0.25rem' }}>
                        <button
                          type="button"
                          onClick={() => setSelectedPageId(child.id)}
                          style={{
                            flex: 1,
                            textAlign: 'left',
                            padding: '0.38rem 0.55rem',
                            borderRadius: '6px',
                            border: selectedPageId === child.id ? '2px solid #0f172a' : '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#0f172a',
                            fontWeight: 600,
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                          }}
                        >
                          ↳ {child.title}
                        </button>
                        <button
                          type="button"
                          className="acct-btn secondary"
                          style={{ padding: '0.2rem 0.45rem', fontSize: '0.75rem' }}
                          onClick={() => deleteTouchPage(child.id)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>

            <div style={{ marginTop: '0.9rem', paddingTop: '0.75rem', borderTop: '1px solid #cbd5e1', display: 'grid', gap: '0.4rem' }}>
              <strong style={{ fontSize: '0.78rem' }}>Add Tab or Sub-Menu</strong>
              <input
                className="acct-input"
                placeholder="Tab title (e.g. Herbal Teas)"
                value={newPageTitle}
                onChange={(e) => setNewPageTitle(e.target.value)}
              />
              <select className="acct-select" value={newPageParent} onChange={(e) => setNewPageParent(e.target.value)}>
                <option value="">Top-Level Root Tab</option>
                {rootPages.map((r) => (
                  <option key={r.id} value={r.id}>Child under: {r.title}</option>
                ))}
              </select>
              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                <input type="color" value={newPageColor} onChange={(e) => setNewPageColor(e.target.value)} />
                <button
                  type="button"
                  className="acct-btn"
                  style={{ flex: 1 }}
                  onClick={() => {
                    if (!newPageTitle.trim()) return
                    const id = `page-${Date.now()}`
                    upsertTouchPage({
                      id,
                      title: newPageTitle.trim(),
                      parentPageId: newPageParent || undefined,
                      color: newPageColor,
                    })
                    setSelectedPageId(id)
                    setNewPageTitle('')
                  }}
                >
                  Add Page
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: Messaged Cards Editor */}
          <div style={{ display: 'grid', gap: '0.85rem' }}>
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.85rem' }}>
              <strong style={{ fontSize: '0.88rem' }}>
                2. {editingId ? 'Edit Messaged Card' : 'Add Messaged Card'} on "{db.menuLayout.pages.find((p) => p.id === resolvedPageId)?.title}"
              </strong>
              <div className="acct-form-row" style={{ marginTop: '0.6rem', marginBottom: 0 }}>
                <select className="acct-select" value={cardAction} onChange={(e) => setCardAction(e.target.value as 'add_item' | 'open_page')}>
                  <option value="add_item">Product Card</option>
                  <option value="open_page">Sub-Menu Folder Card</option>
                </select>
                <input className="acct-input" placeholder="Card Label" value={cardLabel} onChange={(e) => setCardLabel(e.target.value)} />
                <input className="acct-input" placeholder="Message / Prompt (e.g. Weigh in kg)" value={cardMsg} onChange={(e) => setCardMsg(e.target.value)} />
                {cardAction === 'add_item' ? (
                  <select className="acct-select" value={cardItemId} onChange={(e) => setCardItemId(e.target.value)}>
                    {db.items.slice(0, 80).map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                  </select>
                ) : (
                  <select className="acct-select" value={cardTargetPageId} onChange={(e) => setCardTargetPageId(e.target.value)}>
                    {db.menuLayout.pages.filter((p) => p.id !== resolvedPageId).map((p) => (
                      <option key={p.id} value={p.id}>Opens: {p.title}</option>
                    ))}
                  </select>
                )}
                <select className="acct-select" value={cardPresetIdx} onChange={(e) => setCardPresetIdx(Number(e.target.value))}>
                  {COLOR_PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
                </select>
                <button type="button" className="acct-btn green" onClick={handleSaveCard}>
                  {editingId ? 'Save Card' : 'Add Card'}
                </button>
                {editingId && (
                  <button type="button" className="acct-btn secondary" onClick={() => { setEditingId(null); setCardLabel(''); setCardMsg('') }}>
                    Cancel
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.55rem' }}>
              {pageButtons.map((btn) => (
                <div
                  key={btn.id}
                  style={{
                    backgroundColor: btn.bgColor,
                    color: btn.textColor,
                    border: '1px solid rgba(15,23,42,0.15)',
                    borderRadius: '8px',
                    padding: '0.6rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: '88px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>
                      {btn.action === 'open_page' ? `📁 ${btn.label}` : btn.label}
                    </div>
                    {btn.message && <div style={{ fontSize: '0.72rem', opacity: 0.85, marginTop: '0.15rem' }}>{btn.message}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.45rem' }}>
                    <button type="button" className="acct-btn secondary" style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem' }} onClick={() => moveTouchButton(btn.id, -1)}>←</button>
                    <button type="button" className="acct-btn secondary" style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem' }} onClick={() => moveTouchButton(btn.id, 1)}>→</button>
                    <button
                      type="button"
                      className="acct-btn secondary"
                      style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem' }}
                      onClick={() => {
                        setEditingId(btn.id)
                        setCardAction(btn.action)
                        setCardLabel(btn.label)
                        setCardMsg(btn.message ?? '')
                        if (btn.targetItemId) setCardItemId(btn.targetItemId)
                        if (btn.targetPageId) setCardTargetPageId(btn.targetPageId)
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" className="acct-btn secondary" style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem', color: '#dc2626' }} onClick={() => deleteTouchButton(btn.id)}>×</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="acct-card">
        <h3>Backup / Import Touch Menu JSON</h3>
        <div className="acct-form-row">
          <button
            type="button"
            className="acct-btn secondary"
            onClick={() => setJsonText(JSON.stringify(db.menuLayout, null, 2))}
          >
            Export Current Layout to Box
          </button>
          <button
            type="button"
            className="acct-btn"
            disabled={!jsonText.trim()}
            onClick={() => {
              importTouchMenuJson(jsonText)
              setJsonText('')
            }}
          >
            Import Layout JSON
          </button>
        </div>
        <textarea
          rows={5}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          placeholder="Click Export to inspect/copy your Touch Menu Tree JSON, or paste a saved JSON layout to import..."
          style={{ width: '100%', fontFamily: 'monospace', fontSize: '0.78rem', padding: '0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
        />
      </section>
    </>
  )
}

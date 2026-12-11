import type { Item, PosMenuButton, PosMenuLayout, PosMenuPage } from './types'

export interface ParsedTkbResult {
  layout: PosMenuLayout
  stats: {
    layerCount: number
    productButtonCount: number
    folderButtonCount: number
    matchedItemsCount: number
    unmatchedItemsCount: number
  }
}

/** Convert VB6 BGR 24-bit integer (e.g. 8454143) to #RRGGBB hex */
export function vbColorToHex(raw: string | undefined, fallback = '#f1f5f9'): string {
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return fallback
  const r = n & 0xff
  const g = (n >> 8) & 0xff
  const b = (n >> 16) & 0xff
  const hex = (v: number) => v.toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/** Pick readable dark/light text if ForeColor matches BackColor or is missing */
function safeTextColor(foreHex: string, backHex: string): string {
  if (foreHex.toLowerCase() !== backHex.toLowerCase()) return foreHex
  return '#0f172a'
}

/**
 * Pure TypeScript parser for Reckon POS / QBPOS .TKB (Touch Keyboard Layout) INI files.
 * Extracts [LayerN] pages and [KeyCodeN] buttons (FunctionCode 200 = Sub-Menu, 122 = Product).
 */
export function parseReckonTkb(text: string, existingItems: Item[]): ParsedTkbResult {
  const lines = text.split(/\r?\n/)
  const sections: { name: string; data: Record<string, string> }[] = []
  let current: { name: string; data: Record<string, string> } | null = null

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('[') && line.endsWith(']')) {
      current = { name: line.slice(1, -1), data: {} }
      sections.push(current)
      continue
    }
    const eq = line.indexOf('=')
    if (eq > 0 && current) {
      const k = line.slice(0, eq).trim()
      const v = line.slice(eq + 1).trim()
      current.data[k] = v
    }
  }

  const rawLayers = sections.filter((s) => s.name.startsWith('Layer'))
  const rawKeys = sections.filter((s) => s.name.startsWith('KeyCode'))

  const pageMap = new Map<string, PosMenuPage>()
  rawLayers.forEach((sec, idx) => {
    const layerId = sec.data.LayerID
    if (!layerId) return
    const id = `layer-${layerId}`
    pageMap.set(id, {
      id,
      title: sec.data.LayerName || `Layer ${layerId}`,
      color: vbColorToHex(sec.data.BackColor, '#334155'),
      sortOrder: idx + 1,
    })
  })

  // Build item lookup by fullName and short name (case-insensitive)
  const itemByFull = new Map<string, Item>()
  const itemByName = new Map<string, Item>()
  for (const it of existingItems) {
    if (it.fullName) itemByFull.set(it.fullName.toLowerCase(), it)
    itemByName.set(it.name.toLowerCase(), it)
  }

  interface RawBtn {
    id: string
    pageId: string
    top: number
    left: number
    label: string
    bgColor: string
    textColor: string
    action: 'add_item' | 'open_page'
    targetItemId?: string
    targetPageId?: string
    message?: string
  }

  const rawButtons: RawBtn[] = []
  let productButtonCount = 0
  let folderButtonCount = 0
  let matchedItemsCount = 0
  let unmatchedItemsCount = 0

  for (const sec of rawKeys) {
    const d = sec.data
    const layerId = d.LayerID
    const fc = d.FunctionCode
    const pageId = `layer-${layerId}`
    if (!pageMap.has(pageId)) continue

    const bgColor = vbColorToHex(d.BackColor, '#f1f5f9')
    const foreColor = safeTextColor(vbColorToHex(d.ForeColor, '#0f172a'), bgColor)
    const caption = (d.Caption || '').replace(/\s+/g, ' ').trim()
    const top = Number(d.Top) || 0
    const left = Number(d.Left) || 0

    if (fc === '200' && d.ValueA) {
      const targetPageId = `layer-${d.ValueA}`
      if (!pageMap.has(targetPageId)) continue
      // Infer parentPageId for tree hierarchy (keep MAIN layer-1 as root)
      const targetPage = pageMap.get(targetPageId)!
      if (targetPageId !== 'layer-1' && !targetPage.parentPageId) {
        targetPage.parentPageId = pageId
      }
      folderButtonCount++
      rawButtons.push({
        id: `tkb-${sec.name}`,
        pageId,
        top,
        left,
        label: caption || targetPage.title,
        message: 'Sub-Menu',
        bgColor,
        textColor: foreColor,
        action: 'open_page',
        targetPageId,
      })
    } else if (fc === '122' && d.ValueD) {
      const itemRef = d.ValueD.trim()
      const matched =
        itemByFull.get(itemRef.toLowerCase()) ??
        itemByName.get(itemRef.split(':').pop()?.trim().toLowerCase() ?? '')
      if (matched) matchedItemsCount++
      else unmatchedItemsCount++
      productButtonCount++

      rawButtons.push({
        id: `tkb-${sec.name}`,
        pageId,
        top,
        left,
        label: caption || itemRef.split(':').pop() || itemRef,
        message: matched ? undefined : `Reckon: ${itemRef}`,
        bgColor,
        textColor: foreColor,
        action: 'add_item',
        targetItemId: matched?.id,
      })
    }
  }

  // Sort buttons visually: top-to-bottom (bucketed by 400 twips), then left-to-right
  const buttonsByPage = new Map<string, RawBtn[]>()
  for (const b of rawButtons) {
    const arr = buttonsByPage.get(b.pageId) ?? []
    arr.push(b)
    buttonsByPage.set(b.pageId, arr)
  }

  const finalButtons: PosMenuButton[] = []
  for (const [, list] of buttonsByPage.entries()) {
    list.sort((a, b) => {
      const rowA = Math.round(a.top / 400)
      const rowB = Math.round(b.top / 400)
      return rowA !== rowB ? rowA - rowB : a.left - b.left
    })
    list.forEach((b, idx) => {
      finalButtons.push({
        id: b.id,
        pageId: b.pageId,
        row: Math.floor(idx / 4),
        col: idx % 4,
        label: b.label,
        message: b.message,
        bgColor: b.bgColor,
        textColor: b.textColor,
        action: b.action,
        targetItemId: b.targetItemId,
        targetPageId: b.targetPageId,
      })
    })
  }

  const pages = [...pageMap.values()]
  return {
    layout: {
      id: 'layout-tkb-import',
      name: 'Imported Reckon POS Touch Tree (.TKB)',
      gridCols: 4,
      pages,
      buttons: finalButtons,
    },
    stats: {
      layerCount: pages.length,
      productButtonCount,
      folderButtonCount,
      matchedItemsCount,
      unmatchedItemsCount,
    },
  }
}

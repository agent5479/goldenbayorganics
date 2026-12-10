import type { AssemblyBomComponent, Item, TaxCodeId } from './types'

export interface ParsedIifResult {
  exportedAt: string
  reckonVersion: string
  items: Item[]
  boms: { parentName: string; components: { componentName: string; qtyMilli: number }[] }[]
  accountNames: string[]
  stats: {
    stockCount: number
    assemblyCount: number
    serviceCount: number
    nonZeroQntyCount: number
    bomCount: number
  }
}

const stripQuotes = (v: string | undefined) => {
  if (!v) return ''
  const s = v.trim()
  return s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).trim() : s
}

const toCents = (raw: string | undefined): number => {
  const s = stripQuotes(raw).replace(/,/g, '')
  if (!s || s.endsWith('%')) return 0
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

const toMicro = (raw: string | undefined): number => {
  const s = stripQuotes(raw).replace(/,/g, '')
  if (!s || s.endsWith('%')) return 0
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 10000) : 0
}

const toMilli = (raw: string | undefined): number => {
  const s = stripQuotes(raw).replace(/,/g, '')
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 10000) : 0
}

const mapTaxCode = (raw: string | undefined): TaxCodeId => {
  const s = stripQuotes(raw).toUpperCase()
  if (s.startsWith('Z')) return 'Z'
  if (s.startsWith('E')) return 'E'
  if (s.startsWith('N')) return 'N'
  return 'S'
}

const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)

/**
 * Pure TypeScript Reckon / QuickBooks .IIF parser.
 * Parses !HDR, !INVITEM (STOCK, ASSEMBLY, SERV, PART), and !ENDASSEMBLY BOM blocks.
 * Safe to run in both browser (Import Wizard) and Node CLI scripts.
 */
export function parseReckonIif(text: string): ParsedIifResult {
  const lines = text.split(/\r?\n/)
  let exportedAt = new Date().toISOString().slice(0, 10)
  let reckonVersion = 'Reckon Accounts'

  let invHdr: string[] | null = null
  let inAssemblyComponents = false
  let currentAssemblyName: string | null = null
  let currentComponents: { componentName: string; qtyMilli: number }[] = []

  const items: Item[] = []
  const boms: ParsedIifResult['boms'] = []
  const accountSet = new Set<string>()
  const seenIds = new Set<string>()

  let stockCount = 0
  let assemblyCount = 0
  let serviceCount = 0
  let nonZeroQntyCount = 0

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue
    const cols = rawLine.split('\t')
    const tag = cols[0]

    if (tag === 'HDR') {
      reckonVersion = `${stripQuotes(cols[1])} ${stripQuotes(cols[2])}`.trim()
      const m = stripQuotes(cols[5]).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
      if (m) {
        exportedAt = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
      }
      continue
    }

    if (tag === '!INVITEM') {
      // Detect whether this header is the full item schema or the assembly component sub-schema
      if (cols.includes('DESC') && cols.includes('INVITEMTYPE')) {
        invHdr = cols.map((c) => c.replace(/^!/, ''))
        inAssemblyComponents = false
      } else {
        inAssemblyComponents = true
      }
      continue
    }

    if (tag === 'ENDASSEMBLY') {
      if (currentAssemblyName && currentComponents.length > 0) {
        boms.push({ parentName: currentAssemblyName, components: currentComponents })
      }
      inAssemblyComponents = false
      currentAssemblyName = null
      currentComponents = []
      continue
    }

    if (tag === 'INVITEM') {
      if (inAssemblyComponents) {
        const compName = stripQuotes(cols[1])
        const qtyMilli = toMilli(cols[cols.length - 1])
        if (compName && qtyMilli !== 0) {
          currentComponents.push({ componentName: compName, qtyMilli })
        }
        continue
      }

      if (!invHdr) continue
      const row: Record<string, string> = {}
      invHdr.forEach((h, i) => {
        row[h] = cols[i] ?? ''
      })

      const invType = stripQuotes(row.INVITEMTYPE)
      if (!['STOCK', 'ASSEMBLY', 'SERV', 'PART'].includes(invType)) continue
      if (stripQuotes(row.HIDDEN) === 'Y') continue

      const fullName = stripQuotes(row.NAME)
      if (!fullName) continue

      const parts = fullName.split(':').map((s) => s.trim()).filter(Boolean)
      const shortName = parts.length > 1 ? parts[parts.length - 1] : fullName
      const category = parts.length > 1 ? parts.slice(0, -1).join(' : ') : 'General'

      if (invType === 'ASSEMBLY') {
        currentAssemblyName = fullName
        currentComponents = []
        assemblyCount++
      } else if (invType === 'STOCK') {
        stockCount++
      } else {
        serviceCount++
      }

      const accnt = stripQuotes(row.ACCNT)
      const assetAcc = stripQuotes(row.ASSETACCNT)
      const cogsAcc = stripQuotes(row.COGSACCNT)
      if (accnt) accountSet.add(accnt)
      if (assetAcc) accountSet.add(assetAcc)
      if (cogsAcc) accountSet.add(cogsAcc)

      const qohMilli = toMilli(row.QNTY)
      if (qohMilli !== 0) nonZeroQntyCount++

      const priceExCents = toCents(row.PRICE)
      const grossCents = toCents(row.GROSSPRICE)
      const taxCodeId = mapTaxCode(row.TAXCODE)
      const priceIncCents =
        grossCents > 0
          ? grossCents
          : taxCodeId === 'S'
            ? Math.round(priceExCents * 1.15)
            : priceExCents

      const baseSlug = slugify(fullName) || `item-${stripQuotes(row.REFNUM)}`
      let id = baseSlug
      let n = 2
      while (seenIds.has(id)) {
        id = `${baseSlug}-${n++}`
      }
      seenIds.add(id)

      const isWeighted = qohMilli !== 0 && qohMilli % 10000 !== 0

      items.push({
        id,
        sku: stripQuotes(row.CUSTFLD1) || `RKN-${stripQuotes(row.REFNUM) || items.length + 1}`,
        name: shortName,
        fullName,
        category,
        type: invType === 'ASSEMBLY' ? 'ASSEMBLY' : invType === 'SERV' ? 'SERV' : 'STOCK',
        barcode: stripQuotes(row.BARCODE) || stripQuotes(row.CUSTFLD2),
        priceExGstCents: priceExCents,
        priceIncGstCents: priceIncCents,
        price2Cents: toCents(row.CUSTFLD3) || Math.round(priceIncCents * 0.9),
        avgCostMicro: toMicro(row.COST),
        qohMilli,
        reorderPointMilli: toMilli(row.REORDERPOINT) || 40000,
        taxCodeId,
        incomeAccountId: 'acc-sales-shop',
        assetAccountId: 'acc-inv',
        cogsAccountId: 'acc-cogs',
        preferredSupplierId: 'sup-1',
        isWeighted,
        itemPrompt: stripQuotes(row.CUSTFLD5) || (isWeighted ? 'Enter weight (kg)' : undefined),
      })
    }
  }

  // Link parsed BOMs onto parent ASSEMBLY items
  const nameToId = new Map<string, string>()
  for (const it of items) {
    nameToId.set(it.fullName ?? it.name, it.id)
  }
  for (const bom of boms) {
    const parent = items.find((i) => (i.fullName ?? i.name) === bom.parentName)
    if (!parent) continue
    const linked: AssemblyBomComponent[] = []
    for (const c of bom.components) {
      const compId = nameToId.get(c.componentName)
      if (compId) linked.push({ itemId: compId, qtyMilli: c.qtyMilli })
    }
    if (linked.length > 0) parent.bomComponents = linked
  }

  return {
    exportedAt,
    reckonVersion,
    items,
    boms,
    accountNames: [...accountSet].sort(),
    stats: {
      stockCount,
      assemblyCount,
      serviceCount,
      nonZeroQntyCount,
      bomCount: boms.length,
    },
  }
}

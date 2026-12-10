export type AccountType =
  | 'Bank'
  | 'AR'
  | 'Inventory'
  | 'AP'
  | 'GST'
  | 'Equity'
  | 'Income'
  | 'COGS'
  | 'Expense'

export type TaxCodeId = 'S' | 'Z' | 'E' | 'N'

export interface TaxCode {
  id: TaxCodeId
  name: string
  rate: number // e.g. 0.15 for S, 0 for Z/E/N
}

export interface Account {
  id: string
  code: string
  name: string
  type: AccountType
  normalBalance: 'debit' | 'credit'
  defaultTaxCodeId: TaxCodeId
  openingBalance: number
  isSystemAccount?: boolean
}

export interface Item {
  id: string
  sku: string
  name: string
  category: string
  type: 'STOCK' | 'ASSEMBLY' | 'SERV'
  barcode: string
  priceExGst: number
  priceIncGst: number
  price2: number // Member / bulk tier
  avgCost: number
  qoh: number
  reorderPoint: number
  taxCodeId: TaxCodeId
  incomeAccountId: string
  assetAccountId: string
  cogsAccountId: string
  preferredSupplierId: string
  isWeighted?: boolean
  itemPrompt?: string
}

export interface StockMovement {
  id: string
  itemId: string
  itemName: string
  deltaQty: number
  unitCost: number
  totalCost: number
  reason: 'sale' | 'refund' | 'bill_receive' | 'wastage' | 'stocktake' | 'opening'
  sourceType: string
  sourceId: string
  journalEntryId?: string
  createdAt: string
}

export interface PosMenuButton {
  id: string
  pageId: string
  row: number
  col: number
  label: string
  sublabel?: string
  bgColor: string
  textColor: string
  action: 'add_item' | 'open_page' | 'price_tier' | 'open_prompt'
  targetItemId?: string
  targetPageId?: string
}

export interface PosMenuPage {
  id: string
  title: string
  color: string
  sortOrder: number
}

export interface PosMenuLayout {
  id: string
  name: string
  gridCols: number
  pages: PosMenuPage[]
  buttons: PosMenuButton[]
}

export interface PosSaleLine {
  itemId: string
  name: string
  qty: number
  unitPriceIncGst: number
  gstAmount: number
  lineTotalIncGst: number
  lineCost: number
  taxCodeId: TaxCodeId
}

export interface PosSale {
  id: string
  receiptNo: string
  shiftId: string
  tillId: string
  customerId?: string
  lines: PosSaleLine[]
  payments: {
    cash: number
    eftpos: number
    account: number
  }
  totalIncGst: number
  gstTotal: number
  status: 'completed' | 'refunded'
  journalEntryId: string
  createdAt: string
}

export interface TillShift {
  id: string
  tillId: string
  openedBy: string
  openedAt: string
  openingFloat: number
  cashSales: number
  eftposSales: number
  accountSales: number
  expectedCash: number
  countedCash?: number
  variance?: number
  status: 'open' | 'closed'
  closedAt?: string
}

export interface Supplier {
  id: string
  name: string
  gstNumber: string
  email: string
  phone: string
  termsDays: number
}

export interface PurchaseOrderLine {
  itemId: string
  itemName: string
  qtyOrdered: number
  qtyReceived: number
  unitCostExGst: number
  taxCodeId: TaxCodeId
}

export interface PurchaseOrder {
  id: string
  poNumber: string
  supplierId: string
  orderDate: string
  status: 'draft' | 'sent' | 'partial' | 'closed'
  lines: PurchaseOrderLine[]
  totalExGst: number
}

export interface SupplierBillLine {
  itemId?: string
  accountId: string
  description: string
  qty: number
  unitCostExGst: number
  taxCodeId: TaxCodeId
  gstAmount: number
  lineTotalIncGst: number
}

export interface SupplierBill {
  id: string
  supplierInvoiceNo: string
  supplierId: string
  poId?: string
  billDate: string
  dueDate: string
  lines: SupplierBillLine[]
  totalIncGst: number
  gstTotal: number
  balanceDue: number
  status: 'open' | 'paid'
  journalEntryId: string
}

export interface Customer {
  id: string
  name: string
  email: string
  phone: string
  priceTier: 1 | 2
  termsDays: number
}

export interface InvoiceLine {
  itemId: string
  description: string
  qty: number
  unitPriceIncGst: number
  taxCodeId: TaxCodeId
  gstAmount: number
  lineTotalIncGst: number
  lineCost: number
}

export interface Invoice {
  id: string
  invoiceNo: string
  customerId: string
  issueDate: string
  dueDate: string
  isCreditNote: boolean
  lines: InvoiceLine[]
  totalIncGst: number
  gstTotal: number
  balanceDue: number
  status: 'open' | 'paid'
  journalEntryId: string
}

export interface JournalLine {
  accountId: string
  debit: number
  credit: number
  taxCodeId?: TaxCodeId
  memo?: string
}

export interface JournalEntry {
  id: string
  entryNo: string
  postingDate: string
  sourceType: 'pos_sale' | 'supplier_bill' | 'bill_payment' | 'invoice' | 'customer_receipt' | 'stocktake' | 'opening' | 'manual'
  sourceId: string
  memo: string
  lines: JournalLine[]
  createdAt: string
}

export interface BankTransaction {
  id: string
  bankAccountId: string
  date: string
  payee: string
  memo: string
  amount: number // + deposit, - withdrawal
  status: 'unmatched' | 'matched' | 'reconciled'
  matchedSourceType?: string
  matchedSourceId?: string
}

export interface SimDatabase {
  meta: {
    mode: 'simulated-firebase'
    seededAt: string
    nextReceiptSeq: number
    nextPoSeq: number
    nextInvSeq: number
    nextJeSeq: number
    lockedBeforeDate: string
  }
  taxCodes: TaxCode[]
  accounts: Account[]
  items: Item[]
  stockMovements: StockMovement[]
  menuLayout: PosMenuLayout
  shifts: TillShift[]
  sales: PosSale[]
  suppliers: Supplier[]
  purchaseOrders: PurchaseOrder[]
  supplierBills: SupplierBill[]
  customers: Customer[]
  invoices: Invoice[]
  journalEntries: JournalEntry[]
  bankTransactions: BankTransaction[]
}

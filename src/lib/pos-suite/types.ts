export type AccountType =
  | 'Bank'
  | 'AR'
  | 'Inventory'
  | 'AP'
  | 'GST'
  | 'Liability'
  | 'Equity'
  | 'Income'
  | 'COGS'
  | 'Expense'

export type TaxCodeId = 'S' | 'Z' | 'E' | 'N'
export type GstBasis = 'payments' | 'invoice'

export interface TaxCode {
  id: TaxCodeId
  name: string
  rate: number // 0.15 for S, 0 for Z/E/N
}

export interface Account {
  id: string
  code: string
  name: string
  parentAccountId?: string
  type: AccountType
  normalBalance: 'debit' | 'credit'
  defaultTaxCodeId: TaxCodeId
  isSystemAccount?: boolean
}

export interface AssemblyBomComponent {
  itemId: string
  qtyMilli: number // 10^-4 units (e.g. 0.25kg = 2500, 1 unit = 10000)
}

export interface Item {
  id: string
  sku: string
  name: string
  fullName?: string
  category: string
  type: 'STOCK' | 'ASSEMBLY' | 'SERV'
  barcode: string
  priceExGstCents: number
  priceIncGstCents: number
  price2Cents: number // Member / wholesale tier
  avgCostMicro: number // 10^-4 dollars (e.g. $2.60 = 26000)
  qohMilli: number // 10^-4 units (e.g. 1.0 = 10000, 0.25kg = 2500)
  reorderPointMilli: number
  taxCodeId: TaxCodeId
  incomeAccountId: string
  assetAccountId: string
  cogsAccountId: string
  preferredSupplierId: string
  isWeighted?: boolean
  itemPrompt?: string
  bomComponents?: AssemblyBomComponent[]
}

export interface StockMovement {
  id: string
  itemId: string
  itemName: string
  deltaMilli: number
  unitCostMicro: number
  totalCostCents: number
  reason: 'sale' | 'refund' | 'bill_receive' | 'wastage' | 'stocktake' | 'assembly_consume' | 'assembly_build'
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
  message?: string
  bgColor: string
  textColor: string
  action: 'add_item' | 'open_page'
  targetItemId?: string
  targetPageId?: string
}

export interface PosMenuPage {
  id: string
  title: string
  parentPageId?: string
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
  qtyMilli: number
  unitPriceIncGstCents: number
  discountCents: number
  tareGrams?: number
  gstCents: number
  lineTotalIncGstCents: number
  lineCostCents: number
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
    cashTenderedCents: number
    cashAppliedCents: number
    roundingCents: number // NZ 10c Swedish rounding delta
    eftposCents: number
    voucherCents: number
    accountCents: number
  }
  surchargeCents: number
  totalIncGstCents: number
  gstTotalCents: number
  isRefund?: boolean
  refundReason?: 'restock' | 'wastage'
  journalEntryId: string
  createdAt: string
}

export interface TillShift {
  id: string
  tillId: string
  openedBy: string
  openedAt: string
  openingFloatCents: number
  cashSalesCents: number
  eftposSalesCents: number
  voucherSalesCents: number
  accountSalesCents: number
  roundingTotalCents: number
  expectedCashCents: number
  countedCashCents?: number
  bankDropCents?: number
  varianceCents?: number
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
  qtyOrderedMilli: number
  qtyReceivedMilli: number
  unitCostExGstCents: number
  taxCodeId: TaxCodeId
}

export interface PurchaseOrder {
  id: string
  poNumber: string
  supplierId: string
  orderDate: string
  status: 'draft' | 'sent' | 'partial' | 'closed'
  lines: PurchaseOrderLine[]
  totalExGstCents: number
}

export interface SupplierBillLine {
  itemId?: string
  accountId: string
  description: string
  qtyMilli: number
  unitCostExGstCents: number
  taxCodeId: TaxCodeId
  gstCents: number
  lineTotalIncGstCents: number
}

export interface SupplierBill {
  id: string
  supplierInvoiceNo: string
  supplierId: string
  poId?: string
  billDate: string
  dueDate: string
  lines: SupplierBillLine[]
  totalIncGstCents: number
  gstTotalCents: number
  balanceDueCents: number
  paidDate?: string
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
  qtyMilli: number
  unitPriceIncGstCents: number
  taxCodeId: TaxCodeId
  gstCents: number
  lineTotalIncGstCents: number
  lineCostCents: number
}

export interface Invoice {
  id: string
  invoiceNo: string
  customerId: string
  issueDate: string
  dueDate: string
  isCreditNote: boolean
  lines: InvoiceLine[]
  totalIncGstCents: number
  gstTotalCents: number
  balanceDueCents: number
  paidDate?: string
  status: 'open' | 'paid'
  journalEntryId: string
}

export interface JournalLine {
  accountId: string
  debitCents: number
  creditCents: number
  taxCodeId?: TaxCodeId
  memo?: string
}

export interface JournalEntry {
  id: string
  entryNo: string
  postingDate: string
  sourceType:
    | 'pos_sale'
    | 'pos_refund'
    | 'shift_close'
    | 'supplier_bill'
    | 'bill_payment'
    | 'invoice'
    | 'customer_receipt'
    | 'stocktake'
    | 'assembly_build'
    | 'bank_rule'
    | 'opening'
    | 'manual'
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
  amountCents: number // + deposit, - withdrawal
  status: 'unmatched' | 'matched' | 'reconciled'
  matchedSourceType?: string
  matchedSourceId?: string
}

export interface BugReport {
  id: string
  timestamp: string
  route: string
  user: string
  message: string
  stack?: string
  componentStack?: string
  source: 'react-boundary' | 'window-error' | 'unhandled-rejection'
  status: 'open' | 'resolved'
}

export interface SimDatabase {
  meta: {
    version: 2
    mode: 'simulated-firebase'
    gstBasis: GstBasis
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
  bugReports?: BugReport[]
}

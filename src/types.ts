import type { Timestamp } from 'firebase/firestore';

export const WORKSPACE_ID = 'amul-main' as const;
export const BOOTSTRAPPED_ADMIN_EMAIL = 'thakurjikhadavambeejagency@gmail.com';
export const BILKOT_APP_NAME = 'Bilkot';
export const BILKOT_FOOTER_BRAND = 'BILKOT BY THAKUR JI';
export const BILKOT_LOGO_URL = '/assets/aistudio/Gemini_Generated_Image_99irh199irh199ir_7abd4f25.png';

export const FIELD_LIMITS = {
  id: 128,
  email: 254,
  displayName: 100,
  businessName: 120,
  gstin: 20,
  phone: 30,
  address: 300,
  stateName: 60,
  storeTagline: 140,
  invoicePrefix: 16,
  sku: 40,
  barcode: 60,
  hsnCode: 20,
  serialNumbers: 300,
  productName: 140,
  category: 60,
  unit: 30,
  packInfo: 50,
  supplierName: 120,
  batchNo: 60,
  expiryDate: 20,
  invoiceNumber: 40,
  customerName: 120,
  notes: 300,
  referenceNo: 60,
  contactPerson: 100,
  upiId: 100,
  upiPayeeName: 100,
  qrUrl: 260,
  qrLabel: 48,
  receiptLogoDataUrl: 65000,
  accountName: 80,
  accountNumber: 40,
  bankName: 80,
  chequeNumber: 40,
  vehicleNo: 30,
  transporterName: 100,
  ewayBillNo: 40,
  irn: 80,
  maxInvoiceItems: 50,
} as const;

export type UserRole = 'admin' | 'manager' | 'cashier' | 'viewer';
export type PaymentMode = 'Cash' | 'UPI' | 'Card' | 'Credit';
export type SupplierPaymentMode = 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Credit';
export type CustomerPaymentMode = 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
export type InvoiceStatus = 'paid' | 'pending' | 'cancelled';
export type InvoiceDocType =
  | 'gst_invoice'
  | 'non_gst_invoice'
  | 'pos_receipt'
  | 'delivery_challan';
export type TaxSupplyType = 'intrastate' | 'interstate';
export type InvoiceTheme = 'classic' | 'modern' | 'minimal';
export type InvoicePaperSize = 'a4' | 'a5';

export type OrderDocType = 'estimate' | 'sale_order' | 'purchase_order';
export type OrderStatus = 'open' | 'converted' | 'cancelled';

export type PurchaseDocType = 'purchase_bill' | 'purchase_return';
export type PurchaseStatus = 'paid' | 'pending' | 'returned';

export type SupplierTxType = 'purchase' | 'payment' | 'purchase_return' | 'debit_note';
export type CustomerTxType = 'udhari' | 'payment' | 'credit_note';

export type FinanceAccountType = 'cash' | 'bank' | 'upi_card' | 'cheque' | 'loan';
export type ExpenseCategory =
  | 'Rent'
  | 'Transport & Freight'
  | 'Utilities & Electricity'
  | 'Staff Salary'
  | 'Packaging & Supplies'
  | 'Repairs & Maintenance'
  | 'Marketing'
  | 'Bank & Loan Interest'
  | 'Miscellaneous';

export type OnlineOrderFulfillment = 'pickup' | 'delivery';
export type OnlineOrderStatus = 'pending' | 'accepted' | 'ready' | 'converted' | 'cancelled';

export type AuditActionType =
  | 'create'
  | 'update'
  | 'delete'
  | 'cancel'
  | 'convert'
  | 'payment'
  | 'backup'
  | 'reset';

export type NavSection =
  | 'dashboard'
  | 'billing'
  | 'orders'
  | 'purchases'
  | 'customers'
  | 'stock'
  | 'suppliers'
  | 'finance'
  | 'gst'
  | 'store'
  | 'reports'
  | 'settings';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  pairedWithCode?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DevicePairing {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  code: string;
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  assignedRole: UserRole;
  status: 'pending' | 'claimed' | 'revoked';
  expiresAtMs: number;
  claimedByUid: string;
  claimedByEmail: string;
  claimedDeviceName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LinkedDevice {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  deviceId: string;
  deviceName: string;
  userUid: string;
  userEmail: string;
  syncOwnerEmail: string;
  role: UserRole;
  pairedViaQr: boolean;
  status: 'active' | 'revoked';
  lastActiveAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserSecuritySettings {
  uid: string;
  lockEnabled: boolean;
  pinHash: string;
  autoLockMinutes: number;
  updatedAt?: Timestamp | null;
}

export interface TeamInvite {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  email: string;
  displayName: string;
  role: UserRole;
  invitedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WorkspaceSettings {
  workspaceId: typeof WORKSPACE_ID;
  businessName: string;
  gstin: string;
  phone: string;
  address: string;
  stateName?: string;
  invoicePrefix: string;
  invoiceTheme?: InvoiceTheme;
  autoBackupEnabled: boolean;
  backupRetentionDays: number;
  lastAutoBackupDate: string;
  receiptLogoDataUrl?: string;
  ratingQrUrl?: string;
  ratingQrLabel?: string;
  upiId?: string;
  upiPayeeName?: string;
  upiQrLabel?: string;
  storeEnabled?: boolean;
  storeTagline?: string;
  updatedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Product {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  sku: string;
  barcode?: string;
  hsnCode?: string;
  name: string;
  category: string;
  unit: string;
  secondaryUnit?: string;
  conversionRate?: number;
  secondarySellingPrice?: number;
  mrp?: number;
  costPrice: number;
  sellingPrice: number;
  gstRate: number;
  stockQty: number;
  minStockLevel: number;
  supplierId: string;
  supplierName: string;
  batchNo: string;
  expiryDate: string;
  serialNumbers?: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InvoiceItem {
  productId: string;
  sku: string;
  hsnCode?: string;
  name: string;
  unit: string;
  qty: number;
  mrp?: number;
  unitPrice: number;
  gstRate: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  lineTax: number;
  lineTotal: number;
  stockDeductionQty?: number;
  packInfo?: string;
  costPriceSnapshot?: number;
}

export interface Invoice {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  invoiceNumber: string;
  docType?: InvoiceDocType;
  taxSupplyType?: TaxSupplyType;
  invoiceTheme?: InvoiceTheme;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerGstin?: string;
  paymentMode: PaymentMode;
  status: InvoiceStatus;
  items: InvoiceItem[];
  subtotal: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  taxTotal: number;
  discount: number;
  grandTotal: number;
  amountPaid: number;
  notes: string;
  ewayBillNo?: string;
  vehicleNo?: string;
  transporterName?: string;
  irn?: string;
  cashierId: string;
  cashierName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface OrderDocument {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  orderNumber: string;
  docType: OrderDocType;
  taxSupplyType: TaxSupplyType;
  partyId: string;
  partyName: string;
  partyPhone: string;
  partyGstin: string;
  validUntil: string;
  status: OrderStatus;
  convertedRefId?: string;
  convertedRefNumber?: string;
  items: InvoiceItem[];
  subtotal: number;
  taxTotal: number;
  discount: number;
  grandTotal: number;
  notes: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PurchaseBill {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  billNumber: string;
  docType: PurchaseDocType;
  taxSupplyType: TaxSupplyType;
  supplierId: string;
  supplierName: string;
  supplierGstin: string;
  supplierInvoiceNo: string;
  paymentMode: SupplierPaymentMode;
  status: PurchaseStatus;
  items: InvoiceItem[];
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  discount: number;
  grandTotal: number;
  amountPaid: number;
  notes: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FinanceAccount {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  name: string;
  type: FinanceAccountType;
  bankName: string;
  accountNumber: string;
  balance: number;
  chequeStatus?: 'open' | 'cleared' | 'bounced';
  chequeNumber?: string;
  dueDate?: string;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ExpenseRecord {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  category: ExpenseCategory;
  title: string;
  amount: number;
  paymentMode: SupplierPaymentMode;
  accountId: string;
  accountName: string;
  expenseDate: string;
  referenceNo: string;
  notes: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp | null;
}

export interface OnlineOrder {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  fulfillment: OnlineOrderFulfillment;
  status: OnlineOrderStatus;
  items: InvoiceItem[];
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  convertedInvoiceId?: string;
  convertedInvoiceNumber?: string;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AuditLog {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  action: AuditActionType;
  entityType: string;
  entityId: string;
  summary: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  createdAt?: Timestamp | null;
}

export interface Customer {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  name: string;
  phone: string;
  address: string;
  balanceDue: number;
  totalBilled: number;
  totalPaid: number;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CustomerTransaction {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  customerId: string;
  customerName: string;
  type: CustomerTxType;
  amount: number;
  paymentMode: CustomerPaymentMode;
  invoiceId: string;
  invoiceNumber: string;
  notes: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp | null;
}

export interface Supplier {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  balancePayable: number;
  totalPurchased: number;
  totalPaid: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SupplierTransaction {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  supplierId: string;
  supplierName: string;
  type: SupplierTxType;
  amount: number;
  paymentMode: SupplierPaymentMode;
  referenceNo: string;
  notes: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp | null;
}

export interface BackupRecord {
  id: string;
  workspaceId: typeof WORKSPACE_ID;
  backupDate: string;
  trigger: 'auto-daily' | 'manual';
  productCount: number;
  invoiceCount: number;
  supplierCount: number;
  totalRevenue: number;
  totalStockValue: number;
  totalPayables: number;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp | null;
}

export interface RolePermissions {
  canViewDashboard: boolean;
  canCreateInvoice: boolean;
  canCancelInvoice: boolean;
  canDeleteInvoice: boolean;
  canManageOrders: boolean;
  canManagePurchases: boolean;
  canViewCustomers: boolean;
  canManageCustomers: boolean;
  canEditCustomerProfile: boolean;
  canDeleteCustomers: boolean;
  canViewStock: boolean;
  canEditStock: boolean;
  canViewSuppliers: boolean;
  canEditSuppliers: boolean;
  canViewFinance: boolean;
  canEditFinance: boolean;
  canViewGst: boolean;
  canViewOnlineStore: boolean;
  canViewReports: boolean;
  canManageUsers: boolean;
  canManageSettings: boolean;
  canRunBackup: boolean;
  canRestoreBackup: boolean;
}

export function getRolePermissions(role: UserRole): RolePermissions {
  switch (role) {
    case 'admin':
      return {
        canViewDashboard: true,
        canCreateInvoice: true,
        canCancelInvoice: true,
        canDeleteInvoice: true,
        canManageOrders: true,
        canManagePurchases: true,
        canViewCustomers: true,
        canManageCustomers: true,
        canEditCustomerProfile: true,
        canDeleteCustomers: true,
        canViewStock: true,
        canEditStock: true,
        canViewSuppliers: true,
        canEditSuppliers: true,
        canViewFinance: true,
        canEditFinance: true,
        canViewGst: true,
        canViewOnlineStore: true,
        canViewReports: true,
        canManageUsers: true,
        canManageSettings: true,
        canRunBackup: true,
        canRestoreBackup: true,
      };
    case 'manager':
      return {
        canViewDashboard: true,
        canCreateInvoice: true,
        canCancelInvoice: true,
        canDeleteInvoice: false,
        canManageOrders: true,
        canManagePurchases: true,
        canViewCustomers: true,
        canManageCustomers: true,
        canEditCustomerProfile: true,
        canDeleteCustomers: false,
        canViewStock: true,
        canEditStock: true,
        canViewSuppliers: true,
        canEditSuppliers: true,
        canViewFinance: true,
        canEditFinance: true,
        canViewGst: true,
        canViewOnlineStore: true,
        canViewReports: true,
        canManageUsers: false,
        canManageSettings: false,
        canRunBackup: true,
        canRestoreBackup: false,
      };
    case 'cashier':
      return {
        canViewDashboard: true,
        canCreateInvoice: true,
        canCancelInvoice: false,
        canDeleteInvoice: false,
        canManageOrders: true,
        canManagePurchases: false,
        canViewCustomers: true,
        canManageCustomers: true,
        canEditCustomerProfile: false,
        canDeleteCustomers: false,
        canViewStock: true,
        canEditStock: false,
        canViewSuppliers: false,
        canEditSuppliers: false,
        canViewFinance: false,
        canEditFinance: false,
        canViewGst: false,
        canViewOnlineStore: true,
        canViewReports: false,
        canManageUsers: false,
        canManageSettings: false,
        canRunBackup: false,
        canRestoreBackup: false,
      };
    case 'viewer':
    default:
      return {
        canViewDashboard: true,
        canCreateInvoice: false,
        canCancelInvoice: false,
        canDeleteInvoice: false,
        canManageOrders: false,
        canManagePurchases: false,
        canViewCustomers: true,
        canManageCustomers: false,
        canEditCustomerProfile: false,
        canDeleteCustomers: false,
        canViewStock: true,
        canEditStock: false,
        canViewSuppliers: true,
        canEditSuppliers: false,
        canViewFinance: true,
        canEditFinance: false,
        canViewGst: true,
        canViewOnlineStore: true,
        canViewReports: true,
        canManageUsers: false,
        canManageSettings: false,
        canRunBackup: false,
        canRestoreBackup: false,
      };
  }
}

import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  FIELD_LIMITS,
  WORKSPACE_ID,
  type Customer,
  type Invoice,
  type InvoiceDocType,
  type InvoiceItem,
  type InvoiceStatus,
  type InvoiceTheme,
  type PaymentMode,
  type Product,
  type TaxSupplyType,
  type UserProfile,
  type WorkspaceSettings,
} from '../types';
import { clampNumber, clampString, generateSafeId, getTodayIsoDate } from '../utils/format';

export interface CreateInvoicePayload {
  docType?: InvoiceDocType;
  taxSupplyType?: TaxSupplyType;
  invoiceTheme?: InvoiceTheme;
  customerId?: string;
  saveNewUdhariCustomer?: boolean;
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
}

export interface CreateInvoiceContext {
  uid: string;
  userProfile: UserProfile;
  settings: WorkspaceSettings;
  existingInvoiceCount: number;
  products: Product[];
  customers: Customer[];
  onAuditLog?: (invoiceId: string, invoiceNumber: string, customerName: string, grandTotal: number) => void;
}

const VALID_DOC_TYPES = new Set<InvoiceDocType>([
  'gst_invoice',
  'non_gst_invoice',
  'pos_receipt',
  'delivery_challan',
]);

const VALID_SUPPLY_TYPES = new Set<TaxSupplyType>(['intrastate', 'interstate']);
const VALID_THEMES = new Set<InvoiceTheme>(['classic', 'modern', 'minimal']);
const VALID_PAYMENT_MODES = new Set<PaymentMode>(['Cash', 'UPI', 'Card', 'Credit']);
const VALID_STATUSES = new Set<InvoiceStatus>(['paid', 'pending', 'cancelled']);

function sanitizeDocId(raw: string | undefined, fallbackPrefix: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, FIELD_LIMITS.id);
  return cleaned.length > 0 ? cleaned : generateSafeId(fallbackPrefix);
}

function sanitizeLineItem(item: InvoiceItem): {
  cleanItem: InvoiceItem;
  originalProductId: string;
} {
  const originalProductId = String(item.productId || '').trim();
  const safeProductId = sanitizeDocId(originalProductId, 'prod');
  const safeQty = clampNumber(Number(item.qty), 0.001, 100000000);
  const safeUnitPrice = clampNumber(Number(item.unitPrice), 0, 1000000000);
  const safeGstRate = clampNumber(Number(item.gstRate), 0, 28);
  const safeLineTax = clampNumber(Number(item.lineTax), 0, 1000000000);
  const safeLineTotal = clampNumber(Number(item.lineTotal), 0, 1000000000);
  const safeCgst = clampNumber(Number(item.cgstAmount ?? 0), 0, 1000000000);
  const safeSgst = clampNumber(Number(item.sgstAmount ?? 0), 0, 1000000000);
  const safeIgst = clampNumber(Number(item.igstAmount ?? 0), 0, 1000000000);
  const safeStockDeduct = clampNumber(Number(item.stockDeductionQty ?? safeQty), 0, 100000000);
  const safeCostSnapshot = clampNumber(Number(item.costPriceSnapshot ?? 0), 0, 1000000000);

  const cleanItem: InvoiceItem = {
    productId: safeProductId,
    sku: clampString(String(item.sku || safeProductId || 'ITEM'), FIELD_LIMITS.sku) || 'ITEM',
    name: clampString(String(item.name || 'Item'), FIELD_LIMITS.productName) || 'Item',
    unit: clampString(String(item.unit || 'pcs'), FIELD_LIMITS.unit) || 'pcs',
    qty: safeQty,
    unitPrice: safeUnitPrice,
    gstRate: safeGstRate,
    cgstAmount: safeCgst,
    sgstAmount: safeSgst,
    igstAmount: safeIgst,
    lineTax: safeLineTax,
    lineTotal: safeLineTotal,
    stockDeductionQty: safeStockDeduct,
    costPriceSnapshot: safeCostSnapshot,
  };

  if (typeof item.hsnCode === 'string' && item.hsnCode.trim().length > 0) {
    cleanItem.hsnCode = clampString(item.hsnCode, FIELD_LIMITS.hsnCode);
  }
  if (typeof item.mrp === 'number' && Number.isFinite(item.mrp) && item.mrp >= 0) {
    cleanItem.mrp = clampNumber(item.mrp, 0, 1000000000);
  }
  if (typeof item.packInfo === 'string' && item.packInfo.trim().length > 0) {
    cleanItem.packInfo = clampString(item.packInfo, FIELD_LIMITS.packInfo);
  }

  return { cleanItem, originalProductId };
}

/**
 * Clean, rebuilt billing pipeline for Bilkot.
 * 1. Sanitizes every invoice & line-item field strictly to the Firestore schema.
 * 2. Saves the primary `invoices/{id}` document directly first.
 * 3. Deducts stock and syncs customer Udhari ledgers in isolated steps so a secondary
 *    legacy-record hiccup can never abort invoice creation or mask the real error path.
 */
export async function createBillAndSyncLedgers(
  payload: CreateInvoicePayload,
  context: CreateInvoiceContext
): Promise<Invoice> {
  const actorUid = auth.currentUser?.uid || context.uid;
  if (!actorUid) {
    throw new Error('You must be signed in to create a bill.');
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error('Add at least one item before generating a bill.');
  }

  const invoiceId = generateSafeId('inv');

  const docType: InvoiceDocType =
    payload.docType && VALID_DOC_TYPES.has(payload.docType) ? payload.docType : 'gst_invoice';
  const taxSupplyType: TaxSupplyType =
    payload.taxSupplyType && VALID_SUPPLY_TYPES.has(payload.taxSupplyType)
      ? payload.taxSupplyType
      : 'intrastate';
  const invoiceTheme: InvoiceTheme =
    payload.invoiceTheme && VALID_THEMES.has(payload.invoiceTheme)
      ? payload.invoiceTheme
      : context.settings.invoiceTheme && VALID_THEMES.has(context.settings.invoiceTheme)
      ? context.settings.invoiceTheme
      : 'classic';
  const paymentMode: PaymentMode = VALID_PAYMENT_MODES.has(payload.paymentMode)
    ? payload.paymentMode
    : 'Cash';
  const status: InvoiceStatus = VALID_STATUSES.has(payload.status) ? payload.status : 'paid';

  const rawPrefix = clampString(context.settings.invoicePrefix || 'BLK', FIELD_LIMITS.invoicePrefix) || 'BLK';
  const docPrefix = docType === 'delivery_challan' ? 'DC' : rawPrefix;
  const seq = String(Math.max(1001, context.existingInvoiceCount + 1001));
  const invoiceNumber =
    clampString(`${docPrefix}-${getTodayIsoDate().replace(/-/g, '').slice(2)}-${seq}`, FIELD_LIMITS.invoiceNumber) ||
    `BLK-${seq}`;

  const safeCustomerName =
    clampString(String(payload.customerName || 'Walk-in Customer'), FIELD_LIMITS.customerName) ||
    'Walk-in Customer';
  const safeCustomerPhone = clampString(String(payload.customerPhone || ''), FIELD_LIMITS.phone);
  const safeCustomerGstin = clampString(String(payload.customerGstin || ''), FIELD_LIMITS.gstin);
  const safeNotes = clampString(String(payload.notes || ''), FIELD_LIMITS.notes);
  const safeCashierName =
    clampString(
      String(context.userProfile.displayName || auth.currentUser?.displayName || 'Staff'),
      FIELD_LIMITS.displayName
    ) || 'Staff';

  const safeSubtotal = clampNumber(Number(payload.subtotal), 0, 1000000000);
  const safeTaxTotal = clampNumber(Number(payload.taxTotal), 0, 1000000000);
  const safeDiscount = clampNumber(Number(payload.discount), 0, 1000000000);
  const safeGrandTotal = clampNumber(Number(payload.grandTotal), 0, 1000000000);
  const safeAmountPaid = clampNumber(Number(payload.amountPaid), 0, 1000000000);
  const due = clampNumber(Math.max(0, safeGrandTotal - safeAmountPaid), 0, 1000000000);

  const cgstTotal = clampNumber(
    Number(payload.cgstTotal ?? (taxSupplyType === 'interstate' ? 0 : safeTaxTotal / 2)),
    0,
    1000000000
  );
  const sgstTotal = clampNumber(
    Number(payload.sgstTotal ?? (taxSupplyType === 'interstate' ? 0 : safeTaxTotal / 2)),
    0,
    1000000000
  );
  const igstTotal = clampNumber(
    Number(payload.igstTotal ?? (taxSupplyType === 'interstate' ? safeTaxTotal : 0)),
    0,
    1000000000
  );

  const processedLines = payload.items.slice(0, FIELD_LIMITS.maxInvoiceItems).map(sanitizeLineItem);
  const sanitizedItems: InvoiceItem[] = processedLines.map((entry) => entry.cleanItem);

  const existingCustomer = payload.customerId
    ? context.customers.find((c) => c.id === payload.customerId) || null
    : null;
  const shouldCreateNewCustomer =
    !existingCustomer && Boolean(payload.saveNewUdhariCustomer) && due > 0.01;
  const resolvedCustomerId = existingCustomer
    ? existingCustomer.id
    : shouldCreateNewCustomer
    ? generateSafeId('cust')
    : '';

  const invoiceDocData = {
    workspaceId: WORKSPACE_ID,
    invoiceNumber,
    docType,
    taxSupplyType,
    invoiceTheme,
    customerId: clampString(resolvedCustomerId, FIELD_LIMITS.id),
    customerName: safeCustomerName,
    customerPhone: safeCustomerPhone,
    customerGstin: safeCustomerGstin,
    paymentMode,
    status,
    items: sanitizedItems,
    subtotal: safeSubtotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal: safeTaxTotal,
    discount: safeDiscount,
    grandTotal: safeGrandTotal,
    amountPaid: safeAmountPaid,
    notes: safeNotes,
    cashierId: actorUid,
    cashierName: safeCashierName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // PHASE 1: Save the invoice document cleanly first
  try {
    await setDoc(doc(db, 'invoices', invoiceId), invoiceDocData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `invoices/${invoiceId}`);
  }

  // PHASE 2: Deduct inventory stock per product (isolated so legacy product issues never abort billing)
  const stockDeductionMap = new Map<string, number>();
  for (const entry of processedLines) {
    const key = entry.originalProductId || entry.cleanItem.productId;
    const deduct = clampNumber(entry.cleanItem.stockDeductionQty ?? entry.cleanItem.qty, 0);
    stockDeductionMap.set(key, clampNumber((stockDeductionMap.get(key) || 0) + deduct, 0));
  }

  for (const [productId, totalDeduct] of stockDeductionMap.entries()) {
    const live = context.products.find((p) => p.id === productId);
    if (!live || totalDeduct <= 0) continue;
    const nextStock = Math.max(0, clampNumber((Number(live.stockQty) || 0) - totalDeduct, 0));
    try {
      await updateDoc(doc(db, 'products', live.id), {
        stockQty: nextStock,
        updatedAt: serverTimestamp(),
      });
    } catch (stockErr) {
      console.warn(`Stock sync skipped for products/${live.id}:`, stockErr);
    }
  }

  // PHASE 3: Sync customer Udhari balance & transaction ledger (isolated per step)
  if (existingCustomer) {
    try {
      await updateDoc(doc(db, 'customers', existingCustomer.id), {
        balanceDue: clampNumber((Number(existingCustomer.balanceDue) || 0) + due, -1000000000),
        totalBilled: clampNumber((Number(existingCustomer.totalBilled) || 0) + safeGrandTotal, 0),
        totalPaid: clampNumber((Number(existingCustomer.totalPaid) || 0) + safeAmountPaid, 0),
        updatedAt: serverTimestamp(),
      });
    } catch (custErr) {
      console.warn(`Customer balance sync skipped for customers/${existingCustomer.id}:`, custErr);
    }

    if (due > 0.01) {
      const ctxId = generateSafeId('ctx');
      try {
        await setDoc(doc(db, 'customer_transactions', ctxId), {
          workspaceId: WORKSPACE_ID,
          customerId: existingCustomer.id,
          customerName:
            clampString(existingCustomer.name, FIELD_LIMITS.customerName) || safeCustomerName,
          type: 'udhari',
          amount: due,
          paymentMode: 'Credit',
          invoiceId,
          invoiceNumber,
          notes: clampString(
            safeAmountPaid > 0
              ? `Bill ${invoiceNumber} (Paid Rs ${safeAmountPaid.toFixed(2)} now)`
              : `Bill ${invoiceNumber}`,
            FIELD_LIMITS.notes
          ),
          recordedBy: actorUid,
          recordedByName: safeCashierName,
          createdAt: serverTimestamp(),
        });
      } catch (txErr) {
        console.warn(`Customer transaction sync skipped for customer_transactions/${ctxId}:`, txErr);
      }
    }
  } else if (shouldCreateNewCustomer && resolvedCustomerId) {
    let customerCreated = false;
    try {
      await setDoc(doc(db, 'customers', resolvedCustomerId), {
        workspaceId: WORKSPACE_ID,
        name: safeCustomerName,
        phone: safeCustomerPhone,
        address: '',
        balanceDue: due,
        totalBilled: safeGrandTotal,
        totalPaid: safeAmountPaid,
        notes: '',
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      customerCreated = true;
    } catch (custErr) {
      console.warn(`New Udhari customer creation skipped for customers/${resolvedCustomerId}:`, custErr);
    }

    if (customerCreated && due > 0.01) {
      const ctxId = generateSafeId('ctx');
      try {
        await setDoc(doc(db, 'customer_transactions', ctxId), {
          workspaceId: WORKSPACE_ID,
          customerId: resolvedCustomerId,
          customerName: safeCustomerName,
          type: 'udhari',
          amount: due,
          paymentMode: 'Credit',
          invoiceId,
          invoiceNumber,
          notes: clampString(
            safeAmountPaid > 0
              ? `Bill ${invoiceNumber} (Paid Rs ${safeAmountPaid.toFixed(2)} now)`
              : `Bill ${invoiceNumber}`,
            FIELD_LIMITS.notes
          ),
          recordedBy: actorUid,
          recordedByName: safeCashierName,
          createdAt: serverTimestamp(),
        });
      } catch (txErr) {
        console.warn(`Customer transaction sync skipped for customer_transactions/${ctxId}:`, txErr);
      }
    }
  }

  context.onAuditLog?.(invoiceId, invoiceNumber, safeCustomerName, safeGrandTotal);

  return {
    id: invoiceId,
    workspaceId: WORKSPACE_ID,
    invoiceNumber,
    docType,
    taxSupplyType,
    invoiceTheme,
    customerId: clampString(resolvedCustomerId, FIELD_LIMITS.id),
    customerName: safeCustomerName,
    customerPhone: safeCustomerPhone,
    customerGstin: safeCustomerGstin,
    paymentMode,
    status,
    items: sanitizedItems,
    subtotal: safeSubtotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal: safeTaxTotal,
    discount: safeDiscount,
    grandTotal: safeGrandTotal,
    amountPaid: safeAmountPaid,
    notes: safeNotes,
    cashierId: actorUid,
    cashierName: safeCashierName,
    createdAt: null,
    updatedAt: null,
  };
}

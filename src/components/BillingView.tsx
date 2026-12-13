import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BookUser,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Keyboard,
  Mail,
  MessageSquare,
  Minus,
  Plus,
  Printer,
  QrCode,
  ScanBarcode,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  Customer,
  Invoice,
  InvoiceDocType,
  InvoiceItem,
  InvoiceStatus,
  InvoiceTheme,
  PaymentMode,
  Product,
  RolePermissions,
  TaxSupplyType,
  WorkspaceSettings,
} from '../types';
import { FIELD_LIMITS } from '../types';
import {
  clampNumber,
  clampString,
  formatCurrency,
  formatDateTime,
} from '../utils/format';
import {
  formatBilledPackEquivalence,
  formatQtyClean,
  getProductDualUnits,
  toPrimaryStockQty,
} from '../utils/units';
import {
  exportInvoicePdf,
  exportSalesExcel,
  exportSalesReportPdf,
} from '../utils/exportReports';
import {
  printThermalViaIframe,
  resolveReceiptQrInfo,
  type ThermalPrinterConfig,
} from '../utils/thermalPrint';
import { generateQrDataUrl, getCachedQrDataUrl } from '../utils/qrCode';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { AddBillItemPage, type BillCartLine } from './AddBillItemPage';
import { DesktopPosView } from './DesktopPosView';
import {
  buildEmailHref,
  buildInvoiceShareText,
  buildSmsHref,
  buildWhatsAppHref,
} from '../utils/shareUtils';

interface BillingViewProps {
  products: Product[];
  invoices: Invoice[];
  customers: Customer[];
  preselectedCustomer: Customer | null;
  onClearPreselectedCustomer: () => void;
  settings: WorkspaceSettings;
  thermalConfig: ThermalPrinterConfig;
  permissions: RolePermissions;
  onThermalPreview: (invoice: Invoice) => void;
  onCreateInvoice: (payload: {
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
  }) => Promise<Invoice>;
  onQuickCreateCustomer: (payload: {
    name: string;
    phone: string;
    address: string;
    openingBalance: number;
    notes: string;
  }) => Promise<Customer | null>;
  onMarkInvoicePaid: (invoice: Invoice, mode: PaymentMode) => Promise<void>;
  onCancelInvoice: (invoice: Invoice) => Promise<void>;
  onDeleteInvoice: (invoiceId: string) => Promise<void>;
}

export function BillingView({
  products,
  invoices,
  customers,
  preselectedCustomer,
  onClearPreselectedCustomer,
  settings,
  thermalConfig,
  permissions,
  onThermalPreview,
  onCreateInvoice,
  onQuickCreateCustomer,
  onMarkInvoicePaid,
  onCancelInvoice,
  onDeleteInvoice,
}: BillingViewProps) {
  const [activeTab, setActiveTab] = useState<'desktop_pos' | 'pos' | 'history'>(() => {
    if (!permissions.canCreateInvoice) return 'history';
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) return 'desktop_pos';
    return 'pos';
  });
  const [addItemPageOpen, setAddItemPageOpen] = useState(false);

  const [quickScanInput, setQuickScanInput] = useState('');
  const [cart, setCart] = useState<BillCartLine[]>([]);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [docType, setDocType] = useState<InvoiceDocType>('gst_invoice');
  const [taxSupplyType, setTaxSupplyType] = useState<TaxSupplyType>('intrastate');
  const [invoiceTheme, setInvoiceTheme] = useState<InvoiceTheme>(
    settings.invoiceTheme || 'classic'
  );
  const [saveNewUdhariCustomer, setSaveNewUdhariCustomer] = useState(true);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [creditPaidNowInput, setCreditPaidNowInput] = useState('0');
  const [discountInput, setDiscountInput] = useState('0');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );
  const [completedInvoice, setCompletedInvoice] = useState<Invoice | null>(null);

  // History filters
  const [historyQuery, setHistoryQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | null>(null);

  // Quick Add New Customer modal (accessible directly during billing)
  const [newCustomerModalOpen, setNewCustomerModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustOpening, setNewCustOpening] = useState('0');
  const [newCustNotes, setNewCustNotes] = useState('');
  const [savingNewCustomer, setSavingNewCustomer] = useState(false);
  const [newCustError, setNewCustError] = useState<string | null>(null);

  // Pre-fill customer when user clicks "Bill Customer" from Customers (Udhari) tab
  useEffect(() => {
    if (!preselectedCustomer) return;
    setActiveTab((prev) =>
      prev === 'desktop_pos' || (typeof window !== 'undefined' && window.innerWidth >= 1024)
        ? 'desktop_pos'
        : 'pos'
    );
    setAddItemPageOpen(false);
    setSelectedCustomerId(preselectedCustomer.id);
    setCustomerName(preselectedCustomer.name);
    setCustomerPhone(preselectedCustomer.phone);
    setPaymentMode('Credit');
    setCreditPaidNowInput('0');
    onClearPreselectedCustomer();
  }, [preselectedCustomer, onClearPreselectedCustomer]);

  const selectedCustomerObj = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  // Detect whether typed customer name/phone matches saved customers or is new
  const customerMatchInfo = useMemo(() => {
    if (selectedCustomerId) {
      return { suggestions: [] as Customer[], isUnlistedNewName: false };
    }
    const rawName = customerName.trim();
    const rawPhone = customerPhone.trim();
    const lowerName = rawName.toLowerCase();
    const lowerPhone = rawPhone.toLowerCase();
    const isWalkIn = !rawName || lowerName === 'walk-in customer';

    if (isWalkIn && !rawPhone) {
      return { suggestions: [] as Customer[], isUnlistedNewName: false };
    }

    const suggestions = customers
      .filter((c) => {
        const nameMatch = !isWalkIn && c.name.toLowerCase().includes(lowerName);
        const phoneMatch = Boolean(lowerPhone) && c.phone.toLowerCase().includes(lowerPhone);
        return nameMatch || phoneMatch;
      })
      .slice(0, 4);

    const exactMatch = customers.some(
      (c) =>
        (!isWalkIn && c.name.trim().toLowerCase() === lowerName) ||
        (Boolean(lowerPhone) && c.phone.trim().toLowerCase() === lowerPhone)
    );

    return {
      suggestions,
      isUnlistedNewName: !isWalkIn && !exactMatch,
    };
  }, [customers, selectedCustomerId, customerName, customerPhone]);

  const isNonGstDoc = docType === 'non_gst_invoice' || docType === 'delivery_challan';

  const cartSummary = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    const items: (InvoiceItem & {
      unitMode: 'primary' | 'secondary';
      product: Product;
    })[] = cart.map((entry) => {
      const live = products.find((p) => p.id === entry.product.id) || entry.product;
      const base = clampNumber(entry.unitPrice * entry.qty);
      const effectiveGst = isNonGstDoc ? 0 : clampNumber(live.gstRate, 0, 28);
      const lineTax = clampNumber((base * effectiveGst) / 100);
      const cgstAmount = taxSupplyType === 'intrastate' ? clampNumber(lineTax / 2) : 0;
      const sgstAmount = taxSupplyType === 'intrastate' ? clampNumber(lineTax - cgstAmount) : 0;
      const igstAmount = taxSupplyType === 'interstate' ? lineTax : 0;
      const lineTotal = clampNumber(base + lineTax);
      const stockDeductionQty = toPrimaryStockQty(entry.qty, entry.unitMode, live);
      const packInfo = clampString(
        formatBilledPackEquivalence(entry.qty, entry.unitMode, live),
        FIELD_LIMITS.packInfo
      );
      subtotal += base;
      taxTotal += lineTax;
      cgstTotal += cgstAmount;
      sgstTotal += sgstAmount;
      igstTotal += igstAmount;
      return {
        product: live,
        unitMode: entry.unitMode,
        productId: live.id,
        sku: clampString(live.sku, FIELD_LIMITS.sku),
        ...(live.hsnCode ? { hsnCode: clampString(live.hsnCode, FIELD_LIMITS.hsnCode) } : {}),
        name: clampString(live.name, FIELD_LIMITS.productName),
        unit: clampString(entry.unit, FIELD_LIMITS.unit),
        qty: entry.qty,
        ...(live.mrp ? { mrp: clampNumber(live.mrp) } : {}),
        unitPrice: clampNumber(entry.unitPrice),
        gstRate: effectiveGst,
        cgstAmount,
        sgstAmount,
        igstAmount,
        lineTax,
        lineTotal,
        stockDeductionQty,
        costPriceSnapshot: clampNumber(live.costPrice),
        ...(packInfo ? { packInfo } : {}),
      };
    });

    const rawDiscount = clampNumber(parseFloat(discountInput) || 0, 0, subtotal + taxTotal);
    const grandTotal = clampNumber(Math.max(0, subtotal + taxTotal - rawDiscount));
    const creditPaidNow =
      paymentMode === 'Credit'
        ? clampNumber(parseFloat(creditPaidNowInput) || 0, 0, grandTotal)
        : grandTotal;
    const udhariAdded = clampNumber(Math.max(0, grandTotal - creditPaidNow));

    return {
      items,
      subtotal: clampNumber(subtotal),
      cgstTotal: clampNumber(cgstTotal),
      sgstTotal: clampNumber(sgstTotal),
      igstTotal: clampNumber(igstTotal),
      taxTotal: clampNumber(taxTotal),
      discount: rawDiscount,
      grandTotal,
      creditPaidNow,
      udhariAdded,
    };
  }, [cart, products, discountInput, paymentMode, creditPaidNowInput, isNonGstDoc, taxSupplyType]);

  // Inline BillBook Cart Handlers (shared between Bill Screen & Add Items List)
  const addProductToBill = (product: Product): { ok: boolean; message: string } => {
    const live = products.find((p) => p.id === product.id) || product;
    const info = getProductDualUnits(live);

    if (live.stockQty <= 0) {
      const msg = `${live.name} is out of stock.`;
      setFeedback({ type: 'error', text: msg });
      return { ok: false, message: msg };
    }

    const existing = cart.find((line) => line.product.id === live.id);
    if (existing) {
      const nextQty = clampNumber(existing.qty + 1, 0);
      const maxInUnit =
        existing.unitMode === 'secondary' && info.hasDualUnit
          ? clampNumber(live.stockQty * info.conversionRate, 0)
          : clampNumber(live.stockQty, 0);

      if (nextQty > maxInUnit + 0.0005) {
        const msg = `Only ${formatQtyClean(maxInUnit)} ${existing.unit} available for ${live.name}.`;
        setFeedback({ type: 'error', text: msg });
        return { ok: false, message: msg };
      }

      setCart((prev) =>
        prev.map((line) =>
          line.product.id === live.id ? { ...line, product: live, qty: nextQty } : line
        )
      );
      setQtyDrafts((prev) => ({ ...prev, [live.id]: formatQtyClean(nextQty) }));
      const msg = `Updated ${live.name}: ${formatQtyClean(nextQty)} ${existing.unit}`;
      setFeedback({ type: 'success', text: msg });
      return { ok: true, message: msg };
    }

    if (cart.length >= FIELD_LIMITS.maxInvoiceItems) {
      const msg = `Maximum ${FIELD_LIMITS.maxInvoiceItems} distinct items allowed per bill.`;
      setFeedback({ type: 'error', text: msg });
      return { ok: false, message: msg };
    }

    const initialQty = live.stockQty < 1 ? clampNumber(live.stockQty, 0.01) : 1;
    const newLine: BillCartLine = {
      product: live,
      unitMode: 'primary',
      unit: info.primaryUnit,
      qty: initialQty,
      unitPrice: info.primaryRate,
    };

    setCart((prev) => [...prev, newLine]);
    setQtyDrafts((prev) => ({ ...prev, [live.id]: formatQtyClean(initialQty) }));
    setRateDrafts((prev) => ({ ...prev, [live.id]: String(info.primaryRate) }));
    setFeedback(null);
    return {
      ok: true,
      message: `Added ${live.name} (${formatQtyClean(initialQty)} ${info.primaryUnit})`,
    };
  };

  const removeProductFromBill = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
    setQtyDrafts((prev) => {
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
    setRateDrafts((prev) => {
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
  };

  const stepProductQty = (productId: string, delta: number) => {
    setFeedback(null);
    const entry = cart.find((c) => c.product.id === productId);
    if (!entry) return;

    const live = products.find((p) => p.id === productId) || entry.product;
    const info = getProductDualUnits(live);
    const nextQty = clampNumber(entry.qty + delta, 0);

    if (nextQty <= 0) {
      removeProductFromBill(productId);
      return;
    }

    const maxInUnit =
      entry.unitMode === 'secondary' && info.hasDualUnit
        ? clampNumber(live.stockQty * info.conversionRate, 0)
        : clampNumber(live.stockQty, 0);

    if (nextQty > maxInUnit + 0.0005) {
      setFeedback({
        type: 'error',
        text: `Stock limit reached (${formatQtyClean(maxInUnit)} ${entry.unit}) for ${live.name}.`,
      });
      return;
    }

    setCart((prev) =>
      prev.map((line) =>
        line.product.id === productId ? { ...line, product: live, qty: nextQty } : line
      )
    );
    setQtyDrafts((prev) => ({ ...prev, [productId]: formatQtyClean(nextQty) }));
  };

  const handleDirectQtyChange = (productId: string, rawVal: string) => {
    setQtyDrafts((prev) => ({ ...prev, [productId]: rawVal }));
    if (rawVal.trim() === '') return;

    const parsed = parseFloat(rawVal);
    if (!Number.isFinite(parsed) || parsed <= 0) return;

    const entry = cart.find((c) => c.product.id === productId);
    if (!entry) return;
    const live = products.find((p) => p.id === productId) || entry.product;
    const info = getProductDualUnits(live);
    const maxInUnit =
      entry.unitMode === 'secondary' && info.hasDualUnit
        ? clampNumber(live.stockQty * info.conversionRate, 0)
        : clampNumber(live.stockQty, 0);

    if (parsed > maxInUnit + 0.0005) {
      setFeedback({
        type: 'error',
        text: `Only ${formatQtyClean(maxInUnit)} ${entry.unit} available for ${live.name}.`,
      });
      const capped = clampNumber(maxInUnit, 0.01);
      setCart((prev) =>
        prev.map((line) =>
          line.product.id === productId ? { ...line, product: live, qty: capped } : line
        )
      );
      setQtyDrafts((prev) => ({ ...prev, [productId]: formatQtyClean(capped) }));
      return;
    }

    setFeedback(null);
    const cleanQty = clampNumber(parsed, 0.01);
    setCart((prev) =>
      prev.map((line) =>
        line.product.id === productId ? { ...line, product: live, qty: cleanQty } : line
      )
    );
  };

  const handleDirectQtyBlur = (productId: string) => {
    const entry = cart.find((c) => c.product.id === productId);
    if (!entry) return;
    setQtyDrafts((prev) => ({ ...prev, [productId]: formatQtyClean(entry.qty) }));
  };

  const handleDirectRateChange = (productId: string, rawVal: string) => {
    setRateDrafts((prev) => ({ ...prev, [productId]: rawVal }));
    if (rawVal.trim() === '') return;

    const parsed = parseFloat(rawVal);
    if (!Number.isFinite(parsed) || parsed < 0) return;

    const cleanRate = clampNumber(parsed, 0);
    setCart((prev) =>
      prev.map((line) =>
        line.product.id === productId ? { ...line, unitPrice: cleanRate } : line
      )
    );
  };

  const handleDirectRateBlur = (productId: string) => {
    const entry = cart.find((c) => c.product.id === productId);
    if (!entry) return;
    setRateDrafts((prev) => ({ ...prev, [productId]: String(entry.unitPrice) }));
  };

  const handleSwitchUnit = (productId: string, nextMode: 'primary' | 'secondary') => {
    const entry = cart.find((c) => c.product.id === productId);
    if (!entry || entry.unitMode === nextMode) return;

    const live = products.find((p) => p.id === productId) || entry.product;
    const info = getProductDualUnits(live);
    if (nextMode === 'secondary' && !info.hasDualUnit) return;

    const nextUnit = nextMode === 'secondary' ? info.secondaryUnit : info.primaryUnit;
    const nextRate = nextMode === 'secondary' ? info.secondaryRate : info.primaryRate;
    const maxInUnit =
      nextMode === 'secondary'
        ? clampNumber(live.stockQty * info.conversionRate, 0)
        : clampNumber(live.stockQty, 0);

    let nextQty = entry.qty;
    if (nextQty > maxInUnit + 0.0005) {
      nextQty = clampNumber(Math.min(maxInUnit, 1 > maxInUnit ? maxInUnit : 1), 0.01);
      setFeedback({
        type: 'error',
        text: `Adjusted ${live.name} quantity to ${formatQtyClean(nextQty)} ${nextUnit} (available stock: ${formatQtyClean(maxInUnit)} ${nextUnit}).`,
      });
    } else {
      setFeedback(null);
    }

    setCart((prev) =>
      prev.map((line) =>
        line.product.id === productId
          ? {
              ...line,
              product: live,
              unitMode: nextMode,
              unit: nextUnit,
              qty: nextQty,
              unitPrice: nextRate,
            }
          : line
      )
    );
    setQtyDrafts((prev) => ({ ...prev, [productId]: formatQtyClean(nextQty) }));
    setRateDrafts((prev) => ({ ...prev, [productId]: String(nextRate) }));
  };

  const handleBarcodeLookupAndAdd = (rawCode: string): { ok: boolean; message: string } => {
    const clean = rawCode.trim().toLowerCase();
    if (!clean) return { ok: false, message: 'Empty barcode.' };

    const match = products.find(
      (p) =>
        p.isActive &&
        ((p.barcode && p.barcode.trim().toLowerCase() === clean) ||
          p.sku.trim().toLowerCase() === clean)
    );

    if (!match) {
      const msg = `No product found with barcode / SKU "${rawCode.trim()}". Link it in Stock Inventory first.`;
      setFeedback({ type: 'error', text: msg });
      return { ok: false, message: msg };
    }

    const res = addProductToBill(match);
    if (res.ok) {
      setFeedback({ type: 'success', text: `Scanned & added: ${res.message}` });
    }
    return res;
  };

  const handleQuickScanKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const raw = quickScanInput.trim();
    if (!raw) return;
    e.preventDefault();
    const res = handleBarcodeLookupAndAdd(raw);
    if (res.ok) {
      setQuickScanInput('');
    }
  };

  const openNewCustomerModal = (prefillName?: string, prefillPhone?: string) => {
    const candidateName = (prefillName ?? customerName).trim();
    const safePrefill =
      candidateName.toLowerCase() === 'walk-in customer' ? '' : candidateName;
    setNewCustName(safePrefill);
    setNewCustPhone((prefillPhone ?? customerPhone).trim());
    setNewCustAddress('');
    setNewCustOpening('0');
    setNewCustNotes('');
    setNewCustError(null);
    setNewCustomerModalOpen(true);
  };

  const handleSaveNewCustomerFromBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = clampString(newCustName, FIELD_LIMITS.customerName);
    if (!cleanName) {
      setNewCustError('Please enter the customer name.');
      return;
    }
    setSavingNewCustomer(true);
    setNewCustError(null);
    try {
      const created = await onQuickCreateCustomer({
        name: cleanName,
        phone: clampString(newCustPhone, FIELD_LIMITS.phone),
        address: clampString(newCustAddress, FIELD_LIMITS.address),
        openingBalance: clampNumber(parseFloat(newCustOpening) || 0, 0),
        notes: clampString(newCustNotes, FIELD_LIMITS.notes),
      });
      if (created) {
        setSelectedCustomerId(created.id);
        setCustomerName(created.name);
        setCustomerPhone(created.phone);
        setNewCustomerModalOpen(false);
        setFeedback({
          type: 'success',
          text: `Customer "${created.name}" added to your customer list and selected for this bill.`,
        });
      }
    } catch (err) {
      setNewCustError(
        err instanceof Error ? err.message : 'Unable to save new customer. Please try again.'
      );
    } finally {
      setSavingNewCustomer(false);
    }
  };

  const handleSelectCustomer = (custId: string) => {
    if (custId === '__create_new__') {
      openNewCustomerModal();
      return;
    }
    setSelectedCustomerId(custId);
    if (!custId) {
      setCustomerName('Walk-in Customer');
      setCustomerPhone('');
      return;
    }
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canCreateInvoice) return;
    if (cartSummary.items.length === 0) {
      setFeedback({ type: 'error', text: 'Add at least one product to generate a bill.' });
      return;
    }

    const requiredByProduct = new Map<string, { qty: number; name: string }>();
    for (const item of cartSummary.items) {
      const deduct = item.stockDeductionQty ?? item.qty;
      const prev = requiredByProduct.get(item.productId);
      requiredByProduct.set(item.productId, {
        qty: clampNumber((prev?.qty || 0) + deduct, 0),
        name: item.name,
      });
    }

    for (const [productId, req] of requiredByProduct.entries()) {
      const live = products.find((p) => p.id === productId);
      if (!live || live.stockQty + 0.0005 < req.qty) {
        setFeedback({
          type: 'error',
          text: `Insufficient stock for ${req.name}. Available: ${formatQtyClean(
            live?.stockQty ?? 0
          )} ${live?.unit ?? ''}.`,
        });
        return;
      }
    }

    const cleanName = clampString(customerName || 'Walk-in Customer', FIELD_LIMITS.customerName);
    const isCredit = paymentMode === 'Credit';
    const amountPaid = isCredit ? cartSummary.creditPaidNow : cartSummary.grandTotal;
    const due = Math.max(0, cartSummary.grandTotal - amountPaid);

    if (
      isCredit &&
      due > 0.01 &&
      !selectedCustomerId &&
      cleanName.toLowerCase() === 'walk-in customer'
    ) {
      setFeedback({
        type: 'error',
        text: 'Please select an existing customer or enter the customer name for an Udhari (Credit) bill.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const cleanItems: InvoiceItem[] = cartSummary.items.map(
        ({ product: _prod, unitMode: _um, ...rest }) => rest
      );

      const created = await onCreateInvoice({
        docType,
        taxSupplyType,
        invoiceTheme,
        customerId: selectedCustomerId || undefined,
        saveNewUdhariCustomer:
          !selectedCustomerId && isCredit && due > 0.01 && saveNewUdhariCustomer,
        customerName: cleanName,
        customerPhone: clampString(customerPhone, FIELD_LIMITS.phone),
        customerGstin: clampString(customerGstin.toUpperCase(), FIELD_LIMITS.gstin),
        paymentMode,
        status: due > 0.01 ? 'pending' : 'paid',
        items: cleanItems,
        subtotal: cartSummary.subtotal,
        cgstTotal: cartSummary.cgstTotal,
        sgstTotal: cartSummary.sgstTotal,
        igstTotal: cartSummary.igstTotal,
        taxTotal: cartSummary.taxTotal,
        discount: cartSummary.discount,
        grandTotal: cartSummary.grandTotal,
        amountPaid,
        notes: clampString(notes, FIELD_LIMITS.notes),
      });

      setCart([]);
      setQtyDrafts({});
      setRateDrafts({});
      setSelectedCustomerId('');
      setCustomerName('Walk-in Customer');
      setCustomerPhone('');
      setCustomerGstin('');
      setCreditPaidNowInput('0');
      setDiscountInput('0');
      setNotes('');
      setPaymentMode('Cash');
      setCompletedInvoice(created);
      if (thermalConfig.autoPrintOnCheckout) {
        void printThermalViaIframe(created, settings, thermalConfig);
      }
      setFeedback({
        type: 'success',
        text:
          due > 0.01
            ? `Bill ${created.invoiceNumber} saved, stock updated & ${formatCurrency(due)} recorded in Udhari ledger.`
            : `Bill ${created.invoiceNumber} created and stock updated.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to complete invoice.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.toLowerCase().includes(q) ||
        inv.paymentMode.toLowerCase().includes(q)
      );
    });
  }, [invoices, historyQuery, statusFilter]);

  // Dedicated Full-Page BillBook Inline Item Selection List
  if (addItemPageOpen && permissions.canCreateInvoice) {
    return (
      <AddBillItemPage
        products={products}
        cart={cart}
        qtyDrafts={qtyDrafts}
        rateDrafts={rateDrafts}
        currentBillTotal={cartSummary.grandTotal}
        onAddProduct={addProductToBill}
        onStepQty={stepProductQty}
        onDirectQtyChange={handleDirectQtyChange}
        onDirectQtyBlur={handleDirectQtyBlur}
        onDirectRateChange={handleDirectRateChange}
        onDirectRateBlur={handleDirectRateBlur}
        onSwitchUnit={handleSwitchUnit}
        onRemoveProduct={removeProductFromBill}
        onBack={() => setAddItemPageOpen(false)}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Mode Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
          {permissions.canCreateInvoice && (
            <button
              type="button"
              onClick={() => setActiveTab('desktop_pos')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'desktop_pos'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              Desktop POS
            </button>
          )}
          {permissions.canCreateInvoice && (
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'pos'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Standard Bill
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Invoice History ({invoices.length})
          </button>
        </div>

        {activeTab === 'pos' && permissions.canCreateInvoice && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAddItemPageOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Items
            </button>
            <button
              type="button"
              onClick={() => setBarcodeScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <ScanBarcode className="w-4 h-4" />
              Scan Barcode
            </button>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportSalesReportPdf(filteredHistory, settings, 'Filtered Invoices')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={() => exportSalesExcel(filteredHistory)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-lg text-sm border ${
            feedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {activeTab === 'desktop_pos' && permissions.canCreateInvoice ? (
        <DesktopPosView
          products={products}
          customers={customers}
          settings={settings}
          thermalConfig={thermalConfig}
          permissions={permissions}
          cart={cart}
          qtyDrafts={qtyDrafts}
          rateDrafts={rateDrafts}
          selectedCustomerId={selectedCustomerId}
          customerName={customerName}
          customerPhone={customerPhone}
          customerGstin={customerGstin}
          docType={docType}
          taxSupplyType={taxSupplyType}
          invoiceTheme={invoiceTheme}
          paymentMode={paymentMode}
          discountInput={discountInput}
          creditPaidNowInput={creditPaidNowInput}
          notes={notes}
          saveNewUdhariCustomer={saveNewUdhariCustomer}
          onAddProduct={addProductToBill}
          onStepQty={stepProductQty}
          onDirectQtyChange={handleDirectQtyChange}
          onDirectQtyBlur={handleDirectQtyBlur}
          onDirectRateChange={handleDirectRateChange}
          onDirectRateBlur={handleDirectRateBlur}
          onSwitchUnit={handleSwitchUnit}
          onRemoveProduct={removeProductFromBill}
          onClearCart={() => {
            setCart([]);
            setQtyDrafts({});
            setRateDrafts({});
          }}
          onRestoreHeldCart={(held) => {
            setCart(held.cart);
            setQtyDrafts({});
            setRateDrafts({});
            setSelectedCustomerId(held.selectedCustomerId);
            setCustomerName(held.customerName);
            setCustomerPhone(held.customerPhone);
            setCustomerGstin(held.customerGstin);
            setDocType(held.docType);
            setTaxSupplyType(held.taxSupplyType);
            setPaymentMode(held.paymentMode);
            setDiscountInput(held.discountInput);
            setNotes(held.notes);
          }}
          onSelectCustomer={handleSelectCustomer}
          onCustomerNameChange={(val) => {
            setCustomerName(val);
            if (selectedCustomerId) setSelectedCustomerId('');
          }}
          onCustomerPhoneChange={setCustomerPhone}
          onCustomerGstinChange={setCustomerGstin}
          onDocTypeChange={setDocType}
          onTaxSupplyTypeChange={setTaxSupplyType}
          onPaymentModeChange={setPaymentMode}
          onDiscountChange={setDiscountInput}
          onCreditPaidNowChange={setCreditPaidNowInput}
          onNotesChange={setNotes}
          onSaveNewUdhariCustomerChange={setSaveNewUdhariCustomer}
          onOpenNewCustomerModal={openNewCustomerModal}
          onOpenBarcodeScanner={() => setBarcodeScannerOpen(true)}
          onThermalPreview={onThermalPreview}
          onCreateInvoice={onCreateInvoice}
          onResetAfterBill={() => {
            setCart([]);
            setQtyDrafts({});
            setRateDrafts({});
            setSelectedCustomerId('');
            setCustomerName('Walk-in Customer');
            setCustomerPhone('');
            setCustomerGstin('');
            setCreditPaidNowInput('0');
            setDiscountInput('0');
            setNotes('');
            setPaymentMode('Cash');
          }}
        />
      ) : activeTab === 'pos' && permissions.canCreateInvoice ? (
        <form onSubmit={handleCheckout} className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left 8 Cols: Party Details + Full BillBook Inline Items Table */}
          <div className="xl:col-span-8 space-y-5">
            {/* Party / Customer Details */}
            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <BookUser className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                  Party / Customer Details
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedCustomerObj && (
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums ${
                        selectedCustomerObj.balanceDue > 0.01
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      Previous Balance Due: {formatCurrency(selectedCustomerObj.balanceDue)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => openNewCustomerModal()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 hover:bg-brand-100 dark:hover:bg-brand-900/60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    New Customer
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Saved Customer (Udhari)
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                  >
                    <option value="">Walk-in / Type Name</option>
                    <option value="__create_new__">+ Create New Customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.phone ? ` (${c.phone})` : ''}
                        {c.balanceDue > 0.01 ? ` · Due ${formatCurrency(c.balanceDue)}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.customerName}
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (selectedCustomerId) setSelectedCustomerId('');
                    }}
                    placeholder="Type customer name..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Phone (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.phone}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              {/* Matching saved customers OR instant "Not found -> Create New Customer" prompt */}
              {!selectedCustomerId &&
                (customerMatchInfo.suggestions.length > 0 ||
                  customerMatchInfo.isUnlistedNewName) && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    {customerMatchInfo.suggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                          Matching saved:
                        </span>
                        {customerMatchInfo.suggestions.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleSelectCustomer(c.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-brand-500 text-slate-800 dark:text-slate-200 rounded-md transition-colors cursor-pointer"
                          >
                            <span>{c.name}</span>
                            {c.phone && (
                              <span className="text-[11px] text-slate-500">({c.phone})</span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                    {customerMatchInfo.isUnlistedNewName && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-600 dark:text-slate-300">
                          <strong className="text-slate-900 dark:text-white">
                            &ldquo;{customerName.trim()}&rdquo;
                          </strong>{' '}
                          is not in your saved customer list yet.
                        </span>
                        <button
                          type="button"
                          onClick={() => openNewCustomerModal(customerName, customerPhone)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Save as New Customer
                        </button>
                      </div>
                    )}
                  </div>
                )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Document Type
                  </label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as InvoiceDocType)}
                    className="w-full px-2.5 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="gst_invoice">GST Sale Invoice</option>
                    <option value="non_gst_invoice">Non-GST Bill</option>
                    <option value="pos_receipt">POS Receipt</option>
                    <option value="delivery_challan">Delivery Challan</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Tax Supply
                  </label>
                  <select
                    disabled={isNonGstDoc}
                    value={taxSupplyType}
                    onChange={(e) => setTaxSupplyType(e.target.value as TaxSupplyType)}
                    className="w-full px-2.5 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  >
                    <option value="intrastate">CGST + SGST (Local)</option>
                    <option value="interstate">IGST (Interstate)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    PDF Theme
                  </label>
                  <select
                    value={invoiceTheme}
                    onChange={(e) => setInvoiceTheme(e.target.value as InvoiceTheme)}
                    className="w-full px-2.5 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="classic">Classic Dark</option>
                    <option value="modern">Modern Blue</option>
                    <option value="minimal">Minimal Clean</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Customer GSTIN (B2B)
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.gstin}
                    value={customerGstin}
                    onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                    placeholder="Optional 15-char"
                    className="w-full px-2.5 py-2 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            {/* BillBook Inline Items Table */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Billed Items ({cart.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Edit unit, quantity &amp; selling rate directly inside each row
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <ScanBarcode className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={quickScanInput}
                      onChange={(e) => setQuickScanInput(e.target.value)}
                      onKeyDown={handleQuickScanKeyDown}
                      placeholder="Barcode / SKU + Enter"
                      className="w-44 sm:w-48 pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddItemPageOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Items
                  </button>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCart([]);
                        setQtyDrafts({});
                        setRateDrafts({});
                      }}
                      className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline px-1.5 cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
              </div>

              {cart.length === 0 ? (
                <div className="py-16 px-4 text-center space-y-3">
                  <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      No items in this bill yet
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click &ldquo;Add Items&rdquo; to open the item list and enter quantity &amp;
                      rate inline.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setAddItemPageOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add Items
                    </button>
                    <button
                      type="button"
                      onClick={() => setBarcodeScannerOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                    >
                      <ScanBarcode className="w-4 h-4" />
                      Scan Barcode
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop Table Header */}
                  <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <div className="col-span-4">Item</div>
                    <div className="col-span-2 text-center">Unit</div>
                    <div className="col-span-2 text-center">Qty</div>
                    <div className="col-span-2 text-right">Rate (₹)</div>
                    <div className="col-span-2 text-right">Amount</div>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {cartSummary.items.map((item, idx) => {
                      const info = getProductDualUnits(item.product);
                      const qtyDraft = qtyDrafts[item.productId] ?? formatQtyClean(item.qty);
                      const rateDraft = rateDrafts[item.productId] ?? String(item.unitPrice);

                      return (
                        <div key={item.productId} className="px-4 py-3">
                          {/* Desktop Inline Row */}
                          <div className="hidden md:grid md:grid-cols-12 gap-3 items-center">
                            <div className="col-span-4 min-w-0">
                              <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                                <span className="font-mono text-xs text-slate-400 mr-1.5">
                                  {idx + 1}.
                                </span>
                                {item.name}
                              </p>
                              {item.packInfo && (
                                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                  {item.packInfo}
                                </p>
                              )}
                            </div>

                            <div className="col-span-2 flex justify-center">
                              {info.hasDualUnit ? (
                                <div className="inline-flex p-0.5 bg-slate-200/80 dark:bg-slate-800 rounded-md">
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchUnit(item.productId, 'primary')}
                                    className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                                      item.unitMode === 'primary'
                                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {info.primaryUnit}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchUnit(item.productId, 'secondary')}
                                    className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                                      item.unitMode === 'secondary'
                                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {info.secondaryUnit}
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {item.unit}
                                </span>
                              )}
                            </div>

                            <div className="col-span-2 flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => stepProductQty(item.productId, -1)}
                                aria-label={`Decrease quantity for ${item.name}`}
                                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0.01"
                                step="any"
                                value={qtyDraft}
                                onChange={(e) =>
                                  handleDirectQtyChange(item.productId, e.target.value)
                                }
                                onBlur={() => handleDirectQtyBlur(item.productId)}
                                onFocus={(e) => e.currentTarget.select()}
                                aria-label={`Quantity for ${item.name}`}
                                className="w-16 px-1.5 py-1 text-center font-mono text-sm font-bold tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-brand-600"
                              />
                              <button
                                type="button"
                                onClick={() => stepProductQty(item.productId, 1)}
                                aria-label={`Increase quantity for ${item.name}`}
                                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            <div className="col-span-2 flex items-center justify-end gap-1">
                              <span className="text-xs text-slate-500 dark:text-slate-400">₹</span>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="0.01"
                                value={rateDraft}
                                onChange={(e) =>
                                  handleDirectRateChange(item.productId, e.target.value)
                                }
                                onBlur={() => handleDirectRateBlur(item.productId)}
                                onFocus={(e) => e.currentTarget.select()}
                                aria-label={`Rate for ${item.name}`}
                                className="w-24 px-2 py-1 text-right font-mono text-sm font-bold tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-brand-600"
                              />
                            </div>

                            <div className="col-span-2 flex items-center justify-end gap-2">
                              <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                                {formatCurrency(item.lineTotal)}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeProductFromBill(item.productId)}
                                aria-label={`Remove ${item.name}`}
                                className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Mobile Inline Row */}
                          <div className="md:hidden space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-sm text-slate-900 dark:text-white">
                                  {idx + 1}. {item.name}
                                </p>
                                {item.packInfo && (
                                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                    {item.packInfo}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                                  {formatCurrency(item.lineTotal)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeProductFromBill(item.productId)}
                                  aria-label={`Remove ${item.name}`}
                                  className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-12 gap-2 items-end">
                              <div className="col-span-4 space-y-1">
                                <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                                  Unit
                                </span>
                                {info.hasDualUnit ? (
                                  <div className="grid grid-cols-2 p-0.5 bg-slate-200/80 dark:bg-slate-800 rounded-md">
                                    <button
                                      type="button"
                                      onClick={() => handleSwitchUnit(item.productId, 'primary')}
                                      className={`py-1 text-[11px] font-semibold rounded cursor-pointer ${
                                        item.unitMode === 'primary'
                                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                          : 'text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      {info.primaryUnit}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSwitchUnit(item.productId, 'secondary')}
                                      className={`py-1 text-[11px] font-semibold rounded cursor-pointer ${
                                        item.unitMode === 'secondary'
                                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                          : 'text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      {info.secondaryUnit}
                                    </button>
                                  </div>
                                ) : (
                                  <p className="py-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                    {item.unit}
                                  </p>
                                )}
                              </div>

                              <div className="col-span-4 space-y-1">
                                <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                                  Qty
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => stepProductQty(item.productId, -1)}
                                    className="p-1 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0.01"
                                    step="any"
                                    value={qtyDraft}
                                    onChange={(e) =>
                                      handleDirectQtyChange(item.productId, e.target.value)
                                    }
                                    onBlur={() => handleDirectQtyBlur(item.productId)}
                                    onFocus={(e) => e.currentTarget.select()}
                                    className="w-full min-w-0 px-1 py-1 text-center font-mono text-xs font-bold tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => stepProductQty(item.productId, 1)}
                                    className="p-1 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              <div className="col-span-4 space-y-1">
                                <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                                  Rate (₹)
                                </span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="0.01"
                                  value={rateDraft}
                                  onChange={(e) =>
                                    handleDirectRateChange(item.productId, e.target.value)
                                  }
                                  onBlur={() => handleDirectRateBlur(item.productId)}
                                  onFocus={(e) => e.currentTarget.select()}
                                  className="w-full px-2 py-1 text-right font-mono text-xs font-bold tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick Add More Footer Row */}
                  <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-950/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setAddItemPageOpen(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add More Items
                    </button>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      Subtotal: {formatCurrency(cartSummary.subtotal)}
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right 4 Cols: Payment Mode, Discount, Udhari & Checkout */}
          <div className="xl:col-span-4 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 xl:sticky lg:top-6">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Bill Summary &amp; Payment
            </h2>

            {/* Payment Mode */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Payment Mode
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['Cash', 'UPI', 'Card', 'Credit'] as PaymentMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMode(mode)}
                    className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      paymentMode === mode
                        ? mode === 'Credit'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {mode === 'Credit' ? 'Udhari (Credit)' : mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Udhari / Partial Payment Controls */}
            {paymentMode === 'Credit' && (
              <div className="p-3 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5 items-center">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                      Paid Now (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={cartSummary.grandTotal}
                      step="1"
                      value={creditPaidNowInput}
                      onChange={(e) => setCreditPaidNowInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-amber-300 dark:border-amber-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-amber-800 dark:text-amber-300">
                      Added to Udhari
                    </p>
                    <p className="font-mono text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                      {formatCurrency(cartSummary.udhariAdded)}
                    </p>
                  </div>
                </div>
                {!selectedCustomerId && (
                  <label className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveNewUdhariCustomer}
                      onChange={(e) => setSaveNewUdhariCustomer(e.target.checked)}
                      className="w-3.5 h-3.5 accent-amber-600 rounded"
                    />
                    Auto-add customer to Udhari section
                  </label>
                )}
              </div>
            )}

            {/* Discount & Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Discount (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Bill Note (Optional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.notes}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional remark..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                />
              </div>
            </div>

            {/* Totals Breakdown */}
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Subtotal ({cart.length} items)</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(cartSummary.subtotal)}
                </span>
              </div>
              {!isNonGstDoc && cartSummary.taxTotal > 0 && (
                taxSupplyType === 'interstate' ? (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>IGST (A4/A5 PDF)</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(cartSummary.igstTotal)}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>CGST + SGST (A4/A5 PDF)</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(cartSummary.cgstTotal)} + {formatCurrency(cartSummary.sgstTotal)}
                      </span>
                    </div>
                  </>
                )
              )}
              {cartSummary.discount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(cartSummary.discount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-base font-bold text-slate-900 dark:text-white">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(cartSummary.grandTotal)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || cart.length === 0}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {submitting
                ? 'Saving Bill & Updating Stock...'
                : paymentMode === 'Credit'
                ? `Save Udhari Bill · ${formatCurrency(cartSummary.grandTotal)}`
                : `Save & Complete Bill · ${formatCurrency(cartSummary.grandTotal)}`}
            </button>
          </div>
        </form>
      ) : (
        /* Invoice History View */
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Search invoice number, customer, phone, or mode..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
              {(['all', 'paid', 'pending', 'cancelled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              No invoices match your current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Invoice #</th>
                    <th className="py-2.5 px-2 font-medium">Customer</th>
                    <th className="py-2.5 px-2 font-medium">Payment</th>
                    <th className="py-2.5 px-2 font-medium">Status</th>
                    <th className="py-2.5 px-2 font-medium text-right">Due</th>
                    <th className="py-2.5 px-2 font-medium text-right">Total</th>
                    <th className="py-2.5 pl-2 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {filteredHistory.map((inv) => {
                    const invDue = Math.max(0, inv.grandTotal - inv.amountPaid);
                    return (
                      <tr
                        key={inv.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {inv.invoiceNumber}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDateTime(inv.createdAt)}
                          </p>
                        </td>
                        <td className="py-3 px-2">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {inv.customerName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {inv.items.length} items · By {inv.cashierName}
                          </p>
                        </td>
                        <td className="py-3 px-2 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {inv.paymentMode === 'Credit' ? 'Udhari' : inv.paymentMode}
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              inv.status === 'paid'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : inv.status === 'pending'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {inv.status === 'paid'
                              ? 'Paid'
                              : inv.status === 'pending'
                              ? 'Udhari Due'
                              : 'Cancelled'}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums text-xs text-amber-600 dark:text-amber-400 whitespace-nowrap">
                          {invDue > 0.01 ? formatCurrency(invDue) : '—'}
                        </td>
                        <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(inv.grandTotal)}
                        </td>
                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setCompletedInvoice(inv)}
                              title="View Bill & Dual QRs"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <QrCode className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onThermalPreview(inv)}
                              title={`Thermal Print (${thermalConfig.paperWidth})`}
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void exportInvoicePdf(inv, settings)}
                              title="Download PDF Receipt"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            {inv.status === 'pending' && permissions.canCreateInvoice && (
                              <button
                                type="button"
                                disabled={busyInvoiceId === inv.id}
                                onClick={async () => {
                                  setBusyInvoiceId(inv.id);
                                  try {
                                    await onMarkInvoicePaid(inv, 'UPI');
                                  } finally {
                                    setBusyInvoiceId(null);
                                  }
                                }}
                                title="Mark as Paid"
                                className="p-1.5 rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}
                            {inv.status !== 'cancelled' && permissions.canCancelInvoice && (
                              <button
                                type="button"
                                disabled={busyInvoiceId === inv.id}
                                onClick={async () => {
                                  setBusyInvoiceId(inv.id);
                                  try {
                                    await onCancelInvoice(inv);
                                  } finally {
                                    setBusyInvoiceId(null);
                                  }
                                }}
                                title="Cancel Invoice"
                                className="p-1.5 rounded-md text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            )}
                            {permissions.canDeleteInvoice && (
                              <button
                                type="button"
                                disabled={busyInvoiceId === inv.id}
                                onClick={async () => {
                                  setBusyInvoiceId(inv.id);
                                  try {
                                    await onDeleteInvoice(inv.id);
                                  } finally {
                                    setBusyInvoiceId(null);
                                  }
                                }}
                                title="Delete Invoice (Admin)"
                                className="p-1.5 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Continuous Camera Barcode Scanner for POS Counter Billing */}
      {barcodeScannerOpen && (
        <BarcodeScannerModal
          title="POS Barcode Scanner"
          subtitle="Scan product barcodes continuously to add them straight to the current bill."
          continuous
          onScan={handleBarcodeLookupAndAdd}
          onClose={() => setBarcodeScannerOpen(false)}
        />
      )}

      {/* Completed Invoice Receipt Modal */}
      {completedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 my-6">
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  Bill &amp; Stock Synced
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white font-mono">
                  {completedInvoice.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {completedInvoice.customerName} ·{' '}
                  {completedInvoice.paymentMode === 'Credit'
                    ? 'Udhari (Credit)'
                    : completedInvoice.paymentMode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletedInvoice(null)}
                aria-label="Close receipt dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border-y border-slate-200 dark:border-slate-800 py-3 space-y-1.5 text-sm max-h-48 overflow-y-auto">
              {completedInvoice.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="flex justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-slate-700 dark:text-slate-300 block truncate">
                      {item.name} × {formatQtyClean(item.qty)} {item.unit}
                    </span>
                    {item.packInfo && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {item.packInfo}
                      </span>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                    {formatCurrency(item.lineTotal)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(completedInvoice.grandTotal)}
                </span>
              </div>
              {Math.max(0, completedInvoice.grandTotal - completedInvoice.amountPaid) > 0.01 && (
                <div className="flex justify-between text-xs font-semibold text-rose-600 dark:text-rose-400">
                  <span>Udhari / Balance Due</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(
                      Math.max(0, completedInvoice.grandTotal - completedInvoice.amountPaid)
                    )}
                  </span>
                </div>
              )}
            </div>

            {thermalConfig.showRatingQr && (
              <BillDualQrBlock
                invoice={completedInvoice}
                settings={settings}
                thermalConfig={thermalConfig}
              />
            )}

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void printThermalViaIframe(completedInvoice, settings, thermalConfig)}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Thermal ({thermalConfig.paperWidth})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const inv = completedInvoice;
                    setCompletedInvoice(null);
                    onThermalPreview(inv);
                  }}
                  className="px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  USB / BT
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void exportInvoicePdf(completedInvoice, settings, {
                      paperSize: 'a4',
                      theme: completedInvoice.invoiceTheme || invoiceTheme,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  A4
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void exportInvoicePdf(completedInvoice, settings, {
                      paperSize: 'a5',
                      theme: completedInvoice.invoiceTheme || invoiceTheme,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  A5
                </button>
              </div>

              {/* Direct Share via WhatsApp, SMS, Email */}
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={buildWhatsAppHref(
                    completedInvoice.customerPhone,
                    buildInvoiceShareText(completedInvoice, settings)
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100"
                >
                  <Send className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <a
                  href={buildSmsHref(
                    completedInvoice.customerPhone,
                    buildInvoiceShareText(completedInvoice, settings)
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  SMS
                </a>
                <a
                  href={buildEmailHref(
                    '',
                    `Bill ${completedInvoice.invoiceNumber} — ${settings.businessName}`,
                    buildInvoiceShareText(completedInvoice, settings)
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add New Customer Modal (directly during billing without losing cart items) */}
      {newCustomerModalOpen && (
        <div
          data-external-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-brand-600 dark:text-brand-400" />
                  Add New Customer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Saves to your customer list and selects automatically for this bill.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewCustomerModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {newCustError && (
              <div className="p-3 rounded-lg text-xs font-medium bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                {newCustError}
              </div>
            )}

            <form onSubmit={handleSaveNewCustomerFromBilling} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Customer / Party Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={FIELD_LIMITS.customerName}
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.phone}
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Opening Udhari (Rs)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newCustOpening}
                    onChange={(e) => setNewCustOpening(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Village / Address (Optional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.address}
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  placeholder="Village, Tehsil or Landmark"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.notes}
                  value={newCustNotes}
                  onChange={(e) => setNewCustNotes(e.target.value)}
                  placeholder="Any reference or credit limit note"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewCustomerModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNewCustomer}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {savingNewCustomer ? 'Saving...' : 'Save & Select Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function BillDualQrBlock({
  invoice,
  settings,
  thermalConfig,
}: {
  invoice: Invoice;
  settings: WorkspaceSettings;
  thermalConfig: ThermalPrinterConfig;
}) {
  const qrInfo = useMemo(
    () => resolveReceiptQrInfo(invoice, settings, thermalConfig),
    [invoice, settings, thermalConfig]
  );

  const [linkDataUrl, setLinkDataUrl] = useState<string | null>(() =>
    qrInfo.linkQrUrl ? getCachedQrDataUrl(qrInfo.linkQrUrl, 220) : null
  );
  const [upiDataUrl, setUpiDataUrl] = useState<string | null>(() =>
    qrInfo.upiUri ? getCachedQrDataUrl(qrInfo.upiUri, 220) : null
  );

  useEffect(() => {
    if (!qrInfo.linkQrUrl) {
      setLinkDataUrl(null);
      return;
    }
    let cancelled = false;
    void generateQrDataUrl(qrInfo.linkQrUrl, 220)
      .then((res) => {
        if (!cancelled) setLinkDataUrl(res);
      })
      .catch(() => {
        if (!cancelled) setLinkDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrInfo.linkQrUrl]);

  useEffect(() => {
    if (!qrInfo.upiUri) {
      setUpiDataUrl(null);
      return;
    }
    let cancelled = false;
    void generateQrDataUrl(qrInfo.upiUri, 220)
      .then((res) => {
        if (!cancelled) setUpiDataUrl(res);
      })
      .catch(() => {
        if (!cancelled) setUpiDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrInfo.upiUri]);

  if (!linkDataUrl && !upiDataUrl) return null;
  const hasBoth = Boolean(linkDataUrl && upiDataUrl);

  return (
    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
      <div className={hasBoth ? 'grid grid-cols-2 gap-3 items-start' : 'flex justify-center'}>
        {linkDataUrl && (
          <div className="flex flex-col items-center text-center">
            <div className="p-1.5 bg-white rounded-lg border border-slate-200 shadow-xs">
              <img
                src={linkDataUrl}
                alt={qrInfo.linkQrLabel}
                className={hasBoth ? 'w-28 h-28 block' : 'w-32 h-32 block'}
              />
            </div>
            <p className="mt-2 font-display text-xs font-extrabold tracking-widest uppercase text-slate-900 dark:text-white">
              {qrInfo.linkQrLabel}
            </p>
          </div>
        )}
        {upiDataUrl && (
          <div className="flex flex-col items-center text-center">
            <div className="p-1.5 bg-white rounded-lg border border-slate-200 shadow-xs">
              <img
                src={upiDataUrl}
                alt={qrInfo.upiQrLabel}
                className={hasBoth ? 'w-28 h-28 block' : 'w-32 h-32 block'}
              />
            </div>
            <p className="mt-2 font-display text-xs font-extrabold tracking-widest uppercase text-slate-900 dark:text-white">
              {qrInfo.upiQrLabel}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

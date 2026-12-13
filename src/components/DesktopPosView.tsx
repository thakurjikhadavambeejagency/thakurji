import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Keyboard,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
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
import { clampNumber, clampString, formatCurrency } from '../utils/format';
import {
  formatBilledPackEquivalence,
  formatQtyClean,
  getProductDualUnits,
  toPrimaryStockQty,
} from '../utils/units';
import { printThermalViaIframe, type ThermalPrinterConfig } from '../utils/thermalPrint';
import { exportInvoicePdf } from '../utils/exportReports';
import { buildInvoiceShareText, buildWhatsAppHref } from '../utils/shareUtils';
import type { BillCartLine } from './AddBillItemPage';

interface HeldPosBill {
  id: string;
  label: string;
  savedAt: string;
  cart: BillCartLine[];
  selectedCustomerId: string;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  docType: InvoiceDocType;
  taxSupplyType: TaxSupplyType;
  paymentMode: PaymentMode;
  discountInput: string;
  notes: string;
  total: number;
}

interface DesktopPosViewProps {
  products: Product[];
  customers: Customer[];
  settings: WorkspaceSettings;
  thermalConfig: ThermalPrinterConfig;
  permissions: RolePermissions;
  cart: BillCartLine[];
  qtyDrafts: Record<string, string>;
  rateDrafts: Record<string, string>;
  selectedCustomerId: string;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  docType: InvoiceDocType;
  taxSupplyType: TaxSupplyType;
  invoiceTheme: InvoiceTheme;
  paymentMode: PaymentMode;
  discountInput: string;
  creditPaidNowInput: string;
  notes: string;
  saveNewUdhariCustomer: boolean;
  onAddProduct: (product: Product) => { ok: boolean; message: string };
  onStepQty: (productId: string, delta: number) => void;
  onDirectQtyChange: (productId: string, rawVal: string) => void;
  onDirectQtyBlur: (productId: string) => void;
  onDirectRateChange: (productId: string, rawVal: string) => void;
  onDirectRateBlur: (productId: string) => void;
  onSwitchUnit: (productId: string, mode: 'primary' | 'secondary') => void;
  onRemoveProduct: (productId: string) => void;
  onClearCart: () => void;
  onRestoreHeldCart: (held: {
    cart: BillCartLine[];
    selectedCustomerId: string;
    customerName: string;
    customerPhone: string;
    customerGstin: string;
    docType: InvoiceDocType;
    taxSupplyType: TaxSupplyType;
    paymentMode: PaymentMode;
    discountInput: string;
    notes: string;
  }) => void;
  onSelectCustomer: (customerId: string) => void;
  onCustomerNameChange: (name: string) => void;
  onCustomerPhoneChange: (phone: string) => void;
  onCustomerGstinChange: (gstin: string) => void;
  onDocTypeChange: (docType: InvoiceDocType) => void;
  onTaxSupplyTypeChange: (taxSupplyType: TaxSupplyType) => void;
  onPaymentModeChange: (mode: PaymentMode) => void;
  onDiscountChange: (val: string) => void;
  onCreditPaidNowChange: (val: string) => void;
  onNotesChange: (val: string) => void;
  onSaveNewUdhariCustomerChange: (val: boolean) => void;
  onOpenNewCustomerModal: (prefillName?: string, prefillPhone?: string) => void;
  onOpenBarcodeScanner: () => void;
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
  onResetAfterBill: () => void;
}

const DOC_TYPES: InvoiceDocType[] = [
  'gst_invoice',
  'non_gst_invoice',
  'pos_receipt',
  'delivery_challan',
];

const DOC_TYPE_LABELS: Record<InvoiceDocType, string> = {
  gst_invoice: 'GST Invoice',
  non_gst_invoice: 'Non-GST Bill',
  pos_receipt: 'POS Receipt',
  delivery_challan: 'Delivery Challan',
};

const PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Card', 'Credit'];

export function DesktopPosView({
  products,
  customers,
  settings,
  thermalConfig,
  permissions,
  cart,
  qtyDrafts,
  rateDrafts,
  selectedCustomerId,
  customerName,
  customerPhone,
  customerGstin,
  docType,
  taxSupplyType,
  invoiceTheme,
  paymentMode,
  discountInput,
  creditPaidNowInput,
  notes,
  saveNewUdhariCustomer,
  onAddProduct,
  onStepQty,
  onDirectQtyChange,
  onDirectQtyBlur,
  onDirectRateChange,
  onDirectRateBlur,
  onSwitchUnit,
  onRemoveProduct,
  onClearCart,
  onRestoreHeldCart,
  onSelectCustomer,
  onCustomerNameChange,
  onCustomerPhoneChange,
  onCustomerGstinChange,
  onDocTypeChange,
  onTaxSupplyTypeChange,
  onPaymentModeChange,
  onDiscountChange,
  onCreditPaidNowChange,
  onNotesChange,
  onSaveNewUdhariCustomerChange,
  onOpenNewCustomerModal,
  onOpenBarcodeScanner,
  onThermalPreview,
  onCreateInvoice,
  onResetAfterBill,
}: DesktopPosViewProps) {
  // Search & keyboard focus refs
  const productSearchRef = useRef<HTMLInputElement>(null);
  const customerSearchRef = useRef<HTMLInputElement>(null);
  const discountRef = useRef<HTMLInputElement>(null);
  const tenderedRef = useRef<HTMLInputElement>(null);
  const qtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const rateInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Local POS state
  const [productQuery, setProductQuery] = useState('');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [highlightedSearchIdx, setHighlightedSearchIdx] = useState(0);

  const [customerSearchOpen, setCustomerSearchOpen] = useState(false);
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [highlightedCustIdx, setHighlightedCustIdx] = useState(0);

  const [selectedRowIdx, setSelectedRowIdx] = useState(0);
  const [cashTenderedInput, setCashTenderedInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [posNotice, setPosNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [lastSavedInvoice, setLastSavedInvoice] = useState<Invoice | null>(null);
  const [heldBills, setHeldBills] = useState<HeldPosBill[]>([]);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const isNonGstDoc = docType === 'non_gst_invoice' || docType === 'delivery_challan';

  const selectedCustomerObj = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  // Active searchable products
  const matchingProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const active = products.filter((p) => p.isActive);
    if (!q) {
      return active.filter((p) => p.stockQty > 0).slice(0, 12);
    }
    return active
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.hsnCode && p.hsnCode.toLowerCase().includes(q)) ||
          p.category.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [products, productQuery]);

  // Matching customers for F3 picker
  const matchingCustomers = useMemo(() => {
    const q = customerSearchQuery.trim().toLowerCase();
    if (!q) return customers.slice(0, 8);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [customers, customerSearchQuery]);

  // Cart calculations
  const summary = useMemo(() => {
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

    const discount = clampNumber(parseFloat(discountInput) || 0, 0, subtotal + taxTotal);
    const grandTotal = clampNumber(Math.max(0, subtotal + taxTotal - discount));
    const creditPaidNow =
      paymentMode === 'Credit'
        ? clampNumber(parseFloat(creditPaidNowInput) || 0, 0, grandTotal)
        : grandTotal;
    const udhariAdded = clampNumber(Math.max(0, grandTotal - creditPaidNow));
    const cashTendered = clampNumber(parseFloat(cashTenderedInput) || 0, 0);
    const changeToReturn =
      paymentMode === 'Cash' && cashTendered > grandTotal
        ? clampNumber(cashTendered - grandTotal)
        : 0;

    return {
      items,
      subtotal: clampNumber(subtotal),
      cgstTotal: clampNumber(cgstTotal),
      sgstTotal: clampNumber(sgstTotal),
      igstTotal: clampNumber(igstTotal),
      taxTotal: clampNumber(taxTotal),
      discount,
      grandTotal,
      creditPaidNow,
      udhariAdded,
      cashTendered,
      changeToReturn,
    };
  }, [
    cart,
    products,
    discountInput,
    paymentMode,
    creditPaidNowInput,
    cashTenderedInput,
    isNonGstDoc,
    taxSupplyType,
  ]);

  // Keep selectedRowIdx clamped to cart length
  useEffect(() => {
    if (cart.length === 0) {
      setSelectedRowIdx(0);
    } else if (selectedRowIdx >= cart.length) {
      setSelectedRowIdx(cart.length - 1);
    }
  }, [cart.length, selectedRowIdx]);

  // Auto-focus item search when Desktop POS opens
  useEffect(() => {
    const timer = window.setTimeout(() => {
      productSearchRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, []);

  const focusProductSearch = useCallback(() => {
    setCustomerSearchOpen(false);
    productSearchRef.current?.focus();
    productSearchRef.current?.select();
  }, []);

  const focusQtyForProduct = useCallback((productId: string) => {
    window.setTimeout(() => {
      const el = qtyInputRefs.current[productId];
      if (el) {
        el.focus();
        el.select();
      }
    }, 30);
  }, []);

  const focusRateForProduct = useCallback((productId: string) => {
    window.setTimeout(() => {
      const el = rateInputRefs.current[productId];
      if (el) {
        el.focus();
        el.select();
      }
    }, 20);
  }, []);

  const handleSelectProductFromSearch = useCallback(
    (product: Product) => {
      const res = onAddProduct(product);
      if (!res.ok) {
        setPosNotice({ type: 'error', text: res.message });
        return;
      }
      setPosNotice(null);
      setProductQuery('');
      setSearchDropdownOpen(false);
      setHighlightedSearchIdx(0);

      // Select this item row and focus Qty for rapid entry
      const existingIdx = cart.findIndex((c) => c.product.id === product.id);
      setSelectedRowIdx(existingIdx >= 0 ? existingIdx : cart.length);
      focusQtyForProduct(product.id);
    },
    [onAddProduct, cart, focusQtyForProduct]
  );

  // Hold current bill to memory
  const handleHoldBill = useCallback(() => {
    if (cart.length === 0) {
      setPosNotice({ type: 'error', text: 'Add at least one item before holding a bill.' });
      return;
    }
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const held: HeldPosBill = {
      id: `hold_${Date.now()}`,
      label: customerName.trim() || 'Walk-in Customer',
      savedAt: nowLabel,
      cart: [...cart],
      selectedCustomerId,
      customerName,
      customerPhone,
      customerGstin,
      docType,
      taxSupplyType,
      paymentMode,
      discountInput,
      notes,
      total: summary.grandTotal,
    };
    setHeldBills((prev) => [held, ...prev].slice(0, 8));
    onResetAfterBill();
    setCashTenderedInput('');
    setPosNotice({
      type: 'success',
      text: `Bill for ${held.label} (${formatCurrency(held.total)}) parked. Press Alt+P to recall.`,
    });
    focusProductSearch();
  }, [
    cart,
    customerName,
    selectedCustomerId,
    customerPhone,
    customerGstin,
    docType,
    taxSupplyType,
    paymentMode,
    discountInput,
    notes,
    summary.grandTotal,
    onResetAfterBill,
    focusProductSearch,
  ]);

  const handleRecallHeldBill = useCallback(
    (billId?: string) => {
      if (heldBills.length === 0) {
        setPosNotice({ type: 'error', text: 'No parked bills available to recall.' });
        return;
      }
      const target = billId ? heldBills.find((h) => h.id === billId) : heldBills[0];
      if (!target) return;
      onRestoreHeldCart({
        cart: target.cart,
        selectedCustomerId: target.selectedCustomerId,
        customerName: target.customerName,
        customerPhone: target.customerPhone,
        customerGstin: target.customerGstin,
        docType: target.docType,
        taxSupplyType: target.taxSupplyType,
        paymentMode: target.paymentMode,
        discountInput: target.discountInput,
        notes: target.notes,
      });
      setHeldBills((prev) => prev.filter((h) => h.id !== target.id));
      setPosNotice({ type: 'success', text: `Recalled bill for ${target.label}.` });
      focusProductSearch();
    },
    [heldBills, onRestoreHeldCart, focusProductSearch]
  );

  // Save bill (optionally auto thermal print)
  const executeSaveBill = useCallback(
    async (shouldThermalPrint: boolean) => {
      if (!permissions.canCreateInvoice || submitting) return;
      if (summary.items.length === 0) {
        setPosNotice({ type: 'error', text: 'Add at least one item before saving the bill.' });
        focusProductSearch();
        return;
      }

      // Stock validation
      const requiredByProduct = new Map<string, { qty: number; name: string }>();
      for (const item of summary.items) {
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
          setPosNotice({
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
      const amountPaid = isCredit ? summary.creditPaidNow : summary.grandTotal;
      const due = Math.max(0, summary.grandTotal - amountPaid);

      if (
        isCredit &&
        due > 0.01 &&
        !selectedCustomerId &&
        cleanName.toLowerCase() === 'walk-in customer'
      ) {
        setPosNotice({
          type: 'error',
          text: 'Select a customer (F3) or add a new customer (Alt+N) for a Credit / Udhari bill.',
        });
        customerSearchRef.current?.focus();
        return;
      }

      setSubmitting(true);
      setPosNotice(null);
      try {
        const cleanItems: InvoiceItem[] = summary.items.map(
          ({ product: _p, unitMode: _u, ...rest }) => rest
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
          subtotal: summary.subtotal,
          cgstTotal: summary.cgstTotal,
          sgstTotal: summary.sgstTotal,
          igstTotal: summary.igstTotal,
          taxTotal: summary.taxTotal,
          discount: summary.discount,
          grandTotal: summary.grandTotal,
          amountPaid,
          notes: clampString(notes, FIELD_LIMITS.notes),
        });

        setLastSavedInvoice(created);
        onResetAfterBill();
        setCashTenderedInput('');
        setProductQuery('');
        setCustomerSearchQuery('');
        setPosNotice({
          type: 'success',
          text:
            due > 0.01
              ? `Saved ${created.invoiceNumber} · ${formatCurrency(due)} added to ${cleanName}'s Udhari ledger.`
              : `Saved ${created.invoiceNumber} (${formatCurrency(created.grandTotal)}) · Ready for next customer.`,
        });

        if (shouldThermalPrint || thermalConfig.autoPrintOnCheckout) {
          void printThermalViaIframe(created, settings, thermalConfig);
        }
        focusProductSearch();
      } catch (err) {
        setPosNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to save bill.',
        });
      } finally {
        setSubmitting(false);
      }
    },
    [
      permissions.canCreateInvoice,
      submitting,
      summary,
      products,
      customerName,
      paymentMode,
      selectedCustomerId,
      onCreateInvoice,
      docType,
      taxSupplyType,
      invoiceTheme,
      saveNewUdhariCustomer,
      customerPhone,
      customerGstin,
      notes,
      onResetAfterBill,
      thermalConfig,
      settings,
      focusProductSearch,
    ]
  );

  // Global Desktop POS Keyboard Shortcut Engine
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ignore shortcuts if user is typing inside an external modal dialog (e.g. New Customer modal)
      const target = e.target as HTMLElement | null;
      const insideExternalModal = Boolean(target?.closest('[data-external-modal="true"]'));
      if (insideExternalModal) return;

      const key = e.key;

      // F1: Toggle Shortcuts Cheatsheet
      if (key === 'F1') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      // Esc: Close overlays / dropdowns and return focus to Item Search
      if (key === 'Escape') {
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          focusProductSearch();
          return;
        }
        if (searchDropdownOpen || customerSearchOpen) {
          e.preventDefault();
          setSearchDropdownOpen(false);
          setCustomerSearchOpen(false);
          focusProductSearch();
          return;
        }
        focusProductSearch();
        return;
      }

      if (shortcutsOpen) return;

      // F2 or '/' (when not typing in an input): Focus Item Search
      if (
        key === 'F2' ||
        (key === '/' &&
          target &&
          target.tagName !== 'INPUT' &&
          target.tagName !== 'TEXTAREA' &&
          target.tagName !== 'SELECT')
      ) {
        e.preventDefault();
        focusProductSearch();
        setSearchDropdownOpen(true);
        return;
      }

      // F3: Focus Customer Search / Picker
      if (key === 'F3') {
        e.preventDefault();
        setSearchDropdownOpen(false);
        setCustomerSearchOpen(true);
        setHighlightedCustIdx(0);
        window.setTimeout(() => {
          customerSearchRef.current?.focus();
          customerSearchRef.current?.select();
        }, 15);
        return;
      }

      // F4: Focus Discount input
      if (key === 'F4') {
        e.preventDefault();
        discountRef.current?.focus();
        discountRef.current?.select();
        return;
      }

      // F6: Cycle Document Type
      if (key === 'F6') {
        e.preventDefault();
        const nextIdx = (DOC_TYPES.indexOf(docType) + 1) % DOC_TYPES.length;
        onDocTypeChange(DOC_TYPES[nextIdx]);
        return;
      }

      // F7: Cycle Payment Mode
      if (key === 'F7') {
        e.preventDefault();
        const nextIdx = (PAYMENT_MODES.indexOf(paymentMode) + 1) % PAYMENT_MODES.length;
        onPaymentModeChange(PAYMENT_MODES[nextIdx]);
        return;
      }

      // F8: Focus Cash Received / Paid Now input
      if (key === 'F8') {
        e.preventDefault();
        if (paymentMode !== 'Cash' && paymentMode !== 'Credit') {
          onPaymentModeChange('Cash');
        }
        window.setTimeout(() => {
          tenderedRef.current?.focus();
          tenderedRef.current?.select();
        }, 20);
        return;
      }

      // F9 or Ctrl+Enter: Save Bill
      if (key === 'F9' || ((e.ctrlKey || e.metaKey) && key === 'Enter')) {
        e.preventDefault();
        void executeSaveBill(false);
        return;
      }

      // F10 or Ctrl+P: Save & Thermal Print
      if (key === 'F10' || ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'p')) {
        e.preventDefault();
        void executeSaveBill(true);
        return;
      }

      // F12: Clear / New Bill
      if (key === 'F12') {
        e.preventDefault();
        onClearCart();
        onResetAfterBill();
        setCashTenderedInput('');
        setProductQuery('');
        setPosNotice({ type: 'success', text: 'Cleared bill. Ready for a new invoice.' });
        focusProductSearch();
        return;
      }

      // Alt-based rapid POS controls
      if (e.altKey) {
        const lower = key.toLowerCase();
        if (lower === 'n') {
          e.preventDefault();
          setCustomerSearchOpen(false);
          onOpenNewCustomerModal(customerSearchQuery || customerName, customerPhone);
          return;
        }
        if (lower === '1') {
          e.preventDefault();
          onPaymentModeChange('Cash');
          return;
        }
        if (lower === '2') {
          e.preventDefault();
          onPaymentModeChange('UPI');
          return;
        }
        if (lower === '3') {
          e.preventDefault();
          onPaymentModeChange('Card');
          return;
        }
        if (lower === '4') {
          e.preventDefault();
          onPaymentModeChange('Credit');
          return;
        }
        if (lower === 'h') {
          e.preventDefault();
          handleHoldBill();
          return;
        }
        if (lower === 'p') {
          e.preventDefault();
          handleRecallHeldBill();
          return;
        }
        if (lower === 'b') {
          e.preventDefault();
          onOpenBarcodeScanner();
          return;
        }

        // Active cart row controls
        const activeLine = cart[selectedRowIdx];
        if (!activeLine) return;

        if (key === 'ArrowUp') {
          e.preventDefault();
          setSelectedRowIdx((prev) => Math.max(0, prev - 1));
          return;
        }
        if (key === 'ArrowDown') {
          e.preventDefault();
          setSelectedRowIdx((prev) => Math.min(cart.length - 1, prev + 1));
          return;
        }
        if (lower === 'q') {
          e.preventDefault();
          focusQtyForProduct(activeLine.product.id);
          return;
        }
        if (lower === 'r') {
          e.preventDefault();
          focusRateForProduct(activeLine.product.id);
          return;
        }
        if (lower === 'u') {
          e.preventDefault();
          const info = getProductDualUnits(activeLine.product);
          if (info.hasDualUnit) {
            onSwitchUnit(
              activeLine.product.id,
              activeLine.unitMode === 'primary' ? 'secondary' : 'primary'
            );
          }
          return;
        }
        if (key === '=' || key === '+') {
          e.preventDefault();
          onStepQty(activeLine.product.id, 1);
          return;
        }
        if (key === '-') {
          e.preventDefault();
          onStepQty(activeLine.product.id, -1);
          return;
        }
        if (key === 'Backspace' || key === 'Delete') {
          e.preventDefault();
          onRemoveProduct(activeLine.product.id);
          return;
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    shortcutsOpen,
    searchDropdownOpen,
    customerSearchOpen,
    docType,
    paymentMode,
    cart,
    selectedRowIdx,
    customerSearchQuery,
    customerName,
    customerPhone,
    focusProductSearch,
    focusQtyForProduct,
    focusRateForProduct,
    onDocTypeChange,
    onPaymentModeChange,
    executeSaveBill,
    onClearCart,
    onResetAfterBill,
    onOpenNewCustomerModal,
    onOpenBarcodeScanner,
    handleHoldBill,
    handleRecallHeldBill,
    onSwitchUnit,
    onStepQty,
    onRemoveProduct,
  ]);

  // Product Search Keyboard Navigation
  const handleProductSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSearchDropdownOpen(true);
      setHighlightedSearchIdx((prev) =>
        matchingProducts.length === 0 ? 0 : (prev + 1) % matchingProducts.length
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSearchDropdownOpen(true);
      setHighlightedSearchIdx((prev) =>
        matchingProducts.length === 0
          ? 0
          : (prev - 1 + matchingProducts.length) % matchingProducts.length
      );
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const raw = productQuery.trim().toLowerCase();
      if (raw) {
        // Exact barcode or SKU match gets immediate priority
        const exact = products.find(
          (p) =>
            p.isActive &&
            ((p.barcode && p.barcode.trim().toLowerCase() === raw) ||
              p.sku.trim().toLowerCase() === raw)
        );
        if (exact) {
          handleSelectProductFromSearch(exact);
          return;
        }
      }
      const picked = matchingProducts[highlightedSearchIdx] || matchingProducts[0];
      if (picked) {
        handleSelectProductFromSearch(picked);
      } else if (raw) {
        setPosNotice({ type: 'error', text: `No product matched "${productQuery.trim()}".` });
      }
    }
  };

  // Customer Search Keyboard Navigation (F3)
  const handleCustomerSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const showCreateOption = customerSearchQuery.trim().length > 0;
    const totalOptions = matchingCustomers.length + (showCreateOption ? 1 : 0);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCustomerSearchOpen(true);
      if (totalOptions > 0) {
        setHighlightedCustIdx((prev) => (prev + 1) % totalOptions);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCustomerSearchOpen(true);
      if (totalOptions > 0) {
        setHighlightedCustIdx((prev) => (prev - 1 + totalOptions) % totalOptions);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedCustIdx < matchingCustomers.length) {
        const picked = matchingCustomers[highlightedCustIdx];
        if (picked) {
          onSelectCustomer(picked.id);
          setCustomerSearchQuery('');
          setCustomerSearchOpen(false);
          focusProductSearch();
          return;
        }
      }
      if (showCreateOption) {
        setCustomerSearchOpen(false);
        onOpenNewCustomerModal(customerSearchQuery.trim(), customerPhone);
      } else {
        setCustomerSearchOpen(false);
        focusProductSearch();
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Desktop Function-Key Toolbar */}
      <div className="p-2.5 rounded-xl bg-slate-900 dark:bg-slate-900 border border-slate-800 text-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <ShortcutKeyButton kbd="F2" label="Search Item" onClick={focusProductSearch} />
          <ShortcutKeyButton
            kbd="F3"
            label="Customer"
            onClick={() => {
              setCustomerSearchOpen(true);
              customerSearchRef.current?.focus();
            }}
          />
          <ShortcutKeyButton
            kbd="Alt+N"
            label="New Cust"
            onClick={() => onOpenNewCustomerModal(customerName, customerPhone)}
          />
          <ShortcutKeyButton
            kbd="F4"
            label="Discount"
            onClick={() => {
              discountRef.current?.focus();
              discountRef.current?.select();
            }}
          />
          <ShortcutKeyButton
            kbd="F6"
            label={DOC_TYPE_LABELS[docType]}
            onClick={() => {
              const nextIdx = (DOC_TYPES.indexOf(docType) + 1) % DOC_TYPES.length;
              onDocTypeChange(DOC_TYPES[nextIdx]);
            }}
          />
          <ShortcutKeyButton
            kbd="F7"
            label={`Pay: ${paymentMode}`}
            onClick={() => {
              const nextIdx = (PAYMENT_MODES.indexOf(paymentMode) + 1) % PAYMENT_MODES.length;
              onPaymentModeChange(PAYMENT_MODES[nextIdx]);
            }}
          />
          <ShortcutKeyButton kbd="Alt+H" label="Hold" onClick={handleHoldBill} />
          {heldBills.length > 0 && (
            <ShortcutKeyButton
              kbd="Alt+P"
              label={`Recall (${heldBills.length})`}
              highlight
              onClick={() => handleRecallHeldBill()}
            />
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <ShortcutKeyButton
            kbd="F1"
            label="All Keys"
            onClick={() => setShortcutsOpen(true)}
          />
          <button
            type="button"
            disabled={submitting || cart.length === 0}
            onClick={() => void executeSaveBill(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Save &amp; Print
            <kbd className="px-1 py-0.5 text-[10px] font-mono bg-emerald-800/80 rounded">F10</kbd>
          </button>
        </div>
      </div>

      {/* Live POS Feedback & Instant Last-Invoice Print Bar */}
      {posNotice && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs font-medium border flex flex-wrap items-center justify-between gap-2 ${
            posNotice.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {posNotice.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            {posNotice.text}
          </span>
          {lastSavedInvoice && posNotice.type === 'success' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void printThermalViaIframe(lastSavedInvoice, settings, thermalConfig)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 text-white hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                <Printer className="w-3 h-3" />
                Thermal
              </button>
              <button
                type="button"
                onClick={() => onThermalPreview(lastSavedInvoice)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-md cursor-pointer"
              >
                USB / BT
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportInvoicePdf(lastSavedInvoice, settings, {
                    paperSize: 'a4',
                    theme: lastSavedInvoice.invoiceTheme || invoiceTheme,
                  })
                }
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-md cursor-pointer"
              >
                <Download className="w-3 h-3" />
                A4 PDF
              </button>
              <a
                href={buildWhatsAppHref(
                  lastSavedInvoice.customerPhone,
                  buildInvoiceShareText(lastSavedInvoice, settings)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 rounded-md"
              >
                <Send className="w-3 h-3" />
                WhatsApp
              </a>
            </div>
          )}
        </div>
      )}

      {/* Main 12-Column Desktop POS Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT 8 COLS: Instant Product Search + Keyboard-Editable Bill Grid */}
        <div className="lg:col-span-8 space-y-4">
          {/* Instant Barcode / Item Search Input (F2) */}
          <div className="relative">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={productSearchRef}
                  type="text"
                  value={productQuery}
                  onFocus={() => setSearchDropdownOpen(true)}
                  onBlur={() => {
                    window.setTimeout(() => setSearchDropdownOpen(false), 180);
                  }}
                  onChange={(e) => {
                    setProductQuery(e.target.value);
                    setSearchDropdownOpen(true);
                    setHighlightedSearchIdx(0);
                  }}
                  onKeyDown={handleProductSearchKeyDown}
                  placeholder="Scan barcode or type item name, SKU, HSN... (Press Enter to add)"
                  className="w-full pl-10 pr-24 py-3 text-sm font-medium bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 focus:border-emerald-600 dark:focus:border-emerald-500 rounded-xl text-slate-900 dark:text-white focus:outline-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 pointer-events-none">
                  <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300">
                    F2
                  </kbd>
                  <span>Enter</span>
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenBarcodeScanner}
                title="Camera Barcode Scanner (Alt+B)"
                className="inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl whitespace-nowrap cursor-pointer"
              >
                <ScanBarcode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">Scan</span>
                <kbd className="hidden xl:inline px-1 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 rounded">
                  Alt+B
                </kbd>
              </button>
            </div>

            {/* Live Keyboard-Navigable Search Results Dropdown */}
            {searchDropdownOpen && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden max-h-80 overflow-y-auto">
                <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    {productQuery.trim()
                      ? `Matching products (${matchingProducts.length})`
                      : 'Quick Select In-Stock Products'}
                  </span>
                  <span className="font-mono">↑ / ↓ Navigate · Enter Add · Esc Close</span>
                </div>
                {matchingProducts.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No matching products found for &ldquo;{productQuery}&rdquo;.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {matchingProducts.map((p, idx) => {
                      const info = getProductDualUnits(p);
                      const isActive = idx === highlightedSearchIdx;
                      const outOfStock = p.stockQty <= 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onMouseEnter={() => setHighlightedSearchIdx(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectProductFromSearch(p);
                          }}
                          className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/50'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {p.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                              SKU {p.sku}
                              {p.barcode ? ` · ${p.barcode}` : ''}
                              {info.hasDualUnit
                                ? ` · 1 ${info.primaryUnit} = ${formatQtyClean(info.conversionRate)} ${info.secondaryUnit}`
                                : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-4 shrink-0 text-right font-mono tabular-nums">
                            <div>
                              <p
                                className={`text-xs font-semibold ${
                                  outOfStock
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : p.stockQty <= p.minStockLevel
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {formatQtyClean(p.stockQty)} {p.unit}
                              </p>
                              <p className="text-[10px] text-slate-400">Stock</p>
                            </div>
                            <div className="min-w-[72px]">
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {formatCurrency(p.sellingPrice)}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {isNonGstDoc ? 'No GST' : `GST ${p.gstRate}%`}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* High-Density Desktop POS Cart Grid */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Active POS Bill ({cart.length} {cart.length === 1 ? 'item' : 'items'})
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                  · Qty <kbd className="font-mono">Enter</kbd> → Rate{' '}
                  <kbd className="font-mono">Enter</kbd> → Next Item
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                {cart.length > 0 && (
                  <>
                    <span className="hidden md:inline">Alt+↑/↓ Row · Alt+U Unit · Alt+± Qty</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClearCart();
                        focusProductSearch();
                      }}
                      className="text-rose-600 dark:text-rose-400 hover:underline font-sans font-semibold cursor-pointer"
                    >
                      Clear (F12)
                    </button>
                  </>
                )}
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="py-12 px-6 space-y-5">
                <div className="text-center space-y-1.5">
                  <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Ready for Rapid Keyboard Billing
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Press <kbd className="px-1.5 py-0.5 font-mono bg-slate-100 dark:bg-slate-800 rounded">F2</kbd> to search or scan a barcode, or click any fast-moving item below.
                  </p>
                </div>

                {/* Quick-Tap Popular Stock Strip */}
                {products.filter((p) => p.isActive && p.stockQty > 0).length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-2">
                    {products
                      .filter((p) => p.isActive && p.stockQty > 0)
                      .slice(0, 8)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSelectProductFromSearch(p)}
                          className="p-2.5 text-left rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500 dark:hover:border-emerald-500 bg-slate-50/70 dark:bg-slate-950/60 transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {p.name}
                          </p>
                          <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums">
                            <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                              {formatCurrency(p.sellingPrice)}
                            </span>
                            <span className="text-slate-500">
                              {formatQtyClean(p.stockQty)} {p.unit}
                            </span>
                          </div>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-2 pl-3 pr-2 w-8">#</th>
                      <th className="py-2 px-2">Item &amp; Pack</th>
                      <th className="py-2 px-2 text-center w-28">Unit</th>
                      <th className="py-2 px-2 text-center w-32">Qty</th>
                      <th className="py-2 px-2 text-right w-28">Rate (₹)</th>
                      <th className="py-2 px-2 text-right w-16">GST</th>
                      <th className="py-2 pl-2 pr-3 text-right w-28">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                    {summary.items.map((item, idx) => {
                      const info = getProductDualUnits(item.product);
                      const qtyDraft = qtyDrafts[item.productId] ?? formatQtyClean(item.qty);
                      const rateDraft = rateDrafts[item.productId] ?? String(item.unitPrice);
                      const isRowSelected = idx === selectedRowIdx;

                      return (
                        <tr
                          key={item.productId}
                          onClick={() => setSelectedRowIdx(idx)}
                          className={`transition-colors ${
                            isRowSelected
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2.5 pl-3 pr-2 font-mono text-xs text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-2 min-w-[180px]">
                            <p className="font-semibold text-slate-900 dark:text-white leading-tight">
                              {item.name}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {item.packInfo || `Stock: ${formatQtyClean(item.product.stockQty)} ${item.product.unit}`}
                            </p>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            {info.hasDualUnit ? (
                              <div className="inline-flex p-0.5 bg-slate-200/80 dark:bg-slate-800 rounded-md">
                                <button
                                  type="button"
                                  onClick={() => onSwitchUnit(item.productId, 'primary')}
                                  className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                                    item.unitMode === 'primary'
                                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {info.primaryUnit}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSwitchUnit(item.productId, 'secondary')}
                                  className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                                    item.unitMode === 'secondary'
                                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {info.secondaryUnit}
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                {item.unit}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                tabIndex={-1}
                                onClick={() => onStepQty(item.productId, -1)}
                                className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                ref={(el) => {
                                  qtyInputRefs.current[item.productId] = el;
                                }}
                                type="number"
                                inputMode="decimal"
                                min="0.01"
                                step="any"
                                value={qtyDraft}
                                onFocus={(e) => {
                                  setSelectedRowIdx(idx);
                                  e.currentTarget.select();
                                }}
                                onChange={(e) => onDirectQtyChange(item.productId, e.target.value)}
                                onBlur={() => onDirectQtyBlur(item.productId)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    onDirectQtyBlur(item.productId);
                                    if (e.shiftKey) {
                                      focusProductSearch();
                                    } else {
                                      focusRateForProduct(item.productId);
                                    }
                                  }
                                }}
                                aria-label={`Quantity for ${item.name}`}
                                className="w-16 px-1.5 py-1 text-center font-mono text-sm font-bold tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-emerald-600 rounded-md text-slate-900 dark:text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                tabIndex={-1}
                                onClick={() => onStepQty(item.productId, 1)}
                                className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                aria-label="Increase quantity"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            <input
                              ref={(el) => {
                                rateInputRefs.current[item.productId] = el;
                              }}
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.01"
                              value={rateDraft}
                              onFocus={(e) => {
                                setSelectedRowIdx(idx);
                                e.currentTarget.select();
                              }}
                              onChange={(e) => onDirectRateChange(item.productId, e.target.value)}
                              onBlur={() => onDirectRateBlur(item.productId)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  onDirectRateBlur(item.productId);
                                  focusProductSearch();
                                }
                              }}
                              aria-label={`Rate for ${item.name}`}
                              className="w-24 px-2 py-1 text-right font-mono text-sm font-bold tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 focus:border-emerald-600 rounded-md text-slate-900 dark:text-white focus:outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.gstRate}%
                          </td>
                          <td className="py-2.5 pl-2 pr-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                                {formatCurrency(item.lineTotal)}
                              </span>
                              <button
                                type="button"
                                tabIndex={-1}
                                onClick={() => onRemoveProduct(item.productId)}
                                aria-label={`Remove ${item.name}`}
                                className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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

          {/* Parked / Held Bills Tray (if any) */}
          {heldBills.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-300">
                <span className="inline-flex items-center gap-1.5">
                  <PauseCircle className="w-4 h-4" />
                  Parked Bills ({heldBills.length})
                </span>
                <span className="font-mono text-[11px]">Press Alt+P to recall latest</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {heldBills.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleRecallHeldBill(h.id)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 hover:border-amber-500 rounded-lg text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <PlayCircle className="w-3.5 h-3.5 text-amber-600" />
                    <span className="font-semibold">{h.label}</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {formatCurrency(h.total)} · {h.savedAt}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT 4 COLS: Customer (F3), Payment Mode (F7), Totals & Save (F9/F10) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Customer Quick Search & Create Card (F3 / Alt+N) */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                Customer
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-600 dark:text-slate-300">
                  F3
                </kbd>
              </span>
              <button
                type="button"
                onClick={() => onOpenNewCustomerModal(customerSearchQuery || customerName, customerPhone)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                New (Alt+N)
              </button>
            </div>

            <div className="relative">
              <input
                ref={customerSearchRef}
                type="text"
                value={customerSearchOpen ? customerSearchQuery : customerName}
                onFocus={() => {
                  setCustomerSearchOpen(true);
                  setCustomerSearchQuery(
                    customerName.toLowerCase() === 'walk-in customer' ? '' : customerName
                  );
                  setHighlightedCustIdx(0);
                }}
                onBlur={() => {
                  window.setTimeout(() => setCustomerSearchOpen(false), 180);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomerSearchQuery(val);
                  onCustomerNameChange(val || 'Walk-in Customer');
                  setCustomerSearchOpen(true);
                  setHighlightedCustIdx(0);
                }}
                onKeyDown={handleCustomerSearchKeyDown}
                placeholder="Search customer or type name..."
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-emerald-600 rounded-lg text-slate-900 dark:text-white focus:outline-none"
              />

              {customerSearchOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {matchingCustomers.map((c, idx) => (
                    <button
                      key={c.id}
                      type="button"
                      onMouseEnter={() => setHighlightedCustIdx(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onSelectCustomer(c.id);
                        setCustomerSearchQuery('');
                        setCustomerSearchOpen(false);
                        focusProductSearch();
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs cursor-pointer ${
                        idx === highlightedCustIdx
                          ? 'bg-emerald-50 dark:bg-emerald-950/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {c.name}
                        </p>
                        {c.phone && <p className="text-[11px] text-slate-500">{c.phone}</p>}
                      </div>
                      {c.balanceDue > 0.01 && (
                        <span className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400 shrink-0 tabular-nums">
                          Due {formatCurrency(c.balanceDue)}
                        </span>
                      )}
                    </button>
                  ))}

                  {customerSearchQuery.trim().length > 0 && (
                    <button
                      type="button"
                      onMouseEnter={() => setHighlightedCustIdx(matchingCustomers.length)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setCustomerSearchOpen(false);
                        onOpenNewCustomerModal(customerSearchQuery.trim(), customerPhone);
                      }}
                      className={`w-full px-3 py-2.5 text-left flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer ${
                        highlightedCustIdx === matchingCustomers.length
                          ? 'bg-emerald-50 dark:bg-emerald-950/60'
                          : 'hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      Create &ldquo;{customerSearchQuery.trim()}&rdquo; as New Customer
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                maxLength={FIELD_LIMITS.phone}
                value={customerPhone}
                onChange={(e) => onCustomerPhoneChange(e.target.value)}
                placeholder="Mobile (Optional)"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
              <input
                type="text"
                maxLength={FIELD_LIMITS.gstin}
                value={customerGstin}
                onChange={(e) => onCustomerGstinChange(e.target.value.toUpperCase())}
                placeholder="GSTIN (Optional)"
                className="px-2.5 py-1.5 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </div>

            {selectedCustomerObj && (
              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Previous Balance</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    selectedCustomerObj.balanceDue > 0.01
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {formatCurrency(selectedCustomerObj.balanceDue)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <select
                value={docType}
                onChange={(e) => onDocTypeChange(e.target.value as InvoiceDocType)}
                className="px-2 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="gst_invoice">GST Invoice (F6)</option>
                <option value="non_gst_invoice">Non-GST Bill</option>
                <option value="pos_receipt">POS Receipt</option>
                <option value="delivery_challan">Delivery Challan</option>
              </select>
              <select
                disabled={isNonGstDoc}
                value={taxSupplyType}
                onChange={(e) => onTaxSupplyTypeChange(e.target.value as TaxSupplyType)}
                className="px-2 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
              >
                <option value="intrastate">CGST + SGST</option>
                <option value="interstate">IGST</option>
              </select>
            </div>
          </div>

          {/* Payment & Checkout Summary Card */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            {/* Payment Mode 4-Key Grid */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                <span>Payment Mode</span>
                <span className="font-mono text-[10px] text-slate-400">F7 or Alt+1..4</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {PAYMENT_MODES.map((mode, idx) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onPaymentModeChange(mode)}
                    className={`py-2 px-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer flex flex-col items-center gap-0.5 ${
                      paymentMode === mode
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <span>{mode === 'Credit' ? 'Udhari' : mode}</span>
                    <span
                      className={`text-[9px] font-mono ${
                        paymentMode === mode ? 'text-emerald-100' : 'text-slate-400'
                      }`}
                    >
                      Alt+{idx + 1}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Totals Breakdown */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Subtotal</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatCurrency(summary.subtotal)}
                </span>
              </div>
              {!isNonGstDoc && summary.taxTotal > 0 && (
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                  <span>
                    {taxSupplyType === 'interstate' ? 'IGST' : 'CGST + SGST'}
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatCurrency(summary.taxTotal)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pos-discount-input"
                  className="text-slate-600 dark:text-slate-400 inline-flex items-center gap-1"
                >
                  Discount (₹)
                  <kbd className="px-1 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 rounded">
                    F4
                  </kbd>
                </label>
                <input
                  id="pos-discount-input"
                  ref={discountRef}
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountInput}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => onDiscountChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (tenderedRef.current) {
                        tenderedRef.current.focus();
                        tenderedRef.current.select();
                      } else {
                        void executeSaveBill(false);
                      }
                    }
                  }}
                  className="w-24 px-2 py-1 text-right font-mono text-xs font-bold tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between">
                <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Grand Total
                </span>
                <span className="font-mono text-2xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(summary.grandTotal)}
                </span>
              </div>
            </div>

            {/* Cash Received / Change OR Credit Paid Now / Udhari (F8) */}
            {paymentMode === 'Cash' && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pos-tendered-input"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1"
                  >
                    Cash Received
                    <kbd className="px-1 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                      F8
                    </kbd>
                  </label>
                  <input
                    id="pos-tendered-input"
                    ref={tenderedRef}
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashTenderedInput}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setCashTenderedInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void executeSaveBill(true);
                      }
                    }}
                    placeholder={summary.grandTotal.toFixed(0)}
                    className="w-28 px-2 py-1 text-right font-mono text-sm font-bold tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
                  />
                </div>
                {summary.changeToReturn > 0 && (
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200 dark:border-slate-800">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Change to Return
                    </span>
                    <span className="font-mono text-sm font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(summary.changeToReturn)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {paymentMode === 'Credit' && (
              <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pos-credit-paid-input"
                    className="text-xs font-medium text-amber-900 dark:text-amber-200 inline-flex items-center gap-1"
                  >
                    Paid Now (₹)
                    <kbd className="px-1 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-900 rounded">
                      F8
                    </kbd>
                  </label>
                  <input
                    id="pos-credit-paid-input"
                    ref={tenderedRef}
                    type="number"
                    min="0"
                    step="0.01"
                    value={creditPaidNowInput}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => onCreditPaidNowChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void executeSaveBill(true);
                      }
                    }}
                    className="w-28 px-2 py-1 text-right font-mono text-sm font-bold tabular-nums bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-amber-600"
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-800 dark:text-amber-300">
                    Balance Added to Udhari
                  </span>
                  <span className="font-mono font-bold tabular-nums text-amber-900 dark:text-amber-200">
                    {formatCurrency(summary.udhariAdded)}
                  </span>
                </div>
                {!selectedCustomerId && (
                  <label className="flex items-center gap-2 text-[11px] text-amber-900 dark:text-amber-200 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={saveNewUdhariCustomer}
                      onChange={(e) => onSaveNewUdhariCustomerChange(e.target.checked)}
                      className="rounded border-amber-400"
                    />
                    Auto-save customer to Udhari Khata
                  </label>
                )}
              </div>
            )}

            <input
              type="text"
              maxLength={FIELD_LIMITS.notes}
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="Optional bill note or vehicle/trolley ref..."
              className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
            />

            {/* Primary Save & Print Buttons */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={submitting || cart.length === 0}
                onClick={() => void executeSaveBill(true)}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-xl transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {submitting ? 'Saving Bill...' : 'Save & Print Thermal (F10)'}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting || cart.length === 0}
                  onClick={() => void executeSaveBill(false)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
                >
                  Save Only (F9)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearCart();
                    onResetAfterBill();
                    setCashTenderedInput('');
                    focusProductSearch();
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  New Bill (F12)
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* F1 Keyboard Shortcuts Reference Modal */}
      {shortcutsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  <Keyboard className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  Desktop POS Keyboard Shortcuts
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Complete any bill 100% from the keyboard without touching the mouse.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Close shortcuts"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <ShortcutGroup
                title="Fast Item Entry"
                rows={[
                  ['F2 or /', 'Focus Product / Barcode Search'],
                  ['↑ / ↓ + Enter', 'Navigate & add item → focuses Qty'],
                  ['Enter (in Qty)', 'Jump to Rate input'],
                  ['Enter (in Rate)', 'Jump back to Item Search (F2)'],
                  ['Alt + B', 'Open Camera Barcode Scanner'],
                ]}
              />
              <ShortcutGroup
                title="Active Cart Row Controls"
                rows={[
                  ['Alt + ↑ / ↓', 'Select previous / next cart item'],
                  ['Alt + Q / Alt + R', 'Jump to selected row Qty / Rate'],
                  ['Alt + + / Alt + -', 'Increase / decrease selected Qty'],
                  ['Alt + U', 'Switch dual unit (e.g. Bag ↔ Kg)'],
                  ['Alt + Backspace', 'Remove selected item from bill'],
                ]}
              />
              <ShortcutGroup
                title="Customer & Payment"
                rows={[
                  ['F3', 'Search & select saved Customer'],
                  ['Alt + N', 'Add New Customer (keeps cart)'],
                  ['F4', 'Focus Discount (₹) field'],
                  ['F6', 'Switch GST / Non-GST / POS / Challan'],
                  ['F7 or Alt + 1–4', 'Cash / UPI / Card / Credit (Udhari)'],
                  ['F8', 'Focus Cash Received / Paid Now'],
                ]}
              />
              <ShortcutGroup
                title="Checkout, Print & Hold"
                rows={[
                  ['F9 or Ctrl + Enter', 'Save Bill immediately'],
                  ['F10 or Ctrl + P', 'Save Bill & Thermal Print'],
                  ['Alt + H / Alt + P', 'Park (Hold) / Recall parked bill'],
                  ['F12', 'Clear & start fresh bill'],
                  ['F1 / Esc', 'Toggle this help / Return to Search'],
                ]}
              />
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShortcutsOpen(false);
                  focusProductSearch();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                Back to POS (Esc)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ShortcutKeyButton({
  kbd,
  label,
  highlight = false,
  onClick,
}: {
  kbd: string;
  label: string;
  highlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
        highlight
          ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40 hover:bg-amber-500/30'
          : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
      }`}
    >
      <kbd className="px-1 py-0.5 text-[10px] font-mono font-bold bg-slate-950 text-emerald-300 rounded">
        {kbd}
      </kbd>
      <span>{label}</span>
    </button>
  );
}

function ShortcutGroup({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
      <h4 className="font-display text-xs font-bold text-slate-900 dark:text-white">{title}</h4>
      <div className="space-y-1.5">
        {rows.map(([keys, desc]) => (
          <div key={keys} className="flex items-center justify-between gap-3">
            <span className="text-slate-600 dark:text-slate-400">{desc}</span>
            <kbd className="px-1.5 py-0.5 font-mono text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 shrink-0">
              {keys}
            </kbd>
          </div>
        ))}
      </div>
    </div>
  );
}

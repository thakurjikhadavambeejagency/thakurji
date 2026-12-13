import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Download,
  Mail,
  MessageSquare,
  Plus,
  Search,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  Customer,
  InvoiceItem,
  OrderDocType,
  OrderDocument,
  Product,
  RolePermissions,
  Supplier,
  TaxSupplyType,
  WorkspaceSettings,
} from '../types';
import { clampNumber, formatCurrency, formatShortDate } from '../utils/format';
import { exportOrderPdf } from '../utils/exportReports';
import {
  buildEmailHref,
  buildOrderShareText,
  buildSmsHref,
  buildWhatsAppHref,
} from '../utils/shareUtils';

interface OrdersViewProps {
  orders: OrderDocument[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  settings: WorkspaceSettings;
  permissions: RolePermissions;
  onCreateOrder: (payload: {
    docType: OrderDocType;
    taxSupplyType: TaxSupplyType;
    partyId: string;
    partyName: string;
    partyPhone: string;
    partyGstin: string;
    validUntil: string;
    items: InvoiceItem[];
    subtotal: number;
    taxTotal: number;
    discount: number;
    grandTotal: number;
    notes: string;
  }) => Promise<OrderDocument | null>;
  onConvertOrderToInvoice: (order: OrderDocument) => Promise<void>;
  onConvertOrderToPurchase: (order: OrderDocument) => Promise<void>;
  onCancelOrder: (order: OrderDocument) => Promise<void>;
  onDeleteOrder: (order: OrderDocument) => Promise<void>;
}

interface DraftLine {
  productId: string;
  sku: string;
  hsnCode: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  gstRate: number;
  mrp: number;
  costPrice: number;
}

const DOC_TABS: { id: OrderDocType; label: string; short: string; helper: string }[] = [
  {
    id: 'estimate',
    label: 'Estimates & Quotations',
    short: 'Quotations',
    helper: 'Issue price quotes to customers without affecting stock or ledgers.',
  },
  {
    id: 'sale_order',
    label: 'Sale Orders',
    short: 'Sale Orders',
    helper: 'Track confirmed customer orders and convert to Sale Invoices in 1 click.',
  },
  {
    id: 'purchase_order',
    label: 'Purchase Orders',
    short: 'Purchase Orders',
    helper: 'Send stock replenishment orders to suppliers and convert to Purchase Bills.',
  },
];

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  products,
  customers,
  suppliers,
  settings,
  permissions,
  onCreateOrder,
  onConvertOrderToInvoice,
  onConvertOrderToPurchase,
  onCancelOrder,
  onDeleteOrder,
}) => {
  const [activeTab, setActiveTab] = useState<OrderDocType>('estimate');
  const [showBuilder, setShowBuilder] = useState(false);
  const [search, setSearch] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Builder state
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [taxSupplyType, setTaxSupplyType] = useState<TaxSupplyType>('intrastate');
  const [validUntil, setValidUntil] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);

  const isPurchaseOrder = activeTab === 'purchase_order';

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (o.docType !== activeTab) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.partyName.toLowerCase().includes(q) ||
        o.partyPhone.toLowerCase().includes(q)
      );
    });
  }, [orders, activeTab, search]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products
      .filter((p) => p.isActive)
      .filter((p) =>
        !q
          ? true
          : p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            (p.hsnCode || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [products, productQuery]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    for (const line of lines) {
      const base = line.qty * line.unitPrice;
      const tax = base * (line.gstRate / 100);
      subtotal += base;
      taxTotal += tax;
    }
    const safeDisc = clampNumber(discount, 0, subtotal + taxTotal);
    const grandTotal = clampNumber(Math.max(0, subtotal + taxTotal - safeDisc), 0);
    return {
      subtotal: clampNumber(subtotal, 0),
      taxTotal: clampNumber(taxTotal, 0),
      discount: safeDisc,
      grandTotal,
    };
  }, [lines, discount]);

  const addProductLine = (p: Product) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.productId === p.id);
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, qty: l.qty + 1 } : l));
      }
      return [
        ...prev,
        {
          productId: p.id,
          sku: p.sku,
          hsnCode: p.hsnCode || '',
          name: p.name,
          unit: p.unit,
          qty: 1,
          unitPrice: isPurchaseOrder ? p.costPrice : p.sellingPrice,
          gstRate: p.gstRate,
          mrp: p.mrp ?? p.sellingPrice,
          costPrice: p.costPrice,
        },
      ];
    });
  };

  const handleSelectParty = (id: string) => {
    setPartyId(id);
    if (!id) return;
    if (isPurchaseOrder) {
      const s = suppliers.find((sup) => sup.id === id);
      if (s) {
        setPartyName(s.name);
        setPartyPhone(s.phone);
        setPartyGstin(s.gstin);
      }
    } else {
      const c = customers.find((cust) => cust.id === id);
      if (c) {
        setPartyName(c.name);
        setPartyPhone(c.phone);
        setPartyGstin('');
      }
    }
  };

  const resetBuilder = () => {
    setPartyId('');
    setPartyName('');
    setPartyPhone('');
    setPartyGstin('');
    setDiscount(0);
    setNotes('');
    setLines([]);
    setShowBuilder(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partyName.trim() || lines.length === 0) return;
    setSubmitting(true);
    try {
      const items: InvoiceItem[] = lines.map((l) => {
        const base = clampNumber(l.qty * l.unitPrice, 0);
        const lineTax = clampNumber(base * (l.gstRate / 100), 0);
        return {
          productId: l.productId,
          sku: l.sku,
          hsnCode: l.hsnCode || undefined,
          name: l.name,
          unit: l.unit,
          qty: clampNumber(l.qty, 0.001),
          mrp: l.mrp,
          unitPrice: clampNumber(l.unitPrice, 0),
          gstRate: l.gstRate,
          cgstAmount: taxSupplyType === 'intrastate' ? clampNumber(lineTax / 2, 0) : 0,
          sgstAmount: taxSupplyType === 'intrastate' ? clampNumber(lineTax / 2, 0) : 0,
          igstAmount: taxSupplyType === 'interstate' ? lineTax : 0,
          lineTax,
          lineTotal: clampNumber(base + lineTax, 0),
          stockDeductionQty: clampNumber(l.qty, 0.001),
          costPriceSnapshot: l.costPrice,
        };
      });

      const created = await onCreateOrder({
        docType: activeTab,
        taxSupplyType,
        partyId,
        partyName: partyName.trim(),
        partyPhone: partyPhone.trim(),
        partyGstin: partyGstin.trim().toUpperCase(),
        validUntil,
        items,
        subtotal: totals.subtotal,
        taxTotal: totals.taxTotal,
        discount: totals.discount,
        grandTotal: totals.grandTotal,
        notes: notes.trim(),
      });
      if (created) {
        resetBuilder();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const tabMeta = DOC_TABS.find((t) => t.id === activeTab)!;
  const openCount = filteredOrders.filter((o) => o.status === 'open').length;
  const openValue = filteredOrders
    .filter((o) => o.status === 'open')
    .reduce((sum, o) => sum + o.grandTotal, 0);
  const convertedCount = filteredOrders.filter((o) => o.status === 'converted').length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Quotations, Sale Orders & Purchase Orders
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tabMeta.helper}
          </p>
        </div>
        {permissions.canManageOrders && (
          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            {showBuilder ? 'Close Form' : `New ${tabMeta.short.replace(/s$/, '')}`}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {DOC_TABS.map((tab) => {
          const count = orders.filter((o) => o.docType === tab.id && o.status === 'open').length;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setShowBuilder(false);
                setLines([]);
                setPartyId('');
                setPartyName('');
              }}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                active
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              <span>{tab.label}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-xs tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Open {tabMeta.short}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{openCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Open Pipeline Value</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {formatCurrency(openValue)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Converted to Bills</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {convertedCount}
          </p>
        </div>
      </div>

      {/* Create Builder */}
      {showBuilder && permissions.canManageOrders && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm dark:border-blue-900/50 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Create {tabMeta.short.replace(/s$/, '')} (Zero Stock / Ledger Impact)
            </h2>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Convert to final bill in 1 click when confirmed
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Select {isPurchaseOrder ? 'Supplier' : 'Customer'}
              </label>
              <select
                value={partyId}
                onChange={(e) => handleSelectParty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">-- Enter Manually --</option>
                {isPurchaseOrder
                  ? suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))
                  : customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                {isPurchaseOrder ? 'Supplier Name *' : 'Customer Name *'}
              </label>
              <input
                type="text"
                required
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="Party name"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Phone
              </label>
              <input
                type="text"
                value={partyPhone}
                onChange={(e) => setPartyPhone(e.target.value)}
                placeholder="10-digit phone"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Valid Until / Due Date
              </label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Party GSTIN (Optional)
              </label>
              <input
                type="text"
                value={partyGstin}
                onChange={(e) => setPartyGstin(e.target.value.toUpperCase())}
                placeholder="e.g. 09AAACH7409R1ZZ"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tax Supply Type
              </label>
              <select
                value={taxSupplyType}
                onChange={(e) => setTaxSupplyType(e.target.value as TaxSupplyType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="intrastate">Intrastate (CGST + SGST)</option>
                <option value="interstate">Interstate (IGST)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Add Product to Order
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Search item by name / SKU / HSN..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Quick Product Picker Grid */}
          <div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/60">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addProductLine(p)}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate font-semibold text-slate-900 dark:text-white">{p.name}</p>
                  <p className="text-[11px] text-slate-500">
                    Stock: {p.stockQty} {p.unit} • GST {p.gstRate}%
                  </p>
                </div>
                <span className="shrink-0 font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  + {formatCurrency(isPurchaseOrder ? p.costPrice : p.sellingPrice)}
                </span>
              </button>
            ))}
          </div>

          {/* Inline Editable Items Table */}
          {lines.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2 w-24">Qty</th>
                    <th className="px-3 py-2 w-28">Rate (₹)</th>
                    <th className="px-3 py-2 w-20">GST %</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                    <th className="px-3 py-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {lines.map((line, idx) => {
                    const base = line.qty * line.unitPrice;
                    const total = base + base * (line.gstRate / 100);
                    return (
                      <tr key={line.productId} className="bg-white dark:bg-slate-900">
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                          {line.name}
                          <span className="ml-1.5 text-[11px] text-slate-400">({line.unit})</span>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            step="any"
                            min={0.01}
                            value={line.qty}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, qty: Math.max(0.01, Number(e.target.value) || 0) } : l
                                )
                              )
                            }
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            step="any"
                            min={0}
                            value={line.unitPrice}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, unitPrice: Math.max(0, Number(e.target.value) || 0) } : l
                                )
                              )
                            }
                            className="w-24 rounded border border-slate-300 px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={line.gstRate}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, gstRate: Number(e.target.value) } : l))
                              )
                            }
                            className="rounded border border-slate-300 px-1.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          >
                            {[0, 5, 12, 18, 28].map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(total)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-rose-500 hover:text-rose-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-1 flex-wrap gap-3">
              <div className="w-36">
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Discount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={discount}
                  onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="min-w-[200px] flex-1">
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Terms / Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery timeline, validity notes..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-xs text-slate-500">
                  Tax: {formatCurrency(totals.taxTotal)}
                </p>
                <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(totals.grandTotal)}
                </p>
              </div>
              <button
                type="submit"
                disabled={submitting || lines.length === 0 || !partyName.trim()}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Document'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & Orders List */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${tabMeta.short.toLowerCase()} by # or party...`}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <p className="text-xs text-slate-500">{filteredOrders.length} records</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Document #</th>
                <th className="px-4 py-3">Party</th>
                <th className="px-4 py-3">Date / Valid</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    No {tabMeta.label.toLowerCase()} yet. Click &ldquo;New&rdquo; to create one.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const shareMsg = buildOrderShareText(order, settings);
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{order.orderNumber}</p>
                        <p className="text-xs text-slate-500">{order.items.length} items</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">{order.partyName}</p>
                        <p className="text-xs text-slate-500">{order.partyPhone || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        <p>{formatShortDate(order.createdAt)}</p>
                        {order.validUntil && <p className="text-slate-400">Valid: {order.validUntil}</p>}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(order.grandTotal)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
                            order.status === 'converted'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : order.status === 'cancelled'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          {order.status === 'converted' && <CheckCircle2 className="h-3 w-3" />}
                          {order.status.toUpperCase()}
                        </span>
                        {order.convertedRefNumber && (
                          <p className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                            → {order.convertedRefNumber}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {order.status === 'open' && permissions.canManageOrders && (
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={async () => {
                                setBusyId(order.id);
                                try {
                                  if (order.docType === 'purchase_order') {
                                    await onConvertOrderToPurchase(order);
                                  } else {
                                    await onConvertOrderToInvoice(order);
                                  }
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              title={
                                order.docType === 'purchase_order'
                                  ? 'Convert to Purchase Bill (updates stock & supplier)'
                                  : 'Convert to Sale Invoice (deducts stock & updates ledger)'
                              }
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                              {order.docType === 'purchase_order' ? 'To Purchase' : 'To Invoice'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => exportOrderPdf(order, settings)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            title="Download PDF"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={buildWhatsAppHref(order.partyPhone, shareMsg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg border border-emerald-200 p-1.5 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-900/50 dark:text-emerald-400"
                            title="Share on WhatsApp"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </a>
                          <a
                            href={buildSmsHref(order.partyPhone, shareMsg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            title="Share via SMS"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </a>
                          <a
                            href={buildEmailHref('', `${order.orderNumber} from ${settings.businessName}`, shareMsg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            title="Share via Email"
                          >
                            <Mail className="h-3.5 w-3.5" />
                          </a>
                          {order.status === 'open' && permissions.canManageOrders && (
                            <button
                              type="button"
                              onClick={() => onCancelOrder(order)}
                              className="rounded-lg border border-amber-200 p-1.5 text-amber-600 hover:bg-amber-50 dark:border-amber-900/50"
                              title="Cancel Order"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {permissions.canDeleteInvoice && (
                            <button
                              type="button"
                              onClick={() => onDeleteOrder(order)}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50"
                              title="Delete Document"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

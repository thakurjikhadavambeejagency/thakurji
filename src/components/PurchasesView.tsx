import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  InvoiceItem,
  Product,
  PurchaseBill,
  PurchaseDocType,
  RolePermissions,
  Supplier,
  SupplierPaymentMode,
  TaxSupplyType,
  WorkspaceSettings,
} from '../types';
import { clampNumber, formatCurrency, formatShortDate } from '../utils/format';
import { exportPurchaseBillPdf, exportReportTableExcel } from '../utils/exportReports';

interface PurchasesViewProps {
  purchaseBills: PurchaseBill[];
  products: Product[];
  suppliers: Supplier[];
  settings: WorkspaceSettings;
  permissions: RolePermissions;
  onCreatePurchaseBill: (payload: {
    docType: PurchaseDocType;
    taxSupplyType: TaxSupplyType;
    supplierId: string;
    supplierName: string;
    supplierGstin: string;
    supplierInvoiceNo: string;
    paymentMode: SupplierPaymentMode;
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
  }) => Promise<PurchaseBill | null>;
  onDeletePurchaseBill: (bill: PurchaseBill) => Promise<void>;
}

interface DraftPurchaseLine {
  productId: string;
  sku: string;
  hsnCode: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  gstRate: number;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  purchaseBills,
  products,
  suppliers,
  settings,
  permissions,
  onCreatePurchaseBill,
  onDeletePurchaseBill,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [docType, setDocType] = useState<PurchaseDocType>('purchase_bill');
  const [taxSupplyType, setTaxSupplyType] = useState<TaxSupplyType>('intrastate');
  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [paymentMode, setPaymentMode] = useState<SupplierPaymentMode>('Bank Transfer');
  const [amountPaid, setAmountPaid] = useState<string>('');
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [lines, setLines] = useState<DraftPurchaseLine[]>([]);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | PurchaseDocType>('all');
  const [submitting, setSubmitting] = useState(false);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId) || null,
    [suppliers, supplierId]
  );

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
    for (const l of lines) {
      const base = l.qty * l.unitPrice;
      const tax = base * (l.gstRate / 100);
      subtotal += base;
      taxTotal += tax;
    }
    const safeDisc = clampNumber(discount, 0, subtotal + taxTotal);
    const grandTotal = clampNumber(Math.max(0, subtotal + taxTotal - safeDisc), 0);
    const cgstTotal = taxSupplyType === 'intrastate' ? clampNumber(taxTotal / 2, 0) : 0;
    const sgstTotal = taxSupplyType === 'intrastate' ? clampNumber(taxTotal / 2, 0) : 0;
    const igstTotal = taxSupplyType === 'interstate' ? clampNumber(taxTotal, 0) : 0;
    return {
      subtotal: clampNumber(subtotal, 0),
      taxTotal: clampNumber(taxTotal, 0),
      cgstTotal,
      sgstTotal,
      igstTotal,
      discount: safeDisc,
      grandTotal,
    };
  }, [lines, discount, taxSupplyType]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchaseBills.filter((b) => {
      if (filterType !== 'all' && b.docType !== filterType) return false;
      if (!q) return true;
      return (
        b.billNumber.toLowerCase().includes(q) ||
        b.supplierName.toLowerCase().includes(q) ||
        b.supplierInvoiceNo.toLowerCase().includes(q)
      );
    });
  }, [purchaseBills, search, filterType]);

  const stats = useMemo(() => {
    const totalPurchased = purchaseBills
      .filter((b) => b.docType === 'purchase_bill')
      .reduce((s, b) => s + b.grandTotal, 0);
    const totalReturns = purchaseBills
      .filter((b) => b.docType === 'purchase_return')
      .reduce((s, b) => s + b.grandTotal, 0);
    const totalItc = purchaseBills.reduce(
      (s, b) => s + (b.docType === 'purchase_return' ? -b.taxTotal : b.taxTotal),
      0
    );
    return { totalPurchased, totalReturns, totalItc };
  }, [purchaseBills]);

  const addProduct = (p: Product) => {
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
          unitPrice: p.costPrice,
          gstRate: p.gstRate,
        },
      ];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier || lines.length === 0) return;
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
          unitPrice: clampNumber(l.unitPrice, 0),
          gstRate: l.gstRate,
          cgstAmount: taxSupplyType === 'intrastate' ? clampNumber(lineTax / 2, 0) : 0,
          sgstAmount: taxSupplyType === 'intrastate' ? clampNumber(lineTax / 2, 0) : 0,
          igstAmount: taxSupplyType === 'interstate' ? lineTax : 0,
          lineTax,
          lineTotal: clampNumber(base + lineTax, 0),
          stockDeductionQty: clampNumber(l.qty, 0.001),
        };
      });

      const paidValue =
        docType === 'purchase_return'
          ? 0
          : paymentMode === 'Credit'
          ? clampNumber(Number(amountPaid) || 0, 0, totals.grandTotal)
          : amountPaid.trim() === ''
          ? totals.grandTotal
          : clampNumber(Number(amountPaid) || 0, 0, totals.grandTotal);

      const saved = await onCreatePurchaseBill({
        docType,
        taxSupplyType,
        supplierId: selectedSupplier.id,
        supplierName: selectedSupplier.name,
        supplierGstin: selectedSupplier.gstin,
        supplierInvoiceNo: supplierInvoiceNo.trim(),
        paymentMode,
        items,
        subtotal: totals.subtotal,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        taxTotal: totals.taxTotal,
        discount: totals.discount,
        grandTotal: totals.grandTotal,
        amountPaid: paidValue,
        notes: notes.trim(),
      });
      if (saved) {
        setLines([]);
        setSupplierInvoiceNo('');
        setAmountPaid('');
        setDiscount(0);
        setNotes('');
        setShowForm(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportExcel = () => {
    exportReportTableExcel({
      sheetName: 'Purchase Register',
      filename: 'bilkot-purchases',
      columns: [
        'Bill #',
        'Type',
        'Date',
        'Supplier',
        'Supplier Inv #',
        'GSTIN',
        'Taxable',
        'CGST',
        'SGST',
        'IGST',
        'Total',
        'Paid',
        'Mode',
      ],
      rows: filteredBills.map((b) => [
        b.billNumber,
        b.docType === 'purchase_return' ? 'Purchase Return' : 'Purchase Bill',
        formatShortDate(b.createdAt),
        b.supplierName,
        b.supplierInvoiceNo || '—',
        b.supplierGstin || '—',
        b.subtotal,
        b.cgstTotal,
        b.sgstTotal,
        b.igstTotal,
        b.grandTotal,
        b.amountPaid,
        b.paymentMode,
      ]),
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Purchase Bills & Purchase Returns
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Recording a Purchase Bill adds items to stock & supplier payable; Purchase Returns deduct stock & adjust supplier khata.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Export Excel
          </button>
          {permissions.canManagePurchases && (
            <>
              <button
                type="button"
                onClick={() => {
                  setDocType('purchase_bill');
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Purchase Bill
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocType('purchase_return');
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                <RotateCcw className="h-4 w-4" />
                Purchase Return
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Total Purchase Bills</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(stats.totalPurchased)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Purchase Returns (Debit Notes)</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatCurrency(stats.totalReturns)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Net Input Tax Credit (ITC)</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(Math.max(0, stats.totalItc))}
          </p>
        </div>
      </div>

      {/* Entry Form */}
      {showForm && permissions.canManagePurchases && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm dark:border-blue-900/50 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {docType === 'purchase_return' ? (
                <RotateCcw className="h-5 w-5 text-amber-600" />
              ) : (
                <PackageCheck className="h-5 w-5 text-blue-600" />
              )}
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {docType === 'purchase_return'
                  ? 'Record Purchase Return (Deducts Stock & Reduces Supplier Payable)'
                  : 'Record Purchase Bill (Adds Stock & Updates Supplier Payable)'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Supplier *
              </label>
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.gstin ? `(${s.gstin})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Supplier Invoice #
              </label>
              <input
                type="text"
                value={supplierInvoiceNo}
                onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                placeholder="e.g. SUP-2026-884"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                GST Supply Type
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
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as SupplierPaymentMode)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Cheque">Cheque</option>
                <option value="Credit">Credit (Pay Later)</option>
              </select>
            </div>
          </div>

          {/* Product Picker */}
          <div>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="Search stock item to add to purchase bill..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div className="grid max-h-36 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/60">
              {filteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProduct(p)}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">{p.name}</p>
                    <p className="text-[11px] text-slate-500">
                      Current: {p.stockQty} {p.unit} • Cost {formatCurrency(p.costPrice)}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold text-blue-600">+ Add</span>
                </button>
              ))}
            </div>
          </div>

          {lines.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 w-24">Qty</th>
                    <th className="px-3 py-2 w-28">Purchase Rate</th>
                    <th className="px-3 py-2 w-20">GST %</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {lines.map((line, idx) => {
                    const base = line.qty * line.unitPrice;
                    const tot = base + base * (line.gstRate / 100);
                    return (
                      <tr key={line.productId} className="bg-white dark:bg-slate-900">
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                          {line.name} ({line.unit})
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
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                          {formatCurrency(tot)}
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
              <div className="w-32">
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
              {docType === 'purchase_bill' && (
                <div className="w-40">
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Paid Now (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    placeholder={paymentMode === 'Credit' ? '0' : String(totals.grandTotal)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}
              <div className="min-w-[180px] flex-1">
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Transport, batch details..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-xs text-slate-500">
                  {taxSupplyType === 'interstate'
                    ? `IGST: ${formatCurrency(totals.igstTotal)}`
                    : `CGST+SGST: ${formatCurrency(totals.cgstTotal + totals.sgstTotal)}`}
                </p>
                <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(totals.grandTotal)}
                </p>
              </div>
              <button
                type="submit"
                disabled={submitting || !selectedSupplier || lines.length === 0}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting
                  ? 'Saving...'
                  : docType === 'purchase_return'
                  ? 'Save Return'
                  : 'Save Purchase'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Register Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search bill # or supplier..."
                className="rounded-lg border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | PurchaseDocType)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="all">All Purchases</option>
              <option value="purchase_bill">Purchase Bills</option>
              <option value="purchase_return">Purchase Returns</option>
            </select>
          </div>
          <p className="text-xs text-slate-500">{filteredBills.length} entries</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-3">Ref #</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">ITC GST</th>
                <th className="px-4 py-3 text-right">Net Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    No purchase bills recorded yet.
                  </td>
                </tr>
              ) : (
                filteredBills.map((bill) => (
                  <tr key={bill.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{bill.billNumber}</p>
                      <p className="text-xs text-slate-500">
                        {bill.docType === 'purchase_return' ? 'RETURN' : 'BILL'} • {bill.items.length} items
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-white">{bill.supplierName}</p>
                      <p className="text-xs text-slate-500">
                        {bill.supplierInvoiceNo ? `Inv: ${bill.supplierInvoiceNo}` : bill.supplierGstin || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {formatShortDate(bill.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {formatCurrency(bill.taxTotal)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatCurrency(bill.grandTotal)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                          bill.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : bill.status === 'returned'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                        }`}
                      >
                        {bill.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => exportPurchaseBillPdf(bill, settings)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                          title="Download PDF"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {permissions.canDeleteInvoice && (
                          <button
                            type="button"
                            onClick={() => onDeletePurchaseBill(bill)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50"
                            title="Delete Record"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

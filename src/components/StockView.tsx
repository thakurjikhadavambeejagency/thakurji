import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Download,
  Edit3,
  FileSpreadsheet,
  PackagePlus,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Product, RolePermissions, Supplier, WorkspaceSettings } from '../types';
import { FIELD_LIMITS } from '../types';
import { clampNumber, clampString, formatCurrency } from '../utils/format';
import { PRODUCT_CATEGORIES, PRODUCT_UNITS, SECONDARY_UNIT_OPTIONS } from '../utils/starterData';
import { exportStockExcel, exportStockReportPdf } from '../utils/exportReports';
import { formatDualStock, formatQtyClean, getProductDualUnits } from '../utils/units';
import { generateBarcodeSvgDataUrl } from '../utils/shareUtils';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface StockViewProps {
  products: Product[];
  suppliers: Supplier[];
  settings: WorkspaceSettings;
  permissions: RolePermissions;
  onSaveProduct: (
    payload: {
      sku: string;
      barcode: string;
      hsnCode: string;
      name: string;
      category: string;
      unit: string;
      secondaryUnit: string;
      conversionRate: number;
      secondarySellingPrice: number;
      mrp: number;
      costPrice: number;
      sellingPrice: number;
      gstRate: number;
      stockQty: number;
      minStockLevel: number;
      supplierId: string;
      supplierName: string;
      batchNo: string;
      expiryDate: string;
      serialNumbers: string;
    },
    editingId?: string
  ) => Promise<void>;
  onAdjustStock: (product: Product, newQty: number) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onLoadStarterCatalog: () => Promise<void>;
  seeding: boolean;
}

const EMPTY_FORM = {
  sku: '',
  barcode: '',
  hsnCode: '',
  name: '',
  category: 'General Merchandise',
  unit: 'Bag',
  secondaryUnit: 'Kg',
  conversionRate: '50',
  secondarySellingPrice: '',
  mrp: '',
  costPrice: '',
  sellingPrice: '',
  gstRate: '0',
  stockQty: '',
  minStockLevel: '10',
  supplierId: '',
  batchNo: '',
  expiryDate: '',
  serialNumbers: '',
};

export function StockView({
  products,
  suppliers,
  settings,
  permissions,
  onSaveProduct,
  onAdjustStock,
  onDeleteProduct,
  onLoadStarterCatalog,
  seeding,
}: StockViewProps) {
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'set'>('add');
  const [adjustUnitMode, setAdjustUnitMode] = useState<'primary' | 'secondary'>('primary');
  const [adjustValue, setAdjustValue] = useState('10');
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(PRODUCT_CATEGORIES);
    products.forEach((p) => set.add(p.category));
    return ['All', ...Array.from(set)];
  }, [products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'low' && !(p.stockQty > 0 && p.stockQty <= p.minStockLevel)) return false;
      if (stockFilter === 'out' && p.stockQty > 0) return false;
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q)
      );
    });
  }, [products, query, stockFilter, categoryFilter]);

  const stats = useMemo(() => {
    const lowCount = products.filter((p) => p.stockQty > 0 && p.stockQty <= p.minStockLevel).length;
    const outCount = products.filter((p) => p.stockQty <= 0).length;
    const totalCostValue = products.reduce((sum, p) => sum + p.costPrice * p.stockQty, 0);
    const totalRetailValue = products.reduce((sum, p) => sum + p.sellingPrice * p.stockQty, 0);
    return { lowCount, outCount, totalCostValue, totalRetailValue };
  }, [products]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setForm({
      ...EMPTY_FORM,
      sku: `AGR-${String(products.length + 1).padStart(3, '0')}`,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setForm({
      sku: product.sku,
      barcode: product.barcode || '',
      hsnCode: product.hsnCode || '',
      name: product.name,
      category: product.category,
      unit: product.unit,
      secondaryUnit: product.secondaryUnit || '',
      conversionRate:
        product.conversionRate && product.conversionRate > 0 ? String(product.conversionRate) : '',
      secondarySellingPrice:
        product.secondarySellingPrice && product.secondarySellingPrice > 0
          ? String(product.secondarySellingPrice)
          : '',
      mrp: product.mrp ? String(product.mrp) : String(product.sellingPrice),
      costPrice: String(product.costPrice),
      sellingPrice: String(product.sellingPrice),
      gstRate: String(product.gstRate),
      stockQty: String(product.stockQty),
      minStockLevel: String(product.minStockLevel),
      supplierId: product.supplierId,
      batchNo: product.batchNo,
      expiryDate: product.expiryDate,
      serialNumbers: product.serialNumbers || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const name = clampString(form.name, FIELD_LIMITS.productName);
    const sku = clampString(form.sku, FIELD_LIMITS.sku);
    if (!name || !sku) {
      setFormError('Product Name and SKU are required.');
      return;
    }

    const primaryUnit = clampString(form.unit || 'Bag', FIELD_LIMITS.unit);
    const rawSecondaryUnit = clampString(form.secondaryUnit, FIELD_LIMITS.unit);
    const parsedConversion = clampNumber(parseFloat(form.conversionRate) || 0, 0, 1000000);
    const hasValidDual =
      Boolean(rawSecondaryUnit) &&
      rawSecondaryUnit.toLowerCase() !== primaryUnit.toLowerCase() &&
      parsedConversion > 0;

    if (rawSecondaryUnit && rawSecondaryUnit.toLowerCase() === primaryUnit.toLowerCase()) {
      setFormError('Secondary unit must be different from the primary unit (or select None).');
      return;
    }
    if (rawSecondaryUnit && parsedConversion <= 0) {
      setFormError(`Enter how many ${rawSecondaryUnit} are in 1 ${primaryUnit} (e.g., 50).`);
      return;
    }

    const sellingPrice = clampNumber(parseFloat(form.sellingPrice) || 0);
    const parsedSecPrice = clampNumber(parseFloat(form.secondarySellingPrice) || 0);

    const linkedSupplier = suppliers.find((s) => s.id === form.supplierId);
    setSaving(true);
    try {
      await onSaveProduct(
        {
          sku,
          barcode: clampString(form.barcode, FIELD_LIMITS.barcode),
          hsnCode: clampString(form.hsnCode, FIELD_LIMITS.hsnCode),
          name,
          category: clampString(form.category || 'General Merchandise', FIELD_LIMITS.category),
          unit: primaryUnit,
          secondaryUnit: hasValidDual ? rawSecondaryUnit : '',
          conversionRate: hasValidDual ? parsedConversion : 0,
          secondarySellingPrice: hasValidDual ? parsedSecPrice : 0,
          mrp: clampNumber(parseFloat(form.mrp) || sellingPrice),
          costPrice: clampNumber(parseFloat(form.costPrice) || 0),
          sellingPrice,
          gstRate: clampNumber(parseFloat(form.gstRate) || 0, 0, 28),
          stockQty: clampNumber(parseFloat(form.stockQty) || 0),
          minStockLevel: clampNumber(parseFloat(form.minStockLevel) || 0),
          supplierId: linkedSupplier ? linkedSupplier.id : '',
          supplierName: linkedSupplier
            ? clampString(linkedSupplier.name, FIELD_LIMITS.supplierName)
            : '',
          batchNo: clampString(form.batchNo, FIELD_LIMITS.batchNo),
          expiryDate: clampString(form.expiryDate, FIELD_LIMITS.expiryDate),
          serialNumbers: clampString(form.serialNumbers, FIELD_LIMITS.serialNumbers),
        },
        editingProduct?.id
      );
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProduct) return;
    const rawVal = clampNumber(parseFloat(adjustValue) || 0);
    const dual = getProductDualUnits(adjustProduct);
    const deltaPrimary =
      adjustUnitMode === 'secondary' && dual.hasDualUnit && dual.conversionRate > 0
        ? clampNumber(rawVal / dual.conversionRate, 0)
        : rawVal;
    const nextQty =
      adjustMode === 'add'
        ? clampNumber(adjustProduct.stockQty + deltaPrimary, 0)
        : clampNumber(deltaPrimary, 0);
    setSaving(true);
    try {
      await onAdjustStock(adjustProduct, nextQty);
      setAdjustProduct(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Stock Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total SKUs</p>
          <p className="font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {products.length}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Cost Valuation</p>
          <p className="font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {formatCurrency(stats.totalCostValue)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Retail Value (MRP)</p>
          <p className="font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {formatCurrency(stats.totalRetailValue)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Low / Out of Stock</p>
          <p className="font-mono text-xl font-semibold tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            {stats.lowCount} /{' '}
            <span className="text-rose-600 dark:text-rose-400">{stats.outCount}</span>
          </p>
        </div>
      </div>

      {/* Stock Table Container */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search SKU, barcode, product, supplier..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {([
                { id: 'all', label: 'All' },
                { id: 'low', label: `Low (${stats.lowCount})` },
                { id: 'out', label: `Out (${stats.outCount})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStockFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    stockFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter stock by category"
              className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportStockReportPdf(filtered, settings)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => exportStockExcel(filtered)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            {permissions.canEditStock && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Product
              </button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-14 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {products.length === 0
                ? 'Your inventory catalog is empty.'
                : 'No products match your active filters.'}
            </p>
            {products.length === 0 && permissions.canEditStock && (
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onLoadStarterCatalog}
                  disabled={seeding}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {seeding ? 'Loading...' : 'Load Starter Sample Catalog'}
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Add First Product
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Product & SKU</th>
                  <th className="py-2.5 px-2 font-medium">Category</th>
                  <th className="py-2.5 px-2 font-medium text-right">Stock</th>
                  <th className="py-2.5 px-2 font-medium">Status</th>
                  <th className="py-2.5 px-2 font-medium text-right">Cost / MRP</th>
                  <th className="py-2.5 px-2 font-medium text-right">GST</th>
                  <th className="py-2.5 px-2 font-medium">Expiry</th>
                  {permissions.canEditStock && (
                    <th className="py-2.5 pl-2 font-medium text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filtered.map((p) => {
                  const out = p.stockQty <= 0;
                  const low = !out && p.stockQty <= p.minStockLevel;
                  const dual = getProductDualUnits(p);
                  const stockFmt = formatDualStock(p);
                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 pr-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{p.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{p.sku}</span>
                          {p.hsnCode ? ` · HSN ${p.hsnCode}` : ''}
                          {dual.hasDualUnit ? ` · ${dual.conversionLabel}` : ''}
                          {p.barcode ? ` · BC: ${p.barcode}` : ''}
                          {p.supplierName ? ` · ${p.supplierName}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {p.category}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {stockFmt.primaryText}
                        </p>
                        {stockFmt.secondaryText ? (
                          <p className="text-[11px] font-medium text-brand-700 dark:text-blue-400">
                            = {stockFmt.secondaryText}
                          </p>
                        ) : null}
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Min {p.minStockLevel} {p.unit}
                        </p>
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            out
                              ? 'text-rose-600 dark:text-rose-400'
                              : low
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {(out || low) && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                          {out ? 'Out of Stock' : low ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Cost {formatCurrency(p.costPrice)}
                        </p>
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {formatCurrency(p.sellingPrice)} / {p.unit}
                        </p>
                        {dual.hasDualUnit && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(dual.secondaryRate)} / {dual.secondaryUnit}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-2 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {p.gstRate}%
                      </td>
                      <td className="py-3 px-2 text-xs font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {p.expiryDate || '—'}
                      </td>
                      {permissions.canEditStock && (
                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setLabelProduct(p)}
                              title="Generate & Print Barcode Label"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Barcode className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustProduct(p);
                                setAdjustMode('add');
                                setAdjustUnitMode('primary');
                                setAdjustValue('10');
                              }}
                              title="Restock / Adjust Stock"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <PackagePlus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              title="Edit Product"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteProduct(p.id)}
                              title="Delete Product"
                              className="p-1.5 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 my-8">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitProduct} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    SKU Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.sku}
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Barcode (EAN / UPC / Code128)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.barcode}
                      value={form.barcode}
                      onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                      placeholder="Scan or type barcode"
                      className="flex-1 min-w-0 px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setBarcodeScannerOpen(true)}
                      title="Scan barcode with camera"
                      className="px-2.5 py-2 text-xs font-semibold text-brand-700 dark:text-blue-300 bg-brand-50 dark:bg-blue-950/60 hover:bg-brand-100 dark:hover:bg-blue-900/60 border border-brand-200 dark:border-blue-800 rounded-lg shrink-0 cursor-pointer"
                    >
                      <ScanBarcode className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.productName}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Basmati Rice 50kg Bag, LED Bulb 9W, Cotton Shirt"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Primary Unit
                  </label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    GST % (A4 PDF)
                  </label>
                  <select
                    value={form.gstRate}
                    onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {[0, 5, 12, 18, 28].map((r) => (
                      <option key={r} value={String(r)}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Dual Quantity / Pack Conversion (e.g. 1 Bag = 50 Kg) */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Dual Quantity / Pack Conversion (Optional)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Example: 1 Bag = 50 Kg, or 1 Bottle = 500 ml — bill in either unit with auto stock deduction.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Secondary Unit (2nd Qty)
                    </label>
                    <select
                      value={form.secondaryUnit}
                      onChange={(e) => {
                        const nextSec = e.target.value;
                        setForm({
                          ...form,
                          secondaryUnit: nextSec,
                          conversionRate: nextSec ? form.conversionRate || '50' : '',
                          secondarySellingPrice: nextSec ? form.secondarySellingPrice : '',
                        });
                      }}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None (Single Unit)</option>
                      {SECONDARY_UNIT_OPTIONS.filter((u) => u && u.toLowerCase() !== form.unit.toLowerCase()).map(
                        (u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {form.secondaryUnit
                        ? `1 ${form.unit} = ? ${form.secondaryUnit}`
                        : 'Conversion Quantity'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      disabled={!form.secondaryUnit}
                      value={form.conversionRate}
                      onChange={(e) => setForm({ ...form, conversionRate: e.target.value })}
                      placeholder="e.g., 50"
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {form.secondaryUnit ? `Rate / ${form.secondaryUnit} (₹)` : 'Secondary Rate (₹)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={!form.secondaryUnit}
                      value={form.secondarySellingPrice}
                      onChange={(e) => setForm({ ...form, secondarySellingPrice: e.target.value })}
                      placeholder={
                        form.secondaryUnit &&
                        parseFloat(form.sellingPrice) > 0 &&
                        parseFloat(form.conversionRate) > 0
                          ? `Auto: ${(parseFloat(form.sellingPrice) / parseFloat(form.conversionRate)).toFixed(2)}`
                          : 'Auto-calculated'
                      }
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
                    />
                  </div>
                </div>

                {form.secondaryUnit && parseFloat(form.conversionRate) > 0 && (
                  <p className="text-[11px] font-mono text-brand-700 dark:text-blue-400">
                    1 {form.unit} = {formatQtyClean(parseFloat(form.conversionRate))} {form.secondaryUnit}
                    {parseFloat(form.stockQty) > 0
                      ? ` · Total Stock: ${formatQtyClean(parseFloat(form.stockQty) * parseFloat(form.conversionRate))} ${form.secondaryUnit}`
                      : ''}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Cost / {form.unit} (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.costPrice}
                    onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Selling / {form.unit} (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.sellingPrice}
                    onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Stock ({form.unit})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={form.stockQty}
                    onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Reorder ({form.unit})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={form.minStockLevel}
                    onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Supplier
                  </label>
                  <select
                    value={form.supplierId}
                    onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Unassigned</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Batch Number
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.batchNo}
                    value={form.batchNo}
                    onChange={(e) => setForm({ ...form, batchNo: e.target.value })}
                    placeholder="B26-01"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    HSN / SAC Code (GST)
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.hsnCode}
                    value={form.hsnCode}
                    onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                    placeholder="e.g. 3105 / 1209"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Printed MRP (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.mrp}
                    onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                    placeholder="Optional MRP"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Serial Numbers (Comma-sep)
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.serialNumbers}
                    value={form.serialNumbers}
                    onChange={(e) => setForm({ ...form, serialNumbers: e.target.value })}
                    placeholder="Optional SN01, SN02..."
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Stock Adjustment Modal */}
      {adjustProduct && (() => {
        const dual = getProductDualUnits(adjustProduct);
        const stockFmt = formatDualStock(adjustProduct);
        const activeUnitLabel =
          adjustUnitMode === 'secondary' && dual.hasDualUnit
            ? dual.secondaryUnit
            : dual.primaryUnit;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Adjust Stock Level
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {adjustProduct.name} · Current: {stockFmt.primaryText}
                    {stockFmt.secondaryText ? ` (${stockFmt.secondaryText})` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAdjustProduct(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmAdjust} className="space-y-4">
                <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAdjustMode('add')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      adjustMode === 'add'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Add Incoming Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustMode('set')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      adjustMode === 'set'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Set Exact Count
                  </button>
                </div>

                {dual.hasDualUnit && (
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Adjust In Unit ({dual.conversionLabel})
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setAdjustUnitMode('primary')}
                        className={`py-1.5 px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                          adjustUnitMode === 'primary'
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {dual.primaryUnit}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustUnitMode('secondary')}
                        className={`py-1.5 px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                          adjustUnitMode === 'secondary'
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {dual.secondaryUnit}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Quantity ({activeUnitLabel})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={adjustValue}
                    onChange={(e) => setAdjustValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  {dual.hasDualUnit && parseFloat(adjustValue) > 0 && (
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {adjustUnitMode === 'primary'
                        ? `= ${formatQtyClean(parseFloat(adjustValue) * dual.conversionRate)} ${dual.secondaryUnit}`
                        : `= ${formatQtyClean(parseFloat(adjustValue) / dual.conversionRate)} ${dual.primaryUnit}`}
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustProduct(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                  >
                    {saving ? 'Updating...' : 'Update Stock'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
      {/* Barcode Label Generator & Print Modal */}
      {labelProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Barcode Sticker Label
                </h3>
                <p className="text-xs text-slate-500">{labelProduct.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setLabelProduct(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-slate-900">
              <p className="text-xs font-bold uppercase tracking-wide">{settings.businessName}</p>
              <p className="mt-0.5 text-sm font-bold">{labelProduct.name}</p>
              <img
                src={generateBarcodeSvgDataUrl(labelProduct.barcode || labelProduct.sku)}
                alt={labelProduct.sku}
                className="mx-auto my-2 max-w-full"
              />
              <div className="flex items-center justify-between text-xs font-bold">
                <span>MRP: {formatCurrency(labelProduct.mrp ?? labelProduct.sellingPrice)}</span>
                <span>Rate: {formatCurrency(labelProduct.sellingPrice)} / {labelProduct.unit}</span>
              </div>
              {labelProduct.batchNo && (
                <p className="mt-1 text-[10px] text-slate-500">
                  Batch: {labelProduct.batchNo} {labelProduct.expiryDate ? `• Exp: ${labelProduct.expiryDate}` : ''}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <a
                href={generateBarcodeSvgDataUrl(labelProduct.barcode || labelProduct.sku)}
                download={`barcode-${labelProduct.sku}.svg`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                Save SVG
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Label
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner for Product Form */}
      {barcodeScannerOpen && (
        <BarcodeScannerModal
          title="Scan Product Barcode"
          subtitle="Scan the product package barcode to link it for instant POS billing."
          onScan={(code) => {
            setForm((prev) => ({
              ...prev,
              barcode: clampString(code, FIELD_LIMITS.barcode),
            }));
            return { ok: true, message: `Barcode set: ${code}` };
          }}
          onClose={() => setBarcodeScannerOpen(false)}
        />
      )}
    </div>
  );
}

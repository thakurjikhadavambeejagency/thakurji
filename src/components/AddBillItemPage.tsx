import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Minus,
  Plus,
  ScanBarcode,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type { Product } from '../types';
import { clampNumber, formatCurrency } from '../utils/format';
import {
  formatBilledPackEquivalence,
  formatDualStock,
  formatQtyClean,
  getProductDualUnits,
} from '../utils/units';
import { BarcodeScannerModal } from './BarcodeScannerModal';

export interface BillCartLine {
  product: Product;
  unitMode: 'primary' | 'secondary';
  unit: string;
  qty: number;
  unitPrice: number;
}

interface AddBillItemPageProps {
  products: Product[];
  cart: BillCartLine[];
  qtyDrafts: Record<string, string>;
  rateDrafts: Record<string, string>;
  currentBillTotal: number;
  onAddProduct: (product: Product) => { ok: boolean; message: string };
  onStepQty: (productId: string, delta: number) => void;
  onDirectQtyChange: (productId: string, rawVal: string) => void;
  onDirectQtyBlur: (productId: string) => void;
  onDirectRateChange: (productId: string, rawVal: string) => void;
  onDirectRateBlur: (productId: string) => void;
  onSwitchUnit: (productId: string, nextMode: 'primary' | 'secondary') => void;
  onRemoveProduct: (productId: string) => void;
  onBack: () => void;
}

export function AddBillItemPage({
  products,
  cart,
  qtyDrafts,
  rateDrafts,
  currentBillTotal,
  onAddProduct,
  onStepQty,
  onDirectQtyChange,
  onDirectQtyBlur,
  onDirectRateChange,
  onDirectRateBlur,
  onSwitchUnit,
  onRemoveProduct,
  onBack,
}: AddBillItemPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  const qtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const cartByProductId = useMemo(() => {
    const map = new Map<string, BillCartLine>();
    for (const line of cart) {
      map.set(line.product.id, line);
    }
    return map;
  }, [cart]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    activeProducts.forEach((p) => set.add(p.category));
    return ['All', ...Array.from(set).sort()];
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (showSelectedOnly && !cartByProductId.has(p.id)) return false;
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, searchQuery, selectedCategory, showSelectedOnly, cartByProductId]);

  const focusProductQty = (productId: string) => {
    window.setTimeout(() => {
      const el = qtyInputRefs.current[productId];
      if (el) {
        el.focus();
        el.select();
      }
    }, 30);
  };

  const handleAddInline = (product: Product) => {
    const res = onAddProduct(product);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.message });
      return;
    }
    setFeedback(null);
    focusProductQty(product.id);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const raw = searchQuery.trim().toLowerCase();
    if (!raw) return;
    const exact = activeProducts.find(
      (p) =>
        (p.barcode && p.barcode.trim().toLowerCase() === raw) ||
        p.sku.trim().toLowerCase() === raw
    );
    const target = exact || (filteredProducts.length === 1 ? filteredProducts[0] : null);
    if (!target) return;

    e.preventDefault();
    if (cartByProductId.has(target.id)) {
      onStepQty(target.id, 1);
      setFeedback({ type: 'success', text: `Incremented ${target.name}` });
      focusProductQty(target.id);
    } else {
      handleAddInline(target);
    }
    setSearchQuery('');
  };

  const handleBarcodeScanned = (code: string): { ok: boolean; message: string } => {
    const clean = code.trim().toLowerCase();
    const match = activeProducts.find(
      (p) =>
        (p.barcode && p.barcode.trim().toLowerCase() === clean) ||
        p.sku.trim().toLowerCase() === clean
    );
    if (!match) {
      return { ok: false, message: `No item found for barcode "${code.trim()}".` };
    }
    if (cartByProductId.has(match.id)) {
      onStepQty(match.id, 1);
      setFeedback({ type: 'success', text: `Scanned & increased qty: ${match.name}` });
      return { ok: true, message: `+1 ${match.name}` };
    }
    const res = onAddProduct(match);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    return res;
  };

  return (
    <div className="space-y-4 pb-24">
      {/* Top BillBook Navigation Bar */}
      <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Bill
            </button>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                Add Items to Bill
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click + Add on any item to enter Quantity, Unit &amp; Rate right in the same row
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <ScanBarcode className="w-4 h-4" />
              Scan Barcode
            </button>
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Done ({cart.length})
            </button>
          </div>
        </div>

        {/* Search, Category & Filter Row */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search item name, SKU, or scan barcode + Enter..."
              autoFocus
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-600/30 focus:border-brand-600"
            />
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter items by category"
            className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-brand-600"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowSelectedOnly(false)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                !showSelectedOnly
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All ({activeProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setShowSelectedOnly(true)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                showSelectedOnly
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Added ({cart.length})
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs font-medium border ${
            feedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Full-Width BillBook Inline Item List (NO side drawer, NO bottom editor) */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400 px-4">
            {showSelectedOnly
              ? 'No items added to this bill yet. Switch to "All" and click + Add on any item.'
              : 'No matching items found. Add products in the Stock Inventory tab.'}
          </div>
        ) : (
          <>
            {/* Desktop Column Header */}
            <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <div className="col-span-4">Item &amp; Stock</div>
              <div className="col-span-2 text-center">Unit</div>
              <div className="col-span-2 text-center">Quantity</div>
              <div className="col-span-2 text-right">Rate (₹)</div>
              <div className="col-span-2 text-right">Amount</div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredProducts.map((p) => {
                const info = getProductDualUnits(p);
                const dualStock = formatDualStock(p);
                const line = cartByProductId.get(p.id);
                const isAdded = Boolean(line);
                const outOfStock = p.stockQty <= 0;
                const lowStock = !outOfStock && p.stockQty <= p.minStockLevel;

                const qtyDraft = line
                  ? qtyDrafts[p.id] ?? formatQtyClean(line.qty)
                  : '';
                const rateDraft = line
                  ? rateDrafts[p.id] ?? String(line.unitPrice)
                  : '';

                const lineSubtotal = line ? clampNumber(line.qty * line.unitPrice, 0) : 0;
                const lineTax = line
                  ? clampNumber((lineSubtotal * p.gstRate) / 100, 0)
                  : 0;
                const lineTotal = clampNumber(lineSubtotal + lineTax, 0);
                const packNote = line
                  ? formatBilledPackEquivalence(line.qty, line.unitMode, p)
                  : '';

                return (
                  <div
                    key={p.id}
                    className={`px-4 py-3 transition-colors ${
                      isAdded
                        ? 'bg-emerald-50/45 dark:bg-emerald-950/20 border-l-3 border-l-brand-600'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/35 border-l-3 border-l-transparent'
                    }`}
                  >
                    {/* Desktop Single-Row Inline Columns (md+) */}
                    <div className="hidden md:grid md:grid-cols-12 gap-3 items-center">
                      {/* Col 1: Product Info & Stock */}
                      <div className="col-span-4 min-w-0">
                        <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {p.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {p.category}
                          {info.hasDualUnit ? ` · ${info.conversionLabel}` : ''}
                          {' · '}
                          <span
                            className={`font-mono tabular-nums font-medium ${
                              outOfStock
                                ? 'text-rose-600 dark:text-rose-400'
                                : lowStock
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {outOfStock
                              ? 'Out of stock'
                              : `${dualStock.primaryText}${
                                  dualStock.secondaryText ? ` (${dualStock.secondaryText})` : ''
                                }`}
                          </span>
                        </p>
                        {isAdded && packNote && (
                          <p className="text-[11px] font-mono text-brand-700 dark:text-brand-400 mt-0.5 truncate">
                            {packNote}
                          </p>
                        )}
                      </div>

                      {!isAdded ? (
                        <>
                          {/* Unselected: Unit hint */}
                          <div className="col-span-2 text-center text-xs text-slate-600 dark:text-slate-400">
                            {info.hasDualUnit
                              ? `${info.primaryUnit} / ${info.secondaryUnit}`
                              : info.primaryUnit}
                          </div>

                          {/* Unselected: + Add button right in Qty column */}
                          <div className="col-span-2 flex justify-center">
                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => handleAddInline(p)}
                              className="inline-flex items-center gap-1 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add
                            </button>
                          </div>

                          {/* Unselected: Standard Rate */}
                          <div className="col-span-2 text-right font-mono tabular-nums">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(info.primaryRate)}
                            </p>
                            {info.hasDualUnit && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatCurrency(info.secondaryRate)}/{info.secondaryUnit}
                              </p>
                            )}
                          </div>

                          {/* Unselected: Amount placeholder */}
                          <div className="col-span-2 text-right font-mono text-xs text-slate-400 dark:text-slate-600">
                            —
                          </div>
                        </>
                      ) : (
                        <>
                          {/* Selected: Inline Unit Column (Dual-Unit Toggle or Unit Label) */}
                          <div className="col-span-2 flex justify-center">
                            {info.hasDualUnit ? (
                              <div className="inline-flex p-0.5 bg-slate-200/80 dark:bg-slate-800 rounded-md">
                                <button
                                  type="button"
                                  onClick={() => onSwitchUnit(p.id, 'primary')}
                                  className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                                    line!.unitMode === 'primary'
                                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                  }`}
                                >
                                  {info.primaryUnit}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSwitchUnit(p.id, 'secondary')}
                                  className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                                    line!.unitMode === 'secondary'
                                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                  }`}
                                >
                                  {info.secondaryUnit}
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                {line!.unit}
                              </span>
                            )}
                          </div>

                          {/* Selected: Inline Quantity Column (- [input] +) */}
                          <div className="col-span-2 flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onStepQty(p.id, -1)}
                              aria-label={`Decrease quantity for ${p.name}`}
                              className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              ref={(el) => {
                                qtyInputRefs.current[p.id] = el;
                              }}
                              type="number"
                              inputMode="decimal"
                              min="0.01"
                              step="any"
                              value={qtyDraft}
                              onChange={(e) => onDirectQtyChange(p.id, e.target.value)}
                              onBlur={() => onDirectQtyBlur(p.id)}
                              onFocus={(e) => e.currentTarget.select()}
                              aria-label={`Quantity for ${p.name}`}
                              className="w-16 px-1.5 py-1 text-center font-mono text-sm font-bold tabular-nums bg-white dark:bg-slate-950 border border-brand-600/60 dark:border-brand-500/60 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-600/30"
                            />
                            <button
                              type="button"
                              onClick={() => onStepQty(p.id, 1)}
                              aria-label={`Increase quantity for ${p.name}`}
                              className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Selected: Inline Editable Rate (₹) right in its own column */}
                          <div className="col-span-2 flex items-center justify-end gap-1">
                            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                              ₹
                            </span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.01"
                              value={rateDraft}
                              onChange={(e) => onDirectRateChange(p.id, e.target.value)}
                              onBlur={() => onDirectRateBlur(p.id)}
                              onFocus={(e) => e.currentTarget.select()}
                              aria-label={`Rate for ${p.name}`}
                              className="w-24 px-2 py-1 text-right font-mono text-sm font-bold tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-600/30 focus:border-brand-600"
                            />
                          </div>

                          {/* Selected: Live Line Amount + Remove */}
                          <div className="col-span-2 flex items-center justify-end gap-2">
                            <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                              {formatCurrency(lineTotal)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onRemoveProduct(p.id)}
                              aria-label={`Remove ${p.name}`}
                              title="Remove from bill"
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Mobile / Compact Single-Row Inline Columns (< md) */}
                    <div className="md:hidden space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-sm text-slate-900 dark:text-white">
                            {p.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {p.category}
                            {info.hasDualUnit ? ` · ${info.conversionLabel}` : ''}
                          </p>
                          <p
                            className={`text-[11px] font-mono tabular-nums font-medium mt-0.5 ${
                              outOfStock
                                ? 'text-rose-600 dark:text-rose-400'
                                : lowStock
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            Stock:{' '}
                            {outOfStock
                              ? 'Out'
                              : `${dualStock.primaryText}${
                                  dualStock.secondaryText ? ` · ${dualStock.secondaryText}` : ''
                                }`}
                          </p>
                        </div>

                        {!isAdded ? (
                          <div className="text-right shrink-0 flex flex-col items-end gap-1.5">
                            <p className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                              {formatCurrency(info.primaryRate)}/{info.primaryUnit}
                            </p>
                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => handleAddInline(p)}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                              {formatCurrency(lineTotal)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onRemoveProduct(p.id)}
                              aria-label={`Remove ${p.name}`}
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Inline Columns directly inside this same row when Added */}
                      {isAdded && line && (
                        <div className="grid grid-cols-12 gap-2 items-end pt-2 border-t border-slate-200/70 dark:border-slate-800">
                          <div className="col-span-4 space-y-1">
                            <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                              Unit
                            </span>
                            {info.hasDualUnit ? (
                              <div className="grid grid-cols-2 p-0.5 bg-slate-200/80 dark:bg-slate-800 rounded-md">
                                <button
                                  type="button"
                                  onClick={() => onSwitchUnit(p.id, 'primary')}
                                  className={`py-1 text-[11px] font-semibold rounded cursor-pointer ${
                                    line.unitMode === 'primary'
                                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {info.primaryUnit}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSwitchUnit(p.id, 'secondary')}
                                  className={`py-1 text-[11px] font-semibold rounded cursor-pointer ${
                                    line.unitMode === 'secondary'
                                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {info.secondaryUnit}
                                </button>
                              </div>
                            ) : (
                              <p className="py-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                                {line.unit}
                              </p>
                            )}
                          </div>

                          <div className="col-span-4 space-y-1">
                            <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                              Qty ({line.unit})
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onStepQty(p.id, -1)}
                                className="p-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0.01"
                                step="any"
                                value={qtyDraft}
                                onChange={(e) => onDirectQtyChange(p.id, e.target.value)}
                                onBlur={() => onDirectQtyBlur(p.id)}
                                onFocus={(e) => e.currentTarget.select()}
                                className="w-full min-w-0 px-1 py-1 text-center font-mono text-xs font-bold tabular-nums bg-white dark:bg-slate-950 border border-brand-600/60 rounded text-slate-900 dark:text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => onStepQty(p.id, 1)}
                                className="p-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          <div className="col-span-4 space-y-1">
                            <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                              Rate (₹)
                            </span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.01"
                              value={rateDraft}
                              onChange={(e) => onDirectRateChange(p.id, e.target.value)}
                              onBlur={() => onDirectRateBlur(p.id)}
                              onFocus={(e) => e.currentTarget.select()}
                              className="w-full px-2 py-1 text-right font-mono text-xs font-bold tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-white focus:outline-none focus:border-brand-600"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Sticky Bottom BillBook Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 px-4 py-3 shadow-lg">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <ShoppingBag className="w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {cart.length} {cart.length === 1 ? 'item' : 'items'} in bill
              </p>
              <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(currentBillTotal)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Check className="w-4 h-4" />
            View Bill &amp; Save
          </button>
        </div>
      </div>

      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan Item Barcode"
          subtitle="Scan product barcodes to add or increase quantity directly in the list."
          continuous
          onScan={handleBarcodeScanned}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}

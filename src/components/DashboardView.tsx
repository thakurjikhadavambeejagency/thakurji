import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  PackagePlus,
  Printer,
  Receipt,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  Invoice,
  NavSection,
  Product,
  RolePermissions,
  Supplier,
  WorkspaceSettings,
} from '../types';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDateTime,
  toDate,
} from '../utils/format';
import {
  exportInvoicePdf,
  exportSalesExcel,
  exportSalesReportPdf,
} from '../utils/exportReports';

interface DashboardViewProps {
  products: Product[];
  invoices: Invoice[];
  suppliers: Supplier[];
  settings: WorkspaceSettings;
  permissions: RolePermissions;
  loading: boolean;
  onNavigate: (section: NavSection) => void;
  onQuickRestock: (product: Product, addQty: number) => Promise<void>;
  onLoadStarterCatalog: () => Promise<void>;
  onThermalPreview: (invoice: Invoice) => void;
  seeding: boolean;
}

export function DashboardView({
  products,
  invoices,
  suppliers,
  settings,
  permissions,
  loading,
  onNavigate,
  onQuickRestock,
  onLoadStarterCatalog,
  onThermalPreview,
  seeding,
}: DashboardViewProps) {
  const [chartDays, setChartDays] = useState<7 | 30>(7);
  const [restockingId, setRestockingId] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const activeInvoices = invoices.filter((i) => i.status !== 'cancelled');
    let todaySales = 0;
    let todayOrders = 0;
    let monthSales = 0;
    let pendingReceivables = 0;

    for (const inv of activeInvoices) {
      const d = toDate(inv.createdAt);
      const ts = d ? d.getTime() : Date.now();
      if (ts >= startOfToday) {
        todaySales += inv.grandTotal;
        todayOrders += 1;
      }
      if (ts >= startOfMonth) {
        monthSales += inv.grandTotal;
      }
      if (inv.status === 'pending') {
        pendingReceivables += Math.max(0, inv.grandTotal - inv.amountPaid);
      }
    }

    const totalStockValue = products.reduce((sum, p) => sum + p.costPrice * p.stockQty, 0);
    const lowStockItems = products
      .filter((p) => p.stockQty <= p.minStockLevel)
      .sort((a, b) => a.stockQty - b.stockQty);
    const totalPayables = suppliers.reduce((sum, s) => sum + s.balancePayable, 0);

    return {
      todaySales,
      todayOrders,
      monthSales,
      pendingReceivables,
      totalStockValue,
      lowStockItems,
      totalPayables,
    };
  }, [invoices, products, suppliers]);

  const chartData = useMemo(() => {
    const days: { key: string; label: string; sales: number; invoices: number }[] = [];
    const map = new Map<string, { sales: number; invoices: number }>();

    for (let i = chartDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      map.set(key, { sales: 0, invoices: 0 });
      days.push({ key, label, sales: 0, invoices: 0 });
    }

    for (const inv of invoices) {
      if (inv.status === 'cancelled') continue;
      const d = toDate(inv.createdAt);
      if (!d) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) {
        bucket.sales += inv.grandTotal;
        bucket.invoices += 1;
      }
    }

    return days.map((entry) => {
      const bucket = map.get(entry.key)!;
      return {
        label: entry.label,
        sales: Math.round(bucket.sales * 100) / 100,
        invoices: bucket.invoices,
      };
    });
  }, [invoices, chartDays]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, { qty: number; value: number }>();
    for (const p of products) {
      const prev = totals.get(p.category) || { qty: 0, value: 0 };
      prev.qty += p.stockQty;
      prev.value += p.costPrice * p.stockQty;
      totals.set(p.category, prev);
    }
    const list = Array.from(totals.entries())
      .map(([category, data]) => ({ category, ...data }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
    const maxVal = list.reduce((m, c) => Math.max(m, c.value), 1);
    return list.map((item) => ({
      ...item,
      pct: Math.max(4, Math.round((item.value / maxVal) * 100)),
    }));
  }, [products]);

  const handleRestock = async (product: Product) => {
    const addQty = Math.max(10, product.minStockLevel * 2 - product.stockQty);
    setRestockingId(product.id);
    try {
      await onQuickRestock(product, addQty);
    } finally {
      setRestockingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            />
          ))}
        </div>
        <div className="h-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Empty Catalog Onboarding Strip */}
      {products.length === 0 && permissions.canEditStock && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Ready to stock your Bilkot workspace
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Load 8 starter sample products (grocery, electrical, stationery, apparel &amp; hardware with dual units) and 2 sample suppliers to begin billing immediately, or add your own items manually.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onLoadStarterCatalog}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {seeding ? 'Loading Catalog...' : 'Load Starter Sample Catalog'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Add Manually
            </button>
          </div>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Today&apos;s Sales</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCompactCurrency(metrics.todaySales)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.todayOrders} {metrics.todayOrders === 1 ? 'invoice' : 'invoices'} · Month:{' '}
            {formatCompactCurrency(metrics.monthSales)}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Stock Valuation</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCompactCurrency(metrics.totalStockValue)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {products.length} active SKUs tracked at cost
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Low-Stock Alerts</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums ${
              metrics.lowStockItems.length > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {metrics.lowStockItems.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {metrics.lowStockItems.length > 0
              ? 'Items at or below reorder threshold'
              : 'All products healthy in stock'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {permissions.canViewSuppliers ? 'Supplier Payables' : 'Pending Bill Dues'}
          </p>
          <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCompactCurrency(
              permissions.canViewSuppliers ? metrics.totalPayables : metrics.pendingReceivables
            )}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {permissions.canViewSuppliers
              ? `${suppliers.length} suppliers · Credit due: ${formatCompactCurrency(metrics.pendingReceivables)}`
              : 'Unpaid customer credit bills'}
          </p>
        </div>
      </div>

      {/* Main Chart + Category Allocation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Real-Time Sales Trend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily billed revenue synchronized live from Firestore
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setChartDays(7)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    chartDays === 7
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  7 Days
                </button>
                <button
                  type="button"
                  onClick={() => setChartDays(30)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    chartDays === 30
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  30 Days
                </button>
              </div>
              {permissions.canViewReports && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      exportSalesReportPdf(invoices, settings, `Last ${chartDays} Days`)
                    }
                    title="Export Sales PDF"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => exportSalesExcel(invoices)}
                    title="Export Sales Excel"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="bilkotSalesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
                  width={56}
                />
                <Tooltip
                  formatter={(value) => [formatCurrency(Number(value ?? 0)), 'Sales']}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #334155',
                    backgroundColor: '#0f172a',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#1d4ed8"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#bilkotSalesFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Stock by Category
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Top categories by inventory cost value
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="text-xs font-medium text-brand-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              Inventory
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Add stock items to view category valuation.
            </div>
          ) : (
            <div className="space-y-4">
              {categoryBreakdown.map((cat) => (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate pr-2">
                      {cat.category}
                    </span>
                    <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                      {formatCompactCurrency(cat.value)} · {cat.qty} units
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand-600 dark:bg-blue-500"
                      style={{ width: `${cat.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Low-Stock Alerts + Recent Invoices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Low-Stock Alerts */}
        <div className="lg:col-span-6 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Low-Stock Alerts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                SKUs requiring replenishment before stockout
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap cursor-pointer"
            >
              Manage Stock
            </button>
          </div>

          {metrics.lowStockItems.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                No low-stock warnings
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All products are currently above their reorder levels.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Product</th>
                    <th className="py-2 px-2 font-medium text-right">Stock</th>
                    <th className="py-2 px-2 font-medium">State</th>
                    {permissions.canEditStock && (
                      <th className="py-2 pl-2 font-medium text-right">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {metrics.lowStockItems.slice(0, 6).map((item) => {
                    const out = item.stockQty <= 0;
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100 leading-snug">
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {item.sku} · Min {item.minStockLevel} {item.unit}
                          </p>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {item.stockQty}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              out
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            {out ? 'Out of Stock' : 'Low Stock'}
                          </span>
                        </td>
                        {permissions.canEditStock && (
                          <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleRestock(item)}
                              disabled={restockingId === item.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <PackagePlus className="w-3.5 h-3.5" />
                              {restockingId === item.id ? 'Updating...' : 'Restock'}
                            </button>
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

        {/* Recent Invoices */}
        <div className="lg:col-span-6 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Recent Bills
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest counter invoices and payment status
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="text-xs font-medium text-brand-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              {permissions.canCreateInvoice ? 'Open POS Billing' : 'View All Bills'}
            </button>
          </div>

          {invoices.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No invoices recorded yet.
              </p>
              {permissions.canCreateInvoice && (
                <button
                  type="button"
                  onClick={() => onNavigate('billing')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Create First Bill
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Invoice</th>
                    <th className="py-2 px-2 font-medium">Customer</th>
                    <th className="py-2 px-2 font-medium text-right">Total</th>
                    <th className="py-2 pl-2 font-medium text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {invoices.slice(0, 6).map((inv) => (
                    <tr
                      key={inv.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 pr-3">
                        <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {inv.invoiceNumber}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {formatDateTime(inv.createdAt)}
                        </p>
                      </td>
                      <td className="py-2.5 px-2">
                        <p className="text-sm text-slate-800 dark:text-slate-200 truncate max-w-[140px]">
                          {inv.customerName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {inv.paymentMode} ·{' '}
                          <span
                            className={
                              inv.status === 'paid'
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : inv.status === 'pending'
                                ? 'text-amber-600 dark:text-amber-400 font-medium'
                                : 'text-rose-600 dark:text-rose-400 font-medium'
                            }
                          >
                            {inv.status === 'paid'
                              ? 'Paid'
                              : inv.status === 'pending'
                              ? 'Pending'
                              : 'Cancelled'}
                          </span>
                        </p>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatCurrency(inv.grandTotal)}
                      </td>
                      <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onThermalPreview(inv)}
                            title="Thermal Print Receipt"
                            aria-label={`Thermal print ${inv.invoiceNumber}`}
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportInvoicePdf(inv, settings)}
                            title="Download PDF"
                            aria-label={`Download PDF for ${inv.invoiceNumber}`}
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

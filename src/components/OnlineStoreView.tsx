import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  Package,
  QrCode,
  Search,
  Send,
  ShoppingBag,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import type {
  InvoiceItem,
  OnlineOrder,
  OnlineOrderFulfillment,
  OnlineOrderStatus,
  Product,
  RolePermissions,
  WorkspaceSettings,
} from '../types';
import { BILKOT_APP_NAME } from '../types';
import { clampNumber, formatCurrency, formatShortDate } from '../utils/format';
import { generateQrDataUrl } from '../utils/qrCode';
import { buildWhatsAppHref } from '../utils/shareUtils';

interface OnlineStoreViewProps {
  products: Product[];
  onlineOrders: OnlineOrder[];
  settings: WorkspaceSettings;
  permissions: RolePermissions;
  onCreateOnlineOrder: (payload: {
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    fulfillment: OnlineOrderFulfillment;
    items: InvoiceItem[];
    subtotal: number;
    taxTotal: number;
    grandTotal: number;
    notes: string;
  }) => Promise<OnlineOrder | null>;
  onUpdateOrderStatus: (order: OnlineOrder, status: OnlineOrderStatus) => Promise<void>;
  onConvertToInvoice: (order: OnlineOrder) => Promise<void>;
}

export const OnlineStoreView: React.FC<OnlineStoreViewProps> = ({
  products,
  onlineOrders,
  settings,
  permissions,
  onCreateOnlineOrder,
  onUpdateOrderStatus,
  onConvertToInvoice,
}) => {
  const [activeTab, setActiveTab] = useState<'catalog' | 'orders'>('catalog');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [fulfillment, setFulfillment] = useState<OnlineOrderFulfillment>('pickup');
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [storeQr, setStoreQr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const storeUrl = useMemo(() => {
    const base = typeof window !== 'undefined' ? window.location.origin : '';
    const slug = encodeURIComponent(
      (settings.businessName || BILKOT_APP_NAME)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'bilkot-store'
    );
    return `${base}/?store=${slug}`;
  }, [settings.businessName]);

  useEffect(() => {
    let active = true;
    generateQrDataUrl(storeUrl, 220)
      .then((url) => {
        if (active) setStoreQr(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [storeUrl]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive && p.stockQty > 0),
    [products]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    activeProducts.forEach((p) => set.add(p.category || 'General'));
    return ['ALL', ...Array.from(set).sort()];
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (category !== 'ALL' && (p.category || 'General') !== category) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
    });
  }, [activeProducts, search, category]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, qty]) => {
        const p = products.find((prod) => prod.id === productId);
        if (!p) return null;
        const base = clampNumber(qty * p.sellingPrice, 0);
        const lineTax = clampNumber(base * (p.gstRate / 100), 0);
        const item: InvoiceItem = {
          productId: p.id,
          sku: p.sku,
          hsnCode: p.hsnCode || undefined,
          name: p.name,
          unit: p.unit,
          qty,
          mrp: p.mrp ?? p.sellingPrice,
          unitPrice: p.sellingPrice,
          gstRate: p.gstRate,
          cgstAmount: clampNumber(lineTax / 2, 0),
          sgstAmount: clampNumber(lineTax / 2, 0),
          igstAmount: 0,
          lineTax,
          lineTotal: clampNumber(base + lineTax, 0),
          stockDeductionQty: qty,
          costPriceSnapshot: p.costPrice,
        };
        return item;
      })
      .filter(Boolean) as InvoiceItem[];
  }, [cart, products]);

  const cartTotals = useMemo(() => {
    const subtotal = clampNumber(
      cartItems.reduce((s, i) => s + i.qty * i.unitPrice, 0),
      0
    );
    const taxTotal = clampNumber(
      cartItems.reduce((s, i) => s + i.lineTax, 0),
      0
    );
    return { subtotal, taxTotal, grandTotal: clampNumber(subtotal + taxTotal, 0) };
  }, [cartItems]);

  const whatsappCatalogMessage = useMemo(() => {
    const topItems = activeProducts
      .slice(0, 18)
      .map(
        (p, idx) =>
          `${idx + 1}. ${p.name} — ${formatCurrency(p.sellingPrice)} / ${p.unit}${
            p.mrp && p.mrp > p.sellingPrice ? ` (MRP ${formatCurrency(p.mrp)})` : ''
          }`
      );
    return [
      `*${settings.businessName || BILKOT_APP_NAME} — Digital Store Catalog*`,
      settings.storeTagline || 'Order directly for Pickup or Home Delivery!',
      '',
      ...topItems,
      activeProducts.length > 18 ? `... and ${activeProducts.length - 18} more products in stock!` : '',
      '',
      `Store Link: ${storeUrl}`,
      settings.phone ? `Call / WhatsApp to Order: ${settings.phone}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }, [activeProducts, settings, storeUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(storeUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || cartItems.length === 0) return;
    setSubmitting(true);
    try {
      const saved = await onCreateOnlineOrder({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: deliveryAddress.trim(),
        fulfillment,
        items: cartItems,
        subtotal: cartTotals.subtotal,
        taxTotal: cartTotals.taxTotal,
        grandTotal: cartTotals.grandTotal,
        notes: orderNotes.trim(),
      });
      if (saved) {
        setCart({});
        setCustomerName('');
        setCustomerPhone('');
        setDeliveryAddress('');
        setOrderNotes('');
        setActiveTab('orders');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const pendingOrdersCount = onlineOrders.filter(
    (o) => o.status === 'pending' || o.status === 'accepted' || o.status === 'ready'
  ).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Online Store & Digital Catalog
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Share your live inventory catalog on WhatsApp and accept pickup or delivery orders directly into Bilkot.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Link Copied' : 'Copy Catalog Link'}
          </button>
          <a
            href={buildWhatsAppHref('', whatsappCatalogMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Send className="h-4 w-4" />
            Share Catalog on WhatsApp
          </a>
        </div>
      </div>

      {/* Storefront Banner + QR */}
      <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {settings.businessName || BILKOT_APP_NAME} Storefront
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {settings.storeTagline || 'Live stock prices • Pickup & Doorstep Delivery available'}
          </p>
          <p className="font-mono text-xs text-blue-600 dark:text-blue-400">{storeUrl}</p>
          <p className="text-xs text-slate-500">
            {activeProducts.length} in-stock products live • {pendingOrdersCount} active storefront orders
          </p>
        </div>
        {storeQr && (
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <img src={storeQr} alt="Online Store QR" className="h-20 w-20 rounded bg-white p-1" />
            <div className="text-xs">
              <p className="flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                <QrCode className="h-3.5 w-3.5 text-blue-600" />
                Shop Counter QR
              </p>
              <p className="mt-0.5 max-w-[140px] text-[11px] text-slate-500">
                Customers scan or receive WhatsApp link to order.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
            activeTab === 'catalog'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <ShoppingBag className="h-4 w-4" />
          Digital Catalog & Order Entry ({activeProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
            activeTab === 'orders'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Truck className="h-4 w-4" />
          Incoming Store Orders ({onlineOrders.length})
        </button>
      </div>

      {activeTab === 'catalog' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Catalog Grid */}
          <div className="space-y-3 lg:col-span-2">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search catalog items..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredProducts.map((p) => {
                const qty = cart[p.id] || 0;
                return (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{p.name}</h3>
                        <span className="shrink-0 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          {p.stockQty} {p.unit}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">{p.category}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <div>
                        <span className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(p.sellingPrice)}
                        </span>
                        <span className="ml-1 text-xs text-slate-500">/ {p.unit}</span>
                        {p.mrp && p.mrp > p.sellingPrice && (
                          <span className="ml-2 text-xs text-slate-400 line-through">
                            {formatCurrency(p.mrp)}
                          </span>
                        )}
                      </div>
                      {qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => setCart((prev) => ({ ...prev, [p.id]: 1 }))}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          + Add
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) => {
                                const next = Math.max(0, (prev[p.id] || 0) - 1);
                                const copy = { ...prev };
                                if (next === 0) delete copy[p.id];
                                else copy[p.id] = next;
                                return copy;
                              })
                            }
                            className="h-7 w-7 rounded-lg border border-slate-300 font-bold dark:border-slate-700"
                          >
                            -
                          </button>
                          <span className="w-7 text-center text-xs font-bold tabular-nums">{qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) => ({
                                ...prev,
                                [p.id]: Math.min(p.stockQty, (prev[p.id] || 0) + 1),
                              }))
                            }
                            className="h-7 w-7 rounded-lg bg-blue-600 font-bold text-white"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Storefront Cart / Capture Order */}
          <form
            onSubmit={handlePlaceOrder}
            className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Capture Pickup / Delivery Order
              </h3>
              <span className="text-xs font-semibold text-blue-600">{cartItems.length} items</span>
            </div>

            {cartItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800">
                Select products from the catalog to build an incoming pickup or delivery order.
              </p>
            ) : (
              <div className="max-h-44 space-y-1.5 overflow-y-auto border-b border-slate-100 pb-3 dark:border-slate-800">
                {cartItems.map((item) => (
                  <div key={item.productId} className="flex items-center justify-between text-xs">
                    <span className="truncate pr-2 text-slate-700 dark:text-slate-200">
                      {item.name} × {item.qty}
                    </span>
                    <span className="font-semibold tabular-nums">{formatCurrency(item.lineTotal)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFulfillment('pickup')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                  fulfillment === 'pickup'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Package className="h-3.5 w-3.5" />
                Store Pickup
              </button>
              <button
                type="button"
                onClick={() => setFulfillment('delivery')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                  fulfillment === 'delivery'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Truck className="h-3.5 w-3.5" />
                Home Delivery
              </button>
            </div>

            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer Name *"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <input
              type="text"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="WhatsApp / Mobile Number"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {fulfillment === 'delivery' && (
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Delivery Village / Full Address"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            )}
            <input
              type="text"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Delivery time or special note"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-semibold text-slate-500">Order Total (incl. GST)</span>
              <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(cartTotals.grandTotal)}
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting || cartItems.length === 0 || !customerName.trim()}
              className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Saving Order...' : 'Create Storefront Order'}
            </button>
          </form>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Fulfillment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {onlineOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                      No online orders received yet.
                    </td>
                  </tr>
                ) : (
                  onlineOrders.map((order) => (
                    <tr key={order.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{order.orderNumber}</p>
                        <p className="text-xs text-slate-500">
                          {formatShortDate(order.createdAt)} • {order.items.length} items
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">{order.customerName}</p>
                        <p className="text-xs text-slate-500">{order.customerPhone || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold uppercase text-slate-700 dark:text-slate-300">
                          {order.fulfillment}
                        </p>
                        {order.deliveryAddress && (
                          <p className="max-w-[180px] truncate text-slate-500">{order.deliveryAddress}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        {formatCurrency(order.grandTotal)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-semibold uppercase ${
                            order.status === 'converted'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : order.status === 'cancelled'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                          }`}
                        >
                          {order.status}
                        </span>
                        {order.convertedInvoiceNumber && (
                          <p className="mt-0.5 text-[11px] text-emerald-600">→ {order.convertedInvoiceNumber}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {order.status !== 'converted' && order.status !== 'cancelled' && permissions.canCreateInvoice && (
                            <>
                              {order.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateOrderStatus(order, 'ready')}
                                  className="rounded-lg border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-900/50 dark:text-blue-300"
                                >
                                  Mark Ready
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyId === order.id}
                                onClick={async () => {
                                  setBusyId(order.id);
                                  try {
                                    await onConvertToInvoice(order);
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5" />
                                Bill Order
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateOrderStatus(order, 'cancelled')}
                                className="rounded-lg border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                                title="Cancel Order"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </button>
                            </>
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
      )}
    </div>
  );
};

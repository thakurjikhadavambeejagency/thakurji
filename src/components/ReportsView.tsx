import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Search,
} from 'lucide-react';
import type {
  Customer,
  CustomerTransaction,
  ExpenseRecord,
  FinanceAccount,
  Invoice,
  OrderDocument,
  PaymentMode,
  Product,
  PurchaseBill,
  Supplier,
  SupplierTransaction,
  WorkspaceSettings,
} from '../types';
import { formatCurrency, formatShortDate, toDate } from '../utils/format';
import {
  exportFullWorkbookExcel,
  exportReportTableExcel,
  exportReportTablePdf,
} from '../utils/exportReports';
import { formatDualStock } from '../utils/units';

interface ReportsViewProps {
  products: Product[];
  invoices: Invoice[];
  customers: Customer[];
  customerTransactions: CustomerTransaction[];
  suppliers: Supplier[];
  transactions: SupplierTransaction[];
  purchaseBills: PurchaseBill[];
  orders: OrderDocument[];
  financeAccounts: FinanceAccount[];
  expenses: ExpenseRecord[];
  settings: WorkspaceSettings;
}

type DateRangeKey = 'today' | '7d' | '30d' | 'all' | 'custom';
type ReportGroup =
  | 'financial'
  | 'sales_gst'
  | 'purchases_expenses'
  | 'stock_analytics'
  | 'party_aging';

interface ReportDefinition {
  id: string;
  group: ReportGroup;
  title: string;
  description: string;
  build: () => {
    columns: string[];
    rows: (string | number)[][];
    highlight?: string;
  };
}

const GROUP_LABELS: Record<ReportGroup, string> = {
  financial: 'Financial Statements (8)',
  sales_gst: 'Sales & GST Reports (12)',
  purchases_expenses: 'Purchases & Expenses (7)',
  stock_analytics: 'Inventory & Stock (9)',
  party_aging: 'Party, Khata & Aging (8)',
};

function daysSince(dateVal?: unknown): number {
  const d = toDate(dateVal as Parameters<typeof toDate>[0]);
  if (!d) return 0;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}

export function ReportsView({
  products,
  invoices,
  customers,
  customerTransactions,
  suppliers,
  transactions,
  purchaseBills,
  orders,
  financeAccounts,
  expenses,
  settings,
}: ReportsViewProps) {
  const [range, setRange] = useState<DateRangeKey>('30d');
  const [fromDate, setFromDate] = useState('');
  const [toDateVal, setToDateVal] = useState('');
  const [activeGroup, setActiveGroup] = useState<ReportGroup>('financial');
  const [selectedReportId, setSelectedReportId] = useState<string>('pnl_overall');
  const [reportSearch, setReportSearch] = useState('');

  const inRange = (value?: unknown): boolean => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const d = toDate(value as Parameters<typeof toDate>[0]);
    const ts = d ? d.getTime() : Date.now();
    if (range === 'today') return ts >= startOfToday;
    if (range === '7d') return ts >= startOfToday - 6 * 86400000;
    if (range === '30d') return ts >= startOfToday - 29 * 86400000;
    if (range === 'custom') {
      if (fromDate && ts < new Date(`${fromDate}T00:00:00`).getTime()) return false;
      if (toDateVal && ts > new Date(`${toDateVal}T23:59:59`).getTime()) return false;
    }
    return true;
  };

  const rangeLabel = useMemo(() => {
    if (range === 'today') return 'Today';
    if (range === '7d') return 'Last 7 Days';
    if (range === '30d') return 'Last 30 Days';
    if (range === 'custom') return `${fromDate || 'Start'} to ${toDateVal || 'Today'}`;
    return 'All Time';
  }, [range, fromDate, toDateVal]);

  const filteredInvoices = useMemo(
    () => invoices.filter((inv) => inRange(inv.createdAt)),
    [invoices, range, fromDate, toDateVal]
  );
  const activeInvoices = useMemo(
    () => filteredInvoices.filter((i) => i.status !== 'cancelled'),
    [filteredInvoices]
  );
  const filteredPurchases = useMemo(
    () => purchaseBills.filter((b) => inRange(b.createdAt)),
    [purchaseBills, range, fromDate, toDateVal]
  );
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => inRange(e.expenseDate || e.createdAt)),
    [expenses, range, fromDate, toDateVal]
  );

  const productCostMap = useMemo(() => {
    const m = new Map<string, number>();
    products.forEach((p) => m.set(p.id, p.costPrice));
    return m;
  }, [products]);

  const estimateBillCogs = (inv: Invoice): number =>
    inv.items.reduce((sum, item) => {
      const unitCost = item.costPriceSnapshot ?? productCostMap.get(item.productId) ?? item.unitPrice * 0.78;
      const qtyUnits = item.stockDeductionQty ?? item.qty;
      return sum + unitCost * qtyUnits;
    }, 0);

  // Build 44 live business reports across 5 categories
  const allReports: ReportDefinition[] = useMemo(() => {
    const totalSales = activeInvoices.reduce((s, i) => s + i.subtotal, 0);
    const totalSalesGrand = activeInvoices.reduce((s, i) => s + i.grandTotal, 0);
    const totalSalesTax = activeInvoices.reduce((s, i) => s + i.taxTotal, 0);
    const totalDiscount = activeInvoices.reduce((s, i) => s + i.discount, 0);
    const totalCollected = activeInvoices.reduce((s, i) => s + i.amountPaid, 0);
    const totalCogs = activeInvoices.reduce((s, i) => s + estimateBillCogs(i), 0);
    const totalExpenses = filteredExpenses.reduce((s, e) => s + e.amount, 0);
    const totalPurchaseValue = filteredPurchases
      .filter((b) => b.docType === 'purchase_bill')
      .reduce((s, b) => s + b.grandTotal, 0);
    const totalPurchasePaid = filteredPurchases
      .filter((b) => b.docType === 'purchase_bill')
      .reduce((s, b) => s + b.amountPaid, 0);
    const totalPurchaseReturns = filteredPurchases
      .filter((b) => b.docType === 'purchase_return')
      .reduce((s, b) => s + b.grandTotal, 0);
    const grossProfit = totalSales - totalDiscount - totalCogs;
    const netProfit = grossProfit - totalExpenses;

    const cashAndBank = financeAccounts
      .filter((a) => a.type === 'cash' || a.type === 'bank' || a.type === 'upi_card')
      .reduce((s, a) => s + a.balance, 0);
    const stockCostVal = products.reduce((s, p) => s + p.costPrice * p.stockQty, 0);
    const stockRetailVal = products.reduce((s, p) => s + p.sellingPrice * p.stockQty, 0);
    const totalReceivables = customers.reduce((s, c) => s + Math.max(0, c.balanceDue), 0);
    const totalPayables = suppliers.reduce((s, sup) => s + Math.max(0, sup.balancePayable), 0);
    const totalLoans = financeAccounts
      .filter((a) => a.type === 'loan')
      .reduce((s, a) => s + a.balance, 0);

    return [
      // ===================== 1. FINANCIAL STATEMENTS (8) =====================
      {
        id: 'pnl_overall',
        group: 'financial',
        title: 'Profit & Loss Statement (Overall)',
        description: 'Gross revenue, COGS, operating expenses, gross & net profit margin.',
        build: () => ({
          highlight: `Net Profit: ${formatCurrency(netProfit)}`,
          columns: ['Particulars', 'Amount (₹)', '% of Sales'],
          rows: [
            ['Gross Sales (Excl. GST)', totalSales.toFixed(2), '100.0%'],
            ['Less: Discounts Allowed', (-totalDiscount).toFixed(2), totalSales ? `${((totalDiscount / totalSales) * 100).toFixed(1)}%` : '0%'],
            ['Less: Cost of Goods Sold (COGS)', (-totalCogs).toFixed(2), totalSales ? `${((totalCogs / totalSales) * 100).toFixed(1)}%` : '0%'],
            ['Gross Profit', grossProfit.toFixed(2), totalSales ? `${((grossProfit / totalSales) * 100).toFixed(1)}%` : '0%'],
            ['Less: Operating Expenses', (-totalExpenses).toFixed(2), totalSales ? `${((totalExpenses / totalSales) * 100).toFixed(1)}%` : '0%'],
            ['Net Profit / (Loss)', netProfit.toFixed(2), totalSales ? `${((netProfit / totalSales) * 100).toFixed(1)}%` : '0%'],
          ],
        }),
      },
      {
        id: 'pnl_billwise',
        group: 'financial',
        title: 'Bill-wise Profit & Loss',
        description: 'Revenue, estimated cost, and profit margin for every single invoice.',
        build: () => ({
          columns: ['Invoice #', 'Date', 'Customer', 'Net Sale', 'Est. COGS', 'Profit', 'Margin %'],
          rows: activeInvoices.map((inv) => {
            const cogs = estimateBillCogs(inv);
            const rev = inv.subtotal - inv.discount;
            const prof = rev - cogs;
            return [
              inv.invoiceNumber,
              formatShortDate(inv.createdAt),
              inv.customerName,
              rev.toFixed(2),
              cogs.toFixed(2),
              prof.toFixed(2),
              rev > 0 ? `${((prof / rev) * 100).toFixed(1)}%` : '0%',
            ];
          }),
        }),
      },
      {
        id: 'pnl_itemwise',
        group: 'financial',
        title: 'Item-wise Profit & Loss',
        description: 'Profit earned per product across all invoices in the selected period.',
        build: () => {
          const map = new Map<string, { name: string; qty: number; rev: number; cost: number }>();
          activeInvoices.forEach((inv) => {
            inv.items.forEach((item) => {
              const e = map.get(item.productId) || { name: item.name, qty: 0, rev: 0, cost: 0 };
              const cUnit = item.costPriceSnapshot ?? productCostMap.get(item.productId) ?? item.unitPrice * 0.78;
              e.qty += item.qty;
              e.rev += item.qty * item.unitPrice;
              e.cost += cUnit * (item.stockDeductionQty ?? item.qty);
              map.set(item.productId, e);
            });
          });
          return {
            columns: ['Product', 'Qty Sold', 'Revenue', 'Est. Cost', 'Profit', 'Margin %'],
            rows: Array.from(map.values())
              .sort((a, b) => b.rev - b.cost - (a.rev - a.cost))
              .map((r) => [
                r.name,
                Number(r.qty.toFixed(2)),
                r.rev.toFixed(2),
                r.cost.toFixed(2),
                (r.rev - r.cost).toFixed(2),
                r.rev > 0 ? `${(((r.rev - r.cost) / r.rev) * 100).toFixed(1)}%` : '0%',
              ]),
          };
        },
      },
      {
        id: 'balance_sheet',
        group: 'financial',
        title: 'Balance Sheet (Live Snapshot)',
        description: 'Current Assets (Cash, Bank, Inventory, Receivables) vs Liabilities & Equity.',
        build: () => {
          const totalAssets = cashAndBank + stockCostVal + totalReceivables;
          const totalLiabilities = totalPayables + totalLoans;
          const ownerEquity = totalAssets - totalLiabilities;
          return {
            highlight: `Net Worth / Equity: ${formatCurrency(ownerEquity)}`,
            columns: ['Category', 'Account Head', 'Amount (₹)'],
            rows: [
              ['ASSET', 'Cash, Bank & UPI Balances', cashAndBank.toFixed(2)],
              ['ASSET', 'Closing Inventory (at Cost)', stockCostVal.toFixed(2)],
              ['ASSET', 'Accounts Receivable (Customer Udhari)', totalReceivables.toFixed(2)],
              ['TOTAL ASSETS', 'All Current Assets', totalAssets.toFixed(2)],
              ['LIABILITY', 'Accounts Payable (Suppliers)', totalPayables.toFixed(2)],
              ['LIABILITY', 'Loans & Borrowings', totalLoans.toFixed(2)],
              ['EQUITY', 'Owner Capital & Retained Earnings', ownerEquity.toFixed(2)],
            ],
          };
        },
      },
      {
        id: 'day_book',
        group: 'financial',
        title: 'Day Book (All Transactions)',
        description: 'Unified chronological register of Sales, Purchases, Expenses, and Payments.',
        build: () => {
          const entries: { date: string; type: string; ref: string; party: string; inAmt: number; outAmt: number }[] = [];
          activeInvoices.forEach((i) =>
            entries.push({ date: formatShortDate(i.createdAt), type: 'Sale', ref: i.invoiceNumber, party: i.customerName, inAmt: i.amountPaid, outAmt: 0 })
          );
          filteredPurchases.forEach((p) =>
            entries.push({ date: formatShortDate(p.createdAt), type: 'Purchase', ref: p.billNumber, party: p.supplierName, inAmt: 0, outAmt: p.amountPaid })
          );
          filteredExpenses.forEach((e) =>
            entries.push({ date: e.expenseDate, type: `Expense (${e.category})`, ref: e.referenceNo || '—', party: e.title, inAmt: 0, outAmt: e.amount })
          );
          return {
            columns: ['Date', 'Voucher Type', 'Ref #', 'Party / Title', 'Cash In (₹)', 'Cash Out (₹)'],
            rows: entries.map((e) => [e.date, e.type, e.ref, e.party, e.inAmt.toFixed(2), e.outAmt.toFixed(2)]),
          };
        },
      },
      {
        id: 'cash_flow',
        group: 'financial',
        title: 'Cash Flow Statement',
        description: 'Operating cash inflows vs supplier payments and business expenses.',
        build: () => {
          const customerJama = customerTransactions
            .filter((t) => t.type === 'payment' && inRange(t.createdAt))
            .reduce((s, t) => s + t.amount, 0);
          const supplierPayout = transactions
            .filter((t) => t.type === 'payment' && inRange(t.createdAt))
            .reduce((s, t) => s + t.amount, 0);
          const totalIn = totalCollected + customerJama;
          const totalOut = totalPurchasePaid + supplierPayout + totalExpenses;
          return {
            highlight: `Net Cash Flow: ${formatCurrency(totalIn - totalOut)}`,
            columns: ['Cash Flow Activity', 'Inflow (₹)', 'Outflow (₹)', 'Net (₹)'],
            rows: [
              ['Direct Sales Collections', totalCollected.toFixed(2), '0.00', totalCollected.toFixed(2)],
              ['Customer Udhari Collections (Jama)', customerJama.toFixed(2), '0.00', customerJama.toFixed(2)],
              ['Purchase Bill Payments', '0.00', totalPurchasePaid.toFixed(2), (-totalPurchasePaid).toFixed(2)],
              ['Supplier Ledger Settlements', '0.00', supplierPayout.toFixed(2), (-supplierPayout).toFixed(2)],
              ['Operating Expenses Paid', '0.00', totalExpenses.toFixed(2), (-totalExpenses).toFixed(2)],
              ['Net Cash Flow for Period', totalIn.toFixed(2), totalOut.toFixed(2), (totalIn - totalOut).toFixed(2)],
            ],
          };
        },
      },
      {
        id: 'trial_summary',
        group: 'financial',
        title: 'Trial Balance Summary',
        description: 'Debit and Credit summary of key ledger groups.',
        build: () => ({
          columns: ['Ledger Group', 'Debit (₹)', 'Credit (₹)'],
          rows: [
            ['Cash & Bank Accounts', Math.max(0, cashAndBank).toFixed(2), '0.00'],
            ['Inventory Stock', stockCostVal.toFixed(2), '0.00'],
            ['Sundry Debtors (Customers)', totalReceivables.toFixed(2), '0.00'],
            ['Purchases & Direct Cost', totalPurchaseValue.toFixed(2), '0.00'],
            ['Indirect Expenses', totalExpenses.toFixed(2), '0.00'],
            ['Sales Revenue', '0.00', totalSalesGrand.toFixed(2)],
            ['Sundry Creditors (Suppliers)', '0.00', totalPayables.toFixed(2)],
            ['Loans Payable', '0.00', totalLoans.toFixed(2)],
          ],
        }),
      },
      {
        id: 'finance_accounts_summary',
        group: 'financial',
        title: 'Cash, Bank, Cheques & Loans Ledger',
        description: 'Balance sheet of all configured financial accounts and open cheques.',
        build: () => ({
          columns: ['Account Name', 'Type', 'Bank / Ref', 'Status', 'Balance (₹)'],
          rows: financeAccounts.map((a) => [
            a.name,
            a.type.toUpperCase(),
            a.bankName || a.accountNumber || '—',
            a.chequeStatus || 'ACTIVE',
            a.balance.toFixed(2),
          ]),
        }),
      },

      // ===================== 2. SALES & GST (12) =====================
      {
        id: 'sales_register',
        group: 'sales_gst',
        title: 'Complete Sales Register',
        description: 'All active bills with subtotal, GST, discount, grand total, and payment status.',
        build: () => ({
          columns: ['Invoice #', 'Doc Type', 'Date', 'Customer', 'Mode', 'Subtotal', 'GST', 'Total', 'Paid'],
          rows: activeInvoices.map((i) => [
            i.invoiceNumber,
            i.docType || 'gst_invoice',
            formatShortDate(i.createdAt),
            i.customerName,
            i.paymentMode,
            i.subtotal.toFixed(2),
            i.taxTotal.toFixed(2),
            i.grandTotal.toFixed(2),
            i.amountPaid.toFixed(2),
          ]),
        }),
      },
      {
        id: 'gst_sales_only',
        group: 'sales_gst',
        title: 'GST Tax Invoices Register',
        description: 'Filtered register of GST-compliant B2B & B2C invoices.',
        build: () => {
          const list = activeInvoices.filter((i) => i.docType !== 'non_gst_invoice' && i.docType !== 'delivery_challan');
          return {
            columns: ['Invoice #', 'Date', 'Customer', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
            rows: list.map((i) => {
              const inter = i.taxSupplyType === 'interstate';
              return [
                i.invoiceNumber,
                formatShortDate(i.createdAt),
                i.customerName,
                i.customerGstin || 'URP',
                i.subtotal.toFixed(2),
                (i.cgstTotal ?? (inter ? 0 : i.taxTotal / 2)).toFixed(2),
                (i.sgstTotal ?? (inter ? 0 : i.taxTotal / 2)).toFixed(2),
                (i.igstTotal ?? (inter ? i.taxTotal : 0)).toFixed(2),
                i.grandTotal.toFixed(2),
              ];
            }),
          };
        },
      },
      {
        id: 'non_gst_bills',
        group: 'sales_gst',
        title: 'Non-GST Bills of Supply',
        description: 'Bills issued without GST tax charges.',
        build: () => ({
          columns: ['Bill #', 'Date', 'Customer', 'Mode', 'Discount', 'Total'],
          rows: activeInvoices
            .filter((i) => i.docType === 'non_gst_invoice')
            .map((i) => [i.invoiceNumber, formatShortDate(i.createdAt), i.customerName, i.paymentMode, i.discount.toFixed(2), i.grandTotal.toFixed(2)]),
        }),
      },
      {
        id: 'pos_receipts',
        group: 'sales_gst',
        title: 'POS Counter Receipts',
        description: 'Quick retail counter POS receipts.',
        build: () => ({
          columns: ['Receipt #', 'Date', 'Customer', 'Items', 'Mode', 'Total'],
          rows: activeInvoices
            .filter((i) => i.docType === 'pos_receipt')
            .map((i) => [i.invoiceNumber, formatShortDate(i.createdAt), i.customerName, i.items.length, i.paymentMode, i.grandTotal.toFixed(2)]),
        }),
      },
      {
        id: 'delivery_challans',
        group: 'sales_gst',
        title: 'Delivery Challans Register',
        description: 'All goods dispatch delivery challans.',
        build: () => ({
          columns: ['Challan #', 'Date', 'Customer', 'Items', 'Value', 'Vehicle / Notes'],
          rows: activeInvoices
            .filter((i) => i.docType === 'delivery_challan')
            .map((i) => [i.invoiceNumber, formatShortDate(i.createdAt), i.customerName, i.items.length, i.grandTotal.toFixed(2), i.vehicleNo || i.notes || '—']),
        }),
      },
      {
        id: 'payment_mode_split',
        group: 'sales_gst',
        title: 'Payment Mode Collection Summary',
        description: 'Revenue breakdown across Cash, UPI, Card, and Credit/Udhari.',
        build: () => {
          const modes: PaymentMode[] = ['Cash', 'UPI', 'Card', 'Credit'];
          return {
            columns: ['Payment Mode', 'Bills Count', 'Billed Amount (₹)', 'Collected (₹)'],
            rows: modes.map((m) => {
              const list = activeInvoices.filter((i) => i.paymentMode === m);
              return [
                m,
                list.length,
                list.reduce((s, i) => s + i.grandTotal, 0).toFixed(2),
                list.reduce((s, i) => s + i.amountPaid, 0).toFixed(2),
              ];
            }),
          };
        },
      },
      {
        id: 'cashier_sales',
        group: 'sales_gst',
        title: 'Staff / Cashier-wise Sales',
        description: 'Billing count and revenue performance by each staff member.',
        build: () => {
          const map = new Map<string, { count: number; total: number; paid: number }>();
          activeInvoices.forEach((i) => {
            const e = map.get(i.cashierName) || { count: 0, total: 0, paid: 0 };
            e.count += 1;
            e.total += i.grandTotal;
            e.paid += i.amountPaid;
            map.set(i.cashierName, e);
          });
          return {
            columns: ['Staff Member', 'Bills Created', 'Total Billed (₹)', 'Collected (₹)'],
            rows: Array.from(map.entries()).map(([name, v]) => [name, v.count, v.total.toFixed(2), v.paid.toFixed(2)]),
          };
        },
      },
      {
        id: 'discount_report',
        group: 'sales_gst',
        title: 'Discount Allowed Report',
        description: 'Invoices where customer discounts were granted.',
        build: () => ({
          columns: ['Invoice #', 'Date', 'Customer', 'Subtotal', 'Discount (₹)', 'Grand Total'],
          rows: activeInvoices
            .filter((i) => i.discount > 0)
            .map((i) => [i.invoiceNumber, formatShortDate(i.createdAt), i.customerName, i.subtotal.toFixed(2), i.discount.toFixed(2), i.grandTotal.toFixed(2)]),
        }),
      },
      {
        id: 'cancelled_bills',
        group: 'sales_gst',
        title: 'Cancelled Invoices Log',
        description: 'Audit register of cancelled invoices with restored stock.',
        build: () => ({
          columns: ['Invoice #', 'Date', 'Customer', 'Cashier', 'Cancelled Value'],
          rows: filteredInvoices
            .filter((i) => i.status === 'cancelled')
            .map((i) => [i.invoiceNumber, formatShortDate(i.createdAt), i.customerName, i.cashierName, i.grandTotal.toFixed(2)]),
        }),
      },
      {
        id: 'hsn_outward',
        group: 'sales_gst',
        title: 'HSN / SAC Outward Summary',
        description: 'Consolidated HSN-wise taxable value and GST collected.',
        build: () => {
          const map = new Map<string, { hsn: string; rate: number; qty: number; taxable: number; tax: number }>();
          activeInvoices.forEach((inv) => {
            inv.items.forEach((it) => {
              const key = `${it.hsnCode || 'N/A'}::${it.gstRate}`;
              const e = map.get(key) || { hsn: it.hsnCode || 'N/A', rate: it.gstRate, qty: 0, taxable: 0, tax: 0 };
              e.qty += it.qty;
              e.taxable += it.lineTotal - it.lineTax;
              e.tax += it.lineTax;
              map.set(key, e);
            });
          });
          return {
            columns: ['HSN/SAC', 'GST %', 'Total Qty', 'Taxable Value', 'GST Amount'],
            rows: Array.from(map.values()).map((r) => [r.hsn, `${r.rate}%`, Number(r.qty.toFixed(2)), r.taxable.toFixed(2), r.tax.toFixed(2)]),
          };
        },
      },
      {
        id: 'quotations_pipeline',
        group: 'sales_gst',
        title: 'Estimates & Sale Orders Pipeline',
        description: 'All open, converted, and cancelled quotations & sale orders.',
        build: () => ({
          columns: ['Doc #', 'Type', 'Party', 'Valid Until', 'Status', 'Value (₹)'],
          rows: orders
            .filter((o) => o.docType !== 'purchase_order')
            .map((o) => [o.orderNumber, o.docType, o.partyName, o.validUntil || '—', o.status.toUpperCase(), o.grandTotal.toFixed(2)]),
        }),
      },
      {
        id: 'gst_rate_slab',
        group: 'sales_gst',
        title: 'GST Tax Rate Slab Summary',
        description: 'Taxable turnover grouped by 0%, 5%, 12%, 18%, and 28% GST slabs.',
        build: () => {
          const map = new Map<number, { taxable: number; tax: number }>();
          activeInvoices.forEach((inv) =>
            inv.items.forEach((it) => {
              const e = map.get(it.gstRate) || { taxable: 0, tax: 0 };
              e.taxable += it.lineTotal - it.lineTax;
              e.tax += it.lineTax;
              map.set(it.gstRate, e);
            })
          );
          return {
            columns: ['GST Slab', 'Taxable Turnover (₹)', 'Output GST (₹)', 'Gross Value (₹)'],
            rows: Array.from(map.entries())
              .sort((a, b) => a[0] - b[0])
              .map(([rate, v]) => [`${rate}%`, v.taxable.toFixed(2), v.tax.toFixed(2), (v.taxable + v.tax).toFixed(2)]),
          };
        },
      },

      // ===================== 3. PURCHASES & EXPENSES (7) =====================
      {
        id: 'purchase_register',
        group: 'purchases_expenses',
        title: 'Purchase Bills Register',
        description: 'All supplier purchase bills with ITC tax breakdown.',
        build: () => ({
          columns: ['Ref #', 'Supplier Inv', 'Date', 'Supplier', 'Taxable', 'ITC Tax', 'Total', 'Paid'],
          rows: filteredPurchases
            .filter((b) => b.docType === 'purchase_bill')
            .map((b) => [b.billNumber, b.supplierInvoiceNo || '—', formatShortDate(b.createdAt), b.supplierName, b.subtotal.toFixed(2), b.taxTotal.toFixed(2), b.grandTotal.toFixed(2), b.amountPaid.toFixed(2)]),
        }),
      },
      {
        id: 'purchase_returns',
        group: 'purchases_expenses',
        title: 'Purchase Returns Register',
        description: 'Stock returned to suppliers and ITC reversals.',
        build: () => ({
          columns: ['Return #', 'Date', 'Supplier', 'Items', 'ITC Reversed', 'Total Value'],
          rows: filteredPurchases
            .filter((b) => b.docType === 'purchase_return')
            .map((b) => [b.billNumber, formatShortDate(b.createdAt), b.supplierName, b.items.length, b.taxTotal.toFixed(2), b.grandTotal.toFixed(2)]),
        }),
      },
      {
        id: 'supplier_wise_purchases',
        group: 'purchases_expenses',
        title: 'Supplier-wise Purchase Summary',
        description: 'Total purchases, returns, and net payable per distributor.',
        build: () => ({
          columns: ['Supplier', 'GSTIN', 'Total Purchased', 'Total Paid', 'Balance Payable'],
          rows: suppliers.map((s) => [s.name, s.gstin || '—', s.totalPurchased.toFixed(2), s.totalPaid.toFixed(2), s.balancePayable.toFixed(2)]),
        }),
      },
      {
        id: 'purchase_orders_report',
        group: 'purchases_expenses',
        title: 'Purchase Orders Status',
        description: 'Open and converted supplier purchase orders.',
        build: () => ({
          columns: ['PO #', 'Supplier', 'Valid Until', 'Status', 'Total Value'],
          rows: orders
            .filter((o) => o.docType === 'purchase_order')
            .map((o) => [o.orderNumber, o.partyName, o.validUntil || '—', o.status.toUpperCase(), o.grandTotal.toFixed(2)]),
        }),
      },
      {
        id: 'itc_summary',
        group: 'purchases_expenses',
        title: 'Input Tax Credit (ITC) Summary',
        description: 'Eligible CGST, SGST, and IGST input credits from purchases.',
        build: () => {
          const cgst = filteredPurchases.reduce((s, b) => s + (b.docType === 'purchase_return' ? -b.cgstTotal : b.cgstTotal), 0);
          const sgst = filteredPurchases.reduce((s, b) => s + (b.docType === 'purchase_return' ? -b.sgstTotal : b.sgstTotal), 0);
          const igst = filteredPurchases.reduce((s, b) => s + (b.docType === 'purchase_return' ? -b.igstTotal : b.igstTotal), 0);
          return {
            columns: ['Tax Component', 'Output GST (Sales)', 'Input ITC (Purchases)', 'Net Payable'],
            rows: [
              ['Total Tax', totalSalesTax.toFixed(2), Math.max(0, cgst + sgst + igst).toFixed(2), Math.max(0, totalSalesTax - (cgst + sgst + igst)).toFixed(2)],
              ['ITC CGST', '—', Math.max(0, cgst).toFixed(2), '—'],
              ['ITC SGST', '—', Math.max(0, sgst).toFixed(2), '—'],
              ['ITC IGST', '—', Math.max(0, igst).toFixed(2), '—'],
            ],
          };
        },
      },
      {
        id: 'expense_register',
        group: 'purchases_expenses',
        title: 'Business Expense Register',
        description: 'Detailed list of all operating expenses paid.',
        build: () => ({
          columns: ['Date', 'Category', 'Description', 'Account / Mode', 'Reference', 'Amount (₹)'],
          rows: filteredExpenses.map((e) => [e.expenseDate, e.category, e.title, e.accountName || e.paymentMode, e.referenceNo || '—', e.amount.toFixed(2)]),
        }),
      },
      {
        id: 'expense_by_category',
        group: 'purchases_expenses',
        title: 'Category-wise Expense Breakdown',
        description: 'Totals spent on Rent, Transport, Utilities, Salary, etc.',
        build: () => {
          const map = new Map<string, { count: number; total: number }>();
          filteredExpenses.forEach((e) => {
            const v = map.get(e.category) || { count: 0, total: 0 };
            v.count += 1;
            v.total += e.amount;
            map.set(e.category, v);
          });
          return {
            columns: ['Expense Category', 'Entries', 'Total Spent (₹)', '% Share'],
            rows: Array.from(map.entries())
              .sort((a, b) => b[1].total - a[1].total)
              .map(([cat, v]) => [cat, v.count, v.total.toFixed(2), totalExpenses ? `${((v.total / totalExpenses) * 100).toFixed(1)}%` : '0%']),
          };
        },
      },

      // ===================== 4. INVENTORY & STOCK (9) =====================
      {
        id: 'stock_summary',
        group: 'stock_analytics',
        title: 'Complete Stock Summary & Valuation',
        description: 'Live inventory quantities, dual units, cost & retail valuation.',
        build: () => ({
          highlight: `Cost Value: ${formatCurrency(stockCostVal)} | Retail Value: ${formatCurrency(stockRetailVal)}`,
          columns: ['SKU', 'HSN', 'Product', 'Category', 'Stock', 'Cost', 'Rate', 'Cost Value'],
          rows: products.map((p) => {
            const f = formatDualStock(p);
            return [
              p.sku,
              p.hsnCode || '—',
              p.name,
              p.category,
              f.secondaryText ? `${f.primaryText} (${f.secondaryText})` : f.primaryText,
              p.costPrice.toFixed(2),
              p.sellingPrice.toFixed(2),
              (p.costPrice * p.stockQty).toFixed(2),
            ];
          }),
        }),
      },
      {
        id: 'low_stock_alerts',
        group: 'stock_analytics',
        title: 'Low-Stock Reorder Alerts',
        description: 'Products at or below minimum reorder threshold.',
        build: () => ({
          columns: ['SKU', 'Product', 'Current Stock', 'Min Level', 'Shortfall', 'Supplier'],
          rows: products
            .filter((p) => p.stockQty <= p.minStockLevel)
            .map((p) => [p.sku, p.name, `${p.stockQty} ${p.unit}`, `${p.minStockLevel} ${p.unit}`, Math.max(0, p.minStockLevel - p.stockQty), p.supplierName || '—']),
        }),
      },
      {
        id: 'out_of_stock',
        group: 'stock_analytics',
        title: 'Out-of-Stock Items',
        description: 'Zero-stock products needing urgent replenishment.',
        build: () => ({
          columns: ['SKU', 'Product', 'Category', 'Min Level', 'Supplier'],
          rows: products
            .filter((p) => p.stockQty <= 0)
            .map((p) => [p.sku, p.name, p.category, `${p.minStockLevel} ${p.unit}`, p.supplierName || '—']),
        }),
      },
      {
        id: 'item_profit_margins',
        group: 'stock_analytics',
        title: 'Item-wise Profit Margins',
        description: 'Catalog cost vs selling price, MRP, and unit margin percentage.',
        build: () => ({
          columns: ['SKU', 'Product', 'Cost (₹)', 'Selling (₹)', 'MRP (₹)', 'Unit Profit', 'Margin %'],
          rows: products.map((p) => {
            const prof = p.sellingPrice - p.costPrice;
            return [
              p.sku,
              p.name,
              p.costPrice.toFixed(2),
              p.sellingPrice.toFixed(2),
              (p.mrp ?? p.sellingPrice).toFixed(2),
              prof.toFixed(2),
              p.sellingPrice > 0 ? `${((prof / p.sellingPrice) * 100).toFixed(1)}%` : '0%',
            ];
          }),
        }),
      },
      {
        id: 'batch_expiry',
        group: 'stock_analytics',
        title: 'Batch & Expiry Date Tracker',
        description: 'Tracks upcoming product expiries sorted earliest first.',
        build: () => ({
          columns: ['Expiry Date', 'Batch #', 'Product', 'Stock Qty', 'Stock Value (Cost)'],
          rows: products
            .filter((p) => p.expiryDate || p.batchNo)
            .sort((a, b) => (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'))
            .map((p) => [p.expiryDate || '—', p.batchNo || '—', p.name, `${p.stockQty} ${p.unit}`, (p.costPrice * p.stockQty).toFixed(2)]),
        }),
      },
      {
        id: 'serial_register',
        group: 'stock_analytics',
        title: 'Serial Number Inventory Register',
        description: 'Products tracked with serial numbers.',
        build: () => ({
          columns: ['SKU', 'Product', 'Stock Qty', 'Serial Numbers'],
          rows: products
            .filter((p) => p.serialNumbers)
            .map((p) => [p.sku, p.name, `${p.stockQty} ${p.unit}`, p.serialNumbers || '—']),
        }),
      },
      {
        id: 'fast_slow_moving',
        group: 'stock_analytics',
        title: 'Fast & Slow Moving Items',
        description: 'Ranked by quantity sold in the selected period.',
        build: () => {
          const soldMap = new Map<string, number>();
          activeInvoices.forEach((inv) =>
            inv.items.forEach((it) => soldMap.set(it.productId, (soldMap.get(it.productId) || 0) + it.qty))
          );
          return {
            columns: ['Product', 'Category', 'Qty Sold', 'Current Stock', 'Velocity'],
            rows: products
              .map((p) => ({ p, sold: soldMap.get(p.id) || 0 }))
              .sort((a, b) => b.sold - a.sold)
              .map(({ p, sold }) => [
                p.name,
                p.category,
                `${sold} ${p.unit}`,
                `${p.stockQty} ${p.unit}`,
                sold >= 10 ? 'FAST' : sold > 0 ? 'MODERATE' : 'SLOW / DEAD',
              ]),
          };
        },
      },
      {
        id: 'category_stock',
        group: 'stock_analytics',
        title: 'Category-wise Stock Valuation',
        description: 'Inventory count and valuation grouped by product category.',
        build: () => {
          const map = new Map<string, { skus: number; units: number; costVal: number; retailVal: number }>();
          products.forEach((p) => {
            const e = map.get(p.category) || { skus: 0, units: 0, costVal: 0, retailVal: 0 };
            e.skus += 1;
            e.units += p.stockQty;
            e.costVal += p.costPrice * p.stockQty;
            e.retailVal += p.sellingPrice * p.stockQty;
            map.set(p.category, e);
          });
          return {
            columns: ['Category', 'SKUs', 'Total Qty', 'Cost Value (₹)', 'Retail Value (₹)'],
            rows: Array.from(map.entries()).map(([cat, v]) => [cat, v.skus, Number(v.units.toFixed(2)), v.costVal.toFixed(2), v.retailVal.toFixed(2)]),
          };
        },
      },
      {
        id: 'dual_unit_sheet',
        group: 'stock_analytics',
        title: 'Dual-Unit Pack Conversion Sheet',
        description: 'Items configured with primary-to-secondary unit conversions (e.g. 1 Bag = 50 Kg).',
        build: () => ({
          columns: ['Product', 'Primary Unit', 'Secondary Unit', 'Conversion', 'Stock (Primary)', 'Stock (Secondary)'],
          rows: products
            .filter((p) => p.secondaryUnit && (p.conversionRate || 0) > 0)
            .map((p) => [
              p.name,
              p.unit,
              p.secondaryUnit || '',
              `1 ${p.unit} = ${p.conversionRate} ${p.secondaryUnit}`,
              `${p.stockQty} ${p.unit}`,
              `${Number((p.stockQty * (p.conversionRate || 1)).toFixed(2))} ${p.secondaryUnit}`,
            ]),
        }),
      },

      // ===================== 5. PARTY, KHATA & AGING (8) =====================
      {
        id: 'customer_khata',
        group: 'party_aging',
        title: 'Customer Khata (Receivables) Summary',
        description: 'All customers with total billed, jama paid, and balance due.',
        build: () => ({
          highlight: `Total Customer Receivables: ${formatCurrency(totalReceivables)}`,
          columns: ['Customer', 'Phone', 'Village / Address', 'Total Billed', 'Total Jama', 'Balance Due'],
          rows: customers.map((c) => [c.name, c.phone || '—', c.address || '—', c.totalBilled.toFixed(2), c.totalPaid.toFixed(2), c.balanceDue.toFixed(2)]),
        }),
      },
      {
        id: 'supplier_khata',
        group: 'party_aging',
        title: 'Supplier Khata (Payables) Summary',
        description: 'All suppliers with total purchased, paid, and balance payable.',
        build: () => ({
          highlight: `Total Supplier Payables: ${formatCurrency(totalPayables)}`,
          columns: ['Supplier', 'Contact', 'Phone', 'GSTIN', 'Purchased', 'Paid', 'Payable'],
          rows: suppliers.map((s) => [s.name, s.contactPerson || '—', s.phone || '—', s.gstin || '—', s.totalPurchased.toFixed(2), s.totalPaid.toFixed(2), s.balancePayable.toFixed(2)]),
        }),
      },
      {
        id: 'party_pnl',
        group: 'party_aging',
        title: 'Party-wise Profit & Loss',
        description: 'Total revenue and estimated profit generated from each customer.',
        build: () => {
          const map = new Map<string, { bills: number; rev: number; cogs: number }>();
          activeInvoices.forEach((inv) => {
            const e = map.get(inv.customerName) || { bills: 0, rev: 0, cogs: 0 };
            e.bills += 1;
            e.rev += inv.subtotal - inv.discount;
            e.cogs += estimateBillCogs(inv);
            map.set(inv.customerName, e);
          });
          return {
            columns: ['Customer / Party', 'Bills', 'Net Sales (₹)', 'Est. COGS (₹)', 'Profit (₹)', 'Margin %'],
            rows: Array.from(map.entries())
              .sort((a, b) => b[1].rev - b[1].cogs - (a[1].rev - a[1].cogs))
              .map(([name, v]) => [
                name,
                v.bills,
                v.rev.toFixed(2),
                v.cogs.toFixed(2),
                (v.rev - v.cogs).toFixed(2),
                v.rev > 0 ? `${(((v.rev - v.cogs) / v.rev) * 100).toFixed(1)}%` : '0%',
              ]),
          };
        },
      },
      {
        id: 'receivable_aging',
        group: 'party_aging',
        title: 'Customer Receivable Aging (0-30 / 31-60 / 61-90 / 90+)',
        description: 'Overdue customer balances bucketed by age in days.',
        build: () => {
          const buckets = new Map<string, { name: string; d30: number; d60: number; d90: number; d90p: number }>();
          invoices
            .filter((i) => i.status === 'pending' && i.grandTotal - i.amountPaid > 0.01)
            .forEach((inv) => {
              const due = inv.grandTotal - inv.amountPaid;
              const age = daysSince(inv.createdAt);
              const e = buckets.get(inv.customerName) || { name: inv.customerName, d30: 0, d60: 0, d90: 0, d90p: 0 };
              if (age <= 30) e.d30 += due;
              else if (age <= 60) e.d60 += due;
              else if (age <= 90) e.d90 += due;
              else e.d90p += due;
              buckets.set(inv.customerName, e);
            });
          return {
            columns: ['Customer', '0-30 Days', '31-60 Days', '61-90 Days', '90+ Days', 'Total Due'],
            rows: Array.from(buckets.values()).map((r) => [
              r.name,
              r.d30.toFixed(2),
              r.d60.toFixed(2),
              r.d90.toFixed(2),
              r.d90p.toFixed(2),
              (r.d30 + r.d60 + r.d90 + r.d90p).toFixed(2),
            ]),
          };
        },
      },
      {
        id: 'payable_aging',
        group: 'party_aging',
        title: 'Supplier Payable Aging (0-30 / 31-60 / 61-90 / 90+)',
        description: 'Pending supplier dues bucketed by bill age.',
        build: () => {
          const buckets = new Map<string, { name: string; d30: number; d60: number; d90: number; d90p: number }>();
          purchaseBills
            .filter((b) => b.docType === 'purchase_bill' && b.grandTotal - b.amountPaid > 0.01)
            .forEach((b) => {
              const due = b.grandTotal - b.amountPaid;
              const age = daysSince(b.createdAt);
              const e = buckets.get(b.supplierName) || { name: b.supplierName, d30: 0, d60: 0, d90: 0, d90p: 0 };
              if (age <= 30) e.d30 += due;
              else if (age <= 60) e.d60 += due;
              else if (age <= 90) e.d90 += due;
              else e.d90p += due;
              buckets.set(b.supplierName, e);
            });
          return {
            columns: ['Supplier', '0-30 Days', '31-60 Days', '61-90 Days', '90+ Days', 'Total Payable'],
            rows: Array.from(buckets.values()).map((r) => [
              r.name,
              r.d30.toFixed(2),
              r.d60.toFixed(2),
              r.d90.toFixed(2),
              r.d90p.toFixed(2),
              (r.d30 + r.d60 + r.d90 + r.d90p).toFixed(2),
            ]),
          };
        },
      },
      {
        id: 'payment_in_register',
        group: 'party_aging',
        title: 'Payment-In Register (Customer Jama)',
        description: 'All incoming customer payments received.',
        build: () => ({
          columns: ['Date', 'Customer', 'Mode', 'Invoice #', 'Amount (₹)', 'Notes'],
          rows: customerTransactions
            .filter((t) => t.type === 'payment' && inRange(t.createdAt))
            .map((t) => [formatShortDate(t.createdAt), t.customerName, t.paymentMode, t.invoiceNumber || '—', t.amount.toFixed(2), t.notes || '—']),
        }),
      },
      {
        id: 'payment_out_register',
        group: 'party_aging',
        title: 'Payment-Out Register (Supplier Payments)',
        description: 'All outgoing settlements paid to suppliers.',
        build: () => ({
          columns: ['Date', 'Supplier', 'Mode', 'Reference', 'Amount (₹)', 'Notes'],
          rows: transactions
            .filter((t) => t.type === 'payment' && inRange(t.createdAt))
            .map((t) => [formatShortDate(t.createdAt), t.supplierName, t.paymentMode, t.referenceNo || '—', t.amount.toFixed(2), t.notes || '—']),
        }),
      },
      {
        id: 'credit_debit_notes',
        group: 'party_aging',
        title: 'Credit Notes & Debit Notes Register',
        description: 'All customer credit notes and supplier debit notes.',
        build: () => {
          const rows: (string | number)[][] = [];
          customerTransactions
            .filter((t) => t.type === 'credit_note')
            .forEach((t) => rows.push([formatShortDate(t.createdAt), 'CREDIT NOTE', t.customerName, t.amount.toFixed(2), t.notes || '—']));
          transactions
            .filter((t) => t.type === 'debit_note' || t.type === 'purchase_return')
            .forEach((t) => rows.push([formatShortDate(t.createdAt), t.type.toUpperCase(), t.supplierName, t.amount.toFixed(2), t.notes || '—']));
          return {
            columns: ['Date', 'Note Type', 'Party', 'Amount (₹)', 'Notes'],
            rows,
          };
        },
      },
    ];
  }, [
    activeInvoices,
    filteredInvoices,
    filteredPurchases,
    filteredExpenses,
    products,
    customers,
    customerTransactions,
    suppliers,
    transactions,
    orders,
    financeAccounts,
    productCostMap,
  ]);

  const visibleReportList = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    if (q) {
      return allReports.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q)
      );
    }
    return allReports.filter((r) => r.group === activeGroup);
  }, [allReports, activeGroup, reportSearch]);

  const activeReport =
    allReports.find((r) => r.id === selectedReportId) || visibleReportList[0] || allReports[0];

  const activeData = useMemo(() => activeReport.build(), [activeReport]);

  return (
    <div className="space-y-5">
      {/* Header & Date Range */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
            <BarChart3 className="h-5 w-5 text-blue-600" />
            Business Intelligence & 44+ Financial Reports
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Period: {rangeLabel} • Live view & 1-click PDF / Excel (.xlsx) export for every report
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: 'all', label: 'All' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  range === opt.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              exportFullWorkbookExcel(products, filteredInvoices, suppliers, transactions)
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-600 dark:bg-slate-100 dark:text-slate-900"
          >
            <Layers className="h-3.5 w-3.5" />
            CA Workbook (.xlsx)
          </button>
        </div>
      </div>

      {range === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900">
          <span>From</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
          />
          <span>To</span>
          <input
            type="date"
            value={toDateVal}
            onChange={(e) => setToDateVal(e.target.value)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      )}

      {/* Group Tabs */}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(GROUP_LABELS) as ReportGroup[]).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => {
              setActiveGroup(g);
              setReportSearch('');
              const first = allReports.find((r) => r.group === g);
              if (first) setSelectedReportId(first.id);
            }}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeGroup === g && !reportSearch
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {GROUP_LABELS[g]}
          </button>
        ))}
      </div>

      {/* Main Split: Report Catalog Sidebar + Live Preview & Export */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={reportSearch}
              onChange={(e) => setReportSearch(e.target.value)}
              placeholder={`Search all ${allReports.length} reports...`}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="max-h-[540px] space-y-1 overflow-y-auto pr-1">
            {visibleReportList.map((rep) => {
              const selected = activeReport.id === rep.id;
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => setSelectedReportId(rep.id)}
                  className={`w-full rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-blue-50 text-blue-900 ring-1 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-100 dark:ring-blue-800'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <p className="text-xs font-bold">{rep.title}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {rep.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Report Viewer */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {activeReport.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeReport.description} ({activeData.rows.length} rows)
              </p>
              {activeData.highlight && (
                <p className="mt-1 text-xs font-bold text-blue-600 dark:text-blue-400">
                  {activeData.highlight}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportReportTablePdf({
                    title: activeReport.title,
                    subtitle: `Period: ${rangeLabel}`,
                    columns: activeData.columns,
                    rows: activeData.rows,
                    filename: `bilkot-${activeReport.id}`,
                    settings,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                Export PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportTableExcel({
                    sheetName: activeReport.title,
                    columns: activeData.columns,
                    rows: activeData.rows,
                    filename: `bilkot-${activeReport.id}`,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Export Excel
                <Download className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="max-h-[540px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  {activeData.columns.map((col) => (
                    <th key={col} className="whitespace-nowrap px-4 py-2.5 font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeData.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeData.columns.length}
                      className="px-4 py-12 text-center text-sm text-slate-500"
                    >
                      No matching data in &ldquo;{rangeLabel}&rdquo;. Try switching the date range to All.
                    </td>
                  </tr>
                ) : (
                  activeData.rows.slice(0, 200).map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-800 dark:text-slate-200"
                        >
                          {String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

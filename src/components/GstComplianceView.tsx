import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Landmark,
  Truck,
} from 'lucide-react';
import type {
  Invoice,
  PurchaseBill,
  RolePermissions,
  WorkspaceSettings,
} from '../types';
import { formatCurrency, formatShortDate, getTodayIsoDate, toDate } from '../utils/format';
import {
  exportEwayBillPdf,
  exportReportTableExcel,
  exportReportTablePdf,
} from '../utils/exportReports';

interface GstComplianceViewProps {
  invoices: Invoice[];
  purchaseBills: PurchaseBill[];
  settings: WorkspaceSettings;
  permissions: RolePermissions;
  onSaveInvoiceCompliance: (
    invoiceId: string,
    compliance: { ewayBillNo: string; vehicleNo: string; transporterName: string; irn: string }
  ) => Promise<void>;
}

type GstTab = 'gstr1' | 'gstr2' | 'gstr3b' | 'gstr9' | 'hsn' | 'eway';

function getTaxSplit(inv: Invoice) {
  const isInter = inv.taxSupplyType === 'interstate';
  const cgst = inv.cgstTotal ?? (isInter ? 0 : inv.taxTotal / 2);
  const sgst = inv.sgstTotal ?? (isInter ? 0 : inv.taxTotal / 2);
  const igst = inv.igstTotal ?? (isInter ? inv.taxTotal : 0);
  return { cgst, sgst, igst };
}

export const GstComplianceView: React.FC<GstComplianceViewProps> = ({
  invoices,
  purchaseBills,
  settings,
  permissions,
  onSaveInvoiceCompliance,
}) => {
  const [activeTab, setActiveTab] = useState<GstTab>('gstr1');
  const [monthFilter, setMonthFilter] = useState(() => getTodayIsoDate().slice(0, 7)); // YYYY-MM or ''

  // E-Way / E-Invoice form state
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [ewayBillNo, setEwayBillNo] = useState('');
  const [transporterName, setTransporterName] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [distanceKm, setDistanceKm] = useState('25');
  const [savingMeta, setSavingMeta] = useState(false);

  const gstInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.status === 'cancelled') return false;
      if (inv.docType === 'non_gst_invoice' || inv.docType === 'delivery_challan') return false;
      if (!monthFilter) return true;
      const d = toDate(inv.createdAt);
      if (!d) return true;
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return ym === monthFilter;
    });
  }, [invoices, monthFilter]);

  const periodPurchases = useMemo(() => {
    return purchaseBills.filter((b) => {
      if (!monthFilter) return true;
      const d = toDate(b.createdAt);
      if (!d) return true;
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return ym === monthFilter;
    });
  }, [purchaseBills, monthFilter]);

  const taxSummary = useMemo(() => {
    let outTaxable = 0;
    let outCgst = 0;
    let outSgst = 0;
    let outIgst = 0;
    let b2bCount = 0;
    let b2cCount = 0;
    for (const inv of gstInvoices) {
      outTaxable += inv.subtotal;
      const s = getTaxSplit(inv);
      outCgst += s.cgst;
      outSgst += s.sgst;
      outIgst += s.igst;
      if (inv.customerGstin) b2bCount += 1;
      else b2cCount += 1;
    }

    let inTaxable = 0;
    let itcCgst = 0;
    let itcSgst = 0;
    let itcIgst = 0;
    for (const b of periodPurchases) {
      const sign = b.docType === 'purchase_return' ? -1 : 1;
      inTaxable += sign * b.subtotal;
      itcCgst += sign * b.cgstTotal;
      itcSgst += sign * b.sgstTotal;
      itcIgst += sign * b.igstTotal;
    }

    const totalOutTax = outCgst + outSgst + outIgst;
    const totalItc = Math.max(0, itcCgst + itcSgst + itcIgst);
    const netPayable = Math.max(0, totalOutTax - totalItc);

    return {
      outTaxable,
      outCgst,
      outSgst,
      outIgst,
      totalOutTax,
      b2bCount,
      b2cCount,
      inTaxable,
      itcCgst: Math.max(0, itcCgst),
      itcSgst: Math.max(0, itcSgst),
      itcIgst: Math.max(0, itcIgst),
      totalItc,
      netPayable,
    };
  }, [gstInvoices, periodPurchases]);

  const hsnRows = useMemo(() => {
    const map = new Map<
      string,
      {
        hsn: string;
        gstRate: number;
        unit: string;
        qty: number;
        taxable: number;
        cgst: number;
        sgst: number;
        igst: number;
        total: number;
      }
    >();

    for (const inv of gstInvoices) {
      const isInter = inv.taxSupplyType === 'interstate';
      for (const item of inv.items) {
        const hsn = (item.hsnCode || 'UNSPECIFIED').trim() || 'UNSPECIFIED';
        const key = `${hsn}::${item.gstRate}::${item.unit}`;
        const existing = map.get(key) || {
          hsn,
          gstRate: item.gstRate,
          unit: item.unit,
          qty: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: 0,
        };
        const taxable = Math.max(0, item.lineTotal - item.lineTax);
        existing.qty += item.qty;
        existing.taxable += taxable;
        existing.cgst += item.cgstAmount ?? (isInter ? 0 : item.lineTax / 2);
        existing.sgst += item.sgstAmount ?? (isInter ? 0 : item.lineTax / 2);
        existing.igst += item.igstAmount ?? (isInter ? item.lineTax : 0);
        existing.total += item.lineTotal;
        map.set(key, existing);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [gstInvoices]);

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId) || gstInvoices[0] || null,
    [invoices, selectedInvoiceId, gstInvoices]
  );

  const handleSelectInvoiceForEway = (id: string) => {
    setSelectedInvoiceId(id);
    const inv = invoices.find((i) => i.id === id);
    if (inv) {
      setEwayBillNo(inv.ewayBillNo || '');
      setTransporterName(inv.transporterName || '');
      setVehicleNo(inv.vehicleNo || '');
    }
  };

  const generateIrnReference = (inv: Invoice): string => {
    const cleanNum = inv.invoiceNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const gstin = (settings.gstin || 'URP000000000000').slice(0, 15).toUpperCase();
    return `IRN-${gstin.slice(0, 6)}-${cleanNum}-${Date.now().toString(36).toUpperCase()}`;
  };

  const handleDownloadEInvoiceJson = (inv: Invoice) => {
    const split = getTaxSplit(inv);
    const irn = inv.irn || generateIrnReference(inv);
    const nicPayload = {
      Version: '1.1',
      IrnRef: irn,
      TranDtls: { TaxSch: 'GST', SupTyp: inv.customerGstin ? 'B2B' : 'B2C' },
      DocDtls: {
        Typ: 'INV',
        No: inv.invoiceNumber,
        Dt: formatShortDate(inv.createdAt),
      },
      SellerDtls: {
        Gstin: settings.gstin || '',
        LglNm: settings.businessName,
        Addr1: settings.address || '',
        Stcd: settings.stateName || '',
        Ph: settings.phone || '',
      },
      BuyerDtls: {
        Gstin: inv.customerGstin || 'URP',
        LglNm: inv.customerName,
        Ph: inv.customerPhone || '',
      },
      ItemList: inv.items.map((item, idx) => ({
        SlNo: String(idx + 1),
        PrdDesc: item.name,
        HsnCd: item.hsnCode || '',
        Qty: item.qty,
        Unit: item.unit,
        UnitPrice: item.unitPrice,
        TotAmt: Number((item.lineTotal - item.lineTax).toFixed(2)),
        GstRt: item.gstRate,
        CgstAmt: Number((item.cgstAmount ?? 0).toFixed(2)),
        SgstAmt: Number((item.sgstAmount ?? 0).toFixed(2)),
        IgstAmt: Number((item.igstAmount ?? 0).toFixed(2)),
        TotItemVal: Number(item.lineTotal.toFixed(2)),
      })),
      ValDtls: {
        AssVal: Number(inv.subtotal.toFixed(2)),
        CgstVal: Number(split.cgst.toFixed(2)),
        SgstVal: Number(split.sgst.toFixed(2)),
        IgstVal: Number(split.igst.toFixed(2)),
        Discount: Number(inv.discount.toFixed(2)),
        TotInvVal: Number(inv.grandTotal.toFixed(2)),
      },
      EwbDtls: {
        EwbNo: ewayBillNo || inv.ewayBillNo || '',
        TransName: transporterName || inv.transporterName || '',
        VehNo: vehicleNo || inv.vehicleNo || '',
        Distance: Number(distanceKm) || 0,
      },
    };
    const blob = new Blob([JSON.stringify(nicPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `einvoice-${inv.invoiceNumber}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveAndPrintEway = async () => {
    if (!selectedInvoice) return;
    setSavingMeta(true);
    try {
      const ewbNo =
        ewayBillNo.trim() || `EWB${Date.now().toString().slice(-9)}`;
      const irn = selectedInvoice.irn || generateIrnReference(selectedInvoice);
      if (permissions.canCreateInvoice) {
        await onSaveInvoiceCompliance(selectedInvoice.id, {
          ewayBillNo: ewbNo,
          vehicleNo: vehicleNo.trim().toUpperCase(),
          transporterName: transporterName.trim(),
          irn,
        });
      }
      setEwayBillNo(ewbNo);
      exportEwayBillPdf(selectedInvoice, settings, {
        ewayBillNo: ewbNo,
        transporterName: transporterName.trim(),
        vehicleNo: vehicleNo.trim().toUpperCase(),
        distanceKm,
      });
    } finally {
      setSavingMeta(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            GST Filing & E-Compliance Hub
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ready-to-file GSTR-1, GSTR-2, GSTR-3B, GSTR-9, HSN/SAC Summary, E-Invoice JSON & E-Way Bill generator.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-500">Tax Period:</label>
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          {monthFilter && (
            <button
              type="button"
              onClick={() => setMonthFilter('')}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              All Time
            </button>
          )}
        </div>
      </div>

      {/* GST Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Outward Output GST (GSTR-1)</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {formatCurrency(taxSummary.totalOutTax)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            B2B: {taxSummary.b2bCount} • B2C: {taxSummary.b2cCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Eligible Input Tax Credit (GSTR-2)</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(taxSummary.totalItc)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            From {periodPurchases.length} purchase bills
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Net GST Payable (GSTR-3B)</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {formatCurrency(taxSummary.netPayable)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Output Tax minus ITC</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Registered GSTIN</p>
          <p className="mt-1 truncate text-base font-bold text-slate-900 dark:text-white">
            {settings.gstin || 'Not Configured'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            State: {settings.stateName || 'Set in Settings'}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {(
          [
            ['gstr1', 'GSTR-1 (Sales)'],
            ['gstr2', 'GSTR-2 (Purchases / ITC)'],
            ['gstr3b', 'GSTR-3B (Net Return)'],
            ['gstr9', 'GSTR-9 (Annual)'],
            ['hsn', 'HSN/SAC Summary'],
            ['eway', 'E-Invoice & E-Way Bill'],
          ] as [GstTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === id
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* GSTR-1 */}
      {activeTab === 'gstr1' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-4 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                GSTR-1 Outward Supplies Register ({monthFilter || 'All Time'})
              </h2>
              <p className="text-xs text-slate-500">Taxable Value: {formatCurrency(taxSummary.outTaxable)}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  exportReportTableExcel({
                    sheetName: 'GSTR-1',
                    filename: `gstr1-${monthFilter || 'all'}`,
                    columns: ['Invoice #', 'Date', 'Type', 'Customer', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
                    rows: gstInvoices.map((inv) => {
                      const s = getTaxSplit(inv);
                      return [
                        inv.invoiceNumber,
                        formatShortDate(inv.createdAt),
                        inv.customerGstin ? 'B2B' : 'B2C',
                        inv.customerName,
                        inv.customerGstin || 'URP',
                        inv.subtotal,
                        Number(s.cgst.toFixed(2)),
                        Number(s.sgst.toFixed(2)),
                        Number(s.igst.toFixed(2)),
                        inv.grandTotal,
                      ];
                    }),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportTablePdf({
                    title: 'GSTR-1 Outward Supplies',
                    subtitle: `Period: ${monthFilter || 'All Time'} | GSTIN: ${settings.gstin || '—'}`,
                    filename: `gstr1-${monthFilter || 'all'}`,
                    settings,
                    columns: ['Invoice #', 'Date', 'Type', 'Customer', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
                    rows: gstInvoices.map((inv) => {
                      const s = getTaxSplit(inv);
                      return [
                        inv.invoiceNumber,
                        formatShortDate(inv.createdAt),
                        inv.customerGstin ? 'B2B' : 'B2C',
                        inv.customerName,
                        inv.customerGstin || 'URP',
                        inv.subtotal.toFixed(2),
                        s.cgst.toFixed(2),
                        s.sgst.toFixed(2),
                        s.igst.toFixed(2),
                        inv.grandTotal.toFixed(2),
                      ];
                    }),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
              >
                <FileText className="h-3.5 w-3.5 text-rose-600" />
                PDF
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-2.5">Invoice #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">B2B/B2C</th>
                  <th className="px-4 py-2.5">Party & GSTIN</th>
                  <th className="px-4 py-2.5 text-right">Taxable</th>
                  <th className="px-4 py-2.5 text-right">CGST</th>
                  <th className="px-4 py-2.5 text-right">SGST</th>
                  <th className="px-4 py-2.5 text-right">IGST</th>
                  <th className="px-4 py-2.5 text-right">Invoice Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {gstInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                      No GST sales invoices found for this tax period.
                    </td>
                  </tr>
                ) : (
                  gstInvoices.map((inv) => {
                    const s = getTaxSplit(inv);
                    return (
                      <tr key={inv.id}>
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{inv.invoiceNumber}</td>
                        <td className="px-4 py-2.5 text-slate-500">{formatShortDate(inv.createdAt)}</td>
                        <td className="px-4 py-2.5 font-semibold">{inv.customerGstin ? 'B2B' : 'B2C'}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-900 dark:text-white">{inv.customerName}</p>
                          <p className="text-[11px] text-slate-500">{inv.customerGstin || 'Unregistered'}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(inv.subtotal)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(s.cgst)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(s.sgst)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(s.igst)}</td>
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums">{formatCurrency(inv.grandTotal)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GSTR-2 */}
      {activeTab === 'gstr2' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                GSTR-2 Inward Purchases & Input Tax Credit ({monthFilter || 'All Time'})
              </h2>
              <p className="text-xs text-slate-500">Eligible ITC: {formatCurrency(taxSummary.totalItc)}</p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportReportTableExcel({
                  sheetName: 'GSTR-2 ITC',
                  filename: `gstr2-${monthFilter || 'all'}`,
                  columns: ['Bill #', 'Supplier Inv', 'Date', 'Supplier', 'GSTIN', 'Type', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
                  rows: periodPurchases.map((b) => [
                    b.billNumber,
                    b.supplierInvoiceNo || '—',
                    formatShortDate(b.createdAt),
                    b.supplierName,
                    b.supplierGstin || '—',
                    b.docType,
                    b.subtotal,
                    b.cgstTotal,
                    b.sgstTotal,
                    b.igstTotal,
                    b.grandTotal,
                  ]),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Export Excel
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-2.5">Ref / Supplier Inv</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Supplier & GSTIN</th>
                  <th className="px-4 py-2.5 text-right">Taxable</th>
                  <th className="px-4 py-2.5 text-right">ITC CGST</th>
                  <th className="px-4 py-2.5 text-right">ITC SGST</th>
                  <th className="px-4 py-2.5 text-right">ITC IGST</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {periodPurchases.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No inward purchase bills recorded in this period.
                    </td>
                  </tr>
                ) : (
                  periodPurchases.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-white">{b.billNumber}</p>
                        <p className="text-[11px] text-slate-500">{b.supplierInvoiceNo || b.docType}</p>
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">{formatShortDate(b.createdAt)}</td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900 dark:text-white">{b.supplierName}</p>
                        <p className="text-[11px] text-slate-500">{b.supplierGstin || '—'}</p>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(b.subtotal)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(b.cgstTotal)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(b.sgstTotal)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(b.igstTotal)}</td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums">{formatCurrency(b.grandTotal)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GSTR-3B & GSTR-9 */}
      {(activeTab === 'gstr3b' || activeTab === 'gstr9') && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {activeTab === 'gstr3b'
                  ? `GSTR-3B Monthly Tax Liability Summary (${monthFilter || 'All Time'})`
                  : `GSTR-9 Annual Consolidated GST Return Summary (${monthFilter ? monthFilter.slice(0, 4) : 'All Periods'})`}
              </h2>
              <p className="text-xs text-slate-500">
                Ready-to-file summary of outward tax, eligible input tax credit, and net tax payable.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportReportTablePdf({
                  title: activeTab === 'gstr3b' ? 'GSTR-3B Return Summary' : 'GSTR-9 Annual Summary',
                  subtitle: `Period: ${monthFilter || 'All Time'} | GSTIN: ${settings.gstin || '—'}`,
                  filename: activeTab,
                  settings,
                  columns: ['Section', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
                  rows: [
                    [
                      '3.1 Outward Taxable Supplies',
                      taxSummary.outTaxable.toFixed(2),
                      taxSummary.outCgst.toFixed(2),
                      taxSummary.outSgst.toFixed(2),
                      taxSummary.outIgst.toFixed(2),
                      taxSummary.totalOutTax.toFixed(2),
                    ],
                    [
                      '4. Eligible Input Tax Credit (ITC)',
                      taxSummary.inTaxable.toFixed(2),
                      taxSummary.itcCgst.toFixed(2),
                      taxSummary.itcSgst.toFixed(2),
                      taxSummary.itcIgst.toFixed(2),
                      taxSummary.totalItc.toFixed(2),
                    ],
                    [
                      '6.1 Net GST Payable (Cash Ledger)',
                      '—',
                      Math.max(0, taxSummary.outCgst - taxSummary.itcCgst).toFixed(2),
                      Math.max(0, taxSummary.outSgst - taxSummary.itcSgst).toFixed(2),
                      Math.max(0, taxSummary.outIgst - taxSummary.itcIgst).toFixed(2),
                      taxSummary.netPayable.toFixed(2),
                    ],
                  ],
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export Filing PDF
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">GST Return Section</th>
                  <th className="px-4 py-3 text-right">Taxable Value</th>
                  <th className="px-4 py-3 text-right">CGST</th>
                  <th className="px-4 py-3 text-right">SGST</th>
                  <th className="px-4 py-3 text-right">IGST</th>
                  <th className="px-4 py-3 text-right">Total Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr>
                  <td className="px-4 py-3 font-semibold">3.1(a) Outward Taxable Supplies</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(taxSummary.outTaxable)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(taxSummary.outCgst)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(taxSummary.outSgst)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(taxSummary.outIgst)}</td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">{formatCurrency(taxSummary.totalOutTax)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-semibold text-emerald-700 dark:text-emerald-400">
                    4(A) Eligible Input Tax Credit (ITC)
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(taxSummary.inTaxable)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(taxSummary.itcCgst)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(taxSummary.itcSgst)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(taxSummary.itcIgst)}</td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatCurrency(taxSummary.totalItc)}
                  </td>
                </tr>
                <tr className="bg-slate-50 font-bold dark:bg-slate-800/50">
                  <td className="px-4 py-3">6.1 Net GST Payable</td>
                  <td className="px-4 py-3 text-right">—</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCurrency(Math.max(0, taxSummary.outCgst - taxSummary.itcCgst))}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCurrency(Math.max(0, taxSummary.outSgst - taxSummary.itcSgst))}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCurrency(Math.max(0, taxSummary.outIgst - taxSummary.itcIgst))}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                    {formatCurrency(taxSummary.netPayable)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* HSN Summary */}
      {activeTab === 'hsn' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              HSN / SAC Outward Summary (GSTR-1 Table 12)
            </h2>
            <button
              type="button"
              onClick={() =>
                exportReportTableExcel({
                  sheetName: 'HSN Summary',
                  filename: `hsn-summary-${monthFilter || 'all'}`,
                  columns: ['HSN/SAC', 'GST %', 'UQC', 'Total Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Value'],
                  rows: hsnRows.map((r) => [
                    r.hsn,
                    `${r.gstRate}%`,
                    r.unit,
                    Number(r.qty.toFixed(2)),
                    Number(r.taxable.toFixed(2)),
                    Number(r.cgst.toFixed(2)),
                    Number(r.sgst.toFixed(2)),
                    Number(r.igst.toFixed(2)),
                    Number(r.total.toFixed(2)),
                  ]),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Export HSN Excel
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-2.5">HSN / SAC</th>
                  <th className="px-4 py-2.5">GST Rate</th>
                  <th className="px-4 py-2.5">Unit</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Taxable</th>
                  <th className="px-4 py-2.5 text-right">CGST</th>
                  <th className="px-4 py-2.5 text-right">SGST</th>
                  <th className="px-4 py-2.5 text-right">IGST</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {hsnRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                      No HSN items recorded for this period.
                    </td>
                  </tr>
                ) : (
                  hsnRows.map((row) => (
                    <tr key={`${row.hsn}-${row.gstRate}-${row.unit}`}>
                      <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">{row.hsn}</td>
                      <td className="px-4 py-2.5">{row.gstRate}%</td>
                      <td className="px-4 py-2.5">{row.unit}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{row.qty}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(row.taxable)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(row.cgst)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(row.sgst)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(row.igst)}</td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums">{formatCurrency(row.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* E-Invoice & E-Way Bill Generator */}
      {activeTab === 'eway' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Generate E-Way Bill & E-Invoice JSON
              </h2>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Select Sale Invoice
              </label>
              <select
                value={selectedInvoice?.id || ''}
                onChange={(e) => handleSelectInvoiceForEway(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {invoices
                  .filter((i) => i.status !== 'cancelled')
                  .map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} — {inv.customerName} ({formatCurrency(inv.grandTotal)})
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  E-Way Bill Number
                </label>
                <input
                  type="text"
                  value={ewayBillNo}
                  onChange={(e) => setEwayBillNo(e.target.value)}
                  placeholder="Auto-generates if blank"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Vehicle Number
                </label>
                <input
                  type="text"
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                  placeholder="e.g. UP32AB1234"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Transporter Name
                </label>
                <input
                  type="text"
                  value={transporterName}
                  onChange={(e) => setTransporterName(e.target.value)}
                  placeholder="e.g. Thakur Logistics / Self"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Approx Distance (km)
                </label>
                <input
                  type="number"
                  min={1}
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={!selectedInvoice || savingMeta}
                onClick={handleSaveAndPrintEway}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {savingMeta ? 'Generating...' : 'Save & Download E-Way Bill PDF'}
              </button>
              {selectedInvoice && (
                <button
                  type="button"
                  onClick={() => handleDownloadEInvoiceJson(selectedInvoice)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileCode2 className="h-4 w-4 text-emerald-600" />
                  Export NIC E-Invoice JSON
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Landmark className="h-5 w-5 text-emerald-600" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Invoice Compliance Preview
              </h3>
            </div>
            {selectedInvoice ? (
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="text-slate-500">Invoice #</span>
                  <span className="font-bold">{selectedInvoice.invoiceNumber}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="text-slate-500">Buyer</span>
                  <span className="font-medium">{selectedInvoice.customerName}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="text-slate-500">Buyer GSTIN</span>
                  <span className="font-mono text-xs">{selectedInvoice.customerGstin || 'URP (B2C)'}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="text-slate-500">Grand Total</span>
                  <span className="font-bold tabular-nums">{formatCurrency(selectedInvoice.grandTotal)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="text-slate-500">Saved E-Way Bill #</span>
                  <span className="font-mono text-xs font-semibold text-emerald-600">
                    {selectedInvoice.ewayBillNo || 'Not generated yet'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">IRN Reference</span>
                  <span className="flex items-center gap-1 font-mono text-xs text-blue-600">
                    {selectedInvoice.irn ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {selectedInvoice.irn}
                      </>
                    ) : (
                      'Will be generated on export'
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Create a sale invoice to generate E-Invoice or E-Way Bill.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

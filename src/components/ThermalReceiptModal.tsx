import React, { useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  Check,
  Copy,
  Download,
  Printer,
  Usb,
  X,
} from 'lucide-react';
import type { Invoice, WorkspaceSettings } from '../types';
import { BILKOT_APP_NAME, BILKOT_FOOTER_BRAND } from '../types';
import { formatDateTime } from '../utils/format';
import {
  generateQrDataUrl,
  getCachedQrDataUrl,
  getSafeReceiptLogoUrl,
} from '../utils/qrCode';
import {
  DEFAULT_THERMAL_CONFIG,
  disconnectBluetoothPrinter,
  downloadEscPosFile,
  formatThermalReceiptText,
  getCompactPackTag,
  getConnectedBluetoothPrinterName,
  getSingleLineStoreNamePx,
  printThermalViaBluetooth,
  printThermalViaIframe,
  printThermalViaWebSerial,
  resolveReceiptQrInfo,
  type ThermalPaperWidth,
  type ThermalPrinterConfig,
} from '../utils/thermalPrint';

interface ThermalReceiptModalProps {
  invoice: Invoice;
  settings: WorkspaceSettings;
  thermalConfig: ThermalPrinterConfig;
  onChangeThermalConfig: (next: ThermalPrinterConfig) => void;
  onClose: () => void;
}

function fmtRs(val: number): string {
  return (Number.isFinite(val) ? val : 0).toFixed(2);
}

function fmtQty(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(3)));
}

export function ThermalReceiptModal({
  invoice,
  settings,
  thermalConfig,
  onChangeThermalConfig,
  onClose,
}: ThermalReceiptModalProps) {
  const [copied, setCopied] = useState(false);
  const [printerStatus, setPrinterStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [sendingSerial, setSendingSerial] = useState(false);
  const [sendingBluetooth, setSendingBluetooth] = useState(false);
  const [btPrinterName, setBtPrinterName] = useState<string | null>(() =>
    getConnectedBluetoothPrinterName()
  );

  const businessLogo = getSafeReceiptLogoUrl(settings);
  const qrInfo = useMemo(
    () => resolveReceiptQrInfo(invoice, settings, thermalConfig),
    [invoice, settings, thermalConfig]
  );

  const [linkQrDataUrl, setLinkQrDataUrl] = useState<string | null>(() =>
    qrInfo.linkQrUrl ? getCachedQrDataUrl(qrInfo.linkQrUrl, 220) : null
  );
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string | null>(() =>
    qrInfo.upiUri ? getCachedQrDataUrl(qrInfo.upiUri, 220) : null
  );

  useEffect(() => {
    if (!thermalConfig.showRatingQr || !qrInfo.linkQrUrl) {
      setLinkQrDataUrl(null);
      return;
    }
    let cancelled = false;
    void generateQrDataUrl(qrInfo.linkQrUrl, 220)
      .then((url) => {
        if (!cancelled) setLinkQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setLinkQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [thermalConfig.showRatingQr, qrInfo.linkQrUrl]);

  useEffect(() => {
    if (!thermalConfig.showRatingQr || !qrInfo.upiUri) {
      setUpiQrDataUrl(null);
      return;
    }
    let cancelled = false;
    void generateQrDataUrl(qrInfo.upiUri, 220)
      .then((url) => {
        if (!cancelled) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setUpiQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [thermalConfig.showRatingQr, qrInfo.upiUri]);

  const receiptText = useMemo(
    () => formatThermalReceiptText(invoice, settings, thermalConfig),
    [invoice, settings, thermalConfig]
  );

  const handleWidthSwitch = (paperWidth: ThermalPaperWidth) => {
    onChangeThermalConfig({ ...thermalConfig, paperWidth });
  };

  const handleToggleBoldMode = () => {
    onChangeThermalConfig({
      ...thermalConfig,
      boldPrintMode: thermalConfig.boldPrintMode === false ? true : false,
    });
  };

  const handleCopyPlainText = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setPrinterStatus({
        type: 'err',
        text: 'Clipboard copy not allowed in this browser context.',
      });
    }
  };

  const handleDirectUsb = async () => {
    setSendingSerial(true);
    setPrinterStatus(null);
    try {
      const msg = await printThermalViaWebSerial(invoice, settings, thermalConfig);
      setPrinterStatus({ type: 'ok', text: msg });
    } catch (err) {
      setPrinterStatus({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Unable to connect to USB/Serial thermal printer.',
      });
    } finally {
      setSendingSerial(false);
    }
  };

  const handleDirectBluetooth = async () => {
    setSendingBluetooth(true);
    setPrinterStatus(null);
    try {
      const msg = await printThermalViaBluetooth(invoice, settings, thermalConfig);
      setBtPrinterName(getConnectedBluetoothPrinterName());
      setPrinterStatus({ type: 'ok', text: msg });
    } catch (err) {
      setBtPrinterName(getConnectedBluetoothPrinterName());
      setPrinterStatus({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Unable to connect to Bluetooth thermal printer.',
      });
    } finally {
      setSendingBluetooth(false);
    }
  };

  const handleDisconnectBt = () => {
    disconnectBluetoothPrinter();
    setBtPrinterName(null);
    setPrinterStatus({ type: 'ok', text: 'Disconnected Bluetooth printer.' });
  };

  const is58 = thermalConfig.paperWidth === '58mm';
  const isBold = thermalConfig.boldPrintMode !== false;
  const due = Math.max(0, invoice.grandTotal - invoice.amountPaid);
  const grossSubtotal = invoice.grandTotal + invoice.discount;
  const hasDualQr = Boolean(linkQrDataUrl && upiQrDataUrl);
  const storeNameUpper = (settings.businessName || BILKOT_APP_NAME).trim().toUpperCase();
  const storeNamePx = getSingleLineStoreNamePx(storeNameUpper, is58);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5 my-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Thermal POS Receipt · USB &amp; Bluetooth
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {invoice.invoiceNumber} · {thermalConfig.paperWidth} ·{' '}
              {isBold ? 'Bold Text Only' : 'Standard'} · Non-GST
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleBoldMode}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                isBold
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              Bold {isBold ? 'ON' : 'OFF'}
            </button>
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['58mm', '80mm'] as ThermalPaperWidth[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => handleWidthSwitch(w)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    thermalConfig.paperWidth === w
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close thermal receipt preview"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean White + Bold Black Text Thermal Paper Preview (NO black highlights, 1-line title, 2-line items, NO SKU) */}
        <div className="bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex justify-center max-h-[440px] overflow-y-auto">
          <div
            className={`bg-[#fffdf9] text-black border border-dashed border-slate-400 shadow-sm px-4 py-4 h-fit font-mono ${
              is58 ? 'w-[254px] text-[10.5px]' : 'w-[356px] text-[11.5px]'
            } ${isBold ? 'font-bold' : 'font-medium'}`}
          >
            {/* Header with Custom Business Logo ONLY (never Bilkot logo) + 1-Line Business Name */}
            <div className="text-center pb-2 border-b-2 border-black space-y-1">
              {businessLogo && (
                <div className="-mx-4 pb-1">
                  <img
                    src={businessLogo}
                    alt={storeNameUpper}
                    className={`${
                      is58 ? 'w-[254px] h-[95px]' : 'w-[356px] h-[133px]'
                    } mx-auto object-contain grayscale contrast-175`}
                  />
                </div>
              )}
              <p
                className="font-black tracking-wide uppercase whitespace-nowrap overflow-hidden text-ellipsis"
                style={{ fontSize: `${storeNamePx}px` }}
              >
                {storeNameUpper}
              </p>
              {settings.address && (
                <p className="text-[9.5px] leading-tight text-black font-bold">{settings.address}</p>
              )}
              {settings.phone && (
                <p className="text-[9.5px] text-black font-bold">Tel: {settings.phone}</p>
              )}
              <div className="pt-1 border-t border-dashed border-black">
                <p className="text-[10.5px] font-black tracking-widest uppercase text-black">
                  BILL / RECEIPT
                </p>
              </div>
            </div>

            {/* Bill Meta */}
            <div className="py-2 border-b-2 border-black space-y-0.5 text-[10px]">
              <div className="flex justify-between items-center gap-2">
                <span className="font-black">BILL: {invoice.invoiceNumber}</span>
                <span className="font-black uppercase">[{invoice.paymentMode}]</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Date:</span>
                <span>{formatDateTime(invoice.createdAt)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Customer:</span>
                <span className="font-black truncate">{invoice.customerName}</span>
              </div>
              {invoice.customerPhone && (
                <div className="flex justify-between gap-2">
                  <span>Phone:</span>
                  <span>{invoice.customerPhone}</span>
                </div>
              )}
              {thermalConfig.showCashierName && (
                <div className="flex justify-between gap-2">
                  <span>Billed By:</span>
                  <span>{invoice.cashierName}</span>
                </div>
              )}
            </div>

            {/* Product Section: Bold Header + 2 Lines per Product (Line 1: Name, Line 2: Info + Amount, NO SKU) */}
            <div className="flex justify-between py-1.5 border-b-2 border-black text-[9.5px] font-black uppercase">
              <span>ITEM / QTY × RATE</span>
              <span>AMOUNT</span>
            </div>
            <div className="divide-y divide-dashed divide-black">
              {invoice.items.map((item, idx) => {
                const effRate = item.qty > 0 ? item.lineTotal / item.qty : item.unitPrice;
                const qtyUnit = `${fmtQty(item.qty)} ${item.unit}`.trim();
                const packTag = getCompactPackTag(item.packInfo);
                const line2Left = packTag
                  ? `${qtyUnit} × ${fmtRs(effRate)} · ${packTag}`
                  : `${qtyUnit} × ${fmtRs(effRate)}`;
                return (
                  <div key={`${item.productId}-${idx}`} className="py-1.5">
                    <p className="font-black leading-snug text-black break-words">{item.name}</p>
                    <div className="flex justify-between items-baseline gap-2 mt-0.5 text-[10px]">
                      <span className="font-bold text-black break-words">{line2Left}</span>
                      <span className="font-black tabular-nums text-black shrink-0">
                        {fmtRs(item.lineTotal)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Discount Summary (No GST rows) */}
            {invoice.discount > 0 && (
              <div className="pt-1.5 border-t border-black space-y-0.5 font-extrabold">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="tabular-nums">Rs {fmtRs(grossSubtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span className="tabular-nums">-Rs {fmtRs(invoice.discount)}</span>
                </div>
              </div>
            )}

            {/* Bold Grand Total (Clean white background, NO black fill) */}
            <div className="my-2 py-1.5 border-y-2 border-black flex justify-between items-center text-[13px] font-black tracking-wide text-black">
              <span>GRAND TOTAL</span>
              <span className="tabular-nums">Rs {fmtRs(invoice.grandTotal)}</span>
            </div>

            <div className="pb-2 border-b-2 border-dashed border-black space-y-1 font-extrabold">
              <div className="flex justify-between">
                <span>Amount Paid</span>
                <span className="tabular-nums">Rs {fmtRs(invoice.amountPaid)}</span>
              </div>
              {due > 0.01 && (
                <div className="flex justify-between font-black text-black">
                  <span>UDHARI / DUE</span>
                  <span className="tabular-nums">Rs {fmtRs(due)}</span>
                </div>
              )}
            </div>

            {invoice.notes && (
              <p className="py-1.5 border-b border-dashed border-black text-[9.5px] font-bold">
                Note: {invoice.notes}
              </p>
            )}

            <p className="mt-2 text-center text-[10px] font-black">
              {thermalConfig.footerMessage || DEFAULT_THERMAL_CONFIG.footerMessage}
            </p>

            {/* Dual QR Row in ONE Horizontal Line: Left = Link QR, Right = UPI Payment QR */}
            {thermalConfig.showRatingQr && (linkQrDataUrl || upiQrDataUrl) && (
              <div className="mt-2.5 pt-2.5 border-t-2 border-dashed border-black">
                <div
                  className={
                    hasDualQr
                      ? 'grid grid-cols-2 gap-2 items-start'
                      : 'flex justify-center'
                  }
                >
                  {linkQrDataUrl && (
                    <div className="text-center min-w-0">
                      <img
                        src={linkQrDataUrl}
                        alt={qrInfo.linkQrLabel}
                        className={`mx-auto bg-white p-0.5 border border-black ${
                          hasDualQr
                            ? is58
                              ? 'w-[86px] h-[86px]'
                              : 'w-[114px] h-[114px]'
                            : is58
                            ? 'w-24 h-24'
                            : 'w-28 h-28'
                        }`}
                      />
                      <p
                        className={`mt-1 font-black tracking-wider uppercase text-black break-words ${
                          hasDualQr ? (is58 ? 'text-[8.5px]' : 'text-[10px]') : 'text-xs'
                        }`}
                      >
                        {qrInfo.linkQrLabel}
                      </p>
                    </div>
                  )}

                  {upiQrDataUrl && (
                    <div className="text-center min-w-0">
                      <img
                        src={upiQrDataUrl}
                        alt={qrInfo.upiQrLabel}
                        className={`mx-auto bg-white p-0.5 border border-black ${
                          hasDualQr
                            ? is58
                              ? 'w-[86px] h-[86px]'
                              : 'w-[114px] h-[114px]'
                            : is58
                            ? 'w-24 h-24'
                            : 'w-28 h-28'
                        }`}
                      />
                      <p
                        className={`mt-1 font-black tracking-wider uppercase text-black break-words ${
                          hasDualQr ? (is58 ? 'text-[8.5px]' : 'text-[10px]') : 'text-xs'
                        }`}
                      >
                        {qrInfo.upiQrLabel}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Signature Bottom Branding Line (Bold Text Only, NO black fill) */}
            <div className="mt-3 py-1.5 border-y-2 border-double border-black text-center">
              <p className="text-[11px] font-black tracking-[0.15em] uppercase text-black">
                {BILKOT_FOOTER_BRAND}
              </p>
            </div>
          </div>
        </div>

        {btPrinterName && (
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-blue-800 dark:text-blue-200">
              <Bluetooth className="w-3.5 h-3.5" />
              Connected Bluetooth Printer: {btPrinterName}
            </span>
            <button
              type="button"
              onClick={handleDisconnectBt}
              className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
            >
              Disconnect
            </button>
          </div>
        )}

        {printerStatus && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              printerStatus.type === 'err'
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {printerStatus.text}
          </div>
        )}

        {/* Thermal Print Actions: OS Print + Direct USB + Direct Bluetooth + RawBT/PRN */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void printThermalViaIframe(invoice, settings, thermalConfig)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print Thermal Receipt ({thermalConfig.paperWidth} · USB / Wi-Fi / OS)
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDirectUsb}
              disabled={sendingSerial || sendingBluetooth}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <Usb className="w-4 h-4" />
              {sendingSerial ? 'Printing via USB...' : 'Direct USB / Serial (ESC/POS)'}
            </button>

            <button
              type="button"
              onClick={handleDirectBluetooth}
              disabled={sendingBluetooth || sendingSerial}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <Bluetooth className="w-4 h-4" />
              {sendingBluetooth
                ? 'Printing via Bluetooth...'
                : btPrinterName
                ? 'Print Bluetooth (Connected)'
                : 'Direct Bluetooth Print (BLE)'}
            </button>

            <button
              type="button"
              onClick={handleCopyPlainText}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied for RawBT / Mobile' : 'Copy Text (RawBT / Mobile)'}
            </button>

            <button
              type="button"
              onClick={() => void downloadEscPosFile(invoice, settings, thermalConfig)}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Raw ESC/POS (.PRN)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

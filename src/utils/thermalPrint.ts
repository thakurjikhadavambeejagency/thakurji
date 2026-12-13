import type { Invoice, WorkspaceSettings } from '../types';
import { BILKOT_APP_NAME, BILKOT_FOOTER_BRAND } from '../types';
import { formatDateTime } from './format';
import {
  buildUpiPaymentUri,
  DEFAULT_RATING_QR_LABEL,
  DEFAULT_RATING_QR_URL,
  DEFAULT_UPI_QR_LABEL,
  generateQrDataUrl,
  getSafeReceiptLogoUrl,
  sanitizeHttpQrUrl,
} from './qrCode';

export type ThermalPaperWidth = '58mm' | '80mm';

export interface ThermalPrinterConfig {
  paperWidth: ThermalPaperWidth;
  autoPrintOnCheckout: boolean;
  showGstBreakup?: boolean;
  showCashierName: boolean;
  autoCutPaper: boolean;
  boldPrintMode?: boolean;
  footerMessage: string;
  showRatingQr: boolean;
  ratingQrUrl: string;
  ratingQrLabel: string;
}

const THERMAL_STORAGE_KEY = 'amul_billing_thermal_config_v1';

export const DEFAULT_THERMAL_CONFIG: ThermalPrinterConfig = {
  paperWidth: '80mm',
  autoPrintOnCheckout: false,
  showCashierName: true,
  autoCutPaper: true,
  boldPrintMode: true,
  footerMessage: 'Thank you for your business! Visit again.',
  showRatingQr: true,
  ratingQrUrl: DEFAULT_RATING_QR_URL,
  ratingQrLabel: DEFAULT_RATING_QR_LABEL,
};

export function loadThermalConfig(): ThermalPrinterConfig {
  try {
    const raw = localStorage.getItem(THERMAL_STORAGE_KEY);
    if (!raw) return DEFAULT_THERMAL_CONFIG;
    const parsed = JSON.parse(raw) as Partial<ThermalPrinterConfig>;
    return {
      paperWidth: parsed.paperWidth === '58mm' ? '58mm' : '80mm',
      autoPrintOnCheckout: Boolean(parsed.autoPrintOnCheckout),
      showCashierName: parsed.showCashierName !== false,
      autoCutPaper: parsed.autoCutPaper !== false,
      boldPrintMode: parsed.boldPrintMode !== false,
      footerMessage:
        typeof parsed.footerMessage === 'string' &&
        parsed.footerMessage.trim() &&
        parsed.footerMessage.trim() !== 'Thank you! Wishing you a prosperous harvest.'
          ? parsed.footerMessage.slice(0, 140)
          : DEFAULT_THERMAL_CONFIG.footerMessage,
      showRatingQr: parsed.showRatingQr !== false,
      ratingQrUrl:
        typeof parsed.ratingQrUrl === 'string' && parsed.ratingQrUrl.trim()
          ? parsed.ratingQrUrl.trim().slice(0, 260)
          : DEFAULT_RATING_QR_URL,
      ratingQrLabel:
        typeof parsed.ratingQrLabel === 'string' && parsed.ratingQrLabel.trim()
          ? parsed.ratingQrLabel.trim().slice(0, 48)
          : DEFAULT_RATING_QR_LABEL,
    };
  } catch {
    return DEFAULT_THERMAL_CONFIG;
  }
}

export function saveThermalConfig(config: ThermalPrinterConfig): void {
  try {
    localStorage.setItem(THERMAL_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage limits
  }
}

export interface ResolvedReceiptQrs {
  linkQrUrl: string;
  linkQrLabel: string;
  upiUri: string;
  upiQrLabel: string;
  upiId: string;
}

/**
 * Resolves synced Business Profile Left Link QR + Right UPI Payment QR for any invoice.
 */
export function resolveReceiptQrInfo(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig
): ResolvedReceiptQrs {
  const linkQrUrl =
    settings.ratingQrUrl !== undefined
      ? sanitizeHttpQrUrl(settings.ratingQrUrl)
      : sanitizeHttpQrUrl(config.ratingQrUrl) || DEFAULT_RATING_QR_URL;

  const linkQrLabel =
    (settings.ratingQrLabel ?? config.ratingQrLabel ?? DEFAULT_RATING_QR_LABEL).trim() ||
    DEFAULT_RATING_QR_LABEL;

  const upiId = (settings.upiId || '').trim();
  const upiPayeeName = (settings.upiPayeeName || settings.businessName || BILKOT_APP_NAME).trim();
  const upiQrLabel = (settings.upiQrLabel || DEFAULT_UPI_QR_LABEL).trim() || DEFAULT_UPI_QR_LABEL;
  const due = Math.max(0, invoice.grandTotal - invoice.amountPaid);
  const payableAmount = due > 0.01 ? due : invoice.grandTotal;
  const upiUri = upiId
    ? buildUpiPaymentUri(upiId, upiPayeeName, payableAmount, invoice.invoiceNumber)
    : '';

  return {
    linkQrUrl,
    linkQrLabel,
    upiUri,
    upiQrLabel,
    upiId,
  };
}

/**
 * Picks an optimal font size (in px) so the business name always fits on ONE crisp single line.
 */
export function getSingleLineStoreNamePx(businessName: string, is58: boolean): number {
  const len = (businessName || '').trim().length;
  if (is58) {
    if (len <= 14) return 14;
    if (len <= 20) return 12;
    if (len <= 26) return 10.5;
    if (len <= 34) return 9.2;
    return 8.5;
  }
  if (len <= 18) return 16.5;
  if (len <= 26) return 14;
  if (len <= 34) return 12;
  if (len <= 42) return 10.5;
  return 9.5;
}

/**
 * Extracts compact secondary pack equivalence (e.g. "100 Kg" from "100 Kg (1 Bag = 50 Kg)")
 * so product line 2 stays concise without ever printing SKU.
 */
export function getCompactPackTag(packInfo?: string): string {
  if (!packInfo) return '';
  const trimmed = packInfo.trim();
  if (!trimmed) return '';
  const parenIdx = trimmed.indexOf('(');
  return parenIdx > 0 ? trimmed.slice(0, parenIdx).trim() : trimmed;
}

function getCharsPerLine(width: ThermalPaperWidth): number {
  return width === '58mm' ? 32 : 48;
}

function getThermalDotsWidth(width: ThermalPaperWidth): number {
  return width === '58mm' ? 384 : 576;
}

function padLine(left: string, right: string, totalWidth: number): string {
  const cleanLeft = left.replace(/\s+/g, ' ').trim();
  const cleanRight = right.trim();
  const maxLeft = Math.max(4, totalWidth - cleanRight.length - 1);
  const clippedLeft =
    cleanLeft.length > maxLeft ? `${cleanLeft.slice(0, maxLeft - 1)}.` : cleanLeft;
  const spaces = Math.max(1, totalWidth - clippedLeft.length - cleanRight.length);
  return `${clippedLeft}${' '.repeat(spaces)}${cleanRight}`;
}

function centerLine(text: string, totalWidth: number): string {
  const clean = text.trim().slice(0, totalWidth);
  const pad = Math.max(0, Math.floor((totalWidth - clean.length) / 2));
  return `${' '.repeat(pad)}${clean}`;
}

function divider(totalWidth: number, char = '-'): string {
  return char.repeat(totalWidth);
}

function fmtRs(val: number): string {
  return (Number.isFinite(val) ? val : 0).toFixed(2);
}

function fmtQty(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(3)));
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function effectiveItemRate(qty: number, unitPrice: number, lineTotal: number): number {
  if (qty > 0 && Number.isFinite(lineTotal)) {
    return lineTotal / qty;
  }
  return unitPrice;
}

function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to load image for thermal raster'));
    img.src = src;
  });
}

/**
 * Converts a monochrome HTMLCanvasElement into ESC/POS GS v 0 raster bitmap bytes.
 */
function canvasToEscPosRaster(canvas: HTMLCanvasElement, threshold = 165): Uint8Array {
  const width = Math.ceil(canvas.width / 8) * 8;
  const height = canvas.height;
  const xBytes = width / 8;

  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array(0);
  const imgData = ctx.getImageData(0, 0, canvas.width, height).data;

  const out = new Uint8Array(8 + xBytes * height);
  // GS v 0 m xL xH yL yH
  out[0] = 0x1d;
  out[1] = 0x76;
  out[2] = 0x30;
  out[3] = 0x00;
  out[4] = xBytes & 0xff;
  out[5] = (xBytes >> 8) & 0xff;
  out[6] = height & 0xff;
  out[7] = (height >> 8) & 0xff;

  let offset = 8;
  for (let y = 0; y < height; y += 1) {
    for (let xByte = 0; xByte < xBytes; xByte += 1) {
      let byteVal = 0;
      for (let bit = 0; bit < 8; bit += 1) {
        const px = xByte * 8 + bit;
        if (px < canvas.width) {
          const idx = (y * canvas.width + px) * 4;
          const alpha = imgData[idx + 3];
          if (alpha > 40) {
            const r = imgData[idx];
            const g = imgData[idx + 1];
            const b = imgData[idx + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (lum < threshold) {
              byteVal |= 0x80 >> bit;
            }
          }
        }
      }
      out[offset] = byteVal;
      offset += 1;
    }
  }
  return out;
}

/**
 * Renders the custom Business Profile Logo as crisp monochrome ESC/POS raster bytes
 * sized to 80mm x 30mm (576 x 240 dots at 203 DPI) on 80mm rolls and proportionally on 58mm rolls.
 */
async function buildLogoRasterBytes(
  logoUrl: string,
  paperWidth: ThermalPaperWidth
): Promise<Uint8Array | null> {
  if (!logoUrl) return null;
  try {
    const img = await loadImageFromSrc(logoUrl);
    // 203 DPI = 8 dots/mm: 80mm printable head width = 576 dots, 30mm height = 240 dots.
    // On 58mm rolls (384 printable dots), scale proportionally (8:3 ratio -> 384 x 144 dots).
    const targetW = paperWidth === '58mm' ? 384 : 576;
    const targetH = paperWidth === '58mm' ? 144 : 240;
    const scale = Math.min(targetW / (img.width || 1), targetH / (img.height || 1));
    const drawW = Math.max(24, Math.min(targetW, Math.round((img.width || 1) * scale)));
    const drawH = Math.max(24, Math.min(targetH, Math.round((img.height || 1) * scale)));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const offsetX = Math.floor((targetW - drawW) / 2);
    const offsetY = Math.floor((targetH - drawH) / 2);
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    return canvasToEscPosRaster(canvas, 175);
  } catch {
    return null;
  }
}

/**
 * Renders Left Link QR + Right UPI Payment QR side-by-side in ONE horizontal line
 * with bold labels underneath into a single ESC/POS GS v 0 raster graphic.
 */
async function buildDualQrRasterBytes(
  qrInfo: ResolvedReceiptQrs,
  paperWidth: ThermalPaperWidth
): Promise<Uint8Array | null> {
  const hasLink = Boolean(qrInfo.linkQrUrl);
  const hasUpi = Boolean(qrInfo.upiUri);
  if (!hasLink && !hasUpi) return null;

  try {
    const [linkDataUrl, upiDataUrl] = await Promise.all([
      hasLink ? generateQrDataUrl(qrInfo.linkQrUrl, 220).catch(() => '') : Promise.resolve(''),
      hasUpi ? generateQrDataUrl(qrInfo.upiUri, 220).catch(() => '') : Promise.resolve(''),
    ]);

    const hasBoth = Boolean(linkDataUrl && upiDataUrl);
    if (!linkDataUrl && !upiDataUrl) return null;

    const dotsW = getThermalDotsWidth(paperWidth);
    const qrSize = hasBoth
      ? paperWidth === '58mm'
        ? 168
        : 236
      : paperWidth === '58mm'
      ? 200
      : 248;
    const labelFontPx = hasBoth
      ? paperWidth === '58mm'
        ? 17
        : 22
      : paperWidth === '58mm'
      ? 20
      : 24;
    const topPad = 6;
    const labelGap = 10;
    const labelHeight = labelFontPx + 14;
    const canvasH = topPad + qrSize + labelGap + labelHeight;

    const canvas = document.createElement('canvas');
    canvas.width = dotsW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dotsW, canvasH);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `900 ${labelFontPx}px Arial, Helvetica, sans-serif`;

    const drawQrCell = async (dataUrl: string, label: string, centerX: number, maxLabelW: number) => {
      const img = await loadImageFromSrc(dataUrl);
      const x = Math.round(centerX - qrSize / 2);
      ctx.drawImage(img, x, topPad, qrSize, qrSize);
      const cleanLabel = label.toUpperCase().slice(0, 22);
      ctx.fillText(cleanLabel, centerX, topPad + qrSize + labelGap, maxLabelW);
    };

    if (hasBoth) {
      const colW = dotsW / 2;
      await Promise.all([
        drawQrCell(linkDataUrl, qrInfo.linkQrLabel, colW * 0.5, colW - 8),
        drawQrCell(upiDataUrl, qrInfo.upiQrLabel, colW * 1.5, colW - 8),
      ]);
    } else if (linkDataUrl) {
      await drawQrCell(linkDataUrl, qrInfo.linkQrLabel, dotsW / 2, dotsW - 16);
    } else if (upiDataUrl) {
      await drawQrCell(upiDataUrl, qrInfo.upiQrLabel, dotsW / 2, dotsW - 16);
    }

    return canvasToEscPosRaster(canvas, 160);
  } catch {
    return null;
  }
}

/**
 * Clean non-GST plain-text thermal receipt (for Bluetooth RawBT / mobile copy).
 * 1-line business name, 2-line product entries (Line 1: Name, Line 2: Qty/Unit/Rate & Amount), NO SKU.
 */
export function formatThermalReceiptText(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig
): string {
  const cols = getCharsPerLine(config.paperWidth);
  const lines: string[] = [];

  lines.push(divider(cols, '='));
  lines.push(centerLine((settings.businessName || BILKOT_APP_NAME).toUpperCase().slice(0, cols), cols));
  if (settings.address) {
    const words = settings.address.split(/\s+/);
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length > cols) {
        lines.push(centerLine(current, cols));
        current = word;
      } else {
        current = `${current} ${word}`.trim();
      }
    }
    if (current) lines.push(centerLine(current, cols));
  }
  if (settings.phone) {
    lines.push(centerLine(`Tel: ${settings.phone}`, cols));
  }

  lines.push(divider(cols, '-'));
  lines.push(centerLine('BILL / RECEIPT', cols));
  lines.push(divider(cols, '='));
  lines.push(padLine(`Bill: ${invoice.invoiceNumber}`, `[${invoice.paymentMode.toUpperCase()}]`, cols));
  lines.push(padLine('Date:', formatDateTime(invoice.createdAt), cols));
  lines.push(padLine('Cust:', invoice.customerName, cols));
  if (invoice.customerPhone) {
    lines.push(padLine('Ph:', invoice.customerPhone, cols));
  }
  if (config.showCashierName) {
    lines.push(padLine('Staff:', invoice.cashierName, cols));
  }
  lines.push(divider(cols, '='));
  lines.push(padLine('ITEM / QTY x RATE', 'AMOUNT', cols));
  lines.push(divider(cols, '-'));

  for (const item of invoice.items) {
    const rate = effectiveItemRate(item.qty, item.unitPrice, item.lineTotal);
    const qtyUnit = `${fmtQty(item.qty)} ${item.unit}`.trim();
    const packTag = getCompactPackTag(item.packInfo);
    const detailLeft = packTag
      ? `${qtyUnit} x ${fmtRs(rate)} (${packTag})`
      : `${qtyUnit} x ${fmtRs(rate)}`;
    // Line 1: Product Name (no SKU)
    lines.push(item.name.slice(0, cols));
    // Line 2: Other Info + Line Amount
    lines.push(padLine(detailLeft, fmtRs(item.lineTotal), cols));
  }

  const grossSubtotal = invoice.grandTotal + invoice.discount;
  lines.push(divider(cols, '-'));
  if (invoice.discount > 0) {
    lines.push(padLine('Subtotal', `Rs ${fmtRs(grossSubtotal)}`, cols));
    lines.push(padLine('Discount', `-Rs ${fmtRs(invoice.discount)}`, cols));
  }

  lines.push(divider(cols, '='));
  lines.push(padLine('GRAND TOTAL', `Rs ${fmtRs(invoice.grandTotal)}`, cols));
  lines.push(divider(cols, '='));
  lines.push(padLine('Amount Paid', `Rs ${fmtRs(invoice.amountPaid)}`, cols));
  const due = Math.max(0, invoice.grandTotal - invoice.amountPaid);
  if (due > 0.01) {
    lines.push(padLine('UDHARI / DUE', `Rs ${fmtRs(due)}`, cols));
  }
  lines.push(divider(cols, '-'));

  if (invoice.notes) {
    lines.push(`Note: ${invoice.notes.slice(0, cols - 6)}`);
    lines.push(divider(cols, '-'));
  }

  const qrInfo = resolveReceiptQrInfo(invoice, settings, config);
  if (qrInfo.upiId) {
    lines.push(centerLine(`UPI: ${qrInfo.upiId}`, cols));
  }

  const footer = config.footerMessage || DEFAULT_THERMAL_CONFIG.footerMessage;
  const fWords = footer.split(/\s+/);
  let fLine = '';
  for (const w of fWords) {
    if ((fLine + ' ' + w).trim().length > cols) {
      lines.push(centerLine(fLine, cols));
      fLine = w;
    } else {
      fLine = `${fLine} ${w}`.trim();
    }
  }
  if (fLine) lines.push(centerLine(fLine, cols));

  lines.push(divider(cols, '='));
  lines.push(centerLine(BILKOT_FOOTER_BRAND, cols));
  lines.push(divider(cols, '='));

  return lines.join('\n');
}

function buildEscPosCore(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig,
  logoRaster: Uint8Array | null,
  dualQrRaster: Uint8Array | null
): Uint8Array {
  const encoder = new TextEncoder();
  const cols = getCharsPerLine(config.paperWidth);
  const boldAll = config.boldPrintMode !== false;
  const chunks: number[] = [];

  const pushBytes = (...bytes: number[]) => {
    for (const b of bytes) chunks.push(b);
  };
  const pushArray = (arr: Uint8Array) => {
    for (let i = 0; i < arr.length; i += 1) chunks.push(arr[i]);
  };
  const pushText = (str: string) => {
    const asciiSafe = str.replace(/[^\x20-\x7E\n]/g, '');
    const encoded = encoder.encode(asciiSafe);
    encoded.forEach((b) => chunks.push(b));
  };
  const restoreBaseEmphasis = () => {
    // Clean white background (GS B 0 — NO black highlights), Font A, Bold + Double-Strike when bold mode is active
    pushBytes(0x1d, 0x42, 0x00);
    pushBytes(0x1b, 0x4d, 0x00);
    pushBytes(0x1b, 0x45, boldAll ? 0x01 : 0x00);
    pushBytes(0x1b, 0x47, boldAll ? 0x01 : 0x00);
    pushBytes(0x1d, 0x21, 0x00);
  };
  const pushEscPosNativeQr = (content: string, caption: string) => {
    if (!content) return;
    const qrBytes = encoder.encode(content);
    const storeLen = qrBytes.length + 3;
    const pL = storeLen & 0xff;
    const pH = (storeLen >> 8) & 0xff;
    const moduleSize = config.paperWidth === '58mm' ? 5 : 6;

    pushText('\n');
    pushBytes(0x1b, 0x61, 0x01);
    pushBytes(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
    pushBytes(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, moduleSize);
    pushBytes(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
    pushBytes(0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30);
    qrBytes.forEach((b) => chunks.push(b));
    pushBytes(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);

    pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01);
    pushText(`\n${caption.toUpperCase()}\n`);
    restoreBaseEmphasis();
  };

  // ESC @ - Initialize printer
  pushBytes(0x1b, 0x40);
  // Crisp line spacing (ESC 3 28)
  pushBytes(0x1b, 0x33, 0x1c);
  restoreBaseEmphasis();

  // Center Header
  pushBytes(0x1b, 0x61, 0x01);

  // Custom Business Profile Logo ONLY (never Bilkot logo)
  if (logoRaster && logoRaster.length > 0) {
    pushArray(logoRaster);
    pushText('\n');
  }

  pushText(`${divider(cols, '=')}\n`);

  // Business Name strictly in ONE line (auto-size to prevent wrapping on 58mm/80mm)
  const storeNameUpper = (settings.businessName || BILKOT_APP_NAME).trim().toUpperCase();
  const fontBCols = config.paperWidth === '58mm' ? 42 : 64;
  pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01);
  if (storeNameUpper.length <= Math.floor(cols / 2)) {
    // Bold 2x W & 2x H fits cleanly in 1 line
    pushBytes(0x1d, 0x21, 0x11);
    pushText(`${storeNameUpper}\n`);
  } else if (storeNameUpper.length <= cols) {
    // Bold 1x W & 2x H fits cleanly in 1 line
    pushBytes(0x1d, 0x21, 0x01);
    pushText(`${storeNameUpper}\n`);
  } else {
    // Font B (condensed) + Bold 2x H fits longer names in 1 line
    pushBytes(0x1b, 0x4d, 0x01, 0x1d, 0x21, 0x01);
    pushText(`${storeNameUpper.slice(0, fontBCols)}\n`);
  }
  restoreBaseEmphasis();

  // Address / Phone (NO GSTIN)
  if (settings.address) {
    const words = settings.address.split(/\s+/);
    let line = '';
    for (const w of words) {
      if ((line + ' ' + w).trim().length > cols) {
        pushText(`${line}\n`);
        line = w;
      } else {
        line = `${line} ${w}`.trim();
      }
    }
    if (line) pushText(`${line}\n`);
  }
  if (settings.phone) {
    pushBytes(0x1b, 0x45, 0x01);
    pushText(`Tel: ${settings.phone}\n`);
    restoreBaseEmphasis();
  }

  // Clean Bold Title (NO black background highlight)
  pushText(`${divider(cols, '-')}\n`);
  pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01);
  pushText('BILL / RECEIPT\n');
  restoreBaseEmphasis();

  // Left-aligned bill metadata
  pushBytes(0x1b, 0x61, 0x00);
  pushText(`${divider(cols, '=')}\n`);
  pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01);
  pushText(
    `${padLine(`BILL: ${invoice.invoiceNumber}`, `[${invoice.paymentMode.toUpperCase()}]`, cols)}\n`
  );
  restoreBaseEmphasis();
  pushText(`${padLine('Date:', formatDateTime(invoice.createdAt), cols)}\n`);
  pushBytes(0x1b, 0x45, 0x01);
  pushText(`${padLine('Customer:', invoice.customerName, cols)}\n`);
  restoreBaseEmphasis();
  if (invoice.customerPhone) pushText(`${padLine('Phone:', invoice.customerPhone, cols)}\n`);
  if (config.showCashierName) pushText(`${padLine('Billed By:', invoice.cashierName, cols)}\n`);
  pushText(`${divider(cols, '=')}\n`);

  // Bold Table Header (NO black background highlight)
  pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01);
  pushText(`${padLine('ITEM / QTY x RATE', 'AMOUNT', cols)}\n`);
  restoreBaseEmphasis();
  pushText(`${divider(cols, '-')}\n`);

  // Strictly 2 lines per product: Line 1 = Product Name, Line 2 = Qty x Rate (+ pack) & Amount (NO SKU)
  for (const item of invoice.items) {
    const rate = effectiveItemRate(item.qty, item.unitPrice, item.lineTotal);
    const qtyUnit = `${fmtQty(item.qty)} ${item.unit}`.trim();
    const packTag = getCompactPackTag(item.packInfo);
    const detailLeft = packTag
      ? `${qtyUnit} x ${fmtRs(rate)} (${packTag})`
      : `${qtyUnit} x ${fmtRs(rate)}`;

    // Line 1: Bold Product Name
    pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01);
    pushText(`${item.name.slice(0, cols)}\n`);
    // Line 2: Other Info + Bold Amount
    restoreBaseEmphasis();
    pushText(`${padLine(detailLeft, fmtRs(item.lineTotal), cols)}\n`);
  }

  const grossSubtotal = invoice.grandTotal + invoice.discount;
  pushText(`${divider(cols, '-')}\n`);
  if (invoice.discount > 0) {
    pushText(`${padLine('Subtotal', `Rs ${fmtRs(grossSubtotal)}`, cols)}\n`);
    pushText(`${padLine('Discount', `-Rs ${fmtRs(invoice.discount)}`, cols)}\n`);
  }

  // Bold Double-Height GRAND TOTAL (NO black background highlight)
  pushText(`${divider(cols, '=')}\n`);
  pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01, 0x1d, 0x21, 0x01);
  pushText(`${padLine('GRAND TOTAL', `Rs ${fmtRs(invoice.grandTotal)}`, cols)}\n`);
  restoreBaseEmphasis();
  pushText(`${divider(cols, '=')}\n`);

  pushBytes(0x1b, 0x45, 0x01);
  pushText(`${padLine('Amount Paid', `Rs ${fmtRs(invoice.amountPaid)}`, cols)}\n`);
  const due = Math.max(0, invoice.grandTotal - invoice.amountPaid);
  if (due > 0.01) {
    pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01, 0x1d, 0x21, 0x01);
    pushText(`${padLine('UDHARI / DUE', `Rs ${fmtRs(due)}`, cols)}\n`);
  }
  restoreBaseEmphasis();

  if (invoice.notes) {
    pushText(`${divider(cols, '-')}\n`);
    pushText(`Note: ${invoice.notes.slice(0, cols - 6)}\n`);
  }

  // Footer message
  pushBytes(0x1b, 0x61, 0x01);
  pushText(`${divider(cols, '-')}\n`);
  pushBytes(0x1b, 0x45, 0x01);
  pushText(`${(config.footerMessage || DEFAULT_THERMAL_CONFIG.footerMessage).slice(0, cols)}\n`);
  restoreBaseEmphasis();

  // Side-by-side Dual QR Row (Left Link QR + Right UPI QR in ONE horizontal line)
  if (config.showRatingQr) {
    const qrInfo = resolveReceiptQrInfo(invoice, settings, config);
    if (dualQrRaster && dualQrRaster.length > 0) {
      pushText('\n');
      pushBytes(0x1b, 0x61, 0x01);
      pushArray(dualQrRaster);
      pushText('\n');
      if (qrInfo.upiId) {
        pushBytes(0x1b, 0x45, 0x01);
        pushText(`UPI: ${qrInfo.upiId}\n`);
        restoreBaseEmphasis();
      }
    } else {
      if (qrInfo.linkQrUrl) {
        pushEscPosNativeQr(qrInfo.linkQrUrl, qrInfo.linkQrLabel);
      }
      if (qrInfo.upiUri) {
        pushEscPosNativeQr(qrInfo.upiUri, qrInfo.upiQrLabel);
        pushText(`UPI: ${qrInfo.upiId}\n`);
      }
    }
  }

  // Signature Bottom Branding: BILKOT BY THAKUR JI (Bold Text Only — NO black highlight)
  pushBytes(0x1b, 0x61, 0x01);
  pushText(`${divider(cols, '=')}\n`);
  pushBytes(0x1b, 0x45, 0x01, 0x1b, 0x47, 0x01);
  pushText(`${BILKOT_FOOTER_BRAND}\n`);
  restoreBaseEmphasis();
  pushText(`${divider(cols, '=')}\n`);
  pushBytes(0x1b, 0x61, 0x00);

  // Feed 4 lines
  pushBytes(0x1b, 0x64, 0x04);

  // Optional GS V 66 0 - Partial auto-cut
  if (config.autoCutPaper) {
    pushBytes(0x1d, 0x56, 0x42, 0x00);
  }

  return new Uint8Array(chunks);
}

/**
 * Synchronous ESC/POS builder (uses native QR commands; used for quick sync fallbacks).
 */
export function buildEscPosBytes(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig
): Uint8Array {
  return buildEscPosCore(invoice, settings, config, null, null);
}

/**
 * Full attractive ESC/POS builder for BOTH USB and Bluetooth thermal printers:
 * Crisp bold + double-strike text (NO inverted black highlights), 1-line business name,
 * 2-line product entries without SKU, custom Business Logo raster, 1-line Side-by-Side Dual QR raster,
 * and bold BILKOT BY THAKUR JI bottom signature.
 */
export async function buildEscPosBytesAsync(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig
): Promise<Uint8Array> {
  const businessLogo = getSafeReceiptLogoUrl(settings);
  const qrInfo = resolveReceiptQrInfo(invoice, settings, config);

  const [logoRaster, dualQrRaster] = await Promise.all([
    businessLogo ? buildLogoRasterBytes(businessLogo, config.paperWidth) : Promise.resolve(null),
    config.showRatingQr
      ? buildDualQrRasterBytes(qrInfo, config.paperWidth)
      : Promise.resolve(null),
  ]);

  return buildEscPosCore(invoice, settings, config, logoRaster, dualQrRaster);
}

/**
 * Universal Attractive Bold Non-GST Thermal Print via hidden iframe (no window.open).
 * - Clean white background with BOLD black text only (NO black background highlights)
 * - Business name strictly in ONE single line
 * - Product section: 2 lines per item (Line 1: Product Name, Line 2: Qty/Unit/Rate + Amount), NO SKU
 * - Custom Business Profile Logo ONLY (never Bilkot logo)
 * - Left Link QR + Right UPI Payment QR side-by-side in ONE horizontal row
 * - "BILKOT BY THAKUR JI" bold bottom line
 */
export async function printThermalViaIframe(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig
): Promise<void> {
  const qrInfo = resolveReceiptQrInfo(invoice, settings, config);
  const businessLogo = getSafeReceiptLogoUrl(settings);
  const boldAll = config.boldPrintMode !== false;

  let linkQrDataUrl = '';
  let upiQrDataUrl = '';
  if (config.showRatingQr) {
    const [linkRes, upiRes] = await Promise.all([
      qrInfo.linkQrUrl ? generateQrDataUrl(qrInfo.linkQrUrl, 220).catch(() => '') : Promise.resolve(''),
      qrInfo.upiUri ? generateQrDataUrl(qrInfo.upiUri, 220).catch(() => '') : Promise.resolve(''),
    ]);
    linkQrDataUrl = linkRes;
    upiQrDataUrl = upiRes;
  }

  const is58 = config.paperWidth === '58mm';
  const widthMm = is58 ? '58mm' : '80mm';
  const fontSizePx = is58 ? '10.5px' : '11.5px';
  const bothQrs = Boolean(linkQrDataUrl && upiQrDataUrl);
  const qrSizeMm = bothQrs ? (is58 ? '22mm' : '29mm') : is58 ? '25mm' : '31mm';
  const due = Math.max(0, invoice.grandTotal - invoice.amountPaid);
  const grossSubtotal = invoice.grandTotal + invoice.discount;
  const rawBusinessName = (settings.businessName || BILKOT_APP_NAME).trim().toUpperCase();
  const storeNamePx = getSingleLineStoreNamePx(rawBusinessName, is58);
  const businessName = escapeHtml(rawBusinessName);
  const footerMsg = escapeHtml(config.footerMessage || DEFAULT_THERMAL_CONFIG.footerMessage);

  // Strictly 2 lines per product: Line 1 = Product Name, Line 2 = Qty/Unit × Rate (+ pack) & Amount (NO SKU)
  const itemsBlockHtml = invoice.items
    .map((item) => {
      const rate = effectiveItemRate(item.qty, item.unitPrice, item.lineTotal);
      const qtyUnit = `${fmtQty(item.qty)} ${item.unit}`.trim();
      const packTag = getCompactPackTag(item.packInfo);
      const line2Left = packTag
        ? `${qtyUnit} × ${fmtRs(rate)} · ${packTag}`
        : `${qtyUnit} × ${fmtRs(rate)}`;
      return `
      <div class="item-block">
        <div class="item-line1">${escapeHtml(item.name)}</div>
        <div class="item-line2">
          <span class="item-info">${escapeHtml(line2Left)}</span>
          <span class="item-amt">${fmtRs(item.lineTotal)}</span>
        </div>
      </div>`;
    })
    .join('');

  let qrBlockHtml = '';
  if (linkQrDataUrl || upiQrDataUrl) {
    const leftCell = linkQrDataUrl
      ? `<div class="qr-cell">
          <img src="${linkQrDataUrl}" alt="${escapeHtml(qrInfo.linkQrLabel)}" class="qr-img" />
          <div class="qr-label">${escapeHtml(qrInfo.linkQrLabel)}</div>
        </div>`
      : '';
    const rightCell = upiQrDataUrl
      ? `<div class="qr-cell">
          <img src="${upiQrDataUrl}" alt="${escapeHtml(qrInfo.upiQrLabel)}" class="qr-img" />
          <div class="qr-label">${escapeHtml(qrInfo.upiQrLabel)}</div>
        </div>`
      : '';

    qrBlockHtml = `
      <div class="qr-wrap">
        <div class="qr-row ${bothQrs ? 'qr-row-dual' : 'qr-row-single'}">
          ${leftCell}
          ${rightCell}
        </div>
      </div>`;
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(invoice.invoiceNumber)}</title>
  <style>
    @page {
      size: ${widthMm} auto;
      margin: 0;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 2mm;
      width: ${widthMm};
      background: #ffffff;
      color: #000000;
      font-family: "Courier New", Courier, ui-monospace, monospace;
      font-size: ${fontSizePx};
      font-weight: ${boldAll ? '800' : '600'};
      line-height: 1.32;
    }
    .header {
      text-align: center;
      padding-bottom: 1.8mm;
      border-bottom: 1.5px solid #000000;
    }
    .logo {
      width: ${is58 ? '54mm' : '80mm'};
      max-width: ${is58 ? '54mm' : '80mm'};
      height: ${is58 ? '20.25mm' : '30mm'};
      object-fit: contain;
      display: block;
      margin: ${is58 ? '0 auto 1.2mm auto' : '0 -2mm 1.5mm -2mm'};
      filter: grayscale(100%) contrast(165%);
    }
    .store-name {
      font-size: ${storeNamePx}px;
      font-weight: 900;
      letter-spacing: 0.02em;
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .store-meta {
      font-size: ${is58 ? '9.5px' : '10.5px'};
      margin-top: 0.7mm;
      font-weight: ${boldAll ? '800' : '600'};
    }
    .receipt-title {
      margin-top: 1.5mm;
      padding-top: 1mm;
      border-top: 1px dashed #000000;
      font-size: ${is58 ? '10.5px' : '11.5px'};
      font-weight: 900;
      letter-spacing: 0.12em;
    }
    .meta-box {
      padding: 1.6mm 0;
      border-bottom: 1.5px solid #000000;
      font-size: ${is58 ? '9.5px' : '10.5px'};
      font-weight: ${boldAll ? '800' : '600'};
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      gap: 2mm;
      margin-bottom: 0.5mm;
    }
    .items-head {
      display: flex;
      justify-content: space-between;
      padding: 1.2mm 0;
      border-bottom: 1.5px solid #000000;
      font-size: ${is58 ? '9.5px' : '10.5px'};
      font-weight: 900;
    }
    .item-block {
      padding: 1.2mm 0;
      border-bottom: 1px dashed #000000;
    }
    .item-line1 {
      font-size: ${is58 ? '10.5px' : '11.5px'};
      font-weight: 900;
      line-height: 1.25;
      word-break: break-word;
    }
    .item-line2 {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 2mm;
      margin-top: 0.4mm;
      font-size: ${is58 ? '9.5px' : '10.5px'};
      font-weight: ${boldAll ? '800' : '600'};
    }
    .item-info {
      min-width: 0;
      word-break: break-word;
    }
    .item-amt {
      white-space: nowrap;
      font-weight: 900;
    }
    .bold-heavy { font-weight: 900; }
    .summary {
      padding-top: 1.2mm;
      font-weight: 800;
    }
    .sum-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 0.6mm;
    }
    .grand-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1.8mm 0;
      margin: 1.2mm 0;
      border-top: 2px solid #000000;
      border-bottom: 2px solid #000000;
      font-size: ${is58 ? '13px' : '14.5px'};
      font-weight: 900;
      letter-spacing: 0.03em;
    }
    .paid-box {
      padding-bottom: 1.5mm;
      border-bottom: 1.5px dashed #000000;
      font-weight: 800;
    }
    .due-row {
      margin-top: 0.6mm;
      font-weight: 900;
    }
    .notes {
      padding: 1.2mm 0;
      border-bottom: 1.5px dashed #000000;
      font-size: 9.5px;
      font-weight: 800;
    }
    .footer-msg {
      text-align: center;
      margin-top: 2mm;
      font-size: ${is58 ? '9.5px' : '10.5px'};
      font-weight: 800;
    }
    .qr-wrap {
      margin-top: 2.2mm;
      padding-top: 2mm;
      border-top: 1.5px dashed #000000;
    }
    .qr-row {
      display: flex;
      align-items: flex-start;
      gap: ${is58 ? '1.5mm' : '2.5mm'};
    }
    .qr-row-dual {
      justify-content: space-between;
    }
    .qr-row-single {
      justify-content: center;
    }
    .qr-cell {
      flex: 1 1 0;
      text-align: center;
      min-width: 0;
    }
    .qr-img {
      display: block;
      width: ${qrSizeMm};
      height: ${qrSizeMm};
      margin: 0 auto 1mm auto;
      image-rendering: pixelated;
    }
    .qr-label {
      font-weight: 900;
      font-size: ${bothQrs ? (is58 ? '9px' : '10.5px') : '12px'};
      letter-spacing: 0.06em;
      text-transform: uppercase;
      word-break: break-word;
    }
    .brand-footer {
      margin-top: 2.2mm;
      padding: 1.4mm 0;
      border-top: 1.5px double #000000;
      border-bottom: 1.5px double #000000;
      text-align: center;
      font-size: ${is58 ? '11px' : '12px'};
      font-weight: 900;
      letter-spacing: 0.14em;
    }
  </style>
</head>
<body>
  <div class="header">
    ${businessLogo ? `<img src="${businessLogo}" alt="${businessName}" class="logo" />` : ''}
    <div class="store-name">${businessName}</div>
    ${settings.address ? `<div class="store-meta">${escapeHtml(settings.address)}</div>` : ''}
    ${settings.phone ? `<div class="store-meta">Tel: ${escapeHtml(settings.phone)}</div>` : ''}
    <div class="receipt-title">BILL / RECEIPT</div>
  </div>

  <div class="meta-box">
    <div class="meta-row">
      <span class="bold-heavy">BILL: ${escapeHtml(invoice.invoiceNumber)}</span>
      <span class="bold-heavy">[${escapeHtml(invoice.paymentMode.toUpperCase())}]</span>
    </div>
    <div class="meta-row">
      <span>Date:</span>
      <span>${escapeHtml(formatDateTime(invoice.createdAt))}</span>
    </div>
    <div class="meta-row">
      <span>Customer:</span>
      <span class="bold-heavy">${escapeHtml(invoice.customerName)}</span>
    </div>
    ${
      invoice.customerPhone
        ? `<div class="meta-row"><span>Phone:</span><span>${escapeHtml(invoice.customerPhone)}</span></div>`
        : ''
    }
    ${
      config.showCashierName
        ? `<div class="meta-row"><span>Billed By:</span><span>${escapeHtml(invoice.cashierName)}</span></div>`
        : ''
    }
  </div>

  <div class="items-head">
    <span>ITEM / QTY × RATE</span>
    <span>AMOUNT</span>
  </div>
  <div>
    ${itemsBlockHtml}
  </div>

  ${
    invoice.discount > 0
      ? `<div class="summary">
          <div class="sum-row"><span>Subtotal</span><span>Rs ${fmtRs(grossSubtotal)}</span></div>
          <div class="sum-row"><span>Discount</span><span>-Rs ${fmtRs(invoice.discount)}</span></div>
        </div>`
      : ''
  }

  <div class="grand-bar">
    <span>GRAND TOTAL</span>
    <span>Rs ${fmtRs(invoice.grandTotal)}</span>
  </div>

  <div class="paid-box">
    <div class="sum-row"><span>Amount Paid</span><span>Rs ${fmtRs(invoice.amountPaid)}</span></div>
    ${
      due > 0.01
        ? `<div class="sum-row due-row"><span>UDHARI / DUE</span><span>Rs ${fmtRs(due)}</span></div>`
        : ''
    }
  </div>

  ${invoice.notes ? `<div class="notes">Note: ${escapeHtml(invoice.notes)}</div>` : ''}

  <div class="footer-msg">${footerMsg}</div>
  ${qrBlockHtml}
  <div class="brand-footer">${BILKOT_FOOTER_BRAND}</div>
</body>
</html>`);
  doc.close();

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    iframe.contentWindow?.focus();
    if (iframe.contentWindow) {
      iframe.contentWindow.onafterprint = cleanup;
    }
    try {
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };

  const imgs = Array.from(doc.querySelectorAll('img'));
  const pending = imgs.filter((img) => !img.complete);
  if (pending.length > 0) {
    let remaining = pending.length;
    const onDone = () => {
      remaining -= 1;
      if (remaining <= 0) window.setTimeout(triggerPrint, 80);
    };
    pending.forEach((img) => {
      img.onload = onDone;
      img.onerror = onDone;
    });
    window.setTimeout(triggerPrint, 650);
  } else {
    window.setTimeout(triggerPrint, 120);
  }
}

/**
 * Direct Raw ESC/POS printing to USB / Serial thermal printers via Web Serial API.
 * Uses bold double-strike text (NO black highlights), 1-line business name, 2-line items without SKU,
 * rasterized business logo & side-by-side dual QR.
 */
export async function printThermalViaWebSerial(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig
): Promise<string> {
  const nav = navigator as Navigator & {
    serial?: {
      requestPort: () => Promise<{
        open: (opts: { baudRate: number }) => Promise<void>;
        close: () => Promise<void>;
        writable: WritableStream<Uint8Array> | null;
      }>;
    };
  };

  if (!nav.serial) {
    throw new Error(
      'Direct USB Serial is available in desktop Chrome/Edge. Use "Print Thermal Receipt" or Bluetooth Print on this device.'
    );
  }

  const bytes = await buildEscPosBytesAsync(invoice, settings, config);
  const port = await nav.serial.requestPort();
  await port.open({ baudRate: 9600 });
  try {
    if (!port.writable) {
      throw new Error('Selected thermal printer port is not writable.');
    }
    const writer = port.writable.getWriter();
    try {
      const chunkSize = 1024;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        await writer.write(bytes.slice(i, i + chunkSize));
      }
    } finally {
      writer.releaseLock();
    }
  } finally {
    await port.close();
  }
  return `Printed bold ${config.paperWidth} ESC/POS slip directly to USB thermal printer.`;
}

// Common BLE GATT Service UUIDs exposed by 58mm & 80mm Bluetooth ESC/POS thermal printers
const BLE_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
] as const;

interface BleCharacteristicLike {
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue: (value: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  getCharacteristics: () => Promise<BleCharacteristicLike[]>;
}

interface BleGattServerLike {
  connected: boolean;
  connect: () => Promise<BleGattServerLike>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<BleServiceLike[]>;
}

interface BleDeviceLike {
  name?: string;
  gatt?: BleGattServerLike;
}

interface ActiveBlePrinter {
  device: BleDeviceLike;
  characteristic: BleCharacteristicLike;
}

let cachedBlePrinter: ActiveBlePrinter | null = null;

export function getConnectedBluetoothPrinterName(): string | null {
  if (cachedBlePrinter?.device?.gatt?.connected) {
    return cachedBlePrinter.device.name || 'Bluetooth Thermal Printer';
  }
  return null;
}

export function disconnectBluetoothPrinter(): void {
  try {
    if (cachedBlePrinter?.device?.gatt?.connected) {
      cachedBlePrinter.device.gatt.disconnect();
    }
  } catch {
    // ignore
  }
  cachedBlePrinter = null;
}

async function resolveWritableBleCharacteristic(
  server: BleGattServerLike
): Promise<BleCharacteristicLike> {
  const services = await server.getPrimaryServices();
  for (const svc of services) {
    try {
      const chars = await svc.getCharacteristics();
      const writable = chars.find(
        (c) => c.properties?.writeWithoutResponse || c.properties?.write
      );
      if (writable) return writable;
    } catch {
      // skip unreadable service
    }
  }
  throw new Error(
    'Connected Bluetooth device does not expose a writable ESC/POS printer characteristic.'
  );
}

/**
 * Direct Bluetooth BLE ESC/POS Thermal Printing for 58mm & 80mm portable Bluetooth printers.
 */
export async function printThermalViaBluetooth(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig
): Promise<string> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: {
        acceptAllDevices: boolean;
        optionalServices: readonly string[];
      }) => Promise<BleDeviceLike>;
    };
  };

  if (!nav.bluetooth) {
    throw new Error(
      'Direct Web Bluetooth works in Chrome/Edge on Android, macOS, Windows & ChromeOS. On iOS/Safari, use "Copy Text (RawBT)" or "Print Thermal Receipt".'
    );
  }

  let active = cachedBlePrinter;
  if (!active || !active.device.gatt?.connected) {
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: BLE_PRINTER_SERVICES,
    });
    if (!device.gatt) {
      throw new Error('Selected Bluetooth device does not support GATT printing.');
    }
    const server = await device.gatt.connect();
    const characteristic = await resolveWritableBleCharacteristic(server);
    active = { device, characteristic };
    cachedBlePrinter = active;
  }

  const bytes = await buildEscPosBytesAsync(invoice, settings, config);
  const useWithoutResponse = Boolean(
    active.characteristic.properties?.writeWithoutResponse &&
      active.characteristic.writeValueWithoutResponse
  );
  const chunkSize = useWithoutResponse ? 96 : 20;

  try {
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const slice = bytes.slice(offset, offset + chunkSize);
      if (useWithoutResponse && active.characteristic.writeValueWithoutResponse) {
        await active.characteristic.writeValueWithoutResponse(slice);
      } else {
        await active.characteristic.writeValue(slice);
      }
      await new Promise((resolve) => window.setTimeout(resolve, 16));
    }
  } catch (err) {
    cachedBlePrinter = null;
    throw err instanceof Error
      ? err
      : new Error('Bluetooth print interrupted. Reconnect printer and retry.');
  }

  const printerName = active.device.name || 'Bluetooth Thermal Printer';
  return `Printed bold ${config.paperWidth} slip to ${printerName} via Bluetooth.`;
}

export async function downloadEscPosFile(
  invoice: Invoice,
  settings: WorkspaceSettings,
  config: ThermalPrinterConfig
): Promise<void> {
  const bytes = await buildEscPosBytesAsync(invoice, settings, config);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoice.invoiceNumber}-${config.paperWidth}.prn`;
  a.click();
  URL.revokeObjectURL(url);
}

export function createSampleThermalInvoice(settings: WorkspaceSettings): Invoice {
  return {
    id: 'sample_test',
    workspaceId: 'amul-main',
    invoiceNumber: `${settings.invoicePrefix || 'BLK'}-TEST-001`,
    customerName: 'Thermal Test Slip',
    customerPhone: '+91 98250 00000',
    paymentMode: 'UPI',
    status: 'paid',
    items: [
      {
        productId: 'test_1',
        sku: 'BLK-GRC-001',
        name: 'Premium Basmati Rice 50kg Bag',
        unit: 'Bag',
        qty: 1,
        unitPrice: 4400,
        gstRate: 0,
        lineTax: 0,
        lineTotal: 4400,
        stockDeductionQty: 1,
        packInfo: '50 Kg (1 Bag = 50 Kg)',
      },
      {
        productId: 'test_2',
        sku: 'BLK-ELC-003',
        name: 'LED Bulb 9W Cool Daylight',
        unit: 'Piece',
        qty: 6,
        unitPrice: 85,
        gstRate: 0,
        lineTax: 0,
        lineTotal: 510,
        stockDeductionQty: 0.5,
        packInfo: '0.5 Box (1 Box = 12 Piece)',
      },
    ],
    subtotal: 4910,
    taxTotal: 0,
    discount: 0,
    grandTotal: 4910,
    amountPaid: 4910,
    notes: 'USB & Bluetooth bold print test',
    cashierId: 'system',
    cashierName: 'Counter Staff',
    createdAt: null,
    updatedAt: null,
  };
}

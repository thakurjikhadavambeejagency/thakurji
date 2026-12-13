import QRCode from 'qrcode';
import type { WorkspaceSettings } from '../types';

export const DEFAULT_RATING_QR_URL = 'https://maps.app.goo.gl/FLMa91hRhPQJ6Y4r9';
export const DEFAULT_RATING_QR_LABEL = 'RATE US !';
export const DEFAULT_UPI_QR_LABEL = 'PAY VIA UPI';

const RECEIPT_LOGO_CACHE_KEY = 'bilkot_receipt_logo_cache_v1';
const qrCache = new Map<string, string>();
const SAFE_LOGO_PREFIX_REGEX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/**
 * Generates a high-contrast, offline-capable PNG data URL for any bill/review/UPI URL.
 * Works inside thermal print iframes, React previews, and jsPDF exports with zero network calls.
 */
export async function generateQrDataUrl(
  url: string = DEFAULT_RATING_QR_URL,
  size = 220
): Promise<string> {
  const cleanUrl = (url || DEFAULT_RATING_QR_URL).trim();
  const cacheKey = `${cleanUrl}::${size}`;
  const cached = qrCache.get(cacheKey);
  if (cached) return cached;

  const dataUrl = await QRCode.toDataURL(cleanUrl, {
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });
  qrCache.set(cacheKey, dataUrl);
  return dataUrl;
}

export function getCachedQrDataUrl(
  url: string = DEFAULT_RATING_QR_URL,
  size = 220
): string | null {
  const cleanUrl = (url || DEFAULT_RATING_QR_URL).trim();
  return qrCache.get(`${cleanUrl}::${size}`) ?? null;
}

/**
 * Builds a standard NPCI UPI payment URI (compatible with GPay, PhonePe, Paytm, BHIM).
 */
export function buildUpiPaymentUri(
  upiId: string,
  payeeName: string,
  amount?: number,
  note?: string
): string {
  const cleanVpa = upiId.trim();
  if (!cleanVpa) return '';
  const cleanName = (payeeName || 'Merchant').trim().slice(0, 80);
  const params = new URLSearchParams();
  params.set('pa', cleanVpa);
  params.set('pn', cleanName);
  params.set('cu', 'INR');
  if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) {
    params.set('am', amount.toFixed(2));
  }
  if (note && note.trim()) {
    params.set('tn', note.trim().slice(0, 50));
  }
  return `upi://pay?${params.toString()}`;
}

export function cacheReceiptLogoLocally(dataUrl: string): void {
  try {
    if (!dataUrl) {
      localStorage.removeItem(RECEIPT_LOGO_CACHE_KEY);
    } else if (dataUrl.length <= 65000 && SAFE_LOGO_PREFIX_REGEX.test(dataUrl)) {
      localStorage.setItem(RECEIPT_LOGO_CACHE_KEY, dataUrl);
    }
  } catch {
    // ignore storage quota limits
  }
}

export function getCachedReceiptLogoLocally(): string {
  try {
    const raw = (localStorage.getItem(RECEIPT_LOGO_CACHE_KEY) || '').trim();
    if (!raw || raw.length > 65000) return '';
    return SAFE_LOGO_PREFIX_REGEX.test(raw) ? raw : '';
  } catch {
    return '';
  }
}

/**
 * Validates that a receipt logo is a safe raster data URL (PNG/JPEG/WebP, never SVG) within size bounds.
 * Falls back to local cache only when settings has not explicitly cleared the logo.
 */
export function getSafeReceiptLogoUrl(settings?: WorkspaceSettings | null): string {
  if (settings && typeof settings.receiptLogoDataUrl === 'string') {
    const raw = settings.receiptLogoDataUrl.trim();
    if (!raw) return '';
    if (raw.length <= 65000 && SAFE_LOGO_PREFIX_REGEX.test(raw)) {
      return raw;
    }
    return '';
  }
  return getCachedReceiptLogoLocally();
}

/**
 * Validates that a custom link QR URL uses http:// or https://.
 */
export function sanitizeHttpQrUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim().slice(0, 260);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unable to read logo image file.'));
    };
    reader.onerror = () => reject(new Error('Unable to read logo image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    el.src = src;
  });
}

function renderToRasterDataUrl(
  img: HTMLImageElement,
  maxW: number,
  maxH: number,
  quality: number,
  asPng: boolean
): string {
  const srcW = img.width || 1;
  const srcH = img.height || 1;
  const scale = Math.min(1, maxW / srcW, maxH / srcH);
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to process logo image in this browser.');
  }

  // Paint clean white background so transparent logos print crisply on thermal paper
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  return asPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality);
}

/**
 * Compresses any uploaded business logo image into a crisp 80mm x 30mm banner-ready raster data URL
 * (<= 58KB, PNG or JPEG) so it saves reliably to Firestore (65KB limit) and prints sharply at 80mm x 30mm.
 */
export async function compressReceiptLogoFile(file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Logo file is too large (max 10 MB before compression).');
  }

  const sourceDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(sourceDataUrl);

  // Target 80mm x 30mm at 203 DPI (576 x 216 px) first, then step down gracefully if needed
  const attempts: Array<{ maxW: number; maxH: number; quality: number; asPng: boolean }> = [
    { maxW: 576, maxH: 216, quality: 1, asPng: true },
    { maxW: 576, maxH: 216, quality: 0.88, asPng: false },
    { maxW: 576, maxH: 216, quality: 0.76, asPng: false },
    { maxW: 480, maxH: 180, quality: 0.78, asPng: false },
    { maxW: 400, maxH: 150, quality: 0.72, asPng: false },
    { maxW: 320, maxH: 120, quality: 0.65, asPng: false },
    { maxW: 240, maxH: 90, quality: 0.55, asPng: false },
  ];

  for (const step of attempts) {
    const candidate = renderToRasterDataUrl(img, step.maxW, step.maxH, step.quality, step.asPng);
    if (candidate.length <= 58000 && SAFE_LOGO_PREFIX_REGEX.test(candidate)) {
      return candidate;
    }
  }

  throw new Error('Unable to compress logo within 58 KB limit. Please try another logo image.');
}

// Pre-warm the default rating QR code immediately so first bill render/print is instant
void generateQrDataUrl(DEFAULT_RATING_QR_URL, 220).catch(() => {
  // Ignore preload error; callers retry on demand
});

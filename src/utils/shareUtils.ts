import type { Customer, Invoice, OrderDocument, WorkspaceSettings } from '../types';
import { BILKOT_APP_NAME } from '../types';
import { formatCurrency, formatShortDate } from './format';

export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppHref(phone: string, message: string): string {
  const cleanPhone = normalizeIndianPhone(phone);
  const encoded = encodeURIComponent(message);
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSmsHref(phone: string, message: string): string {
  const cleanPhone = phone.replace(/[^\d+]/g, '');
  const encoded = encodeURIComponent(message);
  return `sms:${cleanPhone}?body=${encoded}`;
}

export function buildEmailHref(email: string, subject: string, body: string): string {
  const clean = email.trim();
  return `mailto:${encodeURIComponent(clean)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildInvoiceShareText(invoice: Invoice, settings: WorkspaceSettings): string {
  const due = Math.max(0, invoice.grandTotal - invoice.amountPaid);
  const docLabel =
    invoice.docType === 'delivery_challan'
      ? 'Delivery Challan'
      : invoice.docType === 'non_gst_invoice'
      ? 'Bill of Supply'
      : invoice.docType === 'pos_receipt'
      ? 'POS Receipt'
      : 'Tax Invoice';

  const lines = [
    `*${settings.businessName || BILKOT_APP_NAME}*`,
    `${docLabel}: ${invoice.invoiceNumber}`,
    `Date: ${formatShortDate(invoice.createdAt)}`,
    `Customer: ${invoice.customerName}`,
    '--------------------',
    ...invoice.items.slice(0, 15).map(
      (item, idx) =>
        `${idx + 1}. ${item.name} (${item.qty} ${item.unit} x ${formatCurrency(item.unitPrice)}) = ${formatCurrency(item.lineTotal)}`
    ),
    invoice.items.length > 15 ? `... +${invoice.items.length - 15} more items` : '',
    '--------------------',
    `Total: *${formatCurrency(invoice.grandTotal)}*`,
    `Paid: ${formatCurrency(invoice.amountPaid)}`,
    due > 0.01 ? `Balance Due: *${formatCurrency(due)}*` : 'Status: PAID',
    settings.upiId && due > 0.01 ? `Pay via UPI: ${settings.upiId}` : '',
    settings.phone ? `Contact: ${settings.phone}` : '',
    'Thank you for your business!',
  ].filter(Boolean);

  return lines.join('\n');
}

export function buildOrderShareText(order: OrderDocument, settings: WorkspaceSettings): string {
  const label =
    order.docType === 'estimate'
      ? 'Estimate / Quotation'
      : order.docType === 'sale_order'
      ? 'Sale Order'
      : 'Purchase Order';

  const lines = [
    `*${settings.businessName || BILKOT_APP_NAME}*`,
    `${label}: ${order.orderNumber}`,
    `Party: ${order.partyName}`,
    order.validUntil ? `Valid Until: ${order.validUntil}` : '',
    '--------------------',
    ...order.items.slice(0, 15).map(
      (item, idx) =>
        `${idx + 1}. ${item.name} (${item.qty} ${item.unit} x ${formatCurrency(item.unitPrice)}) = ${formatCurrency(item.lineTotal)}`
    ),
    '--------------------',
    `Estimated Total: *${formatCurrency(order.grandTotal)}*`,
    order.notes ? `Notes: ${order.notes}` : '',
    settings.phone ? `Contact: ${settings.phone}` : '',
  ].filter(Boolean);

  return lines.join('\n');
}

export function buildPaymentReminderText(
  customer: Customer,
  settings: WorkspaceSettings,
  customTemplate?: string
): string {
  const business = settings.businessName || BILKOT_APP_NAME;
  const dueText = formatCurrency(Math.max(0, customer.balanceDue));
  if (customTemplate && customTemplate.trim()) {
    return customTemplate
      .replace(/\{customer\}/gi, customer.name)
      .replace(/\{amount\}/gi, dueText)
      .replace(/\{business\}/gi, business)
      .replace(/\{upi\}/gi, settings.upiId || '')
      .replace(/\{phone\}/gi, settings.phone || '');
  }
  const lines = [
    `Namaste ${customer.name},`,
    `Friendly payment reminder from *${business}*.`,
    `Your current pending balance (Udhari) is *${dueText}*.`,
    settings.upiId ? `You can pay via UPI: ${settings.upiId}` : '',
    settings.phone ? `For details call: ${settings.phone}` : '',
    'Thank you!',
  ].filter(Boolean);
  return lines.join('\n');
}

/**
 * Generates a compact scannable Code-39 SVG data URL for printing product barcode labels.
 * Code-39 supports A-Z, 0-9, space, and - . $ / + % with zero external dependencies.
 */
const CODE39_PATTERNS: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw',
  C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn',
  G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww',
  O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn',
  S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw',
  W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
  $: 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn',
};

export function generateBarcodeSvgDataUrl(rawCode: string): string {
  const sanitized = (rawCode || 'BILKOT')
    .toUpperCase()
    .replace(/[^A-Z0-9\-. $/+%]/g, '')
    .slice(0, 24) || 'BILKOT';

  const encoded = `*${sanitized}*`;
  const narrow = 2;
  const wide = 5;
  const height = 54;
  let x = 10;
  const rects: string[] = [];

  for (let i = 0; i < encoded.length; i++) {
    const pat = CODE39_PATTERNS[encoded[i]] || CODE39_PATTERNS['0'];
    for (let j = 0; j < pat.length; j++) {
      const w = pat[j] === 'w' ? wide : narrow;
      if (j % 2 === 0) {
        rects.push(`<rect x="${x}" y="4" width="${w}" height="${height}" fill="#0f172a"/>`);
      }
      x += w;
    }
    x += narrow;
  }

  const width = x + 10;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + 24}" viewBox="0 0 ${width} ${height + 24}"><rect width="100%" height="100%" fill="#ffffff"/>${rects.join('')}<text x="${width / 2}" y="${height + 19}" font-family="monospace" font-size="12" font-weight="bold" text-anchor="middle" fill="#0f172a">${sanitized}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ============================================================================
// AES-256-GCM Encrypted Backup & Restore (Web Crypto API, client-side only)
// ============================================================================

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface EncryptedBackupEnvelope {
  format: 'bilkot-aes256-gcm-v1';
  createdAt: string;
  salt: string;
  iv: string;
  ciphertext: string;
}

export async function encryptBackupPayload(
  payload: unknown,
  password: string
): Promise<EncryptedBackupEnvelope> {
  if (!password || password.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  return {
    format: 'bilkot-aes256-gcm-v1',
    createdAt: new Date().toISOString(),
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptBackupPayload<T = unknown>(
  envelope: EncryptedBackupEnvelope,
  password: string
): Promise<T> {
  if (envelope?.format !== 'bilkot-aes256-gcm-v1') {
    throw new Error('Unsupported encrypted backup file format.');
  }
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);
  const key = await deriveAesKey(password, salt);
  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    const json = new TextDecoder().decode(plainBuffer);
    return JSON.parse(json) as T;
  } catch {
    throw new Error('Incorrect backup password or corrupted file.');
  }
}

export function downloadEncryptedBackupFile(
  envelope: EncryptedBackupEnvelope,
  filenameDate: string
): void {
  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bilkot-encrypted-backup-${filenameDate}.bilkot.enc`;
  a.click();
  URL.revokeObjectURL(url);
}

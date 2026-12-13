const DEVICE_ID_KEY = 'bilkot_device_id_v1';
const PENDING_PAIR_KEY = 'bilkot_pending_qr_pair_v1';
const LAST_ACCOUNT_KEY = 'bilkot_last_account_hint_v1';

export interface PendingQrPair {
  code: string;
  hintEmail: string;
}

export interface LastAccountHint {
  uid: string;
  email: string;
  displayName: string;
}

export function getStableDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
  } catch {
    // ignore storage errors
  }

  const arr = new Uint8Array(9);
  crypto.getRandomValues(arr);
  const hex = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  const id = `dev_${hex}`;
  try {
    localStorage.setItem(DEVICE_ID_KEY, id);
  } catch {
    // ignore storage errors
  }
  return id;
}

export function getReadableDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Bilkot Terminal';
  const ua = navigator.userAgent || '';
  let platform = 'Desktop';
  if (/Android/i.test(ua)) platform = 'Android Device';
  else if (/iPhone/i.test(ua)) platform = 'iPhone';
  else if (/iPad/i.test(ua)) platform = 'iPad';
  else if (/Windows/i.test(ua)) platform = 'Windows PC';
  else if (/Macintosh|Mac OS/i.test(ua)) platform = 'Mac';
  else if (/Linux/i.test(ua)) platform = 'Linux PC';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  return `${platform} · ${browser}`;
}

/**
 * Cryptographically strong single-use QR pairing code (e.g., BLK-7K4M-9Q2P-8X5V).
 */
export function generateSecurePairingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < bytes.length; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `BLK-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function buildPairingUrl(code: string, ownerEmail: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://bilkot.app';
  const url = new URL(origin);
  url.searchParams.set('pair', code);
  if (ownerEmail) {
    url.searchParams.set('hint', ownerEmail);
  }
  return url.toString();
}

/**
 * Safely parses either a scanned Bilkot QR URL or a manually entered pairing code.
 */
export function parsePairingInput(rawInput: string): PendingQrPair | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Case 1: Full QR URL
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      const code = (parsed.searchParams.get('pair') || '').trim().toUpperCase();
      const hintEmail = (parsed.searchParams.get('hint') || '').trim().slice(0, 254);
      if (/^[A-Z0-9_-]{8,32}$/.test(code)) {
        return { code, hintEmail };
      }
    } catch {
      return null;
    }
  }

  // Case 2: Direct pairing code (e.g. BLK-XXXX-XXXX-XXXX)
  const upper = trimmed.toUpperCase().replace(/\s+/g, '');
  if (/^[A-Z0-9_-]{8,32}$/.test(upper)) {
    return { code: upper, hintEmail: '' };
  }
  return null;
}

export function extractPairingFromWindowUrl(): PendingQrPair | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const pairCode = (params.get('pair') || '').trim().toUpperCase();
  const hintEmail = (params.get('hint') || '').trim().slice(0, 254);
  if (!pairCode || !/^[A-Z0-9_-]{8,32}$/.test(pairCode)) return null;

  // Clean query params from address bar after capturing
  try {
    const cleanUrl = `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, document.title, cleanUrl);
  } catch {
    // ignore history API errors in sandboxed iframes
  }

  const pair = { code: pairCode, hintEmail };
  savePendingQrPair(pair);
  return pair;
}

export function savePendingQrPair(pair: PendingQrPair): void {
  try {
    sessionStorage.setItem(PENDING_PAIR_KEY, JSON.stringify(pair));
  } catch {
    // ignore
  }
}

export function loadPendingQrPair(): PendingQrPair | null {
  try {
    const raw = sessionStorage.getItem(PENDING_PAIR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingQrPair>;
    if (parsed.code && /^[A-Z0-9_-]{8,32}$/.test(parsed.code)) {
      return {
        code: parsed.code,
        hintEmail: typeof parsed.hintEmail === 'string' ? parsed.hintEmail.slice(0, 254) : '',
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function clearPendingQrPair(): void {
  try {
    sessionStorage.removeItem(PENDING_PAIR_KEY);
  } catch {
    // ignore
  }
}

export function saveLastAccountHint(hint: LastAccountHint): void {
  try {
    localStorage.setItem(LAST_ACCOUNT_KEY, JSON.stringify(hint));
  } catch {
    // ignore
  }
}

export function loadLastAccountHint(): LastAccountHint | null {
  try {
    const raw = localStorage.getItem(LAST_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastAccountHint>;
    if (parsed.uid && parsed.email) {
      return {
        uid: String(parsed.uid),
        email: String(parsed.email),
        displayName: String(parsed.displayName || parsed.email),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function clearLastAccountHint(): void {
  try {
    localStorage.removeItem(LAST_ACCOUNT_KEY);
  } catch {
    // ignore
  }
}

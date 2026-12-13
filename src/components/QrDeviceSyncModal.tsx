import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Laptop,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { DevicePairing, LinkedDevice, UserProfile, UserRole } from '../types';
import { BILKOT_APP_NAME, BILKOT_LOGO_URL } from '../types';
import {
  buildPairingUrl,
  parsePairingInput,
  type PendingQrPair,
} from '../utils/deviceSync';
import { formatDateTime, getRoleLabel } from '../utils/format';
import { generateQrDataUrl } from '../utils/qrCode';

interface LinkDeviceQrModalProps {
  currentUser: UserProfile;
  currentDeviceId: string;
  activePairing: DevicePairing | null;
  linkedDevices: LinkedDevice[];
  canGenerateQr: boolean;
  onGeneratePairing: (assignedRole: UserRole) => Promise<void>;
  onRevokePairing: (pairingId: string) => Promise<void>;
  onRemoveLinkedDevice: (deviceId: string) => Promise<void>;
  onClose: () => void;
}

export function LinkDeviceQrModal({
  currentUser,
  currentDeviceId,
  activePairing,
  linkedDevices,
  canGenerateQr,
  onGeneratePairing,
  onRevokePairing,
  onRemoveLinkedDevice,
  onClose,
}: LinkDeviceQrModalProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [generating, setGenerating] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const pairingUrl = activePairing
    ? buildPairingUrl(activePairing.code, activePairing.ownerEmail)
    : '';

  useEffect(() => {
    if (!pairingUrl) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    void generateQrDataUrl(pairingUrl, 260)
      .then((res) => {
        if (!cancelled) setQrDataUrl(res);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pairingUrl]);

  const handleCreate = async () => {
    setGenerating(true);
    setError(null);
    try {
      await onGeneratePairing(selectedRole);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate pairing QR code.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (kind: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setError('Clipboard copy is blocked in this browser. Copy manually instead.');
    }
  };

  const remainingSec = activePairing
    ? Math.max(0, Math.floor((activePairing.expiresAtMs - nowMs) / 1000))
    : 0;
  const isExpired = Boolean(
    activePairing && activePairing.status === 'pending' && remainingSec <= 0
  );
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6 my-8 shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={BILKOT_LOGO_URL}
              alt={BILKOT_APP_NAME}
              className="w-10 h-10 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Link Another Device via QR
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Syncing all devices to{' '}
                <span className="font-mono font-semibold text-brand-600 dark:text-blue-400">
                  {currentUser.email}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close device link modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Left: QR Generator & Display */}
          <div className="md:col-span-6 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4">
            {!canGenerateQr ? (
              <div className="py-6 text-center space-y-2">
                <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Admin Permission Required
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Only an Admin account can generate QR pairing codes to link new devices to this workspace.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Access Level for New Device
                  </label>
                  <select
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="admin">Admin — Same Owner Access &amp; Full Sync</option>
                    <option value="manager">Manager — Billing, Stock &amp; Suppliers</option>
                    <option value="cashier">Cashier — POS Billing &amp; Stock View</option>
                    <option value="viewer">Viewer — Read-Only Reports &amp; Stock</option>
                  </select>
                </div>

                {activePairing && activePairing.status === 'claimed' ? (
                  <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2">
                    <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400 mx-auto" />
                    <p className="font-display text-sm font-bold text-emerald-800 dark:text-emerald-200">
                      Device Linked &amp; Syncing!
                    </p>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300">
                      {activePairing.claimedDeviceName || 'New Device'} ({activePairing.claimedByEmail}) is now uploading bills &amp; stock to the same workspace.
                    </p>
                    <button
                      type="button"
                      onClick={handleCreate}
                      disabled={generating}
                      className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Generate Another QR
                    </button>
                  </div>
                ) : activePairing && activePairing.status === 'pending' && !isExpired && qrDataUrl ? (
                  <div className="space-y-3 text-center">
                    <div className="inline-block p-2.5 bg-white rounded-xl border border-slate-200 shadow-xs">
                      <img
                        src={qrDataUrl}
                        alt="Bilkot Device Login QR Code"
                        className="w-44 h-44 block"
                      />
                    </div>
                    <div className="space-y-1">
                      <p className="font-mono text-sm font-bold tracking-wider text-slate-900 dark:text-white">
                        {activePairing.code}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Expires in{' '}
                        <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                          {mins}:{String(secs).padStart(2, '0')}
                        </span>{' '}
                        · Single-use · {getRoleLabel(activePairing.assignedRole)}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy('code', activePairing.code)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {copied === 'code' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copied === 'code' ? 'Copied' : 'Copy Code'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy('link', pairingUrl)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {copied === 'link' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copied === 'link' ? 'Copied' : 'Copy Link'}
                      </button>
                    </div>

                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleCreate}
                        disabled={generating}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        New QR
                      </button>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <button
                        type="button"
                        onClick={() => void onRevokePairing(activePairing.id)}
                        className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        Cancel Code
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="py-5 text-center space-y-3">
                    <div className="w-12 h-12 rounded-xl bg-brand-50 dark:bg-blue-950/60 text-brand-600 dark:text-blue-400 flex items-center justify-center mx-auto">
                      <QrCode className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {isExpired ? 'Previous QR Expired' : 'Ready to Pair a New Device'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Scan with any phone camera or Bilkot&apos;s built-in QR scanner to log in with the same data &amp; cloud sync.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCreate}
                      disabled={generating}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      <QrCode className="w-4 h-4" />
                      {generating ? 'Creating Secure QR...' : 'Generate Login QR Code'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: Steps & Active Linked Devices */}
          <div className="md:col-span-6 space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <p className="font-semibold text-slate-900 dark:text-white">
                How Multi-Device Sync Works
              </p>
              <ol className="space-y-1.5 text-slate-600 dark:text-slate-400 list-decimal pl-4">
                <li>
                  Scan the QR using your second phone&apos;s camera or tap <strong>Scan Login QR</strong> on Bilkot&apos;s login screen.
                </li>
                <li>
                  Tap <strong>Confirm &amp; Sync</strong> to sign in with permanent session persistence (never logs out after closing).
                </li>
                <li>
                  All bills, stock, and supplier entries from every device upload live to{' '}
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {currentUser.email}
                  </span>
                  .
                </li>
              </ol>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Linked Synced Devices ({linkedDevices.length})
              </p>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
                {linkedDevices.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                    Only this device is connected so far.
                  </p>
                ) : (
                  linkedDevices.map((dev) => {
                    const isThis = dev.deviceId === currentDeviceId;
                    const isMobile = /Android|iPhone|iPad/i.test(dev.deviceName);
                    return (
                      <div
                        key={dev.id}
                        className="p-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {isMobile ? (
                            <Smartphone className="w-4 h-4 text-brand-600 dark:text-blue-400 mt-0.5 shrink-0" />
                          ) : (
                            <Laptop className="w-4 h-4 text-brand-600 dark:text-blue-400 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {dev.deviceName} {isThis ? '(This Device)' : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {dev.userEmail} · {getRoleLabel(dev.role)}
                            </p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500">
                              Active: {formatDateTime(dev.lastActiveAt)}
                            </p>
                          </div>
                        </div>
                        {!isThis && (canGenerateQr || dev.userUid === currentUser.uid) && (
                          <button
                            type="button"
                            onClick={() => void onRemoveLinkedDevice(dev.id)}
                            title="Remove linked device"
                            className="p-1.5 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface QrCameraScannerModalProps {
  onDetected: (pair: PendingQrPair) => void;
  onClose: () => void;
}

export function QrCameraScannerModal({ onDetected, onClose }: QrCameraScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(true);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera access is not available here. Enter the pairing code below.');
        setScanning(false);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play();

        const scanFrame = () => {
          if (!active) return;
          const vid = videoRef.current;
          const canvas = canvasRef.current;
          if (vid && canvas && vid.readyState === vid.HAVE_ENOUGH_DATA) {
            const w = vid.videoWidth;
            const h = vid.videoHeight;
            if (w > 0 && h > 0) {
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(vid, 0, 0, w, h);
                const imageData = ctx.getImageData(0, 0, w, h);
                const result = jsQR(imageData.data, w, h, {
                  inversionAttempts: 'dontInvert',
                });
                if (result?.data) {
                  const parsed = parsePairingInput(result.data);
                  if (parsed) {
                    active = false;
                    stream?.getTracks().forEach((t) => t.stop());
                    onDetected(parsed);
                    return;
                  }
                }
              }
            }
          }
          rafId = window.requestAnimationFrame(scanFrame);
        };
        rafId = window.requestAnimationFrame(scanFrame);
      } catch {
        if (active) {
          setCameraError(
            'Camera permission denied or unavailable. Paste the QR link or enter the pairing code below.'
          );
          setScanning(false);
        }
      }
    }

    void startCamera();

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [onDetected]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parsePairingInput(manualInput);
    if (!parsed) {
      setManualError('Enter a valid Bilkot pairing code (e.g. BLK-XXXX-XXXX-XXXX) or link.');
      return;
    }
    onDetected(parsed);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 my-8 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Scan Bilkot Sync QR Code
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Point your camera at the QR displayed on your main logged-in device.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR scanner"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Camera Viewfinder */}
        <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-square max-h-64 w-full flex items-center justify-center border border-slate-200 dark:border-slate-800">
          {!cameraError ? (
            <>
              <video
                ref={videoRef}
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <div className="pointer-events-none absolute inset-6 border-2 border-blue-400/80 rounded-xl" />
              {scanning && (
                <div className="pointer-events-none absolute bottom-3 inset-x-0 text-center">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-950/75 text-white text-[11px] font-medium">
                    <Camera className="w-3.5 h-3.5" />
                    Scanning for Bilkot QR...
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="p-6 text-center space-y-2">
              <Camera className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-300">{cameraError}</p>
            </div>
          )}
        </div>

        {/* Manual Code / Link Fallback */}
        <form onSubmit={handleManualSubmit} className="space-y-3 pt-1 border-t border-slate-200 dark:border-slate-800">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Or enter pairing code / paste sync link
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => {
                setManualInput(e.target.value);
                setManualError(null);
              }}
              placeholder="BLK-XXXX-XXXX-XXXX"
              className="flex-1 px-3 py-2 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg whitespace-nowrap cursor-pointer"
            >
              Connect
            </button>
          </div>
          {manualError && <p className="text-xs text-rose-600 dark:text-rose-400">{manualError}</p>}
        </form>
      </div>
    </div>
  );
}

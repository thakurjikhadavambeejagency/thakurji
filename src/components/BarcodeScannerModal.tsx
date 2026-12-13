import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, CheckCircle2, Keyboard, ScanBarcode, X } from 'lucide-react';

interface BarcodeScannerModalProps {
  title?: string;
  subtitle?: string;
  continuous?: boolean;
  onScan: (code: string) => { ok: boolean; message: string } | void;
  onClose: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.QR_CODE,
];

function playBeep(success: boolean) {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = success ? 1040 : 320;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.09 : 0.16));
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 250);
  } catch {
    // Audio playback optional
  }
}

export function BarcodeScannerModal({
  title = 'Scan Product Barcode',
  subtitle = 'Point your camera at a product barcode or QR label, or enter the code manually below.',
  continuous = false,
  onScan,
  onClose,
}: BarcodeScannerModalProps) {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const containerId = `bilkot-barcode-reader-${rawId}`;
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const handleDecodedCode = (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    const now = Date.now();
    if (
      lastScanRef.current.code === clean &&
      now - lastScanRef.current.time < 1400
    ) {
      return;
    }
    lastScanRef.current = { code: clean, time: now };

    const result = onScanRef.current(clean);
    const ok = result ? result.ok : true;
    const message = result ? result.message : `Scanned: ${clean}`;
    playBeep(ok);
    setScanFeedback({ ok, message });

    if (!continuous && ok) {
      window.setTimeout(() => {
        onCloseRef.current();
      }, 150);
    }
  };

  useEffect(() => {
    let active = true;
    let started = false;
    const scanner = new Html5Qrcode(containerId, {
      formatsToSupport: SUPPORTED_FORMATS,
      verbose: false,
    });

    async function startCamera() {
      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 250, height: 140 },
            aspectRatio: 1.4,
          },
          (decodedText) => {
            if (!active) return;
            handleDecodedCode(decodedText);
          },
          () => {
            // Ignore per-frame decode misses
          }
        );
        started = true;
        if (active) {
          setCameraState('active');
          setCameraError(null);
        } else {
          await scanner.stop().catch(() => {});
          scanner.clear();
        }
      } catch (err) {
        if (!active) return;
        setCameraState('error');
        setCameraError(
          err instanceof Error
            ? err.message
            : 'Camera access unavailable. You can still type or use a USB barcode gun below.'
        );
      }
    }

    void startCamera();

    return () => {
      active = false;
      if (started) {
        void scanner
          .stop()
          .catch(() => {})
          .finally(() => {
            try {
              scanner.clear();
            } catch {
              // ignore cleanup errors
            }
          });
      }
    };
  }, [containerId]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    handleDecodedCode(clean);
    setManualCode('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 my-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-50 dark:bg-blue-950/60 text-brand-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close barcode scanner"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800 min-h-[220px] flex items-center justify-center">
          <div id={containerId} className="w-full" />
          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300 text-xs bg-slate-950/80">
              <Camera className="w-6 h-6 animate-pulse" />
              <span>Starting camera barcode scanner...</span>
            </div>
          )}
          {cameraState === 'error' && (
            <div className="p-5 text-center space-y-2 text-slate-300">
              <Camera className="w-7 h-7 mx-auto text-amber-400" />
              <p className="text-xs font-semibold text-white">Camera Not Available</p>
              <p className="text-[11px] text-slate-400">{cameraError}</p>
            </div>
          )}
        </div>

        {scanFeedback && (
          <div
            className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
              scanFeedback.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-medium">{scanFeedback.message}</span>
          </div>
        )}

        {/* Manual / USB Barcode Gun Input */}
        <form onSubmit={handleManualSubmit} className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
            <Keyboard className="w-3.5 h-3.5" />
            Or type / scan with USB barcode scanner
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              autoFocus
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Scan or type barcode / SKU + Enter"
              className="flex-1 px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
            >
              Add
            </button>
          </div>
        </form>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
          >
            {continuous ? 'Done Scanning' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
}

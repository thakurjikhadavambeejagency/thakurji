import React, { useState } from 'react';
import {
  ArrowUpRight,
  Clock,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Moon,
  Phone,
  QrCode,
  Send,
  ShieldCheck,
  Sprout,
  Sun,
  Unlock,
  X,
} from 'lucide-react';
import { BILKOT_APP_NAME, BILKOT_LOGO_URL } from '../types';
import type { PendingQrPair } from '../utils/deviceSync';
import { hashPassword } from '../utils/format';
import { QrCameraScannerModal } from './QrDeviceSyncModal';

const AGENCY_INFO = {
  name: 'Thakur Ji Khad Avam Beej Agency',
  shortName: 'Thakur Ji Khad Avam Beej',
  phoneDisplay: '+91 90275 56884',
  phoneHref: 'tel:+919027556884',
  whatsappBase: 'https://wa.me/919027556884',
  email: 'thakurjikhadavambeejagency@gmail.com',
  mapsUrl: 'https://maps.app.goo.gl/FLMa91hRhPQJ6Y4r9',
  addressLine1: 'In front of MJD Garden, National Highway 2 (NH-2)',
  addressLine2: 'Vijaypura (Vijaypurnagla Bhavesingh), Near Sabji Mandi, Makkhanpur',
  cityStatePin: 'Firozabad, Uttar Pradesh 283205, India',
  hours: '7:00 AM – 5:00 PM (Daily)',
};

interface SignInScreenProps {
  onSignIn: (loginHint?: string) => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  pendingQrPair: PendingQrPair | null;
  onSetPendingQrPair: (pair: PendingQrPair | null) => void;
}

export function SignInScreen({
  onSignIn,
  signingIn,
  authError,
  darkMode,
  onToggleTheme,
  pendingQrPair,
  onSetPendingQrPair,
}: SignInScreenProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [seedsImgFailed, setSeedsImgFailed] = useState(false);
  const [storeImgFailed, setStoreImgFailed] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Farmer Inquiry Form State
  const [inquiryName, setInquiryName] = useState('');
  const [inquiryPhone, setInquiryPhone] = useState('');
  const [inquiryVillage, setInquiryVillage] = useState('');
  const [inquiryNeed, setInquiryNeed] = useState('');
  const [inquiryError, setInquiryError] = useState<string | null>(null);
  const [inquiryReadyHref, setInquiryReadyHref] = useState<string | null>(null);

  const handleScrollToLogin = () => {
    const el = document.getElementById('staff-login');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = inquiryName.trim();
    const cleanPhone = inquiryPhone.trim();
    const cleanNeed = inquiryNeed.trim();
    if (!cleanName) {
      setInquiryError('Please enter your name.');
      return;
    }
    if (cleanPhone && cleanPhone.replace(/\D/g, '').length < 10) {
      setInquiryError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!cleanNeed) {
      setInquiryError('Please mention the seed, fertilizer, or crop product you need.');
      return;
    }
    setInquiryError(null);
    const lines = [
      `Namaste ${AGENCY_INFO.name},`,
      `Name: ${cleanName}`,
      cleanPhone ? `Mobile: ${cleanPhone}` : '',
      inquiryVillage.trim() ? `Village/Area: ${inquiryVillage.trim()}` : '',
      `Requirement: ${cleanNeed}`,
    ].filter(Boolean);
    const url = `${AGENCY_INFO.whatsappBase}?text=${encodeURIComponent(lines.join('\n'))}`;
    setInquiryReadyHref(url);
  };

  return (
    <div
      id="top"
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
    >
      {/* Top Bar: Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <a
            href="#top"
            className="font-display text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 truncate max-w-[210px] sm:max-w-none"
          >
            {AGENCY_INFO.name}
          </a>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#top"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </a>
            <a
              href="#products"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Seeds &amp; Khad
            </a>
            <a
              href="#about"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              About Agency
            </a>
            <a
              href="#visit"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Visit &amp; Contact
            </a>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleScrollToLogin}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Staff Login
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split + Staff Login Portal */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 7 Cols: Agency Visual & Value Proposition */}
            <div className="lg:col-span-7 relative rounded-2xl overflow-hidden bg-slate-900 min-h-[420px] lg:min-h-[540px] flex flex-col justify-between">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/amul_agri_hero_1796911191243.jpg"
                  alt="Sunlit agricultural supply center overlooking green wheat and mustard fields in Uttar Pradesh"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/55 to-slate-950/25" />

              <div className="relative z-10 p-6 sm:p-10 flex flex-col justify-between h-full text-white">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-200/95">
                  <span>Makkhanpur, NH-2 Firozabad</span>
                  <span aria-hidden="true">·</span>
                  <span>Uttar Pradesh 283205</span>
                  <span aria-hidden="true">·</span>
                  <span>Open {AGENCY_INFO.hours}</span>
                </div>

                <div className="max-w-xl space-y-4 mt-10">
                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-tight leading-[1.12] [text-wrap:balance]">
                    Genuine Seeds, Fertilizers &amp; Crop Care for Firozabad Farmers.
                  </h1>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-lg">
                    Serving Makkhanpur, Vijaypura, Gonch, and nearby farming communities along National Highway 2 with certified Rabi &amp; Kharif seeds, authentic fertilizers, pesticides, and practical field guidance.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <a
                      href={AGENCY_INFO.phoneHref}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      Call {AGENCY_INFO.phoneDisplay}
                    </a>
                    <a
                      href={AGENCY_INFO.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-white/15 hover:bg-white/25 backdrop-blur-xs rounded-lg transition-colors whitespace-nowrap"
                    >
                      <MapPin className="w-4 h-4 shrink-0" />
                      Google Maps Directions
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    <a
                      href={AGENCY_INFO.whatsappBase}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600/90 hover:bg-emerald-600 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      WhatsApp
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Right 5 Cols: Bilkot POS Staff & Owner Login Card */}
            <div
              id="staff-login"
              className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between"
            >
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={BILKOT_LOGO_URL}
                      alt={BILKOT_APP_NAME}
                      className="w-14 h-14 rounded-xl bg-white p-1.5 border border-slate-200 dark:border-slate-700 object-contain shrink-0"
                    />
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {BILKOT_APP_NAME} by Thakur Ji
                      </p>
                      <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Agency POS &amp; Billing Login
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    aria-label="Toggle light or dark theme"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  >
                    {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  </button>
                </div>

                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Authorized staff and owner sign-in for {AGENCY_INFO.name}. Sign in once to stay logged in permanently, or link another counter computer or phone by scanning a Sync QR code.
                </p>

                {pendingQrPair && (
                  <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-brand-700 dark:text-blue-300">
                        <QrCode className="w-4 h-4 shrink-0" />
                        <p className="text-xs font-bold tracking-wide">QR Device Sync Ready</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSetPendingQrPair(null)}
                        aria-label="Clear QR pairing"
                        className="p-0.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">
                      Pairing Code:{' '}
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {pendingQrPair.code}
                      </span>
                    </p>
                    {pendingQrPair.hintEmail && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Target Sync Email:{' '}
                        <span className="font-mono font-semibold text-brand-700 dark:text-blue-300">
                          {pendingQrPair.hintEmail}
                        </span>
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => void onSignIn(pendingQrPair.hintEmail || undefined)}
                      disabled={signingIn}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      {signingIn ? 'Connecting & Syncing...' : 'Confirm & Sync This Device Now'}
                    </button>
                  </div>
                )}

                {authError && (
                  <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300">
                    {authError}
                  </div>
                )}

                <div className="space-y-3">
                  {!pendingQrPair && (
                    <button
                      type="button"
                      onClick={() => void onSignIn()}
                      disabled={signingIn}
                      className="w-full flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      {signingIn ? 'Signing in...' : 'Continue with Google (Stay Logged In)'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    disabled={signingIn}
                    className="w-full flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <QrCode className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    {pendingQrPair ? 'Scan a Different Device QR' : 'Login & Sync via QR Code'}
                  </button>
                </div>
              </div>

              <div className="pt-5 mt-6 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex items-start justify-between gap-4">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Desktop Keyboard POS
                  </span>
                  <span className="text-right">Full shortcut billing &amp; thermal print</span>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Permanent Session
                  </span>
                  <span className="text-right">Stays logged in even after closing</span>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Cloud &amp; Offline Sync
                  </span>
                  <span className="text-right">All devices upload to same agency ID</span>
                </div>
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column Google Business Info Strip */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Location</p>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Opp. MJD Garden, NH-2
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Vijaypura, Near Sabji Mandi, Makkhanpur, Firozabad
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Business Hours
              </p>
              <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                7:00 AM – 5:00 PM
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Open morning to evening for counter &amp; mandi supply
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Phone &amp; WhatsApp
              </p>
              <a
                href={AGENCY_INFO.phoneHref}
                className="text-sm font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline block tabular-nums"
              >
                {AGENCY_INFO.phoneDisplay}
              </a>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {AGENCY_INFO.email}
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Google Maps Listing
              </p>
              <a
                href={AGENCY_INFO.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                View Location &amp; Rate Us
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Pin code 283205 · Firozabad District, UP
              </p>
            </div>
          </div>
        </section>

        {/* Products & Agricultural Services Bento */}
        <section
          id="products"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-slate-200 dark:border-slate-800"
        >
          <div className="max-w-2xl space-y-2 mb-8">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Agricultural Inputs &amp; Farm Supply
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              Complete Khad, Certified Beej &amp; Crop Protection Under One Roof
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Stocked every sowing season for Firozabad, Makkhanpur, and nearby rural belts with genuine manufacturer-sealed bags and fair counter pricing.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* 01. Certified Seeds (2 cols) */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-5 relative min-h-[220px] bg-slate-100 dark:bg-slate-800">
                {!seedsImgFailed ? (
                  <img
                    src="/src/assets/images/thakurji_seeds_crop_care_1797155500372.jpg"
                    alt="Mustard seeds, wheat grains, and healthy young green sprouts"
                    referrerPolicy="no-referrer"
                    onError={() => setSeedsImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-emerald-50 dark:bg-emerald-950/40">
                    <Sprout className="w-10 h-10 text-emerald-700 dark:text-emerald-400" />
                  </div>
                )}
              </div>
              <div className="md:col-span-7 p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    01. Certified Hybrid &amp; High-Yield Seeds
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    High-germination hybrid and research seeds including Pioneer Sarson (Mustard), Wheat, Bajra, Paddy, Potato, and seasonal vegetable seeds tested for western Uttar Pradesh soils.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span>Pioneer Sarson</span>
                  <span aria-hidden="true">·</span>
                  <span>Rabi &amp; Kharif Varieties</span>
                  <span aria-hidden="true">·</span>
                  <span>Batch &amp; Expiry Verified</span>
                </div>
              </div>
            </div>

            {/* 02. Fertilizers */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  02. Fertilizers &amp; Soil Nutrition
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Balanced crop nutrition including DAP, Urea, NPK complexes, Potash, Zinc Sulphate, Sulphur, and organic soil conditioners available in full 50 kg bags and retail quantities.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
                <span>50 kg Bags &amp; Loose Kg</span>
                <span aria-hidden="true">·</span>
                <span>Micronutrients</span>
              </div>
            </div>

            {/* 03. Crop Protection */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  03. Crop Protection &amp; Pesticides
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Trusted insecticides, fungicides, weedicides, and plant growth regulators to safeguard mustard, wheat, potato, and vegetable crops from pests and seasonal blight.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
                <span>Safe Dosage Advice</span>
                <span aria-hidden="true">·</span>
                <span>Sealed Packs</span>
              </div>
            </div>

            {/* 04. Farmer Consultation & Counter Supply (2 cols) */}
            <div
              id="about"
              className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12"
            >
              <div className="md:col-span-7 p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    04. Agricultural Consultation &amp; Fast Digital Counter
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Located right opposite MJD Garden on NH-2 near Makkhanpur Sabji Mandi, our agency combines direct farmer crop consultation with clear digital billing, khata/udhari ledger tracking, and instant UPI &amp; printed receipts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span>Farmer Udhari Khata</span>
                  <span aria-hidden="true">·</span>
                  <span>GST &amp; Thermal Bills</span>
                  <span aria-hidden="true">·</span>
                  <span>Direct Mandi Access</span>
                </div>
              </div>
              <div className="md:col-span-5 relative min-h-[220px] bg-slate-100 dark:bg-slate-800">
                {!storeImgFailed ? (
                  <img
                    src="/src/assets/images/thakurji_agency_storefront_1797155499813.jpg"
                    alt="Agricultural supply shop counter serving farmer with seed bags and crop nutrition products"
                    referrerPolicy="no-referrer"
                    onError={() => setStoreImgFailed(true)}
                    className="w-full h-full object-cover object-bottom"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-emerald-50 dark:bg-emerald-950/40">
                    <Sprout className="w-10 h-10 text-emerald-700 dark:text-emerald-400" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Visit Us & Direct Farmer Inquiry */}
        <section
          id="visit"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-slate-200 dark:border-slate-800"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 6 Cols: Verified Google Address & Contact Details */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Visit Our Store on NH-2
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {AGENCY_INFO.name}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Conveniently situated on National Highway 2 near Sabji Mandi Makkhanpur for easy tractor, trolley, and farmer access from across Firozabad district.
                </p>
              </div>

              <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
                <div className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-1 shrink-0" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Agency Address</p>
                    <p className="text-slate-600 dark:text-slate-400">
                      {AGENCY_INFO.addressLine1}
                      <br />
                      {AGENCY_INFO.addressLine2}
                      <br />
                      {AGENCY_INFO.cityStatePin}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-1 shrink-0" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Opening Hours</p>
                    <p className="text-slate-600 dark:text-slate-400 tabular-nums">
                      {AGENCY_INFO.hours}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-1 shrink-0" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Direct Phone &amp; WhatsApp
                    </p>
                    <a
                      href={AGENCY_INFO.phoneHref}
                      className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline tabular-nums"
                    >
                      {AGENCY_INFO.phoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Mail className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-1 shrink-0" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Email</p>
                    <a
                      href={`mailto:${AGENCY_INFO.email}`}
                      className="text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 break-all"
                    >
                      {AGENCY_INFO.email}
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href={AGENCY_INFO.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white rounded-lg transition-colors whitespace-nowrap"
                >
                  <MapPin className="w-4 h-4" />
                  Open in Google Maps &amp; Rate Us
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
                <a
                  href={AGENCY_INFO.phoneHref}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Phone className="w-4 h-4" />
                  Call Store
                </a>
              </div>
            </div>

            {/* Right 6 Cols: Direct Farmer Stock & Rate Inquiry Form */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="space-y-1">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Check Seed or Fertilizer Availability
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter your requirement below to prepare a direct WhatsApp message for {AGENCY_INFO.name}.
                </p>
              </div>

              {inquiryError && (
                <div className="p-3 rounded-lg text-xs font-medium bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                  {inquiryError}
                </div>
              )}

              <form onSubmit={handleInquirySubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Farmer / Buyer Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={inquiryName}
                      onChange={(e) => {
                        setInquiryName(e.target.value);
                        setInquiryReadyHref(null);
                      }}
                      placeholder="e.g. Suresh Yadav"
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      value={inquiryPhone}
                      onChange={(e) => {
                        setInquiryPhone(e.target.value);
                        setInquiryReadyHref(null);
                      }}
                      placeholder="10-digit mobile"
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Village / Locality
                  </label>
                  <input
                    type="text"
                    value={inquiryVillage}
                    onChange={(e) => {
                      setInquiryVillage(e.target.value);
                      setInquiryReadyHref(null);
                    }}
                    placeholder="e.g. Makkhanpur, Vijaypura, Gonch..."
                    className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Seed / Fertilizer / Product Needed *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={inquiryNeed}
                    onChange={(e) => {
                      setInquiryNeed(e.target.value);
                      setInquiryReadyHref(null);
                    }}
                    placeholder="e.g. Pioneer Sarson 45S46 2 kg, DAP 5 bags..."
                    className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 resize-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Prepare WhatsApp Inquiry
                  </button>
                  {inquiryReadyHref && (
                    <a
                      href={inquiryReadyHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-lg transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Send on WhatsApp Now
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="space-y-0.5">
            <p className="font-semibold text-slate-900 dark:text-white">{AGENCY_INFO.name}</p>
            <p>
              Opp. MJD Garden, NH-2, Makkhanpur, Firozabad, UP 283205 · Powered by {BILKOT_APP_NAME}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#products" className="hover:text-slate-900 dark:hover:text-white">
              Products
            </a>
            <a
              href={AGENCY_INFO.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Google Maps
            </a>
            <a href={AGENCY_INFO.phoneHref} className="hover:text-slate-900 dark:hover:text-white">
              {AGENCY_INFO.phoneDisplay}
            </a>
            <button
              type="button"
              onClick={handleScrollToLogin}
              className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Staff Login
            </button>
          </div>
        </div>
      </footer>

      {scannerOpen && (
        <QrCameraScannerModal
          onDetected={(pair) => {
            setScannerOpen(false);
            onSetPendingQrPair(pair);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}

interface AppLockOverlayProps {
  userName: string;
  userEmail: string;
  expectedPinHash: string;
  onUnlock: () => void;
  onSignOut: () => Promise<void>;
}

export function AppLockOverlay({
  userName,
  userEmail,
  expectedPinHash,
  onUnlock,
  onSignOut,
}: AppLockOverlayProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Enter your workspace password or PIN.');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const candidateHash = await hashPassword(password.trim());
      if (candidateHash === expectedPinHash) {
        setPassword('');
        onUnlock();
      } else {
        setError('Incorrect password or PIN. Please try again.');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <img
              src={BILKOT_LOGO_URL}
              alt={BILKOT_APP_NAME}
              className="w-10 h-10 rounded-lg bg-white p-0.5 border border-slate-200 dark:border-slate-700 object-contain"
            />
            <div className="w-9 h-9 rounded-lg bg-brand-50 dark:bg-blue-950/60 text-brand-600 dark:text-blue-400 flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {BILKOT_APP_NAME} Locked
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {userName} · {userEmail}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="unlock-pin-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Workspace Password / PIN
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="unlock-pin-input"
                type="password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password or PIN"
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-600/30 focus:border-brand-600"
              />
            </div>
            {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={checking}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <Unlock className="w-4 h-4" />
            {checking ? 'Verifying...' : 'Unlock Workspace'}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Works offline &amp; online</span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 font-medium cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Switch Account
          </button>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudOff,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  History,
  ImagePlus,
  KeyRound,
  Link2,
  Lock,
  Play,
  Printer,
  QrCode,
  Search,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AuditLog,
  BackupRecord,
  Invoice,
  InvoiceTheme,
  Product,
  RolePermissions,
  Supplier,
  SupplierTransaction,
  TeamInvite,
  UserProfile,
  UserRole,
  UserSecuritySettings,
  WorkspaceSettings,
} from '../types';
import { BILKOT_APP_NAME, FIELD_LIMITS } from '../types';
import {
  clampNumber,
  clampString,
  formatCurrency,
  formatDateTime,
  getRoleLabel,
  getTodayIsoDate,
  hashPassword,
} from '../utils/format';
import {
  downloadJsonBackup,
  exportFullWorkbookExcel,
  exportReportTableExcel,
} from '../utils/exportReports';
import {
  decryptBackupPayload,
  downloadEncryptedBackupFile,
  encryptBackupPayload,
  type EncryptedBackupEnvelope,
} from '../utils/shareUtils';
import {
  buildUpiPaymentUri,
  cacheReceiptLogoLocally,
  compressReceiptLogoFile,
  DEFAULT_RATING_QR_LABEL,
  DEFAULT_RATING_QR_URL,
  DEFAULT_UPI_QR_LABEL,
  generateQrDataUrl,
  getCachedQrDataUrl,
  getSafeReceiptLogoUrl,
  sanitizeHttpQrUrl,
} from '../utils/qrCode';
import {
  createSampleThermalInvoice,
  type ThermalPaperWidth,
  type ThermalPrinterConfig,
} from '../utils/thermalPrint';

interface SettingsViewProps {
  currentUser: UserProfile;
  effectiveRole: UserRole;
  previewRole: UserRole | null;
  onSetPreviewRole: (role: UserRole | null) => void;
  permissions: RolePermissions;
  settings: WorkspaceSettings;
  securitySettings: UserSecuritySettings | null;
  usersList: UserProfile[];
  teamInvites: TeamInvite[];
  backups: BackupRecord[];
  products: Product[];
  invoices: Invoice[];
  customersCount: number;
  customerTransactionsCount: number;
  suppliers: Supplier[];
  transactions: SupplierTransaction[];
  manualOfflineMode: boolean;
  isBrowserOnline: boolean;
  hasPendingWrites: boolean;
  onToggleManualOffline: () => Promise<void>;
  onSaveWorkspaceSettings: (next: Partial<WorkspaceSettings>) => Promise<void>;
  onSaveSecuritySettings: (next: {
    lockEnabled: boolean;
    pinHash: string;
    autoLockMinutes: number;
  }) => Promise<void>;
  onLockNow: () => void;
  onUpdateUserRole: (userId: string, role: UserRole, isActive: boolean) => Promise<void>;
  onCreateTeamInvite: (email: string, displayName: string, role: UserRole) => Promise<void>;
  onDeleteTeamInvite: (inviteId: string) => Promise<void>;
  onRunManualBackup: () => Promise<void>;
  onDeleteBackup: (backupId: string) => Promise<void>;
  onRestoreBackupJson: (file: File) => Promise<string>;
  onDeleteAllData: () => Promise<string>;
  thermalConfig: ThermalPrinterConfig;
  onUpdateThermalConfig: (next: ThermalPrinterConfig) => void;
  onThermalPreview: (invoice: Invoice) => void;
  onReplayIntro: () => void;
  linkedDevicesCount: number;
  onOpenQrSync: () => void;
  auditLogs?: AuditLog[];
}

type SettingsTab = 'security' | 'printer' | 'backups' | 'audit' | 'team' | 'business';

export function SettingsView({
  currentUser,
  effectiveRole,
  previewRole,
  onSetPreviewRole,
  permissions,
  settings,
  securitySettings,
  usersList,
  teamInvites,
  backups,
  products,
  invoices,
  customersCount,
  customerTransactionsCount,
  suppliers,
  transactions,
  manualOfflineMode,
  isBrowserOnline,
  hasPendingWrites,
  onToggleManualOffline,
  onSaveWorkspaceSettings,
  onSaveSecuritySettings,
  onLockNow,
  onUpdateUserRole,
  onCreateTeamInvite,
  onDeleteTeamInvite,
  onRunManualBackup,
  onDeleteBackup,
  onRestoreBackupJson,
  onDeleteAllData,
  thermalConfig,
  onUpdateThermalConfig,
  onThermalPreview,
  onReplayIntro,
  linkedDevicesCount,
  onOpenQrSync,
  auditLogs = [],
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>('security');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteAllModalOpen, setDeleteAllModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAll, setDeletingAll] = useState(false);

  // Password Protection form
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(
    String(securitySettings?.autoLockMinutes ?? 15)
  );

  // Business Settings form (synced with Firestore settings)
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [gstin, setGstin] = useState(settings.gstin);
  const [phone, setPhone] = useState(settings.phone);
  const [address, setAddress] = useState(settings.address);
  const [stateName, setStateName] = useState(settings.stateName || '');
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix);
  const [invoiceTheme, setInvoiceTheme] = useState<InvoiceTheme>(settings.invoiceTheme || 'classic');
  const [storeTagline, setStoreTagline] = useState(settings.storeTagline || '');
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(settings.autoBackupEnabled);
  const [backupRetentionDays, setBackupRetentionDays] = useState(
    String(settings.backupRetentionDays)
  );
  const [receiptLogoDataUrl, setReceiptLogoDataUrl] = useState(
    getSafeReceiptLogoUrl(settings)
  );
  const [ratingQrUrl, setRatingQrUrl] = useState(
    settings.ratingQrUrl !== undefined ? settings.ratingQrUrl : DEFAULT_RATING_QR_URL
  );
  const [ratingQrLabel, setRatingQrLabel] = useState(
    settings.ratingQrLabel !== undefined ? settings.ratingQrLabel : DEFAULT_RATING_QR_LABEL
  );
  const [upiId, setUpiId] = useState(settings.upiId || '');
  const [upiPayeeName, setUpiPayeeName] = useState(settings.upiPayeeName || '');
  const [upiQrLabel, setUpiQrLabel] = useState(
    settings.upiQrLabel !== undefined ? settings.upiQrLabel : DEFAULT_UPI_QR_LABEL
  );

  // Encrypted backup & audit trail UI state
  const [encPassword, setEncPassword] = useState('');
  const [restoreEncPassword, setRestoreEncPassword] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter !== 'all' && log.action !== auditActionFilter) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.entityType.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditActionFilter]);

  useEffect(() => {
    setBusinessName(settings.businessName);
    setGstin(settings.gstin);
    setPhone(settings.phone);
    setAddress(settings.address);
    setStateName(settings.stateName || '');
    setInvoicePrefix(settings.invoicePrefix);
    setInvoiceTheme(settings.invoiceTheme || 'classic');
    setStoreTagline(settings.storeTagline || '');
    setAutoBackupEnabled(settings.autoBackupEnabled);
    setBackupRetentionDays(String(settings.backupRetentionDays));
    setReceiptLogoDataUrl(getSafeReceiptLogoUrl(settings));
    setRatingQrUrl(
      settings.ratingQrUrl !== undefined ? settings.ratingQrUrl : DEFAULT_RATING_QR_URL
    );
    setRatingQrLabel(
      settings.ratingQrLabel !== undefined ? settings.ratingQrLabel : DEFAULT_RATING_QR_LABEL
    );
    setUpiId(settings.upiId || '');
    setUpiPayeeName(settings.upiPayeeName || '');
    setUpiQrLabel(
      settings.upiQrLabel !== undefined ? settings.upiQrLabel : DEFAULT_UPI_QR_LABEL
    );
  }, [settings]);

  // Team Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('cashier');

  const showStatus = (type: 'ok' | 'err', text: string) => {
    setStatusMsg({ type, text });
  };

  const handleReceiptLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusMsg(null);
    setBusy(true);
    try {
      const compressed = await compressReceiptLogoFile(file);
      setReceiptLogoDataUrl(compressed);
      cacheReceiptLogoLocally(compressed);
      await onSaveWorkspaceSettings({ receiptLogoDataUrl: compressed });
      showStatus('ok', 'Business receipt logo saved & synced for printing on all receipts.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to save logo image.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveReceiptLogo = async () => {
    setStatusMsg(null);
    setBusy(true);
    try {
      setReceiptLogoDataUrl('');
      cacheReceiptLogoLocally('');
      await onSaveWorkspaceSettings({ receiptLogoDataUrl: '' });
      showStatus('ok', 'Business receipt logo removed.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to remove logo.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (newPin.trim().length < 4) {
      showStatus('err', 'Password / PIN must be at least 4 characters long.');
      return;
    }
    if (newPin !== confirmPin) {
      showStatus('err', 'Confirmation does not match.');
      return;
    }
    setBusy(true);
    try {
      const pinHash = await hashPassword(newPin.trim());
      await onSaveSecuritySettings({
        lockEnabled: true,
        pinHash,
        autoLockMinutes: clampNumber(parseInt(autoLockMinutes, 10) || 15, 0, 120),
      });
      setNewPin('');
      setConfirmPin('');
      showStatus('ok', 'Workspace password protection enabled and synced.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to save password.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateAutoLock = async (mins: string) => {
    setAutoLockMinutes(mins);
    if (!securitySettings?.lockEnabled) return;
    try {
      await onSaveSecuritySettings({
        lockEnabled: true,
        pinHash: securitySettings.pinHash,
        autoLockMinutes: clampNumber(parseInt(mins, 10) || 0, 0, 120),
      });
      showStatus('ok', 'Auto-lock timer updated.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to update timer.');
    }
  };

  const handleDisablePin = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      await onSaveSecuritySettings({
        lockEnabled: false,
        pinHash: '',
        autoLockMinutes: 0,
      });
      showStatus('ok', 'Password lock disabled.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to disable lock.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canManageSettings) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const trimmedLink = ratingQrUrl.trim();
      const safeLink = trimmedLink ? sanitizeHttpQrUrl(trimmedLink) : '';
      if (trimmedLink && !safeLink) {
        showStatus('err', 'Left QR Link must start with http:// or https://');
        setBusy(false);
        return;
      }
      const cleanUpiId = clampString(upiId, FIELD_LIMITS.upiId);
      if (cleanUpiId && !cleanUpiId.includes('@')) {
        showStatus('err', 'Please enter a valid UPI ID (for example: shopname@upi or 98xxxx@ybl).');
        setBusy(false);
        return;
      }

      await onSaveWorkspaceSettings({
        businessName: clampString(businessName || BILKOT_APP_NAME, FIELD_LIMITS.businessName),
        gstin: clampString(gstin, FIELD_LIMITS.gstin),
        phone: clampString(phone, FIELD_LIMITS.phone),
        address: clampString(address, FIELD_LIMITS.address),
        stateName: clampString(stateName, FIELD_LIMITS.stateName),
        invoicePrefix: clampString(invoicePrefix || 'BLK', FIELD_LIMITS.invoicePrefix),
        invoiceTheme,
        storeTagline: clampString(storeTagline, FIELD_LIMITS.storeTagline),
        autoBackupEnabled,
        backupRetentionDays: clampNumber(parseInt(backupRetentionDays, 10) || 30, 1, 365),
        receiptLogoDataUrl,
        ratingQrUrl: safeLink,
        ratingQrLabel: clampString(ratingQrLabel || DEFAULT_RATING_QR_LABEL, FIELD_LIMITS.qrLabel),
        upiId: cleanUpiId,
        upiPayeeName: clampString(upiPayeeName, FIELD_LIMITS.upiPayeeName),
        upiQrLabel: clampString(upiQrLabel || DEFAULT_UPI_QR_LABEL, FIELD_LIMITS.qrLabel),
      });
      showStatus('ok', 'Business profile, receipt logo & bill QR codes saved and synced.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to save business settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canManageUsers) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await onCreateTeamInvite(
        clampString(inviteEmail.toLowerCase(), FIELD_LIMITS.email),
        clampString(inviteName, FIELD_LIMITS.displayName),
        inviteRole
      );
      setInviteEmail('');
      setInviteName('');
      setInviteRole('cashier');
      showStatus('ok', 'Staff role invitation saved.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to save invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupNow = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      await onRunManualBackup();
      showStatus('ok', 'Backup snapshot recorded to cloud and archived locally.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const msg = await onRestoreBackupJson(file);
      showStatus('ok', msg);
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleDownloadEncryptedBackup = async () => {
    setStatusMsg(null);
    if (encPassword.trim().length < 4) {
      showStatus('err', 'Enter a backup password (minimum 4 characters) to encrypt.');
      return;
    }
    setBusy(true);
    try {
      const envelope = await encryptBackupPayload(
        {
          exportedAt: new Date().toISOString(),
          businessName: settings.businessName,
          products,
          invoices,
          suppliers,
          transactions,
        },
        encPassword.trim()
      );
      downloadEncryptedBackupFile(envelope, getTodayIsoDate());
      setEncPassword('');
      showStatus('ok', 'AES-256-GCM encrypted backup (.bilkot.enc) downloaded. Store safely in Google Drive or local disk.');
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Failed to encrypt backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreEncryptedFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    if (restoreEncPassword.trim().length < 4) {
      showStatus('err', 'Enter the decryption password before selecting an encrypted backup file.');
      e.target.value = '';
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      const envelope = JSON.parse(text) as EncryptedBackupEnvelope;
      const decrypted = await decryptBackupPayload<Record<string, unknown>>(
        envelope,
        restoreEncPassword.trim()
      );
      const jsonFile = new File([JSON.stringify(decrypted)], 'decrypted-backup.json', {
        type: 'application/json',
      });
      const msg = await onRestoreBackupJson(jsonFile);
      setRestoreEncPassword('');
      showStatus('ok', `Decrypted & ${msg}`);
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to decrypt or restore backup.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleConfirmDeleteAll = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE ALL') return;
    setDeletingAll(true);
    setStatusMsg(null);
    try {
      const msg = await onDeleteAllData();
      setDeleteAllModalOpen(false);
      setDeleteConfirmText('');
      showStatus('ok', msg);
    } catch (err) {
      showStatus('err', err instanceof Error ? err.message : 'Unable to delete workspace data.');
    } finally {
      setDeletingAll(false);
    }
  };

  const totalBusinessRecords =
    invoices.length +
    products.length +
    customersCount +
    customerTransactionsCount +
    suppliers.length +
    transactions.length +
    backups.length;

  return (
    <div className="space-y-6">
      {/* Settings Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit">
        {(
          [
            { id: 'security', label: 'Password & Sync', icon: KeyRound },
            { id: 'printer', label: 'Thermal Printer', icon: Printer },
            { id: 'backups', label: 'Encrypted Backups', icon: DatabaseBackup },
            { id: 'audit', label: `Audit Trail (${auditLogs.length})`, icon: History },
            { id: 'team', label: 'Users & Roles', icon: Users },
            { id: 'business', label: 'Business Profile', icon: Shield },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setStatusMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-lg text-sm border ${
            statusMsg.type === 'err'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* TAB 1: PASSWORD PROTECTION & OFFLINE SYNC */}
      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Password / PIN Lock Protection
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Protect billing terminals with a SHA-256 hashed workspace password that works both online and offline.
                </p>
              </div>
              <span
                className={`text-xs font-semibold whitespace-nowrap ${
                  securitySettings?.lockEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {securitySettings?.lockEnabled ? 'Lock Active' : 'Lock Off'}
              </span>
            </div>

            <form onSubmit={handleSavePin} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {securitySettings?.lockEnabled ? 'New Password / PIN' : 'Set Password / PIN'}
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    maxLength={32}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="Minimum 4 characters"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Confirm Password / PIN
                  </label>
                  <input
                    type="password"
                    minLength={4}
                    maxLength={32}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1 max-w-xs">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Auto-Lock After Inactivity
                </label>
                <select
                  value={autoLockMinutes}
                  onChange={(e) => handleUpdateAutoLock(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="0">Manual lock only</option>
                  <option value="5">5 minutes</option>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="60">60 minutes</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {securitySettings?.lockEnabled ? 'Update Password' : 'Enable Password Lock'}
                </button>
                {securitySettings?.lockEnabled && (
                  <>
                    <button
                      type="button"
                      onClick={onLockNow}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Lock Screen Now
                    </button>
                    <button
                      type="button"
                      onClick={handleDisablePin}
                      disabled={busy}
                      className="px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                    >
                      Disable Lock
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>

          {/* Cloud Sync & Local Offline Mode */}
          <div className="lg:col-span-5 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Cloud Sync & Offline Mode
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                IndexedDB local persistence caches your stock, invoices, and suppliers for uninterrupted offline counter billing.
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Network Connectivity</span>
                <span
                  className={`font-semibold ${
                    isBrowserOnline
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {isBrowserOnline ? 'Online' : 'Offline (Browser)'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Firestore Cloud Link</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {manualOfflineMode ? 'Paused (Local Offline Mode)' : 'Active Real-Time Sync'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Pending Local Writes</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {hasPendingWrites ? 'Queued for sync' : 'All synced'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Session Persistence</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Permanent (Stay Signed In)
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Linked Synced Devices</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {linkedDevicesCount} {linkedDevicesCount === 1 ? 'device' : 'devices'}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onOpenQrSync}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                Link Another Device via QR Code
              </button>

              <button
                type="button"
                onClick={onToggleManualOffline}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                {manualOfflineMode ? (
                  <>
                    <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Reconnect Cloud Synchronization
                  </>
                ) : (
                  <>
                    <CloudOff className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    Switch to Local Offline Mode
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: THERMAL PRINTER & 3D INTRO */}
      {tab === 'printer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Thermal POS Printer Configuration
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Saved per billing terminal. Compatible with 58mm and 80mm USB, Wi-Fi, LAN, and Bluetooth ESC/POS thermal printers.
              </p>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Thermal Paper Roll Width
                </label>
                <div className="grid grid-cols-2 gap-2.5 max-w-md">
                  {(
                    [
                      { id: '58mm', title: '58mm Roll (2 inch)', sub: '32 characters / line' },
                      { id: '80mm', title: '80mm Roll (3 inch)', sub: '48 characters / line' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onUpdateThermalConfig({
                          ...thermalConfig,
                          paperWidth: opt.id as ThermalPaperWidth,
                        });
                        showStatus('ok', `Thermal paper width set to ${opt.id}.`);
                      }}
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        thermalConfig.paperWidth === opt.id
                          ? 'border-brand-600 bg-brand-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <p className="text-xs font-semibold">{opt.title}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {opt.sub}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={thermalConfig.autoPrintOnCheckout}
                    onChange={(e) =>
                      onUpdateThermalConfig({
                        ...thermalConfig,
                        autoPrintOnCheckout: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                  Auto-print thermal slip immediately on POS bill completion
                </label>

                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={thermalConfig.showCashierName}
                    onChange={(e) =>
                      onUpdateThermalConfig({
                        ...thermalConfig,
                        showCashierName: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                  Include staff / cashier name on thermal slip
                </label>

                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={thermalConfig.autoCutPaper}
                    onChange={(e) =>
                      onUpdateThermalConfig({
                        ...thermalConfig,
                        autoCutPaper: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                  Send ESC/POS partial auto-cut command after print
                </label>

                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={thermalConfig.boldPrintMode !== false}
                    onChange={(e) =>
                      onUpdateThermalConfig({
                        ...thermalConfig,
                        boldPrintMode: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                  Extra-Bold Dark Print Mode (USB &amp; Bluetooth ESC/POS + Thermal Slip)
                </label>

                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={thermalConfig.showRatingQr}
                    onChange={(e) =>
                      onUpdateThermalConfig({
                        ...thermalConfig,
                        showRatingQr: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                  Print side-by-side QR codes on bills (Left: Link QR, Right: UPI QR)
                </label>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Receipt Footer Message
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={thermalConfig.footerMessage}
                  onChange={(e) =>
                    onUpdateThermalConfig({
                      ...thermalConfig,
                      footerMessage: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Clean Non-GST Thermal Slip · Custom Business Logo &amp; Dual QR
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Thermal receipts print without GST rows, use your uploaded Business Profile logo, and show Left Link QR + Right UPI QR in one line.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('business')}
                  className="px-3 py-1.5 text-xs font-semibold text-brand-700 dark:text-blue-300 bg-brand-50 dark:bg-blue-950/50 hover:bg-brand-100 dark:hover:bg-blue-900/50 border border-brand-200 dark:border-blue-800 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Edit Logo &amp; QRs
                </button>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onThermalPreview(createSampleThermalInvoice(settings))}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Preview &amp; Print Test Receipt
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Bill Dual QR Preview &amp; Print Modes
              </h2>

              {thermalConfig.showRatingQr && (
                <DualQrPreview
                  linkUrl={
                    settings.ratingQrUrl !== undefined
                      ? sanitizeHttpQrUrl(settings.ratingQrUrl)
                      : sanitizeHttpQrUrl(thermalConfig.ratingQrUrl) || DEFAULT_RATING_QR_URL
                  }
                  linkLabel={
                    (settings.ratingQrLabel || thermalConfig.ratingQrLabel || DEFAULT_RATING_QR_LABEL).trim()
                  }
                  upiId={(settings.upiId || '').trim()}
                  upiPayeeName={(settings.upiPayeeName || settings.businessName || BILKOT_APP_NAME).trim()}
                  upiLabel={(settings.upiQrLabel || DEFAULT_UPI_QR_LABEL).trim()}
                />
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2.5 space-y-0.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Universal Thermal Print (USB / Wi-Fi / LAN)
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Prints crisp 58mm or 80mm zero-margin slips with embedded QR code via your OS printer driver.
                  </p>
                </div>
                <div className="py-2.5 space-y-0.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Direct Raw ESC/POS (Web Serial)
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Streams binary ESC/POS commands with native QR code, double-height header, and auto-cut.
                  </p>
                </div>
                <div className="py-2.5 space-y-0.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Direct Bluetooth Thermal Print (BLE ESC/POS)
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Connect directly to 58mm/80mm Bluetooth thermal printers with bold double-strike text, raster logo &amp; side-by-side Dual QRs (plus RawBT / .PRN export).
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Opening 3D Welcome Showcase
              </p>
              <button
                type="button"
                onClick={onReplayIntro}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Replay 3D Opening Animation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AUTOMATED DAILY BACKUPS */}
      {tab === 'backups' && (
        <div className="space-y-6">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Automated Daily Backups
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Status:{' '}
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {settings.autoBackupEnabled ? 'Enabled (Automatic daily snapshot)' : 'Paused'}
                </span>{' '}
                · Last daily run:{' '}
                <span className="font-mono">{settings.lastAutoBackupDate || 'Not yet run'}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {permissions.canRunBackup && (
                <button
                  type="button"
                  onClick={handleBackupNow}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  <DatabaseBackup className="w-3.5 h-3.5" />
                  {busy ? 'Backing up...' : 'Run Backup Now'}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  downloadJsonBackup({
                    exportedAt: new Date().toISOString(),
                    businessName: settings.businessName,
                    products,
                    invoices,
                    suppliers,
                    transactions,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download JSON
              </button>
              <button
                type="button"
                onClick={() =>
                  exportFullWorkbookExcel(products, invoices, suppliers, transactions)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Download Excel
              </button>
              {permissions.canRestoreBackup && (
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Restore JSON
                  <input
                    type="file"
                    accept="application/json"
                    onChange={handleRestoreFile}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* AES-256-GCM Password-Encrypted Backup & Decrypt-Restore */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  AES-256-GCM Password-Encrypted Backup (Google Drive / Local Vault)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Encrypts your entire catalog, bills, suppliers, and ledgers locally in your browser with PBKDF2 + AES-256-GCM before downloading a `.bilkot.enc` vault file.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Create Encrypted Vault File
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={encPassword}
                    onChange={(e) => setEncPassword(e.target.value)}
                    placeholder="Set vault password (min 4 chars)"
                    className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={busy || encPassword.trim().length < 4}
                    onClick={handleDownloadEncryptedBackup}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Encrypt &amp; Download
                  </button>
                </div>
              </div>

              {permissions.canRestoreBackup && (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Decrypt &amp; Restore Vault File
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      value={restoreEncPassword}
                      onChange={(e) => setRestoreEncPassword(e.target.value)}
                      placeholder="Enter vault password"
                      className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <label
                      className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                        restoreEncPassword.trim().length >= 4 && !busy
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-brand-600 dark:hover:bg-brand-600 dark:hover:text-white cursor-pointer'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Select .bilkot.enc
                      <input
                        type="file"
                        accept=".enc,application/json"
                        disabled={busy || restoreEncPassword.trim().length < 4}
                        onChange={handleRestoreEncryptedFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Cloud Backup Audit History ({backups.length})
            </h3>
            {backups.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No backup records yet. Click &quot;Run Backup Now&quot; to create your first snapshot.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">Backup Date</th>
                      <th className="py-2 px-2 font-medium">Trigger</th>
                      <th className="py-2 px-2 font-medium text-right">Records</th>
                      <th className="py-2 px-2 font-medium text-right">Stock Value</th>
                      <th className="py-2 px-2 font-medium text-right">Revenue</th>
                      <th className="py-2 px-2 font-medium">Recorded By</th>
                      {permissions.canRestoreBackup && (
                        <th className="py-2 pl-2 font-medium text-right">Delete</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                    {backups.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {b.backupDate}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatDateTime(b.createdAt)}
                          </p>
                        </td>
                        <td className="py-2.5 px-2 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {b.trigger === 'auto-daily' ? 'Auto Daily' : 'Manual'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {b.productCount} SKUs · {b.invoiceCount} bills · {b.supplierCount} sup
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(b.totalStockValue)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(b.totalRevenue)}
                        </td>
                        <td className="py-2.5 px-2 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {b.createdByName}
                        </td>
                        {permissions.canRestoreBackup && (
                          <td className="py-2.5 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteBackup(b.id)}
                              title="Delete backup record"
                              className="p-1.5 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Admin Danger Zone: Delete All Business Data */}
          {currentUser.role === 'admin' && permissions.canRestoreBackup && (
            <div className="p-5 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <h3 className="font-display text-sm font-bold">
                    Danger Zone — Delete All Workspace Data
                  </h3>
                </div>
                <p className="text-xs text-rose-800/80 dark:text-rose-300/85 max-w-2xl">
                  Permanently erase all bills ({invoices.length}), stock items ({products.length}),
                  customers ({customersCount}), Udhari entries ({customerTransactionsCount}),
                  suppliers ({suppliers.length}), supplier ledger ({transactions.length}), and
                  backup snapshots ({backups.length}). Your Business Profile, receipt logo, QR
                  links, PIN lock, and user accounts stay intact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmText('');
                  setDeleteAllModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete All Data
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB: AUDIT TRAIL */}
      {tab === 'audit' && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Transaction &amp; Activity Audit Trail
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Immutable log of invoice edits, cancellations, deletions, stock updates, conversions, payments, and backups.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportReportTableExcel({
                  sheetName: 'Bilkot Audit Trail',
                  columns: ['Timestamp', 'Action', 'Entity', 'Summary', 'Staff', 'Role'],
                  rows: filteredAuditLogs.map((l) => [
                    formatDateTime(l.createdAt),
                    l.action.toUpperCase(),
                    l.entityType,
                    l.summary,
                    l.actorName,
                    getRoleLabel(l.actorRole),
                  ]),
                  filename: 'bilkot-audit-trail',
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg self-start cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Audit Excel
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search by staff name, invoice number, item, or event..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Actions</option>
              <option value="create">Create</option>
              <option value="update">Update</option>
              <option value="delete">Delete</option>
              <option value="cancel">Cancel</option>
              <option value="convert">Convert</option>
              <option value="payment">Payment</option>
              <option value="backup">Backup</option>
              <option value="reset">Reset</option>
            </select>
          </div>

          {filteredAuditLogs.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No audit log entries match the current filter. New bills, stock changes, purchases, and deletions appear here automatically.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">When</th>
                    <th className="py-2 px-2 font-medium">Action</th>
                    <th className="py-2 px-2 font-medium">Module</th>
                    <th className="py-2 px-2 font-medium">Event Summary</th>
                    <th className="py-2 pl-2 font-medium text-right">Staff / Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {filteredAuditLogs.map((log) => {
                    const actionTone =
                      log.action === 'delete' || log.action === 'cancel' || log.action === 'reset'
                        ? 'text-rose-600 dark:text-rose-400'
                        : log.action === 'convert' || log.action === 'payment'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-brand-600 dark:text-blue-400';
                    return (
                      <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className={`py-2.5 px-2 font-bold uppercase whitespace-nowrap ${actionTone}`}>
                          {log.action}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {log.entityType}
                        </td>
                        <td className="py-2.5 px-2 text-slate-900 dark:text-slate-100">
                          {log.summary}
                        </td>
                        <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {log.actorName}
                          </span>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                            {getRoleLabel(log.actorRole)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: USERS & MULTI-USER ROLES */}
      {tab === 'team' && (
        <div className="space-y-6">
          {/* Admin Role Preview Bar */}
          {currentUser.role === 'admin' && (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Role Access Preview (Admin Tool)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Preview how the workspace adapts for Manager, Cashier, or Viewer roles without losing your Admin account.
                </p>
              </div>
              <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
                {(['admin', 'manager', 'cashier', 'viewer'] as UserRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onSetPreviewRole(r === 'admin' ? null : r)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                      (previewRole ?? currentUser.role) === r
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Active Users Table */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Workspace Team Accounts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Signed-in role: <span className="font-semibold">{getRoleLabel(effectiveRole)}</span>
                {permissions.canManageUsers
                  ? ' · Assign role levels below to control access.'
                  : ' · Only Admins can change team roles.'}
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Staff Member</th>
                    <th className="py-2 px-2 font-medium">Role</th>
                    <th className="py-2 pl-2 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {usersList.map((u) => {
                    const isSelf = u.uid === currentUser.uid;
                    return (
                      <tr key={u.uid}>
                        <td className="py-3 pr-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {u.displayName} {isSelf ? '(You)' : ''}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                        </td>
                        <td className="py-3 px-2">
                          {permissions.canManageUsers && !isSelf ? (
                            <select
                              value={u.role}
                              onChange={(e) =>
                                onUpdateUserRole(u.uid, e.target.value as UserRole, u.isActive)
                              }
                              className="px-2.5 py-1 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                            >
                              <option value="admin">Admin</option>
                              <option value="manager">Manager</option>
                              <option value="cashier">Cashier</option>
                              <option value="viewer">Viewer</option>
                            </select>
                          ) : (
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {getRoleLabel(u.role)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          {permissions.canManageUsers && !isSelf ? (
                            <button
                              type="button"
                              onClick={() => onUpdateUserRole(u.uid, u.role, !u.isActive)}
                              className={`text-xs font-semibold cursor-pointer ${
                                u.isActive
                                  ? 'text-emerald-600 dark:text-emerald-400 hover:underline'
                                  : 'text-rose-600 dark:text-rose-400 hover:underline'
                              }`}
                            >
                              {u.isActive ? 'Active (Disable)' : 'Disabled (Enable)'}
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                              Active
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Admin Invite Staff Form */}
          {permissions.canManageUsers && (
            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Pre-Register Staff Invitations
              </h3>
              <form
                onSubmit={handleInviteSubmit}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Staff Name
                  </label>
                  <input
                    type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="e.g., Ramesh Sharma"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Google Email
                  </label>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="staff@gmail.com"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Assigned Role
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="manager">Manager</option>
                    <option value="cashier">Cashier</option>
                    <option value="viewer">Viewer</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg h-[38px] cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Save Invite
                </button>
              </form>

              {teamInvites.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
                  {teamInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="py-2 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {inv.displayName}
                        </span>{' '}
                        · <span className="text-slate-500 dark:text-slate-400">{inv.email}</span> ·{' '}
                        <span className="font-semibold text-brand-600 dark:text-blue-400">
                          {getRoleLabel(inv.role)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteTeamInvite(inv.id)}
                        className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Role Access Matrix */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Role Access Level Matrix
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Module / Capability</th>
                    <th className="py-2 px-2 font-medium">Admin</th>
                    <th className="py-2 px-2 font-medium">Manager</th>
                    <th className="py-2 px-2 font-medium">Cashier</th>
                    <th className="py-2 pl-2 font-medium">Viewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-700 dark:text-slate-300">
                  <tr>
                    <td className="py-2 pr-3 font-medium">POS Billing & Receipts</td>
                    <td className="py-2 px-2">Full</td>
                    <td className="py-2 px-2">Create & Cancel</td>
                    <td className="py-2 px-2">Create & Settle</td>
                    <td className="py-2 pl-2">Read Only</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-medium">Stock Inventory</td>
                    <td className="py-2 px-2">Full CRUD</td>
                    <td className="py-2 px-2">Full CRUD</td>
                    <td className="py-2 px-2">View + Auto-Deduct</td>
                    <td className="py-2 pl-2">Read Only</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-medium">Supplier Accounting</td>
                    <td className="py-2 px-2">Full</td>
                    <td className="py-2 px-2">Add & Record Ledger</td>
                    <td className="py-2 px-2 text-slate-400">Restricted</td>
                    <td className="py-2 pl-2">Read Only</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-medium">PDF & Excel Reports</td>
                    <td className="py-2 px-2">All Reports</td>
                    <td className="py-2 px-2">All Reports</td>
                    <td className="py-2 px-2">Receipts Only</td>
                    <td className="py-2 pl-2">All Reports</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-medium">Users, Settings & Restore</td>
                    <td className="py-2 px-2">Full Control</td>
                    <td className="py-2 px-2">Run Backups</td>
                    <td className="py-2 px-2 text-slate-400">Personal PIN Only</td>
                    <td className="py-2 pl-2 text-slate-400">Personal PIN Only</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BUSINESS PROFILE, RECEIPT LOGO, QR CODES & AUTO-BACKUP SETTINGS */}
      {tab === 'business' && (
        <form onSubmit={handleSaveBusiness} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Business Profile &amp; Customer Receipt Branding
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your store name, custom receipt logo, Link QR, and UPI payment QR sync across all linked devices.
              </p>
            </div>

            {/* Business Receipt Logo Uploader (80mm x 30mm bill banner) */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-48 h-[72px] rounded-xl bg-white border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                {receiptLogoDataUrl ? (
                  <img
                    src={receiptLogoDataUrl}
                    alt="Business Receipt Logo (80mm x 30mm)"
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-slate-400">
                    <ImagePlus className="w-6 h-6" />
                    <span className="text-[10px] font-mono">80mm × 30mm</span>
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Business Logo for Customer Receipts (80mm × 30mm)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Prints at 80mm × 30mm on thermal bills and PDF invoices (the Bilkot app logo is never printed on customer receipts). PNG, JPG, or WebP.
                  </p>
                </div>
                {permissions.canManageSettings && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-brand-600 dark:hover:bg-brand-600 dark:hover:text-white rounded-lg cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      {receiptLogoDataUrl ? 'Replace Logo' : 'Upload Business Logo'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleReceiptLogoChange}
                        className="hidden"
                      />
                    </label>
                    {receiptLogoDataUrl && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleRemoveReceiptLogo}
                        className="px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        Remove Logo
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Business / Agency Name
                </label>
                <input
                  type="text"
                  disabled={!permissions.canManageSettings}
                  maxLength={FIELD_LIMITS.businessName}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Phone Number
                </label>
                <input
                  type="text"
                  disabled={!permissions.canManageSettings}
                  maxLength={FIELD_LIMITS.phone}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Invoice Number Prefix
                </label>
                <input
                  type="text"
                  disabled={!permissions.canManageSettings}
                  maxLength={FIELD_LIMITS.invoicePrefix}
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  GSTIN (Optional · A4 PDF only)
                </label>
                <input
                  type="text"
                  disabled={!permissions.canManageSettings}
                  maxLength={FIELD_LIMITS.gstin}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  placeholder="Optional for A4 PDF"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Business State (For GST CGST/SGST vs IGST)
                </label>
                <input
                  type="text"
                  disabled={!permissions.canManageSettings}
                  maxLength={FIELD_LIMITS.stateName}
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  placeholder="e.g., Uttar Pradesh, Maharashtra"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Default A4 / A5 Invoice Theme
                </label>
                <select
                  disabled={!permissions.canManageSettings}
                  value={invoiceTheme}
                  onChange={(e) => setInvoiceTheme(e.target.value as InvoiceTheme)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                >
                  <option value="classic">Classic Blue (Standard GST)</option>
                  <option value="modern">Modern Slate Accent</option>
                  <option value="minimal">Minimal Clean Ink-Saver</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Store / Distribution Address
              </label>
              <input
                type="text"
                disabled={!permissions.canManageSettings}
                maxLength={FIELD_LIMITS.address}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Online Store Tagline (Shown on Digital Catalog)
              </label>
              <input
                type="text"
                disabled={!permissions.canManageSettings}
                maxLength={FIELD_LIMITS.storeTagline}
                value={storeTagline}
                onChange={(e) => setStoreTagline(e.target.value)}
                placeholder="e.g., Quality Products, Wholesale & Retail — Same-Day Pickup"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!permissions.canManageSettings}
                  checked={autoBackupEnabled}
                  onChange={(e) => setAutoBackupEnabled(e.target.checked)}
                  className="w-4 h-4 accent-brand-600 rounded"
                />
                Enable automated daily cloud &amp; local backups
              </label>

              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>Retention (days)</span>
                <input
                  type="number"
                  min="1"
                  max="365"
                  disabled={!permissions.canManageSettings}
                  value={backupRetentionDays}
                  onChange={(e) => setBackupRetentionDays(e.target.value)}
                  className="w-20 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {permissions.canManageSettings && (
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save Business Settings'}
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Editable Dual Bill QR Codes (Left Link QR + Right UPI QR) */}
          <div className="lg:col-span-5 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Bill QR Codes (1 Line · Left &amp; Right)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Printed side-by-side in one row on thermal slips &amp; PDF bills: Left = Link QR, Right = UPI Payment QR.
              </p>
            </div>

            {/* Left QR: Editable Link QR */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Link2 className="w-3.5 h-3.5 text-brand-600 dark:text-blue-400" />
                Left Side QR · Custom Link / Google Maps
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Link URL (Editable)
                </label>
                <input
                  type="url"
                  disabled={!permissions.canManageSettings}
                  maxLength={FIELD_LIMITS.qrUrl}
                  value={ratingQrUrl}
                  onChange={(e) => setRatingQrUrl(e.target.value)}
                  placeholder={DEFAULT_RATING_QR_URL}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Caption Under Left QR
                </label>
                <input
                  type="text"
                  disabled={!permissions.canManageSettings}
                  maxLength={FIELD_LIMITS.qrLabel}
                  value={ratingQrLabel}
                  onChange={(e) => setRatingQrLabel(e.target.value)}
                  placeholder={DEFAULT_RATING_QR_LABEL}
                  className="w-full px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
            </div>

            {/* Right QR: Editable UPI Payment QR */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Right Side QR · UPI Payment ID
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  UPI ID (VPA)
                </label>
                <input
                  type="text"
                  disabled={!permissions.canManageSettings}
                  maxLength={FIELD_LIMITS.upiId}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g., thakurjiagency@upi or 98xxxxxx@ybl"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Payee Name
                  </label>
                  <input
                    type="text"
                    disabled={!permissions.canManageSettings}
                    maxLength={FIELD_LIMITS.upiPayeeName}
                    value={upiPayeeName}
                    onChange={(e) => setUpiPayeeName(e.target.value)}
                    placeholder={businessName || BILKOT_APP_NAME}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Caption Under UPI QR
                  </label>
                  <input
                    type="text"
                    disabled={!permissions.canManageSettings}
                    maxLength={FIELD_LIMITS.qrLabel}
                    value={upiQrLabel}
                    onChange={(e) => setUpiQrLabel(e.target.value)}
                    placeholder={DEFAULT_UPI_QR_LABEL}
                    className="w-full px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  />
                </div>
              </div>
            </div>

            {/* Live Side-by-Side Dual QR Preview */}
            <DualQrPreview
              linkUrl={sanitizeHttpQrUrl(ratingQrUrl)}
              linkLabel={(ratingQrLabel || DEFAULT_RATING_QR_LABEL).trim()}
              upiId={upiId.trim()}
              upiPayeeName={(upiPayeeName || businessName || BILKOT_APP_NAME).trim()}
              upiLabel={(upiQrLabel || DEFAULT_UPI_QR_LABEL).trim()}
            />
          </div>
        </form>
      )}

      {/* Guarded Delete All Data Confirmation Modal */}
      {deleteAllModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl p-6 space-y-4 my-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Delete All Workspace Data?
                  </h3>
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                    This action cannot be undone ({totalBusinessRecords} records)
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setDeleteAllModalOpen(false)}
                aria-label="Close delete all dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Records to be permanently deleted:
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                <span>Invoices / Bills: {invoices.length}</span>
                <span>Stock Products: {products.length}</span>
                <span>Customers: {customersCount}</span>
                <span>Udhari Entries: {customerTransactionsCount}</span>
                <span>Suppliers: {suppliers.length}</span>
                <span>Supplier Ledger: {transactions.length}</span>
                <span>Backup Logs: {backups.length}</span>
              </div>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 pt-1">
                Kept safe: Business Profile, Logo, QR Links, PIN Lock &amp; Staff Accounts.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                downloadJsonBackup({
                  exportedAt: new Date().toISOString(),
                  businessName: settings.businessName,
                  products,
                  invoices,
                  suppliers,
                  transactions,
                })
              }
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download JSON Backup Before Deleting
            </button>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Type <span className="font-mono font-bold text-rose-600 dark:text-rose-400">DELETE ALL</span> to confirm:
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE ALL"
                autoFocus
                className="w-full px-3 py-2 text-sm font-mono font-bold uppercase bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-rose-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setDeleteAllModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  deletingAll || deleteConfirmText.trim().toUpperCase() !== 'DELETE ALL'
                }
                onClick={handleConfirmDeleteAll}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-45 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingAll ? 'Deleting All Data...' : 'Permanently Delete All'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DualQrPreview({
  linkUrl,
  linkLabel,
  upiId,
  upiPayeeName,
  upiLabel,
}: {
  linkUrl: string;
  linkLabel: string;
  upiId: string;
  upiPayeeName: string;
  upiLabel: string;
}) {
  const upiUri = upiId ? buildUpiPaymentUri(upiId, upiPayeeName) : '';
  const [linkDataUrl, setLinkDataUrl] = useState<string | null>(() =>
    linkUrl ? getCachedQrDataUrl(linkUrl, 200) : null
  );
  const [upiDataUrl, setUpiDataUrl] = useState<string | null>(() =>
    upiUri ? getCachedQrDataUrl(upiUri, 200) : null
  );

  useEffect(() => {
    if (!linkUrl) {
      setLinkDataUrl(null);
      return;
    }
    let cancelled = false;
    void generateQrDataUrl(linkUrl, 200)
      .then((res) => {
        if (!cancelled) setLinkDataUrl(res);
      })
      .catch(() => {
        if (!cancelled) setLinkDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [linkUrl]);

  useEffect(() => {
    if (!upiUri) {
      setUpiDataUrl(null);
      return;
    }
    let cancelled = false;
    void generateQrDataUrl(upiUri, 200)
      .then((res) => {
        if (!cancelled) setUpiDataUrl(res);
      })
      .catch(() => {
        if (!cancelled) setUpiDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [upiUri]);

  return (
    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center">
        Bill Bottom QR Layout Preview (1 Line)
      </p>
      <div className="grid grid-cols-2 gap-3 items-start">
        <div className="flex flex-col items-center text-center p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {linkDataUrl ? (
            <img src={linkDataUrl} alt={linkLabel} className="w-24 h-24 block bg-white p-1" />
          ) : (
            <div className="w-24 h-24 flex items-center justify-center text-[11px] text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded">
              No Link URL
            </div>
          )}
          <p className="mt-1.5 text-[11px] font-extrabold tracking-wider uppercase text-slate-900 dark:text-white truncate max-w-full">
            {linkLabel || DEFAULT_RATING_QR_LABEL}
          </p>
          <span className="text-[10px] text-slate-400">Left Side</span>
        </div>

        <div className="flex flex-col items-center text-center p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {upiDataUrl ? (
            <img src={upiDataUrl} alt={upiLabel} className="w-24 h-24 block bg-white p-1" />
          ) : (
            <div className="w-24 h-24 flex items-center justify-center text-[11px] text-slate-400 text-center px-2 border border-dashed border-slate-300 dark:border-slate-700 rounded">
              Enter UPI ID
            </div>
          )}
          <p className="mt-1.5 text-[11px] font-extrabold tracking-wider uppercase text-slate-900 dark:text-white truncate max-w-full">
            {upiLabel || DEFAULT_UPI_QR_LABEL}
          </p>
          <span className="text-[10px] text-slate-400">Right Side</span>
        </div>
      </div>
    </div>
  );
}


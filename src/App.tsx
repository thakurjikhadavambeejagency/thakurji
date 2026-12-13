import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BarChart3,
  BookUser,
  Boxes,
  ClipboardList,
  Cloud,
  CloudOff,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  QrCode,
  Receipt,
  Settings,
  ShoppingCart,
  Store,
  Sun,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  refreshAuthSessionSilently,
  setFirestoreOfflineMode,
  signInWithGooglePermanent,
} from './firebase';
import {
  BILKOT_APP_NAME,
  BILKOT_LOGO_URL,
  BOOTSTRAPPED_ADMIN_EMAIL,
  FIELD_LIMITS,
  getRolePermissions,
  WORKSPACE_ID,
  type AuditActionType,
  type AuditLog,
  type BackupRecord,
  type Customer,
  type CustomerPaymentMode,
  type CustomerTransaction,
  type CustomerTxType,
  type DevicePairing,
  type ExpenseCategory,
  type ExpenseRecord,
  type FinanceAccount,
  type Invoice,
  type InvoiceDocType,
  type InvoiceItem,
  type InvoiceStatus,
  type InvoiceTheme,
  type LinkedDevice,
  type NavSection,
  type OnlineOrder,
  type OnlineOrderFulfillment,
  type OnlineOrderStatus,
  type OrderDocType,
  type OrderDocument,
  type PaymentMode,
  type Product,
  type PurchaseBill,
  type PurchaseDocType,
  type Supplier,
  type SupplierPaymentMode,
  type SupplierTransaction,
  type SupplierTxType,
  type TaxSupplyType,
  type TeamInvite,
  type UserProfile,
  type UserRole,
  type UserSecuritySettings,
  type WorkspaceSettings,
} from './types';
import {
  clampNumber,
  clampString,
  generateSafeId,
  getRoleLabel,
  getTodayIsoDate,
  toDate,
} from './utils/format';
import { STARTER_PRODUCTS, STARTER_SUPPLIERS } from './utils/starterData';
import { createBillAndSyncLedgers, type CreateInvoicePayload } from './services/billingService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppLockOverlay, SignInScreen } from './components/AuthAndLock';
import { DashboardView } from './components/DashboardView';
import { BillingView } from './components/BillingView';
import { OrdersView } from './components/OrdersView';
import { PurchasesView } from './components/PurchasesView';
import { CustomersView } from './components/CustomersView';
import { StockView } from './components/StockView';
import { SuppliersView } from './components/SuppliersView';
import { FinanceView } from './components/FinanceView';
import { GstComplianceView } from './components/GstComplianceView';
import { OnlineStoreView } from './components/OnlineStoreView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { OpeningIntro3D } from './components/OpeningIntro3D';
import { ThermalReceiptModal } from './components/ThermalReceiptModal';
import { LinkDeviceQrModal } from './components/QrDeviceSyncModal';
import {
  clearLastAccountHint,
  clearPendingQrPair,
  extractPairingFromWindowUrl,
  generateSecurePairingCode,
  getReadableDeviceName,
  getStableDeviceId,
  loadPendingQrPair,
  saveLastAccountHint,
  savePendingQrPair,
  type PendingQrPair,
} from './utils/deviceSync';
import {
  cacheReceiptLogoLocally,
  DEFAULT_RATING_QR_LABEL,
  DEFAULT_RATING_QR_URL,
  DEFAULT_UPI_QR_LABEL,
} from './utils/qrCode';
import {
  loadThermalConfig,
  saveThermalConfig,
  type ThermalPrinterConfig,
} from './utils/thermalPrint';

const DEFAULT_SETTINGS: WorkspaceSettings = {
  workspaceId: WORKSPACE_ID,
  businessName: BILKOT_APP_NAME,
  gstin: '',
  phone: '',
  address: '',
  stateName: '',
  invoicePrefix: 'BLK',
  invoiceTheme: 'classic',
  autoBackupEnabled: true,
  backupRetentionDays: 30,
  lastAutoBackupDate: '',
  receiptLogoDataUrl: '',
  ratingQrUrl: DEFAULT_RATING_QR_URL,
  ratingQrLabel: DEFAULT_RATING_QR_LABEL,
  upiId: '',
  upiPayeeName: '',
  upiQrLabel: DEFAULT_UPI_QR_LABEL,
  storeEnabled: true,
  storeTagline: '',
  updatedBy: 'system',
};

const THEME_STORAGE_KEY = 'amul_billing_theme_v1';
const LOCAL_PIN_CACHE_PREFIX = 'amul_billing_pin_';
const LOCAL_BACKUP_PREFIX = 'amul_billing_daily_backup_';

function sortByCreatedDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const da = toDate(a.createdAt as never)?.getTime() ?? Date.now();
    const db = toDate(b.createdAt as never)?.getTime() ?? Date.now();
    return db - da;
  });
}

function BilkotAppShell() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [showIntro, setShowIntro] = useState(true);
  const [thermalConfig, setThermalConfig] = useState<ThermalPrinterConfig>(() =>
    loadThermalConfig()
  );
  const [thermalPreviewInvoice, setThermalPreviewInvoice] = useState<Invoice | null>(null);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [pendingQrPair, setPendingQrPairState] = useState<PendingQrPair | null>(
    () => extractPairingFromWindowUrl() || loadPendingQrPair()
  );
  const [qrSyncModalOpen, setQrSyncModalOpen] = useState(false);
  const [activePairingId, setActivePairingId] = useState<string | null>(null);
  const [activePairing, setActivePairing] = useState<DevicePairing | null>(null);
  const [linkedDevices, setLinkedDevices] = useState<LinkedDevice[]>([]);
  const currentDeviceId = useMemo(() => getStableDeviceId(), []);
  const pairedMetaRef = useRef<{ pairedViaQr: boolean; syncOwnerEmail: string }>({
    pairedViaQr: false,
    syncOwnerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
  });

  const handleSetPendingQrPair = useCallback((pair: PendingQrPair | null) => {
    setPendingQrPairState(pair);
    if (pair) {
      savePendingQrPair(pair);
    } else {
      clearPendingQrPair();
    }
  }, []);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [securitySettings, setSecuritySettings] = useState<UserSecuritySettings | null>(null);
  const [isLocked, setIsLocked] = useState(false);

  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);
  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [orders, setOrders] = useState<OrderDocument[]>([]);
  const [purchaseBills, setPurchaseBills] = useState<PurchaseBill[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerTransactions, setCustomerTransactions] = useState<CustomerTransaction[]>([]);
  const [preselectedCustomer, setPreselectedCustomer] = useState<Customer | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [transactions, setTransactions] = useState<SupplierTransaction[]>([]);
  const [financeAccounts, setFinanceAccounts] = useState<FinanceAccount[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [teamInvites, setTeamInvites] = useState<TeamInvite[]>([]);

  const [dataLoading, setDataLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isBrowserOnline, setIsBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [manualOfflineMode, setManualOfflineMode] = useState(false);
  const [hasPendingWrites, setHasPendingWrites] = useState(false);

  const autoBackupTriggeredRef = useRef<string | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const handleUpdateThermalConfig = useCallback((next: ThermalPrinterConfig) => {
    setThermalConfig(next);
    saveThermalConfig(next);
  }, []);

  // Browser online/offline status
  useEffect(() => {
    const onOnline = () => setIsBrowserOnline(true);
    const onOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Auth readiness gate (persistent IndexedDB/localStorage session — never auto-logs out)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (user) {
        saveLastAccountHint({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email || 'Staff Member',
        });
      } else {
        setUserProfile(null);
        setPreviewRole(null);
        setSecuritySettings(null);
        setIsLocked(false);
        setProducts([]);
        setInvoices([]);
        setOrders([]);
        setPurchaseBills([]);
        setCustomers([]);
        setCustomerTransactions([]);
        setPreselectedCustomer(null);
        setSuppliers([]);
        setTransactions([]);
        setFinanceAccounts([]);
        setExpenses([]);
        setOnlineOrders([]);
        setAuditLogs([]);
        setBackups([]);
        setUsersList([]);
        setTeamInvites([]);
        setLinkedDevices([]);
        setActivePairing(null);
        setActivePairingId(null);
        setQrSyncModalOpen(false);
        setDataLoading(false);
      }
    });
    return unsub;
  }, []);

  // Silent token keep-alive whenever user returns to app or reconnects
  useEffect(() => {
    if (!fbUser) return;
    const handleKeepAlive = () => {
      if (document.visibilityState === 'visible') {
        void refreshAuthSessionSilently();
      }
    };
    const handleOnlineRefresh = () => {
      void refreshAuthSessionSilently();
    };
    document.addEventListener('visibilitychange', handleKeepAlive);
    window.addEventListener('focus', handleOnlineRefresh);
    window.addEventListener('online', handleOnlineRefresh);
    const interval = window.setInterval(() => {
      void refreshAuthSessionSilently();
    }, 45 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', handleKeepAlive);
      window.removeEventListener('focus', handleOnlineRefresh);
      window.removeEventListener('online', handleOnlineRefresh);
      window.clearInterval(interval);
    };
  }, [fbUser]);

  // Bootstrap / sync user profile, atomic QR pairing claim & private security lock config
  const uid = fbUser?.uid ?? null;
  const userEmail = fbUser?.email ?? '';
  const userDisplayName = fbUser?.displayName || userEmail.split('@')[0] || 'Staff Member';

  useEffect(() => {
    if (!authReady || !uid) return;
    let active = true;
    const profileRef = doc(db, 'users', uid);

    // Load cached offline PIN immediately so lock screen works offline too
    try {
      const cachedPin = localStorage.getItem(`${LOCAL_PIN_CACHE_PREFIX}${uid}`);
      if (cachedPin) {
        const parsed = JSON.parse(cachedPin) as UserSecuritySettings;
        if (parsed && parsed.lockEnabled && parsed.pinHash) {
          setSecuritySettings(parsed);
        }
      }
    } catch {
      // ignore cache errors
    }

    async function ensureProfile() {
      try {
        // 1. If the user arrived via a scanned Bilkot QR pairing code, atomically claim it
        if (pendingQrPair) {
          const pairRef = doc(db, 'device_pairings', pendingQrPair.code);
          try {
            const pairSnap = await getDoc(pairRef);
            if (!active) return;
            if (pairSnap.exists()) {
              const pairData = pairSnap.data() as Omit<DevicePairing, 'id'>;
              if (pairData.status === 'pending' && pairData.expiresAtMs >= Date.now()) {
                const existingSnap = await getDoc(profileRef);
                if (!active) return;

                const isBootAdmin =
                  userEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
                const batch = writeBatch(db);
                batch.update(pairRef, {
                  status: 'claimed',
                  claimedByUid: uid,
                  claimedByEmail: clampString(userEmail, FIELD_LIMITS.email),
                  claimedDeviceName: clampString(getReadableDeviceName(), 100),
                  updatedAt: serverTimestamp(),
                });

                if (!existingSnap.exists()) {
                  batch.set(profileRef, {
                    uid,
                    email: clampString(userEmail, FIELD_LIMITS.email),
                    displayName: clampString(userDisplayName, FIELD_LIMITS.displayName),
                    role: isBootAdmin ? 'admin' : pairData.assignedRole,
                    isActive: true,
                    pairedWithCode: pendingQrPair.code,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                } else {
                  const existingData = existingSnap.data() as UserProfile;
                  if (!isBootAdmin && existingData.role !== 'admin') {
                    batch.update(profileRef, {
                      role: pairData.assignedRole,
                      pairedWithCode: pendingQrPair.code,
                      isActive: true,
                      updatedAt: serverTimestamp(),
                    });
                  }
                }

                await batch.commit();
                pairedMetaRef.current = {
                  pairedViaQr: true,
                  syncOwnerEmail: pairData.ownerEmail || BOOTSTRAPPED_ADMIN_EMAIL,
                };
                handleSetPendingQrPair(null);
                return;
              }
            }
          } catch {
            // Invalid, revoked, or expired QR code — fall back to standard profile bootstrap
          }
          handleSetPendingQrPair(null);
        }

        // 2. Standard profile creation if first login
        const snap = await getDoc(profileRef);
        if (!active) return;
        if (!snap.exists()) {
          const isBootAdmin = userEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
          await setDoc(profileRef, {
            uid,
            email: clampString(userEmail, FIELD_LIMITS.email),
            displayName: clampString(userDisplayName, FIELD_LIMITS.displayName),
            role: isBootAdmin ? 'admin' : 'viewer',
            isActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        if (active && navigator.onLine) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
        }
      }
    }

    ensureProfile();

    const unsubProfile = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const securityRef = doc(db, 'users', uid, 'private', 'security');
    const unsubSecurity = onSnapshot(
      securityRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserSecuritySettings;
          setSecuritySettings(data);
          try {
            localStorage.setItem(`${LOCAL_PIN_CACHE_PREFIX}${uid}`, JSON.stringify(data));
          } catch {
            // ignore
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/security`)
    );

    return () => {
      active = false;
      unsubProfile();
      unsubSecurity();
    };
  }, [authReady, uid, userEmail, userDisplayName, pendingQrPair, handleSetPendingQrPair]);

  const actualRole: UserRole = userProfile?.role ?? 'viewer';
  const effectiveRole: UserRole =
    actualRole === 'admin' && previewRole ? previewRole : actualRole;
  const permissions = useMemo(() => getRolePermissions(effectiveRole), [effectiveRole]);
  const actualPermissions = useMemo(() => getRolePermissions(actualRole), [actualRole]);

  // Auto-lock inactivity monitor
  useEffect(() => {
    if (!securitySettings?.lockEnabled || !securitySettings.autoLockMinutes) return;
    const resetActivity = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', resetActivity, { passive: true });
    window.addEventListener('keydown', resetActivity, { passive: true });
    const interval = window.setInterval(() => {
      const elapsedMs = Date.now() - lastActivityRef.current;
      if (elapsedMs >= securitySettings.autoLockMinutes * 60000) {
        setIsLocked(true);
      }
    }, 15000);
    return () => {
      window.removeEventListener('pointerdown', resetActivity);
      window.removeEventListener('keydown', resetActivity);
      window.clearInterval(interval);
    };
  }, [securitySettings?.lockEnabled, securitySettings?.autoLockMinutes]);

  // Real-time Firestore subscriptions (role-gated, bounded with limit, offline-cached)
  useEffect(() => {
    if (!authReady || !uid || !userProfile || !userProfile.isActive) return;

    setDataLoading(true);
    const unsubs: (() => void)[] = [];

    // 1. Workspace Settings
    const settingsRef = doc(db, 'settings', 'workspace');
    unsubs.push(
      onSnapshot(
        settingsRef,
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.exists()) {
            const loaded = snap.data() as WorkspaceSettings;
            if (typeof loaded.receiptLogoDataUrl === 'string') {
              cacheReceiptLogoLocally(loaded.receiptLogoDataUrl);
            }
            setSettings({
              ...loaded,
              businessName:
                !loaded.businessName || loaded.businessName.trim() === 'Amul Billing App'
                  ? BILKOT_APP_NAME
                  : loaded.businessName,
              invoicePrefix:
                !loaded.invoicePrefix || loaded.invoicePrefix.trim() === 'AML'
                  ? 'BLK'
                  : loaded.invoicePrefix,
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/workspace')
      )
    );

    // 2. Products
    const productsQuery = query(
      collection(db, 'products'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(250)
    );
    unsubs.push(
      onSnapshot(
        productsQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
          list.sort((a, b) => a.name.localeCompare(b.name));
          setProducts(list);
          setHasPendingWrites(snap.metadata.hasPendingWrites);
          setDataLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'products')
      )
    );

    // 3. Invoices
    const invoicesQuery = query(
      collection(db, 'invoices'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(250)
    );
    unsubs.push(
      onSnapshot(
        invoicesQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }));
          setInvoices(sortByCreatedDesc(list));
          if (snap.metadata.hasPendingWrites) setHasPendingWrites(true);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'invoices')
      )
    );

    // 3b. Customers (Udhari Ledger) & Customer Transactions
    const customersQuery = query(
      collection(db, 'customers'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(250)
    );
    unsubs.push(
      onSnapshot(
        customersQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Customer, 'id'>),
          }));
          list.sort((a, b) => {
            if (b.balanceDue !== a.balanceDue) return b.balanceDue - a.balanceDue;
            return a.name.localeCompare(b.name);
          });
          setCustomers(list);
          if (snap.metadata.hasPendingWrites) setHasPendingWrites(true);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
      )
    );

    const customerTxQuery = query(
      collection(db, 'customer_transactions'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(250)
    );
    unsubs.push(
      onSnapshot(
        customerTxQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CustomerTransaction, 'id'>),
          }));
          setCustomerTransactions(sortByCreatedDesc(list));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customer_transactions')
      )
    );

    // 3c. Quotations, Sale Orders & Purchase Orders
    const ordersQuery = query(
      collection(db, 'orders'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(250)
    );
    unsubs.push(
      onSnapshot(
        ordersQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderDocument, 'id'>),
          }));
          setOrders(sortByCreatedDesc(list));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
      )
    );

    // 3d. Online Store Orders
    const onlineOrdersQuery = query(
      collection(db, 'online_orders'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(250)
    );
    unsubs.push(
      onSnapshot(
        onlineOrdersQuery,
        { includeMetadataChanges: true },
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OnlineOrder, 'id'>),
          }));
          setOnlineOrders(sortByCreatedDesc(list));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'online_orders')
      )
    );

    // 4. Suppliers, Purchase Bills, Finance, Audit Logs & Backups (Admin, Manager, Viewer only — blocked for Cashier)
    if (actualPermissions.canViewSuppliers) {
      const suppliersQuery = query(
        collection(db, 'suppliers'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(150)
      );
      unsubs.push(
        onSnapshot(
          suppliersQuery,
          { includeMetadataChanges: true },
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Supplier, 'id'>),
            }));
            list.sort((a, b) => a.name.localeCompare(b.name));
            setSuppliers(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'suppliers')
        )
      );

      const txQuery = query(
        collection(db, 'supplier_transactions'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(250)
      );
      unsubs.push(
        onSnapshot(
          txQuery,
          { includeMetadataChanges: true },
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SupplierTransaction, 'id'>),
            }));
            setTransactions(sortByCreatedDesc(list));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'supplier_transactions')
        )
      );

      const purchaseBillsQuery = query(
        collection(db, 'purchase_bills'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(250)
      );
      unsubs.push(
        onSnapshot(
          purchaseBillsQuery,
          { includeMetadataChanges: true },
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PurchaseBill, 'id'>),
            }));
            setPurchaseBills(sortByCreatedDesc(list));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'purchase_bills')
        )
      );

      const financeAccountsQuery = query(
        collection(db, 'finance_accounts'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      );
      unsubs.push(
        onSnapshot(
          financeAccountsQuery,
          { includeMetadataChanges: true },
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<FinanceAccount, 'id'>),
            }));
            list.sort((a, b) => a.name.localeCompare(b.name));
            setFinanceAccounts(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'finance_accounts')
        )
      );

      const expensesQuery = query(
        collection(db, 'expenses'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(250)
      );
      unsubs.push(
        onSnapshot(
          expensesQuery,
          { includeMetadataChanges: true },
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ExpenseRecord, 'id'>),
            }));
            setExpenses(sortByCreatedDesc(list));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
        )
      );

      const auditLogsQuery = query(
        collection(db, 'audit_logs'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(250)
      );
      unsubs.push(
        onSnapshot(
          auditLogsQuery,
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AuditLog, 'id'>),
            }));
            setAuditLogs(sortByCreatedDesc(list));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
        )
      );

      const backupsQuery = query(
        collection(db, 'backups'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(60)
      );
      unsubs.push(
        onSnapshot(
          backupsQuery,
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<BackupRecord, 'id'>),
            }));
            setBackups(sortByCreatedDesc(list));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'backups')
        )
      );
    }

    // 5. Team Users & Invites (Admin gets full list; others see only themselves)
    const usersQuery =
      actualRole === 'admin'
        ? query(collection(db, 'users'), limit(100))
        : query(collection(db, 'users'), where('uid', '==', uid), limit(1));
    unsubs.push(
      onSnapshot(
        usersQuery,
        (snap) => {
          setUsersList(snap.docs.map((d) => d.data() as UserProfile));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );

    if (actualRole === 'admin') {
      const invitesQuery = query(
        collection(db, 'team_invites'),
        where('workspaceId', '==', WORKSPACE_ID),
        limit(100)
      );
      unsubs.push(
        onSnapshot(
          invitesQuery,
          (snap) => {
            setTeamInvites(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamInvite, 'id'>) }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'team_invites')
        )
      );
    }

    // 6. Linked Multi-Device Sync Registry
    const devicesQuery =
      actualRole === 'admin'
        ? query(
            collection(db, 'linked_devices'),
            where('workspaceId', '==', WORKSPACE_ID),
            limit(50)
          )
        : query(collection(db, 'linked_devices'), where('userUid', '==', uid), limit(25));
    unsubs.push(
      onSnapshot(
        devicesQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LinkedDevice, 'id'>) }))
            .filter((d) => d.status === 'active');
          list.sort((a, b) => {
            const ta = toDate(a.lastActiveAt)?.getTime() ?? 0;
            const tb = toDate(b.lastActiveAt)?.getTime() ?? 0;
            return tb - ta;
          });
          setLinkedDevices(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'linked_devices')
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, userProfile?.isActive, actualRole, actualPermissions.canViewSuppliers]);

  // Register & heartbeat current device in linked_devices registry
  useEffect(() => {
    if (!authReady || !uid || !userProfile?.isActive || !userEmail) return;
    let active = true;
    const deviceRef = doc(db, 'linked_devices', currentDeviceId);
    const profileRole = userProfile.role;
    const hasPairedCode = Boolean(userProfile.pairedWithCode);

    async function syncDeviceRecord() {
      try {
        const snap = await getDoc(deviceRef);
        if (!active) return;
        const deviceName = clampString(getReadableDeviceName(), 100);
        if (!snap.exists()) {
          await setDoc(deviceRef, {
            workspaceId: WORKSPACE_ID,
            deviceId: currentDeviceId,
            deviceName,
            userUid: uid,
            userEmail: clampString(userEmail, FIELD_LIMITS.email),
            syncOwnerEmail: clampString(
              pairedMetaRef.current.syncOwnerEmail || BOOTSTRAPPED_ADMIN_EMAIL,
              FIELD_LIMITS.email
            ),
            role: profileRole,
            pairedViaQr: pairedMetaRef.current.pairedViaQr || hasPairedCode,
            status: 'active',
            lastActiveAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const existing = snap.data() as Omit<LinkedDevice, 'id'>;
          if (existing.userUid === uid && existing.status === 'active') {
            await updateDoc(deviceRef, {
              deviceName,
              role: profileRole,
              pairedViaQr:
                existing.pairedViaQr ||
                pairedMetaRef.current.pairedViaQr ||
                hasPairedCode,
              lastActiveAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // Non-fatal while offline; retries automatically on next session/heartbeat
      }
    }

    void syncDeviceRecord();
    return () => {
      active = false;
    };
  }, [authReady, uid, userEmail, userProfile?.isActive, userProfile?.role, userProfile?.pairedWithCode, currentDeviceId]);

  // Live watcher for the currently displayed QR pairing code
  useEffect(() => {
    if (!authReady || !uid || !activePairingId) {
      setActivePairing(null);
      return;
    }
    const pairRef = doc(db, 'device_pairings', activePairingId);
    const unsub = onSnapshot(
      pairRef,
      (snap) => {
        if (snap.exists()) {
          setActivePairing({
            id: snap.id,
            ...(snap.data() as Omit<DevicePairing, 'id'>),
          });
        } else {
          setActivePairing(null);
        }
      },
      () => {
        setActivePairing(null);
      }
    );
    return unsub;
  }, [authReady, uid, activePairingId]);

  // Automated Daily Backup Check (runs once per calendar day for Admin/Manager when enabled)
  const runBackupSnapshot = useCallback(
    async (trigger: 'auto-daily' | 'manual') => {
      if (!uid || !userProfile || !actualPermissions.canRunBackup) return;
      const today = getTodayIsoDate();
      const backupId =
        trigger === 'auto-daily'
          ? `backup_auto_${today.replace(/-/g, '')}`
          : generateSafeId('backup');

      const activeInvoices = invoices.filter((i) => i.status !== 'cancelled');
      const totalRevenue = clampNumber(
        activeInvoices.reduce((sum, i) => sum + i.grandTotal, 0)
      );
      const totalStockValue = clampNumber(
        products.reduce((sum, p) => sum + p.costPrice * p.stockQty, 0)
      );
      const totalPayables = clampNumber(
        suppliers.reduce((sum, s) => sum + s.balancePayable, 0),
        -1000000000
      );

      // Save full local offline backup archive
      try {
        localStorage.setItem(
          `${LOCAL_BACKUP_PREFIX}${today}`,
          JSON.stringify({
            backupDate: today,
            trigger,
            exportedAt: new Date().toISOString(),
            products,
            invoices,
            suppliers,
            transactions,
          })
        );
      } catch {
        // localStorage quota exceeded is non-fatal
      }

      try {
        const batch = writeBatch(db);
        const backupRef = doc(db, 'backups', backupId);
        batch.set(backupRef, {
          workspaceId: WORKSPACE_ID,
          backupDate: today,
          trigger,
          productCount: products.length,
          invoiceCount: invoices.length,
          supplierCount: suppliers.length,
          totalRevenue,
          totalStockValue,
          totalPayables,
          createdBy: uid,
          createdByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
          createdAt: serverTimestamp(),
        });

        const settingsRef = doc(db, 'settings', 'workspace');
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists()) {
          batch.update(settingsRef, {
            lastAutoBackupDate: today,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(settingsRef, {
            ...DEFAULT_SETTINGS,
            lastAutoBackupDate: today,
            updatedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `backups/${backupId}`);
      }
    },
    [uid, userProfile, actualPermissions.canRunBackup, invoices, products, suppliers, transactions]
  );

  useEffect(() => {
    if (dataLoading || !uid || !userProfile || !actualPermissions.canRunBackup) return;
    if (!settings.autoBackupEnabled) return;
    const today = getTodayIsoDate();
    if (settings.lastAutoBackupDate === today) return;
    if (autoBackupTriggeredRef.current === today) return;
    const alreadyExists = backups.some((b) => b.backupDate === today && b.trigger === 'auto-daily');
    if (alreadyExists) {
      autoBackupTriggeredRef.current = today;
      return;
    }
    autoBackupTriggeredRef.current = today;
    runBackupSnapshot('auto-daily').catch(() => {
      // handled in runBackupSnapshot
    });
  }, [
    dataLoading,
    uid,
    userProfile,
    actualPermissions.canRunBackup,
    settings.autoBackupEnabled,
    settings.lastAutoBackupDate,
    backups,
    runBackupSnapshot,
  ]);

  // Handlers
  const handleSignIn = async (loginHint?: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGooglePermanent(loginHint);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    clearLastAccountHint();
    await signOut(auth);
  };

  const handleGenerateDevicePairing = async (assignedRole: UserRole) => {
    if (!uid || !userProfile || actualRole !== 'admin') return;
    const code = generateSecurePairingCode();
    const expiresAtMs = Date.now() + 10 * 60 * 1000; // 10 minutes single-use window
    try {
      await setDoc(doc(db, 'device_pairings', code), {
        workspaceId: WORKSPACE_ID,
        code,
        ownerUid: uid,
        ownerEmail: clampString(userEmail, FIELD_LIMITS.email),
        ownerName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
        assignedRole,
        status: 'pending',
        expiresAtMs,
        claimedByUid: '',
        claimedByEmail: '',
        claimedDeviceName: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActivePairingId(code);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `device_pairings/${code}`);
    }
  };

  const handleRevokeDevicePairing = async (pairingId: string) => {
    try {
      await updateDoc(doc(db, 'device_pairings', pairingId), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
      if (activePairingId === pairingId) {
        setActivePairingId(null);
        setActivePairing(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `device_pairings/${pairingId}`);
    }
  };

  const handleRemoveLinkedDevice = async (deviceId: string) => {
    try {
      await deleteDoc(doc(db, 'linked_devices', deviceId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `linked_devices/${deviceId}`);
    }
  };

  const handleToggleManualOffline = async () => {
    const next = !manualOfflineMode;
    await setFirestoreOfflineMode(next);
    setManualOfflineMode(next);
  };

  const handleLoadStarterCatalog = async () => {
    if (!uid || !permissions.canEditStock) return;
    setSeeding(true);
    try {
      const batch = writeBatch(db);
      for (const sup of STARTER_SUPPLIERS) {
        const { id: supId, ...supData } = sup;
        batch.set(doc(db, 'suppliers', supId), {
          ...supData,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const prod of STARTER_PRODUCTS) {
        const { id: prodId, ...prodData } = prod;
        batch.set(doc(db, 'products', prodId), {
          ...prodData,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products/starter-catalog');
    } finally {
      setSeeding(false);
    }
  };

  const logAuditEvent = useCallback(
    async (action: AuditActionType, entityType: string, entityId: string, summary: string) => {
      if (!uid || !userProfile) return;
      try {
        const logId = generateSafeId('aud');
        await setDoc(doc(db, 'audit_logs', logId), {
          workspaceId: WORKSPACE_ID,
          action,
          entityType: clampString(entityType, 40) || 'system',
          entityId: clampString(entityId, FIELD_LIMITS.id),
          summary: clampString(summary, FIELD_LIMITS.notes) || `${action} ${entityType}`,
          actorUid: uid,
          actorName: clampString(userProfile.displayName, FIELD_LIMITS.displayName) || 'Staff',
          actorRole: userProfile.role,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Audit logging is best-effort so it never blocks primary billing/stock ops
      }
    },
    [uid, userProfile]
  );

  const handleSaveProduct = async (
    payload: {
      sku: string;
      barcode: string;
      hsnCode: string;
      name: string;
      category: string;
      unit: string;
      secondaryUnit: string;
      conversionRate: number;
      secondarySellingPrice: number;
      mrp: number;
      costPrice: number;
      sellingPrice: number;
      gstRate: number;
      stockQty: number;
      minStockLevel: number;
      supplierId: string;
      supplierName: string;
      batchNo: string;
      expiryDate: string;
      serialNumbers: string;
    },
    editingId?: string
  ) => {
    if (!uid) return;
    const id = editingId || generateSafeId('prod');
    const ref = doc(db, 'products', id);
    try {
      if (editingId) {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        void logAuditEvent('update', 'product', id, `Updated product ${payload.name} (Stock: ${payload.stockQty})`);
      } else {
        await setDoc(ref, {
          workspaceId: WORKSPACE_ID,
          ...payload,
          isActive: true,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void logAuditEvent('create', 'product', id, `Added product ${payload.name} (SKU: ${payload.sku})`);
      }
    } catch (err) {
      handleFirestoreError(err, editingId ? OperationType.UPDATE : OperationType.CREATE, `products/${id}`);
    }
  };

  const handleAdjustStock = async (product: Product, newQty: number) => {
    try {
      const clamped = clampNumber(newQty, 0);
      await updateDoc(doc(db, 'products', product.id), {
        stockQty: clamped,
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent(
        'update',
        'product',
        product.id,
        `Adjusted stock for ${product.name}: ${product.stockQty} -> ${clamped} ${product.unit}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleQuickRestock = async (product: Product, addQty: number) => {
    await handleAdjustStock(product, product.stockQty + addQty);
  };

  const handleDeleteProduct = async (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    try {
      await deleteDoc(doc(db, 'products', productId));
      void logAuditEvent('delete', 'product', productId, `Deleted product ${prod?.name || productId}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
    }
  };

  const handleCreateInvoice = async (payload: CreateInvoicePayload): Promise<Invoice> => {
    if (!uid || !userProfile) throw new Error('Not signed in');
    return createBillAndSyncLedgers(payload, {
      uid,
      userProfile,
      settings,
      existingInvoiceCount: invoices.length,
      products,
      customers,
      onAuditLog: (invoiceId, invoiceNumber, customerName, grandTotal) => {
        void logAuditEvent(
          'create',
          'invoice',
          invoiceId,
          `Created ${invoiceNumber} for ${customerName} (Rs ${grandTotal.toFixed(2)})`
        );
      },
    });
  };

  const handleMarkInvoicePaid = async (invoice: Invoice, mode: PaymentMode) => {
    if (!uid || !userProfile) return;
    const due = clampNumber(Math.max(0, invoice.grandTotal - invoice.amountPaid), 0);
    const linkedCustomer = invoice.customerId
      ? customers.find((c) => c.id === invoice.customerId) || null
      : null;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'invoices', invoice.id), {
        status: 'paid',
        amountPaid: invoice.grandTotal,
        paymentMode: mode,
        updatedAt: serverTimestamp(),
      });
      if (linkedCustomer && due > 0.01) {
        const ctxId = generateSafeId('ctx');
        batch.update(doc(db, 'customers', linkedCustomer.id), {
          balanceDue: clampNumber(linkedCustomer.balanceDue - due, -1000000000),
          totalPaid: clampNumber(linkedCustomer.totalPaid + due, 0),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'customer_transactions', ctxId), {
          workspaceId: WORKSPACE_ID,
          customerId: linkedCustomer.id,
          customerName: clampString(linkedCustomer.name, FIELD_LIMITS.customerName),
          type: 'payment',
          amount: due,
          paymentMode: mode === 'Card' ? 'Bank Transfer' : mode,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          notes: clampString(`Settled bill ${invoice.invoiceNumber}`, FIELD_LIMITS.notes),
          recordedBy: uid,
          recordedByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoice.id}`);
    }
  };

  const handleSaveCustomer = async (
    payload: {
      name: string;
      phone: string;
      address: string;
      openingBalance: number;
      notes: string;
    },
    editingId?: string
  ) => {
    if (!uid || !userProfile) return;
    const id = editingId || generateSafeId('cust');
    const ref = doc(db, 'customers', id);
    try {
      if (editingId) {
        await updateDoc(ref, {
          name: payload.name,
          phone: payload.phone,
          address: payload.address,
          notes: payload.notes,
          updatedAt: serverTimestamp(),
        });
      } else {
        const batch = writeBatch(db);
        batch.set(ref, {
          workspaceId: WORKSPACE_ID,
          name: payload.name,
          phone: payload.phone,
          address: payload.address,
          balanceDue: payload.openingBalance,
          totalBilled: payload.openingBalance,
          totalPaid: 0,
          notes: payload.notes,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (payload.openingBalance > 0) {
          const ctxId = generateSafeId('ctx');
          batch.set(doc(db, 'customer_transactions', ctxId), {
            workspaceId: WORKSPACE_ID,
            customerId: id,
            customerName: payload.name,
            type: 'udhari',
            amount: payload.openingBalance,
            paymentMode: 'Credit',
            invoiceId: '',
            invoiceNumber: '',
            notes: 'Opening Udhari balance',
            recordedBy: uid,
            recordedByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(
        err,
        editingId ? OperationType.UPDATE : OperationType.CREATE,
        `customers/${id}`
      );
    }
  };

  const handleQuickCreateCustomer = async (payload: {
    name: string;
    phone: string;
    address: string;
    openingBalance: number;
    notes: string;
  }): Promise<Customer | null> => {
    if (!uid || !userProfile) throw new Error('Not signed in');
    const cleanName = clampString(payload.name, FIELD_LIMITS.customerName);
    if (!cleanName) throw new Error('Customer name is required.');
    const cleanPhone = clampString(payload.phone || '', FIELD_LIMITS.phone);
    const cleanAddress = clampString(payload.address || '', FIELD_LIMITS.address);
    const cleanNotes = clampString(payload.notes || '', FIELD_LIMITS.notes);
    const openingBalance = clampNumber(payload.openingBalance || 0, 0);
    const recorderName =
      clampString(userProfile.displayName || 'Staff', FIELD_LIMITS.displayName) || 'Staff';

    const id = generateSafeId('cust');
    const ref = doc(db, 'customers', id);
    try {
      const batch = writeBatch(db);
      batch.set(ref, {
        workspaceId: WORKSPACE_ID,
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        balanceDue: openingBalance,
        totalBilled: openingBalance,
        totalPaid: 0,
        notes: cleanNotes,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (openingBalance > 0) {
        const ctxId = generateSafeId('ctx');
        batch.set(doc(db, 'customer_transactions', ctxId), {
          workspaceId: WORKSPACE_ID,
          customerId: id,
          customerName: cleanName,
          type: 'udhari',
          amount: openingBalance,
          paymentMode: 'Credit',
          invoiceId: '',
          invoiceNumber: '',
          notes: 'Opening Udhari balance',
          recordedBy: uid,
          recordedByName: recorderName,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      void logAuditEvent('create', 'customer', id, `Added customer ${cleanName} during billing`);
      return {
        id,
        workspaceId: WORKSPACE_ID,
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        balanceDue: openingBalance,
        totalBilled: openingBalance,
        totalPaid: 0,
        notes: cleanNotes,
        createdBy: uid,
        createdAt: null,
        updatedAt: null,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `customers/${id}`);
      return null;
    }
  };

  const handleRecordCustomerTx = async (payload: {
    customer: Customer;
    type: CustomerTxType;
    amount: number;
    paymentMode: CustomerPaymentMode;
    notes: string;
  }) => {
    if (!uid || !userProfile) return;
    const txId = generateSafeId('ctx');
    const { customer, type, amount, paymentMode, notes } = payload;

    const nextBilled =
      type === 'udhari' ? clampNumber(customer.totalBilled + amount) : customer.totalBilled;
    const nextPaid =
      type === 'payment' || type === 'credit_note'
        ? clampNumber(customer.totalPaid + amount)
        : customer.totalPaid;
    const nextBalance =
      type === 'udhari'
        ? clampNumber(customer.balanceDue + amount, -1000000000)
        : clampNumber(customer.balanceDue - amount, -1000000000);

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'customer_transactions', txId), {
        workspaceId: WORKSPACE_ID,
        customerId: customer.id,
        customerName: clampString(customer.name, FIELD_LIMITS.customerName),
        type,
        amount,
        paymentMode,
        invoiceId: '',
        invoiceNumber: '',
        notes,
        recordedBy: uid,
        recordedByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'customers', customer.id), {
        balanceDue: nextBalance,
        totalBilled: nextBilled,
        totalPaid: nextPaid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      void logAuditEvent(
        'payment',
        'customer',
        customer.id,
        `Recorded ${type} of Rs ${amount.toFixed(2)} for ${customer.name}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `customer_transactions/${txId}`);
    }
  };

  const handleDeleteCustomer = async (customerId: string) => {
    const cust = customers.find((c) => c.id === customerId);
    try {
      await deleteDoc(doc(db, 'customers', customerId));
      void logAuditEvent('delete', 'customer', customerId, `Deleted customer ${cust?.name || customerId}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `customers/${customerId}`);
    }
  };

  const handleCancelInvoice = async (invoice: Invoice) => {
    try {
      await updateDoc(doc(db, 'invoices', invoice.id), {
        status: 'cancelled',
        notes: clampString(
          invoice.notes ? `${invoice.notes} (Cancelled)` : 'Cancelled by manager/admin',
          FIELD_LIMITS.notes
        ),
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent('cancel', 'invoice', invoice.id, `Cancelled invoice ${invoice.invoiceNumber}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoice.id}`);
    }
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    const inv = invoices.find((i) => i.id === invoiceId);
    try {
      await deleteDoc(doc(db, 'invoices', invoiceId));
      void logAuditEvent('delete', 'invoice', invoiceId, `Deleted invoice ${inv?.invoiceNumber || invoiceId}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `invoices/${invoiceId}`);
    }
  };

  const handleSaveSupplier = async (
    payload: {
      name: string;
      contactPerson: string;
      phone: string;
      email: string;
      gstin: string;
      address: string;
      openingBalance: number;
    },
    editingId?: string
  ) => {
    if (!uid) return;
    const id = editingId || generateSafeId('sup');
    const ref = doc(db, 'suppliers', id);
    try {
      if (editingId) {
        await updateDoc(ref, {
          name: payload.name,
          contactPerson: payload.contactPerson,
          phone: payload.phone,
          email: payload.email,
          gstin: payload.gstin,
          address: payload.address,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          workspaceId: WORKSPACE_ID,
          name: payload.name,
          contactPerson: payload.contactPerson,
          phone: payload.phone,
          email: payload.email,
          gstin: payload.gstin,
          address: payload.address,
          balancePayable: payload.openingBalance,
          totalPurchased: payload.openingBalance,
          totalPaid: 0,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, editingId ? OperationType.UPDATE : OperationType.CREATE, `suppliers/${id}`);
    }
  };

  const handleRecordSupplierTx = async (payload: {
    supplier: Supplier;
    type: SupplierTxType;
    amount: number;
    paymentMode: SupplierPaymentMode;
    referenceNo: string;
    notes: string;
  }) => {
    if (!uid || !userProfile) return;
    const txId = generateSafeId('stx');
    const { supplier, type, amount, paymentMode, referenceNo, notes } = payload;

    const nextPurchased =
      type === 'purchase'
        ? clampNumber(supplier.totalPurchased + amount)
        : supplier.totalPurchased;
    const nextPaid =
      type === 'payment' || type === 'debit_note' || type === 'purchase_return'
        ? clampNumber(supplier.totalPaid + amount)
        : supplier.totalPaid;
    const nextBalance =
      type === 'purchase'
        ? clampNumber(supplier.balancePayable + amount, -1000000000)
        : clampNumber(supplier.balancePayable - amount, -1000000000);

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'supplier_transactions', txId), {
        workspaceId: WORKSPACE_ID,
        supplierId: supplier.id,
        supplierName: clampString(supplier.name, FIELD_LIMITS.supplierName),
        type,
        amount,
        paymentMode,
        referenceNo,
        notes,
        recordedBy: uid,
        recordedByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'suppliers', supplier.id), {
        balancePayable: nextBalance,
        totalPurchased: nextPurchased,
        totalPaid: nextPaid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      void logAuditEvent(
        'payment',
        'supplier',
        supplier.id,
        `Recorded ${type} of Rs ${amount.toFixed(2)} for supplier ${supplier.name}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `supplier_transactions/${txId}`);
    }
  };

  const handleDeleteSupplier = async (supplierId: string) => {
    const sup = suppliers.find((s) => s.id === supplierId);
    try {
      await deleteDoc(doc(db, 'suppliers', supplierId));
      void logAuditEvent('delete', 'supplier', supplierId, `Deleted supplier ${sup?.name || supplierId}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `suppliers/${supplierId}`);
    }
  };

  // ---- Quotations, Sale Orders & Purchase Orders (Zero Stock/Ledger Impact until Converted) ----
  const handleCreateOrder = async (payload: {
    docType: OrderDocType;
    taxSupplyType: TaxSupplyType;
    partyId: string;
    partyName: string;
    partyPhone: string;
    partyGstin: string;
    validUntil: string;
    items: InvoiceItem[];
    subtotal: number;
    taxTotal: number;
    discount: number;
    grandTotal: number;
    notes: string;
  }): Promise<OrderDocument | null> => {
    if (!uid || !userProfile) return null;
    const id = generateSafeId('ord');
    const prefixMap: Record<OrderDocType, string> = {
      estimate: 'EST',
      sale_order: 'SO',
      purchase_order: 'PO',
    };
    const orderNumber = `${prefixMap[payload.docType]}-${getTodayIsoDate().replace(/-/g, '').slice(2)}-${orders.length + 101}`;
    const docData = {
      workspaceId: WORKSPACE_ID,
      orderNumber,
      docType: payload.docType,
      taxSupplyType: payload.taxSupplyType,
      partyId: clampString(payload.partyId, FIELD_LIMITS.id),
      partyName: clampString(payload.partyName, FIELD_LIMITS.customerName),
      partyPhone: clampString(payload.partyPhone, FIELD_LIMITS.phone),
      partyGstin: clampString(payload.partyGstin, FIELD_LIMITS.gstin),
      validUntil: clampString(payload.validUntil, 20),
      status: 'open' as const,
      items: payload.items,
      subtotal: clampNumber(payload.subtotal, 0),
      taxTotal: clampNumber(payload.taxTotal, 0),
      discount: clampNumber(payload.discount, 0),
      grandTotal: clampNumber(payload.grandTotal, 0),
      notes: clampString(payload.notes, FIELD_LIMITS.notes),
      createdBy: uid,
      createdByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'orders', id), docData);
      void logAuditEvent('create', 'order', id, `Created ${orderNumber} for ${payload.partyName}`);
      return { id, ...docData, createdAt: null, updatedAt: null };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `orders/${id}`);
      return null;
    }
  };

  const handleConvertOrderToInvoice = async (order: OrderDocument) => {
    if (!uid || !userProfile || order.status !== 'open') return;
    const inv = await handleCreateInvoice({
      docType: order.taxTotal > 0 ? 'gst_invoice' : 'non_gst_invoice',
      taxSupplyType: order.taxSupplyType,
      invoiceTheme: settings.invoiceTheme || 'classic',
      customerId: order.partyId || undefined,
      customerName: order.partyName,
      customerPhone: order.partyPhone,
      customerGstin: order.partyGstin,
      paymentMode: 'Cash',
      status: 'paid',
      items: order.items,
      subtotal: order.subtotal,
      taxTotal: order.taxTotal,
      discount: order.discount,
      grandTotal: order.grandTotal,
      amountPaid: order.grandTotal,
      notes: clampString(`Converted from ${order.orderNumber}`, FIELD_LIMITS.notes),
    });
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'converted',
        convertedRefId: inv.id,
        convertedRefNumber: inv.invoiceNumber,
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent(
        'convert',
        'order',
        order.id,
        `Converted ${order.orderNumber} into Sale Invoice ${inv.invoiceNumber}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleCreatePurchaseBill = async (payload: {
    docType: PurchaseDocType;
    taxSupplyType: TaxSupplyType;
    supplierId: string;
    supplierName: string;
    supplierGstin: string;
    supplierInvoiceNo: string;
    paymentMode: SupplierPaymentMode;
    items: InvoiceItem[];
    subtotal: number;
    cgstTotal: number;
    sgstTotal: number;
    igstTotal: number;
    taxTotal: number;
    discount: number;
    grandTotal: number;
    amountPaid: number;
    notes: string;
  }): Promise<PurchaseBill | null> => {
    if (!uid || !userProfile) return null;
    const supplier = suppliers.find((s) => s.id === payload.supplierId);
    if (!supplier) return null;

    const id = generateSafeId('pbill');
    const isReturn = payload.docType === 'purchase_return';
    const billNumber = `${isReturn ? 'PR' : 'PB'}-${getTodayIsoDate().replace(/-/g, '').slice(2)}-${purchaseBills.length + 101}`;
    const due = clampNumber(Math.max(0, payload.grandTotal - payload.amountPaid), 0);
    const status = isReturn ? 'returned' : due <= 0.01 ? 'paid' : 'pending';

    const docData = {
      workspaceId: WORKSPACE_ID,
      billNumber,
      docType: payload.docType,
      taxSupplyType: payload.taxSupplyType,
      supplierId: supplier.id,
      supplierName: clampString(supplier.name, FIELD_LIMITS.supplierName),
      supplierGstin: clampString(payload.supplierGstin || supplier.gstin || '', FIELD_LIMITS.gstin),
      supplierInvoiceNo: clampString(payload.supplierInvoiceNo, FIELD_LIMITS.referenceNo),
      paymentMode: payload.paymentMode,
      status: status as 'paid' | 'pending' | 'returned',
      items: payload.items,
      subtotal: clampNumber(payload.subtotal, 0),
      cgstTotal: clampNumber(payload.cgstTotal, 0),
      sgstTotal: clampNumber(payload.sgstTotal, 0),
      igstTotal: clampNumber(payload.igstTotal, 0),
      taxTotal: clampNumber(payload.taxTotal, 0),
      discount: clampNumber(payload.discount, 0),
      grandTotal: clampNumber(payload.grandTotal, 0),
      amountPaid: clampNumber(payload.amountPaid, 0),
      notes: clampString(payload.notes, FIELD_LIMITS.notes),
      recordedBy: uid,
      recordedByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'purchase_bills', id), docData);

      // Update inventory stock (+ for Purchase Bill, - for Purchase Return)
      const stockDeltaMap = new Map<string, number>();
      for (const item of payload.items) {
        const qtyDelta = clampNumber(item.stockDeductionQty ?? item.qty, 0);
        stockDeltaMap.set(item.productId, (stockDeltaMap.get(item.productId) || 0) + qtyDelta);
      }
      for (const [productId, delta] of stockDeltaMap.entries()) {
        const live = products.find((p) => p.id === productId);
        if (live) {
          const nextStock = isReturn
            ? Math.max(0, clampNumber(live.stockQty - delta, 0))
            : clampNumber(live.stockQty + delta, 0);
          batch.update(doc(db, 'products', live.id), {
            stockQty: nextStock,
            updatedAt: serverTimestamp(),
          });
        }
      }

      // Sync Supplier balance & ledger
      const nextPurchased = isReturn
        ? supplier.totalPurchased
        : clampNumber(supplier.totalPurchased + payload.grandTotal, 0);
      const nextPaid = isReturn
        ? clampNumber(supplier.totalPaid + payload.grandTotal, 0)
        : clampNumber(supplier.totalPaid + payload.amountPaid, 0);
      const nextBalance = isReturn
        ? clampNumber(supplier.balancePayable - payload.grandTotal, -1000000000)
        : clampNumber(supplier.balancePayable + due, -1000000000);

      batch.update(doc(db, 'suppliers', supplier.id), {
        balancePayable: nextBalance,
        totalPurchased: nextPurchased,
        totalPaid: nextPaid,
        updatedAt: serverTimestamp(),
      });

      const stxId = generateSafeId('stx');
      batch.set(doc(db, 'supplier_transactions', stxId), {
        workspaceId: WORKSPACE_ID,
        supplierId: supplier.id,
        supplierName: clampString(supplier.name, FIELD_LIMITS.supplierName),
        type: isReturn ? 'purchase_return' : 'purchase',
        amount: clampNumber(payload.grandTotal, 0.01),
        paymentMode: payload.paymentMode,
        referenceNo: clampString(payload.supplierInvoiceNo || billNumber, FIELD_LIMITS.referenceNo),
        notes: clampString(
          isReturn
            ? `Purchase Return ${billNumber}`
            : `Purchase Bill ${billNumber} (Paid Rs ${payload.amountPaid.toFixed(2)})`,
          FIELD_LIMITS.notes
        ),
        recordedBy: uid,
        recordedByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      void logAuditEvent(
        'create',
        'purchase_bill',
        id,
        `Recorded ${billNumber} (${supplier.name}, Rs ${payload.grandTotal.toFixed(2)})`
      );
      return { id, ...docData, createdAt: null, updatedAt: null };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `purchase_bills/${id}`);
      return null;
    }
  };

  const handleConvertOrderToPurchase = async (order: OrderDocument) => {
    if (!uid || !userProfile || order.status !== 'open') return;
    const supplier =
      suppliers.find((s) => s.id === order.partyId) ||
      suppliers.find((s) => s.name.toLowerCase() === order.partyName.toLowerCase()) ||
      suppliers[0];
    if (!supplier) return;

    const isInter = order.taxSupplyType === 'interstate';
    const bill = await handleCreatePurchaseBill({
      docType: 'purchase_bill',
      taxSupplyType: order.taxSupplyType,
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierGstin: supplier.gstin || order.partyGstin || '',
      supplierInvoiceNo: order.orderNumber,
      paymentMode: 'Credit',
      items: order.items,
      subtotal: order.subtotal,
      cgstTotal: isInter ? 0 : order.taxTotal / 2,
      sgstTotal: isInter ? 0 : order.taxTotal / 2,
      igstTotal: isInter ? order.taxTotal : 0,
      taxTotal: order.taxTotal,
      discount: order.discount,
      grandTotal: order.grandTotal,
      amountPaid: 0,
      notes: clampString(`Converted from PO ${order.orderNumber}`, FIELD_LIMITS.notes),
    });
    if (!bill) return;

    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'converted',
        convertedRefId: bill.id,
        convertedRefNumber: bill.billNumber,
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent(
        'convert',
        'order',
        order.id,
        `Converted ${order.orderNumber} into Purchase Bill ${bill.billNumber}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleCancelOrder = async (order: OrderDocument) => {
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'cancelled',
        notes: clampString(order.notes ? `${order.notes} (Cancelled)` : 'Cancelled', FIELD_LIMITS.notes),
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent('cancel', 'order', order.id, `Cancelled ${order.orderNumber}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleDeleteOrder = async (order: OrderDocument) => {
    try {
      await deleteDoc(doc(db, 'orders', order.id));
      void logAuditEvent('delete', 'order', order.id, `Deleted ${order.orderNumber}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `orders/${order.id}`);
    }
  };

  const handleDeletePurchaseBill = async (bill: PurchaseBill) => {
    try {
      await deleteDoc(doc(db, 'purchase_bills', bill.id));
      void logAuditEvent('delete', 'purchase_bill', bill.id, `Deleted purchase bill ${bill.billNumber}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `purchase_bills/${bill.id}`);
    }
  };

  // ---- Cash, Bank, UPI, Cheques, Loans & Business Expenses ----
  const handleSaveFinanceAccount = async (
    payload: Omit<FinanceAccount, 'id' | 'workspaceId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    if (!uid) return;
    const id = existingId || generateSafeId('acc');
    const ref = doc(db, 'finance_accounts', id);
    const fields: Record<string, unknown> = {
      name: clampString(payload.name, FIELD_LIMITS.accountName),
      type: payload.type,
      bankName: clampString(payload.bankName || '', FIELD_LIMITS.accountName),
      accountNumber: clampString(payload.accountNumber || '', 40),
      balance: clampNumber(payload.balance, -1000000000),
      notes: clampString(payload.notes || '', FIELD_LIMITS.notes),
      updatedAt: serverTimestamp(),
    };
    if (payload.chequeStatus) fields.chequeStatus = payload.chequeStatus;
    if (payload.chequeNumber !== undefined) {
      fields.chequeNumber = clampString(payload.chequeNumber, 40);
    }
    if (payload.dueDate !== undefined) {
      fields.dueDate = clampString(payload.dueDate, 20);
    }

    try {
      if (existingId) {
        await updateDoc(ref, fields);
        void logAuditEvent('update', 'finance_account', id, `Updated account ${payload.name}`);
      } else {
        await setDoc(ref, {
          workspaceId: WORKSPACE_ID,
          ...fields,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
        void logAuditEvent('create', 'finance_account', id, `Created account ${payload.name} (${payload.type})`);
      }
    } catch (err) {
      handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `finance_accounts/${id}`);
    }
  };

  const handleDeleteFinanceAccount = async (account: FinanceAccount) => {
    try {
      await deleteDoc(doc(db, 'finance_accounts', account.id));
      void logAuditEvent('delete', 'finance_account', account.id, `Deleted account ${account.name}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `finance_accounts/${account.id}`);
    }
  };

  const handleCreateExpense = async (payload: {
    category: ExpenseCategory;
    title: string;
    amount: number;
    paymentMode: SupplierPaymentMode;
    accountId: string;
    accountName: string;
    expenseDate: string;
    referenceNo: string;
    notes: string;
  }) => {
    if (!uid || !userProfile) return;
    const id = generateSafeId('exp');
    const linkedAcc = payload.accountId
      ? financeAccounts.find((a) => a.id === payload.accountId) || null
      : null;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'expenses', id), {
        workspaceId: WORKSPACE_ID,
        category: clampString(payload.category, 60),
        title: clampString(payload.title, FIELD_LIMITS.productName),
        amount: clampNumber(payload.amount, 0.01),
        paymentMode: payload.paymentMode,
        accountId: linkedAcc ? linkedAcc.id : '',
        accountName: clampString(linkedAcc ? linkedAcc.name : payload.accountName, FIELD_LIMITS.accountName),
        expenseDate: clampString(payload.expenseDate || getTodayIsoDate(), 20),
        referenceNo: clampString(payload.referenceNo, FIELD_LIMITS.referenceNo),
        notes: clampString(payload.notes, FIELD_LIMITS.notes),
        recordedBy: uid,
        recordedByName: clampString(userProfile.displayName, FIELD_LIMITS.displayName),
        createdAt: serverTimestamp(),
      });
      if (linkedAcc) {
        batch.update(doc(db, 'finance_accounts', linkedAcc.id), {
          balance: clampNumber(linkedAcc.balance - payload.amount, -1000000000),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      void logAuditEvent(
        'create',
        'expense',
        id,
        `Logged expense ${payload.title} (${payload.category}, Rs ${payload.amount.toFixed(2)})`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
    }
  };

  const handleDeleteExpense = async (expense: ExpenseRecord) => {
    try {
      await deleteDoc(doc(db, 'expenses', expense.id));
      void logAuditEvent('delete', 'expense', expense.id, `Deleted expense ${expense.title}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `expenses/${expense.id}`);
    }
  };

  // ---- GST E-Way Bill & E-Invoice IRN Compliance Metadata ----
  const handleSaveInvoiceCompliance = async (
    invoiceId: string,
    compliance: { ewayBillNo: string; vehicleNo: string; transporterName: string; irn: string }
  ) => {
    try {
      await updateDoc(doc(db, 'invoices', invoiceId), {
        ewayBillNo: clampString(compliance.ewayBillNo, 40),
        vehicleNo: clampString(compliance.vehicleNo, 30),
        transporterName: clampString(compliance.transporterName, 100),
        irn: clampString(compliance.irn, 80),
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent('update', 'invoice', invoiceId, `Updated E-Way / IRN compliance details`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoiceId}`);
    }
  };

  // ---- Online Store Digital Catalog Orders ----
  const handleCreateOnlineOrder = async (payload: {
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    fulfillment: OnlineOrderFulfillment;
    items: InvoiceItem[];
    subtotal: number;
    taxTotal: number;
    grandTotal: number;
    notes: string;
  }): Promise<OnlineOrder | null> => {
    if (!uid) return null;
    const id = generateSafeId('web');
    const orderNumber = `WEB-${getTodayIsoDate().replace(/-/g, '').slice(2)}-${onlineOrders.length + 101}`;
    const docData = {
      workspaceId: WORKSPACE_ID,
      orderNumber,
      customerName: clampString(payload.customerName, FIELD_LIMITS.customerName),
      customerPhone: clampString(payload.customerPhone, FIELD_LIMITS.phone),
      deliveryAddress: clampString(payload.deliveryAddress, FIELD_LIMITS.address),
      fulfillment: payload.fulfillment,
      status: 'pending' as const,
      items: payload.items,
      subtotal: clampNumber(payload.subtotal, 0),
      taxTotal: clampNumber(payload.taxTotal, 0),
      grandTotal: clampNumber(payload.grandTotal, 0),
      notes: clampString(payload.notes, FIELD_LIMITS.notes),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'online_orders', id), docData);
      void logAuditEvent('create', 'online_order', id, `Captured online store order ${orderNumber}`);
      return { id, ...docData, createdAt: null, updatedAt: null };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `online_orders/${id}`);
      return null;
    }
  };

  const handleUpdateOnlineOrderStatus = async (order: OnlineOrder, status: OnlineOrderStatus) => {
    try {
      await updateDoc(doc(db, 'online_orders', order.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent('update', 'online_order', order.id, `Updated ${order.orderNumber} status -> ${status}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `online_orders/${order.id}`);
    }
  };

  const handleConvertOnlineOrderToInvoice = async (order: OnlineOrder) => {
    if (!uid || !userProfile || order.status === 'converted') return;
    const inv = await handleCreateInvoice({
      docType: order.taxTotal > 0 ? 'gst_invoice' : 'non_gst_invoice',
      taxSupplyType: 'intrastate',
      invoiceTheme: settings.invoiceTheme || 'classic',
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      paymentMode: 'UPI',
      status: 'paid',
      items: order.items,
      subtotal: order.subtotal,
      taxTotal: order.taxTotal,
      discount: 0,
      grandTotal: order.grandTotal,
      amountPaid: order.grandTotal,
      notes: clampString(`Online Store Order ${order.orderNumber} (${order.fulfillment})`, FIELD_LIMITS.notes),
    });
    try {
      await updateDoc(doc(db, 'online_orders', order.id), {
        status: 'converted',
        convertedInvoiceId: inv.id,
        convertedInvoiceNumber: inv.invoiceNumber,
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent(
        'convert',
        'online_order',
        order.id,
        `Converted Online Order ${order.orderNumber} -> Invoice ${inv.invoiceNumber}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `online_orders/${order.id}`);
    }
  };

  const handleSaveWorkspaceSettings = async (next: Partial<WorkspaceSettings>) => {
    if (!uid) return;
    const ref = doc(db, 'settings', 'workspace');
    try {
      const snap = await getDoc(ref);
      const merged = {
        ...DEFAULT_SETTINGS,
        ...settings,
        ...next,
        workspaceId: WORKSPACE_ID,
        updatedBy: uid,
      };
      const writableFields = {
        businessName: merged.businessName,
        gstin: merged.gstin,
        phone: merged.phone,
        address: merged.address,
        stateName: merged.stateName || '',
        invoicePrefix: merged.invoicePrefix,
        invoiceTheme: merged.invoiceTheme || 'classic',
        autoBackupEnabled: merged.autoBackupEnabled,
        backupRetentionDays: merged.backupRetentionDays,
        lastAutoBackupDate: merged.lastAutoBackupDate,
        receiptLogoDataUrl: merged.receiptLogoDataUrl || '',
        ratingQrUrl: merged.ratingQrUrl ?? '',
        ratingQrLabel: merged.ratingQrLabel ?? DEFAULT_RATING_QR_LABEL,
        upiId: merged.upiId || '',
        upiPayeeName: merged.upiPayeeName || '',
        upiQrLabel: merged.upiQrLabel ?? DEFAULT_UPI_QR_LABEL,
        storeEnabled: merged.storeEnabled !== false,
        storeTagline: merged.storeTagline || '',
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      };
      cacheReceiptLogoLocally(writableFields.receiptLogoDataUrl);
      if (snap.exists()) {
        await updateDoc(ref, writableFields);
      } else {
        await setDoc(ref, {
          workspaceId: WORKSPACE_ID,
          ...writableFields,
          createdAt: serverTimestamp(),
        });
      }
      setSettings((prev) => ({
        ...prev,
        ...merged,
        receiptLogoDataUrl: writableFields.receiptLogoDataUrl,
      }));
      void logAuditEvent('update', 'settings', 'workspace', 'Updated business profile & workspace settings');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/workspace');
    }
  };

  const handleSaveSecuritySettings = async (next: {
    lockEnabled: boolean;
    pinHash: string;
    autoLockMinutes: number;
  }) => {
    if (!uid) return;
    const ref = doc(db, 'users', uid, 'private', 'security');
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          ...next,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          uid,
          ...next,
          updatedAt: serverTimestamp(),
        });
      }
      localStorage.setItem(
        `${LOCAL_PIN_CACHE_PREFIX}${uid}`,
        JSON.stringify({ uid, ...next })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/security`);
    }
  };

  const handleUpdateUserRole = async (targetUid: string, role: UserRole, isActive: boolean) => {
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        role,
        isActive,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
    }
  };

  const handleCreateTeamInvite = async (
    email: string,
    displayName: string,
    role: UserRole
  ) => {
    if (!uid) return;
    const id = generateSafeId('invt');
    try {
      await setDoc(doc(db, 'team_invites', id), {
        workspaceId: WORKSPACE_ID,
        email,
        displayName,
        role,
        invitedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `team_invites/${id}`);
    }
  };

  const handleDeleteTeamInvite = async (inviteId: string) => {
    try {
      await deleteDoc(doc(db, 'team_invites', inviteId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `team_invites/${inviteId}`);
    }
  };

  const handleDeleteBackup = async (backupId: string) => {
    try {
      await deleteDoc(doc(db, 'backups', backupId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `backups/${backupId}`);
    }
  };

  const handleRestoreBackupJson = async (file: File): Promise<string> => {
    if (!uid) throw new Error('Not authenticated');
    const text = await file.text();
    const parsed = JSON.parse(text) as {
      products?: Partial<Product>[];
      suppliers?: Partial<Supplier>[];
    };
    const restoreSuppliers = Array.isArray(parsed.suppliers) ? parsed.suppliers.slice(0, 50) : [];
    const restoreProducts = Array.isArray(parsed.products) ? parsed.products.slice(0, 100) : [];
    if (restoreSuppliers.length === 0 && restoreProducts.length === 0) {
      throw new Error('Backup file does not contain valid products or suppliers arrays.');
    }

    const existingSupIds = new Set(suppliers.map((x) => x.id));
    const existingProdIds = new Set(products.map((x) => x.id));

    const batch = writeBatch(db);
    let count = 0;
    for (const s of restoreSuppliers) {
      const id = s.id && /^[a-zA-Z0-9_-]{1,128}$/.test(s.id) ? s.id : generateSafeId('sup');
      const baseFields = {
        name: clampString(String(s.name || 'Restored Supplier'), FIELD_LIMITS.supplierName),
        contactPerson: clampString(String(s.contactPerson || ''), FIELD_LIMITS.contactPerson),
        phone: clampString(String(s.phone || ''), FIELD_LIMITS.phone),
        email: clampString(String(s.email || ''), FIELD_LIMITS.email),
        gstin: clampString(String(s.gstin || ''), FIELD_LIMITS.gstin),
        address: clampString(String(s.address || ''), FIELD_LIMITS.address),
      };
      if (existingSupIds.has(id)) {
        batch.update(doc(db, 'suppliers', id), {
          ...baseFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'suppliers', id), {
          workspaceId: WORKSPACE_ID,
          ...baseFields,
          balancePayable: clampNumber(Number(s.balancePayable) || 0, -1000000000),
          totalPurchased: clampNumber(Number(s.totalPurchased) || 0),
          totalPaid: clampNumber(Number(s.totalPaid) || 0),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      count += 1;
    }

    for (const p of restoreProducts) {
      const id = p.id && /^[a-zA-Z0-9_-]{1,128}$/.test(p.id) ? p.id : generateSafeId('prod');
      const prodFields = {
        sku: clampString(String(p.sku || id), FIELD_LIMITS.sku),
        barcode: clampString(String(p.barcode || ''), FIELD_LIMITS.barcode),
        name: clampString(String(p.name || 'Restored Product'), FIELD_LIMITS.productName),
        category: clampString(String(p.category || 'General Merchandise'), FIELD_LIMITS.category),
        unit: clampString(String(p.unit || 'Piece'), FIELD_LIMITS.unit),
        secondaryUnit: clampString(String(p.secondaryUnit || ''), FIELD_LIMITS.unit),
        conversionRate: clampNumber(Number(p.conversionRate) || 0, 0),
        secondarySellingPrice: clampNumber(Number(p.secondarySellingPrice) || 0, 0),
        costPrice: clampNumber(Number(p.costPrice) || 0),
        sellingPrice: clampNumber(Number(p.sellingPrice) || 0),
        gstRate: clampNumber(Number(p.gstRate) || 0, 0, 28),
        stockQty: clampNumber(Number(p.stockQty) || 0),
        minStockLevel: clampNumber(Number(p.minStockLevel) || 10),
        supplierId: clampString(String(p.supplierId || ''), FIELD_LIMITS.id),
        supplierName: clampString(String(p.supplierName || ''), FIELD_LIMITS.supplierName),
        batchNo: clampString(String(p.batchNo || ''), FIELD_LIMITS.batchNo),
        expiryDate: clampString(String(p.expiryDate || ''), FIELD_LIMITS.expiryDate),
        isActive: p.isActive !== false,
      };
      if (existingProdIds.has(id)) {
        batch.update(doc(db, 'products', id), {
          ...prodFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'products', id), {
          workspaceId: WORKSPACE_ID,
          ...prodFields,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      count += 1;
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'backups/restore');
    }
    return `Restored ${restoreProducts.length} products and ${restoreSuppliers.length} suppliers (${count} records).`;
  };

  const handleDeleteAllWorkspaceData = async (): Promise<string> => {
    if (!uid || actualRole !== 'admin') {
      throw new Error('Only administrators can delete all workspace data.');
    }

    const targetCollections = [
      'customer_transactions',
      'supplier_transactions',
      'invoices',
      'orders',
      'purchase_bills',
      'expenses',
      'finance_accounts',
      'online_orders',
      'products',
      'customers',
      'suppliers',
      'backups',
      'audit_logs',
    ] as const;

    let totalDeleted = 0;

    try {
      for (const colName of targetCollections) {
        while (true) {
          const snap = await getDocs(
            query(
              collection(db, colName),
              where('workspaceId', '==', WORKSPACE_ID),
              limit(400)
            )
          );
          if (snap.empty) break;
          const batch = writeBatch(db);
          snap.docs.forEach((docSnap) => {
            batch.delete(docSnap.ref);
          });
          await batch.commit();
          totalDeleted += snap.size;
          if (snap.size < 400) break;
        }
      }

      // Reset lastAutoBackupDate so future automatic backups run cleanly
      const settingsRef = doc(db, 'settings', 'workspace');
      const settingsSnap = await getDoc(settingsRef);
      if (settingsSnap.exists()) {
        await updateDoc(settingsRef, {
          lastAutoBackupDate: '',
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }

      // Clear local daily backup snapshots stored on this device
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && k.startsWith(LOCAL_BACKUP_PREFIX)) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      } catch {
        // Non-fatal
      }

      autoBackupTriggeredRef.current = getTodayIsoDate();
      void logAuditEvent('reset', 'workspace', WORKSPACE_ID, `Deleted all workspace business data (${totalDeleted} records)`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'workspace/delete-all');
    }

    return `Deleted ${totalDeleted} records across bills, orders, purchases, stock, customers, suppliers, finance, online orders, and backups. Your Business Profile & user accounts were preserved.`;
  };

  // Navigation items filtered by role
  const navItems = useMemo(() => {
    const items: { id: NavSection; label: string; icon: typeof LayoutDashboard; count?: number }[] =
      [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'billing', label: 'Billing & POS', icon: Receipt },
        {
          id: 'orders',
          label: 'Quotations & Orders',
          icon: ClipboardList,
          count: orders.filter((o) => o.status === 'open').length || undefined,
        },
        {
          id: 'customers',
          label: 'Customers (Udhari)',
          icon: BookUser,
          count: customers.filter((c) => c.balanceDue > 0.01).length || undefined,
        },
        {
          id: 'stock',
          label: 'Stock Inventory',
          icon: Boxes,
          count: products.filter((p) => p.stockQty <= p.minStockLevel).length || undefined,
        },
      ];
    if (permissions.canViewSuppliers) {
      items.push({ id: 'purchases', label: 'Purchases & Returns', icon: ShoppingCart });
      items.push({ id: 'suppliers', label: 'Suppliers', icon: Truck });
    }
    if (permissions.canViewFinance) {
      items.push({ id: 'finance', label: 'Cash, Bank & Expenses', icon: Wallet });
      items.push({ id: 'gst', label: 'GST & E-Compliance', icon: Landmark });
    }
    items.push({
      id: 'store',
      label: 'Online Store',
      icon: Store,
      count: onlineOrders.filter((o) => o.status === 'pending').length || undefined,
    });
    if (permissions.canViewReports) {
      items.push({ id: 'reports', label: '44+ Reports', icon: BarChart3 });
    }
    items.push({ id: 'settings', label: 'Settings & Audit', icon: Settings });
    return items;
  }, [
    permissions.canViewSuppliers,
    permissions.canViewFinance,
    permissions.canViewReports,
    products,
    customers,
    orders,
    onlineOrders,
  ]);

  // Keep activeSection valid if role changes
  useEffect(() => {
    if (!navItems.some((item) => item.id === activeSection)) {
      setActiveSection('dashboard');
    }
  }, [navItems, activeSection]);

  const currentNavMeta = navItems.find((n) => n.id === activeSection) || navItems[0];
  const syncLabel = manualOfflineMode
    ? 'Offline Mode'
    : !isBrowserOnline
    ? 'Offline Cache'
    : hasPendingWrites
    ? 'Syncing...'
    : 'Cloud Synced';

  let body: React.ReactNode;
  if (!authReady) {
    body = (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-3">
        <img
          src={BILKOT_LOGO_URL}
          alt={BILKOT_APP_NAME}
          className="w-14 h-14 rounded-xl object-contain bg-white p-1 border border-slate-200 dark:border-slate-800 shadow-xs"
        />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Loading {BILKOT_APP_NAME}...
        </p>
      </div>
    );
  } else if (!fbUser) {
    body = (
      <SignInScreen
        onSignIn={handleSignIn}
        signingIn={signingIn}
        authError={authError}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((v) => !v)}
        pendingQrPair={pendingQrPair}
        onSetPendingQrPair={handleSetPendingQrPair}
      />
    );
  } else if (userProfile && !userProfile.isActive) {
    body = (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Account Deactivated
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your workspace access ({userProfile.email}) has been disabled by an administrator. Contact your store manager to restore access.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  } else {
    body = (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveSection('dashboard')}
            className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
          >
            <img
              src={BILKOT_LOGO_URL}
              alt={BILKOT_APP_NAME}
              className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <span className="block font-display text-base font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                {BILKOT_APP_NAME}
              </span>
              <span className="block text-[10px] font-semibold tracking-wider uppercase text-amber-700 dark:text-amber-400 truncate">
                By Thakur Ji
              </span>
            </div>
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-brand-50 dark:bg-blue-950/60 text-brand-600 dark:text-blue-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count ? (
                  <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
              {manualOfflineMode || !isBrowserOnline ? (
                <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              {syncLabel}
            </span>
            <button
              type="button"
              onClick={handleToggleManualOffline}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
            >
              {manualOfflineMode ? 'Go Online' : 'Offline'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {userProfile?.displayName || userDisplayName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {getRoleLabel(effectiveRole)}
                {previewRole ? ' (Preview)' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign Out"
              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <img
                  src={BILKOT_LOGO_URL}
                  alt={BILKOT_APP_NAME}
                  className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700"
                />
                <div>
                  <span className="block font-display text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                    {BILKOT_APP_NAME}
                  </span>
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    By Thakur Ji
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active
                        ? 'bg-brand-50 dark:bg-blue-950/60 text-brand-600 dark:text-blue-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.count ? (
                      <span className="font-mono text-xs text-amber-600 dark:text-amber-400">
                        {item.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="text-xs">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {userProfile?.displayName || userDisplayName}
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  {getRoleLabel(effectiveRole)} · {syncLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="p-2 text-rose-600 dark:text-rose-400 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {currentNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQrSyncModalOpen(true)}
              title="Link Another Device via QR"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-brand-700 dark:text-blue-300 bg-brand-50 dark:bg-blue-950/50 hover:bg-brand-100 dark:hover:bg-blue-900/50 border border-brand-200 dark:border-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Link Device</span>
            </button>
            {securitySettings?.lockEnabled && (
              <button
                type="button"
                onClick={() => setIsLocked(true)}
                title="Lock Workspace"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {permissions.canCreateInvoice && activeSection !== 'billing' && (
              <button
                type="button"
                onClick={() => setActiveSection('billing')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" />
                New Bill
              </button>
            )}
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              products={products}
              invoices={invoices}
              suppliers={suppliers}
              settings={settings}
              permissions={permissions}
              loading={dataLoading}
              onNavigate={setActiveSection}
              onQuickRestock={handleQuickRestock}
              onLoadStarterCatalog={handleLoadStarterCatalog}
              onThermalPreview={setThermalPreviewInvoice}
              seeding={seeding}
            />
          )}

          {activeSection === 'billing' && (
            <BillingView
              products={products}
              invoices={invoices}
              customers={customers}
              preselectedCustomer={preselectedCustomer}
              onClearPreselectedCustomer={() => setPreselectedCustomer(null)}
              settings={settings}
              thermalConfig={thermalConfig}
              permissions={permissions}
              onThermalPreview={setThermalPreviewInvoice}
              onCreateInvoice={handleCreateInvoice}
              onQuickCreateCustomer={handleQuickCreateCustomer}
              onMarkInvoicePaid={handleMarkInvoicePaid}
              onCancelInvoice={handleCancelInvoice}
              onDeleteInvoice={handleDeleteInvoice}
            />
          )}

          {activeSection === 'orders' && (
            <OrdersView
              orders={orders}
              products={products}
              customers={customers}
              suppliers={suppliers}
              settings={settings}
              permissions={permissions}
              onCreateOrder={handleCreateOrder}
              onConvertOrderToInvoice={handleConvertOrderToInvoice}
              onConvertOrderToPurchase={handleConvertOrderToPurchase}
              onCancelOrder={handleCancelOrder}
              onDeleteOrder={handleDeleteOrder}
            />
          )}

          {activeSection === 'purchases' && permissions.canViewSuppliers && (
            <PurchasesView
              purchaseBills={purchaseBills}
              products={products}
              suppliers={suppliers}
              settings={settings}
              permissions={permissions}
              onCreatePurchaseBill={handleCreatePurchaseBill}
              onDeletePurchaseBill={handleDeletePurchaseBill}
            />
          )}

          {activeSection === 'customers' && (
            <CustomersView
              customers={customers}
              transactions={customerTransactions}
              settings={settings}
              permissions={permissions}
              onSaveCustomer={handleSaveCustomer}
              onRecordTransaction={handleRecordCustomerTx}
              onDeleteCustomer={handleDeleteCustomer}
              onBillCustomer={(customer) => {
                setPreselectedCustomer(customer);
                setActiveSection('billing');
              }}
            />
          )}

          {activeSection === 'stock' && (
            <StockView
              products={products}
              suppliers={suppliers}
              settings={settings}
              permissions={permissions}
              onSaveProduct={handleSaveProduct}
              onAdjustStock={handleAdjustStock}
              onDeleteProduct={handleDeleteProduct}
              onLoadStarterCatalog={handleLoadStarterCatalog}
              seeding={seeding}
            />
          )}

          {activeSection === 'suppliers' && permissions.canViewSuppliers && (
            <SuppliersView
              suppliers={suppliers}
              transactions={transactions}
              settings={settings}
              permissions={permissions}
              onSaveSupplier={handleSaveSupplier}
              onRecordTransaction={handleRecordSupplierTx}
              onDeleteSupplier={handleDeleteSupplier}
            />
          )}

          {activeSection === 'finance' && permissions.canViewFinance && (
            <FinanceView
              accounts={financeAccounts}
              expenses={expenses}
              invoices={invoices}
              purchaseBills={purchaseBills}
              permissions={permissions}
              onSaveAccount={handleSaveFinanceAccount}
              onDeleteAccount={handleDeleteFinanceAccount}
              onCreateExpense={handleCreateExpense}
              onDeleteExpense={handleDeleteExpense}
            />
          )}

          {activeSection === 'gst' && permissions.canViewFinance && (
            <GstComplianceView
              invoices={invoices}
              purchaseBills={purchaseBills}
              settings={settings}
              permissions={permissions}
              onSaveInvoiceCompliance={handleSaveInvoiceCompliance}
            />
          )}

          {activeSection === 'store' && (
            <OnlineStoreView
              products={products}
              onlineOrders={onlineOrders}
              settings={settings}
              permissions={permissions}
              onCreateOnlineOrder={handleCreateOnlineOrder}
              onUpdateOrderStatus={handleUpdateOnlineOrderStatus}
              onConvertToInvoice={handleConvertOnlineOrderToInvoice}
            />
          )}

          {activeSection === 'reports' && permissions.canViewReports && (
            <ReportsView
              products={products}
              invoices={invoices}
              customers={customers}
              customerTransactions={customerTransactions}
              suppliers={suppliers}
              transactions={transactions}
              purchaseBills={purchaseBills}
              orders={orders}
              financeAccounts={financeAccounts}
              expenses={expenses}
              settings={settings}
            />
          )}

          {activeSection === 'settings' && userProfile && (
            <SettingsView
              currentUser={userProfile}
              effectiveRole={effectiveRole}
              previewRole={previewRole}
              onSetPreviewRole={setPreviewRole}
              permissions={permissions}
              settings={settings}
              securitySettings={securitySettings}
              usersList={usersList}
              teamInvites={teamInvites}
              backups={backups}
              products={products}
              invoices={invoices}
              customersCount={customers.length}
              customerTransactionsCount={customerTransactions.length}
              suppliers={suppliers}
              transactions={transactions}
              manualOfflineMode={manualOfflineMode}
              isBrowserOnline={isBrowserOnline}
              hasPendingWrites={hasPendingWrites}
              onToggleManualOffline={handleToggleManualOffline}
              onSaveWorkspaceSettings={handleSaveWorkspaceSettings}
              onSaveSecuritySettings={handleSaveSecuritySettings}
              onLockNow={() => setIsLocked(true)}
              onUpdateUserRole={handleUpdateUserRole}
              onCreateTeamInvite={handleCreateTeamInvite}
              onDeleteTeamInvite={handleDeleteTeamInvite}
              onRunManualBackup={() => runBackupSnapshot('manual')}
              onDeleteBackup={handleDeleteBackup}
              onRestoreBackupJson={handleRestoreBackupJson}
              onDeleteAllData={handleDeleteAllWorkspaceData}
              thermalConfig={thermalConfig}
              onUpdateThermalConfig={handleUpdateThermalConfig}
              onThermalPreview={setThermalPreviewInvoice}
              onReplayIntro={() => setShowIntro(true)}
              linkedDevicesCount={linkedDevices.length}
              onOpenQrSync={() => setQrSyncModalOpen(true)}
              auditLogs={auditLogs}
            />
          )}
        </main>

        {/* Compact Mobile Bottom Navigation (<= 56px) */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 h-14 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 z-20">
          {navItems.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                  active
                    ? 'text-brand-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-[66px]">
                  {item.id === 'customers' ? 'Udhari' : item.label.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Multi-Device QR Sync Modal */}
      {qrSyncModalOpen && userProfile && (
        <LinkDeviceQrModal
          currentUser={userProfile}
          currentDeviceId={currentDeviceId}
          activePairing={activePairing}
          linkedDevices={linkedDevices}
          canGenerateQr={actualRole === 'admin'}
          onGeneratePairing={handleGenerateDevicePairing}
          onRevokePairing={handleRevokeDevicePairing}
          onRemoveLinkedDevice={handleRemoveLinkedDevice}
          onClose={() => setQrSyncModalOpen(false)}
        />
      )}

      {/* Thermal Receipt Preview & ESC/POS Print Modal */}
      {thermalPreviewInvoice && (
        <ThermalReceiptModal
          invoice={thermalPreviewInvoice}
          settings={settings}
          thermalConfig={thermalConfig}
          onChangeThermalConfig={handleUpdateThermalConfig}
          onClose={() => setThermalPreviewInvoice(null)}
        />
      )}

      {/* Password / PIN Lock Overlay */}
      {isLocked && securitySettings?.lockEnabled && securitySettings.pinHash && (
        <AppLockOverlay
          userName={userProfile?.displayName || userDisplayName}
          userEmail={userEmail}
          expectedPinHash={securitySettings.pinHash}
          onUnlock={() => {
            lastActivityRef.current = Date.now();
            setIsLocked(false);
          }}
          onSignOut={handleSignOut}
        />
      )}
    </div>
    );
  }

  return (
    <>
      {body}
      {showIntro && (
        <OpeningIntro3D darkMode={darkMode} onComplete={() => setShowIntro(false)} />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BilkotAppShell />
    </ErrorBoundary>
  );
}

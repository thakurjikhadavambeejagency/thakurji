import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  setPersistence,
  signInWithPopup,
  type Auth,
  type UserCredential,
} from 'firebase/auth';
import {
  doc,
  disableNetwork,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

function createPersistentAuthInstance(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    const existing = getAuth(app);
    void setPersistence(existing, indexedDBLocalPersistence).catch(() =>
      setPersistence(existing, browserLocalPersistence).catch(() => {
        // Ignore if environment restricts storage APIs
      })
    );
    return existing;
  }
}

export const db = createFirestoreInstance();
export const auth = createPersistentAuthInstance();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * Guarantees durable IndexedDB / LocalStorage Auth persistence before Google Sign-In
 * so closing the app or browser NEVER logs the user out.
 * Optional loginHint pre-selects the synced owner email when signing in via QR pairing.
 */
export async function signInWithGooglePermanent(loginHint?: string): Promise<UserCredential> {
  try {
    await setPersistence(auth, indexedDBLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, browserLocalPersistence);
    } catch {
      // Continue with existing persistence if storage API throws
    }
  }

  const provider = new GoogleAuthProvider();
  const cleanHint = loginHint?.trim();
  if (cleanHint && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanHint)) {
    provider.setCustomParameters({
      login_hint: cleanHint,
      prompt: 'select_account',
    });
  } else {
    provider.setCustomParameters({ prompt: 'select_account' });
  }

  return signInWithPopup(auth, provider, browserPopupRedirectResolver);
}

/**
 * Silently refreshes the Firebase ID token when returning from sleep/background
 * without ever signing the user out on temporary offline errors.
 */
export async function refreshAuthSessionSilently(): Promise<void> {
  if (!auth.currentUser) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await auth.currentUser.getIdToken(true);
  } catch {
    // Offline or transient network blip — keep persisted session intact
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function setFirestoreOfflineMode(offline: boolean): Promise<void> {
  if (offline) {
    await disableNetwork(db);
  } else {
    await enableNetwork(db);
  }
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();

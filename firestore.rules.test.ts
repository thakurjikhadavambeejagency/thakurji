/**
 * Security Rules Verification Spec for Amul Billing App
 * Maps each of the "Dirty Dozen" adversarial payloads from security_spec.md
 * against the Firestore security rules assertions.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: {
    uid: string;
    email: string;
    emailVerified: boolean;
    role: 'admin' | 'manager' | 'cashier' | 'viewer' | 'none';
  };
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED' | 'ALLOWED';
  enforcingRule: string;
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Self-Admin Registration Blocked',
    collectionPath: '/users/uid_attacker',
    operation: 'create',
    actor: { uid: 'uid_attacker', email: 'attacker@example.com', emailVerified: true, role: 'none' },
    payload: {
      uid: 'uid_attacker',
      email: 'attacker@example.com',
      displayName: 'Attacker',
      role: 'admin',
      isActive: true,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'users create requires role == "viewer" unless isBootstrappedAdmin() or isAdmin()',
  },
  {
    id: 'DD-02',
    name: 'Self Role Escalation Update Blocked',
    collectionPath: '/users/uid_cashier',
    operation: 'update',
    actor: { uid: 'uid_cashier', email: 'cashier@example.com', emailVerified: true, role: 'cashier' },
    payload: { role: 'admin' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'users update self-branch restricts affectedKeys().hasOnly(["displayName", "updatedAt"])',
  },
  {
    id: 'DD-03',
    name: 'Cross-User Private Security PIN Hash Read Blocked',
    collectionPath: '/users/uid_admin/private/security',
    operation: 'get',
    actor: { uid: 'uid_manager', email: 'manager@example.com', emailVerified: true, role: 'manager' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'users/{userId}/private/{docId} enforces strict isOwner(userId) only',
  },
  {
    id: 'DD-04',
    name: 'Unverified Bootstrapped Admin Email Spoof Blocked',
    collectionPath: '/products/prod_spoof',
    operation: 'create',
    actor: {
      uid: 'uid_spoof',
      email: 'thakurjikhadavambeejagency@gmail.com',
      emailVerified: false,
      role: 'none',
    },
    payload: { workspaceId: 'amul-main', name: 'Spoof Milk' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isVerifiedUser() mandates request.auth.token.email_verified == true',
  },
  {
    id: 'DD-05',
    name: 'Shadow Ghost Field Injection on Product Blocked',
    collectionPath: '/products/prod_shadow',
    operation: 'create',
    actor: { uid: 'uid_manager', email: 'manager@example.com', emailVerified: true, role: 'manager' },
    payload: { workspaceId: 'amul-main', sku: 'AM-101', name: 'Amul Gold', isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isValidProduct() enforces data.keys().hasOnly([...]) exact key allowlist',
  },
  {
    id: 'DD-06',
    name: 'Cashier Price Tampering Blocked',
    collectionPath: '/products/prod_1',
    operation: 'update',
    actor: { uid: 'uid_cashier', email: 'cashier@example.com', emailVerified: true, role: 'cashier' },
    payload: { sellingPrice: 1, stockQty: 9 },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'products update cashier branch restricts affectedKeys().hasOnly(["stockQty", "updatedAt"])',
  },
  {
    id: 'DD-07',
    name: 'Cashier Stock Inflation Blocked',
    collectionPath: '/products/prod_1',
    operation: 'update',
    actor: { uid: 'uid_cashier', email: 'cashier@example.com', emailVerified: true, role: 'cashier' },
    payload: { stockQty: 999 },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'products update cashier branch enforces incoming().stockQty <= existing().stockQty',
  },
  {
    id: 'DD-08',
    name: 'Invoice Cashier Identity Spoofing Blocked',
    collectionPath: '/invoices/inv_spoof',
    operation: 'create',
    actor: { uid: 'uid_cashier', email: 'cashier@example.com', emailVerified: true, role: 'cashier' },
    payload: { workspaceId: 'amul-main', cashierId: 'uid_other_staff' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'invoices create enforces incoming().cashierId == request.auth.uid',
  },
  {
    id: 'DD-09',
    name: 'Cancelled Terminal Invoice Mutation by Non-Admin Blocked',
    collectionPath: '/invoices/inv_cancelled',
    operation: 'update',
    actor: { uid: 'uid_manager', email: 'manager@example.com', emailVerified: true, role: 'manager' },
    payload: { status: 'paid' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'invoices update locks terminal status == "cancelled" to isAdmin() only',
  },
  {
    id: 'DD-10',
    name: 'Orphaned Supplier Transaction Blocked',
    collectionPath: '/supplier_transactions/tx_orphan',
    operation: 'create',
    actor: { uid: 'uid_manager', email: 'manager@example.com', emailVerified: true, role: 'manager' },
    payload: { workspaceId: 'amul-main', supplierId: 'nonexistent_supplier', type: 'payment', amount: 500 },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'supplier_transactions create enforces exists(/databases/$(database)/documents/suppliers/$(incoming().supplierId))',
  },
  {
    id: 'DD-11',
    name: 'Cashier Supplier Directory Snooping Blocked',
    collectionPath: '/suppliers',
    operation: 'list',
    actor: { uid: 'uid_cashier', email: 'cashier@example.com', emailVerified: true, role: 'cashier' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'suppliers list enforces isAdminOrManagerOrViewer() && resource.data.workspaceId == "amul-main"',
  },
  {
    id: 'DD-12',
    name: 'Resource Poisoning with Oversized String or Bad ID Blocked',
    collectionPath: '/products/invalid$id!bad',
    operation: 'create',
    actor: { uid: 'uid_admin', email: 'thakurjikhadavambeejagency@gmail.com', emailVerified: true, role: 'admin' },
    payload: { workspaceId: 'amul-main', name: 'A'.repeat(500) },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isValidId(productId) and isValidProduct() string size limits enforce <= 140 chars',
  },
];

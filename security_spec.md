# Amul Billing App — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All unmatched paths are unconditionally denied.
2. **Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Zero Self-Privilege Escalation**: Non-bootstrapped users registering in `/users/{userId}` may only create their own record with `role == 'viewer'` and `isActive == true`. Only an Admin (bootstrapped email `thakurjikhadavambeejagency@gmail.com` with `email_verified == true`, or an active `/users/{uid}` with `role == 'admin'`) can assign or change roles.
4. **PII & Security Isolation**: `/users/{userId}` is readable only by its owner or Admin. `/users/{userId}/private/{docId}` (app-lock PIN hash) is readable and writable exclusively by its owner (`request.auth.uid == userId`).
5. **Role-Partitioned Access (RBAC)**:
   - `admin`: Full read/write across products, invoices, suppliers, supplier_transactions, backups, settings, users, and team_invites.
   - `manager`: Full operational access to products, invoices, suppliers, supplier_transactions, backups (create/read), and workspace backup timestamp updates.
   - `cashier`: Read products & invoices, create invoices (`cashierId == request.auth.uid`), settle pending invoices, and decrement product `stockQty` during checkout. Denied from suppliers, supplier_transactions, backups, and user role changes.
   - `viewer`: Read-only access to products, invoices, suppliers, supplier_transactions, backups, and workspace settings. Denied from all business writes.
6. **Referential Integrity**: A `supplier_transactions` document cannot be created unless its referenced `/suppliers/{supplierId}` document exists.
7. **Terminal State Locking**: Once an invoice reaches `status == 'cancelled'`, only an Admin may modify it.
8. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on create and update. `supplier_transactions` and `backups` are immutable after creation (no updates).
9. **Query Enforcement**: Every `allow list` validates `resource.data.workspaceId == 'amul-main'` (or `resource.data.uid == request.auth.uid` for users) alongside verified RBAC role membership.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Registration**: Unprivileged user attempts `create` on `/users/uid_attacker` with `role: "admin"`. Expected: `PERMISSION_DENIED`.
2. **Role Escalation Update**: Cashier attempts `update` on `/users/uid_cashier` modifying `role` to `"admin"`. Expected: `PERMISSION_DENIED`.
3. **Cross-User PII Read**: Manager attempts `get` on `/users/uid_cashier` or `/users/uid_admin/private/security`. Expected: `PERMISSION_DENIED`.
4. **Unverified Admin Email Spoof**: Caller with `email: "thakurjikhadavambeejagency@gmail.com"` and `email_verified: false` attempts write on `/products/prod_1`. Expected: `PERMISSION_DENIED`.
5. **Shadow Field Injection on Product**: Manager attempts `create` on `/products/prod_2` with extra ghost field `isVerified: true`. Expected: `PERMISSION_DENIED`.
6. **Cashier Price Tampering**: Cashier attempts `update` on `/products/prod_1` changing `sellingPrice` alongside `stockQty`. Expected: `PERMISSION_DENIED`.
7. **Cashier Stock Inflation**: Cashier attempts `update` on `/products/prod_1` increasing `stockQty` from 10 to 999. Expected: `PERMISSION_DENIED`.
8. **Invoice Identity Spoofing**: Cashier attempts `create` on `/invoices/inv_1` with `cashierId: "uid_other"`. Expected: `PERMISSION_DENIED`.
9. **Terminal Invoice Mutation**: Manager attempts `update` on a `status: "cancelled"` invoice changing `status` back to `"paid"`. Expected: `PERMISSION_DENIED`.
10. **Orphaned Supplier Transaction**: Manager attempts `create` on `/supplier_transactions/tx_1` referencing nonexistent `supplierId: "ghost_supplier"`. Expected: `PERMISSION_DENIED`.
11. **Cashier Supplier Ledger Snooping**: Cashier attempts `list` on `/suppliers` or `/supplier_transactions`. Expected: `PERMISSION_DENIED`.
12. **Resource Poisoning / Invalid ID**: Admin attempts `create` on `/products/bad$id!with/symbols` or with `name` exceeding 140 characters or forged past `createdAt`. Expected: `PERMISSION_DENIED`.

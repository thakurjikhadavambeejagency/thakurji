import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  RolePermissions,
  Supplier,
  SupplierPaymentMode,
  SupplierTransaction,
  SupplierTxType,
  WorkspaceSettings,
} from '../types';
import { FIELD_LIMITS } from '../types';
import {
  clampNumber,
  clampString,
  formatCurrency,
  formatDateTime,
} from '../utils/format';
import {
  exportSuppliersExcel,
  exportSuppliersReportPdf,
} from '../utils/exportReports';

interface SuppliersViewProps {
  suppliers: Supplier[];
  transactions: SupplierTransaction[];
  settings: WorkspaceSettings;
  permissions: RolePermissions;
  onSaveSupplier: (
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
  ) => Promise<void>;
  onRecordTransaction: (payload: {
    supplier: Supplier;
    type: SupplierTxType;
    amount: number;
    paymentMode: SupplierPaymentMode;
    referenceNo: string;
    notes: string;
  }) => Promise<void>;
  onDeleteSupplier: (supplierId: string) => Promise<void>;
}

const EMPTY_SUPPLIER_FORM = {
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  gstin: '',
  address: '',
  openingBalance: '0',
};

export function SuppliersView({
  suppliers,
  transactions,
  settings,
  permissions,
  onSaveSupplier,
  onRecordTransaction,
  onDeleteSupplier,
}: SuppliersViewProps) {
  const [query, setQuery] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('all');

  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supplierForm, setSupplierForm] = useState(EMPTY_SUPPLIER_FORM);

  const [txModalSupplier, setTxModalSupplier] = useState<Supplier | null>(null);
  const [txType, setTxType] = useState<SupplierTxType>('payment');
  const [txAmount, setTxAmount] = useState('');
  const [txMode, setTxMode] = useState<SupplierPaymentMode>('UPI');
  const [txRef, setTxRef] = useState('');
  const [txNotes, setTxNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totals = useMemo(() => {
    const totalPayables = suppliers.reduce((s, x) => s + x.balancePayable, 0);
    const totalPurchased = suppliers.reduce((s, x) => s + x.totalPurchased, 0);
    const totalPaid = suppliers.reduce((s, x) => s + x.totalPaid, 0);
    return { totalPayables, totalPurchased, totalPaid };
  }, [suppliers]);

  const filteredSuppliers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.gstin.toLowerCase().includes(q)
    );
  }, [suppliers, query]);

  const filteredTransactions = useMemo(() => {
    if (selectedSupplierId === 'all') return transactions;
    return transactions.filter((t) => t.supplierId === selectedSupplierId);
  }, [transactions, selectedSupplierId]);

  const openAddSupplier = () => {
    setEditingSupplier(null);
    setSupplierForm(EMPTY_SUPPLIER_FORM);
    setError(null);
    setSupplierModalOpen(true);
  };

  const openEditSupplier = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setSupplierForm({
      name: supplier.name,
      contactPerson: supplier.contactPerson,
      phone: supplier.phone,
      email: supplier.email,
      gstin: supplier.gstin,
      address: supplier.address,
      openingBalance: String(supplier.balancePayable),
    });
    setError(null);
    setSupplierModalOpen(true);
  };

  const openTransactionModal = (supplier: Supplier, type: SupplierTxType) => {
    setTxModalSupplier(supplier);
    setTxType(type);
    setTxAmount('');
    setTxMode(type === 'purchase' ? 'Credit' : 'UPI');
    setTxRef('');
    setTxNotes('');
    setError(null);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const name = clampString(supplierForm.name, FIELD_LIMITS.supplierName);
    if (!name) {
      setError('Supplier name is required.');
      return;
    }
    setSaving(true);
    try {
      await onSaveSupplier(
        {
          name,
          contactPerson: clampString(supplierForm.contactPerson, FIELD_LIMITS.contactPerson),
          phone: clampString(supplierForm.phone, FIELD_LIMITS.phone),
          email: clampString(supplierForm.email, FIELD_LIMITS.email),
          gstin: clampString(supplierForm.gstin, FIELD_LIMITS.gstin),
          address: clampString(supplierForm.address, FIELD_LIMITS.address),
          openingBalance: clampNumber(parseFloat(supplierForm.openingBalance) || 0),
        },
        editingSupplier?.id
      );
      setSupplierModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txModalSupplier) return;
    setError(null);
    const amount = clampNumber(parseFloat(txAmount) || 0, 0);
    if (amount <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    setSaving(true);
    try {
      await onRecordTransaction({
        supplier: txModalSupplier,
        type: txType,
        amount,
        paymentMode: txMode,
        referenceNo: clampString(txRef, FIELD_LIMITS.referenceNo),
        notes: clampString(txNotes, FIELD_LIMITS.notes),
      });
      setTxModalSupplier(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record supplier entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Net Balance Payable</p>
          <p className="font-mono text-2xl font-semibold text-rose-600 dark:text-rose-400 tabular-nums mt-1">
            {formatCurrency(totals.totalPayables)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Purchases Billed</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {formatCurrency(totals.totalPurchased)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Paid to Suppliers</p>
          <p className="font-mono text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            {formatCurrency(totals.totalPaid)}
          </p>
        </div>
      </div>

      {/* Suppliers Directory */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search supplier name, contact, GSTIN..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportSuppliersReportPdf(suppliers, transactions, settings)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => exportSuppliersExcel(suppliers, transactions)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            {permissions.canEditSuppliers && (
              <button
                type="button"
                onClick={openAddSupplier}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Supplier
              </button>
            )}
          </div>
        </div>

        {filteredSuppliers.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No suppliers found. Add a supplier, wholesaler, or distributor to track purchase ledgers and payables.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Supplier</th>
                  <th className="py-2.5 px-2 font-medium">Contact & GSTIN</th>
                  <th className="py-2.5 px-2 font-medium text-right">Purchased</th>
                  <th className="py-2.5 px-2 font-medium text-right">Paid</th>
                  <th className="py-2.5 px-2 font-medium text-right">Payable Due</th>
                  {permissions.canEditSuppliers && (
                    <th className="py-2.5 pl-2 font-medium text-right">Ledger Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filteredSuppliers.map((sup) => (
                  <tr
                    key={sup.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedSupplierId(selectedSupplierId === sup.id ? 'all' : sup.id)
                        }
                        className="text-left font-medium text-slate-900 dark:text-slate-100 hover:text-brand-600 dark:hover:text-rose-400 cursor-pointer"
                      >
                        {sup.name}
                      </button>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                        {sup.address || 'No address saved'}
                      </p>
                    </td>
                    <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-400">
                      <p className="text-slate-800 dark:text-slate-200">
                        {sup.contactPerson || '—'} · {sup.phone || '—'}
                      </p>
                      <p className="font-mono">{sup.gstin || 'No GSTIN'}</p>
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatCurrency(sup.totalPurchased)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {formatCurrency(sup.totalPaid)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                      <span
                        className={
                          sup.balancePayable > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }
                      >
                        {formatCurrency(sup.balancePayable)}
                      </span>
                    </td>
                    {permissions.canEditSuppliers && (
                      <td className="py-3 pl-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openTransactionModal(sup, 'purchase')}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                          >
                            + Purchase
                          </button>
                          <button
                            type="button"
                            onClick={() => openTransactionModal(sup, 'payment')}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-brand-600 dark:hover:bg-brand-600 dark:hover:text-white rounded-md cursor-pointer"
                          >
                            Pay
                          </button>
                          <button
                            type="button"
                            onClick={() => openTransactionModal(sup, 'debit_note')}
                            title="Issue Debit Note (Reduces Payable)"
                            className="px-2 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 rounded-md cursor-pointer"
                          >
                            Debit Note
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditSupplier(sup)}
                            title="Edit Supplier"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {permissions.canDeleteInvoice && (
                            <button
                              type="button"
                              onClick={() => onDeleteSupplier(sup.id)}
                              title="Delete Supplier (Admin)"
                              className="p-1.5 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Supplier Accounting Ledger */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Supplier Ledger Transactions
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Immutable audit trail of distributor purchases and outgoing settlements
            </p>
          </div>
          <select
            value={selectedSupplierId}
            onChange={(e) => setSelectedSupplierId(e.target.value)}
            aria-label="Filter ledger by supplier"
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="all">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No ledger entries yet. Record a Purchase Bill or Payment above to build the supplier statement.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 px-2 font-medium">Supplier</th>
                  <th className="py-2 px-2 font-medium">Entry Type</th>
                  <th className="py-2 px-2 font-medium">Mode / Ref</th>
                  <th className="py-2 px-2 font-medium">Notes</th>
                  <th className="py-2 pl-2 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filteredTransactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 pr-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTime(tx.createdAt)}
                    </td>
                    <td className="py-2.5 px-2 font-medium text-slate-900 dark:text-slate-100">
                      {tx.supplierName}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          tx.type === 'purchase'
                            ? 'text-amber-600 dark:text-amber-400'
                            : tx.type === 'debit_note' || tx.type === 'purchase_return'
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {tx.type === 'purchase' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                        {tx.type === 'purchase'
                          ? 'Purchase Bill'
                          : tx.type === 'purchase_return'
                          ? 'Purchase Return'
                          : tx.type === 'debit_note'
                          ? 'Debit Note'
                          : 'Payment Made'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {tx.paymentMode}
                      {tx.referenceNo ? ` · ${tx.referenceNo}` : ''}
                    </td>
                    <td className="py-2.5 px-2 text-xs text-slate-600 dark:text-slate-400 max-w-xs truncate">
                      {tx.notes || '—'}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Supplier Modal */}
      {supplierModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 my-8">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingSupplier ? 'Edit Supplier Profile' : 'Add Supplier'}
              </h3>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveSupplier} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Supplier / Agency Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.supplierName}
                  value={supplierForm.name}
                  onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.contactPerson}
                    value={supplierForm.contactPerson}
                    onChange={(e) =>
                      setSupplierForm({ ...supplierForm, contactPerson: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Phone
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.phone}
                    value={supplierForm.phone}
                    onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Email
                  </label>
                  <input
                    type="email"
                    maxLength={FIELD_LIMITS.email}
                    value={supplierForm.email}
                    onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.gstin}
                    value={supplierForm.gstin}
                    onChange={(e) => setSupplierForm({ ...supplierForm, gstin: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Address
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.address}
                  value={supplierForm.address}
                  onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              {!editingSupplier && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Opening Balance Payable (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={supplierForm.openingBalance}
                    onChange={(e) =>
                      setSupplierForm({ ...supplierForm, openingBalance: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSupplierModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : editingSupplier ? 'Save Changes' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Supplier Transaction Modal */}
      {txModalSupplier && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-brand-600 dark:text-rose-400" />
                  {txType === 'purchase'
                    ? 'Record Purchase Bill'
                    : txType === 'debit_note'
                    ? 'Issue Supplier Debit Note'
                    : txType === 'purchase_return'
                    ? 'Record Purchase Return'
                    : 'Record Supplier Payment'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {txModalSupplier.name} · Current Due:{' '}
                  <span className="font-mono">{formatCurrency(txModalSupplier.balancePayable)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTxModalSupplier(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleRecordTx} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Payment Mode
                  </label>
                  <select
                    value={txMode}
                    onChange={(e) => setTxMode(e.target.value as SupplierPaymentMode)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {(['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Credit'] as SupplierPaymentMode[]).map(
                      (m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Bill / UTR / Cheque Reference
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.referenceNo}
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="e.g., INV-8821 or UTR9120..."
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Notes
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.notes}
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  placeholder="Optional details..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTxModalSupplier(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? 'Recording...' : 'Save Ledger Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

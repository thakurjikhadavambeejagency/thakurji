import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  BookUser,
  Download,
  Edit3,
  FileMinus2,
  FileSpreadsheet,
  MessageSquare,
  Phone,
  Plus,
  Receipt,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Customer,
  CustomerPaymentMode,
  CustomerTransaction,
  CustomerTxType,
  RolePermissions,
  WorkspaceSettings,
} from '../types';
import { FIELD_LIMITS } from '../types';
import { clampNumber, clampString, formatCurrency, formatDateTime } from '../utils/format';
import { exportCustomersExcel, exportCustomersPdf } from '../utils/exportReports';
import {
  buildPaymentReminderText,
  buildSmsHref,
  buildWhatsAppHref,
} from '../utils/shareUtils';

interface CustomersViewProps {
  customers: Customer[];
  transactions: CustomerTransaction[];
  settings: WorkspaceSettings;
  permissions: RolePermissions;
  onSaveCustomer: (
    payload: {
      name: string;
      phone: string;
      address: string;
      openingBalance: number;
      notes: string;
    },
    editingId?: string
  ) => Promise<void>;
  onRecordTransaction: (payload: {
    customer: Customer;
    type: CustomerTxType;
    amount: number;
    paymentMode: CustomerPaymentMode;
    notes: string;
  }) => Promise<void>;
  onDeleteCustomer: (customerId: string) => Promise<void>;
  onBillCustomer: (customer: Customer) => void;
}

const EMPTY_CUSTOMER_FORM = {
  name: '',
  phone: '',
  address: '',
  openingBalance: '0',
  notes: '',
};

export function CustomersView({
  customers,
  transactions,
  settings,
  permissions,
  onSaveCustomer,
  onRecordTransaction,
  onDeleteCustomer,
  onBillCustomer,
}: CustomersViewProps) {
  const [query, setQuery] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'due' | 'settled'>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  // Add / Edit Customer modal
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState(EMPTY_CUSTOMER_FORM);

  // Record Udhari / Payment (Jama) modal
  const [txTarget, setTxTarget] = useState<{
    customer: Customer;
    type: CustomerTxType;
  } | null>(null);
  const [txAmount, setTxAmount] = useState('');
  const [txMode, setTxMode] = useState<CustomerPaymentMode>('Cash');
  const [txNotes, setTxNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bulkRemindersOpen, setBulkRemindersOpen] = useState(false);
  const [reminderTemplate, setReminderTemplate] = useState(
    'Namaste {customer}, friendly payment reminder from {business}. Your pending Udhari balance is {amount}. Pay via UPI: {upi}. Call {phone} for help.'
  );

  const stats = useMemo(() => {
    const totalDue = customers.reduce((sum, c) => sum + Math.max(0, c.balanceDue), 0);
    const pendingCount = customers.filter((c) => c.balanceDue > 0.01).length;
    const totalBilled = customers.reduce((sum, c) => sum + c.totalBilled, 0);
    const totalPaid = customers.reduce((sum, c) => sum + c.totalPaid, 0);
    return { totalDue, pendingCount, totalBilled, totalPaid };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (balanceFilter === 'due' && c.balanceDue <= 0.01) return false;
      if (balanceFilter === 'settled' && c.balanceDue > 0.01) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    });
  }, [customers, query, balanceFilter]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const visibleTransactions = useMemo(() => {
    if (selectedCustomer) {
      return transactions.filter((t) => t.customerId === selectedCustomer.id);
    }
    return transactions.slice(0, 40);
  }, [transactions, selectedCustomer]);

  const openAddModal = () => {
    setEditingCustomer(null);
    setForm(EMPTY_CUSTOMER_FORM);
    setErrorMsg(null);
    setCustomerModalOpen(true);
  };

  const openEditModal = (customer: Customer) => {
    setEditingCustomer(customer);
    setForm({
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      openingBalance: String(customer.balanceDue),
      notes: customer.notes,
    });
    setErrorMsg(null);
    setCustomerModalOpen(true);
  };

  const openTxModal = (customer: Customer, type: CustomerTxType) => {
    setTxTarget({ customer, type });
    setTxAmount(
      type === 'payment' && customer.balanceDue > 0 ? String(customer.balanceDue) : ''
    );
    setTxMode(type === 'udhari' ? 'Credit' : 'Cash');
    setTxNotes('');
    setErrorMsg(null);
  };

  const handleSaveCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const name = clampString(form.name, FIELD_LIMITS.customerName);
    if (!name) {
      setErrorMsg('Customer name is required.');
      return;
    }
    setBusy(true);
    try {
      await onSaveCustomer(
        {
          name,
          phone: clampString(form.phone, FIELD_LIMITS.phone),
          address: clampString(form.address, FIELD_LIMITS.address),
          openingBalance: clampNumber(parseFloat(form.openingBalance) || 0, 0),
          notes: clampString(form.notes, FIELD_LIMITS.notes),
        },
        editingCustomer?.id
      );
      setCustomerModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txTarget) return;
    setErrorMsg(null);
    const amount = clampNumber(parseFloat(txAmount) || 0, 0);
    if (amount <= 0) {
      setErrorMsg('Enter an amount greater than 0.');
      return;
    }
    setBusy(true);
    try {
      await onRecordTransaction({
        customer: txTarget.customer,
        type: txTarget.type,
        amount,
        paymentMode: txMode,
        notes: clampString(txNotes, FIELD_LIMITS.notes),
      });
      setTxTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record udhari entry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Udhari Due</p>
          <p className="font-mono text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
            {formatCurrency(stats.totalDue)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Customers with Due</p>
          <p className="font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.pendingCount}{' '}
            <span className="text-xs font-normal text-slate-400">/ {customers.length}</span>
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Billed / Given</p>
          <p className="font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {formatCurrency(stats.totalBilled)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Received (Jama)</p>
          <p className="font-mono text-xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            {formatCurrency(stats.totalPaid)}
          </p>
        </div>
      </div>

      {/* Main Layout: Customers List + Selected Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Customer Directory */}
        <div className="xl:col-span-7 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search customer name, phone, village..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-brand-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stats.pendingCount > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkRemindersOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 rounded-lg cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  Bulk Reminders ({stats.pendingCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => exportCustomersPdf(filteredCustomers, transactions, settings)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => exportCustomersExcel(filteredCustomers, transactions)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
              {permissions.canManageCustomers && (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Customer
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
            {(
              [
                { id: 'all', label: `All (${customers.length})` },
                { id: 'due', label: `Udhari Pending (${stats.pendingCount})` },
                { id: 'settled', label: `Settled (${customers.length - stats.pendingCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setBalanceFilter(f.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  balanceFilter === f.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredCustomers.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <BookUser className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {customers.length === 0
                  ? 'No Udhari customers recorded yet. Add your first customer or create a Credit bill in POS.'
                  : 'No customers match your search or filter.'}
              </p>
              {customers.length === 0 && permissions.canManageCustomers && (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add First Customer
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredCustomers.map((c) => {
                const isSelected = selectedCustomerId === c.id;
                const hasDue = c.balanceDue > 0.01;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedCustomerId(isSelected ? null : c.id)}
                    className={`py-3.5 px-3 -mx-3 rounded-lg transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-brand-50/70 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {c.name}
                          </p>
                          {hasDue ? (
                            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              · Udhari Due
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                              · Clear
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {c.phone && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="w-3 h-3" />
                              {c.phone}
                            </span>
                          )}
                          {c.address && <span>{c.address}</span>}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Billed: {formatCurrency(c.totalBilled)} · Jama: {formatCurrency(c.totalPaid)}
                        </p>
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="text-right mr-1">
                          <p
                            className={`font-mono text-sm font-bold tabular-nums ${
                              hasDue
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {formatCurrency(c.balanceDue)}
                          </p>
                          <p className="text-[10px] text-slate-400 uppercase tracking-wider">
                            {hasDue ? 'Balance Due' : 'Settled'}
                          </p>
                        </div>

                        {permissions.canManageCustomers && (
                          <>
                            <button
                              type="button"
                              onClick={() => openTxModal(c, 'payment')}
                              title="Receive Payment (Jama)"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800 rounded-lg cursor-pointer"
                            >
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                              Jama
                            </button>
                            <button
                              type="button"
                              onClick={() => openTxModal(c, 'udhari')}
                              title="Add Udhari"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800 rounded-lg cursor-pointer"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              Udhari
                            </button>
                            <button
                              type="button"
                              onClick={() => openTxModal(c, 'credit_note')}
                              title="Issue Credit Note (Sales Return / Adjustment)"
                              className="p-1.5 rounded-md text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                            >
                              <FileMinus2 className="w-4 h-4" />
                            </button>
                          </>
                        )}

                        {hasDue && (
                          <>
                            <a
                              href={buildWhatsAppHref(c.phone, buildPaymentReminderText(c, settings))}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send WhatsApp Payment Reminder"
                              className="p-1.5 rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                            >
                              <Send className="w-4 h-4" />
                            </a>
                            <a
                              href={buildSmsHref(c.phone, buildPaymentReminderText(c, settings))}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send SMS Payment Reminder"
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <MessageSquare className="w-4 h-4" />
                            </a>
                          </>
                        )}

                        {permissions.canCreateInvoice && (
                          <button
                            type="button"
                            onClick={() => onBillCustomer(c)}
                            title="Create POS Bill for this customer"
                            className="p-1.5 rounded-md text-brand-600 dark:text-blue-400 hover:bg-brand-50 dark:hover:bg-blue-950/50 cursor-pointer"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                        )}
                        {permissions.canEditCustomerProfile && (
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            title="Edit Customer Details"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {permissions.canDeleteCustomers && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomer(c.id)}
                            title="Delete Customer (Admin)"
                            className="p-1.5 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Panel: Customer Udhari Ledger History */}
        <div className="xl:col-span-5 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {selectedCustomer ? `${selectedCustomer.name} · Udhari Khata` : 'Recent Udhari Ledger'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {selectedCustomer
                  ? `Balance Due: ${formatCurrency(selectedCustomer.balanceDue)} · Click customer again to show all`
                  : 'Select any customer on the left to inspect their complete khata statement.'}
              </p>
            </div>
            {selectedCustomer && (
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                className="text-xs font-medium text-brand-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                Show All
              </button>
            )}
          </div>

          {visibleTransactions.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No Udhari or Jama entries recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto pr-1">
              {visibleTransactions.map((tx) => {
                const isUdhari = tx.type === 'udhari';
                return (
                  <div key={tx.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`font-semibold uppercase tracking-wide ${
                            isUdhari
                              ? 'text-amber-600 dark:text-amber-400'
                              : tx.type === 'credit_note'
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {isUdhari ? 'Udhari Given' : tx.type === 'credit_note' ? 'Credit Note' : 'Payment Jama'}
                        </span>
                        {!selectedCustomer && (
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            · {tx.customerName}
                          </span>
                        )}
                        {tx.invoiceNumber && (
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            ({tx.invoiceNumber})
                          </span>
                        )}
                      </div>
                      <p className="text-slate-500 dark:text-slate-400">
                        {formatDateTime(tx.createdAt)} · {tx.paymentMode} · By {tx.recordedByName}
                      </p>
                      {tx.notes && (
                        <p className="text-slate-600 dark:text-slate-300">{tx.notes}</p>
                      )}
                    </div>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                        isUdhari
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {isUdhari ? '+' : '-'}
                      {formatCurrency(tx.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Customer Modal */}
      {customerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 my-8">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingCustomer ? 'Edit Customer' : 'Add Udhari Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setCustomerModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSaveCustomerSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Customer / Party Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.customerName}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Mahendra Singh"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.phone}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                {!editingCustomer && (
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Opening Udhari (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.openingBalance}
                      onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Address / City
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.address}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Shop, Street, City / Village, District"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.notes}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Reference, credit terms, GST notes..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomerModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {busy ? 'Saving...' : editingCustomer ? 'Save Changes' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Udhari / Payment (Jama) Modal */}
      {txTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {txTarget.type === 'udhari'
                    ? 'Add Udhari (Given)'
                    : txTarget.type === 'credit_note'
                    ? 'Issue Credit Note (Reduces Balance)'
                    : 'Receive Payment (Jama)'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {txTarget.customer.name} · Current Due:{' '}
                  <span className="font-mono font-semibold">
                    {formatCurrency(txTarget.customer.balanceDue)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTxTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleRecordTxSubmit} className="space-y-4">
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
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-base font-mono font-semibold tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Mode
                </label>
                <select
                  value={txMode}
                  onChange={(e) => setTxMode(e.target.value as CustomerPaymentMode)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Credit">Credit</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Note / Reference
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.notes}
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  placeholder={
                    txTarget.type === 'udhari' ? 'e.g., Old balance / Credit udhari' : 'e.g., Cash received at counter'
                  }
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTxTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer ${
                    txTarget.type === 'udhari'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                    {busy
                      ? 'Saving...'
                      : txTarget.type === 'udhari'
                      ? 'Record Udhari'
                      : txTarget.type === 'credit_note'
                      ? 'Issue Credit Note'
                      : 'Record Payment'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      {/* Bulk Payment Reminders Modal */}
      {bulkRemindersOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-8">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BellRing className="w-5 h-5 text-emerald-600" />
                  Bulk Payment Reminders ({stats.pendingCount} Customers Due)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Customize your reminder message and click WhatsApp or SMS next to each customer to send immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkRemindersOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Reminder Template (supports {'{customer}'}, {'{amount}'}, {'{business}'}, {'{upi}'}, {'{phone}'})
              </label>
              <textarea
                rows={3}
                value={reminderTemplate}
                onChange={(e) => setReminderTemplate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs text-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {customers
                .filter((c) => c.balanceDue > 0.01)
                .sort((a, b) => b.balanceDue - a.balanceDue)
                .map((c) => {
                  const text = buildPaymentReminderText(c, settings, reminderTemplate);
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{c.name}</p>
                        <p className="text-slate-500 font-mono">
                          {c.phone || 'No phone saved'} · Due: {formatCurrency(c.balanceDue)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={buildWhatsAppHref(c.phone, text)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-700"
                        >
                          <Send className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                        <a
                          href={buildSmsHref(c.phone, text)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          SMS
                        </a>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

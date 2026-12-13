import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  Landmark,
  Plus,
  Receipt,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  ExpenseCategory,
  ExpenseRecord,
  FinanceAccount,
  FinanceAccountType,
  Invoice,
  PurchaseBill,
  RolePermissions,
  SupplierPaymentMode,
} from '../types';
import { clampNumber, formatCurrency, getTodayIsoDate } from '../utils/format';
import { exportReportTableExcel } from '../utils/exportReports';

interface FinanceViewProps {
  accounts: FinanceAccount[];
  expenses: ExpenseRecord[];
  invoices: Invoice[];
  purchaseBills: PurchaseBill[];
  permissions: RolePermissions;
  onSaveAccount: (
    payload: Omit<FinanceAccount, 'id' | 'workspaceId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteAccount: (account: FinanceAccount) => Promise<void>;
  onCreateExpense: (payload: {
    category: ExpenseCategory;
    title: string;
    amount: number;
    paymentMode: SupplierPaymentMode;
    accountId: string;
    accountName: string;
    expenseDate: string;
    referenceNo: string;
    notes: string;
  }) => Promise<void>;
  onDeleteExpense: (expense: ExpenseRecord) => Promise<void>;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Transport & Freight',
  'Utilities & Electricity',
  'Staff Salary',
  'Packaging & Supplies',
  'Repairs & Maintenance',
  'Marketing',
  'Bank & Loan Interest',
  'Miscellaneous',
];

const ACCOUNT_TYPE_META: Record<
  FinanceAccountType,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  cash: { label: 'Cash-in-Hand', icon: Banknote },
  bank: { label: 'Bank Account', icon: Landmark },
  upi_card: { label: 'UPI / Card Terminal', icon: CreditCard },
  cheque: { label: 'Open Cheque', icon: FileCheck2 },
  loan: { label: 'Loan Account', icon: Building2 },
};

export const FinanceView: React.FC<FinanceViewProps> = ({
  accounts,
  expenses,
  invoices,
  purchaseBills,
  permissions,
  onSaveAccount,
  onDeleteAccount,
  onCreateExpense,
  onDeleteExpense,
}) => {
  const [activeTab, setActiveTab] = useState<'accounts' | 'expenses'>('accounts');
  const [showAccForm, setShowAccForm] = useState(false);
  const [editingAccId, setEditingAccId] = useState<string | undefined>(undefined);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<FinanceAccountType>('bank');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [balance, setBalance] = useState<string>('0');
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeStatus, setChequeStatus] = useState<'open' | 'cleared' | 'bounced'>('open');
  const [dueDate, setDueDate] = useState('');
  const [accNotes, setAccNotes] = useState('');

  // Expense form
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Transport & Freight');
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMode, setExpMode] = useState<SupplierPaymentMode>('Cash');
  const [expAccountId, setExpAccountId] = useState('');
  const [expDate, setExpDate] = useState(getTodayIsoDate());
  const [expRef, setExpRef] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ExpenseCategory>('ALL');
  const [saving, setSaving] = useState(false);

  const summary = useMemo(() => {
    const cashBalance = accounts
      .filter((a) => a.type === 'cash')
      .reduce((s, a) => s + a.balance, 0);
    const bankAndUpi = accounts
      .filter((a) => a.type === 'bank' || a.type === 'upi_card')
      .reduce((s, a) => s + a.balance, 0);
    const openCheques = accounts
      .filter((a) => a.type === 'cheque' && (a.chequeStatus || 'open') === 'open')
      .reduce((s, a) => s + a.balance, 0);
    const loanLiability = accounts
      .filter((a) => a.type === 'loan')
      .reduce((s, a) => s + a.balance, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const salesInflow = invoices
      .filter((i) => i.status !== 'cancelled')
      .reduce((s, i) => s + i.amountPaid, 0);
    const purchaseOutflow = purchaseBills
      .filter((b) => b.docType === 'purchase_bill')
      .reduce((s, b) => s + b.amountPaid, 0);
    return {
      cashBalance,
      bankAndUpi,
      openCheques,
      loanLiability,
      totalExpenses,
      netCashFlow: salesInflow - purchaseOutflow - totalExpenses,
    };
  }, [accounts, expenses, invoices, purchaseBills]);

  const categoryTotals = useMemo(() => {
    const map = new Map<ExpenseCategory, number>();
    for (const exp of expenses) {
      map.set(exp.category, (map.get(exp.category) || 0) + exp.amount);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [expenses]);

  const filteredExpenses = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? expenses
        : expenses.filter((e) => e.category === categoryFilter),
    [expenses, categoryFilter]
  );

  const openEditAccount = (acc: FinanceAccount) => {
    setEditingAccId(acc.id);
    setAccName(acc.name);
    setAccType(acc.type);
    setBankName(acc.bankName);
    setAccountNumber(acc.accountNumber);
    setBalance(String(acc.balance));
    setChequeNumber(acc.chequeNumber || '');
    setChequeStatus(acc.chequeStatus || 'open');
    setDueDate(acc.dueDate || '');
    setAccNotes(acc.notes);
    setShowAccForm(true);
  };

  const resetAccForm = () => {
    setEditingAccId(undefined);
    setAccName('');
    setAccType('bank');
    setBankName('');
    setAccountNumber('');
    setBalance('0');
    setChequeNumber('');
    setChequeStatus('open');
    setDueDate('');
    setAccNotes('');
    setShowAccForm(false);
  };

  const handleSaveAcc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    setSaving(true);
    try {
      await onSaveAccount(
        {
          name: accName.trim(),
          type: accType,
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          balance: clampNumber(Number(balance) || 0, -1000000000, 1000000000),
          chequeNumber: accType === 'cheque' ? chequeNumber.trim() : undefined,
          chequeStatus: accType === 'cheque' ? chequeStatus : undefined,
          dueDate: dueDate || undefined,
          notes: accNotes.trim(),
        },
        editingAccId
      );
      resetAccForm();
    } finally {
      setSaving(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = clampNumber(Number(expAmount) || 0, 0);
    if (!expTitle.trim() || amt <= 0) return;
    setSaving(true);
    try {
      const linked = accounts.find((a) => a.id === expAccountId);
      await onCreateExpense({
        category: expCategory,
        title: expTitle.trim(),
        amount: amt,
        paymentMode: expMode,
        accountId: linked?.id || '',
        accountName: linked?.name || expMode,
        expenseDate: expDate || getTodayIsoDate(),
        referenceNo: expRef.trim(),
        notes: expNotes.trim(),
      });
      setExpTitle('');
      setExpAmount('');
      setExpRef('');
      setExpNotes('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Cash, Bank Accounts, Cheques, Loans & Expenses
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track cash-in-hand, bank/UPI balances, open cheques, loans, and operating expenses for accurate net profit.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportReportTableExcel({
                sheetName: 'Business Expenses',
                filename: 'bilkot-expenses',
                columns: ['Date', 'Category', 'Title', 'Amount', 'Mode', 'Account', 'Reference', 'Notes'],
                rows: expenses.map((e) => [
                  e.expenseDate,
                  e.category,
                  e.title,
                  e.amount,
                  e.paymentMode,
                  e.accountName,
                  e.referenceNo,
                  e.notes,
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Export Expenses
          </button>
          {permissions.canEditFinance && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('accounts');
                setShowAccForm(true);
                setEditingAccId(undefined);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Add Account / Cheque
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Cash-in-Hand</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(summary.cashBalance)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Bank & UPI Accounts</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {formatCurrency(summary.bankAndUpi)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Open Cheques</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatCurrency(summary.openCheques)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Loan Accounts</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {formatCurrency(summary.loanLiability)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">Total Expenses</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(summary.totalExpenses)}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
            activeTab === 'accounts'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Wallet className="h-4 w-4" />
          Cash, Bank, Cheques & Loans ({accounts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('expenses')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
            activeTab === 'expenses'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Receipt className="h-4 w-4" />
          Business Expenses ({expenses.length})
        </button>
      </div>

      {activeTab === 'accounts' ? (
        <div className="space-y-4">
          {showAccForm && permissions.canEditFinance && (
            <form
              onSubmit={handleSaveAcc}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-blue-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-blue-900/50 dark:bg-slate-900"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Account Type
                </label>
                <select
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as FinanceAccountType)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="cash">Cash-in-Hand</option>
                  <option value="bank">Bank Account</option>
                  <option value="upi_card">UPI / Card Account</option>
                  <option value="cheque">Open Cheque</option>
                  <option value="loan">Loan Account</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Account / Drawer Name *
                </label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="e.g. Shop Cash Drawer / SBI Current"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Bank / Lender Name
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. State Bank of India"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Current Balance / Amount (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Account # / UPI ID
                </label>
                <input
                  type="text"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Last 4 digits or UPI handle"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              {accType === 'cheque' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Cheque Number
                    </label>
                    <input
                      type="text"
                      value={chequeNumber}
                      onChange={(e) => setChequeNumber(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Cheque Status
                    </label>
                    <select
                      value={chequeStatus}
                      onChange={(e) => setChequeStatus(e.target.value as 'open' | 'cleared' | 'bounced')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="open">Open / Pending</option>
                      <option value="cleared">Cleared</option>
                      <option value="bounced">Bounced</option>
                    </select>
                  </div>
                </>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Due / Maturity Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  value={accNotes}
                  onChange={(e) => setAccNotes(e.target.value)}
                  placeholder="EMI notes, branch, holder details..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="flex items-end justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={resetAccForm}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {editingAccId ? 'Update Account' : 'Save Account'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {accounts.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                Add your Cash Drawer, Bank Accounts, UPI terminals, Open Cheques, or Loan Accounts to track live balances.
              </div>
            ) : (
              accounts.map((acc) => {
                const meta = ACCOUNT_TYPE_META[acc.type];
                const Icon = meta.icon;
                return (
                  <div
                    key={acc.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{acc.name}</h3>
                            <p className="text-xs text-slate-500">
                              {meta.label} {acc.bankName ? `• ${acc.bankName}` : ''}
                            </p>
                          </div>
                        </div>
                        {acc.type === 'cheque' && (
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                              acc.chequeStatus === 'cleared'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : acc.chequeStatus === 'bounced'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                            }`}
                          >
                            {acc.chequeStatus || 'open'}
                          </span>
                        )}
                      </div>
                      <p className="mt-4 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(acc.balance)}
                      </p>
                      <div className="mt-2 space-y-0.5 text-xs text-slate-500">
                        {acc.accountNumber && <p>Ref / A/c: {acc.accountNumber}</p>}
                        {acc.chequeNumber && <p>Cheque #: {acc.chequeNumber}</p>}
                        {acc.dueDate && <p>Due Date: {acc.dueDate}</p>}
                        {acc.notes && <p className="truncate">{acc.notes}</p>}
                      </div>
                    </div>
                    {permissions.canEditFinance && (
                      <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => openEditAccount(acc)}
                          className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          Edit / Adjust
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAccount(acc)}
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Add Expense Form */}
          {permissions.canEditFinance && (
            <form
              onSubmit={handleAddExpense}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Record Business Expense</h2>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Category
                </label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Expense Description *
                </label>
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="e.g. Godown monthly rent / Tractor freight"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="any"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Date
                  </label>
                  <input
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Payment Mode
                  </label>
                  <select
                    value={expMode}
                    onChange={(e) => setExpMode(e.target.value as SupplierPaymentMode)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Deduct From Account
                  </label>
                  <select
                    value={expAccountId}
                    onChange={(e) => setExpAccountId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">-- No Linked Account --</option>
                    {accounts
                      .filter((a) => a.type !== 'loan')
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({formatCurrency(a.balance)})
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Bill / Voucher Reference
                </label>
                <input
                  type="text"
                  value={expRef}
                  onChange={(e) => setExpRef(e.target.value)}
                  placeholder="Optional receipt #"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                  placeholder="Additional remarks..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Recording...' : 'Save Expense'}
              </button>
            </form>
          )}

          {/* Expense Ledger & Category Breakdown */}
          <div className="space-y-4 lg:col-span-2">
            {categoryTotals.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Expense Breakdown by Category
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {categoryTotals.map(([cat, total]) => (
                    <div
                      key={cat}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <p className="truncate text-xs text-slate-500">{cat}</p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(total)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Expense Register</h3>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ExpenseCategory)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="ALL">All Categories</option>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-950/60">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Category & Title</th>
                      <th className="px-4 py-2.5">Account / Mode</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredExpenses.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          No expenses recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredExpenses.map((exp) => (
                        <tr key={exp.id}>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{exp.expenseDate}</td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white">{exp.title}</p>
                            <p className="text-[11px] text-slate-500">{exp.category}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {exp.accountName || exp.paymentMode}
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums text-rose-600 dark:text-rose-400">
                            {formatCurrency(exp.amount)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {permissions.canEditFinance && (
                              <button
                                type="button"
                                onClick={() => onDeleteExpense(exp)}
                                className="text-rose-500 hover:text-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

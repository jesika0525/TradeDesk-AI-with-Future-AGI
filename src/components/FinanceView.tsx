import { useMemo, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import {
  ClientRecord,
  CurrencyCode,
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  ExpenseRecord,
  InvoiceRecord,
  InvoiceStatus,
  PAYMENT_METHODS,
} from '../types/business';
import {
  exportToCsv,
  formatCurrency,
  formatDateShort,
  invoiceStatusClass,
  invoiceStatusLabel,
  nextRefNumber,
  offsetDateISO,
  todayISO,
} from '../lib/format';
import {
  createExpense,
  createInvoice,
  deleteExpense,
  deleteInvoice,
  recordInvoicePayment,
  updateInvoiceStatus,
} from '../lib/dataService';
import { Modal } from './Modal';

interface FinanceViewProps {
  invoices: InvoiceRecord[];
  expenses: ExpenseRecord[];
  clients: ClientRecord[];
  currency: CurrencyCode;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function FinanceView({
  invoices,
  expenses,
  clients,
  currency,
  onRefresh,
  onToast,
}: FinanceViewProps) {
  const [tab, setTab] = useState<'invoices' | 'expenses'>('invoices');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [busy, setBusy] = useState(false);

  // Invoice create modal
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invClientId, setInvClientId] = useState('');
  const [invClientName, setInvClientName] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invDueDate, setInvDueDate] = useState(offsetDateISO(14));
  const [invStatus, setInvStatus] = useState<'draft' | 'sent'>('sent');
  const [invNotes, setInvNotes] = useState('');

  // Payment modal
  const [payInvoice, setPayInvoice] = useState<InvoiceRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<string>(PAYMENT_METHODS[0]);

  // Expense create modal
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expDesc, setExpDesc] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('Operations');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayISO());
  const [expNotes, setExpNotes] = useState('');

  const summary = useMemo(() => {
    const collected = invoices.reduce((s, i) => s + i.amountPaid, 0);
    const outstanding = invoices
      .filter((i) => i.status !== 'paid' && i.status !== 'draft')
      .reduce((s, i) => s + Math.max(0, i.amount - i.amountPaid), 0);
    const overdue = invoices
      .filter((i) => i.status === 'overdue')
      .reduce((s, i) => s + Math.max(0, i.amount - i.amountPaid), 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    return { collected, outstanding, overdue, totalExpenses, net: collected - totalExpenses };
  }, [invoices, expenses]);

  const visibleInvoices = useMemo(
    () => invoices.filter((i) => statusFilter === 'all' || i.status === statusFilter),
    [invoices, statusFilter],
  );

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = clients.find((c) => c.id === invClientId);
    const name = chosen ? chosen.name : invClientName.trim();
    const amt = Number(invAmount);
    if (!name || !Number.isFinite(amt) || amt <= 0) {
      onToast('error', 'Enter a client name and valid invoice amount.');
      return;
    }
    setBusy(true);
    try {
      const invNumber = nextRefNumber('INV', invoices.map((i) => i.invoiceNumber));
      await createInvoice({
        invoiceNumber: invNumber,
        orderId: '',
        clientId: chosen?.id || '',
        clientName: name,
        amount: amt,
        amountPaid: 0,
        status: invStatus,
        issueDate: todayISO(),
        dueDate: invDueDate,
        paymentMethod: '',
        notes: invNotes,
      });
      await onRefresh();
      setInvoiceModalOpen(false);
      setInvClientId('');
      setInvClientName('');
      setInvAmount('');
      setInvNotes('');
      onToast('success', `Invoice ${invNumber} created.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to create invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onToast('error', 'Enter a positive payment amount.');
      return;
    }
    setBusy(true);
    try {
      await recordInvoicePayment(payInvoice, amt, payMethod);
      await onRefresh();
      setPayInvoice(null);
      onToast('success', `Payment recorded on ${payInvoice.invoiceNumber}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!expDesc.trim() || !expVendor.trim() || !Number.isFinite(amt) || amt <= 0) {
      onToast('error', 'Provide description, vendor, and valid amount.');
      return;
    }
    setBusy(true);
    try {
      await createExpense({
        description: expDesc,
        vendor: expVendor,
        category: expCategory,
        amount: amt,
        date: expDate,
        notes: expNotes,
      });
      await onRefresh();
      setExpenseModalOpen(false);
      setExpDesc('');
      setExpVendor('');
      setExpAmount('');
      setExpNotes('');
      onToast('success', 'Expense logged.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to log expense.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (tab === 'invoices') {
      exportToCsv(
        'tradedesk-invoices.csv',
        ['Invoice', 'Client', 'Status', 'Issue Date', 'Due Date', 'Amount', 'Paid', 'Balance'],
        invoices.map((i) => [
          i.invoiceNumber,
          i.clientName,
          i.status,
          i.issueDate,
          i.dueDate,
          i.amount.toFixed(2),
          i.amountPaid.toFixed(2),
          Math.max(0, i.amount - i.amountPaid).toFixed(2),
        ]),
      );
    } else {
      exportToCsv(
        'tradedesk-expenses.csv',
        ['Date', 'Description', 'Vendor', 'Category', 'Amount'],
        expenses.map((e) => [e.date, e.description, e.vendor, e.category, e.amount.toFixed(2)]),
      );
    }
    onToast('success', `Exported ${tab} CSV.`);
  };

  return (
    <div className="space-y-6">
      {/* Financial Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Collected</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-emerald-400">
            {formatCurrency(summary.collected, currency)}
          </p>
        </div>
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Outstanding</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-slate-100">
            {formatCurrency(summary.outstanding, currency)}
          </p>
        </div>
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Expenses</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-slate-200">
            {formatCurrency(summary.totalExpenses, currency)}
          </p>
        </div>
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Net Profit</p>
          <p
            className={`text-xl font-semibold font-mono tabular-nums ${
              summary.net >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {formatCurrency(summary.net, currency)}
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#101622] border border-[#1F293D] rounded-lg">
            <button
              onClick={() => setTab('invoices')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'invoices' ? 'bg-[#1A2436] text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Invoices &amp; Payments
            </button>
            <button
              onClick={() => setTab('expenses')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'expenses' ? 'bg-[#1A2436] text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Expenses
            </button>
          </div>
          {tab === 'invoices' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | InvoiceStatus)}
              className="px-3 py-2 text-xs bg-[#101622] border border-[#1F293D] rounded-lg text-slate-300 focus:outline-none focus:border-emerald-500"
              aria-label="Filter invoices by status"
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="overdue">Overdue</option>
              <option value="paid">Paid</option>
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#101622] border border-[#1F293D] text-slate-300 hover:text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={() => (tab === 'invoices' ? setInvoiceModalOpen(true) : setExpenseModalOpen(true))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {tab === 'invoices' ? 'New Invoice' : 'Log Expense'}
          </button>
        </div>
      </div>

      {/* Invoices Table */}
      {tab === 'invoices' ? (
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl overflow-hidden">
          {visibleInvoices.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500">
              No invoices match the selected filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#1F293D] text-xs text-slate-500">
                    <th className="text-left font-medium px-6 py-3">Invoice</th>
                    <th className="text-left font-medium px-4 py-3">Client</th>
                    <th className="text-left font-medium px-4 py-3">Due</th>
                    <th className="text-left font-medium px-4 py-3">Status</th>
                    <th className="text-right font-medium px-4 py-3">Amount</th>
                    <th className="text-right font-medium px-4 py-3">Balance</th>
                    <th className="text-right font-medium px-6 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F293D]/60">
                  {visibleInvoices.map((inv) => {
                    const balance = Math.max(0, inv.amount - inv.amountPaid);
                    return (
                      <tr key={inv.id} className="hover:bg-[#151D2C] transition-colors">
                        <td className="px-6 py-3 font-mono text-xs text-slate-100 whitespace-nowrap">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-4 py-3 text-slate-200 whitespace-nowrap">{inv.clientName}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                          {formatDateShort(inv.dueDate)}
                        </td>
                        <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${invoiceStatusClass(inv.status)}`}>
                          {invoiceStatusLabel(inv.status)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {formatCurrency(inv.amount, currency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                          {formatCurrency(balance, currency)}
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {inv.status !== 'paid' && (
                              <button
                                onClick={() => {
                                  setPayInvoice(inv);
                                  setPayAmount(balance.toFixed(2));
                                }}
                                className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                              >
                                Record Payment
                              </button>
                            )}
                            {inv.status === 'draft' && (
                              <button
                                onClick={async () => {
                                  await updateInvoiceStatus(inv.id, 'sent');
                                  await onRefresh();
                                  onToast('success', `${inv.invoiceNumber} marked as sent.`);
                                }}
                                className="text-xs text-slate-400 hover:text-slate-100 cursor-pointer"
                              >
                                Mark Sent
                              </button>
                            )}
                            <button
                              onClick={async () => {
                                await deleteInvoice(inv.id);
                                await onRefresh();
                                onToast('success', `Deleted ${inv.invoiceNumber}.`);
                              }}
                              aria-label={`Delete ${inv.invoiceNumber}`}
                              className="p-1 text-slate-500 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Expenses Table */
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl overflow-hidden">
          {expenses.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500">
              No expenses recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#1F293D] text-xs text-slate-500">
                    <th className="text-left font-medium px-6 py-3">Date</th>
                    <th className="text-left font-medium px-4 py-3">Description</th>
                    <th className="text-left font-medium px-4 py-3">Vendor</th>
                    <th className="text-left font-medium px-4 py-3">Category</th>
                    <th className="text-right font-medium px-4 py-3">Amount</th>
                    <th className="text-right font-medium px-6 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F293D]/60">
                  {expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[#151D2C] transition-colors">
                      <td className="px-6 py-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                        {formatDateShort(exp.date)}
                      </td>
                      <td className="px-4 py-3 text-slate-200">{exp.description}</td>
                      <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{exp.vendor}</td>
                      <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">{exp.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                        {formatCurrency(exp.amount, currency)}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <button
                          onClick={async () => {
                            await deleteExpense(exp.id);
                            await onRefresh();
                            onToast('success', 'Expense deleted.');
                          }}
                          aria-label={`Delete ${exp.description}`}
                          className="p-1 text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* New Invoice Modal */}
      <Modal
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        title="New Invoice"
        subtitle="Bill a client directly or track an upcoming receivable."
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Client</label>
            <select
              value={invClientId}
              onChange={(e) => setInvClientId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              <option value="">Enter client name manually</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.company ? `· ${c.company}` : ''}
                </option>
              ))}
            </select>
          </div>
          {!invClientId && (
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Client Name</label>
              <input
                type="text"
                value={invClientName}
                onChange={(e) => setInvClientName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Amount</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={invAmount}
                onChange={(e) => setInvAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Due Date</label>
              <input
                type="date"
                value={invDueDate}
                onChange={(e) => setInvDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Initial Status</label>
            <select
              value={invStatus}
              onChange={(e) => setInvStatus(e.target.value as 'draft' | 'sent')}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              <option value="sent">Sent</option>
              <option value="draft">Draft</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Notes</label>
            <textarea
              rows={2}
              value={invNotes}
              onChange={(e) => setInvNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setInvoiceModalOpen(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-slate-100 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Saving...' : 'Create Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={payInvoice ? `Record Payment · ${payInvoice.invoiceNumber}` : ''}
        subtitle={payInvoice ? `Client: ${payInvoice.clientName}` : ''}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Payment Amount</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Payment Method</label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setPayInvoice(null)} className="px-4 py-2 text-sm text-slate-400 hover:text-slate-100 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Recording...' : 'Apply Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Expense Modal */}
      <Modal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Log Expense"
        subtitle="Record operating, supply, or contractor expenses."
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Description</label>
            <input
              type="text"
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="e.g. Packaging material restock"
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Vendor</label>
              <input
                type="text"
                required
                value={expVendor}
                onChange={(e) => setExpVendor(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Category</label>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Amount</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Date</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Notes</label>
            <textarea
              rows={2}
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setExpenseModalOpen(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-slate-100 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Logging...' : 'Log Expense'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

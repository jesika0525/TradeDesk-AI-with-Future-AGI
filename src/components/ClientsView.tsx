import { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  ClientRecord,
  CurrencyCode,
  InvoiceRecord,
  OrderRecord,
} from '../types/business';
import {
  formatCurrency,
  formatDateShort,
  invoiceStatusClass,
  invoiceStatusLabel,
  orderStatusClass,
  orderStatusLabel,
} from '../lib/format';
import { createClient, deleteClient, updateClient } from '../lib/dataService';
import { Drawer, Modal } from './Modal';

interface ClientsViewProps {
  clients: ClientRecord[];
  orders: OrderRecord[];
  invoices: InvoiceRecord[];
  currency: CurrencyCode;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function ClientsView({
  clients,
  orders,
  invoices,
  currency,
  onRefresh,
  onToast,
}: ClientsViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClientRecord | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (c: ClientRecord) => {
    setEditing(c);
    setName(c.name);
    setCompany(c.company);
    setEmail(c.email);
    setPhone(c.phone);
    setNotes(c.notes);
    setModalOpen(true);
  };

  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.company.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q)
        );
      })
      .map((c) => {
        const linkedOrders = orders.filter(
          (o) => o.clientId === c.id || o.clientName.toLowerCase() === c.name.toLowerCase(),
        );
        const linkedInvoices = invoices.filter(
          (i) => i.clientId === c.id || i.clientName.toLowerCase() === c.name.toLowerCase(),
        );
        const lifetimeValue = linkedOrders
          .filter((o) => o.status !== 'cancelled')
          .reduce((s, o) => s + o.total, 0);
        const openBalance = linkedInvoices
          .filter((i) => i.status !== 'paid' && i.status !== 'draft')
          .reduce((s, i) => s + Math.max(0, i.amount - i.amountPaid), 0);
        return { client: c, linkedOrders, linkedInvoices, lifetimeValue, openBalance };
      });
  }, [clients, orders, invoices, search]);

  const selected = enriched.find((e) => e.client.id === selectedId) || null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onToast('error', 'Client name is required.');
      return;
    }
    setBusy(true);
    try {
      const payload = { name, company, email, phone, notes };
      if (editing) {
        await updateClient(editing.id, payload);
        onToast('success', `Updated ${name}.`);
      } else {
        await createClient(payload);
        onToast('success', `Added ${name}.`);
      }
      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save client.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients or companies..."
            className="pl-9 pr-3 py-2 text-sm bg-[#101622] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-64"
          />
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Client
        </button>
      </div>

      <div className="bg-[#101622] border border-[#1F293D] rounded-xl overflow-hidden">
        {enriched.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-500">
            No clients yet. Add your first customer account to link orders and invoices.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1F293D] text-xs text-slate-500">
                  <th className="text-left font-medium px-6 py-3">Client</th>
                  <th className="text-left font-medium px-4 py-3">Contact</th>
                  <th className="text-right font-medium px-4 py-3">Orders</th>
                  <th className="text-right font-medium px-4 py-3">Lifetime Value</th>
                  <th className="text-right font-medium px-4 py-3">Open Balance</th>
                  <th className="text-right font-medium px-6 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]/60">
                {enriched.map(({ client, linkedOrders, lifetimeValue, openBalance }) => (
                  <tr
                    key={client.id}
                    onClick={() => setSelectedId(client.id)}
                    className="hover:bg-[#151D2C] transition-colors cursor-pointer"
                  >
                    <td className="px-6 py-3">
                      <p className="text-slate-100 font-medium">{client.name}</p>
                      {client.company && <p className="text-xs text-slate-500">{client.company}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      <p>{client.email || '—'}</p>
                      {client.phone && <p className="font-mono text-slate-500">{client.phone}</p>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                      {linkedOrders.length}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100">
                      {formatCurrency(lifetimeValue, currency)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums ${
                        openBalance > 0 ? 'text-amber-400' : 'text-slate-500'
                      }`}
                    >
                      {formatCurrency(openBalance, currency)}
                    </td>
                    <td
                      className="px-6 py-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => openEdit(client)}
                        className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                        aria-label={`Edit ${client.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          await deleteClient(client.id);
                          if (selectedId === client.id) setSelectedId(null);
                          await onRefresh();
                          onToast('success', `Removed ${client.name}.`);
                        }}
                        className="p-1.5 text-slate-500 hover:text-red-400 cursor-pointer"
                        aria-label={`Delete ${client.name}`}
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

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Client'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Company</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Account Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-slate-100 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Client'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Client Detail Drawer */}
      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        title={selected ? selected.client.name : ''}
        subtitle={selected ? [selected.client.company, selected.client.email].filter(Boolean).join(' · ') : ''}
      >
        {selected && (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-2 gap-4 pb-4 border-b border-[#1F293D]">
              <div>
                <p className="text-xs text-slate-500">Lifetime value</p>
                <p className="text-lg font-mono tabular-nums font-semibold text-slate-100">
                  {formatCurrency(selected.lifetimeValue, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Open balance</p>
                <p className={`text-lg font-mono tabular-nums font-semibold ${selected.openBalance > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {formatCurrency(selected.openBalance, currency)}
                </p>
              </div>
            </div>

            {selected.client.notes && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-400">Notes</p>
                <p className="text-sm text-slate-300 leading-relaxed">{selected.client.notes}</p>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-400">Orders ({selected.linkedOrders.length})</p>
              <div className="divide-y divide-[#1F293D]/60 border-t border-b border-[#1F293D]">
                {selected.linkedOrders.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No linked orders.</p>
                ) : (
                  selected.linkedOrders.map((o) => (
                    <div key={o.id} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-mono text-xs text-slate-200">{o.orderNumber}</p>
                        <p className="text-xs text-slate-500">{formatDateShort(o.orderDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono tabular-nums text-slate-100">{formatCurrency(o.total, currency)}</p>
                        <p className={`text-xs ${orderStatusClass(o.status)}`}>{orderStatusLabel(o.status)}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-400">Invoices ({selected.linkedInvoices.length})</p>
              <div className="divide-y divide-[#1F293D]/60 border-t border-b border-[#1F293D]">
                {selected.linkedInvoices.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No linked invoices.</p>
                ) : (
                  selected.linkedInvoices.map((inv) => (
                    <div key={inv.id} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-mono text-xs text-slate-200">{inv.invoiceNumber}</p>
                        <p className="text-xs text-slate-500">Due {formatDateShort(inv.dueDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono tabular-nums text-slate-100">{formatCurrency(inv.amount, currency)}</p>
                        <p className={`text-xs ${invoiceStatusClass(inv.status)}`}>{invoiceStatusLabel(inv.status)}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Plus, Search, Trash2, FileText } from 'lucide-react';
import {
  CatalogItemRecord,
  ClientRecord,
  CurrencyCode,
  ItemType,
  OrderLineItem,
  OrderRecord,
  OrderStatus,
  OrderType,
} from '../types/business';
import {
  formatCurrency,
  formatDateShort,
  nextRefNumber,
  offsetDateISO,
  orderStatusClass,
  orderStatusLabel,
  todayISO,
} from '../lib/format';
import {
  createInvoice,
  createOrder,
  deleteOrder,
  updateOrderStatus,
} from '../lib/dataService';
import { Drawer, Modal } from './Modal';

interface OrdersViewProps {
  orders: OrderRecord[];
  clients: ClientRecord[];
  catalog: CatalogItemRecord[];
  existingInvoiceNumbers: string[];
  currency: CurrencyCode;
  createOpen: boolean;
  onCreateOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function OrdersView({
  orders,
  clients,
  catalog,
  existingInvoiceNumbers,
  currency,
  createOpen,
  onCreateOpenChange,
  onRefresh,
  onToast,
}: OrdersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | OrderType>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Create form state
  const [clientId, setClientId] = useState('');
  const [customClientName, setCustomClientName] = useState('');
  const [dueDate, setDueDate] = useState(offsetDateISO(7));
  const [taxAmount, setTaxAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<OrderLineItem[]>([
    { name: '', type: 'product', quantity: 1, unitPrice: 0 },
  ]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (typeFilter !== 'all' && o.orderType !== typeFilter) return false;
      if (q) {
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.clientName.toLowerCase().includes(q) ||
          o.lineItems.some((li) => li.name.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [orders, search, statusFilter, typeFilter]);

  const computedSubtotal = useMemo(
    () => lines.reduce((sum, li) => sum + (Number(li.quantity) || 0) * (Number(li.unitPrice) || 0), 0),
    [lines],
  );

  const resetForm = () => {
    setClientId('');
    setCustomClientName('');
    setDueDate(offsetDateISO(7));
    setTaxAmount('0');
    setNotes('');
    setLines([{ name: '', type: 'product', quantity: 1, unitPrice: 0 }]);
  };

  const handleSelectCatalog = (idx: number, catalogItemId: string) => {
    const item = catalog.find((c) => c.id === catalogItemId);
    setLines((prev) =>
      prev.map((li, i) =>
        i === idx
          ? item
            ? {
                catalogItemId: item.id,
                name: item.name,
                type: item.type,
                quantity: li.quantity || 1,
                unitPrice: item.unitPrice,
              }
            : { name: '', type: li.type, quantity: li.quantity || 1, unitPrice: 0 }
          : li,
      ),
    );
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenClient = clients.find((c) => c.id === clientId);
    const clientName = chosenClient ? chosenClient.name : customClientName.trim();
    if (!clientName) {
      onToast('error', 'Please select or enter a client name.');
      return;
    }
    const validLines = lines.filter((l) => l.name.trim().length > 0 && l.quantity > 0);
    if (validLines.length === 0) {
      onToast('error', 'Add at least one product or service line item.');
      return;
    }

    const hasProduct = validLines.some((l) => l.type === 'product');
    const hasService = validLines.some((l) => l.type === 'service');
    const orderType: OrderType = hasProduct && hasService ? 'hybrid' : hasService ? 'service' : 'product';

    setBusy(true);
    try {
      const orderNumber = nextRefNumber('ORD', orders.map((o) => o.orderNumber));
      await createOrder({
        orderNumber,
        clientId: chosenClient?.id || '',
        clientName,
        orderType,
        lineItems: validLines,
        taxAmount: Number(taxAmount) || 0,
        status: 'pending',
        dueDate,
        orderDate: todayISO(),
        notes,
      });
      await onRefresh();
      resetForm();
      onCreateOpenChange(false);
      onToast('success', `Order ${orderNumber} created.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not create order.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (order: OrderRecord, status: OrderStatus, deduct: boolean) => {
    setBusy(true);
    try {
      await updateOrderStatus(order, status, deduct, catalog);
      await onRefresh();
      onToast(
        'success',
        deduct
          ? `Order ${order.orderNumber} fulfilled and product stock deducted.`
          : `Order ${order.orderNumber} marked ${orderStatusLabel(status)}.`,
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update order.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateInvoice = async (order: OrderRecord) => {
    setBusy(true);
    try {
      const invNum = nextRefNumber('INV', existingInvoiceNumbers);
      await createInvoice({
        invoiceNumber: invNum,
        orderId: order.id,
        clientId: order.clientId,
        clientName: order.clientName,
        amount: order.total,
        amountPaid: 0,
        status: 'sent',
        issueDate: todayISO(),
        dueDate: offsetDateISO(14),
        paymentMethod: '',
        notes: `Generated from order ${order.orderNumber}.`,
      });
      await onRefresh();
      onToast('success', `Invoice ${invNum} created from ${order.orderNumber}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not create invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (order: OrderRecord) => {
    setBusy(true);
    try {
      await deleteOrder(order.id);
      setSelectedOrderId(null);
      await onRefresh();
      onToast('success', `Deleted order ${order.orderNumber}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not delete order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search orders or clients..."
              className="pl-9 pr-3 py-2 text-sm bg-[#101622] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-64"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#101622] border border-[#1F293D] rounded-lg">
            {(['all', 'pending', 'in_progress', 'fulfilled', 'cancelled'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#1A2436] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {st === 'all' ? 'All' : orderStatusLabel(st)}
              </button>
            ))}
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | OrderType)}
            className="px-3 py-2 text-xs bg-[#101622] border border-[#1F293D] rounded-lg text-slate-300 focus:outline-none focus:border-emerald-500"
            aria-label="Filter by order type"
          >
            <option value="all">All types</option>
            <option value="product">Products</option>
            <option value="service">Services</option>
            <option value="hybrid">Hybrid</option>
          </select>
        </div>

        <button
          onClick={() => onCreateOpenChange(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Order
        </button>
      </div>

      {/* Table */}
      <div className="bg-[#101622] border border-[#1F293D] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-sm text-slate-300">No matching orders found.</p>
            <p className="text-xs text-slate-500">
              Adjust your filters or create a new product, service, or hybrid order.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1F293D] text-xs text-slate-500">
                  <th className="text-left font-medium px-6 py-3">Reference</th>
                  <th className="text-left font-medium px-4 py-3">Client</th>
                  <th className="text-left font-medium px-4 py-3">Type</th>
                  <th className="text-left font-medium px-4 py-3">Items</th>
                  <th className="text-left font-medium px-4 py-3">Due Date</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-6 py-3">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]/60">
                {filtered.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedOrderId(o.id)}
                    className="hover:bg-[#151D2C] transition-colors cursor-pointer"
                  >
                    <td className="px-6 py-3 font-mono text-xs text-slate-100 whitespace-nowrap">
                      {o.orderNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-200 whitespace-nowrap">{o.clientName}</td>
                    <td className="px-4 py-3 text-xs text-slate-400 capitalize whitespace-nowrap">
                      {o.orderType}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
                      {o.lineItems.length}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-400 whitespace-nowrap">
                      {formatDateShort(o.dueDate)}
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${orderStatusClass(o.status)}`}>
                      {orderStatusLabel(o.status)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                      {formatCurrency(o.total, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Order Modal */}
      <Modal
        open={createOpen}
        onClose={() => onCreateOpenChange(false)}
        title="New Order"
        subtitle="Combine physical products and billable services in a single order."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateOrder} className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Client</label>
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Enter new / walk-in client</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.company ? `· ${c.company}` : ''}
                  </option>
                ))}
              </select>
            </div>
            {!clientId && (
              <div className="space-y-1.5">
                <label className="text-xs text-slate-400">Client Name</label>
                <input
                  type="text"
                  value={customClientName}
                  onChange={(e) => setCustomClientName(e.target.value)}
                  placeholder="e.g. Jordan Mercer"
                  className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 font-mono focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { name: '', type: 'service', quantity: 1, unitPrice: 0 },
                  ])
                }
                className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                + Add line item
              </button>
            </div>

            <div className="space-y-3">
              {lines.map((li, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-end pb-3 border-b border-[#1F293D]/60"
                >
                  <div className="col-span-12 sm:col-span-5 space-y-1">
                    {catalog.length > 0 && (
                      <select
                        value={li.catalogItemId || ''}
                        onChange={(e) => handleSelectCatalog(idx, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-[#090D14] border border-[#1F293D] rounded-md text-slate-400 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="">Custom item...</option>
                        {catalog.map((c) => (
                          <option key={c.id} value={c.id}>
                            [{c.type}] {c.name} — {formatCurrency(c.unitPrice, currency)}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={li.name}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                        )
                      }
                      placeholder="Item or service description"
                      className="w-full px-2.5 py-1.5 text-sm bg-[#090D14] border border-[#1F293D] rounded-md text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <select
                      value={li.type}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, type: e.target.value as ItemType } : row,
                          ),
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#090D14] border border-[#1F293D] rounded-md text-slate-200 focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="product">Product</option>
                      <option value="service">Service</option>
                    </select>
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      value={li.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: Number(e.target.value) } : row,
                          ),
                        )
                      }
                      aria-label="Quantity"
                      className="w-full px-2 py-1.5 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-md text-slate-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={li.unitPrice}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, unitPrice: Number(e.target.value) } : row,
                          ),
                        )
                      }
                      aria-label="Unit price"
                      className="w-full px-2 py-1.5 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-md text-slate-100 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-slate-500 hover:text-red-400 cursor-pointer"
                        aria-label="Remove line item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Tax Amount (optional)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={taxAmount}
                onChange={(e) => setTaxAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="text-right space-y-0.5">
              <p className="text-xs text-slate-500">Order Total</p>
              <p className="text-xl font-semibold font-mono tabular-nums text-emerald-400">
                {formatCurrency(computedSubtotal + (Number(taxAmount) || 0), currency)}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery instructions or scope notes..."
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => onCreateOpenChange(false)}
              className="px-4 py-2 text-sm text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy ? 'Creating...' : 'Create Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Detail Drawer */}
      <Drawer
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
        title={selectedOrder ? `${selectedOrder.orderNumber} · ${selectedOrder.clientName}` : ''}
        subtitle={
          selectedOrder
            ? `${selectedOrder.orderType.toUpperCase()} · Ordered ${formatDateShort(selectedOrder.orderDate)} · Due ${formatDateShort(selectedOrder.dueDate)}`
            : ''
        }
      >
        {selectedOrder && (
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#1F293D] pb-4">
              <div>
                <p className="text-xs text-slate-500">Current status</p>
                <p className={`text-sm font-semibold mt-0.5 ${orderStatusClass(selectedOrder.status)}`}>
                  {orderStatusLabel(selectedOrder.status)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Total value</p>
                <p className="text-xl font-mono tabular-nums font-semibold text-slate-100">
                  {formatCurrency(selectedOrder.total, currency)}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-slate-400">Line Items</p>
              <div className="divide-y divide-[#1F293D]/60 border-t border-b border-[#1F293D]">
                {selectedOrder.lineItems.map((li, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                    <div className="min-w-0">
                      <p className="text-slate-200 truncate">{li.name}</p>
                      <p className="text-xs text-slate-500 capitalize">
                        {li.type} · {li.quantity} × {formatCurrency(li.unitPrice, currency)}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-slate-100 shrink-0">
                      {formatCurrency(li.quantity * li.unitPrice, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {selectedOrder.notes && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-400">Notes</p>
                <p className="text-sm text-slate-300 leading-relaxed">{selectedOrder.notes}</p>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-400">Update Status</p>
              <div className="grid grid-cols-2 gap-2">
                {(['pending', 'in_progress', 'fulfilled', 'cancelled'] as OrderStatus[]).map((st) => {
                  const hasCatalogProducts = selectedOrder.lineItems.some(
                    (li) => li.type === 'product' && li.catalogItemId,
                  );
                  const shouldDeduct =
                    st === 'fulfilled' && hasCatalogProducts && !selectedOrder.inventoryDeducted;
                  return (
                    <button
                      key={st}
                      disabled={busy || selectedOrder.status === st}
                      onClick={() => handleStatusChange(selectedOrder, st, shouldDeduct)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                        selectedOrder.status === st
                          ? 'bg-[#1A2436] border-[#2C3A54] text-slate-100'
                          : 'bg-[#090D14] border-[#1F293D] text-slate-300 hover:border-emerald-500/60'
                      }`}
                    >
                      {shouldDeduct ? 'Fulfill & Deduct Stock' : orderStatusLabel(st)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#1F293D]">
              <button
                disabled={busy}
                onClick={() => handleGenerateInvoice(selectedOrder)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                Create Invoice
              </button>
              <button
                disabled={busy}
                onClick={() => handleDelete(selectedOrder)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Minus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  BillingUnit,
  CatalogItemRecord,
  CurrencyCode,
  ItemType,
} from '../types/business';
import { formatCurrency } from '../lib/format';
import {
  adjustCatalogStock,
  createCatalogItem,
  deleteCatalogItem,
  updateCatalogItem,
} from '../lib/dataService';
import { Modal } from './Modal';

const SHOWCASE_IMAGE = '/src/assets/images/hybrid_studio_showcase_1798281664032.jpg';

interface InventoryViewProps {
  catalog: CatalogItemRecord[];
  currency: CurrencyCode;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function InventoryView({ catalog, currency, onRefresh, onToast }: InventoryViewProps) {
  const [filter, setFilter] = useState<'all' | 'product' | 'service' | 'low_stock'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogItemRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [type, setType] = useState<ItemType>('product');
  const [category, setCategory] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [billingUnit, setBillingUnit] = useState<BillingUnit>('unit');
  const [stockQty, setStockQty] = useState('10');
  const [reorderThreshold, setReorderThreshold] = useState('5');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setSku('');
    setType('product');
    setCategory('');
    setUnitPrice('');
    setUnitCost('');
    setBillingUnit('unit');
    setStockQty('10');
    setReorderThreshold('5');
    setModalOpen(true);
  };

  const openEdit = (item: CatalogItemRecord) => {
    setEditing(item);
    setName(item.name);
    setSku(item.sku);
    setType(item.type);
    setCategory(item.category);
    setUnitPrice(String(item.unitPrice));
    setUnitCost(String(item.unitCost));
    setBillingUnit(item.billingUnit);
    setStockQty(String(item.stockQty));
    setReorderThreshold(String(item.reorderThreshold));
    setModalOpen(true);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (filter === 'product' && item.type !== 'product') return false;
      if (filter === 'service' && item.type !== 'service') return false;
      if (filter === 'low_stock' && !(item.type === 'product' && item.stockQty <= item.reorderThreshold)) {
        return false;
      }
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [catalog, filter, search]);

  const metrics = useMemo(() => {
    const products = catalog.filter((c) => c.type === 'product');
    const services = catalog.filter((c) => c.type === 'service');
    const lowStock = products.filter((p) => p.stockQty <= p.reorderThreshold).length;
    const stockValue = products.reduce((s, p) => s + p.stockQty * p.unitCost, 0);
    return { productCount: products.length, serviceCount: services.length, lowStock, stockValue };
  }, [catalog]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sku.trim()) {
      onToast('error', 'Name and SKU/code are required.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name,
        sku,
        type,
        category,
        unitPrice: Number(unitPrice) || 0,
        unitCost: Number(unitCost) || 0,
        billingUnit,
        stockQty: Number(stockQty) || 0,
        reorderThreshold: Number(reorderThreshold) || 0,
      };
      if (editing) {
        await updateCatalogItem(editing.id, payload);
        onToast('success', `Updated ${name}.`);
      } else {
        await createCatalogItem(payload);
        onToast('success', `Added ${name} to catalog.`);
      }
      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save catalog item.');
    } finally {
      setBusy(false);
    }
  };

  const handleStockDelta = async (item: CatalogItemRecord, delta: number) => {
    try {
      await adjustCatalogStock(item.id, item.stockQty + delta);
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Stock update failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Hybrid Catalog Summary Strip */}
      <div className="grid lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 grid sm:grid-cols-3 gap-4">
          <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1 flex flex-col justify-between">
            <p className="text-xs text-slate-400">Physical Products</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
              {metrics.productCount}
            </p>
            <p className="text-xs text-slate-500">
              Stock cost: {formatCurrency(metrics.stockValue, currency)}
            </p>
          </div>
          <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1 flex flex-col justify-between">
            <p className="text-xs text-slate-400">Service Offerings</p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
              {metrics.serviceCount}
            </p>
            <p className="text-xs text-slate-500">Hourly, project &amp; retainer</p>
          </div>
          <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1 flex flex-col justify-between">
            <p className="text-xs text-slate-400">Low Stock Items</p>
            <p
              className={`text-2xl font-semibold font-mono tabular-nums ${
                metrics.lowStock > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {metrics.lowStock}
            </p>
            <p className="text-xs text-slate-500">At or below reorder level</p>
          </div>
        </div>
        <div className="lg:col-span-4 relative rounded-xl overflow-hidden border border-[#1F293D] bg-[#101622] min-h-[116px]">
          {!imgFailed ? (
            <img
              src={SHOWCASE_IMAGE}
              alt="Handcrafted ceramic studio products and brass tools"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#101622] to-[#151D2C]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#090D14]/90 via-[#090D14]/60 to-transparent" />
          <div className="relative z-10 h-full p-5 flex flex-col justify-end">
            <p className="text-xs font-mono text-emerald-400">Unified Catalog</p>
            <p className="text-sm font-medium text-slate-100">
              Track tangible inventory beside billable services.
            </p>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU or name..."
              className="pl-9 pr-3 py-2 text-sm bg-[#101622] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none w-56"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#101622] border border-[#1F293D] rounded-lg">
            {(
              [
                ['all', 'All'],
                ['product', 'Products'],
                ['service', 'Services'],
                ['low_stock', 'Low Stock'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                onClick={() => setFilter(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === val ? 'bg-[#1A2436] text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Offering
        </button>
      </div>

      {/* Table */}
      <div className="bg-[#101622] border border-[#1F293D] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-500">
            No catalog items match your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1F293D] text-xs text-slate-500">
                  <th className="text-left font-medium px-6 py-3">SKU</th>
                  <th className="text-left font-medium px-4 py-3">Name</th>
                  <th className="text-left font-medium px-4 py-3">Type</th>
                  <th className="text-right font-medium px-4 py-3">Price</th>
                  <th className="text-right font-medium px-4 py-3">Margin</th>
                  <th className="text-right font-medium px-4 py-3">Stock</th>
                  <th className="text-right font-medium px-6 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]/60">
                {filtered.map((item) => {
                  const isLow = item.type === 'product' && item.stockQty <= item.reorderThreshold;
                  const marginPct =
                    item.unitPrice > 0
                      ? Math.round(((item.unitPrice - item.unitCost) / item.unitPrice) * 100)
                      : 0;
                  return (
                    <tr key={item.id} className="hover:bg-[#151D2C] transition-colors">
                      <td className="px-6 py-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                        {item.sku}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-100">{item.name}</p>
                        {item.category && <p className="text-xs text-slate-500">{item.category}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400 capitalize whitespace-nowrap">
                        {item.type} · {item.billingUnit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                        {formatCurrency(item.unitPrice, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-emerald-400 whitespace-nowrap">
                        {marginPct}%
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {item.type === 'product' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleStockDelta(item, -1)}
                              className="p-1 text-slate-500 hover:text-slate-100 hover:bg-[#1A2436] rounded cursor-pointer"
                              aria-label={`Decrease stock for ${item.name}`}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span
                              className={`font-mono tabular-nums text-xs min-w-[2.5rem] text-center ${
                                isLow ? 'text-amber-400 font-semibold' : 'text-slate-200'
                              }`}
                            >
                              {item.stockQty}
                            </span>
                            <button
                              onClick={() => handleStockDelta(item, 1)}
                              className="p-1 text-slate-500 hover:text-slate-100 hover:bg-[#1A2436] rounded cursor-pointer"
                              aria-label={`Increase stock for ${item.name}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-600">—</span>
                        )}
                      </td>
                      <td className="px-6 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEdit(item)}
                            className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                            aria-label={`Edit ${item.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              await deleteCatalogItem(item.id);
                              await onRefresh();
                              onToast('success', `Removed ${item.name}.`);
                            }}
                            className="p-1.5 text-slate-500 hover:text-red-400 cursor-pointer"
                            aria-label={`Delete ${item.name}`}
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

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Catalog Offering'}
        subtitle="Add a physical product with stock tracking or a billable service."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Offering Type</label>
              <select
                value={type}
                onChange={(e) => {
                  const next = e.target.value as ItemType;
                  setType(next);
                  setBillingUnit(next === 'product' ? 'unit' : 'hour');
                }}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="product">Physical Product</option>
                <option value="service">Service</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">SKU / Code</label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder={type === 'product' ? 'PRD-201' : 'SRV-301'}
                className="w-full px-3 py-2 text-sm font-mono bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Lighting or Advisory"
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Billing Unit</label>
              <select
                value={billingUnit}
                onChange={(e) => setBillingUnit(e.target.value as BillingUnit)}
                className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="unit">Per Unit</option>
                <option value="hour">Per Hour</option>
                <option value="project">Per Project</option>
                <option value="retainer">Retainer</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Unit Price</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Internal Cost</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {type === 'product' && (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs text-slate-400">Stock Quantity</label>
                <input
                  type="number"
                  min="0"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-slate-400">Reorder Threshold</label>
                <input
                  type="number"
                  min="0"
                  value={reorderThreshold}
                  onChange={(e) => setReorderThreshold(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-slate-100 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Saving...' : editing ? 'Save Changes' : 'Add Offering'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Sparkles, Database, Plus } from 'lucide-react';
import {
  CurrencyCode,
  NavSection,
  WorkspaceData,
} from '../types/business';
import {
  formatCurrency,
  formatDateShort,
  invoiceStatusClass,
  invoiceStatusLabel,
  orderStatusClass,
  orderStatusLabel,
} from '../lib/format';

interface OverviewViewProps {
  data: WorkspaceData;
  currency: CurrencyCode;
  onNavigate: (section: NavSection) => void;
  onOpenNewOrder: () => void;
  onOpenAssistant: () => void;
  onSeedSample: () => Promise<void>;
  seeding: boolean;
}

export function OverviewView({
  data,
  currency,
  onNavigate,
  onOpenNewOrder,
  onOpenAssistant,
  onSeedSample,
  seeding,
}: OverviewViewProps) {
  const isEmpty =
    data.orders.length === 0 &&
    data.invoices.length === 0 &&
    data.catalog.length === 0 &&
    data.clients.length === 0;

  const stats = useMemo(() => {
    const collectedRevenue = data.invoices.reduce((sum, i) => sum + (Number(i.amountPaid) || 0), 0);
    const totalExpenses = data.expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const netProfit = collectedRevenue - totalExpenses;
    const openReceivables = data.invoices
      .filter((i) => i.status !== 'paid' && i.status !== 'draft')
      .reduce((sum, i) => sum + Math.max(0, i.amount - i.amountPaid), 0);
    const overdueCount = data.invoices.filter((i) => i.status === 'overdue').length;
    const openOrders = data.orders.filter(
      (o) => o.status === 'pending' || o.status === 'in_progress',
    ).length;
    const lowStock = data.catalog.filter(
      (c) => c.type === 'product' && c.stockQty <= c.reorderThreshold,
    );
    return { collectedRevenue, totalExpenses, netProfit, openReceivables, overdueCount, openOrders, lowStock };
  }, [data]);

  const cashflowSeries = useMemo(() => {
    const buckets = new Map<string, { label: string; revenue: number; expenses: number; sortKey: string }>();
    const ensureBucket = (dateStr: string) => {
      const key = (dateStr || new Date().toISOString().slice(0, 10)).slice(0, 7);
      if (!buckets.has(key)) {
        const [y, m] = key.split('-');
        const label = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        });
        buckets.set(key, { label, revenue: 0, expenses: 0, sortKey: key });
      }
      return buckets.get(key)!;
    };
    for (const inv of data.invoices) {
      if (inv.amountPaid > 0) ensureBucket(inv.issueDate).revenue += inv.amountPaid;
    }
    for (const exp of data.expenses) {
      ensureBucket(exp.date).expenses += exp.amount;
    }
    return Array.from(buckets.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey)).slice(-6);
  }, [data.invoices, data.expenses]);

  if (isEmpty) {
    return (
      <div className="max-w-3xl mx-auto py-12 px-2">
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-8 sm:p-10 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-mono text-emerald-400">Workspace ready</p>
            <h1 className="text-2xl sm:text-3xl font-semibold text-slate-100 font-display">
              Start running your business from TradeDesk AI
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed max-w-xl">
              Your private cloud workspace is connected and empty. Create your first hybrid order
              or load a realistic sample dataset (clients, products, services, orders, invoices,
              and expenses) to explore every chart and AI co-pilot workflow right away.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            {!data.workspace?.sampleSeeded && (
              <button
                onClick={onSeedSample}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Database className="w-4 h-4" />
                {seeding ? 'Loading sample data...' : 'Load Sample Business Data'}
              </button>
            )}
            <button
              onClick={onOpenNewOrder}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#151D2C] border border-[#2C3A54] text-slate-100 rounded-lg hover:bg-[#1A2436] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create First Order
            </button>
            <button
              onClick={() => onNavigate('inventory')}
              className="px-4 py-2.5 text-sm text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
            >
              Add catalog items
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Collected Revenue</span>
            <span className="font-mono text-slate-500">Paid</span>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {formatCurrency(stats.collectedRevenue, currency)}
          </p>
          <p className="text-xs text-slate-500">
            Net profit:{' '}
            <span className={`font-mono tabular-nums ${stats.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {formatCurrency(stats.netProfit, currency)}
            </span>
          </p>
        </div>

        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Open Receivables</span>
            <span className={stats.overdueCount > 0 ? 'text-red-400' : 'text-slate-500'}>
              {stats.overdueCount > 0 ? `${stats.overdueCount} overdue` : 'Current'}
            </span>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {formatCurrency(stats.openReceivables, currency)}
          </p>
          <button
            onClick={() => onNavigate('finance')}
            className="text-xs text-slate-400 hover:text-emerald-400 inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            Review invoices <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Orders</span>
            <span className="text-slate-500">In pipeline</span>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {stats.openOrders}
          </p>
          <button
            onClick={() => onNavigate('orders')}
            className="text-xs text-slate-400 hover:text-emerald-400 inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            {data.orders.length} total orders <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Low Stock Alerts</span>
            <span className={stats.lowStock.length > 0 ? 'text-amber-400' : 'text-emerald-400'}>
              {stats.lowStock.length > 0 ? 'Needs reorder' : 'Healthy'}
            </span>
          </div>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {stats.lowStock.length}
          </p>
          <button
            onClick={() => onNavigate('inventory')}
            className="text-xs text-slate-400 hover:text-emerald-400 inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            Inspect catalog <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Chart + Co-Pilot Action Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 bg-[#101622] border border-[#1F293D] rounded-xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Cash Flow Trend</h2>
              <p className="text-xs text-slate-400">Collected payments vs. operating expenses</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-emerald-500" />
                Revenue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-slate-500" />
                Expenses
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full">
            {cashflowSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={cashflowSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1F293D" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis
                    stroke="#64748B"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#101622',
                      border: '1px solid #2C3A54',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#F1F5F9',
                    }}
                    formatter={(value: unknown) => formatCurrency(Number(value) || 0, currency)}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#10B981"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#revFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="#64748B"
                    strokeWidth={1.75}
                    fillOpacity={0}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Record payments or expenses to visualize cash flow.
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 bg-[#101622] border border-[#1F293D] rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-400">
              <Sparkles className="w-4 h-4" />
              <span className="text-xs font-medium">AI Business Co-Pilot</span>
            </div>
            <h2 className="text-base font-semibold text-slate-100">
              Delegate routine operations safely
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Ask TradeDesk AI to summarize overdue balances, spot margin shifts, or propose ready-to-approve
              orders, invoices, expenses, and restocks.
            </p>
            <div className="pt-2 space-y-2 border-t border-[#1F293D]">
              <p className="text-xs text-slate-500">Suggested checks</p>
              <button
                onClick={onOpenAssistant}
                className="w-full text-left px-3 py-2 text-xs text-slate-300 bg-[#151D2C] hover:bg-[#1A2436] rounded-lg transition-colors cursor-pointer"
              >
                &ldquo;Summarize overdue invoices and draft follow-up emails&rdquo;
              </button>
              <button
                onClick={onOpenAssistant}
                className="w-full text-left px-3 py-2 text-xs text-slate-300 bg-[#151D2C] hover:bg-[#1A2436] rounded-lg transition-colors cursor-pointer"
              >
                &ldquo;Which products are low on stock and need reordering?&rdquo;
              </button>
            </div>
          </div>

          <button
            onClick={onOpenAssistant}
            className="w-full py-2.5 px-4 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 transition-colors cursor-pointer"
          >
            Open AI Co-Pilot
          </button>
        </div>
      </div>

      {/* Operational Watchlists */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-[#101622] border border-[#1F293D] rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#1F293D]">
            <h2 className="text-sm font-semibold text-slate-100">Recent Orders</h2>
            <button
              onClick={() => onNavigate('orders')}
              className="text-xs text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#1F293D] text-xs text-slate-500">
                  <th className="text-left font-medium px-6 py-3">Order</th>
                  <th className="text-left font-medium px-4 py-3">Client</th>
                  <th className="text-left font-medium px-4 py-3">Type</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-6 py-3">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F293D]/60">
                {data.orders.slice(0, 5).map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => onNavigate('orders')}
                    className="hover:bg-[#151D2C] transition-colors cursor-pointer"
                  >
                    <td className="px-6 py-3 font-mono text-xs text-slate-200 whitespace-nowrap">
                      {order.orderNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-200 whitespace-nowrap">{order.clientName}</td>
                    <td className="px-4 py-3 text-xs text-slate-400 capitalize whitespace-nowrap">
                      {order.orderType}
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${orderStatusClass(order.status)}`}>
                      {orderStatusLabel(order.status)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                      {formatCurrency(order.total, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-[#101622] border border-[#1F293D] rounded-xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#1F293D]">
            <h2 className="text-sm font-semibold text-slate-100">Attention Queue</h2>
            <span className="text-xs text-slate-500">Invoices &amp; stock</span>
          </div>
          <div className="divide-y divide-[#1F293D]/60 flex-1">
            {data.invoices
              .filter((i) => i.status === 'overdue' || i.status === 'sent')
              .slice(0, 3)
              .map((inv) => (
                <div
                  key={inv.id}
                  onClick={() => onNavigate('finance')}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#151D2C] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-slate-200 truncate">
                      {inv.invoiceNumber} · {inv.clientName}
                    </p>
                    <p className="text-xs text-slate-500">Due {formatDateShort(inv.dueDate)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono tabular-nums text-slate-100">
                      {formatCurrency(inv.amount - inv.amountPaid, currency)}
                    </p>
                    <p className={`text-xs font-medium ${invoiceStatusClass(inv.status)}`}>
                      {invoiceStatusLabel(inv.status)}
                    </p>
                  </div>
                </div>
              ))}

            {stats.lowStock.slice(0, 3).map((item) => (
              <div
                key={item.id}
                onClick={() => onNavigate('inventory')}
                className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#151D2C] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm text-slate-200 truncate">{item.name}</p>
                  <p className="text-xs text-slate-500 font-mono">{item.sku} · Reorder at {item.reorderThreshold}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-mono tabular-nums text-amber-400">{item.stockQty} left</p>
                  <p className="text-xs text-slate-500">Low stock</p>
                </div>
              </div>
            ))}

            {data.invoices.filter((i) => i.status === 'overdue' || i.status === 'sent').length === 0 &&
              stats.lowStock.length === 0 && (
                <div className="px-6 py-10 text-center text-xs text-slate-500">
                  No overdue invoices or low-stock alerts right now.
                </div>
              )}
          </div>
        </div>
      </div>
    </div>
  );
}

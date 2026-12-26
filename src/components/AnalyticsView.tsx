import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CurrencyCode, WorkspaceData } from '../types/business';
import { formatCurrency, offsetDateISO } from '../lib/format';

interface AnalyticsViewProps {
  data: WorkspaceData;
  currency: CurrencyCode;
}

type RangeKey = '30d' | '90d' | 'all';

export function AnalyticsView({ data, currency }: AnalyticsViewProps) {
  const [range, setRange] = useState<RangeKey>('90d');

  const cutoff = useMemo(() => {
    if (range === '30d') return offsetDateISO(-30);
    if (range === '90d') return offsetDateISO(-90);
    return '0000-01-01';
  }, [range]);

  const scoped = useMemo(() => {
    const orders = data.orders.filter((o) => (o.orderDate || '') >= cutoff && o.status !== 'cancelled');
    const invoices = data.invoices.filter((i) => (i.issueDate || '') >= cutoff);
    const expenses = data.expenses.filter((e) => (e.date || '') >= cutoff);
    return { orders, invoices, expenses };
  }, [data, cutoff]);

  const revenueMix = useMemo(() => {
    let product = 0;
    let service = 0;
    for (const o of scoped.orders) {
      for (const li of o.lineItems) {
        const val = li.quantity * li.unitPrice;
        if (li.type === 'service') service += val;
        else product += val;
      }
    }
    return [
      { name: 'Products', value: Number(product.toFixed(2)), color: '#10B981' },
      { name: 'Services', value: Number(service.toFixed(2)), color: '#38BDF8' },
    ];
  }, [scoped.orders]);

  const expenseByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of scoped.expenses) {
      map.set(exp.category, (map.get(exp.category) || 0) + exp.amount);
    }
    return Array.from(map.entries())
      .map(([name, amount]) => ({ name, amount: Number(amount.toFixed(2)) }))
      .sort((a, b) => b.amount - a.amount);
  }, [scoped.expenses]);

  const monthlyComparison = useMemo(() => {
    const buckets = new Map<string, { label: string; billed: number; collected: number; expenses: number; key: string }>();
    const ensure = (dateStr: string) => {
      const key = (dateStr || new Date().toISOString().slice(0, 10)).slice(0, 7);
      if (!buckets.has(key)) {
        const [y, m] = key.split('-');
        buckets.set(key, {
          key,
          label: new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'short' }),
          billed: 0,
          collected: 0,
          expenses: 0,
        });
      }
      return buckets.get(key)!;
    };
    for (const inv of scoped.invoices) {
      const b = ensure(inv.issueDate);
      b.billed += inv.amount;
      b.collected += inv.amountPaid;
    }
    for (const exp of scoped.expenses) {
      ensure(exp.date).expenses += exp.amount;
    }
    return Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [scoped.invoices, scoped.expenses]);

  const topClients = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of scoped.orders) {
      map.set(o.clientName, (map.get(o.clientName) || 0) + o.total);
    }
    return Array.from(map.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [scoped.orders]);

  const topOfferings = useMemo(() => {
    const map = new Map<string, { name: string; type: string; qty: number; revenue: number }>();
    for (const o of scoped.orders) {
      for (const li of o.lineItems) {
        const cur = map.get(li.name) || { name: li.name, type: li.type, qty: 0, revenue: 0 };
        cur.qty += li.quantity;
        cur.revenue += li.quantity * li.unitPrice;
        map.set(li.name, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [scoped.orders]);

  const totalOrderValue = revenueMix.reduce((s, r) => s + r.value, 0);
  const avgOrderValue = scoped.orders.length ? totalOrderValue / scoped.orders.length : 0;
  const totalExpenses = scoped.expenses.reduce((s, e) => s + e.amount, 0);
  const grossCollected = scoped.invoices.reduce((s, i) => s + i.amountPaid, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Performance &amp; Revenue Analytics</h2>
          <p className="text-xs text-slate-400">Live aggregations from synced orders, invoices, and expenses</p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#101622] border border-[#1F293D] rounded-lg">
          {(
            [
              ['30d', '30 Days'],
              ['90d', '90 Days'],
              ['all', 'All Time'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setRange(val)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                range === val ? 'bg-[#1A2436] text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Order Volume</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-slate-100">
            {formatCurrency(totalOrderValue, currency)}
          </p>
        </div>
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Avg Order Value</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-slate-100">
            {formatCurrency(avgOrderValue, currency)}
          </p>
        </div>
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Cash Collected</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-emerald-400">
            {formatCurrency(grossCollected, currency)}
          </p>
        </div>
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Operating Expenses</p>
          <p className="text-xl font-semibold font-mono tabular-nums text-slate-200">
            {formatCurrency(totalExpenses, currency)}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 bg-[#101622] border border-[#1F293D] rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Billed vs. Collected vs. Expenses</h3>
          <p className="text-xs text-slate-500 mb-5">Monthly operational comparison</p>
          <div className="h-[260px]">
            {monthlyComparison.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                No financial records in this range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyComparison} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#1F293D" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#101622',
                      border: '1px solid #2C3A54',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#F1F5F9',
                    }}
                    formatter={(v: unknown) => formatCurrency(Number(v) || 0, currency)}
                  />
                  <Bar dataKey="billed" name="Billed" fill="#334155" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="collected" name="Collected" fill="#10B981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 bg-[#101622] border border-[#1F293D] rounded-xl p-6 flex flex-col">
          <h3 className="text-sm font-semibold text-slate-100 mb-1">Products vs. Services</h3>
          <p className="text-xs text-slate-500 mb-4">Revenue mix by offering type</p>
          <div className="h-[190px] w-full">
            {totalOrderValue === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                No order data yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={revenueMix}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {revenueMix.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="none" />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#101622',
                      border: '1px solid #2C3A54',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#F1F5F9',
                    }}
                    formatter={(v: unknown) => formatCurrency(Number(v) || 0, currency)}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-auto space-y-2 pt-3 border-t border-[#1F293D]">
            {revenueMix.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
                <span className="font-mono tabular-nums text-slate-100">
                  {formatCurrency(item.value, currency)}
                  {totalOrderValue > 0 && (
                    <span className="text-slate-500 ml-1.5">
                      ({Math.round((item.value / totalOrderValue) * 100)}%)
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Breakdown tables */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-100">Top Clients</h3>
          <div className="divide-y divide-[#1F293D]/60">
            {topClients.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">No data in range.</p>
            ) : (
              topClients.map((c) => (
                <div key={c.name} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="text-slate-300 truncate">{c.name}</span>
                  <span className="font-mono tabular-nums text-slate-100 shrink-0">
                    {formatCurrency(c.total, currency)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-100">Top Offerings</h3>
          <div className="divide-y divide-[#1F293D]/60">
            {topOfferings.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">No data in range.</p>
            ) : (
              topOfferings.map((o) => (
                <div key={o.name} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="text-slate-300 truncate">{o.name}</p>
                    <p className="text-xs text-slate-500 capitalize">
                      {o.type} · {o.qty} sold
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-slate-100 shrink-0">
                    {formatCurrency(o.revenue, currency)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#101622] border border-[#1F293D] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-100">Expenses by Category</h3>
          <div className="divide-y divide-[#1F293D]/60">
            {expenseByCategory.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">No expenses in range.</p>
            ) : (
              expenseByCategory.map((e) => (
                <div key={e.name} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="text-slate-300">{e.name}</span>
                  <span className="font-mono tabular-nums text-slate-100">
                    {formatCurrency(e.amount, currency)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

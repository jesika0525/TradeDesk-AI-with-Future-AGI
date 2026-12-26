import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Send, Sparkles, Trash2, X } from 'lucide-react';
import {
  ActionProposal,
  AssistantMessageRecord,
  WorkspaceData,
} from '../types/business';
import {
  clearAssistantHistory,
  executeApprovedProposal,
  saveAssistantMessage,
  updateMessageProposals,
} from '../lib/dataService';

interface AssistantPanelProps {
  data: WorkspaceData;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
  compact?: boolean;
}

const STARTER_PROMPTS = [
  'Summarize my cash flow, overdue invoices, and low-stock items.',
  'Log a $145 shipping expense to Atlas Freight for today.',
  'Create an order for Maya Lin for 2 Matte Ceramic Desk Lamps.',
  'Draft a polite reminder message for my overdue invoice.',
];

function buildCompactContext(data: WorkspaceData) {
  return {
    businessName: data.workspace?.businessName || 'TradeDesk Operations',
    currency: data.workspace?.currency || 'USD',
    summary: {
      collectedRevenue: data.invoices.reduce((s, i) => s + i.amountPaid, 0),
      totalExpenses: data.expenses.reduce((s, e) => s + e.amount, 0),
      openReceivables: data.invoices
        .filter((i) => i.status !== 'paid' && i.status !== 'draft')
        .reduce((s, i) => s + Math.max(0, i.amount - i.amountPaid), 0),
    },
    clients: data.clients.slice(0, 20).map((c) => ({
      id: c.id,
      name: c.name,
      company: c.company,
      email: c.email,
    })),
    catalog: data.catalog.slice(0, 30).map((c) => ({
      id: c.id,
      sku: c.sku,
      name: c.name,
      type: c.type,
      unitPrice: c.unitPrice,
      stockQty: c.stockQty,
      reorderThreshold: c.reorderThreshold,
    })),
    orders: data.orders.slice(0, 20).map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      clientName: o.clientName,
      orderType: o.orderType,
      total: o.total,
      status: o.status,
      dueDate: o.dueDate,
    })),
    invoices: data.invoices.slice(0, 20).map((i) => ({
      id: i.id,
      invoiceNumber: i.invoiceNumber,
      clientName: i.clientName,
      amount: i.amount,
      amountPaid: i.amountPaid,
      status: i.status,
      dueDate: i.dueDate,
    })),
    recentExpenses: data.expenses.slice(0, 10).map((e) => ({
      description: e.description,
      vendor: e.vendor,
      category: e.category,
      amount: e.amount,
      date: e.date,
    })),
  };
}

export function AssistantPanel({
  data,
  onRefresh,
  onToast,
  compact = false,
}: AssistantPanelProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [data.messages.length, sending]);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;
    setError(null);
    setInput('');
    setSending(true);

    try {
      await saveAssistantMessage('user', trimmed, []);
      const history = data.messages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          history,
          workspaceContext: buildCompactContext(data),
        }),
      });

      const body = (await res.json()) as {
        reply?: string;
        proposals?: ActionProposal[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(body.error || 'Assistant request failed.');
      }

      await saveAssistantMessage(
        'assistant',
        body.reply || 'Done.',
        Array.isArray(body.proposals) ? body.proposals : [],
      );
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI assistant.';
      setError(msg);
      await onRefresh();
    } finally {
      setSending(false);
    }
  };

  const handleApprove = async (message: AssistantMessageRecord, proposal: ActionProposal) => {
    setBusyProposalId(proposal.id);
    try {
      const resultMsg = await executeApprovedProposal(proposal, data);
      const updatedProposals = message.proposals.map((p) =>
        p.id === proposal.id ? { ...p, status: 'applied' as const } : p,
      );
      await updateMessageProposals(message.id, updatedProposals);
      await onRefresh();
      onToast('success', resultMsg);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not apply proposed action.');
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleDismiss = async (message: AssistantMessageRecord, proposal: ActionProposal) => {
    setBusyProposalId(proposal.id);
    try {
      const updatedProposals = message.proposals.map((p) =>
        p.id === proposal.id ? { ...p, status: 'dismissed' as const } : p,
      );
      await updateMessageProposals(message.id, updatedProposals);
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not dismiss proposal.');
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleClear = async () => {
    if (data.messages.length === 0) return;
    try {
      await clearAssistantHistory(data.messages);
      await onRefresh();
      onToast('success', 'Conversation history cleared.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not clear history.');
    }
  };

  return (
    <div
      className={`flex flex-col ${
        compact
          ? 'h-full'
          : 'h-[calc(100vh-9.5rem)] min-h-[520px] bg-[#101622] border border-[#1F293D] rounded-xl overflow-hidden'
      }`}
    >
      {/* Sub-header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#1F293D] shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          <span className="text-sm font-medium text-slate-100">Approval-gated Co-Pilot</span>
        </div>
        {data.messages.length > 0 && (
          <button
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear chat
          </button>
        )}
      </div>

      {/* Transcript */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {data.messages.length === 0 ? (
          <div className="max-w-lg mx-auto py-8 space-y-5">
            <div className="space-y-2 text-center">
              <h3 className="text-base font-semibold text-slate-100">
                Ask anything or delegate an action
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                TradeDesk AI reads your live workspace snapshot to answer questions and draft
                structured action cards. Nothing updates in your database until you click Approve
                &amp; Apply.
              </p>
            </div>
            <div className="grid gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => sendPrompt(prompt)}
                  className="text-left px-4 py-2.5 text-xs text-slate-300 bg-[#151D2C] border border-[#1F293D] hover:border-emerald-500/50 rounded-lg transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          data.messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-[#1A2436] text-slate-100'
                    : 'bg-[#090D14] border border-[#1F293D] text-slate-200'
                }`}
              >
                {msg.text}
              </div>

              {msg.proposals && msg.proposals.length > 0 && (
                <div className="mt-2.5 space-y-2 w-full max-w-[92%]">
                  {msg.proposals.map((prop) => {
                    const isBusy = busyProposalId === prop.id;
                    return (
                      <div
                        key={prop.id}
                        className="bg-[#151D2C] border border-[#2C3A54] rounded-lg p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono text-emerald-400">
                              Proposed action · {prop.actionType.replace(/_/g, ' ')}
                            </p>
                            <p className="text-sm font-medium text-slate-100 mt-0.5">
                              {prop.summary}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-medium shrink-0 ${
                              prop.status === 'applied'
                                ? 'text-emerald-400'
                                : prop.status === 'dismissed'
                                  ? 'text-slate-500'
                                  : 'text-amber-400'
                            }`}
                          >
                            {prop.status === 'applied'
                              ? 'Applied'
                              : prop.status === 'dismissed'
                                ? 'Dismissed'
                                : 'Pending Review'}
                          </span>
                        </div>

                        {prop.status === 'pending' && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              disabled={isBusy}
                              onClick={() => handleApprove(msg, prop)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-500 text-slate-950 rounded-md hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              Approve &amp; Apply
                            </button>
                            <button
                              disabled={isBusy}
                              onClick={() => handleDismiss(msg, prop)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-100 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
            Analyzing workspace data...
          </div>
        )}

        {error && (
          <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
            {error}
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        className="p-4 border-t border-[#1F293D] bg-[#090D14]/60 shrink-0"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question or request an action..."
            disabled={sending}
            className="flex-1 px-3.5 py-2.5 text-sm bg-[#101622] border border-[#1F293D] rounded-lg text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="inline-flex items-center justify-center p-2.5 bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}

import { useState } from 'react';
import { ArrowRight, CheckSquare, Layers, LineChart, ShieldCheck } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

const HERO_IMAGE = '/src/assets/images/landing_hero_ops_1798281664153.jpg';

export function AuthGate({ onSignIn, loading, error }: AuthGateProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#090D14] text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 lg:px-12 py-5 border-b border-[#1F293D]">
        <span className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 font-display">
          TradeDesk AI
        </span>
        <nav className="hidden md:flex items-center gap-7 text-sm text-slate-400">
          <a href="#capabilities" className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#workflow" className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
            Co-Pilot Model
          </a>
          <a href="#security" className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
            Cloud Sync
          </a>
        </nav>
        <button
          onClick={onSignIn}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </header>

      <main className="flex-1 grid lg:grid-cols-12 items-stretch">
        <section className="lg:col-span-6 flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-16 lg:py-20">
          <div className="max-w-xl space-y-8">
            <p className="text-sm text-slate-400">
              Operations command center · Products &amp; services
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-100 leading-[1.08] font-display">
              Run daily business operations from one calm desk.
            </h1>
            <p className="text-base text-slate-400 leading-relaxed max-w-lg">
              Manage hybrid product and service orders, track invoices and expenses, monitor stock
              levels, and delegate admin work to an approval-gated AI business co-pilot—synced
              privately to your cloud account.
            </p>

            <div className="space-y-3 pt-1">
              <button
                onClick={onSignIn}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3 text-sm font-semibold bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span>{loading ? 'Connecting Google account...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {error && (
                <p className="text-sm text-red-400 leading-snug max-w-md">{error}</p>
              )}
              <p className="text-xs text-slate-500">
                Private per-account workspace · No automatic edits without your approval
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 relative min-h-[320px] lg:min-h-full overflow-hidden border-t lg:border-t-0 lg:border-l border-[#1F293D] bg-[#101622]">
          {!imgFailed ? (
            <img
              src={HERO_IMAGE}
              alt="Minimalist dark executive studio workspace"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-80"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#101622] via-[#090D14] to-[#0f1f1b]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#090D14] via-[#090D14]/45 to-transparent" />
          <div className="relative z-10 h-full flex flex-col justify-end p-8 sm:p-12">
            <div className="max-w-md space-y-2">
              <p className="text-xs font-mono text-emerald-400">Approval-gated execution</p>
              <p className="text-lg font-medium text-slate-100 leading-snug font-display">
                Every proposed order, invoice, payment, or stock update is previewed clearly before
                you click approve.
              </p>
            </div>
          </div>
        </section>
      </main>

      <section
        id="capabilities"
        className="border-t border-[#1F293D] px-6 lg:px-12 py-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-8 bg-[#090D14]"
      >
        <div id="workflow" className="space-y-2">
          <Layers className="w-4 h-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-100">Hybrid Orders &amp; Catalog</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Combine physical SKUs with hourly or retainer services on the same order and invoice.
          </p>
        </div>
        <div className="space-y-2">
          <LineChart className="w-4 h-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-100">Financial Clarity</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Track paid revenue, overdue receivables, categorized expenses, and net profit live.
          </p>
        </div>
        <div className="space-y-2">
          <CheckSquare className="w-4 h-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-100">Co-Pilot Action Cards</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Turn plain-English requests into reviewable action proposals before anything changes.
          </p>
        </div>
        <div id="security" className="space-y-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-100">Owner-Isolated Cloud Sync</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Every business record stays locked strictly to your authenticated account across devices.
          </p>
        </div>
      </section>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  BarChart3,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Settings,
  ShoppingCart,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  ensureWorkspace,
  loadAllWorkspaceData,
  seedSampleBusinessData,
  updateWorkspaceSettings,
} from './lib/dataService';
import {
  CurrencyCode,
  NavSection,
  WorkspaceData,
} from './types/business';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { OverviewView } from './components/OverviewView';
import { OrdersView } from './components/OrdersView';
import { FinanceView } from './components/FinanceView';
import { InventoryView } from './components/InventoryView';
import { ClientsView } from './components/ClientsView';
import { AnalyticsView } from './components/AnalyticsView';
import { AssistantPanel } from './components/AssistantPanel';
import { Drawer, Modal, ToastMessage, ToastStack } from './components/Modal';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'finance', label: 'Finance', icon: Wallet },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
];

const EMPTY_DATA: WorkspaceData = {
  workspace: null,
  clients: [],
  catalog: [],
  orders: [],
  invoices: [],
  expenses: [],
  messages: [],
};

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [data, setData] = useState<WorkspaceData>(EMPTY_DATA);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const [section, setSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orderCreateOpen, setOrderCreateOpen] = useState(false);
  const [assistantDrawerOpen, setAssistantDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Settings form state
  const [bizNameDraft, setBizNameDraft] = useState('');
  const [currencyDraft, setCurrencyDraft] = useState<CurrencyCode>('USD');
  const [savingSettings, setSavingSettings] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshData = useCallback(async (uidOverride?: string) => {
    const uid = uidOverride || auth.currentUser?.uid;
    if (!uid) return;
    const next = await loadAllWorkspaceData(uid);
    setData(next);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setLoadingData(true);
        try {
          await ensureWorkspace(
            nextUser.uid,
            nextUser.displayName || 'Workspace Owner',
            nextUser.email || undefined,
          );
          await refreshData(nextUser.uid);
        } catch (err) {
          pushToast(
            'error',
            err instanceof Error ? err.message : 'Unable to load workspace records.',
          );
        } finally {
          setLoadingData(false);
        }
      } else {
        setData(EMPTY_DATA);
      }
    });
    return unsub;
  }, [refreshData, pushToast]);

  const handleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSection('overview');
  };

  const handleSeedSample = async () => {
    setSeeding(true);
    try {
      await seedSampleBusinessData();
      await refreshData();
      pushToast('success', 'Loaded sample hybrid business data.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not load sample data.');
    } finally {
      setSeeding(false);
    }
  };

  const openSettings = () => {
    setBizNameDraft(data.workspace?.businessName || 'TradeDesk Operations');
    setCurrencyDraft(data.workspace?.currency || 'USD');
    setSettingsOpen(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateWorkspaceSettings({
        businessName: bizNameDraft,
        currency: currencyDraft,
      });
      await refreshData();
      setSettingsOpen(false);
      pushToast('success', 'Workspace settings saved.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleQuickNewOrder = () => {
    setSection('orders');
    setOrderCreateOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#090D14] flex items-center justify-center">
        <div className="w-6 h-6 rounded-full border-2 border-[#1F293D] border-t-emerald-500 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthGate onSignIn={handleSignIn} loading={signingIn} error={authError} />
        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const currency: CurrencyCode = data.workspace?.currency || 'USD';
  const activeNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label || 'Overview';
  const pendingProposalCount = data.messages.reduce(
    (sum, m) => sum + (m.proposals?.filter((p) => p.status === 'pending').length || 0),
    0,
  );

  const renderSidebarContent = (onPicked?: () => void) => (
    <div className="h-full flex flex-col bg-[#0B1018] border-r border-[#1F293D]">
      <div className="px-5 h-16 flex items-center border-b border-[#1F293D] shrink-0">
        <span className="text-base font-bold tracking-tight text-slate-100 font-display whitespace-nowrap">
          TradeDesk AI
        </span>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              onClick={() => {
                setSection(id);
                onPicked?.();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#151D2C] text-slate-100'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[#101622]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span>{label}</span>
              </span>
              {id === 'assistant' && pendingProposalCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-amber-400">
                  {pendingProposalCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#1F293D] space-y-2 shrink-0">
        <div className="px-2.5 py-1.5 flex items-center gap-2.5">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Account avatar'}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-[#2C3A54] shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#1A2436] text-emerald-400 text-xs font-semibold flex items-center justify-center shrink-0">
              {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-100 truncate">
              {data.workspace?.businessName || user.displayName || 'Workspace'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            onClick={() => {
              openSettings();
              onPicked?.();
            }}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-100 hover:bg-[#151D2C] rounded-lg transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Settings
          </button>
          <button
            onClick={handleSignOut}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-400 hover:text-red-400 hover:bg-[#151D2C] rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#090D14] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full relative z-10">{renderSidebarContent(() => setMobileMenuOpen(false))}</div>
          <div
            className="flex-1 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="absolute top-4 right-4 p-2 text-slate-200 bg-[#101622] border border-[#1F293D] rounded-lg"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-[#1F293D] bg-[#090D14]/95 backdrop-blur-sm sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-400 hover:text-slate-100 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline truncate max-w-[180px]">
                {data.workspace?.businessName || 'Workspace'}
              </span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-100 whitespace-nowrap truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {section !== 'assistant' && (
              <button
                onClick={() => setAssistantDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#101622] border border-[#1F293D] text-slate-200 hover:border-emerald-500/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">AI Co-Pilot</span>
                {pendingProposalCount > 0 && (
                  <span className="font-mono text-amber-400">({pendingProposalCount})</span>
                )}
              </button>
            )}
            <button
              onClick={handleQuickNewOrder}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Order
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadingData ? (
            <div className="space-y-4 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 bg-[#101622] border border-[#1F293D] rounded-xl" />
                ))}
              </div>
              <div className="h-72 bg-[#101622] border border-[#1F293D] rounded-xl" />
            </div>
          ) : section === 'overview' ? (
            <OverviewView
              data={data}
              currency={currency}
              onNavigate={setSection}
              onOpenNewOrder={handleQuickNewOrder}
              onOpenAssistant={() => setAssistantDrawerOpen(true)}
              onSeedSample={handleSeedSample}
              seeding={seeding}
            />
          ) : section === 'orders' ? (
            <OrdersView
              orders={data.orders}
              clients={data.clients}
              catalog={data.catalog}
              existingInvoiceNumbers={data.invoices.map((i) => i.invoiceNumber)}
              currency={currency}
              createOpen={orderCreateOpen}
              onCreateOpenChange={setOrderCreateOpen}
              onRefresh={() => refreshData()}
              onToast={pushToast}
            />
          ) : section === 'finance' ? (
            <FinanceView
              invoices={data.invoices}
              expenses={data.expenses}
              clients={data.clients}
              currency={currency}
              onRefresh={() => refreshData()}
              onToast={pushToast}
            />
          ) : section === 'inventory' ? (
            <InventoryView
              catalog={data.catalog}
              currency={currency}
              onRefresh={() => refreshData()}
              onToast={pushToast}
            />
          ) : section === 'clients' ? (
            <ClientsView
              clients={data.clients}
              orders={data.orders}
              invoices={data.invoices}
              currency={currency}
              onRefresh={() => refreshData()}
              onToast={pushToast}
            />
          ) : section === 'analytics' ? (
            <AnalyticsView data={data} currency={currency} />
          ) : (
            <AssistantPanel
              data={data}
              onRefresh={() => refreshData()}
              onToast={pushToast}
            />
          )}
        </main>
      </div>

      {/* Quick Slide-Over AI Co-Pilot Drawer */}
      <Drawer
        open={assistantDrawerOpen}
        onClose={() => setAssistantDrawerOpen(false)}
        title="TradeDesk AI Co-Pilot"
        subtitle="Ask questions or review proposed business actions."
        widthClass="max-w-lg"
      >
        <AssistantPanel
          data={data}
          onRefresh={() => refreshData()}
          onToast={pushToast}
          compact
        />
      </Drawer>

      {/* Workspace Settings Modal */}
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Workspace Settings"
        subtitle="Update your business profile and default currency."
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Business Name</label>
            <input
              type="text"
              required
              value={bizNameDraft}
              onChange={(e) => setBizNameDraft(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-400">Default Currency</label>
            <select
              value={currencyDraft}
              onChange={(e) => setCurrencyDraft(e.target.value as CurrencyCode)}
              className="w-full px-3 py-2 text-sm bg-[#090D14] border border-[#1F293D] rounded-lg text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="CAD">CAD (CA$)</option>
              <option value="AUD">AUD (A$)</option>
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="px-4 py-2 text-sm text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2 text-sm font-medium bg-emerald-500 text-slate-950 rounded-lg hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {savingSettings ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </Modal>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}

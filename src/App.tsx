import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './lib/auth';
import { playKeySound } from './lib/keySound';
import { ThemeProvider } from './lib/theme';
import { ToastProvider } from './components/Toast';
import { LoginScreen } from './components/LoginScreen';
import { AppShell } from './components/AppShell';
import { SplashScreen } from './components/SplashScreen';
import { AppRoute, BillingConversionIntent, BillingEditIntent } from './lib/types';
import { DashboardPage } from './pages/DashboardPage';
import { BillingPage } from './pages/BillingPage';
import { ReturnsPage } from './pages/ReturnsPage';
import { CashPage } from './pages/CashPage';
import { CreditPage } from './pages/CreditPage';
import { CRMPage } from './pages/CRMPage';
import { AIStudioPage } from './pages/AIStudioPage';
import { VoiceAIPage } from './pages/VoiceAIPage';
import { ReportsPage } from './pages/ReportsPage';
import { PurchasePage } from './pages/PurchasePage';
import { StockPage } from './pages/StockPage';
import { GSTReportPage } from './pages/GSTReportPage';
import { DamagePage } from './pages/DamagePage';
import { MorePage } from './pages/MorePage';

const ROUTE_META: Record<AppRoute, { title: string; subtitle: string; perm?: string }> = {
  dashboard: { title: 'VAJRA ERP', subtitle: 'Lights & Electricals' },
  billing: { title: 'Billing', subtitle: 'Sales, Quotation, Order & Packing', perm: 'sales' },
  returns: { title: 'Sales Returns', subtitle: 'Create & accept returns', perm: 'sales' },
  cash: { title: 'Cash & Credit', subtitle: 'Accept payments, receipts & credit', perm: 'paymentreceipt' },
  ai: { title: 'VAJRA AI', subtitle: 'Malayalam Voice AI, Stock & Price Scanner' },
  credit: { title: 'Credit & Ledger', subtitle: 'Canonical balances & reminders', perm: 'sales' },
  crm: { title: 'CRM', subtitle: 'Complaints, leads & follow-ups', perm: 'crm' },
  studio: { title: 'AI Photo Studio', subtitle: 'Smart backgrounds & website publish', perm: 'crm' },
  reports: { title: 'Sales Reports', subtitle: 'Sales, Packing, Quotations & SO', perm: 'sales' },
  purchase: { title: 'Purchases & PO', subtitle: 'Bills, orders & purchase returns', perm: 'purchase' },
  stock: { title: 'Stock Ledger', subtitle: 'Live balance & movements', perm: 'sales' },
  gst: { title: 'GST Reports', subtitle: 'Monthly output, ITC & liability', perm: 'gstreport' },
  damage: { title: 'Damage Log', subtitle: 'Track & resolve damaged stock', perm: 'purchase' },
  more: { title: 'All Modules', subtitle: 'Reports, CRM, Stock & Settings' },
};

const MainApp: React.FC = () => {
  const { profile, loading, hasAccess } = useAuth();
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [pendingCount, setPendingCount] = useState(0);
  const [conversionIntent, setConversionIntent] = useState<BillingConversionIntent | null>(null);
  const [editIntent, setEditIntent] = useState<BillingEditIntent | null>(null);
  const [splashMinDone, setSplashMinDone] = useState(false);
  const [splashExiting, setSplashExiting] = useState(false);
  const [splashHidden, setSplashHidden] = useState(false);

  // Ultra-snappy cascading waterfall & fly-in splash (~0.95s total — zero lag!)
  useEffect(() => {
    const minTimer = window.setTimeout(() => setSplashMinDone(true), 920);
    return () => window.clearTimeout(minTimer);
  }, []);

  useEffect(() => {
    if (!loading && splashMinDone && !splashExiting) {
      setSplashExiting(true);
      const hideTimer = window.setTimeout(() => setSplashHidden(true), 240);
      return () => window.clearTimeout(hideTimer);
    }
  }, [loading, splashMinDone, splashExiting]);

  // Global crisp click sound for all app buttons (Approve, Accept, Save, Tabs, etc.)
  // Skips POSKeyboardDock buttons which play their own distinct key/back/enter tones.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-pos-dock="true"]')) return;
      const btn = target.closest('button') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      playKeySound('tap');
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  if (loading && !splashHidden) {
    return <SplashScreen exiting={false} />;
  }

  if (!profile) {
    return (
      <>
        <LoginScreen />
        {!splashHidden && <SplashScreen exiting={splashExiting} />}
      </>
    );
  }

  const meta = ROUTE_META[route];
  const allowed = !meta.perm || hasAccess(meta.perm);

  const handleConvert = (intent: BillingConversionIntent) => {
    setEditIntent(null);
    setConversionIntent(intent);
    setRoute('billing');
  };

  const handleEdit = (intent: BillingEditIntent) => {
    setConversionIntent(null);
    setEditIntent(intent);
    setRoute('billing');
  };

  return (
    <>
      <AppShell
        route={route}
        onNavigate={setRoute}
        title={meta.title}
        subtitle={meta.subtitle}
        pendingCount={pendingCount}
      >
      {!allowed ? (
        <div className="py-16 text-center space-y-3 bg-white rounded-3xl border border-slate-200 p-6">
          <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
          <h2 className="text-base font-extrabold text-slate-900">Access Restricted</h2>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            Your role ({profile.role}) does not have permission for <strong>{meta.title}</strong>. Ask Owner/Admin to enable it.
          </p>
          <button
            onClick={() => setRoute('dashboard')}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            Back to Dashboard
          </button>
        </div>
      ) : (
        <>
          {route === 'dashboard' && <DashboardPage onNavigate={setRoute} onPendingChange={setPendingCount} />}
          {route === 'billing' && (
            <BillingPage
              conversionIntent={conversionIntent}
              onClearConversion={() => setConversionIntent(null)}
              editIntent={editIntent}
              onClearEdit={() => setEditIntent(null)}
            />
          )}
          {route === 'returns' && <ReturnsPage />}
          {route === 'cash' && <CashPage />}
          {route === 'ai' && <VoiceAIPage onOpenStudio={() => setRoute('studio')} />}
          {route === 'credit' && <CreditPage />}
          {route === 'crm' && <CRMPage />}
          {route === 'studio' && <AIStudioPage />}
          {route === 'reports' && <ReportsPage onConvert={handleConvert} onEdit={handleEdit} />}
          {route === 'purchase' && <PurchasePage />}
          {route === 'stock' && <StockPage />}
          {route === 'gst' && <GSTReportPage />}
          {route === 'damage' && <DamagePage />}
          {route === 'more' && <MorePage onNavigate={setRoute} />}
        </>
      )}
      </AppShell>
      {!splashHidden && <SplashScreen exiting={splashExiting} />}
    </>
  );
};

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <MainApp />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;

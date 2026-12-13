import React from 'react';
import {
  LayoutDashboard,
  ReceiptText,
  Wallet,
  Sparkles,
  Mic,
  Grid2X2,
  RotateCcw,
  Users,
  BarChart3,
  Package,
  ShoppingBag,
  FileSpreadsheet,
  AlertTriangle,
  LogOut,
  ChevronLeft,
  Sun,
  Moon,
} from 'lucide-react';
import { AppRoute } from '../lib/types';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (r: AppRoute) => void;
  title: string;
  subtitle?: string;
  pendingCount?: number;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

const BOTTOM_TABS: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'billing', label: 'Billing', icon: ReceiptText },
  { id: 'cash', label: 'Cash', icon: Wallet },
  { id: 'ai', label: 'AI', icon: Mic },
  { id: 'studio', label: 'AI Photo', icon: Sparkles },
  { id: 'more', label: 'More', icon: Grid2X2 },
];

const DESKTOP_NAV: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }>; perm?: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'billing', label: 'Billing & Orders', icon: ReceiptText, perm: 'sales' },
  { id: 'returns', label: 'Returns & Accept', icon: RotateCcw, perm: 'sales' },
  { id: 'cash', label: 'Cash & Approvals', icon: Wallet, perm: 'paymentreceipt' },
  { id: 'ai', label: 'VAJRA Voice AI', icon: Mic },
  { id: 'credit', label: 'Credit & Ledger', icon: Users, perm: 'sales' },
  { id: 'crm', label: 'CRM & Follow-ups', icon: Users, perm: 'crm' },
  { id: 'studio', label: 'AI Photo Studio', icon: Sparkles, perm: 'crm' },
  { id: 'reports', label: 'Sales Reports', icon: BarChart3, perm: 'sales' },
  { id: 'purchase', label: 'Purchase & PO', icon: ShoppingBag, perm: 'purchase' },
  { id: 'stock', label: 'Stock & Products', icon: Package, perm: 'sales' },
  { id: 'gst', label: 'GST Reports', icon: FileSpreadsheet, perm: 'gstreport' },
  { id: 'damage', label: 'Damage Log', icon: AlertTriangle, perm: 'purchase' },
];

export const AppShell: React.FC<AppShellProps> = ({
  route,
  onNavigate,
  title,
  subtitle,
  pendingCount = 0,
  headerAction,
  children,
}) => {
  const { profile, hasAccess, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const isSecondaryRoute = !BOTTOM_TABS.some((t) => t.id === route);
  const hideTopHeader = route === 'billing' || route === 'ai';
  const isFullBleed = route === 'ai';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (lg+) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-950 text-white border-r border-slate-800 no-print">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <img src="./pwa-192x192.png" alt="VAJRA" className="w-9 h-9 rounded-xl bg-slate-900 p-1 object-contain" />
          <div>
            <div className="font-black tracking-wider text-base leading-none">
              <span className="text-rose-500">V</span>AJRA ERP
            </div>
            <div className="text-[10px] text-slate-400 tracking-widest uppercase mt-0.5">Lights &amp; Electricals</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {DESKTOP_NAV.filter((item) => !item.perm || hasAccess(item.perm)).map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  active
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'cash' && pendingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500 text-[10px] font-bold text-white">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10">
          <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-white/[0.04]">
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">{profile?.full_name}</div>
              <div className="text-[10px] text-slate-400 uppercase">{profile?.role}</div>
            </div>
            <button
              onClick={() => logout()}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 min-h-screen">
        {/* Clean Sticky App Header (hidden on Billing for maximum screen space!) */}
        {!hideTopHeader && (
          <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 safe-top no-print">
            <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {isSecondaryRoute ? (
                  <button
                    onClick={() => onNavigate('more')}
                    className="lg:hidden p-1.5 -ml-1.5 rounded-xl hover:bg-slate-100 text-slate-700"
                    aria-label="Back"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                ) : (
                  <img
                    src="./pwa-192x192.png"
                    alt="VAJRA"
                    className="lg:hidden w-8 h-8 rounded-lg object-contain bg-slate-900 p-0.5 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <h1 className="text-base font-extrabold text-slate-900 truncate leading-tight">{title}</h1>
                  {subtitle && <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {headerAction}
                <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[10px] font-black tracking-tight">
                  v4.5
                </span>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="h-9 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1.5 text-xs font-bold transition active:scale-95"
                  title={isDark ? 'Switch to Day (White) Mode' : 'Switch to Dark Mode'}
                  aria-label="Toggle Day / Dark Mode"
                >
                  {isDark ? (
                    <>
                      <Sun className="w-4 h-4 text-amber-400" />
                      <span className="hidden sm:inline">Day</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-4 h-4 text-slate-700" />
                      <span className="hidden sm:inline">Dark</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </header>
        )}

        {/* Page Body */}
        <main
          className={
            isFullBleed
              ? 'flex-1 w-full p-0 m-0 overflow-hidden'
              : `flex-1 max-w-5xl w-full mx-auto px-3 sm:px-4 pb-24 lg:pb-8 ${hideTopHeader ? 'pt-2 safe-top' : 'pt-4'}`
          }
        >
          {children}
        </main>

        {/* Mobile Bottom Navigation Bar (6 tabs: Home, Billing, Cash, AI, AI Photo, More) */}
        <nav
          data-vajra-bottom-nav="true"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-lg border-t border-slate-200 safe-bottom no-print"
        >
          <div className="grid grid-cols-6 max-w-lg mx-auto px-0.5 pt-1.5 pb-1">
            {BOTTOM_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = route === tab.id || (tab.id === 'more' && isSecondaryRoute);
              return (
                <button
                  key={tab.id}
                  onClick={() => onNavigate(tab.id)}
                  className={`relative flex flex-col items-center justify-center py-1 rounded-xl transition active:scale-95 min-w-0 ${
                    active ? 'text-blue-600' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <div
                    className={`p-1.5 rounded-xl transition ${
                      active
                        ? tab.id === 'studio'
                          ? 'bg-gradient-to-tr from-violet-600 to-sky-500 text-white shadow-md shadow-violet-500/25'
                          : tab.id === 'ai'
                            ? 'bg-gradient-to-tr from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/25'
                            : 'bg-blue-50 text-blue-600'
                        : ''
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                  </div>
                  <span className={`text-[9.5px] leading-tight mt-0.5 font-bold whitespace-nowrap ${active ? 'text-blue-700' : 'text-slate-500'}`}>
                    {tab.label}
                  </span>
                  {tab.id === 'cash' && pendingCount > 0 && (
                    <span className="absolute top-0.5 right-1.5 min-w-[15px] h-3.5 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                      {pendingCount > 9 ? '9+' : pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
};

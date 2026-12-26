import {
  Activity,
  ClipboardList,
  Home,
  MessageSquare,
  Shield,
  Sparkles,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { AppPage, User } from '../types';

interface SidebarProps {
  page: AppPage;
  user: User | null;
  lastSeq: number;
  instanceId: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (page: AppPage) => void;
}

const ITEMS: Array<{
  id: AppPage;
  label: string;
  icon: typeof Home;
  badge?: string;
  accent?: 'emerald' | 'purple';
  adminOnly?: boolean;
}> = [
  { id: 'home', label: 'Home', icon: Home, accent: 'emerald' },
  { id: 'live', label: 'Live Match Centre', icon: Activity, badge: 'LIVE', accent: 'emerald' },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList, accent: 'emerald' },
  { id: 'predictions', label: 'Predictions & Board', icon: Trophy, accent: 'emerald' },
  { id: 'chat', label: 'Realtime Fan Chat', icon: MessageSquare, accent: 'emerald' },
  { id: 'ask', label: 'Ask the Match AI', icon: Sparkles, badge: 'AI', accent: 'purple' },
  { id: 'simulator', label: 'Admin & Simulator', icon: Shield, accent: 'purple' },
  { id: 'profile', label: 'My Profile', icon: UserIcon, accent: 'emerald' },
];

export function Sidebar({
  page,
  user,
  lastSeq,
  instanceId,
  mobileOpen,
  onCloseMobile,
  onNavigate,
}: SidebarProps) {
  const renderNav = () => (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-1">
        <div className="mb-3 flex items-center justify-between px-2 lg:hidden">
          <span className="text-sm font-extrabold text-white">
            Krikbuzz<span className="text-emerald-400">Live</span>
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          Navigation
        </p>

        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          const isPurple = item.accent === 'purple';
          const isAdminLock = item.id === 'simulator' && user?.role !== 'admin';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-bold transition ${
                active
                  ? isPurple
                    ? 'bg-gradient-to-r from-purple-600 to-violet-600 text-white shadow-lg shadow-purple-500/25'
                    : 'bg-gradient-to-r from-emerald-500 to-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20'
                  : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.badge && !active && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider ${
                    item.badge === 'LIVE'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-purple-500/20 text-purple-300'
                  }`}
                >
                  {item.badge}
                </span>
              )}
              {isAdminLock && !active && (
                <span className="rounded px-1 text-[9px] font-semibold text-slate-500">
                  ROLE
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Real telemetry footer card */}
      <div className="kb-card rounded-2xl p-3 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-400">Live Cursor</span>
          <span className="font-mono-num font-bold text-emerald-400">seq #{lastSeq}</span>
        </div>
        {instanceId && (
          <div className="mt-1 flex items-center justify-between">
            <span className="font-semibold text-slate-400">Node</span>
            <span className="font-mono-num text-purple-300">{instanceId}</span>
          </div>
        )}
        <div className="mt-2 border-t border-slate-800 pt-2 text-[10px] text-slate-500">
          Press <kbd className="rounded bg-slate-800 px-1 font-mono-num text-slate-300">1–6</kbd> to switch pages ·{' '}
          <kbd className="rounded bg-slate-800 px-1 font-mono-num text-slate-300">M</kbd> sound
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent left sidebar */}
      <aside
        aria-label="Sidebar navigation"
        className="hidden w-60 shrink-0 border-r border-slate-800/75 bg-[#070B17]/80 lg:block"
      >
        <div className="sticky top-16 h-[calc(100dvh-4rem)]">{renderNav()}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onCloseMobile} />
          <div className="relative h-full w-64 border-r border-slate-800 bg-[#070B17] shadow-2xl">
            {renderNav()}
          </div>
        </div>
      )}
    </>
  );
}

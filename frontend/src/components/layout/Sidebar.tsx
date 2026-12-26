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
import type { AppPage, User } from '../../types';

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
}> = [
  { id: 'home', label: 'Home', icon: Home, accent: 'emerald' },
  { id: 'live', label: 'Live Match Centre', icon: Activity, badge: 'LIVE', accent: 'emerald' },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList, accent: 'emerald' },
  { id: 'predictions', label: 'Predictions & Board', icon: Trophy, accent: 'emerald' },
  { id: 'chat', label: 'Fan Chat (Live)', icon: MessageSquare, accent: 'emerald' },
  { id: 'ask', label: 'Ask the Match AI', icon: Sparkles, badge: 'AI', accent: 'purple' },
  { id: 'simulator', label: 'Admin & Simulator', icon: Shield, accent: 'emerald' },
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
          <span className="text-sm font-extrabold text-slate-900">
            Krikbuzz<span className="text-emerald-600">Live</span>
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
          Menu
        </p>

        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          const isPurple = item.accent === 'purple';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-bold transition ${
                active
                  ? isPurple
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-500/20'
                    : 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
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
                      ? 'bg-rose-50 text-rose-600 border border-rose-200'
                      : 'bg-purple-50 text-purple-700 border border-purple-200'
                  }`}
                >
                  {item.badge}
                </span>
              )}
              {item.id === 'simulator' && user?.role !== 'admin' && !active && (
                <span className="text-[9px] font-semibold text-slate-400">ROLE</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Live cursor telemetry card */}
      <div className="kb-card-soft rounded-2xl p-3 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-500">Live Cursor</span>
          <span className="font-mono-num font-bold text-emerald-700">seq #{lastSeq}</span>
        </div>
        {instanceId && (
          <div className="mt-1 flex items-center justify-between">
            <span className="font-semibold text-slate-500">Node</span>
            <span className="font-mono-num font-medium text-slate-700">{instanceId}</span>
          </div>
        )}
        <div className="mt-2 border-t border-slate-200 pt-2 text-[10px] text-slate-500">
          Keys <kbd className="rounded bg-white border border-slate-200 px-1 font-mono-num text-slate-700">1–6</kbd> pages ·{' '}
          <kbd className="rounded bg-white border border-slate-200 px-1 font-mono-num text-slate-700">M</kbd> sound
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label="Sidebar navigation"
        className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:block"
      >
        <div className="sticky top-16 h-[calc(100dvh-4rem)]">{renderNav()}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative h-full w-64 border-r border-slate-200 bg-white shadow-2xl">
            {renderNav()}
          </div>
        </div>
      )}
    </>
  );
}

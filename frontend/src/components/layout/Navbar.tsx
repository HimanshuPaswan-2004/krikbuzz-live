import {
  Bell,
  BellOff,
  Menu,
  RefreshCw,
  Shield,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { ConnectionState } from '../../hooks/useMatchStream';
import type { AppPage, User } from '../../types';

interface NavbarProps {
  page: AppPage;
  onNavigate: (page: AppPage) => void;
  connection: ConnectionState;
  latencyMs: number | null;
  dropCountdown: number;
  soundEnabled: boolean;
  pushEnabled: boolean;
  user: User | null;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onToggleSound: () => void;
  onTogglePush: () => void;
  onSimulateDrop: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

const NAV_ITEMS: Array<{ id: AppPage; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'live', label: 'Live' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'predictions', label: 'Predict' },
  { id: 'chat', label: 'Fan Chat' },
  { id: 'ask', label: 'AI' },
];

export function Navbar(props: NavbarProps) {
  const {
    page,
    onNavigate,
    connection,
    latencyMs,
    dropCountdown,
    soundEnabled,
    pushEnabled,
    user,
    mobileMenuOpen,
    onToggleMobileMenu,
    onToggleSound,
    onTogglePush,
    onSimulateDrop,
    onOpenAuth,
  } = props;

  const statusMeta: Record<ConnectionState, { text: string; cls: string; dot: string }> = {
    live: {
      text: latencyMs ? `LIVE · ${latencyMs}ms` : 'LIVE',
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      dot: 'bg-emerald-500 animate-pulse',
    },
    replaying: {
      text: 'REPLAYING',
      cls: 'border-purple-200 bg-purple-50 text-purple-700',
      dot: 'bg-purple-500 animate-ping',
    },
    connecting: {
      text: 'SYNCING',
      cls: 'border-amber-200 bg-amber-50 text-amber-700',
      dot: 'bg-amber-500',
    },
    disconnected: {
      text: dropCountdown > 0 ? `DROP ${dropCountdown}s` : 'RECONNECTING',
      cls: 'border-rose-200 bg-rose-50 text-rose-700',
      dot: 'bg-rose-500',
    },
    offline: {
      text: 'OFFLINE',
      cls: 'border-amber-200 bg-amber-50 text-amber-700',
      dot: 'bg-amber-500',
    },
  };
  const status = statusMeta[connection];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: mobile menu + wordmark */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 focus-visible:rounded-lg"
          >
            <img src="/icon.svg" alt="" className="h-7 w-7 rounded-md" />
            <span className="text-lg font-extrabold tracking-tight text-slate-900">
              Krikbuzz<span className="text-emerald-600">Live</span>
            </span>
          </button>

          <span
            role="status"
            aria-live="polite"
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase font-mono-num sm:inline-flex ${status.cls}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
            {status.text}
          </span>
        </div>

        {/* Center Nav matching reference */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 xl:flex">
          {NAV_ITEMS.map((item) => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                  active
                    ? 'text-emerald-700 bg-emerald-50'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              aria-current={page === 'simulator' ? 'page' : undefined}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                page === 'simulator'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Shield className="h-3.5 w-3.5 text-emerald-600" />
              Admin
            </button>
          )}
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSimulateDrop}
            disabled={dropCountdown > 0}
            title="Disconnect WS for 8s and test zero-gap reconnect replay"
            className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50 md:inline-flex"
          >
            {dropCountdown > 0 ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-purple-600" />
                <span className="font-mono-num">{dropCountdown}s</span>
              </>
            ) : connection === 'disconnected' || connection === 'offline' ? (
              <>
                <WifiOff className="h-3.5 w-3.5 text-rose-500" />
                <span>Dropped</span>
              </>
            ) : (
              <>
                <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                <span>Test Replay</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onTogglePush}
            aria-label={pushEnabled ? 'Mute wicket alerts' : 'Enable wicket alerts'}
            title="Wicket push alerts"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition ${
              pushEnabled
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
            }`}
          >
            {pushEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound chimes' : 'Enable sound chimes'}
            title="Sound chimes (press M)"
            className={`hidden h-9 w-9 items-center justify-center rounded-lg border transition sm:inline-flex ${
              soundEnabled
                ? 'border-purple-300 bg-purple-50 text-purple-700'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 transition hover:border-emerald-300 hover:bg-emerald-50/50"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-extrabold text-white">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden max-w-[96px] truncate sm:inline">{user.name}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="kb-btn-green rounded-lg px-4 py-2 text-xs font-bold transition"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

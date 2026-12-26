import {
  Bell,
  BellOff,
  Menu,
  RefreshCw,
  Shield,
  User as UserIcon,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { ConnectionState } from '../hooks/useMatchStream';
import type { AppPage, User } from '../types';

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
  { id: 'live', label: 'Live Match' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'chat', label: 'Fan Chat' },
  { id: 'ask', label: 'Ask AI' },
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
      cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
      dot: 'bg-emerald-400 animate-pulse',
    },
    replaying: {
      text: 'REPLAYING',
      cls: 'border-purple-500/40 bg-purple-500/15 text-purple-200',
      dot: 'bg-purple-400 animate-ping',
    },
    connecting: {
      text: 'SYNCING',
      cls: 'border-amber-500/35 bg-amber-500/12 text-amber-200',
      dot: 'bg-amber-400',
    },
    disconnected: {
      text: dropCountdown > 0 ? `DROP ${dropCountdown}s` : 'RECONNECTING',
      cls: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
      dot: 'bg-rose-400',
    },
    offline: {
      text: 'OFFLINE',
      cls: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
      dot: 'bg-amber-400',
    },
  };
  const status = statusMeta[connection];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#050811]/88 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: mobile menu + Wordmark */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 text-left focus-visible:rounded-lg"
          >
            <img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg" />
            <span className="text-lg font-extrabold tracking-tight text-white">
              Krikbuzz<span className="text-emerald-400">Live</span>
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

        {/* Center Nav (Desktop) */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 xl:flex">
          {NAV_ITEMS.map((item) => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                  active
                    ? 'bg-emerald-500/12 text-emerald-400'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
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
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                page === 'simulator'
                  ? 'bg-purple-500/20 text-purple-200'
                  : 'text-purple-300 hover:bg-purple-500/12'
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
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
            title="Drop WebSocket for 8s and watch automatic zero-gap replay"
            className="hidden items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/75 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-purple-500/50 hover:text-purple-200 disabled:opacity-50 md:inline-flex"
          >
            {dropCountdown > 0 ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-purple-400" />
                <span className="font-mono-num">{dropCountdown}s</span>
              </>
            ) : connection === 'disconnected' || connection === 'offline' ? (
              <>
                <WifiOff className="h-3.5 w-3.5 text-rose-400" />
                <span>Dropped</span>
              </>
            ) : (
              <>
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                <span>Test Replay</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onTogglePush}
            aria-label={pushEnabled ? 'Mute wicket push alerts' : 'Enable wicket push alerts'}
            title="Wicket push alerts"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
              pushEnabled
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
            }`}
          >
            {pushEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound chimes' : 'Enable sound chimes'}
            title="Sound chimes (press M)"
            className={`hidden h-9 w-9 items-center justify-center rounded-xl border transition sm:inline-flex ${
              soundEnabled
                ? 'border-purple-500/45 bg-purple-500/15 text-purple-200'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-xs font-bold text-slate-100 transition hover:border-emerald-500/50"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-purple-500 text-[11px] font-extrabold text-slate-950">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden max-w-[96px] truncate sm:inline">{user.name}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="hidden rounded-xl border border-slate-700/90 px-3.5 py-1.5 text-xs font-bold text-slate-100 transition hover:border-slate-500 hover:bg-slate-800/60 sm:inline-flex"
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="kb-btn-emerald inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition"
              >
                <UserIcon className="h-3.5 w-3.5 sm:hidden" />
                <span>Sign Up</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

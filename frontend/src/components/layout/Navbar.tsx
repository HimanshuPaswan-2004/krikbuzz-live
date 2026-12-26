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
import { ConnectionStatus } from '../ui/ConnectionStatus';

interface NavbarProps {
  page: AppPage;
  onNavigate: (page: AppPage) => void;
  connection: ConnectionState;
  reconnectAttempt?: number;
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
    reconnectAttempt = 0,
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

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
        {/* Left: mobile menu + wordmark + desktop ConnectionStatus */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex shrink-0 items-center gap-1.5 sm:gap-2 focus-visible:rounded-lg"
          >
            <img src="/icon.svg" alt="" className="h-7 w-7 rounded-md" />
            <span className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
              Krikbuzz<span className="text-emerald-600">Live</span>
            </span>
          </button>

          <div className="hidden sm:block">
            <ConnectionStatus
              state={connection}
              latencyMs={latencyMs}
              reconnectAttempt={reconnectAttempt}
              dropCountdown={dropCountdown}
            />
          </div>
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
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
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
            ) : connection === 'reconnecting' || connection === 'offline' ? (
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
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition sm:h-9 sm:w-9 ${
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
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 transition hover:border-emerald-300 hover:bg-emerald-50/50 sm:h-9 sm:gap-2"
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
              className="kb-btn-green h-10 rounded-lg px-3.5 text-xs font-bold transition whitespace-nowrap sm:h-9 sm:px-4"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Dedicated compact status bar on <640px phones (fits 320px cleanly with zero crowding) */}
      <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/90 px-3 py-1.5 sm:hidden">
        <ConnectionStatus
          state={connection}
          latencyMs={latencyMs}
          reconnectAttempt={reconnectAttempt}
          dropCountdown={dropCountdown}
          compact
        />
        <button
          type="button"
          onClick={onSimulateDrop}
          disabled={dropCountdown > 0}
          className="text-[11px] font-semibold text-emerald-700 disabled:text-slate-400"
        >
          {dropCountdown > 0 ? `Reconnecting in ${dropCountdown}s` : 'Test Replay'}
        </button>
      </div>
    </header>
  );
}

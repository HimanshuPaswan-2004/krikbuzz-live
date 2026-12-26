import { Bell, BellOff, LogIn, LogOut, Shield, Volume2, VolumeX, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import type { ConnectionState } from '../hooks/useMatchStream';
import type { User } from '../types';

interface HeaderProps {
  connection: ConnectionState;
  latencyMs: number | null;
  instanceId: string;
  lastSeq: number;
  soundEnabled: boolean;
  pushEnabled: boolean;
  dropCountdown: number;
  user: User | null;
  onToggleSound: () => void;
  onTogglePush: () => void;
  onSimulateDrop: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
}

export function Header(props: HeaderProps) {
  const {
    connection,
    latencyMs,
    instanceId,
    lastSeq,
    soundEnabled,
    pushEnabled,
    dropCountdown,
    user,
    onToggleSound,
    onTogglePush,
    onSimulateDrop,
    onOpenAuth,
    onLogout,
    onOpenAdmin,
  } = props;

  const badgeStyles: Record<ConnectionState, { label: string; cls: string; dot: string }> = {
    live: {
      label: latencyMs ? `LIVE · ${latencyMs}ms` : 'LIVE',
      cls: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
      dot: 'bg-emerald-400 animate-pulse',
    },
    replaying: {
      label: 'REPLAYING…',
      cls: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
      dot: 'bg-sky-400 animate-ping',
    },
    connecting: {
      label: 'SYNCING',
      cls: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
      dot: 'bg-amber-400',
    },
    disconnected: {
      label: dropCountdown > 0 ? `DROPPED · ${dropCountdown}s` : 'RECONNECTING',
      cls: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
      dot: 'bg-rose-400',
    },
    offline: {
      label: 'OFFLINE PWA',
      cls: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
      dot: 'bg-amber-400',
    },
  };

  const status = badgeStyles[connection];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060A11]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Brand */}
        <div className="flex min-w-0 items-center gap-2.5">
          <img src="/icon.svg" alt="Krikbuzz Live" className="h-8 w-8 shrink-0 rounded-lg" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase font-mono-num ${status.cls}`}
                role="status"
                aria-live="polite"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                {status.label}
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block font-mono-num">
              seq #{lastSeq}
              {instanceId ? ` · ${instanceId}` : ''} · WebSocket Replay Ready
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onSimulateDrop}
            disabled={dropCountdown > 0}
            title="Disconnect for 8s and watch automatic catch-up replay with zero missed balls"
            className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-50 md:inline-flex"
          >
            {dropCountdown > 0 ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-400" />
                <span>{dropCountdown}s</span>
              </>
            ) : connection === 'offline' || connection === 'disconnected' ? (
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
            aria-label={pushEnabled ? 'Wicket push alerts active' : 'Enable wicket push alerts'}
            title={pushEnabled ? 'Wicket push alerts ON' : 'Enable wicket push alerts'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              pushEnabled
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            {pushEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute match chimes' : 'Enable match chimes'}
            title={soundEnabled ? 'Sound ON (press M to mute)' : 'Sound OFF (press M to enable)'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              soundEnabled
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Admin</span>
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 sm:flex">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span className="max-w-[100px] truncate text-xs font-semibold text-slate-200">
                  {user.name}
                </span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/70 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

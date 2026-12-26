import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import type { ConnectionState } from '../../hooks/useMatchStream';

interface ConnectionStatusProps {
  state: ConnectionState;
  latencyMs?: number | null;
  reconnectAttempt?: number;
  dropCountdown?: number;
  compact?: boolean;
}

/**
 * Reusable live WebSocket connection status badge driven by actual socket state.
 * States: LIVE | SYNCING | RECONNECTING | OFFLINE
 */
export function ConnectionStatus({
  state,
  latencyMs = null,
  reconnectAttempt = 0,
  dropCountdown = 0,
  compact = false,
}: ConnectionStatusProps) {
  const meta: Record<ConnectionState, { label: string; cls: string; dot: string; icon: 'live' | 'sync' | 'off' }> = {
    live: {
      label: latencyMs && !compact ? `LIVE · ${latencyMs}ms` : 'LIVE',
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      dot: 'bg-emerald-500 animate-pulse',
      icon: 'live',
    },
    syncing: {
      label: 'SYNCING',
      cls: 'border-purple-200 bg-purple-50 text-purple-800',
      dot: 'bg-purple-500',
      icon: 'sync',
    },
    reconnecting: {
      label:
        dropCountdown > 0
          ? `RECONNECTING (${dropCountdown}s)`
          : reconnectAttempt > 1
            ? `RECONNECTING #${reconnectAttempt}`
            : 'RECONNECTING',
      cls: 'border-amber-200 bg-amber-50 text-amber-800',
      dot: 'bg-amber-500',
      icon: 'sync',
    },
    offline: {
      label: 'OFFLINE',
      cls: 'border-rose-200 bg-rose-50 text-rose-800',
      dot: 'bg-rose-500',
      icon: 'off',
    },
  };

  const current = meta[state];

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={`Connection status: ${current.label}`}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase font-mono-num ${current.cls}`}
    >
      {current.icon === 'sync' ? (
        <RefreshCw className="h-2.5 w-2.5 animate-spin" />
      ) : current.icon === 'off' ? (
        <WifiOff className="h-2.5 w-2.5" />
      ) : (
        <span className={`h-1.5 w-1.5 rounded-full ${current.dot}`} />
      )}
      <span className="whitespace-nowrap">{current.label}</span>
      {current.icon === 'live' && !compact && <Wifi className="hidden h-2.5 w-2.5 opacity-70 sm:inline" />}
    </span>
  );
}

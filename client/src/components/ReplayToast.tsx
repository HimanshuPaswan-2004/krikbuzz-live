import { AlertCircle, CheckCircle2, Flame, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import type { ToastMessage } from '../types';

export function ReplayToast({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed right-3 bottom-20 z-50 flex w-[calc(100vw-24px)] max-w-sm flex-col gap-2 sm:right-5 sm:bottom-5"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const style =
          t.kind === 'wicket'
            ? 'border-rose-500/50 bg-rose-950/90 text-rose-100'
            : t.kind === 'boundary'
              ? 'border-amber-400/50 bg-amber-950/90 text-amber-100'
              : t.kind === 'replay'
                ? 'border-sky-400/50 bg-sky-950/90 text-sky-100'
                : t.kind === 'points'
                  ? 'border-emerald-400/50 bg-emerald-950/90 text-emerald-100'
                  : t.kind === 'error'
                    ? 'border-rose-500/50 bg-slate-950/95 text-rose-200'
                    : 'border-indigo-400/40 bg-slate-900/95 text-slate-100';

        const Icon =
          t.kind === 'wicket'
            ? Flame
            : t.kind === 'boundary'
              ? Sparkles
              : t.kind === 'replay'
                ? RefreshCw
                : t.kind === 'points'
                  ? Trophy
                  : t.kind === 'error'
                    ? AlertCircle
                    : CheckCircle2;

        return (
          <div
            key={t.id}
            className={`animate-ball-pop flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-lg ${style}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold leading-snug">{t.title}</p>
              {t.subtitle && <p className="mt-0.5 text-[11px] opacity-85">{t.subtitle}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

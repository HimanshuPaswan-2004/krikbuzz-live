import { AlertCircle, CheckCircle2, Flame, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import type { ToastMessage } from '../../types';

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
            ? 'border-rose-300 bg-rose-600 text-white'
            : t.kind === 'boundary'
              ? 'border-purple-300 bg-purple-600 text-white'
              : t.kind === 'replay'
                ? 'border-emerald-300 bg-emerald-600 text-white'
                : t.kind === 'points'
                  ? 'border-amber-300 bg-amber-500 text-slate-950'
                  : t.kind === 'error'
                    ? 'border-rose-300 bg-white text-rose-700'
                    : 'border-slate-200 bg-slate-900 text-white';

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
            className={`animate-ball-pop flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-xl ${style}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold leading-snug">{t.title}</p>
              {t.subtitle && <p className="mt-0.5 text-[11px] opacity-90">{t.subtitle}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

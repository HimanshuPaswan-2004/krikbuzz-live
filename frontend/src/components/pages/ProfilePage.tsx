import { Bell, LogOut, Shield, Sparkles, Trophy, Volume2 } from 'lucide-react';
import type { AppPage, PredictionRecord, User } from '../../types';

interface ProfilePageProps {
  user: User | null;
  myPredictions: PredictionRecord[];
  pushEnabled: boolean;
  soundEnabled: boolean;
  onTogglePush: () => void;
  onToggleSound: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onLogout: () => void;
  onNavigate: (page: AppPage) => void;
}

export function ProfilePage({
  user,
  myPredictions,
  pushEnabled,
  soundEnabled,
  onTogglePush,
  onToggleSound,
  onOpenAuth,
  onLogout,
  onNavigate,
}: ProfilePageProps) {
  if (!user) {
    return (
      <div className="animate-page-in kb-card mx-auto max-w-md rounded-3xl p-8 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <Trophy className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold text-slate-900">Your Krikbuzz Profile</h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          Sign in or create a free fan account to track your prediction points, streaks, wicket alerts, and live chat identity.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth('signup')}
            className="kb-btn-green rounded-xl px-5 py-2.5 text-xs font-bold"
          >
            Sign Up
          </button>
        </div>
      </div>
    );
  }

  const scored = myPredictions.filter((p) => p.status === 'scored');
  const totalPoints = scored.reduce((s, p) => s + (p.pointsAwarded || 0), 0);
  const exactHits = scored.filter((p) => p.pointsAwarded === 10).length;

  return (
    <div className="animate-page-in mx-auto max-w-2xl space-y-5">
      <section className="kb-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
        <div className="flex items-center gap-4">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-2xl font-extrabold text-white shadow-md">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">{user.name}</h1>
            <p className="text-xs text-slate-500">{user.email}</p>
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
              <Shield className="h-3 w-3" /> {user.role}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
        >
          <LogOut className="h-3.5 w-3.5" /> Log Out
        </button>
      </section>

      <div className="grid grid-cols-3 gap-3">
        <div className="kb-card rounded-2xl p-4 text-center">
          <p className="font-mono-num text-2xl font-extrabold text-emerald-700">{totalPoints}</p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">Cycle Points</p>
        </div>
        <div className="kb-card rounded-2xl p-4 text-center">
          <p className="font-mono-num text-2xl font-extrabold text-slate-900">{myPredictions.length}</p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">Predictions</p>
        </div>
        <div className="kb-card rounded-2xl p-4 text-center">
          <p className="font-mono-num text-2xl font-extrabold text-purple-700">{exactHits}</p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">Exact Hits</p>
        </div>
      </div>

      <section className="kb-card divide-y divide-slate-100 overflow-hidden rounded-2xl">
        <button type="button" onClick={onTogglePush} className="flex w-full items-center justify-between px-5 py-4 text-left text-xs hover:bg-slate-50">
          <span className="flex items-center gap-3 font-semibold text-slate-800"><Bell className="h-4 w-4 text-emerald-600" /> Wicket Push Alerts</span>
          <span className={`font-bold ${pushEnabled ? 'text-emerald-700' : 'text-slate-400'}`}>{pushEnabled ? 'ON' : 'OFF'}</span>
        </button>
        <button type="button" onClick={onToggleSound} className="flex w-full items-center justify-between px-5 py-4 text-left text-xs hover:bg-slate-50">
          <span className="flex items-center gap-3 font-semibold text-slate-800"><Volume2 className="h-4 w-4 text-purple-600" /> Broadcast Sound Chimes (M)</span>
          <span className={`font-bold ${soundEnabled ? 'text-purple-700' : 'text-slate-400'}`}>{soundEnabled ? 'ON' : 'OFF'}</span>
        </button>
        <button type="button" onClick={() => onNavigate('predictions')} className="flex w-full items-center justify-between px-5 py-4 text-left text-xs hover:bg-slate-50">
          <span className="flex items-center gap-3 font-semibold text-slate-800"><Trophy className="h-4 w-4 text-amber-500" /> Predictions &amp; Leaderboard</span>
          <span className="text-slate-400">→</span>
        </button>
        <button type="button" onClick={() => onNavigate('ask')} className="flex w-full items-center justify-between px-5 py-4 text-left text-xs hover:bg-slate-50">
          <span className="flex items-center gap-3 font-semibold text-slate-800"><Sparkles className="h-4 w-4 text-purple-600" /> Ask the Match AI</span>
          <span className="text-slate-400">→</span>
        </button>
      </section>
    </div>
  );
}

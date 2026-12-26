import { useEffect, useState } from 'react';
import {
  Activity,
  Database,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import type { HealthInfo, MatchDetailPayload, ModerationLog, User } from '../types';

interface AdminDashboardPageProps {
  matchId: string;
  detail: MatchDetailPayload | null;
  health: HealthInfo | null;
  user: User | null;
  onRequireAuth: (mode: 'login' | 'signup') => void;
  onActionDone: (msg: string, isError?: boolean) => void;
}

/**
 * Matches Panel 6 (Match Simulator) + Panel 12 (Admin Dashboard):
 * Shows 100% REAL backend stats from /api/health & /api/matches — ZERO hardcoded fake numbers.
 */
export function AdminDashboardPage({
  matchId,
  detail,
  health,
  user,
  onRequireAuth,
  onActionDone,
}: AdminDashboardPageProps) {
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<ModerationLog[]>([]);
  const isAdmin = user?.role === 'admin';
  const running = detail?.match.simulatorRunning ?? true;

  const loadLogs = () => {
    if (!isAdmin) return;
    api
      .moderationLogs(matchId)
      .then((res) => setLogs(res.logs))
      .catch(() => setLogs([]));
  };

  useEffect(() => {
    loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, matchId]);

  const trigger = async (label: string, payload?: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api.simulateBall(matchId, payload);
      onActionDone(`Simulated delivery: ${label}`);
    } catch (err) {
      onActionDone((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const toggleSim = async () => {
    setBusy(true);
    try {
      const res = await api.toggleSimulator(matchId, !running);
      onActionDone(res.simulatorRunning ? 'Auto-simulator resumed' : 'Auto-simulator paused');
    } catch (err) {
      onActionDone((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const resetCycle = async () => {
    setBusy(true);
    try {
      await api.resetMatch(matchId);
      onActionDone('Started fresh match cycle (monotonic seq preserved)');
    } catch (err) {
      onActionDone((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="animate-page-in space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white">
            <Shield className="h-6 w-6 text-purple-400" />
            Admin Dashboard & Match Simulator
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Live backend telemetry + server-enforced admin simulator controls.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-bold ${
            isAdmin
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
          }`}
        >
          {isAdmin ? 'Admin Access Verified' : 'Fan View (Read Only)'}
        </span>
      </div>

      {/* Real live metrics cards (Panel 12 style, ZERO fake stats!) */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="kb-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Live WS Clients</span>
            <Users className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono-num text-3xl font-extrabold text-white">
            {health?.connectedClients ?? '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-300">node: {health?.instanceId ?? '—'}</p>
        </div>

        <div className="kb-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Balls Persisted</span>
            <Activity className="h-4 w-4 text-purple-400" />
          </div>
          <p className="mt-2 font-mono-num text-3xl font-extrabold text-white">
            {detail?.match.lastSeq ?? health?.demoMatchSeq ?? '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Cycle #{detail?.match.cycle ?? 1}</p>
        </div>

        <div className="kb-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Database</span>
            <Database className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 font-mono-num text-2xl font-extrabold uppercase text-white">
            {health?.db ?? '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Redis: {health?.redis ?? '—'}</p>
        </div>

        <div className="kb-card-purple rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-purple-200">
            <span>AI Provider</span>
            <Sparkles className="h-4 w-4 text-purple-300" />
          </div>
          <p className="mt-2 font-mono-num text-2xl font-extrabold uppercase text-white">
            {health?.aiProvider ?? '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-300">
            Uptime: {health ? `${health.uptimeSeconds}s` : '—'}
          </p>
        </div>
      </div>

      {/* Match Simulator Card (Panel 6 style) */}
      <section className="kb-card rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-white">
              <Zap className="h-5 w-5 text-emerald-400" />
              Match Simulator Controls
            </h2>
            <p className="text-xs text-slate-400">
              {detail?.match.title} · {detail?.match.format} · {detail?.scoreboard.runs}/{detail?.scoreboard.wickets} ({detail?.scoreboard.overs})
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              running
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
            }`}
          >
            Auto-loop: {running ? 'RUNNING' : 'PAUSED'}
          </span>
        </div>

        {!isAdmin ? (
          <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center">
            <Lock className="h-8 w-8 text-purple-400" />
            <h3 className="mt-3 text-base font-bold text-white">Admin Role Required</h3>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              <code className="font-mono-num text-purple-300">POST /api/matches/:id/simulate</code> is strictly
              enforced server-side (<strong className="text-slate-200">401</strong> unauthenticated,{' '}
              <strong className="text-slate-200">403</strong> fan role). Log in with your seeded admin account to control the simulator.
            </p>
            {!user && (
              <button
                type="button"
                onClick={() => onRequireAuth('login')}
                className="kb-btn-emerald mt-4 rounded-xl px-5 py-2.5 text-xs font-extrabold"
              >
                Log in as Admin
              </button>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={toggleSim}
                className="kb-btn-emerald inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold disabled:opacity-50"
              >
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running ? 'Pause Auto-Loop' : 'Resume Auto-Loop'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={resetCycle}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-xs font-bold text-slate-100 hover:border-purple-500/50 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />
                Start New Match Cycle
              </button>
            </div>

            <div>
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                Trigger Next Delivery Manually
              </p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                {[
                  { label: 'Random', cls: 'border-slate-700 bg-slate-800/80 text-white', body: {} },
                  { label: 'Dot •', cls: 'border-slate-700 bg-slate-900 text-slate-300', body: { runsOffBat: 0 } },
                  { label: 'Single 1', cls: 'border-slate-700 bg-slate-900 text-slate-100', body: { runsOffBat: 1 } },
                  { label: 'Double 2', cls: 'border-slate-700 bg-slate-900 text-slate-100', body: { runsOffBat: 2 } },
                  { label: 'Triple 3', cls: 'border-slate-700 bg-slate-900 text-slate-100', body: { runsOffBat: 3 } },
                  { label: 'FOUR', cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300', body: { runsOffBat: 4, shotZone: 'cover' } },
                  { label: 'SIX!', cls: 'border-amber-400/45 bg-amber-500/15 text-amber-300', body: { runsOffBat: 6, shotZone: 'mid_wicket' } },
                  { label: 'WICKET', cls: 'border-rose-500/45 bg-rose-500/20 text-rose-300', body: { isWicket: true, wicketType: 'bowled' } },
                  { label: 'Wide', cls: 'border-purple-500/45 bg-purple-500/15 text-purple-200', body: { extraType: 'wide', extraRuns: 1 } },
                  { label: 'No Ball', cls: 'border-purple-500/45 bg-purple-500/15 text-purple-200', body: { extraType: 'no_ball', extraRuns: 1, runsOffBat: 1 } },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    disabled={busy}
                    onClick={() => trigger(btn.label, btn.body)}
                    className={`rounded-xl border py-3 text-xs font-extrabold transition hover:brightness-125 disabled:opacity-50 ${btn.cls}`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Moderation Audit Log (Panel 12 Recent Activities style) */}
      {isAdmin && (
        <section className="kb-card rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <ShieldAlert className="h-4 w-4 text-rose-400" />
              Blocked Chat Moderation Audit ({logs.length})
            </h2>
            <button
              type="button"
              onClick={loadLogs}
              className="text-xs font-semibold text-emerald-400 hover:underline"
            >
              Refresh
            </button>
          </div>
          {logs.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-xs text-slate-500">
              No abusive messages blocked yet. Clean stadium!
            </p>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-rose-500/25 bg-rose-950/20 p-3 text-xs">
                  <div>
                    <p className="font-bold text-rose-200">
                      {log.userName} <span className="font-normal text-slate-400">· {log.reason}</span>
                    </p>
                    <p className="mt-1 text-slate-300">&ldquo;{log.text}&rdquo;</p>
                  </div>
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono-num text-[10px] uppercase text-slate-400">
                    {log.method}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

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
import { api } from '../../lib/api';
import type { HealthInfo, MatchDetailPayload, MetricsPayload, ModerationLog, User } from '../../types';

interface AdminDashboardPageProps {
  matchId: string;
  detail: MatchDetailPayload | null;
  health: HealthInfo | null;
  user: User | null;
  onRequireAuth: (mode: 'login' | 'signup') => void;
  onActionDone: (msg: string, isError?: boolean) => void;
}

/**
 * Matches Panels 6 & 12 (Match Simulator & Admin Dashboard):
 * Crisp white KPI cards with REAL /api/health stats + green Simulator Controls.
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
  const [sysMetrics, setSysMetrics] = useState<MetricsPayload | null>(null);
  const isAdmin = user?.role === 'admin';
  const running = detail?.match.simulatorRunning ?? true;

  const loadLogs = () => {
    if (!isAdmin) return;
    api.moderationLogs(matchId).then((res) => setLogs(res.logs)).catch(() => setLogs([]));
    api.metrics().then((m) => setSysMetrics(m)).catch(() => setSysMetrics(null));
  };

  useEffect(() => {
    loadLogs();
    if (!isAdmin) return;
    const t = window.setInterval(loadLogs, 5000);
    return () => window.clearInterval(t);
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
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <Shield className="h-6 w-6 text-emerald-600" />
            Admin Dashboard &amp; Match Simulator
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Real backend telemetry from Supabase Postgres + server-enforced admin controls.
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-bold ${
            isAdmin
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {isAdmin ? 'Admin Verified' : 'Fan View (Read Only)'}
        </span>
      </div>

      {/* Real KPI Cards matching Panel 12 */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="kb-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Live WS Clients</span>
            <Users className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono-num text-3xl font-extrabold text-slate-900">{health?.connectedClients ?? '—'}</p>
          <p className="mt-0.5 text-[11px] font-medium text-emerald-700">node: {health?.instanceId ?? '—'}</p>
        </div>

        <div className="kb-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Balls Persisted</span>
            <Activity className="h-4 w-4 text-purple-600" />
          </div>
          <p className="mt-2 font-mono-num text-3xl font-extrabold text-slate-900">{detail?.match.lastSeq ?? health?.demoMatchSeq ?? '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Cycle #{detail?.match.cycle ?? 1}</p>
        </div>

        <div className="kb-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Database</span>
            <Database className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 font-mono-num text-2xl font-extrabold uppercase text-slate-900">{health?.db ?? '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Redis: {health?.redis ?? '—'}</p>
        </div>

        <div className="kb-card-purple rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-purple-700">
            <span>AI Provider</span>
            <Sparkles className="h-4 w-4 text-purple-600" />
          </div>
          <p className="mt-2 font-mono-num text-2xl font-extrabold uppercase text-slate-900">{health?.aiProvider ?? '—'}</p>
          <p className="mt-0.5 text-[11px] font-medium text-emerald-700">Uptime: {health ? `${health.uptimeSeconds}s` : '—'}</p>
        </div>
      </div>

      {/* Simulator Controls (Panel 6) */}
      <section className="kb-card rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
              <Zap className="h-5 w-5 text-emerald-600" />
              Match Simulator Controls
            </h2>
            <p className="text-xs text-slate-500">
              {detail?.match.title} · {detail?.scoreboard.runs}/{detail?.scoreboard.wickets} ({detail?.scoreboard.overs} ov)
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              running
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            Auto-loop: {running ? 'RUNNING' : 'PAUSED'}
          </span>
        </div>

        {!isAdmin ? (
          <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <Lock className="h-8 w-8 text-slate-400" />
            <h3 className="mt-3 text-base font-bold text-slate-900">Admin Role Required</h3>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              <code className="font-mono-num text-purple-700">POST /api/matches/:id/simulate</code> is strictly
              enforced on the server (<strong className="text-slate-800">401</strong> unauthenticated,{' '}
              <strong className="text-slate-800">403</strong> fan). Log in with your admin account to trigger deliveries.
            </p>
            {!user && (
              <button
                type="button"
                onClick={() => onRequireAuth('login')}
                className="kb-btn-green mt-4 rounded-xl px-5 py-2.5 text-xs font-bold"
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
                className="kb-btn-green inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold disabled:opacity-50"
              >
                {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {running ? 'Pause Auto-Loop' : 'Resume Auto-Loop'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={resetCycle}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />
                Start New Match Cycle
              </button>
            </div>

            <div>
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                Trigger Delivery Manually
              </p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                {[
                  { label: 'Random', cls: 'border-slate-300 bg-slate-900 text-white', body: {} },
                  { label: 'Dot 0', cls: 'border-slate-200 bg-slate-100 text-slate-700', body: { runsOffBat: 0 } },
                  { label: 'Single 1', cls: 'border-slate-200 bg-white text-slate-900', body: { runsOffBat: 1 } },
                  { label: 'Double 2', cls: 'border-slate-200 bg-white text-slate-900', body: { runsOffBat: 2 } },
                  { label: 'Triple 3', cls: 'border-slate-200 bg-white text-slate-900', body: { runsOffBat: 3 } },
                  { label: 'FOUR', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800', body: { runsOffBat: 4, shotZone: 'cover' } },
                  { label: 'SIX!', cls: 'border-purple-300 bg-purple-50 text-purple-800', body: { runsOffBat: 6, shotZone: 'mid_wicket' } },
                  { label: 'WICKET', cls: 'border-rose-300 bg-rose-50 text-rose-700', body: { isWicket: true, wicketType: 'bowled' } },
                  { label: 'Wide', cls: 'border-amber-300 bg-amber-50 text-amber-800', body: { extraType: 'wide', extraRuns: 1 } },
                  { label: 'No Ball', cls: 'border-amber-300 bg-amber-50 text-amber-800', body: { extraType: 'no_ball', extraRuns: 1, runsOffBat: 1 } },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    disabled={busy}
                    onClick={() => trigger(btn.label, btn.body)}
                    className={`rounded-xl border py-3 text-xs font-extrabold transition hover:shadow-md disabled:opacity-50 ${btn.cls}`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {isAdmin && sysMetrics && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3" aria-label="System performance monitoring">
          <div className="kb-card rounded-2xl p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              API Latency &amp; Errors
            </h3>
            <p className="mt-2 font-mono-num text-2xl font-extrabold text-slate-900">
              {sysMetrics.api.p50Ms} <span className="text-xs font-medium text-slate-500">ms p50</span>
            </p>
            <div className="mt-2 space-y-1 font-mono-num text-[11px] text-slate-600">
              <p>p95 / max: <strong>{sysMetrics.api.p95Ms} / {sysMetrics.api.maxMs} ms</strong></p>
              <p>Requests: <strong>{sysMetrics.api.totalRequests}</strong></p>
              <p>4xx / 5xx: <strong>{sysMetrics.api.errors4xx} / {sysMetrics.api.errors5xx}</strong></p>
            </div>
          </div>

          <div className="kb-card rounded-2xl p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              WebSocket &amp; Replay Hub
            </h3>
            <p className="mt-2 font-mono-num text-2xl font-extrabold text-emerald-700">
              {sysMetrics.ws.lastBroadcastFanoutMs} <span className="text-xs font-medium text-slate-500">ms fan-out</span>
            </p>
            <div className="mt-2 space-y-1 font-mono-num text-[11px] text-slate-600">
              <p>RAM vs DB replays: <strong>{sysMetrics.ws.replaysFromRam} / {sysMetrics.ws.replaysFromDb}</strong></p>
              <p>Balls broadcast: <strong>{sysMetrics.ws.ballsBroadcast}</strong></p>
              <p>RSS / DB ping: <strong>{sysMetrics.memoryMb} MB · {sysMetrics.dbPing.latencyMs}ms</strong></p>
            </div>
          </div>

          <div className="kb-card-purple rounded-2xl p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-purple-700">
              AI &amp; Safety Guardrails
            </h3>
            <p className="mt-2 font-mono-num text-2xl font-extrabold text-purple-900">
              {sysMetrics.ai.commentaryLlm} <span className="text-xs font-medium text-slate-500">LLM lines</span>
            </p>
            <div className="mt-2 space-y-1 font-mono-num text-[11px] text-slate-700">
              <p>Commentary fallback: <strong>{sysMetrics.ai.commentaryFallback}</strong></p>
              <p>Ask LLM / Fallback / Refused: <strong>{sysMetrics.ai.askLlm} / {sysMetrics.ai.askFallback} / {sysMetrics.ai.askRefused}</strong></p>
              <p>Guardrail / Mod blocks: <strong>{sysMetrics.ai.guardrailBlocks} / {sysMetrics.ai.moderationBlocks}</strong></p>
            </div>
          </div>
        </section>
      )}

      {isAdmin && (
        <section className="kb-card rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldAlert className="h-4 w-4 text-rose-500" />
              Recent Blocked Chat Events ({logs.length})
            </h2>
            <button type="button" onClick={loadLogs} className="text-xs font-bold text-emerald-700 hover:underline">
              Refresh
            </button>
          </div>
          {logs.length === 0 ? (
            <p className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-500">
              No abusive messages blocked yet. Clean stadium!
            </p>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs">
                  <div>
                    <p className="font-bold text-rose-800">
                      {log.userName} <span className="font-normal text-slate-600">· {log.reason}</span>
                    </p>
                    <p className="mt-1 text-slate-700">&ldquo;{log.text}&rdquo;</p>
                  </div>
                  <span className="rounded bg-white px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase text-slate-500 border border-slate-200">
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

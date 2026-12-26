import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Shield, ShieldAlert, X, Zap } from 'lucide-react';
import { api } from '../lib/api';
import type { ModerationLog } from '../types';

interface AdminDrawerProps {
  open: boolean;
  matchId: string;
  simulatorRunning: boolean;
  onClose: () => void;
  onActionDone: (msg: string) => void;
}

export function AdminDrawer({ open, matchId, simulatorRunning, onClose, onActionDone }: AdminDrawerProps) {
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(simulatorRunning);
  const [logs, setLogs] = useState<ModerationLog[]>([]);

  useEffect(() => {
    setRunning(simulatorRunning);
  }, [simulatorRunning]);

  useEffect(() => {
    if (!open) return;
    api
      .moderationLogs(matchId)
      .then((res) => setLogs(res.logs))
      .catch(() => setLogs([]));
  }, [open, matchId]);

  if (!open) return null;

  const trigger = async (label: string, payload?: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api.simulateBall(matchId, payload);
      onActionDone(`Simulated: ${label}`);
    } catch (err) {
      onActionDone((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleSim = async () => {
    setBusy(true);
    try {
      const res = await api.toggleSimulator(matchId, !running);
      setRunning(res.simulatorRunning);
      onActionDone(res.simulatorRunning ? 'Auto-simulator resumed' : 'Auto-simulator paused');
    } finally {
      setBusy(false);
    }
  };

  const resetCycle = async () => {
    setBusy(true);
    try {
      await api.resetMatch(matchId);
      onActionDone('Started fresh match cycle (seq keeps incrementing)');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Admin match console"
    >
      <div className="glass-panel flex h-full w-full max-w-md flex-col p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white">Admin Match Console</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin panel"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 overflow-y-auto feed-scroll pr-1">
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={toggleSim}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:border-emerald-500/50"
            >
              {running ? <Pause className="h-3.5 w-3.5 text-amber-400" /> : <Play className="h-3.5 w-3.5 text-emerald-400" />}
              {running ? 'Pause auto-loop' : 'Resume auto-loop'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={resetCycle}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:border-sky-500/50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Cycle
            </button>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              Manual Delivery Triggers
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Random', cls: 'bg-slate-800 text-white', body: {} },
                { label: 'Dot •', cls: 'bg-slate-800 text-slate-300', body: { runsOffBat: 0 } },
                { label: 'Single 1', cls: 'bg-slate-800 text-slate-100', body: { runsOffBat: 1 } },
                { label: 'FOUR', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40', body: { runsOffBat: 4, shotZone: 'cover' } },
                { label: 'SIX!', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40', body: { runsOffBat: 6, shotZone: 'mid_wicket' } },
                { label: 'WICKET', cls: 'bg-rose-500/25 text-rose-300 border-rose-500/40', body: { isWicket: true, wicketType: 'bowled' } },
                { label: 'Wide', cls: 'bg-violet-500/20 text-violet-300 border-violet-500/40', body: { extraType: 'wide', extraRuns: 1 } },
                { label: 'No Ball', cls: 'bg-violet-500/20 text-violet-300 border-violet-500/40', body: { extraType: 'no_ball', extraRuns: 1, runsOffBat: 1 } },
                { label: 'Double 2', cls: 'bg-slate-800 text-slate-100', body: { runsOffBat: 2 } },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  disabled={busy}
                  onClick={() => trigger(btn.label, btn.body)}
                  className={`rounded-xl border border-slate-700 py-2 text-xs font-bold transition hover:brightness-125 disabled:opacity-50 ${btn.cls}`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              Blocked Chat Audit Log ({logs.length})
            </p>
            {logs.length === 0 ? (
              <p className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-500">
                No abusive messages blocked yet. Clean stadium!
              </p>
            ) : (
              <div className="space-y-2">
                {logs.map((log) => (
                  <div key={log.id} className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-2.5 text-xs">
                    <div className="flex items-center justify-between text-[11px] text-rose-300">
                      <span className="font-bold">{log.userName}</span>
                      <span className="font-mono-num uppercase">{log.method}</span>
                    </div>
                    <p className="mt-1 text-slate-300">&ldquo;{log.text}&rdquo;</p>
                    <p className="mt-1 text-[11px] text-slate-400">{log.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

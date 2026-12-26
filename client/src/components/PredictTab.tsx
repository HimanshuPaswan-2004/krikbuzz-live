import { useState } from 'react';
import { Award, CheckCircle2, Clock, Flame, Lock, Trophy } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import type {
  LeaderboardEntry,
  MatchDetailPayload,
  PredictionBucket,
  PredictionRecord,
  User,
} from '../types';

interface PredictTabProps {
  matchId: string;
  detail: MatchDetailPayload;
  user: User | null;
  myPredictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  onRequireAuth: () => void;
  onPredicted: (pred: PredictionRecord) => void;
}

const BUCKET_META: Array<{ id: PredictionBucket; title: string; subtitle: string; ring: string }> = [
  { id: '0-5', title: '0–5 runs', subtitle: 'Tight over / wicket', ring: 'hover:border-sky-400/60' },
  { id: '6-10', title: '6–10 runs', subtitle: 'Steady rotation', ring: 'hover:border-emerald-400/60' },
  { id: '11+', title: '11+ runs', subtitle: 'Boundary blitz!', ring: 'hover:border-amber-400/60' },
];

export function PredictTab({
  matchId,
  detail,
  user,
  myPredictions,
  leaderboard,
  onRequireAuth,
  onPredicted,
}: PredictTabProps) {
  const sb = detail.scoreboard;
  const openOver = Math.min(detail.match.maxOvers, sb.nextPredictableOver);
  const canPredictThisInnings = sb.status !== 'completed' && sb.nextPredictableOver <= detail.match.maxOvers;
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const alreadyPredictedForOpen = myPredictions.find(
    (p) => p.cycle === detail.match.cycle && p.innings === sb.innings && p.over === openOver,
  );

  const ballsLeftInCurrentOver = 6 - sb.currentOverBalls;

  const handleSubmit = async (bucket: PredictionBucket) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSelectedBucket(bucket);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await api.predict(matchId, sb.innings, openOver, bucket);
      onPredicted(res.prediction);
      setFeedback({
        kind: 'ok',
        text: `Locked "${bucket}" for Innings ${sb.innings}, Over ${openOver}!`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Next-Over Prediction Card */}
      <section className="glass-panel rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Predict Next Over Runs</h2>
            <p className="text-xs text-slate-400">
              Exact bucket: <strong className="text-emerald-300">+10 pts</strong> · Adjacent:{' '}
              <strong className="text-amber-300">+3 pts</strong>
            </p>
          </div>
          {canPredictThisInnings ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300 font-mono-num">
              <Clock className="h-3.5 w-3.5" />
              Over {openOver} · locks in {sb.legalBalls === 0 ? '1st ball' : `${ballsLeftInCurrentOver}b`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
              <Lock className="h-3 w-3" /> Innings locked
            </span>
          )}
        </div>

        {/* Visual progress bar of current over */}
        <div className="mt-3 flex gap-1">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                n <= sb.currentOverBalls ? 'bg-emerald-400' : 'bg-slate-800'
              }`}
            />
          ))}
        </div>

        {alreadyPredictedForOpen ? (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
            <div className="flex items-center gap-2 text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>
                You locked <strong className="font-mono-num">{alreadyPredictedForOpen.bucket}</strong> for{' '}
                Innings {alreadyPredictedForOpen.innings}, Over {alreadyPredictedForOpen.over}.
              </span>
            </div>
            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-300">
              Locked
            </span>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {BUCKET_META.map((b) => (
              <button
                key={b.id}
                type="button"
                disabled={submitting || !canPredictThisInnings}
                onClick={() => handleSubmit(b.id)}
                className={`rounded-xl border border-slate-700/80 bg-slate-900/75 p-3 text-center transition disabled:opacity-45 ${b.ring} ${
                  selectedBucket === b.id ? 'border-emerald-500/60 bg-emerald-500/10' : ''
                }`}
              >
                <p className="font-mono-num text-sm font-extrabold text-white">{b.title}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">{b.subtitle}</p>
              </button>
            ))}
          </div>
        )}

        {!user && (
          <p className="mt-3 text-center text-[11px] text-slate-400">
            <button type="button" onClick={onRequireAuth} className="font-bold text-emerald-400 underline">
              Sign in
            </button>{' '}
            to lock predictions and compete on the live leaderboard.
          </p>
        )}

        {feedback && (
          <p
            className={`mt-3 rounded-lg px-3 py-2 text-xs ${
              feedback.kind === 'ok'
                ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border border-rose-500/30 bg-rose-500/10 text-rose-200'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </section>

      {/* My Predictions History */}
      {user && myPredictions.length > 0 && (
        <section className="glass-panel rounded-2xl p-4">
          <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Award className="h-3.5 w-3.5 text-sky-400" />
            Your Predictions ({myPredictions.length})
          </h3>
          <div className="space-y-1.5 max-h-48 overflow-y-auto feed-scroll pr-1">
            {myPredictions.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs"
              >
                <span className="font-mono-num text-slate-200">
                  Inn {p.innings} · O{p.over} · <strong>{p.bucket}</strong>
                </span>
                {p.status === 'scored' ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold font-mono-num ${
                      p.pointsAwarded === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.pointsAwarded === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    +{p.pointsAwarded} ({p.actualRuns}r)
                  </span>
                ) : (
                  <span className="text-[11px] text-sky-300">Pending</span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Leaderboard */}
      <section className="glass-panel rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
            <Trophy className="h-4 w-4 text-amber-400" />
            Live Leaderboard
          </h3>
          <span className="text-[11px] text-slate-400">Updated after every over</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-5 text-center text-xs text-slate-500">
            No scored predictions yet. Lock the next over above to claim #1!
          </p>
        ) : (
          <div className="space-y-2">
            {leaderboard.map((row) => (
              <div
                key={row.userId}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs ${
                  row.rank === 1
                    ? 'border-amber-400/40 bg-amber-500/10'
                    : 'border-slate-800 bg-slate-900/50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono-num text-[11px] font-extrabold ${
                      row.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : row.rank === 2
                          ? 'bg-slate-300 text-slate-950'
                          : row.rank === 3
                            ? 'bg-orange-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {row.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white flex items-center gap-1">
                      {row.name}
                      {row.streak >= 2 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/20 px-1 py-0.5 text-[10px] text-rose-300">
                          <Flame className="h-2.5 w-2.5" />
                          {row.streak}
                        </span>
                      )}
                    </p>
                    <p className="text-[10px] text-slate-400 font-mono-num">
                      {row.exactHits} exact · {row.adjacentHits} close · {row.totalPredictions} played
                    </p>
                  </div>
                </div>
                <span className="font-mono-num text-sm font-extrabold text-emerald-300">
                  {row.points} <span className="text-[10px] font-normal text-slate-400">pts</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

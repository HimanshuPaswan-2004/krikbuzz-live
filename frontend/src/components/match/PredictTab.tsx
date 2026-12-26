import { useState } from 'react';
import { Award, CheckCircle2, Clock, Flame, Lock, Trophy } from 'lucide-react';
import { ApiError, api } from '../../lib/api';
import type {
  LeaderboardEntry,
  MatchDetailPayload,
  PredictionBucket,
  PredictionRecord,
  User,
} from '../../types';

interface PredictTabProps {
  matchId: string;
  detail: MatchDetailPayload;
  user: User | null;
  myPredictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  onRequireAuth: () => void;
  onPredicted: (pred: PredictionRecord) => void;
  fullPage?: boolean;
}

const BUCKET_META: Array<{ id: PredictionBucket; title: string; subtitle: string }> = [
  { id: '0-5', title: '0–5 runs', subtitle: 'Tight over / wicket' },
  { id: '6-10', title: '6–10 runs', subtitle: 'Steady rotation' },
  { id: '11+', title: '11+ runs', subtitle: 'Boundary blitz!' },
];

/**
 * Matches Panel 7 (Predictions & Leaderboard):
 * Clean white two-column card with green selected bucket & Top Predictors list.
 */
export function PredictTab({
  matchId,
  detail,
  user,
  myPredictions,
  leaderboard,
  onRequireAuth,
  onPredicted,
  fullPage = false,
}: PredictTabProps) {
  const sb = detail.scoreboard;
  const openOver = Math.min(detail.match.maxOvers, sb.nextPredictableOver);
  const canPredict = sb.status !== 'completed' && sb.nextPredictableOver <= detail.match.maxOvers;
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const alreadyPredicted = myPredictions.find(
    (p) => p.cycle === detail.match.cycle && p.innings === sb.innings && p.over === openOver,
  );
  const ballsLeft = 6 - sb.currentOverBalls;

  const handleSubmit = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await api.predict(matchId, sb.innings, openOver, selectedBucket);
      onPredicted(res.prediction);
      setFeedback({ kind: 'ok', text: `Locked "${selectedBucket}" for Innings ${sb.innings}, Over ${openOver}!` });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof ApiError ? err.message : 'Could not save prediction.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`grid grid-cols-1 gap-5 ${fullPage ? 'lg:grid-cols-[1.2fr_0.9fr] lg:items-start' : ''}`}>
      <div className="space-y-4">
        <section className="kb-card rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Predict Next Over Runs</h2>
              <p className="text-xs text-slate-500">
                Exact: <strong className="text-emerald-700">+10 pts</strong> · Adjacent:{' '}
                <strong className="text-purple-700">+3 pts</strong>
              </p>
            </div>
            {canPredict ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700 font-mono-num">
                <Clock className="h-3.5 w-3.5" />
                Over {openOver} · {sb.legalBalls === 0 ? 'open' : `${ballsLeft}b left`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
                <Lock className="h-3 w-3" /> Innings locked
              </span>
            )}
          </div>

          <div className="mt-3 flex gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  n <= sb.currentOverBalls ? 'bg-emerald-500' : 'bg-slate-200'
                }`}
              />
            ))}
          </div>

          {alreadyPredicted ? (
            <div className="kb-card-mint mt-5 flex items-center justify-between rounded-2xl p-4 text-xs">
              <div className="flex items-center gap-2 text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>
                  Locked <strong className="font-mono-num">{alreadyPredicted.bucket}</strong> for Inn{' '}
                  {alreadyPredicted.innings}, Over {alreadyPredicted.over}.
                </span>
              </div>
              <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                Locked
              </span>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-2.5">
                {BUCKET_META.map((b) => {
                  const active = selectedBucket === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      disabled={!canPredict}
                      onClick={() => setSelectedBucket(b.id)}
                      className={`min-h-[64px] rounded-2xl border-2 px-2 py-3 text-center transition disabled:opacity-45 sm:p-3.5 ${
                        active
                          ? 'border-emerald-600 bg-emerald-50 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <p className="font-mono-num text-xs font-extrabold text-slate-900 sm:text-sm">{b.title}</p>
                      <p className="mt-0.5 text-[10px] leading-tight text-slate-500">{b.subtitle}</p>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={submitting || !canPredict}
                onClick={() => void handleSubmit()}
                className="kb-btn-green mt-4 w-full rounded-xl py-2.5 text-sm font-bold transition disabled:opacity-50"
              >
                {submitting ? 'Submitting…' : user ? `Submit Prediction (${selectedBucket})` : 'Sign In to Predict'}
              </button>
            </>
          )}

          {feedback && (
            <p
              className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold ${
                feedback.kind === 'ok'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </section>

        {user && myPredictions.length > 0 && (
          <section className="kb-card rounded-2xl p-5">
            <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              <Award className="h-4 w-4 text-emerald-600" />
              Your Predictions ({myPredictions.length})
            </h3>
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1 feed-scroll">
              {myPredictions.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-mono-num text-slate-700">
                    Inn {p.innings} · O{p.over} · <strong className="text-slate-900">{p.bucket}</strong>
                  </span>
                  {p.status === 'scored' ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold font-mono-num ${
                        p.pointsAwarded === 10
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.pointsAwarded === 3
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      +{p.pointsAwarded} ({p.actualRuns}r)
                    </span>
                  ) : (
                    <span className="font-semibold text-amber-600">Pending</span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Top Predictors Leaderboard (Panel 7 right column) */}
      <section className="kb-card rounded-3xl p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
            <Trophy className="h-4 w-4 text-amber-500" />
            Top Predictors
          </h3>
          <span className="text-[11px] font-medium text-slate-400">Live rankings</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            No scored predictions yet. Lock the next over to claim #1!
          </p>
        ) : (
          <div className="space-y-2">
            {leaderboard.map((row) => (
              <div
                key={row.userId}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                  row.rank === 1 ? 'border-amber-200 bg-amber-50/70' : 'border-slate-100 bg-slate-50/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono-num text-[11px] font-extrabold ${
                      row.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : row.rank === 2
                          ? 'bg-slate-300 text-slate-900'
                          : row.rank === 3
                            ? 'bg-orange-300 text-slate-950'
                            : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {row.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate font-bold text-slate-900">
                      {row.name}
                      {row.streak >= 2 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1 text-[10px] text-rose-600">
                          <Flame className="h-2.5 w-2.5" />
                          {row.streak}
                        </span>
                      )}
                    </p>
                    <p className="font-mono-num text-[10px] text-slate-500">
                      {row.exactHits} exact · {row.adjacentHits} close · {row.totalPredictions} played
                    </p>
                  </div>
                </div>
                <span className="font-mono-num text-sm font-extrabold text-emerald-700">
                  {row.points} <span className="text-[10px] font-normal text-slate-500">pts</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

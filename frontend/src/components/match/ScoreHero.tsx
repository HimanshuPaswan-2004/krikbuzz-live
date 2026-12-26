import { MapPin, Trophy } from 'lucide-react';
import type { BallEvent, MatchDetailPayload } from '../../types';

interface ScoreHeroProps {
  detail: MatchDetailPayload;
  balls: BallEvent[];
  flashKind: 'none' | 'score' | 'boundary' | 'wicket';
  onSelectBall: (ball: BallEvent) => void;
  isOfflineSnapshot: boolean;
  offlineSavedAt: string | null;
  onReconnectNow?: () => void;
}

function ballChip(ball: BallEvent): { label: string; cls: string } {
  if (ball.isWicket) return { label: 'W', cls: 'bg-rose-600 text-white border-rose-600' };
  if (ball.runsOffBat === 6) return { label: '6', cls: 'bg-purple-600 text-white border-purple-600 font-extrabold' };
  if (ball.runsOffBat === 4) return { label: '4', cls: 'bg-emerald-600 text-white border-emerald-600 font-extrabold' };
  if (ball.extraType === 'wide') return { label: 'WD', cls: 'bg-amber-50 text-amber-800 border-amber-300' };
  if (ball.extraType === 'no_ball') return { label: 'NB', cls: 'bg-amber-50 text-amber-800 border-amber-300' };
  if (ball.totalRuns === 0) return { label: '0', cls: 'bg-slate-100 text-slate-500 border-slate-300' };
  return { label: String(ball.totalRuns), cls: 'bg-white text-slate-800 border-slate-300' };
}

/**
 * Matches Panel 3 (Live Match Centre hero card):
 * Crisp white card, red LIVE pill, team badges, mint chase bar,
 * current over balls strip, Batters/Bowler & Win Probability donut ring.
 */
export function ScoreHero({
  detail,
  balls,
  flashKind,
  onSelectBall,
  isOfflineSnapshot,
  offlineSavedAt,
  onReconnectNow,
}: ScoreHeroProps) {
  const { match, scoreboard: sb } = detail;
  const flashClass =
    flashKind === 'wicket'
      ? 'flash-wicket border-rose-400'
      : flashKind === 'boundary'
        ? 'flash-boundary border-emerald-400'
        : flashKind === 'score'
          ? 'flash-score'
          : '';

  const battingTeamObj = sb.innings === 1 ? match.teamA : match.teamB;
  const bowlingTeamObj = sb.innings === 1 ? match.teamB : match.teamA;
  const recentStrip = balls.slice(0, 12).reverse();

  // Donut Ring SVG math
  const r = 34;
  const circ = 2 * Math.PI * r;
  const batDash = (Math.max(0, Math.min(100, sb.winProbBatting)) / 100) * circ;

  return (
    <section
      aria-label="Live match scoreboard"
      className={`kb-card overflow-hidden rounded-3xl p-5 sm:p-6 transition-colors ${flashClass}`}
    >
      {isOfflineSnapshot && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          <span>
            Offline PWA snapshot · last saved seq <strong className="font-mono-num">#{match.lastSeq}</strong>
            {offlineSavedAt ? ` at ${new Date(offlineSavedAt).toLocaleTimeString()}` : ''}
          </span>
          {onReconnectNow && (
            <button
              type="button"
              onClick={onReconnectNow}
              className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
            >
              Reconnect Now
            </button>
          )}
        </div>
      )}

      {/* Top metadata row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-white uppercase">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            LIVE
          </span>
          <h1 className="text-sm font-extrabold text-slate-900 sm:text-base">{match.title}</h1>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
          <MapPin className="h-3.5 w-3.5 text-slate-400" />
          {match.venue} · Cycle #{match.cycle}
        </span>
      </div>

      {/* Main score + Win Prob Donut row */}
      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[1.5fr_auto] lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-6">
            {/* Batting team */}
            <div className="flex items-center gap-3">
              <span
                className="flex h-11 w-11 items-center justify-center rounded-full text-xs font-extrabold text-white shadow-sm"
                style={{ background: battingTeamObj.color }}
              >
                {sb.battingTeamCode}
              </span>
              <div>
                <p className="text-xs font-bold text-slate-500">{sb.battingTeam}</p>
                <div className="flex items-baseline gap-2" aria-live="polite">
                  <span className="font-mono-num text-3xl font-extrabold text-slate-900 sm:text-4xl">
                    {sb.runs}/{sb.wickets}
                  </span>
                  <span className="font-mono-num text-sm font-semibold text-slate-500">
                    ({sb.overs} ov)
                  </span>
                </div>
              </div>
            </div>

            {/* First innings / bowling team */}
            {sb.firstInnings && sb.innings === 2 ? (
              <div className="flex items-center gap-3 border-l border-slate-200 pl-6">
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-extrabold text-slate-900 shadow-sm"
                  style={{ background: bowlingTeamObj.color }}
                >
                  {bowlingTeamObj.code}
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-500">{match.teamA.name}</p>
                  <p className="font-mono-num text-lg font-extrabold text-slate-800">
                    {sb.firstInnings.runs}/{sb.firstInnings.wickets}{' '}
                    <span className="text-xs font-medium text-slate-500">({sb.firstInnings.overs})</span>
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 border-l border-slate-200 pl-6">
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-extrabold text-slate-900 shadow-sm"
                  style={{ background: bowlingTeamObj.color }}
                >
                  {bowlingTeamObj.code}
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-500">{bowlingTeamObj.name}</p>
                  <p className="text-xs font-semibold text-slate-600">Bowling</p>
                </div>
              </div>
            )}
          </div>

          {/* Mint status bar matching Panel 3 */}
          <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-center text-xs font-bold text-emerald-800 sm:text-sm">
            {sb.resultText ? (
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-emerald-600" />
                {sb.resultText}
              </span>
            ) : sb.target !== null && sb.runsNeeded !== null ? (
              <>
                {sb.battingTeam} need <strong className="font-mono-num">{sb.runsNeeded}</strong> runs in{' '}
                <strong className="font-mono-num">{sb.ballsRemaining}</strong> balls (Target {sb.target} · RRR {sb.requiredRunRate?.toFixed(2)})
              </>
            ) : (
              <>
                {match.tossSummary} · CRR <strong className="font-mono-num">{sb.runRate.toFixed(2)}</strong> · P&apos;ship{' '}
                <strong className="font-mono-num">{sb.partnershipRuns}({sb.partnershipBalls})</strong>
              </>
            )}
          </div>
        </div>

        {/* Win Probability Donut Card */}
        <div className="kb-card-soft flex items-center gap-4 rounded-2xl px-4 py-3">
          <div className="relative h-20 w-20 shrink-0">
            <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90" role="img" aria-label="Win probability">
              <circle cx="44" cy="44" r={r} fill="none" stroke="#e2e8f0" strokeWidth="9" />
              <circle
                cx="44"
                cy="44"
                r={r}
                fill="none"
                stroke="#16a34a"
                strokeWidth="9"
                strokeDasharray={`${batDash} ${circ}`}
                strokeLinecap="round"
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono-num text-sm font-extrabold text-slate-900">
                {sb.winProbBatting}%
              </span>
              <span className="text-[9px] font-bold text-slate-500">{sb.battingTeamCode}</span>
            </div>
          </div>
          <div className="text-xs">
            <p className="font-extrabold text-slate-800">Win Probability</p>
            <p className="mt-1 font-semibold text-emerald-700">
              {sb.battingTeamCode}: <span className="font-mono-num">{sb.winProbBatting}%</span>
            </p>
            <p className="font-semibold text-slate-500">
              {bowlingTeamObj.code}: <span className="font-mono-num">{100 - sb.winProbBatting}%</span>
            </p>
          </div>
        </div>
      </div>

      {/* Bottom strip: Recent Balls + Batters + Bowler (Panel 3) */}
      <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-[1.2fr_1fr_0.9fr]">
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Recent Deliveries <span className="font-mono-num text-slate-400">({sb.overs} ov)</span>
          </p>
          {recentStrip.length === 0 ? (
            <p className="text-xs text-slate-400">Waiting for first ball…</p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {recentStrip.map((b) => {
                const chip = ballChip(b);
                return (
                  <button
                    key={b.seq}
                    type="button"
                    onClick={() => onSelectBall(b)}
                    title={`Seq #${b.seq} · ${b.batter} vs ${b.bowler}`}
                    className={`animate-ball-pop flex h-7 min-w-[28px] items-center justify-center rounded-full border px-1.5 text-[11px] font-bold font-mono-num transition hover:scale-110 ${chip.cls}`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="md:border-l md:border-slate-100 md:pl-4">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Batters
          </p>
          {sb.striker ? (
            <div className="space-y-1 text-xs">
              <div className="flex justify-between gap-2">
                <span className="truncate font-bold text-slate-900">
                  {sb.striker.name} <span className="text-emerald-600">*</span>
                </span>
                <span className="font-mono-num font-bold text-slate-900">
                  {sb.striker.runs} <span className="font-normal text-slate-500">({sb.striker.balls})</span>
                </span>
              </div>
              {sb.nonStriker && (
                <div className="flex justify-between gap-2 text-slate-600">
                  <span className="truncate">{sb.nonStriker.name}</span>
                  <span className="font-mono-num">
                    {sb.nonStriker.runs} <span className="text-slate-400">({sb.nonStriker.balls})</span>
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400">—</p>
          )}
        </div>

        <div className="md:border-l md:border-slate-100 md:pl-4">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Bowler
          </p>
          {sb.currentBowler ? (
            <div className="text-xs">
              <div className="flex justify-between gap-2">
                <span className="truncate font-bold text-slate-900">{sb.currentBowler.name}</span>
                <span className="font-mono-num font-bold text-emerald-700">
                  {sb.currentBowler.wickets}/{sb.currentBowler.runs}
                </span>
              </div>
              <p className="mt-1 font-mono-num text-[11px] text-slate-500">
                {sb.currentBowler.overs} ov · econ {sb.currentBowler.economy.toFixed(2)}
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-400">—</p>
          )}
        </div>
      </div>
    </section>
  );
}

import { Flame, MapPin, Radio, Trophy } from 'lucide-react';
import type { BallEvent, MatchDetailPayload } from '../types';

interface ScoreHeroProps {
  detail: MatchDetailPayload;
  balls: BallEvent[];
  flashKind: 'none' | 'score' | 'boundary' | 'wicket';
  onSelectBall: (ball: BallEvent) => void;
  isOfflineSnapshot: boolean;
  offlineSavedAt: string | null;
}

function ballChip(ball: BallEvent): { label: string; cls: string } {
  if (ball.isWicket) return { label: 'W', cls: 'bg-rose-500 text-white border-rose-400 shadow-rose-500/30 shadow-sm' };
  if (ball.runsOffBat === 6) return { label: '6', cls: 'bg-amber-400 text-slate-950 border-amber-300 font-extrabold shadow-amber-400/30 shadow-sm' };
  if (ball.runsOffBat === 4) return { label: '4', cls: 'bg-sky-400 text-slate-950 border-sky-300 font-extrabold' };
  if (ball.extraType === 'wide') return { label: 'WD', cls: 'bg-violet-500/25 text-violet-200 border-violet-500/40' };
  if (ball.extraType === 'no_ball') return { label: 'NB', cls: 'bg-violet-500/25 text-violet-200 border-violet-500/40' };
  if (ball.totalRuns === 0) return { label: '•', cls: 'bg-slate-800/90 text-slate-400 border-slate-700' };
  return { label: String(ball.totalRuns), cls: 'bg-slate-700/80 text-slate-100 border-slate-600/80' };
}

export function ScoreHero({
  detail,
  balls,
  flashKind,
  onSelectBall,
  isOfflineSnapshot,
  offlineSavedAt,
}: ScoreHeroProps) {
  const { match, scoreboard: sb } = detail;
  const flashClass =
    flashKind === 'wicket'
      ? 'flash-wicket border-rose-500/50'
      : flashKind === 'boundary'
        ? 'flash-boundary border-amber-400/50'
        : flashKind === 'score'
          ? 'flash-score'
          : '';

  const battingTeamObj = sb.innings === 1 ? match.teamA : match.teamB;
  const bowlingTeamObj = sb.innings === 1 ? match.teamB : match.teamA;
  const recentStrip = balls.slice(0, 12).reverse();

  return (
    <section
      aria-label="Live match scoreboard"
      className={`glass-panel relative overflow-hidden rounded-2xl p-4 sm:p-5 transition-colors ${flashClass}`}
    >
      {/* Ambient top glow */}
      <div
        className="pointer-events-none absolute -top-20 right-0 h-44 w-72 rounded-full blur-3xl opacity-20"
        style={{ background: battingTeamObj.color }}
      />

      {isOfflineSnapshot && (
        <div className="mb-3 flex items-center justify-between rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200">
          <span>Offline PWA mode — showing cached scorecard</span>
          {offlineSavedAt && (
            <span className="font-mono-num text-[11px] opacity-80">
              {new Date(offlineSavedAt).toLocaleTimeString()}
            </span>
          )}
        </div>
      )}

      {/* Match meta row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-800/80 px-2 py-0.5 font-semibold text-slate-200">
            <Radio className="h-3 w-3 text-emerald-400" />
            {match.format} · Cycle #{match.cycle}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3" />
            {match.venue}
          </span>
        </div>
        <span className="font-medium text-slate-300">
          {sb.status === 'innings_break'
            ? 'Innings Break'
            : sb.status === 'completed'
              ? 'Match Complete'
              : `Innings ${sb.innings} of 2`}
        </span>
      </div>

      {/* Main score display */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 w-11 items-center justify-center rounded-lg text-xs font-extrabold tracking-wider text-slate-950"
              style={{ background: battingTeamObj.color }}
            >
              {sb.battingTeamCode}
            </span>
            <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
              {sb.battingTeam}
            </h1>
            {sb.firstInnings && sb.innings === 2 && (
              <span className="ml-auto rounded-lg bg-slate-900/80 px-2 py-0.5 text-xs text-slate-300 font-mono-num">
                {match.teamA.code} {sb.firstInnings.runs}/{sb.firstInnings.wickets} ({sb.firstInnings.overs})
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1" aria-live="polite">
            <span className="font-mono-num text-4xl font-bold tracking-tight text-white sm:text-5xl">
              {sb.runs}/{sb.wickets}
            </span>
            <span className="font-mono-num text-lg font-semibold text-slate-300 sm:text-xl">
              ({sb.overs} <span className="text-sm font-normal text-slate-400">/ {match.maxOvers} ov</span>)
            </span>
            <div className="flex items-center gap-3 text-xs font-mono-num text-slate-300">
              <span>
                CRR <strong className="text-emerald-300">{sb.runRate.toFixed(2)}</strong>
              </span>
              {sb.requiredRunRate !== null && (
                <span>
                  RRR <strong className="text-amber-300">{sb.requiredRunRate.toFixed(2)}</strong>
                </span>
              )}
              <span>
                P&apos;ship <strong className="text-white">{sb.partnershipRuns}({sb.partnershipBalls})</strong>
              </span>
            </div>
          </div>

          {/* Chase / status line */}
          <div className="mt-2 text-sm font-medium">
            {sb.resultText ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <Trophy className="h-4 w-4" />
                {sb.resultText}
              </span>
            ) : sb.target !== null && sb.runsNeeded !== null ? (
              <span className="text-amber-300">
                Need <strong className="font-mono-num">{sb.runsNeeded}</strong> runs from{' '}
                <strong className="font-mono-num">{sb.ballsRemaining}</strong> balls (Target {sb.target})
              </span>
            ) : (
              <span className="text-slate-400">{match.tossSummary}</span>
            )}
          </div>
        </div>

        {/* Crease match-up */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <div className="glass-subtle rounded-xl p-3">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              At The Crease
            </p>
            {sb.striker ? (
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-white">
                    {sb.striker.name} <span className="text-emerald-400">*</span>
                  </span>
                  <span className="font-mono-num shrink-0 font-bold text-emerald-300">
                    {sb.striker.runs}
                    <span className="font-normal text-slate-400">({sb.striker.balls})</span>
                  </span>
                </div>
                {sb.nonStriker && (
                  <div className="flex items-center justify-between gap-2 text-slate-300">
                    <span className="truncate">{sb.nonStriker.name}</span>
                    <span className="font-mono-num shrink-0">
                      {sb.nonStriker.runs}
                      <span className="text-slate-500">({sb.nonStriker.balls})</span>
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Waiting for first ball…</p>
            )}
          </div>

          <div className="glass-subtle rounded-xl p-3">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Current Bowler
            </p>
            {sb.currentBowler ? (
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-white">{sb.currentBowler.name}</span>
                  <span className="font-mono-num shrink-0 font-bold text-sky-300">
                    {sb.currentBowler.wickets}/{sb.currentBowler.runs}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-3 text-[11px] font-mono-num text-slate-400">
                  <span>{sb.currentBowler.overs} ov</span>
                  <span>econ {sb.currentBowler.economy.toFixed(2)}</span>
                  <span>{sb.currentBowler.dots} dots</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Ready to bowl…</p>
            )}
          </div>
        </div>
      </div>

      {/* Win Probability Tug-of-War Bar */}
      <div className="mt-4">
        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
          <span className="flex items-center gap-1" style={{ color: battingTeamObj.accent }}>
            <Flame className="h-3 w-3" />
            {sb.battingTeamCode} {sb.winProbBatting}%
          </span>
          <span className="text-[10px] uppercase tracking-wider text-slate-500">
            Live Win Probability
          </span>
          <span style={{ color: bowlingTeamObj.accent }}>
            {100 - sb.winProbBatting}% {bowlingTeamObj.code}
          </span>
        </div>
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="transition-all duration-500 ease-out"
            style={{ width: `${sb.winProbBatting}%`, background: battingTeamObj.color }}
          />
          <div
            className="transition-all duration-500 ease-out"
            style={{ width: `${100 - sb.winProbBatting}%`, background: bowlingTeamObj.color }}
          />
        </div>
      </div>

      {/* Recent 12 balls interactive strip */}
      {recentStrip.length > 0 && (
        <div className="mt-3.5 flex items-center gap-2 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Last {recentStrip.length}
          </span>
          <div className="flex items-center gap-1.5">
            {recentStrip.map((b) => {
              const chip = ballChip(b);
              return (
                <button
                  key={b.seq}
                  type="button"
                  onClick={() => onSelectBall(b)}
                  title={`Seq #${b.seq} · ${b.batter} vs ${b.bowler}`}
                  className={`animate-ball-pop flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold font-mono-num transition hover:scale-110 ${chip.cls}`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

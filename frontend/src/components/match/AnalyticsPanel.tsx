import { useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  Flame,
  MapPin,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import type { MatchDetailPayload } from '../../types';

/**
 * Analytics & Insights panel:
 * - Live Match Momentum (last 12 legal balls vs overall CRR, phase, boundary %, dot %)
 * - Match Info & Win Probability Donut
 * - Run Rate Trend Line Chart
 * - Side-by-Side Player Comparison (strictly from stored batters/bowlers)
 * - Grounded Key Insights with source seq range
 */
export function AnalyticsPanel({ detail }: { detail: MatchDetailPayload }) {
  const { match, scoreboard: sb, momentum } = detail;
  const overs = detail.oversSummary[sb.innings] || [];
  const batTeam = sb.innings === 1 ? match.teamA : match.teamB;
  const bowlTeam = sb.innings === 1 ? match.teamB : match.teamA;

  const allBatters = useMemo(
    () => [...(detail.battingCard[1] || []), ...(detail.battingCard[2] || [])],
    [detail.battingCard],
  );
  const allBowlers = useMemo(
    () => [...(detail.bowlingCard[1] || []), ...(detail.bowlingCard[2] || [])],
    [detail.bowlingCard],
  );

  const [compareMode, setCompareMode] = useState<'batters' | 'bowlers'>('batters');
  const [leftIdx, setLeftIdx] = useState(0);
  const [rightIdx, setRightIdx] = useState(1);

  const r = 46;
  const circ = 2 * Math.PI * r;
  const batPct = Math.max(0, Math.min(100, sb.winProbBatting));
  const batDash = (batPct / 100) * circ;

  let cumRuns = 0;
  let cumBalls = 0;
  const points = overs.map((ov) => {
    cumRuns += ov.runs;
    cumBalls += ov.legalBalls;
    return { over: ov.over, rr: cumBalls > 0 ? (cumRuns / cumBalls) * 6 : 0 };
  });
  const maxRR = Math.max(12, ...points.map((p) => p.rr));
  const chartW = 360;
  const chartH = 140;
  const padL = 28;
  const padB = 22;
  const innerW = chartW - padL - 12;
  const innerH = chartH - padB - 14;
  const polyline = points
    .map((pt, i) => {
      const x = padL + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
      const y = 12 + innerH - (pt.rr / maxRR) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const insights: string[] = [];
  if (sb.winProbBatting >= 60) insights.push(`${sb.battingTeam} hold a strong edge at ${sb.winProbBatting}% win probability.`);
  else if (sb.winProbBatting <= 40) insights.push(`${sb.bowlingTeam} lead the contest at ${100 - sb.winProbBatting}% win probability.`);
  else insights.push(`Tight contest: ${sb.battingTeamCode} ${sb.winProbBatting}% vs ${bowlTeam.code} ${100 - sb.winProbBatting}%.`);
  if (sb.striker && sb.striker.balls > 0) {
    insights.push(`${sb.striker.name} is at the crease on ${sb.striker.runs} (${sb.striker.balls}b, SR ${sb.striker.strikeRate.toFixed(1)}).`);
  }
  if (sb.requiredRunRate !== null) {
    insights.push(`CRR (${sb.runRate.toFixed(2)}) vs RRR (${sb.requiredRunRate.toFixed(2)}) — ${sb.runsNeeded} needed from ${sb.ballsRemaining} balls.`);
  } else if (sb.currentBowler) {
    insights.push(`${sb.currentBowler.name}: ${sb.currentBowler.wickets}/${sb.currentBowler.runs} in ${sb.currentBowler.overs} overs (econ ${sb.currentBowler.economy.toFixed(2)}).`);
  }

  const list = compareMode === 'batters' ? allBatters : allBowlers;
  const leftP = list[leftIdx] || list[0];
  const rightP = list[rightIdx] || list[1] || list[0];

  const renderCompareBar = (label: string, leftVal: number, rightVal: number, lowerIsBetter = false) => {
    const max = Math.max(1, leftVal, rightVal);
    const leftPct = Math.round((leftVal / max) * 100);
    const rightPct = Math.round((rightVal / max) * 100);
    const leftLeads = lowerIsBetter ? leftVal < rightVal : leftVal > rightVal;
    const rightLeads = lowerIsBetter ? rightVal < leftVal : rightVal > leftVal;
    return (
      <div key={label} className="space-y-1 text-xs">
        <div className="flex items-center justify-between font-mono-num">
          <span className={leftLeads ? 'font-extrabold text-emerald-700' : 'text-slate-600'}>{leftVal}</span>
          <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
          <span className={rightLeads ? 'font-extrabold text-purple-700' : 'text-slate-600'}>{rightVal}</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex h-2 justify-end overflow-hidden rounded-full bg-slate-100">
            <div className="rounded-full bg-emerald-500 transition-all duration-300" style={{ width: `${leftPct}%` }} />
          </div>
          <div className="flex h-2 justify-start overflow-hidden rounded-full bg-slate-100">
            <div className="rounded-full bg-purple-500 transition-all duration-300" style={{ width: `${rightPct}%` }} />
          </div>
        </div>
      </div>
    );
  };

  const trendMeta =
    momentum?.trend === 'surging'
      ? { cls: 'border-emerald-200 bg-emerald-50 text-emerald-800', icon: Flame, tag: 'SURGING' }
      : momentum?.trend === 'pressure'
        ? { cls: 'border-rose-200 bg-rose-50 text-rose-800', icon: TrendingDown, tag: 'PRESSURE' }
        : { cls: 'border-slate-200 bg-slate-50 text-slate-700', icon: Activity, tag: 'STEADY' };
  const TrendIcon = trendMeta.icon;

  return (
    <div className="space-y-4">
      {/* Live Match Momentum Card (Phase 3) */}
      {momentum && (
        <section className="kb-card rounded-2xl p-5" aria-label="Live match momentum">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${trendMeta.cls}`}>
                <TrendIcon className="h-3 w-3" />
                {trendMeta.tag}
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">Match Momentum (Last 2 Overs)</h3>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              {momentum.phase} Phase
            </span>
          </div>

          <p className="mt-1.5 text-xs text-slate-600">{momentum.label}</p>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[10px] font-bold uppercase text-slate-400">Recent RR</p>
              <p className="mt-0.5 font-mono-num text-lg font-extrabold text-slate-900">
                {momentum.recentRunRate.toFixed(2)}
              </p>
              <p className={`font-mono-num text-[10px] font-bold ${momentum.delta >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                {momentum.delta >= 0 ? `+${momentum.delta.toFixed(2)}` : momentum.delta.toFixed(2)} vs CRR
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[10px] font-bold uppercase text-slate-400">Boundary %</p>
              <p className="mt-0.5 font-mono-num text-lg font-extrabold text-emerald-700">
                {momentum.boundaryPercent}%
              </p>
              <p className="text-[10px] text-slate-500">4s &amp; 6s rate</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[10px] font-bold uppercase text-slate-400">Dot Ball %</p>
              <p className="mt-0.5 font-mono-num text-lg font-extrabold text-slate-800">
                {momentum.dotPercent}%
              </p>
              <p className="text-[10px] text-slate-500">Pressure index</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[10px] font-bold uppercase text-slate-400">Recent Wkts</p>
              <p className="mt-0.5 font-mono-num text-lg font-extrabold text-rose-600">
                {momentum.recentWickets}
              </p>
              <p className="text-[10px] text-slate-500">Last 12 legal</p>
            </div>
          </div>
        </section>
      )}

      {/* Existing 2x2 Analytics Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="kb-card rounded-2xl p-5">
          <h3 className="text-sm font-extrabold text-slate-900">Match Info</h3>
          <ul className="mt-3 space-y-2.5 text-xs text-slate-700">
            <li className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-emerald-600" />
              <span>{match.format} · Cycle #{match.cycle} · {match.status.replace('_', ' ')}</span>
            </li>
            <li className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 text-purple-600" />
              <span>{match.venue}</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Trophy className="h-4 w-4 text-amber-500" />
              <span>{match.tossSummary}</span>
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Last persisted ball: <strong className="font-mono-num text-slate-900">seq #{match.lastSeq}</strong></span>
            </li>
          </ul>
        </div>

        <div className="kb-card rounded-2xl p-5">
          <h3 className="text-sm font-extrabold text-slate-900">Win Probability</h3>
          <div className="mt-3 flex items-center justify-around gap-4">
            <div className="relative h-28 w-28 shrink-0">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" role="img" aria-label="Win probability ring">
                <circle cx="60" cy="60" r={r} fill="none" stroke="#e2e8f0" strokeWidth="13" />
                <circle cx="60" cy="60" r={r} fill="none" stroke="#16a34a" strokeWidth="13" strokeDasharray={`${batDash} ${circ}`} strokeLinecap="round" className="transition-all duration-500" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[10px] font-bold text-slate-500">{batTeam.code}</span>
                <span className="font-mono-num text-xl font-extrabold text-slate-900">{batPct}%</span>
              </div>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-emerald-600" />
                <span className="font-semibold text-slate-700">{batTeam.name}</span>
                <span className="font-mono-num font-bold text-emerald-700">{batPct}%</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-slate-300" />
                <span className="font-semibold text-slate-700">{bowlTeam.name}</span>
                <span className="font-mono-num font-bold text-slate-600">{100 - batPct}%</span>
              </div>
            </div>
          </div>
        </div>

        <div className="kb-card rounded-2xl p-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              Run Rate Trend
            </h3>
            <span className="font-mono-num text-xs font-bold text-emerald-700">CRR {sb.runRate.toFixed(2)}</span>
          </div>
          {points.length === 0 ? (
            <div className="flex h-[140px] items-center justify-center text-xs text-slate-400">
              Waiting for deliveries…
            </div>
          ) : (
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-[146px] w-full" role="img" aria-label="Run rate trend">
              {[0, 0.5, 1].map((frac) => {
                const y = 12 + innerH * (1 - frac);
                return (
                  <g key={frac}>
                    <line x1={padL} y1={y} x2={chartW - 10} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                    <text x={2} y={y + 3} fontSize="8.5" fill="#64748b" className="font-mono-num">
                      {Math.round(maxRR * frac)}
                    </text>
                  </g>
                );
              })}
              {points.length > 1 && (
                <polyline fill="none" stroke="#16a34a" strokeWidth="2.8" strokeLinejoin="round" points={polyline} />
              )}
              {points.map((pt, i) => {
                const x = padL + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
                const y = 12 + innerH - (pt.rr / maxRR) * innerH;
                return (
                  <g key={pt.over}>
                    <circle cx={x} cy={y} r={3.8} fill="#16a34a" stroke="#ffffff" strokeWidth="1.5" />
                    <text x={x} y={chartH - 5} textAnchor="middle" fontSize="8.5" fill="#64748b" className="font-mono-num">
                      O{pt.over}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <div className="kb-card-purple rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <Sparkles className="h-4 w-4 text-purple-600" />
              Key Insights (Grounded)
            </h3>
            <span className="font-mono-num text-[10px] font-semibold text-purple-700">
              seq #{match.lastSeq}
            </span>
          </div>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-700">
            {insights.map((line, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-purple-100 font-mono-num text-[10px] font-bold text-purple-700">
                  {i + 1}
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-purple-100 pt-2 text-[10px] text-slate-500">
            Source: deterministic stats engine · updated {new Date(match.updatedAt).toLocaleTimeString()}
          </p>
        </div>
      </div>

      {/* Player Comparison Tool (Phase 3 — strictly stored match stats!) */}
      <section className="kb-card rounded-2xl p-5" aria-label="Player comparison">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Users className="h-4 w-4 text-emerald-600" />
            Compare Players (Stored Match Data)
          </h3>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setCompareMode('batters');
                setLeftIdx(0);
                setRightIdx(1);
              }}
              className={`rounded-lg px-3 py-1 transition ${
                compareMode === 'batters' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Batters ({allBatters.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setCompareMode('bowlers');
                setLeftIdx(0);
                setRightIdx(1);
              }}
              className={`rounded-lg px-3 py-1 transition ${
                compareMode === 'bowlers' ? 'bg-purple-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bowlers ({allBowlers.length})
            </button>
          </div>
        </div>

        {list.length < 2 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
            Waiting for at least 2 {compareMode} to appear in the current cycle to compare.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-[11px] font-bold text-emerald-700">
                Player A
                <select
                  value={leftIdx}
                  onChange={(e) => setLeftIdx(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-emerald-200 bg-emerald-50/40 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-500"
                >
                  {list.map((p, i) => (
                    <option key={`${p.name}-${p.team}`} value={i}>
                      {p.name} ({p.team})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-[11px] font-bold text-purple-700">
                Player B
                <select
                  value={rightIdx}
                  onChange={(e) => setRightIdx(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-purple-200 bg-purple-50/40 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-purple-500"
                >
                  {list.map((p, i) => (
                    <option key={`${p.name}-${p.team}`} value={i}>
                      {p.name} ({p.team})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {compareMode === 'batters' && leftP && rightP && 'runs' in leftP && 'runs' in rightP && 'strikeRate' in leftP && 'strikeRate' in rightP && (
              <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                {renderCompareBar('Runs', leftP.runs, rightP.runs)}
                {renderCompareBar('Balls Faced', leftP.balls, rightP.balls)}
                {renderCompareBar('Strike Rate', leftP.strikeRate, rightP.strikeRate)}
                {renderCompareBar('Fours', leftP.fours, rightP.fours)}
                {renderCompareBar('Sixes', leftP.sixes, rightP.sixes)}
              </div>
            )}

            {compareMode === 'bowlers' && leftP && rightP && 'wickets' in leftP && 'wickets' in rightP && (
              <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                {renderCompareBar('Wickets', leftP.wickets, rightP.wickets)}
                {renderCompareBar('Runs Conceded', leftP.runs, rightP.runs, true)}
                {renderCompareBar('Economy', leftP.economy, rightP.economy, true)}
                {renderCompareBar('Dot Balls', leftP.dots, rightP.dots)}
                {renderCompareBar('Legal Balls', leftP.legalBalls, rightP.legalBalls)}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

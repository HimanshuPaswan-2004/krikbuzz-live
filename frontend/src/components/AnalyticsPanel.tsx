import { Calendar, MapPin, ShieldCheck, Sparkles, TrendingUp, Trophy } from 'lucide-react';
import type { MatchDetailPayload } from '../types';

/**
 * Matches Panel 3 of the design reference:
 * Match Info, Win Probability Donut Ring, Run Rate Trend Line Chart, and Key AI Insights
 * — 100% computed from real backend match data.
 */
export function AnalyticsPanel({ detail }: { detail: MatchDetailPayload }) {
  const { match, scoreboard: sb } = detail;
  const overs = detail.oversSummary[sb.innings] || [];
  const batTeam = sb.innings === 1 ? match.teamA : match.teamB;
  const bowlTeam = sb.innings === 1 ? match.teamB : match.teamA;

  // Donut Ring SVG math
  const r = 46;
  const circ = 2 * Math.PI * r;
  const batPct = Math.max(0, Math.min(100, sb.winProbBatting));
  const batDash = (batPct / 100) * circ;

  // Cumulative run rate trend per over (pure real data)
  let cumRuns = 0;
  let cumBalls = 0;
  const points = overs.map((ov) => {
    cumRuns += ov.runs;
    cumBalls += ov.legalBalls;
    const rr = cumBalls > 0 ? (cumRuns / cumBalls) * 6 : 0;
    return { over: ov.over, rr };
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

  // Deterministic grounded key insights
  const insights: string[] = [];
  if (sb.winProbBatting >= 60) {
    insights.push(`${sb.battingTeam} hold the edge at ${sb.winProbBatting}% win probability.`);
  } else if (sb.winProbBatting <= 40) {
    insights.push(`${sb.bowlingTeam} are on top at ${100 - sb.winProbBatting}% win probability.`);
  } else {
    insights.push(`Tight contest: ${sb.battingTeamCode} ${sb.winProbBatting}% vs ${bowlTeam.code} ${100 - sb.winProbBatting}%.`);
  }
  if (sb.striker && sb.striker.balls > 0) {
    insights.push(
      `${sb.striker.name} is leading at the crease with ${sb.striker.runs} (${sb.striker.balls}b, SR ${sb.striker.strikeRate.toFixed(1)}).`,
    );
  }
  if (sb.requiredRunRate !== null) {
    insights.push(
      `Current run rate (${sb.runRate.toFixed(2)}) vs required (${sb.requiredRunRate.toFixed(2)}) — ${sb.runsNeeded} needed from ${sb.ballsRemaining} balls.`,
    );
  } else if (sb.currentBowler) {
    insights.push(
      `${sb.currentBowler.name} has figures of ${sb.currentBowler.wickets}/${sb.currentBowler.runs} in ${sb.currentBowler.overs} overs (econ ${sb.currentBowler.economy.toFixed(2)}).`,
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {/* Match Info Card */}
      <div className="kb-card rounded-2xl p-5">
        <h3 className="text-sm font-bold text-white">Match Info</h3>
        <ul className="mt-3 space-y-2.5 text-xs text-slate-300">
          <li className="flex items-center gap-2.5">
            <Calendar className="h-4 w-4 text-emerald-400" />
            <span>{match.format} · Cycle #{match.cycle} · {match.status.replace('_', ' ')}</span>
          </li>
          <li className="flex items-center gap-2.5">
            <MapPin className="h-4 w-4 text-purple-400" />
            <span>{match.venue}</span>
          </li>
          <li className="flex items-center gap-2.5">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span>{match.tossSummary}</span>
          </li>
          <li className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Last persisted delivery: <strong className="font-mono-num text-white">seq #{match.lastSeq}</strong></span>
          </li>
        </ul>
      </div>

      {/* Win Probability Donut Ring */}
      <div className="kb-card rounded-2xl p-5">
        <h3 className="text-sm font-bold text-white">Win Probability</h3>
        <div className="mt-3 flex items-center justify-around gap-4">
          <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" role="img" aria-label="Win probability donut chart">
              <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(139,92,246,0.35)" strokeWidth="13" />
              <circle
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke="#22C55E"
                strokeWidth="13"
                strokeDasharray={`${batDash} ${circ}`}
                strokeLinecap="round"
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[10px] font-bold text-slate-400">{batTeam.code}</span>
              <span className="font-mono-num text-xl font-extrabold text-white">{batPct}%</span>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-emerald-400" />
              <span className="font-semibold text-slate-300">{batTeam.name}</span>
              <span className="font-mono-num font-bold text-emerald-300">{batPct}%</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-purple-500" />
              <span className="font-semibold text-slate-300">{bowlTeam.name}</span>
              <span className="font-mono-num font-bold text-purple-300">{100 - batPct}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Run Rate Trend Line Chart */}
      <div className="kb-card rounded-2xl p-5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            Run Rate Trend
          </h3>
          <span className="font-mono-num text-xs text-emerald-300">CRR {sb.runRate.toFixed(2)}</span>
        </div>
        {points.length === 0 ? (
          <div className="flex h-[140px] items-center justify-center text-xs text-slate-500">
            Waiting for completed deliveries…
          </div>
        ) : (
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-[146px] w-full" role="img" aria-label="Run rate trend line chart">
            <defs>
              <linearGradient id="rrLine" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#22C55E" />
                <stop offset="100%" stopColor="#8B5CF6" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((frac) => {
              const y = 12 + innerH * (1 - frac);
              return (
                <g key={frac}>
                  <line x1={padL} y1={y} x2={chartW - 10} y2={y} stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                  <text x={2} y={y + 3} fontSize="8.5" fill="#64748B" className="font-mono-num">
                    {Math.round(maxRR * frac)}
                  </text>
                </g>
              );
            })}
            {points.length > 1 && (
              <polyline fill="none" stroke="url(#rrLine)" strokeWidth="2.8" strokeLinejoin="round" points={polyline} />
            )}
            {points.map((pt, i) => {
              const x = padL + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
              const y = 12 + innerH - (pt.rr / maxRR) * innerH;
              return (
                <g key={pt.over}>
                  <circle cx={x} cy={y} r={3.8} fill="#22C55E" stroke="#050811" strokeWidth="1.5" />
                  <text x={x} y={chartH - 5} textAnchor="middle" fontSize="8.5" fill="#94A3B8" className="font-mono-num">
                    O{pt.over}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {/* Key Insights (AI / Grounded) */}
      <div className="kb-card-purple rounded-2xl p-5">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
          <Sparkles className="h-4 w-4 text-purple-300" />
          Key Insights (AI · Grounded)
        </h3>
        <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-200">
          {insights.map((line, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-purple-500/25 font-mono-num text-[10px] font-bold text-purple-200">
                {i + 1}
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

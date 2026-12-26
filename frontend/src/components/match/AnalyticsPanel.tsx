import { Calendar, MapPin, ShieldCheck, Sparkles, TrendingUp, Trophy } from 'lucide-react';
import type { MatchDetailPayload } from '../../types';

export function AnalyticsPanel({ detail }: { detail: MatchDetailPayload }) {
  const { match, scoreboard: sb } = detail;
  const overs = detail.oversSummary[sb.innings] || [];
  const batTeam = sb.innings === 1 ? match.teamA : match.teamB;
  const bowlTeam = sb.innings === 1 ? match.teamB : match.teamA;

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

  return (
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
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
          <Sparkles className="h-4 w-4 text-purple-600" />
          Key Insights (AI · Grounded)
        </h3>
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
      </div>
    </div>
  );
}

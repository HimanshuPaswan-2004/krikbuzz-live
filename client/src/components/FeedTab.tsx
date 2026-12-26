import { Sparkles, Target, BarChart3 } from 'lucide-react';
import type { BallEvent, InningsSummaryRecord, MatchDetailPayload, OverAggregate } from '../types';

interface FeedTabProps {
  detail: MatchDetailPayload;
  balls: BallEvent[];
  summaries: InningsSummaryRecord[];
  highlightedSeq: number | null;
  onClearHighlight: () => void;
}

const ZONE_ANGLES: Record<string, number> = {
  straight: -90,
  mid_off: -55,
  cover: -20,
  third_man: 25,
  fine_leg: 150,
  square_leg: 195,
  mid_wicket: 230,
  mid_on: 260,
};

function ManhattanChart({ overs }: { overs: OverAggregate[] }) {
  const maxRuns = Math.max(12, ...overs.map((o) => o.runs));
  const chartW = 340;
  const chartH = 110;
  const padL = 22;
  const padB = 20;
  const innerW = chartW - padL - 8;
  const innerH = chartH - padB - 14;
  const slots = Math.max(6, overs.length);
  const barW = Math.min(24, innerW / slots - 5);

  return (
    <div className="glass-subtle rounded-xl p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
          <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
          Over Momentum (Runs)
        </span>
        <span className="text-[10px] text-slate-500">Red dot = wicket</span>
      </div>
      {overs.length === 0 ? (
        <div className="flex h-[110px] items-center justify-center text-xs text-slate-500">
          Waiting for first over data…
        </div>
      ) : (
        <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-[116px] w-full" role="img" aria-label="Runs per over bar chart">
          {/* Grid lines */}
          {[0, 0.5, 1].map((frac) => {
            const y = 10 + innerH * (1 - frac);
            return (
              <g key={frac}>
                <line x1={padL} y1={y} x2={chartW - 6} y2={y} stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                <text x={2} y={y + 3} fontSize="8" fill="#64748B" className="font-mono-num">
                  {Math.round(maxRuns * frac)}
                </text>
              </g>
            );
          })}

          {overs.map((ov, i) => {
            const x = padL + i * (innerW / slots) + (innerW / slots - barW) / 2;
            const h = Math.max(3, (ov.runs / maxRuns) * innerH);
            const y = 10 + innerH - h;
            const fill =
              ov.runs >= 11 ? '#F59E0B' : ov.runs >= 6 ? '#10B981' : '#38BDF8';
            return (
              <g key={`${ov.innings}-${ov.over}`}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx={4}
                  fill={fill}
                  fillOpacity={ov.isComplete ? 0.9 : 0.55}
                />
                <text
                  x={x + barW / 2}
                  y={y - 3}
                  textAnchor="middle"
                  fontSize="8"
                  fill="#E2E8F0"
                  className="font-mono-num"
                >
                  {ov.runs}
                </text>
                {ov.wickets > 0 && (
                  <circle cx={x + barW / 2} cy={y + 6} r={3.2} fill="#EF4444" stroke="#060A11" strokeWidth="1" />
                )}
                <text
                  x={x + barW / 2}
                  y={chartH - 5}
                  textAnchor="middle"
                  fontSize="8"
                  fill="#94A3B8"
                  className="font-mono-num"
                >
                  O{ov.over}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

function WagonWheel({ balls }: { balls: BallEvent[] }) {
  const scoring = balls.filter((b) => b.runsOffBat > 0 && b.shotZone !== 'none').slice(0, 28);
  const cx = 75;
  const cy = 62;
  const r = 50;

  return (
    <div className="glass-subtle rounded-xl p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
          <Target className="h-3.5 w-3.5 text-amber-400" />
          Shot Wagon Wheel
        </span>
        <span className="text-[10px] text-slate-500">4s sky · 6s amber</span>
      </div>
      <div className="flex items-center justify-center">
        <svg viewBox="0 0 150 124" className="h-[116px] w-[150px]" role="img" aria-label="Shot direction wagon wheel">
          <circle cx={cx} cy={cy} r={r} fill="rgba(16,185,129,0.06)" stroke="rgba(16,185,129,0.28)" strokeWidth="1.2" />
          <circle cx={cx} cy={cy} r={r * 0.56} fill="none" stroke="rgba(148,163,184,0.18)" strokeDasharray="3 3" />
          <rect x={cx - 4} y={cy - 11} width="8" height="22" rx="2" fill="rgba(245,158,11,0.25)" />

          {scoring.map((b, idx) => {
            const baseDeg = ZONE_ANGLES[b.shotZone] ?? 0;
            const jitter = ((b.seq * 17) % 19) - 9;
            const rad = ((baseDeg + jitter) * Math.PI) / 180;
            const len = b.runsOffBat === 6 ? r : b.runsOffBat === 4 ? r * 0.94 : r * (0.35 + (b.runsOffBat / 4) * 0.3);
            const x2 = cx + Math.cos(rad) * len;
            const y2 = cy + Math.sin(rad) * len;
            const color = b.runsOffBat === 6 ? '#FBBF24' : b.runsOffBat === 4 ? '#38BDF8' : '#94A3B8';
            return (
              <g key={`${b.seq}-${idx}`}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={x2}
                  y2={y2}
                  stroke={color}
                  strokeWidth={b.runsOffBat >= 4 ? 1.8 : 1}
                  strokeOpacity={b.runsOffBat >= 4 ? 0.9 : 0.45}
                />
                {b.runsOffBat >= 4 && <circle cx={x2} cy={y2} r={2.4} fill={color} />}
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r={2.5} fill="#10B981" />
        </svg>
      </div>
    </div>
  );
}

function ballBadge(ball: BallEvent): { text: string; cls: string } {
  if (ball.isWicket) return { text: 'W', cls: 'bg-rose-500 text-white' };
  if (ball.runsOffBat === 6) return { text: '6', cls: 'bg-amber-400 text-slate-950' };
  if (ball.runsOffBat === 4) return { text: '4', cls: 'bg-sky-400 text-slate-950' };
  if (ball.extraType === 'wide') return { text: 'WD', cls: 'bg-violet-500/30 text-violet-200 border border-violet-500/40' };
  if (ball.extraType === 'no_ball') return { text: 'NB', cls: 'bg-violet-500/30 text-violet-200 border border-violet-500/40' };
  if (ball.totalRuns === 0) return { text: '•', cls: 'bg-slate-800 text-slate-400' };
  return { text: String(ball.totalRuns), cls: 'bg-slate-700 text-slate-100' };
}

export function FeedTab({ detail, balls, summaries, highlightedSeq, onClearHighlight }: FeedTabProps) {
  const currentOvers = detail.oversSummary[detail.scoreboard.innings] || [];
  const latestSummary = summaries[0];

  return (
    <div className="space-y-4">
      {/* Visual telemetry row: Manhattan + Wagon Wheel */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <ManhattanChart overs={currentOvers} />
        <WagonWheel balls={balls} />
      </div>

      {/* G2: Latest AI Innings Summary banner if available */}
      {latestSummary && (
        <div className="rounded-2xl border border-indigo-500/35 bg-gradient-to-br from-indigo-950/55 via-slate-900/75 to-slate-900/75 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              AI Innings {latestSummary.innings} Summary · {latestSummary.scoreLine}
            </span>
            <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
              {latestSummary.source === 'llm' ? 'Verified LLM' : 'Grounded Stats'}
            </span>
          </div>
          <p className="mt-1.5 text-sm font-bold text-white">{latestSummary.headline}</p>
          <ul className="mt-2 space-y-1 text-xs text-slate-300">
            {latestSummary.highlights.map((h, i) => (
              <li key={i} className="flex gap-2">
                <span className="font-mono-num text-indigo-400">0{i + 1}</span>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Ball-by-Ball Commentary Feed */}
      <div className="glass-panel rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Ball-by-Ball Commentary</h2>
          {highlightedSeq !== null ? (
            <button
              type="button"
              onClick={onClearHighlight}
              className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300"
            >
              Viewing seq #{highlightedSeq} · Clear
            </button>
          ) : (
            <span className="text-[11px] text-slate-400 font-mono-num">
              {balls.length} live deliveries
            </span>
          )}
        </div>

        {balls.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Waiting for the next delivery from the live ball simulator…
          </div>
        ) : (
          <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1 feed-scroll">
            {balls.map((b) => {
              const badge = ballBadge(b);
              const isHighlighted = highlightedSeq === b.seq;
              const overDisplay = `${Math.floor(b.legalBallsTotal / 6)}.${b.legalBallsTotal % 6}`;
              return (
                <article
                  key={b.seq}
                  className={`animate-ball-pop flex items-start gap-3 rounded-xl border p-3 transition ${
                    isHighlighted
                      ? 'border-sky-400/60 bg-sky-950/35'
                      : b.isWicket
                        ? 'border-rose-500/35 bg-rose-950/20'
                        : b.runsOffBat === 6
                          ? 'border-amber-400/30 bg-amber-950/15'
                          : 'border-slate-800/80 bg-slate-900/45'
                  }`}
                >
                  <div className="flex w-10 shrink-0 flex-col items-center gap-1">
                    <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold font-mono-num ${badge.cls}`}>
                      {badge.text}
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-400">{overDisplay}</span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-semibold text-white">
                        {b.bowler} <span className="text-slate-500">to</span> {b.batter}
                      </span>
                      <span className="font-mono-num text-[10px] text-slate-500">#{b.seq}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {b.commentary ? (
                        b.commentary
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-500 italic">
                          <Sparkles className="h-3 w-3 animate-pulse text-indigo-400" />
                          Generating grounded AI commentary…
                        </span>
                      )}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

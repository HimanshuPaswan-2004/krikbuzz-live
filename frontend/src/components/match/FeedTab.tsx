import { BarChart3, Sparkles, Target } from 'lucide-react';
import type { BallEvent, InningsSummaryRecord, MatchDetailPayload, OverAggregate } from '../../types';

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
  const chartH = 112;
  const padL = 22;
  const padB = 20;
  const innerW = chartW - padL - 8;
  const innerH = chartH - padB - 14;
  const slots = Math.max(6, overs.length);
  const barW = Math.min(24, innerW / slots - 5);

  return (
    <div className="kb-card rounded-2xl p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <BarChart3 className="h-4 w-4 text-emerald-600" />
          Runs Per Over
        </span>
        <span className="text-[10px] font-medium text-slate-500">Red dot = wicket</span>
      </div>
      {overs.length === 0 ? (
        <div className="flex h-[112px] items-center justify-center text-xs text-slate-400">
          Waiting for first over data…
        </div>
      ) : (
        <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-[118px] w-full" role="img" aria-label="Runs per over chart">
          {[0, 0.5, 1].map((frac) => {
            const y = 10 + innerH * (1 - frac);
            return (
              <g key={frac}>
                <line x1={padL} y1={y} x2={chartW - 6} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                <text x={2} y={y + 3} fontSize="8.5" fill="#64748b" className="font-mono-num">
                  {Math.round(maxRuns * frac)}
                </text>
              </g>
            );
          })}
          {overs.map((ov, i) => {
            const x = padL + i * (innerW / slots) + (innerW / slots - barW) / 2;
            const h = Math.max(3, (ov.runs / maxRuns) * innerH);
            const y = 10 + innerH - h;
            const fill = ov.runs >= 11 ? '#7c3aed' : ov.runs >= 6 ? '#16a34a' : '#0ea5e9';
            return (
              <g key={`${ov.innings}-${ov.over}`}>
                <rect x={x} y={y} width={barW} height={h} rx={4} fill={fill} fillOpacity={ov.isComplete ? 0.92 : 0.6} />
                <text x={x + barW / 2} y={y - 3} textAnchor="middle" fontSize="8" fill="#1e293b" className="font-mono-num font-bold">
                  {ov.runs}
                </text>
                {ov.wickets > 0 && (
                  <circle cx={x + barW / 2} cy={y + 6} r={3.2} fill="#dc2626" stroke="#ffffff" strokeWidth="1" />
                )}
                <text x={x + barW / 2} y={chartH - 5} textAnchor="middle" fontSize="8.5" fill="#64748b" className="font-mono-num">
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
    <div className="kb-card rounded-2xl p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <Target className="h-4 w-4 text-purple-600" />
          Shot Wagon Wheel
        </span>
        <span className="text-[10px] font-medium text-slate-500">4s green · 6s purple</span>
      </div>
      <div className="flex items-center justify-center">
        <svg viewBox="0 0 150 124" className="h-[118px] w-[150px]" role="img" aria-label="Wagon wheel">
          <circle cx={cx} cy={cy} r={r} fill="#f0fdf4" stroke="#86efac" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r={r * 0.56} fill="none" stroke="#cbd5e1" strokeDasharray="3 3" />
          <rect x={cx - 4} y={cy - 11} width="8" height="22" rx="2" fill="#fde68a" />
          {scoring.map((b, idx) => {
            const baseDeg = ZONE_ANGLES[b.shotZone] ?? 0;
            const jitter = ((b.seq * 17) % 19) - 9;
            const rad = ((baseDeg + jitter) * Math.PI) / 180;
            const len = b.runsOffBat === 6 ? r : b.runsOffBat === 4 ? r * 0.94 : r * (0.35 + (b.runsOffBat / 4) * 0.3);
            const x2 = cx + Math.cos(rad) * len;
            const y2 = cy + Math.sin(rad) * len;
            const color = b.runsOffBat === 6 ? '#7c3aed' : b.runsOffBat === 4 ? '#16a34a' : '#64748b';
            return (
              <g key={`${b.seq}-${idx}`}>
                <line x1={cx} y1={cy} x2={x2} y2={y2} stroke={color} strokeWidth={b.runsOffBat >= 4 ? 2 : 1.1} strokeOpacity={b.runsOffBat >= 4 ? 0.95 : 0.45} />
                {b.runsOffBat >= 4 && <circle cx={x2} cy={y2} r={2.5} fill={color} />}
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r={2.5} fill="#0f172a" />
        </svg>
      </div>
    </div>
  );
}

function ballBadge(ball: BallEvent): { text: string; cls: string } {
  if (ball.isWicket) return { text: 'W', cls: 'bg-rose-600 text-white' };
  if (ball.runsOffBat === 6) return { text: '6', cls: 'bg-purple-600 text-white' };
  if (ball.runsOffBat === 4) return { text: '4', cls: 'bg-emerald-600 text-white' };
  if (ball.extraType === 'wide') return { text: 'WD', cls: 'bg-amber-100 text-amber-800 border border-amber-300' };
  if (ball.extraType === 'no_ball') return { text: 'NB', cls: 'bg-amber-100 text-amber-800 border border-amber-300' };
  if (ball.totalRuns === 0) return { text: '0', cls: 'bg-slate-100 text-slate-500 border border-slate-200' };
  return { text: String(ball.totalRuns), cls: 'bg-slate-800 text-white' };
}

export function FeedTab({ detail, balls, summaries, highlightedSeq, onClearHighlight }: FeedTabProps) {
  const currentOvers = detail.oversSummary[detail.scoreboard.innings] || [];
  const latestSummary = summaries[0];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ManhattanChart overs={currentOvers} />
        <WagonWheel balls={balls} />
      </div>

      {latestSummary && (
        <div className="kb-card-purple rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-700">
              <Sparkles className="h-3.5 w-3.5" />
              AI Innings {latestSummary.innings} Summary · {latestSummary.scoreLine}
            </span>
            <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold text-purple-700 uppercase">
              {latestSummary.source}
            </span>
          </div>
          <p className="mt-1.5 text-sm font-bold text-slate-900">{latestSummary.headline}</p>
          <ul className="mt-2 space-y-1 text-xs text-slate-700">
            {latestSummary.highlights.map((h, i) => (
              <li key={i} className="flex gap-2">
                <span className="font-mono-num font-bold text-purple-600">0{i + 1}</span>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="kb-card rounded-2xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-900">Ball-by-Ball Commentary</h2>
          {highlightedSeq !== null ? (
            <button
              type="button"
              onClick={onClearHighlight}
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700"
            >
              Viewing #{highlightedSeq} · Clear
            </button>
          ) : (
            <span className="font-mono-num text-[11px] font-medium text-slate-500">
              {balls.length} deliveries
            </span>
          )}
        </div>

        {balls.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Waiting for the next delivery from the live simulator…
          </div>
        ) : (
          <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1 feed-scroll">
            {balls.map((b) => {
              const badge = ballBadge(b);
              const isHighlighted = highlightedSeq === b.seq;
              const overDisplay = `${Math.floor(b.legalBallsTotal / 6)}.${b.legalBallsTotal % 6}`;
              return (
                <article
                  key={b.seq}
                  className={`animate-ball-pop flex items-start gap-3 rounded-xl border p-3.5 transition ${
                    isHighlighted
                      ? 'border-emerald-400 bg-emerald-50/70'
                      : b.isWicket
                        ? 'border-rose-200 bg-rose-50/60'
                        : b.runsOffBat === 6
                          ? 'border-purple-200 bg-purple-50/50'
                          : b.runsOffBat === 4
                            ? 'border-emerald-200 bg-emerald-50/40'
                            : 'border-slate-200/80 bg-white'
                  }`}
                >
                  <div className="flex w-11 shrink-0 flex-col items-center gap-1">
                    <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold font-mono-num ${badge.cls}`}>
                      {badge.text}
                    </span>
                    <span className="font-mono-num text-[10px] font-semibold text-slate-500">{overDisplay}</span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-bold text-slate-900">
                        {b.bowler} <span className="font-normal text-slate-500">to</span> {b.batter}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {b.commentarySource === 'llm' ? (
                          b.commentaryMeta?.provider === 'groq' ? (
                            <span
                              title={`Groq AI commentary (${b.commentaryMeta?.model || 'openai/gpt-oss-20b'})`}
                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800"
                            >
                              <Sparkles className="h-2.5 w-2.5" /> Groq
                            </span>
                          ) : b.commentaryMeta?.provider === 'gemini' ? (
                            <span
                              title={`Gemini AI commentary (${b.commentaryMeta?.model || 'gemini-3.8-flash'})`}
                              className="inline-flex items-center gap-0.5 rounded-full bg-purple-100 px-1.5 py-0.5 text-[9px] font-bold text-purple-700"
                            >
                              <Sparkles className="h-2.5 w-2.5" /> Gemini
                            </span>
                          ) : (
                            <span
                              title={`AI generated commentary (${b.commentaryMeta?.model || 'LLM'})`}
                              className="inline-flex items-center gap-0.5 rounded-full bg-purple-100 px-1.5 py-0.5 text-[9px] font-bold text-purple-700"
                            >
                              <Sparkles className="h-2.5 w-2.5" /> AI
                            </span>
                          )
                        ) : b.commentarySource === 'grounded-engine' ? (
                          <span
                            title={
                              b.commentaryMeta?.status === 'selective_deterministic'
                                ? 'Deterministic commentary used on routine delivery to preserve zero-cost AI quota'
                                : 'Deterministic fallback commentary generated from stored ball data'
                            }
                            className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600"
                          >
                            {b.commentaryMeta?.status === 'selective_deterministic' ? 'Deterministic' : 'Fallback'}
                          </span>
                        ) : null}
                        <span className="font-mono-num text-[10px] text-slate-400">#{b.seq}</span>
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">
                      {b.commentary ? (
                        b.commentary
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-400 italic">
                          <Sparkles className="h-3 w-3 animate-pulse text-purple-500" />
                          Generating commentary…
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

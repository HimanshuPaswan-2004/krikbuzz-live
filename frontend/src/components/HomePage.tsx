import {
  Activity,
  BarChart3,
  Cpu,
  Play,
  Radio,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import type { AppPage, MatchDetailPayload } from '../types';

interface HomePageProps {
  detail: MatchDetailPayload | null;
  lastSeq: number;
  aiProvider: string;
  onNavigate: (page: AppPage) => void;
}

export function HomePage({ detail, lastSeq, aiProvider, onNavigate }: HomePageProps) {
  const sb = detail?.scoreboard;
  const match = detail?.match;

  return (
    <div className="animate-page-in space-y-6">
      {/* Hero Banner matching Panel 1 */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/80 bg-[#080D1B] shadow-2xl">
        <img
          src="/hero-stadium.jpg"
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-65"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050811] via-[#050811]/88 to-purple-950/35" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050811] via-transparent to-transparent" />

        <div className="relative grid grid-cols-1 gap-8 p-6 sm:p-10 xl:grid-cols-[1.25fr_0.85fr] xl:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Real-Time WebSocket · AI Powered by Gemini
            </span>

            <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
              Live Cricket Scores,{' '}
              <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-purple-400 bg-clip-text text-transparent">
                Analytics & AI Commentary
              </span>
            </h1>

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Sub-second ball-by-ball updates with race-free reconnect replay, grounded AI insights,
              over-by-over predictions, and live moderated fan chat — built for every delivery.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('live')}
                className="kb-btn-emerald inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold transition"
              >
                <Play className="h-4 w-4 fill-current" />
                Watch Live
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ask')}
                className="kb-btn-purple inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition"
              >
                <Sparkles className="h-4 w-4" />
                Ask the Match AI
              </button>
              <button
                type="button"
                onClick={() => onNavigate('predictions')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/75 px-5 py-3 text-sm font-bold text-slate-100 transition hover:border-emerald-500/50"
              >
                <Trophy className="h-4 w-4 text-amber-400" />
                Predict Overs
              </button>
            </div>
          </div>

          {/* Real Live Match Card */}
          <div className="kb-card-emerald rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                <Radio className="h-3 w-3 animate-pulse" />
                LIVE NOW
              </span>
              <span className="font-mono-num text-[11px] text-slate-400">
                {match ? `${match.format} · seq #${lastSeq}` : 'Connecting…'}
              </span>
            </div>

            {sb && match ? (
              <>
                <h2 className="mt-3 text-base font-bold text-white">{match.title}</h2>
                <p className="text-xs text-slate-400">{match.venue}</p>

                <div className="mt-4 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                      {sb.battingTeam}
                    </p>
                    <p className="mt-1 font-mono-num text-4xl font-extrabold text-white">
                      {sb.runs}/{sb.wickets}
                    </p>
                    <p className="font-mono-num text-xs text-slate-300">
                      {sb.overs} / {match.maxOvers} ov · CRR {sb.runRate.toFixed(2)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="rounded-lg bg-purple-500/20 px-2.5 py-1 font-mono-num text-xs font-bold text-purple-200">
                      Win {sb.winProbBatting}%
                    </span>
                    {sb.target !== null && (
                      <p className="mt-2 font-mono-num text-xs text-amber-300">
                        Target {sb.target}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-center text-xs font-semibold text-emerald-200">
                  {sb.resultText
                    ? sb.resultText
                    : sb.runsNeeded !== null
                      ? `${sb.battingTeamCode} need ${sb.runsNeeded} runs in ${sb.ballsRemaining} balls`
                      : `Next prediction open: Innings ${sb.innings}, Over ${Math.min(match.maxOvers, sb.nextPredictableOver)}`}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('live')}
                  className="mt-4 w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-xs font-extrabold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950"
                >
                  Open Live Match Centre →
                </button>
              </>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                Loading real-time match stream…
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4 Feature Tiles matching bottom of Panel 1 */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            title: 'Live Scores',
            desc: 'Sub-second WebSocket fan-out with zero-gap replay.',
            icon: Activity,
            accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
            target: 'live' as AppPage,
          },
          {
            title: 'AI Commentary',
            desc: `Powered by ${aiProvider && aiProvider !== 'none' ? aiProvider.toUpperCase() : 'grounded engine'} · verified facts only.`,
            icon: Sparkles,
            accent: 'text-purple-300 bg-purple-500/15 border-purple-500/30',
            target: 'ask' as AppPage,
          },
          {
            title: 'Match Simulator',
            desc: 'Admin live ball controls, extras, wickets & cycle loop.',
            icon: Cpu,
            accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
            target: 'simulator' as AppPage,
          },
          {
            title: 'Stats & Analytics',
            desc: 'Win probability ring, run rate trend & full scorecard.',
            icon: BarChart3,
            accent: 'text-purple-300 bg-purple-500/15 border-purple-500/30',
            target: 'scorecard' as AppPage,
          },
        ].map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.title}
              type="button"
              onClick={() => onNavigate(tile.target)}
              className="kb-card group flex items-start gap-3.5 rounded-2xl p-4 text-left transition hover:-translate-y-0.5 hover:border-emerald-500/40"
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tile.accent}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white group-hover:text-emerald-300 transition">
                  {tile.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{tile.desc}</p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Live Quick Strip */}
      <section className="kb-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-300">
            <Zap className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-white">Predict overs & climb the live leaderboard</p>
            <p className="text-[11px] text-slate-400">
              +10 pts for exact bucket (0-5, 6-10, 11+) · +3 pts for adjacent bucket.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('predictions')}
          className="rounded-xl border border-purple-500/40 bg-purple-500/15 px-4 py-2 text-xs font-bold text-purple-200 transition hover:bg-purple-500 hover:text-white"
        >
          Make Prediction
        </button>
      </section>
    </div>
  );
}

import {
  Activity,
  Cpu,
  Play,
  Radio,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { AppPage, MatchDetailPayload } from '../../types';

interface HomePageProps {
  detail: MatchDetailPayload | null;
  lastSeq: number;
  aiProvider: string;
  onNavigate: (page: AppPage) => void;
}

/**
 * Matches Panel 1 (Home Page / Landing):
 * Dramatic dark stadium hero banner + crisp white feature strip right underneath,
 * paired with a real live scoreboard card (zero fake stats).
 */
export function HomePage({ detail, lastSeq, aiProvider, onNavigate }: HomePageProps) {
  const sb = detail?.scoreboard;
  const match = detail?.match;

  return (
    <div className="animate-page-in space-y-5">
      {/* Dark Stadium Hero Banner (Panel 1) */}
      <section className="relative overflow-hidden rounded-3xl bg-[#071120] shadow-xl">
        <img
          src="/hero-stadium.jpg"
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#071120] via-[#071120]/86 to-transparent" />

        <div className="relative grid grid-cols-1 gap-8 p-6 sm:p-10 xl:grid-cols-[1.25fr_0.85fr] xl:items-center">
          <div>
            <h1 className="text-3xl font-extrabold leading-[1.12] tracking-tight text-white sm:text-5xl">
              Live Cricket Scores,
              <br />
              AI Insights &amp;
              <br />
              <span className="text-emerald-400">Match Simulator</span>
            </h1>

            <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">
              Real-time scores, Gemini AI commentary, over predictions and live moderated fan chat
              — all in one place.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('live')}
                className="kb-btn-green inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition"
              >
                <Play className="h-4 w-4 fill-current" />
                Watch Live
              </button>
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/35 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                Try Simulator
              </button>
            </div>
          </div>

          {/* Crisp White Floating Live Match Card */}
          <div className="rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-white uppercase">
                <Radio className="h-3 w-3 animate-pulse" />
                LIVE
              </span>
              <span className="font-mono-num text-[11px] font-medium text-slate-500">
                {match ? `${match.format} · seq #${lastSeq}` : 'Connecting…'}
              </span>
            </div>

            {sb && match ? (
              <>
                <h2 className="mt-3 text-sm font-extrabold text-slate-900">{match.title}</h2>
                <p className="text-xs text-slate-500">{match.venue}</p>

                <div className="mt-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      {sb.battingTeam}
                    </p>
                    <p className="font-mono-num text-3xl font-extrabold text-slate-900">
                      {sb.runs}/{sb.wickets}
                    </p>
                    <p className="font-mono-num text-xs text-slate-500">
                      ({sb.overs} / {match.maxOvers} ov) · CRR {sb.runRate.toFixed(2)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-mono-num text-xs font-extrabold text-emerald-700">
                      Win {sb.winProbBatting}%
                    </span>
                    {sb.target !== null && (
                      <p className="mt-1.5 font-mono-num text-xs font-semibold text-slate-600">
                        Target {sb.target}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-center text-xs font-bold text-emerald-800">
                  {sb.resultText
                    ? sb.resultText
                    : sb.runsNeeded !== null
                      ? `${sb.battingTeamCode} need ${sb.runsNeeded} runs in ${sb.ballsRemaining} balls`
                      : `Next prediction open: Inn ${sb.innings}, Over ${Math.min(match.maxOvers, sb.nextPredictableOver)}`}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('live')}
                  className="kb-btn-green mt-3 w-full rounded-xl py-2.5 text-xs font-bold transition"
                >
                  Open Live Match Centre →
                </button>
              </>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                Loading live match stream…
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4 Crisp White Feature Cards matching Panel 1 bottom strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            title: 'Live Scores',
            desc: 'Ball-by-ball updates in under 10 ms.',
            icon: Activity,
            iconCls: 'bg-emerald-50 text-emerald-600 border-emerald-200',
            target: 'live' as AppPage,
          },
          {
            title: 'AI Commentary',
            desc: `Powered by ${aiProvider && aiProvider !== 'none' ? aiProvider.toUpperCase() : 'grounded AI'}.`,
            icon: Sparkles,
            iconCls: 'bg-purple-50 text-purple-600 border-purple-200',
            target: 'ask' as AppPage,
          },
          {
            title: 'Match Simulator',
            desc: 'Control & simulate live deliveries.',
            icon: Cpu,
            iconCls: 'bg-emerald-50 text-emerald-600 border-emerald-200',
            target: 'simulator' as AppPage,
          },
          {
            title: 'Predictions',
            desc: 'Predict overs & climb leaderboard.',
            icon: Trophy,
            iconCls: 'bg-amber-50 text-amber-600 border-amber-200',
            target: 'predictions' as AppPage,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.title}
              type="button"
              onClick={() => onNavigate(item.target)}
              className="kb-card group flex items-center gap-3.5 rounded-2xl p-4 text-left transition hover:-translate-y-0.5 hover:border-emerald-300"
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${item.iconCls}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-emerald-700 transition">
                  {item.title}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">{item.desc}</p>
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
}

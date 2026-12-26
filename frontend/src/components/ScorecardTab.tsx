import { useState } from 'react';
import type { MatchDetailPayload } from '../types';

/**
 * Matches Panel 4 of the design reference:
 * Bright emerald active innings bar, clean dark Batting/Bowling tables,
 * and glowing emerald Total footer bar with CRR.
 */
export function ScorecardTab({ detail }: { detail: MatchDetailPayload }) {
  const [viewInn, setViewInn] = useState<1 | 2>(detail.scoreboard.innings);

  const batters = detail.battingCard[viewInn] || [];
  const bowlers = detail.bowlingCard[viewInn] || [];
  const fow = detail.fallOfWickets[viewInn] || [];
  const total = detail.inningsTotals[viewInn];
  const activeTeam = viewInn === 1 ? detail.match.teamA : detail.match.teamB;

  return (
    <div className="animate-page-in space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-white">{detail.match.title}</h2>
          <p className="text-xs text-slate-400">{detail.match.venue} · {detail.match.format}</p>
        </div>
        <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300 font-mono-num">
          seq #{detail.match.lastSeq}
        </span>
      </div>

      {/* Emerald innings tabs matching Panel 4 */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-800 bg-[#0A1020] p-1.5">
        {([1, 2] as const).map((inn) => {
          const team = inn === 1 ? detail.match.teamA : detail.match.teamB;
          const tot = detail.inningsTotals[inn];
          const active = viewInn === inn;
          return (
            <button
              key={inn}
              type="button"
              onClick={() => setViewInn(inn)}
              className={`rounded-xl px-4 py-2.5 text-center text-xs font-extrabold transition ${
                active
                  ? 'kb-btn-emerald shadow-lg'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <span>{team.name} Innings</span>
              <span className="ml-2 font-mono-num">
                {tot ? `(${tot.runs}/${tot.wickets})` : '(Yet to bat)'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Batting Card */}
      <section className="kb-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            {activeTeam.name} Batting
          </h3>
          {total && (
            <span className="font-mono-num text-xs text-slate-400">
              Extras: <strong className="text-white">{total.extras}</strong>
            </span>
          )}
        </div>

        {batters.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">Innings has not started yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/70 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-2.5">Batter</th>
                  <th className="px-3 py-2.5 text-right">R</th>
                  <th className="px-3 py-2.5 text-right">B</th>
                  <th className="px-3 py-2.5 text-right">4s</th>
                  <th className="px-3 py-2.5 text-right">6s</th>
                  <th className="px-5 py-2.5 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {batters.map((b) => (
                  <tr key={b.name} className={b.isOnStrike ? 'bg-emerald-500/8' : 'hover:bg-slate-800/30'}>
                    <td className="px-5 py-2.5">
                      <p className="font-bold text-white">
                        {b.name} {b.isAtCrease && !b.out && <span className="text-emerald-400">*</span>}
                      </p>
                      <p className="text-[11px] text-slate-400">{b.out ? b.dismissal : 'not out'}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-sm font-extrabold text-white">{b.runs}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-400">{b.balls}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-400">{b.fours}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-400">{b.sixes}</td>
                    <td className="px-5 py-2.5 text-right font-mono-num font-semibold text-slate-200">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Glowing emerald Total footer matching Panel 4 */}
        {total && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-emerald-500 to-emerald-400 px-5 py-3 text-xs font-extrabold text-slate-950">
            <span>Total</span>
            <span className="font-mono-num text-sm">
              {total.runs}/{total.wickets} ({total.overs} Overs)
            </span>
            <span className="font-mono-num">CRR: {total.runRate.toFixed(2)}</span>
          </div>
        )}
      </section>

      {/* Bowling Card */}
      <section className="kb-card overflow-hidden rounded-2xl">
        <div className="border-b border-slate-800 px-5 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">Bowling</h3>
        </div>
        {bowlers.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">No overs bowled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/70 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-2.5">Bowler</th>
                  <th className="px-3 py-2.5 text-right">O</th>
                  <th className="px-3 py-2.5 text-right">M</th>
                  <th className="px-3 py-2.5 text-right">R</th>
                  <th className="px-3 py-2.5 text-right">W</th>
                  <th className="px-5 py-2.5 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {bowlers.map((bo) => (
                  <tr key={bo.name} className={bo.isCurrent ? 'bg-purple-500/8' : 'hover:bg-slate-800/30'}>
                    <td className="px-5 py-2.5 font-bold text-white">
                      {bo.name} {bo.isCurrent && <span className="text-purple-400">•</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-300">{bo.overs}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-400">{bo.maidens}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-slate-300">{bo.runs}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-sm font-extrabold text-emerald-400">{bo.wickets}</td>
                    <td className="px-5 py-2.5 text-right font-mono-num font-semibold text-slate-200">
                      {bo.economy.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {fow.length > 0 && (
        <section className="kb-card rounded-2xl p-4">
          <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            Fall of Wickets
          </h3>
          <div className="flex flex-wrap gap-2">
            {fow.map((f) => (
              <span
                key={f.seq}
                className="rounded-lg border border-rose-500/30 bg-rose-950/25 px-2.5 py-1 text-[11px] font-mono-num text-rose-200"
              >
                {f.wicketNumber}-{f.scoreAtFall} ({f.batter}, {f.overs})
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

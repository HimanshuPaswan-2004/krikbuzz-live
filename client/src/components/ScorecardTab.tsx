import { useState } from 'react';
import type { MatchDetailPayload } from '../types';

export function ScorecardTab({ detail }: { detail: MatchDetailPayload }) {
  const [viewInn, setViewInn] = useState<1 | 2>(detail.scoreboard.innings);

  const batters = detail.battingCard[viewInn] || [];
  const bowlers = detail.bowlingCard[viewInn] || [];
  const fow = detail.fallOfWickets[viewInn] || [];
  const total = detail.inningsTotals[viewInn];

  return (
    <div className="space-y-4">
      {/* Innings toggle */}
      <div className="flex gap-2">
        {([1, 2] as const).map((inn) => {
          const team = inn === 1 ? detail.match.teamA : detail.match.teamB;
          const tot = detail.inningsTotals[inn];
          return (
            <button
              key={inn}
              type="button"
              onClick={() => setViewInn(inn)}
              className={`flex-1 rounded-xl border px-3 py-2 text-left text-xs transition ${
                viewInn === inn
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="font-bold">
                {team.code} <span className="text-[10px] font-normal">Inn {inn}</span>
              </span>
              <span className="ml-2 font-mono-num">
                {tot ? `${tot.runs}/${tot.wickets} (${tot.overs})` : 'Yet to bat'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Batting Card */}
      <section className="glass-panel overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">Batting</h2>
          {total && (
            <span className="font-mono-num text-xs text-slate-400">Extras: {total.extras}</span>
          )}
        </div>
        {batters.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">Innings has not started yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2">Batter</th>
                  <th className="px-2 py-2 text-right">R</th>
                  <th className="px-2 py-2 text-right">B</th>
                  <th className="px-2 py-2 text-right">4s</th>
                  <th className="px-2 py-2 text-right">6s</th>
                  <th className="px-4 py-2 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {batters.map((b) => (
                  <tr key={b.name} className={b.isOnStrike ? 'bg-emerald-500/5' : ''}>
                    <td className="px-4 py-2">
                      <p className="font-semibold text-white">
                        {b.name} {b.isAtCrease && !b.out && <span className="text-emerald-400">*</span>}
                      </p>
                      <p className="text-[10px] text-slate-400">{b.out ? b.dismissal : 'not out'}</p>
                    </td>
                    <td className="px-2 py-2 text-right font-mono-num font-bold text-white">{b.runs}</td>
                    <td className="px-2 py-2 text-right font-mono-num text-slate-400">{b.balls}</td>
                    <td className="px-2 py-2 text-right font-mono-num text-slate-400">{b.fours}</td>
                    <td className="px-2 py-2 text-right font-mono-num text-slate-400">{b.sixes}</td>
                    <td className="px-4 py-2 text-right font-mono-num text-slate-300">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bowling Card */}
      <section className="glass-panel overflow-hidden rounded-2xl">
        <div className="border-b border-slate-800 px-4 py-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">Bowling</h2>
        </div>
        {bowlers.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">No overs bowled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2">Bowler</th>
                  <th className="px-2 py-2 text-right">O</th>
                  <th className="px-2 py-2 text-right">M</th>
                  <th className="px-2 py-2 text-right">R</th>
                  <th className="px-2 py-2 text-right">W</th>
                  <th className="px-4 py-2 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {bowlers.map((bo) => (
                  <tr key={bo.name} className={bo.isCurrent ? 'bg-sky-500/5' : ''}>
                    <td className="px-4 py-2 font-semibold text-white">
                      {bo.name} {bo.isCurrent && <span className="text-sky-400">•</span>}
                    </td>
                    <td className="px-2 py-2 text-right font-mono-num text-slate-300">{bo.overs}</td>
                    <td className="px-2 py-2 text-right font-mono-num text-slate-400">{bo.maidens}</td>
                    <td className="px-2 py-2 text-right font-mono-num text-slate-300">{bo.runs}</td>
                    <td className="px-2 py-2 text-right font-mono-num font-bold text-emerald-300">{bo.wickets}</td>
                    <td className="px-4 py-2 text-right font-mono-num text-slate-300">
                      {bo.economy.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Fall of wickets */}
      {fow.length > 0 && (
        <section className="glass-panel rounded-2xl p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            Fall of Wickets
          </h3>
          <div className="flex flex-wrap gap-2">
            {fow.map((f) => (
              <span
                key={f.seq}
                className="rounded-lg border border-rose-500/25 bg-rose-950/20 px-2.5 py-1 text-[11px] font-mono-num text-rose-200"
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

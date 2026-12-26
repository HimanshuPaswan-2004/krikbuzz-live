import { useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import type { AskMatchResponse, InningsSummaryRecord } from '../types';

interface AskAiTabProps {
  matchId: string;
  summaries: InningsSummaryRecord[];
  fullPage?: boolean;
}

interface QaTurn {
  id: string;
  question: string;
  response?: AskMatchResponse;
  error?: string;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'Why is the batting team ahead?',
  'What happened in the last over?',
  'How many 4s and 6s so far?',
  "What is Kohli's career average?",
];

interface SpeechRecInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

/**
 * Matches Panel 5 of the design reference:
 * Purple gradient "Ask the Match · AI Powered by Gemini" assistant,
 * purple question pills, verified grounded response cards, voice mic input.
 */
export function AskAiTab({ matchId, summaries, fullPage = false }: AskAiTabProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [turns, setTurns] = useState<QaTurn[]>([]);

  const ask = async (rawQ: string) => {
    const q = rawQ.trim();
    if (!q || loading) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setQuestion('');
    setLoading(true);
    setTurns((prev) => [...prev, { id, question: q }]);
    try {
      const response = await api.askMatch(matchId, q);
      setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, response } : t)));
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === id
            ? { ...t, error: err instanceof ApiError ? err.message : 'Failed to reach AI assistant.' }
            : t,
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  const toggleVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setTurns((prev) => [
        ...prev,
        {
          id: `voice-${Date.now()}`,
          question: 'Voice input',
          error: 'Voice recognition is not supported in this browser. Try Chrome or Edge!',
        },
      ]);
      return;
    }
    if (listening) {
      setListening(false);
      return;
    }
    const rec = new Ctor();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript) {
        setQuestion(transcript);
        void ask(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const speakAnswer = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      window.speechSynthesis.speak(u);
    }
  };

  return (
    <section
      className={`kb-card-purple flex flex-col rounded-3xl p-5 ${
        fullPage ? 'min-h-[600px]' : 'h-[540px]'
      }`}
      aria-label="Ask the match AI"
    >
      {/* Purple Header */}
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-purple-500/25 pb-3.5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-500 to-violet-700 text-white shadow-lg shadow-purple-500/35">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-extrabold text-white">Ask the Match</h2>
            <p className="text-xs text-purple-200/80">
              AI Powered by <strong className="text-purple-200">Gemini</strong> · Verified stats only
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" /> Grounded
        </span>
      </div>

      {/* Chat Stream */}
      <div className="flex-1 space-y-3 overflow-y-auto pr-1 feed-scroll">
        {turns.length === 0 ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-purple-400/25 bg-[#0D1228]/85 p-4 text-xs text-slate-200">
              <p className="font-bold text-purple-200">Ask anything about the live match</p>
              <p className="mt-1.5 leading-relaxed text-slate-300">
                Every number is verified against our deterministic match-facts engine before reaching
                you. Try asking about the top scorer, last over, chase equation — or ask career
                trivia to watch our anti-hallucination refusal in action!
              </p>
            </div>
            {summaries.map((sum) => (
              <div key={sum.id} className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-4 text-xs">
                <p className="font-bold text-emerald-300">
                  AI Innings {sum.innings} Summary · {sum.scoreLine}
                </p>
                <p className="mt-1 font-semibold text-white">{sum.headline}</p>
                <ul className="mt-2 space-y-1 text-[11px] text-slate-300">
                  {sum.highlights.map((h, i) => (
                    <li key={i}>• {h}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          turns.map((t) => (
            <div key={t.id} className="space-y-2">
              <div className="flex justify-end">
                <p className="kb-btn-purple max-w-[85%] rounded-2xl rounded-br-sm px-4 py-2.5 text-xs font-semibold">
                  {t.question}
                </p>
              </div>
              {t.error ? (
                <p className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
                  {t.error}
                </p>
              ) : !t.response ? (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-purple-500/30 bg-[#0D1228]/90 px-4 py-2.5 text-xs text-purple-200">
                  <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                  Querying Gemini with verified match facts…
                </div>
              ) : (
                <div className="rounded-2xl rounded-bl-sm border border-purple-400/25 bg-[#0C1226]/92 p-4 text-xs shadow-lg">
                  <p className="leading-relaxed text-slate-100">{t.response.answer}</p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/90 pt-2 text-[10px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold ${
                          t.response.refused
                            ? 'border border-amber-500/35 bg-amber-500/15 text-amber-300'
                            : 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {t.response.refused ? 'Safely Refused' : 'Grounded & Verified'}
                      </span>
                      <span className="rounded-full bg-purple-500/15 px-2 py-0.5 font-semibold text-purple-200 uppercase">
                        {t.response.source}
                      </span>
                      {t.response.citations.length > 0 && (
                        <span className="font-mono-num text-slate-400">
                          seq #{t.response.citations[0]}–#{t.response.citations[t.response.citations.length - 1]}
                        </span>
                      )}
                      <span className="font-mono-num text-slate-500">{t.response.latencyMs}ms</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => speakAnswer(t.response!.answer)}
                      aria-label="Read answer aloud"
                      title="Read answer aloud"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Suggestion pills matching Panel 5 */}
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => void ask(s)}
            className="shrink-0 rounded-full border border-purple-400/30 bg-[#0D1329]/85 px-3 py-1.5 text-[11px] font-medium text-purple-100 transition hover:border-purple-400 hover:bg-purple-500/20"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input with Voice Mic */}
      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
          title="Voice Ask the Match (Web Speech API)"
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
            listening
              ? 'animate-pulse border-rose-400 bg-rose-500/20 text-rose-200'
              : 'border-purple-400/35 bg-[#0D1329] text-purple-200 hover:border-purple-300'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <input
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? 'Listening… speak your question' : 'Ask anything about the match…'}
          className="flex-1 rounded-xl border border-purple-400/30 bg-[#0A0F22]/90 px-4 py-2 text-xs text-white outline-none placeholder:text-slate-400 focus:border-purple-400"
        />
        <button
          type="submit"
          disabled={loading}
          aria-label="Send question"
          className="kb-btn-purple inline-flex h-10 w-10 items-center justify-center rounded-xl transition disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}

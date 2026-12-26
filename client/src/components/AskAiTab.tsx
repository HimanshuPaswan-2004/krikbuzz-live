import { useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import type { AskMatchResponse, InningsSummaryRecord } from '../types';

interface AskAiTabProps {
  matchId: string;
  summaries: InningsSummaryRecord[];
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
  'What happened in the last over?',
  'How many 4s and 6s so far?',
  'What is the required run rate?',
  "What is Kohli's career average?", // showcases anti-hallucination refusal!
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

export function AskAiTab({ matchId, summaries }: AskAiTabProps) {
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

  // Bonus: Voice "Ask the match" using Web Speech API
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
    <section className="glass-panel flex h-[540px] flex-col rounded-2xl p-4" aria-label="Ask the match AI">
      <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-white">
            <Sparkles className="h-4 w-4 text-indigo-400" />
            Ask the Match AI
          </h2>
          <p className="text-[11px] text-slate-400">
            Strictly grounded in stored balls · refuses unanswerable stats
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/35 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
          <ShieldCheck className="h-3 w-3" /> Verified
        </span>
      </div>

      {/* Suggestion chips */}
      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => void ask(s)}
            className="shrink-0 rounded-full border border-slate-700/80 bg-slate-900/70 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-indigo-400/60 hover:text-indigo-200"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Conversation stream */}
      <div className="flex-1 space-y-3 overflow-y-auto pr-1 feed-scroll">
        {turns.length === 0 ? (
          <div className="space-y-3 pt-2">
            <div className="rounded-xl border border-indigo-500/25 bg-indigo-950/25 p-3.5 text-xs text-slate-300">
              <p className="font-bold text-indigo-200">Try asking with text or voice</p>
              <p className="mt-1 leading-relaxed text-slate-400">
                Every numeric claim is verified against our deterministic match-facts engine before
                it reaches you. Ask about top scorers, bowling figures, last over, boundaries — or
                test our refusal guardrails with career trivia!
              </p>
            </div>
            {summaries.map((sum) => (
              <div key={sum.id} className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs">
                <p className="font-bold text-emerald-300">
                  Innings {sum.innings} Summary · {sum.scoreLine}
                </p>
                <p className="mt-1 font-medium text-white">{sum.headline}</p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-400">
                  {sum.highlights.map((h, i) => (
                    <li key={i}>• {h}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          turns.map((t) => (
            <div key={t.id} className="space-y-1.5">
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-sm border border-indigo-500/35 bg-indigo-500/20 px-3 py-2 text-xs text-indigo-100">
                  {t.question}
                </p>
              </div>
              {t.error ? (
                <p className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
                  {t.error}
                </p>
              ) : !t.response ? (
                <div className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs text-slate-400">
                  <Sparkles className="h-3.5 w-3.5 animate-pulse text-indigo-400" />
                  Checking stored ball facts…
                </div>
              ) : (
                <div className="rounded-2xl rounded-bl-sm border border-slate-700/70 bg-slate-900/80 p-3 text-xs">
                  <p className="leading-relaxed text-slate-100">{t.response.answer}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[10px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          t.response.refused
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {t.response.refused ? 'Safely Refused' : 'Grounded & Verified'}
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
                      title="Read answer aloud"
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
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

      {/* Input with Voice Mic (Bonus) */}
      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
          title="Voice Ask the Match (Web Speech API)"
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            listening
              ? 'border-rose-400 bg-rose-500/20 text-rose-300 animate-pulse'
              : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-indigo-400 hover:text-indigo-200'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <input
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? 'Listening… speak your question' : 'Ask about top scorer, last over, 6s…'}
          className="flex-1 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-xs text-white outline-none placeholder:text-slate-500 focus:border-indigo-500"
        />
        <button
          type="submit"
          disabled={loading}
          aria-label="Ask AI"
          className="inline-flex items-center justify-center rounded-xl bg-indigo-500 px-3.5 py-2 text-white transition hover:bg-indigo-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}

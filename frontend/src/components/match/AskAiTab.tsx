import { useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import { ApiError, api } from '../../lib/api';
import type { AskMatchResponse, InningsSummaryRecord } from '../../types';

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
 * Matches Panel 5 (AI Ask the Match - Gemini):
 * Crisp white card, purple Sparkles header, bold green user bubble, clean soft-gray AI card.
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
        { id: `voice-${Date.now()}`, question: 'Voice input', error: 'Voice recognition requires Chrome or Edge.' },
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
      className={`kb-card flex flex-col rounded-3xl p-5 sm:p-6 ${fullPage ? 'min-h-[600px]' : 'h-[540px]'}`}
      aria-label="Ask the match AI"
    >
      {/* Header matching Panel 5 */}
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-purple-100 text-purple-700">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Ask the Match</h2>
            <p className="text-xs text-slate-500">
              Powered by <strong className="text-purple-700">Google Gemini</strong> · verified facts only
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" /> Grounded
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto pr-1 feed-scroll">
        {turns.length === 0 ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-purple-100 bg-purple-50/60 p-4 text-xs text-slate-700">
              <p className="font-bold text-purple-900">Ask anything about the live match</p>
              <p className="mt-1 leading-relaxed text-slate-600">
                Every number is verified against stored ball-by-ball data before you see it. Ask about top scorers, bowling figures, last over — or ask career trivia to test our refusal guardrail!
              </p>
            </div>
            {summaries.map((sum) => (
              <div key={sum.id} className="kb-card-mint rounded-2xl p-4 text-xs">
                <p className="font-bold text-emerald-800">
                  AI Innings {sum.innings} Summary · {sum.scoreLine}
                </p>
                <p className="mt-1 font-semibold text-slate-900">{sum.headline}</p>
                <ul className="mt-2 space-y-1 text-[11px] text-slate-700">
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
                <p className="kb-btn-green max-w-[85%] rounded-2xl rounded-br-sm px-4 py-2.5 text-xs font-semibold">
                  {t.question}
                </p>
              </div>
              {t.error ? (
                <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
                  {t.error}
                </p>
              ) : !t.response ? (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                  <Sparkles className="h-3.5 w-3.5 animate-pulse text-purple-600" />
                  Thinking with Gemini + verifying stats…
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-purple-100 text-purple-700">
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  <div className="flex-1 rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 p-3.5 text-xs">
                    <p className="leading-relaxed text-slate-800">{t.response.answer}</p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[10px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 font-bold ${
                            t.response.refused
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {t.response.refused ? 'Safely Refused' : 'Verified'}
                        </span>
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 font-bold uppercase text-purple-700">
                          {t.response.source}
                        </span>
                        {t.response.citations.length > 0 && (
                          <span className="font-mono-num text-slate-500">
                            seq #{t.response.citations[0]}–#{t.response.citations[t.response.citations.length - 1]}
                          </span>
                        )}
                        {t.response.generatedAt && (
                          <span className="font-mono-num text-slate-400">
                            {new Date(t.response.generatedAt).toLocaleTimeString()}
                          </span>
                        )}
                        <span className="font-mono-num text-slate-400">{t.response.latencyMs}ms</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakAnswer(t.response!.answer)}
                        aria-label="Read aloud"
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {t.response.verificationNote && (
                      <p className="mt-1.5 text-[10px] text-slate-500">
                        Source: {t.response.verificationNote}
                        {t.response.seqRange ? ` (cycle range #${t.response.seqRange[0]}–#${t.response.seqRange[1]})` : ''}
                      </p>
                    )}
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
            className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-purple-300 hover:bg-purple-50 hover:text-purple-700"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input row with Voice Mic + Green Send button */}
      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
          title="Voice Ask the Match"
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${
            listening
              ? 'animate-pulse border-rose-400 bg-rose-50 text-rose-600'
              : 'border-slate-300 bg-white text-slate-600 hover:border-purple-400 hover:text-purple-700'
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
          className="flex-1 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
        />
        <button
          type="submit"
          disabled={loading}
          aria-label="Ask AI"
          className="kb-btn-green inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}

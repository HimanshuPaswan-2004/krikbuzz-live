import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, ShieldCheck, ShieldAlert } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import type { ChatMessage, User } from '../types';

interface ChatTabProps {
  matchId: string;
  user: User | null;
  messages: ChatMessage[];
  onMessageSent: (msg: ChatMessage) => void;
  onRequireAuth: () => void;
}

export function ChatTab({ matchId, user, messages, onMessageSent, onRequireAuth }: ChatTabProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [remaining, setRemaining] = useState<number>(5);
  const [notice, setNotice] = useState<{ kind: 'mod' | 'rate' | 'err'; text: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setNotice(null);
    try {
      const res = await api.sendChat(matchId, trimmed);
      setText('');
      if (res.rateLimit) setRemaining(res.rateLimit.remaining);
      onMessageSent(res.message);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setNotice({ kind: 'mod', text: err.message });
        } else if (err.status === 429) {
          setNotice({ kind: 'rate', text: err.message });
          setRemaining(0);
        } else {
          setNotice({ kind: 'err', text: err.message });
        }
      } else {
        setNotice({ kind: 'err', text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="glass-panel flex h-[540px] flex-col rounded-2xl p-4" aria-label="Live fan chat">
      <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
        <div>
          <h2 className="text-sm font-bold text-white">Live Fan Chat</h2>
          <p className="flex items-center gap-1 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            AI-moderated · 5 msgs / 10s limit
          </p>
        </div>
        <div className="flex items-center gap-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              title="Rate limit quota (5 per 10s)"
              className={`h-2 w-2 rounded-full transition ${
                i < remaining ? 'bg-emerald-400' : 'bg-slate-700'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Message stream */}
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-1 feed-scroll">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <p className="font-semibold text-slate-400">Stadium chat is wide open!</p>
            <p className="mt-1">Drop your match prediction or cheer for your team.</p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = user?.id === m.userId;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-300">{mine ? 'You' : m.userName}</span>
                  {m.userRole === 'admin' && (
                    <span className="rounded bg-indigo-500/20 px-1 text-[9px] font-bold text-indigo-300 uppercase">
                      Admin
                    </span>
                  )}
                  <span className="font-mono-num">
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    mine
                      ? 'rounded-br-sm bg-emerald-500/20 text-emerald-100 border border-emerald-500/35'
                      : 'rounded-bl-sm bg-slate-800/80 text-slate-100 border border-slate-700/60'
                  }`}
                >
                  {m.text}
                </p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {notice && (
        <div
          className={`mt-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            notice.kind === 'mod'
              ? 'border-rose-500/40 bg-rose-950/50 text-rose-200'
              : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <input
          type="text"
          maxLength={280}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Say something about the match…' : 'Sign in to join fan chat…'}
          className="flex-1 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-xs text-white outline-none placeholder:text-slate-500 focus:border-emerald-500"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send chat message"
          className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-3.5 py-2 text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}

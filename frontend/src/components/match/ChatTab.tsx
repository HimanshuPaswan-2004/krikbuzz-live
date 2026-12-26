import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ApiError, api } from '../../lib/api';
import type { ChatMessage, User } from '../../types';

interface ChatTabProps {
  matchId: string;
  user: User | null;
  messages: ChatMessage[];
  onMessageSent: (msg: ChatMessage) => void;
  onRequireAuth: () => void;
}

const AVATAR_COLORS = ['bg-emerald-600', 'bg-purple-600', 'bg-sky-600', 'bg-amber-500', 'bg-rose-500'];

function avatarColor(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

/**
 * Matches Panel 8 (Fan Chat Live):
 * Clean white card, avatar circles, AI moderation badge, 5/10s quota dots, green send button.
 */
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
        if (err.status === 422) setNotice({ kind: 'mod', text: err.message });
        else if (err.status === 429) {
          setNotice({ kind: 'rate', text: err.message });
          setRemaining(0);
        } else setNotice({ kind: 'err', text: err.message });
      } else setNotice({ kind: 'err', text: 'Failed to send message.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="kb-card flex h-[540px] flex-col rounded-3xl p-5" aria-label="Live fan chat">
      <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">Fan Chat</h2>
          <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            AI-moderated · 5 msgs / 10s limit
          </p>
        </div>
        <div className="flex items-center gap-1" title="Remaining message quota (5 per 10s)">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className={`h-2 w-2 rounded-full transition ${i < remaining ? 'bg-emerald-500' : 'bg-slate-200'}`}
            />
          ))}
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pr-1 feed-scroll">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-400">
            <p className="font-bold text-slate-600">Stadium chat is wide open!</p>
            <p className="mt-1">Drop your cheer or call the next big over.</p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = user?.id === m.userId;
            return (
              <div key={m.id} className="flex items-start gap-2.5">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white ${avatarColor(m.userName)}`}>
                  {m.userName.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-bold text-slate-900">{mine ? 'You' : m.userName}</span>
                    {m.userRole === 'admin' && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700 uppercase">
                        Admin
                      </span>
                    )}
                    <span className="font-mono-num text-[10px] text-slate-400">
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-700">{m.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {notice && (
        <div
          className={`mt-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
            notice.kind === 'mod'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex gap-2 border-t border-slate-100 pt-3">
        <input
          type="text"
          maxLength={280}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Type a message…' : 'Sign in to join fan chat…'}
          className="flex-1 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send message"
          className="kb-btn-green inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}

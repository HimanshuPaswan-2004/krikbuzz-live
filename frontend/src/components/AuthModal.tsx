import { useEffect, useState, type FormEvent } from 'react';
import { Lock, Mail, User as UserIcon, X } from 'lucide-react';
import { ApiError, api, setStoredToken } from '../lib/api';
import type { User } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (user: User) => void;
}

export function AuthModal({ open, initialMode = 'signup', onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
    }
  }, [open, initialMode]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'signup'
          ? await api.signup(email, password, name)
          : await api.login(email, password);
      setStoredToken(res.token);
      onAuthenticated(res.user);
      onClose();
      setName('');
      setPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="glass-panel relative w-full max-w-md rounded-2xl p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 id="auth-modal-title" className="text-xl font-extrabold text-white">
          {mode === 'signup' ? 'Join Krikbuzz Live' : 'Welcome back'}
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          {mode === 'signup'
            ? 'Predict overs, climb the leaderboard, and chat live with fans.'
            : 'Sign in with your fan or admin account.'}
        </p>

        <div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-900/90 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-bold transition ${
              mode === 'signup' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign up
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-bold transition ${
              mode === 'login' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            Log in
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'signup' && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-300">Display name</span>
              <div className="relative">
                <UserIcon className="absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Himanshu"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 py-2 pr-3 pl-9 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-300">Email</span>
            <div className="relative">
              <Mail className="absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="fan@krikbuzz.live"
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 py-2 pr-3 pl-9 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-300">Password</span>
            <div className="relative">
              <Lock className="absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 py-2 pr-3 pl-9 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          </label>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {busy ? 'Please wait…' : mode === 'signup' ? 'Create fan account' : 'Log in'}
          </button>
        </form>
        <p className="mt-3 text-center text-[11px] text-slate-500">
          Public signups always receive the <span className="font-semibold text-slate-300">fan</span> role enforced server-side.
        </p>
      </div>
    </div>
  );
}

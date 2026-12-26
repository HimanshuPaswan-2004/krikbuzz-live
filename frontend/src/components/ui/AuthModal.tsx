import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, Lock, Mail, User as UserIcon, X } from 'lucide-react';
import { ApiError, api, setStoredToken } from '../../lib/api';
import type { User } from '../../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (user: User) => void;
}

/**
 * Matches Panel 2 (Authentication - Login / Sign Up):
 * Split dark-navy branded left panel + crisp white right form with eye toggle.
 */
export function AuthModal({ open, initialMode = 'login', onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative grid w-full max-w-2xl grid-cols-1 overflow-hidden rounded-3xl bg-white shadow-2xl md:grid-cols-[0.95fr_1.15fr]">
        {/* Left Dark Navy Brand Panel (Panel 2) */}
        <div className="relative hidden flex-col justify-between bg-[#0B1628] p-8 text-white md:flex">
          <div className="pointer-events-none absolute -bottom-16 -left-16 h-48 w-48 rounded-full bg-emerald-500/20 blur-3xl" />
          <div className="relative">
            <div className="flex items-center gap-2">
              <img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg" />
              <span className="text-xl font-extrabold tracking-tight">
                Krikbuzz<span className="text-emerald-400">Live</span>
              </span>
            </div>
            <h2 className="mt-8 text-2xl font-extrabold leading-tight">
              Your Ultimate
              <br />
              Cricket Companion
            </h2>
            <ul className="mt-6 space-y-3 text-xs text-slate-300">
              {[
                'Live Scores & Zero-Gap Replay',
                'AI Match Insights Powered by Gemini',
                'Over Predictions & Leaderboard',
                'Realtime Moderated Fan Chat',
              ].map((line) => (
                <li key={line} className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="relative text-[11px] text-slate-400">
            Secure scrypt + JWT auth · roles enforced server-side.
          </p>
        </div>

        {/* Right Clean White Form */}
        <div className="relative p-6 sm:p-8">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Underline tabs matching Panel 2 */}
          <div className="flex border-b border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 pb-2.5 text-sm font-bold transition border-b-2 ${
                mode === 'login'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 pb-2.5 text-sm font-bold transition border-b-2 ${
                mode === 'signup'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              Sign Up
            </button>
          </div>

          <h2 id="auth-modal-title" className="mt-5 text-2xl font-extrabold text-slate-900">
            {mode === 'login' ? 'Welcome Back' : 'Create Account'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {mode === 'login'
              ? 'Login to continue to Krikbuzz Live'
              : 'Sign up as a fan to predict overs & join live chat'}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {mode === 'signup' && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700">Display Name</span>
                <div className="relative">
                  <UserIcon className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={40}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Himanshu Paswan"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
              </label>
            )}

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-700">Email</span>
              <div className="relative">
                <Mail className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="fan@krikbuzz.live"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-700">Password</span>
              <div className="relative">
                <Lock className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-9 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="absolute top-2.5 right-3 text-slate-400 hover:text-slate-700"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="kb-btn-green w-full rounded-xl py-2.5 text-sm font-bold transition disabled:opacity-60"
            >
              {busy ? 'Please wait…' : mode === 'login' ? 'Login' : 'Create Fan Account'}
            </button>
          </form>

          <p className="mt-4 text-center text-[11px] text-slate-400">
            Public signups always receive the <strong className="text-slate-600">fan</strong> role enforced on the server.
          </p>
        </div>
      </div>
    </div>
  );
}

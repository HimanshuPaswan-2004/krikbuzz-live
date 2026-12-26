import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Home,
  MessageSquare,
  Sparkles,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { AnalyticsPanel } from './components/match/AnalyticsPanel';
import { AskAiTab } from './components/match/AskAiTab';
import { ChatTab } from './components/match/ChatTab';
import { FeedTab } from './components/match/FeedTab';
import { PredictTab } from './components/match/PredictTab';
import { ScorecardTab } from './components/match/ScorecardTab';
import { ScoreHero } from './components/match/ScoreHero';
import { AdminDashboardPage } from './components/pages/AdminDashboardPage';
import { HomePage } from './components/pages/HomePage';
import { ProfilePage } from './components/pages/ProfilePage';
import { AuthModal } from './components/ui/AuthModal';
import { ReplayToast } from './components/ui/ReplayToast';
import { useMatchStream } from './hooks/useMatchStream';
import { api, getStoredToken, setStoredToken } from './lib/api';
import type { AppPage, HealthInfo, User } from './types';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const MATCH_ID = 'demo';

type LiveSubTab = 'feed' | 'scorecard' | 'analytics' | 'summary';

const MOBILE_TABS: Array<{ id: AppPage; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'live', label: 'Live', icon: Activity },
  { id: 'predictions', label: 'Predict', icon: Trophy },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState<AppPage>('home');
  const [liveSubTab, setLiveSubTab] = useState<LiveSubTab>('feed');
  const [railTab, setRailTab] = useState<'predict' | 'chat' | 'ask'>('predict');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [highlightedSeq, setHighlightedSeq] = useState<number | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  const stream = useMatchStream(MATCH_ID, user, soundEnabled);

  // Restore saved session on load
  useEffect(() => {
    if (!getStoredToken()) return;
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setStoredToken(null));
  }, []);

  // Poll real /api/health telemetry gently for Admin Dashboard & Home card
  useEffect(() => {
    const fetchHealth = () => {
      api
        .health()
        .then((h) => setHealth(h))
        .catch(() => undefined);
    };
    fetchHealth();
    const timer = window.setInterval(fetchHealth, page === 'simulator' ? 4000 : 15000);
    return () => window.clearInterval(timer);
  }, [page]);

  // Keyboard shortcuts: 1-6 switch pages, M toggles sound, Esc closes overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === 'Escape') {
        setAuthOpen(false);
        setMobileMenuOpen(false);
        return;
      }
      if (isInput) return;
      if (e.key === 'm' || e.key === 'M') setSoundEnabled((s) => !s);
      else if (e.key === '1') setPage('home');
      else if (e.key === '2') setPage('live');
      else if (e.key === '3') setPage('scorecard');
      else if (e.key === '4') setPage('predictions');
      else if (e.key === '5') setPage('chat');
      else if (e.key === '6') setPage('ask');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openAuth = useCallback((mode: 'login' | 'signup') => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  // Bonus: Web Push wicket alerts
  const handleTogglePush = useCallback(async () => {
    if (pushEnabled) {
      setPushEnabled(false);
      stream.pushToast({ kind: 'info', title: 'Wicket push alerts muted for this session' });
      return;
    }
    if (!('Notification' in window)) {
      stream.pushToast({ kind: 'error', title: 'Notifications not supported in this browser' });
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      stream.pushToast({ kind: 'error', title: 'Notification permission denied' });
      return;
    }
    try {
      const { publicKey } = await api.getVapidKey();
      if ('serviceWorker' in navigator && publicKey) {
        const reg = await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        const sub =
          existing ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
          }));
        await api.subscribePush(MATCH_ID, sub.toJSON());
      }
      setPushEnabled(true);
      stream.pushToast({
        kind: 'points',
        title: 'Wicket push alerts enabled!',
        subtitle: 'You will be notified immediately whenever a wicket falls.',
      });
    } catch {
      setPushEnabled(true);
      stream.pushToast({ kind: 'info', title: 'Wicket alerts enabled (local notification fallback)' });
    }
  }, [pushEnabled, stream]);

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    stream.pushToast({ kind: 'info', title: 'Signed out' });
    if (page === 'profile') setPage('home');
  };

  return (
    <div className="min-h-dvh overflow-x-hidden pb-20 lg:pb-8">
      <Navbar
        page={page}
        onNavigate={(next) => {
          setPage(next);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        connection={stream.connection}
        reconnectAttempt={stream.reconnectAttempt}
        latencyMs={stream.latencyMs}
        dropCountdown={stream.dropCountdown}
        soundEnabled={soundEnabled}
        pushEnabled={pushEnabled}
        user={user}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onTogglePush={() => void handleTogglePush()}
        onSimulateDrop={() => stream.simulateNetworkDrop(8)}
        onOpenAuth={openAuth}
      />

      <div className="mx-auto flex max-w-[1440px]">
        <Sidebar
          page={page}
          user={user}
          lastSeq={stream.lastSeq}
          instanceId={stream.instanceId}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNavigate={(next) => {
            setPage(next);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />

        <main id="main-content" className="min-w-0 flex-1 px-4 py-5 sm:px-6">
          {/* Global loading skeleton when no data yet */}
          {stream.loading && !stream.detail && page !== 'home' && (
            <div className="space-y-4">
              <div className="kb-card h-48 animate-pulse rounded-2xl bg-slate-200/70" />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="kb-card h-64 animate-pulse rounded-2xl bg-slate-200/70" />
                <div className="kb-card h-64 animate-pulse rounded-2xl bg-slate-200/70" />
              </div>
            </div>
          )}

          {/* Global error state */}
          {stream.error && !stream.detail && page !== 'home' && (
            <div className="kb-card flex flex-col items-center justify-center rounded-3xl p-10 text-center">
              <WifiOff className="h-10 w-10 text-rose-500" />
              <h1 className="mt-3 text-lg font-bold text-slate-900">Unable to connect to live feed</h1>
              <p className="mt-1 max-w-sm text-xs text-slate-500">{stream.error}</p>
              <button
                type="button"
                onClick={() => void stream.refreshDetail()}
                className="kb-btn-green mt-4 rounded-xl px-5 py-2 text-xs font-bold"
              >
                Retry Connection
              </button>
            </div>
          )}

          {/* HOME PAGE (Panel 1) */}
          {page === 'home' && (
            <HomePage
              detail={stream.detail}
              lastSeq={stream.lastSeq}
              aiProvider={health?.aiProvider || 'gemini'}
              onNavigate={(next) => {
                setPage(next);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {/* LIVE MATCH CENTRE (Panels 2 & 3) */}
          {page === 'live' && stream.detail && (
            <div className="animate-page-in space-y-5">
              <ScoreHero
                detail={stream.detail}
                balls={stream.balls}
                flashKind={stream.flashKind}
                isOfflineSnapshot={stream.isOfflineSnapshot}
                offlineSavedAt={stream.offlineSavedAt}
                onReconnectNow={stream.reconnectNow}
                onSelectBall={(b) => {
                  setHighlightedSeq(b.seq);
                  setLiveSubTab('feed');
                }}
              />

              <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.35fr_0.9fr] xl:items-start">
                {/* Left primary workspace */}
                <div className="space-y-4">
                  <div className="kb-card flex flex-wrap gap-1.5 rounded-2xl p-1.5">
                    {([
                      { id: 'feed', label: 'Live Commentary' },
                      { id: 'analytics', label: 'Analytics & Insights' },
                      { id: 'scorecard', label: 'Scorecard' },
                      { id: 'summary', label: 'AI Summary' },
                    ] as const).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setLiveSubTab(t.id)}
                        className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                          liveSubTab === t.id
                            ? t.id === 'summary'
                              ? 'kb-btn-purple'
                              : 'kb-btn-green'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {liveSubTab === 'feed' && (
                    <FeedTab
                      detail={stream.detail}
                      balls={stream.balls}
                      summaries={stream.summaries}
                      highlightedSeq={highlightedSeq}
                      onClearHighlight={() => setHighlightedSeq(null)}
                    />
                  )}
                  {liveSubTab === 'analytics' && <AnalyticsPanel detail={stream.detail} />}
                  {liveSubTab === 'scorecard' && <ScorecardTab detail={stream.detail} />}
                  {liveSubTab === 'summary' && (
                    <div className="space-y-4">
                      {stream.summaries.length === 0 ? (
                        <div className="kb-card-purple rounded-2xl p-8 text-center">
                          <Sparkles className="mx-auto h-8 w-8 text-purple-600" />
                          <h3 className="mt-3 text-base font-bold text-slate-900">
                            AI Innings Summary Pending
                          </h3>
                          <p className="mt-1 text-xs text-slate-600">
                            When the current innings completes, Gemini automatically generates and
                            broadcasts 3 grounded match highlights right here.
                          </p>
                        </div>
                      ) : (
                        stream.summaries.map((sum) => (
                          <div key={sum.id} className="kb-card-purple rounded-2xl p-5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold uppercase tracking-wider text-purple-700">
                                Innings {sum.innings} Summary · {sum.scoreLine}
                              </span>
                              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-purple-700">
                                {sum.source}
                              </span>
                            </div>
                            <h3 className="mt-2 text-base font-extrabold text-slate-900">{sum.headline}</h3>
                            <ul className="mt-3 space-y-2 text-xs text-slate-700">
                              {sum.highlights.map((h, i) => (
                                <li key={i} className="flex gap-2.5">
                                  <span className="font-mono-num font-bold text-emerald-700">0{i + 1}</span>
                                  <span>{h}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* Right interactive rail on xl desktop */}
                <aside className="sticky top-20 hidden space-y-3 xl:block" aria-label="Interactive match tools">
                  <div className="kb-card grid grid-cols-3 rounded-2xl p-1">
                    {([
                      { id: 'predict', label: 'Predict', icon: Trophy },
                      { id: 'chat', label: 'Chat', icon: MessageSquare },
                      { id: 'ask', label: 'Ask AI', icon: Sparkles },
                    ] as const).map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setRailTab(item.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                            railTab === item.id
                              ? item.id === 'ask'
                                ? 'bg-purple-600 text-white'
                                : 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {railTab === 'predict' && (
                    <PredictTab
                      matchId={MATCH_ID}
                      detail={stream.detail}
                      user={user}
                      myPredictions={stream.myPredictions}
                      leaderboard={stream.leaderboard}
                      onRequireAuth={() => openAuth('signup')}
                      onPredicted={(pred) => stream.setMyPredictions((prev) => [pred, ...prev])}
                    />
                  )}
                  {railTab === 'chat' && (
                    <ChatTab
                      matchId={MATCH_ID}
                      user={user}
                      messages={stream.chat}
                      onRequireAuth={() => openAuth('signup')}
                      onMessageSent={(msg) =>
                        stream.setChat((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
                      }
                    />
                  )}
                  {railTab === 'ask' && <AskAiTab matchId={MATCH_ID} summaries={stream.summaries} />}
                </aside>
              </div>
            </div>
          )}

          {/* DEDICATED SCORECARD PAGE (Panel 4) */}
          {page === 'scorecard' && stream.detail && <ScorecardTab detail={stream.detail} />}

          {/* DEDICATED PREDICTIONS PAGE (Panel 7) */}
          {page === 'predictions' && stream.detail && (
            <div className="animate-page-in mx-auto max-w-5xl">
              <PredictTab
                matchId={MATCH_ID}
                detail={stream.detail}
                user={user}
                myPredictions={stream.myPredictions}
                leaderboard={stream.leaderboard}
                onRequireAuth={() => openAuth('signup')}
                onPredicted={(pred) => stream.setMyPredictions((prev) => [pred, ...prev])}
                fullPage
              />
            </div>
          )}

          {/* DEDICATED FAN CHAT PAGE */}
          {page === 'chat' && (
            <div className="animate-page-in mx-auto max-w-3xl">
              <ChatTab
                matchId={MATCH_ID}
                user={user}
                messages={stream.chat}
                onRequireAuth={() => openAuth('signup')}
                onMessageSent={(msg) =>
                  stream.setChat((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
                }
              />
            </div>
          )}

          {/* DEDICATED ASK AI PAGE (Panel 5) */}
          {page === 'ask' && (
            <div className="animate-page-in mx-auto max-w-3xl">
              <AskAiTab matchId={MATCH_ID} summaries={stream.summaries} fullPage />
            </div>
          )}

          {/* DEDICATED ADMIN DASHBOARD & SIMULATOR (Panels 6 & 12) */}
          {page === 'simulator' && (
            <AdminDashboardPage
              matchId={MATCH_ID}
              detail={stream.detail}
              health={health}
              user={user}
              onRequireAuth={openAuth}
              onActionDone={(msg, isErr) =>
                stream.pushToast({ kind: isErr ? 'error' : 'info', title: msg })
              }
            />
          )}

          {/* PROFILE PAGE (Panel 11) */}
          {page === 'profile' && (
            <ProfilePage
              user={user}
              myPredictions={stream.myPredictions}
              pushEnabled={pushEnabled}
              soundEnabled={soundEnabled}
              onTogglePush={() => void handleTogglePush()}
              onToggleSound={() => setSoundEnabled((s) => !s)}
              onOpenAuth={openAuth}
              onLogout={handleLogout}
              onNavigate={setPage}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md shadow-[0_-2px_10px_rgba(15,23,42,0.05)] lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1 py-1.5">
          {MOBILE_TABS.map((t) => {
            const Icon = t.icon;
            const active = page === t.id;
            const isPurple = t.id === 'ask';
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setPage(t.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold transition ${
                  active
                    ? isPurple
                      ? 'bg-purple-50 text-purple-700'
                      : 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authOpen}
        initialMode={authMode}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(u) => {
          setUser(u);
          stream.pushToast({ kind: 'info', title: `Signed in as ${u.name} (${u.role})` });
        }}
      />

      <ReplayToast toasts={stream.toasts} />
    </div>
  );
}

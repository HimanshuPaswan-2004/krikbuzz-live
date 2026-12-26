import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ClipboardList,
  MessageSquare,
  Sparkles,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { AdminDrawer } from './components/AdminDrawer';
import { AskAiTab } from './components/AskAiTab';
import { AuthModal } from './components/AuthModal';
import { ChatTab } from './components/ChatTab';
import { FeedTab } from './components/FeedTab';
import { Header } from './components/Header';
import { PredictTab } from './components/PredictTab';
import { ReplayToast } from './components/ReplayToast';
import { ScorecardTab } from './components/ScorecardTab';
import { ScoreHero } from './components/ScoreHero';
import { useMatchStream } from './hooks/useMatchStream';
import { api, getStoredToken, setStoredToken } from './lib/api';
import type { ActiveTab, User } from './types';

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

const TABS: Array<{ id: ActiveTab; label: string; icon: typeof Activity; keyHint: string }> = [
  { id: 'feed', label: 'Live', icon: Activity, keyHint: '1' },
  { id: 'predict', label: 'Predict', icon: Trophy, keyHint: '2' },
  { id: 'chat', label: 'Chat', icon: MessageSquare, keyHint: '3' },
  { id: 'ask', label: 'Ask AI', icon: Sparkles, keyHint: '4' },
  { id: 'scorecard', label: 'Card', icon: ClipboardList, keyHint: '5' },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('feed');
  const [railTab, setRailTab] = useState<'predict' | 'chat' | 'ask'>('predict');
  const [authOpen, setAuthOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [highlightedSeq, setHighlightedSeq] = useState<number | null>(null);

  const stream = useMatchStream(MATCH_ID, user, soundEnabled);

  // Restore saved session on load
  useEffect(() => {
    if (!getStoredToken()) return;
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setStoredToken(null));
  }, []);

  // Keyboard shortcuts: 1-5 switch tabs, M toggles audio, Esc closes overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === 'Escape') {
        setAuthOpen(false);
        setAdminOpen(false);
        return;
      }
      if (isInput) return;
      if (e.key === 'm' || e.key === 'M') {
        setSoundEnabled((prev) => !prev);
      } else if (e.key === '1') setActiveTab('feed');
      else if (e.key === '2') setActiveTab('predict');
      else if (e.key === '3') setActiveTab('chat');
      else if (e.key === '4') setActiveTab('ask');
      else if (e.key === '5') setActiveTab('scorecard');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Bonus: Enable Web Push wicket alerts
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
      stream.pushToast({
        kind: 'info',
        title: 'Wicket alerts enabled (local notification fallback)',
      });
    }
  }, [pushEnabled, stream]);

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setAdminOpen(false);
    stream.pushToast({ kind: 'info', title: 'Signed out' });
  };

  return (
    <div className="min-h-dvh pb-20 lg:pb-8">
      <Header
        connection={stream.connection}
        latencyMs={stream.latencyMs}
        instanceId={stream.instanceId}
        lastSeq={stream.lastSeq}
        soundEnabled={soundEnabled}
        pushEnabled={pushEnabled}
        dropCountdown={stream.dropCountdown}
        user={user}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onTogglePush={() => void handleTogglePush()}
        onSimulateDrop={() => stream.simulateNetworkDrop(8)}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        onOpenAdmin={() => setAdminOpen(true)}
      />

      <main id="main-content" className="mx-auto max-w-7xl px-3 pt-4 sm:px-5 space-y-4">
        {/* Loading state */}
        {stream.loading && !stream.detail && (
          <div className="space-y-4">
            <div className="glass-panel h-48 animate-pulse rounded-2xl p-6" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="glass-panel h-64 animate-pulse rounded-2xl" />
              <div className="glass-panel h-64 animate-pulse rounded-2xl" />
            </div>
          </div>
        )}

        {/* Error state */}
        {stream.error && !stream.detail && (
          <div className="glass-panel flex flex-col items-center justify-center rounded-2xl p-10 text-center">
            <WifiOff className="h-10 w-10 text-rose-400" />
            <h1 className="mt-3 text-lg font-bold text-white">Unable to connect to match feed</h1>
            <p className="mt-1 max-w-sm text-xs text-slate-400">{stream.error}</p>
            <button
              type="button"
              onClick={() => void stream.refreshDetail()}
              className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Retry connection
            </button>
          </div>
        )}

        {stream.detail && (
          <>
            <ScoreHero
              detail={stream.detail}
              balls={stream.balls}
              flashKind={stream.flashKind}
              isOfflineSnapshot={stream.isOfflineSnapshot}
              offlineSavedAt={stream.offlineSavedAt}
              onSelectBall={(b) => {
                setHighlightedSeq(b.seq);
                setActiveTab('feed');
              }}
            />

            {/* Desktop: Dual-pane Broadcast Desk (Left: Feed/Card, Right: Predict/Chat/Ask rail) */}
            <div className="hidden lg:grid lg:grid-cols-[1.35fr_0.95fr] lg:gap-4 lg:items-start">
              {/* Left primary column */}
              <div className="space-y-3">
                <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/70 p-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('feed')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${
                      activeTab !== 'scorecard'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Live Feed & Visuals
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('scorecard')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${
                      activeTab === 'scorecard'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Full Scorecard
                  </button>
                </div>

                {activeTab === 'scorecard' ? (
                  <ScorecardTab detail={stream.detail} />
                ) : (
                  <FeedTab
                    detail={stream.detail}
                    balls={stream.balls}
                    summaries={stream.summaries}
                    highlightedSeq={highlightedSeq}
                    onClearHighlight={() => setHighlightedSeq(null)}
                  />
                )}
              </div>

              {/* Right interactive rail */}
              <aside className="sticky top-18 space-y-3" aria-label="Interactive match tools">
                <div className="grid grid-cols-3 rounded-xl border border-slate-800 bg-slate-900/70 p-1">
                  {([
                    { id: 'predict', label: 'Predict', icon: Trophy },
                    { id: 'chat', label: 'Fan Chat', icon: MessageSquare },
                    { id: 'ask', label: 'Ask AI', icon: Sparkles },
                  ] as const).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setRailTab(item.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                          railTab === item.id
                            ? 'bg-slate-800 text-white shadow'
                            : 'text-slate-400 hover:text-slate-200'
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
                    onRequireAuth={() => setAuthOpen(true)}
                    onPredicted={(pred) =>
                      stream.setMyPredictions((prev) => [pred, ...prev])
                    }
                  />
                )}
                {railTab === 'chat' && (
                  <ChatTab
                    matchId={MATCH_ID}
                    user={user}
                    messages={stream.chat}
                    onRequireAuth={() => setAuthOpen(true)}
                    onMessageSent={(msg) =>
                      stream.setChat((prev) =>
                        prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
                      )
                    }
                  />
                )}
                {railTab === 'ask' && (
                  <AskAiTab matchId={MATCH_ID} summaries={stream.summaries} />
                )}
              </aside>
            </div>

            {/* Mobile/Tablet: Clean Single-Column Tab View */}
            <div className="lg:hidden">
              {activeTab === 'feed' && (
                <FeedTab
                  detail={stream.detail}
                  balls={stream.balls}
                  summaries={stream.summaries}
                  highlightedSeq={highlightedSeq}
                  onClearHighlight={() => setHighlightedSeq(null)}
                />
              )}
              {activeTab === 'predict' && (
                <PredictTab
                  matchId={MATCH_ID}
                  detail={stream.detail}
                  user={user}
                  myPredictions={stream.myPredictions}
                  leaderboard={stream.leaderboard}
                  onRequireAuth={() => setAuthOpen(true)}
                  onPredicted={(pred) =>
                    stream.setMyPredictions((prev) => [pred, ...prev])
                  }
                />
              )}
              {activeTab === 'chat' && (
                <ChatTab
                  matchId={MATCH_ID}
                  user={user}
                  messages={stream.chat}
                  onRequireAuth={() => setAuthOpen(true)}
                  onMessageSent={(msg) =>
                    stream.setChat((prev) =>
                      prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
                    )
                  }
                />
              )}
              {activeTab === 'ask' && (
                <AskAiTab matchId={MATCH_ID} summaries={stream.summaries} />
              )}
              {activeTab === 'scorecard' && <ScorecardTab detail={stream.detail} />}
            </div>
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Primary match navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800/90 bg-[#060A11]/95 backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1 py-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold transition ${
                  active ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-400 hover:text-slate-200'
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
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(u) => {
          setUser(u);
          stream.pushToast({ kind: 'info', title: `Signed in as ${u.name} (${u.role})` });
        }}
      />

      <AdminDrawer
        open={adminOpen}
        matchId={MATCH_ID}
        simulatorRunning={stream.detail?.match.simulatorRunning ?? true}
        onClose={() => setAdminOpen(false)}
        onActionDone={(msg) => stream.pushToast({ kind: 'info', title: msg })}
      />

      <ReplayToast toasts={stream.toasts} />
    </div>
  );
}

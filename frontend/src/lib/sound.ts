/**
 * Zero-asset broadcast audio chimes using the Web Audio API.
 * Disabled by default; fans toggle with header sound button or `M` key.
 */
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

function playTone(freq: number, durationMs: number, delayMs = 0, type: OscillatorType = 'triangle', volume = 0.06) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delayMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + durationMs / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

export function playBallChime(kind: 'four' | 'six' | 'wicket' | 'points'): void {
  if (kind === 'four') {
    playTone(523.25, 160, 0, 'triangle', 0.05);
    playTone(659.25, 220, 90, 'triangle', 0.05);
  } else if (kind === 'six') {
    playTone(523.25, 180, 0, 'triangle', 0.06);
    playTone(659.25, 180, 90, 'triangle', 0.06);
    playTone(783.99, 280, 180, 'sine', 0.07);
  } else if (kind === 'wicket') {
    playTone(320, 180, 0, 'sawtooth', 0.04);
    playTone(220, 320, 110, 'sawtooth', 0.04);
  } else if (kind === 'points') {
    playTone(587.33, 140, 0, 'sine', 0.05);
    playTone(880, 240, 100, 'sine', 0.05);
  }
}

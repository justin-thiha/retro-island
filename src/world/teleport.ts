// The arrival side of T07's gather: a fade the overlay shows over the jump, a chain yank, then a horn.

const HOLD_MS = 150;
const FADE_MS = 650;

/** Black the instant the body lands, so the jump itself is never seen, then a fade back in. */
export function teleportAlpha(elapsedMs: number): number {
  if (elapsedMs < 0) return 0;
  if (elapsedMs < HOLD_MS) return 1;
  return Math.max(0, 1 - (elapsedMs - HOLD_MS) / FADE_MS);
}

let audio: AudioContext | null = null;

/** Browsers only let audio start from a user gesture, so the context is made on the first one. */
export function primeAudio(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    // No Web Audio: gathers stay silent.
  }
}

const HORN: readonly (readonly [hz: number, cents: number])[] = [
  [196, 0],
  [294, 4],
  [392, -3],
];

/** Seconds from the start of the yank to its snap, where the horn comes in. */
export const YANK_S = 0.55;

let noise: AudioBuffer | null = null;

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function burst(ctx: AudioContext, at: number, dur: number, hz: number, q: number, peak: number): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = hz;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peak, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(at, Math.random() * 0.5);
  src.stop(at + dur + 0.01);
}

/**
 * A synthesised chain yank: metal links rattling faster and higher as a whoosh rises under them,
 * ending in a hard snap at YANK_S. Returns whether it played.
 */
export function playYank(): boolean {
  if (!audio || audio.state !== 'running') return false;
  const ctx = audio;
  const t = ctx.currentTime;

  for (let i = 0, at = t; at < t + YANK_S - 0.03; i++) {
    burst(ctx, at, 0.035, 2600 + i * 180 + Math.random() * 900, 14, 0.22);
    at += Math.max(0.018, 0.07 - i * 0.005);
  }

  const whoosh = ctx.createBufferSource();
  whoosh.buffer = noiseBuffer(ctx);
  const sweep = ctx.createBiquadFilter();
  sweep.type = 'bandpass';
  sweep.Q.value = 1.2;
  sweep.frequency.setValueAtTime(300, t);
  sweep.frequency.exponentialRampToValueAtTime(3200, t + YANK_S);
  const swell = ctx.createGain();
  swell.gain.setValueAtTime(0.001, t);
  swell.gain.exponentialRampToValueAtTime(0.25, t + YANK_S);
  swell.gain.exponentialRampToValueAtTime(0.001, t + YANK_S + 0.06);
  whoosh.connect(sweep).connect(swell).connect(ctx.destination);
  whoosh.start(t);
  whoosh.stop(t + YANK_S + 0.08);

  const snap = t + YANK_S;
  burst(ctx, snap, 0.09, 1800, 2, 0.32);
  const thud = ctx.createOscillator();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(140, snap);
  thud.frequency.exponentialRampToValueAtTime(45, snap + 0.18);
  const thudGain = ctx.createGain();
  thudGain.gain.setValueAtTime(0.32, snap);
  thudGain.gain.exponentialRampToValueAtTime(0.001, snap + 0.22);
  thud.connect(thudGain).connect(ctx.destination);
  thud.start(snap);
  thud.stop(snap + 0.25);
  return true;
}

/**
 * A short synthesised horn: three detuned saws through a low-pass, swelling in and dying away.
 * `delayS` schedules it that many seconds ahead. Returns whether it played.
 */
export function playHorn(delayS = 0): boolean {
  if (!audio || audio.state !== 'running') return false;
  const t = audio.currentTime + delayS;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.18, t + 0.08);
  gain.gain.setValueAtTime(0.18, t + 0.7);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;
  filter.connect(gain).connect(audio.destination);
  for (const [hz, cents] of HORN) {
    const osc = audio.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = cents;
    osc.frequency.setValueAtTime(hz * 0.94, t);
    osc.frequency.linearRampToValueAtTime(hz, t + 0.12);
    osc.connect(filter);
    osc.start(t);
    osc.stop(t + 1.35);
  }
  return true;
}

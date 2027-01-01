// The one mixer (T96) and every sound that plays through it. All synthesised: there are no audio files.

export type Sting = 'cover' | 'banner' | 'flip' | 'celebrate' | 'horn';

declare global {
  interface Window {
    /** Dev only: every sting that played, oldest first. `at` is its start on the audio clock, in seconds. */
    __stings?: { sting: Sting; step?: number; at: number }[];
  }
}

const MASTER = 0.25;
const MUTE_RAMP_S = 0.03;
/** Seconds from the start of the horn's chain yank to its snap, where the horn itself comes in. */
const YANK_S = 0.55;

/** How long each sting lasts, in seconds. */
export const STING_S: Readonly<Record<Sting, number>> = { cover: 0.55, banner: 0.5, flip: 0.4, celebrate: 0.5, horn: YANK_S + 1.35 };

interface Mixer {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  /** Undoes the master, so the horn keeps the level it had before there was one. */
  readonly horn: GainNode;
}

let mixer: Mixer | null = null;
let muted = false;
/** What plays, and until when on the audio clock. */
let busy: { readonly sting: Sting; readonly until: number } | null = null;

function makeMixer(): Mixer {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = muted ? 0 : MASTER;
  master.connect(ctx.destination);
  const horn = ctx.createGain();
  horn.gain.value = 1 / MASTER;
  horn.connect(master);
  return { ctx, master, horn };
}

/** Browsers only let audio start from a user gesture, so the context is made on the first one. */
export function primeAudio(): void {
  try {
    mixer ??= makeMixer();
    if (mixer.ctx.state === 'suspended') mixer.ctx.resume().catch(() => {});
  } catch {
    // No Web Audio: everything stays silent.
  }
}

export function setMuted(next: boolean): void {
  if (next === muted) return;
  muted = next;
  if (!mixer) return;
  const { gain } = mixer.master;
  const now = mixer.ctx.currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(muted ? 0 : MASTER, now + MUTE_RAMP_S);
}

/** Cues laid end to end meet only to within float error. */
const TOUCHING_S = 1e-6;

function free(sting: Sting, at: number): boolean {
  if (sting === 'horn' || busy === null || at >= busy.until - TOUCHING_S) return true;
  return sting === 'flip' && busy.sting === 'flip';
}

/**
 * Plays a sting `delayS` seconds from now, unless another is still playing then: only flips ring over
 * each other, and the horn always plays. `step` is a flip's place in its batch. Returns whether it plays.
 */
export function play(sting: Sting, { step, delayS = 0 }: { step?: number; delayS?: number } = {}): boolean {
  if (!mixer || muted || mixer.ctx.state !== 'running') return false;
  const at = mixer.ctx.currentTime + delayS;
  if (!free(sting, at)) return false;
  busy = { sting, until: Math.max(busy?.until ?? 0, at + STING_S[sting]) };
  SYNTH[sting](mixer, at, step ?? 0);
  if (import.meta.env.DEV) (window.__stings ??= []).push({ sting, ...(step !== undefined && { step }), at });
  return true;
}

const SYNTH: Readonly<Record<Sting, (mixer: Mixer, at: number, step: number) => void>> = {
  cover: ({ ctx, master }, at) => cover(ctx, master, at),
  banner: ({ ctx, master }, at) => {
    tone(ctx, master, 'triangle', 392, at, 0.32, 0.26, 0.02);
    tone(ctx, master, 'triangle', 587.33, at + 0.16, STING_S.banner - 0.16, 0.26, 0.02);
  },
  flip: ({ ctx, master }, at, step) => tone(ctx, master, 'triangle', flipHz(step), at, STING_S.flip, 0.22, 0.005),
  celebrate: ({ ctx, master }, at) =>
    [783.99, 987.77, 1174.66, 1567.98].forEach((hz, i) => {
      const late = i * 0.07;
      tone(ctx, master, 'triangle', hz, at + late, STING_S.celebrate - late, 0.2, 0.008);
    }),
  horn: ({ ctx, horn }, at) => {
    yank(ctx, horn, at);
    blow(ctx, horn, at + YANK_S);
  },
};

/** Semitones above G. */
const PENTATONIC = [0, 2, 4, 7, 9] as const;

/** Rises three octaves from the horn's G, then goes round the top one, so a big batch never turns shrill. */
function flipHz(step: number): number {
  const n = PENTATONIC.length;
  const note = step < 3 * n ? step : 2 * n + (step % n);
  return 196 * 2 ** (Math.floor(note / n) + PENTATONIC[note % n]! / 12);
}

/** One note: up over `attack` seconds, then dying away by `at + dur`. */
function tone(ctx: AudioContext, out: AudioNode, type: OscillatorType, hz: number, at: number, dur: number, peak: number, attack: number): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = hz;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + dur);
}

/** A soft whoosh swelling over a low G. */
function cover(ctx: AudioContext, out: AudioNode, at: number): void {
  const end = at + STING_S.cover;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const sweep = ctx.createBiquadFilter();
  sweep.type = 'bandpass';
  sweep.Q.value = 0.9;
  sweep.frequency.setValueAtTime(250, at);
  sweep.frequency.exponentialRampToValueAtTime(1100, end);
  const swell = ctx.createGain();
  swell.gain.setValueAtTime(0.001, at);
  swell.gain.exponentialRampToValueAtTime(0.55, at + 0.3);
  swell.gain.exponentialRampToValueAtTime(0.001, end);
  src.connect(sweep).connect(swell).connect(out);
  src.start(at);
  src.stop(end);
  tone(ctx, out, 'triangle', 196, at, STING_S.cover, 0.24, 0.12);
}

let noise: AudioBuffer | null = null;

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function burst(ctx: AudioContext, out: AudioNode, at: number, dur: number, hz: number, q: number, peak: number): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = hz;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peak, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
  src.connect(filter).connect(gain).connect(out);
  src.start(at, Math.random() * 0.5);
  src.stop(at + dur + 0.01);
}

/** A chain yank: metal links rattling faster and higher as a whoosh rises under them, ending in a hard snap at YANK_S. */
function yank(ctx: AudioContext, out: AudioNode, t: number): void {
  for (let i = 0, at = t; at < t + YANK_S - 0.03; i++) {
    burst(ctx, out, at, 0.035, 2600 + i * 180 + Math.random() * 900, 14, 0.22);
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
  whoosh.connect(sweep).connect(swell).connect(out);
  whoosh.start(t);
  whoosh.stop(t + YANK_S + 0.08);

  const snap = t + YANK_S;
  burst(ctx, out, snap, 0.09, 1800, 2, 0.32);
  const thud = ctx.createOscillator();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(140, snap);
  thud.frequency.exponentialRampToValueAtTime(45, snap + 0.18);
  const thudGain = ctx.createGain();
  thudGain.gain.setValueAtTime(0.32, snap);
  thudGain.gain.exponentialRampToValueAtTime(0.001, snap + 0.22);
  thud.connect(thudGain).connect(out);
  thud.start(snap);
  thud.stop(snap + 0.25);
}

const HORN: readonly (readonly [hz: number, cents: number])[] = [
  [196, 0],
  [294, 4],
  [392, -3],
];

/** A short horn: three detuned saws through a low-pass, swelling in and dying away. */
function blow(ctx: AudioContext, out: AudioNode, t: number): void {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.18, t + 0.08);
  gain.gain.setValueAtTime(0.18, t + 0.7);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;
  filter.connect(gain).connect(out);
  for (const [hz, cents] of HORN) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = cents;
    osc.frequency.setValueAtTime(hz * 0.94, t);
    osc.frequency.linearRampToValueAtTime(hz, t + 0.12);
    osc.connect(filter);
    osc.start(t);
    osc.stop(t + 1.35);
  }
}

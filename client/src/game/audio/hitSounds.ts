/**
 * Hit and guard sounds, made in code and played from the hit effects in the game state.
 */

import type { GameState, HitEffect } from '../engine/GameState';

const SAMPLE_RATE = 44100;
const DROP_SECONDS = 0.012;
const VOLUME = 0.5;
/** A hit this old (in frames) is too late to be heard as part of the hit */
const LATEST_FRAMES = 8;
/** Rollback can move a hit by a few frames; that is still the same hit */
const SAME_HIT_FRAMES = 4;

/** One ingredient of a sound. Times are in seconds: when it starts, how it swells, how fast it dies away. */
interface Layer {
  type: 'noise' | 'tone';
  /** Pitch in Hz; noise is kept around it */
  pitch: number;
  decay: number;
  gain: number;
  start?: number;
  swell?: number;
  /** A tone that starts this much higher and drops at once, like flesh giving way */
  drop?: number;
}

const noise = (pitch: number, decay: number, gain: number, start = 0, swell = 0): Layer =>
  ({ type: 'noise', pitch, decay, gain, start, swell });
const tone = (pitch: number, decay: number, gain: number, start = 0): Layer =>
  ({ type: 'tone', pitch, decay, gain, start });
const thud = (pitch: number, decay: number, gain: number): Layer =>
  ({ type: 'tone', pitch, decay, gain, drop: 1.6 });

const SOUNDS: Record<HitEffect['kind'], { seconds: number; volume: number; layers: Layer[] }> = {
  // Skin smacks, the flesh under it is pushed in, then ripples back
  heavy: {
    seconds: 0.34,
    volume: 0.95,
    layers: [
      noise(2500, 0.006, 1.8),
      noise(1150, 0.022, 3.6),
      noise(540, 0.042, 4.6, 0.002),
      noise(430, 0.032, 2.8, 0.055, 0.014),
      noise(380, 0.028, 1.6, 0.11, 0.014),
      thud(115, 0.055, 0.6),
    ],
  },
  // The heavy hit again, a little shorter and softer, with a sharper smack to stand apart from a guard
  light: {
    seconds: 0.28,
    volume: 0.88,
    layers: [
      noise(2500, 0.007, 2.2),
      noise(1250, 0.021, 4.4),
      noise(580, 0.034, 4.2, 0.002),
      noise(450, 0.028, 2.6, 0.048, 0.012),
      noise(400, 0.024, 1.3, 0.095, 0.012),
      thud(120, 0.045, 0.55),
    ],
  },
  // Caught on the arms: dull and short, with nothing bright in it
  guard: {
    seconds: 0.13,
    volume: 0.7,
    layers: [
      noise(340, 0.02, 3.5, 0, 0.004),
      noise(220, 0.024, 3.5, 0, 0.004),
      tone(185, 0.022, 0.35),
    ],
  },
};

export function makeSamples(kind: HitEffect['kind']): Float32Array<ArrayBuffer> {
  const { seconds, volume, layers } = SOUNDS[kind];
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  let seed = 7;

  for (const { type, pitch, decay, gain, start = 0, swell = 0, drop = 0 } of layers) {
    // Band-pass filter: keeps only the noise around one pitch
    const angle = (2 * Math.PI * pitch) / SAMPLE_RATE;
    const alpha = Math.sin(angle) / 1.8;
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    const first = Math.round(start * SAMPLE_RATE);
    for (let i = first; i < samples.length; i++) {
      const t = (i - first) / SAMPLE_RATE;
      // Integral of a pitch that falls from (1 + drop) times the note down to it
      const fall = drop * DROP_SECONDS * (1 - Math.exp(-t / DROP_SECONDS));
      let value = Math.sin(2 * Math.PI * pitch * (t + fall));
      if (type === 'noise') {
        seed = (seed * 16807) % 2147483647;
        const x = (seed / 2147483647) * 2 - 1;
        value = (alpha * (x - x2) + 2 * Math.cos(angle) * y1 - (1 - alpha) * y2) / (1 + alpha);
        [x2, x1, y2, y1] = [x1, x, y1, value];
      }
      samples[i] += value * gain * (t < swell ? t / swell : Math.exp(-(t - swell) / decay));
    }
  }

  const peak = samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  return samples.map((value, i) => (value / peak) * volume * Math.min(1, (samples.length - i) / 200));
}

let context: AudioContext | null = null;
const buffers = new Map<HitEffect['kind'], AudioBuffer>();

/** Browsers allow sound only after the player has pressed something */
function unlock(): void {
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
}
if (typeof window !== 'undefined' && 'AudioContext' in window) {
  window.addEventListener('pointerup', unlock);
  window.addEventListener('keydown', unlock);
}

function play(kind: HitEffect['kind']): void {
  if (context?.state !== 'running') return;
  let buffer = buffers.get(kind);
  if (!buffer) {
    const samples = makeSamples(kind);
    buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);
    buffers.set(kind, buffer);
  }
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  gain.gain.value = VOLUME;
  source.connect(gain).connect(context.destination);
  source.start();
}

/** Call once per drawn frame. Each hit is heard once, even when rollback plays its frame again. */
export class HitSounds {
  private lastHit = new Map<boolean, number>();
  private playSound: (kind: HitEffect['kind']) => void;

  constructor(playSound: (kind: HitEffect['kind']) => void = play) {
    this.playSound = playSound;
  }

  update(state: GameState): void {
    for (const { kind, toRight, startFrame } of state.hitEffects) {
      const last = this.lastHit.get(toRight) ?? -Infinity;
      // A restarted match counts frames from zero again
      const restarted = state.frameNumber < last - LATEST_FRAMES;
      if (!restarted && startFrame - last < SAME_HIT_FRAMES) continue;
      this.lastHit.set(toRight, startFrame);
      if (state.frameNumber - startFrame <= LATEST_FRAMES) this.playSound(kind);
    }
  }
}

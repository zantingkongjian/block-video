import { writeFileSync } from "node:fs";

const SR = 48000;

/** Quiet deterministic bed: a few sine tones, a slow fade, and a soft swell at each cut. */
export function writeBed(file: string, duration: number, cuts: number[]): void {
  const n = Math.max(1, Math.ceil(duration * SR));
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const freqs = [55, 82.41, 110, 164.81];
  const gains = [0.045, 0.03, 0.02, 0.012];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (let k = 0; k < freqs.length; k++) {
      const wobble = 0.65 + 0.35 * Math.sin(2 * Math.PI * (0.05 + k * 0.01) * t + k);
      s += Math.sin(2 * Math.PI * freqs[k] * t) * gains[k] * wobble;
    }
    const envIn = Math.min(1, t / 1.6);
    const envOut = Math.min(1, (duration - t) / 1.4);
    const env = Math.max(0, Math.min(envIn, envOut));
    left[i] = s * env;
    right[i] = s * env * 0.92;
  }
  for (const cut of cuts) {
    const s0 = Math.floor(Math.max(0, cut - 0.35) * SR);
    const s1 = Math.floor(Math.min(duration, cut + 0.08) * SR);
    for (let i = s0; i < s1; i++) {
      const u = (i - s0) / Math.max(1, s1 - s0);
      const env = Math.sin(Math.PI * u) ** 2;
      const air = hash(i) * 0.04 * env;
      left[i] += air;
      right[i] += air * 0.8;
    }
  }
  writeStereoWav(file, left, right);
}

export function writeSilence(file: string, duration: number): void {
  const n = Math.max(1, Math.ceil(duration * SR));
  writeStereoWav(file, new Float32Array(n), new Float32Array(n));
}

function hash(i: number): number {
  let x = i | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (((x ^ (x >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}

function writeStereoWav(file: string, left: Float32Array, right: Float32Array): void {
  const n = left.length;
  const data = Buffer.alloc(44 + n * 4);
  data.write("RIFF", 0);
  data.writeUInt32LE(36 + n * 4, 4);
  data.write("WAVE", 8);
  data.write("fmt ", 12);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(2, 22);
  data.writeUInt32LE(SR, 24);
  data.writeUInt32LE(SR * 4, 28);
  data.writeUInt16LE(4, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    data.writeInt16LE((l * 32767) | 0, 44 + i * 4);
    data.writeInt16LE((r * 32767) | 0, 46 + i * 4);
  }
  writeFileSync(file, data);
}

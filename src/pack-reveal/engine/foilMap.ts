import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';
import { SEAL } from './geometry';

const W = 320;
const H = 568;

function makeNoise(seed: number) {
  const g = new Float32Array(65536);
  let s = seed;
  for (let i = 0; i < g.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    g[i] = s / 4294967296;
  }
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    // Quintic fade: smooth slopes, so reflections do not kink
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const at = (a: number, b: number) => g[((b & 255) << 8) | (a & 255)];
    const top = at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx;
    const bot = at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx;
    return top * (1 - sy) + bot * sy;
  };
}

let baked: Uint8Array | null = null;

/** Procedural wrinkles baked once per page: soft dents, sharp creases, pleats at the seals. */
function bake(): Uint8Array {
  const n = makeNoise(7);
  const h = new Float32Array(W * H);
  const ridge = (v: number) => {
    const r = 1 - Math.abs(2 * v - 1);
    return r * r * r;
  };
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const seal = Math.max(0, Math.min(v - SEAL, 1 - SEAL - v));
    const pleat = Math.exp(-seal * 11);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const px = u * 5.6;
      const py = v * 10;
      const wx = n(px * 0.7 + 11, py * 0.7) * 2.4;
      const wy = n(px * 0.7, py * 0.7 + 31) * 2.4;
      const dents = n(px * 0.6 + wx * 0.25, py * 0.28 + wy * 0.2);
      const creases = ridge(n(px * 1.25 + py * 0.22 + wx * 0.35, py * 0.2 + wy * 0.3)) * n(px * 0.5 + 50, py * 0.5 + 9);
      const fine = ridge(n(px * 2.3 + wy, py * 1.3 + wx + 70)) * 0.3;
      // Pleats run away from the seal and fan out slightly
      const fan = (u - 0.5) * (1 - seal * 1.1);
      const pleats = ridge(n(fan * 34 + 90, v * 2.2)) + 0.5 * n(fan * 60 + 20, v * 3);
      const sides = Math.exp(-Math.min(u, 1 - u) * 16);
      const nicks = ridge(n(px * 0.8 + 40, py * 2.8 + 12)) * sides;
      h[y * W + x] =
        dents * 0.015 + creases * 0.0062 + fine * 0.0024 + pleats * pleat * 0.0062 + nicks * 0.005;
    }
  }
  const out = new Uint8Array(W * H * 4);
  const enc = (g: number) => Math.max(0, Math.min(255, 127.5 + g * 127.5));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const l = h[y * W + Math.max(0, x - 1)];
      const r = h[y * W + Math.min(W - 1, x + 1)];
      const d = h[Math.max(0, y - 1) * W + x];
      const t = h[Math.min(H - 1, y + 1) * W + x];
      const i = (y * W + x) * 4;
      out[i] = enc(((r - l) / 2) * W * 1.78); // slope along the width
      out[i + 1] = enc(((t - d) / 2) * H);
      out[i + 2] = Math.max(0, Math.min(255, (h[y * W + x] / 0.035) * 255));
      out[i + 3] = 255;
    }
  }
  return out;
}

export function createFoilMap(): DataTexture {
  baked ??= bake();
  const t = new DataTexture(baked, W, H, RGBAFormat, UnsignedByteType);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

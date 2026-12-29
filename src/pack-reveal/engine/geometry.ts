import { BufferAttribute, BufferGeometry } from 'three';

/** Packet proportions, as fractions of its height, measured from the bottom. */
export const SEAL = 0.052;
export const TEAR_V = 0.915;

const TEETH = 34;
const SEG_X = TEETH * 6;

/** Zigzag along the crimped ends. */
const serration = (u: number) => {
  const t = (u * TEETH) % 1;
  return 0.0085 * (1 - Math.abs(2 * t - 1));
};

/** Irregular hand-torn line: slow drift plus sharp, uneven notches. */
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
const notch = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  return hash(i) * (1 - f) + hash(i + 1) * f - 0.5;
};
export const tearLine = (u: number) =>
  TEAR_V + 0.005 * Math.sin(u * 7 + 0.6) + 0.011 * notch(u * 23) + 0.007 * notch(u * 61 + 9);

/**
 * Two foil sheets (front and back) sharing one topology. The serrated ends and the torn
 * edge are real geometry, so they are antialiased and the seam is invisible until it tears.
 * `position` holds (u, v, side); the vertex shader builds the actual surface.
 */
function sheet(side: 1 | -1, segY: number, low: (u: number) => number, high: (u: number) => number) {
  const cols = SEG_X + 1;
  const rows = segY + 1;
  const pos = new Float32Array(cols * rows * 3);
  const edge = new Float32Array(cols * rows * 2);
  const index = new Uint32Array(SEG_X * segY * 6);
  let i = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      const u = x / SEG_X;
      const v = low(u) + (high(u) - low(u)) * (y / segY);
      pos.set([u, v, side], i * 3);
      edge.set([Math.abs(v - tearLine(u)), tearLine(u)], i * 2);
    }
  }
  i = 0;
  for (let y = 0; y < segY; y++) {
    for (let x = 0; x < SEG_X; x++) {
      const a = y * cols + x;
      const c = a + cols;
      index.set([a, a + 1, c, a + 1, c + 1, c], i);
      i += 6;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aEdge', new BufferAttribute(edge, 2));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

export const bodySheet = (side: 1 | -1) => sheet(side, 96, serration, tearLine);
export const stripSheet = (side: 1 | -1) => sheet(side, 14, tearLine, (u) => 1 - serration(u));

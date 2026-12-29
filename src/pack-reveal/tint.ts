const NEUTRAL = { h: 0, s: 0 };
const cache = new WeakMap<HTMLImageElement, { h: number; s: number }>();

/**
 * Dominant hue of the artwork. Pixels vote by how colourful they are, so a large pale or
 * grey area does not outvote the colour people actually associate with the packet.
 */
function dominant(img: HTMLImageElement): { h: number; s: number } {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return NEUTRAL;
  let data: Uint8ClampedArray;
  try {
    ctx.drawImage(img, 0, 0, size, size);
    data = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return NEUTRAL; // image from another domain without CORS headers
  }
  const BINS = 24;
  const bins = Array.from({ length: BINS }, () => ({ w: 0, x: 0, y: 0, s: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    if (chroma < 0.12 || data[i + 3] < 128) continue;
    const sector =
      max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    const angle = (sector * Math.PI) / 3;
    const w = chroma * chroma;
    // Bins are centred on their hue, so reds either side of 0 degrees count together
    const bin = bins[Math.round((sector / 6) * BINS) % BINS];
    bin.w += w;
    bin.x += Math.cos(angle) * w;
    bin.y += Math.sin(angle) * w;
    bin.s += (chroma / max) * w;
  }
  const top = bins.reduce((a, b) => (b.w > a.w ? b : a));
  if (top.w < 8) return NEUTRAL; // essentially a grey packet
  return { h: ((Math.atan2(top.y, top.x) * 180) / Math.PI + 360) % 360, s: top.s / top.w };
}

/** CSS colours of the glass: always pale, whatever the packet's colour. */
export function glassColors(img: HTMLImageElement): { tint: string; edge: string } {
  let c = cache.get(img);
  if (!c) cache.set(img, (c = dominant(img)));
  const h = c.h.toFixed(0);
  return {
    tint: `hsl(${h} ${(c.s * 85).toFixed(0)}% 92%)`,
    edge: `hsl(${h} ${(c.s * 60).toFixed(0)}% 78%)`,
  };
}

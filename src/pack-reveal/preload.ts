export interface LoadedImage {
  el: HTMLImageElement;
  /** False when the host sent no CORS headers: usable in the page, but not in WebGL. */
  webglSafe: boolean;
}

export interface LoadedAssets {
  packet: LoadedImage;
  reveal: LoadedImage;
}

/** Each URL is downloaded and decoded once per page, then reused by every cycle. */
const cache = new Map<string, Promise<LoadedImage>>();

function load(url: string, cors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => img.decode().then(() => resolve(img), () => resolve(img));
    img.onerror = () => reject(new Error(`Could not load image: ${url}`));
    img.src = url;
  });
}

export function preloadImage(url: string): Promise<LoadedImage> {
  let entry = cache.get(url);
  if (!entry) {
    entry = load(url, true).then(
      (el) => ({ el, webglSafe: true }),
      () => load(url, false).then((el) => ({ el, webglSafe: false })),
    );
    entry.catch(() => cache.delete(url)); // allow a later retry
    cache.set(url, entry);
  }
  return entry;
}

export async function preloadAssets(packetUrl: string, revealUrl: string): Promise<LoadedAssets> {
  const [packet, reveal] = await Promise.all([preloadImage(packetUrl), preloadImage(revealUrl)]);
  return { packet, reveal };
}

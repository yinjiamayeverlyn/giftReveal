import type { LoadedAssets } from '../preload';
import type { Clock, Layout, Params, Stage } from './params';

const STRIP = 9; // % of the packet height torn off
const DEG = 180 / Math.PI;

/** CSS 3D version of the same animation, for devices without usable WebGL. */
export class FallbackStage implements Stage {
  private readonly root = document.createElement('div');
  private readonly body: HTMLImageElement;
  private readonly strip: HTMLImageElement;
  private readonly card: HTMLImageElement;
  private readonly glow = document.createElement('div');
  private layout!: Layout;

  constructor(host: HTMLElement, assets: LoadedAssets, glowColor: string) {
    this.root.className = 'pack-reveal__fallback';
    this.root.setAttribute('aria-hidden', 'true');
    const image = (src: HTMLImageElement) => {
      const el = src.cloneNode() as HTMLImageElement; // same URL, served from cache
      el.alt = '';
      el.draggable = false;
      return el;
    };
    this.card = image(assets.reveal.el);
    this.body = image(assets.packet.el);
    this.strip = image(assets.packet.el);
    this.glow.className = 'pack-reveal__fallback-glow';
    this.glow.style.background = `radial-gradient(closest-side, ${glowColor}, transparent)`;
    this.root.append(this.glow, this.card, this.body, this.strip);
    host.appendChild(this.root);
  }

  resize(layout: Layout): void {
    this.layout = layout;
    for (const el of [this.body, this.strip]) {
      el.style.width = `${layout.packet.w}px`;
      el.style.height = `${layout.packet.h}px`;
    }
    this.card.style.width = `${layout.reveal.w}px`;
    this.card.style.height = `${layout.reveal.h}px`;
  }

  render(p: Params, { time, float }: Clock): void {
    const { packet, reveal, height } = this.layout;
    const px = height / 10;
    const x = p.packX * px;
    const y = -(p.packY + float.y * p.idle) * px;
    const pose =
      `translate(-50%, -50%) translate3d(${x}px, ${y}px, 0) ` +
      `rotateX(${-(p.packRx + float.rx * p.idle) * DEG}deg) rotateY(${(p.packRy + float.ry * p.idle) * DEG}deg) ` +
      `rotateZ(${-(p.packRz + float.rz * p.idle) * DEG}deg) scale(${p.packScale}, ${p.packScale * p.packStretch})`;
    const torn = Math.max(0, Math.min(1, p.tear));
    this.body.style.transform = pose;
    this.body.style.opacity = `${p.packOpacity}`;
    this.body.style.clipPath = `inset(${STRIP}% 0 0 0)`;
    this.strip.style.transformOrigin = `100% ${STRIP}%`;
    this.strip.style.transform =
      `${pose} translate(${p.stripX * packet.h}px, ${-p.stripY * packet.h}px) ` +
      `rotateZ(${torn * 14 - p.stripRz * DEG}deg)`;
    this.strip.style.opacity = `${p.packOpacity * p.stripOpacity}`;
    this.strip.style.clipPath = `inset(0 0 ${100 - STRIP}% 0)`;

    const small = Math.min((packet.w * 0.86) / reveal.w, (packet.h * 0.85) / reveal.h);
    const scale = (small + (1 - small) * p.cardFree) * p.cardScale;
    const h = reveal.h * small;
    const top = y - packet.h * (0.5 - STRIP / 100);
    const from = top + h * (0.5 - p.cardOut) + 4;
    const cy = from * (1 - p.cardFree) - (p.cardY + 0.05 * p.cardFloat * Math.sin(time * 1.1)) * px;
    this.card.style.transform =
      `translate(-50%, -50%) translate3d(${x * (1 - p.cardFree)}px, ${cy}px, 0) ` +
      `rotateY(${p.cardRy * DEG}deg) scale(${scale})`;
    this.card.style.opacity = `${p.cardVisible * p.cardOpacity}`;
    this.glow.style.opacity = `${Math.min(1, p.rays * 0.8 + p.burstOpacity * 0.4)}`;
  }

  dispose(): void {
    this.root.remove();
  }
}

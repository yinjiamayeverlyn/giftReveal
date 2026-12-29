import { gsap } from 'gsap';
import type { Params } from './params';

/**
 * All choreography lives here. Each builder returns a new timeline; the engine runs one
 * at a time and kills it before starting the next. Durations are in seconds at speed 1.
 */
type Cue = () => void;
type Timeline = gsap.core.Timeline;

const create = (): Timeline => gsap.timeline({ paused: true });

export function enterTimeline(p: Params): Timeline {
  return create()
    .fromTo(p, { packOpacity: 0 }, { packOpacity: 1, duration: 0.35, ease: 'power1.out' }, 0)
    .fromTo(p, { packScale: 0.4 }, { packScale: 1, duration: 0.95, ease: 'back.out(1.7)' }, 0)
    .fromTo(p, { packY: -1.8 }, { packY: 0, duration: 0.9, ease: 'back.out(1.3)' }, 0)
    .fromTo(p, { packRy: -1.15, packRx: 0.3 }, { packRy: 0, packRx: 0, duration: 1.15, ease: 'power3.out' }, 0)
    .fromTo(p, { packRz: 0.2 }, { packRz: 0, duration: 1.3, ease: 'elastic.out(1, 0.55)' }, 0)
    .fromTo(p, { idle: 0 }, { idle: 1, duration: 0.8, ease: 'sine.inOut' }, 0.55);
}

/** `halo`: strength of the rays left behind the settled image (0 = clean backdrop). */
export function openTimeline(p: Params, cue: { tearing: Cue; revealing: Cue }, halo: number): Timeline {
  const tl = create();

  // Stage A: settle upright, then brace
  tl.to(p, { idle: 0, duration: 0.35, ease: 'sine.inOut' }, 0)
    .to(p, { packScale: 1.05, duration: 0.35, ease: 'power2.out' }, 0)
    .to(p, { packStretch: 0.965, packY: -0.14, packScale: 1.02, duration: 0.17, ease: 'power2.in' }, 0.32)
    .to(p, { packRz: 0.028, duration: 0.06, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0.34)
    .to(p, { tension: 0.6, duration: 0.2 }, 0.32);

  // Stage B: the tear nicks the edge, catches, then runs
  const b = 0.6;
  tl.call(cue.tearing, undefined, b)
    .to(p, { packStretch: 1, packY: -0.25, packRx: 0.2, duration: 0.4, ease: 'power2.out' }, b)
    .to(p, { tear: 0.14, duration: 0.2, ease: 'power3.out' }, b)
    .to(p, { tear: 0.62, duration: 0.5, ease: 'sine.inOut' }, b + 0.24)
    .to(p, { tear: 1.32, duration: 0.5, ease: 'power1.in' }, b + 0.74)
    .to(p, { tension: 1, duration: 0.2 }, b)
    .to(p, { tension: 0, duration: 0.2 }, b + 1.02)
    .to(p, { curl: 4.6, duration: 1.2, ease: 'sine.inOut' }, b)
    .to(p, { packRz: 0.045, packRy: 0.1, duration: 0.55, ease: 'sine.inOut' }, b)
    .to(p, { packRz: -0.05, packRy: -0.06, duration: 0.6, ease: 'sine.inOut' }, b + 0.6)
    .to(p, { open: 0.3, innerGlow: 0.55, duration: 1.1, ease: 'sine.in' }, b + 0.1)
    .to(p, { rays: 0.4, duration: 0.9, ease: 'power1.in' }, b + 0.3);

  // Stage C: the strip whips away and light escapes
  const c = b + 1.24;
  tl.call(cue.revealing, undefined, c)
    .to(p, { stripX: 0.42, duration: 0.8, ease: 'power2.out' }, c - 0.04)
    .to(p, { stripY: 0.2, duration: 0.35, ease: 'power2.out' }, c - 0.04)
    .to(p, { stripY: -0.15, duration: 0.5, ease: 'power2.in' }, c + 0.31)
    .to(p, { stripZ: 0.35, stripRz: -1.9, stripRx: 1.1, duration: 0.85, ease: 'power1.out' }, c - 0.04)
    .to(p, { curl: 6.4, duration: 0.5, ease: 'power2.out' }, c - 0.04)
    .to(p, { stripOpacity: 0, duration: 0.35, ease: 'power1.in' }, c + 0.42)
    .to(p, { open: 1, duration: 0.5, ease: 'back.out(1.6)' }, c)
    .to(p, { innerGlow: 1, rays: 1, duration: 0.35, ease: 'power2.out' }, c)
    .to(p, { packRz: 0, packRy: 0, packRx: 0.26, duration: 0.5, ease: 'power2.out' }, c)
    .fromTo(p, { burst: 0, burstOpacity: 0.85 }, { burst: 0.8, burstOpacity: 0, duration: 1, ease: 'power2.out', immediateRender: false }, c + 0.05)
    .fromTo(p, { particles: 0.001 }, { particles: 1, duration: 2.7, ease: 'none', immediateRender: false }, c + 0.05);

  // The image rises out while the packet sinks to make room
  const d = c + 0.22;
  tl.set(p, { cardVisible: 1 }, c)
    .to(p, { cardOut: 1, duration: 1.05, ease: 'power2.inOut' }, d)
    .to(p, { packY: -3.45, packScale: 0.96, duration: 1.05, ease: 'power2.inOut' }, d)
    .to(p, { inflate: 0.6, duration: 1.0, ease: 'sine.inOut' }, d);

  // It turns upright and springs to the centre; the empty wrapper drops
  const e = d + 0.98;
  tl.to(p, { cardFree: 1, duration: 0.95, ease: 'power2.inOut' }, e)
    .to(p, { cardTurn: 1, duration: 0.95, ease: 'back.inOut(1.2)' }, e)
    .fromTo(p, { cardRy: 0, cardRx: 0 }, { cardRy: -0.75, cardRx: 0.25, duration: 0.45, ease: 'sine.in', immediateRender: false }, e)
    .to(p, { cardRy: 0, cardRx: 0, duration: 1.0, ease: 'back.out(1.5)' }, e + 0.45)
    .to(p, { cardScale: 1.07, duration: 0.8, ease: 'power2.in' }, e)
    .to(p, { cardScale: 1, duration: 0.9, ease: 'elastic.out(1, 0.55)' }, e + 0.8)
    .to(p, { shine: 1.5, duration: 0.9, ease: 'sine.inOut' }, e + 0.75)
    .to(p, { packY: -9.5, duration: 0.75, ease: 'power2.in' }, e + 0.05)
    .to(p, { packRz: 0.4, packRx: -0.5, duration: 0.75, ease: 'power1.in' }, e + 0.05)
    .to(p, { packOpacity: 0, duration: 0.35, ease: 'power1.in' }, e + 0.42)
    .to(p, { raysCone: 0, raysFree: 1, duration: 0.9, ease: 'sine.inOut' }, e)
    .to(p, { rays: halo, duration: 1.5, ease: 'sine.inOut' }, e + 0.1)
    .to(p, { cardFloat: 1, duration: 0.8, ease: 'sine.inOut' }, e + 1.0);
  return tl;
}

export function resetTimeline(p: Params): Timeline {
  return create()
    .to(p, { cardScale: 1.03, duration: 0.1, ease: 'power1.out' }, 0)
    .to(p, { cardScale: 0.72, cardY: 1.6, cardRx: -0.5, duration: 0.42, ease: 'power2.in' }, 0.1)
    .to(p, { cardOpacity: 0, duration: 0.28, ease: 'power1.in' }, 0.24)
    .to(p, { rays: 0, cardFloat: 0, duration: 0.4, ease: 'sine.in' }, 0.08);
}

/** prefers-reduced-motion: the same states, shown with plain cross-fades. */
export const reduced = {
  enter: (p: Params): Timeline =>
    create().fromTo(p, { packOpacity: 0 }, { packOpacity: 1, duration: 0.4, ease: 'none' }),
  open: (p: Params, cue: { tearing: Cue; revealing: Cue }, _halo: number): Timeline =>
    create()
      .call(cue.tearing, undefined, 0.05)
      .to(p, { packOpacity: 0, duration: 0.35, ease: 'none' }, 0.05)
      .call(cue.revealing, undefined, 0.4)
      .set(p, { cardVisible: 1, cardOut: 1, cardFree: 1, cardTurn: 1, cardOpacity: 0 }, 0.4)
      .fromTo(p, { cardOpacity: 0 }, { cardOpacity: 1, duration: 0.4, ease: 'none', immediateRender: false }, 0.41),
  reset: (p: Params): Timeline => create().to(p, { cardOpacity: 0, duration: 0.3, ease: 'none' }),
};

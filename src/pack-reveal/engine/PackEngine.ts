import { gsap } from 'gsap';
import { isLightBackdrop } from '../defaults';
import type { LoadedAssets } from '../preload';
import { StateMachine } from '../stateMachine';
import type { PackRevealConfig, PackState } from '../types';
import { FallbackStage } from './FallbackStage';
import type { Clock, Layout, Stage } from './params';
import { INITIAL } from './params';
import { enterTimeline, openTimeline, reduced, resetTimeline } from './timelines';

export type StageFactory = (host: HTMLElement, onContextLost: () => void) => Stage;

interface EngineOptions {
  /** Popup root: receives sizes as CSS variables and is faded out on close. */
  root: HTMLElement;
  /** Element the stage draws into. */
  host: HTMLElement;
  assets: LoadedAssets;
  config: PackRevealConfig;
  reducedMotion: boolean;
  /** null = go straight to the CSS stage. */
  createWebGLStage: StageFactory | null;
  onState: (state: PackState) => void;
}

/** Owns the state machine, the single active timeline and the render loop. */
export class PackEngine {
  private readonly p = { ...INITIAL };
  private readonly machine: StateMachine;
  private readonly clock: Clock = { time: 0, float: { y: 0, rx: 0, ry: 0, rz: 0 } };
  private readonly motion: typeof reduced;
  private stage: Stage;
  private timeline: gsap.core.Timeline | null = null;
  private idleFor = 0;
  private disposed = false;

  constructor(private readonly o: EngineOptions) {
    this.machine = new StateMachine(o.onState);
    this.motion = o.reducedMotion
      ? reduced
      : { enter: enterTimeline, open: openTimeline, reset: resetTimeline };
    this.stage = this.createStage();
    this.resize();
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibility);
    gsap.ticker.add(this.tick);
  }

  get state(): PackState {
    return this.machine.state;
  }

  start(): void {
    this.enter();
  }

  /** Click, tap or key press on the packet / image. Ignored during transitions. */
  activate(): void {
    if (this.state === 'idle') this.open();
    else if (this.state === 'revealed') {
      if (this.o.config.unlimitedReplay) this.replay();
      else this.close();
    }
  }

  /** Safe from any state. Ends in "hidden". */
  close(): void {
    if (!this.machine.go('closing')) return;
    const tl = gsap.timeline({ paused: true });
    tl.to(this.o.root, { autoAlpha: 0, duration: this.o.reducedMotion ? 0.15 : 0.35, ease: 'power1.inOut' });
    this.p.particles = 0;
    this.p.burstOpacity = 0;
    this.run(tl, () => this.machine.go('hidden'));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.timeline?.kill();
    this.timeline = null;
    gsap.ticker.remove(this.tick);
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.stage.dispose();
  }

  // --- Lifecycle ---------------------------------------------------------

  private enter(): void {
    if (!this.machine.go('entering')) return;
    Object.assign(this.p, INITIAL);
    this.run(this.motion.enter(this.p), () => {
      this.idleFor = 0;
      this.machine.go('idle');
    });
  }

  private open(): void {
    if (!this.machine.go('anticipating')) return;
    const cue = {
      tearing: () => this.machine.go('tearing'),
      revealing: () => this.machine.go('revealing'),
    };
    const tl = this.motion.open(this.p, cue, isLightBackdrop(this.o.config) ? 0 : 0.5);
    this.run(tl, () => this.machine.go('revealed'));
  }

  private replay(): void {
    if (!this.machine.go('resetting')) return;
    this.run(this.motion.reset(this.p), () => this.enter());
  }

  /** The only place timelines start, so two can never overlap. */
  private run(tl: gsap.core.Timeline, done: () => void): void {
    this.timeline?.kill();
    this.timeline = tl;
    tl.eventCallback('onComplete', done);
    tl.timeScale(Math.max(0.05, this.o.config.animationSpeed)).play(0);
    if (document.hidden) tl.pause();
  }

  // --- Frame loop --------------------------------------------------------

  private readonly tick = (_time: number, deltaMs: number): void => {
    if (document.hidden) return;
    const dt = Math.min(deltaMs, 100) / 1000;
    if (!this.o.reducedMotion) {
      this.clock.time += dt;
      this.updateFloat(dt);
    }
    this.stage.render(this.p, this.clock);
  };

  /** Layered sines with unrelated periods: endless, seamless and never visibly repeating. */
  private updateFloat(dt: number): void {
    const t = this.clock.time;
    const k = this.o.config.idleIntensity;
    const f = this.clock.float;
    f.y = k * (0.15 * Math.sin(t * 1.35) + 0.04 * Math.sin(t * 2.3 + 1));
    f.rx = k * (0.06 * Math.sin(t * 0.95 + 0.5));
    f.ry = k * (0.24 * Math.sin(t * 0.72) + 0.05 * Math.sin(t * 1.7));
    f.rz = k * (0.03 * Math.sin(t * 0.83 + 1.2));

    // A small beckoning wiggle after a while without interaction
    if (this.state !== 'idle') return;
    this.idleFor += dt;
    const phase = (this.idleFor - 5) % 6;
    if (this.idleFor > 5 && phase < 0.9) {
      const env = Math.sin((Math.PI * phase) / 0.9) * k;
      f.rz += 0.05 * Math.sin(phase * 24) * env;
      f.y += 0.16 * env;
    }
  }

  private readonly onVisibility = (): void => {
    if (document.hidden) this.timeline?.pause();
    else this.timeline?.resume();
  };

  // --- Stage -------------------------------------------------------------

  private createStage(): Stage {
    const { host, assets, config, createWebGLStage } = this.o;
    if (createWebGLStage) {
      try {
        return createWebGLStage(host, () => this.useFallback());
      } catch (error) {
        console.warn('[PackReveal] WebGL unavailable, using the CSS version.', error);
      }
    }
    return new FallbackStage(host, assets, config.glowColor);
  }

  /** The graphics context was lost mid-flight: carry on from the same values in CSS. */
  private useFallback(): void {
    if (this.disposed) return;
    this.stage.dispose();
    this.stage = new FallbackStage(this.o.host, this.o.assets, this.o.config.glowColor);
    this.resize();
  }

  private readonly resize = (): void => {
    const { root, assets, config } = this.o;
    const width = root.clientWidth || window.innerWidth;
    const height = root.clientHeight || window.innerHeight;
    const packetAspect = assets.packet.el.naturalWidth / assets.packet.el.naturalHeight;
    const revealAspect = assets.reveal.el.naturalWidth / assets.reveal.el.naturalHeight;

    const ph = Math.min(height * config.packetSize, (width * 0.8) / packetAspect);
    const maxW = Math.min(width * config.revealSize, config.revealMaxWidth);
    const rh = Math.min(maxW / revealAspect, (height - 130) * config.revealSize);
    const layout: Layout = {
      width,
      height,
      packet: { w: ph * packetAspect, h: ph },
      reveal: { w: rh * revealAspect, h: rh },
      packetAspect,
      revealAspect,
    };
    this.stage.resize(layout);
    const css = {
      '--pr-packet-w': layout.packet.w,
      '--pr-packet-h': layout.packet.h,
      '--pr-reveal-w': layout.reveal.w,
      '--pr-reveal-h': layout.reveal.h,
    };
    for (const [k, v] of Object.entries(css)) root.style.setProperty(k, `${v.toFixed(1)}px`);
  };
}

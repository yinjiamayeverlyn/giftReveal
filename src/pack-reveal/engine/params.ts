/**
 * Every animated value lives in this flat object. GSAP tweens it, stages draw it.
 * Resetting for a replay is therefore a single assignment.
 * Distances are in world units (the screen is always 10 units tall); angles in radians.
 */
export const INITIAL = {
  // Whole packet
  packX: 0,
  packY: 0,
  packZ: 0,
  packRx: 0,
  packRy: 0,
  packRz: 0,
  packScale: 1,
  packStretch: 1,
  packOpacity: 0,
  idle: 0, // blend weight of the idle float

  // Foil
  tear: -0.1, // tear front across the width, 0 = left edge, 1 = right edge
  tension: 0, // buckling around the tear front
  curl: 3, // curvature of the detached strip
  open: 0, // how far the mouth is spread
  inflate: 1,

  // Detached strip
  stripX: 0,
  stripY: 0,
  stripZ: 0,
  stripRx: 0,
  stripRz: 0,
  stripOpacity: 1,

  // Promotional image
  cardVisible: 0,
  cardOut: 0, // 0 = inside the packet, 1 = clear of the mouth
  cardFree: 0, // 0 = attached to the packet, 1 = centred on the screen
  cardTurn: 0, // 0 = orientation inside the packet, 1 = upright
  cardRx: 0,
  cardRy: 0,
  cardY: 0,
  cardScale: 1,
  cardOpacity: 1,
  cardFloat: 0,
  shine: -0.5,

  // Light
  innerGlow: 0,
  rays: 0,
  raysCone: 1, // 1 = shaft out of the mouth, 0 = full halo
  raysFree: 0, // 0 = at the mouth, 1 = behind the centred image
  burst: 0,
  burstOpacity: 0,
  particles: 0, // 0-1 life of the particle burst
};

export type Params = typeof INITIAL;

export interface Layout {
  width: number;
  height: number;
  /** On-screen pixel sizes. */
  packet: { w: number; h: number };
  reveal: { w: number; h: number };
  packetAspect: number;
  revealAspect: number;
}

export interface Clock {
  /** Seconds of visible time; stands still while the tab is hidden. */
  time: number;
  /** Idle offsets, already scaled by intensity. */
  float: { y: number; rx: number; ry: number; rz: number };
}

/** Draws the current parameters. Knows nothing about timing or states. */
export interface Stage {
  resize(layout: Layout): void;
  render(p: Params, clock: Clock): void;
  dispose(): void;
}

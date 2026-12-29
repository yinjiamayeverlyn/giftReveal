import type { PackRevealConfig, PackRevealUserConfig } from './types';

export const DEFAULTS: Omit<PackRevealConfig, 'campaignName' | 'packetImage' | 'revealImage'> = {
  revealImageAlt: 'Promotional image',
  startDate: null,
  endDate: null,
  autoPopup: true,
  popupDelay: 500,
  popupFrequency: 'every-visit',
  unlimitedReplay: true,
  packetSize: 0.7,
  revealSize: 0.92,
  revealMaxWidth: 1100,
  animationSpeed: 1,
  idleIntensity: 1,
  glowColor: '#ffcf6b',
  particleColor: '#f5a81c',
  overlayColor: 'auto',
  overlayOpacity: 0.82,
  backgroundBlur: 0,
  instructionText: 'Tap to Open',
  quality: 'auto',
};

/** Light backdrops need dark text, softer shadows and painted (not added) light. */
export function isLightBackdrop(c: PackRevealConfig): boolean {
  if (c.overlayColor === 'auto') return c.overlayOpacity >= 0.5; // the auto tint is always pale
  const hex = c.overlayColor.replace('#', '');
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return c.overlayOpacity >= 0.5 && 0.3 * r + 0.59 * g + 0.11 * b > 150;
}

export function resolveConfig(user: PackRevealUserConfig): PackRevealConfig {
  const given = Object.fromEntries(Object.entries(user).filter(([, v]) => v !== undefined));
  return { ...DEFAULTS, ...given } as PackRevealConfig;
}

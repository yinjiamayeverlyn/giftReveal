export type PackState =
  | 'hidden'
  | 'entering'
  | 'idle'
  | 'anticipating'
  | 'tearing'
  | 'revealing'
  | 'revealed'
  | 'resetting'
  | 'closing';

/** Applies to the first automatic popup only, never to replays. */
export type PopupFrequency = 'every-visit' | 'once-per-session' | 'once-per-day' | 'once-per-campaign';

export interface PackRevealConfig {
  /** Also used as the storage key for the display frequency. */
  campaignName: string;
  /** Exterior artwork of the sealed packet (PNG, WebP or JPG). */
  packetImage: string;
  /** Promotional image revealed from inside (PNG, WebP or JPG). */
  revealImage: string;
  /** Screen-reader description of the promotional image. */
  revealImageAlt: string;

  /** "YYYY-MM-DD" (visitor's local time) or a full ISO date-time. null = no limit. */
  startDate: string | null;
  /** "YYYY-MM-DD" includes that whole day. null = no limit. */
  endDate: string | null;

  autoPopup: boolean;
  /** Milliseconds to wait once the images are ready. */
  popupDelay: number;
  popupFrequency: PopupFrequency;
  /** false: clicking the revealed image closes the popup instead. */
  unlimitedReplay: boolean;

  /** Packet height as a fraction of the screen height (0-1). */
  packetSize: number;
  /** Revealed image size as a fraction of the screen (0-1). */
  revealSize: number;
  /** Upper limit on the revealed image width, in pixels. */
  revealMaxWidth: number;

  /** 1 = normal, 2 = twice as fast. */
  animationSpeed: number;
  /** 0 = still, 1 = normal. */
  idleIntensity: number;

  /** Hex colours, e.g. "#ffd27a". */
  glowColor: string;
  particleColor: string;

  /** "auto" = pale tint of the packet's dominant colour, or a hex colour. */
  overlayColor: string;
  /** 0-1. At 1 the page is fully covered (it keeps running underneath). */
  overlayOpacity: number;
  /** Pixels. Only visible when overlayOpacity is below 1. */
  backgroundBlur: number;

  /** Shown under the sealed packet. null or '' hides it. */
  instructionText: string | null;

  /** "auto" lowers resolution and particle counts on weaker devices. */
  quality: 'auto' | 'high' | 'low';
}

export type PackRevealUserConfig = Partial<PackRevealConfig> &
  Pick<PackRevealConfig, 'campaignName' | 'packetImage' | 'revealImage'>;

export interface PackRevealHandle {
  /** Open the popup now, ignoring dates and frequency. */
  open: () => void;
  /** Dismiss the popup, as the close button does. */
  close: () => void;
}

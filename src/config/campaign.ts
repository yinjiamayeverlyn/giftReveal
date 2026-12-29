import type { PackRevealUserConfig } from '../pack-reveal';

/**
 * The one file to edit for a new campaign.
 * Put images in public/campaign/ and point the two paths at them.
 * Anything left out uses the defaults in src/pack-reveal/defaults.ts.
 */
export const campaign: PackRevealUserConfig = {
  campaignName: 'WednesSend',
  packetImage: './campaign/packet.webp',
  revealImage: './campaign/reveal.webp',
  revealImageAlt:
    'J&T Express WednesSend shipping voucher: 50% off domestic shipment, valid on Wednesday only. T&C apply',

  startDate: null, // e.g. '2027-01-06'
  endDate: null, // e.g. '2027-03-31' (that day included)

  autoPopup: true,
  popupDelay: 500,
  popupFrequency: 'every-visit', // 'once-per-session' | 'once-per-day' | 'once-per-campaign'
  unlimitedReplay: true,

  packetSize: 0.7,
  revealSize: 0.92,
  revealMaxWidth: 1100,

  animationSpeed: 1,
  idleIntensity: 1,
  glowColor: '#ffcf6b',
  particleColor: '#f5a81c',

  overlayColor: 'auto', // pale glass tint matched to the packet, or a hex colour
  overlayOpacity: 0.82, // lower shows more of the page, 1 hides it
  backgroundBlur: 0,
  instructionText: 'Tap to Open',
};

/** Neutral sample artwork, shown by the demo with ?sample */
export const sampleCampaign: PackRevealUserConfig = {
  campaignName: 'Sample',
  packetImage: './placeholder/packet.png',
  revealImage: './placeholder/reveal.png',
  revealImageAlt: 'Sample promotional image',
  glowColor: '#7cc8ff',
  particleColor: '#2b9be6',
};

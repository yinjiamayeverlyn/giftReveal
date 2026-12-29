import type { PackRevealConfig } from './types';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parse(value: string, endOfDay: boolean): number {
  const t = new Date(
    DATE_ONLY.test(value) ? `${value}T${endOfDay ? '23:59:59.999' : '00:00:00'}` : value,
  ).getTime();
  if (Number.isNaN(t)) console.warn(`[PackReveal] Ignoring invalid campaign date "${value}"`);
  return t;
}

export function isCampaignActive(c: PackRevealConfig, now = Date.now()): boolean {
  // Comparisons with NaN are false, so an invalid date never blocks the campaign.
  if (c.startDate && now < parse(c.startDate, false)) return false;
  if (c.endDate && now > parse(c.endDate, true)) return false;
  return true;
}

const key = (c: PackRevealConfig) => `packreveal:${c.campaignName}`;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** Storage can throw (private mode, blocked cookies): treat that as "not seen yet". */
export function frequencyAllows(c: PackRevealConfig): boolean {
  try {
    switch (c.popupFrequency) {
      case 'once-per-session':
        return !sessionStorage.getItem(key(c));
      case 'once-per-day':
        return localStorage.getItem(key(c)) !== today();
      case 'once-per-campaign':
        return !localStorage.getItem(key(c));
      default:
        return true;
    }
  } catch {
    return true;
  }
}

export function recordShown(c: PackRevealConfig): void {
  if (c.popupFrequency === 'every-visit') return;
  try {
    const store = c.popupFrequency === 'once-per-session' ? sessionStorage : localStorage;
    store.setItem(key(c), today());
  } catch {
    /* storage unavailable */
  }
}

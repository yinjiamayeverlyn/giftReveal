import { databaseUrl } from '../config/analytics';
import type { User } from '../config/analytics';

/** Local calendar day, "YYYY-MM-DD". */
const today = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export interface Count {
  today: number;
  total: number;
}

/** The latest open still being saved, so a count read straight after includes it. */
let saving: Promise<void> = Promise.resolve();

/**
 * Adds 1 to opens/<user>/<day>. The server does the adding, so several devices can count at once.
 * A failure never interrupts the packet animation.
 */
export function countOpen(user: User): void {
  saving = save(user);
}

async function save(user: User): Promise<void> {
  try {
    const url = `${databaseUrl}/opens/${encodeURIComponent(user)}/${today()}.json?print=silent`;
    const response = await fetch(url, {
      method: 'PUT',
      body: JSON.stringify({ '.sv': { increment: 1 } }),
      keepalive: true, // still sent if the page is closed straight away
    });
    if (!response.ok) throw new Error(`Database answered ${response.status}`);
  } catch (error) {
    console.warn('[PackReveal] This open was not counted.', error);
  }
}

/** One person's opens. null = could not be read. */
export async function readCount(user: User): Promise<Count | null> {
  try {
    await saving;
    const response = await fetch(`${databaseUrl}/opens/${encodeURIComponent(user)}.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Database answered ${response.status}`);
    const days = ((await response.json()) ?? {}) as Record<string, number>;
    return { today: days[today()] ?? 0, total: Object.values(days).reduce((sum, n) => sum + n, 0) };
  } catch (error) {
    console.warn('[PackReveal] The count could not be read.', error);
    return null;
  }
}

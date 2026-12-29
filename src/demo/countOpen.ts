import { databaseUrl } from '../config/analytics';
import type { User } from '../config/analytics';

/** Local calendar day, "YYYY-MM-DD". */
const today = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Adds 1 to opens/<user>/<day>. The server does the adding, so several devices can count at once.
 * A failure never interrupts the packet animation.
 */
export async function countOpen(user: User): Promise<void> {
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

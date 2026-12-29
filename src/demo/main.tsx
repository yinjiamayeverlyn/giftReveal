import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { gsap } from 'gsap';
import { defaultUser, users } from '../config/analytics';
import type { User } from '../config/analytics';
import { campaign, sampleCampaign } from '../config/campaign';
import { PackRevealPopup } from '../pack-reveal';
import type { PackRevealHandle, PackState } from '../pack-reveal';
import { frequencyAllows, isCampaignActive } from '../pack-reveal/campaign';
import { resolveConfig } from '../pack-reveal/defaults';
import { countOpen, readCount } from './counts';
import type { Count } from './counts';
import './demo.css';

// Demo-only URL options: ?sample, ?debug, ?override={"animationSpeed":0.5}
const query = new URLSearchParams(location.search);
const config = {
  ...(query.has('sample') ? sampleCampaign : campaign),
  ...JSON.parse(query.get('override') ?? '{}'),
};
// Sample artwork and automated tests must not touch the real totals
const counting = !query.has('sample') && !query.has('debug');
if (query.has('debug')) Object.assign(window, { gsap });

/** Will the popup open by itself on this visit? */
const opensByItself = () => {
  const c = resolveConfig(config);
  return c.autoPopup && isCampaignActive(c) && frequencyAllows(c);
};

function Demo() {
  const popup = useRef<PackRevealHandle>(null);
  const [user, setUser] = useState<User>(defaultUser);
  const [state, setState] = useState<PackState>('hidden');
  // The page stays out of sight until the popup is closed (or if it cannot open)
  const [waiting, setWaiting] = useState(opensByItself);
  const hidden = waiting || (state !== 'hidden' && state !== 'closing');
  const onStateChange = (next: PackState) => {
    setState(next);
    setWaiting(false);
    // Entered once per packet, by the tap that tears it open
    if (next === 'anticipating' && counting) countOpen(user);
  };

  // Read again for each person chosen, and each time the packet closes
  const [count, setCount] = useState<Count | null>(); // undefined = loading
  useEffect(() => {
    if (hidden || !counting) return;
    let current = true;
    setCount(undefined);
    void readCount(user).then((next) => current && setCount(next));
    return () => {
      current = false;
    };
  }, [user, hidden]);

  return (
    <>
      <main className={hidden ? 'is-hidden' : undefined}>
        <h1>Who is using this?</h1>
        <div className="who">
          <select aria-label="Your name" value={user} onChange={(e) => setUser(e.target.value as User)}>
            {users.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <button type="button" onClick={() => popup.current?.open()}>
            Show the packet
          </button>
        </div>
        {counting && (
          <p className="count" role="status">
            {count === undefined && 'Loading count…'}
            {count === null && 'Count unavailable right now'}
            {count && (
              <>
                Packets opened today: <strong>{count.today}</strong>
                <br />
                Total: <strong>{count.total}</strong>
              </>
            )}
          </p>
        )}
      </main>
      <PackRevealPopup ref={popup} config={config} onStateChange={onStateChange} onError={() => setWaiting(false)} />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);

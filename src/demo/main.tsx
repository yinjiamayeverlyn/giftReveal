import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { gsap } from 'gsap';
import { campaign, sampleCampaign } from '../config/campaign';
import { PackRevealPopup } from '../pack-reveal';
import type { PackRevealHandle, PackState } from '../pack-reveal';
import { frequencyAllows, isCampaignActive } from '../pack-reveal/campaign';
import { resolveConfig } from '../pack-reveal/defaults';
import './demo.css';

// Demo-only URL options: ?sample, ?debug, ?override={"animationSpeed":0.5}
const query = new URLSearchParams(location.search);
const config = {
  ...(query.has('sample') ? sampleCampaign : campaign),
  ...JSON.parse(query.get('override') ?? '{}'),
};
if (query.has('debug')) Object.assign(window, { gsap });

/** Will the popup open by itself on this visit? */
const opensByItself = () => {
  const c = resolveConfig(config);
  return c.autoPopup && isCampaignActive(c) && frequencyAllows(c);
};

function Demo() {
  const popup = useRef<PackRevealHandle>(null);
  const [state, setState] = useState<PackState>('hidden');
  // The page stays out of sight until the popup is closed (or if it cannot open)
  const [waiting, setWaiting] = useState(opensByItself);
  const hidden = waiting || (state !== 'hidden' && state !== 'closing');
  const onStateChange = (next: PackState) => {
    setState(next);
    setWaiting(false);
  };
  return (
    <>
      <main className={hidden ? 'is-hidden' : undefined}>
        <h1>PackReveal demo</h1>
        <p>
          This page stands in for your website. The packet opens over it by itself. Click the packet to tear
          it open, click the image to get a new packet, and use the close button or Escape to come back here.
        </p>
        <div className="row">
          <button type="button" onClick={() => popup.current?.open()}>
            Show the packet
          </button>
          <a href={query.has('sample') ? '?' : '?sample'}>
            {query.has('sample') ? 'Use the campaign artwork' : 'Use the sample artwork'}
          </a>
        </div>
        <p className="state">
          State: <code>{state}</code>
        </p>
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

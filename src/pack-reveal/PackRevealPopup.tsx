import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
} from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { frequencyAllows, isCampaignActive, recordShown } from './campaign';
import { isLightBackdrop, resolveConfig } from './defaults';
import { PackEngine } from './engine/PackEngine';
import type { StageFactory } from './engine/PackEngine';
import './PackRevealPopup.css';
import { preloadAssets } from './preload';
import type { LoadedAssets } from './preload';
import { glassColors } from './tint';
import type { PackRevealConfig, PackRevealHandle, PackRevealUserConfig, PackState } from './types';

export interface PackRevealPopupProps {
  config: PackRevealUserConfig;
  /** Observe the lifecycle, e.g. for analytics. */
  onStateChange?: (state: PackState) => void;
  /** An image failed to load; the popup stays hidden. */
  onError?: (error: unknown) => void;
}

interface Ready {
  assets: LoadedAssets;
  createWebGLStage: StageFactory | null;
}

/** Images and the 3D code load together, after the host page, and before anything is shown. */
async function prepare(config: PackRevealConfig): Promise<Ready> {
  const [assets, webgl] = await Promise.all([
    preloadAssets(config.packetImage, config.revealImage),
    import('./engine/WebGLStage').catch(() => null),
  ]);
  const usable = webgl && assets.packet.webglSafe && assets.reveal.webglSafe;
  return {
    assets,
    createWebGLStage: usable
      ? (host, onLost) => new webgl.WebGLStage(host, assets, config, onLost)
      : null,
  };
}

export const PackRevealPopup = forwardRef<PackRevealHandle, PackRevealPopupProps>(
  function PackRevealPopup({ config: userConfig, onStateChange, onError }, ref) {
    // Compare by value, so an inline config object does not restart the popup on every render
    const configKey = JSON.stringify(userConfig);
    const config = useMemo(() => resolveConfig(JSON.parse(configKey)), [configKey]);

    const [ready, setReady] = useState<Ready | null>(null); // non-null = popup is open
    const dismissed = useRef(false);
    const request = useRef(0);
    const closeRef = useRef<() => void>(() => {});
    const callbacks = useRef({ onStateChange, onError });
    useEffect(() => {
      callbacks.current = { onStateChange, onError };
    });

    const show = useCallback(
      async (delay: number) => {
        const id = ++request.current;
        try {
          const next = await prepare(config);
          if (delay > 0) await new Promise((r) => setTimeout(r, delay));
          if (id === request.current) setReady((open) => open ?? next);
          return id === request.current;
        } catch (error) {
          if (id === request.current) {
            console.warn('[PackReveal]', error);
            callbacks.current.onError?.(error);
          }
          return false;
        }
      },
      [config],
    );

    useEffect(() => {
      if (config.autoPopup && !dismissed.current && isCampaignActive(config) && frequencyAllows(config)) {
        void show(config.popupDelay).then((shown) => shown && recordShown(config));
      }
      return () => {
        request.current++; // cancel anything still loading
        setReady(null);
      };
    }, [config, show]);

    useImperativeHandle(
      ref,
      () => ({
        open: () => void show(0),
        close: () => {
          request.current++;
          closeRef.current();
        },
      }),
      [show],
    );

    const onHidden = useCallback(() => {
      dismissed.current = true;
      setReady(null);
    }, []);

    if (!ready) return null;
    return createPortal(
      <Popup
        config={config}
        ready={ready}
        closeRef={closeRef}
        onHidden={onHidden}
        onState={(s) => callbacks.current.onStateChange?.(s)}
      />,
      document.body,
    );
  },
);

interface PopupProps {
  config: PackRevealConfig;
  ready: Ready;
  closeRef: { current: () => void };
  onHidden: () => void;
  onState: (state: PackState) => void;
}

function Popup({ config, ready, closeRef, onHidden, onState }: PopupProps) {
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  const engine = useRef<PackEngine | null>(null);
  const [state, setState] = useState<PackState>('hidden');
  const handlers = useRef({ onHidden, onState });
  useLayoutEffect(() => {
    handlers.current = { onHidden, onState };
  });

  // React renders only on state changes; every frame in between belongs to the engine
  useLayoutEffect(() => {
    const e = new PackEngine({
      root: root.current!,
      host: host.current!,
      assets: ready.assets,
      config,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      createWebGLStage: ready.createWebGLStage,
      onState: (s) => {
        setState(s);
        handlers.current.onState(s);
        if (s === 'hidden') handlers.current.onHidden();
      },
    });
    engine.current = e;
    closeRef.current = () => e.close();
    e.start();
    return () => {
      e.dispose();
      engine.current = null;
      closeRef.current = () => {};
    };
  }, [ready, config, closeRef]);

  // Page scroll lock and focus hand-over, both restored on dismissal
  useEffect(() => {
    const html = document.documentElement;
    const previous = { overflow: html.style.overflow, padding: html.style.paddingRight };
    const scrollbar = window.innerWidth - html.clientWidth;
    const focused = document.activeElement as HTMLElement | null;
    html.style.overflow = 'hidden';
    if (scrollbar > 0) html.style.paddingRight = `${scrollbar}px`;
    target.current?.focus({ preventScroll: true });
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') engine.current?.close();
      else root.current?.setAttribute('data-keyboard', '');
    };
    const popup = root.current!;
    const onPointer = () => popup.removeAttribute('data-keyboard');
    document.addEventListener('keydown', onKey);
    popup.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      popup.removeEventListener('pointerdown', onPointer);
      html.style.overflow = previous.overflow;
      html.style.paddingRight = previous.padding;
      focused?.focus?.({ preventScroll: true });
    };
  }, []);

  const trapFocus = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const items = root.current!.querySelectorAll<HTMLButtonElement>('button');
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const glass = useMemo(() => glassColors(ready.assets.packet.el), [ready]);
  const showsImage = state === 'revealed' || state === 'resetting';
  const interactive = state === 'idle' || state === 'revealed';
  const next = config.unlimitedReplay ? 'Open another packet' : 'Close';
  const label = showsImage
    ? `${config.revealImageAlt}. ${next}`
    : config.instructionText || 'Open the packet';

  return (
    <div
      ref={root}
      className="pack-reveal"
      data-state={state}
      data-backdrop={isLightBackdrop(config) ? 'light' : 'dark'}
      role="dialog"
      aria-modal="true"
      aria-label={config.campaignName}
      onKeyDown={trapFocus}
      style={
        {
          '--pr-overlay-color': config.overlayColor === 'auto' ? glass.tint : config.overlayColor,
          '--pr-edge': glass.edge,
          '--pr-overlay': config.overlayOpacity,
          '--pr-blur': `${config.overlayOpacity < 1 ? config.backgroundBlur : 0}px`,
        } as CSSProperties
      }
    >
      <div className="pack-reveal__backdrop">
        <div className="pack-reveal__glass" />
      </div>
      <div ref={host} className="pack-reveal__stage" />
      <button
        ref={target}
        type="button"
        className="pack-reveal__target"
        aria-label={label}
        aria-disabled={!interactive}
        onClick={() => engine.current?.activate()}
      />
      {config.instructionText && (
        <p className="pack-reveal__hint" aria-hidden="true">
          {config.instructionText}
        </p>
      )}
      <button
        type="button"
        className="pack-reveal__close"
        aria-label="Close"
        onClick={() => engine.current?.close()}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
      <span className="pack-reveal__status" role="status">
        {state === 'revealed' ? config.revealImageAlt : ''}
      </span>
    </div>
  );
}

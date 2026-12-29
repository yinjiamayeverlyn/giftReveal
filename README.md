# PackReveal

A foil packet floats over your website. Visitors tap to tear it open, a promotional image slides out, and tapping the image brings a fresh sealed packet. It repeats without limit. Packet opens are counted per staff member in a Firebase database.

## Run it

Needs Node.js 20.19 or newer.

```bash
npm install
npm run dev        # demo page with live reload
npm run build      # production demo site in dist/
npm run build:lib  # reusable component in dist-lib/
```

Upload the contents of `dist/` to any static host. Add `?sample` to the demo address to see the neutral sample artwork.

## Deploy to GitHub Pages

The `main` branch deploys automatically with GitHub Actions:

1. In the repository on GitHub, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
2. Push a commit to `main`, or run **Deploy to GitHub Pages** from the **Actions** tab.
3. When the workflow finishes, open the site URL shown in the deployment summary.

The site build uses relative asset paths, so it works from the repository's Pages subpath.

## Count packet opens

The page starts as **Tester**. Closing the packet shows a dropdown of names with the chosen person's count for today and in total. **Show the packet** opens a packet for that person. Reloading goes back to Tester.

Each tap that tears a packet open adds 1 to `opens/<name>/<date>` in Firebase Realtime Database. Replays count too. Opens made while offline are not counted, and neither are pages opened with `?sample` or `?debug`.

- **See everyone's totals:** Firebase console → **Realtime Database → Data**.
- **Set up or change the rules:** paste `database.rules.json` into **Realtime Database → Rules** and click **Publish**. They allow only the listed names, adding 1 at a time, and let the website read one person's count at a time. There is no login, so anyone who has the link can see those counts.
- **Change the names or database:** edit `src/config/analytics.ts`, and the names in `database.rules.json`.

## Change the campaign

Edit **`src/config/campaign.ts`**. It is the only file you need for a new campaign.

1. Put your two images in `public/campaign/`.
2. Point `packetImage` and `revealImage` at them.
3. Update `campaignName` and `revealImageAlt` (what screen readers say).

PNG, WebP and JPG all work, with or without transparency. Any aspect ratio is kept.

**Packet artwork:** keep text and logos out of the top 10% and bottom 6%. The top is torn off, and both ends are crimped. Portrait images look best.

**Reveal artwork:** wide images travel inside the packet on their side and turn upright as they come out. On a phone, a very wide image can only be as wide as the screen, so a portrait or square version is easier to read there.

**File size:** the supplied PNGs were 3.7 MB together. The site uses WebP copies (about 0.4 MB); the originals are in `assets-source/`.

### Settings

| Setting | Default | Meaning |
|---|---|---|
| `campaignName` | required | Also the key that remembers whether a visitor has seen the popup |
| `packetImage`, `revealImage` | required | Image addresses |
| `revealImageAlt` | "Promotional image" | Description for screen readers |
| `startDate`, `endDate` | `null` | `'2027-01-06'` in the visitor's local time; the end day is included |
| `autoPopup` | `true` | Open by itself on page load |
| `popupDelay` | `500` | Milliseconds to wait once the images are ready |
| `popupFrequency` | `'every-visit'` | Or `'once-per-session'`, `'once-per-day'`, `'once-per-campaign'`. Never limits replays |
| `unlimitedReplay` | `true` | `false`: tapping the image closes the popup |
| `packetSize` | `0.7` | Packet height as a share of the screen |
| `revealSize` | `0.92` | Image size as a share of the screen |
| `revealMaxWidth` | `1100` | Widest the image gets, in pixels |
| `animationSpeed` | `1` | `2` is twice as fast |
| `idleIntensity` | `1` | Strength of the floating; `0` is still |
| `glowColor`, `particleColor` | gold | Hex colours |
| `overlayColor` | `'auto'` | `'auto'` makes a pale glass tint from the packet's main colour; or give a hex colour |
| `overlayOpacity` | `0.82` | Lower shows more of the page; `1` covers it completely |
| `backgroundBlur` | `0` | Pixels; only visible when `overlayOpacity` is below 1 |
| `instructionText` | "Tap to Open" | `null` hides it |
| `quality` | `'auto'` | Or `'high'`, `'low'` |

## Add it to an existing React site

React 18 or newer. Either copy `src/pack-reveal/` into your project and run `npm install gsap three`, or install the packaged version:

```bash
npm run build:lib && npm pack          # creates packreveal-1.0.0.tgz
npm install ../path/to/packreveal-1.0.0.tgz   # in your site
```

```tsx
import { PackRevealPopup } from 'packreveal';
import 'packreveal/style.css'; // not needed if you copied the source folder

<PackRevealPopup
  config={{
    campaignName: 'WednesSend',
    packetImage: '/campaign/packet.webp',
    revealImage: '/campaign/reveal.webp',
  }}
/>
```

Place it anywhere, once. It draws on top of the page and all its styles start with `.pack-reveal`.

To open it from your own button:

```tsx
const popup = useRef<PackRevealHandle>(null);
<button onClick={() => popup.current?.open()}>Open a packet</button>
<PackRevealPopup ref={popup} config={{ ...campaign, autoPopup: false }} />
```

`onStateChange` reports each step (useful for analytics). `onError` fires if an image cannot load; the popup then stays hidden.

Images on another domain need CORS headers for the 3D version. Without them the simpler CSS version is used.

## Customise the animation

| To change | Edit in `src/pack-reveal/engine/` |
|---|---|
| Timing and choreography | `timelines.ts` |
| Idle floating and the attention wiggle | `updateFloat` in `PackEngine.ts` |
| Tear height, torn edge, serrated ends | `geometry.ts` |
| Foil shine, strip curl, light rays, particles | `shaders.ts` |
| Wrinkles | `foilMap.ts` |

How it fits together: `PackEngine` runs one GSAP timeline at a time over a flat set of numbers (`params.ts`), and a stage draws them. `WebGLStage` is the full 3D version; `FallbackStage` is the CSS version for devices without WebGL. A replay resets those numbers and reuses everything already loaded.

## Tests

```bash
npm run build && npm run preview -- --port 4173
npm run test:e2e     # in a second terminal; uses installed Edge or Chrome
```

Covers 22 open-and-replay cycles on desktop and phone layouts (state order, memory, leftovers, frame rate, downloads), closing at every stage, keyboard use, reduced motion, missing WebGL, campaign dates and frequency, screen sizes, and counting opens per name (against a stand-in, never the real database).

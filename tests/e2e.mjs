// End-to-end checks in a real browser. Needs a served build or dev server:
//   npm run build && npm run preview -- --port 4173    then    npm run test:e2e
// Groups are independent and run in parallel. Run one: node tests/e2e.mjs cycles-desktop
import { launch } from './browser.mjs';

const URL_ = process.env.URL ?? 'http://localhost:4173/';
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function session({ viewport = DESKTOP, override = {}, args, before, shared, expectWarnings = false } = {}) {
  // A shared browser gets an isolated context (own storage) per session
  const browser = shared ? await shared.createBrowserContext() : await launch(args);
  const page = await browser.newPage();
  const problems = [];
  const images = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => ['error', 'warn'].includes(m.type()) && problems.push(m.text()));
  page.on('request', (r) => /\.(webp|png|jpe?g)/.test(r.url()) && images.push(r.url()));
  await page.setViewport(viewport);
  if (before) await before(page);
  const url = `${URL_}?debug&override=${encodeURIComponent(JSON.stringify(override))}`;
  await page.goto(url);
  const s = {
    browser, page, problems, images, url,
    state: () => page.evaluate(() => document.querySelector('.pack-reveal')?.dataset.state ?? 'hidden'),
    until: (state) =>
      state === 'hidden'
        ? page.waitForFunction(() => !document.querySelector('.pack-reveal'), { timeout: 15000 })
        : page.waitForSelector(`.pack-reveal[data-state=${state}]`, { timeout: 15000 }),
    async press() {
      const { width, height } = viewport;
      if (viewport.hasTouch) await page.touchscreen.tap(width / 2, height / 2);
      else await page.mouse.click(width / 2, height / 2);
    },
    async end() {
      if (!expectWarnings) check('no console errors or warnings', problems.length === 0, problems.join(' | '));
      await browser.close();
    },
  };
  return s;
}

let log = [];
const check = (name, ok, detail = '') => log.push({ name, ok: !!ok, detail: String(detail) });

const footprint = async (page) => {
  const cdp = await page.createCDPSession();
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  const m = await page.metrics();
  await cdp.detach();
  const live = await page.evaluate(() => ({
    canvases: document.querySelectorAll('canvas').length,
    popups: document.querySelectorAll('.pack-reveal').length,
    tweens: gsap.globalTimeline.getChildren(true, true, true).length,
    tickers: gsap.ticker._listeners.length,
  }));
  return { heap: m.JSHeapUsedSize / 1e6, nodes: m.Nodes, listeners: m.JSEventListeners, ...live };
};

async function cycles(viewport, count) {
  const s = await session({ viewport, override: { animationSpeed: 8 } });
  await s.page.evaluate(() => {
    window.trace = [];
    new MutationObserver(() => {
      const v = document.querySelector('.pack-reveal')?.dataset.state;
      if (v && v !== trace.at(-1)) trace.push(v);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
  });
  const fps = () =>
    s.page.evaluate(
      () => new Promise((done) => {
        const t0 = performance.now(); let n = 0;
        const f = (t) => (++n, t - t0 > 1000 ? done((n * 1000) / (t - t0)) : requestAnimationFrame(f));
        requestAnimationFrame(f);
      }),
    );
  await s.until('idle');
  await s.page.evaluate(() => (trace.length = 0));
  const fpsBefore = await fps();
  let early;
  for (let i = 1; i <= count; i++) {
    await s.press();
    await s.press(); // impatient double click must be ignored
    await s.until('revealed');
    await s.press();
    await s.until('entering');
    await s.until('idle');
    if (i === 3) early = await footprint(s.page); // after warm-up
  }
  const late = await footprint(s.page);
  const fpsAfter = await fps();
  const trace = await s.page.evaluate(() => trace);
  const lap = ['anticipating', 'tearing', 'revealing', 'revealed', 'resetting', 'entering', 'idle'];
  const expected = Array.from({ length: count }, () => lap).flat();
  check(`${count} cycles, exact state order`, trace.join() === expected.join(), `${trace.length} transitions`);
  check('one canvas and one popup', late.canvases === 1 && late.popups === 1);
  check('no leftover tweens or tickers', late.tweens <= early.tweens && late.tickers === early.tickers, `${early.tweens}->${late.tweens}, ${early.tickers}->${late.tickers}`);
  check('DOM nodes and listeners stable', late.nodes <= early.nodes + 5 && late.listeners <= early.listeners, `${early.nodes}->${late.nodes}, ${early.listeners}->${late.listeners}`);
  check('heap stable', late.heap - early.heap < 1.5, `${early.heap.toFixed(2)} -> ${late.heap.toFixed(2)} MB`);
  check('frame rate holds', fpsAfter > fpsBefore * 0.85, `${fpsBefore.toFixed(0)} -> ${fpsAfter.toFixed(0)} fps`);
  check('each image downloaded once', s.images.length === 2, s.images.length);
  await s.end();
}

const groups = {
  'cycles-desktop': () => cycles(DESKTOP, 22),
  'cycles-phone': () => cycles(PHONE, 22),

  async waiting() {
    const s = await session();
    await s.until('idle');
    await sleep(3000);
    check('sealed packet waits', (await s.state()) === 'idle');
    await s.press();
    await s.until('revealed');
    await sleep(4000);
    check('revealed image waits', (await s.state()) === 'revealed');
    await s.page.mouse.click(20, 780);
    check('clicking the backdrop does nothing', (await s.state()) === 'revealed');
    await s.end();
  },

  async 'close-any-state'() {
    const s = await session({ override: { animationSpeed: 1.2, popupDelay: 0 } });
    const reopen = () => s.page.evaluate(() => document.querySelector('main button').click());
    for (const target of ['entering', 'idle', 'anticipating', 'tearing', 'revealing', 'revealed', 'resetting']) {
      if (target !== 'entering') {
        await s.until('idle');
        if (target !== 'idle') await s.press();
        if (target === 'resetting') {
          await s.until('revealed');
          await s.press();
        }
      }
      await s.until(target);
      await s.page.click('.pack-reveal__close');
      await s.until('hidden');
      const left = await s.page.evaluate(() => ({
        canvases: document.querySelectorAll('canvas').length,
        overflow: document.documentElement.style.overflow,
      }));
      check(`close during ${target}`, left.canvases === 0 && left.overflow === '');
      if (target !== 'resetting') await reopen();
    }
    await sleep(1500);
    check('stays closed after dismissal', (await s.state()) === 'hidden');
    await s.end();
  },

  async keyboard() {
    const s = await session({ override: { animationSpeed: 2 } });
    await s.page.evaluate(() => (document.body.style.minHeight = '3000px')); // something to scroll
    await s.until('idle');
    const pageOpacity = () => s.page.evaluate(() => +getComputedStyle(document.querySelector('main')).opacity);
    check('page content hidden behind the packet', (await pageOpacity()) === 0);
    const focused = () => s.page.evaluate(() => document.activeElement.className);
    check('packet has focus', (await focused()) === 'pack-reveal__target');
    const scroll = await s.page.evaluate(() => getComputedStyle(document.documentElement).overflow);
    check('page scroll locked', scroll === 'hidden');
    const cover = await s.page.evaluate(() => {
      const c = getComputedStyle(document.querySelector('.pack-reveal__backdrop'), '::before');
      const [r, g, b] = c.backgroundColor.match(/[\d.]+/g).map(Number);
      const blur = getComputedStyle(document.querySelector('.pack-reveal__backdrop')).backdropFilter;
      return { r, g, b, opacity: +c.opacity, blur };
    });
    const { r, g, b } = cover;
    check('backdrop is a pale red tint', r > g && r > b && Math.min(r, g, b) > 205 && cover.opacity < 1, JSON.stringify(cover));
    check('backdrop has no blur', /^(none|blur\(0px\))$/.test(cover.blur), cover.blur);
    await s.page.keyboard.press('Tab');
    check('Tab reaches close', (await focused()) === 'pack-reveal__close');
    await s.page.keyboard.press('Tab');
    check('focus stays inside', (await focused()) === 'pack-reveal__target');
    await s.page.keyboard.press('Enter');
    await s.until('revealed');
    await s.page.keyboard.press('Space');
    await s.until('idle');
    check('Enter opens, Space replays', true);
    await s.page.keyboard.press('Escape');
    await s.until('hidden');
    await sleep(500);
    check('page content back after closing', (await pageOpacity()) === 1);
    await s.page.evaluate(() => scrollTo(0, 300));
    check('Escape closes, page scrolls again', (await s.page.evaluate(() => scrollY)) > 0);
    await s.end();
  },

  async 'reduced-motion'() {
    const s = await session({
      before: (p) => p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]),
    });
    for (let i = 0; i < 3; i++) {
      await s.until('idle');
      await s.press();
      await s.until('revealed');
      await s.press();
      await s.until('entering');
    }
    check('reduced motion: 3 cycles', true);
    await s.end();
  },

  async 'no-webgl'() {
    const s = await session({
      expectWarnings: true,
      override: { animationSpeed: 2 },
      before: (p) => p.evaluateOnNewDocument(() => { HTMLCanvasElement.prototype.getContext = () => null; }),
    });
    for (let i = 0; i < 3; i++) {
      await s.until('idle');
      await s.press();
      await s.until('revealed');
      await s.press();
      await s.until('entering');
    }
    check('CSS version: 3 cycles', await s.page.$('.pack-reveal__fallback'));
    check('no page errors', !s.problems.some((p) => /TypeError|Uncaught/.test(p)), s.problems[0]);
    await s.end();
  },

  async 'context-loss'() {
    const s = await session();
    await s.until('idle');
    await s.press();
    await s.until('tearing');
    await s.page.evaluate(() =>
      document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await s.until('revealed');
    check('survives losing the GPU mid-tear', await s.page.$('.pack-reveal__fallback'));
    await s.end();
  },

  async campaign() {
    const cases = [
      ['future campaign stays hidden', { startDate: '2999-01-01' }, 0],
      ['past campaign stays hidden', { endDate: '2001-01-01' }, 0],
      ['autoPopup off stays hidden', { autoPopup: false }, 0],
      ['every visit shows again', {}, 2],
      ['once per session', { popupFrequency: 'once-per-session' }, 1],
      ['once per day', { popupFrequency: 'once-per-day', campaignName: 'day' }, 1],
      ['once per campaign', { popupFrequency: 'once-per-campaign', campaignName: 'camp' }, 1],
    ];
    const shared = await launch();
    await Promise.all(cases.map(async ([name, override, expected]) => {
      const s = await session({ shared, override: { popupDelay: 100, ...override } });
      const shown = () => s.page.waitForSelector('.pack-reveal', { timeout: 2500 }).then(() => 1, () => 0);
      let n = await shown();
      await s.page.reload();
      n += await shown();
      check(name, n === expected, `shown ${n} of 2 visits`);
      if (expected < 2) {
        const seen = await s.page.evaluate(() => +getComputedStyle(document.querySelector('main')).opacity);
        check(`${name}: page content visible without the popup`, seen === 1);
      }
      await s.end();
    }));
    await shared.close();
  },

  async counting() {
    const browser = await launch();
    const page = await browser.newPage();
    const sent = [];
    // Answer for the database, so the real totals are never touched
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      if (!r.url().includes('firebasedatabase.app')) return r.continue();
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'PUT' };
      if (r.method() === 'GET') {
        const who = decodeURIComponent(new URL(r.url()).pathname).slice('/opens/'.length, -'.json'.length);
        const days = { '2020-01-01': 5 }; // an earlier day
        for (const { path } of sent) {
          const [, , name, file] = path.split('/');
          if (name === who) days[file.slice(0, -5)] = (days[file.slice(0, -5)] ?? 0) + 1;
        }
        return r.respond({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(who === 'Ong Xue Hui' ? null : days) });
      }
      if (r.method() === 'PUT') sent.push({ path: decodeURIComponent(new URL(r.url()).pathname), body: r.postData() });
      return r.respond({ status: 204, headers });
    });
    await page.setViewport(DESKTOP);
    await page.goto(`${URL_}?override=${encodeURIComponent('{"animationSpeed":4}')}`);
    const until = (state) => page.waitForSelector(`.pack-reveal[data-state=${state}]`, { timeout: 15000 });
    const tap = () => page.mouse.click(640, 400);
    const names = () => sent.map((r) => r.path.split('/')[2]).join();
    await until('idle');
    check('showing a packet counts nothing', sent.length === 0);
    await tap();
    await tap(); // double click
    await until('revealed');
    check('first open counts once, for Tester', names() === 'Tester', names());
    await tap();
    await until('idle');
    check('asking for a new packet counts nothing', sent.length === 1);
    await page.click('.pack-reveal__close');
    await page.waitForFunction(() => !document.querySelector('.pack-reveal'));
    await sleep(500);
    const shows = (today, total) =>
      page.waitForFunction((a, b) => document.querySelector('.count').innerText === `Packets opened today: ${a}\nTotal: ${b}`, { timeout: 5000 }, today, total).then(() => true, () => false);
    check('Tester count includes the open just made', await shows(1, 6));
    const listed = await page.$$eval('.who option', (all) => all.map((b) => b.textContent));
    check('ten names listed', listed.length === 10, listed.join());
    await page.setViewport({ width: 390, height: 844 });
    await page.screenshot({ path: 'tests/output/names.png' });
    await page.setViewport(DESKTOP);
    await page.select('.who select', 'Ong Xue Hui');
    check('someone with no opens shows 0', await shows(0, 0));
    await page.select('.who select', 'Choong Wei Jun');
    check('count follows the chosen name', await shows(0, 5));
    await page.click('.who button');
    await until('idle');
    await tap();
    await until('revealed');
    check('next open counts for the chosen name', names() === 'Tester,Choong Wei Jun', names());
    check('sends a dated +1', sent.every((r) => /^\/opens\/[^/]+\/\d{4}-\d\d-\d\d\.json$/.test(r.path) && r.body === '{".sv":{"increment":1}}'), JSON.stringify(sent.at(-1)));
    await page.click('.pack-reveal__close');
    check('count updates after closing', await shows(1, 6));
    await browser.close();
  },

  async layout() {
    const sizes = [[320, 568], [390, 844], [844, 390], [768, 1024], [1920, 1080]];
    const s = await session({ override: { animationSpeed: 3 } });
    await s.until('idle');
    const fits = (w, h) =>
      s.page.evaluate((w, h) => [...document.querySelectorAll('.pack-reveal button')].every((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= w && r.bottom <= h;
      }), w, h);
    const sweep = async (what) => {
      for (const [w, h] of sizes) {
        await s.page.setViewport({ width: w, height: h });
        await sleep(150);
        check(`${what} fits ${w}x${h}`, await fits(w, h));
      }
    };
    await sweep('packet');
    await s.page.setViewport(DESKTOP);
    await sleep(150);
    await s.press();
    await s.until('revealed');
    await sweep('image');
    const { w, h } = await s.page.evaluate(() => {
      const r = document.querySelector('.pack-reveal__target').getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    check('image keeps its aspect ratio', Math.abs(w / h - 2000 / 570) < 0.02, (w / h).toFixed(3));
    await s.end();
  },
};

const only = process.argv[2];
if (only) {
  try {
    await groups[only]();
  } catch (e) {
    check('completed', false, e.message);
  }
  for (const r of log) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${only}: ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
  process.exit(log.every((r) => r.ok) ? 0 : 1);
}

// Timing-sensitive groups run first with little competition; the rest go four at a time
const { execFile } = await import('node:child_process');
const run = (g) => new Promise((r) => {
  const t = Date.now();
  execFile(process.execPath, [process.argv[1], g], (err, out) => {
    process.stdout.write(`${out}      ${g} took ${((Date.now() - t) / 1000).toFixed(0)}s\n`);
    r(!err);
  });
});
const heavy = ['cycles-desktop', 'cycles-phone'];
const results = await Promise.all(heavy.map(run));
// Longest first, so no slow group is left running alone at the end
const queue = ['close-any-state', 'waiting', 'campaign'];
queue.push(...Object.keys(groups).filter((g) => !heavy.includes(g) && !queue.includes(g)));
const worker = async () => { while (queue.length) results.push(await run(queue.shift())); };
await Promise.all([worker(), worker(), worker(), worker()]);
console.log(results.every(Boolean) ? '\nAll groups passed' : '\nFAILED');
process.exit(results.every(Boolean) ? 0 : 1);

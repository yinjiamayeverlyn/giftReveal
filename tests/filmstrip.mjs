// Contact sheet of the opening: node tests/filmstrip.mjs out.png 1280x800 [query] [from] [to] [frames]
// Seeks the live timeline, so frames are exact whatever the machine speed.
import { writeFileSync } from 'node:fs';
import { launch } from './browser.mjs';
const [out, size = '1280x800', query = '', from = '0', to = '5', n = '12'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const b = await launch();
const page = await b.newPage();
page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.setViewport({ width: w, height: h, isMobile: w < 600, hasTouch: w < 600 });
await page.goto(`${process.env.URL ?? 'http://localhost:5199/'}?debug&${query}`);
const state = (s) => page.waitForSelector(`.pack-reveal[data-state=${s}]`, { timeout: 20000 });
await state('idle');
const shots = [await page.screenshot({ encoding: 'base64' })];
await page.click('.pack-reveal__target');
await page.evaluate(() => {
  window.tl = gsap.globalTimeline.getChildren(false, false, true).find((t) => t.duration() > 0.6);
  tl.pause();
});
for (let i = 0; i < +n - 1; i++) {
  const t = +from + ((+to - +from) * i) / (+n - 2);
  await page.evaluate(async (t) => {
    tl.time(t);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, t);
  shots.push(await page.screenshot({ encoding: 'base64' }));
}
const cols = w < 600 ? 6 : 3;
const cw = Math.floor(1800 / cols);
const sheet = await b.newPage();
await sheet.setViewport({ width: 1800, height: 600 });
await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${cw}px)">${shots.map((s) => `<img width=${cw} src="data:image/png;base64,${s}">`).join('')}`);
writeFileSync(out, await sheet.screenshot({ fullPage: true }));
await b.close();

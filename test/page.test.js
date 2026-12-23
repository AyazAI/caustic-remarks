// Drives the real page in Chrome. Needs Playwright (PLAYWRIGHT and CHROME say where they are, if not in the usual place).
//   node test/page.test.js [group]     group: controls, files, phone (all if left out)
import { createRequire } from 'module'; import { readFileSync, writeFileSync } from 'fs'; import { tmpdir } from 'os';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const url = new URL('../index.html', import.meta.url).href, only = process.argv[2]; let bad = 0; const check = (ok, s) => { console.log(ok ? 'ok  ' : 'FAIL', s); if (!ok) bad++; };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), errors = [];
async function open(vp = { width: 1200, height: 760 }, hash = '#film', o = {}) {
  const p = await (await b.newContext({ viewport: vp, acceptDownloads: true, ...o })).newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('request', r => /^https?:/.test(r.url()) && errors.push('asked the network for ' + r.url()));
  await p.goto(url + hash); await idle(p); return p;
}
const idle = p => p.waitForFunction(() => { const d = document.documentElement.dataset; return d.busy && d.ready === d.busy && d.done === d.busy; }, null, { polling: 30, timeout: 60000 });
const text = (p, s) => p.textContent(s), num = async (p, s) => parseFloat((await text(p, s)).replace(/^.*to /, '')), set = (p, s, v) => p.$eval(s, (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
// draw one frame, then compare the light the graphics card put on the paper with the picture. Returns the likeness
const likeness = p => p.evaluate(async () => {
  const F = film; F.step(5, 1); F.step(5, 1); const { s, o } = F.S.readSpot(), n = 64, a = new Float64Array(n * n), pic = F.grey(256), t = F.st.floor, w = new Float64Array(n * n), k = s / 2 / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) a[j * n + i] += o[(s - 1 - (s / 4 + j * k + y)) * s + s / 4 + i * k + x]; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) w[j * n + i] += t + (1 - t) * pic[(j * 4 + y) * 256 + i * 4 + x]; }
  const N = n * n, m = z => z.reduce((q, v) => q + v, 0) / N, p1 = m(a), p2 = m(w); let u = 0, v = 0, c = 0; for (let i = 0; i < N; i++) { u += (a[i] - p1) ** 2; v += (w[i] - p2) ** 2; c += (a[i] - p1) * (w[i] - p2); } return c / Math.sqrt(u * v);
});

if (!only || only === 'controls') {
  const p = await open(); await p.evaluate(() => film.setGap(film.st.D));
  for (const k of ['girl', 'wave', 'vincent', 'words']) { await p.click(`[data-k=${k}]`); await idle(p); const r = await likeness(p); check(r > 0.95, `${k}: light drawn on the paper matches the picture ${r.toFixed(3)}`); }
  await p.fill('#text', 'HI'); await p.waitForTimeout(400); await idle(p); check(await likeness(p) > 0.95, 'typing new words makes a new tile');
  await p.click('[data-k=girl]'); await idle(p); const focus = await likeness(p); await p.evaluate(() => film.setGap(20)); const near = await likeness(p); check(near < focus - 0.2, `the picture is gone when the tile is close (${near.toFixed(2)} against ${focus.toFixed(2)})`); await p.evaluate(() => film.setGap(film.st.D));
  await set(p, '#P', 30); const rough = await likeness(p); check(rough < focus - 0.1, `bad polishing spoils it (${rough.toFixed(2)})`); await set(p, '#P', 0); check(Math.abs(await likeness(p) - focus) < 1e-3, 'and none brings it back');
  const thick = await num(p, '#rel'); await set(p, '#K', 60); await p.waitForTimeout(300); await idle(p); const flat = await num(p, '#rel'); check(flat < thick * 0.8, `lighter shadows make a flatter tile (${flat} against ${thick} mm)`);
  await set(p, '#D', 400); await p.waitForTimeout(200); await idle(p); check(await num(p, '#rel') < flat && await num(p, '#blur') === 3.7, 'twice as far is flatter and twice as blurred');
  // a picture chosen and a slider moved straight after must not lose the picture
  await p.evaluate(() => { film.pick('wave'); film.ask({ picture: false }); }); await idle(p); check(await likeness(p) > 0.9, 'changing two things at once keeps the newest picture');
  await p.click('[data-k=draw]'); const r = await p.locator('#pad').boundingBox(); await p.mouse.move(r.x + 50, r.y + 60); await p.mouse.down(); for (let i = 0; i < 20; i++) await p.mouse.move(r.x + 50 + i * 9, r.y + 60 + (i % 7) * 20); await p.mouse.up(); await p.waitForTimeout(150); await idle(p); check(await likeness(p) > 0.9, 'a drawing becomes a tile');
  await p.click('#clear'); await idle(p); check((await num(p, '#rel')) < 4.05, 'an empty drawing is a flat tile');
  writeFileSync(tmpdir() + '/cr-notes.txt', 'not a picture'); await p.setInputFiles('#file', tmpdir() + '/cr-notes.txt'); await p.waitForTimeout(200); check(/isn't a picture/.test(await text(p, '#say')), 'a file that is not a picture gets a plain message');
  await p.setInputFiles('#file', new URL('../src/art/vincent.jpg', import.meta.url).pathname); await p.waitForTimeout(300); await idle(p); check(await likeness(p) > 0.85, 'a photo from disk becomes a tile');
}
if (!only || only === 'files') {
  const p = await open(); const get = async s => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(s)]); return [d.suggestedFilename(), readFileSync(await d.path())]; };
  let [name, f] = await get('#stl'); check(name === 'caustic-tile-100mm-paper-at-200mm.stl' && f.length === 84 + 50 * f.readUInt32LE(80), `${name}, ${(f.length / 1e6).toFixed(1)} MB`);
  let top = 0; for (let o = 84; o < f.length; o += 50) for (let k = 0; k < 3; k++) top = Math.max(top, f.readFloatLE(o + 20 + 12 * k)); check(Math.abs(top - await num(p, '#rel')) < 0.1, `the STL is as thick as the page says (${top.toFixed(1)} mm)`);
  [name, f] = await get('#png'); check(f.readUInt32BE(16) === 256 && f[24] === 16 && f[25] === 0, `${name}, 16-bit grey`);
  await p.check('#fine'); [name, f] = await get('#stl'); check(f.length > 5e7 && f.length < 5.5e7, `fine STL waits for the finer tile, ${(f.length / 1e6).toFixed(0)} MB`); await idle(p); const r = await likeness(p); check(r > 0.95, `fine tile on the paper matches ${r.toFixed(3)}`);
}
if (!only || only === 'phone') {
  const p = await open({ width: 390, height: 844 }, '#film', { hasTouch: true, isMobile: true }); check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways on a phone');
  for (const s of ['#stl', '#turn', '[data-k=photo]']) check((await p.locator(s).boundingBox()).height >= 38, `${s} is big enough to tap`);
  const q = await open({ width: 1200, height: 760 }, '', { reducedMotion: 'reduce' }); check(await q.evaluate(() => film.st.gap === film.st.D), 'with reduced motion it starts in focus'); await q.click('#turn'); check(/picture/.test(await text(q, '#turn')), 'the bumps button turns into a way back'); await q.focus('#stage'); await q.keyboard.press('ArrowLeft'); check(await q.evaluate(() => film.goal.az < 0.66), 'arrow keys look around');
  const live = await open({ width: 640, height: 480 }, ''); await live.waitForFunction(() => film.st.gap === film.st.D, null, { timeout: 60000, polling: 100 }); check(true, 'on opening, the tile slides itself into focus');
}
check(!errors.length, errors.length ? errors.slice(0, 4).join(' | ') : 'no errors and nothing asked of the network'); await b.close(); process.exit(bad ? 1 : 0);

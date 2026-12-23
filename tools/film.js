// Makes the demo film frame by frame from the real page. node tools/film.js <from> <to> <outdir> [only these frames, 1,2,3]
import { createRequire } from 'module'; import { writeFileSync, mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [from, to, out] = [+process.argv[2], +process.argv[3], process.argv[4]]; mkdirSync(out, { recursive: true }); const only = process.argv[5]?.split(',').map(Number);
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log(e.message));
await p.goto(new URL('../index.html#film', import.meta.url).href); await p.waitForFunction(() => document.documentElement.dataset.done, null, { polling: 50 });
await p.evaluate(() => {
  document.querySelector('#stage').style.cssText = 'position:fixed;inset:0;width:1280px;height:720px'; const F = film, { S, st, view, goal } = F, d = document.documentElement.dataset; F.size(); F.S.resize(1280, 720, 1, [-80, 0]);
  const C = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }), x = C.getContext('2d'), FPS = 30;
  const settle = async () => { while (d.ready !== d.busy) await new Promise(r => setTimeout(r, 10)); }, ramp = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const arc = (cx, cy, rx, ry, a, b, n) => Array.from({ length: n + 1 }, (_, i) => [cx + rx * Math.cos(a + (b - a) * i / n), cy + ry * Math.sin(a + (b - a) * i / n)]);
  // a fish with bubbles, drawn in one sitting
  const fish = [[[400, 190], ...arc(210, 256, 150, 95, -0.35, -Math.PI, 12), ...arc(210, 256, 150, 95, Math.PI, 0.35, 12), [440, 175], [415, 256], [440, 340], [345, 224]].slice(1), arc(140, 235, 6, 6, 0, 6.3, 6), arc(215, 262, 42, 36, -1.2, 1.2, 6), arc(75, 130, 16, 16, 0, 6.3, 10), arc(115, 70, 24, 24, 0, 6.3, 12)];
  const legs = []; let total = 0; fish.forEach((s, q) => { for (let i = 1; i < s.length; i++) { const l = Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); legs.push([s, i, total, l, q]); total += l; } });
  const sketch = f => { st.strokes = []; let at = fish[0][0]; for (const [s, i, a, l] of legs) { if (a >= f * total && f < 1) break; const k = Math.min(1, (f * total - a) / l), q = [s[i - 1][0] + (s[i][0] - s[i - 1][0]) * k, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * k]; if (i === 1) st.strokes.push([...s[0]]); st.strokes.at(-1).push(...q); at = q; } F.paint(); return at; };
  const cuts = { fish: 10, wave: 15.2, back: 20.6 }, say = [[0.1, 2.4, "It looks like plain clear plastic"], [2.7, 6.3, "Slide it back and a picture appears"], [6.9, 9.8, 'The picture is only bumps'], [10.2, 14.9, 'Draw anything. The bumps follow'], [15.4, 17.6, 'Or use any picture'], [18.2, 20.5, 'Too far, and it could start a fire'], [21, 23.5, 'Save the file and make a real one']];
  let n = 0, tip = null;
  window.next = async (shot, warmup) => {
    const t = n / FPS; let gap = 200;
    if (n === 0) { Object.assign(view, { az: 0.5, el: -0.12, dist: 0.72, near: 0.55, turn: 0 }); Object.assign(goal, view); }
    if (t < 6.4) { gap = 8 + 192 * ramp(t, 1.9, 5); goal.az = view.az = 0.5 + 0.16 * ramp(t, 0, 4); goal.near = view.near = 0.55 - 0.1 * ramp(t, 2, 5) + 0.35 * ramp(t, 4.6, 6.6); goal.dist = view.dist = 0.72 + 0.12 * ramp(t, 1.9, 4.4) - 0.24 * ramp(t, 4.6, 6.6); }
    else if (t < cuts.fish) { goal.turn = t > 6.7 && t < 9.3 ? 1 : t < 9.3 ? 0 : 1; }
    if (n === cuts.fish * FPS) { Object.assign(view, { az: 0.66, el: -0.16, dist: 0.8, near: 0.45, turn: 0 }); Object.assign(goal, view); st.kind = 'draw'; }
    if (t >= cuts.fish && t < cuts.wave) { const f = Math.min(1, (t - cuts.fish - 0.3) / 3.6), done = f >= 1; if ((shot || warmup) && (!done || !next.done)) { tip = sketch(Math.max(0.004, f)); F.ask({ n: done ? 256 : 128, quick: true, warm: !done }); await settle(); next.done = done; } goal.dist = 0.8 - 0.12 * ramp(t, 13.4, 15); view.dist = goal.dist; }
    if (n === Math.round(cuts.wave * FPS)) { st.kind = 'wave'; F.paint(); F.ask({ quick: true }); await settle(); Object.assign(view, { az: 0.6, el: -0.1, dist: 0.68, near: 0.75 }); Object.assign(goal, view); }
    if (t >= 17.6 && t < cuts.back) { if (n === Math.round(17.7 * FPS)) { st.kind = 'girl'; F.paint(); F.ask({ quick: true }); await settle(); } gap = 200 + 100 * ramp(t, 17.8, 19.4); }
    if (n === Math.round(cuts.back * FPS)) { st.kind = 'girl'; F.paint(); F.ask({ quick: true }); await settle(); Object.assign(view, { az: 0.62, el: -0.14, dist: 0.72, near: 0.4 }); Object.assign(goal, view); }
    if (t >= cuts.back) { gap = 300 - 100 * ramp(t, cuts.back, 21.8); goal.az = view.az = 0.62 + 0.12 * ramp(t, 20.6, 24); }
    F.setGap(gap); const cut = [0, cuts.fish, cuts.wave, 17.7, cuts.back].some(c => n === Math.round(c * FPS)); const real = S.draw; if (!shot) S.draw = () => {}; F.step(cut ? 5 : 1 / FPS, 20 + t); S.draw = real; n++;
    if (!shot) return null;
    x.drawImage(S.gl.domElement, 0, 0, 1280, 720);
    if (t >= cuts.fish && t < cuts.wave) { x.fillStyle = '#f1fbfa'; x.fillRect(1012, 24, 244, 244); x.drawImage(F.pad, 1022, 34, 224, 224); if (tip && !next.done) { x.beginPath(); x.arc(1022 + tip[0] * 224 / 512, 34 + tip[1] * 224 / 512, 9, 0, 7); x.fillStyle = '#ffc53d'; x.fill(); } }
    for (const [a, b, s] of say) if (t >= a && t < b) { const k = Math.min(1, (t - a) * 6, (b - t) * 6); x.globalAlpha = k; x.font = '800 44px UI'; const w = x.measureText(s).width; x.fillStyle = s.includes('fire') ? '#d8301c' : '#ffc53d'; x.beginPath(); x.roundRect(36, 622, w + 48, 68, 12); x.fill(); x.fillStyle = s.includes('fire') ? '#fff' : '#05333a'; x.textAlign = 'left'; x.fillText(s, 60, 671); x.globalAlpha = 1; }
    if (t > 21) { x.globalAlpha = ramp(t, 21, 21.6); x.font = '64px Title'; x.fillStyle = '#fff3d0'; x.textAlign = 'left'; x.shadowColor = '#033a'; x.shadowBlur = 14; x.fillText('Caustic Remarks', 36, 86); x.shadowBlur = 0; x.globalAlpha = 1; }
    x.font = '500 20px UI'; x.textAlign = 'right'; x.fillStyle = '#04323acc'; x.beginPath(); x.roundRect(1130, 674, 126, 32, 8); x.fill(); x.fillStyle = '#fff'; x.fillText('Simulation', 1244, 697);
    return C.toDataURL('image/jpeg', 0.93);
  };
});
for (let i = 0; i < to; i++) { const shot = i >= from && (!only || only.includes(i)), r = await p.evaluate(([s, w]) => next(s, w), [shot, !shot && !only && i >= from - 3]); if (shot) writeFileSync(`${out}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(r.split(',')[1], 'base64')); }
await b.close();

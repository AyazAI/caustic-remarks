import { makeScene } from './scene.js';
import { stl, heightmap } from './files.js';
import { SUN } from './engine.js';

const $ = s => document.querySelector(s), still = matchMedia('(prefers-reduced-motion: reduce)').matches, BASE = 4; // mm of plastic at the thinnest point
const S = makeScene($('#stage')), pad = $('#pad'), px = pad.getContext('2d', { willReadFrequently: true }), art = ART;
const st = { kind: 'girl', W: 100, D: 200, floor: 0.05, lumps: 0, gap: 200, strokes: [], photo: null, text: 'HELLO SUN', tile: null };
const view = { az: 0.66, el: -0.16, dist: 1, turn: 0, near: 0 }, goal = { ...view };
const pics = {}; await Promise.all([...Object.entries(art).map(async ([k, src]) => { const i = new Image(); i.src = src; await i.decode(); pics[k] = i; $(`[data-k=${k}]`).style.backgroundImage = `url(${src})`; }), document.fonts.load('800 40px UI'), document.fonts.load('40px Title')]);

// ---- the picture ----
function paint() {
  px.globalCompositeOperation = 'source-over'; px.fillStyle = '#000'; px.fillRect(0, 0, 512, 512);
  if (pics[st.kind]) px.drawImage(pics[st.kind], 0, 0, 512, 512);
  if (st.kind === 'photo' && st.photo) { const i = st.photo, s = Math.min(i.width, i.height); px.drawImage(i, (i.width - s) / 2, (i.height - s) / 2, s, s, 0, 0, 512, 512); }
  if (st.kind === 'words') {
    const w = st.text.trim().split(/\s+/); let lines = [w.join(' ')], size = 0; // try every way to break the lines and keep the biggest
    for (let mask = 0; mask < 1 << Math.min(5, w.length - 1); mask++) { const l = [w[0] || '']; for (let i = 1; i < w.length; i++) mask >> (i - 1) & 1 ? l.push(w[i]) : l[l.length - 1] += ' ' + w[i]; px.font = '800 100px UI'; const z = Math.min(450 / Math.max(...l.map(t => px.measureText(t).width)) * 100, 440 / (l.length * 0.92)); if (z > size) { size = z; lines = l; } }
    px.fillStyle = '#fff'; px.textAlign = 'center'; px.font = `800 ${size}px UI`; lines.forEach((t, i) => px.fillText(t, 256, 256 + size * (0.35 + (i - (lines.length - 1) / 2) * 0.92)));
  }
  if (st.kind === 'draw') { px.strokeStyle = px.fillStyle = '#fff'; px.lineWidth = 22; px.lineCap = px.lineJoin = 'round'; for (const s of st.strokes) { px.beginPath(); px.moveTo(s[0], s[1]); for (let i = 2; i < s.length; i += 2) px.lineTo(s[i], s[i + 1]); if (s.length === 2) px.lineTo(s[0] + 0.1, s[1]); px.stroke(); } }
}
const small = document.createElement('canvas'), sx = small.getContext('2d', { willReadFrequently: true });
function grey(n) { // brightness as light, 0..1, stretched from the darkest part to the brightest
  small.width = small.height = n; let src = pad, m = 512; sx.imageSmoothingQuality = 'high'; const mid = grey.mid ||= document.createElement('canvas');
  if (n === 128) { mid.width = mid.height = 256; mid.getContext('2d').drawImage(pad, 0, 0, 256, 256); src = mid; m = 256; }
  sx.drawImage(src, 0, 0, m, m, 0, 0, n, n); const d = sx.getImageData(0, 0, n, n).data, o = new Float64Array(n * n); 
  for (let i = 0; i < o.length; i++) { o[i] = 0.2126 * (d[i * 4] / 255) ** 2.2 + 0.7152 * (d[i * 4 + 1] / 255) ** 2.2 + 0.0722 * (d[i * 4 + 2] / 255) ** 2.2; }
  const q = Float64Array.from(o).sort(), lo = q[o.length * 0.01 | 0], hi = q[o.length * 0.997 | 0] || q.at(-1); // like auto-contrast on a camera
  if (hi - lo < 1e-3) return o.fill(1); for (let i = 0; i < o.length; i++) o[i] = Math.min(1, Math.max(0, (o[i] - lo) / (hi - lo))); return o;
}

// ---- asking for a tile ----
const worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));
let id = 0, solved = 0, timer; const waiting = new Map(); // solved: grid size of the last picture the worker solved
const full = () => $('#fine').checked ? 512 : 256;
function ask({ picture = true, n = full(), quick = false, warm = false } = {}) {
  if (n !== solved) picture = true; solved = n; document.documentElement.dataset.busy = ++id; if (!quick) $('#busy').classList.add('on');
  worker.postMessage({ id, n, quick, warm, floor: st.floor, picture: picture ? grey(n) : null, tile: { W: st.W, D: st.D, n: 1.49 } });
}
const later = (o, ms = 120) => { clearTimeout(timer); timer = setTimeout(() => ask(o), ms); };
let shown = 1, morph = null;
worker.onmessage = ({ data: r }) => {
  if (r.id !== id) return;
  if (r.h) { st.tile = r; $('#busy').classList.remove('on'); show(); $('#rel').textContent = `${BASE} to ${(BASE + r.hi - r.lo).toFixed(1)} mm`; $('#fit').textContent = '…'; document.documentElement.dataset.ready = id; }
  else { document.documentElement.dataset.done = id; st.heat = r; $('#fit').textContent = (Math.floor(r.fit * 1000) / 10).toFixed(1) + '%'; $('#hot').textContent = r.hot >= 5 ? 'This can start a fire' : 'Treat it like a magnifying glass';
    $('#hotS').textContent = r.hot < 1.5 ? 'This one is nearly flat, so it hardly gathers any light. Add a picture and that changes.' : `The hottest spot is about ${Math.round(r.hot)} times as strong as plain sunlight, roughly ${Math.round(r.where / 10)} cm from the tile. On the paper itself it reaches ${r.paper.toFixed(1)}. Never leave it in a sunny window, never look through it at the sun, and cover it when you put it down.`; }
};
// lumps: smooth random bumps about 4 mm across, height in thousandths of a mm
function lumpy(h, n) {
  if (!st.lumps) return h; const k = Math.max(4, Math.round(st.W / 2.5)), g = new Float32Array((k + 3) ** 2); let s = 7; for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; const a = s / 2147483647; s = (s * 16807) % 2147483647; g[i] = Math.sqrt(-2 * Math.log(a)) * Math.cos(6.2832 * s / 2147483647); }
  const o = new Float64Array(h.length), w = t => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6]; // cubic spline, so the lumps have no creases
  for (let j = 0; j < n; j++) { const y = (j + 0.5) / n * k, b = Math.min(k - 1, Math.floor(y)), wy = w(y - b); for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * k, a = Math.min(k - 1, Math.floor(x)), wx = w(x - a); let v = 0; for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) v += wx[p] * wy[q] * g[(b + q) * (k + 3) + a + p]; o[j * n + i] = h[j * n + i] + v * 2.1 * st.lumps / 1000; } }
  return o;
}
function show() { const t = st.tile; if (!t) return; S.surface(lumpy(t.h, t.n), t.n, t.tile.W); dirty = true; }

// ---- the page ----
const hints = { girl: 'Vermeer, about 1665. Dark backgrounds make a deep tile.', wave: 'Hokusai, about 1831. Fine foam is near the limit of what sunlight can show.', vincent: 'Van Gogh, 1887.', draw: 'Draw here with light. The tile changes as you go.', words: 'Short and bold works best.', photo: 'Your photo stays on this device. Faces against a dark background work best.' };
function labels() {
  const cm = v => v >= 100 ? (v / 10).toFixed(v % 10 ? 1 : 0) + ' cm' : Math.round(v) + ' mm';
  $('#WO').textContent = cm(st.W); $('#DO').textContent = cm(st.D); $('#KO').textContent = Math.round(100 - st.floor * 100) + '%'; $('#PO').textContent = st.lumps ? `${st.lumps / 1000} mm` : 'none';
  $('#blur').textContent = (SUN * st.D).toFixed(1) + ' mm'; $('#DS').textContent = `Closer is sharper, but needs steeper bumps. The sun blurs every point into a ${(SUN * st.D).toFixed(1)} mm dot.`;
  $('#gapO').textContent = cm(st.gap); const k = st.gap / st.D; $('#gapS').textContent = k < 0.35 ? 'Close to the paper, it looks like plain glass.' : k < 0.93 ? 'The picture is starting to gather.' : k < 1.07 ? 'In focus.' : 'Too far. The light crosses over and burns brighter.';
}
function setGap(mm) { st.gap = mm; $('#gap').value = mm / st.D * 100; labels(); dirty = true; }
function pick(k) {
  st.kind = k; for (const b of document.querySelectorAll('[data-k]')) b.setAttribute('aria-pressed', b.dataset.k === k); document.body.classList.toggle('drawing', k === 'draw');
  $('#text').hidden = k !== 'words'; $('#clear').hidden = k !== 'draw'; $('#say').textContent = hints[k]; paint(); ask();
}
for (const b of document.querySelectorAll('[data-k]')) b.onclick = () => b.dataset.k === 'photo' ? $('#file').click() : pick(b.dataset.k);
$('#file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { st.photo = await createImageBitmap(f); pick('photo'); } catch { $('#say').textContent = "That file isn't a picture this browser can open. Try a JPG or PNG."; } };
$('#text').oninput = e => { st.text = e.target.value; paint(); later({}, 250); };
$('#clear').onclick = () => { st.strokes = []; paint(); ask(); };
let pen = false; const at = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 512, (e.clientY - r.top) / r.height * 512]; };
let lastQuick = 0; const sketch = () => { paint(); if (performance.now() - lastQuick > 180) { lastQuick = performance.now(); ask({ n: 128, quick: true, warm: true }); } };
pad.onpointerdown = e => { if (st.kind !== 'draw') return; pen = true; pad.setPointerCapture(e.pointerId); st.strokes.push(at(e)); sketch(); };
pad.onpointermove = e => { if (pen) { st.strokes.at(-1).push(...at(e)); sketch(); } };
pad.onpointerup = pad.onpointercancel = () => { if (pen) { pen = false; paint(); later({}, 60); } };
$('#W').oninput = e => { const k = st.gap / st.D; st.W = +e.target.value; setGap(k * st.D); later({ picture: false }); };
$('#D').oninput = e => { const k = st.gap / st.D; st.D = +e.target.value; setGap(k * st.D); later({ picture: false }); };
$('#K').oninput = e => { st.floor = 1 - e.target.value / 100; labels(); later({}, 200); };
$('#P').oninput = e => { st.lumps = +e.target.value; labels(); show(); };
$('#gap').oninput = e => { slideTo = null; st.gap = e.target.value / 100 * st.D; labels(); dirty = true; };
$('#fine').onchange = () => ask();
let slideTo = null; $('#snap').onclick = () => { goal.turn = 0; turnLabel(); slideTo = st.D; };
const turnLabel = () => $('#turn').textContent = goal.turn ? 'Look at the picture' : 'Look at the bumps'; $('#turn').onclick = () => { goal.turn = goal.turn ? 0 : 1; turnLabel(); };
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); };
const ready = () => st.tile && st.tile.id === id && st.tile.n === full(); // not halfway through a new tile
const once = async f => { if (!ready()) { $('#busy').classList.add('on'); await new Promise(r => { const t = setInterval(() => { if (ready()) { clearInterval(t); r(); } }, 60); }); } f(st.tile); };
$('#stl').onclick = () => once(t => save(new Blob([stl(t.h, t.n, t.tile.W, BASE)], { type: 'model/stl' }), `caustic-tile-${t.tile.W}mm-paper-at-${t.tile.D}mm.stl`));
$('#png').onclick = () => once(async t => save(await heightmap(t.h, t.n), `caustic-tile-${t.tile.W}mm-wide-${(t.hi - t.lo).toFixed(2)}mm-black-to-white.png`));
let drag = null; const stage = $('#stage');
stage.onpointerdown = e => { drag = [e.clientX, e.clientY]; stage.setPointerCapture(e.pointerId); };
stage.onpointermove = e => { if (!drag) return; goal.az = Math.max(-1.1, Math.min(1.1, goal.az - (e.clientX - drag[0]) * 0.005)); goal.el = Math.max(-0.7, Math.min(0.7, goal.el + (e.clientY - drag[1]) * 0.004)); drag = [e.clientX, e.clientY]; };
stage.onpointerup = stage.onpointercancel = () => drag = null;
stage.onkeydown = e => { const k = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (k) { e.preventDefault(); goal.az = Math.max(-1.1, Math.min(1.1, goal.az + k[0])); goal.el = Math.max(-0.7, Math.min(0.7, goal.el + k[1])); } };

// ---- every frame ----
let dirty = true, W = 0, H = 0, expose = 1; const mix = (a, b, k) => a + (b - a) * k, ease = x => x * x * (3 - 2 * x);
function eye() { // front view swings round to between the paper and the tile
  const z = st.gap / st.W, tall = W / H < 1, k = ease(view.turn), d = (tall ? 15.5 : 11.5) * Math.max(1, 0.55 + z * 0.22) * view.dist, c = [0, 0, z * 0.42 * (1 - view.near)];
  const a = [c[0] + Math.sin(view.az) * Math.cos(view.el) * d, Math.sin(view.el) * d, c[2] + Math.cos(view.az) * Math.cos(view.el) * d];
  const spin = 2.2, dd = tall ? 4.4 : 3.3, b = [Math.sin(spin) * dd, 0.7, z + Math.cos(spin) * dd]; // the bumps
  if (k === 0) return { eye: a, at: c }; const az = mix(view.az, spin, k), r = mix(d, dd, k), cy = [0, -0.22 * k, mix(c[2], z, k)];
  return { eye: [Math.sin(az) * r, mix(a[1], b[1], k), Math.max(0.15, cy[2] + Math.cos(az) * r * mix(Math.cos(view.el), 1, k))], at: cy };
}
function size() { W = stage.clientWidth; H = stage.clientHeight; const wide = innerWidth > 820 && !window.film?.on; S.resize(W, H, Math.min(2, devicePixelRatio), wide ? [182, 10] : [0, 0]); dirty = true; }
addEventListener('resize', size);
function step(dt, t) {
  const k = still ? 1 : 1 - Math.exp(-dt * 5); let moving = false;
  for (const q in view) { const d = goal[q] - view[q]; if (Math.abs(d) > 1e-4) { view[q] += q === 'turn' ? Math.sign(d) * Math.min(Math.abs(d), still ? 1 : dt * 0.8) : d * k; moving = true; } }
  if (slideTo !== null) { const d = slideTo - st.gap; setGap(Math.abs(d) < 0.5 ? slideTo : st.gap + d * (still ? 1 : 1 - Math.exp(-dt * 3))); if (st.gap === slideTo) slideTo = null; }
  const want = st.tile ? 1.8 / Math.max(1.25, st.tile.bright) : 1; if (Math.abs(want - expose) > 1e-3) { expose += (want - expose) * k; moving = true; } S.U.uExpose.value = expose;
  if (!still) S.U.uTime.value = t; S.U.uRays.value = 0.026 / expose * (1 - ease(view.turn));
  if (!st.tile || (still && !moving && !dirty)) return; dirty = false;
  S.lens(mix(15, 32, ease(view.turn))); S.draw({ gap: st.gap, W: st.W, thick: BASE - st.tile.lo, view: eye() });
}
size(); labels(); pick('girl');
if (!still) { st.gap = 12; slideTo = st.D; labels(); }
window.film = { S, st, view, goal, step, pick, paint, ask, setGap, labels, show, grey, size, pad };
let then = 0; const loop = t => { if (!window.film.on) { step(Math.min(0.05, (t - then) / 1000), t / 1000); then = t; } requestAnimationFrame(loop); }; if (location.hash === '#film') window.film.on = true; else requestAnimationFrame(loop);

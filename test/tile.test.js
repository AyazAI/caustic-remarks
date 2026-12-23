// Checks the saved files with separate code that shares nothing with src/engine.js:
// read the STL back, check it is closed, fire random sunbeams through its triangles and see what lands on the paper.
import { plan2d, level, shape } from '../src/engine.js'; import { stl, heightmap } from '../src/files.js'; import { inflateSync } from 'zlib';
let bad = 0; const check = (ok, s) => { console.log(ok ? 'ok  ' : 'FAIL', s); if (!ok) bad++; };
let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const n = 256, scenes = {
  'letter F and a dot': (x, y) => (x > 0.25 && x < 0.38 && y > 0.15 && y < 0.85) || (x > 0.25 && x < 0.75 && y > 0.15 && y < 0.28) || (x > 0.25 && x < 0.6 && y > 0.45 && y < 0.57) || Math.hypot(x - 0.75, y - 0.75) < 0.07 ? 1 : 0,
  'soft blobs': (x, y) => 0.6 * Math.exp(-((x - 0.3) ** 2 + (y - 0.35) ** 2) / 0.02) + Math.exp(-((x - 0.7) ** 2 + (y - 0.6) ** 2) / 0.01) + 0.2 * x,
};
function read(buf, W) { // triangles, sorted into a grid of squares so a beam can find its triangle
  const d = new DataView(buf), count = d.getUint32(80, true), tri = [], edges = new Map(), G = 256, cells = Array.from({ length: G * G }, () => []); let volume = 0;
  const id = p => p.map(v => Math.round(v * 1e4)).join();
  for (let k = 0; k < count; k++) {
    const v = [0, 1, 2].map(i => [0, 1, 2].map(j => d.getFloat32(84 + 50 * k + 12 + 12 * i + 4 * j, true))), nr = [0, 1, 2].map(j => d.getFloat32(84 + 50 * k + 4 * j, true));
    for (let i = 0; i < 3; i++) { const e = id(v[i]) + '>' + id(v[(i + 1) % 3]); edges.set(e, (edges.get(e) || 0) + 1); }
    const [a, b, c] = v; volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    if (nr[2] > 0.05) { tri.push([v, nr]); const lo = i => Math.max(0, Math.floor(Math.min(a[i], b[i], c[i]) / W * G - 1e-6)), hi = i => Math.min(G - 1, Math.floor(Math.max(a[i], b[i], c[i]) / W * G + 1e-6)); for (let y = lo(1); y <= hi(1); y++) for (let x = lo(0); x <= hi(0); x++) cells[y * G + x].push(tri.length - 1); }
  }
  let open = 0; for (const [e, c] of edges) { const [p, q] = e.split('>'); if (c !== 1 || edges.get(q + '>' + p) !== 1) open++; }
  return { count, tri, cells, G, open, volume };
}
const cross = (d, N, eta) => { // Snell's law. N points the way the light is going
  const c = d[0] * N[0] + d[1] * N[1] + d[2] * N[2], k = 1 - eta * eta * (1 - c * c); if (k < 0) return null; const f = Math.sqrt(k) - eta * c; return d.map((v, i) => eta * v + f * N[i]);
};
function shine(m, W, D, mean, B, beams) { // B by B picture of the light, picture row 0 is y = 0 in the STL
  const out = new Float64Array(B * B); let lost = 0;
  for (let s = 0; s < beams; s++) {
    const r = Math.sqrt(rnd()) * 0.0093 / 2, a = rnd() * 6.283185, d = cross([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)], [0, 0, 1], 1 / 1.49), x0 = rnd() * W, y0 = rnd() * W; let hit = null, x = x0, y = y0, z = 5;
    for (let t = 0; t < 4; t++) { // walk the ray up to the bumpy surface
      x = x0 + d[0] / d[2] * z; y = y0 + d[1] / d[2] * z; const c = m.cells[Math.floor(y / W * m.G) * m.G + Math.floor(x / W * m.G)]; hit = null; if (!c) break;
      for (const i of c) { const [[p, q, w]] = m.tri[i], e = (u, v) => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]); if (e(p, q) >= -1e-5 && e(q, w) >= -1e-5 && e(w, p) >= -1e-5) { hit = m.tri[i]; break; } }
      if (!hit) break; const [[p], N] = hit; z = p[2] - (N[0] * (x - p[0]) + N[1] * (y - p[1])) / N[2];
    }
    const o = hit && cross(d, hit[1], 1.49); if (!o) { lost++; continue; }
    const drop = mean + D - z, u = Math.floor((x + o[0] / o[2] * drop) / W * B), v = Math.floor((y + o[1] / o[2] * drop) / W * B); if (u >= 0 && v >= 0 && u < B && v < B) out[v * B + u]++; else lost++;
  }
  return { out, lost: lost / beams };
}
const alike = (a, b) => { const N = a.length, m = x => x.reduce((s, v) => s + v, 0) / N, p = m(a), q = m(b); let s = 0, t = 0, u = 0; for (let i = 0; i < N; i++) { s += (a[i] - p) * (b[i] - q); t += (a[i] - p) ** 2; u += (b[i] - q) ** 2; } return s / Math.sqrt(t * u); };

// node test/tile.test.js [0 or 1]     one of the two pictures (both if left out)
for (const [name, f] of Object.entries(scenes).filter((_, i) => !process.argv[2] || i === +process.argv[2])) for (const [W, D] of [[100, 200], [60, 150], [150, 500]]) {
  const pic = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pic[j * n + i] = Math.min(1, f((i + 0.5) / n, (j + 0.5) / n));
  const light = level(pic, 0.05), h = shape(plan2d(light, n, 10).phi, n, { W, D, n: 1.49 }), file = stl(h, n, W, 4), m = read(file, W), B = 48; // squares of the paper to count beams in: about 400 beams each, so 5% noise
  let lo = Infinity, sum = 0; for (const v of h) { lo = Math.min(lo, v); sum += v; } const mean = 4 - lo + sum / h.length;
  // the wanted picture, blurred by firing the same sun at it
  const want = new Float64Array(B * B); for (let s = 0; s < 4000000; s++) { const i = Math.floor(rnd() * n), j = Math.floor(rnd() * n), r = Math.sqrt(rnd()) * 0.0093 / 2 * D / W, a = rnd() * 6.283185, u = Math.floor(((i + rnd()) / n + r * Math.cos(a)) * B), v = Math.floor(((j + rnd()) / n + r * Math.sin(a)) * B); if (u >= 0 && v >= 0 && u < B && v < B) want[v * B + u] += light[j * n + i]; }
  const { out, lost } = shine(m, W, D, mean, B, 1000000), r = alike(out, want), flip = (g) => alike(out.map((_, k) => out[g(k % B, k / B | 0)]), want), mirrored = Math.max(flip((x, y) => y * B + B - 1 - x), flip((x, y) => (B - 1 - y) * B + x));
  check(m.open === 0 && m.volume > 4 * W * W, `${name}, ${W} mm tile: closed solid, ${m.count} triangles, ${(m.volume / 1000).toFixed(0)} cubic cm`);
  check(r > 0.985 && mirrored < r - 0.1, `${name}, ${W} mm tile, paper at ${D} mm: light through the STL matches the picture ${r.toFixed(3)} (mirrored ${mirrored.toFixed(2)}, light lost ${(lost * 100).toFixed(1)}%)`);
  if (W === 100) { // the height map holds the same surface
    const b = Buffer.from(await (await heightmap(h, n)).arrayBuffer()), at = b.indexOf('IDAT'), z = inflateSync(b.subarray(at + 4, at + 4 + b.readUInt32BE(at - 4))); let worst = 0, hi = -Infinity; for (const v of h) hi = Math.max(hi, v);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(z.readUInt16BE((n - 1 - j) * (2 * n + 1) + 1 + 2 * i) / 65535 * (hi - lo) + lo - h[j * n + i])); check(worst < 0.001, `${name}: height map is within ${(worst * 1000).toFixed(2)} thousandths of a mm`);
  }
}
process.exit(bad ? 1 : 0);

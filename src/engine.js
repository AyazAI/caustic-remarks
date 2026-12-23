// Works out the bumpy surface. No drawing in here, so it runs in a worker, in the page and in node.
// Lengths inside solve() are in tile widths. Everything else is in millimetres.

const SMOOTH = 3; // enough that no two rays cross before the paper
export const SUN = 0.00930; // how wide the sun looks, in radians (about half a degree)

// ---- cosine transform, for solving Poisson's equation with walls ----
function fftPlan(n) {
  const rev = new Uint32Array(n), bits = Math.log2(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let s = 1; s < n; s <<= 1) {
      const step = n / (2 * s);
      for (let k = 0; k < s; k++) {
        const c = cos[k * step], w = -sin[k * step];
        for (let i = k; i < n; i += 2 * s) { const j = i + s, a = re[j] * c - im[j] * w, b = re[j] * w + im[j] * c; re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b; }
      }
    }
  };
}
function dctPlan(n) {
  const fft = fftPlan(n), re = new Float64Array(n), im = new Float64Array(n), c = new Float64Array(n), s = new Float64Array(n);
  for (let k = 0; k < n; k++) { c[k] = Math.cos(Math.PI * k / (2 * n)); s[k] = Math.sin(Math.PI * k / (2 * n)); }
  // two real rows at a time, packed as one complex row
  const forward = (A, a, b, st) => {
    for (let i = 0; i < n / 2; i++) { re[i] = A[a + 2 * i * st]; im[i] = A[b + 2 * i * st]; re[n - 1 - i] = A[a + (2 * i + 1) * st]; im[n - 1 - i] = A[b + (2 * i + 1) * st]; }
    fft(re, im);
    for (let k = 0; k < n; k++) {
      const m = (n - k) % n, xr = (re[k] + re[m]) / 2, xi = (im[k] - im[m]) / 2, yr = (im[k] + im[m]) / 2, yi = (re[m] - re[k]) / 2;
      A[a + k * st] = xr * c[k] + xi * s[k]; A[b + k * st] = yr * c[k] + yi * s[k];
    }
  };
  const inverse = (A, a, b, st) => {
    for (let k = 0; k < n; k++) {
      const m = n - k, x0 = A[a + k * st], y0 = A[b + k * st], x1 = k ? A[a + m * st] : 0, y1 = k ? A[b + m * st] : 0;
      const xr = x0 * c[k] + x1 * s[k], xi = x0 * s[k] - x1 * c[k], yr = y0 * c[k] + y1 * s[k], yi = y0 * s[k] - y1 * c[k];
      re[k] = xr - yi; im[k] = -(xi + yr); // conjugated, so the forward transform runs backwards
    }
    fft(re, im);
    for (let i = 0; i < n / 2; i++) { A[a + 2 * i * st] = re[i] / n; A[b + 2 * i * st] = -im[i] / n; A[a + (2 * i + 1) * st] = re[n - 1 - i] / n; A[b + (2 * i + 1) * st] = -im[n - 1 - i] / n; }
  };
  const all = f => A => { for (let j = 0; j < n; j += 2) f(A, j * n, (j + 1) * n, 1); for (let i = 0; i < n; i += 2) f(A, i, i + 1, n); };
  return { forward: all(forward), inverse: all(inverse) };
}
const plans = {};
const plan = n => plans[n] ||= dctPlan(n);
// solves -laplacian(u) = f on an n by n grid of cells of size 1/n, no flow through the walls
export function poisson(f, n) {
  const p = plan(n); p.forward(f);
  const l = new Float64Array(n); for (let k = 0; k < n; k++) l[k] = 2 * n * n * (1 - Math.cos(Math.PI * k / n));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) f[j * n + i] = i + j ? f[j * n + i] / (l[i] + l[j]) : 0;
  p.inverse(f); return f;
}

// ---- optimal transport: move the light as little as possible ----
// Back-and-forth method of Jacobs and Leger (2020).
function cTransform(phi, out, n) { // out(y) = min over x of |x-y|^2/2 - phi(x), one axis at a time
  const v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n), tmp = new Float64Array(n * n), h2 = 1 / (2 * n * n);
  const line = (src, a, st, sign, dst) => {
    for (let q = 0; q < n; q++) g[q] = sign * src[a + q * st];
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s; const gq = g[q] / h2 + q * q;
      while ((s = (gq - g[v[k]] / h2 - v[k] * v[k]) / (2 * (q - v[k]))) <= z[k]) k--;
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; dst[a + q * st] = (q - v[k]) ** 2 * h2 + g[v[k]]; }
  };
  for (let j = 0; j < n; j++) line(phi, j * n, 1, -1, tmp);
  for (let i = 0; i < n; i++) line(tmp, i, n, 1, out);
}
// where each corner of the grid is sent by x - grad(phi), in cells
function corners(phi, n, X, Y) {
  const m = n + 1, at = (i, j) => phi[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const a = at(i - 1, j - 1), b = at(i, j - 1), c = at(i - 1, j), d = at(i, j), k = n * n / 2;
    X[j * m + i] = Math.min(n, Math.max(0, i - (b + d - a - c) * k)); Y[j * m + i] = Math.min(n, Math.max(0, j - (c + d - a - b) * k));
  }
}
// carries the light in `mass` along the map and adds it up where it lands
export function carry(X, Y, n, mass, out, size = n) {
  out.fill(0); const m = n + 1, scale = size / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const w = mass ? mass[j * n + i] : 1, a = j * m + i, x0 = X[a], x1 = X[a + 1], x2 = X[a + m], x3 = X[a + m + 1], y0 = Y[a], y1 = Y[a + 1], y2 = Y[a + m], y3 = Y[a + m + 1];
    const nu = Math.min(24, 1 + Math.ceil(scale * 1.5 * Math.max(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x3 - x2, y3 - y2)))), nv = Math.min(24, 1 + Math.ceil(scale * 1.5 * Math.max(Math.hypot(x2 - x0, y2 - y0), Math.hypot(x3 - x1, y3 - y1))));
    const each = w / (nu * nv);
    for (let q = 0; q < nv; q++) { const v = (q + 0.5) / nv; for (let p = 0; p < nu; p++) {
      const u = (p + 0.5) / nu, x = ((x0 * (1 - u) + x1 * u) * (1 - v) + (x2 * (1 - u) + x3 * u) * v) * scale - 0.5, y = ((y0 * (1 - u) + y1 * u) * (1 - v) + (y2 * (1 - u) + y3 * u) * v) * scale - 0.5;
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      if (ix < -1 || iy < -1 || ix >= size || iy >= size) continue;
      const xa = Math.max(0, ix), xb = Math.min(size - 1, ix + 1), ya = Math.max(0, iy) * size, yb = Math.min(size - 1, iy + 1) * size;
      out[ya + xa] += each * (1 - fx) * (1 - fy); out[ya + xb] += each * fx * (1 - fy); out[yb + xa] += each * (1 - fx) * fy; out[yb + xb] += each * fx * fy;
    } }
  }
}
// f: wanted light, n by n, average 1. Returns phi, with the light from tile point x landing at x - grad(phi).
export function transport(f, n, steps = 30, start, tell) {
  const N = n * n, phi = start ? Float64Array.from(start) : new Float64Array(N), psi = new Float64Array(N), X = new Float64Array((n + 1) ** 2), Y = X.slice(), rho = new Float64Array(N);
  let top = 1; for (const v of f) if (v > top) top = v;
  let sigma = 2 / top, last = Infinity, err = 0;
  const half = (from, to, want, mass) => { // improves `to`, which lives where `want` lives
    cTransform(to, from, n); corners(from, n, X, Y); carry(X, Y, n, mass, rho);
    let e = 0; for (let i = 0; i < N; i++) { rho[i] = (want ? want[i] : 1) - rho[i]; e += Math.abs(rho[i]); }
    poisson(rho, n); for (let i = 0; i < N; i++) to[i] += sigma * rho[i]; return e / N;
  };
  const best = new Float64Array(N); let low = Infinity;
  for (let k = 0; k < steps; k++) {
    half(psi, phi, null, f); cTransform(phi, psi, n); err = half(phi, psi, f, null); cTransform(psi, phi, n);
    if (err > last) sigma *= 0.6; else sigma *= 1.1; last = err; tell?.(k, err, sigma);
    if (err < low) { low = err; best.set(phi); }
  }
  return { phi: best, err: low };
}

const half = (f, n) => { const m = n / 2, o = new Float64Array(m * m); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const a = 2 * j * n + 2 * i; o[j * m + i] = (f[a] + f[a + 1] + f[a + n] + f[a + n + 1]) / 4; } return o; };
export function resize(f, n, m) { // smooth resampling of cell values, n to m
  const o = new Float64Array(m * m), k = n / m, w = i => { const x = Math.min(n - 1, Math.max(0, (i + 0.5) * k - 0.5)), a = Math.min(n - 2, Math.floor(x)); return [a, x - a]; };
  for (let j = 0; j < m; j++) { const [y, v] = w(j); for (let i = 0; i < m; i++) { const [x, u] = w(i), a = y * n + x; o[j * m + i] = (f[a] * (1 - u) + f[a + 1] * u) * (1 - v) + (f[a + n] * (1 - u) + f[a + n + 1] * u) * v; } }
  return o;
}
export function level(f, floor) { // picture 0..1 to wanted light: a little everywhere, average 1
  let s = 0; const o = new Float64Array(f.length); for (let i = 0; i < f.length; i++) s += o[i] = floor + (1 - floor) * f[i]; s = f.length / s; for (let i = 0; i < f.length; i++) o[i] *= s; return o;
}
// coarse to fine. from = { phi, n } of a similar picture makes it quicker
export function plan2d(f, n, steps = 12, from) {
  const pyramid = [[f, n]]; while (pyramid.at(-1)[1] > 32) { const [g, m] = pyramid.at(-1); pyramid.push([half(g, m), m / 2]); }
  const log = []; let phi = from && resize(from.phi, from.n, pyramid.at(-1)[1]), err, m0 = pyramid.at(-1)[1];
  for (const [g, m] of pyramid.reverse()) { if (phi) phi = resize(phi, m0, m); ({ phi, err } = transport(g, m, m <= 64 ? steps * 5 : m <= 128 ? steps * 2 : steps, phi)); log.push(m + ':' + err.toFixed(3)); m0 = m; }
  return { phi, n, err, log };
}

// ---- the lens. tile: { W: width mm, D: gap from bumpy side to paper mm, n: how strongly the plastic bends light } ----
// Light comes straight in through the flat side and leaves through the bumpy side, where Snell's law bends it.
export function bend(px, py, n) { // slope of the surface -> sideways travel per mm of drop. null if the light is trapped inside
  const c = 1 / Math.hypot(1, px, py), k = 1 - n * n * (1 - c * c); if (k <= 0) return null;
  const g = (Math.sqrt(k) - n * c) * c, tz = n + g; return [-px * g / tz, -py * g / tz];
}
export function land(h, n, tile, D = tile.D, X = new Float64Array((n + 1) ** 2), Y = X.slice()) { // where the light through each corner lands, in cells
  const m = n + 1, cell = tile.W / n, at = (i, j) => h[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]; let trapped = 0;
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const a = at(i - 1, j - 1), b = at(i, j - 1), c = at(i - 1, j), d = at(i, j), t = bend((b + d - a - c) / (2 * cell), (c + d - a - b) / (2 * cell), tile.n) || (trapped++, [0, 0]), gap = D - (a + b + c + d) / 4;
    X[j * m + i] = i + t[0] * gap / cell; Y[j * m + i] = j + t[1] * gap / cell;
  }
  return { X, Y, trapped };
}
function smooth(h, n, times) { // rubs out steps one cell wide, which are far smaller than the blur from the sun
  const t = new Float64Array(n * n); for (let k = 0; k < times; k++) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) t[j * n + i] = (h[j * n + Math.max(0, i - 1)] + 2 * h[j * n + i] + h[j * n + Math.min(n - 1, i + 1)]) / 4;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = (t[Math.max(0, j - 1) * n + i] + 2 * t[j * n + i] + t[Math.min(n - 1, j + 1) * n + i]) / 4;
  }
}
export function shape(phi, n, tile, rounds = 3) { // height of the bumpy side in mm, average 0
  const { W, D } = tile, N = n * n, m = n + 1, cell = W / n, k = 1 / (D * (tile.n - 1)), h = Float64Array.from(phi, v => -v * W * W * k), X = new Float64Array(m * m), Y = X.slice();
  const centre = () => { let s = 0; for (const v of h) s += v; s /= N; for (let i = 0; i < N; i++) h[i] -= s; }; centre();
  corners(phi, n, X, Y); smooth(h, n, SMOOTH);
  for (let r = 0; r < rounds; r++) { // the simple formula is for shallow bumps. Trace the light properly and fix what is left over
    const L = land(h, n, tile), div = new Float64Array(N);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * m + i, e = q => [X[q] - L.X[q], Y[q] - L.Y[q]], p0 = e(a), p1 = e(a + 1), p2 = e(a + m), p3 = e(a + m + 1), L0 = i ? 1 : 0, R0 = i < n - 1 ? 1 : 0, T0 = j ? 1 : 0, B0 = j < n - 1 ? 1 : 0;
      div[j * n + i] = -(R0 * (p1[0] + p3[0]) - L0 * (p0[0] + p2[0]) + B0 * (p2[1] + p3[1]) - T0 * (p0[1] + p1[1])) / 2 * n;
    }
    poisson(div, n); smooth(div, n, SMOOTH); for (let i = 0; i < N; i++) h[i] += div[i] * cell * W * k; centre();
  }
  return h;
}
export function blurDisc(img, n, r) { // the sun is a disc, so every spot of light is one too. r in cells
  const R = Math.ceil(r), out = new Float64Array(n * n); let area = 0; const rows = [];
  for (let y = -R; y <= R; y++) { const w = r * r > y * y ? Math.sqrt(r * r - y * y) : 0; rows.push([y, w]); area += 2 * w; }
  const P = new Float64Array(n + 1), get = x => { x = Math.min(n, Math.max(0, x)); const i = Math.min(n - 1, Math.floor(x)); return P[i] + (P[i + 1] - P[i]) * (x - i); };
  if (r < 0.6) return Float64Array.from(img);
  for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) P[i + 1] = P[i] + img[j * n + i]; for (const [y, w] of rows) { const q = j + y; if (q < 0 || q >= n || !w) continue; for (let i = 0; i < n; i++) out[q * n + i] += (get(i + 0.5 + w) - get(i + 0.5 - w)) / area; } }
  return out;
}
export function sunlit(h, n, tile, D, size = n) { // light on the paper, 1 = plain sunlight, before reflections
  const { X, Y } = land(h, n, tile, D), out = new Float64Array(size * size); carry(X, Y, n, null, out, size); const k = (size / n) ** 2; for (let i = 0; i < out.length; i++) out[i] *= k;
  return blurDisc(out, size, SUN * D / 2 / tile.W * size);
}
export function range(h) { let a = Infinity, b = -Infinity; for (const v of h) { if (v < a) a = v; if (v > b) b = v; } return [a, b]; }
export function match(a, b) { let ma = 0, mb = 0; const N = a.length; for (let i = 0; i < N; i++) { ma += a[i]; mb += b[i]; } ma /= N; mb /= N; let s = 0, p = 0, q = 0; for (let i = 0; i < N; i++) { s += (a[i] - ma) * (b[i] - mb); p += (a[i] - ma) ** 2; q += (b[i] - mb) ** 2; } return s / Math.sqrt(p * q); }

// The files for making the tile. All sizes in millimetres.

// A closed solid with the flat side on the bed and the bumps up. In use you turn it over. That is why the picture's top edge is at y = 0 here.
export function stl(h, n, W, base) { // h: bump height on n by n cells, picture row 0 at the top. base: thinnest part of the tile
  const m = n + 1, cell = W / n; let lo = Infinity; for (const v of h) if (v < lo) lo = v;
  const at = (i, j) => h[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))], Z = new Float32Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) Z[j * m + i] = base - lo + (at(i - 1, j - 1) + at(i, j - 1) + at(i - 1, j) + at(i, j)) / 4;
  const count = 2 * n * n + 2 * n * n + 8 * n, buf = new ArrayBuffer(84 + 50 * count), d = new DataView(buf); let o = 84;
  new Uint8Array(buf).set(new TextEncoder().encode('Caustic Remarks tile, millimetres, bumpy side up')); d.setUint32(80, count, true);
  const put = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1;
    for (const v of [x / l, y / l, z / l, ...a, ...b, ...c]) { d.setFloat32(o, v, true); o += 4; } o += 2;
  };
  // turning the tile over about the x axis keeps x and sends picture-down to +y, so nothing is mirrored
  const top = (i, j) => [i * cell, j * cell, Z[j * m + i]], bed = (i, j) => [i * cell, j * cell, 0];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { put(top(i, j), top(i + 1, j), top(i + 1, j + 1)); put(top(i, j), top(i + 1, j + 1), top(i, j + 1)); put(bed(i, j), bed(i + 1, j + 1), bed(i + 1, j)); put(bed(i, j), bed(i, j + 1), bed(i + 1, j + 1)); }
  for (let i = 0; i < n; i++) for (const [a, b] of [[[i, 0], [i + 1, 0]], [[i + 1, n], [i, n]], [[0, i + 1], [0, i]], [[n, i], [n, i + 1]]]) { put(bed(...a), bed(...b), top(...b)); put(bed(...a), top(...b), top(...a)); }
  return buf;
}

// 16-bit grey picture of the same surface, for CNC software: white is the highest bump
export async function heightmap(h, n) {
  let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const raw = new Uint8Array(n * (2 * n + 1)); let o = 0;
  for (let j = 0; j < n; j++) { raw[o++] = 0; for (let i = 0; i < n; i++) { const v = Math.round((h[(n - 1 - j) * n + i] - lo) / (hi - lo) * 65535); raw[o++] = v >> 8; raw[o++] = v & 255; } } // bumpy side up, +y at the top like the STL
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const crc = b => { let c = -1; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, b) => { const a = new Uint8Array(12 + b.length), d = new DataView(a.buffer); d.setUint32(0, b.length); a.set(new TextEncoder().encode(t), 4); a.set(b, 8); d.setUint32(8 + b.length, crc(a.subarray(4, 8 + b.length))); return a; };
  const head = new Uint8Array(13), d = new DataView(head.buffer); d.setUint32(0, n); d.setUint32(4, n); head.set([16, 0, 0, 0, 0], 8);
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))], { type: 'image/png' });
}

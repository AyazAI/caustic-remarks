// Does the slow sums away from the page, so the light keeps moving.
import { plan2d, level, shape, sunlit, range, blurDisc, match, resize, SUN } from './engine.js';
let last, target, todo; // todo: the newest picture not solved yet
const wait = () => new Promise(r => setTimeout(r)); let newest = 0;
onmessage = async ({ data: q }) => {
  newest = q.id; if (q.picture) todo = q; await wait(); if (q.id !== newest) return; // a newer request is already here
  const { n, tile } = q;
  if (todo) { // solve again only when the picture changed
    target = level(todo.picture, todo.floor); last = plan2d(target, n, n < 256 ? 6 : 10, todo.warm ? last : null); todo = null;
  }
  const h = shape(last.phi, n, tile), [lo, hi] = range(h), sorted = Float64Array.from(blurDisc(target, n, SUN * tile.D / 2 / tile.W * n)).sort();
  postMessage({ id: q.id, h, n, lo, hi, bright: sorted[Math.floor(n * n * 0.985)], tile });
  if (q.quick) return;
  // where is the light at its hottest, on the paper and past it?
  const m = Math.min(n, 256), hm = m === n ? h : resize(h, n, m), want = m === n ? target : resize(target, n, m); let hot = 0, where = 0, paper = 0, fit = 0;
  for (const k of [1, 1.15, 1.3, 1.5, 1.75, 2, 2.4, 3, 4, 5.5, 8]) {
    await wait(); if (q.id !== newest) return; const s = sunlit(hm, m, tile, tile.D * k), top = range(s)[1];
    if (k === 1) { paper = top; fit = match(s, blurDisc(want, m, SUN * tile.D / 2 / tile.W * m)); } if (top > hot) { hot = top; where = tile.D * k; }
  }
  postMessage({ id: q.id, hot, where, paper, fit });
};

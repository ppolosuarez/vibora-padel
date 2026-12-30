// Torneo inventado, para probar el juego. Empareja a jugadores vecinos en el ranking.
import { recomputeTour, power } from './engine.js';

function playSets(rng, pa) {
  const sets = []; let a = 0, b = 0;
  while (a < 2 && b < 2) {
    const wa = rng() < pa, q = Math.abs(pa - 0.5), r = rng();
    const s = r < 0.05 + q * 0.12 ? [6, 0] : r < 0.7 + q * 0.2 ? [6, 1 + Math.floor(rng() * 4)] : r < 0.85 ? [7, 5] : [7, 6];
    sets.push(wa ? s : [s[1], s[0]]); wa ? a++ : b++;
  }
  return { sets, w: a > b ? 'a' : 'b' };
}
const seeds = (n) => { let s = [0]; while (s.length < n) { const m = s.length * 2; s = s.flatMap((x) => [x, m - 1 - x]); } return s; };

export function simulateTour(W, tid, rng) {
  const t = W.tours[tid], list = {}; let k = 0;
  for (const g of ['M', 'F']) {
    const ps = Object.values(W.players).filter((p) => p.g === g && p.st === 'ok').sort((a, b) => b.pts - a.pts).slice(0, 72);
    const pairs = [];
    for (let i = 0; i + 1 < ps.length && pairs.length < 32; i += 2) pairs.push([ps[i].id, ps[i + 1].id]);
    const pow = (x) => x.reduce((s, id) => s + power(W.players[id]), 0);
    let alive = seeds(32).map((i) => pairs[i]);
    for (let round = 16; round >= 1; round /= 2) {
      const next = [];
      for (let i = 0; i < alive.length; i += 2) {
        const [a, b] = [alive[i], alive[i + 1]], x = Math.pow(pow(a), 0.8), y = Math.pow(pow(b), 0.8);
        const id = 's' + k++, r = playSets(rng, x / (x + y)), st = rng() < 0.015 ? 'retired' : 'finished';
        list[id] = { id, g, round, a, b, sets: r.sets, w: r.w, st, at: t.start };
        next.push(r.w === 'a' ? a : b);
      }
      alive = next;
    }
  }
  const doc = { list }; t.sim = true; recomputeTour(W, tid, doc);
  return doc;
}
export function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

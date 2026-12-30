// Demo sin servidor: mismo motor y misma interfaz, con rivales automáticos y resultados simulados.
import * as E from '../shared/engine.js';
import { handle } from '../shared/api.js';
import { simulateTour, mulberry } from '../shared/sim.js';
import { start } from '../public/app.js';

const DAY = 864e5, KEY = 'vb_demo2', BOTS = [['marta', 'Marta'], ['dani', 'Dani'], ['inaki', 'Iñaki'], ['lucho', 'Lucho'], ['carol', 'Carol']];
let S; // { now, docs, full }
let rng = mulberry(20270215);
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* sin sitio: la partida dura lo que la pestaña */ } };
const store = {
  get: async (k) => copy(S.docs[k]) ?? null,
  async tx(keys, fn) { const d = Object.fromEntries(keys.map((k) => [k, copy(S.docs[k]) ?? null])); const r = await fn(d); for (const k of keys) d[k] === null ? delete S.docs[k] : (S.docs[k] = copy(d[k])); save(); return copy(r); },
};

function bot(L, W, uid, now) {
  const m = L.managers[uid], val = (id) => W.players[id].price, tryDo = (a, b) => { try { E.actions[a](L, W, uid, b, now); } catch (e) { if (!(e instanceof E.GameError)) throw e; } };
  for (const o of L.offers.filter((x) => x.to === uid)) tryDo('answer', { id: o.id, yes: o.amt >= val(o.pid) * (o.from === 'market' ? 0.97 : 1.15) });
  let sq = E.squad(L, uid).sort((a, b) => val(b) - val(a));
  if (sq.length >= 9 && !L.sales[sq.at(-1)]) tryDo('sell', { pid: sq.at(-1), ask: Math.round(val(sq.at(-1)) * 1.03) });
  const worst = val(sq[Math.min(5, sq.length - 1)] ?? L.market.list[0]);
  let wish = [...L.market.list, ...Object.keys(L.sales).filter((id) => L.sales[id].uid !== uid && L.sales[id].ask < val(id) * 1.1)].filter((id) => val(id) > worst * 0.9 && !L.market.bids[id]?.[uid]).sort(() => rng() - 0.5).slice(0, 2);
  if (sq.length < 9) for (const pid of wish) { const amt = Math.round(Math.max(val(pid), L.sales[pid]?.ask || 0) * (1 + rng() * 0.12) / 1000) * 1000; if (amt < m.cash * 0.8) tryDo('bid', { pid, amt }); }
  const pick = (g) => { const r = sq.filter((id) => L.owned[id]?.uid === uid && W.players[id].g === g).slice(0, 3); return [...r, null, null, null].slice(0, 3); };
  const lu = { M: pick('M'), F: pick('F') }; tryDo('lineup', { ...lu, cap: [...lu.M, ...lu.F].filter(Boolean).sort((a, b) => val(b) - val(a))[0] });
}
// Avanza el reloj hasta `to`, parando en cada cierre de mercado
function run(to, auto) {
  const W = S.docs.world, L = S.docs['league:demo'];
  while (S.now < to) {
    S.now = Math.min(to, E.nextClose(S.now) + 6e4);
    for (const t of E.toursByDate(W)) if (S.now >= t.lock && !t.closedAt) {
      S.full[t.id] ||= copy(simulateTour(W, t.id, rng).list);
      const k = Math.floor((S.now - t.lock) / DAY), doc = { list: Object.fromEntries(Object.entries(S.full[t.id]).filter(([, m]) => m.round >= 16 / 2 ** k)) };
      E.recomputeTour(W, t.id, doc); S.docs['matches:' + t.id] = copy(doc);
    }
    E.worldAdvance(W, S.now); E.advance(L, W, S.now, rng);
    for (const [u] of BOTS) bot(L, W, u, S.now);
    if (auto) bot(L, W, 'tu', S.now);
  }
}
function fresh() {
  rng = mulberry(20270215);
  const t0 = E.madrid(2027, 2, 1, 12), W = E.newWorld(t0);
  const L = E.newLeague({ id: 'demo', code: 'DEMO27', name: 'Los del club', uid: 'tu', userName: 'Tú' }, W, t0, rng);
  for (const [u, n] of BOTS) E.join(L, W, u, n, t0, rng);
  S = { now: t0, full: {}, docs: { world: W, 'league:demo': L, 'user:tu': { uid: 'tu', name: 'Tú', leagues: [{ id: 'demo', name: 'Los del club' }] } } };
  run(E.madrid(2027, 3, 7, 21), true);
  // Dejo a tu peor jugador en venta para que tengas una oferta que contestar
  const mine = E.squad(L, 'tu').sort((a, b) => W.players[a].price - W.players[b].price); if (!L.sales[mine[0]]) E.actions.sell(L, W, 'tu', { pid: mine[0], ask: 30e6 }, S.now);
  L.market.bids = Object.fromEntries(Object.entries(L.market.bids).map(([k, v]) => { delete v.tu; return [k, v]; }));
  run(E.madrid(2027, 3, 8, 21));
  S = copy(S); save();
}
const api = (path, body) => handle({ store, uid: 'tu', method: body ? 'POST' : 'GET', path, body, now: S.now, rng });

try { S = JSON.parse(localStorage.getItem(KEY)); if (S) rng = mulberry(S.now | 0); } catch { S = null; }
if (!S?.docs?.world) fresh();
start({
  api, demo: true,
  banner: (W) => `<div class="demo"><span class="grow"><b>Demo, ${new Date(W.now).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' })} de 2027.</b> Resultados y rivales simulados.</span><span class="row"><button class="btn" data-demo="day">Pasar un día</button><button class="btn" data-demo="tour">Jugar el torneo entero</button></span></div>`,
  async onDemo(what) {
    const W = S.docs.world;
    if (what === 'reset') { fresh(); return 'Partida nueva.'; }
    if (what === 'day') { run(E.nextClose(S.now) + 6e4); save(); return; }
    const t = E.toursByDate(W).find((x) => !x.closedAt); if (!t) return 'La temporada ha terminado. Puedes empezar de cero en el menú.';
    run(t.endAt + 36e5); save();
    return `${t.name} terminado: has hecho ${E.scoreLineup(W, t.id, S.docs['league:demo'].snaps[t.id]?.tu).total} puntos.`;
  },
});

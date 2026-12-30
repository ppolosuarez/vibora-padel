import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../shared/engine.js';
import { simulateTour, mulberry } from '../shared/sim.js';

const T0 = Date.UTC(2027, 1, 1, 10), DAY = 864e5, uids = ['ana', 'leo', 'eva', 'raul'];
function setup(seed = 1) {
  const rng = mulberry(seed), W = E.newWorld(T0), L = E.newLeague({ id: 'l1', code: 'AAAAAA', name: 'Prueba', uid: 'ana', userName: 'Ana' }, W, T0, rng);
  for (const u of uids.slice(1)) E.join(L, W, u, u, T0, rng);
  return { W, L, rng };
}
const money = (L) => Object.values(L.managers).reduce((s, m) => s + m.cash, 0);

test('hay 200 jugadores, 24 torneos y el nº 1 ronda los 45 M', () => {
  const { W } = setup();
  assert.equal(Object.values(W.players).filter((p) => p.g === 'M').length, 100);
  assert.equal(Object.values(W.players).filter((p) => p.g === 'F').length, 100);
  assert.equal(Object.keys(W.tours).length, 24);
  const a = W.players['arturo-coello'].price; assert.ok(a > 44e6 && a < 46e6);
  assert.equal(E.basePrice({ pts: 5000, g: 'M' }), E.basePrice({ pts: 5000, g: 'F' }));
});
test('todos empiezan con 100 M entre equipo y caja, 3+3 y sin repetir jugadores', () => {
  const { W, L } = setup();
  for (const u of uids) {
    assert.equal(L.managers[u].cash + E.teamValue(L, W, u), 100e6);
    assert.ok(Math.abs(E.teamValue(L, W, u) - E.RULES.teamValue) < 3e6);
    assert.equal(E.squad(L, u).length, 6);
  }
  assert.equal(Object.keys(L.owned).length, 24);
});
test('el mercado cierra a las 20:00 de Madrid, también con cambio de hora', () => {
  assert.equal(new Date(E.nextClose(Date.UTC(2027, 0, 10, 12))).toISOString(), '2027-01-10T19:00:00.000Z');
  assert.equal(new Date(E.nextClose(Date.UTC(2027, 2, 27, 19, 30))).toISOString(), '2027-03-28T18:00:00.000Z');
});
test('gana la puja más alta; el dinero cuadra', () => {
  const { W, L, rng } = setup(); const pid = L.market.list[5], p = W.players[pid].price, before = money(L);
  assert.throws(() => E.actions.bid(L, W, 'ana', { pid, amt: p - 1 }, T0), /mínima/);
  E.actions.bid(L, W, 'ana', { pid, amt: p }, T0); E.actions.bid(L, W, 'leo', { pid, amt: p + 1000 }, T0 + 1);
  E.advance(L, W, L.market.closeAt, rng);
  assert.equal(L.owned[pid].uid, 'leo'); assert.equal(money(L), before - p - 1000);
});
test('no se puede pujar por más dinero del que hay sumando todas las pujas', () => {
  const { W, L } = setup(); const [a, b] = L.market.list;
  L.managers.ana.cash = W.players[a].price + W.players[b].price - 1;
  E.actions.bid(L, W, 'ana', { pid: a, amt: W.players[a].price }, T0);
  assert.throws(() => E.actions.bid(L, W, 'ana', { pid: b, amt: W.players[b].price }, T0), /No te llega/);
});
test('venta: puja de rival u oferta del mercado', () => {
  const { W, L, rng } = setup(); const [x, y] = E.squad(L, 'ana'), before = money(L);
  E.actions.sell(L, W, 'ana', { pid: x, ask: 12e6 }, T0); E.actions.sell(L, W, 'ana', { pid: y, ask: 40e6 }, T0);
  E.actions.bid(L, W, 'eva', { pid: x, amt: 13e6 }, T0);
  const cash = L.managers.ana.cash; E.advance(L, W, L.market.closeAt, rng);
  assert.equal(L.owned[x].uid, 'eva'); assert.equal(L.managers.ana.cash, cash + 13e6); assert.equal(money(L), before);
  assert.ok(!Object.values(L.managers.ana.lineup).flat().includes(x));
  const o = L.offers.find((q) => q.pid === y && q.from === 'market'); assert.ok(o);
  E.actions.answer(L, W, 'ana', { id: o.id, yes: true }, T0 + DAY); assert.ok(!L.owned[y]);
});
test('clausulazo: escudo de 7 días, bloqueo en torneo y pago al dueño', () => {
  const { W, L } = setup(); const pid = E.squad(L, 'leo')[0]; L.managers.ana.cash = 200e6;
  assert.throws(() => E.actions.clause(L, W, 'ana', { pid }, T0 + DAY), /protegido/);
  assert.throws(() => E.actions.clause(L, W, 'ana', { pid }, W.tours.abudhabi.lock + 1), /clausulazos/);
  const amt = E.clauseOf(L, W, pid), leo = L.managers.leo.cash;
  E.actions.clause(L, W, 'ana', { pid }, T0 + 8 * DAY);
  assert.equal(L.owned[pid].uid, 'ana'); assert.equal(L.managers.leo.cash, leo + amt);
});
test('puntos de un partido', () => {
  const { W } = setup(), top = ['arturo-coello', 'agustin-tapia'], low = ['mario-ortega', 'emilio-sanchez-chamero'];
  const m = { g: 'M', round: 1, a: top, b: low, st: 'finished' };
  assert.deepEqual(E.scoreMatch(W, { ...m, sets: [[6, 0], [6, 3]], w: 'a' }, 'P2').slice(0, 2), [5 + 2 + 1 + 8, -1]);
  assert.deepEqual(E.scoreMatch(W, { ...m, sets: [[6, 4], [3, 6], [4, 6]], w: 'b' }, 'Major').slice(0, 2), [3, 24]);
  assert.deepEqual(E.scoreMatch(W, { ...m, sets: [], st: 'walkover', w: 'a', round: 32 }, 'P2').slice(0, 2), [2, 0]);
  assert.equal(E.scoreMatch(W, { ...m, sets: [[6, 4]], st: 'live', w: null }, 'P2'), null);
});
test('capitán y pareja completa', () => {
  const { W } = setup(); const t = W.tours.gijon; t.pts = { a: 20, b: 20, c: -1 }; t.partner = { a: 'b', b: 'a' };
  assert.equal(E.scoreLineup(W, 'gijon', { l: ['a', 'b', 'c'], cap: 'a' }).total, 44 + 24 - 1);
});
test('un torneo completo: alineación congelada, premio pagado una vez y precios en marcha', () => {
  const { W, L, rng } = setup(3), t = W.tours.abudhabi;
  E.worldAdvance(W, t.lock + 1); E.advance(L, W, t.lock + 1, rng);
  assert.ok(L.snaps.abudhabi.ana.l.length === 6);
  E.actions.lineup(L, W, 'ana', { M: [null, null, null], F: [null, null, null], cap: null });
  simulateTour(W, 'abudhabi', rng);
  E.worldAdvance(W, t.endAt + 1); assert.ok(t.closedAt);
  const cash = L.managers.ana.cash; E.advance(L, W, t.endAt + 1, rng); E.advance(L, W, t.endAt + 2, rng);
  const pts = E.standings(L, W).find((r) => r.uid === 'ana').total;
  assert.ok(pts > 0); assert.equal(L.managers.ana.cash, cash + pts * E.RULES.cashPerPoint);
  E.worldAdvance(W, t.endAt + DAY); assert.ok(Object.values(W.players).some((p) => p.price !== p.hist[0][1]));
});
test('temporada entera con 4 mánagers: nadie en negativo ni jugadores perdidos', () => {
  const { W, L, rng } = setup(9);
  for (let now = T0; now < Date.UTC(2027, 11, 20); now += DAY) {
    E.worldAdvance(W, now); E.advance(L, W, now, rng);
    for (const t of E.toursByDate(W)) if (E.tourStatus(t, now) === 'live' && !Object.keys(t.pts).length) simulateTour(W, t.id, rng);
    for (const u of uids) {
      for (const pid of L.market.list) if (rng() < 0.2) try { E.actions.bid(L, W, u, { pid, amt: Math.round(W.players[pid].price * (1 + rng() * 0.2)) }, now); } catch (e) { assert.ok(e instanceof E.GameError, e); }
      for (const pid of E.squad(L, u)) if (rng() < 0.05) E.actions.sell(L, W, u, { pid, ask: W.players[pid].price }, now);
      for (const o of L.offers.filter((x) => x.to === u)) E.actions.answer(L, W, u, { id: o.id, yes: rng() < 0.7 }, now);
      assert.ok(L.managers[u].cash >= 0); assert.ok(E.squad(L, u).length <= 10);
      for (const id of Object.values(L.managers[u].lineup).flat()) if (id) assert.equal(L.owned[id].uid, u);
    }
  }
  assert.equal(Object.keys(L.paid).length, 24);
  const ps = Object.values(W.players).map((p) => p.price); assert.ok(Math.max(...ps) < 120e6 && Math.min(...ps) >= 5e5);
  console.log('precio máx/mín al acabar', Math.max(...ps), Math.min(...ps), E.standings(L, W).map((r) => r.total));
});
test('emparejar nombres de la API con el ranking', () => {
  const { W } = setup(), f = (n, g = 'M') => E.findPlayer(W, n, g)?.id;
  assert.equal(f('Alejandro Galán'), 'alejandro-galan'); assert.equal(f('Delfina Brea', 'F'), 'delfina-brea-senesi');
  assert.equal(f('Beatriz González', 'F'), 'beatriz-gonzalez-fernandez'); assert.equal(f('Paquito Navarro'), 'francisco-navarro');
  assert.equal(f('Maximiliano Sánchez'), 'maximiliano-sanchez'); assert.equal(f('Maximiliano Sánchez Blasco'), 'maximiliano-sanchez-blasco');
  assert.equal(f('Pepe Desconocido'), undefined); assert.equal(f('Martinez', 'F'), undefined);
});
test('importar ranking actualiza y crea', () => {
  const { W } = setup(); const r = E.importRanking(W, 'M', '1;Arturo Coello;ESP;20.500\n2\tNuevo Talento\tESP\t300\nbasura', T0);
  assert.deepEqual([r.updated, r.created, r.bad], [1, ['Nuevo Talento'], ['basura']]); assert.equal(W.players['arturo-coello'].pts, 20500);
});
test('una partida con los precios antiguos pasa a los nuevos sin perder valor', () => {
  const { W, L } = setup(); W.v = 1; delete L.v;
  for (const p of Object.values(W.players)) p.price = Math.round(p.price * (p.g === 'F' ? 1.3 : 0.9) / 1000) * 1000;
  const wealth = (u) => L.managers[u].cash + E.teamValue(L, W, u), before = uids.map(wealth);
  E.migrateWorld(W, T0); E.migrateLeague(L, W); assert.deepEqual(uids.map(wealth), before);
  E.migrateLeague(L, W); assert.deepEqual(uids.map(wealth), before);
});
test('puntos por millón parecidos en todo el ranking y en los dos cuadros', () => {
  const { W } = setup(), rng = mulberry(4), sum = {}; let n = 0;
  for (let k = 0; k < 12; k++) for (const t of Object.values(W.tours)) { simulateTour(W, t.id, rng); n++; for (const [id, v] of Object.entries(t.pts)) sum[id] = (sum[id] || 0) + v; }
  for (const g of ['M', 'F']) for (const [a, b] of [[1, 8], [9, 20], [21, 50]]) {
    const ps = Object.values(W.players).filter((p) => p.g === g && p.r >= a && p.r <= b);
    const v = ps.reduce((s, p) => s + (sum[p.id] || 0) / n, 0) / ps.reduce((s, p) => s + p.price / 1e6, 0);
    assert.ok(v > 0.8 && v < 1.2, `${g} ${a}-${b}: ${v.toFixed(2)}`);
  }
});

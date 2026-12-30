// Rutas del juego. Las usan igual el servidor (con base de datos) y la demo (en memoria).
import * as E from './engine.js';
import { simulateTour } from './sim.js';

const { GameError, RULES } = E;
const bad = (m, s) => { throw new GameError(m, s); };
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code6 = (rng) => Array.from({ length: 6 }, () => ALPH[Math.floor(rng() * ALPH.length)]).join('');
const okId = (x) => /^[\w-]{1,80}$/.test(x || '') && x !== '__proto__' ? x : bad('No encontrado.', 404);

export async function ensureWorld(store, now) {
  const W = await store.get('world');
  if (!W || W.v < 2) await store.tx(['world'], (d) => { d.world ||= E.newWorld(now); E.migrateWorld(d.world, now); });
}
// Pone al día precios, cierres de mercado, alineaciones y premios pendientes
async function fresh(store, id, now, rng) {
  let W = await store.get('world');
  const stale = E.nextClose(W.lastTick) <= now || E.toursByDate(W).some((t) => !t.closedAt && now >= t.endAt && ((t.finals.M && t.finals.F) || now > t.endAt + 432e6));
  if (stale) W = await store.tx(['world'], (d) => { E.worldAdvance(d.world, now); return d.world; });
  if (!id) return { W };
  let L = await store.get('league:' + id); if (!L) bad('Esa liga no existe.', 404);
  if (!(L.v >= 2)) L = await store.tx(['league:' + id, 'world'], (d) => { E.migrateLeague(d['league:' + id], d.world); return d['league:' + id]; });
  if (E.due(L, W, now)) [L, W] = await store.tx(['league:' + id, 'world'], (d) => { E.advance(d['league:' + id], d.world, now, rng); return [d['league:' + id], d.world]; });
  return { W, L };
}

// Las fotos de Padel API son de terceros: solo se muestran si el servidor lo activa (API_PHOTOS=1). Las subidas a mano, siempre.
function worldView(W, now, opts) {
  return {
    now, rules: RULES,
    players: Object.values(W.players).filter((p) => p.st !== 'new').map((p) => {
      const h = p.hist, prev = h.length > 1 ? h[h.length - 2][1] : p.price;
      return { id: p.id, n: p.n, s: p.s, g: p.g, c: p.c, r: p.r, rp: p.pts, st: p.st, price: p.price, d: p.price - prev, h: h.slice(-14).map((x) => x[1]), photo: p.up || opts.photos ? p.photo : undefined, side: p.side, total: Object.values(W.tours).reduce((s, t) => s + (t.pts[p.id] || 0), 0) };
    }),
    tours: E.toursByDate(W).map((t) => ({ id: t.id, name: t.name, cat: t.cat, place: t.place, start: t.start, end: t.end, lock: t.lock, endAt: t.endAt, status: E.tourStatus(t, now), has: Object.keys(t.pts).length > 0, api: t.api, sim: t.sim })),
  };
}
function leagueView(L, W, uid, now) {
  const me = L.managers[uid], bids = L.market.bids;
  const lineups = {};
  for (const [tid, s] of Object.entries(L.snaps)) if (W.tours[tid]) lineups[tid] = Object.fromEntries(Object.entries(s).filter(([u]) => L.managers[u]).map(([u, x]) => [u, E.scoreLineup(W, tid, x)]));
  return {
    id: L.id, name: L.name, code: L.code, owner: L.owner, uid,
    me: { cash: me.cash, free: me.cash - E.pending(L, uid), lineup: me.lineup, cap: me.cap },
    managers: Object.fromEntries(Object.values(L.managers).map((m) => [m.uid, m.name])),
    owned: Object.fromEntries(Object.entries(L.owned).map(([id, o]) => { const c = E.clauseState(L, W, id, now); return [id, { uid: o.uid, paid: o.paid, clause: E.clauseOf(L, W, id), open: c.open, why: c.why }]; })),
    market: { closeAt: L.market.closeAt, list: L.market.list, sales: L.sales, count: Object.fromEntries(Object.entries(bids).map(([id, b]) => [id, Object.keys(b).length])), mine: Object.fromEntries(Object.entries(bids).filter(([, b]) => b[uid]).map(([id, b]) => [id, b[uid].amt])) },
    offers: L.offers.filter((o) => o.exp > now && (o.to === uid || o.from === uid)),
    standings: E.standings(L, W), lineups, log: L.log.slice(0, 60),
  };
}

const matchDoc = (tid) => 'matches:' + tid;
function saveMatch(d, W, body, now) {
  const tid = okId(body.tid), t = W.tours[tid] || bad('Ese torneo no existe.');
  const doc = (d[matchDoc(tid)] ||= { list: {} });
  const team = (x) => (Array.isArray(x) && x.length === 2 && x[0] !== x[1] && x.every((id) => Object.hasOwn(W.players, id)) ? x : bad('Elige dos jugadores en cada pareja.'));
  const a = team(body.a), b = team(body.b);
  if (new Set([...a, ...b]).size < 4) bad('Un jugador no puede estar en las dos parejas.');
  const g = W.players[a[0]].g; if ([...a, ...b].some((id) => W.players[id].g !== g)) bad('Los cuatro jugadores tienen que ser del mismo cuadro.');
  if (!(body.round in RULES.round)) bad('Ronda no válida.');
  const st = ['finished', 'retired', 'walkover', 'scheduled'].includes(body.st) ? body.st : bad('Estado no válido.');
  const sets = (body.sets || []).map((s) => s.map(Number)); if (sets.length > 3 || sets.some((s) => s.length !== 2 || s.some((x) => !Number.isInteger(x) || x < 0 || x > 7))) bad('Revisa el marcador.');
  if (st !== 'scheduled' && now < t.lock) bad(`${t.name} todavía no ha empezado.`);
  let w = null;
  if (st === 'finished') {
    const wa = sets.filter(([x, y]) => x > y).length, wb = sets.filter(([x, y]) => x < y).length;
    if (Math.max(wa, wb) !== 2 || wa === wb) bad('El marcador no da un ganador al mejor de tres sets.');
    w = wa > wb ? 'a' : 'b';
  } else if (st !== 'scheduled') w = ['a', 'b'].includes(body.w) ? body.w : bad('Indica qué pareja pasa de ronda.');
  const id = body.id ? okId(body.id) : 'x' + now.toString(36) + Object.keys(doc.list).length;
  doc.list[id] = { id, g, round: +body.round, a, b, sets, w, st, at: t.start, manual: 1 };
  E.recomputeTour(W, tid, doc);
}

export async function handle({ store, uid, isAdmin, method, path, body = {}, now, rng = Math.random, opts = {} }) {
  const [root, a, b] = path.split('/').filter(Boolean), get = method === 'GET';
  if (!uid) bad('Entra en tu cuenta.', 401);
  const ukey = 'user:' + uid;

  if (get && root === 'me') {
    const u = (await store.get(ukey)) || bad('Entra en tu cuenta.', 401);
    return { uid, name: u.name, leagues: u.leagues || [], admin: !!isAdmin, sim: !!opts.sim, api: !!opts.api };
  }
  if (get && root === 'world') return worldView((await fresh(store, null, now, rng)).W, now, opts);
  if (get && root === 'matches') { okId(a); return Object.values((await store.get(matchDoc(a)))?.list || {}); }
  if (get && root === 'player') {
    const W = await store.get('world'), p = W.players[okId(a)] || bad('Ese jugador no existe.', 404);
    const tours = E.toursByDate(W).filter((t) => a in t.pts).reverse(), out = [];
    for (const t of tours) {
      const ms = Object.values((await store.get(matchDoc(t.id)))?.list || {}).filter((m) => m.p && [...m.a, ...m.b].includes(a)).sort((x, y) => y.round - x.round);
      out.push({ id: t.id, name: t.name, pts: t.pts[a], matches: ms });
    }
    return { hist: p.hist, tours: out };
  }
  if (root === 'league' && a) {
    okId(a);
    const { W, L } = await fresh(store, a, now, rng);
    if (!L.managers[uid]) bad('No estás en esta liga.', 403);
    if (get) return leagueView(L, W, uid, now);
    const key = 'league:' + a;
    if (b === 'leave' || b === 'kick') {
      const who = b === 'kick' ? body.uid : uid;
      if (b === 'kick' && (L.owner !== uid || who === uid)) bad('Solo quien creó la liga puede expulsar.', 403);
      if (typeof who !== 'string' || !Object.hasOwn(L.managers, who)) bad('Ese mánager no está en la liga.');
      return store.tx([key, 'user:' + who, 'world'], (d) => {
        E.leave(d[key], d.world, who, now);
        const u = d['user:' + who]; if (u) u.leagues = u.leagues.filter((x) => x.id !== a);
        return { ok: true };
      });
    }
    if (!Object.hasOwn(E.actions, b)) bad('No encontrado.', 404);
    return store.tx([key, 'world'], (d) => {
      E.advance(d[key], d.world, now, rng);
      E.actions[b](d[key], d.world, uid, body, now);
      return leagueView(d[key], d.world, uid, now);
    });
  }
  if (!get && root === 'leagues') {
    await fresh(store, null, now, rng);
    if (a === 'join') {
      const code = String(body.code || '').trim().toUpperCase(); if (!/^[A-Z0-9]{6}$/.test(code)) bad('El código tiene 6 letras o números.');
      const ref = (await store.get('code:' + code)) || bad('No hay ninguna liga con ese código.', 404), key = 'league:' + ref.id;
      await fresh(store, ref.id, now, rng);
      return store.tx([key, ukey, 'world'], (d) => {
        E.advance(d[key], d.world, now, rng); E.join(d[key], d.world, uid, d[ukey].name, now, rng);
        d[ukey].leagues.push({ id: ref.id, name: d[key].name }); return { id: ref.id };
      });
    }
    const code = code6(rng), id = 'l' + code6(rng).toLowerCase() + now.toString(36);
    return store.tx(['code:' + code, 'league:' + id, ukey, 'world'], (d) => {
      if (d['code:' + code]) bad('Vuelve a intentarlo.', 409);
      if (d[ukey].leagues.length >= 10) bad('Puedes estar en 10 ligas como máximo.');
      const L = E.newLeague({ id, code, name: body.name, uid, userName: d[ukey].name }, d.world, now, rng);
      d['league:' + id] = L; d['code:' + code] = { id }; d[ukey].leagues.push({ id, name: L.name });
      return { id };
    });
  }
  if (root === 'admin') {
    if (!isAdmin) bad('Solo para administradores.', 403);
    if (get) {
      const W = await store.get('world');
      return { sync: W.sync, news: Object.values(W.players).filter((p) => p.st === 'new').map((p) => ({ id: p.id, n: p.n, g: p.g, c: p.c })) };
    }
    if (a === 'match') return store.tx(['world', matchDoc(okId(body.tid))], (d) => { saveMatch(d, d.world, body, now); return { ok: true }; });
    if (a === 'unmatch') return store.tx(['world', matchDoc(okId(body.tid))], (d) => { const doc = d[matchDoc(body.tid)]; if (doc) { delete doc.list[okId(body.id)]; E.recomputeTour(d.world, body.tid, doc); } return { ok: true }; });
    if (a === 'close') return store.tx(['world'], (d) => { const t = d.world.tours[okId(body.tid)] || bad('Ese torneo no existe.'); if (now < t.lock) bad('Ese torneo no ha empezado.'); t.closedAt ||= now; return { ok: true }; });
    if (a === 'tour') return store.tx(['world'], (d) => {
      const T = d.world.tours, iso = /^\d{4}-\d{2}-\d{2}$/;
      if (!iso.test(body.start) || !iso.test(body.end) || body.end < body.start) bad('Revisa las fechas.');
      if (!(body.cat in RULES.cat)) bad('Categoría no válida.');
      const name = String(body.name || '').trim().slice(0, 60) || bad('Falta el nombre.'), place = String(body.place || '').slice(0, 60);
      const id = body.id ? okId(body.id) : E.slug(name + ' ' + body.start.slice(0, 4));
      if (T[id]) { Object.assign(T[id], { name, place, cat: body.cat, start: body.start, end: body.end, cancelled: !!body.cancelled }); E.setTourDates(T[id]); }
      else T[id] = E.makeTour([id, name, body.cat, place, body.start, body.end]);
      if (body.api) T[id].api = +body.api || undefined;
      return { id };
    });
    if (a === 'player') return store.tx(['world'], (d) => {
      if (!body.id) return { id: E.addPlayer(d.world, body, now).id };
      const p = d.world.players[okId(body.id)] || bad('Ese jugador no existe.');
      if (['ok', 'inj', 'out'].includes(body.st)) p.st = body.st;
      return { ok: true };
    });
    if (a === 'photo') { // foto subida por el administrador, ya reducida en el navegador
      const pid = okId(body.pid), m = /^data:image\/(jpeg|webp|png);base64,([A-Za-z0-9+/=]+)$/.exec(body.data || '');
      if (body.data && (!m || body.data.length > 250000)) bad('Esa imagen no vale. Usa un JPG, PNG o WebP.');
      return store.tx(['world', 'photo:' + pid], (d) => {
        const p = d.world.players[pid] || bad('Ese jugador no existe.');
        if (m) { d['photo:' + pid] = { type: m[1], b64: m[2] }; p.photo = `/photo/${pid}?v=${now.toString(36)}`; p.up = 1; }
        else { d['photo:' + pid] = null; delete p.photo; delete p.up; }
        return { photo: p.photo || null };
      });
    }
    if (a === 'syncplayers') return opts.syncPlayers ? opts.syncPlayers() : bad('Falta la clave de Padel API en la configuración del servidor (PADEL_API_TOKEN).');
    if (a === 'link') { // "este jugador nuevo de la API es en realidad este otro"
      const W0 = await store.get('world'), keys = Object.keys(W0.tours).map(matchDoc);
      return store.tx(['world', ...keys], (d) => {
        const W = d.world, from = W.players[okId(body.from)], to = W.players[okId(body.to)];
        if (!from || !to || from.st !== 'new' || from.g !== to.g) bad('No se pueden unir esos jugadores.');
        to.api = from.api; if (from.photo && !to.photo) to.photo = from.photo; delete W.players[from.id];
        for (const k of keys) {
          let hit = false;
          for (const m of Object.values(d[k]?.list || {})) for (const s of ['a', 'b']) m[s] = m[s].map((x) => (x === from.id ? ((hit = true), to.id) : x));
          if (hit) E.recomputeTour(W, k.slice(8), d[k]);
        }
        return { ok: true };
      });
    }
    if (a === 'ranking') return store.tx(['world'], (d) => E.importRanking(d.world, body.g === 'F' ? 'F' : 'M', String(body.text || ''), now));
    if (a === 'sync') return opts.sync ? opts.sync(true) : bad('Falta la clave de Padel API en la configuración del servidor (PADEL_API_TOKEN).');
    if (a === 'simulate') {
      if (!opts.sim) bad('Las simulaciones están desactivadas.');
      return store.tx(['world', matchDoc(okId(body.tid))], (d) => { d[matchDoc(body.tid)] = simulateTour(d.world, body.tid, rng); return { ok: true }; });
    }
  }
  bad('No encontrado.', 404);
}

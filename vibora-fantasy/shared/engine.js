// Reglas del juego. Funciones puras sobre dos documentos: el mundo (W) y una liga (L).
import { SEED_PLAYERS, SEED_TOURS } from './seed.js';

export const RULES = {
  wealth: 100e6,        // valor total con el que empieza cada mánager (equipo + caja)
  teamValue: 40e6,      // valor aproximado del equipo inicial que se reparte
  topPrice: 45e6,       // precio de un jugador con 20.000 puntos de ranking
  minPrice: 5e5,
  slots: 3,             // titulares por cuadro
  squadMax: 10,
  managersMax: 12,
  marketSize: 12,       // jugadores que salen cada día
  marketHour: 20,       // hora de cierre (Madrid)
  clauseFactor: 1.5,
  clauseShield: 7,      // días sin clausulazo tras fichar
  cashPerPoint: 60000,
  pairBonus: 0.2,
  captain: 2,
  win: 5, straight: 2, bagel: 1, upset: 3, setWon: 2, bagelLost: -1, walkover: 2,
  round: { 0: 2, 1: 8, 2: 5, 4: 3, 8: 2, 16: 1, 32: 0 },
  cat: { P2: 1, P1: 1.25, Major: 1.5, Finals: 1.5 },
};
export const ROUND_NAMES = { 0: 'Fase de grupos', 1: 'Final', 2: 'Semifinales', 4: 'Cuartos', 8: 'Octavos', 16: 'Dieciseisavos', 32: 'Primera ronda' };
const DAY = 864e5;

export class GameError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const fail = (m, s) => { throw new GameError(m, s); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const r1k = (x) => Math.round(x / 1000) * 1000;
export const eur = (n) => Math.round(n).toLocaleString('es-ES') + ' €';
export const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const slug = (s) => norm(s).replace(/ /g, '-');

// ---------- Hora de Madrid ----------
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const parts = (ms) => Object.fromEntries(fmt.formatToParts(ms).map((p) => [p.type, +p.value]));
export function madrid(y, m, d, h = 0) {
  const guess = Date.UTC(y, m - 1, d, h);
  const p = parts(guess);
  return guess - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - guess);
}
const dateMs = (iso, h = 0, plus = 0) => { const [y, m, d] = iso.split('-').map(Number); return madrid(y, m, d + plus, h); };
export function nextClose(now) {
  const p = parts(now);
  const t = madrid(p.year, p.month, p.day, RULES.marketHour);
  return t > now ? t : madrid(p.year, p.month, p.day + 1, RULES.marketHour);
}

// ---------- Mundo ----------
// Puntos de juego que cabe esperar por torneo según los puntos FIP. La misma curva sirve para los dos
// cuadros: con los mismos puntos de ranking, un chico y una chica rinden igual y cuestan igual.
export const expected = (p) => { const r = Math.pow(Math.max(p.pts, 0) / 8000, 1.2); return (55 * r) / (1 + r); };
const REF = expected({ pts: 20000 });
// El exponente mayor que 1 encarece un poco a las estrellas, porque solo hay seis huecos de titular
export const basePrice = (p) => Math.max(RULES.minPrice, r1k((RULES.topPrice + 1e6) * Math.pow(expected(p) / REF, 1.12) - 1e6));
export const power = (p) => Math.pow(Math.max(p?.pts || 0, 200), 0.85);
export function rerank(W) {
  W.top = {};
  for (const g of ['M', 'F']) {
    const list = Object.values(W.players).filter((p) => p.g === g).sort((a, b) => b.pts - a.pts);
    W.top[g] = list[0]?.pts || 1;
    list.forEach((p, i) => { p.r = i && list[i - 1].pts === p.pts ? list[i - 1].r : i + 1; });
  }
}
export function makeTour([id, name, cat, place, start, end]) {
  const t = { id, name, cat, place, start, end, pts: {}, partner: {}, finals: {} };
  setTourDates(t);
  return t;
}
export function setTourDates(t) { t.lock = dateMs(t.start); t.endAt = dateMs(t.end, 6, 1); }
export function newWorld(now) {
  const W = { v: 2, players: {}, tours: {}, demand: {}, lastTick: now, sync: {} };
  for (const g of ['M', 'F']) for (const s of SEED_PLAYERS[g]) {
    const id = slug(s.full);
    W.players[id] = { id, n: s.n, s: s.s, full: s.full, g, c: s.c, pts: s.pts, st: 'ok', hist: [] };
  }
  rerank(W);
  for (const p of Object.values(W.players)) { p.price = basePrice(p); p.hist = [[now, p.price]]; }
  for (const t of SEED_TOURS) W.tours[t[0]] = makeTour(t);
  return W;
}
export const toursByDate = (W) => Object.values(W.tours).filter((t) => !t.cancelled).sort((a, b) => a.lock - b.lock);
export const tourStatus = (t, now) => (t.closedAt ? 'done' : now >= t.lock ? 'live' : 'next');

export function findPlayer(W, name, g) {
  const q = norm(name), all = Object.values(W.players).filter((p) => p.g === g);
  const exact = all.filter((p) => norm(p.full) === q || norm(p.n) === q);
  if (exact.length === 1) return exact[0];
  const qt = q.split(' ');
  if (qt.length < 2) return null;
  const same = (a, b) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
  const fits = (other) => {
    const o = other.split(' ');
    const [s, l] = o.length <= qt.length ? [o, [...qt]] : [qt, [...o]];
    return s.length >= 2 && s.every((x) => { const i = l.findIndex((y) => same(x, y)); if (i < 0) return false; l.splice(i, 1); return true; });
  };
  const near = all.filter((p) => fits(norm(p.full)) || fits(norm(p.n)));
  return near.length === 1 ? near[0] : null;
}
export function addPlayer(W, { name, g, c = '', pts = 0, api, st = 'ok' }, now) {
  if (!name?.trim() || !['M', 'F'].includes(g)) fail('Faltan el nombre o el cuadro del jugador.');
  let id = slug(name); while (W.players[id]) id += '-2';
  const bits = name.trim().split(/\s+/);
  const p = { id, n: name.trim(), s: bits.slice(1).join(' ') || bits[0], full: name.trim(), g, c: c.toUpperCase().slice(0, 3), pts: +pts || 0, st, hist: [] };
  if (api) p.api = api;
  W.players[id] = p; rerank(W);
  p.price = basePrice(p); p.hist = [[now, p.price]];
  return p;
}
// Pega el ranking: una línea por jugador, con nombre, país y puntos separados por ; | o tabulador
export function importRanking(W, g, text, now) {
  const out = { updated: 0, created: [], bad: [] };
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const f = line.split(/[;|\t]/).map((x) => x.trim()).filter(Boolean);
    const name = f.find((x) => /[a-zñ]{3}/i.test(x) && x.includes(' '));
    const pts = f.length > 1 ? parseInt(f[f.length - 1].replace(/[.,\s]/g, ''), 10) : NaN;
    if (!name || !Number.isFinite(pts)) { out.bad.push(line); continue; }
    const p = findPlayer(W, name, g);
    if (p) { p.pts = pts; if (p.st === 'new') p.st = 'ok'; out.updated++; }
    else { addPlayer(W, { name, g, c: f.find((x) => /^[A-Z]{3}$/.test(x)) || '', pts }, now); out.created.push(name); }
  }
  rerank(W);
  return out;
}

// ---------- Puntos ----------
const strength = (W, team) => team.reduce((s, id) => s + power(W.players[id]), 0);
export function scoreMatch(W, m, cat) {
  // Devuelve [puntos pareja a, puntos pareja b, detalle del ganador]
  if (!m.w || !['finished', 'retired', 'walkover'].includes(m.st)) return null;
  const R = RULES, mult = R.cat[cat] || 1, round = R.round[m.round] ?? 0;
  const winA = m.w === 'a', sets = (m.sets || []).map(([a, b]) => (winA ? [a, b] : [b, a]));
  const win = [], lose = [];
  if (m.st === 'walkover') win.push(['Victoria sin jugar', R.walkover]);
  else {
    win.push(['Victoria', R.win]);
    const wonBy = sets.filter(([w, l]) => w > l).length, lost = sets.filter(([w, l]) => w < l).length;
    if (m.st === 'finished' && !lost && wonBy >= 2) win.push(['Sin ceder un set', R.straight]);
    const bag = sets.filter(([w, l]) => w === 6 && l === 0).length;
    if (bag) { win.push(['Rosco (6-0)', R.bagel * bag]); lose.push(['Rosco en contra', R.bagelLost * bag]); }
    if (lost) lose.push(['Set ganado', R.setWon * lost]);
    const [w, l] = winA ? [m.a, m.b] : [m.b, m.a];
    if (strength(W, w) < 0.6 * strength(W, l)) win.push(['Sorpresa', R.upset]);
  }
  if (round) win.push([`Ronda: ${ROUND_NAMES[m.round].toLowerCase()}`, round]);
  const tot = (x) => Math.round(x.reduce((s, [, v]) => s + v, 0) * mult);
  return winA ? [tot(win), tot(lose), win, lose] : [tot(lose), tot(win), lose, win];
}
export function recomputeTour(W, tid, matches) {
  const t = W.tours[tid]; t.pts = {}; t.partner = {}; t.finals = {};
  for (const m of Object.values(matches.list)) {
    const s = scoreMatch(W, m, t.cat);
    if (!s) { delete m.p; delete m.why; continue; }
    m.p = [s[0], s[1]]; m.why = [s[2], s[3]];
    [m.a, m.b].forEach((team, i) => team.forEach((id, k) => {
      t.pts[id] = (t.pts[id] || 0) + s[i];
      if (team[1 - k]) t.partner[id] = team[1 - k];
    }));
    if (m.round === 1) t.finals[m.g] = 1;
  }
}
export function scoreLineup(W, tid, snap) {
  const t = W.tours[tid], rows = [];
  let total = 0;
  for (const id of snap?.l || []) {
    const base = t.pts[id] || 0;
    const cap = snap.cap === id, pair = base > 0 && snap.l.includes(t.partner[id]);
    const pts = base * (cap ? RULES.captain : 1) + (pair ? Math.round(base * RULES.pairBonus) : 0);
    rows.push({ id, base, cap, pair, pts, played: id in t.pts }); total += pts;
  }
  return { total, rows };
}

// ---------- Precios ----------
// Compara los puntos recientes de cada jugador con los que cabe esperar por su ranking.
// La expectativa se ajusta a lo que ha repartido el circuito, para que los precios no suban ni bajen en bloque.
export function formTable(W) {
  const last = toursByDate(W).filter((t) => t.closedAt).slice(-3), out = {};
  if (!last.length) return out;
  for (const g of ['M', 'F']) {
    const ps = Object.values(W.players).filter((p) => p.g === g && p.st !== 'new');
    const avg = ps.map((p) => last.reduce((s, t) => s + (t.pts[p.id] || 0), 0) / last.length);
    const shape = ps.map((p) => 0.5 + expected(p));
    const k = Math.max(0, avg.reduce((a, b) => a + b, 0)) / shape.reduce((a, b) => a + b, 0);
    ps.forEach((p, i) => { out[p.id] = clamp(1 + [0, 0.2, 0.35, 0.5][last.length] * (avg[i] - k * shape[i]) / (k * shape[i] + 6), 0.7, 1.5); });
  }
  return out;
}
export function targetPrice(W, p, form) {
  return Math.max(RULES.minPrice, basePrice(p) * (form[p.id] ?? 1) * (p.st === 'inj' ? 0.7 : 1));
}
export function worldAdvance(W, now) {
  let changed = false, form;
  for (let i = 0, t = nextClose(W.lastTick); t <= now && i < 10; t = nextClose(t), i++) {
    form ||= formTable(W);
    const vol = Object.values(W.demand).reduce((s, d) => s + Math.abs(d), 0);
    for (const p of Object.values(W.players)) {
      const pull = clamp(0.12 * (targetPrice(W, p, form) - p.price) / p.price, -0.04, 0.04);
      const dem = 0.03 * Math.tanh((W.demand[p.id] || 0) / Math.max(3, vol / 40));
      p.price = Math.max(RULES.minPrice, r1k(p.price * (1 + pull + dem)));
      p.hist.push([t, p.price]); if (p.hist.length > 60) p.hist.shift();
    }
    W.demand = {}; W.lastTick = t; changed = true;
  }
  if (nextClose(W.lastTick) <= now) W.lastTick = now;
  for (const t of toursByDate(W)) {
    if (t.closedAt || now < t.endAt) continue;
    if ((t.finals.M && t.finals.F) || (now > t.endAt + 5 * DAY && Object.keys(t.pts).length)) { t.closedAt = now; changed = true; }
  }
  return changed;
}

// Partidas creadas con la primera tabla de precios: pasa a la nueva sin que nadie gane ni pierda valor
export function migrateWorld(W, now) {
  if (W.v >= 2) return;
  W.old = Object.fromEntries(Object.values(W.players).map((p) => [p.id, p.price]));
  const form = formTable(W);
  for (const p of Object.values(W.players)) { p.price = r1k(targetPrice(W, p, form)); p.hist = [[now, p.price]]; }
  W.v = 2;
}
export function migrateLeague(L, W) {
  if (L.v >= 2) return;
  for (const [id, o] of Object.entries(L.owned)) {
    const old = W.old?.[id], p = W.players[id]; if (!old || !p) continue;
    L.managers[o.uid].cash = Math.max(0, L.managers[o.uid].cash + old - p.price);
    o.clause = r1k(o.clause * p.price / old); o.paid = r1k(o.paid * p.price / old);
  }
  L.sales = {}; L.offers = []; L.market.bids = {}; L.v = 2;
}

// ---------- Liga ----------
const demand = (W, id, d) => { W.demand[id] = (W.demand[id] || 0) + d; };
export const squad = (L, uid) => Object.keys(L.owned).filter((id) => L.owned[id].uid === uid);
const mgr = (L, uid) => L.managers[uid] || fail('No estás en esta liga.', 403);
const log = (L, at, type, d) => { L.log.unshift({ at, type, ...d }); L.log.length = Math.min(L.log.length, 120); };
export const teamValue = (L, W, uid) => squad(L, uid).reduce((s, id) => s + (W.players[id]?.price || 0), 0);
export const clauseOf = (L, W, id) => Math.max(L.owned[id].clause, W.players[id].price);

function unLineup(L, uid, id) {
  const m = L.managers[uid]; if (!m) return;
  for (const g of ['M', 'F']) m.lineup[g] = m.lineup[g].map((x) => (x === id ? null : x));
  if (m.cap === id) m.cap = null;
}
function cleanup(L, id) {
  delete L.sales[id]; delete L.market.bids[id];
  L.offers = L.offers.filter((o) => o.pid !== id);
}
function assign(L, W, uid, id, paid, at) {
  L.owned[id] = { uid, at, paid, clause: r1k(Math.max(paid, W.players[id].price) * RULES.clauseFactor) };
  const m = L.managers[uid], row = m.lineup[W.players[id].g], i = row.indexOf(null);
  if (i >= 0) row[i] = id;
}
function transfer(L, W, id, uid, amt, at) {
  const from = L.owned[id]?.uid;
  L.managers[uid].cash -= amt;
  if (from) { L.managers[from].cash += amt; unLineup(L, from, id); }
  cleanup(L, id); L.market.list = L.market.list.filter((x) => x !== id);
  assign(L, W, uid, id, amt, at); demand(W, id, 1);
  return from;
}
function toMarket(L, W, id, amt) {
  const uid = L.owned[id].uid;
  L.managers[uid].cash += amt; unLineup(L, uid, id); cleanup(L, id);
  delete L.owned[id]; demand(W, id, -1);
}
const available = (W, id) => ['ok', 'inj'].includes(W.players[id]?.st);
const freeAgents = (L, W, g) => Object.values(W.players).filter((p) => p.g === g && !L.owned[p.id] && available(W, p.id));

function drawMarket(L, W, now, rng) {
  const prev = new Set(L.market.list), list = [];
  for (const g of ['M', 'F']) {
    const free = freeAgents(L, W, g).sort((a, b) => b.price - a.price);
    let pool = free.filter((p) => !prev.has(p.id)); if (pool.length < RULES.marketSize) pool = free;
    const n = Math.min(RULES.marketSize / 2, pool.length), cut = [0, 0.2, 0.55, 1];
    const pick = new Set();
    for (let i = 0; i < n; i++) { // dos de cada franja de precio
      const b = Math.floor((i * 3) / n), a = Math.floor(cut[b] * pool.length), z = Math.max(a + 1, Math.floor(cut[b + 1] * pool.length));
      let k = a + Math.floor(rng() * (z - a)); while (pick.has(k % pool.length)) k++;
      pick.add(k % pool.length);
    }
    for (const k of pick) list.push(pool[k].id);
  }
  L.market = { closeAt: nextClose(now), list, bids: {} };
}
export function newLeague({ id, code, name, uid, userName }, W, now, rng) {
  name = String(name || '').trim().slice(0, 40); if (name.length < 3) fail('El nombre de la liga necesita al menos 3 letras.');
  const L = { v: 2, id, code, name, owner: uid, createdAt: now, managers: {}, owned: {}, market: { list: [], bids: {} }, sales: {}, offers: [], snaps: {}, paid: {}, log: [], oid: 1 };
  join(L, W, uid, userName, now, rng);
  drawMarket(L, W, now, rng);
  return L;
}
export function join(L, W, uid, name, now, rng) {
  if (L.managers[uid]) fail('Ya estás en esta liga.');
  if (Object.keys(L.managers).length >= RULES.managersMax) fail(`La liga está completa (${RULES.managersMax} mánagers).`);
  const listed = new Set(L.market.list);
  const pools = ['M', 'F'].map((g) => freeAgents(L, W, g).filter((p) => !listed.has(p.id) && p.st === 'ok' && p.price < 0.35 * RULES.topPrice && p.price > 1.2e6));
  let best = null;
  for (let i = 0; i < 400; i++) {
    const t = pools.flatMap((pool) => { const c = [...pool], o = []; while (o.length < RULES.slots && c.length) o.push(...c.splice(Math.floor(rng() * c.length), 1)); return o; });
    const v = t.reduce((s, p) => s + p.price, 0), gap = Math.abs(v - RULES.teamValue);
    if (!best || gap < best.gap) best = { t, v, gap };
    if (gap < 1e6) break;
  }
  L.managers[uid] = { uid, name, cash: RULES.wealth - best.v, joined: now, lineup: { M: Array(RULES.slots).fill(null), F: Array(RULES.slots).fill(null) }, cap: null };
  for (const p of best.t) assign(L, W, uid, p.id, p.price, now);
  L.managers[uid].cap = best.t.sort((a, b) => b.price - a.price)[0]?.id || null;
  log(L, now, 'join', { uid });
}
export function leave(L, W, uid, now) {
  mgr(L, uid);
  for (const id of squad(L, uid)) { cleanup(L, id); delete L.owned[id]; }
  for (const b of Object.values(L.market.bids)) delete b[uid];
  L.offers = L.offers.filter((o) => o.from !== uid && o.to !== uid);
  const name = L.managers[uid].name; delete L.managers[uid];
  if (L.owner === uid) L.owner = Object.keys(L.managers)[0] || null;
  log(L, now, 'leave', { name });
}
function resolveMarket(L, W, at, now, rng) {
  const lots = Object.entries(L.market.bids)
    .map(([id, by]) => [id, Object.entries(by).map(([uid, b]) => ({ uid, ...b })).sort((a, b) => b.amt - a.amt || a.at - b.at)])
    .filter(([, b]) => b.length).sort((a, b) => b[1][0].amt - a[1][0].amt);
  const sold = new Set();
  for (const [id, bids] of lots) {
    const sale = L.sales[id];
    if (sale ? L.owned[id]?.uid !== sale.uid : L.owned[id]) continue;
    const w = bids.find((b) => L.managers[b.uid] && b.uid !== sale?.uid && b.amt <= L.managers[b.uid].cash && squad(L, b.uid).length < RULES.squadMax);
    if (!w) continue;
    const from = transfer(L, W, id, w.uid, w.amt, at); sold.add(id);
    log(L, at, 'buy', { uid: w.uid, pid: id, amt: w.amt, from, n: bids.length });
  }
  L.offers = L.offers.filter((o) => o.exp > at && o.from !== 'market');
  drawMarket(L, W, now, rng);
  for (const [id, s] of Object.entries(L.sales)) {
    if (sold.has(id)) continue;
    L.offers.push({ id: L.oid++, pid: id, from: 'market', to: s.uid, amt: r1k(W.players[id].price * (0.95 + 0.1 * rng())), exp: L.market.closeAt });
  }
}
function nextEvent(L, W) {
  let ev = { at: L.market.closeAt, type: 'close' };
  for (const t of toursByDate(W)) {
    if (t.lock > L.createdAt && !L.snaps[t.id] && t.lock <= ev.at) ev = { at: t.lock, type: 'lock', t };
    if (L.snaps[t.id] && !L.paid[t.id] && t.closedAt && t.closedAt <= ev.at) ev = { at: t.closedAt, type: 'pay', t };
  }
  return ev;
}
export const due = (L, W, now) => nextEvent(L, W).at <= now;
export function advance(L, W, now, rng) {
  for (let i = 0; i < 200; i++) {
    const ev = nextEvent(L, W);
    if (ev.at > now) return;
    if (ev.type === 'close') resolveMarket(L, W, ev.at, now, rng);
    else if (ev.type === 'lock') {
      L.snaps[ev.t.id] = {};
      for (const m of Object.values(L.managers)) L.snaps[ev.t.id][m.uid] = { l: [...m.lineup.M, ...m.lineup.F].filter(Boolean), cap: m.cap };
      log(L, ev.at, 'lock', { tid: ev.t.id });
    } else {
      L.paid[ev.t.id] = {};
      let best = null;
      for (const m of Object.values(L.managers)) {
        const s = scoreLineup(W, ev.t.id, L.snaps[ev.t.id][m.uid]).total, prize = Math.max(0, s) * RULES.cashPerPoint;
        m.cash += prize; L.paid[ev.t.id][m.uid] = prize;
        if (!best || s > best.s) best = { uid: m.uid, s };
      }
      log(L, ev.at, 'pay', { tid: ev.t.id, uid: best?.uid, pts: best?.s });
    }
  }
}
export function standings(L, W) {
  const rows = Object.values(L.managers).map((m) => {
    const by = {}; let total = 0;
    for (const tid of Object.keys(L.snaps)) { if (!W.tours[tid]) continue; const s = scoreLineup(W, tid, L.snaps[tid][m.uid]).total; by[tid] = s; total += s; }
    return { uid: m.uid, name: m.name, total, by, value: teamValue(L, W, m.uid), n: squad(L, m.uid).length };
  }).sort((a, b) => b.total - a.total || b.value - a.value);
  rows.forEach((r, i) => { r.pos = i && rows[i - 1].total === r.total ? rows[i - 1].pos : i + 1; });
  return rows;
}

// ---------- Acciones ----------
const amount = (x) => { const n = Math.round(Number(x)); if (!Number.isFinite(n) || n <= 0 || n > 1e12) fail('Importe no válido.'); return n; };
export const pending = (L, uid, except) => Object.entries(L.market.bids).reduce((s, [id, b]) => s + (id !== except && b[uid] ? b[uid].amt : 0), 0);
const owns = (L, uid, id) => (Object.hasOwn(L.owned, id) && L.owned[id].uid === uid) || fail('Ese jugador no es tuyo.');
const room = (L, uid) => squad(L, uid).length < RULES.squadMax || fail(`Tu plantilla está llena (${RULES.squadMax}). Vende a alguien antes.`);

export const actions = {
  lineup(L, W, uid, { M, F, cap }) {
    const m = mgr(L, uid), all = [];
    for (const [g, row] of [['M', M], ['F', F]]) {
      if (!Array.isArray(row) || row.length !== RULES.slots) fail('Alineación no válida.');
      for (const id of row) if (id !== null) { owns(L, uid, id); if (W.players[id].g !== g || all.includes(id)) fail('Alineación no válida.'); all.push(id); }
    }
    m.lineup = { M: [...M], F: [...F] }; m.cap = all.includes(cap) ? cap : null;
  },
  bid(L, W, uid, { pid, amt }, now) {
    const m = mgr(L, uid); amt = amount(amt);
    const sale = Object.hasOwn(L.sales, pid) ? L.sales[pid] : null;
    if (!sale && !L.market.list.includes(pid)) fail('Ese jugador no está en el mercado ahora mismo.');
    if (sale?.uid === uid) fail('No puedes pujar por tu propio jugador.');
    const min = sale ? sale.ask : W.players[pid].price;
    if (amt < min) fail(`La puja mínima es ${eur(min)}.`);
    if (amt + pending(L, uid, pid) > m.cash) fail(`No te llega: te quedan ${eur(Math.max(0, m.cash - pending(L, uid, pid)))} contando tus otras pujas.`);
    room(L, uid);
    const lot = (L.market.bids[pid] ||= {});
    if (!lot[uid]) demand(W, pid, 0.3);
    lot[uid] = { amt, at: now };
  },
  unbid(L, W, uid, { pid }) { mgr(L, uid); const b = Object.hasOwn(L.market.bids, pid) && L.market.bids[pid]; if (b && b[uid]) { delete b[uid]; demand(W, pid, -0.3); } },
  sell(L, W, uid, { pid, ask }, now) { mgr(L, uid); owns(L, uid, pid); ask = amount(ask); L.sales[pid] = { uid, ask, at: now }; delete L.market.bids[pid]; },
  unsell(L, W, uid, { pid }) { owns(L, uid, pid); delete L.sales[pid]; delete L.market.bids[pid]; L.offers = L.offers.filter((o) => !(o.pid === pid && o.from === 'market')); },
  offer(L, W, uid, { pid, amt }, now) {
    const m = mgr(L, uid); amt = amount(amt);
    const o = Object.hasOwn(L.owned, pid) ? L.owned[pid] : fail('Ese jugador no tiene dueño.');
    if (o.uid === uid) fail('Ya es tuyo.');
    if (amt > m.cash) fail(`Solo tienes ${eur(m.cash)} en caja.`);
    room(L, uid);
    L.offers = L.offers.filter((x) => !(x.pid === pid && x.from === uid));
    L.offers.push({ id: L.oid++, pid, from: uid, to: o.uid, amt, exp: now + 3 * DAY });
  },
  answer(L, W, uid, { id, yes }, now) {
    mgr(L, uid);
    const o = L.offers.find((x) => x.id === id && (x.to === uid || (x.from === uid && !yes))) || fail('Esa oferta ya no existe.');
    L.offers = L.offers.filter((x) => x !== o);
    if (!yes) return;
    owns(L, uid, o.pid);
    if (o.from === 'market') { toMarket(L, W, o.pid, o.amt); log(L, now, 'sold', { uid, pid: o.pid, amt: o.amt }); return; }
    const b = L.managers[o.from];
    if (!b || b.cash < o.amt) fail('Ahora mismo el comprador no tiene ese dinero.');
    if (squad(L, o.from).length >= RULES.squadMax) fail('Ahora mismo el comprador tiene la plantilla llena.');
    transfer(L, W, o.pid, o.from, o.amt, now); log(L, now, 'buy', { uid: o.from, pid: o.pid, amt: o.amt, from: uid });
  },
  clause(L, W, uid, { pid, max }, now) {
    const m = mgr(L, uid), o = Object.hasOwn(L.owned, pid) ? L.owned[pid] : fail('Ese jugador no tiene dueño.');
    if (o.uid === uid) fail('Ya es tuyo.');
    const st = clauseState(L, W, pid, now); if (!st.open) fail(st.why);
    const amt = clauseOf(L, W, pid);
    if (max && amt > max) fail(`La cláusula ha subido a ${eur(amt)}. Vuelve a intentarlo si te interesa.`);
    if (amt > m.cash) fail(`Te faltan ${eur(amt - m.cash)} para pagar la cláusula.`);
    room(L, uid);
    const from = transfer(L, W, pid, uid, amt, now); log(L, now, 'clause', { uid, pid, amt, from });
  },
  raise(L, W, uid, { pid, amt }) {
    const m = mgr(L, uid); owns(L, uid, pid); amt = amount(amt);
    if (amt > m.cash) fail(`Solo tienes ${eur(m.cash)} en caja.`);
    m.cash -= amt; L.owned[pid].clause = clauseOf(L, W, pid) + 2 * amt;
  },
};
export function clauseState(L, W, pid, now) {
  const until = L.owned[pid].at + RULES.clauseShield * DAY;
  if (now < until) return { open: false, until, why: `Está protegido hasta el ${new Date(until).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' })}.` };
  const t = toursByDate(W).find((x) => now >= x.lock - DAY && now < x.endAt);
  if (t) return { open: false, until: t.endAt, why: `No hay clausulazos desde 24 h antes hasta el final de ${t.name}.` };
  return { open: true };
}

// Trae jugadores (foto, ranking), cuadros y resultados de padelapi.org.
import * as E from '../shared/engine.js';

const DAY = 864e5, ROUNDS = new Set([0, 1, 2, 4, 8, 16, 32]);
const ST = { ended: 'finished', finished: 'finished', retired: 'retired', walkover: 'walkover', live: 'live', scheduled: 'scheduled' };

export function makeSync({ store, token, base = 'https://padelapi.org', now = Date.now, fetchFn = fetch }) {
  async function call(path, params = {}, stop) {
    const out = [];
    for (let page = 1; page <= 40; page++) {
      const u = new URL(base + path);
      for (const [k, v] of Object.entries({ ...params, per_page: 50, page })) u.searchParams.set(k, v);
      const r = await fetchFn(u, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 429 && page > 1) { await new Promise((ok) => setTimeout(ok, 1000 * Math.min(65, +r.headers.get('retry-after') || 30))); page--; continue; }
      if (!r.ok) throw Object.assign(new E.GameError(`Padel API respondió ${r.status}. ${r.status === 401 ? 'Revisa la clave.' : r.status === 402 ? 'Tu plan no incluye estos datos.' : ''}`.trim(), 502), { code: r.status });
      const j = await r.json(); out.push(...(j.data || []));
      if (stop?.(j.data || [])) return out;
      if (page >= (j.meta?.last_page || 1)) return out;
    }
    return out;
  }
  const day = (x) => String(x || '').slice(0, 10);
  const starts = (t) => day(t.start_date || t.starts_at || t.date_start);
  // Encaja un torneo de la API con el nuestro: fechas parecidas y una palabra del nombre en común
  function matchTour(t, list) {
    const words = new Set(E.norm(`${t.name} ${t.place}`).split(' ').filter((w) => w.length > 3 && !['major', 'premier', 'padel'].includes(w)));
    const near = list.filter((x) => Math.abs(Date.parse(starts(x)) - Date.parse(t.start)) <= 5 * DAY);
    const named = near.filter((x) => E.norm([x.name, x.location, x.city, x.country].filter((y) => typeof y === 'string').join(' ')).split(' ').some((w) => words.has(w)));
    return named.length === 1 ? named[0] : null;
  }
  const photo = (p, x) => { if (!p.up && /^https:\/\//.test(x.photo_url || '')) p.photo = x.photo_url; };
  // Fotos, lado de juego y puntos de ranking de los 150 primeros de cada cuadro
  async function syncPlayers() {
    const out = { photos: 0, updated: 0, created: [] }, rank = (x) => parseInt(x.ranking, 10) || 9999;
    for (const [category, g] of [['men', 'M'], ['women', 'F']]) {
      let list;
      try { list = await call('/api/players', { category, sort_by: 'ranking', order_by: 'asc' }, (d) => d.length && d.every((x) => rank(x) > 150)); }
      catch (e) { if (e.code !== 422) throw e; list = await call('/api/players', { category }); }
      await store.tx(['world'], ({ world: W }) => {
        for (const x of list.filter((y) => rank(y) <= 150).sort((a, b) => rank(a) - rank(b))) {
          let p = Object.values(W.players).find((q) => q.api === x.id) || E.findPlayer(W, x.name || '', g);
          if (p?.api && p.api !== x.id) continue;
          if (!p) { if (rank(x) > 100) continue; p = E.addPlayer(W, { name: x.name, g, c: x.nationality || '', pts: +x.points || 0 }, now()); out.created.push(x.name); }
          p.api = x.id; photo(p, x); if (x.side) p.side = x.side;
          if (+x.points > 0) p.pts = +x.points; if (p.photo) out.photos++; out.updated++;
        }
        E.rerank(W); W.sync.players = now();
      });
    }
    return { ...out, msg: `${out.updated} jugadores al día, ${out.photos} con foto${out.created.length ? `, ${out.created.length} nuevos` : ''}.` };
  }
  const player = (W, x, g, at) => {
    let p = Object.values(W.players).find((q) => q.api === x.id) || E.findPlayer(W, x.name || '', g);
    if (p && p.api && p.api !== x.id) p = null;
    p ||= E.addPlayer(W, { name: x.name || x.short_name || `Jugador ${x.id}`, g, c: x.nationality || '', st: 'new' }, at);
    p.api = x.id; photo(p, x);
    return p.id;
  };
  function convert(W, m, at) {
    const st = ST[m.status], g = m.category === 'women' ? 'F' : 'M', round = +m.round;
    if (!st || !ROUNDS.has(round) || m.draw === 'qualy' || m.draw === 'placement') return null;
    const teams = [m.players?.team_1, m.players?.team_2]; if (teams.some((t) => t?.length !== 2)) return null;
    if (m.winner === 'hidden_free_plan' || m.score === 'hidden_free_plan') throw new E.GameError('Tu plan de Padel API oculta los marcadores de este torneo.', 402);
    const [a, b] = teams.map((t) => t.map((x) => player(W, x, g, at)));
    const sets = (Array.isArray(m.score) ? m.score : []).map((s) => [parseInt(s.team_1, 10), parseInt(s.team_2, 10)]).filter((s) => s.every(Number.isFinite));
    return { id: 'p' + m.id, g, round, a, b, sets, st, w: m.winner === 'team_1' ? 'a' : m.winner === 'team_2' ? 'b' : null, at: day(m.played_at), label: m.schedule_label || '', court: m.court || '' };
  }
  let running = null;
  async function sync(force) {
    const t0 = now(), W0 = await store.get('world');
    const active = E.toursByDate(W0).filter((t) => !t.closedAt && t0 >= t.lock - 3 * DAY && t0 < t.endAt + 5 * DAY);
    if (!active.length) return { msg: 'Ahora no hay ningún torneo en juego.' };
    if (!force && t0 - (W0.sync.at || 0) < 9 * 6e4) return { msg: 'Actualizado hace un momento.' };
    const done = [], missing = []; let remote = null;
    for (const t of active) {
      let api = t.api;
      if (!api) { remote ||= await call('/api/tournaments', { after_date: new Date(t0 - 30 * DAY).toISOString().slice(0, 10) }); api = matchTour(t, remote)?.id; }
      if (!api) { missing.push(t.name); continue; }
      const ms = await call(`/api/tournaments/${api}/matches`, t.cat === 'Finals' ? { draw: 'all' } : { draw: 'main' });
      await store.tx(['world', 'matches:' + t.id], (d) => {
        const W = d.world, doc = (d['matches:' + t.id] ||= { list: {} });
        if (W.tours[t.id].sim) { doc.list = {}; delete W.tours[t.id].sim; }
        W.tours[t.id].api = api;
        for (const m of ms) { const x = convert(W, m, t0); if (x && !doc.list[x.id]?.manual) doc.list[x.id] = x; }
        E.recomputeTour(W, t.id, doc);
      });
      done.push(`${t.name}: ${ms.length} partidos`);
    }
    return { msg: [...done, ...missing.map((n) => `${n}: no lo encuentro en Padel API, pon su número a mano`)].join('. ') };
  }
  const run = (force) => (running ||= (async () => {
    let res;
    try { res = await sync(force); await store.tx(['world'], (d) => { d.world.sync = { ...d.world.sync, at: now(), msg: res.msg, err: null }; }); return res; }
    catch (e) { await store.tx(['world'], (d) => { d.world.sync = { ...d.world.sync, at: now(), err: e.message }; }); if (force) throw e; console.error('Sincronización:', e.message); return { msg: e.message }; }
    finally { running = null; }
  })());
  return Object.assign(run, { players: syncPlayers });
}

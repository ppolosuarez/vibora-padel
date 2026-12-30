import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.js';
import { createApp } from '../server/index.js';

const DAY = 864e5;
let now = Date.UTC(2027, 1, 1, 10);
// Respuestas con la forma documentada por Padel API
const P = (id, name, nationality = 'ESP') => ({ id, name, nationality });
const M = (id, o) => ({ id, category: 'men', draw: 'main', round: 1, status: 'finished', winner: 'team_1', played_at: '2027-02-21', score: [{ team_1: 6, team_2: 4 }, { team_1: '7', team_2: '6(5)' }], players: { team_1: [P(1, 'Arturo Coello'), P(2, 'Agustín Tapia')], team_2: [P(3, 'Alejandro Galán'), P(4, 'Federico Chingotto')] }, ...o });
let hidden = false, photos = '1';
const api = [M(10), M(11, { category: 'women', winner: 'team_2', score: [{ team_1: 1, team_2: 6 }, { team_1: 2, team_2: 6 }], players: { team_1: [P(5, 'Gemma Triay'), P(6, 'Delfina Brea')], team_2: [P(7, 'Beatriz González'), P(8, 'Jugadora Nueva')] } }), M(12, { round: 32, draw: 'qualy' }), M(13, { round: 4, status: 'scheduled', winner: null, score: null })];
const roster = { men: [{ id: 1, name: 'Arturo Coello', ranking: '1', points: 21000, nationality: 'ESP', photo_url: 'https://fotos.test/1.jpg', side: 'drive' }, { id: 90, name: 'Fichaje Nuevo', ranking: '60', points: 1100, nationality: 'ARG', photo_url: 'javascript:alert(1)' }], women: [] };
const fetchFn = async (u, o) => {
  assert.equal(o.headers.Authorization, 'Bearer tok');
  if (u.pathname === '/api/players') return u.searchParams.get('sort_by') ? { ok: false, status: 422, headers: new Headers() } : { ok: true, json: async () => ({ data: roster[u.searchParams.get('category')], meta: { last_page: 1 } }) };
  const data = u.pathname === '/api/tournaments' ? [{ id: 77, name: 'ABU DHABI P1', start_date: '2027-02-15' }, { id: 78, name: 'FIP Silver X', start_date: '2027-02-15' }]
    : u.pathname === '/api/tournaments/77/matches' ? api.map((m) => (hidden ? { ...m, winner: 'hidden_free_plan' } : m)) : assert.fail(u.href);
  return { ok: true, json: async () => ({ data, meta: { last_page: 1 } }) };
};

const targets = [['SQLite', { memory: true }]]; if (process.env.TEST_DATABASE_URL) targets.push(['PostgreSQL', { url: process.env.TEST_DATABASE_URL }]);
for (const [label, cfg] of targets) test(`servidor completo sobre ${label}`, async (t) => {
  now = Date.UTC(2027, 1, 1, 10); hidden = false;
  const store = await openStore(cfg), server = await createApp({ store, env: { PADEL_API_TOKEN: 'tok', ADMIN_CODE: 'secreto', get API_PHOTOS() { return photos; } }, clock: () => now, fetchFn });
  await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  t.after(async () => { server.closeAllConnections(); server.close(); await store.close(); });
  const client = () => { let ck = ''; return async (path, body) => {
    const r = await fetch(base + '/api' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json', cookie: ck }, body: JSON.stringify(body) } : { headers: { cookie: ck } });
    const c = r.headers.get('set-cookie'); if (c) ck = c.split(';')[0];
    return { status: r.status, ...(await r.json().then((d) => (Array.isArray(d) ? { list: d } : d))) };
  }; };
  const ana = client(), leo = client();
  assert.equal((await ana('/me')).status, 401);
  assert.equal((await ana('/auth/register', { name: 'Ana', password: 'corta' })).status, 400);
  assert.equal((await ana('/auth/register', { name: 'Ana', password: 'contraseña1' })).status, 200);
  assert.equal((await leo('/auth/register', { name: 'ana', password: 'contraseña1' })).status, 409);
  assert.equal((await leo('/auth/login', { name: 'Ana', password: 'otra-cosa' })).status, 401);
  assert.equal((await leo('/auth/register', { name: 'Leo', password: 'contraseña2' })).status, 200);

  const { id } = await ana('/leagues', { name: 'Los del club' }); let L = await ana('/league/' + id);
  assert.equal((await leo('/league/' + id)).status, 403);
  assert.equal((await leo('/leagues/join', { code: L.code.toLowerCase() })).id, id);
  assert.equal((await leo('/leagues/join', { code: L.code })).status, 400);
  const W = await ana('/world'); assert.equal(W.players.length, 200);
  const price = (pid) => W.players.find((p) => p.id === pid).price;

  // Pujas simultáneas: no se pierde ninguna. Y nadie ve las pujas de otros.
  const picks = L.market.list.filter((x) => price(x) < 7e6).slice(0, 3);
  const all = await Promise.all(picks.flatMap((pid) => [ana(`/league/${id}/bid`, { pid, amt: price(pid) }), leo(`/league/${id}/bid`, { pid, amt: price(pid) + 1000 })]));
  assert.ok(all.every((r) => r.status === 200));
  L = await ana('/league/' + id); for (const pid of picks) { assert.equal(L.market.count[pid], 2); assert.equal(L.market.mine[pid], price(pid)); }
  now = L.market.closeAt + 1; L = await ana('/league/' + id); for (const pid of picks) assert.equal(L.owned[pid].uid, 'leo');
  assert.equal((await ana(`/league/${id}/lineup`, { M: [picks[0], null, null], F: [null, null, null] })).status, 400);
  assert.equal((await ana(`/league/${id}/constructor`, {})).status, 404);

  // Administración y resultados desde la API
  assert.equal((await ana('/admin/sync', {})).status, 403); assert.equal((await ana('/account/admin', { code: 'no' })).status, 403);
  assert.equal((await ana('/account/admin', { code: 'secreto' })).status, 200);
  now = Date.UTC(2027, 1, 22, 1); hidden = true; assert.match((await ana('/admin/sync', {})).error, /oculta los marcadores/); hidden = false;
  assert.match((await ana('/admin/sync', {})).msg, /Abu Dhabi P1: 4 partidos/);
  let ms = (await ana('/matches/abudhabi')).list; assert.equal(ms.length, 3); assert.deepEqual(ms.find((m) => m.id === 'p10').sets, [[6, 4], [7, 6]]);
  const news = (await ana('/admin')).news; assert.equal(news.length, 1);
  assert.equal((await ana('/admin/link', { from: news[0].id, to: 'paula-josemaria-martin' })).status, 200);
  const pl = await ana('/player/paula-josemaria-martin'); assert.equal(pl.tours[0].pts, Math.round((5 + 2 + 8) * 1.25));
  assert.match((await ana('/admin/sync', {})).msg, /4 partidos/); assert.equal((await ana('/admin')).news.length, 0);
  assert.match((await ana('/admin/syncplayers', {})).msg, /1 con foto, 1 nuevos/);
  let w2 = (await ana('/world')).players; const coello = w2.find((p) => p.id === 'arturo-coello'); assert.equal(coello.photo, 'https://fotos.test/1.jpg'); assert.equal(coello.rp, 21000);
  assert.equal(w2.find((p) => p.id === 'fichaje-nuevo').photo, undefined);
  const px = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal((await leo('/admin/photo', { pid: 'juan-lebron', data: px })).status, 403);
  assert.equal((await ana('/admin/photo', { pid: 'juan-lebron', data: 'data:image/svg+xml;base64,AAAA' })).status, 400);
  const { photo } = await ana('/admin/photo', { pid: 'juan-lebron', data: px }); const im = await fetch(base + photo); assert.equal(im.headers.get('content-type'), 'image/png'); assert.equal((await im.arrayBuffer()).byteLength, 8);
  now += DAY; L = await ana('/league/' + id); assert.ok(L.log.some((x) => x.type === 'pay')); assert.ok(L.lineups.abudhabi.ana);

  now = Date.UTC(2027, 2, 6);
  // Resultado a mano, recuperar contraseña y salir de la liga
  assert.equal((await ana('/admin/match', { tid: 'gijon', a: ['arturo-coello', 'agustin-tapia'], b: ['juan-lebron', 'jon-sanz'], round: 2, st: 'finished', sets: [[6, 4], [6, 7]] })).status, 400);
  assert.equal((await ana('/admin/match', { tid: 'gijon', a: ['arturo-coello', 'agustin-tapia'], b: ['juan-lebron', 'jon-sanz'], round: 2, st: 'finished', sets: [[6, 4], [6, 2]] })).status, 200);
  const { password } = await ana('/account/resetpw', { name: 'Leo' }); assert.equal((await leo('/me')).status, 401);
  assert.equal((await leo('/auth/login', { name: 'leo', password })).status, 200);
  assert.equal((await ana(`/league/${id}/kick`, { uid: 'leo' })).status, 200); assert.equal((await leo('/me')).leagues.length, 0);
  const x = await fetch(base + '/api/auth/login', { method: 'POST', body: '{}' }); assert.equal(x.status, 415);
  assert.equal((await fetch(base + '/..%2fpackage.json')).status, 404);
});

test('sin API_PHOTOS solo se ven las fotos subidas a mano', async () => {
  const { handle, ensureWorld } = await import('../shared/api.js'), store = await openStore({ memory: true }); await ensureWorld(store, now);
  await store.tx(['world'], (d) => { d.world.players['arturo-coello'].photo = 'https://x.test/1.jpg'; Object.assign(d.world.players['juan-lebron'], { photo: '/photo/juan-lebron', up: 1 }); });
  const see = async (opts) => (await handle({ store, uid: 'a', method: 'GET', path: '/world', now, opts })).players.filter((p) => p.photo).map((p) => p.id).sort();
  assert.deepEqual(await see({}), ['juan-lebron']); assert.deepEqual(await see({ photos: true }), ['arturo-coello', 'juan-lebron']);
});

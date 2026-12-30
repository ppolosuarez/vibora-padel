import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, scrypt as _s, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openStore } from './store.js';
import { makeSync } from './sync.js';
import { handle, ensureWorld } from '../shared/api.js';
import { GameError } from '../shared/engine.js';

const scrypt = promisify(_s), sha = (x) => createHash('sha256').update(x).digest('hex');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
const YEAR = 180 * 864e5;
const err = (m, s) => { throw new GameError(m, s); };
const same = (a, b) => timingSafeEqual(Buffer.from(sha(a), 'hex'), Buffer.from(sha(b), 'hex'));

export async function createApp({ store, env = process.env, clock = Date.now, fetchFn } = {}) {
  await ensureWorld(store, clock());
  const sync = env.PADEL_API_TOKEN ? makeSync({ store, token: env.PADEL_API_TOKEN, now: clock, fetchFn }) : null;
  const opts = { sim: env.ALLOW_SIM === '1', photos: env.API_PHOTOS === '1', api: !!sync, sync, syncPlayers: sync?.players };

  // Límite de intentos por clave (usuario, o dirección de red)
  const hits = new Map();
  const limit = (key, max, ms) => {
    const t = Date.now(); if (hits.size > 5000) for (const [k, v] of hits) if (v.until < t) hits.delete(k);
    const h = hits.get(key); if (!h || h.until < t) hits.set(key, { n: 1, until: t + ms });
    else if (++h.n > max) err('Demasiados intentos. Espera unos minutos.', 429);
  };
  const ip = (req) => (env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress;
  const cookie = (req) => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
  const setCookie = (req, res, v, age) => res.setHeader('Set-Cookie', `sid=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
  const hash = async (pw, salt = randomBytes(16).toString('hex')) => ({ salt, hash: (await scrypt(pw, salt, 32)).toString('hex') });

  async function session(req) {
    const s = cookie(req); if (!s) return null;
    const d = await store.get('sess:' + sha(s)); if (!d || d.exp < Date.now()) return null;
    const u = await store.get('user:' + d.uid); return u && u.ver === d.ver ? u : null;
  }
  async function auth(req, res, action, body) {
    if (action === 'logout') { const s = cookie(req); if (s) await store.del('sess:' + sha(s)); setCookie(req, res, '', 0); return { ok: true }; }
    const name = String(body.name || '').trim(), uid = name.toLowerCase(), pw = String(body.password || '');
    let u;
    if (action === 'register') {
      if (!/^[\p{L}\p{N}_-]{3,20}$/u.test(name) || uid.startsWith('__')) err('El nombre va de 3 a 20 letras o números, sin espacios.');
      if (pw.length < 8 || pw.length > 200) err('La contraseña necesita al menos 8 caracteres.');
      limit('reg:' + ip(req), 10, 36e5);
      const h = await hash(pw);
      u = await store.tx(['user:' + uid], (d) => { if (d['user:' + uid]) err('Ese nombre ya está cogido.', 409); return (d['user:' + uid] = { uid, name, ...h, ver: 1, leagues: [] }); });
    } else if (action === 'login') {
      limit('u:' + uid, 15, 9e5); limit('ip:' + ip(req), 60, 9e5);
      u = pw.length <= 200 ? await store.get('user:' + uid) : null;
      const h = await hash(pw, u?.salt || 'x');
      if (!u || !same(h.hash, u.hash)) err('Nombre o contraseña incorrectos.', 401);
    } else err('No encontrado.', 404);
    const s = randomBytes(32).toString('base64url');
    await store.tx(['sess:' + sha(s)], (d) => { d['sess:' + sha(s)] = { uid, ver: u.ver, exp: Date.now() + YEAR }; });
    setCookie(req, res, s, YEAR / 1000);
    return { ok: true };
  }
  async function account(u, action, body) {
    if (action === 'admin') {
      limit('adm:' + u.uid, 8, 36e5);
      if (!env.ADMIN_CODE || !same(String(body.code || ''), env.ADMIN_CODE)) err('Código incorrecto.', 403);
      await store.tx(['user:' + u.uid], (d) => { d['user:' + u.uid].admin = true; }); return { ok: true };
    }
    if (action === 'resetpw') { // solo administradores
      if (!u.admin) err('Solo para administradores.', 403);
      const uid = String(body.name || '').trim().toLowerCase(), pw = randomBytes(6).toString('base64url'), h = await hash(pw);
      await store.tx(['user:' + uid], (d) => { const x = d['user:' + uid] || err('No existe ese usuario.', 404); Object.assign(x, h); x.ver++; });
      return { password: pw };
    }
    if (action === 'password') {
      limit('pw:' + u.uid, 10, 36e5);
      const pw = String(body.next || ''); if (pw.length < 8 || pw.length > 200) err('La contraseña necesita al menos 8 caracteres.');
      if (!same((await hash(String(body.old || '').slice(0, 200), u.salt)).hash, u.hash)) err('La contraseña actual no es esa.', 403);
      const h = await hash(pw); await store.tx(['user:' + u.uid], (d) => { Object.assign(d['user:' + u.uid], h); d['user:' + u.uid].ver++; }); return { ok: true };
    }
    err('No encontrado.', 404);
  }
  const readBody = async (req) => {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) err('Se esperaba JSON.', 415); // también frena envíos desde otras webs
    let s = ''; for await (const c of req) { s += c; if (s.length > 3e5) err('Demasiado grande.', 413); }
    try { const j = JSON.parse(s || '{}'); return j && typeof j === 'object' ? j : {}; } catch { err('JSON no válido.'); }
  };
  async function api(req, res, url) {
    const p = url.pathname.slice(4), get = req.method === 'GET';
    if (!get && req.method !== 'POST') err('No encontrado.', 404);
    const body = get ? {} : await readBody(req);
    if (p.startsWith('/auth/') && !get) return auth(req, res, p.slice(6), body);
    const u = await session(req);
    if (p.startsWith('/account/') && !get) return account(u || err('Entra en tu cuenta.', 401), p.slice(9), body);
    if (sync && get && p === '/world') sync(false).catch(() => {}); // si toca, actualiza en segundo plano
    return handle({ store, uid: u?.uid, isAdmin: !!u?.admin, method: req.method, path: decodeURIComponent(p), body, now: clock(), opts });
  }
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:${env.API_PHOTOS === '1' ? ' https:' : ''}`);
    try {
      if (url.pathname === '/healthz') return res.end('ok');
      if (url.pathname.startsWith('/api/')) {
        const out = await api(req, res, url);
        res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
        return res.end(JSON.stringify(out ?? { ok: true }));
      }
      if (url.pathname.startsWith('/photo/')) {
        const f = await store.get('photo:' + url.pathname.slice(7));
        if (!f) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', 'image/' + f.type); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        return res.end(Buffer.from(f.b64, 'base64'));
      }
      const name = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
      const file = await readFile(path.join(ROOT, 'public', name)).catch(() => null);
      if (!file) { res.statusCode = 404; return res.end('No encontrado'); }
      res.setHeader('Content-Type', MIME[path.extname(name)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-cache');
      res.end(file);
    } catch (e) {
      if (!(e instanceof GameError) && !(e instanceof URIError)) console.error(e);
      res.statusCode = e.status || (e instanceof URIError ? 400 : 500);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: e instanceof GameError ? e.message : 'Algo ha fallado en el servidor.' }));
    }
  });
  if (sync) { // resultados cada 10 minutos; fotos y ranking una vez a la semana
    const tick = async () => { await sync(false); const at = (await store.get('world')).sync.players || 0; if (clock() - at > 7 * 864e5) await sync.players(); };
    const safe = () => tick().catch((e) => console.error('Padel API:', e.message));
    setInterval(safe, 6e5).unref(); if (!fetchFn) safe();
  }
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL && !process.env.DATA_DIR) console.warn('Aviso: sin DATABASE_URL ni DATA_DIR, los datos se pierden en cada despliegue.');
  const store = await openStore({ url: process.env.DATABASE_URL, dir: process.env.DATA_DIR || './data' });
  const server = await createApp({ store }), port = process.env.PORT || 3000;
  server.listen(port, () => console.log(`Listo en http://localhost:${port}`));
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => server.close(async () => { await store.close(); process.exit(0); }) && server.closeIdleConnections());
}

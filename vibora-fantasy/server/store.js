// Guarda documentos JSON en PostgreSQL (DATABASE_URL) o en un archivo SQLite (DATA_DIR).
import { mkdirSync } from 'node:fs';

const run = async (docs, keys, fn) => {
  const before = Object.fromEntries(keys.map((k) => [k, JSON.stringify(docs[k] ?? null)]));
  const res = await fn(docs);
  // Se copia el resultado para que nadie toque los documentos ya guardados
  const out = res === undefined ? undefined : JSON.parse(JSON.stringify(res));
  return [keys.map((k) => [k, JSON.stringify(docs[k] ?? null)]).filter(([k, v]) => v !== before[k]), out];
};

export async function openStore({ url, dir = './data', memory = false } = {}) {
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: 8 });
    pool.on('error', (e) => console.error('PostgreSQL:', e.message));
    await pool.query('CREATE TABLE IF NOT EXISTS docs (key text PRIMARY KEY, val text NOT NULL)');
    return {
      async get(k) { const r = await pool.query('SELECT val FROM docs WHERE key=$1', [k]); return r.rows[0] ? JSON.parse(r.rows[0].val) : null; },
      async del(k) { await pool.query('DELETE FROM docs WHERE key=$1', [k]); },
      async tx(keys, fn) {
        keys = [...new Set(keys)].sort();
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const docs = {};
          for (const k of keys) { // siempre en el mismo orden: así no se bloquean entre sí
            await c.query("INSERT INTO docs VALUES ($1,'null') ON CONFLICT DO NOTHING", [k]);
            docs[k] = JSON.parse((await c.query('SELECT val FROM docs WHERE key=$1 FOR UPDATE', [k])).rows[0].val);
          }
          const [changed, out] = await run(docs, keys, fn);
          for (const [k, v] of changed) await c.query('UPDATE docs SET val=$2 WHERE key=$1', [k, v]);
          await c.query("DELETE FROM docs WHERE key=ANY($1) AND val='null'", [keys]);
          await c.query('COMMIT');
          return out;
        } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
      },
      close: () => pool.end(),
    };
  }
  const { DatabaseSync } = await import('node:sqlite');
  if (!memory) mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(memory ? ':memory:' : `${dir}/vibora.db`);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS docs (key text PRIMARY KEY, val text NOT NULL)');
  const sel = db.prepare('SELECT val FROM docs WHERE key=?'), del = db.prepare('DELETE FROM docs WHERE key=?');
  const put = db.prepare('INSERT INTO docs VALUES (?,?) ON CONFLICT(key) DO UPDATE SET val=excluded.val');
  const read = (k) => { const r = sel.get(k); return r ? JSON.parse(r.val) : null; };
  let queue = Promise.resolve();
  return {
    async get(k) { return read(k); },
    async del(k) { del.run(k); },
    tx(keys, fn) {
      keys = [...new Set(keys)];
      const job = queue.then(async () => {
        const [changed, out] = await run(Object.fromEntries(keys.map((k) => [k, read(k)])), keys, fn);
        db.exec('BEGIN');
        try { for (const [k, v] of changed) v === 'null' ? del.run(k) : put.run(k, v); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
        return out;
      });
      queue = job.catch(() => {});
      return job;
    },
    close: () => db.close(),
  };
}

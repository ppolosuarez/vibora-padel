import { start } from './app.js';

async function api(path, body) {
  let r;
  try { r = await fetch('/api' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined); }
  catch { throw new Error('No hay conexión. Revisa tu red y vuelve a intentarlo.'); }
  const j = await r.json().catch(() => ({ error: 'El servidor no responde bien. Prueba en un momento.' }));
  if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status });
  return j;
}
start({ api });

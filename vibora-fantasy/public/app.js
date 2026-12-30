// Interfaz. `api(ruta, cuerpo?)` habla con el servidor o, en la demo, con el motor en memoria.
import { MARK } from './logo.js';
import { flag, tier, bust, court, ballBadge } from './art.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const M = (n) => (Math.abs(n) >= 1e6 ? (n / 1e6).toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: Math.abs(n) < 1e7 ? 2 : 1 }) + ' M' : Math.round(n / 1000).toLocaleString('es-ES') + ' mil');
const eur = (n) => Math.round(n).toLocaleString('es-ES', { useGrouping: 'always' }) + ' €';
const delta = (d) => (d ? `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${M(Math.abs(d))}</span>` : '<span>sin cambios</span>');
const TZ = 'Europe/Madrid';
const df = (o) => (ms) => new Date(ms).toLocaleString('es-ES', { timeZone: TZ, ...o });
const dDay = df({ day: 'numeric' }), dMon = df({ month: 'short' }), dLong = df({ weekday: 'long', day: 'numeric', month: 'long' }), dHour = df({ hour: '2-digit', minute: '2-digit' }), dShort = df({ day: 'numeric', month: 'short' });
const ROUNDS = { 1: 'Final', 2: 'Semifinales', 4: 'Cuartos', 8: 'Octavos', 16: 'Dieciseisavos', 32: 'Primera ronda', 0: 'Fase de grupos' };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

const I = {
  team: '<svg viewBox="0 0 24 24"><path d="M6 3h12l3 18H3ZM4.500 12h15M12 12v9M5.300 7h13.400"/></svg>',
  market: '<svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4"/></svg>',
  league: '<svg viewBox="0 0 24 24"><path d="M4 20v-7h5v7M9 20V5h6v15M15 20v-9h5v9M3 20h18"/></svg>',
  tours: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>', x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
const TABS = [['team', 'Equipo'], ['market', 'Mercado'], ['league', 'Liga'], ['tours', 'Torneos']];

let api, opts, me, W, L, P = {}, tab = 'team', mk = 'day', flt = { q: '', g: '', own: 'free', sort: 'price', n: 40 }, tourSel = 'all', busy = false;
const mem = (k, v) => { try { if (v === undefined) return localStorage.getItem('vb_' + k); localStorage.setItem('vb_' + k, v); } catch { return null; } };

function toast(t) { const e = $('#toast'); e.textContent = t; if (e.showPopover) { e.popover = 'manual'; e.hidePopover?.(); e.showPopover(); } e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => { e.classList.remove('on'); e.hidePopover?.(); }, 3800); }
async function act(fn, ok) { if (busy) return; busy = true; try { const r = await fn(); if (ok) toast(ok); return r ?? true; } catch (e) { if (e.status === 401) return boot(); toast(e.message); } finally { busy = false; } }
async function load() {
  W = await api('/world'); P = Object.fromEntries(W.players.map((p) => [p.id, p]));
  const ids = me.leagues.map((l) => l.id), id = [L?.id, mem('league'), ids[0]].find((x) => ids.includes(x));
  L = id ? await api('/league/' + id) : null; if (id) mem('league', id);
}
const post = (what, body) => api(`/league/${L.id}/${what}`, body);
const pl = (id) => P[id] || { id, n: 'Jugador nuevo', s: 'Nuevo', g: '', c: '', price: 0, d: 0, total: 0 };
const face = (p, x = '') => `<span class="face t${tier(p)}">${bust(p)}${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}${x}</span>`;
const card = (p, attr, extra = '') => `<button class="card" ${attr}>${extra}${face(p, flag(p.c) + (p.st === 'inj' ? '<span class="st">Lesión</span>' : ''))}<span class="nm">${esc(p.s)}</span><span class="pr">${M(p.price)}</span></button>`;
const spark = (h) => { if (!h || h.length < 2) return '<span class="spark"></span>'; const lo = Math.min(...h), hi = Math.max(...h), y = (v) => (hi === lo ? 14 : 25 - ((v - lo) / (hi - lo)) * 22); return `<svg class="spark" viewBox="0 0 84 28" aria-hidden="true"><polyline points="${h.map((v, i) => `${((i / (h.length - 1)) * 84).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(${h.at(-1) >= h[0] ? (hi === lo ? '--dim' : '--up') : '--down'})" stroke-width="2" stroke-linejoin="round"/></svg>`; };
const HUE = ['#0d6b4a', '#a83a1e', '#2563b8', '#7a4a9e', '#8a6a10', '#1c7f8c', '#b0305c', '#4d5f56'];
const av = (uid, name) => `<span class="av" style="background:${HUE[[...String(uid)].reduce((a, c) => a + c.charCodeAt(0), 0) % 8]}">${esc([...name].slice(0, 2).join(''))}</span>`;
const nameOf = (uid) => (uid === L.uid ? 'Tú' : L.managers[uid] || 'Alguien');
const nextTour = () => W.tours.find((t) => t.status === 'live') || W.tours.find((t) => t.status === 'next');
const mine = () => Object.keys(L.owned).filter((id) => L.owned[id].uid === L.uid).map(pl).sort((a, b) => b.price - a.price);
function until(ms) { const h = Math.max(0, (ms - W.now) / 36e5); return h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} días`; }

// ---------- Pantallas ----------
const cell = (p, right) => `<span class="r">${right || `<span class="price">${M(p.price)}</span><span class="d">${delta(p.d)}</span>`}</span>`;
const val = (t, sub = '') => `<span class="price">${t}</span><span class="d dim">${sub}</span>`;
const playerRow = (p, right, extra = '', sp) => `<li><button class="pl ${sp ? 'withs' : ''}" data-p="${p.id}">${face(p)}<span><span class="nm">${esc(p.n)}</span><span class="meta">${flag(p.c)}${p.r ? `<span>nº ${p.r}</span>` : ''}${p.total ? `<span>${plural(p.total, 'punto', 'puntos')}</span>` : ''}${p.st === 'inj' ? '<span class="tag hot">Lesión</span>' : ''}${extra}</span></span>${sp ? spark(p.h) : ''}${cell(p, right)}</button></li>`;

function viewTeam() {
  const t = nextTour(), lu = L.me.lineup, inLu = new Set([...lu.M, ...lu.F]), last = W.tours.filter((x) => L.lineups[x.id] && x.has).at(-1)?.id;
  const me0 = L.standings.find((x) => x.uid === L.uid), shown = t?.status === 'live' && L.lineups[t.id]?.[L.uid];
  const slot = (g) => lu[g].map((id, i) => { const p = id && pl(id); return p ? card(p, `data-slot="${g}${i}" aria-label="${esc(p.n)}, titular. Cambiar"`, L.me.cap === id ? ballBadge : '') : `<button class="card none" data-slot="${g}${i}"><i>+</i>Elegir</button>`; }).join('');
  const n = [...inLu].filter(Boolean).length, bench = mine().filter((p) => !inLu.has(p.id));
  const msg = !t ? 'Temporada terminada' : t.status === 'live' ? `${esc(t.name)}, en juego` : `${esc(t.name)}, en ${until(t.lock)}`;
  const sub = !t ? '' : t.status === 'live' ? (shown ? `Llevas ${plural(shown.total, 'punto', 'puntos')}. Los cambios cuentan para el siguiente torneo.` : 'Entraste con el torneo empezado: puntúas desde el siguiente.') : `La alineación se cierra el ${dLong(t.lock - 1)} a medianoche.`;
  return `<div class="stats"><div><span>Posición</span><b>${me0.pos}.º</b> <small>de ${L.standings.length}</small></div><div><span>Puntos</span><b>${me0.total}</b></div><div><span>Valor</span><b>${M(me0.value)}</b></div><div><span>Plantilla</span><b>${mine().length}</b> <small>de ${W.rules.squadMax}</small></div></div>
  <div class="split"><div class="stage"><div class="bar"><div><b>${msg}</b><p>${sub}</p></div>${n < 6 ? `<span class="tag hot">${6 - n === 1 ? 'Falta 1 titular' : `Faltan ${6 - n} titulares`}</span>` : !L.me.cap ? '<span class="tag hot">Elige capitán</span>' : ''}</div><div class="field">${court}<div class="line"><span class="side-l">Chicos</span>${slot('M')}</div><div class="line"><span class="side-l">Chicas</span>${slot('F')}</div></div></div>
  <div class="col"><section class="panel"><div class="row"><h2>Banquillo</h2></div>${bench.length ? `<ul class="list">${bench.map((p) => playerRow(p, '', saleTag(p.id))).join('')}</ul>` : '<p class="empty">Todos tus jugadores son titulares. Ficha suplentes en el mercado por si alguien se lesiona.</p>'}</section>
  <section class="panel"><div class="row"><h2>${last ? esc(W.tours.find((x) => x.id === last).name) : 'Últimos puntos'}</h2>${last && L.lineups[last][L.uid] ? `<span class="big">${L.lineups[last][L.uid].total} pts</span>` : ''}</div>${last && L.lineups[last][L.uid] ? lineupPts(L.lineups[last][L.uid]) : '<p class="empty">Aquí verás los puntos de cada titular cuando se juegue vuestro primer torneo.</p>'}</section></div></div>`;
}
const saleTag = (id) => (L.market.sales[id] ? '<span class="tag">En venta</span>' : '');
const lineupPts = (x) => `<ul class="list">${x.rows.map((r) => { const p = pl(r.id); return playerRow(p, val(r.pts, r.played ? 'pts' : 'no jugó'), `${r.cap ? '<span class="tag ball">Capitán ×2</span> ' : ''}${r.pair ? '<span class="tag">Pareja +20 %</span>' : ''}`); }).join('') || '<li class="empty">No alineó a nadie.</li>'}</ul>`;

function viewMarket() {
  const offers = L.offers.filter((o) => o.to === L.uid), out = L.offers.filter((o) => o.from === L.uid);
  const segs = [['day', 'Hoy'], ['ops', `Ofertas${offers.length ? ` (${offers.length})` : ''}`], ['all', 'Todos los jugadores']];
  let body = '';
  if (mk === 'day') {
    const mc = (id) => { const p = pl(id), b = L.market.mine[id], c = L.market.count[id] || 0, s = L.market.sales[id]; return `<button class="mc" data-p="${id}">${face(p, flag(p.c) + (p.st === 'inj' ? '<span class="st">Lesión</span>' : ''))}<span class="in"><span class="nm">${esc(p.n)}</span><span class="meta"><span>nº ${p.r}</span><span>${plural(p.total, 'punto', 'puntos')}</span></span><span class="two"><span><span class="price">${M(s ? s.ask : p.price)}</span><span class="small">${s ? `vende ${esc(nameOf(s.uid))}` : delta(p.d)}</span></span>${spark(p.h).replace('viewBox', 'style="width:62px" viewBox')}</span><span class="cta ${b ? 'on' : ''}">${b ? `Tu puja: ${M(b)}` : s?.uid === L.uid ? 'Es tuyo' : `Pujar${c ? ` (${plural(c, 'puja', 'pujas')})` : ''}`}</span></span></button>`; };
    const free = L.market.list.filter((id) => !L.owned[id]), sales = Object.keys(L.market.sales);
    const part = (g, h) => { const x = free.filter((id) => pl(id).g === g).sort((a, b) => pl(b).price - pl(a).price); return `<div class="sub"><h2>${h}</h2></div>${x.length ? `<div class="grid">${x.map(mc).join('')}</div>` : '<p class="empty">Hoy no queda nadie en este cuadro.</p>'}`; };
    body = `<div class="clock"><b>Cierra en ${until(L.market.closeAt)}</b><p>El ${dLong(L.market.closeAt)} a las ${dHour(L.market.closeAt)}. Gana la puja más alta y nadie ve las cifras hasta entonces.</p></div>${part('M', 'Chicos')}${part('F', 'Chicas')}<div class="sub"><h2>En venta por mánagers</h2></div>${sales.length ? `<div class="grid">${sales.map(mc).join('')}</div>` : '<p class="empty">Nadie ha puesto jugadores a la venta. Los tuyos los vendes desde su ficha.</p>'}`;
  } else if (mk === 'ops') {
    body = `<div class="halves"><section class="panel"><div class="row"><h2>Te ofrecen</h2></div><ul class="list">${offers.map((o) => { const p = pl(o.pid); return `<li style="padding:12px 0"><div class="row" style="flex-wrap:nowrap">${face(p).replace('class="face', 'class="th face')}<div class="grow"><h3>${esc(p.n)}</h3><p class="small dim">${o.from === 'market' ? 'El mercado' : esc(nameOf(o.from))} ofrece ${eur(o.amt)}. Vale ${eur(p.price)}.</p></div></div><div class="row" style="margin-top:10px"><button class="btn grow" data-yes="${o.id}">Aceptar</button><button class="btn alt grow" data-no="${o.id}">Rechazar</button></div></li>`; }).join('') || '<li class="empty">No tienes ofertas. Pon a alguien a la venta y el mercado te hará una en el próximo cierre.</li>'}</ul></section>
    <section class="panel"><div class="row"><h2>Tus pujas y ofertas</h2></div><ul class="list">${Object.entries(L.market.mine).map(([id, a]) => playerRow(pl(id), val(M(a), 'puja'))).join('')}${out.map((o) => `<li style="padding:12px 0"><div class="row"><div class="grow"><h3>${esc(pl(o.pid).n)}</h3><p class="small dim">${eur(o.amt)} a ${esc(nameOf(o.to))}, hasta el ${dShort(o.exp)}</p></div><button class="btn alt" data-no="${o.id}">Retirar</button></div></li>`).join('')}${!out.length && !Object.keys(L.market.mine).length ? '<li class="empty">No has pujado por nadie.</li>' : ''}</ul></section></div>`;
  } else body = `<div class="filters"><label>Buscar<input id="fq" value="${esc(flt.q)}" placeholder="Nombre o país" autocomplete="off"></label><label>Cuadro<select id="fg"><option value="">Todos</option><option value="M">Chicos</option><option value="F">Chicas</option></select></label><label>Situación<select id="fo"><option value="">Todos</option><option value="free">Libres</option><option value="own">Con dueño</option></select></label></div><div class="row" style="margin-bottom:12px"><div class="seg" role="group" aria-label="Ordenar">${[['price', 'Precio'], ['total', 'Puntos'], ['d', 'Suben más'], ['value', 'Puntos por millón']].map(([k, n]) => `<button data-sort="${k}" aria-pressed="${flt.sort === k}">${n}</button>`).join('')}</div></div><div class="panel" id="all"></div>`;
  return `<div class="head"><h1>Mercado</h1><div class="seg">${segs.map(([k, n]) => `<button data-mk="${k}" aria-pressed="${mk === k}">${n}</button>`).join('')}</div></div>${body}`;
}
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function fillAll() {
  const q = plain(flt.q), key = { price: (p) => p.price, total: (p) => p.total, d: (p) => p.d / p.price, value: (p) => p.total / p.price }[flt.sort];
  const list = W.players.filter((p) => (!q || plain(`${p.n} ${p.c}`).includes(q)) && (!flt.g || p.g === flt.g) && (!flt.own || (flt.own === 'own') === !!L.owned[p.id])).sort((a, b) => key(b) - key(a));
  $('#all').innerHTML = `<ul class="list">${list.slice(0, flt.n).map((p) => playerRow(p, '', L.owned[p.id] ? `<span class="tag">${esc(nameOf(L.owned[p.id].uid))}</span>` : '', 1)).join('') || '<li class="empty">Nadie cumple esos filtros.</li>'}</ul>${list.length > flt.n ? `<p style="padding:16px 0"><button class="btn alt" data-more>Ver más (${list.length - flt.n})</button></p>` : ''}`;
}

function viewLeague() {
  const played = Object.keys(L.lineups).filter((t) => W.tours.some((x) => x.id === t));
  let rows = L.standings; if (tourSel !== 'all' && !played.includes(tourSel)) tourSel = 'all';
  if (tourSel !== 'all') { rows = rows.map((r) => ({ ...r, total: r.by[tourSel] || 0 })).sort((a, b) => b.total - a.total); rows.forEach((r, i) => { r.pos = i && rows[i - 1].total === r.total ? rows[i - 1].pos : i + 1; }); }
  const pic = (x) => (x.pid ? face(pl(x.pid)).replace('class="face', 'class="th face') : x.uid ? av(x.uid, L.managers[x.uid] || '?') : `<span class="av" style="background:var(--g8)">${I.tours.replace('<svg', '<svg width="22" height="22" fill="none" stroke="#fff" stroke-width="2"')}</span>`);
  return `<div class="head"><h1>${esc(L.name)}</h1><button class="btn alt" data-copy="${esc(L.code)}">Invitar con el código <b>${esc(L.code)}</b></button></div>
  <div class="halves"><section class="panel"><div class="row"><h2>Clasificación</h2><select id="ts" aria-label="Torneo" style="width:auto;margin:0"><option value="all">General</option>${played.map((t) => `<option value="${t}">${esc(W.tours.find((x) => x.id === t).name)}</option>`).join('')}</select></div>
  <table><thead><tr><th></th><th>Mánager</th><th class="n">Equipo</th><th class="n">Puntos</th></tr></thead><tbody>${rows.map((r) => `<tr class="${r.uid === L.uid ? 'me' : ''}"><td class="pos">${r.pos}</td><td><button class="who" data-mgr="${esc(r.uid)}">${av(r.uid, r.name)}${esc(r.name)}</button></td><td class="n">${M(r.value)}</td><td class="n big">${r.total}</td></tr>`).join('')}</tbody></table>
  ${rows.length < 2 ? '<p class="empty">De momento estás solo. Pasa el código a tus amigos para que entren.</p>' : ''}</section>
  <section class="panel"><div class="row"><h2>Actividad</h2></div><ul class="list feed">${L.log.slice(0, 25).map((x) => `<li>${pic(x)}<span>${logText(x)} <time>${dShort(x.at)}</time></span></li>`).join('') || '<li class="empty">Sin movimientos.</li>'}</ul></section></div>`;
}
function logText(x) {
  const w = `<b>${esc(x.uid ? nameOf(x.uid) : '')}</b>`, p = x.pid ? `<b>${esc(pl(x.pid).n)}</b>` : '', yo = x.uid === L.uid, t = esc(W.tours.find((t) => t.id === x.tid)?.name || 'un torneo');
  const de = x.from ? ` a ${x.from === L.uid ? 'ti' : esc(nameOf(x.from))}` : '';
  return { join: `${w} ${yo ? 'has' : 'ha'} entrado en la liga.`, leave: `<b>${esc(x.name)}</b> ha dejado la liga.`, buy: `${w} ${yo ? 'has fichado' : 'ha fichado'} a ${p}${de ? ` (comprado${de})` : ''} por ${eur(x.amt)}${x.n > 1 ? `, con ${x.n} pujas` : ''}.`, sold: `${w} ${yo ? 'has vendido' : 'ha vendido'} a ${p} al mercado por ${eur(x.amt)}.`, clause: `Clausulazo: ${w} ${yo ? 'le has quitado' : 'le ha quitado'} a ${p}${de} pagando ${eur(x.amt)}.`, lock: `Alineaciones cerradas para ${t}.`, pay: `${t} terminado. ${x.uid ? `${w} ${yo ? 'has hecho' : 'ha hecho'} la mejor puntuación, ${x.pts}.` : ''} Premios repartidos.` }[x.type] || '';
}

function viewTours() {
  const name = { live: '<span class="tag hot">En juego</span>', done: '<span class="tag">Terminado</span>', next: '' }, mon = df({ month: 'long' });
  const row = (t) => `<li><button class="tour" data-t="${t.id}"><span class="date">${dDay(t.lock)}<span>${dMon(t.lock)}</span></span><span><h3>${esc(t.name)}</h3><span class="meta"><span>${esc(t.place)}</span>${name[t.status]}${t.sim ? '<span class="tag">Simulado</span>' : ''}</span></span><span class="r">${L?.lineups[t.id]?.[L.uid] && t.has ? `<span class="big">${L.lineups[t.id][L.uid].total}</span> <span class="small dim">pts</span>` : `<span class="cat ${t.cat}">${t.cat}</span>`}</span></button></li>`;
  const by = Object.groupBy ? Object.groupBy(W.tours, (t) => mon(t.lock)) : W.tours.reduce((a, t) => ((a[mon(t.lock)] ||= []).push(t), a), {}), ms = Object.entries(by), half = Math.ceil(ms.length / 2);
  const block = ([m, ts]) => `<section class="panel"><h2 style="margin-bottom:6px">${m[0].toUpperCase() + m.slice(1)}</h2><ul class="list">${ts.map(row).join('')}</ul></section>`;
  return `<div class="head"><h1>Torneos 2027</h1><p class="dim">P1: +25 % de puntos. Majors y Finals: +50 %.</p></div><div class="halves" style="grid-template-columns:${innerWidth > 1080 ? '1fr 1fr' : '1fr'}"><div class="col">${ms.slice(0, half).map(block).join('')}</div><div class="col">${ms.slice(half).map(block).join('')}</div></div>`;
}

function render(keep) {
  if (!me) return door();
  if (!L) return noLeague();
  const n = L.offers.filter((o) => o.to === L.uid).length, y = scrollY;
  document.body.dataset.tab = tab;
  const t = nextTour();
  $('#app').innerHTML = `<div class="app">${opts.banner ? opts.banner(W) : ''}<aside class="side"><button class="logo" data-tab="team" aria-label="Víbora, ir a tu equipo">${MARK}<b>Víbora</b></button><nav aria-label="Secciones">${TABS.map(([k, x]) => `<button data-tab="${k}" ${tab === k ? 'aria-current="page"' : ''}>${I[k]}${x}${k === 'market' && n ? `<span class="pip" aria-label="${plural(n, 'oferta', 'ofertas')}">${n}</span>` : ''}</button>`).join('')}</nav>${t ? `<div class="lock"><b>${esc(t.name)}</b>${t.status === 'live' ? 'En juego ahora' : `Empieza en ${until(t.lock)}`}</div>` : ''}</aside>
  <div class="main"><header class="top"><button class="logo" data-tab="team" aria-label="Víbora, ir a tu equipo">${MARK}</button><select id="lg" aria-label="Liga">${me.leagues.map((l) => `<option value="${l.id}" ${l.id === L.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}${opts.demo ? '' : '<option value="+">Crear o unirte a otra…</option>'}</select><div class="cash"><b>${M(L.me.free)}</b><span>${L.me.free !== L.me.cash ? 'libres tras pujas' : 'en caja'}</span></div><button class="icon" data-menu aria-label="Menú">${I.menu}</button></header><main>${{ team: viewTeam, market: viewMarket, league: viewLeague, tours: viewTours }[tab]()}</main></div></div>`;
  if ($('#fg')) { $('#fg').value = flt.g; $('#fo').value = flt.own; fillAll(); }
  if ($('#ts')) $('#ts').value = tourSel;
  scrollTo(0, keep ? y : 0);
}
const refresh = async () => { await load(); render(true); };

// ---------- Entrada ----------
let reg = true;
function door() {
  $('#app').innerHTML = `<div class="door"><div class="pic">${court}<div class="fan" aria-hidden="true">${[['Chica del circuito', 'F', 'ARG', 3e7, 'Reina'], ['Número uno', 'M', 'ESP', 45e6, 'Número 1'], ['Promesa', 'F', 'ITA', 1e7, 'Promesa']].map(([n, g, c, price, s]) => card({ n, g, c, price, s }, 'tabindex="-1"')).join('')}</div></div><div class="in"><div class="logo">${MARK}<b>Víbora</b></div><h1>Ficha a los pros del pádel y gana a tus amigos</h1><p>Monta un equipo de tres chicos y tres chicas del circuito. Cada partido que ganan en Premier Padel te da puntos y mueve su precio.</p>
  <form id="auth"><h2>${reg ? 'Crear cuenta' : 'Entrar'}</h2><label>Nombre de mánager<input id="u" name="username" autocomplete="username" required minlength="3" maxlength="20"></label><label>Contraseña<input id="pw" type="password" name="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required minlength="8"></label>${reg ? '<p class="small dim">Mínimo 8 caracteres. No pedimos correo, así que apúntala.</p>' : ''}<button class="btn">${reg ? 'Crear cuenta' : 'Entrar'}</button><button type="button" class="small" data-reg style="min-height:44px;color:var(--link)">${reg ? 'Ya tengo cuenta' : 'Todavía no tengo cuenta'}</button></form><p class="small dim">Proyecto independiente, sin relación con Premier Padel, la FIP ni los jugadores.</p></div></div>`;
}
const leagueForms = () => `<form data-f="create"><h3>Crear una liga</h3><label>Nombre de la liga<input id="ln" required minlength="3" maxlength="40" autocomplete="off"></label><button class="btn">Crear liga</button></form><form data-f="join"><h3>Entrar con un código</h3><label>Código de 6 caracteres<input id="lc" required maxlength="6" autocapitalize="characters" autocomplete="off"></label><button class="btn alt">Unirme</button></form>`;
function noLeague() {
  $('#app').innerHTML = `<header class="top" style="background:var(--g8);color:#fff;border:0"><span class="logo" style="display:flex">${MARK}<b style="display:block">Víbora</b></span><button class="icon" data-menu aria-label="Menú" style="margin-left:auto">${I.menu}</button></header><div class="solo"><div><h1>Hola, ${esc(me.name)}</h1><p class="dim">Para jugar necesitas una liga. Al entrar recibes seis jugadores y el resto, hasta 100 M, en caja.</p></div>${leagueForms().replaceAll('<form', '<form class="panel"')}</div>`;
}

// ---------- Fichas ----------
const sheet = () => $('#sheet');
function open(html) { const d = sheet(); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; }
const head = (h, sub = '', pic = '') => `<div class="sh ${pic ? 'pic' : ''}">${pic}<div><h2>${h}</h2><p class="small">${sub}</p></div><button class="icon" data-x aria-label="Cerrar">${I.x}</button></div>`;
const money = (id, label, v, min) => `<label>${label}<input id="${id}" inputmode="numeric" autocomplete="off" value="${Math.round(v).toLocaleString('es-ES', { useGrouping: 'always' })}" data-money ${min ? `data-min="${min}"` : ''}></label>`;
const num = (s) => parseInt($(s, sheet()).value.replace(/\D/g, ''), 10) || 0;
function chart(h) {
  if (h.length < 2) return '<p class="small dim">El precio empezará a moverse con el primer cierre.</p>';
  const v = h.map((x) => x[1]), lo = Math.min(...v), hi = Math.max(...v), X = (i) => (i / (h.length - 1)) * 500, Y = (n) => (hi === lo ? 45 : 84 - ((n - lo) / (hi - lo)) * 76), pts = v.map((n, i) => `${X(i).toFixed(1)},${Y(n).toFixed(1)}`).join(' ');
  return `<div><svg class="chart" viewBox="0 0 500 92" preserveAspectRatio="none" role="img" aria-label="Precio entre ${eur(lo)} y ${eur(hi)}"><polygon points="0,92 ${pts} 500,92" fill="var(--act)" opacity=".14"/><polyline points="${pts}" fill="none" stroke="var(--link)" stroke-width="2.500" vector-effect="non-scaling-stroke"/></svg><div class="why"><span>${dShort(h[0][0])}: ${M(v[0])}</span><span>${dShort(h[h.length - 1][0])}: ${M(v[v.length - 1])}</span></div></div>`;
}
const team = (ids) => ids.map((id) => esc(pl(id).s)).join(' / ');
async function openPlayer(id) {
  const p = pl(id), o = L.owned[id], sale = L.market.sales[id], bid = L.market.mine[id], isMine = o?.uid === L.uid;
  const mOffer = L.offers.find((x) => x.pid === id && x.to === L.uid);
  let box = '';
  if (isMine) box = `${mOffer ? `<div class="box"><p>${mOffer.from === 'market' ? 'El mercado' : esc(nameOf(mOffer.from))} te ofrece <b>${eur(mOffer.amt)}</b>.</p><div class="row"><button class="btn" data-yes="${mOffer.id}">Vender</button><button class="btn alt" data-no="${mOffer.id}">Rechazar</button></div></div>` : ''}
    <div class="box">${sale ? `<p>En venta por ${eur(sale.ask)}. En cada cierre gana la mejor puja; si no hay ninguna, el mercado te hace una oferta.</p><button class="btn alt" data-do="unsell">Quitar de la venta</button>` : `${money('ask', 'Precio de salida', p.price)}<button class="btn" data-do="sell">Poner a la venta</button>`}</div>
    <details><summary>Cláusula: ${eur(o.clause)}</summary><div class="box">${o.why ? `<p class="small">${esc(o.why)}</p>` : ''}<p class="small">Cada euro que inviertas sube la cláusula dos.</p>${money('inv', 'Invertir', 1e6)}<button class="btn alt" data-do="raise">Subir cláusula</button></div></details>`;
  else if (sale || L.market.list.includes(id) && !o) { const min = sale ? sale.ask : p.price; box = `<div class="box">${money('amt', `Tu puja (mínimo ${eur(min)})`, bid || min, min)}<div class="row">${[5, 10, 25].map((x) => `<button class="btn alt" data-plus="${x}">+${x} %</button>`).join('')}</div><div class="row"><button class="btn grow" data-do="bid">${bid ? 'Cambiar puja' : 'Pujar'}</button>${bid ? '<button class="btn alt" data-do="unbid">Retirar</button>' : ''}</div><p class="small dim">Cierra en ${until(L.market.closeAt)}. Tienes ${eur(L.me.free + (bid || 0))} libres.</p></div>`; }
  else if (!o) box = '<div class="box"><p>Está libre, pero hoy no ha salido al mercado. Cada día salen 12 jugadores al azar.</p></div>';
  if (o && !isMine) box += `<details ${sale ? '' : 'open'}><summary>Negociar con ${esc(nameOf(o.uid))}</summary><div class="stack"><div class="box">${money('off', 'Tu oferta', p.price * 1.1)}<button class="btn" data-do="offer">Enviar oferta</button></div><div class="box"><p>Cláusula: <b>${eur(o.clause)}</b></p>${o.open ? `<button class="btn bad" data-do="clause" data-max="${o.clause}">Pagar la cláusula y llevártelo</button>` : `<p class="small dim">${esc(o.why)}</p>`}</div></div></details>`;
  open(`${head(esc(p.n), `${flag(p.c)}nº ${p.r || '–'} del mundo${p.side ? `, juega de ${p.side === 'drive' ? 'drive' : 'revés'}` : ''}${o ? `. De ${isMine ? 'tu equipo' : esc(nameOf(o.uid))}` : ''}`, face(p))}<div class="sb" data-pid="${id}"><div class="facts"><div><b>${M(p.price)}</b>${delta(p.d)}</div><div><b>${p.total}</b><span>puntos este año</span></div><div><b>${p.total ? (p.total / (p.price / 1e6)).toLocaleString('es-ES', { maximumFractionDigits: 1 }) : '–'}</b><span>por millón</span></div></div>${box}${me.admin ? `<details><summary>${p.photo ? 'Cambiar foto' : 'Poner foto'}</summary><div class="box"><label>Imagen<input type="file" accept="image/*" data-photo="${id}"></label>${p.photo ? '<button class="btn alt" data-nophoto>Quitar foto</button>' : ''}</div></details>` : ''}<div id="more" class="panel"><p class="dim small">Cargando partidos…</p></div></div>`);
  const d = await api('/player/' + id).catch(() => null), el = $(`[data-pid="${id}"] #more`, sheet()); if (!el) return;
  el.innerHTML = d ? `<h3 style="margin-bottom:8px">Precio</h3>${chart(d.hist)}${d.tours.map((t) => `<h3 style="margin-top:22px" class="row"><span class="grow">${esc(t.name)}</span><span>${t.pts} pts</span></h3>${t.matches.map((m) => { const i = m.a.includes(id) ? 0 : 1; return `${matchRow(m)}${m.why[i].map(([k, v]) => `<div class="why"><span>${esc(k)}</span><span>${v > 0 ? '+' : ''}${v}</span></div>`).join('')}`; }).join('')}`).join('')}` : '<p class="dim">No se han podido cargar sus partidos.</p>';
}
function matchRow(m) {
  const line = (k) => { const o = k === 'a' ? 0 : 1; return `<span class="${m.w === k ? 'w' : ''}">${team(m[k])}</span><span class="sc">${m.sets.map((s) => `<i>${s[o]}</i>`).join('')}</span><span class="mp small">${m.p ? m.p[o] + ' pts' : ''}</span>`; };
  const st = { retired: 'Retirada', walkover: 'Sin jugar', live: 'En juego', scheduled: m.label || 'Por jugar' }[m.st];
  return `<div class="match">${line('a')}${line('b')}<span class="small dim" style="grid-column:1/-1">${ROUNDS[m.round] || ''}${st ? '. ' + esc(st) : ''}</span></div>`;
}
let tg = 'M';
async function openTour(id) {
  const t = W.tours.find((x) => x.id === id), ms = await act(() => api('/matches/' + id)); if (!ms) return;
  const rounds = [...new Set(ms.filter((m) => m.g === tg).map((m) => m.round))].sort((a, b) => a - b);
  const lu = L?.lineups[id]?.[L.uid];
  open(`${head(esc(t.name), `${esc(t.place)}, del ${dShort(t.lock)} al ${dShort(t.endAt - 864e5)}`)}<div class="sb">${t.sim ? '<p class="tag" style="justify-self:start">Resultados simulados, no son reales</p>' : ''}${lu && t.has ? `<div><h3 class="row" style="margin-bottom:8px"><span class="grow">Tu equipo</span><span>${lu.total} pts</span></h3>${lineupPts(lu)}</div>` : ''}${ms.length ? `<div><div class="seg" style="justify-self:start">${[['M', 'Chicos'], ['F', 'Chicas']].map(([k, n]) => `<button data-tg="${k}" data-tid="${id}" aria-pressed="${tg === k}">${n}</button>`).join('')}</div>${rounds.map((r) => `<h3 class="rnd">${ROUNDS[r]}</h3>${ms.filter((m) => m.g === tg && m.round === r).map(matchRow).join('')}`).join('') || '<p class="empty">Todavía no hay partidos en este cuadro.</p>'}</div>` : `<p class="empty">${t.status === 'next' ? `Empieza en ${until(t.lock)}. Los cuadros aparecerán aquí cuando se publiquen.` : 'Aún no han llegado resultados.'}</p>`}</div>`);
}
function openSlot(k) {
  const g = k[0], i = +k[1], lu = L.me.lineup, cur = lu[g][i], opt = mine().filter((p) => p.g === g && p.id !== cur && !lu[g].includes(p.id)), others = lu[g].filter((x) => x && x !== cur);
  const p = cur && pl(cur);
  open(`${head(p ? esc(p.n) : 'Elige titular', p ? `Titular, ${M(p.price)}` : g === 'M' ? 'Cuadro masculino' : 'Cuadro femenino', p ? face(p) : '')}<div class="sb" data-slotk="${k}">${p ? `<div class="row">${L.me.cap === cur ? '<span class="tag ball">Es tu capitán: puntúa doble</span>' : '<button class="btn ball" style="flex:1 0 100%" data-cap>Hacer capitán (puntúa doble)</button>'}<button class="btn alt" data-info="${cur}">Ver ficha</button><button class="btn alt" data-put="">Al banquillo</button></div>` : ''}<div><h3 style="margin-bottom:8px">${p ? 'Cambiar por' : 'De tu plantilla'}</h3>${opt.length ? `<ul class="list">${opt.map((x) => playerRow(x).replace('data-p=', 'data-put=')).join('')}</ul>` : `<p class="dim">No tienes a nadie más de este cuadro${others.length ? ' en el banquillo' : ''}. Ficha en el mercado.</p>`}</div></div>`);
}
const saveLineup = (lu, cap) => act(async () => { L = await post('lineup', { ...lu, cap }); render(true); });
function openMgr(uid) {
  const r = L.standings.find((x) => x.uid === uid), ps = Object.keys(L.owned).filter((id) => L.owned[id].uid === uid).map(pl).sort((a, b) => b.price - a.price), hist = Object.entries(L.lineups).filter(([, v]) => v[uid]).reverse();
  open(`${head(esc(r.name), `${plural(r.total, 'punto', 'puntos')}. Equipo valorado en ${M(r.value)}`)}<div class="sb"><div><h3 style="margin-bottom:8px">Plantilla</h3><ul class="list">${ps.map((p) => playerRow(p, val(M(L.owned[p.id].clause), L.owned[p.id].open ? 'cláusula abierta' : 'cláusula cerrada'), saleTag(p.id))).join('') || '<li class="empty">Sin jugadores.</li>'}</ul></div>${hist.map(([t, v]) => `<details><summary>${esc(W.tours.find((x) => x.id === t)?.name)}: ${v[uid].total} pts</summary>${lineupPts(v[uid])}</details>`).join('')}${L.owner === L.uid && uid !== L.uid && !opts.demo ? `<button class="btn bad" data-kick="${esc(uid)}">Expulsar de la liga</button>` : ''}</div>`);
}
function openRules() {
  const R = W.rules, x = (t, v) => `<tr><td>${t}</td><td class="n">${v > 0 ? '+' : ''}${v}</td></tr>`;
  open(`${head('Cómo se juega')}<div class="sb rules"><p>Alineas a tres chicos y tres chicas. Cada torneo del circuito es una jornada: suman los puntos de los partidos que jueguen.</p><h3>Puntos por partido</h3><table class="pts"><tbody>${x('Victoria', R.win)}${x('Ganar sin ceder un set', R.straight)}${x('Cada rosco (6-0) a favor', R.bagel)}${x('Sorpresa: ganar a una pareja muy superior', R.upset)}${x('Set ganado en una derrota', R.setWon)}${x('Cada rosco en contra', R.bagelLost)}${x('Victoria por incomparecencia', R.walkover)}${x('Ganar en dieciseisavos', R.round[16])}${x('Ganar en octavos', R.round[8])}${x('Ganar en cuartos', R.round[4])}${x('Ganar la semifinal', R.round[2])}${x('Ganar la final', R.round[1])}</tbody></table><ul><li>Los puntos se multiplican por 1,25 en los P1 y por 1,5 en Majors y Finals.</li><li>El capitán puntúa doble.</li><li>Si alineas a los dos de una pareja que juega junta, cada uno suma un 20 % más.</li></ul><h3>Mercado</h3><ul><li>Cada día salen ${R.marketSize} jugadores libres. Las pujas son secretas y se resuelven a las ${R.marketHour}:00, hora de Madrid.</li><li>Los precios cambian en cada cierre según ranking, puntos recientes, lesiones y cuánto se compra y se vende.</li><li>Puedes tener ${R.squadMax} jugadores como máximo. Cada uno es de un solo mánager en cada liga.</li><li>Cada punto que haces en un torneo te da ${eur(R.cashPerPoint)} cuando termina.</li></ul><h3>Cláusulas</h3><ul><li>Un rival puede llevarse a tu jugador pagando su cláusula. Empieza en 1,5 veces lo que pagaste.</li><li>Los fichajes están protegidos ${R.clauseShield} días. Tampoco hay clausulazos desde 24 h antes de un torneo hasta que acaba.</li></ul></div>`);
}
function openMenu() {
  open(`${head(esc(me.name))}<div class="sb"><button class="btn alt" data-rules>Cómo se juega</button>${opts.demo ? '<button class="btn alt" data-demo="reset">Empezar la demo de cero</button>' : `${me.admin ? '<button class="btn alt" data-admin>Administración</button>' : ''}<details><summary>Crear o unirte a otra liga</summary><div class="stack" style="gap:24px">${leagueForms()}</div></details><details><summary>Cambiar contraseña</summary><form data-f="pw"><label>Contraseña actual<input id="p0" type="password" autocomplete="current-password" required></label><label>Contraseña nueva<input id="p1" type="password" autocomplete="new-password" minlength="8" required></label><button class="btn">Cambiar contraseña</button></form></details>${me.admin ? '' : '<details><summary>Soy el administrador</summary><form data-f="adm"><label>Código de administrador<input id="ac" type="password" autocomplete="off" required></label><button class="btn">Activar</button></form></details>'}${L ? `<details><summary>Dejar la liga</summary><div class="box"><p>Tus jugadores vuelven al mercado y pierdes tus puntos. No se puede deshacer.</p><button class="btn bad" data-leave>Dejar ${esc(L.name)}</button></div></details>` : ''}<button class="btn alt" data-out>Cerrar sesión</button>`}<p class="small dim">Proyecto independiente, sin relación con Premier Padel, la FIP ni los jugadores.</p></div>`);
}

// ---------- Administración ----------
const opt = (v, t, s) => `<option value="${esc(v)}" ${s ? 'selected' : ''}>${esc(t)}</option>`;
async function openAdmin() {
  const a = await act(() => api('/admin')); if (!a) return;
  const tours = (f) => W.tours.map((t) => opt(t.id, t.name, f(t))).join(''), cur = nextTour(), dl = (g) => W.players.filter((p) => p.g === g).map((p) => `<option value="${esc(p.n)}">`).join('');
  open(`${head('Administración')}<div class="sb"><div class="box"><h3>Resultados automáticos</h3><p class="small">${me.api ? (a.sync.err ? `Último intento, ${dShort(a.sync.at)} ${dHour(a.sync.at)}: ${esc(a.sync.err)}` : a.sync.msg ? `${dShort(a.sync.at)} ${dHour(a.sync.at)}: ${esc(a.sync.msg)}` : 'Conectado. Se actualiza cada 10 minutos durante los torneos.') : 'Sin conectar. Añade PADEL_API_TOKEN en el servidor, o mete los resultados a mano.'}</p>${me.api ? '<div class="row"><button class="btn" data-adm="sync">Actualizar resultados</button><button class="btn alt" data-adm="syncplayers">Traer fotos y ranking</button></div>' : ''}</div>
  <div class="box"><h3>Fotos de jugadores</h3><p class="small">${W.players.filter((p) => p.photo).length} de ${W.players.length} tienen foto. Puedes subir varias a la vez: pon a cada archivo el nombre del jugador, por ejemplo «Ale Galán.jpg». Usa solo fotos que tengas permiso para publicar.</p><label>Elegir fotos<input type="file" accept="image/*" multiple data-photos></label><p class="small" id="phres"></p></div>
  ${a.news.length ? `<div class="box"><h3>Jugadores por revisar</h3><p class="small">Han jugado, pero su nombre no coincide con nadie del ranking.</p>${a.news.map((p) => `<form data-f="link" data-id="${p.id}"><b>${esc(p.n)} (${esc(p.c)})</b><label>Es este jugador<input list="d${p.g}" name="to" data-g="${p.g}"></label><div class="row"><button class="btn">Unir</button><button type="button" class="btn alt" data-okp="${p.id}">Es nuevo, añadirlo</button></div></form>`).join('')}</div>` : ''}
  <details><summary>Meter un resultado a mano</summary><form data-f="match"><label>Torneo<select name="tid">${tours((t) => t === cur)}</select></label><div class="row"><label class="grow">Cuadro<select name="g">${opt('M', 'Chicos')}${opt('F', 'Chicas')}</select></label><label class="grow">Ronda<select name="round">${[32, 16, 8, 4, 2, 1, 0].map((r) => opt(r, ROUNDS[r])).join('')}</select></label></div>${['a', 'b'].map((k) => `<div class="row">${[0, 1].map((i) => `<label class="grow">Pareja ${k === 'a' ? 1 : 2}<input name="${k}${i}" list="dM" required></label>`).join('')}</div>`).join('')}<label>Marcador de la pareja 1<input name="sets" placeholder="6-4 3-6 7-5"></label><div class="row"><label class="grow">Final<select name="st">${opt('finished', 'Terminado')}${opt('retired', 'Retirada')}${opt('walkover', 'Incomparecencia')}</select></label><label class="grow">Pasa (si no terminó)<select name="w">${opt('a', 'Pareja 1')}${opt('b', 'Pareja 2')}</select></label></div><button class="btn">Guardar resultado</button></form></details>
  <details><summary>Actualizar el ranking</summary><form data-f="ranking"><label>Cuadro<select name="g">${opt('M', 'Masculino')}${opt('F', 'Femenino')}</select></label><label>Una línea por jugador: nombre;país;puntos<textarea name="text" placeholder="Arturo Coello;ESP;19720"></textarea></label><button class="btn">Actualizar ranking</button></form></details>
  <details><summary>Torneos</summary><form data-f="tour"><label>Torneo<select name="id" id="tsel"><option value="">Nuevo torneo</option>${tours(() => false)}</select></label><label>Nombre<input name="name" required></label><label>Sede<input name="place"></label><div class="row"><label class="grow">Categoría<select name="cat">${['P2', 'P1', 'Major', 'Finals'].map((c) => opt(c, c)).join('')}</select></label><label class="grow">Número en Padel API<input name="api" inputmode="numeric"></label></div><div class="row"><label class="grow">Empieza<input type="date" name="start" required></label><label class="grow">Termina<input type="date" name="end" required></label></div><label class="row"><input type="checkbox" name="cancelled"> Cancelado</label><button class="btn">Guardar torneo</button></form><div class="row" style="margin-top:12px"><button class="btn alt" data-adm="close">Dar por terminado y pagar premios</button>${me.sim ? '<button class="btn alt" data-adm="simulate">Simular resultados</button>' : ''}</div></details>
  <details><summary>Lesiones y bajas</summary><form data-f="player"><label>Jugador<input name="pn" list="dA" required></label><label>Estado<select name="st">${opt('ok', 'Disponible')}${opt('inj', 'Lesión (baja de precio)')}${opt('out', 'Fuera del circuito (no sale al mercado)')}</select></label><button class="btn">Guardar estado</button></form></details>
  <details><summary>Contraseña olvidada</summary><form data-f="reset"><label>Nombre del mánager<input name="name" required></label><button class="btn">Crear contraseña temporal</button><p id="newpw"></p></form></details>
  <datalist id="dM">${dl('M')}</datalist><datalist id="dF">${dl('F')}</datalist><datalist id="dA">${dl('M')}${dl('F')}</datalist></div>`);
}
const byName = (n, g) => { const x = W.players.filter((p) => p.n === n.trim() && (!g || p.g === g)); if (x.length !== 1) throw new Error(`No encuentro a «${n}». Elígelo de la lista.`); return x[0].id; };

// ---------- Eventos ----------
const forms = {
  create: async () => { const r = await api('/leagues', { name: $('#ln').value }); await enter(r.id); },
  join: async () => { const r = await api('/leagues/join', { code: $('#lc').value }); await enter(r.id); },
  pw: async () => { await api('/account/password', { old: $('#p0').value, next: $('#p1').value }); sheet().close(); await boot(); toast('Contraseña cambiada. Entra con la nueva.'); },
  adm: async () => { await api('/account/admin', { code: $('#ac').value }); me = await api('/me'); openAdmin1(); },
  link: async (f, el) => { await api('/admin/link', { from: el.dataset.id, to: byName(f.to, el.elements.to.dataset.g) }); await refresh(); openAdmin1(); toast('Jugadores unidos.'); },
  match: async (f) => { await api('/admin/match', { tid: f.tid, round: +f.round, a: [byName(f.a0, f.g), byName(f.a1, f.g)], b: [byName(f.b0, f.g), byName(f.b1, f.g)], sets: (f.sets.match(/\d+\s*-\s*\d+/g) || []).map((s) => s.split('-').map(Number)), st: f.st, w: f.w }); await refresh(); toast('Resultado guardado.'); },
  ranking: async (f) => { const r = await api('/admin/ranking', f); await refresh(); toast(`${r.updated} actualizados, ${r.created.length} nuevos${r.bad.length ? `, ${r.bad.length} líneas sin entender` : ''}.`); },
  tour: async (f) => { await api('/admin/tour', { ...f, cancelled: f.cancelled === 'on' }); await refresh(); toast('Torneo guardado.'); },
  player: async (f) => { await api('/admin/player', { id: byName(f.pn), st: f.st }); await refresh(); toast('Estado guardado.'); },
  reset: async (f) => { const r = await api('/account/resetpw', f); $('#newpw').textContent = `Contraseña temporal: ${r.password}`; },
};
const openAdmin1 = () => { busy = false; return openAdmin(); };
async function enter(id) { me = await api('/me'); L = null; mem('league', id); await load(); L = await api('/league/' + id); sheet().close(); tab = 'team'; render(); }

document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'auth') return act(async () => { await api('/auth/' + (reg ? 'register' : 'login'), { name: $('#u').value, password: $('#pw').value }); busy = false; await boot(); });
  const fn = forms[f.dataset.f]; if (fn) act(() => fn(Object.fromEntries(new FormData(f)), f));
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if ('money' in t.dataset) { const n = t.value.replace(/\D/g, '').slice(0, 11); t.value = n ? (+n).toLocaleString('es-ES', { useGrouping: 'always' }) : ''; }
  if (t.id === 'fq') { flt.q = t.value; flt.n = 40; fillAll(); }
});
// Si una foto no carga, queda la ilustración de debajo
document.addEventListener('error', (e) => { if (e.target.matches?.('.face img')) e.target.remove(); }, true);
async function shrink(file) {
  const im = await createImageBitmap(file).catch(() => { throw new Error(`No puedo leer «${file.name}».`); });
  const k = Math.min(1, 360 / im.width, 460 / im.height), c = Object.assign(document.createElement('canvas'), { width: Math.round(im.width * k), height: Math.round(im.height * k) });
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.84);
}
function whose(file) {
  const w = plain(file.replace(/\.[^.]+$/, '').normalize('NFC')).replace(/[^a-z]+/g, ' ').trim(), t = w.split(' ');
  const ex = W.players.filter((p) => p.id.replace(/-/g, ' ') === w || plain(p.n) === w); if (ex.length === 1) return ex[0];
  const near = W.players.filter((p) => { const n = `${p.id.replace(/-/g, ' ')} ${plain(p.n)}`.split(' '); return t.every((x) => n.includes(x)); });
  return near.length === 1 ? near[0] : null;
}
async function putPhotos(files) {
  const bad = []; let ok = 0;
  for (const f of files) { const p = whose(f.name); try { if (!p) throw 0; await api('/admin/photo', { pid: p.id, data: await shrink(f) }); ok++; } catch { bad.push(f.name); } }
  await refresh(); busy = false; await openAdmin(); $('#phres').textContent = `${plural(ok, 'foto guardada', 'fotos guardadas')}.${bad.length ? ` No sé de quién son o no se pueden leer: ${bad.join(', ')}.` : ''}`;
}
document.addEventListener('change', (e) => {
  const t = e.target;
  if ('photos' in t.dataset && t.files.length) act(() => putPhotos([...t.files]));
  if (t.dataset.photo && t.files[0]) act(async () => { await api('/admin/photo', { pid: t.dataset.photo, data: await shrink(t.files[0]) }); await refresh(); openPlayer(t.dataset.photo); }, 'Foto guardada.');
  if (t.id === 'lg') { if (t.value === '+') { t.value = L.id; open(`${head('Otra liga')}<div class="sb" style="gap:28px">${leagueForms()}</div>`); } else act(async () => { L = await api('/league/' + t.value); mem('league', t.value); render(); }); }
  if (t.id === 'fg') { flt.g = t.value; fillAll(); } if (t.id === 'fo') { flt.own = t.value; fillAll(); }
  if (t.id === 'ts') { tourSel = t.value; render(true); }
  if (t.name === 'g' && t.form?.dataset.f === 'match') for (const x of ['a0', 'a1', 'b0', 'b1']) t.form.elements[x].setAttribute('list', 'd' + t.value);
  if (t.id === 'tsel') { const x = W.tours.find((y) => y.id === t.value), f = t.form.elements; for (const k of ['name', 'place', 'cat', 'start', 'end', 'api']) f[k].value = x?.[k] ?? (k === 'cat' ? 'P2' : ''); }
});
document.addEventListener('click', (e) => {
  if (e.target === sheet()) return sheet().close();
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, done = () => { sheet().close(); render(true); };
  if ('x' in d) sheet().close();
  else if (d.tab) { tab = d.tab; act(async () => { await load(); }).then(() => render()); }
  else if (d.mk) { mk = d.mk; render(true); } else if (d.sort) { flt.sort = d.sort; render(true); } else if ('more' in d) { flt.n += 60; fillAll(); }
  else if (d.p) openPlayer(d.p); else if (d.info) openPlayer(d.info);
  else if (d.t) openTour(d.t); else if (d.tg) { tg = d.tg; openTour(d.tid); }
  else if (d.slot) openSlot(d.slot); else if (d.mgr) openMgr(d.mgr);
  else if ('put' in d || 'cap' in d) { const k = $('[data-slotk]', sheet()).dataset.slotk, lu = structuredClone(L.me.lineup), old = lu[k[0]][+k[1]]; let cap = L.me.cap; if ('cap' in d) cap = old; else { lu[k[0]][+k[1]] = d.put || null; if (cap === old && d.put) cap = d.put; } saveLineup(lu, cap).then(() => sheet().close()); }
  else if (d.plus) { const i = $('#amt'), n = +i.dataset.min * (1 + d.plus / 100); i.value = Math.round(n / 1000) * 1000; i.dispatchEvent(new Event('input', { bubbles: true })); }
  else if (d.do) { const pid = $('[data-pid]', sheet()).dataset.pid; const arg = { bid: () => ({ amt: num('#amt') }), sell: () => ({ ask: num('#ask') }), raise: () => ({ amt: num('#inv') }), offer: () => ({ amt: num('#off') }), clause: () => ({ max: +d.max }) }[d.do]?.() || {};
    const msg = { bid: 'Puja guardada.', unbid: 'Puja retirada.', sell: 'Puesto a la venta.', unsell: 'Ya no está a la venta.', raise: 'Cláusula subida.', offer: 'Oferta enviada.', clause: `${pl(pid).n} ya es de tu equipo.` }[d.do];
    if (d.do === 'clause' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = `Confirmar: pagar ${eur(+d.max)}`; return; }
    act(async () => { L = await post(d.do, { pid, ...arg }); done(); }, msg); }
  else if (d.yes || d.no) act(async () => { L = await post('answer', { id: +(d.yes || d.no), yes: !!d.yes }); done(); }, d.yes ? 'Vendido.' : 'Hecho.');
  else if (d.copy) navigator.clipboard.writeText(d.copy).then(() => toast('Código copiado.'), () => toast(`El código es ${d.copy}`));
  else if ('menu' in d) openMenu(); else if ('rules' in d) openRules(); else if ('admin' in d) openAdmin();
  else if ('reg' in d) { reg = !reg; door(); }
  else if ('out' in d) act(async () => { await api('/auth/logout', {}); sheet().close(); L = null; reg = false; busy = false; await boot(); });
  else if ('leave' in d) act(async () => { await post('leave', {}); me = await api('/me'); L = null; await load(); sheet().close(); render(); }, 'Has dejado la liga.');
  else if (d.kick) { if (!d.sure) { d.sure = 1; b.textContent = 'Confirmar expulsión'; return; } act(async () => { await post('kick', { uid: d.kick }); await load(); done(); }, 'Expulsado.'); }
  else if ('nophoto' in d) { const pid = $('[data-pid]', sheet()).dataset.pid; act(async () => { await api('/admin/photo', { pid }); await refresh(); openPlayer(pid); }, 'Foto quitada.'); }
  else if (d.okp) act(async () => { await api('/admin/player', { id: d.okp, st: 'ok' }); await refresh(); openAdmin1(); }, 'Jugador añadido.');
  else if (d.adm) act(async () => { const tid = $('#tsel')?.value; if (!d.adm.startsWith('sync') && !tid) throw new Error('Elige antes el torneo en la lista de arriba.'); const r = await api('/admin/' + d.adm, { tid }); await refresh(); toast(r.msg || 'Hecho.'); });
  else if (d.demo) { b.disabled = true; act(async () => { const m = await opts.onDemo(d.demo); L = null; me = await api('/me'); await load(); sheet().close(); render(true); if (m) toast(m); }).then(() => { b.disabled = false; }); }
});

async function boot() {
  try { me = await api('/me'); await load(); } catch (e) { if (e.status !== 401) { $('#app').innerHTML = `<p class="wait">${esc(e.message)}</p>`; return; } me = null; }
  render();
}
export async function start(o) {
  opts = o; api = o.api; await boot();
  setInterval(() => { if (me && L && !document.hidden && !sheet().open && !opts.demo && !/INPUT|SELECT/.test(document.activeElement?.tagName)) load().then(() => render(true)).catch(() => {}); }, 60000);
}

// Ilustraciones: banderas, jugador sin foto, pista en perspectiva.
const h3 = (a, b, c) => `<rect width="18" height="4.100" fill="${a}"/><rect y="4" width="18" height="4.100" fill="${b}"/><rect y="8" width="18" height="4" fill="${c}"/>`;
const v3 = (a, b, c) => `<rect width="6.100" height="12" fill="${a}"/><rect x="6" width="6.100" height="12" fill="${b}"/><rect x="12" width="6" height="12" fill="${c}"/>`;
const FLAGS = {
  ESP: '<rect width="18" height="12" fill="#c60b1e"/><rect y="3" width="18" height="6" fill="#ffc400"/>', ARG: h3('#74acdf', '#fff', '#74acdf') + '<circle cx="9" cy="6" r="1.500" fill="#f6b40e"/>',
  BRA: '<rect width="18" height="12" fill="#009b3a"/><path d="M9 1.200L16.500 6 9 10.800 1.500 6Z" fill="#fedf00"/><circle cx="9" cy="6" r="2.500" fill="#002776"/>', UAE: h3('#00732f', '#fff', '#111') + '<rect width="5" height="12" fill="#e00"/>',
  POR: '<rect width="18" height="12" fill="#d00"/><rect width="7" height="12" fill="#060"/><circle cx="7" cy="6" r="2" fill="#fc0"/>', ITA: v3('#009246', '#fff', '#ce2b37'), FRA: v3('#0055a4', '#fff', '#ef4135'), BEL: v3('#111', '#fdda24', '#ef3340'),
  PAR: h3('#d52b1e', '#fff', '#0038a8'), MEX: v3('#006847', '#fff', '#ce1126') + '<circle cx="9" cy="6" r="1.400" fill="#8a5a2b"/>', GER: h3('#111', '#d00', '#ffce00'), NED: h3('#ae1c28', '#fff', '#21468b'), RUS: h3('#fff', '#0039a6', '#d52b1e'), CHI: '<rect width="18" height="6" fill="#fff"/><rect y="6" width="18" height="6" fill="#d52b1e"/><rect width="6" height="6" fill="#0039a6"/>',
  USA: `<rect width="18" height="12" fill="#fff"/>${[0, 2, 4, 6].map((i) => `<rect y="${i * 1.72}" width="18" height="1.720" fill="#b22234"/>`).join('')}<rect width="8" height="6.500" fill="#3c3b6e"/>`,
  GBR: '<rect width="18" height="12" fill="#012169"/><path d="M0 0l18 12M18 0L0 12" stroke="#fff" stroke-width="2.400"/><path d="M0 0l18 12M18 0L0 12" stroke="#c8102e"/><path d="M9 0v12M0 6h18" stroke="#fff" stroke-width="4"/><path d="M9 0v12M0 6h18" stroke="#c8102e" stroke-width="2.400"/>', SWE: '<rect width="18" height="12" fill="#006aa7"/><path d="M6 0v12M0 6h18" stroke="#fecc02" stroke-width="2.400"/>',
};
const SHIRT = { ESP: '#c8202f', ARG: '#5fa8dc', BRA: '#f2c81b', UAE: '#0b7d45', POR: '#a81524', ITA: '#2563b8', FRA: '#22408f', BEL: '#cf2a30', PAR: '#c43127', MEX: '#0a6b4a', USA: '#28366f', GER: '#2b2b2b', GBR: '#22336b', NED: '#ee6a22', RUS: '#7d93ab' };
export const flag = (c) => (FLAGS[c] ? `<svg class="flag" viewBox="0 0 18 12" role="img" aria-label="${c}">${FLAGS[c]}</svg>` : c ? `<span class="flag txt">${String(c).replace(/[^A-Z]/g, '')}</span>` : '');
export const tier = (p) => (p.price >= 25e6 ? 3 : p.price >= 9e6 ? 2 : 1);

export function bust(p) {
  const s = SHIRT[p.c] || '#3f6d5b', f = p.g === 'F';
  return `<svg class="bust" viewBox="0 0 100 100" aria-hidden="true">
  <g transform="translate(77 44) rotate(24) scale(.6)" opacity=".95"><path d="M0-46c-17 0-26 12-26 27 0 14 9 21 19 26l3 9h8l3-9c10-5 19-12 19-26 0-15-9-27-26-27Z" fill="#fff" opacity=".92"/><g fill="#0a3d2e" opacity=".35">${[-33, -23, -13].flatMap((y) => [-12, 0, 12].map((x) => `<circle cx="${x}" cy="${y}" r="2.600"/>`)).join('')}</g><rect x="-4" y="16" width="8" height="30" rx="3" fill="#1a1f1d"/></g>
  ${f ? '<path d="M38 20C23 21 20 36 23 49c1 6 5 10 9 11-3-9 0-17 7-23Z" fill="#4b5f56"/>' : ''}
  <path d="M8 104c0-22 10-31 27-34l15 6 15-6c17 3 27 12 27 34Z" fill="${s}"/><path d="M8 104c0-22 10-31 27-34l3 1.200C26 76 21 86 21 104Z" fill="#fff" opacity=".22"/><path d="M92 104c0-22-10-31-27-34l-3 1.200c12 4.800 17 14.800 17 32.800Z" fill="#000" opacity=".16"/>
  <path d="M40 56h20v14c-2 6-6 8-10 8s-8-2-10-8Z" fill="#b9c8c0"/><path d="M40 60c5 7 14 8 20 2v7c-6 4-15 2-20-4Z" fill="#000" opacity=".13"/>
  <path d="M34 36c0-14 7-21 16-21s16 7 16 21c0 15-7 26-16 26S34 51 34 36Z" fill="#d3ded8"/><path d="M57 17c6 3 9 10 9 19 0 15-7 26-16 26 7-4 11-14 11-26 0-8-1-14-4-19Z" fill="#000" opacity=".08"/>
  ${f ? '<path d="M32 37c-1-17 7-25 18-25s19 8 17 24c-3-8-8-12-14-13-8 0-16 3-21 14Z" fill="#4b5f56"/><path d="M33 29c9-6 25-6 34 0l.6 4.500c-9-5.500-26-5.500-35 0Z" fill="#fff" opacity=".9"/>' : '<path d="M33 35c-2-15 6-23 17-23s19 8 17 23l-3-1c-1-5-3-8-6-10-6 3-13 3-17 1-3 2-4 5-5 9Z" fill="#4b5f56"/>'}</svg>`;
}

export const court = `<svg class="scene" viewBox="0 0 800 640" preserveAspectRatio="none" aria-hidden="true"><defs>
<linearGradient id="cs" y2="1" x2="0"><stop stop-color="#041a13"/><stop offset=".3" stop-color="#0a3d2e"/><stop offset="1" stop-color="#062a1f"/></linearGradient>
<linearGradient id="cf" y2="1" x2="0"><stop stop-color="#12805a"/><stop offset="1" stop-color="#1ba673"/></linearGradient>
<linearGradient id="cg" y2="1" x2="0"><stop stop-color="#cfeee2" stop-opacity=".30"/><stop offset="1" stop-color="#cfeee2" stop-opacity=".07"/></linearGradient>
<linearGradient id="cl" y2="1" x2="0"><stop stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<rect width="800" height="640" fill="url(#cs)"/>
<g fill="#9fd0bd">${Array.from({ length: 150 }, (_, i) => { const r = Math.floor(i / 50); return `<ellipse cx="${(i % 50) * 16.500 + (r % 2) * 8}" cy="${22 + r * 17}" rx="4.500" ry="5.500" opacity="${(0.05 + ((i * 37) % 11) / 90).toFixed(2)}"/>`; }).join('')}</g>
<path d="M150 0L20 420H330ZM650 0L470 420H780Z" fill="url(#cl)"/>
<path d="M150 70H650V140H150Z" fill="url(#cg)"/><path d="M150 70V140L0 640V330Z" fill="url(#cg)" opacity=".7"/><path d="M650 70V140L800 640V330Z" fill="url(#cg)" opacity=".7"/>
<path d="M150 70H650M150 70V140M250 70V140M350 70V140M450 70V140M550 70V140M650 70V140M150 70L0 330M650 70L800 330M105 148V290M52 240V466M695 148V290M748 240V466" stroke="#dff5ec" stroke-width="2" opacity=".5" fill="none"/>
<path d="M150 140H650L800 640H0Z" fill="url(#cf)"/>
<g fill="#fff" opacity=".045"><path d="M133 196H667L686 262H114ZM92 336H708L733 418H67ZM39 512H761L800 640H0Z"/></g>
<path d="M150 140H650L800 640H0Z" fill="none" stroke="#fff" stroke-width="4"/><path d="M129 210H671M27 550H773M400 210V550" stroke="#fff" stroke-width="3.500" opacity=".85" fill="none"/>
<path d="M88 350H712V358H88Z" fill="#000" opacity=".22"/><path d="M84 312H716V350H84Z" fill="#06231a" opacity=".62"/><path d="M${Array.from({ length: 62 }, (_, i) => `${89 + i * 10.200} 316V350`).join('M')}M84 325H716M84 334H716M84 342H716" stroke="#fff" stroke-width=".7" opacity=".38" fill="none"/><path d="M84 310H716V317H84Z" fill="#fff"/><path d="M80 304h7v50h-7zM713 304h7v50h-7z" fill="#0b1511"/></svg>`;
export const ballBadge = '<svg class="capt" viewBox="0 0 30 30" role="img" aria-label="Capitán"><circle cx="15" cy="15" r="14" fill="#e4f03a" stroke="#0a3d2e" stroke-width="2"/><path d="M6 6c5 5 5 13 0 18M24 6c-5 5-5 13 0 18" fill="none" stroke="#fff" stroke-width="1.800"/><text x="15" y="20.500" text-anchor="middle" font-weight="800" font-size="15" fill="#0a3d2e">C</text></svg>';

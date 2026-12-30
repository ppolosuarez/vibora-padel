// Dibuja el logotipo: una víbora que forma una V y guarda la bola. node brand/logo.mjs
import { writeFileSync } from 'node:fs';
const P = [[[9, 9], [12, 26], [19, 47], [31, 53.5]], [[31, 53.5], [41, 57], [46, 40], [49, 27]], [[49, 27], [51, 18], [51, 12], [44, 11.5]]];
const bz = ([a, b, c, d], t) => [0, 1].map((i) => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * b[i] + 3 * (1 - t) * t * t * c[i] + t ** 3 * d[i]);
const pts = P.flatMap((s, k) => Array.from({ length: 24 }, (_, i) => bz(s, (i + (k ? 1 : 0)) / 24)));
const n = pts.length, w = (u) => 0.8 + 5.9 * Math.sin(Math.min(1, u * 1.55) * Math.PI / 2) - 1.3 * Math.max(0, u - 0.72) / 0.28;
const nor = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); return [-y / l, x / l]; });
const f = (p) => p.map((x) => x.toFixed(1)).join(' ');
const side = (k) => pts.map((p, i) => [p[0] + nor[i][0] * w(i / n) * k, p[1] + nor[i][1] * w(i / n) * k]);
const body = 'M' + [...side(1), ...side(-1).reverse()].map(f).join('L') + 'Z';
// Rombos del lomo, repartidos por distancia real sobre la curva
const len = [0]; for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
const gems = []; for (let d = 17; d < len[n - 1] - 13; ) {
  const j = len.findIndex((x) => x >= d), k = w(j / n), [nx, ny] = nor[j], [x, y] = pts[j], h = k * 0.56, l = k * 0.62;
  gems.push('M' + [[x + nx * h, y + ny * h], [x + ny * l, y - nx * l], [x - nx * h, y - ny * h], [x - ny * l, y + nx * l]].map(f).join('L') + 'Z'); d += k * 1.62;
}
export const snake = (c = '#fff', z = '#0a3d2e', eye = '#0a3d2e') => `<path d="${body}" fill="${c}"/><path d="${gems.join('')}" fill="${z}"/><path d="M26 17.500c-3.500 1-5.500 2.500-8 2m8-2c-3 0-5-.5-7.500-2.500" transform="translate(3 -1)" fill="none" stroke="#ff5a3c" stroke-width="1.700" stroke-linecap="round"/><path d="M47 5.800C41 3.200 33 6.500 28 13.500c-1.300 2-.6 4.200 1.700 4.900C37 20.500 45 20.500 50 18.500L52.500 11C51 8.500 49.500 6.800 47 5.800Z" fill="${c}"/><path d="M36 10.200l5.500-1.200c-.4 2.600-3.200 3.900-5.500 1.200Z" fill="${eye}"/>`;
export const ballSvg = '<circle cx="29.500" cy="34" r="7.200" fill="#e4f03a"/><path d="M24.400 29c3 2.600 3 7.400 0 10M34.600 29c-3 2.600-3 7.400 0 10" fill="none" stroke="#fff" stroke-width="1.300"/>';
const wrap = (x, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${bg}${x}</svg>\n`;
const icon = wrap(`<g transform="translate(6.500 6) scale(.82)">${snake()}${ballSvg}</g>`, '<defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#0f6b4b"/><stop offset="1" stop-color="#072b20"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="url(#g)"/>');
if (process.argv[1]?.endsWith('logo.mjs')) {
  writeFileSync(new URL('../public/icon.svg', import.meta.url), icon);
  writeFileSync(new URL('../public/logo.js', import.meta.url), `// Generado por brand/logo.mjs\nexport const MARK = '<svg class="mark" viewBox="4 2 52 58" aria-hidden="true">${snake()}${ballSvg}</svg>';\n`);
}

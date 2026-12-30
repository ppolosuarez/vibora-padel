// Genera demo/index.html: un único archivo que funciona sin servidor.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const here = (p) => new URL(p, import.meta.url).pathname;
const js = (await build({ entryPoints: [here('demo.js')], bundle: true, format: 'iife', target: 'es2022', charset: 'utf8', write: false })).outputFiles[0].text;
let html = readFileSync(here('../public/index.html'), 'utf8');
const desc = 'Juego de mánager de pádel, tipo fantasy de liga: alineas tres chicos y tres chicas como cromos sobre una pista en perspectiva, pujas en un mercado diario con precios que cambian, pagas cláusulas y compites en una liga con rivales automáticos. Aspecto de app deportiva en verde oscuro y blanco con detalles coral. Resultados simulados.';
html = html.replace(/<title>.*<\/title>/, `<title>Víbora, fantasy de pádel</title>\n<meta name="claude:search" content="${desc}">`)
  .replace(/<link rel="(manifest|icon)".*>\n/g, '')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${readFileSync(here('../public/style.css'), 'utf8').replace('archivo.woff2', `data:font/woff2;base64,${readFileSync(here('../public/archivo.woff2')).toString('base64')}`)}</style>`)
  .replace('<script type="module" src="boot.js"></script>', () => `<script>\n${js.replaceAll('</script', '<\\/script')}</script>`);
writeFileSync(here('index.html'), html); console.log('demo/index.html', (html.length / 1024).toFixed(0) + ' KB');

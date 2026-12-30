# Víbora, fantasy de pádel

Juego de mánager sobre el circuito Premier Padel: ligas privadas, mercado diario con pujas, cláusulas, precios que cambian y puntos por partido.

## Probarlo en tu ordenador

Necesitas Node 22.13 o superior.

En Windows, haz doble clic en `iniciar.bat`. En Mac o Linux:

```
npm install
npm run dev
```

Abre http://localhost:3000. En este modo el código de administrador es `admin` y puedes simular torneos desde Menú > Administración > Torneos, en cuanto haya llegado su fecha. Para ver el juego en marcha sin esperar, abre `demo/index.html`.

## Desplegarlo

### Render + Neon

1. **Base de datos.** Crea un proyecto en https://neon.tech y copia la dirección de conexión (`postgresql://...`).
2. **Código.** Sube esta carpeta a un repositorio de GitHub.
3. **Servidor.** En https://render.com elige New > Blueprint y selecciona el repositorio. Render lee `render.yaml` y te pide `DATABASE_URL` (la de Neon) y `PADEL_API_TOKEN` (puedes dejarla vacía de momento).
4. **Administrador.** En Render, pestaña Environment, copia el valor de `ADMIN_CODE`. Crea tu cuenta en la app y escríbelo en Menú > Soy el administrador.

Un servidor gratuito se duerme cuando nadie entra. El juego no pierde nada: al despertar resuelve los cierres, alineaciones y premios pendientes.

### Otro servidor

```
docker build -t vibora .
docker run -p 3000:3000 -v vibora:/data -e DATA_DIR=/data -e ADMIN_CODE=tu-codigo --user root vibora
```

Usa una sola instancia si guardas en SQLite. Ponlo detrás de HTTPS y con `TRUST_PROXY=1`.

## Fotos, ranking y resultados reales

Crea una cuenta en https://padelapi.org y copia tu clave. En tu ordenador, pégala en `dev.env`; en Render, en `PADEL_API_TOKEN`. Según su web, el plan gratuito incluye jugadores, calendario, ranking actual y resultados de los últimos 6 meses.

- **Fotos y ranking:** se traen al arrancar y una vez por semana. También en Administración > Traer fotos y ranking.
- **Resultados:** cada 10 minutos, desde tres días antes de cada torneo. Si un torneo no se reconoce por nombre y fecha, pon su número en Administración > Torneos.

**Fotos propias.** En Administración > Fotos de jugadores puedes subir muchas a la vez, con el nombre del jugador en cada archivo. Tienen prioridad sobre las de la API. Quien no tenga foto sale con una ilustración.

**Permisos.** Padel API no licencia las fotos: son de terceros. Por eso en internet no se muestran, salvo que actives `API_PHOTOS=1` con la autorización de sus autores y de los jugadores. En tu ordenador vienen activadas en `dev.env`. Las que subas a mano se muestran siempre: sube solo fotos autorizadas.

**A mano.** Administración > Meter un resultado a mano.

Si juega alguien que no está en el ranking, aparece en «Jugadores por revisar»: lo unes con un jugador existente o lo añades.

El ranking se actualiza pegando la lista (`nombre;país;puntos`) en Administración > Actualizar el ranking.

## Cambiar las reglas

Todo está en `RULES`, al principio de `shared/engine.js`: presupuesto, titulares, tamaño de plantilla, hora del mercado, puntos y cláusulas. El nombre «Víbora» está en `public/index.html`, `public/app.js` y `public/manifest.webmanifest`.

## Cómo está hecho

- `shared/`: reglas, jugadores, calendario y rutas. Lo usan el servidor y la demo.
- `server/`: cuentas, base de datos y conexión con Padel API.
- `public/`: la interfaz, sin compilación.
- `brand/`: genera el logo. `node brand/logo.mjs`.
- `demo/`: versión sin servidor. Se regenera con `npm run demo`.
- `npm test` ejecuta las pruebas. Con `TEST_DATABASE_URL` (una base vacía, solo para pruebas) también prueba PostgreSQL.

Está pensado para ligas de amigos o de un club. Cada cambio bloquea un momento los datos comunes, así que con miles de usuarios a la vez habría que separar las ligas de los precios.

## Datos iniciales

Ranking FIP a 28 de diciembre de 2026 (100 hombres y 100 mujeres) y calendario 2027. Los precios los calcula el juego a partir del ranking; no son oficiales. Proyecto independiente, sin relación con Premier Padel ni con la FIP.

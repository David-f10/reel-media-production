'use strict';
// Banc NAVIGATEUR — PR FAVICON : l'icône d'onglet de review.html suit le média.
// Seul rel="icon" bascule (apple-touch-icon HORS périmètre). Le <link> statique garde le chemin RÉEL en repli.
//   #1 (mordant, ROUGE sur main) : jeton m=Maman Vogue → href de rel="icon" = /favicon-mv-32.png
//   #2 : jeton sans m (ou Réel) → href de rel="icon" reste /favicon-32.png (tous les liens déjà émis)
//   #3 : favicon-mv-32.png existe à la racine et pèse 1310 octets
//   #4 (préservation) : apple-touch-icon NE bascule PAS ; le titre/les libellés restent gérés comme avant

const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const f = p === '/' ? 'index.html' : p.replace(/^\//, '');
  const abs = path.join(ROOT, f);
  if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : (f.endsWith('.css') ? 'text/css' : (f.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8')) });
  res.end(fs.readFileSync(abs));
});
let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };
const tok = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url') + '.xsig'; // charge d'affichage (décodée en page, sig non vérifiée ici)

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const base = 'http://127.0.0.1:' + port + '/';
  const page = await (await browser.newContext()).newPage();
  try {
    // #3 — STATIQUE : le fichier existe à la racine et pèse exactement 1310 octets (déposé tel quel, pas ré-encodé)
    {
      const fav = path.join(ROOT, 'favicon-mv-32.png');
      const existe = fs.existsSync(fav);
      const taille = existe ? fs.statSync(fav).size : 0;
      ok('⛔ #3 : favicon-mv-32.png existe à la racine et pèse 1310 octets [' + (existe ? taille : 'absent') + ']', existe && taille === 1310);
    }

    const lire = async (token) => {
      await page.goto(base + 'review.html?code=FMV1&v=V1&url=&t=' + token);
      await page.waitForFunction(() => typeof getParams === 'function', { timeout: 8000 });
      return page.evaluate(() => {
        getParams();
        const g = (sel) => { const e = document.querySelector(sel); return e ? e.getAttribute('href') : null; };
        return { icon: g('link[rel="icon"]'), apple: g('link[rel="apple-touch-icon"]') };
      });
    };

    console.log('\n\x1b[1m#1 — jeton m=Maman Vogue → rel="icon" bascule\x1b[0m');
    const mv = await lire(tok({ c: 'FMV1', i: 's1', e: 9e9, m: 'Maman Vogue' }));
    ok('⛔ #1 : rel="icon" href = /favicon-mv-32.png [' + mv.icon + ']', mv.icon === '/favicon-mv-32.png');
    ok('⛔ #4 : apple-touch-icon NE bascule PAS (hors périmètre) [' + mv.apple + ']', mv.apple === '/apple-touch-icon.png');

    console.log('\n\x1b[1m#2 — jeton sans m (et Réel) → repli Réel\x1b[0m');
    const sansM = await lire(tok({ c: 'FMV1', i: 's1', e: 9e9 }));
    ok('⛔ #2 : sans m → rel="icon" reste /favicon-32.png (liens déjà émis) [' + sansM.icon + ']', sansM.icon === '/favicon-32.png');
    const reel = await lire(tok({ c: 'M1', i: 's2', e: 9e9, m: 'Réel Média' }));
    ok('#2 : m=Réel Média → rel="icon" reste /favicon-32.png [' + reel.icon + ']', reel.icon === '/favicon-32.png');

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

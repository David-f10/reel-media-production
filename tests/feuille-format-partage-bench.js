'use strict';
// Banc NAVIGATEUR + NODE — Route B / B2 : le convertisseur ff-format.js est un module PARTAGÉ (UMD). On prouve que
// le navigateur le charge (window._FF) ET qu'il produit EXACTEMENT la même sortie que le require node (même source,
// zéro dérive possible — mais on le vérifie pour que le partage ne puisse pas se casser en silence).

const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const f = p === '/' ? 'index.html' : p.replace(/^\//, '');
  const abs = path.join(ROOT, f);
  if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : (f.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8') });
  res.end(fs.readFileSync(abs));
});
let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };
const { migrerV1V2 } = require(path.join(__dirname, '..', 'ff-format.js'));

// fixtures synthétiques (aucun contenu réel) couvrant marqueurs de ligne, souligné, souligné cassé, types anciens.
const FIX = [
  { version: 1, news: [{ texte: '## Titre\n> Question ?\nal__pha beta', elements: [{ cle: 'a', type: 'Photo', debut: 4, fin: 5 }] }] },
  { version: 1, news: [{ texte: 'pour al____pha commissaire be__ta__,', elements: [{ cle: 'b', type: 'Chiffre', debut: 3, fin: 3 }] }] },
  { version: 1, news: [{ texte: 'un deux trois', elements: [{ cle: 'c', type: 'Fiche', debut: 0, fin: 1 }] }] },
];

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => !!(window._FF && window._FF.migrerV1V2), { timeout: 8000 });
    ok('⛔ le navigateur a chargé le module partagé (window._FF.migrerV1V2)', await page.evaluate(() => typeof window._FF.migrerV1V2 === 'function'));
    for (let i = 0; i < FIX.length; i++) {
      const srvOut = migrerV1V2(JSON.parse(JSON.stringify(FIX[i])));
      const cliOut = await page.evaluate((f) => window._FF.migrerV1V2(f), JSON.parse(JSON.stringify(FIX[i])));
      // on compare blocs + projection + éléments (le cœur) ; _migration (compteurs) doit aussi coïncider.
      const même = JSON.stringify(srvOut.blocks) === JSON.stringify(cliOut.blocks)
        && srvOut.news[0].texte === cliOut.news[0].texte
        && JSON.stringify(srvOut.news[0].elements) === JSON.stringify(cliOut.news[0].elements)
        && JSON.stringify(srvOut._migration) === JSON.stringify(cliOut._migration);
      ok('⛔ fixture #' + (i + 1) + ' : sortie navigateur ≡ sortie node (blocs + projection + éléments)', même);
    }
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

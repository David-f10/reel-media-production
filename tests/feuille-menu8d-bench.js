'use strict';
// Banc NAVIGATEUR — Lot 8d : déclarer AU POINT DE SÉLECTION (plus de palette en pied).
//   #1 (mordant) : plus de palette en pied (.ff-pal absente).
//   #2 (mordant) : une sélection fait SORTIR le menu (positionné) ; sélection vide → caché ; CHEZ LE CHEF → jamais de menu.
//   #3 (mordant) : choisir un type dans le menu POSE l'élément sur la sélection, aux bons indices de mots.
//   #4           : _feMenuCacher ferme le menu.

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
const ID = 'dddddddddddddddddddddddddddd8d00';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof feuilleSelMenu === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee ; la bascule rend riche par defaut
      
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      const TXT = 'Le maire inaugure la nouvelle salle ce matin devant la presse rassemblée pour cela.';
      _feuilleModele[ID] = { texte: TXT, musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      renderFeuilleSurface(ID);
      const ta = document.getElementById('feuille-ta-' + ID);
      const menu = () => document.getElementById('feuille-menu');
      const visible = () => { const m = menu(); return !!m && m.style.display === 'block'; };

      // #1 : plus de palette en pied
      out.pasDePalette = !sf.querySelector('.ff-pal');

      // #2 : sélection → menu positionné ; vide → caché ; chef → jamais
      ta.focus(); ta.setSelectionRange(3, 10); feuilleSelMenu(ID);
      out.menuSurSelection = visible();
      out.positionne = !!menu() && /px$/.test(menu().style.left) && /px$/.test(menu().style.top);
      ta.setSelectionRange(5, 5); feuilleSelMenu(ID);
      out.cacheSiVide = !visible();
      // chef : relecture, readonly, sélection possible mais AUCUN menu
      _feuilleModele[ID].enRelecture = true; renderFeuilleSurface(ID);
      const taC = document.getElementById('feuille-ta-' + ID); taC.setSelectionRange(3, 10); feuilleSelMenu(ID);
      out.chefSansMenu = !visible();

      // #3 : choisir un type dans le menu POSE l'élément sur la sélection
      _feuilleModele[ID].enRelecture = false; _feuilleModele[ID].elements = []; renderFeuilleSurface(ID);
      const ta2 = document.getElementById('feuille-ta-' + ID);
      // « nouvelle salle » = mots 4..5 → caractères 21..34
      ta2.focus(); ta2.setSelectionRange(21, 34); feuilleSelMenu(ID);
      const btnPhoto = [...menu().querySelectorAll('button')].find(b => b.dataset.type === 'Photo');
      out.menuAvantPose = visible();
      if (btnPhoto) btnPhoto.click();
      const e = _feuilleModele[ID].elements.find(x => x.type === 'Photo');
      out.pose = !!e && e.debut === 4 && e.fin === 5;
      out.cacheApresPose = !visible();

      // #4 : _feMenuCacher ferme
      ta2.setSelectionRange(3, 10); feuilleSelMenu(ID); const avant = visible();
      _feMenuCacher(); out.cacheParApi = avant === true && !visible();
      return out;
    }, ID);

    ok('⛔ #1 plus de palette en pied (.ff-pal absente)', r.pasDePalette === true);
    ok('⛔ #2 sélection → menu positionné ; vide → caché ; CHEZ LE CHEF → jamais [sur=' + r.menuSurSelection + ' pos=' + r.positionne + ' vide=' + r.cacheSiVide + ' chef=' + r.chefSansMenu + ']', r.menuSurSelection === true && r.positionne === true && r.cacheSiVide === true && r.chefSansMenu === true);
    ok('⛔ #3 choisir un type dans le menu POSE l\'élément (Photo, mots 4..5) + ferme le menu [pose=' + r.pose + ' avant=' + r.menuAvantPose + ' apres=' + r.cacheApresPose + ']', r.menuAvantPose === true && r.pose === true && r.cacheApresPose === true);
    ok('#4 _feMenuCacher ferme le menu', r.cacheParApi === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

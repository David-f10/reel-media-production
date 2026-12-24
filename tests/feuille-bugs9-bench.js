'use strict';
// Banc NAVIGATEUR — régression prod (retours de David).
//   BUG 1 (mordant) : poser CHAQUE type de FEUILLE_PALETTE via le menu produit un élément — y compris les types à
//                     apostrophe (« Étiquette d'accroche », « Son d'origine ») qui cassaient l'onclick en ligne.
//   BUG 2 (mordant) : poser un élément met à jour les DEUX compteurs (gauche ET droite), plus seulement la gauche.
//   BUG 5 (mordant) : pas la place en dessous → le menu se RETOURNE vers le haut ; toutes les entrées restent dans le cadre.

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
const ID = 'b9b9b9b9b9b9b9b9b9b9b9b9b9b9b900';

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
      _feuilleModele[ID] = { texte: 'un deux trois quatre cinq six sept huit', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      renderFeuilleSurface(ID);
      const ta = document.getElementById('feuille-ta-' + ID);

      // BUG 1 : poser chaque type via le menu (clic réel sur le bouton)
      FEUILLE_PALETTE.forEach(t => {
        ta.focus(); ta.setSelectionRange(0, 8); feuilleSelMenu(ID);
        const menu = document.getElementById('feuille-menu');
        const btn = menu && [...menu.querySelectorAll('button')].find(b => b.dataset.type === t);
        if (btn) btn.click();
      });
      out.posed = _feuilleModele[ID].elements.map(e => e.type);
      out.tous = FEUILLE_PALETTE.every(t => out.posed.includes(t));
      out.apostrophes = out.posed.includes("Étiquette d'accroche") && out.posed.includes("Son d'origine");

      // BUG 2 : les DEUX compteurs reflètent le nombre d'éléments
      const n = _feuilleModele[ID].elements.length;
      const gauche = (document.getElementById('feuille-infon-' + ID) || {}).textContent || '';
      const droite = (document.getElementById('feuille-infor-' + ID) || {}).textContent || '';
      out.n = n;
      out.syncGauche = new RegExp(n + ' élément').test(gauche);
      out.syncDroite = new RegExp(n + ' élément').test(droite);
      return out;
    }, ID);

    ok('⛔ BUG 1 : les 7 types se posent via le menu, apostrophes comprises [' + JSON.stringify(r.posed) + ']', r.tous === true && r.apostrophes === true);
    ok('⛔ BUG 2 : les deux compteurs reflètent les ' + r.n + ' éléments (gauche ET droite) [g=' + r.syncGauche + ' d=' + r.syncDroite + ']', r.syncGauche === true && r.syncDroite === true);

    // BUG 5 : viewport COURT → le menu sous la sélection déborderait ; il doit se retourner et rester dans le cadre.
    const page2 = await (await browser.newContext({ viewport: { width: 820, height: 320 } })).newPage();
    await page2.goto('http://127.0.0.1:' + port + '/');
    await page2.waitForFunction(() => typeof feuilleSelMenu === 'function', { timeout: 8000 });
    const r5 = await page2.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee (2e contexte, BUG 5)
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      _feuilleModele[ID] = { texte: 'un deux trois quatre cinq six sept huit neuf dix', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      renderFeuilleSurface(ID);
      const ta = document.getElementById('feuille-ta-' + ID); ta.focus(); ta.setSelectionRange(0, 8); feuilleSelMenu(ID);
      const m = document.getElementById('feuille-menu'), mr = m.getBoundingClientRect();
      return { bottom: Math.round(mr.bottom), top: Math.round(mr.top), vh: window.innerHeight, h: Math.round(mr.height) };
    }, ID);
    await page2.context().close();
    ok('⛔ BUG 5 : menu retourné → tout dans le cadre (bottom ≤ hauteur fenêtre) [top=' + r5.top + ' bottom=' + r5.bottom + ' h=' + r5.h + ' vh=' + r5.vh + ']', r5.h > 120 && r5.top >= 0 && r5.bottom <= r5.vh);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

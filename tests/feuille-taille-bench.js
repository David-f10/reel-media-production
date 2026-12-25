'use strict';
// Banc NAVIGATEUR — la TAILLE du texte est réellement pilotée par A− / A+ sur la surface riche. Lacune trouvée par
// David : feuilleTaille pouvait être entièrement désactivé sans qu'aucun banc ne tombe. On MESURE la taille RENDUE.
//   #1 ⛔ A+ augmente la taille de police rendue du texte
//   #2 ⛔ A− la diminue
// Mordant : si feuilleTaille ne fait rien (ou n'applique pas --ff-fs), la taille rendue ne bouge pas → rouge.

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
const ID = 'taillebtaillebtaillebtailleb0000';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof feuilleTaille === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = true;
      try { localStorage.setItem('feuille-taille', '100'); } catch (e) {}
      const win = document.createElement('div'); win.className = 'ff-win'; win.id = 'feuille-fenetre'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      _feuilleModele[ID] = { texte: 'le maire inaugure la salle', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      renderFeuilleSurface(ID);
      const ed = document.getElementById('feuille-rich-' + ID);
      const px = () => parseFloat(getComputedStyle(ed).fontSize);
      feuilleTaille(ID, 0);               // établit 100 % → --ff-fs posé
      const base = px();
      feuilleTaille(ID, 1);               // A+ → cran supérieur
      const plus = px();
      feuilleTaille(ID, -1); feuilleTaille(ID, -1);   // A− A− → revient à 100 puis descend
      const moins = px();
      return { base, plus, moins, lbl: (document.querySelector('.ff-tpct') || {}).textContent || '' };
    }, ID);

    ok('⛔ #1 A+ augmente la taille rendue [base=' + r.base + 'px → +' + r.plus + 'px]', r.plus > r.base + 0.5);
    ok('⛔ #2 A− diminue la taille rendue [base=' + r.base + 'px → −' + r.moins + 'px]', r.moins < r.base - 0.5);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

'use strict';
// Banc NAVIGATEUR — MOBILE : les trois colonnes deviennent trois onglets, et chaque carte d'élément a un bouton
// « voir dans le texte » (pas de survol sur un téléphone). On teste le contrôleur (le CSS media query n'est pas testé).
//   #1 ⛔ barre d'onglets : Texte + Éléments(n) ; feuilleTab change l'onglet actif (data-ftab + .on)
//   #2 ⛔ chaque carte d'élément a un bouton « voir » ; feuilleVoir bascule sur l'onglet Texte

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
const ID = 'mobilemobilemobilemobilemobile00';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 390, height: 780 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof feuilleTab === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = true;
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; win.id = 'feuille-fenetre'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true }; _feEtiquettes[ID] = true;
      _feuilleModele[ID] = { texte: 'le maire inaugure la salle ce matin', musique: '', decisions: {}, journal: [], enRelecture: false,
        elements: [{ cle: 'ph', type: 'Photo', debut: 3, fin: 4 }] };
      renderFeuilleSurface(ID);

      const tabs = document.getElementById('feuille-tabs-' + ID);
      out.barre = !!tabs && [...tabs.querySelectorAll('button')].map(b => b.dataset.ft).join(',') === 'texte,elements';
      out.defaut = win.dataset.ftab === 'texte' && tabs.querySelector('button[data-ft="texte"]').classList.contains('on');
      feuilleTab(ID, 'elements');
      out.switch = win.dataset.ftab === 'elements' && tabs.querySelector('button[data-ft="elements"]').classList.contains('on') && !tabs.querySelector('button[data-ft="texte"]').classList.contains('on');

      const carte = document.querySelector('#feuille-els-' + ID + ' .ff-card');
      out.voirBtn = !!carte && !!carte.querySelector('.ff-voir');
      // feuilleVoir bascule sur l'onglet Texte
      feuilleVoir(ID, 'ph');
      out.voirSwitch = win.dataset.ftab === 'texte';
      return out;
    }, ID);

    ok('⛔ #1 barre d\'onglets Texte/Éléments + bascule active [barre=' + r.barre + ' défaut=' + r.defaut + ' switch=' + r.switch + ']', r.barre && r.defaut && r.switch);
    ok('⛔ #2 bouton « voir dans le texte » par carte, et feuilleVoir bascule sur Texte [voir=' + r.voirBtn + ' switch=' + r.voirSwitch + ']', r.voirBtn && r.voirSwitch);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

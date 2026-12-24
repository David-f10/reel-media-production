'use strict';
// Banc NAVIGATEUR — Route B / B5 : le menu de sélection de la surface riche ne garde QUE les 5 types + 2 régimes
// (la mise en forme est dans la barre), et poser mappe la sélection DOM → indices de mots.
//   #1 ⛔ le menu propose les 7 types, et AUCUNE option de mise en forme (data-fmt absent)
//   #2 ⛔ poser un type sur une sélection → élément aux bons mots + visible en colonne droite
//   #3 ⛔ chez le CHEF (verrou) : jamais de menu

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
const ID = 'menub5menub5menub5menub5menub500';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof feRicheSelMenu === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = true;
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true }; _feEtiquettes[ID] = true;
      _feuilleModele[ID] = { texte: 'le maire inaugure la salle ce matin', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      renderFeuilleSurface(ID);
      const ed = document.getElementById('feuille-rich-' + ID);
      const mots = s => (String(s).match(/\S+/g) || []);
      const tn = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT).nextNode();   // « le maire inaugure la salle ce matin »
      const selectionner = (a, b) => { const s = getSelection(), rg = document.createRange(); rg.setStart(tn, a); rg.setEnd(tn, b); s.removeAllRanges(); s.addRange(rg); };

      // #1 : menu réduit aux types (aucune mise en forme)
      selectionner(18, 26); feRicheSelMenu(ID);   // « la salle »
      const menu = document.getElementById('feuille-menu');
      const types = [...menu.querySelectorAll('button[data-type]')].map(b => b.dataset.type);
      out.sept = ['Étiquette d\u0027accroche', 'Photo', 'Vidéo', 'Facecam', 'Texte curation', 'Voix off', 'Son d\u0027origine'].every(t => types.includes(t));
      out.pasDeFormat = menu.querySelectorAll('[data-fmt]').length === 0;

      // #2 : poser Photo sur la sélection → élément aux bons mots
      const btn = [...menu.querySelectorAll('button[data-type]')].find(b => b.dataset.type === 'Photo');
      btn.click();   // feRichePoser
      const e0 = _feuilleModele[ID].elements[0];
      out.pose = !!e0 && e0.type === 'Photo' && mots(_feuilleModele[ID].texte).slice(e0.debut, e0.fin + 1).join(' ') === 'la salle';
      out.enColonne = document.querySelectorAll('#feuille-els-' + ID + ' [data-h="' + (e0 && e0.cle) + '"]').length > 0;

      // #3 : chez le chef (verrou) → jamais de menu
      _feuilleModele[ID].enRelecture = true; renderFeuilleSurface(ID);
      feRicheSelMenu(ID);   // pas de surface riche en verrou (le chef a le textarea) → _feRicheEd null → caché
      const m2 = document.getElementById('feuille-menu');
      out.chefSansMenu = !m2 || m2.style.display !== 'block';
      return out;
    }, ID);

    ok('⛔ #1 menu = 7 types, AUCUNE mise en forme [sept=' + r.sept + ' pasFormat=' + r.pasDeFormat + ']', r.sept && r.pasDeFormat);
    ok('⛔ #2 poser Photo sur « la salle » → élément aux bons mots + colonne droite [pose=' + r.pose + ' colonne=' + r.enColonne + ']', r.pose && r.enColonne);
    ok('⛔ #3 chez le chef (verrou) → jamais de menu [' + r.chefSansMenu + ']', r.chefSansMenu === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

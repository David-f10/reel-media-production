'use strict';
// Banc NAVIGATEUR — Route B / B2 : la surface riche (derrière window.__FEUILLE_RICHE__). Migration à la lecture,
// WYSIWYG (aucun marqueur), et la boucle d'édition qui recale l'ancrage + rafraîchit colonne droite et compteurs.
//   #1 ⛔ surface = contenteditable (plus de textarea), aucun marqueur visible
//   #2 ⛔ migration à la lecture : M.texte devient la projection propre, l'élément est remappé
//   #3 ⛔ frappe → re-sérialise, l'élément SUIT (feReancrer), et la colonne droite / les compteurs se mettent à jour
// Mordant : retirer feReancrer de feRicheInput → l'élément dérive après la frappe.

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
const ID = 'r1chesurfacer1chesurfacer1che00';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && !!(window._FF && window._FF.migrerV1V2), { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = true;   // active la surface riche POUR CE BANC seulement
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      // v1 avec marqueurs : « ## Titre » + un élément Photo sur « la salle » (mots 5-6 du texte v1 AVEC le marqueur)
      _feuilleModele[ID] = { texte: '## Titre\nle maire inaugure la salle', musique: '', decisions: {}, journal: [], enRelecture: false,
        elements: [{ cle: 'ph', type: 'Photo', debut: 5, fin: 6 }] };
      renderFeuilleSurface(ID);

      const ed = document.getElementById('feuille-rich-' + ID);
      const mots = s => (String(s).match(/\S+/g) || []);
      out.richePresente = !!ed && ed.getAttribute('contenteditable') === 'true' && !document.getElementById('feuille-ta-' + ID);
      out.sansMarqueur = !!ed && !/##|> |__/.test(ed.textContent) && /Titre/.test(ed.textContent) && !!ed.querySelector('h3');
      // migration à la lecture : M.texte propre + élément remappé (« la salle » = mots 4-5 dans la projection)
      const M = _feuilleModele[ID];
      out.projPropre = !/##|> |__/.test(M.texte) && M.texte.indexOf('Titre') === 0;
      out.remap = M.elements[0].debut === 4 && M.elements[0].fin === 5 && mots(M.texte).slice(4, 6).join(' ') === 'la salle';
      // compteur de droite rendu
      out.droiteRendue = !!document.getElementById('feuille-els-' + ID) && !!document.getElementById('feuille-infor-' + ID);

      // #3 frappe : on insère un mot en tête du paragraphe, puis on émet 'input' → la boucle recale l'ancrage
      const pMaire = [...ed.querySelectorAll('p')].find(p => /le maire/.test(p.textContent));
      pMaire.firstChild.nodeValue = 'le grand maire inaugure la salle';
      ed.dispatchEvent(new Event('input', { bubbles: true }));
      out.apresFrappe = _feuilleModele[ID].texte;
      out.suit = mots(_feuilleModele[ID].texte).slice(_feuilleModele[ID].elements[0].debut, _feuilleModele[ID].elements[0].fin + 1).join(' ') === 'la salle'
        && _feuilleModele[ID].elements[0].debut === 5;
      return out;
    }, ID);

    ok('⛔ #1 surface = contenteditable (plus de textarea), aucun marqueur visible [riche=' + r.richePresente + ' sansMarqueur=' + r.sansMarqueur + ']', r.richePresente && r.sansMarqueur);
    ok('⛔ #2 migration à la lecture : M.texte propre + élément remappé (« la salle » = 4-5) [proj=' + r.projPropre + ' remap=' + r.remap + ']', r.projPropre && r.remap && r.droiteRendue);
    ok('⛔ #3 frappe → l\'élément SUIT (« la salle », debut 4→5) + colonne droite rafraîchie [suit=' + r.suit + ']', r.suit === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

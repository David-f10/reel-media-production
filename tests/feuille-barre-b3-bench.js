'use strict';
// Banc NAVIGATEUR — Route B / B3 : la barre d'outils de la surface riche agit sur le contenteditable.
//   #1 ⛔ la barre est là (fixe) avec Gras/Italique/Souligné, align, listes, retrait, effacer
//   #2 ⛔ Gras sur une sélection → le run devient b:true (sérialisé)
//   #3 ⛔ Titre de section sur un bloc → type titre (<h3>) ; Liste à puces → type ul ; Retrait → indent
//   #4 ⛔ une action de la barre NE DÉPLACE PAS l'ancrage (le texte ne change pas)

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
const ID = 'barreb3barreb3barreb3barreb30000';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof feRicheInline === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = true;
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      _feuilleModele[ID] = { texte: 'le maire inaugure la salle\nseconde ligne du texte', musique: '', decisions: {}, journal: [], enRelecture: false,
        elements: [{ cle: 'ph', type: 'Photo', debut: 3, fin: 4 }] };   // « la salle »
      renderFeuilleSurface(ID);
      const ed = document.getElementById('feuille-rich-' + ID);
      const mots = s => (String(s).match(/\S+/g) || []);
      out.barre = !!document.querySelector('.ff-barre') && document.querySelectorAll('.ff-barre .ff-bt').length >= 10 && !!document.querySelector('.ff-barre .ff-bsel');

      // #2 Gras sur « maire » (bloc 1). On sélectionne le mot puis on applique.
      const p1 = ed.querySelector('p'); const tn = p1.firstChild;
      const sel = getSelection(); const rg = document.createRange(); rg.setStart(tn, 3); rg.setEnd(tn, 8); sel.removeAllRanges(); sel.addRange(rg);
      feRicheInline(ID, 'bold');
      const v2 = feDomVersV2(ed); const run = (v2.blocks[0].runs || []).find(x => x.b && /maire/.test(x.t));
      out.gras = !!run;

      // #4 l'élément n'a pas bougé (le texte est inchangé)
      out.ancrageStable = _feuilleModele[ID].elements[0].debut === 3 && mots(_feuilleModele[ID].texte).slice(3, 5).join(' ') === 'la salle';

      // #3 Titre sur le bloc 2, puis Liste à puces, puis Retrait — on place le caret dans le bloc 2 d'abord
      const blocs2 = feDomBlocs(ed); const tn2 = document.createTreeWalker(blocs2[1], NodeFilter.SHOW_TEXT).nextNode();
      const put = (node) => { const s = getSelection(), r = document.createRange(); r.setStart(node, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r); };
      put(tn2); feRicheLigne(ID, 'titre');
      out.titre = !!document.getElementById('feuille-rich-' + ID).querySelector('h3');
      const ed2 = document.getElementById('feuille-rich-' + ID); const b2 = feDomBlocs(ed2)[1];
      put(document.createTreeWalker(b2, NodeFilter.SHOW_TEXT).nextNode()); feRicheLigne(ID, 'ul');
      out.liste = feDomVersV2(document.getElementById('feuille-rich-' + ID)).blocks[1].type === 'ul';
      const ed3 = document.getElementById('feuille-rich-' + ID); const b3 = feDomBlocs(ed3)[1];
      put(document.createTreeWalker(b3, NodeFilter.SHOW_TEXT).nextNode()); feRicheRetrait(ID, 1);
      out.retrait = (feDomVersV2(document.getElementById('feuille-rich-' + ID)).blocks[1].indent | 0) === 1;

      // #4bis : après TOUTES ces actions de structure/style, l'élément vise toujours « la salle »
      out.ancrageApres = mots(_feuilleModele[ID].texte).slice(_feuilleModele[ID].elements[0].debut, _feuilleModele[ID].elements[0].fin + 1).join(' ') === 'la salle';
      return out;
    }, ID);

    ok('⛔ #1 barre d\'outils présente (≥10 boutons + sélecteur de style) [' + r.barre + ']', r.barre === true);
    ok('⛔ #2 Gras sur une sélection → run b:true [' + r.gras + ']', r.gras === true);
    ok('⛔ #3 Titre → <h3> ; Liste à puces → type ul ; Retrait → indent 1 [titre=' + r.titre + ' liste=' + r.liste + ' retrait=' + r.retrait + ']', r.titre && r.liste && r.retrait);
    ok('⛔ #4 les actions de la barre NE DÉPLACENT PAS l\'ancrage (« la salle ») [stable=' + r.ancrageStable + ' après=' + r.ancrageApres + ']', r.ancrageStable && r.ancrageApres);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

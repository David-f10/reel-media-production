'use strict';
// Banc NAVIGATEUR — Lot 2 : VERROU DE TEXTE côté navigateur (décision David : verrou client, pas serveur).
// Lot 5 : un seul texte à l'écran. En relecture il n'y a AUCUNE zone de saisie ; l'aperçu annoté est seul et le
// chef sélectionne par GLISSEMENT. La palette d'écriture est gelée, les contrôles d'annotation (Barrer / Je valide)
// sont présents. Hors relecture (écriture) : l'aperçu + « Modifier le texte », qui fait apparaître la zone ÉDITABLE.
//
//   #1 (mordant) : relecture OUVERTE → AUCUNE zone de saisie éditable (texte verrouillé) + aperçu présent
//   #2           : relecture OUVERTE → palette d'écriture gelée (pas de bouton « + Fiche ») ; annotation présente
//   #3           : écriture → « Modifier le texte » + palette, pas de saisie par défaut, et l'édition donne une zone ÉDITABLE
//   #4           : accepter PENDANT la relecture change le texte + réancre, la prose restant verrouillée (aucune saisie)
// Reproduction (voir rapport) : faire rendre une <textarea> en relecture (p. ex. ignorer `verrou` dans le branchement
//   édition de renderFeuilleSurface) → #1 rouge, car une zone de saisie éditable réapparaît.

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

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof _feuilleModele !== 'undefined', { timeout: 8000 });
    const r = await page.evaluate(() => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee (chef v1 + repli) ; la bascule rend riche par defaut

      const sf = document.createElement('div'); sf.id = 'feuille-surface-V'; document.body.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-V'; document.body.appendChild(stt);
      _feuilleEtat['V'] = { charge: true };
      _feuilleModele['V'] = { texte: 'le chat noir dort', elements: [], musique: '', decisions: {}, journal: [], enRelecture: true };
      renderFeuilleSurface('V');
      // lot 8a : UNE seule surface dans les deux états. RELECTURE : la textarea (.ff-ed) existe mais est READONLY
      // (texte non librement modifiable) ; le calque (.ff-bg) est présent. Le chef sélectionne dans le texte même.
      const taV = () => sf.querySelector('.ff-ed');
      const o = {
        saisieVerrou: !!taV() && taV().readOnly === true,
        calqueOuvert: !!sf.querySelector('.ff-bg'),
        annotationPresente: /Barrer/.test(sf.innerHTML) && /Je valide/.test(sf.innerHTML),
      };
      // ÉCRITURE : la MÊME surface, textarea ÉDITABLE (non readonly) ; déclaration par le MENU à la sélection (lot 8d).
      _feuilleModele['V'].enRelecture = false;
      renderFeuilleSurface('V');
      o.editableEcriture = !!taV() && taV().readOnly === false;
      o.menuEcriture = /le menu de types sort là/.test(sf.innerHTML);
      return o;
    });
    ok('⛔ #1 relecture ouverte → textarea READONLY (texte verrouillé) + calque présent [verrou=' + r.saisieVerrou + ']', r.saisieVerrou === true && r.calqueOuvert === true);
    ok('#2 relecture ouverte → annotation chef présente (Barrer / Je valide)', r.annotationPresente === true);
    ok('⛔ #3 écriture → MÊME surface, textarea ÉDITABLE + déclaration par le menu à la sélection [editable=' + r.editableEcriture + ' menu=' + r.menuEcriture + ']', r.editableEcriture === true && r.menuEcriture === true);

    // #4 : ACCEPTER PENDANT LA RELECTURE — le verrou gèle l'édition libre mais PAS l'acceptation.
    // Accepter « barrer chat » doit changer le texte ('le chat noir dort' → 'le noir dort') ET réancrer
    // l'élément posé sur « noir » (mot 2 → mot 1). La prose reste readonly (édition libre toujours gelée).
    const w = await page.evaluate(() => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee (chef v1 + repli) ; la bascule rend riche par defaut

      const sf = document.createElement('div'); sf.id = 'feuille-surface-W'; document.body.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-W'; document.body.appendChild(stt);
      _feuilleEtat['W'] = { charge: true };
      _feuilleModele['W'] = { texte: 'le chat noir dort', elements: [{ cle: 'e1', type: 'Fiche', debut: 2, fin: 2 }], musique: '', decisions: {},
        journal: [{ id: 'j1', type: 'barrer', zone: 'news', a: 3, b: 7, vise: 'chat', avant: 'le ', apres: ' noir' }], enRelecture: true };
      renderFeuilleSurface('W');
      feuilleAccepter('W', 'j1');
      const M = _feuilleModele['W'];
      const ta = sf.querySelector('.ff-ed');
      return { texte: M.texte, debut: M.elements[0].debut, etat: (M.decisions['j1'] || {}).etat, readonly: !!ta && ta.readOnly === true };
    });
    ok('⛔ #4 accepter PENDANT la relecture → le texte change [' + w.texte + ']', w.texte === 'le noir dort' && w.etat === 'acceptee');
    ok('⛔ #4 les ancres suivent (élément « noir » : mot 2 → mot 1) [' + w.debut + ']', w.debut === 1);
    ok('#4 la textarea reste READONLY pendant l\'acceptation', w.readonly === true);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

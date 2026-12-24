'use strict';
// Banc NAVIGATEUR — Route B / lot B1 : le noyau v2 ⇄ DOM ⇄ projection ⇄ sélection (fonctions NON câblées).
//   #1 ⛔ round-trip v2 → DOM → v2 : blocs (p/titre/question/ul/ol/check), align, runs (gras/ital/soul) conservés
//   #2 ⛔ projection : texte propre, blocs joints par \n, AUCUN marqueur (##, >, __)
//   #3 ⛔ sélection : (node,off) → offset de projection, et l'inverse, cohérents à travers les blocs
//   #4 ⛔ ancrage : éditer le DOM → re-sérialiser → feReancrer garde l'élément sur le même passage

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
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof feEditeurHtml === 'function' && typeof feDomVersV2 === 'function' && typeof feReancrer === 'function', { timeout: 8000 });
    const r = await page.evaluate(() => {
      const out = {};
      const ed = document.createElement('div'); ed.contentEditable = 'true'; document.body.appendChild(ed);

      // #1 round-trip : un v2 couvrant tous les types de bloc + styles de run
      const v2 = { version: 2, blocks: [
        { id: 'b0', type: 'titre', runs: [{ t: 'Le titre' }] },
        { id: 'b1', type: 'p', align: 'center', runs: [{ t: 'un ' }, { t: 'gras', b: true }, { t: ' et ' }, { t: 'ital', i: true }, { t: ' et ' }, { t: 'soul', u: true }] },
        { id: 'b2', type: 'question', runs: [{ t: 'Une question ?' }] },
        { id: 'b3', type: 'ul', runs: [{ t: 'puce une' }] },
        { id: 'b4', type: 'ul', runs: [{ t: 'puce deux' }] },
        { id: 'b5', type: 'ol', runs: [{ t: 'num une' }] },
        { id: 'b6', type: 'check', runs: [{ t: 'à cocher' }] },
      ] };
      ed.innerHTML = feEditeurHtml(v2);
      const v2b = feDomVersV2(ed);
      const types = v2b.blocks.map(b => b.type);
      const textes = v2b.blocks.map(b => (b.runs || []).map(x => x.t).join(''));
      const styleRun = (v2b.blocks[1].runs || []).map(x => (x.b ? 'B' : '') + (x.i ? 'I' : '') + (x.u ? 'U' : '')).join('|');
      out.typesOk = JSON.stringify(types) === JSON.stringify(['titre', 'p', 'question', 'ul', 'ul', 'ol', 'check']);
      out.textesOk = textes[0] === 'Le titre' && textes[3] === 'puce une' && textes[6] === 'à cocher';
      out.alignOk = v2b.blocks[1].align === 'center';
      // le bloc central doit retrouver gras / ital / soul sur les bons mots
      out.runOk = /B/.test(styleRun) && /I/.test(styleRun) && /U/.test(styleRun) && textes[1] === 'un gras et ital et soul';
      // groupement des listes dans le HTML rendu (2 <ul>, 1 <ol>, 1 ul.ff-check)
      out.listesGroupees = ed.querySelectorAll('ul:not(.ff-check)').length === 1 && ed.querySelectorAll('ol').length === 1 && ed.querySelectorAll('ul.ff-check').length === 1
        && ed.querySelectorAll('ul:not(.ff-check) > li').length === 2;

      // #2 projection : propre, blocs par \n, aucun marqueur
      const proj = feProjection(v2b);
      out.projLignes = proj.split('\n').length === 7;
      out.projPropre = !/##|> |__/.test(proj) && /Le titre/.test(proj) && /un gras et ital et soul/.test(proj);

      // #3 sélection ⇄ offset : caret au DÉBUT du bloc « question » (b2)
      const ed2 = document.createElement('div'); ed2.contentEditable = 'true'; document.body.appendChild(ed2);
      ed2.innerHTML = feEditeurHtml({ version: 2, blocks: [{ type: 'p', runs: [{ t: 'le maire' }] }, { type: 'p', runs: [{ t: 'inaugure' }] }] });
      const blocs = feDomBlocs(ed2);
      const tn2 = document.createTreeWalker(blocs[1], NodeFilter.SHOW_TEXT).nextNode();
      const offDebutB2 = feRangeVersOffset(ed2, tn2, 0);     // « le maire »(8) + \n = 9
      const back = feOffsetVersPosition(ed2, 9);                 // doit revenir dans le bloc 2
      out.selOffset = offDebutB2 === 9 && blocs[1].contains(back.node) && back.offset === 0;
      // offset au milieu de « inaugure » (9 + 3 = 12 → après « ina »)
      const mid = feOffsetVersPosition(ed2, 12);
      out.selMid = mid.node.nodeValue === 'inaugure' && mid.offset === 3;

      // #4 ancrage : élément sur « la salle » (mots 3-4). On insère un mot en tête → feReancrer le suit.
      const ed3 = document.createElement('div'); ed3.contentEditable = 'true'; document.body.appendChild(ed3);
      ed3.innerHTML = feEditeurHtml({ version: 2, blocks: [{ type: 'p', runs: [{ t: 'le maire inaugure la salle' }] }] });
      const projA = feProjection(feDomVersV2(ed3));
      const mots = s => (s.match(/\S+/g) || []);
      const avant = mots(projA).slice(3, 5).join(' ');          // « la salle »
      ed3.querySelector('p').firstChild.nodeValue = 'le grand maire inaugure la salle';   // édition DOM
      const projB = feProjection(feDomVersV2(ed3));
      const news = { texte: projB, elements: [{ cle: 'x', debut: 3, fin: 4 }] };
      feReancrer(news, projA);
      const apres = mots(projB).slice(news.elements[0].debut, news.elements[0].fin + 1).join(' ');
      out.ancrage = avant === 'la salle' && apres === 'la salle' && news.elements[0].debut === 4;
      return out;
    });

    ok('⛔ #1 round-trip v2 → DOM → v2 : types + align + runs (gras/ital/soul) + listes groupées [types=' + r.typesOk + ' textes=' + r.textesOk + ' align=' + r.alignOk + ' run=' + r.runOk + ' listes=' + r.listesGroupees + ']',
      r.typesOk && r.textesOk && r.alignOk && r.runOk && r.listesGroupees);
    ok('⛔ #2 projection propre, 7 lignes, aucun marqueur [lignes=' + r.projLignes + ' propre=' + r.projPropre + ']', r.projLignes && r.projPropre);
    ok('⛔ #3 sélection ⇄ offset cohérents à travers les blocs [début b2=' + r.selOffset + ' milieu=' + r.selMid + ']', r.selOffset && r.selMid);
    ok('⛔ #4 ancrage : l\'élément suit l\'édition DOM (« la salle » reste « la salle », debut 3→4) [' + r.ancrage + ']', r.ancrage);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

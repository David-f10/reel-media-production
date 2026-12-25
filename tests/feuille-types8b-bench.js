'use strict';
// Banc NAVIGATEUR — Lot 8b : les TYPES d'après le document réel + numérotation par type.
//   #1 (mordant) : la palette retire Chiffre/Citation/Fiche, renomme en « Étiquette d'accroche », ajoute Facecam
//                  + les régimes Voix off / Son d'origine.
//   #2 (mordant) : numérotation PAR TYPE dans l'ordre du texte — « Photo 1 », « Photo 2 », « Vidéo 1 ».
//   #3 (mordant) : champ lien SEULEMENT pour Vidéo/Photo ; plus AUCUNE case « voix off » / « son de base ».
//   #4           : les régimes (Voix off / Son d'origine) sont posables (dans la palette).
//   #5 (mordant) : migration d'une ancienne feuille — Chiffre/Citation → « Texte curation » ; Fiche → « Étiquette d'accroche ».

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
const ID = 'babababababababababababababab8b0';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof FEUILLE_PALETTE !== 'undefined', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee ; la bascule rend riche par defaut
      
      const out = {};
      // #1 : la palette
      out.palette = FEUILLE_PALETTE.slice();
      out.sansAnciens = !FEUILLE_PALETTE.includes('Chiffre') && !FEUILLE_PALETTE.includes('Citation') && !FEUILLE_PALETTE.includes('Fiche');
      out.accroche = FEUILLE_PALETTE.includes("Étiquette d'accroche");
      out.facecam = FEUILLE_PALETTE.includes('Facecam');
      out.regimes = FEUILLE_PALETTE.includes('Voix off') && FEUILLE_PALETTE.includes("Son d'origine") && FE_REGIMES.has('Voix off');

      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      _feuilleModele[ID] = { texte: 'a b c d e f g h i j', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [
        { cle: 'p1', type: 'Photo', debut: 0, fin: 0, lien: '', legende: '' },
        { cle: 'p2', type: 'Photo', debut: 2, fin: 2, lien: '', legende: '' },
        { cle: 'v1', type: 'Vidéo', debut: 4, fin: 4, lien: '', legende: '' },
        { cle: 'a1', type: "Étiquette d'accroche", debut: 6, fin: 6, lien: '', legende: '' },
      ] };
      renderFeuilleSurface(ID);
      const els = document.getElementById('feuille-els-' + ID);
      const cardTxt = cle => { const c = els.querySelector('.ff-card[data-h="' + cle + '"]'); return c ? c.querySelector('.sur').textContent : ''; };
      // #2 : numérotation par type
      out.n = { p1: cardTxt('p1'), p2: cardTxt('p2'), v1: cardTxt('v1') };
      out.numOk = /Photo 1\b/.test(out.n.p1) && /Photo 2\b/.test(out.n.p2) && /Vidéo 1\b/.test(out.n.v1);
      // #3 : lien seulement Vidéo/Photo ; pas de case voix off/son
      const hasUrl = cle => !!els.querySelector('.ff-card[data-h="' + cle + '"] input[type="url"]');
      out.lienPhoto = hasUrl('p1'); out.lienVideo = hasUrl('v1'); out.lienAccroche = hasUrl('a1');
      out.pasDeCase = !/voix off|son de base/i.test(els.textContent);
      // #4 : lot 8d — plus de palette ; le MENU à la sélection propose les types, régimes compris.
      const taM = document.getElementById('feuille-ta-' + ID); taM.focus(); taM.setSelectionRange(0, 3);
      feuilleSelMenu(ID);
      const menu = document.getElementById('feuille-menu');
      out.boutonRegime = !!menu && /Voix off/.test(menu.innerHTML) && /Photo/.test(menu.innerHTML);
      // #5 : migration des types RETIRÉS d'une ancienne feuille (décision David).
      const mig = _feModeleDepuis({ news: [{ texte: 'a b c', elements: [
        { type: 'Chiffre', debut: 0, fin: 0 }, { type: 'Citation', debut: 1, fin: 1 }, { type: 'Fiche', debut: 2, fin: 2 } ] }] });
      out.migre = mig.elements.map(e => e.type);
      return out;
    }, ID);

    ok('⛔ #1 palette = types réels (sans Chiffre/Citation/Fiche ; + Étiquette d\'accroche, Facecam, régimes) [' + JSON.stringify(r.palette) + ']', r.sansAnciens && r.accroche && r.facecam && r.regimes);
    ok('⛔ #2 numérotation par type dans l\'ordre du texte [' + JSON.stringify(r.n) + ']', r.numOk === true);
    ok('⛔ #3 lien SEULEMENT Vidéo/Photo + plus aucune case voix off/son [photo=' + r.lienPhoto + ' vidéo=' + r.lienVideo + ' accroche=' + r.lienAccroche + ' pasCase=' + r.pasDeCase + ']', r.lienPhoto === true && r.lienVideo === true && r.lienAccroche === false && r.pasDeCase === true);
    ok('#4 le menu à la sélection propose les types, régimes compris (Voix off + Photo)', r.boutonRegime === true);
    ok('⛔ #5 migration : Chiffre/Citation → « Texte curation », Fiche → « Étiquette d\'accroche » [' + JSON.stringify(r.migre) + ']', r.migre[0] === 'Texte curation' && r.migre[1] === 'Texte curation' && r.migre[2] === "Étiquette d'accroche");
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

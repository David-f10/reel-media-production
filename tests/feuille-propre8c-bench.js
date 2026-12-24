'use strict';
// Banc NAVIGATEUR — Lot 8c : le TEXTE PROPRE.
//   #1 (mordant) : CHEZ LE CHEF (verrou) le texte est NU — aucun souligné d'élément (aucune box-shadow en ligne) et
//                  aucune marque de régime ; seules les corrections du chef s'écrivent dessus (barré présent).
//   #2 (mordant) : les RÉGIMES ne se soulignent pas en ligne — ils sont un TRAIT en marge (.ff-trait) ; un élément
//                  normal, lui, se souligne (box-shadow) et n'a pas de trait.
//   #3           : bascule « Texte propre / Avec étiquettes » (journaliste) → chips .ff-tag apparaissent/disparaissent.
//   #4           : colonne droite « Éléments proposés » en relecture ; bascule absente chez le chef.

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
const ID = 'cececececececececececececece8c00';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof feuilleToggleEtiquettes === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee (chef v1 + repli) ; la bascule rend riche par defaut

      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      const TXT = 'Le maire inaugure la nouvelle salle ce matin devant la presse rassemblée pour cela.';
      const souligne = () => [...sf.querySelectorAll('.ff-bg .w')].some(w => /box-shadow/.test(w.getAttribute('style') || ''));
      const nTraits = () => sf.querySelectorAll('.ff-marks .ff-trait').length;
      const nTags = () => sf.querySelectorAll('.ff-marks .ff-tag').length;

      // ── bug 3 : écriture « TEXTE PROPRE » (défaut) = RIEN. Puis « Avec étiquettes » = souligné + trait. ──
      _feEtiquettes[ID] = false;
      _feuilleModele[ID] = { texte: TXT, musique: '', decisions: {}, journal: [], enRelecture: false, elements: [
        { cle: 'ph', type: 'Photo', debut: 3, fin: 5, lien: '', legende: '' },
        { cle: 'vo', type: 'Voix off', debut: 8, fin: 12, lien: '', legende: '' },
      ] };
      renderFeuilleSurface(ID);
      out.propreNu = !souligne() && nTraits() === 0;   // ⛔ bug 3 : texte propre = aucun souligné, aucun trait
      out.bascule = !!sf.querySelector('.ff-bascule');
      feuilleToggleEtiquettes(ID);                     // → « Avec étiquettes »
      out.ecrSouligne = souligne();                    // le Photo se souligne
      out.ecrTrait = nTraits() === 1;                  // le régime = 1 trait en marge

      // ── #2 : un régime SEUL (en « Avec étiquettes ») → trait, et AUCUN souligné en ligne ──
      _feuilleModele[ID].elements = [{ cle: 'vo', type: 'Voix off', debut: 2, fin: 8, lien: '', legende: '' }];
      renderFeuilleSurface(ID);
      out.regimeTrait = nTraits() === 1;
      out.regimeSansSouligne = !souligne();

      // ── #3 : bascule étiquettes (chips) ──
      _feEtiquettes[ID] = false;
      _feuilleModele[ID].elements = [{ cle: 'ph', type: 'Photo', debut: 3, fin: 5, lien: '', legende: '' }];
      renderFeuilleSurface(ID);
      out.tags0 = nTags();
      feuilleToggleEtiquettes(ID); out.tags1 = nTags();
      feuilleToggleEtiquettes(ID); out.tags2 = nTags();

      // ── #1 + #4 : CHEF NU (verrou) ──
      const p = TXT.indexOf('ce matin');
      _feuilleModele[ID] = { texte: TXT, musique: '', decisions: {}, enRelecture: true, elements: [{ cle: 'ph', type: 'Photo', debut: 3, fin: 5, lien: '', legende: '' }],
        journal: [{ id: 'j1', type: 'barrer', zone: 'news', a: p, b: p + 8, vise: 'ce matin', avant: '', apres: '' }] };
      renderFeuilleSurface(ID);
      out.chefNu = !souligne() && nTraits() === 0;                       // aucun souligné d'élément, aucun trait
      out.chefCorrection = !!sf.querySelector('.ff-bg .ff-m-barrer');    // la correction du chef, elle, s'écrit
      out.chefSansBascule = !sf.querySelector('.ff-bascule');
      out.titreProposes = /Éléments proposés/.test(sf.querySelector('.ff-right .count').textContent);
      return out;
    }, ID);

    ok('⛔ bug 3 « TEXTE PROPRE » = texte NU (aucun souligné, aucun trait) [nu=' + r.propreNu + ']', r.propreNu === true);
    ok('⛔ #1 CHEF NU : aucun souligné d\'élément ni trait, mais la correction du chef s\'écrit [nu=' + r.chefNu + ' barré=' + r.chefCorrection + ']', r.chefNu === true && r.chefCorrection === true);
    ok('⛔ #2 régime = TRAIT en marge, sans souligné en ligne [trait=' + r.regimeTrait + ' sansSouligné=' + r.regimeSansSouligne + ']', r.regimeTrait === true && r.regimeSansSouligne === true);
    ok('#2b « Avec étiquettes » : un élément normal se souligne + le régime a son trait', r.ecrSouligne === true && r.ecrTrait === true);
    ok('#3 bascule « Avec étiquettes » → chips .ff-tag [' + r.tags0 + '→' + r.tags1 + '→' + r.tags2 + ']', r.tags0 === 0 && r.tags1 === 1 && r.tags2 === 0);
    ok('#4 relecture → « Éléments proposés » + aucune bascule chez le chef [titre=' + r.titreProposes + ' sansBascule=' + r.chefSansBascule + ' basculeEcr=' + r.bascule + ']', r.titreProposes === true && r.chefSansBascule === true && r.bascule === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

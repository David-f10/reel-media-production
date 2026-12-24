'use strict';
// Banc NAVIGATEUR — Route B / B4 : marques (pastille + soulignement) du passage de chaque élément sur la surface
// riche, mesurées par Range sur le contenteditable. « Texte propre » les cache. data-h = cle → survol croisé.
//   #1 ⛔ « Avec étiquettes » : une pastille (.ff-tag) + un soulignement (.ff-rtrait) par élément, avec data-h=cle
//   #2 ⛔ « Texte propre » (défaut) : aucune marque
//   #3 ⛔ les marques portent le MÊME data-h que la carte de droite (survol croisé possible)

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
const ID = 'marksb4marksb4marksb4marksb40000';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof _feRicheMarks === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = true;
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true }; _feEtiquettes[ID] = false;
      _feuilleModele[ID] = { texte: 'le maire inaugure la salle ce matin devant la presse', musique: '', decisions: {}, journal: [], enRelecture: false,
        elements: [{ cle: 'ph', type: 'Photo', debut: 3, fin: 4 }, { cle: 'vo', type: 'Voix off', debut: 6, fin: 8 }] };
      renderFeuilleSurface(ID);
      const layer = () => document.getElementById('feuille-marks-' + ID);

      // #2 défaut « Texte propre » → aucune marque
      out.propreVide = layer().children.length === 0;

      // #1 « Avec étiquettes » → pastille + soulignement par élément
      feuilleToggleEtiquettes(ID);
      const tags = [...layer().querySelectorAll('.ff-tag')], traits = [...layer().querySelectorAll('.ff-rtrait')];
      out.deuxTags = tags.length === 2;
      out.auMoinsDeuxTraits = traits.length >= 2;
      out.dataH = tags.map(t => t.getAttribute('data-h')).sort().join(',') === 'ph,vo';
      out.positionnees = tags.every(t => /px$/.test(t.style.left) && /px$/.test(t.style.top));

      // #3 même data-h côté colonne droite (survol croisé)
      const cartes = [...document.querySelectorAll('#feuille-els-' + ID + ' [data-h]')].map(c => c.getAttribute('data-h'));
      out.croise = cartes.includes('ph') && cartes.includes('vo');

      // re-« Texte propre » → se vide
      feuilleToggleEtiquettes(ID);
      out.revide = layer().children.length === 0;
      return out;
    }, ID);

    ok('⛔ #1 « Avec étiquettes » : 2 pastilles + soulignements, data-h ph/vo, positionnées [tags=' + r.deuxTags + ' traits=' + r.auMoinsDeuxTraits + ' dataH=' + r.dataH + ' pos=' + r.positionnees + ']',
      r.deuxTags && r.auMoinsDeuxTraits && r.dataH && r.positionnees);
    ok('⛔ #2 « Texte propre » (défaut) : aucune marque [' + r.propreVide + '] ; re-bascule vide [' + r.revide + ']', r.propreVide && r.revide);
    ok('⛔ #3 survol croisé : les cartes de droite portent le même data-h (ph, vo) [' + r.croise + ']', r.croise === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

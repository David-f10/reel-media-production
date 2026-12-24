'use strict';
// Banc NAVIGATEUR — Route B : VUE CHEF sur un doc v2. Le chef voit la surface riche en LECTURE SEULE, avec la
// structure, les éléments (toujours), et ses suggestions (barré / commenté) comme marques.
//   #1 ⛔ contenteditable=false (lecture seule) + la structure est rendue (titre en <h3>)
//   #2 ⛔ les éléments sont visibles même en « Texte propre » (le chef les voit toujours), avec data-h
//   #3 ⛔ une suggestion « barrer » du journal apparaît comme marque (.ff-rsugg)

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
const ID = 'chefv2chefv2chefv2chefv2chefv200';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof _feRicheMarks === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; win.id = 'feuille-fenetre'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true }; _feEtiquettes[ID] = false;   // « Texte propre »
      // doc v2 (le chef l'a reçu avec ses blocs) : un titre + un paragraphe, un élément Photo, une suggestion barrer
      const texte = 'Le titre\nle maire inaugure la salle ce matin';
      _feuilleBlocs[ID] = [
        { id: 'b0', type: 'titre', runs: [{ t: 'Le titre' }] },
        { id: 'b1', type: 'p', runs: [{ t: 'le maire inaugure la salle ce matin' }] },
      ];
      const sal = texte.indexOf('la salle');
      _feuilleModele[ID] = { texte, musique: '', decisions: {}, enRelecture: true,   // ⛔ verrou = chef
        elements: [{ cle: 'ph', type: 'Photo', debut: 5, fin: 6 }],   // « la salle » (mots 5-6 de la projection)
        journal: [{ id: 's1', type: 'barrer', zone: 'news', a: sal, b: sal + 8, vise: 'la salle', avant: 'inaugure ', apres: ' ce matin' }] };
      renderFeuilleSurface(ID);

      const ed = document.getElementById('feuille-rich-' + ID);
      out.lectureSeule = !!ed && ed.getAttribute('contenteditable') === 'false';
      out.structure = !!ed && !!ed.querySelector('h3') && !/##|> |__/.test(ed.textContent);
      out.pasDeBarre = !document.querySelector('.ff-barre');   // pas de barre d'outils pour le chef
      const layer = document.getElementById('feuille-marks-' + ID);
      out.elementVisible = layer.querySelectorAll('.ff-tag[data-h="ph"]').length > 0;   // chef : élément visible même en « Texte propre »
      out.suggVisible = layer.querySelectorAll('.ff-rsugg[data-h="s1"]').length > 0;
      // la barre d'annotation du chef est là (Barrer / Je valide)
      out.annot = /Barrer/.test(sf.innerHTML) && /Je valide/.test(sf.innerHTML);
      return out;
    }, ID);

    ok('⛔ #1 vue chef v2 : lecture seule + structure rendue (titre) + pas de barre d\'outils [ro=' + r.lectureSeule + ' struct=' + r.structure + ' sansBarre=' + r.pasDeBarre + ']', r.lectureSeule && r.structure && r.pasDeBarre);
    ok('⛔ #2 le chef voit l\'élément même en « Texte propre » (data-h) [' + r.elementVisible + '] + barre d\'annotation [' + r.annot + ']', r.elementVisible && r.annot);
    ok('⛔ #3 la suggestion « barrer » apparaît comme marque (.ff-rsugg) [' + r.suggVisible + ']', r.suggVisible === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

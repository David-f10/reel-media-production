'use strict';
// Banc NAVIGATEUR — Lot 9 pt 6 : mise en forme width-neutral, posée PAR LE MENU (jamais tapée à la main).
//   #1          : le menu propose Titre de section / Question / Souligné (data-fmt), en plus des types.
//   #2 (mordant): ⛔ CONDITION DE DAVID — un élément posé sur une ligne SUIT quand la ligne devient « Question »
//                 (le « > » inséré décale le texte ; l'ancre doit suivre via feReancrer). Le passage visé est identique.
//   #3          : Titre de section = toggle (## posé puis retiré) + la ligne prend sa couleur dans le calque.
//   #4          : Souligné = toggle (__ posés puis retirés) + le passage est souligné dans le calque.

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
const ID = 'f9f9f9f9f9f9f9f9f9f9f9f9f9f9f900';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof feuilleFormater === 'function' && typeof feuilleSelMenu === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee ; la bascule rend riche par defaut
      
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      const mots = s => (s.match(/\S+/g) || []);
      const passage = (M, e) => mots(M.texte).slice(e.debut, e.fin + 1).join(' ');

      // #1 : le menu propose les options de mise en forme
      _feuilleModele[ID] = { texte: 'Le maire inaugure la salle ce matin.\nIl visite ensuite les ateliers.', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      renderFeuilleSurface(ID);
      const ta = document.getElementById('feuille-ta-' + ID); ta.focus(); ta.setSelectionRange(0, 8); feuilleSelMenu(ID);
      const menu = document.getElementById('feuille-menu');
      const fmts = [...menu.querySelectorAll('button[data-fmt]')].map(b => b.dataset.fmt);
      out.menuFmts = ['titre', 'question', 'souligne'].every(k => fmts.includes(k));

      // #2 : un élément posé sur la 1re ligne, puis la ligne passée en « Question » → même passage visé.
      _feuilleModele[ID] = { texte: 'Le maire inaugure la salle ce matin.\nIl visite ensuite les ateliers.', musique: '', decisions: {}, journal: [], enRelecture: false,
        elements: [{ cle: 'ph', type: 'Photo', debut: 3, fin: 4, lien: '', legende: '' }] };   // « la salle »
      renderFeuilleSurface(ID);
      const avant = passage(_feuilleModele[ID], _feuilleModele[ID].elements[0]);
      const ta2 = document.getElementById('feuille-ta-' + ID); ta2.focus(); ta2.setSelectionRange(0, 3);   // sur la 1re ligne
      feuilleFormater(ID, 'question');
      const e2 = _feuilleModele[ID].elements[0];
      const apres = passage(_feuilleModele[ID], e2);
      out.suitAvant = avant; out.suitApres = apres; out.suit = avant === 'la salle' && apres === 'la salle' && e2.debut === 4;
      out.marqueurPose = _feuilleModele[ID].texte.startsWith('> Le maire');

      // #3 : Titre = toggle + couleur de ligne dans le calque
      _feuilleModele[ID] = { texte: 'Le sujet du jour.\nSuite du texte.', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      renderFeuilleSurface(ID);
      const t3 = document.getElementById('feuille-ta-' + ID); t3.focus(); t3.setSelectionRange(0, 3);
      feuilleFormater(ID, 'titre');
      out.titrePose = _feuilleModele[ID].texte.startsWith('## Le sujet');
      const colore = [...sf.querySelectorAll('.ff-bg .w')].some(w => /color:#15314A/.test(w.getAttribute('style') || ''));
      const marqueurEstompe = [...sf.querySelectorAll('.ff-bg .w')].some(w => w.textContent === '##' && /#99A0AF/.test(w.getAttribute('style') || ''));
      out.titreColore = colore && marqueurEstompe;
      document.getElementById('feuille-ta-' + ID).setSelectionRange(0, 3); feuilleFormater(ID, 'titre');   // re-toggle
      out.titreRetire = !_feuilleModele[ID].texte.startsWith('## ');

      // #4 : Souligné = toggle + souligné dans le calque
      _feuilleModele[ID] = { texte: 'Un passage important ici.', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      renderFeuilleSurface(ID);
      const t4 = document.getElementById('feuille-ta-' + ID); const i0 = 'Un '.length, i1 = 'Un passage important'.length;
      t4.focus(); t4.setSelectionRange(i0, i1); feuilleFormater(ID, 'souligne');
      out.soulPose = /__passage important__/.test(_feuilleModele[ID].texte);
      out.soulRendu = [...sf.querySelectorAll('.ff-bg .w')].some(w => /text-decoration:underline/.test(w.getAttribute('style') || ''));
      const sel = _feuilleModele[ID].texte; const a2 = sel.indexOf('__passage'); document.getElementById('feuille-ta-' + ID).setSelectionRange(a2, a2 + '__passage important__'.length); feuilleFormater(ID, 'souligne');
      out.soulRetire = !/__/.test(_feuilleModele[ID].texte);
      return out;
    }, ID);

    ok('#1 le menu propose Titre de section / Question / Souligné (data-fmt)', r.menuFmts === true);
    ok('⛔ #2 un élément SUIT quand la ligne devient « Question » (passage identique) [avant=«' + r.suitAvant + '» après=«' + r.suitApres + '» marqueur=' + r.marqueurPose + ']', r.suit === true && r.marqueurPose === true);
    ok('#3 Titre = toggle + ligne colorée (#15314A) + marqueur estompé [posé=' + r.titrePose + ' coloré=' + r.titreColore + ' retiré=' + r.titreRetire + ']', r.titrePose === true && r.titreColore === true && r.titreRetire === true);
    ok('#4 Souligné = toggle + passage souligné dans le calque [posé=' + r.soulPose + ' rendu=' + r.soulRendu + ' retiré=' + r.soulRetire + ']', r.soulPose === true && r.soulRendu === true && r.soulRetire === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

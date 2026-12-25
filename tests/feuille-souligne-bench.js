'use strict';
// Banc NAVIGATEUR — pt 2 : la bascule « souligné » de feuilleFormater doit BASCULER, jamais accumuler des ____.
//   #1 ⛔ re-sélectionner le MOT (sans les __, ce qu'on voit à l'écran) et re-souligner → RETIRE le souligné
//   #2 ⛔ deux passages successifs ne produisent JAMAIS « ____ » (ni aucune accumulation)
//   #3    sélection AVEC les marqueurs (__deux__) → retire aussi (cas historique conservé)
// Mordant : sans le cas « marqueurs autour de la sélection », #1/#2 produisent « ____ » → rouge.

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
const ID = '5011gne5011gne5011gne5011gne5011';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof feuilleFormater === 'function' && typeof renderFeuilleSurface === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee ; la bascule rend riche par defaut
      
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      const poser = (base) => { _feuilleModele[ID] = { texte: base, musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] }; renderFeuilleSurface(ID); return document.getElementById('feuille-ta-' + ID); };
      const T = () => _feuilleModele[ID].texte;

      // #1/#2 : poser le souligné sur « deux », puis re-sélectionner le MOT (sans les __) et re-souligner.
      let ta = poser('un deux trois');
      ta.focus(); ta.setSelectionRange(3, 7); feuilleFormater(ID, 'souligne');   // « deux » = 3..7
      out.apres1 = T();                                                          // attendu : « un __deux__ trois »
      // « deux » est maintenant à 5..9 dans « un __deux__ trois » — on sélectionne le MOT, pas les marqueurs
      const ta2 = document.getElementById('feuille-ta-' + ID); ta2.focus(); ta2.setSelectionRange(5, 9); feuilleFormater(ID, 'souligne');
      out.apres2 = T();                                                          // attendu : « un deux trois »
      out.bascule = out.apres2 === 'un deux trois';
      out.pasQuadri = !/____/.test(out.apres1) && !/____/.test(out.apres2);

      // #3 : sélection AVEC les marqueurs (__deux__) → retire aussi
      let tc = poser('un deux trois'); tc.focus(); tc.setSelectionRange(3, 7); feuilleFormater(ID, 'souligne');   // → un __deux__ trois
      const tc2 = document.getElementById('feuille-ta-' + ID); tc2.focus(); tc2.setSelectionRange(3, 11); feuilleFormater(ID, 'souligne');  // sélectionne « __deux__ »
      out.avecMarqueurs = T();

      return out;
    }, ID);

    ok('⛔ #1 re-souligner le mot (sans les __) RETIRE le souligné [1=«' + r.apres1 + '» 2=«' + r.apres2 + '»]', r.apres1 === 'un __deux__ trois' && r.bascule === true);
    ok('⛔ #2 deux passages successifs ne produisent JAMAIS « ____ »', r.pasQuadri === true);
    ok('#3 sélection avec les marqueurs (__deux__) → retire aussi [«' + r.avecMarqueurs + '»]', r.avecMarqueurs === 'un deux trois');
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

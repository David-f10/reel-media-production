'use strict';
// Banc NAVIGATEUR — Lot 6a : la SURFACE D'ÉCRITURE du séquencier.
//   #1 (mordant) : l'aperçu préserve les sauts de ligne de l'auteur (vrai séparateur, pas un espace forcé) ;
//                  la tokenisation ne bouge pas (data-c0 inchangés).
//   #3           : « conseil ≤ 5 » retiré de la barre, remplacé par la durée.
//   #4 (mordant) : _feDuree = mots ÷ FEUILLE_MOTS_PAR_MINUTE, format lisible (~m min ss / ~s s).
//   #8 (mordant) : en écriture, le GLISSEMENT pose un élément (pas seulement le clic).
//   #2           : la zone de saisie s'ajuste à son contenu (hauteur posée par _feAutosize, plafond 60vh).
//   #7           : au focus, le bord n'est PAS rouge dans .ff-win (règle globale neutralisée).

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
const ID = 'dddddddddddddddddddddddddddddddd';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof _feDuree === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee ; la bascule rend riche par defaut
      
      const out = {};
      // ── #4 : estimateur de durée (fonction pure) ──
      out.d412 = _feDuree(Array(412).fill('x').join(' '));   // 412/150*60 = 164.8 → 165 s → ~2 min 45
      out.d150 = _feDuree(Array(150).fill('x').join(' '));   // → ~1 min
      out.d75  = _feDuree(Array(75).fill('x').join(' '));    // → ~30 s
      out.wpm  = (typeof FEUILLE_MOTS_PAR_MINUTE !== 'undefined') ? FEUILLE_MOTS_PAR_MINUTE : null;

      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; document.body.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };

      // ── #1 : sauts de ligne préservés dans le CALQUE (lot 8a : #feuille-bg) + tokenisation en mots ──
      const TXT = 'Marie Durand\nPaul Martin\nSophie Leroy';
      _feuilleModele[ID] = { texte: TXT, elements: [], musique: '', decisions: {}, journal: [], enRelecture: false };
      renderFeuilleSurface(ID);
      const bg = document.getElementById('feuille-bg-' + ID);
      out.proseTxt = bg.textContent;                       // le calque doit ÉGALER le texte source (sauts compris)
      out.sourceTxt = TXT;
      out.motsSpans = bg.querySelectorAll('.w').length === 6;   // 6 mots tokenisés

      // ── #3 : plus de « conseil ≤ 5 », la durée est là ──
      out.sansConseil = !/conseil ≤ 5/.test(sf.innerHTML);
      out.dureePresente = /~/.test(sf.querySelector('.ff-infobar').textContent);

      // ── #8 : poser sur la SÉLECTION du texte (lot 8a : selectionStart/End de la textarea) ──
      // « Durand\nPaul » = caractères 6..17 → mots d'indice 1 et 2.
      const ta = document.getElementById('feuille-ta-' + ID); ta.focus(); ta.setSelectionRange(6, 17);
      const nAvant = _feuilleModele[ID].elements.length;
      feuillePoser(ID, 'Fiche');
      const els = _feuilleModele[ID].elements;
      out.poseParSelection = els.length === nAvant + 1 && els[0].debut === 1 && els[0].fin === 2;

      // ── #2 : la textarea pilote la hauteur (auto-ajustée) ──
      out.autosize = !!(ta && ta.style.height && parseInt(ta.style.height, 10) > 0);
      // ── #7 : focus non rouge dans .ff-win ──
      const win = document.createElement('div'); win.className = 'ff-win'; const inp = document.createElement('input'); inp.type = 'url';
      win.appendChild(inp); document.body.appendChild(win); inp.focus();
      out.focusNonRouge = getComputedStyle(inp).borderColor !== 'rgb(230, 57, 70)';
      return out;
    }, ID);

    ok('⛔ #1 le calque préserve les sauts de ligne (textContent = source) [' + JSON.stringify(r.proseTxt) + ']', r.proseTxt === r.sourceTxt && r.sourceTxt.indexOf('\n') >= 0);
    ok('#1 tokenisation en mots (6 spans .w)', r.motsSpans === true);
    ok('#3 « conseil ≤ 5 » retiré, durée présente dans la barre', r.sansConseil === true && r.dureePresente === true);
    ok('⛔ #4 _feDuree lisible [412→' + r.d412 + ' · 150→' + r.d150 + ' · 75→' + r.d75 + '] (débit ' + r.wpm + ')', r.d412 === '~2 min 45' && r.d150 === '~1 min' && r.d75 === '~30 s' && r.wpm === 150);
    ok('⛔ #8 poser sur la sélection du texte → élément (debut=1, fin=2)', r.poseParSelection === true);
    ok('#2 la zone de saisie s\'ajuste à son contenu (hauteur posée)', r.autosize === true);
    ok('#7 au focus, le bord n\'est PAS rouge dans .ff-win', r.focusNonRouge === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

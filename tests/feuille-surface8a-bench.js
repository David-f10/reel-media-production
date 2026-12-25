'use strict';
// Banc NAVIGATEUR — Lot 8a : UNE SEULE surface = page blanche permanente + textarea transparente sur calque aligné.
//   #1          : page .ff-page présente dans les DEUX états, contenant le calque .ff-bg ET la textarea .ff-ed.
//   #2 (mordant): la textarea est TRANSPARENTE (le calque transparaît dessous) — sans ça elle masquerait le calque.
//   #3 (mordant): le calque dessine un SOULIGNÉ de la couleur du type pour un passage d'élément, AUCUNE étiquette en ligne.
//   #4 (mordant): poser sur la sélection du texte (selectionStart/End) → élément aux bons indices de mots.
//   #5          : taper (feuilleEditInput) met à jour M.texte ET réancre l'élément (insertion d'un mot avant → +1).
//   #6 (mordant): ALIGNEMENT — le point de rupture unique. .ff-ed et .ff-bg partagent les propriétés de retour à la
//                 ligne ET ont le MÊME scrollHeight (coupent les lignes au même endroit). Mutation « .ff-win .ff-ed{
//                 font-size:15px} » → les deux se décalent → cette garde rougit.
//   Le modèle reste du TEXTE BRUT : textarea.value === M.texte.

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
const transparent = (c) => c === 'transparent' || c === 'rgba(0, 0, 0, 0)' || /,\s*0\)$/.test(c);
const ID = 'ffffffffffffffffffffffffffffff8a';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof feuilleEditInput === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee ; la bascule rend riche par defaut
      
      const out = {};
      const win = document.createElement('div'); win.className = 'ff-win'; document.body.appendChild(win);   // comme en prod : surface DANS .ff-win
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      const TXT = 'Le rapport annuel a été publié ce matin.';
      _feuilleModele[ID] = { texte: TXT, elements: [{ cle: 'e1', type: 'Fiche', debut: 0, fin: 1 }], musique: '', decisions: {}, journal: [], enRelecture: false };
      renderFeuilleSurface(ID);
      const page_ = () => sf.querySelector('.ff-page'), bg = () => sf.querySelector('.ff-bg'), ed = () => sf.querySelector('.ff-ed');

      // #1 : page présente, contenant calque + textarea (écriture)
      out.ecriturePage = !!page_() && !!page_().querySelector('.ff-bg') && !!page_().querySelector('.ff-ed');
      // relecture : la MÊME structure
      _feuilleModele[ID].enRelecture = true; renderFeuilleSurface(ID);
      out.relecturePage = !!page_() && !!page_().querySelector('.ff-bg') && !!page_().querySelector('.ff-ed');
      _feuilleModele[ID].enRelecture = false; renderFeuilleSurface(ID);

      // #2 : textarea transparente (fond + texte)
      const cs = getComputedStyle(ed());
      out.edColor = cs.color; out.edBg = cs.backgroundColor;

      // #3 : souligné d'élément (box-shadow) + AUCUNE étiquette en ligne. Le souligné s'affiche en « Avec étiquettes »
      // (bug 3) — on l'active pour cette vérif ; l'étiquette reste toujours un chip absolu, jamais un flux en ligne.
      feuilleToggleEtiquettes(ID);
      const wUnder = [...bg().querySelectorAll('.w')].find(w => /inset/.test(w.getAttribute('style') || ''));
      out.souligne = !!wUnder;
      out.pasEtiquette = !bg().querySelector('.ff-lab') && !/FICHE|PHOTO|CURATION/.test(bg().textContent);
      out.calqueTexte = bg().textContent === TXT;

      // #4 : poser sur la sélection → « été publié » = mots 4..5 (caractères 17..28)
      out.idx = (window._feMotsDeChar ? _feMotsDeChar(TXT, 17, 28) : null);
      const ta = ed(); ta.focus(); ta.setSelectionRange(17, 28);
      const n0 = _feuilleModele[ID].elements.length; feuillePoser(ID, 'Photo');
      const pose = _feuilleModele[ID].elements.find(e => e.type === 'Photo');
      out.poseOk = _feuilleModele[ID].elements.length === n0 + 1 && !!pose;

      // #5 : taper (insérer un mot au début) réancre l'élément Fiche (mots 0..1 → 1..2) ; modèle = texte brut
      _feuilleModele[ID] = { texte: TXT, elements: [{ cle: 'e1', type: 'Fiche', debut: 0, fin: 1 }], musique: '', decisions: {}, journal: [], enRelecture: false };
      renderFeuilleSurface(ID);
      const ta2 = ed(); ta2.value = 'ZZZ ' + TXT; feuilleEditInput(ta2, ID);
      const M = _feuilleModele[ID];
      out.texteBrut = M.texte === 'ZZZ ' + TXT;
      out.reancre = M.elements[0].debut === 1 && M.elements[0].fin === 2;

      // #6 : ALIGNEMENT — le POINT DE RUPTURE de la route calque. .ff-ed et .ff-bg DOIVENT partager toutes les
      // propriétés qui gouvernent le retour à la ligne, ET couper les lignes au même endroit (scrollHeight identique).
      // Texte de plusieurs paragraphes qui revient à la ligne (pas trois mots), sinon un écart de métrique passe inaperçu.
      const PARA = s => (s + ' ').repeat(4);
      const PARAS = PARA('Le rapport annuel a été publié ce matin devant les représentants réunis en séance pour une présentation des résultats')
        + '\n\n' + PARA('Trois mille dossiers ont été examinés cette année selon les organisateurs qui saluent un record pour la profession')
        + '\n\n' + PARA('Au total sept cent mille personnes sont concernées par la mesure qui entrera en vigueur dès le mois prochain partout');
      _feuilleModele[ID] = { texte: PARAS, elements: [], musique: '', decisions: {}, journal: [], enRelecture: false };
      renderFeuilleSurface(ID);
      const edC = getComputedStyle(ed()), bgC = getComputedStyle(bg());
      const PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordSpacing', 'whiteSpace',
        'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth',
        'borderBottomWidth', 'borderLeftWidth', 'textIndent', 'boxSizing', 'width'];
      out.alignDiffs = PROPS.filter(p => edC[p] !== bgC[p]).map(p => p + ':' + edC[p] + '≠' + bgC[p]);
      out.edSH = ed().scrollHeight; out.bgSH = bg().scrollHeight;
      // lot 9 pt 4 : l'alignement doit tenir au PLUS PETIT cran de taille (le plus défavorable).
      win.style.setProperty('--ff-fs', _feTaillePx(FEUILLE_TAILLES[0]) + 'px');   // 60 %
      renderFeuilleSurface(ID);
      const edS = getComputedStyle(ed()), bgS = getComputedStyle(bg());
      out.petitFs = edS.fontSize === bgS.fontSize && /px/.test(edS.fontSize) && parseFloat(edS.fontSize) < 12;
      out.petitDiffs = PROPS.filter(p => edS[p] !== bgS[p]).map(p => p + ':' + edS[p] + '≠' + bgS[p]);
      out.petitEdSH = ed().scrollHeight; out.petitBgSH = bg().scrollHeight;
      return out;
    }, ID);

    ok('#1 page .ff-page (calque + textarea) présente dans les DEUX états', r.ecriturePage === true && r.relecturePage === true);
    ok('⛔ #2 la textarea est TRANSPARENTE (fond + texte) → le calque transparaît [color=' + r.edColor + ' bg=' + r.edBg + ']', transparent(r.edColor) && transparent(r.edBg));
    ok('⛔ #3 calque : souligné d\'élément + AUCUNE étiquette en ligne + texte = source', r.souligne === true && r.pasEtiquette === true && r.calqueTexte === true);
    ok('⛔ #4 poser sur la sélection (selectionStart/End) → élément posé [idx=' + JSON.stringify(r.idx) + ']', r.poseOk === true);
    ok('⛔ #5 taper réancre l\'élément (0..1 → 1..2) et M.texte = texte brut [brut=' + r.texteBrut + ' reancre=' + r.reancre + ']', r.texteBrut === true && r.reancre === true);
    ok('⛔ #6 ALIGNEMENT : .ff-ed et .ff-bg partagent les propriétés de retour à la ligne ET coupent les lignes au même endroit (scrollHeight) [ed=' + r.edSH + ' bg=' + r.bgSH + ' diffs=' + JSON.stringify(r.alignDiffs) + ']', r.alignDiffs.length === 0 && r.edSH > 0 && r.edSH === r.bgSH);
    ok('⛔ #6 (pt 4) alignement au PLUS PETIT cran (60 %) : même police, mêmes propriétés, même scrollHeight [fs=' + r.petitFs + ' ed=' + r.petitEdSH + ' bg=' + r.petitBgSH + ' diffs=' + JSON.stringify(r.petitDiffs) + ']', r.petitFs === true && r.petitDiffs.length === 0 && r.petitEdSH > 0 && r.petitEdSH === r.petitBgSH);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

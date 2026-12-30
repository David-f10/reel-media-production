'use strict';
// Banc NAVIGATEUR — BROUILLON local v2 (lot brouillon-v2). Un brouillon ne doit jamais faire régresser un document
// ni produire blocs ≠ projection, et ne doit jamais écraser une version serveur plus récente.
//   #1 ⛔ brouillon v2 PÉRIMÉ (base ≠ serveur) → NON restauré, serveur gardé, conflit armé + bannière
//   #2 ⛔ en conflit, ce qu'on sauvegarderait == serveur (la frappe suivante n'écrase pas la version serveur)
//   #3 ⛔ brouillon v1 (sans blocks) → JETÉ, jamais restauré, localStorage vidé
//   #4 ⛔ brouillon v2 À JOUR (base == serveur) modifié → restauré (le confort marche hors conflit)
//   #5 ⛔ INVARIANTE : un brouillon au news.texte INCOHÉRENT avec ses blocs → M.texte = projection(blocs)
//   #6 ⛔ « Restaurer quand même » (bannière) → restaure, cohérent, conflit effacé
//   #7 ⛔ « ajouter » accepté deux fois (décision perdue) → UNE seule insertion ; « barrer » idempotent

const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const srv = http.createServer((req, res) => {
  const f = decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '');
  const abs = path.join(ROOT, f); if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : (f.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8') }); res.end(fs.readFileSync(abs));
});
let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof feuilleCharger === 'function' && typeof feProjection === 'function' && typeof feAppliquer === 'function' && typeof _feConflitHTML === 'function', { timeout: 8000 });
    const r = await page.evaluate(async () => {
      const out = {};
      const ID = 'brouillonv2brouillonv2brouillon0';
      const lignes = ['Islande terre de glace', 'Le tunnel feerique', 'Cette formation', 'La lumiere'];
      const projServeur = lignes.join('\n');
      const SERVER = { version: 2, blocks: lignes.map((t, i) => ({ id: 'b' + i, type: 'p', runs: [{ t }] })),
        musique: '', decisions: { s1: 'accepte' },
        news: [{ texte: projServeur, elements: [{ cle: 'e1', type: "Étiquette d'accroche", debut: 0, fin: 2, lien: '', legende: '' }, { cle: 'e4', type: "Étiquette d'accroche", debut: 7, fin: 8, lien: '', legende: '' }] }] };
      document.body.innerHTML = '<div id="feuille-surface-' + ID + '"></div>';
      window.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, feuille: SERVER }) });
      window.__rel = false;
      feuilleChargerJournal = async (id) => { const M = _feuilleModele[id]; if (M) { M.journal = window.__rel ? [{ type: 'ouvert' }] : []; M.enRelecture = window.__rel; } };
      renderFeuilleSurface = () => {}; _feuilleStat = () => {}; _hdrsMembre = () => ({}); window.confirm = () => true;
      const cle = _feuilleCle(ID);

      // charge propre (sans brouillon) → capture le JSON serveur (= base d'un brouillon « à jour »)
      localStorage.removeItem(cle); delete _feuilleBlocs[ID];
      await feuilleCharger(ID);
      const BASE = _feuilleEtat[ID].dernier;

      // helpers de brouillon v2
      const blocs5 = lignes.concat(['Une phrase de plus']).map((t, i) => ({ id: 'c' + i, type: 'p', runs: [{ t }] }));
      const draftV2 = (base, blocks, texte, elements) => JSON.stringify({ version: 2, blocks, musique: '', decisions: {}, news: [{ texte: texte != null ? texte : feProjection({ blocks }), elements: elements || [] }], base });

      // #1 — brouillon v2 PÉRIMÉ : base = vieille version ≠ serveur
      localStorage.setItem(cle, draftV2('VIEILLE-VERSION', blocs5, null, [{ cle: 'e1', type: "Étiquette d'accroche", debut: 0, fin: 2 }]));
      delete _feuilleBlocs[ID]; await feuilleCharger(ID);
      let M = _feuilleModele[ID];
      out.p1_texteServeur = M.texte === projServeur; out.p1_elems = M.elements.length; out.p1_conflit = !!_feuilleEtat[ID].conflit;
      out.p1_banniere = _feConflitHTML(ID, false).length > 0;
      // #2 — ce qu'on sauvegarderait == serveur
      out.p2_pasEcrase = _feJSON(ID) === BASE;

      // #3 — brouillon v1 (sans blocks) → jeté
      localStorage.setItem(cle, JSON.stringify({ musique: '', news: [{ texte: 'vieux soude', elements: [] }] }));
      delete _feuilleBlocs[ID]; await feuilleCharger(ID);
      M = _feuilleModele[ID];
      out.p3_texteServeur = M.texte === projServeur; out.p3_vide = localStorage.getItem(cle) === null; out.p3_conflit = !!_feuilleEtat[ID].conflit;

      // #4 — brouillon v2 À JOUR (base == serveur) modifié → restauré
      localStorage.setItem(cle, draftV2(BASE, blocs5, null, []));
      delete _feuilleBlocs[ID]; await feuilleCharger(ID);
      M = _feuilleModele[ID];
      out.p4_restaure = M.texte === feProjection({ blocks: blocs5 }); out.p4_blocs = (_feuilleBlocs[ID] || []).length;
      out.p4_coherent = feProjection({ blocks: _feuilleBlocs[ID] }) === M.texte;

      // #5 — INVARIANTE : brouillon au news.texte INCOHÉRENT (soudé) mais blocs corrects → M.texte = projection(blocs)
      const soude = lignes.concat(['Une phrase de plus']).join('');   // texte stocké volontairement faux
      localStorage.setItem(cle, draftV2(BASE, blocs5, soude, []));
      delete _feuilleBlocs[ID]; await feuilleCharger(ID);
      M = _feuilleModele[ID];
      out.p5_coherent = feProjection({ blocks: _feuilleBlocs[ID] }) === M.texte; out.p5_pasLeSoude = M.texte !== soude;

      // #6 — « Restaurer quand même » depuis la bannière
      window.__rel = false;
      localStorage.setItem(cle, draftV2('VIEILLE', blocs5, null, []));
      delete _feuilleBlocs[ID]; await feuilleCharger(ID);
      out.p6_conflitAvant = !!_feuilleEtat[ID].conflit;
      _feConflitRestaurer(ID);
      M = _feuilleModele[ID];
      out.p6_restaure = M.texte === feProjection({ blocks: blocs5 }); out.p6_coherent = feProjection({ blocks: _feuilleBlocs[ID] }) === M.texte; out.p6_conflitEfface = !_feuilleEtat[ID].conflit;

      // #7 — double-apply « ajouter » + « barrer » idempotent
      let Ma = { texte: 'Le chat dort sur le tapis', elements: [], decisions: {} };
      const Eaj = { id: 'a', type: 'ajouter', vise: 'chat', avant: 'Le ', apres: ' dort', texte: 'vraiment', a: 3, b: 7 };
      feAppliquer(Ma, Eaj); Ma.decisions = {}; feAppliquer(Ma, Eaj);
      out.p7_aj = (Ma.texte.match(/vraiment/g) || []).length;
      let Mb = { texte: 'Le chat dort sur le tapis rouge', elements: [], decisions: {} };
      const Eba = { id: 'b', type: 'barrer', vise: 'rouge', avant: 'tapis ', apres: '', a: 26, b: 31 };
      feAppliquer(Mb, Eba); Mb.decisions = {}; const rb = feAppliquer(Mb, Eba);
      out.p7_ba = rb.etat;
      return out;
    });

    ok('⛔ #1 brouillon v2 périmé (base≠) → serveur gardé, conflit armé + bannière [texteServeur=' + r.p1_texteServeur + ' elems=' + r.p1_elems + ' conflit=' + r.p1_conflit + ' banniere=' + r.p1_banniere + ']',
      r.p1_texteServeur && r.p1_elems === 2 && r.p1_conflit && r.p1_banniere);
    ok('⛔ #2 en conflit, la sauvegarde n\'écrase pas le serveur [pasEcrase=' + r.p2_pasEcrase + ']', r.p2_pasEcrase);
    ok('⛔ #3 brouillon v1 (sans blocks) → jeté, localStorage vidé [texteServeur=' + r.p3_texteServeur + ' vide=' + r.p3_vide + ' conflit=' + r.p3_conflit + ']',
      r.p3_texteServeur && r.p3_vide && !r.p3_conflit);
    ok('⛔ #4 brouillon v2 à jour modifié → restauré [restaure=' + r.p4_restaure + ' blocs=' + r.p4_blocs + ' coherent=' + r.p4_coherent + ']',
      r.p4_restaure && r.p4_blocs === 5 && r.p4_coherent);
    ok('⛔ #5 invariante : news.texte incohérent → M.texte = projection(blocs) [coherent=' + r.p5_coherent + ' pasLeSoude=' + r.p5_pasLeSoude + ']',
      r.p5_coherent && r.p5_pasLeSoude);
    ok('⛔ #6 « restaurer quand même » → restaure, cohérent, conflit effacé [avant=' + r.p6_conflitAvant + ' restaure=' + r.p6_restaure + ' coherent=' + r.p6_coherent + ' efface=' + r.p6_conflitEfface + ']',
      r.p6_conflitAvant && r.p6_restaure && r.p6_coherent && r.p6_conflitEfface);
    ok('⛔ #7 « ajouter » ×2 → 1 insertion ; « barrer » idempotent [aj=' + r.p7_aj + ' ba=' + r.p7_ba + ']',
      r.p7_aj === 1 && r.p7_ba === 'ne_s_applique_plus');

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

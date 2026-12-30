'use strict';
// Banc NAVIGATEUR — les TROIS gardes qui manquaient au lot brouillon-v2 (conditions exigées, restées nues).
//   G1 ⛔ le brouillon PORTE les décisions (write → localStorage contient decisions)
//   G2 ⛔ la bannière de conflit SURVIT à un second rendu (rendue DEUX fois, toujours là)
//   G3 ⛔ en relecture, « restaurer quand même » DEMANDE confirmation ; refus → aucune restauration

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
    await page.waitForFunction(() => typeof feuilleBrouillon === 'function' && typeof feuilleCharger === 'function' && typeof _feConflitRestaurer === 'function' && typeof renderFeuilleSurface === 'function', { timeout: 8000 });
    const r = await page.evaluate(async () => {
      const out = {};
      const ID = 'gardesgardesgardesgardesgardes00';
      const lignes = ['Islande terre de glace', 'Le tunnel feerique', 'Cette formation', 'La lumiere'];
      const projServeur = lignes.join('\n');
      const SERVER = { version: 2, blocks: lignes.map((t, i) => ({ id: 'b' + i, type: 'p', runs: [{ t }] })), musique: '', decisions: {}, news: [{ texte: projServeur, elements: [] }] };
      const blocs5 = lignes.concat(['Une phrase de plus']).map((t, i) => ({ id: 'c' + i, type: 'p', runs: [{ t }] }));
      _hdrsMembre = () => ({}); _feuilleStat = () => {};
      window.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, feuille: SERVER }) });
      feuilleChargerJournal = async (id) => { const M = _feuilleModele[id]; if (M) { M.journal = []; M.enRelecture = false; } };
      const cle = _feuilleCle(ID);

      // ── G2 (d'abord, avec le VRAI renderFeuilleSurface) : bannière survit à un 2e rendu ──
      document.body.innerHTML = '<div id="feuille-fenetre"><div id="feuille-bandeaux-' + ID + '"></div><div id="feuille-surface-' + ID + '"></div></div>';
      const draftPerime = JSON.stringify({ version: 2, blocks: blocs5, musique: '', decisions: {}, news: [{ texte: feProjection({ blocks: blocs5 }), elements: [] }], base: 'VIEILLE-VERSION' });
      localStorage.setItem(cle, draftPerime); delete _feuilleBlocs[ID];
      await feuilleCharger(ID);                                   // 1er rendu (réel) via poserSucces → bannière + st.conflit
      out.g2_conflit = !!_feuilleEtat[ID].conflit;
      out.g2_apres1 = !!document.getElementById('feuille-conflit-' + ID);
      renderFeuilleSurface(ID);                                   // 2e rendu
      out.g2_apres2 = !!document.getElementById('feuille-conflit-' + ID);

      // à partir d'ici, on isole : renderFeuilleSurface + feuilleSauver neutralisés
      renderFeuilleSurface = () => {}; feuilleSauver = () => {};

      // ── G1 : le brouillon porte les décisions ──
      _feuilleModele[ID] = { texte: 'abc', elements: [], musique: '', decisions: { sansMusique: true, avecVoixOff: true }, journal: [], enRelecture: false };
      _feuilleBlocs[ID] = [{ id: 'b0', type: 'p', runs: [{ t: 'abc' }] }];
      _feuilleEtat[ID] = { charge: true, dernier: 'REF-SERVEUR' };
      localStorage.removeItem(cle);
      feuilleBrouillon(ID);
      await new Promise(r => setTimeout(r, 1150));                // laisse passer le debounce d'écriture (1 s)
      let stored = null; try { stored = JSON.parse(localStorage.getItem(cle)); } catch (e) {}
      out.g1_decisions = stored ? JSON.stringify(stored.decisions) : '(aucun brouillon)';
      out.g1_ok = !!stored && JSON.stringify(stored.decisions) === JSON.stringify({ sansMusique: true, avecVoixOff: true });

      // ── G3 : en relecture, « restaurer quand même » demande confirmation ; refus → pas de restauration ──
      _feuilleModele[ID] = { texte: projServeur, elements: [], musique: '', decisions: {}, journal: [{ type: 'ouvert' }], enRelecture: true };
      _feuilleEtat[ID] = { charge: true, dernier: 'REF-SERVEUR', conflit: { version: 2, blocks: blocs5, musique: '', decisions: {}, news: [{ texte: feProjection({ blocks: blocs5 }), elements: [] }], base: 'VIEILLE' } };
      let confirmAppels = 0; window.confirm = () => { confirmAppels++; return false; };
      _feConflitRestaurer(ID);
      out.g3_confirmRefus = confirmAppels;                        // 1 attendu
      out.g3_pasRestaure = _feuilleModele[ID].texte === projServeur && !!_feuilleEtat[ID].conflit;   // rien changé, conflit encore armé
      window.confirm = () => { confirmAppels++; return true; };
      _feConflitRestaurer(ID);
      out.g3_restaure = _feuilleModele[ID].texte === feProjection({ blocks: blocs5 }) && !_feuilleEtat[ID].conflit;
      out.g3_confirmTotal = confirmAppels;                        // 2 attendu
      return out;
    });

    ok('⛔ G1 le brouillon porte les décisions [decisions=' + r.g1_decisions + ']', r.g1_ok);
    ok('⛔ G2 la bannière survit à un 2e rendu [conflit=' + r.g2_conflit + ' apres1=' + r.g2_apres1 + ' apres2=' + r.g2_apres2 + ']',
      r.g2_conflit && r.g2_apres1 && r.g2_apres2);
    ok('⛔ G3 relecture : confirmation demandée, refus → pas de restauration [confirmRefus=' + r.g3_confirmRefus + ' pasRestaure=' + r.g3_pasRestaure + ' restaure=' + r.g3_restaure + ' total=' + r.g3_confirmTotal + ']',
      r.g3_confirmRefus === 1 && r.g3_pasRestaure && r.g3_restaure && r.g3_confirmTotal === 2);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

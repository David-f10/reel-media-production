'use strict';
// Banc NAVIGATEUR — bandeau Séquencier dépliant (sans « Validé »). Source unique seqEtat, comptes « vivants »
// (en cours + relecture), sous-bandeau, et les deux précisions de David : badge masqué à 0, reclic parent qui
// RELÂCHE l'axe ET referme le sous-bandeau. On mute `sujets` EN PLACE (c'est un const lexical : window.sujets= ne
// réassigne pas la liaison que majCompteursBarre lit).
//   #1 ⛔ seqEtat : Brand→null, priorité validé>relecture>encours, else null
//   #2 ⛔ comptes : vivants = en cours + relecture (validé ET Brand exclus)
//   #3 ⛔ badge masqué à 0 (pas de « Séquencier 0 ») + respect de fmtOk
//   #4 ⛔ filtre : {seq,relecture} ne montre que relecture ; {seq,tous} = en cours+relecture, jamais validé
//   #5 ⛔ sous-bandeau visible quand parent actif ; parent reste actif quand on clique une sous-pastille
//   #6 ⛔ RECLIC parent → axe relâché ET sous-bandeau refermé (jamais orphelin)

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

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 760 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof seqEtat === 'function' && typeof matchFiltre === 'function' && typeof majCompteursBarre === 'function' && typeof majSeqUI === 'function', { timeout: 8000 });
    const r = await page.evaluate(() => {
      const out = {};
      const set = (arr) => { sujets.length = 0; arr.forEach(x => sujets.push(x)); };   // mute le const lexical en place
      const val = (id) => { const e = document.getElementById(id); return { t: e.textContent, vu: e.style.display !== 'none' }; };

      // ── #1 seqEtat ──
      out.etats = {
        brand: seqEtat({ format: 'Brand', seqRelecture: true }),
        valide: seqEtat({ format: 'Face Cam', seqValide: true, seqRelecture: true }),   // priorité validé
        relecture: seqEtat({ format: 'Face Cam', seqRelecture: true }),
        encours: seqEtat({ format: 'Face Cam', statut: 'Séquencier en cours' }),
        rien: seqEtat({ format: 'Face Cam', statut: 'Montage' }),
      };

      currentPage = 'production'; curFilter = { format: null, media: null, etat: null };

      // ── #2 comptes ──
      set([
        { id: 'a', format: 'Face Cam', statut: 'Séquencier en cours' },   // encours
        { id: 'b', format: 'Face Cam', seqRelecture: true },              // relecture
        { id: 'c', format: 'Face Cam', seqValide: true },                 // validé → exclu
        { id: 'd', format: 'Brand', seqRelecture: true },                 // Brand → exclu
        { id: 'e', format: 'Face Cam', statut: 'Montage' },               // rien
      ]);
      majCompteursBarre();
      out.cntSeq = val('cnt-seq'); out.cntTous = val('cnt-seq-tous'); out.cntEnc = val('cnt-seq-encours'); out.cntRel = val('cnt-seq-relecture');

      // ── #3 badge à 0 + fmtOk ──
      set([{ id: 'c', format: 'Face Cam', seqValide: true }]);            // que du validé → rien de vivant
      majCompteursBarre();
      out.zeroSeq = val('cnt-seq'); out.zeroRel = val('cnt-seq-relecture');
      set([{ id: 'a', format: 'Face Cam', statut: 'Séquencier en cours' }, { id: 'b', format: 'Autre', seqRelecture: true }]);
      curFilter = { format: 'Face Cam', media: null, etat: null };        // filtre format actif
      majCompteursBarre();
      out.fmtSeq = val('cnt-seq');                                        // seul 'a' (Face Cam) → 1

      // ── #4 filtre ──
      set([
        { id: 'a', format: 'Face Cam', statut: 'Séquencier en cours' },
        { id: 'b', format: 'Face Cam', seqRelecture: true },
        { id: 'c', format: 'Face Cam', seqValide: true },
      ]);
      curFilter = { format: null, media: null, etat: { t: 'seq', v: 'relecture' } };
      out.filtreRel = sujets.filter(matchFiltre).map(s => s.id).join(',');    // b
      curFilter.etat = { t: 'seq', v: 'tous' };
      out.filtreTous = sujets.filter(matchFiltre).map(s => s.id).join(',');   // a,b (pas c)

      // ── #5 + #6 UI ──
      renderSidebarCats = () => {}; appSetVue = () => {}; currentPage = 'x';   // neutralise le rendu lourd
      const seqV = () => document.getElementById('sb-sub-seq').classList.contains('is-visible');
      const parActif = () => document.getElementById('sb-f-seq').classList.contains('active');
      const subActive = () => { const b = document.querySelector('#sb-sub-seq .sb-sub.active'); return b ? b.dataset.v : null; };

      curFilter = { format: null, media: null, etat: null };
      appFilter('seq', 'tous', document.getElementById('sb-f-seq'));           // clic parent
      out.apresParent = { vu: seqV(), par: parActif(), sub: subActive(), etat: curFilter.etat && curFilter.etat.v };
      appFilter('seq', 'relecture');                                           // clic sous-pastille (el omis)
      out.apresSub = { vu: seqV(), par: parActif(), sub: subActive(), etat: curFilter.etat && curFilter.etat.v };
      // RECLIC parent : l'onclick passe la v courante ('relecture') → relâche
      appFilter('seq', (curFilter && curFilter.etat && curFilter.etat.t === 'seq') ? curFilter.etat.v : 'tous', document.getElementById('sb-f-seq'));
      out.apresReclic = { vu: seqV(), par: parActif(), etat: curFilter.etat };
      return out;
    });

    const E = r.etats;
    ok('⛔ #1 seqEtat : Brand→null · validé(priorité)·relecture·encours·null [' + [E.brand, E.valide, E.relecture, E.encours, E.rien].join('·') + ']',
      E.brand === null && E.valide === 'valide' && E.relecture === 'relecture' && E.encours === 'encours' && E.rien === null);
    ok('⛔ #2 comptes : vivants=2 (a+b), en cours=1, relecture=1 ; validé+Brand exclus [seq=' + r.cntSeq.t + ' enc=' + r.cntEnc.t + ' rel=' + r.cntRel.t + ']',
      r.cntSeq.t === '2' && r.cntTous.t === '2' && r.cntEnc.t === '1' && r.cntRel.t === '1');
    ok('⛔ #3 badge masqué à 0 (que du validé) [seq.vu=' + r.zeroSeq.vu + ' rel.vu=' + r.zeroRel.vu + '] · fmtOk → ' + r.fmtSeq.t + ' (vu=' + r.fmtSeq.vu + ')',
      r.zeroSeq.vu === false && r.zeroRel.vu === false && r.fmtSeq.t === '1' && r.fmtSeq.vu === true);
    ok('⛔ #4 filtre : {seq,relecture}→[' + r.filtreRel + '] · {seq,tous}→[' + r.filtreTous + '] (jamais validé)',
      r.filtreRel === 'b' && r.filtreTous === 'a,b');
    ok('⛔ #5 sous-bandeau visible + parent actif ; sous-pastille garde le parent actif [parent=' + JSON.stringify(r.apresParent) + ' sub=' + JSON.stringify(r.apresSub) + ']',
      r.apresParent.vu && r.apresParent.par && r.apresParent.sub === 'tous' && r.apresSub.vu && r.apresSub.par && r.apresSub.sub === 'relecture');
    ok('⛔ #6 RECLIC parent → axe relâché ET sous-bandeau refermé [vu=' + r.apresReclic.vu + ' par=' + r.apresReclic.par + ' etat=' + r.apresReclic.etat + ']',
      r.apresReclic.vu === false && r.apresReclic.par === false && r.apresReclic.etat === null);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

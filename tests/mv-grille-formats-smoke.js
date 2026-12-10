'use strict';
// Banc NAVIGATEUR — VERROU de la grille de formats et des deux selects d'idée, AVANT le refactor PR 0 qui les
// unifie en une source unique. Écrit et VERT sur main AVANT toute modification : il prouve l'ÉQUIVALENCE, pas le
// résultat. Sert le VRAI index.html et lit le DOM réel (jamais le source).
//
// Ce qu'il verrouille (cf. exigences de David) :
//   1. les SEPT libellés de la grille, dans l'ORDRE exact : MAG · Brand · Face Cam · Desk · YouTube · Carousel · Interne
//   2. le chevron ▾ sur Face Cam ET Desk, et sur EUX SEULS
//   3. l'icône ⚙️ sur Interne (et sur elle seule)
//   4. le LIBELLÉ VISIBLE de chaque .fmt-opt (sans ▾, sans ⚙️, trimé) == l'argument selFmt du MÊME bouton
//      — un bouton « Brand » qui appelle selFmt('MAG') créerait un MAG (code M au lieu de B) : irréversible.
//   5. les DEUX selects d'idée gardent LEUR ordre — MAG · Desk · Face Cam · Brand · YouTube · Interne —
//      qui n'est PAS celui de la grille. Unifier sans distinguer les deux ordres les collapserait : interdit.
//
// MORDANT : inverser deux formats (grille ou select), ou retirer un chevron, DOIT faire casser ce banc.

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
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Ordres figés (l'état d'aujourd'hui). Le banc échoue si le DOM s'en écarte.
const GRILLE = ['MAG', 'Brand', 'Face Cam', 'Desk', 'YouTube', 'Carousel', 'Interne'];   // PR 2 : Carousel avant-dernier
const SELECT = ['MAG', 'Desk', 'Face Cam', 'Brand', 'YouTube', 'Carousel', 'Interne'];   // PR 2 : Carousel avant-dernier
const CHEVRON = ['Face Cam', 'Desk'];   // ▾ sur eux seuls (Carousel : aucun)
const ICONE = ['Interne'];              // ⚙️ sur lui seul (Carousel : aucune)

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof selFmt === 'function' && typeof openNouvelleIdee === 'function' && typeof ouvrirIdee === 'function' && typeof ficheSimpleDe === 'function' && document.querySelector('.fmt-grid .fmt-opt'), { timeout: 8000 });

    // ── GRILLE (statique dans la modale « Nouveau sujet ») ──
    console.log('\n\x1b[1mGrille de formats — ordre, chevrons, icône, selFmt\x1b[0m');
    const grille = await page.evaluate(() => [...document.querySelectorAll('.fmt-grid .fmt-opt')].map(el => ({
      arg: ((el.getAttribute('onclick') || '').match(/selFmt\('([^']*)'/) || [])[1] || null,
      // libellé VISIBLE normalisé : sans le chevron ▾ (U+25BE), sans l'engrenage ⚙️ (U+2699 + U+FE0F), espaces réduits.
      label: el.textContent.replace(/[▾⚙️]/g, '').replace(/\s+/g, ' ').trim(),
      chevron: el.textContent.includes('▾'),
      icone: el.textContent.includes('⚙️')
    })));

    ok('1. sept formats, dans l\'ordre MAG·Brand·Face Cam·Desk·YouTube·Carousel·Interne [' + grille.map(g => g.arg).join('·') + ']', eq(grille.map(g => g.arg), GRILLE));
    // ⛔ LE point critique : le LIBELLÉ VISIBLE de chaque bouton DOIT égaler son argument selFmt. Sans ça, un bouton
    // « Brand » peut appeler selFmt('MAG') → le journaliste crée un MAG en croyant faire un Brand : code M au lieu de B,
    // la SEULE chose irréversible du lot. On compare le libellé normalisé à l'argument du MÊME bouton.
    const desaccord = grille.filter(g => g.label !== g.arg).map(g => '«' + g.label + '»→selFmt(' + g.arg + ')');
    ok('4. libellé visible === argument selFmt, bouton par bouton' + (desaccord.length ? ' [' + desaccord.join(', ') + ']' : ''),
      grille.length === 7 && grille.every(g => g.arg !== null && g.label === g.arg));
    const avecChevron = grille.filter(g => g.chevron).map(g => g.arg);
    ok('2. chevron ▾ sur Face Cam ET Desk, et EUX SEULS [' + avecChevron.join('·') + ']', eq(avecChevron, CHEVRON));
    const avecIcone = grille.filter(g => g.icone).map(g => g.arg);
    ok('3. icône ⚙️ sur Interne, et lui seul [' + avecIcone.join('·') + ']', eq(avecIcone, ICONE));

    // ── SELECTS D'IDÉE (rendus à la demande, lus dans le DOM) ──
    console.log('\n\x1b[1mLes deux selects d\'idée — ordre propre, DIFFÉRENT de la grille\x1b[0m');
    // Select A : openNouvelleIdee() → #ni-fmt (auto-suffisant).
    const selA = await page.evaluate(() => {
      openNouvelleIdee();
      const opts = [...document.querySelectorAll('#ni-fmt option')].map(o => o.textContent.trim()).filter(t => t && t !== 'Choisir...');
      const modal = document.getElementById('ov-nouvelle-idee'); if (modal) modal.remove();
      return opts;
    });
    ok('5a. select « Nouvelle idée » : MAG·Desk·Face Cam·Brand·YouTube·Carousel·Interne [' + selA.join('·') + ']', eq(selA, SELECT));

    // Select B : ouvrirIdee() sur une idée stubée → select de la modale détail.
    const selB = await page.evaluate(() => {
      idees = [{ id: 'stub1', statut: '💡 Idée', titre: 'T', description: '', format: '', created: Date.now(), proposePar: 'x' }];
      try { ouvrirIdee('stub1'); } catch (e) { return { err: String(e && e.message || e) }; }
      const modal = document.getElementById('ov-idee-detail');
      const sel = modal && [...modal.querySelectorAll('select')].find(s => [...s.options].some(o => o.textContent.trim() === 'MAG'));
      const opts = sel ? [...sel.options].map(o => o.textContent.trim()).filter(t => t && t !== 'Choisir...') : null;
      if (modal) modal.remove();
      return opts;
    });
    ok('5b. select « Détail idée » : même ordre propre [' + (Array.isArray(selB) ? selB.join('·') : JSON.stringify(selB)) + ']', eq(selB, SELECT));

    // Le point qui compte : l'ordre des selects n'est PAS celui de la grille.
    ok('5. l\'ordre des selects DIFFÈRE de celui de la grille (ne jamais les collapser)', !eq(SELECT, GRILLE) && eq(selA, SELECT) && eq(selB, SELECT) && !eq(selA, GRILLE));

    // ── GARDE DE RENDU (la grille dépend désormais du JS) ──
    console.log('\n\x1b[1mGarde de rendu — jamais de grille vide muette\x1b[0m');
    const garde = await page.evaluate(() => {
      const el = document.querySelector('.fmt-grid');
      if (typeof renderFmtGrid !== 'function' || typeof FMT_GRID === 'undefined') return { skip: true };
      const mapOrig = FMT_GRID.map;
      FMT_GRID.map = () => { throw new Error('test : rendu cassé'); };      // force le rendu à lever
      try { renderFmtGrid(); } catch (e) { /* le garde doit l'avaler, pas propager */ }
      FMT_GRID.map = mapOrig;
      const opts = el.querySelectorAll('.fmt-opt').length;
      const err = el.querySelector('.fmt-grid-erreur');
      const txt = err ? err.textContent : '';
      renderFmtGrid();                                                       // restaure la vraie grille
      return { opts, nomme: /indisponible/.test(txt), propage: false, restaure: el.querySelectorAll('.fmt-opt').length };
    });
    ok('G. rendu qui lève → erreur NOMMÉE visible + ZÉRO .fmt-opt (jamais une grille vide muette)',
      !garde.skip && garde.opts === 0 && garde.nomme === true);
    ok('G. après restauration, la vraie grille revient (7 formats)', !garde.skip && garde.restaure === 7);

    // ── Capacité « fiche légère » (PR 2), verrouillée (PR 3a) : décision sur la métadonnée, pas sur une identité ──
    console.log('\n\x1b[1mficheSimpleDe — capacité fiche légère, verrouillée\x1b[0m');
    const fsd = await page.evaluate(() => ({
      car: ficheSimpleDe('Carousel'), int: ficheSimpleDe('Interne'), mag: ficheSimpleDe('MAG'), hors: ficheSimpleDe('Prodige')
    }));
    ok('ficheSimpleDe(« Carousel ») = true', fsd.car === true);
    ok('ficheSimpleDe(« Interne ») = true', fsd.int === true);
    ok('ficheSimpleDe(« MAG ») = false', fsd.mag === false);
    ok('ficheSimpleDe(« Prodige », hors FMT_GRID) = false (repli explicite → fiche complète)', fsd.hors === false);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

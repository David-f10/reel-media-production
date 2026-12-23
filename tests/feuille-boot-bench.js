'use strict';
// Banc NAVIGATEUR — Lot 1a, INERTIE (rule #3) + ZÉRO INTERROGATION (rule #4).
// index.html porte TOUTE l'app : si le code feuille lève au chargement, HAVANA ne s'ouvre plus pour personne.
//
//   #1 (statique) : aucun setInterval NEUF — le fichier en contient exactement 3 (les pré-existants).
//   #2 (statique) : l'appel feuilleCharger dans openDetail est enveloppé dans un try/catch.
//   #3 (statique) : FEUILLE_FLUSH_MS est une constante nommée = 30000, commentée avec son coût.
//   #4 (boot)     : la page démarre AVEC le code feuille — openDetail/appLoadData/feuille* définis.
//   #5 (inertie)  : une panne réseau de la feuille ne lève JAMAIS vers l'appelant (feuilleCharger avale l'erreur).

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
  const page = await (await browser.newContext()).newPage();
  try {
    // ── STATIQUE ──
    {
      const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
      const nIntervals = (src.match(/setInterval\(/g) || []).length;
      ok('⛔ #1 aucun setInterval neuf (exactement 3) [' + nIntervals + ']', nIntervals === 3);
      ok('⛔ #2 la fiche ouvre la fenêtre via ouvrirFenetreFeuille (définie), pas de chargement inline bloquant',
        /onclick="ouvrirFenetreFeuille\('\$\{id\}'\)"/.test(src) && /function ouvrirFenetreFeuille/.test(src));
      ok('#3 FEUILLE_FLUSH_MS = 30000, constante nommée', /const FEUILLE_FLUSH_MS = 30000/.test(src));
    }

    await page.goto('http://127.0.0.1:' + port + '/');
    // ── BOOT : le script a parsé ET exécuté jusqu'au bout (appLoadData est défini bien APRÈS le bloc feuille) ──
    await page.waitForFunction(() => typeof appLoadData === 'function' && typeof openDetail === 'function', { timeout: 8000 });
    const boot = await page.evaluate(() => {
      // Sentinelle : STATUT_ORDER est un const top-level déclaré JUSTE APRÈS le bloc feuille. Un throw au
      // CHARGEMENT dans le bloc feuille le laisse en TDZ → y accéder lève → prouve que l'exécution top-level
      // a bien franchi le bloc (les fonctions hoistées, elles, survivraient à un throw et ne prouveraient rien).
      let reached = false; try { reached = Array.isArray(STATUT_ORDER); } catch (e) { reached = false; }
      return {
        openDetail: typeof openDetail === 'function',
        appLoadData: typeof appLoadData === 'function',
        reached,
        feuilleCharger: typeof feuilleCharger === 'function',
        feuilleSauver: typeof feuilleSauver === 'function',
        ouvrir: typeof ouvrirFenetreFeuille === 'function',
        flush: (typeof FEUILLE_FLUSH_MS !== 'undefined') ? FEUILLE_FLUSH_MS : null,
      };
    });
    ok('⛔ #4 l\'app démarre : openDetail + appLoadData définis ET exécution top-level franchie (pas de throw au chargement)', boot.openDetail && boot.appLoadData && boot.reached);
    ok('#4 fonctions feuille définies (dont ouvrirFenetreFeuille) + FEUILLE_FLUSH_MS=30000 [' + boot.flush + ']',
      boot.feuilleCharger && boot.feuilleSauver && boot.ouvrir && boot.flush === 30000);

    // ── INERTIE + PERTE DE DONNÉES : lecture en panne → ne lève pas, surface non éditable, AUCUNE sauvegarde derrière ──
    const res = await page.evaluate(async () => {
      const sf = document.createElement('div'); sf.id = 'feuille-surface-X'; document.body.appendChild(sf);
      const st = document.createElement('div'); st.id = 'feuille-stat-X'; document.body.appendChild(st);
      let puts = 0;
      const vrai = window.fetch;
      window.fetch = (url, opt) => { if (opt && opt.method === 'PUT') puts++; return Promise.reject(new Error('réseau coupé')); };
      let threw = false;
      try { await feuilleCharger('X'); } catch (e) { threw = true; }
      const editable = !!sf.querySelector('textarea:not([readonly])');   // surface éditable rendue ? (ne doit PAS)
      try { await feuilleSauver('X'); } catch (e) {}                      // tenter d'écrire derrière une lecture ratée
      window.fetch = vrai;
      return { threw, stat: st.textContent, puts, editable };
    });
    ok('⛔ #5 lecture en panne → feuilleCharger n\'a PAS levé [' + res.stat + ']', res.threw === false);
    ok('⛔ #6 lecture en panne → AUCUNE sauvegarde (0 PUT) ne part écraser le serveur [puts=' + res.puts + ']', res.puts === 0);
    ok('#6 surface éditable NON rendue tant que non chargé [editable=' + res.editable + ']', res.editable === false);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

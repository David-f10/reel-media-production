'use strict';
// Banc NAVIGATEUR — LOT MV-2 PR 1 : séparer la MARQUE (--red) de l'ALERTE (--alerte). ZÉRO changement visuel.
// --red et --alerte valent #e63946 → tout élément, qu'il soit passé à --alerte ou resté --red, rend LA MÊME couleur.
// « Identique » = au RENDU (couleur calculée), pas au texte HTML : renommer var(--red)→var(--alerte) change la source,
// jamais la couleur. C'est exactement « zéro changement visuel ».
//
//   #1 (mordant) : rendu identique — chaque élément rouge (marque OU alerte) calcule rgb(230, 57, 70). Casse si une
//      seule couleur change (ex. --alerte ≠ --red).
//   #2 : --red ET --alerte existent et valent #e63946 (statique base.css + review.html ; + calculé en page).
//   #3 (statique) : openPlayer ne contient plus aucun #E63946 en dur.
//   #4 (statique) : le split a atterri — review.html .id-error → --alerte, .video-code → --red.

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
const ROUGE = 'rgb(230, 57, 70)';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    // ── STATIQUE ──
    {
      const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
      const base = fs.readFileSync(path.join(ROOT, 'css/base.css'), 'utf8');
      const rev = fs.readFileSync(path.join(ROOT, 'review.html'), 'utf8');
      // #3 : lecteur sans #E63946 en dur (openPlayer + ses helpers, ~6756-7055)
      const lignes = idx.split('\n');
      const start = lignes.findIndex(l => l.includes('function openPlayer('));
      const zonePlayer = lignes.slice(start, start + 300).join('\n');
      ok('⛔ #3 : openPlayer + helpers — plus aucun #E63946 en dur', start > 0 && !/#E63946/i.test(zonePlayer));
      // #2 statique : --red ET --alerte définis et égaux, dans base.css ET review.html
      const eq = (src) => { const r = src.match(/--red:\s*(#[0-9a-fA-F]{6})/); const a = src.match(/--alerte:\s*(#[0-9a-fA-F]{6})/); return r && a && r[1].toLowerCase() === a[1].toLowerCase(); };
      ok('⛔ #2 : base.css définit --red ET --alerte, même valeur', eq(base));
      ok('⛔ #2 : review.html définit --red ET --alerte, même valeur', eq(rev));
      // #4 : le split a atterri côté review.html (alerte vs marque)
      ok('⛔ #4 : review.html .id-error → var(--alerte)', /\.id-error\s*\{[^}]*var\(--alerte\)/.test(rev));
      ok('#4 : review.html .video-code reste var(--red) (marque)', /\.video-code\s*\{[^}]*var\(--red\)/.test(rev));
    }

    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof cardHTML === 'function', { timeout: 8000 });

    console.log('\n\x1b[1m#1 / #2 — rendu identique : marque ET alerte calculent rgb(230, 57, 70)\x1b[0m');
    const r = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const vRed = root.getPropertyValue('--red').trim();
      const vAlerte = root.getPropertyValue('--alerte').trim();
      // Sondes : une par classe/chemin qui a bougé ou qui doit rester rouge.
      const mk = (html) => { const d = document.createElement('div'); d.innerHTML = html; document.body.appendChild(d); return d.firstElementChild; };
      const col = (el, prop) => getComputedStyle(el)[prop];
      const pRed = mk('<span class="p-red">x</span>');                 // ALERTE (components.css : color → --alerte)
      const toastErr = mk('<div class="toast err">x</div>');            // ALERTE (--alerte)
      const modalCode = mk('<div class="modal-code">x</div>');          // MARQUE (--red)
      const retourTc = mk('<span class="retour-tc">x</span>');          // MARQUE (--red)
      // Carte Réel priorité Haute : bord-droit = priCol (devenu var(--alerte)).
      const carte = mk(cardHTML({ id: 'x', code: 'M1', format: 'MAG', média: 'Réel Média', titre: 't', statut: 'Montage', priorite: 'Haute', journaliste: 'A', sousFormat: '', abandonne: false, retoursOuverts: 2 }));
      return {
        vRed, vAlerte,
        pRed: col(pRed, 'color'),
        toastErr: col(toastErr, 'color'),
        modalCode: col(modalCode, 'color'),
        retourTc: col(retourTc, 'color'),
        carteBord: col(carte, 'borderRightColor'),
        // le badge « 🔔 2 » de la carte (retoursOuverts) : background var(--alerte)
        badge: (() => { const b = carte.querySelector('span[style*="border-radius:8px"]'); return b ? col(b, 'backgroundColor') : null; })(),
      };
    });
    ok('⛔ #2 : --red calcule ' + ROUGE + ' [' + r.vRed + ']', /#e63946/i.test(r.vRed));
    ok('⛔ #2 : --alerte calcule la MÊME valeur que --red [' + r.vAlerte + ']', r.vAlerte.trim().toLowerCase() === r.vRed.trim().toLowerCase() && /#e63946/i.test(r.vAlerte));
    ok('⛔ #1 : .p-red (ALERTE) → ' + ROUGE + ' [' + r.pRed + ']', r.pRed === ROUGE);
    ok('⛔ #1 : .toast.err (ALERTE) → ' + ROUGE + ' [' + r.toastErr + ']', r.toastErr === ROUGE);
    ok('⛔ #1 : .modal-code (MARQUE) → ' + ROUGE + ' [' + r.modalCode + ']', r.modalCode === ROUGE);
    ok('⛔ #1 : .retour-tc (MARQUE) → ' + ROUGE + ' [' + r.retourTc + ']', r.retourTc === ROUGE);
    ok('⛔ #1 : carte Réel priorité Haute, bord = ' + ROUGE + ' [' + r.carteBord + ']', r.carteBord === ROUGE);
    ok('⛔ #1 : badge retours ouverts (ALERTE) → ' + ROUGE + ' [' + r.badge + ']', r.badge === ROUGE);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

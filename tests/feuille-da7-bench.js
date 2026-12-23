'use strict';
// Banc — Lot 7 : la fenêtre se rebranche sur la DA HAVANA (css/base.css).
//   #1 (mordant) : NIVEAU 2 — .ff-topbar fond = var(--bg) ; .ff-titre = var(--red) (le code du sujet rouge, comme partout).
//   #2 (mordant) : aucun hex d'accent écrit en dur ne subsiste dans le bloc .ff-* (tout dérive des variables).
//   #3           : le piège — l'aplat bleu d'action (--ff-blue, color-mix) rend PLUS SOMBRE que var(--blue) brut.
//   #4 (mordant) : repli — chaque jeton a une valeur fixe (navigateurs sans color-mix) PUIS une version @supports dérivée des variables.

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
// somme des canaux, en gérant rgb()/rgba() (0-255) ET color(srgb a b c) (flottants 0-1).
const sum = (s) => { const m = (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number); const t = m.reduce((a, b) => a + b, 0); return /srgb/.test(s) ? t * 255 : t; };

// ── #2 : source — TOUTE la zone CSS de la fenêtre (règles .ff-* ET lignes de jetons --ff-*, repli compris)
//    ne contient AUCUN accent de la liste écrit en dur. On scanne toute ligne contenant « ff- » (donc aussi les
//    « --ff-blue:… » indentés qui échappaient à /^\.ff-/). Les replis fixes ne sont PAS des accents de la liste.
(() => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [, ''])[1];
  const zone = style.split('\n').filter(l => /ff-/.test(l));
  const accents = ['#2F7FD1', '#4A90D9', '#D63B5C', '#179268', '#B98D22', '#171C2B', '#2A3042', '#222a3d', '#E7E9F0'];
  const restants = accents.filter(a => zone.some(l => l.includes(a)));
  ok('⛔ #2 aucun accent en dur dans la zone CSS de la fenêtre, jetons compris [restants=' + JSON.stringify(restants) + ']', restants.length === 0);
  // ── #4 : le mécanisme de repli existe — valeur fixe pour les navigateurs sans color-mix, puis @supports qui dérive. ──
  const repli = zone.some(l => /--ff-blue:\s*#[0-9A-Fa-f]{6}/.test(l));
  const supp = /@supports\s*\(color:color-mix/.test(style) && zone.some(l => /--ff-blue:\s*color-mix\(in srgb,var\(--blue\)/.test(l));
  ok('⛔ #4 repli color-mix : --ff-blue a une valeur fixe (repli) PUIS une version @supports dérivée de var(--blue) [repli=' + repli + ' supports=' + supp + ']', repli === true && supp === true);
})();

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => !!document.querySelector('style'), { timeout: 8000 });
    const r = await page.evaluate(() => {
      const mk = (cls, parent) => { const e = document.createElement('div'); e.className = cls; (parent || document.body).appendChild(e); return e; };
      const win = mk('ff-win'); const top = mk('ff-topbar', win); const titre = mk('ff-titre', top);
      const cs = getComputedStyle, root = getComputedStyle(document.documentElement);
      const out = {
        topBg: cs(top).backgroundColor, titre: cs(titre).color,
        varBg: root.getPropertyValue('--bg').trim(), varRed: root.getPropertyValue('--red').trim(),
      };
      // #3 : --ff-blue (aplat du bouton primaire) vs var(--blue) brut
      const ovl = mk('ff-ovl'); const dlg = mk('ff-dlg', ovl); const b = document.createElement('button'); b.className = 'b primaire'; dlg.appendChild(b);
      const probe = mk('ff-win'); probe.style.color = 'var(--blue)'; document.body.appendChild(probe);
      out.ffBlue = cs(b).backgroundColor; out.blue = cs(probe).color;
      return out;
    });
    // --bg = #0a0a0a → rgb(10,10,10) ; --red = #e63946 → rgb(230,57,70)
    const estBg = sum(r.topBg) <= 48;                         // très sombre (≈ --bg)
    const estRouge = /230/.test(r.titre) && /57/.test(r.titre) && /70/.test(r.titre);
    ok('⛔ #1 NIVEAU 2 — bandeau fond var(--bg) sombre + titre var(--red) [bg=' + r.topBg + ' titre=' + r.titre + ']', estBg && estRouge);
    ok('#3 le piège — l\'aplat bleu d\'action (opaque) est PLUS SOMBRE que var(--blue) brut [ff=' + r.ffBlue + ' blue=' + r.blue + ']', sum(r.ffBlue) > 60 && sum(r.ffBlue) < sum(r.blue) - 20);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

'use strict';
// Banc NAVIGATEUR — Lot 1b : modèle porté (feMots / feDiffMots / feReancrer), exécuté DANS l'app.
// feReancrer est SIMPLIFIÉ (pas de passages ni orange, retirés par la palette) : il ne remappe que les
// ancres d'éléments elements[].debut/fin, avec la règle de la référence « mot retiré → l'ancre passe au
// mot suivant ». Mordant : casser feReancrer (voir la reproduction dans le rapport) fait tomber #3/#4.
//
//   #1 feMots : découpe, vide
//   #2 feDiffMots : identique → tout '=' ; 'a b'→'a c' → '=-+' ; depuis vide → tout '+'
//   #3 feReancrer : insertion avant l'ancre → l'ancre suit ses mots
//   #4 feReancrer : mot ancré retiré → l'ancre passe au mot suivant ; élément d'un seul mot conservé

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
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof feMots === 'function' && typeof feDiffMots === 'function' && typeof feReancrer === 'function', { timeout: 8000 });
    const r = await page.evaluate(() => {
      const o = {};
      o.mots3 = feMots('  a  b c ').length;
      o.motsVide = feMots('   ').length;
      o.diffEgal = feDiffMots('x y z', 'x y z').every(d => d.t === '=');
      o.diffAC = feDiffMots('a b', 'a c').map(d => d.t).join('');
      o.diffVide = feDiffMots('', 'a b').every(d => d.t === '+');
      const n1 = { texte: 'le gros chat noir dort', elements: [{ debut: 1, fin: 2 }] };
      feReancrer(n1, 'le chat noir dort'); o.ins = [n1.elements[0].debut, n1.elements[0].fin];
      const n2 = { texte: 'le noir dort', elements: [{ debut: 1, fin: 1 }] };
      feReancrer(n2, 'le chat noir dort'); o.sup = [n2.elements[0].debut, n2.elements[0].fin];
      const n3 = { texte: 'alpha beta GAMMA delta', elements: [{ debut: 2, fin: 2 }] };
      feReancrer(n3, 'alpha beta GAMMA'); o.mono = [n3.elements[0].debut, n3.elements[0].fin];
      return o;
    });
    console.log('\n\x1b[1m#1 feMots\x1b[0m');
    ok('#1 découpe 3 mots ; chaîne vide → 0', r.mots3 === 3 && r.motsVide === 0);
    console.log('\n\x1b[1m#2 feDiffMots\x1b[0m');
    ok('#2 identique → tout "=" ; "a b"→"a c" → "=-+" [' + r.diffAC + '] ; depuis vide → tout "+"', r.diffEgal && r.diffAC === '=-+' && r.diffVide);
    console.log('\n\x1b[1m#3/#4 feReancrer (ancrage par indices de mots)\x1b[0m');
    ok('⛔ #3 insertion avant l\'ancre → [1,2] devient [2,3] [' + r.ins + ']', r.ins[0] === 2 && r.ins[1] === 3);
    ok('⛔ #4 mot ancré retiré → l\'ancre passe au mot suivant ([1,1]→[1,1]="noir") [' + r.sup + ']', r.sup[0] === 1 && r.sup[1] === 1);
    ok('#4 élément d\'un seul mot conservé après édition qui garde le mot [' + r.mono + ']', r.mono[0] === 2 && r.mono[1] === 2);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

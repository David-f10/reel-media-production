'use strict';
// Banc NAVIGATEUR — surfaces de relecture (lot flux-relecture-ui).
//   A ⛔ le bandeau de la feuille : ROUGE ⟺ corrections en attente ; vert si validé ; BLEU si rien en attente (pas un faux rouge « 0 »)
//   B ⛔ la barre d'action du chef est collée EN HAUT (sticky, top:0) — sur ordinateur (1200px) ET à 390px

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
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    // ── A : bandeau de la feuille, trois états ──
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof _feMajChrome === 'function' && typeof feEnAttente === 'function', { timeout: 8000 });
    const a = await page.evaluate(() => {
      const ID = 'relectureuirelectureuirelectur00';
      document.body.innerHTML = '<div id="feuille-bandeaux-' + ID + '"></div>';
      const b = document.getElementById('feuille-bandeaux-' + ID);
      const etat = (M) => { _feuilleModele[ID] = M; _feMajChrome(ID, true); const d = b.querySelector('.ff-bandeau'); return { cls: d ? d.className : '', txt: d ? d.textContent : '' }; };
      return {
        att: etat({ journal: [{ id: 's1', type: 'barrer', vise: 'x' }], decisions: {}, enRelecture: true }),      // 1 en attente → rouge
        val: etat({ journal: [{ id: 's1', type: 'barrer', vise: 'x' }, { type: 'valide', prenom: 'CHEF_A' }], decisions: { s1: { etat: 'acceptee' } }, enRelecture: true }),  // 0 attente + validé → vert
        rien: etat({ journal: [], decisions: {}, enRelecture: true }),                                            // rien en attente → bleu (pas rouge)
      };
    });
    ok('⛔ A1 corrections en attente → bandeau ROUGE [cls=' + a.att.cls + ']', /\brouge\b/.test(a.att.cls) && /1 correction/.test(a.att.txt));
    ok('⛔ A2 validé, rien en attente → bandeau VERT [cls=' + a.val.cls + ']', /\bvert\b/.test(a.val.cls) && /Validée par CHEF_A/.test(a.val.txt));
    ok('⛔ A3 relecture ouverte, rien en attente → BLEU, jamais un faux rouge « 0 » [cls=' + a.rien.cls + ']',
      /\bbleu\b/.test(a.rien.cls) && !/\brouge\b/.test(a.rien.cls) && !/0 correction/.test(a.rien.txt));

    // ── B : barre du chef collée en haut, aux deux largeurs ──
    await page.goto('http://127.0.0.1:' + port + '/sequencier.html');
    await page.waitForSelector('#bar', { state: 'attached', timeout: 8000 });
    const mesure = async (w) => {
      await page.setViewportSize({ width: w, height: 760 });
      return await page.evaluate(() => {
        const bar = document.getElementById('bar');
        bar.style.setProperty('display', 'flex', 'important');     // visible (charger() le cache sur erreur réseau)
        if (!document.getElementById('spacer')) { const s = document.createElement('div'); s.id = 'spacer'; s.style.height = '2000px'; document.body.appendChild(s); }
        window.scrollTo(0, 500);
        const pos = getComputedStyle(bar).position, top = Math.round(bar.getBoundingClientRect().top), first = document.body.firstElementChild === bar;
        return { pos, top, first };
      });
    };
    const b390 = await mesure(390), b1200 = await mesure(1200);
    ok('⛔ B1 barre collée en haut à 390px [pos=' + b390.pos + ' top=' + b390.top + ' first=' + b390.first + ']', b390.pos === 'sticky' && b390.top === 0 && b390.first);
    ok('⛔ B2 barre collée en haut sur ordinateur 1200px [pos=' + b1200.pos + ' top=' + b1200.top + ']', b1200.pos === 'sticky' && b1200.top === 0);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await ctx.close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

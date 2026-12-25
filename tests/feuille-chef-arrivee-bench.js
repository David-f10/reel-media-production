'use strict';
// Banc NAVIGATEUR — la PAGE DU CHEF (sequencier.html) : lien générique → « Qui es-tu ? » à l'arrivée → le choix
// signe les écritures. Complément navigateur de feuille-chef-page (qui prouve la garde serveur).
//   #1 ⛔ à l'ouverture, l'écran « Qui es-tu ? » propose les chefs du jeton (Thierry, Camille) en boutons
//   #2 ⛔ choisir « Thierry » → « en tant que Thierry », et une validation PART avec prenom=Thierry (le choix, pas le jeton)
// On sert le dépôt et on MOQUE le réseau de la fonction (le serveur est couvert par le banc node).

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
// jeton factice : payload base64url { i:<id> } — la page ne lit que l'id ; la signature est moquée (pas de serveur réel).
const ID = 'deadbeefdeadbeefdeadbeefdeadbeef';
const TOK = Buffer.from(JSON.stringify({ i: ID })).toString('base64url') + '.sig';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 760, height: 900 } })).newPage();
  try {
    // MOQUE le réseau de la fonction : lire → doc v2 + chefs ; journal/valide → capture le corps.
    await page.addInitScript(() => {
      window.confirm = () => true; window.alert = () => {}; window.__posts = [];
      const vrai = window.fetch;
      window.fetch = (url, opt) => {
        const u = String(url);
        if (u.indexOf('action=lire') >= 0) {
          return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true,
            feuille: { version: 2, blocks: [{ id: 'b0', type: 'p', runs: [{ t: 'le texte' }] }], news: [{ texte: 'le texte', elements: [] }] },
            journal: [], chefs: ['Thierry', 'Camille'] }) });
        }
        if (opt && opt.method === 'POST') {
          let b = {}; try { b = JSON.parse(opt.body || '{}'); } catch (e) {}
          window.__posts.push({ url: u, body: b });
          return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, entree: { id: 'x', type: b.type || 'valide', prenom: b.prenom } }) });
        }
        return vrai(url, opt);
      };
    });
    await page.goto('http://127.0.0.1:' + port + '/sequencier.html?t=' + TOK);
    await page.waitForSelector('#qui-ov', { timeout: 8000 });

    const boutons = await page.$$eval('#qui-ov button[data-chef]', (bs) => bs.map(b => b.dataset.chef));
    ok('⛔ #1 « Qui es-tu ? » propose les chefs du jeton en boutons [' + boutons.join(',') + ']',
      boutons.length === 2 && boutons.indexOf('Thierry') >= 0 && boutons.indexOf('Camille') >= 0);

    await page.click('#qui-ov button[data-chef="Thierry"]');
    await page.waitForTimeout(50);
    const qui = await page.textContent('#qui');
    await page.evaluate(() => valider());
    await page.waitForTimeout(80);
    const posts = await page.evaluate(() => window.__posts);
    const val = posts.find(p => p.url.indexOf('action=valide') >= 0);
    ok('⛔ #2 choix « Thierry » → « ' + qui + ' », validation signée par le CHOIX [prenom=' + (val && val.body && val.body.prenom) + ']',
      /en tant que Thierry/.test(qui || '') && !!val && val.body.prenom === 'Thierry');

    // #3 — DÉFAUT MOBILE : sélectionner un passage, le MÉMORISER (touchend), le RÉDUIRE (iOS), puis « Barrer » →
    // la suggestion vise quand même « texte ». Sans mémoire, la sélection réduite → alerte, pas de POST.
    const r3 = await page.evaluate(async () => {
      window.__posts = [];
      const page = document.getElementById('page'); const tn = page.querySelector('p').firstChild;  // « le texte »
      const rg = document.createRange(); rg.setStart(tn, 3); rg.setEnd(tn, 8);                        // « texte »
      const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
      page.dispatchEvent(new Event('touchend', { bubbles: true }));   // mémorise
      const reduite = (getSelection().collapseToEnd(), getSelection().getRangeAt(0).collapsed);       // iOS réduit
      await suggerer('barrer');
      const j = window.__posts.find(p => p.url.indexOf('action=journal') >= 0);
      return { reduite, vise: j && j.body && j.body.vise, prenom: j && j.body && j.body.prenom };
    });
    ok('⛔ #3 mobile : « Barrer » après réduction iOS vise « texte » (sélection mémorisée) [réduite=' + r3.reduite + ' vise=' + r3.vise + ']',
      r3.reduite === true && r3.vise === 'texte' && r3.prenom === 'Thierry');

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

'use strict';
// Banc NAVIGATEUR — le picker média de la modale « Nouveau sujet ». Sert le vrai index.html et pilote ses fonctions
// réelles (openNouveau, selMedia, selFmt). Données FABRIQUÉES.
//   · préselection : à l'ouverture, activeMedia = 'Réel Média'.
//   M1 : choisir Maman Vogue → aperçu code MV (MMV…) ; repasser sur Réel → code Réel (M…). Jamais l'inverse.
//   M2 : liste clients d'une carte MV → aucun client Réel ; sur Réel → aucun client MV.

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
    await page.waitForFunction(() => typeof openNouveau === 'function' && typeof selMedia === 'function' && typeof selFmt === 'function' && document.querySelector('.fmt-grid .fmt-opt'), { timeout: 8000 });
    // Stubs : équipe/utilisateur (openNouveau lit le select chef), api/toast muets.
    await page.evaluate(() => {
      equipe = [{ nom: 'Chef', role: 'Chef', chefDefaut: true }];
      currentUser = { id: 'c', nom: 'Chef', role: 'Chef' };
      window.__t = []; toast = (m) => { window.__t.push(String(m)); };
      api = async (e) => (/\/query/.test(e) ? { results: [] } : { id: 'x' });
    });

    console.log('\n\x1b[1mPrésélection — Réel Média à l\'ouverture\x1b[0m');
    const pre = await page.evaluate(async () => { await openNouveau(); return activeMedia; });
    ok('à l\'ouverture, activeMedia = « Réel Média » [' + pre + ']', pre === 'Réel Média');

    console.log('\n\x1b[1mM1 — le média choisi gouverne le code\x1b[0m');
    const m1 = await page.evaluate(() => {
      compteurs = {};
      compteurs[cleCompteur('MAG', 'Réel Média')] = { prefixe: 'M', dernierNumero: 770 };
      compteurs[cleCompteur('MAG', 'Maman Vogue')] = { prefixe: 'MMV', dernierNumero: 0 };
      sujets = [];
      const magCell = [...document.querySelectorAll('.fmt-opt')].find(o => /selFmt\('MAG'/.test(o.getAttribute('onclick') || ''));
      const lire = () => document.getElementById('code-prev-val').textContent;
      selFmt('MAG', magCell);                 // activeMedia = Réel (reset à l'ouverture)
      const reel1 = lire();
      selMedia('Maman Vogue');                // rafraîchit l'aperçu sur la cellule active
      const mv = lire();
      selMedia('Réel Média');
      const reel2 = lire();
      return { reel1, mv, reel2 };
    });
    ok('Réel → code « M771 » [' + m1.reel1 + ']', m1.reel1 === 'M771');
    ok('⛔ M1 : Maman Vogue → code « MMV1 » (MV, jamais Réel) [' + m1.mv + ']', m1.mv === 'MMV1');
    ok('repasser sur Réel → de nouveau « M771 » [' + m1.reel2 + ']', m1.reel2 === 'M771');

    console.log('\n\x1b[1mM2 — la liste clients Brand suit le média\x1b[0m');
    const m2 = await page.evaluate(() => {
      clients = [{ id: 'r', code: 'B66', nom: 'Client Réel', média: 'Réel Média' }, { id: 'm', code: 'BMV3', nom: 'Client MV', média: 'Maman Vogue' }];
      const brandCell = [...document.querySelectorAll('.fmt-opt')].find(o => /selFmt\('Brand'/.test(o.getAttribute('onclick') || ''));
      const codes = () => [...document.querySelectorAll('#brand-client-select option')].map(o => o.textContent).join(' | ');
      selMedia('Maman Vogue'); selFmt('Brand', brandCell);
      const mv = codes();
      selMedia('Réel Média'); selFmt('Brand', brandCell);
      const reel = codes();
      return { mv, reel };
    });
    ok('⛔ M2 : carte MV → liste contient BMV3 et PAS B66 [' + m2.mv + ']', /BMV3/.test(m2.mv) && !/B66/.test(m2.mv));
    ok('carte Réel → liste contient B66 et PAS BMV3 [' + m2.reel + ']', /B66/.test(m2.reel) && !/BMV3/.test(m2.reel));

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

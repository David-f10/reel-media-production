'use strict';
// Banc NAVIGATEUR — cœur IRRÉVERSIBLE de PR 3a : la numérotation Brand est cloisonnée par média. Un client BMV
// (Maman Vogue) ne doit JAMAIS faire bouger le compteur Brand RÉEL. Sert le vrai index.html et pilote ses fonctions
// réelles (prochainNumeroBrand, nomClientDeCode, cleCompteur, rebuildMapClients). Noms de clients FABRIQUÉS.
//
// Deux natures d'assertion (⚠️ c'est un CORRECTIF de bug, pas un refactor) :
//   P. PRÉSERVE RÉEL — clients Réel seuls → numéro Brand Réel inchangé. VERT sur main ET après (anti-régression).
//   F. MORDANT — un BMV à numéro élevé ne bouge pas le compteur Réel ; un code BMV résout son client.
//      ROUGE sur main (le bug est ouvert : liste clients non filtrée, regex /^B\d+/), VERT après le filtre + la regex.
//      Si quelqu'un retire le filtre média, F casse.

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
    await page.waitForFunction(() => typeof prochainNumeroBrand === 'function' && typeof nomClientDeCode === 'function' && typeof cleCompteur === 'function' && typeof rebuildMapClients === 'function', { timeout: 8000 });

    console.log('\n\x1b[1mP. PRÉSERVE RÉEL — clients Réel seuls, numéro inchangé (vert sur main et après)\x1b[0m');
    const p = await page.evaluate(() => {
      compteurs = {}; compteurs[cleCompteur('Brand', 'Réel Média')] = { prefixe: 'B', dernierNumero: 66 };
      const cl = [{ code: 'B66', nom: 'Client Réel', média: 'Réel Média' }];
      return prochainNumeroBrand(cl, 'Réel Média');
    });
    ok('P1. clients Réel seuls (max B66) → prochainNumeroBrand(Réel) = 67', p === 67);

    console.log('\n\x1b[1mF. MORDANT — un BMV ne bouge pas le compteur Réel (rouge sur main, vert après)\x1b[0m');
    const f = await page.evaluate(() => {
      compteurs = {};
      compteurs[cleCompteur('Brand', 'Réel Média')] = { prefixe: 'B', dernierNumero: 66 };
      compteurs[cleCompteur('Brand', 'Maman Vogue')] = { prefixe: 'BMV', dernierNumero: 1 };
      // un client Réel à B66 ET un client MV à BMV99 (numéro ÉLEVÉ) dans la MÊME liste :
      const cl = [{ code: 'B66', nom: 'Client Réel', média: 'Réel Média' }, { code: 'BMV99', nom: 'Client MV', média: 'Maman Vogue' }];
      return { reel: prochainNumeroBrand(cl, 'Réel Média'), mv: prochainNumeroBrand(cl, 'Maman Vogue') };
    });
    ok('⛔ F1 MORDANT : prochainNumeroBrand(Réel) = 67, le BMV99 ne l\'a PAS fait sauter [' + f.reel + ']', f.reel === 67);
    ok('F2 : prochainNumeroBrand(MV) = 100 (BMV99 + compteur BMV), pas pollué par le Réel [' + f.mv + ']', f.mv === 100);

    console.log('\n\x1b[1mnomClientDeCode — un code BMV résout son client (rouge sur main, vert après)\x1b[0m');
    const n = await page.evaluate(() => {
      clients = [{ code: 'B54', nom: 'Client R', média: 'Réel Média' }, { code: 'BMV12', nom: 'Client MV', média: 'Maman Vogue' }];
      rebuildMapClients();
      return { mv: nomClientDeCode('BMV12A', 'Brand'), reel: nomClientDeCode('B54A', 'Brand') };
    });
    ok('⛔ F3 MORDANT : nomClientDeCode(« BMV12A ») = « Client MV » (pas vide) [' + n.mv + ']', n.mv === 'Client MV');
    ok('P2. PRÉSERVE : nomClientDeCode(« B54A ») = « Client R » (inchangé) [' + n.reel + ']', n.reel === 'Client R');

    // ── M3 : le CAS RÉEL d'aujourd'hui — colonne Média clients inexistante → TOUS les clients sont « champ absent ».
    // Ce cas n'était jamais exercé (le banc 3a donnait un média explicite partout). Un client à média ABSENT doit
    // compter côté Réel et PAS côté MV. Le mordant mord si on rend le défaut permissif : (cl.média||'Réel Média')
    // → (cl.média||média) ferait passer le 1er client Brand MV de BMV1 à BMV67.
    console.log('\n\x1b[1mM3. client à média ABSENT → compté Réel, PAS MV (colonne clients inexistante)\x1b[0m');
    const m3 = await page.evaluate(() => {
      compteurs = {};
      compteurs[cleCompteur('Brand', 'Réel Média')] = { prefixe: 'B', dernierNumero: 0 };
      compteurs[cleCompteur('Brand', 'Maman Vogue')] = { prefixe: 'BMV', dernierNumero: 0 };
      const cl = [{ code: 'B66', nom: 'Client sans clé média' }];   // AUCUNE clé « média » : le cas réel
      return { reel: prochainNumeroBrand(cl, 'Réel Média'), mv: prochainNumeroBrand(cl, 'Maman Vogue') };
    });
    ok('M3a. média absent → compté RÉEL (prochainNumeroBrand Réel = 67) [' + m3.reel + ']', m3.reel === 67);
    ok('⛔ M3b MORDANT : média absent → PAS compté MV (prochainNumeroBrand MV = 1, jamais 67) [' + m3.mv + ']', m3.mv === 1);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

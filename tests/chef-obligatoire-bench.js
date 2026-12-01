'use strict';
// Banc NAVIGATEUR — à la création d'un sujet, le journaliste DOIT désigner le chef ; l'app refuse le repli
// silencieux. Sert le VRAI index.html et pilote ses fonctions (openNouveau, createSujet, chefParDefaut).
//
//   (a) journaliste + champ chef VIDE → openNouveau ne pré-remplit rien, le sélecteur invite « Choisis le chef
//       qui suivra ce sujet », et createSujet REFUSE la création avec le message exact
//       « Il manque le chef — c'est lui qui recevra les retours et les alertes de ce sujet. » ;
//   (b) un CHEF qui crée → openNouveau le laisse pré-sélectionné sur lui-même ;
//   (c) un sujet EXISTANT sans chef → le repli « sujet?.chef || chefParDefaut() » (le filet des huit autres
//       appels, non touchés) résout encore vers le chef par défaut (Chloé).
//
// MORDANTS (prouvés à la main, cf. rapport) :
//   (a) rétablir le repli silencieux à index.html:7273 (if(!chef||!chef.trim()) chef=chefParDefaut();) → la
//       création d'un journaliste passe, plus de message → (a) tombe ;
//   (b) faire passer la branche chef de :1063 à '' (pas de présélection) → n-chef vide pour le chef → (b) tombe ;
//   (c) forcer chefParDefaut() à renvoyer '' → le repli résout vide → (c) tombe.
//
// ⛔ Aucun réseau réel : api/toast sont remplacés dans la page après chargement.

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

// Installe l'équipe (deux chefs dont Chloé par défaut), l'utilisateur, et remplace api/toast.
async function prep(page, role) {
  await page.evaluate((role) => {
    equipe = [
      { nom: 'Chloé', role: 'Chef', chefDefaut: true },
      { nom: 'Benjamin', role: 'Chef', chefDefaut: false },
      { nom: 'Jules', role: 'Monteur', chefDefaut: false }
    ];
    currentUser = role === 'chef' ? { id: 'c', nom: 'Benjamin', role: 'Chef' } : { id: 'j', nom: 'Jules', role: 'Monteur' };
    window.__toasts = []; toast = (m, t) => { window.__toasts.push(String(m)); };
    window.__api = []; api = async (endpoint, method, body) => { window.__api.push({ endpoint, method, body }); return /\/query/.test(endpoint) ? { results: [] } : { id: 'new' }; };
  }, role);
}

async function ouvrir(browser, port) {
  const page = await (await browser.newContext()).newPage();
  await page.goto('http://127.0.0.1:' + port + '/');
  await page.waitForFunction(() => typeof openNouveau === 'function' && typeof createSujet === 'function' && typeof chefParDefaut === 'function', { timeout: 8000 });
  return page;
}

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  try {
    // (b) un chef qui crée reste pré-sélectionné sur lui-même.
    console.log('\n\x1b[1m(b) un chef qui crée → pré-sélectionné sur lui-même\x1b[0m');
    let page = await ouvrir(browser, port);
    await prep(page, 'chef');
    await page.evaluate(() => openNouveau());
    const vChef = await page.evaluate(() => document.getElementById('n-chef').value);
    ok('(b) n-chef pré-sélectionné sur « Benjamin » (le chef connecté) [' + vChef + ']', vChef === 'Benjamin');
    await page.context().close();

    // (a) un journaliste doit choisir : pas de présélection, invite, et refus si vide.
    console.log('\n\x1b[1m(a) un journaliste → doit choisir le chef, sinon refus\x1b[0m');
    page = await ouvrir(browser, port);
    await prep(page, 'journaliste');
    await page.evaluate(() => openNouveau());
    const vJourn = await page.evaluate(() => document.getElementById('n-chef').value);
    const ph = await page.evaluate(() => { const o = document.querySelector('#n-chef option[value=""]'); return o ? o.textContent : ''; });
    ok('(a) aucune présélection pour le journaliste (champ vide)', vJourn === '');
    ok('(a) le sélecteur invite : « Choisis le chef qui suivra ce sujet »', ph === 'Choisis le chef qui suivra ce sujet');
    await page.evaluate(() => { document.getElementById('n-titre').value = 'Sujet test'; document.getElementById('n-chef').value = ''; });
    await page.evaluate(() => createSujet());
    const toasts = await page.evaluate(() => window.__toasts);
    const cree = await page.evaluate(() => window.__api.some((c) => (c.method === 'POST') && !/\/query/.test(c.endpoint)));
    ok('(a) création REFUSÉE (aucune page créée)', cree === false);
    ok('(a) message exact « Il manque le chef — … »', toasts.indexOf("Il manque le chef — c'est lui qui recevra les retours et les alertes de ce sujet.") !== -1);
    ok('(a) ce n\'est PAS le repli silencieux (pas le message générique « Titre, format, chef… »)', toasts.indexOf('Titre, format, chef et journaliste requis') === -1);
    await page.context().close();

    // (c) le filet des sujets déjà créés (huit autres appels, non touchés) résout encore.
    console.log('\n\x1b[1m(c) sujet existant sans chef → repli chefParDefaut() intact\x1b[0m');
    page = await ouvrir(browser, port);
    await prep(page, 'journaliste');
    const r = await page.evaluate(() => { const s = { chef: '' }; return { direct: chefParDefaut(), idiome: (s.chef || chefParDefaut()) }; });
    ok('(c) chefParDefaut() renvoie le chef par défaut (Chloé)', r.direct === 'Chloé');
    ok('(c) « sujet?.chef || chefParDefaut() » résout vers Chloé quand le sujet n\'a pas de chef', r.idiome === 'Chloé');
    await page.context().close();

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } finally {
    srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

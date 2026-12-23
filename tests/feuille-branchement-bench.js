'use strict';
// Banc NAVIGATEUR — Lot 3 : le branchement, observé DE BOUT EN BOUT via les VRAIES fonctions.
// toggleValidationSeq/createNotif sont des déclarations de fonction (liées lexicalement) : on ne peut pas les
// espionner en réécrivant window.*. On capture donc fetch (vrai global remplaçable) et on vérifie l'EFFET réel :
//   #1 (mordant) : « Je valide » → la chaîne toggleValidationSeq→_validerEditoRM écrit « Validation RM » (PATCH)
//   #2           : « Je valide » quand DÉJÀ validé → PAS de nouveau PATCH « Validation RM » (pas de dé-validation)
//   #3 (mordant) : une correction (barrer) → createNotif part avec le message « correction sur le séquencier »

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
const ID = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof feuilleSuggerer === 'function' && typeof toggleValidationSeq === 'function', { timeout: 8000 });
    const r = await page.evaluate(async (ID) => {
      const bodies = [];
      // sujets/currentUser/equipe sont des liaisons LEXICALES (pas window.*) : on mute la vraie liaison par son nom.
      sujets.length = 0; sujets.push({ id: ID, code: 'C1', titre: 'T', journaliste: 'Journo', média: 'Réel Média', validationRM: false, format: 'Réel Média', contactBrand: '' });
      currentUser = { nom: 'Chef', id: 'c1' };
      if (typeof equipe !== 'undefined' && Array.isArray(equipe)) equipe.length = 0;
      // capture TOUTES les requêtes (feuille POST, PATCH Validation RM, notif…) ; réponses neutres OK
      window.fetch = (url, opt) => { bodies.push(String((opt && opt.body) || '')); return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, results: [], entree: {}, journal: [], enRelecture: true, id: 'x' }) }); };
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; document.body.appendChild(sf);
      _feuilleEtat[ID] = { charge: true };
      _feuilleModele[ID] = { texte: 'le chat noir dort', elements: [], musique: '', decisions: {}, journal: [], enRelecture: true };
      renderFeuilleSurface(ID);
      const settle = () => new Promise(r => setTimeout(r, 60));   // laisse les fire-and-forget (toggle/notif) se résoudre
      // A : « Je valide »
      await feuilleSuggerer(ID, 'valide'); await settle();
      const patchValidA = bodies.filter(b => b.includes('Validation RM')).length;
      // B : correction « barrer » sur « chat » — sélection par GLISSEMENT sur l'aperçu (plus de textarea en relecture).
      // On place la sélection native sur le .w du mot « chat » (data-c0="3"), feuilleSuggerer lit _feSelMots.
      const prose = document.getElementById('feuille-mots-' + ID);
      const wChat = prose.querySelector('.w[data-c0="3"]');
      const range = document.createRange(); range.selectNodeContents(wChat);
      const selApi = window.getSelection(); selApi.removeAllRanges(); selApi.addRange(range);
      bodies.length = 0;
      await feuilleSuggerer(ID, 'barrer'); await settle();
      const notifCorrection = bodies.some(b => b.includes('correction sur le séquencier'));
      // C : « Je valide » alors que DÉJÀ validé → aucun nouveau PATCH Validation RM
      sujets[0].validationRM = true; bodies.length = 0;
      await feuilleSuggerer(ID, 'valide'); await settle();
      const patchValidC = bodies.filter(b => b.includes('Validation RM')).length;
      return { patchValidA, notifCorrection, patchValidC };
    }, ID);
    ok('⛔ #1 « Je valide » → écrit « Validation RM » (chaîne toggleValidationSeq→_validerEditoRM) [' + r.patchValidA + ']', r.patchValidA >= 1);
    ok('#2 « Je valide » déjà validé → aucun nouveau PATCH Validation RM [' + r.patchValidC + ']', r.patchValidC === 0);
    ok('⛔ #3 correction → push existant (createNotif part avec le message de correction) [' + r.notifCorrection + ']', r.notifCorrection === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

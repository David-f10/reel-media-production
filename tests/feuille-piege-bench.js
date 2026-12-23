'use strict';
// Banc NAVIGATEUR — Lot 5, LE PIÈGE (demande David) : quand la zone de saisie n'est plus affichée en permanence,
// le texte ENREGISTRÉ ne doit JAMAIS venir d'une saisie masquée ou périmée, quel que soit l'ordre des bascules.
// Même famille que le défaut de perte de données du lot 1a. La garde : toute lecture de la textarea est conditionnée
// à _feEdition (on ne lit la saisie QUE pendant l'édition).
//
//   #1 (mordant) : hors édition, une textarea PÉRIMÉE qui traîne (value='PERIME') n'écrase pas M.texte à la sauvegarde
//   #2 : éditer → blur COMMITe dans le modèle ET retire la textarea du DOM ; une périmée réinjectée n'écrase rien
//
// Reproduction de la régression (voir rapport) : retirer la garde _feEdition dans feuilleSauver →
//   `const ta=_feuilleTA(id);` → la textarea périmée est lue → saved='PERIME' → #1 rouge.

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
const ID = 'cccccccccccccccccccccccccccccccc';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof feuilleSauver === 'function' && typeof feuilleModifierTexte === 'function', { timeout: 8000 });
    const r = await page.evaluate(async (ID) => {
      const puts = [];
      window.fetch = (url, opt) => { if (opt && opt.method === 'PUT') puts.push(String(opt.body || '')); return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) }); };
      const texteDuDernierPut = () => { try { return JSON.parse(puts[puts.length - 1]).feuille.news[0].texte; } catch (e) { return null; } };

      // ── #1 : hors édition, une textarea PÉRIMÉE qui traîne ne doit pas être lue ──
      _feuilleEtat[ID] = { charge: true, dernier: 'INIT' };
      _feuilleModele[ID] = { texte: 'VRAI', elements: [], musique: '', decisions: {}, journal: [], enRelecture: false };
      _feEdition[ID] = false;
      const stale = document.createElement('textarea'); stale.id = 'feuille-ta-' + ID; stale.value = 'PERIME'; stale.style.display = 'none'; document.body.appendChild(stale);
      await feuilleSauver(ID);
      const t1 = texteDuDernierPut();
      stale.remove();

      // ── #2 : éditer → blur commit + textarea retirée ; une périmée réinjectée n'écrase rien ──
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; document.body.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID].dernier = 'INIT2';
      feuilleModifierTexte(ID);                               // entre en édition → textarea rendue
      const taEdit = document.getElementById('feuille-ta-' + ID); taEdit.value = 'NOUVEAU';
      feuilleTexteEdit(ID);                                   // blur : commit dans le modèle + sortie d'édition + re-rendu
      const modeleApres = _feuilleModele[ID].texte;
      const saisieRetiree = !document.querySelector('#feuille-surface-' + ID + ' .ff-ta');
      const stale2 = document.createElement('textarea'); stale2.id = 'feuille-ta-' + ID; stale2.value = 'PERIME2'; stale2.style.display = 'none'; document.body.appendChild(stale2);
      _feuilleEtat[ID].dernier = 'INIT3';
      await feuilleSauver(ID);
      const t2 = texteDuDernierPut();
      return { t1, modeleApres, saisieRetiree, t2 };
    }, ID);
    ok('⛔ #1 hors édition : saisie périmée IGNORÉE → le texte enregistré est le modèle « VRAI » [' + r.t1 + ']', r.t1 === 'VRAI');
    ok('#2 éditer → blur COMMITe dans le modèle (« NOUVEAU ») et retire la saisie du DOM [modèle=' + r.modeleApres + ' retirée=' + r.saisieRetiree + ']', r.modeleApres === 'NOUVEAU' && r.saisieRetiree === true);
    ok('⛔ #2 après l\'édition, une saisie périmée réinjectée n\'écrase pas : enregistré = « NOUVEAU » [' + r.t2 + ']', r.t2 === 'NOUVEAU');
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

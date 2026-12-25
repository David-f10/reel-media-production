'use strict';
// Banc NAVIGATEUR — LE PIÈGE (demande David) : le texte ENREGISTRÉ ne doit JAMAIS venir d'une saisie périmée.
// Lot 8a : UNE seule surface, toujours affichée. En relecture elle est READONLY : son contenu peut être périmé
// (le chef accepte une correction → M.texte change avant le re-rendu). La garde : on ne lit la textarea QUE hors
// relecture (!_feVerrou) ; en relecture M.texte fait foi.
//
//   #1 (mordant) : en RELECTURE, une textarea périmée (value='PERIME') n'écrase pas M.texte à la sauvegarde
//   #2 : en ÉCRITURE, la textarea unique EST l'éditeur → ce qu'on tape est bien enregistré
//
// Reproduction de la régression : retirer la garde !_feVerrou dans feuilleSauver → en relecture la textarea
//   périmée est lue → saved='PERIME' → #1 rouge.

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
    await page.waitForFunction(() => typeof feuilleSauver === 'function' && typeof feuilleEditInput === 'function', { timeout: 8000 });
    const r = await page.evaluate(async (ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee ; la bascule rend riche par defaut
      
      const puts = [];
      window.fetch = (url, opt) => { if (opt && opt.method === 'PUT') puts.push(String(opt.body || '')); return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) }); };
      const texteDuDernierPut = () => { try { return JSON.parse(puts[puts.length - 1]).feuille.news[0].texte; } catch (e) { return null; } };

      // ── #1 : en RELECTURE (verrou), une textarea périmée ne doit pas être lue ──
      _feuilleEtat[ID] = { charge: true, dernier: 'INIT' };
      _feuilleModele[ID] = { texte: 'VRAI', elements: [], musique: '', decisions: {}, journal: [], enRelecture: true };  // verrou
      const stale = document.createElement('textarea'); stale.id = 'feuille-ta-' + ID; stale.value = 'PERIME'; stale.readOnly = true; stale.style.display = 'none'; document.body.appendChild(stale);
      await feuilleSauver(ID);
      const t1 = texteDuDernierPut();
      stale.remove();

      // ── #2 : en ÉCRITURE, la textarea unique EST l'éditeur ──
      _feuilleModele[ID].enRelecture = false;
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; document.body.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      renderFeuilleSurface(ID);
      _feuilleEtat[ID].dernier = 'INIT2';
      const ta = document.getElementById('feuille-ta-' + ID); ta.value = 'NOUVEAU'; feuilleEditInput(ta, ID);
      const modeleApres = _feuilleModele[ID].texte;
      await feuilleSauver(ID);
      const t2 = texteDuDernierPut();
      return { t1, modeleApres, t2 };
    }, ID);
    ok('⛔ #1 en relecture : textarea périmée IGNORÉE → le texte enregistré est le modèle « VRAI » [' + r.t1 + ']', r.t1 === 'VRAI');
    ok('#2 écriture : la textarea unique est l\'éditeur → M.texte = « NOUVEAU » [' + r.modeleApres + ']', r.modeleApres === 'NOUVEAU');
    ok('⛔ #2 écriture : ce qu\'on tape est bien enregistré [' + r.t2 + ']', r.t2 === 'NOUVEAU');
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

'use strict';
// Banc NAVIGATEUR — DÉFAUT MOBILE : iOS réduit la sélection quand on touche un bouton. Les bancs « souris » ne le
// voyaient pas. Ici on REPRODUIT iOS : on pose la sélection, on la MÉMORISE (comme un mouseup/touchend), puis on la
// RÉDUIT à zéro (collapse, ce que fait iOS au tap), PUIS on agit. Le passage visé doit rester le bon.
//   #1 ⛔ journaliste : poser un élément après réduction vise quand même « maire » (surface riche, feRichePoser)
//   #2 ⛔ chef : suggérer « barrer » après réduction envoie quand même vise=« maire » (feuilleSuggerer)
// Sans la mémoire de sélection, la sélection réduite → rien n'est posé / payload vide → ROUGE.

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
const ID = 'mobilemobilemobilemobilemobile00';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 760 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof renderFeuilleSurface === 'function' && typeof feRichePoser === 'function', { timeout: 8000 });
    const r = await page.evaluate((ID) => {
      const out = {};
      window.__FEUILLE_RICHE__ = true;
      const win = document.createElement('div'); win.className = 'ff-win'; win.id = 'feuille-fenetre'; document.body.appendChild(win);
      const sf = document.createElement('div'); sf.id = 'feuille-surface-' + ID; win.appendChild(sf);
      const stt = document.createElement('div'); stt.id = 'feuille-stat-' + ID; document.body.appendChild(stt);
      _feuilleEtat[ID] = { charge: true };
      _feuilleModele[ID] = { texte: 'le maire inaugure la salle', musique: '', decisions: {}, journal: [], enRelecture: false, elements: [] };
      _feuilleBlocs[ID] = [{ id: 'b0', type: 'p', runs: [{ t: 'le maire inaugure la salle' }] }];
      renderFeuilleSurface(ID);

      // sélectionne « maire » (chars 3..8) dans la surface riche
      function selMaire() {
        const ed = document.getElementById('feuille-rich-' + ID);
        const tn = ed.querySelector('p').firstChild;        // nœud texte unique
        const rg = document.createRange(); rg.setStart(tn, 3); rg.setEnd(tn, 8);
        const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
        return ed;
      }
      const mots = (M) => M.texte.split(' ');

      // ── #1 journaliste : poser un élément ──
      const ed = selMaire();
      ed.dispatchEvent(new Event('mouseup', { bubbles: true }));   // capture (comme un vrai relâchement)
      getSelection().collapseToEnd();                              // iOS RÉDUIT au tap du bouton
      out.selReduite1 = getSelection().getRangeAt(0).collapsed;
      feRichePoser(ID, 'Photo');
      const M1 = _feuilleModele[ID];
      out.nbEls = (M1.elements || []).length;
      out.elVise = out.nbEls ? mots(M1)[M1.elements[0].debut] : '';

      // ── #2 chef : suggérer « barrer » (on capture le payload du POST) ──
      _feuilleModele[ID].elements = [];
      window.__payload = null;
      window.fetch = (u, opt) => { if (String(u).indexOf('action=journal') >= 0 && opt && opt.body) { try { window.__payload = JSON.parse(opt.body); } catch (e) {} }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) }); };
      selMaire();
      document.getElementById('feuille-rich-' + ID).dispatchEvent(new Event('touchend', { bubbles: true }));  // capture (mobile)
      getSelection().collapseToEnd();                              // iOS RÉDUIT
      out.selReduite2 = getSelection().getRangeAt(0).collapsed;
      return feuilleSuggerer(ID, 'barrer').then(() => { out.payloadVise = window.__payload && window.__payload.vise; return out; });
    }, ID);

    ok('⛔ #1 journaliste : élément posé après réduction iOS vise « maire » [réduite=' + r.selReduite1 + ' n=' + r.nbEls + ' vise=' + r.elVise + ']', r.selReduite1 === true && r.nbEls === 1 && r.elVise === 'maire');
    ok('⛔ #2 chef : « barrer » après réduction iOS envoie vise=« maire » [réduite=' + r.selReduite2 + ' vise=' + r.payloadVise + ']', r.selReduite2 === true && r.payloadVise === 'maire');
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

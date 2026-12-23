'use strict';
// Banc NAVIGATEUR — Lot 6b : l'INTÉGRATION FICHE du séquencier.
//   #1 (mordant) : feuilleFicheEtat lit la feuille en UN SEUL GET, JAMAIS ?journal=1.
//   #2           : feuille avec texte → carte d'état (« Séquencier écrit », « N mots · ~durée · N éléments », Ouvrir) ;
//                  feuille vide → le bouton reste.
//   #3           : états Notion — seqValide → « Séquencier validé » ; seqRelecture → « En relecture par les chefs ».
//   #4 (mordant) : écrire (autoStatut 'Feuille ecrite') avance le statut à « Séquencier en cours » SANS notif chef ;
//                  contrôle : 'Lien sequencier' notifie bien (la notif existe, elle est juste réservée au lien).
//   #5           : _feSetRelecture coche la case Notion « Séquencier en relecture » + pose s.seqRelecture.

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
const ID = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee1';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof feuilleFicheEtat === 'function' && typeof autoStatut === 'function' && typeof _feSetRelecture === 'function', { timeout: 8000 });
    const r = await page.evaluate(async (ID) => {
      const out = {}, calls = [];
      let feuilleRep = { ok: true, feuille: { musique: '', decisions: {}, news: [{ texte: 'un deux trois quatre cinq six', elements: [{ cle: 'e1' }, { cle: 'e2' }] }] } };
      window.fetch = (url, opt) => {
        const u = String(url); calls.push({ url: u, method: (opt && opt.method) || 'GET', body: String((opt && opt.body) || '') });
        if (u.includes('/.netlify/functions/feuille')) return Promise.resolve({ ok: true, status: 200, json: async () => feuilleRep });
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, results: [], id: 'x' }) });
      };
      const settle = () => new Promise(r => setTimeout(r, 60));
      sujets.length = 0;
      sujets.push({ id: ID, code: 'SEQ-1', titre: 'T', chef: 'ChefX', statut: 'Brief / Idée', seqValide: false, seqRelecture: false, média: 'Réel Média', format: 'Réel Média' });
      currentUser = { nom: 'Journo', id: 'j1' };
      if (typeof equipe !== 'undefined' && Array.isArray(equipe)) equipe.length = 0;
      const S = () => sujets.find(x => x.id === ID);

      // ── #1 + #2 : lecture (1 get, jamais journal) + carte « écrit » ──
      const wrap = document.createElement('div'); wrap.id = 'feuille-fiche-' + ID; document.body.appendChild(wrap);
      wrap.innerHTML = '<button id="btn-def">bouton</button>';
      calls.length = 0;
      await feuilleFicheEtat(ID);
      const feGets = calls.filter(c => c.url.includes('/.netlify/functions/feuille'));
      out.unSeulGet = feGets.length === 1;
      out.jamaisJournal = !feGets.some(c => /journal=1/.test(c.url));
      out.carteEcrit = /Séquencier écrit dans HAVANA/.test(wrap.innerHTML) && /mots/.test(wrap.innerHTML) && /~/.test(wrap.innerHTML) && /6 mots/.test(wrap.innerHTML) && /2 éléments/.test(wrap.innerHTML) && /Ouvrir/.test(wrap.innerHTML);

      // feuille VIDE → le bouton reste
      feuilleRep = { ok: true, feuille: { musique: '', decisions: {}, news: [{ texte: '', elements: [] }] } };
      wrap.innerHTML = '<button id="btn-def">bouton</button>';
      await feuilleFicheEtat(ID);
      out.videGardeBouton = !!document.getElementById('btn-def');

      // ── #3 : états Notion ──
      feuilleRep = { ok: true, feuille: { musique: '', decisions: {}, news: [{ texte: 'a b c', elements: [] }] } };
      S().seqValide = true; S().seqRelecture = false; await feuilleFicheEtat(ID);
      out.etatValide = /Séquencier validé/.test(wrap.innerHTML);
      S().seqValide = false; S().seqRelecture = true; await feuilleFicheEtat(ID);
      out.etatRelecture = /En relecture par les chefs/.test(wrap.innerHTML);
      S().seqRelecture = false;

      // ── #4 : écrire avance le statut SANS notif ; le lien, lui, notifie ──
      S().statut = 'Brief / Idée';
      let b = calls.length; try { await autoStatut(ID, 'Feuille ecrite', true); } catch (e) {} await settle();
      let a = calls.slice(b);
      out.statutAvance = a.some(c => /Séquencier en cours/.test(c.body));
      out.pasDeNotif = !a.some(c => /a déposé le séquencier/.test(c.body));
      S().statut = 'Brief / Idée';
      b = calls.length; try { await autoStatut(ID, 'Lien sequencier', 'http://x'); } catch (e) {} await settle();
      out.lienNotifie = calls.slice(b).some(c => /a déposé le séquencier/.test(c.body));

      // ── #5 : _feSetRelecture coche la case Notion + pose le flag ──
      S().seqRelecture = false;
      b = calls.length; try { await _feSetRelecture(ID, true); } catch (e) {} await settle();
      const patch = calls.slice(b).find(c => c.method === 'PATCH' && /Séquencier en relecture/.test(c.body));
      out.relecturePatch = !!patch && /checkbox":true/.test((patch.body || '').replace(/\s/g, ''));
      out.sFlag = S().seqRelecture === true;
      return out;
    }, ID);

    ok('⛔ #1 feuilleFicheEtat : UN SEUL GET, JAMAIS ?journal=1 [get=' + r.unSeulGet + ' noJournal=' + r.jamaisJournal + ']', r.unSeulGet === true && r.jamaisJournal === true);
    ok('#2 feuille avec texte → carte (« écrit » + « 6 mots · ~durée · 2 éléments » + Ouvrir)', r.carteEcrit === true);
    ok('#2 feuille vide → le bouton reste', r.videGardeBouton === true);
    ok('#3 états : seqValide → « validé », seqRelecture → « en relecture »', r.etatValide === true && r.etatRelecture === true);
    ok('⛔ #4 écrire avance le statut « Séquencier en cours » SANS notif chef [avance=' + r.statutAvance + ' pasNotif=' + r.pasDeNotif + ']', r.statutAvance === true && r.pasDeNotif === true);
    ok('#4 contrôle : le lien Google Doc, lui, notifie bien', r.lienNotifie === true);
    ok('#5 _feSetRelecture coche « Séquencier en relecture » (Notion) + pose s.seqRelecture', r.relecturePatch === true && r.sFlag === true);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

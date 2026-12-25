'use strict';
// Banc NAVIGATEUR — PARTAGE du séquencier : le bon chef + un panneau + la notif seulement sur « Copier et prévenir ».
//   #1 ⛔ le chef visé = s.chef (Chef responsable de la fiche), PAS chefParDefaut() (différent)
//   #2 ⛔ ouvrir le panneau n'envoie AUCUNE notification ; « Copier et prévenir » la déclenche vers s.chef
//   #3 ⛔ le panneau montre le lien EN CLAIR + l'expiration 7 jours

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
const ID = 'partagepartagepartagepartage0000';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof copierLienSequencier === 'function', { timeout: 8000 });
    const r = await page.evaluate(async (ID) => {
      const out = {};
      // équipe : Benjamin est chef DÉFAUT, Thierry non. La fiche désigne Thierry (Chef responsable).
      equipe.length = 0; equipe.push({ nom: 'Benjamin', role: 'Chef', chefDefaut: true }, { nom: 'Thierry', role: 'Chef', chefDefaut: false });
      sujets.length = 0; sujets.push({ id: ID, code: 'SEQ-9', titre: 'Sujet', média: 'Réel Média', chef: 'Thierry' });
      currentUser = { nom: 'Jo', id: 'j1' };
      window.fetch = () => Promise.resolve({ ok: true, json: async () => ({ ok: true, t: 'eyJpIjoieCJ9.sig' }) });   // review-sign mocké
      window.__notifs = [];
      createNotif = (type, sujetId, code, titre, dest, auteur, msg) => { window.__notifs.push({ dest, msg }); return Promise.resolve(false); };
      avecLotNotifs = async (fn) => { await fn(); };
      loadNotifs = () => {}; toast = () => {};

      await copierLienSequencier(ID);              // doit ouvrir le panneau pour Thierry (s.chef), pas Benjamin
      const panel = document.getElementById('feuille-partage');
      out.panelOuvert = !!panel;
      out.cibleThierry = !!panel && /Thierry/.test(panel.textContent) && !/Benjamin/.test(panel.textContent);
      out.responsable = !!panel && /chef responsable de ce sujet/.test(panel.textContent);
      const lienInput = panel && panel.querySelector('#feuille-partage-lien');
      out.lienClair = !!lienInput && /sequencier\.html\?/.test(lienInput.value);
      out.expiration = !!panel && /Expire dans 7 jours/.test(panel.textContent) && /lire/.test(panel.textContent) && /valider/.test(panel.textContent);
      out.notifsAvant = window.__notifs.length;     // ⛔ 0 à l'ouverture

      // clic « Copier et prévenir Thierry »
      const btn = [...panel.querySelectorAll('button')].find(b => b.dataset.prevenir);
      btn.click(); await new Promise(r => setTimeout(r, 40));
      out.notifsApres = window.__notifs.length;
      out.notifVersThierry = window.__notifs.length === 1 && window.__notifs[0].dest === 'Thierry';
      out.panelFerme = !document.getElementById('feuille-partage');
      return out;
    }, ID);

    ok('⛔ #1 le chef visé = s.chef (Thierry), pas chefParDefaut (Benjamin) [cible=' + r.cibleThierry + ' responsable=' + r.responsable + ']', r.panelOuvert && r.cibleThierry && r.responsable);
    ok('⛔ #2 ouvrir le panneau = 0 notif ; « Copier et prévenir » → 1 notif vers Thierry [avant=' + r.notifsAvant + ' après=' + r.notifsApres + ' vers=' + r.notifVersThierry + ' fermé=' + r.panelFerme + ']',
      r.notifsAvant === 0 && r.notifsApres === 1 && r.notifVersThierry && r.panelFerme);
    ok('⛔ #3 le panneau montre le lien en clair + expiration 7 jours + ce que le chef pourra faire [lien=' + r.lienClair + ' exp=' + r.expiration + ']', r.lienClair && r.expiration);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

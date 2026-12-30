'use strict';
// Banc NAVIGATEUR — FLUX UNIQUE d'envoi en relecture (lot flux-1a). « Envoyer en relecture » (feuille) fait tout d'un
// geste ; « Copier le lien » (carte) copie seul. Plus de panneau Copier/prévenir.
//   #1 ⛔ destinataire = chef de la FICHE (s.chef), prioritaire sur le chef par défaut
//   #2 ⛔ repli sur le chef par défaut quand la fiche n'a pas de chef
//   #3 ⛔ aucun chef → on N'OUVRE PAS la relecture, zéro notif, message à l'écran
//   #4 ⛔ jamais de notification à soi-même (chef == utilisateur) — mais la relecture s'ouvre quand même
//   #5 ⛔ UNE seule notif par ouverture, même au reclic (deux clics concurrents + un reclic → 1)
//   #6 ⛔ « Copier le lien » refuse hors relecture (message, rien copié) et copie pendant la relecture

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
    await page.waitForFunction(() => typeof feuilleEnvoyer === 'function' && typeof copierLienCarte === 'function', { timeout: 8000 });
    const r = await page.evaluate(async (ID) => {
      const out = {};
      // stubs réseau / rendu — on isole feuilleEnvoyer du serveur
      window.fetch = () => Promise.resolve({ ok: true, json: async () => ({ ok: true, t: 'tok.sig' }) });
      window.__notifs = []; window.__clip = null; window.__stat = ''; window.__toast = null;
      createNotif = (t, sid, code, titre, dest) => { window.__notifs.push(dest); return Promise.resolve(false); };
      avecLotNotifs = async (fn) => { await fn(); };
      loadNotifs = () => {}; toast = (m, k) => { window.__toast = { m, k }; };
      api = async () => ({}); upd = async () => {}; renderCards = () => {};
      renderFeuilleSurface = () => {}; feuilleChargerJournal = async () => {};
      _feuilleStat = (id, msg) => { window.__stat = msg; };
      try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async v => { window.__clip = v; } }, configurable: true }); } catch (e) {}
      currentUser = { nom: 'AUTEUR_T', id: 'a1' };
      const freshEtat = () => { _feuilleEtat[ID] = { charge: true }; };
      const reset = (over) => { sujets.length = 0; sujets.push(Object.assign({ id: ID, code: 'SEQ-1', titre: 'S', média: 'Réel Média', chef: 'CHEF_FICHE', statut: 'Séquencier en cours', seqRelecture: false, _envoiRel: false }, over || {})); freshEtat(); window.__notifs = []; window.__clip = null; window.__stat = ''; window.__toast = null; };

      // #1 — chef de la fiche prioritaire sur le défaut
      equipe.length = 0; equipe.push({ nom: 'CHEF_DEFAUT', role: 'Chef', chefDefaut: true }, { nom: 'CHEF_FICHE', role: 'Chef', chefDefaut: false });
      reset({ chef: 'CHEF_FICHE' });
      await feuilleEnvoyer(ID);
      out.s1_dest = window.__notifs.slice(); out.s1_ouvert = sujets[0].seqRelecture; out.s1_clip = /sequencier\.html\?/.test(window.__clip || '');

      // #2 — repli sur le chef par défaut
      reset({ chef: '' });
      await feuilleEnvoyer(ID);
      out.s2_dest = window.__notifs.slice();

      // #3 — aucun chef → pas d'ouverture, 0 notif, message
      equipe.length = 0; reset({ chef: '' });
      await feuilleEnvoyer(ID);
      out.s3_notifs = window.__notifs.length; out.s3_ouvert = sujets[0].seqRelecture; out.s3_msg = /[Aa]ucun chef/.test(window.__stat);

      // #4 — jamais soi-même (ouvre quand même)
      equipe.length = 0; equipe.push({ nom: 'AUTEUR_T', role: 'Chef', chefDefaut: true });
      reset({ chef: 'AUTEUR_T' });
      await feuilleEnvoyer(ID);
      out.s4_notifs = window.__notifs.length; out.s4_ouvert = sujets[0].seqRelecture;

      // #5 — une notif par ouverture même au reclic
      equipe.length = 0; equipe.push({ nom: 'CHEF_DEFAUT', role: 'Chef', chefDefaut: true });
      reset({ chef: 'CHEF_FICHE' });
      await Promise.all([feuilleEnvoyer(ID), feuilleEnvoyer(ID)]);   // deux clics concurrents
      await feuilleEnvoyer(ID);                                      // reclic séquentiel (déjà ouvert)
      out.s5_notifs = window.__notifs.length; out.s5_dest = window.__notifs.slice();

      // #6 — « Copier le lien » : refuse hors relecture, copie en relecture
      reset({ seqRelecture: false });
      await copierLienCarte(ID);
      out.s6_hors_clip = window.__clip; out.s6_hors_err = !!(window.__toast && window.__toast.k === 'err');
      sujets[0].seqRelecture = true; window.__clip = null;
      await copierLienCarte(ID);
      out.s6_en_clip = /sequencier\.html\?/.test(window.__clip || '');
      return out;
    }, ID);

    ok('⛔ #1 destinataire = chef de la fiche (CHEF_FICHE), pas le défaut [dest=' + JSON.stringify(r.s1_dest) + ' ouvert=' + r.s1_ouvert + ' lien=' + r.s1_clip + ']',
      JSON.stringify(r.s1_dest) === JSON.stringify(['CHEF_FICHE']) && r.s1_ouvert === true && r.s1_clip === true);
    ok('⛔ #2 repli sur le chef par défaut (CHEF_DEFAUT) [dest=' + JSON.stringify(r.s2_dest) + ']',
      JSON.stringify(r.s2_dest) === JSON.stringify(['CHEF_DEFAUT']));
    ok('⛔ #3 aucun chef → pas d\'ouverture, 0 notif, message [notifs=' + r.s3_notifs + ' ouvert=' + r.s3_ouvert + ' msg=' + r.s3_msg + ']',
      r.s3_notifs === 0 && r.s3_ouvert === false && r.s3_msg === true);
    ok('⛔ #4 jamais soi-même, mais la relecture s\'ouvre [notifs=' + r.s4_notifs + ' ouvert=' + r.s4_ouvert + ']',
      r.s4_notifs === 0 && r.s4_ouvert === true);
    ok('⛔ #5 une seule notif par ouverture même au reclic [notifs=' + r.s5_notifs + ' dest=' + JSON.stringify(r.s5_dest) + ']',
      r.s5_notifs === 1 && JSON.stringify(r.s5_dest) === JSON.stringify(['CHEF_FICHE']));
    ok('⛔ #6 « Copier le lien » refuse hors relecture, copie en relecture [horsClip=' + r.s6_hors_clip + ' horsErr=' + r.s6_hors_err + ' enClip=' + r.s6_en_clip + ']',
      r.s6_hors_clip === null && r.s6_hors_err === true && r.s6_en_clip === true);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

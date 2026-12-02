'use strict';
// Banc NAVIGATEUR — porteurs de « Reçoit toutes les notifications » (Chefs qui veulent tout voir).
// Sert le vrai index.html, remplace fetch(/notify) par un enregistreur, et pilote createNotif/avecLotNotifs.
// equipe : Chloé + Benjamin (toutesNotifs:true), Arnaud (false), Jules (journaliste). Auteur = Jules sauf mention.
//
// Prouve : couverture PAR TYPE (chaque porteur reçoit une fois, Arnaud zéro) · dédup d'une boucle (une fois) ·
//   ⛔ Défaut 1 : deux lots = deux commentaires identiques → DEUX notifs au porteur (la portée, pas une fenêtre) ·
//   ⛔ Défaut 2 : destinataire principal = auteur + porteurs → porteurs reçoivent ET createNotif renvoie false ·
//   auteur porteur → pas notifié de son propre acte.
// (Le mordant « sauter le fan-out d'un type → ce type tombe » est prouvé à la main, cf. rapport.)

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

const TYPES = ['nouveau_sujet', 'validation', 'commentaire', 'clarification', 'assignation', 'retour', 'achevement', 'v2_deposee'];

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  await page.goto('http://127.0.0.1:' + port + '/');
  await page.waitForFunction(() => typeof createNotif === 'function' && typeof avecLotNotifs === 'function' && typeof membresToutesNotifs === 'function', { timeout: 8000 });

  // Installe l'équipe, l'utilisateur, et remplace fetch(/notify) par un enregistreur (aucun réseau).
  await page.evaluate(() => {
    equipe = [
      { nom: 'Chloé', role: 'Chef', toutesNotifs: true },
      { nom: 'Benjamin', role: 'Chef', toutesNotifs: true },
      { nom: 'Arnaud', role: 'Chef', toutesNotifs: false },
      { nom: 'Jules', role: 'Journaliste', toutesNotifs: false }
    ];
    currentUser = { id: 'id-jules', nom: 'Jules', role: 'Journaliste' };
    try { localStorage.setItem('rm-code', 'x'); } catch (e) {}
    window.__notifs = [];
    const vrai = window.fetch;
    window.fetch = async (url, opts) => {
      if (String(url).indexOf('/notify') !== -1) {
        const b = JSON.parse((opts && opts.body) || '{}');
        window.__notifs.push({ type: b.type, destinataire: b.destinataire });
        return { ok: true, json: async () => ({ ok: true, notifId: 'n', pushed: 0 }) };
      }
      return vrai(url, opts);
    };
  });
  const recus = (filtre) => page.evaluate((f) => window.__notifs.filter(n => f.type ? n.type === f.type : true).filter(n => f.dest ? n.destinataire === f.dest : true).length, filtre);
  const reset = () => page.evaluate(() => { window.__notifs = []; });

  try {
    // ── Couverture par TYPE : un porteur chacun, Arnaud zéro ──────────────────────────────────────────────
    console.log('\n\x1b[1mCouverture par type — Chloé + Benjamin une fois, Arnaud jamais\x1b[0m');
    for (const t of TYPES) {
      await reset();
      await page.evaluate(async (t) => { await avecLotNotifs(async () => { await createNotif(t, 'S_' + t, 'C', 'T', 'Paul', 'Jules', 'msg ' + t); }); }, t);
      const chloe = await recus({ type: t, dest: 'Chloé' }), benj = await recus({ type: t, dest: 'Benjamin' }), arn = await recus({ type: t, dest: 'Arnaud' }), paul = await recus({ type: t, dest: 'Paul' });
      ok('[' + t + '] Chloé 1 · Benjamin 1 · Arnaud 0 · destinataire principal 1  (' + chloe + '/' + benj + '/' + arn + '/' + paul + ')', chloe === 1 && benj === 1 && arn === 0 && paul === 1);
    }

    // ── Dédup d'une boucle : un lot, 3 destinataires, même signature → porteur UNE fois ──────────────────
    console.log('\n\x1b[1mDédup — une boucle multi-destinataires ne notifie le porteur qu\'une fois\x1b[0m');
    await reset();
    await page.evaluate(async () => { await avecLotNotifs(async () => { for (const d of ['Paul', 'Marie', 'Luc']) await createNotif('commentaire', 'S_loop', 'C', 'T', d, 'Jules', 'Jules a commenté C — T'); }); });
    ok('3 destinataires dans un lot → Chloé reçoit 1 (pas 3)', (await recus({ type: 'commentaire', dest: 'Chloé' })) === 1);

    // ── ⛔ Défaut 1 : deux lots = deux commentaires IDENTIQUES → porteur DEUX fois ───────────────────────
    console.log('\n\x1b[1m⛔ Défaut 1 — deux commentaires identiques (deux lots) → porteur DEUX fois\x1b[0m');
    await reset();
    await page.evaluate(async () => { await avecLotNotifs(async () => { await createNotif('commentaire', 'S_d1', 'C', 'T', 'Paul', 'Jules', 'Jules a commenté C — T'); }); });
    await page.evaluate(async () => { await avecLotNotifs(async () => { await createNotif('commentaire', 'S_d1', 'C', 'T', 'Paul', 'Jules', 'Jules a commenté C — T'); }); });
    ok('deux lots, signature identique → Chloé reçoit 2 (la portée les sépare, pas une fenêtre)', (await recus({ type: 'commentaire', dest: 'Chloé' })) === 2);

    // ── ⛔ Défaut 2 : destinataire principal = auteur → porteurs reçoivent, retour = false ───────────────
    console.log('\n\x1b[1m⛔ Défaut 2 — destinataire principal = auteur : porteurs servis, retour inchangé (false)\x1b[0m');
    await reset();
    const retour = await page.evaluate(async () => await avecLotNotifs(async () => await createNotif('validation', 'S_d2', 'C', 'T', 'Jules', 'Jules', 'msg d2')));
    ok('porteurs reçoivent malgré le court-circuit (Chloé 1, Benjamin 1)', (await recus({ type: 'validation', dest: 'Chloé' })) === 1 && (await recus({ type: 'validation', dest: 'Benjamin' })) === 1);
    ok('createNotif renvoie EXACTEMENT le sort du destinataire principal = false', retour === false);

    // ── Auteur porteur : pas de notif de son propre acte ────────────────────────────────────────────────
    console.log('\n\x1b[1mAuteur porteur — Chloé agit → Chloé non notifiée, Benjamin oui\x1b[0m');
    await reset();
    await page.evaluate(async () => { await avecLotNotifs(async () => { await createNotif('commentaire', 'S_auteur', 'C', 'T', 'Paul', 'Chloé', 'msg'); }); });
    ok('Chloé (auteur) reçoit 0 · Benjamin (porteur) reçoit 1', (await recus({ type: 'commentaire', dest: 'Chloé' })) === 0 && (await recus({ type: 'commentaire', dest: 'Benjamin' })) === 1);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

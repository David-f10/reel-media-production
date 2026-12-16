'use strict';
// Banc NAVIGATEUR — saveLivrable notifie le chef (fiche légère : Carousel/Interne). Modèle updateVersionUrl.
//   #1 chef renseigné (≠ auteur) → UNE notif, type livrable_depose, message nomme QUEL livrable (ROUGE sur main)
//   #2 chef absent, ou chef === auteur → AUCUNE notif
//   #3 le média suit s.média (Carousel MV → Maman Vogue ; absent → Réel Média)
//   #4 même valeur redéposée → AUCUNE notif de plus (garde valeur)
//   COURSE : 2 appels AVANT que le 1er PATCH résolve (onblur + Entrée→blur) → exactement 1 notif
//   #5 (préservation) updateVersionUrl notifie toujours le chef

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
    await page.waitForFunction(() => typeof saveLivrable === 'function', { timeout: 8000 });

    // Installe les stubs comptés une fois ; renvoie les appels createNotif pour une séquence d'actions.
    const prep = () => {
      window.__notifs = [];
      window.api = async () => ({});                       // PATCH Notion : succès immédiat
      window.loadNotifs = () => {};
      window.openDetail = () => {};
      window.createNotif = async (type, sujetId, code, titre, dest, auteur, message, média) => { window.__notifs.push({ type, dest, auteur, message, média }); return true; };
      currentUser = { nom: 'Chef-Auteur', id: 'x' };
    };

    const run = (sujet, actions) => page.evaluate(async ({ prepSrc, sujet, actions }) => {
      eval('(' + prepSrc + ')()');
      sujets = [sujet];
      for (const a of actions) await saveLivrable(sujet.id, a.n, a.val);
      return window.__notifs;
    }, { prepSrc: prep.toString(), sujet, actions });

    const baseSujet = (over) => Object.assign({ id: 's1', code: 'C89', titre: 'Carrousel X', format: 'Carousel', chef: 'Camille', journaliste: 'Alex', livrable1: '', livrable2: '', média: 'Réel Média' }, over || {});

    console.log('\n\x1b[1m#1 — chef renseigné → une notif livrable_depose nommant le livrable\x1b[0m');
    const n1 = await run(baseSujet({ chef: 'Camille' }), [{ n: 2, val: 'https://x/liv2' }]);
    ok('⛔ #1 : UNE notif au chef [' + n1.length + ']', n1.length === 1 && n1[0].dest === 'Camille');
    ok('⛔ #1 : type = livrable_depose [' + (n1[0] && n1[0].type) + ']', n1[0] && n1[0].type === 'livrable_depose');
    ok('⛔ #1 : le message nomme le livrable (« le livrable 2 sur C89 ») [' + (n1[0] && n1[0].message) + ']', n1[0] && /le livrable 2 sur C89 — Carrousel X/.test(n1[0].message));

    console.log('\n\x1b[1m#2 — chef absent / chef === auteur → aucune notif\x1b[0m');
    const n2a = await run(baseSujet({ chef: '' }), [{ n: 1, val: 'https://x/a' }]);
    ok('#2 : chef absent → 0 notif [' + n2a.length + ']', n2a.length === 0);
    const n2b = await run(baseSujet({ chef: 'Chef-Auteur' }), [{ n: 1, val: 'https://x/b' }]); // chef === currentUser.nom
    ok('#2 : chef === auteur → 0 notif [' + n2b.length + ']', n2b.length === 0);

    console.log('\n\x1b[1m#3 — le média suit s.média\x1b[0m');
    const n3mv = await run(baseSujet({ média: 'Maman Vogue' }), [{ n: 1, val: 'https://x/mv' }]);
    ok('⛔ #3 : Carousel MV → notif en Maman Vogue [' + (n3mv[0] && n3mv[0].média) + ']', n3mv[0] && n3mv[0].média === 'Maman Vogue');
    const n3re = await run(baseSujet({ média: 'Réel Média' }), [{ n: 1, val: 'https://x/re' }]);
    ok('#3 : Réel → notif en Réel Média [' + (n3re[0] && n3re[0].média) + ']', n3re[0] && n3re[0].média === 'Réel Média');

    console.log('\n\x1b[1m#4 — même valeur redéposée → aucune notif de plus\x1b[0m');
    const n4 = await run(baseSujet({}), [{ n: 1, val: 'https://x/same' }, { n: 1, val: 'https://x/same' }]);
    ok('⛔ #4 : 2 dépôts même valeur → 1 seule notif [' + n4.length + ']', n4.length === 1);

    console.log('\n\x1b[1mCOURSE — 2 appels avant résolution du 1er (onblur + Entrée→blur) → exactement 1\x1b[0m');
    const race = await page.evaluate(async ({ prepSrc, sujet }) => {
      eval('(' + prepSrc + ')()');
      window.api = () => new Promise(r => setTimeout(() => r({}), 8)); // PATCH LENT → les 2 appels démarrent avant résolution
      sujets = [sujet];
      const p1 = saveLivrable(sujet.id, 1, 'https://x/race'); // onkeydown Entrée
      const p2 = saveLivrable(sujet.id, 1, 'https://x/race'); // this.blur() → onblur, AVANT que p1 ait résolu
      await Promise.all([p1, p2]);
      return window.__notifs.length;
    }, { prepSrc: prep.toString(), sujet: baseSujet({}) });
    ok('⛔ COURSE : 2 appels concurrents même valeur → exactement 1 notif [' + race + ']', race === 1);

    console.log('\n\x1b[1m#5 — préservation : updateVersionUrl notifie toujours le chef\x1b[0m');
    const v5 = await page.evaluate(async ({ prepSrc }) => {
      eval('(' + prepSrc + ')()');
      sujets = [{ id: 's9', code: 'F701', titre: 'T', format: 'Face Cam', chef: 'Camille', journaliste: 'Alex', média: 'Réel Média' }];
      try { await updateVersionUrl('v1', 's9', 'https://drive.google.com/file/d/abc123/view', 'V1', null); } catch (_) {}
      return window.__notifs.filter(x => x.dest === 'Camille' && /deposee/.test(x.type)).length;
    }, { prepSrc: prep.toString() });
    ok('#5 : updateVersionUrl → notif au chef (inchangé) [' + v5 + ']', v5 >= 1);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

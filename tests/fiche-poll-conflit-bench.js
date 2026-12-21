'use strict';
// Banc NAVIGATEUR — PR fiche-poll quota : la boucle de fiche passe de 18 s à 60 s.
// Ralentir la CADENCE ne doit RIEN changer à ce que la boucle FAIT. Sa raison d'être, c'est la
// détection de conflit : si quelqu'un d'autre modifie la fiche pendant que je la lis ou la saisis,
// fichePollTick doit toujours le signaler. Ce banc pilote le VRAI fichePollTick → le VRAI
// ficheEnEdition → le VRAI montrerConflitFiche. On ne stubbe QUE le réseau (relireSujet) et les deux
// effets terminaux (refreshDetail/toast) comme compteurs — on vérifie QUEL chemin est pris, pas la cadence.
//
//   #1 (mordant) : fiche en ÉDITION + sujet changé → montrerConflitFiche (bandeau #d-conflit visible,
//                  _conflitSignale posé, toast émis) ET refreshDetail JAMAIS appelé.
//   #2 (mordant) : fiche en LECTURE SEULE + sujet changé → refreshDetail (convergence), PAS de conflit.
//   #3 (préserv.) : rien n'a changé (relireSujet.changed=false) → aucun des deux chemins.
//
// Preuve de morsure (voir le rapport) : neutraliser la détection dans index.html — remplacer
//   « if(ficheEnEdition(id)) montrerConflitFiche(res); else refreshDetail(id); » par « refreshDetail(id); »
// fait TOMBER #1 (bandeau absent, _conflitSignale faux, refreshCount=1).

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
    await page.waitForFunction(
      () => typeof fichePollTick === 'function' && typeof ficheEnEdition === 'function' && typeof montrerConflitFiche === 'function',
      { timeout: 8000 });

    // enEdition : true  → _detailLastInteraction récent (clause < 30 s de ficheEnEdition, sans focus requis)
    //             false → interaction vieille de 40 s et aucun champ focalisé dans la fiche
    const scenario = (enEdition, changed) => page.evaluate(async (a) => {
      window.__refresh = 0; window.__toast = 0;
      window.refreshDetail = () => { window.__refresh++; };
      window.toast = () => { window.__toast++; };
      window.relireSujet = async () => a.changed
        ? { changed: true, statutAvant: 'A', statutApres: 'A' }
        : { changed: false };
      currentUser = { nom: 'A', id: 'x' };
      _derniereActivite = Date.now();          // pas inactif
      // Fiche ouverte + bandeau de conflit présent (comme dans la vraie fiche rendue).
      let ov = document.getElementById('ov-detail');
      if (!ov) { ov = document.createElement('div'); ov.id = 'ov-detail'; document.body.appendChild(ov); }
      ov.classList.add('open');
      let b = document.getElementById('d-conflit');
      if (!b) { b = document.createElement('div'); b.id = 'd-conflit'; ov.appendChild(b); }
      b.style.display = 'none';
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      _detailSujetId = 's1';
      _conflitSignale = false;
      _detailLastInteraction = a.enEdition ? Date.now() : (Date.now() - 40000);
      await fichePollTick();
      return {
        conflitVisible: b.style.display === 'block',
        conflitSignale: _conflitSignale === true,
        refresh: window.__refresh,
        toast: window.__toast,
        enEdition: ficheEnEdition('s1'),
      };
    }, { enEdition, changed });

    console.log('\n\x1b[1m#1 — fiche en ÉDITION + sujet changé → conflit signalé (jamais écrasé)\x1b[0m');
    const r1 = await scenario(true, true);
    ok('⛔ #1 : ficheEnEdition vraie [' + r1.enEdition + ']', r1.enEdition === true);
    ok('⛔ #1 : bandeau #d-conflit visible', r1.conflitVisible);
    ok('⛔ #1 : _conflitSignale posé + toast émis [toast=' + r1.toast + ']', r1.conflitSignale && r1.toast === 1);
    ok('⛔ #1 : refreshDetail JAMAIS appelé (saisie intacte) [refresh=' + r1.refresh + ']', r1.refresh === 0);

    console.log('\n\x1b[1m#2 — fiche en LECTURE SEULE + sujet changé → convergence, pas de conflit\x1b[0m');
    const r2 = await scenario(false, true);
    ok('#2 : ficheEnEdition fausse [' + r2.enEdition + ']', r2.enEdition === false);
    ok('⛔ #2 : refreshDetail appelé une fois [refresh=' + r2.refresh + ']', r2.refresh === 1);
    ok('#2 : pas de bandeau, pas de toast', !r2.conflitVisible && r2.toast === 0);

    console.log('\n\x1b[1m#3 — rien n\'a changé → aucun des deux chemins (préservation)\x1b[0m');
    const r3 = await scenario(true, false);
    ok('#3 : ni conflit ni refresh [refresh=' + r3.refresh + ', toast=' + r3.toast + ']',
      !r3.conflitVisible && !r3.conflitSignale && r3.refresh === 0 && r3.toast === 0);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

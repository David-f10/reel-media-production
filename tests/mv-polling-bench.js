'use strict';
// Banc NAVIGATEUR — LOT APPELS : suspendre le polling réseau quand personne n'est devant (quota Netlify).
// Pilote les VRAIS ticks (autoRefreshTick/fichePollTick, présents aussi sur main → #1/#2 rougissent proprement)
// et dispatche de VRAIS pointerdown pour le réveil. On stubbe le réseau (loadNotifs/apiQueryAll/relireSujet) et
// on COMPTE : on vérifie QUAND on appelle, jamais CE QU'ON FAIT de la réponse.
//
//   #1 (mordant, ROUGE sur main) : inactif ≥ 10 min → un tick ne déclenche AUCUN appel réseau.
//   #2 (mordant, ROUGE sur main) : un pointerdown après la pause → UN appel immédiat.
//   #3 (mordant, statique)        : l'intervalle des deux boucles est 120000, pas 60000 ; la fiche est à 60000 (était 18000 — PR fiche-poll quota).
//   #7 (mordant)                  : inactif → 1 pointerdown → 1 appel ; +50 pointerdown → 0 appel de plus (transition, pas par événement).
//   #4 (préservation, VERTE main) : actif + onglet visible → appels comme aujourd'hui.
//   #5 (préservation, VERTE main) : _ecrituresEnVol > 0 → le réveil ne déclenche AUCUN appel (écriture jamais interrompue).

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
    // ── #3 STATIQUE (node) : l'intervalle des deux boucles = 120000, la fiche = 18000 ──
    {
      const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
      const notifs120 = /_notifsTimer\s*=\s*setInterval\([^,]+,\s*(INTERVALLE_POLL|120000)\)/.test(src);
      const auto120 = /_autoRefreshTimer\s*=\s*setInterval\(autoRefreshTick,\s*(INTERVALLE_POLL|120000)\)/.test(src);
      const const120 = /const\s+INTERVALLE_POLL\s*=\s*120000/.test(src);
      const no60 = !/setInterval\((?:notifsTick|\(\)\s*=>\s*\{[^}]*loadNotifs[^}]*\}|autoRefreshTick),\s*60000\)/.test(src);
      const fiche60 = /setInterval\(fichePollTick,\s*60000\)/.test(src);
      ok('⛔ #3 : boucle notifs à 120 s (INTERVALLE_POLL)', notifs120);
      ok('⛔ #3 : boucle auto-refresh à 120 s (INTERVALLE_POLL)', auto120);
      ok('⛔ #3 : INTERVALLE_POLL vaut 120000, et aucune de ces deux boucles n\'est à 60000', const120 && no60);
      ok('#3 : la boucle de fiche est à 60 s (quota — PR fiche-poll)', fiche60);
    }

    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof autoRefreshTick === 'function' && typeof loadNotifs === 'function' && typeof fichePollTick === 'function', { timeout: 8000 });

    const scenario = (nom, inactifMs, ecrituresEnVol, action) => page.evaluate(async (a) => {
      // Stubs réseau comptés (loadNotifs à part = « un appel » ; net = tout appel réseau d'un tick).
      window.__net = 0; window.__nLoad = 0;
      window.loadNotifs = () => { window.__nLoad++; window.__net++; };
      window.apiQueryAll = async () => { window.__net++; return { results: [] }; };
      window.relireSujet = async () => { window.__net++; return { changed: false }; };
      window.checkAppVersion = () => {}; window.tenterReloadSilencieux = () => {};
      currentUser = { nom: 'A', id: 'x' };
      _autoRefreshBusy = false; _forceFullRefresh = false; _lastEditWatermark = new Date().toISOString(); _lastFullRefresh = Date.now();
      _ecrituresEnVol = a.ecrituresEnVol;
      // Fiche ouverte (pour fichePollTick) : overlay .open + _detailSujetId.
      let ov = document.getElementById('ov-detail'); if (!ov) { ov = document.createElement('div'); ov.id = 'ov-detail'; document.body.appendChild(ov); } ov.classList.add('open');
      _detailSujetId = 's1';
      _derniereActivite = Date.now() - a.inactifMs; // inactifMs grand = en pause
      if (a.action === 'ticks') {
        if (typeof notifsTick === 'function') notifsTick(); else if (!document.hidden && (typeof estInactif !== 'function' || !estInactif())) loadNotifs();
        await autoRefreshTick();
        await fichePollTick();
      } else if (a.action === 'pointerdown1') {
        document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        await new Promise(r => setTimeout(r, 0));
      } else if (a.action === 'pointerdown51') {
        for (let i = 0; i < 51; i++) document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        await new Promise(r => setTimeout(r, 0));
      }
      return { net: window.__net, nLoad: window.__nLoad };
    }, { inactifMs, ecrituresEnVol, action });

    console.log('\n\x1b[1m#1 — inactif ≥ 10 min → aucun appel réseau\x1b[0m');
    const r1 = await scenario('inactif', 11 * 60 * 1000, 0, 'ticks');
    ok('⛔ #1 : inactif → 0 appel réseau (notifs + auto-refresh + fiche) [net=' + r1.net + ']', r1.net === 0);

    console.log('\n\x1b[1m#4 — actif + onglet visible → appels comme aujourd\'hui (préservation)\x1b[0m');
    const r4 = await scenario('actif', 0, 0, 'ticks');
    ok('#4 : actif → les ticks appellent (net > 0) [net=' + r4.net + ']', r4.net > 0);

    console.log('\n\x1b[1m#2 / #7 — réveil sur la TRANSITION, exactement une fois\x1b[0m');
    const r2 = await scenario('reveil', 11 * 60 * 1000, 0, 'pointerdown1');
    ok('⛔ #2 : inactif puis 1 pointerdown → 1 appel immédiat [nLoad=' + r2.nLoad + ']', r2.nLoad === 1);
    const r7 = await scenario('reveil51', 11 * 60 * 1000, 0, 'pointerdown51');
    ok('⛔ #7 : inactif puis 51 pointerdown → exactement 1 appel (pas par événement) [nLoad=' + r7.nLoad + ']', r7.nLoad === 1);

    console.log('\n\x1b[1m#5 — écriture en vol : le réveil ne déclenche aucun appel (préservation)\x1b[0m');
    const r5 = await scenario('ecriture', 11 * 60 * 1000, 1, 'pointerdown1');
    ok('#5 : _ecrituresEnVol > 0 + pointerdown → 0 appel (écriture jamais interrompue) [nLoad=' + r5.nLoad + ']', r5.nLoad === 0);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

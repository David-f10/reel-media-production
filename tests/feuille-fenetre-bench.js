'use strict';
// Banc NAVIGATEUR — Lot 5 : la vraie fenêtre plein écran. ouvrirFenetreFeuille crée la modale, feuilleCharger
// la remplit (moteur inchangé), le survol croisé allume carte↔passage, Fermer retire la modale.
//
//   #1 ouvrir → #feuille-fenetre existe, topbar + colonne droite remplies (élément rendu)
//   #2 (mordant) survol croisé : survoler la carte d'un élément allume son étiquette/mot dans le texte (data-h)
//   #3 Fermer → la modale est retirée (aucune fuite)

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
const ID = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof ouvrirFenetreFeuille === 'function', { timeout: 8000 });
    const r = await page.evaluate(async (ID) => {
      window.__FEUILLE_RICHE__ = false; // force la surface textarea heritee (chef v1 + repli) ; la bascule rend riche par defaut

      sujets.length = 0; sujets.push({ id: ID, code: 'C1', format: 'Réel Média' });
      currentUser = { nom: 'J', id: 'j1' };
      window.fetch = (url) => Promise.resolve({ ok: true, status: 200, json: async () => String(url).includes('journal=1')
        ? { ok: true, journal: [], enRelecture: false }
        : { ok: true, feuille: { musique: '', decisions: {}, news: [{ texte: 'le chat noir', elements: [{ cle: 'e1', type: 'Photo', debut: 0, fin: 1, lien: '', legende: 'intro' }] }] } } });
      ouvrirFenetreFeuille(ID);
      await new Promise(r => setTimeout(r, 120));   // feuilleCharger est async
      const win = document.getElementById('feuille-fenetre');
      const carte = win && win.querySelector('.ff-card[data-h="e1"]');
      const auTexte = win && win.querySelector('.ff-bg [data-h~="e1"]');
      // survol croisé : survoler la carte → tout ce qui partage data-h=e1 s'allume
      let hotCarte = false, hotTexte = false;
      if (carte) { carte.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        hotCarte = carte.classList.contains('ff-hot'); hotTexte = !!(auTexte && auTexte.classList.contains('ff-hot')); }
      // mouseout nettoie
      if (carte) carte.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      const resteHot = win ? win.querySelectorAll('.ff-hot').length : -1;
      // Point 2 : l'élément e1 est une FICHE (non-vidéo) → sa carte expose quand même une case lien (url),
      // mais PAS voix off / son de base (réservés à la Vidéo).
      const lienNonVideo = !!(carte && carte.querySelector('input[type="url"]'));
      const sansVoixOff = !(carte && /voix off/.test(carte.textContent || ''));
      fermerFenetreFeuille();
      const apresFermeture = !!document.getElementById('feuille-fenetre');
      return { existe: !!win, carte: !!carte, auTexte: !!auTexte, hotCarte, hotTexte, resteHot, apresFermeture, lienNonVideo, sansVoixOff };
    }, ID);
    ok('⛔ #1 ouvrir → fenêtre créée + élément rendu (carte droite + passage dans le texte)', r.existe && r.carte && r.auTexte);
    ok('⛔ #2 survol croisé : la carte ET son passage s\'allument (data-h partagé) [carte=' + r.hotCarte + ' texte=' + r.hotTexte + ']', r.hotCarte && r.hotTexte);
    ok('#2 mouseout nettoie le survol [reste=' + r.resteHot + ']', r.resteHot === 0);
    ok('⛔ #4 (point 2) élément à lien (Photo) → case lien présente, SANS voix off/son [lien=' + r.lienNonVideo + ' sansVoixOff=' + r.sansVoixOff + ']', r.lienNonVideo === true && r.sansVoixOff === true);
    ok('⛔ #3 Fermer → modale retirée (aucune fuite)', r.apresFermeture === false);
    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

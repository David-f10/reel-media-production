'use strict';
// Banc NAVIGATEUR — PR 8, affichage par média. Sert le vrai index.html et pilote ses fonctions réelles
// (matchFiltre = LE filtre de toutes les vues ; cardHTML = la carte). Données FABRIQUÉES.
//
// Mordants (ajouts → ROUGES sur main, VERTS après le changement) :
//   M1. « Face Cam » sous Maman Vogue → seulement les FMV, aucun code Réel.
//   M2. « Face Cam » sous Réel Média → seulement les Réel, aucun FMV.
// Préservation (VERTE sur main AVANT le changement) :
//   P4. un filtre de FORMAT SANS média (curFilter.media=null) passe exactement ce qu'il passe aujourd'hui.
//
// PR BANCS — trous laissés nus (le code est JUSTE ; on garde ce qui n'était gardé par personne) :
//   G4. renderSidebarCats rend DEUX sections (RÉEL MÉDIA + MAMAN VOGUE) + le filet ; un bouton MV porte sbCatClick(…,'Maman Vogue').
//   G5. codeAvecMedia aux SIX sites : le code d'un sujet MV est enveloppé dans le bloc #16403D — PRÉSENCE, pas la
//       forme (vrai en compact comme en entier) ; un sujet Réel n'a pas ce bloc. Remplace l'ancien M3 qui assertait
//       « MAMAN VOGUE » (libellé que la PR 10 fera disparaître en compact sur les cartes à client).
//   G6. appFilter : re-cliquer le même couple (format, média) relâche format ET média.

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
    await page.waitForFunction(() => typeof matchFiltre === 'function' && typeof cardHTML === 'function', { timeout: 8000 });

    // Jeu : 7 Face Cam Maman Vogue (FMV1..7) + 3 Face Cam Réel (F701..703).
    const prep = () => {
      sujets = [];
      for (let i = 1; i <= 7; i++) sujets.push({ id: 'mv' + i, format: 'Face Cam', média: 'Maman Vogue', code: 'FMV' + i, titre: 't', statut: 'Montage', priorite: '', journaliste: 'Alex', sousFormat: '', abandonne: false, retoursOuverts: 0 });
      for (let i = 1; i <= 3; i++) sujets.push({ id: 'r' + i, format: 'Face Cam', média: 'Réel Média', code: 'F70' + i, titre: 't', statut: 'Montage', priorite: '', journaliste: 'Alex', sousFormat: '', abandonne: false, retoursOuverts: 0 });
    };

    console.log('\n\x1b[1mM1 / M2 — le filtre respecte le média (matchFiltre)\x1b[0m');
    const flt = await page.evaluate((prepSrc) => {
      eval('(' + prepSrc + ')()');
      const run = (f, m) => { curFilter = { format: f, media: m, etat: null }; return sujets.filter(matchFiltre).map(s => s.code); };
      return { mv: run('Face Cam', 'Maman Vogue'), reel: run('Face Cam', 'Réel Média') };
    }, prep.toString());
    ok('⛔ M1 : Face Cam sous MV → 7 FMV, AUCUN code Réel [' + flt.mv.join(',') + ']', flt.mv.length === 7 && flt.mv.every(c => /^FMV/.test(c)));
    ok('⛔ M2 : Face Cam sous Réel → 3 F7xx, AUCUN FMV [' + flt.reel.join(',') + ']', flt.reel.length === 3 && flt.reel.every(c => /^F70/.test(c)));

    console.log('\n\x1b[1mP4 — préservation : filtre FORMAT sans média = aujourd\'hui (vert sur main et après)\x1b[0m');
    const pre = await page.evaluate((prepSrc) => {
      eval('(' + prepSrc + ')()');
      curFilter = { format: 'Face Cam', media: null, etat: null };
      return sujets.filter(matchFiltre).length;
    }, prep.toString());
    ok('P4. Face Cam sans média sélectionné → les 10 Face Cam (comme aujourd\'hui) [' + pre + ']', pre === 10);

    console.log('\n\x1b[1mG4 — la barre rend DEUX sections média (renderSidebarCats)\x1b[0m');
    const g4 = await page.evaluate(() => {
      if (!document.getElementById('sb-cats')) { const d = document.createElement('div'); d.id = 'sb-cats'; document.body.appendChild(d); }
      sujets = [{ id: 'r1', format: 'Face Cam', média: 'Réel Média', code: 'F701' }, { id: 'm1', format: 'Face Cam', média: 'Maman Vogue', code: 'FMV1' }];
      curFilter = { format: null, media: null, etat: null };
      renderSidebarCats();
      const h = document.getElementById('sb-cats').innerHTML;
      return {
        reel: /RÉEL MÉDIA/.test(h), mv: /MAMAN VOGUE/.test(h),
        filet: /border-top:1px solid rgba\(255,255,255,0\.07\)/.test(h),
        arg: /sbCatClick\('[^']*','Maman Vogue'\)/.test(h),
      };
    });
    ok('⛔ G4 : tête « RÉEL MÉDIA » ET tête « MAMAN VOGUE » (deux sections)', g4.reel === true && g4.mv === true);
    ok('⛔ G4 : filet séparateur entre les deux sections', g4.filet === true);
    ok('⛔ G4 : un bouton MV porte sbCatClick(…, \'Maman Vogue\')', g4.arg === true);

    console.log('\n\x1b[1mG5 — badge #16403D aux SIX sites de rendu du code (présence, pas la forme)\x1b[0m');
    const g5 = await page.evaluate(() => {
      const H = '#16403D';
      const base = { titre: 't', format: 'Face Cam', statut: 'Montage', priorite: '', journaliste: 'Alex', sousFormat: '', abandonne: false, retoursOuverts: 0, lien1: '' };
      const mkMV = () => Object.assign({ id: 'm', code: 'FMV1', média: 'Maman Vogue' }, base);
      const mkReel = () => Object.assign({ id: 'r', code: 'F701', média: 'Réel Média' }, base);
      const vw = () => { let e = document.getElementById('vue-wrap'); if (!e) { e = document.createElement('div'); e.id = 'vue-wrap'; document.body.appendChild(e); } return e; };
      const viaVue = (fn, s) => { vw(); sujets = [s]; curFilter = { format: null, media: null, etat: null }; fn(); return document.getElementById('vue-wrap').innerHTML; };
      const viaArch = (s) => { _archivesRecherche = true; sujetsArchives = [s]; searchQuery = ''; return blocArchivesRecherche(); };
      return {
        cardHTML: { mv: cardHTML(mkMV()).includes(H), reel: cardHTML(mkReel()).includes(H) },
        cardHTMLHighlight: { mv: cardHTMLHighlight(mkMV(), '').includes(H), reel: cardHTMLHighlight(mkReel(), '').includes(H) },
        renderStatut: { mv: viaVue(renderStatut, mkMV()).includes(H), reel: viaVue(renderStatut, mkReel()).includes(H) },
        renderJournaliste: { mv: viaVue(renderJournaliste, mkMV()).includes(H), reel: viaVue(renderJournaliste, mkReel()).includes(H) },
        renderListe: { mv: viaVue(renderListe, mkMV()).includes(H), reel: viaVue(renderListe, mkReel()).includes(H) },
        blocArchivesRecherche: { mv: viaArch(mkMV()).includes(H), reel: viaArch(mkReel()).includes(H) },
      };
    });
    for (const site of ['cardHTML', 'cardHTMLHighlight', 'renderStatut', 'renderJournaliste', 'renderListe', 'blocArchivesRecherche']) {
      ok('⛔ G5 ' + site + ' : code MV enveloppé dans le bloc #16403D', g5[site].mv === true);
      ok('G5 ' + site + ' : code Réel SANS le bloc', g5[site].reel === false);
    }

    console.log('\n\x1b[1mG6 — re-cliquer le même couple relâche format ET média (appFilter)\x1b[0m');
    const g6 = await page.evaluate(() => {
      if (!document.getElementById('sb-cats')) { const d = document.createElement('div'); d.id = 'sb-cats'; document.body.appendChild(d); }
      currentPage = 'dashboard'; // hors 'production' → appFilter ne touche pas cards-wrap
      sujets = [{ id: 'm1', format: 'Face Cam', média: 'Maman Vogue', code: 'FMV1' }];
      curFilter = { format: null, media: null, etat: null };
      appFilter('f', 'Face Cam', null, 'Maman Vogue'); // 1er clic : pose le couple
      const pose = { format: curFilter.format, media: curFilter.media };
      appFilter('f', 'Face Cam', null, 'Maman Vogue'); // 2e clic même couple : relâche
      const relache = { format: curFilter.format, media: curFilter.media };
      return { pose, relache };
    });
    ok('G6 : 1er clic pose (Face Cam, Maman Vogue) [' + g6.pose.format + '/' + g6.pose.media + ']', g6.pose.format === 'Face Cam' && g6.pose.media === 'Maman Vogue');
    ok('⛔ G6 : 2e clic relâche format ET média [' + g6.relache.format + '/' + g6.relache.media + ']', g6.relache.format === null && g6.relache.media === null);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

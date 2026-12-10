'use strict';
// Banc NAVIGATEUR — PR 8, affichage par média. Sert le vrai index.html et pilote ses fonctions réelles
// (matchFiltre = LE filtre de toutes les vues ; cardHTML = la carte). Données FABRIQUÉES.
//
// Mordants (ajouts → ROUGES sur main, VERTS après le changement) :
//   M1. « Face Cam » sous Maman Vogue → seulement les FMV, aucun code Réel.
//   M2. « Face Cam » sous Réel Média → seulement les Réel, aucun FMV.
//   M3. une carte MV porte le badge « MAMAN VOGUE », une carte Réel ne le porte pas.
// Préservation (VERTE sur main AVANT le changement) :
//   P4. un filtre de FORMAT SANS média (curFilter.media=null) passe exactement ce qu'il passe aujourd'hui.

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

    console.log('\n\x1b[1mM3 — badge sur la carte (cardHTML)\x1b[0m');
    const badge = await page.evaluate(() => {
      const base = { format: 'Face Cam', titre: 't', statut: 'Montage', priorite: '', journaliste: 'Alex', sousFormat: '', abandonne: false, retoursOuverts: 0 };
      const mv = cardHTML(Object.assign({ id: 'm', code: 'FMV1', média: 'Maman Vogue' }, base));
      const reel = cardHTML(Object.assign({ id: 'r', code: 'F701', média: 'Réel Média' }, base));
      return { mv: /MAMAN VOGUE/.test(mv), reel: /MAMAN VOGUE/.test(reel) };
    });
    ok('⛔ M3 : carte MV porte le badge « MAMAN VOGUE »', badge.mv === true);
    ok('M3 : carte Réel ne porte PAS le badge', badge.reel === false);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

'use strict';
// Banc NAVIGATEUR — PR 9, les chiffres par média (export). Pilote le VRAI exportStatsTxt (capture du contenu du
// blob + du nom de fichier) et getStatsPeriodeSujets. Noms de journalistes FABRIQUÉS.
// Jeu : 20 Face Cam Réel (journaliste « Alex ») + 8 MV (7 FMV + 1 BMV, journaliste « Camille », MV-only).
//
//   M1 (mordant, ROUGE sur main → VERT après) : l'export « Réel Média » ne contient AUCUN sujet MV. Total 28→20,
//      « Camille » (MV-only) disparaît.
//   M3 (mordant, ROUGE sur main → VERT après) : titre ET nom de fichier DÉRIVÉS du média. Sur « Tous médias » le
//      titre ne dit pas « Réel Média » ; le nom de fichier porte le média (deux périodes identiques ≠ noms).
//   P2 (préservation, VERTE sur main ET après) : « Tous médias » rend le total d'aujourd'hui (28).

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
const totalDe = txt => { const m = txt.match(/^TOTAL.*?(\d+)\s*$/m); return m ? +m[1] : null; };
const titreDe = txt => (txt.split('\n')[0] || '');

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof exportStatsTxt === 'function' && typeof getStatsPeriodeSujets === 'function', { timeout: 8000 });
    // Capture du blob (contenu du fichier) + du nom de fichier ; on neutralise le téléchargement réel.
    await page.evaluate(() => {
      const OB = window.Blob;
      window.Blob = function (parts, opts) { window.__txt = (parts && parts[0]) || ''; return new OB(parts, opts); };
      const oc = document.createElement.bind(document);
      document.createElement = function (t) { const el = oc(t); if (t === 'a') { el.click = function () {}; window.__a = el; } return el; };
      URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
      toast = () => {};
    });
    const run = (media) => page.evaluate((media) => {
      dashStatsAnnee = 'all'; dashStatsMois = -1; dashStatsMedia = media;
      sujets = [];
      for (let i = 1; i <= 7; i++) sujets.push({ created: '2026-05-10', format: 'Face Cam', média: 'Maman Vogue', code: 'FMV' + i, journaliste: 'Camille' });
      sujets.push({ created: '2026-05-10', format: 'Brand', média: 'Maman Vogue', code: 'BMV01A', journaliste: 'Camille' });
      for (let i = 1; i <= 20; i++) sujets.push({ created: '2026-05-10', format: 'Face Cam', média: 'Réel Média', code: 'F7' + (i < 10 ? '0' : '') + i, journaliste: 'Alex' });
      window.__txt = ''; if (window.__a) window.__a.download = '';
      exportStatsTxt();
      return { txt: window.__txt, dl: (window.__a && window.__a.download) || '' };
    }, media);

    console.log('\n\x1b[1mM1 — l\'export « Réel Média » ne contient aucun sujet MV\x1b[0m');
    const reel = await run('Réel Média');
    ok('⛔ M1 : total Réel = 20 (28 − 8 MV) [' + totalDe(reel.txt) + ']', totalDe(reel.txt) === 20);
    ok('⛔ M1 : « Camille » (MV-only) absente de l\'export Réel', !/Camille/.test(reel.txt) && /Alex/.test(reel.txt));

    console.log('\n\x1b[1mP2 — « Tous médias » = le total d\'aujourd\'hui (vert sur main et après)\x1b[0m');
    const tous = await run('Tous médias');
    ok('P2 : total Tous médias = 28 (comme aujourd\'hui) [' + totalDe(tous.txt) + ']', totalDe(tous.txt) === 28);
    ok('P2 : Alex ET Camille présents (rien perdu)', /Alex/.test(tous.txt) && /Camille/.test(tous.txt));

    console.log('\n\x1b[1mM3 — titre et nom de fichier dérivés du média\x1b[0m');
    ok('⛔ M3 : titre « Réel Média » quand média = Réel [' + titreDe(reel.txt) + ']', /Réel Média/.test(titreDe(reel.txt)) && !/Maman|Tous/.test(titreDe(reel.txt)));
    ok('⛔ M3 : sur « Tous médias », le titre NE dit PAS « Réel Média » [' + titreDe(tous.txt) + ']', !/Réel Média/.test(titreDe(tous.txt)));
    ok('⛔ M3 : le nom de fichier porte le média (Réel ≠ Tous → pas d\'écrasement) [' + reel.dl + ' | ' + tous.dl + ']', reel.dl !== tous.dl && /R[ée]el/i.test(reel.dl) && /Tous/i.test(tous.dl));

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

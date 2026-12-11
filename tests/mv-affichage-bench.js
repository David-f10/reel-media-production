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
//   G5. codeAvecMedia aux SIX sites : le code d'un sujet MV est enveloppé, un sujet Réel non. Marqueur DÉ-COUPLÉ du
//       vert (dérivé de codeAvecMedia via sentinelle, pas d'un hex en dur) + deux gardes sur codeAvecMedia elle-même,
//       pour qu'un « return codeHtml » (neutralisation) rougisse au lieu de rendre le banc vide de sens.
//   G6. appFilter : re-cliquer le même couple (format, média) relâche format ET média.
//
// PR 10 — écart visuel (la forme du badge + le bord + le 7e site) :
//   #1 carte AVEC nom de client → badge compact (bloc, pas le libellé « MAMAN VOGUE ») ; #2 carte MV SANS client →
//   libellé entier ; #3 carte MV → bord gauche #CEA03C, Réel non ; #4 board perso (renderDashJournaliste) badge le
//   code sur 3 blocs (À faire, Tes projets, Cette semaine — Activité HORS garde, son code est de la prose) ;
//   #5 (préservation) carte Réel inchangée. Rouge sur main : #1, #3, #4.
//
// PR 10b — reste de l'écart visuel (présentation pure) :
//   #1 barre rend le bloc MV teinté (fond + bordure or), section Réel sans bloc ;
//   #3 carte MV → pastille format + avatar verts, carte Réel non ; #4 média+format MV sans carte → message MV +
//   accent or (idiome .empty, accent MV uniquement) ; #5 (préservation) carte Réel + vide Réel inchangés.
//   (#2, la pastille de filtre actif, a été RETIRÉE en PR 11 — elle répétait la barre à deux sections.)
//   Rouge sur main : #1, #2, #3, #4. codeAvecMedia NON touchée → G5 et ses gardes restent verts.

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
    // ── GARDE STATIQUE (node, pas le DOM) — PR 11 : CHAQUE appel createNotif passe un média ──
    // 30 sites d'appel = 30 occasions d'en oublier un (aujourd'hui ou dans six mois). On lit index.html et on vérifie
    // que chaque createNotif(...) a 8 arguments (le 8e = média). Un 31e site ajouté sans média → 7 args → rouge.
    // Survit à l'OUBLI, pas seulement à la régression. (La donnée absente → Réel ; ici on garde le CÂBLAGE.)
    {
      const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
      const findClose = (s, open) => { const st = ['(']; let i = open + 1; while (i < s.length && st.length) { const c = s[i], t = st[st.length - 1];
        if (t === "'" || t === '"') { if (c === '\\') { i += 2; continue; } if (c === t) st.pop(); i++; continue; }
        if (t === '`') { if (c === '\\') { i += 2; continue; } if (c === '`') { st.pop(); i++; continue; } if (c === '$' && s[i + 1] === '{') { st.push('${'); i += 2; continue; } i++; continue; }
        if (c === "'" || c === '"' || c === '`') { st.push(c); i++; continue; }
        if (c === '(' || c === '[' || c === '{') { st.push(c); i++; continue; }
        if (c === ')') { st.pop(); if (!st.length) return i; i++; continue; }
        if (c === ']' || c === '}') { st.pop(); i++; continue; }
        i++; } return -1; };
      const argCount = (s, open, close) => { const st = ['(']; let i = open + 1, commas = 0, nonSpace = false;
        while (i < close) { const c = s[i], t = st[st.length - 1];
          if (t === "'" || t === '"') { if (c === '\\') { i += 2; continue; } if (c === t) st.pop(); i++; continue; }
          if (t === '`') { if (c === '\\') { i += 2; continue; } if (c === '`') { st.pop(); i++; continue; } if (c === '$' && s[i + 1] === '{') { st.push('${'); i += 2; continue; } i++; continue; }
          if (c === "'" || c === '"' || c === '`') { st.push(c); nonSpace = true; i++; continue; }
          if (c === '(' || c === '[' || c === '{') { st.push(c); nonSpace = true; i++; continue; }
          if (c === ')' || c === ']' || c === '}') { st.pop(); i++; continue; }
          if (c === ',' && st.length === 1) { commas++; i++; continue; }
          if (!/\s/.test(c)) nonSpace = true;
          i++; }
        return nonSpace ? commas + 1 : 0; };
      const re = /createNotif\(/g; let m; const bad = []; let n = 0;
      while ((m = re.exec(src))) { if (/function\s+$/.test(src.slice(Math.max(0, m.index - 15), m.index))) continue; // la définition
        const open = m.index + m[0].length - 1, close = findClose(src, open); const a = argCount(src, open, close); n++;
        if (a !== 8) bad.push(src.slice(0, m.index).split('\n').length + ':' + a + 'args'); }
      ok('⛔ STATIQUE : les ' + n + ' appels createNotif passent un média (8 args) [' + (bad.length ? bad.join(' ') : 'ok') + ']', n > 0 && bad.length === 0);
      // notify.js : écrit la propriété Média + compose le titre du push depuis le média (pas « Réel Média » en dur).
      const nj = fs.readFileSync(path.join(ROOT, 'netlify/functions/notify.js'), 'utf8');
      ok('⛔ STATIQUE notify.js : écrit la propriété Média sur la notif', /'Média':\s*\{\s*select:\s*\{\s*name:\s*String\(média/.test(nj));
      ok('⛔ STATIQUE notify.js : titre du push dérivé du média (pas « Réel Média » en dur)', /`\$\{sujetCode\} — \$\{média\}`/.test(nj) && !/`\$\{sujetCode\} — Réel Média`/.test(nj));
    }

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
      // Marqueur DÉ-COUPLÉ du vert : on dérive l'enveloppe MV de codeAvecMedia elle-même (via une sentinelle), pas d'un
      // hex en dur. Si la PR 10 (ou une autre) change #16403D, l'attendu suit → G5 reste vert pour la bonne raison.
      // Deux formes : entière (cartes, compact=false) et compacte (kanban/liste/archives, compact=true).
      const SENT = '\u0001S\u0001';
      const mvP = { média: 'Maman Vogue' }, reP = { média: 'Réel Média' };
      const prefixFull = codeAvecMedia(mvP, SENT, false).split(SENT)[0];
      const prefixCompact = codeAvecMedia(mvP, SENT, true).split(SENT)[0];
      const base = { titre: 't', format: 'Face Cam', statut: 'Montage', priorite: '', journaliste: 'Alex', sousFormat: '', abandonne: false, retoursOuverts: 0, lien1: '' };
      const mkMV = () => Object.assign({ id: 'm', code: 'FMV1', média: 'Maman Vogue' }, base);
      const mkReel = () => Object.assign({ id: 'r', code: 'F701', média: 'Réel Média' }, base);
      const vw = () => { let e = document.getElementById('vue-wrap'); if (!e) { e = document.createElement('div'); e.id = 'vue-wrap'; document.body.appendChild(e); } return e; };
      const viaVue = (fn, s) => { vw(); sujets = [s]; curFilter = { format: null, media: null, etat: null }; fn(); return document.getElementById('vue-wrap').innerHTML; };
      const viaArch = (s) => { _archivesRecherche = true; sujetsArchives = [s]; searchQuery = ''; return blocArchivesRecherche(); };
      return {
        // Garde (ferme le trou que le hex fermait) : si codeAvecMedia est neutralisée (return codeHtml), prefix='' et
        // les six « Réel » rougissent (includes('') partout) ; ces deux-ci rougissent aussi, explicitement.
        guardMV: codeAvecMedia(mvP, 'X', false) !== 'X',
        guardReel: codeAvecMedia(reP, 'X', false) === 'X',
        cardHTML: { mv: cardHTML(mkMV()).includes(prefixFull), reel: cardHTML(mkReel()).includes(prefixFull) },
        cardHTMLHighlight: { mv: cardHTMLHighlight(mkMV(), '').includes(prefixFull), reel: cardHTMLHighlight(mkReel(), '').includes(prefixFull) },
        renderStatut: { mv: viaVue(renderStatut, mkMV()).includes(prefixCompact), reel: viaVue(renderStatut, mkReel()).includes(prefixCompact) },
        renderJournaliste: { mv: viaVue(renderJournaliste, mkMV()).includes(prefixCompact), reel: viaVue(renderJournaliste, mkReel()).includes(prefixCompact) },
        renderListe: { mv: viaVue(renderListe, mkMV()).includes(prefixCompact), reel: viaVue(renderListe, mkReel()).includes(prefixCompact) },
        blocArchivesRecherche: { mv: viaArch(mkMV()).includes(prefixCompact), reel: viaArch(mkReel()).includes(prefixCompact) },
      };
    });
    ok('⛔ G5 garde : codeAvecMedia enveloppe un sujet MV (≠ code nu) — sinon le marqueur dé-couplé serait vide de sens', g5.guardMV === true);
    ok('⛔ G5 garde : codeAvecMedia rend un sujet Réel à l\'identique', g5.guardReel === true);
    for (const site of ['cardHTML', 'cardHTMLHighlight', 'renderStatut', 'renderJournaliste', 'renderListe', 'blocArchivesRecherche']) {
      ok('⛔ G5 ' + site + ' : code MV enveloppé (codeAvecMedia, dé-couplé du vert)', g5[site].mv === true);
      ok('G5 ' + site + ' : code Réel SANS enveloppe', g5[site].reel === false);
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

    console.log('\n\x1b[1mPR 10 — badge compact si nom de client · bord gauche or · board perso\x1b[0m');
    const p10 = await page.evaluate(() => {
      const SENT = '\u0001S\u0001';
      const prefixCompact = codeAvecMedia({ média: 'Maman Vogue' }, SENT, true).split(SENT)[0];
      const prefixFull = codeAvecMedia({ média: 'Maman Vogue' }, SENT, false).split(SENT)[0];
      const base = { titre: 't', statut: 'Montage', priorite: '', journaliste: 'Alex', sousFormat: '', abandonne: false, retoursOuverts: 0, lien1: '' };
      mapClientsParCode = new Map([['BMV01', 'Studio Nord']]); // nom FABRIQUÉ ; BMV01A → un client existe → forme compacte
      const avecClient = cardHTML(Object.assign({ id: 'b', code: 'BMV01A', format: 'Brand', média: 'Maman Vogue' }, base));
      const sansClient = cardHTML(Object.assign({ id: 'm', code: 'FMV1', format: 'Face Cam', média: 'Maman Vogue' }, base));
      const reel = cardHTML(Object.assign({ id: 'r', code: 'F701', format: 'Face Cam', média: 'Réel Média' }, base));
      const bord = /border-left:3px solid #CEA03C/;
      return {
        clientCompact: !/MAMAN VOGUE/.test(avecClient) && avecClient.includes(prefixCompact), // bloc OUI, libellé NON
        sansClientEntier: /MAMAN VOGUE/.test(sansClient),                                       // pas de client → libellé entier
        mvBord: bord.test(sansClient),
        reelBord: bord.test(reel),
        reelLabel: /MAMAN VOGUE/.test(reel),
        reelEnveloppe: reel.includes(prefixCompact) || reel.includes(prefixFull),
      };
    });
    ok('⛔ PR10 #1 : carte AVEC nom de client → badge compact (bloc présent, « MAMAN VOGUE » absent)', p10.clientCompact === true);
    ok('⛔ PR10 #2 : carte MV SANS client → libellé entier « MAMAN VOGUE »', p10.sansClientEntier === true);
    ok('⛔ PR10 #3 : carte MV porte le bord gauche #CEA03C', p10.mvBord === true);
    ok('PR10 #3 : carte Réel ne porte PAS le bord', p10.reelBord === false);
    ok('PR10 #5 : carte Réel inchangée — ni bord, ni libellé, ni enveloppe', p10.reelBord === false && p10.reelLabel === false && p10.reelEnveloppe === false);

    const board = await page.evaluate(async () => {
      const SENT = '\u0001S\u0001';
      const prefixCompact = codeAvecMedia({ média: 'Maman Vogue' }, SENT, true).split(SENT)[0];
      const today = new Date().toISOString().slice(0, 10);
      const mk = (over) => Object.assign({ id: 'm3', code: 'FMV3', format: 'Face Cam', média: 'Maman Vogue', statut: 'Montage', titre: 't', priorite: '', lien1: '', lienSeq: 'x', created: '2026-01-01', tourJ1: '', tourJ2: '', montJ1: today, montJ2: '', montJ3: '', diffusion: '', journaliste: 'Camille', archive: false }, over || {});
      currentUser = { role: 'Journaliste', nom: 'Camille' };
      chargerRetoursActionnables = async () => ({ m3: { ouverts: 1, clarifications: 0 } }); // → blocAFaire a une action
      activiteRecente = async () => [];
      if (!document.getElementById('main-content')) { const d = document.createElement('div'); d.id = 'main-content'; document.body.appendChild(d); }
      mesCartes = () => [mk()];
      await renderDashJournaliste();
      const occMV = document.getElementById('main-content').innerHTML.split(prefixCompact).length - 1;
      mesCartes = () => [mk({ média: 'Réel Média', code: 'F712' })];
      await renderDashJournaliste();
      const occReel = document.getElementById('main-content').innerHTML.split(prefixCompact).length - 1;
      return { occMV, occReel };
    });
    // ⚠️ Activité récente (blocActivite) est HORS garde : son code est de la PROSE (e.msg), pas un jeton à envelopper.
    //    Ne pas l'ajouter ici — il n'y a rien à badger sans reformater les messages d'activiteRecente.
    ok('⛔ PR10 #4 : board perso badge le code sur 3 blocs (À faire, Tes projets, Cette semaine) [' + board.occMV + ']', board.occMV >= 3);
    ok('PR10 #4 : board perso d\'un sujet Réel → aucune enveloppe [' + board.occReel + ']', board.occReel === 0);

    console.log('\n\x1b[1mPR 10b — bloc sidebar · pastille de filtre · pastille format + avatar · encadré vide\x1b[0m');
    const p10b = await page.evaluate(() => {
      searchQuery = '';
      // #1 — sidebar : bloc MV teinté. Rendu MV-seul puis Réel-seul pour isoler la présence/absence du bloc.
      if (!document.getElementById('sb-cats')) { const d = document.createElement('div'); d.id = 'sb-cats'; document.body.appendChild(d); }
      curFilter = { format: null, media: null, etat: null };
      sujets = [{ id: 'm1', format: 'Face Cam', média: 'Maman Vogue', code: 'FMV1' }];
      renderSidebarCats(); const sbMV = document.getElementById('sb-cats').innerHTML;
      sujets = [{ id: 'r1', format: 'Face Cam', média: 'Réel Média', code: 'F701' }];
      renderSidebarCats(); const sbReel = document.getElementById('sb-cats').innerHTML;

      // #3 — carte MV : pastille format verte + avatar vert ; carte Réel : non
      const base = { titre: 't', statut: 'Montage', priorite: '', journaliste: 'Alex', sousFormat: '', abandonne: false, retoursOuverts: 0, lien1: '' };
      const cmv = cardHTML(Object.assign({ id: 'm', code: 'FMV1', format: 'Face Cam', média: 'Maman Vogue' }, base));
      const creel = cardHTML(Object.assign({ id: 'r', code: 'F701', format: 'Face Cam', média: 'Réel Média' }, base));

      // #4/#5 — grille vide : message + accent UNIQUEMENT média MV ; vide Réel = .empty standard
      if (!document.getElementById('cards-wrap')) { const d = document.createElement('div'); d.id = 'cards-wrap'; document.body.appendChild(d); }
      sujets = [{ id: 'x', format: 'Face Cam', média: 'Réel Média', code: 'F701' }]; // aucune carte MV
      curFilter = { format: null, media: 'Maman Vogue', etat: null }; renderCards();
      const videMV = document.getElementById('cards-wrap').innerHTML;
      sujets = []; curFilter = { format: null, media: 'Réel Média', etat: null }; renderCards();
      const videReel = document.getElementById('cards-wrap').innerHTML;

      const fmtBloc = /background:rgba\(22,64,61,0\.7\)/, avMV = /class="av" style="background:#16403D;color:#CEA03C"/;
      const accentOr = /dashed rgba\(206,160,60,0\.3\)/;
      return {
        sbBlocMV: /background:rgba\(22,64,61,0\.45\)/.test(sbMV) && /rgba\(206,160,60,0\.18\)/.test(sbMV),
        sbBlocReelAbsent: !/background:rgba\(22,64,61,0\.45\)/.test(sbReel),
        cmvFmt: fmtBloc.test(cmv), cmvAv: avMV.test(cmv),
        creelFmt: !fmtBloc.test(creel), creelAv: !avMV.test(creel),
        videMVmsg: /Les cartes Réel Média ne s'affichent pas ici/.test(videMV) && accentOr.test(videMV),
        videReelStd: /class="empty"/.test(videReel) && !accentOr.test(videReel),
      };
    });
    ok('⛔ PR10b #1 : barre rend le bloc MV (fond rgba(22,64,61,0.45) + bordure or)', p10b.sbBlocMV === true);
    ok('PR10b #1 : section Réel SANS le bloc teinté', p10b.sbBlocReelAbsent === true);
    ok('⛔ PR10b #3 : carte MV → pastille format verte ET avatar vert', p10b.cmvFmt === true && p10b.cmvAv === true);
    ok('PR10b #5 : carte Réel → ni pastille ni avatar verts (inchangée)', p10b.creelFmt === true && p10b.creelAv === true);
    ok('⛔ PR10b #4 : média+format MV sans carte → message MV + accent or', p10b.videMVmsg === true);
    ok('PR10b #5 : vide Réel garde le .empty standard (pas d\'accent or)', p10b.videReelStd === true);

    console.log('\n\x1b[1mPR 11 — notifications : ligne MV, absent→Réel, filtre média (axe requête)\x1b[0m');
    const notif = await page.evaluate(async () => {
      // loadNotifs lit api() → on la stubbe : on CONTRÔLE la réponse et on CAPTURE la requête (pour tester le filtre).
      const mk = (média, code) => ({ id: 'n' + code, created_time: '2026-01-01T10:00:00Z', properties: {
        Message: { title: [{ plain_text: 'msg ' + code }] }, Type: { select: { name: 'commentaire' } },
        'Sujet code': { rich_text: [{ plain_text: code }] }, 'Sujet titre': { rich_text: [{ plain_text: 't' }] },
        'Sujet ID': { rich_text: [{ plain_text: 's' + code }] }, Lu: { checkbox: false },
        'Média': média === null ? { select: null } : { select: { name: média } } } });
      currentUser = { nom: 'Alex', id: 'x' }; notifsOuvertes = true;
      ['notif-list', 'notif-filtre-nonlues', 'notif-filtre-toutes', 'notif-filtre-count', 'notif-media-tous', 'notif-media-reel', 'notif-media-mv'].forEach(id => { if (!document.getElementById(id)) { const e = document.createElement('span'); e.id = id; document.body.appendChild(e); } });
      let _ret = []; const captured = [];
      window.api = async (url, method, q) => { if (String(url).includes(DB_NOTIFS)) { captured.push(q); return { results: _ret, has_more: false }; } return { results: [] }; };
      const renderOne = async (média, code) => { _ret = [mk(média, code)]; _notifPages = 1; _notifFiltreMedia = 'tous'; await loadNotifs(); return document.getElementById('notif-list').innerHTML; };
      const mvL = await renderOne('Maman Vogue', 'FMV3');
      const reelL = await renderOne('Réel Média', 'F701');
      const absentL = await renderOne(null, 'F702');
      const qFor = async (m) => { _ret = []; captured.length = 0; _notifFiltreMedia = m; _notifPages = 1; await loadNotifs(); return JSON.stringify((captured[captured.length - 1] || {}).filter || {}); };
      const qTous = await qFor('tous'), qMV = await qFor('Maman Vogue'), qReel = await qFor('Réel Média');
      const liseréMV = /border-left:3px solid #CEA03C/, pillMV = /background:rgba\(206,160,60,0\.16\);color:#CEA03C;[^>]*>MV</;
      return {
        mvStyled: liseréMV.test(mvL) && pillMV.test(mvL),
        reelPlain: !liseréMV.test(reelL) && !pillMV.test(reelL),
        absentPlain: !liseréMV.test(absentL) && !pillMV.test(absentL),
        qTous: !/Média/.test(qTous),
        qMV: /"property":"Média"/.test(qMV) && /"equals":"Maman Vogue"/.test(qMV),
        qReel: /is_empty/.test(qReel) && /"equals":"Réel Média"/.test(qReel),
      };
    });
    ok('⛔ PR11 #1 : notif MV → liseré #CEA03C + pastille « MV »', notif.mvStyled === true);
    ok('PR11 #5 : notif Réel → ni liseré ni pastille (inchangée)', notif.reelPlain === true);
    ok('⛔ PR11 #2 : notif Média ABSENT → rendue comme Réel (ni liseré ni pastille)', notif.absentPlain === true);
    ok('⛔ PR11 #3 : « Tous médias » → aucune clause Média dans la requête', notif.qTous === true);
    ok('⛔ PR11 #3 : « Maman Vogue » → clause Média equals Maman Vogue', notif.qMV === true);
    ok('⛔ PR11 #3 : « Réel » → clause is_empty OU equals Réel (inclut les 3387 à vide)', notif.qReel === true);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

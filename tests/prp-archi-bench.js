'use strict';
// Banc NAVIGATEUR — extraction ARCHITECTURE de prpAnalyser (ajout : sous-titres, graphiques, 1er visuel, durée,
// chemins). Sert le vrai index.html et appelle prpAnalyser() en page. ⛔ XML 100 % FABRIQUÉ : aucun nom de
// client/monteur, aucun chemin réel (volumes « BANC1 », fichiers « CAM001.MP4 », graphiques « 001-Test.aegraphic »).
//
//   1. sous-titres PRÉSENTS : chaîne <Caption>→<BlockVectorItem Index ObjectRef>→<Block>→<FormattedTextData> ;
//      on prend la DERNIÈRE chaîne [len u32 LE][UTF-8][\0] du bloc ; accents, \r→espace, tiret « - » préservé,
//      multi-blocs concaténés dans l'ordre des Index.
//   2. sous-titres ABSENTS → present:false (⛔ distinct de l'échec).
//   3. sous-titres ILLISIBLES (bloc non décodable + Caption sans bloc) → present:true, lus:0, echecs:2.
//   4. graphiques .aegraphic → position/durée, tri par début, piège <Start> omis = 0.
//   5. premier visuel : camera/image/graphique + l'ordre XML ≠ ordre timeline (tri par début).
//   6. chemins médias (niveau projet) : absolu /Volumes/BANC1/…, relatif ../Rushs/…, volume ; + cas Windows D:\.
//   7. NON-RÉGRESSION AUDIO : le même doc porte un AudioClipTrackItem → res.seqs/res.inutilisees intacts.
//   8. coût : un XML gonflé (~taille réaliste) chronométré, affiché.
//
// MORDANTS (prouvés à la main, cf. rapport) : voir index.html (dernière chaîne, tri par début, piège Start,
// nature aegraphic, volume Windows, boucle audio).

const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PRP_TICK = 254016000000;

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
const pres = (a, b) => Math.abs(a - b) < 0.01;

// ─── Fabrique XML (ObjectID/ObjectRef, comme un vrai .prproj en clair) ───
let _id = 0; const nid = () => 'o' + (++_id);
const T = s => Math.round(s * PRP_TICK);
// FormattedTextData : chaînes [u32 LE len][UTF-8][\0], dans l'ordre ; la DERNIÈRE est le texte du sous-titre.
function blobFTD(chaines) {
  const parts = [];
  for (const s of chaines) { const u = Buffer.from(s, 'utf8'); const len = Buffer.alloc(4); len.writeUInt32LE(u.length, 0); parts.push(len, u, Buffer.from([0])); }
  return Buffer.concat(parts).toString('base64');
}
const blobBrut = (bytes) => Buffer.from(bytes).toString('base64'); // non décodable
function mediaSrc(name, paths) {
  const id = nid(); let inner = '<Name>' + name + '</Name>';
  if (paths) { if (paths.abs) inner += '<ActualMediaFilePath>' + paths.abs + '</ActualMediaFilePath>'; if (paths.rel) inner += '<ActualMediaFilePath>' + paths.rel + '</ActualMediaFilePath>'; }
  return { id, xml: '<MediaSource ObjectID="' + id + '">' + inner + '</MediaSource>' };
}
const trackItem = (startSec, endSec) => '<TrackItem>' + (startSec == null ? '' : '<Start>' + T(startSec) + '</Start>') + '<End>' + T(endSec) + '</End></TrackItem>';
function clip(tag, startSec, endSec, mediaId) { const id = nid(); return { id, xml: '<' + tag + ' ObjectID="' + id + '">' + trackItem(startSec, endSec) + '<Clip ObjectRef="' + mediaId + '"/></' + tag + '>' }; }
const videoClip = (s, e, m) => clip('VideoClipTrackItem', s, e, m);
const audioClip = (s, e, m) => clip('AudioClipTrackItem', s, e, m);
function block(b64) { const id = nid(); return { id, xml: '<Block ObjectID="' + id + '"><FormattedTextData>' + b64 + '</FormattedTextData></Block>' }; }
function caption(startSec, endSec, blockIds) { // blockIds=null → aucun BlockVectorItem
  const id = nid();
  const bv = blockIds == null ? '' : '<BlockVector>' + blockIds.map((b, i) => '<BlockVectorItem Index="' + i + '" ObjectRef="' + b + '"/>').join('') + '</BlockVector>';
  return { id, xml: '<Caption ObjectID="' + id + '"><TimeStart>' + T(startSec) + '</TimeStart><TimeEnd>' + T(endSec) + '</TimeEnd>' + bv + '</Caption>' };
}
const sequence = (nom, clipIds) => { const id = nid(); return '<Sequence ObjectID="' + id + '"><Name>' + nom + '</Name>' + clipIds.map(c => '<ClipItem ObjectRef="' + c + '"/>').join('') + '</Sequence>'; };
// STRUCTURE RÉELLE des sous-titres (vérifiée sur 3 vrais projets) : les <Caption> sont des objets de PREMIER NIVEAU,
// jamais sous une piste. La seule table qui les désigne est une <CaptionMap> SANS ObjectID, enfant d'une
// <CaptionCollection>, atteinte seulement via TranscriptClip → TranscriptTextSegments → CaptionCollection. Chaque
// <CaptionMapItem> porte <First> (un TEMPS en ticks, pas une réf) et <Second ObjectRef=…> vers la Caption.
function captionCollection(capIds) {
  const collId = nid(), segId = nid(), tcId = nid();
  const items = capIds.map((c, i) => '<CaptionMapItem><First>' + T(i) + '</First><Second ObjectRef="' + c + '"/></CaptionMapItem>').join('');
  return '<CaptionCollection ObjectID="' + collId + '"><CaptionMap>' + items + '</CaptionMap></CaptionCollection>'
    + '<TranscriptTextSegments ObjectID="' + segId + '"><Coll ObjectRef="' + collId + '"/></TranscriptTextSegments>'
    + '<TranscriptClip ObjectID="' + tcId + '"><Segs ObjectRef="' + segId + '"/></TranscriptClip>';
}
// Séquence NON VIDE nommée, avec ObjectUID (pour OpenSequenceGuidList) : un clip vidéo trivial → duree>0.
function seqArchi(nom, uid) {
  const m = mediaSrc('CAM.MP4', { abs: '/Volumes/BANC1/x/CAM.MP4', rel: '../x/CAM.MP4' });
  const v = videoClip(0, 5, m.id); const id = nid();
  const seq = '<Sequence ObjectID="' + id + '"' + (uid ? ' ObjectUID="' + uid + '"' : '') + '><Name>' + nom + '</Name><ClipItem ObjectRef="' + v.id + '"/></Sequence>';
  return { xml: m.xml + v.xml + seq, id, uid, nom };
}
// <Properties> avec des clés <MZ.PrefixKey.OpenSequenceGuidList.N> (valeur = GUID dans le texte). byN = {N: 'guid'}.
function propsGuids(byN) {
  let inner = '';
  for (const n of Object.keys(byN)) inner += '<MZ.PrefixKey.OpenSequenceGuidList.' + n + '>' + byN[n] + '</MZ.PrefixKey.OpenSequenceGuidList.' + n + '>';
  return '<Properties>' + inner + '</Properties>';
}
const docXml = parts => '<?xml version="1.0" encoding="UTF-8"?><PremiereData>' + parts.join('') + '</PremiereData>';

async function analyser(page, xml) { return await page.evaluate((x) => prpAnalyser(x), xml); }

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:' + port + '/');
  await page.waitForFunction(() => typeof prpAnalyser === 'function', { timeout: 8000 });
  try {
    // ── 1 + 5 + 4 + 6 : une séquence « montage » complète ───────────────────────────────────────────────
    console.log('\n\x1b[1m1/4/5/6 — sous-titres, graphiques, premier visuel, chemins\x1b[0m');
    _id = 0;
    const b1 = block(blobFTD(['AnimationType', 'Arial', 'Été — bonjour\rà tous']));       // accents + \r interne
    const b2 = block(blobFTD(['AnimationType', 'Arial', '- Oui, vraiment.']));            // tiret de dialogue
    const b3a = block(blobFTD(['AnimationType', 'Arial', 'Première partie']));            // multi-blocs : 1/2
    const b3b = block(blobFTD(['AnimationType', 'Arial', 'et la suite']));                //              2/2
    const cap1 = caption(1.0, 3.0, [b1.id]);            // Captions de PREMIER NIVEAU (jamais sous la séquence)
    const cap2 = caption(3.5, 5.0, [b2.id]);
    const cap3 = caption(5.5, 8.0, [b3a.id, b3b.id]);
    const bX = block(blobFTD(['AnimationType', 'Arial', 'Orpheline hors map']));
    const capOrphan = caption(99.0, 100.0, [bX.id]);    // top-level MAIS absente de la CaptionMap → ne doit PAS compter
    const capColl = captionCollection([cap1.id, cap2.id, cap3.id]); // la map désigne 3 sous-titres, pas l'orpheline
    const mCam = mediaSrc('CAM001.MP4', { abs: '/Volumes/BANC1/Projet/Rushs/CAM001.MP4', rel: '../Rushs/CAM001.MP4' });
    const mImg = mediaSrc('PHOTO.png', { abs: 'D:\\Projets\\BANC1\\Images\\PHOTO.png', rel: '..\\Images\\PHOTO.png' });
    const mGra = mediaSrc('001-Test.aegraphic', { abs: '/Volumes/BANC1/Projet/Gfx/001-Test.aegraphic', rel: '../Gfx/001-Test.aegraphic' });
    const mGra2 = mediaSrc('004 - Autre.aegraphic');
    // ordre XML : caméra(5s) puis graphique(10s) puis image(0s) → le 1er visuel doit être l'IMAGE (début 0).
    const vGra = videoClip(null, 142.5, mGra.id);     // graphique plein écran, <Start> OMIS = 0 → plus petit début UNIQUE
    const vGra2 = videoClip(8.0, 12.0, mGra2.id);     // 2e graphique, début 8
    const vCam = videoClip(5.0, 9.0, mCam.id);        // caméra, début 5
    const vImg = videoClip(12.0, 16.0, mImg.id);      // image, début 12
    // ⛔ Ordre tel que la traversée LIFO sort vImg (début 12) EN PREMIER, alors que le plus petit début est vGra (0) :
    // « premier visuel » ne peut donc PAS coïncider avec l'ordre de traversée → le tri par début est discriminant.
    const seq1 = sequence('REEL_MONTAGE_V3', [vGra.id, vGra2.id, vCam.id, vImg.id]); // ⛔ AUCUN caption sous la séquence
    // Deux séquences dédiées pour exercer les natures caméra et image en 1er visuel (sans égalité à 0).
    const cCam = videoClip(0.0, 4.0, mCam.id); const seqCam = sequence('SEQ_CAM', [cCam.id]);
    const cImg = videoClip(0.0, 4.0, mImg.id); const seqImg = sequence('SEQ_IMG', [cImg.id]);
    const xml1 = docXml([b1.xml, b2.xml, b3a.xml, b3b.xml, bX.xml, cap1.xml, cap2.xml, cap3.xml, capOrphan.xml, capColl, mCam.xml, mImg.xml, mGra.xml, mGra2.xml, vGra.xml, vGra2.xml, vCam.xml, vImg.xml, cCam.xml, cImg.xml, seq1, seqCam, seqImg]);
    const r1 = await analyser(page, xml1);
    const A = r1.archi.sequences.find(s => s.nom === 'REEL_MONTAGE_V3');
    ok('la séquence est présente dans archi.sequences (clé par identité, pas position)', !!A && !!A.id);
    ok('durée séquence = fin la plus tardive (142.5 s)', A && pres(A.duree, 142.5));
    // sous-titres
    // Sous-titres : NIVEAU PROJET (archi.soustitresImportes), atteints via la CaptionMap — PAS sous la séquence.
    const ST = r1.archi.soustitresImportes;
    ok('sous-titres present:true, total:3, lus:3, echecs:0 (atteints via la vraie structure CaptionMap)', ST.present === true && ST.total === 3 && ST.lus === 3 && ST.echecs === 0);
    ok('⛔ la Caption ORPHELINE (hors CaptionMap) n\'est PAS comptée (on suit la map, pas un getElementsByTagName aveugle)', ST.total === 3 && !ST.lignes.some(l => /Orpheline/.test(l.texte)));
    ok('texte 1 = accents + \\r→espace « Été — bonjour à tous »', ST.lignes[0].texte === 'Été — bonjour à tous');
    ok('texte 1 timecodes 1.0→3.0', pres(ST.lignes[0].debut, 1.0) && pres(ST.lignes[0].fin, 3.0));
    ok('texte 2 = tiret de dialogue PRÉSERVÉ « - Oui, vraiment. »', ST.lignes[1].texte === '- Oui, vraiment.');
    ok('texte 3 = multi-blocs concaténés « Première partie et la suite »', ST.lignes[2].texte === 'Première partie et la suite');
    // graphiques
    ok('2 graphiques .aegraphic', A.graphiques.length === 2);
    ok('graphiques triés par début (0 puis 8)', pres(A.graphiques[0].debut, 0) && pres(A.graphiques[1].debut, 8.0));
    ok('graphique « <Start> omis = 0 », fin 142.5, durée 142.5', pres(A.graphiques[0].debut, 0) && pres(A.graphiques[0].fin, 142.5) && pres(A.graphiques[0].duree, 142.5));
    ok('nom du graphique sans extension « 001-Test »', A.graphiques[0].nom === '001-Test');
    // premier visuel — plus petit début (graphique à 0), PAS l'ordre de traversée (image à 12 sortie en 1er)
    ok('premier visuel = GRAPHIQUE à 0 s (tri par début, pas ordre de traversée)', A.premierVisuel && A.premierVisuel.nature === 'graphique' && pres(A.premierVisuel.debut, 0));
    ok('premier visuel fichier = « 001-Test.aegraphic » (basename)', A.premierVisuel.fichier === '001-Test.aegraphic');
    const AC = r1.archi.sequences.find(s => s.nom === 'SEQ_CAM');
    const AI = r1.archi.sequences.find(s => s.nom === 'SEQ_IMG');
    ok('nature « camera » sur un fichier .MP4', AC && AC.premierVisuel && AC.premierVisuel.nature === 'camera' && AC.premierVisuel.fichier === 'CAM001.MP4');
    ok('nature « image » sur un fichier .png', AI && AI.premierVisuel && AI.premierVisuel.nature === 'image' && AI.premierVisuel.fichier === 'PHOTO.png');
    // chemins
    const mc = r1.archi.medias.find(m => m.nom === 'CAM001.MP4');
    ok('média caméra : absolu + relatif + volume (BANC1)', mc && mc.cheminAbsolu === '/Volumes/BANC1/Projet/Rushs/CAM001.MP4' && mc.cheminRelatif === '../Rushs/CAM001.MP4' && mc.volume === 'BANC1');
    const mi = r1.archi.medias.find(m => m.nom === 'PHOTO.png');
    ok('média image : chemin Windows → volume « D: »', mi && mi.volume === 'D:' && mi.cheminRelatif === '..\\Images\\PHOTO.png');

    // ── 2 : sous-titres ABSENTS (⛔ distinct de l'échec) ─────────────────────────────────────────────────
    console.log('\n\x1b[1m2 — sous-titres ABSENTS → present:false\x1b[0m');
    _id = 0;
    const m2 = mediaSrc('CAM001.MP4', { abs: '/Volumes/BANC1/x/CAM001.MP4', rel: '../x/CAM001.MP4' });
    const v2 = videoClip(0, 5, m2.id);
    const xml2 = docXml([m2.xml, v2.xml, sequence('SANS_ST', [v2.id])]);
    const r2 = await analyser(page, xml2);
    ok('la séquence SANS_ST existe (vidéo seule)', !!r2.archi.sequences.find(s => s.nom === 'SANS_ST'));
    const B = r2.archi.soustitresImportes; // NIVEAU PROJET : aucune CaptionCollection dans ce doc
    ok('present:false, total:0, lus:0, echecs:0 (absence RÉELLE, pas une panne)', B.present === false && B.total === 0 && B.echecs === 0 && B.lignes.length === 0);

    // ── 3 : sous-titres ILLISIBLES (bloc non décodable + Caption sans bloc) ──────────────────────────────
    console.log('\n\x1b[1m3 — sous-titres ILLISIBLES → present:true, echecs>0 (jamais confondu avec l\'absence)\x1b[0m');
    _id = 0;
    const bBad = block(blobBrut([0xff, 0xff, 0xff, 0xff, 0x10, 0x20])); // aucune chaîne [len][utf8][\0] valide
    const capBad1 = caption(1, 2, [bBad.id]);   // Caption désigné, bloc présent mais non décodable → échec
    const capBad2 = caption(2, 3, null);        // Caption désigné, sans aucun BlockVectorItem → échec
    const collBad = captionCollection([capBad1.id, capBad2.id]); // désignés par la map, mais illisibles
    const xml3 = docXml([bBad.xml, capBad1.xml, capBad2.xml, collBad, sequence('ST_CASSES', [])]);
    const r3 = await analyser(page, xml3);
    const C = r3.archi.soustitresImportes; // NIVEAU PROJET
    ok('present:true, total:2, lus:0, echecs:2 (défaut de lecture, PAS une absence)', C.present === true && C.total === 2 && C.lus === 0 && C.echecs === 2);
    ok('aucune ligne émise pour un sous-titre illisible (pas de texte vide trompeur)', C.lignes.length === 0);

    // ── 7 : NON-RÉGRESSION AUDIO ────────────────────────────────────────────────────────────────────────
    console.log('\n\x1b[1m7 — non-régression : l\'extraction audio (seqs) est intacte\x1b[0m');
    _id = 0;
    const mMus = mediaSrc('BANKDEMO_1234_5678_SYNTHWAVE_Alpha_Beta.mp3');
    const aMus = audioClip(0, 94.16, mMus.id);
    const xml7 = docXml([mMus.xml, aMus.xml, sequence('REEL_AUDIO_V1', [aMus.id])]);
    const r7 = await analyser(page, xml7);
    ok('res.seqs existe et porte la séquence audio', r7.seqs.length === 1 && r7.seqs[0].nom === 'REEL_AUDIO_V1');
    ok('la musique est résolue et découpée (référence SYNTHWAVE)', r7.seqs[0].musiques.length === 1 && /SYNTHWAVE|Synthwave/.test(r7.seqs[0].musiques[0].titre));
    ok('durée totale musique = 94.16 s (calcul audio inchangé)', pres(r7.seqs[0].musiques[0].total, 94.16));
    ok('res.inutilisees existe (forme du retour audio préservée)', Array.isArray(r7.inutilisees));

    // ── 8 : COÛT sur un XML gonflé ──────────────────────────────────────────────────────────────────────
    // ── 9 : sequenceProposee (marque validé numérique → OpenSequenceGuidList descente → repli) ───────────
    console.log('\n\x1b[1m9 — sequenceProposee : marque validé (nombre) → OpenSequenceGuidList (descente) → repli\x1b[0m');
    _id = 0;
    {
      const a = seqArchi('Montage_validé 9', 'g-9'), b = seqArchi('Montage_validé 10', 'g-10'), c = seqArchi('Derush', 'g-d');
      const sp = (await analyser(page, docXml([a.xml, b.xml, c.xml]))).archi.sequenceProposee;
      ok('9a marque validé : « validé 10 » bat « validé 9 » (comparaison NUMÉRIQUE) [' + sp.numeroValide + ']', sp.source === 'marque validé' && /validé 10$/.test(sp.nom) && sp.numeroValide === 10);
    }
    {
      const a = seqArchi('Sujet A', 'GA'), b = seqArchi('Sujet B', 'GB');
      // .5/.4/.3 pointent vers des séquences supprimées → la descente prend .2 = GB (nécessaire, pas défensif)
      const r = await analyser(page, docXml([a.xml, b.xml, propsGuids({ 1: 'GA', 2: 'GB', 3: 'DEAD-3', 4: 'DEAD-4', 5: 'DEAD-5' })]));
      const sp = r.archi.sequenceProposee;
      ok('9b OpenSequenceGuidList : descend les N morts (5,4,3) → prend .2 = « Sujet B »', sp.source === 'séquence active au dernier enregistrement' && sp.nom === 'Sujet B');
    }
    {
      const a = seqArchi('Sujet A', 'abc-123-def'); // ObjectUID minuscule, clé MAJUSCULE
      const sp = (await analyser(page, docXml([a.xml, propsGuids({ 1: 'ABC-123-DEF' })]))).archi.sequenceProposee;
      ok('9c GUID comparé insensible à la casse', sp.nom === 'Sujet A' && sp.source === 'séquence active au dernier enregistrement');
    }
    {
      const sp = (await analyser(page, docXml([seqArchi('Unique', '').xml]))).archi.sequenceProposee;
      ok('9d repli « seule séquence non vide » (jamais atteint sur 14 réels, mais nécessaire)', sp.source === 'seule séquence non vide' && sp.nom === 'Unique');
    }
    {
      const a = seqArchi('Deux A', 'x1'), b = seqArchi('Deux B', 'x2');
      const sp = (await analyser(page, docXml([a.xml, b.xml, propsGuids({ 1: 'DEAD' })]))).archi.sequenceProposee;
      ok('9e indéterminé : aucune clé résolvante + plusieurs séquences → l\'app ne choisit pas', sp.source === 'indéterminé' && sp.id === null && sp.candidats.length === 2);
    }
    {
      // ⛔ « invalidé » = version REJETÉE : ne doit JAMAIS être pris pour la marque « validé » (sens inverse).
      const sp = (await analyser(page, docXml([seqArchi('montage invalidé', '').xml]))).archi.sequenceProposee;
      ok('9f « montage invalidé » n\'est PAS la marque validé (frontière exigée) — source=' + sp.source, sp.source !== 'marque validé');
    }
    {
      // La vraie marque accentée est prise ; « invalidé » à côté est ignorée.
      const a = seqArchi('montage invalidé', ''), b = seqArchi('montage validé', '');
      const sp = (await analyser(page, docXml([a.xml, b.xml]))).archi.sequenceProposee;
      ok('9g « validé » pris, « invalidé » ignoré', sp.source === 'marque validé' && sp.nom === 'montage validé');
    }

    console.log('\n\x1b[1m8 — coût sur un XML réaliste (chronométré en page)\x1b[0m');
    const mesure = await page.evaluate(() => {
      // Construit ~30 Mo : plusieurs séquences, chacune avec des clips vidéo/audio + sous-titres.
      const TICK = 254016000000;
      const btoaStr = (s) => { let b = ''; for (let i = 0; i < s.length; i++) b += String.fromCharCode(s[i]); return btoa(b); };
      function ftd(txt) { const u = new TextEncoder().encode(txt); const out = new Uint8Array(4 + u.length + 1); out[0] = u.length & 255; out[1] = (u.length >> 8) & 255; out.set(u, 4); return btoaStr(out); }
      let oid = 0; const id = () => 'o' + (++oid); const parts = []; const capIds = []; // captions PROJET (vraie structure)
      const NSEQ = 60, NCLIP = 900; // vise ~37 Mo (le plus gros projet observé)
      for (let s = 0; s < NSEQ; s++) {
        const clipIds = [];
        for (let k = 0; k < NCLIP; k++) {
          const mv = id(); parts.push('<MediaSource ObjectID="' + mv + '"><Name>CAM' + k + '.MP4</Name><ActualMediaFilePath>/Volumes/BANC1/S' + s + '/CAM' + k + '.MP4</ActualMediaFilePath><ActualMediaFilePath>../S' + s + '/CAM' + k + '.MP4</ActualMediaFilePath></MediaSource>');
          const vc = id(); parts.push('<VideoClipTrackItem ObjectID="' + vc + '"><TrackItem><Start>' + (k * TICK) + '</Start><End>' + ((k + 1) * TICK) + '</End></TrackItem><Clip ObjectRef="' + mv + '"/></VideoClipTrackItem>'); clipIds.push(vc);
          const bk = id(); parts.push('<Block ObjectID="' + bk + '"><FormattedTextData>' + ftd('Sous-titre ligne ' + k) + '</FormattedTextData></Block>');
          const cp = id(); parts.push('<Caption ObjectID="' + cp + '"><TimeStart>' + (k * TICK) + '</TimeStart><TimeEnd>' + ((k + 1) * TICK) + '</TimeEnd><BlockVector><BlockVectorItem Index="0" ObjectRef="' + bk + '"/></BlockVector></Caption>'); capIds.push(cp); // ⛔ top-level, pas dans clipIds
        }
        parts.push('<Sequence ObjectID="' + id() + '"><Name>SEQ_' + s + '</Name>' + clipIds.map(c => '<ClipItem ObjectRef="' + c + '"/>').join('') + '</Sequence>');
      }
      // Une seule CaptionCollection/CaptionMap pour tout le projet (comme en réel).
      parts.push('<CaptionCollection ObjectID="' + id() + '"><CaptionMap>' + capIds.map((c, i) => '<CaptionMapItem><First>' + (i * TICK) + '</First><Second ObjectRef="' + c + '"/></CaptionMapItem>').join('') + '</CaptionMap></CaptionCollection>');
      const xml = '<?xml version="1.0" encoding="UTF-8"?><PremiereData>' + parts.join('') + '</PremiereData>';
      const mo = xml.length / (1024 * 1024);
      const tp = performance.now(); new DOMParser().parseFromString(xml, 'text/xml'); const parseMs = Math.round(performance.now() - tp); // coût partagé, préexistant
      const t0 = performance.now(); const res = prpAnalyser(xml); const ms = Math.round(performance.now() - t0);
      const nST = res.archi.soustitresImportes.lus; // NIVEAU PROJET
      return { mo: Math.round(mo * 10) / 10, ms, parseMs, nSeq: res.archi.sequences.length, nST };
    });
    console.log('    → ' + mesure.mo + ' Mo · prpAnalyser ' + mesure.ms + ' ms (dont parse partagé ' + mesure.parseMs + ' ms → extraction audio+archi ' + (mesure.ms - mesure.parseMs) + ' ms) · ' + mesure.nSeq + ' séquences · ' + mesure.nST + ' sous-titres lus');
    ok('coût mesuré et affiché (prpAnalyser termine sous 30 s sur XML réaliste)', mesure.ms < 30000 && mesure.nSeq > 0 && mesure.nST > 0);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } finally {
    await ctx.close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

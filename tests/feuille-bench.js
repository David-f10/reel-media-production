'use strict';
// Banc NODE — Lot 1a : le tuyau du séquencier (netlify/functions/feuille.js).
// On teste le VRAI handler + le VRAI authFonction ; on ne stubbe que les vérificateurs feuilles
// (_auth.verifyUser, _review.verifyReview) et le store Blobs (en mémoire, comptant). Aucun réseau.
//
//   CLOISONNEMENT (chacune mordante — voir « régression » en commentaire) :
//     #1 client (aucun en-tête membre, aucun jeton) → 401
//     #2 jeton de review (pas un membre)            → 401   (kind !== 'member')
//     #3 membre en accès 'Externe'                  → 403   ⛔ garde du lot
//     #4 membre 'Complet'                           → 200
//   MESURE (mordante) :
//     #5 1 sauvegarde = { set:1, get:0, list:0, delete:0 }
//     #6 1 relecture  = { get:1, set:0, list:0, delete:0 }
//   TUYAU :
//     #7 écrire → relire → le texte revient ; enveloppe DÉFINITIVE normalisée (une news, lieu/lie absents)
//     #8 id invalide → 400 ; corps > 200 Ko → 413

const path = require('path');

// ── stubs par le cache de modules (chemins absolus résolus comme feuille.js les require) ──
function stub(rel, exports) {
  const p = require.resolve(path.join(__dirname, '..', 'netlify', 'functions', rel));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
}
// store Blobs en mémoire : get/setJSON ciblés (le handler les enveloppe dans SON compteur → _ops)
const mem = new Map();
stub('_blobs.js', { getFeuilleStore: () => ({
  get: async (k, o) => { if (mem.__fail) throw new Error('lecture Blobs en panne'); const v = mem.get(k); return v == null ? null : (o && o.type === 'json' ? JSON.parse(v) : v); },
  setJSON: async (k, val) => { mem.set(k, JSON.stringify(val)); },
  set: async (k, val) => { mem.set(k, String(val)); },
  delete: async (k) => { mem.delete(k); },
  // list fonctionnel pour le JOURNAL (lot 2) ; les assertions de mesure gardent list===0 sur le chemin doc.
  list: async (opt) => { const prefix = (opt && opt.prefix) || ''; const blobs = []; for (const k of mem.keys()) { if (typeof k === 'string' && k.startsWith(prefix)) blobs.push({ key: k }); } return { blobs }; },
}) });
// verifyUser : code 'OK' → membre Complet ; code 'EXT' → membre Externe ; sinon refus
stub('_auth.js', { verifyUser: async ({ id, code }) => {
  if (id && code === 'OK') return { ok: true, user: { id, nom: 'Membre', role: 'Journaliste', acces: 'Complet' } };
  if (id && code === 'EXT') return { ok: true, user: { id, nom: 'Restreint', role: 'Journaliste', acces: 'Externe' } };
  return { ok: false, error: 'refus' };
} });
// verifyReview : jeton 'REV' reconnu (c'est un jeton de review, PAS un membre)
stub('_review.js', { verifyReview: (tok) => tok === 'REV' ? { ok: true, code: 'ZZZ99', sujetId: 'deadbeefdeadbeefdeadbeefdeadbeef' } : { ok: false } });

const { handler } = require(path.join(__dirname, '..', 'netlify', 'functions', 'feuille.js'));

let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };
const ID = 'deadbeefdeadbeefdeadbeefdeadbeef';
async function call(method, { id = ID, rm, review, body, q } = {}) {
  const headers = {};
  if (rm) { headers['x-rm-id'] = rm.id; headers['x-rm-code'] = rm.code; }
  if (review) headers['x-review-token'] = review;
  const ev = { httpMethod: method, headers, queryStringParameters: { id, ...(q || {}) }, body: body == null ? '' : (typeof body === 'string' ? body : JSON.stringify(body)) };
  const r = await handler(ev);
  let j = {}; try { j = JSON.parse(r.body || '{}'); } catch {}
  return { status: r.statusCode, j };
}

(async () => {
  console.log('\n\x1b[1mCLOISONNEMENT\x1b[0m');
  const c1 = await call('GET', {});                               // aucun en-tête → client
  ok('⛔ #1 client (aucune identité) → 401 [' + c1.status + ']', c1.status === 401);
  const c2 = await call('GET', { review: 'REV' });                // jeton de review
  ok('⛔ #2 jeton de review → 401 (pas un membre) [' + c2.status + ']', c2.status === 401);
  const c3 = await call('GET', { rm: { id: 'm1', code: 'EXT' } }); // membre Externe
  ok('⛔ #3 membre Externe → 403 [' + c3.status + ']', c3.status === 403);
  const c4 = await call('GET', { rm: { id: 'm1', code: 'OK' } });  // membre Complet
  ok('#4 membre Complet → 200 [' + c4.status + ']', c4.status === 200);
  // Régression #3 : si feuille.js ne testait pas acces==='Externe', c3 rendrait 200 → cette ligne tombe.
  // Régression #2 : si feuille.js acceptait kind!=='member', c2 rendrait 200 → #2 tombe.

  console.log('\n\x1b[1mMESURE (ops Blobs par requête)\x1b[0m');
  const sv = await call('PUT', { rm: { id: 'm1', code: 'OK' }, body: { feuille: { news: [{ texte: 'Bonjour le monde' }] } } });
  ok('⛔ #5 sauvegarde = set:1, get:0, list:0, delete:0 [' + JSON.stringify(sv.j._ops) + ']',
    sv.status === 200 && sv.j._ops && sv.j._ops.set === 1 && sv.j._ops.get === 0 && sv.j._ops.list === 0 && sv.j._ops.delete === 0);
  const ld = await call('GET', { rm: { id: 'm1', code: 'OK' } });
  ok('⛔ #6 relecture = get:1, set:0, list:0, delete:0 [' + JSON.stringify(ld.j._ops) + ']',
    ld.status === 200 && ld.j._ops && ld.j._ops.get === 1 && ld.j._ops.set === 0 && ld.j._ops.list === 0 && ld.j._ops.delete === 0);
  // Régression #5 : un read-before-write (store.get avant setJSON) ferait get:1 → #5 tombe.

  console.log('\n\x1b[1mTUYAU (aller-retour + enveloppe définitive)\x1b[0m');
  const f = ld.j.feuille;
  ok('#7 écrire → relire → le texte revient', f && f.news && f.news[0] && f.news[0].texte === 'Bonjour le monde');
  ok('#7 enveloppe définitive : format/version/id, UNE news, lieu/lie absents (1b additif)',
    f && f.format === 'feuille-ecriture' && f.version === 1 && f.id === ID && Array.isArray(f.news) && f.news.length === 1 && f.news[0].lieu === undefined);

  console.log('\n\x1b[1mENVELOPPE 1b (additif : elements + musique)\x1b[0m');
  const env = { feuille: { musique: 'https://exemple/mus', news: [{ texte: 'un deux trois quatre', elements: [
    { type: 'Vidéo', debut: 1, fin: 2, lien: 'https://v', voixOff: true, sonBase: false, legende: 'plan' },
    { type: 'PasDansLaPalette', debut: 0, fin: 'x', bidon: 42 },   // type inconnu → défaut (lot 0 : accroche) ; fin invalide → null ; champ parasite ignoré
  ] }] } };
  const sv2 = await call('PUT', { rm: { id: 'm1', code: 'OK' }, body: env });
  ok('⛔ #9 sauvegarde enrichie reste 1 set, 0 get/list/delete [' + JSON.stringify(sv2.j._ops) + ']',
    sv2.status === 200 && sv2.j._ops.set === 1 && sv2.j._ops.get === 0 && sv2.j._ops.list === 0 && sv2.j._ops.delete === 0);
  const ld2 = await call('GET', { rm: { id: 'm1', code: 'OK' } });
  const F = ld2.j.feuille, els = F && F.news && F.news[0] && F.news[0].elements;
  ok('#9 musique globale + elements round-trip', F && F.musique === 'https://exemple/mus' && Array.isArray(els) && els.length === 2);
  ok('#9 Vidéo : lien + voixOff/sonBase + ancrage {debut,fin} conservés',
    els && els[0].type === 'Vidéo' && els[0].lien === 'https://v' && els[0].voixOff === true && els[0].sonBase === false && els[0].debut === 1 && els[0].fin === 2);
  ok('#9 type inconnu → défaut « Étiquette d\'accroche » (lot 0) ; fin invalide → null ; champ parasite retiré',
    els && els[1].type === "Étiquette d'accroche" && els[1].fin === null && els[1].bidon === undefined);

  console.log('\n\x1b[1mLOT 0 — PALETTE SERVEUR ALIGNÉE (perte de données active)\x1b[0m');
  // ⛔ Les 7 types du lot 8 DOIVENT survivre à l'aller-retour. AVANT le lot 0, Facecam/Voix off/Son d'origine
  // (hors ancienne palette) retombaient en défaut à la sauvegarde → perte en prod. Mordant : remettre l'ancienne
  // palette dans feuille.js fait retomber ces 3 types → cette assertion rougit.
  const SEPT = ["Étiquette d'accroche", 'Photo', 'Vidéo', 'Facecam', 'Texte curation', 'Voix off', "Son d'origine"];
  const envT = { feuille: { news: [{ texte: 'a b c d e f g h', elements: SEPT.map((t, i) => ({ cle: 'e' + i, type: t, debut: i, fin: i })) }] } };
  await call('PUT', { rm: { id: 'm1', code: 'OK' }, body: envT });
  const ldT = await call('GET', { rm: { id: 'm1', code: 'OK' } });
  const elsT = ldT.j.feuille.news[0].elements, typesT = elsT.map(e => e.type);
  ok('⛔ #L0-1 les 7 types du lot 8 survivent à l\'aller-retour serveur [' + JSON.stringify(typesT) + ']',
    SEPT.every((t, i) => typesT[i] === t));
  ok('⛔ #L0-2 les 3 régimes/Facecam ne retombent PAS en défaut [Facecam=' + typesT[3] + ' VoixOff=' + typesT[5] + ' Son=' + typesT[6] + ']',
    typesT[3] === 'Facecam' && typesT[5] === 'Voix off' && typesT[6] === "Son d'origine");
  // migration à la lecture des ANCIENS types (zéro perte) : Chiffre/Citation → Texte curation, Fiche → accroche.
  const envM = { feuille: { news: [{ texte: 'a b c', elements: [
    { cle: 'm0', type: 'Chiffre', debut: 0, fin: 0 }, { cle: 'm1', type: 'Citation', debut: 1, fin: 1 }, { cle: 'm2', type: 'Fiche', debut: 2, fin: 2 } ] }] } };
  await call('PUT', { rm: { id: 'm1', code: 'OK' }, body: envM });
  const ldM = await call('GET', { rm: { id: 'm1', code: 'OK' } });
  const typesM = ldM.j.feuille.news[0].elements.map(e => e.type);
  ok('#L0-3 anciens types migrés : Chiffre/Citation → Texte curation, Fiche → accroche [' + JSON.stringify(typesM) + ']',
    typesM[0] === 'Texte curation' && typesM[1] === 'Texte curation' && typesM[2] === "Étiquette d'accroche");

  console.log('\n\x1b[1mBORNES\x1b[0m');
  const bad = await call('GET', { id: 'pas-un-id', rm: { id: 'm1', code: 'OK' } });
  ok('#8 id invalide → 400 [' + bad.status + ']', bad.status === 400);
  const gros = await call('PUT', { rm: { id: 'm1', code: 'OK' }, body: '{"feuille":{"news":[{"texte":"' + 'x'.repeat(210 * 1024) + '"}]}}' });
  ok('#8 corps > 200 Ko → 413 [' + gros.status + ']', gros.status === 413);

  console.log('\n\x1b[1mPERTE DE DONNÉES (lecture en panne ≠ feuille absente)\x1b[0m');
  await call('PUT', { rm: { id: 'm1', code: 'OK' }, body: { feuille: { news: [{ texte: 'SEQUENCIER REEL' }] } } });
  mem.__fail = true;
  const panne = await call('GET', { rm: { id: 'm1', code: 'OK' } });
  mem.__fail = false;
  ok('⛔ #10 lecture en panne → ok:false, PAS ok:true/feuille:null [' + panne.status + '/' + JSON.stringify(panne.j.ok) + ']',
    panne.status >= 500 && panne.j.ok === false);
  // Régression : rétablir « .get(...).catch(()=>null) » dans feuille.js → 200 ok:true feuille:null → #10 rouge.
  const sain = await call('GET', { rm: { id: 'm1', code: 'OK' } });
  ok('#10 lecture saine après panne → le séquencier réel est toujours là', sain.status === 200 && sain.j.ok === true && sain.j.feuille && sain.j.feuille.news[0].texte === 'SEQUENCIER REEL');

  console.log('\n\x1b[1mRELECTURE (lot 2 : journal ajout-seul, auteur serveur, mesure, cloisonnement)\x1b[0m');
  const JQ = { action: 'journal' }, RQ = { action: 'relecture' };
  // R1 : auteur ESTAMPILLÉ SERVEUR — le corps tente prenom:'PIRATE', l'entrée doit porter le compte authentifié.
  const a1 = await call('POST', { rm: { id: 'm1', code: 'OK' }, q: JQ, body: { type: 'barrer', a: 0, b: 3, vise: 'abc', prenom: 'PIRATE' } });
  ok('⛔ #11 journal : auteur estampillé SERVEUR, jamais le corps [' + (a1.j.entree && a1.j.entree.prenom) + ']', a1.status === 200 && a1.j.entree && a1.j.entree.prenom === 'Membre');
  ok('⛔ #11 append = 1 set, 0 get/list/delete [' + JSON.stringify(a1.j._ops) + ']', a1.j._ops.set === 1 && a1.j._ops.get === 0 && a1.j._ops.list === 0 && a1.j._ops.delete === 0);
  // R2 : AJOUT SEUL — une 2e entrée n'écrase pas la 1re
  await call('POST', { rm: { id: 'm1', code: 'OK' }, q: JQ, body: { type: 'commenter', a: 0, b: 3, vise: 'abc', texte: 'revois ça' } });
  const jr = await call('GET', { rm: { id: 'm1', code: 'OK' }, q: { journal: '1' } });
  ok('⛔ #12 journal en ajout seul : 2 entrées présentes [' + (jr.j.journal || []).length + ']', jr.status === 200 && (jr.j.journal || []).length === 2);
  ok('#12 lecture journal utilise list (1), pas le chemin doc [' + JSON.stringify(jr.j._ops) + ']', jr.j._ops.list === 1);
  // R3 : type inconnu → 400 ; ajouter sans texte → 400
  const bad1 = await call('POST', { rm: { id: 'm1', code: 'OK' }, q: JQ, body: { type: 'inconnu' } });
  const bad2 = await call('POST', { rm: { id: 'm1', code: 'OK' }, q: JQ, body: { type: 'ajouter', a: 0, b: 0, vise: 'x' } });
  ok('#13 type inconnu → 400 ; ajouter sans texte → 400 [' + bad1.status + '/' + bad2.status + ']', bad1.status === 400 && bad2.status === 400);
  // R4 : enRelecture dérivé des marqueurs ouvert/ferme
  await call('POST', { rm: { id: 'm1', code: 'OK' }, q: RQ, body: { ouvrir: true } });
  const o1 = await call('GET', { rm: { id: 'm1', code: 'OK' }, q: { journal: '1' } });
  await call('POST', { rm: { id: 'm1', code: 'OK' }, q: RQ, body: { ouvrir: false } });
  const o2 = await call('GET', { rm: { id: 'm1', code: 'OK' }, q: { journal: '1' } });
  ok('⛔ #14 relecture : ouvrir → enRelecture true, fermer → false [' + o1.j.enRelecture + '/' + o2.j.enRelecture + ']', o1.j.enRelecture === true && o2.j.enRelecture === false);
  // R5 : cloisonnement sur les routes journal — un Externe ne peut pas annoter
  const ext = await call('POST', { rm: { id: 'm1', code: 'EXT' }, q: JQ, body: { type: 'valide' } });
  ok('⛔ #15 POST journal d\'un Externe → 403 [' + ext.status + ']', ext.status === 403);

  console.log('\n\x1b[1mROUTE B — PERSISTANCE v2 (blocs/runs + projection) + ARCHIVE v1\x1b[0m');
  const IDV = 'cafecafecafecafecafecafecafecafe';
  // #V1 : enregistrer une enveloppe v2 → stockée en v2, projection RECALCULÉE depuis les runs, blocs conservés
  const envV2 = { feuille: { version: 2, musique: 'https://m', blocks: [
    { id: 'b0', type: 'titre', runs: [{ t: 'Le titre' }] },
    { id: 'b1', type: 'p', align: 'center', indent: 2, runs: [{ t: 'un ' }, { t: 'gras', b: true }, { t: ' fin' }] },
  ], news: [{ texte: 'ignorée', elements: [{ type: 'Photo', debut: 0, fin: 1 }] }] } };
  const svV = await call('PUT', { id: IDV, rm: { id: 'm1', code: 'OK' }, body: envV2 });
  ok('⛔ #V1 sauvegarde v2 = 1 set, 0 get (pas d\'archive) [' + JSON.stringify(sv.j._ops) + ']', svV.status === 200 && svV.j._ops.set === 1 && svV.j._ops.get === 0);
  const ldV = await call('GET', { id: IDV, rm: { id: 'm1', code: 'OK' } });
  const FV = ldV.j.feuille;
  ok('⛔ #V2 relu en v2 : blocs conservés (titre/p + align + indent + runs) + projection recalculée',
    FV && FV.version === 2 && Array.isArray(FV.blocks) && FV.blocks[0].type === 'titre' && FV.blocks[1].align === 'center' && FV.blocks[1].indent === 2
    && FV.blocks[1].runs.some(r => r.b) && FV.texte === 'Le titre\nun gras fin' && FV.news[0].texte === FV.texte);

  // #V3 : ARCHIVE — un doc stocké en v1, puis une sauvegarde v2 avec ?archive=1 → le v1 est copié sous .../v1
  const IDA = 'beadbeadbeadbeadbeadbeadbeadbead';
  await call('PUT', { id: IDA, rm: { id: 'm1', code: 'OK' }, body: { feuille: { news: [{ texte: 'ancien texte v1', elements: [] }] } } });
  const arch = await call('PUT', { id: IDA, rm: { id: 'm1', code: 'OK' }, q: { archive: '1' }, body: envV2 });
  const v1Archive = mem.get('feuille/' + IDA + '/v1');
  ok('⛔ #V3 archive : la sauvegarde v2 avec ?archive=1 copie l\'ancien v1 sous .../v1 (1 get + 2 set, une fois) [' + JSON.stringify(arch.j._ops) + ']',
    arch.status === 200 && arch.j._ops.get === 1 && arch.j._ops.set === 2 && !!v1Archive && JSON.parse(v1Archive).version === 1 && /ancien texte v1/.test(v1Archive));
  const ldA = await call('GET', { id: IDA, rm: { id: 'm1', code: 'OK' } });
  ok('⛔ #V3 après archive : la clé principale est bien le v2', ldA.j.feuille && ldA.j.feuille.version === 2);

  console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  process.exit(fails ? 1 : 0);
})();

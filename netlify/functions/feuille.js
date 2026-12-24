// netlify/functions/feuille.js
// Lot 1a — LE TUYAU du séquencier « Feuille d'écriture ». Stockage Netlify Blobs (store « feuilles »),
// clé DIRECTE feuille/<sujetId>. RIEN dans Notion (seules les cases d'état y restent, hors de cette fonction).
//
//   GET  ?id=<sujetId>              → relecture : { ok, feuille|null, _ops }      (1 get, 0 set/list/delete)
//   PUT  ?id=<sujetId>  body {feuille} → sauvegarde : { ok, _ops }               (1 set, 0 get/list/delete)
//
// CLOISONNEMENT (fail-closed, reprouvé à chaque lot) :
//   • authFonction n'admet qu'un MEMBRE (en-têtes x-rm-id + x-rm-code) ou un jeton de review ; un client
//     (client.html) n'a NI l'un NI l'autre → 401. On exige en plus kind==='member' : un jeton de review
//     (visionnage client) n'ouvre JAMAIS un séquencier.
//   • Un membre en accès 'Externe' (« seulement ses cartes ») ne voit JAMAIS un séquencier → 403.
//     C'est la garde que le banc rend mordante : l'enlever laisse passer un Externe.
//
// MESURE (lot 1a) : le store est enveloppé dans un COMPTEUR ; la réponse porte _ops {get,set,list,delete}
// pour la requête courante. Champ de banc d'essai, retiré en 1b. Une sauvegarde DOIT valoir 1 set, 0 reste.
//
// ⚠️ Le textarea de 1a n'est PAS le produit fini : c'est un banc d'essai du stockage et du cloisonnement,
//    remplacé par la vraie surface d'écriture en 1b. L'enveloppe stockée est DÉFINITIVE (1b additif, 0 migration).

const { getFeuilleStore } = require('./_blobs');
const { authFonction } = require('./_funcauth');

const MAX_FEUILLE = 200 * 1024;     // 200 Ko de JSON : très au-dessus d'un séquencier (dizaines de Ko), très en dessous des 500 Ko/requête
const MAX_TEXTE = 100000, MAX_BLOC = 20000, MAX_NOM = 200, MAX_DATE = 20;
const MAX_ELS = 100, MAX_LIEN = 2000, MAX_LEG = 300;                // lot 1b : éléments posés sur des indices de mots
// Lot 0 — PALETTE ALIGNÉE sur le client (lot 8). AVANT, le serveur ne connaissait que l'ancienne palette, et
// normElement faisait retomber TOUT type hors liste sur 'Fiche' : Facecam, Voix off et Son d'origine (absents ici)
// étaient DÉTRUITS à chaque sauvegarde (vérifié par exécution). Désormais les 7 types du lot 8 survivent, et les
// anciens types migrent à la lecture — même table que le client (FE_MIGRE) — sans écrire de valeur fausse.
const PALETTE = new Set(["Étiquette d'accroche", 'Photo', 'Vidéo', 'Facecam', 'Texte curation', 'Voix off', "Son d'origine"]);
const MIGRE_TYPE = { 'Chiffre': 'Texte curation', 'Citation': 'Texte curation', 'Fiche': "Étiquette d'accroche" };
const DEFAUT_TYPE = "Étiquette d'accroche";
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const idxOuNull = (v) => Number.isInteger(v) && v >= 0 && v <= 100000 ? v : null;
const normId = (s) => String(s || '').replace(/-/g, '').toLowerCase();
const idOk = (s) => /^[0-9a-f]{32}$/.test(normId(s));

// ── Lot 2 — RELECTURE. Journal EN AJOUT SEUL : une entrée = une clé Blobs (feuille/<id>/j/<ts>_<rand>),
// jamais mutée ni supprimée (deux chefs qui annotent ne s'écrasent pas). L'AUTEUR est estampillé SERVEUR
// depuis le compte authentifié (jamais le corps). État « en relecture » DÉRIVÉ du dernier marqueur ouvert/ferme
// (aucun stockage séparé → la lecture du doc reste 1 get). Le VERROU de texte est CÔTÉ NAVIGATEUR (cf. index.html).
const JOURNAL_TYPES = new Set(['barrer', 'ajouter', 'commenter', 'valide']);   // (ouvert/ferme passent par action=relecture)
const JSUG = new Set(['barrer', 'ajouter', 'commenter']);
const MAX_VISE = 2000, MAX_CTX = 40, MAX_DEC = 3000;
const DEC_ETATS = new Set(['acceptee', 'annulee', 'lue', 'ne_s_applique_plus']);
const rnd6 = () => Math.random().toString(16).slice(2, 8) + Math.random().toString(16).slice(2, 6);
// Clé de journal MONOTONE : <ts>_<seq>_<rnd>. Le compteur _seq (par instance) garantit l'ordre d'INSERTION
// même quand deux entrées tombent dans la même milliseconde (sinon le tri par <ts>_<rnd> est non déterministe
// et « ouvert/ferme » peut s'inverser). _rnd garde la clé unique entre instances à froid. L'ordre dérive donc
// de la séquence, jamais du hasard.
let _seq = 0;
const jcle = (id) => 'feuille/' + normId(id) + '/j/' + String(Date.now()).padStart(15, '0') + '_' + String(_seq++).padStart(9, '0') + '_' + rnd6();
// lecture du journal : list + N get (NON périodique : à l'ouverture et au push, jamais en boucle). Pas sur le chemin de sauvegarde.
async function journalDe(store, id) {
  const res = await store.list({ prefix: 'feuille/' + normId(id) + '/j/' });
  const keys = (res && res.blobs ? res.blobs.map(b => b.key) : []).sort();
  const J = []; for (const k of keys) { const e = await store.get(k, { type: 'json' }); if (e) J.push(e); } return J;
}
const enRelectureDe = (J) => { const m = (J || []).filter(e => e.type === 'ouvert' || e.type === 'ferme').pop(); return !!m && m.type === 'ouvert'; };
// décisions du JOURNALISTE (acceptée/annulée/lue/ne s'applique plus), gardées AVEC le doc (sa couche à lui).
function normDecisions(d) {
  const o = (d && typeof d === 'object') ? d : {}; const out = {}; let n = 0;
  for (const k of Object.keys(o)) { if (n++ >= MAX_DEC) break; const v = o[k] || {}; if (!DEC_ETATS.has(v.etat)) continue;
    out[String(k).slice(0, 64)] = { etat: v.etat, ...(v.avant != null ? { avant: str(v.avant, MAX_TEXTE) } : {}), ...(v.apres != null ? { apres: str(v.apres, MAX_TEXTE) } : {}) }; }
  return out;
}

// Compteur d'opérations Blobs (mesure 1a) : n'ajoute aucun appel, il compte ceux de la fonction.
function compteur(store) {
  const ops = { get: 0, set: 0, list: 0, delete: 0 };
  return {
    ops,
    get: (...a) => { ops.get++; return store.get(...a); },
    setJSON: (...a) => { ops.set++; return store.setJSON(...a); },
    set: (...a) => { ops.set++; return store.set(...a); },
    delete: (...a) => { ops.delete++; return store.delete(...a); },
    list: (...a) => { ops.list++; return store.list(...a); },
  };
}

// Enveloppe DÉFINITIVE, validée et bornée. UNE seule entrée news ; lieu/lie vides (décidé).
// Lot 1b (ADDITIF, zéro migration) : news[0].elements (palette posée sur indices de mots) + musique globale.
// Un élément : { cle, type∈PALETTE, debut, fin (indices de mots | null), lien, voixOff, sonBase, legende }.
function normElement(e) {
  const o = (e && typeof e === 'object') ? e : {};
  return {
    cle: /^[a-z0-9_]{1,40}$/i.test(String(o.cle || '')) ? String(o.cle) : ('e_' + Math.random().toString(36).slice(2, 10)),
    type: PALETTE.has(o.type) ? o.type : (MIGRE_TYPE[o.type] || DEFAUT_TYPE),   // lot 0 : 7 types conservés ; anciens migrés
    debut: idxOuNull(o.debut),
    fin: idxOuNull(o.fin),
    lien: str(o.lien, MAX_LIEN),
    voixOff: o.voixOff === true,
    sonBase: o.sonBase === true,
    legende: str(o.legende, MAX_LEG),
  };
}
// ── Route B — enveloppe v2 (éditeur riche) : blocs/runs + PROJECTION plate. L'ancrage des éléments reste en indices
// de mots sur la projection (normElement inchangé). La projection est RECALCULÉE depuis les runs côté serveur (on ne
// fait pas confiance à une projection envoyée). Additif : v1 reste accepté tel quel (zéro migration de masse).
const BLOC_TYPES = new Set(['p', 'titre', 'question', 'ul', 'ol', 'check']);
const ALIGNS = new Set(['center', 'right']);
const MAX_BLOCS = 2000, MAX_RUNS = 400;
function normRun(r) { const o = (r && typeof r === 'object') ? r : {}; const out = { t: str(o.t, MAX_TEXTE) }; if (o.b === true) out.b = true; if (o.i === true) out.i = true; if (o.u === true) out.u = true; return out; }
function normBloc(b) {
  const o = (b && typeof b === 'object') ? b : {};
  const runs = (Array.isArray(o.runs) ? o.runs.slice(0, MAX_RUNS) : []).map(normRun);
  const out = { id: /^[a-z0-9_]{1,40}$/i.test(String(o.id || '')) ? String(o.id) : ('b_' + Math.random().toString(36).slice(2, 8)), type: BLOC_TYPES.has(o.type) ? o.type : 'p', runs: runs.length ? runs : [{ t: '' }] };
  if (ALIGNS.has(o.align)) out.align = o.align;
  const ind = parseInt(o.indent, 10); if (ind >= 1 && ind <= 6) out.indent = ind;
  return out;
}
const projectionDe = (blocks) => blocks.map(b => (b.runs || []).map(r => r.t || '').join('')).join('\n');
function normaliserFeuilleV2(src, id) {
  const blocks = (Array.isArray(src.blocks) ? src.blocks.slice(0, MAX_BLOCS) : []).map(normBloc);
  const projection = projectionDe(blocks).slice(0, MAX_TEXTE);
  const n0 = Array.isArray(src.news) && src.news[0] && typeof src.news[0] === 'object' ? src.news[0] : {};
  const els = Array.isArray(n0.elements) ? n0.elements.slice(0, MAX_ELS).map(normElement) : [];
  return {
    format: 'feuille-ecriture', version: 2, id: normId(id),
    blocks, texte: projection,
    musique: str(src.musique, MAX_LIEN), decisions: normDecisions(src.decisions),
    news: [{ texte: projection, elements: els }],
  };
}
function normaliserFeuille(f, id) {
  const src = (f && typeof f === 'object') ? f : {};
  if (src.version === 2 && Array.isArray(src.blocks)) return normaliserFeuilleV2(src, id);   // route B : v2
  const n0 = Array.isArray(src.news) && src.news[0] && typeof src.news[0] === 'object' ? src.news[0] : {};
  const els = Array.isArray(n0.elements) ? n0.elements.slice(0, MAX_ELS).map(normElement) : [];
  return {
    format: 'feuille-ecriture',
    version: 1,
    id: normId(id),
    nom: str(src.nom, MAX_NOM),
    date: str(src.date, MAX_DATE),
    intro: str(src.intro, MAX_BLOC),
    fin: str(src.fin, MAX_BLOC),
    musique: str(src.musique, MAX_LIEN),          // 1b : lien musique GLOBAL (optionnel) sur tout le film
    decisions: normDecisions(src.decisions),       // lot 2 : décisions du journaliste (acceptée/annulée/lue)
    news: [{ texte: str(n0.texte, MAX_TEXTE), elements: els }],
  };
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-rm-id, x-rm-code',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  const method = event.httpMethod;
  if (method !== 'GET' && method !== 'PUT' && method !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ ok: false, error: 'Method not allowed' }) };
  }

  const id = (event.queryStringParameters && event.queryStringParameters.id) || '';
  if (!idOk(id)) {
    return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'Séquencier inconnu (id)' }) };
  }

  // Corps (PUT/POST) : taille bornée AVANT parse (anti-charge).
  let body = {};
  if (method === 'PUT' || method === 'POST') {
    const raw = event.body || '';
    if (raw.length > MAX_FEUILLE) {
      return { statusCode: 413, headers, body: JSON.stringify({ ok: false, error: 'Charge trop lourde' }) };
    }
    try { body = JSON.parse(raw || '{}'); }
    catch { return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'JSON invalide' }) }; }
  }

  // ── CLOISONNEMENT ── membre uniquement ; jamais un client (aucun en-tête membre), jamais un jeton de review.
  const az = await authFonction(event, body, {});
  if (!az.ok || az.kind !== 'member' || !az.user) {
    return { statusCode: 401, headers, body: JSON.stringify({ ok: false, error: 'Authentification requise' }) };
  }
  // ⛔ Un membre en accès 'Externe' ne voit JAMAIS un séquencier. Garde mordante (ne pas retirer).
  // CHOIX DE CALENDRIER, pas un principe : on finalise et on teste la feuille pour l'ÉQUIPE avant de l'ouvrir
  // aux CLIENTS. Quand ce sera le cas, on N'ASSOUPLIT PAS cette garde : on écrit une fonction de lane client à
  // côté (modèle : sequencier-doc.js + valider-sequencier-client.js), en LECTURE SEULE — un client relit et
  // valide, il n'annote pas et n'écrit jamais dans le texte. Les deux lanes de HAVANA restent séparées.
  if (az.user.acces === 'Externe') {
    return { statusCode: 403, headers, body: JSON.stringify({ ok: false, error: 'Accès restreint : séquencier non visible' }) };
  }

  let store;
  try { store = compteur(getFeuilleStore()); }
  catch (e) { return { statusCode: 500, headers, body: JSON.stringify({ ok: false, step: 'store', error: e.message }) }; }

  const cle = 'feuille/' + normId(id);
  const action = (event.queryStringParameters && event.queryStringParameters.action) || '';
  const veutJournal = !!(event.queryStringParameters && event.queryStringParameters.journal);
  const ok200 = (obj) => ({ statusCode: 200, headers, body: JSON.stringify({ ok: true, ...obj, _ops: store.ops }) });
  const err = (code, msg) => ({ statusCode: code, headers, body: JSON.stringify({ ok: false, error: msg, _ops: store.ops }) });
  try {
    // ── GET ?journal=1 : journal (list + N get, NON périodique) + état en-relecture dérivé ──
    if (method === 'GET' && veutJournal) {
      const J = await journalDe(store, id);
      return ok200({ journal: J, enRelecture: enRelectureDe(J) });
    }
    // ── GET : charge le doc. 1 get ; JAMAIS de list() ──
    if (method === 'GET') {
      // ⚠️ PERTE DE DONNÉES : une lecture qui ÉCHOUE ne doit JAMAIS être présentée comme « feuille absente ».
      // Sinon l'UI croit à une feuille vide et la sauvegarde suivante ÉCRASE le séquencier réel encore en base.
      // On laisse le throw remonter au catch extérieur → 500 ok:false (distinct de ok:true feuille:null).
      // store.get renvoie null UNIQUEMENT quand la clé est réellement absente (première ouverture).
      const feuille = await store.get(cle, { type: 'json' });
      return ok200({ feuille: feuille || null });
    }
    // ── POST ?action=relecture : marqueur ouvert/ferme (ajout seul, 1 set, auteur SERVEUR) ──
    if (method === 'POST' && action === 'relecture') {
      const E = { id: Date.now().toString(36) + rnd6(), type: body && body.ouvrir === true ? 'ouvert' : 'ferme', prenom: az.user.nom || '', heure: new Date().toISOString() };
      await store.setJSON(jcle(id), E);
      return ok200({ entree: E });
    }
    // ── POST ?action=journal : une suggestion/validation (ajout seul, 1 set, auteur SERVEUR) ──
    if (method === 'POST' && action === 'journal') {
      const t = body && body.type;
      if (!JOURNAL_TYPES.has(t)) return err(400, 'type de suggestion inconnu');
      // ⛔ prénom = compte authentifié, JAMAIS le corps (intégrité : on ne signe pas à la place d'un autre).
      const E = { id: Date.now().toString(36) + rnd6(), type: t, prenom: az.user.nom || '', heure: new Date().toISOString() };
      if (JSUG.has(t)) { E.zone = 'news'; E.a = Math.max(0, +(body.a) || 0); E.b = Math.max(0, +(body.b) || 0);
        E.vise = str(body.vise, MAX_VISE); E.avant = str(body.avant, MAX_CTX); E.apres = str(body.apres, MAX_CTX); }
      if (t === 'ajouter' || t === 'commenter') { E.texte = str(body.texte, MAX_TEXTE); if (!E.texte.trim()) return err(400, 'texte vide'); }
      await store.setJSON(jcle(id), E);
      return ok200({ entree: E });
    }
    // ── PUT : sauvegarde du doc. Écriture CIBLÉE unique (1 set, aucun read-before-write → aucun get) ──
    if (method === 'PUT') {
      const feuille = normaliserFeuille(body.feuille, id);
      // Route B — ARCHIVE v1 À LA PREMIÈRE MIGRATION, et seulement là (le client envoie ?archive=1 une seule fois).
      // On lit le doc stocké, et s'il est en v1 on le copie sous feuille/<id>/v1 AVANT d'écrire le v2. Le surcoût
      // (1 get + 1 set) ne frappe que cette unique sauvegarde ; une sauvegarde ordinaire reste 1 set, 0 get.
      if (event.queryStringParameters && event.queryStringParameters.archive === '1') {
        const ancien = await store.get(cle, { type: 'json' });
        if (ancien && ancien.version !== 2) await store.setJSON(cle + '/v1', ancien);
      }
      await store.setJSON(cle, feuille);
      return ok200({});
    }
    return err(404, 'route inconnue');
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, step: 'blobs', error: e.message, _ops: store.ops }) };
  }
};

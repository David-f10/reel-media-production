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
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const normId = (s) => String(s || '').replace(/-/g, '').toLowerCase();
const idOk = (s) => /^[0-9a-f]{32}$/.test(normId(s));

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

// Enveloppe DÉFINITIVE, validée et bornée. 1a n'écrit que news[0].texte depuis l'UI ; les autres champs
// existent (vides) pour que 1b soit purement additif. UNE seule entrée news ; lieu/lie vides (décidé).
function normaliserFeuille(f, id) {
  const src = (f && typeof f === 'object') ? f : {};
  const n0 = Array.isArray(src.news) && src.news[0] && typeof src.news[0] === 'object' ? src.news[0] : {};
  return {
    format: 'feuille-ecriture',
    version: 1,
    id: normId(id),
    nom: str(src.nom, MAX_NOM),
    date: str(src.date, MAX_DATE),
    intro: str(src.intro, MAX_BLOC),
    fin: str(src.fin, MAX_BLOC),
    news: [{ texte: str(n0.texte, MAX_TEXTE) }],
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
  if (method !== 'GET' && method !== 'PUT') {
    return { statusCode: 405, headers, body: JSON.stringify({ ok: false, error: 'Method not allowed' }) };
  }

  const id = (event.queryStringParameters && event.queryStringParameters.id) || '';
  if (!idOk(id)) {
    return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'Séquencier inconnu (id)' }) };
  }

  // Corps (PUT) : taille bornée AVANT parse (anti-charge).
  let body = {};
  if (method === 'PUT') {
    const raw = event.body || '';
    if (raw.length > MAX_FEUILLE) {
      return { statusCode: 413, headers, body: JSON.stringify({ ok: false, error: 'Séquencier trop lourd' }) };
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
  if (az.user.acces === 'Externe') {
    return { statusCode: 403, headers, body: JSON.stringify({ ok: false, error: 'Accès restreint : séquencier non visible' }) };
  }

  let store;
  try { store = compteur(getFeuilleStore()); }
  catch (e) { return { statusCode: 500, headers, body: JSON.stringify({ ok: false, step: 'store', error: e.message }) }; }

  const cle = 'feuille/' + normId(id);
  try {
    if (method === 'GET') {
      // ⚠️ PERTE DE DONNÉES : une lecture qui ÉCHOUE ne doit JAMAIS être présentée comme « feuille absente ».
      // Sinon l'UI croit à une feuille vide et la sauvegarde suivante ÉCRASE le séquencier réel encore en base.
      // On laisse donc le throw remonter au catch extérieur → 500 ok:false (distinct de ok:true feuille:null).
      // store.get renvoie null UNIQUEMENT quand la clé est réellement absente (première ouverture). 1 get ; JAMAIS de list().
      const feuille = await store.get(cle, { type: 'json' });
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true, feuille: feuille || null, _ops: store.ops }) };
    }
    // PUT : écriture CIBLÉE unique (1 set, aucun read-before-write → aucun get).
    const feuille = normaliserFeuille(body.feuille, id);
    await store.setJSON(cle, feuille);
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, _ops: store.ops }) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, step: 'blobs', error: e.message, _ops: store.ops }) };
  }
};

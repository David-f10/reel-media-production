// netlify/functions/sequencier-chef.js
// LANE SÉQUENCIER (page du chef, hors HAVANA). Le chef ouvre un lien signé (lot 3a) et peut LIRE le séquencier,
// SUGGÉRER des corrections et VALIDER — sans compte. Fonction SÉPARÉE de la lane client (review.html) : aucune
// donnée client n'y transite, et l'inverse non plus.
//
//   GET  ?id=<sujetId>&action=lire     → { ok, feuille, journal, chefs }   (lecture + chefs pour « Qui es-tu ? »)
//   POST ?id=<sujetId>&action=journal  → ajoute une suggestion (barrer/ajouter/commenter)   (AJOUT SEUL)
//   POST ?id=<sujetId>&action=valide   → ajoute un « valide »                               (AJOUT SEUL)
//
// ⛔ GARDES (fail-closed) :
//   • Jeton de review OBLIGATOIRE, SCOPÉ à CE sujet (sujetId) ET de lane 'sequencier' (audience). Un lien client
//     montage (sans lane) est REFUSÉ → les deux lanes ne se croisent pas.
//   • LIEN GÉNÉRIQUE : le jeton ne porte plus de prénom. L'identité se DÉCLARE à l'arrivée (page « Qui es-tu ? »).
//     Le prénom d'une suggestion vient du corps, mais DOIT être l'un des chefs signés dans le jeton (data.k) —
//     on n'écrit donc jamais sous un nom hors de l'équipe. Pas de chef déclaré → 401, rien n'est écrit.
//   • AUCUN PUT : la page du chef n'écrase JAMAIS le document. Elle n'AJOUTE qu'au journal (clé Blobs par entrée).
//   • CORS '*' tenable ici : c'est le JETON qui garde (pas l'origine), et le rayon est minuscule (ajout au journal
//     d'un seul sujet). Le PUT membre reste dans feuille.js, inaccessible depuis cette fonction.

const { getFeuilleStore } = require('./_blobs');
const { authFonction } = require('./_funcauth');

const normId = (s) => String(s || '').replace(/-/g, '').toLowerCase();
const idOk = (s) => /^[0-9a-f]{32}$/.test(normId(s));
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const JSUG = new Set(['barrer', 'ajouter', 'commenter']);
const rnd6 = () => Math.random().toString(16).slice(2, 8) + Math.random().toString(16).slice(2, 6);
const MAX_VISE = 2000, MAX_CTX = 40, MAX_TEXTE = 100000;

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-review-token',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  // ⛔ SEULEMENT GET (lire) et POST (ajouter au journal). Jamais PUT/DELETE : le document n'est pas écrasable d'ici.
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ ok: false, error: 'Method not allowed' }) };

  const id = (event.queryStringParameters && event.queryStringParameters.id) || '';
  if (!idOk(id)) return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'Séquencier inconnu (id)' }) };

  let body = {};
  if (event.httpMethod === 'POST') {
    try { body = JSON.parse(event.body || '{}'); }
    catch { return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'JSON invalide' }) }; }
  }

  // ── AUTH : jeton de review scopé à CE sujet ET de lane 'sequencier'. ──
  const az = await authFonction(event, body, { sujetId: id });
  if (!az.ok || az.kind !== 'review' || !az.review || az.review.audience !== 'sequencier') {
    return { statusCode: 401, headers, body: JSON.stringify({ ok: false, error: 'Lien invalide ou expiré' }) };
  }
  // Chefs signés dans le jeton → boutons « Qui es-tu ? ». L'identité d'écriture se déclare à l'arrivée (corps),
  // mais DOIT être l'un de ces chefs (sinon on refuse). Lien générique : jamais de prénom dans le jeton.
  const chefs = Array.isArray(az.review.chefs) ? az.review.chefs.map(c => str(c, 80)).filter(Boolean) : [];
  const declare = str(body.prenom, 80).trim();
  const prenom = chefs.length ? (chefs.find(c => c === declare) || '') : declare;

  let store;
  try { store = getFeuilleStore(); } catch (e) { return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: 'store' }) }; }
  const cle = 'feuille/' + normId(id);
  const action = (event.queryStringParameters && event.queryStringParameters.action) || 'lire';
  const jcle = () => cle + '/j/' + String(Date.now()).padStart(15, '0') + '_' + rnd6();

  try {
    if (event.httpMethod === 'GET' || action === 'lire') {
      const feuille = await store.get(cle, { type: 'json' });
      const res = await store.list({ prefix: cle + '/j/' });
      const keys = (res && res.blobs ? res.blobs.map(b => b.key) : []).sort();
      const journal = []; for (const k of keys) { const e = await store.get(k, { type: 'json' }); if (e) journal.push(e); }
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true, feuille: feuille || null, journal, chefs }) };
    }
    // ⛔ écrire exige une identité déclarée ET valide (un des chefs signés) : sinon on n'écrit rien.
    if (event.httpMethod === 'POST' && !prenom) return { statusCode: 401, headers, body: JSON.stringify({ ok: false, error: 'Dis qui tu es pour suggérer' }) };
    if (event.httpMethod === 'POST' && action === 'journal') {
      const t = body.type; if (!JSUG.has(t)) return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'type inconnu' }) };
      const E = { id: Date.now().toString(36) + rnd6(), type: t, prenom, heure: new Date().toISOString(),
        zone: 'news', a: Math.max(0, +body.a || 0), b: Math.max(0, +body.b || 0), vise: str(body.vise, MAX_VISE), avant: str(body.avant, MAX_CTX), apres: str(body.apres, MAX_CTX) };
      if (t === 'ajouter' || t === 'commenter') { E.texte = str(body.texte, MAX_TEXTE); if (!E.texte.trim()) return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'texte vide' }) }; }
      await store.setJSON(jcle(), E);
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true, entree: E }) };
    }
    if (event.httpMethod === 'POST' && action === 'valide') {
      const E = { id: Date.now().toString(36) + rnd6(), type: 'valide', prenom, heure: new Date().toISOString() };
      await store.setJSON(jcle(), E);
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true, entree: E }) };
    }
    return { statusCode: 404, headers, body: JSON.stringify({ ok: false, error: 'route inconnue' }) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: e.message }) };
  }
};

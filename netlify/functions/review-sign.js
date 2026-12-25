// netlify/functions/review-sign.js
// Signe un lien de visionnage client (jeton de review lié à un sujet). SIGNATURE SERVER-SIDE : la clé
// REVIEW_SIGN_SECRET ne doit jamais atteindre le navigateur, donc index.html appelle cette fonction.
//   - Entrée : POST { sujetId, code } + en-têtes d'identité (x-rm-id, x-rm-code).
//   - SEUL un membre authentifié de l'équipe peut signer un lien (verifyUser).
//   - Sortie : { ok:true, t } — le jeton. Jamais le secret, jamais un code d'accès.

const { verifyUser } = require('./_auth');
const { signReview } = require('./_review');
const { perimetreIds, norm } = require('./_perimetre'); // 3/3b : un externe ne signe que SON périmètre

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-rm-id, x-rm-code',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ ok: false, error: 'Method not allowed' }) };
  }

  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch { return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'JSON invalide' }) }; }

  const sujetId = String(body.sujetId || '').trim();
  const code = String(body.code || '').trim();
  if (!sujetId || !code) {
    return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'Paramètres manquants (sujetId, code)' }) };
  }

  // Identité équipe obligatoire pour signer.
  const rid   = (event.headers && (event.headers['x-rm-id']   || event.headers['X-Rm-Id']))   || '';
  const rcode = (event.headers && (event.headers['x-rm-code'] || event.headers['X-Rm-Code'])) || '';
  const auth = await verifyUser({ id: rid, code: rcode });
  if (!auth.ok) {
    return { statusCode: 401, headers, body: JSON.stringify({ ok: false, error: 'Identité requise' }) };
  }

  // 3/3b : un externe ne peut signer un lien de visionnage que vers un sujet de SON périmètre
  // (sinon il diffuserait un lien hors de son périmètre). Un Complet signe n'importe quel sujet.
  if (auth.user.acces === 'Externe') {
    let ids;
    try { ids = await perimetreIds(auth.user.nom, process.env.NOTION_TOKEN); }
    catch (e) { return { statusCode: 502, headers, body: JSON.stringify({ ok: false, error: 'Périmètre indisponible' }) }; }
    if (!ids.has(norm(sujetId))) {
      return { statusCode: 403, headers, body: JSON.stringify({ ok: false, error: 'Hors périmètre' }) };
    }
  }

  if (!process.env.REVIEW_SIGN_SECRET) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: 'REVIEW_SIGN_SECRET manquant' }) };
  }

  // Lot 3a — lien séquencier signé PAR CHEF : prénom + lane 'sequencier' + TTL COURT, bornés côté serveur
  // (jamais la confiance au navigateur). audience sur liste blanche ; ttlJours clampé ; absents → défauts (lien
  // client montage inchangé : ni prénom, ni lane, TTL 365 par défaut dans signReview).
  const prenom = String(body.prenom || '').slice(0, 80);
  const audience = body.audience === 'sequencier' ? 'sequencier' : '';
  let ttlJours = parseInt(body.ttlJours, 10);
  if (!(Number.isInteger(ttlJours) && ttlJours >= 1 && ttlJours <= 365)) ttlJours = undefined; // → défaut (365) dans signReview
  // chefs : liste des prénoms de chefs, bornée, pour les boutons « Qui es-tu ? » de la page séquencier. Jamais
  //         un chef précis signé dans le lien — l'identité se déclare à l'arrivée (lien générique, un par sujet).
  const chefs = Array.isArray(body.chefs) ? body.chefs.map(c => String(c || '').slice(0, 80)).filter(Boolean).slice(0, 30) : undefined;

  try {
    const t = signReview({ code, sujetId, média: String(body.média || 'Réel Média'), prenom, audience, chefs, ttlJours });
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, t }) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: 'Signature impossible' }) };
  }
};

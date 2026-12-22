// netlify/functions/_blobs.js
// Helper partagé : configuration explicite de Netlify Blobs.
// Certains contextes (preview deploy, certaines régions Functions) ne propagent pas
// automatiquement le siteID/token aux Functions ; on passe donc explicitement
// process.env.NETLIFY_SITE_ID + process.env.NETLIFY_BLOBS_TOKEN.
// Le préfixe '_' évite que ce fichier soit exposé comme function Netlify.

const { getStore } = require('@netlify/blobs');

function getPushStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (!siteID || !token) {
    throw new Error('Netlify Blobs non configuré : NETLIFY_SITE_ID et NETLIFY_BLOBS_TOKEN requis');
  }
  return getStore({ name: 'push-subs', siteID, token });
}

// Store des jetons éphémères d'auto-login (ouverture d'une vue lecteur depuis la PWA vers le navigateur).
// Clé = jeton aléatoire base64url ; valeur = { user, createdAt, expiresAt } ; usage unique strict.
function getAuthTokenStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (!siteID || !token) {
    throw new Error('Netlify Blobs non configuré : NETLIFY_SITE_ID et NETLIFY_BLOBS_TOKEN requis');
  }
  return getStore({ name: 'auth-tokens', siteID, token });
}

// Registre des permissions Drive "anyone" ouvertes pour le téléchargement direct.
// Clé = fileId ; valeur = { fileId, permissionId, openedAt } ; entrée retirée après
// révocation réussie. Le balayeur drive-permsweep révoque toute entrée trop ancienne.
function getDriveOpenPermsStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (!siteID || !token) {
    throw new Error('Netlify Blobs non configuré : NETLIFY_SITE_ID et NETLIFY_BLOBS_TOKEN requis');
  }
  return getStore({ name: 'drive-open-perms', siteID, token });
}

// Throttle de connexion (espace client) : verrou FERME par IP, partagé entre instances.
// Clé = 'ip:<ip>' ; valeur = { c, t, until }. Lève si Blobs non configuré → le throttle fail-open.
function getThrottleStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (!siteID || !token) {
    throw new Error('Netlify Blobs non configuré : NETLIFY_SITE_ID et NETLIFY_BLOBS_TOKEN requis');
  }
  return getStore({ name: 'login-throttle', siteID, token });
}

// Garde-fou de consommation du relais vidéo (drive-stream). Clé = 'cid:<contact>:<yyyymmdd>' ; valeur =
// { octets }. Incrémenté de façon COARSE (une fois par palier de ~64 Mo, pas par tranche) pour ne pas peser
// sur la fluidité ; au-delà du plafond quotidien, le relais renvoie 429. Lève si Blobs non configuré → le
// relais fail-open sur le garde-fou (ne bloque pas la lecture pour une panne de compteur).
function getStreamBudgetStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (!siteID || !token) {
    throw new Error('Netlify Blobs non configuré : NETLIFY_SITE_ID et NETLIFY_BLOBS_TOKEN requis');
  }
  return getStore({ name: 'stream-budget', siteID, token });
}

// Emprunt chef « Voir incognito » (lot 1) — remise à usage unique entre HAVANA et l'espace client. Clé =
// jeton aléatoire base64url ; valeur = { jeton, exp, marque, nom, createdAt, expiresAt } ; TTL 120 s, usage
// unique strict (supprimé à la consommation), même patron que getAuthTokenStore. Ne contient PAS le code
// client : la session empruntée est un jeton signé ro, pas un couple mail/code.
function getEmpruntTokenStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (!siteID || !token) {
    throw new Error('Netlify Blobs non configuré : NETLIFY_SITE_ID et NETLIFY_BLOBS_TOKEN requis');
  }
  return getStore({ name: 'emprunt-tokens', siteID, token });
}

// Audit DURABLE des emprunts « Voir incognito ». Clé = '<ts>-<rand>' ; valeur = { chefId, chefNom, contactId,
// codeBrand, marque, ts }. Écrit à la FRAPPE du jeton (avant d'émettre la remise) : toute entrée est tracée.
// Jamais purgé automatiquement — c'est la trace « qui est entré où, quand ».
function getEmpruntAuditStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (!siteID || !token) {
    throw new Error('Netlify Blobs non configuré : NETLIFY_SITE_ID et NETLIFY_BLOBS_TOKEN requis');
  }
  return getStore({ name: 'emprunt-audit', siteID, token });
}

// Store des séquenciers « Feuille d'écriture » (lot 1a). Clé DIRECTE = feuille/<sujetId> ; valeur =
// l'enveloppe JSON { format, version, id, news:[{ texte }], … }. consistency:'strong' pour que « écrire →
// recharger » rende toujours la dernière version (sinon la relecture éventuelle pourrait lire du périmé).
// ⚠️ JAMAIS de list() sur le chemin chaud : get/set ciblés par clé uniquement (coût = 1 opération).
function getFeuilleStore() {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_BLOBS_TOKEN;
  if (!siteID || !token) {
    throw new Error('Netlify Blobs non configuré : NETLIFY_SITE_ID et NETLIFY_BLOBS_TOKEN requis');
  }
  return getStore({ name: 'feuilles', siteID, token, consistency: 'strong' });
}

module.exports = { getPushStore, getAuthTokenStore, getDriveOpenPermsStore, getThrottleStore, getStreamBudgetStore, getEmpruntTokenStore, getEmpruntAuditStore, getFeuilleStore };

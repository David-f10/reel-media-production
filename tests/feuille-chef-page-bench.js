'use strict';
// Banc NODE — Route B : la fonction de la PAGE DU CHEF (sequencier-chef.js). On teste le VRAI handler + le VRAI
// _funcauth + le VRAI _review (signature) ; on stubbe le store Blobs. Le cœur = la SÉCURITÉ (lane + scope + ajout seul).
// ⚠️ REVIEW_SIGN_SECRET : valeur de BANC, factice, jamais la vraie clé.
process.env.REVIEW_SIGN_SECRET = 'banc-secret-factice-non-reel';

const path = require('path');
function stub(rel, exports) { const p = require.resolve(path.join(__dirname, '..', 'netlify', 'functions', rel)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; }
const mem = new Map();
stub('_blobs.js', { getFeuilleStore: () => ({
  get: async (k, o) => { const v = mem.get(k); return v == null ? null : (o && o.type === 'json' ? JSON.parse(v) : v); },
  setJSON: async (k, val) => { mem.set(k, JSON.stringify(val)); },
  set: async (k, val) => { mem.set(k, String(val)); },
  list: async (opt) => { const prefix = (opt && opt.prefix) || ''; const blobs = []; for (const k of mem.keys()) if (k.startsWith(prefix)) blobs.push({ key: k }); return { blobs }; },
}) });

const { signReview } = require(path.join(__dirname, '..', 'netlify', 'functions', '_review.js'));
const { handler } = require(path.join(__dirname, '..', 'netlify', 'functions', 'sequencier-chef.js'));

let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };
const ID = 'deadbeefdeadbeefdeadbeefdeadbeef';
const AUTRE = 'feedfacefeedfacefeedfacefeedface';
// Lien GÉNÉRIQUE : le jeton ne porte PAS de prénom. Il porte la LISTE des chefs (signée) pour les boutons « Qui es-tu ? ».
const tokSeq = signReview({ code: 'SEQ-1', sujetId: ID, média: 'Réel Média', audience: 'sequencier', chefs: ['Thierry', 'Camille'], ttlJours: 7 });
const tokClient = signReview({ code: 'SEQ-1', sujetId: ID, média: 'Réel Média' });                 // lien client montage (pas de lane)
const tokAutre = signReview({ code: 'SEQ-2', sujetId: AUTRE, média: 'Réel Média', audience: 'sequencier', chefs: ['Thierry'] });

async function call(method, { id = ID, tok, action, body } = {}) {
  const headers = {}; if (tok) headers['x-review-token'] = tok;
  const ev = { httpMethod: method, headers, queryStringParameters: { id, ...(action ? { action } : {}) }, body: body == null ? '' : JSON.stringify(body) };
  const r = await handler(ev); let j = {}; try { j = JSON.parse(r.body || '{}'); } catch {}
  return { status: r.statusCode, j };
}

(async () => {
  // seed : un doc v2 sous feuille/<id>
  mem.set('feuille/' + ID, JSON.stringify({ version: 2, blocks: [{ id: 'b0', type: 'p', runs: [{ t: 'le texte' }] }], texte: 'le texte', news: [{ texte: 'le texte', elements: [] }] }));

  console.log('\n\x1b[1mLANE + SCOPE (fail-closed)\x1b[0m');
  const r1 = await call('GET', { tok: tokSeq, action: 'lire' });
  ok('⛔ #1 jeton séquencier valide → lecture (feuille v2 + les chefs pour « Qui es-tu ? ») [' + (r1.j.chefs || []).join(',') + ']', r1.status === 200 && r1.j.feuille && r1.j.feuille.version === 2 && Array.isArray(r1.j.chefs) && r1.j.chefs.indexOf('Thierry') >= 0 && r1.j.chefs.indexOf('Camille') >= 0);
  const r2 = await call('GET', { tok: tokClient, action: 'lire' });
  ok('⛔ #2 jeton CLIENT montage (sans lane) → 401 (les lanes ne se croisent pas) [' + r2.status + ']', r2.status === 401);
  const r3 = await call('GET', { tok: tokAutre, action: 'lire' });
  ok('⛔ #3 jeton d\'un AUTRE sujet → 401 (scopé au sujet) [' + r3.status + ']', r3.status === 401);
  const r4 = await call('GET', { action: 'lire' });
  ok('⛔ #4 aucun jeton → 401', r4.status === 401);

  console.log('\n\x1b[1mAJOUT SEUL + identité déclarée à l\'arrivée\x1b[0m');
  // David : jeton SANS prénom + choix « Thierry » à l'arrivée → la suggestion est signée Thierry.
  const r5 = await call('POST', { tok: tokSeq, action: 'journal', body: { type: 'barrer', a: 0, b: 2, vise: 'le', prenom: 'Thierry' } });
  ok('⛔ #5 suggestion signée par le CHOIX à l\'arrivée (Thierry), pas par le jeton [' + (r5.j.entree && r5.j.entree.prenom) + ']', r5.status === 200 && r5.j.entree && r5.j.entree.prenom === 'Thierry');
  // ⛔ un prénom HORS de la liste des chefs signés est refusé → on n'écrit jamais sous un nom hors équipe.
  const r5b = await call('POST', { tok: tokSeq, action: 'journal', body: { type: 'barrer', a: 0, b: 2, vise: 'le', prenom: 'PIRATE' } });
  ok('⛔ #5b prénom hors des chefs du jeton → 401, rien écrit [' + r5b.status + ']', r5b.status === 401);
  // ⛔ écrire sans se déclarer → 401
  const r5c = await call('POST', { tok: tokSeq, action: 'journal', body: { type: 'barrer', a: 0, b: 2, vise: 'le' } });
  ok('⛔ #5c aucune identité déclarée → 401 [' + r5c.status + ']', r5c.status === 401);
  const r6 = await call('POST', { tok: tokSeq, action: 'valide', body: { prenom: 'Camille' } });
  ok('⛔ #6 valide : ajout seul, signé par le choix (Camille)', r6.status === 200 && r6.j.entree && r6.j.entree.type === 'valide' && r6.j.entree.prenom === 'Camille');
  const r7 = await call('GET', { tok: tokSeq, action: 'lire' });
  ok('⛔ #7 le journal contient les 2 ajouts acceptés (jamais écrasés ; les refus n\'ont rien écrit)', r7.j.journal && r7.j.journal.length === 2);
  // ⛔ AUCUN PUT : une tentative PUT n'a pas de route (le doc n'est jamais écrasable depuis ici)
  const r8 = await call('PUT', { tok: tokSeq, body: { feuille: { blocks: [] } } });
  ok('⛔ #8 PUT refusé (aucun écrasement du document possible depuis la page chef) [' + r8.status + ']', r8.status === 404 || r8.status === 405);

  console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  process.exit(fails ? 1 : 0);
})();

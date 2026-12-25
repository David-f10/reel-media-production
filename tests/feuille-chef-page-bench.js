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
const tokSeq = signReview({ code: 'SEQ-1', sujetId: ID, média: 'Réel Média', prenom: 'Camille', audience: 'sequencier', ttlJours: 7 });
const tokClient = signReview({ code: 'SEQ-1', sujetId: ID, média: 'Réel Média' });                 // lien client montage (pas de lane)
const tokAutre = signReview({ code: 'SEQ-2', sujetId: AUTRE, média: 'Réel Média', prenom: 'X', audience: 'sequencier' });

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
  ok('⛔ #1 jeton séquencier valide → lecture (feuille + journal + prénom du jeton) [' + (r1.j.prenom) + ']', r1.status === 200 && r1.j.feuille && r1.j.feuille.version === 2 && r1.j.prenom === 'Camille');
  const r2 = await call('GET', { tok: tokClient, action: 'lire' });
  ok('⛔ #2 jeton CLIENT montage (sans lane) → 401 (les lanes ne se croisent pas) [' + r2.status + ']', r2.status === 401);
  const r3 = await call('GET', { tok: tokAutre, action: 'lire' });
  ok('⛔ #3 jeton d\'un AUTRE sujet → 401 (scopé au sujet) [' + r3.status + ']', r3.status === 401);
  const r4 = await call('GET', { action: 'lire' });
  ok('⛔ #4 aucun jeton → 401', r4.status === 401);

  console.log('\n\x1b[1mAJOUT SEUL + prénom serveur\x1b[0m');
  const r5 = await call('POST', { tok: tokSeq, action: 'journal', body: { type: 'barrer', a: 0, b: 2, vise: 'le', prenom: 'PIRATE' } });
  ok('⛔ #5 suggestion : prénom estampillé DU JETON, jamais le corps [' + (r5.j.entree && r5.j.entree.prenom) + ']', r5.status === 200 && r5.j.entree && r5.j.entree.prenom === 'Camille');
  const r6 = await call('POST', { tok: tokSeq, action: 'valide', body: {} });
  ok('⛔ #6 valide : ajout seul (une entrée de journal)', r6.status === 200 && r6.j.entree && r6.j.entree.type === 'valide' && r6.j.entree.prenom === 'Camille');
  const r7 = await call('GET', { tok: tokSeq, action: 'lire' });
  ok('⛔ #7 le journal contient les 2 ajouts (jamais écrasés)', r7.j.journal && r7.j.journal.length === 2);
  // ⛔ AUCUN PUT : une tentative PUT n'a pas de route (le doc n'est jamais écrasable depuis ici)
  const r8 = await call('PUT', { tok: tokSeq, body: { feuille: { blocks: [] } } });
  ok('⛔ #8 PUT refusé (aucun écrasement du document possible depuis la page chef) [' + r8.status + ']', r8.status === 404 || r8.status === 405);

  console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  process.exit(fails ? 1 : 0);
})();

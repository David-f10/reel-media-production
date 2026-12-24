'use strict';
// Banc NODE — Lot 3a : le JETON séquencier signé PAR CHEF (prénom + lane + TTL court), et review-sign qui le pose.
// On teste le VRAI _review.js + le VRAI handler review-sign ; on stubbe _auth (identité) et _perimetre. Aucun réseau.
// ⚠️ REVIEW_SIGN_SECRET : valeur de BANC, factice, jamais la vraie clé — il en faut une pour calculer un HMAC.
process.env.REVIEW_SIGN_SECRET = 'banc-secret-factice-non-reel';

const path = require('path');
function stub(rel, exports) {
  const p = require.resolve(path.join(__dirname, '..', 'netlify', 'functions', rel));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
}
// identité : code 'OK' → membre Complet ; sinon refus. _perimetre non utilisé pour un Complet, stub neutre.
stub('_auth.js', { verifyUser: async ({ id, code }) => id && code === 'OK'
  ? { ok: true, user: { id, nom: 'Membre', role: 'Journaliste', acces: 'Complet' } } : { ok: false } });
stub('_perimetre.js', { perimetreIds: async () => new Set(), norm: (s) => String(s || '').replace(/-/g, '').toLowerCase() });

const { signReview, verifyReview } = require(path.join(__dirname, '..', 'netlify', 'functions', '_review.js'));
const { handler: signHandler } = require(path.join(__dirname, '..', 'netlify', 'functions', 'review-sign.js'));

let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };
const JOURS = (exp) => Math.round((exp - Math.floor(Date.now() / 1000)) / 86400);
const SUJ = 'deadbeefdeadbeefdeadbeefdeadbeef';

(async () => {
  console.log('\n\x1b[1m_review.js — jeton séquencier (prénom + lane + TTL)\x1b[0m');

  // #1 : lien chef = prénom + lane 'sequencier' + TTL 7 jours (passé À L'APPEL)
  const tSeq = signReview({ code: 'ZZZ99', sujetId: SUJ, média: 'Réel Média', prenom: 'Camille', audience: 'sequencier', ttlJours: 7 });
  const vSeq = verifyReview(tSeq);
  ok('⛔ #1 jeton chef : signature valide + prénom + lane « sequencier » + exp à 7 j [prenom=' + vSeq.prenom + ' lane=' + vSeq.audience + ' j=' + JOURS(vSeq.exp) + ']',
    vSeq.ok === true && vSeq.prenom === 'Camille' && vSeq.audience === 'sequencier' && JOURS(vSeq.exp) === 7);

  // #2 ⛔ TTL : SANS ttlJours (lien client montage) → 365 j. Mordant : baisser TTL_JOURS_DEFAUT dans _review.js pour
  //    raccourcir le lien chef ferait expirer les liens clients déjà émis → ce 365 tombe. Et le lien chef reste à 7.
  const tDef = signReview({ code: 'ZZZ99', sujetId: SUJ, média: 'Réel Média' });
  const vDef = verifyReview(tDef);
  ok('⛔ #2 lien SANS ttlJours → TTL par défaut 365 j (ne JAMAIS baisser la constante) [j=' + JOURS(vDef.exp) + ']', JOURS(vDef.exp) === 365);
  ok('⛔ #2 le lien chef (ttlJours:7) ne vaut PAS 365 j : le TTL est bien passé à l\'appel [' + JOURS(vSeq.exp) + ']', JOURS(vSeq.exp) === 7 && JOURS(vSeq.exp) !== 365);

  // #3 : les lanes ne se croisent pas. Lien client (pas d'audience) → audience vide ; rétro-compat d'un vieux jeton.
  ok('#3 lien client : pas de lane (audience vide) → la lane séquencier (lot 3b) le refusera [' + JSON.stringify(vDef.audience) + ']', vDef.audience === '');
  ok('#3 rétro-compat : un jeton sans p/a se vérifie toujours', vDef.ok === true && vDef.code === 'ZZZ99' && vDef.sujetId === SUJ);

  // #4 : fail-closed — signature trafiquée → refus
  ok('⛔ #4 fail-closed : jeton trafiqué → ok:false', verifyReview(tSeq.slice(0, -2) + 'xx').ok === false);

  console.log('\n\x1b[1mreview-sign.js — pose le lien (membre, bornage)\x1b[0m');
  const call = async (body, headers = { 'x-rm-id': 'm1', 'x-rm-code': 'OK' }) => {
    const r = await signHandler({ httpMethod: 'POST', headers, body: JSON.stringify(body) });
    let j = {}; try { j = JSON.parse(r.body || '{}'); } catch {}
    return { status: r.statusCode, j };
  };

  // #5 : un membre signe un lien chef → le jeton rendu porte prénom + lane + exp à 7 j (bout en bout)
  const r5 = await call({ sujetId: SUJ, code: 'ZZZ99', média: 'Réel Média', prenom: 'Camille', audience: 'sequencier', ttlJours: 7 });
  const v5 = r5.j.t ? verifyReview(r5.j.t) : {};
  ok('⛔ #5 membre → jeton chef posé : prénom + lane + 7 j [' + v5.prenom + '/' + v5.audience + '/' + JOURS(v5.exp) + 'j]',
    r5.status === 200 && v5.prenom === 'Camille' && v5.audience === 'sequencier' && JOURS(v5.exp) === 7);

  // #6 : bornage serveur — ttlJours hors plage → défaut 365 ; audience inconnue → vide (jamais la confiance au navigateur)
  const r6 = await call({ sujetId: SUJ, code: 'ZZZ99', prenom: 'x'.repeat(500), audience: 'pirate', ttlJours: 99999 });
  const v6 = r6.j.t ? verifyReview(r6.j.t) : {};
  ok('⛔ #6 bornage : ttl hors plage → 365, lane inconnue → vide, prénom tronqué [j=' + JOURS(v6.exp) + ' lane=' + JSON.stringify(v6.audience) + ' len=' + (v6.prenom || '').length + ']',
    JOURS(v6.exp) === 365 && v6.audience === '' && (v6.prenom || '').length === 80);

  // #7 : non-membre (aucune identité) → 401 (la garde existante de review-sign)
  const r7 = await call({ sujetId: SUJ, code: 'ZZZ99', audience: 'sequencier' }, {});
  ok('⛔ #7 non-membre → 401 (seul un membre signe un lien) [' + r7.status + ']', r7.status === 401);

  console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  process.exit(fails ? 1 : 0);
})();

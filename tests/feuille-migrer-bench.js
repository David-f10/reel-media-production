'use strict';
// Banc NODE — feuille-migrer (fondation route B) : convertisseur v1 → v2, DÉTERMINISTE, sans perte (hors cas 1).
//   #1 blocs : "## " → titre, "> " → question, sinon p ; souligné __…__ → run u:true ; projection SANS marqueurs
//   #2 ⛔ ANCRAGE (condition de David) : un élément SUIT le retrait des marqueurs de ligne — passage identique
//   #3 idempotent : v2 → v2 (no-op)
//   #4 cas 1 : un élément ancré SUR un mot-marqueur est reporté sur le voisin et COMPTÉ (perte connue, pas silencieuse)
//   #5 types anciens migrés (Chiffre/Citation → Texte curation, Fiche → accroche)

const path = require('path');
const { migrerV1V2 } = require(path.join(__dirname, '..', 'netlify', 'functions', '_feuille_format.js'));

let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };
const mots = (s) => (String(s).match(/\S+/g) || []);
const passage = (proj, e) => mots(proj).slice(e.debut, e.fin + 1).join(' ');

// doc v1 : un titre, une question, un paragraphe avec un passage souligné + un élément sur « la salle ».
const v1 = {
  format: 'feuille-ecriture', version: 1, musique: 'https://m', decisions: { x: { etat: 'lue' } },
  news: [{
    texte: '## Titre de section\n> Comment ça marche ?\nLe maire inaugure la salle __devant la presse__ ce matin.',
    elements: [
      { cle: 'ph', type: 'Photo', debut: 12, fin: 13 },   // « la salle »
      { cle: 'vo', type: 'Fiche', debut: 0, fin: 0 },      // SUR le marqueur « ## » → cas 1
    ],
  }],
};
// mots v1 : ##(0) Titre(1) de(2) section(3) >(4) Comment(5) ça(6) marche(7) ?(8) Le(9) maire(10) inaugure(11)
//           la(12) salle(13) __devant(14) la(15) presse__(16) ce(17) matin.(18) → « la salle » = 12-13

const v2 = migrerV1V2(v1);
const proj = v2.news[0].texte;

// #1 : blocs + projection
const types = v2.blocks.map(b => b.type);
const aSouligne = v2.blocks.some(b => (b.runs || []).some(r => r.u === true && /devant la presse/.test(r.t)));
const projPropre = !/##|> |__/.test(proj) && /Titre de section/.test(proj) && /Comment ça marche/.test(proj);
ok('#1 blocs titre/question/p + souligné en run + projection sans marqueurs [' + JSON.stringify(types) + ']',
  types[0] === 'titre' && types[1] === 'question' && types[2] === 'p' && aSouligne && projPropre);

// #2 ⛔ ANCRAGE : l'élément « Photo » visait un passage ; après retrait des marqueurs de ligne, il vise le MÊME texte.
const avant = passage(v1.news[0].texte, v1.news[0].elements[0]);   // dans le texte v1 (avec marqueurs)
const apres = passage(proj, v2.news[0].elements[0]);               // dans la projection v2
ok('⛔ #2 ancrage : le passage visé est identique après migration [avant=«' + avant + '» après=«' + apres + '»]',
  apres === avant && apres.length > 0 && /salle/.test(apres));

// #3 idempotent
const v2b = migrerV1V2(v2);
ok('#3 idempotent : v2 → v2 (no-op)', v2b.version === 2 && v2b.blocks.length === v2.blocks.length && v2b.news[0].texte === proj);

// #4 cas 1 compté (l'élément sur « ## » reporté sur le voisin, et signalé)
ok('⛔ #4 cas 1 compté (ancre sur un marqueur reportée, jamais silencieuse) [cas1=' + v2._migration.cas1 + ']',
  v2._migration.cas1 === 1 && v2._migration.elements === 2);

// #5 types migrés : le « Fiche » (cas 1) est devenu accroche ; un Chiffre deviendrait Texte curation
const vType = migrerV1V2({ version: 1, news: [{ texte: 'a b', elements: [{ type: 'Chiffre', debut: 0, fin: 0 }, { type: 'Citation', debut: 1, fin: 1 }] }] });
const tt = vType.news[0].elements.map(e => e.type);
ok('#5 types anciens migrés [' + JSON.stringify(tt) + ' ; Fiche→' + v2.news[0].elements[1].type + ']',
  tt[0] === 'Texte curation' && tt[1] === 'Texte curation' && v2.news[0].elements[1].type === "Étiquette d'accroche");

// préservation : musique + decisions intactes
ok('#6 musique + decisions préservées', v2.musique === 'https://m' && v2.decisions && v2.decisions.x && v2.decisions.x.etat === 'lue');

// #7 ⛔ « __ » MULTIPLES / IMBRIQUÉS (mots synthétiques, zéro contenu réel) : quatre tirets au milieu d'un mot
// (al____pha) et un souligné (be__ta__). Règle dure : AUCUN « __ » ne survit dans la projection, et l'ancrage tient.
const vMulti = migrerV1V2({ version: 1, news: [{ texte: 'pour al____pha commissaire be__ta__,',
  elements: [{ cle: 'x', type: 'Photo', debut: 3, fin: 3 }] }] });   // « be__ta__, » = mot 3
const projM = vMulti.news[0].texte;
ok('⛔ #7 aucun « __ » ne survit dans la projection [proj=«' + projM + '»]', !/__/.test(projM) && /alpha/.test(projM) && /beta/.test(projM));
ok('⛔ #7 ancrage préservé malgré les « __ » mid-mot : le mot 3 vise toujours « beta, » [' + passage(projM, vMulti.news[0].elements[0]) + ']',
  passage(projM, vMulti.news[0].elements[0]) === 'beta,');

console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
process.exit(fails ? 1 : 0);

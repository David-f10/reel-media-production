'use strict';
// HARNAIS DE MESURE — à lancer SUR TA MACHINE sur un vrai séquencier (F705), avant de livrer l'éditeur (route B).
//
//   node tests/harnais-f705-migration.js <doc-feuille.json> [<journal.json>]
//
//   <doc-feuille.json> = le blob « feuille/<id> » exporté en JSON (l'enveloppe v1 : news[0].texte + elements).
//   <journal.json>     = optionnel : le tableau des entrées de journal (suggestions), si tu veux leur mesure.
//
// ⚠️ SORTIE = DES COMPTES, RIEN D'AUTRE. Aucun mot du séquencier n'est affiché : ni texte, ni passage, ni prénom.
//    Rien à recopier ailleurs. Tu me renvoies les chiffres. (Le dépôt est public ; cette prudence est volontaire.)
//
// Ce que ça mesure (le convertisseur est le MÊME que celui prouvé par feuille-migrer-bench) :
//   • blocs produits, éléments au total
//   • éléments remappés EXACTEMENT (ancre nette) vs cas 1 (ancre reportée sur le mot voisin — perte connue)
//   • si journal fourni : suggestions dont le texte visé se RETROUVE dans la projection vs orphelines

const fs = require('fs');
const path = require('path');
const { migrerV1V2 } = require(path.join(__dirname, '..', 'netlify', 'functions', '_feuille_format.js'));

function lireJSON(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { console.error('Illisible : ' + p + ' (' + e.message + ')'); process.exit(2); }
}

const docPath = process.argv[2];
if (!docPath) { console.error('Usage : node tests/harnais-f705-migration.js <doc-feuille.json> [<journal.json>]'); process.exit(2); }

const doc = lireJSON(docPath);
const v2 = migrerV1V2(doc);
const mig = v2._migration || { blocs: 0, elements: 0, remappesExact: 0, cas1: 0 };

console.log('\n=== MESURE MIGRATION (comptes seuls) ===');
console.log('version source      : ' + (doc && doc.version));
console.log('blocs produits      : ' + mig.blocs);
console.log('éléments (total)    : ' + mig.elements);
console.log('  remappés exact    : ' + mig.remappesExact);
console.log('  cas 1 (reportés)  : ' + mig.cas1);

// Répartition des blocs par type — des COMPTES, pas de texte.
const parType = {};
for (const b of (v2.blocks || [])) parType[b.type] = (parType[b.type] || 0) + 1;
console.log('blocs par type      : ' + JSON.stringify(parType));
const nSoul = (v2.blocks || []).reduce((s, b) => s + (b.runs || []).filter(r => r.u).length, 0);
console.log('runs soulignés      : ' + nSoul);

const journalPath = process.argv[3];
if (journalPath) {
  const J = lireJSON(journalPath);
  const entries = Array.isArray(J) ? J : (Array.isArray(J.journal) ? J.journal : []);
  const proj = (v2.news && v2.news[0] && v2.news[0].texte) || '';
  let avecVise = 0, retrouvees = 0, orphelines = 0;
  for (const e of entries) {
    if (!e || typeof e.vise !== 'string' || !e.vise.trim()) continue;
    avecVise++;
    // on retire les marqueurs de la cible comme la projection les retire, puis on cherche sa présence (présence, pas contenu)
    const cible = e.vise.replace(/__/g, '').replace(/^(## |> )/, '').trim();
    if (cible && proj.indexOf(cible) !== -1) retrouvees++; else orphelines++;
  }
  console.log('--- journal ---');
  console.log('suggestions (avec cible visée) : ' + avecVise);
  console.log('  cible retrouvée              : ' + retrouvees);
  console.log('  orpheline (à re-situer)      : ' + orphelines);
}
console.log('');

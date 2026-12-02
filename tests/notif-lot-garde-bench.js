'use strict';
// GARDE-FOU statique — TOUT appel createNotif( d'index.html doit vivre dans un lot avecLotNotifs(async () => { … }).
// Sinon le fan-out vers les porteurs de « Reçoit toutes les notifications » n'est pas dédupliqué → DOUBLONS.
//
// MÉTHODE (pas un comptage d'accolades naïf sur 10 000 lignes) :
//   · on repère chaque ouverture de lot « avecLotNotifs(async () => { » et on cherche son accolade fermante
//     par un AUTOMATE conscient des littéraux : chaînes '…' "…", gabarits `…` avec interpolation ${…}
//     (imbrication suivie par une pile), commentaires // et /* */. Les accolades DANS ces contextes ne comptent pas.
//   · on ne parcourt QUE l'intérieur des lots (du { au } apparié) — du JS simple (des appels createNotif), jamais
//     le CSS d'en-tête ni les gros templates de rendu.
//   · ⛔ ANTI-FAUX-VERT : si un lot n'a pas d'accolade fermante appariée (automate perdu), le banc ÉCHOUE —
//     il ne rend JAMAIS un vert qu'il ne peut pas prouver.
// Chaque createNotif( (hors la définition `function createNotif`) doit tomber dans un intervalle de lot.

const fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };

// Toutes les positions d'un littéral `needle` dans `s`.
function positions(s, needle) { const out = []; let i = -1; while ((i = s.indexOf(needle, i + 1)) !== -1) out.push(i); return out; }
const ligneDe = (s, pos) => s.slice(0, pos).split('\n').length;

// À partir de l'index de l'accolade ouvrante `{` (open), rend l'index de sa fermante appariée, ou -1 si EOF.
// Automate : modes code / '…' / "…" / `…` (+ pile ${…}) / // / /* */.
function finAccolade(s, open) {
  let depth = 0;
  const pile = ['code']; // sommet = contexte courant ; 'tmpl' quand on est dans un `…`
  for (let i = open; i < s.length; i++) {
    const c = s[i], d = s[i + 1], mode = pile[pile.length - 1];
    if (mode === 'ligne') { if (c === '\n') pile.pop(); continue; }
    if (mode === 'bloc') { if (c === '*' && d === '/') { pile.pop(); i++; } continue; }
    if (mode === 'sq') { if (c === '\\') { i++; } else if (c === "'") pile.pop(); continue; }
    if (mode === 'dq') { if (c === '\\') { i++; } else if (c === '"') pile.pop(); continue; }
    if (mode === 'tmpl') {
      if (c === '\\') { i++; continue; }
      if (c === '`') { pile.pop(); continue; }
      if (c === '$' && d === '{') { pile.push('code'); depth++; i++; } // entre dans ${ … }
      continue;
    }
    // mode code
    if (c === '/' && d === '/') { pile.push('ligne'); i++; continue; }
    if (c === '/' && d === '*') { pile.push('bloc'); i++; continue; }
    if (c === "'") { pile.push('sq'); continue; }
    if (c === '"') { pile.push('dq'); continue; }
    if (c === '`') { pile.push('tmpl'); continue; }
    if (c === '{') { depth++; continue; }
    if (c === '}') {
      depth--;
      if (depth === 0) return i;                 // accolade de lot refermée
      if (pile.length > 1) pile.pop();            // ferme un ${ … } → retour au gabarit
      continue;
    }
  }
  return -1; // pas de fermeture → automate perdu / lot non refermé
}

// 1) Les lots et leurs intervalles [ouvrante, fermante].
const lots = [];
let perdu = false;
for (const p of positions(SRC, 'avecLotNotifs(async () => {')) {
  const open = SRC.indexOf('{', p);
  const fin = finAccolade(SRC, open);
  if (fin === -1) { perdu = true; console.log('    \x1b[31mlot non refermé à la ligne ' + ligneDe(SRC, p) + '\x1b[0m'); continue; }
  lots.push([open, fin]);
}

// 2) Tous les appels createNotif( (hors définition) et leur couverture.
const dedansLot = pos => lots.some(([a, b]) => pos > a && pos < b);
const appels = [];
for (const p of positions(SRC, 'createNotif(')) {
  const avant = SRC.slice(Math.max(0, p - 20), p);
  if (/function\s+$/.test(avant)) continue; // la DÉFINITION `function createNotif(` n'est pas un appel
  appels.push(p);
}
const horsLot = appels.filter(p => !dedansLot(p)).map(p => ligneDe(SRC, p));

console.log('\n\x1b[1mGarde-fou : chaque createNotif( dans un lot avecLotNotifs\x1b[0m');
ok('⛔ ANTI-FAUX-VERT : tous les lots se referment (automate fiable)', !perdu);
ok('au moins un lot détecté (sanity : l\'automate trouve bien les lots)', lots.length > 0);
ok('appels createNotif détectés (sanity : exactement 30 attendus) : ' + appels.length, appels.length === 30);
ok('⛔ AUCUN createNotif hors lot' + (horsLot.length ? ' — lignes : ' + horsLot.join(', ') : ''), horsLot.length === 0);

console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
process.exit(fails ? 1 : 0);

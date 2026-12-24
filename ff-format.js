// ff-format.js (à la racine : servi au navigateur en statique ET requis par node — module PARTAGÉ, cf. bas du fichier)
// Lot « feuille-migrer » (fondation de la route B) — FORMAT v2 du séquencier + CONVERTISSEUR v1 → v2, DÉTERMINISTE.
//
// Pourquoi : la route B (éditeur riche, contenteditable) a besoin d'un modèle STRUCTURÉ (blocs/runs). Mais tout
// l'ancrage d'HAVANA est PLAT (éléments par indice de mot, suggestions par offset de caractère). Pour ne pas le
// jeter, v2 garde une PROJECTION PLATE à côté des blocs, et les éléments s'ancrent sur ELLE. feReancrer continue
// donc de marcher par diff de caractères, comme au lot 8.
//
//   v1 : { version:1, news:[{ texte:<chaîne + marqueurs lot 9 : "## " "> " "__…__">, elements:[{type,debut,fin(mots)}] }] }
//   v2 : { version:2,
//          blocks:[{ id, type:'p'|'titre'|'question'|'ul'|'ol'|'check', align?, runs:[{t, b?, i?, u?}] }],
//          texte:<PROJECTION plate = concat des runs, blocs joints par \n, SANS aucun marqueur>,
//          news:[{ texte:<projection>, elements:[… ancrés par INDICE DE MOT dans la projection] }], musique, decisions, … }
//
// La conversion est une SOUSTRACTION, pas une recherche floue : les marqueurs de LIGNE ("##"/">") sont des mots
// à part → les retirer décale les indices de mots d'un nombre CONNU ; les marqueurs de SOULIGNÉ ("__") sont collés
// aux mots → ils ne changent pas le NOMBRE de mots, donc pas les indices. Le seul cas de perte : un élément dont
// l'ancre tombait SUR un mot-marqueur de ligne (cas 1 du plan) — on le reporte sur le mot voisin et on le COMPTE.

'use strict';

// Table de migration des anciens types (miroir du lot 0 côté serveur) — zéro perte, même vocabulaire que le client.
const MIGRE_TYPE = { Chiffre: 'Texte curation', Citation: 'Texte curation', Fiche: "Étiquette d'accroche" };
const PALETTE = new Set(["Étiquette d'accroche", 'Photo', 'Vidéo', 'Facecam', 'Texte curation', 'Voix off', "Son d'origine"]);
const migrerType = (t) => (PALETTE.has(t) ? t : (MIGRE_TYPE[t] || "Étiquette d'accroche"));

// Un corps de ligne (sans marqueur de ligne) → runs, le souligné __…__ devenant un run u:true. La concaténation
// des runs.t = le corps SANS les __ (c'est la projection de cette ligne).
// ⚠️ Appariement des « __ » par TOKENISEUR À BASCULE, pas par regex. Une regex /__(.+?)__/ se trompe dès qu'il y a
// quatre tirets d'affilée ou des marqueurs imbriqués (données corrompues en prod) : elle laisse des « __ » EN CLAIR
// dans la projection. Ici on balaie caractère par caractère : CHAQUE paire « __ » est consommée et bascule l'état
// souligné → AUCUN « __ » ne survit, quel que soit le désordre. Un nombre impair laisse au pire un « _ » isolé
// (pas un marqueur). Pour une source corrompue, le SPAN souligné est au mieux-effort ; la règle dure (zéro « __ »
// dans la projection) est, elle, garantie.
function _runsDepuis(corps) {
  const runs = []; let buf = '', soul = false;
  const flush = () => { if (buf) { runs.push(soul ? { t: buf, u: true } : { t: buf }); buf = ''; } };
  for (let i = 0; i < corps.length;) {
    if (corps[i] === '_' && corps[i + 1] === '_') { flush(); soul = !soul; i += 2; continue; }
    buf += corps[i]; i += 1;
  }
  flush();
  if (!runs.length) runs.push({ t: '' });
  return runs;
}

// type de ligne + nombre de mots-marqueurs en tête (## ou > comptent pour 1 mot chacun).
function _ligne(ligne) {
  if (ligne.startsWith('## ')) return { type: 'titre', corps: ligne.slice(3), marqueurs: 1 };
  if (ligne.startsWith('> ')) return { type: 'question', corps: ligne.slice(2), marqueurs: 1 };
  return { type: 'p', corps: ligne, marqueurs: 0 };
}

// map[indiceMotV1] = indiceMotProjection, ou null si ce mot est un marqueur de ligne (retiré en v2).
function _mapMots(texteV1) {
  const map = []; let v2 = 0;
  for (const ligne of String(texteV1).split('\n')) {
    const toks = ligne.match(/\S+/g) || [];
    const { marqueurs } = _ligne(ligne);
    toks.forEach((tok, k) => {
      // Un mot n'a pas de contrepartie dans la projection — donc map=null — s'il est un marqueur de LIGNE (## / >)
      // OU s'il n'est QUE des paires « __ » (jeton de soulignement isolé, retiré par le tokeniseur). Sinon il
      // décalerait l'ancrage. Un mot mêlant lettres et « __ » (d____evenir) survit (→ devenir), un seul index.
      const vide = tok.replace(/__/g, '') === '';
      map.push((k < marqueurs || vide) ? null : v2++);
    });
  }
  return map;
}
function _versNonNull(map, i, dir) { // reporte un index-marqueur sur le mot voisin existant
  for (let j = i; j >= 0 && j < map.length; j += dir) if (map[j] != null) return map[j];
  return null;
}

// Convertit UNE enveloppe feuille v1 → v2. Idempotent (v2 → v2). Pur : ne touche à rien d'autre que texte/elements,
// et préserve musique, decisions, nom, date, etc. Renvoie aussi _migration {blocs, elements, remappesExact, cas1}.
function migrerV1V2(feuille) {
  if (!feuille || typeof feuille !== 'object') return feuille;
  if (feuille.version === 2 && Array.isArray(feuille.blocks)) return feuille; // déjà v2 → no-op

  const n0 = (Array.isArray(feuille.news) && feuille.news[0]) || {};
  const texteV1 = String(n0.texte || '');
  const elsV1 = Array.isArray(n0.elements) ? n0.elements : [];

  // 1) blocs + projection
  const blocks = []; const projLignes = []; let bid = 0;
  for (const ligne of texteV1.split('\n')) {
    const { type, corps } = _ligne(ligne);
    const runs = _runsDepuis(corps);
    blocks.push({ id: 'b' + (bid++), type, runs });
    projLignes.push(runs.map(r => r.t).join(''));
  }
  const projection = projLignes.join('\n');

  // 2) remap des éléments (indice de mot v1 → indice de mot projection) + migration de type
  const map = _mapMots(texteV1); const maxV2 = Math.max(0, (projection.match(/\S+/g) || []).length - 1);
  let cas1 = 0, remappesExact = 0;
  const elements = elsV1.map((e) => {
    const o = (e && typeof e === 'object') ? e : {};
    const d0 = o.debut, f0 = o.fin;
    let d = (Number.isInteger(d0) && d0 >= 0 && d0 < map.length) ? map[d0] : null;
    let f = (Number.isInteger(f0) && f0 >= 0 && f0 < map.length) ? map[f0] : null;
    let exact = true;
    if (d0 != null && d == null) { exact = false; d = _versNonNull(map, d0, +1); }
    if (f0 != null && f == null) { exact = false; f = _versNonNull(map, f0, -1); }
    if (d == null) d = 0; if (f == null) f = d;
    if (f < d) f = d;
    if (d > maxV2) d = maxV2; if (f > maxV2) f = maxV2;
    if (!exact) cas1++; else if (d0 != null) remappesExact++;
    return { ...o, type: migrerType(o.type), debut: d, fin: f };
  });

  return {
    ...feuille,
    format: 'feuille-ecriture',
    version: 2,
    blocks,
    texte: projection,
    news: [{ texte: projection, elements }],
    _migration: { blocs: blocks.length, elements: elements.length, remappesExact, cas1 },
  };
}

// Module PARTAGÉ (UMD) : requis côté serveur/bancs (module.exports) ET chargé côté navigateur (window._FF via
// <script src="/ff-format.js">). Une seule source de vérité pour le convertisseur — pas de duplication, pas de dérive.
const _FF = { migrerV1V2, migrerType, _runsDepuis, _mapMots };
if (typeof module !== 'undefined' && module.exports) module.exports = _FF;
else if (typeof window !== 'undefined') window._FF = _FF;

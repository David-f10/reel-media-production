'use strict';
// _calage.js — CŒUR PUR du « calage » HAVANA → feuille « Sujets lancés » (pont, pas synchro).
// Aucune écriture, aucun réseau, AUCUNE valeur réelle ici : les deux tables de correspondance et l'état de la
// feuille sont des ENTRÉES. Testé par tests/calage-rule-bench.js sur des données fabriquées.
//
// Règle centrale (deux prédicats distincts — « absent » seul ne marche pas : les onglets pré-remplis portent
// déjà le code) :
//   · onglets PRÉ-REMPLIS (Mag/Desk/Face Cam/YouTube) : la ligne du code existe ; on écrit SSI titre/statut/
//     journaliste sont VIDES. Déjà remplie et identique → rien. Remplie et DIFFÉRENTE de HAVANA → SIGNALER
//     (ce pont n'écrase jamais : ce n'est pas une synchro).
//   · onglet BRAND (insertion) : bloc repéré par le PRÉFIXE CODE (B33…), jamais par le nom du client (les noms
//     diffèrent entre registre et feuille). On insère en FIN de bloc, avant l'unique ligne vide séparatrice.
//     Contrôle ASYMÉTRIQUE contre DB_CLIENTS_BRAND (le registre ne dit pas OÙ écrire, il dit si une MAIN a touché
//     la feuille) :
//        feuille EN RETARD sur le registre            → normal, on insère ;
//        la lettre à poser est AVANT la dernière de la feuille (trou au milieu) → SIGNALER « milieu de bloc » ;
//        feuille EN AVANCE / lettre au-delà du registre (main) → SIGNALER.

// Comparaison de lettres de déclinaison : d'abord la longueur (Z < AA), puis l'ordre alphabétique.
function cmpLettre(a, b) { a = String(a || ''); b = String(b || ''); return a.length !== b.length ? a.length - b.length : (a < b ? -1 : a > b ? 1 : 0); }
function maxLettre(ls) { let m = ''; for (const l of ls) if (m === '' || cmpLettre(l, m) > 0) m = l; return m; }
// Un code Brand « B33E » → { prefixe:'B33', lettre:'E' }. Préfixe = chiffres ; lettre = suffixe alpha.
function decouperCodeBrand(code) { const m = /^([A-Za-z]*\d+)([A-Za-z]*)$/.exec(String(code || '')); return m ? { prefixe: m[1], lettre: (m[2] || '').toUpperCase() } : { prefixe: '', lettre: '' }; }
// Prénom HAVANA → nom complet de la feuille via l'équipe Notion (champ « Nom complet »). '' si inconnu.
function nomComplet(prenom, equipe) { const m = (equipe || []).find(x => x && x.nom === prenom); return (m && m.nomComplet) || ''; }

// entree = { sujets, statutMap, equipe, prerempli, codesTousOnglets, brandFeuille, registre, ongletDe }
//   sujets           : [{ code, titre, statut, journaliste(prénom), format }]
//   statutMap        : { [statutHAVANA]: statutFeuille }  (12→6, fourni par config — PAS dans le dépôt)
//   equipe           : [{ nom, nomComplet }]              (depuis Notion)
//   prerempli        : { [onglet]: { [code]: { vide:bool, contenu:{titre,statut,journ} } } }  (lu de la feuille)
//   codesTousOnglets : { [code]: onglet }                 (présence de CHAQUE code dans toute la feuille)
//   brandFeuille     : { [prefixe]: { present:bool, lettres:[..], derniereLigne:int, contigu:bool, separateurOk:bool } }
//                      contigu=false : le préfixe réapparaît plus bas (bloc coupé) → on ne devine pas sa fin,
//                      on SIGNALE le client entier et on n'insère rien chez lui. separateurOk=false : pas exactement
//                      une ligne vide après le bloc → frontière douteuse, on SIGNALE au lieu d'insérer.
//   registre         : { [prefixe]: { derniereLettre } }  (DB_CLIENTS_BRAND)
//   ongletDe         : (format) => { onglet, type }       (type:'brand'|'prerempli' ; onglet='' si format inconnu).
//                      ⛔ La détection Brand se fait sur le TYPE, jamais sur le NOM de l'onglet : le nom réel porte un
//                      emoji (« ✏️ Brand ») et ne vaut pas la chaîne 'Brand'. Détecter par nom = insertion muette perdue.
function planifier(entree) {
  const { sujets = [], statutMap = {}, equipe = [], prerempli = {}, codesTousOnglets = {}, brandFeuille = {}, registre = {}, aliasMap = {}, ongletDe } = entree || {};
  const aEcrire = [], aLaMain = [], dejaAJour = []; const jInconnus = new Set();
  let divergences = 0;                                    // compteur INFORMATIF (jamais une action) : lignes remplies
  const formatsSansOnglet = {};                           // E4 : agrégé { [format]: n } → une ligne d'en-tête de rapport, pas N « à la main »
  const signaler = (code, raison) => aLaMain.push({ code, raison });

  for (const s of sujets) {
    const code = s.code;

    // ALIAS (ancienne nomenclature GELÉE) : le sujet est déjà dans la feuille sous un AUTRE code (factures parties).
    // → déjà à jour, JAMAIS écrit, JAMAIS signalé comme action (sinon quelqu'un le re-pose = doublon).
    if (aliasMap[code] !== undefined) {
      const alias = aliasMap[code];
      if (codesTousOnglets[alias]) dejaAJour.push(code);
      else signaler(code, 'alias feuille (' + alias + ') configuré mais introuvable — à vérifier');
      continue;
    }

    const o = ongletDe ? ongletDe(s.format) : null;
    const onglet = (o && o.onglet) || '';
    // E4 : un format sans onglet configuré n'est pas une action « à la main » par sujet — on COMPTE le format
    // et on l'affiche en UNE ligne d'en-tête de rapport (« format X : n sujets, aucun onglet »).
    if (!onglet) { const f = s.format || '(vide)'; formatsSansOnglet[f] = (formatsSansOnglet[f] || 0) + 1; continue; }

    // Statut : fail-closed si non mappé (on ne devine jamais un statut).
    const statutFeuille = statutMap[s.statut];
    if (statutFeuille === undefined) { signaler(code, 'statut HAVANA non mappé (' + s.statut + ')'); continue; }

    // Journaliste : on écrit la ligne même si inconnu, cellule vide, et on le signale pour l'ajouter.
    const jnom = nomComplet(s.journaliste, equipe);
    if (!jnom && s.journaliste) jInconnus.add(s.journaliste);

    // Unicité inter-onglets : le même CODE déjà posé dans un AUTRE onglet → main (ex. saisie manuelle ailleurs).
    const ongletPresent = codesTousOnglets[code];
    if (ongletPresent && ongletPresent !== onglet) { signaler(code, 'code déjà présent dans l\'onglet « ' + ongletPresent + ' »'); continue; }

    const ligne = { code, onglet, titre: s.titre, statutFeuille, journaliste: jnom };

    if (o.type === 'brand') {                               // ⛔ par TYPE, jamais par le nom de l'onglet (cf. en-tête)
      const { prefixe, lettre } = decouperCodeBrand(code);
      const bloc = brandFeuille[prefixe];
      if (!bloc || !bloc.present) { signaler(code, 'client (bloc) inexistant dans la feuille — à créer à la main'); continue; }
      // #9 — bloc coupé en deux : le préfixe réapparaît plus bas. On ne devine pas où finit le bloc ni ce qu'il
      // contient vraiment → on SIGNALE le client ENTIER, on n'insère rien chez lui ; les autres clients continuent.
      if (bloc.contigu === false) { signaler(code, 'bloc client non contigu dans la feuille (réapparaît plus bas) — client entier à vérifier à la main'); continue; }
      const lettres = bloc.lettres || [];
      if (lettres.includes(lettre)) { dejaAJour.push(code); continue; }           // déjà posée
      const mx = maxLettre(lettres);
      const regLast = (registre[prefixe] && registre[prefixe].derniereLettre) || '';
      if (regLast && cmpLettre(mx, regLast) > 0) { signaler(code, 'feuille en avance sur le registre (lettre posée à la main) — à vérifier'); continue; }
      if (mx && cmpLettre(lettre, mx) < 0) { signaler(code, 'au milieu du bloc (lettre antérieure à la dernière de la feuille) — à placer à la main'); continue; }
      // #10 — on insère en fin de bloc, AVANT l'unique ligne vide séparatrice. Si la frontière n'est pas « exactement
      // une ligne vide » (collée au bloc suivant, ou deux vides), on ne sait pas placer proprement → SIGNALER.
      if (bloc.separateurOk === false) { signaler(code, 'séparateur de bloc inhabituel (pas exactement une ligne vide après le bloc) — à placer à la main'); continue; }
      aEcrire.push(Object.assign(ligne, { mode: 'inserer', prefixe, lettre, apresLigne: bloc.derniereLigne }));
      continue;
    }

    // Onglets pré-remplis.
    const cell = prerempli[onglet] && prerempli[onglet][code];
    if (!cell) { signaler(code, 'ligne pré-remplie absente pour ce code dans « ' + onglet + ' »'); continue; }
    if (cell.vide) { aEcrire.push(Object.assign(ligne, { mode: 'remplir', ligneFeuille: cell.ligne })); continue; }
    // ⛔ Déjà remplie = DÉJÀ À JOUR, SANS comparer les libellés : HAVANA et la feuille ne formulent jamais pareil
    // (« Decli 1 Bishop » vs « Bishop »), et le statut est saisi à la main depuis des années. Comparer transformerait
    // ~69 % de lignes correctes en fausses actions. Ce pont AJOUTE les lignes manquantes, il ne réconcilie pas.
    dejaAJour.push(code);
    const c = cell.contenu || {};
    if (c.titre !== s.titre || c.statut !== statutFeuille) divergences++; // informatif seulement, jamais dans aLaMain
  }

  // #2 — les missions Brand d'un même client ressortent en ordre de lettre (K, L, M), pour que l'insertion les pose
  // dans cet ordre dans la feuille. Les 'remplir' (préfixe absent) sont regroupés à part, leur ordre est sans effet.
  aEcrire.sort((a, b) => {
    const ap = a.prefixe || '', bp = b.prefixe || '';
    if (ap !== bp) return ap < bp ? -1 : ap > bp ? 1 : 0;
    return cmpLettre(a.lettre || '', b.lettre || '');
  });

  return { aEcrire, aLaMain, journalistesInconnus: [...jInconnus], dejaAJour, divergences, formatsSansOnglet: Object.keys(formatsSansOnglet).map(f => ({ format: f, n: formatsSansOnglet[f] })) };
}

module.exports = { planifier, cmpLettre, maxLettre, decouperCodeBrand, nomComplet };

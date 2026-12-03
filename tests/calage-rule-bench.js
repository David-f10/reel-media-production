'use strict';
// Banc — règle de calage (_calage.planifier), 100 % données FABRIQUÉES (aucun nom de client/journaliste réel).
// Codes synthétiques : M100… (Mag, pré-rempli), B33x (Brand, préfixe B33). Équipe fictive Alice/Alice Martin.

const { planifier } = require('../netlify/functions/_calage');

let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };
const aRaison = (r, code, motif) => r.aLaMain.some(x => x.code === code && x.raison.indexOf(motif) !== -1);
const aEcrire = (r, code) => r.aEcrire.find(x => x.code === code);

const STATUTS = { 'En tournage': 'En cours', 'Montage': 'En cours', 'En ligne': 'Publié' }; // table fictive 3→2
const EQUIPE = [{ nom: 'Alice', nomComplet: 'Alice Martin' }, { nom: 'Bob', nomComplet: 'Bob Durand' }];
// ongletDe renvoie { onglet, type } : la détection Brand se fait par TYPE. ⛔ Tout onglet fabriqué porte le préfixe
// de la vraie feuille (« ✏️ » pour les éditables) et ne vaut JAMAIS la chaîne nue 'Brand' — c'est ce nom littéral qui
// a masqué le défaut pendant deux PR. Le nom d'onglet ne décide de rien ; seul le type décide.
const ongletDe = (f) => f === 'Brand' ? { onglet: '✏️ Brand', type: 'brand' } : (f === 'Mag' ? { onglet: '✏️ Mag', type: 'prerempli' } : f === 'Desk' ? { onglet: '✏️ Desk', type: 'prerempli' } : { onglet: '', type: '' });

function base(over) {
  return Object.assign({
    sujets: [], statutMap: STATUTS, equipe: EQUIPE,
    prerempli: {}, codesTousOnglets: {}, brandFeuille: {}, registre: {}, ongletDe
  }, over);
}

(async () => {
  console.log('\n\x1b[1mOnglets pré-remplis — écrire SSI cellules vides, jamais écraser\x1b[0m');
  {
    const r = planifier(base({
      sujets: [{ code: 'M100', titre: 'Sujet A', statut: 'En tournage', journaliste: 'Alice', format: 'Mag' }],
      prerempli: { '✏️ Mag': { M100: { vide: true } } }
    }));
    const e = aEcrire(r, 'M100');
    ok('ligne vide → à écrire (remplir), statut mappé, nom complet résolu', !!e && e.mode === 'remplir' && e.statutFeuille === 'En cours' && e.journaliste === 'Alice Martin');
  }
  {
    const r = planifier(base({
      sujets: [{ code: 'M101', titre: 'Sujet B', statut: 'Montage', journaliste: 'Bob', format: 'Mag' }],
      prerempli: { '✏️ Mag': { M101: { vide: false, contenu: { titre: 'Sujet B', statut: 'En cours', journ: 'Bob Durand' } } } }
    }));
    ok('ligne déjà remplie et IDENTIQUE → déjà à jour, rien', r.dejaAJour.includes('M101') && !aEcrire(r, 'M101'));
  }
  {
    // ⛔ CORRECTION #279 : une ligne déjà remplie dont le libellé DIFFÈRE (cas normal, 69 % du terrain :
    // « Decli 1 Bishop » côté HAVANA vs « Bishop » côté feuille) est DÉJÀ À JOUR — jamais une action.
    const r = planifier(base({
      sujets: [{ code: 'M102', titre: 'Decli 1 Bishop', statut: 'Montage', journaliste: 'Bob', format: 'Mag' }],
      prerempli: { '✏️ Mag': { M102: { vide: false, contenu: { titre: 'Bishop', statut: 'Diffusé', journ: 'Bob Durand' } } } }
    }));
    ok('ligne remplie, libellé différent → DÉJÀ À JOUR (jamais une fausse action)', r.dejaAJour.includes('M102') && !aEcrire(r, 'M102') && r.aLaMain.every(x => x.code !== 'M102'));
    ok('divergence comptée pour INFORMATION (1), jamais dans la liste d\'actions', r.divergences === 1);
  }
  {
    const r = planifier(base({ sujets: [{ code: 'M199', titre: 'X', statut: 'Montage', journaliste: 'Bob', format: 'Mag' }], prerempli: { '✏️ Mag': {} } }));
    ok('ligne pré-remplie absente → signalée', aRaison(r, 'M199', 'ligne pré-remplie absente'));
  }

  console.log('\n\x1b[1mGarde-fous transverses — statut, journaliste, inter-onglets\x1b[0m');
  {
    const r = planifier(base({ sujets: [{ code: 'M103', titre: 'X', statut: 'Statut exotique', journaliste: 'Alice', format: 'Mag' }], prerempli: { '✏️ Mag': { M103: { vide: true } } } }));
    ok('⛔ statut non mappé → signalé, jamais deviné', aRaison(r, 'M103', 'statut HAVANA non mappé') && !aEcrire(r, 'M103'));
  }
  {
    const r = planifier(base({ sujets: [{ code: 'M104', titre: 'X', statut: 'Montage', journaliste: 'Carla', format: 'Mag' }], prerempli: { '✏️ Mag': { M104: { vide: true } } } }));
    const e = aEcrire(r, 'M104');
    ok('journaliste inconnu → on écrit la ligne, cellule vide, et on le signale', !!e && e.journaliste === '' && r.journalistesInconnus.includes('Carla'));
  }
  {
    const r = planifier(base({ sujets: [{ code: 'M706', titre: 'X', statut: 'Montage', journaliste: 'Alice', format: 'Mag' }], prerempli: { '✏️ Mag': { M706: { vide: true } } }, codesTousOnglets: { M706: '✏️ Desk' } }));
    ok('même code déjà dans un AUTRE onglet → signalé', aRaison(r, 'M706', 'déjà présent dans l\'onglet') && !aEcrire(r, 'M706'));
  }

  console.log('\n\x1b[1mAlias (ancienne nomenclature gelée) — jamais écrit, jamais signalé comme action\x1b[0m');
  {
    const r = planifier(base({
      sujets: [{ code: 'B09AB', titre: 'X', statut: 'Montage', journaliste: 'Alice', format: 'Brand' }],
      aliasMap: { B09AB: 'B09BB' }, codesTousOnglets: { B09BB: '✏️ Brand' }
    }));
    ok('alias présent dans la feuille → DÉJÀ À JOUR (ni écrit, ni action)', r.dejaAJour.includes('B09AB') && !aEcrire(r, 'B09AB') && r.aLaMain.every(x => x.code !== 'B09AB'));
  }
  {
    const r = planifier(base({ sujets: [{ code: 'B09AC', titre: 'X', statut: 'Montage', journaliste: 'Alice', format: 'Brand' }], aliasMap: { B09AC: 'B09CC' }, codesTousOnglets: {} }));
    ok('alias configuré mais introuvable dans la feuille → signalé (jamais écrit)', aRaison(r, 'B09AC', 'introuvable') && !aEcrire(r, 'B09AC'));
  }

  console.log('\n\x1b[1mBrand — insertion en fin de bloc, contrôle ASYMÉTRIQUE contre le registre\x1b[0m');
  const brandSujet = (code) => ({ code, titre: 'Mission', statut: 'Montage', journaliste: 'Alice', format: 'Brand' });
  {
    // Réalité de David : feuille EN RETARD (feuille à C, registre à E) → on insère D et E (normal).
    const r = planifier(base({
      sujets: [brandSujet('B33D'), brandSujet('B33E')],
      brandFeuille: { B33: { present: true, lettres: ['A', 'B', 'C'], derniereLigne: 42, separateurOk: true } },
      registre: { B33: { derniereLettre: 'E' } }
    }));
    ok('feuille en retard → B33D et B33E à INSÉRER (fin de bloc, après la ligne 42)', !!aEcrire(r, 'B33D') && aEcrire(r, 'B33E') && aEcrire(r, 'B33D').mode === 'inserer' && aEcrire(r, 'B33D').apresLigne === 42);
  }
  {
    const r = planifier(base({ sujets: [brandSujet('B33B')], brandFeuille: { B33: { present: true, lettres: ['A', 'B', 'C'], derniereLigne: 42 } }, registre: { B33: { derniereLettre: 'E' } } }));
    ok('mission déjà présente (B) → déjà à jour, pas de doublon', r.dejaAJour.includes('B33B') && !aEcrire(r, 'B33B'));
  }
  {
    const r = planifier(base({ sujets: [brandSujet('B40A')], brandFeuille: {}, registre: {} }));
    ok('⛔ bloc client inexistant → signalé (jamais créé depuis le registre)', aRaison(r, 'B40A', 'client (bloc) inexistant'));
  }
  {
    // Trou au milieu : feuille a A,B,D ; on voudrait poser C (antérieure à la dernière D) → signaler « milieu ».
    const r = planifier(base({ sujets: [brandSujet('B33C')], brandFeuille: { B33: { present: true, lettres: ['A', 'B', 'D'], derniereLigne: 50 } }, registre: { B33: { derniereLettre: 'E' } } }));
    ok('⛔ lettre au milieu du bloc → signalée, pas insérée au milieu', aRaison(r, 'B33C', 'au milieu du bloc') && !aEcrire(r, 'B33C'));
  }
  {
    // Feuille EN AVANCE : la feuille porte E (au-delà du registre D) ; on tente de poser C (absente). Une main a
    // dépassé HAVANA → signaler (le contrôle « en avance » passe AVANT le contrôle « milieu »).
    const r = planifier(base({ sujets: [brandSujet('B33C')], brandFeuille: { B33: { present: true, lettres: ['A', 'B', 'E'], derniereLigne: 60 } }, registre: { B33: { derniereLettre: 'D' } } }));
    ok('⛔ feuille en avance sur le registre (lettre au-delà) → signalée', aRaison(r, 'B33C', 'feuille en avance'));
  }

  // ─── MORDANTS ───
  console.log('\n\x1b[1mMordants (prouvent que les gardes mordent)\x1b[0m');
  {
    // Si on retirait le prédicat « vide » (écrire même si occupée), le cas « occupée différente » produirait une écriture.
    const r = planifier(base({ sujets: [{ code: 'M102', titre: 'Nouveau', statut: 'Montage', journaliste: 'Bob', format: 'Mag' }], prerempli: { '✏️ Mag': { M102: { vide: false, contenu: { titre: 'Ancien', statut: 'En cours', journ: 'Bob Durand' } } } } }));
    ok('mordant « jamais écraser » : la règle NE produit PAS d\'écriture sur une ligne occupée différente', !aEcrire(r, 'M102'));
  }
  {
    // Mordant asymétrie : une feuille en retard DOIT produire une insertion (sinon on écrirait zéro sur les 35).
    const r = planifier(base({ sujets: [brandSujet('B33E')], brandFeuille: { B33: { present: true, lettres: ['A', 'B', 'C'], derniereLigne: 42 } }, registre: { B33: { derniereLettre: 'E' } } }));
    ok('mordant asymétrie : feuille en retard → insertion (zéro écriture = échec du besoin)', !!aEcrire(r, 'B33E'));
  }
  {
    // Mordant alias : SANS alias, le code gelé sortirait comme une ACTION (→ doublon) ; AVEC alias → déjà à jour.
    const cfg = (aliasMap) => base({ sujets: [{ code: 'B09AB', titre: 'X', statut: 'Montage', journaliste: 'Alice', format: 'Brand' }], aliasMap, codesTousOnglets: { B09BB: '✏️ Brand' }, brandFeuille: { B09: { present: true, lettres: ['BB', 'CC'], derniereLigne: 10 } }, registre: { B09: { derniereLettre: 'AC' } } });
    const avec = planifier(cfg({ B09AB: 'B09BB' })), sans = planifier(cfg({}));
    ok('mordant alias : avec → déjà à jour ; sans → une ACTION (preuve du doublon évité)', avec.dejaAJour.includes('B09AB') && sans.aLaMain.some(x => x.code === 'B09AB') && !avec.aEcrire.length);
  }
  {
    // ⛔ MORDANT détection par TYPE : l'onglet Brand porte ici le vrai préfixe (« ✏️ Brand » via ongletDe, jamais la
    // chaîne nue 'Brand') et il n'existe AUCUNE entrée pré-remplie pour lui. La détection par TYPE doit l'INSÉRER.
    // Si on revenait à la détection par NOM (onglet === 'Brand'), ce sujet tomberait en « ligne pré-remplie absente » —
    // la panne muette exacte de la prod. La preuve que le type mord : il est inséré, et JAMAIS signalé.
    const r = planifier(base({ sujets: [brandSujet('B33D')], brandFeuille: { B33: { present: true, lettres: ['A', 'B', 'C'], derniereLigne: 7, separateurOk: true } }, registre: { B33: { derniereLettre: 'D' } } }));
    ok('mordant type : onglet Brand au nom quelconque → INSÈRE (par-nom aurait produit « absente »)', !!aEcrire(r, 'B33D') && aEcrire(r, 'B33D').mode === 'inserer' && r.aLaMain.every(x => x.code !== 'B33D'));
  }

  console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  process.exit(fails ? 1 : 0);
})();

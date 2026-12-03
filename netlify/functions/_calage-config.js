'use strict';
// _calage-config.js — config NON SENSIBLE du calage, sortie des variables d'environnement (option b, déc. 2026 :
// le total des variables Netlify dépassait le plafond 4 Ko d'AWS Lambda). Ici de la STRUCTURE, pas des secrets,
// pas des noms de clients :
//   · ONGLETS     : format HAVANA → { onglet (nom exact de l'onglet, emoji compris), type }
//   · STATUT_MAP  : statut HAVANA → statut feuille
//   · ENTETES     : libellés d'en-tête de colonnes de la feuille « Sujets lancés »
//   · CHAMPS      : noms des propriétés Notion (DB_PROD)
// ⛔ Jamais servi en statique : /netlify/* → 404 (force=true) ; l'invocation passe par /.netlify/. Fichier require, pas exposé.
// CALAGE_SHEET_ID (identifiant de la feuille) et CALAGE_ALIAS (codes réels) RESTENT des variables — pas ici.
// calage-sujets.js lit ces valeurs par DÉFAUT ; une variable d'environnement de même nom, si elle existe, les SURCHARGE.

module.exports = {
  ONGLETS: { "MAG": { "onglet": "✏️ Mag", "type": "prerempli" }, "Desk": { "onglet": "✏️ Desk", "type": "prerempli" }, "Face Cam": { "onglet": "✏️ Face Cam", "type": "prerempli" }, "YouTube": { "onglet": "✏️ Youtube", "type": "prerempli" }, "Brand": { "onglet": "✏️ Brand", "type": "brand" } },
  STATUT_MAP: { "Brief / Idée": "En cours de lancement", "Séquencier en cours": "En cours de lancement", "Séquencier validé": "En cours de lancement", "En tournage": "En tournage", "Montage": "En montage", "En montage": "En montage", "Post-prod": "En montage", "Retours": "En montage", "Validation chef": "En montage", "En validation": "En montage", "PAD": "PAD", "Publié": "Diffusé" },
  ENTETES: { "code": "id", "titre": "Sujets", "statut": "Statut", "journaliste": "Journaliste" },
  CHAMPS: { "code": "Code", "titre": "Titre", "statut": "Statut", "journaliste": "Journaliste", "format": "Format" }
};

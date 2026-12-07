'use strict';
// Banc de scénarios — pilote le VRAI calage-sujets.handler (lecture feuille lignes 80-110 + planifier + écriture)
// avec Notion/Sheets/auth mockés. 100 % données FABRIQUÉES (aucun nom de client/monteur/chemin réel). Les LIGNES
// CLIENT PORTENT LEUR CODE en colonne id (['B18'], ['B56']) comme dans la vraie feuille.
//
// Couvre : insertion Brand (#2 ordre des lettres, prouvé jusqu'à l'ÉCRITURE), #9 bloc non contigu, #10 séparateur,
// trim+casse, onglets pré-remplis, alias, format sans onglet (agrégé), et l'anti-TOCTOU de l'écriture. Les cas
// corrects restent comme garde-fous anti-régression ; les mordants prouvent que chaque garde MORD.

const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const DB_PROD = '01a8dc7d-1cc2-4209-9afe-a3bd90a87e20';
const DB_EQUIPE = 'df0e44e1-7c9c-4427-a9c2-af7b6da78fcb';
const DB_CLIENTS_BRAND = '67abbb5f-f6a6-4937-89e3-6c852c515a8e';

// ─── Config fabriquée ───
process.env.CALAGE_SHEET_ID = 'x';
process.env.CALAGE_ONGLETS = JSON.stringify({ 'Face Cam': { onglet: '✏️ Face Cam', type: 'prerempli' }, 'Mag': { onglet: '✏️ Mag', type: 'prerempli' }, 'Brand': { onglet: '✏️ Brand', type: 'brand' } });
process.env.CALAGE_STATUT_MAP = JSON.stringify({ 'Montage': 'En cours', 'En ligne': 'Publié' });
process.env.CALAGE_ENTETES = JSON.stringify({ code: 'Code', titre: 'Titre', statut: 'Statut', journaliste: 'Journaliste' });
process.env.CALAGE_CHAMPS = JSON.stringify({ code: 'Code', titre: 'Titre', statut: 'Statut', journaliste: 'Journaliste', format: 'Format' });
process.env.NOTION_TOKEN = 't';

// ─── Shims auth/SA (le cœur _calage reste réel) ───
const Module = require('module'); const orig = Module._load;
Module._load = function (r) {
  if (r === './_auth') return { verifyUser: async () => ({ ok: true, user: { role: 'Chef', tousLesDroits: false, nom: 'Chef Test' } }) };
  if (r === './_drive') return { getSA: async () => ({ token: 't' }) };
  return orig.apply(this, arguments);
};

// ─── Mock réseau ───
let SC = {};
const okJson = (o) => ({ ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o) });
const notionPages = (results) => okJson({ results, has_more: false, next_cursor: null });
const sujetPage = (s) => ({ properties: { Code: { rich_text: [{ plain_text: s.code }] }, Titre: { rich_text: [{ plain_text: s.titre || 'T' }] }, Statut: { select: { name: s.statut } }, Journaliste: { rich_text: [{ plain_text: s.journaliste || '' }] }, Format: { select: { name: s.format } } } });
const equipePage = (e) => ({ properties: { Nom: { title: [{ plain_text: e.nom }] }, 'Nom complet': { rich_text: [{ plain_text: e.nomComplet }] } } });
const clientPage = (p, der) => ({ properties: { Code: { rich_text: [{ plain_text: p }] }, 'Dernière lettre': { rich_text: [{ plain_text: der }] } } });

global.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes('/databases/' + DB_PROD + '/query')) return notionPages((SC.sujets || []).map(sujetPage));
  if (u.includes('/databases/' + DB_EQUIPE + '/query')) return notionPages((SC.equipe || []).map(equipePage));
  if (u.includes('/databases/' + DB_CLIENTS_BRAND + '/query')) return notionPages(Object.entries(SC.registre || {}).map(([p, v]) => clientPage(p, v.derniereLettre)));
  if (u.includes('values:batchGet')) {
    const ranges = [...u.matchAll(/ranges=([^&]+)/g)].map(m => decodeURIComponent(m[1]));
    return okJson({ valueRanges: ranges.map(r => { const m = /'([^']+)'/.exec(r); return { values: (SC.grilles && SC.grilles[m ? m[1] : '']) || [] }; }) });
  }
  if (u.includes('values:batchUpdate')) { SC.writes = JSON.parse(opts.body).data; return okJson({}); }       // remplir (cellules)
  if (u.includes('fields=sheets.properties')) return okJson({ sheets: [{ properties: { title: '✏️ Brand', sheetId: 777 } }, { properties: { title: '✏️ Face Cam', sheetId: 111 } }, { properties: { title: '✏️ Mag', sheetId: 222 } }] });
  if (u.includes(':batchUpdate')) { SC.struct = JSON.parse(opts.body).requests; return okJson({ replies: [] }); } // insertion Brand (structurel)
  if (u.includes('api.notion.com/v1/pages')) return okJson({ id: 'n' });
  return okJson({});
};

const { handler } = require(path.join(ROOT, 'netlify/functions/calage-sujets'));
const H = ['Code', 'Titre', 'Statut', 'Journaliste'];
const EQ = [{ nom: 'Alex', nomComplet: 'Alex Martin' }, { nom: 'Sam', nomComplet: 'Sam Petit' }];
const S = (code, format, statut, journ) => ({ code, titre: 'Titre ' + code, statut: statut || 'Montage', journaliste: journ || 'Alex', format });

async function run(sc) {
  SC = Object.assign({ equipe: EQ, registre: {}, grilles: {} }, sc); SC.writes = undefined; SC.struct = undefined;
  if (sc.alias) process.env.CALAGE_ALIAS = JSON.stringify(sc.alias); else delete process.env.CALAGE_ALIAS;
  const res = await handler({ httpMethod: 'POST', headers: { 'x-rm-id': 'i', 'x-rm-code': 'c' }, body: JSON.stringify(sc.body || { mode: 'rapport' }) });
  const b = JSON.parse(res.body);
  return { b, plan: b.plan || b, struct: SC.struct, writes: SC.writes, statusCode: res.statusCode };
}

let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };
const ins = (plan, code) => (plan.aEcrire || []).find(w => w.code === code && w.mode === 'inserer');
const rem = (plan, code) => (plan.aEcrire || []).find(w => w.code === code && w.mode === 'remplir');
const signale = (plan, code, motif) => (plan.aLaMain || []).some(x => x.code === code && (!motif || x.raison.indexOf(motif) !== -1));
const deja = (plan, code) => (plan.dejaAJour || []).includes(code);

(async () => {
  console.log('\n\x1b[1mBrand — insertion en fin de bloc (lignes client portant leur code)\x1b[0m');

  // 1 — une mission en fin de bloc. Feuille: client B18 + A,B ; registre C ; HAVANA C.
  {
    const { plan } = await run({ sujets: [S('B18C', 'Brand')], registre: { B18: { derniereLettre: 'C' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], ['']] } });
    const e = ins(plan, 'B18C');
    ok('1. une mission → insérée après la dernière ligne du bloc (L4)', !!e && e.apresLigne === 4);
  }

  // 2 — TROIS missions du même client, DONNÉES EN DÉSORDRE (E,C,D) → ressortent C,D,E (ordre des lettres).
  {
    const { plan } = await run({ sujets: [S('B18E', 'Brand'), S('B18C', 'Brand'), S('B18D', 'Brand')], registre: { B18: { derniereLettre: 'E' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], ['']] } });
    const codes = (plan.aEcrire || []).filter(w => w.mode === 'inserer').map(w => w.code);
    ok('2. #2 — trois missions en désordre → plan en ordre de lettre C,D,E', codes.join(',') === 'B18C,B18D,B18E');
    ok('2. #2 — toutes après la même ligne de fin de bloc (L4)', (plan.aEcrire || []).every(w => w.mode !== 'inserer' || w.apresLigne === 4));
  }

  // 3 — deux clients différents dans le même passage, chacun inséré dans SON bloc.
  {
    const { plan } = await run({ sujets: [S('B18C', 'Brand'), S('B20B', 'Brand')], registre: { B18: { derniereLettre: 'C' }, B20: { derniereLettre: 'B' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], [''], ['B20'], ['B20A', 't', 's', 'j'], ['']] } });
    ok('3. deux clients → B18C@4 et B20B@7, chacun dans son bloc', ins(plan, 'B18C') && ins(plan, 'B18C').apresLigne === 4 && ins(plan, 'B20B') && ins(plan, 'B20B').apresLigne === 7);
  }

  // 4 — trou au milieu (feuille G,J) : poser H (antérieure à J) → milieu ; poser K (après J) → insérée.
  {
    const { plan } = await run({ sujets: [S('B18H', 'Brand'), S('B18K', 'Brand')], registre: { B18: { derniereLettre: 'K' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18G', 't', 's', 'j'], ['B18J', 't', 's', 'j'], ['']] } });
    ok('4. trou au milieu → H signalée « milieu », K insérée', signale(plan, 'B18H', 'milieu du bloc') && !ins(plan, 'B18H') && ins(plan, 'B18K'));
  }

  // 5 — feuille en avance sur le registre (feuille max M, registre D) : poser C absente → signaler.
  {
    const { plan } = await run({ sujets: [S('B18C', 'Brand')], registre: { B18: { derniereLettre: 'D' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18M', 't', 's', 'j'], ['']] } });
    ok('5. feuille en avance (M > registre D) → signalée, pas insérée', signale(plan, 'B18C', 'feuille en avance') && !ins(plan, 'B18C'));
  }

  // 6 — bloc client absent → signalé, jamais créé depuis le registre.
  {
    const { plan } = await run({ sujets: [S('B30A', 'Brand')], registre: {}, grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['']] } });
    ok('6. bloc absent → signalé (jamais créé)', signale(plan, 'B30A', 'inexistant') && !ins(plan, 'B30A'));
  }

  // 7 — client présent (ligne portant SON CODE B56), ZÉRO mission → on insère A après la ligne client (cas tranché OK).
  {
    const { plan } = await run({ sujets: [S('B56A', 'Brand')], registre: { B56: { derniereLettre: 'A' } },
      grilles: { '✏️ Brand': [H, ['B10'], ['B10A', 't', 's', 'j'], [''], ['B56'], ['']] } });
    const e = ins(plan, 'B56A');
    ok('7. client présent sans mission → B56A insérée après la ligne client (L5)', !!e && e.apresLigne === 5);
  }

  // 8 — lettre déjà présente → déjà à jour, aucun doublon.
  {
    const { plan } = await run({ sujets: [S('B18C', 'Brand')], registre: { B18: { derniereLettre: 'C' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], ['B18C', 't', 's', 'j'], ['']] } });
    ok('8. lettre déjà présente → déjà à jour, pas de doublon', deja(plan, 'B18C') && !ins(plan, 'B18C'));
  }

  // 9 — BLOC NON CONTIGU : B18 A,B puis un B18C égaré sous un autre client. Poser B18D → client ENTIER signalé.
  {
    const { plan } = await run({ sujets: [S('B18D', 'Brand')], registre: { B18: { derniereLettre: 'D' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], [''], ['B40'], ['B18C', 't', 's', 'j'], ['']] } });
    ok('9. #9 — bloc non contigu → signalé « non contigu », RIEN inséré', signale(plan, 'B18D', 'non contigu') && !ins(plan, 'B18D'));
  }

  console.log('\n\x1b[1m#10 — séparateur : exactement une ligne vide après le bloc\x1b[0m');
  // 10a — une ligne vide → on insère.
  {
    const { plan } = await run({ sujets: [S('B18C', 'Brand')], registre: { B18: { derniereLettre: 'C' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], [''], ['B20'], ['B20A', 't', 's', 'j'], ['']] } });
    ok('10a. une ligne vide → insérée (séparateur sain)', !!ins(plan, 'B18C'));
  }
  // 10b — DEUX lignes vides → séparateur douteux → signalé (ne devine pas).
  {
    const { plan } = await run({ sujets: [S('B18C', 'Brand')], registre: { B18: { derniereLettre: 'C' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], [''], [''], ['B20'], ['B20A', 't', 's', 'j'], ['']] } });
    ok('10b. #10 — deux lignes vides → signalé « séparateur », pas inséré', signale(plan, 'B18C', 'séparateur') && !ins(plan, 'B18C'));
  }
  // 10c — ZÉRO ligne vide (blocs collés) → signalé.
  {
    const { plan } = await run({ sujets: [S('B18C', 'Brand')], registre: { B18: { derniereLettre: 'C' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], ['B20'], ['B20A', 't', 's', 'j'], ['']] } });
    ok('10c. #10 — blocs collés (zéro vide) → signalé « séparateur », pas inséré', signale(plan, 'B18C', 'séparateur') && !ins(plan, 'B18C'));
  }

  // 11 — lettres au-delà de Z : feuille Z,AA,AB ; poser AC (nouvelle) ; Z/AA déjà présentes.
  {
    const { plan } = await run({ sujets: [S('B18AC', 'Brand'), S('B18Z', 'Brand'), S('B18AA', 'Brand')], registre: { B18: { derniereLettre: 'AC' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18Z', 't', 's', 'j'], ['B18AA', 't', 's', 'j'], ['B18AB', 't', 's', 'j'], ['']] } });
    ok('11. multi-lettres → AC insérée, Z et AA déjà à jour', ins(plan, 'B18AC') && deja(plan, 'B18Z') && deja(plan, 'B18AA'));
  }

  console.log('\n\x1b[1mOnglets pré-remplis — écrire SSI vide, jamais écraser ; alias ; format\x1b[0m');
  // 12 — ligne vide → remplir.
  {
    const { plan } = await run({ sujets: [S('F100', 'Face Cam')], grilles: { '✏️ Face Cam': [H, ['F100', '', '', '']] } });
    const e = rem(plan, 'F100');
    ok('12. ligne vide → à remplir, statut mappé, nom résolu', !!e && e.statutFeuille === 'En cours' && e.journaliste === 'Alex Martin');
  }
  // 13 — remplie, libellé différent → déjà à jour + divergence (jamais une action).
  {
    const { plan } = await run({ sujets: [S('F101', 'Face Cam', 'Montage', 'Sam')], grilles: { '✏️ Face Cam': [H, ['F101', 'Autre', 'Autre', 'Sam Petit']] } });
    ok('13. remplie, libellé différent → déjà à jour, 0 action, divergence=1', deja(plan, 'F101') && !rem(plan, 'F101') && !signale(plan, 'F101') && plan.divergences === 1);
  }
  // 14 — code absent du pré-remplissage → signalé.
  {
    const { plan } = await run({ sujets: [S('F999', 'Face Cam')], grilles: { '✏️ Face Cam': [H, ['F100', '', '', '']] } });
    ok('14. code absent → signalé', signale(plan, 'F999', 'absente'));
  }
  // 15 — même code dans un AUTRE onglet → signalé.
  {
    const { plan } = await run({ sujets: [S('F100', 'Face Cam')], grilles: { '✏️ Face Cam': [H, ['F100', '', '', '']], '✏️ Mag': [H, ['F100', 'x', 'y', 'z']] } });
    ok('15. même code dans un autre onglet → signalé', signale(plan, 'F100', 'déjà présent'));
  }
  // 16 — trim + casse des deux côtés : feuille «  F200  », HAVANA « f200 » → même code → remplir.
  {
    const { plan } = await run({ sujets: [{ code: ' f200 ', titre: 'T', statut: 'Montage', journaliste: 'Alex', format: 'Face Cam' }], grilles: { '✏️ Face Cam': [H, [' F200 ', '', '', '']] } });
    ok('16. trim + casse normalisés des deux côtés → F200 à remplir', !!rem(plan, 'F200'));
  }
  // 17 — statut non mappé → signalé, jamais deviné.
  {
    const { plan } = await run({ sujets: [{ code: 'F300', titre: 'T', statut: 'Idées', journaliste: 'Alex', format: 'Face Cam' }], grilles: { '✏️ Face Cam': [H, ['F300', '', '', '']] } });
    ok('17. statut non mappé → signalé, pas écrit', signale(plan, 'F300', 'non mappé') && !rem(plan, 'F300'));
  }
  // 18 — alias présent dans la feuille → déjà à jour (ni écrit, ni action).
  {
    const { plan } = await run({ sujets: [S('F310', 'Face Cam')], alias: { F310: 'F310OLD' }, grilles: { '✏️ Face Cam': [H, ['F310OLD', 'x', 'y', 'z']] } });
    ok('18. alias présent → déjà à jour (ni écrit, ni signalé)', deja(plan, 'F310') && !rem(plan, 'F310') && !signale(plan, 'F310'));
  }
  // 19 — format sans onglet configuré → AGRÉGÉ (formatsSansOnglet), PAS dans « à la main ».
  {
    const { plan } = await run({ sujets: [S('D100', 'Desk'), S('D101', 'Desk')], grilles: {} });
    const f = (plan.formatsSansOnglet || []).find(x => x.format === 'Desk');
    ok('19. E4 — format sans onglet → agrégé (Desk:2), 0 ligne « à la main »', !!f && f.n === 2 && !signale(plan, 'D100') && !signale(plan, 'D101'));
  }

  console.log('\n\x1b[1mÉcriture (mode ecriture) — anti-TOCTOU + insertion Brand réelle (#2 jusqu\'à la feuille)\x1b[0m');
  // 20 — ÉCRITURE Brand : trois missions EN DÉSORDRE (E,C,D) d'un client → UNE insertion de 3 lignes, en ordre C,D,E.
  {
    const { b, struct } = await run({ sujets: [S('B18E', 'Brand'), S('B18C', 'Brand'), S('B18D', 'Brand')], registre: { B18: { derniereLettre: 'E' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], ['']] },
      body: { mode: 'ecriture', codesPrevus: ['B18C', 'B18D', 'B18E'] } });
    const insReq = (struct || []).find(r => r.insertDimension);
    const upd = (struct || []).find(r => r.updateCells);
    const codesEcrits = upd ? upd.updateCells.rows.map(row => (row.values[0].userEnteredValue || {}).stringValue) : [];
    ok('20. écriture Brand → insertDimension 3 lignes en fin de bloc (startIndex 4, endIndex 7, gid Brand)',
      !!insReq && insReq.insertDimension.range.sheetId === 777 && insReq.insertDimension.range.startIndex === 4 && insReq.insertDimension.range.endIndex === 7);
    ok('20. #2 jusqu\'à la feuille → lignes écrites DANS l\'ordre C,D,E (désordre en entrée)', codesEcrits.join(',') === 'B18C,B18D,B18E');
    ok('20. insertion hérite du format de la ligne au-dessus (inheritFromBefore)', !!insReq && insReq.insertDimension.inheritFromBefore === true);
    ok('20. réponse → inserees = [C,D,E] + phrase de rafraîchissement du reporting', (b.inserees || []).join(',') === 'B18C,B18D,B18E' && /rafraîchissement/.test(b.message || ''));
  }

  // 21 — ÉCRITURE deux clients : posés du BAS vers le HAUT (apresLigne décroissant) pour ne pas décaler les lignes écrites.
  {
    const { struct } = await run({ sujets: [S('B18C', 'Brand'), S('B20B', 'Brand')], registre: { B18: { derniereLettre: 'C' }, B20: { derniereLettre: 'B' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], [''], ['B20'], ['B20A', 't', 's', 'j'], ['']] },
      body: { mode: 'ecriture', codesPrevus: ['B18C', 'B20B'] } });
    const starts = (struct || []).filter(r => r.insertDimension).map(r => r.insertDimension.range.startIndex);
    ok('21. deux clients insérés du bas vers le haut (startIndex décroissant : 7 puis 4)', starts.join(',') === '7,4');
  }

  // 22 — ANTI-TOCTOU : B18D montré au rapport, mais la feuille a reçu B18D entre-temps → disparu, RIEN inséré.
  {
    const { b, struct } = await run({ sujets: [S('B18D', 'Brand')], registre: { B18: { derniereLettre: 'D' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], ['B18C', 't', 's', 'j'], ['B18D', 't', 's', 'j'], ['']] },
      body: { mode: 'ecriture', codesPrevus: ['B18D'] } });
    ok('22. anti-TOCTOU → B18D posée entre-temps : disparu, 0 insertion', (b.inserees || []).length === 0 && (b.disparus || []).includes('B18D') && !(struct || []).some(r => r.insertDimension));
  }

  // 23 — ⛔ MORDANT GARDE onglet masqué : l'onglet porte le VRAI nom « 🔒 Data Content » (avec cadenas, comme la feuille).
  // La garde /\bdata\b/i le bloque. L'ANCIENNE regex ancrée /^\s*data/ le laissait passer (le nom commence par 🔒, pas \s)
  // → il aurait été écrit : panne silencieuse dans un onglet masqué. La preuve que la garde mord : rien n'est écrit.
  {
    process.env.CALAGE_ONGLETS = JSON.stringify({ 'Face Cam': { onglet: '✏️ Face Cam', type: 'prerempli' }, 'Secret': { onglet: '🔒 Data Content', type: 'prerempli' }, 'Brand': { onglet: '✏️ Brand', type: 'brand' } });
    const { b, writes } = await run({ sujets: [S('Z1', 'Secret')], grilles: { '🔒 Data Content': [H, ['Z1', '', '', '']], '✏️ Face Cam': [H], '✏️ Brand': [H] },
      body: { mode: 'ecriture', codesPrevus: ['Z1'] } });
    ok('23. ⛔ onglet masqué « 🔒 Data Content » (vrai nom) → jamais écrit (par-ancre l\'aurait écrit)', (b.ecrites || []).length === 0 && !(writes && writes.length));
    process.env.CALAGE_ONGLETS = JSON.stringify({ 'Face Cam': { onglet: '✏️ Face Cam', type: 'prerempli' }, 'Mag': { onglet: '✏️ Mag', type: 'prerempli' }, 'Brand': { onglet: '✏️ Brand', type: 'brand' } });
  }

  console.log('\n\x1b[1mMordants — chaque garde MORD\x1b[0m');
  // M1 — #2 : si on ne triait pas, l'entrée E,C,D ressortirait E,C,D ; le tri DOIT donner C,D,E (déjà prouvé en 2/20).
  {
    const { plan } = await run({ sujets: [S('B18E', 'Brand'), S('B18C', 'Brand'), S('B18D', 'Brand')], registre: { B18: { derniereLettre: 'E' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], ['']] } });
    const codes = (plan.aEcrire || []).filter(w => w.mode === 'inserer').map(w => w.code);
    ok('M1. mordant #2 : entrée E,C,D → sortie C,D,E (jamais l\'ordre d\'entrée)', codes.join(',') === 'B18C,B18D,B18E' && codes.join(',') !== 'B18E,B18C,B18D');
  }
  // M2 — #9 : le MÊME bloc rendu CONTIGU insère normalement ; coupé, il signale. La différence = la garde #9.
  {
    const contigu = await run({ sujets: [S('B18D', 'Brand')], registre: { B18: { derniereLettre: 'D' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], ['B18C', 't', 's', 'j'], ['']] } });
    const coupe = await run({ sujets: [S('B18D', 'Brand')], registre: { B18: { derniereLettre: 'D' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], [''], ['B40'], ['B18C', 't', 's', 'j'], ['']] } });
    ok('M2. mordant #9 : contigu → insère ; coupé → signale (la garde fait la différence)', !!ins(contigu.plan, 'B18D') && !ins(coupe.plan, 'B18D') && signale(coupe.plan, 'B18D', 'non contigu'));
  }
  // M3 — #10 : le MÊME bloc avec UNE vide insère ; avec DEUX vides, signale. La différence = la garde #10.
  {
    const uneVide = await run({ sujets: [S('B18C', 'Brand')], registre: { B18: { derniereLettre: 'C' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], [''], ['B20'], ['B20A', 't', 's', 'j'], ['']] } });
    const deuxVides = await run({ sujets: [S('B18C', 'Brand')], registre: { B18: { derniereLettre: 'C' } },
      grilles: { '✏️ Brand': [H, ['B18'], ['B18A', 't', 's', 'j'], ['B18B', 't', 's', 'j'], [''], [''], ['B20'], ['B20A', 't', 's', 'j'], ['']] } });
    ok('M3. mordant #10 : une vide → insère ; deux vides → signale', !!ins(uneVide.plan, 'B18C') && !ins(deuxVides.plan, 'B18C') && signale(deuxVides.plan, 'B18C', 'séparateur'));
  }

  console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('ERREUR BANC :', e && e.stack || e); process.exit(2); });

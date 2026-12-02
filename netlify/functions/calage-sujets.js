'use strict';
// calage-sujets.js — PONT HAVANA → feuille « Sujets lancés ». PR 1 : MODE RAPPORT UNIQUEMENT (zéro écriture).
// Réservé aux Chefs et à « Tous les droits ». Lit la feuille (API Sheets) + HAVANA (Notion), applique la règle
// pure (_calage.planifier) et RENVOIE le plan — rien n'est écrit dans la feuille.
//
// ⛔ PRÉ-REQUIS À CONFIRMER (cf. rapport de PR) :
//   1. L'API Google Sheets doit être ACTIVÉE sur le projet GCP (distincte de l'API Drive). Sinon 403.
//   2. Variables Netlify (aucune valeur réelle dans le dépôt — ni ID de classeur, ni nom de client/onglet) :
//      CALAGE_SHEET_ID     : id du classeur.
//      CALAGE_ONGLETS      : JSON { "<format HAVANA>": { "onglet":"<nom>", "type":"prerempli"|"brand" }, … }.
//      CALAGE_STATUT_MAP   : JSON { "<statut HAVANA>": "<statut feuille>", … } (les 12→6 fixés par David).
//      CALAGE_ENTETES      : JSON { "code","titre","statut","journaliste" } = libellés d'en-tête (onglets pré-remplis).
//      CALAGE_CHAMPS       : JSON { "code","titre","statut","journaliste","format" } = noms de propriétés Notion (DB_PROD).
//      CALAGE_DB           : (optionnel) base Notion « Calages » pour tracer chaque passage.
//   Le journaliste « nom complet » vient de l'équipe Notion (champ « Nom complet ») — aucune table de noms dans le dépôt.

const { verifyUser } = require('./_auth');
const drivePkg = require('./_drive');
const getSA = drivePkg.getSA;
const { planifier } = require('./_calage');

const DB_PROD = '01a8dc7d-1cc2-4209-9afe-a3bd90a87e20';      // Sujets (même id que les autres fonctions)
const DB_EQUIPE = 'df0e44e1-7c9c-4427-a9c2-af7b6da78fcb';
const DB_CLIENTS_BRAND = '67abbb5f-f6a6-4937-89e3-6c852c515a8e';
const NOSTORE = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

function envJSON(nom) { const v = process.env[nom]; if (!v) throw new Error('config manquante : ' + nom); try { return JSON.parse(v); } catch (e) { throw new Error('config illisible (JSON) : ' + nom); } }

// ─── Notion (lecture, patron fetch direct comme les autres fonctions) ───
async function notionQuery(dbId, token, body) {
  const out = []; let cursor;
  do {
    const r = await fetch('https://api.notion.com/v1/databases/' + dbId + '/query', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ page_size: 100, start_cursor: cursor }, body || {}))
    });
    if (!r.ok) throw new Error('Notion query ' + dbId + ' : ' + r.status);
    const d = await r.json(); out.push(...(d.results || [])); cursor = d.has_more ? d.next_cursor : null;
  } while (cursor);
  return out;
}
const txt = (p) => (p && (p.title || p.rich_text) && (p.title || p.rich_text)[0] && (p.title || p.rich_text)[0].plain_text) || '';
const sel = (p) => (p && p.select && p.select.name) || '';
const champ = (pr, p) => { const v = pr[p]; if (!v) return ''; return v.title || v.rich_text ? txt(v) : sel(v); };

// ─── Sheets (lecture seule) ───
async function sheetsBatchGet(sheetId, ranges, token) {
  const qs = ranges.map(r => 'ranges=' + encodeURIComponent(r)).join('&');
  const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId) + '/values:batchGet?majorDimension=ROWS&' + qs, {
    headers: { 'Authorization': 'Bearer ' + token }
  });
  if (!r.ok) { const b = await r.text().catch(() => ''); throw new Error('Sheets read ' + r.status + (r.status === 403 ? ' (API Sheets activée sur le projet GCP ?)' : '') + ' ' + b.slice(0, 160)); }
  return (await r.json()).valueRanges || [];
}
const colIndex = (entete, libelle) => entete.findIndex(c => (c || '').trim() === libelle);
const prefixeDe = (code) => { const m = /^([A-Za-z]*\d+)([A-Za-z]*)$/.exec(String(code || '')); return m ? { prefixe: m[1], lettre: (m[2] || '').toUpperCase() } : { prefixe: '', lettre: '' }; };

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: NOSTORE, body: JSON.stringify({ ok: false, error: 'Method not allowed' }) };
  // 1) Identité + GARDE DE RÔLE DANS la fonction (cacher le bouton ne protège rien).
  const id = (event.headers && (event.headers['x-rm-id'] || event.headers['X-Rm-Id'])) || '';
  const code = (event.headers && (event.headers['x-rm-code'] || event.headers['X-Rm-Code'])) || '';
  const vu = await verifyUser({ id, code });
  if (!vu.ok) return { statusCode: 401, headers: NOSTORE, body: JSON.stringify({ ok: false, error: 'Authentification requise' }) };
  if (!(vu.user.role === 'Chef' || vu.user.tousLesDroits === true)) return { statusCode: 403, headers: NOSTORE, body: JSON.stringify({ ok: false, error: 'Réservé aux chefs' }) };

  try {
    const SHEET_ID = process.env.CALAGE_SHEET_ID; if (!SHEET_ID) throw new Error('config manquante : CALAGE_SHEET_ID');
    const ONGLETS = envJSON('CALAGE_ONGLETS');      // { format: { onglet, type } }
    const statutMap = envJSON('CALAGE_STATUT_MAP');
    const ENTETES = envJSON('CALAGE_ENTETES');      // { code, titre, statut, journaliste }
    const CHAMPS = envJSON('CALAGE_CHAMPS');        // { code, titre, statut, journaliste, format }
    const NOTION_TOKEN = process.env.NOTION_TOKEN;
    const { token } = await getSA();

    // 2) HAVANA : sujets, équipe (nom complet), registre clients Brand.
    const [pagesSujets, pagesEquipe, pagesClients] = await Promise.all([
      notionQuery(DB_PROD, NOTION_TOKEN),
      notionQuery(DB_EQUIPE, NOTION_TOKEN),
      notionQuery(DB_CLIENTS_BRAND, NOTION_TOKEN)
    ]);
    const sujets = pagesSujets.map(p => { const pr = p.properties || {}; return {
      code: champ(pr, CHAMPS.code), titre: champ(pr, CHAMPS.titre), statut: champ(pr, CHAMPS.statut),
      journaliste: champ(pr, CHAMPS.journaliste), format: champ(pr, CHAMPS.format)
    }; }).filter(s => s.code);
    const equipe = pagesEquipe.map(p => { const pr = p.properties || {}; return { nom: txt(pr['Nom']), nomComplet: txt(pr['Nom complet']) }; });
    const registre = {}; for (const p of pagesClients) { const pr = p.properties || {};
      const codeClient = champ(pr, 'Code'); const der = champ(pr, 'Dernière lettre');
      if (codeClient) registre[codeClient] = { derniereLettre: (der || '').toUpperCase() };
    }

    // 3) Feuille : un batchGet sur tous les onglets déclarés (A1:Z + large). Normalisation en entrées de _calage.
    const onglets = [...new Set(Object.values(ONGLETS).map(o => o.onglet))];
    const typeDe = {}; for (const o of Object.values(ONGLETS)) typeDe[o.onglet] = o.type;
    const ranges = onglets.map(o => "'" + o + "'!A1:Z2000");
    const vr = await sheetsBatchGet(SHEET_ID, ranges, token);
    const grilleDe = {}; vr.forEach((v, i) => { grilleDe[onglets[i]] = v.values || []; });

    const prerempli = {}, codesTousOnglets = {}, brandFeuille = {};
    for (const onglet of onglets) {
      const g = grilleDe[onglet] || []; const entete = g[0] || [];
      if (typeDe[onglet] === 'brand') {
        // Blocs par PRÉFIXE CODE (jamais par nom de client). Une ligne vide = séparateur. derniereLigne = dernière mission.
        const cCode = colIndex(entete, ENTETES.code);
        for (let i = 1; i < g.length; i++) {
          const cellCode = ((g[i] || [])[cCode] || '').trim();
          if (!cellCode) continue;
          const { prefixe, lettre } = prefixeDe(cellCode);
          if (!prefixe) continue;
          codesTousOnglets[cellCode] = onglet;
          if (!brandFeuille[prefixe]) brandFeuille[prefixe] = { present: true, lettres: [], derniereLigne: i + 1 };
          if (lettre) { brandFeuille[prefixe].lettres.push(lettre); brandFeuille[prefixe].derniereLigne = i + 1; } // 1-based ligne feuille
        }
      } else {
        const cCode = colIndex(entete, ENTETES.code), cTit = colIndex(entete, ENTETES.titre), cSta = colIndex(entete, ENTETES.statut), cJou = colIndex(entete, ENTETES.journaliste);
        prerempli[onglet] = {};
        for (let i = 1; i < g.length; i++) {
          const row = g[i] || []; const cCodeV = (row[cCode] || '').trim();
          if (!cCodeV) continue;
          codesTousOnglets[cCodeV] = onglet;
          const titre = (row[cTit] || '').trim(), statut = (row[cSta] || '').trim(), journ = (row[cJou] || '').trim();
          prerempli[onglet][cCodeV] = { vide: !titre && !statut && !journ, contenu: { titre, statut, journ }, ligne: i + 1 };
        }
      }
    }

    const ongletDe = (format) => (ONGLETS[format] && ONGLETS[format].onglet) || '';
    const plan = planifier({ sujets, statutMap, equipe, prerempli, codesTousOnglets, brandFeuille, registre, ongletDe });

    // 4) Trace « Calages » (best-effort : n'empêche jamais le rapport).
    if (process.env.CALAGE_DB) {
      try {
        await fetch('https://api.notion.com/v1/pages', { method: 'POST',
          headers: { 'Authorization': 'Bearer ' + NOTION_TOKEN, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
          body: JSON.stringify({ parent: { database_id: process.env.CALAGE_DB }, properties: {
            'Nom': { title: [{ text: { content: 'Rapport ' + new Date().toISOString().slice(0, 16).replace('T', ' ') } }] },
            'Mode': { select: { name: 'rapport' } }, 'Par': { rich_text: [{ text: { content: vu.user.nom || '' } }] },
            'À écrire': { number: plan.aEcrire.length }, 'À la main': { number: plan.aLaMain.length }, 'Déjà à jour': { number: plan.dejaAJour.length }
          } }) });
      } catch (e) { console.warn('Calages log (rapport) :', e.message); }
    }

    return { statusCode: 200, headers: NOSTORE, body: JSON.stringify({ ok: true, mode: 'rapport', plan }) };
  } catch (e) {
    return { statusCode: 500, headers: NOSTORE, body: JSON.stringify({ ok: false, error: e.message }) };
  }
};

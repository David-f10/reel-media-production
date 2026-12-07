'use strict';
// calage-sujets.js — PONT HAVANA → feuille « Sujets lancés ». Deux modes : 'rapport' (défaut, zéro écriture) et
// 'ecriture' (remplit les onglets PRÉ-REMPLIS + INSÈRE les missions Brand en fin de bloc). Réservé aux Chefs / Tous les droits.
// ⛔ N'écrit JAMAIS dans les onglets masqués reconstruits « Data Content / Data Brand / Data Mapping ».
//
// ⛔ PRÉ-REQUIS (cf. rapport de PR) :
//   1. ACTIVER l'API Google Sheets sur le projet GCP (distincte de l'API Drive). Sinon 403.
//   2. Config NON SENSIBLE (onglets, statuts, en-têtes, champs Notion) : dans _calage-config.js (option b — le total
//      des variables Netlify dépassait le plafond 4 Ko d'AWS Lambda). Une variable d'env de même nom la SURCHARGE.
//   3. Variables Netlify restantes (aucune valeur réelle dans le dépôt) :
//      CALAGE_SHEET_ID (identifiant de la feuille) · CALAGE_ALIAS {codeHAVANA:codeFeuille} (nomenclature gelée — jamais
//      réécrite) · CALAGE_DB (option : base « Calages »).
//
// Anti-TOCTOU : au 2e clic on NE fait confiance à aucun instantané. On RELIT la feuille, on RECALCULE le plan, et
// on n'écrit que l'intersection « codes montrés au 1er clic (codesPrevus) ∩ encore sûrs maintenant ». Ce qui est
// apparu depuis (non montré) ou n'est plus sûr est renvoyé pour relance, jamais écrit en aveugle.

const { verifyUser } = require('./_auth');
const { getSA } = require('./_drive');
const { planifier } = require('./_calage');
const CFG = require('./_calage-config');   // config non sensible par défaut (option b) ; une variable d'env la surcharge

const DB_PROD = '01a8dc7d-1cc2-4209-9afe-a3bd90a87e20';
const DB_EQUIPE = 'df0e44e1-7c9c-4427-a9c2-af7b6da78fcb';
const DB_CLIENTS_BRAND = '67abbb5f-f6a6-4937-89e3-6c852c515a8e';
const NOSTORE = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

function envJSON(nom, def) { const v = process.env[nom]; if (!v) { if (def !== undefined) return def; throw new Error('config manquante : ' + nom); } try { return JSON.parse(v); } catch (e) { throw new Error('config illisible (JSON) : ' + nom); } }
const colIndex = (entete, libelle) => entete.findIndex(c => (c || '').trim() === libelle);
function colA1(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
const prefixeDe = (code) => { const m = /^([A-Za-z]*\d+)([A-Za-z]*)$/.exec(String(code || '')); return m ? { prefixe: m[1], lettre: (m[2] || '').toUpperCase() } : { prefixe: '', lettre: '' }; };
// Normalisation des codes des DEUX côtés (HAVANA et feuille) : espaces parasites + casse. « f201 » == « F201 », «  F202 » == « F202 ».
const norm = (c) => String(c == null ? '' : c).trim().toUpperCase();
// ⛔ Onglets masqués reconstruits (« 🔒 Data Content/Brand/Mapping ») : JAMAIS écrits. Ils ne sont pas dans CALAGE_ONGLETS,
// mais garde défensive. Détection par le MOT « Data », QUEL QUE SOIT ce qui précède (emoji « 🔒 », espace) : \b marque la
// frontière entre le préfixe et le « D ». Ancrer au début (/^\s*data/) ratait les vrais noms (ils commencent par 🔒, pas \s).
const estOngletMasque = (o) => /\bdata\b/i.test(String(o || ''));

// ─── Notion (lecture, patron fetch direct) ───
async function notionQuery(dbId, token) {
  const out = []; let cursor;
  do {
    const r = await fetch('https://api.notion.com/v1/databases/' + dbId + '/query', {
      method: 'POST', headers: { 'Authorization': 'Bearer ' + token, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
      body: JSON.stringify({ page_size: 100, start_cursor: cursor })
    });
    if (!r.ok) throw new Error('Notion query ' + dbId + ' : ' + r.status);
    const d = await r.json(); out.push(...(d.results || [])); cursor = d.has_more ? d.next_cursor : null;
  } while (cursor);
  return out;
}
const txt = (p) => (p && (p.title || p.rich_text) && (p.title || p.rich_text)[0] && (p.title || p.rich_text)[0].plain_text) || '';
const champ = (pr, p) => { const v = pr[p]; if (!v) return ''; return (v.title || v.rich_text) ? txt(v) : ((v.select && v.select.name) || ''); };

// ─── Sheets ───
async function sheetsBatchGet(sheetId, ranges, token) {
  const qs = ranges.map(r => 'ranges=' + encodeURIComponent(r)).join('&');
  const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId) + '/values:batchGet?majorDimension=ROWS&' + qs, { headers: { 'Authorization': 'Bearer ' + token } });
  if (!r.ok) { const b = await r.text().catch(() => ''); throw new Error('Sheets read ' + r.status + (r.status === 403 ? ' (API Sheets activée sur le projet GCP ?)' : '') + ' ' + b.slice(0, 160)); }
  return (await r.json()).valueRanges || [];
}
async function sheetsBatchUpdate(sheetId, data, token) {
  if (!data.length) return 0;
  const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId) + '/values:batchUpdate', {
    method: 'POST', headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ valueInputOption: 'RAW', data }) // ⛔ RAW : un titre « =… » ne doit pas devenir une formule.
  });
  if (!r.ok) { const b = await r.text().catch(() => ''); throw new Error('Sheets write ' + r.status + ' ' + b.slice(0, 160)); }
  return data.length;
}
// gid (sheetId numérique) de chaque onglet — requis par l'insertion de lignes (API « structurelle »).
async function sheetsGids(sheetId, token) {
  const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId) + '?fields=sheets.properties(title,sheetId)', { headers: { 'Authorization': 'Bearer ' + token } });
  if (!r.ok) { const b = await r.text().catch(() => ''); throw new Error('Sheets meta ' + r.status + ' ' + b.slice(0, 160)); }
  const d = await r.json(); const gid = {}; for (const s of (d.sheets || [])) { const p = s.properties || {}; gid[p.title] = p.sheetId; } return gid;
}
// Insertion « structurelle » (InsertDimension + UpdateCells). RAW de fait : stringValue n'interprète jamais « =… ».
async function sheetsStructUpdate(sheetId, requests, token) {
  if (!requests.length) return 0;
  const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(sheetId) + ':batchUpdate', {
    method: 'POST', headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests })
  });
  if (!r.ok) { const b = await r.text().catch(() => ''); throw new Error('Sheets insert ' + r.status + ' ' + b.slice(0, 160)); }
  return requests.length;
}

// Lit feuille + HAVANA et renvoie { plan, grilleDe, ENTETES }. Pur vis-à-vis de l'écriture (ne touche à rien).
async function construirePlan(token) {
  const SHEET_ID = process.env.CALAGE_SHEET_ID; if (!SHEET_ID) throw new Error('config manquante : CALAGE_SHEET_ID');
  // Défaut = _calage-config.js (sorti des variables d'env, option b) ; la variable d'env de même nom, si présente, surcharge.
  const ONGLETS = envJSON('CALAGE_ONGLETS', CFG.ONGLETS), statutMap = envJSON('CALAGE_STATUT_MAP', CFG.STATUT_MAP), ENTETES = envJSON('CALAGE_ENTETES', CFG.ENTETES), CHAMPS = envJSON('CALAGE_CHAMPS', CFG.CHAMPS);
  const aliasMapRaw = envJSON('CALAGE_ALIAS', {}); const aliasMap = {}; for (const k of Object.keys(aliasMapRaw)) aliasMap[norm(k)] = norm(aliasMapRaw[k]); // alias normalisés des deux côtés
  const NOTION_TOKEN = process.env.NOTION_TOKEN;

  const [pagesSujets, pagesEquipe, pagesClients] = await Promise.all([notionQuery(DB_PROD, NOTION_TOKEN), notionQuery(DB_EQUIPE, NOTION_TOKEN), notionQuery(DB_CLIENTS_BRAND, NOTION_TOKEN)]);
  const sujets = pagesSujets.map(p => { const pr = p.properties || {}; return { code: norm(champ(pr, CHAMPS.code)), titre: champ(pr, CHAMPS.titre), statut: champ(pr, CHAMPS.statut), journaliste: champ(pr, CHAMPS.journaliste), format: champ(pr, CHAMPS.format) }; }).filter(s => s.code);
  const equipe = pagesEquipe.map(p => { const pr = p.properties || {}; return { nom: txt(pr['Nom']), nomComplet: txt(pr['Nom complet']) }; });
  const registre = {}; for (const p of pagesClients) { const pr = p.properties || {}; const cc = norm(champ(pr, 'Code')); if (cc) registre[cc] = { derniereLettre: norm(champ(pr, 'Dernière lettre')) }; }

  const onglets = [...new Set(Object.values(ONGLETS).map(o => o.onglet))];
  const typeDe = {}; for (const o of Object.values(ONGLETS)) typeDe[o.onglet] = o.type;
  const vr = await sheetsBatchGet(SHEET_ID, onglets.map(o => "'" + o + "'!A1:Z2000"), token);
  const grilleDe = {}; vr.forEach((v, i) => { grilleDe[onglets[i]] = v.values || []; });

  const prerempli = {}, codesTousOnglets = {}, brandFeuille = {};
  for (const onglet of onglets) {
    const g = grilleDe[onglet] || [], entete = g[0] || [];
    if (typeDe[onglet] === 'brand') {
      const cCode = colIndex(entete, ENTETES.code);
      const estVide = (row) => !norm((row || [])[cCode]);                          // ligne séparatrice = cellule code vide
      for (let i = 1; i < g.length; i++) {
        const cc = norm((g[i] || [])[cCode]); if (!cc) continue;
        const { prefixe, lettre } = prefixeDe(cc); if (!prefixe) continue;
        codesTousOnglets[cc] = onglet;
        let b = brandFeuille[prefixe];
        if (!b) { b = brandFeuille[prefixe] = { present: true, lettres: [], derniereLigne: i + 1, contigu: true, separateurOk: true, _vue: i }; }
        else { if (b._vue !== i - 1) b.contigu = false; b._vue = i; }               // #9 : réapparition non consécutive → bloc coupé
        if (lettre) { b.lettres.push(lettre); b.derniereLigne = i + 1; }
      }
      // #10 : après la dernière ligne de chaque bloc, EXACTEMENT une ligne vide (ou la fin de la grille).
      for (const p of Object.keys(brandFeuille)) {
        const b = brandFeuille[p], last = b.derniereLigne - 1;                      // index 0-based de la dernière ligne du bloc
        const apres1 = g[last + 1], apres2 = g[last + 2];
        const vide1 = apres1 !== undefined && estVide(apres1);
        b.separateurOk = (apres1 === undefined) || (vide1 && (apres2 === undefined || !estVide(apres2)));
        delete b._vue;
      }
    } else {
      const cCode = colIndex(entete, ENTETES.code), cTit = colIndex(entete, ENTETES.titre), cSta = colIndex(entete, ENTETES.statut), cJou = colIndex(entete, ENTETES.journaliste);
      prerempli[onglet] = {};
      for (let i = 1; i < g.length; i++) {
        const row = g[i] || [], cc = norm(row[cCode]); if (!cc) continue;
        codesTousOnglets[cc] = onglet;
        const titre = (row[cTit] || '').trim(), statut = (row[cSta] || '').trim(), journ = (row[cJou] || '').trim();
        prerempli[onglet][cc] = { vide: !titre && !statut && !journ, contenu: { titre, statut, journ }, ligne: i + 1 };
      }
    }
  }
  // ongletDe renvoie { onglet, type } : planifier détecte Brand par le TYPE, jamais par le nom (emoji « ✏️ Brand »).
  const ongletDe = (format) => ONGLETS[format] ? { onglet: ONGLETS[format].onglet, type: ONGLETS[format].type } : { onglet: '', type: '' };
  const plan = planifier({ sujets, statutMap, equipe, prerempli, codesTousOnglets, brandFeuille, registre, aliasMap, ongletDe });
  return { plan, grilleDe, ENTETES, SHEET_ID };
}

async function tracerCalage(mode, user, extra) {
  if (!process.env.CALAGE_DB) return;
  try {
    await fetch('https://api.notion.com/v1/pages', { method: 'POST',
      headers: { 'Authorization': 'Bearer ' + process.env.NOTION_TOKEN, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent: { database_id: process.env.CALAGE_DB }, properties: Object.assign({
        'Nom': { title: [{ text: { content: mode[0].toUpperCase() + mode.slice(1) + ' ' + new Date().toISOString().slice(0, 16).replace('T', ' ') } }] },
        'Mode': { select: { name: mode } }, 'Par': { rich_text: [{ text: { content: (user && user.nom) || '' } }] }
      }, extra || {}) }) });
  } catch (e) { console.warn('Calages log (' + mode + ') :', e.message); }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: NOSTORE, body: JSON.stringify({ ok: false, error: 'Method not allowed' }) };
  const id = (event.headers && (event.headers['x-rm-id'] || event.headers['X-Rm-Id'])) || '';
  const code = (event.headers && (event.headers['x-rm-code'] || event.headers['X-Rm-Code'])) || '';
  const vu = await verifyUser({ id, code });
  if (!vu.ok) return { statusCode: 401, headers: NOSTORE, body: JSON.stringify({ ok: false, error: 'Authentification requise' }) };
  if (!(vu.user.role === 'Chef' || vu.user.tousLesDroits === true)) return { statusCode: 403, headers: NOSTORE, body: JSON.stringify({ ok: false, error: 'Réservé aux chefs' }) };

  let body = {}; try { body = JSON.parse(event.body || '{}'); } catch (e) {}
  try {
    const { token } = await getSA();
    const { plan, grilleDe, ENTETES, SHEET_ID } = await construirePlan(token);

    if (body.mode === 'ecriture') {
      // Intersection « montré au 1er clic (codesPrevus) ∩ encore sûr maintenant » — pour REMPLIR comme INSÉRER.
      const prevus = new Set((body.codesPrevus || []).map(norm));
      const surs = plan.aEcrire.filter(w => prevus.has(w.code) && !estOngletMasque(w.onglet));                    // ⛔ jamais une feuille « Data … »
      const remplir = surs.filter(w => w.mode === 'remplir');
      const inserer = surs.filter(w => w.mode === 'inserer');
      const apparus = plan.aEcrire.filter(w => !prevus.has(w.code)).map(w => w.code);                             // nouveaux depuis le rapport → relancer
      const disparus = [...prevus].filter(c => !plan.aEcrire.some(w => w.code === c));                            // montrés mais plus sûrs → relancer

      // 1) Onglets PRÉ-REMPLIS : remplir les cellules vides (jamais écraser).
      const data = [];
      for (const w of remplir) {
        const entete = (grilleDe[w.onglet] || [])[0] || [];
        const cTit = colIndex(entete, ENTETES.titre), cSta = colIndex(entete, ENTETES.statut), cJou = colIndex(entete, ENTETES.journaliste);
        const push = (ci, val) => { if (ci >= 0) data.push({ range: "'" + w.onglet + "'!" + colA1(ci) + w.ligneFeuille, values: [[val]] }); };
        push(cTit, w.titre); push(cSta, w.statutFeuille); if (w.journaliste) push(cJou, w.journaliste);
      }
      await sheetsBatchUpdate(SHEET_ID, data, token);

      // 2) BRAND : insertion de lignes en fin de bloc. Regroupées par client (ordre des lettres déjà posé par planifier),
      //    posées du BAS vers le HAUT : une insertion plus haute décale les lignes déjà écrites plus bas AVEC leur contenu.
      let inserees = [];
      if (inserer.length) {
        const gidDe = await sheetsGids(SHEET_ID, token);
        const groupes = {};
        for (const w of inserer) { const k = w.onglet + '\u0000' + w.prefixe; (groupes[k] = groupes[k] || { onglet: w.onglet, prefixe: w.prefixe, apresLigne: w.apresLigne, lignes: [] }).lignes.push(w); }
        const requests = [];
        for (const grp of Object.values(groupes).sort((a, b) => b.apresLigne - a.apresLigne)) {
          const gid = gidDe[grp.onglet]; if (gid === undefined) throw new Error('onglet « ' + grp.onglet + ' » introuvable dans le classeur');
          const entete = (grilleDe[grp.onglet] || [])[0] || [];
          const cCode = colIndex(entete, ENTETES.code), cTit = colIndex(entete, ENTETES.titre), cSta = colIndex(entete, ENTETES.statut), cJou = colIndex(entete, ENTETES.journaliste);
          const maxc = Math.max(cCode, cTit, cSta, cJou);
          const rows = grp.lignes.map(w => {
            const cells = []; for (let c = 0; c <= maxc; c++) cells[c] = {};
            const set = (ci, val) => { if (ci >= 0) cells[ci] = { userEnteredValue: { stringValue: String(val == null ? '' : val) } }; };
            set(cCode, w.code); set(cTit, w.titre); set(cSta, w.statutFeuille); set(cJou, w.journaliste);
            return { values: cells };
          });
          requests.push({ insertDimension: { range: { sheetId: gid, dimension: 'ROWS', startIndex: grp.apresLigne, endIndex: grp.apresLigne + grp.lignes.length }, inheritFromBefore: true } });
          requests.push({ updateCells: { start: { sheetId: gid, rowIndex: grp.apresLigne, columnIndex: 0 }, rows, fields: 'userEnteredValue' } });
        }
        await sheetsStructUpdate(SHEET_ID, requests, token);
        inserees = inserer.map(w => w.code);
      }

      await tracerCalage('ecriture', vu.user, { 'Écrites': { number: remplir.length }, 'Insérées': { number: inserees.length } });
      const resp = { ok: true, mode: 'ecriture', ecrites: remplir.map(w => w.code), inserees, apparus, disparus, divergences: plan.divergences, formatsSansOnglet: plan.formatsSansOnglet };
      if (inserees.length) resp.message = 'Ces lignes apparaîtront dans le reporting au prochain rafraîchissement de la feuille consolidée.';
      return { statusCode: 200, headers: NOSTORE, body: JSON.stringify(resp) };
    }

    await tracerCalage('rapport', vu.user, { 'À écrire': { number: plan.aEcrire.length }, 'À la main': { number: plan.aLaMain.length } });
    return { statusCode: 200, headers: NOSTORE, body: JSON.stringify({ ok: true, mode: 'rapport', plan }) };
  } catch (e) {
    return { statusCode: 500, headers: NOSTORE, body: JSON.stringify({ ok: false, error: e.message }) };
  }
};

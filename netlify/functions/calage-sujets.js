'use strict';
// calage-sujets.js — PONT HAVANA → feuille « Sujets lancés ». Deux modes : 'rapport' (défaut, zéro écriture) et
// 'ecriture' (remplit les onglets PRÉ-REMPLIS ; Brand = INSERTION, différée en PR 3). Réservé aux Chefs / Tous les droits.
//
// ⛔ PRÉ-REQUIS (cf. rapport de PR) :
//   1. ACTIVER l'API Google Sheets sur le projet GCP (distincte de l'API Drive). Sinon 403.
//   2. Variables Netlify (aucune valeur réelle dans le dépôt) :
//      CALAGE_SHEET_ID · CALAGE_ONGLETS {format:{onglet,type:'prerempli'|'brand'}} · CALAGE_STATUT_MAP {havana:feuille}
//      CALAGE_ENTETES {code,titre,statut,journaliste} (libellés d'en-tête) · CALAGE_CHAMPS {code,titre,statut,journaliste,format} (props Notion DB_PROD)
//      CALAGE_ALIAS {codeHAVANA:codeFeuille} (nomenclature gelée — jamais réécrite) · CALAGE_DB (option : base « Calages »).
//
// Anti-TOCTOU : au 2e clic on NE fait confiance à aucun instantané. On RELIT la feuille, on RECALCULE le plan, et
// on n'écrit que l'intersection « codes montrés au 1er clic (codesPrevus) ∩ encore sûrs maintenant ». Ce qui est
// apparu depuis (non montré) ou n'est plus sûr est renvoyé pour relance, jamais écrit en aveugle.

const { verifyUser } = require('./_auth');
const { getSA } = require('./_drive');
const { planifier } = require('./_calage');

const DB_PROD = '01a8dc7d-1cc2-4209-9afe-a3bd90a87e20';
const DB_EQUIPE = 'df0e44e1-7c9c-4427-a9c2-af7b6da78fcb';
const DB_CLIENTS_BRAND = '67abbb5f-f6a6-4937-89e3-6c852c515a8e';
const NOSTORE = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

function envJSON(nom, def) { const v = process.env[nom]; if (!v) { if (def !== undefined) return def; throw new Error('config manquante : ' + nom); } try { return JSON.parse(v); } catch (e) { throw new Error('config illisible (JSON) : ' + nom); } }
const colIndex = (entete, libelle) => entete.findIndex(c => (c || '').trim() === libelle);
function colA1(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
const prefixeDe = (code) => { const m = /^([A-Za-z]*\d+)([A-Za-z]*)$/.exec(String(code || '')); return m ? { prefixe: m[1], lettre: (m[2] || '').toUpperCase() } : { prefixe: '', lettre: '' }; };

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

// Lit feuille + HAVANA et renvoie { plan, grilleDe, ENTETES }. Pur vis-à-vis de l'écriture (ne touche à rien).
async function construirePlan(token) {
  const SHEET_ID = process.env.CALAGE_SHEET_ID; if (!SHEET_ID) throw new Error('config manquante : CALAGE_SHEET_ID');
  const ONGLETS = envJSON('CALAGE_ONGLETS'), statutMap = envJSON('CALAGE_STATUT_MAP'), ENTETES = envJSON('CALAGE_ENTETES'), CHAMPS = envJSON('CALAGE_CHAMPS'), aliasMap = envJSON('CALAGE_ALIAS', {});
  const NOTION_TOKEN = process.env.NOTION_TOKEN;

  const [pagesSujets, pagesEquipe, pagesClients] = await Promise.all([notionQuery(DB_PROD, NOTION_TOKEN), notionQuery(DB_EQUIPE, NOTION_TOKEN), notionQuery(DB_CLIENTS_BRAND, NOTION_TOKEN)]);
  const sujets = pagesSujets.map(p => { const pr = p.properties || {}; return { code: champ(pr, CHAMPS.code), titre: champ(pr, CHAMPS.titre), statut: champ(pr, CHAMPS.statut), journaliste: champ(pr, CHAMPS.journaliste), format: champ(pr, CHAMPS.format) }; }).filter(s => s.code);
  const equipe = pagesEquipe.map(p => { const pr = p.properties || {}; return { nom: txt(pr['Nom']), nomComplet: txt(pr['Nom complet']) }; });
  const registre = {}; for (const p of pagesClients) { const pr = p.properties || {}; const cc = champ(pr, 'Code'); if (cc) registre[cc] = { derniereLettre: (champ(pr, 'Dernière lettre') || '').toUpperCase() }; }

  const onglets = [...new Set(Object.values(ONGLETS).map(o => o.onglet))];
  const typeDe = {}; for (const o of Object.values(ONGLETS)) typeDe[o.onglet] = o.type;
  const vr = await sheetsBatchGet(SHEET_ID, onglets.map(o => "'" + o + "'!A1:Z2000"), token);
  const grilleDe = {}; vr.forEach((v, i) => { grilleDe[onglets[i]] = v.values || []; });

  const prerempli = {}, codesTousOnglets = {}, brandFeuille = {};
  for (const onglet of onglets) {
    const g = grilleDe[onglet] || [], entete = g[0] || [];
    if (typeDe[onglet] === 'brand') {
      const cCode = colIndex(entete, ENTETES.code);
      for (let i = 1; i < g.length; i++) {
        const cc = ((g[i] || [])[cCode] || '').trim(); if (!cc) continue;
        const { prefixe, lettre } = prefixeDe(cc); if (!prefixe) continue;
        codesTousOnglets[cc] = onglet;
        if (!brandFeuille[prefixe]) brandFeuille[prefixe] = { present: true, lettres: [], derniereLigne: i + 1 };
        if (lettre) { brandFeuille[prefixe].lettres.push(lettre); brandFeuille[prefixe].derniereLigne = i + 1; }
      }
    } else {
      const cCode = colIndex(entete, ENTETES.code), cTit = colIndex(entete, ENTETES.titre), cSta = colIndex(entete, ENTETES.statut), cJou = colIndex(entete, ENTETES.journaliste);
      prerempli[onglet] = {};
      for (let i = 1; i < g.length; i++) {
        const row = g[i] || [], cc = (row[cCode] || '').trim(); if (!cc) continue;
        codesTousOnglets[cc] = onglet;
        const titre = (row[cTit] || '').trim(), statut = (row[cSta] || '').trim(), journ = (row[cJou] || '').trim();
        prerempli[onglet][cc] = { vide: !titre && !statut && !journ, contenu: { titre, statut, journ }, ligne: i + 1 };
      }
    }
  }
  const ongletDe = (format) => (ONGLETS[format] && ONGLETS[format].onglet) || '';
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
      // Intersection « montré ∩ sûr ». Pré-remplis seulement ; Brand (insertion) différé en PR 3.
      const prevus = new Set(body.codesPrevus || []);
      const remplir = plan.aEcrire.filter(w => w.mode === 'remplir' && prevus.has(w.code));
      const apparus = plan.aEcrire.filter(w => w.mode === 'remplir' && !prevus.has(w.code)).map(w => w.code);     // nouveaux depuis le rapport → relancer
      const disparus = [...prevus].filter(c => !plan.aEcrire.some(w => w.code === c && w.mode === 'remplir'));     // montrés mais plus sûrs → relancer
      const brandDiffere = plan.aEcrire.filter(w => w.mode === 'inserer').map(w => w.code);                        // PR 3

      const data = [];
      for (const w of remplir) {
        const entete = (grilleDe[w.onglet] || [])[0] || [];
        const cTit = colIndex(entete, ENTETES.titre), cSta = colIndex(entete, ENTETES.statut), cJou = colIndex(entete, ENTETES.journaliste);
        const push = (ci, val) => { if (ci >= 0) data.push({ range: "'" + w.onglet + "'!" + colA1(ci) + w.ligneFeuille, values: [[val]] }); };
        push(cTit, w.titre); push(cSta, w.statutFeuille); if (w.journaliste) push(cJou, w.journaliste);
      }
      await sheetsBatchUpdate(SHEET_ID, data, token);
      await tracerCalage('ecriture', vu.user, { 'Écrites': { number: remplir.length }, 'Brand différé': { number: brandDiffere.length } });
      return { statusCode: 200, headers: NOSTORE, body: JSON.stringify({ ok: true, mode: 'ecriture', ecrites: remplir.map(w => w.code), apparus, disparus, brandDiffere, divergences: plan.divergences }) };
    }

    await tracerCalage('rapport', vu.user, { 'À écrire': { number: plan.aEcrire.length }, 'À la main': { number: plan.aLaMain.length } });
    return { statusCode: 200, headers: NOSTORE, body: JSON.stringify({ ok: true, mode: 'rapport', plan }) };
  } catch (e) {
    return { statusCode: 500, headers: NOSTORE, body: JSON.stringify({ ok: false, error: e.message }) };
  }
};

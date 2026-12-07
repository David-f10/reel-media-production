'use strict';
// Banc NAVIGATEUR — cœur IRRÉVERSIBLE de PR 1 : l'attribution de code est keyée par le COUPLE (format, média),
// jamais par un titre reconstruit. Sert le vrai index.html et pilote ses fonctions réelles (cleCompteur,
// ingestCompteurs, prochainNumero, maxCodeReel, parsePage). Noms réels des formats/médias = on EXERCE la vraie
// logique (pas de nom fabriqué qui pourrait coïncider et mentir).
//
// Deux mordants (ce que David revérifiera) :
//   A. CLOISONNEMENT — un code MV ne fait JAMAIS avancer un compteur Réel Média. Si un lookup redevenait
//      média-aveugle, le prochain code MV sauterait au-dessus du max Réel → l'assertion A casse.
//   B. FAIL-LOUD — un couple (format, média) sans ligne → ingestCompteurs LÈVE une erreur nommée AU CHARGEMENT,
//      jamais un comptage muet. Si on retire la garde, l'assertion B casse.
//   C. TYPE structuré — le format vient de la colonne Type, PAS du titre. Une ligne MV au titre non conventionnel
//      (« MAG – Maman Vogue », tiret cadratin) résout quand même vers (MAG, Maman Vogue). Si on revient au découpage
//      du titre, l'assertion C casse. Le banc ne partage plus la convention de titre avec le code (sinon : aveugle).
// + parsePage : Média absent → 'Réel Média' (les 668 existants, vides, restent Réel).

const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');

const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const f = p === '/' ? 'index.html' : p.replace(/^\//, '');
  const abs = path.join(ROOT, f);
  if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : (f.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8') });
  res.end(fs.readFileSync(abs));
});

let fails = 0;
const ok = (n, c) => { console.log((c ? '  \x1b[32m✓\x1b[0m ' : '  \x1b[31m✗ ') + n + (c ? '' : '\x1b[0m')); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const page = await (await browser.newContext()).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof cleCompteur === 'function' && typeof ingestCompteurs === 'function' && typeof prochainNumero === 'function' && typeof maxCodeReel === 'function' && typeof parsePage === 'function', { timeout: 8000 });

    console.log('\n\x1b[1mparsePage — Média absent = Réel Média\x1b[0m');
    const pp = await page.evaluate(() => ({
      vide: parsePage({ id: '1', properties: { Titre: { title: [{ plain_text: 'T' }] }, Format: { select: { name: 'MAG' } } } }).média,
      mv: parsePage({ id: '2', properties: { Titre: { title: [{ plain_text: 'T' }] }, Format: { select: { name: 'MAG' } }, 'Média': { select: { name: 'Maman Vogue' } } } }).média
    }));
    ok('Média absent → « Réel Média » (défaut) [' + pp.vide + ']', pp.vide === 'Réel Média');
    ok('Média = « Maman Vogue » → lu tel quel [' + pp.mv + ']', pp.mv === 'Maman Vogue');

    console.log('\n\x1b[1mA. CLOISONNEMENT — un code MV ne bouge pas le compteur Réel\x1b[0m');
    const a = await page.evaluate(() => {
      compteurs = {};
      compteurs[cleCompteur('MAG', 'Réel Média')] = { prefixe: 'M', dernierNumero: 770 };
      compteurs[cleCompteur('MAG', 'Maman Vogue')] = { prefixe: 'MMV', dernierNumero: 0 };
      // un MAG Réel à M770 ET un MAG MV à MMV5 EN MÉMOIRE, même format 'MAG' :
      sujets = [{ format: 'MAG', média: 'Réel Média', code: 'M770' }, { format: 'MAG', média: 'Maman Vogue', code: 'MMV5' }];
      return { reel: prochainNumero('MAG', 'Réel Média'), mv: prochainNumero('MAG', 'Maman Vogue'),
               maxReel: maxCodeReel('MAG', 'Réel Média'), maxMv: maxCodeReel('MAG', 'Maman Vogue') };
    });
    ok('maxCodeReel cloisonne : Réel=770, MV=5 (jamais mélangés) [' + a.maxReel + '/' + a.maxMv + ']', a.maxReel === 770 && a.maxMv === 5);
    ok('prochainNumero Réel = 771 (le MMV5 ne l\'a PAS fait sauter)', a.reel === 771);
    ok('⛔ MORDANT A : prochainNumero MV = 6 (compteur/ max MV), JAMAIS 771 (le Réel)', a.mv === 6 && a.mv !== 771);

    console.log('\n\x1b[1mBrand — plancher adapté à la clé-couple (Réel inchangé)\x1b[0m');
    const b0 = await page.evaluate(() => {
      compteurs = {}; compteurs[cleCompteur('Brand', 'Réel Média')] = { prefixe: 'B', dernierNumero: 66 };
      clients = [];
      return prochainNumero('Brand', 'Réel Média');
    });
    ok('prochainNumero(Brand, Réel) = 67 (plancher via la clé-couple)', b0 === 67);

    console.log('\n\x1b[1mB. FAIL-LOUD — couple sans ligne → erreur NOMMÉE au chargement\x1b[0m');
    const b = await page.evaluate(() => {
      const args = FMT_GRID.map(x => x.arg);
      // ⛔ Le banc ne PARTAGE PLUS la convention de titre avec le code : le titre est DÉCORATIF, le format vient de Type.
      const mkRow = (type, m, titre) => ({ properties: { Type: { select: { name: type } }, Format: { title: [{ plain_text: titre || ('décor ' + type + '/' + m) }] }, 'Média': { select: { name: m } }, 'Préfixe': { rich_text: [{ plain_text: 'P' }] }, 'Dernier numéro': { number: 0 } } });
      const complet = []; for (const x of args) { complet.push(mkRow(x, 'Réel Média')); complet.push(mkRow(x, 'Maman Vogue')); }
      let completeOk = false; try { ingestCompteurs(complet); completeOk = true; } catch (e) { completeOk = false; }
      // on retire la ligne MV de TYPE 'Interne' → couple IMV (Interne / Maman Vogue) manquant
      const sansIMV = complet.filter(p => !(p.properties['Média'].select.name === 'Maman Vogue' && p.properties.Type.select.name === 'Interne'));
      let msg = '', aLevé = false; try { ingestCompteurs(sansIMV); } catch (e) { aLevé = true; msg = e.message; }
      // un lot VIDE ne doit PAS lever (chargement initial / stub de test)
      let videLeve = false; try { ingestCompteurs([]); } catch (e) { videLeve = true; }
      // MORDANT TYPE : une ligne MV au TITRE non conventionnel (tiret cadratin) + Type='MAG' + Média='Maman Vogue'
      // doit résoudre vers (MAG, Maman Vogue). Si on revient au découpage du titre, « MAG – Maman Vogue » donne
      // « MAG – » → couple (MAG,MV) absent → soit ça LÈVE (garde), soit mauvaise clé. On exige : aucune levée + résolu.
      const rowsDeco = []; for (const x of args) { rowsDeco.push(mkRow(x, 'Réel Média')); rowsDeco.push(mkRow(x, 'Maman Vogue', x === 'MAG' ? 'MAG – Maman Vogue' : null)); }
      let typeLeve = false, typeResolu = false; try { const c = ingestCompteurs(rowsDeco); typeResolu = !!c[cleCompteur('MAG', 'Maman Vogue')]; } catch (e) { typeLeve = true; }
      // Type VIDE sur une ligne, MAIS titre « MAG » conventionnel présent → DOIT lever. Verrou anti repli-titre :
      // Type-seul → format='' → couple MAG/Réel manquant → lève ; un repli sur le titre → format='MAG' → résout → ne lèverait pas.
      const avecTypeVide = []; for (const x of args) { avecTypeVide.push(mkRow(x, 'Réel Média')); avecTypeVide.push(mkRow(x, 'Maman Vogue')); }
      const cible = avecTypeVide.find(p => p.properties.Type.select.name === 'MAG' && p.properties['Média'].select.name === 'Réel Média');
      cible.properties.Type = { select: null }; cible.properties.Format = { title: [{ plain_text: 'MAG' }] };
      let videTypeLeve = false; try { ingestCompteurs(avecTypeVide); } catch (e) { videTypeLeve = true; }
      return { completeOk, aLevé, msg, videLeve, typeLeve, typeResolu, videTypeLeve };
    });
    ok('jeu complet (FMT_GRID × 2 médias, par Type) → aucune erreur', b.completeOk === true);
    ok('⛔ MORDANT B : couple Interne/Maman Vogue manquant → LÈVE au chargement, message nommé [' + b.msg + ']', b.aLevé === true && /Interne\/Maman Vogue/.test(b.msg));
    ok('lot vide → ne lève PAS (skip : chargement initial / stub)', b.videLeve === false);

    console.log('\n\x1b[1mC. TYPE structuré — le titre est décoratif, jamais découpé\x1b[0m');
    ok('⛔ MORDANT TYPE : titre MV non conventionnel (« MAG – Maman Vogue ») → (MAG,MV) résolu par Type, sans lever', b.typeLeve === false && b.typeResolu === true);
    ok('⛔ Type VIDE sur une ligne (titre « MAG » présent) → LÈVE quand même (verrou anti repli-titre)', b.videTypeLeve === true);

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

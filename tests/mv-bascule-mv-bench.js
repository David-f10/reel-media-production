'use strict';
// Banc NAVIGATEUR — LOT MV-2 PR 2 : bascule Maman Vogue. La MARQUE (--red) devient or DANS les 3 conteneurs ;
// l'ALERTE (--alerte) reste rouge ; rien ne fuit hors des conteneurs.
//   #1 conteneur MV → var(--red) (code/étape) calcule #CEA03C (rgb 206,160,60)
//   #2 conteneur MV → var(--alerte) (N OUVERT/erreurs/suppr.) calcule ENCORE #e63946 (rgb 230,57,70)
//   #3 idem pour lecteur ET fiche archives
//   #4 FONDS : .retour-tc (MARQUE) fond doré rgba(206,160,60,0.14) ; .p-red (ALERTE) fond rouge rgba(230,57,70,…)
//   TOGGLE : openDetail(MV) pose media-mv, openDetail(Réel) la RETIRE (conteneur réutilisé)
//   #5 jeton sans m → review rendu Réel · #6 jeton m=Maman Vogue → logo MV (2 slots) + libellés MV + title MV
//   #7 conteneur Réel inchangé · #8 carte de grille inchangée (pas de fuite) · ids review uniques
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
const OR = 'rgb(206, 160, 60)', ROUGE = 'rgb(230, 57, 70)';
const tok = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url') + '.xsig'; // charge d'affichage (sig factice : le décodage page ne vérifie pas)

(async () => {
  const browser = await chromium.launch();
  const port = await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
  const base = 'http://127.0.0.1:' + port + '/';
  const page = await (await browser.newContext()).newPage();
  try {
    // ── STATIQUE ──
    {
      const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
      const bcss = fs.readFileSync(path.join(ROOT, 'css/base.css'), 'utf8');
      const rev = fs.readFileSync(path.join(ROOT, 'review.html'), 'utf8');
      ok('⛔ TOGGLE : openDetail utilise classList.toggle(\'media-mv\' (pas add → conteneur réutilisé)', /getElementById\('ov-detail'\)\.classList\.toggle\('media-mv'/.test(idx));
      ok('⛔ règle base.css SCOPÉE aux 3 conteneurs (jamais .media-mv nu)', /#ov-detail\.media-mv,#video-player-modal\.media-mv,#fiche-histo-modal\.media-mv\{--red:#CEA03C/.test(bcss) && !/^\.media-mv\{/m.test(bcss));
      const ids = (rev.match(/id="[^"]+"/g) || []); const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
      ok('⛔ review.html : aucun identifiant dupliqué (logos MV uniques mvvh-/mvvi-) [' + (dup.length ? dup.join(',') : 'ok') + ']', dup.length === 0);
      ok('⛔ #6 (statique) : logo MV inséré aux DEUX emplacements (mvvh- en-tête + mvvi- accueil)', /id="mvvh-glyph-0-0"/.test(rev) && /id="mvvi-glyph-0-0"/.test(rev));
    }

    // ── SIGNATURE (fonction pure, hors ligne) : le média voyage DANS la charge signée ──
    // Sans ce mordant, retirer `m` de _review.js passerait inaperçu → tous les liens MV s'afficheraient en Réel.
    {
      process.env.REVIEW_SIGN_SECRET = process.env.REVIEW_SIGN_SECRET || 'x'.repeat(40);
      const { signReview, verifyReview } = require(path.join(ROOT, 'netlify/functions/_review.js'));
      const mOf = (t) => { try { return JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString('utf8')).m; } catch (_) { return undefined; } };
      const tMv = signReview({ code: 'FMV1', sujetId: 's1', média: 'Maman Vogue' });
      const tDefaut = signReview({ code: 'M1', sujetId: 's2' });
      ok('⛔ SIGNATURE : signReview(média=Maman Vogue) → charge signée contient m === « Maman Vogue » [' + mOf(tMv) + ']', mOf(tMv) === 'Maman Vogue');
      ok('⛔ SIGNATURE : signReview sans média → m === « Réel Média » (défaut) [' + mOf(tDefaut) + ']', mOf(tDefaut) === 'Réel Média');
      ok('⛔ SIGNATURE : le jeton reste vérifiable (verifyReview le passe)', verifyReview(tMv).ok === true);
    }

    await page.goto(base);
    await page.waitForFunction(() => typeof cardHTML === 'function', { timeout: 8000 });

    console.log('\n\x1b[1m#1/#2/#3/#4 — bascule DANS les conteneurs, alerte rouge, fonds\x1b[0m');
    const app = await page.evaluate(({ OR, ROUGE }) => {
      const col = (el, p) => getComputedStyle(el)[p];
      const probe = (contId, withMv) => {
        let c = document.getElementById(contId);
        if (!c) { c = document.createElement('div'); c.id = contId; document.body.appendChild(c); }
        c.classList.toggle('media-mv', !!withMv);
        c.innerHTML = '<span class="pr" style="color:var(--red)">x</span><span class="pa" style="color:var(--alerte)">x</span><span class="retour-tc">x</span><span class="p-red">x</span>';
        return { red: col(c.querySelector('.pr'), 'color'), alerte: col(c.querySelector('.pa'), 'color'), tcBg: col(c.querySelector('.retour-tc'), 'backgroundColor'), predBg: col(c.querySelector('.p-red'), 'backgroundColor') };
      };
      return {
        ficheMV: probe('ov-detail', true),
        ficheReel: probe('ov-detail', false),
        playerMV: probe('video-player-modal', true),
        archiveMV: probe('fiche-histo-modal', true),
      };
    }, { OR, ROUGE });
    ok('⛔ #1 fiche MV : var(--red) (code/étape) = ' + OR + ' [' + app.ficheMV.red + ']', app.ficheMV.red === OR);
    ok('⛔ #2 fiche MV : var(--alerte) (N OUVERT/erreurs) = ' + ROUGE + ' [' + app.ficheMV.alerte + ']', app.ficheMV.alerte === ROUGE);
    ok('⛔ #4 fiche MV : fond .retour-tc (MARQUE) doré [' + app.ficheMV.tcBg + ']', /206, 160, 60/.test(app.ficheMV.tcBg));
    ok('⛔ #4 fiche MV : fond .p-red (ALERTE) rouge [' + app.ficheMV.predBg + ']', /230, 57, 70/.test(app.ficheMV.predBg));
    ok('⛔ #3 lecteur MV : var(--red) = ' + OR + ' / var(--alerte) = ' + ROUGE, app.playerMV.red === OR && app.playerMV.alerte === ROUGE);
    ok('⛔ #3 fiche archives MV : var(--red) = ' + OR + ' / var(--alerte) = ' + ROUGE, app.archiveMV.red === OR && app.archiveMV.alerte === ROUGE);
    ok('#7 fiche Réel : var(--red) reste ' + ROUGE + ' (inchangé) [' + app.ficheReel.red + ']', app.ficheReel.red === ROUGE);

    console.log('\n\x1b[1m#8 — pas de fuite hors conteneurs · TOGGLE conteneur réutilisé\x1b[0m');
    const leak = await page.evaluate(({ ROUGE }) => {
      const d = document.createElement('div'); d.innerHTML = '<span style="color:var(--red)">x</span>'; document.body.appendChild(d); // pas dans un conteneur
      return getComputedStyle(d.firstElementChild).color === ROUGE;
    }, { ROUGE });
    ok('#8 : var(--red) hors des 3 conteneurs reste ' + ROUGE + ' (la bascule ne fuit pas)', leak === true);
    const toggle = await page.evaluate(() => {
      const ovBase = { titre: 't', format: 'MAG', statut: 'Montage', priorite: '', journaliste: 'A', sousFormat: '', abandonne: false, retoursOuverts: 0, chef: '', priorité: '' };
      sujets = [Object.assign({ id: 'mv', code: 'MMV1', média: 'Maman Vogue' }, ovBase), Object.assign({ id: 'rl', code: 'M1', média: 'Réel Média' }, ovBase)];
      const res = {};
      try { openDetail('mv'); } catch (_) {} res.apresMV = document.getElementById('ov-detail').classList.contains('media-mv');
      try { openDetail('rl'); } catch (_) {} res.apresReel = document.getElementById('ov-detail').classList.contains('media-mv');
      return res;
    });
    ok('⛔ TOGGLE : openDetail(MV) → #ov-detail a media-mv', toggle.apresMV === true);
    ok('⛔ TOGGLE : puis openDetail(Réel) → media-mv RETIRÉE (sinon le Réel reste doré)', toggle.apresReel === false);

    // ── review.html ──
    console.log('\n\x1b[1m#5/#6 — review.html : média depuis le jeton (affichage)\x1b[0m');
    const exp = Math.floor(Date.now() / 1000) + 99999;
    const rev = await (await browser.newContext()).newPage();
    const lireReview = async (token) => {
      await rev.goto(base + 'review.html?code=FMV1&v=V1&url=&t=' + token);
      await rev.waitForFunction(() => typeof getParams === 'function', { timeout: 8000 });
      return rev.evaluate(() => {
        getParams();
        const vis = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display !== 'none' : null; };
        // L'en-tête n'est JAMAIS réécrit (l'accueil #id-screen l'est quand le serveur rejette le jeton — ici sig factice).
        return {
          bodyMv: document.body.classList.contains('media-mv'),
          mediaNom: [...document.querySelectorAll('.media-nom')].map(e => e.textContent),
          headerReel: vis('.header-logo .logo-reel'), headerMv: vis('.header-logo .logo-mv'),
          title: document.title,
        };
      });
    };
    const r5 = await lireReview(tok({ c: 'FMV1', i: 's1', e: exp })); // sans m
    ok('⛔ #5 : jeton SANS m → body non media-mv (Réel)', r5.bodyMv === false);
    ok('⛔ #5 : en-tête — logo Réel visible, logo MV caché', r5.headerReel === true && r5.headerMv === false);
    ok('⛔ #5 : .media-nom = « Réel Média » [' + r5.mediaNom.join('|') + ']', r5.mediaNom.length > 0 && r5.mediaNom.every(t => t === 'Réel Média'));
    const r6 = await lireReview(tok({ c: 'FMV1', i: 's1', e: exp, m: 'Maman Vogue' }));
    ok('⛔ #6 : jeton m=Maman Vogue → body media-mv', r6.bodyMv === true);
    ok('⛔ #6 : en-tête — logo MV visible, logo Réel caché', r6.headerMv === true && r6.headerReel === false);
    ok('⛔ #6 : .media-nom = « Maman Vogue » [' + r6.mediaNom.join('|') + ']', r6.mediaNom.length > 0 && r6.mediaNom.every(t => t === 'Maman Vogue'));
    ok('⛔ #6 : document.title contient « Maman Vogue » et PAS « Réel Média » [' + r6.title + ']', /Maman Vogue/.test(r6.title) && !/Réel Média/.test(r6.title));
    await rev.context().close();

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) {
    console.error('ERREUR BANC :', e && e.stack || e); fails++;
  } finally {
    await page.context().close(); srv.close(); await browser.close();
  }
  process.exit(fails ? 1 : 0);
})();

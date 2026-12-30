'use strict';
// Banc NAVIGATEUR — COLLAGE dans la surface riche. Reproduit le défaut de production (collage HTML type Google Docs
// → lignes SOUDÉES, gras perdu, éléments déplacés) et prouve le correctif. Mordant : remettre l'ancien comportement
// (_feSegmentsDuDom qui ignore <br>, sans nettoyage) fait rougir.
//   #1 ⛔ collage Docs (4 <p> + gras par style) → 4 blocs · 4 lignes dans la projection · gras CONSERVÉ
//   #2 ⛔ élément posé sur la 3e ligne reste sur SON passage (pas de soudure inter-lignes)
//   #3 ⛔ filet de sérialisation : <br> (Shift+Entrée / glisser) → un bloc par ligne, jamais soudé
//   #4 ⛔ titre / liste / tableau : <h2>→titre · <ul><li>→ul · <table> rangée→paragraphe aplati (rien jeté en silence)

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
  const page = await (await browser.newContext({ viewport: { width: 900, height: 700 } })).newPage();
  try {
    await page.goto('http://127.0.0.1:' + port + '/');
    await page.waitForFunction(() => typeof _feCollerBlocs === 'function' && typeof _feCollerInserer === 'function' && typeof feDomVersV2 === 'function' && typeof feProjection === 'function' && typeof feMots === 'function', { timeout: 8000 });
    const r = await page.evaluate(() => {
      const out = {};
      const id = 'X';
      // éditeur riche minimal, vide
      _feuilleModele[id] = { texte:'', musique:'', decisions:{}, journal:[], enRelecture:false, elements:[] };
      _feuilleBlocs[id] = [{ id:'b0', type:'p', runs:[{t:''}] }];
      const host = document.createElement('div');
      host.innerHTML = `<div class="ff-page" style="position:relative"><div id="feuille-rich-${id}" class="ff-rich" contenteditable="true">${feEditeurHtml({blocks:_feuilleBlocs[id]})}</div><div id="feuille-marks-${id}"></div></div><span id="feuille-infon-${id}"></span><span id="feuille-infor-${id}"></span><div id="feuille-els-${id}"></div>`;
      document.body.appendChild(host);

      // ── #1 + #2 : collage type Google Docs (wrapper <b style=normal>, 4 <p>, gras par <span style=font-weight:700>)
      const gdoc = '<b style="font-weight:normal" id="docs-internal-1">'
        + '<p dir="ltr">Islande terre de glace</p>'
        + '<p dir="ltr">Le tunnel feerique du glacier</p>'
        + '<p dir="ltr"><span style="font-weight:700">Formation naturelle</span> rare</p>'
        + '<p dir="ltr">La lumiere filtre au travers</p></b>';
      const neufs = _feCollerBlocs(gdoc);
      _feCollerInserer(id, neufs);
      const v = feDomVersV2(document.getElementById('feuille-rich-' + id));
      out.nBlocs = v.blocks.length;
      out.proj = feProjection(v);
      out.lignes = out.proj.split('\n');
      out.gras = JSON.stringify(v.blocks).includes('"b":true');
      out.grasTxt = (v.blocks.flatMap(b => b.runs).find(x => x.b) || {}).t || '';

      // #2 : poser un élément sur la 3e ligne (« Formation naturelle rare ») → preview = mots de CETTE ligne
      const M = _feuilleModele[id]; M.texte = out.proj;
      const cible = 'Formation naturelle rare';
      const a = out.proj.indexOf(cible), b = a + cible.length;
      const mots = _feMotsDeChar(out.proj, a, b);
      out.preview = mots ? feMots(out.proj).slice(mots.debut, mots.fin + 1).join(' ') : '(null)';

      // ── #3 : filet de sérialisation — <br> (Shift+Entrée / glisser) sans passer par le nettoyage de collage
      const d = document.createElement('div'); d.contentEditable = 'true';
      d.innerHTML = '<p>alpha<br>bravo<br><span style="font-weight:700">charlie</span></p>';
      document.body.appendChild(d);
      const v3 = feDomVersV2(d);
      out.brBlocs = v3.blocks.length; out.brProj = feProjection(v3); out.brGras = JSON.stringify(v3.blocks).includes('"b":true');

      // ── #4 : titre / liste / tableau
      const struct = _feCollerBlocs('<h2>Mon titre</h2><ul><li>un</li><li>deux</li></ul><table><tr><td>A</td><td>B</td></tr></table>');
      out.types = struct.map(x => x.type);
      out.tableTxt = (struct.find(x => /—/.test((x.runs[0] || {}).t || '')) || {}).runs;
      out.tableJoin = out.tableTxt ? out.tableTxt.map(x => x.t).join('') : '';
      return out;
    });

    ok('⛔ #1 collage Docs → 4 blocs · 4 lignes dans la projection · gras conservé [blocs=' + r.nBlocs + ' lignes=' + r.lignes.length + ' gras=' + r.gras + ' «' + r.grasTxt + '»]',
      r.nBlocs === 4 && r.lignes.length === 4 && r.gras === true && r.grasTxt.indexOf('Formation naturelle') === 0 && r.proj.indexOf('glaceLe') < 0);
    ok('⛔ #2 élément posé sur la 3e ligne reste sur son passage [preview=«' + r.preview + '»]',
      r.preview === 'Formation naturelle rare');
    ok('⛔ #3 filet <br> (Shift+Entrée) → 3 blocs, non soudé, gras conservé [blocs=' + r.brBlocs + ' proj=' + JSON.stringify(r.brProj) + ' gras=' + r.brGras + ']',
      r.brBlocs === 3 && r.brProj === 'alpha\nbravo\ncharlie' && r.brGras === true);
    ok('⛔ #4 titre/liste/tableau → ' + JSON.stringify(r.types) + ' · table aplatie «' + r.tableJoin + '»',
      JSON.stringify(r.types) === JSON.stringify(['titre', 'ul', 'ul', 'p']) && /A\s*—\s*B/.test(r.tableJoin));

    console.log('\n' + (fails ? '\x1b[31m' + fails + ' FAIL' : '\x1b[32mTOUT VERT') + '\x1b[0m');
  } catch (e) { console.error('ERREUR BANC :', e && e.stack || e); fails++; }
  finally { await page.context().close(); srv.close(); await browser.close(); }
  process.exit(fails ? 1 : 0);
})();

/* Test de bout en bout de ProspectMap 01 (Playwright + Chromium).
   Usage : node tests/e2e.mjs [dossier-captures]
   Lance un petit serveur HTTP local sur le dossier de l'application. */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv[2] || null;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.csv': 'text/csv', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (err, data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }).end(data);
  });
});
await new Promise((r) => server.listen(0, r));
const URL_ = 'http://localhost:' + server.address().port + '/';

let passed = 0;
let failed = 0;
const check = (cond, label) => {
  if (cond) {
    passed++;
    console.log('  ✓ ' + label);
  } else {
    failed++;
    console.log('  ✗ ' + label);
  }
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, name + '.png') });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true, geolocation: { latitude: 46.2, longitude: 5.22 }, permissions: ['geolocation'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/tile|cartocdn|favicon|fonts/i.test(m.text()) && errors.push(m.text()));

const count = () => page.$$eval('.company-item', (els) => els.length);
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('prospectmap01:data:v1')).companies.length);

try {
  console.log('1. Chargement et données de démo');
  await page.goto(URL_);
  await page.waitForSelector('.pm-marker, .pm-cluster', { timeout: 15000 });
  await page.waitForTimeout(3000);
  check((await count()) === 30, '30 entreprises dans la liste');
  check((await stored()) === 30, '30 entreprises sauvegardées dans le localStorage');
  check((await page.textContent('#kpi-total')) === '30', 'compteur « Entreprises suivies » = 30');
  check((await page.$$eval('.pm-marker .ring, .pm-cluster.has-pulse', (e) => e.length)) > 0, 'marqueurs / clusters pulsants présents');
  check((await page.$$eval('.bar-seg', (e) => e.filter((s) => parseFloat(s.style.height) > 0).length)) > 5, 'graphique d’activité mensuelle rempli');
  check(await page.$eval('.ain-outline', (e) => !!e), 'contour de l’Ain affiché');
  await shot(page, '01-accueil');

  console.log('2. Filtres et recherche');
  await page.click('#status-chips [data-st="client"]');
  await page.waitForTimeout(1300);
  check((await count()) === 6, 'filtre statut Client → 6');
  check((await page.textContent('#kpi-total')) !== '30', 'tableau de bord suit les filtres');
  await page.click('#status-chips [data-st="client"]');
  await page.click('#f-toggle');
  await page.selectOption('#f-city', 'Oyonnax');
  check((await count()) === 4, 'filtre ville Oyonnax → 4');
  await page.selectOption('#f-city', '');
  await page.selectOption('#f-sector', 'Plasturgie');
  check((await count()) === 3, 'filtre secteur Plasturgie → 3');
  await page.selectOption('#f-sector', '');
  await page.selectOption('#f-size', '250+');
  check((await count()) === 2, 'filtre effectif 250+ → 2');
  await page.selectOption('#f-size', '');
  await page.selectOption('#f-offer', 'off-cloud');
  const nCloud = await count();
  check(nCloud === 8, 'filtre offre Pack Cloud → 8 (obtenu ' + nCloud + ')');
  await page.click('#f-reset');
  await page.click('#f-week');
  const nWeek = await count();
  check(nWeek > 0 && nWeek < 30, 'filtre « actions de la semaine » → ' + nWeek);
  await page.click('#f-week');
  await page.fill('#search', 'plastalis');
  await page.waitForTimeout(300);
  check((await count()) === 1, 'recherche « plastalis » → 1');
  await page.fill('#search', '');
  await page.waitForTimeout(300);
  check((await count()) === 30, 'réinitialisation → 30');

  console.log('3. Fiche et flyTo');
  const z0 = await page.evaluate(() => PM.map.leaflet.getZoom());
  await page.click('.company-item:has-text("Fromagerie des Monts du Bugey")');
  await page.waitForTimeout(2500);
  check(await page.$eval('#drawer', (e) => e.classList.contains('open')), 'fiche ouverte');
  const z1 = await page.evaluate(() => PM.map.leaflet.getZoom());
  check(z1 >= 15 && z1 > z0, 'la carte a zoomé sur l’entreprise (zoom ' + z0 + ' → ' + z1 + ')');
  check(await page.$('.pm-marker.selected'), 'marqueur mis en évidence');
  await shot(page, '02-fiche');
  const h0 = await page.$$eval('.timeline li', (e) => e.length);
  await page.click('.status-seg [data-status="client"]');
  await page.waitForTimeout(300);
  check((await page.$$eval('.timeline li', (e) => e.length)) === h0 + 1, 'changement de statut ajouté à l’historique');
  await page.fill('.log-form input[name="text"]', 'Appel de suivi test');
  await page.click('.log-form button');
  await page.waitForTimeout(200);
  check((await page.textContent('.timeline')).includes('Appel de suivi test'), 'ajout manuel à l’historique');
  await page.click('.status-seg [data-status="meeting"]');

  console.log('4. Ajout avec géocodage automatique');
  await page.click('#add-btn');
  await page.fill('#i-name', 'Test Géocodage SARL');
  await page.fill('#i-address', '1 rue Bourgmayer');
  await page.fill('#i-city', 'Bourg-en-Bresse');
  await page.waitForSelector('#addr-suggest button', { timeout: 10000 }).catch(() => {});
  const nSug = await page.$$eval('#addr-suggest button', (e) => e.length);
  check(nSug > 0, 'suggestions d’adresses (' + nSug + ')');
  await page.click('#f-size-radios label:has-text("10-49")');
  await page.click('#f-status-radios label:has-text("Contacté")');
  await page.click('#f-offers .offer-chip >> nth=0');
  await page.fill('#i-cname', 'Jean Testeur');
  await page.fill('#i-phone', '04 65 71 99 99');
  await page.fill('#i-nextdate', new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10));
  await page.fill('#i-nextlabel', 'Rappeler');
  await shot(page, '03-formulaire');
  await page.click('#form-submit');
  await page.waitForTimeout(2500);
  const added = await page.evaluate(() => PM.store.companies.find((c) => c.name === 'Test Géocodage SARL'));
  check(added && added.lat > 46.1 && added.lat < 46.3 && added.lng > 5.1 && added.lng < 5.35, 'entreprise géocodée à Bourg-en-Bresse (' + (added && added.lat) + ', ' + (added && added.lng) + ')');
  check(added && added.postcode === '01000', 'code postal complété (01000)');
  check((await count()) === 31, '31 entreprises dans la liste');

  console.log('5. Clic droit sur la carte');
  await page.click('[data-act="close"]');
  await page.evaluate(() => PM.map.leaflet.setView([46.2575, 5.6555], 16, { animate: false }));
  await page.waitForTimeout(500);
  const pt = await page.evaluate(() => {
    const r = document.getElementById('map').getBoundingClientRect();
    const p = PM.map.leaflet.latLngToContainerPoint([46.2575, 5.6555]);
    return { x: r.left + p.x, y: r.top + p.y };
  });
  await page.mouse.click(pt.x, pt.y, { button: 'right' });
  await page.waitForTimeout(2000);
  check(await page.$eval('#form-modal', (e) => e.classList.contains('open')), 'formulaire ouvert au clic droit');
  check(await page.$eval('#geo-status', (e) => e.classList.contains('ok')), 'position pré-remplie');
  const city = await page.inputValue('#i-city');
  check(city.length > 0, 'ville pré-remplie par géocodage inverse : ' + city);
  await page.click('#form-modal [data-act="cancel"] >> nth=0');

  console.log('6. Heatmap');
  await page.click('#heat-btn');
  await page.waitForTimeout(600);
  check(await page.$('canvas.leaflet-heatmap-layer'), 'calque de chaleur affiché');
  await page.evaluate(() => PM.map.fitAin());
  await page.waitForTimeout(1500);
  await shot(page, '04-heatmap');
  await page.click('#heat-btn');
  await page.waitForTimeout(400);
  check(!(await page.$('canvas.leaflet-heatmap-layer')), 'heatmap désactivée');

  console.log('7. Tournée');
  for (const name of ['Oyoplast Technic', 'Logistique Ambarroise', 'Fromagerie des Monts du Bugey', 'Comptoir Bressan Distribution']) {
    await page.hover(`.company-item:has-text("${name}")`);
    await page.click(`.company-item:has-text("${name}") .tour-check`);
  }
  check((await page.textContent('#tour-count')) === '4', 'badge tournée = 4');
  await page.click('#tour-btn');
  await page.click('#tour-compute');
  await page.waitForSelector('.tour-summary.show', { timeout: 15000 });
  await page.waitForTimeout(1500);
  check(await page.$('.route-line'), 'itinéraire tracé sur la carte');
  const summary = await page.textContent('#tour-summary');
  check(/km/.test(summary), 'résumé : ' + summary.replace(/\s+/g, ' ').trim());
  check(!summary.includes('Estimation'), 'itinéraire routier réel (OSRM)');
  const gm = await page.$eval('#tour-gmaps', (a) => a.classList.contains('disabled'));
  check(!gm, 'lien Google Maps disponible');
  await shot(page, '05-tournee');
  await page.click('#tour-panel [data-act="close"]');

  console.log('8. Mode confidentiel');
  await page.click('.company-item:has-text("Plastalis Injection")');
  await page.waitForTimeout(1600);
  await page.click('#confidential-btn');
  await page.waitForTimeout(400);
  const col = await page.$eval('.contact-name .sensitive', (e) => getComputedStyle(e).color);
  check(col === 'rgba(0, 0, 0, 0)', 'nom du contact masqué');
  await page.fill('#search', 'Vuillod');
  await page.waitForTimeout(300);
  check((await count()) === 0, 'recherche par nom de contact désactivée en mode confidentiel');
  await page.fill('#search', '');
  await shot(page, '06-confidentiel');
  await page.click('#confidential-btn');

  console.log('9. Paramètres : offre personnalisée et point de départ');
  await page.click('#settings-btn');
  await page.fill('#offer-add input[name="name"]', 'Offre Test');
  await page.click('#offer-add button');
  check((await page.$$eval('#f-offer option', (o) => o.map((x) => x.textContent))).some((t) => t.startsWith('Offre Test')), 'nouvelle offre dans les filtres');
  await page.click('[data-tab="start"]');
  await page.fill('#start-input', 'Ambérieu-en-Bugey gare');
  await page.waitForSelector('#start-suggest button', { timeout: 10000 });
  await page.click('#start-suggest button >> nth=0');
  check((await page.textContent('#start-current')).includes('Ambérieu'), 'point de départ modifié');
  await shot(page, '07-parametres');

  console.log('10. Export CSV / JSON');
  await page.click('[data-tab="data"]');
  let [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="export-csv"]')]);
  const csvPath = await dl.path();
  const csv = fs.readFileSync(csvPath, 'utf8');
  const lines = csv.trim().split(/\r?\n/);
  check(lines.length === 32, 'CSV : en-tête + 31 lignes');
  check(csv.charCodeAt(0) === 0xfeff && lines[0].includes('Entreprise;Adresse'), 'CSV compatible Excel (BOM + point-virgule)');
  [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="export-json"]')]);
  const json = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  check(json.companies.length === 31 && json.settings.offers.length === 5, 'JSON : 31 fiches + 5 offres');
  if (SHOTS) fs.copyFileSync(csvPath, path.join(SHOTS, 'export.csv'));

  console.log('11. Persistance après rechargement');
  await page.reload();
  await page.waitForSelector('.company-item');
  await page.waitForTimeout(1500);
  check((await count()) === 31, '31 entreprises après rechargement');
  const re = await page.evaluate(() => PM.store.companies.find((c) => c.name === 'Test Géocodage SARL'));
  check(re && re.contact.name === 'Jean Testeur' && re.offers.length === 1, 'fiche ajoutée intacte (contact, offre)');
  check(await page.evaluate(() => PM.store.settings.start.label.includes('Ambérieu')), 'point de départ conservé');
  check(await page.evaluate(() => PM.store.byId('demo-16').history.some((h) => h.text === 'Appel de suivi test')), 'historique conservé');

  console.log('12. Effacer la démo puis import CSV');
  await page.click('#clear-demo-top');
  await page.click('.modal-backdrop.open [data-r="1"]');
  await page.waitForTimeout(600);
  check((await count()) === 1, 'démo effacée : reste 1 fiche personnelle');
  check(await page.$eval('#clear-demo-top', (b) => b.hidden), 'bouton « Effacer la démo » masqué');
  const importCsv = '﻿Raison sociale;Adresse;CP;Commune;Activité;Effectif;Interlocuteur;Tél;Mail;Statut;Date relance;Offres\n' +
    'Import Un;Place Bernard;01000;Bourg-en-Bresse;Commerce;8;Paul A;0465710000;p@a.example;Client;15/01/2027;Audit & diagnostic | Nouvelle Offre\n' +
    '"Import ""Deux""";;;Oyonnax;Plasturgie;120;;;;RDV;;\n' +
    'Import Trois;Rue du Lac;;Nantua;Services;;;;;;;\n';
  const tmp = path.join(ROOT, 'tests', '.tmp-import.csv');
  fs.writeFileSync(tmp, importCsv);
  await page.setInputFiles('#import-file', tmp);
  await page.waitForSelector('#import-modal.open');
  check((await page.textContent('.import-stats')).includes('3'), 'aperçu : 3 entreprises');
  await page.click('[data-import="add"]');
  await page.waitForFunction(() => !document.querySelector('#import-modal.open'), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  fs.unlinkSync(tmp);
  check((await count()) === 4, '4 fiches après import');
  const imp = await page.evaluate(() => PM.store.companies.filter((c) => c.name.startsWith('Import')).map((c) => ({ n: c.name, s: c.status, z: c.size, lat: c.lat, o: c.offers.length, d: c.nextAction.date })));
  check(imp.every((c) => c.lat != null), 'les 3 adresses importées sont géocodées');
  check(imp[0].s === 'client' && imp[0].z === '1-9' && imp[0].o === 2 && imp[0].d === '2027-01-15', 'statut, effectif, offres et date convertis');
  check(imp[1].n === 'Import "Deux"' && imp[1].s === 'meeting' && imp[1].z === '50-249', 'guillemets CSV et statut « RDV » gérés');
  await page.click('#settings-btn');
  await page.click('[data-tab="data"]');
  await page.click('[data-act="reload-demo"]');
  await page.click('#settings-modal [data-act="close"]');
  await page.waitForTimeout(800);
  check((await count()) === 34, 'démo rechargée (34 fiches)');

  console.log('13. Affichage tablette');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(800);
  await shot(page, '08-tablette-paysage');
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.waitForTimeout(800);
  check(await page.$eval('.topbar', (e) => e.scrollWidth <= e.clientWidth + 1), 'barre supérieure sans débordement en portrait');
  await page.click('#sidebar-toggle');
  await page.waitForTimeout(600);
  await shot(page, '09-tablette-portrait');

  check(errors.length === 0, 'aucune erreur JavaScript' + (errors.length ? ' : ' + errors.join(' | ') : ''));
} catch (e) {
  failed++;
  console.error('ERREUR', e);
  await shot(page, 'zz-erreur');
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${passed} réussis, ${failed} échoués`);
process.exit(failed ? 1 : 0);

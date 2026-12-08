// Test de bout en bout de la carte (Playwright + Chromium).
// Usage : node tests/e2e.mjs [dossier_donnees]   (défaut : tests/.tmp/web-data)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ici = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.resolve(ici, "../web");
const DATA = path.resolve(process.argv[2] || path.join(ici, ".tmp/web-data"));
const CAPTURES = process.env.CAPTURES;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json" };

const serveur = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const f = url.startsWith("/data/") ? path.join(DATA, url.slice(6)) : path.join(WEB, url === "/" ? "index.html" : url);
  fs.readFile(f, (err, buf) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
    res.end(buf);
  });
});
await new Promise((ok) => serveur.listen(0, ok));
const BASE = `http://localhost:${serveur.address().port}`;

let ok = 0, ko = 0;
const verifie = (cond, msg) => { cond ? ok++ : ko++; console.log(`${cond ? "  ok " : "  ÉCHEC"} : ${msg}`); };

const nav = await chromium.launch();
const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, deviceScaleFactor: CAPTURES ? 2 : 1 });
const page = await ctx.newPage();
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|tiles\.openfreemap|fonts\.g|ERR_/.test(m.text())) erreurs.push(m.text()); });

const carte = JSON.parse(fs.readFileSync(path.join(DATA, "carte.json"), "utf8"));
const n = carte.et.nic.length;
await page.goto(BASE);
await page.waitForSelector("#chargement.fini", { timeout: 30000 });
verifie(true, `application chargée (${n} établissements dans carte.json)`);
await page.waitForTimeout(1500);

const compte = async () => +(await page.textContent("#compte-filtre")).replace(/\s| /g, "").match(/^(\d+)/)[1];
const c0 = await compte();
const sansSalaries = carte.et.tr.filter((t) => !t || t === "NN" || t === "00").length;
verifie(c0 === n - sansSalaries, `par défaut, établissements sans salarié masqués (${c0} = ${n} - ${sansSalaries})`);
await page.check("#f-sans-salaries");
await page.waitForTimeout(300);
verifie((await compte()) === n, "case « sans salarié » : tous les établissements affichés");

await page.click('#f-ca button[data-v="avec"]');
await page.waitForTimeout(300);
const avecCa = carte.et.u.filter((u) => carte.ul.ca[u] != null).length;
verifie((await compte()) === avecCa, `filtre CA publié (${avecCa})`);
await page.click('#f-ca button[data-v="tous"]');

const kpi = await page.textContent("#vue-tableau");
verifie(/établissements affichés/.test(kpi) && /effectif cumulé/.test(kpi), "tableau de bord affiché");
verifie(/Aucun effectif exact/.test(kpi), "effectif cumulé présenté comme fourchette de tranches");

// recherche + fiche
const iCible = carte.ul.ca.findIndex((v, k) => v != null && carte.ul.nom[k]);
const cible = iCible >= 0 ? carte.ul.nom[iCible] : carte.ul.nom.find(Boolean);
await page.fill("#recherche", cible.slice(0, 12));
await page.waitForSelector("#resultats li[data-k]", { timeout: 5000 });
verifie(true, `recherche « ${cible.slice(0, 12)} » : résultats proposés`);
await page.keyboard.press("Enter");
await page.waitForSelector("#vue-fiche .fiche-corps .section h3", { timeout: 8000 });
const fiche = await page.textContent("#vue-fiche");
verifie(/SIRENE \(INSEE\)/.test(fiche), "fiche : source SIRENE indiquée");
verifie(/Effectif exact\s*Non disponible/.test(fiche), "fiche : effectif exact « Non disponible »");
verifie(/Chiffre d'affaires/.test(fiche) && (/exercice \d{4}/.test(fiche) || /Non publié/.test(fiche)), "fiche : CA avec année et source, ou « Non publié »");
verifie(/Groupe/.test(fiche) && (/Probable, via dirigeant personne morale/.test(fiche) || /Aucun groupe identifié/.test(fiche)), "fiche : groupe probable ou « Aucun groupe identifié »");
verifie(/annuaire-entreprises\.data\.gouv\.fr\/entreprise\/\d{9}/.test(await page.innerHTML("#vue-fiche")), "fiche : lien Annuaire des Entreprises");
if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, "fiche.png") });

// suivi de prospection
await page.click('[data-statut="rdv"]');
await page.fill("#suivi-notes", "Rappeler le responsable achats");
await page.fill("#suivi-relance", "2027-01-15");
await page.dispatchEvent("#suivi-relance", "change");
await page.waitForTimeout(700);
await page.reload();
await page.waitForSelector("#chargement.fini");
await page.selectOption("#f-suivi", "suivies");
await page.waitForTimeout(400);
verifie((await compte()) === 1, "suivi enregistré et retrouvé après rechargement (filtre « Suivies »)");
const suivi = await page.evaluate(() => JSON.parse(localStorage.getItem("prospection-ain:suivi:v1")));
const s = Object.values(suivi)[0];
verifie(s.statut === "rdv" && s.relance === "2027-01-15" && /achats/.test(s.notes), `statut, date de relance et notes conservés (${JSON.stringify(s)})`);

// export CSV
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exporter")]);
const csv = fs.readFileSync(await dl.path(), "utf8");
verifie(csv.startsWith("﻿SIRET;SIREN;Nom") && /RDV pris/.test(csv), "export CSV de la sélection (avec suivi)");
verifie(csv.trim().split("\r\n").length === 2, "export limité à la sélection filtrée");
await page.selectOption("#f-suivi", "");

// heatmap
await page.click('.modes button[data-mode="effectifs"]');
await page.waitForTimeout(500);
verifie(await page.evaluate(() => document.querySelector("#legende").textContent.includes("borne basse")), "carte de chaleur des effectifs (légende explicite)");
await page.click('.modes button[data-mode="points"]');

// à propos
await page.click("#ouvrir-apropos");
await page.waitForTimeout(300);
verifie(/n'invente jamais/.test(await page.textContent("#apropos")), "fenêtre « À propos des données »");
await page.keyboard.press("Escape");

// tablette
await page.setViewportSize({ width: 900, height: 1180 });
await page.waitForTimeout(500);
verifie(await page.isVisible("#ouvrir-filtres"), "tablette : bouton des filtres");
if (CAPTURES) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(BASE);
  await page.waitForSelector("#chargement.fini");
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(CAPTURES, "carte.png") });
}
verifie(erreurs.length === 0, `aucune erreur JavaScript${erreurs.length ? " : " + erreurs.join(" | ") : ""}`);

await nav.close();
serveur.close();
console.log(`\n${ok} vérifications réussies, ${ko} échec(s).`);
process.exit(ko ? 1 : 0);

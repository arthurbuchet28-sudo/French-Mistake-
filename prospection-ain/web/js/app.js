// Démarrage et liaison des modules.
import { carte, cadrer, dansVue, initCarte, majPoints, majSuivis, modeAffichage, selectionner, voler } from "./carte.js";
import { D, charger, rapport } from "./donnees.js";
import { exporterCsv } from "./export.js";
import { fermerFiche, ficheCourante, initFiche, ouvrirFiche } from "./fiche.js";
import { appliquer, choisirCommune, initFiltres, onFiltre } from "./filtres.js";
import { echapper, nombre } from "./format.js";
import { initRecherche } from "./recherche.js";
import { onSuivi } from "./suivi.js";
import { initTableau, majTableau } from "./tableau.js";

let filtres = [];

function majCompteur() {
  const nbUl = new Set(filtres.map((i) => D.u[i])).size;
  document.getElementById("compte-filtre").innerHTML =
    `<b>${nombre(filtres.length)}</b> établissements de <b>${nombre(nbUl)}</b> entreprises, sur ${nombre(D.n)} établissements actifs chargés`;
}

function rafraichirTableau() {
  majTableau(dansVue(filtres), filtres.length);
}

function filtrer() {
  filtres = appliquer();
  majPoints(filtres);
  majSuivis(filtres);
  majCompteur();
  rafraichirTableau();
}

function montrer(i, voleVers = true) {
  selectionner(i);
  if (voleVers) voler(i);
  ouvrirFiche(i);
  document.getElementById("panneau-droit").classList.remove("replie");
}

async function demarrer() {
  const texte = document.getElementById("chargement-texte");
  try {
    await charger();
  } catch {
    texte.innerHTML = `Aucune donnée trouvée dans <code>web/data</code>.<br><br>Lancez d'abord le pipeline :<br><code>python pipeline/lancer.py --commune 01053</code><br>puis ouvrez la carte avec <code>python pipeline/lancer.py --servir</code>.`;
    document.querySelector(".anneau").hidden = true;
    return;
  }
  texte.textContent = `${nombre(D.n)} établissements chargés, préparation de la carte…`;
  if (D.meta.jeu_de_test) document.getElementById("bandeau-test").hidden = false;
  document.getElementById("marque-sous-titre").textContent = `${nombre(D.meta.entreprises)} entreprises actives, ${D.meta.perimetre}`;

  await initCarte((i) => montrer(i, false));
  initFiltres();
  initTableau((i) => montrer(i));
  initFiche((i) => montrer(i), () => { fermerFiche(); selectionner(null); rafraichirTableau(); });
  initRecherche({
    surEtab: (i) => montrer(i),
    surCommune: (idx) => {
      choisirCommune(idx);
      cadrer(filtres.length ? filtres : [...Array(D.n).keys()].filter((i) => D.c[i] === idx));
    },
  });
  onFiltre(filtrer);
  onSuivi(() => majSuivis(filtres));

  let t;
  carte.on("moveend", () => { clearTimeout(t); t = setTimeout(() => { if (ficheCourante() == null) rafraichirTableau(); }, 120); });

  document.querySelectorAll(".modes button").forEach((b) => (b.onclick = () => {
    document.querySelectorAll(".modes button").forEach((x) => x.classList.toggle("actif", x === b));
    modeAffichage(b.dataset.mode);
  }));
  document.getElementById("exporter").onclick = () => exporterCsv(filtres);
  document.getElementById("ouvrir-filtres").onclick = () => document.getElementById("panneau-filtres").classList.toggle("ouvert");
  document.getElementById("ouvrir-apropos").onclick = ouvrirApropos;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && ficheCourante() != null && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
      fermerFiche(); selectionner(null); rafraichirTableau();
    }
  });

  filtrer();
  if (D.meta.perimetre && !/département/.test(D.meta.perimetre)) cadrer(filtres.length ? filtres : [...Array(D.n).keys()]);
  document.getElementById("chargement").classList.add("fini");
}

async function ouvrirApropos() {
  const r = await rapport();
  const c = r?.couverture || D.meta.couverture;
  const n = r?.comptes || {};
  const s = r?.sources || {};
  const ligne = (lib, v) => `<tr><td>${lib}</td><td>${v}</td></tr>`;
  const src = (k, lib) => (s[k]?.titre ? `<li>${lib} : ${echapper(s[k].titre)} (mise à jour ${echapper(String(s[k].modifie || "").slice(0, 10))})</li>` : "");
  document.getElementById("apropos-contenu").innerHTML = `
    <h2>À propos des données</h2>
    <p>Périmètre : ${echapper(D.meta.perimetre)}. Données générées le ${echapper(String(D.meta.genere_le).slice(0, 10))}.
    ${D.meta.jeu_de_test ? "<strong>Jeu de test : ne pas utiliser pour prospecter.</strong>" : ""}</p>
    <h3>Couverture</h3>
    <table>
      ${ligne("Entreprises actives", nombre(D.meta.entreprises))}
      ${ligne("Établissements actifs sur la carte", nombre(D.meta.etablissements_sur_carte))}
      ${ligne("Chiffre d'affaires publié", `${c.ca_publie_pct} %`)}
      ${ligne("Groupe identifié (probable)", `${c.groupe_identifie_pct} %`)}
      ${ligne("Tranche d'effectif renseignée (entreprise)", `${c.tranche_entreprise_renseignee_pct} %`)}
      ${ligne("Entreprises déclarant des salariés", `${c.entreprises_avec_salaries_pct} %`)}
      ${ligne("Position exacte des établissements", `${c.position_exacte_pct} %`)}
      ${n.entreprises_opposees_prospection != null ? ligne("Entreprises opposées à la prospection commerciale", nombre(n.entreprises_opposees_prospection)) : ""}
    </table>
    <h3>Sources</h3>
    <ul>
      ${src("sirene_etablissements", "Établissements")}${src("sirene_unites_legales", "Unités légales")}
      <li>Finances et dirigeants : API Recherche d'entreprises (recherche-entreprises.api.gouv.fr), date d'interrogation indiquée sur chaque fiche.</li>
      <li>Chiffres d'affaires complémentaires et comptes consolidés : Ratios financiers INPI/BCE (data.economie.gouv.fr, Licence Ouverte 2.0).</li>
      ${src("communes", "Communes")}
      <li>Fond de carte : OpenFreeMap, données OpenStreetMap. Contour du département : IGN, via france-geojson.</li>
    </ul>
    <h3>Ce que l'application n'invente jamais</h3>
    <ul>
      <li>L'effectif exact n'est publié par aucune source ouverte : seule la tranche SIRENE est affichée, avec son année. L'effectif cumulé est une fourchette (somme des bornes des tranches).</li>
      <li>Un groupe n'est jamais « confirmé » : aucune source ouverte ne publie les liens capitalistiques. Il est signalé « probable » lorsqu'une personne morale (hors commissaire aux comptes) dirige l'entreprise au RNE.</li>
      <li>Les établissements en diffusion partielle sont placés au centre de leur commune, sans adresse ; l'identité des entrepreneurs individuels concernés n'est pas affichée.</li>
      <li>La taille des points et la carte « Effectifs » utilisent la borne basse de la tranche, pas un effectif estimé.</li>
    </ul>`;
  document.getElementById("apropos").showModal();
}

demarrer();

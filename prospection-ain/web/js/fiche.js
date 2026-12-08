// Fiche détaillée d'un établissement et de son entreprise. Chaque valeur affiche sa source et son année ;
// une valeur absente s'affiche « Non disponible », « Non publié » ou « Aucun groupe identifié ».
import { D, fiche as chargerFiche, nomEtab } from "./donnees.js";
import { CATEGORIES, ND, STATUTS, TRANCHES, couleurTranche, date, echapper, euros, eurosExact, statutParId } from "./format.js";
import { majSuivi, suivi } from "./suivi.js";

let surNavigation = () => {};
let surFermeture = () => {};
let courant = null;

export function initFiche(onNaviguer, onFermer) {
  surNavigation = onNaviguer;
  surFermeture = onFermer;
}
export const ficheCourante = () => courant;

const ANNUAIRE = (siren) => `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`;
const stockSirene = () => {
  const t = D.sources?.sirene?.titre || "";
  const m = /(\d{1,2}\s+\S+\s+\d{4})/.exec(t);
  return m ? `stock du ${m[1]}` : D.sources?.sirene?.modifie ? `stock du ${date(D.sources.sirene.modifie)}` : "stock SIRENE";
};
const src = (txt) => `<span class="src">${echapper(txt)}</span>`;
const champ = (lib, val, source) => `<div class="champ"><dt>${lib}</dt><dd>${val}${source ? src(source) : ""}</dd></div>`;
const tranche = (code, annee) =>
  code && TRANCHES[code]
    ? `<span class="pastille" style="display:inline-block;background:${couleurTranche(code)};margin-right:6px"></span>${TRANCHES[code].lib}`
    : ND("Non renseignée");
const sourceTranche = (code, annee) => (code ? `SIRENE (INSEE), ${stockSirene()}, effectifs ${annee ?? "année non précisée"}` : `SIRENE (INSEE), ${stockSirene()}`);

export async function ouvrirFiche(i) {
  courant = i;
  const vue = document.getElementById("vue-fiche");
  document.getElementById("vue-tableau").hidden = true;
  vue.hidden = false;
  vue.innerHTML = enTete(i, null) + `<div class="fiche-corps"><div class="section"><div class="anneau"></div></div></div>`;
  brancherEnTete(vue);
  const siren = D.ul.siren[D.u[i]];
  const f = await chargerFiche(siren);
  if (courant !== i) return;
  vue.innerHTML = enTete(i, f) + `<div class="fiche-corps">${corps(i, f)}</div>` + pied(siren);
  brancherEnTete(vue);
  brancherSuivi(vue, i);
  vue.querySelectorAll("[data-etab]").forEach((b) => (b.onclick = () => surNavigation(+b.dataset.etab)));
}

export function fermerFiche() {
  courant = null;
  document.getElementById("vue-fiche").hidden = true;
  document.getElementById("vue-tableau").hidden = false;
}

function enTete(i, f) {
  const u = D.u[i];
  const U = D.ul;
  const nom = U.nom[u];
  const enseigne = D.enseigne[i];
  const badges = [];
  if (U.cat[u]) badges.push(`<span class="badge" title="Catégorie INSEE ${U.catA[u] ?? ""}">${CATEGORIES[U.cat[u]] || U.cat[u]} ${U.catA[u] ? `(${U.catA[u]})` : ""}</span>`);
  badges.push(`<span class="badge">${D.sg[i] ? "Siège" : "Établissement secondaire"}</span>`);
  if (U.grp[u]) badges.push(`<span class="badge">Groupe probable</span>`);
  if (U.opp[u] === 1) badges.push(`<span class="badge alerte" title="Source : Registre national des entreprises, via l'API Recherche d'entreprises">Opposée à la prospection commerciale</span>`);
  if (f?.diffusion_partielle || D.ap[i]) badges.push(`<span class="badge alerte">${f?.diffusion_partielle ? "Diffusion partielle" : "Position approximative"}</span>`);
  return `<div class="fiche-tete">
    <div class="fiche-nav"><button class="lien" data-action="retour">Retour au tableau de bord</button>
      <button class="bouton-icone" data-action="fermer" aria-label="Fermer la fiche"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <h2>${nom ? echapper(nom) : ND("Identité non diffusible")}</h2>
    <div class="sous">${enseigne && enseigne !== nom ? `${echapper(enseigne)}, ` : ""}${echapper(D.communes[D.c[i]][1])}</div>
    <div class="badges">${badges.join("")}</div>
  </div>`;
}

function brancherEnTete(vue) {
  vue.querySelectorAll("[data-action]").forEach((b) => (b.onclick = () => surFermeture()));
}

function corps(i, f) {
  const siren = D.ul.siren[D.u[i]];
  const siret = D.siret[i];
  if (!f) return `<div class="section">${ND("Détail indisponible : relancez l'étape 5 du pipeline.")}</div>`;
  const e = f.etablissements[siret] || {};
  const sir = stockSirene();
  const pos = e.position === "exacte" ? "Exacte (géolocalisation SIRENE)" : `Centre de la commune${e.raison_position ? ` : ${e.raison_position}` : ""}`;
  const etab = `<div class="section"><h3>Établissement</h3><dl class="champs">
    ${champ("Adresse", e.adresse ? `${echapper(e.adresse)}<br>${echapper(e.code_postal || "")} ${echapper(e.commune || "")}` : e.diffusion_partielle ? ND("Non diffusible (diffusion partielle)") : ND(), `SIRENE (INSEE), ${sir}`)}
    ${champ("SIRET", `<span style="font-variant-numeric:tabular-nums">${siret}</span>`)}
    ${champ("Effectif", tranche(e.tranche), sourceTranche(e.tranche, e.annee_tranche))}
    ${champ("Activité (NAF)", e.naf ? `${echapper(e.naf)} ${e.naf_libelle ? echapper(e.naf_libelle) : ND(`libellé non disponible (${e.nomenclature_naf || "nomenclature inconnue"})`)}` : ND(), `SIRENE (INSEE), ${sir}`)}
    ${champ("Créé le", date(e.date_creation) || ND(), "SIRENE (INSEE)")}
    ${champ("Position", pos)}
  </dl></div>`;

  const ent = `<div class="section"><h3>Entreprise</h3><dl class="champs">
    ${champ("SIREN", `<a href="${ANNUAIRE(siren)}" target="_blank" rel="noopener" style="color:var(--accent)">${siren}</a>`)}
    ${f.sigle ? champ("Sigle", echapper(f.sigle)) : ""}
    ${champ("Catégorie", f.categorie_entreprise ? `${CATEGORIES[f.categorie_entreprise] || f.categorie_entreprise}` : ND("Non renseignée"), f.categorie_entreprise ? `SIRENE (INSEE), catégorie ${f.annee_categorie ?? "année non précisée"}` : "SIRENE (INSEE)")}
    ${champ("Effectif (tranche)", tranche(f.tranche), sourceTranche(f.tranche, f.annee_tranche))}
    ${champ("Effectif exact", ND("Non disponible"), "Aucune source publique ne diffuse l'effectif exact")}
    ${champ("Forme juridique", f.categorie_juridique_libelle ? echapper(f.categorie_juridique_libelle) : f.categorie_juridique ? echapper(f.categorie_juridique) : ND(), "SIRENE (INSEE)")}
    ${champ("Activité (NAF)", f.naf ? `${echapper(f.naf)} ${f.naf_libelle ? echapper(f.naf_libelle) : ""}` : ND(), "SIRENE (INSEE)")}
    ${champ("Créée le", date(f.date_creation) || ND(), "SIRENE (INSEE)")}
    ${champ("Prospection", f.opposition_prospection === true ? `<span style="color:#ffd3a8">Opposition à la réutilisation des données à des fins de prospection commerciale</span>` : f.opposition_prospection === false ? "Pas d'opposition enregistrée" : ND(), "Registre national des entreprises, via l'API Recherche d'entreprises")}
  </dl></div>`;

  return etab + ent + finances(f) + groupe(f) + autres(i, f) + blocSuivi(siret) + sourcesFiche(f);
}

function finances(f) {
  const r = f.ca;
  let h = `<div class="section"><h3>Chiffre d'affaires</h3>`;
  const conf = f.ca_confidentiel
    ? `<div style="margin-top:8px">${ND(`Comptes ${f.ca_confidentiel.annee} déposés en confidentialité : chiffre d'affaires non publié`)}${src(`${f.ca_confidentiel.source}${f.ca_confidentiel.cloture ? `, exercice clos le ${date(f.ca_confidentiel.cloture)}` : ""}`)}</div>`
    : "";
  if (!r && f.ca_confidentiel) {
    h += `${ND("Non publié (comptes confidentiels)")}${conf.replace('<div style="margin-top:8px">', "<div>")}`;
  } else if (!r) {
    h += `${ND("Non publié")}<span class="src">Aucun exercice dans l'API Recherche d'entreprises ni dans les ratios INPI/BCE${f.api?.absent ? " (entreprise absente de l'API)" : f.api ? "" : " (API pas encore interrogée)"}</span>`;
  } else {
    h += `<div class="montant">${euros(r.ca)}</div>${src(`${eurosExact(r.ca)}, exercice ${r.annee}${r.cloture ? ` clos le ${date(r.cloture)}` : ""}, ${r.source}${r.type ? ` (bilan ${r.type === "S" ? "simplifié" : "complet"})` : ""}`)}`;
    if (r.resultat_net != null) h += `<div style="margin-top:6px">Résultat net : ${euros(r.resultat_net)}</div>`;
    h += conf;
  }
  if (f.ca_consolide) {
    const c = f.ca_consolide;
    h += `<div style="margin-top:10px">CA consolidé du groupe : <strong>${euros(c.ca)}</strong>${src(`exercice clos le ${date(c.cloture)}, ${c.source} (bilan consolidé)`)}</div>`;
  }
  if (f.finances?.length > 1) {
    h += `<table class="histo"><thead><tr><th>Exercice</th><th>CA</th><th>Résultat net</th></tr></thead><tbody>` +
      f.finances.slice(0, 8).map((x) => `<tr title="${echapper(x.source)}"><td>${x.annee}${x.source.startsWith("Ratios") ? " (INPI)" : " (API)"}</td><td>${x.ca == null ? (x.confidentiel ? "confidentiel" : "—") : euros(x.ca)}</td><td>${x.resultat_net == null ? "—" : euros(x.resultat_net)}</td></tr>`).join("") +
      `</tbody></table>`;
  }
  return h + `</div>`;
}

function groupe(f) {
  let h = `<div class="section"><h3>Groupe</h3>`;
  if (!f.groupe) {
    return h + `${ND("Aucun groupe identifié")}<span class="src">${f.api && !f.api.absent ? "Aucun dirigeant personne morale (hors commissaires aux comptes) au RNE" : "Dirigeants non disponibles (entreprise absente de l'API ou non interrogée)"}</span></div>`;
  }
  for (const m of f.groupe.meres) {
    h += `<div class="mere">
      <span class="fiabilite">Probable, via dirigeant personne morale${m.qualite ? ` (${echapper(m.qualite)})` : ""}</span>
      <strong>${m.nom ? echapper(m.nom) : ND("Nom non disponible")}</strong>
      <div>SIREN : ${m.siren ? `<a href="${ANNUAIRE(m.siren)}" target="_blank" rel="noopener" style="color:var(--accent)">${m.siren}</a>` : ND()}</div>
      <div>Effectif : ${m.tranche && TRANCHES[m.tranche] ? `${TRANCHES[m.tranche].lib}${src(`tranche SIRENE ${m.annee_tranche ?? ""}, via l'API Recherche d'entreprises`)}` : ND()}</div>
      ${m.categorie ? `<div>Catégorie : ${CATEGORIES[m.categorie] || m.categorie} ${m.annee_categorie ? `(${m.annee_categorie})` : ""}</div>` : ""}
      <div>CA consolidé : ${m.ca_consolide ? `${euros(m.ca_consolide.ca)}${src(`exercice clos le ${date(m.ca_consolide.cloture)}, ratios INPI/BCE, bilan consolidé`)}` : ND()}</div>
      ${m.ca ? `<div>CA de la société mère : ${euros(m.ca.ca)}${src(`exercice ${m.ca.annee}, ${m.ca.source}`)}</div>` : ""}
    </div>`;
  }
  return h + src(`${f.groupe.source}${f.groupe.maj_rne ? `, RNE mis à jour le ${date(f.groupe.maj_rne)}` : ""}. Aucune source publique ne confirme les liens capitalistiques.`) + `</div>`;
}

function autres(i, f) {
  const liste = D.etabsParUl[D.u[i]].filter((j) => j !== i);
  if (!liste.length) return "";
  return `<div class="section"><h3>Autres établissements dans le périmètre (${liste.length})</h3><ul class="autres">` +
    liste.slice(0, 30).map((j) => `<li><button data-etab="${j}"><span class="pastille" style="background:${couleurTranche(D.tr[j])}"></span>${echapper(D.enseigne[j] || D.communes[D.c[j]][1])}${D.sg[j] ? " (siège)" : ""}</button></li>`).join("") +
    `</ul></div>`;
}

function blocSuivi(siret) {
  const s = suivi(siret) || {};
  return `<div class="section" id="suivi"><h3>Suivi de prospection</h3>
    <div class="statuts">${STATUTS.map((x) => `<button class="statut${s.statut === x.id ? " actif" : ""}" data-statut="${x.id}"><span class="pastille" style="background:${x.couleur}"></span>${x.lib}</button>`).join("")}</div>
    <div class="suivi-grille">
      <label>Date de relance<input type="date" id="suivi-relance" value="${s.relance || ""}"></label>
      <label>Notes<textarea id="suivi-notes" rows="4" placeholder="Interlocuteur, besoin, prochaine étape…">${echapper(s.notes || "")}</textarea></label>
      <div class="enregistre" id="suivi-ok"></div>
    </div></div>`;
}

function brancherSuivi(vue, i) {
  const siret = D.siret[i];
  const ok = vue.querySelector("#suivi-ok");
  const signaler = () => { ok.textContent = "Enregistré dans ce navigateur"; clearTimeout(ok._t); ok._t = setTimeout(() => (ok.textContent = ""), 1800); };
  vue.querySelectorAll("[data-statut]").forEach((b) => (b.onclick = () => {
    const nouveau = (suivi(siret) || {}).statut === b.dataset.statut ? null : b.dataset.statut;
    majSuivi(siret, { statut: nouveau });
    vue.querySelectorAll("[data-statut]").forEach((x) => x.classList.toggle("actif", x.dataset.statut === nouveau));
    signaler();
  }));
  vue.querySelector("#suivi-relance").onchange = (e) => { majSuivi(siret, { relance: e.target.value || null }); signaler(); };
  // enregistrement à chaque frappe : rien n'est perdu si l'onglet est fermé aussitôt
  vue.querySelector("#suivi-notes").oninput = (e) => { majSuivi(siret, { notes: e.target.value }); signaler(); };
}

function sourcesFiche(f) {
  const l = [`SIRENE (INSEE) : ${stockSirene()}`];
  if (f.api) l.push(f.api.absent ? `API Recherche d'entreprises : entreprise absente (interrogée le ${date(f.api.interroge_le)})` : `API Recherche d'entreprises : interrogée le ${date(f.api.interroge_le)}`);
  else l.push("API Recherche d'entreprises : pas encore interrogée");
  if (f.ratios_interroges_le) l.push(`Ratios financiers INPI/BCE : interrogés le ${date(f.ratios_interroges_le)}`);
  return `<div class="section"><h3>Sources</h3><ul style="margin:0;padding-left:18px;color:var(--encre-2);font-size:12.5px">${l.map((x) => `<li>${echapper(x)}</li>`).join("")}</ul></div>`;
}

function pied(siren) {
  return `<div class="fiche-pied"><a class="bouton" href="${ANNUAIRE(siren)}" target="_blank" rel="noopener">Voir sur l'Annuaire des Entreprises</a></div>`;
}

export { statutParId };

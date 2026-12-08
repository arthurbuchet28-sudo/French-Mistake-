// Export CSV (Excel) de la sélection filtrée, avec sources et années.
import { D, fiche, nomEtab } from "./donnees.js";
import { CATEGORIES, TRANCHES, statutParId, toast } from "./format.js";
import { suivi } from "./suivi.js";

const SRC_CA = ["", "API Recherche d'entreprises", "Ratios INPI/BCE"];

export async function exporterCsv(indices) {
  if (!indices.length) return toast("Aucun établissement à exporter : élargissez les filtres.");
  if (indices.length > 60000 && !confirm(`Exporter ${indices.length.toLocaleString("fr-FR")} établissements ? Le fichier sera volumineux.`)) return;
  toast(`Préparation de l'export (${indices.length.toLocaleString("fr-FR")} établissements)…`);
  const prefixes = [...new Set(indices.map((i) => D.ul.siren[D.u[i]].slice(0, 2)))];
  await Promise.all(prefixes.map((p) => fiche(p + "0000000")));
  const U = D.ul;
  const entetes = ["SIRET", "SIREN", "Nom", "Enseigne", "Adresse", "Code postal", "Commune", "Code commune", "Siège",
    "NAF établissement", "Libellé NAF", "Tranche effectif établissement", "Année tranche établissement",
    "Tranche effectif entreprise", "Année tranche entreprise", "Catégorie entreprise", "Année catégorie",
    "CA (€)", "Année CA", "Source CA", "Groupe", "Société(s) mère(s) probable(s)", "SIREN mère(s)",
    "Opposition prospection (RNE)", "Position", "Statut suivi", "Date de relance", "Notes", "Fiche Annuaire des Entreprises"];
  const lignes = [entetes];
  for (const i of indices) {
    const u = D.u[i];
    const siren = U.siren[u];
    const f = await fiche(siren);
    const e = f?.etablissements?.[D.siret[i]] || {};
    const s = suivi(D.siret[i]) || {};
    const meres = f?.groupe?.meres || [];
    lignes.push([
      D.siret[i], siren, U.nom[u] || "Identité non diffusible", D.enseigne[i] || "", e.adresse || (e.diffusion_partielle ? "Non diffusible" : ""),
      e.code_postal || "", D.communes[D.c[i]][1], D.communes[D.c[i]][0], D.sg[i] ? "oui" : "non",
      D.naf[D.nafI[i]][0], D.naf[D.nafI[i]][1] || "", TRANCHES[D.tr[i]]?.lib || "Non renseignée", D.trA[i] ?? "",
      TRANCHES[U.tr[u]]?.lib || "Non renseignée", U.trA[u] ?? "", CATEGORIES[U.cat[u]] || "Non renseignée", U.catA[u] ?? "",
      U.ca[u] ?? "Non publié", U.caA[u] ?? "", SRC_CA[U.caS[u]] || "",
      U.grp[u] ? "probable, via dirigeant personne morale" : "Aucun groupe identifié",
      meres.map((m) => m.nom || "").join(" | "), meres.map((m) => m.siren || "").join(" | "),
      U.opp[u] === 1 ? "oui" : U.opp[u] === 0 ? "non" : "Non disponible",
      D.ap[i] ? "approximative (centre de la commune)" : "exacte",
      s.statut ? statutParId[s.statut].lib : "", s.relance || "", s.notes || "",
      `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`,
    ]);
  }
  const csv = lignes.map((l) => l.map((v) => {
    const t = String(v ?? "");
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }).join(";")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `prospection-ain-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(`${(lignes.length - 1).toLocaleString("fr-FR")} établissements exportés.`);
}

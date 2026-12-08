// Tableau de bord de la zone visible (et des filtres actifs).
import { D, nomEtab } from "./donnees.js";
import { GROUPES, SECTIONS, TRANCHES, euros, echapper, nombre, rangTranche } from "./format.js";

let ongletTop = "effectif";
let surClic = () => {};
let derniers = { visibles: [], filtres: 0 };

export function initTableau(onClic) {
  surClic = onClic;
}

export function majTableau(visibles, nbFiltres) {
  derniers = { visibles, filtres: nbFiltres };
  const el = document.getElementById("vue-tableau");
  const U = D.ul;
  const sirens = new Set();
  let min = 0, max = 0, ouvert = false, avecTranche = 0, sansTranche = 0;
  const parGroupe = new Array(GROUPES.length).fill(0);
  const parSection = {};
  for (const i of visibles) {
    sirens.add(D.u[i]);
    const t = TRANCHES[D.tr[i]];
    if (t && t.min > 0) {
      min += t.min;
      if (t.max == null) ouvert = true; else max += t.max;
      avecTranche++;
    } else if (!t) sansTranche++;
    parGroupe[D.groupe[i]]++;
    const s = D.section[i] || "?";
    parSection[s] = (parSection[s] || 0) + 1;
  }
  const nbUl = sirens.size;
  let avecCa = 0;
  for (const u of sirens) if (U.ca[u] != null) avecCa++;

  const sections = Object.entries(parSection).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxS = sections[0]?.[1] || 1;
  const maxG = Math.max(1, ...parGroupe);
  const barre = (lib, v, m, couleur, titre = lib) =>
    `<div class="barre-ligne" title="${echapper(titre)}"><span class="b-lib">${echapper(lib)}</span><span class="b-piste"><span class="b-rempli" style="width:${(100 * v) / m}%;background:${couleur}"></span></span><span class="b-val">${nombre(v)}</span></div>`;

  el.innerHTML = `
    <div class="panneau-tete"><h2>Zone visible</h2><small class="sous" style="color:var(--encre-3);font-size:12px">${nombre(nbFiltres)} établissements après filtres</small></div>
    <div class="panneau-corps" style="padding:0">
      <div class="kpis">
        <div class="kpi"><div class="k-val">${nombre(visibles.length)}</div><div class="k-lib">établissements affichés</div></div>
        <div class="kpi"><div class="k-val">${nombre(nbUl)}</div><div class="k-lib">entreprises</div></div>
        <div class="kpi large"><div class="k-val">${avecTranche ? (ouvert ? `au moins ${nombre(min)} salariés` : `${nombre(min)} à ${nombre(max)} salariés`) : "Non disponible"}</div>
          <div class="k-lib">effectif cumulé : somme des tranches SIRENE de ${nombre(avecTranche)} établissements${sansTranche ? `, ${nombre(sansTranche)} sans tranche renseignée` : ""}. Aucun effectif exact n'est publié.</div></div>
        <div class="kpi large"><div class="k-val">${nbUl ? Math.round((100 * avecCa) / nbUl) : 0} %</div><div class="k-lib">des entreprises affichées ont un chiffre d'affaires publié (${nombre(avecCa)})</div></div>
      </div>
      <div class="bloc"><h3>Par taille <small>tranche de l'établissement</small></h3>
        <div class="barres">${GROUPES.map((g, k) => barre(g.court, parGroupe[k], maxG, g.couleur, g.lib)).join("")}</div></div>
      <div class="bloc"><h3>Par secteur <small>8 premiers</small></h3>
        <div class="barres">${sections.map(([s, v]) => barre(SECTIONS[s] || "Non classé", v, maxS, "#7c8fb3")).join("") || '<p class="vide">Aucun établissement dans la zone.</p>'}</div></div>
      <div class="bloc"><h3>Top 20 de la zone</h3>
        <div class="onglets" role="tablist">
          <button data-o="effectif" class="${ongletTop === "effectif" ? "actif" : ""}">Par effectif</button>
          <button data-o="ca" class="${ongletTop === "ca" ? "actif" : ""}">Par chiffre d'affaires</button>
        </div>
        <ol class="top" id="top20">${top(visibles, sirens)}</ol>
      </div>
    </div>`;
  el.querySelectorAll(".onglets button").forEach((b) => (b.onclick = () => { ongletTop = b.dataset.o; majTableau(derniers.visibles, derniers.filtres); }));
  el.querySelector("#top20").onclick = (e) => {
    const li = e.target.closest("li[data-i]");
    if (li) surClic(+li.dataset.i);
  };
}

function top(visibles, sirens) {
  const U = D.ul;
  let lignes;
  if (ongletTop === "effectif") {
    lignes = visibles
      .filter((i) => TRANCHES[D.tr[i]]?.min > 0)
      .sort((a, b) => rangTranche(D.tr[b]) - rangTranche(D.tr[a]) || (U.ca[D.u[b]] ?? -1) - (U.ca[D.u[a]] ?? -1))
      .slice(0, 20)
      .map((i) => [i, TRANCHES[D.tr[i]].lib.replace(" salariés", "").replace(" salarié", ""), `tranche ${D.trA[i] ?? "?"}`]);
  } else {
    const premier = new Map();
    for (const i of visibles) {
      const u = D.u[i];
      if (U.ca[u] == null) continue;
      const p = premier.get(u);
      if (p == null || (D.sg[i] && !D.sg[p])) premier.set(u, i);
    }
    lignes = [...premier.entries()]
      .sort((a, b) => U.ca[b[0]] - U.ca[a[0]])
      .slice(0, 20)
      .map(([u, i]) => [i, euros(U.ca[u]), `CA ${U.caA[u]}`]);
  }
  if (!lignes.length) return `<p class="vide">${ongletTop === "ca" ? "Aucun chiffre d'affaires publié dans la zone." : "Aucun établissement avec salariés dans la zone."}</p>`;
  return lignes.map(([i, val, sous]) => `<li data-i="${i}"><span class="t-nom">${echapper(D.enseigne[i] || nomEtab(i))}<span class="t-sous">${echapper(D.communes[D.c[i]][1])}</span></span><span class="t-val">${echapper(val)}<span class="t-sous">${sous}</span></span></li>`).join("");
}

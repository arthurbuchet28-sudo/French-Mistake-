// Filtres : état, interface, application.
import { D } from "./donnees.js";
import { CATEGORIES, GROUPES, SECTIONS, STATUTS, normaliser } from "./format.js";
import { tousSuivis } from "./suivi.js";

const defaut = () => ({
  groupes: new Set([1, 2, 3, 4, 5]),
  sansSalaries: false,
  ca: "tous", caMin: null, caMax: null,
  groupe: "tous",
  categories: new Set(["PME", "ETI", "GE", "?"]),
  section: "", naf: "",
  commune: null,
  suivi: "",
  opposition: false,
});
export const F = defaut();
let rappel = () => {};
export const onFiltre = (f) => (rappel = f);
const declencher = () => rappel();

export function appliquer() {
  const res = [];
  const U = D.ul;
  const nafP = F.naf.trim().replace(/\s/g, "");
  const suivis = F.suivi ? tousSuivis() : null;
  const caMin = F.caMin != null ? F.caMin * 1000 : null;
  const caMax = F.caMax != null ? F.caMax * 1000 : null;
  for (let i = 0; i < D.n; i++) {
    const g = D.groupe[i];
    if (g === 0 ? !F.sansSalaries : !F.groupes.has(g)) continue;
    const u = D.u[i];
    const ca = U.ca[u];
    if (F.ca === "avec" && ca == null) continue;
    if (F.ca === "sans" && ca != null) continue;
    if ((caMin != null || caMax != null) && (ca == null || (caMin != null && ca < caMin) || (caMax != null && ca > caMax))) continue;
    if (F.groupe === "oui" && !U.grp[u]) continue;
    if (F.groupe === "non" && U.grp[u]) continue;
    if (!F.categories.has(U.cat[u] || "?")) continue;
    if (F.section && D.section[i] !== F.section) continue;
    if (nafP && !D.naf[D.nafI[i]][0].replace(".", "").startsWith(nafP.replace(".", ""))) continue;
    if (F.commune != null && D.c[i] !== F.commune) continue;
    if (F.opposition && U.opp[u] === 1) continue;
    if (suivis) {
      const s = suivis[D.siret[i]];
      if (!s || !s.statut) continue;
      if (F.suivi !== "suivies" && s.statut !== F.suivi) continue;
    }
    res.push(i);
  }
  return res;
}

function puces(conteneur, items, ensemble) {
  conteneur.innerHTML = "";
  for (const it of items) {
    const b = document.createElement("button");
    b.className = "puce" + (ensemble.has(it.v) ? " actif" : "");
    b.innerHTML = `<span class="pastille" style="background:${it.couleur}"></span>${it.lib}`;
    b.setAttribute("aria-pressed", ensemble.has(it.v));
    b.onclick = () => {
      ensemble.has(it.v) ? ensemble.delete(it.v) : ensemble.add(it.v);
      b.classList.toggle("actif", ensemble.has(it.v));
      b.setAttribute("aria-pressed", ensemble.has(it.v));
      declencher();
    };
    conteneur.append(b);
  }
}

function segment(id, cle) {
  const el = document.getElementById(id);
  el.querySelectorAll("button").forEach((b) => {
    b.classList.toggle("actif", b.dataset.v === F[cle]);
    b.onclick = () => {
      F[cle] = b.dataset.v;
      el.querySelectorAll("button").forEach((x) => x.classList.toggle("actif", x === b));
      declencher();
    };
  });
}

let minuteur;
const differer = () => { clearTimeout(minuteur); minuteur = setTimeout(declencher, 250); };

export function initFiltres() {
  const $ = (id) => document.getElementById(id);
  puces($("f-tranches"), GROUPES.slice(1).map((g, k) => ({ v: k + 1, lib: g.court, couleur: g.couleur })), F.groupes);
  puces($("f-categorie"), [
    ...Object.entries(CATEGORIES).map(([v, lib]) => ({ v, lib, couleur: "#a3afc4" })),
    { v: "?", lib: "Non renseignée", couleur: "#56627a" },
  ], F.categories);
  $("f-sans-salaries").checked = F.sansSalaries;
  $("f-sans-salaries").onchange = (e) => { F.sansSalaries = e.target.checked; declencher(); };
  segment("f-ca", "ca");
  segment("f-groupe", "groupe");
  const lire = (v) => (v === "" ? null : Math.max(0, +v));
  $("f-ca-min").oninput = (e) => { F.caMin = lire(e.target.value); differer(); };
  $("f-ca-max").oninput = (e) => { F.caMax = lire(e.target.value); differer(); };
  const sel = $("f-section");
  sel.length = 1;
  const presentes = new Set(D.section);
  for (const [k, lib] of Object.entries(SECTIONS)) if (presentes.has(k)) sel.add(new Option(`${k} · ${lib}`, k));
  sel.onchange = (e) => { F.section = e.target.value; declencher(); };
  $("f-naf").oninput = (e) => { F.naf = e.target.value; differer(); };
  const dl = $("liste-communes");
  dl.innerHTML = D.communes.map(([code, nom]) => `<option value="${nom} (${code})"></option>`).join("");
  $("f-commune").oninput = (e) => {
    const v = e.target.value.trim();
    if (!v) { F.commune = null; return declencher(); }
    const m = /\((\d[\dAB]\d{3})\)$/.exec(v);
    const idx = m ? D.communes.findIndex(([c]) => c === m[1]) : D.communeNorm.indexOf(normaliser(v));
    if (idx >= 0) { F.commune = idx; declencher(); }
  };
  const suiviSel = $("f-suivi");
  for (const s of STATUTS) suiviSel.add(new Option(s.lib, s.id));
  suiviSel.onchange = (e) => { F.suivi = e.target.value; declencher(); };
  $("f-opposition").onchange = (e) => { F.opposition = e.target.checked; declencher(); };
  $("reinitialiser").onclick = () => {
    Object.assign(F, defaut());
    ["f-ca-min", "f-ca-max", "f-naf", "f-commune"].forEach((id) => ($(id).value = ""));
    $("f-section").value = ""; $("f-suivi").value = ""; $("f-opposition").checked = false;
    initFiltres();
    declencher();
  };
}

export function choisirCommune(idx) {
  F.commune = idx;
  document.getElementById("f-commune").value = idx == null ? "" : `${D.communes[idx][1]} (${D.communes[idx][0]})`;
  declencher();
}

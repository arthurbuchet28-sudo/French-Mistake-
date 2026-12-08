// Recherche par nom, enseigne, SIREN, SIRET ou commune.
import { D, nomEtab } from "./donnees.js";
import { couleurTranche, echapper, normaliser } from "./format.js";

export function initRecherche({ surEtab, surCommune }) {
  const champ = document.getElementById("recherche");
  const liste = document.getElementById("resultats");
  let res = [];
  let sel = -1;

  const fermer = () => { liste.hidden = true; sel = -1; };
  const choisir = (k) => {
    const r = res[k];
    if (!r) return;
    fermer();
    champ.blur();
    r.type === "c" ? surCommune(r.idx) : surEtab(r.idx);
  };

  function chercher(q) {
    res = [];
    const brut = q.replace(/\s/g, "");
    if (/^\d{9,14}$/.test(brut)) {
      for (let i = 0; i < D.n && res.length < 20; i++) if (D.siret[i].startsWith(brut)) res.push({ type: "e", idx: i });
      return;
    }
    const n = normaliser(q);
    if (n.length < 2) return;
    D.communeNorm.forEach((c, idx) => { if (c.startsWith(n) && res.length < 4) res.push({ type: "c", idx }); });
    const vus = new Set();
    const debut = [], dedans = [];
    for (let i = 0; i < D.n; i++) {
      const u = D.u[i];
      const nom = D.nomNorm[u], ens = D.enseigneNorm[i];
      const cle = ens || u;
      if (vus.has(cle)) continue;
      if (nom.startsWith(n) || ens.startsWith(n)) { debut.push(i); vus.add(cle); }
      else if (dedans.length < 40 && (nom.includes(n) || ens.includes(n))) { dedans.push(i); vus.add(cle); }
      if (debut.length >= 40) break;
    }
    const rang = (i) => -(D.groupe[i] * 10 + D.sg[i]);
    debut.sort((a, b) => rang(a) - rang(b));
    for (const i of [...debut, ...dedans].slice(0, 14)) res.push({ type: "e", idx: i });
  }

  function afficher() {
    if (!champ.value.trim()) return fermer();
    liste.innerHTML = res.length
      ? res.map((r, k) => r.type === "c"
        ? `<li role="option" data-k="${k}" aria-selected="${k === sel}"><span class="pastille" style="background:transparent;border:1.5px solid var(--accent)"></span><div><div class="r-nom">${echapper(D.communes[r.idx][1])}</div><div class="r-info">Commune ${D.communes[r.idx][0]}, filtrer et centrer</div></div></li>`
        : `<li role="option" data-k="${k}" aria-selected="${k === sel}"><span class="pastille" style="background:${couleurTranche(D.tr[r.idx])}"></span><div><div class="r-nom">${echapper(D.enseigne[r.idx] && D.enseigne[r.idx] !== nomEtab(r.idx) ? `${nomEtab(r.idx)} (${D.enseigne[r.idx]})` : nomEtab(r.idx))}</div><div class="r-info">${echapper(D.communes[D.c[r.idx]][1])}, SIRET ${D.siret[r.idx]}${D.sg[r.idx] ? ", siège" : ""}</div></div></li>`).join("")
      : `<li class="r-vide">Aucun résultat dans les données chargées.</li>`;
    liste.hidden = false;
  }

  let t;
  champ.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { chercher(champ.value.trim()); sel = res.length ? 0 : -1; afficher(); }, 120); });
  champ.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { sel = Math.min(sel + 1, res.length - 1); afficher(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); afficher(); e.preventDefault(); }
    else if (e.key === "Enter") choisir(sel);
    else if (e.key === "Escape") { fermer(); champ.blur(); }
  });
  liste.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-k]"); if (li) { e.preventDefault(); choisir(+li.dataset.k); } });
  champ.addEventListener("blur", () => setTimeout(fermer, 120));
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); champ.focus(); champ.select(); }
  });
}

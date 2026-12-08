// Chargement des fichiers produits par le pipeline (web/data).
import { groupeTranche, normaliser, sectionNaf } from "./format.js";

export const D = {};

export async function charger() {
  const r = await fetch("data/carte.json", { cache: "no-cache" });
  if (!r.ok) throw new Error("absent");
  const c = await r.json();
  const E = c.et, U = c.ul;
  const n = E.nic.length;
  Object.assign(D, {
    meta: c.meta, sources: c.sources, communes: c.communes, naf: c.naf, n,
    ul: U, nUl: U.siren.length,
    nic: E.nic, u: Int32Array.from(E.u), lon: Float64Array.from(E.lon), lat: Float64Array.from(E.lat),
    ap: Uint8Array.from(E.ap), tr: E.tr, trA: E.trA, c: Uint16Array.from(E.c), nafI: Uint32Array.from(E.naf),
    sg: Uint8Array.from(E.sg), enseigne: E.nom,
  });
  D.groupe = new Uint8Array(n);
  D.section = new Array(n);
  D.siret = new Array(n);
  for (let i = 0; i < n; i++) {
    D.groupe[i] = groupeTranche(D.tr[i]);
    D.section[i] = sectionNaf(D.naf[D.nafI[i]][0]);
    D.siret[i] = U.siren[D.u[i]] + D.nic[i];
  }
  D.indexSiret = new Map(D.siret.map((s, i) => [s, i]));
  D.etabsParUl = Array.from({ length: D.nUl }, () => []);
  for (let i = 0; i < n; i++) D.etabsParUl[D.u[i]].push(i);
  D.nomNorm = U.nom.map((x) => normaliser(x));
  D.enseigneNorm = E.nom.map((x) => (x ? normaliser(x) : ""));
  D.communeNorm = c.communes.map(([, nom]) => normaliser(nom));
  return D;
}

export const nomEtab = (i) => D.ul.nom[D.u[i]] || "Identité non diffusible";
export const sirenEtab = (i) => D.ul.siren[D.u[i]];

const fiches = new Map();
export async function fiche(siren) {
  const p = siren.slice(0, 2);
  if (!fiches.has(p)) {
    fiches.set(p, fetch(`data/fiches/${p}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  }
  return (await fiches.get(p))[siren] || null;
}

export async function rapport() {
  try {
    const r = await fetch("data/rapport.json", { cache: "no-cache" });
    return r.ok ? r.json() : null;
  } catch {
    return null;
  }
}

// Suivi de prospection, enregistré dans le navigateur (localStorage), par SIRET.
const CLE = "prospection-ain:suivi:v1";
let etat = {};
try {
  etat = JSON.parse(localStorage.getItem(CLE) || "{}") || {};
} catch {
  etat = {};
}
const abonnes = new Set();

export const suivi = (siret) => etat[siret] || null;
export const tousSuivis = () => etat;
export const onSuivi = (f) => abonnes.add(f);

export function majSuivi(siret, champs) {
  const avant = etat[siret] || {};
  const apres = { ...avant, ...champs, maj: new Date().toISOString() };
  if (!apres.statut && !apres.notes && !apres.relance) delete etat[siret];
  else etat[siret] = apres;
  localStorage.setItem(CLE, JSON.stringify(etat));
  abonnes.forEach((f) => f(siret));
}

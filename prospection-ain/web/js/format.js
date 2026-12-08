// Libellés officiels, rampe de couleurs et mise en forme. Aucune valeur n'est calculée ici :
// les bornes de tranche servent uniquement à afficher des fourchettes et à dimensionner les points.

export const TRANCHES = {
  NN: { lib: "Unité non employeuse", min: 0, max: 0, g: 0 },
  "00": { lib: "0 salarié au 31/12", min: 0, max: 0, g: 0 },
  "01": { lib: "1 ou 2 salariés", min: 1, max: 2, g: 1 },
  "02": { lib: "3 à 5 salariés", min: 3, max: 5, g: 1 },
  "03": { lib: "6 à 9 salariés", min: 6, max: 9, g: 1 },
  11: { lib: "10 à 19 salariés", min: 10, max: 19, g: 2 },
  12: { lib: "20 à 49 salariés", min: 20, max: 49, g: 2 },
  21: { lib: "50 à 99 salariés", min: 50, max: 99, g: 3 },
  22: { lib: "100 à 199 salariés", min: 100, max: 199, g: 3 },
  31: { lib: "200 à 249 salariés", min: 200, max: 249, g: 3 },
  32: { lib: "250 à 499 salariés", min: 250, max: 499, g: 4 },
  41: { lib: "500 à 999 salariés", min: 500, max: 999, g: 4 },
  42: { lib: "1 000 à 1 999 salariés", min: 1000, max: 1999, g: 5 },
  51: { lib: "2 000 à 4 999 salariés", min: 2000, max: 4999, g: 5 },
  52: { lib: "5 000 à 9 999 salariés", min: 5000, max: 9999, g: 5 },
  53: { lib: "10 000 salariés et plus", min: 10000, max: null, g: 5 },
};
export const ORDRE_TRANCHES = ["NN", "00", "01", "02", "03", "11", "12", "21", "22", "31", "32", "41", "42", "51", "52", "53"];
// Groupes de tranches pour les filtres et la couleur (0 = sans salarié ou non renseignée)
export const GROUPES = [
  { lib: "Sans salarié ou non renseigné", court: "0 / n.r.", couleur: "#56627a" },
  { lib: "1 à 9", court: "1–9", couleur: "#4c8dd6" },
  { lib: "10 à 49", court: "10–49", couleur: "#5ec2b7" },
  { lib: "50 à 249", court: "50–249", couleur: "#a9d46f" },
  { lib: "250 à 999", court: "250–999", couleur: "#f2c14e" },
  { lib: "1 000 et plus", court: "1 000+", couleur: "#ef5f6b" },
];
export const groupeTranche = (code) => (code && TRANCHES[code] ? TRANCHES[code].g : 0);
export const rangTranche = (code) => (code ? ORDRE_TRANCHES.indexOf(code) : -1);
export const couleurTranche = (code) => GROUPES[groupeTranche(code)].couleur;

export const SECTIONS = {
  A: "Agriculture, sylviculture et pêche", B: "Industries extractives", C: "Industrie manufacturière",
  D: "Électricité, gaz, vapeur", E: "Eau, assainissement, déchets", F: "Construction",
  G: "Commerce, réparation auto", H: "Transports et entreposage", I: "Hébergement et restauration",
  J: "Information et communication", K: "Finance et assurance", L: "Immobilier",
  M: "Activités spécialisées, scientifiques et techniques", N: "Services administratifs et de soutien",
  O: "Administration publique", P: "Enseignement", Q: "Santé humaine et action sociale",
  R: "Arts, spectacles, loisirs", S: "Autres services", T: "Ménages employeurs", U: "Organisations extraterritoriales",
};
export function sectionNaf(code) {
  if (!code || !/^\d\d/.test(code)) return null;
  const d = +code.slice(0, 2);
  const t = [[3, "A"], [9, "B"], [33, "C"], [35, "D"], [39, "E"], [43, "F"], [47, "G"], [53, "H"], [56, "I"], [63, "J"],
    [66, "K"], [68, "L"], [75, "M"], [82, "N"], [84, "O"], [85, "P"], [88, "Q"], [93, "R"], [96, "S"], [98, "T"], [99, "U"]];
  for (const [fin, s] of t) if (d <= fin) return s;
  return null;
}

export const CATEGORIES = { PME: "PME", ETI: "ETI", GE: "Grande entreprise" };

export const STATUTS = [
  { id: "a_contacter", lib: "À contacter", couleur: "#a3afc4" },
  { id: "contacte", lib: "Contacté", couleur: "#4c8dd6" },
  { id: "rdv", lib: "RDV pris", couleur: "#f2c14e" },
  { id: "client", lib: "Client", couleur: "#5ec2b7" },
  { id: "pas_interesse", lib: "Pas intéressé", couleur: "#ef6b6b" },
];
export const statutParId = Object.fromEntries(STATUTS.map((s) => [s.id, s]));

const nf = new Intl.NumberFormat("fr-FR");
// espace insécable classique : la police des titres n'a pas l'espace fine insécable
export const nombre = (n) => nf.format(n).replace(/\u202f/g, "\u00a0");
export function euros(v) {
  if (v == null) return null;
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} Md€`;
  if (a >= 1e6) return `${(v / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M€`;
  if (a >= 1e4) return `${nombre(Math.round(v / 1e3))} k€`;
  return `${nombre(v)} €`;
}
export const eurosExact = (v) => (v == null ? "" : `${nombre(v)} €`);
export function date(iso) {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
export const echapper = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const ND = (txt = "Non disponible") => `<span class="nd">${txt}</span>`;
export const normaliser = (s) =>
  (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

export function toast(msg, ms = 3200) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  document.getElementById("toasts").append(el);
  setTimeout(() => el.remove(), ms);
}

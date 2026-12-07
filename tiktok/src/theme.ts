export { TITLE, BODY } from "./theme-fonts";

export const C = {
  vert: "#1E4D40",
  safran: "#F2A93B",
  creme: "#FAF6EE",
  vertClair: "#DCE8E1",
  rouge: "#E5735A",
  carte: "#FFFDF9",
};

// Format vidéo et zones de sécurité TikTok
export const W = 1080;
export const H = 1920;
export const FPS = 30;
export const SAFE = { top: 150, bottom: 250, right: 140, left: 60 };
// Zone utile pour le texte : x de 60 à 940, centre à 500
export const SAFE_W = W - SAFE.right - SAFE.left;
export const SAFE_CX = SAFE.left + SAFE_W / 2;

// Pages exportées à 200 dpi
export const PAGE_W = 1653;
export const PAGE_H = 2339;
export const PT = 200 / 72; // points PDF -> pixels de l'image

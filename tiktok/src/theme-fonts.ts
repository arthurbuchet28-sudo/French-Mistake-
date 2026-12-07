// Polices Google Fonts (Archivo Black, DM Sans) téléchargées dans public/fonts
// pour que le rendu fonctionne sans accès réseau depuis Chrome.
import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

export const TITLE = "Archivo Black";
export const BODY = "DM Sans";

export const fontsReady = Promise.all([
  loadFont({ family: TITLE, url: staticFile("fonts/ArchivoBlack-latin.woff2"), weight: "400" }),
  loadFont({ family: BODY, url: staticFile("fonts/DMSans-latin.woff2"), weight: "100 1000" }),
]);

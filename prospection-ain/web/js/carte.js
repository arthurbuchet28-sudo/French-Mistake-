// Carte MapLibre GL (WebGL) : regroupement, points colorés par tranche, carte de chaleur, suivi.
import * as maplibregl from "../vendor/maplibre-gl.mjs";
import { AIN } from "./ain-contour.js";
import { D, nomEtab } from "./donnees.js";
import { GROUPES, TRANCHES, couleurTranche, echapper, statutParId } from "./format.js";
import { tousSuivis } from "./suivi.js";

export let carte;
let surSelection = () => {};
let mode = "points";
let derniers = [];

const STYLE_SOMBRE = "https://tiles.openfreemap.org/styles/dark";
const STYLE_SECOURS = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {},
  layers: [{ id: "fond", type: "background", paint: { "background-color": "#101827" } }],
};

async function chargerStyle() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(STYLE_SOMBRE, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error();
    const s = await r.json();
    // fond un peu plus bleuté et moins de libellés concurrents
    for (const l of s.layers) {
      if (l.type === "background") l.paint = { ...l.paint, "background-color": "#0f1726" };
      if (l.type === "symbol" && /poi|housenumber/.test(l.id)) l.layout = { ...l.layout, visibility: "none" };
    }
    return s;
  } catch {
    return STYLE_SECOURS;
  }
}

const vide = () => ({ type: "FeatureCollection", features: [] });

export async function initCarte(onSelect) {
  surSelection = onSelect;
  const style = await chargerStyle();
  carte = new maplibregl.Map({
    container: "carte", style, center: [5.35, 46.08], zoom: 8.6, minZoom: 6.5, maxZoom: 18,
    attributionControl: { compact: true, customAttribution: "Données : INSEE SIRENE, API Recherche d'entreprises, INPI/BCE" },
    hash: false, dragRotate: false, pitchWithRotate: false,
  });
  carte.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  carte.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
  await new Promise((ok) => carte.on("load", ok));

  const monde = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  carte.addSource("masque", { type: "geojson", data: { type: "Feature", geometry: { type: "Polygon", coordinates: [monde, ...AIN.geometry.coordinates] } } });
  carte.addLayer({ id: "masque", type: "fill", source: "masque", paint: { "fill-color": "#070b14", "fill-opacity": 0.5 } });
  carte.addSource("ain", { type: "geojson", data: AIN });
  carte.addLayer({ id: "ain-halo", type: "line", source: "ain", paint: { "line-color": "#5ec2b7", "line-width": 9, "line-opacity": 0.12, "line-blur": 6 } });
  carte.addLayer({ id: "ain-ligne", type: "line", source: "ain", paint: { "line-color": "#5ec2b7", "line-width": 1.6, "line-opacity": 0.85 } });

  carte.addSource("chaleur", { type: "geojson", data: vide() });
  carte.addLayer({
    id: "chaleur", type: "heatmap", source: "chaleur", layout: { visibility: "none" },
    paint: {
      "heatmap-weight": ["get", "w"],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 14, 2.4],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 7, 9, 11, 18, 15, 34],
      "heatmap-opacity": 0.85,
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"],
        0, "rgba(76,141,214,0)", 0.15, "rgba(76,141,214,0.55)", 0.35, "#5ec2b7", 0.6, "#a9d46f", 0.8, "#f2c14e", 1, "#ef5f6b"],
    },
  });

  carte.addSource("pts", { type: "geojson", data: vide(), cluster: true, clusterRadius: 44, clusterMaxZoom: 13 });
  carte.addLayer({
    id: "grappes", type: "circle", source: "pts", filter: ["has", "point_count"],
    paint: {
      "circle-color": ["step", ["get", "point_count"], "rgba(76,141,214,0.78)", 50, "rgba(94,194,183,0.8)", 500, "rgba(242,193,78,0.82)"],
      "circle-radius": ["step", ["get", "point_count"], 15, 50, 20, 500, 27, 5000, 34],
      "circle-stroke-color": "rgba(230,235,244,0.25)", "circle-stroke-width": 5, "circle-stroke-opacity": 0.35,
    },
  });
  carte.addLayer({
    id: "grappes-nb", type: "symbol", source: "pts", filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true },
    paint: { "text-color": "#0b1220" },
  });
  const couleur = ["match", ["get", "g"], ...GROUPES.flatMap((g, k) => [k, g.couleur]), GROUPES[0].couleur];
  const rayon = (base) => ["interpolate", ["linear"], ["zoom"], 8, ["*", base, 0.7], 14, ["*", base, 1.6]];
  const taille = ["interpolate", ["linear"], ["get", "r"], -1, 2.6, 1, 2.6, 2, 3.4, 4, 4.2, 6, 5.4, 9, 7, 11, 8.6, 15, 12];
  carte.addLayer({
    id: "points", type: "circle", source: "pts", filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": couleur,
      "circle-radius": rayon(taille),
      "circle-opacity": ["case", ["==", ["get", "a"], 1], 0.18, 0.9],
      "circle-stroke-color": couleur,
      "circle-stroke-width": ["case", ["==", ["get", "a"], 1], 1.4, 0.6],
      "circle-stroke-opacity": 0.95,
    },
  });
  carte.addSource("suivis", { type: "geojson", data: vide() });
  carte.addLayer({
    id: "suivis", type: "circle", source: "suivis",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 6, 14, 13],
      "circle-color": "rgba(0,0,0,0)", "circle-stroke-width": 2.6, "circle-stroke-color": ["get", "couleur"],
    },
  });
  carte.addSource("sel", { type: "geojson", data: vide() });
  carte.addLayer({
    id: "sel", type: "circle", source: "sel",
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 11, 14, 20], "circle-color": "rgba(255,255,255,0.08)", "circle-stroke-width": 2, "circle-stroke-color": "#ffffff" },
  });

  carte.on("click", "grappes", async (e) => {
    const f = e.features[0];
    const z = await carte.getSource("pts").getClusterExpansionZoom(f.properties.cluster_id);
    carte.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.2, 16) });
  });
  carte.on("click", (e) => {
    const fs = carte.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers: ["points", "suivis"] });
    const ids = [...new Set(fs.map((f) => f.properties.i))];
    masquerChoix();
    if (ids.length === 1) surSelection(ids[0]);
    else if (ids.length > 1) proposerChoix(ids, e.point);
  });
  for (const l of ["grappes", "points", "suivis"]) {
    carte.on("mouseenter", l, () => (carte.getCanvas().style.cursor = "pointer"));
    carte.on("mouseleave", l, () => (carte.getCanvas().style.cursor = ""));
  }
  carte.on("movestart", masquerChoix);
  legende();
  return carte;
}

function proposerChoix(ids, point) {
  const box = document.getElementById("choix-multiple");
  ids.sort((a, b) => (TRANCHES[D.tr[b]]?.min ?? -1) - (TRANCHES[D.tr[a]]?.min ?? -1));
  const approx = ids.every((i) => D.ap[i]);
  box.innerHTML = `<p>${ids.length} établissements à cet endroit${approx ? " (position approximative : centre de la commune)" : ""}</p>` +
    ids.slice(0, 80).map((i) => `<button data-i="${i}"><span class="pastille" style="background:${couleurTranche(D.tr[i])}"></span>${echapper(D.enseigne[i] || nomEtab(i))}</button>`).join("") +
    (ids.length > 80 ? `<p>… et ${ids.length - 80} autres : zoomez ou filtrez.</p>` : "");
  const zone = document.querySelector(".carte-zone").getBoundingClientRect();
  box.style.left = `${Math.min(point.x + 10, zone.width - 340)}px`;
  box.style.top = `${Math.min(point.y + 10, zone.height - 330)}px`;
  box.hidden = false;
  box.onclick = (e) => {
    const b = e.target.closest("button[data-i]");
    if (b) { masquerChoix(); surSelection(+b.dataset.i); }
  };
}
const masquerChoix = () => (document.getElementById("choix-multiple").hidden = true);

const pointGeo = (i, props) => ({ type: "Feature", geometry: { type: "Point", coordinates: [D.lon[i], D.lat[i]] }, properties: props });

export function majPoints(indices) {
  derniers = indices;
  carte.getSource("pts").setData({
    type: "FeatureCollection",
    features: indices.map((i) => pointGeo(i, { i, g: D.groupe[i], r: D.tr[i] ? ["NN", "00", "01", "02", "03", "11", "12", "21", "22", "31", "32", "41", "42", "51", "52", "53"].indexOf(D.tr[i]) : -1, a: D.ap[i] })),
  });
  if (mode !== "points") majChaleur();
}

function majChaleur() {
  const eff = mode === "effectifs";
  const feats = [];
  for (const i of derniers) {
    const w = eff ? TRANCHES[D.tr[i]]?.min || 0 : 1;
    if (w > 0) feats.push(pointGeo(i, { w: eff ? Math.sqrt(w) / 10 : 1 }));
  }
  carte.getSource("chaleur").setData({ type: "FeatureCollection", features: feats });
}

export function majSuivis(indicesFiltres) {
  const visibles = indicesFiltres ? new Set(indicesFiltres) : null;
  const feats = [];
  for (const [siret, s] of Object.entries(tousSuivis())) {
    if (!s.statut) continue;
    const i = D.indexSiret.get(siret);
    if (i == null || (visibles && !visibles.has(i))) continue;
    feats.push(pointGeo(i, { i, couleur: statutParId[s.statut]?.couleur || "#fff" }));
  }
  carte.getSource("suivis").setData({ type: "FeatureCollection", features: feats });
}

export function modeAffichage(m) {
  mode = m;
  const points = m === "points";
  for (const l of ["grappes", "grappes-nb", "points"]) carte.setLayoutProperty(l, "visibility", points ? "visible" : "none");
  carte.setLayoutProperty("chaleur", "visibility", points ? "none" : "visible");
  if (!points) majChaleur();
  legende();
}

export function selectionner(i) {
  carte.getSource("sel").setData(i == null ? vide() : { type: "FeatureCollection", features: [pointGeo(i, {})] });
}

export function voler(i) {
  carte.flyTo({ center: [D.lon[i], D.lat[i]], zoom: Math.max(carte.getZoom(), 15), speed: 1.4, padding: decalage() });
}

export function cadrer(indices) {
  if (!indices.length) return;
  let w = 180, s = 90, e = -180, n = -90;
  for (const i of indices) { w = Math.min(w, D.lon[i]); e = Math.max(e, D.lon[i]); s = Math.min(s, D.lat[i]); n = Math.max(n, D.lat[i]); }
  carte.fitBounds([[w, s], [e, n]], { padding: { ...decalage(), top: 60, bottom: 60 }, maxZoom: 14.5, duration: 900 });
}

function decalage() {
  const large = window.innerWidth > 1180;
  const etroit = window.innerWidth <= 820;
  return { left: large ? 330 : 20, right: etroit ? 20 : 410, top: 20, bottom: etroit ? window.innerHeight * 0.46 : 20 };
}

export function dansVue(indices) {
  const b = carte.getBounds();
  const w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
  return indices.filter((i) => D.lon[i] >= w && D.lon[i] <= e && D.lat[i] >= s && D.lat[i] <= n);
}

function legende() {
  const el = document.getElementById("legende");
  if (mode === "points") {
    el.innerHTML = `<div class="l-titre">Effectif de l'établissement (tranche SIRENE)</div>` +
      GROUPES.map((g) => `<div class="l-ligne"><span class="pastille" style="background:${g.couleur}"></span>${g.lib}</div>`).join("") +
      `<div class="l-ligne"><span class="l-creux"></span>Cercle creux : position approximative (centre de la commune)</div>`;
  } else {
    el.innerHTML = `<div class="l-titre">${mode === "densite" ? "Densité d'établissements" : "Effectifs (borne basse de la tranche)"}</div>
      <div class="l-degrade"></div><div class="l-ligne" style="justify-content:space-between"><span>faible</span><span>forte</span></div>`;
  }
}

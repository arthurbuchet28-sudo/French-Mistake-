"""JEU DE TEST UNIQUEMENT — fichiers au format du stock SIRENE pour une commune, reconstruits depuis
la copie publique de SIRENE V3 publiée par Opendatasoft (public.opendatasoft.com,
jeu « economicref-france-sirene-v3 »).

Sert à tester les étapes 2 à 5 quand le stock officiel (3 Go, data.gouv.fr) n'est pas téléchargeable
depuis l'environnement de développement. Le vrai pipeline, lui, lit uniquement les fichiers INSEE.
Écarts assumés de ce jeu de test :
- les tranches arrivent en libellés et sont reconverties en codes INSEE ;
- les coordonnées WGS84 de la copie sont reconverties en Lambert 93 pour imiter le stock ;
- le centre des communes est calculé depuis les contours france-geojson.
Les sorties sont marquées « jeu_de_test ».

Usage : PROSPECTION_DONNEES=tests/.tmp/donnees python tests/construire_jeu_test.py 01053 contours_communes.geojson
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))

import pyarrow as pa  # noqa: E402
import pyarrow.parquet as pq  # noqa: E402
from pyproj import Transformer  # noqa: E402

from commun import BRUT, configurer_journal, ecrire_json, lire_json, log, maintenant, requete_json  # noqa: E402
from etape2_filtrer import COLONNES_ETAB, COLONNES_UL  # noqa: E402

URL = "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/economicref-france-sirene-v3/exports/json"
LIB = Path(__file__).resolve().parent.parent / "pipeline" / "libelles"


def centre_polygone(coords):
    anneau = coords[0]
    a = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(anneau, anneau[1:]):
        f = x0 * y1 - x1 * y0
        a += f
        cx += (x0 + x1) * f
        cy += (y0 + y1) * f
    a *= 0.5
    return [cx / (6 * a), cy / (6 * a)]


def main(commune: str, contours: str | None) -> None:
    configurer_journal()
    cache = BRUT.parent / f"ods_{commune}.json"
    lignes = lire_json(cache)
    if lignes is None:
        log.info("Téléchargement de la copie SIRENE (Opendatasoft) pour %s…", commune)
        lignes = requete_json(URL, {"where": f'codecommuneetablissement="{commune}" and etatadministratifetablissement="Actif"'},
                              essais=10, timeout=300)
        ecrire_json(cache, lignes, compact=True)
    tranches = {v: k for k, v in json.loads((LIB / "tranches-effectifs.json").read_text(encoding="utf-8")).items()}
    tranches.update({"Etablissement non employeur": "NN", "Unité non employeuse": "NN", "0 salarié": "00"})
    oui_non = {"oui": "true", "non": "false", "Oui": "O", "Non": "N"}
    etat = {"Actif": "A", "Active": "A", "Fermé": "F", "Cessée": "C"}
    vers_l93 = Transformer.from_crs("EPSG:4326", "EPSG:2154", always_xy=True)

    def convertir(r: dict, colonnes: list[str]) -> dict:
        out = {}
        for c in colonnes:
            v = r.get(c.lower())
            if c.startswith("tranche") and v is not None:
                v = tranches.get(v, v)
            elif c.startswith("etatAdministratif"):
                v = etat.get(v, v)
            elif c == "etablissementSiege" or c.startswith("caractereEmployeur"):
                v = oui_non.get(v, v)
            out[c] = None if v is None else str(v)
        return out

    ul, et = {}, []
    for r in lignes:
        e = convertir(r, COLONNES_ETAB)
        g = r.get("geolocetablissement")
        if g and r.get("statutdiffusionetablissement") != "P":
            x, y = vers_l93.transform(g["lon"], g["lat"])
            e["coordonneeLambertAbscisseEtablissement"], e["coordonneeLambertOrdonneeEtablissement"] = f"{x:.1f}", f"{y:.1f}"
        else:
            e["coordonneeLambertAbscisseEtablissement"] = e["coordonneeLambertOrdonneeEtablissement"] = "[ND]"
        et.append(e)
        ul[r["siren"]] = convertir(r, COLONNES_UL)
    pq.write_table(pa.Table.from_pylist(list(ul.values())), BRUT / "TEST_stock_unites_legales.parquet")
    pq.write_table(pa.Table.from_pylist(et), BRUT / "TEST_stock_etablissements.parquet")

    communes = []
    if contours:
        for f in json.load(open(contours, encoding="utf-8"))["features"]:
            g = f["geometry"]
            poly = g["coordinates"] if g["type"] == "Polygon" else max(g["coordinates"], key=lambda p: len(p[0]))
            communes.append({"code": f["properties"]["code"], "nom": f["properties"]["nom"],
                             "centre": {"type": "Point", "coordinates": centre_polygone(poly)}})
    ecrire_json(BRUT / "communes_01.json", communes)
    for n in ("codes-NAF.json", "sections-codes-NAF.json", "tranches-effectifs.json", "natures-juridiques.json"):
        (BRUT / n).write_bytes((LIB / n).read_bytes())
    maj = max((r.get("datederniertraitementetablissement") or "") for r in lignes)[:10]
    titre = f"JEU DE TEST : copie SIRENE V3 Opendatasoft (traitements jusqu'au {maj})"
    ecrire_json(BRUT / "sources.json", {
        "jeu_de_test": True,
        "sirene_unites_legales": {"titre": titre, "fichier": "TEST_stock_unites_legales.parquet", "modifie": maj},
        "sirene_etablissements": {"titre": titre, "fichier": "TEST_stock_etablissements.parquet", "modifie": maj},
        "communes": {"titre": "TEST : centres calculés depuis les contours france-geojson", "modifie": maintenant()},
    })
    log.info("Jeu de test : %d unités légales, %d établissements actifs", len(ul), len(et))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)

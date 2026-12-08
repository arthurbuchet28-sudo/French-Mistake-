"""Étape 1 — Téléchargement des sources officielles.

- Base SIRENE (INSEE, data.gouv.fr) : fichiers stock Unités légales et Établissements, format Parquet.
  Les adresses des fichiers du mois sont lues dans l'API de data.gouv.fr (jamais codées en dur).
- Fichier de géolocalisation SIRENE : téléchargé seulement si le stock Établissements
  ne contient pas les coordonnées Lambert.
- Communes de l'Ain (API Découpage administratif, geo.api.gouv.fr) : nom et centre officiel.
- Libellés NAF / tranches / catégories juridiques.
"""
from __future__ import annotations

import re

from commun import BRUT, DEPARTEMENT, ErreurDefinitive, ecrire_json, lire_json, log, maintenant, requete_json, telecharger

DATASET_SIRENE = "5b7ffc618b4c4169d30727e0"  # « Base Sirene des entreprises et de leurs établissements »
DATASET_GEOLOC = "geolocalisation-des-etablissements-du-repertoire-sirene-pour-les-etudes-statistiques"
URL_DATASET = "https://www.data.gouv.fr/api/1/datasets/{}/"
URL_COMMUNES = "https://geo.api.gouv.fr/communes"
URL_LIBELLES = "https://raw.githubusercontent.com/annuaire-entreprises-data-gouv-fr/search-api/main/app/labels/{}"
FICHIERS_LIBELLES = ["codes-NAF.json", "sections-codes-NAF.json", "tranches-effectifs.json", "natures-juridiques.json"]

META = BRUT / "sources.json"


def _ressource(dataset: str, motif: str, exclure: tuple[str, ...] = ()) -> dict:
    data = requete_json(URL_DATASET.format(dataset))
    candidats = []
    for r in data["resources"]:
        titre = r.get("title", "")
        if (r.get("format") or "").lower() != "parquet":
            continue
        if not re.search(motif, titre, re.I) or any(x.lower() in titre.lower() for x in exclure):
            continue
        candidats.append(r)
    if not candidats:
        raise RuntimeError(f"Aucune ressource Parquet « {motif} » dans le jeu {dataset}")
    candidats.sort(key=lambda r: r.get("last_modified") or "", reverse=True)
    r = candidats[0]
    return {
        "titre": r["title"],
        "url": r["url"],
        "taille": r.get("filesize"),
        "modifie": r.get("last_modified"),
        "jeu": data.get("title"),
        "page": data.get("page"),
        "licence": data.get("license"),
    }


def _telecharger_ressource(cle: str, res: dict, meta: dict) -> None:
    nom = res["url"].rstrip("/").split("/")[-1]
    dest = BRUT / nom
    ancien = meta.get(cle)
    if ancien and ancien.get("fichier") and ancien["fichier"] != nom:
        vieux = BRUT / ancien["fichier"]
        if vieux.exists():
            log.info("Nouvelle version disponible, suppression de l'ancienne : %s", vieux.name)
            vieux.unlink()
    log.info("%s — %s", cle, res["titre"])
    telecharger(res["url"], dest, res.get("taille"))
    res["fichier"] = nom
    meta[cle] = res
    ecrire_json(META, meta)


def colonnes_parquet(chemin) -> list[str]:
    import pyarrow.parquet as pq

    return pq.ParquetFile(chemin).schema_arrow.names


def executer(forcer_libelles: bool = False) -> dict:
    meta = lire_json(META, {})

    # 1. SIRENE
    ul = _ressource(DATASET_SIRENE, r"StockUniteLegale\b", exclure=("Historique",))
    et = _ressource(DATASET_SIRENE, r"StockEtablissement\b", exclure=("Historique", "LiensSuccession"))
    _telecharger_ressource("sirene_unites_legales", ul, meta)
    _telecharger_ressource("sirene_etablissements", et, meta)

    # 2. Géolocalisation : intégrée au stock depuis 2024 ; sinon fichier séparé.
    cols = colonnes_parquet(BRUT / meta["sirene_etablissements"]["fichier"])
    if "coordonneeLambertAbscisseEtablissement" in cols:
        log.info("Coordonnées Lambert présentes dans le stock Établissements : pas de fichier de géolocalisation à télécharger.")
        meta.pop("sirene_geolocalisation", None)
    else:
        geo = _ressource(DATASET_GEOLOC, r"parquet|g[ée]olocalisation")
        _telecharger_ressource("sirene_geolocalisation", geo, meta)

    # 3. Communes de l'Ain (nom + centre officiels)
    try:
        communes = requete_json(URL_COMMUNES, params={
            "codeDepartement": DEPARTEMENT, "fields": "nom,code,centre,codesPostaux,population", "format": "json",
        })
        ecrire_json(BRUT / "communes_01.json", communes)
        meta["communes"] = {
            "titre": "API Découpage administratif (geo.api.gouv.fr), communes de l'Ain",
            "url": URL_COMMUNES, "modifie": maintenant(), "nombre": len(communes),
        }
        log.info("Communes de l'Ain : %d", len(communes))
    except (RuntimeError, ErreurDefinitive) as e:
        if not (BRUT / "communes_01.json").exists():
            raise RuntimeError(f"Impossible de récupérer les communes de l'Ain : {e}") from e
        log.warning("Communes : API injoignable, on garde la copie du %s", meta.get("communes", {}).get("modifie"))

    # 4. Libellés (copie locale de secours dans pipeline/libelles)
    from pathlib import Path

    secours = Path(__file__).parent / "libelles"
    for nom in FICHIERS_LIBELLES:
        dest = BRUT / nom
        if dest.exists() and not forcer_libelles:
            continue
        try:
            import requests

            r = requests.get(URL_LIBELLES.format(nom), timeout=30)
            r.raise_for_status()
            r.json()
            dest.write_bytes(r.content)
        except Exception:
            dest.write_bytes((secours / nom).read_bytes())
    meta["libelles"] = {"titre": "Libellés NAF, tranches et catégories juridiques (Annuaire des Entreprises, licence MIT)"}
    meta["telechargement"] = maintenant()
    ecrire_json(META, meta)
    return meta


if __name__ == "__main__":
    from commun import configurer_journal

    configurer_journal()
    executer()

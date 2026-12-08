"""Étape 2 — Filtre SIRENE : établissements actifs situés dans l'Ain, dont l'unité légale est active.

Règles de diffusion (INSEE, statut de diffusion « P » = diffusion partielle) :
- établissement en diffusion partielle : adresse détaillée et coordonnées non diffusées. Il est placé
  au centre officiel de sa commune et marqué « position approximative » ;
- personne physique (entrepreneur individuel, catégorie juridique 1000) en diffusion partielle :
  nom, prénoms, pseudonyme, enseigne et nom commercial non diffusés ;
- toute valeur « [ND] » présente dans les fichiers est traitée comme non diffusible.
Aucune valeur n'est reconstituée, devinée ou complétée.
"""
from __future__ import annotations

import re
import unicodedata

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq

from commun import BRUT, DEPARTEMENT, INTER, ecrire_json, lire_json, log

ND = "[ND]"
# Emprise large du département de l'Ain (contrôle de cohérence des coordonnées)
BBOX_AIN = (4.70, 45.55, 6.20, 46.55)

COLONNES_ETAB = [
    "siret", "siren", "nic", "statutDiffusionEtablissement", "dateCreationEtablissement",
    "trancheEffectifsEtablissement", "anneeEffectifsEtablissement", "etablissementSiege",
    "complementAdresseEtablissement", "numeroVoieEtablissement", "indiceRepetitionEtablissement",
    "typeVoieEtablissement", "libelleVoieEtablissement", "distributionSpecialeEtablissement",
    "codePostalEtablissement", "libelleCommuneEtablissement", "codeCommuneEtablissement",
    "codeCedexEtablissement", "libelleCedexEtablissement",
    "coordonneeLambertAbscisseEtablissement", "coordonneeLambertOrdonneeEtablissement",
    "etatAdministratifEtablissement", "enseigne1Etablissement", "enseigne2Etablissement",
    "enseigne3Etablissement", "denominationUsuelleEtablissement", "activitePrincipaleEtablissement",
    "nomenclatureActivitePrincipaleEtablissement", "caractereEmployeurEtablissement",
]
COLONNES_UL = [
    "siren", "statutDiffusionUniteLegale", "dateCreationUniteLegale", "sigleUniteLegale",
    "prenom1UniteLegale", "prenomUsuelUniteLegale", "pseudonymeUniteLegale",
    "trancheEffectifsUniteLegale", "anneeEffectifsUniteLegale", "categorieEntreprise",
    "anneeCategorieEntreprise", "etatAdministratifUniteLegale", "nomUniteLegale", "nomUsageUniteLegale",
    "denominationUniteLegale", "denominationUsuelle1UniteLegale", "categorieJuridiqueUniteLegale",
    "activitePrincipaleUniteLegale", "nomenclatureActivitePrincipaleUniteLegale", "nicSiegeUniteLegale",
    "economieSocialeSolidaireUniteLegale", "caractereEmployeurUniteLegale",
]


def _select(colonnes_dispo: list[str], voulues: list[str]) -> str:
    morceaux = []
    for c in voulues:
        if c in colonnes_dispo:
            morceaux.append(f'CAST("{c}" AS VARCHAR) AS "{c}"')
        else:
            morceaux.append(f'NULL::VARCHAR AS "{c}"')
    return ", ".join(morceaux)


def _v(x):
    """Valeur propre : None pour vide ou non diffusible."""
    if x is None:
        return None
    x = str(x).strip()
    if not x or x == ND or x.lower() == "nan":
        return None
    return x


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().upper()
    return re.sub(r"[^A-Z0-9]+", " ", s).strip()


def _annee(x):
    x = _v(x)
    if not x:
        return None
    m = re.match(r"(\d{4})", x)
    return int(m.group(1)) if m else None


def charger_communes() -> tuple[dict, dict]:
    communes = lire_json(BRUT / "communes_01.json", [])
    par_code, par_nom = {}, {}
    for c in communes:
        centre = (c.get("centre") or {}).get("coordinates")
        info = {"code": c["code"], "nom": c["nom"], "centre": centre}
        par_code[c["code"]] = info
        par_nom[_norm(c["nom"])] = info
    return par_code, par_nom


def executer(commune: str | None = None) -> dict:
    meta = lire_json(BRUT / "sources.json", {})
    f_et = BRUT / meta["sirene_etablissements"]["fichier"]
    f_ul = BRUT / meta["sirene_unites_legales"]["fichier"]
    con = duckdb.connect()
    con.execute("SET preserve_insertion_order=false")

    cols_et = pq.ParquetFile(f_et).schema_arrow.names
    cols_ul = pq.ParquetFile(f_ul).schema_arrow.names
    manquantes = [c for c in ("siret", "siren", "codeCommuneEtablissement", "etatAdministratifEtablissement") if c not in cols_et]
    if manquantes:
        raise RuntimeError(f"Colonnes attendues absentes du stock Établissements : {manquantes}")

    filtre = f"\"codeCommuneEtablissement\" = '{commune}'" if commune else f"\"codeCommuneEtablissement\" LIKE '{DEPARTEMENT}%'"
    log.info("Lecture du stock Établissements (%s)…", "commune " + commune if commune else "département " + DEPARTEMENT)
    con.execute(f"""
        CREATE TABLE etab AS
        SELECT {_select(cols_et, COLONNES_ETAB)}
        FROM read_parquet('{f_et.as_posix()}')
        WHERE {filtre} AND "etatAdministratifEtablissement" = 'A'
    """)
    n_etab_brut = con.execute("SELECT count(*) FROM etab").fetchone()[0]
    log.info("Établissements actifs trouvés : %d", n_etab_brut)

    log.info("Lecture du stock Unités légales…")
    con.execute(f"""
        CREATE TABLE ul AS
        SELECT {_select(cols_ul, COLONNES_UL)}
        FROM read_parquet('{f_ul.as_posix()}')
        WHERE "siren" IN (SELECT DISTINCT siren FROM etab)
          AND "etatAdministratifUniteLegale" = 'A'
    """)
    con.execute("DELETE FROM etab WHERE siren NOT IN (SELECT siren FROM ul)")
    n_etab = con.execute("SELECT count(*) FROM etab").fetchone()[0]
    n_ul = con.execute("SELECT count(*) FROM ul").fetchone()[0]
    log.info("Après exclusion des unités légales cessées : %d établissements, %d entreprises", n_etab, n_ul)

    # Géolocalisation séparée si le stock n'a pas les coordonnées
    geo_par_siret = {}
    if "coordonneeLambertAbscisseEtablissement" not in cols_et and meta.get("sirene_geolocalisation"):
        f_geo = BRUT / meta["sirene_geolocalisation"]["fichier"]
        cols_geo = pq.ParquetFile(f_geo).schema_arrow.names
        if {"x_longitude", "y_latitude"} <= set(cols_geo):
            q = "SELECT siret, x_longitude::DOUBLE, y_latitude::DOUBLE, 'wgs84' FROM read_parquet(?) WHERE siret IN (SELECT siret FROM etab)"
        else:
            q = "SELECT siret, TRY_CAST(x AS DOUBLE), TRY_CAST(y AS DOUBLE), 'lambert' FROM read_parquet(?) WHERE siret IN (SELECT siret FROM etab)"
        for siret, x, y, sys in con.execute(q, [f_geo.as_posix()]).fetchall():
            geo_par_siret[siret] = (x, y, sys)

    ul_rows = _lignes(con, "SELECT * FROM ul")
    et_rows = _lignes(con, "SELECT * FROM etab ORDER BY siret")

    from pyproj import Transformer

    l93 = Transformer.from_crs("EPSG:2154", "EPSG:4326", always_xy=True)
    communes, communes_nom = charger_communes()

    # ---- Unités légales
    ul_out = []
    personne_physique = {}
    for r in ul_rows:
        partiel = (_v(r["statutDiffusionUniteLegale"]) or "O") == "P"
        cj = _v(r["categorieJuridiqueUniteLegale"])
        pp = cj == "1000"
        personne_physique[r["siren"]] = (pp, partiel)
        denomination = _v(r["denominationUniteLegale"])
        if denomination:
            nom = denomination
        elif pp and partiel:
            nom = None  # identité non diffusible
        else:
            prenom = _v(r["prenomUsuelUniteLegale"]) or _v(r["prenom1UniteLegale"])
            nom_famille = _v(r["nomUsageUniteLegale"]) or _v(r["nomUniteLegale"])
            nom = " ".join(x for x in (prenom, nom_famille) if x) or None
        ul_out.append({
            "siren": r["siren"],
            "diffusion_partielle": partiel,
            "nom": nom,
            "sigle": None if (pp and partiel) else _v(r["sigleUniteLegale"]),
            "denomination_usuelle": None if (pp and partiel) else _v(r["denominationUsuelle1UniteLegale"]),
            "categorie_juridique": cj,
            "personne_physique": pp,
            "categorie_entreprise": _v(r["categorieEntreprise"]),
            "annee_categorie": _annee(r["anneeCategorieEntreprise"]),
            "tranche": _v(r["trancheEffectifsUniteLegale"]),
            "annee_tranche": _annee(r["anneeEffectifsUniteLegale"]),
            "date_creation": _v(r["dateCreationUniteLegale"]),
            "naf": _v(r["activitePrincipaleUniteLegale"]),
            "nomenclature_naf": _v(r["nomenclatureActivitePrincipaleUniteLegale"]),
            "nic_siege": _v(r["nicSiegeUniteLegale"]),
            "ess": _v(r["economieSocialeSolidaireUniteLegale"]),
            "employeur": _v(r["caractereEmployeurUniteLegale"]),
        })

    # ---- Établissements
    et_out = []
    stats = {"exacte": 0, "commune": 0, "sans_position": 0}
    for r in et_rows:
        pp, ul_partiel = personne_physique.get(r["siren"], (False, False))
        partiel = (_v(r["statutDiffusionEtablissement"]) or "O") == "P"
        code_commune = _v(r["codeCommuneEtablissement"])
        nom_commune = _v(r["libelleCommuneEtablissement"])
        lon = lat = None
        raison = None
        if partiel:
            raison = "adresse non diffusible (diffusion partielle)"
        else:
            if r["siret"] in geo_par_siret:
                x, y, sys = geo_par_siret[r["siret"]]
            else:
                x = _to_float(r["coordonneeLambertAbscisseEtablissement"])
                y = _to_float(r["coordonneeLambertOrdonneeEtablissement"])
                sys = "lambert"
            if x is not None and y is not None:
                lon, lat = l93.transform(x, y) if sys == "lambert" else (x, y)
                if not (BBOX_AIN[0] <= lon <= BBOX_AIN[2] and BBOX_AIN[1] <= lat <= BBOX_AIN[3]):
                    lon = lat = None
                    raison = "coordonnées SIRENE hors du département"
            else:
                raison = "établissement non géolocalisé dans SIRENE"
        position = "exacte"
        if lon is None:
            c = communes.get(code_commune) or communes_nom.get(_norm(nom_commune or ""))
            if c and c["centre"]:
                lon, lat = c["centre"]
                position = "commune"
                stats["commune"] += 1
            else:
                position = None
                stats["sans_position"] += 1
        else:
            stats["exacte"] += 1

        masque_nom = pp and (partiel or ul_partiel)
        enseignes = [] if masque_nom else [e for e in (_v(r["enseigne1Etablissement"]), _v(r["enseigne2Etablissement"]), _v(r["enseigne3Etablissement"])) if e]
        adresse = None
        if not partiel:
            voie = " ".join(x for x in (
                _v(r["numeroVoieEtablissement"]), _v(r["indiceRepetitionEtablissement"]),
                _v(r["typeVoieEtablissement"]), _v(r["libelleVoieEtablissement"])) if x)
            lignes = [x for x in (_v(r["complementAdresseEtablissement"]), voie or None, _v(r["distributionSpecialeEtablissement"])) if x]
            adresse = ", ".join(lignes) or None
        et_out.append({
            "siret": r["siret"],
            "siren": r["siren"],
            "diffusion_partielle": partiel,
            "siege": (_v(r["etablissementSiege"]) or "").lower() in ("true", "1", "o", "oui"),
            "date_creation": _v(r["dateCreationEtablissement"]),
            "tranche": _v(r["trancheEffectifsEtablissement"]),
            "annee_tranche": _annee(r["anneeEffectifsEtablissement"]),
            "adresse": adresse,
            "code_postal": None if partiel else _v(r["codePostalEtablissement"]),
            "commune_code": code_commune,
            "commune_nom": (communes.get(code_commune) or {}).get("nom") or nom_commune,
            "naf": _v(r["activitePrincipaleEtablissement"]),
            "nomenclature_naf": _v(r["nomenclatureActivitePrincipaleEtablissement"]),
            "enseigne": " / ".join(enseignes) or None,
            "denomination_usuelle": None if masque_nom else _v(r["denominationUsuelleEtablissement"]),
            "employeur": _v(r["caractereEmployeurEtablissement"]),
            "lon": round(lon, 6) if lon is not None else None,
            "lat": round(lat, 6) if lat is not None else None,
            "position": position,
            "raison_position": raison,
        })

    pq.write_table(pa.Table.from_pylist(ul_out), INTER / "unites_legales.parquet")
    pq.write_table(pa.Table.from_pylist(et_out), INTER / "etablissements.parquet")
    resume = {
        "perimetre": f"commune {commune}" if commune else f"département {DEPARTEMENT}",
        "commune": commune,
        "etablissements_actifs": n_etab,
        "entreprises_actives": n_ul,
        "positions": stats,
        "diffusion_partielle_etablissements": sum(1 for e in et_out if e["diffusion_partielle"]),
        "diffusion_partielle_entreprises": sum(1 for u in ul_out if u["diffusion_partielle"]),
    }
    ecrire_json(INTER / "etape2.json", resume)
    log.info("Positions : %d exactes, %d au centre de la commune, %d sans position", stats["exacte"], stats["commune"], stats["sans_position"])
    return resume


def _lignes(con, requete: str) -> list[dict]:
    cur = con.execute(requete)
    noms = [d[0] for d in cur.description]
    return [dict(zip(noms, r)) for r in cur.fetchall()]


def _to_float(x):
    x = _v(x)
    if x is None:
        return None
    try:
        return float(x.replace(",", "."))
    except ValueError:
        return None


if __name__ == "__main__":
    import sys

    from commun import configurer_journal

    configurer_journal()
    executer(sys.argv[1] if len(sys.argv) > 1 else None)

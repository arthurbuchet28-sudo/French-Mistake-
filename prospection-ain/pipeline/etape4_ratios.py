"""Étape 4 — Ratios financiers INPI / BCE (data.economie.gouv.fr, jeu « ratios_inpi_bce »).

Licence Ouverte 2.0. Champs utilisés : siren, date_cloture_exercice, chiffre_d_affaires,
resultat_net, type_bilan (C = comptes sociaux complets, S = simplifiés, K = consolidés),
confidentiality. Sert à compléter le CA quand l'API n'en donne pas (ou un exercice plus récent),
et à afficher le CA consolidé (bilan K) des sociétés mères.

Quota de l'API Explore (Opendatasoft) constaté en décembre 2026 : 50 000 appels par jour et par
utilisateur anonyme (en-têtes X-RateLimit-*). On interroge 100 SIREN par appel, 2 appels/s max.
Cache disque : donnees/cache/ratios/<3 chiffres>/<siren>.json (liste, éventuellement vide).
"""
from __future__ import annotations

import pyarrow.parquet as pq
from tqdm import tqdm

from commun import CACHE, INTER, ErreurDefinitive, Limiteur, ecrire_json, lire_json, log, maintenant, requete_json
from etape3_api import est_commissaire, lire_cache as lire_api

URL = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/ratios_inpi_bce/exports/json"
DOSSIER = CACHE / "ratios"
CHAMPS = "siren,date_cloture_exercice,chiffre_d_affaires,resultat_net,type_bilan,confidentiality"
PAQUET = 100


def chemin_cache(siren: str):
    return DOSSIER / siren[:3] / f"{siren}.json"


def lire_cache(siren: str):
    return lire_json(chemin_cache(siren))


def executer(max_age_jours: int | None = None) -> dict:
    from datetime import datetime, timezone

    ul = pq.read_table(INTER / "unites_legales.parquet", columns=["siren"]).to_pylist()
    cibles = {u["siren"] for u in ul}
    for s in list(cibles):
        for d in (lire_api(s) or {}).get("dirigeants_personnes_morales") or []:
            if d.get("siren") and not est_commissaire(d.get("qualite")):
                cibles.add(d["siren"])

    def a_jour(s):
        c = chemin_cache(s)
        if not c.exists():
            return False
        return max_age_jours is None or (datetime.now(timezone.utc).timestamp() - c.stat().st_mtime) < max_age_jours * 86400

    a_faire = sorted(s for s in cibles if not a_jour(s))
    log.info("Ratios INPI/BCE : %d SIREN, %d à interroger", len(cibles), len(a_faire))
    limiteur = Limiteur(2.0)
    erreurs = 0
    avec_donnees = 0
    for i in tqdm(range(0, len(a_faire), PAQUET), desc="Ratios INPI/BCE", unit="paquet"):
        paquet = a_faire[i:i + PAQUET]
        where = "siren in (" + ",".join(f'"{s}"' for s in paquet) + ")"
        try:
            lignes = requete_json(URL, {"where": where, "select": CHAMPS}, limiteur, timeout=90)
        except (RuntimeError, ErreurDefinitive) as e:
            erreurs += len(paquet)
            log.debug("Paquet ratios non interrogé : %s", e)
            continue
        par_siren = {s: [] for s in paquet}
        for l in lignes:
            if l.get("siren") in par_siren:
                par_siren[l["siren"]].append(l)
        horodatage = maintenant()
        for s, recs in par_siren.items():
            recs.sort(key=lambda r: (r.get("date_cloture_exercice") or "", r.get("type_bilan") or ""))
            ecrire_json(chemin_cache(s), {"siren": s, "_interroge_le": horodatage, "exercices": recs})
            avec_donnees += bool(recs)
    rapport = {"cibles": len(cibles), "interroges": len(a_faire) - erreurs, "avec_exercices": avec_donnees,
               "erreurs_a_retenter": erreurs, "fin": maintenant()}
    ecrire_json(INTER / "etape4.json", rapport)
    if erreurs:
        log.warning("%d SIREN non interrogés (réseau) : relancez, seuls eux seront redemandés.", erreurs)
    return rapport


if __name__ == "__main__":
    from commun import configurer_journal

    configurer_journal()
    executer()

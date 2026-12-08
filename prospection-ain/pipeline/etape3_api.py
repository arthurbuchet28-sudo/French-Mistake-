"""Étape 3 — Enrichissement par l'API Recherche d'entreprises (recherche-entreprises.api.gouv.fr).

Ce qu'on garde de chaque réponse : finances (CA, résultat net par année), dirigeants personnes
morales (sauf commissaires aux comptes), catégorie d'entreprise, opposition à la prospection
commerciale (RNE), dates de mise à jour. Rien n'est déduit.

Respect des conditions d'utilisation (doc de l'API, décembre 2026) :
- 7 requêtes / seconde / adresse IP au maximum : on se limite par défaut à 5 ;
- réponse 429 : pause de la durée indiquée par l'en-tête Retry-After, pour tous les fils ;
- User-Agent explicite.

Cache disque : donnees/cache/api/entreprises/<3 chiffres>/<siren>.json (une réponse par SIREN).
Le script est relançable : tout SIREN déjà en cache est sauté. Un SIREN que l'API ne connaît pas
est mis en cache avec {"absent": true} pour ne pas être redemandé. Les erreurs réseau ne sont
pas mises en cache : elles seront retentées au prochain lancement.

Deux passes :
1. « par lots » : interrogation par commune (25 entreprises par requête, découpage par section
   NAF puis par tranche quand une commune dépasse 10 000 résultats, plafond de l'API) ;
2. « une par une » : chaque SIREN encore absent du cache (q=<siren>), puis les SIREN des
   sociétés mères (dirigeants personnes morales).
"""
from __future__ import annotations

import concurrent.futures as cf
import json
from datetime import datetime, timedelta, timezone

import pyarrow.parquet as pq
from tqdm import tqdm

from commun import CACHE, INTER, ErreurDefinitive, Limiteur, ecrire_json, lire_json, log, maintenant, requete_json

URL = "https://recherche-entreprises.api.gouv.fr/search"
DOSSIER = CACHE / "api"
DOSSIER_SIREN = DOSSIER / "entreprises"
ETAT_LOTS = DOSSIER / "lots_termines.json"
PLAFOND_API = 10000
PAR_PAGE = 25
SECTIONS = list("ABCDEFGHIJKLMNOPQRSTU")
TRANCHES = ["NN", "00", "01", "02", "03", "11", "12", "21", "22", "31", "32", "41", "42", "51", "52", "53"]
ORDRE_TRANCHE = {t: i for i, t in enumerate(TRANCHES)}
CHAMPS_INCLUS = "finances,dirigeants,matching_etablissements"
SEUIL_LOTS = 200  # en dessous, la passe une par une suffit
ECHECS_MAX = 20  # échecs réseau d'affilée avant d'interrompre une passe (API indisponible)


class ApiIndisponible(Exception):
    """L'API ne répond plus : on arrête proprement, le cache déjà constitué est conservé."""


def chemin_cache(siren: str):
    return DOSSIER_SIREN / siren[:3] / f"{siren}.json"


def lire_cache(siren: str):
    return lire_json(chemin_cache(siren))


def cache_valide(siren: str, max_age_jours: int | None) -> bool:
    c = chemin_cache(siren)
    if not c.exists():
        return False
    if max_age_jours is None:
        return True
    age = datetime.now(timezone.utc).timestamp() - c.stat().st_mtime
    return age < max_age_jours * 86400


def _propre(v):
    """L'API remplace les valeurs non diffusibles par « [NON-DIFFUSIBLE] » : on les traite comme absentes."""
    if isinstance(v, str) and "NON-DIFFUSIBLE" in v.upper():
        return None
    return v


def _resume_resultat(r: dict) -> dict:
    """On ne conserve que les champs utiles et sourcés de la réponse."""
    r = {k: _propre(v) for k, v in r.items()}
    pm = []
    for d in r.get("dirigeants") or []:
        if d.get("type_dirigeant") != "personne morale":
            continue
        pm.append({
            "siren": _propre(d.get("siren")),
            "denomination": _propre(d.get("denomination")),
            "qualite": _propre(d.get("qualite")),
        })
    return {
        "siren": r.get("siren"),
        "nom_complet": r.get("nom_complet"),
        "nom_raison_sociale": r.get("nom_raison_sociale"),
        "statut_diffusion": r.get("statut_diffusion"),
        "etat_administratif": r.get("etat_administratif"),
        "categorie_entreprise": r.get("categorie_entreprise"),
        "annee_categorie_entreprise": r.get("annee_categorie_entreprise"),
        "tranche_effectif_salarie": r.get("tranche_effectif_salarie"),
        "annee_tranche_effectif_salarie": r.get("annee_tranche_effectif_salarie"),
        "nature_juridique": r.get("nature_juridique"),
        "activite_principale": r.get("activite_principale"),
        "nombre_etablissements_ouverts": r.get("nombre_etablissements_ouverts"),
        "finances": r.get("finances"),
        "dirigeants_personnes_morales": pm,
        "opposition_diffusion_commerciale": r.get("opposition_diffusion_commerciale"),
        "date_mise_a_jour_rne": r.get("date_mise_a_jour_rne"),
        "date_mise_a_jour_insee": r.get("date_mise_a_jour_insee"),
    }


def _enregistrer(r: dict, source: str) -> None:
    data = _resume_resultat(r)
    data["_interroge_le"] = maintenant()
    data["_requete"] = source
    ecrire_json(chemin_cache(data["siren"]), data)


# ---------------------------------------------------------------- passe 1 : par lots
def _params_lot(commune: str, filtres: dict, page: int) -> dict:
    p = {
        "code_commune": commune, "etat_administratif": "A", "per_page": PAR_PAGE, "page": page,
        "minimal": "true", "include": CHAMPS_INCLUS, "limite_matching_etablissements": 1,
    }
    p.update(filtres)
    return p


def _decouper(commune: str, filtres: dict, total: int):
    """Découpe une requête trop large (> plafond) en sous-requêtes."""
    if total < PLAFOND_API:
        return [filtres]
    if "section_activite_principale" not in filtres:
        return [dict(filtres, section_activite_principale=s) for s in SECTIONS]
    if "tranche_effectif_salarie" not in filtres:
        return [dict(filtres, tranche_effectif_salarie=t) for t in TRANCHES]
    log.warning("Lot %s %s toujours > %d résultats : complété par la passe une par une", commune, filtres, PLAFOND_API)
    return [dict(filtres, _tronque=True)]


def passe_lots(communes: list[str], cibles: set[str], limiteur: Limiteur, max_age_jours: int | None) -> int:
    etat = lire_json(ETAT_LOTS, {})
    if max_age_jours is not None:
        limite = (datetime.now(timezone.utc) - timedelta(days=max_age_jours)).isoformat()
        etat = {k: v for k, v in etat.items() if v >= limite}
    nouveaux = 0
    echecs_suivis = 0
    barre = tqdm(communes, desc="API par commune", unit="commune")
    for commune in barre:
        a_faire = [{}]
        while a_faire:
            filtres = a_faire.pop()
            cle = commune + json.dumps(filtres, sort_keys=True)
            if cle in etat:
                continue
            tronque = filtres.pop("_tronque", False)
            try:
                premiere = requete_json(URL, _params_lot(commune, filtres, 1), limiteur)
            except (ErreurDefinitive, RuntimeError) as e:
                log.warning("Lot ignoré %s %s : %s (complété par la passe une par une)", commune, filtres, e)
                echecs_suivis += 1
                if echecs_suivis >= 5:
                    raise ApiIndisponible("passe par lots")
                continue
            echecs_suivis = 0
            total = premiere.get("total_results", 0)
            if not tronque and total >= PLAFOND_API:
                a_faire.extend(_decouper(commune, filtres, total))
                continue
            pages = min(premiere.get("total_pages", 1), PLAFOND_API // PAR_PAGE)
            reponses = [premiere]
            complet = True
            for page in range(2, pages + 1):
                try:
                    reponses.append(requete_json(URL, _params_lot(commune, filtres, page), limiteur))
                except (ErreurDefinitive, RuntimeError) as e:
                    log.warning("Page %d du lot %s %s ignorée (%s)", page, commune, filtres, e)
                    complet = False
                    break
            for rep in reponses:
                for r in rep.get("results", []):
                    if r.get("siren") in cibles:
                        _enregistrer(r, f"lot commune={commune} {filtres}")
                        nouveaux += 1
            if complet:
                etat[cle] = datetime.now(timezone.utc).isoformat()
                ecrire_json(ETAT_LOTS, etat)
        barre.set_postfix(entreprises=nouveaux)
    return nouveaux


# ---------------------------------------------------------------- passe 2 : une par une
def interroger_siren(siren: str, limiteur: Limiteur) -> str:
    rep = requete_json(URL, {"q": siren, "per_page": 5, "minimal": "true", "include": "finances,dirigeants"}, limiteur)
    for r in rep.get("results", []):
        if r.get("siren") == siren:
            _enregistrer(r, f"q={siren}")
            return "trouve"
    ecrire_json(chemin_cache(siren), {"siren": siren, "absent": True, "_interroge_le": maintenant(),
                                      "_requete": f"q={siren}"})
    return "absent"


def passe_unitaire(sirens: list[str], limiteur: Limiteur, fils: int, libelle: str) -> dict:
    compte = {"trouve": 0, "absent": 0, "erreur": 0}
    if not sirens:
        return compte
    echecs_suivis = 0
    with cf.ThreadPoolExecutor(max_workers=fils) as ex, tqdm(total=len(sirens), desc=libelle, unit="SIREN") as barre:
        futurs = {ex.submit(interroger_siren, s, limiteur): s for s in sirens}
        for f in cf.as_completed(futurs):
            if f.cancelled():
                continue
            try:
                compte[f.result()] += 1
                echecs_suivis = 0
            except Exception as e:  # erreur réseau persistante : sera retentée au prochain lancement
                compte["erreur"] += 1
                echecs_suivis += 1
                log.debug("SIREN %s non interrogé : %s", futurs[f], e)
                if echecs_suivis >= ECHECS_MAX:
                    log.error("L'API ne répond plus (%d échecs d'affilée) : arrêt de cette passe. "
                              "Relancez la même commande plus tard, le travail déjà fait est conservé.", echecs_suivis)
                    for autre in futurs:
                        autre.cancel()
                    compte["erreur"] += sum(1 for autre in futurs if autre.cancelled())
                    compte["interrompu"] = True
                    break
            barre.update(1)
            barre.set_postfix(compte)
    return compte


def est_commissaire(qualite: str | None) -> bool:
    return bool(qualite) and "commissaire" in qualite.lower()


def executer(debit: float = 5.0, fils: int = 4, max_age_jours: int | None = None, sans_lots: bool = False,
             limite: int | None = None) -> dict:
    if debit > 7:
        raise ValueError("La documentation de l'API limite à 7 requêtes par seconde : choisissez --debit 7 au maximum.")
    ul = pq.read_table(INTER / "unites_legales.parquet", columns=["siren", "tranche", "diffusion_partielle"]).to_pylist()
    et = pq.read_table(INTER / "etablissements.parquet", columns=["siren", "commune_code"]).to_pylist()
    cibles = {u["siren"] for u in ul}
    limiteur = Limiteur(debit)

    a_faire = [s for s in cibles if not cache_valide(s, max_age_jours)]
    log.info("API Recherche d'entreprises : %d entreprises, %d déjà en cache, %d à interroger (débit max %.1f req/s)",
             len(cibles), len(cibles) - len(a_faire), len(a_faire), debit)

    rapport = {"debut": maintenant(), "cibles": len(cibles)}
    if a_faire and not sans_lots and len(a_faire) > SEUIL_LOTS:
        communes = sorted({e["commune_code"] for e in et if e["commune_code"]})
        try:
            rapport["lots_enregistres"] = passe_lots(communes, set(a_faire), limiteur, max_age_jours)
        except ApiIndisponible:
            log.error("L'API Recherche d'entreprises ne répond pas. Étape 3 interrompue : relancez plus tard "
                      "la même commande (rien n'est perdu). Les étapes suivantes utilisent ce qui est déjà en cache.")
            rapport.update(fin=maintenant(), interrompu=True)
            ecrire_json(INTER / "etape3.json", rapport)
            return rapport

    # Priorité : les plus grandes tranches d'abord (utile si le script est interrompu)
    tranche = {u["siren"]: u["tranche"] for u in ul}
    restants = sorted((s for s in cibles if not cache_valide(s, max_age_jours)),
                      key=lambda s: -ORDRE_TRANCHE.get(tranche.get(s) or "NN", 0))
    if limite:
        restants = restants[:limite]
    rapport["unitaire"] = passe_unitaire(restants, limiteur, fils, "API une par une")
    if rapport["unitaire"].get("interrompu"):
        rapport.update(fin=maintenant(), interrompu=True, meres={"trouve": 0, "absent": 0, "erreur": 0},
                       erreurs_a_retenter=rapport["unitaire"]["erreur"])
        ecrire_json(INTER / "etape3.json", rapport)
        return rapport

    # Sociétés mères (dirigeants personnes morales, hors commissaires aux comptes)
    meres = set()
    for s in cibles:
        c = lire_cache(s)
        for d in (c or {}).get("dirigeants_personnes_morales") or []:
            if d.get("siren") and not est_commissaire(d.get("qualite")) and d["siren"] != s:
                meres.add(d["siren"])
    meres_a_faire = sorted(m for m in meres if not cache_valide(m, max_age_jours))
    log.info("Sociétés mères potentielles : %d (dont %d à interroger)", len(meres), len(meres_a_faire))
    rapport["meres"] = passe_unitaire(meres_a_faire, limiteur, fils, "API sociétés mères")
    rapport["fin"] = maintenant()
    rapport["erreurs_a_retenter"] = rapport["unitaire"]["erreur"] + rapport["meres"]["erreur"]
    ecrire_json(INTER / "etape3.json", rapport)
    if rapport["erreurs_a_retenter"]:
        log.warning("%d SIREN n'ont pas pu être interrogés (réseau). Relancez la même commande : seuls eux seront redemandés.",
                    rapport["erreurs_a_retenter"])
    return rapport


if __name__ == "__main__":
    from commun import configurer_journal

    configurer_journal()
    executer()

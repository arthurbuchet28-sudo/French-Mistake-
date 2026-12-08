"""Tests des règles du pipeline (étapes 2 et 5) sur un mini-fichier au format SIRENE.

Les lignes ci-dessous sont des cas d'école fabriqués pour vérifier la logique (diffusion partielle,
filtre Ain/actifs, choix du CA, détection de groupe). Elles ne sortent jamais du dossier de test.
Lancement : python tests/test_pipeline.py
"""
import os
import shutil
import sys
import tempfile
from pathlib import Path

TMP = Path(tempfile.mkdtemp(prefix="test-prospection-"))
os.environ["PROSPECTION_DONNEES"] = str(TMP / "donnees")
os.environ["PROSPECTION_WEB_DATA"] = str(TMP / "web")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))

import pyarrow as pa  # noqa: E402
import pyarrow.parquet as pq  # noqa: E402

import etape2_filtrer  # noqa: E402
import etape5_fusion  # noqa: E402
from commun import BRUT, CACHE, WEB_DATA, ecrire_json, lire_json  # noqa: E402

ok = 0


def verifie(cond, msg):
    global ok
    if not cond:
        raise AssertionError(msg)
    ok += 1
    print("  ok :", msg)


def etab(siret, commune, etat="A", statut="O", x="872000.0", y="6570000.0", tranche="11", annee="2023", enseigne=None, siege="true"):
    return {
        "siren": siret[:9], "nic": siret[9:], "siret": siret, "statutDiffusionEtablissement": statut,
        "dateCreationEtablissement": "2001-02-03", "trancheEffectifsEtablissement": tranche,
        "anneeEffectifsEtablissement": annee, "etablissementSiege": siege,
        "numeroVoieEtablissement": "[ND]" if statut == "P" else "12", "typeVoieEtablissement": "[ND]" if statut == "P" else "RUE",
        "libelleVoieEtablissement": "[ND]" if statut == "P" else "DES ESSAIS", "codePostalEtablissement": "01000",
        "libelleCommuneEtablissement": "BOURG-EN-BRESSE", "codeCommuneEtablissement": commune,
        "coordonneeLambertAbscisseEtablissement": "[ND]" if statut == "P" else x,
        "coordonneeLambertOrdonneeEtablissement": "[ND]" if statut == "P" else y,
        "etatAdministratifEtablissement": etat, "enseigne1Etablissement": enseigne,
        "activitePrincipaleEtablissement": "25.62B", "nomenclatureActivitePrincipaleEtablissement": "NAFRev2",
        "caractereEmployeurEtablissement": "O",
    }


def ul(siren, denomination=None, nom=None, prenom=None, cj="5710", statut="O", etat="A", tranche="11", cat="PME"):
    return {
        "siren": siren, "statutDiffusionUniteLegale": statut, "dateCreationUniteLegale": "2001-02-03",
        "prenom1UniteLegale": prenom, "trancheEffectifsUniteLegale": tranche, "anneeEffectifsUniteLegale": "2023",
        "categorieEntreprise": cat, "anneeCategorieEntreprise": "2023", "etatAdministratifUniteLegale": etat,
        "nomUniteLegale": nom, "denominationUniteLegale": denomination, "categorieJuridiqueUniteLegale": cj,
        "activitePrincipaleUniteLegale": "25.62B", "nomenclatureActivitePrincipaleUniteLegale": "NAFRev2",
    }


def preparer():
    uls = [
        ul("100000001", "ALPHA INDUSTRIE"),
        ul("100000002", nom="[ND]", prenom="[ND]", cj="1000", statut="P", tranche="NN", cat=None),  # EI diffusion partielle
        ul("100000003", "BETA SERVICES", statut="P"),  # personne morale diffusion partielle
        ul("100000004", "GAMMA CESSEE", etat="C"),
        ul("100000005", "DELTA LYON"),
    ]
    ets = [
        etab("10000000100011", "01053", enseigne="ALPHA USINE"),
        etab("10000000100029", "01053", etat="F"),  # fermé
        etab("10000000200010", "01053", statut="P", enseigne="[ND]", tranche="NN"),
        etab("10000000300016", "01053", statut="P"),
        etab("10000000400012", "01053"),  # UL cessée
        etab("10000000500019", "69123"),  # hors Ain
        etab("10000000100037", "01004", x="100.0", y="100.0", siege="false"),  # coordonnées absurdes
    ]
    pq.write_table(pa.Table.from_pylist(uls), BRUT / "ul.parquet")
    pq.write_table(pa.Table.from_pylist(ets), BRUT / "et.parquet")
    ecrire_json(BRUT / "sources.json", {"sirene_unites_legales": {"fichier": "ul.parquet", "titre": "test"},
                                        "sirene_etablissements": {"fichier": "et.parquet", "titre": "test"}})
    ecrire_json(BRUT / "communes_01.json", [
        {"code": "01053", "nom": "Bourg-en-Bresse", "centre": {"type": "Point", "coordinates": [5.2281, 46.2052]}},
        {"code": "01004", "nom": "Ambérieu-en-Bugey", "centre": {"type": "Point", "coordinates": [5.3725, 45.9631]}},
    ])
    lib = Path(__file__).resolve().parent.parent / "pipeline" / "libelles"
    for n in ("codes-NAF.json", "natures-juridiques.json"):
        shutil.copy(lib / n, BRUT / n)
    # Réponses API simulées (format du cache de l'étape 3)
    ecrire_json(CACHE / "api" / "entreprises" / "100" / "100000001.json", {
        "siren": "100000001", "finances": {"2022": {"ca": 1000, "resultat_net": 10}, "2023": {"ca": 2000, "resultat_net": 20}},
        "dirigeants_personnes_morales": [
            {"siren": "900000001", "denomination": "HOLDING ALPHA", "qualite": "Président"},
            {"siren": "900000002", "denomination": "CABINET AUDIT", "qualite": "Commissaire aux comptes titulaire"},
        ],
        "opposition_diffusion_commerciale": True,
    })
    ecrire_json(CACHE / "api" / "entreprises" / "900" / "900000001.json", {
        "siren": "900000001", "nom_complet": "HOLDING ALPHA", "tranche_effectif_salarie": "21", "annee_tranche_effectif_salarie": "2023",
        "categorie_entreprise": "PME", "finances": None, "dirigeants_personnes_morales": [],
    })
    ecrire_json(CACHE / "ratios" / "900" / "900000001.json", {"siren": "900000001", "exercices": [
        {"date_cloture_exercice": "2023-12-31", "chiffre_d_affaires": 99000, "resultat_net": 1, "type_bilan": "K"}]})
    ecrire_json(CACHE / "ratios" / "100" / "100000001.json", {"siren": "100000001", "exercices": [
        {"date_cloture_exercice": "2024-06-30", "chiffre_d_affaires": 3000, "resultat_net": 30, "type_bilan": "C"}]})
    ecrire_json(CACHE / "api" / "entreprises" / "100" / "100000003.json", {"siren": "100000003", "absent": True})
    # comptes partiellement confidentiels : l'INPI met 0 à la place du CA
    ecrire_json(CACHE / "ratios" / "100" / "100000003.json", {"siren": "100000003", "exercices": [
        {"date_cloture_exercice": "2024-12-31", "chiffre_d_affaires": 0, "resultat_net": -5, "type_bilan": "C",
         "confidentiality": "Partiellement confidentiel"}]})


def main():
    preparer()
    print("Étape 2 (commune 01053 puis département)")
    r = etape2_filtrer.executer("01053")
    verifie(r["etablissements_actifs"] == 3, f"commune seule : 3 établissements actifs d'entreprises actives (obtenu {r['etablissements_actifs']})")
    r = etape2_filtrer.executer()
    et = {e["siret"]: e for e in pq.read_table(BRUT.parent / "intermediaire" / "etablissements.parquet").to_pylist()}
    u = {x["siren"]: x for x in pq.read_table(BRUT.parent / "intermediaire" / "unites_legales.parquet").to_pylist()}
    verifie("10000000100029" not in et, "établissement fermé exclu")
    verifie("10000000400012" not in et, "établissement d'une entreprise cessée exclu")
    verifie("10000000500019" not in et, "établissement hors de l'Ain exclu")
    a = et["10000000100011"]
    verifie(a["position"] == "exacte" and 5.0 < a["lon"] < 5.5 and 46.0 < a["lat"] < 46.4, f"Lambert 93 converti en WGS84 ({a['lon']}, {a['lat']})")
    verifie(a["adresse"] == "12 RUE DES ESSAIS", "adresse reconstituée depuis les champs SIRENE")
    p = et["10000000200010"]
    verifie(p["adresse"] is None and p["position"] == "commune" and p["lon"] == 5.2281, "diffusion partielle : pas d'adresse, centre de la commune")
    verifie(p["enseigne"] is None, "EI en diffusion partielle : enseigne masquée")
    verifie(u["100000002"]["nom"] is None, "EI en diffusion partielle : identité masquée")
    verifie(et["10000000300016"]["adresse"] is None, "personne morale en diffusion partielle : adresse masquée")
    verifie(u["100000003"]["nom"] == "BETA SERVICES", "personne morale en diffusion partielle : dénomination conservée")
    b = et["10000000100037"]
    verifie(b["position"] == "commune" and "hors" in b["raison_position"], "coordonnées incohérentes remplacées par le centre de la commune")

    print("Étape 5")
    rapport = etape5_fusion.executer()
    carte = lire_json(WEB_DATA / "carte.json")
    fiches = lire_json(WEB_DATA / "fiches" / "10.json")
    f1 = fiches["100000001"]
    verifie(f1["ca"]["ca"] == 3000 and f1["ca"]["annee"] == 2024, "CA le plus récent : exercice INPI 2024 plus récent que l'API 2023")
    verifie(f1["ca"]["source"].startswith("Ratios"), "source du CA indiquée")
    verifie(len(f1["groupe"]["meres"]) == 1 and f1["groupe"]["meres"][0]["siren"] == "900000001", "commissaire aux comptes exclu du groupe")
    verifie(f1["groupe"]["fiabilite"] == "probable, via dirigeant personne morale", "groupe jamais « confirmé »")
    m = f1["groupe"]["meres"][0]
    verifie(m["tranche"] == "21" and m["ca_consolide"]["ca"] == 99000, "société mère : tranche et CA consolidé (bilan K)")
    verifie(f1["opposition_prospection"] is True, "opposition à la prospection reprise de l'API")
    f3 = fiches["100000003"]
    verifie(f3["ca"] is None and f3["groupe"] is None and f3["api"]["absent"], "entreprise absente de l'API : CA et groupe vides, pas inventés")
    verifie(f3["ca_confidentiel"]["annee"] == 2024 and f3["finances"][0]["ca"] is None,
            "CA à 0 de comptes confidentiels : « non publié », jamais « 0 € »")
    f2 = fiches["100000002"]
    verifie(f2["nom"] is None and f2["ca"] is None, "EI non diffusible : rien d'affiché")
    i = carte["ul"]["siren"].index("100000005") if "100000005" in carte["ul"]["siren"] else None
    verifie(i is None, "entreprise sans établissement dans l'Ain absente")
    verifie(rapport["entreprises"] == 3 and rapport["etablissements"] == 4, f"rapport : {rapport['entreprises']} entreprises, {rapport['etablissements']} établissements")
    print(f"\n{ok} vérifications réussies.")
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == "__main__":
    main()

"""Étape 5 — Fusion des sources et export pour la carte web.

Chaque valeur exportée porte sa source et son année. Ce qui n'existe pas reste vide (null) et
s'affiche « Non disponible » / « Non publié » / « Aucun groupe identifié » dans l'application.

Fichiers produits dans web/data :
- carte.json : tableaux compacts (un par champ) pour tous les établissements localisables ;
- fiches/<2 chiffres>.json : détail par SIREN (adresse, historique financier, groupe…) ;
- rapport.json : rapport de couverture (aussi en Markdown dans donnees/rapports).
"""
from __future__ import annotations

import shutil
from collections import Counter

import pyarrow.parquet as pq

from commun import BRUT, INTER, RAPPORTS, WEB_DATA, ecrire_json, lire_json, log, maintenant
from etape3_api import est_commissaire, lire_cache as lire_api
from etape4_ratios import lire_cache as lire_ratios

SOURCE_SIRENE = "Base SIRENE (INSEE)"
SOURCE_API = "API Recherche d'entreprises (champ finances)"
SOURCE_RATIOS = "Ratios financiers INPI/BCE (data.economie.gouv.fr)"
SOURCE_DIRIGEANTS = "API Recherche d'entreprises (dirigeants personnes morales, source RNE/INPI)"


def _finances(siren: str, api: dict | None, ratios: dict | None):
    """Liste de tous les exercices connus + choix du CA le plus récent.

    Règle : l'API est la source principale ; les ratios INPI/BCE ne la remplacent que s'ils donnent un
    exercice plus récent ou si l'API n'a rien. Les bilans consolidés (K) sont gardés à part.
    """
    historique = []
    consolides = []
    zero_public = set()  # années où un bilan PUBLIC confirme un CA réellement nul
    for r in (ratios or {}).get("exercices") or []:
        if r.get("chiffre_d_affaires") is None or not r.get("date_cloture_exercice"):
            continue
        ca = r["chiffre_d_affaires"]
        public = (r.get("confidentiality") or "Public") == "Public"
        annee = int(r["date_cloture_exercice"][:4])
        # Comptes (partiellement) confidentiels : l'INPI renseigne 0 à la place du CA masqué.
        # Ce 0 n'est pas un chiffre d'affaires : on le marque « confidentiel », jamais « 0 € ».
        confidentiel = ca == 0 and not public
        if ca == 0 and public:
            zero_public.add(annee)
        e = {"annee": annee, "ca": None if confidentiel else ca, "confidentiel": confidentiel,
             "resultat_net": r.get("resultat_net"), "source": SOURCE_RATIOS, "type": r.get("type_bilan"),
             "cloture": r["date_cloture_exercice"], "diffusion": r.get("confidentiality")}
        (consolides if r.get("type_bilan") == "K" else historique).append(e)
    for annee, v in ((api or {}).get("finances") or {}).items():
        if v and v.get("ca") is not None:
            ca = v["ca"]
            # Un 0 de l'API n'est retenu que si un bilan public de la même année le confirme.
            douteux = ca == 0 and int(annee) not in zero_public
            historique.append({"annee": int(annee), "ca": None if douteux else ca, "confidentiel": douteux,
                               "resultat_net": v.get("resultat_net"), "source": SOURCE_API, "type": None,
                               "cloture": None, "diffusion": None})
    consolides = [c for c in consolides if c["ca"] is not None]
    recent = None
    api_rec = [h for h in historique if h["source"] == SOURCE_API and h["ca"] is not None]
    rat_rec = [h for h in historique if h["source"] == SOURCE_RATIOS and h["ca"] is not None]
    if api_rec:
        recent = max(api_rec, key=lambda h: h["annee"])
    if rat_rec:
        r = max(rat_rec, key=lambda h: (h["cloture"], h["type"] == "C"))
        if recent is None or r["annee"] > recent["annee"]:
            recent = r
    historique.sort(key=lambda h: (h["annee"], h["source"]), reverse=True)
    consolide = max(consolides, key=lambda h: h["cloture"]) if consolides else None
    # Exercice plus récent que le CA retenu mais aux comptes confidentiels : à signaler sur la fiche
    conf = [h for h in historique if h["confidentiel"] and (recent is None or h["annee"] > recent["annee"])]
    if conf:
        c = max(conf, key=lambda h: h["annee"])
        return recent, historique, consolide, {"annee": c["annee"], "source": c["source"], "cloture": c["cloture"]}
    return recent, historique, consolide, None


def _groupe(siren: str, api: dict | None):
    if not api or api.get("absent"):
        return None
    meres = []
    for d in api.get("dirigeants_personnes_morales") or []:
        if est_commissaire(d.get("qualite")) or d.get("siren") == siren:
            continue
        m = {"siren": d.get("siren"), "nom": d.get("denomination"), "qualite": d.get("qualite"),
             "tranche": None, "annee_tranche": None, "categorie": None, "annee_categorie": None,
             "ca_consolide": None, "ca": None}
        if d.get("siren"):
            pa = lire_api(d["siren"])
            if pa and not pa.get("absent"):
                m["nom"] = pa.get("nom_complet") or m["nom"]
                m["tranche"] = pa.get("tranche_effectif_salarie")
                m["annee_tranche"] = pa.get("annee_tranche_effectif_salarie")
                m["categorie"] = pa.get("categorie_entreprise")
                m["annee_categorie"] = pa.get("annee_categorie_entreprise")
            recent, _, consolide, _ = _finances(d["siren"], pa, lire_ratios(d["siren"]))
            m["ca"] = recent
            m["ca_consolide"] = consolide
        meres.append(m)
    if not meres:
        return None
    return {"fiabilite": "probable, via dirigeant personne morale", "source": SOURCE_DIRIGEANTS,
            "maj_rne": api.get("date_mise_a_jour_rne"), "meres": meres}


def _naf_section(code: str | None):
    if not code or len(code) < 2 or not code[:2].isdigit():
        return None
    d = int(code[:2])
    for fin, s in ((3, "A"), (9, "B"), (33, "C"), (35, "D"), (39, "E"), (43, "F"), (47, "G"), (53, "H"), (56, "I"),
                   (63, "J"), (66, "K"), (68, "L"), (75, "M"), (82, "N"), (84, "O"), (85, "P"), (88, "Q"), (93, "R"),
                   (96, "S"), (98, "T"), (99, "U")):
        if d <= fin:
            return s
    return None


def executer(jeu_de_test: bool = False) -> dict:
    sources = lire_json(BRUT / "sources.json", {})
    jeu_de_test = jeu_de_test or bool(sources.get("jeu_de_test"))
    e2 = lire_json(INTER / "etape2.json", {})
    ul_rows = pq.read_table(INTER / "unites_legales.parquet").to_pylist()
    et_rows = pq.read_table(INTER / "etablissements.parquet").to_pylist()
    naf_lib = lire_json(BRUT / "codes-NAF.json", {})
    nj_lib = lire_json(BRUT / "natures-juridiques.json", {})

    # ---------- unités légales
    U = {k: [] for k in ("siren", "nom", "cat", "catA", "tr", "trA", "ca", "caA", "caS", "grp", "opp", "pp", "naf", "sec")}
    fiches = {}
    index_ul = {}
    cpt = Counter()
    for u in ul_rows:
        s = u["siren"]
        api = lire_api(s)
        api_ok = api is not None and not api.get("absent")
        ratios = lire_ratios(s)
        recent, historique, consolide, confidentiel = _finances(s, api if api_ok else None, ratios)
        groupe = _groupe(s, api)
        opp = api.get("opposition_diffusion_commerciale") if api_ok else None
        index_ul[s] = len(U["siren"])
        U["siren"].append(s)
        U["nom"].append(u["nom"])
        U["cat"].append(u["categorie_entreprise"])
        U["catA"].append(u["annee_categorie"])
        U["tr"].append(u["tranche"])
        U["trA"].append(u["annee_tranche"])
        U["ca"].append(recent["ca"] if recent else None)
        U["caA"].append(recent["annee"] if recent else None)
        U["caS"].append((1 if recent["source"] == SOURCE_API else 2) if recent else 0)
        U["grp"].append(1 if groupe else 0)
        U["opp"].append(None if opp is None else int(bool(opp)))
        U["pp"].append(int(bool(u["personne_physique"])))
        U["naf"].append(u["naf"])
        U["sec"].append(_naf_section(u["naf"]) if (u["nomenclature_naf"] or "NAFRev2") == "NAFRev2" else None)
        cpt["ul"] += 1
        cpt["ul_ca"] += bool(recent)
        cpt["ul_ca_confidentiel"] += bool(confidentiel) and not recent
        cpt["ul_groupe"] += bool(groupe)
        cpt["ul_tranche"] += bool(u["tranche"])
        cpt["ul_salaries"] += (u["tranche"] or "NN") not in ("NN", "00")
        cpt["ul_api"] += api_ok
        cpt["ul_api_absent"] += bool(api and api.get("absent"))
        cpt["ul_opp"] += opp is True
        cpt["ul_partiel"] += bool(u["diffusion_partielle"])
        fiches[s] = {
            "siren": s,
            "nom": u["nom"],
            "sigle": u["sigle"],
            "denomination_usuelle": u["denomination_usuelle"],
            "diffusion_partielle": u["diffusion_partielle"],
            "personne_physique": u["personne_physique"],
            "categorie_juridique": u["categorie_juridique"],
            "categorie_juridique_libelle": nj_lib.get(u["categorie_juridique"] or "", None),
            "categorie_entreprise": u["categorie_entreprise"],
            "annee_categorie": u["annee_categorie"],
            "tranche": u["tranche"],
            "annee_tranche": u["annee_tranche"],
            "date_creation": u["date_creation"],
            "naf": u["naf"],
            "nomenclature_naf": u["nomenclature_naf"],
            "naf_libelle": naf_lib.get(u["naf"] or "") if (u["nomenclature_naf"] or "NAFRev2") == "NAFRev2" else None,
            "ess": u["ess"],
            "ca": recent,
            "ca_consolide": consolide,
            "ca_confidentiel": confidentiel,
            "finances": historique,
            "groupe": groupe,
            "opposition_prospection": opp,
            "api": {"interroge_le": (api or {}).get("_interroge_le"), "absent": bool(api and api.get("absent")),
                    "maj_rne": (api or {}).get("date_mise_a_jour_rne")} if api else None,
            "ratios_interroges_le": (ratios or {}).get("_interroge_le"),
            "etablissements": {},
        }

    # ---------- établissements
    communes = {}
    nafs = {}
    E = {k: [] for k in ("nic", "u", "lon", "lat", "ap", "tr", "trA", "c", "naf", "sg", "nom")}
    for e in et_rows:
        s = e["siren"]
        if s not in index_ul:
            continue
        fiches[s]["etablissements"][e["siret"]] = {
            "siret": e["siret"], "siege": e["siege"], "adresse": e["adresse"], "code_postal": e["code_postal"],
            "commune": e["commune_nom"], "commune_code": e["commune_code"], "date_creation": e["date_creation"],
            "tranche": e["tranche"], "annee_tranche": e["annee_tranche"], "naf": e["naf"],
            "naf_libelle": naf_lib.get(e["naf"] or "") if (e["nomenclature_naf"] or "NAFRev2") == "NAFRev2" else None,
            "nomenclature_naf": e["nomenclature_naf"], "enseigne": e["enseigne"],
            "denomination_usuelle": e["denomination_usuelle"], "diffusion_partielle": e["diffusion_partielle"],
            "position": e["position"], "raison_position": e["raison_position"], "employeur": e["employeur"],
        }
        cpt["et"] += 1
        if e["position"] is None:
            cpt["et_sans_position"] += 1
            continue
        cpt["et_exact"] += e["position"] == "exacte"
        cpt["et_tranche"] += bool(e["tranche"])
        cpt["et_salaries"] += (e["tranche"] or "NN") not in ("NN", "00")
        ck = e["commune_code"] or "?"
        if ck not in communes:
            communes[ck] = [ck, e["commune_nom"] or "Commune inconnue"]
        nk = e["naf"] or ""
        if nk not in nafs:
            nafs[nk] = [nk, fiches[s]["etablissements"][e["siret"]]["naf_libelle"]]
        E["nic"].append(e["siret"][9:])
        E["u"].append(index_ul[s])
        E["lon"].append(round(e["lon"], 5))
        E["lat"].append(round(e["lat"], 5))
        E["ap"].append(int(e["position"] != "exacte"))
        E["tr"].append(e["tranche"])
        E["trA"].append(e["annee_tranche"])
        E["c"].append(ck)
        E["naf"].append(nk)
        E["sg"].append(int(bool(e["siege"])))
        E["nom"].append(e["enseigne"] or e["denomination_usuelle"])

    # encodage en index (fichier plus léger)
    ordre_c = sorted(communes.values(), key=lambda c: c[1])
    ic = {c[0]: i for i, c in enumerate(ordre_c)}
    ordre_n = sorted(nafs.values(), key=lambda n: n[0])
    inn = {n[0]: i for i, n in enumerate(ordre_n)}
    E["c"] = [ic[c] for c in E["c"]]
    E["naf"] = [inn[n] for n in E["naf"]]

    pct = lambda a, b: round(100 * a / b, 1) if b else 0.0
    rapport = {
        "genere_le": maintenant(),
        "jeu_de_test": jeu_de_test,
        "perimetre": e2.get("perimetre"),
        "entreprises": cpt["ul"],
        "etablissements": cpt["et"],
        "etablissements_sur_carte": len(E["nic"]),
        "etablissements_sans_position": cpt["et_sans_position"],
        "couverture": {
            "ca_publie_pct": pct(cpt["ul_ca"], cpt["ul"]),
            "groupe_identifie_pct": pct(cpt["ul_groupe"], cpt["ul"]),
            "tranche_entreprise_renseignee_pct": pct(cpt["ul_tranche"], cpt["ul"]),
            "entreprises_avec_salaries_pct": pct(cpt["ul_salaries"], cpt["ul"]),
            "tranche_etablissement_renseignee_pct": pct(cpt["et_tranche"], len(E["nic"])),
            "position_exacte_pct": pct(cpt["et_exact"], len(E["nic"])),
            "trouvees_dans_api_pct": pct(cpt["ul_api"], cpt["ul"]),
        },
        "comptes": {
            "entreprises_avec_ca": cpt["ul_ca"], "entreprises_avec_groupe": cpt["ul_groupe"],
            "entreprises_avec_tranche": cpt["ul_tranche"], "entreprises_avec_salaries": cpt["ul_salaries"],
            "entreprises_trouvees_api": cpt["ul_api"], "entreprises_absentes_api": cpt["ul_api_absent"],
            "entreprises_non_interrogees_api": cpt["ul"] - cpt["ul_api"] - cpt["ul_api_absent"],
            "entreprises_opposees_prospection": cpt["ul_opp"],
            "entreprises_comptes_confidentiels_sans_ca": cpt["ul_ca_confidentiel"], "entreprises_diffusion_partielle": cpt["ul_partiel"],
            "etablissements_position_exacte": cpt["et_exact"],
        },
        "sources": sources,
    }

    carte = {
        "version": 1,
        "meta": {k: rapport[k] for k in ("genere_le", "jeu_de_test", "perimetre", "entreprises", "etablissements",
                                         "etablissements_sur_carte", "couverture")},
        "sources": {
            "sirene": {k: (sources.get("sirene_etablissements") or {}).get(k) for k in ("titre", "modifie", "page", "licence")},
            "sirene_ul": {k: (sources.get("sirene_unites_legales") or {}).get(k) for k in ("titre", "modifie")},
            "communes": (sources.get("communes") or {}).get("titre"),
        },
        "communes": ordre_c,
        "naf": ordre_n,
        "ul": U,
        "et": E,
    }
    # ---------- écriture
    if WEB_DATA.exists():
        shutil.rmtree(WEB_DATA / "fiches", ignore_errors=True)
    ecrire_json(WEB_DATA / "carte.json", carte, compact=True)
    paquets = {}
    for s, f in fiches.items():
        paquets.setdefault(s[:2], {})[s] = f
    for p, contenu in paquets.items():
        ecrire_json(WEB_DATA / "fiches" / f"{p}.json", contenu, compact=True)
    ecrire_json(WEB_DATA / "rapport.json", rapport)
    ecrire_json(RAPPORTS / "rapport_couverture.json", rapport)
    (RAPPORTS / "rapport_couverture.md").write_text(rapport_markdown(rapport), encoding="utf-8")
    (RAPPORTS / "controle_aleatoire.md").write_text(controle_aleatoire(fiches), encoding="utf-8")
    taille = (WEB_DATA / "carte.json").stat().st_size / 1e6
    log.info("Export : %d établissements sur la carte, %d fiches entreprise, carte.json = %.1f Mo",
             len(E["nic"]), len(fiches), taille)
    return rapport


def controle_aleatoire(fiches: dict, n: int = 10) -> str:
    """Fiche de contrôle : n entreprises tirées au hasard (la moitié avec un CA) à comparer à la main
    avec l'Annuaire des Entreprises (le site bloque la lecture automatique)."""
    import random

    tirage = random.Random()
    avec_ca = [f for f in fiches.values() if f["ca"] and f["nom"]]
    autres = [f for f in fiches.values() if f["nom"]]
    choix = tirage.sample(avec_ca, min(n // 2, len(avec_ca)))
    reste = [f for f in autres if f not in choix]
    choix += tirage.sample(reste, min(n - len(choix), len(reste)))
    lignes = ["# Contrôle aléatoire", "",
              "Ouvrez chaque lien et comparez avec les valeurs ci-dessous. Une différence d'année est normale si",
              "la source a été mise à jour depuis le téléchargement.", ""]
    for f in choix:
        ca = f["ca"]
        lignes += [
            f"## {f['nom']} ({f['siren']})",
            f"https://annuaire-entreprises.data.gouv.fr/entreprise/{f['siren']}",
            f"- Activité : {f['naf']} {f['naf_libelle'] or ''}",
            f"- Création : {f['date_creation']}",
            f"- Tranche d'effectif : {f['tranche']} (année {f['annee_tranche']})",
            f"- Catégorie : {f['categorie_entreprise'] or 'non renseignée'} ({f['annee_categorie']})",
            f"- CA : {ca['ca']:,} € exercice {ca['annee']} ({ca['source']})".replace(",", " ") if ca else "- CA : non publié",
            f"- Groupe : {', '.join((m['nom'] or '?') + ' ' + (m['siren'] or '') for m in f['groupe']['meres'])}" if f["groupe"] else "- Groupe : aucun identifié",
            "- [ ] conforme", "",
        ]
    return "\n".join(lignes) + "\n"


def rapport_markdown(r: dict) -> str:
    c, n = r["couverture"], r["comptes"]
    lignes = [
        f"# Rapport de couverture — {r['perimetre']}",
        "",
        f"Généré le {r['genere_le']}" + ("  \n**JEU DE TEST — ne pas utiliser pour prospecter**" if r["jeu_de_test"] else ""),
        "",
        f"- Entreprises actives (unités légales) : **{r['entreprises']:,}**".replace(",", " "),
        f"- Établissements actifs dans le périmètre : **{r['etablissements']:,}**, dont {r['etablissements_sur_carte']:,} placés sur la carte".replace(",", " "),
        f"- Établissements sans position possible : {r['etablissements_sans_position']}",
        "",
        "| Indicateur | Couverture | Nombre |",
        "|---|---|---|",
        f"| CA publié (au moins un exercice) | {c['ca_publie_pct']} % | {n['entreprises_avec_ca']} |",
        f"| Groupe identifié (probable, via dirigeant personne morale) | {c['groupe_identifie_pct']} % | {n['entreprises_avec_groupe']} |",
        f"| Tranche d'effectif renseignée (entreprise) | {c['tranche_entreprise_renseignee_pct']} % | {n['entreprises_avec_tranche']} |",
        f"| Entreprises déclarant des salariés (tranche 01 et plus) | {c['entreprises_avec_salaries_pct']} % | {n['entreprises_avec_salaries']} |",
        f"| Tranche d'effectif renseignée (établissement) | {c['tranche_etablissement_renseignee_pct']} % | |",
        f"| Position exacte (sinon centre de la commune) | {c['position_exacte_pct']} % | {n['etablissements_position_exacte']} |",
        f"| Entreprises trouvées dans l'API | {c['trouvees_dans_api_pct']} % | {n['entreprises_trouvees_api']} |",
        "",
        f"- Entreprises absentes de l'API : {n['entreprises_absentes_api']}",
        f"- Entreprises pas encore interrogées (réseau) : {n['entreprises_non_interrogees_api']}",
        f"- Entreprises opposées à la prospection commerciale (RNE) : {n['entreprises_opposees_prospection']}",
        f"- Entreprises aux comptes confidentiels, sans CA publié : {n['entreprises_comptes_confidentiels_sans_ca']}",
        f"- Entreprises en diffusion partielle (SIRENE) : {n['entreprises_diffusion_partielle']}",
        "",
        "## Sources",
    ]
    for k, v in (r.get("sources") or {}).items():
        if isinstance(v, dict) and v.get("titre"):
            lignes.append(f"- {k} : {v['titre']} (mis à jour le {str(v.get('modifie') or '?')[:10]})")
    return "\n".join(lignes) + "\n"


if __name__ == "__main__":
    from commun import configurer_journal

    configurer_journal()
    executer()

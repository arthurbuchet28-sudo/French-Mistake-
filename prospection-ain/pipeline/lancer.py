"""Lanceur du pipeline « Prospection Ain ».

Exemples :
  python pipeline/lancer.py --commune 01053     test sur Bourg-en-Bresse
  python pipeline/lancer.py                     tout le département
  python pipeline/lancer.py --maj               mise à jour (nouveau stock SIRENE, cache API > 30 jours rafraîchi)
  python pipeline/lancer.py --servir            ouvrir la carte (http://localhost:8000)
"""
from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from commun import RACINE, configurer_journal, log  # noqa: E402


def servir(port: int) -> None:
    import functools
    import http.server
    import webbrowser

    web = RACINE / "web"
    if not (web / "data" / "carte.json").exists():
        log.error("Aucune donnée : lancez d'abord le pipeline (voir LISEZMOI).")
        sys.exit(1)

    class Gestionnaire(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".json": "application/json; charset=utf-8",
                          ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8"}

        def log_message(self, *a):
            pass

    serveur = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Gestionnaire, directory=str(web)))
    url = f"http://localhost:{port}"
    print(f"\n  Carte disponible sur {url}  (Ctrl+C pour arrêter)\n")
    try:
        webbrowser.open(url)
    except Exception:
        pass
    try:
        serveur.serve_forever()
    except KeyboardInterrupt:
        pass


def main() -> None:
    for flux in (sys.stdout, sys.stderr):
        try:
            flux.reconfigure(errors="replace")  # console Windows : pas de plantage sur un caractère accentué
        except Exception:
            pass
    ap = argparse.ArgumentParser(description="Pipeline open data des entreprises actives de l'Ain")
    ap.add_argument("--commune", help="code INSEE d'une seule commune (ex. 01053 = Bourg-en-Bresse)")
    ap.add_argument("--etapes", default="1,2,3,4,5", help="étapes à exécuter (défaut : 1,2,3,4,5)")
    ap.add_argument("--maj", action="store_true", help="mise à jour : réinterroge les réponses en cache de plus de --age jours")
    ap.add_argument("--age", type=int, default=30, help="âge maximal du cache en jours avec --maj (défaut 30)")
    ap.add_argument("--debit", type=float, default=5.0, help="requêtes/seconde vers l'API (max 7, défaut 5)")
    ap.add_argument("--fils", type=int, default=4, help="requêtes simultanées vers l'API (défaut 4)")
    ap.add_argument("--sans-lots", action="store_true", help="interroger l'API SIREN par SIREN uniquement")
    ap.add_argument("--servir", action="store_true", help="lancer la carte dans le navigateur")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("-v", "--verbeux", action="store_true")
    a = ap.parse_args()

    configurer_journal(a.verbeux)
    if a.servir:
        servir(a.port)
        return

    from dotenv import load_dotenv

    load_dotenv(RACINE / ".env")
    if os.environ.get("PAPPERS_API_KEY"):
        log.warning("Clé Pappers détectée mais non utilisée : l'intégration Pappers n'est pas activée "
                    "(documentation officielle non vérifiée). Le pipeline fonctionne sans.")

    etapes = {int(x) for x in a.etapes.split(",") if x.strip()}
    age = a.age if a.maj else None
    t0 = time.time()
    if 1 in etapes:
        import etape1_telecharger
        log.info("=== Étape 1/5 : téléchargement des sources ===")
        etape1_telecharger.executer(forcer_libelles=a.maj)
    if 2 in etapes:
        import etape2_filtrer
        log.info("=== Étape 2/5 : filtre SIRENE (Ain, actifs) ===")
        etape2_filtrer.executer(a.commune)
    elif a.commune:
        log.warning("--commune n'a d'effet qu'avec l'étape 2")
    if 3 in etapes:
        import etape3_api
        log.info("=== Étape 3/5 : API Recherche d'entreprises ===")
        etape3_api.executer(debit=a.debit, fils=a.fils, max_age_jours=age, sans_lots=a.sans_lots)
    if 4 in etapes:
        import etape4_ratios
        log.info("=== Étape 4/5 : ratios financiers INPI/BCE ===")
        etape4_ratios.executer(max_age_jours=age)
    if 5 in etapes:
        import etape5_fusion
        log.info("=== Étape 5/5 : fusion et export ===")
        r = etape5_fusion.executer()
        print()
        print(etape5_fusion.rapport_markdown(r))
    log.info("Terminé en %.0f min. Ouvrir la carte : python pipeline/lancer.py --servir", (time.time() - t0) / 60)


if __name__ == "__main__":
    main()

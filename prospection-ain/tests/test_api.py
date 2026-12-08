"""Test de l'étape 3 contre un faux serveur local qui imite l'API Recherche d'entreprises :
réponse 429 + Retry-After, plafond de 10 000 résultats (découpage par section), cache disque,
reprise sans nouvelle requête, arrêt propre quand l'API ne répond plus.
Lancement : python tests/test_api.py
"""
import json
import os
import shutil
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

TMP = Path(tempfile.mkdtemp(prefix="test-api-"))
os.environ["PROSPECTION_DONNEES"] = str(TMP / "donnees")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))

import pyarrow as pa  # noqa: E402
import pyarrow.parquet as pq  # noqa: E402

import etape3_api  # noqa: E402
from commun import INTER  # noqa: E402

SIRENS = [f"2000000{k:02d}" for k in range(60)]  # 60 entreprises fictives de test
JOURNAL = []
ETAT = {"429_envoye": False, "panne": False}


def resultat(s):
    return {"siren": s, "nom_complet": f"TEST {s}", "finances": {"2024": {"ca": int(s[-2:]) * 1000, "resultat_net": 1}},
            "dirigeants": [{"type_dirigeant": "personne morale", "siren": "300000001", "denomination": "MERE TEST", "qualite": "Président"},
                           {"type_dirigeant": "personne morale", "siren": "300000002", "denomination": "AUDIT", "qualite": "Commissaire aux comptes titulaire"}],
            "opposition_diffusion_commerciale": False, "statut_diffusion": "O"}


class Faux(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        q = {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}
        JOURNAL.append((time.monotonic(), q))
        if ETAT["panne"]:
            self.send_response(503); self.end_headers(); return
        if not ETAT["429_envoye"]:
            ETAT["429_envoye"] = True
            self.send_response(429); self.send_header("Retry-After", "1"); self.end_headers(); return
        if "q" in q:
            res = [resultat(q["q"])] if q["q"] in SIRENS or q["q"] == "300000001" else []
            corps = {"results": res, "total_results": len(res), "total_pages": 1}
        else:
            # commune entière : 12 000 résultats annoncés -> doit être découpée par section
            if "section_activite_principale" not in q:
                corps = {"results": [], "total_results": 12000, "total_pages": 480}
            elif q["section_activite_principale"] == "C":
                page = int(q.get("page", 1))
                lot = SIRENS[:40][(page - 1) * 25: page * 25]  # 40 entreprises en section C, 2 pages
                corps = {"results": [resultat(s) for s in lot], "total_results": 40, "total_pages": 2}
            else:
                corps = {"results": [], "total_results": 0, "total_pages": 1}
        b = json.dumps(corps).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(b)


ok = 0


def verifie(c, m):
    global ok
    if not c:
        raise AssertionError(m)
    ok += 1
    print("  ok :", m)


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Faux)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    etape3_api.SEUIL_LOTS = 10
    etape3_api.URL = f"http://127.0.0.1:{srv.server_address[1]}/search"
    INTER.mkdir(parents=True, exist_ok=True)
    pq.write_table(pa.Table.from_pylist([{"siren": s, "tranche": "11", "diffusion_partielle": False} for s in SIRENS]), INTER / "unites_legales.parquet")
    pq.write_table(pa.Table.from_pylist([{"siren": s, "commune_code": "01053"} for s in SIRENS] * 4), INTER / "etablissements.parquet")

    t0 = time.monotonic()
    r = etape3_api.executer(debit=5, fils=3)
    verifie(ETAT["429_envoye"], "réponse 429 reçue puis requête rejouée après Retry-After")
    lots = [q for _, q in JOURNAL if "code_commune" in q]
    verifie(any("section_activite_principale" in q for q in lots), "commune au-delà de 10 000 résultats découpée par section")
    verifie(r["lots_enregistres"] == 40, f"40 entreprises obtenues par lots ({r['lots_enregistres']})")
    verifie(r["unitaire"]["trouve"] == 20, "20 restantes interrogées une par une")
    verifie(r["meres"]["trouve"] == 1, "société mère interrogée, commissaire aux comptes ignoré")
    instants = [t for t, _ in JOURNAL]
    debit_max = max(sum(1 for u in instants if t <= u < t + 1) for t in instants)
    verifie(debit_max <= 6, f"débit respecté ({debit_max} requêtes au plus sur une seconde glissante, limite 5/s + 1 de marge)")
    c = etape3_api.lire_cache("200000007")
    verifie(c["finances"]["2024"]["ca"] == 7000 and c["dirigeants_personnes_morales"][0]["siren"] == "300000001", "réponse résumée en cache disque")

    n = len(JOURNAL)
    r2 = etape3_api.executer(debit=5, fils=3)
    verifie(len(JOURNAL) == n, "relance : aucune nouvelle requête, tout est en cache")

    # panne : arrêt propre
    shutil.rmtree(etape3_api.DOSSIER, ignore_errors=True)
    ETAT["panne"] = True
    etape3_api.ECHECS_MAX = 3
    import commun
    vrai = commun.requete_json

    def rapide(*a, **k):
        k["essais"] = 2
        return vrai(*a, **k)
    etape3_api.requete_json = rapide
    r3 = etape3_api.executer(debit=7, fils=2)
    verifie(r3.get("interrompu"), "API en panne : étape 3 interrompue proprement avec un message")
    srv.shutdown()
    print(f"\n{ok} vérifications réussies ({time.monotonic() - t0:.0f} s).")
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == "__main__":
    main()

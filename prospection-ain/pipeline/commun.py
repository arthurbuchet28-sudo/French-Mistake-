"""Outils communs au pipeline : chemins, journal, accès réseau prudent, cache disque."""
from __future__ import annotations

import json
import logging
import os
import random
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

RACINE = Path(__file__).resolve().parent.parent
DONNEES = Path(os.environ.get("PROSPECTION_DONNEES", RACINE / "donnees"))
BRUT = DONNEES / "brut"
CACHE = DONNEES / "cache"
INTER = DONNEES / "intermediaire"
RAPPORTS = DONNEES / "rapports"
WEB_DATA = Path(os.environ.get("PROSPECTION_WEB_DATA", RACINE / "web" / "data"))

DEPARTEMENT = "01"
BOURG_EN_BRESSE = "01053"

# Identifiant de client honnête, sans donnée personnelle (recommandé par la doc de l'API).
USER_AGENT = "prospection-ain/1.0 (pipeline open data ; usage non commercial)"

for d in (BRUT, CACHE, INTER, RAPPORTS):
    d.mkdir(parents=True, exist_ok=True)

log = logging.getLogger("prospection")


def configurer_journal(verbeux: bool = False) -> None:
    fmt = "%(asctime)s  %(levelname)-7s %(message)s"
    logging.basicConfig(level=logging.DEBUG if verbeux else logging.INFO, format=fmt, datefmt="%H:%M:%S")
    fh = logging.FileHandler(RAPPORTS / "journal.log", encoding="utf-8")
    fh.setFormatter(logging.Formatter(fmt))
    logging.getLogger().addHandler(fh)


def maintenant() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def lire_json(chemin: Path, defaut=None):
    try:
        with open(chemin, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return defaut


def ecrire_json(chemin: Path, data, compact: bool = False) -> None:
    """Écriture atomique : un arrêt brutal ne laisse jamais un fichier à moitié écrit."""
    chemin.parent.mkdir(parents=True, exist_ok=True)
    tmp = chemin.with_suffix(chemin.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        if compact:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(tmp, chemin)


class Limiteur:
    """Limiteur de débit partagé entre threads : au plus `par_seconde` requêtes par seconde.

    Une pause globale peut être imposée (réponse 429 + Retry-After) : tous les threads l'attendent.
    """

    def __init__(self, par_seconde: float):
        self.intervalle = 1.0 / par_seconde
        self.prochain = 0.0
        self.pause_jusqua = 0.0
        self.verrou = threading.Lock()

    def attendre(self) -> None:
        with self.verrou:
            t = time.monotonic()
            depart = max(t, self.prochain, self.pause_jusqua)
            self.prochain = depart + self.intervalle
        delai = depart - time.monotonic()
        if delai > 0:
            time.sleep(delai)

    def pause(self, secondes: float) -> None:
        with self.verrou:
            self.pause_jusqua = max(self.pause_jusqua, time.monotonic() + secondes)


class ErreurDefinitive(Exception):
    """Réponse 4xx (hors 429) : inutile de réessayer."""


_locaux = threading.local()


def session() -> requests.Session:
    s = getattr(_locaux, "session", None)
    if s is None:
        s = requests.Session()
        s.headers["User-Agent"] = USER_AGENT
        _locaux.session = s
    return s


def requete_json(url: str, params=None, limiteur: Limiteur | None = None, essais: int = 8, timeout: int = 45):
    """GET JSON avec respect du débit, de Retry-After et reprise sur erreur réseau.

    Lève ErreurDefinitive sur 4xx (hors 429) et RuntimeError si tous les essais échouent.
    """
    derniere = None
    for essai in range(essais):
        if limiteur:
            limiteur.attendre()
        try:
            r = session().get(url, params=params, timeout=timeout)
        except requests.RequestException as e:
            derniere = e
            time.sleep(min(60, 2 ** essai) + random.random())
            continue
        if r.status_code == 200:
            return r.json()
        if r.status_code == 429:
            attente = _retry_after(r.headers.get("Retry-After"), defaut=min(60, 5 * (essai + 1)))
            log.warning("Limite de requêtes atteinte (429) : pause de %s s demandée par le serveur", attente)
            if limiteur:
                limiteur.pause(attente)
            else:
                time.sleep(attente)
            derniere = RuntimeError("429")
            continue
        if r.status_code >= 500:
            derniere = RuntimeError(f"HTTP {r.status_code}")
            time.sleep(min(60, 2 ** essai) + random.random())
            continue
        raise ErreurDefinitive(f"HTTP {r.status_code} pour {r.url} : {r.text[:200]}")
    raise RuntimeError(f"Échec après {essais} essais pour {url} ({derniere})")


def _retry_after(valeur, defaut: float) -> float:
    if not valeur:
        return defaut
    try:
        return max(1.0, float(valeur))
    except ValueError:
        try:
            from email.utils import parsedate_to_datetime

            return max(1.0, (parsedate_to_datetime(valeur) - datetime.now(timezone.utc)).total_seconds())
        except Exception:
            return defaut


def telecharger(url: str, destination: Path, taille_attendue: int | None = None, essais: int = 30) -> Path:
    """Téléchargement reprenable (en-tête Range) avec barre de progression."""
    from tqdm import tqdm

    destination.parent.mkdir(parents=True, exist_ok=True)
    partiel = destination.with_suffix(destination.suffix + ".partiel")
    if destination.exists() and (taille_attendue is None or destination.stat().st_size == taille_attendue):
        log.info("Déjà téléchargé : %s", destination.name)
        return destination
    for essai in range(essais):
        deja = partiel.stat().st_size if partiel.exists() else 0
        entetes = {"Range": f"bytes={deja}-"} if deja else {}
        try:
            with session().get(url, headers=entetes, stream=True, timeout=60) as r:
                if r.status_code == 416:  # déjà complet
                    break
                if r.status_code not in (200, 206):
                    raise RuntimeError(f"HTTP {r.status_code}")
                if r.status_code == 200 and deja:
                    deja = 0  # le serveur ignore Range : on repart de zéro
                total = taille_attendue or (deja + int(r.headers.get("Content-Length", 0))) or None
                mode = "ab" if deja else "wb"
                with open(partiel, mode) as f, tqdm(
                    total=total, initial=deja, unit="o", unit_scale=True, unit_divisor=1024,
                    desc=destination.name[:40], leave=True,
                ) as barre:
                    for bloc in r.iter_content(chunk_size=1 << 20):
                        f.write(bloc)
                        barre.update(len(bloc))
            if taille_attendue is None or partiel.stat().st_size >= taille_attendue:
                break
        except (requests.RequestException, RuntimeError) as e:
            log.warning("Téléchargement interrompu (%s), reprise dans %s s…", e, min(60, 2 ** min(essai, 6)))
            time.sleep(min(60, 2 ** min(essai, 6)))
    else:
        raise RuntimeError(f"Téléchargement impossible : {url}")
    os.replace(partiel, destination)
    return destination

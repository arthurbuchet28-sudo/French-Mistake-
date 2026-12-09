"""Réglages de GestePilot.

Tous les réglages sont stockés dans config.json, à côté des scripts.
Le fichier est créé avec les valeurs par défaut au premier lancement.
Ce module ne dépend ni de Windows ni de la caméra (il est testable).
"""

from __future__ import annotations

import json
import logging
from dataclasses import asdict, dataclass, fields
from pathlib import Path

journal = logging.getLogger("gestepilot.config")

# Dossier de l'application (là où se trouvent les scripts).
DOSSIER_APP = Path(__file__).resolve().parent
CHEMIN_CONFIG = DOSSIER_APP / "config.json"


# Version du format de config.json. Quand les valeurs par défaut changent, les
# réglages que l'utilisateur n'a jamais modifiés sont mis à jour automatiquement.
VERSION_CONFIG = 3

# Anciennes valeurs par défaut (version 1) : si config.json les contient encore,
# c'est que l'utilisateur ne les a pas changées -> on prend les nouvelles.
DEFAUTS_V1 = {
    "zone_y_min": 0.20,
    "filtre_min_cutoff": 1.2,
    "filtre_beta": 0.02,
    "delai_deblocage_glisser": 0.3,
}
# Réglages qui n'existent plus.
REGLAGES_SUPPRIMES = ("distance_gel_clic", "ecart_index_majeur_defilement")


@dataclass
class Config:
    version_config: int = VERSION_CONFIG

    # --- Caméra ---
    index_camera: int = 0
    largeur_camera: int = 640
    hauteur_camera: int = 480
    images_par_seconde: int = 30
    images_par_seconde_en_pause: int = 10
    liberer_camera_en_pause: bool = True

    # --- Zone active de l'image projetée sur tout l'écran (0 à 1) ---
    # (position de la BASE de l'index dans l'image)
    zone_x_min: float = 0.20
    zone_x_max: float = 0.80
    zone_y_min: float = 0.25
    zone_y_max: float = 0.75

    # --- Détection MediaPipe ---
    confiance_detection: float = 0.6
    confiance_presence: float = 0.6
    confiance_suivi: float = 0.5

    # --- Forme de la main (distances divisées par la taille de la main) ---
    ratio_doigt_tendu: float = 1.1
    ratio_doigt_replie: float = 1.05
    pincement_entree: float = 0.25
    pincement_sortie: float = 0.35
    ecart_main_ouverte: float = 0.28
    images_stables: int = 3

    # --- Clic par « tap » de l'index vers la caméra ---
    tap_seuil: float = 0.12
    tap_fenetre: float = 0.20
    tap_retour: float = 0.5
    tap_amplitude_max: float = 0.8
    tap_poids_profondeur: float = 0.5
    tap_intervalle_min: float = 0.12
    double_clic_delai: float = 0.5
    double_clic_distance: float = 25.0

    # --- Fluidité du curseur ---
    filtre_min_cutoff: float = 0.9
    filtre_beta: float = 0.015
    filtre_d_cutoff: float = 1.0
    lissage_affichage: float = 0.05
    frequence_curseur: int = 200

    # --- Durées (secondes) ---
    delai_deblocage_glisser: float = 0.35
    retour_decalage: float = 0.4
    gel_apres_relachement: float = 0.15
    duree_flash_clic_droit: float = 0.2
    maintien_clavier: float = 0.6
    maintien_main_ouverte: float = 1.0
    maintien_poing: float = 1.0

    # --- Défilement ---
    zone_morte_defilement: float = 0.05
    vitesse_defilement: float = 6000.0


def _convertir(valeur, modele):
    """Convertit une valeur lue dans le JSON vers le type de la valeur par défaut."""
    if isinstance(modele, bool):
        if isinstance(valeur, bool):
            return valeur
        if isinstance(valeur, str):
            return valeur.strip().lower() in ("1", "true", "vrai", "oui", "yes")
        return bool(valeur)
    if isinstance(modele, int):
        return int(valeur)
    if isinstance(modele, float):
        return float(valeur)
    return valeur


def depuis_dict(donnees: dict) -> Config:
    """Crée une Config à partir d'un dictionnaire (clés inconnues ignorées)."""
    defaut = Config()
    valeurs = {}
    for champ in fields(Config):
        if champ.name in donnees:
            try:
                valeurs[champ.name] = _convertir(donnees[champ.name], getattr(defaut, champ.name))
            except (TypeError, ValueError):
                journal.warning("Réglage « %s » invalide, valeur par défaut utilisée", champ.name)
    cfg = Config(**valeurs)
    # Garde-fous : une zone active incohérente rendrait le curseur inutilisable.
    if not (0 <= cfg.zone_x_min < cfg.zone_x_max <= 1):
        cfg.zone_x_min, cfg.zone_x_max = defaut.zone_x_min, defaut.zone_x_max
    if not (0 <= cfg.zone_y_min < cfg.zone_y_max <= 1):
        cfg.zone_y_min, cfg.zone_y_max = defaut.zone_y_min, defaut.zone_y_max
    if cfg.pincement_sortie < cfg.pincement_entree:
        cfg.pincement_sortie = cfg.pincement_entree
    cfg.version_config = VERSION_CONFIG
    cfg.images_stables = max(1, cfg.images_stables)
    cfg.tap_fenetre = max(0.05, cfg.tap_fenetre)
    cfg.lissage_affichage = max(0.0, cfg.lissage_affichage)
    cfg.frequence_curseur = min(max(30, cfg.frequence_curseur), 1000)
    cfg.images_par_seconde = max(5, cfg.images_par_seconde)
    cfg.images_par_seconde_en_pause = max(1, cfg.images_par_seconde_en_pause)
    return cfg


def migrer(donnees: dict) -> bool:
    """Met à jour un config.json d'une ancienne version. Renvoie True si modifié."""
    try:
        version = int(donnees.get("version_config", 1))
    except (TypeError, ValueError):
        version = 1
    if version >= VERSION_CONFIG:
        return False
    if version < 2:
        for cle, ancien in DEFAUTS_V1.items():
            if cle in donnees and donnees[cle] == ancien:
                del donnees[cle]  # valeur jamais modifiée : on prendra la nouvelle
    for cle in REGLAGES_SUPPRIMES:
        donnees.pop(cle, None)
    donnees["version_config"] = VERSION_CONFIG
    journal.info("config.json mis à jour vers la version %s", VERSION_CONFIG)
    return True


def enregistrer(cfg: Config, chemin: Path = CHEMIN_CONFIG) -> None:
    chemin.write_text(json.dumps(asdict(cfg), indent=2, ensure_ascii=False), encoding="utf-8")


def charger(chemin: Path = CHEMIN_CONFIG) -> Config:
    """Lit config.json ; le crée avec les valeurs par défaut s'il n'existe pas.

    Si le fichier est illisible (faute de frappe), on utilise les valeurs par
    défaut SANS écraser le fichier de l'utilisateur, et on le note dans le journal.
    """
    if not chemin.exists():
        cfg = Config()
        try:
            enregistrer(cfg, chemin)
        except OSError:
            journal.exception("Impossible de créer %s", chemin)
        return cfg
    try:
        donnees = json.loads(chemin.read_text(encoding="utf-8-sig"))
        if not isinstance(donnees, dict):
            raise ValueError("le fichier doit contenir un objet JSON")
    except (OSError, ValueError) as erreur:
        journal.error("config.json illisible (%s) : valeurs par défaut utilisées", erreur)
        return Config()
    migre = migrer(donnees)
    cfg = depuis_dict(donnees)
    # Ajoute au fichier les réglages manquants (nouvelle version par exemple).
    if migre or any(champ.name not in donnees for champ in fields(Config)):
        try:
            complet = asdict(cfg)
            complet.update({k: v for k, v in donnees.items() if k not in complet})
            chemin.write_text(json.dumps(complet, indent=2, ensure_ascii=False), encoding="utf-8")
        except OSError:
            pass
    return cfg

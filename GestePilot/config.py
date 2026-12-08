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


@dataclass
class Config:
    # --- Caméra ---
    index_camera: int = 0
    largeur_camera: int = 640
    hauteur_camera: int = 480
    images_par_seconde: int = 30
    images_par_seconde_en_pause: int = 10
    liberer_camera_en_pause: bool = True

    # --- Zone active de l'image projetée sur tout l'écran (0 à 1) ---
    zone_x_min: float = 0.20
    zone_x_max: float = 0.80
    zone_y_min: float = 0.20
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
    distance_gel_clic: float = 0.40
    ecart_index_majeur_defilement: float = 0.35
    ecart_main_ouverte: float = 0.28
    images_stables: int = 3

    # --- Filtre One Euro (lissage du curseur) ---
    filtre_min_cutoff: float = 1.2
    filtre_beta: float = 0.02
    filtre_d_cutoff: float = 1.0

    # --- Durées (secondes) ---
    delai_deblocage_glisser: float = 0.3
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
    cfg.images_stables = max(1, cfg.images_stables)
    cfg.images_par_seconde = max(5, cfg.images_par_seconde)
    cfg.images_par_seconde_en_pause = max(1, cfg.images_par_seconde_en_pause)
    return cfg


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
    cfg = depuis_dict(donnees)
    # Ajoute au fichier les réglages manquants (nouvelle version par exemple).
    if any(champ.name not in donnees for champ in fields(Config)):
        try:
            complet = asdict(cfg)
            complet.update({k: v for k, v in donnees.items() if k not in complet})
            chemin.write_text(json.dumps(complet, indent=2, ensure_ascii=False), encoding="utf-8")
        except OSError:
            pass
    return cfg

"""Tests du filtre One Euro et de la configuration."""

import json
import random

import pytest

from config import Config, charger
from filters import OneEuroFilter, OneEuroFilter2D


def test_premiere_valeur_inchangee():
    f = OneEuroFilter()
    assert f(42.0, 0.0) == 42.0


def test_converge_vers_une_valeur_constante():
    f = OneEuroFilter(1.2, 0.02, 1.0)
    v = 0.0
    f(0.0, 0.0)
    for i in range(1, 120):
        v = f(100.0, i / 30)
    assert v == pytest.approx(100.0, abs=0.5)


def test_reduit_le_tremblement():
    random.seed(1)
    f = OneEuroFilter(1.2, 0.02, 1.0)
    brut, lisse = [], []
    for i in range(300):
        x = 500 + random.uniform(-5, 5)
        brut.append(x)
        lisse.append(f(x, i / 30))
    def amplitude(valeurs):
        return max(valeurs[50:]) - min(valeurs[50:])
    assert amplitude(lisse) < amplitude(brut) / 2


def test_suit_un_mouvement_rapide_sans_trop_de_retard():
    f = OneEuroFilter(1.2, 0.02, 1.0)
    v = 0.0
    for i in range(30):  # 1500 px/s pendant 1 s
        v = f(i * 50.0, i / 30)
    assert v > 29 * 50 * 0.85


def test_reinitialisation():
    f = OneEuroFilter2D()
    f(10, 10, 0.0)
    f(20, 20, 0.1)
    f.reinitialiser()
    assert f(500, 600, 0.2) == (500, 600)


def test_horodatage_identique_sans_erreur():
    f = OneEuroFilter()
    f(1.0, 1.0)
    assert f(2.0, 1.0) == pytest.approx(f(2.0, 1.0), abs=1)


def test_config_creee_au_premier_lancement(tmp_path):
    chemin = tmp_path / "config.json"
    cfg = charger(chemin)
    assert chemin.exists()
    assert cfg == Config()
    donnees = json.loads(chemin.read_text(encoding="utf-8"))
    assert donnees["pincement_entree"] == 0.25


def test_config_valeurs_utilisateur_et_erreurs(tmp_path):
    chemin = tmp_path / "config.json"
    chemin.write_text(json.dumps({"vitesse_defilement": 9000, "index_camera": "1",
                                  "zone_x_min": 0.9, "zone_x_max": 0.1}), encoding="utf-8")
    cfg = charger(chemin)
    assert cfg.vitesse_defilement == 9000.0
    assert cfg.index_camera == 1
    assert (cfg.zone_x_min, cfg.zone_x_max) == (0.20, 0.80)  # zone incohérente corrigée
    chemin.write_text("{ ceci n'est pas du json", encoding="utf-8")
    assert charger(chemin) == Config()
    assert chemin.read_text(encoding="utf-8").startswith("{ ceci")  # fichier non écrasé

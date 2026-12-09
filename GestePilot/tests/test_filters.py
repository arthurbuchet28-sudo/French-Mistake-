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


# --- Amortisseur (déplacement fluide du curseur à ~200 Hz) ---

from filters import AmortisseurCritique  # noqa: E402


def test_amortisseur_glisse_sans_saut_ni_depassement():
    a = AmortisseurCritique(0.05)
    a.placer(0, 0)
    positions = []
    t = 0.0
    while t < 0.5:
        # La caméra donne une nouvelle cible toutes les 33 ms (marches d'escalier).
        cible = min(int(t / (1 / 30)) * 20.0, 200.0)
        positions.append(a.avancer(cible, 0, 1 / 200)[0])
        t += 1 / 200
    pas = [b - a_ for a_, b in zip(positions, positions[1:])]
    assert max(pas) < 6           # jamais de saut (les marches font 20 px)
    assert min(pas) > -1e-6       # ne repart jamais en arrière
    assert max(positions) <= 200 + 1e-6  # pas de dépassement
    assert positions[-1] == pytest.approx(200, abs=1)


def test_amortisseur_placer_est_immediat():
    a = AmortisseurCritique(0.05)
    a.placer(10, 10)
    a.avancer(500, 500, 0.005)
    a.placer(42, 43)
    assert a.avancer(42, 43, 0.005) == pytest.approx((42, 43))


# --- Mise à jour d'un ancien config.json ---

def test_migration_ancienne_config(tmp_path):
    chemin = tmp_path / "config.json"
    ancien = {"filtre_min_cutoff": 1.2, "filtre_beta": 0.05, "zone_y_min": 0.20,
              "distance_gel_clic": 0.4, "ecart_index_majeur_defilement": 0.35,
              "index_camera": 1}
    chemin.write_text(json.dumps(ancien), encoding="utf-8")
    cfg = charger(chemin)
    assert cfg.filtre_min_cutoff == Config().filtre_min_cutoff  # ancien défaut -> nouveau
    assert cfg.filtre_beta == 0.05                             # modifié par l'utilisateur : gardé
    assert cfg.index_camera == 1
    donnees = json.loads(chemin.read_text(encoding="utf-8"))
    assert "distance_gel_clic" not in donnees
    assert "ecart_index_majeur_defilement" not in donnees
    assert donnees["version_config"] == 3
    assert "tap_seuil" in donnees


def test_migration_version_2_garde_les_reglages(tmp_path):
    chemin = tmp_path / "config.json"
    chemin.write_text(json.dumps({"version_config": 2, "filtre_min_cutoff": 1.2,
                                  "ecart_index_majeur_defilement": 0.3}), encoding="utf-8")
    cfg = charger(chemin)
    assert cfg.filtre_min_cutoff == 1.2  # déjà en version 2 : choix de l'utilisateur gardé
    assert "ecart_index_majeur_defilement" not in json.loads(chemin.read_text(encoding="utf-8"))

"""Tests de la logique des gestes (sans caméra ni Windows)."""

import pytest

import gestures as g
from config import Config
from main_simulee import (HAUTEUR, LARGEUR, defiler, deplacer, figer, interpoler, main,
                          main_ouverte, pincement, poing, tap)

DT = 1 / 30
ECRAN = (1920, 1080)


class Simu:
    """Envoie des images au moteur avec une horloge simulée."""

    def __init__(self, cfg=None):
        self.cfg = cfg or Config()
        self.moteur = g.MoteurGestes(self.cfg, *ECRAN)
        self.t = 0.0
        self.actions = []

    def image(self, points, n=1):
        res = None
        for _ in range(n):
            self.t += DT
            res = self.moteur.mettre_a_jour(points, self.t, LARGEUR, HAUTEUR)
            self.actions.extend(res.actions)
        return res

    def pendant(self, points, secondes):
        return self.image(points, max(1, round(secondes / DT)))

    def types(self):
        return [a.type for a in self.actions]

    def vider(self):
        self.actions = []


def mesures(points):
    return g.mesurer(points, LARGEUR, HAUTEUR, Config())


# --------------------------------------------------------------------------
# Mesures et classement
# --------------------------------------------------------------------------


@pytest.mark.parametrize("points, attendu", [
    (deplacer(), g.Geste.DEPLACER),
    (pincement("index"), g.Geste.AUCUN),  # le pincement pouce + index ne clique plus
    (pincement("majeur"), g.Geste.CLIC_DROIT),
    (pincement("annulaire"), g.Geste.CLAVIER),
    (defiler(), g.Geste.DEFILER),
    (figer(), g.Geste.FIGER),
    (figer(ecartes=True), g.Geste.FIGER),  # majeur levé, collé ou écarté
    (main_ouverte(), g.Geste.MAIN_OUVERTE),
    (poing(), g.Geste.POING),
    (main(), g.Geste.AUCUN),  # 4 doigts tendus mais collés : pas une main ouverte
])
def test_classement_de_chaque_geste(points, attendu):
    m = mesures(points)
    suivi = g.SuiviPincement()
    doigt = suivi.mettre_a_jour(m, Config())
    assert g.classer(m, doigt, False, Config()) == attendu


@pytest.mark.parametrize("S", [40.0, 100.0, 160.0])
def test_independant_de_la_distance_a_la_camera(S):
    """Les mêmes gestes sont reconnus quelle que soit la taille de la main."""
    for fabrique, attendu in [(deplacer, g.Geste.DEPLACER), (poing, g.Geste.POING),
                              (main_ouverte, g.Geste.MAIN_OUVERTE), (defiler, g.Geste.DEFILER)]:
        m = mesures(fabrique(centre=(320, 300 + S), S=S))
        assert g.classer(m, None, False, Config()) == attendu


def test_doigts_tendus_et_replies():
    m = mesures(deplacer())
    assert m.tendu["index"] and m.tendu["pouce"]
    assert not m.tendu["majeur"] and m.replie["majeur"]
    m = mesures(poing())
    assert all(m.replie[n] for n in g.DOIGTS)
    assert not m.tendu["pouce"]


def test_index_courbe_pour_pincer_n_est_pas_replie():
    m = mesures(pincement("index"))
    assert not m.tendu["index"] and not m.replie["index"]


def test_en_pause_seul_le_poing_est_reconnu():
    cfg = Config()
    for points in (deplacer(), pincement("index"), main_ouverte(), defiler()):
        assert g.classer(mesures(points), None, True, cfg) == g.Geste.AUCUN
    assert g.classer(mesures(poing()), None, True, cfg) == g.Geste.POING


# --------------------------------------------------------------------------
# Hystérésis du pincement
# --------------------------------------------------------------------------


def test_hysteresis_du_pincement():
    cfg = Config()
    suivi = g.SuiviPincement()
    # 0,30 : entre l'entrée (0,25) et la sortie (0,35) -> pas encore pincé
    assert suivi.mettre_a_jour(mesures(pincement("index", 0.30)), cfg) is None
    # 0,10 : pincé
    assert suivi.mettre_a_jour(mesures(pincement("index", 0.10)), cfg) == "index"
    # 0,30 : reste pincé grâce à l'hystérésis
    assert suivi.mettre_a_jour(mesures(pincement("index", 0.30)), cfg) == "index"
    # 0,40 : relâché
    assert suivi.mettre_a_jour(mesures(pincement("index", 0.40)), cfg) is None
    # 0,30 : toujours pas pincé
    assert suivi.mettre_a_jour(mesures(pincement("index", 0.30)), cfg) is None


def test_seul_le_doigt_le_plus_proche_compte():
    cfg = Config()
    # Pouce à 0,12 de l'index et à 0,08 du majeur : c'est le majeur qui compte.
    points = main(remplacer={8: (-0.30, -1.50), 12: (-0.10, -1.50), 4: (-0.18, -1.50),
                             6: (-0.25, -1.35), 10: (0.0, -1.40)})
    m = mesures(points)
    assert m.pincement["index"] < cfg.pincement_entree
    assert m.pincement["majeur"] < m.pincement["index"]
    assert g.SuiviPincement().mettre_a_jour(m, cfg) == "majeur"


def test_aucun_pincement_si_l_index_est_replie():
    # Pouce posé exactement sur le bout de l'index replié (fin de fermeture du poing).
    points = poing()
    points = list(points)
    points[4] = points[8]
    m = mesures(points)
    assert m.pincement["index"] == pytest.approx(0)
    assert g.SuiviPincement().mettre_a_jour(m, Config()) is None


# --------------------------------------------------------------------------
# Moteur : actions
# --------------------------------------------------------------------------


def faire_tap(s, angle=25, aller=3, tenue=0, retour=3, centre=(320, 420)):
    """Index : aller vers la caméra, éventuellement maintenu, puis retour."""
    for k in range(1, aller + 1):
        s.image(tap(angle * k / aller, centre=centre))
    s.image(tap(angle, centre=centre), tenue) if tenue else None
    for k in range(retour - 1, -1, -1):
        s.image(tap(angle * k / retour, centre=centre))


def test_stabilite_trois_images():
    s = Simu()
    s.image(deplacer(), 5)
    s.vider()
    s.image(pincement("majeur"), 2)  # seulement 2 images : ignoré
    s.image(deplacer(), 3)
    assert g.CLIC_DROIT not in s.types()


def test_deplacement_suit_la_main():
    s = Simu()
    s.image(deplacer(centre=(320, 420)), 10)
    x1 = s.moteur.curseur[0]
    s.image(deplacer(centre=(400, 420)), 30)
    x2 = s.moteur.curseur[0]
    assert x2 > x1 + 300  # 80 px dans une zone de 384 px -> ~400 px à l'écran
    assert g.DEPLACER_CURSEUR in s.types()


def test_zone_active_bornee_a_l_ecran():
    s = Simu()
    s.image(deplacer(centre=(20, 470)), 30)  # main tout en bas à gauche
    x, y = s.moteur.curseur
    assert x == 0
    assert 0 <= y <= ECRAN[1] - 1
    s.image(deplacer(centre=(630, 400)), 30)
    assert s.moteur.curseur[0] == ECRAN[0] - 1


def test_tap_de_l_index_fait_un_clic():
    s = Simu()
    s.image(deplacer(), 15)
    pos = s.moteur.curseur
    s.vider()
    faire_tap(s)
    types = s.types()
    assert types.count(g.GAUCHE_APPUI) == 1 and types.count(g.GAUCHE_RELACHE) == 1
    assert types.index(g.GAUCHE_APPUI) < types.index(g.GAUCHE_RELACHE)
    # Le clic a lieu exactement là où était le curseur avant le tap.
    placement = [a for a in s.actions if a.type == g.DEPLACER_CURSEUR and a.valeur == 1]
    assert placement and (placement[0].x, placement[0].y) == pos
    assert not s.moteur.bouton_gauche_enfonce


def test_tap_sans_profondeur_suffit():
    """Même si MediaPipe donnait une profondeur nulle, le raccourcissement 2D suffit."""
    s = Simu()
    s.image(deplacer(), 15)
    s.vider()
    for k in (1, 2, 3, 2, 1, 0):
        s.image([(x, y) for x, y, _ in tap(40 * k / 3)])
    assert s.types().count(g.GAUCHE_APPUI) == 1


def test_mouvement_lent_de_l_index_ne_clique_pas():
    s = Simu()
    s.image(deplacer(), 15)
    s.vider()
    for k in range(0, 61):  # même inclinaison, mais en 2 secondes
        s.image(tap(25 * k / 60))
    for k in range(60, -1, -1):
        s.image(tap(25 * k / 60))
    assert g.GAUCHE_APPUI not in s.types()


def test_mouvement_de_la_main_entiere_ne_clique_pas():
    s = Simu()
    s.image(deplacer(), 15)
    s.vider()
    for cx, cy in [(330, 410), (350, 395), (380, 380), (420, 360), (380, 380), (330, 420)]:
        s.image(deplacer(centre=(cx, cy)))
    s.image(deplacer(centre=(330, 420)), 10)
    assert g.GAUCHE_APPUI not in s.types()
    # Taille apparente qui change vite (main qui avance vers la caméra).
    for S in (100, 110, 125, 140, 125, 110, 100):
        s.image(deplacer(S=S))
    assert g.GAUCHE_APPUI not in s.types()


def test_curseur_fige_pendant_le_tap():
    s = Simu()
    s.image(deplacer(), 15)
    pos = s.moteur.curseur
    s.vider()
    # La main glisse un peu pendant le tap : le clic part quand même au bon endroit.
    for k, dx in ((1, 2), (2, 4), (3, 6), (2, 6), (1, 6), (0, 6)):
        s.image(tap(25 * k / 3, centre=(320 + dx, 420)))
    clics = [a for a in s.actions if a.type == g.DEPLACER_CURSEUR and a.valeur == 1]
    assert clics and (clics[0].x, clics[0].y) == pos


def test_double_tap_double_clic_au_meme_endroit():
    s = Simu()
    s.image(deplacer(), 15)
    s.vider()
    faire_tap(s)
    s.image(deplacer(centre=(322, 420)), 3)
    faire_tap(s, centre=(322, 420))
    assert s.types().count(g.GAUCHE_APPUI) == 2
    placements = [(a.x, a.y) for a in s.actions if a.type == g.DEPLACER_CURSEUR and a.valeur == 1]
    assert len(placements) == 2 and placements[0] == placements[1]


def test_tap_maintenu_glisser_deposer_sans_saut():
    s = Simu()
    s.image(deplacer(), 15)
    pos = s.moteur.curseur
    s.vider()
    for k in (1, 2, 3):
        s.image(tap(25 * k / 3))
    s.pendant(tap(25), 0.45)  # index maintenu incliné : le bouton s'enfonce
    assert s.moteur.bouton_gauche_enfonce
    assert s.types() == [g.DEPLACER_CURSEUR, g.GAUCHE_APPUI]
    assert abs(s.moteur.curseur[0] - pos[0]) <= 2  # pas de saut
    s.image(tap(25, centre=(420, 420)), 30)  # on déplace la main : ça glisse
    assert s.moteur.curseur[0] > pos[0] + 300
    assert g.GAUCHE_RELACHE not in s.types()
    for k in (2, 1, 0):
        s.image(tap(25 * k / 3, centre=(420, 420)))
    assert s.types().count(g.GAUCHE_RELACHE) == 1
    assert not s.moteur.bouton_gauche_enfonce


def test_decalage_revient_a_zero_apres_glisser():
    s = Simu()
    s.image(deplacer(), 15)
    for k in (1, 2, 3):
        s.image(tap(25 * k / 3))
    s.pendant(tap(25, centre=(340, 420)), 0.6)
    for k in (2, 1, 0):
        s.image(tap(25 * k / 3, centre=(340, 420)))
    pos_relache = s.moteur.curseur
    s.pendant(deplacer(centre=(340, 420)), 0.1)
    assert s.moteur.curseur == pos_relache  # gel de 150 ms
    s.pendant(deplacer(centre=(340, 420)), 1.0)
    cible = s.moteur._vers_ecran(*deplacer(centre=(340, 420))[g.POINT_CURSEUR])
    assert abs(s.moteur.curseur[0] - cible[0]) <= 2


def test_lever_le_majeur_fige_le_curseur():
    s = Simu()
    s.image(deplacer(), 15)
    avant = s.moteur.curseur
    s.image(figer(), 4)
    assert s.moteur.stable == g.Geste.FIGER
    s.vider()
    s.image(figer(centre=(380, 380)), 20)  # la main bouge : le curseur ne bouge pas
    assert g.DEPLACER_CURSEUR not in s.types()
    assert abs(s.moteur.curseur[0] - avant[0]) <= 2


def test_figer_revient_ou_etait_le_curseur_quand_le_majeur_se_leve():
    s = Simu()
    s.image(deplacer(), 15)
    avant = s.moteur.curseur
    # La main glisse pendant que le majeur se lève (3 images avant reconnaissance).
    s.image(figer(centre=(326, 420)))
    s.image(figer(centre=(332, 420)))
    s.image(figer(centre=(338, 420)))
    assert s.moteur.stable == g.Geste.FIGER
    assert abs(s.moteur.curseur[0] - avant[0]) <= 3


def test_tap_en_curseur_fige_clique_au_bon_endroit():
    s = Simu()
    s.image(deplacer(), 15)
    s.image(figer(), 5)
    pos = s.moteur.curseur
    s.image(figer(centre=(360, 400)), 10)  # la main bouge, le curseur reste
    s.vider()
    for k in (1, 2, 3, 2, 1, 0):
        s.image(tap(25 * k / 3, centre=(360, 400), majeur=True))
    types = s.types()
    assert types.count(g.GAUCHE_APPUI) == 1 and types.count(g.GAUCHE_RELACHE) == 1
    placement = [a for a in s.actions if a.type == g.DEPLACER_CURSEUR and a.valeur == 1]
    assert (placement[0].x, placement[0].y) == pos
    assert s.moteur.stable == g.Geste.FIGER


def test_baisser_le_majeur_reprend_sans_saut():
    s = Simu()
    s.image(deplacer(), 15)
    s.image(figer(), 5)
    pos = s.moteur.curseur
    s.image(figer(centre=(360, 420)), 10)
    s.vider()
    s.image(deplacer(centre=(360, 420)), 4)  # majeur baissé, main ailleurs
    premiers = [a for a in s.actions if a.type == g.DEPLACER_CURSEUR]
    assert premiers and abs(premiers[0].x - pos[0]) < 60  # glisse, ne saute pas
    s.pendant(deplacer(centre=(360, 420)), 1.0)
    cible = s.moteur._vers_ecran(*deplacer(centre=(360, 420))[g.POINT_CURSEUR])
    assert abs(s.moteur.curseur[0] - cible[0]) <= 2  # puis rejoint la main


def test_pincer_pouce_et_index_ne_clique_plus():
    s = Simu()
    s.image(main(), 10)  # main ouverte doigts collés (pas de geste)
    s.vider()
    s.image(pincement("index"), 10)
    s.image(main(), 10)
    assert g.GAUCHE_APPUI not in s.types()


def test_clic_droit_un_seul_par_pincement():
    s = Simu()
    s.image(deplacer(), 10)
    avant = s.moteur.curseur
    s.vider()
    r = s.image(pincement("majeur"), 3)
    assert r.mode == g.Mode.CLIC_DROIT  # flash violet
    s.image(pincement("majeur", centre=(360, 420)), 30)
    assert s.types().count(g.CLIC_DROIT) == 1
    assert s.moteur.curseur == avant  # curseur figé
    s.image(deplacer(), 5)
    s.image(pincement("majeur"), 5)
    assert s.types().count(g.CLIC_DROIT) == 2


def test_defilement_joystick():
    s = Simu()
    s.image(defiler(centre=(320, 420)), 5)  # point neutre
    s.vider()
    s.pendant(defiler(centre=(320, 410)), 0.5)  # petit écart : zone morte
    assert g.MOLETTE not in s.types()
    s.pendant(defiler(centre=(320, 360)), 0.5)  # main montée -> vers le haut
    haut = [a.valeur for a in s.actions if a.type == g.MOLETTE]
    assert haut and all(v > 0 for v in haut)
    assert max(haut) < 120  # petites valeurs, défilement fluide
    s.vider()
    s.pendant(defiler(centre=(320, 470)), 0.5)  # main descendue -> vers le bas
    bas = [a.valeur for a in s.actions if a.type == g.MOLETTE]
    assert bas and all(v < 0 for v in bas)


def test_defilement_plus_rapide_si_ecart_plus_grand():
    def total(dy):
        s = Simu()
        s.image(defiler(), 5)
        s.vider()
        s.pendant(defiler(centre=(320, 420 - dy)), 1.0)
        return sum(a.valeur for a in s.actions if a.type == g.MOLETTE)
    assert total(80) > total(50) > 0


def test_clavier_virtuel_apres_maintien():
    s = Simu()
    r = s.pendant(pincement("annulaire"), 0.4)
    assert r.mode == g.Mode.MAINTIEN and 0 < r.progression < 1
    assert g.CLAVIER_VIRTUEL not in s.types()
    s.pendant(pincement("annulaire"), 0.4)
    s.pendant(pincement("annulaire"), 2.0)  # maintenu longtemps : une seule fois
    assert s.types().count(g.CLAVIER_VIRTUEL) == 1
    assert g.GAUCHE_APPUI not in s.types()


def test_main_ouverte_vue_des_fenetres():
    s = Simu()
    s.pendant(main_ouverte(), 0.8)
    assert g.VUE_FENETRES not in s.types()
    s.pendant(main_ouverte(), 0.4)
    assert s.types().count(g.VUE_FENETRES) == 1


def test_poing_pause_et_reprise():
    s = Simu()
    s.image(deplacer(), 10)
    s.pendant(poing(), 1.2)
    assert s.types().count(g.BASCULER_PAUSE) == 1
    assert s.moteur.en_pause
    # En pause : aucun geste n'agit.
    s.vider()
    s.image(deplacer(centre=(400, 400)), 20)
    s.image(pincement("index"), 10)
    s.pendant(main_ouverte(), 1.5)
    assert s.types() == []
    r = s.image(deplacer(), 1)
    assert r.mode == g.Mode.PAUSE
    # Reprise avec le poing.
    s.pendant(poing(), 1.2)
    assert s.types() == [g.BASCULER_PAUSE]
    assert not s.moteur.en_pause


def test_poing_maintenu_ne_rebascule_pas_sans_ouvrir_la_main():
    s = Simu()
    s.pendant(poing(), 3.5)
    assert s.types().count(g.BASCULER_PAUSE) == 1
    s.image(main(), 4)  # on ouvre la main
    s.pendant(poing(), 1.2)
    assert s.types().count(g.BASCULER_PAUSE) == 2


def test_fermeture_du_poing_ne_clique_jamais():
    """Passage progressif main -> poing : aucun clic, même pouce collé à l'index replié."""
    s = Simu()
    depart = deplacer()
    arrivee = poing()
    s.image(depart, 10)
    s.vider()
    for k in range(0, 21):
        points = list(interpoler(depart, arrivee, k / 20))
        if k >= 14:  # fin de fermeture : le pouce se pose sur le bout de l'index
            points[4] = points[8]
        s.image(points, 1)
    s.pendant(arrivee, 1.2)
    types = s.types()
    assert g.GAUCHE_APPUI not in types
    assert g.CLIC_DROIT not in types
    assert g.BASCULER_PAUSE in types


def appuyer_en_glisser(s):
    s.image(deplacer(), 10)
    for k in (1, 2, 3):
        s.image(tap(25 * k / 3))
    s.pendant(tap(25), 0.45)


def test_main_perdue_relache_le_bouton():
    s = Simu()
    appuyer_en_glisser(s)
    assert s.moteur.bouton_gauche_enfonce
    s.vider()
    r = s.image(None, 1)  # plus de main, dès la première image
    assert s.types() == [g.GAUCHE_RELACHE]
    assert r.mode == g.Mode.CACHE and not r.main_visible
    s.vider()
    s.image(None, 10)
    assert s.types() == []  # sans main : on ne touche à rien


def test_pause_externe_relache_le_bouton():
    s = Simu()
    appuyer_en_glisser(s)
    actions = s.moteur.definir_pause(True, s.t)
    assert [a.type for a in actions] == [g.GAUCHE_RELACHE]
    assert s.moteur.en_pause


def test_modes_de_l_overlay():
    s = Simu()
    assert s.image(deplacer(), 5).mode == g.Mode.DEPLACEMENT
    appuyer_en_glisser(s)
    assert s.image(tap(25)).mode == g.Mode.CLIC
    assert s.image(defiler(), 4).mode == g.Mode.DEFILEMENT
    assert s.image(figer(), 4).mode == g.Mode.FIGE
    assert s.image(None).mode == g.Mode.CACHE


# --------------------------------------------------------------------------
# Vraies sorties de MediaPipe (images de test publiques de MediaPipe,
# placées dans une image 640x480) : vérifie les seuils sur des données réelles.
# --------------------------------------------------------------------------

import json
from pathlib import Path

MAINS_REELLES = json.loads((Path(__file__).parent / "mains_reelles.json").read_text())


@pytest.mark.parametrize("nom, attendu", [
    ("pointing_up", g.Geste.DEPLACER),   # pouce posé sur le majeur replié : pas de clic droit
    ("fist", g.Geste.POING),
    ("victory", g.Geste.FIGER),          # signe V = curseur figé (pas de clavier)
    ("thumb_up", g.Geste.POING),         # pouce levé : les 4 doigts sont repliés
])
def test_mains_reelles(nom, attendu):
    m = mesures(MAINS_REELLES[nom])
    doigt = g.SuiviPincement().mettre_a_jour(m, Config())
    assert g.classer(m, doigt, False, Config()) == attendu


def test_doigt_replie_ne_peut_pas_etre_pince():
    # Index tendu, pouce posé sur le bout du majeur replié.
    points = list(deplacer())
    points[4] = points[12]
    m = mesures(points)
    assert m.replie["majeur"] and m.pincement["majeur"] == pytest.approx(0)
    assert g.SuiviPincement().mettre_a_jour(m, Config()) is None
    assert g.classer(m, None, False, Config()) == g.Geste.DEPLACER

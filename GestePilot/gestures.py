"""Reconnaissance des gestes et logique de commande.

Ce module ne dépend NI de la caméra NI de Windows : il reçoit les 21 points
de la main (coordonnées normalisées 0..1, image déjà retournée en miroir,
avec éventuellement la profondeur z de MediaPipe) et renvoie une liste
d'actions abstraites (déplacer, cliquer, molette…) que le module
mouse_keyboard exécute. Il peut donc être testé avec des mains simulées.

Numérotation MediaPipe des 21 points :
  0 poignet
  1-4 pouce (4 = bout, 3 = articulation IP)
  5-8 index (5 = base, 6 = PIP, 8 = bout)
  9-12 majeur (9 = base, 10 = PIP, 12 = bout)
  13-16 annulaire, 17-20 auriculaire
"""

from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass, field
from enum import Enum
from typing import Sequence

from config import Config
from filters import OneEuroFilter2D

# Indices des points utiles.
POIGNET = 0
POUCE_IP, POUCE_BOUT = 3, 4
INDEX_BASE, INDEX_PIP, INDEX_BOUT = 5, 6, 8
MAJEUR_BASE, MAJEUR_PIP, MAJEUR_BOUT = 9, 10, 12
ANNULAIRE_BASE, ANNULAIRE_PIP, ANNULAIRE_BOUT = 13, 14, 16
AURICULAIRE_BASE, AURICULAIRE_PIP, AURICULAIRE_BOUT = 17, 18, 20

# Point qui pilote le curseur : la BASE de l'index. Contrairement au bout du
# doigt, elle ne bouge presque pas quand on fait le « tap » pour cliquer, et
# elle tremble beaucoup moins : le curseur est plus stable et plus fluide.
POINT_CURSEUR = INDEX_BASE

# Pour chaque doigt long : (base, articulation PIP, bout).
DOIGTS = {
    "index": (INDEX_BASE, INDEX_PIP, INDEX_BOUT),
    "majeur": (MAJEUR_BASE, MAJEUR_PIP, MAJEUR_BOUT),
    "annulaire": (ANNULAIRE_BASE, ANNULAIRE_PIP, ANNULAIRE_BOUT),
    "auriculaire": (AURICULAIRE_BASE, AURICULAIRE_PIP, AURICULAIRE_BOUT),
}

# Doigts qui peuvent être pincés avec le pouce, avec le point de leur bout.
# (Le pincement pouce + index ne clique plus, mais il reste suivi pour que
# seul le doigt le plus proche du pouce compte.)
DOIGTS_PINCABLES = {"index": INDEX_BOUT, "majeur": MAJEUR_BOUT, "annulaire": ANNULAIRE_BOUT}


class Geste(str, Enum):
    AUCUN = "aucun"
    DEPLACER = "deplacer"
    FIGER = "figer"               # index + majeur levés : curseur figé pour viser
    CLIC_GAUCHE = "clic_gauche"   # glisser-déposer en cours (tap maintenu)
    CLIC_DROIT = "clic_droit"
    DEFILER = "defiler"
    CLAVIER = "clavier"
    MAIN_OUVERTE = "main_ouverte"
    POING = "poing"


# Libellés sans accents (OpenCV ne sait pas dessiner les accents).
LIBELLES = {
    Geste.AUCUN: "Aucun geste",
    Geste.DEPLACER: "Deplacer",
    Geste.FIGER: "Curseur fige (tap = clic)",
    Geste.CLIC_GAUCHE: "Glisser-deposer",
    Geste.CLIC_DROIT: "Clic droit",
    Geste.DEFILER: "Defilement",
    Geste.CLAVIER: "Clavier virtuel",
    Geste.MAIN_OUVERTE: "Vue des fenetres",
    Geste.POING: "Poing (pause)",
}

# Gestes à maintenir : geste -> nom du réglage de durée.
GESTES_MAINTENUS = {
    Geste.CLAVIER: "maintien_clavier",
    Geste.MAIN_OUVERTE: "maintien_main_ouverte",
    Geste.POING: "maintien_poing",
}


class Mode(str, Enum):
    """État affiché par l'anneau de l'overlay."""

    CACHE = "cache"              # aucune main
    DEPLACEMENT = "deplacement"  # cyan
    FIGE = "fige"                # bleu : curseur figé (majeur levé)
    CLIC = "clic"                # vert
    DEFILEMENT = "defilement"    # orange
    CLIC_DROIT = "clic_droit"    # violet
    MAINTIEN = "maintien"        # jaune + arc
    PAUSE = "pause"              # gris


# Types d'actions renvoyées au module mouse_keyboard.
DEPLACER_CURSEUR = "deplacer"  # valeur=1 : placer immédiatement (avant un clic)
GAUCHE_APPUI = "gauche_appui"
GAUCHE_RELACHE = "gauche_relache"
CLIC_DROIT = "clic_droit"
MOLETTE = "molette"
CLAVIER_VIRTUEL = "clavier_virtuel"
VUE_FENETRES = "vue_fenetres"
BASCULER_PAUSE = "basculer_pause"


@dataclass
class Action:
    type: str
    x: int = 0
    y: int = 0
    valeur: int = 0


@dataclass
class Resultat:
    """Ce que le moteur renvoie pour une image."""

    actions: list[Action] = field(default_factory=list)
    main_visible: bool = False
    geste: Geste = Geste.AUCUN
    mode: Mode = Mode.CACHE
    progression: float = 0.0
    position: tuple[int, int] | None = None  # position suivie par la main (écran)
    en_pause: bool = False
    elan_tap: float = 0.0  # mouvement récent de l'index vers la caméra (diagnostic)


# ----------------------------------------------------------------------------
# Mesures sur la main
# ----------------------------------------------------------------------------


@dataclass
class Mesures:
    taille: float
    tendu: dict[str, bool]   # doigts longs + "pouce"
    replie: dict[str, bool]  # doigts longs (repli franc, voir doc ci-dessous)
    pincement: dict[str, float]  # distance pouce <-> bout du doigt (normalisée)
    ecart_moyen: float       # écart moyen entre bouts de doigts voisins
    signal_tap: float        # grandit quand l'index s'incline vers la caméra
    points: list[tuple[float, float]]  # points en pixels de l'image


def _distance(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def mesurer(points_normalises: Sequence[Sequence[float]], largeur: int, hauteur: int,
            cfg: Config) -> Mesures | None:
    """Calcule les mesures utiles à partir des 21 points normalisés.

    Toutes les distances sont en pixels puis divisées par la taille de la main
    (poignet -> base du majeur) : les seuils marchent à toutes les distances.
    """
    if len(points_normalises) != 21:
        return None
    pts = [(float(p[0]) * largeur, float(p[1]) * hauteur) for p in points_normalises]
    # Profondeur MediaPipe (plus petit = plus près de la caméra), à l'échelle de x.
    prof = [float(p[2]) * largeur if len(p) > 2 else 0.0 for p in points_normalises]
    taille = _distance(pts[POIGNET], pts[MAJEUR_BASE])
    if taille < 1e-6:
        return None
    poignet = pts[POIGNET]

    def d(i: int, j: int) -> float:
        return _distance(pts[i], pts[j]) / taille

    tendu: dict[str, bool] = {}
    replie: dict[str, bool] = {}
    for nom, (base, pip, bout) in DOIGTS.items():
        d_bout = _distance(poignet, pts[bout])
        # Tendu : le bout est nettement plus loin du poignet que l'articulation PIP.
        tendu[nom] = d_bout > _distance(poignet, pts[pip]) * cfg.ratio_doigt_tendu
        # Replié (repli franc, comme dans un poing) : non tendu ET le bout est
        # revenu au niveau de la base du doigt.
        replie[nom] = (not tendu[nom]) and d_bout < _distance(poignet, pts[base]) * cfg.ratio_doigt_replie
    # Pouce : tendu si son bout est plus loin de la base de l'auriculaire que l'articulation IP.
    tendu["pouce"] = d(POUCE_BOUT, AURICULAIRE_BASE) > d(POUCE_IP, AURICULAIRE_BASE)

    # Signal du « tap » : quand l'index bascule vers la caméra, il paraît plus
    # court à l'image (2D) et son bout se rapproche de la caméra (z).
    longueur_index = d(INDEX_BASE, INDEX_BOUT)
    avance_index = (prof[INDEX_BASE] - prof[INDEX_BOUT]) / taille
    signal_tap = cfg.tap_poids_profondeur * avance_index - longueur_index

    pincement = {nom: d(POUCE_BOUT, bout) for nom, bout in DOIGTS_PINCABLES.items()}
    ecarts = [d(INDEX_BOUT, MAJEUR_BOUT), d(MAJEUR_BOUT, ANNULAIRE_BOUT),
              d(ANNULAIRE_BOUT, AURICULAIRE_BOUT)]
    return Mesures(
        taille=taille,
        tendu=tendu,
        replie=replie,
        pincement=pincement,
        ecart_moyen=sum(ecarts) / len(ecarts),
        signal_tap=signal_tap,
        points=pts,
    )


class SuiviPincement:
    """Détecte quel doigt est pincé avec le pouce, avec hystérésis.

    Entrée sous `pincement_entree`, sortie au-delà de `pincement_sortie`.
    Si plusieurs doigts sont proches du pouce, seul le plus proche compte.
    Un pincement n'est valide que si l'index n'est pas replié, et un doigt
    replié ne peut pas être « pincé » (sur de vraies images, le pouce replié
    repose souvent sur le bout du majeur ou de l'annulaire repliés).
    """

    def __init__(self) -> None:
        self.doigt: str | None = None

    def reinitialiser(self) -> None:
        self.doigt = None

    def mettre_a_jour(self, m: Mesures, cfg: Config) -> str | None:
        if m.replie["index"]:
            self.doigt = None
            return None
        if self.doigt is not None:
            if m.pincement[self.doigt] <= cfg.pincement_sortie and not m.replie[self.doigt]:
                return self.doigt  # toujours pincé (hystérésis)
            self.doigt = None
        candidats = {n: d for n, d in m.pincement.items() if not m.replie[n]}
        if candidats:
            plus_proche = min(candidats, key=candidats.get)
            if candidats[plus_proche] < cfg.pincement_entree:
                self.doigt = plus_proche
        return self.doigt


def classer(m: Mesures, doigt_pince: str | None, en_pause: bool, cfg: Config) -> Geste:
    """Geste brut de l'image, selon l'ordre de priorité."""
    t, r = m.tendu, m.replie
    # 1. Le poing est testé EN PREMIER.
    if all(r[n] for n in DOIGTS):
        return Geste.POING
    # 2. En pause, seul le poing compte.
    if en_pause:
        return Geste.AUCUN
    # 3. Clavier virtuel : pouce + annulaire.
    if doigt_pince == "annulaire":
        return Geste.CLAVIER
    # 4. Main grande ouverte : 5 doigts tendus et écartés.
    if all(t[n] for n in ("pouce", "index", "majeur", "annulaire", "auriculaire")) \
            and m.ecart_moyen > cfg.ecart_main_ouverte:
        return Geste.MAIN_OUVERTE
    # 5. Défilement : trois doigts (index + majeur + annulaire tendus, auriculaire replié).
    if t["index"] and t["majeur"] and t["annulaire"] and not t["auriculaire"]:
        return Geste.DEFILER
    # 6. Clic droit : pouce + majeur.
    if doigt_pince == "majeur":
        return Geste.CLIC_DROIT
    # 7. Curseur figé : index + majeur levés (annulaire et auriculaire repliés).
    #    On vise avec l'index, on lève le majeur, puis un tap de l'index clique.
    if t["index"] and t["majeur"] and not t["annulaire"] and not t["auriculaire"]:
        return Geste.FIGER
    # 8. Déplacement : index seul tendu. (Le clic gauche est un « tap » de
    #    l'index, détecté par DetecteurTap, ici ou en curseur figé.)
    if t["index"] and not t["majeur"] and not t["annulaire"] and not t["auriculaire"]:
        return Geste.DEPLACER
    return Geste.AUCUN


# ----------------------------------------------------------------------------
# Détection du « tap » (petit mouvement sec de l'index vers la caméra)
# ----------------------------------------------------------------------------


class EtatTap(str, Enum):
    REPOS = "repos"
    ALLER = "aller"      # l'index part vers la caméra (on attend son retour)
    APPUYE = "appuye"    # maintenu : glisser-déposer en cours


class DetecteurTap:
    """Reconnaît un mouvement SEC de l'index vers la caméra puis son retour.

    - « élan » = combien le signal a monté pendant les `tap_fenetre` dernières
      secondes. Un mouvement lent (main qui tourne doucement) ne monte pas assez
      vite : il est ignoré.
    - Si l'élan dépasse `tap_seuil` : début du tap (le curseur se fige).
    - Si l'index revient (à mi-chemin) : clic.
    - S'il reste incliné plus de `delai_deblocage_glisser` : bouton enfoncé et
      glisser-déposer, jusqu'au retour de l'index.
    - Mouvement trop ample ou index replié : c'est un poing qui se ferme, annulé.
    """

    def __init__(self) -> None:
        self.reinitialiser()

    def reinitialiser(self) -> None:
        self.etat = EtatTap.REPOS
        self._historique: deque[tuple[float, float]] = deque()
        self._lisse: float | None = None
        self.t_debut = 0.0       # moment où l'index a commencé à partir
        self.t_detection = 0.0
        self._reference = 0.0
        self._sommet = 0.0
        self._pret_a = 0.0       # pas de nouveau tap avant ce moment
        self.elan = 0.0

    def oublier(self, t: float, delai: float = 0.0) -> None:
        """Repart de zéro (après un clic, une annulation…)."""
        self.etat = EtatTap.REPOS
        self._historique.clear()
        self._pret_a = max(self._pret_a, t + delai)

    def mettre_a_jour(self, signal: float, t: float, index_replie: bool, autorise: bool,
                      cfg: Config) -> str | None:
        """Renvoie "debut", "clic", "appui", "relache", "annule" ou None."""
        # Léger lissage contre le bruit de MediaPipe.
        self._lisse = signal if self._lisse is None else 0.4 * self._lisse + 0.6 * signal
        s = self._lisse
        self._historique.append((t, s))
        while self._historique and t - self._historique[0][0] > cfg.tap_fenetre:
            self._historique.popleft()
        t_min, s_min = min(self._historique, key=lambda e: e[1])
        self.elan = s - s_min

        if self.etat == EtatTap.REPOS:
            if autorise and t >= self._pret_a and not index_replie and self.elan > cfg.tap_seuil:
                self.etat = EtatTap.ALLER
                self.t_debut, self.t_detection = t_min, t
                self._reference, self._sommet = s_min, s
                return "debut"
            return None

        self._sommet = max(self._sommet, s)
        amplitude = self._sommet - self._reference
        revenu = s <= self._reference + cfg.tap_retour * amplitude

        if self.etat == EtatTap.ALLER:
            if index_replie or amplitude > cfg.tap_amplitude_max:
                self.oublier(t, cfg.tap_intervalle_min)
                return "annule"
            if revenu:
                self.oublier(t, cfg.tap_intervalle_min)
                return "clic"
            if t - self.t_detection >= cfg.delai_deblocage_glisser:
                self.etat = EtatTap.APPUYE
                return "appui"
            return None

        # APPUYE (glisser-déposer)
        if revenu or index_replie:
            self.oublier(t, cfg.tap_intervalle_min)
            return "relache"
        return None


# ----------------------------------------------------------------------------
# Moteur principal
# ----------------------------------------------------------------------------


class MoteurGestes:
    """Transforme la suite des positions de la main en actions souris/clavier."""

    def __init__(self, cfg: Config, largeur_ecran: int, hauteur_ecran: int):
        self.cfg = cfg
        self.largeur_ecran = largeur_ecran
        self.hauteur_ecran = hauteur_ecran
        self.filtre = OneEuroFilter2D(cfg.filtre_min_cutoff, cfg.filtre_beta, cfg.filtre_d_cutoff)
        self.pincement = SuiviPincement()
        self.tap = DetecteurTap()
        self.en_pause = False
        self.curseur: tuple[int, int] | None = None  # dernière position envoyée
        self.bouton_gauche_enfonce = False
        self._historique_curseur: deque[tuple[float, tuple[int, int]]] = deque()
        self._dernier_clic: tuple[float, tuple[int, int]] | None = None
        self._reinitialiser_main()

    # -- réglages ---------------------------------------------------------

    def appliquer_config(self, cfg: Config) -> None:
        self.cfg = cfg
        self.filtre.regler(cfg.filtre_min_cutoff, cfg.filtre_beta, cfg.filtre_d_cutoff)

    # -- état interne ------------------------------------------------------

    def _reinitialiser_main(self) -> None:
        self.stable = Geste.AUCUN
        self._candidat = Geste.AUCUN
        self._compteur = 0
        self._t_candidat = 0.0
        self._debut_geste = 0.0
        self._maintien_fait = False
        self._fin_gel = -1.0          # gel du curseur après un clic / relâchement
        self._flash_jusqu_a = -1.0    # flash violet du clic droit
        self._flash_clic_jusqu_a = -1.0  # flash vert du clic gauche
        self._neutre_y = 0.0          # point neutre du défilement
        self._cumul_molette = 0.0
        self._y_index = 0.0
        self._y_majeur = 0.0
        self._y_annulaire = 0.0
        self._t_prec: float | None = None
        self._bougeait = False
        self._decalage_debut = (0.0, 0.0)
        self._decalage_t0 = 0.0
        self._decalage_decroit = False
        self.pincement.reinitialiser()
        self.tap.reinitialiser()
        self.filtre.reinitialiser()
        self._historique_curseur.clear()

    def _relacher_bouton(self, actions: list[Action]) -> None:
        if self.bouton_gauche_enfonce:
            actions.append(Action(GAUCHE_RELACHE))
            self.bouton_gauche_enfonce = False

    def definir_pause(self, en_pause: bool, t: float) -> list[Action]:
        """Pause demandée de l'extérieur (raccourci clavier, menu)."""
        actions: list[Action] = []
        if en_pause != self.en_pause:
            self._quitter_geste(self.stable, t, actions)
            self.stable = Geste.AUCUN
            self._candidat, self._compteur = Geste.AUCUN, 0
            self.en_pause = en_pause
            self._relacher_bouton(actions)
            self.tap.oublier(t)
        return actions

    # -- transitions entre gestes stables -------------------------------------

    def _quitter_geste(self, geste: Geste, t: float, actions: list[Action]) -> None:
        if geste == Geste.CLIC_GAUCHE:
            self._relacher_bouton(actions)
            self._fin_gel = t + self.cfg.gel_apres_relachement
        elif geste == Geste.CLIC_DROIT:
            self._fin_gel = t + self.cfg.gel_apres_relachement
        if geste in (Geste.DEPLACER, Geste.FIGER, Geste.CLIC_GAUCHE):
            self.tap.oublier(t)

    def _entrer_geste(self, geste: Geste, t: float, actions: list[Action]) -> None:
        self._debut_geste = t
        self._maintien_fait = False
        if geste == Geste.CLIC_DROIT:
            if self.curseur is not None:
                actions.append(Action(DEPLACER_CURSEUR, *self.curseur, valeur=1))
            actions.append(Action(CLIC_DROIT))
            self._flash_jusqu_a = t + self.cfg.duree_flash_clic_droit
        elif geste == Geste.DEFILER:
            self._neutre_y = self._hauteur_defilement()
            self._cumul_molette = 0.0
        elif geste == Geste.FIGER:
            # Le majeur met ~0,1 s à être reconnu : on ramène le curseur là où il
            # était quand le majeur a commencé à se lever (la main a pu bouger).
            position = self._curseur_a(self._t_candidat - 0.05)
            if position is not None and position != self.curseur:
                self.curseur = position
                actions.append(Action(DEPLACER_CURSEUR, *position))

    def _changer_geste(self, nouveau: Geste, t: float, actions: list[Action]) -> None:
        self._quitter_geste(self.stable, t, actions)
        self.stable = nouveau
        self._entrer_geste(nouveau, t, actions)

    def _hauteur_defilement(self) -> float:
        # Hauteur normalisée (0..1) moyenne des bouts de l'index, du majeur et de l'annulaire.
        return (self._y_index + self._y_majeur + self._y_annulaire) / 3.0

    # -- projection de la main vers l'écran -------------------------------------

    def _vers_ecran(self, x: float, y: float) -> tuple[float, float]:
        c = self.cfg
        u = (x - c.zone_x_min) / (c.zone_x_max - c.zone_x_min)
        v = (y - c.zone_y_min) / (c.zone_y_max - c.zone_y_min)
        u = min(max(u, 0.0), 1.0)
        v = min(max(v, 0.0), 1.0)
        return u * (self.largeur_ecran - 1), v * (self.hauteur_ecran - 1)

    def _borner(self, x: float, y: float) -> tuple[int, int]:
        xi = int(round(min(max(x, 0), self.largeur_ecran - 1)))
        yi = int(round(min(max(y, 0), self.hauteur_ecran - 1)))
        return xi, yi

    def _curseur_a(self, t: float) -> tuple[int, int] | None:
        """Position du curseur à l'instant t (pour cliquer là où était le
        curseur AVANT le début du tap, même s'il a un peu bougé depuis)."""
        position = self.curseur
        for instant, pos in reversed(self._historique_curseur):
            position = pos
            if instant <= t:
                break
        return position

    # -- boucle principale -----------------------------------------------------

    def mettre_a_jour(self, points: Sequence[Sequence[float]] | None, t: float,
                      largeur_image: int = 640, hauteur_image: int = 480) -> Resultat:
        """Traite une image. `points` = 21 points normalisés, ou None sans main."""
        actions: list[Action] = []
        cfg = self.cfg

        # --- Aucune main : on ne touche à rien, on relâche le bouton si besoin.
        m = mesurer(points, largeur_image, hauteur_image, cfg) if points is not None else None
        if m is None:
            self._relacher_bouton(actions)
            self._reinitialiser_main()
            return Resultat(actions=actions, main_visible=False, mode=Mode.CACHE,
                            en_pause=self.en_pause)

        dt = 0.0 if self._t_prec is None else min(max(t - self._t_prec, 0.0), 0.1)
        self._t_prec = t
        self._y_index = float(points[INDEX_BOUT][1])
        self._y_majeur = float(points[MAJEUR_BOUT][1])
        self._y_annulaire = float(points[ANNULAIRE_BOUT][1])

        # --- Geste brut puis stabilisation (N images consécutives identiques).
        doigt = self.pincement.mettre_a_jour(m, cfg)
        brut = classer(m, doigt, self.en_pause, cfg)
        if self.tap.etat != EtatTap.REPOS and brut in (Geste.AUCUN, Geste.DEPLACER, Geste.FIGER):
            # Pendant un tap, l'index incliné peut sembler « non tendu » :
            # on garde le geste en cours.
            brut = self.stable
        if brut == self._candidat:
            self._compteur += 1
        else:
            self._candidat, self._compteur = brut, 1
            self._t_candidat = t
        if self._compteur >= cfg.images_stables and brut != self.stable:
            self._changer_geste(brut, t, actions)

        # --- Gestes à maintenir (clavier, main ouverte, poing).
        progression = 0.0
        if self.stable in GESTES_MAINTENUS and not self._maintien_fait:
            duree = getattr(cfg, GESTES_MAINTENUS[self.stable])
            progression = min((t - self._debut_geste) / duree, 1.0) if duree > 0 else 1.0
            if progression >= 1.0:
                self._maintien_fait = True  # il faudra quitter le geste pour recommencer
                progression = 0.0
                if self.stable == Geste.POING:
                    self.en_pause = not self.en_pause
                    self._relacher_bouton(actions)
                    actions.append(Action(BASCULER_PAUSE))
                elif self.stable == Geste.CLAVIER:
                    actions.append(Action(CLAVIER_VIRTUEL))
                elif self.stable == Geste.MAIN_OUVERTE:
                    actions.append(Action(VUE_FENETRES))

        # --- Clic gauche par « tap » de l'index.
        autorise = not self.en_pause and self.stable in (Geste.DEPLACER, Geste.FIGER)
        evenement = self.tap.mettre_a_jour(m.signal_tap, t, m.replie["index"], autorise, cfg)
        if not self.en_pause:
            self._gerer_tap(evenement, t, actions)

        # --- Position demandée par la main (base de l'index, filtrée).
        cible = self._vers_ecran(*points[POINT_CURSEUR][:2])
        fx, fy = self.filtre(cible[0], cible[1], t)

        if not self.en_pause:
            self._gerer_curseur(fx, fy, t, actions)
            if self.stable == Geste.DEFILER:
                self._gerer_defilement(dt, actions)

        position = self._borner(fx, fy) if self.en_pause or self.curseur is None else self.curseur
        return Resultat(
            actions=actions,
            main_visible=True,
            geste=self.stable,
            mode=self._mode(t, progression),
            progression=progression,
            position=position,
            en_pause=self.en_pause,
            elan_tap=self.tap.elan,
        )

    def _gerer_tap(self, evenement: str | None, t: float, actions: list[Action]) -> None:
        cfg = self.cfg
        if evenement == "debut":
            # On revient là où était le curseur au tout début du mouvement.
            position = self._curseur_a(self.tap.t_debut)
            # Double-clic : si le clic précédent est tout récent et tout proche,
            # on clique exactement au même endroit (sinon Windows ne le reconnaît pas).
            if self._dernier_clic is not None and position is not None:
                t_clic, pos_clic = self._dernier_clic
                if t - t_clic < cfg.double_clic_delai and \
                        math.dist(pos_clic, position) < cfg.double_clic_distance:
                    position = pos_clic
            if position is not None:
                self.curseur = position
        elif evenement == "clic":
            if self.curseur is not None:
                actions.append(Action(DEPLACER_CURSEUR, *self.curseur, valeur=1))
            actions.append(Action(GAUCHE_APPUI))
            actions.append(Action(GAUCHE_RELACHE))
            self._dernier_clic = (t, self.curseur) if self.curseur is not None else None
            self._fin_gel = t + cfg.gel_apres_relachement
            self._flash_clic_jusqu_a = t + cfg.duree_flash_clic_droit
        elif evenement == "appui":
            if self.curseur is not None:
                actions.append(Action(DEPLACER_CURSEUR, *self.curseur, valeur=1))
            actions.append(Action(GAUCHE_APPUI))
            self.bouton_gauche_enfonce = True
            self.stable = Geste.CLIC_GAUCHE
            self._candidat, self._compteur = Geste.CLIC_GAUCHE, cfg.images_stables
            self._debut_geste = t
        elif evenement == "relache" and self.stable == Geste.CLIC_GAUCHE:
            self._relacher_bouton(actions)
            self._fin_gel = t + cfg.gel_apres_relachement
            self.stable = Geste.DEPLACER
            self._candidat, self._compteur = Geste.DEPLACER, cfg.images_stables

    def _gerer_curseur(self, fx: float, fy: float, t: float, actions: list[Action]) -> None:
        cfg = self.cfg
        glisser = self.stable == Geste.CLIC_GAUCHE
        peut_bouger = self.stable == Geste.DEPLACER or glisser
        # Curseur figé pendant l'aller d'un tap et juste après un clic.
        if self.tap.etat == EtatTap.ALLER or t < self._fin_gel:
            peut_bouger = False

        if not peut_bouger:
            self._bougeait = False
        else:
            if not self._bougeait:
                # Reprise du mouvement : décalage pour éviter tout saut.
                if self.curseur is None:
                    self._decalage_debut = (0.0, 0.0)
                else:
                    self._decalage_debut = (self.curseur[0] - fx, self.curseur[1] - fy)
                self._decalage_t0 = t
                # Pendant un glisser, le décalage est conservé ; sinon il revient
                # doucement à zéro.
                self._decalage_decroit = not glisser
                self._bougeait = True

            if self._decalage_decroit and cfg.retour_decalage > 0:
                k = max(0.0, 1.0 - (t - self._decalage_t0) / cfg.retour_decalage)
                k = k * k * (3 - 2 * k)  # courbe douce (pas d'à-coup en fin de retour)
            elif self._decalage_decroit:
                k = 0.0
            else:
                k = 1.0
            dx, dy = self._decalage_debut[0] * k, self._decalage_debut[1] * k
            nouveau = self._borner(fx + dx, fy + dy)
            if nouveau != self.curseur:
                self.curseur = nouveau
                actions.append(Action(DEPLACER_CURSEUR, *nouveau))

        # Historique court des positions (pour le retour au début d'un tap).
        if self.curseur is not None:
            self._historique_curseur.append((t, self.curseur))
            while self._historique_curseur and t - self._historique_curseur[0][0] > 1.0:
                self._historique_curseur.popleft()

    def _gerer_defilement(self, dt: float, actions: list[Action]) -> None:
        """Joystick vertical : monter la main = défiler vers le haut."""
        cfg = self.cfg
        ecart = self._neutre_y - self._hauteur_defilement()  # positif si la main est montée
        if abs(ecart) <= cfg.zone_morte_defilement:
            return
        vitesse = math.copysign(abs(ecart) - cfg.zone_morte_defilement, ecart) * cfg.vitesse_defilement
        self._cumul_molette += vitesse * dt
        crans = int(self._cumul_molette)  # petites valeurs = défilement fluide
        if crans:
            self._cumul_molette -= crans
            actions.append(Action(MOLETTE, valeur=crans))

    def _mode(self, t: float, progression: float) -> Mode:
        if t < self._flash_jusqu_a:
            return Mode.CLIC_DROIT
        if self.stable in GESTES_MAINTENUS and not self._maintien_fait and progression > 0:
            return Mode.MAINTIEN
        if self.en_pause:
            return Mode.PAUSE
        if self.bouton_gauche_enfonce or self.tap.etat != EtatTap.REPOS \
                or t < self._flash_clic_jusqu_a:
            return Mode.CLIC
        if self.stable == Geste.DEFILER:
            return Mode.DEFILEMENT
        if self.stable == Geste.FIGER:
            return Mode.FIGE
        return Mode.DEPLACEMENT

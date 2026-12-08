"""Reconnaissance des gestes et logique de commande.

Ce module ne dépend NI de la caméra NI de Windows : il reçoit les 21 points
de la main (coordonnées normalisées 0..1, image déjà retournée en miroir) et
renvoie une liste d'actions abstraites (déplacer, appuyer, molette…) que le
module mouse_keyboard exécute. Il peut donc être testé avec des mains simulées.

Numérotation MediaPipe des 21 points :
  0 poignet
  1-4 pouce (4 = bout, 3 = articulation IP)
  5-8 index (5 = base, 6 = PIP, 8 = bout)
  9-12 majeur (9 = base, 10 = PIP, 12 = bout)
  13-16 annulaire, 17-20 auriculaire
"""

from __future__ import annotations

import math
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

# Pour chaque doigt long : (base, articulation PIP, bout).
DOIGTS = {
    "index": (INDEX_BASE, INDEX_PIP, INDEX_BOUT),
    "majeur": (MAJEUR_BASE, MAJEUR_PIP, MAJEUR_BOUT),
    "annulaire": (ANNULAIRE_BASE, ANNULAIRE_PIP, ANNULAIRE_BOUT),
    "auriculaire": (AURICULAIRE_BASE, AURICULAIRE_PIP, AURICULAIRE_BOUT),
}

# Doigts qui peuvent être pincés avec le pouce, avec le point de leur bout.
DOIGTS_PINCABLES = {"index": INDEX_BOUT, "majeur": MAJEUR_BOUT, "annulaire": ANNULAIRE_BOUT}


class Geste(str, Enum):
    AUCUN = "aucun"
    DEPLACER = "deplacer"
    CLIC_GAUCHE = "clic_gauche"
    CLIC_DROIT = "clic_droit"
    DEFILER = "defiler"
    CLAVIER = "clavier"
    MAIN_OUVERTE = "main_ouverte"
    POING = "poing"


# Libellés sans accents (OpenCV ne sait pas dessiner les accents).
LIBELLES = {
    Geste.AUCUN: "Aucun geste",
    Geste.DEPLACER: "Deplacer",
    Geste.CLIC_GAUCHE: "Clic gauche / glisser",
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

    CACHE = "cache"          # aucune main
    DEPLACEMENT = "deplacement"  # cyan
    CLIC = "clic"            # vert
    DEFILEMENT = "defilement"  # orange
    CLIC_DROIT = "clic_droit"  # violet
    MAINTIEN = "maintien"    # jaune + arc
    PAUSE = "pause"          # gris


# Types d'actions renvoyées au module mouse_keyboard.
DEPLACER_CURSEUR = "deplacer"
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


# ----------------------------------------------------------------------------
# Mesures sur la main
# ----------------------------------------------------------------------------


@dataclass
class Mesures:
    taille: float
    tendu: dict[str, bool]   # doigts longs + "pouce"
    replie: dict[str, bool]  # doigts longs (repli franc, voir doc ci-dessous)
    pincement: dict[str, float]  # distance pouce <-> bout du doigt (normalisée)
    ecart_index_majeur: float
    ecart_moyen: float       # écart moyen entre bouts de doigts voisins
    points: list[tuple[float, float]]  # points en pixels de l'image


def _distance(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def mesurer(points_normalises: Sequence[Sequence[float]], largeur: int, hauteur: int,
            cfg: Config) -> Mesures | None:
    """Calcule les mesures utiles à partir des 21 points normalisés.

    Toutes les distances sont en pixels puis divisées par la taille de la main
    (poignet -> base du majeur) : les seuils marchent à toutes les distances.
    """
    pts = [(float(p[0]) * largeur, float(p[1]) * hauteur) for p in points_normalises]
    if len(pts) != 21:
        return None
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
        # revenu au niveau de la base du doigt. Un index courbé pour pincer
        # (bout au-dessus de sa base) n'est donc PAS considéré comme replié.
        replie[nom] = (not tendu[nom]) and d_bout < _distance(poignet, pts[base]) * cfg.ratio_doigt_replie
    # Pouce : tendu si son bout est plus loin de la base de l'auriculaire que l'articulation IP.
    tendu["pouce"] = d(POUCE_BOUT, AURICULAIRE_BASE) > d(POUCE_IP, AURICULAIRE_BASE)

    pincement = {nom: d(POUCE_BOUT, bout) for nom, bout in DOIGTS_PINCABLES.items()}
    ecarts = [d(INDEX_BOUT, MAJEUR_BOUT), d(MAJEUR_BOUT, ANNULAIRE_BOUT),
              d(ANNULAIRE_BOUT, AURICULAIRE_BOUT)]
    return Mesures(
        taille=taille,
        tendu=tendu,
        replie=replie,
        pincement=pincement,
        ecart_index_majeur=ecarts[0],
        ecart_moyen=sum(ecarts) / len(ecarts),
        points=pts,
    )


class SuiviPincement:
    """Détecte quel doigt est pincé avec le pouce, avec hystérésis.

    Entrée sous `pincement_entree`, sortie au-delà de `pincement_sortie`.
    Si plusieurs doigts sont proches du pouce, seul le plus proche compte.
    Un pincement n'est valide que si l'index n'est pas replié (un poing qui se
    ferme ne doit jamais provoquer de clic).

    De plus, un doigt replié ne peut pas être « pincé » : sur de vraies images,
    le pouce replié repose souvent sur le bout du majeur ou de l'annulaire
    repliés (index pointé, signe V). Sans cette règle, montrer l'index
    déclencherait un clic droit et le signe V ouvrirait le clavier.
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
    """Geste brut de l'image, selon l'ordre de priorité imposé."""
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
    # 5. Défilement : index + majeur tendus et collés, annulaire + auriculaire repliés.
    if t["index"] and t["majeur"] and not t["annulaire"] and not t["auriculaire"] \
            and m.ecart_index_majeur < cfg.ecart_index_majeur_defilement:
        return Geste.DEFILER
    # 6. Clic droit : pouce + majeur.
    if doigt_pince == "majeur":
        return Geste.CLIC_DROIT
    # 7. Clic gauche / glisser : pouce + index.
    if doigt_pince == "index":
        return Geste.CLIC_GAUCHE
    # 8. Déplacement : index seul tendu.
    if t["index"] and not t["majeur"] and not t["annulaire"] and not t["auriculaire"]:
        return Geste.DEPLACER
    return Geste.AUCUN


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
        self.en_pause = False
        self.curseur: tuple[int, int] | None = None  # dernière position envoyée
        self.bouton_gauche_enfonce = False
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
        self._debut_geste = 0.0
        self._maintien_fait = False
        self._debut_pincement = 0.0
        self._fin_gel = -1.0          # gel du curseur après un relâchement
        self._flash_jusqu_a = -1.0    # flash violet du clic droit
        self._neutre_y = 0.0          # point neutre du défilement
        self._cumul_molette = 0.0
        self._y_index = 0.0
        self._y_majeur = 0.0
        self._t_prec: float | None = None
        self._bougeait = False
        self._decalage = (0.0, 0.0)
        self._decalage_debut = (0.0, 0.0)
        self._decalage_t0 = 0.0
        self._decalage_decroit = False
        self.pincement.reinitialiser()
        self.filtre.reinitialiser()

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
        return actions

    # -- transitions entre gestes stables -------------------------------------

    def _quitter_geste(self, geste: Geste, t: float, actions: list[Action]) -> None:
        if geste == Geste.CLIC_GAUCHE:
            self._relacher_bouton(actions)
            self._fin_gel = t + self.cfg.gel_apres_relachement
        elif geste == Geste.CLIC_DROIT:
            self._fin_gel = t + self.cfg.gel_apres_relachement

    def _entrer_geste(self, geste: Geste, m: Mesures, t: float, actions: list[Action]) -> None:
        self._debut_geste = t
        self._maintien_fait = False
        if geste == Geste.CLIC_GAUCHE:
            if self.curseur is not None:
                actions.append(Action(DEPLACER_CURSEUR, *self.curseur))
            actions.append(Action(GAUCHE_APPUI))
            self.bouton_gauche_enfonce = True
            self._debut_pincement = t
        elif geste == Geste.CLIC_DROIT:
            actions.append(Action(CLIC_DROIT))
            self._flash_jusqu_a = t + self.cfg.duree_flash_clic_droit
        elif geste == Geste.DEFILER:
            self._neutre_y = self._hauteur_defilement()
            self._cumul_molette = 0.0

    def _hauteur_defilement(self) -> float:
        # Hauteur normalisée (0..1) du milieu des bouts de l'index et du majeur.
        return (self._y_index + self._y_majeur) / 2.0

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

        # --- Geste brut puis stabilisation (N images consécutives identiques).
        doigt = self.pincement.mettre_a_jour(m, cfg)
        brut = classer(m, doigt, self.en_pause, cfg)
        if brut == self._candidat:
            self._compteur += 1
        else:
            self._candidat, self._compteur = brut, 1
        if self._compteur >= cfg.images_stables and brut != self.stable:
            self._quitter_geste(self.stable, t, actions)
            self.stable = brut
            self._entrer_geste(brut, m, t, actions)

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

        # --- Position du curseur demandée par la main (bout de l'index, filtré).
        cible = self._vers_ecran(*points[INDEX_BOUT][:2])
        fx, fy = self.filtre(cible[0], cible[1], t)

        if not self.en_pause:
            self._gerer_curseur(m, fx, fy, t, actions)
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
        )

    def _gerer_curseur(self, m: Mesures, fx: float, fy: float, t: float,
                       actions: list[Action]) -> None:
        cfg = self.cfg
        glisser = (self.stable == Geste.CLIC_GAUCHE
                   and t - self._debut_pincement >= cfg.delai_deblocage_glisser)
        peut_bouger = self.stable == Geste.DEPLACER or glisser
        # Anti-tremblement : curseur figé quand le pouce s'approche de l'index,
        # et pendant un court instant après un relâchement.
        if self.stable == Geste.DEPLACER and m.pincement["index"] < cfg.distance_gel_clic:
            peut_bouger = False
        if t < self._fin_gel:
            peut_bouger = False

        if not peut_bouger:
            self._bougeait = False
            return

        if not self._bougeait:
            # Reprise du mouvement : on calcule un décalage pour éviter tout saut.
            if self.curseur is None:
                self._decalage_debut = (0.0, 0.0)
            else:
                self._decalage_debut = (self.curseur[0] - fx, self.curseur[1] - fy)
            self._decalage_t0 = t
            # Pendant un glisser, le décalage est conservé ; sinon il revient à zéro.
            self._decalage_decroit = not glisser
            self._bougeait = True

        if self._decalage_decroit and cfg.retour_decalage > 0:
            k = max(0.0, 1.0 - (t - self._decalage_t0) / cfg.retour_decalage)
        elif self._decalage_decroit:
            k = 0.0
        else:
            k = 1.0
        dx, dy = self._decalage_debut[0] * k, self._decalage_debut[1] * k
        nouveau = self._borner(fx + dx, fy + dy)
        if nouveau != self.curseur:
            self.curseur = nouveau
            actions.append(Action(DEPLACER_CURSEUR, *nouveau))

    def _gerer_defilement(self, dt: float, actions: list[Action]) -> None:
        """Joystick vertical : monter la main = défiler vers le haut."""
        cfg = self.cfg
        y = self._hauteur_defilement()
        ecart = self._neutre_y - y  # positif si la main est montée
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
        if self.bouton_gauche_enfonce:
            return Mode.CLIC
        if self.stable == Geste.DEFILER:
            return Mode.DEFILEMENT
        return Mode.DEPLACEMENT

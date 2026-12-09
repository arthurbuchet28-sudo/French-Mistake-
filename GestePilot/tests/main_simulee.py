"""Fabrique de mains simulées (21 points) pour les tests.

On construit la main en pixels d'une image 640x480, doigts vers le haut,
paume face à la caméra, puis on convertit en coordonnées normalisées (0..1)
comme le ferait MediaPipe. `S` = taille de la main (poignet -> base du majeur).
"""

from __future__ import annotations

import math

LARGEUR, HAUTEUR = 640, 480

# Bases des doigts relatives au poignet, en fraction de S (y vers le haut = négatif).
BASES = {"index": (-0.25, -0.95), "majeur": (0.0, -1.0),
         "annulaire": (0.22, -0.95), "auriculaire": (0.42, -0.85)}
INDICES = {"index": (5, 6, 7, 8), "majeur": (9, 10, 11, 12),
           "annulaire": (13, 14, 15, 16), "auriculaire": (17, 18, 19, 20)}
# Angles (degrés) des doigts écartés pour la main grande ouverte.
ANGLES_ECARTES = {"index": -12, "majeur": 0, "annulaire": 10, "auriculaire": 22}


def main(doigts=None, pouce="tendu", ecartes=False, centre=(320, 420), S=100.0,
         remplacer=None, normaliser=True):
    """Renvoie 21 points.

    doigts : dict nom -> "tendu" | "replie" | "mi" (à moitié plié, ni tendu ni replié)
    pouce : "tendu" | "replie"
    remplacer : dict indice -> (x, y) relatif au poignet, en fraction de S
    """
    etats = {"index": "tendu", "majeur": "tendu", "annulaire": "tendu", "auriculaire": "tendu"}
    etats.update(doigts or {})
    rel = [(0.0, 0.0)] * 21
    rel[0] = (0.0, 0.0)
    # Pouce
    if pouce == "tendu":
        rel[1], rel[2], rel[3], rel[4] = (-0.30, -0.20), (-0.55, -0.45), (-0.70, -0.65), (-0.80, -0.85)
    else:  # replié en travers de la paume
        rel[1], rel[2], rel[3], rel[4] = (-0.30, -0.20), (-0.40, -0.45), (-0.20, -0.60), (0.10, -0.60)
    for nom, (bx, by) in BASES.items():
        i_base, i_pip, i_dip, i_bout = INDICES[nom]
        angle = math.radians(ANGLES_ECARTES[nom] if ecartes else 0)
        ux, uy = math.sin(angle), -math.cos(angle)
        rel[i_base] = (bx, by)
        etat = etats[nom]
        if etat == "tendu":
            rel[i_pip] = (bx + 0.45 * ux, by + 0.45 * uy)
            rel[i_dip] = (bx + 0.70 * ux, by + 0.70 * uy)
            rel[i_bout] = (bx + 0.90 * ux, by + 0.90 * uy)
        elif etat == "replie":  # poing : bout ramené dans la paume
            rel[i_pip] = (bx, by - 0.30)
            rel[i_dip] = (bx, by - 0.10)
            rel[i_bout] = (bx, -0.60)
        elif etat == "mi":  # légèrement plié
            rel[i_pip] = (bx, by - 0.40)
            rel[i_dip] = (bx, by - 0.35)
            rel[i_bout] = (bx, -1.15 if nom != "auriculaire" else -1.05)
        else:
            raise ValueError(etat)
    for i, p in (remplacer or {}).items():
        rel[i] = p
    pts = [(centre[0] + x * S, centre[1] + y * S) for x, y in rel]
    if normaliser:
        return [(x / LARGEUR, y / HAUTEUR) for x, y in pts]
    return pts


def deplacer(centre=(320, 420), S=100.0, ecart_pouce=None):
    """Index tendu seul. `ecart_pouce` approche le bout du pouce du bout de l'index."""
    remplacer = {}
    if ecart_pouce is not None:
        # bout de l'index tendu : (-0.25, -1.85)
        remplacer[4] = (-0.25 - ecart_pouce, -1.85)
    return main({"majeur": "replie", "annulaire": "replie", "auriculaire": "replie"},
                centre=centre, S=S, remplacer=remplacer)


def pincement(doigt, ecart=0.10, centre=(320, 420), S=100.0, autres="tendu"):
    """Pouce pincé avec `doigt` (index, majeur, annulaire), à `ecart` (fraction de S)."""
    bouts = {"index": ((-0.25, -1.35), (-0.35, -1.50), (-0.50, -1.30), (5, 6, 7, 8)),
             "majeur": ((0.0, -1.40), (-0.05, -1.50), (-0.20, -1.35), (9, 10, 11, 12)),
             "annulaire": ((0.22, -1.35), (0.15, -1.45), (0.05, -1.28), (13, 14, 15, 16))}
    pip, dip, bout, (_, i_pip, i_dip, i_bout) = bouts[doigt]
    doigts = {n: autres for n in ("index", "majeur", "annulaire", "auriculaire")}
    remplacer = {i_pip: pip, i_dip: dip, i_bout: bout, 4: (bout[0] - ecart, bout[1])}
    return main(doigts, centre=centre, S=S, remplacer=remplacer)


def defiler(centre=(320, 420), S=100.0):
    """Trois doigts : index + majeur + annulaire tendus, auriculaire replié."""
    return main({"auriculaire": "replie"}, centre=centre, S=S)


def figer(centre=(320, 420), S=100.0, ecartes=False):
    """Index + majeur levés : curseur figé."""
    return main({"annulaire": "replie", "auriculaire": "replie"}, centre=centre, S=S,
                ecartes=ecartes)


def main_ouverte(centre=(320, 420), S=100.0):
    return main(ecartes=True, centre=centre, S=S)


def poing(centre=(320, 420), S=100.0):
    return main({n: "replie" for n in ("index", "majeur", "annulaire", "auriculaire")},
                pouce="replie", centre=centre, S=S)


def interpoler(a, b, k):
    return [(pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k) for pa, pb in zip(a, b)]


def tap(angle, centre=(320, 420), S=100.0, majeur=False):
    """Pose « déplacer » avec l'index incliné de `angle` degrés vers la caméra.

    Vu par la caméra, l'index paraît plus court (cos) et son bout se rapproche
    de la caméra (z négatif, à l'échelle de la largeur de l'image).
    """
    points = figer(centre=centre, S=S) if majeur else deplacer(centre=centre, S=S)
    a = math.radians(angle)
    bx, by = BASES["index"]
    sortie = [(x, y, 0.0) for x, y in points]
    for i, longueur in ((6, 0.45), (7, 0.70), (8, 0.90)):
        x = centre[0] + bx * S
        y = centre[1] + (by - longueur * math.cos(a)) * S
        z = -longueur * math.sin(a) * S
        sortie[i] = (x / LARGEUR, y / HAUTEUR, z / LARGEUR)
    return sortie

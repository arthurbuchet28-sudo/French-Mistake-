"""Curseur visuel : petit anneau coloré affiché par-dessus toutes les fenêtres.

La fenêtre tkinter est sans bordure, toujours au premier plan, à fond
transparent, absente de la barre des tâches et transparente aux clics.
Elle tourne dans le thread principal et se met à jour toutes les ~15 ms.
"""

from __future__ import annotations

import logging
import time
import tkinter as tk

import mouse_keyboard as mk

journal = logging.getLogger("gestepilot.overlay")

DIAMETRE = 36            # diamètre de l'anneau
TAILLE = DIAMETRE + 20   # taille de la fenêtre (place pour l'arc de progression)
COULEUR_CLE = "#010203"  # couleur rendue transparente

COULEURS = {
    "deplacement": "#00E5FF",  # cyan
    "fige": "#2962FF",         # bleu : curseur figé
    "clic": "#00E676",         # vert
    "defilement": "#FF9100",   # orange
    "clic_droit": "#B04DFF",   # violet
    "maintien": "#FFD600",     # jaune
    "pause": "#9E9E9E",        # gris
}


class Overlay:
    def __init__(self, racine: tk.Tk, etat, periode_ms: int = 10, rappel_tick=None):
        self.racine = racine
        self.etat = etat
        self.periode_ms = periode_ms
        self.rappel_tick = rappel_tick  # appelé à chaque tick (icône, arrêt…)
        self._dernier_dessin = None
        self._derniere_pos = None
        self._dernier_topmost = 0.0

        racine.title("GestePilot")
        racine.overrideredirect(True)
        racine.attributes("-topmost", True)
        racine.configure(bg=COULEUR_CLE)
        racine.attributes("-transparentcolor", COULEUR_CLE)
        racine.geometry(f"{TAILLE}x{TAILLE}+-{TAILLE * 3}+-{TAILLE * 3}")
        self.canevas = tk.Canvas(racine, width=TAILLE, height=TAILLE, bg=COULEUR_CLE,
                                 highlightthickness=0, bd=0)
        self.canevas.pack()
        racine.update_idletasks()
        racine.update()
        # Styles Windows : transparent aux clics, pas de barre des tâches, jamais activée.
        self.hwnd = mk.fenetre_racine(racine.winfo_id())
        mk.rendre_transparente_aux_clics(self.hwnd)

    def demarrer(self) -> None:
        self.racine.after(self.periode_ms, self._tick)

    def _dessiner(self, mode: str, progression: float) -> None:
        c = self.canevas
        c.delete("all")
        if mode == "cache":
            return
        couleur = COULEURS.get(mode, COULEURS["deplacement"])
        m = TAILLE / 2
        r = DIAMETRE / 2
        # Contour sombre puis anneau coloré : visible sur fond clair comme foncé.
        c.create_oval(m - r, m - r, m + r, m + r, outline="#202020", width=6)
        c.create_oval(m - r, m - r, m + r, m + r, outline=couleur, width=3)
        if mode == "maintien" and progression > 0:
            ra = r + 6
            etendue = -359.9 * min(progression, 1.0)
            c.create_arc(m - ra, m - ra, m + ra, m + ra, start=90, extent=etendue,
                         style="arc", outline="#202020", width=6)
            c.create_arc(m - ra, m - ra, m + ra, m + ra, start=90, extent=etendue,
                         style="arc", outline=couleur, width=4)

    def _tick(self) -> None:
        try:
            if self.rappel_tick is not None and self.rappel_tick() is False:
                return  # arrêt demandé : on ne reprogramme pas
            mode, progression, position = self.etat.lire_overlay()
            cle = (mode, round(progression, 2))
            if cle != self._dernier_dessin:
                self._dessiner(mode, progression)
                self._dernier_dessin = cle
            if mode != "cache" and position is not None and position != self._derniere_pos:
                x, y = position
                mk.placer_fenetre(self.hwnd, x - TAILLE // 2, y - TAILLE // 2)
                self._derniere_pos = position
            maintenant = time.monotonic()
            if maintenant - self._dernier_topmost > 0.5:  # re-force « toujours au premier plan »
                mk.forcer_premier_plan(self.hwnd)
                self._dernier_topmost = maintenant
        except Exception:
            journal.exception("Erreur dans l'overlay")
        self.racine.after(self.periode_ms, self._tick)

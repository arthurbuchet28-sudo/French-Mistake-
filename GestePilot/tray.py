"""Icône dans la zone de notification (pystray + Pillow)."""

from __future__ import annotations

import logging
import os
import threading

import pystray
from PIL import Image, ImageDraw, ImageFont

journal = logging.getLogger("gestepilot.tray")

VERT = (0, 200, 83)
GRIS = (140, 140, 140)


def creer_image(couleur: tuple[int, int, int]) -> Image.Image:
    """Icône 64x64 : disque coloré avec un « G » blanc."""
    image = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    d = ImageDraw.Draw(image)
    d.ellipse((2, 2, 62, 62), fill=couleur + (255,), outline=(255, 255, 255, 255), width=3)
    try:
        police = ImageFont.load_default(size=40)
    except TypeError:  # ancienne version de Pillow
        police = ImageFont.load_default()
    d.text((32, 33), "G", fill=(255, 255, 255, 255), font=police, anchor="mm")
    return image


class IconeNotification:
    def __init__(self, etat, chemin_config, au_quitter):
        self.etat = etat
        self.chemin_config = chemin_config
        self.au_quitter = au_quitter
        self._images = {False: creer_image(VERT), True: creer_image(GRIS)}
        self._en_pause = False
        menu = pystray.Menu(
            pystray.MenuItem("Pause / Reprendre", self._pause, default=True),
            pystray.MenuItem("Afficher la caméra", self._camera,
                             checked=lambda _: self.etat.camera_visible()),
            pystray.MenuItem("Ouvrir le fichier de réglages", self._reglages),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Quitter", self._quitter),
        )
        self.icone = pystray.Icon("GestePilot", self._images[False], "GestePilot – actif", menu)

    def demarrer(self) -> None:
        self.icone.run_detached()
        # La notification n'est possible qu'une fois l'icône affichée.
        threading.Timer(1.5, self._notifier_demarrage).start()

    def _notifier_demarrage(self) -> None:
        try:
            self.icone.notify("GestePilot est actif", "GestePilot")
        except Exception:
            journal.exception("Notification impossible")

    def afficher_pause(self, en_pause: bool) -> None:
        """Icône verte (actif) ou grise (pause)."""
        if en_pause == self._en_pause:
            return
        self._en_pause = en_pause
        try:
            self.icone.icon = self._images[en_pause]
            self.icone.title = "GestePilot – en pause" if en_pause else "GestePilot – actif"
        except Exception:
            journal.exception("Mise à jour de l'icône impossible")

    def arreter(self) -> None:
        try:
            self.icone.stop()
        except Exception:
            pass

    # --- Actions du menu ---
    def _pause(self, icone=None, element=None) -> None:
        self.etat.basculer_pause_manuelle()

    def _camera(self, icone=None, element=None) -> None:
        self.etat.basculer_camera()

    def _reglages(self, icone=None, element=None) -> None:
        try:
            os.startfile(str(self.chemin_config))
        except OSError:
            # Pas d'application associée aux .json : on ouvre avec le Bloc-notes.
            import subprocess
            subprocess.Popen(["notepad.exe", str(self.chemin_config)])

    def _quitter(self, icone=None, element=None) -> None:
        self.au_quitter()

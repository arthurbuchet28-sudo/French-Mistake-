"""Caméra (OpenCV) et détection de la main (MediaPipe, API Tasks).

Important : `mp.solutions` n'existe plus dans mediapipe 1.x. On utilise
`mediapipe.tasks.python.vision.HandLandmarker` en mode VIDEO.
"""

from __future__ import annotations

import logging
import os
import time
import urllib.request
from pathlib import Path

import cv2
import numpy as np

journal = logging.getLogger("gestepilot.camera")

URL_MODELE = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
              "hand_landmarker/float16/latest/hand_landmarker.task")
CHEMIN_MODELE = Path(__file__).resolve().parent / "hand_landmarker.task"

# Liaisons entre les 21 points, pour le dessin dans la fenêtre caméra.
LIAISONS_MAIN = [
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12),
    (9, 13), (13, 14), (14, 15), (15, 16),
    (13, 17), (17, 18), (18, 19), (19, 20), (0, 17),
]


# --- Modèle ---------------------------------------------------------------------

def assurer_modele(chemin: Path = CHEMIN_MODELE) -> bytes:
    """Télécharge le modèle s'il manque, puis renvoie son contenu (octets)."""
    if not chemin.exists() or chemin.stat().st_size < 100_000:
        journal.info("Téléchargement du modèle de main depuis %s", URL_MODELE)
        temporaire = chemin.with_suffix(".tmp")
        with urllib.request.urlopen(URL_MODELE, timeout=60) as reponse:
            donnees = reponse.read()
        if len(donnees) < 100_000:
            raise IOError("Le modèle téléchargé semble incomplet")
        temporaire.write_bytes(donnees)
        os.replace(temporaire, chemin)
    # Lecture des octets : évite les soucis de chemins avec accents / OneDrive.
    return chemin.read_bytes()


# --- Caméra ---------------------------------------------------------------------

class Camera:
    def __init__(self) -> None:
        self.cap = None
        self.largeur = 640
        self.hauteur = 480

    def est_ouverte(self) -> bool:
        return self.cap is not None

    def ouvrir(self, index: int, largeur: int, hauteur: int, ips: int) -> bool:
        self.fermer()
        cap = cv2.VideoCapture(index, cv2.CAP_DSHOW)
        if not cap.isOpened():
            cap.release()
            return False
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, largeur)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, hauteur)
        cap.set(cv2.CAP_PROP_FPS, ips)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        # Une caméra déjà utilisée par Teams/Zoom s'ouvre parfois mais ne donne
        # aucune image : on vérifie qu'on reçoit bien quelque chose.
        for _ in range(10):
            ok, image = cap.read()
            if ok and image is not None:
                self.hauteur, self.largeur = image.shape[:2]
                self.cap = cap
                return True
            time.sleep(0.05)
        cap.release()
        return False

    def lire(self):
        """Renvoie l'image retournée horizontalement (effet miroir), ou None."""
        if self.cap is None:
            return None
        ok, image = self.cap.read()
        if not ok or image is None:
            return None
        return cv2.flip(image, 1)

    def fermer(self) -> None:
        if self.cap is not None:
            try:
                self.cap.release()
            except Exception:
                pass
            self.cap = None


# --- Détecteur de main ----------------------------------------------------------------

class DetecteurMain:
    def __init__(self, modele: bytes, confiance_detection: float, confiance_presence: float,
                 confiance_suivi: float) -> None:
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision

        self._mp = mp
        options = vision.HandLandmarkerOptions(
            base_options=BaseOptions(model_asset_buffer=modele),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=1,
            min_hand_detection_confidence=confiance_detection,
            min_hand_presence_confidence=confiance_presence,
            min_tracking_confidence=confiance_suivi,
        )
        self._detecteur = vision.HandLandmarker.create_from_options(options)
        self._dernier_ts = -1

    def detecter(self, image_bgr: np.ndarray) -> list[tuple[float, float]] | None:
        """Renvoie les 21 points normalisés (x, y) de la main, ou None."""
        # Horodatage en millisecondes strictement croissant (exigé par le mode VIDEO).
        ts = int(time.monotonic() * 1000)
        if ts <= self._dernier_ts:
            ts = self._dernier_ts + 1
        self._dernier_ts = ts
        rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)
        image_mp = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb)
        resultat = self._detecteur.detect_for_video(image_mp, ts)
        if not resultat.hand_landmarks:
            return None
        return [(p.x, p.y) for p in resultat.hand_landmarks[0]]

    def fermer(self) -> None:
        try:
            self._detecteur.close()
        except Exception:
            pass


# --- Fenêtre de contrôle « Afficher la caméra » ------------------------------------------

def dessiner(image: np.ndarray, points, texte_geste: str, ips: float, en_pause: bool,
             zone: tuple[float, float, float, float]) -> np.ndarray:
    """Dessine la zone active, les 21 points, le geste et les FPS (textes sans accents)."""
    h, w = image.shape[:2]
    x0, x1, y0, y1 = zone
    cv2.rectangle(image, (int(x0 * w), int(y0 * h)), (int(x1 * w), int(y1 * h)), (255, 200, 0), 1)
    if points:
        pts = [(int(x * w), int(y * h)) for x, y in points]
        for a, b in LIAISONS_MAIN:
            cv2.line(image, pts[a], pts[b], (255, 255, 255), 2)
        for i, p in enumerate(pts):
            couleur = (0, 0, 255) if i in (4, 8, 12, 16, 20) else (0, 200, 0)
            cv2.circle(image, p, 5, couleur, -1)
    lignes = [f"Geste : {texte_geste}", f"FPS : {ips:.0f}"]
    if en_pause:
        lignes.append("EN PAUSE (poing 1 s ou Ctrl+Alt+G pour reprendre)")
    for i, ligne in enumerate(lignes):
        y = 28 + i * 28
        cv2.putText(image, ligne, (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 4, cv2.LINE_AA)
        cv2.putText(image, ligne, (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2, cv2.LINE_AA)
    return image

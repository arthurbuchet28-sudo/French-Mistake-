"""Commandes souris et clavier via l'API Windows (ctypes), plus quelques
utilitaires Windows : raccourci global, boîte de message, instance unique,
styles de fenêtre de l'overlay et sensibilité DPI.
"""

from __future__ import annotations

import ctypes
import logging
import os
import subprocess
import threading
import time
from ctypes import wintypes as wt

from filters import AmortisseurCritique

journal = logging.getLogger("gestepilot.souris")

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

ULONG_PTR = ctypes.c_size_t

# --- Constantes Windows -----------------------------------------------------
INPUT_MOUSE, INPUT_KEYBOARD = 0, 1
MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP = 0x0002, 0x0004
MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP = 0x0008, 0x0010
MOUSEEVENTF_WHEEL = 0x0800
KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP = 0x0001, 0x0002
VK_LWIN, VK_TAB = 0x5B, 0x09

GWL_EXSTYLE = -20
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_NOACTIVATE = 0x08000000
WS_EX_APPWINDOW = 0x00040000
HWND_TOPMOST = wt.HWND(-1)
SWP_NOSIZE, SWP_NOMOVE, SWP_NOACTIVATE, SWP_FRAMECHANGED = 0x0001, 0x0002, 0x0010, 0x0020
SWP_SHOWWINDOW = 0x0040
GA_ROOT = 2

MOD_ALT, MOD_CONTROL, MOD_NOREPEAT = 0x0001, 0x0002, 0x4000
WM_HOTKEY, WM_QUIT, WM_SYSCOMMAND, WM_CLOSE = 0x0312, 0x0012, 0x0112, 0x0010
SC_CLOSE = 0xF060
ERROR_ALREADY_EXISTS = 183

MB_OK, MB_ICONWARNING, MB_ICONERROR, MB_ICONINFORMATION = 0x0, 0x30, 0x10, 0x40
MB_TOPMOST, MB_SETFOREGROUND = 0x40000, 0x10000

CREATE_NO_WINDOW = 0x08000000


# --- Structures SendInput ----------------------------------------------------
class MOUSEINPUT(ctypes.Structure):
    _fields_ = [("dx", wt.LONG), ("dy", wt.LONG), ("mouseData", wt.DWORD),
                ("dwFlags", wt.DWORD), ("time", wt.DWORD), ("dwExtraInfo", ULONG_PTR)]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [("wVk", wt.WORD), ("wScan", wt.WORD), ("dwFlags", wt.DWORD),
                ("time", wt.DWORD), ("dwExtraInfo", ULONG_PTR)]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [("uMsg", wt.DWORD), ("wParamL", wt.WORD), ("wParamH", wt.WORD)]


class _UNION_INPUT(ctypes.Union):
    _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT), ("hi", HARDWAREINPUT)]


class INPUT(ctypes.Structure):
    _anonymous_ = ("u",)
    _fields_ = [("type", wt.DWORD), ("u", _UNION_INPUT)]


user32.SendInput.argtypes = (wt.UINT, ctypes.POINTER(INPUT), ctypes.c_int)
user32.SendInput.restype = wt.UINT
user32.SetCursorPos.argtypes = (ctypes.c_int, ctypes.c_int)
user32.GetCursorPos.argtypes = (ctypes.POINTER(wt.POINT),)
user32.FindWindowW.argtypes = (wt.LPCWSTR, wt.LPCWSTR)
user32.FindWindowW.restype = wt.HWND
user32.PostMessageW.argtypes = (wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)
user32.MessageBoxW.argtypes = (wt.HWND, wt.LPCWSTR, wt.LPCWSTR, wt.UINT)
user32.GetAncestor.argtypes = (wt.HWND, wt.UINT)
user32.GetAncestor.restype = wt.HWND
user32.SetWindowPos.argtypes = (wt.HWND, wt.HWND, ctypes.c_int, ctypes.c_int,
                                ctypes.c_int, ctypes.c_int, wt.UINT)
user32.RegisterHotKey.argtypes = (wt.HWND, ctypes.c_int, wt.UINT, wt.UINT)
user32.UnregisterHotKey.argtypes = (wt.HWND, ctypes.c_int)
user32.GetMessageW.argtypes = (ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT)
user32.PeekMessageW.argtypes = (ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT, wt.UINT)
user32.PostThreadMessageW.argtypes = (wt.DWORD, wt.UINT, wt.WPARAM, wt.LPARAM)
kernel32.CreateMutexW.argtypes = (ctypes.c_void_p, wt.BOOL, wt.LPCWSTR)
kernel32.CreateMutexW.restype = wt.HANDLE

if ctypes.sizeof(ctypes.c_void_p) == 8:
    _GetWindowLong = user32.GetWindowLongPtrW
    _SetWindowLong = user32.SetWindowLongPtrW
    _GetWindowLong.restype = ctypes.c_ssize_t
    _SetWindowLong.restype = ctypes.c_ssize_t
    _SetWindowLong.argtypes = (wt.HWND, ctypes.c_int, ctypes.c_ssize_t)
else:
    _GetWindowLong = user32.GetWindowLongW
    _SetWindowLong = user32.SetWindowLongW
    _SetWindowLong.argtypes = (wt.HWND, ctypes.c_int, wt.LONG)
_GetWindowLong.argtypes = (wt.HWND, ctypes.c_int)


# --- DPI et écran -------------------------------------------------------------

def activer_dpi() -> None:
    """À appeler AVANT toute création de fenêtre : coordonnées = vrais pixels."""
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)  # PER_MONITOR_DPI_AWARE
    except Exception:
        try:
            user32.SetProcessDPIAware()
        except Exception:
            journal.warning("Impossible d'activer la sensibilité DPI")


def taille_ecran() -> tuple[int, int]:
    return user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)


# --- Souris -------------------------------------------------------------------

def _envoyer(*entrees: INPUT) -> None:
    tableau = (INPUT * len(entrees))(*entrees)
    if user32.SendInput(len(entrees), tableau, ctypes.sizeof(INPUT)) != len(entrees):
        journal.debug("SendInput bloqué (fenêtre administrateur ou écran sécurisé ?)")


def _souris(drapeaux: int, donnees: int = 0) -> INPUT:
    entree = INPUT(type=INPUT_MOUSE)
    entree.mi = MOUSEINPUT(0, 0, donnees & 0xFFFFFFFF, drapeaux, 0, 0)
    return entree


def _touche(vk: int, relache: bool = False) -> INPUT:
    drapeaux = KEYEVENTF_KEYUP if relache else 0
    if vk == VK_LWIN:
        drapeaux |= KEYEVENTF_EXTENDEDKEY
    entree = INPUT(type=INPUT_KEYBOARD)
    entree.ki = KEYBDINPUT(vk, 0, drapeaux, 0, 0)
    return entree


def deplacer(x: int, y: int) -> None:
    user32.SetCursorPos(int(x), int(y))


def position_curseur() -> tuple[int, int]:
    p = wt.POINT()
    user32.GetCursorPos(ctypes.byref(p))
    return p.x, p.y


def gauche_appui() -> None:
    _envoyer(_souris(MOUSEEVENTF_LEFTDOWN))


def gauche_relache() -> None:
    _envoyer(_souris(MOUSEEVENTF_LEFTUP))


def clic_droit() -> None:
    _envoyer(_souris(MOUSEEVENTF_RIGHTDOWN), _souris(MOUSEEVENTF_RIGHTUP))


def molette(valeur: int) -> None:
    """Valeur positive = vers le haut. 120 = un cran classique."""
    if valeur:
        _envoyer(_souris(MOUSEEVENTF_WHEEL, int(valeur)))


def vue_fenetres() -> None:
    """Win + Tab."""
    _envoyer(_touche(VK_LWIN), _touche(VK_TAB), _touche(VK_TAB, True), _touche(VK_LWIN, True))


# --- Déplacement fluide du curseur --------------------------------------------------

class LisseurCurseur(threading.Thread):
    """Déplace le vrai curseur ~200 fois par seconde vers la dernière position
    demandée par la main : le mouvement est continu au lieu de sauter à chaque
    image de la caméra (30 fois par seconde)."""

    def __init__(self, temps_lissage: float = 0.05, frequence: int = 200):
        super().__init__(name="curseur", daemon=True)
        self._verrou = threading.Lock()
        self._amortisseur = AmortisseurCritique(temps_lissage)
        self._periode = 1.0 / frequence
        self._cible: tuple[float, float] | None = None
        self._dernier_pose: tuple[int, int] | None = None
        self._actif = True

    def regler(self, temps_lissage: float, frequence: int) -> None:
        with self._verrou:
            self._amortisseur.temps_lissage = temps_lissage
            self._periode = 1.0 / frequence

    def viser(self, x: int, y: int) -> None:
        """Nouvelle position demandée (le curseur y glisse en douceur)."""
        with self._verrou:
            self._cible = (float(x), float(y))

    def placer(self, x: int, y: int) -> None:
        """Place le curseur immédiatement (juste avant un clic)."""
        with self._verrou:
            self._cible = (float(x), float(y))
            self._amortisseur.placer(x, y)
            self._poser(int(x), int(y))

    def arreter(self) -> None:
        self._actif = False

    def _poser(self, x: int, y: int) -> None:
        user32.SetCursorPos(x, y)
        self._dernier_pose = (x, y)

    def run(self) -> None:
        precedent = time.perf_counter()
        while self._actif:
            time.sleep(self._periode)
            maintenant = time.perf_counter()
            dt = min(maintenant - precedent, 0.05)
            precedent = maintenant
            try:
                with self._verrou:
                    if self._cible is None:
                        continue
                    reel = position_curseur()
                    # La vraie souris / le pavé tactile a bougé : on part de là.
                    if self._dernier_pose is not None and (
                            abs(reel[0] - self._dernier_pose[0]) > 2
                            or abs(reel[1] - self._dernier_pose[1]) > 2):
                        self._amortisseur.placer(*reel)
                        self._dernier_pose = reel
                    elif self._amortisseur.position is None:
                        self._amortisseur.placer(*reel)
                    x, y = self._amortisseur.avancer(self._cible[0], self._cible[1], dt)
                    pos = (int(round(x)), int(round(y)))
                    if pos != self._dernier_pose:
                        self._poser(*pos)
                    elif abs(x - self._cible[0]) < 0.5 and abs(y - self._cible[1]) < 0.5:
                        # Arrivé : on ne touche plus à rien (la vraie souris reste libre).
                        self._cible = None
            except Exception:
                journal.exception("Erreur dans le déplacement fluide du curseur")


# --- Clavier visuel (osk.exe) ----------------------------------------------------

def _fenetre_osk():
    return user32.FindWindowW("OSKMainClass", None)


def basculer_clavier_virtuel() -> None:
    """Ouvre le clavier visuel s'il est fermé, le ferme s'il est ouvert.
    Exécuté dans un thread séparé pour ne pas bloquer la caméra."""

    def travail():
        try:
            hwnd = _fenetre_osk()
            if hwnd:
                user32.PostMessageW(hwnd, WM_SYSCOMMAND, SC_CLOSE, 0)
                time.sleep(0.6)
                if _fenetre_osk():
                    subprocess.run(["taskkill", "/IM", "osk.exe", "/F"],
                                   creationflags=CREATE_NO_WINDOW, capture_output=True)
            else:
                chemin = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "System32", "osk.exe")
                os.startfile(chemin if os.path.exists(chemin) else "osk.exe")
        except Exception:
            journal.exception("Impossible d'ouvrir/fermer le clavier visuel")

    threading.Thread(target=travail, name="clavier-visuel", daemon=True).start()


# --- Overlay : styles de fenêtre ----------------------------------------------------

def fenetre_racine(hwnd_tk: int) -> int:
    return user32.GetAncestor(hwnd_tk, GA_ROOT) or hwnd_tk


def rendre_transparente_aux_clics(hwnd: int) -> None:
    style = _GetWindowLong(hwnd, GWL_EXSTYLE)
    style |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
    style &= ~WS_EX_APPWINDOW
    _SetWindowLong(hwnd, GWL_EXSTYLE, style)
    user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED)


def placer_fenetre(hwnd: int, x: int, y: int) -> None:
    """Déplace la fenêtre et la remet au premier plan, sans l'activer."""
    user32.SetWindowPos(hwnd, HWND_TOPMOST, int(x), int(y), 0, 0,
                        SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW)


def forcer_premier_plan(hwnd: int) -> None:
    user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)


# --- Boîtes de message, instance unique ----------------------------------------------

def message(titre: str, texte: str, icone: int = MB_ICONWARNING, bloquant: bool = False) -> None:
    """Boîte de dialogue Windows. Par défaut dans un thread pour ne rien bloquer."""

    def afficher():
        user32.MessageBoxW(None, texte, titre, MB_OK | icone | MB_TOPMOST | MB_SETFOREGROUND)

    if bloquant:
        afficher()
    else:
        threading.Thread(target=afficher, name="message", daemon=True).start()


_mutex = None


def deja_lance() -> bool:
    """Vrai si une autre instance de GestePilot tourne déjà."""
    global _mutex
    _mutex = kernel32.CreateMutexW(None, False, "Local\\GestePilot_instance_unique")
    return ctypes.get_last_error() == ERROR_ALREADY_EXISTS


# --- Raccourci clavier global (Ctrl+Alt+G) ------------------------------------------

class RaccourciGlobal(threading.Thread):
    """Écoute Ctrl+Alt+G dans tout Windows grâce à RegisterHotKey."""

    ID = 0x4750  # identifiant arbitraire

    def __init__(self, rappel, touche: str = "G"):
        super().__init__(name="raccourci", daemon=True)
        self.rappel = rappel
        self.touche = touche
        self._tid = 0
        self.actif = False

    def run(self) -> None:
        self._tid = kernel32.GetCurrentThreadId()
        msg = wt.MSG()
        user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 0)  # crée la file de messages
        if not user32.RegisterHotKey(None, self.ID, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT,
                                     ord(self.touche)):
            journal.warning("Raccourci Ctrl+Alt+%s déjà utilisé par une autre application", self.touche)
            return
        self.actif = True
        try:
            while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                if msg.message == WM_HOTKEY and msg.wParam == self.ID:
                    try:
                        self.rappel()
                    except Exception:
                        journal.exception("Erreur dans le raccourci clavier")
        finally:
            user32.UnregisterHotKey(None, self.ID)

    def arreter(self) -> None:
        if self._tid:
            user32.PostThreadMessageW(self._tid, WM_QUIT, 0, 0)

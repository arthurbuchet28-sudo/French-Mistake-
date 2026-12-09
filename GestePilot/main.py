"""GestePilot — contrôle du PC avec les doigts, filmés par la webcam.

Threads :
  - principal : tkinter (overlay du curseur) ;
  - travail   : caméra + détection + gestes + actions souris/clavier ;
  - pystray   : icône de la zone de notification (run_detached) ;
  - raccourci : écoute de Ctrl+Alt+G.
Ils communiquent par un état partagé protégé par un verrou (EtatPartage).

Options :
  --camera              ouvre d'office la fenêtre caméra (TEST_CAMERA.bat)
  --telecharger-modele  télécharge le modèle puis quitte (INSTALLER.bat)
"""

from __future__ import annotations

import logging
import logging.handlers
import sys
import threading
import time
from pathlib import Path

DOSSIER = Path(__file__).resolve().parent
CHEMIN_JOURNAL = DOSSIER / "gestepilot.log"


def configurer_journal() -> None:
    gestionnaire = logging.handlers.RotatingFileHandler(
        CHEMIN_JOURNAL, maxBytes=1_000_000, backupCount=2, encoding="utf-8")
    gestionnaire.setFormatter(logging.Formatter(
        "%(asctime)s [%(levelname)s] %(name)s (%(threadName)s) : %(message)s"))
    racine = logging.getLogger()
    racine.setLevel(logging.INFO)
    racine.addHandler(gestionnaire)
    if sys.stderr is not None:  # pythonw n'a pas de console
        racine.addHandler(logging.StreamHandler())

    def exception_non_geree(type_, valeur, trace):
        logging.getLogger("gestepilot").critical("Erreur non gérée", exc_info=(type_, valeur, trace))

    sys.excepthook = exception_non_geree
    threading.excepthook = lambda a: logging.getLogger("gestepilot").critical(
        "Erreur non gérée dans %s", a.thread.name if a.thread else "?",
        exc_info=(a.exc_type, a.exc_value, a.exc_traceback))


journal = logging.getLogger("gestepilot")


class EtatPartage:
    """Données échangées entre les threads, toujours lues/écrites sous verrou."""

    def __init__(self, afficher_camera: bool = False):
        self._verrou = threading.Lock()
        self.en_pause = False
        self.source_pause = ""      # "geste" ou "manuel"
        self.afficher_camera = afficher_camera
        self.quitter = False
        self.mode = "cache"
        self.progression = 0.0
        self.position: tuple[int, int] | None = None

    # --- overlay
    def publier_overlay(self, mode: str, progression: float, position) -> None:
        with self._verrou:
            self.mode, self.progression, self.position = mode, progression, position

    def lire_overlay(self):
        with self._verrou:
            return self.mode, self.progression, self.position

    # --- pause
    def basculer_pause_manuelle(self) -> None:
        with self._verrou:
            self.en_pause = not self.en_pause
            self.source_pause = "manuel" if self.en_pause else ""
        journal.info("Pause %s (raccourci/menu)", "activée" if self.en_pause else "désactivée")

    def definir_pause_geste(self, en_pause: bool) -> None:
        with self._verrou:
            self.en_pause = en_pause
            self.source_pause = "geste" if en_pause else ""
        journal.info("Pause %s (geste du poing)", "activée" if en_pause else "désactivée")

    def lire_pause(self) -> tuple[bool, str]:
        with self._verrou:
            return self.en_pause, self.source_pause

    # --- caméra / arrêt
    def basculer_camera(self) -> None:
        with self._verrou:
            self.afficher_camera = not self.afficher_camera

    def camera_visible(self) -> bool:
        with self._verrou:
            return self.afficher_camera

    def masquer_camera(self) -> None:
        with self._verrou:
            self.afficher_camera = False

    def demander_arret(self) -> None:
        with self._verrou:
            self.quitter = True

    def doit_quitter(self) -> bool:
        with self._verrou:
            return self.quitter


class Travailleur(threading.Thread):
    """Capture, détection, gestes et envoi des actions (thread de travail)."""

    TITRE_FENETRE = "GestePilot - Camera"

    def __init__(self, etat: EtatPartage):
        super().__init__(name="travail", daemon=True)
        self.etat = etat

    def run(self) -> None:
        import cv2

        import camera_hand
        import config
        import gestures as g
        import mouse_keyboard as mk

        self.cv2 = cv2
        cfg = config.charger()
        date_config = self._date_config(config.CHEMIN_CONFIG)

        # --- Modèle de détection (téléchargé au premier lancement).
        modele = None
        message_modele_affiche = False
        while modele is None and not self.etat.doit_quitter():
            try:
                modele = camera_hand.assurer_modele()
            except Exception:
                journal.exception("Téléchargement du modèle impossible")
                if not message_modele_affiche:
                    message_modele_affiche = True
                    mk.message("GestePilot", "Impossible de télécharger le modèle de détection de la main.\n\n"
                               "Vérifiez votre connexion Internet. GestePilot réessaie toutes les 30 secondes.")
                self._attendre(30)
        if modele is None:
            return

        def nouveau_detecteur():
            return camera_hand.DetecteurMain(modele, cfg.confiance_detection,
                                             cfg.confiance_presence, cfg.confiance_suivi)

        detecteur = nouveau_detecteur()
        camera = camera_hand.Camera()
        moteur = g.MoteurGestes(cfg, *mk.taille_ecran())
        prochain_essai = 0.0
        erreur_affichee = False
        fenetre_ouverte = False
        ips = 0.0
        t_prec = time.monotonic()
        derniere_verif_config = time.monotonic()

        # Déplacement fluide du curseur (~200 fois par seconde).
        lisseur = mk.LisseurCurseur(cfg.lissage_affichage, cfg.frequence_curseur)
        lisseur.start()

        def deplacer_curseur(a) -> None:
            if a.valeur:  # placement immédiat, juste avant un clic
                lisseur.placer(a.x, a.y)
            else:
                lisseur.viser(a.x, a.y)

        executer = {
            g.DEPLACER_CURSEUR: deplacer_curseur,
            g.GAUCHE_APPUI: lambda a: mk.gauche_appui(),
            g.GAUCHE_RELACHE: lambda a: mk.gauche_relache(),
            g.CLIC_DROIT: lambda a: mk.clic_droit(),
            g.MOLETTE: lambda a: mk.molette(a.valeur),
            g.CLAVIER_VIRTUEL: lambda a: mk.basculer_clavier_virtuel(),
            g.VUE_FENETRES: lambda a: mk.vue_fenetres(),
        }

        def executer_actions(actions) -> None:
            for action in actions:
                if action.type == g.BASCULER_PAUSE:
                    self.etat.definir_pause_geste(moteur.en_pause)
                    continue
                try:
                    executer[action.type](action)
                except Exception:
                    journal.exception("Action %s impossible", action.type)

        try:
            while not self.etat.doit_quitter():
                debut = time.monotonic()

                # --- Relecture de config.json s'il a été modifié.
                if debut - derniere_verif_config > 2.0:
                    derniere_verif_config = debut
                    nouvelle_date = self._date_config(config.CHEMIN_CONFIG)
                    if nouvelle_date != date_config:
                        date_config = nouvelle_date
                        ancien = cfg
                        cfg = config.charger()
                        moteur.appliquer_config(cfg)
                        lisseur.regler(cfg.lissage_affichage, cfg.frequence_curseur)
                        journal.info("Réglages rechargés")
                        if (ancien.index_camera, ancien.largeur_camera, ancien.hauteur_camera) != \
                                (cfg.index_camera, cfg.largeur_camera, cfg.hauteur_camera):
                            camera.fermer()
                        if (ancien.confiance_detection, ancien.confiance_presence,
                                ancien.confiance_suivi) != (cfg.confiance_detection,
                                                            cfg.confiance_presence, cfg.confiance_suivi):
                            detecteur.fermer()
                            detecteur = nouveau_detecteur()

                # --- Pause demandée par le raccourci ou le menu.
                en_pause, source = self.etat.lire_pause()
                if en_pause != moteur.en_pause:
                    executer_actions(moteur.definir_pause(en_pause, debut))

                # --- Pause manuelle : on libère la caméra (voyant éteint).
                if en_pause and source == "manuel" and cfg.liberer_camera_en_pause:
                    if camera.est_ouverte():
                        camera.fermer()
                        journal.info("Caméra libérée pendant la pause")
                    fenetre_ouverte = self._fermer_fenetre(fenetre_ouverte)
                    self.etat.publier_overlay("cache", 0.0, None)
                    time.sleep(0.1)
                    continue

                # --- Ouverture de la caméra (nouvel essai toutes les 5 s en cas d'échec).
                if not camera.est_ouverte():
                    self.etat.publier_overlay("cache", 0.0, None)
                    executer_actions(moteur.mettre_a_jour(None, debut).actions)
                    if debut < prochain_essai:
                        time.sleep(0.1)
                        continue
                    if not camera.ouvrir(cfg.index_camera, cfg.largeur_camera,
                                         cfg.hauteur_camera, cfg.images_par_seconde):
                        journal.warning("Caméra %s indisponible, nouvel essai dans 5 s", cfg.index_camera)
                        prochain_essai = time.monotonic() + 5.0
                        if not erreur_affichee:
                            erreur_affichee = True
                            mk.message(
                                "GestePilot – caméra indisponible",
                                "Impossible d'ouvrir la webcam.\n\n"
                                "Elle est peut-être déjà utilisée par une autre application "
                                "(Teams, Zoom, Skype, l'application Caméra…), ou bloquée dans "
                                "Paramètres > Confidentialité > Caméra.\n\n"
                                "Fermez l'application qui l'utilise : GestePilot réessaie "
                                "automatiquement toutes les 5 secondes.")
                        continue
                    journal.info("Caméra ouverte (%sx%s)", camera.largeur, camera.hauteur)
                    erreur_affichee = False

                image = camera.lire()
                if image is None:
                    journal.warning("La caméra ne répond plus, nouvel essai dans 5 s")
                    camera.fermer()
                    prochain_essai = time.monotonic() + 5.0
                    continue

                # --- Détection + gestes + actions.
                points = detecteur.detecter(image)
                t = time.monotonic()
                res = moteur.mettre_a_jour(points, t, camera.largeur, camera.hauteur)
                executer_actions(res.actions)

                # --- Overlay : sur le vrai curseur quand actif, sur la main en pause.
                if not res.main_visible:
                    self.etat.publier_overlay("cache", 0.0, None)
                else:
                    position = res.position if res.en_pause else mk.position_curseur()
                    self.etat.publier_overlay(res.mode.value, res.progression, position)

                # --- Images par seconde.
                dt = t - t_prec
                t_prec = t
                if dt > 0:
                    ips = 0.9 * ips + 0.1 * (1.0 / dt) if ips else 1.0 / dt

                # --- Fenêtre caméra (diagnostic).
                if self.etat.camera_visible():
                    vue = camera_hand.dessiner(image, points, g.LIBELLES[res.geste], ips,
                                               res.en_pause, (cfg.zone_x_min, cfg.zone_x_max,
                                                              cfg.zone_y_min, cfg.zone_y_max),
                                               res.elan_tap, cfg.tap_seuil)
                    cv2.imshow(self.TITRE_FENETRE, vue)
                    cv2.waitKey(1)
                    fenetre_ouverte = True
                    try:  # fenêtre fermée avec la croix ?
                        if cv2.getWindowProperty(self.TITRE_FENETRE, cv2.WND_PROP_VISIBLE) < 1:
                            self.etat.masquer_camera()
                            fenetre_ouverte = self._fermer_fenetre(True)
                    except cv2.error:
                        self.etat.masquer_camera()
                        fenetre_ouverte = False
                else:
                    fenetre_ouverte = self._fermer_fenetre(fenetre_ouverte)

                # --- Limitation du rythme (moins d'images en pause : moins de processeur).
                cible = cfg.images_par_seconde_en_pause if res.en_pause else cfg.images_par_seconde
                reste = 1.0 / cible - (time.monotonic() - debut)
                if reste > 0:
                    time.sleep(reste)
        except Exception:
            journal.exception("Erreur fatale dans le thread de travail")
            mk.message("GestePilot", "Une erreur inattendue est survenue et GestePilot va s'arrêter.\n"
                       "Détails dans gestepilot.log.", mk.MB_ICONERROR, bloquant=True)
        finally:
            # Ne jamais laisser un bouton enfoncé en quittant.
            if moteur.bouton_gauche_enfonce:
                mk.gauche_relache()
            lisseur.arreter()
            camera.fermer()
            detecteur.fermer()
            self._fermer_fenetre(fenetre_ouverte)
            self.etat.demander_arret()

    def _fermer_fenetre(self, ouverte: bool) -> bool:
        if ouverte:
            try:
                self.cv2.destroyWindow(self.TITRE_FENETRE)
                self.cv2.waitKey(1)
            except Exception:
                pass
        return False

    def _attendre(self, secondes: float) -> None:
        fin = time.monotonic() + secondes
        while time.monotonic() < fin and not self.etat.doit_quitter():
            time.sleep(0.2)

    @staticmethod
    def _date_config(chemin: Path) -> float:
        try:
            return chemin.stat().st_mtime
        except OSError:
            return 0.0


def telecharger_modele() -> int:
    import camera_hand
    print("Telechargement du modele de detection de la main...")
    try:
        camera_hand.assurer_modele()
    except Exception as erreur:
        print(f"ERREUR : {erreur}")
        return 1
    print("Modele pret.")
    return 0


def main() -> int:
    # 1) Sensibilité DPI AVANT toute création de fenêtre.
    import mouse_keyboard as mk
    mk.activer_dpi()

    configurer_journal()
    if "--telecharger-modele" in sys.argv:
        return telecharger_modele()

    if mk.deja_lance():
        mk.message("GestePilot", "GestePilot est déjà lancé (icône dans la zone de notification, "
                   "en bas à droite de l'écran).", mk.MB_ICONINFORMATION, bloquant=True)
        return 0

    import tkinter as tk

    import config
    import overlay
    import tray

    journal.info("Démarrage de GestePilot")
    config.charger()  # crée config.json au premier lancement
    etat = EtatPartage(afficher_camera="--camera" in sys.argv)

    racine = tk.Tk()
    icone = tray.IconeNotification(etat, config.CHEMIN_CONFIG, etat.demander_arret)
    raccourci = mk.RaccourciGlobal(etat.basculer_pause_manuelle)
    travailleur = Travailleur(etat)

    def tick() -> bool:
        """Appelé par l'overlay toutes les ~15 ms dans le thread principal."""
        if etat.doit_quitter():
            racine.quit()
            return False
        icone.afficher_pause(etat.lire_pause()[0])
        return True

    ov = overlay.Overlay(racine, etat, rappel_tick=tick)
    icone.demarrer()
    raccourci.start()
    travailleur.start()
    ov.demarrer()
    try:
        racine.mainloop()
    finally:
        journal.info("Arrêt de GestePilot")
        etat.demander_arret()
        travailleur.join(timeout=3)
        raccourci.arreter()
        icone.arreter()
        try:
            racine.destroy()
        except Exception:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())

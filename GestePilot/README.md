# GestePilot

Contrôlez votre PC Windows avec les doigts d'une main, filmés par la webcam de votre ordinateur portable. GestePilot tourne en arrière-plan : une icône dans la zone de notification (en bas à droite) et un petit anneau coloré qui suit le curseur.

---

## Installation pas à pas

1. **Copiez le dossier `GestePilot`** où vous voulez (par exemple dans `Documents`).
2. **Double-cliquez sur `INSTALLER.bat`.**
   - S'il manque Python 3.12 ou 3.13, le script propose de l'installer (répondez `O`). Si on vous demande ensuite de relancer `INSTALLER.bat`, fermez la fenêtre et double-cliquez de nouveau dessus.
   - Le script crée un environnement Python isolé (`.venv`), installe les bibliothèques et télécharge le modèle de détection de la main (~8 Mo).
   - Attendez le message **« Installation terminee »**.
3. **Testez la détection :** double-cliquez sur `TEST_CAMERA.bat`. Une fenêtre montre votre main, les 21 points détectés, le geste reconnu et le nombre d'images par seconde (FPS). Le rectangle bleu est la « zone active » (voir plus bas).
4. **Utilisation normale :** double-cliquez sur `LANCER.bat`. Aucune fenêtre ne s'ouvre ; la notification « GestePilot est actif » apparaît et l'icône verte se place dans la zone de notification (elle est parfois cachée derrière la petite flèche `^`).
5. **Démarrage automatique (facultatif) :** `DEMARRAGE_AUTO_ACTIVER.bat` lance GestePilot à chaque ouverture de session Windows. `DEMARRAGE_AUTO_DESACTIVER.bat` annule cela.

> Windows peut afficher « Windows a protégé votre ordinateur » au premier double-clic sur un `.bat` : cliquez sur **Informations complémentaires** puis **Exécuter quand même**.

---

## Les gestes

Tenez la main face à la caméra, paume vers l'écran, à environ 40–70 cm.

| # | Geste | Commande |
|---|-------|----------|
| 1 | ☝️ **Index tendu**, les autres doigts repliés | **Déplacer le curseur** (il suit le bout de l'index) |
| 2 | 👌 **Pincer brièvement** le bout du pouce et le bout de l'index | **Clic gauche** (deux pincements rapides = double-clic) |
| 3 | 👌 **Garder pincé** pouce + index en bougeant la main, puis ouvrir | **Glisser-déposer** |
| 4 | Pincer le bout du pouce et le bout du **majeur** | **Clic droit** (un seul par pincement) |
| 5 | ✌️ **Index et majeur tendus et collés**, annulaire et auriculaire repliés | **Défilement** : montez la main pour défiler vers le haut, descendez-la pour défiler vers le bas. Plus l'écart est grand, plus c'est rapide. |
| 6 | Pincer le pouce et l'**annulaire** pendant **0,6 s** | **Ouvrir / fermer le clavier visuel** de Windows (pour écrire sans clavier) |
| 7 | 🖐️ **Main grande ouverte**, 5 doigts tendus et écartés, pendant **1 s** | **Vue des fenêtres** (Win + Tab) |
| 8 | ✊ **Poing fermé** pendant **1 s** | **Pause / reprise**. En pause, seul ce geste est reconnu. Ouvrez la main avant de pouvoir rebasculer. |

**Raccourci clavier :** `Ctrl + Alt + G` met en pause ou relance GestePilot à tout moment.

### Couleur de l'anneau

| Couleur | Signification |
|---------|---------------|
| Cyan | déplacement |
| Vert | clic ou glisser en cours (bouton gauche enfoncé) |
| Orange | défilement |
| Violet (bref) | clic droit |
| Jaune + arc | geste à maintenir en cours (clavier, main ouverte, poing) : l'arc montre la progression |
| Gris | en pause, main détectée |
| (rien) | aucune main détectée : GestePilot ne touche à rien, votre souris et votre pavé tactile fonctionnent normalement |

### Comment le clic reste précis

Quand le pouce s'approche de l'index, le curseur se **fige** pour que le geste de pincer ne déplace pas la cible. Si vous gardez le pincement plus de 0,3 s, le curseur se débloque (glisser-déposer) sans sauter. Après le relâchement, le curseur reste figé 150 ms, puis rejoint doucement votre index.

### La zone active

Seule la partie centrale de l'image de la caméra est utilisée (de 20 % à 80 % en largeur, de 20 % à 75 % en hauteur). Cette zone est étirée sur tout l'écran : pas besoin de tendre le bras jusqu'aux bords de l'image pour atteindre les coins de l'écran.

---

## Menu de l'icône (clic droit sur l'icône)

- **Pause / Reprendre** (aussi par un simple clic gauche sur l'icône). Icône verte = actif, grise = en pause.
- **Afficher la caméra** : fenêtre de contrôle avec votre main et le geste détecté.
- **Ouvrir le fichier de réglages** : ouvre `config.json`.
- **Quitter**.

---

## Conseils

- **Lumière :** éclairez votre main de face (lampe ou fenêtre devant vous, pas derrière). Évitez le contre-jour.
- **Distance :** 40 à 70 cm de l'écran. La main doit apparaître entière dans l'image.
- **Fond :** un fond uni et sans autre main/visage près de la main aide la détection.
- **Mouvements :** faites des gestes nets et tenez-les un court instant (le geste doit être stable sur 3 images, soit ~0,1 s).
- **Fatigue :** posez le coude sur la table et bougez surtout le poignet. Faites une pause avec le poing (ou `Ctrl+Alt+G`) quand vous ne vous en servez pas.
- **Écrire :** ouvrez le clavier visuel (pouce + annulaire 0,6 s), puis « cliquez » sur les touches avec le pincement pouce + index.

---

## Réglages (`config.json`)

Le fichier est créé au premier lancement à côté des scripts. Modifiez-le avec le Bloc-notes (menu de l'icône → *Ouvrir le fichier de réglages*), enregistrez : **les changements sont pris en compte automatiquement en 2 secondes**. Si le fichier contient une erreur, les valeurs par défaut sont utilisées (et l'erreur est notée dans `gestepilot.log`). Pour revenir aux réglages d'origine, supprimez simplement `config.json`.

Les distances « de main » sont exprimées en **tailles de main** (distance poignet → base du majeur) : elles marchent quelle que soit votre distance à la caméra.

| Réglage | Défaut | Rôle |
|---------|--------|------|
| `index_camera` | 0 | Numéro de la caméra (0 = webcam intégrée ; essayez 1 si vous avez une webcam USB) |
| `largeur_camera`, `hauteur_camera` | 640, 480 | Résolution demandée à la caméra |
| `images_par_seconde` | 30 | Images analysées par seconde (baissez à 20 si le processeur chauffe) |
| `images_par_seconde_en_pause` | 10 | Rythme réduit pendant une pause par le poing |
| `liberer_camera_en_pause` | true | En pause par `Ctrl+Alt+G` ou par le menu, la caméra est libérée et son voyant s'éteint |
| `zone_x_min`, `zone_x_max` | 0.20, 0.80 | Partie de l'image (largeur) projetée sur tout l'écran |
| `zone_y_min`, `zone_y_max` | 0.20, 0.75 | Partie de l'image (hauteur) projetée sur tout l'écran |
| `confiance_detection` | 0.6 | Confiance minimale pour détecter une main |
| `confiance_presence` | 0.6 | Confiance minimale de présence de la main |
| `confiance_suivi` | 0.5 | Confiance minimale du suivi d'une image à l'autre |
| `ratio_doigt_tendu` | 1.1 | Un doigt est tendu si poignet→bout > poignet→articulation × ce ratio |
| `ratio_doigt_replie` | 1.05 | Un doigt est replié (comme dans un poing) si poignet→bout < poignet→base du doigt × ce ratio |
| `pincement_entree` | 0.25 | Distance pouce↔doigt en dessous de laquelle le pincement commence |
| `pincement_sortie` | 0.35 | Distance au-delà de laquelle le pincement est relâché (anti-clignotement) |
| `distance_gel_clic` | 0.40 | Le curseur se fige quand le pouce s'approche de l'index à moins de cette distance |
| `ecart_index_majeur_defilement` | 0.35 | Écart maximal entre index et majeur pour le geste de défilement |
| `ecart_main_ouverte` | 0.28 | Écart moyen minimal entre les bouts des doigts pour la « main grande ouverte » |
| `images_stables` | 3 | Nombre d'images identiques avant qu'un geste soit pris en compte |
| `filtre_min_cutoff` | 1.2 | Lissage du curseur au repos (plus petit = plus lisse mais plus de retard) |
| `filtre_beta` | 0.02 | Réactivité aux mouvements rapides (plus grand = moins de retard) |
| `filtre_d_cutoff` | 1.0 | Lissage de la vitesse utilisée par le filtre |
| `delai_deblocage_glisser` | 0.3 | Durée de pincement (s) avant que le curseur se débloque pour glisser |
| `retour_decalage` | 0.4 | Durée (s) pour que le curseur rejoigne l'index après un glisser |
| `gel_apres_relachement` | 0.15 | Durée (s) pendant laquelle le curseur reste figé après un relâchement |
| `duree_flash_clic_droit` | 0.2 | Durée (s) du flash violet |
| `maintien_clavier` | 0.6 | Durée (s) du pincement pouce + annulaire pour le clavier visuel |
| `maintien_main_ouverte` | 1.0 | Durée (s) de la main ouverte pour Win + Tab |
| `maintien_poing` | 1.0 | Durée (s) du poing pour pause / reprise |
| `zone_morte_defilement` | 0.05 | Écart vertical (part de la hauteur de l'image) sans défilement |
| `vitesse_defilement` | 6000 | Vitesse du défilement (plus grand = plus rapide) |

---

## Limites connues

- **Fenêtres protégées :** Windows interdit aux logiciels de cliquer sur les fenêtres de sécurité (« Voulez-vous autoriser cette application à apporter des modifications… ») et sur les applications lancées en administrateur (par exemple le Gestionnaire des tâches), sauf si GestePilot lui-même est lancé en administrateur. Utilisez la souris ou le pavé tactile dans ces cas-là.
- **Voyant de la webcam :** il reste allumé tant que GestePilot est actif. En pause par `Ctrl+Alt+G` ou par le menu, la caméra est libérée et le voyant s'éteint ; reprenez alors avec `Ctrl+Alt+G` ou le menu. En pause par le **poing**, la caméra reste allumée (au ralenti) : c'est nécessaire pour pouvoir reprendre avec le poing.
- **Caméra déjà utilisée :** pendant un appel Teams, Zoom, etc., la webcam n'est pas disponible. GestePilot affiche un message et réessaie seul toutes les 5 secondes.
- **Un seul écran :** le curseur est projeté sur l'écran principal.
- **Une seule main** est suivie à la fois.
- **Clavier visuel :** selon la configuration de Windows, la fermeture du clavier visuel par le geste peut être refusée ; fermez-le alors avec sa croix.
- **Raccourci `Ctrl+Alt+G` :** s'il est déjà utilisé par un autre logiciel, il ne fonctionnera pas (c'est noté dans `gestepilot.log`) ; utilisez le menu de l'icône.

---

## Dépannage

- **Rien ne se passe au lancement :** ouvrez `gestepilot.log` dans le dossier de GestePilot, il décrit les erreurs.
- **La main n'est pas détectée :** lancez `TEST_CAMERA.bat`, améliorez l'éclairage, rapprochez-vous.
- **Le curseur tremble :** baissez `filtre_min_cutoff` (ex. 0.8). **Il est en retard :** augmentez `filtre_beta` (ex. 0.05).
- **Les clics se déclenchent trop facilement :** baissez `pincement_entree` (ex. 0.20). **Pas assez :** augmentez-le (ex. 0.30).
- **« GestePilot est déjà lancé » :** l'application tourne déjà (regardez la zone de notification).

---

## Pour les curieux : organisation du code

| Fichier | Rôle |
|---------|------|
| `main.py` | Démarrage, threads, état partagé, boucle caméra → gestes → actions |
| `camera_hand.py` | Webcam (OpenCV) et détection de la main (MediaPipe `HandLandmarker`, API Tasks) |
| `gestures.py` | Reconnaissance des gestes (indépendant de Windows et de la caméra) |
| `filters.py` | Filtre One Euro (lissage du curseur) |
| `mouse_keyboard.py` | Souris, clavier et fenêtres via l'API Windows (`ctypes`) |
| `overlay.py` | Anneau coloré autour du curseur (tkinter) |
| `tray.py` | Icône et menu de la zone de notification (pystray) |
| `config.py` | Lecture/écriture de `config.json` |
| `tests/` | Tests automatiques (`.venv\Scripts\python.exe -m pytest tests`) |

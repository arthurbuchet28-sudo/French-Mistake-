# GestePilot

Contrôlez votre PC Windows avec les doigts d'une main, filmés par la webcam de votre ordinateur portable. GestePilot tourne en arrière-plan : une icône dans la zone de notification (en bas à droite) et un petit anneau coloré qui suit le curseur.

---

## Installation pas à pas

1. **Copiez le dossier `GestePilot`** où vous voulez (par exemple dans `Documents`).
2. **Double-cliquez sur `INSTALLER.bat`.**
   - S'il manque Python 3.12 ou 3.13, le script propose de l'installer (répondez `O`). Si on vous demande ensuite de relancer `INSTALLER.bat`, fermez la fenêtre et double-cliquez de nouveau dessus.
   - Le script crée un environnement Python isolé (`.venv`), installe les bibliothèques et télécharge le modèle de détection de la main (~8 Mo).
   - Attendez le message **« Installation terminee »**.
3. **Testez la détection :** double-cliquez sur `TEST_CAMERA.bat`. Une fenêtre montre votre main, les 21 points détectés, le geste reconnu, le nombre d'images par seconde (FPS) et la **jauge du tap** (en bas à gauche). Le rectangle bleu est la « zone active » (voir plus bas) et le cercle bleu clair, à la base de l'index, est le point qui pilote le curseur.
4. **Utilisation normale :** double-cliquez sur `LANCER.bat`. Aucune fenêtre ne s'ouvre ; la notification « GestePilot est actif » apparaît et l'icône verte se place dans la zone de notification (elle est parfois cachée derrière la petite flèche `^`).
5. **Démarrage automatique (facultatif) :** `DEMARRAGE_AUTO_ACTIVER.bat` lance GestePilot à chaque ouverture de session Windows. `DEMARRAGE_AUTO_DESACTIVER.bat` annule cela.

> Windows peut afficher « Windows a protégé votre ordinateur » au premier double-clic sur un `.bat` : cliquez sur **Informations complémentaires** puis **Exécuter quand même**.

---

## Les gestes

Tenez la main face à la caméra, paume vers l'écran, à environ 40–70 cm.

| # | Geste | Commande |
|---|-------|----------|
| 1 | ☝️ **Index tendu**, les autres doigts repliés | **Déplacer le curseur** : bougez la main, le curseur suit la base de l'index |
| 2 | ✌️ **Lever le majeur** à côté de l'index (annulaire et auriculaire repliés) | **Figer le curseur** là où il est : la main peut bouger, le curseur ne bouge plus. Baissez le majeur pour reprendre. |
| 3 | ☝️ **Petit mouvement sec de l'index vers la caméra**, puis retour (comme si vous tapotiez l'écran) | **Clic gauche** à l'endroit du curseur (deux taps rapides = double-clic). Marche curseur figé (majeur levé, le plus précis) ou non. |
| 4 | ☝️ **Index incliné vers la caméra et maintenu** (≈ 0,35 s), bougez la main, puis redressez l'index | **Glisser-déposer** |
| 5 | Pincer le bout du pouce et le bout du **majeur** | **Clic droit** (un seul par pincement) |
| 6 | 🤟 **Trois doigts** : index, majeur et annulaire tendus, auriculaire replié | **Défilement** : montez la main pour défiler vers le haut, descendez-la pour défiler vers le bas. Plus l'écart est grand, plus c'est rapide. |
| 7 | Pincer le pouce et l'**annulaire** pendant **0,6 s** | **Ouvrir / fermer le clavier visuel** de Windows (pour écrire sans clavier) |
| 8 | 🖐️ **Main grande ouverte**, 5 doigts tendus et écartés, pendant **1 s** | **Vue des fenêtres** (Win + Tab) |
| 9 | ✊ **Poing fermé** pendant **1 s** | **Pause / reprise**. En pause, seul ce geste est reconnu. Ouvrez la main avant de pouvoir rebasculer. |

**Raccourci clavier :** `Ctrl + Alt + G` met en pause ou relance GestePilot à tout moment.

### Couleur de l'anneau

| Couleur | Signification |
|---------|---------------|
| Cyan | déplacement |
| Bleu | curseur figé (majeur levé) |
| Vert | tap en cours, clic, ou glisser-déposer (bouton gauche enfoncé) |
| Orange | défilement |
| Violet (bref) | clic droit |
| Jaune + arc | geste à maintenir en cours (clavier, main ouverte, poing) : l'arc montre la progression |
| Gris | en pause, main détectée |
| (rien) | aucune main détectée : GestePilot ne touche à rien, votre souris et votre pavé tactile fonctionnent normalement |

### Viser puis cliquer

1. Amenez le curseur sur la cible avec l'index.
2. **Levez le majeur** : l'anneau devient bleu, le curseur est figé (s'il a un peu glissé pendant que vous leviez le majeur, il revient tout seul à l'endroit visé).
3. Faites un **tap de l'index** : le clic part exactement là. Vous pouvez faire plusieurs taps (double-clic).
4. **Baissez le majeur** : le curseur rejoint doucement votre main.

### Le clic par « tap »

- Le geste est **court et sec** : l'index bascule un peu vers la caméra puis revient, comme pour tapoter une vitre. Un mouvement lent (main qui tourne doucement) ne clique pas, et fermer le poing ne clique jamais.
- Le curseur est piloté par la **base** de l'index, qui ne bouge presque pas pendant le tap. Et dès que le tap est détecté, le curseur se **fige** et revient à l'endroit où il était juste avant le geste : le clic tombe exactement sur la cible.
- Pour un **double-clic**, faites deux taps rapides : le deuxième clic est placé exactement au même endroit que le premier.
- Si les clics se déclenchent difficilement ou trop facilement, ouvrez `TEST_CAMERA.bat` et regardez la **jauge « Tap »** en bas à gauche : le clic part quand la barre dépasse le trait rouge (elle devient verte). Réglez ensuite `tap_seuil` (voir les réglages).

### Fluidité

La caméra ne donne qu'environ 30 images par seconde. Pour éviter les à-coups, GestePilot fait **glisser** le curseur en continu environ 200 fois par seconde entre deux images, et lisse les petits tremblements de la main. Après un clic, le curseur reste figé 150 ms puis rejoint doucement votre main.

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
- **Écrire :** ouvrez le clavier visuel (pouce + annulaire 0,6 s), puis « cliquez » sur les touches : visez avec l'index, levez le majeur, tap de l'index.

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
| `zone_y_min`, `zone_y_max` | 0.25, 0.75 | Partie de l'image (hauteur) projetée sur tout l'écran (position de la base de l'index) |
| `confiance_detection` | 0.6 | Confiance minimale pour détecter une main |
| `confiance_presence` | 0.6 | Confiance minimale de présence de la main |
| `confiance_suivi` | 0.5 | Confiance minimale du suivi d'une image à l'autre |
| `ratio_doigt_tendu` | 1.1 | Un doigt est tendu si poignet→bout > poignet→articulation × ce ratio |
| `ratio_doigt_replie` | 1.05 | Un doigt est replié (comme dans un poing) si poignet→bout < poignet→base du doigt × ce ratio |
| `pincement_entree` | 0.25 | Distance pouce↔doigt en dessous de laquelle le pincement commence |
| `pincement_sortie` | 0.35 | Distance au-delà de laquelle le pincement est relâché (anti-clignotement) |
| `ecart_main_ouverte` | 0.28 | Écart moyen minimal entre les bouts des doigts pour la « main grande ouverte » |
| `images_stables` | 3 | Nombre d'images identiques avant qu'un geste soit pris en compte |
| `tap_seuil` | 0.12 | Sensibilité du clic par tap : **plus petit = clic plus facile** (ex. 0.09), plus grand = moins de clics involontaires (ex. 0.16) |
| `tap_fenetre` | 0.20 | Durée maximale (s) du mouvement de l'index pour qu'il compte comme un tap « sec » |
| `tap_retour` | 0.5 | Le clic part quand l'index est revenu de cette fraction du mouvement (0.5 = à mi-chemin) |
| `tap_amplitude_max` | 0.8 | Au-delà, le mouvement est trop grand : c'est un poing qui se ferme, pas un clic |
| `tap_poids_profondeur` | 0.5 | Importance de la profondeur (rapprochement de la caméra) dans la détection du tap |
| `tap_intervalle_min` | 0.12 | Délai minimal (s) entre deux taps |
| `double_clic_delai`, `double_clic_distance` | 0.5, 25 | Deux taps à moins de 0,5 s et 25 pixels cliquent exactement au même endroit (double-clic) |
| `filtre_min_cutoff` | 0.9 | Lissage du curseur au repos (plus petit = plus stable mais plus de retard) |
| `filtre_beta` | 0.015 | Réactivité aux mouvements rapides (plus grand = moins de retard) |
| `filtre_d_cutoff` | 1.0 | Lissage de la vitesse utilisée par le filtre |
| `lissage_affichage` | 0.05 | Douceur du glissement du curseur (s) : plus grand = plus fluide mais un peu plus de retard |
| `frequence_curseur` | 200 | Nombre de déplacements du curseur par seconde |
| `delai_deblocage_glisser` | 0.35 | Durée (s) pendant laquelle l'index doit rester incliné pour commencer un glisser-déposer |
| `retour_decalage` | 0.4 | Durée (s) pour que le curseur rejoigne l'index après un glisser |
| `gel_apres_relachement` | 0.15 | Durée (s) pendant laquelle le curseur reste figé après un clic |
| `duree_flash_clic_droit` | 0.2 | Durée (s) du flash violet (clic droit) ou vert (clic gauche) |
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
- **Le curseur tremble :** baissez `filtre_min_cutoff` (ex. 0.6) ou augmentez `lissage_affichage` (ex. 0.08). **Il est en retard :** augmentez `filtre_beta` (ex. 0.03) ou baissez `lissage_affichage` (ex. 0.03).
- **Le curseur avance par à-coups :** regardez les FPS dans `TEST_CAMERA.bat`. En dessous de 20, éclairez mieux votre main (dans le noir, la webcam ralentit d'elle-même).
- **Le tap ne clique pas assez :** baissez `tap_seuil` (ex. 0.09). **Il clique tout seul :** augmentez-le (ex. 0.16).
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

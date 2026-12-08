# ProspectMap 01

Carte interactive de prospection commerciale B2B pour le département de l'Ain (01).
Application 100 % front-end : pas de serveur, pas de compte, pas d'installation.
Les données restent dans votre navigateur.

![Aperçu](apercu.png)

## Lancer l'application

**Méthode simple** : double-cliquez sur `index.html`. L'application s'ouvre dans votre navigateur (Chrome, Edge ou Firefox récents).

**Méthode recommandée** (adresse fixe, utile si vous changez de dossier) : dans un terminal ouvert dans ce dossier, lancez

```bash
python3 -m http.server 8000
```

puis ouvrez http://localhost:8000.

Une connexion Internet est nécessaire pour le fond de carte, le géocodage des adresses et le calcul d'itinéraire. Tout le reste fonctionne hors ligne.

> Les données sont liées au navigateur **et** à l'adresse d'ouverture : un fichier ouvert par double-clic et la version http://localhost:8000 ont chacun leur propre sauvegarde. Choisissez une méthode et gardez-la, ou passez par l'export / import JSON.

## Fonctionnalités

| Fonction | Où la trouver |
|---|---|
| Fiche entreprise complète (contact, statut, prochaine action, offres, notes, historique) | clic sur un marqueur ou une ligne de la liste |
| Changement de statut en un clic, avec historique automatique | barre de statuts en haut de la fiche |
| « Fait » sur la prochaine action → ajoutée à l'historique | carte « Prochaine action » de la fiche |
| Recherche et filtres (statut, secteur, effectif, ville, offre, actions de la semaine) | panneau de gauche, bouton **Filtres** |
| Le tableau de bord suit les filtres actifs | bandeau du haut (repliable avec la flèche) |
| Marqueurs pulsants = action prévue cette semaine (ou en retard) | carte |
| Clusters colorés selon la répartition des statuts | carte, en dézoomant |
| Heatmap de densité de prospection | bouton **Heatmap** (touche H) |
| Ajout avec adresse auto-complétée et géocodée | bouton **Ajouter** (touche N) |
| Ajout à un endroit précis | clic droit sur la carte (appui long sur tablette) |
| Tournée optimisée avec tracé routier, distances, durées, lien Google Maps | bouton **+** d'une ligne, puis **Tournée** (touche T) |
| Mode confidentiel (masque noms des contacts, téléphones, e-mails) | bouton **Mode confidentiel** (touche C) |
| Offres personnalisables (nom + couleur) | ⚙ **Paramètres › Mes offres** |
| Point de départ des tournées (Bourg-en-Bresse par défaut) | ⚙ **Paramètres › Point de départ** |
| Fond de carte : sombre, CARTO, plan détaillé, satellite | icône « calques » en bas à droite |
| Import / export CSV et JSON, effacement de la démo | bouton **Données** |

Raccourcis clavier : `/` recherche · `N` nouvelle entreprise · `H` heatmap · `T` tournée · `C` confidentiel · `Échap` fermer.

## Repartir de zéro avec vos données

Au premier lancement, 30 entreprises **fictives** et 4 offres de démonstration sont chargées.
Cliquez sur **Effacer les données de démo** (bandeau du haut ou **Données**) : seules les fiches de démonstration sont supprimées, vos propres fiches sont conservées.
Le bouton **Recharger la démo** les remet à tout moment.

## Importer vos entreprises depuis Excel

1. Ouvrez `modele-import.csv` dans Excel (ou téléchargez-le via **Données › Modèle CSV**) et remplissez une ligne par entreprise. Vous pouvez aussi garder votre propre fichier : les en-têtes courants sont reconnus automatiquement (`Raison sociale`, `Nom`, `CP`, `Commune`, `Tél`, `Mail`, `Interlocuteur`, `Activité`…).
2. Dans Excel : **Fichier › Enregistrer sous › CSV UTF-8 (délimité par des virgules)**. Les séparateurs `;` et `,` sont acceptés.
3. Dans l'application : **Données › Choisir un fichier…**, puis **Ajouter à mes données** (ou **Remplacer mes données**).
4. Les adresses sans coordonnées sont géocodées automatiquement (barre de progression). Une ville seule suffit pour placer une entreprise au centre de la commune.

Colonnes reconnues (seule **Entreprise** est obligatoire) :

| Colonne | Format accepté |
|---|---|
| Entreprise | texte |
| Adresse, Code postal, Ville | texte |
| Secteur | texte libre |
| Effectif | tranche (`1-9`, `10-49`, `50-249`, `250+`) **ou** nombre de salariés (converti) |
| Contact, Fonction, Téléphone, E-mail | texte |
| Statut | `À contacter`, `Contacté`, `RDV pris`, `Client`, `Pas intéressé` (variantes comme « RDV », « signé » ou « refus » reconnues) |
| Dernier contact, Date prochaine action | `JJ/MM/AAAA` ou `AAAA-MM-JJ` |
| Prochaine action, Notes | texte |
| Offres présentées | noms séparés par `\|` ou `,` (une offre inconnue est créée automatiquement) |
| Latitude, Longitude | facultatif (sinon géocodage) |

Un fichier `.xlsx` ne peut pas être lu directement : enregistrez-le d'abord en CSV (étape 2).

## Sauvegarde

Les données sont stockées dans le `localStorage` du navigateur. Vider les données de navigation les efface : exportez régulièrement une **Sauvegarde JSON** (**Données › Exporter**). Elle contient les fiches, l'historique et les paramètres, et se réimporte par le même bouton d'import.

## Architecture

```
prospectmap-01/
├── index.html              structure de l'interface
├── css/styles.css          thème sombre, effet verre, animations, responsive
├── vendor/                 Leaflet 1.9.4, Leaflet.markercluster 1.5.3, Leaflet.heat 0.2.0 (copies locales)
├── js/
│   ├── data/ain-geojson.js contour du département (IGN, via france-geojson)
│   ├── data/demo-data.js   30 entreprises fictives + 4 offres
│   ├── utils.js            dates, formatage, DOM, notifications
│   ├── store.js            état, sauvegarde localStorage, événements
│   ├── geocode.js          API Adresse (recherche, autocomplétion, inverse)
│   ├── map.js              carte, contour, masque, marqueurs, clusters, heatmap
│   ├── dashboard.js        compteurs animés, anneau, histogramme mensuel
│   ├── sidebar.js          recherche, filtres, tri, liste
│   ├── detail.js           fiche entreprise et formulaire
│   ├── tour.js             tournée (OSRM + repli local plus-proche-voisin / 2-opt)
│   ├── io.js               import / export CSV et JSON
│   ├── settings.js         paramètres
│   └── app.js              démarrage, barre d'outils, raccourcis
├── modele-import.csv       modèle d'import
└── tests/e2e.mjs           test de bout en bout (Playwright)
```

Les modules communiquent par un petit bus d'événements (`companies`, `filters`, `tour`, `settings`) : une modification dans le store met à jour la carte, la liste et le tableau de bord en même temps.

## Services externes (gratuits, sans clé)

- **Géocodage** : API Adresse / Base Adresse Nationale. L'adresse historique `api-adresse.data.gouv.fr` est reprise par l'IGN sur `data.geopf.fr/geocodage` (même format). L'application interroge le nouveau point d'accès et bascule sur l'ancien si besoin.
- **Fond de carte** : Esri « Dark Gray Canvas » par défaut. CARTO Dark Matter reste disponible dans le sélecteur, mais CARTO peut désormais afficher « API KEY REQUIRED » selon le réseau.
- **Itinéraires** : serveur de démonstration OSRM (`router.project-osrm.org`). S'il ne répond pas, l'application calcule un ordre optimisé à vol d'oiseau (distances estimées).

## Tests

```bash
node tests/e2e.mjs
```

Le test (Playwright + Chromium) lance un serveur local et vérifie 55 points : chargement de la démo, filtres, recherche, fiche et flyTo, ajout avec géocodage, clic droit, heatmap, tournée, mode confidentiel, paramètres, exports CSV / JSON, persistance après rechargement, effacement de la démo, import CSV et affichage tablette.

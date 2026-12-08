# Prospection Ain — carte des entreprises actives du département (01)

Carte interactive de toutes les entreprises actives de l'Ain, construite uniquement à partir de
données publiques officielles. **Aucune valeur n'est inventée, estimée ou extrapolée** : chaque
information affiche sa source et son année ; ce qui n'existe pas s'affiche « Non disponible »,
« Non publié » ou « Aucun groupe identifié ».

![Aperçu sur le jeu de test de Bourg-en-Bresse](apercu.png)

Le projet a deux parties :

1. un **pipeline** Python qui télécharge et assemble les données (sur votre ordinateur, une fois,
   puis à chaque mise à jour) ;
2. une **carte web** (MapLibre GL, rendu WebGL) qui lit le résultat.

## Sources utilisées

| Ordre | Source | Ce qu'on en tire | Conditions |
|---|---|---|---|
| 1 | Base SIRENE de l'INSEE, fichiers stock Parquet (data.gouv.fr) | établissements et entreprises actifs, adresse, coordonnées Lambert 93, NAF, tranche d'effectif et son année, catégorie (PME/ETI/GE) et son année, date de création | Licence Ouverte. Statut de diffusion respecté (voir plus bas) |
| 2 | API Recherche d'entreprises (recherche-entreprises.api.gouv.fr) | chiffre d'affaires et résultat par année, dirigeants personnes morales, opposition à la prospection commerciale (RNE) | 7 requêtes/s max par IP : le pipeline s'arrête à 5/s, respecte les réponses 429 et l'en-tête Retry-After, met chaque réponse en cache |
| 3 | Ratios financiers INPI/BCE (data.economie.gouv.fr) | CA manquant ou plus récent, CA consolidé des sociétés mères (bilans K) | Licence Ouverte 2.0. Quota 50 000 appels/jour : le pipeline en fait environ un pour 100 entreprises |
| — | Pappers | **non utilisé** | La documentation officielle de l'API Pappers n'a pas pu être consultée pendant le développement : rien n'a été codé à l'aveugle. Le pipeline fonctionne entièrement sans |

Autres données : communes de l'Ain et leur centre officiel (API Découpage administratif,
geo.api.gouv.fr), libellés NAF (dépôt de l'Annuaire des Entreprises, licence MIT), contour du
département (IGN via france-geojson), fond de carte OpenFreeMap (données OpenStreetMap).

### Ce que les sources ne permettent pas (et que la carte n'invente donc pas)

- **Effectif exact** : aucune source ouverte ne le publie. La carte montre la tranche SIRENE
  (ex. « 20 à 49 salariés ») et son année. L'effectif cumulé du tableau de bord est une fourchette
  (somme des bornes basses et hautes des tranches). La taille des points et la carte « Effectifs »
  utilisent la borne basse de la tranche.
- **Groupe « confirmé »** : aucune source ouverte ne publie les liens capitalistiques. Quand une
  personne morale (hors commissaire aux comptes) dirige l'entreprise au RNE, la carte indique
  « probable, via dirigeant personne morale », avec le nom, le SIREN, la tranche d'effectif et, s'il
  est publié, le CA consolidé de cette société. Sinon : « Aucun groupe identifié ».
- **Catégorie TPE** : elle n'existe pas dans SIRENE (catégories PME, ETI, GE ; les micro-entreprises
  sont comptées dans PME). La carte n'invente pas de « TPE ».
- **Diffusion partielle** (statut « P ») : adresse et coordonnées non diffusées → l'établissement est
  placé au centre de sa commune, avec un cercle creux et la mention « position approximative ». Pour
  un entrepreneur individuel en diffusion partielle, le nom, les prénoms et l'enseigne ne sont pas
  affichés (« Identité non diffusible »).
- **Comptes confidentiels** : quand une entreprise a déposé ses comptes en confidentialité, le jeu
  INPI/BCE inscrit 0 à la place du chiffre d'affaires. Ce 0 n'est jamais affiché comme « 0 € » :
  la fiche indique « Comptes déposés en confidentialité : chiffre d'affaires non publié ». Un CA
  nul n'est affiché que s'il figure dans un bilan public.
- **Opposition à la prospection** : l'API indique si l'entreprise s'est opposée, au RNE, à la
  réutilisation de ses données à des fins de prospection commerciale. Ces entreprises portent un
  badge orange ; une case des filtres permet de les masquer. Pensez-y avant de démarcher.

## Installation (une seule fois)

Il faut **Python 3.10 ou plus récent** (python.org, cochez « Add Python to PATH » sous Windows)
et environ **4 Go d'espace disque** (fichiers SIRENE).

Sous Windows : double-cliquez sur `windows\1-installer.bat`.
Sous macOS / Linux, dans un terminal ouvert dans ce dossier :

```bash
python3 -m pip install -r pipeline/requirements.txt
```

## Étape A — test sur Bourg-en-Bresse

Windows : `windows\2-test-bourg-en-bresse.bat`. macOS / Linux :

```bash
python3 pipeline/lancer.py --commune 01053
```

Ce qui se passe :

1. téléchargement des deux fichiers SIRENE du mois (environ 3 Go, reprise automatique si la
   connexion coupe) ;
2. filtre des établissements actifs de Bourg-en-Bresse ;
3. interrogation de l'API Recherche d'entreprises (environ 10 000 entreprises : quelques minutes,
   car l'API est interrogée par paquets de 25 par secteur) ;
4. ratios INPI/BCE ;
5. export pour la carte et **rapport de couverture** affiché à la fin (aussi dans
   `donnees/rapports/rapport_couverture.md`).

Ouvrez ensuite la carte (`windows\4-ouvrir-la-carte.bat` ou `python3 pipeline/lancer.py --servir`) :
elle s'ouvre dans le navigateur sur http://localhost:8000.

**Contrôle** : le fichier `donnees/rapports/controle_aleatoire.md` liste 10 entreprises tirées au
hasard (la moitié avec un CA), avec leurs valeurs et le lien vers l'Annuaire des Entreprises.
Ouvrez les liens et comparez. (Le site de l'annuaire bloque la lecture automatique, d'où ce contrôle
à la main.)

## Étape B — tout le département

Windows : `windows\3-tout-le-departement.bat`. macOS / Linux :

```bash
python3 pipeline/lancer.py
```

Les fichiers SIRENE et les réponses déjà obtenues pour Bourg-en-Bresse sont réutilisés. Comptez
de 30 minutes à 2 heures selon la connexion (environ 390 communes). **Le script peut être arrêté
à tout moment (Ctrl+C ou fermeture de la fenêtre) et relancé avec la même commande** : il reprend
là où il s'était arrêté, sans redemander ce qui est déjà en cache. Si des requêtes ont échoué
(coupure réseau), le message de fin le dit : relancez simplement la commande.

## Mettre à jour les données

L'INSEE publie un nouveau stock SIRENE au début de chaque mois. Windows :
`windows\5-mettre-a-jour.bat`. macOS / Linux :

```bash
python3 pipeline/lancer.py --maj
```

La mise à jour télécharge le nouveau stock s'il existe (l'ancien est supprimé), refiltre, et
réinterroge les réponses API et INPI de plus de 30 jours (`--age 60` pour changer ce délai).
Votre suivi de prospection n'est pas touché : il est enregistré dans le navigateur et rattaché
au SIRET.

## Utiliser la carte

- **Points** colorés selon la tranche d'effectif de l'établissement, taille selon la tranche,
  regroupés en grappes quand on dézoome (clic sur une grappe = zoom). Cercle creux = position
  approximative. Plusieurs établissements au même endroit : un clic ouvre la liste.
- **Densité / Effectifs** : cartes de chaleur (nombre d'établissements, ou borne basse des tranches).
- **Fiche** (clic sur un point) : établissement, entreprise, chiffre d'affaires et historique,
  groupe, autres établissements, sources et dates, lien vers l'Annuaire des Entreprises.
- **Filtres** : tranche d'effectif, établissements sans salarié (masqués par défaut), CA publié
  ou non et fourchette en k€, groupe, catégorie, secteur, code NAF, commune, suivi, opposition
  à la prospection.
- **Recherche** (touche `/`) : nom, enseigne, SIREN, SIRET ou commune, puis zoom sur le résultat.
- **Tableau de bord** de la zone visible : nombre d'établissements et d'entreprises, effectif
  cumulé (fourchette), part avec CA publié, répartition par taille et par secteur, top 20 par
  effectif et par chiffre d'affaires.
- **Suivi de prospection** dans chaque fiche : statut (À contacter, Contacté, RDV pris, Client,
  Pas intéressé), date de relance, notes. Les établissements suivis sont entourés d'un anneau de
  la couleur du statut. Enregistré dans le navigateur : utilisez toujours le même navigateur et
  la même adresse (http://localhost:8000).
- **Exporter CSV** : la sélection filtrée, avec les sources, années, suivi et lien vers l'annuaire
  (s'ouvre dans Excel, séparateur point-virgule).

## Options du pipeline

```text
python3 pipeline/lancer.py [options]
  --commune 01053     une seule commune (code INSEE)
  --etapes 3,4,5      relancer seulement certaines étapes
  --maj               mise à jour (cache de plus de --age jours rafraîchi)
  --debit 5           requêtes/seconde vers l'API (7 maximum autorisé)
  --sans-lots         interroger l'API entreprise par entreprise (plus lent)
  --servir            ouvrir la carte
  -v                  journal détaillé (donnees/rapports/journal.log)
```

## Organisation des fichiers

```text
pipeline/
  lancer.py               point d'entrée
  etape1_telecharger.py   SIRENE (adresses lues dans l'API data.gouv.fr), communes, libellés
  etape2_filtrer.py       Ain + actifs, diffusion partielle, Lambert 93 → GPS
  etape3_api.py           API Recherche d'entreprises (cache, débit, reprise)
  etape4_ratios.py        ratios INPI/BCE (cache, reprise)
  etape5_fusion.py        fusion, export web, rapport de couverture
web/                      la carte (ouvrir avec --servir)
donnees/                  créé par le pipeline : fichiers bruts, cache, rapports (non versionné)
tests/                    tests du pipeline et de la carte
windows/                  raccourcis double-clic pour Windows
```

## Tests

```bash
python3 tests/test_pipeline.py
node tests/e2e.mjs
```

`test_pipeline.py` vérifie les règles (diffusion partielle, filtre, choix du CA, exclusion des
commissaires aux comptes, absence de donnée inventée) sur des cas d'école. `e2e.mjs` teste la carte
dans Chromium sur le jeu de test de Bourg-en-Bresse produit par `tests/construire_jeu_test.py`.

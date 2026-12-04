# Carte des législatives 2024

**Démo en ligne : https://carte-legislatives.vercel.app**

Démo de data journalisme : un widget en JavaScript intégrable dans un article, qui montre qui a été élu·e dans chacune des 577 circonscriptions aux élections législatives de juin et juillet 2024.

- **Carte** MapLibre, sans fond de plan : seuls les contours des circonscriptions sont dessinés, colorés selon le bloc de l'élu·e.
- **Recherche par commune ou code postal**, via l'API Géo de l'État, puis recherche du polygone qui contient le centre de la commune.
- **Tableau** triable et filtrable, version accessible au clavier et au lecteur d'écran des mêmes données.
- **Chargement paresseux** : rien n'est téléchargé tant que le widget n'approche pas de l'écran, et MapLibre est dans un bundle à part.

## Données

`pipeline/build_data.py` (Python + Pandas) télécharge les résultats définitifs du ministère de l'Intérieur sur data.gouv.fr, retient pour chaque circonscription le tour où l'élu·e a été désigné·e, regroupe les nuances en cinq blocs et écrit `public/data/resultats.json`. Les contours sont simplifiés par [mapshaper](https://github.com/mbloch/mapshaper) en conservant la topologie.

Le workflow GitHub « Données » fait tout cela et versionne les fichiers produits.

Sources, sous Licence Ouverte 2.0 :
- [Résultats définitifs du 1er tour](https://www.data.gouv.fr/datasets/6682d0c255dcda5df20b1d90) et [du 2nd tour](https://www.data.gouv.fr/datasets/668b4092826ddcf70e9e62cd)
- [Contours géographiques des circonscriptions législatives](https://www.data.gouv.fr/datasets/contours-geographiques-des-circonscriptions-legislatives)

## Intégrer le widget

```html
<div data-carte-legislatives></div>
<script type="module" src="https://…/carte-legislatives.js"></script>
```

## Développer

```bash
npm ci
pip install -r pipeline/requirements.txt
npm run data        # télécharge et prépare les données
npm run dev         # serveur local Parcel
npm test            # tests TypeScript (Vitest)
cd pipeline && python -m pytest
```

Stack : TypeScript, SASS, MapLibre GL, Parcel, Python, Pandas, GitHub Actions.

"""Prépare les données de la carte des législatives 2024.

Télécharge les résultats officiels (ministère de l'Intérieur, data.gouv.fr),
garde pour chaque circonscription le tour décisif (le 1er tour si un·e
candidat·e y a été élu·e, sinon le 2nd), et écrit :

- public/data/resultats.json : une entrée par circonscription
- data/raw/ : les fichiers sources téléchargés (non versionnés)

Les contours sont simplifiés à part, par mapshaper (voir package.json).

Usage : python pipeline/build_data.py [--offline]
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "public" / "data"

SOURCES = {
    "t1.csv": "https://static.data.gouv.fr/resources/elections-legislatives-des-30-juin-et-7-juillet-2024-resultats-definitifs-du-1er-tour/20240710-171413/resultats-definitifs-par-circonscriptions-legislatives.csv",
    "t2.csv": "https://static.data.gouv.fr/resources/elections-legislatives-des-30-juin-et-7-juillet-2024-resultats-definitifs-du-2nd-tour/20240710-170728/resultats-definitifs-par-circonscription.csv",
    "contours.geojson": "https://static.data.gouv.fr/resources/contours-geographiques-des-circonscriptions-legislatives/20240613-191520/circonscriptions-legislatives-p10.geojson",
}

# Nuances du ministère regroupées en grands blocs pour la couleur de la carte.
BLOCS = {
    "gauche": {"UG", "FI", "SOC", "ECO", "COM", "VEC", "DVG", "EXG", "RDG"},
    "centre": {"ENS", "HOR", "UDI", "DVC", "MDM", "REN"},
    "droite": {"LR", "DVD"},
    "rn": {"RN", "UXD", "EXD", "REC", "DSV"},
}

# Les résultats codent l'outre-mer en 97x/98x, les contours en lettres (ZA, ZB…).
OUTRE_MER = {
    "971": "ZA", "972": "ZB", "973": "ZC", "974": "ZD", "976": "ZM",
    "975": "ZS", "977": "ZX", "978": "ZX", "986": "ZW", "987": "ZP", "988": "ZN",
}


def bloc(nuance: str) -> str:
    for nom, nuances in BLOCS.items():
        if nuance in nuances:
            return nom
    return "autres"


def code_circo(code: str) -> str:
    """Normalise un code de circonscription vers le format des contours ("0101", "2A01", "ZA01", "ZZ01")."""
    code = str(code).strip().strip('"')
    for prefixe, lettres in OUTRE_MER.items():
        if code.startswith(prefixe) and len(code) == len(prefixe) + 2:
            return lettres + code[len(prefixe):]
    if len(code) == 3 and code.isdigit():  # "101" lu comme nombre
        code = code.zfill(4)
    return code


def pourcentage(valeur) -> float | None:
    if valeur is None or (isinstance(valeur, float) and pd.isna(valeur)):
        return None
    texte = str(valeur).replace("%", "").replace(",", ".").strip()
    return round(float(texte), 2) if texte else None


def candidats(ligne: pd.Series) -> list[dict]:
    resultat = []
    i = 1
    while f"Nuance candidat {i}" in ligne.index:
        nuance = ligne[f"Nuance candidat {i}"]
        if isinstance(nuance, str) and nuance.strip():
            resultat.append({
                "nom": f"{ligne[f'Prénom candidat {i}']} {ligne[f'Nom candidat {i}']}".strip(),
                "nuance": nuance.strip(),
                "bloc": bloc(nuance.strip()),
                "voix": int(ligne[f"Voix {i}"]),
                "pct": pourcentage(ligne[f"% Voix/exprimés {i}"]),
                "elu": str(ligne.get(f"Elu {i}", "")).strip().lower() in {"élu", "elu", "élue", "true"},
            })
        i += 1
    return sorted(resultat, key=lambda c: c["voix"], reverse=True)


def lire(chemin: Path) -> pd.DataFrame:
    return pd.read_csv(chemin, sep=";", dtype=str, encoding="utf-8", keep_default_na=False)


def circonscriptions(t1: pd.DataFrame, t2: pd.DataFrame) -> dict[str, dict]:
    t2_par_code = {code_circo(l["Code circonscription législative"]): l for _, l in t2.iterrows()}
    sortie: dict[str, dict] = {}
    for _, ligne in t1.iterrows():
        code = code_circo(ligne["Code circonscription législative"])
        tour, source = 1, ligne
        if not any(c["elu"] for c in candidats(ligne)) and code in t2_par_code:
            tour, source = 2, t2_par_code[code]
        liste = candidats(source)
        elu = next((c for c in liste if c["elu"]), None)
        sortie[code] = {
            "dep": ligne["Libellé département"],
            "circo": ligne["Libellé circonscription législative"],
            "tour": tour,
            "inscrits": int(source["Inscrits"]),
            "participation": pourcentage(source["% Votants"]),
            "elu": elu,
            "candidats": liste,
        }
    return sortie


def telecharger(offline: bool) -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for nom, url in SOURCES.items():
        cible = RAW / nom
        if offline or cible.exists():
            continue
        print(f"Téléchargement de {nom}…")
        requete = urllib.request.Request(url, headers={"User-Agent": "carte-legislatives (demo)"})
        with urllib.request.urlopen(requete, timeout=120) as reponse:
            cible.write_bytes(reponse.read())


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true", help="utiliser data/raw sans télécharger")
    args = parser.parse_args()

    telecharger(args.offline)
    resultats = circonscriptions(lire(RAW / "t1.csv"), lire(RAW / "t2.csv"))

    contours = json.loads((RAW / "contours.geojson").read_text(encoding="utf-8"))
    codes_carte = {f["properties"]["codeCirconscription"] for f in contours["features"]}
    absents = sorted(codes_carte - resultats.keys())
    if absents:
        print(f"Circonscriptions de la carte sans résultat : {absents}", file=sys.stderr)
        return 1

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "resultats.json").write_text(
        json.dumps({"source": "Ministère de l'Intérieur, data.gouv.fr (Licence Ouverte 2.0)",
                    "circonscriptions": resultats}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    elus = pd.Series([r["elu"]["bloc"] if r["elu"] else "aucun" for r in resultats.values()]).value_counts()
    print(f"{len(resultats)} circonscriptions écrites. Élus par bloc :\n{elus.to_string()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

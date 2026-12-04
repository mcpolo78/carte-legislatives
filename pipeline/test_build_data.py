import pandas as pd

from build_data import bloc, candidats, circonscriptions, code_circo, pourcentage


def ligne(code, *cands, inscrits="1000", votants="60,00%"):
    data = {"Code circonscription législative": code, "Libellé département": "Ain",
            "Libellé circonscription législative": "1ère circonscription",
            "Inscrits": inscrits, "% Votants": votants}
    for i, (nuance, nom, voix, pct, elu) in enumerate(cands, start=1):
        data.update({f"Nuance candidat {i}": nuance, f"Nom candidat {i}": nom,
                     f"Prénom candidat {i}": "A.", f"Voix {i}": str(voix),
                     f"% Voix/exprimés {i}": pct, f"Elu {i}": elu})
    return data


def test_code_circo_normalise_outre_mer_et_zeros():
    assert code_circo("0101") == "0101"
    assert code_circo("101") == "0101"
    assert code_circo("97101") == "ZA01"
    assert code_circo("97602") == "ZM02"
    assert code_circo("2A01") == "2A01"
    assert code_circo("ZZ05") == "ZZ05"


def test_pourcentage():
    assert pourcentage("43,52%") == 43.52
    assert pourcentage("") is None


def test_bloc():
    assert bloc("UG") == "gauche"
    assert bloc("ENS") == "centre"
    assert bloc("LR") == "droite"
    assert bloc("UXD") == "rn"
    assert bloc("REG") == "autres"


def test_candidats_tries_par_voix_et_elu_detecte():
    s = pd.Series(ligne("0101", ("RN", "B", 100, "40,00%", ""), ("LR", "C", 150, "60,00%", "élu")))
    liste = candidats(s)
    assert [c["nuance"] for c in liste] == ["LR", "RN"]
    assert liste[0]["elu"] and not liste[1]["elu"]


def test_tour_decisif():
    t1 = pd.DataFrame([
        ligne("0101", ("UG", "A", 600, "60,00%", "élu"), ("RN", "B", 400, "40,00%", "")),
        ligne("0102", ("ENS", "C", 300, "30,00%", ""), ("RN", "D", 350, "35,00%", "")),
    ])
    t2 = pd.DataFrame([ligne("0102", ("ENS", "C", 520, "52,00%", "élu"), ("RN", "D", 480, "48,00%", ""))])
    res = circonscriptions(t1, t2)
    assert res["0101"]["tour"] == 1 and res["0101"]["elu"]["bloc"] == "gauche"
    assert res["0102"]["tour"] == 2 and res["0102"]["elu"]["nuance"] == "ENS"
    assert res["0102"]["participation"] == 60.0

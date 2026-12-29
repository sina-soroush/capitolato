from enum import StrEnum
from zoneinfo import ZoneInfo

ROME = ZoneInfo("Europe/Rome")


class Region(StrEnum):
    PIEMONTE = "Piemonte"
    AOSTA = "Valle d'Aosta"
    LIGURIA = "Liguria"
    LOMBARDIA = "Lombardia"
    BOLZANO = "Bolzano"
    TRENTO = "Trento"
    VENETO = "Veneto"
    FRIULI = "Friuli-Venezia Giulia"
    EMILIA = "Emilia-Romagna"
    TOSCANA = "Toscana"
    UMBRIA = "Umbria"
    MARCHE = "Marche"
    LAZIO = "Lazio"
    ABRUZZO = "Abruzzo"
    MOLISE = "Molise"
    CAMPANIA = "Campania"
    PUGLIA = "Puglia"
    BASILICATA = "Basilicata"
    CALABRIA = "Calabria"
    SICILIA = "Sicilia"
    SARDEGNA = "Sardegna"


# The codes that TED uses, in the same order.
CODES = "ITC1 ITC2 ITC3 ITC4 ITH1 ITH2 ITH3 ITH4 ITH5 ITI1 ITI2 ITI3 ITI4 ITF1 ITF2 ITF3 ITF4 ITF5"
CODE = dict(zip(Region, [*CODES.split(), "ITF6", "ITG1", "ITG2"], strict=True))
NAME = {code: region for region, code in CODE.items()}

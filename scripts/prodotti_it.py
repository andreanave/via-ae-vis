#!/usr/bin/env python3
"""Elenco dei prodotti confezionati più letti in Italia, da Open Food Facts (licenza ODbL): public/prodotti-it.json.

Serve alla ricerca alimenti senza rete e a leggere subito i codici a barre più comuni (Nave 23/12).
Resta un file a parte, con la sua licenza: non entra nel database. Nel catalogo va solo il prodotto che una persona
sceglie e conferma con l'etichetta in mano.

Uso (circa 10 minuti, legge da internet solo le colonne che servono):
  python3 -m venv /tmp/v && /tmp/v/bin/pip install duckdb && /tmp/v/bin/python scripts/prodotti_it.py
Con un argomento usa un file DuckDB già scaricato (tabella p) invece di rileggere tutto.
"""
import datetime
import json
import re
import sys

import duckdb

SOURCE = "https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet"
OUT = "public/prodotti-it.json"
MIN_SCANS = 5  # persone diverse che l'hanno letto: sotto, i dati sono spesso incompleti
MACROS = ("energy-kcal", "proteins", "carbohydrates", "fat")


def download(path):
    db = duckdb.connect(path)
    db.execute("install httpfs; load httpfs; set http_timeout=120000")
    db.execute(f"""create or replace table p as
      select code, lang, product_name, brands, quantity, unique_scans_n n, nutrition_data_per per, product_quantity_unit u,
        categories_tags cats, nutriments
      from read_parquet('{SOURCE}')
      where list_contains(countries_tags, 'en:italy') and unique_scans_n >= {MIN_SCANS} and coalesce(obsolete, false) = false""")
    return db


def valid_gtin(code):
    if not re.fullmatch(r"\d{8}|\d{12,14}", code):
        return False
    d = [int(c) for c in code]
    return (10 - sum(x * (3 if i % 2 == 0 else 1) for i, x in enumerate(reversed(d[:-1]))) % 10) % 10 == d[-1]


def clean(text, size):
    text = re.sub(r"\s+", " ", (text or "").replace("&quot;", '"').replace("&#39;", "'").replace("&amp;", "&")).strip(" -,.")
    if text.isupper() and len(text) > 4:
        text = text.capitalize()
    return text[:size].strip()


def italian_name(names, lang, code):
    """Il nome in italiano; per i prodotti con codice italiano (80-83) va bene anche quello principale."""
    by = {x["lang"]: x["text"] for x in names or []}
    if by.get("it"):
        return by["it"]
    return by.get("main") if lang == "it" or (len(code) == 13 and "80" <= code[:2] <= "83") else None


def plausible(kcal, p, c, f, fiber, cats):
    if min(kcal, p, c, f) < 0 or p + c + f > 102 or kcal > 905:
        return False
    if any("alcohol" in x or "wine" in x or "beer" in x for x in cats):
        return True
    low = 4 * p + 4 * c + 9 * f
    high = low + 2 * (fiber or 0)
    if any("chewing" in x or "candies" in x or "sweetener" in x for x in cats):
        return kcal <= high * 1.15 + 15  # i polioli valgono meno di 4 kcal
    return low * 0.8 - 15 <= kcal <= high * 1.2 + 15


def main():
    db = duckdb.connect(sys.argv[1], read_only=True) if len(sys.argv) > 1 else download("/tmp/prodotti-it.duckdb")
    rows, seen, skipped = [], set(), {"codice": 0, "nome": 0, "valori": 0, "doppione": 0}
    for code, lang, names, brands, qty, n, per, unit, cats, nutriments in db.execute(
            "select code, lang, product_name, brands, quantity, n, per, u, cats, nutriments from p order by n desc, code").fetchall():
        cats = cats or []
        if not valid_gtin(code or ""):
            skipped["codice"] += 1
            continue
        name = clean(italian_name(names, lang, code), 80)
        if len(name) < 3:
            skipped["nome"] += 1
            continue
        nu = {x["name"]: x["100g"] for x in nutriments or [] if x["100g"] is not None}
        if "energy-kcal" not in nu and "energy-kj" in nu:
            nu["energy-kcal"] = nu["energy-kj"] / 4.184
        if any(k not in nu for k in MACROS) or not plausible(*(nu[k] for k in MACROS), nu.get("fiber"), cats):
            skipped["valori"] += 1
            continue
        kcal, p, c, f = round(nu["energy-kcal"]), *(round(nu[k], 1) for k in MACROS[1:])
        brand = clean(re.sub(r"^xx:", "", (brands or "").split(",")[0]), 40)
        quantity = clean(qty, 20)
        key = (name.lower(), brand.lower(), quantity.lower(), kcal)
        if key in seen:
            skipped["doppione"] += 1
            continue
        seen.add(key)
        ml = per == "100ml" or unit == "ml" or bool(re.search(r"\d\s*(ml|cl|l|lt)\b", quantity, re.I))
        rows.append([code, name, brand, quantity, kcal, p, c, f, 1 if ml else 0])
    data = {"fonte": "Open Food Facts, https://world.openfoodfacts.org", "licenza": "ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/",
            "aggiornato": datetime.date.today().isoformat(), "campi": ["codice", "nome", "marca", "quantita", "kcal", "proteine", "carboidrati", "grassi", "ml"],
            "prodotti": rows}
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    print(len(rows), "prodotti; scartati:", skipped)


if __name__ == "__main__":
    main()

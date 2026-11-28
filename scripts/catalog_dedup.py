"""Genera la migrazione che accorpa le voci Ciqual doppie di una voce CREA.

Una voce Ciqual è un doppione quando, rispetto alla voce CREA più simile:
  * ha lo stesso stato (crudo, cotto, sgocciolato),
  * ha le stesse parole nel nome, a meno di singolari e plurali e di parole che non cambiano l'alimento
    ("cotto, bollito", "di vacca", "carne", "con pelle", "denocciolati", "DOP"),
  * ha un'energia vicina (al massimo 15 kcal o il 15% di differenza).
La voce CREA resta la principale; quella Ciqual diventa accorpata (merged_into), il suo nome entra nei sinonimi
e le sue versioni restano consultabili. È lo stesso effetto di merge_food del master.

Uso:
  python3 scripts/catalog_dedup.py > supabase/migrations/20261128001050_catalogo_doppioni.sql
"""
import os, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
MIG = os.path.join(HERE, "..", "supabase", "migrations")

STOP = {"di", "del", "della", "dei", "e", "con", "senza", "in", "al", "alla", "allo", "a", "da", "per", "il", "la",
        "lo", "le", "gli", "i", "un", "una", "tipo", "media", "sale", "aggiunto", "aggiunti",
        "fresco", "fresca", "freschi", "fresche"}
SAME = {"cruda": "crudo", "crudi": "crudo", "crude": "crudo", "cotta": "cotto", "cotti": "cotto", "cotte": "cotto",
        "bollita": "bollito", "bolliti": "bollito", "bollite": "bollito", "lessato": "bollito", "lessata": "bollito"}
NOISE = {"cott", "bollit", "vacc", "pell", "carn", "denocciolat", "gherigl", "dop"}


def values(line):
    return [v.strip() for v in re.findall(r"'(?:[^']|'')*'|[^,\s][^,]*", line)]


def unq(v):
    if v == "null": return None
    return v[1:-1].replace("''", "'") if v.startswith("'") else v


def tokens(name):
    s = unicodedata.normalize("NFKD", name.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    out = set()
    for t in re.findall(r"[a-z]+", s):
        if t in STOP: continue
        t = SAME.get(t, t)
        if len(t) > 4 and t[-1] in "aeio": t = t[:-1]
        out.add(t)
    return out


def load(fn, kcal_at):
    rows = []
    for m in re.finditer(r"^  \((.*)\),?;?$", open(os.path.join(MIG, fn), encoding="utf8").read(), re.M):
        v = values(m.group(1))
        i = kcal_at(v)
        rows.append({"code": unq(v[0]), "name": unq(v[1]), "state": unq(v[3]),
                     "kcal": float(unq(v[i])) if unq(v[i]) else None, "t": tokens(unq(v[1]))})
    return rows


def build():
    crea = load("20261128000510_catalogo_crea.sql", lambda v: [k for k, x in enumerate(v) if x.endswith("::text[]")][0] + 1)
    ciqual = load("20261128000800_catalogo_ciqual.sql", lambda v: 4)
    pairs = []
    for q in ciqual:
        best = None
        for c in crea:
            if (q["state"] or "") != (c["state"] or "") or not q["t"] & c["t"]: continue
            j = len(q["t"] & c["t"]) / len(q["t"] | c["t"])
            if best is None or j > best[0]: best = (j, c)
        if not best or q["kcal"] is None or best[1]["kcal"] is None: continue
        c = best[1]
        if abs(q["kcal"] - c["kcal"]) > max(15, 0.15 * c["kcal"]): continue
        diff = q["t"] ^ c["t"]
        if not diff or diff <= NOISE:
            pairs.append((q, c))

    q = lambda s: "'" + s.replace("'", "''") + "'"
    out = [
        "-- Catalogo alimentare: le voci Ciqual doppie di una voce CREA vengono accorpate alla voce CREA.",
        "-- Generato da scripts/catalog_dedup.py (criteri nel file). La voce CREA resta la principale;",
        "-- il nome Ciqual diventa un sinonimo e le versioni Ciqual restano consultabili.",
        f"-- Coppie: {len(pairs)}.",
        "",
        "create temporary table doppioni (ciqual text, crea text);",
        "insert into doppioni values",
        "\n".join(f"  ({q(a['code'])}, {q(b['code'])}){';' if i == len(pairs) - 1 else ','}  -- {a['name']} -> {b['name']}"
                  for i, (a, b) in enumerate(pairs)),
        "",
        "update public.foods d set merged_into = t.id",
        "from doppioni p join public.foods t on t.source = 'crea' and t.source_ref = p.crea",
        "where d.source = 'ciqual' and d.source_ref = p.ciqual and d.merged_into is null;",
        "",
        "update public.foods t set aliases = array(select distinct x from unnest(t.aliases || acc.names) x)",
        "from (select d.merged_into id, array_agg(d.name) names from public.foods d",
        "      join doppioni p on d.source = 'ciqual' and d.source_ref = p.ciqual group by d.merged_into) acc",
        "where t.id = acc.id;",
        "",
        "drop table doppioni;",
        "",
    ]
    print("\n".join(out))


if __name__ == "__main__":
    build()

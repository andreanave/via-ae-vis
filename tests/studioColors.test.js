// Colori degli studi: ogni tinta dell'elenco si legge in tutti gli usi dell'app, e il database accetta solo quelle.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { BRAND } from "../src/config/brand.js";
import { STUDIO_COLORS, studioColor } from "../src/config/studioColors.js";
import { accentFor, brandTints, contrastRatio as contrast, onAccentFor } from "../src/ui/theme.js";

// Distanza percepita fra due colori (OKLab): sotto 0,05 circa si confondono.
const lab = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
const distance = (a, b) => { const q = lab(b); return Math.hypot(...lab(a).map((x, i) => x - q[i])); };
const token = (name, dark) => {
  const css = readFileSync("src/styles/base.css", "utf8");
  const block = css.split(dark ? ':root[data-theme="dark"] {' : ":root {")[1].split("}")[0];
  return new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(block)[1];
};

describe("elenco dei colori", () => {
  it("il primo è il colore di Vis Æ Vis, identico a prima", () => {
    expect(brandTints("#1C3D32")).toEqual({});
    expect(accentFor("light", "#1C3D32")).toBe("#1c3d32");
    expect(accentFor("dark", "#1C3D32")).toBe("#9ca8a0"); // i toni che lo studio vede dal primo giorno: non cambiarli
    for (const t of ["light", "dark"]) expect(accentFor(t, null)).toBe(BRAND.accent[t]);
  });

  it.each(STUDIO_COLORS.map(c => [c.name, c]))("%s si legge nel tema chiaro e in quello scuro", (_, c) => {
    for (const bg of ["--bg", "--surface", "--surface-2"]) {
      expect(contrast(accentFor("light", c.light), token(bg))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accentFor("dark", c.light), token(bg, true))).toBeGreaterThanOrEqual(4.5);
    }
    for (const t of ["light", "dark"]) expect(contrast(accentFor(t, c.light), onAccentFor(accentFor(t, c.light)))).toBeGreaterThanOrEqual(4.5);
    const tint = { "--brand-deep": "#1f4033", "--brand-mid": "#3d7560", "--brand-soft": "#a9c7b6", "--brand-pale": "#d8f0e1", ...brandTints(c.light) };
    expect(contrast(tint["--brand-deep"], "#eef1ec")).toBeGreaterThanOrEqual(7);
    expect(contrast(tint["--brand-mid"], "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tint["--brand-soft"], tint["--brand-deep"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tint["--brand-pale"], token("--text"))).toBeGreaterThanOrEqual(7);
    expect(contrast(tint["--brand-pale"], c.light)).toBeGreaterThanOrEqual(4.5);
  });

  it("le tinte si distinguono fra loro, dagli errori e dagli avvisi", () => {
    STUDIO_COLORS.forEach((c, i) => {
      for (const o of STUDIO_COLORS.slice(i + 1)) expect(distance(c.light, o.light), `${c.name}/${o.name}`).toBeGreaterThan(0.045);
      expect(distance(c.light, token("--danger")), c.name).toBeGreaterThan(0.08);
      expect(distance(c.light, token("--warning")), c.name).toBeGreaterThan(0.08);
    });
  });

  it("un colore di prima dell'elenco continua a leggersi", () => {
    expect(studioColor("#ffe600")).toBeUndefined();
    expect(contrast(accentFor("light", "#ffe600"), "#f8f7f4")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("il database accetta solo l'elenco", () => {
  const ids = { owner: "00000000-0000-0000-0000-00000000000c", member: "00000000-0000-0000-0000-00000000000d", master: "00000000-0000-0000-0000-0000000000ff" };
  let db, studio;
  const rows = async (key, sql, params) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[key]}', false);`);
    try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role;"); }
  };
  const paint = (key, accent) => rows(key, "update studios set accent = $1 where id = $2 returning accent", [accent, studio]);

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(readFileSync("tests/supabaseStub.sql", "utf8"));
    for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
    for (const [key, id] of Object.entries(ids)) await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${key}@test.local`, JSON.stringify({ full_name: key })]);
    await db.exec(`update profiles set role = 'professional'; update profiles set is_master = true where id = '${ids.master}';`);
    studio = (await db.query(`insert into studios (name, created_by) values ('Forma Studio', '${ids.master}') returning id`)).rows[0].id;
    await db.exec(`insert into studio_members (studio_id, profile_id, role) values ('${studio}', '${ids.owner}', 'owner'), ('${studio}', '${ids.member}', 'member')`);
  });

  it("il titolare sceglie ogni colore dell'elenco, maiuscolo o minuscolo, o nessuno", async () => {
    for (const { light } of STUDIO_COLORS) expect(await paint("owner", light)).toEqual([{ accent: light }]);
    expect(await paint("owner", "#1C3D32")).toHaveLength(1);
    expect(await paint("owner", null)).toHaveLength(1);
  });

  it("un colore fuori elenco è rifiutato anche per il master, pure creando uno studio", async () => {
    await expect(paint("owner", "#ffe600")).rejects.toThrow(/accent_not_allowed/);
    await expect(paint("master", "#ffe600")).rejects.toThrow(/accent_not_allowed/);
    await expect(rows("master", "insert into studios (name, created_by, accent) values ('X', $1, '#ff0000')", [ids.master])).rejects.toThrow(/accent_not_allowed/);
  });

  it("un coach che non è titolare non cambia il colore", async () => {
    expect(await paint("member", "#1f3a5f")).toEqual([]);
  });

  it("ognuno sceglie il proprio colore, solo dall'elenco, e può tornare a quello dello studio", async () => {
    const own = (key, id, accent) => rows(key, "update profiles set accent = $1 where id = $2 returning accent", [accent, ids[id]]);
    expect(await own("member", "member", "#5b3a8c")).toEqual([{ accent: "#5b3a8c" }]);
    await expect(own("member", "member", "#ffe600")).rejects.toThrow(/accent_not_allowed/);
    expect(await own("owner", "member", "#1f3a5f")).toEqual([]);
    expect((await db.query("select accent from profiles where id = $1", [ids.member])).rows).toEqual([{ accent: "#5b3a8c" }]);
    expect(await own("member", "member", null)).toEqual([{ accent: null }]);
  });

  it("uno studio con un colore di prima cambia il resto senza doverlo rifare", async () => {
    await db.exec("alter table studios disable trigger studios_accent_guard");
    await db.query("update studios set accent = '#ffe600' where id = $1", [studio]);
    await db.exec("alter table studios enable trigger studios_accent_guard");
    expect(await rows("owner", "update studios set brand_name = 'Forma', accent = '#ffe600' where id = $1 returning brand_name", [studio])).toEqual([{ brand_name: "Forma" }]);
    expect(await paint("owner", "#1f3a5f")).toHaveLength(1);
  });
});

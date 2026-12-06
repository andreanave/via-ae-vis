// Modalità assistenza: il client blocca ogni scrittura, lascia passare le letture.
import { describe, expect, it, vi } from "vitest";
import { blockedQuery, guardClient, setReadOnly } from "../src/lib/supabase.js";

const fakeClient = () => {
  const calls = [];
  const builder = () => ({
    select: () => { calls.push("select"); return "select-ok"; },
    insert: () => { calls.push("insert"); return "insert-ok"; },
    update: () => { calls.push("update"); return "update-ok"; },
    upsert: () => { calls.push("upsert"); return "upsert-ok"; },
    delete: () => { calls.push("delete"); return "delete-ok"; },
  });
  return {
    calls,
    from: builder,
    rpc: fn => { calls.push(`rpc:${fn}`); return "rpc-ok"; },
    storage: { from: () => ({ upload: async () => "up-ok", createSignedUrl: async () => "url-ok", remove: async () => "rm-ok" }) },
    functions: { invoke: vi.fn(async () => "fn-ok") },
  };
};

describe("blocco di sola lettura", () => {
  it("una richiesta bloccata si concatena e finisce con l'errore read_only", async () => {
    const res = await blockedQuery().eq("id", 1).select("id").single();
    expect(res.error.code).toBe("read_only");
    expect(res.data).toBeNull();
  });

  it("fuori dall'assistenza non cambia nulla", () => {
    setReadOnly(false);
    const c = guardClient(fakeClient());
    expect(c.from("x").insert({})).toBe("insert-ok");
    expect(c.rpc("activate_program")).toBe("rpc-ok");
  });

  it("in assistenza blocca scritture, funzioni che scrivono, caricamenti e edge function", async () => {
    const c = guardClient(fakeClient());
    setReadOnly(true);
    try {
      expect(c.from("x").select("*")).toBe("select-ok");
      for (const m of ["insert", "update", "upsert", "delete"]) expect((await c.from("x")[m]({}).eq("a", 1)).error.code).toBe("read_only");
      expect((await c.rpc("supplement_push_sync", {})).error.code).toBe("read_only");
      expect(c.rpc("search_foods", { q: "avena" })).toBe("rpc-ok");
      expect(c.rpc("master_connections")).toBe("rpc-ok");
      expect((await c.storage.from("b").upload("p", {})).error.code).toBe("read_only");
      expect(await c.storage.from("b").createSignedUrl("p", 60)).toBe("url-ok");
      expect((await c.functions.invoke("telegram")).error.code).toBe("read_only");
      expect(c.calls.filter(x => x !== "select" && !x.startsWith("rpc:search") && !x.startsWith("rpc:master"))).toEqual([]);
    } finally { setReadOnly(false); }
  });
});

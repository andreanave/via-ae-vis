import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { download, localPath, upload } from "../scripts/copia-storage.mjs";

// Storage finto in memoria: { bucket: { percorso: { body, type } } }, con cartelle e pagine come quello di Supabase.
function fakeStorage(content) {
  return {
    listBuckets: async () => ({ data: Object.keys(content).map(id => ({ id })), error: null }),
    from: bucket => ({
      list: async (folder, { limit, offset }) => {
        const prefix = folder ? `${folder}/` : "";
        const entries = new Map();
        for (const [path, file] of Object.entries(content[bucket])) {
          if (!path.startsWith(prefix)) continue;
          const [name, ...rest] = path.slice(prefix.length).split("/");
          entries.set(name, rest.length ? { name, id: null } : { name, id: path, metadata: { mimetype: file.type } });
        }
        return { data: [...entries.values()].slice(offset, offset + limit), error: null };
      },
      download: async path => ({ data: new Blob([content[bucket][path].body]), error: null }),
      upload: async (path, body, { contentType }) => {
        if (!content[bucket]) return { error: { message: "Bucket not found" } };
        content[bucket][path] = { body: body.toString(), type: contentType };
        return { error: null };
      },
    }),
  };
}

describe("copia dei file dello storage", () => {
  let root;
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "copia-")); });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("scarica e ricarica tutto, sottocartelle e tipo compresi", async () => {
    const old = { "nutrition-pdfs": { "atleta-1/v1/piano.pdf": { body: "pdf", type: "application/pdf" } }, avatars: { "a.png": { body: "png", type: "image/png" } }, community: {} };
    expect(await download(fakeStorage(old), root)).toBe(2);
    expect(await readFile(join(root, "nutrition-pdfs/atleta-1/v1/piano.pdf"), "utf8")).toBe("pdf");
    const fresh = { "nutrition-pdfs": {}, avatars: {}, community: {} };
    expect(await upload(fakeStorage(fresh), root)).toBe(2);
    expect(fresh).toEqual(old);
  });

  it("non perde i file oltre la prima pagina", async () => {
    const many = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`f${i}.txt`, { body: "x", type: "text/plain" }]));
    expect(await download(fakeStorage({ avatars: many }), root)).toBe(1001);
  });

  it("si ferma se manca il bucket di arrivo", async () => {
    await download(fakeStorage({ avatars: { "a.png": { body: "png", type: "image/png" } } }), root);
    await expect(upload(fakeStorage({}), root)).rejects.toThrow("Bucket not found");
  });

  it("rifiuta percorsi fuori dalla cartella", () => {
    expect(() => localPath("/tmp/copia", "avatars", "../../fuori.txt")).toThrow("Percorso non valido");
  });
});

// Copia di sicurezza cifrata di database e file, su uno spazio S3 fuori da Supabase (Cloudflare R2).
// La lancia .github/workflows/copia-sicurezza.yml. Come si usa e come si ripristina: docs/COPIE.md.
//
//   node scripts/copia-sicurezza.mjs crea    <cartella>          cifra e carica i dump della cartella e i file nuovi
//   node scripts/copia-sicurezza.mjs scarica <cartella> [quale]  scarica e apre l'ultima copia, o quella indicata
//   node scripts/copia-sicurezza.mjs confronta <cartella>        controlla che il database in DB_URL abbia le stesse righe
//   node scripts/copia-sicurezza.mjs pulisci                     toglie le copie più vecchie dei limiti qui sotto
//
// Variabili: S3_ENDPOINT, S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, BACKUP_PASSWORD;
// per "crea" anche SUPABASE_URL e SUPABASE_SECRET_KEY.
//
// I registri delle Action li legge chi vede la repository: qui si stampano solo numeri e codici, mai nomi di file, righe o messaggi del server.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { listFiles, localPath } from "./copia-storage.mjs";

const run = promisify(execFile);
const DAY = 86400000;
export const KEEP_ALL_DAYS = 14;    // qui dentro si tengono tutte
export const KEEP_DAILY_DAYS = 90;  // poi una al giorno, fino a qui
const PREFIX = process.env.S3_PREFIX || "coaching";
const DUMPS = ["roles.sql", "schema.sql", "data.sql"];

// ---- parti pure, con i test in tests/copiaSicurezza.test.js

export const stampOf = date => date.toISOString().slice(0, 19).replaceAll(":", "-") + "Z";
export const dateOf = stamp => new Date(stamp.replace(/T(\d\d)-(\d\d)-(\d\d)Z$/, "T$1:$2:$3Z"));

// Il nome nello spazio esterno non dice niente del file. Cambia se il file viene sostituito, così la versione vecchia resta.
export const fileId = file => createHash("sha256").update(JSON.stringify([file.bucket, file.path, file.updated])).digest("hex");

// Copie da togliere: oltre 90 giorni tutte, tra 14 e 90 resta l'ultima di ogni giorno. La più recente non si tocca mai.
export function expired(stamps, now) {
  const sorted = [...stamps].sort().reverse();
  const days = new Set();
  return sorted.filter((stamp, i) => {
    const age = (now - dateOf(stamp)) / DAY;
    const day = stamp.slice(0, 10);
    const first = !days.has(day);
    days.add(day);
    if (i === 0 || age <= KEEP_ALL_DAYS) return false;
    return age > KEEP_DAILY_DAYS || !first;
  });
}

// Righe per tabella dentro un dump fatto con COPY.
export async function countRows(lines) {
  const counts = {};
  let table = null;
  for await (const line of lines) {
    if (table) {
      if (line === "\\.") table = null;
      else counts[table] += 1;
    } else {
      const found = /^COPY ("(?:[^"]|"")+"|\w+)\.("(?:[^"]|"")+"|\w+) .*FROM stdin;$/.exec(line);
      if (found) { table = `${found[1]}.${found[2]}`; counts[table] ??= 0; }
    }
  }
  return counts;
}

// ---- strumenti esterni: aws, gpg, tar, psql

const need = name => {
  if (!process.env[name]) throw new Error(`Manca ${name}`);
  return process.env[name];
};

async function tool(what, command, args, env = {}) {
  try {
    return (await run(command, args, { env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 })).stdout;
  } catch (error) {
    throw new Error(`${what}: ${command} si è fermato con codice ${error.code}`);
  }
}

const s3 = (what, ...args) => tool(what, "aws", ["--endpoint-url", need("S3_ENDPOINT"), "--region", "auto", ...args], {
  AWS_REQUEST_CHECKSUM_CALCULATION: "when_required", AWS_RESPONSE_CHECKSUM_VALIDATION: "when_required", AWS_PAGER: "",
});
const where = key => `s3://${need("S3_BUCKET")}/${PREFIX}/${key}`;
const put = (from, key) => s3("Caricamento", "s3", "cp", "--only-show-errors", from, where(key));
const get = (key, to) => s3("Scaricamento", "s3", "cp", "--only-show-errors", where(key), to);
const remove = key => s3("Pulizia", "s3", "rm", "--only-show-errors", where(key));

async function list(folder) {
  const out = await s3("Elenco", "s3api", "list-objects-v2", "--bucket", need("S3_BUCKET"), "--prefix", `${PREFIX}/${folder}/`, "--output", "json");
  return (out.trim() ? JSON.parse(out).Contents || [] : [])
    .map(item => ({ name: item.Key.slice(`${PREFIX}/${folder}/`.length), date: new Date(item.LastModified) }));
}

// La password passa da un canale a parte: non finisce tra gli argomenti dei processi.
function gpg(args) {
  return new Promise((done, fail) => {
    const child = spawn("gpg", ["--batch", "--yes", "--quiet", "--pinentry-mode", "loopback", "--passphrase-fd", "3", ...args],
      { stdio: ["ignore", "ignore", "ignore", "pipe"] });
    child.on("error", fail);
    child.on("close", code => (code ? fail(new Error(`Cifratura: gpg si è fermato con codice ${code}`)) : done()));
    child.stdio[3].on("error", () => {});
    child.stdio[3].end(need("BACKUP_PASSWORD"));
  });
}
const encrypt = (from, to) => gpg(["--symmetric", "--cipher-algo", "AES256", "--output", to, from]);
const decrypt = (from, to) => gpg(["--decrypt", "--output", to, from]);

const rowsOf = path => countRows(createInterface({ input: createReadStream(path), crlfDelay: Infinity }));
const sum = counts => Object.values(counts).reduce((a, b) => a + b, 0);
const mb = bytes => (bytes / 1024 / 1024).toFixed(1);

async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), "copia-"));
  try { return await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

// ---- comandi

export async function crea(root) {
  const counts = await rowsOf(join(root, "data.sql"));
  if (!counts['"auth"."users"'] || !counts['"public"."profiles"']) throw new Error("Il dump non contiene utenti: copia non valida");

  const { storage } = createClient(need("SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
  const files = [];
  try {
    const { data: buckets, error } = await storage.listBuckets();
    if (error) throw error;
    for (const bucket of buckets) files.push(...await listFiles(storage, bucket.id));
  } catch { throw new Error("Elenco dei file dello storage non riuscito"); }

  const already = new Set((await list("file")).map(item => item.name));
  let added = 0;
  await withTemp(async tmp => {
    for (const file of files) {
      file.id = fileId(file);
      if (already.has(`${file.id}.gpg`)) continue;
      const { data, error } = await storage.from(file.bucket).download(file.path);
      if (error) throw new Error("Un file dello storage non si scarica");
      await writeFile(join(tmp, "f"), Buffer.from(await data.arrayBuffer()));
      await encrypt(join(tmp, "f"), join(tmp, "f.gpg"));
      await put(join(tmp, "f.gpg"), `file/${file.id}.gpg`);
      added += 1;
    }
    await writeFile(join(root, "elenco.json"), JSON.stringify(files));
    await writeFile(join(root, "info.json"), JSON.stringify({ counts, commit: process.env.GITHUB_SHA || null }));

    const stamp = stampOf(new Date());
    await tool("Archivio", "tar", ["-czf", join(tmp, "db.tar.gz"), "-C", root, ...DUMPS, "elenco.json", "info.json"]);
    await encrypt(join(tmp, "db.tar.gz"), join(tmp, "db.gpg"));
    await writeFile(join(tmp, "elenco.txt"), files.map(file => file.id).join("\n"));
    // Prima l'elenco dei file usati: se il giro si ferma qui, la pulizia non li considera orfani.
    await put(join(tmp, "elenco.txt"), `elenchi/${stamp}.txt`);
    await put(join(tmp, "db.gpg"), `db/${stamp}.tar.gz.gpg`);

    // Rilettura: la copia appena caricata si deve aprire e contenere le stesse righe.
    await rm(join(tmp, "db.gpg"));
    await get(`db/${stamp}.tar.gz.gpg`, join(tmp, "db.gpg"));
    await mkdir(join(tmp, "riletta"));
    await decrypt(join(tmp, "db.gpg"), join(tmp, "riletta.tar.gz"));
    await tool("Rilettura", "tar", ["-xzf", join(tmp, "riletta.tar.gz"), "-C", join(tmp, "riletta")]);
    const again = await rowsOf(join(tmp, "riletta", "data.sql"));
    if (JSON.stringify(again) !== JSON.stringify(counts)) throw new Error("La copia riletta non è uguale all'originale");

    const { size } = await stat(join(root, "data.sql"));
    console.log(`Copia ${stamp}: ${Object.keys(counts).length} tabelle, ${sum(counts)} righe, ${files.length} file (${added} nuovi). Riletta e uguale.`);
    console.log(`Dati letti dal database: ${mb(size)} MB, circa ${mb(size * 120)} MB al mese con 4 copie al giorno.`);
    if (size > 10 * 1024 * 1024) console.log("::warning::Il dump supera 10 MB: con 4 copie al giorno pesa sul traffico gratuito di Supabase (5 GB al mese). Vedi docs/COPIE.md.");
  });
}

export async function scarica(root, wanted) {
  const stamps = (await list("db")).map(item => item.name.replace(".tar.gz.gpg", "")).sort();
  const stamp = wanted || stamps.at(-1);
  if (!stamp || !stamps.includes(stamp)) throw new Error("Copia non trovata");
  await mkdir(root, { recursive: true });
  const files = await withTemp(async tmp => {
    await get(`db/${stamp}.tar.gz.gpg`, join(tmp, "db.gpg"));
    await decrypt(join(tmp, "db.gpg"), join(tmp, "db.tar.gz"));
    await tool("Apertura", "tar", ["-xzf", join(tmp, "db.tar.gz"), "-C", root]);
    const elenco = JSON.parse(await readFile(join(root, "elenco.json"), "utf8"));
    for (const file of elenco) {
      const target = localPath(join(root, "storage"), file.bucket, file.path);
      await mkdir(dirname(target), { recursive: true });
      await get(`file/${file.id}.gpg`, join(tmp, "f.gpg"));
      await decrypt(join(tmp, "f.gpg"), target);
    }
    // Stesso formato di copia-storage.mjs, che poi li ricarica nel progetto nuovo.
    await mkdir(join(root, "storage"), { recursive: true });
    await writeFile(join(root, "storage", "elenco.json"), JSON.stringify(elenco));
    return elenco.length;
  });
  console.log(`Aperta la copia ${stamp}: ${files} file.`);
}

export async function confronta(root) {
  const { counts } = JSON.parse(await readFile(join(root, "info.json"), "utf8"));
  const sql = Object.keys(counts).map(table => `select '${table.replaceAll("'", "''")}', count(*) from ${table}`).join(" union all ");
  const out = await tool("Confronto", "psql", [need("DB_URL"), "-XAt", "-F", "\t", "-v", "ON_ERROR_STOP=1", "-c", sql]);
  const found = Object.fromEntries(out.trim().split("\n").map(line => { const [t, n] = line.split("\t"); return [t, Number(n)]; }));
  const wrong = Object.keys(counts).filter(table => found[table] !== counts[table]);
  for (const table of wrong) console.log(`::error::${table}: attese ${counts[table]} righe, trovate ${found[table]}`);
  if (wrong.length) throw new Error("Il ripristino non è completo");
  console.log(`Ripristino completo: ${Object.keys(counts).length} tabelle e ${sum(counts)} righe uguali alla copia.`);
}

export async function pulisci(now = new Date()) {
  const stamps = (await list("db")).map(item => item.name.replace(".tar.gz.gpg", ""));
  const old = expired(stamps, now);
  for (const stamp of old) {
    await remove(`db/${stamp}.tar.gz.gpg`);
    await remove(`elenchi/${stamp}.txt`);
  }
  // Un file si toglie quando nessuna copia rimasta lo usa più.
  const used = new Set();
  await withTemp(async tmp => {
    for (const { name } of await list("elenchi")) {
      await get(`elenchi/${name}`, join(tmp, "e.txt"));
      for (const id of (await readFile(join(tmp, "e.txt"), "utf8")).split("\n")) used.add(`${id}.gpg`);
    }
  });
  const orphans = (await list("file")).filter(item => !used.has(item.name) && now - item.date > KEEP_ALL_DAYS * DAY);
  for (const { name } of orphans) await remove(`file/${name}`);
  console.log(`Copie presenti: ${stamps.length - old.length}. Tolte ${old.length} copie vecchie e ${orphans.length} file non più usati.`);
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const [, , action, ...args] = process.argv;
  const actions = { crea, scarica, confronta, pulisci };
  if (!actions[action] || (action !== "pulisci" && !args[0])) {
    console.error("Uso: node scripts/copia-sicurezza.mjs crea|scarica|confronta <cartella>, oppure pulisci");
    process.exit(1);
  }
  try { await actions[action](...(action === "pulisci" ? [] : args)); } catch (error) {
    console.log(`::error::${error.message}`);
    process.exit(1);
  }
}

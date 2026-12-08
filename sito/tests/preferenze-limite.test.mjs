// node --experimental-sqlite --test sito/tests/preferenze-limite.test.mjs
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { onRequestPost } from "../functions/api/preferenze.js";

// Applica lo stesso SQL su SQLite in memoria, con la forma di risposta di D1.
function ambiente(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const VISITE = {
    prepare(sql) {
      let args = {};
      return {
        bind(...v) { args = Object.fromEntries(v.map((x, i) => [i + 1, x])); return this; },
        async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(args).changes) } }; },
        async first() { return sqlite.prepare(sql).get(args) ?? null; },
      };
    },
  };
  return {
    VISITE,
    profili: () => sqlite.prepare("SELECT COUNT(*) AS n FROM preferenze_anteprima").get().n,
    limiti: () => sqlite.prepare("SELECT * FROM limite_preferenze ORDER BY chiave").all(),
    sql: (s) => sqlite.exec(s),
  };
}

const codice = (n) => n.toString(16).padStart(64, "0");
const VUOTO = { azzerato: 0, voci: {} };
async function invia(env, n, { crea = true, ip = "192.0.2.1", profilo = VUOTO } = {}) {
  const r = await onRequestPost({
    env, request: new Request("https://anteprima.siballa.pages.dev/api/preferenze", {
      method: "POST", headers: { "cf-connecting-ip": ip }, body: JSON.stringify({ codice: codice(n), profilo, crea }),
    }),
  });
  return { stato: r.status, ...(await r.json()) };
}

test("al massimo 5 codici nuovi al giorno dalla stessa connessione, le altre non c'entrano", async (t) => {
  const env = ambiente(t);
  for (let n = 1; n <= 5; n++) assert.equal((await invia(env, n)).stato, 200);
  const sesto = await invia(env, 6);
  assert.equal(sesto.stato, 429);
  assert.match(sesto.errore, /riprova domani/);
  assert.equal(env.profili(), 5);
  assert.equal((await invia(env, 7, { ip: "192.0.2.2" })).stato, 200);
});

test("chi ha già un codice sincronizza anche oltre il limite, e non consuma codici nuovi", async (t) => {
  const env = ambiente(t);
  for (let n = 1; n <= 6; n++) await invia(env, n);
  const voci = { "stile|Balboa": { seguito: true, data: Date.now(), visite: [] } };
  for (let i = 0; i < 20; i++) assert.equal((await invia(env, 1, { crea: i % 2 === 0, profilo: { azzerato: 0, voci } })).stato, 200);
  const letto = await invia(env, 1, { crea: false, ip: "192.0.2.9" });
  assert.equal(letto.profilo.voci["stile|Balboa"].seguito, true);
  assert.ok(env.limiti().every((r) => r.creati === 5));
});

test("tetto di 100 al giorno in tutto: oltre non si scrive più niente", async (t) => {
  const env = ambiente(t);
  for (let n = 1; n <= 100; n++) assert.equal((await invia(env, n, { ip: "198.51.100." + n })).stato, 200);
  const righe = env.limiti().length;
  assert.equal((await invia(env, 101, { ip: "203.0.113.1" })).stato, 429);
  assert.equal(env.profili(), 100);
  assert.equal(env.limiti().length, righe);
  assert.equal((await invia(env, 50, { crea: false, ip: "203.0.113.1" })).stato, 200);
});

test("il giorno dopo si riparte e i conteggi vecchi vengono cancellati", async (t) => {
  const env = ambiente(t);
  for (let n = 1; n <= 6; n++) await invia(env, n);
  env.sql("UPDATE limite_preferenze SET giorno = '2000-01-01', chiave = 'ieri|' || chiave");
  assert.equal((await invia(env, 6)).stato, 200);
  assert.equal(env.limiti().length, 2);
});

test("un codice sconosciuto senza crea non crea niente", async (t) => {
  const env = ambiente(t);
  assert.equal((await invia(env, 1, { crea: false })).stato, 404);
  assert.equal(env.profili(), 0);
});

test("della connessione non resta l'indirizzo IP", async (t) => {
  const env = ambiente(t);
  await invia(env, 1);
  assert.ok(!JSON.stringify(env.limiti()).includes("192.0.2.1"));
});

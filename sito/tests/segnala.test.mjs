// node --experimental-sqlite --test sito/tests/segnala.test.mjs
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { onRequestPost } from "../functions/api/segnala.js";
import { onRequestGet as paginaAdmin, onRequestPost as azioneAdmin } from "../functions/segnalazioni-admin.js";
import { MOTIVI } from "../lib/segnalazioni.js";

const GIORNO = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
const evento = (nome, luogo, giorno = GIORNO) => ({ inizio: giorno, celle: ["", "", "", "", nome, luogo, "Org", "Lindy", "", "https://example.invalid/evento"] });

// Applica lo stesso SQL su SQLite in memoria, con la forma di risposta di D1.
function ambiente(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const VISITE = {
    prepare(sql) {
      const query = sqlite.prepare(sql);
      let args = {};
      return {
        bind(...v) { args = Object.fromEntries(v.map((x, i) => [i + 1, x])); return this; },
        async run() { query.run(args); return {}; },
        async first() { return query.get(args) ?? null; },
        async all() { return { results: query.all(args) }; },
      };
    },
  };
  const env = {
    VISITE, STATS_KEY: "segreta", MAILJET_API_KEY: "a", MAILJET_API_SECRET: "b", email: [],
    fogli: [{ nome: "Serate", eventi: [evento("Serata <A>", "Italia, Genova"), evento("Serata A2", "Italia, Roma")] }],
    ASSETS: { fetch: async () => env.fogli ? Response.json({ fogli: env.fogli }) : new Response("", { status: 404 }) },
    righe: () => sqlite.prepare("SELECT * FROM segnalazioni_eventi").all(),
  };
  const vero = globalThis.fetch;
  globalThis.fetch = async (url, o) => { env.email.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: "success" }] }); };
  t.after(() => { globalThis.fetch = vero; });
  return env;
}

const buona = { foglio: "Serate", giorno: GIORNO, nome: "Serata <A>", luogo: "Italia, Genova", motivo: "annullato", dettagli: "Piove", contatto: "" };
async function invia(env, dati = {}, ip = "192.0.2.1") {
  const attese = [];
  const r = await onRequestPost({
    env, waitUntil: (p) => attese.push(p),
    request: new Request("https://siballa.pages.dev/api/segnala", {
      method: "POST", headers: { "cf-connecting-ip": ip }, body: JSON.stringify({ ...buona, ...dati }),
    }),
  });
  await Promise.all(attese);
  return { stato: r.status, ...(await r.json()) };
}

test("segnalazione salvata e un'email sola per stesso evento e motivo", async (t) => {
  const env = ambiente(t);
  assert.deepEqual(await invia(env), { stato: 200, ok: true });
  assert.deepEqual(await invia(env, {}, "192.0.2.2"), { stato: 200, ok: true });
  assert.equal(env.righe().length, 2);
  assert.equal(env.email.length, 1);
  assert.match(env.email[0].Subject, /^⚑ È stato annullato: Serata <A>/);
  assert.match(env.email[0].HTMLPart, /Serata &lt;A&gt;/);
  assert.match(env.email[0].TextPart, /scrivi "annullato"/);
  await invia(env, { motivo: "luogo" });
  assert.equal(env.email.length, 2);
});

test("ogni motivo del sito esiste anche sul server", async () => {
  const { readFileSync } = await import("node:fs");
  const pagina = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const [k, m] of Object.entries(MOTIVI)) assert.ok(pagina.includes(`["${k}", "${m.nome}"]`), k);
});

test("richieste sbagliate, bot ed eventi inesistenti non salvano niente", async (t) => {
  const env = ambiente(t);
  assert.equal((await invia(env, { sito_web: "spam" })).ok, true);
  assert.equal((await invia(env, { motivo: "constructor" })).stato, 400);
  assert.equal((await invia(env, { motivo: "altro", dettagli: " " })).stato, 400);
  assert.equal((await invia(env, { giorno: "domani" })).stato, 400);
  assert.equal((await invia(env, { nome: { a: 1 } })).stato, 400);
  assert.equal((await invia(env, { nome: "Inventata" })).stato, 409);
  assert.equal((await invia(env, { foglio: "Workshop" })).stato, 409);
  env.fogli = null;
  assert.equal((await invia(env)).stato, 503);
  assert.equal(env.email.length, 0);
});

test("al massimo 10 segnalazioni al giorno per rete", async (t) => {
  const env = ambiente(t);
  for (let i = 0; i < 10; i++) assert.equal((await invia(env)).stato, 200);
  assert.equal((await invia(env)).stato, 429);
  assert.equal((await invia(env, {}, "192.0.2.9")).stato, 200);
});

test("pagina di chi amministra: chiave, pulsanti e segnalazioni sistemate da sole", async (t) => {
  const env = ambiente(t);
  const apri = async (chiave = "segreta") => {
    const r = await paginaAdmin({ env, request: new Request("https://siballa.pages.dev/segnalazioni-admin?chiave=" + chiave) });
    return r.status === 200 ? r.text() : r.status;
  };
  assert.equal(await apri("sbagliata"), 404);
  await invia(env, { contatto: "<b>io</b>" });
  await invia(env, { motivo: "luogo", nome: "Serata A2", luogo: "Italia, Roma" });
  assert.match(await apri(), /Da controllare <span class="n">2<.*Serata &lt;A&gt;/s);
  // corretto nello Sheet: la prima serata sparisce, la seconda cambia luogo
  env.fogli = [{ nome: "Serate", eventi: [evento("Serata A2", "Italia, Roma, Via Nuova 1")] }];
  assert.match(await apri(), /Da controllare <span class="n">0<.*Sistemate <span class="n">2</s);
  const premi = (azione, chiave = "segreta") => azioneAdmin({ env, request: new Request("https://siballa.pages.dev/segnalazioni-admin", {
    method: "POST", body: new URLSearchParams({ chiave, id: "1", azione }),
  }) });
  assert.equal((await premi("elimina", "sbagliata")).status, 404);
  assert.equal((await premi("fatta")).status, 303);
  assert.equal(env.righe()[0].fatta, 1);
  await premi("elimina");
  assert.equal(env.righe().length, 1);
});

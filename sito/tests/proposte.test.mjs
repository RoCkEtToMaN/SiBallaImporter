// node --experimental-sqlite --test sito/tests/proposte.test.mjs
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { onRequestGet, onRequestPost } from "../functions/api/proposte.js";
import { onRequestGet as paginaAdmin, onRequestPost as azioneAdmin } from "../functions/proposte-admin.js";

// Applica lo stesso SQL su SQLite in memoria, con la forma di risposta di D1.
function ambiente(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const comando = (sql) => {
    const query = sqlite.prepare(sql);
    let args = {};
    return {
      bind(...v) { args = Object.fromEntries(v.map((x, i) => [i + 1, x])); return this; },
      async run() { const r = query.run(args); return { meta: { changes: Number(r.changes) } }; },
      async first() { return query.get(args) ?? null; },
      async all() { return { results: query.all(args) }; },
    };
  };
  const VISITE = { prepare: comando, async batch(l) { for (const c of l) await c.run(); } };
  const env = { VISITE, STATS_KEY: "segreta", MAILJET_API_KEY: "a", MAILJET_API_SECRET: "b", email: [] };
  const vero = globalThis.fetch;
  globalThis.fetch = async (url, o) => { env.email.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: "success" }] }); };
  t.after(() => { globalThis.fetch = vero; });
  env.righe = (sql) => sqlite.prepare(sql).all();
  return env;
}

const TOKEN = "a".repeat(30), ALTRO = "b".repeat(30);
async function manda(env, dati, ip = "192.0.2.1") {
  const attese = [];
  const r = await onRequestPost({
    env, waitUntil: (p) => attese.push(p),
    request: new Request("https://anteprima.siballa.pages.dev/api/proposte", {
      method: "POST", headers: { "cf-connecting-ip": ip }, body: JSON.stringify({ token: TOKEN, ...dati }),
    }),
  });
  await Promise.all(attese);
  return { stato: r.status, ...(await r.json()) };
}
const proponi = (env, dati = {}, ip) => manda(env, { azione: "proponi", titolo: "Mappa degli eventi", testo: "Con i pin", nome: "Ada", ...dati }, ip);
const vota = (env, id, voto = true, token = ALTRO, ip) => manda(env, { azione: "vota", id, voto, token }, ip);
const aggiungiOpzione = (env, proposta, testo, ip = "192.0.2.1") => manda(env, { azione: "aggiungi-opzione", proposta, testo }, ip);
const votaOpzione = (env, opzione, voto = true, token = ALTRO, ip = "192.0.2.1") => manda(env, { azione: voto ? "vota-opzione" : "ritira-voto-opzione", opzione, voto, token }, ip);
async function elenco(env, token = ALTRO) {
  const r = await onRequestGet({ env, request: new Request("https://siballa.pages.dev/api/proposte?token=" + token) });
  return (await r.json()).proposte;
}
async function admin(env, azione, id, extra = {}, chiave = "segreta") {
  const body = new FormData();
  for (const [k, v] of Object.entries({ chiave, azione, id, ...extra })) body.append(k, String(v));
  return azioneAdmin({ env, request: new Request("https://siballa.pages.dev/proposte-admin", { method: "POST", body }) });
}
const pagina = async (env, chiave = "segreta") => paginaAdmin({ env, request: new Request("https://siballa.pages.dev/proposte-admin?chiave=" + chiave) });

test("una proposta nuova resta in attesa: la vede solo chi l'ha scritta, e arriva l'email", async (t) => {
  const env = ambiente(t);
  const r = await proponi(env, { titolo: "Mappa  degli\neventi <b>" });
  assert.equal(r.stato, 200);
  assert.equal(r.proposta.titolo, "Mappa degli eventi b");
  assert.equal(r.proposta.stato, "attesa");
  assert.deepEqual(await elenco(env), []);
  const mie = await elenco(env, TOKEN);
  assert.equal(mie.length, 1);
  assert.equal(mie[0].mia, true);
  assert.equal(mie[0].voti, 1);
  assert.equal(mie[0].autore, undefined);
  assert.equal(env.email.length, 1);
  assert.match(env.email[0].Subject, /^\[PROVA\] 💡 Proposta: Mappa degli eventi/);
  assert.match(env.email[0].TextPart, /proposte-admin\?chiave=segreta/);
  assert.match(env.righe("SELECT email FROM proposte")[0].email, /^inviata/);
});

test("voti: uno per browser, si tolgono, solo sulle proposte approvate e non ancora fatte", async (t) => {
  const env = ambiente(t);
  const { proposta: { id } } = await proponi(env);
  assert.equal((await vota(env, id)).stato, 409);
  await admin(env, "approva", id);
  assert.deepEqual(await vota(env, id), { stato: 200, ok: true, id, voti: 2, votata: true });
  assert.equal((await vota(env, id)).voti, 2);
  const [p] = await elenco(env);
  assert.equal(p.votata, true);
  assert.equal((await vota(env, id, false)).voti, 1);
  await admin(env, "programma", id);
  assert.equal((await vota(env, id)).voti, 2);
  await admin(env, "fatta", id);
  assert.equal((await vota(env, id, false)).stato, 409);
  assert.equal((await elenco(env))[0].stato, "fatta");
});

test("limiti anti-spam: proposte e voti per rete, doppioni, trappola, dati sbagliati", async (t) => {
  const env = ambiente(t);
  assert.equal((await proponi(env, { titolo: "Uno uno" })).stato, 200);
  const dopp = await proponi(env, { titolo: "UNO, uno!" }, "192.0.2.9");
  assert.equal(dopp.stato, 409);
  assert.ok(dopp.id);
  assert.equal((await proponi(env, { titolo: "Due due" })).stato, 200);
  assert.equal((await proponi(env, { titolo: "Tre tre" })).stato, 200);
  assert.equal((await proponi(env, { titolo: "Quattro" })).stato, 429);
  assert.equal((await proponi(env, { titolo: "Ciao" }, "192.0.2.2")).stato, 400);
  assert.equal((await proponi(env, { titolo: { a: 1 } }, "192.0.2.2")).stato, 400);
  assert.equal((await proponi(env, { token: "corto" }, "192.0.2.2")).stato, 400);
  assert.deepEqual(await proponi(env, { titolo: "Spam spam", sito_web: "x" }, "192.0.2.2"), { stato: 200, ok: true });
  assert.equal((await manda(env, { azione: "vota", id: "1 OR 1" })).stato, 400);
  assert.equal((await manda(env, { azione: "boh", id: 1 })).stato, 400);
  assert.equal(env.righe("SELECT * FROM proposte").length, 3);

  await admin(env, "approva", 1);
  for (let i = 0; i < 100; i++) assert.equal((await vota(env, 1, true, "v".repeat(20) + i, "198.51.100.1")).stato, 200);
  assert.equal((await vota(env, 1, true, "w".repeat(30), "198.51.100.1")).stato, 429);
  assert.equal((await vota(env, 1, true, "w".repeat(30), "198.51.100.2")).voti, 102);
});

test("ritirare: solo chi l'ha scritta, solo prima che sia in programma", async (t) => {
  const env = ambiente(t);
  const { proposta: { id } } = await proponi(env);
  assert.equal((await manda(env, { azione: "ritira", id, token: ALTRO })).stato, 409);
  await admin(env, "approva", id);
  assert.equal((await manda(env, { azione: "ritira", id })).ok, true);
  assert.deepEqual(await elenco(env, TOKEN), []);
  await admin(env, "riapri", id);
  await admin(env, "programma", id);
  assert.equal((await manda(env, { azione: "ritira", id })).stato, 409);
});

test("pagina di gestione: chiave, risposta pubblica, eliminazione", async (t) => {
  const env = ambiente(t);
  const { proposta: { id } } = await proponi(env, { titolo: "Idea \"strana\" & bella" });
  assert.equal((await pagina(env, "sbagliata")).status, 404);
  assert.equal((await admin(env, "approva", id, {}, "sbagliata")).status, 404);
  assert.equal((await elenco(env)).length, 0);
  let html = await (await pagina(env)).text();
  assert.match(html, /Da approvare <span class="n">1/);
  assert.match(html, /Idea &quot;strana&quot; &amp; bella/);
  const r = await admin(env, "approva", id);
  assert.equal(r.status, 303);
  assert.match(r.headers.get("location"), /chiave=segreta#p1$/);
  await admin(env, "risposta", id, { risposta: "Ci <pensiamo>" });
  assert.equal((await elenco(env))[0].risposta, "Ci pensiamo");
  await admin(env, "approva", id);   // già approvata: non cambia niente
  await admin(env, "fatta", id);
  await admin(env, "approva", id);
  assert.equal((await elenco(env))[0].stato, "fatta");
  await vota(env, id, true, ALTRO);
  await admin(env, "elimina", id);
  assert.deepEqual(env.righe("SELECT * FROM proposte"), []);
  assert.deepEqual(env.righe("SELECT * FROM voti_proposte"), []);
  html = await (await pagina(env)).text();
  assert.match(html, /Nessuna proposta in attesa/);
});

test("opzioni: aggiungerle, votarle, limiti anti-spam", async (t) => {
  const env = ambiente(t);
  const { proposta: { id } } = await proponi(env);
  // non si possono aggiungere opzioni a una proposta in attesa
  assert.equal((await aggiungiOpzione(env, id, "Giugno")).stato, 409);
  await admin(env, "approva", id);
  // aggiungere opzioni
  const o1 = await aggiungiOpzione(env, id, "Giugno");
  assert.equal(o1.stato, 200);
  assert.ok(o1.id);
  assert.equal(o1.testo, "Giugno");
  assert.equal(o1.voti, 0);
  const o2 = await aggiungiOpzione(env, id, "Luglio");
  assert.equal(o2.id !== o1.id, true);
  // controllare che le opzioni appaiano nell'elenco
  const [p] = await elenco(env);
  assert.equal(p.opzioni.length, 2);
  assert.equal(p.opzioni[0].id, o2.id); // ordinate per ID DESC quando hanno lo stesso numero di voti
  assert.equal(p.opzioni[0].votata, false);
  // votare le opzioni
  assert.deepEqual(await votaOpzione(env, o1.id), { stato: 200, ok: true, id: o1.id, voti: 1, votata: true });
  assert.deepEqual(await votaOpzione(env, o2.id), { stato: 200, ok: true, id: o2.id, voti: 1, votata: true });
  const [p2] = await elenco(env, ALTRO); // ALTRO ha votato le opzioni
  assert.equal(p2.opzioni.filter((x) => x.votata).length, 2);
  // limiti anti-spam: 20 opzioni al giorno per rete
  // già ne abbiamo 2 (Giugno, Luglio), quindi aggiungiamo 18 per arrivare a 20
  for (let i = 0; i < 18; i++) {
    const r = await aggiungiOpzione(env, id, "Opzione " + i);
    assert.equal(r.stato, 200);
  }
  assert.equal((await aggiungiOpzione(env, id, "Troppi")).stato, 429);
  // 100 voti per opzione al giorno per rete
  await admin(env, "approva", id);
  for (let i = 0; i < 100; i++) {
    const r = await votaOpzione(env, o2.id, true, "v".repeat(20) + i, "198.51.100.1");
    if (i < 100) assert.equal(r.stato, 200);
  }
  assert.equal((await votaOpzione(env, o2.id, true, "w".repeat(30), "198.51.100.1")).stato, 429);
});

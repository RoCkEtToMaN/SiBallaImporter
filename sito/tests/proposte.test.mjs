// node --experimental-sqlite --test sito/tests/proposte.test.mjs
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { onRequestGet, onRequestPost } from "../functions/api/proposte.js";
import { onRequestGet as paginaAdmin, onRequestPost as azioneAdmin } from "../functions/proposte-admin.js";
import { onRequestGet as clandestiniGet } from "../functions/api/clandestini.js";
import { decidiClandestini, piuGiorni } from "../lib/proposte.js";
import { giornoRoma } from "../lib/visite.js";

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
  globalThis.fetch = async (url, o) => {
    if (String(url).startsWith("https://photon.komoot.io/")) return Response.json({ features: [{ geometry: { coordinates: [9.17, 45.47] } }] });
    env.email.push(JSON.parse(o.body).Messages[0]);
    return Response.json({ Messages: [{ Status: "success" }] });
  };
  t.after(() => { globalThis.fetch = vero; });
  env.righe = (sql) => sqlite.prepare(sql).all();
  env.sql = (sql, ...v) => sqlite.prepare(sql).run(...v);
  return env;
}

const TOKEN = "a".repeat(30), ALTRO = "b".repeat(30), TERZO = "c".repeat(30);
const oggi = giornoRoma(), tra = (n) => piuGiorni(oggi, n);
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
const clandestino = (env, dati = {}, ip) => manda(env, {
  azione: "proponi", tipo: "clandestino", titolo: "Swing al parco", testo: "Porta l'acqua", nome: "Ada", citta: "Milano", scadenza: tra(7),
  opzioni: [{ giorno: tra(10), ora: "21:00", luogo: "Parco Sempione" }, { giorno: tra(12), ora: "", luogo: "Arci Bellezza" }], ...dati,
}, ip);
const nuovaData = (env, id, dati, token = ALTRO, ip) => manda(env, { azione: "opzione", id, token, ...dati }, ip);
const votaData = (env, opzione, voto = true, token = ALTRO, ip) => manda(env, { azione: "vota-opzione", opzione, voto, token }, ip);
async function clandestiniPubblicati(env) {
  const attese = [];
  const r = await clandestiniGet({ env, request: new Request("https://anteprima.siballa.pages.dev/api/clandestini"), waitUntil: (p) => attese.push(p) });
  await Promise.all(attese);
  return (await r.json()).eventi;
}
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

test("clandestino: si propone con città, ultimo giorno di voto e almeno una data con il luogo", async (t) => {
  const env = ambiente(t);
  assert.equal((await clandestino(env, { citta: " " })).stato, 400);
  assert.equal((await clandestino(env, { scadenza: tra(1) })).stato, 400);
  assert.equal((await clandestino(env, { scadenza: tra(61) })).stato, 400);
  assert.equal((await clandestino(env, { opzioni: [] })).stato, 400);
  assert.equal((await clandestino(env, { opzioni: [{ giorno: tra(7), luogo: "Parco" }] })).stato, 400);   // non dopo l'ultimo giorno di voto
  assert.equal((await clandestino(env, { opzioni: [{ giorno: tra(91), luogo: "Parco" }] })).stato, 400);
  assert.equal((await clandestino(env, { opzioni: [{ giorno: tra(10), luogo: " " }] })).stato, 400);
  assert.equal(env.righe("SELECT * FROM proposte").length, 0);

  const r = await clandestino(env, { opzioni: [
    { giorno: tra(10), ora: "21:00", luogo: "Parco  Sempione" }, { giorno: tra(10), ora: "21:00", luogo: "parco sempione" },
    { giorno: tra(12), ora: "25:00", luogo: "Arci Bellezza" },
  ] });
  assert.equal(r.stato, 200);
  const { id, tipo, citta, scadenza, opzioni } = r.proposta;
  assert.deepEqual([tipo, citta, scadenza], ["clandestino", "Milano", tra(7)]);
  assert.deepEqual(opzioni.map((o) => [o.giorno, o.ora, o.luogo, o.voti, o.votata]),
    [[tra(10), "21:00", "Parco Sempione", 1, true], [tra(12), "", "Arci Bellezza", 1, true]]);
  assert.match(env.email[0].Subject, /^\[PROVA\] 🎷 Proposta di clandestino: Swing al parco \(Milano\)/);
  assert.match(env.email[0].TextPart, /Arci Bellezza/);

  // in attesa la vede solo chi l'ha proposta, e non si vota né si aggiungono date
  assert.deepEqual(await elenco(env), []);
  const [mia] = await elenco(env, TOKEN);
  assert.equal(mia.voti, 1);
  assert.deepEqual(mia.opzioni.map((o) => [o.votata, o.mia]), [[true, true], [true, true]]);
  assert.equal((await votaData(env, mia.opzioni[0].id)).stato, 409);
  assert.equal((await nuovaData(env, id, { giorno: tra(11), luogo: "Piazza Duomo" })).stato, 409);
  assert.equal((await vota(env, id)).stato, 409);   // il ▲ della proposta è solo per le idee

  // la stessa serata nella stessa città è un doppione; in un'altra città no
  assert.equal((await clandestino(env, { titolo: "SWING al parco!" }, "192.0.2.2")).stato, 409);
  assert.equal((await clandestino(env, { citta: "Torino" }, "192.0.2.2")).stato, 200);
});

test("clandestino aperto: chiunque aggiunge date e ne vota più d'una", async (t) => {
  const env = ambiente(t);
  const { proposta: { id, opzioni: [, arci] } } = await clandestino(env);
  await admin(env, "approva", id);
  const r = await nuovaData(env, id, { giorno: tra(11), ora: "20:30", luogo: "Piazza Duomo" });
  assert.equal(r.stato, 200);
  assert.deepEqual([r.opzione.voti, r.opzione.votata, r.persone], [1, true, 2]);
  const doppia = await nuovaData(env, id, { giorno: tra(11), ora: "20:30", luogo: "piazza  duomo" }, TERZO);
  assert.deepEqual([doppia.stato, doppia.opzione], [409, r.opzione.id]);
  assert.equal((await nuovaData(env, id, { giorno: tra(7), luogo: "Altrove" })).stato, 400);

  assert.deepEqual(await votaData(env, arci.id), { stato: 200, ok: true, opzione: arci.id, voti: 2, votata: true, persone: 2 });
  assert.equal((await votaData(env, arci.id)).voti, 2);   // stesso browser: un voto solo
  assert.equal((await votaData(env, arci.id, true, TERZO)).persone, 3);
  assert.deepEqual(await votaData(env, arci.id, false), { stato: 200, ok: true, opzione: arci.id, voti: 2, votata: false, persone: 3 });
  const [p] = await elenco(env);   // vista da ALTRO
  assert.equal(p.voti, 3);
  assert.deepEqual(p.opzioni.map((o) => [o.luogo, o.voti, o.votata, o.mia]),
    [["Parco Sempione", 1, false, false], ["Piazza Duomo", 1, true, true], ["Arci Bellezza", 2, false, false]]);
  assert.equal(p.opzioni.some((o) => "autore" in o || "rete" in o), false);
  assert.equal((await votaData(env, 999)).stato, 409);
  assert.equal((await votaData(env, "x")).stato, 400);

  // al massimo 15 date per clandestino
  for (let i = 0; i < 12; i++) assert.equal((await nuovaData(env, id, { giorno: tra(20 + i), luogo: "Posto " + i }, ALTRO, "198.51.100.9")).stato, 200);
  assert.equal((await nuovaData(env, id, { giorno: tra(40), luogo: "Troppi" }, ALTRO, "198.51.100.9")).stato, 409);
});

test("chiusa la votazione, la data più votata diventa da sola un clandestino pubblicato", async (t) => {
  const env = ambiente(t);
  const { proposta: { id, opzioni: [parco, arci] } } = await clandestino(env);
  await admin(env, "approva", id);
  await votaData(env, arci.id);
  await votaData(env, arci.id, true, TERZO);
  assert.deepEqual(await clandestiniPubblicati(env), []);   // si vota ancora

  env.sql("UPDATE proposte SET scadenza = ? WHERE id = ?", tra(-1), id);
  await clandestiniPubblicati(env);   // la home lo decide in background...
  const eventi = await clandestiniPubblicati(env);   // ...e lo mostra al controllo successivo
  assert.equal(eventi.length, 1);
  const [ev] = eventi;
  assert.deepEqual(ev.celle.slice(0, 1).concat(ev.celle.slice(4, 6)), [tra(12).split("-").reverse().join("/"), "Swing al parco", "Italia, Milano, Arci Bellezza"]);
  assert.equal(ev.celle[6], "Porta l'acqua · Scelto con i voti su siBalla, proposto da Ada");
  assert.equal(ev.celle[9], "https://anteprima.siballa.pages.dev/proposte?id=" + id);
  assert.equal(ev.lat, 45.47);
  const [riga] = env.righe("SELECT stato, scelta, clandestino, risposta FROM proposte");
  assert.deepEqual([riga.stato, riga.scelta, riga.clandestino], ["fatta", arci.id, ev.id]);
  assert.match(riga.risposta, /^Si fa: .+ · Arci Bellezza \(3 voti\)\. Lo trovi tra i Clandestini\.$/);
  assert.match(env.email.at(-1).Subject, /^\[PROVA\] 🎷 Clandestino deciso: Swing al parco \(Milano, /);
  assert.match(env.righe("SELECT email FROM clandestini")[0].email, /^inviata/);

  // già decisa: altre letture non la ripubblicano, e non si vota più
  await elenco(env);
  await decidiClandestini(env, "https://anteprima.siballa.pages.dev", id);
  assert.equal(env.righe("SELECT * FROM clandestini").length, 1);
  const [p] = await elenco(env);
  assert.deepEqual([p.stato, p.scelta, p.clandestino], ["fatta", arci.id, ev.id]);
  assert.equal((await votaData(env, parco.id)).stato, 409);
  assert.equal((await nuovaData(env, id, { giorno: tra(20), luogo: "Tardi" })).stato, 409);
  // dalla gestione non si riapre: è già tra i Clandestini
  await admin(env, "riapri", id);
  assert.equal((await elenco(env))[0].stato, "fatta");
  const html = await (await pagina(env)).text();
  assert.match(html, /🎷 Clandestino · Fatta/);
  assert.match(html, /Pubblicato tra i Clandestini/);
});

test("clandestini: nessuna data valida, Decidi ora, decisioni in contemporanea, gestione", async (t) => {
  const env = ambiente(t);
  const stato = (id) => env.righe(`SELECT stato FROM proposte WHERE id = ${id}`)[0].stato;
  const riga = (id) => env.righe(`SELECT * FROM proposte WHERE id = ${id}`)[0];

  // nessuna data ancora valida: la proposta passa a "no", senza clandestino
  const a = (await clandestino(env, { titolo: "Serata uno" }, "10.0.0.1")).proposta;
  await admin(env, "approva", a.id);
  env.sql("UPDATE proposte SET scadenza = ? WHERE id = ?", tra(-3), a.id);
  env.sql("UPDATE proposte_opzioni SET giorno = ? WHERE proposta = ?", tra(-1), a.id);
  await elenco(env);
  assert.equal(stato(a.id), "no");
  assert.match(riga(a.id).risposta, /non si fa/);

  // "Decidi ora": solo se approvata; a parità di voti vince la data più vicina
  const b = (await clandestino(env, { titolo: "Serata due" }, "10.0.0.2")).proposta;
  await admin(env, "decidi", b.id);
  assert.equal(stato(b.id), "attesa");
  await admin(env, "approva", b.id);
  await admin(env, "decidi", b.id);
  assert.deepEqual([stato(b.id), riga(b.id).scelta], ["fatta", b.opzioni[0].id]);
  await admin(env, "programma", b.id);   // azione delle sole idee
  assert.equal(stato(b.id), "fatta");

  // due decisioni nello stesso momento: un clandestino solo
  const c = (await clandestino(env, { titolo: "Serata tre" }, "10.0.0.3")).proposta;
  await admin(env, "approva", c.id);
  await Promise.all([decidiClandestini(env, "https://siballa.pages.dev", c.id), decidiClandestini(env, "https://siballa.pages.dev", c.id)]);
  assert.equal(env.righe("SELECT * FROM clandestini WHERE nome = 'Serata tre'").length, 1);

  // ultimo giorno di voto cambiato dalla gestione, solo con una data valida; avviso se è già passato
  const d = (await clandestino(env, { titolo: "Serata quattro" }, "10.0.0.4")).proposta;
  await admin(env, "scadenza", d.id, { scadenza: tra(-1) });
  assert.equal(riga(d.id).scadenza, tra(7));
  await admin(env, "scadenza", d.id, { scadenza: tra(3) });
  assert.equal(riga(d.id).scadenza, tra(3));
  env.sql("UPDATE proposte SET scadenza = ? WHERE id = ?", tra(-1), d.id);
  const html = await (await pagina(env)).text();
  assert.match(html, /L'ultimo giorno di voto è passato/);
  assert.match(html, /<b>▲ 1<\/b> .+ · Arci Bellezza/);

  // eliminare: via anche le date e i loro voti
  const voti = env.righe("SELECT * FROM proposte_opzioni_voti").length;
  await admin(env, "elimina", d.id);
  assert.equal(env.righe(`SELECT * FROM proposte_opzioni WHERE proposta = ${d.id}`).length, 0);
  assert.equal(env.righe("SELECT * FROM proposte_opzioni_voti").length, voti - 2);
});

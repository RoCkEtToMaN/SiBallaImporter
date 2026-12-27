import assert from "node:assert/strict";
import { test } from "node:test";
import { apriVisita, chiaveEvento, nuovi } from "../nuovi.js";

const ev = (g, nome) => ({ _inizio: new Date(g + "T00:00:00"), _nome: nome });
function browser(iniziale = {}) {
  const dati = { ...iniziale };
  return { dati, memoria: () => ({ getItem: k => dati[k] ?? null, setItem: (k, v) => { dati[k] = v; } }) };
}
function visita(b, quando, eventi) {
  const n = nuovi(b.memoria, () => new Date(quando));
  n.registra(eventi);
  return { n, nuovi: eventi.filter(n.nuovo).map(e => e._nome) };
}
const A = ev("2026-12-12", "Serata A"), B = ev("2026-12-13", "Serata B"), C = ev("2026-12-20", "Serata C");

test("prima visita: niente di nuovo; alla seconda solo gli eventi aggiunti", () => {
  const b = browser();
  assert.deepEqual(visita(b, "2026-12-08T10:00", [A]).nuovi, []);
  const v = visita(b, "2026-12-10T10:00", [A, B, C]);
  assert.deepEqual(v.nuovi, ["Serata B", "Serata C"]);
  assert.equal(v.n.quando(), "2 giorni fa");
});

test("ricaricando la pagina i nuovi restano, alla visita dopo non più", () => {
  const b = browser();
  visita(b, "2026-12-08T10:00", [A]);
  visita(b, "2026-12-09T10:00", [A, B]);
  assert.deepEqual(visita(b, "2026-12-09T12:00", [A, B, C]).nuovi, ["Serata B", "Serata C"]);
  assert.deepEqual(visita(b, "2026-12-10T10:00", [A, B, C]).nuovi, []);
});

test("un evento guardato o cliccato non è più nuovo, anche ricaricando la pagina", () => {
  const b = browser();
  visita(b, "2026-12-08T10:00", [A]);
  const v = visita(b, "2026-12-09T10:00", [A, B, C]);
  assert.equal(v.n.letto(B), true);
  assert.equal(v.n.letto(B), false);   // già letto
  assert.equal(v.n.letto(A), false);   // non era nuovo
  assert.deepEqual([A, B, C].filter(v.n.nuovo).map(e => e._nome), ["Serata C"]);
  assert.deepEqual(visita(b, "2026-12-09T11:00", [A, B, C]).nuovi, ["Serata C"]);
  // visita dopo: si riparte senza letti, e nessuno dei tre è nuovo
  const dopo = visita(b, "2026-12-10T10:00", [A, B, C, ev("2026-12-21", "Serata D")]);
  assert.deepEqual(dopo.nuovi, ["Serata D"]);
  assert.deepEqual(JSON.parse(b.dati["siballa-nuovi"]).letti, []);
});

test("memoria salvata prima dei letti: funziona lo stesso", () => {
  const b = browser();
  visita(b, "2026-12-08T10:00", [A]);
  visita(b, "2026-12-09T10:00", [A, B]);
  const s = JSON.parse(b.dati["siballa-nuovi"]);
  delete s.letti;
  b.dati["siballa-nuovi"] = JSON.stringify(s);
  const v = visita(b, "2026-12-09T11:00", [A, B]);
  assert.deepEqual(v.nuovi, ["Serata B"]);
  assert.equal(v.n.letto(B), true);
  assert.equal(apriVisita({ ...s, letti: "x" }, s.ultima).prima, null);
});

test("grassetto, maiuscole e accenti non fanno un evento nuovo; un'altra data sì", () => {
  const d = new Date("2026-12-12T00:00:00");
  assert.equal(chiaveEvento(d, "𝗢𝗿𝗰𝗵𝗲𝘀𝘁𝗿𝗮 Swing!"), chiaveEvento(d, "orchestra swing"));
  assert.notEqual(chiaveEvento(d, "Orchestra"), chiaveEvento(new Date("2026-12-13T00:00:00"), "Orchestra"));
});

test("eventi già iniziati o senza data non sono mai nuovi, e quelli passati si dimenticano", () => {
  const b = browser();
  visita(b, "2026-12-08T10:00", [A]);
  const v = visita(b, "2026-12-14T10:00", [ev("2026-12-12", "Festival in corso"), { _inizio: null, _nome: "Boh" }, C]);
  assert.deepEqual(v.nuovi, ["Serata C"]);
  assert.equal(JSON.parse(b.dati["siballa-nuovi"]).visti.length, 1);
});

test("dopo più di due mesi si riparte; memoria rovinata o bloccata non rompe niente", () => {
  const b = browser();
  visita(b, "2026-12-08T10:00", [A]);
  assert.deepEqual(visita(b, "2027-03-08T10:00", [ev("2027-04-01", "Serata D")]).nuovi, []);
  assert.deepEqual(visita(browser({ "siballa-nuovi": "{boh" }), "2026-12-08T10:00", [A]).nuovi, []);
  assert.equal(apriVisita({ visti: "x" }, 1).prima, null);
  const n = nuovi(() => { throw new Error("bloccata"); }, () => new Date("2026-12-08T10:00"));
  n.registra([A]);
  assert.equal(n.nuovo(A), false);
});

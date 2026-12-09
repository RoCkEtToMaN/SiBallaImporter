// node --test sito/tests/preferenze.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { unisci, valida, vuoto, punteggio, abitudine, titoloSerie } from "../preferenze-dati.js";

const giorno = 86400000;
const ora = Date.UTC(2026, 11, 1);

test("due visite negli ultimi 90 giorni fanno un'abitudine, una sola no", () => {
  assert.equal(punteggio({ seguito: false, data: 0, visite: [ora - giorno] }, ora), 0);
  const v = { seguito: false, data: 0, visite: [ora - giorno, ora - 40 * giorno] };
  assert.equal(punteggio(v, ora), 1.5);
  assert.ok(abitudine(v, ora));
  assert.equal(punteggio({ seguito: true, data: ora, visite: [] }, ora), 10);
  assert.ok(!abitudine({ seguito: true, data: ora, visite: [ora - giorno, ora - 2 * giorno] }, ora));
});

test("una scelta esplicita cancella le visite precedenti (Dimentica / Non seguire)", () => {
  const p = { azzerato: 0, voci: { "stile|Balboa": { seguito: false, data: ora - 5 * giorno, visite: [ora - 2 * giorno, ora - 10 * giorno] } } };
  const u = unisci(p, vuoto(), ora);
  assert.deepEqual(u.voci["stile|Balboa"].visite, [ora - 2 * giorno]);
  assert.equal(punteggio(u.voci["stile|Balboa"], ora), 0);
});

test("unione tra dispositivi: vince la scelta più recente, le visite si sommano", () => {
  const a = { azzerato: 0, voci: { "scuola|x": { seguito: true, data: ora - 3 * giorno, visite: [ora - giorno] } } };
  const b = { azzerato: 0, voci: { "scuola|x": { seguito: false, data: ora - 4 * giorno, visite: [ora - 2 * giorno] } } };
  const u = unisci(a, b, ora);
  assert.equal(u.voci["scuola|x"].seguito, true);
  assert.deepEqual(u.voci["scuola|x"].visite, [ora - giorno, ora - 2 * giorno]);
});

test("i tipi nuovi sono validi, quelli sconosciuti vengono scartati", () => {
  const voci = {};
  for (const k of ["regione|Lombardia", "giorno|5", "foglio|Workshop", "serie|swing night|milano", "zona|Milano|50"])
    voci[k] = { seguito: true, data: ora, visite: [] };
  assert.ok(valida({ azzerato: 0, voci }, ora));
  assert.ok(!valida({ azzerato: 0, voci: { "altro|x": { seguito: true, data: ora, visite: [] } } }, ora));
  const u = unisci({ azzerato: 0, voci: { ...voci, "altro|x": { seguito: true, data: ora, visite: [] } } }, vuoto(), ora);
  assert.equal(Object.keys(u.voci).length, 5);
});

test("azzera: niente prima della data di azzeramento", () => {
  const u = unisci({ azzerato: ora - giorno, voci: { "citta|Roma": { seguito: true, data: ora - 2 * giorno, visite: [ora - 3 * giorno] } } }, vuoto(), ora);
  assert.deepEqual(u.voci, {});
});

test("titolo della serie senza mesi, numeri ed edizioni", () => {
  assert.equal(titoloSerie("Swing Night di Marzo", "Milano"), titoloSerie("Swing Night di Aprile", "Milano"));
  assert.equal(titoloSerie("Lindy Party #12", "Roma"), titoloSerie("Lindy Party #13", "Roma"));
  assert.equal(titoloSerie("3ª edizione Balboa Weekend", "Bologna"), titoloSerie("Balboa Weekend", "Bologna"));
  assert.notEqual(titoloSerie("Swing Night", "Milano"), titoloSerie("Swing Night", "Torino"));
  assert.equal(titoloSerie("12/03", "Milano"), "");
});

test("città dei menu: prima le italiane dalla più ricca di eventi, poi le estere in ordine alfabetico", async () => {
  const { ordinaCitta } = await import("../preferenze.js");
  const voci = [["Aarhus C", false], ["Genova", true], ["Brescia", true], ["Brescia", true], ["Adelaide", false],
    ["Genova", false], ["Brescia", true], ["Genova", true], ["", true], ["Asti", true], ["Ancona", true]];
  assert.deepEqual(ordinaCitta(voci), {
    italia: ["Brescia", "Genova", "Ancona", "Asti"],
    estero: ["Aarhus C", "Adelaide"]
  });
});

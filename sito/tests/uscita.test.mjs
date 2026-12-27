// node --test sito/tests/uscita.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const leggi = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

function accese(hostname, adesso) {
  const classi = [], window = {};
  class Data extends Date { constructor() { super(adesso); } }
  vm.runInNewContext(leggi("uscita.js"), {
    window, Intl, Date: Data, location: { hostname, protocol: "https:" },
    document: { documentElement: { classList: { add: (c) => classi.push(c) } } },
  });
  assert.equal(classi.includes("in-arrivo"), !window.siBallaAccese);
  return window.siBallaAccese;
}

test("sul pubblico si accende alla mezzanotte italiana del giorno scelto, sulle prove è sempre acceso", () => {
  assert.equal(accese("siballa.pages.dev", "2026-12-30T22:59:00Z"), false);
  assert.equal(accese("siballa.pages.dev", "2026-12-30T23:00:00Z"), true);
  assert.equal(accese("siballa.pages.dev", "2027-03-01T12:00:00Z"), true);
  assert.equal(accese("anteprima.siballa.pages.dev", "2026-12-28T12:00:00Z"), true);
});

test("la data è la stessa in uscita.js, menu.js, guida.html e novita.js", () => {
  const dal = leggi("uscita.js").match(/DAL = "([\d-]+)"/)[1];
  assert.equal(leggi("menu.js").match(/url: "\/guida".*pubblica: "([\d-]+)"/)[1], dal);
  assert.equal(leggi("guida.html").match(/riservata\.js" data-dal="([\d-]+)"/)[1], dal);
  assert.equal(leggi("novita.js").match(/versione: "1\.4\.0\.0",\s*data: "[^"]*",\s*dal: "([\d-]+)"/)[1], dal);
});

test("Proposte resta riservata", () => {
  assert.match(leggi("proposte.html"), /<script src="riservata\.js"><\/script>/);
  assert.doesNotMatch(leggi("menu.js").match(/url: "\/proposte".*/)[0], /pubblica/);
});

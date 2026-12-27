// Uscita programmata della 1.4.0.0: sul sito pubblico Per te, Segui, Preferenze, La mia zona, filtro per città, 🆕 nuovi e
// "⚑ Qualcosa non va?" restano spenti fino a DAL (data italiana), poi si accendono da soli; nelle versioni di prova sono sempre accesi.
// Va caricato nel <head> di index.html, prima del modulo. La stessa data è in menu.js e guida.html (voce Guida) e in
// novita.js: per spostarla vanno cambiate tutte e quattro (lo controlla sito/tests/uscita.test.mjs).
(function () {
  var DAL = "2026-12-31";
  var prova = /\.siballa\.pages\.dev$/.test(location.hostname) || location.protocol === "file:" ||
    /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var oggi = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
  window.siBallaAccese = prova || oggi >= DAL;
  if (!window.siBallaAccese) document.documentElement.classList.add("in-arrivo");
})();

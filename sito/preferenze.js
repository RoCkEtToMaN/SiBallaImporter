
import { unisci, valida, vuoto, punteggio } from "./preferenze-dati.js";

const storage = "siballa-preferenze";
const codiceStorage = storage + "-codice";
const leggi = (archivio, k) => { try { return window[archivio].getItem(k); } catch { return null; } };
const scrivi = (archivio, k, v) => { try { v ? window[archivio].setItem(k, v) : window[archivio].removeItem(k); } catch {} };
const chiave = (tipo, valore) => tipo + "|" + String(valore).trim().slice(0, 220);
const mostra = (id, testo) => { document.getElementById(id).textContent = testo; };

export function preferenze({ ridisegna, esc, dataCondivisa }) {
  let profilo;
  try { profilo = JSON.parse(leggi("localStorage", storage)); } catch {}
  if (!valida(profilo)) profilo = vuoto();
  let codice = leggi("localStorage", codiceStorage) || "";
  let coda = Promise.resolve();
  const visita = Number(leggi("sessionStorage", storage + "-visita")) || Date.now();
  scrivi("sessionStorage", storage + "-visita", String(visita));

  function salva(p) {
    profilo = unisci(p, vuoto());
    scrivi("localStorage", storage, JSON.stringify(profilo));
  }

  function sincronizza(nuovo = codice, crea = false) {
    if (!nuovo) return;
    coda = coda.then(async () => {
      if (!crea && nuovo !== codice && codice) return;
      mostra("statoPreferenze", "Sincronizzazione in corso…");
      const r = await fetch("/api/preferenze", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codice: nuovo, profilo, crea })
      });
      const d = await r.json();
      if (!r.ok || !valida(d.profilo)) throw new Error(d.errore || "Sincronizzazione non disponibile. Riprova.");
      salva(unisci(profilo, d.profilo));
      codice = nuovo;
      scrivi("localStorage", codiceStorage, codice);
      document.getElementById("codicePreferenze").value = codice;
      mostra("statoPreferenze", "Preferenze sincronizzate.");
      ridisegna();
    }).catch(e => mostra("statoPreferenze", e.message || "Sincronizzazione non disponibile."));
    return coda;
  }

  function cambia(tipo, valore, esplicito) {
    if (!valore) return;
    const k = chiave(tipo, valore);
    const voce = profilo.voci[k] || { seguito: false, data: 0, visite: [] };
    const segnale = Math.max(visita, profilo.azzerato + 1);
    if (!esplicito && voce.visite.includes(segnale)) return;
    const ora = Math.max(Date.now(), profilo.azzerato + 1, voce.data + 1);
    salva({ ...profilo, voci: { ...profilo.voci, [k]: esplicito
      ? { seguito: !voce.seguito, data: ora, visite: voce.visite }
      : { ...voce, visite: [segnale, ...voce.visite] } } });
    sincronizza();
  }

  function citta(ev) { return (ev.celle[5] || "").split(",")[1]?.trim() || ""; }
  function evento(ev) {
    return ev.idEvento || JSON.stringify([ev._nome, ev._chi, ev.celle[0], citta(ev)]);
  }

  function disegna(dati, filtri) {
    const catalogo = dati.scuole || {};
    const etichettaScuola = id => catalogo[id]?.nome || id;
    const seguiti = document.getElementById("sceltePreferenze");
    seguiti.innerHTML = filtri.filter(([, valore]) => valore).map(([tipo, valore]) => {
      const seguito = profilo.voci[chiave(tipo, valore)]?.seguito;
      const nome = tipo === "scuola" ? etichettaScuola(valore) : valore;
      return '<button type="button" class="vicino" data-segui="' + esc(tipo) + '" data-valore="' + esc(valore) +
        '" aria-pressed="' + !!seguito + '">' + (seguito ? "Smetti di seguire " : "Segui ") + esc(nome) + "</button>";
    }).join(" ");
    const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
    const proposte = new Map();
    for (const ev of dati.fogli.filter(f => !f._clandestini).flatMap(f => f.eventi)) {
      if (!ev._inizio || ev._inizio < oggi) continue;
      const id = evento(ev);
      const criteri = [
        ["evento", id, "Hai salvato questo evento"],
        ["scuola", ev.idScuola, "Scuola: " + etichettaScuola(ev.idScuola)],
        ["citta", citta(ev), "Città: " + citta(ev)],
        ...ev._stili.map(stile => ["stile", stile, "Stile: " + stile])
      ].filter(([, valore]) => valore).map(([tipo, valore, motivo]) => [
        punteggio(profilo.voci[chiave(tipo, valore)]), motivo
      ]).filter(([punti]) => punti);
      if (!criteri.length || proposte.has(id)) continue;
      proposte.set(id, { ev, punti: criteri.reduce((n, [p]) => n + p, 0), motivi: criteri.map(([, m]) => m) });
    }
    const risultati = Array.from(proposte.values())
      .sort((a, b) => b.punti - a.punti || a.ev._inizio - b.ev._inizio).slice(0, 5);
    document.getElementById("consigliati").hidden = !risultati.length;
    document.getElementById("listaConsigliati").innerHTML = risultati.map(({ ev, motivi }) => {
      const href = "?q=" + encodeURIComponent(ev._nome) + "&d=" + dataCondivisa(ev._inizio);
      return '<li><a href="' + esc(href) + '">' + esc(ev._nome) + '</a> · ' + esc(ev.celle[0]) +
        " <small>" + esc(motivi.join(" · ")) + "</small></li>";
    }).join("");
  }

  document.getElementById("sceltePreferenze").addEventListener("click", e => {
    const b = e.target.closest("[data-segui]");
    if (b) { cambia(b.dataset.segui, b.dataset.valore, true); ridisegna(); }
  });
  const campo = document.getElementById("codicePreferenze");
  campo.value = codice;
  document.getElementById("collegaPreferenze").addEventListener("click", async () => {
    const collega = document.getElementById("collegaPreferenze");
    collega.disabled = true;
    try {
      const inserito = campo.value.trim().toLowerCase();
      if (inserito && !/^[a-f0-9]{64}$/.test(inserito)) {
        mostra("statoPreferenze", "Controlla il codice di collegamento.");
        return;
      }
      const nuovo = inserito || Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
      if (codice && codice !== nuovo) {
        mostra("statoPreferenze", "Disattiva la sincronizzazione prima di usare un altro codice.");
        return;
      }
      await sincronizza(nuovo, !inserito);
    } finally { collega.disabled = false; }
  });
  document.getElementById("scollegaPreferenze").addEventListener("click", async () => {
    await coda;
    codice = ""; campo.value = "";
    scrivi("localStorage", codiceStorage, null);
    mostra("statoPreferenze", "Sincronizzazione disattivata su questo browser.");
  });
  document.getElementById("azzeraPreferenze").addEventListener("click", () => {
    if (!confirm(codice ? "Azzerare le preferenze anche sugli altri dispositivi collegati?" : "Azzerare le preferenze di questo browser?")) return;
    const ultimo = Math.max(profilo.azzerato, ...Object.values(profilo.voci).flatMap(v => [v.data, ...v.visite]));
    salva({ azzerato: Math.max(Date.now(), ultimo + 1), voci: {} });
    ridisegna();
    sincronizza();
  });
  window.addEventListener("focus", () => sincronizza());
  sincronizza();

  return { citta, disegna, cambia, evento, salvato: ev => !!profilo.voci[chiave("evento", evento(ev))]?.seguito };
}

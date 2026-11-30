
import { unisci, valida, vuoto, punteggio } from "./preferenze-dati.js";

const storage = "siballa-preferenze";
const codiceStorage = storage + "-codice";
const leggi = (archivio, k) => { try { return window[archivio].getItem(k); } catch { return null; } };
const scrivi = (archivio, k, v) => { try { v ? window[archivio].setItem(k, v) : window[archivio].removeItem(k); } catch {} };
const chiave = (tipo, valore) => tipo + "|" + String(valore).trim().slice(0, 220);
const mostra = (id, testo) => { document.getElementById(id).textContent = testo; };

export function preferenze({ ridisegna, esc, scheda, perTe }) {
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

  const anteprima = document.getElementById("listaAnteprima");
  const indietro = document.getElementById("consigliIndietro");
  const avanti = document.getElementById("consigliAvanti");
  let anteprimaHtml = "";
  function aggiornaFrecce() {
    indietro.disabled = anteprima.scrollLeft <= 1;
    avanti.disabled = anteprima.scrollLeft + anteprima.clientWidth >= anteprima.scrollWidth - 1;
  }
  function scorri(direzione) {
    const schede = anteprima.children;
    if (schede.length < 2) return;
    const passo = schede[1].offsetLeft - schede[0].offsetLeft;
    const comportamento = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    anteprima.scrollBy({ left: direzione * passo, behavior: comportamento });
  }
  if (!perTe) {
    anteprima.addEventListener("scroll", aggiornaFrecce, { passive: true });
    window.addEventListener("resize", aggiornaFrecce);
    indietro.addEventListener("click", () => scorri(-1));
    avanti.addEventListener("click", () => scorri(1));
  }

  function disegna(dati) {
    const catalogo = dati.scuole || {};
    const etichettaScuola = id => catalogo[id]?.nome || id;
    const eventi = dati.fogli.filter(f => !f._clandestini).flatMap(f => f.eventi);
    if (document.getElementById("modalePreferenze").open) disegnaSeguiti(eventi, catalogo);
    const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
    const proposte = new Map(), salvati = new Map();
    for (const ev of eventi) {
      if (!ev._inizio || ev._inizio < oggi) continue;
      const id = evento(ev);
      if (profilo.voci[chiave("evento", id)]?.seguito) salvati.set(id, ev);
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
    if (!perTe) {
      document.getElementById("anteprimaPerTe").hidden = !risultati.length;
      const schede = risultati.map(({ ev }) => scheda(ev)).join("");
      if (schede !== anteprimaHtml) {
        anteprima.innerHTML = schede;
        anteprimaHtml = schede;
      }
      aggiornaFrecce();
      return;
    }
    document.getElementById("vuotoConsigliati").hidden = !!risultati.length;
    document.getElementById("listaConsigliati").innerHTML = risultati.map(({ ev, motivi }) =>
      '<div><p class="per-te-motivo">' + esc(motivi.join(" · ")) + '</p>' + scheda(ev) + '</div>').join("");
    document.getElementById("vuotoSalvati").hidden = !!salvati.size;
    document.getElementById("listaSalvati").innerHTML = Array.from(salvati.values())
      .sort((a, b) => a._inizio - b._inizio).map(scheda).join("");
  }

  function disegnaSeguiti(eventi, catalogo) {
    const gruppi = [
      ["scuola", "Scuole", "Scegli una scuola", Object.entries(catalogo).map(([id, scuola]) =>
        [id, scuola.nome + (scuola.citta ? " · " + scuola.citta : "")])],
      ["stile", "Stili", "Scegli uno stile", Array.from(new Set(eventi.flatMap(ev => ev._stili))).map(v => [v, v])],
      ["citta", "Città", "Scegli una città", Array.from(new Set(eventi.map(citta).filter(Boolean))).map(v => [v, v])]
    ];
    const seguiti = document.getElementById("sceltePreferenze");
    seguiti.className = "per-te-gruppi";
    seguiti.innerHTML = gruppi.map(([tipo, titolo, invito, valori]) => {
      const etichette = new Map(valori);
      const prefisso = tipo + "|";
      const correnti = Object.keys(profilo.voci).filter(k => k.startsWith(prefisso) && profilo.voci[k].seguito)
        .map(k => k.slice(prefisso.length)).sort((a, b) => (etichette.get(a) || a).localeCompare(etichette.get(b) || b, "it"));
      const opzioni = valori.filter(([v]) => !profilo.voci[chiave(tipo, v)]?.seguito)
        .sort((a, b) => a[1].localeCompare(b[1], "it"));
      return '<section><h3>' + titolo + '</h3><ul>' + correnti.map(v => {
        const nome = esc(etichette.get(v) || v);
        return '<li>' + nome + ' <button type="button" class="vicino" data-segui="' + tipo +
          '" data-valore="' + esc(v) + '" aria-label="Smetti di seguire ' + nome + '">×</button></li>';
      }).join("") + '</ul>' + (opzioni.length ?
        '<form data-segui="' + tipo + '" class="per-te-riga">' +
        (tipo === "scuola" ? '<input type="search" class="filtro-eventi" aria-label="Cerca scuola" placeholder="Cerca scuola">' : "") +
        '<select required class="filtro-eventi" aria-label="' + invito +
        '"><option value="">' + invito + '</option>' + opzioni.map(([id, nome]) =>
          '<option value="' + esc(id) + '">' + esc(nome) + '</option>').join("") +
        '</select><button class="btn" type="submit">Segui</button></form>' : "") + '</section>';
    }).join("");
  }

  document.getElementById("sceltePreferenze").addEventListener("click", e => {
    const b = e.target.closest("button[data-segui]");
    if (b) { cambia(b.dataset.segui, b.dataset.valore, true); ridisegna(); }
  });
  document.getElementById("sceltePreferenze").addEventListener("input", e => {
    if (e.target.type !== "search") return;
    const cerca = testo => testo.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it").trim();
    const menu = e.target.form.querySelector("select");
    const q = cerca(e.target.value);
    for (const opzione of menu.options) {
      opzione.hidden = !!opzione.value && !cerca(opzione.textContent).includes(q);
      opzione.disabled = opzione.hidden;
    }
    if (menu.selectedOptions[0]?.hidden) menu.value = "";
  });
  document.getElementById("sceltePreferenze").addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target;
    cambia(f.dataset.segui, f.querySelector("select").value, true);
    ridisegna();
  });
  const campo = document.getElementById("codicePreferenze");
  campo.value = codice;
  mostra("statoPreferenze", codice ? "Questo browser è collegato." : "Sincronizzazione disattivata.");
  document.getElementById("mostraCodice").addEventListener("click", e => {
    const visibile = campo.type === "password";
    campo.type = visibile ? "text" : "password";
    e.currentTarget.textContent = visibile ? "Nascondi codice" : "Mostra codice";
  });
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

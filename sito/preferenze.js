import { unisci, valida, vuoto, punteggio, abitudine, titoloSerie } from "./preferenze-dati.js";

const storage = "siballa-preferenze";
const codiceStorage = storage + "-codice";
const leggi = (archivio, k) => { try { return window[archivio].getItem(k); } catch { return null; } };
const scrivi = (archivio, k, v) => { try { v ? window[archivio].setItem(k, v) : window[archivio].removeItem(k); } catch {} };
const chiave = (tipo, valore) => tipo + "|" + String(valore).trim().slice(0, 220);
const mostra = (id, testo) => { document.getElementById(id).textContent = testo; };
const NOMI_GIORNI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const TITOLI = { scuola: "Scuola", stile: "Stile", citta: "Città", regione: "Regione", giorno: "Giorno", foglio: "Tipo", serie: "Serie" };
// abitudini che il sito propone di seguire ("Cerchi spesso…"): giorni e tipi di evento restano solo un aiuto ai consigli
const PROPONIBILI = ["stile", "scuola", "citta", "regione"];
const ARTICOLI = { stile: "lo stile", scuola: "la scuola", citta: "la città", regione: "la regione" };
const KM = [[0, "solo la città"], [25, "entro 25 km"], [50, "entro 50 km"], [100, "entro 100 km"]];

// Città dei menu (Primi passi, La mia zona, Segui, filtro del calendario): prima le italiane, dalla più ricca di eventi,
// poi le estere in ordine alfabetico. voci = una coppia [città, in Italia?] per evento.
export function ordinaCitta(voci) {
  const conta = new Map(), italiane = new Set();
  for (const [c, italia] of voci) {
    if (!c) continue;
    conta.set(c, (conta.get(c) || 0) + 1);
    if (italia) italiane.add(c);
  }
  const nome = (a, b) => a.localeCompare(b, "it");
  return {
    italia: [...italiane].sort((a, b) => conta.get(b) - conta.get(a) || nome(a, b)),
    estero: [...conta.keys()].filter(c => !italiane.has(c)).sort(nome)
  };
}

function distanza(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export function preferenze({ ridisegna, esc, scheda, perTe }) {
  let profilo;
  try { profilo = JSON.parse(leggi("localStorage", storage)); } catch {}
  if (!valida(profilo)) profilo = vuoto();
  let codice = leggi("localStorage", codiceStorage) || "";
  let coda = Promise.resolve();
  const visita = Number(leggi("sessionStorage", storage + "-visita")) || Date.now();
  scrivi("sessionStorage", storage + "-visita", String(visita));
  let dati = null;
  const nomiSerie = new Map(), dateSerie = new Map();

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

  const voce = (tipo, valore) => profilo.voci[chiave(tipo, valore)];
  const seguito = (tipo, valore) => !!voce(tipo, valore)?.seguito;

  // abitudine: al massimo un segnale per visita al sito
  function registra(tipo, valore) {
    if (valore === "" || valore == null) return false;
    const k = chiave(tipo, valore);
    const v = profilo.voci[k] || { seguito: false, data: 0, visite: [] };
    const segnale = Math.max(visita, profilo.azzerato + 1, v.data + 1);
    if (v.visite.includes(segnale)) return false;
    salva({ ...profilo, voci: { ...profilo.voci, [k]: { ...v, visite: [segnale, ...v.visite] } } });
    return true;
  }

  // scelta esplicita: segui / smetti di seguire (cancella anche l'abitudine fin qui)
  function imposta(tipo, valore, segui) {
    if (valore === "" || valore == null) return;
    const k = chiave(tipo, valore);
    const v = profilo.voci[k] || { seguito: false, data: 0, visite: [] };
    const voci = { ...profilo.voci };
    if (tipo === "zona" && segui) {   // una sola zona seguita
      for (const [altra, x] of Object.entries(voci))
        if (altra.startsWith("zona|") && altra !== k && x.seguito) voci[altra] = { ...x, seguito: false, data: Math.max(Date.now(), x.data + 1) };
    }
    voci[k] = { seguito: segui, data: Math.max(Date.now(), profilo.azzerato + 1, v.data + 1), visite: v.visite };
    salva({ ...profilo, voci });
    sincronizza();
  }

  function cambia(tipo, valore, esplicito) {
    if (esplicito) imposta(tipo, valore, !seguito(tipo, valore));
    else if (registra(tipo, valore)) sincronizza();
  }

  // clic su Info, Mappa, Calendario, Condividi, Salva: la scuola e il giorno della settimana interessano
  function interesse(ev) {
    let nuovo = false;
    if (ev._inizio) nuovo = registra("giorno", ev._inizio.getDay()) || nuovo;
    if (ev.idScuola) nuovo = registra("scuola", ev.idScuola) || nuovo;
    if (nuovo) sincronizza();
  }

  function citta(ev) { return (ev.celle[5] || "").split(",")[1]?.trim() || ""; }
  const inItalia = ev => (!!ev.regione && ev.regione !== "Estero") || /^ital(ia|y)/i.test(ev.celle[5] || "");
  // <option> delle città, divise in Italia ed Estero quando ci sono tutte e due; salta = città da non proporre
  function opzioniCitta(eventi, scelta = "", salta = () => false) {
    const { italia, estero } = ordinaCitta(eventi.map(ev => [citta(ev), inItalia(ev)]));
    const opzioni = lista => lista.filter(c => !salta(c))
      .map(c => '<option value="' + esc(c) + '"' + (c === scelta ? " selected" : "") + '>' + esc(c) + '</option>').join("");
    const it = opzioni(italia), es = opzioni(estero);
    return it && es ? '<optgroup label="Italia">' + it + '</optgroup><optgroup label="Estero">' + es + '</optgroup>' : it + es;
  }
  function evento(ev) {
    return ev.idEvento || JSON.stringify([ev._nome, ev._chi, ev.celle[0], citta(ev)]);
  }
  const serie = ev => titoloSerie(ev._nome, citta(ev));
  // serie = stesso titolo (senza date e numeri) e stessa città in almeno due giorni diversi
  const ricorrente = ev => (dateSerie.get(serie(ev))?.size || 0) >= 2;

  function tuttiEventi() {
    return dati ? dati.fogli.filter(f => !f._clandestini).flatMap(f => f.eventi.map(ev => (ev._foglioNome = f.nome, ev))) : [];
  }

  function etichetta(tipo, valore) {
    if (tipo === "scuola") {
      const s = dati?.scuole?.[valore];
      return s ? s.nome + (s.citta ? " · " + s.citta : "") : valore;
    }
    if (tipo === "giorno") return NOMI_GIORNI[+valore] || valore;
    if (tipo === "serie") return nomiSerie.get(valore) || valore.split("|")[0];
    if (tipo === "zona") {
      const z = leggiZona(valore);
      return z.citta + " · " + (KM.find(([n]) => n === z.km)?.[1] || "entro " + z.km + " km");
    }
    return valore;
  }

  function leggiZona(valore) {
    const i = valore.lastIndexOf("|");
    return { citta: valore.slice(0, i), km: Number(valore.slice(i + 1)) || 0 };
  }

  // la zona seguita, con il centro calcolato dagli eventi di quella città (nessuna posizione personale salvata)
  function zona() {
    const k = Object.keys(profilo.voci).find(x => x.startsWith("zona|") && profilo.voci[x].seguito);
    if (!k) return null;
    const z = leggiZona(k.slice(5));
    const punti = tuttiEventi().filter(ev => citta(ev) === z.citta && ev.lat != null);
    z.lat = punti.length ? punti.reduce((s, ev) => s + ev.lat, 0) / punti.length : null;
    z.lng = punti.length ? punti.reduce((s, ev) => s + ev.lng, 0) / punti.length : null;
    z.etichetta = etichetta("zona", k.slice(5));
    return z;
  }
  function inZona(ev, z) {
    if (z.km && z.lat != null && ev.lat != null) return distanza(z.lat, z.lng, ev.lat, ev.lng) <= z.km;
    return citta(ev) === z.citta;
  }

  // "Cerchi spesso…": l'abitudine più forte non ancora seguita né rifiutata, una alla volta
  const nascosteStorage = storage + "-proposte-nascoste";
  function proposta() {
    let nascoste = [];
    try { nascoste = JSON.parse(leggi("sessionStorage", nascosteStorage)) || []; } catch {}
    let migliore = null;
    for (const [k, v] of Object.entries(profilo.voci)) {
      const tipo = k.slice(0, k.indexOf("|"));
      if (!PROPONIBILI.includes(tipo) || !abitudine(v) || nascoste.includes(k)) continue;
      const punti = punteggio(v);
      if (!migliore || punti > migliore.punti) migliore = { k, tipo, valore: k.slice(tipo.length + 1), punti };
    }
    return migliore && { ...migliore, articolo: ARTICOLI[migliore.tipo], etichetta: etichetta(migliore.tipo, migliore.valore) };
  }
  function nascondiProposta(k) {
    let nascoste = [];
    try { nascoste = JSON.parse(leggi("sessionStorage", nascosteStorage)) || []; } catch {}
    scrivi("sessionStorage", nascosteStorage, JSON.stringify([...nascoste, k]));
  }

  // "Primi passi": finché non segui niente, zona e stili da scegliere subito (chiuso con "Non ora" non torna su questo browser)
  const primiPassiStorage = storage + "-primi-passi-chiuso";
  function primiPassi() {
    if (leggi("localStorage", primiPassiStorage) || Object.values(profilo.voci).some(v => v.seguito)) return null;
    const eventi = tuttiEventi();
    if (!eventi.length) return null;
    const conta = new Map();
    for (const ev of eventi) for (const s of ev._stili) conta.set(s, (conta.get(s) || 0) + 1);
    return {
      opzioniCitta: opzioniCitta(eventi),
      stili: Array.from(conta.keys()).sort((a, b) => conta.get(b) - conta.get(a) || a.localeCompare(b, "it")),
      km: KM
    };
  }
  function chiudiPrimiPassi() { scrivi("localStorage", primiPassiStorage, "1"); }

  // pulsante "☆ Segui" sulla scheda: cosa si può seguire di questo evento
  function opzioniSegui(ev) {
    const out = [];
    if (ricorrente(ev)) out.push(["serie", serie(ev), "Questa serie"]);
    if (ev.idScuola) out.push(["scuola", ev.idScuola, etichetta("scuola", ev.idScuola)]);
    if (citta(ev)) out.push(["citta", citta(ev), citta(ev)]);
    for (const s of ev._stili) out.push(["stile", s, s]);
    return out.map(([tipo, valore, nome]) => ({ tipo, valore, nome, seguito: seguito(tipo, valore) }));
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

  function motivo(tipo, valore) {
    const v = voce(tipo, valore), punti = punteggio(v);
    if (!punti) return null;
    const nome = etichetta(tipo, valore);
    if (tipo === "serie") return [punti, "Segui la serie"];
    if (tipo === "giorno") return [punti, v.seguito ? "Giorno: " + nome : "Ti interessano spesso eventi di " + nome];
    return [punti, v.seguito ? TITOLI[tipo] + ": " + nome : "Cerchi spesso: " + nome];
  }

  function disegna(d) {
    dati = d;
    const eventi = tuttiEventi();
    nomiSerie.clear(); dateSerie.clear();
    for (const ev of eventi) {
      const s = serie(ev);
      if (!s) continue;
      if (!nomiSerie.has(s)) nomiSerie.set(s, ev._nome + (citta(ev) ? " · " + citta(ev) : ""));
      if (!dateSerie.has(s)) dateSerie.set(s, new Set());
      if (ev._inizio) dateSerie.get(s).add(+ev._inizio);
    }
    if (document.getElementById("modalePreferenze").open) disegnaSeguiti(eventi);
    const z = zona();
    const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
    const proposte = new Map(), salvati = new Map();
    for (const ev of eventi) {
      if (!ev._inizio || ev._inizio < oggi) continue;
      const id = evento(ev);
      if (seguito("evento", id)) salvati.set(id, ev);
      if (proposte.has(id)) continue;
      const criteri = [
        seguito("evento", id) ? [10, "Hai salvato questo evento"] : null,
        ricorrente(ev) ? motivo("serie", serie(ev)) : null,
        ev.idScuola ? motivo("scuola", ev.idScuola) : null,
        citta(ev) ? motivo("citta", citta(ev)) : null,
        ev.regione ? motivo("regione", ev.regione) : null,
        ...ev._stili.map(s => motivo("stile", s))
      ].filter(Boolean);
      // con una zona, fuori zona solo ciò che l'utente ha scelto (evento salvato, scuola, serie, città o regione seguite):
      // le abitudini e gli stili da soli non bastano
      if (z && !inZona(ev, z)) {
        if (!seguito("evento", id) && !seguito("scuola", ev.idScuola || "") && !(ricorrente(ev) && seguito("serie", serie(ev))) &&
          !seguito("citta", citta(ev)) && !seguito("regione", ev.regione || "")) continue;
      } else if (z) criteri.push([1, "Nella tua zona"]);
      if (!criteri.length) continue;
      // giorno della settimana e tipo di evento: solo un aiuto in più, non bastano da soli
      for (const extra of [motivo("giorno", ev._inizio.getDay()), motivo("foglio", ev._foglioNome)])
        if (extra) criteri.push(extra);
      proposte.set(id, { ev, punti: criteri.reduce((n, [p]) => n + p, 0), motivi: criteri.map(([, m]) => m) });
    }
    const risultati = Array.from(proposte.values())
      .sort((a, b) => b.punti - a.punti || a.ev._inizio - b.ev._inizio).slice(0, perTe ? 12 : 5);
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

  const pulsante = (azione, tipo, valore, testo, etichettaAria) =>
    '<button type="button" class="vicino" data-azione="' + azione + '" data-tipo="' + tipo + '" data-valore="' + esc(valore) +
    '"' + (etichettaAria ? ' aria-label="' + esc(etichettaAria) + '"' : "") + '>' + testo + '</button>';

  function disegnaZona(eventi) {
    const z = zona();
    document.getElementById("sceltaZona").innerHTML =
      (z ? '<p>La tua zona: <b>' + esc(z.etichetta) + '</b> ' +
        pulsante("togli", "zona", z.citta + "|" + z.km, "Rimuovi", "Rimuovi la tua zona") + '</p>' : "") +
      '<form id="formZona" class="per-te-riga">' +
      '<select required class="filtro-eventi" aria-label="Città della tua zona"><option value="">Scegli una città</option>' +
      opzioniCitta(eventi, z?.citta) +
      '</select><select class="filtro-eventi" aria-label="Distanza dalla città">' +
      KM.map(([n, t]) => '<option value="' + n + '"' + ((z ? z.km : 50) === n ? " selected" : "") + '>' + t + '</option>').join("") +
      '</select><button class="btn" type="submit">' + (z ? "Cambia zona" : "Salva zona") + '</button></form>';
  }

  function disegnaSeguiti(eventi) {
    disegnaZona(eventi);
    const catalogo = dati?.scuole || {};
    const ordine = [1, 2, 3, 4, 5, 6, 0];
    const gruppi = [
      ["scuola", "Scuole", "Scegli una scuola", Object.keys(catalogo)],
      ["stile", "Stili", "Scegli uno stile", Array.from(new Set(eventi.flatMap(ev => ev._stili)))],
      ["citta", "Città", "Scegli una città", Array.from(new Set(eventi.map(citta).filter(Boolean)))],
      ["regione", "Regioni", "Scegli una regione", Array.from(new Set(eventi.map(ev => ev.regione).filter(Boolean)))],
      ["giorno", "Giorni", "Scegli un giorno", ordine.map(String)],
      ["foglio", "Tipo di evento", "Scegli un tipo", (dati?.fogli || []).filter(f => !f._clandestini).map(f => f.nome)],
      ["serie", "Serie", "", []]
    ];
    const seguiti = document.getElementById("sceltePreferenze");
    seguiti.className = "per-te-gruppi";
    seguiti.innerHTML = gruppi.map(([tipo, titolo, invito, valori]) => {
      const prefisso = tipo + "|";
      const mie = Object.entries(profilo.voci).filter(([k]) => k.startsWith(prefisso))
        .map(([k, v]) => [k.slice(prefisso.length), v]);
      const nome = v => etichetta(tipo, v);
      const confronta = (a, b) => tipo === "giorno" ? ordine.indexOf(+a) - ordine.indexOf(+b) : nome(a).localeCompare(nome(b), "it");
      const correnti = mie.filter(([, v]) => v.seguito).map(([k]) => k).sort(confronta);
      const abitudini = mie.filter(([, v]) => abitudine(v)).sort(([, a], [, b]) => punteggio(b) - punteggio(a)).map(([k]) => k);
      const opzioni = valori.filter(v => !seguito(tipo, v)).sort(confronta);
      if (tipo === "serie" && !correnti.length) return "";
      return '<section><h3>' + titolo + '</h3>' +
        (correnti.length ? '<ul>' + correnti.map(v => '<li>' + esc(nome(v)) + ' ' +
          pulsante("togli", tipo, v, "×", "Smetti di seguire " + nome(v)) + '</li>').join("") + '</ul>' : "") +
        (abitudini.length ? '<p class="per-te-motivo">Cerchi spesso:</p><ul class="abitudini">' + abitudini.map(v =>
          '<li>' + esc(nome(v)) + ' ' + pulsante("segui", tipo, v, "Segui", "Segui " + nome(v)) +
          pulsante("dimentica", tipo, v, "×", "Dimentica " + nome(v)) + '</li>').join("") + '</ul>' : "") +
        (invito && opzioni.length ?
        '<form data-segui="' + tipo + '" class="per-te-riga">' +
        (tipo === "scuola" ? '<input type="search" class="filtro-eventi" aria-label="Cerca scuola" placeholder="Cerca scuola">' : "") +
        '<select required class="filtro-eventi" aria-label="' + invito +
        '"><option value="">' + invito + '</option>' + (tipo === "citta" ? opzioniCitta(eventi, "", v => seguito(tipo, v)) : opzioni.map(v =>
          '<option value="' + esc(v) + '">' + esc(nome(v)) + '</option>').join("")) +
        '</select><button class="btn" type="submit">Segui</button></form>' : "") + '</section>';
    }).join("");
  }

  const modale = document.getElementById("modalePreferenze");
  modale.addEventListener("click", e => {
    const b = e.target.closest("button[data-azione]");
    if (!b) return;
    const { azione, tipo, valore } = b.dataset;
    imposta(tipo, valore, azione === "segui");
    ridisegna();
    if (modale.open) disegnaSeguiti(tuttiEventi());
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
  modale.addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target;
    if (f.id === "formZona") {
      const [c, km] = f.querySelectorAll("select");
      if (c.value) imposta("zona", c.value + "|" + km.value, true);
    } else imposta(f.dataset.segui, f.querySelector("select").value, true);
    ridisegna();
    if (modale.open) disegnaSeguiti(tuttiEventi());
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
    // si riparte come un utente nuovo: tornano "Primi passi" e gli avvisi "Cerchi spesso" chiusi
    scrivi("localStorage", primiPassiStorage, null);
    scrivi("sessionStorage", nascosteStorage, null);
    ridisegna();
    sincronizza();
  });
  window.addEventListener("focus", () => sincronizza());
  sincronizza();

  return {
    citta, opzioniCitta, disegna, cambia, imposta, interesse, evento, seguito, zona, proposta, nascondiProposta, opzioniSegui,
    primiPassi, chiudiPrimiPassi,
    salvato: ev => seguito("evento", evento(ev))
  };
}

// Proposte dei visitatori (pagina /proposte). Stesso database D1 delle visite (binding "VISITE"). Due tipi:
// - "idea": una cosa da fare su siBalla, si vota con ▲ (un voto per browser);
// - "clandestino": una serata da organizzare insieme. Chi propone mette nome, città e ultimo giorno di voto (scadenza);
//   chiunque aggiunge opzioni (data, ora facoltativa, luogo) e le vota, anche più d'una (come un Doodle).
//   Dal giorno dopo la scadenza l'opzione più votata diventa da sola un clandestino pubblicato (decidiClandestini).
// stato: "attesa" (appena inviata, la vede solo chi l'ha scritta) -> "aperta" (approvata, si vota) -> "programma" -> "fatta";
// "no" = rifiutata (o clandestino senza nessuna data ancora valida), "ritirata" = tolta da chi l'ha scritta.
// Si gestiscono da /proposte-admin?chiave=STATS_KEY. I browser si riconoscono dall'impronta del loro codice segreto (come Bacheca).

import { giornoRoma } from "./visite.js";
import { preparaClandestini, coordinate, pulisci, esc, dataSheet } from "./clandestini.js";
import { inviaEmail, prefissoProva } from "./bacheca.js";

export const STATI = {
  attesa: "In attesa di approvazione",
  aperta: "Aperta",
  programma: "In programma",
  fatta: "Fatta",
  no: "Rifiutata",
  ritirata: "Ritirata",
};
export const VISIBILI = ["aperta", "programma", "fatta"];
export const VOTABILI = ["aperta", "programma"];
export const MAX_TITOLO = 100, MAX_TESTO = 500, MAX_NOME = 40, MIN_TITOLO = 5;
export const MAX_CITTA = 60, MAX_LUOGO = 120;
export const OPZIONI_INIZIALI = 5;    // date che si possono mettere già nel modulo
export const MAX_OPZIONI = 15;        // date per clandestino in tutto
// giorni da oggi: ultimo giorno di voto tra 2 giorni e 2 mesi, date entro 3 mesi (come il modulo dei Clandestini)
export const SCADENZA_MIN = 2, SCADENZA_MAX = 60, DATA_MAX = 90;

let tabellaPronta = null;

export async function preparaProposte(db) {
  if (tabellaPronta === db) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS proposte (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       creato TEXT NOT NULL,                  -- ISO, ora UTC
       stato TEXT NOT NULL DEFAULT 'attesa',  -- chiave di STATI
       titolo TEXT NOT NULL,
       testo TEXT NOT NULL DEFAULT '',
       nome TEXT NOT NULL DEFAULT '',         -- firma facoltativa, pubblica
       autore TEXT NOT NULL,                  -- impronta (SHA-256) del codice segreto del browser di chi scrive
       rete TEXT NOT NULL DEFAULT '',         -- impronta dell'IP con la data: solo per i limiti anti-spam, cambia ogni giorno
       risposta TEXT NOT NULL DEFAULT '',     -- risposta pubblica di chi amministra (o della decisione automatica)
       aggiornato TEXT NOT NULL DEFAULT '',   -- ultimo cambio di stato o di risposta
       email TEXT NOT NULL DEFAULT ''         -- esito dell'email di avviso
     )`).run();
  // colonne dei clandestini, aggiunte il 23/12/2026 (la tabella c'era già su anteprima)
  for (const col of [
    `tipo TEXT NOT NULL DEFAULT 'idea'`,
    `citta TEXT NOT NULL DEFAULT ''`,
    `scadenza TEXT NOT NULL DEFAULT ''`,    // yyyy-mm-dd, ultimo giorno in cui si vota
    `scelta INTEGER`,                       // opzione vincente
    `clandestino INTEGER`,                  // id nella tabella clandestini, una volta pubblicato
  ]) {
    try { await db.prepare(`ALTER TABLE proposte ADD COLUMN ${col}`).run(); } catch { /* c'è già */ }
  }
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS voti_proposte (
       proposta INTEGER NOT NULL,
       chi TEXT NOT NULL,                     -- impronta del codice segreto del browser
       creato TEXT NOT NULL,
       rete TEXT NOT NULL DEFAULT '',
       PRIMARY KEY (proposta, chi)
     )`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS voti_proposte_rete ON voti_proposte (rete)`).run();
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS proposte_opzioni (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       proposta INTEGER NOT NULL,
       giorno TEXT NOT NULL,                  -- yyyy-mm-dd
       ora TEXT NOT NULL DEFAULT '',          -- hh:mm, facoltativa
       luogo TEXT NOT NULL,
       creato TEXT NOT NULL,
       autore TEXT NOT NULL,
       rete TEXT NOT NULL DEFAULT ''
     )`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS proposte_opzioni_proposta ON proposte_opzioni (proposta)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS proposte_opzioni_rete ON proposte_opzioni (rete)`).run();
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS proposte_opzioni_voti (
       opzione INTEGER NOT NULL,
       chi TEXT NOT NULL,
       creato TEXT NOT NULL,
       rete TEXT NOT NULL DEFAULT '',
       PRIMARY KEY (opzione, chi)
     )`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS proposte_opzioni_voti_rete ON proposte_opzioni_voti (rete)`).run();
  tabellaPronta = db;
}

// stessa forma per titoli scritti in modi diversi ("Mappa!!" = "mappa"): per riconoscere i doppioni
export function normaTitolo(s) {
  return String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// "yyyy-mm-dd" + n giorni
export function piuGiorni(giorno, n) {
  return new Date(Date.parse(giorno + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
}
const formatoData = (giorno, o) => new Date(giorno + "T12:00:00Z").toLocaleDateString("it-IT", { ...o, timeZone: "UTC" });
export const dataBreve = (g) => formatoData(g, { weekday: "short", day: "numeric", month: "short" });
export const dataLunga = (g) => formatoData(g, { weekday: "long", day: "numeric", month: "long" });

// opzione di un clandestino dal modulo -> { giorno, ora, luogo } oppure { errore }
export function leggiOpzione(o, scadenza, oggi = giornoRoma()) {
  if (!o || typeof o !== "object") return { errore: "Data non valida." };
  const giorno = typeof o.giorno === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.giorno) ? o.giorno : "";
  const ora = typeof o.ora === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.ora) ? o.ora : "";
  const luogo = pulisci(typeof o.luogo === "string" ? o.luogo.replace(/\s+/g, " ") : "", MAX_LUOGO);
  if (!giorno) return { errore: "Scegli la data." };
  if (giorno <= scadenza) return { errore: `Le date devono essere dopo ${dataBreve(scadenza)}, l'ultimo giorno per votare.` };
  if (giorno > piuGiorni(oggi, DATA_MAX)) return { errore: "Le date devono essere entro i prossimi 3 mesi." };
  if (luogo.length < 2) return { errore: "Scrivi il luogo: piazza, parco, locale…" };
  return { giorno, ora, luogo };
}
export const stessaOpzione = (a, b) => a.giorno === b.giorno && a.ora === b.ora && normaTitolo(a.luogo) === normaTitolo(b.luogo);

// proposte con i voti (per i clandestini: persone che hanno votato almeno una data) e, per i clandestini, le opzioni;
// "chi" (facoltativo) aggiunge mia/votata per quel browser
export async function elenco(db, stati, chi = "") {
  const segni = stati.map((_, i) => `?${i + 2}`).join(", ");
  const { results } = await db.prepare(
    `SELECT p.*,
            CASE WHEN p.tipo = 'clandestino'
              THEN (SELECT COUNT(DISTINCT v.chi) FROM proposte_opzioni_voti v JOIN proposte_opzioni o ON o.id = v.opzione WHERE o.proposta = p.id)
              ELSE (SELECT COUNT(*) FROM voti_proposte v WHERE v.proposta = p.id) END AS voti,
            EXISTS (SELECT 1 FROM voti_proposte v WHERE v.proposta = p.id AND v.chi = ?1) AS votata
     FROM proposte p WHERE p.stato IN (${segni}) ORDER BY voti DESC, p.id DESC LIMIT 300`)
    .bind(chi, ...stati).all();
  const lista = results.map((r) => ({ ...r, votata: !!r.votata, mia: !!chi && r.autore === chi, opzioni: [] }));
  const clandestini = new Map(lista.filter((r) => r.tipo === "clandestino").map((r) => [r.id, r]));
  if (clandestini.size) {
    const { results: opzioni } = await db.prepare(
      `SELECT o.*, (SELECT COUNT(*) FROM proposte_opzioni_voti v WHERE v.opzione = o.id) AS voti,
              EXISTS (SELECT 1 FROM proposte_opzioni_voti v WHERE v.opzione = o.id AND v.chi = ?1) AS votata
       FROM proposte_opzioni o
       WHERE o.proposta IN (SELECT id FROM proposte WHERE tipo = 'clandestino' AND stato IN (${segni}))
       ORDER BY o.giorno, o.ora, o.id`)
      .bind(chi, ...stati).all();
    for (const o of opzioni) clandestini.get(o.proposta)?.opzioni.push({ ...o, votata: !!o.votata, mia: !!chi && o.autore === chi });
  }
  return lista;
}

export async function contaVoti(db, id) {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM voti_proposte WHERE proposta = ?1`).bind(id).first()).n;
}

export async function contaPersone(db, proposta) {
  return (await db.prepare(
    `SELECT COUNT(DISTINCT v.chi) AS n FROM proposte_opzioni_voti v JOIN proposte_opzioni o ON o.id = v.opzione WHERE o.proposta = ?1`)
    .bind(proposta).first()).n;
}

// Clandestini con la votazione chiusa (scadenza passata, oppure "id" = decidi subito questo, dalla gestione):
// l'opzione più votata tra quelle da oggi in poi diventa un clandestino pubblicato (a parità: la data più vicina).
// Senza nessuna data valida la proposta passa a "no". Si chiama da /api/proposte, /api/clandestini e /proposte-admin.
export async function decidiClandestini(env, origine, id = 0) {
  const db = env.VISITE;
  await preparaProposte(db);
  const oggi = giornoRoma();
  const { results } = id
    ? await db.prepare(`SELECT * FROM proposte WHERE id = ?1 AND tipo = 'clandestino' AND stato = 'aperta'`).bind(id).all()
    : await db.prepare(`SELECT * FROM proposte WHERE tipo = 'clandestino' AND stato = 'aperta' AND scadenza < ?1`).bind(oggi).all();
  const esiti = [];
  for (const p of results) {
    const esito = await decidi(env, origine, p, oggi);
    if (esito) esiti.push(esito);
  }
  return esiti;
}

async function decidi(env, origine, p, oggi) {
  const db = env.VISITE, adesso = new Date().toISOString();
  const v = await db.prepare(
    `SELECT o.*, (SELECT COUNT(*) FROM proposte_opzioni_voti x WHERE x.opzione = o.id) AS voti
     FROM proposte_opzioni o WHERE o.proposta = ?1 AND o.giorno >= ?2 ORDER BY voti DESC, o.giorno, o.ora, o.id LIMIT 1`)
    .bind(p.id, oggi).first();
  if (!v) {
    const r = await db.prepare(`UPDATE proposte SET stato = 'no', risposta = ?2, aggiornato = ?3 WHERE id = ?1 AND stato = 'aperta'`)
      .bind(p.id, "Votazione chiusa senza nessuna data ancora valida: questo clandestino non si fa.", adesso).run();
    return r.meta?.changes ? { id: p.id, stato: "no" } : null;
  }
  const quando = dataLunga(v.giorno) + (v.ora ? " alle " + v.ora : "");
  const risposta = `Si fa: ${quando} · ${v.luogo} (${v.voti} ${v.voti === 1 ? "voto" : "voti"}). Lo trovi tra i Clandestini.`;
  // il cambio di stato è un'unica UPDATE condizionata: se due richieste decidono insieme, solo una pubblica il clandestino
  const r = await db.prepare(`UPDATE proposte SET stato = 'fatta', scelta = ?2, risposta = ?3, aggiornato = ?4 WHERE id = ?1 AND stato = 'aperta'`)
    .bind(p.id, v.id, risposta, adesso).run();
  if (!r.meta?.changes) return null;

  await preparaClandestini(db);
  const { lat, lng } = await coordinate(v.luogo, p.citta);
  const firma = "Scelto con i voti su siBalla" + (p.nome ? ", proposto da " + p.nome : "");
  const dettagli = pulisci([p.testo.replace(/\s+/g, " "), firma].filter(Boolean).join(" · "), 300);
  const link = `${origine}/proposte?id=${p.id}`;
  const c = await db.prepare(
    `INSERT INTO clandestini (creato, stato, nome, giorno, ora, citta, luogo, lat, lng, stili, gratis, link, dettagli, contatto)
     VALUES (?1, 'ok', ?2, ?3, ?4, ?5, ?6, ?7, ?8, '', 1, ?9, ?10, '') RETURNING id`)
    .bind(adesso, p.titolo, v.giorno, v.ora, p.citta, v.luogo, lat, lng, link, dettagli).first();
  await db.prepare(`UPDATE proposte SET clandestino = ?1 WHERE id = ?2`).bind(c.id, p.id).run();
  const email = await avvisaDeciso(env, origine, p, v, lat != null).catch((e) => "non inviata: " + e);
  await db.prepare(`UPDATE clandestini SET email = ?1 WHERE id = ?2`).bind(String(email).slice(0, 500), c.id).run();
  return { id: p.id, stato: "fatta", clandestino: c.id, scelta: v.id };
}

// email a chi amministra: il clandestino è già sul sito, si può togliere da /clandestini-admin
function avvisaDeciso(env, origine, p, v, conCoordinate) {
  const chiave = env.STATS_KEY ? `?chiave=${encodeURIComponent(env.STATS_KEY)}` : "";
  const quando = dataLunga(v.giorno) + (v.ora ? " alle " + v.ora : "");
  const riga = (k, x) => x ? `<tr><td style="color:#666;padding:3px 12px 3px 0;vertical-align:top">${k}</td><td style="padding:3px 0">${esc(x)}</td></tr>` : "";
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;font-size:15px;color:#111">
    <h2 style="margin:0 0 4px">🎷 Clandestino deciso con i voti</h2>
    <p style="margin:0 0 14px;color:#666">La votazione è chiusa: l'opzione più votata è già pubblicata tra i Clandestini.</p>
    <table style="border-collapse:collapse">
      ${riga("Nome", p.titolo)}${riga("Quando", quando)}${riga("Dove", `${p.citta} · ${v.luogo}`)}
      ${riga("Voti", String(v.voti))}${riga("Coordinate", conCoordinate ? "trovate" : "non trovate (non comparirà in \"Vicino a me\")")}
    </table>
    <p style="margin:20px 0"><a href="${esc(origine + "/clandestini-admin" + chiave)}" style="background:#FFD400;color:#0E0E12;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:10px;display:inline-block">Apri i Clandestini</a>
      <a href="${esc(origine + "/proposte-admin" + chiave + "#p" + p.id)}" style="margin-left:12px;color:#111">la proposta</a></p>
  </div>`;
  const testo = `Clandestino deciso con i voti, già pubblicato\n\n${p.titolo}\n${quando}\n${p.citta} · ${v.luogo}\nVoti: ${v.voti}\n\n` +
    `Clandestini: ${origine}/clandestini-admin${chiave}\n`;
  return inviaEmail(env, prefissoProva(origine) + `🎷 Clandestino deciso: ${p.titolo} (${p.citta}, ${dataSheet(v.giorno).slice(0, 5)})`, html, testo);
}

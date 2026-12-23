// Proposte: idee dei visitatori per siBalla (pagina /proposte), votate dagli altri con opzioni aggiunte da chiunque.
// Stesso database D1 delle visite (binding "VISITE").
// stato proposta: "attesa" (appena inviata, la vede solo chi l'ha scritta) -> "aperta" (approvata, si vota) -> "programma" -> "fatta";
// "no" = rifiutata da chi amministra, "ritirata" = tolta da chi l'ha scritta. Si gestiscono da /proposte-admin?chiave=STATS_KEY.
// Un voto per browser per proposta + uno per opzione, riconosciuti dall'impronta del codice segreto (come Bacheca).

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
export const MAX_OPZIONE = 100, MIN_OPZIONE = 2;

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
       risposta TEXT NOT NULL DEFAULT '',     -- risposta pubblica di chi amministra
       aggiornato TEXT NOT NULL DEFAULT '',   -- ultimo cambio di stato o di risposta
       email TEXT NOT NULL DEFAULT ''         -- esito dell'email di avviso
     )`).run();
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
    `CREATE TABLE IF NOT EXISTS opzioni_proposte (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       proposta INTEGER NOT NULL,
       testo TEXT NOT NULL,
       creato TEXT NOT NULL,
       autore TEXT NOT NULL,                  -- impronta del codice segreto di chi aggiunge l'opzione
       rete TEXT NOT NULL DEFAULT '',
       aggiornato TEXT NOT NULL DEFAULT ''
     )`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS opzioni_proposte_proposta ON opzioni_proposte (proposta)`).run();
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS voti_opzioni (
       opzione INTEGER NOT NULL,
       chi TEXT NOT NULL,
       creato TEXT NOT NULL,
       rete TEXT NOT NULL DEFAULT '',
       PRIMARY KEY (opzione, chi)
     )`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS voti_opzioni_rete ON voti_opzioni (rete)`).run();
  tabellaPronta = db;
}

// stessa forma per titoli scritti in modi diversi ("Mappa!!" = "mappa"): per riconoscere i doppioni
export function normaTitolo(s) {
  return String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// proposte con il numero di voti; "chi" (facoltativo) aggiunge mia/votata per quel browser
export async function elenco(db, stati, chi = "") {
  const segni = stati.map((_, i) => `?${i + 2}`).join(", ");
  const { results } = await db.prepare(
    `SELECT p.*, (SELECT COUNT(*) FROM voti_proposte v WHERE v.proposta = p.id) AS voti,
            EXISTS (SELECT 1 FROM voti_proposte v WHERE v.proposta = p.id AND v.chi = ?1) AS votata
     FROM proposte p WHERE p.stato IN (${segni}) ORDER BY voti DESC, p.id DESC LIMIT 300`)
    .bind(chi, ...stati).all();
  return results.map((r) => ({ ...r, votata: !!r.votata, mia: !!chi && r.autore === chi }));
}

export async function contaVoti(db, id) {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM voti_proposte WHERE proposta = ?1`).bind(id).first()).n;
}

export async function aggiungiOpzione(db, proposta, testo, autore, rete, creato) {
  await db.prepare(
    `INSERT INTO opzioni_proposte (proposta, testo, creato, autore, rete, aggiornato)
     VALUES (?1, ?2, ?3, ?4, ?5, ?3)`
  ).bind(proposta, testo, creato, autore, rete).run();
  const o = await db.prepare(`SELECT MAX(id) AS id FROM opzioni_proposte WHERE proposta = ?1`)
    .bind(proposta).first();
  return o && o.id ? o.id : 0;
}

export async function elencoOpzioni(db, proposta, chi = "") {
  const { results } = await db.prepare(
    `SELECT o.*, (SELECT COUNT(*) FROM voti_opzioni v WHERE v.opzione = o.id) AS voti,
            EXISTS (SELECT 1 FROM voti_opzioni v WHERE v.opzione = o.id AND v.chi = ?2) AS votata
     FROM opzioni_proposte o WHERE o.proposta = ?1 ORDER BY voti DESC, o.id DESC`
  ).bind(proposta, chi).all();
  return results.map((r) => ({ ...r, votata: !!r.votata, mia: !!chi && r.autore === chi }));
}

export async function contaVotiOpzione(db, id) {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM voti_opzioni WHERE opzione = ?1`).bind(id).first()).n;
}

export async function votaOpzione(db, opzione, chi, creato, rete) {
  try {
    await db.prepare(
      `INSERT INTO voti_opzioni (opzione, chi, creato, rete) VALUES (?1, ?2, ?3, ?4)`
    ).bind(opzione, chi, creato, rete).run();
    return true;
  } catch {
    return false; // già votato
  }
}

export async function ritiraVotoOpzione(db, opzione, chi) {
  const r = await db.prepare(`DELETE FROM voti_opzioni WHERE opzione = ?1 AND chi = ?2`).bind(opzione, chi).run();
  return r.changes > 0;
}

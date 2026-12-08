// "Qualcosa non va?" sotto ogni evento del calendario: i visitatori segnalano eventi annullati o sbagliati.
// Le segnalazioni stanno nel database D1 delle visite (binding "VISITE"), arrivano per email e si vedono nella pagina
// nascosta /segnalazioni-admin?chiave=... Non cambiano niente da sole: la correzione si fa nello Sheet, ed è quella che
// insegna all'agente. (La tabella "segnalazioni" è un'altra cosa: i messaggi della Bacheca.)
import { giornoRoma } from "./visite.js";

export const SHEET = "https://docs.google.com/spreadsheets/d/1USp-VdikKPfroZWQ3-f5B7tOb5PcoOb4iJTfx2WOQOo/edit";

// motivo -> cosa si legge e cosa fare nello Sheet
export const MOTIVI = {
  annullato: {
    nome: "È stato annullato",
    cosa: 'Se è vero, scrivi "annullato" in Luogo verificato (se l\'evento è sia in Serate sia in Workshop, in tutte e due): sparisce da sito e app. Non scrivere "no": l\'agente penserebbe che non è swing.',
  },
  data: {
    nome: "La data è sbagliata",
    cosa: 'Correggi le colonne A e B. Se poi l\'evento ricompare con la data vecchia (chi lo pubblica non l\'ha corretta), scrivi "annullato" su quella riga.',
  },
  luogo: {
    nome: "Il luogo è sbagliato",
    cosa: "Correggi la colonna F (Paese, Città, Via) e svuota Luogo verificato: le coordinate si ricalcolano e il programma impara il luogo giusto.",
  },
  nonswing: {
    nome: "Non è un evento di ballo swing",
    cosa: 'Se è vero, scrivi "no" in Luogo verificato: sparisce da sito e app e l\'agente impara.',
  },
  altro: { nome: "Altro", cosa: "Leggi i dettagli e correggi la riga, se serve." },
};

let tabellaPronta = null;

export async function preparaSegnalazioni(db) {
  if (tabellaPronta === db) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS segnalazioni_eventi (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       creato TEXT NOT NULL,                 -- ISO, ora UTC
       foglio TEXT NOT NULL,                 -- Serate | Workshop
       giorno TEXT NOT NULL,                 -- yyyy-mm-dd, inizio dell'evento
       nome TEXT NOT NULL,
       luogo TEXT NOT NULL DEFAULT '',
       motivo TEXT NOT NULL,                 -- chiave di MOTIVI
       dettagli TEXT NOT NULL DEFAULT '',
       contatto TEXT NOT NULL DEFAULT '',    -- solo per chi amministra
       rete TEXT NOT NULL DEFAULT '',        -- impronta dell'IP con la data: solo per i limiti anti-spam, cambia ogni giorno
       fatta INTEGER NOT NULL DEFAULT 0
     )`).run();
  tabellaPronta = db;
}

// le segnalazioni di eventi passati da più di 30 giorni si cancellano, contatti compresi
export async function pulisciVecchie(db) {
  await db.prepare(`DELETE FROM segnalazioni_eventi WHERE giorno < ?1 AND creato < ?2`)
    .bind(giornoRoma(new Date(Date.now() - 30 * 86400000)), new Date(Date.now() - 30 * 86400000).toISOString()).run();
}

// gli eventi pubblicati adesso (eventi.json dello stesso sito), null se non si riesce a leggerli
export async function eventiPubblicati(env, request) {
  try {
    const r = await env.ASSETS.fetch(new URL("/eventi.json", request.url));
    if (r.ok) return (await r.json()).fogli || null;
  } catch (e) {
    console.log("eventi.json non letto: " + e);
  }
  return null;
}

// l'evento segnalato tra quelli pubblicati: stessa scheda, stesso giorno, stesso nome (a parità, stesso luogo)
export function trovaEvento(fogli, s) {
  const eventi = (fogli.find((f) => f.nome === s.foglio)?.eventi || [])
    .filter((e) => e.inizio === s.giorno && String(e.celle[4] || "").trim() === s.nome);
  return eventi.find((e) => String(e.celle[5] || "").trim() === s.luogo) || eventi[0] || null;
}

// già sistemata nello Sheet? L'evento non è più sul sito così com'era quando l'hanno segnalato
export function sistemata(fogli, s) {
  if (!fogli) return false;
  const e = trovaEvento(fogli, s);
  return !e || (s.motivo === "luogo" && String(e.celle[5] || "").trim() !== s.luogo);
}

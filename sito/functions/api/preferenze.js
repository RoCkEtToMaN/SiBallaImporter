
import { unisci, valida, vuoto } from "../../preferenze-dati.js";
import { impronta } from "../../lib/bacheca.js";
import { giornoRoma } from "../../lib/visite.js";

// Freno a chi volesse riempire il database: vale solo per i codici nuovi, chi ne ha già uno sincronizza quanto vuole.
const NUOVI_PER_RETE = 5;     // codici nuovi al giorno dalla stessa connessione
const NUOVI_AL_GIORNO = 100;  // codici nuovi al giorno in tutto

const json = (valore, status = 200) => Response.json(valore, {
  status, headers: { "Cache-Control": "no-store" }
});

// Se oggi si può ancora creare un codice lo conta e risponde "", altrimenti risponde il messaggio d'errore.
// Della connessione si tiene solo l'impronta con la data, cancellata dal giorno dopo. Chi è già oltre il limite non fa scrivere niente.
async function contaNuovo(db, request) {
  const oggi = giornoRoma(), tutti = "tutti|" + oggi;
  const rete = await impronta("preferenze|" + oggi + "|" + (request.headers.get("cf-connecting-ip") || ""));
  await db.prepare("CREATE TABLE IF NOT EXISTS limite_preferenze (chiave TEXT PRIMARY KEY, giorno TEXT NOT NULL, creati INTEGER NOT NULL)").run();
  await db.prepare("DELETE FROM limite_preferenze WHERE giorno < ?1").bind(oggi).run();
  const aggiungi = async (chiave, massimo) => (await db.prepare(
    "INSERT INTO limite_preferenze VALUES (?1, ?2, 1) ON CONFLICT(chiave) DO UPDATE SET creati = creati + 1 WHERE creati < ?3")
    .bind(chiave, oggi, massimo).run()).meta.changes > 0;
  const totale = await db.prepare("SELECT creati FROM limite_preferenze WHERE chiave = ?1").bind(tutti).first();
  const pieno = "Oggi sono stati creati troppi codici: riprova domani.";
  if (totale && totale.creati >= NUOVI_AL_GIORNO) return pieno;
  if (!await aggiungi(rete, NUOVI_PER_RETE)) return "Hai già creato molti codici oggi: riprova domani.";
  return await aggiungi(tutti, NUOVI_AL_GIORNO) ? "" : pieno;
}

// Il codice privato a 256 bit autorizza l'accesso. D1 conserva soltanto la sua impronta.
export async function onRequestPost({ request, env }) {
  if (new URL(request.url).hostname !== "anteprima.siballa.pages.dev") return json({}, 404);
  const db = env.VISITE;
  if (!db) return json({ errore: "Sincronizzazione al momento non disponibile." }, 503);
  let corpo;
  try {
    const raw = await request.text();
    if (raw.length > 65536) return json({}, 413);
    corpo = JSON.parse(raw);
  } catch { return json({}, 400); }
  const { codice, profilo, crea = false } = corpo || {};
  if (typeof codice !== "string" || !/^[a-f0-9]{64}$/.test(codice) || typeof crea !== "boolean" || !valida(profilo))
    return json({}, 400);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("preferenze|" + codice));
  const id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
  await db.prepare("CREATE TABLE IF NOT EXISTS preferenze_anteprima (id TEXT PRIMARY KEY, dati TEXT NOT NULL, rev INTEGER NOT NULL)").run();
  if (crea && !await db.prepare("SELECT 1 AS si FROM preferenze_anteprima WHERE id = ?1").bind(id).first()) {
    const errore = await contaNuovo(db, request);
    if (errore) return json({ errore }, 429);
    await db.prepare("INSERT OR IGNORE INTO preferenze_anteprima VALUES (?1, ?2, 0)").bind(id, JSON.stringify(vuoto())).run();
  }
  for (let i = 0; i < 5; i++) {
    const riga = await db.prepare("SELECT dati, rev FROM preferenze_anteprima WHERE id = ?1").bind(id).first();
    if (!riga) return json({ errore: "Codice di collegamento non trovato." }, 404);
    const unito = unisci(JSON.parse(riga.dati), profilo);
    const serializzato = JSON.stringify(unito);
    if (serializzato === riga.dati) return json({ profilo: unito });
    const risultato = await db.prepare("UPDATE preferenze_anteprima SET dati = ?1, rev = rev + 1 WHERE id = ?2 AND rev = ?3")
      .bind(serializzato, id, riga.rev).run();
    if (risultato.meta.changes) return json({ profilo: unito });
  }
  return json({ errore: "Preferenze in aggiornamento. Riprova." }, 409);
}

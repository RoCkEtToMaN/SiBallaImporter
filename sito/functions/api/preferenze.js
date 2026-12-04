
import { unisci, valida, vuoto } from "../../preferenze-dati.js";

const json = (valore, status = 200) => Response.json(valore, {
  status, headers: { "Cache-Control": "no-store" }
});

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
  if (crea) await db.prepare("INSERT OR IGNORE INTO preferenze_anteprima VALUES (?1, ?2, 0)").bind(id, JSON.stringify(vuoto())).run();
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

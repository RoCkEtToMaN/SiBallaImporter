import { impronta } from "../../lib/bacheca.js";
import { configurazioneFcm, rimuoviDispositivo, salvaDispositivo } from "../../lib/notifiche.js";

const json = (valore, status = 200) => Response.json(valore, {
  status, headers: { "Cache-Control": "no-store" }
});

async function consentiRegistrazione(db, request) {
  const finestra = Math.floor(Date.now() / 600000);
  const rete = await impronta("notifiche|" + finestra + "|" + (request.headers.get("cf-connecting-ip") || ""));
  await db.prepare(`CREATE TABLE IF NOT EXISTS limite_notifiche (
    rete TEXT PRIMARY KEY, finestra INTEGER NOT NULL, richieste INTEGER NOT NULL
  )`).run();
  const [, risultato] = await db.batch([
    db.prepare("DELETE FROM limite_notifiche WHERE finestra < ?1").bind(finestra),
    db.prepare(`INSERT INTO limite_notifiche (rete, finestra, richieste) VALUES (?1, ?2, 1)
      ON CONFLICT(rete) DO UPDATE SET richieste = richieste + 1 WHERE richieste < 60`).bind(rete, finestra)
  ]);
  return risultato.meta.changes > 0;
}

// POST /api/notifiche: il token privato dell'installazione identifica l'autore.
// Il token FCM è salvato solo quando l'utente abilita gli avvisi sul dispositivo.
export async function onRequestPost({ request, env }) {
  let dati;
  try { dati = await request.json(); } catch { return json({ errore: "Richiesta non valida." }, 400); }
  const { azione, token, dispositivo } = dati || {};
  if (typeof token !== "string" || !/^[A-Za-z0-9-]{20,100}$/.test(token) ||
      (azione !== "attiva" && azione !== "disattiva") ||
      (azione === "attiva" && (typeof dispositivo !== "string" || !/^[A-Za-z0-9_:-]{20,4096}$/.test(dispositivo)))) {
    return json({ errore: "Registrazione del dispositivo non valida." }, 400);
  }
  const db = env.VISITE;
  if (!db || (azione === "attiva" && !configurazioneFcm(env))) {
    return json({ errore: "Le notifiche non sono ancora disponibili." }, 503);
  }

  try {
    const autore = await impronta("autore|" + token);
    if (azione === "disattiva") {
      await rimuoviDispositivo(db, autore);
    } else {
      if (!await consentiRegistrazione(db, request)) return json({ errore: "Troppe richieste. Riprova tra poco." }, 429);
      if (!await salvaDispositivo(db, autore, dispositivo)) {
        return json({ errore: "Questo dispositivo è già associato a un'altra registrazione." }, 409);
      }
    }
    return json({ ok: true });
  } catch {
    console.log("Registrazione notifiche: database non disponibile");
    return json({ errore: "Non riesco ad aggiornare le notifiche. Riprova tra poco." }, 503);
  }
}

import { impronta } from "../../lib/bacheca.js";
import { preparaNotifiche } from "../../lib/notifiche.js";

const MAX_EVENTI = 60;
const MAX_SELEZIONI = 20;
const GUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const AZIONI = new Set(["leggi", "segui_evento", "smetti_evento", "segui_selezione", "smetti_selezione"]);

const json = (corpo, status = 200) => Response.json(corpo, {
  status, headers: { "Cache-Control": "no-store" }
});

function testo(valore) {
  return typeof valore === "string" ? valore.trim().replace(/\s+/g, " ") : "";
}

function dataValida(data) {
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const giorno = new Date(data + "T00:00:00Z");
  return Number.isFinite(giorno.valueOf()) && giorno.toISOString().slice(0, 10) === data;
}

async function prepara(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS eventi_seguiti (
      autore TEXT NOT NULL, id TEXT NOT NULL, titolo TEXT NOT NULL, citta TEXT NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY (autore, id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS selezioni_eventi (
      autore TEXT NOT NULL, id TEXT NOT NULL, citta TEXT NOT NULL, stili TEXT NOT NULL,
      PRIMARY KEY (autore, id)
    )`),
  ]);
}

async function leggi(db, autore) {
  const [eventi, selezioni] = await db.batch([
    db.prepare("SELECT id, titolo, citta, data FROM eventi_seguiti WHERE autore = ?1 ORDER BY data, titolo").bind(autore),
    db.prepare("SELECT id, citta, stili FROM selezioni_eventi WHERE autore = ?1 ORDER BY citta, id").bind(autore),
  ]);
  return {
    ok: true,
    eventi: eventi.results,
    selezioni: selezioni.results.map(riga => ({ ...riga, stili: JSON.parse(riga.stili) })),
  };
}

async function salvaEvento(db, autore, evento) {
  const r = await db.prepare(`INSERT INTO eventi_seguiti (autore, id, titolo, citta, data)
    SELECT ?1, ?2, ?3, ?4, ?5 WHERE
      (SELECT count(*) FROM eventi_seguiti WHERE autore = ?1) < ?6
      OR EXISTS (SELECT 1 FROM eventi_seguiti WHERE autore = ?1 AND id = ?2)
    ON CONFLICT(autore, id) DO UPDATE SET titolo = excluded.titolo, citta = excluded.citta, data = excluded.data`)
    .bind(autore, evento.id, evento.titolo, evento.citta, evento.data, MAX_EVENTI).run();
  return r.meta.changes > 0;
}

async function salvaSelezione(db, autore, selezione) {
  const nomeCitta = selezione.citta.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const id = await impronta("selezione|" + nomeCitta + "|" + selezione.stili.join(","));
  const r = await db.prepare(`INSERT INTO selezioni_eventi (autore, id, citta, stili)
    SELECT ?1, ?2, ?3, ?4 WHERE
      (SELECT count(*) FROM selezioni_eventi WHERE autore = ?1) < ?5
      OR EXISTS (SELECT 1 FROM selezioni_eventi WHERE autore = ?1 AND id = ?2)
    ON CONFLICT(autore, id) DO UPDATE SET citta = excluded.citta`)
    .bind(autore, id, selezione.citta, JSON.stringify(selezione.stili), MAX_SELEZIONI).run();
  return r.meta.changes > 0;
}

// Il codice privato dell'installazione viaggia nel corpo. I record conservano solo la sua impronta.
export async function onRequestPost({ request, env }) {
  let dati;
  try { dati = await request.json(); }
  catch { return json({ errore: "Richiesta non valida." }, 400); }

  const { azione, token, eventId, selezioneId, data, stili } = dati ?? {};
  if (!AZIONI.has(azione) || typeof token !== "string" || !/^[A-Za-z0-9-]{20,100}$/.test(token))
    return json({ errore: "Richiesta non valida." }, 400);

  const titolo = testo(dati.titolo);
  const citta = testo(dati.citta);
  if ((azione === "segui_evento" || azione === "smetti_evento") &&
      (typeof eventId !== "string" || !GUID.test(eventId)))
    return json({ errore: "L'evento non ha un identificativo valido." }, 400);
  if (azione === "segui_evento" && (!titolo || titolo.length > 500 || citta.length > 100 || !dataValida(data)))
    return json({ errore: "I dati dell'evento non sono validi." }, 400);
  if (azione === "segui_selezione" && (citta.length > 100 || !Array.isArray(stili) || stili.length > 12 ||
      !stili.every(stile => Number.isInteger(stile) && stile >= 0 && stile <= 11) || (!citta && !stili.length)))
    return json({ errore: "Scegli almeno una città o uno stile." }, 400);
  if (azione === "smetti_selezione" && (typeof selezioneId !== "string" || !/^[0-9a-f]{64}$/.test(selezioneId)))
    return json({ errore: "Selezione non valida." }, 400);

  const db = env.VISITE;
  if (!db) return json({ errore: "Gli eventi seguiti non sono ancora disponibili." }, 503);
  try {
    const autore = await impronta("autore|" + token);
    if (azione === "segui_evento" || azione === "segui_selezione") {
      await preparaNotifiche(db);
      const dispositivo = await db.prepare("SELECT 1 FROM dispositivi_notifiche WHERE autore = ?1")
        .bind(autore).first();
      if (!dispositivo)
        return json({ errore: "Attiva prima le notifiche in Altro." }, 409);
    }

    await prepara(db);
    switch (azione) {
      case "segui_evento":
        if (!await salvaEvento(db, autore, { id: eventId.toLowerCase(), titolo, citta, data }))
          return json({ errore: `Puoi seguire fino a ${MAX_EVENTI} eventi.` }, 409);
        break;
      case "smetti_evento":
        await db.prepare("DELETE FROM eventi_seguiti WHERE autore = ?1 AND id = ?2")
          .bind(autore, eventId.toLowerCase()).run();
        break;
      case "segui_selezione":
        if (!await salvaSelezione(db, autore, { citta, stili: [...new Set(stili)].sort((a, b) => a - b) }))
          return json({ errore: `Puoi seguire fino a ${MAX_SELEZIONI} selezioni.` }, 409);
        break;
      case "smetti_selezione":
        await db.prepare("DELETE FROM selezioni_eventi WHERE autore = ?1 AND id = ?2")
          .bind(autore, selezioneId).run();
        break;
    }
    return json(await leggi(db, autore));
  } catch {
    console.warn("Eventi seguiti: operazione sul database non riuscita");
    return json({ errore: "Non riesco ad aggiornare gli eventi seguiti. Riprova tra poco." }, 503);
  }
}

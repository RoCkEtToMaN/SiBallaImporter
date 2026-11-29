const URL_TOKEN = "https://oauth2.googleapis.com/token";
const SCOPE_FCM = "https://www.googleapis.com/auth/firebase.messaging";
const DURATA_REGISTRAZIONE = 90 * 86400000;
const encoder = new TextEncoder();
let oauth;

export async function preparaNotifiche(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS dispositivi_notifiche (
    autore TEXT PRIMARY KEY, dispositivo TEXT NOT NULL UNIQUE, aggiornato INTEGER NOT NULL
  )`).run();
}

export function configurazioneFcm(env) {
  if (!env.FCM_SERVICE_ACCOUNT) return null;
  try {
    const { project_id, client_email, private_key } = JSON.parse(env.FCM_SERVICE_ACCOUNT);
    if (typeof project_id === "string" && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(project_id) &&
        typeof client_email === "string" && client_email.includes("@") &&
        typeof private_key === "string" && private_key.startsWith("-----BEGIN PRIVATE KEY-----")) {
      return { project_id, client_email, private_key };
    }
  } catch { /* configurazione assente o non valida */ }
  return null;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function tokenGoogle(account) {
  const ora = Math.floor(Date.now() / 1000);
  if (oauth?.email === account.client_email && oauth.scadenza > ora + 60) return oauth.token;

  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const pkcs8 = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const algoritmo = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const chiave = await crypto.subtle.importKey("pkcs8", pkcs8, algoritmo, false, ["sign"]);
  const codifica = dati => base64url(encoder.encode(JSON.stringify(dati)));
  const jwt = codifica({ alg: "RS256", typ: "JWT" }) + "." + codifica({
    iss: account.client_email, scope: SCOPE_FCM, aud: URL_TOKEN, iat: ora, exp: ora + 3600
  });
  const firma = await crypto.subtle.sign(algoritmo.name, chiave, encoder.encode(jwt));
  const risposta = await fetch(URL_TOKEN, {
    method: "POST", signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt + "." + base64url(new Uint8Array(firma))
    })
  });
  if (!risposta.ok) throw new Error("OAuth HTTP " + risposta.status);
  const dati = await risposta.json();
  if (typeof dati.access_token !== "string" || !dati.access_token) throw new Error("Token OAuth mancante");
  oauth = { email: account.client_email, token: dati.access_token, scadenza: ora + Number(dati.expires_in) };
  return oauth.token;
}

export async function salvaDispositivo(db, autore, dispositivo) {
  const ora = Date.now();
  await preparaNotifiche(db);
  await db.prepare("DELETE FROM dispositivi_notifiche WHERE aggiornato < ?1").bind(ora - DURATA_REGISTRAZIONE).run();
  const risultato = await db.prepare(`INSERT INTO dispositivi_notifiche (autore, dispositivo, aggiornato)
    SELECT ?1, ?2, ?3 WHERE NOT EXISTS (
      SELECT 1 FROM dispositivi_notifiche WHERE dispositivo = ?2 AND autore <> ?1
    ) ON CONFLICT(autore) DO UPDATE SET dispositivo = excluded.dispositivo, aggiornato = excluded.aggiornato`)
    .bind(autore, dispositivo, ora).run();
  return risultato.meta.changes > 0;
}

export async function rimuoviDispositivo(db, autore) {
  await preparaNotifiche(db);
  await db.prepare("DELETE FROM dispositivi_notifiche WHERE autore = ?1").bind(autore).run();
}

export async function notificaAutore(env, autore, avviso) {
  if (!autore) return;
  await notificaDestinatari(env, avviso, async (db, soglia) => {
    const destinatario = await db.prepare("SELECT dispositivo FROM dispositivi_notifiche WHERE autore = ?1 AND aggiornato >= ?2")
      .bind(autore, soglia).first();
    return destinatario ? [{ autore, dispositivo: destinatario.dispositivo }] : [];
  });
}

export function notificaDiscussione(env, { annuncio, messaggio, mittente, autoreAnnuncio }) {
  const avviso = {
    titolo: "Nuova risposta in Bacheca",
    corpo: "C’è un nuovo messaggio in una discussione a cui partecipi.",
    sezione: "bacheca", annuncio,
  };
  return notificaDestinatari(env, avviso, async (db, soglia) => {
    const { results } = await db.prepare(`
      SELECT d.autore, d.dispositivo
      FROM (
        SELECT ?1 AS autore
        UNION
        SELECT autore FROM messaggi WHERE annuncio = ?2 AND id < ?3 AND nascosto = 0
      ) AS partecipanti
      JOIN dispositivi_notifiche d ON d.autore = partecipanti.autore
      WHERE d.autore <> ?4 AND d.autore <> '' AND d.aggiornato >= ?5
    `).bind(autoreAnnuncio, annuncio, messaggio, mittente, soglia).all();
    return results;
  });
}

async function notificaDestinatari(env, { titolo, corpo, sezione, annuncio }, seleziona) {
  const account = configurazioneFcm(env);
  const db = env.VISITE;
  if (!account || !db) {
    console.warn("Push siBalla: configurazione mancante", sezione);
    return;
  }

  await preparaNotifiche(db);
  const destinatari = await seleziona(db, Date.now() - DURATA_REGISTRAZIONE);
  if (!destinatari.length) {
    console.info("Push siBalla: dispositivo non registrato", sezione);
    return;
  }

  const data = { titolo, corpo, sezione };
  if (Number.isSafeInteger(annuncio) && annuncio > 0) data.annuncio = String(annuncio);
  let token;
  try { token = await tokenGoogle(account); }
  catch (errore) {
    const stato = /^OAuth HTTP [0-9]{3}$/.test(errore?.message) ? errore.message : "errore di autenticazione";
    console.warn("Push siBalla:", sezione, stato);
    throw errore;
  }

  // Cloudflare consente sei connessioni in parallelo, incluse quelle degli altri avvisi.
  const dimensioneGruppo = 4;
  let primoRifiuto;
  for (let i = 0; i < destinatari.length; i += dimensioneGruppo) {
    const risultati = await Promise.allSettled(destinatari.slice(i, i + dimensioneGruppo)
      .map(destinatario => inviaNotifica(db, account, token, destinatario, data)));
    primoRifiuto ??= risultati.find(risultato => risultato.status === "rejected");
  }
  if (primoRifiuto) throw primoRifiuto.reason;
}

async function inviaNotifica(db, account, token, destinatario, data) {
  const { sezione } = data;
  const risposta = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: { token: destinatario.dispositivo, data, android: { priority: "high", ttl: "86400s" } }
    })
  });
  if (risposta.ok) {
    console.info("Push siBalla: accettata da Firebase", sezione);
    return;
  }
  if (risposta.status === 401 && oauth?.token === token) oauth = undefined;
  const errore = await risposta.json().catch(() => null);
  const dettagli = Array.isArray(errore?.error?.details) ? errore.error.details : [];
  const codiceFcm = dettagli.find(d => d?.["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError")?.errorCode;
  const motivoGoogle = dettagli.find(d => d?.["@type"] === "type.googleapis.com/google.rpc.ErrorInfo")?.reason;
  const codici = [errore?.error?.status, codiceFcm, motivoGoogle]
    .filter(codice => typeof codice === "string" && /^[A-Z_0-9]{1,80}$/.test(codice));
  console.warn("Push siBalla: rifiutata da Firebase", sezione, risposta.status, account.project_id, ...codici);
  if (risposta.status === 404 && codiceFcm === "UNREGISTERED") {
    await db.prepare("DELETE FROM dispositivi_notifiche WHERE autore = ?1 AND dispositivo = ?2")
      .bind(destinatario.autore, destinatario.dispositivo).run();
    return;
  }
  throw new Error("FCM HTTP " + risposta.status);
}

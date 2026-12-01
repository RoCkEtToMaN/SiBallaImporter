import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { onRequestPost } from "../functions/api/notifiche.js";
import { onRequestPost as eventiSeguiti } from "../functions/api/eventi-seguiti.js";
import { impronta, preparaBacheca } from "../lib/bacheca.js";
import { onRequestPost as scriviMessaggio } from "../functions/api/messaggi.js";
import { notificaAutore } from "../lib/notifiche.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const account = {
  project_id: "siballa-test",
  client_email: "test@example.invalid",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" })
};
const token = "token-privato-installazione";
const dispositivo = "fcm:dispositivo-fittizio-1234";
const avviso = {
  titolo: "Il tuo annuncio è in bacheca",
  corpo: "Il tuo annuncio è stato approvato.",
  sezione: "bacheca",
  annuncio: 42
};

// Applica lo stesso SQL su SQLite in memoria, con la forma di risposta di D1.
function database(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  return {
    prepare(sql) {
      const query = sqlite.prepare(sql);
      let args = {};
      return {
        bind(...values) {
          args = Object.fromEntries(values.map((value, i) => [i + 1, value]));
          return this;
        },
        async run() {
          const result = query.run(args);
          return { meta: { changes: result.changes, last_row_id: result.lastInsertRowid } };
        },
        async first() { return query.get(args) ?? null; },
        async all() { return { results: query.all(args) }; },
        async batchResult() { return /^SELECT\b/i.test(sql.trim()) ? this.all() : this.run(); }
      };
    },
    async batch(queries) {
      sqlite.exec("BEGIN");
      try {
        const result = await Promise.all(queries.map(query => query.batchResult()));
        sqlite.exec("COMMIT");
        return result;
      } catch (errore) {
        sqlite.exec("ROLLBACK");
        throw errore;
      }
    }
  };
}

function post(env, dati, ip = "192.0.2.1") {
  return onRequestPost({
    env,
    request: new Request("https://example.invalid/api/notifiche", {
      method: "POST",
      headers: { "Content-Type": "application/json", "cf-connecting-ip": ip },
      body: JSON.stringify(dati)
    })
  });
}

test("registra, ruota e revoca il dispositivo con il token privato dell'autore", async t => {
  const env = { VISITE: database(t), FCM_SERVICE_ACCOUNT: JSON.stringify(account) };
  const registrazione = { azione: "attiva", token, dispositivo };
  assert.equal((await post({ ...env, FCM_SERVICE_ACCOUNT: undefined }, registrazione)).status, 503);
  assert.equal((await post(env, { ...registrazione, token: "a".repeat(16) })).status, 400);
  assert.equal((await post(env, registrazione)).status, 200);
  assert.equal((await post(env, { ...registrazione, token: "secondo-token-privato-fittizio" })).status, 409);

  const nuovo = dispositivo + "-ruotato";
  assert.equal((await post(env, { ...registrazione, dispositivo: nuovo })).status, 200);

  let fcmStatus = 200;
  const messaggi = [];
  const http = t.mock.method(globalThis, "fetch", async (url, request) => {
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(request.body.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
      const [header, claim, signature] = request.body.get("assertion").split(".");
      const jwt = JSON.parse(Buffer.from(claim, "base64url"));
      assert.equal(jwt.aud, url);
      assert.equal(jwt.iss, account.client_email);
      assert.equal(jwt.scope, "https://www.googleapis.com/auth/firebase.messaging");
      assert.equal(jwt.exp - jwt.iat, 3600);
      assert(verify("RSA-SHA256", Buffer.from(header + "." + claim), publicKey, Buffer.from(signature, "base64url")));
      return Response.json({ access_token: "oauth-fittizio", expires_in: 3600 });
    }
    assert.equal(url, "https://fcm.googleapis.com/v1/projects/siballa-test/messages:send");
    assert.equal(request.headers.Authorization, "Bearer oauth-fittizio");
    messaggi.push(JSON.parse(request.body).message);
    if (fcmStatus === 404) {
      return Response.json({ error: { details: [{
        "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: "UNREGISTERED"
      }] } }, { status: 404 });
    }
    return Response.json({}, { status: fcmStatus });
  });
  const autore = await impronta("autore|" + token);
  await notificaAutore(env, autore, avviso);
  assert.deepEqual(messaggi, [{
    token: nuovo,
    data: { ...avviso, annuncio: "42" },
    android: { priority: "high", ttl: "86400s" }
  }]);

  // Un guasto temporaneo del provider non elimina il dispositivo.
  fcmStatus = 503;
  await assert.rejects(notificaAutore(env, autore, avviso), /FCM HTTP 503/);
  fcmStatus = 404;
  await notificaAutore(env, autore, avviso);
  assert.equal(messaggi.length, 3);
  const chiamate = http.mock.callCount();
  await notificaAutore(env, autore, avviso);
  assert.equal(http.mock.callCount(), chiamate);

  assert.equal((await post(env, registrazione)).status, 200);
  assert.equal((await post(env, { azione: "disattiva", token })).status, 200);
  await notificaAutore(env, autore, avviso);
  assert.equal(http.mock.callCount(), chiamate);
});

test("limita le registrazioni ripetute dalla stessa rete", async t => {
  const env = { VISITE: database(t), FCM_SERVICE_ACCOUNT: JSON.stringify(account) };
  const dati = { azione: "attiva", token, dispositivo };
  for (let i = 0; i < 60; i++) assert.equal((await post(env, dati)).status, 200);
  assert.equal((await post(env, dati)).status, 429);
  assert.equal((await post(env, dati, "192.0.2.2")).status, 200);
  assert.equal((await post(env, { azione: "disattiva", token })).status, 200);
});

test("avvisa tutti gli altri partecipanti registrati e limita solo le email", async t => {
  const db = database(t);
  const env = {
    VISITE: db, FCM_SERVICE_ACCOUNT: JSON.stringify(account),
    MAILJET_API_KEY: "test", MAILJET_API_SECRET: "test"
  };
  const autore = await impronta("autore|" + token);
  await preparaBacheca(db);
  await db.prepare(`INSERT INTO annunci
    (id, creato, stato, categoria, tipo, scade, citta, nome, contatto, autore, avvisi)
    VALUES (42, ?1, 'ok', 'passaggio', 'cerco', '9999-12-31', 'Genova', 'Prova', '', ?2, 'prova@example.invalid')`)
    .bind(new Date().toISOString(), autore).run();
  assert.equal((await post(env, { azione: "attiva", token, dispositivo })).status, 200);

  const partecipante = "test-rispondente-estraneo";
  const dispositivoPartecipante = "fcm:dispositivo-partecipante-1234";
  assert.equal((await post(env, {
    azione: "attiva", token: partecipante, dispositivo: dispositivoPartecipante
  })).status, 200);

  const secondoPartecipante = "test-secondo-rispondente";
  const dispositivoSecondo = "fcm:dispositivo-secondo-1234";
  assert.equal((await post(env, {
    azione: "attiva", token: secondoPartecipante, dispositivo: dispositivoSecondo
  })).status, 200);

  const autoreNascosto = await impronta("autore|token-messaggio-nascosto");
  assert.equal((await post(env, {
    azione: "attiva", token: "token-messaggio-nascosto", dispositivo: "fcm:dispositivo-nascosto-1234"
  })).status, 200);
  await db.prepare(`INSERT INTO messaggi (annuncio, creato, nick, testo, autore, nascosto)
    VALUES (42, ?1, 'Prova', 'Messaggio nascosto', ?2, 1)`)
    .bind(new Date().toISOString(), autoreNascosto).run();

  const destinatari = [];
  let email = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token")
      return Response.json({ access_token: "oauth-fittizio", expires_in: 3600 });
    if (url === "https://api.mailjet.com/v3.1/send") {
      email++;
      return Response.json({ Messages: [{ Status: "success" }] });
    }
    assert.equal(url, "https://fcm.googleapis.com/v1/projects/siballa-test/messages:send");
    const messaggio = JSON.parse(options.body).message;
    assert.equal(messaggio.data.annuncio, "42");
    destinatari.push(messaggio.token);
    return Response.json({});
  });

  // Solo i partecipanti con almeno un messaggio visibile precedente ricevono la push.
  for (const [mittente, attesi] of [
    [token, []],
    [partecipante, [dispositivo]],
    [token, [dispositivoPartecipante]],
    [secondoPartecipante, [dispositivo, dispositivoPartecipante]],
    [token, [dispositivoPartecipante, dispositivoSecondo]],
  ]) {
    destinatari.length = 0;
    const promesse = [];
    const response = await scriviMessaggio({
      env, waitUntil: promise => promesse.push(promise),
      request: new Request("https://example.invalid/api/messaggi", {
        method: "POST", body: JSON.stringify({
          azione: "scrivi", annuncio: 42, nick: "Prova", testo: "Risposta", token: mittente
        })
      })
    });
    assert.equal(response.status, 200);
    await Promise.all(promesse);
    assert.deepEqual(destinatari.sort(), attesi.sort());
  }

  assert.equal(email, 1);
});

test("salva eventi e selezioni per la singola installazione e li rimuove anche senza push attive", async t => {
  const env = { VISITE: database(t), FCM_SERVICE_ACCOUNT: JSON.stringify(account) };
  const url = "https://example.invalid/api/eventi-seguiti";
  const richiesta = (dati, autore = token) => eventiSeguiti({
    env, request: new Request(url, { method: "POST", body: JSON.stringify({ ...dati, token: autore }) })
  });
  const nuovo = {
    azione: "segui_evento", eventId: "12345678-9abc-4def-8123-456789abcdef",
    titolo: "Serata swing", citta: "Genova", data: "2026-12-31"
  };
  assert.equal((await richiesta({ ...nuovo, data: "2026-02-30" })).status, 400);
  assert.equal((await richiesta(nuovo)).status, 409);

  assert.equal((await post(env, { azione: "attiva", token, dispositivo })).status, 200);
  let elenco = await (await richiesta(nuovo)).json();
  assert.deepEqual(elenco.eventi, [{
    id: nuovo.eventId, titolo: "Serata swing", citta: "Genova", data: "2026-12-31"
  }]);

  elenco = await (await richiesta({ ...nuovo, eventId: nuovo.eventId.toUpperCase(), data: "2027-01-01" })).json();
  assert.equal(elenco.eventi.length, 1);
  assert.equal(elenco.eventi[0].data, "2027-01-01");

  const selezione = { azione: "segui_selezione", citta: "Genova", stili: [4, 2, 4] };
  elenco = await (await richiesta(selezione)).json();
  assert.deepEqual(elenco.selezioni[0].stili, [2, 4]);
  const { id: selezioneId } = elenco.selezioni[0];
  elenco = await (await richiesta({ ...selezione, citta: "  GENOVA  ", stili: [2, 4] })).json();
  assert.equal(elenco.selezioni.length, 1);
  assert.equal(elenco.selezioni[0].id, selezioneId);
  assert.equal((await richiesta({ ...selezione, stili: [13] })).status, 400);

  const altro = "secondo-token-privato-fittizio";
  const estranei = await (await richiesta({ azione: "smetti_evento", eventId: nuovo.eventId }, altro)).json();
  assert.deepEqual(estranei, { ok: true, eventi: [], selezioni: [] });

  assert.equal((await post(env, { azione: "disattiva", token })).status, 200);
  elenco = await (await richiesta({ azione: "leggi" })).json();
  assert.equal(elenco.eventi.length, 1);
  assert.equal(elenco.selezioni.length, 1);
  elenco = await (await richiesta({ azione: "smetti_evento", eventId: nuovo.eventId })).json();
  assert.deepEqual(elenco.eventi, []);
  elenco = await (await richiesta({ azione: "smetti_selezione", selezioneId })).json();
  assert.deepEqual(elenco.selezioni, []);
});

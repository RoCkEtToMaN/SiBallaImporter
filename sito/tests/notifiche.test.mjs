import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { onRequestPost } from "../functions/api/notifiche.js";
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
        async run() { return { meta: { changes: query.run(args).changes } }; },
        async first() { return query.get(args) ?? null; }
      };
    },
    async batch(queries) {
      sqlite.exec("BEGIN");
      try {
        const result = await Promise.all(queries.map(query => query.run()));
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

test("invia una push per ogni risposta altrui e limita solo le email", async t => {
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

  let push = 0;
  let email = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token")
      return Response.json({ access_token: "oauth-fittizio", expires_in: 3600 });
    if (url === "https://api.mailjet.com/v3.1/send") {
      email++;
      return Response.json({ Messages: [{ Status: "success" }] });
    }
    assert.equal(url, "https://fcm.googleapis.com/v1/projects/siballa-test/messages:send");
    assert.equal(JSON.parse(options.body).message.data.annuncio, "42");
    push++;
    return Response.json({});
  });

  for (const mittente of ["test-rispondente-estraneo", "test-secondo-rispondente", token]) {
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
  }

  assert.equal(push, 2);
  assert.equal(email, 1);
});

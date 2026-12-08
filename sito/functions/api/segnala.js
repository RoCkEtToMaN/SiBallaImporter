import { antibotOk } from "../../lib/antibot.js";
import { impronta, inviaEmail, prefissoProva } from "../../lib/bacheca.js";
import { pulisci, esc, dataSheet } from "../../lib/clandestini.js";
import { MOTIVI, SHEET, preparaSegnalazioni, pulisciVecchie, eventiPubblicati, trovaEvento } from "../../lib/segnalazioni.js";
import { giornoRoma } from "../../lib/visite.js";

// POST /api/segnala { foglio, giorno, nome, luogo, motivo, dettagli, contatto }: "Qualcosa non va?" sotto un evento del calendario.
// Salva la segnalazione e manda un'email a chi amministra; l'evento non cambia finché non si corregge lo Sheet.

const MAX_APERTE = 100;       // freno allo spam: segnalazioni aperte su eventi ancora da venire
const MAX_GIORNO_RETE = 10;   // per persona (rete) al giorno
const ORE_TRA_EMAIL = 6;      // stesso evento e stesso motivo: una sola email
const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

export async function onRequestPost({ request, env, waitUntil }) {
  const db = env.VISITE;
  if (!db) return json({ errore: "Le segnalazioni non sono ancora attive, riprova più tardi." }, 503);
  let d;
  try { d = await request.json(); } catch { d = null; }
  if (!d || typeof d !== "object") return json({ errore: "Richiesta non valida." }, 400);
  // campo nascosto che compilano solo i bot: fingo che sia andato tutto bene
  if (d.sito_web) return json({ ok: true });
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!(await antibotOk(env, d.turnstile, ip)))
    return json({ errore: "Verifica anti-spam non riuscita, ricarica la pagina e riprova." }, 400);

  const motivo = Object.hasOwn(MOTIVI, d.motivo) ? d.motivo : "";
  const dettagli = pulisci(d.dettagli, 300), contatto = pulisci(d.contatto, 120);
  if (!motivo) return json({ errore: "Scegli cosa non va." }, 400);
  if (motivo === "altro" && !dettagli) return json({ errore: "Scrivi in breve cosa non va." }, 400);

  const testo = (v) => (typeof v === "string" ? v.trim() : "");
  const s = { foglio: testo(d.foglio), giorno: testo(d.giorno), nome: testo(d.nome), luogo: testo(d.luogo) };
  if (!s.foglio || !s.nome || !/^\d{4}-\d{2}-\d{2}$/.test(s.giorno)) return json({ errore: "Richiesta non valida." }, 400);
  // solo eventi che sono davvero sul sito: così nell'email non finisce testo inventato
  const fogli = await eventiPubblicati(env, request);
  if (!fogli) return json({ errore: "Non riesco a inviare la segnalazione, riprova tra qualche minuto." }, 503);
  const evento = trovaEvento(fogli, s);
  if (!evento) return json({ errore: "Questo evento è appena cambiato: ricarica la pagina." }, 409);
  s.luogo = String(evento.celle[5] || "").trim();

  try {
    await preparaSegnalazioni(db);
    await pulisciVecchie(db);
    const oggi = giornoRoma();
    const rete = await impronta(`rete|${oggi}|${ip}`);
    const { n: mie } = await db.prepare(`SELECT COUNT(*) AS n FROM segnalazioni_eventi WHERE rete = ?1`).bind(rete).first();
    if (mie >= MAX_GIORNO_RETE) return json({ errore: "Hai già inviato molte segnalazioni oggi: riprova domani." }, 429);
    const { n: aperte } = await db.prepare(`SELECT COUNT(*) AS n FROM segnalazioni_eventi WHERE fatta = 0 AND giorno >= ?1`).bind(oggi).first();
    if (aperte >= MAX_APERTE) return json({ errore: "Troppe segnalazioni in questo momento, riprova più avanti." }, 429);
    const gia = await db.prepare(
      `SELECT 1 AS si FROM segnalazioni_eventi WHERE foglio = ?1 AND giorno = ?2 AND nome = ?3 AND motivo = ?4 AND creato > ?5 LIMIT 1`)
      .bind(s.foglio, s.giorno, s.nome, motivo, new Date(Date.now() - ORE_TRA_EMAIL * 3600000).toISOString()).first();
    await db.prepare(
      `INSERT INTO segnalazioni_eventi (creato, foglio, giorno, nome, luogo, motivo, dettagli, contatto, rete)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`)
      .bind(new Date().toISOString(), s.foglio, s.giorno, s.nome, s.luogo, motivo, dettagli, contatto, rete).run();
    if (!gia) waitUntil(avvisa(env, new URL(request.url).origin, { ...s, motivo, dettagli, contatto, link: linkDi(evento) })
      .then((esito) => console.log("email segnalazione: " + esito)));
  } catch (e) {
    console.log("segnalazione non salvata: " + e);
    return json({ errore: "Non sono riuscito a inviare la segnalazione, riprova più tardi." }, 500);
  }
  return json({ ok: true });
}

const linkDi = (evento) => evento.celle.slice(7).map((c) => /https?:\/\/[^\s<>"']+/i.exec(String(c || ""))?.[0]).find(Boolean) || "";

async function avvisa(env, origine, s) {
  const { nome: titolo, cosa } = MOTIVI[s.motivo];
  const pagina = `${origine}/segnalazioni-admin` + (env.STATS_KEY ? `?chiave=${encodeURIComponent(env.STATS_KEY)}` : "");
  const quando = dataSheet(s.giorno);
  const riga = (k, v) => v ? `<tr><td style="color:#666;padding:3px 12px 3px 0;vertical-align:top">${k}</td><td style="padding:3px 0">${v}</td></tr>` : "";
  const bottone = (url, t, colore) => `<a href="${esc(url)}" style="background:${colore};color:#0E0E12;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:10px;display:inline-block;margin:0 8px 8px 0">${t}</a>`;
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;font-size:15px;color:#111">
    <h2 style="margin:0 0 4px">⚑ ${esc(titolo)}</h2>
    <p style="margin:0 0 14px;color:#666">Lo dice un visitatore del sito. L'evento resta pubblicato finché non lo correggi nello Sheet.</p>
    <table style="border-collapse:collapse">
      ${riga("Evento", esc(s.nome))}${riga("Quando", quando)}${riga("Dove", esc(s.luogo))}${riga("Scheda", esc(s.foglio))}
      ${riga("Link", s.link ? `<a href="${esc(s.link)}">${esc(s.link)}</a>` : "")}
      ${riga("Dettagli", esc(s.dettagli))}${riga("Contatto", esc(s.contatto))}
    </table>
    <p style="margin:16px 0"><b>Cosa fare:</b> ${esc(cosa)}</p>
    <p style="margin:20px 0">${bottone(SHEET, "Apri lo Sheet", "#FFD400")}${bottone(pagina, "Tutte le segnalazioni", "#E6E6EA")}</p>
  </div>`;
  const testo = `${titolo}\n\n${s.nome}\n${quando}\n${s.luogo}\nScheda: ${s.foglio}\n` + (s.link ? s.link + "\n" : "") +
    (s.dettagli ? `\nDettagli: ${s.dettagli}\n` : "") + (s.contatto ? `Contatto: ${s.contatto}\n` : "") +
    `\nCosa fare: ${cosa}\n\nSheet: ${SHEET}\nTutte le segnalazioni: ${pagina}\n`;
  return inviaEmail(env, prefissoProva(origine) + `⚑ ${titolo}: ${s.nome} (${quando.slice(0, 5)})`, html, testo);
}

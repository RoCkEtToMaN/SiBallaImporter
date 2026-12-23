import { antibotOk } from "../../lib/antibot.js";
import { impronta, inviaEmail, prefissoProva } from "../../lib/bacheca.js";
import { pulisci, esc } from "../../lib/clandestini.js";
import { giornoRoma } from "../../lib/visite.js";
import {
  VISIBILI, MAX_TITOLO, MAX_TESTO, MAX_NOME, MIN_TITOLO, MAX_CITTA, OPZIONI_INIZIALI, MAX_OPZIONI, SCADENZA_MIN, SCADENZA_MAX,
  VOTABILI, preparaProposte, normaTitolo, elenco, contaVoti, contaPersone, leggiOpzione, stessaOpzione, piuGiorni, dataBreve,
  decidiClandestini,
} from "../../lib/proposte.js";

// GET  /api/proposte?token=...  : proposte approvate (con i voti e, per i clandestini, le date) e, con il token, le proprie in attesa.
//                                 Prima pubblica i clandestini con la votazione chiusa (decidiClandestini).
// POST /api/proposte            : JSON con "azione"
//   proponi       { token, tipo, titolo, testo, nome, turnstile, sito_web } -> nuova proposta in attesa + email a chi amministra;
//                 tipo "clandestino": anche { citta, scadenza: "yyyy-mm-dd", opzioni: [{ giorno, ora, luogo }] } (da 1 a 5)
//   vota          { token, id, voto: true|false }      -> mette o toglie il voto di questo browser a un'idea
//   ritira        { token, id }                        -> chi l'ha scritta la toglie (solo in attesa o aperta)
//   opzione       { token, id, giorno, ora, luogo }    -> nuova data per un clandestino aperto, già votata da chi la mette
//   vota-opzione  { token, opzione, voto: true|false } -> mette o toglie il voto a una data (se ne possono votare più d'una)

const PROPOSTE_PER_RETE = 3;   // proposte nuove al giorno dalla stessa rete
const MAX_IN_ATTESA = 30;      // freno allo spam: proposte non ancora approvate in tutto
const VOTI_PER_RETE = 100;     // voti nuovi al giorno dalla stessa rete (idee e date contati a parte)
const OPZIONI_PER_RETE = 20;   // date nuove al giorno dalla stessa rete
const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
const tokenOk = (t) => typeof t === "string" && /^[A-Za-z0-9-]{20,100}$/.test(t);
const chiDi = (token) => impronta("proposte|" + token);
const riga = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ") : "");
const opzionePubblica = (o) => ({ id: o.id, giorno: o.giorno, ora: o.ora, luogo: o.luogo, voti: o.voti, votata: o.votata, mia: o.mia });
const pubblica = (r) => ({
  id: r.id, tipo: r.tipo, titolo: r.titolo, testo: r.testo, nome: r.nome, stato: r.stato, risposta: r.risposta,
  creato: r.creato, voti: r.voti, votata: r.votata, mia: r.mia,
  ...(r.tipo === "clandestino"
    ? { citta: r.citta, scadenza: r.scadenza, scelta: r.scelta || 0, clandestino: r.clandestino || 0, opzioni: r.opzioni.map(opzionePubblica) }
    : {}),
});

export async function onRequestGet({ request, env }) {
  if (!env.VISITE) return json({ attivo: false, proposte: [] });
  const url = new URL(request.url), token = url.searchParams.get("token");
  await preparaProposte(env.VISITE);
  try { await decidiClandestini(env, url.origin); } catch (e) { console.log("clandestini non decisi: " + e); }
  const chi = tokenOk(token) ? await chiDi(token) : "";
  const lista = await elenco(env.VISITE, chi ? [...VISIBILI, "attesa"] : VISIBILI, chi);
  return json({ attivo: true, oggi: giornoRoma(), proposte: lista.filter((r) => r.stato !== "attesa" || r.mia).map(pubblica) });
}

export async function onRequestPost({ request, env, waitUntil }) {
  const db = env.VISITE;
  if (!db) return json({ errore: "Le proposte non sono ancora attive, riprova più tardi." }, 503);
  let d;
  try { d = await request.json(); } catch { d = null; }
  if (!d || typeof d !== "object") return json({ errore: "Richiesta non valida." }, 400);
  if (d.sito_web) return json({ ok: true });   // campo trappola per i bot
  if (!tokenOk(d.token)) return json({ errore: "Ricarica la pagina e riprova." }, 400);
  await preparaProposte(db);
  const chi = await chiDi(d.token);
  const ip = request.headers.get("cf-connecting-ip") || "";
  const rete = await impronta(`rete|${giornoRoma()}|${ip}`);
  if (d.azione === "proponi") return proponi(env, request, waitUntil, d, chi, rete, ip);
  if (d.azione === "vota-opzione") return votaOpzione(db, d, chi, rete);
  const id = Number(d.id);
  if (!Number.isInteger(id) || id <= 0) return json({ errore: "Richiesta non valida." }, 400);
  if (d.azione === "vota") return vota(db, id, d.voto === true, chi, rete);
  if (d.azione === "opzione") return nuovaOpzione(db, id, d, chi, rete);
  if (d.azione === "ritira") {
    const r = await db.prepare(
      `UPDATE proposte SET stato = 'ritirata', aggiornato = ?3 WHERE id = ?1 AND autore = ?2 AND stato IN ('attesa', 'aperta')`)
      .bind(id, chi, new Date().toISOString()).run();
    return r.meta?.changes ? json({ ok: true }) : json({ errore: "Non puoi più ritirare questa proposta." }, 409);
  }
  return json({ errore: "Richiesta non valida." }, 400);
}

async function vota(db, id, voto, chi, rete) {
  const p = await db.prepare(`SELECT stato, tipo FROM proposte WHERE id = ?1`).bind(id).first();
  if (!p || p.tipo !== "idea" || !VOTABILI.includes(p.stato)) return json({ errore: "Questa proposta non si può più votare: ricarica la pagina." }, 409);
  if (voto) {
    const gia = await db.prepare(`SELECT 1 AS si FROM voti_proposte WHERE proposta = ?1 AND chi = ?2`).bind(id, chi).first();
    if (!gia) {
      const { n } = await db.prepare(`SELECT COUNT(*) AS n FROM voti_proposte WHERE rete = ?1`).bind(rete).first();
      if (n >= VOTI_PER_RETE) return json({ errore: "Troppi voti da questa rete oggi: riprova domani." }, 429);
      await db.prepare(`INSERT OR IGNORE INTO voti_proposte (proposta, chi, creato, rete) VALUES (?1, ?2, ?3, ?4)`)
        .bind(id, chi, new Date().toISOString(), rete).run();
    }
  } else {
    await db.prepare(`DELETE FROM voti_proposte WHERE proposta = ?1 AND chi = ?2`).bind(id, chi).run();
  }
  return json({ ok: true, id, voti: await contaVoti(db, id), votata: voto });
}

// clandestino in cui si vota ancora: approvato e con la scadenza non passata
const siVota = (p, oggi) => p && p.tipo === "clandestino" && p.stato === "aperta" && p.scadenza >= oggi;

async function nuovaOpzione(db, id, d, chi, rete) {
  const oggi = giornoRoma();
  const p = await db.prepare(`SELECT stato, tipo, scadenza FROM proposte WHERE id = ?1`).bind(id).first();
  if (!siVota(p, oggi)) return json({ errore: "Qui non si aggiungono più date: ricarica la pagina." }, 409);
  const o = leggiOpzione(d, p.scadenza, oggi);
  if (o.errore) return json({ errore: o.errore }, 400);
  const { results: gia } = await db.prepare(`SELECT id, giorno, ora, luogo FROM proposte_opzioni WHERE proposta = ?1`).bind(id).all();
  const doppia = gia.find((x) => stessaOpzione(x, o));
  if (doppia) return json({ errore: "Questa data con questo luogo c'è già: votala nell'elenco.", opzione: doppia.id }, 409);
  if (gia.length >= MAX_OPZIONI) return json({ errore: "Ci sono già tante date: vota una di quelle." }, 409);
  const { n } = await db.prepare(`SELECT COUNT(*) AS n FROM proposte_opzioni WHERE rete = ?1`).bind(rete).first();
  if (n >= OPZIONI_PER_RETE) return json({ errore: "Hai già aggiunto diverse date oggi: riprova domani." }, 429);
  const nuova = await inserisciOpzione(db, id, o, chi, rete);
  return json({ ok: true, opzione: nuova, persone: await contaPersone(db, id) });
}

// nuova data, già votata da chi la propone (se la propone, ci sarebbe)
async function inserisciOpzione(db, proposta, o, chi, rete) {
  const ora = new Date().toISOString();
  const { id } = await db.prepare(
    `INSERT INTO proposte_opzioni (proposta, giorno, ora, luogo, creato, autore, rete) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id`)
    .bind(proposta, o.giorno, o.ora, o.luogo, ora, chi, rete).first();
  await db.prepare(`INSERT OR IGNORE INTO proposte_opzioni_voti (opzione, chi, creato, rete) VALUES (?1, ?2, ?3, ?4)`).bind(id, chi, ora, rete).run();
  return { id, giorno: o.giorno, ora: o.ora, luogo: o.luogo, voti: 1, votata: true, mia: true };
}

async function votaOpzione(db, d, chi, rete) {
  const opzione = Number(d.opzione);
  if (!Number.isInteger(opzione) || opzione <= 0) return json({ errore: "Richiesta non valida." }, 400);
  const p = await db.prepare(
    `SELECT p.id, p.stato, p.tipo, p.scadenza FROM proposte_opzioni o JOIN proposte p ON p.id = o.proposta WHERE o.id = ?1`)
    .bind(opzione).first();
  if (!siVota(p, giornoRoma())) return json({ errore: "Qui non si vota più: ricarica la pagina." }, 409);
  const voto = d.voto === true;
  if (voto) {
    const gia = await db.prepare(`SELECT 1 AS si FROM proposte_opzioni_voti WHERE opzione = ?1 AND chi = ?2`).bind(opzione, chi).first();
    if (!gia) {
      const { n } = await db.prepare(`SELECT COUNT(*) AS n FROM proposte_opzioni_voti WHERE rete = ?1`).bind(rete).first();
      if (n >= VOTI_PER_RETE) return json({ errore: "Troppi voti da questa rete oggi: riprova domani." }, 429);
      await db.prepare(`INSERT OR IGNORE INTO proposte_opzioni_voti (opzione, chi, creato, rete) VALUES (?1, ?2, ?3, ?4)`)
        .bind(opzione, chi, new Date().toISOString(), rete).run();
    }
  } else {
    await db.prepare(`DELETE FROM proposte_opzioni_voti WHERE opzione = ?1 AND chi = ?2`).bind(opzione, chi).run();
  }
  const { n: voti } = await db.prepare(`SELECT COUNT(*) AS n FROM proposte_opzioni_voti WHERE opzione = ?1`).bind(opzione).first();
  return json({ ok: true, opzione, voti, votata: voto, persone: await contaPersone(db, p.id) });
}

async function proponi(env, request, waitUntil, d, chi, rete, ip) {
  const db = env.VISITE;
  if (!(await antibotOk(env, d.turnstile, ip)))
    return json({ errore: "Verifica anti-spam non riuscita, ricarica la pagina e riprova." }, 400);
  const tipo = d.tipo === "clandestino" ? "clandestino" : "idea";
  const clandestino = tipo === "clandestino";
  const titolo = pulisci(riga(d.titolo), MAX_TITOLO);
  const testo = pulisci((typeof d.testo === "string" ? d.testo : "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n"), MAX_TESTO);
  const nome = pulisci(riga(d.nome), MAX_NOME);
  if (titolo.length < MIN_TITOLO)
    return json({ errore: clandestino ? "Dai un nome alla serata (almeno 5 lettere)." : "Scrivi la tua idea in poche parole (almeno 5 lettere)." }, 400);

  let citta = "", scadenza = "";
  const opzioni = [];
  if (clandestino) {
    const oggi = giornoRoma();
    citta = pulisci(riga(d.citta), MAX_CITTA);
    if (citta.length < 2) return json({ errore: "Scrivi la città." }, 400);
    scadenza = typeof d.scadenza === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.scadenza) ? d.scadenza : "";
    if (!scadenza || scadenza < piuGiorni(oggi, SCADENZA_MIN) || scadenza > piuGiorni(oggi, SCADENZA_MAX))
      return json({ errore: `Scegli l'ultimo giorno per votare: da ${dataBreve(piuGiorni(oggi, SCADENZA_MIN))} a ${dataBreve(piuGiorni(oggi, SCADENZA_MAX))}.` }, 400);
    if (!Array.isArray(d.opzioni) || !d.opzioni.length) return json({ errore: "Proponi almeno una data con il luogo." }, 400);
    for (const x of d.opzioni.slice(0, OPZIONI_INIZIALI)) {
      const o = leggiOpzione(x, scadenza, oggi);
      if (o.errore) return json({ errore: o.errore }, 400);
      if (!opzioni.some((y) => stessaOpzione(y, o))) opzioni.push(o);
    }
  }

  const { n: mie } = await db.prepare(`SELECT COUNT(*) AS n FROM proposte WHERE rete = ?1`).bind(rete).first();
  if (mie >= PROPOSTE_PER_RETE) return json({ errore: "Hai già inviato diverse proposte oggi: riprova domani." }, 429);
  const { n: inAttesa } = await db.prepare(`SELECT COUNT(*) AS n FROM proposte WHERE stato = 'attesa'`).first();
  if (inAttesa >= MAX_IN_ATTESA) return json({ errore: "Ci sono già molte proposte da leggere: riprova tra qualche giorno." }, 429);
  // doppioni: la stessa idea ancora in gioco, o la stessa serata nella stessa città ancora da decidere
  const chiave = (r) => normaTitolo(r.titolo + (clandestino ? " " + r.citta : ""));
  const { results: altre } = await db.prepare(clandestino
    ? `SELECT id, titolo, citta FROM proposte WHERE tipo = 'clandestino' AND stato IN ('attesa', 'aperta')`
    : `SELECT id, titolo FROM proposte WHERE tipo = 'idea' AND stato NOT IN ('no', 'ritirata')`).all();
  const doppia = altre.find((r) => chiave(r) === chiave({ titolo, citta }));
  if (doppia) return json({ errore: clandestino ? "Questa serata c'è già: vota le sue date nell'elenco." : "Questa idea c'è già: votala nell'elenco.", id: doppia.id }, 409);

  const ora = new Date().toISOString();
  const { id } = await db.prepare(
    `INSERT INTO proposte (creato, stato, tipo, titolo, testo, nome, autore, rete, aggiornato, citta, scadenza)
     VALUES (?1, 'attesa', ?2, ?3, ?4, ?5, ?6, ?7, ?1, ?8, ?9) RETURNING id`)
    .bind(ora, tipo, titolo, testo, nome, chi, rete, citta, scadenza).first();
  // chi propone vota la sua idea, o le sue date (i voti contano dopo l'approvazione, quando le vedono anche gli altri)
  if (!clandestino)
    await db.prepare(`INSERT OR IGNORE INTO voti_proposte (proposta, chi, creato, rete) VALUES (?1, ?2, ?3, ?4)`).bind(id, chi, ora, rete).run();
  const nuove = [];
  for (const o of opzioni) nuove.push(await inserisciOpzione(db, id, o, chi, rete));
  const proposta = { id, tipo, titolo, testo, nome, citta, scadenza, opzioni: nuove };
  waitUntil(avvisa(env, new URL(request.url).origin, proposta)
    .then((esito) => db.prepare(`UPDATE proposte SET email = ?1 WHERE id = ?2`).bind(String(esito).slice(0, 500), id).run())
    .catch((e) => console.log("email proposta: " + e)));
  return json({
    ok: true,
    proposta: {
      id, tipo, titolo, testo, nome, stato: "attesa", risposta: "", creato: ora, voti: 1, votata: !clandestino, mia: true,
      ...(clandestino ? { citta, scadenza, scelta: 0, clandestino: 0, opzioni: nuove } : {}),
    },
  });
}

async function avvisa(env, origine, p) {
  const pagina = `${origine}/proposte-admin` + (env.STATS_KEY ? `?chiave=${encodeURIComponent(env.STATS_KEY)}` : "");
  const clandestino = p.tipo === "clandestino";
  const date = p.opzioni.map((o) => `${dataBreve(o.giorno)}${o.ora ? " alle " + o.ora : ""} · ${o.luogo}`);
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;font-size:15px;color:#111">
    <h2 style="margin:0 0 4px">${clandestino ? "🎷" : "💡"} ${esc(p.titolo)}</h2>
    <p style="margin:0 0 14px;color:#666">${clandestino ? `Proposta di clandestino a ${esc(p.citta)}, si vota fino a ${esc(dataBreve(p.scadenza))}` : "Nuova proposta dal sito"}${p.nome ? " · di " + esc(p.nome) : ""}. Non è visibile finché non la approvi.</p>
    ${p.testo ? `<p style="margin:0 0 14px;white-space:pre-line">${esc(p.testo)}</p>` : ""}
    ${date.length ? `<ul style="margin:0 0 14px;padding-left:20px">${date.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${clandestino ? `<p style="margin:0 0 14px;color:#666">Dopo l'ultimo giorno di voto la data più votata diventa da sola un clandestino pubblicato.</p>` : ""}
    <p style="margin:20px 0"><a href="${esc(pagina)}" style="background:#FFD400;color:#0E0E12;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:10px;display:inline-block">Approva o rifiuta</a></p>
  </div>`;
  const testo = `${clandestino ? `Proposta di clandestino a ${p.citta}, si vota fino a ${dataBreve(p.scadenza)}` : "Nuova proposta dal sito"}` +
    `${p.nome ? " (di " + p.nome + ")" : ""}\n\n${p.titolo}\n${p.testo ? "\n" + p.testo + "\n" : ""}` +
    `${date.length ? "\n" + date.map((x) => "- " + x).join("\n") + "\n" : ""}\nApprova o rifiuta: ${pagina}\n`;
  const oggetto = clandestino ? `🎷 Proposta di clandestino: ${p.titolo} (${p.citta})` : `💡 Proposta: ${p.titolo}`;
  return inviaEmail(env, prefissoProva(origine) + oggetto, html, testo);
}

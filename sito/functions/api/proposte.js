import { antibotOk } from "../../lib/antibot.js";
import { impronta, inviaEmail, prefissoProva } from "../../lib/bacheca.js";
import { pulisci, esc } from "../../lib/clandestini.js";
import { giornoRoma } from "../../lib/visite.js";
import { VISIBILI, VOTABILI, MAX_TITOLO, MAX_TESTO, MAX_NOME, MIN_TITOLO, MAX_OPZIONE, MIN_OPZIONE, preparaProposte, normaTitolo, elenco, contaVoti, aggiungiOpzione, elencoOpzioni, contaVotiOpzione, votaOpzione, ritiraVotoOpzione } from "../../lib/proposte.js";

// GET  /api/proposte?token=...  : proposte approvate (con i voti e opzioni) e, con il token, le proprie in attesa
// POST /api/proposte            : JSON con "azione"
//   proponi              { token, titolo, testo, nome, turnstile, sito_web }  -> nuova proposta in attesa + email
//   vota                 { token, id, voto: true|false }                      -> vota la proposta
//   ritira               { token, id }                                        -> chi l'ha scritta la toglie
//   aggiungi-opzione     { token, proposta, testo }                           -> aggiunge un'opzione a una proposta aperta
//   vota-opzione         { token, opzione, voto: true|false }                 -> vota un'opzione
//   ritira-voto-opzione  { token, opzione }                                   -> ritira il voto da un'opzione

const PROPOSTE_PER_RETE = 3;   // proposte nuove al giorno dalla stessa rete
const MAX_IN_ATTESA = 30;      // freno allo spam: proposte non ancora approvate in tutto
const VOTI_PER_RETE = 100;     // voti nuovi al giorno dalla stessa rete
const OPZIONI_PER_RETE = 20;   // opzioni nuove al giorno dalla stessa rete
const VOTI_OPZIONI_PER_RETE = 100; // voti su opzioni al giorno dalla stessa rete
const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
const tokenOk = (t) => typeof t === "string" && /^[A-Za-z0-9-]{20,100}$/.test(t);
const chiDi = (token) => impronta("proposte|" + token);
const pubblica = (r) => ({
  id: r.id, titolo: r.titolo, testo: r.testo, nome: r.nome, stato: r.stato, risposta: r.risposta,
  creato: r.creato, voti: r.voti, votata: r.votata, mia: r.mia,
});

export async function onRequestGet({ request, env }) {
  if (!env.VISITE) return json({ attivo: false, proposte: [] });
  const token = new URL(request.url).searchParams.get("token");
  await preparaProposte(env.VISITE);
  const chi = tokenOk(token) ? await chiDi(token) : "";
  const lista = await elenco(env.VISITE, chi ? [...VISIBILI, "attesa"] : VISIBILI, chi);
  const result = [];
  for (const r of lista) {
    if (r.stato === "attesa" && !r.mia) continue;
    const p = pubblica(r);
    p.opzioni = await elencoOpzioni(env.VISITE, r.id, chi);
    result.push(p);
  }
  return json({ attivo: true, proposte: result });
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
  if (d.azione === "aggiungi-opzione") return aggiungiOp(db, d, chi, rete, ip);
  if (d.azione === "vota-opzione" || d.azione === "ritira-voto-opzione") {
    const opzione = Number(d.opzione);
    if (!Number.isInteger(opzione) || opzione <= 0) return json({ errore: "Richiesta non valida." }, 400);
    if (d.azione === "vota-opzione") return votaOp(db, opzione, d.voto === true, chi, rete);
    if (d.azione === "ritira-voto-opzione") return ritiraVotoOp(db, opzione, chi);
  }
  const id = Number(d.id);
  if (!Number.isInteger(id) || id <= 0) return json({ errore: "Richiesta non valida." }, 400);
  if (d.azione === "vota") return vota(db, id, d.voto === true, chi, rete);
  if (d.azione === "ritira") {
    const r = await db.prepare(
      `UPDATE proposte SET stato = 'ritirata', aggiornato = ?3 WHERE id = ?1 AND autore = ?2 AND stato IN ('attesa', 'aperta')`)
      .bind(id, chi, new Date().toISOString()).run();
    return r.meta?.changes ? json({ ok: true }) : json({ errore: "Non puoi più ritirare questa proposta." }, 409);
  }
  return json({ errore: "Richiesta non valida." }, 400);
}

async function vota(db, id, voto, chi, rete) {
  const p = await db.prepare(`SELECT stato FROM proposte WHERE id = ?1`).bind(id).first();
  if (!p || !VOTABILI.includes(p.stato)) return json({ errore: "Questa proposta non si può più votare: ricarica la pagina." }, 409);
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

async function aggiungiOp(db, d, chi, rete, ip) {
  const proposta = Number(d.proposta);
  if (!Number.isInteger(proposta) || proposta <= 0) return json({ errore: "Richiesta non valida." }, 400);
  const p = await db.prepare(`SELECT stato FROM proposte WHERE id = ?1`).bind(proposta).first();
  if (!p || !VOTABILI.includes(p.stato)) return json({ errore: "Questa proposta non accetta più opzioni: ricarica la pagina." }, 409);
  const riga = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ") : "");
  const testo = pulisci(riga(d.testo), MAX_OPZIONE);
  if (testo.length < MIN_OPZIONE) return json({ errore: "Scrivi l'opzione in almeno " + MIN_OPZIONE + " lettere." }, 400);
  const { n: mie } = await db.prepare(`SELECT COUNT(*) AS n FROM opzioni_proposte WHERE rete = ?1`).bind(rete).first();
  if (mie >= OPZIONI_PER_RETE) return json({ errore: "Troppe opzioni aggiunte da questa rete oggi: riprova domani." }, 429);
  const ora = new Date().toISOString();
  const id = await aggiungiOpzione(db, proposta, testo, chi, rete, ora);
  return json({ ok: true, id, testo, creato: ora, voti: 0, votata: false, mia: true });
}

async function votaOp(db, id, voto, chi, rete) {
  const o = await db.prepare(`SELECT proposta FROM opzioni_proposte WHERE id = ?1`).bind(id).first();
  if (!o) return json({ errore: "Questa opzione non esiste: ricarica la pagina." }, 409);
  const p = await db.prepare(`SELECT stato FROM proposte WHERE id = ?1`).bind(o.proposta).first();
  if (!p || !VOTABILI.includes(p.stato)) return json({ errore: "Questa proposta non si può più votare: ricarica la pagina." }, 409);
  if (voto) {
    const gia = await db.prepare(`SELECT 1 AS si FROM voti_opzioni WHERE opzione = ?1 AND chi = ?2`).bind(id, chi).first();
    if (!gia) {
      const { n } = await db.prepare(`SELECT COUNT(*) AS n FROM voti_opzioni WHERE rete = ?1`).bind(rete).first();
      if (n >= VOTI_OPZIONI_PER_RETE) return json({ errore: "Troppi voti da questa rete oggi: riprova domani." }, 429);
      await votaOpzione(db, id, chi, new Date().toISOString(), rete);
    }
  } else {
    await ritiraVotoOpzione(db, id, chi);
  }
  return json({ ok: true, id, voti: await contaVotiOpzione(db, id), votata: voto });
}

async function ritiraVotoOp(db, id, chi) {
  const r = await ritiraVotoOpzione(db, id, chi);
  if (!r) return json({ errore: "Non hai votato questa opzione." }, 409);
  return json({ ok: true, id, voti: await contaVotiOpzione(db, id), votata: false });
}

async function proponi(env, request, waitUntil, d, chi, rete, ip) {
  const db = env.VISITE;
  if (!(await antibotOk(env, d.turnstile, ip)))
    return json({ errore: "Verifica anti-spam non riuscita, ricarica la pagina e riprova." }, 400);
  const riga = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ") : "");
  const titolo = pulisci(riga(d.titolo), MAX_TITOLO);
  const testo = pulisci((typeof d.testo === "string" ? d.testo : "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n"), MAX_TESTO);
  const nome = pulisci(riga(d.nome), MAX_NOME);
  if (titolo.length < MIN_TITOLO) return json({ errore: "Scrivi la tua idea in poche parole (almeno 5 lettere)." }, 400);

  const { n: mie } = await db.prepare(`SELECT COUNT(*) AS n FROM proposte WHERE rete = ?1`).bind(rete).first();
  if (mie >= PROPOSTE_PER_RETE) return json({ errore: "Hai già inviato diverse proposte oggi: riprova domani." }, 429);
  const { n: inAttesa } = await db.prepare(`SELECT COUNT(*) AS n FROM proposte WHERE stato = 'attesa'`).first();
  if (inAttesa >= MAX_IN_ATTESA) return json({ errore: "Ci sono già molte proposte da leggere: riprova tra qualche giorno." }, 429);
  const norma = normaTitolo(titolo);
  const { results: simili } = await db.prepare(`SELECT id, titolo, stato FROM proposte WHERE stato NOT IN ('no', 'ritirata')`).all();
  const doppia = simili.find((r) => normaTitolo(r.titolo) === norma);
  if (doppia) return json({ errore: "Questa idea c'è già: votala nell'elenco.", id: doppia.id }, 409);

  const ora = new Date().toISOString();
  const { id } = await db.prepare(
    `INSERT INTO proposte (creato, stato, titolo, testo, nome, autore, rete, aggiornato) VALUES (?1, 'attesa', ?2, ?3, ?4, ?5, ?6, ?1) RETURNING id`)
    .bind(ora, titolo, testo, nome, chi, rete).first();
  // chi propone vota la sua idea (il voto conta dopo l'approvazione, quando la vedono anche gli altri)
  await db.prepare(`INSERT OR IGNORE INTO voti_proposte (proposta, chi, creato, rete) VALUES (?1, ?2, ?3, ?4)`).bind(id, chi, ora, rete).run();
  waitUntil(avvisa(env, new URL(request.url).origin, { id, titolo, testo, nome })
    .then((esito) => db.prepare(`UPDATE proposte SET email = ?1 WHERE id = ?2`).bind(esito, id).run())
    .catch((e) => console.log("email proposta: " + e)));
  return json({ ok: true, proposta: { id, titolo, testo, nome, stato: "attesa", risposta: "", creato: ora, voti: 1, votata: true, mia: true } });
}

async function avvisa(env, origine, p) {
  const pagina = `${origine}/proposte-admin` + (env.STATS_KEY ? `?chiave=${encodeURIComponent(env.STATS_KEY)}` : "");
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;font-size:15px;color:#111">
    <h2 style="margin:0 0 4px">💡 ${esc(p.titolo)}</h2>
    <p style="margin:0 0 14px;color:#666">Nuova proposta dal sito${p.nome ? " · di " + esc(p.nome) : ""}. Non è visibile finché non la approvi.</p>
    ${p.testo ? `<p style="margin:0 0 14px;white-space:pre-line">${esc(p.testo)}</p>` : ""}
    <p style="margin:20px 0"><a href="${esc(pagina)}" style="background:#FFD400;color:#0E0E12;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:10px;display:inline-block">Approva o rifiuta</a></p>
  </div>`;
  const testo = `Nuova proposta dal sito${p.nome ? " (di " + p.nome + ")" : ""}\n\n${p.titolo}\n${p.testo ? "\n" + p.testo + "\n" : ""}\nApprova o rifiuta: ${pagina}\n`;
  return inviaEmail(env, prefissoProva(origine) + `💡 Proposta: ${p.titolo}`, html, testo);
}

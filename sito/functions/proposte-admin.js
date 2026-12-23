import { esc, uguali, pulisci } from "../lib/clandestini.js";
import { giornoRoma } from "../lib/visite.js";
import { STATI, SCADENZA_MAX, preparaProposte, elenco, decidiClandestini, dataBreve, piuGiorni } from "../lib/proposte.js";

// GET  /proposte-admin?chiave=... : pagina nascosta con le proposte dei visitatori (pagina /proposte).
// POST /proposte-admin            : Approva / Rifiuta / In programma / Fatta / Riapri / Elimina e risposta pubblica;
//                                   per i clandestini anche "Decidi ora" e il cambio dell'ultimo giorno di voto.
// Stessa chiave delle statistiche (secret STATS_KEY); senza la chiave giusta risponde 404.

const nonTrovata = () => new Response("Not found", { status: 404 });
// azione -> [nuovo stato, stati da cui si può partire, solo per questo tipo]
const AZIONI = {
  approva: ["aperta", ["attesa"]],
  rifiuta: ["no", ["attesa", "aperta", "programma"]],
  programma: ["programma", ["aperta", "fatta"], "idea"],
  fatta: ["fatta", ["aperta", "programma"], "idea"],
  riapri: ["aperta", ["programma", "fatta", "no", "ritirata"]],
};
// un clandestino fatto è già pubblicato: non si riapre (si toglie da /clandestini-admin)
const RIAPRI_CLANDESTINO = ["no", "ritirata"];

export async function onRequestPost({ request, env }) {
  const f = await request.formData();
  const chiave = String(f.get("chiave") || "");
  if (!env.STATS_KEY || !uguali(chiave, env.STATS_KEY) || !env.VISITE) return nonTrovata();
  const azione = String(f.get("azione") || ""), id = Number(f.get("id"));
  const db = env.VISITE;
  await preparaProposte(db);
  const ora = new Date().toISOString();
  const p = id ? await db.prepare(`SELECT tipo, stato FROM proposte WHERE id = ?1`).bind(id).first() : null;
  if (p && Object.hasOwn(AZIONI, azione) && (!AZIONI[azione][2] || AZIONI[azione][2] === p.tipo)) {
    const [stato, da] = AZIONI[azione];
    const partenze = p.tipo === "clandestino" && azione === "riapri" ? RIAPRI_CLANDESTINO : da;
    await db.prepare(`UPDATE proposte SET stato = ?1, aggiornato = ?2 WHERE id = ?3 AND stato IN (${partenze.map((s) => `'${s}'`).join(", ")})`)
      .bind(stato, ora, id).run();
  } else if (p && azione === "risposta") {
    await db.prepare(`UPDATE proposte SET risposta = ?1, aggiornato = ?2 WHERE id = ?3`)
      .bind(pulisci(String(f.get("risposta") || "").replace(/\r/g, ""), 500), ora, id).run();
  } else if (p && p.tipo === "clandestino" && azione === "scadenza") {
    const g = String(f.get("scadenza") || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(g) && g >= giornoRoma() && g <= piuGiorni(giornoRoma(), SCADENZA_MAX))
      await db.prepare(`UPDATE proposte SET scadenza = ?1, aggiornato = ?2 WHERE id = ?3`).bind(g, ora, id).run();
  } else if (p && p.tipo === "clandestino" && azione === "decidi") {
    await decidiClandestini(env, new URL(request.url).origin, id);
  } else if (p && azione === "elimina") {
    await db.batch([
      db.prepare(`DELETE FROM proposte_opzioni_voti WHERE opzione IN (SELECT id FROM proposte_opzioni WHERE proposta = ?1)`).bind(id),
      db.prepare(`DELETE FROM proposte_opzioni WHERE proposta = ?1`).bind(id),
      db.prepare(`DELETE FROM voti_proposte WHERE proposta = ?1`).bind(id),
      db.prepare(`DELETE FROM proposte WHERE id = ?1`).bind(id),
    ]);
  }
  return Response.redirect(new URL("/proposte-admin?chiave=" + encodeURIComponent(chiave) + (id ? "#p" + id : ""), request.url).href, 303);
}

export async function onRequestGet({ request, env }) {
  const chiave = new URL(request.url).searchParams.get("chiave") || "";
  if (!env.STATS_KEY || !uguali(chiave, env.STATS_KEY)) return nonTrovata();
  const k = encodeURIComponent(chiave);

  let corpo;
  if (!env.VISITE) {
    corpo = `<p class="vuoto">Database non collegato: manca il binding D1 <b>VISITE</b> nel progetto Pages (anche nell'ambiente Preview).</p>`;
  } else {
    await preparaProposte(env.VISITE);
    try { await decidiClandestini(env, new URL(request.url).origin); } catch (e) { console.log("clandestini non decisi: " + e); }
    const oggi = giornoRoma();
    const tutte = await elenco(env.VISITE, Object.keys(STATI));
    const nascosti = (r) => `<input type="hidden" name="chiave" value="${esc(chiave)}"><input type="hidden" name="id" value="${r.id}">`;
    const pulsante = (r, azione, testo, cls = "", conferma = "") =>
      `<form method="post"${conferma ? ` onsubmit="return confirm('${conferma}')"` : ""}>${nascosti(r)}` +
      `<button name="azione" value="${azione}" class="${cls}">${testo}</button></form>`;
    const bottoniIdea = {
      attesa: (r) => pulsante(r, "approva", "✓ Approva", "si") + pulsante(r, "rifiuta", "✕ Rifiuta"),
      aperta: (r) => pulsante(r, "programma", "In programma", "si") + pulsante(r, "fatta", "✓ Fatta") + pulsante(r, "rifiuta", "Togli"),
      programma: (r) => pulsante(r, "fatta", "✓ Fatta", "si") + pulsante(r, "riapri", "Riapri") + pulsante(r, "rifiuta", "Togli"),
      fatta: (r) => pulsante(r, "programma", "Torna in programma") + pulsante(r, "riapri", "Riapri"),
      no: (r) => pulsante(r, "riapri", "Rimetti tra le aperte"),
      ritirata: (r) => pulsante(r, "riapri", "Rimetti tra le aperte"),
    };
    const bottoniClandestino = {
      attesa: (r) => pulsante(r, "approva", "✓ Approva", "si") + pulsante(r, "rifiuta", "✕ Rifiuta"),
      aperta: (r) => pulsante(r, "decidi", "🎷 Decidi ora", "si", "La data più votata diventa subito un clandestino pubblicato. Continuare?") +
        pulsante(r, "rifiuta", "Togli"),
      no: (r) => pulsante(r, "riapri", "Rimetti tra le aperte"),
      ritirata: (r) => pulsante(r, "riapri", "Rimetti tra le aperte"),
    };
    const dataOra = (o) => esc(dataBreve(o.giorno) + (o.ora ? ", " + o.ora : ""));
    const clandestino = (r) => {
      const date = r.opzioni.length
        ? `<ul class="date">${[...r.opzioni].sort((a, b) => b.voti - a.voti || a.giorno.localeCompare(b.giorno)).map((o) =>
          `<li${o.id === r.scelta ? ' class="scelta"' : ""}><b>▲ ${o.voti}</b> ${dataOra(o)} · ${esc(o.luogo)}${o.id === r.scelta ? " ✓" : ""}</li>`).join("")}</ul>`
        : `<p class="m">Nessuna data.</p>`;
      const passata = r.scadenza < oggi && ["attesa", "aperta"].includes(r.stato);
      const scadenza = ["fatta"].includes(r.stato) ? "" :
        `<form method="post" class="scadenza">${nascosti(r)}<label>Si vota fino a <input type="date" name="scadenza" value="${esc(r.scadenza)}" min="${oggi}"></label>
          <button name="azione" value="scadenza">Cambia</button></form>
          ${passata ? `<p class="avviso">⚠ L'ultimo giorno di voto è passato: se la approvi così, si decide subito. Sposta la data per lasciare tempo ai voti.</p>` : ""}`;
      const pubblicato = r.clandestino
        ? `<p class="m">Pubblicato tra i Clandestini · <a href="/clandestini-admin?chiave=${k}">gestisci</a></p>` : "";
      return `<div class="m">📍 ${esc(r.citta)} · si vota fino a ${esc(dataBreve(r.scadenza))} · ${r.voti} person${r.voti === 1 ? "a" : "e"}</div>${date}${scadenza}${pubblicato}`;
    };
    const scheda = (r) => {
      const clan = r.tipo === "clandestino";
      return `<article id="p${r.id}">
      <div class="quando">${clan ? "🎷 Clandestino · " : ""}${esc(STATI[r.stato] || r.stato)}${clan ? "" : ` · ▲ ${r.voti} vot${r.voti === 1 ? "o" : "i"}`}</div>
      <h3>${esc(r.titolo)}</h3>
      ${r.testo ? `<div class="m testo">${esc(r.testo)}</div>` : ""}
      ${clan ? clandestino(r) : ""}
      <div class="m piccolo">${r.nome ? "di " + esc(r.nome) + " · " : ""}inviata il ${esc(new Date(r.creato).toLocaleString("it-IT", { timeZone: "Europe/Rome" }))}
        ${r.email ? " · ✉️ " + esc(r.email) : ""}</div>
      <form method="post" class="risposta">${nascosti(r)}
        <textarea name="risposta" maxlength="500" rows="2" placeholder="Risposta pubblica (facoltativa): si vede sotto la proposta">${esc(r.risposta)}</textarea>
        <button name="azione" value="risposta">Salva risposta</button></form>
      <div class="azioni">${((clan ? bottoniClandestino : bottoniIdea)[r.stato] || (() => ""))(r)}${pulsante(r, "elimina", "🗑 Elimina", "no",
        clan ? "Eliminare per sempre questa proposta, le sue date e i voti? Un clandestino già pubblicato resta tra i Clandestini." : "Eliminare per sempre questa proposta e i suoi voti?")}</div>
    </article>`;
    };
    const gruppo = (titolo, stati, vuoto) => {
      const righe = tutte.filter((r) => stati.includes(r.stato));
      return `<section><h2>${titolo} <span class="n">${righe.length}</span></h2>${righe.length ? righe.map(scheda).join("") : `<p class="vuoto">${vuoto}</p>`}</section>`;
    };
    corpo = gruppo("Da approvare", ["attesa"], "Nessuna proposta in attesa.") +
      gruppo("Aperte, le più votate in alto", ["aperta"], "Nessuna.") +
      gruppo("In programma", ["programma"], "Nessuna.") +
      gruppo("Fatte", ["fatta"], "Nessuna.") +
      gruppo("Rifiutate o ritirate", ["no", "ritirata"], "Nessuna.");
  }

  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Proposte siBalla</title><link rel="icon" href="/logo-app.svg">
<style>
:root{--bg:#0E0E12;--surface:#1B1B22;--surface-2:#26262F;--accent:#FFD400;--muted:#9A9AA8;--text:#F2F2F5}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:24px 16px 48px}h1{margin:0 0 4px;font-size:24px}h1 span{color:var(--accent)}
.sub{color:var(--muted);margin:0 0 16px;font-size:13px}a{color:var(--accent)}
section{margin:20px 0}h2{font-size:15px;margin:0 0 8px;color:var(--accent)}h2 .n{color:var(--muted);font-weight:400}
article{background:var(--surface);border-radius:14px;padding:12px 14px;margin:10px 0;overflow-wrap:anywhere}h3{margin:2px 0 4px;font-size:16px}
.quando{color:var(--accent);font-weight:600;font-size:13px}.m{color:var(--muted);font-size:13px;margin-top:3px}.testo{white-space:pre-line;color:var(--text)}
.piccolo{font-size:12px}.vuoto{color:var(--muted)}
.date{margin:8px 0;padding-left:18px;font-size:14px}.date b{color:var(--accent);font-variant-numeric:tabular-nums}.date .scelta{font-weight:700}
.scadenza{display:flex;gap:8px;align-items:center;margin-top:8px;font-size:13px;color:var(--muted)}
.avviso{color:#FFB347;font-size:13px;margin:6px 0 0}
.azioni{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}form{margin:0}
.risposta{display:flex;gap:8px;align-items:flex-start;margin-top:10px}
textarea,input[type=date]{font:inherit;font-size:14px;color:var(--text);background:var(--bg);border:1px solid rgba(255,255,255,.14);border-radius:9px;padding:6px 10px}
textarea{flex:1;resize:vertical}input[type=date]{color-scheme:dark}
button{font:inherit;font-weight:600;padding:6px 14px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:var(--surface-2);color:var(--text);cursor:pointer}
button.si{background:var(--accent);border-color:var(--accent);color:var(--bg)}
button.no{color:#FF6B6B;border-color:rgba(255,107,107,.4)}
</style></head><body><main>
<h1>Proposte <span>siBalla</span></h1>
<p class="sub">Idee e clandestini proposti dai visitatori. Quelli approvati compaiono subito nella pagina <a href="/proposte">Proposte</a>, dove si votano.
I clandestini si decidono da soli il giorno dopo l'ultimo giorno di voto.
· <a href="/clandestini-admin?chiave=${k}">Clandestini</a>
· <a href="/bacheca-admin?chiave=${k}">Bacheca</a>
· <a href="/segnalazioni-admin?chiave=${k}">Segnalazioni</a>
· <a href="/statistiche?chiave=${k}">Statistiche delle visite</a></p>
${corpo}
</main></body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" },
  });
}

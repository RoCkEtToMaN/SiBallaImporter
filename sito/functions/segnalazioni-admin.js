import { esc, uguali } from "../lib/clandestini.js";
import { MOTIVI, SHEET, preparaSegnalazioni, eventiPubblicati, sistemata } from "../lib/segnalazioni.js";
import { giornoRoma } from "../lib/visite.js";

// GET  /segnalazioni-admin?chiave=... : pagina nascosta con le segnalazioni dei visitatori ("Qualcosa non va?").
// POST /segnalazioni-admin            : pulsanti Fatta / Riapri / Elimina (modulo con chiave, id e azione).
// Stessa chiave delle statistiche (secret STATS_KEY); senza la chiave giusta risponde 404.
// Quando la riga viene corretta nello Sheet la segnalazione passa da sola tra quelle sistemate.

const nonTrovata = () => new Response("Not found", { status: 404 });

export async function onRequestPost({ request, env }) {
  const f = await request.formData();
  const chiave = String(f.get("chiave") || "");
  if (!env.STATS_KEY || !uguali(chiave, env.STATS_KEY) || !env.VISITE) return nonTrovata();
  const azione = f.get("azione"), id = Number(f.get("id"));
  await preparaSegnalazioni(env.VISITE);
  if (id && (azione === "fatta" || azione === "riapri"))
    await env.VISITE.prepare(`UPDATE segnalazioni_eventi SET fatta = ?1 WHERE id = ?2`).bind(azione === "fatta" ? 1 : 0, id).run();
  else if (id && azione === "elimina")
    await env.VISITE.prepare(`DELETE FROM segnalazioni_eventi WHERE id = ?1`).bind(id).run();
  return Response.redirect(new URL("/segnalazioni-admin?chiave=" + encodeURIComponent(chiave), request.url).href, 303);
}

export async function onRequestGet({ request, env }) {
  const chiave = new URL(request.url).searchParams.get("chiave") || "";
  if (!env.STATS_KEY || !uguali(chiave, env.STATS_KEY)) return nonTrovata();

  let corpo;
  if (!env.VISITE) {
    corpo = `<p class="vuoto">Database non collegato: manca il binding D1 <b>VISITE</b> nel progetto Pages (anche nell'ambiente Preview).</p>`;
  } else {
    await preparaSegnalazioni(env.VISITE);
    const { results } = await env.VISITE.prepare(
      `SELECT * FROM segnalazioni_eventi WHERE giorno >= ?1 ORDER BY giorno, id LIMIT 300`).bind(giornoRoma(new Date(Date.now() - 10 * 86400000))).all();
    // anche gli ultimi giorni: un festival segnalato può essere ancora in corso (se è finito risulta sistemato)
    const fogli = results.length ? await eventiPubblicati(env, request) : null;
    const dataIt = (g) => new Date(g + "T12:00:00Z").toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
    const pulsante = (r, azione, testo, cls = "") =>
      `<form method="post"><input type="hidden" name="chiave" value="${esc(chiave)}"><input type="hidden" name="id" value="${r.id}">` +
      `<button name="azione" value="${azione}" class="${cls}">${testo}</button></form>`;
    const scheda = (r) => `<article>
      <div class="motivo">⚑ ${esc(MOTIVI[r.motivo]?.nome || r.motivo)}</div>
      <h3>${esc(r.nome)}</h3>
      <div>${esc(dataIt(r.giorno))} · ${esc(r.luogo)} · scheda ${esc(r.foglio)}</div>
      ${r.dettagli ? `<div class="m">Dettagli: ${esc(r.dettagli)}</div>` : ""}
      ${r.contatto ? `<div class="m">Contatto (privato): ${esc(r.contatto)}</div>` : ""}
      ${r.chiusa ? "" : `<div class="fare">${esc(MOTIVI[r.motivo]?.cosa || "")}</div>`}
      <div class="m piccolo">Segnalato il ${esc(new Date(r.creato).toLocaleString("it-IT", { timeZone: "Europe/Rome" }))}${r.daSola ? " · corretto nello Sheet" : ""}</div>
      <div class="azioni">${r.fatta ? pulsante(r, "riapri", "Riapri") : r.daSola ? "" : pulsante(r, "fatta", "✓ Fatta", "si")}${pulsante(r, "elimina", "🗑 Elimina", "no")}</div>
    </article>`;
    const gruppo = (titolo, righe, vuoto) =>
      `<section><h2>${titolo} <span class="n">${righe.length}</span></h2>${righe.length ? righe.map(scheda).join("") : `<p class="vuoto">${vuoto}</p>`}</section>`;
    const righe = results.map((r) => {
      const daSola = !r.fatta && sistemata(fogli, r);
      return { ...r, daSola, chiusa: !!r.fatta || daSola };
    });
    corpo = gruppo("Da controllare", righe.filter((r) => !r.chiusa), "Nessuna segnalazione da controllare.") +
      gruppo("Sistemate", righe.filter((r) => r.chiusa), "Nessuna.");
  }

  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Segnalazioni siBalla</title><link rel="icon" href="/logo-app.svg">
<style>
:root{--bg:#0E0E12;--surface:#1B1B22;--surface-2:#26262F;--accent:#FFD400;--muted:#9A9AA8;--text:#F2F2F5}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:24px 16px 48px}h1{margin:0 0 4px;font-size:24px}h1 span{color:var(--accent)}
.sub{color:var(--muted);margin:0 0 16px;font-size:13px}a{color:var(--accent)}
section{margin:20px 0}h2{font-size:15px;margin:0 0 8px;color:var(--accent)}h2 .n{color:var(--muted);font-weight:400}
article{background:var(--surface);border-radius:14px;padding:12px 14px;margin:10px 0;overflow-wrap:anywhere}h3{margin:2px 0 4px;font-size:16px}
.motivo{color:#FF9F43;font-weight:600;font-size:13px}.m{color:var(--muted);font-size:13px;margin-top:3px}.piccolo{font-size:12px}.vuoto{color:var(--muted)}
.fare{margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--surface-2);font-size:14px}
.azioni{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}form{margin:0}
button{font:inherit;font-weight:600;padding:6px 14px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:var(--surface-2);color:var(--text);cursor:pointer}
button.si{background:var(--accent);border-color:var(--accent);color:var(--bg)}
button.no{color:#FF6B6B;border-color:rgba(255,107,107,.4)}
</style></head><body><main>
<h1>Segnalazioni <span>siBalla</span></h1>
<p class="sub">Cosa non va secondo i visitatori. Si corregge nello <a href="${SHEET}" target="_blank" rel="noopener">Sheet</a>: poi la segnalazione passa da sola tra quelle sistemate.
· <a href="/proposte-admin?chiave=${encodeURIComponent(chiave)}">Proposte</a>
· <a href="/statistiche?chiave=${encodeURIComponent(chiave)}">Statistiche delle visite</a></p>
${corpo}
</main></body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}

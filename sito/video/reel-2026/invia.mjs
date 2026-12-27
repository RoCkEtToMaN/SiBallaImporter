// node invia.mjs          -> prova: Mailjet controlla l'email ma NON la spedisce (SandboxMode)
// node invia.mjs --invia  -> spedisce reel, copertina e storie all'indirizzo delle email dell'importatore (appsettings.json, Email:Recipients)
// Chiavi Mailjet dai segreti locali del progetto (dotnet user-secrets) o da MAILJET_API_KEY / MAILJET_API_SECRET.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const qui = (p) => fileURLToPath(new URL(p, import.meta.url));
const vera = process.argv.includes("--invia");
const file = (process.env.APPDATA || "") + "/Microsoft/UserSecrets/siballa-importingdata/secrets.json";
const segreti = existsSync(file) ? JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) : {};
const chiave = process.env.MAILJET_API_KEY || segreti["Email:MailjetApiKey"], segreto = process.env.MAILJET_API_SECRET || segreti["Email:MailjetApiSecret"];
const a = readFileSync(qui("../../../SiBallaImportingData/appsettings.json"), "utf8").match(/"Recipients": *"([^"]+)"/)?.[1].split(";").map((x) => x.trim()).filter(Boolean);
if (!chiave || !segreto || !a?.length) throw new Error("Mancano le chiavi Mailjet o il destinatario");
const d = JSON.parse(readFileSync(qui("dati-reel.json"), "utf8"));
const ALLEGATI = [["reel-2026.mp4", "1-reel-2026.mp4", "video/mp4"], ["reel-2026-copertina.jpg", "1-reel-2026-copertina.jpg", "image/jpeg"], ["storia-2026.png", "2-storia-2026.png", "image/png"],
  ...[1, 2, 3, 4, 5, 6].map((i) => [`storia-1.4.0.0-${i}.png`, `3-novita-${i}.png`, "image/png"])];
const html = `<div style="font-family:system-ui,Segoe UI,sans-serif;font-size:15px;color:#111"><h2>siBalla: reel e storie per Instagram</h2>
<p>Numeri aggiornati al ${d.aggiornato.slice(8, 10)}/${d.aggiornato.slice(5, 7)}: <b>${(d.serate + d.workshop).toLocaleString("it-IT", { useGrouping: "always" })}</b> occasioni per ballare in <b>${d.citta}</b> città.</p>
<p><b>Da pubblicare il 31, in quest'ordine:</b></p><ol><li>il reel, con la sua copertina (è senza audio: scegli la musica su Instagram)</li>
<li>la storia "2026 in numeri", con l'adesivo link a siballa.pages.dev/2026</li><li>le sei storie delle novità, da 1 a 6, con il link a siballa.pages.dev</li></ol>
<p>Le novità si vedono sul sito dal 31 dicembre: non pubblicare prima le storie 3.</p></div>`;
const r = await fetch("https://api.mailjet.com/v3.1/send", {
  method: "POST", signal: AbortSignal.timeout(90000),
  headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(chiave + ":" + segreto).toString("base64") },
  body: JSON.stringify({ SandboxMode: !vera, Messages: [{
    From: { Email: "siballanewsletter@gmail.com", Name: "siBalla" }, To: a.map((Email) => ({ Email })),
    Subject: "siBalla: reel e storie per Instagram, da pubblicare il 31", HTMLPart: html,
    Attachments: ALLEGATI.map(([f, Filename, ContentType]) => ({ ContentType, Filename, Base64Content: readFileSync(qui("../social/" + f)).toString("base64") })),
  }] }),
});
const esito = await r.json().catch(() => ({}));
console.log(vera ? "INVIO" : "PROVA (non spedita)", r.status, esito.Messages?.map((m) => m.Status + " " + JSON.stringify(m.Errors || "")).join() || JSON.stringify(esito).slice(0, 300));
if (!r.ok || esito.Messages?.some((m) => m.Status !== "success")) process.exitCode = 1;

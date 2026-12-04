const giorno = 86400000;
export const vuoto = () => ({ azzerato: 0, voci: {} });
// scuola/stile/citta/regione/giorno/foglio/serie: seguiti o abitudini; evento: salvato; zona: "citta|km" (una sola seguita)
export const TIPI = ["scuola", "stile", "citta", "regione", "giorno", "foglio", "serie", "evento", "zona"];
const chiaveValida = new RegExp("^(" + TIPI.join("|") + ")\\|.{1,220}$", "u");

// Ogni voce: seguito (scelta esplicita), data (ultima scelta esplicita), visite (abitudine: una per visita al sito).
// Una scelta esplicita cancella le visite precedenti: "Non seguire" o "Dimentica" azzerano anche l'abitudine,
// che torna solo se l'utente continua a usare quel filtro.
export function unisci(a, b, ora = Date.now()) {
  const azzerato = Math.max(a.azzerato || 0, b.azzerato || 0);
  const voci = {};
  for (const k of new Set([...Object.keys(a.voci), ...Object.keys(b.voci)])) {
    if (!chiaveValida.test(k)) continue;
    const x = a.voci[k] || {}, y = b.voci[k] || {};
    const scelta = x.data > y.data || !y.data ? x : y;
    const data = scelta.data > azzerato ? scelta.data : 0;
    const visite = [...new Set([...(x.visite || []), ...(y.visite || [])])]
      .filter(t => t > azzerato && t > data && t > ora - 90 * giorno).sort((x, y) => y - x).slice(0, 5);
    if (data || visite.length) voci[k] = { seguito: !!data && scelta.seguito === true, data, visite };
  }
  return { azzerato, voci: Object.fromEntries(Object.entries(voci)
    .sort(([, x], [, y]) => Math.max(y.data, y.visite[0] || 0) - Math.max(x.data, x.visite[0] || 0)).slice(0, 150)) };
}

export function valida(d, ora = Date.now()) {
  const tempo = t => Number.isSafeInteger(t) && t >= 0 && t <= ora + 300000;
  return d && tempo(d.azzerato) && d.voci && !Array.isArray(d.voci) && typeof d.voci === "object" &&
    Object.keys(d.voci).length <= 150 && Object.entries(d.voci).every(([k, v]) =>
      chiaveValida.test(k) && v && typeof v.seguito === "boolean" && tempo(v.data) &&
      Array.isArray(v.visite) && v.visite.length <= 5 && v.visite.every(tempo));
}

// seguito = 10 punti; abitudine = almeno 2 visite negli ultimi 90 giorni (1 punto le ultime 30, 0,5 le altre)
export function punteggio(voce, ora = Date.now()) {
  if (!voce) return 0;
  if (voce.seguito) return 10;
  const recenti = voce.visite.filter(t => t > ora - 90 * giorno);
  return recenti.length >= 2 ? recenti.reduce((somma, t) => somma + (t > ora - 30 * giorno ? 1 : 0.5), 0) : 0;
}

export const abitudine = (voce, ora = Date.now()) => !!voce && !voce.seguito && punteggio(voce, ora) > 0;

// chiave della serie: titolo senza date, mesi, numeri ed edizioni + città ("Swing Night di Marzo" = "Swing Night")
const MESI = "gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|" +
  "gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic|january|february|march|april|may|june|july|august|" +
  "september|october|november|december|jan|jun|jul|aug|sep|sept|oct|dec";
const RUMORE = new RegExp("\\b(" + MESI + "|edizione|edition|ed|vol|n|nr|num|st|nd|rd|th)\\b|\\d+", "gu");
export function titoloSerie(nome, citta) {
  const t = String(nome || "").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it")
    .replace(/[^\p{L}\p{N}]+|[ªº]/gu, " ").replace(RUMORE, " ").replace(/\s+/g, " ").trim();
  return t ? (t + "|" + String(citta || "").trim().toLocaleLowerCase("it")).slice(0, 220) : "";
}

// "Nuovi dalla tua ultima visita": il browser ricorda quali eventi c'erano (solo qui, in localStorage: al sito non arriva niente)
// e alla visita dopo segna quelli aggiunti nel frattempo. Alla prima visita, o dopo più di due mesi, non c'è niente di nuovo.
// Test: node --test sito/tests/nuovi.test.mjs
const DOVE = "siballa-nuovi";
const ORA = 3600000, PAUSA = 6 * ORA, ASSENZA = 60 * 24 * ORA;

const due = n => String(n).padStart(2, "0");
const giorno = d => d.getFullYear() + due(d.getMonth() + 1) + due(d.getDate());

// giorno + impronta del nome. Senza il luogo: la città viene spesso corretta dopo, e l'evento sembrerebbe nuovo
export function chiaveEvento(inizio, nome) {
  const testo = String(nome || "").normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  let h = 5381;
  for (let i = 0; i < testo.length; i++) h = (h * 33 + testo.charCodeAt(i)) >>> 0;
  return giorno(inizio) + h.toString(36);
}

// visti = eventi visti finora; prima = quelli visti fino alla visita precedente (null = niente da confrontare); da = quando è stata
function valido(s) {
  return s && Array.isArray(s.visti) && Number.isFinite(s.ultima) && (s.prima === null || Array.isArray(s.prima)) ? s : null;
}

export function apriVisita(salvato, adesso) {
  const s = valido(salvato);
  if (!s || adesso - s.ultima > ASSENZA || s.ultima > adesso + 24 * ORA) return { visti: [], prima: null, da: null, ultima: adesso };
  // pagina ricaricata dopo poco: è ancora la stessa visita, i nuovi restano nuovi
  if (adesso - s.ultima < PAUSA) return { ...s, ultima: adesso };
  return { visti: s.visti, prima: s.visti, da: s.ultima, ultima: adesso };
}

export function nuovi(memoria, orologio = () => new Date()) {
  const inizio = orologio(), oggi = giorno(inizio);
  let salvato = null;
  try { salvato = JSON.parse(memoria().getItem(DOVE)); } catch { /* memoria vuota o bloccata: come la prima visita */ }
  const stato = apriVisita(salvato, +inizio);
  const prima = stato.prima && new Set(stato.prima);
  const futuro = k => k.slice(0, 8) >= oggi;
  return {
    // da chiamare con tutti gli eventi (date già lette) a ogni caricamento
    registra(eventi) {
      const visti = new Set(stato.visti);
      eventi.forEach(ev => { if (ev._inizio) visti.add(chiaveEvento(ev._inizio, ev._nome)); });
      stato.visti = [...visti].filter(futuro);
      if (stato.prima) stato.prima = stato.prima.filter(futuro);
      try { memoria().setItem(DOVE, JSON.stringify(stato)); } catch { /* niente memoria: nessun nuovo alla prossima visita */ }
    },
    nuovo(ev) {
      if (!prima || !ev._inizio || giorno(ev._inizio) < oggi) return false;
      return !prima.has(chiaveEvento(ev._inizio, ev._nome));
    },
    // "ieri", "3 giorni fa"…
    quando() {
      if (!stato.da) return "";
      const a = new Date(stato.da), b = new Date(inizio);
      a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0);
      const n = Math.round((b - a) / (24 * ORA));
      return n <= 0 ? "oggi" : n === 1 ? "ieri" : n + " giorni fa";
    }
  };
}

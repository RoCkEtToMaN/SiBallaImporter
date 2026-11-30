
const giorno = 86400000;
export const vuoto = () => ({ azzerato: 0, voci: {} });
const chiaveValida = /^(scuola|stile|citta|evento)\|.{1,220}$/u;

export function unisci(a, b, ora = Date.now()) {
  const azzerato = Math.max(a.azzerato || 0, b.azzerato || 0);
  const voci = {};
  for (const k of new Set([...Object.keys(a.voci), ...Object.keys(b.voci)])) {
    if (!chiaveValida.test(k)) continue;
    const x = a.voci[k] || {}, y = b.voci[k] || {};
    const scelta = x.data > y.data || !y.data ? x : y;
    const data = scelta.data > azzerato ? scelta.data : 0;
    const visite = [...new Set([...(x.visite || []), ...(y.visite || [])])]
      .filter(t => t > azzerato && t > ora - 90 * giorno).sort((x, y) => y - x).slice(0, 5);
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

export function punteggio(voce, ora = Date.now()) {
  if (!voce) return 0;
  if (voce.seguito) return 10;
  const recenti = voce.visite.filter(t => t > ora - 90 * giorno);
  return recenti.length >= 2 ? recenti.reduce((somma, t) => somma + (t > ora - 30 * giorno ? 1 : 0.5), 0) : 0;
}

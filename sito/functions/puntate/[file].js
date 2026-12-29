// Audio delle puntate di SideBalla (/puntate/...): Cloudflare Pages risponde sempre con il file intero, ma per saltare
// avanti nel podcast (e per Safari su iPhone) serve l'invio a pezzi (header Range -> 206). Le foto passano così come sono.
export async function onRequestGet({ request, env }) {
  const intero = new Request(request.url, { headers: { accept: "*/*" } });
  if (!/\.(mp3|m4a)$/i.test(new URL(request.url).pathname)) return env.ASSETS.fetch(request);
  const r = await env.ASSETS.fetch(intero);
  if (r.status !== 200) return r;
  const h = new Headers(r.headers);
  h.set("accept-ranges", "bytes");
  const m = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get("range") || "").trim());
  if (!m || (!m[1] && !m[2])) return new Response(r.body, { status: 200, headers: h });
  const dati = await r.arrayBuffer(), n = dati.byteLength;
  // "bytes=100-200", "bytes=100-" oppure "bytes=-500" (gli ultimi 500)
  const da = m[1] ? Number(m[1]) : Math.max(0, n - Number(m[2]));
  const a = m[1] && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
  if (da >= n || da > a) {
    h.set("content-range", "bytes */" + n);
    h.delete("content-length");
    return new Response(null, { status: 416, headers: h });
  }
  h.set("content-range", "bytes " + da + "-" + a + "/" + n);
  h.set("content-length", String(a - da + 1));
  return new Response(dati.slice(da, a + 1), { status: 206, headers: h });
}

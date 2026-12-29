import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/puntate/[file].js";

const env = { ASSETS: { fetch: async (r) => new URL(r.url).pathname.includes("manca")
  ? new Response("no", { status: 404 }) : new Response("0123456789", { headers: { "content-type": "audio/mpeg" } }) } };
const chiedi = (file, range) => onRequestGet({ env, request: new Request("https://x.it/puntate/" + file, range ? { headers: { range } } : {}) });

test("senza Range manda il file intero e dichiara i pezzi", async () => {
  const r = await chiedi("a.mp3");
  assert.equal(r.status, 200); assert.equal(r.headers.get("accept-ranges"), "bytes"); assert.equal(await r.text(), "0123456789");
});
test("con Range manda solo il pezzo chiesto", async () => {
  for (const [range, testo, cr] of [["bytes=2-4", "234", "bytes 2-4/10"], ["bytes=7-", "789", "bytes 7-9/10"], ["bytes=-2", "89", "bytes 8-9/10"], ["bytes=5-99", "56789", "bytes 5-9/10"]]) {
    const r = await chiedi("a.mp3", range);
    assert.equal(r.status, 206); assert.equal(r.headers.get("content-range"), cr); assert.equal(await r.text(), testo);
  }
});
test("pezzo fuori dal file: 416; file mancante: 404; foto senza modifiche", async () => {
  assert.equal((await chiedi("a.mp3", "bytes=10-")).status, 416);
  assert.equal((await chiedi("manca.mp3", "bytes=0-1")).status, 404);
  assert.equal((await chiedi("foto.jpg", "bytes=0-1")).status, 200);
});

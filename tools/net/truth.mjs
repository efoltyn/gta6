#!/usr/bin/env node
/* tools/net/truth.mjs: IS IT THE SAME WORLD FOR BOTH? Real pages in one real room, over a broker on
   this machine (room.mjs), and everything two players can do to each other and to the town, asked
   of both pages. One line each, ok or FAILED, and the exit code says whether any failed.

     node tools/net/truth.mjs [--frontier] [--phone] [--only shot,seat] [--root ../another/checkout]
     node tools/net/truth.mjs --hold 18750        (stays up: curl localhost:18750/shot runs truths.mjs anew)

   What it asks is in truths.mjs. Every one is asked with the host doing it to the guest and
   the other way round, where that is a difference.                                          */
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { statSync } from "node:fs";
import { rooms, log } from "./room.mjs";

const arg = (n, d) => { const i = process.argv.indexOf("--" + n), v = process.argv[i + 1]; return i < 0 ? d : v == null || v.startsWith("--") ? true : v; };
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(arg("root", path.resolve(here, "../..")));
const hold = +arg("hold", 0), port = +arg("port", (hold || 18790) + 1), device = arg("phone", false) ? "phone" : "desktop";
const only = arg("only", "") ? String(arg("only", "")).split(",") : null;
const query = (arg("frontier", false) ? "&frontier=1" : "") + "&cfg_RENDER_FRAMES=0";
const R = await rooms({ root, port, query });

const W = { R, log, frontier: !!arg("frontier", false), device, code: "", host: null, guest: null };
let HELP = (await import("./truths.mjs")).help;
const lines = [];
// ask one page: the body of an async function, or an expression
W.ask = async (P, js, v) => P.p.evaluate(`(async (V) => { ${HELP}\n ${/\breturn\b|;/.test(js) ? js : "return (" + js + "\n)"} })(${JSON.stringify(v ?? null)})`);
W.until = async (P, js, ms = 6000, v) => { const t = Date.now(); let r; do { r = await W.ask(P, js, v); if (r) return r; await new Promise((q) => setTimeout(q, 100)); } while (Date.now() - t < ms); return r; };
W.wait = (ms) => new Promise((r) => setTimeout(r, ms));
W.open = async (name) => { const P = await R.open(name, device); return P; };
[W.host, W.guest] = await Promise.all([W.open("Ann"), W.open("Bob")]);
const said = await R.join(W.host, { url: "room:host", first: true }); W.code = said.split(" ")[1];
await R.playing(W.host);
const j = await R.join(W.guest, { url: "room:" + W.code }); if (!/^ok/.test(j)) throw new Error(j);
await R.playing(W.guest); log("both play in", W.code);

// (read anew every time: --hold is for writing them)
const load = async () => { const M = await import("./truths.mjs?t=" + statSync(path.join(here, "truths.mjs")).mtimeMs); HELP = M.help; return M; };
let last = Promise.resolve();      // (one run after the other, also when whoever asked has gone)
const run = (want) => last = last.catch(() => {}).then(async () => (await load()).run(W, want));
const errors = () => [W.host, W.guest, W.third].filter(Boolean).flatMap((P) => P.errors.splice(0).map((e) => P.name + ": " + e));
if (hold) {
  http.createServer(async (q, s) => {
    const a = q.url.slice(1);
    if (a === "quit") { s.end("bye\n"); process.exit(0); }
    if (a === "Ann" || a === "Bob") { let src = ""; for await (const d of q) src += d; try { await load(); const v = await W.ask([W.host, W.guest].find((P) => P.name === a), src); s.end((typeof v === "string" ? v : JSON.stringify(v)) + "\n"); } catch (e) { s.end(String(e).slice(0, 900) + "\n"); } return; }
    try { const r = await run(a ? decodeURIComponent(a).split(",") : null); s.end(r.map((x) => x.s).join("\n") + "\n" + errors().join("\n") + "\n"); } catch (e) { s.end(String(e.stack) + "\n"); }
  }).listen(hold, () => log("READY", hold));
} else {
  const r = await run(only), e = errors(), bad = r.filter((x) => !x.ok).length;
  for (const x of new Set(e)) console.log("page error, " + x);
  console.log((bad ? bad + " of " + r.length + " FAILED" : "all " + r.length + " ok") + (W.frontier ? ", Frontier" : ", Gang City") + ", " + device);
  process.exit(bad ? 1 : 0);
}

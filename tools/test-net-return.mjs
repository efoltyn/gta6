/* tools/test-net-return.mjs: a line that breaks and a player who comes back (net/rooms.js, the seat). No browser, no net:
   phones with their own clocks that can be put to sleep or killed, a broker, lines that can be cut. --before old-rooms.js: the same with that file. */
import assert from "node:assert/strict"; import vm from "node:vm"; import { readFileSync } from "node:fs";
const at = process.argv.indexOf("--before"), src = readFileSync(at > 0 ? process.argv[at + 1] : new URL("../src/net/rooms.js", import.meta.url), "utf8");
export function world() {
  let now = 0, no = 0; const Q = [], names = new Map(), W = { broker: true, blocked: false };
  const later = (ms, f, dev) => { const e = { t: now + Math.max(0, ms || 0), n: no++, f, dev }; Q.push(e); return e; };
  W.run = (ms) => { const end = now + ms; for (;;) { let b = null; for (const e of Q) if (e.t <= end && !(e.dev && e.dev.asleep) && (!b || e.t < b.t || e.t === b.t && e.n < b.n)) b = e; if (!b) break; Q.splice(Q.indexOf(b), 1); now = Math.max(now, b.t); if (!(b.dev && b.dev.dead)) b.f(); } now = end; };
  W.step = async (ms) => { for (let i = 0; i < ms; i += 10) { W.run(10); await null; await null; await null; } };
  W.device = (label) => {
    const D = { label, asleep: false, dead: false, offline: false, lines: [], ears: {} };
    class Emit { constructor() { this.h = {}; } on(k, f) { (this.h[k] = this.h[k] || []).push(f); } emit(k, v) { for (const f of this.h[k] || []) f(v); } }
    class Conn extends Emit {
      constructor(peer, meta) { super(); this.peer = peer; this.metadata = meta; this.open = false; this.ice = "new"; this.quick = null; this.wait = [];
        const me = this; this.peerConnection = { get iceConnectionState() { return me.ice; }, createDataChannel() { const q = me.quick = { readyState: "connecting", bufferedAmount: 0, send(d) { me.push("quick", d, 15); } }; if (me.open) q.readyState = "open"; return q; } }; }
      push(k, d, ms) { const o = this.other; if (!o || this.shut) return; if (d.buffer) d = d.slice().buffer;
        const go = () => { if (this.shut || o.shut) return; if (this.cut || o.cut) { if (k === "firm") this.wait.push(d); return; } if (o.dev.dead) return; if (k === "firm") o.emit("data", d); else o.quick && o.quick.onmessage && o.quick.onmessage({ data: d }); };
        if (this.cut) { if (k === "firm") this.wait.push(d); return; } later(ms, go, o.dev); }
      send(s) { this.push("firm", s, 20); }
      close() { if (this.shut) return; this.shut = true; if (this.quick) this.quick.readyState = "closed"; this.emit("close"); const o = this.other; if (o && !this.cut && !o.shut) later(20, () => o.close(), o.dev); }
      setIce(s) { this.ice = s; if (s === "failed") { this.ice = "disconnected"; this.emit("error", { type: "negotiation-failed" }); this.close(); } else this.emit("iceStateChanged", s); }
    }
    class Peer extends Emit {
      constructor(id, o) { super(); this.id = id || "g" + no++; this.token = o && o.token || "t" + no++; this.disconnected = false; this.destroyed = false; this.conns = []; D.peers = (D.peers || 0) + 1; this.reg(); }
      reg() { later(60, () => { if (this.destroyed || this.disconnected) return;
        if (!W.broker || D.offline) { this.emit("error", { type: "network" }); if (this.was) this.disconnect(); else this.destroy(); return; }
        const h = names.get(this.id); if (h && h.token !== this.token) { this.emit("error", { type: "unavailable-id" }); if (this.was) this.disconnect(); else this.destroy(); return; }
        names.set(this.id, this); this.was = true; this.emit("open", this.id); }, D); }
      disconnect() { if (this.disconnected) return; this.disconnected = true; if (names.get(this.id) === this) names.delete(this.id); this.emit("disconnected"); }
      reconnect() { D.redials = (D.redials || 0) + 1; this.disconnected = false; this.reg(); }
      destroy() { if (this.destroyed) return; this.disconnect(); this.destroyed = true; for (const c of this.conns) c.close(); }
      connect(id, o) { const c = new Conn(id, o.metadata); c.dev = D; this.conns.push(c); D.lines.push(c);
        later(80, () => { const h = names.get(id); if (!h || h.dev.dead) return later(5000, () => this.emit("error", { type: "peer-unavailable" }), D);
          later(20, () => { if (c.shut) return; const o = new Conn("", c.metadata); o.dev = h.dev; o.other = c; c.other = o; h.conns.push(o); h.dev.lines.push(o); o.setIce("checking"); c.setIce("checking"); h.emit("connection", o);
            if (W.blocked) { later(9000, () => c.setIce("failed"), D); return; }
            later(100, () => { for (const x of [o, c]) { x.setIce("connected"); x.open = true; } o.emit("open"); if (o.quick) o.quick.readyState = "open"; later(0, () => { c.emit("open"); if (c.quick) { c.quick.readyState = "open"; c.quick.onopen && c.quick.onopen(); } if (o.quick) o.quick.onopen && o.quick.onopen(); }, D); }); }, h.dev); });
        return c; }
      get dev() { return D; }
    }
    const every = (ms, f) => { const e = { on: true }; const go = () => { if (!e.on) return; f(); if (e.on) e.q = later(ms, go, D); }; e.q = later(ms, go, D); return e; };
    const ctx = { module: { exports: {} }, CBZ: { net: { tune: {} } }, document: {}, Peer, performance: { now: () => now + 1000 * (1 + label.length) }, TextDecoder, Uint8Array, DataView, ArrayBuffer, Int32Array, console,
      setTimeout: (f, ms) => later(ms, f, D), clearTimeout: (e) => { if (e) e.f = () => {}; }, setInterval: (f, ms) => every(ms, f), clearInterval: (e) => { if (e) e.on = false; },
      addEventListener: (k, f) => (D.ears[k] = D.ears[k] || new Set()).add(f), removeEventListener: (k, f) => D.ears[k] && D.ears[k].delete(f) };
    vm.runInNewContext(src, ctx); D.R = ctx.CBZ.rooms;
    D.join = (url, name, opts) => { const s = D.sock = D.R.open(url, opts || {}); s.heard = []; s.downs = 0; s.onopen = () => s.send(JSON.stringify({ t: "hello", name, pid: name })); s.onmessage = (e) => s.heard.push(JSON.parse(e.data)); s.onmsgobj = (m) => s.heard.push(m); s.onclose = () => s.downs++; s.onerror = () => { s.why = s.reason; }; return s; };
    D.sleep = () => { D.asleep = true; }; D.wake = () => { D.asleep = false; };
    // the way between two is gone: nothing goes, nothing says so; after half a minute the browser gives up
    D.cut = () => { for (const c of D.lines) if (!c.shut) { c.cut = true; if (c.other) c.other.cut = true; for (const x of [c, c.other]) if (x) { later(5000, () => x.shut || x.cut && x.setIce("disconnected"), x.dev); later(30000, () => x.shut || x.cut && x.setIce("failed"), x.dev); } } };
    D.heal = () => { for (const c of D.lines) for (const x of [c, c.other]) if (x && x.cut) { x.cut = false; const w = x.wait; x.wait = []; for (const d of w) x.push("firm", d, 20); if (!x.shut) x.setIce("connected"); } };
    D.brokerLost = () => { for (const p of [...names.values()]) if (p.dev === D) p.disconnect(); };
    D.kill = () => { D.dead = true; for (const [k, p] of names) if (p.dev === D) names.delete(k); };
    return D;
  };
  return W;
}
export const say = (s, m) => (s.sendObj ? s.sendObj(m) : s.send(JSON.stringify(m)));
export const place = (s, n, hp) => say(s, { t: "state", p: [n, 0, 0], h: 0, s: 1, hp: hp || 100, w: 0, n });
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  let bad = 0; const test = async (name, f) => { try { console.log("ok  ", name, "·", await f() || ""); } catch (e) { bad++; console.log("BAD ", name, "·", e.message.split("\n")[0]); } };
  const room = async () => { const W = world(), H = W.device("host"), G = W.device("guest1"); const h = H.join("room:ABCD:host", "Eli"); await W.step(600); const g = G.join("room:ABCD", "Twin"); await W.step(2500); assert(g.heard.some((m) => m.t === "welcome"), "never came in"); return { W, H, G, h, g }; };
  const count = (s, e) => s.heard.filter((m) => m.e === e).length, list = (s, e) => s.heard.filter((m) => m.e === e).map((m) => m.i).join();
  const beatFor = async (R, ms) => { for (let i = 0; i < ms; i += 100) { if (!R.H.asleep && !R.H.dead) place(R.h, R.k = (R.k || 1000) + 100); if (!R.G.asleep && !R.G.dead) place(R.g, R.k); await R.W.step(100); } };
  await test("the broker blinks: the host's room stays", async () => { const R = await room(); R.W.broker = false; R.H.offline = true; R.H.brokerLost(); await beatFor(R, 10000); const tries = R.H.redials; R.H.offline = false; R.W.broker = true; await beatFor(R, 12000); say(R.h, { t: "ev", e: "carGrant", i: 1 }); await beatFor(R, 500); assert.equal(R.h.downs, 0, "the host's own room went down"); assert.equal(count(R.g, "carGrant"), 1); assert(tries < 12, tries + " calls to the broker in 10 s"); return tries + " calls in 10 s offline"; });
  await test("Wi-Fi to mobile net: back by a new line, one of him, nothing lost, nothing twice", async () => { const R = await room(); let n = 0; for (let i = 0; i < 5; i++) { say(R.h, { t: "ev", e: "frx", i: n++ }); say(R.g, { t: "ev", e: "carRel", i: n }); } await R.W.step(5); R.G.cut(); const t0 = R.g.heard.length; let ms = 0, back = 0; for (; ms < 9000; ms += 100) { if (ms % 1000 === 0) { say(R.h, { t: "ev", e: "frx", i: n++ }); say(R.g, { t: "ev", e: "carRel", i: n }); } const was = R.g.heard.length; await beatFor(R, 100); if (!back && R.g.heard.length > was && ms > 300) back = ms; } assert(back, "silent for 9 s"); assert.equal(list(R.g, "frx"), Array.from({ length: n }, (_, i) => i).join()); assert.equal(count(R.h, "carRel"), n); assert.equal(R.h.heard.filter((m) => m.t === "leave" || m.t === "join").length, 1); assert.equal(R.g.downs, 0); return "heard again after " + back + " ms"; });
  await test("a blow that came by the quick line before the cut is not struck again", async () => { const R = await room(); for (let i = 0; i < 10; i++) say(R.g, { t: "ev", e: "pvp", to: 1, dmg: 9, i }); await R.W.step(17); R.G.cut(); await beatFor(R, 6000); assert.equal(count(R.h, "pvp"), 10); return ""; });
  await test("the guest's phone is locked for 20 s", async () => { const R = await room(); R.G.sleep(); await R.W.step(5); for (let i = 0; i < 20; i++) { say(R.h, { t: "ev", e: "frx", i }); say(R.h, { t: "ev", e: "nhurt", to: 2, dmg: 30, i }); say(R.h, { t: "ev", e: "boom", i, k: "x" }); await beatFor(R, 1000); } R.G.wake(); await beatFor(R, 3000); assert.equal(count(R.g, "frx"), 20); assert.equal(R.g.downs + R.h.downs, 0); const late = R.g.heard.filter((m) => m.e === "nhurt").length; assert(late <= 4, late + " blows from the time he was away"); assert.equal(count(R.g, "boom"), 20); assert(R.g.heard.filter((m) => m.e === "boom" && !m.late).length <= 4, "old blasts not marked"); return late + " of 20 blows, all 20 walls"; });
  await test("locked 60 s, the line given up meanwhile", async () => { const R = await room(); R.G.sleep(); R.G.cut(); for (let i = 0; i < 60; i++) { say(R.h, { t: "ev", e: "frx", i }); await beatFor(R, 1000); } R.G.wake(); await beatFor(R, 6000); assert.equal(count(R.g, "frx"), 60); assert.equal(R.g.downs, 0); assert.equal(R.h.heard.filter((m) => m.t === "leave").length, 0); return ""; });
  await test("the host's phone is locked for 20 s", async () => { const R = await room(); R.H.sleep(); for (let i = 0; i < 20; i++) { say(R.g, { t: "ev", e: "carRel", i }); await beatFor(R, 1000); } R.H.wake(); await beatFor(R, 4000); assert.equal(count(R.h, "carRel"), 20); assert.equal(R.g.downs + R.h.downs, 0); return ""; });
  await test("the host's tab stands still for half a second", async () => { const R = await room(), n = R.G.lines.length; R.H.sleep(); await beatFor(R, 500); R.H.wake(); await beatFor(R, 1500); assert.equal(R.G.lines.length, n); return "no second line laid"; });
  await test("the guest's page is killed and loaded again: he is there once", async () => { const R = await room(); await beatFor(R, 500); R.G.kill(); await beatFor(R, 6000); const G2 = R.W.device("guest1b"), g = G2.join("room:ABCD:back", "Twin"); await R.W.step(2000); assert.equal(R.h.heard.filter((m) => m.t === "join").length - R.h.heard.filter((m) => m.t === "leave").length, 1); assert(g.heard.some((m) => m.t === "welcome")); return ""; });
  await test("the host's page is killed: back in 5 s, he holds his room again, the guest is told to come in anew", async () => { const R = await room(); R.H.kill(); await beatFor(R, 5000); const H2 = R.W.device("hostb"), h = H2.join("room:ABCD:host:back", "Eli"); await R.W.step(8000); assert(h.heard.some((m) => m.t === "welcome" && m.id === 1), "he does not hold it"); assert.equal(R.g.gone, "new"); return ""; });
  await test("the host's page is killed for longer: the guest is let go after 12 s and can hold the room", async () => { const R = await room(); R.H.kill(); await beatFor(R, 20000); assert.equal(R.g.gone, "lost"); const T = R.W.device("guestb"), t = T.join("room:ABCD:host:back", "Ben"); await R.W.step(2500); assert(t.heard.some((m) => m.t === "welcome" && m.id === 1), "he cannot hold it"); return ""; });
  await test("the host closes: the guest knows at once and can hold the room", async () => { const R = await room(); R.h.close(); await R.W.step(600); assert(R.g.heard.some((m) => m.t === "deny" && m.over), "not told that it is over"); R.g.close(); const g = R.G.join("room:ABCD:host:back", "Twin"); await R.W.step(800); assert(g.heard.some((m) => m.t === "welcome" && m.id === 1)); return ""; });
  await test("he comes back to a room another holds: he joins it", async () => { const R = await room(), X = R.W.device("third"), x = X.join("room:ABCD:host:back", "Eli2"); await R.W.step(2500); assert(x.heard.some((m) => m.t === "welcome" && m.hostId === 1 && m.id !== 1)); return ""; });
  await test("no way between the two nets: he is told what it is", async () => { const W = world(), H = W.device("host"), G = W.device("guest1"); H.join("room:ABCD:host", "Eli"); await W.step(600); W.blocked = true; const g = G.join("room:ABCD", "Twin"); await W.step(26000); assert(/directly/.test(g.why || ""), "said: " + g.why); return ""; });
  process.exit(bad ? 1 : 0);
}

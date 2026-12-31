#!/usr/bin/env node
/* tools/net/bench.mjs — WHAT ONE PLAYER SEES OF THE OTHERS, AND HOW LATE.

     node tools/net/bench.mjs                    # every line, this checkout
     node tools/net/bench.mjs --ref origin/main  # the same seconds with earlier code
     node tools/net/bench.mjs --net wifi,far --rig desk+desk,phone+phone --secs 20 --json

   The four files of the game's net code (net, rooms, netactors, networld) run as they
   ship on two or three machines that share nothing but a line. Time is counted, not
   waited for, so a minute of play is a second here and every run is the same run.
   A machine is what a real one is: pictures start on the screen's beat, the step
   takes a part of each that is never the same, whatever arrives meanwhile waits for
   the thread, and a picture is SEEN at the first beat after its work is done.

   For everybody who moves, by what was on the screen against where he really was:
     late   ms: how far behind the truth the drawn body runs (the shift that fits best)
     off    cm: how far from where he is NOW he is drawn (mean / 95th): what an aim misses by
     jerk   unevenness: spread of the drawn pace round the true one, over his mean pace
     back   per cent of pictures in which he goes against his own way
   known: the runner again, drawn exactly where he is when the picture begins: the best there is.
   kbit: what the host sends one guest.                                               */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : process.argv[i + 1]; };
const REF = arg("ref", ""), SECS = +arg("secs", 24), JSONOUT = process.argv.includes("--json");
const TUNES = (arg("tune", "") || "").split(",").filter(Boolean);                      // (--tune foot.w=20,ahead=30: any of net.tune, or of how a kind is drawn)
const source = (f) => REF && !f.includes("vendor") ? execFileSync("git", ["show", REF + ":" + f], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 }) : readFileSync(path.join(ROOT, f), "utf8");
const FILES = ["src/vendor/three.r187.js", "src/net/net.js", "src/net/rooms.js", "src/net/netactors.js", "src/net/networld.js"];
process.on("uncaughtException", (e) => { console.error(String(e.stack || e).split("\n").filter((l) => l.length < 300).slice(0, 14).join("\n")); process.exit(1); });    // (three is one long line)
const CODE = FILES.map((f) => new vm.Script(source(f), { filename: f }));

// ---- the lines: one way in ms, how uneven, what is lost ----------------------
const NOHAND = process.argv.includes("--nohand");       // (a browser that cannot give a line to a worker)
const NETS = {
  wifi:   { base: 3,   jit: 2.5, tail: 0.02, tailMs: 28, loss: 0.003 },      // one router, two phones
  city:   { base: 14,  jit: 4,   tail: 0.01, tailMs: 30, loss: 0.004 },
  far:    { base: 75,  jit: 7,   tail: 0.02, tailMs: 45, loss: 0.012 },      // across an ocean
  mobile: { base: 38,  jit: 14,  tail: 0.04, tailMs: 70, loss: 0.015 },      // 4G
  bad:    { base: 50,  jit: 9,   tail: 0.05, tailMs: 45, loss: 0.02 },       // (tools/net/live.mjs --line 50,20,2)
};
// ---- the machines: beat of the screen, the work of a picture, how uneven it is --
const RIGS = { desk: { hz: 60, work: 9, vary: 0.3, spike: 0.01, spikeMs: 35 }, phone: { hz: 60, work: 21, vary: 0.28, spike: 0.02, spikeMs: 60 },
  slow: { hz: 60, work: 34, vary: 0.3, spike: 0.12, spikeMs: 130 } };                  // (a phone in a crowd: every eighth picture takes up to a sixth of a second)

const beat = (t, R) => (Math.floor(t * R.hz / 1000 + 1e-6) + 1) * 1000 / R.hz;      // (the screen's next)
function dice(seed) { let s = seed >>> 0; const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; u.n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(6.283185 * u()); return u; }

/* ---- WHO MOVES, AND HOW. A way is worked out beforehand at a thousand steps a second and asked
   by time, so that the truth is the same whatever the code or the frame rate. */
const TRUTH = {};
function way(kind, seed, secs) {
  const key = kind + seed; if (TRUTH[key]) return TRUTH[key];
  const N = Math.ceil((secs + 4) * 1000), X = new Float64Array(N), Z = new Float64Array(N), H = new Float64Array(N), S = new Float32Array(N), u = dice(seed * 7919 + kind.length);
  if (kind === "driver") return way("car", seed + 40, secs);
  const K = { foe: [4.2, 7.4, 34, 11, .35, 1.1], runner: [6.4, 7.4, 30, 5, 1.2, 3.4], walker: [1.2, 1.7, 3.6, 2.6, 2.5, 7], fleer: [4.2, 6.2, 5.5, 4, .9, 2.6], car: [8, 19, 6, .9, 1.4, 4.5] }[kind];
  let x = 20 * u.n(), z = 20 * u.n(), h = u() * 6.28, sp = 0, want = K[1], th = h, vx = 0, vz = 0, left = 0;
  for (let i = 0; i < N; i++) {
    if (left-- <= 0) {
      left = 1000 * (K[4] + u() * (K[5] - K[4]));
      want = K[0] + u() * (K[1] - K[0]); if (u() < (kind === "foe" ? .14 : kind === "walker" ? .2 : .1)) want = 0;
      th += kind === "foe" ? (u() < .5 ? Math.PI * (.55 + u() * .45) * (u() < .5 ? 1 : -1) : u.n() * .7) : kind === "car" ? (u() < .4 ? (u() < .5 ? 1 : -1) * 1.57 : u.n() * .15) : u.n() * (kind === "walker" ? .6 : .9);
      if (Math.hypot(x, z) > 60) th = Math.atan2(-x, -z);
    }
    let d = (th - h) % 6.283185307; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    if (kind === "foe" || kind === "runner") {      // a player: his velocity goes to the stick at once, his body turns after
      const tx = Math.sin(th) * want, tz = Math.cos(th) * want, ex = tx - vx, ez = tz - vz, l = Math.hypot(ex, ez), a = Math.min(1, K[2] * .001 / (l || 1)); vx += ex * a; vz += ez * a;
      h += Math.max(-K[3] * .001, Math.min(K[3] * .001, d)); sp = want;
    } else { sp += Math.max(-K[2] * .001, Math.min(K[2] * .001, want - sp)); h += Math.max(-K[3] * .001, Math.min(K[3] * .001, d)); vx = Math.sin(h) * sp; vz = Math.cos(h) * sp; }
    x += vx * .001; z += vz * .001; X[i] = x; Z[i] = z; H[i] = h; S[i] = kind === "foe" || kind === "runner" ? sp : Math.hypot(vx, vz);
  }
  const at = (A, t) => { t = Math.max(0, Math.min(N - 1.001, t)); const i = t | 0; return A[i] + (A[i + 1] - A[i]) * (t - i); };
  return (TRUTH[key] = { x: (t) => at(X, t), z: (t) => at(Z, t), h: (t) => at(H, t), s: (t) => at(S, t) });
}

function run(netName, rigs, who, secs) {
  const L = NETS[netName], Q = []; let clock = 0, order = 0;
  const later = (t, f) => { const e = { t, o: order++, f }; let i = Q.length; Q.push(e); while (i) { const p = (i - 1) >> 1; if (Q[p].t < e.t || (Q[p].t === e.t && Q[p].o < e.o)) break; Q[i] = Q[p]; i = p; } Q[i] = e; };
  const pop = () => { const top = Q[0], e = Q.pop(); if (Q.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= Q.length) break; if (c + 1 < Q.length && (Q[c + 1].t < Q[c].t || (Q[c + 1].t === Q[c].t && Q[c + 1].o < Q[c].o))) c++; if (e.t < Q[c].t || (e.t === Q[c].t && e.o < Q[c].o)) break; Q[i] = Q[c]; i = c; } Q[i] = e; } return top; };
  const brokers = new Map(), sent = { bytes: 0, n: 0 };
  const M = rigs.map((r, i) => machine(i, RIGS[r]));

  function machine(id, rig) {
    const u = dice(id * 131 + 17), origin = 5e4 + id * 71234.5, ticks = new Map(), me = { id, rig, u, busy: 0, now: 0, ticks, seen: [], origin };
    const free = (f) => { later(Math.max(clock, me.busy), function go() { if (clock < me.busy) return later(me.busy, go); me.now = clock; f(); }); };
    me.free = free;
    // (what a worker does is done at once, whatever picture the page is at)
    const apart = me.apart = (f) => { const n = me.now; me.now = clock; f(); me.now = n; };
    const C = me.C = { game: { mode: "title", state: "playing" }, player: { pos: { x: 0, y: 0, z: 0 }, hp: 200, speed: 0 }, city: { arena: { root: { add(o) { o.parent = this; }, remove() {} } } }, camera: null, deviceClass: rig.hz ? "desktop" : "", CONFIG: {}, CITY: {},
      onAlways: (o, f) => ticks.set(o, f), onUpdate: (o, f) => ticks.set(o, f), cityPeds: [], cityCops: [], cityCars: [], gait: null,
      makeCharacter: () => { const T = env.THREE, g = new T.Group(); return { group: g, parts: {}, low: {} }; }, cityBuildAmbientCarVisual: () => new env.THREE.Group(), cityMaterializeCar: (c) => { c._deferred = false; }, cityShedCar: (c) => { c._deferred = true; }, carMoverVis: () => {}, playerChar: null };
    class Peer {
      constructor(pid) { this.id = pid; this.h = {}; brokers.set(pid, { me, peer: this }); free(() => this.emit("open")); }
      on(k, f) { (this.h[k] = this.h[k] || []).push(f); } emit(k, v) { for (const f of this.h[k] || []) f(v); } reconnect() {} destroy() {}
      connect(to, o) {
        const him = brokers.get(to), a = line(me, o.metadata), b = line(him.me, o.metadata); a.far = b; b.far = a;
        him.me.free(() => { him.peer.emit("connection", b.c); him.me.free(() => { b.up(); }); free(() => a.up()); }); return a.c;
      }
    }
    let env; me.buffer = (u8) => env.bufferOf(u8);           // (bytes of the machine's own kind: rooms.js asks instanceof)
    env = me.env = vm.createContext({ CBZ: C, Peer, console: { error(...a) { console.error(id, ...a); }, log() {}, warn() {} }, performance: { now: () => me.now + origin }, TextDecoder, TextEncoder, URL: Object.assign(function (...a) { return new URL(...a); }, { createObjectURL: (b) => b.text, revokeObjectURL() {} }), addEventListener() {}, Blob: class { constructor(l) { this.text = l.join(""); } }, localStorage: { getItem: () => null, setItem() {} },
      location: { protocol: "http:", host: "x", search: "" }, setTimeout: (f, ms) => { const h = { on: true }; later(me.now + (ms || 0), () => free(() => h.on && f())); return h; }, clearTimeout: (h) => { if (h) h.on = false; },
      setInterval: (f, ms) => { const h = { on: true }; const again = () => later(clock + ms, () => free(() => { if (h.on) { f(); again(); } })); again(); return h; }, clearInterval: (h) => { if (h) h.on = false; }, queueMicrotask: (f) => free(f) });
    if (!NOHAND) env.Worker = class {
      constructor(text) {
        const self = this.self = { setTimeout: (f, ms) => later(me.now + (ms || 0), () => apart(f)), postMessage: (data) => { later(clock, () => free(() => this.onmessage({ data }))); } };
        vm.runInContext("(function(self){" + text + "})", env)(self);
      }
      postMessage(data) { if (data.q) data.q.away = true; later(me.now, () => apart(() => this.self.onmessage({ data }))); }
    };
    env.window = env.self = env; env.document = { currentScript: null, addEventListener() {}, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 9 }), fillText() {}, strokeText() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() {}, arc() {} }), style: {} }), querySelector: () => null, head: { appendChild() {} } };
    vm.runInContext("bufferOf = (u) => { const b = new ArrayBuffer(u.length); new Uint8Array(b).set(u); return b; }", env);
    CODE[0].runInContext(env);
    // (the game's promises run on counted time like everything else: node's own would wait for the bench to end)
    env.Promise = class P { constructor(f) { this.w = []; const end = (ok) => (v) => { if (this.d) return; if (ok && v && v.then) return v.then(end(true), end(false)); this.d = { ok, v }; for (const w of this.w) free(w); }; f(end(true), end(false)); }
      then(a, b) { return new P((y, n) => { const go = () => { const { ok, v } = this.d, f = ok ? a : b; if (!f) return ok ? y(v) : n(v); let r; try { r = f(v); } catch (e) { return n(e); } y(r); }; this.d ? free(go) : this.w.push(go); }); } catch(b) { return this.then(null, b); } static resolve(v) { return new P((y) => y(v)); } };
    for (const s of CODE.slice(1)) s.runInContext(env);
    for (const kv of TUNES) { const [k, v] = kv.split("="), at = k.split("."); (at[1] ? C.net.ways[at[0]] : C.net.tune)[at[1] || k] = +v; }
    C.camera = { position: new env.THREE.Vector3(0, 3, 0), fov: 60, getWorldDirection: (v) => v.set(0, 0, 1) };
    C.playerChar = { group: { rotation: { y: 0 } } };
    return me;
  }
  // one end of a line: PeerJS's ordered channel, and the quick one rooms.js lays beside it
  function line(me, metadata) {
    const h = {}, E = { me, far: null, last: 0, c: null, q: null };
    const wire = (d, firm, size) => {
      const u = me.u; if (me.id === 0) { sent.bytes += size + (firm ? 70 : 62); sent.n++; }
      let ms = L.base + Math.abs(u.n()) * L.jit + (u() < L.tail ? u() * L.tailMs : 0);
      if (u() < L.loss) { if (!firm) return; ms += L.base * 2 + 60; }
      let t = me.now + ms; if (firm) t = E.last = Math.max(t, E.last + .01);
      const F = E.far; const come = () => firm ? F.emit("data", d) : F.q && F.q.onmessage && F.q.onmessage({ data: d });
      later(t, () => !firm && F.q.away ? F.me.apart(come) : F.me.free(come));
    };
    E.emit = (k, v) => { for (const f of h[k] || []) f(v); };
    E.q = { readyState: "connecting", bufferedAmount: 0, send: (d) => { const s = typeof d === "string"; let out = d; if (!s) { const b = new Uint8Array(d.byteLength); b.set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)); out = b; } wire(s ? d : { u8: out }, false, s ? d.length : out.length); } };
    const get = E.q; let on = null; Object.defineProperty(get, "onmessage", { get: () => on, set: (f) => { on = f && ((e) => f({ data: typeof e.data === "string" ? e.data : me.buffer(e.data.u8) })); } });
    E.c = { metadata, on: (k, f) => (h[k] = h[k] || []).push(f), send: (s) => wire(s, true, s.length), close() {}, dataChannel: { bufferedAmount: 0 }, peerConnection: { createDataChannel: () => E.q } };
    E.up = () => { E.emit("open"); E.q.readyState = "open"; if (E.q.onopen) E.q.onopen(); };
    return E;
  }

  // ---- everybody goes in ------------------------------------------------------
  const host = M[0]; let code = null;
  host.C.net.connect({ url: "room:host", first: true, name: "p0", onCode: (c) => { code = c; for (const g of M.slice(1)) g.free(() => { g.C.net.connect({ url: "room:" + c, name: "p" + g.id }); }); } });
  const T0 = 4000, END = T0 + secs * 1000, cast = [];
  for (const [k, n] of Object.entries(who)) for (let i = 0; i < n; i++) cast.push({ kind: k, w: way(k, i + 1, secs + 6), i });
  const players = cast.filter((c) => c.kind === "foe" || c.kind === "runner" || c.kind === "driver"), folk = cast.filter((c) => c.kind === "walker" || c.kind === "fleer"), cars = cast.filter((c) => c.kind === "car");
  for (const c of folk) { const g = new host.env.THREE.Group(); c.e = { group: g, pos: g.position, speed: 0, hp: 100, char: {}, name: "x", dead: false, kind: "civilian" }; host.C.cityPeds.push(c.e); }
  for (const c of cars) { const g = new host.env.THREE.Group(); c.e = { group: g, pos: g.position, heading: 0, v: 0, model: { name: "Bison" }, color: 1 }; host.C.cityCars.push(c.e); }
  const eye = M[1];                                    // (whose screen is judged)
  for (const m of M) { m.C.game.mode = "city"; frame(m, m.u() * 16); }

  function frame(m, t) {
    later(t, () => {
      const R = m.rig, u = m.u; let W = R.work * Math.max(.45, 1 + R.vary * u.n()); if (u() < R.spike) W += u() * R.spikeMs;
      const C = m.C, T = clock, dt = m.last == null ? .0167 : (T - m.last) / 1000; m.last = T;
      C.now = T + m.origin; C.wallDt = Math.min(dt, .25); C.frameWorkMs = m.work || W; m.work = W;
      const at = (f) => { m.now = T + W * f; }, pass = (o) => { const f = m.ticks.get(o); if (f) f(Math.min(dt, .1)); };
      at(0); if (m === host) { for (const c of folk) { c.e.pos.x = c.w.x(T); c.e.pos.z = c.w.z(T); c.e.group.rotation.y = c.w.h(T); c.e.speed = c.w.s(T); } for (const c of cars) { c.e.pos.x = c.w.x(T); c.e.pos.z = c.w.z(T); c.e.group.rotation.y = c.e.heading = c.w.h(T); c.e.v = c.w.s(T); } }
      // (who is judged runs on the last machine: with two it is the host, with three a guest whose word goes through the host)
      const runner = players.length && m === (M.length > 2 ? M[2] : host) ? players[0] : null;
      const P = C.player; if (runner) { P.pos.x = runner.w.x(T); P.pos.z = runner.w.z(T); P.speed = runner.w.s(T); C.playerChar.group.rotation.y = runner.w.h(T);
        if (runner.kind === "driver") { P.driving = true; const c = P._vehicle || (P._vehicle = { pos: { x: 0, y: 0, z: 0 }, model: { name: "Bison" }, color: 1 }); c.pos.x = P.pos.x; c.pos.z = P.pos.z; c.heading = runner.w.h(T); c.v = P.speed; } }
      const step = .3 + .3 * u();                       // (the step comes before, and is never as long as the last one)
      at(.02); pass(.02); at(.06); pass(11.9); at(step); pass(46.2); pass(46.3); at(step + .03); pass(52.1); at(step + .06); pass(61);
      at(1); m.busy = T + W;
      if (m === eye && T > T0 && T < END) {
        const row = [T];
        const src = (M.length > 2 ? M[2] : host).C.net.id;
        for (const c of cast) {
          let g = null; if (c === players[0]) { const A = C.netRemoteActor(src); g = A && (c.kind === "driver" ? A.carVis : A.group); } else if (c.e && c.e.nid) { const A = c.kind === "car" ? C.netPuppetCar(c.e.nid) : C.netPuppetByNid(c.e.nid); g = A && A.group; }
          row.push(g ? g.position.x : NaN, g ? g.position.z : NaN);
        }
        if (cast.length === 1) row.push(cast[0].w.x(T), cast[0].w.z(T));        // (the best there is: drawn where he is as the picture begins)
        m.seen.push(row);
      }
      frame(m, beat(T + W, R));
    });
  }
  let mark = 0;
  while (Q.length && Q[0].t < END + 50) { const e = pop(); clock = Math.max(clock, e.t); if (!mark && clock > T0) { mark = sent.bytes; } e.f(); }
  return { cast, seen: eye.seen, kbit: (sent.bytes - mark) * 8 / (M.length - 1) / secs / 1000 };
}

function judge(c, k, seen) {
  const rows = seen.filter((r) => !Number.isNaN(r[1 + 2 * k])); if (rows.length < 50) return null;
  const x = (r) => r[1 + 2 * k], z = (r) => r[2 + 2 * k];
  let best = 1e9, late = 0; const err = (lag) => { let s = 0; for (const r of rows) s += Math.hypot(x(r) - c.w.x(r[0] - lag), z(r) - c.w.z(r[0] - lag)); return s / rows.length; };
  for (let lag = -40; lag <= 500; lag += 4) { const e = err(lag); if (e < best) { best = e; late = lag; } }
  const now = rows.map((r) => Math.hypot(x(r) - c.w.x(r[0]), z(r) - c.w.z(r[0]))).sort((a, b) => a - b);
  let v2 = 0, pace = 0, n = 0, back = 0, moving = 0;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i], dt = (b[0] - a[0]) / 1000; if (dt <= 0 || dt > .2) continue;
    const dx = (x(b) - x(a)) / dt, dz = (z(b) - z(a)) / dt, tx = (c.w.x(b[0] - late) - c.w.x(a[0] - late)) / dt, tz = (c.w.z(b[0] - late) - c.w.z(a[0] - late)) / dt, s = Math.hypot(tx, tz);
    v2 += (dx - tx) ** 2 + (dz - tz) ** 2; pace += s; n++; if (s > .6) { moving++; if (dx * tx + dz * tz < 0) back++; }
  }
  return { late, off: now.reduce((a, b) => a + b, 0) / now.length * 100, off95: now[Math.floor(now.length * .95)] * 100, jerk: Math.sqrt(v2 / n) / (pace / n), back: 100 * back / (moving || 1) };
}

const pick = (s, all) => s ? s.split(",") : all;
const nets = pick(arg("net", ""), ["wifi", "city", "far", "mobile"]), rigSets = pick(arg("rig", ""), ["desk+desk", "phone+phone", "phone+phone+phone"]);
const out = [];
/* late and off are by the beat a picture is drawn for (its own work is not the net's: whoever looks sees
   himself, his car and the street by the same beat, and a body carried on further would be ahead of them). */
for (const rs of rigSets) for (const n of nets) {
  const kinds = arg("who") ? Object.fromEntries(arg("who").split(",").map((k) => [k, 1])) : { foe: 1, walker: 10, fleer: 5, car: 5 }, a = run(n, rs.split("+"), kinds, SECS), b = run(n, rs.split("+"), { runner: 1 }, SECS);
  const rows = {}; for (const R of [a, b]) [...R.cast, ...(R === b ? [{ kind: "known", w: b.cast[0].w }] : [])].forEach((c, k) => { const j = judge(c, k, R.seen); if (j) (rows[c.kind] = rows[c.kind] || []).push(j); });
  const line = { rig: rs, net: n, kbit: +a.kbit.toFixed(0) };
  for (const [k, l] of Object.entries(rows)) { const m = (f) => l.reduce((s, r) => s + r[f], 0) / l.length; line[k] = { late: +m("late").toFixed(0), off: +m("off").toFixed(1), off95: +m("off95").toFixed(0), jerk: +m("jerk").toFixed(3), back: +m("back").toFixed(1) }; }
  out.push(line);
}
if (JSONOUT) console.log(JSON.stringify(out));
else for (const l of out) { console.log(`${l.rig}  ${l.net}  ${l.kbit} kbit`); for (const k of ["foe", "runner", "driver", "walker", "fleer", "car", "known"]) if (l[k]) console.log(`   ${k.padEnd(7)} late ${String(l[k].late).padStart(4)} ms   off ${l[k].off.toFixed(1).padStart(6)} / ${String(l[k].off95).padStart(4)} cm   jerk ${l[k].jerk.toFixed(3)}   back ${l[k].back.toFixed(1)} %`); }

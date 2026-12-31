#!/usr/bin/env node
/* tools/net/lag.mjs — HOW LONG WHAT ONE DOES TAKES TO BE SO FOR THE OTHER, in the real game.

     node tools/net/live.mjs --hz 60 --line 50,20,2 --query mp=1 &       (wait for READY)
     node tools/net/lag.mjs [--lines "25,10,1 50,20,2 80,40,4"] [--do foot,car,words] [--secs 20] [--json] [--raw FILE] [--pair guest,guest2]
     node tools/net/lag.mjs --read FILE                                   what --raw wrote down, judged again

   Both stand at the rally and strafe, stop, turn and shoot at each other; then both drive; words: the host
   tells twenty falls a second of somebody who is not there, and has a passer-by shoot. Two
   pages on one machine have one clock (performance.timeOrigin), so every number is one way.
     shot > hit     trigger to the blow having been dealt with on the other's machine, without the flight of the round
     shot > seen    trigger to its flash and crack there
     move > seen    he sets off or stops: 6 cm of it done here, to 6 cm of it drawn there
     told           from the beginning of the picture his place is of, to its being heard there; people: the same of the host's street
     events         every other word, from being said to being heard, those that were held up
     late           by how much time he is drawn behind the truth: the shift that fits best, two and a half seconds at a time
     by the beat    late and off without the watcher's own work on that picture: everything on his screen, he himself too, is of the picture's beginning
     off            cm between where he is drawn and where he is, in every picture
     over           cm drawn past the place he stopped at
     bytes not yet  what stood in the browser's own queue after each message
     frame, send    ms the thread was busy a picture; ms from a blow landing to its being on the wire
   All p50 / p90 / p99.                                                                       */
import { readFileSync, writeFileSync } from "node:fs";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : process.argv[i + 1]; };
const PORT = arg("port", 18720), SECS = +arg("secs", 20), LINES = arg("lines", "25,10,1 50,20,2 80,40,4").split(" "), WHAT = arg("do", "foot,car").split(","), JSONOUT = process.argv.includes("--json");
const ask = async (p, src) => { const r = await fetch(`http://localhost:${PORT}/${p}`, src == null ? {} : { method: "POST", body: src }); const t = await r.text(); if (!r.ok) throw new Error(p + ": " + t); try { return JSON.parse(t); } catch { return t; } };
const PAIR = arg("pair", "host,guest").split(",");       // (guest,guest2: what one guest is to the other, over the host)
const both = (f) => Promise.all(PAIR.map((w, i) => ask(w, typeof f === "function" ? f(i) : f)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- in the page: what is written down, once -----------------------------------
const EAR = `if (window.__lag) return 0; const N = CBZ.net, L = window.__lag = { on: false, rows: [], ev: [], work: [], queue: [] }, T = () => performance.timeOrigin + performance.now();
L.T = T; const say = (k, a, b) => { if (L.on) L.ev.push([k, T(), a, b]); };
const send = N.send; N.send = function (m) { if (L.on && m.t === "ev") m.at = Math.round(T() * 10) / 10; const t = T(), r = send.apply(this, arguments); if (L.on && m.t === "ev" && (m.e === "pvp" || m.e === "shots" && m.flash)) L.ev.push([m.e === "pvp" ? "hitSent" : "shotSent", t, m.e === "pvp" ? m.r : m.l[0][12], T() - t]); return r; };
for (const k in N._evHandlers) N._evHandlers[k].unshift((m) => m.at && say("ev", k, T() - m.at)); for (const k of ["state", "world"]) N._handlers[k].unshift((m) => say("told", k, m.n));
const hear = N._evHandlers.pvp; hear.unshift((m) => say("hitHeard", m.r, m.d));
N._evHandlers.shots.push((m) => { if (m.flash === 1 && m.l[0][0] === 0) say("shotHeard", m.l[0][12]); else for (const q of m.l) if (q[0] === 9999) say("npcHeard", q[2], q[11]); });
const said = N.onShot; N.onShot = function (o, at, w, s) { if (s && s.serial) say("fired", s.serial, L.pulled); return said.apply(this, arguments); };
window.__sent = (c, d) => { if (L.on) L.queue.push([T(), c.label, d.length || d.byteLength, c.bufferedAmount]); };      // (live.mjs: before the page has taken send for itself)
CBZ.always.push({ order: 99990, fn() {
  if (!L.on) return; const P = CBZ.player, c = P.driving && P._vehicle, R = CBZ.netRemoteActor(L.him), a = c ? c.pos : P.pos, b = R && R.at;
  L.rows.push([performance.timeOrigin + CBZ.now, T(), a.x, a.z, b ? b.x : NaN, b ? b.z : NaN, c ? c.heading : 0]); L.work.push(CBZ.frameWorkMs || 0);
} }); return 1;`;
const FOOT = (i) => `CBZ.seatExit?.(); if (CBZ.player.driving) CBZ.cityExitVehicle?.();
const P = CBZ.player, L = window.__lag, K = CBZ.keys, N = CBZ.net; await new Promise((r) => setTimeout(r, 900)); P.pos.set(773 + ${i ? 7 : -7}, CBZ.floorAt(773, -769) || .1, -769); CBZ.cityGiveWeapon("Rifle"); clearTimeout(L.a); clearTimeout(L.b); L.act = 1;
L.keep = () => { P.maxHp = P.hp = 1e5; P.dead = false; P._death = null; P.ko = 0; CBZ.game.wanted = 0; CBZ.game.cityHolstered = false; CBZ.game._copStow = null; for (let k = 0; k < CBZ.fps.rounds.length; k++) CBZ.fps.rounds[k] = 30; if (!L.act) return;
  const R = CBZ.netRemoteActor(L.him), at = R && R.at, c = CBZ.camera.position; if (at && !P.driving) { const dx = at.x - c.x, dy = at.y + 1.15 - c.y, dz = at.z - c.z; CBZ.cam.yaw = Math.atan2(-dx, -dz); CBZ.cam.pitch = -Math.atan2(dy, Math.hypot(dx, dz)); } };
if (!L.kept) { L.kept = 1; CBZ.updaters.unshift({ order: -99, fn: () => L.keep && L.keep() }); }
const go = () => { for (const k of ["w","a","s","d","shift"]) K[k] = false; if (!L.act) return; const off = P.pos.z + 769, u = Math.random(); if (Math.abs(off) > 6) K[(off > 0) === ${i ? "false" : "true"} ? "a" : "d"] = true; else if (u < .4) K.a = true; else if (u < .8) K.d = true; if (Math.random() < .4) K.shift = true; L.a = setTimeout(go, 350 + Math.random() * 900); };
const fire = () => { if (!L.act) return; L.pulled = L.T(); try { CBZ.fpsFire(true); CBZ.fpsFire(false); } catch (e) {} L.b = setTimeout(fire, 180 + Math.random() * 160); };
setTimeout(go, 500); setTimeout(fire, 1500); return P.pos.x;`;
const CAR = (i) => `const P = CBZ.player, L = window.__lag, K = CBZ.keys; clearTimeout(L.a); clearTimeout(L.b); L.act = 1; for (const k of ["w","a","s","d","shift"]) K[k] = false; CBZ.seatExit?.();
const road = (CBZ.city.arena.roads || []).filter((r) => r).map((r) => r), x = 773 + ${i ? 20 : -20}, z = -769 + ${i ? 30 : -30}; P.pos.set(x, CBZ.floorAt(x, z) || .1, z);
const c = CBZ.cityMakeCar(x, z, ${i ? 0 : 3.14}, false, null, 0, 0x224466); c.ai = false; c.stolen = true; if (CBZ.net.guest()) c._netOwned = true; CBZ.cityEnterVehicle(c, { seat: "driver" });
const go = () => { for (const k of ["w","a","s","d"]) K[k] = false; if (!L.act) return; const u = Math.random(); K[u < .8 ? "w" : "s"] = true; const v = Math.random(); if (v < .4) K.a = true; else if (v < .8) K.d = true; L.a = setTimeout(go, 400 + Math.random() * 1200); }; setTimeout(go, 1500); return P.driving;`;
const WORDS = `const L = window.__lag, N = CBZ.net, T = L.T; L.k = L.k || 0; L.act = 0; for (const k of ["w","a","s","d","shift"]) CBZ.keys[k] = false; if (!N.isHost()) return 0; clearInterval(L.c); L.c = setInterval(() => { if (L.act !== 0) return clearInterval(L.c); N.sendEv({ e: "rag", id: -7, nid: -7, p: [773.21, 1.32, -769.4], d: [0.31, 0.1, 0.95], imp: 6.2, sd: 0.4412, h: 1.27, at: [773.1, 0.1, -769.2], z: "chest" });
  if (++L.k % 3) return; const a = L.from || (L.from = { x: 0, y: 1.4, z: -762 }); a.x = 760 + (L.k % 3000) / 100; if (L.on) L.ev.push(["npcFired", T(), +a.x.toFixed(2)]); CBZ.tracer(a, { x: a.x, y: 1.2, z: -752 }, { weapon: "Pistol", shooter: { nid: 9999 }, hit: false }); }, 50); return 1;`;
const STOP = `const L = window.__lag; L.act = 0; for (const k of ["w","a","s","d","shift"]) CBZ.keys[k] = false; const o = { rows: L.rows, ev: L.ev, work: L.work, queue: L.queue, origin: performance.timeOrigin }; L.on = false; L.rows = []; L.ev = []; L.work = []; L.queue = []; return o;`;

// ---- afterwards -----------------------------------------------------------------
const q3 = (a, d = 0) => { a = a.filter(Number.isFinite).sort((x, y) => x - y); const at = (p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(d) : "-"; return { s: `${at(.5)} / ${at(.9)} / ${at(.99)}`, n: a.length, p50: +at(.5), p90: +at(.9), p99: +at(.99) }; };
function path(rows) { let i = 0; return (t) => { while (i > 0 && rows[i][0] > t) i--; while (i < rows.length - 2 && rows[i + 1][0] < t) i++; const a = rows[i], b = rows[i + 1]; if (!b || t < a[0] || t > b[0] || b[0] - a[0] > 400) return null; const f = (t - a[0]) / (b[0] - a[0]); return [a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f]; }; }
function judge(me, him) {                                                  // me: who does it; him: who sees it
  const heard = new Map(him.ev.filter((e) => e[0] === "hitHeard").map((e) => [e[2], e[1]])), flash = new Map(him.ev.filter((e) => e[0] === "shotHeard").map((e) => [e[2], e[1]])), sent = new Map(me.ev.filter((e) => e[0] === "hitSent").map((e) => [e[2], e]));
  const o = { late: [], lateBeat: [], offBeat: [], told: [], people: [], words: {}, hit: [], total: [], seen: [], wire: [], land: [], say: [], off: [], move: [], over: [], work: me.work, queue: me.queue.map((q) => q[3]), lost: 0, shots: 0 };
  for (const e of me.ev) if (e[0] === "fired") { const h = heard.get(e[2]), s = flash.get(e[2]), w = sent.get(e[2]); o.shots++; if (s) o.seen.push(s - e[3]); if (w) { o.land.push(w[1] - e[3]); o.say.push(w[3]); if (h) { o.wire.push(h - w[1]); o.total.push(h - e[3]); } else o.lost++; } }
  for (const e of him.ev) if (e[0] === "told") (e[2] === "state" ? o.told : o.people).push(e[1] - e[3] - me.origin);
  for (const e of him.ev) if (e[0] === "ev") (o.words[e[2]] ||= []).push(e[3]);
  const fired = new Map(me.ev.filter((e) => e[0] === "npcFired").map((e) => [e[2], e[1]])); for (const e of him.ev) if (e[0] === "npcHeard" && fired.has(e[2])) (o.words["a passer-by's shot, seen"] ||= []).push(e[1] + e[3] - fired.get(e[2]));
  const at = path(me.rows); for (const r of him.rows) { const p = at(r[1]); if (p && Number.isFinite(r[4])) o.off.push(Math.hypot(r[4] - p[0], r[5] - p[1]) * 100); const b = at(r[0]); if (b && Number.isFinite(r[4])) o.offBeat.push(Math.hypot(r[4] - b[0], r[5] - b[1]) * 100); }
  for (const [col, to] of [[1, o.late], [0, o.lateBeat]])
  for (let t = me.rows[0]?.[1]; t < me.rows.at(-1)?.[1]; t += 2500) {
    const R = him.rows.filter((r) => r[1] >= t && r[1] < t + 2500 && Number.isFinite(r[4])); let best = 0, least = Infinity, most = 0;
    for (let ms = -100; ms <= 1000; ms += 10) { let e = 0, n = 0; for (const r of R) { const p = at(r[col] - ms); if (p) { e += Math.hypot(r[4] - p[0], r[5] - p[1]); n++; } } if (n > 9) { e /= n; most = Math.max(most, e); if (e < least) { least = e; best = ms; } } }
    if (most > least + .3) to.push(best);                               // (who stood still is on time at any shift)
  }
  // every setting off, turn and stop
  const M = me.rows, H = him.rows, v = (R, i, a, b) => { const p = R[i - 1], q = R[i], ms = q[0] - p[0]; return ms > 0 ? [(q[a] - p[a]) / ms * 1000, (q[b] - p[b]) / ms * 1000] : [0, 0]; };
  for (let i = 8, busy = 0; i < M.length - 30; i++) {
    if (M[i][0] < busy) continue; const a = v(M, i - 1, 2, 3), b = v(M, i + 1, 2, 3); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1.6 || Math.hypot(...a) > 25) continue;
    const t0 = M[i - 1][0], x0 = M[i - 1][2], z0 = M[i - 1][3], dev = (t, x, z) => Math.hypot(x - x0 - a[0] * (t - t0) / 1000, z - z0 - a[1] * (t - t0) / 1000); busy = t0 + 330;
    const m = M.find((r) => r[0] > t0 && dev(r[0], r[2], r[3]) > .06); if (!m) continue;
    const k = H.findIndex((r) => r[1] >= t0); if (k < 1) continue; const e = H[k], ex = e[4] - x0 - a[0] * (e[1] - t0) / 1000, ez = e[5] - z0 - a[1] * (e[1] - t0) / 1000;
    const s = H.slice(k).find((r) => r[1] < t0 + 700 && Math.hypot(r[4] - x0 - a[0] * (r[1] - t0) / 1000 - ex, r[5] - z0 - a[1] * (r[1] - t0) / 1000 - ez) > .06); if (s) o.move.push(s[1] - m[0]);
    if (Math.hypot(...b) < .3) { const l = Math.hypot(...a); if (l > 1) { const end = M.filter((r) => r[0] > t0 && r[0] < t0 + 330).at(-1); if (end) o.over.push(Math.max(0, ...H.filter((r) => r[1] > t0 && r[1] < t0 + 400).map((r) => ((r[4] - end[2]) * a[0] + (r[5] - end[3]) * a[1]) / l * 100))); } }
  }
  return o;
}
if (arg("read")) { const d = JSON.parse(readFileSync(arg("read"))); for (const [n, a, b] of [["host seen by guest", d.host, d.guest], ["guest seen by host", d.guest, d.host]]) { const o = judge(a, b); console.log(n); for (const k of ["total", "land", "wire", "seen", "told", "people", "move", "late", "lateBeat", "off", "offBeat", "over", "work"]) if (o[k].length) console.log("  " + k.padEnd(8), q3(o[k]).s, " n " + o[k].length); } process.exit(0); }
const all = []; let warm = 15000;                                       // (the first seconds of a page are its loading, not its play)
await both(EAR); { const ids = await both("CBZ.net.id"); await both((i) => `window.__lag.him = ${ids[1 - i]}`); } await ask("host", `CBZ.game.elapsed`);
for (const what of WHAT) for (const line of LINES) {
  await ask("line/" + line); await both(what === "car" ? CAR : what === "words" ? WORDS : FOOT); await wait(warm); warm = 3500; await ask("wire"); await both(`window.__lag.on = true`);
  await wait(SECS * 1000); const wire = await ask("wire"), [h, g] = await both(STOP); if (arg("raw")) writeFileSync(`${arg("raw")}-${what}-${line}.json`, JSON.stringify({ host: h, guest: g }));
  for (const [name, a, b] of [[`${PAIR[0]} seen by ${PAIR[1]}`, h, g], [`${PAIR[1]} seen by ${PAIR[0]}`, g, h]]) {
    const o = judge(a, b), R = { what, line, name }; for (const k of ["total", "wire", "seen", "land", "say", "told", "people", "move", "late", "lateBeat", "off", "offBeat", "over", "work", "queue"]) R[k] = q3(o[k], k === "say" ? 2 : 0); R.words = {}; for (const k in o.words) R.words[k] = q3(o.words[k]); R.words.all = q3(Object.values(o.words).flat()); R.shots = o.shots; R.lost = o.lost; R.fps = +(a.rows.length / SECS).toFixed(0); all.push(R);
    if (!JSONOUT) { console.log(`${what}  line ${line}  ${name}  (${R.fps} pictures/s)`); const row = (n, k, u) => R[k].n && console.log(`   ${n.padEnd(26)} ${R[k].s.padStart(18)} ${u}   n ${R[k].n}`);
      row("shot > hit", "total", "ms"); row("  of it: till it lands", "land", "ms"); row("  of it: on the way", "wire", "ms"); row("shot > seen", "seen", "ms"); row("told where he is", "told", "ms"); row("told of the people", "people", "ms"); row("move > seen", "move", "ms"); row("late", "late", "ms"); row("  by the beat", "lateBeat", "ms"); row("off", "off", "cm"); row("  by the beat", "offBeat", "cm"); row("over", "over", "cm"); row("frame", "work", "ms"); row("send", "say", "ms"); row("bytes not yet sent", "queue", "B"); for (const k in R.words) console.log(`   event ${k.padEnd(24)} ${R.words[k].s.padStart(18)} ms   n ${R.words[k].n}`); if (R.lost) console.log("   hits never heard: " + R.lost); }
  }
  if (!JSONOUT) console.log("   wire " + JSON.stringify(wire) + "\n");
}
if (JSONOUT) console.log(JSON.stringify(all));

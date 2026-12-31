// The clock, the track and the sender of net.js, without a GPU or a broker.
import { strict as assert } from "node:assert";
import vm from "node:vm";
import { readFileSync } from "node:fs";

let now = 0;
const tick = new Map(), sent = [];
const CBZ = {
  game: { mode: "city", state: "playing" },
  player: { pos: { x: 0, y: 0, z: 0 } },
  onAlways: (priority, fn) => tick.set(priority, fn), onUpdate: (priority, fn) => tick.set(priority, fn),
};
vm.runInNewContext(readFileSync(new URL("../src/net/net.js", import.meta.url), "utf8"),
  { window: { CBZ }, performance: { now: () => now } });
const net = CBZ.net, near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, a + " is not " + b);
// what is on the screen after some pictures without a new word
const settle = (track, t, ms = 400) => { let s; for (let i = 0; i <= ms; i += 10) s = track.at(t, 0.01); return s; };

// ---- carried on from the last word, and not for ever ------------------------
{
  const man = net.track("foot");
  assert.equal(man.at(0), null);
  man.push(0, { x: 0, z: 0 }); man.push(25, { x: 0.125, z: 0 });
  near(man.at(25).x, 0.125); near(man.at(45).x, 0.225);        // 5 m/s, 20 ms on
  near(man.at(25, 0, 40).x, 0.325);                            // his words take 40 ms: he is that much further
  near(man.at(25, 0, 900).x, 0.125 + 5 * net.ways.foot.ahead / 1000);
  near(man.at(12.5).x, 0.0625);                                // between two words
  const far = man.at(60000).x; assert.ok(far > 0.5 && far <= 0.125 + 5 * (net.ways.foot.good + net.ways.foot.fade) / 1000 + 1e-9);
  man.push(20, { x: 9, z: 9 }); assert.equal(man.last().n, 25);              // a late word is no news
  man.push(50, { x: 200, z: 0 }); near(man.at(50, 0.016).x, 200);            // elsewhere altogether: there he is
  man.push(75, { x: 200.1, z: 0, stop: true }); near(man.at(120, 0.016).x, 200.1);
  man.clear(); assert.equal(man.at(120), null);
  const jump = net.track("foot");                              // up a stair is carried on, a fall is not run through the floor
  jump.push(0, { x: 0, y: 5, z: 0 }); jump.push(25, { x: 0, y: 4.5, z: 0 }); assert.ok(jump.at(85).y > 4.5 - 3 * 0.0601);
}
// ---- the pace he says he runs at is not the pace he goes at -----------------
{
  const r = net.track("foot"), say = (n, x, s, z = 0) => r.pushScalar(n, x, 0, z, 0, s, 0, false);
  say(0, 0, 8); say(25, 0.2, 8); say(50, 0.4, 8); near(r.at(70).x, 0.56);
  say(75, 0.44, 8); say(100, 0.44, 8); near(settle(r, 500).x, 0.44, 1e-3);   // at a wall, still pushing
  say(350, 0.44, 8); say(600, 0.44, 8); say(625, 0.5, 8);
  assert.ok(r.at(645, 0.016).x < 0.56);
  say(650, 0.63, 8); say(675, 0.63, 8, 0.2); near(settle(r, 700).z, 0.4, 1e-3);                   // a corner
  say(700, 0.63, 8, 0.05); assert.ok(settle(r, 725).z < 0);                                       // and back at once
  const idle = net.track("foot");                              // he stood a quarter of a second between words, then set off: that quarter is not his pace
  idle.push(0, { x: 0, z: 0 }); idle.push(300, { x: 0.3, z: 0, s: 0 }); near(idle.at(320).x, 0.36);
}
// ---- a car on a bend is drawn on the bend ------------------------------------
{
  const car = net.track("car"), R = 20, v = 14, on = (t) => { const a = t / 1000 * v / R; return { x: R * Math.sin(a), z: R * Math.cos(a), h: a, v }; };
  for (let n = 0; n <= 500; n += 100) car.push(n, on(n));
  const c = car.at(600), at = on(600); assert.ok(Math.hypot(c.x - at.x, c.z - at.z) < 0.12, "off the bend by " + Math.hypot(c.x - at.x, c.z - at.z));
}
// ---- whatever the line does, a man who runs straight on is seen to ----------
for (const rate of [30, 60, 120]) for (const [every, wait, spread] of [[25, 3, 3], [33, 55, 20], [50, 90, 45]]) {
  const man = net.track("foot"), clock = net.clock(), post = [], pace = []; let last = null;
  for (let n = 0, i = 0; n < 10000; n += every, i++) if (i % 17 !== 5) post.push([n + wait + spread * (0.5 + 0.5 * Math.sin(n * 0.103)), n]);
  post.sort((a, b) => a[0] - b[0]);
  for (let f = 0; f < rate * 10; f++) {
    const t = f * 1000 / rate;
    while (post.length && post[0][0] <= t) { const [at, n] = post.shift(); now = at + 5000; clock.heard(n); man.push(n, { x: Math.round(n * 0.7) / 100, z: 0, s: 7 }); }
    now = t + 5000; const s = man.at(clock.time(), 1 / rate); if (!s) continue;
    if (last !== null && t > 600) pace.push((s.x - last) * rate);
    last = s.x;
  }
  assert.ok(Math.min(...pace) > 4 && Math.max(...pace) < 10, `a steady 7 m/s was seen as ${Math.min(...pace).toFixed(1)} to ${Math.max(...pace).toFixed(1)} (${rate} pictures, words every ${every} ms)`);
}
// ---- a round that lands between two pictures ----------------------------------
{
  const man = net.track("foot"); let far = 0;
  for (let i = 0, x = 0, z = 0, T = 0; i < 400; i++) {
    const t = i * 25; if (i % 9 < 5) x += 0.17; else z -= 0.15;
    man.pushScalar(t, x, 0, z, 0, i % 31 < 4 ? 0 : 6, 0, false);
    const ms = 9 + i % 28; if (!i) man.at(T, 0.016, 40);
    const p = man.peek(ms), q = man.at(T += ms, ms / 1000, 40); far = Math.max(far, Math.hypot(p.x - q.x, p.z - q.z));
    if (T > t + 60) T = t + 60; if (T < t - 40) T = t - 40; man.at(T, 0, 40);
  }
  assert.ok(far < 1e-9, "he is " + far + " m from where the next picture has him");
}
// ---- what time it is with him -------------------------------------------------
{
  const c = net.clock(); let was = -Infinity;
  for (let i = 0; i < 400; i++) { now = 1e5 + i * 25 + (i % 4) * 6; c.heard(i * 25); const t = c.time(); assert.ok(t > was); was = t; }
  assert.ok(Math.abs(c.baseline() - 1e5) < 3);                 // (by the quickest word, not by the usual one)
  const l = net.clock(); now = 2e5; l.heard(1e5 - 3000); l.time(); now += 16; l.heard(1e5 + 16); near(l.time(), 1e5 + 16, 1);      // (the first word lay three seconds while the page was loading)
  assert.equal(c.trip(), 0); c.mate(-1e5 + 80); assert.ok(Math.abs(c.trip() - 40) < 2); c.mate(5e6); assert.equal(c.trip(), 0);
}
console.log("Prediction, its bounds, walls, corners, bends, jitter and the clock passed.");

// ---- when he speaks ------------------------------------------------------------
net.active = true;
net.ws = { readyState: 1, send: s => sent.push(JSON.parse(s)) };
const send = () => { now += 30; tick.get(52.1)(0.03); };
send(); CBZ.player.pos.x = 1; send(); send(); send(); send();
assert.deepEqual(sent.map(s => s.p[0]), [0, 1, 1]);
now += 250; send(); assert.equal(sent.length, 4);
CBZ.wallDt = 1 / 60;
const frame = () => { now += 1000 / 60; CBZ.now = now; now += 4; tick.get(52.1)(CBZ.wallDt * 0.06); now -= 4; };
frame(); frame(); frame(); frame();
let before = sent.length;
CBZ.player.pos.x = 2; frame(); assert.equal(sent.length, before + 1);
near(sent.at(-1).n, CBZ.now, 0.5);                             // (by the beat of the picture he was moved in, not by when the word left)
// Eight in the room: twenty a second while he runs on, and at once when he turns.
for (let i = 2; i < 9; i++) net.players.set(i, {});
const run = (vx, vz, n) => { const b = sent.length; for (let i = 0; i < n; i++) { CBZ.player.pos.x += vx / 60; CBZ.player.pos.z += vz / 60; frame(); } return sent.length - b; };
CBZ.player.speed = 7; run(7, 0, 60); const steady = run(7, 0, 60); assert.ok(steady >= 18 && steady <= 24, steady + " words in a second of running on");
before = sent.length; run(0, 7, 2); assert.ok(sent.length > before, "a turn waits for its turn"); 
const wild = (() => { let n = 0; for (let i = 0; i < 20; i++) n += run(i % 2 ? 7 : -7, 0, 3); return n; })(); assert.ok(wild <= 60);
// His own feet are told before the street is worked out, once a picture; what pushes him after that, at its end.
for (let i = 2; i < 9; i++) net.players.delete(i);
const early = (push) => { now += 1000 / 60; CBZ.now = now; now += 3; CBZ.player.pos.x += 0.1; const b = sent.length; tick.get(11.9)(1 / 60); const a = sent.length; now += 40; CBZ.player.pos.x += push; tick.get(52.1)(1 / 60); now -= 43; return [a - b, sent.length - a]; };
for (let i = 0; i < 6; i++) early(0);
let words = [0, 0]; for (let i = 0; i < 30; i++) { const w = early(0); words[0] += w[0]; words[1] += w[1]; } assert.ok(words[0] >= 18 && words[1] === 0, "words " + words);
early(0.2); words = [0, 0]; for (let i = 0; i < 30; i++) { const w = early(0.2); words[0] += w[0]; words[1] += w[1]; } assert.ok(words[0] === 0 && words[1] >= 18, "words " + words);
assert.ok(sent.every((m, i) => !i || m.n > sent[i - 1].n));
console.log("Idle heartbeat, beat stamps, hit-stop cadence and words out of turn passed.");

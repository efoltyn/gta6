#!/usr/bin/env node
/* tools/speech-overhead-check.mjs — pure-node check of the one mouth
   (systems/speech.js): few words, narration dropped, no inner monologue, one
   line per speaker, nearest three win, off-screen important lines ride the
   edge. Also asserts no source file still writes to a removed speech surface.
       node tools/speech-overhead-check.mjs */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.log(`  FAIL ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); }
  else console.log(`  ok   ${name}`);
};

// ---- a tiny DOM + THREE stand-in --------------------------------------------
function el() {
  const e = { children: [], style: { setProperty() {} }, parentNode: null, textContent: "", id: "",
    classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, toggle(c, on) { on ? this.s.add(c) : this.s.delete(c); }, contains(c) { return this.s.has(c); } },
    setAttribute() {}, appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; } };
  return e;
}
const body = el();
class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  // camera at origin looking down -z, 90 deg fov-ish
  project() { const d = -this.z; if (d <= 0) { this.x = -this.x / 1e-3; this.y = 0; this.z = 2; return this; } this.x = this.x / d; this.y = (this.y - 1.6) / d; this.z = 0.5; return this; } }
const always = [];
const CBZ = { game: { mode: "city", state: "playing" }, player: { pos: new V3(0, 0, 0) },
  camera: { position: new V3(0, 1.6, 3), updateMatrixWorld() {} },
  onAlways: (o, f) => always.push(f) };
const sandbox = { window: { CBZ, innerWidth: 1000, innerHeight: 800 }, document: { body, createElement: el, getElementById: () => null }, THREE: { Vector3: V3 }, Math, String, Object };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(ROOT, "src/systems/speech.js"), "utf8"), sandbox);
const S = CBZ.speech;
const ped = (x, z, name) => ({ pos: new V3(x, 0, z), name });

check("a short line is one breath", S.pieces("Get out of my face.").join("|"), "Get out of my face.");
check("a long one is cut between sentences, and nothing is lost", S.pieces("You owe me. I want it by tonight, or your cousin finds out what you did last week. I mean it.").join("|"), "You owe me. I want it by tonight, or your cousin finds out what you did last week.|I mean it.");
check("a quotation stays in one breath", S.pieces("I called him twice this morning about the bill and he finally wrote back to me. He said \"No. Ask me again next week.\"").join("|"), "I called him twice this morning about the bill and he finally wrote back to me.|He said \"No. Ask me again next week.\"");
check("a sentence longer than a breath is still said", S.pieces("If you ever see that guy again tell him I still have his jacket and I am not giving it back to him").join(" ").length, 98);
check("words strips Name: and quotes", S.words('Marcus: "Yard is open."', { name: "Marcus" }), "Yard is open.");
check("the player does not narrate himself", S.say(CBZ.player, "I should find a car."), false);
check("third-person narration is dropped", S.say(ped(1, -4, "Marcus"), "Marcus backs off."), false);
check("a man near you speaks", S.say(ped(1, -4, "Marcus"), "Back off."), true);
check("out of earshot is silent", S.say(ped(0, -40, "Far"), "Hey!"), false);
const a = ped(-1, -5, "A"), b = ped(2, -6, "B"), c = ped(3, -9, "C"), d = ped(0, -12, "D");
S.clear();
S.say(a, "One."); S.say(a, "Two.");
check("one line per speaker", S.audit().live, 1);
S.say(b, "Hi."); S.say(c, "Yo.");
check("three on screen", S.audit().live, 3);
check("a farther fourth is refused", S.say(d, "Hey."), false);
check("a nearer fourth replaces the farthest", S.say(ped(0.5, -2, "E"), "Move."), true);
check("still three", S.audit().live, 3);

/* THE ANSWERS HAVE THEIR PLACE (page run 2026-12-22, a phone: the caller's words
   read through the button "Stop them"). A phone's screen, the row of answers a
   thumb high above the stick. */
{
  const W = sandbox.window, was = [W.innerWidth, W.innerHeight]; W.innerWidth = 393; W.innerHeight = 852;
  const A = { left: 86, top: 550, right: 308, bottom: 596 }; let up = null; CBZ.campaignUI = { answersRect: () => up };
  const size = (n) => { const c = body.children[0] && body.children[0].children; for (const e of c || []) { e.offsetWidth = 150; e.offsetHeight = 58; } return c; };
  const box = (e) => { const m = /translate\((-?\d+)px,(-?\d+)px\).*scale\(([\d.]+)\)/.exec(e.style.transform), k = +m[3]; return { l: +m[1] - 75 * k, r: +m[1] + 75 * k, t: +m[2] - 58 * k, b: +m[2] }; };
  const over = (p, q) => p.l < q.right && p.r > q.left && p.t < q.bottom && p.b > q.top, whole = (p) => p.l >= 0 && p.r <= 393 && p.t >= 0;
  const step = (n) => { for (let i = 0; i < n; i++) for (const f of always) f(0.05); };
  step(1);                                     // (the first tick finds out what game this is and starts clean)
  // the telephone on the desk behind him: its words ride the left edge at the buttons' height
  for (const [name, at] of [["behind the buttons", [0, -0.2, -3]], ["at the left edge", [-9, -0.6, -4]], ["behind your back", [-3, 0.4, 5]]]) {
    S.clear(); up = null; const v = { name: "Director Holm", pos: new V3(...at), headY: 0.1 }; S.say(v, "They want to pay you back.", { secs: 4, force: true, important: true, asking: true }); size(); step(1);
    up = A; step(2); const b = box(size()[0]); check("answers up, he is " + name + ": the words stand clear of them, whole", [over(b, A), whole(b)], [false, true]);
  }
  S.clear(); const p1 = { name: "A", pos: new V3(0, -0.2, -3), headY: 0.1 }, p2 = { name: "B", pos: new V3(0.2, -0.2, -3), headY: 0.1 }; S.say(p1, "One line.", { force: true, important: true }); S.say(p2, "Another line.", { force: true, important: true }); size(); step(2);
  { const [x, y] = size().map(box); check("two of them: one above the other", [over(x, A), over(y, A), x.t < y.b && x.b > y.t], [false, false, false]); }
  S.clear(); S.say(p1, "Do we stop them?", { secs: 2, force: true, important: true, asking: true }); size(); step(400); check("the question is still there after 20 s, while it waits for its answer", S.audit().live, 1);
  up = null; step(60); check("answered: it goes", S.audit().live, 0);
  S.say(p1, "Fine.", { secs: 2, force: true, important: true }); up = A; step(60); check("a line that asks nothing does not stay", S.audit().live, 0);
  W.innerWidth = was[0]; W.innerHeight = was[1]; CBZ.campaignUI = null; S.clear();
}
/* THE CARD HAS ITS PLACE TOO (page run 2026-12-22, the chop shop: "Mind the
   door" written across the card's last line). The card stands beside the man
   who speaks (city/interactions.js), so his own words reach into it. */
{
  const size = () => { const c = body.children[0].children; for (const e of c) { e.offsetWidth = 210; e.offsetHeight = 22; } return c; }, box = (e) => { const m = /translate\((-?\d+)px,(-?\d+)px\).*scale\(([\d.]+)\)/.exec(e.style.transform), k = +m[3]; return { l: +m[1] - 105 * k, r: +m[1] + 105 * k, t: +m[2] - 22 * k, b: +m[2] }; };
  const over = (p, q) => p.l < q.right && p.r > q.left && p.t < q.bottom && p.b > q.top, man = { name: "Ray", pos: new V3(0, -0.1, -4), headY: 0.1 }; let card = null; CBZ.interactCardBox = () => card;
  for (const [name, C] of [["beside him", { left: 540, top: 380, right: 720, bottom: 560 }], ["to his left", { left: 280, top: 380, right: 460, bottom: 560 }], ["over him, as wide as the words", { left: 390, top: 4, right: 610, bottom: 540 }]]) {
    S.clear(); card = null; S.say(man, "Mind the door. This one is hot.", { secs: 4, force: true }); size(); for (const f of always) f(0.05); const free = box(size()[0]); card = C; for (const f of always) f(0.05); const b = box(size()[0]);
    check("the card is " + name + ": his words were in it, and stand clear of it, whole", [over(free, C), over(b, C), b.t >= 0 && b.l >= 0 && b.r <= 1000 && b.b <= 800], [true, false, true]);
  }
  S.clear(); card = { left: 20, top: 20, right: 200, bottom: 200 }; S.say(man, "All good.", { force: true }); size(); for (const f of always) f(0.05); const a = box(size()[0]); card = null; for (const f of always) f(0.05); check("a card somewhere else moves nothing", box(size()[0]), a);
  CBZ.interactCardBox = null; S.clear();
}
check("a phone voice shows", S.phone("Where are you?"), true);
for (let i = 0; i < 300; i++) always.forEach((f) => f(1 / 60));
check("lines age out", S.audit().live, 0);

// ---- no source builds, styles or writes a removed speech surface -------------
// Every surface that ever showed a person's words anywhere but over his head.
// Each was deleted; a hit here means one is being rebuilt. Scanned: src/,
// css/, games/, index.html, disaster.html. Comment lines are skipped.
const DEAD_SURFACES = [
  // the subtitle desk and the three old speech bands
  /CBZ\.subtitles\b/, /\bsubtitlebus\b/,
  /\bcitySpeech\b/, /\bprisonSpeech\b/, /\bpinteractSay\b/,
  /world-subtitle(-line)?\b/, /pi-subtitle-line\b/, /\.hm-sub\b|["' ]hm-sub["' ]/,
  // the campaign's line box (only the reply buttons survive)
  /campaign-dialogue-(line|speaker|text)\b/,
  // the police gun-stop narration on the interaction card
  /\bstopSetNote\b|\bstopNote\(/,
  // Desert Warlord's road-card prose (the band's leader says it now)
  /\bwl-evrail\b/,
  // the venue games' narrator helpers (a staffer says it, or nobody does)
  /\bfunction feedNear\b/, /\bopenObjectives\b/,
];
const hits = [];
function scanFile(p) {
  // blank out block comments (keeping line numbers): a note that NAMES a dead
  // surface ("Replaces: #citySpeech") is history, not a rebuild
  const src = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
  src.split("\n").forEach((l, i) => {
    if (/^\s*(\/\/|\*|\/\*|<!--)/.test(l)) return;
    const code = l.replace(/\s\/\/\s.*$/, "");   // a trailing note about a dead surface is not a hit
    for (const re of DEAD_SURFACES) if (re.test(code)) { hits.push(`${p.slice(ROOT.length + 1)}:${i + 1} ${re}`); break; }
  });
}
function walk(p) {
  let st; try { st = statSync(p); } catch (_) { return; }
  if (st.isDirectory()) {
    for (const f of readdirSync(p)) { if (f === "vendor" || f === "node_modules") continue; walk(join(p, f)); }
  } else if (/\.(js|mjs|html|css)$/.test(p)) scanFile(p);
}
["src", "css", "games", "index.html", "disaster.html"].forEach((f) => walk(join(ROOT, f)));
check("no code builds, styles or writes a removed speech surface", hits, []);

// the standalone draft pages whose rules now live in src/games/*.js
const drafts = ["games/police.html", "games/casino.html", "games/airport.html", "games/boxing.html"]
  .filter((f) => { try { statSync(join(ROOT, f)); return true; } catch (_) { return false; } });
check("the dead standalone drafts stay deleted", drafts, []);

console.log(failed ? `\nSPEECH: ${failed} FAILED` : "\nSPEECH: ok");
process.exit(failed ? 1 : 0);

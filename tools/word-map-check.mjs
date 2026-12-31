#!/usr/bin/env node
/* EVERY WORD ON EVERY KIND OF PERSON, in both games, on the keys and by the thumb.
     node tools/word-map-check.mjs [--print]      (four worlds: Gang City / Frontier x desktop / phone)
   Puts one of each kind before the player as he is: a stranger, a guard, an officer, a soldier, a keeper, a gang's man, a
   man of one's own, the President's staff and his agents; standing, in the hands, out cold, dead, cuffed, under a gun; and
   asks with the real registrations what stands on his card, all the way down. Fails on what tools/lib/word-map.js faults()
   calls dumb, on a hold without its throws, on an Order that is not Kill, Detain, Fire. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const me = fileURLToPath(import.meta.url), args = process.argv.slice(2);
if (!args.includes("--one")) {
  const runs = []; for (const f of [[], ["--frontier"]]) for (const d of [[], ["--phone"]]) runs.push(["--one", ...f, ...d, ...args]);
  const one = (a) => new Promise((ok) => { const p = spawn(process.execPath, [me, ...a], { stdio: ["ignore", "pipe", "pipe"] }); let o = ""; p.stdout.on("data", (b) => { o += b; }); p.stderr.on("data", (b) => { o += b; }); p.on("close", (c) => ok({ c, o })); });
  let bad = 0; for (let i = 0; i < runs.length; i += 2) for (const r of await Promise.all(runs.slice(i, i + 2).map(one))) { process.stdout.write(r.o); if (r.c) bad++; }
  process.exit(bad ? 1 : 0);
}
const { loadGame } = await import("./lib/city-node.mjs"); const frontier = args.includes("--frontier"), phone = args.includes("--phone");
const { CBZ: C, THREE: T, print } = loadGame({ frontier, device: phone ? "phone" : "desktop" }); await import("./lib/word-map.js");
const W = globalThis.wordMap || globalThis.window.wordMap, I = C.interactions, root = new T.Group(), where = (frontier ? "Frontier" : "Gang City") + (phone ? ", phone" : ", desktop");
C.scene.add(root); C.touchMode = phone; Object.assign(C.game, { mode: "city", state: "playing" });
C.city.arena = { root, lots: [], roads: [], shopLots: [], groundHeightAt: () => 0 }; C.cityWorldEnsure(); C.player.pos.set(0, 0, 0); C.cityPlayerLevel = () => 40;
let pres = false; const land = { kind: "country", id: "republic", rec: { kind: "country", id: "republic" } }; C.gov.holds = () => pres ? land : null;

const at = [0]; function person(job, more, cop) {
  const t = C.cityMakePed(0, -1, () => .51, { job, armed: false, allowVisibleSpawn: true }); root.add(t.group); t.pos.set(0, 0, -1); t.group.position.copy(t.pos); t.group.rotation.y = 0; if (cop) t.kind = "cop"; Object.assign(t, more || {}); (cop ? C.cityCops : C.cityPeds).push(t); at[0]++; return t;
}
const gone = (t) => { for (const L of [C.cityPeds, C.cityCops]) { const i = L.indexOf(t); if (i >= 0) L.splice(i, 1); } root.remove(t.group); };
let fails = 0, cards = 0; const say = [];
function look(who, state, t, o) {
  I.choose && I.choose(null); C.now = (C.now || 0) + 5000; if (C.cityOrders2.claim) C.cityOrders2.claim(() => 0); const tree = W.card(C, t, Object.assign({ stay: true }, o)), F = W.faults(tree, o); cards++;
  if (args.includes("--print")) say.push("== " + who + ", " + state + "\n" + W.print(tree)); if (F.length) { fails++; say.push("FAIL " + where + ", " + who + ", " + state + ": " + F.join("; ") + "\n" + W.print(tree, "   ")); } return tree;
}
const need = (ok, what, tree) => { if (!ok) { fails++; say.push("FAIL " + where + ", " + what + "\n" + W.print(tree || [], "   ")); } };
const top = (tree) => tree.map((e) => e.label), under = (tree, w) => { const e = tree.find((x) => x.label === w); return e && e.kids ? e.kids.map((k) => k.label) : null; };

// in the hands: the hold is staged on the verb session everything asks
const HV = C.handVerbs, held0 = HV.held; function inHands(t, kind, f) { const V = C.verbs, s0 = V.sessionOf, h0 = V.holding; HV.held = () => ({ t, kind: kind || "hold" }); t.restraint = { state: "grappled", by: "player", t: 99 }; try { return f(); } finally { HV.held = held0; t.restraint = null; V.sessionOf = s0; V.holding = h0; } }
const KINDS = {
  stranger: () => person("citizen"), guard: () => person("guard", { kind: "security" }), "rival gang's man": () => person("citizen", { gang: (C.cityGangs || [{ id: "vipers" }])[0]?.id || "vipers", kind: "gang" }),
  officer: () => person("police officer", null, true), soldier: () => person("soldier", { organization: "military" }), "press secretary": () => staff("press"), "chief of staff": () => staff("chief"), agent: () => person("secret service", { _protUnit: "mansion", _iOnly: true, armed: true, weapon: "Pistol" }),
};
// (one of the President's people, with the words his own file hangs on him: city/president_staff.js wire)
function staff(role) { const t = person("aide", { _presStaff: role, _iOnly: true }); I.registerFor(t, { id: "pres-dismiss-" + role, prio: 6, wheel: true, campaignSafe: true, forceYes: true, label: "Fire", canShow: (q) => pres && !q.dead, onSelect() {} }); return t; }

for (const [who, make] of Object.entries(KINDS)) for (const role of ["nobody", "president"]) {
  pres = role === "president"; const his = /secretary|chief|agent/.test(who); if (his && !pres) continue; const label = who + " (" + role + ")";
  const helper = pres ? person("secret service", { _protUnit: "mansion", _iOnly: true, armed: true, weapon: "Pistol" }) : null; if (helper) { helper.pos.set(2, 0, 1); helper.group.position.copy(helper.pos); }
  const t = make(); let tree = look(label, "standing", t);
  need(top(tree).includes("Grab"), label + ": no Grab", tree);
  if (pres) { const L = under(tree, "Order"); need(!!L, label + ": no Order", tree); if (L) { need(L[0] === "Kill" && L[1] === "Detain", label + ": Order is " + L.join(", "), tree); need(his ? L[2] === "Fire" && L.length === 3 : !L.includes("Fire"), label + ": Order is " + L.join(", "), tree); } }
  t.group.rotation.y = Math.PI; look(label, "his back to you", t); t.group.rotation.y = 0;
  tree = inHands(t, "hold", () => look(label, "in your hands", t, { held: true })); for (const w of [/throw|slam|put down/i, /drop|let go/i, /carry|put in/i]) need(top(tree).some((l) => w.test(l)), label + " in your hands: no " + w, tree);
  if (who !== "officer") need(top(tree).some((l) => /^rob$/i.test(l)), label + " in your hands: no Rob", tree); need(!top(tree).some((l) => /fire|order|threaten/i.test(l)), label + " in your hands: words of the street", tree);
  tree = inHands(t, "carry", () => look(label, "over your shoulder", t, { held: true })); need(top(tree).some((l) => /throw|slam/i.test(l)), label + " over your shoulder: no Throw", tree);
  t.ko = 30; look(label, "out cold", t); t.ko = 0;
  t.restraint = { state: "cuffed", by: "player", t: 9 }; tree = look(label, "cuffed", t); need(top(tree).some((l) => /cut loose|release/i.test(l)), label + " cuffed: nobody can let him go", tree); t.restraint.state = "escorted"; look(label, "marched", t); t.restraint = null;
  { const g0 = C.cityHasGun, w0 = C.cityCurrentWeapon; C.cityHasGun = () => true; C.cityCurrentWeapon = () => ({ gun: true, id: "Pistol" }); try { tree = look(label, "a gun on him", t, { gunpoint: true }); if (who !== "officer") need(tree.length > 0, label + ": a gun on him and nothing to say", tree); inHands(t, "hold", () => { tree = look(label, "in your hands, your gun out", t, { held: true }); }); need(top(tree).some((l) => /throw|slam/i.test(l)), label + " held with a gun: no Throw", tree); } finally { C.cityHasGun = g0; C.cityCurrentWeapon = w0; } }
  t.dead = true; look(label, "dead", t); t.dead = false; gone(t); if (helper) gone(helper);
}
// ---- one's own people without a seat: a man one has hired
pres = false; { const a = person("bodyguard", { recruited: true, companion: true }), t = person("citizen"); a.pos.set(2, 0, 1); let tree = look("your own man", "standing", a); need(top(tree).includes("Hold"), "your own man: no Hold", tree); a._cbzWait = true; tree = look("your own man", "holding", a); need(top(tree).includes("Follow") && !top(tree).includes("Hold"), "your own man, holding: no Follow", tree); look("stranger (you have a man with you)", "standing", t); gone(a); gone(t); }
// ---- agents: where one stands is one word at most. Beside you: Hold. Told to hold: Follow. At the house's own post: none
pres = true; { const PR = C.protection, get0 = PR.get, U = { id: "wm-detail", principal: { kind: "player" }, memberPedRefs: [] }; PR.get = (id) => id === U.id ? U : get0(id);
  const mk = (unit) => person("secret service", { _protUnit: unit, _iOnly: true, armed: true, weapon: "Pistol" }), a = mk(U.id), b = mk("mansion"), me = C.city.playerActor || C.player; b.pos.set(2, 0, 1); U.memberPedRefs.push(a);
  const place = (l) => top(l).filter((x) => /^(?:hold|guard door|follow|stand down|back)/i.test(x)), only = (l, re, why) => need(place(l).length === (re ? 1 : 0) && (!re || re.test(place(l)[0])), why, l);
  only(look("agent", "beside you", a), /^(?:hold|guard door)/i, "agent beside you: Hold alone"); a._order = { kind: "hold", t: 0, security: true }; only(look("agent", "told to hold", a), /^follow$/i, "agent told to hold: Follow alone"); a._order = null;
  only(look("agent", "on the gate", b), null, "agent on the gate: no word for where he stands"); b._order = { kind: "guard", target: me, t: 0, security: true }; only(look("agent", "from the gate, with you", b), /^(?:hold|guard door)/i, "agent from the gate, with you: Hold alone"); b._order = null;
  const t = person("citizen"); t.pos.set(4, 0, 1); a._order = { kind: "detain", force: true, target: t, t: 0 }; only(look("agent", "sent at a man", a), /^stand down$/i, "agent sent at a man: Stand down alone"); a._order = null; PR.get = get0; gone(a); gone(b); gone(t); }
const O = C.peopleWords.over(); if (O.length) { fails++; say.push("FAIL " + where + ", more words than room: " + O.join(" | ")); }
print(say.join("\n") + (say.length ? "\n" : "") + (fails ? "FAIL " : "ok   ") + where + ": " + cards + " cards" + (fails ? ", " + fails + " faults" : "")); assert.equal(fails, 0);

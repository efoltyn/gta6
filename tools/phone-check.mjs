#!/usr/bin/env node
// tools/phone-check.mjs — plain-node check of THE PHONE (no browser).
//   Loads the real city/newsroom.js, city/phone_apps.js, city/dissent.js and
//   city/phone.js into a vm with a stub world (presidency bus, warroom,
//   polity, relations, civilwar) and a stub canvas/THREE, then plays it:
//     1. take the phone out, tap the Calls tile, call the General, order war
//     2. at war: the General's airstrike goes through presidency.press
//     3. a missed call, its line and the callback (Holler has its own checks)
//     4. approval collapses: unrest, a movement with a leader, generals
//        meeting and troops moving are all on NEWS ONE (and the Chief of
//        Staff rings) BEFORE the coup fires; the coup then succeeds
//     5. the answers: relieving the General makes the next coup fail, a
//        bunker makes it split the country, an address lowers the street
// Run: node tools/phone-check.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0, passes = 0;
function ok(cond, msg) { if (!cond) { fails++; console.log("FAIL " + msg); } else passes++; }

// ---------------------------------------------------------------- stub THREE
class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } setScalar(s) { return this.set(s, s, s); } copy(v) { return this.set(v.x, v.y, v.z); } applyMatrix4() { return this; } }
class O3 {
  constructor() { this.children = []; this.parent = null; this.position = new V3(); this.rotation = new V3(); this.scale = new V3(1, 1, 1); this.userData = {}; this.visible = true; this.matrix = new M4(); }
  add(o) { for (const c of arguments) { if (c.parent) c.parent.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children.push(c); } return this; }
  remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); o.parent = null; return this; }
  traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
  updateMatrixWorld() {} updateMatrix() {}
}
class M4 { copy() { return this; } invert() { return this; } }
class Mat { constructor(o) { Object.assign(this, o || {}); } clone() { return new Mat(this); } }
const THREE = {
  Group: O3, Object3D: O3, Mesh: class extends O3 { constructor(g, m) { super(); this.geometry = g; this.material = m; } },
  BoxGeometry: class {}, PlaneGeometry: class {}, ExtrudeGeometry: class { translate() {} }, Shape: class { moveTo() {} lineTo() {} absarc() {} }, CanvasTexture: class { constructor(c) { this.image = c; } },
  MeshBasicMaterial: Mat, MeshLambertMaterial: Mat, Vector3: V3, Vector2: class { set() { return this; } }, Matrix4: M4,
  Quaternion: class {}, Euler: class {}, Raycaster: class { setFromCamera() {} intersectObject() { return []; } },
  LinearFilter: 1006, sRGBEncoding: 3001,
};
// ---------------------------------------------------------------- stub DOM
function ctx2d() {
  const c = { font: "10px sans-serif" };
  return new Proxy(c, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === "measureText") return (s) => ({ width: String(s).length * (parseInt(/(\d+)px/.exec(t.font) ? /(\d+)px/.exec(t.font)[1] : 10, 10) * 0.55) });
      if (k === "createLinearGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
const listeners = {};
const doc = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d(), style: {} }),
  exitPointerLock() {}, addEventListener() {}, body: {}, documentElement: {},
};

// ---------------------------------------------------------------- stub world
const bus = {};
const spoken = [];
const pressed = [];
const warCalls = [];
const coups = [];
let day = 0;
const newDay = [];
const countries = {
  republic: { id: "republic", kind: "country", name: "Republic of Libertas", approval: 52, treasury: 500000, govType: "democracy", office: { holder: "player", deputy: "vp1" } },
  kesh: { id: "kesh", kind: "country", name: "Kingdom of Kesh", approval: 60, treasury: 90000, govType: "monarchy", office: { holder: "k1" } },
  veridia: { id: "veridia", kind: "country", name: "Republic of Veridia", approval: 60, treasury: 90000, govType: "democracy", office: { holder: "v1" } },
};
const rels = { "kesh|republic": -50, "republic|veridia": 10 };
const rk = (a, b) => [a, b].sort().join("|");
let enemy = null, shelter = false;
const cab = { general: { name: "Marcus Hale", display: "General Hale", dead: false, loyalty: 60 }, chief: { name: "Ruth Adair", dead: false, loyalty: 60 },
  bureau: { name: "Leon Varga", display: "Director Varga", dead: false, loyalty: 60 }, police: { name: "Nadia Serrano", display: "Commissioner Serrano", dead: false, loyalty: 60 },
  treasury: { name: "Oscar Whitlock", display: "Secretary Whitlock", dead: false, loyalty: 60 } };
const staffState = {};
const always = [];
const CBZ = {
  game: { mode: "city", state: "playing" },
  CONFIG: {},
  onAlways: (o, fn) => always.push({ o, fn }), onThird: (o, fn) => always.push({ o, fn }), onUpdate: (o, fn) => always.push({ o, fn }),
  onNewDay: (fn) => newDay.push(fn),
  worldDay: () => day,
  player: { pos: { x: 0, y: 0, z: 0 }, dead: false },
  camera: new O3(),
  keys: {},
  speech: { phone: (t) => { spoken.push(t); return true; } },
  gov: { holds: () => ({ kind: "country", id: "republic", rec: countries.republic }) },
  polity: { get: (id) => countries[id] || null, list: (k) => Object.values(countries).filter((c) => c.kind === k) },
  relations: {
    get: (a, b) => rels[rk(a, b)] || 0,
    event: (a, b, kind, mag) => { const s = { trade: 1, aid: 1, insult: -1, border: -1, war: -1 }[kind]; rels[rk(a, b)] = Math.max(-100, Math.min(100, (rels[rk(a, b)] || 0) + s * mag)); return rels[rk(a, b)]; },
  },
  officials: {
    identityOf: (sid) => ({ player: { name: "Eli Foltyn" }, k1: { name: "Adar Nasser" }, v1: { name: "Clara Moreau" }, vp1: { name: "Leon Brandt" } }[sid] || { name: "Someone" }),
    titleFor: (rec) => (rec.govType === "monarchy" ? "King" : "President"),
  },
  presidency: {
    on(evt, fn) { (bus[evt] = bus[evt] || []).push(fn); },
    emit(evt, p) { for (const fn of (bus[evt] || []).concat(evt !== "*" ? (bus["*"] || []) : [])) fn(p, evt); },
    press(key) {
      pressed.push(key);
      const r = key === "strike" ? { ok: true, line: "Two jets wheel up for Keshtown." } : key === "nuke" ? { ok: false, why: "We have no warheads." } : { ok: true, why: "" };
      // presidency.js pressButton: every order that runs is an act (city/politics.js)
      if (r.ok && CBZ.politics && !/^(strike|nuke|war|peace)$/.test(key)) CBZ.politics.act(key, { by: "self" });
      CBZ.presidency.emit("order", { key, ok: !!r.ok, why: r.why || "" });
      return r;
    },
    cabinet: () => cab,
    cabinetRecord: (role) => cab[role] || null,
    staff: () => staffState,
    vacateCabinet: (role) => { cab[role].dead = true; return true; },
    fillCabinet: (role, who) => { cab[role] = { name: who.name, display: "General " + who.name.split(" ").pop(), dead: false, loyalty: who.loyalty, trait: who.trait }; return true; },
    seat: () => CBZ.gov.holds(),
    site: () => ({ cx: 5000, cz: 5000 }),
  },
  warroom: {
    nation: () => "republic",
    enemy: () => enemy,
    pick(key, options) { this.board = { key, options }; return { ok:true, picking:true }; },
    warheads: () => 0,
    nationAt: () => "republic",
    canWar: (opts) => enemy ? { ok: false, why: "We are already at war." } : { ok: true, foe: (opts && opts.foe) || "kesh", name: countries[(opts && opts.foe) || "kesh"].name },
    war(opts) {
      warCalls.push(opts && opts.foe);
      const gt = this.canWar(opts); if (!gt.ok) return gt;
      enemy = gt.foe;
      CBZ.presidency.emit("war-declared", { attacker: "republic", attackerName: countries.republic.name, defender: gt.foe, defenderName: countries[gt.foe].name, byPlayer: true });
      return { ok: true, line: "Then it's war with " + gt.name + "." };
    },
    peace() { if (!enemy) return { ok: false, why: "We are not at war." }; enemy = null; return { ok: true, line: "It's over." }; },
  },
  civilwar: { coup: (id, kind) => { coups.push(kind); if (kind === "success") countries[id].office.holder = "junta1"; return { outcome: kind }; } },
  strategicBunkerShelterAt: () => (shelter ? { id: "b1" } : null),
  cityGangs: [{ id: "reds", name: "Red Kings", bossName: "Tito Reyes", boss: { dead: false }, turf: [{ cx: 10, cz: 10 }] }],
  cityGangStanding: () => 0, cityGangAddStanding: () => 0, cityGangProvoke: () => {},
  sfx: () => {},
};
const win = {
  CBZ, THREE, document: doc, console, Math, Date, JSON, Object, Array, String, Number, Proxy, isFinite, parseInt, Infinity,
  performance: { now: () => 0 }, innerWidth: 1280, innerHeight: 800,
  addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
};
win.window = win;
vm.createContext(win);
for (const f of ["src/city/newsroom.js", "src/city/phone_apps.js", "src/city/politics.js", "src/city/president_staff.js", "src/city/dissent.js", "src/city/phone.js"]) {
  vm.runInContext(readFileSync(path.join(root, f), "utf8"), win, { filename: f });
}
always.sort((a, b) => a.o - b.o);
function step(secs) { for (let t = 0; t < secs; t += 0.1) for (const a of always) a.fn(0.1); }
function nextDay() { day++; for (const fn of newDay) fn(day); step(10); }   // a real day is 150 s
const A = CBZ.phoneApps;
const N = CBZ.news;
const headlines = () => N.stories().map((s) => s.h);
step(3);   // hooks wire up on the slow tick

// ---- 1. open the phone, open the Calls app by tapping its tile, call the General
ok(typeof CBZ.phoneOpen === "function" && typeof CBZ.phoneClose === "function", "CBZ.phoneOpen/phoneClose exposed");
ok(CBZ.cityPhoneChip().available === true, "the hotbar phone cell is available in Gang City");
ok(CBZ.phoneOpen() === true && CBZ.phoneIsOpen(), "the phone comes out");
ok(CBZ.cityMenuOpen === true, "taking it out claims cityMenuOpen (camera.js pause exemption)");
step(0.3);
const hits = CBZ._phoneHits();
ok(hits.length >= 5, "the home screen draws its app tiles (" + hits.length + " hit regions)");
// the Calls tile is the second tile of the grid
const callsTile = hits.filter((h) => h.w > 90 && h.h > 130)[1];
ok(!!callsTile && CBZ._phoneTap(callsTile.x + callsTile.w / 2, callsTile.y + callsTile.h / 2), "tap the Calls tile");
ok(CBZ.phoneAudit().app === "calls", "the Calls app is open (" + CBZ.phoneAudit().app + ")");
const cs = A.contacts();
ok(cs.some((c) => c.id === "general" && c.name === "General Hale"), "the General is a contact");
ok(cs.some((c) => c.id === "chief"), "the Chief of Staff is a contact");
ok(cs.some((c) => c.id === "leader:kesh" && /King/.test(c.name)), "Kesh's king is a contact by name (" + (cs.find((c) => c.id === "leader:kesh") || {}).name + ")");
ok(cs.some((c) => c.id === "gang:reds" && c.name === "Tito Reyes"), "a gang boss is a contact");
let conv = A.call("general");
ok(conv && conv.line && conv.choices.some((c) => c.id === "war"), "the General answers and offers war (" + (conv && conv.choices.map((c) => c.label).join("/")) + ")");
ok(spoken.includes(conv.line), "his line is spoken on the line (speech.phone)");
let r = A.choose("war");
ok(r && r.ok && warCalls[0] === "kesh" && enemy === "kesh", "ordering war through the General declares it on Kesh");
step(3);
// ---- 2. at war: airstrike through the presidency's own order
conv = A.call("general");
ok(conv && conv.choices.some((c) => c.id === "strike"), "at war the General offers an airstrike");
r = A.choose("strike");
ok(r && r.ok && CBZ.warroom.board?.key === "strike" && !pressed.includes("strike"), "choosing Airstrike waits for a target");
CBZ.warroom.board.options.onPick({ x:40, z:-20, src:"pick" });
ok(pressed.includes("strike"), "confirmed airstrike runs presidency.press('strike')");
step(3);
A.call("leader:kesh");
r = A.choose("peace");
ok(r && r.ok && enemy === null, "calling the King of Kesh and making peace ends the war");
step(3);

// A NAME, said on the telephone to the head of a service (city/sentmen.js; a stand-in here)
{ let out = [], asked = null, warned = null; const N = ["Ann Lee", "Bo Dahl", "Cy Fox", "Di Moss", "Ed Poe"].map((n, i) => ({ id: "x" + i, name: n, title: "Senator", gender: i ? "m" : "f" }));
  CBZ.sentMen = { heads: () => ({ general: "army", cia: "cia" }), out: (r) => out.filter((o) => !r || o.role === r), names: () => N, ask: (role, id, verb) => { asked = role + " " + id + " " + verb; return verb === "kill" ? { ok: false, line: "Not this one, sir." } : { ok: true, line: "We'll pick her up." }; }, callOff: () => { const n = out.length; out = []; return n; }, warn: (id) => { warned = id; return true; } };
  const lab = (c) => (c && c.choices || []).map((x) => x.label), end = () => { if (A.conv()) A.hangup(); };
  end(); let c = A.call("general"); ok(lab(c).includes("Threaten") && lab(c).includes("Name target") && lab(c)[lab(c).length - 1] === "Fire", "the General: threats and names, the resignation still there: " + lab(c).join(" / "));
  end(); c = A.call("general"); A.choose("name"); c = A.conv(); ok(c && c.line === "Who?" && lab(c).length === 5 && lab(c)[3].startsWith("Di Moss"), "he asks who, all the names in one list: " + lab(c).join(" / ")); A.choose("who:x3"); ok(lab(A.conv()).join() === "Arrest him,Kill him,Cancel", "what you want done: " + lab(A.conv()).join(" / "));
  A.choose("kill"); ok(asked === "general x3 kill" && spoken[spoken.length - 1] === "Not this one, sir.", "he says no on the line: " + spoken[spoken.length - 1]);
  end(); out = [{ role: "general", pid: "rival", state: "drive", result: null, warned: false }]; c = A.call("general"); ok(lab(c).includes("Call them off"), "they are on the road: " + lab(c).join(" / ")); A.choose("calloff"); ok(!out.length, "called off"); end(); CBZ.sentMen = null; }

CBZ.phoneOpen();
// ---- 3b. the call log: a missed call, its line, the callback
CBZ.presidency.emit("war-declared", { attacker: "kesh", attackerName: countries.kesh.name, defender: "republic", defenderName: countries.republic.name, byPlayer: false, warId: "w-log" });
for (let i = 0; i < 40 && !A.ringing(); i++) step(1);
ok(A.ringing() && A.ringing().name === "General Hale", "the General rings when Kesh attacks (" + (A.ringing() && A.ringing().name) + ")");
step(26);                                   // it rings out
const miss = A.log().find((e) => e.dir === "missed" && e.name === "General Hale");
ok(!!miss && miss.missed && miss.text === "Sir, Kesh just declared war on us. Call me back right away." && miss.callable, "the missed call is in the log with his line (" + (miss && miss.text) + ")");
ok(A.missedCount() >= 1 && A.unread().calls >= 1 && CBZ.cityPhoneChip().unread, "missed count, the Calls badge and the hotbar light are up");
conv = A.callBack(miss.n);
ok(conv && conv.line === "Sir, Kesh just declared war on us. What do you want us to do?" && conv.choices.slice(0,2).map((c) => c.id).join() === "strike,hold" && ["threaten","meet"].every(id=>conv.choices.some(c=>c.id===id)), "calling back: he says what he wanted, his answers on the line (" + (conv && conv.line) + ")");
ok(!A.log().find((e) => e.n === miss.n).missed, "the missed call is returned");
// the call screen: every answer clear of the hang-up, which sits alone at the bottom
CBZ.phoneOpen("calls"); step(0.3);
const ch = CBZ._phoneHits();
const hang = ch.find((h) => h.y > 820 && h.y < 900 && h.w <= 160);
ok(!!hang && ch.every((h) => h === hang || h.y >= 960 || h.y + h.h < hang.y), "the hang-up's tap box overlaps no answer (" + ch.length + " hits)");
r = A.choose("hold");
ok(r && r.ok && !A.pending("general"), "answering settles his matter");
step(4);
conv = A.callBack(miss.n);
ok(conv && conv.line === "Never mind, sir. It's handled." && conv.choices.length > 0, "calling back after it's settled: 'Never mind, sir. It's handled.' and his usual verbs");
A.hangup();
step(3);

// ---- 4. the country turns: the movement and the coup show up BEFORE the coup
CBZ.politics._setAll(12);
const seen = {};
let coupDay = null, coupFiredDay = null;
const rang = [];
for (let i = 0; i < 14 && !coups.length; i++) {
  nextDay();
  const h = headlines().join(" | ");
  if (/Protests grow/.test(h) && seen.unrest == null) seen.unrest = day;
  if (/leads an? ([a-zA-Z-]+ )?movement against the President/.test(h) && seen.movement == null) seen.movement = day;
  if (/Generals meet without the President/.test(h) && seen.army == null) seen.army = day;
  if (/Troops seen moving/.test(h) && seen.troops == null) seen.troops = day;
  const rg = A.ringing();
  if (rg) { rang.push(rg.name); A.decline(); }
  if (CBZ.dissent.status().coupDay != null && coupDay == null) coupDay = CBZ.dissent.status().coupDay;
  if (coups.length) coupFiredDay = day;
}
ok(seen.unrest != null, "NEWS ONE: protests grow (day " + seen.unrest + ")");
ok(seen.movement != null && CBZ.dissent.status().leader, "NEWS ONE: a named movement against the President (day " + seen.movement + ", leader " + CBZ.dissent.status().leader + ")");
ok(seen.army != null, "NEWS ONE: generals meet without the President (day " + seen.army + ")");
ok(seen.troops != null, "NEWS ONE: troops seen moving (day " + seen.troops + ")");
ok(coupFiredDay != null && seen.troops < coupFiredDay && seen.army <= seen.troops && seen.movement <= seen.army, "every warning came before the coup (troops day " + seen.troops + ", coup day " + coupFiredDay + ")");
ok(coups[0] === "success", "an unanswered coup succeeds (" + coups[0] + ")");
ok(countries.republic.office.holder === "junta1", "the junta holds the seat");
ok(headlines().some((h) => /The army seizes/.test(h)), "NEWS ONE: the army seizes the capital");
ok(rang.length >= 2, "the Chief of Staff rang while it built (" + rang.join(", ") + ")");

// ---- 5. the answers
function rebuild() {
  countries.republic.office.holder = "player";
  CBZ.dissent.reset();
  coups.length = 0;
  for (let i = 0; i < 12 && !(CBZ.dissent.status().coupDay != null); i++) nextDay();
}
CBZ.politics._setAll(12);
rebuild();
ok(CBZ.dissent.status().coupDay != null, "the troops move again");
// call the General: he is cold, and can be relieved
conv = A.call("general");
ok(conv && conv.line === "Yes?" && conv.choices[0].id === "resign" && conv.choices[0].label === "Fire", "a disloyal General answers 'Yes?' and his resignation is the first thing on the line");
r = A.choose("resign");
ok(r && r.ok && cab.general.dead && CBZ.presidentStaff.vacant("general"), "relieving him empties the chair (president_staff.js dismiss)");
step(3);
ok(CBZ.presidentStaff.nominee() && CBZ.presidentStaff.nominee().role === "general", "and the Chief has two names for it");
// force the troops back up inside the purge window: the coup fails
CBZ.politics._setInst("army", 5); CBZ.dissent._state().coupDay = day;
nextDay();
ok(coups[0] === "failure", "a coup inside the purge window fails (" + coups[0] + ")");
ok(headlines().some((h) => /Coup attempt crushed/.test(h)), "NEWS ONE: coup attempt crushed");
// the bunker: the coup takes the capital, not the President
coups.length = 0;
CBZ.dissent._state().purgedDay = -99; CBZ.politics._setInst("army", 5); CBZ.dissent._state().coupDay = day + 1;
shelter = true;
nextDay();
ok(coups[0] === "partial", "sheltered in a bunker, the coup splits the country instead (" + coups[0] + ")");
shelter = false;
// ---- 6. any player: a gang player has the same phone without the state
CBZ.warroom.nation = () => null;
const gcs = A.contacts();
ok(!gcs.some((c) => c.kind === "staff" || c.kind === "leader"), "a non-President sees no General, staff or leaders");
ok(gcs.some((c) => c.kind === "gang"), "a non-President still calls gang bosses");
ok(CBZ.phoneClose() === true && !CBZ.phoneIsOpen() && CBZ.cityMenuOpen === false, "the phone goes away and gives the menu lock back");

// ---- text law: no em dashes or middle dots anywhere the player reads
const allText = headlines().concat(spoken).join("\n");
ok(!/[—–·•]/.test(allText), "no em dashes or middle dots in news, posts or lines");

// Stock app in desktop and rotated touch layouts.
{
THREE.CanvasTexture.prototype.dispose=()=>{};
const pub={id:'corp',sym:'BUN',name:'Bun Brothers',industry:'Restaurants',public:true,count:2,locations:[{x:3,z:5,name:'The Greasy Spoon',district:'East Side'}]};
const priv={id:'private-star',name:'Star',industry:'Hotels',public:false,count:1,locations:[{x:100,z:50,name:'Star',district:'West Side'}]};
CBZ.businessDirectory={forSymbol:s=>pub,all:()=>[pub,priv],byId:id=>id===pub.id?pub:id===priv.id?priv:null};
let held=0, routed=null;
CBZ.fullMap={setWaypoint:(x,z,name)=>routed=[x,z,name]};
CBZ.stocks={tape:()=>[{sym:'BUN',name:'Bun Brothers',change:25,history:[8,9,8.5,10],price:10,ceo:'Guy'}],position:()=>({qty:held,value:10*held,pnl:0}),buy:(s,n)=>{held+=n;CBZ.game.cash-=n*10.05;return {ok:true,total:n*10.05}},sell:(s,n)=>{held-=n;CBZ.game.cash+=n*9.95;return {ok:true,proceeds:n*9.95}}};
const tap=name=>{const hits=CBZ._phoneHits(),h=hits.find(h=>h.word===name);if(!h) throw Error(name+JSON.stringify(hits));ok(CBZ._phoneTap(h.x+h.w/2,h.y+h.h/2),name)};
for(const wide of [false,true]){
CBZ.touchMode=wide; win.innerHeight=wide?415:860;CBZ.game.cash=100.5;
ok(CBZ.cityOpenStock(),'open');ok(CBZ._phoneHits().some(h=>h.word===pub.name&&(h.x>500)===wide),'layout');
tap('Industries');tap('Restaurants');ok(CBZ._phoneState().sIndustry==='Restaurants','industry');tap('Bun Brothers');ok(CBZ._phoneState().sSel==='BUN','pick');
ok(!CBZ._phoneHits().some(h=>h.word==='Sell'),'no shares');tap('100');ok(!CBZ._phoneHits().some(h=>h.word==='Buy'),'insufficient funds');
tap('max');tap('Buy');ok(held===10,'buy');tap('Sell');ok(held===0,'sell');
ok(CBZ.cityOpenStock('BUN'),'direct quote');ok(CBZ._phoneState().sSel==='BUN','direct quote selected');
ok(CBZ.cityOpenStock(),'reopen');tap('Private');tap('Star');ok(CBZ._phoneState().sSel===priv.id,'picked private company');
ok(!CBZ._phoneHits().some(h=>h.word==='Buy'),'no buy private');tap('Route');ok(!CBZ.phoneIsOpen()&&routed?.[0]===100,'routed');
ok(CBZ.cityOpenStock(priv.id),'direct private');ok(CBZ._phoneState().sFilter==='Private','direct private tab');
CBZ.phoneClose();
}
}
// Aircraft deck and handset use the same viewport. The payload cells live
// inside their own panel and are not regular flight buttons.
{
  const {innerWidth, innerHeight} = win;
  vm.runInContext(readFileSync(path.join(root, "src/systems/touch_layout.js"), "utf8"), win);
  const panel = (selector, r) => ({
    selector, classList: { add(k) { this.hidden = k === "phone-covered"; }, remove() { this.hidden = false; } },
    getBoundingClientRect: () => ({ left:r.x, top:r.y, right:r.x+r.w, bottom:r.y+r.h, width:r.w, height:r.h }),
  });
  CBZ.touchMode = true;
  CBZ.player._aircraft = { flightProfile:"spirit" };
  for (const [W,H,count] of [[390,844,3],[844,390,3],[390,844,6],[844,390,6]]) {
    win.innerWidth = W; win.innerHeight = H; CBZ.camera.aspect = W/H;
    const present = { pwrUp:1, pwrDn:1, dial:1, view:1, exit:1, bomb:1, stores:1, flare:1 };
    const {rects} = CBZ.touchLayout.flightDeck({W,H,present,stores:count,avoid:[]});
    const stores = panel("#tvStores", rects.stores);
    const release = panel("#tveh .tvbtn", rects.bomb);
    const clear = panel("#tveh .tvbtn", {x:0,y:0,w:6,h:6});
    doc.querySelectorAll = query => [stores,release,clear].filter(el => query.split(/,\s*/).includes(el.selector));
    CBZ.phoneOpen("home"); step(.1);
    ok(stores.classList.hidden, W+"px bomb selector with "+count+" options covered when the handset opens");
    const r = CBZ.phoneScreenRect(), b = release.getBoundingClientRect();
    ok(!!release.classList.hidden === (b.left < r.right+4 && b.top < r.bottom+4), W+"px release respects the edge of the handset");
    ok(!clear.classList.hidden, W+"px flight controls clear of the handset stay up");
    CBZ.phoneClose();
    ok(!stores.classList.hidden && !release.classList.hidden, W+"px flight controls restored after close");
  }
  delete doc.querySelectorAll; delete CBZ.camera.aspect; delete CBZ.player._aircraft;
  win.innerWidth = innerWidth; win.innerHeight = innerHeight;
}
// Threats at the top level, including someone who has no offer for us.
{
  const load = f => vm.runInContext(readFileSync(path.join(root, f), "utf8"), win, {filename:f});
  const dial = id => {
    A.hangup();
    const call = A.call(id);
    ok(call && call.choices.filter(c => c.label === "Threaten").length === 1, id + " has one threat");
    return call;
  };
  A.hangup();
  CBZ.interactions = {register() {}};
  load("src/city/dialogue.js");
  const friend = {id:"jo", name:"Jo", friend:true, declines:0};
  CBZ.game.cityContacts = [friend];
  for (const wide of [false, true]) {
    CBZ.touchMode = wide; win.innerHeight = wide ? 415 : 860;
    if (wide) friend.pending = {kind:"job", title:"A job", pay:100};
    dial("met:jo"); CBZ.phoneOpen("calls"); step(0.3);
    const h = CBZ._phoneHits().find(h => h.word === "Threaten");
    ok(h && (h.x > 500) === wide && CBZ._phoneTap(h.x+h.w/2, h.y+h.h/2), "tap threat " + wide);
    ok(!friend.friend && !friend.pending && friend.declines === (wide ? 2 : 1), "friendship and offer lost");
    ok((wide ? /again/ : /trusted/).test(A.conv().reply), "response reflects relationship");
    A.hangup(); CBZ.phoneClose();
  }
  // your gang: a chat (city/gangchat.js), and each man of it a number
  const gang = [{name:"Al Reed", rank:"soldier", gstat:{loyalty:0.4}, pos:new V3(300,0,0)}], came = [];
  CBZ.cityPlayerGangMembers = () => gang;
  CBZ.game.playerGang = {id:"player", founded:true, name:"The Kings", color:0x2f6f62, members:gang, turf:[]};
  CBZ.onUpdate = CBZ.onUpdate || (() => {});
  CBZ.crewJobs = {come: l => { came.push(...l); return {}; }, steal: () => ({}), hold() {}, stop() {}};
  load("src/city/gangchat.js");
  const GC = CBZ.gangChat, man = GC.members().find(m => m.ped).id;
  for (const wide of [false, true]) {
    CBZ.touchMode = wide; win.innerHeight = wide ? 415 : 860;
    let said = null;
    GC.post(gang[0], "Got a black Stradale off Fifth. Shop pays $4,200.", [{id:"sell",label:"Sell it"},{id:"bring",label:"Bring it to me"}], {fn: k => said = k});
    CBZ.phoneOpen("calls"); step(0.3);
    for (let n=0; n<30 && A.ringing(); n++) { A.decline(); CBZ.phoneOpen("calls"); step(0.3); }
    const tap = w => { const h = CBZ._phoneHits().find(h => h.word === w); return !!h && CBZ._phoneTap(h.x+h.w/2, h.y+h.h/2); };
    ok(tap("Open The Kings"), "the gang is a row of its own " + wide); step(0.3);
    ok(CBZ._phoneState().app === "chat" && GC.unread() === 0, "its chat opens and is read " + wide);
    ok(tap("Bring it to me") && said === "bring" && !GC.asked(), "one touch answers " + wide); step(0.3);
    came.length = 0; ok(tap("Come to me") && came[0] === gang[0], "everybody is called " + wide); step(0.3);
    ok(tap("The Kings"), "the name opens the list"); step(0.3);
    ok(CBZ._phoneHits().some(h => h.word === "Call Al Reed"), "he is in it " + wide);
    CBZ.phoneClose();
  }
  GC.say("Call us The Night Owls."); ok(GC.name() === "The Night Owls", "renamed in words: " + GC.name());
  GC.rename("The Kings"); came.length = 0; GC.say("Al, come here"); ok(came.length === 1, "one is called by his name");
  dial(man); ok(A.choose("threaten").ok && gang[0].gstat.loyalty === 0.25, "crew loyalty drops");
  let standing = 50, provoked = false;
  CBZ.cityGangStanding = () => standing; CBZ.cityGangAddStanding = (g, n) => standing += n;
  CBZ.cityGangProvoke = () => provoked = true;
  dial("gang:reds"); ok(A.choose("threaten").ok && provoked && standing === 35, "provoke once");
  CBZ.cityGig = {};
  dial("dispatch"); A.choose("threaten"); A.hangup();
  ok(A.call("dispatch").line === "No answer.", "dispatch refuses another call"); A.hangup();
  let dropped = 0;
  A.ring({key:"incoming-test",id:"desk:crew",alt:man,name:"Al",line:"Are you there?",
    choices:[{id:"yes",label:"Yes"}],onMissed:()=>dropped++});
  for (let n=0; n<120 && A.ringing()?.name !== "Al"; n++) {
    if (A.ringing()) A.decline();
    step(1);
  }
  ok(A.answer()?.choices.map(c=>c.id).join() === "yes,threaten", "incoming choices");
  ok(A.choose("threaten")?.ok && dropped === 1 && gang[0].gstat.loyalty === 0.1, "incoming alternate contact, matter resolved once");
  A.hangup();
  A.ring({key:"callback-test",id:man,name:"Joey",line:"Can we talk?",choices:[{id:"hold",label:"Hold"}]});
  for (let n=0; n<120 && A.ringing()?.name !== "Joey"; n++) {
    if (A.ringing()) A.decline();
    step(1);
  }
  A.answer(); A.hangup();
  ok(A.pending(man)?.choices.join() === "Hold", "callback saves only the caller's business");
  dial(man); ok(A.choose("threaten")?.ok && !A.pending(man), "threat resolves callback");
  A.hangup();
  CBZ.warroom.nation = () => "republic";
  countries.republic.office.holder = "player";
  load("src/city/president_meet.js");
  const staff = CBZ.presidentStaff, before = staff.loyalty("chief");
  dial("chief"); ok(A.choose("threaten").ok && staff.loyalty("chief") < before, "chief loses loyalty");
  const memory = CBZ.presidentMeet.memory("chief");
  ok(memory.wrong === "threat" && memory.fear === 22 && memory.like === -18, "chief remembers");
  CBZ.game.cityWorld = {};
  CBZ.cityWorldEnsure = () => CBZ.game.cityWorld;
  CBZ.polwar = {capitalOf:id=>({id, cx:100, cz:100})};
  load("src/city/headsofstate.js");
  load("src/city/statevisit.js");
  const SV = CBZ.stateVisit, H = CBZ.headsOfState;
  const meeting = (id,cid) => {
    const call = dial(id);
    ok(call.choices.filter(c => c.id === "come").length === 1, "meeting separate from ambassador");
    ok(A.choose("come")?.pending && A.conv().choices.map(c => c.label).join() === "My place,Your place,Neutral ground,Send your minister,Send your envoy", "location submenu");
    ok(A.choose("meet-away")?.ok && SV.plan()?.cid === cid && dial(id).line === SV.reminder(cid), "meeting reminder for " + cid);
    SV.stop();
    dial(id); A.choose("come");
    ok(A.choose("meet-home")?.ok && SV.plan()?.where === "home", "my place for " + cid);
    SV.stop();
  };
  const counter = (id,cid) => {
    const m = H.mem(cid);
    ok(m.like === -10 && m.said.phoneThreat === day, "head remembers once " + cid);
    dial(id); A.choose("come");
    ok(A.choose("meet-home")?.pending && /threat/.test(A.conv().reply), "refusal after threat " + cid);
    ok(A.choose("meet-minister")?.ok && SV.plan()?.role === "minister", "counteroffer " + cid);
    SV.stop();
  };
  meeting("leader:veridia","veridia");
  const prior = rels["republic|veridia"];
  dial("leader:veridia");
  ok(A.choose("threaten").ok && rels["republic|veridia"] === prior - 15, "diplomatic penalty");
  counter("leader:veridia","veridia");
  const F = CBZ.frontier = {places:Array.from({length:17},(_,i)=>["Town "+i,i*900,0]),
    mayors:Array.from({length:17},(_,i)=>["Leader "+i,"f"]),seatFront:i=>({x:i*900,z:0})};
  load("src/frontier/realm.js");
  load("src/frontier/nation.js");
  load("src/frontier/moves.js");
  for (const state of F.nation().states) for (const t of state.towns)
    countries[t.id] = {...t.start,id:t.id,name:t.name,kind:"city",office:{holder:"sid:"+t.id}};
  const identity = CBZ.officials.identityOf;
  CBZ.officials.identityOf = sid => sid?.startsWith("sid:") ? F.holder(sid.slice(4)) : identity(sid);
  ok(A.contacts().filter(c=>c.id.startsWith("land:")).length === 16, "all Frontier neighbours");
  for (let i=1; i<17; i++) {
    const id = F.realm.id(i);
    ok(H.of(id)?.name === F.realm.ruler(i).name && SV.canAsk(id), "Frontier head " + id);
  }
  meeting("land:1","frontier1");
  const likes = F.realm.likes(0,1);
  dial("land:1");
  ok(A.choose("mv-threaten")?.pending && F.realm.likes(0,1) === likes - 14 && A.conv().choices[0].id === "mv-war", "Frontier keeps threat and war flow");
  counter("land:1","frontier1");
  dial("land:1");
  ok(A.choose("threaten")?.ok && F.realm.likes(0,1) === likes - 28 && CBZ.game.cityWorld.realm.log.length === 1, "repeat threat cannot collect twice");
}
console.log((fails ? "FAIL" : "PASS") + " phone-check: " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

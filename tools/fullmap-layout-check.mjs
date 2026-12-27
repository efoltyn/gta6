#!/usr/bin/env node
/* tools/fullmap-layout-check.mjs — THE FULL MAP FITS A PHONE AND DRAWS FRONTIER.

   OWNER (iPhone, landscape, Frontier): "The map is unclosable on mobile,
   buttons are off screen and the map just looks terrible overall. YOUR
   COUNTRY text is so dumb." Plain Node, no browser: every part runs the REAL
   code out of systems/fullmap.js and frontier/world.js in node:vm.

   1. THE LAYOUT (fullmap.js mapLayout, the FULLMAP-LAYOUT block): on an
      iPhone in landscape and portrait, an iPad and a desk, the canvas is
      drawn at the size it is shown (no stretch), its backing stays in the
      pixel budget, and the compass, scale bar and wanted stars sit inside the
      safe area and clear of the floating controls.
   2. THE CSS AND MARKUP: the chart fills the shell, the controls float over
      it at env(safe-area-inset-*) on all four sides, a phone goes edge to
      edge, Close is in the head, hidden controls really hide.
   3. THE GROUND (the FULLMAP-TERRAIN block) on Frontier's own coast, height
      and land cover: sea round it, every town on land, snow in the north,
      desert in the east, meadow in the west, a coastline traced, and the
      raster is drawn smoothed, not as magnified squares.
   4. THE WHOLE MAP, run in a stand-in page on a 852x393 phone with
      Frontier's survey: open, fit, every town lettered, none of Gang City's
      nations, gulf, capital or crews on it, a Key with no countries, borders
      or wars, a tap on a town routes there, Close retains the prepared city canvas.

   node tools/fullmap-layout-check.mjs   (V=1 prints every pass) */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let passes = 0, fails = 0;
function ok(c, m) { if (c) { passes++; if (process.env.V) console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const src = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
const FM = src("src/systems/fullmap.js");
function block(text, tag) {
  const a = text.indexOf("/* " + tag + ":BEGIN"), b = text.indexOf("/* " + tag + ":END */");
  if (a < 0 || b < 0) throw new Error(tag + " block not found in systems/fullmap.js");
  return text.slice(a, b);
}
const base = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, WeakSet, Symbol, Error, TypeError, RangeError, Promise, Proxy, Reflect,
  Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray, ArrayBuffer, DataView,
  parseFloat, parseInt, isFinite, isNaN, TextDecoder, TextEncoder, URLSearchParams };

// ---- 1. the layout ---------------------------------------------------------
{
  const ctx = vm.createContext({ ...base });
  const mapLayout = vm.runInContext("(function(){" + block(FM, "FULLMAP-LAYOUT") + "\nreturn mapLayout;})()", ctx);
  const screens = [
    // name, viewport, the canvas's box, safe insets, head/foot chrome in the canvas, dpr, phone
    ["iPhone landscape", 852, 393, { left: 0, top: 0, width: 852, height: 393 }, { t: 0, r: 59, b: 21, l: 59 }, { t: 52, b: 73 }, 3, true],
    ["iPhone portrait", 393, 852, { left: 0, top: 0, width: 393, height: 852 }, { t: 59, r: 0, b: 34, l: 0 }, { t: 111, b: 86 }, 3, true],
    ["iPad", 1024, 768, { left: 18, top: 18, width: 988, height: 732 }, { t: 0, r: 0, b: 20, l: 0 }, { t: 56, b: 56 }, 2, false],
    ["desktop", 1440, 900, { left: 80, top: 40, width: 1280, height: 820 }, { t: 0, r: 0, b: 0, l: 0 }, { t: 56, b: 56 }, 2, false],
  ];
  for (const [name, vw, vh, rect, safe, chrome, dpr, phone] of screens) {
    const L = mapLayout(rect, vw, vh, safe, chrome, dpr, phone);
    ok(L.W === rect.width && L.H === rect.height, name + ": the canvas is drawn at the size it is shown (" + L.W + "x" + L.H + ")");
    ok(Math.abs(L.bw / L.W - L.bh / L.H) < 0.01, name + ": the backing keeps the aspect (no stretch)");
    ok(L.S >= 1 && L.bw * L.bh <= (phone ? 1.06e6 : 3.61e6), name + ": backing " + L.bw + "x" + L.bh + " at " + L.S.toFixed(2) + "x within the pixel budget");
    const inSafe = (x, y, r) => x - r >= L.inset.l && x + r <= L.W - L.inset.r && y - r >= L.inset.t && y + r <= L.H - L.inset.b;
    ok(inSafe(L.compass.x, L.compass.y, L.compass.r + 8), name + ": the compass is inside the safe area");
    ok(L.compass.y - L.compass.r - 8 >= chrome.t, name + ": the compass is below the title and Close");
    ok(inSafe(L.scale.x - 120, L.scale.y, 0) && inSafe(L.scale.x, L.scale.y, 0) && L.scale.y + 14 <= L.H - chrome.b, name + ": the scale bar is inside the safe area, above the footer");
    ok(L.scale.x - 120 > L.W / 2 || L.W < 500, name + ": the scale bar is clear of the Key's corner");
    ok(L.stars.y - 10 >= chrome.t, name + ": the wanted stars are below the head");
    const free = rect.left > 0 || rect.top > 0;
    ok(!free || (L.inset.t === 0 && L.inset.l === 0), name + ": a framed chart takes no notch inset");
  }
  const L = mapLayout({ left: 0, top: 0, width: 852, height: 393 }, 852, 393, { t: 0, r: 59, b: 21, l: 59 }, null, 3, true);
  ok(L.inset.l === 59 && L.inset.r === 59 && L.inset.b === 21, "an edge-to-edge phone chart keeps the notch and home bar out of the chart");
}

// ---- 2. the CSS and the markup ------------------------------------------------
{
  const html = src("index.html"), css = src("css/hud.css"), mob = src("css/mobile.css");
  const at = html.indexOf('<div id="fullMap"'), end = html.indexOf('<div id="waypointGuide"');
  const mk = html.slice(at, end);
  ok(at > 0 && end > at, "index.html carries the map markup");
  for (const id of ["fullMapCanvas", "fullMapTitle", "fullMapPlaceHint", "fullMapClose", "fullMapZoom", "fullMapLegend", "fullMapKeyBtn", "fullMapReadout", "fullMapClear", "fullMapLaunch"])
    ok(mk.includes('id="' + id + '"'), "the map has #" + id);
  ok(mk.indexOf('class="fullmap-shell') < mk.indexOf('id="fullMapCanvas"'), "the canvas is inside the shell");
  const head = mk.slice(mk.indexOf('class="fullmap-head"'), mk.indexOf('id="fullMapZoom"'));
  ok(head.includes('id="fullMapClose"') && head.includes('id="fullMapTitle"'), "Close and the title live in the head");
  const rule = (sel) => { const i = css.indexOf(sel + "{"); return i < 0 ? "" : css.slice(i, css.indexOf("}", i)); };
  ok(/position:absolute; inset:0/.test(rule("#fullMapCanvas")) && /width:100%; height:100%/.test(rule("#fullMapCanvas")), "the canvas fills the shell (no fixed height)");
  ok(!/height:min\(72vh/.test(css), "no fixed 72vh canvas height left");
  for (const side of ["top", "right", "bottom", "left"]) ok(new RegExp("--fm-" + side[0] + ":calc\\(8px \\+ env\\(safe-area-inset-" + side).test(css), "a phone's controls step inside env(safe-area-inset-" + side + ")");
  for (const sel of [".fullmap-head", ".fullmap-foot", "#fullMapZoom", ".fullmap-legend"]) ok(/var\(--fm-[trbl]\)/.test(rule(sel)), sel + " is placed by the safe-area variables");
  ok(/@media \(max-width: 900px\), \(max-height: 560px\) \{\s*#fullMap\{padding:0;/.test(css), "a phone or short screen goes edge to edge");
  ok(/#fullMap \[hidden\]\{display:none !important;\}/.test(css), "a hidden map control really hides");
  ok(/#fullMapClose, #fullMapKeyBtn \{ min-height: 44px/.test(mob), "Close and Key are 44 px tap targets on touch");
}

// ---- 3. the ground, on Frontier's own world -----------------------------------
const ctx3 = vm.createContext({ ...base });
ctx3.window = ctx3; ctx3.self = ctx3; ctx3.globalThis = ctx3; ctx3.location = { search: "?mode=city&frontier=1" };
vm.runInContext(src("src/vendor/three.r187.js"), ctx3, { filename: "three.r187.js" });
vm.runInContext("window.CBZ = { FRONTIER: true, CITY: {}, CONFIG: {}, steps(gen){return Object.assign(()=>{}, {steps:gen});} };", ctx3);
vm.runInContext(src("src/world/mountain_detail.js"), ctx3, { filename: "mountain_detail.js" });
vm.runInContext(src("src/world/mountain_carve.js"), ctx3, { filename: "mountain_carve.js" });
vm.runInContext(src("src/frontier/world.js"), ctx3, { filename: "frontier/world.js" });
const F = ctx3.CBZ.frontier;
{
  const TB = vm.runInContext("(function(){" + block(FM, "FULLMAP-TERRAIN") + "\nreturn { terrainJob, terrainRows };})()", ctx3);
  ok(typeof F.colorAt === "function", "frontier/world.js publishes its land cover for the map (F.colorAt)");
  const T = { shore: F.coast, height: F.height, color: F.colorAt };
  const job = TB.terrainJob(-5500, -4400, 6800, 3500, 160, 103);
  let n = 0, now = () => n++;
  ok(TB.terrainRows(job, T, 4, now) === false && job.row === 0 && job.col > 0 && job.col < job.cols, "the ground yields for a phone even in the first row");
  while (!TB.terrainRows(job, T)) {}
  ok(job.done && job.coast && job.coast.length > 400, "the coastline is traced (" + (job.coast ? job.coast.length / 4 : 0) + " segments)");
  const at = (x, z) => {
    const i = Math.max(0, Math.min(job.cols - 1, Math.floor((x - job.x0) / job.dx))), j = Math.max(0, Math.min(job.rows - 1, Math.floor((z - job.z0) / job.dz)));
    const q = (j * job.cols + i) * 4;
    return { s: job.s[j * job.cols + i], r: job.px[q], g: job.px[q + 1], b: job.px[q + 2] };
  };
  const sea = at(-5400, -4300);
  ok(sea.s < 0 && sea.b > sea.r, "the corner of the chart is sea");
  for (const [name, x, z] of F.places) ok(at(x, z).s > 0, name + " stands on land");
  const snow = at(-600, -3900), desert = at(2900, 1000), meadow = at(-1500, 1000);
  ok(snow.r > 150 && snow.g > 150 && snow.b > 150, "the north is snow (" + [snow.r, snow.g, snow.b] + ")");
  ok(desert.r > desert.g && desert.g > desert.b && desert.r > 120, "the east is desert (" + [desert.r, desert.g, desert.b] + ")");
  ok(meadow.g > meadow.r && meadow.g > meadow.b, "the west is meadow and forest (" + [meadow.r, meadow.g, meadow.b] + ")");
  // the old ground was 3 px squares magnified by the zoom; this one is drawn smoothed
  const dt = FM.slice(FM.indexOf("  function drawTerrain(p) {"), FM.indexOf("  function terrainBest(p) {"));
  ok(/imageSmoothingEnabled = true/.test(dt) && /imageSmoothingQuality = "high"/.test(dt), "the ground is drawn smoothed at the view's scale");
  ok(!/const STEP = 3/.test(FM) && !/function drawTerrainBasemap/.test(FM), "no 3 px block painter is left");
}

// ---- 4. the whole map, on a phone, on Frontier -----------------------------------
{
  const ctx = ctx3;
  const VW = 852, VH = 393, SAFE = { t: 0, r: 59, b: 21, l: 59 };
  const timers = [], rafs = [];
  let clock = 0;
  ctx.setTimeout = (f) => { timers.push(f); return timers.length; };
  ctx.clearTimeout = () => {};
  ctx.requestAnimationFrame = (f) => { rafs.push(f); return rafs.length; };
  ctx.performance = { now: () => clock };
  ctx.innerWidth = VW; ctx.innerHeight = VH; ctx.devicePixelRatio = 3;
  let words = [];
  const nop = () => {};
  function g2d(cv) {
    const g = { canvas: cv, font: "10px sans-serif", textAlign: "left", textBaseline: "alphabetic", lineWidth: 1, fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1 };
    for (const k of ["save", "restore", "beginPath", "closePath", "moveTo", "lineTo", "arc", "arcTo", "rect", "fill", "stroke", "fillRect", "strokeRect", "clearRect", "translate", "rotate",
      "scale", "setTransform", "resetTransform", "clip", "setLineDash", "drawImage", "putImageData", "quadraticCurveTo", "bezierCurveTo", "ellipse", "roundRect", "strokeText"]) g[k] = nop;
    g.measureText = (s) => { const m = /([\d.]+)px/.exec(g.font); return { width: String(s).length * (m ? +m[1] : 10) * 0.56 }; };
    g.fillText = (s) => { if (cv.main) words.push(String(s)); };
    g.createImageData = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
    g.createLinearGradient = g.createRadialGradient = () => ({ addColorStop: nop });
    return g;
  }
  class CL { constructor() { this.s = new Set(); } add(c) { this.s.add(c); } remove(c) { this.s.delete(c); } toggle(c, on) { if (on === undefined) on = !this.s.has(c); if (on) this.s.add(c); else this.s.delete(c); return on; } contains(c) { return this.s.has(c); } }
  const byId = {}, byQ = {};
  class El {
    constructor(id) { this.id = id; this.style = {}; this.classList = new CL(); this.hidden = false; this.textContent = ""; this.innerHTML = ""; this.attrs = {}; this.on = {}; this.box = null; this.offsetParent = {}; this.width = 300; this.height = 150; }
    addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }
    setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k]; }
    getBoundingClientRect() { const r = this.box || { left: 0, top: 0, width: 0, height: 0 }; return { ...r, right: r.left + r.width, bottom: r.top + r.height }; }
    querySelector(s) { return byQ[s] || null; }
    querySelectorAll(sel) { return sel.split(",").map((s) => byQ[s.trim()] || byId[s.trim().replace(/^#/, "")]).filter(Boolean); }
    getContext() { return this._g || (this._g = g2d(this)); }
    appendChild(c) { if(c.id)byId[c.id]=c; return c; }
    insertBefore(c) { return this.appendChild(c); }
    closest() { return null; }
    click() { for (const f of this.on.click || []) f({ preventDefault() {}, target: this }); }
  }
  for (const id of ["fullMap", "fullMapCanvas", "fullMapClear", "fullMapClose", "fullMapKeyBtn", "fullMapLaunch", "fullMapLegend", "fullMapPlaceHint", "fullMapReadout", "fullMapTitle",
    "fullMapZoom", "fullMapZoomIn", "fullMapZoomOut", "waypointArrow", "waypointDist", "waypointGuide", "waypointLabel"]) byId[id] = new El(id);
  for (const q of [".fullmap-head", ".fullmap-foot", ".fullmap-titlechip", ".fullmap-actions"]) byQ[q] = new El(q);
  const cv = byId.fullMapCanvas; cv.main = true; byQ[".fullmap-shell"]=new El("shell");
  // the CSS's phone layout, by hand: the chart edge to edge, the controls at the safe insets + 8
  const fm = { t: 8 + SAFE.t, r: 8 + SAFE.r, b: 8 + SAFE.b, l: 8 + SAFE.l };
  cv.box = { left: 0, top: 0, width: VW, height: VH };
  byQ[".fullmap-head"].box = { left: fm.l, top: fm.t, width: VW - fm.l - fm.r, height: 44 };
  byQ[".fullmap-titlechip"].box = { left: fm.l, top: fm.t, width: 150, height: 44 };
  byId.fullMapClose.box = { left: VW - fm.r - 92, top: fm.t, width: 92, height: 44 };
  byId.fullMapZoom.box = { left: VW - fm.r - 44, top: VH / 2 - 48, width: 44, height: 96 };
  byQ[".fullmap-foot"].box = { left: fm.l, top: VH - fm.b - 44, width: VW - fm.l - fm.r, height: 44 };
  byId.fullMapKeyBtn.box = { left: fm.l, top: VH - fm.b - 44, width: 60, height: 44 };
  byQ[".fullmap-actions"].box = { left: VW - fm.r - 140, top: VH - fm.b - 44, width: 140, height: 44 };
  byId.fullMapLegend.box = { left: fm.l, top: 80, width: 300, height: 200 };
  Object.defineProperty(byId.fullMapLegend, "offsetParent", { get() { return byId.fullMap.classList.contains("key-open") ? {} : null; } });
  const body = new El("body");
  ctx.document = { getElementById: (id) => byId[id] || null, querySelector: (s) => byQ[s] || null, createElement: () => new El(null), body, documentElement: body, addEventListener() {}, pointerLockElement: null };
  ctx.getComputedStyle = (el) => el.id === null ? { paddingTop: SAFE.t + "px", paddingRight: SAFE.r + "px", paddingBottom: SAFE.b + "px", paddingLeft: SAFE.l + "px" } : { position: "static" };
  ctx.addEventListener = () => {};
  ctx.Path2D = class { moveTo() {} lineTo() {} closePath() {} arc() {} rect() {} };
  const C = ctx.CBZ;
  // Frontier's survey: its towns and routes from frontier/world.js, buildings round each town
  const A = { minX: -300, maxX: 300, minZ: -1000, maxZ: -400, regions: [], roads: [], lots: [], root: { userData: { shells: [] } },
    mapTerrain: { shoreAt: F.coast, heightAt: F.height, colorAt: F.colorAt, bounds: { minX: -5500, maxX: 6800, minZ: -4400, maxZ: 3500 } } };
  for (const [name, x, z] of F.places) F.towns.push({ id: F.towns.length, name, x, z });
  for (const [x0, z0, x1, z1] of F.routes) A.roads.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, vertical: x0 === x1, len: Math.abs(x0 === x1 ? z1 - z0 : x1 - x0), w: 22, district: "highway" });
  for (const t of F.towns) for (let i = -2; i <= 2; i++) A.root.userData.shells.push({ ox: t.x + i * 24, oz: t.z + 30, w: 12, d: 10, group: { rotation: { y: 0 } } });
  A.regions.push({ name: "Frostback Range", biome: "snow", kind: "rect", minX: -3000, maxX: 3000, minZ: -4000, maxZ: -2200 },
    { name: "Precinct 13", subtitle: "Gang City Police", biome: "precinct_site", kind: "rect", minX: 500, maxX: 700, minZ: -800, maxZ: -600 });
  for (const t of F.towns) { const rg = { name: t.name, biome: "forest", kind: "rect", minX: t.x - 76, maxX: t.x + 76, minZ: t.z - 76, maxZ: t.z + 76 }; t.region = rg; A.regions.push(rg); }
  F.plots.push({ label: "Juniper East", x: 236, z: -659, price: 900, side: 0, id: "survey-0" });
  C.city = { arena: A };
  C.player = { pos: { x: 0, y: 0, z: -700 } };
  C.game = { state: "playing", mode: "city", wanted: 0 };
  C.touchMode = true; C.deviceClass = "phone";
  C.onAlways = (n, f) => { C._mapTick = f; };
  // Gang City's world, which a Frontier map must not draw
  C.countryList = () => [{ id: "lib", name: "Republic of Liberty", color: "#ffe092", home: true }];
  C.countryBorders = () => [{ war: true, pts: [] }]; C.countryVersion = () => 1;
  C.countryRecAt = () => ({ id: "lib", name: "Republic of Liberty", home: true }); C.countryAtExact = () => "lib";
  C.worldPlan = { labels: [{ n: "Gulf of Mercy", kind: "sea", x: 0, z: 1000 }] };
  C.cityGangs = [{ id: 1, name: "Vagos", color: 0xffcc00, turf: [1], center: { x: 0, z: -700 } }];
  vm.runInContext(FM, ctx, { filename: "systems/fullmap.js" });
  const M = C.fullMap;
  const pump = (n) => { for (let k = 0; k < n; k++) { clock += 60; rafs.splice(0).forEach((f) => f()); timers.splice(0).forEach((f) => f()); } };
  ok(M.open() === true && M.active, "the map opens");
  ok(cv.width > VW && cv.height > VH && Math.abs(cv.width / cv.height - VW / VH) < 0.01, "the canvas backs the whole phone screen sharp and unstretched (" + cv.width + "x" + cv.height + ")");
  ok(byId.fullMapTitle.textContent === "FRONTIER", "the title is FRONTIER");
  ok(/Close/.test(byId.fullMapClose.textContent), "Close says Close on touch");
  ok(byId.fullMapClear.hidden && byId.fullMapReadout.hidden, "with no waypoint there is no Clear and no 'No waypoint set'");
  pump(4);
  words = []; M.fit(); pump(2); words = []; M.draw();
  const audit = C.mapAudit({ draw: false });
  const lower = new Set(audit.words.map((w) => w.toLowerCase()));
  for (const t of F.towns) ok(lower.has(t.name.toLowerCase()), "the whole-world view letters " + t.name);
  const gang = audit.words.filter((w) => /republic of liberty|your country|at war|gulf of|port vance|precinct|gang city|vagos/i.test(w));
  ok(gang.length === 0, "none of Gang City's names on the Frontier map" + (gang.length ? " (" + gang.join(", ") + ")" : ""));
  ok(audit.overlaps === 0, "no word drawn over another (" + audit.overlaps + ")");
  const key = byId.fullMapLegend.innerHTML.replace(/<[^>]+>/g, " ");
  ok(/Town/.test(key) && /Land for sale/.test(key) && /Your land/.test(key), "the Key names Frontier's marks");
  ok(!/countr|border|at war|front|crew|territor|turf/i.test(key), "the Key has no countries, borders, wars or crews");
  ok(!/tap |click |hover /i.test(key), "the Key carries no instructions");
  ok(byId.fullMap.classList.contains("key-open") === false, "on a phone the Key starts folded");
  byId.fullMapKeyBtn.click();
  ok(byId.fullMap.classList.contains("key-open"), "the Key chip opens the Key");
  byId.fullMapKeyBtn.click();
  // a tap on a town routes there
  const p = M.projection, tw = F.towns.find((t) => t.name === "Salt Flats");
  cv.on.touchstart[0]({ touches: [{ clientX: p.x(tw.x), clientY: p.z(tw.z) }], preventDefault() {} });
  cv.on.touchend[0]({ type: "touchend", touches: [], cancelable: true, preventDefault() {} });
  const wp = M.waypoint();
  ok(wp && wp.label === "Salt Flats" && wp.x === tw.x && wp.z === tw.z, "a tap on a town routes to it");
  ok(!byId.fullMapClear.hidden && !byId.fullMapReadout.hidden && /Salt Flats/.test(byId.fullMapReadout.textContent), "the route shows its readout and a Clear");
  byId.fullMapClose.click();
  ok(!M.active && !body.classList.contains("full-map-open") && cv.width > VW && cv.height > VH, "Close hides the city map and retains the prepared canvas");
  // Diplomacy in landscape, portrait and desktop. The visa and its cost
  // come from the real passport code. The tiny fixtures isolate world events.
  C.game.cityWorld={}; C.game.cash=500; C.landAt=()=>"republic"; C.onUpdate=nop;
  const N=F.places.length, names=F.places.map(t=>t[0]).concat("Kesh");
  names[4]="Test <b> & coast";
  F.on=true;
  const id=i=>i===0?"republic":i===N?"kesh":"frontier"+i;
  F.lands={n:N+1,KESH:N,grid:{},ver:"sample",id,index:x=>names.findIndex((_,i)=>id(i)===x),
    at:()=>0,head:i=>i===4?2:i,held:i=>i===4?"occupied":"",name:i=>names[i],short:i=>names[i],spots:()=>names.map(()=>[])};
  F.realm={N,calm:()=>55,allied:(i,j)=>i+j===11&&Math.min(i,j)===5,likes:()=>5,row:()=>({}),LAND:names.map(()=>({w:.4}))};
  C.polwar={allWars:()=>[{sides:[id(2),id(3)]}]};
  C.jurisdiction={check:(a,b)=>b===id(6)?{wanted:4}:b===id(3)?{extradite:true,source:id(6)}:{}};
  vm.runInContext(src("src/city/passport.js"),ctx,{filename:"passport.js"});
  C.installFrontierTravel(F);
  const tap=(key,value)=>byId.fullMapCountries.on.click[0]({target:{closest:s=>s==="[data-"+key+"]"?{dataset:{[key]:String(value)}}:null}});
  for(const [w,h] of [[852,393],[390,844],[1200,750]]) {
    cv.box={left:0,top:0,width:w,height:h};ctx.innerWidth=w;ctx.innerHeight=h;
    M.open();const panel=byId.fullMapCountries,button=byId.fullMapDiplomacy;
    panel.box=h>w?{left:8,top:420,width:w-16,height:400}:{left:12,top:65,width:300,height:h-90};
    button.click();
    const world=panel.innerHTML;
    ok(/Wars<b>1/.test(world)&&/Alliances<b>1/.test(world)&&/Conquests<b>1/.test(world)&&/Your warrants<b>1/.test(world),"foreign wars, alliances, conquests and warrants at "+w);
    ok(/Your passport/.test(world)&&/Wanted 4★/.test(world)&&!/Test <b>/.test(world)&&/Test &lt;b&gt;/.test(world),"passport, actual warrant and safe names at "+w);
    const q=M.projection;
    ok(F.places.every(([,x,z])=>h>w?q.z(z)<panel.box.top:q.x(x)>panel.box.left+panel.box.width),"all towns fit beside the diplomacy panel at "+w);
    tap("page","list");ok(names.every((n,i)=>panel.innerHTML.includes('data-page="'+i+'"')),"all countries including Kesh at "+w);
    tap("page",3);ok(/Requested by/.test(panel.innerHTML)&&/Coldwater/.test(panel.innerHTML),"extradition source at "+w);
    if(w===852){
      tap("page",N);ok(/7-day visa/.test(panel.innerHTML),"Kesh visa offer");
      tap("apply",N);ok(/7d left/.test(panel.innerHTML)&&C.game.cash===430,"deduct once, show valid visa");
    }
    const t=F.towns[2];
    cv.on.touchstart[0]({ touches:[{clientX:q.x(t.x),clientY:q.z(t.z)}], preventDefault(){} });
    cv.on.touchend[0]({ type:"touchend", touches:[], cancelable:true, preventDefault(){} });
    ok(panel.innerHTML.includes(t.name)&&panel.innerHTML.includes("At war with")&&M.waypoint()===wp,"tap country without replacing your route at "+w);
    button.click();ok(panel.hidden&&M.waypoint()===wp,"return to navigation at "+w); M.close();
  }
}

console.log("fullmap-layout-check: " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

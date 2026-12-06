/* LAYOUT + FAKE-3D SWEEP, WAVE 3 — THE SEATS OF POWER, WHAT WAS LEFT
   (lane "government"). The second wave's book listed what it did not fix
   or did not check in the government lane; this book is that list, done:
   the Situation Room's door, papers and map, the war room, the newsroom
   (the News One studio every TV shows), the President's car and the
   regime's sandbag line, the regime's dressing checked in play, and what
   the federal floors cost on a phone.

   Every view finds its place from things both builds have:
   CBZ.govComplexes (the Executive Mansion, the Bureau), CBZ.govShells()
   by name, CBZ.presidency.sitRoom(), CBZ.newsStudio, CBZ.presidentRegime,
   CBZ.motorcade. The views that need a President swear one in once per run
   (window.__gp); the ones that change the government come last. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// stand at a site and wait for it to be built (once per site per run); the
// player is invulnerable (a guard shooting him mid-run spoils every page)
const ENS = `if (window.__spl) window.__spl.visible = false;
if (window.__stp) window.__stp.visible = false;
// the interaction prompts ("F Stand up") are not part of a picture
{ const pp = document.getElementById("prisonPrompts"); if (pp) pp.style.visibility = "hidden"; }
if (window.__gpRestore) window.__gpRestore();
// the war map pages before these leave the country at war: make peace (no air raids in later pictures)
try { if (CBZ.warroom && CBZ.warroom.enemy && CBZ.warroom.enemy() && CBZ.warroom.peace) CBZ.warroom.peace(); } catch (e) {}
if (CBZ.game) CBZ.game.invuln = 1e9;
const ens = async (id) => { const s = (CBZ.govComplexes || []).find((q) => q.id === id); if (!s || !s.rect) return null;
  // (a seated player is held by his chair: the swearing-in sits him at his desk, and
  // a pos.set alone leaves him there, so the streamer never builds the site)
  try { if (CBZ.propStand) CBZ.propStand(CBZ.player, { instant: true }); } catch (e) {}
  if (!(s.lot && s.built) || !s.__seen) { CBZ.player.pos.set(s.cx, 1, s.cz + s.def.hz * 0.5);
    for (let k = 0; k < 40 && !(s.lot && s.built); k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 900)); }
    for (let k = 0; k < 5; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 700)); }
    s.__seen = true; } return s; };`;
// the government changes: swear a President in (once), then turn the
// country into `want` and wait for the Mansion's dressing to follow
const REGIME = `const regime = async (want) => {
  if (!window.__gp) { window.__gp = {}; try { window.__gp.begin = CBZ.presidencyBegin && CBZ.presidencyBegin(); } catch (e) {} for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 1200)); }
  // the swearing-in sits him at his desk: stand him up (no "Stand up" prompt in the pictures)
  try { if (CBZ.propStand) CBZ.propStand(CBZ.player, { instant: true }); } catch (e) {}
  const P = CBZ.presidency, h = P && P.seat ? P.seat() : null, rec = h && h.rec; if (!rec) throw new Error("no presidency seat");
  if (window.__gp.gov0 == null) window.__gp.gov0 = rec.govType;
  if (rec.govType !== want) CBZ.regimes.transition(rec, want, CBZ.worldDay ? CBZ.worldDay() : 0, 0);
  const RG = CBZ.presidentRegime; for (let k = 0; k < 10 && RG.mode() !== want; k++) { for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); }
  if (RG.mode() !== want) throw new Error("the Mansion's dressing is " + RG.mode() + ", wanted " + want); };
// walk the player with the game's own movement (the W key and the camera's
// heading, as tools/president-walkout.mjs does) toward (tx, tz) for n steps
const walk = (tx, tz, n) => { const P = CBZ.player, tr = []; CBZ.keys = CBZ.keys || {};
  try { for (let i = 0; i < n; i++) { const dx = tx - P.pos.x, dz = tz - P.pos.z; if (Math.hypot(dx, dz) < 0.25) break; CBZ.cam.yaw = Math.atan2(-dx, -dz); CBZ.keys.w = true; CBZ.stepSim(1 / 30); tr.push([+P.pos.x.toFixed(2), +P.pos.y.toFixed(2), +P.pos.z.toFixed(2)]); } }
  finally { CBZ.keys.w = false; } for (let i = 0; i < 12; i++) CBZ.stepSim(1 / 30); return tr; };
const chk = (k, v) => { (window.__chk = window.__chk || {})[k] = v; };
const mark = (name) => { const G = CBZ.presidentRegime._dress && CBZ.presidentRegime._dress.group; const O = G && G.getObjectByName(name); if (!O) return null; O.updateMatrixWorld(true); const v = new THREE.Vector3(); O.getWorldPosition(v); return v; };`;
const REG = (want, body) => ENS + REGIME + ` return (async () => { const s = await ens("execmansion"); if (!s || !s.lot) throw new Error("the Mansion never built"); await regime("${want}"); const cx = s.cx, cz = s.cz, BZ = s.layout && isFinite(s.layout.barrierZ) ? s.layout.barrierZ : cz + 40; ${body} })();`;


// ================================================================ the Situation Room: door, papers, war map
const SITROOM_PAGES = (() => {
/* The Situation Room's door, its papers and its war map: the book pages.
   Every view finds the room the same way on both builds: swear a President
   in, build the room, read CBZ.presidency.sitRoom() (rect, floor, table,
   doorPt) and CBZ.presidency._room.mapPt (the Airstrike verb's spot). */

const ENS = `if (CBZ.game) CBZ.game.invuln = 1e9;
const ens = async (id) => { const s = (CBZ.govComplexes || []).find((q) => q.id === id); if (!s || !s.rect) return null;
  if (!(s.lot && s.built) || !s.__seen) { CBZ.player.pos.set(s.cx, 1, s.cz + s.def.hz * 0.5);
    for (let k = 0; k < 40 && !(s.lot && s.built); k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 900)); }
    for (let k = 0; k < 5; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 700)); }
    s.__seen = true; } return s; };`;
// the room and its frames: dc the door's centre on the corridor face of its
// wall, (nx, nz) out into the corridor, (tx, tz) along the wall;
// at(n, t, y) = n m out into the corridor, t along the wall, y over the floor
const PRES = `if (!window.__gp) { window.__gp = {}; try { window.__gp.begin = CBZ.presidencyBegin && CBZ.presidencyBegin(); } catch (e) {}
  for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 1200)); }
  // the room is built once by these pages even when an earlier page swore the President in
  if (!window.__gpRoom) { window.__gpRoom = true; try { window.__gp.room = CBZ.presidency._buildRoom(); } catch (e) {}
    for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 800)); }
  const RM = CBZ.presidency.sitRoom && CBZ.presidency.sitRoom(); if (!RM) throw new Error("no situation room");
  try { if (CBZ.propStand) CBZ.propStand(CBZ.player, { instant: true }); } catch (e) {}
  const T = RM.table, Y = RM.floorY, sp = (a, b, y) => { const p = T.spot(a, b); return [p.x, Y + y, p.z]; };
  const rc = RM.rect, dp = RM.doorPt; let nx = 0, nz = 0;
  if (dp.x < rc.minX) nx = -1; else if (dp.x > rc.maxX) nx = 1; else if (dp.z < rc.minZ) nz = -1; else nz = 1;
  const tx = nx ? 0 : 1, tz = nx ? 1 : 0;
  const dc = { x: dp.x - nx * 1.2, z: dp.z - nz * 1.2 };
  const at = (n, t, y) => [dc.x + nx * n + tx * t, Y + y, dc.z + nz * n + tz * t];
  const U = CBZ.cityUnitDoors, DR = U ? U.all().filter((q) => String(q.id).indexOf("state:sitroom") === 0) : [];
  const setDoor = async (open) => { for (const d of DR) if (!!d.open !== open) U.setOpen(d, open); for (let i = 0; i < 50; i++) CBZ.stepSim(1 / 30); };`;
const SIT = (body) => ENS + ` return (async () => { const s = await ens("execmansion"); if (!s || !s.lot) throw new Error("mansion never built"); ${PRES} ${body} })();`;

const subjects = [
  { id: "sitroom-door-shut", kind: "fake3d", label: "Situation Room doors from the corridor",
    focus: "BEFORE: one 2.2 m grey slab with a pale box for a window, in three grey boxes for a frame. AFTER: a pair of steel security doors in a pressed-steel frame: wired-glass windows in beaded frames, hinges, lever, kick plates.",
    view: SIT(`CBZ.player.pos.set(...at(4.5, 0, 0.1)); await setDoor(false);
      return { pos: at(3.2, -0.55, 1.72), look: at(0, -0.7, 1.4), fov: 62, stand: at(4.5, 0, 0.1), steps: 10, settleMs: 900 };`) },
  { id: "sitroom-door-open", kind: "fake3d", label: "Situation Room doors standing open",
    focus: "BEFORE: the open door is a plain box with a box for a knob. AFTER: the same leaves you saw shut swing out on their hinges, with the push bars, closers and kick plates on their room side.",
    view: SIT(`CBZ.player.pos.set(...at(4.5, 0, 0.1)); await setDoor(true);
      return { pos: at(3.0, 1.95, 1.7), look: at(0.4, -0.35, 1.1), fov: 64, stand: at(4.5, 1.5, 0.1), steps: 10, settleMs: 900 };`) },
  { id: "sitroom-door-inside", kind: "fake3d", label: "The doors from inside the room",
    focus: "BEFORE: a flat grey slab in a bare gap in the panelling. AFTER: push bars, closers on their arms, kick plates, the frame round the opening and the panelling carried over the head.",
    view: SIT(`CBZ.player.pos.set(...sp(-T.len / 2 - 1.6, 0, 0.1)); await setDoor(false);
      // (from inside, the corridor's left is the picture's right: the doors sit right of the caption)
      return { pos: at(-4.0, 0.25, 1.6), look: at(0, 0.6, 1.4), fov: 62, stand: sp(-T.len / 2 - 1.6, 0, 0.1), steps: 10, settleMs: 900 };`) },
  { id: "sitroom-papers", kind: "fake3d", label: "Papers on the Situation Room table",
    focus: "BEFORE: two cream boxes 5 cm thick for briefing books and a brown slab for a runner. AFTER: at every place a legal pad and a pen; briefing folders, binders, sheets with edges.",
    view: SIT(`await setDoor(false); return { pos: sp(0.9, -1.0, 1.72), look: sp(-0.9, 0.05, 0.74), fov: 60, stand: sp(-T.len / 2 - 1.6, 0, 0.1), steps: 10, settleMs: 900 };`) },
  { id: "sitroom-president-place", kind: "fake3d", label: "The President's place at the head of the table",
    focus: "BEFORE: nothing in front of the President's chair. AFTER: his leather folder with the seal on its cover, his pad and pen, at the head of the table.",
    view: SIT(`await setDoor(false); return { pos: sp(T.len / 2 + 0.5, 0.5, 1.42), look: sp(T.len / 2 - 0.3, -0.08, 0.74), fov: 56, stand: sp(-T.len / 2 - 1.6, 0, 0.1), steps: 10, settleMs: 900 };`) },
  { id: "sitroom-war-map", kind: "fake3d", label: "The war map at the head of the table, at war",
    focus: "BEFORE: at war, the map is a beige board 12 mm thick with nothing on it. AFTER: a printed map of the country and the war: the enemy, the front, air stations, bunkers, strikes, with pins, unit blocks, weights, a ruler and dividers on it.",
    view: SIT(`await setDoor(false);
      // war, the way the President orders it: the red phone's own verb
      const W = CBZ.warroom; window.__war = { before: W && W.enemy ? W.enemy() : null };
      const WM = CBZ.presidency._room.warMap; window.__wm0 = WM ? { war: WM.war, refreshes: WM.refreshes, paints: WM.paints, pinned: WM.pinned } : null;
      if (W && !W.enemy()) {
        let r = null; try { r = CBZ.presidency.press("war"); } catch (e) { r = { ok: false, why: String(e) }; }
        window.__war.press = r && { ok: r.ok, why: r.why || null, line: r.line || null };
        // Congress can vote it down: then the call the war room makes itself
        if (!W.enemy()) { const g = W.canWar(); window.__war.gate = g; if (g.ok && CBZ.polwar && CBZ.polwar.declareWar) CBZ.polwar.declareWar(W.nation(), g.foe, { byPlayer: true }); }
      }
      window.__war.after = W && W.enemy ? W.enemy() : null;
      for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 600));
      const m = CBZ.presidency._room.mapPt; if (!m) throw new Error("no map point");
      const p0 = T.spot(0, 0), p1 = T.spot(1, 0), ax = p1.x - p0.x, az = p1.z - p0.z;
      return { pos: [m.x + ax * 1.05, Y + 2.0, m.z + az * 1.05], look: [m.x - ax * 0.1, Y + 0.74, m.z - az * 0.1], fov: 58, stand: sp(-T.len / 2 - 1.6, 0, 0.1), steps: 10, settleMs: 1200 };`) },
  { id: "sitroom-war-map-close", kind: "fake3d", label: "The war map up close",
    focus: "BEFORE: a blank board. AFTER: the printed country and the enemy's, the front with the unit blocks either side of it, pins with flags on the capitals, pins on the air stations and bunkers, a brass weight on each corner.",
    view: SIT(`const m = CBZ.presidency._room.mapPt; if (!m) throw new Error("no map point");
      const p0 = T.spot(0, 0), p1 = T.spot(1, 0), ax = p1.x - p0.x, az = p1.z - p0.z;
      return { pos: [m.x + ax * 0.42, Y + 1.5, m.z + az * 0.42], look: [m.x - ax * 0.06, Y + 0.745, m.z - az * 0.06], fov: 52, stand: sp(-T.len / 2 - 1.6, 0, 0.1), steps: 6, settleMs: 900 };`) },
];
return subjects;
})();

// ================================================================ the News One studio
const STUDIO_PAGES = (() => {
/* The News One studio pages (government lane, wave 3).

   The studio is its own THREE.Scene ("newsone-studio"), never in the world.
   These views catch that scene and its camera while
   CBZ.newsStudio.render("anchor", null, dt) draws, render it again into a
   render target with the TV's colour pipeline (an sRGB target shown on an
   unlit plane, colour 0xe2e2e2, no tone mapping, as newsroom.js's TV
   material), and hold that picture in front of the stage's camera at
   (0, 5000, -10), where no other camera looks.

   PLANES: every view here starts by hiding window.__spl (the lane survey's
   page plane) and window.__stp (this file's page planes: a group at y 5000,
   culled for every camera but the one these views aim at it). A view after
   these pages can hide it with: if (window.__stp) window.__stp.visible = false;

   WHERE: the after build's video wall shows the real downtown only when
   downtown is standing round the player, so the studio views stand the
   player downtown first (both builds: the same place). The TV view goes back
   to the Executive Mansion and waits for it to stand again, so the pages
   after these find the player where they expect him. */

// the stage hides the page's DOM before a view; a speech line or prompt the
// view's own steps bring up is hidden again before the shot
const HIDE = `if (window.__spl) window.__spl.visible = false; if (window.__stp) window.__stp.visible = false;
const hideDom = () => { const cv = CBZ.renderer.domElement; for (const el of Array.from(document.body.children)) { if (el === cv || (el.contains && el.contains(cv)) || el.id === "__l3dOverlay") continue; el.style.visibility = "hidden"; } };`;

// stand the player in the middle of downtown until its towers are built and
// shown (the wall's city picture needs them; the after build only)
const DOWNTOWN = `
const C0 = (CBZ.CITY && CBZ.CITY.center) || { x: 0, z: -700 }, AR = CBZ.city.arena;
const standing = () => { let n = 0, up = 0; for (const l of (AR.lots || [])) { const b = l && l.building; if (!b || Math.abs(l.cx - C0.x) > 210 || Math.abs(l.cz - C0.z) > 210) continue; n++;
  let p = b.group; while (p && p.visible !== false && !p.isScene) p = p.parent; if (p && p.isScene) up++; } return n >= 10 && up >= 0.85 * n; };
if (Math.hypot(CBZ.player.pos.x - C0.x, CBZ.player.pos.z - C0.z) > 150 || !standing()) {
  try { if (CBZ.propStand) CBZ.propStand(CBZ.player, { instant: true }); } catch (e) {}
  CBZ.player.pos.set(C0.x, 1, C0.z);
  for (let k = 0; k < 45 && !standing(); k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 700)); }
  for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30);
}
(window.__downtown = window.__downtown || []).push(standing());`;

// set the sky phase and step until the sun hour is really there (0.42 =
// 16:05, the stage's own hour: the day anchor; 0.62 = 20:53: the night
// anchor and the night wall)
const HOUR = (phase) => `
if (CBZ.dayPhase) {
  const want = (${phase} * 24 + 6) % 24, hr = () => (CBZ.citySunHour ? +CBZ.citySunHour() : want);
  CBZ.dayPhase(${phase}); for (let i = 0; i < 12; i++) CBZ.stepSim(1 / 30);
  for (let i = 0; i < 240 && Math.abs(hr() - want) > 0.25; i++) { if (i % 30 === 0) CBZ.dayPhase(${phase}); CBZ.stepSim(1 / 30); }
  (window.__hours = window.__hours || []).push([${phase}, +hr().toFixed(2)]);
}`;

// catch the studio scene and its camera, in the desk framing (newsroom.js
// picks desk or close per story; its choice is put back after the shot).
// Eight seconds of pictures, so the after build's wall has had its try at
// the city (every 6 s of picture).
const CAP = (phase) => `${HOUR(phase)}
const NS = CBZ.newsStudio; if (!NS) throw new Error("no studio");
const fr0 = NS.framing(); NS.framing("desk");
const RR = window.__l3d.realRender, R = CBZ.renderer; let cap = null;
R.render = function (sc, cm) { if (sc && sc.name === "newsone-studio" && !cap) cap = { sc: sc, cam: cm }; return RR.apply(this, arguments); };
try { for (let i = 0; i < 20; i++) NS.render("anchor", null, 0.4); } finally { R.render = RR; }
if (!cap) throw new Error("studio never drew: " + JSON.stringify(NS.audit()));
window.__studioAudit = NS.audit();`;

// render the caught scene with camera `cm` into a target and hold it on the
// page at box { w, cx, cy } (page px of the 1180 x 700 frame)
const SHOW = `
const show = (cm, aspect, box) => {
  const rw = Math.round(box.w * 2), rh = Math.round(box.w * 2 / aspect);
  let rt = window.__stRT;
  if (!rt || rt.width !== rw || rt.height !== rh) { if (rt) rt.dispose(); rt = window.__stRT = new THREE.WebGLRenderTarget(rw, rh, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace; }
  cm.aspect = aspect; cm.updateProjectionMatrix(); cm.updateMatrixWorld(true);
  const prev = R.getRenderTarget(); R.setRenderTarget(rt); R.clear(); RR.call(R, cap.sc, cm); R.setRenderTarget(prev);
  let G = window.__stp;
  if (!G) {
    G = window.__stp = new THREE.Group(); G.name = "__stp";
    const mk = (color, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: color, depthTest: false, depthWrite: false, fog: false, transparent: true })); m.material.toneMapped = false; m.renderOrder = order; G.add(m); return m; };
    G.userData.back = mk(0x14171c, 1e6); G.userData.pic = mk(0xe2e2e2, 1e6 + 1);
    CBZ.scene.add(G);
  }
  const pic = G.userData.pic; pic.material.map = rt.texture; pic.material.needsUpdate = true;
  const dd = 10, hh = 2 * dd * Math.tan(25 * Math.PI / 180), ww = hh * 1180 / 700;
  G.position.set(0, 5000, -dd); G.rotation.set(0, 0, 0); G.visible = true;
  G.userData.back.scale.set(ww * 1.1, hh * 1.1, 1);
  const pw = ww * box.w / 1180; pic.scale.set(pw, pw / aspect, 1);
  pic.position.set((box.cx - 590) / 1180 * ww, -(box.cy - 350) / 700 * hh, 0.01);
  NS.framing(fr0);
  hideDom();
  return { pos: [0, 5000, 0], look: [0, 5000, -dd], fov: 50, stand: [CBZ.player.pos.x, CBZ.player.pos.y, CBZ.player.pos.z], steps: 0 };
};
// the seated anchor's box (visible meshes only)
const anchorBox = () => {
  let A = null; cap.sc.traverse((o) => { if (o.name === "newsone-anchor" && o.visible) A = o; });
  if (!A) throw new Error("no anchor at the desk");
  A.updateMatrixWorld(true);
  const bx = new THREE.Box3(), tmp = new THREE.Box3();
  A.traverse((o) => { if (!o.isMesh || !o.geometry) return; for (let p = o; p && p !== A; p = p.parent) if (p.visible === false) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); bx.union(tmp); });
  return bx;
};`;

// the TV's own lens: same place, same 26 degree lens, 16:9; shown at 940 px
// in the lower right so the caption sits over the margin
const TV_FRAMING = `const cm = cap.cam.clone(); return show(cm, 512 / 288, { w: 940, cx: 1180 - 12 - 470, cy: 700 - 12 - 264 });`;

// a second camera on the studio floor, front right, pulled back: the whole set
const WIDE = `const bx = anchorBox(), c = bx.getCenter(new THREE.Vector3()), top = bx.max.y;
  const cm = new THREE.PerspectiveCamera(50, 1180 / 700, 0.1, 80);
  cm.position.set(c.x + 2.5, top + 0.6, c.z + 5.3); cm.lookAt(c.x + 0.15, top - 0.75, c.z - 1.0);
  return show(cm, 1180 / 700, { w: 1180, cx: 590, cy: 350 });`;

// THE CITY SHOT'S COST (after build only): the wall's first city picture
// after the player reaches downtown also uploads the buffers the far-cull had
// evicted (the harness camera never draws downtown, so the shot is first).
// One more shot through the hook is the warm cost: kept in window.__cityCost.
const WARM = (phase) => `if (NS._cityShot) { const w = NS._cityShot(); if (w) (window.__cityCost = window.__cityCost || []).push(Object.assign({ phase: ${phase}, coldMax: NS.audit().msCityMax }, w)); }`;

// a studio view: downtown (optional), the hour, the catch, the camera
const STUDIO = (phase, body, here) => `${HIDE} return (async () => { ${here ? "" : DOWNTOWN} ${CAP(phase)} ${here ? "" : WARM(phase)} ${SHOW} ${body} })();`;

// THE REAL TV: the President's office set in the Executive Mansion, with the
// picture newsroom.js puts on every set (the studio and the overlay on it)
const ENS = `if (CBZ.game) CBZ.game.invuln = 1e9;
const ens = async (id) => { const s = (CBZ.govComplexes || []).find((q) => q.id === id); if (!s || !s.rect) return null;
  if (!(s.lot && s.built) || !s.__seen) { CBZ.player.pos.set(s.cx, 1, s.cz + s.def.hz * 0.5);
    for (let k = 0; k < 40 && !(s.lot && s.built); k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 900)); }
    for (let k = 0; k < 5; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 700)); }
    s.__seen = true; } return s; };`;
const OFFICE_TV = `${HIDE} ${ENS}
return (async () => {
  ${HOUR(0.42)}
  // back from downtown: stand at the mansion until it is built and shown again
  const s0 = (CBZ.govComplexes || []).find((q) => q.id === "execmansion");
  if (!s0 || !s0.rect) throw new Error("no Executive Mansion");
  const home = () => { const b = s0.lot && s0.lot.building; let p = b && b.group; if (!p) return null; while (p && p.visible !== false && !p.isScene) p = p.parent; return !!(p && p.isScene); };
  if (Math.hypot(CBZ.player.pos.x - s0.cx, CBZ.player.pos.z - s0.cz) > 150) {
    try { if (CBZ.propStand) CBZ.propStand(CBZ.player, { instant: true }); } catch (e) {}
    CBZ.player.pos.set(s0.cx, 1, s0.cz + s0.def.hz * 0.5);
    for (let k = 0; k < 30 && home() !== true; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 700)); if (home() === null && k >= 10) break; }
    for (let k = 0; k < 5; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 600)); }
  }
  const s = await ens("execmansion"); if (!s || !s.lot) throw new Error("mansion never built");
  if (!window.__gp) { window.__gp = {}; try { window.__gp.begin = CBZ.presidencyBegin && CBZ.presidencyBegin(); } catch (e) {}
    for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 1500)); }
  const O = CBZ.presidentOffice; let tv = O && O._tv ? O._tv() : null;
  if (!tv && O && O._placeAtDesk) { O._placeAtDesk(); for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30); tv = O._tv(); }
  if (!tv) throw new Error("no television in the office");
  if (CBZ.news.liveState && CBZ.news.liveState()) CBZ.news.live(null);
  try { if (CBZ.propStand) CBZ.propStand(CBZ.player, { instant: true }); } catch (e) {}     // out of the desk chair (no "Stand up" prompt over the set)
  // stand in front of the set, point the game camera at it, and let
  // newsroom.js draw its pictures (it only draws a set the camera sees)
  const fy = tv.y - 1.95, ex = tv.x + tv.nx * 2.2, ez = tv.z + tv.nz * 2.2;
  CBZ.player.pos.set(ex, fy + 0.05, ez);
  const gc = CBZ.camera, rx = tv.nz, rz = -tv.nx;
  let ok = false;
  for (let k = 0; k < 400 && !ok; k++) {
    gc.position.set(ex, tv.y, ez); gc.lookAt(tv.x, tv.y, tv.z); gc.updateMatrixWorld(true);
    CBZ.news._tick(0.14);
    const a = CBZ.news.audit(); ok = k > 8 && a.shot === "anchor" && a.picture === "studio";
  }
  window.__tvShot = CBZ.news.audit();
  hideDom();
  const px = ex + rx * 0.35, pz = ez + rz * 0.35;
  return { pos: [px, tv.y + 0.12, pz], look: [tv.x - rx * 0.28, tv.y + 0.16, tv.z - rz * 0.28], fov: 50, stand: [ex, fy + 0.05, ez], steps: 0, settleMs: 200 };
})();`;

const subjects = [
  { id: "studio-desk", kind: "fake3d", label: "News One: the anchor desk, as every TV shows it",
    focus: "BEFORE: a skyline painted on a card, a desk of three boxes, one box for a chair back, two bars with box lamps. AFTER: a real news desk, a padded high-back chair, Fresnel lights hung from a truss, and the real city on an LED video wall.",
    view: STUDIO(0.42, TV_FRAMING) },
  { id: "studio-wide", kind: "fake3d", label: "News One: the whole studio from a floor camera",
    focus: "BEFORE: planes and boxes floating in the dark. AFTER: the set on a raised floor, the desk with its NEWS ONE panel and lit line, the chair, a box truss on wire ropes with Fresnels, LED panels on stands, the curved video wall in its frame.",
    view: STUDIO(0.42, WIDE) },
  { id: "studio-night", kind: "fake3d", label: "News One at night: the night anchor at the same desk",
    focus: "BEFORE: the night anchor in front of the painted skyline card, at the desk of boxes. AFTER: the night anchor at the same desk, elbows on it, and the city at night on the video wall.",
    view: STUDIO(0.62, TV_FRAMING) },
  { id: "studio-tv", kind: "fake3d", label: "News One on the TV in the President's office",
    focus: "BEFORE: behind the headline, a desk of boxes and a painted skyline card. AFTER: the same TV shows the new set: the desk, the chair, the lights and the city on the video wall.",
    view: OFFICE_TV },
];

const parts = { HIDE, DOWNTOWN, HOUR, CAP, SHOW, TV_FRAMING, WIDE, STUDIO, OFFICE_TV };
return subjects;
})();

// the war map pages leave the country at war: the studio pages make peace first (no air raids later)
for (const s of STUDIO_PAGES) s.view = "try { if (CBZ.warroom && CBZ.warroom.enemy && CBZ.warroom.enemy() && CBZ.warroom.peace) CBZ.warroom.peace(); } catch (e) {}\n" + s.view;

const subjects = [
  // ---------------------------------------------------------------- FIRST: the government changes before the Mansion has ever been built
  // (it must be the first page: once any page has been to the Mansion its
  // house stands for the rest of the run). The next page puts the republic back.
  { id: "gov-regime-away", kind: "play", label: "The Mansion under a crown that came while you were away",
    focus: "FOUND IN PLAY. BEFORE: when the government changed while the Mansion was not built (a saved game that starts under a crown, or a coup while you are across the map), the banners were hung where the old two-storey house had them, short and low on the front, and never moved. AFTER: they are hung again on the house that stands there, from under its cornice.",
    view: ENS + REGIME + ` return (async () => {
      const s0 = (CBZ.govComplexes || []).find((q) => q.id === "execmansion"); if (!s0) throw new Error("no Mansion");
      const away = !(s0.lot && s0.built), hadLayout = !!s0.layout;
      await regime("monarchy");
      const rec = CBZ.presidency.seat().rec, gov0 = window.__gp.gov0;
      window.__gpRestore = function () { window.__gpRestore = null; if (rec.govType !== gov0) CBZ.regimes.transition(rec, gov0, CBZ.worldDay ? CBZ.worldDay() : 0, 0); for (let i = 0; i < 90; i++) CBZ.stepSim(1 / 30); };
      const s = await ens("execmansion"); if (!s || !s.lot) throw new Error("the Mansion never built");
      for (let k = 0; k < 4; k++) { for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 300)); }
      const Dd = CBZ.presidentRegime._dress;
      chk("away", { away: away, hadLayout: hadLayout, mode: CBZ.presidentRegime.mode(), rehung: Dd.layoutFor === undefined ? "old build" : Dd.layoutFor === s.layout });
      const cx = s.cx, cz = s.cz;
      try { if (CBZ.propStand) CBZ.propStand(CBZ.player, { instant: true }); } catch (e) {}
      return { pos: [cx + 7, 9, cz + 27], look: [cx, 6.5, cz - 17], fov: 58, stand: [cx, 0.4, cz + 8], steps: 0, settleMs: 1500 };
    })();` },
  // ---------------------------------------------------------------- the federal floors on a phone (this page also puts the republic back)
  { id: "gov-federal-phone", kind: "layout", label: "The Bureau's office floors, on a phone",
    focus: "MEASURED ON A PHONE (the game's phone setting, the CPU slowed to a phone's). BEFORE: driving up to the Bureau, its buildings and all their planned office floors were built in one single frame. AFTER: the floors are built one at a time over the frames that follow, so the work is spread out. The measured costs are on this chapter's first page.",
    view: ENS + ` return (async () => { const s = await ens("agency"); if (!s || !s.lot) throw new Error("the Bureau never built");
      const sh = CBZ.govShells().find((q) => q.site === "agency" && q.name === "Bureau Headquarters"); if (!sh) throw new Error("no Bureau Headquarters");
      return Object.assign(H.eye(sh.b, 10.4, -40, 10.4, 10, { floor: 2, fov: 75 }), { steps: 40, settleMs: 2000 }); })();` },
  ...SITROOM_PAGES,
  ...STUDIO_PAGES,
  // ---------------------------------------------------------------- the regime's dressing, in play (it changes the government: last)
  { id: "gov-regime-sentry", kind: "play", label: "The Mansion under a crown: standing in a sentry box",
    focus: "CHECKED IN PLAY. The crown's sentry boxes at the foot of the steps were only ever photographed. Here the player walks up to one and in: he steps up onto its stone floor and stops at its back wall. They work as sentry boxes.",
    view: REG("monarchy", `const p = mark("regime-guardpost-e"); if (!p) throw new Error("no sentry box");
      CBZ.player.pos.set(p.x - 0.2, p.y + 0.3, p.z + 3.2); for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
      const tr = walk(p.x, p.z - 0.3, 70), end = tr[tr.length - 1] || [0, 0, 0];
      chk("sentry", { box: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], end: end, onPlinth: end[1] > p.y + 0.12, inside: Math.abs(end[0] - p.x) < 0.6 && end[2] < p.z + 0.75 && end[2] > p.z - 0.8 });
      CBZ.cam.yaw = 0; for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 30);
      return { pos: [p.x + 2.4, p.y + 1.9, p.z + 4.6], look: [p.x, p.y + 1.1, p.z], fov: 52, stand: [CBZ.player.pos.x, CBZ.player.pos.y, CBZ.player.pos.z], steps: 0, showPlayer: true };`) },
  { id: "gov-regime-stage", kind: "play", label: "The Mansion under communism: up the steps to the lectern",
    focus: "CHECKED IN PLAY. The speaking stage was only ever photographed. Here the player walks to the steps at its end, climbs them onto the stage and goes to the lectern: the treads carry him up, the stage holds him, and the President's car still stops clear of it.",
    view: REG("communism", `const L = mark("regime-lectern"); if (!L) throw new Error("no lectern");
      const TOP = L.y - 0.01, z0 = L.z - 1.05, zc = z0 - 1.8 + 0.8, g0 = 0;
      CBZ.player.pos.set(L.x + 5.6, 0.4, zc); for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
      const t1 = walk(L.x + 1.2, zc, 90), t2 = walk(L.x, L.z - 0.55, 60), end = t2[t2.length - 1] || t1[t1.length - 1] || [0, 0, 0];
      // the stage's own collider (6.4 x 3.6) and the parked state car at the steps
      const SC = ((CBZ.presidentRegime._dress && CBZ.presidentRegime._dress.cols) || []).find((c) => Math.abs(c.maxX - c.minX - 6.4) < 0.2 && Math.abs(c.maxZ - c.minZ - 3.6) < 0.2);
      const car = CBZ.motorcade && CBZ.motorcade.car(), cg = car && SC ? Math.hypot(Math.max(SC.minX - car.pos.x, 0, car.pos.x - SC.maxX), Math.max(SC.minZ - car.pos.z, 0, car.pos.z - SC.maxZ)) - 1.1 : null;
      chk("stage", { top: +TOP.toFixed(2), maxY: Math.max.apply(null, t1.concat(t2).map((q) => q[1])), end: end, onStage: Math.abs(end[1] - TOP) < 0.25, atLectern: Math.hypot(end[0] - L.x, end[2] - L.z) < 1.2, carClearM: cg == null ? null : +cg.toFixed(2) });
      return { pos: [L.x + 5.2, TOP + 2.4, L.z + 6.4], look: [L.x, TOP + 0.9, L.z - 0.6], fov: 52, stand: [CBZ.player.pos.x, CBZ.player.pos.y, CBZ.player.pos.z], steps: 0, showPlayer: true };`) },
  { id: "gov-regime-sandbags", kind: "play", label: "The Mansion under a dictatorship: walking into the sandbag line",
    focus: "CHECKED IN PLAY. The sandbag line was only ever photographed. Here the player walks straight at it across the motor court and is stopped by it, and walking up the drive he passes through the gap in the middle.",
    view: REG("dictatorship", `CBZ.player.pos.set(cx, 0.4, BZ + 6); for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30);
      const g = walk(cx, BZ - 6, 90), gEnd = g[g.length - 1] || [0, 0, 0];
      CBZ.player.pos.set(cx + 12, 0.4, BZ + 6); for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30);
      const w = walk(cx + 12, BZ - 6, 90), wEnd = w[w.length - 1] || [0, 0, 0];
      chk("sandbags", { line: +BZ.toFixed(2), wallStop: wEnd, stopped: wEnd[2] > BZ + 0.4, gapEnd: gEnd, through: gEnd[2] < BZ - 2 });
      return { pos: [cx + 17.5, 3.2, BZ + 8.5], look: [cx + 11, 0.7, BZ - 0.5], fov: 54, stand: [CBZ.player.pos.x, CBZ.player.pos.y, CBZ.player.pos.z], steps: 0, showPlayer: true };`) },
  { id: "gov-motorcade-line", kind: "layout", label: "The Mansion under a dictatorship: the President's car leaving",
    focus: "BEFORE: the column cut across the motor court corner to corner and drove straight through the sandbag line, 13 m from the gap. AFTER: the gap is wide enough for both lanes, and the cars come straight up and down the drive through it, bending round the fountain only once clear of the bags.",
    view: REG("dictatorship", `const M = CBZ.motorcade; if (!M) throw new Error("no motorcade");
      const ds = M.destinations(), d = ds.find((q) => q.id !== "home") || ds[0]; if (!d) throw new Error("nowhere to go");
      const went = M.go(d.id);
      const cols = (CBZ.presidentRegime._dress && CBZ.presidentRegime._dress.cols) || [];
      const bags = cols.filter((c) => c.maxX - c.minX > 10 && c.maxZ - c.minZ < 2);
      let hit = 0, c = null, at = null;
      for (let k = 0; k < 1500; k++) { CBZ.stepSim(1 / 30); c = M.car(); if (!c) continue;
        for (const b of bags) if (c.pos.x > b.minX - 1.1 && c.pos.x < b.maxX + 1.1 && c.pos.z > b.minZ - 1.1 && c.pos.z < b.maxZ + 1.1) hit++;
        if (c.pos.z > BZ - 0.3) { at = [+(c.pos.x - cx).toFixed(1), +(c.pos.z - cz).toFixed(1)]; break; } }
      chk("motorcade", { went: went, at: at, stepsInBags: hit, bags: bags.length });
      // the player rides in the column: his car's speed dial is not part of the picture
      const cl = document.getElementById("cCluster"); if (cl) cl.style.visibility = "hidden";
      return { pos: [cx + 7, 24, BZ + 27], look: [cx - 5, 0, BZ - 3], fov: 56, stand: [cx + 7, 0.4, BZ + 27], steps: 0, settleMs: 400 };`) },
];

export default layout3dPreset({
  id: "layout3d3-government", title: "The seats of power, what was left",
  description: "The Situation Room's door, papers and war map, the News One studio, the President's car and the sandbag line, the regime's dressing checked in play, and the federal floors on a phone.",
  subjects,
});

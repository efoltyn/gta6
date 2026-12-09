/* DOCKS AND GROUND YOU COULD SINK INTO — tools/visual-compare preset.

   OWNER (2026-12-09): "look how the ground of docks in the marina has no
   colliders so you swim thru it", "so i can climb from water to docks",
   "also the ground in gas stations in saltlands ... you sink".

   Gang City, played the way a player does it:
     1. dropped in the marina 3 m off a finger pontoon, W held toward it 4 s
        (did the swimmer stop at the float, or end up inside it?)
     2. Space (the swim climb-out) right there (are you standing on the finger?)
     3. standing on the Saltlands Fuel forecourt (feet vs the drawn concrete)
     4. standing in a city filling station's store (feet vs the drawn floor)
   "Drawn" is measured by a ray down onto the station's own meshes, so the
   number is what the eye sees, not what the code meant.

   Run: ba --preset dock-ground-solid --before-ref origin/main
   HARNESS TRAP: stage() is serialized; nothing in module scope is reachable. */
const subjects = [
  { id: "swim-into-finger", ch: 0, label: "Swim at a marina finger pontoon", focus: "W held toward the float for 4 s. Did the body stop at its side?" },
  { id: "climb-onto-finger", ch: 1, label: "Space beside it", focus: "The swim climb-out, right there in the water." },
  { id: "saltlands-forecourt", ch: 2, label: "Saltlands Fuel forecourt", focus: "Feet against the concrete you can see." },
  { id: "station-store-floor", ch: 3, label: "Inside a city filling station", focus: "Feet against the store floor you can see." },
];

async function stage(input) {
  const CBZ = window.CBZ, T = window.THREE, sub = input.subject;
  if (!CBZ || !T || !CBZ.stepSim) return { ok: false, missing: "engine" };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let D = window.__dock;
  if (!D) {
    D = window.__dock = {
      chapter: -1, m: {}, cam: null,
      step(n, hold) {
        for (let i = 0; i < n; i++) {
          if (CBZ.game.state !== "playing") CBZ.game.state = "playing";
          const P = CBZ.player;
          if (P) { P.hp = 100; P.dead = false; P.stamina = 100; }
          if (hold) { hold(); } else if (CBZ.keys) { CBZ.keys.w = false; CBZ.keys[" "] = false; }
          CBZ.hitstop = 0;
          try { CBZ.stepSim(1 / 60); } catch (e) { D.err = String(e).slice(0, 160); }
        }
      },
      sec(s, hold) { D.step(Math.max(1, Math.round(s * 60)), hold); },
      async boot() {
        for (let t = 0; t < 4000 && !(CBZ.game && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]')); t++) await sleep(150);
        const mb = document.querySelector('[data-mode="city"]');
        if (!mb) return false;
        if (CBZ.CONFIG) { CBZ.CONFIG.GANG_PERSIST = false; CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; }
        mb.click();
        // (the hitman campaign's opening holds the state off "playing": off above)
        // (a headless boot of the whole city is ~200 s, before and after alike)
        // HARNESS TRAP: headless Chrome drops pointer lock, so camera.js parks a
        // fully built city at "paused" and Play does not resume it: unpause by hand
        for (let t = 0; t < 1700 && !(CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena); t++) {
          if (CBZ.game.state === "paused" && CBZ.game.mode === "city") { CBZ.game.state = "playing"; continue; }
          const pb = document.getElementById("playBtn");
          if (pb && CBZ.game.state !== "loading") pb.click();
          await sleep(350);
        }
        if (CBZ.game.state !== "playing") return false;
        if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
        for (let t = 0; t < 400; t++) { const c = document.getElementById("bootload"); if (!c || getComputedStyle(c).display === "none") break; await sleep(100); }
        D._raf = window.requestAnimationFrame;
        window.requestAnimationFrame = function () { return 0; };
        D.sec(1.5);
        return true;
      },
      place(x, z, y) {
        const P = CBZ.player;
        P.driving = false; P.vy = 0;
        P.pos.set(x, y, z);
        if (P.vel) { P.vel.x = 0; P.vel.y = 0; P.vel.z = 0; }
      },
      // the drawn floor: a ray down onto every visible mesh near (x, z) but the
      // player (stations get merged into the city's batches, so their own
      // group may hold nothing)
      drawnTopAt(x, z, y) {
        const rc = new T.Raycaster(new T.Vector3(x, y + 2.5, z), new T.Vector3(0, -1, 0), 0, 6);
        const pg = CBZ.playerChar && CBZ.playerChar.group;
        let best = null;
        const bb = new T.Box3();
        CBZ.scene.traverse((o) => {
          if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes.position || !o.geometry.attributes.position.array) return;
          for (let p = o; p; p = p.parent) if (p === pg || p.visible === false) return;
          if (!o.isInstancedMesh) {
            if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
            bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
            if (x < bb.min.x || x > bb.max.x || z < bb.min.z || z > bb.max.z || bb.min.y > y + 2.5 || bb.max.y < y - 3.5) return;
          }
          const h = [];
          try { o.raycast(rc, h); } catch (e) { return; }
          for (const k of h) if (k.face && (best == null || k.point.y > best)) best = k.point.y;
        });
        return best;
      },
      look(px, py, pz, cx, cy, cz) {
        const cam = CBZ.camera;
        D.cam = [px, py, pz, cx, cy, cz];
        cam.position.set(px, py, pz); cam.lookAt(cx, cy, cz); cam.updateMatrixWorld(true);
      },
    };
    window.__cbzVisualCompare = {
      async render() {
        const canvas = CBZ.renderer && CBZ.renderer.domElement;
        for (const child of Array.from(document.body.children)) {
          if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
          child.style.visibility = "hidden";
        }
        if (D.cam) D.look.apply(null, D.cam);
        const cam = CBZ.camera; cam.aspect = input.width / input.height; cam.updateProjectionMatrix();
        const pg = CBZ.playerChar && CBZ.playerChar.group;
        if (pg) pg.visible = true;
        await new Promise((res) => D._raf.call(window, () => { CBZ.renderer.render(CBZ.scene, CBZ.camera); res(); }));
        await new Promise((r) => setTimeout(r, 300));
      },
    };
  }
  if (D.bootFailed) throw new Error("city never started");
  if (D.chapter < 0) {
    if (!await D.boot()) { D.bootFailed = true; throw new Error("city never started"); }
    D.chapter = -0.5;
  }
  const want = sub.ch | 0, P = CBZ.player;
  const surf = (x, z) => CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z) : -0.48;

  if (want <= 1 && !D.fin) {
    const M = CBZ.cityMarina, rig = M && M.pontoonRig();
    if (!rig) throw new Error("no marina pontoon rig");
    const pose = rig.pose();
    let fin = null;
    for (const d of rig.decks()) {
      const thin = Math.min(d.hw, d.hd), long = Math.max(d.hw, d.hd);
      if (thin > 0.5 || long < 3) continue;
      const wx = pose.x + d.x, wz = pose.z + d.z, alongZ = d.hd > d.hw;
      for (const sg of [-1, 1]) {
        const sx = alongZ ? wx + sg * 3.4 : wx, sz = alongZ ? wz : wz + sg * 3.4;
        if (!CBZ.cityWaterAt || !CBZ.cityWaterAt(sx, sz)) continue;
        let clear = true;
        for (const c of (CBZ.cityCars || [])) if (c && c.pos && Math.hypot(c.pos.x - (sx + wx) / 2, c.pos.z - (sz + wz) / 2) < 5) clear = false;
        if (clear) { fin = { d, wx, wz, sx, sz, alongZ }; break; }
      }
      if (fin) break;
    }
    if (!fin) throw new Error("no clear finger");
    D.fin = fin;
  }
  if (want === 0 && D.chapter < 0) {
    D.chapter = 0;
    const f = D.fin;
    D.place(f.sx, f.sz, surf(f.sx, f.sz) - 1.2);
    CBZ.citySwimBegin({ y: surf(f.sx, f.sz) - 1.45 });
    D.sec(0.4);
    const yaw = Math.atan2(-(f.wx - f.sx), -(f.wz - f.sz));
    let inside = 0;
    D.sec(4, function () {
      CBZ.cam.yaw = yaw; CBZ.keys.w = true;
      const lx = P.pos.x - f.wx, lz = P.pos.z - f.wz;
      if (Math.abs(lx) < f.d.hw - 0.05 && Math.abs(lz) < f.d.hd - 0.05) inside = 1;
    });
    CBZ.keys.w = false;
    D.sec(0.2);
    const gap = f.alongZ ? Math.abs(P.pos.x - f.wx) - f.d.hw : Math.abs(P.pos.z - f.wz) - f.d.hd;
    const st = CBZ.citySwimState ? CBZ.citySwimState() : {};
    D.m = { wentInsideFloat: inside, bodyCentreToFloatSide: +gap.toFixed(2), swimming: st.swimming ? 1 : 0, climbOffered: st.climbVerb || "none" };
    const ox = f.alongZ ? 0 : 4.2, oz = f.alongZ ? 4.2 : 0;
    const wy = surf(P.pos.x, P.pos.z);
    D.look(P.pos.x + ox, wy + 1.6, P.pos.z + oz, (P.pos.x + f.wx) / 2, wy - 0.2, (P.pos.z + f.wz) / 2);
  }
  if (want === 1 && D.chapter < 1) {
    D.chapter = 1;
    const f = D.fin;
    const st0 = CBZ.citySwimState ? CBZ.citySwimState() : {};
    const offered = st0.climbVerb || "none";
    // Space, the way a player presses it: the keydown edge is the climb, the
    // key held (until you are out) is the kick up to the surface it needs
    if (CBZ.citySwimClimbOut) CBZ.citySwimClimbOut();
    D.sec(0.5, function () { CBZ.keys[" "] = !!(CBZ.citySwimming && CBZ.citySwimming()); });
    CBZ.keys[" "] = false;
    D.sec(0.8);
    const lx = P.pos.x - f.wx, lz = P.pos.z - f.wz;
    const on = Math.abs(lx) <= f.d.hw + 0.05 && Math.abs(lz) <= f.d.hd + 0.05;
    const top = CBZ.builtTopAt ? CBZ.builtTopAt(P.pos.x, P.pos.z, P.pos.y + 0.5) : NaN;
    const st = CBZ.citySwimState ? CBZ.citySwimState() : {};
    D.m = { climbOffered: offered, standingOnFinger: on ? 1 : 0, swimming: st.swimming ? 1 : 0, feetAboveDeck: Number.isFinite(top) ? +(P.pos.y - top).toFixed(2) : "n/a" };
    const ox = f.alongZ ? 4.5 : 0, oz = f.alongZ ? 0 : 4.5;
    D.look(P.pos.x + ox, P.pos.y + 1.8, P.pos.z + oz, P.pos.x, P.pos.y + 0.6, P.pos.z);
  }
  // a station in the scene; a parked one (the streamer keeps far cells out
  // of the scene) is streamed in where it stands first
  function station(test) {
    const L = CBZ.fuelStations || [];
    for (const s of L) if (s && s.group && s.group.parent && test(s)) return s;
    for (const s of L) {
      if (!s || !s.group || !test(s) || !CBZ.streamEnsurePoint) continue;
      const w = s.group.getWorldPosition(new T.Vector3());
      CBZ.streamEnsurePoint(w.x, w.z, 150); D.sec(0.5);
      if (s.group.parent) return s;
    }
    return null;
  }
  function standAt(st, x, z, label) {
    D.place(x, z, (st.deckY || 0) + 1.0);
    P.grounded = false;
    D.sec(1.5);
    const drawn = D.drawnTopAt(P.pos.x, P.pos.z, P.pos.y);
    D.m = { where: label, feetBelowDrawnFloor: drawn == null ? "n/a" : +Math.max(0, drawn - P.pos.y).toFixed(3), drawnFloorY: drawn == null ? "n/a" : +drawn.toFixed(3), feetY: +P.pos.y.toFixed(3) };
  }
  if (want === 2 && D.chapter < 2) {
    D.chapter = 2;
    // Saltlands Fuel (city/biome_desert.js) is a CBZ.fuelStations record once
    // the desert is built: GAS_X = the desert spine's west end - 82, GAS_Z =
    // the highway + 22. Far away it is not built yet, so go there the way a
    // player who drove out would (stand on the highway by it, let the
    // streamer bring the desert in), then look again
    const gz = (CBZ.DESERT_HWY_Z || 2537) + 22;
    const gx = CBZ.DESERT_SPINE ? CBZ.DESERT_SPINE.west - 82 : 5450;
    const find = () => {
      for (const s of (CBZ.fuelStations || [])) {
        if (s && s.group && s.group.parent && /saltlands/i.test(s.name || "")) return { group: s.group, x: s.x, z: s.z, deckY: s.deckY };
      }
      let g = null;
      CBZ.scene.traverse((o) => {
        if (g || o.name !== "fuel-station") return;
        o.updateMatrixWorld(true);
        const w = o.getWorldPosition(new T.Vector3());
        if (w.x > 2000 && Math.abs(w.z - gz) < 1) g = { group: o, x: w.x, z: w.z, deckY: w.y + 0.06 };
      });
      return g;
    };
    let st = find();
    for (let k = 0; k < 4 && !st; k++) {
      D.place(gx, gz - 20, 1.5);
      if (CBZ.streamEnsurePoint) CBZ.streamEnsurePoint(gx, gz, k < 2 ? 400 : 900);
      if (CBZ.streamTick) CBZ.streamTick(true);
      D.sec(1);
      st = find();
    }
    if (!st) throw new Error("no Saltlands station");
    // the store floor at the back and the forecourt in front: the worst of four
    const pts = [[0, 6.5], [0, 1.5], [-4, -3], [4, -3]];
    let worst = null;
    for (const q of pts) {
      standAt(st, st.x + q[0], st.z + q[1], "Saltlands Fuel");
      if (!worst || (+D.m.feetBelowDrawnFloor || 0) > (+worst.feetBelowDrawnFloor || 0)) worst = Object.assign({ at: q.join(",") }, D.m);
    }
    standAt(st, st.x + 0, st.z + 1.5, "Saltlands Fuel");
    D.m = worst;
    D.look(P.pos.x + 3.2, P.pos.y + 0.7, P.pos.z + 2.4, P.pos.x, P.pos.y + 0.2, P.pos.z);
  }
  if (want === 3 && D.chapter < 3) {
    D.chapter = 3;
    // a mainland lot's station (city/buildings.js: unbranded "Pump & Go Fuel"),
    // its record carrying the store's walk point and outward normal
    const st = station((s) => !/saltlands|island/i.test(s.name || "") && s.door && Math.abs(s.y || 0) < 0.01);
    if (!st) throw new Error("no city station");
    const d = st.door;
    // the walk is 1.6 m outside the store; 3.2 m back along it is 1.6 m inside
    const x = d.x - d.nx * 3.2, z = d.z - d.nz * 3.2;
    standAt(st, x, z, st.name + " store");
    D.look(P.pos.x - d.nx * 0.2 + d.nz * 2.2, P.pos.y + 0.6, P.pos.z - d.nz * 0.2 - d.nx * 2.2, P.pos.x, P.pos.y + 0.15, P.pos.z);
  }
  return { ok: true, state: JSON.stringify(D.m), metrics: D.m };
}

export default {
  id: "dock-ground-solid",
  title: "Marina docks you swam through, ground you sank into",
  description: "Gang City: swim at a marina finger pontoon, climb out onto it, stand on the Saltlands Fuel forecourt and in a city filling station's store.",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  pairNote: "Same spot, same input on both sides",
  method: "Boots Gang City, freezes the frame loop and steps the sim. 1: the player is put in the marina 3.4 m off a finger pontoon (the side with no boat within 5 m) and W is held toward it for 4 s through the swim code; logged: did the body centre ever go inside the float's footprint, and where it ended. 2: CBZ.citySwimClimbOut() (the Space press) and 1.2 s. 3/4: the player is dropped onto a station's forecourt / store and settles 1.5 s; a ray down onto the station's own meshes gives the drawn floor height and the feet are compared with it.",
  beforeParams: { seed: "90210", cfg_BOOT_METER: "0" },
  afterParams: { seed: "90210", cfg_BOOT_METER: "0" },
  stageTimeoutMs: 1500000,
  metrics: {
    wentInsideFloat: { label: "Swam inside the float (1 = yes)" },
    standingOnFinger: { label: "Standing on the finger after Space" },
    feetBelowDrawnFloor: { label: "Feet below the drawn floor, m" },
  },
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.game && CBZ.stepSim && document.getElementById('playBtn')",
  subjects,
  stage,
};

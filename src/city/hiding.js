/* ============================================================
   city/hiding.js — IN THE WARDROBE, UNDER THE BED. (Gang City, Frontier)

   Men kick in your door at two in the night and go from room to room
   (city/motelcaller.js). You could stand behind a door, or be out at the back;
   the one thing everybody would think of first was not there.

   YOU GO IN. Your eyes go with you: out of the wardrobe through the gap between
   its doors, out from under the bed along the floor, where the boots are. What
   is round you is round you for everybody else: a wall for their eyes and a
   dark place for the brain's (systems/nightsight.js), nothing else is told
   anything. You come out where you went in: by the button, or by walking off.

   WHO LOOKS IN. Somebody who SAW you go in knows, and comes straight to it.
   Anybody else looks into the thing or does not, once each: the police most
   often, men who are after you often, a thief looks into wardrobes for what
   hangs in them and under no bed. Then you are out on the floor in front of him.

   WHERE. Every wardrobe that is drawn big enough to stand in and every bed with
   room under it says so as it is furnished (city/furniture.js, city/motel.js).
   There is no list of places here and nothing is drawn but the two doors before
   your eyes.

   COST: nothing while you are not in one, but a look at the few spots within two
   metres when somebody asks.
   PUBLIC: CBZ.hideIn(x, y, z, face, len, deep, h, lot)   a wardrobe, its front along (sin face, cos face)
           CBZ.hideUnder(bed)                             a propuse bed record with .under { w, l }
           CBZ.hiding = { in(), can(), go(), out(), known(p), look(p, kind, walk) -> "" | "busy" | "found", spot() }
   LOAD: after city/interactions.js; before a room is furnished.
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ, THREE = typeof window !== "undefined" && window.THREE;
  if (!CBZ || CBZ.hiding) return;
  const g = CBZ.game || (CBZ.game = {}), CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (CFG.HIDING == null) CFG.HIDING = true;
  const REACH = 1.55, EYE = 0.06, DOOR = 0.3, SPOTS = new Map(), CELLS = new Map(), CELL = 6;
  // does he look into it: in it, under it
  const LOOKS = { police: [0.6, 0.45], hunters: [0.45, 0.35], askers: [0.25, 0.12], thief: [0.3, 0.04], him: [0.3, 0.2] };
  let S = null, T = 0, acc = 0;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function night() { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }
  function cell(x, z) { return Math.floor(x / CELL) + "," + Math.floor(z / CELL); }
  /* A FREED PARCEL'S SPOTS (core/citystream.js) leave with its beds: each held its bed, the bed whose it is, and that
     the whole build it was furnished by. Built again, it files them again. */
  const ORDER = []; let filed = 0;
  if (CBZ.streamBusHook) CBZ.streamBusHook({
    mark: function () { return filed; },
    since: function (m) { const out = []; for (let i = ORDER.length - 1; i >= 0 && ORDER[i].n > m; i--) out.push(ORDER[i]); return out; },
    drop: function (items) {
      const dead = new Set(items);
      for (const q of dead) { SPOTS.delete(q.k); const c = cell(q.x, q.z), L = CELLS.get(c); if (!L) continue; const i = L.indexOf(q); if (i >= 0) L.splice(i, 1); if (!L.length) CELLS.delete(c); }
      let w = 0; for (const q of ORDER) if (!dead.has(q)) ORDER[w++] = q; ORDER.length = w;
    },
  });
  // (a room that is furnished again files the same place again: one record for it)
  function file(q) {
    const k = q.kind + Math.round(q.x * 10) + "," + Math.round(q.y * 5) + "," + Math.round(q.z * 10), was = SPOTS.get(k); if (was) { Object.assign(was, q); return was; }
    q.k = k; q.n = ++filed; ORDER.push(q); SPOTS.set(k, q); const c = cell(q.x, q.z), L = CELLS.get(c); if (L) L.push(q); else CELLS.set(c, [q]); return q;
  }
  CBZ.hideIn = function (x, y, z, face, len, deep, h, lot) { return file({ kind: "in", x: x, y: y, z: z, fx: Math.sin(face), fz: Math.cos(face), l: len, w: deep, h: h, lot: lot }); };
  CBZ.hideUnder = function (b) { const u = b.under; b._iopts = (b._iopts || []).filter(function (o) { return o !== option; }).concat(option); return file({ kind: "under", x: b.x, y: b.y || 0, z: b.z, fx: b.hx, fz: b.hz, l: u.l, w: u.w, h: u.h || 0.24, lot: b.lot, bed: b }); };

  /* FROM WHERE YOU STAND: { a, b } your place in the spot's own metres (a along its front, or towards the pillow; b
     across), and whether one gets in from there. A wardrobe from before its doors, a bed from its sides and its foot. */
  function from(q, x, z) {
    const dx = x - q.x, dz = z - q.z, a = dx * q.fx + dz * q.fz, b = dx * q.fz - dz * q.fx;
    if (q.kind === "in") return a > q.w / 2 - 0.05 && a < q.w / 2 + REACH && Math.abs(b) < q.l / 2 + 0.35 ? { a: a, b: b, d: a - q.w / 2 } : null;
    const ea = Math.max(0, Math.abs(a) - q.l / 2), eb = Math.max(0, Math.abs(b) - q.w / 2); if (a > q.l / 2 - 0.1 || ea > 1 || eb > 1) return null;      // (not from behind the headboard)
    return ea > 0 || eb > 0 ? { a: a, b: b, d: Math.hypot(ea, eb) } : null;
  }
  function near() {
    const P = CBZ.player, p = P && P.pos; if (!p || CFG.HIDING === false || g.mode !== "city" || P.dead || P.driving || P._aircraft || P._propBed || P._propSeat || S) return null;
    let best = null, bd = 9; const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const q of CELLS.get((cx + i) + "," + (cz + k)) || []) {
      if (Math.abs((p.y || 0) - q.y) > 0.9 || q.lot && q.lot.demolished || q.bed && q.bed.occupant) continue;
      const f = from(q, p.x, p.z); if (f && f.d < bd) { bd = f.d; best = q; at.f = f; }
    }
    return best;
  }
  const at = { f: null };
  function can() { return !!near() && !(CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(CBZ.player)) && !(CBZ.city && CBZ.city.hostage); }
  const option = { id: "hide-in", slot: "l", prio: 3, campaignSafe: true, label: function () { const q = near(); return q && q.kind === "under" ? "Hide under it" : "Hide in it"; }, canShow: function () { return can(); }, onSelect: function () { go(); } };

  // ---------------------------------------------------------------- who has seen it
  function watchers() {
    const P = CBZ.player.pos, K = new Set(), C = CBZ.cityMotelCaller && CBZ.cityMotelCaller.live ? CBZ.cityMotelCaller.live() : null;
    for (const L of [C && C.men, (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds, CBZ.cityCops]) for (const p of L || []) {
      if (!p || !p.pos || p.dead || p.ko > 0 || p === P || p.isPlayer || K.has(p)) continue; const dx = P.x - p.pos.x, dz = P.z - p.pos.z, d = Math.hypot(dx, dz); if (d > 14 || Math.abs((p.pos.y || 0) - (P.y || 0)) > 2) continue;
      const yaw = p.group ? p.group.rotation.y : 0; if (d > 0.8 && (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d < 0.2) continue;
      if (!(CBZ.wallBetween && CBZ.wallBetween(p.pos.x, p.pos.z, P.x, P.z, (p.pos.y || 0) + 1.5))) K.add(p);
    }
    return K;
  }

  // ---------------------------------------------------------------- in, and out
  function go() {
    const q = near(); if (!q || !can()) return false;
    const P = CBZ.player, f = at.f, c = CBZ.cam || {}, u = q.kind === "under";
    const w = function (a, b) { return { x: q.x + q.fx * a + q.fz * b, z: q.z + q.fz * a - q.fx * b }; };
    // where the eye is, and which way it can look: through the gap of the doors; from under the bed to the side you crept in from
    let eye, dir;
    if (!u) { eye = w(q.w / 2 + EYE, Math.max(-q.l / 2 + 0.3, Math.min(q.l / 2 - 0.3, 0))); dir = { x: q.fx, z: q.fz }; }
    else if (Math.abs(f.b) > q.w / 2) { const s = f.b > 0 ? 1 : -1; eye = w(Math.max(-q.l / 2 + 0.4, Math.min(q.l / 2 - 0.7, f.a)), s * (q.w / 2 - 0.36)); dir = { x: q.fz * s, z: -q.fx * s }; }
    else { eye = w(-(q.l / 2 - 0.36), Math.max(-q.w / 2 + 0.3, Math.min(q.w / 2 - 0.3, f.b))); dir = { x: -q.fx, z: -q.fz }; }
    S = { q: q, u: u, back: { x: P.pos.x, y: P.pos.y || 0, z: P.pos.z }, eye: { x: eye.x, y: q.y + (u ? 0.13 : Math.min(1.58, q.h - 0.25)), z: eye.z }, yaw: Math.atan2(-dir.x, -dir.z), dir: dir, known: watchers(), asked: new Set(), goer: null, gt: 0, t: 0, push: 0, hp: P.hp, look: { yaw: c.yaw || 0, pitch: c.pitch || 0 }, flash: false, col: null };
    S.front = u ? { x: S.back.x, z: S.back.z } : w(q.w / 2 + 0.55, 0);
    c.yaw = S.yaw; c.pitch = 0; if (CBZ.fps) CBZ.fps.fp = 0;
    const F = CBZ.playerFlashlight; if (F && F.on && F.on() && F.set) { S.flash = true; safe(function () { F.set(false); }, 0); }
    // a wall round you for every eye there is (they look over a bed)
    const hx = (Math.abs(q.fx) * (u ? q.l : q.w) + Math.abs(q.fz) * (u ? q.w : q.l)) / 2, hz = (Math.abs(q.fz) * (u ? q.l : q.w) + Math.abs(q.fx) * (u ? q.w : q.l)) / 2;
    S.col = { minX: q.x - hx, maxX: q.x + hx, minZ: q.z - hz, maxZ: q.z + hz, y0: q.y, y1: q.y + 1.95, ref: null, tag: "hide", noStep: true, noBreach: true };
    if (CBZ.colliderAdd) CBZ.colliderAdd(S.col);
    if (!u) S.doors = doors(q);
    if (CBZ.sfx) CBZ.sfx(u ? "switch" : "door_close"); pin(); return true;
  }
  /* The two doors before your eyes, ajar: as wide a gap as lets you see a third of the picture, whatever screen it is
     on. A wardrobe is drawn as a shut box and its doors as thin boxes on it, with backs of their own: from inside one
     would look at wood. So the eye is a hand's breadth before the drawn doors, and these two hang 30 cm before the eye. */
  let dark = null;
  function doors(q) {
    if (!THREE || !CBZ.scene || !CBZ.camera) return null; const cam = CBZ.camera, d = DOOR, half = Math.tan(cam.fov * Math.PI / 360) * (cam.aspect || 1), gap = Math.max(0.07, Math.min(0.4, 2 * d * half * (half > 0.7 ? 0.3 : 0.5)));
    dark = dark || new THREE.MeshBasicMaterial({ color: 0x0b0806, side: THREE.DoubleSide, fog: false }); const G = new THREE.Group(), h = q.h + 0.3; G.name = "hide-doors";
    const put = function (x, w, y, hh, z, ry) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), dark); m.position.set(x, y, z); m.rotation.y = ry || 0; m.frustumCulled = false; G.add(m); };
    const W = Math.max(q.l, 1.6) / 2, z0 = q.w / 2 + EYE + DOOR; for (const s of [-1, 1]) { put(s * (gap / 2 + W / 2), W, h / 2, h, z0, 0); put(s * W, 1.6, h / 2, h, z0 - 0.8, Math.PI / 2); }      // (a door each, and the side wall behind it)
    put(0, 3, h - 0.02, 0.5, z0 + 0.001, 0); G.position.set(q.x, q.y, q.z); G.rotation.y = Math.atan2(q.fx, q.fz); CBZ.scene.add(G); return G;
  }
  function out(dragged) {
    if (!S) return false; const q = S, P = CBZ.player; S = null;
    if (q.col && CBZ.colliderRemove) CBZ.colliderRemove(q.col);
    if (q.doors) { if (q.doors.parent) q.doors.parent.remove(q.doors); q.doors.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); }
    P.pos.x = q.back.x; P.pos.y = q.back.y; P.pos.z = q.back.z; P.vy = 0; if (CBZ.bodyTeleported) safe(function () { CBZ.bodyTeleported(P); }, 0);
    const rig = CBZ.playerChar && CBZ.playerChar.group; if (rig && !(CBZ.fps && CBZ.fps.active)) rig.visible = true;
    if (CBZ.cam) CBZ.cam.pitch = q.look.pitch;
    if (q.flash && CBZ.playerFlashlight) safe(function () { CBZ.playerFlashlight.set(true); }, 0);
    if (dragged) P.stun = Math.max(P.stun || 0, 0.7);
    if (CBZ.sfx) CBZ.sfx(q.u ? "switch" : "door_open"); return true;
  }
  function pin() { const P = CBZ.player; P.pos.x = S.q.x; P.pos.z = S.q.z; P.pos.y = S.q.y; P.vy = 0; P.grounded = true; }

  // ---------------------------------------------------------------- somebody looks for you
  function d2(p, q) { return Math.hypot(p.pos.x - q.x, p.pos.z - q.z); }
  function say(p, s) { if (CBZ.citySay) safe(function () { CBZ.citySay(p, s, null, { secs: 2.4, force: true }); }, 0); }
  function pull() { out(true); return "found"; }
  /* One of them is in the room (his own file walks him: `walk(p, place)`), asked five times a second.
     "busy": he is on his way to it. "found": you lie before him. "": he has not thought of it. */
  function look(p, kind, walk, dt) {
    if (!S || !p || p.dead) return ""; const d = d2(p, S.front), i = S.u ? 1 : 0;
    if (S.goer) {
      if (S.goer !== p) return ""; S.gt += dt || 0.2; if (d < 1.05 || S.gt > 5 && d < 2.4) return pull(); if (S.gt > 9) { S.goer = null; S.asked.add(p); S.known.delete(p); return ""; }          // (he cannot get to it)
      walk(p, S.front); return "busy";
    }
    if (S.known.has(p)) { S.goer = p; S.gt = 0; say(p, S.u ? "I saw you go under there." : "I saw you go in there."); return "busy"; }
    if (S.asked.has(p) || d > 4.6 || Math.abs((p.pos.y || 0) - S.q.y) > 1.6 || CBZ.wallBetween && CBZ.wallBetween(p.pos.x, p.pos.z, S.front.x, S.front.z, (p.pos.y || 0) + 1.4)) return "";
    S.asked.add(p); const c = (LOOKS[kind] || LOOKS.hunters)[i], h = CBZ.hash01 ? CBZ.hash01(S.q.x + night() * 3.1, S.q.z + S.asked.size * 7.7 + Math.floor(T), 0x41d) : 1;
    if (h >= c) return ""; S.goer = p; S.gt = 0; if (kind !== "thief") say(p, S.u ? "Look under the bed." : "What's in there?"); return "busy";
  }
  // whoever is after you and saw you go in, and has come up to it by himself (an officer, a man you robbed)
  function atIt() {
    const you = (CBZ.city && CBZ.city.playerActor) || CBZ.player;
    for (const p of S.known) if (p && !p.dead && !(p.ko > 0) && p.pos && d2(p, S.front) < 1.6 && Math.abs((p.pos.y || 0) - S.q.y) < 1.6 && (p.rage === you || p.rage === CBZ.player || p.npcTarget === you || p.curTarget === you || p.kind === "cop" && (g.wanted | 0) > 0)) { say(p, "Out of there."); pull(); return; }
  }

  CBZ.onUpdate(39.2, function (dt) {
    if (!S) return; dt = Math.min(0.1, dt || 0.016); T += dt; const P = CBZ.player;
    if (!P || g.mode !== "city" || P.dead || P.driving || S.q.lot && S.q.lot.demolished || P._propBed) { out(false); return; }
    if (S.hp != null && P.hp < S.hp - 0.5) { out(true); return; }              // (a round goes through a door)
    S.hp = P.hp; S.t += dt;
    // you walk off: a push of the stick is a push at the door
    const m = Math.hypot(P.moveX || 0, P.moveZ || 0); S.push = m > 0.5 && S.t > 0.8 ? S.push + dt : 0; if (S.push > 0.45) { out(false); return; }
    pin(); if ((acc += dt) > 0.2) { acc = 0; atIt(); }
  });
  const E0 = THREE && THREE.Euler ? new THREE.Euler() : null;
  // the eye, after everybody who moves the camera (camera.js 50, city/camera.js 51, fpsmode.js 52)
  if (CBZ.onAlways) CBZ.onAlways(52.7, function () {
    if (!S || !CBZ.camera || !E0) return; const c = CBZ.cam || {}, cam = CBZ.camera, W = S.u ? 0.55 : 0.32, fp = CBZ.fps && CBZ.fps.active;
    let y = (c.yaw || 0) - S.yaw; y = Math.atan2(Math.sin(y), Math.cos(y)); y = Math.max(-W, Math.min(W, y)); c.yaw = S.yaw + y;
    const lim = S.u ? 0.1 : 0.3; let p = fp ? CBZ.fps.fp || 0 : -(c.pitch || 0); p = Math.max(-lim, Math.min(lim, p)); if (fp) CBZ.fps.fp = p; else c.pitch = -p;
    cam.position.set(S.eye.x, S.eye.y, S.eye.z); cam.quaternion.setFromEuler(E0.set(p, S.yaw + y, 0, "YXZ")); cam.updateMatrixWorld();
    const rig = CBZ.playerChar && CBZ.playerChar.group; if (rig) rig.visible = false;
  });

  // ---------------------------------------------------------------- by the thumb
  /* Whether you are in trouble: then the word stands under the thumb of itself. (In peace a bed is a bed: it is on the
     wheel beside Sleep.) */
  function trouble() {
    if ((g.wanted | 0) > 0 || CBZ.cityMotelCaller && CBZ.cityMotelCaller.live && CBZ.cityMotelCaller.live()) return true;
    const you = (CBZ.city && CBZ.city.playerActor) || CBZ.player, P = CBZ.player.pos; for (const p of (CBZ.cityPedsNear && CBZ.cityPedsNear()) || []) if (p && !p.dead && (p.rage === you || p.rage === CBZ.player) && p.pos && Math.hypot(p.pos.x - P.x, p.pos.z - P.z) < 40) return true;
    const q = near(), l = q && q.lot; return !!(l && (CBZ.nightAmount || 0) > 0.4 && l.building && l.building.home && !(CBZ.nightSight && CBZ.nightSight.yours && CBZ.nightSight.yours(l)));      // (in somebody else's house at night)
  }
  (CBZ.dockWords = CBZ.dockWords || []).unshift(function () {
    if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return null;
    if (S) return { name: "", set: [{ id: "hide-out", label: S.u ? "Crawl out" : "Step out", fn: function () { out(false); } }] };
    if (!SPOTS.size || !can() || !trouble()) return null;
    return { name: "", set: [{ id: "hide-in", label: option.label(), fn: go }] };
  });
  const tz = { x: 0, z: 0, pos: { x: 0, y: 1.2, z: 0 }, _iopts: null };
  function wire() {
    const I = CBZ.interactions; if (!I || !I.registerZone) return false;
    I.registerZone({ id: "zone-hide", kind: "hide", prio: 7, driving: false,
      find: function () {
        if (S) { const P = CBZ.player.pos; tz.x = tz.pos.x = P.x + S.dir.x * 0.5; tz.z = tz.pos.z = P.z + S.dir.z * 0.5; return tz; }
        const q = near(); if (!q || q.kind !== "in") return null; tz.x = tz.pos.x = q.x; tz.z = tz.pos.z = q.z; return tz;                              // (a bed carries the verb itself, beside Sleep)
      },
      options: [option, { id: "hide-out", slot: "e", prio: 9, campaignSafe: true, label: function () { return S && S.u ? "Crawl out" : "Step out"; }, canShow: function () { return !!S; }, onSelect: function () { out(false); } }] });
    if (I.describe) I.describe("hide", function () { return { label: "", note: "" }; });
    return true;
  }
  let wired = false; CBZ.onUpdate(39.21, function () { if (!wired) wired = wire(); });

  CBZ.hiding = { in: function () { return !!S; }, can: can, go: go, out: function () { return out(false); }, known: function (p) { return !!(S && S.known.has(p)); }, look: look, spot: function () { return S && S.q; }, option: option, count: function () { return SPOTS.size; }, places: function () { return Array.from(SPOTS.values()); }, _S: function () { return S; } };
})();

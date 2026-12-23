/* ============================================================
   city/motelwindow.js: OUT BY THE BATHROOM WINDOW. (Gang City, Frontier)

   Every motel room somebody may sleep in has a sash over the tub, 90 cm by
   88 (city/motel.js rec.sash). From inside: "Climb out". Up onto the edge of the
   tub, the sash goes up into the wall, and through it head first, with the game's
   own move for that (systems/physics.js characterTraversal, `through`). Behind
   the motel nobody watches. The sash stays up: whoever is outside can come in by
   it, you too, until the room has been seen to the next evening (shut()).

   API  CBZ.cityMotelWindow { climb(sash, "out"|"in"), shut(room), open(room) }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, UP = 0.45, OVER = 0.75;
  let W = null;                                            // { s, dir, ph, t, from }

  function open(r) {
    const s = r && r.sash; if (!s || s.open) return !!s;
    s.open = true; if (CBZ.colliderRemove) CBZ.colliderRemove(s.col); s.g.position.y = s.y + s.up;
    if (CBZ.sfxAt) CBZ.sfxAt("door_open", s.tub.x, s.tub.z, { volume: 0.5 });
    return true;
  }
  function shut(r) {
    const s = r && r.sash; if (!s || !s.open) return;
    s.open = false; if (CBZ.colliderAdd) CBZ.colliderAdd(s.col); s.g.position.y = s.y;
  }
  function climb(s, dir) {
    const P = CBZ.player; if (W || !s || !P || !P.pos || P.dead || P.driving || P._traversal || (dir === "in" && !s.open)) return false;
    if (P._propBed && CBZ.propSeatRelease) { try { CBZ.propSeatRelease(P); } catch (e) {} }
    open(s.room); W = { s: s, dir: dir, ph: "up", t: 0, from: { x: P.pos.x, y: P.pos.y || 0, z: P.pos.z } }; return true;
  }
  const ease = function (u) { return u * u * (3 - 2 * u); };
  function hold(P, x, y, z) { P.pos.x = x; P.pos.y = y; P.pos.z = z; P.vy = 0; P.grounded = true; if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.set(x, y, z); }
  // after the walk (systems/physics.js), so what is written here is where he is
  CBZ.onUpdate(39.37, function (dt) {
    if (!W) return;
    const P = CBZ.player, s = W.s, out = W.dir === "out"; W.t += dt;
    if (g.state !== "playing" || !P || P.dead || !s.g.parent) { W = null; return; }
    const y0 = s.room.gy || 0, dx = s.out.x - s.tub.x, dz = s.out.z - s.tub.z, L = Math.hypot(dx, dz) || 1, ux = dx / L * (out ? 1 : -1), uz = dz / L * (out ? 1 : -1);
    if (W.ph === "up") {
      // out: onto the edge of the tub. in: up to the wall under the window
      const to = out ? s.tub : s.out, ty = out ? s.top : W.from.y, u = ease(Math.min(1, W.t / UP));
      hold(P, W.from.x + (to.x - W.from.x) * u, W.from.y + (ty - W.from.y) * Math.min(1, u * 1.5), W.from.z + (to.z - W.from.z) * u);
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = Math.atan2(ux, uz);
      if (W.t < UP) return;
      const T = CBZ.characterTraversal, rig = CBZ.playerChar;
      if (T && rig && T.start && T.start(P, rig, ux, uz, { running: true, speed: 4, reach: 2.2, radius: P.radius, height: (rig.metric && rig.metric.height) || 1.7, cars: false })) { W = null; return; }
      W.ph = "over"; W.t = 0; W.from = { x: P.pos.x, y: P.pos.y, z: P.pos.z }; return;
    }
    // (the move refused: over the sill at his own pace)
    const u = ease(Math.min(1, W.t / OVER)), e = out ? { x: s.out.x, y: y0 - 0.11, z: s.out.z } : { x: s.tub.x, y: s.top, z: s.tub.z };
    hold(P, W.from.x + (e.x - W.from.x) * u, W.from.y + (e.y - W.from.y) * u + Math.sin(u * Math.PI) * 0.75, W.from.z + (e.z - W.from.z) * u);
    if (W.t >= OVER) W = null;
  });

  /* ---- the row on the window */
  let wired = false, near = null;
  function find(px, pz) {
    const L = CBZ.cityMotels ? CBZ.cityMotels() : [], y = (CBZ.player && CBZ.player.pos.y) || 0; let best = null, bd = 1.7;
    for (let i = 0; i < L.length; i++) {
      const M = L[i].M; if (!M || !M.lets || Math.hypot(M.x - px, M.z - pz) > 40) continue;
      for (let k = 0; k <= M.lets.length; k++) {
        const r = k < M.lets.length ? M.lets[k] : M.next, s = r && r.sash; if (!s || Math.abs(y - (r.gy || 0)) > 1.6) continue;
        const a = Math.hypot(s.tub.x - px, s.tub.z - pz), b = Math.hypot(s.out.x - px, s.out.z - pz), wall = Math.hypot(s.tub.x - s.out.x, s.tub.z - s.out.z), inn = a < b, d = Math.min(a, b);
        if (d < bd && (inn || s.open) && wall > 0) { bd = d; best = s; near = inn ? "out" : "in"; }
      }
    }
    if (best) { best.x = near === "out" ? best.tub.x : best.out.x; best.z = near === "out" ? best.tub.z : best.out.z; }
    return best;
  }
  CBZ.onUpdate(39.38, function () {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    I.registerZone({ id: "zone-motel-window", thumb: "armed", kind: "motelwindow", prio: 8, driving: false, find: find,
      options: [{ id: "motel-window-climb", slot: "e", label: function () { return near === "in" ? "Climb in" : "Climb out"; }, canShow: function (s) { return !!s && !W; }, onSelect: function (s) { climb(s, near); } }] });
    if (I.describe) I.describe("motelwindow", function () { return { label: "The bathroom window", note: "" }; });
  });
  CBZ.cityMotelWindow = { climb: climb, open: open, shut: shut, find: find, busy: function () { return !!W; } };
})();

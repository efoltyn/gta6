/* ============================================================
   city/armylamps.js — THE ARMY'S LIGHTS AT NIGHT. (Gang City, Frontier)

   Eli: "five stars, aka military attacking you ... make all this way realer and
   cooler", and "better darkness which makes flashlights matter".

   A column came down a black street with no lamp lit: nobody saw it until it
   shot. After dark now:

     HEADLIGHTS    every hull of a force in the city drives on its lamps: two
                   points of light far down the street before you know what it is,
                   the road lit in front of it (city/carlamps.js draws that pool,
                   as for any car), and whoever stands in the beam is LIT, for every
                   eye there is (systems/nightsight.js).
     THE SEARCHLIGHT  the first truck that has stopped near you has a lamp on its
                   roof and a man at it. While they have you it is on you. When they
                   lose you it stays where you were and goes round that place in
                   growing circles (armyhunt.js beam: the helicopter's own rule, with
                   a beam of its own). It ends at a wall, so a wall hides you, and
                   when it finds you, you are lit: they have you again.
     Shoot the truck and its lamps are out.

   The soldiers' own lights, on their rifles, are city/nighttorches.js.

   COST. By day one early return. At night a sprite for each headlamp of the nearest
   hulls (3 on a phone, 6 on a desktop) and one cone and one pool for the searchlight.
     CBZ.armyLamps.state()   what burns now
     CBZ.nightHulls          the hulls as carlamps.js wants its cars
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || CBZ.armyLamps) return;
  const g = CBZ.game, phone = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice, MOST = phone ? 3 : 6, FAR = 420, REACH = 34, SPOT = 95;      // m
  const HULLS = CBZ.nightHulls = [], byU = new Map(), SL = { on: false, u: null, x: 0, z: 0, t: 0, B: { x: 0, z: 0, a: 0, r: 6, on: false, set: false } };
  let lens = null, shafts = null, cone = null, pool = null, glare = null, pickT = 0, on = false;
  function realm() { const A = CBZ.army; return A && A.ready && A.realm ? A.realm : null; }

  function glareTex() {
    const S = 64, c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d"), q = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    q.addColorStop(0, "rgba(255,255,255,1)"); q.addColorStop(0.10, "rgba(255,252,240,0.96)"); q.addColorStop(0.20, "rgba(255,243,212,0.46)"); q.addColorStop(0.46, "rgba(255,234,190,0.13)"); q.addColorStop(1, "rgba(255,230,180,0)");
    x.fillStyle = q; x.fillRect(0, 0, S, S); const t = new THREE.CanvasTexture(c); if (CBZ.texKeep) CBZ.texKeep(t); return t;
  }
  function build() {
    if (lens) return true; if (!THREE || !THREE.Sprite || !CBZ.scene || typeof document === "undefined" || !CBZ.softBeamMaterial || !CBZ.unitBeamGeometry || !CBZ.softPoolMaterial) return false;
    glare = glareTex(); lens = []; shafts = [];
    const add = function (m, o) { m.visible = false; m.frustumCulled = false; m.renderOrder = o; m.userData.mover = true; m.raycast = function () {}; CBZ.scene.add(m); return m; };
    for (let i = 0; i < MOST * 2 + 1; i++) lens.push(add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glare, color: 0xfff3dc, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), 4));
    for (let i = 0; i < MOST; i++) shafts.push(add(new THREE.Mesh(CBZ.unitBeamGeometry(0.22), CBZ.softBeamMaterial(0xfff0cf, 0)), 3));      // the light in the air before a truck
    cone = add(new THREE.Mesh(CBZ.unitBeamGeometry(0.012), CBZ.softBeamMaterial(0xeef4ff, 0)), 3); pool = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), CBZ.softPoolMaterial(0xeef4ff, 0)), 2);
    return true;
  }
  function dark() { if (lens) for (let i = 0; i < lens.length; i++) lens[i].visible = false; if (shafts) for (let i = 0; i < shafts.length; i++) shafts[i].visible = false; if (cone) cone.visible = pool.visible = false; HULLS.length = 0; byU.forEach(function (c) { c.beam.on = false; }); if (SL.beam) SL.beam.on = false; SL.on = false; SL.u = null; on = false; }

  // the hulls with their lamps on, nearest the lens first (twice a second)
  function pick(R, cam) {
    const L = [], M = R.men; for (let i = 0; i < M.length; i++) { const u = M[i]; if (!u || !u.vehicle || u.air || u.dead || !u.force || !u.group || !u.pos) continue; const d = Math.hypot(u.pos.x - cam.x, u.pos.z - cam.z); if (d < FAR) L.push({ u: u, d: d }); }
    L.sort(function (a, b) { return a.d - b.d; }); L.length = Math.min(L.length, MOST); const keep = new Set(); HULLS.length = 0;
    for (let i = 0; i < L.length; i++) {
      const u = L[i].u; keep.add(u); let c = byU.get(u);
      if (!c) { c = { u: u, pos: u.pos, heading: u.h || 0, group: u.group, ai: true, army: true, _dims: { length: (u.vlen || 2.6) * 2, width: (u.vwid || 1.2) * 2 }, beam: { on: false, ox: 0, oy: 0, oz: 0, x: 0, y: 0, z: 0, wall: false, reach: REACH, cos: Math.cos(0.42) } }; byU.set(u, c); if (CBZ.nightSight && CBZ.nightSight.beam) CBZ.nightSight.beam(c.beam); }
      HULLS.push(c);
    }
    byU.forEach(function (c, u) { if (!keep.has(u)) { c.beam.on = false; if (u.dead || !u.force || u.force.gone) byU.delete(u); } });
  }
  function star(S, x, y, z, fx, fy, fz, cam, big) {
    // a point from any side; looked into, a glow that is a pair of headlights a hundred and fifty metres off and not
    // two pin pricks (r34: at 63 m three pixels each)
    const cx = cam.x - x, cy = cam.y - y, cz = cam.z - z, d = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1, into = Math.max(0, (fx * cx + fy * cy + fz * cz) / d), g6 = Math.pow(into, 4), s = big * (0.5 + g6 * (2.4 + d * 0.055));
    S.position.set(x, y, z); S.scale.set(s, s, 1); S.material.opacity = into > 0 ? 0.25 + 0.75 * into * into : 0.05; S.visible = true;
  }

  // THE SEARCHLIGHT: the nearest truck of a column that hunts you, once it stands
  function operator(cam) {
    const H = CBZ.armyHunt, P = CBZ.player, E = CBZ.armyEyes; if (!H || !H._cols || !P || !P.pos || !E || !E.beam || !((g.wanted | 0) >= 5)) return null;
    let b = null, bd = 130; for (let i = 0; i < HULLS.length; i++) { const c = HULLS[i], u = c.u; if (Math.abs(u.ds && u.ds.v || 0) > 1.2 || !u.seats) continue; let mine = false; for (let k = 0; k < H._cols.length; k++) if (H._cols[k].F && H._cols[k].F.rf === u.force && H._cols[k].state !== "home") mine = true; if (!mine) continue; const d = Math.hypot(u.pos.x - P.pos.x, u.pos.z - P.pos.z) * (SL.u === u ? 0.6 : 1); if (d < bd) { bd = d; b = u; } }
    return b;
  }
  const HIT = { hit: false, wall: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 }; let _o = null, _d = null, _q = null, _up = null;
  function vec() { if (!_o) { _o = new THREE.Vector3(); _d = new THREE.Vector3(); _q = new THREE.Quaternion(); _up = new THREE.Vector3(0, 1, 0); } }
  function search(u, cam, dt) {
    const B = SL.B, E = CBZ.armyEyes; if (SL.u !== u) { SL.u = u; B.set = false; SL.t = 0; } SL.t += dt;
    if (!SL.beam) { SL.beam = { on: false, ox: 0, oy: 0, oz: 0, x: 0, y: 0, z: 0, wall: false, reach: SPOT, cos: Math.cos(0.085) }; if (CBZ.nightSight && CBZ.nightSight.beam) CBZ.nightSight.beam(SL.beam); }
    /* IS HE IN IT, and has the man behind it made him out? A light that sweeps over somebody who lies still
       is past him in a second: he takes a quarter of one for a runner, half for a man who stands, and more than
       one for a man who is down and does not move. Whom he had a moment ago he knows at once. */
    const P = CBZ.player, b0 = SL.beam; { const px = P.pos.x - b0.ox, pz = P.pos.z - b0.oz, bx = b0.x - b0.ox, bz = b0.z - b0.oz, pl = Math.hypot(px, pz), bl = Math.hypot(bx, bz) || 1, v = Math.abs(P.speed || 0), IN = SL.t > dt && pl < SPOT && (!b0.wall || pl < bl + 0.8) && px * bx + pz * bz > b0.cos * pl * bl;
      SL.dw = IN ? (SL.dw || 0) + dt : Math.max(0, (SL.dw || 0) - dt * 3); SL.ago = (SL.ago == null ? 99 : SL.ago) + dt; const need = SL.ago < 3 ? 0.12 : v > 2 ? 0.25 : P.crouch ? 1.2 : 0.5; B.inL = IN && SL.dw >= need; if (B.inL) SL.ago = 0; SL.past = IN && !B.inL; }
    E.beam({ x: u.pos.x, z: u.pos.z }, dt, B); SL.x = B.x; SL.z = B.z;
    vec();
    const TB = CBZ.torchBeam, gy = CBZ.floorAt ? CBZ.floorAt(B.x, B.z) : 0; _o.set(u.pos.x, u.pos.y + (u.def && u.def.stats && u.def.stats.height || 2.5) + 0.25, u.pos.z);
    _d.set(B.x - _o.x, gy + 0.9 - _o.y, B.z - _o.z); const far = _d.length() || 1; _d.multiplyScalar(1 / far); _o.addScaledVector(_d, 0.5);
    let len = Math.min(far + 6, SPOT); if (TB) { TB.cast(_o.x, _o.y, _o.z, _d.x, _d.y, _d.z, SPOT, gy, HIT); if (HIT.hit) len = HIT.t; }
    const b = SL.beam; b.on = !SL.past; b.wall = !!(TB && HIT.hit && HIT.wall); b.ox = _o.x; b.oy = _o.y; b.oz = _o.z; b.x = _o.x + _d.x * len; b.y = _o.y + _d.y * len; b.z = _o.z + _d.z * len; SL.on = true;
    if (!cone) return; const warm = Math.min(1, SL.t / 0.5);
    if (TB && HIT.hit) { TB.lay(pool, HIT, _d.x, _d.y, _d.z, Math.max(1.6, len * 0.085)); pool.material.opacity = 0.95 * warm / (1 + len * len / 6400); pool.visible = true; } else pool.visible = false;
    const r = len * 0.075; cone.position.copy(_o); cone.quaternion.copy(_q.setFromUnitVectors(_up, _d)); cone.scale.set(r, len, r); cone.material.opacity = Math.min(0.85, 0.52 * warm * (1 + 1.6 * (TB && TB.airThick ? TB.airThick() : 0))); cone.visible = true;
    star(lens[lens.length - 1], _o.x, _o.y, _o.z, _d.x, _d.y, _d.z, cam, 1.5);
  }

  if (CBZ.onUpdate) CBZ.onUpdate(37.6, function (dt) {      // (before carlamps.js 37.7, which lays the light on the road)
    const night = g && g.mode === "city" && (CBZ.nightAmount || 0) > 0.3, R = night ? realm() : null; if (!R || !R.men) { if (on) dark(); return; }
    const cam = CBZ.camera && CBZ.camera.position; if (!cam) return; on = true;
    if ((pickT -= dt || 0) <= 0) { pickT = 0.5; pick(R, cam); }
    const draw = build(); let n = 0;
    for (let i = 0; i < HULLS.length; i++) {
      const c = HULLS[i], u = c.u; if (u.dead || !u.group || !u.group.visible) { c.beam.on = false; c.lightsOff = true; continue; } c.lightsOff = false;
      const h = c.heading = u.h || 0, fx = Math.sin(h), fz = Math.cos(h), l = (u.vlen || 2.6) * 0.97, w = (u.vwid || 1.2) * 0.72, y = u.pos.y + 1.02, b = c.beam;
      b.on = true; b.ox = u.pos.x + fx * l; b.oy = y; b.oz = u.pos.z + fz * l; b.x = b.ox + fx * REACH; b.y = y - 0.8; b.z = b.oz + fz * REACH;
      if (draw && i < shafts.length) { const Q = shafts[i], len = 30; vec(); _d.set(fx, -0.045, fz).normalize(); Q.position.set(b.ox, y, b.oz); Q.quaternion.copy(_q.setFromUnitVectors(_up, _d)); Q.scale.set(5.2, len, 5.2); Q.material.opacity = Math.min(0.5, 0.2 * (1 + 1.6 * (CBZ.torchBeam && CBZ.torchBeam.airThick ? CBZ.torchBeam.airThick() : 0))); Q.visible = true; }
      if (draw) for (let k = -1; k <= 1; k += 2) star(lens[n++], b.ox + fz * w * k, y, b.oz - fx * w * k, fx, -0.03, fz, cam, 1);
    }
    if (draw) { for (let i = n; i < lens.length; i++) lens[i].visible = false; for (let i = 0; i < shafts.length; i++) if (i >= HULLS.length || !HULLS[i].beam.on) shafts[i].visible = false; }
    const u = operator(cam); if (u) search(u, cam, dt || 0); else { SL.on = false; SL.u = null; SL.B.set = false; if (SL.beam) SL.beam.on = false; if (cone) cone.visible = pool.visible = false; }
  });
  CBZ.armyLamps = { state: function () { return { hulls: HULLS.filter(function (c) { return c.beam.on; }).length, search: SL.on ? { x: SL.x, z: SL.z, from: SL.u && SL.u.def && SL.u.def.id } : null, onYou: !!(SL.on && CBZ.player && CBZ.player.pos && Math.hypot(SL.x - CBZ.player.pos.x, SL.z - CBZ.player.pos.z) < 4) }; }, _dark: dark };
})();

/* ============================================================
   units/vehicles/b2_spirit.js — B-2A Spirit stealth bomber (USAF).

   Redrawn from scratch for NPC War (wave B). Before this file drew its own
   airframe it borrowed Gang City's model (city/strategic.js makeB2) and
   registered no rig: the B-2 flew the battle with its gear hanging, its bay
   shut while bombs fell out of its belly from nowhere, nothing moving on it,
   and in node (no city file) it was the runtime's grey box. Gang City's
   model was the starting point; its planform was not the real one (the
   trailing-edge teeth were not parallel to the leading edges and the tips
   came to a 1.5 m point), so the loft is new.

   THE AIRFRAME (real metres, nose +Z, port +X, wheels on y = 0):
     span 52.43 m, length 20.9 m, height 5.18 m, wing area ~478 m2;
     THE PLANFORM HAS ONLY TWO EDGE DIRECTIONS: every trailing-edge segment
     is parallel to one leading edge or the other, which is what turns the
     radar return into four narrow spikes. The corners are read off two
     independent three-views (FM 44-80 1996, TC 3-01.80 2017): the beaver
     tail's point at 20.2 m, inner notches 3.95 m out, the inboard aft points
     at 6.95 m, the outer notches at 13.4 m, the aft corners 22.4 m out (the
     aftmost thing on the aircraft, 20.9 m) and from there forward to a tip
     that is a POINT. (485 m2 against the published 478.) The old table had
     the zigzag half a tooth out of step and cut the tips off square.
     The section is a flying-wing aerofoil, 80% of it above the chord plane;
     the centrebody is 2.5 m deep, the outer wing ~9% thick, a knife edge at
     the tip. The flight deck is a blister on the centrebody with the real
     FOUR-PANE windscreen (two big front panes, two smaller side panes, a
     post down the middle), two seats abreast (pilot left, mission commander
     right) with both crew in it. The four F118s live in two nacelle swells
     outboard of the deck: each has an S-duct inlet slit across its face
     with the serrated (W) lip and a boundary-layer splitter ahead of it,
     and exhausts into a recessed deck of heat tiles on TOP of the wing that
     runs to the trailing edge, so nothing below can see the hot metal.
     THE SKIN IS ONE CLOSED SURFACE AND EVERYTHING ON IT IS PART OF IT. The
     windscreen panes, the inlet faces with their lip teeth and the nozzle
     slots are CELLS OF THE LOFT handed to another material (the same
     vertices as the skin beside them: no gap, no overlap, nothing for a
     depth buffer to fight over at any range); what lies flat on the skin
     (seams, doors, the splitter, the tiles) is paint; what stands on it
     (the windscreen frame) is built along the loft's own knots. Nothing is
     a sheet laid over the loft: a sheet does not share the loft's vertices,
     so it sinks into the skin where the skin bulges and hovers where it
     dips, which is what the inlets, the nozzles, the splitter plates and
     the frame posts all used to do (up to 13 cm under and 13 cm over).
     AND BEHIND EVERY OPENING THERE IS A LINER, hung from the opening's own
     knots: the flight deck behind the panes, the bay behind its doors. The
     skin is drawn from outside only, so without one a look through a pane
     runs on through the far side of the hull to the sky or the ground.
     The flight deck's liner is a mesh of its own (group.userData.cabinShell)
     because it is for eyes OUTSIDE: a host that puts the camera in the seat
     hides it, as it hides the crew figure (city/cockpit_view.js).
     THE CONTROL SURFACES are real hinged parts cut out of the trailing
     edge: the beaver tail (the gust-load-alleviation surface) at the centre,
     three elevons a side, and the SPLIT DRAG RUDDERS outboard (upper and
     lower halves that open like a clam for yaw and as speed brakes).
     TWO BOMB BAYS side by side on the centreline, 6.4 m long, each with two
     doors (painted with the sawtooth ends) and a ROTARY LAUNCHER of eight
     2,000 lb weapons: GBU-31(V)3 JDAMs on the BLU-109 penetrator in the left
     bay, GBU-31(V)1 JDAMs on the Mk 84 in the right one. The gear (twin-
     wheel nose leg, two four-wheel bogies on a 12.2 m track, the main doors
     hanging vertical outboard of the legs) retracts in flight.
     The skin is one radar-absorbent dark grey (FS 36118-ish), top and belly
     the same paint, with panel seams, sawtooth access-door outlines, the
     leading-edge treatment, exhaust-deck tiles and soot painted into ONE
     planform-mapped canvas (per page). The nation's flag goes on as a
     LOW-VISIBILITY insignia (grey on grey), upper port and lower starboard
     wing, the USAF convention.
     ONE COLOUR SPACE. Every colour in this file is typed as the sRGB hex it
     should look like. The canvas is an sRGB texture, so the skin always
     was; a hex handed straight to a material or a vertex colour is NOT
     (the game runs three with colour management off: such a number is
     taken as linear light and comes out about twice as bright). So the
     fittings go through lin() on their way in. Before that the "dark"
     glass (0x1b2633) drew LIGHTER than the skin it sits in and the cabin
     behind it lighter still: from a chase camera the nose looked like an
     open box with a pale blue room in it.

   THE RIG (every moving part, on the battle clock, animate -> tick):
     bank          the airframe banks to the coordinated-turn angle,
                   tan(bank) = v * yaw rate / g, not the runtime's steer roll
     elevons       pitch (flight-path rate) + roll (bank rate), rate-limited
                   at the actuators' ~60 deg/s, trimmed slightly reflexed
     drag rudders  the inside rudder splits open in a yawing turn; both crack
                   open as speed brakes slow and low; shut on the ground
     beaver tail   flutters a degree or two (gust alleviation)
     bay doors     open only on the bomb run (stealth): rig.canFire asks for
                   them once the release point is ~10 s out and holds the
                   bomb until they are open and the launcher has indexed
     launcher      rotates 45 deg after every release to bring the next
                   weapon to the bottom; each bomb leaves ITS slot, falls on
                   the same ballistics as the battle's round (the JDAM steers
                   onto the mark all the way down) and is gone at impact
     gear          up above 25 m, down below it (and on the stand)
     lights        nav lights and the tail light on at low level, dark in
                   the fight (combat lights-out)
     damage        a penetrating hit smokes the nacelle it hit, burning adds
                   flame; a kill blackens the skin and TEARS AN OUTER WING
                   PANEL OFF (it tumbles away with its elevon and rudder) and
                   the fire streams from the root; the wreck lies gear-up

   WEAPONS & ARMOUR. Sixteen 2,000 lb-class JDAMs, the B-2's standard heavy
   load: 8 x GBU-31(V)3 (BLU-109 penetrator: 240 kg Tritonal behind a hard
   case that goes 1.8-2.4 m into reinforced concrete, delay fuze; here it is
   the one for ARMOUR and anything dug in, a top-attack kill with a smaller
   surface blast) and 8 x GBU-31(V)1 (Mk 84: 429 kg Tritonal, blast and
   fragments, the one for men, beasts and soft vehicles). Released from
   12 km at Mach 0.85, guided (GPS/INS, ~5 m CEP) from inside a basket of
   0.15 x the fall: two penetrators per armoured mark, a stick of four Mk 84s
   per pass on men. There are no guns. The skin is composite RAM, a few mm:
   anything that reaches 12 km (a SAM) goes through it.

   CREW & TACTICS. Two crew: the pilot (left seat) flies, the mission
   commander (right seat) works the bombs. def.tactics says what it is: a
   strategic bomber that flies single straight-and-level passes at altitude,
   bay shut until the run, and prefers armour and launchers.
   moves(veh, tgt): the penetrator for an armoured mark, the Mk 84 for
   everything else, for a player who takes the bomber over.

   Units: metres, m/s, kg; armour in mm RHA equivalent per face.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.unitKit) return;

  const PI = Math.PI, TAU = PI * 2, DEG = PI / 180;
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function wrap(a) { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; }
  function sm(a, b, v) { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }

  // =====================================================================
  //  THE PLANFORM (all edges parallel to one of the two leading edges)
  // =====================================================================
  const LEN = 20.9, HALF = 26.215, SW = 18.2 / HALF;
  const APEX = LEN / 2;                 // model z of the nose
  const CY = 2.35;                      // chord plane over the ground, gear down
  const HEIGHT = 5.18;
  const TE = [[0, 20.2], [3.95, 17.4], [6.95, 19.5], [13.4, 14.95], [22.4, LEN], [HALF, 18.5]];   // [out, back from the nose]
  function teD(x) {
    x = Math.abs(x);
    for (let i = 1; i < TE.length; i++) {
      if (x <= TE[i][0] + 1e-9) { const a = TE[i - 1], b = TE[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
    }
    return TE[TE.length - 1][1];
  }
  function leD(x) { return Math.abs(x) * SW; }
  function chord(x) { return Math.max(0.3, teD(x) - leD(x)); }
  function thick(x) { return 0.67 * Math.exp(-Math.pow(x / 7, 2)) + 0.085 * chord(x); }
  function foil(t) { return !(t > 0) || t >= 1 ? 0 : Math.pow(t, 0.42) * Math.pow(1 - t, 0.95) / 0.4298; }
  // the flight-deck blister: rises from the apex, peaks over the seats and
  // runs aft as the spine that blends into the nacelles
  function blister(x, t) {
    if (!(t > 0)) return 0;
    const w = t < 0.2 ? 0.12 : 0.26;
    return Math.exp(-Math.pow(x / 3.2, 2)) * Math.exp(-Math.pow((t - 0.2) / w, 2)) * Math.min(1, t / 0.08) * 0.9;
  }
  // the nacelles: swells in the wing, inlet face at t 0.17 -> 0.215. ENG_X
  // and the two half-widths are on loft stations (every 0.5 m here), and the
  // four t's are loft rows: the openings are whole cells of the loft.
  const ENG_X = 5.0, ENG_W = 1.35;
  const IN_T0 = 0.17, IN_T1 = 0.215, EX_T0 = 0.60, EX_T1 = 0.66;
  const IN_X = 1.5, EX_X = 1.0;         // half-width of the inlet face / the nozzle slot
  const LIP_T = 0.24, LIP_PITCH = 1.0;  // the lip's teeth: one loft row deep, two stations wide
  function engX(x) { return Math.exp(-Math.pow((Math.abs(x) - ENG_X) / ENG_W, 2)); }
  function hump(x, t) { return t > 0 ? 0.6 * engX(x) * sm(IN_T0, IN_T1, t) * (1 - sm(0.36, 0.70, t)) : 0; }
  // the exhaust deck: aft of the engines the top skin steps DOWN into a trough
  function trough(x, t) {
    if (!(t > EX_T0)) return 0;
    return 0.3 * Math.exp(-Math.pow((Math.abs(x) - ENG_X) / 1.05, 4)) * sm(EX_T0, EX_T1, t);
  }
  function topAt(x, t) {
    if (!(t > 0) || t >= 1) return CY;
    const th = thick(x), f = foil(t);
    return Math.max(CY + th * f * 0.8 + blister(x, t) + hump(x, t) - trough(x, t), CY - th * f * 0.22 + 0.025);
  }
  function botAt(x, t) { return !(t > 0) || t >= 1 ? CY : CY - thick(x) * foil(t) * 0.22; }
  function zOf(x, t) { return APEX - (leD(x) + t * chord(x)); }
  function tOf(x, z) { return (APEX - z - leD(x)) / chord(x); }
  function topY(x, z) { return topAt(x, tOf(x, z)); }
  function botY(x, z) { return botAt(x, tOf(x, z)); }

  // THE CONTROL SURFACES (x >= 0 half; the beaver tail spans the centre).
  // `depth` is the hinge's distance ahead of the trailing edge; the beaver
  // tail's hinge is a spanwise line at 17.9 m.
  const BT_D = 17.9, BT_X = 3.2;
  const SURF = [
    { id: "elevon1", a: 7.3, b: 13.0, depth: 1.5, roll: 0.55 },
    { id: "elevon2", a: 13.8, b: 16.4, depth: 1.5, roll: 1.0, outer: true },
    { id: "elevon3", a: 16.6, b: 19.2, depth: 1.5, roll: 1.0, outer: true },
    { id: "rudder", a: 19.4, b: 22.2, depth: 1.5, roll: 0.4, outer: true, split: true },
  ];
  function csDepth(x) {
    const ax = Math.abs(x);
    if (ax <= BT_X + 1e-6) return Math.max(0, teD(ax) - BT_D);
    for (let i = 0; i < SURF.length; i++) { const s = SURF[i]; if (ax >= s.a - 1e-6 && ax <= s.b + 1e-6) return s.depth; }
    return 0;
  }
  function tHinge(x) { return 1 - csDepth(x) / chord(x); }

  // the four-pane windscreen in the loft's own parameter space
  const GLASS_XC = 0.8, GLASS_X = 1.5;
  function isGlass(xa, xb, t0, t1) {
    const ax = Math.max(Math.abs(xa), Math.abs(xb));
    if (ax <= GLASS_XC + 1e-6) return t0 >= 0.07 - 1e-6 && t1 <= 0.215 + 1e-6;
    if (ax <= GLASS_X + 1e-6) return t0 >= 0.095 - 1e-6 && t1 <= 0.19 + 1e-6;
    return false;
  }
  /* The engine openings, in the same space. 0: skin. 1: the whole cell is an
     opening (the inlet face from its foot to the crest of the swell, the
     nozzle slot down the step into the exhaust deck). 2 / 3: half the cell,
     a lip tooth: the lip is a sawtooth (the W), its teeth one row deep and
     LIP_PITCH wide, the point on the station between two valleys; 2 has the
     point on the cell's xb side, 3 on its xa side. */
  function mouthCell(xa, xb, t0, t1) {
    if (xa * xb < 0) return 0;
    const lo = Math.min(Math.abs(xa), Math.abs(xb)), hi = Math.max(Math.abs(xa), Math.abs(xb));
    if (lo >= ENG_X - EX_X - 1e-6 && hi <= ENG_X + EX_X + 1e-6 && t0 >= EX_T0 - 1e-6 && t1 <= EX_T1 + 1e-6) return 1;
    if (lo < ENG_X - IN_X - 1e-6 || hi > ENG_X + IN_X + 1e-6) return 0;
    if (t0 >= IN_T0 - 1e-6 && t1 <= IN_T1 + 1e-6) return 1;
    if (Math.abs(t0 - IN_T1) > 1e-6 || Math.abs(t1 - LIP_T) > 1e-6) return 0;
    // which end of the cell is a tooth's point (an odd half-pitch from the inlet's edge)
    const ka = (Math.abs(xa) - (ENG_X - IN_X)) / (LIP_PITCH / 2), kb = (Math.abs(xb) - (ENG_X - IN_X)) / (LIP_PITCH / 2);
    const ia = Math.round(ka), ib = Math.round(kb);
    if (Math.abs(ka - ia) > 1e-6 || Math.abs(kb - ib) > 1e-6 || Math.abs(ia - ib) !== 1) return 0;
    return ib & 1 ? 2 : 3;
  }
  // bays + gear
  const BAY_D0 = 6.9, BAY_D1 = 13.3, BAY_XI = 0.12, BAY_XO = 2.12;
  const BAY_ZM = APEX - (BAY_D0 + BAY_D1) / 2, BAY_L = BAY_D1 - BAY_D0;
  // is the loft cell between two stations a column of a bay opening?
  function inBay(xa, xc) {
    const a = Math.abs(xa), c = Math.abs(xc);
    return xa * xc >= 0 && a >= BAY_XI - 1e-6 && a <= BAY_XO + 1e-6 && c >= BAY_XI - 1e-6 && c <= BAY_XO + 1e-6;
  }
  const MAIN_X = 6.1, MAIN_D = 10.75, NOSE_D = 4.2;
  const RLA_R = 0.66;
  const OUTER_X = 13.4;                 // the outer panel joint (the outer notch)

  const TS = [0, 0.01, 0.025, 0.045, 0.07, 0.095, 0.12, 0.145, 0.17, 0.19, 0.215, 0.24,
    0.27, 0.30, 0.34, 0.38, 0.43, 0.48, 0.53, 0.58, 0.60, 0.63, 0.66, 0.70, 0.75, 0.80,
    0.85, 0.90, 0.95, 1.0];
  function uvOf(x, z, belly) {
    const u = (x + HALF) / (2 * HALF), v = (APEX - z) / LEN;
    return [u, belly ? 0.5 - v * 0.5 : 1 - v * 0.5];
  }

  // =====================================================================
  //  THE WEAPONS
  // =====================================================================
  const WID_PEN = "gbu31_blu109", WID_MK84 = "gbu31_mk84";
  /* The order is the order vehAirWeapon plans a pass round: the penetrator
     for armour first, the Mk 84 for everything else. Bombs are `free`
     (no facing) and guided: released inside a basket of 0.15 x the fall
     distance, homing all the way down (src/battle/vehicles.js vehBombRun). */
  const WEAPONS = [
    { id: WID_PEN, seat: "commander", kind: "bombs", vs: "armour", guided: true, basket: 0.15,
      rof: 2, salvo: 2, reload: 25, range: 24000, ammo: 8, mun: "gbu31v3" },
    { id: WID_MK84, seat: "commander", kind: "bombs", vs: "any", guided: true, basket: 0.15,
      rof: 2.5, salvo: 4, reload: 30, range: 24000, ammo: 8, mun: "gbu31v1" },
  ];
  const BAY_OF = { gbu31_blu109: 0, gbu31_mk84: 1 };   // left (port, +X) bay, right bay

  // =====================================================================
  //  THE TEMPLATE: every geometry and material built once per page
  // =====================================================================
  /* sRGB, as it should look on the airframe (see ONE COLOUR SPACE above).
     `frame` is the windscreen frame: body colour, a shade under the paint
     (typed near black it drew as a mid grey; this is that grey, a little
     darker). */
  const C = {
    skin: 0x4b5158, belly: 0x464b51, dark: 0x2a2e33, frame: 0x40454c, glass: 0x1b2633, mouth: 0x050607,
    screen: 0x06090c, gear: 0x9aa0a6, hub: 0xb0b5bb, tire: 0x151618, well: 0x24272b,
    mk84: 0x4d5434, blu: 0x5a5f4a, jdam: 0x7c8081, band: 0xc9a227, rla: 0x3a3e42,
    suit: 0x5d6150, helmet: 0x3f434a, visor: 0x2b2416, skinT: 0xa47d62, seat: 0x23262a,
  };
  let TPL = null;

  // an sRGB hex as the linear light a material or a vertex colour is taken as
  function lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function rgb(hex) { return [lin((hex >> 16 & 255) / 255), lin((hex >> 8 & 255) / 255), lin((hex & 255) / 255)]; }
  // the same for a material: setRGB stores linear as given, colour management on or off
  function colour(hex) { const c = rgb(hex); return new window.THREE.Color().setRGB(c[0], c[1], c[2]); }
  function paintG(g, col) {
    const THREE = window.THREE;
    if (g.index) g = g.toNonIndexed();
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3);
    const fixed = typeof col === "function" ? null : rgb(col);
    for (let i = 0; i < n; i++) {
      const r = fixed || rgb(col(p.getX(i), p.getY(i), p.getZ(i)));
      c[i * 3] = r[0]; c[i * 3 + 1] = r[1]; c[i * 3 + 2] = r[2];
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    if (g.attributes.uv) g.deleteAttribute("uv");
    return g;
  }
  function mergeG(list) {
    const THREE = window.THREE;
    let n = 0;
    for (let i = 0; i < list.length; i++) n += list[i].attributes.position.count;
    if (!n) return null;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3);
    let o = 0;
    for (let i = 0; i < list.length; i++) {
      const g = list[i], k = g.attributes.position.count;
      P.set(g.attributes.position.array, o * 3);
      N.set(g.attributes.normal.array, o * 3);
      Cc.set(g.attributes.color.array, o * 3);
      o += k;
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    G.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    G.setAttribute("color", new THREE.Float32BufferAttribute(Cc, 3));
    G.computeBoundingSphere();
    return G;
  }
  function xf(g, x, y, z, rx, ry, rz) {
    const THREE = window.THREE;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, "XYZ"));
    m.setPosition(x, y, z);
    g.applyMatrix4(m);
    return g;
  }
  // a cylinder from p0 to p1
  function rod(p0, p1, r, seg, r1) {
    const THREE = window.THREE;
    const a = new THREE.Vector3(p0[0], p0[1], p0[2]), b = new THREE.Vector3(p1[0], p1[1], p1[2]);
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r1 != null ? r1 : r, r, len, seg || 10);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
    m.setPosition(a.clone().add(b).multiplyScalar(0.5));
    g.applyMatrix4(m);
    return g;
  }
  // a w x h bar from p0 to p1 (lying along the line), "up" kept as near +Y as it can be
  function bar(p0, p1, w, h) {
    const THREE = window.THREE;
    const a = new THREE.Vector3(p0[0], p0[1], p0[2]), b = new THREE.Vector3(p1[0], p1[1], p1[2]);
    const g = new THREE.BoxGeometry(w, h, a.distanceTo(b));
    const m = new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0));
    m.setPosition(a.clone().add(b).multiplyScalar(0.5));
    g.applyMatrix4(m);
    return g;
  }
  function onTop(x, z, lift) { return [x, topY(x, z) + (lift || 0), z]; }

  // ---- the loft: rows of the top and the belly at every span station --------------
  function stations() {
    const half = [];
    for (let x = 0; x <= 8.0001; x += 0.5) half.push(x);
    for (let x = 8.9; x < HALF; x += 0.9) half.push(x);
    half.push(TE[1][0], TE[2][0], OUTER_X, TE[4][0], HALF, GLASS_XC, GLASS_X, BAY_XI, BAY_XO, BT_X, BT_X + 0.03);
    SURF.forEach(function (s) { half.push(s.a - 0.03, s.a, s.b, s.b + 0.03); });
    const u = Array.from(new Set(half.filter(function (v) { return v <= HALF + 1e-6; })
      .map(function (v) { return Math.round(v * 1000) / 1000; }))).sort(function (a, b) { return a - b; });
    const out = [];
    for (let i = u.length - 1; i >= 1; i--) out.push(-u[i]);
    for (let i = 0; i < u.length; i++) out.push(u[i]);
    return out;
  }
  function nearestK(t) { let k = 0, e = 9; for (let i = 0; i < TS.length; i++) { const d = Math.abs(TS[i] - t); if (d < e) { e = d; k = i; } } return k; }

  function* buildLoft() {
    const THREE = window.THREE;
    const S = stations(), NS = S.length, NC = TS.length - 1;
    // the bay openings: two columns of the belly are snapped onto the bay's
    // fore and aft edges so the cut-out is an exact rectangle
    const xb = (BAY_XI + BAY_XO) / 2;
    const kF = nearestK((BAY_D0 - leD(xb)) / chord(xb)), kB = nearestK((BAY_D1 - leD(xb)) / chord(xb));
    const top = [], bot = [], tH = [];
    for (let s = 0; s < NS; s++) {
      if (!(s % 12)) yield;
      const x = S[s], tip = Math.abs(x) >= HALF - 1e-6, th = tHinge(x);
      tH.push(th);
      const rt = [], rb = [];
      for (let k = 0; k <= NC; k++) {
        const t = Math.min(TS[k], th);
        rt.push([x, tip ? CY : topAt(x, t), zOf(x, t), t]);
        let tb = t;
        if (Math.abs(x) <= 2.6) {
          if (k === kF) tb = clamp((BAY_D0 - leD(x)) / chord(x), TS[k - 1] + 0.005, TS[k + 1] - 0.005);
          if (k === kB) tb = clamp((BAY_D1 - leD(x)) / chord(x), TS[k - 1] + 0.005, TS[k + 1] - 0.005);
          tb = Math.min(tb, th);
        }
        rb.push([x, tip ? CY : botAt(x, tb), zOf(x, tb), tb]);
      }
      top.push(rt); bot.push(rb);
    }
    // one piece of the wing between station indices i0..i1. `centre`: this is
    // the piece with the windscreen and the engines in it; their cells go to
    // their own index lists instead of the skin's.
    function* piece(i0, i1, centre) {
      const P = [], U = [], I = [], IG = [], IM = [];
      function v(p, belly) { P.push(p[0], p[1], p[2]); const uv = uvOf(p[0], p[2], belly); U.push(uv[0], uv[1]); return P.length / 3 - 1; }
      const T0 = [], B0 = [];
      for (let s = i0; s <= i1; s++) {
        if (!(s % 12)) yield;
        T0.push(top[s].map(function (p) { return v(p, false); }));
        B0.push(bot[s].map(function (p) { return v(p, true); }));
      }
      for (let s = i0; s < i1; s++) {
        if (!(s % 12)) yield;
        const j = s - i0;
        for (let k = 0; k < NC; k++) {
          const flat = top[s][k][3] === top[s][k + 1][3] && top[s + 1][k][3] === top[s + 1][k + 1][3];
          if (!flat) {
            const a = T0[j][k], b = T0[j][k + 1], c = T0[j + 1][k], d = T0[j + 1][k + 1];
            const m = centre ? mouthCell(S[s], S[s + 1], TS[k], TS[k + 1]) : 0;
            if (centre && isGlass(S[s], S[s + 1], TS[k], TS[k + 1])) IG.push(a, c, b, b, c, d);
            else if (m === 1) IM.push(a, c, b, b, c, d);
            else if (m === 2) { IM.push(a, c, d); I.push(a, d, b); }       // a tooth, its point at d
            else if (m === 3) { IM.push(a, c, b); I.push(b, c, d); }       // a tooth, its point at b
            else I.push(a, c, b, b, c, d);
          }
          const flatB = bot[s][k][3] === bot[s][k + 1][3] && bot[s + 1][k][3] === bot[s + 1][k + 1][3];
          if (flatB) continue;
          if (k >= kF && k < kB && inBay(S[s], S[s + 1])) continue;       // the bay opening
          const e = B0[j][k], f = B0[j][k + 1], g = B0[j + 1][k], h = B0[j + 1][k + 1];
          I.push(e, f, g, f, h, g);
        }
        // the hinge wall: the body's aft face where a control surface is cut out
        if (tH[s] < 0.999 && tH[s + 1] < 0.999) {
          const p0 = v(top[s][NC], false), p1 = v(top[s + 1][NC], false), p2 = v(bot[s + 1][NC], true), p3 = v(bot[s][NC], true);
          I.push(p0, p1, p2, p0, p2, p3);
        } else if ((tH[s] < 0.999) !== (tH[s + 1] < 0.999)) {
          // ... and the wall's end, where the cut-out starts: from the hinge
          // line's last station round to the trailing edge of the next
          const h = tH[s] < 0.999 ? s : s + 1, f = h === s ? s + 1 : s;
          const p0 = v(top[h][NC], false), p1 = v(bot[h][NC], true), p2 = v(top[f][NC], false);
          if (S[h] > S[f]) I.push(p0, p1, p2); else I.push(p0, p2, p1);
        }
      }
      // ONE set of normals for the whole surface (skin, panes and openings
      // together), so the light runs unbroken across a pane's edge
      yield;
      const NRM = (function () {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
        g.setIndex(I.concat(IG, IM));
        g.computeVertexNormals();
        return g.attributes.normal.array;
      })();
      yield;
      const skin = new THREE.BufferGeometry();
      skin.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      skin.setAttribute("normal", new THREE.Float32BufferAttribute(NRM, 3));
      skin.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
      skin.setIndex(I);
      skin.computeBoundingSphere();
      yield;
      // a part of the surface on its own few vertices: the skin's positions
      // (to the bit) and normals, so it meets the skin without a step or a crease
      function part(idx, lit) {
        if (!idx.length) return null;
        const at = new Map(), p = [], n = [], ix = [];
        for (let i = 0; i < idx.length; i++) {
          const v0 = idx[i];
          let j = at.get(v0);
          if (j === undefined) {
            j = p.length / 3; at.set(v0, j);
            p.push(P[v0 * 3], P[v0 * 3 + 1], P[v0 * 3 + 2]);
            if (lit) n.push(NRM[v0 * 3], NRM[v0 * 3 + 1], NRM[v0 * 3 + 2]);
          }
          ix.push(j);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
        if (lit) g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
        g.setIndex(ix);
        g.computeBoundingSphere();
        return g;
      }
      return { skin: skin, glass: part(IG, true), mouth: part(IM, false) };
    }
    let iL = 0, iR = NS - 1;
    for (let s = 0; s < NS; s++) if (Math.abs(S[s] + OUTER_X) < 1e-6) iL = s;
    for (let s = 0; s < NS; s++) if (Math.abs(S[s] - OUTER_X) < 1e-6) iR = s;
    return {
      centre: yield* piece(iL, iR, true),
      port: (yield* piece(iR, NS - 1, false)).skin,         // +X outer panel
      stbd: (yield* piece(0, iL, false)).skin,              // -X outer panel
      // the knots themselves, for whatever is built ON the surface: frames
      // along its lines, the liners behind its openings
      S: S, top: top, bot: bot, kF: kF, kB: kB,
    };
  }

  // ---- a control surface between x0 and x1 (signed, ascending) --------------------
  function buildSurface(x0, x1, part, S) {
    const THREE = window.THREE;
    const xs = [x0];
    for (let i = 0; i < S.length; i++) if (S[i] > x0 + 1e-4 && S[i] < x1 - 1e-4) xs.push(S[i]);
    xs.push(x1);
    const NU = 5, P = [], U = [], I = [];
    function v(x, y, z, belly) { P.push(x, y, z); const uv = uvOf(x, z, belly); U.push(uv[0], uv[1]); return P.length / 3 - 1; }
    function mid(x, t) { return (topAt(x, t) + botAt(x, t)) / 2; }
    const up = part !== "lower", lo = part !== "upper";
    const rowsT = [], rowsB = [];
    xs.forEach(function (x) {
      const th = tHinge(x), rt = [], rb = [];
      for (let k = 0; k <= NU; k++) {
        const t = Math.min(0.9999, th + (1 - th) * k / NU), z = zOf(x, t);
        const tip = k === NU;
        const yT = tip ? CY : (up ? topAt(x, t) : mid(x, t));
        const yB = tip ? CY : (lo ? botAt(x, t) : mid(x, t));
        rt.push(v(x, yT, z, false)); rb.push(v(x, yB, z, true));
      }
      rowsT.push(rt); rowsB.push(rb);
    });
    for (let s = 0; s < xs.length - 1; s++) {
      for (let k = 0; k < NU; k++) {
        const a = rowsT[s][k], b = rowsT[s][k + 1], c = rowsT[s + 1][k], d = rowsT[s + 1][k + 1];
        I.push(a, c, b, b, c, d);
        const e = rowsB[s][k], f = rowsB[s][k + 1], g = rowsB[s + 1][k], h = rowsB[s + 1][k + 1];
        I.push(e, f, g, f, h, g);
      }
      // the front (hinge) face, facing forward
      const p0 = rowsT[s][0], p1 = rowsT[s + 1][0], p2 = rowsB[s + 1][0], p3 = rowsB[s][0];
      I.push(p0, p2, p1, p0, p3, p2);
    }
    // the end caps
    for (let e = 0; e < 2; e++) {
      const s = e ? xs.length - 1 : 0, T0 = rowsT[s], B0 = rowsB[s];
      for (let k = 0; k < NU; k++) {
        if (e === 0) I.push(T0[k], T0[k + 1], B0[k + 1], T0[k], B0[k + 1], B0[k]);
        else I.push(T0[k], B0[k + 1], T0[k + 1], T0[k], B0[k], B0[k + 1]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    // the pivot frame: X along the hinge line, Y up, origin at x0's hinge point
    const h0 = new THREE.Vector3(x0, mid(x0, tHinge(x0)), zOf(x0, tHinge(x0)));
    const h1 = new THREE.Vector3(x1, mid(x1, tHinge(x1)), zOf(x1, tHinge(x1)));
    const X = h1.clone().sub(h0).normalize();
    const Y = new THREE.Vector3(0, 1, 0).addScaledVector(X, -X.y).normalize();
    const Z = new THREE.Vector3().crossVectors(X, Y);
    const M = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(h0);
    const inv = M.clone().invert();
    g.applyMatrix4(inv);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    // which way is trailing-edge DOWN about +X?
    const te = new THREE.Vector3((x0 + x1) / 2, CY, zOf((x0 + x1) / 2, 0.999)).applyMatrix4(inv);
    const y0 = te.clone().applyMatrix4(M).y;
    const y1 = te.clone().applyMatrix4(new THREE.Matrix4().makeRotationX(0.1)).applyMatrix4(M).y;
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    M.decompose(pos, q, sc);
    return { geo: g, pos: pos, quat: q, sgn: y1 < y0 ? 1 : -1 };
  }

  // ---- the bay doors: conforming leaves on the belly, in hinge space ------------------
  function buildDoor(xh, xf2) {
    const THREE = window.THREE;
    const NX = 4, NZ = 10, P = [], U = [], I = [];
    const z0 = APEX - BAY_D0, z1 = APEX - BAY_D1;
    const yh = botY(xh, BAY_ZM) - 0.008;
    for (let i = 0; i <= NX; i++) {
      const x = xh + (xf2 - xh) * i / NX;
      for (let j = 0; j <= NZ; j++) {
        const z = z0 + (z1 - z0) * j / NZ;
        P.push(x - xh, botY(x, z) - 0.008 - yh, z - BAY_ZM);
        const uv = uvOf(x, z, true); U.push(uv[0], uv[1]);
      }
    }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const a = i * (NZ + 1) + j, b = a + 1, c = a + NZ + 1, d = c + 1;
      I.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(I);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return { geo: g, pos: [xh, yh, BAY_ZM], open: xf2 < xh ? 1 : -1 };
  }

  /* ---- what is behind an opening in the skin ----------------------------------------------
     The skin is drawn from outside only, so a hole in it shows the WORLD
     through the far side of the hull unless something closes it from behind.
     A liner is that something: a shell that starts on the opening's own
     knots (the skin's, to the bit, so there is no crack to see daylight
     through) and stays inside the hull. Every triangle is wound to face
     `eye`, a point inside it. */
  function liner(eye) {
    const P = [];
    function tri(a, b, c) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const f = (uy * vz - uz * vy) * (eye[0] - a[0]) + (uz * vx - ux * vz) * (eye[1] - a[1]) + (ux * vy - uy * vx) * (eye[2] - a[2]);
      if (f < 0) { const t = b; b = c; c = t; }
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    }
    return {
      tri: tri,
      quad: function (a, b, c, d) { tri(a, b, c); tri(b, d, c); },      // a-b over c-d
      geo: function () {
        const g = new window.THREE.BufferGeometry();
        g.setAttribute("position", new window.THREE.Float32BufferAttribute(P, 3));
        return g;
      },
    };
  }

  /* A bay's inside. Its walls stand on the edge of the opening and its roof
     follows the upper skin a hand's width down, because the bay is as deep
     as the wing is there. It used to be a box 2.1 m tall: the wing is under
     1.8 m deep at the bay's aft corners, so the box stood 36 cm PROUD of the
     upper skin there and 14 cm below the belly at both ends whenever the
     doors opened. */
  function buildBay(side, L) {
    const cx = side * (BAY_XI + BAY_XO) / 2;
    const sh = liner([cx, (botY(cx, BAY_ZM) + topY(cx, BAY_ZM)) / 2, BAY_ZM]);
    function roof(p) { return [p[0], topY(p[0], p[2]) - 0.1, p[2]]; }
    for (let s = 1; s < L.S.length - 2; s++) {
      if (!inBay(L.S[s], L.S[s + 1]) || (L.S[s] + L.S[s + 1]) * side < 0) continue;
      const first = !inBay(L.S[s - 1], L.S[s]), last = !inBay(L.S[s + 1], L.S[s + 2]);
      for (let k = L.kF; k < L.kB; k++) {
        const a = L.bot[s][k], b = L.bot[s][k + 1], c = L.bot[s + 1][k], d = L.bot[s + 1][k + 1];
        sh.quad(roof(a), roof(b), roof(c), roof(d));
        if (first) sh.quad(a, b, roof(a), roof(b));
        if (last) sh.quad(c, d, roof(c), roof(d));
        if (k === L.kF) sh.quad(a, c, roof(a), roof(c));
        if (k === L.kB - 1) sh.quad(b, d, roof(b), roof(d));
      }
    }
    return sh.geo();
  }

  /* The flight deck's inside: a headliner a hand's width under the roof, the
     walls, the floor at height D. A knot on a pane's edge is the skin's own
     knot, so the liner hangs from the windscreen frame itself. The deck used
     to be a floor, a bulkhead and two low walls with nothing ahead of them or
     over them: through the panes, from behind and from the side, the eye went
     past the seats and out through the nose. */
  const CABIN_T0 = 0.07, CABIN_T1 = 0.27;
  function buildCabin(L, D) {
    const k0 = TS.indexOf(CABIN_T0), k1 = TS.indexOf(CABIN_T1);
    let s0 = 0, s1 = 0;
    for (let s = 0; s < L.S.length; s++) {
      if (Math.abs(L.S[s] + GLASS_X) < 1e-6) s0 = s;
      if (Math.abs(L.S[s] - GLASS_X) < 1e-6) s1 = s;
    }
    function pane(s, k) { return s >= s0 && s < s1 && k >= k0 && k < k1 && isGlass(L.S[s], L.S[s + 1], TS[k], TS[k + 1]); }
    function knot(s, k) {
      const p = L.top[s][k];
      return pane(s - 1, k - 1) || pane(s - 1, k) || pane(s, k - 1) || pane(s, k) ? p : [p[0], p[1] - 0.1, p[2]];
    }
    function foot(p) { return [p[0], D, p[2]]; }
    const zc = zOf(0, (CABIN_T0 + CABIN_T1) / 2), hub = [0, D, zc];
    const sh = liner([0, D + 0.15, zc]);
    function wall(a, b) { sh.quad(a, b, foot(a), foot(b)); sh.tri(foot(a), foot(b), hub); }   // and its slice of the floor
    for (let s = s0; s < s1; s++) for (let k = k0; k < k1; k++) {
      const a = knot(s, k), b = knot(s, k + 1), c = knot(s + 1, k), d = knot(s + 1, k + 1);
      if (!pane(s, k)) sh.quad(a, b, c, d);
      if (s === s0) wall(a, b);
      if (s === s1 - 1) wall(c, d);
      if (k === k0) wall(a, c);
      if (k === k1 - 1) wall(b, d);
    }
    return sh.geo();
  }

  // ---- a 2,000 lb JDAM (nose +Z, centred on its lugs) ------------------------------------
  function buildBomb(pen) {
    const THREE = window.THREE;
    const L = pen ? 3.77 : 3.88, R = pen ? 0.185 : 0.229;
    const parts = [];
    // the body: JDAM tail cone, the bomb case, the ogive (penetrators are blunter)
    const prof = pen
      ? [[0, 0.11], [0.08, 0.15], [0.95, 0.185], [1.05, R], [2.9, R], [3.3, 0.17], [3.6, 0.11], [3.75, 0.05], [3.77, 0]]
      : [[0, 0.12], [0.1, 0.16], [0.9, 0.2], [1.1, R], [2.75, R], [3.2, 0.19], [3.55, 0.12], [3.8, 0.05], [3.88, 0]];
    const pts = prof.map(function (p) { return new THREE.Vector2(p[1], p[0] - L / 2); });
    pts.unshift(new THREE.Vector2(0, -L / 2));
    const lathe = new THREE.LatheGeometry(pts, 16);
    lathe.rotateX(PI / 2);                       // lathe Y -> model Z (nose +Z)
    parts.push(paintG(lathe, function (x, y, z) {
      const s = z + L / 2;
      if (s < 1.0) return C.jdam;                // the JDAM tail kit
      if (Math.abs(s - (pen ? 3.05 : 2.95)) < 0.05) return C.band;   // yellow HE band
      return pen ? C.blu : C.mk84;
    }));
    // four tail fins in an X, and the mid-body strakes
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + i * PI / 2;
      const fin = new THREE.Shape();
      fin.moveTo(0, 0); fin.lineTo(0.42, 0); fin.lineTo(0.36, 0.3); fin.lineTo(0.12, 0.3); fin.lineTo(0, 0);
      const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.012, bevelEnabled: false });
      // shape X = along the bomb, shape Y = out from the axis
      fg.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.cos(a), Math.sin(a), 0), new THREE.Vector3(-Math.sin(a), Math.cos(a), 0)));
      xf(fg, Math.cos(a) * 0.12, Math.sin(a) * 0.12, -L / 2 + 0.05);
      parts.push(paintG(fg, C.jdam));
      const st = new THREE.BoxGeometry(0.012, 0.07, 0.5);
      xf(st, Math.cos(a) * (R + 0.03), Math.sin(a) * (R + 0.03), 0.35, 0, 0, a - PI / 2);
      parts.push(paintG(st, C.jdam));
    }
    // the suspension lugs on top
    [-0.38, 0.38].forEach(function (z) { const lg = new THREE.BoxGeometry(0.05, 0.06, 0.08); xf(lg, 0, R + 0.02, z); parts.push(paintG(lg, C.jdam)); });
    return mergeG(parts);
  }

  // ---- the skin paint, one canvas per page, drawn from the same planform ----------------
  // (painted in 2048ths; a phone has it at half that: 10.7 MB of its card were this one skin. Painted when one is first in the
  // picture, core/texfree.js, and its canvas goes when the card has it: every phone kept two megabytes of it for a machine
  // that stands in one fort)
  const SKIN_W = 2048, SKIN_H = 1024;
  function skinTexture() {
    const THREE = window.THREE;
    if (typeof document === "undefined" || !document.createElement) return null;
    const F = CBZ.deviceClass === "phone" ? 0.5 : 1, paint = function* (c) { if (F !== 1) c.scale(F, F); yield* paintSkin(c); };
    let tex;
    if (CBZ.lazyCanvasTexture) tex = CBZ.lazyCanvasTexture(SKIN_W * F, SKIN_H * F, paint, { keepSize: true, name: "b2 skin" });
    else { const cv = document.createElement("canvas"); cv.width = SKIN_W * F; cv.height = SKIN_H * F; cv._cbzKeepSize = true; const c = cv.getContext && cv.getContext("2d"); if (!c) return null; for (const it = paint(c); !it.next().done;); tex = new THREE.CanvasTexture(cv); }
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }
  function* paintSkin(c) {
    const W = SKIN_W, H = SKIN_H;
    function hex(h) { return "#" + h.toString(16).padStart(6, "0"); }
    function P(x, d, belly) { const uv = uvOf(x, APEX - d, belly); return [uv[0] * W, (1 - uv[1]) * H]; }
    function path(pts, belly) { c.beginPath(); for (let i = 0; i < pts.length; i++) { const p = P(pts[i][0], pts[i][1], belly); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); } }
    const pxm = W / (2 * HALF);                  // canvas px per metre across
    function outline() {
      const pts = [];
      for (let x = -HALF; x <= HALF + 1e-6; x += 0.25) pts.push([x, leD(x)]);
      for (let x = HALF; x >= -HALF - 1e-6; x -= 0.25) pts.push([x, teD(x)]);
      return pts;
    }
    // a door: straight sides, sawtooth ends (radar returns go sideways, not back)
    function zig(x0, x1, d0, d1, n) {
      const pts = [], w = (x1 - x0) / n;
      for (let i = 0; i <= n * 2; i++) pts.push([x0 + w * i / 2, d0 - (i % 2 ? 0.3 : 0)]);
      for (let i = n * 2; i >= 0; i--) pts.push([x0 + w * i / 2, d1 + (i % 2 ? 0.3 : 0)]);
      pts.push(pts[0]);
      return pts;
    }
    function dOf(x, t) { return leD(x) + t * chord(x); }
    let seed = 1337;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (let half = 0; half < 2; half++) {
      const belly = half === 1;
      c.save();
      path(outline(), belly); c.closePath();
      c.fillStyle = hex(belly ? C.belly : C.skin); c.fill();
      c.clip();
      // RAM ages in patches: very low-contrast blotches, and the tape/putty
      // over the seams reads a hair lighter than the panels it closes
      for (let i = 0; i < 320; i++) {
        if (!(i % 80)) yield;
        const x = (rnd() * 2 - 1) * 25, d = rnd() * 20.5, r = 0.5 + rnd() * 2.4;
        const p = P(x, d, belly);
        c.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.018)" : "rgba(0,0,0,0.026)";
        c.beginPath(); c.ellipse(p[0], p[1], r * pxm, r * pxm * 0.8, rnd() * 3, 0, TAU); c.fill();
      }
      // the leading-edge treatment: a lighter band all along the LE
      c.lineWidth = 0.9 * pxm; c.strokeStyle = "rgba(200,206,214,0.09)";
      const le = []; for (let x = -HALF; x <= HALF + 1e-6; x += 0.25) le.push([x, leD(x) + 0.4]);
      path(le, belly); c.stroke();
      // spanwise structure seams, parallel to the leading edge
      c.strokeStyle = "rgba(12,14,17,0.32)"; c.lineWidth = 1.2;
      [2.0, 4.6, 7.8, 11.4].forEach(function (off) {
        const ln = [];
        for (let x = -HALF; x <= HALF + 1e-6; x += 0.25) { const d = leD(x) + off; if (d < teD(x) - 0.9) ln.push([x, d]); else if (ln.length) break; }
        if (ln.length > 2) { path(ln, belly); c.stroke(); }
      });
      // chordwise rib seams (outer panels) and the panel joint at the outer notch
      [OUTER_X, 17.5, 21.0, 24.0, 9.0].forEach(function (x) {
        [-1, 1].forEach(function (s) { path([[s * x, leD(x) + 0.5], [s * x, teD(x) - 0.2]], belly); c.stroke(); });
      });
      path([[0, 0.5], [0, LEN - 0.4]], belly); c.stroke();     // centreline
      // the control-surface hinge lines (the parts are cut there; the paint
      // keeps the seam crisp)
      c.strokeStyle = "rgba(8,9,11,0.6)"; c.lineWidth = 1.4;
      SURF.forEach(function (S0) {
        [-1, 1].forEach(function (s) {
          const pts = []; for (let x = S0.a; x <= S0.b + 1e-6; x += 0.25) pts.push([s * x, teD(x) - S0.depth]);
          path(pts, belly); c.stroke();
        });
      });
      path([[-BT_X, BT_D], [BT_X, BT_D]], belly); c.stroke();
      if (!belly) {
        // the cockpit surround, sawtooth-edged
        c.strokeStyle = "rgba(10,12,14,0.55)"; c.lineWidth = 1.4;
        path(zig(-2.4, 2.4, 1.0, 5.4, 4), false); c.stroke();
        // the refuelling receptacle on the spine (and its lead-in lines)
        path(zig(-0.45, 0.45, 6.8, 7.5, 1), false); c.stroke();
        c.strokeStyle = "rgba(225,228,230,0.10)"; c.lineWidth = 0.6 * pxm;
        path([[0, 7.6], [0, 9.8]], false); c.stroke();
        for (const s of [-1, 1]) {
          const ex = s * ENG_X;
          c.strokeStyle = "rgba(10,12,14,0.55)"; c.lineWidth = 1.3;
          // nacelle access panels and the auxiliary inlet doors behind the lip
          path(zig(ex - 1.9, ex + 1.9, dOf(ex, 0.24), dOf(ex, 0.56), 3), false); c.stroke();
          path(zig(ex - 0.6, ex + 0.6, dOf(ex, 0.235), dOf(ex, 0.28), 2), false); c.stroke();
          path(zig(ex - 0.7, ex + 0.7, dOf(ex, 0.10), dOf(ex, 0.13), 2), false); c.stroke();
          // the boundary-layer splitter ahead of the inlet: a dark slot across
          // the nacelle, flat on the skin and swept with it
          path([[ex - 1.2, dOf(ex - 1.2, 0.128)], [ex + 1.2, dOf(ex + 1.2, 0.128)], [ex + 1.2, dOf(ex + 1.2, 0.143)], [ex - 1.2, dOf(ex - 1.2, 0.143)]], false);
          c.closePath(); c.fillStyle = "rgba(9,10,12,0.78)"; c.fill();
          // THE EXHAUST DECK: heat tiles (lighter, gridded), soot fanning aft
          const d0 = dOf(ex, EX_T0 + 0.01), d1 = teD(ex) - 0.05;
          const pa = P(ex - 1.05, d0, false), pb = P(ex + 1.05, d1, false);
          const rx = Math.min(pa[0], pb[0]), ry = Math.min(pa[1], pb[1]), rw = Math.abs(pb[0] - pa[0]), rh = Math.abs(pb[1] - pa[1]);
          c.fillStyle = "#77736b"; c.fillRect(rx, ry, rw, rh);
          c.strokeStyle = "rgba(40,38,34,0.55)"; c.lineWidth = 1;
          for (let d = d0; d < d1; d += 0.5) { path([[ex - 1.05, d], [ex + 1.05, d]], false); c.stroke(); }
          for (let x = ex - 1.05; x <= ex + 1.06; x += 0.35) { path([[x, d0], [x, d1]], false); c.stroke(); }
          const gr = c.createLinearGradient(0, ry, 0, ry + rh);
          gr.addColorStop(0, "rgba(20,18,16,0.05)"); gr.addColorStop(1, "rgba(20,18,16,0.45)");
          c.fillStyle = gr; c.fillRect(rx - 0.4 * pxm, ry, rw + 0.8 * pxm, rh);
          // outboard access doors, sawtoothed
          path(zig(s * 9.4 - 0.9, s * 9.4 + 0.9, dOf(s * 9.4, 0.3), dOf(s * 9.4, 0.42), 2), false); c.stroke();
          path(zig(s * 14.5 - 0.7, s * 14.5 + 0.7, dOf(s * 14.5, 0.25), dOf(s * 14.5, 0.38), 2), false); c.stroke();
        }
      } else {
        c.strokeStyle = "rgba(8,9,11,0.65)"; c.lineWidth = 1.4;
        for (const s of [-1, 1]) {
          // the two bays (four leaves), sawtooth ends drawn past the cut
          const xi = s * BAY_XI, xo = s * BAY_XO;
          path(zig(Math.min(xi, xo), Math.max(xi, xo), BAY_D0, BAY_D1, 4), true); c.stroke();
          path([[s * (BAY_XI + BAY_XO) / 2, BAY_D0], [s * (BAY_XI + BAY_XO) / 2, BAY_D1]], true); c.stroke();
          // main gear doors
          path(zig(s * MAIN_X - 1.0, s * MAIN_X + 1.0, MAIN_D - 2.3, MAIN_D + 2.3, 2), true); c.stroke();
          // weapons-bay / avionics access panels outboard
          path(zig(s * 3.4 - 0.6, s * 3.4 + 0.6, 7.5, 9.2, 2), true); c.stroke();
        }
        path(zig(-0.55, 0.55, NOSE_D - 1.6, NOSE_D + 1.4, 1), true); c.stroke();     // nose gear doors
      }
      c.restore();
    }
  }

  // ---- a seated crewman in a flight suit and an HGU-55 helmet (at x, his feet on the floor y,
  // the seat back at z; the seat he sits on is 0.35 over that floor, his eye 1.1) ----
  function crewman(parts, x, y, z) {
    const THREE = window.THREE;
    function add(g, col) { parts.push(paintG(g, col)); }
    add(xf(new THREE.CylinderGeometry(0.17, 0.2, 0.6, 10), x, y + 0.72, z + 0.12, -0.12), C.suit);           // torso
    add(xf(new THREE.BoxGeometry(0.36, 0.14, 0.46), x, y + 0.42, z + 0.34), C.suit);                         // thighs
    add(xf(new THREE.BoxGeometry(0.3, 0.42, 0.12), x, y + 0.2, z + 0.6), C.suit);                            // shins
    add(xf(new THREE.SphereGeometry(0.1, 10, 8), x, y + 1.1, z + 0.16), C.skinT);                            // face
    add(xf(new THREE.SphereGeometry(0.135, 12, 9, 0, TAU, 0, PI * 0.62), x, y + 1.12, z + 0.13), C.helmet);  // helmet shell
    add(xf(new THREE.BoxGeometry(0.2, 0.06, 0.04), x, y + 1.1, z + 0.26), C.visor);                          // tinted visor
    add(xf(new THREE.BoxGeometry(0.1, 0.07, 0.07), x, y + 1.0, z + 0.26), C.helmet);                         // oxygen mask
    [-1, 1].forEach(function (s) {
      add(rod([x + s * 0.21, y + 0.96, z + 0.12], [x + s * 0.24, y + 0.66, z + 0.3], 0.05, 6), C.suit);       // upper arm
      add(rod([x + s * 0.24, y + 0.66, z + 0.3], [x + s * 0.14, y + 0.6, z + 0.6], 0.045, 6), C.suit);        // forearm to the stick / throttle
    });
  }

  const template = CBZ.unitKit.sliced(templateSteps);
  function* templateSteps() {
    if (TPL) return TPL;
    const THREE = window.THREE;
    if (!THREE || !THREE.BufferGeometry) return null;
    const L = yield* buildLoft();
    yield;
    const G = { centre: L.centre.skin, glass: L.centre.glass, mouth: L.centre.mouth, port: L.port, stbd: L.stbd };
    // ---- control surfaces ----
    G.surf = [];
    const bt = buildSurface(-BT_X, BT_X, "full", L.S);
    G.surf.push({ id: "beaver", side: 0, roll: 0, outer: false, parts: [bt] });
    for (const s of SURF) {
      yield;
      [1, -1].forEach(function (side) {
        const x0 = side > 0 ? s.a : -s.b, x1 = side > 0 ? s.b : -s.a;
        const parts = s.split ? [buildSurface(x0, x1, "upper", L.S), buildSurface(x0, x1, "lower", L.S)] : [buildSurface(x0, x1, "full", L.S)];
        G.surf.push({ id: s.id, side: side, roll: s.roll, outer: !!s.outer, split: !!s.split, parts: parts });
      });
    }
    // ---- the airframe's fittings (vertex-coloured, one draw) ----
    {
      const parts = [], crewParts = [];
      function add(g, col) { parts.push(paintG(g, col)); }
      [-1, 1].forEach(function (s) {
        // blade antennas under the centrebody (the splitter ahead of each
        // inlet lies flat on the skin: it is paint, skinTexture)
        add(xf(new THREE.BoxGeometry(0.03, 0.22, 0.32), s * 1.6, botY(s * 1.6, APEX - 15.5) - 0.11, APEX - 15.5), C.dark);
      });
      // the flight deck: its liner, then the panel, the consoles, the seats
      const D = topY(0, APEX - 6.0) - 1.55;      // the cabin floor
      const deck = function (x, y, z, w, h, d, col, rx) { add(xf(new THREE.BoxGeometry(w, h, d), x, D + y, APEX - z, rx || 0), col); };
      yield;
      G.cabin = mergeG([paintG(buildCabin(L, D), C.dark)]);
      deck(0, 0.82, 3.05, 1.8, 0.13, 0.46, C.dark, 0.42);           // glareshield
      deck(0, .51, 3.19, 1.8, .54, .12, C.dark, .42);
      for (const x of [-.68, -.23, .23, .68]) {
        deck(x, .52, 3.26, .424, .382, .06, C.frame, .42);
        deck(x, .52, 3.31, .36, .28, .022, C.screen, .42);        // dark glass: the pilot's own panel is the live one (city/cockpit.js)
        for (let j = -2; j <= 2; j++)
          deck(x + j * .067, .37, 3.385, .038, .019, .021, C.seat, .42);
      }
      deck(0, 0.24, 4.2, 0.4, 0.3, 1.3, C.dark);                    // centre console
      deck(0, 0.44, 3.78, 0.3, 0.1, 0.34, C.seat, 0.25);            // throttle quadrant
      deck(0, 1.25, 5.12, 0.56, 0.1, 0.64, C.frame, -0.2);          // overhead panel, on the roof behind the panes
      for (const x of [-0.62, 0.62]) {
        yield;
        deck(x, 0.2, 4.45, 0.6, 0.16, 0.62, C.seat);                // ACES II seat pan
        deck(x, 0.66, 4.82, 0.6, 0.94, 0.14, C.seat, -0.14);        // seat back
        deck(x, 1.16, 4.88, 0.34, 0.22, 0.16, C.seat);              // headbox
        // feet on the floor: stood on the seat pan's height he sat 28 cm
        // over the seat, his helmet 8 cm through the pane above him
        crewman(crewParts, x, D, APEX - 4.45);
      }
      /* The four-pane frame: posts and cross frames seated on the skin. Every
         one runs along a line of the loft (a station or a row), so it is laid
         knot to knot along that line and bends where the skin bends. One
         straight bar from end to end cut the corner of the blister: the
         centre post ran 23 cm under the glass at its middle. */
      const F = function (x0, t0, x1, t1, w) {
        const k = [];
        if (x0 === x1) { for (let i = 0; i < TS.length; i++) if (TS[i] >= Math.min(t0, t1) - 1e-6 && TS[i] <= Math.max(t0, t1) + 1e-6) k.push([x0, TS[i]]); }
        else { for (let i = 0; i < L.S.length; i++) if (L.S[i] >= Math.min(x0, x1) - 1e-6 && L.S[i] <= Math.max(x0, x1) + 1e-6) k.push([L.S[i], t0]); }
        for (let i = 1; i < k.length; i++) {
          const p0 = onTop(k[i - 1][0], zOf(k[i - 1][0], k[i - 1][1]), 0.03), p1 = onTop(k[i][0], zOf(k[i][0], k[i][1]), 0.03);
          // a hair long at each end, so two lengths close over the knot between them
          const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e = 0.015 / Math.hypot(d[0], d[1], d[2]);
          add(bar([p0[0] - d[0] * e, p0[1] - d[1] * e, p0[2] - d[2] * e], [p1[0] + d[0] * e, p1[1] + d[1] * e, p1[2] + d[2] * e], w || 0.08, 0.06), C.frame);
        }
      };
      F(0, 0.07, 0, 0.215, 0.09);
      [-1, 1].forEach(function (s) {
        const xc = s * GLASS_XC, xo = s * GLASS_X;
        F(xc, 0.07, xc, 0.215, 0.1); F(xo, 0.095, xo, 0.19, 0.1);
        F(0, 0.07, xc, 0.07); F(0, 0.215, xc, 0.215); F(xc, 0.095, xo, 0.095); F(xc, 0.19, xo, 0.19);
      });
      yield;
      G.parts = mergeG(parts);
      // the two crew are their own mesh: a host empties a parked B-2
      yield;
      G.crew = mergeG(crewParts);
    }
    yield;
    // ---- the gear (own group: it retracts) ----
    // (the open wells are dark sheets that follow the belly, like the insignia:
    // a flat plane under a curved belly hung 26 cm clear of it at its edges)
    {
      const parts = [], holes = [];
      function add(g, col) { parts.push(paintG(g, col)); }
      function wheel(x, z, r, w) {
        add(xf(new THREE.CylinderGeometry(r, r, w, 20), x, r, z, 0, 0, PI / 2), C.tire);
        add(xf(new THREE.CylinderGeometry(r * 0.56, r * 0.56, w + 0.02, 14), x, r, z, 0, 0, PI / 2), C.hub);
      }
      // nose: oleo, drag brace, axle, twin wheels, the two doors either side
      {
        const z = APEX - NOSE_D, yb = botY(0, z);
        add(rod([0, yb, z], [0, 0.45, z], 0.13), C.gear);
        add(rod([0, 0.85, z], [0, yb - 0.1, z - 1.3], 0.06), C.gear);
        add(rod([-0.32, 0.45, z], [0.32, 0.45, z], 0.07), C.gear);
        wheel(-0.36, z, 0.45, 0.3); wheel(0.36, z, 0.45, 0.3);
        [-1, 1].forEach(function (s) { add(xf(new THREE.BoxGeometry(0.05, 0.9, 2.6), s * 0.58, yb - 0.45, z + 0.2), C.belly); });
        holes.push(paintG(patch(0, NOSE_D - 0.1, 1.1, 3.0, true), C.well));
      }
      for (const s of [-1, 1]) {
        yield;
        const x = s * MAIN_X, z = APEX - MAIN_D, yb = botY(x, z);
        add(rod([x, yb, z], [x, 0.9, z], 0.2), C.gear);                         // oleo
        add(rod([x, 1.4, z], [x - s * 0.1, yb - 0.05, z - 1.6], 0.08), C.gear); // drag brace
        add(rod([x, yb - 0.1, z + 0.2], [x + s * 0.9, yb - 0.1, z + 0.2], 0.06), C.gear);
        add(rod([x, 0.62, z - 1.25], [x, 0.62, z + 1.25], 0.15), C.gear);       // bogie beam
        [-1, 1].forEach(function (a) { wheel(x - 0.42, z + a * 0.95, 0.58, 0.36); wheel(x + 0.42, z + a * 0.95, 0.58, 0.36); });
        // the big main door hangs vertical outboard of the leg
        const dg = new THREE.BoxGeometry(0.06, 1.9, 4.2);
        add(xf(dg, x + s * 1.15, yb - 0.97, z), C.belly);
        holes.push(paintG(patch(x, MAIN_D, 1.9, 4.3, true), C.well));
      }
      yield;
      G.gear = mergeG(parts);
      G.wells = mergeG(holes);
    }
    // ---- the bays: inner walls, doors, rotary launchers, bombs ----
    {
      const walls = [];
      G.doors = [];
      for (const s of [-1, 1]) {
        yield;
        const cx = s * (BAY_XI + BAY_XO) / 2;
        walls.push(paintG(buildBay(s, L), C.well));
        G.doors.push(buildDoor(s * BAY_XO, cx));
        G.doors.push(buildDoor(s * BAY_XI, cx));
      }
      yield;
      G.bayWalls = mergeG(walls);
      // the rotary launcher: a beam on the bay axis, two eight-armed spiders
      const rp = [];
      rp.push(paintG(xf(new THREE.CylinderGeometry(0.11, 0.11, BAY_L - 0.4, 10), 0, 0, 0, PI / 2), C.rla));
      [-1, 1].forEach(function (e) {
        const ring = new THREE.CylinderGeometry(RLA_R + 0.06, RLA_R + 0.06, 0.06, 8, 1, true);
        xf(ring, 0, 0, e * (BAY_L / 2 - 0.5), PI / 2, 0, PI / 8);
        rp.push(paintG(ring, C.rla));
        for (let i = 0; i < 8; i++) {
          const a = -PI / 2 + i * PI / 4;
          rp.push(paintG(rod([0, 0, e * 1.2], [Math.cos(a) * (RLA_R - 0.2), Math.sin(a) * (RLA_R - 0.2), e * 1.2], 0.03, 6), C.rla));
        }
      });
      yield;
      G.rla = mergeG(rp);
      yield;
      G.bomb = [buildBomb(true), buildBomb(false)];
    }
    // ---- lights: port red, starboard green (wingtips), white tail ----
    {
      const L2 = [];
      [1, -1].forEach(function (s) {
        const x = s * (HALF - 0.6), z = zOf(x, 0.45);
        L2.push(paintG(xf(new THREE.SphereGeometry(0.11, 8, 6), x, topY(x, z) + 0.05, z), s > 0 ? 0xff3a2e : 0x2fe07a));
      });
      L2.push(paintG(xf(new THREE.SphereGeometry(0.12, 8, 6), 0, topY(0, APEX - 18.5) + 0.06, APEX - 18.5), 0xf2f4ff));
      yield;
      G.lamps = mergeG(L2);
    }
    // ---- a sheet that follows the skin, 15 mm off it: the insignia (upper port /
    // lower starboard wing) and the open gear wells ----
    function patch(xc, dc, w, h, belly) {
      const NX = 6, NZ = 4, P = [], U = [], I = [];
      for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
        const x = xc + (i / NX - 0.5) * w, z = APEX - dc + (0.5 - j / NZ) * h;
        P.push(x, belly ? botY(x, z) - 0.015 : topY(x, z) + 0.015, z);
        // the flag reads hoist-forward on top; mirrored under the belly so it reads from below
        U.push(belly ? i / NX : 1 - i / NX, 1 - j / NZ);
      }
      for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
        const a = i * (NZ + 1) + j, b = a + 1, c = a + NZ + 1, d = c + 1;
        if (belly) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
      g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere();
      return g;
    }
    const xi = 20.0, di = leD(xi) + 0.5 * chord(xi);
    G.insTop = patch(xi, di, 1.8, 1.2, false);
    G.insBot = patch(-xi, di, 1.8, 1.2, true);

    // ---- materials ----
    yield;
    const tex = skinTexture();
    const M = {};
    M.skin = new THREE.MeshPhongMaterial({ color: tex ? 0xffffff : colour(C.skin), map: tex || null, shininess: 14, specular: 0x23272c });
    M.skin2 = M.skin.clone(); M.skin2.side = THREE.DoubleSide;
    M.vc = new THREE.MeshLambertMaterial({ vertexColors: true });
    M.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    // tinted glass, darker than the skin it is set in: the crew are shapes
    // behind it, and the gold glint is the pane itself. (Under 0.9 on purpose:
    // city/cockpit.js's sightline audit takes anything from 0.9 up for a wall.)
    M.glass = new THREE.MeshPhongMaterial({ color: colour(C.glass), specular: 0xc8b070, shininess: 90, transparent: true, opacity: 0.8, depthWrite: false });
    M.mouth = new THREE.MeshBasicMaterial({ color: colour(C.mouth) });
    M.hole = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (const k in M) M[k]._shared = true;
    // and so is every geometry: a host that disposes one airframe (a crash)
    // must not free the buffers of every other B-2 on the page
    (function share(o) {
      if (!o || typeof o !== "object") return;
      if (o.isBufferGeometry) { o._shared = true; return; }
      for (const k in o) share(o[k]);
    })(G);
    TPL = { G: G, M: M };
    return TPL;
  }

  // ---- the low-visibility national insignia --------------------------------------------
  const FLAGM = Object.create(null);
  function flagMat(id, design) {
    if (FLAGM[id] !== undefined) return FLAGM[id];
    const THREE = window.THREE, F = CBZ.flags;
    let m = null;
    try {
      const d = design || (F && F.designFor ? F.designFor(id) : null);
      if (THREE && F && F.paint && d && typeof document !== "undefined") {
        const cv = document.createElement("canvas"); cv.width = 192; cv.height = 128;
        const g = cv.getContext && cv.getContext("2d");
        if (g) {
          F.paint(g, d, 192, 128, { grain: false });
          // low-vis: the design kept as tone only, pulled most of the way into the skin grey
          g.globalCompositeOperation = "saturation"; g.fillStyle = "#808080"; g.fillRect(0, 0, 192, 128);
          g.globalCompositeOperation = "source-over"; g.fillStyle = "rgba(75,81,88,0.62)"; g.fillRect(0, 0, 192, 128);
          const t = new THREE.CanvasTexture(cv);
          if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
          m = new THREE.MeshLambertMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -2 });
          m._shared = true;
        }
      }
    } catch (e) { m = null; }
    return (FLAGM[id] = m);
  }

  // =====================================================================
  //  BUILD: one airframe, every geometry and material shared
  // =====================================================================
  function build(ctx) {
    const TP = template();
    if (!TP) return null;
    const THREE = window.THREE, G = TP.G, M = TP.M;
    const root = new THREE.Group(); root.name = "b2-spirit";
    const lean = new THREE.Group(); lean.name = "b2-lean"; root.add(lean);
    function mesh(geo, mat, parent, shadow, name) {
      if (!geo) return null;
      const m = new THREE.Mesh(geo, mat);
      if (name) m.name = name;
      m.castShadow = shadow !== false; m.receiveShadow = shadow !== false;
      parent.add(m); return m;
    }
    const skins = [];
    skins.push(mesh(G.centre, M.skin, lean, true, "b2-skin"));
    mesh(G.glass, M.glass, lean, false, "b2-glass");
    mesh(G.mouth, M.mouth, lean, false, "b2-mouth");
    mesh(G.parts, M.vc, lean, true, "b2-fittings");
    const crewMesh = mesh(G.crew, M.vc, lean, false, "b2-crew");
    const cabin = mesh(G.cabin, M.vc, lean, false, "b2-cabin");
    // the outer panels hang off the outer notch so a kill can tear one away
    const wings = {};
    [1, -1].forEach(function (s) {
      const z0 = zOf(OUTER_X, 0.5);
      const pv = new THREE.Group(); pv.name = "b2-wing" + (s > 0 ? "P" : "S");
      pv.position.set(s * OUTER_X, CY, z0); lean.add(pv);
      const inner = new THREE.Group(); inner.position.set(-s * OUTER_X, -CY, -z0); pv.add(inner);
      skins.push(mesh(s > 0 ? G.port : G.stbd, M.skin, inner, true, "b2-skin"));
      wings[s] = { pivot: pv, inner: inner };
    });
    // control surfaces: pivot on the hinge line, a flap that rotates about it
    const surfs = [];
    for (let i = 0; i < G.surf.length; i++) {
      const S = G.surf[i];
      const parent = S.outer ? wings[S.side].inner : lean;
      const flaps = [];
      for (let p = 0; p < S.parts.length; p++) {
        const part = S.parts[p];
        const pv = new THREE.Group(); pv.position.copy(part.pos); pv.quaternion.copy(part.quat); parent.add(pv);
        const flap = new THREE.Group(); pv.add(flap);
        skins.push(mesh(part.geo, M.skin, flap, true, "b2-skin"));
        flaps.push({ node: flap, sgn: part.sgn });
      }
      surfs.push({ id: S.id, side: S.side, roll: S.roll, split: S.split, flaps: flaps, d: 0, o: 0 });
    }
    // insignia
    const ins = [mesh(G.insTop, M.vc, wings[1].inner, false, "b2-insignia"), mesh(G.insBot, M.vc, wings[-1].inner, false, "b2-insignia")];
    ins[0].visible = ins[1].visible = false;
    // gear
    const gear = new THREE.Group(); gear.name = "gear"; lean.add(gear);
    mesh(G.gear, M.vc, gear, true, "b2-gear"); mesh(G.wells, M.hole, gear, false, "b2-wells");
    // bays
    const bayWalls = mesh(G.bayWalls, M.vc, lean, false, "b2-bay");
    bayWalls.visible = false;
    const doors = [];
    for (let i = 0; i < G.doors.length; i++) {
      const D = G.doors[i];
      const pv = new THREE.Group(); pv.position.set(D.pos[0], D.pos[1], D.pos[2]); lean.add(pv);
      skins.push(mesh(D.geo, M.skin2, pv, true, "b2-door"));
      doors.push({ node: pv, open: D.open, bay: D.pos[0] > 0 ? 0 : 1 });
    }
    const bays = [];
    [1, -1].forEach(function (s, bi) {
      const cx = s * (BAY_XI + BAY_XO) / 2, ringY = botY(cx, BAY_ZM) + RLA_R + 0.3;
      const rla = new THREE.Group(); rla.name = "b2-rla" + bi;
      rla.position.set(cx, ringY, BAY_ZM); lean.add(rla);
      mesh(G.rla, M.vc, rla, false, "b2-launcher");
      const bombs = [];
      for (let i = 0; i < 8; i++) {
        const a = -PI / 2 + i * PI / 4;
        const b = mesh(G.bomb[bi], M.vc, rla, true, "b2-store");
        b.position.set(Math.cos(a) * RLA_R, Math.sin(a) * RLA_R, 0);
        bombs.push({ mesh: b, slot: i, home: b.position.clone() });
      }
      bays.push({ rla: rla, bombs: bombs, next: 0, rot: 0, open: 0, req: -1e9, hold: 0 });
    });
    // where the four engines breathe out, two to a slot: what burns in there comes out here (city/airbreak.js)
    { const z = zOf(ENG_X, EX_T1 + 0.01); root.userData.exhausts = [1, -1].map(function (k) { return { x: k * ENG_X, y: topY(ENG_X, z) + 0.25, z: z, r: 1.0 }; }); }
    const lamps = mesh(G.lamps, M.glow, lean, false, "b2-lamps");

    const R = {
      group: root, lean: lean, wings: wings, surfs: surfs, gear: gear, doors: doors, bays: bays, bayWalls: bayWalls,
      lamps: lamps, skins: skins, ins: ins, falls: [], veh: null,
      clock: 0, px: 0, py: 0, pz: 0, h0: 0, vx: 0, vz: 0, vy: 0, gam0: 0, gamRate: 0, yawRate: 0, bank: 0, bankRate: 0,
      agl: 0, flying: false, gearK: 1, dead: false, crashed: false, torn: 0, tornT: 0, scorched: false,
      hit: 0, fire: false, smokeT: 0, seeded: false, seed: (ctx && ctx.seed) || 0, groundAt: null,
    };
    const rig = {
      turret: null,
      settle: function () { R.seeded = false; tick(R, true, 0, null); },
      muzzleWorld: function (out, shot) { return muzzle(R, out, shot); },
      fire: function (shot) { fire(R, shot); },
      canFire: function (shot) { return canFire(R, shot); },
      reload: function () { /* a B-2 lands to rearm: the salvo cadence is not a reload */ },
      damage: function (vs, res) { damage(R, vs, res); },
      mark: function (nation, ground, side) { rig.setNation(nation || (side && side.flagId), side && side.flag); },
      setNation: function (id, design) {
        const m = id || design ? flagMat(String(id || "flag"), design) : null;
        for (let i = 0; i < ins.length; i++) { ins[i].material = m || M.vc; ins[i].visible = !!m; }
        return !!m;
      },
      setBay: function (k) { for (let i = 0; i < bays.length; i++) bays[i].open = clamp(+k || 0, 0, 1); pose(R); },
      setGear: function (k) { R.gearK = clamp(+k || 0, 0, 1); pose(R); },
      state: R,
    };
    R.rig = rig;
    root.userData.rig = rig;
    root.userData.aircraftDims = { family: "B-2-stealth", length: LEN, span: HALF * 2, height: HEIGHT, bodyW: 9.2, bodyL: LEN };
    root.userData.bombBay = true;
    // the host's handles (city/playeraircraft.js, cockpit.js): the crew figure
    // a host shows when somebody flies it, and the cockpit view's eye (the
    // pilot's, the left seat)
    if (crewMesh) { crewMesh.userData.crewFigure = true; root.userData.pilot = crewMesh; }
    // ... and the flight deck's liner, which a host hides while the camera
    // sits in that seat: from there it is not in the way of anything (so a
    // sightline audit is told it does not stop the pilot's light)
    if (cabin) { cabin.userData.seeThrough = true; root.userData.cabinShell = cabin; }
    root.userData.cockpitClass = "bomber";
    root.userData.flightDeck = true;
    root.userData.cockpit = { eye: { x: 0.53, y: topY(0, APEX - 6.0) - 1.27 + 0.84, z: APEX - 4.32 } };
    root.userData.crewSeats = [
      { job: "Pilot", x: 0.62, y: topY(0, APEX - 6.0) - 1.27, z: APEX - 4.5, yaw: 0, cushionH: 0.45, floorBelow: 0.28 },
      { job: "Mission Commander", x: -0.62, y: topY(0, APEX - 6.0) - 1.27, z: APEX - 4.5, yaw: 0, cushionH: 0.45, floorBelow: 0.28 },
    ];
    if (ctx && (ctx.nation || ctx.flag)) rig.setNation(ctx.nation || ctx.flagId, ctx.flag);
    tick(R, true, 0, null);
    return { group: root, rig: rig, footW: HALF * 2, footL: LEN, height: HEIGHT };
  }

  // ---- the stores ------------------------------------------------------------------------
  let _w = null, _v = null;
  function V3() { return new window.THREE.Vector3(); }
  function bayOf(shot) { return shot && BAY_OF[shot.wid] != null ? BAY_OF[shot.wid] : 1; }
  function bottomBomb(B) { return B.next < 8 ? B.bombs[B.next] : null; }
  function muzzle(R, out, shot) {
    if (!_w) _w = V3();
    out = out || _w;
    const B = R.bays[bayOf(shot)], b = bottomBomb(B);
    if (b) return b.mesh.getWorldPosition(out);
    return B.rla.getWorldPosition(out);
  }
  // the bay opens for the run, and the bomb waits for the doors and the launcher
  function canFire(R, shot) {
    if (R.dead) return false;
    const bi = bayOf(shot), B = R.bays[bi];
    if (B.next >= 8) return false;
    const veh = R.veh, t = (veh && veh.tgt && !veh.tgt.dead && veh.tgt) || (shot && shot.target);
    // the Mk 84s are not spent on armour while a penetrator is left for it
    if (bi === 1 && t && t.vehicle && R.bays[0].next < 8 && !(veh && veh.you)) return false;
    let want = true;
    if (t && t.pos && !(veh && veh.you) && R.flying) {
      // the doors open ~6 s short of the release point (the fall's lead
      // plus the guided basket), never on the long legs
      const spd = Math.max(80, Math.hypot(R.vx, R.vz));
      const h = R.group.rotation.y;
      const dx = t.pos.x - R.group.position.x, dz = t.pos.z - R.group.position.z, d = Math.hypot(dx, dz);
      const lead = spd * Math.sqrt(2 * Math.max(10, R.agl) / 9.81);
      const off = Math.abs(wrap(Math.atan2(dx, dz) - h));
      want = d - lead < spd * 6 + lead * 0.15 && off < 0.5;
    }
    if (want) B.req = R.clock;
    return B.open > 0.92 && Math.abs(B.rot - (-B.next * PI / 4)) < 0.04;
  }
  function fire(R, shot) {
    const THREE = window.THREE;
    const bi = bayOf(shot), B = R.bays[bi], b = bottomBomb(B);
    B.req = R.clock; B.hold = 3;
    if (!b) return;
    B.next++;
    const scene = R.group.parent;
    if (!scene) { b.mesh.visible = false; return; }
    R.group.updateMatrixWorld(true);
    scene.attach(b.mesh);
    const p = b.mesh.position;
    // it leaves with the aircraft's own velocity (the battle's round does the same),
    // and a guided one is put on the line to the mark
    const f = { b: b, vx: R.vx, vy: R.vy - 2, vz: R.vz, tgt: null, t: 0 };
    const tg = shot && shot.target;
    const w = shot && shot.w;
    if (tg && tg.pos && (!w || w.guided)) {
      const gy = groundAt(R, p.x, p.z);
      const tf = Math.sqrt(2 * Math.max(10, p.y - gy) / 9.81);
      f.vx = (tg.pos.x - p.x) / tf; f.vz = (tg.pos.z - p.z) / tf; f.tgt = tg;
    }
    R.falls.push(f);
    if (!_v) _v = new THREE.Vector3();
  }
  function groundAt(R, x, z) {
    try {
      if (R.groundAt) return +R.groundAt(x, z) || 0;
      if (CBZ.floorAt) return +CBZ.floorAt(x, z) || 0;
    } catch (e) {}
    return 0;
  }
  function stepFalls(R, dt) {
    if (!R.falls.length || !(dt > 0)) return;
    const THREE = window.THREE;
    if (!_v) _v = new THREE.Vector3();
    const n = Math.max(1, Math.ceil(dt / 0.05)), h = dt / n;
    for (let i = R.falls.length - 1; i >= 0; i--) {
      const f = R.falls[i], m = f.b.mesh, p = m.position;
      let gone = false;
      for (let s = 0; s < n && !gone; s++) {
        f.t += h;
        f.vy -= 9.81 * h;
        const hm = f.tgt;
        if (hm && !hm.dead && hm.pos) {
          const g = groundAt(R, p.x, p.z), ht = p.y - g;
          const tl = (f.vy + Math.sqrt(Math.max(0, f.vy * f.vy + 2 * 9.81 * Math.max(0, ht)))) / 9.81;
          if (tl > 0.3) {
            const k = Math.min(1, h * 1.5);
            f.vx += ((hm.pos.x - p.x) / tl - f.vx) * k;
            f.vz += ((hm.pos.z - p.z) / tl - f.vz) * k;
          }
        }
        p.x += f.vx * h; p.y += f.vy * h; p.z += f.vz * h;
        if (p.y <= groundAt(R, p.x, p.z) + 0.5 || f.t > 120) gone = true;
      }
      if (gone) { if (m.parent) m.parent.remove(m); R.falls.splice(i, 1); continue; }
      _v.set(p.x + f.vx, p.y + f.vy, p.z + f.vz);
      m.lookAt(_v);                               // nose along the flight path
    }
  }

  function damage(R, vs, res) {
    if (!res || !res.pen) return;
    if (!R.hit) R.hit = (R.seed + Math.floor(R.clock * 7)) & 1 ? 1 : -1;
    if (res.burning || (vs && vs.burning)) R.fire = true;
  }

  // the parts' poses that do not need time (gear, doors): set from state
  function pose(R) {
    const k = R.gearK;
    R.gear.visible = k > 0.02;
    R.gear.position.y = (1 - k) * 1.3;
    R.gear.scale.y = 0.3 + 0.7 * k;
    for (let i = 0; i < R.doors.length; i++) {
      const D = R.doors[i], o = R.bays[D.bay].open, e = o * o * (3 - 2 * o);
      D.node.rotation.z = D.open * e * 1.5;
    }
    R.bayWalls.visible = R.bays[0].open > 0.01 || R.bays[1].open > 0.01;
    // behind shut doors a launcher and its eight weapons are nine draws and
    // 3,700 triangles nobody can see, on every frame of the cruise
    for (let i = 0; i < R.bays.length; i++) R.bays[i].rla.visible = R.bays[i].open > 0.01;
  }

  function scorch(R) {
    if (R.scorched) return;
    R.scorched = true;
    const M = template().M;
    const a = M.skin.clone(), b = M.skin2.clone();
    a.color.setHex(0x3a3633); b.color.setHex(0x3a3633);
    for (let i = 0; i < R.skins.length; i++) { const s = R.skins[i]; if (s) s.material = s.material === M.skin2 ? b : a; }
  }

  // ---- the rig: every moving part, once per animate (the battle clock) ------------------
  function tick(R, snap, dtRaw, ctx) {
    let dt = dtRaw > 0 ? dtRaw : 0;
    if (ctx && ctx.groundAt) R.groundAt = ctx.groundAt;
    stepFalls(R, Math.min(0.25, dt));
    if (dt > 0.1) dt = 0.1;
    R.clock += dt;
    const g = R.group;
    if (ctx && ctx.dead) R.dead = true;
    const dead = R.dead;
    // motion, read off the airframe's own transform
    const px = g.position.x, py = g.position.y, pz = g.position.z, h = g.rotation.y;
    if (!R.seeded || snap) { R.px = px; R.py = py; R.pz = pz; R.h0 = h; R.seeded = true; }
    if (dt > 0) {
      const k = Math.min(1, dt * 4);
      R.vx += ((px - R.px) / dt - R.vx) * k; R.vz += ((pz - R.pz) / dt - R.vz) * k; R.vy += ((py - R.py) / dt - R.vy) * k;
      R.yawRate += (wrap(h - R.h0) / dt - R.yawRate) * k;
    }
    R.px = px; R.py = py; R.pz = pz; R.h0 = h;
    const spd = Math.hypot(R.vx, R.vz);
    const agl = ctx && isFinite(ctx.agl) ? ctx.agl : py - groundAt(R, px, pz);
    R.agl = agl;
    R.flying = agl > 3 && !R.crashed;
    if (dead && R.flying === false && agl < 8) R.crashed = true;
    const gam = ctx && isFinite(ctx.gamma) ? ctx.gamma : -g.rotation.x;
    if (dt > 0) R.gamRate += ((gam - R.gam0) / dt - R.gamRate) * Math.min(1, dt * 3);
    R.gam0 = gam;
    // ---- bank: the coordinated-turn angle, not the runtime's steer roll -------------
    const kB = snap ? 1 : Math.min(1, dt * 1.5);
    const bank0 = R.bank;
    // The player controller banks the whole aircraft, including its
    // camera. A second bank on the wing would roll the cockpit around
    // the stationary pilot. AI still needs a bank inferred from its path.
    const flown = g.userData.craft?.flightProfile === "spirit";
    if (flown) R.bank = g.rotation.z;
    else if (R.flying && !dead) R.bank += (clamp(-Math.atan(spd * R.yawRate / 9.81), -0.8, 0.8) - R.bank) * kB;
    else R.bank += (0 - R.bank) * kB;
    if (dt > 0) R.bankRate += ((R.bank - bank0) / dt - R.bankRate) * Math.min(1, dt * 4);
    R.lean.rotation.z = R.flying && !dead ? R.bank - g.rotation.z : 0;
    // ---- control surfaces ------------------------------------------------------------
    const rate = 1.05 * dt;                     // ~60 deg/s actuators
    const pitch = R.flying ? clamp(-R.gamRate * 5, -0.35, 0.35) - 0.035 : 0;       // reflex trim in flight
    const roll = R.flying ? clamp(R.bankRate * 1.6, -0.4, 0.4) : 0;
    const yawOpen = R.flying ? clamp(Math.abs(R.yawRate) * 6, 0, 0.6) : 0;
    const brake = R.flying && agl < 400 && spd < 120 ? 0.35 : 0;
    for (let i = 0; i < R.surfs.length; i++) {
      const S = R.surfs[i];
      let want, open = 0;
      if (dead) { want = 0.25 * Math.sin(R.clock * (5 + i) + i); open = S.split ? 0.4 + 0.3 * Math.sin(R.clock * 3 + i) : 0; }
      else if (S.id === "beaver") want = R.flying ? pitch * 0.5 + 0.03 * Math.sin(R.clock * 1.7) * Math.sin(R.clock * 0.37 + 1) : 0;
      else {
        // port (+X) TE goes UP to roll left (bank negative)
        want = pitch + S.side * S.roll * roll;
        if (S.split) open = Math.max(brake, (R.yawRate * S.side > 0 ? yawOpen : 0));
      }
      if (snap) { S.d = want; S.o = open; }
      else { S.d += clamp(want - S.d, -rate, rate); S.o += clamp(open - S.o, -rate, rate); }
      if (S.split) {
        S.flaps[0].node.rotation.x = S.flaps[0].sgn * (S.d - S.o);   // upper half: TE up as it opens
        S.flaps[1].node.rotation.x = S.flaps[1].sgn * (S.d + S.o);   // lower half: TE down
      } else S.flaps[0].node.rotation.x = S.flaps[0].sgn * S.d;
    }
    // ---- gear: up above 25 m, down on the stand and on a slow, low approach ------------
    const gearWant = R.crashed ? 0 : (ctx?.flightGear ?? (agl > 25 || (R.flying && spd > 110) ? 0 : 1));
    if (snap) R.gearK = gearWant; else R.gearK += clamp(gearWant - R.gearK, -dt / 9, dt / 9);
    if (R.crashed) R.gearK = 0;
    // ---- bays: open for the run, hold after the release, then shut; index the launcher --
    for (let i = 0; i < R.bays.length; i++) {
      const B = R.bays[i];
      B.hold = Math.max(0, B.hold - dt);
      const want = !dead && (R.clock - B.req < 1.2 || B.hold > 0) ? 1 : 0;
      if (snap) B.open = want; else B.open += clamp(want - B.open, -dt / 2.2, dt / 2.2);
      const rT = -B.next * PI / 4;
      if (B.next < 8) { if (snap) B.rot = rT; else B.rot += clamp(rT - B.rot, -dt * 1.8, dt * 1.8); }
      B.rla.rotation.z = B.rot;
    }
    pose(R);
    // ---- lights: on at low level, dark in the fight ------------------------------------
    R.lamps.visible = !dead && agl < 60;
    // ---- damage: smoke from a hit nacelle, flame when burning; a kill tears a wing -----
    const veh = R.veh;
    const hpF = veh && veh.vs && veh.vs.maxHp ? veh.vs.hp / veh.vs.maxHp : 1;
    if (dead) {
      scorch(R);
      if (!R.torn) R.torn = R.hit || (R.seed & 1 ? 1 : -1);
      R.tornT += dt;
      const W = R.wings[R.torn];
      if (W && W.pivot.visible) {
        const t = R.tornT, s = R.torn;
        W.pivot.rotation.z = s * Math.min(1.6, t * 1.1);
        W.pivot.rotation.y = s * t * 0.35;
        W.pivot.rotation.x = -t * 0.5;
        W.pivot.position.x = s * (OUTER_X + t * 7);
        W.pivot.position.y = CY - 4.9 * t * t;
        W.pivot.position.z = zOf(OUTER_X, 0.5) - t * 10;
        if (t > 6 || R.crashed) W.pivot.visible = false;
      }
    }
    if (dt > 0 && (R.hit || R.fire || hpF < 0.6 || dead) && CBZ.cityCrashSmoke) {
      R.smokeT -= dt;
      if (R.smokeT <= 0) {
        R.smokeT = R.crashed ? 0.6 : 0.22;
        const side = R.torn || R.hit || 1;
        const x = dead ? side * (OUTER_X - 0.5) : side * ENG_X, z = dead ? zOf(OUTER_X, 0.5) : zOf(ENG_X, 0.9);
        try {
          if (!_w) _w = V3();
          g.updateMatrixWorld(true);
          const p = R.lean.localToWorld(_w.set(x, topY(x, z) + 0.3, z));
          CBZ.cityCrashSmoke(p.x, p.y, p.z, { count: dead ? 2 : 1, scale: (dead ? 1.4 : 0.7) + 0.6 * (1 - hpF), shade: dead || R.fire || hpF < 0.3 ? 0.22 : 0.55, flame: !!(R.fire || dead) });
        } catch (e) {}
      }
    }
  }

  // which bomb a player's attack works on this mark
  function moves(veh, tgt) {
    if (!tgt) return null;
    const pen = veh && veh.wpn ? veh.wpn.find(function (W) { return W.w.id === WID_PEN; }) : null;
    const arm = tgt.vehicle && tgt.def && tgt.def.stats && tgt.def.stats.armour ? (tgt.def.stats.armour.side || 0) : 0;
    if (tgt.vehicle && arm > 10 && (!pen || pen.ammo > 0)) return WID_PEN;
    return WID_MK84;
  }

  CBZ.unitKit.register("b2_spirit", {
    kind: "vehicle",
    domain: "air",
    drive: "jet",
    /* B-2A: 71,700 kg empty, 152,200 kg at max take-off; Mach 0.85 at
       altitude (~250 m/s true at 12 km), service ceiling 15.2 km; it bombs
       from 12 km. A heavy wing turns at ~2.3 deg/s (35-45 deg of bank at
       that speed), which the jet doctrine turns into a 6 km turn circle
       and long racetrack legs: one straight pass per salvo. Unarmoured:
       a few mm of composite and RAM, so a SAM that reaches it goes through. */
    stats: { hp: 800, mass: 152000, speed: 250, accel: 3, turn: 0.04, alt: 12000, length: LEN, width: HALF * 2, height: HEIGHT,
      armour: { front: 3, side: 2, rear: 2, top: 2 }, standoff: 0 },
    crew: [{ seat: "pilot", pos: [0.62, 4.0, APEX - 4.5] }, { seat: "commander", pos: [-0.62, 4.0, APEX - 4.5] }],
    passengers: 0,
    weapons: WEAPONS,
    tactics: {
      role: "strategic-bomber",
      engage: { bombs: 12000 },                 // release height, m
      priorities: ["armour", "launcher", "soft", "men"],
      pass: "single straight-and-level run per salvo, bay shut until the run",
      stealth: true,
      hullDown: false, faceThreat: false, reverseOut: false, screen: null,
    },
    prepare: template.steps,
    build: build,
    animate: function (veh, dt, ctx) {
      const r = veh && veh.rig;
      if (r && r.state) { r.state.veh = veh; tick(r.state, false, dt, ctx); }
    },
    moves: moves,
  });
})();

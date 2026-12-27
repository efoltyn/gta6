/* ============================================================
   warlord/cast.js — MEN DOING THINGS (W.cast)

   The campaign draws every man on the island through one queue (campaign.js
   pushMan: 48 real bodies near the camera, the instanced crowd past them) and
   until this file each of them could do two things: stand, or walk. This is
   the third: a man with an errand. march.js, camp.js, oasis.js, captains.js
   and envoys.js all put their people through here, so there is one walker, one
   way of sitting down and one hammer on the page.

     const a = W.cast.man({ key, s, band, x, z, yaw, group });
     W.cast.go(a, x, z, { pace, yaw, then, done });   walk there, face yaw, do `then`
     W.cast.act(a, "sitEat");                         do it here (gets up / sits down first)
     W.cast.drop(group) / W.cast.gone(a)
     W.cast.say(a, "words")                           over his own head

   AN ACT IS A ROW IN ACTS: which body state it needs (standing, on the ground,
   on one knee, lying), which arm pose runs (the wl* rows below, in the shared
   CBZ.charPoses registry) and what is in his hands. A man changes posture over
   time (a.low, a.roll) and only leaves a posture once he is out of it, so
   nobody slides across the sand sitting down.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const TAU = Math.PI * 2, HALF = Math.PI / 2;
  const clamp = W.clamp;
  const smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const damp = function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  const X = W.cast = {};

  /* ============================================================ THE ARMS
     Signs (character.js): a shoulder's rotation.x is negative going forward
     and up (-1.57 level, -2.9 overhead); +z on the left arm and -z on the
     right open them outward; an elbow bends negative. */
  function arm(ch, dt, r, side, x, y, z, e) {
    const p = ch.parts && ch.parts[side], j = ch.low && ch.low[side];
    if (p) {
      p.rotation.x = damp(p.rotation.x, x, r, dt);
      p.rotation.y = damp(p.rotation.y, y, r, dt);
      p.rotation.z = damp(p.rotation.z, z, r, dt);
    }
    if (j) j.rotation.x = damp(j.rotation.x, e, r, dt);
  }
  function lean(ch, dt, x, r) { if (ch.body) ch.body.rotation.x = damp(ch.body.rotation.x, x, r || 8, dt); }
  function nod(ch, dt, x, r) { if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, x, r || 8, dt); }
  function clock(ch, dt, period) {
    if (ch._wlPh == null) ch._wlPh = Math.random();
    ch._wlT = (ch._wlT == null ? 0 : ch._wlT) + dt;
    return (ch._wlT / period + ch._wlPh) % 1;
  }
  /* where the last beat landed: a mallet blow, a dice throw, a shovel in the
     sand. The one place a pose tells the world something happened. */
  function beat(ch, t, at) {
    const p = ch._wlLast == null ? t : ch._wlLast;
    ch._wlLast = t;
    if (p < at && t >= at) ch._wlBeat = 1;
  }
  const between = function (t, a, b) { return smooth((t - a) / (b - a)); };

  const ROWS = {
    // a bowl held at the breastbone, the other hand going from it to the mouth
    wlEat: function (ch, dt) {
      const t = clock(ch, dt, 3.1);
      const up = between(t, 0.1, 0.24) - between(t, 0.5, 0.66);
      arm(ch, dt, 14, "la", -0.86, -0.5, 0.06, -1.42);
      arm(ch, dt, 14, "ra", -0.72 - 0.62 * up, 0.5 - 0.1 * up, -0.06, -1.3 - 0.92 * up);
      nod(ch, dt, 0.24 - 0.12 * up);
    },
    // a cup on the knee; every few seconds it goes up and the head goes back
    wlDrink: function (ch, dt) {
      const t = clock(ch, dt, 7.5);
      const up = between(t, 0.1, 0.2) - between(t, 0.36, 0.48);
      arm(ch, dt, 11, "ra", -0.62 - 0.86 * up, 0.42 * up, -0.1, -0.95 - 1.12 * up);
      arm(ch, dt, 10, "la", -0.52, 0, 0.16, -0.7);
      nod(ch, dt, 0.1 - 0.42 * up, 7);
    },
    // the fist shakes beside the ear, the hand opens over the cloth
    wlDice: function (ch, dt) {
      const t = clock(ch, dt, 5.2);
      beat(ch, t, 0.36);
      const shake = t < 0.3 ? 1 : 0, thr = between(t, 0.3, 0.37) - between(t, 0.52, 0.68);
      const j = shake ? Math.sin(ch._wlT * 38) * 0.14 : 0;
      arm(ch, dt, shake ? 26 : 16, "ra", -1.0 - 0.35 * shake + 0.12 * thr, 0.2, -0.2 - 0.1 * shake, -1.55 - 0.3 * shake + 1.15 * thr + j);
      arm(ch, dt, 9, "la", -0.6, 0, 0.3, -0.55);
      lean(ch, dt, 0.14 + 0.24 * thr); nod(ch, dt, 0.28);
    },
    // on one knee, the peg in the left hand: slow up, fast down
    wlHammer: function (ch, dt) {
      const t = clock(ch, dt, 0.86);
      beat(ch, t, 0.62);
      const up = between(t, 0.02, 0.44) - between(t, 0.5, 0.62);
      arm(ch, dt, 24, "ra", -0.72 - 1.5 * up, 0.1, -0.16, -0.5 - 0.75 * up);
      arm(ch, dt, 14, "la", -0.86, -0.16, 0.02, -0.34);
      lean(ch, dt, 0.3 - 0.16 * up, 16); nod(ch, dt, 0.3);
    },
    // a rope coming in hand over hand, the weight on the back foot
    wlHaul: function (ch, dt) {
      const t = clock(ch, dt, 1.25) * TAU;
      const l = 0.5 + 0.5 * Math.sin(t), r = 1 - l;
      arm(ch, dt, 16, "la", -1.5 + 0.75 * l, -0.12, 0.05, -0.2 - 1.35 * l);
      arm(ch, dt, 16, "ra", -1.5 + 0.75 * r, 0.12, -0.05, -0.2 - 1.35 * r);
      lean(ch, dt, -0.2 + 0.05 * Math.sin(t * 2));
    },
    // walking a pole upright: the hands climb it as it comes up (ch._wlK 0..1)
    wlRaise: function (ch, dt) {
      const k = ch._wlK || 0, w = Math.sin((ch._wlT = (ch._wlT || 0) + dt) * 3.1) * 0.05;
      arm(ch, dt, 10, "la", -1.15 - 1.25 * k + w, -0.1, 0.06, -0.9 + 0.6 * k);
      arm(ch, dt, 10, "ra", -1.35 - 1.3 * k - w, 0.1, -0.06, -0.7 + 0.45 * k);
      lean(ch, dt, 0.26 - 0.2 * k);
    },
    // both arms round a load
    wlCarry: function (ch, dt) {
      arm(ch, dt, 12, "la", -0.78, -0.42, 0.12, -1.22);
      arm(ch, dt, 12, "ra", -0.78, 0.42, -0.12, -1.22);
      lean(ch, dt, -0.07);
    },
    // a jar on the right shoulder with a hand up to steady it
    wlJar: function (ch, dt) {
      arm(ch, dt, 12, "ra", -2.35, 0.2, -0.36, -1.72);
      nod(ch, dt, 0.05);
    },
    // long strokes down a flank, the left palm flat against the animal
    wlGroom: function (ch, dt) {
      const s = Math.sin(clock(ch, dt, 1.9) * TAU);
      arm(ch, dt, 12, "ra", -1.5 + 0.34 * s, 0.1 + 0.2 * s, -0.12, -0.5 - 0.3 * s);
      arm(ch, dt, 10, "la", -1.42, -0.1, 0.16, -0.28);
      lean(ch, dt, 0.08);
    },
    wlPour: function (ch, dt) {
      const s = Math.sin(clock(ch, dt, 5) * TAU) * 0.05;
      arm(ch, dt, 9, "ra", -1.22 + s, 0.05, -0.1, -0.72);
      arm(ch, dt, 9, "la", -0.98, -0.1, 0.06, -0.86);
      lean(ch, dt, 0.2); nod(ch, dt, 0.24);
    },
    // the whole arm out at the horizon
    wlPoint: function (ch, dt) {
      arm(ch, dt, 9, "ra", -1.52, -0.12, -0.12, -0.06);
      nod(ch, dt, -0.06);
    },
    // a hand flat above the eyes
    wlShade: function (ch, dt) {
      const s = Math.sin(clock(ch, dt, 6) * TAU);
      arm(ch, dt, 9, "ra", -1.72, 0.62, -0.62, -2.02);
      if (ch.neck) ch.neck.rotation.y = damp(ch.neck.rotation.y, s * 0.4, 3, dt);
    },
    // palms at the fire; now and then he rubs them
    wlWarm: function (ch, dt) {
      const t = clock(ch, dt, 9), rub = t > 0.7 ? Math.sin(ch._wlT * 14) * 0.09 : 0;
      arm(ch, dt, 9, "la", -1.02 + rub, -0.22 - (rub ? 0.2 : 0), 0.04, -0.52);
      arm(ch, dt, 9, "ra", -1.02 - rub, 0.22 + (rub ? 0.2 : 0), -0.04, -0.52);
      nod(ch, dt, 0.16);
    },
    // hand over the heart and the head down: how a headman is greeted, and how he answers
    wlBow: function (ch, dt) {
      const t = ch._wlT = (ch._wlT || 0) + dt, b = between(t, 0.1, 0.6) - between(t, 1.3, 1.9);
      arm(ch, dt, 10, "ra", -0.72, 0.85, -0.08, -1.62);
      lean(ch, dt, 0.06 + 0.34 * b); nod(ch, dt, 0.3 * b);
    },
    // on the beat of the song
    wlClap: function (ch, dt) {
      const t = clock(ch, dt, 0.92), c = between(t, 0, 0.16) - between(t, 0.22, 0.6);
      arm(ch, dt, 20, "la", -1.02, -0.1 - 0.5 * c, 0.24 - 0.2 * c, -1.0);
      arm(ch, dt, 20, "ra", -1.02, 0.1 + 0.5 * c, -0.24 + 0.2 * c, -1.0);
      nod(ch, dt, 0.06 + 0.08 * c, 14);
    },
    // shovel: in, lift, over the shoulder
    wlDig: function (ch, dt) {
      const t = clock(ch, dt, 2.1);
      beat(ch, t, 0.24);
      const inn = between(t, 0.04, 0.24) - between(t, 0.4, 0.62), thr = between(t, 0.55, 0.72) - between(t, 0.82, 0.98);
      arm(ch, dt, 15, "la", -0.92 - 0.1 * inn - 0.5 * thr, -0.3 * thr, 0.04, -0.62 + 0.4 * inn);
      arm(ch, dt, 15, "ra", -0.62 - 0.1 * inn - 0.4 * thr, 0.1 - 0.5 * thr, -0.12, -1.0 + 0.5 * inn);
      lean(ch, dt, 0.26 + 0.34 * inn - 0.14 * thr, 11); nod(ch, dt, 0.2);
      if (ch.body) ch.body.rotation.y = damp(ch.body.rotation.y, 0.5 * thr, 10, dt);
    },
    // the reins or a lead rope in one fist, held short
    wlLead: function (ch, dt) { arm(ch, dt, 12, "ra", -0.42, 0, -0.2, -0.95); },
    // both hands out, palms up: a price, a plea, an explanation
    wlPlead: function (ch, dt) {
      const s = Math.sin(clock(ch, dt, 2.6) * TAU) * 0.12;
      arm(ch, dt, 9, "la", -0.82 + s, 0.24, 0.24, -0.92);
      arm(ch, dt, 9, "ra", -0.82 - s, -0.24, -0.24, -0.92);
    },
    // a finger in the air, then stabbed at the ground: a man who is not asking
    wlScold: function (ch, dt) {
      const t = clock(ch, dt, 1.5), d = between(t, 0.2, 0.36) - between(t, 0.55, 0.9);
      arm(ch, dt, 15, "ra", -1.62 + 0.7 * d, 0.1, -0.22, -1.0 + 0.6 * d);
      arm(ch, dt, 9, "la", -0.2, 0, 0.42, -1.15);
      lean(ch, dt, 0.1 + 0.08 * d);
    },
    // hands bound in front
    wlBound: function (ch, dt) {
      arm(ch, dt, 12, "la", -0.52, -0.62, 0.04, -0.72);
      arm(ch, dt, 12, "ra", -0.52, 0.62, -0.04, -0.72);
      nod(ch, dt, 0.34);
    },
    // an arm over the face: walking into blown sand
    wlShield: function (ch, dt) {
      arm(ch, dt, 10, "la", -1.62, -0.72, -0.1, -1.7);
      lean(ch, dt, 0.3); nod(ch, dt, 0.3);
    },
    // a full bowl walked back to the fire, eyes on the rim of it
    wlBowl: function (ch, dt) {
      const s = Math.sin((ch._wlT = (ch._wlT || 0) + dt) * 6) * 0.03;
      arm(ch, dt, 12, "la", -0.92 + s, -0.34, 0.06, -1.12);
      arm(ch, dt, 9, "ra", -0.72, 0.4, -0.1, -1.2);
      nod(ch, dt, 0.24);
    },
    // round and round the pot, and a look at the queue
    wlStir: function (ch, dt) {
      const t = clock(ch, dt, 1.7) * TAU, look = Math.sin(ch._wlT * 0.55) > 0.72 ? 1 : 0;
      arm(ch, dt, 13, "ra", -1.02 + 0.14 * Math.sin(t), 0.16 * Math.cos(t), -0.1, -0.62 - 0.1 * Math.sin(t));
      arm(ch, dt, 9, "la", -0.18, 0, 0.44, -1.2);
      lean(ch, dt, 0.24 - 0.12 * look); nod(ch, dt, 0.3 - 0.3 * look);
    },
    // arms over the head and the back arched: the first thing a man does off the ground
    wlStretch: function (ch, dt) {
      const t = ch._wlT = (ch._wlT || 0) + dt, u = between(t, 0.1, 0.9) - between(t, 1.7, 2.5);
      arm(ch, dt, 8, "la", -0.1 - 2.75 * u, 0, 0.1 + 0.3 * u, -0.2 - 0.5 * u);
      arm(ch, dt, 8, "ra", -0.1 - 2.75 * u, 0, -0.1 - 0.3 * u, -0.2 - 0.5 * u);
      lean(ch, dt, -0.16 * u); nod(ch, dt, -0.3 * u);
    },
    // an open palm across another man's face, once: anger with a wind-up and a follow-through
    wlSlap: function (ch, dt) {
      const t = ch._wlT = (ch._wlT || 0) + dt;
      beat(ch, t, 0.52);
      const back = between(t, 0.05, 0.4) - between(t, 0.42, 0.52), thru = between(t, 0.42, 0.54) - between(t, 0.8, 1.3);
      arm(ch, dt, 24, "ra", -1.25 - 0.1 * thru, 0.9 * thru - 0.5 * back, -0.5 - 0.8 * back + 0.4 * thru, -0.5 - 0.6 * back + 0.35 * thru);
      if (ch.body) ch.body.rotation.y = damp(ch.body.rotation.y, 0.5 * thru - 0.45 * back, 18, dt);
    },
    // and the man who took it: head round, hand to the cheek
    wlStung: function (ch, dt) {
      const t = ch._wlT = (ch._wlT || 0) + dt, h = between(t, 0, 0.08) - between(t, 0.5, 1.4);
      if (ch.neck) ch.neck.rotation.y = damp(ch.neck.rotation.y, 0.8 * h, 22, dt);
      arm(ch, dt, 8, "la", -1.75, -0.2, 0.3, -2.1);
      lean(ch, dt, -0.12 * h); nod(ch, dt, 0.12);
    },
    // sit and stare
    wlRest: function (ch, dt) {
      arm(ch, dt, 9, "la", -0.86, -0.3, 0.06, -0.62);
      arm(ch, dt, 9, "ra", -0.86, 0.3, -0.06, -0.62);
      nod(ch, dt, 0.18);
    },
  };
  // straight up over his head, and the kick comes down through the elbow
  ROWS.wlVolley = function (ch, dt) {
    const t = clock(ch, dt, 1.5); beat(ch, t, 0.3);
    const kick = t > 0.3 && t < 0.52 ? 1 - (t - 0.3) / 0.22 : 0;
    arm(ch, dt, kick > 0.8 ? 40 : 10, "ra", -2.86 + 0.24 * kick, 0.06, -0.12, -0.16 - 0.42 * kick);
    arm(ch, dt, 9, "la", -0.3, 0, 0.22, -0.4);
    lean(ch, dt, -0.06 - 0.05 * kick); nod(ch, dt, -0.26);
  };
  ["wlCarry", "wlJar", "wlLead", "wlBound", "wlShield", "wlBowl", "wlPoint"].forEach(function (k) { ROWS[k].carry = true; });
  if (CBZ.charPoses) for (const k in ROWS) CBZ.charPoses[k] = ROWS[k];

  /* ============================================================ THE THINGS
     In real meters, built once per body that needs one, geometry and material
     shared. `at`: which socket. A `level` thing (a cup, a bowl) keeps its rim
     to the sky whatever the wrist does; the rest ride the hand. */
  const geo = {}, G = function (k, f) { return geo[k] || (geo[k] = f()); };
  const matOf = function (k) { return k.charAt(0) === "=" ? W.props.cloth(k.slice(1)) : W.props.mat(k); };   // "=x": seen from both sides
  function piece(g, geom, key, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(geom, matOf(key));
    m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true; g.add(m); return m;
  }
  const rod = function (k, r, h, n) { return G(k, function () { return new THREE.CylinderGeometry(r, r, h, n || 7); }); };
  const lathe = function (k, pts, n) { return G(k, function () { return new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), n || 12); }); };
  const THINGS = {
    mallet: { at: "r", build: function (g) { piece(g, rod("mh", 0.016, 0.42), "wood", 0, 0, 0.13, HALF); piece(g, rod("mk", 0.055, 0.2, 10), "woodDark", 0, 0, 0.32, 0, 0, HALF); } },
    peg: { at: "l", build: function (g) { piece(g, rod("pg", 0.018, 0.36), "wood", 0, -0.08, 0.04); } },
    cup: { at: "r", level: 1, build: function (g) { piece(g, lathe("cup", [[0.0, -0.045], [0.03, -0.045], [0.04, 0.045], [0.034, 0.045], [0.026, -0.035], [0, -0.035]]), "metal", 0, 0.02, 0.055); } },
    glass: { at: "r", level: 1, build: function (g) { piece(g, lathe("gls", [[0.0, -0.035], [0.02, -0.035], [0.024, 0.04], [0.02, 0.04], [0.017, -0.028], [0, -0.028]]), "dates", 0, 0.02, 0.05); } },
    bowl: { at: "l", level: 1, build: function (g) { piece(g, lathe("bwl", [[0.0, -0.05], [0.045, -0.045], [0.1, 0.025], [0.092, 0.028], [0.04, -0.03], [0, -0.034]], 14), "clay", 0, 0.05, 0.07); piece(g, G("rice", function () { return new THREE.SphereGeometry(0.082, 10, 5, 0, TAU, 0, HALF); }), "dates", 0, 0.055, 0.07).scale.y = 0.3; } },
    skin: { at: "r", level: 1, build: function (g) { piece(g, lathe("skn", [[0, -0.34], [0.09, -0.3], [0.125, -0.2], [0.1, -0.06], [0.03, 0.0], [0.026, 0.05], [0, 0.05]], 10), "hide", 0, 0, 0.03); } },
    jar: { at: "shoulder", build: function (g) { piece(g, lathe("jar", [[0, -0.24], [0.1, -0.23], [0.19, -0.05], [0.17, 0.09], [0.075, 0.19], [0.1, 0.25], [0.075, 0.25], [0.055, 0.2], [0, 0.18]], 14), "clay"); } },
    bucket: { at: "l", level: 1, build: function (g) { piece(g, lathe("bkt", [[0, -0.52], [0.12, -0.52], [0.16, -0.24], [0.148, -0.24], [0.11, -0.5], [0, -0.5]], 12), "hide"); piece(g, G("bail", function () { return new THREE.TorusGeometry(0.15, 0.008, 5, 12, Math.PI); }), "rope", 0, -0.24, 0).scale.y = 1.5; } },
    bundle: { at: "chest", build: function (g) { piece(g, G("bun", function () { const b = new THREE.CylinderGeometry(0.15, 0.15, 0.95, 10); b.rotateZ(HALF); return b; }), "canvas"); piece(g, G("bnr", function () { const b = new THREE.TorusGeometry(0.152, 0.012, 5, 12); b.rotateY(HALF); return b; }), "rope", 0.25); piece(g, geo.bnr, "rope", -0.25); } },
    sack: { at: "chest", build: function (g) { piece(g, G("sck", function () { return W.props && W.props.pillowGeo ? W.props.pillowGeo(0.62, 0.34, 0.4) : new THREE.BoxGeometry(0.62, 0.34, 0.4); }), "burlap"); } },
    pole: { at: "r", build: function (g) { piece(g, rod("pol", 0.03, 2.3, 6), "post", 0, 0, 0.2, HALF); } },
    brush: { at: "r", build: function (g) { piece(g, G("brs", function () { return new THREE.BoxGeometry(0.07, 0.045, 0.16); }), "woodDark", 0, -0.02, 0.05); } },
    shovel: { at: "r", build: function (g) { piece(g, rod("shh", 0.018, 1.15), "wood", 0, 0, 0.26, HALF); piece(g, G("shb", function () { return new THREE.CylinderGeometry(0.12, 0.09, 0.3, 8, 1, false, 0, Math.PI); }), "metalDark", 0, 0.03, 0.94, HALF); } },
    purse: { at: "r", level: 1, build: function (g) { piece(g, lathe("prs", [[0, -0.15], [0.05, -0.145], [0.065, -0.09], [0.025, -0.02], [0.04, 0.012], [0, 0.01]], 9), "leather"); } },
    paper: { at: "r", build: function (g) { piece(g, G("ppr", function () { return new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8); }), "plaster", 0, 0, 0.05, 0, 0, HALF); } },
    ladle: { at: "r", build: function (g) { piece(g, rod("ldh", 0.011, 0.62, 6), "wood", 0, -0.12, 0.2, HALF * 0.55); piece(g, G("ldb", function () { return new THREE.SphereGeometry(0.045, 8, 5, 0, TAU, HALF, HALF); }), "wood", 0, -0.3, 0.44); } },
    rag: { at: "r", build: function (g) { piece(g, rod("rgp", 0.014, 1.5, 6), "post", 0, 0, 0.5, HALF); piece(g, G("rgc", function () { const q = new THREE.PlaneGeometry(0.55, 0.42, 5, 2), p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 11) * 0.05); q.rotateX(HALF); q.translate(0.29, 0, 0); q.computeVertexNormals(); return q; }), "=plaster", 0, 0, 1.02); } },
    rifle: { at: "gun" },
  };
  const spare = {};
  function takeThing(kind) {
    const pool = spare[kind];
    if (pool && pool.length) return pool.pop();
    const T = THINGS[kind];
    if (!T || !T.build) return null;
    const g = new THREE.Group();
    T.build(g); g.userData.kind = kind;
    return g;
  }
  function giveThing(g) {
    if (!g) return;
    if (g.parent) g.parent.remove(g);
    (spare[g.userData.kind] || (spare[g.userData.kind] = [])).push(g);
  }

  /* ============================================================ THE ACTS */
  const ACTS = X.ACTS = {
    stand: { way: 1 }, idle: { way: 1 },
    talk: { pose: "talk" }, listen: { pose: "foldarms" }, hip: { pose: "handHip" }, table: { pose: "table" },
    scold: { pose: "wlScold" }, plead: { pose: "wlPlead" }, bow: { pose: "wlBow" }, clap: { pose: "wlClap" },
    point: { pose: "wlPoint", walk: 1 }, shade: { pose: "wlShade" }, warm: { pose: "wlWarm" },
    haul: { pose: "wlHaul" }, raise: { pose: "wlRaise" }, dig: { pose: "wlDig", has: ["shovel"] },
    groom: { pose: "wlGroom", has: ["brush"] }, pour: { pose: "wlPour", has: ["skin"] },
    carry: { pose: "wlCarry", has: ["bundle"], walk: 1 }, lug: { pose: "wlCarry", has: ["sack"], walk: 1 },
    jar: { pose: "wlJar", has: ["jar"], walk: 1 }, bucket: { has: ["bucket"], walk: 1 },
    lead: { pose: "wlLead", walk: 1 }, bound: { pose: "wlBound", walk: 1 }, shield: { pose: "wlShield", walk: 1 },
    pay: { pose: "wlPour", has: ["purse"] }, rag: { pose: "wlLead", has: ["rag"], walk: 1 },
    bowl: { pose: "wlBowl", has: ["bowl"], walk: 1 }, stir: { pose: "wlStir", has: ["ladle"] },
    stretch: { pose: "wlStretch" }, slap: { pose: "wlSlap" }, stung: { pose: "wlStung" },
    drinkUp: { pose: "wlDrink", has: ["skin"] }, dance: { pose: "dance" },
    guard: { gun: 1, walk: 1 }, volley: { gun: 1, pose: "wlVolley" },
    hammer: { kneel: 1, pose: "wlHammer", has: ["mallet", "peg"] }, tend: { kneel: 1, pose: "tend" },
    kneel: { kneel: 1, pose: "wlBound" }, blow: { kneel: 1, pose: "wlWarm" },
    sit: { sit: 1, pose: "wlRest" }, sitWarm: { sit: 1, pose: "wlWarm" }, sitTalk: { sit: 1, pose: "talk" },
    sitEat: { sit: 1, pose: "wlEat", has: ["bowl"] }, sitDrink: { sit: 1, pose: "wlDrink", has: ["cup"] },
    sitTea: { sit: 1, pose: "wlDrink", has: ["glass"] }, sitDice: { sit: 1, pose: "wlDice" }, sitClap: { sit: 1, pose: "wlClap" },
    sitBound: { sit: 1, pose: "wlBound" }, sitScold: { sit: 1, pose: "wlScold" }, sitPlead: { sit: 1, pose: "wlPlead" },
    lie: { lie: 1 },
  };
  const NONE = {};
  // on the sand itself, or on a mat over it
  const SEAT = { cushion: 0.1, floorBelow: 0, kind: "ground" };

  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
  const _sol = {}, _v = new THREE.Vector3();

  function dropThings(slot) {
    if (slot.things) for (let i = 0; i < slot.things.length; i++) giveThing(slot.things[i]);
    slot.things = null;
    if (slot.gunner) { slot.gunner.armed = false; if (slot.gunner._weaponProp) slot.gunner._weaponProp.visible = false; }
  }
  function hang(slot, A) {
    const ch = slot.char, sk = ch.sockets || {};
    slot.things = [];
    for (let i = 0; A.has && i < A.has.length; i++) {
      const T = THINGS[A.has[i]], g = takeThing(A.has[i]);
      if (!T || !g) continue;
      g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1);
      if (T.at === "r" || T.at === "l") {
        const s = T.at === "r" ? sk.rightHand : sk.leftHand;
        if (!s) { giveThing(g); continue; }
        s.add(g);
        g.scale.setScalar(1 / ((ch.group && ch.group.userData && ch.group.userData.humanScale) || 1));
      } else {
        slot.rig.add(g);
        if (T.at === "shoulder") g.position.set(-0.21, 1.66, 0.02); else g.position.set(0, 1.02, 0.32);
      }
      slot.things.push(g);
    }
  }
  function drawGun(slot, m) {
    const ch = slot.char;
    if (!CBZ.syncActorWeapon || !CBZ.gunHold) return;
    const a = slot.gunner || (slot.gunner = { char: ch, group: slot.rig, pos: slot.rig.position, speed: 0 });
    a.armed = true;
    const wid = m.s && m.s.wid, own = wid && wid !== "fists" ? wid : "ak47";
    a.weapon = own;
    const prop = CBZ.syncActorWeapon(a);
    // a row of his own for the arms means it is not being carried, it is being used
    if (prop && !(ACTS[slot.act] || NONE).pose) { try { CBZ.gunHold.lowReady(ch, prop); } catch (e) {} }
  }

  /* before animChar: what state is this body in */
  X.before = function (slot, m, dt) {
    const ch = slot.char, name = m.act || (m.limp ? "stand" : null), A = ACTS[name] || NONE, a = m.actor;
    if (slot.act !== name) {
      dropThings(slot);
      slot.act = name;
      ch._wlT = 0; ch._wlLast = null; ch._wlPh = m.s ? W.hash01(m.s.id, 3, 77) : 0.3;
      if (name && A.has) hang(slot, A);
    }
    const low = a ? smooth(a.low) : 1, roll = a ? smooth(a.roll) : (A.lie ? 1 : 0);
    ch._wlK = a ? a.k || 0 : 0;
    ch.limp = m.limp ? (slot._limp || (slot._limp = { side: 1, sev: 0.6 })) : null;
    if (ch.limp) { ch.limp.sev = m.limp; ch.limp.side = m.s && (m.s.id & 1) ? 1 : -1; }
    ch.kneelB = 0; ch.sitPose = null; ch.pose = null;
    if (A.sit || A.lie) {
      if (roll > 0.15) {
        ch.sitting = false; ch.seatRef = null; ch.seatBlend = null;
        const id = m.s ? m.s.id : 1;
        ch.lying = ch.lying || { back: W.hash01(id, 1, 91) < 0.4, fold: W.hash01(id, 2, 92) < 0.55, vary: W.hash01(id, 3, 93), phase: W.hash01(id, 4, 94) * TAU };
      } else {
        ch.lying = null; ch.postureSink = null;
        ch.sitting = low > 0.002; ch.seatRef = ch.sitting ? SEAT : null; ch.seatBlend = ch.sitting ? low : null;
        if (low > 0.85 && A.pose) ch.sitPose = A.pose;
      }
    } else {
      ch.lying = null; ch.postureSink = null; ch.sitting = false; ch.seatRef = null; ch.seatBlend = null;
      if (A.kneel) { ch.kneelB = low; ch.pose = low > 0.7 ? A.pose || null : null; }
      else ch.pose = A.pose || null;
      if (A.way && ch.standWay == null) ch.standWay = ["easy", "folded", "hip"][(m.s ? m.s.id : 0) % 3];
    }
  };
  /* after it: the lying body is laid down, and what is in the hands is set level */
  X.after = function (slot, m, dt) {
    const A = ACTS[slot.act] || NONE, ch = slot.char;
    if (A.gun && slot.spd < 2.4) drawGun(slot, m);
    X.hold(slot, m);
    if (slot.things) for (let i = 0; i < slot.things.length; i++) {
      const g = slot.things[i], T = THINGS[g.userData.kind];
      if (!T.level || !g.parent) continue;
      g.parent.updateWorldMatrix(true, false);
      g.parent.getWorldQuaternion(_q).invert();
      const tip = g.userData.kind === "skin" && slot.act === "pour" ? 1.5 : g.userData.kind === "skin" && slot.act === "drinkUp" && ch.neck && ch.neck.rotation.x < -0.12 ? 2.3 : 0;
      _q2.setFromEuler(_e.set(tip, m.yaw, 0, "YXZ"));
      g.quaternion.copy(_q).multiply(_q2);
    }
    if (ch._wlBeat) { ch._wlBeat = 0; if (m.actor && m.actor.onBeat) m.actor.onBeat(m.actor, m); }
  };
  X.hold = function (slot, m) {
    const a = m.actor, A = ACTS[slot.act] || NONE;
    if (!A.lie || !a || !(a.roll > 0)) return;
    const ch = slot.char, g = slot.rig, e = smooth(a.roll), ms = m.ms;
    const L = CBZ.moves && CBZ.moves.seatLegs ? CBZ.moves.seatLegs(ch, SEAT, null, _sol) : null;
    const hipStand = L ? L.hipStand : 0.86, sinkP = L ? L.sink : -0.6;
    const sink = sinkP * (1 - e), yaw = m.yaw - HALF * e, roll = HALF * e, h = (hipStand + sink) * ms;
    const gy = W.desert.renderHeightAt ? W.desert.renderHeightAt(m.x, m.z) : W.desert.heightAt(m.x, m.z);
    const hy = gy + ((hipStand + sinkP) * (1 - e) + (0.24 + (m.lift || 0)) * e) * ms;
    const sr = Math.sin(roll);
    g.position.set(m.x + h * sr * Math.cos(yaw), hy - h * Math.cos(roll), m.z - h * sr * Math.sin(yaw));
    g.rotation.set(0, yaw, roll);
    if (e > 0.02) ch.postureSink = sink;
  };
  X.clear = function (slot) {
    dropThings(slot);
    const ch = slot.char;
    slot.act = null;
    if (!ch) return;
    ch.sitting = false; ch.seatRef = null; ch.seatBlend = null; ch.postureSink = null; ch.lying = null;
    ch.kneelB = 0; ch.pose = null; ch.sitPose = null; ch.limp = null; ch.standWay = null;
    if (ch.body) ch.body.rotation.y = 0;
    if (ch.neck) ch.neck.rotation.y = 0;
  };
  /* your own body, which has no slot: only the arm rows, and sitting down */
  X.beforeYou = function (ch, act, dt) {
    const A = ACTS[act.name] || NONE;
    act.low = clamp((act.low || 0) + (act.up ? -dt / 0.7 : dt / 0.8), 0, 1);
    const low = smooth(act.low);
    ch.pose = null; ch.sitPose = null; ch.kneelB = 0;
    if (A.sit) { ch.sitting = low > 0.002; ch.seatRef = ch.sitting ? SEAT : null; ch.seatBlend = ch.sitting ? low : null; if (low > 0.85) ch.sitPose = A.pose || null; }
    else { ch.sitting = false; ch.seatRef = null; ch.seatBlend = null; if (!act.up) ch.pose = A.pose || null; }
    if (act.up && act.low <= 0) W.campaign.youAct = null;
  };

  /* ============================================================ THE CROWD
     Past the 48 bodies a man is an instance on a baked clip. Four of his
     postures are baked here so a camp a quarter of a mile off is men sitting
     round fires, not a parade. */
  const G4 = CBZ.crowdGPU;
  function settle(ch, n) { for (let i = 0; i < n; i++) CBZ.animChar(ch, 0, 1 / 60); }
  function tidy(ch) { ch.sitting = false; ch.seatRef = null; ch.seatBlend = null; ch.sitPose = null; ch.lying = null; ch.kneelB = 0; ch.pose = null; ch.postureSink = null; ch.group.position.set(0, 0, 0); ch.group.rotation.set(0, 0, 0); }
  if (G4 && G4.addClip) {
    const ground = function (pose) {
      return function (ch, t) {
        ch.sitting = true; ch.seatRef = SEAT; ch.seatBlend = 1; ch.sitPose = pose; ch._wlPh = 0; ch._wlT = 0;
        if (t <= 0) settle(ch, 60);
        if (CBZ.charPoses[pose]) { ch._wlT = t * 3.1; CBZ.charPoses[pose](ch, 0.2); }
      };
    };
    G4.addClip({ id: "wlsit", n: 8, period: 3.1, pose: ground("wlEat") });
    G4.addClip({ id: "wlkneel", n: 8, period: 0.86, pose: function (ch, t) {
      ch.sitting = false; ch.seatRef = null; ch.seatBlend = null; ch.sitPose = null; ch.kneelB = 1; ch.pose = "wlHammer"; ch._wlPh = 0;
      if (t <= 0) settle(ch, 50);
      ch._wlT = t * 0.86; CBZ.charPoses.wlHammer(ch, 0.2);
    } });
    G4.addClip({ id: "wllie", n: 4, period: 4, pose: function (ch, t) {
      ch.kneelB = 0; ch.pose = null; ch.lying = { back: false, fold: true, vary: 0.5, phase: t * TAU };
      if (t <= 0) settle(ch, 60); else CBZ.animChar(ch, 0, 1 / 30);
      // laid out on his own line, feet to what he was facing (X.hold does the same to a real body)
      ch.group.position.set(0, 0.24, 0.86); ch.group.rotation.set(0, -HALF, HALF);
    } });
    G4.addClip({ id: "wlwork", n: 10, period: 1.25, pose: function (ch, t) {
      if (t <= 0) { tidy(ch); settle(ch, 50); }
      ch.pose = "wlHaul"; ch._wlPh = 0; ch._wlT = t * 1.25; CBZ.charPoses.wlHaul(ch, 0.2);
      if (t > 0.88) ch.pose = null;
    } });
  }
  const CL = { id: "idle", ph: 0, rate: 0.25, y: 0 };
  X.clipOf = function (m) {
    const A = ACTS[m.act] || NONE, a = m.actor;
    if ((m.spd || 0) > 0.3 && !(A.sit || A.lie || A.kneel)) return null;       // walking: the campaign's own gait
    const has = function (id) { return G4 && G4.clip && G4.clip(id); };
    CL.ph = m.s ? (m.s.id * 0.37) % 1 : 0; CL.y = 0;
    if (A.lie && a && a.roll > 0.5 && has("wllie")) { CL.id = "wllie"; CL.rate = 0.25; return CL; }
    if ((A.sit || A.lie) && (!a || a.low > 0.5) && has("wlsit")) { CL.id = "wlsit"; CL.rate = 0.32; return CL; }
    if (A.kneel && (!a || a.low > 0.5) && has("wlkneel")) { CL.id = "wlkneel"; CL.rate = 1.16; return CL; }
    if ((m.act === "haul" || m.act === "raise" || m.act === "dig" || m.act === "groom") && has("wlwork")) { CL.id = "wlwork"; CL.rate = 0.8; return CL; }
    if (m.act === "talk" || m.act === "scold" || m.act === "plead") { CL.id = "talk"; CL.rate = 0.4; return CL; }
    return null;
  };

  /* ============================================================ THE ERRANDS */
  const people = X.people = [];
  const PACE = 1.45;
  X.man = function (o) {
    const a = {
      key: o.key, s: o.s, band: o.band || null, group: o.group || "",
      x: o.x, z: o.z, yaw: o.yaw || 0, spd: 0, act: o.act || "stand", next: null, low: 0, roll: 0, k: 0, lift: 0,
      to: null, pace: PACE, then: null, done: null, onBeat: null, mount: null, limp: o.s && o.s.wounded ? 0.5 : 0, t: 0, wait: 0,
      rush: 0,                                   // over ten meters off he jogs it at this

    };
    // someone first seen already sitting is already sitting
    const A = ACTS[a.act] || NONE;
    if (A.sit || A.kneel || A.lie) a.low = 1;
    if (A.lie) a.roll = 1;
    people.push(a);
    return a;
  };
  X.gone = function (a) { const i = people.indexOf(a); if (i >= 0) people.splice(i, 1); a.out = true; };
  X.drop = function (group) { for (let i = people.length - 1; i >= 0; i--) if (people[i].group === group) { people[i].out = true; people.splice(i, 1); } };
  X.of = function (group) { return people.filter(function (a) { return a.group === group; }); };
  X.act = function (a, name) { a.next = name === a.act ? null : name; if (a.to) a.then = name; };
  X.go = function (a, x, z, o) {
    o = o || {};
    a.to = a.to || {}; a.to.x = x; a.to.z = z; a.to.yaw = o.yaw == null ? null : o.yaw; a.to.track = o.track || null; a.to.near = o.near || 0.25;
    a.pace = o.pace || PACE; a.then = o.then || "stand"; a.done = o.done || null; a.walkAs = o.as || null;
    a.next = null;
  };
  // round things: a fire, a tent, a well. Walkers go round them.
  X.round = [];
  X.block = function (group, x, z, r) { X.round.push({ g: group, x: x, z: z, r: r }); };
  X.unblock = function (group) { for (let i = X.round.length - 1; i >= 0; i--) if (X.round[i].g === group) X.round.splice(i, 1); };

  function turn(a, want, rate) {
    let d = want - a.yaw;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    a.yaw += clamp(d, -rate, rate);
    return Math.abs(d);
  }
  function stepMan(a, dt) {
    a.t += dt;
    const A = ACTS[a.act] || NONE;
    if (a.wait > 0) a.wait -= dt;
    const moving = a.to && a.wait <= 0;
    const want = moving ? (a.walkAs && (ACTS[a.walkAs] || NONE).walk ? a.walkAs : null) : a.next;
    /* OUT OF ONE POSTURE BEFORE INTO THE NEXT: up off the bedroll, up off the
       ground, and only then feet. */
    const leaving = moving ? (A.sit || A.kneel || A.lie) : (a.next && (A.sit || A.kneel || A.lie) && !(A.sit && (ACTS[a.next] || NONE).sit) && !(A.sit && (ACTS[a.next] || NONE).lie) && !(A.lie && a.next !== "lie" && a.roll <= 0 && (ACTS[a.next] || NONE).sit));
    if (A.lie && (moving || a.next)) { a.roll = Math.max(0, a.roll - dt / 1.3); if (a.roll > 0) { a.spd = 0; return; } }
    if (leaving) {
      a.low = Math.max(0, a.low - dt / 0.75);
      if (a.low > 0) { a.spd = 0; return; }
    }
    if (moving) {
      if (a.act !== (want || "stand")) a.act = want || "stand";
      const T = a.to;
      if (T.track) { const p = T.track(a); if (p) { T.x = p.x; T.z = p.z; if (p.yaw != null) T.yaw = p.yaw; } }
      let dx = T.x - a.x, dz = T.z - a.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d <= T.near) {
        a.spd = damp(a.spd, 0, 9, dt);
        if (T.yaw == null || turn(a, T.yaw, dt * 5) < 0.12) {
          const f = a.done, th = a.then;
          a.to = null; a.done = null; a.spd = 0; a.act = "stand"; a.next = th && th !== "stand" ? th : null;
          if (f) f(a);
        }
        return;
      }
      dx /= d; dz /= d;
      for (let i = 0; i < X.round.length; i++) {
        const o = X.round[i], ox = a.x - o.x, oz = a.z - o.z, od = Math.sqrt(ox * ox + oz * oz), rr = o.r + 0.5;
        if (od > rr + 1.2 || od < 0.01) continue;
        const gx = T.x - o.x, gz = T.z - o.z;
        if (gx * gx + gz * gz < rr * rr) continue;                             // he is going to it
        if (ox * dx + oz * dz > 0.1) continue;                                 // already past
        const side = (ox * dz - oz * dx) > 0 ? 1 : -1, k = clamp((rr + 1.2 - od) / 1.2, 0, 1);
        const tx = side * oz / od, tz = -side * ox / od;                       // along the rim
        dx = dx * (1 - k) + (tx * dx + tz * dz >= 0 ? tx : -tx) * k + ox / od * k * 0.35;
        dz = dz * (1 - k) + (tx * dx + tz * dz >= 0 ? tz : -tz) * k + oz / od * k * 0.35;
        const L = Math.sqrt(dx * dx + dz * dz) || 1; dx /= L; dz /= L;
      }
      const face = turn(a, Math.atan2(dx, dz), dt * 6.5);
      const v = (a.rush && d > 11 ? Math.max(a.pace, a.rush) : a.pace) * (a.limp ? 0.72 : 1) * (face > 1.1 ? 0.25 : 1) * Math.min(1, d / 0.7 + 0.25);
      a.spd = damp(a.spd, v, 6, dt);
      const s = Math.min(d, a.spd * dt);
      a.x += Math.sin(a.yaw) * s * (face > 0.5 ? 0.4 : 0.15) + dx * s * (face > 0.5 ? 0.6 : 0.85);
      a.z += Math.cos(a.yaw) * s * (face > 0.5 ? 0.4 : 0.15) + dz * s * (face > 0.5 ? 0.6 : 0.85);
      return;
    }
    a.spd = 0;
    if (a.next) { a.act = a.next; a.next = null; }
    const N = ACTS[a.act] || NONE;
    if (a.face != null) turn(a, a.face, dt * 3);
    if (N.sit || N.kneel || N.lie) a.low = Math.min(1, a.low + dt / 0.85); else a.low = 0;
    if (N.lie && a.low >= 1) a.roll = Math.min(1, a.roll + dt / 1.4); else if (!N.lie) a.roll = 0;
  }
  X.step = function (dt) {
    const C = W.campaign, S = W.state, rate = W.clock && W.clock.scale ? Math.max(0, W.clock.scale()) : 1;
    // the errands are world time: a night run fast is men moving fast, in small steps
    let left = Math.min(1.6, dt * rate);
    while (left > 1e-5) { const h = Math.min(0.1, left); left -= h; for (let i = people.length - 1; i >= 0; i--) { const a = people[i]; if (!a) continue; stepMan(a, h); if (a.st) stepWork(a, h); } }
    for (let i = 0; i < people.length; i++) {
      const a = people[i], dx = a.x - S.you.x, dz = a.z - S.you.z;
      if (a.hidden || dx * dx + dz * dz > 1300 * 1300) continue;
      const m = C.put(a.key, a.x, a.z, a.yaw, a.s, a.band, a.spd);
      if (!m) break;
      m.act = a.act === "stand" ? "idle" : a.act; m.actor = a; m.lift = a.lift; m.limp = a.limp; m.mount = a.mount;
    }
  };

  /* ============================================================ THE WORDS
     Over the man's own head, through the one mouth (systems/speech.js). */
  function ground(x, z) { const D = W.desert; return D ? (D.renderHeightAt ? D.renderHeightAt(x, z) : D.heightAt(x, z)) : 0; }
  X.mouth = function (a) {
    return a._mouth || (a._mouth = { get x() { return a.x; }, get z() { return a.z; }, get y() { return ground(a.x, a.z); }, get dead() { return !!a.out; }, name: a.s ? a.s.name : "" });
  };
  X.say = function (a, text, o) {
    if (!a || !text || !CBZ.speech || W.phase() !== "campaign") return false;
    o = o || {};
    const A = ACTS[a.act] || NONE;
    const hy = a.mount ? 3.1 : A.lie ? 0.9 : A.sit ? 1.25 : A.kneel ? 1.35 : 2.05;
    try { return CBZ.speech.say(X.mouth(a), text, { secs: o.secs || clamp(1.4 + text.length * 0.05, 1.9, 4), force: o.force !== false, important: !!o.important, headY: hy, ear: o.ear || 260 }); } catch (e) { return false; }
  };
  /* A CONVERSATION: [[actor, "line", act?], ...], one after another, dropped
     the moment the phase changes or a speaker goes. */
  const talks = [];
  X.talk = function (rows, done) { const t = { rows: rows.slice(), i: 0, wait: 0.2, done: done || null }; talks.push(t); return t; };
  X.hush = function (t) { if (!t) talks.length = 0; else { const i = talks.indexOf(t); if (i >= 0) talks.splice(i, 1); } };
  function stepTalks(dt) {
    for (let k = talks.length - 1; k >= 0; k--) {
      const t = talks[k];
      if ((t.wait -= dt) > 0) continue;
      if (t.i >= t.rows.length) { talks.splice(k, 1); if (t.done) t.done(); continue; }
      const r = t.rows[t.i++];
      if (typeof r === "function") { r(); t.wait = 0.4; continue; }
      if (!r[0] || r[0].out) { t.wait = 0.01; continue; }
      if (r[2]) X.act(r[0], r[2]);
      X.say(r[0], r[1], { important: true });
      t.wait = clamp(1.4 + r[1].length * 0.052, 1.9, 4) + 0.25;
    }
  }

  /* ============================================================ THE NOISES
     A camp is heard before it is seen. Everything here is short, dry and made
     from one second of noise and a few sines, dropped off with distance from
     the EAR (the camera), and rate-limited per name so sixty men are a camp
     and not a machine. */
  const ear = new THREE.Vector3();
  X.hear = function (x, z, R) { CBZ.camera.getWorldPosition(ear); return clamp(1 - Math.hypot(ear.x - x, ear.z - z) / (R || 120), 0, 1); };
  let hiss = null;
  function noise(ac) {
    if (hiss && hiss.sampleRate === ac.sampleRate) return hiss;
    hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return hiss;
  }
  // [kind, at, length, frequency, end frequency, q, level]
  const NOISE = {
    peg: [["n", 0, 0.045, 2300, 1500, 1.6, 0.5], ["s", 0, 0.09, 460, 300, 0, 0.34]],
    drop: [["n", 0, 0.16, 260, 120, 0.8, 0.8], ["n", 0.02, 0.12, 1500, 700, 0.7, 0.16]],
    cloth: [["n", 0, 0.34, 520, 1300, 0.7, 0.3], ["n", 0.22, 0.2, 900, 380, 0.7, 0.34]],
    dig: [["n", 0, 0.16, 1700, 900, 0.9, 0.36], ["n", 0.72, 0.3, 700, 420, 0.8, 0.2]],
    dice: [["n", 0, 0.018, 3300, 3000, 3, 0.4], ["n", 0.07, 0.016, 2900, 2700, 3, 0.34], ["n", 0.13, 0.02, 3500, 3100, 3, 0.26]],
    water: [["n", 0, 0.5, 520, 1100, 1.5, 0.3], ["n", 0.25, 0.4, 900, 480, 2, 0.22]],
    coins: [["s", 0, 0.12, 3150, 3120, 0, 0.12], ["s", 0.06, 0.12, 2650, 2630, 0, 0.12], ["s", 0.13, 0.16, 3520, 3500, 0, 0.1]],
    crackle: [["n", 0, 0.012, 3800, 2600, 1.4, 0.3], ["n", 0.05, 0.008, 5200, 4200, 1.4, 0.18]],
    lit: [["n", 0, 0.6, 240, 900, 0.6, 0.42]],
    slap: [["n", 0, 0.05, 1500, 800, 0.8, 0.8], ["s", 0, 0.05, 220, 140, 0, 0.3]],
    ladle: [["s", 0, 0.1, 1240, 1180, 0, 0.1], ["n", 0, 0.03, 2600, 2000, 2, 0.12]],
    camel: [["v", 0, 0.95, 96, 74, 0, 0.42]],
    horn: [["v", 0, 0.7, 196, 196, 0, 0.5], ["v", 0.72, 1.5, 294, 290, 0, 0.55]],
    wall: [["n", 0, 2.6, 90, 260, 0.6, 0.5]],
  };
  const lastSnd = Object.create(null);
  X.snd = function (name, x, z, o) {
    const R = NOISE[name], ac = CBZ.getAudioCtx && CBZ.getAudioCtx();
    if (!R || !ac || ac.state !== "running" || (W.feel && W.feel.muted && W.feel.muted())) return;
    const far = o && o.R || 110, k = X.hear(x, z, far), v = k * k * (o && o.vol || 1);
    if (v < 0.01 || (lastSnd[name] && ac.currentTime - lastSnd[name] < 0.05)) return;
    lastSnd[name] = ac.currentTime;
    const bus = CBZ.audioSfxBus ? CBZ.audioSfxBus(x, z) : null;
    if (!bus) return;
    const wob = 0.92 + Math.random() * 0.16;
    for (let i = 0; i < R.length; i++) {
      const r = R[i], t = ac.currentTime + r[1] + 0.004, g = ac.createGain(), lv = r[6] * v;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(lv, t + Math.min(0.03, r[2] * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + r[2]);
      g.connect(bus);
      let src;
      if (r[0] === "n") {
        src = ac.createBufferSource(); src.buffer = noise(ac);
        const f = ac.createBiquadFilter(); f.type = "bandpass"; f.Q.value = r[5];
        f.frequency.setValueAtTime(r[3] * wob, t); f.frequency.exponentialRampToValueAtTime(r[4] * wob, t + r[2]);
        src.connect(f); f.connect(g); src.start(t, Math.random() * 0.4); src.stop(t + r[2] + 0.02);
        src.onended = function () { f.disconnect(); g.disconnect(); };
      } else {
        src = ac.createOscillator(); src.type = r[0] === "v" ? "sawtooth" : "sine";
        src.frequency.setValueAtTime(r[3] * wob, t); src.frequency.exponentialRampToValueAtTime(r[4] * wob, t + r[2]);
        if (r[0] === "v") { const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = r[3] * 5; f.Q.value = 3; src.connect(f); f.connect(g); src.onended = function () { f.disconnect(); g.disconnect(); }; }
        else { src.connect(g); src.onended = function () { g.disconnect(); }; }
        src.start(t); src.stop(t + r[2] + 0.02);
      }
    }
  };

  /* ============================================================ A DAY'S WORK
     A man with a list: go there, do that for so long (or until this is true),
     then the next. Tents, wells, graves and caravans are all lists.
       step = { x, z, yaw, as, pace, near, act, secs, until(a), start(a), end(a), tick(a,dt), beat(a) } */
  X.run = function (a, steps, done) { a.q = steps; a.qi = 0; a.qdone = done || null; a.st = null; nextStep(a); };
  X.free = function (a) { a.q = null; a.st = null; a.qdone = null; a.onBeat = null; a.to = null; a.done = null; };
  function nextStep(a) {
    const st = a.q ? a.q[a.qi++] : null;
    a.onBeat = null;
    if (!st) { const f = a.qdone; a.q = null; a.st = null; a.qdone = null; if (f) f(a); return; }
    a.st = st; a.stT = 0; a.on = false;
    if (st.x != null || st.track) {
      X.go(a, st.x == null ? a.x : st.x, st.z == null ? a.z : st.z, { pace: st.pace || a.gait || PACE, yaw: st.yaw, as: st.as, near: st.near, track: st.track, then: st.act || "stand",
        done: function () { if (a.st === st) { a.on = true; if (st.start) st.start(a); } } });
    } else { X.act(a, st.act || "stand"); a.on = true; if (st.start) st.start(a); }
  }
  function stepWork(a, dt) {
    const st = a.st;
    if (!st || !a.on) return;
    // the clock of a job starts when he is down on his knee, not while he is getting there
    if (a.act === (st.act || "stand") || !st.act) a.stT += dt;
    a.onBeat = st.beat || null;
    if (st.tick) st.tick(a, dt);
    if (a.st !== st || a.stT < (st.secs || 0) || (st.until && !st.until(a))) return;
    if (st.end) st.end(a);
    if (a.st === st) nextStep(a);
  }

  /* ============================================================ MODULE */
  W.module("cast", Object.assign(X, {
    needs: ["campaign"],
    boot: function (ctx) {
      W.campaign.extras.unshift(X.step);
      ctx.micro.onFrame(function (dt) { if (W.phase() === "campaign") stepTalks(Math.min(0.1, dt)); else talks.length = 0; }, { order: 7, id: "warlord-cast" });
      const wipe = function () { people.length = 0; X.round.length = 0; talks.length = 0; };
      W.on("newgame", wipe);
      X.wipe = wipe;
    },
  }));
})();

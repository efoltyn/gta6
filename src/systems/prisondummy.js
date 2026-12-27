/* ============================================================
   systems/prisondummy.js: A MAN ASLEEP IN YOUR BUNK WHO IS NOT YOU.

   The night count is an officer walking the tier with a torch, looking into
   each cell for a second and a third for a shape in the bed. So you leave
   him one. He kneels at his own bunk and builds it: the pillow and his spare
   clothes pushed down the bed into hips and knees, the blanket pulled up over
   the lot. With a bar of soap and some of the grit out of the wall he models
   a head as well, and lays it on the pillow with its face to the wall.

   WHO IT FOOLS is the man looking (systems/prisonschedule.js asks at the
   bars, CBZ.prisonDummy.look). A blanket pulled over nothing has no head on
   the pillow and passes a man who is not really looking. A head passes nearly
   anybody at night. Nothing passes the count at five in the morning, when
   every man is told to stand up, or a second look because the first one
   bothered him. When it goes wrong the head comes off in his hand.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g = CBZ.game;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
  const pcell = () => (CBZ.cellblock && CBZ.cellblock.playerCell) || null;
  const hash = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5);
  const S = { made: 0, head: false, headT: 0, burnt: false, looks: 0, fall: -1 };
  let G = null, body = null, head = null, rest = null, bunk = null;

  /* THE SHAPE. In the bed's frame: u across (+ the room side), v toward the
     pillow, y up from the mattress. A man on his side, knees drawn up. */
  const PARTS = [   // u, v, half across, half along, height
    [-0.06, 0.60, 0.22, 0.17, 0.235], [-0.03, 0.36, 0.20, 0.20, 0.215], [-0.05, 0.06, 0.21, 0.19, 0.245],
    [0.10, -0.18, 0.17, 0.26, 0.175], [0.19, -0.36, 0.14, 0.15, 0.165], [0.07, -0.62, 0.12, 0.28, 0.125], [-0.04, -0.88, 0.11, 0.12, 0.150],
  ];
  const NU = 30, NV = 46, WC = 1.40, V0 = -1.24, V1 = 0.80;
  function hump(u, v) {
    let h = 0.05;
    for (const p of PARTS) {
      const a = (u - p[0]) / (p[2] * 1.35), b = (v - p[1]) / (p[3] * 1.3), q = 1 - a * a - b * b;
      if (q > 0) { const k = p[4] * Math.pow(q, 0.42); h = h > k ? h + 0.12 * Math.max(0, k - h + 0.05) : k; }
    }
    return h;
  }
  function draw(k) {
    if (!body) return;
    const pos = body.geometry.attributes.position;
    let n = 0;
    for (let r = 0; r < NV; r++) for (let c = 0; c < NU; c++) {
      const s = -WC / 2 + WC * c / (NU - 1), v = V0 + (V1 - V0) * r / (NV - 1), HW = 0.50;
      const fold = (hash(c * 0.7, r * 0.31, 701) - 0.5) * 0.012 + Math.sin(v * 13 + s * 6) * 0.006;
      const top = 0.052 + (hump(clamp(s, -HW, HW), v) - 0.05) * k + fold;
      let x = s, y = top;
      const over = Math.abs(s) - HW;
      if (over > 0) { x = Math.sign(s) * (HW + 0.02 + 0.012 * Math.sin(v * 17)); y = top - over; }
      if (v < -1.17) y -= (-1.17 - v) * 2.2;
      pos.setXYZ(n++, x, y, v);
    }
    pos.needsUpdate = true; body.geometry.computeVertexNormals();
  }
  function build() {
    G = body = head = null;
    const c = pcell(); if (!c || !c.bunk) return;
    bunk = c.bunk;
    G = new THREE.Group(); G.userData.dynamic = true;
    const lat = c.dz !== 0 ? 1 : c.dx;
    // u = +room side, v = toward the pillow, which is -z on this bunk
    G.position.set(bunk.x, bunk.top, bunk.z); G.scale.set(lat, 1, -1);
    const geo = new THREE.BufferGeometry(), idx = [];
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(NU * NV * 3), 3));
    for (let r = 0; r < NV - 1; r++) for (let q = 0; q < NU - 1; q++) { const a = r * NU + q, b = a + 1, d = a + NU; idx.push(a, d, b, b, d, d + 1); }
    geo.setIndex(idx);
    const m = CBZ.cmat((bunk.cover && bunk.cover.color) || 0xa8442f).clone(); m.side = THREE.DoubleSide;
    body = new THREE.Mesh(geo, m); body.receiveShadow = true; body.castShadow = false; body.userData.dynamic = true; G.add(body);
    draw(0);
    G.visible = false;
    (CBZ.prisonRoot || CBZ.scene).add(G);
  }
  // a head the size and shape of yours, in soap: no eyes in it, and hair off the barber's floor
  function makeHead() {
    if (head) return head;
    const ch = CBZ.playerChar, soap = new THREE.MeshLambertMaterial({ color: 0xc4ad92 }), hair = CBZ.cmat(0x2c2420);
    head = new THREE.Group(); head.userData.dynamic = true;
    const src = ch && ch.head;
    if (src && src.geometry) {
      src.updateWorldMatrix(true, false);
      const sc = V3().setFromMatrixScale(src.matrixWorld);
      const m = new THREE.Mesh(src.geometry, soap); m.scale.copy(sc); m.userData.dynamic = true;
      src.geometry.computeBoundingBox(); const b = src.geometry.boundingBox;
      m.position.set(-(b.min.x + b.max.x) / 2 * sc.x, -(b.min.y * 0.35 + b.max.y * 0.65) * sc.y, -(b.min.z + b.max.z) / 2 * sc.z);
      head.add(m);
      const r = (b.max.x - b.min.x) * 0.5 * sc.x * 1.09, cap = new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.46);
      const p = cap.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.96 + 0.08 * hash(p.getX(i) * 90, p.getZ(i) * 90, 703); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
      cap.computeVertexNormals();
      const h = new THREE.Mesh(cap, hair); h.userData.dynamic = true; h.position.set(0, r * 0.12, -r * 0.18); h.rotation.x = -0.34; h.scale.z = 1.16; head.add(h);
    } else {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), soap); m.scale.set(0.86, 1.1, 1); head.add(m);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.099, 16, 8, 0, 6.3, 0, 1.5), hair); h.scale.set(0.9, 1.1, 1.05); h.rotation.x = -0.3; head.add(h);
    }
    (CBZ.prisonRoot || CBZ.scene).add(head);
    // on its side on the pillow, face to the wall
    const c = pcell(), lat = c.dz !== 0 ? 1 : c.dx;
    rest = { p: V3(bunk.x - lat * 0.03, bunk.top + 0.215, bunk.z - 0.99), e: new THREE.Euler(-Math.PI / 2 + 0.12, 0, 0, "YXZ") };
    const e = rest.e; e.set(0, 0, 0);
    // up the skull = toward the pillow's end (-z); the face (+z of the rig) = the wall side (-lat)
    const M = new THREE.Matrix4(), up = V3(0, 0.12, -1).normalize(), fw = V3(-lat, 0.28, 0).normalize(), rt = V3().crossVectors(up, fw).normalize(); fw.crossVectors(rt, up).normalize();
    M.makeBasis(rt, up, fw); rest.q = new THREE.Quaternion().setFromRotationMatrix(M);
    return head;
  }
  function placeHead(k) {
    if (!head) return;
    head.visible = S.head || k > 0;
    head.position.copy(rest.p); head.quaternion.copy(rest.q); head.scale.setScalar(0.35 + 0.65 * clamp(k, 0, 1));
  }

  const D = CBZ.prisonDummy = {
    set: function () { return S.made >= 1 && !S.burnt; },
    quality: function () { return S.made < 1 || S.burnt ? 0 : S.head ? 0.86 : 0.47; },
  };
  /* An officer at the bars. Returns null (nothing in the bed), "asleep" (he
     takes it for you) or "dummy" (he does not). */
  D.look = function (gd, kind) {
    if (!D.set()) return null;
    const th = CBZ.stash && CBZ.stash.thoroughness ? CBZ.stash.thoroughness(gd) : 0.4;
    const SC = CBZ.prisonSchedule, dark = !!(SC && SC.is && SC.is("blackout"));
    // at the morning count every man is told to stand up, and a dummy does not;
    // the count at nine is taken with the lights still on
    const hard = kind === "wake" ? 1 : th * (dark ? 0.86 : 1) + (kind === "secure" ? 0.2 : 0) + 0.07 * S.looks + (SC && SC.searching && SC.searching() ? 0.3 : 0);
    S.looks++;
    S.last = { hard: +hard.toFixed(2), q: D.quality() };
    if (hard <= D.quality()) return "asleep";
    D.found(gd, true);
    return "dummy";
  };
  D.found = function (gd, said) {
    if (!D.set()) return;
    S.burnt = true;
    if (S.head) S.fall = 0;
    if (!said && gd && CBZ.prisonSay) { try { CBZ.prisonSay(gd, "That's a dummy!", { force: true, secs: 2 }); } catch (e) {} }
    if (CBZ.reportCrime) { try { CBZ.reportCrime(45, { type: "escape" }); } catch (e) {} }
    if (CBZ.addHeat) CBZ.addHeat(30);
  };
  // the head goes over the edge of the bunk, hits the concrete and rolls
  function fallTick(dt) {
    if (S.fall < 0 || !head) return;
    S.fall += dt;
    const t = S.fall, c = pcell(), lat = c.dz !== 0 ? 1 : c.dx, roll = 0.42, edge = clamp(t / roll, 0, 1), fl = bunk.floor || 0, r = 0.10;
    const drop = rest.p.y - fl - r, T = Math.sqrt(2 * drop / 9.8), u = clamp((t - roll) / T, 0, 1), after = Math.max(0, t - roll - T);
    const x = rest.p.x + lat * (0.52 * ease(edge) + 0.32 * u + 0.45 * (1 - Math.exp(-after * 2.2)));
    const bounce = after < 0.24 ? Math.sin(after / 0.24 * Math.PI) * 0.05 : 0;
    head.position.set(x, rest.p.y - drop * u * u + bounce, rest.p.z + 0.12 * (1 - Math.exp(-after * 2)));
    head.quaternion.copy(rest.q); head.rotateOnWorldAxis(V3(0, 0, 1), -lat * (0.9 * edge + 2.2 * u + 3.0 * (1 - Math.exp(-after * 2.2))));
    if (after > 0 && !S.hit) { S.hit = true; if (CBZ.worldSfx) CBZ.worldSfx("thud", x, rest.p.z, { y: fl, ref: 3, volume: 0.35, gap: 0.2 }); }
    if (after > 2.5) S.fall = -1;
  }

  function job() {
    const c = pcell(), lat = c.dz !== 0 ? 1 : c.dx, W = CBZ.prisonWork, E = CBZ.econ;
    const soap = !!(E && E.hasItem && E.hasItem("Soap")), T1 = 4.2, T2 = soap ? 3.6 : 0, k0 = S.made;
    let n = -1;
    const X = bunk.x + lat * (bunk.latOut + 0.44);
    return {
      id: "dummy", face: Math.atan2(-lat, 0), posture: "kneel", at: { x: X, z: bunk.z - 0.30 },
      tick: function (dt, j, H) {
        const t = j.pht;
        H.r.on = H.l.on = true; H.r.kind = H.l.kind = "palm";
        if (t < T1 && k0 < 1) {
          // push it into a man, working down the bed and back up
          const u = t / T1, w = Math.sin(t * 5.2), along = 0.40 - 0.62 * Math.sin(u * Math.PI);
          S.made = Math.min(0.99, u); G.visible = true; draw(ease(u));
          for (const q of [1, -1]) {
            const hh = q > 0 ? H.r : H.l, v = along + q * 0.16 * -1, un = 0.18 + 0.05 * w * q;
            hh.p.set(bunk.x + lat * un, bunk.top + 0.052 + (hump(un, v) - 0.05) * ease(u) + 0.012 + 0.03 * Math.max(0, -w * q), bunk.z - v);
            hh.n.set(lat * 0.25, 1, 0).normalize(); hh.along.set(-lat, 0, -0.1 * q);
          }
          H.lean = 0.42 + 0.05 * w; H.twist = 0.05 * w - (along - 0.1) * 0.25;
          const k = Math.floor(t / 0.6); if (k !== n) { n = k; if (CBZ.worldSfx) CBZ.worldSfx("cloth", bunk.x, bunk.z, { y: bunk.top, ref: 1.6, volume: 0.26, gap: 0.2 }); }
          return false;
        }
        if (S.made < 1) { S.made = 1; draw(1); }
        if (!soap) return true;
        // the head, between his two hands, turned and turned until it is one
        makeHead();
        const a = t - (k0 < 1 ? T1 : 0), u = a / T2, laying = ease((u - 0.72) / 0.22), px = X - lat * 0.30, py = 0.86, pz = bunk.z - 0.36;
        S.headT = u; head.visible = true;
        head.scale.setScalar(0.35 + 0.65 * ease(u / 0.55));
        const sp = a * 2.6;
        head.quaternion.setFromEuler(new THREE.Euler(0.2 * Math.sin(a * 2), sp * (1 - laying), 0)); head.quaternion.slerp(rest.q, laying);
        head.position.set(px + (rest.p.x - px) * laying, py + (rest.p.y + 0.02 - py) * laying + 0.10 * Math.sin(laying * Math.PI), pz + (rest.p.z - pz) * laying);
        const r = 0.10 * head.scale.x + 0.004;
        for (const q of [1, -1]) {
          const hh = q > 0 ? H.r : H.l, th = Math.sin(a * 7 + q) * 0.35 * (1 - laying);
          hh.stiff = 34; const side = -q;                                  // his right hand is on the -z side facing the wall-side bunk
          hh.p.set(head.position.x + lat * r * 0.45, head.position.y + Math.sin(th) * r, head.position.z + side * lat * r * Math.cos(th));
          hh.n.set(0.2 * lat, Math.sin(th), side * lat).normalize(); hh.along.set(-lat * 0.7, 0.7, 0);
        }
        H.lean = 0.10 + 0.44 * laying; H.twist = 0.02 * Math.sin(a * 7) - 0.28 * laying * lat;
        if (u < 1) return false;
        S.head = true; placeHead(1);
        if (E.takeItem) E.takeItem("Soap");
        if (W._S) W._S.pocket = Math.max(0, W._S.pocket - 0.1);
        return true;
      },
      onEnd: function (done) {
        if (!done && S.made < 1) { S.made = 0; G.visible = false; }
        if (!S.head && head) head.visible = false;
      },
    };
  }
  function clear() { S.made = 0; S.head = false; S.burnt = false; S.looks = 0; S.fall = -1; S.hit = false; if (G) G.visible = false; if (head) head.visible = false; }
  D.clear = clear;
  D._force = function (withHead) { S.made = 1; if (G) { G.visible = true; draw(1); } if (withHead) { makeHead(); S.head = true; placeHead(1); } };
  let mode = "";
  CBZ.prisonDummyGo = function () {
    const W = CBZ.prisonWork; if (!W || W.busy() || !G) return;
    if (mode === "make") W.start(job());
    else if (mode === "clear") {
      if (S.head && !S.burnt && CBZ.econ) CBZ.econ.addItem("Soap", 1);
      clear(); if (CBZ.sfx) CBZ.sfx("cloth", { volume: 0.5 });
    }
  };
  function prompts() {
    mode = "";
    const W = CBZ.prisonWork, p = CBZ.player, c = pcell();
    if (!G || !W || W.busy() || !W.free() || !CBZ.prisonPrompt || !c || CBZ.crawling || (p.pos.y || 0) > 1.2) return;
    const lat = c.dz !== 0 ? 1 : c.dx, dx = p.pos.x - (bunk.x + lat * (bunk.latOut + 0.44)), dz = p.pos.z - (bunk.z - 0.42), d = dx * dx + dz * dz;
    if (d > 0.62) return;
    const soap = CBZ.econ && CBZ.econ.hasItem && CBZ.econ.hasItem("Soap");
    if (S.made < 1 || (soap && !S.head && !S.burnt)) mode = "make"; else mode = "clear";
    // under whatever the bed itself offers; its own key
    CBZ.prisonPrompt("bed-dummy", "@prisonDummyGo", mode === "clear" ? "Pull it apart" : S.made >= 1 ? "Make a head" : "Make a dummy",
      { at: { x: bunk.x + lat * 0.3, y: bunk.top + 0.38, z: bunk.z - 0.42 }, d2: d * 0.8 + 0.02, key: "g", bind: true, group: "bed-dummy", noReach: true });
  }
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push({ id: "bed-dummy", act: "@prisonDummyGo", was: "(none)", now: "Make a dummy, over the bunk" });

  D.audit = function () { return { made: +S.made.toFixed(2), head: S.head, burnt: S.burnt, looks: S.looks, q: D.quality(), last: S.last || null, fall: S.fall }; };
  let poll = null;
  CBZ.onUpdate(41.67, function (dt) {
    if (!g || g.mode !== "escape") return;
    if (!poll && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) poll = CBZ.jailBoost.newRunWatcher(0.5);
    if (poll && poll()) clear();
    if (g.state !== "playing" || g.role === "cop") return;
    dt = Math.min(0.1, dt || 0);
    fallTick(dt); prompts();
    // you cannot lie down on him: getting into the bed clears it
    const M = CBZ.moves;
    if (S.made > 0 && M && M.posture && M.posture(CBZ.player) === "lie") { const p = CBZ.player.pos; if (bunk && Math.hypot(p.x - bunk.x, p.z - bunk.z) < 1.4 && (p.y || 0) < 1.2) clear(); }
  });
  if (CBZ.definePrison) CBZ.definePrison("systems/prisondummy.js", build);
})();

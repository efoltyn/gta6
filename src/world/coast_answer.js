/* ============================================================
   src/world/coast_answer.js: what a coast town does about a shark.

   world/coast_people.js knows what the people on the sand saw. This is what
   the town makes of it, one step at a time, and only of what was SEEN:

     a fin reported          flags up, everybody whistled in, then a slow return
     an attack with witnesses the beach is shut, boards out, people go home
     that, and time           a harbor boat with a rifle comes to where it was
     a second one             baited drum lines, a drone, a net round the swimming
     a third, or a boat sunk  a fishing crew with harpoons and barrels

   Everything here can be seen coming and got round: rounds and irons fly and
   the water stops them, a hook is a hook under a float, a net has an edge,
   and a boat only knows what it, the drone, the tower or a dragged barrel can
   see. The town keeps what it learned in localStorage for the next run.

   Shark Sim only (CBZ.beachDay). Look: CBZ.coastAnswerAudit().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, BD = CBZ && CBZ.beachDay;
  if (!CBZ || !THREE || !BD) return;
  const KEY = "CBZ_SHARK_TOWN_V1";
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const wrap = function (a) { while (a > Math.PI) a -= 6.283185307; while (a < -Math.PI) a += 6.283185307; return a; };
  const rnd = Math.random;
  const SH = BD.shark;
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3(), _c = new THREE.Color();
  function sfxAt(n, x, z, v) { if (CBZ.sfxAt) { try { CBZ.sfxAt(n, x, z, { volume: v }); } catch (e) {} } }
  function splash(x, z, m, v) { if (CBZ.waterHit) { try { CBZ.waterHit(x, BD.seaY(x, z), z, { kind: "drop", mass: m, speed: v }); } catch (e) {} } }
  function hash(a, b) { return CBZ.hash01 ? CBZ.hash01(a, b, 77) : 0.5; }

  const W = {};                                              // this run
  let town = null;                                           // what the last ones left behind
  function readTown() { try { return JSON.parse(localStorage.getItem(KEY) || "null") || null; } catch (e) { return null; } }
  CBZ.sharkTown = function () { return town; };

  // ============================================================
  //  THE FLAGS. Two on one halyard; somebody has to go and haul them.
  // ============================================================
  const COL = { green: 0x2f8f4a, yellow: 0xe2b21a, purple: 0x5a2a94, red: 0xc0221c };
  const FLY = { green: ["green", null], yellow: ["yellow", "purple"], purple: ["red", "purple"], red: ["red", "red"] };
  let flagM = [], G = null, signIM = null, signMat = null, floatIM = null, baitIM = null, barrelIM = null, tracerIM = null, ironIM = null, netL = null, drone = null, stand = null, paper = null;
  const NX = 9, NY = 4, FWD = 1.25, FHT = 0.78;
  function makeFlag() {
    const g = new THREE.PlaneGeometry(FWD, FHT, NX, NY), n = g.attributes.position.count;
    g.translate(FWD / 2, 0, 0);
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    const m = new THREE.Mesh(g, W.flagMat || (W.flagMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    m.frustumCulled = false; m.userData.dynamic = true; m.name = "beachFlag";
    m.userData.rest = Float32Array.from(g.attributes.position.array); m.userData.col = null; m.userData.up = 1;
    return m;
  }
  function dye(m, name) {
    m.userData.col = name; m.visible = !!name; if (!name) return;
    _c.setHex(COL[name]); const c = m.geometry.attributes.color;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, _c.r, _c.g, _c.b);
    c.needsUpdate = true;
  }
  function flagTick(dt) {
    const S = CBZ.sharkSeaScene, P = S && S.tower && S.tower.pole; if (!P || !flagM.length) return;
    const want = FLY[BD.flag], wrong = want[0] !== flagM[0].userData.col || want[1] !== flagM[1].userData.col;
    if (wrong || W.hoist < 1) {
      if (!W.flagJob) W.flagJob = { x: P.x - P.sx * 0.42, z: P.z - P.sz * 0.42, lx: P.x, lz: P.z, run: BD.flag === "purple" || BD.flag === "red" };
      BD.flagJob = W.flagJob;
      const b = W.flagJob.at, there = b && !b.dead && Math.hypot(b.pos.x - W.flagJob.x, b.pos.z - W.flagJob.z) < 0.9;
      if (there) {
        W.haul = (W.haul || 0) + dt * 5.2;
        const pull = Math.max(0, Math.sin(W.haul)) * dt * 0.62;     // hand over hand
        if (wrong) { W.hoist = Math.max(0, W.hoist - pull); if (W.hoist <= 0) { dye(flagM[0], want[0]); dye(flagM[1], want[1]); } }
        else W.hoist = Math.min(1, W.hoist + pull);
        if (b.char && CBZ.charArmTo) {
          const y = b.pos.y, q = Math.sin(W.haul);
          _v.set(P.x, y + 1.25 + q * 0.3, P.z); CBZ.charArmTo(b.char, _v, "r", 1);
          _v.set(P.x, y + 1.0 - q * 0.3, P.z); CBZ.charArmTo(b.char, _v, "l", 1); b._poseHeld = false;
        }
      }
    } else if (W.flagJob && BD.flagJob === W.flagJob) { W.flagJob = null; BD.flagJob = null; }
    // the cloth: more lift and a faster ripple the harder it blows
    const wind = CBZ.seaCraft && CBZ.seaCraft.wind ? CBZ.seaCraft.wind() : { x: 0.7, z: 0.7, speed: 5 };
    const sp = clamp(wind.speed || 5, 1, 14), yaw = Math.atan2(-wind.z, wind.x), droop = clamp(1 - sp / 7, 0.05, 0.8);
    for (let k = 0; k < 2; k++) {
      const m = flagM[k]; if (!m.visible) continue;
      m.position.set(P.x, P.y + 1.6 + (P.top - P.y - 2.0 - k * 0.9) * W.hoist - k * 0.9 * (1 - W.hoist) * 0.2, P.z); m.rotation.y = yaw;
      const a = m.geometry.attributes.position, r = m.userData.rest;
      for (let i = 0; i < a.count; i++) {
        const x = r[i * 3], y = r[i * 3 + 1], u = x / FWD, w = Math.sin(BD.t * (4 + sp * 0.7) - x * 6.5 + k + y * 1.3) * 0.10 * u * (0.5 + sp / 9);
        a.setXYZ(i, x * (1 - 0.10 * droop * u) * (1 - 0.35 * droop), y - u * u * droop * 0.55, w);
      }
      a.needsUpdate = true;
    }
  }

  // ============================================================
  //  THE BOARDS: carried out, set down, carried back
  // ============================================================
  const SIGNS = [];
  function signTexture() {
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const x = c.getContext("2d");
    x.fillStyle = "#f3efe4"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#b3211b"; x.fillRect(0, 0, 256, 92); x.strokeStyle = "#b3211b"; x.lineWidth = 10; x.strokeRect(5, 5, 246, 246);
    x.fillStyle = "#fff"; x.font = "bold 40px Arial, sans-serif"; x.textAlign = "center"; x.fillText("BEACH", 128, 44); x.fillText("CLOSED", 128, 82);
    finMark(x, 128, 176, 1.1, "#23282b");
    x.fillStyle = "#23282b"; x.font = "bold 26px Arial, sans-serif"; x.fillText("SHARK", 128, 236);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }
  // a shark, side on, in a dozen strokes; `scar` puts the nick in its fin
  function finMark(x, cx, cy, k, col, scar) {
    x.save(); x.translate(cx, cy); x.scale(k, k); x.fillStyle = col; x.beginPath();
    x.moveTo(-88, 2); x.quadraticCurveTo(-40, -24, -4, -24);
    if (scar) { x.lineTo(8, -44); x.lineTo(16, -40); x.lineTo(15, -48); x.lineTo(24, -56); } else x.lineTo(24, -56);
    x.lineTo(28, -20); x.quadraticCurveTo(58, -12, 74, -4); x.lineTo(98, -30); x.lineTo(90, 0); x.lineTo(98, 24); x.lineTo(72, 6);
    x.quadraticCurveTo(40, 20, 4, 18); x.lineTo(-6, 40); x.lineTo(-24, 16); x.quadraticCurveTo(-66, 14, -88, 2); x.fill(); x.restore();
  }
  function signTick(dt) {
    const f = BD.slots[1] && BD.slots[1].who, T = CBZ.sharkSeaScene.tower;
    const wantOut = BD.closed;
    for (let i = 0; i < SIGNS.length; i++) {
      const s = SIGNS[i];
      if (s.st === "carried") {
        const b = s.by; if (!b || b.dead || b._coastOwn) { s.st = "set"; s.x = s.cx; s.z = s.cz; s.dirty = true; continue; }
        const y = b.group.rotation.y; s.cx = b.pos.x + Math.sin(y) * 0.42; s.cz = b.pos.z + Math.cos(y) * 0.42; s.cy = b.pos.y + 0.42; s.cyaw = y; s.fold = 1; s.dirty = true;
        if (b.char && CBZ.charArmTo) { for (const k of [-1, 1]) { _v.set(s.cx + Math.cos(y) * 0.33 * k, s.cy + 0.55, s.cz - Math.sin(y) * 0.33 * k); CBZ.charArmTo(b.char, _v, k > 0 ? "l" : "r", 1); } b._poseHeld = false; }
      }
    }
    if (!f || f.dead || f._coastOwn || W.flagJob || !T) { return; }
    let s = SIGNS.find(function (q) { return q.st === "carried"; });
    if (!s) s = SIGNS.find(function (q) { return (Math.hypot(q.x - q.hx, q.z - q.hz) < 0.5) === wantOut; });
    if (!s) { if (W.signJob && BD.flagJob === W.signJob) BD.flagJob = null; W.signJob = null; return; }
    const tx = s.st === "carried" ? (wantOut ? s.ox : s.hx) : s.x, tz = s.st === "carried" ? (wantOut ? s.oz : s.hz) : s.z;
    if (!W.signJob) W.signJob = { x: 0, z: 0, lx: 0, lz: 0 };
    const J = W.signJob; J.x = tx; J.z = tz; J.lx = tx + (tx - f.pos.x); J.lz = tz + (tz - f.pos.z); BD.flagJob = J;
    if (Math.hypot(tx - f.pos.x, tz - f.pos.z) < 0.8) {
      s.wait = (s.wait || 0) + dt; f._coast.stoop = Math.max(f._coast.stoop || 0, 0.3);
      if (s.wait > 0.5) {
        s.wait = 0; s.dirty = true;
        if (s.st === "carried") { s.st = "set"; s.x = tx; s.z = tz; s.fold = wantOut ? 0 : 1; s.yaw = wantOut ? s.oyaw : s.hyaw; s.by = null; sfxAt("step", tx, tz, 0.6); }
        else { s.st = "carried"; s.by = f; s.cx = s.x; s.cz = s.z; }
      }
    }
  }
  function drawSigns() {
    let any = false;
    for (let i = 0; i < SIGNS.length; i++) {
      const s = SIGNS[i]; if (!s.dirty) continue; s.dirty = false; any = true;
      const c = s.st === "carried", x = c ? s.cx : s.x, z = c ? s.cz : s.z, y = c ? s.cy : BD.ground(s.x, s.z), yaw = c ? s.cyaw : s.yaw;
      for (let k = 0; k < 2; k++) {                          // two leaves, hinged at the top
        const lean = s.fold ? 0.03 : 0.24, sgn = k ? -1 : 1;
        _e.set(-lean, yaw + (k ? Math.PI : 0), 0, "YXZ"); _q.setFromEuler(_e);
        const o = Math.sin(lean) * 0.5 + 0.02;
        _m.compose(_p.set(x + Math.sin(yaw) * o * sgn, y + 0.5 * Math.cos(lean), z + Math.cos(yaw) * o * sgn), _q, _s.set(1, 1, 1));
        signIM.setMatrixAt(i * 2 + k, _m);
      }
    }
    if (any) signIM.instanceMatrix.needsUpdate = true;
  }

  // ============================================================
  //  THE FRONT PAGE. In the rack at the pier, and in your hand at the end.
  // ============================================================
  function nameOf(len) { return len < 3.6 ? "bull shark" : len < 5 ? "hammerhead" : len < 8 ? "great white" : "giant shark"; }
  function headline(t) {
    if (!t || !(t.dead + t.hurt)) return ["CALM SEAS", "Water warm, crowds expected"];
    const N = String(t.name || "shark").toUpperCase();
    if (t.end === "hook") return [N + " TAKES THE BAIT", "Drum line off the pier holds at last"];
    if (t.end === "shot" || t.end === "harpoon") return [N + " KILLED", t.dead ? t.dead + " lost before harbor crew ended it" : "Harbor crew ends the hunt"];
    if (t.boats > 0 && t.dead > 2) return [N + " SINKS BOATS", t.dead + " dead. Fishing fleet kept in"];
    if (t.dead > 5) return ["TERROR OFF THE PIER", t.dead + " taken by one " + t.name];
    if (t.dead > 0) return [N + " TAKES " + (t.dead === 1 ? "SWIMMER" : t.dead), t.closed > 1 ? "Beach shut " + t.closed + " times" : "Beach shut"];
    return ["SWIMMER BITTEN", "Lifeguards close the water"];
  }
  function drawPaper(cv, t) {
    const w = cv.width, h = cv.height, x = cv.getContext("2d"), H = headline(t);
    x.fillStyle = "#e9e3d2"; x.fillRect(0, 0, w, h); x.fillStyle = "#1d1b17"; x.textAlign = "center";
    x.font = "bold " + (w * 0.1 | 0) + "px Georgia, serif"; x.fillText("The Coast Herald", w / 2, h * 0.1);
    x.fillRect(w * 0.05, h * 0.125, w * 0.9, 2); x.fillRect(w * 0.05, h * 0.135, w * 0.9, 1);
    let fs = w * 0.13; x.font = "900 " + fs + "px Georgia, serif";
    while (x.measureText(H[0]).width > w * 0.9 && fs > 12) { fs *= 0.94; x.font = "900 " + fs + "px Georgia, serif"; }
    x.fillText(H[0], w / 2, h * 0.27);
    x.font = "italic " + (w * 0.052 | 0) + "px Georgia, serif"; x.fillText(H[1], w / 2, h * 0.335);
    x.fillStyle = "#b9b6a8"; x.fillRect(w * 0.06, h * 0.375, w * 0.88, h * 0.32); x.fillStyle = "#8d938f"; x.fillRect(w * 0.06, h * 0.55, w * 0.88, h * 0.145);
    if (t && t.dead + t.hurt) finMark(x, w * 0.5, h * 0.56, w / 256 * clamp((t.len || 3) / 5, 0.65, 1.35), "#2e3230", t.scar);
    else { x.fillStyle = "#d9d5c4"; x.beginPath(); x.arc(w * 0.72, h * 0.46, w * 0.05, 0, 6.3); x.fill(); }
    x.fillStyle = "#6d6a60";
    for (let c = 0; c < 3; c++) for (let i = 0; i < 9; i++) x.fillRect(w * (0.06 + c * 0.305), h * (0.73 + i * 0.026), w * (i === 8 ? 0.16 : 0.27), Math.max(1, h * 0.007));
    return cv;
  }
  CBZ.sharkFrontPage = function (cv) { return drawPaper(cv, W.rec || town); };

  // ============================================================
  //  THINGS THAT FLY AT YOU. No dice: a round goes where it was aimed.
  // ============================================================
  const FLYN = 14, fly = [];
  for (let i = 0; i < FLYN; i++) fly.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), kind: 0, wet: 0, t: 0, from: null });
  function shoot(kind, p, dir, speed, from) {
    let f = null; for (const q of fly) if (!q.on) { f = q; break; }
    if (!f) return null;
    f.on = true; f.kind = kind; f.p.copy(p); f.v.copy(dir).multiplyScalar(speed); f.wet = 0; f.t = 0; f.from = from;
    return f;
  }
  function hitShark(a, b) {                                  // segment against the body: a capsule nose to tail
    if (!SH.a) return -1;
    const h = SH.a.heading || 0, L = SH.len * 0.42, r = SH.len * 0.085, fx = Math.cos(h), fz = Math.sin(h);
    let best = -1;
    // (cheap out first: most of a round's flight is nowhere near)
    const gap = Math.hypot(b.x - SH.x, b.z - SH.z) - Math.hypot(b.x - a.x, b.z - a.z) - SH.len * 0.6;
    if (gap > 0) return -1;
    const n = clamp(Math.ceil(a.distanceTo(b) / (r * 0.9)), 1, 26);
    for (let i = 0; i <= n; i++) {
      const k = i / n, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k;
      const s = clamp((x - SH.x) * fx + (z - SH.z) * fz, -L, L), dx = x - SH.x - fx * s, dz = z - SH.z - fz * s, dy = y - SH.y;
      if (dx * dx + dy * dy + dz * dz < r * r) { best = k; break; }
    }
    return best;
  }
  function hurtShark(frac, x, y, z, cause) {
    const S = SH.a; if (!S || !CBZ.cityWildlifeHit) return;
    W.hits = (W.hits || 0) + 1; if (cause !== W.lastCause) W.lastCause = cause;
    W.rec.scar = true;
    const by = /harpoon/.test(cause) ? "harpoon" : /shot/.test(cause) ? "shot" : "hook";
    BD.killedBy = by === "harpoon" ? "a harpoon crew" : by === "shot" ? "the harbor patrol" : "a baited hook";
    CBZ.cityWildlifeHit(S, { x: x, z: z, point: { x: x, y: y, z: z } }, { damage: Math.max(2, Math.round((S.maxHp || 100) * frac)), cause: cause });
    if (S.dead) W.rec.end = by; else BD.killedBy = null;
    if (CBZ.goreImpact) { try { CBZ.goreImpact(x, y, z, { amount: 0.8, mist: false, pool: true, sfx: false }); } catch (e) {} }
  }
  function flyTick(dt) {
    let tr = 0, ir = 0;
    for (const f of fly) {
      if (!f.on) continue;
      f.t += dt;
      const steps = 3, d = dt / steps;
      for (let s = 0; s < steps && f.on; s++) {
        _w.copy(f.p); f.v.y -= 9.81 * d; f.p.addScaledVector(f.v, d);
        const y = BD.seaY(f.p.x, f.p.z), seg = f.v.length() * d, reach = f.kind ? 5.5 : 1.5;
        let dryK = 1, was = f.wet;                             // how much of this step was still air
        if (f.p.y < y) {
          if (!f.wet) { splash(f.p.x, f.p.z, f.kind ? 6 : 2, f.kind ? 9 : 14); if (!f.kind && SH.back > 0.3) sfxAt("bullet_whiz", f.p.x, f.p.z, 0.4); }
          // water stops a rifle round in about a meter; a heavy iron keeps its way for four
          const depth = y - f.p.y, went = depth > 0 ? Math.min(seg, depth / Math.max(0.15, -f.v.y / (f.v.length() || 1))) : seg;
          dryK = seg > 0 ? 1 - went / seg : 0;
          f.wet += went; f.v.multiplyScalar(Math.exp(-(f.kind ? 0.34 : 2.3) * went));
          if (f.wet > reach || f.v.length() < (f.kind ? 7 : 60)) f.on = false;
        }
        const h = hitShark(_w, f.p);
        if (h >= 0 && was + Math.max(0, h - dryK) * seg < reach) {        // it still had something left when it got there
          _w.lerp(f.p, h); f.on = false;
          if (f.kind) { hurtShark(0.055, _w.x, _w.y, _w.z, "harpooned from a boat"); tieBarrel(f.from); sfxAt("hit", _w.x, _w.z, 0.8); W.irons = (W.irons || 0) + 1; }
          else { hurtShark(0.024, _w.x, _w.y, _w.z, "shot by the harbor patrol"); W.shotHits = (W.shotHits || 0) + 1; }
        }
      }
      if (f.t > 4 || f.p.y < -40) f.on = false;
      if (!f.on) continue;
      _v.copy(f.v).normalize(); _q.setFromUnitVectors(_w.set(0, 0, 1), _v);
      _m.compose(f.p, _q, _s.set(1, 1, 1));
      if (f.kind) ironIM.setMatrixAt(ir++, _m); else tracerIM.setMatrixAt(tr++, _m);
    }
    tracerIM.count = tr; ironIM.count = ir; tracerIM.visible = tr > 0; ironIM.visible = ir > 0;
    if (tr) tracerIM.instanceMatrix.needsUpdate = true; if (ir) ironIM.instanceMatrix.needsUpdate = true;
  }

  // ---- barrels: they float, you do not want them to -------------------------
  const barrels = [];
  function tieBarrel(boat) {
    if (barrels.length >= 4) return;
    const p = boat && boat.pos ? boat.pos : SH;
    barrels.push({ x: p.x, y: BD.seaY(p.x, p.z), z: p.z, vx: 0, vz: 0, L: 9 + barrels.length * 2, t: 26 + 10 * rnd() + 50 / SH.len, spin: rnd() * 6, loose: 0 });
    splash(p.x, p.z, 40, 4);
  }
  function barrelTick(dt) {
    for (let i = barrels.length - 1; i >= 0; i--) {
      const b = barrels[i], y = BD.seaY(b.x, b.z);
      if (!b.loose && (!SH.a || (b.t -= dt) <= 0)) { b.loose = 0.01; sfxAt("whoosh", b.x, b.z, 0.5); }
      if (b.loose) { b.loose += dt; b.vx *= Math.exp(-dt); b.vz *= Math.exp(-dt); b.x += b.vx * dt; b.z += b.vz * dt; b.y += (y - b.y) * Math.min(1, 3 * dt); if (b.loose > 40) barrels.splice(i, 1); continue; }
      const dx = SH.x - b.x, dy = SH.y - b.y, dz = SH.z - b.z, d = Math.hypot(dx, dy, dz) || 1;
      b.y += (y + 0.05 - b.y) * Math.min(1, 1.6 * dt);
      if (d > b.L) {                                         // the line is tight: it comes along, and it holds you back
        const over = d - b.L, k = over / d; b.x += dx * k; b.z += dz * k; b.y = Math.min(b.y + dy * k, y + 0.05);
        b.vx = SH.vx; b.vz = SH.vz; b.spin += SH.v * dt;
        SH.a._dragT = 0.12; SH.a._dragK = Math.max(SH.a._dragT > 0 ? SH.a._dragK || 0 : 0, (0.16 + 0.2 * barrels.length) * 5 / SH.len);
        if (b.y > y - 0.4 && (b.sp = (b.sp || 0) - dt) < 0) { b.sp = 0.3; splash(b.x, b.z, 12, 2.5); }
      }
      if (b.y > y - 0.5) { W.markT = BD.t; W.markX = b.x; W.markZ = b.z; }
    }
    for (let i = 0; i < 4; i++) {
      const b = barrels[i]; if (!b) { _m.makeScale(0, 0, 0); } else { _e.set(1.45, b.spin * 0.4, Math.sin(BD.t * 1.3 + i) * 0.2, "YXZ"); _m.compose(_p.set(b.x, b.y, b.z), _q.setFromEuler(_e), _s.set(1, 1, 1)); }
      barrelIM.setMatrixAt(i, _m);
    }
    barrelIM.visible = barrels.length > 0; if (barrels.length) barrelIM.instanceMatrix.needsUpdate = true;
  }

  // ============================================================
  //  DRUM LINES: a float, a chain, a hook, and something that smells good
  // ============================================================
  const drums = [];
  const HOOK_Y = 2.6;
  function dropDrum(x, z) { if (drums.length >= 3) return; const need = BD.depthAt(x, z); drums.push({ x: x, z: z, ax: x, az: z, y: 0, hd: Math.min(HOOK_Y, need * 0.6), bait: true, hooked: 0, pull: 0, a: rnd() * 6, dip: 0 }); splash(x, z, 60, 3.5); W.drumsSet = (W.drumsSet || 0) + 1; }
  function mouth(o) { const h = SH.a.heading || 0, k = SH.len * 0.42; o.set(SH.x + Math.cos(h) * k, SH.y, SH.z + Math.sin(h) * k); return o; }
  function drumTick(dt) {
    for (let i = drums.length - 1; i >= 0; i--) {
      const D = drums[i];
      if (D.off) { D.off += dt; if (D.off > 60) drums.splice(i, 1); }
      const y = BD.seaY(D.x, D.z);
      if (D.hooked > 0) {
        // on the hook: everything it does drags the float under and works the hook
        mouth(_v); D.hooked -= dt; D.pull += SH.v * dt * SH.len * 0.16;
        const L = D.hd + 1.2, dx = _v.x - D.x, dy = _v.y - (y - 0.1), dz = _v.z - D.z, d = Math.hypot(dx, dy, dz) || 1;
        if (d > L) { const k = (d - L) / d; D.x += dx * k; D.z += dz * k; D.dip = clamp(D.dip + dt * 2, 0, 1.1); } else D.dip = Math.max(0, D.dip - dt);
        const ax = D.x - D.ax, az = D.z - D.az, al = Math.hypot(ax, az);
        if (al > 9) { D.x = D.ax + ax / al * 9; D.z = D.az + az / al * 9; SH.a._dragT = 0.12; SH.a._dragK = 9 / SH.len * 1.5; }    // the anchor end of it
        SH.a._dragT = Math.max(SH.a._dragT || 0, 0.12); SH.a._dragK = Math.max(SH.a._dragK || 0, 3.2 / SH.len * 1.6);
        if ((D.sp = (D.sp || 0) - dt) < 0) { D.sp = 0.35; splash(D.x, D.z, 25, 3); }
        W.markT = BD.t; W.markX = D.x; W.markZ = D.z;
        if (D.pull > 11 || D.hooked <= 0) { D.hooked = 0; D.off = 0.01; W.drumTorn = (W.drumTorn || 0) + 1; hurtShark(0.02, _v.x, _v.y, _v.z, "hooked on a drum line"); splash(D.x, D.z, 60, 5); sfxAt("whoosh", D.x, D.z, 0.7); }
      } else {
        D.dip = Math.max(0, D.dip - dt * 0.7); D.x += (D.ax - D.x) * Math.min(1, dt * 0.2); D.z += (D.az - D.z) * Math.min(1, dt * 0.2);
        if (D.bait && SH.a) {
          mouth(_v); const d = Math.hypot(_v.x - D.x, _v.y - (y - D.hd), _v.z - D.z);
          if (d < 0.55 + SH.len * 0.07) {
            D.bait = false; D.hooked = 9; D.pull = 0; W.drumHooked = (W.drumHooked || 0) + 1;
            SH.a.hp = Math.min(SH.a.maxHp || 100, SH.a.hp + (SH.a.maxHp || 100) * 0.05);          // it was food, too
            hurtShark(0.03, _v.x, _v.y, _v.z, "hooked on a drum line"); sfxAt("hit", D.x, D.z, 0.7); if (CBZ.shake) CBZ.shake(0.16);
          }
        }
      }
      D.y = y - 0.12 - D.dip * 1.3;
    }
    for (let i = 0; i < 3; i++) {
      const D = drums[i];
      if (!D) { _m.makeScale(0, 0, 0); floatIM.setMatrixAt(i, _m); baitIM.setMatrixAt(i, _m); continue; }
      _e.set(Math.sin(BD.t * 1.4 + i) * 0.12, 0, Math.cos(BD.t * 1.1 + i) * 0.12); _q.setFromEuler(_e);
      _m.compose(_p.set(D.x, D.y, D.z), _q, _s.set(1, 1, 1)); floatIM.setMatrixAt(i, _m);
      if (D.bait) { _e.set(0, Math.sin(BD.t * 0.5 + D.a) * 0.9 + D.a, Math.sin(BD.t * 0.8 + D.a) * 0.18); _m.compose(_p.set(D.x + Math.sin(BD.t * 0.6 + D.a) * 0.15, D.y - D.hd, D.z), _q.setFromEuler(_e), _s.set(1, 1, 1)); }
      else _m.makeScale(0, 0, 0);
      baitIM.setMatrixAt(i, _m);
    }
    floatIM.visible = baitIM.visible = drums.length > 0;
    if (drums.length) { floatIM.instanceMatrix.needsUpdate = true; baitIM.instanceMatrix.needsUpdate = true; }
  }

  // ============================================================
  //  THE NET, hung from the float line down to the sand
  // ============================================================
  const net = { on: false, up: 0, strain: 0, torn: null, bow: null };
  function netBuild() {
    const F = CBZ.sharkSeaScene.floatPts, n = F.length, ROW = 6;
    const P = new Float32Array(((n * (ROW - 1)) + (n - 1) * ROW) * 6);
    net.F = F; net.ROW = ROW; net.torn = new Uint8Array(n); net.bow = new Float32Array(n);
    net.d = F.map(function (f) { return Math.max(0.3, BD.depthAt(f.x, f.z)); });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
    netL = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x6d7f78, transparent: true, opacity: 0.55 }));
    netL.frustumCulled = false; netL.name = "swimNet"; netL.userData.dynamic = true; G.add(netL);
  }
  function netDraw() {
    const F = net.F, n = F.length, R = net.ROW, P = netL.geometry.attributes.position.array; let o = 0;
    const at = function (i, r) {
      const f = F[i], a = Math.min(i + 1, n - 1), b = Math.max(i - 1, 0), tx = F[a].x - F[b].x, tz = F[a].z - F[b].z, L = Math.hypot(tx, tz) || 1, k = r / (R - 1);
      const bow = net.bow[i] * Math.sin(k * Math.PI) + Math.sin(BD.t * 0.7 + i * 0.4 + k * 2) * 0.08 * k, low = net.torn[i] ? 0.12 : 1;
      P[o++] = f.x + tz / L * bow; P[o++] = -0.8 - net.d[i] * k * net.up * low + 0.02; P[o++] = f.z - tx / L * bow;
    };
    for (let i = 0; i < n; i++) for (let r = 0; r < R - 1; r++) { at(i, r); at(i, r + 1); }
    for (let i = 0; i < n - 1; i++) for (let r = 0; r < R; r++) { at(i, r); at(net.torn[i] || net.torn[i + 1] ? i : i + 1, r); }
    netL.geometry.attributes.position.needsUpdate = true;
  }
  function netTick(dt) {
    if (!net.on) { if (netL) netL.visible = false; return; }
    if (!net.up && SH.a) {                                    // it is run out from a boat, with nothing big inside it
      const Z = CBZ.sharkSeaScene.swimZone, a = BD.angOf(SH);
      if (Z && a < Z.a0 + 0.04 && a > Z.a1 - 0.04 && BD.off(SH) < Z.r + 5) return;
    }
    if (!netL) netBuild();
    netL.visible = true; net.up = Math.min(1, net.up + dt / 7);
    const F = net.F, n = F.length;
    net.strain = Math.max(0, net.strain - dt * 0.5);
    for (let i = 0; i < n; i++) net.bow[i] *= Math.exp(-1.6 * dt);
    if (SH.a && !SH.air && net.up > 0.5) {
      const r = 0.3 + SH.len * 0.07; mouth(_v);
      for (let i = 0; i < n - 1; i++) {
        if (net.torn[i] || net.torn[i + 1]) continue;
        const a = F[i], b = F[i + 1], ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez;
        for (let q = 0; q < 2; q++) {                        // the nose, and the shoulder behind it
          const px = q ? SH.x : _v.x, pz = q ? SH.z : _v.z, k = clamp(((px - a.x) * ex + (pz - a.z) * ez) / L2, 0, 1), nx = px - a.x - ex * k, nz = pz - a.z - ez * k, d = Math.hypot(nx, nz);
          if (d > r) continue;
          // which side it came from is the side it is put back on
          const L = Math.sqrt(L2), sx = ez / L, sz = -ex / L, side = (SH.x - SH.vx * 0.25 - a.x) * sx + (SH.z - SH.vz * 0.25 - a.z) * sz > 0 ? 1 : -1;
          const push = r - (nx * sx + nz * sz) * side;
          net.strain += Math.max(SH.v, push / Math.max(dt, 0.004)) * SH.len * dt * 0.16;     // how hard it is pressing, not how far it gets
          net.bow[i] = net.bow[i + 1] = clamp(net.bow[i] - side * dt * 6, -1.3, 1.3);
          if (SH.len > 8.5 || (SH.len > 3.6 && net.strain > 5.5)) {        // it goes through: a hole you can swim people out of
            for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 3); j++) net.torn[j] = 1;
            net.strain = 0; W.netTorn = (W.netTorn || 0) + 1; sfxAt("whoosh", a.x, a.z, 0.8); splash(a.x, a.z, 120, 5); SH.a._dragT = 0.5; SH.a._dragK = 3;
            for (const c of CBZ.bots) if (!c.dead && c._coast && c.swim && Math.hypot(c.pos.x - a.x, c.pos.z - a.z) < 30) { BD.call(c, 40, a.x, a.z, "scream"); break; }
            return;
          }
          const S = SH.a, mx = sx * side * push, mz = sz * side * push;
          S.pos.x += mx; S.pos.z += mz; const P = CBZ.player; if (P && P.pos) { P.pos.x += mx; P.pos.z += mz; }
          if (S._waterMove) { S._waterMove.x += mx; S._waterMove.z += mz; }
          S._dragT = 0.12; S._dragK = 21 / Math.max(3, SH.len); W.netHeld = (W.netHeld || 0) + dt;
          break;
        }
      }
    }
    netDraw();
  }

  // ============================================================
  //  THE DRONE: four motors and somebody else's eyes
  // ============================================================
  // four small motors: a thin sour chord, heard before it is seen
  function hum(S, D) {
    if (!S.hum) {
      const o = BD.voice(D.position.x, D.position.z, 0.05); if (!o) return;
      S.hum = o; o.os = [186, 191, 379].map(function (f, i) { const s = o.ac.createOscillator(), e = o.ac.createGain(); s.type = i < 2 ? "sawtooth" : "square"; s.frequency.value = f; e.gain.value = i < 2 ? 0.5 : 0.16; s.connect(e); e.connect(o.n); s.start(); return s; });
    }
    const c = CBZ.camera.position, d = c.distanceTo(D.position), o = S.hum, t = o.ac.currentTime;
    o.n.gain.setTargetAtTime(CBZ.game.state === "playing" ? 0.06 * clamp(1 - d / 55, 0, 1) * (SH.back > 1 ? 0.35 : 1) : 0, t, 0.12);
    const w = 1 + Math.hypot(S.vx, S.vz) * 0.018; for (let i = 0; i < 3; i++) o.os[i].frequency.setTargetAtTime([186, 191, 379][i] * w, t, 0.2);
  }
  function hush(S) { const o = S && S.hum; if (!o) return; S.hum = null; try { o.n.gain.setTargetAtTime(0, o.ac.currentTime, 0.08); for (const s of o.os) s.stop(o.ac.currentTime + 0.5); } catch (e) {} }
  function droneTick(dt) {
    const D = drone, S = D.userData.s, T = CBZ.sharkSeaScene.tower;
    if (!S.on) { hush(S); D.visible = S.wreck > 0; if (S.wreck > 0) { S.wreck -= dt; const y = BD.seaY(D.position.x, D.position.z); D.position.y = Math.max(y - (20 - S.wreck) * 0.25, D.position.y - 9 * dt); D.rotation.x += dt; } return; }
    D.visible = true; S.t += dt; hum(S, D);
    const home = S.t > 100 || (BD.t - BD.seenT > 70 && S.t > 20);
    const tx = home ? T.x + 6 : (S.kx != null ? S.kx : BD.seenX), tz = home ? T.z : (S.kz != null ? S.kz : BD.seenZ);
    const near = Math.hypot(tx - D.position.x, tz - D.position.z), ty = (home && near < 4 ? BD.ground(tx, tz) + 0.2 : 14) + Math.sin(BD.t * 0.7) * 0.3;
    const orbit = home ? 0 : BD.t * 0.25, gx = tx + Math.cos(orbit) * (home ? 0 : 5), gz = tz + Math.sin(orbit) * (home ? 0 : 5);
    const ax = clamp((gx - D.position.x) * 0.9 - S.vx * 1.4, -7, 7), az = clamp((gz - D.position.z) * 0.9 - S.vz * 1.4, -7, 7);
    S.vx += ax * dt; S.vz += az * dt; const sp = Math.hypot(S.vx, S.vz); if (sp > 14) { S.vx *= 14 / sp; S.vz *= 14 / sp; }
    D.position.x += S.vx * dt; D.position.z += S.vz * dt; D.position.y += clamp(ty - D.position.y, -4 * dt, 4 * dt);
    D.rotation.set(clamp(az * 0.045, -0.4, 0.4), 0, clamp(-ax * 0.045, -0.4, 0.4));
    for (const r of D.userData.rotors) r.rotation.y += dt * 60;
    if (home && near < 2 && D.position.y < ty + 0.5) { S.on = false; S.wreck = 0; S.again = BD.t + 30; D.visible = false; }
    if (SH.a) {
      const d = Math.hypot(SH.x - D.position.x, SH.z - D.position.z);
      // straight down it sees what nobody on the sand can: the shape, four meters under
      if (d < 24 && SH.back < 4.2) { S.kx = SH.x; S.kz = SH.z; S.kt = BD.t; W.droneSaw = (W.droneSaw || 0) + dt; BD.seenT = BD.t; BD.seenX = SH.x; BD.seenZ = SH.z; if (!S.told) { S.told = true; onSighting(null, SH.x, SH.z, true); } }
      else if (BD.t - (S.kt || -9) > 6) { S.kx = BD.seenX + Math.cos(BD.t * 0.2) * 16; S.kz = BD.seenZ + Math.sin(BD.t * 0.2) * 16; S.told = false; }
      if (SH.air && d < SH.len * 0.5 + 1 && Math.abs(SH.y - D.position.y) < SH.len * 0.6) { S.on = false; S.wreck = 20; W.droneDown = (W.droneDown || 0) + 1; splash(D.position.x, D.position.z, 8, 6); sfxAt("hit", D.position.x, D.position.z, 0.6); }
    }
  }

  // ============================================================
  //  THE BOATS THAT COME FOR YOU
  // ============================================================
  const ANSWER = { patrol: null, hunter: null };
  const UNI = {
    // (who: somebody, his build, skin, hair and face: entities/survivorbot.js. The job gives him its clothes and nothing else)
    patrol: function (r, who) { return Object.assign({}, who, { torso: 0x23405e, collar: 0x23405e, arms: 0x23405e, waist: 0x23405e, legs: 0x2b2f35, shoes: 0x1a1a1a, hat: "cap", hatColor: 0x23405e, cloth: 0x23405e }); },
    hunter: function (r, who) { const c = [0x5a4a2f, 0x3f4a3a, 0x6a3326][(r() * 3) | 0]; return Object.assign({}, who, { torso: c, collar: 0x2a2a28, arms: c, waist: 0xb07a1f, legs: 0xb07a1f, shoes: 0x23221f, hat: r() < 0.6 ? "cap" : undefined, hatColor: 0x2c3a44, cloth: c }, who.build === "f" ? null : { beard: "full", hair: [0x8d8a84, 0x5b4a3a, 0xb5b2ab][(r() * 3) | 0] }); },
    guard: function (r, who) { const f = who.build === "f", skin = who.skin, red = 0xc0221c; return Object.assign({}, who, { arms: skin, collar: skin, torso: f ? red : skin, waist: f ? red : skin, legs: f ? skin : red, pelvis: red, shins: skin, shoes: skin, hat: "cap", hatColor: red, cloth: red, wear: "lifeguard" }); },
  };
  BD.dressed = function (who, fn) {                          // spawn somebody in the clothes of the job
    const keep = CBZ.beachSwimwear; CBZ.beachSwimwear = UNI[who];
    try { return fn(); } finally { CBZ.beachSwimwear = keep; }
  };
  function seaPoint(a, d, need) { for (let i = 0; i < 14; i++) { const p = BD.point(a, d + i * 5); if (BD.depthAt(p.x, p.z) > need) return p; } return BD.point(a, d + 60); }
  // the planking under a man's feet at a point of this hull: looked for, not assumed
  const ray = new THREE.Raycaster();
  function soleAt(rec, x, z, deck) {
    rec.group.updateMatrixWorld(true);
    ray.set(_v.set(x, 9, z).applyMatrix4(rec.group.matrixWorld), _w.set(0, -1, 0));
    const hits = ray.intersectObject(rec.group, true);
    for (const h of hits) { rec.group.worldToLocal(_p.copy(h.point)); if (_p.y > deck - 0.25 && _p.y < deck + 2.4) return _p.y; }
    return deck;
  }
  function launch(kind) {
    const SC = CBZ.seaCraft; if (!SC || !SC.spawn || ANSWER[kind]) return;
    const cam = CBZ.camera.position; let best = null, bs = -1;
    for (let i = 0; i < 10; i++) { const p = seaPoint(BD.bearing + (i - 4.5) * 0.22, 190, 3), d = Math.hypot(p.x - cam.x, p.z - cam.z); if (d > bs) { bs = d; best = p; } }
    const key = kind === "patrol" ? "console" : (CBZ.marineHulls && CBZ.marineHulls.get("sportfish") ? "sportfish" : "console");
    const rec = BD.dressed(kind, function () { return SC.spawn(key, best.x, best.z, Math.atan2(BD.seenX - best.x, BD.seenZ - best.z), { crew: 0, seed: 9 }); });
    if (!rec) return;
    // the gunner's place: standing right up in the bow
    const sp = rec._hullSpec, loa = sp.loa || 7.5, gz = loa * (loa > 10 ? 0.33 : 0.26), fl = soleAt(rec, 0, gz, sp.deckY || 0.4);
    rec._seats = [rec._seats[0], { x: 0, z: gz, yaw: 0, floor: fl, stand: true, cushion: 0.9, kind: "bench", vary: 0.5 }].concat(rec._seats.slice(1, 3));
    rec._coastKind = kind; rec.drive = drive; rec.crewPose = crewPose; rec.jobKind = null;
    BD.dressed(kind, function () { SC.crew(rec, kind === "patrol" ? 2 : 3); });
    rec.T = { st: "come", t: 0, fireT: 3, aim: 0, kx: BD.seenX, kz: BD.seenZ, kt: BD.t, a: rnd() * 6, marks: 0 };
    if (kind === "patrol" && !drums.length) W.linesOut = false;            // she sets new ones when the old are gone
    ANSWER[kind] = rec; W[kind + "s"] = (W[kind + "s"] || 0) + 1;
  }
  // what the people on that boat can see for themselves, or are told by radio
  function boatEyes(rec, dt) {
    const T = rec.T; if (!SH.a) return false;
    const d = Math.hypot(SH.x - rec.pos.x, SH.z - rec.pos.z), R = SH.air ? 200 : SH.fin ? 45 + SH.len * 4 : SH.shape ? 13 + SH.len : SH.back < 4 ? 6 : 0;
    if (d < R) { T.kx = SH.x; T.kz = SH.z; T.kt = BD.t; T.see = d; BD.seenT = BD.t; BD.seenX = SH.x; BD.seenZ = SH.z; return true; }
    T.see = 0;
    if (W.markT > T.kt) { T.kx = W.markX; T.kz = W.markZ; T.kt = W.markT; }        // a barrel going past the wrong way
    if (BD.seenT > T.kt + 1.5) { T.kx = BD.seenX; T.kz = BD.seenZ; T.kt = BD.seenT; }
    return false;
  }
  /* EYES ON THE WATER AHEAD. Two boats working one fin meet each other sooner
     than they meet the shark: each gives way to starboard, slows for anything
     close across the bow, and goes round what stands in the sea. */
  const _cl = { x: 0, z: 0, sp: 0 };
  function clearWay(rec, x, z, sp) {
    const fx = Math.sin(rec.heading), fz = Math.cos(rec.heading), L = CBZ.seaCraft.list(), loa = rec._hullSpec.loa || 7;
    for (let i = 0; i < L.length; i++) {
      const c = L[i]; if (c === rec || !c.group.parent) continue;
      const dx = c.pos.x - rec.pos.x, dz = c.pos.z - rec.pos.z, d = Math.hypot(dx, dz) || 1, hard = (loa + ((c._hullSpec && c._hullSpec.loa) || 6)) * 0.5 + 3, R = hard + 7 + rec.v * 1.4;
      if (d > R) continue;
      const al = (dx * fx + dz * fz) / d; if (al < -0.25) continue;
      const cr = (dx * -fz + dz * fx) / d, side = Math.abs(cr) < 0.35 ? -1 : cr > 0 ? -1 : 1, k = 26 * (1 - (d - hard) / (R - hard + 0.01));
      x += -fz * side * k; z += fx * side * k;                // (-fz, fx) is starboard
      if (al > 0.3) sp = Math.min(sp, Math.max(0.6, (d - hard) * 0.7));
    }
    const sc = CBZ.sharkSeaScene;
    if (sc && sc.blockedAt) for (let a = 7; a <= 28; a += 7) {
      if (!sc.blockedAt(rec.pos.x + fx * a, rec.pos.z + fz * a, 2)) continue;
      const st = sc.blockedAt(rec.pos.x + fx * a - fz * 9, rec.pos.z + fz * a + fx * 9, 2) ? -1 : 1;
      x = rec.pos.x + fx * 6 - fz * 22 * st; z = rec.pos.z + fz * 6 + fx * 22 * st; sp = Math.min(sp, 1 + a * 0.22); break;
    }
    _cl.x = x; _cl.z = z; _cl.sp = sp;
  }
  function drive(rec, dt) {
    const T = rec.T, SC = CBZ.seaCraft, hunter = rec._coastKind === "hunter", top = (rec._hullSpec.topMs || 18) * 0.8;
    T.t += dt; const see = boatEyes(rec, dt), since = BD.t - T.kt;
    if (see && !T.hailed && T.see < 70) { T.hailed = true; if (SC.horn) SC.horn(rec); }
    // the bow is never left empty: with the gunner gone the next man takes it
    if (rec.crew.length > 1 && !rec.crew.some(function (b) { return b._aboardSeat === 1; })) { T.swap = (T.swap || 0) + dt; if (T.swap > 2.5) { T.swap = 0; rec.crew[rec.crew.length - 1]._aboardSeat = 1; } }
    if (!rec.crew.length || rec._ringO) { SC.drift(rec, dt); return; }
    let x, z, sp, arr = 4;
    if (rec._lost && rec._lost.length) { const b = rec._lost[0]; x = b.pos.x; z = b.pos.z; sp = 3; arr = 3; }         // their own man first
    else if (T.st === "home") { const p = seaPoint(T.home || (T.home = BD.angOf(rec.pos)), 210, 3); x = p.x; z = p.z; sp = top * 0.6; if (Math.hypot(x - rec.pos.x, z - rec.pos.z) < 20) { ANSWER[rec._coastKind] = null; W[rec._coastKind + "Back"] = BD.t; SC.despawn(rec); return; } }
    else if (T.marks > 0 && (since > 5 || T.setting)) {      // the patrol's other job: set the lines across the mouth of the swimming
      const p = seaPoint(BD.bearing + (T.marks - 2) * 0.17, 34, 4); x = p.x; z = p.z; sp = 8; arr = 2.5; T.setting = true;
      if (Math.hypot(x - rec.pos.x, z - rec.pos.z) < 5) { T.dw = (T.dw || 0) + dt; sp = 0.3; if (T.dw > 2) { T.dw = 0; T.marks--; T.setting = T.marks > 0; const st = (rec._hullSpec.loa || 7) * 0.55; dropDrum(rec.pos.x - Math.sin(rec.heading) * st, rec.pos.z - Math.cos(rec.heading) * st); } }
    } else {
      if (since > 85 || T.t > (hunter ? 130 : 165) && !see) T.st = "home";      // nothing for a while, or low on fuel and nothing in sight
      // keep off it and abeam of it while it is up; go to where it was; then circle out from there
      const lead = see ? 0.8 : 0; let px = T.kx + (see ? SH.vx * lead : 0), pz = T.kz + (see ? SH.vz * lead : 0);
      const keep = hunter ? 9 + SH.len * 0.3 : 15 + SH.len * 0.6, out = see || since < 5 ? keep : Math.min(60, 12 + since * 1.1);
      T.a += dt * (see ? 0.12 : 6 / Math.max(12, out)) * (rec.group.id & 1 ? 1 : -1);
      if (see) { const w = Math.atan2(rec.pos.z - pz, rec.pos.x - px); T.a += wrap(w - T.a) * Math.min(1, 1.5 * dt); }
      const mate = hunter ? ANSWER.patrol : null;            // the harpoon boat works the far side of it from the rifle
      if (mate && mate.T.st !== "home") T.a += clamp(wrap(Math.atan2(mate.pos.z - pz, mate.pos.x - px) + Math.PI - T.a), -1, 1) * 0.7 * dt;
      x = px + Math.cos(T.a) * out; z = pz + Math.sin(T.a) * out;
      const d = Math.hypot(x - rec.pos.x, z - rec.pos.z); sp = clamp(d * 0.55 + (see ? SH.v : 2), 2, top); arr = 3;
    }
    // never up the beach after it
    const o = BD.off({ x: x, z: z }), need = (rec._hullSpec.draft || 0.6) + 0.9;
    if (o < 60 && BD.depthAt(x, z) < need) { const p = seaPoint(BD.angOf({ x: x, z: z }), Math.max(4, o), need); x = p.x; z = p.z; }
    clearWay(rec, x, z, sp); SC.steer(rec, dt, _cl.x, _cl.z, _cl.sp, arr);
  }
  // the man in the bow: finds it, holds on it through the roll, lets go when the water between is clear of people
  function crewPose(rec, b, seat, idx, dt) {
    const T = rec.T; if (!T || b._aboardSeat !== 1 || !b.char || b._haulT > 0) return false;
    b._act = "gun"; b._actW = 0;
    const see = BD.t - T.kt < 1.2, hunter = rec._coastKind === "hunter";
    b.armed = true; if (!b.weapon) b.weapon = hunter ? "Shotgun" : "Rifle";
    const tx = T.kx + SH.vx * 0.12, tz = T.kz + SH.vz * 0.12, dx = tx - b.pos.x, dz = tz - b.pos.z, d = Math.hypot(dx, dz) || 1;
    const rel = wrap(Math.atan2(dx, dz) - rec.heading - (seat.yaw || 0)), free = Math.abs(rel) < 2.5;
    b._lookYaw = (b._lookYaw || 0) + clamp(wrap((see && free ? rel : 0) - (b._lookYaw || 0)), -2.6 * dt, 2.6 * dt);
    if (CBZ.actorReadyPose) CBZ.actorReadyPose(b, dt);
    if (b.char.body) { b.char.body.rotation.x += ((see ? clamp(Math.atan2(1.6, d), 0, 0.5) : 0.1) - b.char.body.rotation.x) * 0.5; CBZ.lockCharacterHips(b.char); }
    if (b._kickT > 0) { b._kickT -= dt; const k = Math.max(0, b._kickT) / 0.18; if (b.char.body) b.char.body.rotation.x -= 0.13 * k; }     // it comes back into the shoulder
    b._poseHeld = false;
    T.fireT -= dt;
    if (!see || !free || !T.see || T.fireT > 0 || Math.abs(wrap(rel - b._lookYaw)) > 0.12) { T.on = 0; return true; }
    if (d > (hunter ? 24 : 55) || SH.back > (hunter ? 3.4 : 1.1)) return true;          // no shot through that much water, and he knows it
    T.on = (T.on || 0) + dt; if (T.on < (hunter ? 0.7 : 0.45)) return true;
    CBZ.actorMuzzle ? CBZ.actorMuzzle(b, _v) : _v.set(b.pos.x, b.pos.y + 1.3, b.pos.z);
    const sp = hunter ? 46 : 620, tof = d / sp, ty = Math.min(SH.y + SH.len * 0.05, BD.seaY(SH.x, SH.z) - 0.02);
    // the shot he takes is the one his hands and the deck give him: the roll and his own sway go into it
    const sway = (hunter ? 0.022 : 0.013) + Math.abs(rec._stab ? rec._stab.phiDot || 0 : 0) * 0.05;
    _w.set(SH.x + SH.vx * tof - _v.x, ty + (hunter ? 0.5 * 9.81 * tof * tof : 0) - _v.y, SH.z + SH.vz * tof - _v.z).normalize();
    _w.x += Math.sin(BD.t * 3.1 + rec.group.id) * sway; _w.y += Math.sin(BD.t * 4.3 + 1) * sway; _w.z += Math.cos(BD.t * 2.7) * sway; _w.normalize();
    for (const o of CBZ.bots) {                             // somebody in the way
      if (o.dead || o === b || o._aboard === rec) continue;
      const ox = o.pos.x - _v.x, oz = o.pos.z - _v.z, al = ox * _w.x + oz * _w.z;
      if (al > 1 && al < d + 6 && Math.abs(ox * _w.z - oz * _w.x) < 1.6) { T.fireT = 0.4; W.heldFire = (W.heldFire || 0) + 1; return true; }
    }
    shoot(hunter ? 1 : 0, _v, _w, sp, rec);
    if (CBZ.muzzleFlash) { try { CBZ.muzzleFlash(_v, { scale: hunter ? 0.8 : 0.6, dir: _w }); } catch (e) {} }
    sfxAt(hunter ? "shoot_shotgun" : "shoot_ranger", b.pos.x, b.pos.z, 0.85);
    W[hunter ? "ironsShot" : "rounds"] = (W[hunter ? "ironsShot" : "rounds"] || 0) + 1;
    T.fireT = hunter ? 6.5 : 2.1 + rnd() * 0.8; T.on = 0;
    b._kickT = 0.18;
    return true;
  }
  // rigging in the sea craft's one line buffer: harpoon lines, drum chains
  function lines(seg) {
    for (const f of fly) if (f.on && f.kind && f.from && f.from.pos) seg(f.p.x, f.p.y, f.p.z, f.from.group.position.x, f.from.group.position.y + 1.1, f.from.group.position.z, 0.75);
    for (const b of barrels) if (!b.loose && SH.a) seg(b.x, b.y, b.z, SH.x, SH.y + SH.len * 0.06, SH.z, 0.7);
    for (const D of drums) {
      const y = D.y; if (D.hooked > 0 && SH.a) { mouth(_v); seg(D.x, y, D.z, _v.x, _v.y, _v.z, 0.25); } else seg(D.x, y, D.z, D.x, y - D.hd + 0.15, D.z, 0.25);
      seg(D.x, y, D.z, D.ax, y - 5, D.az, 0.5);
    }
  }

  // ============================================================
  //  WHAT THE TOWN DECIDES
  // ============================================================
  function onSighting(b, x, z, sure) {
    if (!BD.on) return;
    if (b && b !== W.lastBy) { W.tell = BD.t - (W.tellT || -99) < 9 ? (W.tell || 0) + 1 : 1; W.tellT = BD.t; W.lastBy = b; }
    if (!sure && (W.tell || 0) < 2) return;                  // one person saying shark is one person
    W.lastSure = BD.t; W.rec.len = Math.max(W.rec.len || 0, +SH.len.toFixed(1)); W.rec.name = nameOf(SH.len);
    _p.set(x, 0, z); if (!BD.inTown(_p) || BD.off(_p) > 48) return;       // out there is the boats' business, not the beach's
    W.nearT = BD.t;
    const G0 = BD.slots[0].who;
    if (BD.flag === "green" || BD.flag === "yellow") BD.flag = "purple";
    if (G0 && !G0.dead && G0._coast && G0._coast.act === "tower" && G0._coastOwn && BD.t - (W.blowT || -99) > 14) { W.blowT = BD.t; BD.whistleT = 2.2; BD.call(G0, 135, x, z, "whistle"); }
  }
  function onAttack(b, x, z, n) {
    if (!BD.on) return;
    if (b && b._townT && BD.t - b._townT < 12) return;       // the same swimmer, still
    if (b) b._townT = BD.t;
    if (!n) { W.missing = (W.missing || 0) + 1; W.missT = BD.t + 20; return; }        // nobody saw. Somebody will not come back.
    W.heat++; W.heatT = W.heatT || BD.t; W.lastSure = BD.t; W.rec.len = Math.max(W.rec.len || 0, +SH.len.toFixed(1)); W.rec.name = nameOf(SH.len);
    onSighting(null, x, z, true);
    _p.set(x, 0, z); if (!BD.inTown(_p)) return;             // round the back of the island: the harbor hears, the town beach stays open
    W.attT = BD.t; W.shutT = W.shutT || BD.t + 3.5;
  }
  function decide(dt) {
    // the beach goes by what comes near the beach. A town living on its summer
    // does not stay shut because a boat a mile out still has a fin in sight.
    const quiet = BD.t - W.nearT, bitten = BD.t - W.attT;
    if (W.missT && BD.t > W.missT) { W.missT = 0; if (BD.flag === "green") { BD.flag = "yellow"; W.cool = BD.t; } }
    if (W.shutT && BD.t > W.shutT) {
      W.shutT = 0;
      if (!BD.closed) { BD.closed = true; W.rec.closed = (W.rec.closed || 0) + 1; }        // (the coves round the back still have theirs)
      BD.flag = "red"; W.closeFor = Math.min(75, 32 + W.heat * 7);
    }
    if (BD.closed && bitten > W.closeFor && (quiet > 12 || bitten > W.closeFor * 1.7)) {
      // open again, some days wiser: fewer of them, and nobody far out
      BD.closed = false; BD.flag = "yellow"; W.cool = BD.t; W.opened = (W.opened || 0) + 1; BD.crowd = Math.max(18, 28 - W.heat * 2); if (W.heat >= 2) net.on = true;
    } else if (!BD.closed && BD.flag === "purple" && quiet > 18) { BD.flag = "yellow"; W.cool = BD.t; }
    else if (BD.flag === "yellow" && BD.t - W.cool > 45 + Math.min(4, W.heat) * 15 && quiet > 30) BD.flag = "green";
    // the tower is not left empty: a relief walks on, once it is quiet
    if (quiet > 12) for (let i = 0; i < 2; i++) { const w = BD.slots[i].who; if (w && !w.dead) continue; if ((W.reliefT = (W.reliefT || 0) + dt) > 14) { W.reliefT = 0; const e = BD.entry(); BD.dressed("guard", function () { const b = CBZ.spawnSurvivorBotAt(e.x, e.z); if (b) b._guard = true; }); } break; }
    // the answer, a step at a time, and only while somebody still thinks you are here
    const hot = BD.t - W.lastSure < 70;
    if (hot && W.heat >= 1 && !ANSWER.patrol && BD.t - W.heatT > 14 && BD.t - (W.patrolBack || -99) > 55) launch("patrol");
    if (ANSWER.patrol && W.heat >= 2 && !W.linesOut && drums.length === 0) { W.linesOut = true; ANSWER.patrol.T.marks = 3; }
    if (hot && W.heat >= 2 && !drone.userData.s.on && drone.userData.s.wreck <= 0 && BD.t > (drone.userData.s.again || 0) && (W.droneDown || 0) < 2) { const T = CBZ.sharkSeaScene.tower; drone.position.set(T.x + 5, BD.ground(T.x + 5, T.z) + 0.2, T.z); Object.assign(drone.userData.s, { on: true, t: 0, vx: 0, vz: 0, kx: null, kz: null, told: false }); W.drones = (W.drones || 0) + 1; }
    if (hot && (W.heat >= 3 || W.sunk > 0 && W.heat >= 1) && !ANSWER.hunter && BD.t - (W.hunterBack || -99) > 90) launch("hunter");
    for (const k in ANSWER) {                                 // came with a crew, and is drifting without one
      const r = ANSWER[k]; if (!r || r.crew.length || r._climb && r._climb.length || r._lost.some(function (b) { return b && !b.dead; })) { if (r) r.T.empty = 0; continue; }
      if ((r.T.empty = (r.T.empty || 0) + dt) > 18) { ANSWER[k] = null; W[k + "Back"] = BD.t; r.drive = r.crewPose = null; onLost(r); (W.adrift = W.adrift || []).push(r); }
    }
    if (W.adrift) for (let i = W.adrift.length - 1; i >= 0; i--) { const r = W.adrift[i], c = CBZ.camera.position; if (r.dead || !r.group.parent) W.adrift.splice(i, 1); else if (Math.hypot(c.x - r.pos.x, c.z - r.pos.z) > 60 && CBZ.unseenAge(r, { x: r.pos.x, y: r.pos.y, z: r.pos.z, r: 5, h: 3 })) { W.adrift.splice(i, 1); CBZ.seaCraft.despawn(r); } }
    for (const k in ANSWER) { const r = ANSWER[k]; if (r && (r.dead || r._sinking || r._capsized || !r.group.parent)) { ANSWER[k] = null; W[k + "Back"] = BD.t; } }
  }
  // sea_craft.js: a boat is gone. If it was you, and somebody was aboard to say so, the harbor hears of it
  function onLost(rec) {
    if (rec._toldTown) return; rec._toldTown = true;
    if (!BD.on || !SH.a || !rec._hadCrew || !rec.T && Math.hypot(SH.x - rec.pos.x, SH.z - rec.pos.z) > SH.len + (rec._hullSpec.loa || 6) + 14) return;
    if ((rec._hullSpec.loa || 0) < 4.5) return;                // a man off a kayak is a man off a kayak
    W.sunk++; W.heat++; W.heatT = W.heatT || BD.t; W.rec.boats++; BD.seenT = BD.t; BD.seenX = SH.x; BD.seenZ = SH.z;
    onSighting(null, SH.x, SH.z, true);
  }
  /* The fleet that was already out there: a crew with irons aboard throws
     them at something that is on top of them, the same iron as anybody's.
     Back over the shoulder first (sea_craft.js "throw"), and it leaves the
     hand when the arm comes through. */
  const toss = { b: null, c: null, t: 0 };
  function lookIn(dt) {
    if (toss.b) {
      const b = toss.b, c = toss.c; toss.t -= dt;
      if (b.dead || b._aboard !== c || !SH.a) { toss.b = null; return; }
      if (toss.t > 0) return;
      toss.b = null;
      const d = Math.hypot(SH.x - b.pos.x, SH.z - b.pos.z), sp = 24, tof = d / sp;
      if (d > 26) return;                                    // gone, and he keeps hold of it
      _v.set(b.pos.x, b.pos.y + 1.55, b.pos.z);
      _w.set(SH.x + SH.vx * tof * 0.8 - _v.x, SH.y + 0.5 * 9.81 * tof * tof - _v.y, SH.z + SH.vz * tof * 0.8 - _v.z).normalize();
      const sway = 0.022 + Math.abs(c._stab ? c._stab.phiDot || 0 : 0) * 0.06;
      _w.x += Math.sin(BD.t * 3) * sway; _w.z += Math.cos(BD.t * 2.6) * sway;
      shoot(1, _v, _w.normalize(), sp, c); W.ironsShot = (W.ironsShot || 0) + 1; sfxAt("whoosh", b.pos.x, b.pos.z, 0.7);
      return;
    }
    W.fleetT = (W.fleetT || 0) - dt; if (W.fleetT > 0 || !SH.a || SH.len < 5) return; W.fleetT = 0.5;
    const L = CBZ.seaCraft ? CBZ.seaCraft.list() : [];
    for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (c.T || c._far || c.dead || c._capsized || c._sinking || !(c.alarm > 0.25) || c.crew.length < 2 || !/sportfish|trawler/.test(c.key) || BD.t < (c._ironT || 0)) continue;
      const b = c.crew[1], d = Math.hypot(SH.x - b.pos.x, SH.z - b.pos.z); if (d < 4 || d > 20 || SH.back > 3) continue;
      c._ironT = BD.t + 9; b._throwT = 1.0; toss.b = b; toss.c = c; toss.t = 0.58;
      return;
    }
  }

  // ============================================================
  //  START, TICK, STOP
  // ============================================================
  function im(geo, n, mat) { const m = new THREE.InstancedMesh(geo, mat || BD.mat(), n); m.frustumCulled = false; m.userData.dynamic = true; _m.makeScale(0, 0, 0); for (let i = 0; i < n; i++) m.setMatrixAt(i, _m); G.add(m); return m; }
  function build() {
    G = BD.group(); if (G.userData.answer) return; G.userData.answer = true; netL = null;
    const B = function (x, y, z) { return new THREE.BoxGeometry(x, y, z); }, C = function (a, b, h, n) { return new THREE.CylinderGeometry(a, b, h, n || 10); };
    flagM = [makeFlag(), makeFlag()]; flagM.forEach(function (m) { G.add(m); });
    signMat = new THREE.MeshLambertMaterial({ map: signTexture() });
    signIM = im(B(0.8, 1.0, 0.03), 4, signMat); signIM.name = "closedBoards";
    floatIM = im(BD.merge([[new THREE.SphereGeometry(0.34, 12, 9), 0xe2b21a], [C(0.35, 0.35, 0.1, 12), 0x23282b], [C(0.03, 0.03, 0.9, 6), 0x8a8f90, 0, 0.6, 0], [B(0.02, 0.16, 0.22), 0xc0221c, 0, 0.95, 0.11]]), 3);
    const hook = new THREE.TorusGeometry(0.13, 0.018, 6, 14, 4.2);
    baitIM = im(BD.merge([[hook, 0x9aa0a2, 0, 0.12, 0, 0, 0, 2.2], [C(0.016, 0.016, 0.3, 6), 0x9aa0a2, 0.12, 0.32, 0], [B(0.42, 0.17, 0.09), 0xb9756a, 0, 0, 0], [B(0.13, 0.12, 0.1), 0x7f8c93, -0.25, 0, 0], [B(0.1, 0.24, 0.02), 0x7f8c93, 0.26, 0.02, 0]]), 3);
    barrelIM = im(BD.merge([[C(0.24, 0.24, 0.72, 14), 0xe2b21a], [C(0.255, 0.255, 0.05, 14), 0x2b2f30, 0, 0.2, 0], [C(0.255, 0.255, 0.05, 14), 0x2b2f30, 0, -0.2, 0]]), 4);
    tracerIM = im(BD.merge([[B(0.02, 0.02, 0.9), 0xd9d2b0]]), FLYN);
    ironIM = im(BD.merge([[C(0.014, 0.018, 1.5, 6), 0x5b4a36, 0, 0, -0.5, Math.PI / 2], [new THREE.ConeGeometry(0.04, 0.22, 4), 0x9aa0a2, 0, 0, 0.36, Math.PI / 2]]), FLYN);
    drone = new THREE.Group(); drone.name = "beachDrone"; drone.userData.dynamic = true; drone.userData.s = { on: false, wreck: 0 };
    const parts = [[B(0.3, 0.1, 0.42), 0xd9dcdc], [B(0.1, 0.1, 0.1), 0x15181a, 0, -0.09, 0.16]], arm = B(0.045, 0.035, 0.72); drone.userData.rotors = [];
    parts.push([arm, 0x3a4043, 0, 0.02, 0, 0, 0.8], [arm, 0x3a4043, 0, 0.02, 0, 0, -0.8]);
    drone.add(new THREE.Mesh(BD.merge(parts), BD.mat()));
    const rg = BD.merge([[B(0.34, 0.008, 0.03), 0x22272a]]);
    for (const s of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const r = new THREE.Mesh(rg, BD.mat()); r.position.set(s[0] * 0.26, 0.07, s[1] * 0.25); drone.add(r); drone.userData.rotors.push(r); }
    drone.scale.setScalar(1.5); G.add(drone);
    // the paper rack where the pier meets the sand
    paper = document.createElement("canvas"); paper.width = 256; paper.height = 330;
    const tex = new THREE.CanvasTexture(paper), page = new THREE.MeshLambertMaterial({ map: tex });
    stand = new THREE.Group(); stand.name = "paperRack"; stand.userData.tex = tex;
    stand.add(new THREE.Mesh(BD.merge([[B(0.52, 0.9, 0.4), 0x2f5f8c, 0, 0.45, 0], [B(0.54, 0.05, 0.42), 0x23282b, 0, 0.92, 0], [B(0.06, 0.05, 0.06), 0x9aa0a2, 0.2, 0.55, 0.21]]), BD.mat()));
    const pg = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), page); pg.position.set(0, 0.62, 0.205); stand.add(pg);
    G.add(stand);
  }
  BD.onStart = function () {
    for (const k in W) if (k !== "flagMat") delete W[k];
    town = readTown();
    Object.assign(W, { heat: 0, tell: 0, hoist: 1, lastSure: -99, nearT: -99, attT: -99, cool: 0, sunk: 0, markT: -99, closeFor: 80, rec: { name: null, len: 0, dead: 0, hurt: 0, boats: 0, closed: 0, scar: false } });
    build();
    fly.forEach(function (f) { f.on = false; }); toss.b = null; barrels.length = drums.length = 0; ANSWER.patrol = ANSWER.hunter = null;
    net.on = false; net.up = 0; net.strain = 0; if (net.torn) net.torn.fill(0); Object.assign(drone.userData.s, { on: false, wreck: 0, again: 0 }); drone.visible = false;
    // they remember. A beach that lost people to one of you opens warier.
    const last = town && town.dead ? town.dead : 0;
    if (last) {
      BD.flag = "yellow"; BD.crowd = Math.max(18, 28 - last);
      let less = Math.min(40, 10 + last * 4);                  // the ones who read about it and stayed home
      for (const b of CBZ.bots) if (less > 0 && b._coast && b._coast.job === "stroll" && !b._aboard && BD.inTown(b.pos)) { less--; BD.gone(b, true); }
    }
    dye(flagM[0], FLY[BD.flag][0]); dye(flagM[1], FLY[BD.flag][1]);
    const T = CBZ.sharkSeaScene.tower, a = BD.angOf(T), ca = Math.cos(a), sa = Math.sin(a), sx = -sa, sz = ca;
    SIGNS.length = 0;
    for (let i = 0; i < 2; i++) {
      const hx = T.x - sx * (1.9 + i * 0.25) - ca * 0.6, hz = T.z - sz * (1.9 + i * 0.25) - sa * 0.6, o = BD.point(BD.bearing + 0.13 - i * 0.24, -12.5), oa = BD.angOf(o);
      SIGNS.push({ hx: hx, hz: hz, ox: o.x, oz: o.z, x: hx, z: hz, hyaw: Math.atan2(sx, sz), yaw: Math.atan2(sx, sz), oyaw: Math.atan2(-Math.cos(oa), -Math.sin(oa)), st: "set", fold: 1, dirty: true });
    }
    const pr = BD.point(CBZ.sharkSeaScene.pier.bearing + 0.032, -15), pa = BD.angOf(pr); stand.position.set(pr.x, BD.ground(pr.x, pr.z), pr.z); stand.rotation.y = Math.atan2(Math.cos(pa), Math.sin(pa));
    drawPaper(paper, town); stand.userData.tex.needsUpdate = true;
    if (CBZ.seaCraft) { CBZ.seaCraft.extraLines = lines; CBZ.seaCraft.onLost = onLost; }
  };
  BD.onStop = function () { save(); if (drone) hush(drone.userData.s); if (CBZ.seaCraft) CBZ.seaCraft.extraLines = CBZ.seaCraft.onLost = null; ANSWER.patrol = ANSWER.hunter = null; };
  function save() {
    const r = W.rec; if (!r || W.saved || !(r.dead + r.hurt)) return; W.saved = true;
    r.days = ((town && town.days) || 0) + 1; town = r;
    try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) {}
  }
  BD.save = save;
  BD.onSighting = onSighting; BD.onAttack = onAttack;
  BD.onVictim = function (dead) { if (W.rec) W.rec[dead ? "dead" : "hurt"]++; };
  let slow = 0;
  BD.tick = function (dt) {
    slow -= dt; if (slow <= 0) { slow = 0.25; decide(0.25); }
    flagTick(dt); signTick(dt); drawSigns(); flyTick(dt); barrelTick(dt); drumTick(dt); netTick(dt); droneTick(dt); lookIn(dt);
  };
  CBZ.coastAnswerAudit = function () {
    const o = { flag: BD.flag, flying: flagM.map(function (m) { return m.userData.col; }), hoist: +(W.hoist || 0).toFixed(2), closed: BD.closed, crowd: BD.crowd, drums: drums.length, barrels: barrels.length, net: net.on ? +net.up.toFixed(2) : 0, drone: drone && drone.userData.s.on, patrol: ANSWER.patrol && ANSWER.patrol.T.st, hunter: ANSWER.hunter && ANSWER.hunter.T.st, signs: SIGNS.map(function (s) { return s.st + (Math.hypot(s.x - s.hx, s.z - s.hz) < 0.5 ? ":home" : ":out"); }), town: town, rec: W.rec };
    for (const k in W) if (typeof W[k] === "number") o[k] = +W[k].toFixed(2);
    return o;
  };
  CBZ.coastTest = { W: W, ANSWER: ANSWER, drums: drums, barrels: barrels, net: net, fly: fly, launch: launch, dropDrum: dropDrum, shoot: shoot, drone: function () { return drone; } };
})();

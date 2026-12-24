/* ============================================================
   city/nighttorches.js — OTHER PEOPLE'S LIGHTS. (Gang City, Frontier)

   Owner: "better darkness which makes flashlights matter". A dark street where
   only you carry a light is a dark street for one. After dark, where there is
   no lamp to see by:

     AN OFFICER, A SOLDIER, A GUARD  has a torch in his fist (the one torch
       model, held by the same grip the player's is). On his beat it lights the
       ground ahead of him; searching, it sweeps, and he puts it on whatever he
       has found. With a gun drawn the light is on the gun: no second hand.
     ABOUT THREE IN TEN WHO ARE OUT  light their way with a phone held out in
       front, the weak, wide light everybody has.
     AND THEY TURN IT ON YOU. Somebody who meets you in the dark lifts his
       light to see who it is, holds it a couple of seconds and lowers it.
       Never at arm's length (a torch in the face there is a weapon) and not
       again for a good while.

   A light is light: every beam here is a record in CBZ.nightSight.beams, so a
   man caught in one is lit for EVERY eye (systems/nightsight.js), you are lit
   when one of them is on you, and the man who holds it is the easiest man on
   the street to see.

   WHAT IT COSTS. Only the nearest few carry one you can see (SLOTS: 3 on a
   phone, 4 on a tablet, 7 on a desktop), picked twice a second; a slot is
   built once and handed from man to man: two draws of torch, one of air, one
   of pool, one of glare. By day, or with nobody near in the dark, one early
   return. And ONE real lamp (never more, inside core/lightpin.js's budget,
   behind the player's own pair) goes to whichever torch or whichever passing
   car's headlights matter most where you are, faded out before it moves, so
   the road and the man in front of an oncoming car are really lit by it. On a
   phone, whose whole budget is one spot, your own light has it first.

   No dice: who carries, when he looks and which way he sweeps come from his
   name and the clock.
     CBZ.nightTorches.state()   numbers (tools/night-check.mjs)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.nightSight || !CBZ.onAlways) return;
  const NS = CBZ.nightSight;
  const SLOTS = CBZ.deviceClass === "phone" ? 3 : CBZ.deviceClass === "tablet" ? 4 : 7;
  const FAR = CBZ.isMobileDevice ? 38 : 58;       // m from the lens a man's light is drawn at
  const ARMY_FAR = 95;                              // (soldiers who come for you: their lights are what you see of them first)
  const DARK_DUTY = 0.50, DARK_CIV = 0.24;        // lit less than this and he wants a light (nightsight.js 0..1)
  const CIV_SHARE = 0.30;

  // kind -> what the light is like: colour, pool gain/radius, air, reach
  const LIGHT = {
    torch: { color: 0xeaf4ff, pool: 0.40, spread: 0.24, air: 0.16, reach: 26, half: 0.36, real: 3.3, angle: 0.54, dist: 60 },
    gun:   { color: 0xf4f8ff, pool: 0.38, spread: 0.20, air: 0.15, reach: 28, half: 0.32, real: 3.3, angle: 0.48, dist: 62 },
    phone: { color: 0xe6eeff, pool: 0.17, spread: 0.46, air: 0.04, reach: 10, half: 0.60, real: 0.8, angle: 0.98, dist: 16 },
  };

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function hash(p, salt) {
    const s = p.name || p.id || "";
    let h = 2166136261 ^ (salt | 0);
    for (let i = 0; i < String(s).length; i++) { h ^= String(s).charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  function night() { return CBZ.game && CBZ.game.mode === "city" && (CBZ.nightAmount || 0) > 0.55; }

  /* ================================================================ WHO */
  function onDuty(p) {
    return p.kind === "cop" || p.kind === "guard" || p.kind === "security" || p.kind === "military" || !!p.armyUnit || !!p.milRank || !!p.organization;
  }
  function able(p) {
    if (!p || p.dead || p.ko > 0 || p.culled || p.inCar || p.enterT > 0 || p._npcAttached || p.sitting || p.asleep) return false;
    const ch = p.char;
    if (!ch || !ch.parts || !p.group || !p.group.visible || !p.pos) return false;
    return !(ch.sitting || ch.cuffed || ch.surrender || ch.handsUp || ch.traversePose || ch.carryPose || ch.verbHold || ch.slidePose);
  }
  // "torch" | "gun" | "phone" | null: what this man would light his way with
  function lightOf(p) {
    if (p._inDark) return p.armed ? "gun" : onDuty(p) ? "torch" : "phone";       // (nobody goes down there without one: city/prestunnel.js)
    if (onDuty(p)) return p.armed ? "gun" : "torch";
    if (p.armed || p.vagrant || p.child || p.reportState === "phone" || p.state === "film") return null;
    return hash(p, 0x70ac) < CIV_SHARE ? "phone" : null;
  }

  /* ================================================================ A SLOT */
  let glareTex = null;
  function glare() {
    if (glareTex) return glareTex;
    const S = 64, c = document.createElement("canvas"); c.width = c.height = S;
    const x = c.getContext("2d"), gr = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.10, "rgba(250,252,255,0.8)");
    gr.addColorStop(0.32, "rgba(230,240,255,0.16)"); gr.addColorStop(1, "rgba(220,234,255,0)");
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    glareTex = new THREE.CanvasTexture(c);
    if (CBZ.texKeep) CBZ.texKeep(glareTex);
    return glareTex;
  }
  const slots = [];
  function build() {
    if (slots.length || !CBZ.softPoolMaterial || !CBZ.softBeamMaterial || !CBZ.unitBeamGeometry || !CBZ.buildStreetFlashlight) return slots.length > 0;
    const poolGeo = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < SLOTS; i++) {
      const cone = new THREE.Mesh(CBZ.unitBeamGeometry(0.012), CBZ.softBeamMaterial(0xeaf4ff, 0));
      const pool = new THREE.Mesh(poolGeo, CBZ.softPoolMaterial(0xeaf4ff, 0));
      const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glare(), color: 0xf2f7ff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      cone.renderOrder = 3; pool.renderOrder = 2; flare.renderOrder = 4;
      for (const m of [cone, pool, flare]) { m.visible = false; m.frustumCulled = false; m.userData.mover = true; m.raycast = function () {}; CBZ.scene.add(m); }
      const S = {
        who: null, kind: null, k: 0, out: 0, cone: cone, pool: pool, flare: flare, torch: null, phone: null,
        yaw: 0, pitch: -0.25, look: 0, rest: 0, met: 0, cast: 0, len: 10, side: 1,
        dx: 0, dy: 0, dz: 1, hit: { hit: false, wall: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 },
        beam: { on: false, ox: 0, oy: 0, oz: 0, x: 0, y: 0, z: 0, wall: false, reach: 20, cos: 0.93 },
      };
      NS.beam(S.beam);
      slots.push(S);
    }
    return true;
  }
  // let go of a man: his hand opens, the light goes out
  function drop(S) {
    const p = S.who, ch = p && p.char;
    if (ch) {
      if (S.kind === "torch" && CBZ.torchHold) CBZ.torchHold.release(ch, S.side);
      if (S.kind === "phone" && ch._phoneHold === "film" && CBZ.human && CBZ.human.phoneHold) { try { CBZ.human.phoneHold.release(ch, "r"); } catch (e) {} }
    }
    if (p) p._nightLight = null;
    if (S.torch) { S.torch.visible = false; if (S.torch.parent) S.torch.parent.remove(S.torch); }
    if (S.phone) { S.phone.visible = false; if (S.phone.parent) S.phone.parent.remove(S.phone); }
    S.cone.visible = S.pool.visible = S.flare.visible = false;
    S.beam.on = false;
    S.who = null; S.kind = null; S.k = 0; S.cast = 0;
  }
  function take(S, p, kind) {
    const L = LIGHT[kind];
    S.who = p; S.kind = kind; S.k = 0; S.look = 0; S.cast = 0; S.len = 6;
    S.rest = 1 + 4 * hash(p, 0x11);
    S.met = p._nightMet || 0;
    S.yaw = p.group.rotation.y; S.pitch = -0.3;
    S.side = 1;
    S.cone.material.color.setHex(L.color); S.pool.material.color.setHex(L.color);
    S.beam.reach = L.reach; S.beam.cos = Math.cos(L.half);
    p._nightLight = kind;
  }

  /* ---- the nearest few who need one, twice a second ----------------------- */
  const _pick = [], _pd = [];
  let pickN = 0;
  function offer(p, d2) {
    let i = pickN;
    if (i >= SLOTS) { if (d2 >= _pd[SLOTS - 1]) return; i = SLOTS - 1; } else pickN++;
    while (i > 0 && _pd[i - 1] > d2) { _pick[i] = _pick[i - 1]; _pd[i] = _pd[i - 1]; i--; }
    _pick[i] = p; _pd[i] = d2;
  }
  function wants(p, cam) {
    if (!p.pos) return Infinity;
    const dx = p.pos.x - cam.x, dz = p.pos.z - cam.z, d2 = dx * dx + dz * dz;
    if (d2 > (p.armyUnit ? ARMY_FAR * ARMY_FAR : FAR * FAR) || !able(p)) return Infinity;        // (nearly everybody is too far: ask that first)
    const kind = lightOf(p);
    if (!kind) return Infinity;
    // how dark it is where he stands, his own light left out of it
    const lit = p._inDark ? 0 : NS.rig.level(p.pos.x, p.pos.z), have = p._nightLight ? 0.10 : 0;
    if (lit > (kind === "phone" ? DARK_CIV : DARK_DUTY) + have) return Infinity;
    // a man on duty outranks a passer-by twice as near; whoever has one keeps it
    return d2 * (kind === "phone" ? 4 : 1) * (p._nightLight ? 0.7 : 1);
  }
  let round = 0;
  /* A thousand people asked how dark it is where they stand was 22 ms of the frame of nightfall, and six men opening their
     fists round a torch another 20 (looks/tour/bl4, 24 Dec 2026): so many in a step as go into a millisecond and a half, and
     one man a step gets his light. */
  function* chooseSteps(cam) {
    const due = CBZ.pacer(1.5); pickN = 0; round++;
    for (const list of [CBZ.cityArmy, CBZ.cityCops, CBZ.cityPeds]) {
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p || p._nlRound === round) continue;                  // (a man can stand on both lists)
        p._nlRound = round;
        const d = wants(p, cam);
        if (d < Infinity) offer(p, d);
        if ((i & 7) === 7 && due()) { yield; due(true); }
      }
    }
    for (const S of slots) {
      if (!S.who) continue;
      let keep = false;
      for (let i = 0; i < pickN; i++) if (_pick[i] === S.who) { keep = able(S.who) && lightOf(S.who) === S.kind; if (keep) _pick[i] = null; break; }
      if (!keep) drop(S);
    }
    for (let i = 0; i < pickN; i++) {
      const p = _pick[i]; _pick[i] = null;
      if (!p) continue;
      for (const S of slots) if (!S.who) { if (able(p) && lightOf(p)) { take(S, p, lightOf(p)); yield; } break; }
    }
  }

  /* ================================================================ WHERE HE POINTS IT */
  function wrap(a) { return a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2)); }
  function aim(S, p, dt, now) {
    const P = CBZ.player;
    const face = p.group.rotation.y, t = now * 0.001 + 40 * hash(p, 0x33);
    const duty = S.kind !== "phone";
    let yaw = face, pitch = duty ? -0.20 : -0.34, rate = 3.2;       // the ground a few steps ahead
    let px = 0, pz = 0, d = 1e9;
    if (P && P.pos && !P.dead) { px = P.pos.x - p.pos.x; pz = P.pos.z - p.pos.z; d = Math.sqrt(px * px + pz * pz); }
    const level = P && P.pos && Math.abs(P.pos.y - p.pos.y) < 5;
    const mark = p.curTarget || p.npcTarget || null;
    if (duty && mark && mark.pos && p.sees !== false && !mark.dead) {
      // the man he is after, held
      const mx = mark.pos.x - p.pos.x, mz = mark.pos.z - p.pos.z, md = Math.hypot(mx, mz);
      if (md < LIGHT[S.kind].reach + 8 && md > 2.2) { yaw = Math.atan2(mx, mz); pitch = Math.atan2((mark.pos.y || 0) + 1.15 - p.pos.y - 1.3, md); rate = 8; }
    } else if (duty && (p.searchT > 0 || p.npcSearch)) {
      // working a search: side to side, near and far, no two men in step
      yaw = face + 0.75 * Math.sin(t * 1.25) + 0.18 * Math.sin(t * 3.1);
      pitch = -0.11 + 0.10 * Math.sin(t * 0.83); rate = 5;
    } else {
      yaw = face + (duty ? 0.30 : 0.10) * Math.sin(t * 0.55);
      if (S.look > 0) {
        S.look -= dt;
        if (d < 24 && level) { yaw = Math.atan2(px, pz); pitch = Math.atan2(P.pos.y + 1.2 - p.pos.y - 1.3, Math.max(1, d)); rate = 6; }
        // …and down to your feet as he lets you go
        if (S.look < 0.6) pitch -= 0.25;
      } else {
        S.rest -= dt;
        // he has met you in the dark: who is that?
        if (S.rest <= 0 && level && d > 2.8 && d < (duty ? 17 : 12) && Math.abs(wrap(Math.atan2(px, pz) - face)) < 1.25 &&
            (!CBZ.clearLineOfFire || CBZ.clearLineOfFire(p.pos.x, p.pos.y + 1.4, p.pos.z, P.pos.x, P.pos.y + 1.2, P.pos.z))) {
          S.met++; p._nightMet = S.met;
          S.look = 1.6 + 1.8 * hash(p, 0x200 + S.met);
          S.rest = (duty ? 9 : 22) + 14 * hash(p, 0x300 + S.met);
        } else if (S.rest <= 0) S.rest = 0.4;
      }
    }
    // never more than a neck and a shoulder off the way he faces
    const off = Math.max(-1.35, Math.min(1.35, wrap(yaw - face)));
    S.yaw += wrap(face + off - S.yaw) * Math.min(1, dt * rate);
    S.pitch += (pitch - S.pitch) * Math.min(1, dt * rate);
    const c = Math.cos(S.pitch);
    S.dx = Math.sin(S.yaw) * c; S.dy = Math.sin(S.pitch); S.dz = Math.cos(S.yaw) * c;
  }

  /* ================================================================ ONE MAN'S LIGHT, EVERY FRAME */
  const _C = new THREE.Vector3(), _d = new THREE.Vector3(), _eh = new THREE.Vector3(), _o = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
  function hold(S, p, dt) {
    const ch = p.char, sc = p.group.scale.y || 1, yaw = p.group.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;            // forward, his right
    _d.set(S.dx, S.dy, S.dz);
    // where the light is if his hands are out of reach of this: chest, just ahead
    _o.set(p.pos.x + fx * 0.42 + rx * 0.14, p.pos.y + 1.28 * sc, p.pos.z + fz * 0.42 + rz * 0.14);
    if (S.kind === "gun") {                                                     // the light on the gun, down its line
      _o.set(p.pos.x + fx * 0.62 + rx * 0.10, p.pos.y + 1.36 * sc, p.pos.z + fz * 0.62 + rz * 0.10);
      return;
    }
    const run = (p.speed || 0) > 3.4;
    S.k += ((run ? 0 : 1) - S.k) * Math.min(1, dt * 6);                         // at a run it swings with his arm
    if (S.kind === "torch" && CBZ.torchHold) {
      if (!S.torch) S.torch = CBZ.buildStreetFlashlight();
      const hand = CBZ.torchHold.carry(ch, S.side, yaw, _C, _eh) && CBZ.torchHold.hand(ch, S.side, _C, _d, _eh, S.k, S.torch);
      if (hand) {
        S.torch.visible = true;
        S.torch.updateWorldMatrix(true, false);
        _o.copy(S.torch.userData.beamOrigin).applyMatrix4(S.torch.matrixWorld);
      } else S.torch.visible = false;
      return;
    }
    const H = CBZ.human;
    if (S.kind === "phone" && H && H.phoneHold && H.phoneSeat && !run) {
      if (!S.phone && CBZ.phoneBuildProp) { try { S.phone = CBZ.phoneBuildProp(); } catch (e) { S.phone = null; } }
      if (S.phone && H.phoneHold(ch, "film", { arm: "r", k: S.k }) != null) {
        H.phoneSeat(ch, S.phone, { arm: "r" });
        S.phone.visible = true;
        S.phone.updateWorldMatrix(true, false);
        _o.set(0, 0.05, -0.01).applyMatrix4(S.phone.matrixWorld).addScaledVector(_d, 0.1);
      }
    }
  }
  function show(S, p, cam, dt, i) {
    const L = LIGHT[S.kind], B = S.beam, TB = CBZ.torchBeam, H = S.hit;
    const cx = cam.x - _o.x, cy = cam.y - _o.y, cz = cam.z - _o.z, cd = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1;
    // where it lands: one frame in two close by, one in five further off (the
    // spot itself follows his hand every frame, at the distance last found)
    if (TB && --S.cast <= 0) {
      S.cast = cd < 14 ? 2 : 5;
      TB.cast(_o.x, _o.y, _o.z, S.dx, S.dy, S.dz, L.reach, p.pos.y, H);
      S.len = H.t;
      if (H.hit && H.t > 0.3) {
        const cosI = TB.lay(S.pool, H, S.dx, S.dy, S.dz, Math.max(0.3, H.t * L.spread));
        S.out = L.pool / (1 + (H.t / 8) * (H.t / 8)) * (0.5 + 0.5 * cosI);
      } else S.out = 0;
    }
    B.on = true; B.wall = !!(H.hit && H.wall);
    B.ox = _o.x; B.oy = _o.y; B.oz = _o.z;
    B.x = _o.x + S.dx * S.len; B.y = _o.y + S.dy * S.len; B.z = _o.z + S.dz * S.len;
    // the pool stands in for a real lamp; whoever has the real one needs little
    const fade = clamp01(((p.armyUnit ? ARMY_FAR : FAR) - cd) / 10) * (S.kind === "torch" ? Math.max(0.4, S.k) : 1);
    S.pool.material.opacity = S.out * fade * (OTHER.of === S ? 0.35 : 1);
    S.pool.visible = S.pool.material.opacity > 0.004;
    const len = Math.max(0.5, Math.min(S.len, 18)), r = len * L.spread * 0.8;
    S.cone.position.copy(_o);
    S.cone.quaternion.copy(_q.setFromUnitVectors(_up, _d));
    S.cone.scale.set(r, len, r);
    S.cone.material.opacity = Math.min(0.5, L.air * fade * (1 + 2.4 * (TB && TB.airThick ? TB.airThick() : 0)));
    S.cone.visible = S.cone.material.opacity > 0.004;
    // looking into it: a point from any side, a glare down the barrel
    const into = Math.max(0, (S.dx * cx + S.dy * cy + S.dz * cz) / cd), g8 = Math.pow(into, 10);
    S.flare.position.set(_o.x + S.dx * 0.03, _o.y + S.dy * 0.03, _o.z + S.dz * 0.03);
    const s = (S.kind === "phone" ? 0.22 : 0.30) + g8 * Math.min(2.6, 0.5 + cd * 0.09) * (S.kind === "phone" ? 0.45 : 1);
    S.flare.scale.set(s, s, 1);
    S.flare.material.opacity = (into > 0 ? 0.35 + 0.65 * g8 : 0.10) * fade;
    S.flare.visible = true;
  }

  /* ================================================================ THE ONE REAL LAMP
     Whatever light that is not yours matters most where you are: a beam you
     stand in, else the nearest pair of headlights or torch thrown across what
     you see. Chosen four times a second, faded down before it jumps. */
  const OTHER = { light: null, target: null, of: null, next: null, k: 0, t: 0 };
  const CAR = { color: 0xfff0d2, real: 4.2, angle: 0.64, dist: 74 };    // dipped: core/renderer.js LAMP_DECAY.dip
  function otherLamp() {
    if (OTHER.light) return OTHER.light;
    const l = OTHER.light = new THREE.SpotLight(0xffffff, 0, 40, 0.3, 0.9, 2.6);
    l.castShadow = false; l.visible = false; l.userData.mover = true;
    OTHER.target = new THREE.Object3D(); OTHER.target.userData.mover = true;
    l.target = OTHER.target;
    CBZ.scene.add(l); CBZ.scene.add(OTHER.target);
    return l;
  }
  function chooseOther(cam) {
    const P = CBZ.player && CBZ.player.pos;
    let best = null, bs = 46;                                    // metres, near enough: past that it lights nothing you look at
    for (const S of slots) {
      if (!S.who || S.kind === "phone") continue;
      let s = Math.hypot(S.beam.x - cam.x, S.beam.z - cam.z);
      if (P && NS.inBeam(S.beam, P.x, P.z, P.y)) s *= 0.25;
      if (S === OTHER.of) s *= 0.75;
      if (s < bs) { bs = s; best = S; }
    }
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c._lampsOn || !c.pos || !c.group || c.player || (CBZ.player && CBZ.player._vehicle === c && CBZ.player.driving)) continue;
      const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
      const x = c.pos.x + fx * 12, z = c.pos.z + fz * 12;          // the road it lights
      let s = Math.hypot(x - cam.x, z - cam.z);
      if (s > 60) continue;
      if (P) { const dx = P.x - c.pos.x, dz = P.z - c.pos.z, f = dx * fx + dz * fz; if (f > 1 && f < 34 && Math.abs(dx * fz - dz * fx) < 2 + f * 0.4) s *= 0.25; }
      if (c === OTHER.of) s *= 0.75;
      if (s < bs) { bs = s; best = c; }
    }
    OTHER.next = best;
  }
  function driveOther(cam, dt) {
    OTHER.t -= dt;
    if (OTHER.t <= 0) { OTHER.t = 0.25; chooseOther(cam); }
    const same = OTHER.of && OTHER.of === OTHER.next && (OTHER.of.beam ? OTHER.of.who : !OTHER.of.dead);
    OTHER.k = same ? Math.min(1, OTHER.k + dt * 5) : Math.max(0, OTHER.k - dt * 7);
    if (!same && OTHER.k <= 0) {
      OTHER.of = OTHER.next;
      if (!OTHER.of) { if (OTHER.light) { OTHER.light.visible = false; OTHER.light.intensity = 0; } return; }
      const l = otherLamp(), L = OTHER.of.beam ? LIGHT[OTHER.of.kind] || LIGHT.torch : CAR;
      l.color.setHex(L.color); l.angle = L.angle; l.distance = L.dist; l.decay = OTHER.of.beam ? 2.4 : (CBZ.LAMP_DECAY ? CBZ.LAMP_DECAY.dip : 3.2); l.penumbra = 1;
    }
    const l = OTHER.light, o = OTHER.of;
    if (!l || !o) return;
    if (o.beam) {
      if (!o.who) { OTHER.k = 0; l.visible = false; l.intensity = 0; return; }
      const L = LIGHT[o.kind] || LIGHT.torch, near = Math.min(1, 0.35 + 0.65 * o.len / 7);
      l.position.set(o.beam.ox, o.beam.oy, o.beam.oz);
      OTHER.target.position.set(o.beam.ox + o.dx * 8, o.beam.oy + o.dy * 8, o.beam.oz + o.dz * 8);
      l.intensity = L.real * near * OTHER.k;
    } else {
      const D = o.group && o.group.userData && o.group.userData.vehicleDims, half = (D && D.length ? D.length / 2 : 2.2) + 0.15;
      const fx = Math.sin(o.heading), fz = Math.cos(o.heading), y = o.group ? o.group.position.y : 0;
      // one lamp smashed (city/carlamps.js _lampSide: +1 only the left burns, -1 only the right): the light is that one's
      const side = (o._lampSide || 0) * (D && D.width ? D.width : 1.9) * 0.37;
      l.position.set(o.pos.x + fx * half + fz * side, y + 0.66, o.pos.z + fz * half - fx * side);
      OTHER.target.position.set(l.position.x + fx * 10, y + 0.36, l.position.z + fz * 10);
      l.intensity = CAR.real * OTHER.k * (o._lampsOn ? (side ? 0.55 : 1) : 0);
    }
    l.visible = l.intensity > 0.01;
    l.updateMatrixWorld(); OTHER.target.updateMatrixWorld();
  }

  /* ================================================================ THE TICK
     54.8: after every body has been posed for this frame (peds 34, police 35,
     the gun hands 54.6) and after the player's own light (54.7). */
  let chooseT = 0, live = false, choosing = null;
  function off() {
    if (!live) return;
    live = false; choosing = null;
    for (const S of slots) if (S.who) drop(S);
    if (OTHER.light) { OTHER.light.visible = false; OTHER.light.intensity = 0; }
    OTHER.of = OTHER.next = null; OTHER.k = 0;
  }
  CBZ.onAlways(54.8, function (dt) {
    if (!night()) { off(); return; }
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam || !build()) return;
    live = true;
    dt = dt > 0 ? Math.min(dt, 0.1) : 0;
    chooseT -= dt;
    if (!choosing && chooseT <= 0) { chooseT = 0.5; choosing = chooseSteps(cam); }
    if (choosing && choosing.next().done) choosing = null;
    const now = CBZ.now || 0;
    if (CBZ.softBeamTime) CBZ.softBeamTime.value = now * 0.001;    // the drift in the dust of every beam
    for (let i = 0; i < slots.length; i++) {
      const S = slots[i], p = S.who;
      if (!p) continue;
      if (!able(p) || lightOf(p) !== S.kind) { drop(S); continue; }
      aim(S, p, dt, now);
      hold(S, p, dt);
      show(S, p, cam, dt, i);
    }
    driveOther(cam, dt);
  });

  // (behind the card, whatever the hour: the first dusk has enough to do)
  if (CBZ.beforePlay) CBZ.beforePlay(function* () {
    if (!CBZ.game || CBZ.game.mode !== "city" || !CBZ.scene) return;
    build(); yield;
    for (const S of slots) if (!S.torch && CBZ.buildStreetFlashlight) { S.torch = CBZ.buildStreetFlashlight(); S.torch.visible = false; yield; }
    if (CBZ.fpHands && CBZ.fpHands.bodyHandGeometry) for (const lod of [1, 0]) { CBZ.fpHands.bodyHandGeometry(1, "torch", lod); yield; }      // (the fist round it)
  });

  // the street's one real lamp, as a beam record (city/beamshadows.js: what it
  // lights throws a shadow)
  const LAMP = { on: false, ox: 0, oy: 0, oz: 0, x: 0, y: 0, z: 0, wall: false, reach: 0, cos: 0.9, kind: null, holder: null };
  function lampRecord() {
    const l = OTHER.light, o = OTHER.of;
    LAMP.on = !!(live && l && o && l.visible && OTHER.k > 0.3);
    if (!LAMP.on) return LAMP;
    const T = OTHER.target.position, P = l.position;
    LAMP.ox = P.x; LAMP.oy = P.y; LAMP.oz = P.z;
    if (o.beam) { LAMP.x = o.beam.x; LAMP.y = o.beam.y; LAMP.z = o.beam.z; LAMP.wall = o.beam.wall; LAMP.reach = o.beam.reach; LAMP.kind = o.kind; LAMP.holder = o.who; }
    else { LAMP.x = P.x + (T.x - P.x) * 3; LAMP.y = P.y; LAMP.z = P.z + (T.z - P.z) * 3; LAMP.wall = false; LAMP.reach = 45; LAMP.kind = "car"; LAMP.holder = null; }
    LAMP.cos = Math.cos(l.angle * 0.62);
    return LAMP;
  }

  CBZ.nightTorches = {
    slots: SLOTS,
    lamp: lampRecord,
    state: function () {
      const by = { torch: 0, gun: 0, phone: 0 }; let on = 0, looking = 0;
      for (const S of slots) if (S.who) { on++; by[S.kind]++; if (S.look > 0) looking++; }
      return { on: on, cap: SLOTS, by: by, looking: looking, realLamp: OTHER.of ? (OTHER.of.beam ? OTHER.of.kind : "car") : null, realK: +OTHER.k.toFixed(2) };
    },
  };
})();

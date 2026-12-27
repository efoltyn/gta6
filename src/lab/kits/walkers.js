/* lab kit "walkers": how people walk, start, stop, turn, pass and touch.

   Every body is the shipped rig (CBZ.human.build + dress), moved by CBZ.moves,
   kept apart by CBZ.humanContact, posed by CBZ.animChar: the loop every mode
   runs. Nothing here poses anybody.

   params: scene   parade    ten different people walk along +X in one line
                   stride    one of them (who=0..9) or the first `n` walk past,
                             for a strip through one stride
                   street    a pavement 4.4 m wide, `n` people both ways, some
                             in twos (n=26, seed=)
                   hill      up, down and across a slope (deg=18), sink= cm it gives (snow, sand)
                   bump      YOU walk or run (run=1) into one (who=one), a pair
                             (pair), somebody walking at you (oncoming), a
                             standing crowd (crowd), a man's back (back)
                   meet      two people walk at each other, `off` m off line
                   gostop    three people start, walk, stop, turn about
                   passage   two people meet between two walls `wide` m apart (1.3)
                   door      `n` people (14) come out of one door and go their ways
                   stairs    up a flight and down the other side, and a ramp
                   stand     ten people stand about
                   yard      what men with nothing to do do with their bodies: knee
                             bends, boxing the air, stretching (entities/npclife.js)
                   gesture   one of each thing entities/jostle.js does to a body
                             (say=1 sorry, 2 what, 3 hand to the shoulder: all nine)
                   rows      `n` people of the instanced crowd (entities/crowdgpu.js)
                             in one line, as a street, a march and the far view draw them
           speed   m/s (default: each his own)
           cast    as in the humans kit, replaces the ten (+trait: tough, tired, phone, case, drunk, or a walk's own name)
           style   everybody walks this one (CBZ.walkStyle.list)
   probe:  foot slip, closest passes, contact tiers, ms a body a frame. */
CBZ.lab.kit("walkers", {
  about: "everyday movement: a parade of ten walkers, one stride, a busy pavement, bumps, starts and stops, stairs, standing about",
  uses: ["player"],
  files: ["src/entities/character.js", "src/entities/gait.js", "src/entities/moves.js", "src/entities/moves_posture.js", "src/entities/poses.js",
    "src/systems/fphands.js", "src/entities/heritage.js", "src/entities/footwear.js", "src/entities/headwear.js", "src/city/clothes.js", "src/city/outfits.js",
    "src/systems/humancontact.js", "src/systems/verbs.js", "src/systems/verbs_strike.js", "src/entities/meleeposes.js", "src/systems/bodyfall.js",
    "src/systems/bodymove.js", "src/systems/reactions.js", "src/systems/facial.js", "src/systems/voice.js", "src/entities/crowdgpu.js", "src/entities/npclife.js"],
  symbols: ["crowdGPU", "human", "carry", "itemAssetBaked", "carryItems", "animChar", "moves", "humanContact", "jostle", "npcLife", "faceMood", "verbs", "cityOutfitCatalog", "cityApplyClothes", "makeGrid"],
  params: { scene: "parade", n: 26, seed: 1 },
  duration: 6,
  setup: function (W, P) {
    const SKIN = [0xf3d2bd, 0xe8b996, 0xd4a07a, 0xb98262, 0x9a6648, 0x7a4c34, 0x5c3826, 0x3e271b];
    const HAIR = [0x1a1410, 0x3a2418, 0x0e0c0a, 0x6a4a2a, 0x8a8a8a, 0x2b2018, 0x9a6a30, 0xd8d0c0];
    // sex-physique-skin-outfit-age~hair^beard!shoes+trait:  what the game knows about each of them
    const TEN = [
      "m-average-2-street-34~short^stubble",
      "f-average-1-exec_navy-31~long!court",
      "m-obese-2-street-46~crop",
      "m-slim-0-street-76~short",
      "m-muscular-7-puffer-27~buzz^full+tough",
      "f-stocky-6-street-69~bob",
      "m-athletic-3-soldier-26~buzz",
      "f-slim-3-scrubs-41~bun+tired",
      "m-average-4-office-43~crop^moustache+case",
      "f-slim-0-street-22~pony+phone",
    ];
    const WALK = (CBZ.walkStyle && CBZ.walkStyle.list) || {};
    const rnd = (function () { let s = (Math.imul(+P.seed || 1, 2654435761) >>> 0) || 1; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; })();
    const cast = P.cast ? String(P.cast).split(",") : TEN;
    const all = W.people = [];
    const YAW = Math.PI / 2;                       // +X is where everybody goes
    const S = String(P.scene || "parade");

    function build(spec, i) {
      const s = String(spec).trim(), pick = function (re) { return (re.exec(s) || [])[1] || null; };
      const hair = pick(/~(\w+)/), beard = pick(/\^(\w+)/), shoes = pick(/!(\w+)/), trait = pick(/\+(\w+)/);
      const f = s.replace(/[~^!+].*$/, "").split("-");
      const sex = f[0] === "f" ? "f" : "m", age = f[4] ? +f[4] : 30;
      const c = { build: sex, physique: f[1] || "average", skin: SKIN[(+f[2] || 0) & 7], hair: HAIR[age > 60 ? 7 : ((+f[2] || 0) & 7) > 3 ? i % 3 : (i * 3) & 7], longHair: sex === "f", age: age };
      if (hair) c.hairStyle = hair;
      if (beard) c.beard = beard;
      const ch = CBZ.human.build(c);
      try { CBZ.human.dress(ch, f[3] || "street"); } catch (e) { W.event("cast", "undressed: " + e.message); }
      if (shoes && CBZ.footwear) CBZ.footwear.restyle(ch, { footwear: shoes }, { shoes: 0x17151a });
      if (CBZ.walkStyle) CBZ.walkStyle.know(ch, { age: age, tough: trait === "tough" ? 0.9 : 0, tired: trait === "tired" ? 1 : 0, drunk: trait === "drunk" ? 1 : 0, soldier: f[3] === "soldier" ? 1 : 0, style: P.style || (WALK[trait] ? trait : null), seed: +P.seed * 31 + i });
      if (trait === "phone" && CBZ.setCharPose) CBZ.setCharPose(ch, "phoneWalk");
      if (trait === "case" && CBZ.carry) CBZ.carry(ch, CBZ.carry.model("briefcase"), { side: "l", now: true });
      return ch;
    }
    let seq = 0;
    function person(spec, x, z, yaw, o) {
      o = o || {};
      const i = seq++, ch = build(spec, i), g = ch.group;
      g.position.set(x, 0, z); g.rotation.y = yaw; W.scene.add(g);
      if (o.phase != null) ch.phase = o.phase;
      const a = Object.assign({ char: ch, group: g, pos: g.position, hp: 100, maxHp: 100, dead: false, ko: 0, name: "p" + i, id: "p" + i, kind: "civilian",
        target: new THREE.Vector3(x, 0, z), speed: 0, want: 0, radius: 0.36, pause: 0, state: "walk", controlled: false }, o);
      all.push(a); return a;
    }
    const pace = function (i) { return P.speed ? +P.speed : [1.38, 1.36, 1.12, 0.78, 1.30, 0.80, 1.52, 1.08, 1.50, 1.02][i % 10]; };

    /* ---- the loop every mode runs ---------------------------------------- */
    const nbr = [], mo = { speed: 0, stop: 0.3, radius: 0.32, face: null, strafe: false, lod: 0, nbrs: nbr, nbrN: 0, leg: false };
    const M = CBZ.moves, me = { pos: null, _p: true, isPlayer: true, r: 0.55 }, list = [];
    let youIn = false;
    CBZ.onUpdate(22, function (dt) {
      for (let i = 0; i < all.length; i++) {
        const a = all[i], ch = a.char, p = a.pos;
        if (a.dead || (ch.fall && ch.fall.on) || (CBZ.body && CBZ.body.busy && CBZ.body.busy(a))) { if (a._mv) M.reset(a._mv, p); CBZ.animChar(ch, 0, dt); continue; }
        if (a.plan) a.plan(a, dt);
        nbr.length = 0;
        for (let k = 0; k < all.length; k++) { const o = all[k]; if (o === a || o.dead) continue; const x = o.pos.x - p.x, z = o.pos.z - p.z; if (x * x + z * z < 64) nbr.push(o); }
        if (youIn && a.minds !== false) { const x = CBZ.player.pos.x - p.x, z = CBZ.player.pos.z - p.z; if (x * x + z * z < 64) nbr.push(CBZ.player); }
        nbr.sort(function (u, v) { return Math.hypot(u.pos.x - p.x, u.pos.z - p.z) - Math.hypot(v.pos.x - p.x, v.pos.z - p.z); });
        if (nbr.length > 12) nbr.length = 12;
        mo.nbrN = a.want > 0 ? nbr.length : 0; mo.speed = a.want; mo.leg = !!a.leg;
        mo.face = a.want > 0 ? null : a.face != null ? a.face : null;
        const m = M.motor(a);
        M.step(m, p, a.group.rotation.y, a.target.x, a.target.z, mo, dt);
        a.group.rotation.y = m.yaw; a.speed = m.speed;
        if (CBZ.collide) CBZ.collide(p, 0.32, p.y + 0.42, p.y + 1.7);
        if (M.feet && CBZ.groundAt) M.feet(a, p, dt);
        const t0 = performance.now();
        CBZ.animChar(ch, m.gs, dt);
        W.animMs = (W.animMs || 0) + performance.now() - t0; W.animN = (W.animN || 0) + 1;
      }
    });
    CBZ.onUpdate(26, function (dt) {
      if (!CBZ.humanContact) return;
      list.length = 0;
      for (let i = 0; i < all.length; i++) if (!all[i].dead) list.push(all[i]);
      if (youIn) { me.pos = CBZ.player.pos; me.r = CBZ.player.radius || 0.55; list.push(me); }
      const t0 = performance.now();
      CBZ.humanContact.resolve(list, dt, { mode: "survival", clamp: function (a) { if (CBZ.collide) CBZ.collide(a.pos, a.r || 0.36, (a.pos.y || 0) + 0.42, (a.pos.y || 0) + 1.7); } });
      W.touchMs = (W.touchMs || 0) + performance.now() - t0; W.touchN = (W.touchN || 0) + 1;
    });
    const go = function (a, x, z, v) { a.target.set(x, 0, z); a.want = v; };
    const wall = function (x0, x1, z0, z1, top, color, from) {
      const y0 = from || 0, m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, top - y0, z1 - z0), new THREE.MeshLambertMaterial({ color: color }));
      m.position.set((x0 + x1) / 2, (top + y0) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; W.scene.add(m);
      CBZ.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: y0, y1: top, ref: m }); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    };

    /* ---- the scenes ------------------------------------------------------- */
    const rig = CBZ.playerChar && CBZ.playerChar.group;
    if (S !== "bump") { if (rig) rig.visible = false; CBZ.player.pos.set(60, 0, 60); }
    if (S === "parade") {
      cast.forEach(function (c, i) { const a = person(c, (i - (cast.length - 1) / 2) * 1.35 - 4, 0, YAW, { leg: true, phase: i * 2.4 }); a.home = a.pos.x + 4; go(a, 1000, 0, pace(i)); });
    } else if (S === "stride") {
      const i = +P.who || 0, a = person(cast[i % cast.length], 0, 0, YAW, { leg: true }); go(a, 1000, 0, pace(i));
    } else if (S === "stand") {
      cast.forEach(function (c, i) { const a = person(c, (i - (cast.length - 1) / 2) * 1.1, 0, (i % 3 - 1) * 0.4); a.group.position.z = (i % 2) * 0.5; });
    } else if (S === "yard") {
      [0, 1, 2, 5, 14, 3].forEach(function (seed, i) { person(cast[[0, 4, 3, 6, 8, 2][i] % cast.length], (i - 2.5) * 1.5, 0, 0.25, { plan: function (a, dt) { CBZ.npcLife.work(a, seed, dt); } }); });
    } else if (S === "street") {
      const n = +P.n || 26, half = 2.2, len = 26;
      for (let i = 0; i < n; i++) {
        const dir = i % 2 ? 1 : -1, x = -len / 2 + rnd() * len, z = (dir > 0 ? 1 : -1) * (0.3 + rnd() * 1.5);
        const a = person(cast[(rnd() * cast.length) | 0], x, z, dir > 0 ? YAW : -YAW, { phase: rnd() * 6.28, leg: true });
        a.dir = dir; a.lane = z; a.pace = pace((rnd() * 10) | 0) * (0.94 + rnd() * 0.12);
        a.plan = function (b) { if (b.pos.x * b.dir > len / 2) { b.pos.x -= b.dir * len; M.reset(b._mv, b.pos); CBZ.gait.reset(b.char); if (CBZ.bodyTeleported) CBZ.bodyTeleported(b); } go(b, b.pos.x + b.dir * 6, Math.max(-half + 0.35, Math.min(half - 0.35, b.lane)), b.pace); };
      }
    } else if (S === "meet") {
      const a = person(cast[+P.a || 0], -7, 0, YAW, { leg: true }), b = person(cast[+P.b || 4], 7, +P.off || 0.1, -YAW, { leg: true });
      go(a, 40, 0, pace(0)); go(b, -40, +P.off || 0.1, pace(4));
    } else if (S === "passage") {
      const half = (+P.wide || 1.3) / 2; for (const k of [-1, 1]) wall(-4.5, 4.5, k > 0 ? half : -half - 0.25, k > 0 ? half + 0.25 : -half, 2.5, 0xa79a86);
      const a = person(cast[+P.a || 0], -6.6, 0.04, YAW, { leg: true }), b = person(cast[P.b != null ? +P.b : 4], 6.4, -0.04, -YAW, { leg: true, phase: 1.3 });
      go(a, 40, 0, pace(0)); go(b, -40, 0, pace(4));
    } else if (S === "door") {
      const n = +P.n || 14, gap = 0.62;
      wall(-0.12, 0.12, -7, -gap, 3, 0x9c8570); wall(-0.12, 0.12, gap, 7, 3, 0x9c8570); wall(-0.12, 0.12, -gap, gap, 3, 0x9c8570, 2.15);
      for (let i = 0; i < n; i++) {
        const r = 1.1 + 0.62 * Math.floor(i / 3), w = ((i % 3) - 1) * 0.8 + (rnd() - 0.5) * 0.2, to = [[3.2, -14], [14, -2.5], [3.0, 14], [14, 2.5], [4.2, 14]][i % 5], v = pace((rnd() * 10) | 0);
        const a = person(cast[(i * 3 + 1) % cast.length], -r - rnd() * 0.15, w, YAW, { phase: rnd() * 6.28, leg: true });
        a.plan = function (b) {
          if (W.t() < 0.4 + i * 0.05) return;
          if (b.pos.x < -0.42 && Math.abs(b.pos.z) > 0.28) go(b, -0.4, Math.max(-0.12, Math.min(0.12, b.pos.z)), v);     // (to the opening first, then through it)
          else if (b.pos.x < 0.45) go(b, 1.1, Math.max(-0.2, Math.min(0.2, b.pos.z)), v); else go(b, to[0], to[1], v);
        };
      }
    } else if (S === "gostop") {
      [0, 1, 4].forEach(function (k, j) {
        const a = person(cast[k % cast.length], -3, (j - 1) * 1.6, YAW, { phase: j }), v = pace(k);
        W.at(0.5, function () { go(a, 40, a.pos.z, v); }); W.at(3.2, function () { a.want = 0; a.target.set(a.pos.x, 0, a.pos.z); });
        W.at(4.6, function () { go(a, -40, a.pos.z, v); }); W.at(6.6, function () { go(a, a.pos.x, 40 * (j - 1 || 1), v); });
      });
    } else if (S === "stairs") {
      const mat = new THREE.MeshLambertMaterial({ color: 0x9a9791 }), n = 8, rise = 0.17, tread = 0.29;
      const step = function (x0, x1, y) { const h = y, b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, 7), mat); b.position.set((x0 + x1) / 2, h / 2, 0); b.castShadow = b.receiveShadow = true; W.scene.add(b); CBZ.platforms.push({ minX: x0, maxX: x1, minZ: -3.5, maxZ: 3.5, top: y, y: y }); };
      for (let i = 0; i < n; i++) { step(i * tread, (i + 1) * tread, (i + 1) * rise); }
      step(n * tread, n * tread + 1.6, n * rise);
      for (let i = 0; i < n; i++) step(n * tread + 1.6 + i * tread, n * tread + 1.6 + (i + 1) * tread, (n - i) * rise);
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
      (P.who != null ? [cast[+P.who % cast.length]] : cast.slice(0, 4)).forEach(function (c, i, L) { const a = person(c, -1.6 - i * 0.2, L.length > 1 ? (i - 1.5) * 1.3 : 0, YAW, { leg: true }); go(a, 60, a.pos.z, pace(P.who != null ? +P.who : i)); });
    } else if (S === "hill") {
      // one up, one down, a third across the run of it; sink: cm the ground gives (snow, sand)
      const k = Math.tan((+P.deg || 18) * Math.PI / 180), sink = (+P.sink || 0) / 100, at = function (x) { return Math.max(0, (x + 9) * k); };
      const m = new THREE.Mesh(new THREE.PlaneGeometry(26 * Math.hypot(1, k), 14), new THREE.MeshLambertMaterial({ color: sink > 0.07 ? 0xe9eef4 : sink ? 0xc9ab74 : 0x7d8a5a }));
      m.geometry.rotateX(-Math.PI / 2); m.rotation.z = Math.atan(k); m.position.set(4, 13 * k, 0); m.receiveShadow = true; W.scene.add(m);
      CBZ.groundAt = CBZ.walkGroundAt = at;
      if (sink) { CBZ.game.mode = "city"; CBZ.ground = Object.assign(CBZ.ground || {}, { sink: function () { return sink; } }); }
      const up = person(cast[+P.a || 0], -3, 0.7, YAW, { leg: true }), down = person(cast[P.b != null ? +P.b : 4], 6, -0.9, -YAW, { leg: true }), side = person(cast[6], 1, 4, Math.PI, { leg: true });
      for (const a of [up, down, side]) a.pos.y = at(a.pos.x);
      go(up, 60, 0.7, +P.speed || 1.0); go(down, -60, -0.9, +P.speed || 1.1); go(side, 1, -40, +P.speed || 1.0);
    } else if (S === "gesture") {
      // one of each: braced, thrown back / on / aside, sorry, what was that, a hand to the shoulder, giving way, an arm drawn in
      const J = CBZ.jostle, who = [0, 1, 6, 5, 2, 4, 3, 0, 1], from = { pos: new THREE.Vector3(0, 0, 60) };
      const A = who.map(function (k, i) { return person(cast[k % cast.length], (i - 4) * 1.25, 0, 0); });
      W.at(0.5, function () {
        if (!J) return;
        const hit = function (i, x, z, dv, say) { J.hit(A[i].char, { nx: x, nz: z, dv: dv, vt: 0, by: say ? from : null, temper: 0.35, actor: A[i], still: true }); if (say) { const T = A[i].char._jos; T.say = say; T.sayAt = 0.25; T.sayT = 1.5; T.sayArm = 1; T.flail = 0; T.look = 0; } };
        if (P.say) { for (let i = 0; i < 9; i++) hit(i, 0, -1, 0.6, +P.say); return; }        // (one gesture, nine bodies)
        hit(1, 0, -1, 2.4); hit(2, 0, 1, 2.4); hit(3, 1, 0, 2.4); hit(4, 0, -1, 0.6, J.SORRY); hit(5, 0, -1, 0.6, J.WHAT); hit(6, 0, -1, 0.6, J.HOLD);
        J.aside(A[7].char, 1, 0, null, 1.6);
      });
      W.every(function () { if (J && !P.say && W.t() > 0.5 && W.t() < 2) { J.brace(A[0].char, 1, 0); J.tuck(A[8].char, 0, 0.06); } });
    } else if (S === "rows") {
      const G = CBZ.crowdGPU, n = Math.min(14, +P.n || 14), rows = W.rows = [], L = G.layer({ name: "rows", cap: 64, parent: W.scene, maxDraw: 200 }), v = +P.speed || 1.25;
      const SH = [0x2c3e5c, 0x6e2b33, 0x33573b, 0x1d2333, 0xe8e6e0, 0x7a3fb0, 0x444a52, 0xc9a23a, 0x23262b, 0x356b9a], HR = [0x1a1410, 0x3b2a1a, 0x101010, 0x8a6a3a, 0x55524e, 0x2a2018, 0xd8d0c0, 0x4a3520];
      for (let i = 0; i < n; i++) rows.push({ look: G.look({ build: i % 2 ? "f" : "m", skin: SKIN[(i * 3) & 7], shirt: SH[i % 10], pants: [0x2a3446, 0x3b3f47, 0x4a4036][i % 3], hair: HR[((i * 3) & 7) > 3 ? i % 3 : (i * 5) & 7], shoes: 0x2b2b2b, sleeve: SH[i % 10], civilian: true }),
        x: (i - (n - 1) / 2) * 1.05 - 4, ph: (i * 0.618) % 1 });
      const plain = G.clip("walk"), read = G.clip("readWalk"), call = G.clip("phoneWalk"), TAU = Math.PI * 2;
      CBZ.onUpdate(30, function (dt) {
        L.begin(); const now = G.now();
        rows.forEach(function (a, i) {
          const w = i === 5 && read ? read : i === 8 ? call : G.walkOf ? G.walkOf(a.look, P.style || undefined) : plain, rate = v * w.radPerM / TAU; a.x += v * dt; a.ph += rate * dt;
          L.add(a.x, 0, 0, YAW, a.look, w.index, a.ph - now * rate, rate, 1, 0, 0, 0, 0, i, 0, 1);
        });
        L.commit();
      });
    } else if (S === "bump") {
      W.you = W.add("player", { name: "you", at: [-5, 0], yaw: 90, noFrame: true }); youIn = true;
      const run = +P.run === 1, who = String(P.who || "one");
      const idle = function (spec, x, z, yaw, o) { return person(spec, x, z, yaw, Object.assign({ minds: false }, o)); };
      if (who === "one") idle(cast[0], 1, +P.off || 0.22, -YAW + 0.5);
      else if (who === "back") idle(cast[0], 1, +P.off || 0.22, YAW);
      else if (who === "pair") { idle(cast[0], 1, 0.42, 0.3 + Math.PI); idle(cast[1], 1, -0.42, 0); }
      else if (who === "oncoming") { const a = person(cast[4], 5.2, +P.off || 0.25, -YAW, { leg: true, minds: +P.minds === 1 }); go(a, -40, +P.off || 0.25, 1.4); }
      else for (let i = 0; i < 16; i++) idle(cast[i % cast.length], 0.6 + (i >> 2) * 0.85 + rnd() * 0.15, ((i & 3) - 1.5) * 0.85 + rnd() * 0.2 + ((i >> 2) & 1) * 0.3, rnd() * 6.28);
      W.at(0.4, function () { W.you.walkTo(12, 0, { sprint: run }); });
    }
    W.go = go;

    /* a camera a scene can use: "walk:<name of a person index>:<yaw deg>:<dist>[:height]" follows him */
    window.__walkersCam = function (cam, w, h) {
      const m = /^walk:(\d+|you):([-\d.]+):([\d.]+)(?::([\d.]+))?(?::([\d.]+))?$/.exec(cam);
      if (m) {
        const p = m[1] === "you" ? CBZ.player.pos : all[+m[1]].pos, y = +m[2] * Math.PI / 180, d = +m[3], up = m[4] != null ? +m[4] : 1.0, at = m[5] != null ? +m[5] : 0.92;
        cam = "at:" + [p.x + Math.sin(y) * d, p.y + up, p.z + Math.cos(y) * d].map(function (v) { return v.toFixed(4); }).join(",") + ":" + [p.x, p.y + at, p.z].map(function (v) { return v.toFixed(4); }).join(",");
      }
      const mm = /^mean:([-\d.]+):([\d.]+):([\d.]+)$/.exec(cam);
      if (mm) {
        let x = 0; if (W.rows) { for (const r of W.rows) x += r.x / W.rows.length; } else for (let i = 0; i < all.length; i++) x += all[i].pos.x / all.length;
        const y = +mm[1] * Math.PI / 180, d = +mm[2];
        cam = "at:" + [x + Math.sin(y) * d, +mm[3], Math.cos(y) * d].map(function (v) { return v.toFixed(4); }).join(",") + ":" + [x, 0.9, 0].map(function (v) { return v.toFixed(4); }).join(",");
      }
      const f = CBZ.camera.fov; CBZ.camera.fov = +P.fov || 30; CBZ.camera.updateProjectionMatrix();
      const r = CBZ.lab.capture(cam, w, h, "image/jpeg"); CBZ.camera.fov = f; return r;
    };

    /* ---- what the probe measures ------------------------------------------ */
    W.slip = 0; W.slipN = 0; W.close = 9; W.through = 0; W.jitter = 0;
    const last = [], v = new THREE.Vector3();
    W.every(function (dt) {
      for (let i = 0; i < all.length; i++) {
        const ch = all[i].char, C = CBZ.gait && CBZ.gait.contacts(ch), L = last[i] || (last[i] = [null, null]);
        for (let k = 0; k < 2; k++) {
          const F = C && C[k];
          if (!F || F.sw || F.idle) { L[k] = null; continue; }
          const foot = ch.parts[k ? "rl" : "ll"].userData.foot; foot.getWorldPosition(v);
          if (L[k]) { W.slip += Math.max(0, Math.hypot(v.x - L[k].x, v.z - L[k].z) - 0.012); W.slipN += dt; }
          L[k] = { x: v.x, z: v.z };
        }
        for (let j = i + 1; j < all.length; j++) { const d = Math.hypot(all[i].pos.x - all[j].pos.x, all[i].pos.z - all[j].pos.z); if (d < W.close) W.close = d; if (d < 0.36) W.through++; }
      }
    });
  },
  frame: function (W) { return W.rows ? { x: 0, y: 0.9, z: 0, r: 8 } : (W.people || []).map(function (a) { return a.group; }); },
  probe: function (W) {
    const HC = CBZ.humanContact && CBZ.humanContact.stats ? CBZ.humanContact.stats() : null;
    const data = {
      people: W.people.length, animMsPerBody: +((W.animMs || 0) / Math.max(1, W.animN || 1)).toFixed(4), touchMsPerPass: +((W.touchMs || 0) / Math.max(1, W.touchN || 1)).toFixed(4),
      slipCmPerSecondPlanted: +(100 * W.slip / Math.max(0.01, W.slipN)).toFixed(2), closest: +W.close.toFixed(3), insideEachOther: W.through, contact: HC,
    };
    return { ok: W.through === 0, summary: data.people + " people, " + data.animMsPerBody + " ms a pose, closest " + data.closest + " m", data: data };
  },
});

/* lab kit "fight": two sides of real people hitting each other on the shipped
   melee layer (systems/verbs_strike.js + systems/melee.js on the character.js
   rig), with nothing round them: the bench a stance, a blow, a hit reaction,
   a beating or a stabbing is judged on, frame by frame.

   Everybody is CBZ.human.build + CBZ.human.dress. The mind is
   CBZ.melee's own fighter (the one the city, the prison and NPC War use);
   what this file adds is what a game page adds: who is on which side, walking
   to the fight, an hp gauge.

   params: red, blue   how many a side (default 1 v 1)
           rw, bw      what they hold: fists | knife | shank | machete | katana |
                       hatchet | bat | baton | crowbar | a gun by name
                       (Pistol, AK-47, SMG, Rifle ...): a man with a gun fights
                       on the city's gun brain (systems/combat_iq.js), its gun
                       discipline and arms (systems/actorweapons.js) and shows
                       it with his body (entities/soldier.js)
           (rw=bat/fists/knife: the first a bat, the second his fists, ...)
           map         what stands between them, "x:z:w:d:h" boxes split by "/"
                       or a named set: street, yard
           show        no fight: red stands in these states, left to right:
                       aim, low, crouch, kneel, rush, wall (down behind a low
                       wall), over (up over it), left, right (out round a
                       corner), pinned, prone, reload, wade, wadeover (in
                       water to the thigh, gun across the chest / over the
                       head); a trailing ~s.s walks him at that speed,
                       and prone~0~1.3~kneel has him go over into another
                       state at 1.3 s
           rs, bs      skill 0..1 (default .5)
           ra, ba      aggression 0..1 (default .7)
           gap         metres between the sides at the start (default 2.4)
           hp          each man's gauge (default 100), bhp for blue alone
           mercy       seconds a man who is out cold is still fair game (default 0)
           tired       0..1: they start this winded
           rl, bl      what a side wears (an outfit id: police, soldier, hoodie ...)
           wall        metres behind blue: a brick wall to be backed up against
           track       r0, b0 ...: the orbit cameras stay on that man; all: on
                       the middle of everybody
           bend        pitch:turn:side[:hips] rad: every trunk held there
           do          a list of  t:who:what  orders instead of the fighters:
                       what = a blow (jab cross hook upper body overhand elbow
                       stab slash bat front round low knee ...), guard, block, slip,
                       shot-<zone>, miss-<blow>, floor-<sore>[:back|face]
                       (put down, awake); who = r0, b0 ...
   probe:  blows thrown and landed, knockdowns, the longest foot skid. */
CBZ.lab.kit("fight", {
  about: "people fighting hand to hand on the shipped melee layer: one on one, a crowd on one man, two gangs, knives and bats; or a scripted list of blows",
  files: ["src/entities/character.js", "src/entities/spine.js", "src/entities/gait.js", "src/entities/heritage.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/headwear.js",
    "src/entities/poses.js", "src/entities/moves.js", "src/entities/moves_posture.js", "src/systems/bodymass.js", "src/systems/eyes.js", "src/systems/facial.js", "src/city/clothes.js", "src/city/outfits.js",
    "src/systems/grapple.js", "src/systems/verbs.js", "src/entities/verbposes.js", "src/entities/meleeposes.js", "src/systems/humancontact.js",
    "src/systems/verbs_strike.js", "src/systems/wrestle.js", "src/entities/riflefight.js", "src/entities/bladefight.js", "src/systems/melee.js",
    "src/systems/bodyfall.js", "src/systems/reactions.js", "src/systems/wounds.js", "src/systems/gore.js", "src/systems/combat_iq.js", "src/systems/actorweapons.js", "src/systems/gunhands.js", "src/systems/aitactics.js", "src/systems/gunfx.js", "src/entities/soldier.js",
    "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", "src/weapons/appearances/*.js", "src/entities/carry.js"],
  symbols: ["human", "animChar", "cityOutfitCatalog", "cityApplyClothes", "verbs", "melee", "bodyParts"],
  params: { red: 1, blue: 1 },
  duration: 8,
  frameMin: 1.05,
  setup: function (W, P) {
    const LOOK = {
      red: ["m-average-4-street-28~buzz^stubble", "m-heavy-1-puffer-34~short^full", "m-slim-5-hoodie-22~short", "m-muscular-6-tank-30~buzz^goatee",
        "m-average-2-street-40~crop^stubble", "m-average-7-puffer-26~locs", "m-slim-0-hoodie-24~crop", "m-heavy-3-street-45~short^full", "m-average-5-street-31~buzz", "m-muscular-1-tank-29~crop"],
      blue: ["m-average-1-office-36~short", "m-muscular-3-street-33~crop^full", "m-average-6-hoodie-27~buzz", "m-slim-2-street-25~short^goatee",
        "m-heavy-0-street-48~crop^moustache", "m-average-5-hoodie-23~curly", "m-average-3-street-38~short^stubble", "m-slim-7-street-21~buzz", "m-muscular-4-tank-35~short^full", "m-average-0-street-52~crop"],
    };
    const SKIN = [0xf3d2bd, 0xe8b996, 0xd4a07a, 0xb98262, 0x9a6648, 0x7a4c34, 0x5c3826, 0x3e271b];
    const HAIR = [0x1a1410, 0x3a2418, 0x0e0c0a, 0x2b2018], GREY = 0x8a8a8a;
    const WEAPON = { knife: { kind: "knife", blade: true, mass: 0.3 }, shank: { kind: "shank", blade: true, mass: 0.1 }, machete: { kind: "machete", blade: true, sever: true, mass: 0.6 },
      katana: { kind: "katana", blade: true, sever: true, mass: 1.1 }, hatchet: { kind: "hatchet", blade: true, sever: true, mass: 0.8 }, bat: { kind: "bat", mass: 1 }, baton: { kind: "baton", mass: 0.6 }, crowbar: { kind: "crowbar", mass: 1.6 } };
    const V = CBZ.verbs, IQ = CBZ.combatIQ, rnd = CBZ.lab.rand;
    const MAP = { street: "-5.2:-1.6:0.45:3.6:0.95/-1.6:-3.6:1.9:4.4:1.35/-4.6:4.4:1.3:1.3:2.4/5.4:1.8:0.45:3.6:0.95/1.9:3.8:1.9:4.4:1.35/5.0:-4.0:1.3:1.3:2.4/0.2:0.2:0.45:2.6:0.95",
      yard: "-4:-1.5:2.6:0.45:0.95/-3.4:2.6:1.5:1.5:2.4/3.6:-2.8:1.5:1.5:2.4/4.2:1.8:2.6:0.45:0.95" };
    W.men = []; W.thrown = 0; W.landed = 0; W.kd = 0;
    if (CBZ.CONFIG) { CBZ.CONFIG.RAGDOLL_ANY_MODE = true; CBZ.CONFIG.PEOPLE_SKINNED = false; }
    CBZ.doHitstop = function () {}; CBZ.shake = function () {};
    function build(spec, i) {
      const hair = (/~(\w+)/.exec(spec) || [])[1] || null, beard = (/\^(\w+)/.exec(spec) || [])[1] || null;
      const f = spec.replace(/[@~^].*$/, "").split("-"), si = +f[2] & 7;
      const c = { build: f[0], physique: f[1], skin: SKIN[si], hair: +f[4] > 47 ? GREY : HAIR[(i * 3 + si) % HAIR.length], age: +f[4] };
      if (hair) c.hairStyle = hair;
      if (beard) c.beard = beard;
      const ch = CBZ.human.build(c);
      // (a vest is a cut of cloth and no outfit of its own: asked for by that name he came in the bare white of the last)
      const VEST = { tr: 1, cut: "tank", sheer: 1, torso: 0x73795c, arms: c.skin, collar: 0x73795c, legs: 0x3a4658, denim: 1, shoes: 0x2b2622, worn: "belt" };
      try { if (f[3] === "tank" && CBZ.cityRecolorRig) CBZ.cityRecolorRig(ch, VEST, { id: "trade", trade: "vest", footwear: "work", colors: VEST }); else CBZ.human.dress(ch, f[3]); } catch (e) { console.error("[fight dress]", e); }
      return ch;
    }
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    ["red", "blue"].forEach(function (side, si) {
      const n = P[side] != null ? +P[side] : 1, k = side[0];
      for (let i = 0; i < n; i++) {
        let look = LOOK[side][i % LOOK[side].length];
        if (P[k + "l"]) look = look.replace(/^((?:[^-]+-){3})\w+/, "$1" + P[k + "l"]);
        const ch = build(look, i + si * 5);
        const row = Math.floor(i / 5), inRow = Math.min(5, n - row * 5), gap = (P.gap != null ? +P.gap : 2.4) / 2;
        const x = ((i % 5) - (inRow - 1) / 2) * 1.15 + (n > 1 ? (rnd() - 0.5) * 0.5 : 0), z = (si ? 1 : -1) * (gap + row * 1.2 + (n > 1 ? rnd() * 0.5 : 0));
        ch.group.position.set(z, 0, x); ch.group.rotation.y = si ? -Math.PI / 2 : Math.PI / 2;
        W.scene.add(ch.group);
        ch.phase = rnd() * 6; ch.breath = rnd() * 6;
        const hp = +(P[k + "hp"] || P.hp || 100);
        const a = { char: ch, group: ch.group, pos: ch.group.position, target: ch.group.position.clone(), hp: hp, maxHp: hp, name: side + i, dead: false, speed: 0, team: side, faction: side, ko: 0, aggr: +(P[k + "a"] || 0.7) };
        const wl = String(P[k + "w"] || "fists").split("/"), w = wl[i % wl.length] !== "fists" ? wl[i % wl.length] : null;
        a.weaponSpec = w ? WEAPON[w] || null : null;
        a.gun = !!w && !a.weaponSpec;
        if (w) { a.armed = true; a.weapon = a.weaponSpec ? w[0].toUpperCase() + w.slice(1) : w; CBZ.syncActorWeapon(a); }
        if (a.gun) {
          a._roleSeedX = i * 13.7 + si * 101; a._roleSeedZ = CBZ.lab.seed * 3.1 + i; a.state = "fight"; a.attackCD = rnd() * 0.5;
          if (P[k + "t"]) { a.swat = P[k + "t"] === "swat"; a.kind = P[k + "t"]; }
        }
        a.seed = (CBZ.lab.seed * 977 + i * 7 + si * 999) | 0;
        if (P.do == null && !a.gun) a.F = V.fighter(a, { skill: +(P[k + "s"] || 0.5), aggression: a.aggr, seed: a.seed, weapon: a.weaponSpec });
        if (+P.tired > 0) { if (a.F) a.F.stam = 1 - P.tired; const c = V.condition(a); c.wind = +P.tired; c.gst = 0.5 * P.tired; }
        W.men.push(a);
      }
    });
    const box = function (x, z, w, d, h, col) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: col || (h > 1.6 ? 0x6d6a5e : 0xa8a294) }));
      m.position.set(x, h / 2, z); m.receiveShadow = m.castShadow = true; W.scene.add(m); m.updateMatrixWorld(true);
      if (CBZ.colliders) CBZ.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: 0, y1: h });
      if (CBZ.losBlockers && h > 1.2) CBZ.losBlockers.push(m);
      if (CBZ.rebuildColliderGrid) CBZ.rebuildColliderGrid();
      return m;
    };
    if (+P.wall > 0) { W.wallX = 1.2 + +P.wall; box(W.wallX + 0.15, 0, 0.3, 12, 2.6, 0x8a5a48); }
    if (P.map) for (const b of String(MAP[P.map] || P.map).split("/")) { const q = b.split(":").map(Number); box(q[0], q[1], q[2], q[3], q[4]); }
    W.armedMen = W.men.filter(function (m) { return m.gun; });
    if (W.armedMen.length) { CBZ.game.mode = "city"; CBZ.cityPeds = W.men; CBZ.cityCops = []; }
    if (P.show) W.men.forEach(function (m, i) {
      const s = String(P.show).split(",")[i] || "aim", f = s.split("~"), g = m.group;
      m.show = f[0]; m.walk = +f[1] || 0; m.next = f[3] ? { t: +f[2], show: f[3] } : null; m.x0 = (i - (W.men.length - 1) / 2) * 1.9; g.position.set(m.x0, 0, 0); g.rotation.y = Math.PI / 2;
      const low = m.show === "wall" || m.show === "over", side = m.show === "left" ? 1 : m.show === "right" ? -1 : 0;
      if (m.show.indexOf("wade") === 0 && !W.water) {
        W.water = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x35606b, roughness: 0.25, transparent: true, opacity: 0.55 }));
        W.water.rotation.x = -Math.PI / 2; W.water.position.y = 0.74; W.scene.add(W.water);
      }
      if (low) box(m.x0 + 0.62, 0, 0.35, 1.3, 0.95); else if (side) box(m.x0 + 0.55, side * 0.62, 0.35, 1.0, 2.3);
    });
    CBZ.npcs = W.men;                       // the roster the shared systems sweep
    W.alive = function (m) { return !m.out && !m.dead; };
    W.nearest = function (m) {
      let best = null, bs = 1e9;
      for (const e of W.men) {
        if (e.team === m.team || !W.alive(e)) continue;
        const s = Math.hypot(e.pos.x - m.pos.x, e.pos.z - m.pos.z) + 0.9 * CBZ.melee.attackersOn(e) * (m.F && m.F.target === e ? 0 : 1) - (m.F && m.F.target === e ? 0.8 : 0);
        if (s < bs) { bs = s; best = e; }
      }
      return best;
    };
    W.onLand = function (res) {
      const t = res.target;
      if (!t || t.out || t.dead) { res.reaction = "none"; return; }
      W.landed++;
      const dmg = (3 + 7 * (res.force || res.power || 0.5)) * (res.dmgMul == null ? 1 : res.dmgMul) * (res.weapon && res.weapon.blade ? 2 : 1);
      t.hp -= dmg;
      W.event(res.attacker.name, res.kind + " -> " + t.name + " " + res.zone + " " + (res.force || 0).toFixed(2) + (res.blocked ? " (guard)" : ""));
      if (res.ko || t.hp <= 0) {
        if (!res.ko && !V.body(t).down()) { res.reaction = "knockdown"; res.ko = true; }
        if (!t.going) { t.going = res.ko ? "ko" : "stoppage"; t.goAt = CBZ.lab.t + (+P.mercy || 0); t.hp = 1e9; if (t.F) t.F.leave(); }
      }
    };
    const O = { perform: true, quit: false, onLand: W.onLand };
    const ang = function (d) { while (d > Math.PI) d -= 6.283185; while (d < -Math.PI) d += 6.283185; return d; };
    // what a page does for a man with a gun: walks him to a.target, turns him, spends the round the brain fires
    const gunMan = function (m, dt) {
      const e = W.nearest(m), p = m.pos;
      m.rage = e; m.sees = !!e;
      if (!e) { m.speed = 0; return; }
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz), slot = IQ.posture(m, e, dt), gate = IQ.moveGate(m, e, d, slot);
      const gx = m.target.x - p.x, gz = m.target.z - p.z, gl = Math.hypot(gx, gz), run = m._iqSupp > 0 || slot === "hide" || slot === "cover" || slot === "peek";
      const want = (gate && gate.halt) || gl < 0.12 ? 0 : Math.min(gl * 4, run ? 4.6 : 3.2);
      m.speed += Math.max(-14 * dt, Math.min(7 * dt, want - m.speed));
      if (m.speed > 0.02 && gl > 0.01) {
        let nx = p.x + gx / gl * m.speed * dt, nz = p.z + gz / gl * m.speed * dt;
        for (const c of CBZ.colliders) {
          const r = 0.32; if (nx < c.minX - r || nx > c.maxX + r || nz < c.minZ - r || nz > c.maxZ + r) continue;
          const l = nx - c.minX + r, q = c.maxX + r - nx, u = nz - c.minZ + r, v = c.maxZ + r - nz, k = Math.min(l, q, u, v);
          if (k === l) nx -= l; else if (k === q) nx += q; else if (k === u) nz -= u; else nz += v;
        }
        p.x = nx; p.z = nz;
      }
      const face = m.speed > 1.8 && !(m._iqFiredT > 0) ? Math.atan2(gx, gz) : Math.atan2(dx, dz);
      m.group.rotation.y += Math.max(-7 * dt, Math.min(7 * dt, ang(face - m.group.rotation.y)));
      m.attackCD -= dt;
      if (m.attackCD > 0 || !(slot === "fire" || slot === "peek" || d < 6) || !m.sees || IQ.geom.fireBlocked(p.x, p.z, e.pos.x, e.pos.z, 0)) return;
      if (CBZ.actorOnMark && !CBZ.actorOnMark(m, e, dt)) return;
      const r = IQ.shot(m, e, d, dt, 14);
      if (!r) return;
      m.attackCD = r.cd;
      if (!r.fire) return;
      CBZ.actorAimAt(m, e, 0);
      W.thrown++;
      const a = CBZ.actorMuzzle(m), hit = rnd() < r.hit * 0.6, b = new THREE.Vector3(e.pos.x, 1.15, e.pos.z);
      if (!hit) b.x += (rnd() - 0.5) * 1.2, b.y += (rnd() - 0.4) * 0.9, b.z += (rnd() - 0.5) * 1.2;
      if (CBZ.tracer) CBZ.tracer(a, b, { muzzleScale: 1.2 });
      if (!hit) { IQ.suppress(e, 1.4); return; }
      W.landed++; e.hp -= r.dmg;
      const l = d || 1, z = ["chest", "gut", "chest", "armL", "legR"][rnd() * 5 | 0];
      b.set(e.pos.x - dx / l * 0.1, z === "gut" ? 1.02 : z === "legR" ? 0.6 : 1.26, e.pos.z - dz / l * 0.1);
      W.event(m.name, "hits " + e.name + " " + z);
      V.shot(e, { dir: { x: dx / l, z: dz / l }, point: b, cal: 1, wkey: "rifle", dist: d, fatal: e.hp <= 0 });
      IQ.suppress(e, 1.8);
      if (e.hp <= 0 && !e.out) { e.out = "shot"; e.dead = true; if (CBZ.bodyFall && CBZ.bodyFall.drop) try { CBZ.bodyFall.drop(e, { x: dx / l, z: dz / l }); } catch (x) { /* the lab without it */ } e.ko = 999; }
    };
    // a state held for its picture, in the words the brain itself uses
    const SHOW = {
      aim: {}, low: { low: 1 }, crouch: { st: "crouch" }, kneel: { st: "kneel" }, rush: { st: "rush", low: 1 }, wall: { cover: { low: true, side: 1, peek: 0 }, low: 1 }, over: { cover: { low: true, side: 1, peek: 1 } },
      left: { cover: { low: false, side: 1, peek: 1 } }, right: { cover: { low: false, side: -1, peek: 1 } }, pinned: { st: "crouch", low: 1, duck: 1 }, prone: { st: "prone" }, reload: { st: "kneel", low: 1, reload: 1 },
      wade: { low: 1, wade: 0.9 }, wadeover: { low: 1, wade: 1, over: 1 },
    };
    const showMan = function (m, dt) {
      if (m.next && (m.showT = (m.showT || 0) + dt) >= m.next.t) { m.show = m.next.show; m.next = null; }
      const s = SHOW[m.show] || {}, ch = m.char, S = ch.soldier || (ch.soldier = { carry: null, stance: "stand", cover: null, arms: true, ready: true, late: true });
      S.stance = s.st || "stand"; S.cover = s.cover || null; S.duck = s.duck || 0; S.wade = s.wade || 0; S.over = !!s.over;
      m.speed = m.walk; m.group.position.x += m.walk * dt;
      m._gunLowered = !!s.low; CBZ.gunDiscipline.trigger(m, "target", 3);
      if (s.reload && !CBZ.soldier.busy(ch)) CBZ.soldier.reload(ch);
    };
    // order 21: before the bodies are drawn, as a page's own npc brain runs
    CBZ.onUpdate(21, function (dt) {
      for (const m of W.men) {
        const ch = m.char;
        let spd = 0;
        const down = V.body(m).down();
        if (m.gun) { if (m.show) showMan(m, dt); else if (W.alive(m) && !down) gunMan(m, dt); continue; }
        if (W.alive(m) && !down && m.F) {
          const e = W.nearest(m);
          if (e) {
            const act = m.F.tick(dt, e, O);
            if (act && act.type === "strike") W.thrown++;
            const d = Math.hypot(e.pos.x - m.pos.x, e.pos.z - m.pos.z), g = m.F.goal;
            if (g.on && !V.strikeOf(m) && !(V.engaged && V.engaged(m)) && (d > 2.3 || Math.hypot(g.x - m.pos.x, g.z - m.pos.z) > 0.6)) {
              const gx = g.x - m.pos.x, gz = g.z - m.pos.z, gl = Math.hypot(gx, gz);
              if (gl > 0.3 && !(ch.footStep && ch.footStep.on)) {
                m._v = Math.min(gl > 3 ? 3.2 : 1.3, (m._v || 0) + 5 * dt); spd = m._v;
                m.pos.x += gx / gl * spd * dt; m.pos.z += gz / gl * spd * dt;
                let dy = Math.atan2(gx, gz) - m.group.rotation.y;
                while (dy > Math.PI) dy -= 6.283185; while (dy < -Math.PI) dy += 6.283185;
                m.group.rotation.y += dy * Math.min(1, dt * 8);
              }
            }
          } else {                                  // nobody left: his guard comes down, he steps back off the man on the floor, and after a while he goes
            if (ch.fightStance) m.F.leave();
            m.won = (m.won || 0) + dt;
            let q = null, qd = 1.6;
            for (const o of W.men) if (o !== m && V.body(o).down()) { const d = Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z); if (d < qd) { qd = d; q = o; } }
            const off = m.won > 5.4, a = off ? m.group.rotation.y : q ? Math.atan2(m.pos.x - q.pos.x, m.pos.z - q.pos.z) : 0;
            spd = m._v = off ? Math.min(1.3, m._v + 2 * dt) : q && m.won > 0.7 ? Math.min(0.7, m._v + 2 * dt) : 0;
            m.pos.x += Math.sin(a) * spd * dt; m.pos.z += Math.cos(a) * spd * dt;
            if (off && m.won < 6.8) m.group.rotation.y += (m.seed & 1 ? 1.5 : -1.5) * dt;
          }
        }
        if (!spd) m._v = 0;
        m.speed = spd;
      }
      const men = W.men;
      for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) {
        const a = men[i], c = men[j];
        if (V.body(a).down() || V.body(c).down() || (V.locked && V.locked(a, c))) continue;
        const dx = c.pos.x - a.pos.x, dz = c.pos.z - a.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.62 && d > 1e-4) { const q = (0.62 - d) * 0.5 / d; a.pos.x -= dx * q; a.pos.z -= dz * q; c.pos.x += dx * q; c.pos.z += dz * q; }
      }
    });
    CBZ.onUpdate(22, function (dt) {
      for (const m of W.men) {
        if (m.dead || (CBZ.body && CBZ.body.busy && CBZ.body.busy(m))) continue;
        CBZ.animChar(m.char, m.speed, dt);
        if (P.bend) {                       // a trunk held at given angles (rad): bend=pitch:turn:side[:hips]
          const q = String(P.bend).split(":").map(Number), b = m.char.body;
          if (CBZ.spine) { CBZ.spine.ask(m.char, 1); if (q[3] != null) m.char.hipYaw = q[3]; }
          b.rotation.set(q[0] || 0, q[1] || 0, q[2] || 0);
          CBZ.lockCharacterHips(m.char);
          if (CBZ.charLegRoots) CBZ.charLegRoots(m.char);
        }
      }
    });
    if (P.show) CBZ.onUpdate(36.2, function (dt) { for (const m of W.men) if (CBZ.soldier && CBZ.soldier.late) CBZ.soldier.late(m.char, dt); });
    if (P.track) {
      const one = W.men.filter(function (m) { return m.name[0] === String(P.track)[0]; })[+String(P.track).slice(1) || 0];
      const mid = new THREE.Vector3(), on = P.track === "all" ? { get pos() { mid.set(0, 0, 0); for (const m of W.men) mid.addScaledVector(m.pos, 1 / W.men.length); return mid; } } : one;
      W.eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()); W.eye.visible = false;
      W.eye.position.set(on.pos.x, 0.95, on.pos.z); W.scene.add(W.eye);
      CBZ.onUpdate(95, function (dt) { const k = 1 - Math.exp(-(P.show || P.track === "all" ? 14 : 2.2) * dt); W.eye.position.x += (on.pos.x - W.eye.position.x) * k; W.eye.position.z += (on.pos.z - W.eye.position.z) * k; });
    }
    let kdSeen = 0;
    W.every(function () {
      let n = 0;
      for (const m of W.men) {
        if (m.going && !m.out && CBZ.lab.t >= m.goAt) m.out = m.going; else if (m.going && !m.out) m.ko = Math.max(m.ko, 3);
        const c = m._mc || m._mcond;
        n += c && c.downs || 0;
        if (m.out && !m._counted) { m._counted = true; if (m.F) m.F.leave(); m.ko = 999; }
      }
      if (n > kdSeen) { W.kd += n - kdSeen; kdSeen = n; }
    });
  },
  script: function (W, P) {
    if (P.do == null) return [];
    const V = CBZ.verbs, who = function (k) { return W.men.filter(function (m) { return m.name[0] === k[0]; })[+k.slice(1) || 0]; };
    const foe = function (m) { return W.men.filter(function (e) { return e.team !== m.team; })[0] || null; };
    return String(P.do).split(",").map(function (row) {
      const f = row.split(":"), m = who(f[1]), what = f[2], arg = f[3];
      return [+f[0], function () {
        const e = foe(m), q = what.split("-");
        if (what === "block") return V.block(m, +arg || 1);
        if (what === "slip" || what === "duck" || what === "pull") return V.slip(m, +arg || 1, what);
        if (what === "cover") return V.cover ? V.cover(m, +arg || 1) : V.block(m, +arg || 1, true);
        if (what === "guard") { if (m.weaponSpec && V.armed) V.armed(m.char, m.weaponSpec); return V.guard(m, arg !== "off"); }
        if (what === "cond") { const c = V.condition(m); c.wind = +arg; c.gst = 0.5 * arg; return 0; }
        if (q[0] === "shot") {
          // shot-<head|chest|gut|armL|armR|legL|legR>[:calibre], from the other man
          const P2 = m.char.parts, z = q[1] || "chest", at = new THREE.Vector3(), g = m.group;
          if (z === "head") m.char.head.getWorldPosition(at);
          else if (z === "armL" || z === "armR") (z === "armL" ? P2.la : P2.ra).getWorldPosition(at).add(new THREE.Vector3(0, -0.12, 0));
          else if (z === "legL" || z === "legR") (z === "legL" ? P2.rl : P2.ll).getWorldPosition(at).add(new THREE.Vector3(0, -0.2, 0));
          else at.set(g.position.x, g.position.y + (z === "gut" ? 1.02 : 1.28), g.position.z);
          const dx = m.pos.x - e.pos.x, dz = m.pos.z - e.pos.z, l = Math.hypot(dx, dz) || 1;
          at.x -= dx / l * 0.1; at.z -= dz / l * 0.1;
          return V.shot(m, { dir: { x: dx / l, z: dz / l }, point: at, head: z === "head", cal: +arg || 1, wkey: "rifle", dist: l });
        }
        if (q[0] === "floor") {
          const b = m.char._blow || (m.char._blow = {}); b.zone = q[1] || "none"; b.at = CBZ.now; b.kind = "cross"; b.arm = "r";
          return V.knockdown(m, { ko: false, variant: arg || "back", dur: 6 });
        }
        const miss = q[0] === "miss", kind = miss ? q[1] : q[0];
        return V.strike(m, miss ? null : e, { kind: kind, arm: arg || undefined, heavy: q[2] === "heavy", weapon: m.weaponSpec, onLand: W.onLand });
      }, f[1] + " " + what];
    });
  },
  frame: function (W) {
    if (W.eye) return [W.eye];
    return W.men.map(function (m) { return m.group; });
  },
  probe: function (W) {
    const bad = W.men.filter(function (m) { return !isFinite(m.pos.x + m.pos.z + m.char.body.rotation.x); });
    return { ok: !bad.length && !CBZ.lab.runtimeErrors.length,
      summary: W.men.length + " men, " + W.thrown + " blows thrown, " + W.landed + " landed, " + W.kd + " knockdowns, out: " + (W.men.filter(function (m) { return m.out; }).map(function (m) { return m.name + " " + m.out; }).join(" ") || "none") };
  },
});

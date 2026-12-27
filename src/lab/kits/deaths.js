/* lab kit "deaths": one man, one way of being hurt, on the real systems
   (character.js, wounds.js, gore.js, vitals.js, bodyfall.js, ragdoll.js).

   params: how      torso | belly | rifle | leg | arm | head | neck | sniper | sniperhead | shothead | shotchest |
                    nade | fall | sever | behead | cut | stab | bleed | hurt
           run      m/s along +x when it hits him (0 = standing still)
           dist     nade: metres from the seat of it; shotguns: metres to the muzzle
           from     degrees round him the round comes from (0 = his front, 180 = his back)
           h        fall: metres
           keys     sever: comma list of la,ra,ll,rl,la_low,ra_low,ll_low,rl_low,head
           wall     metres of open floor behind him to a wall (none by default)
           ground   flat | kerb | steps (steps=7 of them, he stands near the top)
           who      a cast spec as in the humans kit
           seed     another man, another fall
   probe: how he went down, where he lies, how long it took, blood out of him. */
CBZ.lab.kit("deaths", {
  about: "one man shot, cut, blown up, dropped or maimed on the real body systems, from any side, standing or running",
  mode: "city",
  files: ["src/entities/character.js", "src/entities/gait.js", "src/entities/heritage.js", "src/entities/meleeposes.js", "src/entities/moves.js",
    "src/entities/footwear.js", "src/entities/headwear.js", "src/entities/eyewear.js", "src/entities/dutykit.js", "src/systems/facial.js", "src/systems/fphands.js", "src/city/clothes.js", "src/city/outfits.js",
    "src/systems/verbs_strike.js", "src/systems/bodyfall.js", "src/city/ragdoll.js", "src/systems/grapple.js", "src/systems/vitals.js", "src/systems/trauma.js",
    "src/systems/wounds.js", "src/systems/gore.js", "src/systems/bodygore.js", "src/systems/reactions.js", "src/systems/gunfx.js", "src/systems/impactbus.js", "src/systems/volfx.js", "src/city/crashfx.js", "src/systems/childsafe.js"],
  symbols: ["human", "animChar", "cityOutfitCatalog", "cityApplyClothes", "body", "bodyFall", "cityRagdoll", "vitals", "gore", "bodyWound"],
  params: { how: "torso", run: 0, from: 0, ground: "flat", who: "m-average-2-street-34~short^stubble" },
  // tools/lab/run.mjs --films deaths
  films: {
    "chest-shot": { q: "how=torso&seed=2", t: [0.367, 0.7, 1.4, 2.3, 6], cam: "at:2.6,1.3,1.9:0,0.7,-0.15", size: [400, 400] },
    "sniper-head": { q: "how=sniperhead&seed=4", t: [0.367, 0.45, 0.65, 0.95, 1.4, 5], cam: "at:2.6,1.5,1.9:0,0.75,-0.3", size: [400, 400] },
    "shotgun-head": { q: "how=shothead&dist=1.6&seed=2", t: [0.38, 0.45, 0.6, 0.9, 3.5, 14], cam: "at:2.3,1.6,1.8:0.15,0.75,-0.1", size: [400, 400] },
    "roof-fall": { q: "how=fall&h=14&seed=2", t: [1.45, 1.5, 1.6, 2.4, 15, 60], cam: "at:1.6,2.2,2.2:0.6,0,0.6", size: [400, 360] },
    "grenade-beside": { q: "how=nade&dist=1.6&seed=5", t: [0.4, 0.55, 0.8, 1.2, 2, 5], cam: "at:3.2,1.7,2.6:0,0.6,-0.9", size: [800, 720], cell: 400 },
    "grenade-centre": { q: "how=nade&dist=0.4&seed=2", t: [0.367, 0.45, 0.6, 0.9, 1.4, 5], cam: "at:3.4,2.0,3.0:0,0.7,-0.7", size: [800, 720], cell: 400 },
    "knife-wound": { q: "how=cut&live=1&seed=2", t: [0.5, 1, 1.8, 3, 6], cam: "at:0.75,1.4,1.45:0,1.05,0", size: [480, 480] },
    "lost-limb": { q: "how=sever&keys=la,rl_low&seed=2", t: [0.383, 0.5, 0.8, 1.4, 2.4, 6], cam: "at:2.2,1.4,1.7:0,0.65,-0.1", size: [400, 400] },
    "holding-wound": { q: "how=hurt&zones=belly", t: [0.5, 0.8, 1.2, 2.5, 5], cam: "at:0.7,1.45,1.6:0,1.05,0", size: [380, 480] },
    "on-stairs": { q: "how=torso&ground=steps&steps=14&seed=2", t: [0.367, 0.7, 1.4, 2.3, 6], cam: "at:3.4,3.4,0.6:0,1.5,-2.6", size: [400, 400] },
    "against-wall": { q: "how=belly&wall=0.45&seed=3", t: [0.367, 0.7, 1.4, 2.3, 6], cam: "at:2.6,1.3,1.9:0,0.6,-0.2", size: [400, 400] },
    "rifle-wall": { q: "how=rifle&wall=1.3&seed=3", t: [0.367, 0.45, 0.7, 1.3, 2.4, 6], cam: "at:2.7,1.45,1.5:0,0.8,-0.5", size: [400, 400] },
  },
  duration: 6,
  setup: function (W, P) {
    const SKIN = [0xf3d2bd, 0xe8b996, 0xd4a07a, 0xb98262, 0x9a6648, 0x7a4c34, 0x5c3826, 0x3e271b];
    const HAIR = [0x1a1410, 0x3a2418, 0x0e0c0a, 0x6a4a2a, 0x8a8a8a, 0x2b2018, 0x9a6a30, 0xd8d0c0];
    CBZ.cityPeds = CBZ.cityPeds || []; CBZ.cityCops = CBZ.cityCops || []; CBZ.bots = CBZ.bots || []; CBZ.npcs = CBZ.npcs || []; CBZ.guards = CBZ.guards || [];
    if (CBZ.city) CBZ.city.arena = CBZ.city.arena || { root: W.scene, roads: [] }; else CBZ.city = { arena: { root: W.scene, roads: [] } };
    W.rnd = function (i, k) { const v = Math.sin((i + 1) * 12.9898 * k + CBZ.lab.seed * 78.233 + k * 3.7) * 43758.5453; return v - Math.floor(v); };
    const box = function (x, y, z, w, h, d, c) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; W.scene.add(m); m.updateMatrixWorld(true); return m; };
    const solid = function (m, w, d) { const p = m.position; const c = { minX: p.x - w / 2, maxX: p.x + w / 2, minZ: p.z - d / 2, maxZ: p.z + d / 2, minY: 0, maxY: p.y * 2, y0: 0, y1: p.y * 2, ref: m }; (CBZ.colliders || (CBZ.colliders = [])).push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); };
    const deck = function (x0, x1, z0, z1, y) { (CBZ.platforms || (CBZ.platforms = [])).push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: y }); if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty(); };
    if (P.wall != null) { const m = box(0, 1.6, -(+P.wall) - 0.1, 9, 3.2, 0.2, 0xb9b2a4); solid(m, 9, 0.2); }
    if (P.ground === "kerb") { box(0, 0.07, -3.4, 14, 0.14, 6.6, 0xa7a6a0); deck(-7, 7, -6.7, -0.1, 0.14); }
    const N = +P.steps || 7;
    if (P.ground === "steps") for (let i = 0; i < N; i++) { const top = 0.17 * (i + 1); box(0, top / 2, -0.3 - 0.3 * i - 1.5, 6, top, 3.0, 0xaeaca6); deck(-3, 3, -0.3 - 0.3 * i - 3.0, -0.3 - 0.3 * i, top); }

    const f = String(P.who).replace(/[@~^].*$/, "").split("-"), sex = f[0] === "f" ? "f" : "m", si = (+f[2] || 0) & 7;
    const look = { build: sex, physique: f[1] || "average", skin: SKIN[si], hair: HAIR[(si * 3) % 8], longHair: sex === "f", age: f[4] ? +f[4] : 30 };
    const hs = (/~(\w+)/.exec(P.who) || [])[1], bd = (/\^(\w+)/.exec(P.who) || [])[1]; if (hs) look.hairStyle = hs; if (bd) look.beard = bd;
    const ch = CBZ.human.build(look); W.scene.add(ch.group); try { CBZ.human.dress(ch, f[3] || "street"); } catch (e) { W.event("dress", String(e)); }
    const a = W.man = { char: ch, group: ch.group, pos: ch.group.position, hp: 100, maxHp: 100, kind: "civilian", name: "Lab", dead: false, skin: look.skin, outfit: 0x445566, target: new THREE.Vector3(), speed: 0, _lab: true, _deathSeed: W.rnd(2, 11) * 6.283 };
    CBZ.cityPeds.push(a);
    const K = this; if (!CBZ.cityKillPed) CBZ.cityKillPed = function (p, imp, cause) { if (p === a && !a.dead) { W.hit = true; K.die(W, imp || {}, cause); } };
    // (nobody starts to bandage himself with whoever did it still there)
    if (CBZ.vitals) CBZ.vitals.on("city", { safe: () => P.safe === "1" });
    const run = +P.run || 0; ch.group.rotation.y = run ? Math.PI / 2 : 0;
    W.t0 = +P.at || 0.35; ch.group.position.set(run ? -run * W.t0 : 0, P.ground === "steps" ? 0.17 * (N - 2) : 0, P.ground === "steps" ? -0.3 * (N - 2) - 0.1 : P.ground === "kerb" ? -0.55 : 0);
    a._mv = { vx: 0, vz: 0 };
    CBZ.onUpdate(22, function (dt) {
      if (a.dead) return;
      if (a.ko > 0) a.ko = Math.max(0, a.ko - dt);                                         // (the city's own clock, city/peds.js)
      if (W.hit) { if (!CBZ.body.busy(a) && a._ragSlot == null && CBZ.animChar) CBZ.animChar(ch, 0, dt); return; }
      if (run) { a.pos.x += run * dt; a._mv.vx = run; a.speed = run; ch._abSpd = run; }
      if (CBZ.animChar) CBZ.animChar(ch, run, dt);
    });
    const c = CBZ.camera; if (CBZ.player && CBZ.player.pos) CBZ.player.pos.set(0, 0, 9);
    if (c) { c.position.set(3.2, 1.6, 2.2); c.lookAt(0, 0.8, 0); }
  },
  script: function (W, P) {
    const at = W.t0;
    return [[at, function () { W.hit = true; CBZ.lab.kit.hurt(W, P); }, "it hits him"]];
  },
  // one death, the way the city deals it: the wound, the blood, the body
  hurt: function (W, P) {
    const a = W.man, ch = a.char, V = new THREE.Vector3(), how = P.how, K = this;
    const ang = (+P.from || 0) * Math.PI / 180 + ch.group.rotation.y;                     // (0 = he is shot from the front)
    const dir = { x: -Math.sin(ang), y: 0, z: -Math.cos(ang) };
    ch.group.updateMatrixWorld(true);
    const joint = function (o, dy) { o.getWorldPosition(V); V.y += dy || 0; return V.clone(); };
    const GUN = { torso: ["sidearm", 1.0, 8], belly: ["sidearm", 1.0, 8], rifle: ["ak47", 1.6, 12], leg: ["ak47", 1.5, 10], arm: ["sidearm", 1.0, 8], head: ["sidearm", 1.0, 8], neck: ["sidearm", 1.0, 8],
      sniper: ["sniper", 2.4, 60], sniperhead: ["sniper", 2.4, 60], shothead: ["shotgun", 1.5, +P.dist || 1.6], shotchest: ["shotgun", 1.5, +P.dist || 2.2] }[how];
    const ZONE = { torso: "chest", belly: "abdomen", rifle: "chest", leg: "legL", arm: "armL", head: "head", neck: "neck", sniper: "chest", sniperhead: "head", shothead: "head", shotchest: "chest" }[how];
    if (GUN) {
      const head = ZONE === "head", p = head ? joint(ch.head, 0.05) : how === "neck" ? joint(ch.neck, 0.0) : how === "leg" ? joint(ch.parts.rl, -0.22) : how === "arm" ? joint(ch.parts.la, -0.16) : joint(ch.neck, how === "belly" ? -0.46 : -0.24);
      p.x -= dir.x * (head ? 0.1 : 0.13); p.z -= dir.z * (head ? 0.1 : 0.13); if (!head && how !== "leg" && how !== "arm") { p.x += 0.05 * Math.cos(ang); p.z -= 0.05 * Math.sin(ang); }
      const imp = { fromX: a.pos.x - dir.x * GUN[2], fromZ: a.pos.z - dir.z * GUN[2], dir: dir, force: (3 + (GUN[0] === "shotgun" ? 2.2 : GUN[0] === "sniper" ? 2 : 1) * 2.7) * (0.72 + GUN[1] * 0.28), fling: GUN[0] === "shotgun" ? 6.5 : 2, cal: GUN[1], wkey: GUN[0], dist: GUN[2], point: p, share: 1, headshot: head, byPlayer: true };
      const pel = GUN[0] === "shotgun" ? 9 : 1, exit = GUN[0] !== "shotgun";
      const die = P.live !== "1";
      for (let i = 0; i < pel; i++) {
        const q = pel > 1 ? { x: p.x + (W.rnd(i, 1) - 0.5) * 0.1, y: p.y + (W.rnd(i, 2) - 0.5) * 0.12, z: p.z + (W.rnd(i, 3) - 0.5) * 0.02 } : p;
        CBZ.vitals.wound(a, { kind: "bullet", point: q, zone: ZONE, head: head, cal: GUN[1], fromX: imp.fromX, fromZ: imp.fromZ, dirX: dir.x, dirZ: dir.z, critical: die, noKill: true });
        if (i === 0 && die) K.die(W, imp, head ? "headshot" : "shot");
        if (!die && CBZ.verbs && CBZ.verbs.shot && i === 0) CBZ.verbs.shot(a, { point: q, dir: dir, cal: GUN[1], wkey: GUN[0], dist: GUN[2], share: 1, head: head });
        CBZ.gore.spray(q, pel > 1 ? 0.34 : (head ? 0.95 : 0.58) * Math.max(0.7, GUN[1]), dir, { exit: exit, cal: GUN[1], head: head });
        CBZ.bodyWound(a, q, { head: head, cal: GUN[1], dir: dir, wkey: GUN[0] });
      }
      return;
    }
    if (how === "nade") { const d = P.dist != null ? +P.dist : 0.4, x = a.pos.x - d * Math.sin(ang + Math.PI), z = a.pos.z - d * Math.cos(ang + Math.PI);
      if (CBZ.detonate) CBZ.detonate(x, 0.12, z, "grenade", { byPlayer: true }); else CBZ.cityExplosion(x, z, { power: 1, radius: 7, y: 0.12, byPlayer: true, ordnance: "grenade" }); return; }
    if (how === "fall") { a.pos.y = +P.h || 14; const ok = CBZ.ragdollThrow(a, { vx: 0.5, vy: 0, vz: 0.6, wx: 0.9 * W.rnd(1, 7), wz: 0.7 * W.rnd(2, 7), loose: 1 }); W.event("fall", "thrown " + ok); return; }
    const blade = function (part, dy, zone, slash) { const p = part.isVector3 ? part : joint(part, dy); if (part !== p) { p.x -= dir.x * 0.13; p.z -= dir.z * 0.13; }
      if (CBZ.verbs && CBZ.verbs.noteHole) CBZ.verbs.noteHole(a, zone, p);
      CBZ.vitals.wound(a, { kind: slash ? "slash" : "stab", point: p, zone: zone, dirX: dir.x, dirZ: dir.z, fromX: a.pos.x - dir.x, fromZ: a.pos.z - dir.z }); CBZ.bodyWound(a, p, { melee: "blade", bladeMm: 34, slash: !!slash, dir: dir }); CBZ.gore.spray(p, 0.5, dir, { exit: false, melee: "blade" }); return p; };
    if (how === "sever" || how === "behead") { const keys = how === "behead" ? ["head"] : String(P.keys || "la,rl_low").split(","), p = joint(ch.neck, how === "behead" ? 0.05 : -0.2);
      K.die(W, { fromX: a.pos.x - dir.x, fromZ: a.pos.z - dir.z, dir: dir, force: 5, melee: "blade", point: p, byPlayer: true }, "stabbed"); for (const k of keys) CBZ.goreSever(a, k, { dir: dir }); return; }
    if (how === "stab" || how === "bleed" || how === "cut") { const low = ch.body.worldToLocal(blade(ch.neck, -0.42, "abdomen", how === "cut")); W.at(CBZ.lab.t + 0.35, function () { blade(ch.neck, -0.3, "chest", how === "cut"); }); W.at(CBZ.lab.t + 0.75, function () { low.x += 0.03; low.y -= 0.02; blade(ch.body.localToWorld(low), 0, "abdomen", false); }); W.hit = false; return; }
    if (how === "hurt") {
      // shot and alive: zones=belly,leg (any of belly, chest, neck, arm, leg)
      const Z = { belly: [ch.neck, -0.42, "abdomen"], chest: [ch.neck, -0.26, "chest"], neck: [ch.neck, 0.04, "neck"], arm: [ch.parts.la, -0.16, "armL"], leg: [ch.parts.rl, -0.2, "legL"] };
      for (const k of (P.zones || "belly,leg").split(",")) {
        const z = Z[k]; if (!z) continue;
        const p = joint(z[0], z[1]), o = { kind: k === "belly" ? "blade" : "bullet", point: p, zone: z[2], cal: 0.7, dirX: dir.x, dirZ: dir.z, dir, dist: 6 };
        if (CBZ.verbs && CBZ.verbs.shot) CBZ.verbs.shot(a, o);
        if (CBZ.verbs && CBZ.verbs.noteHole) CBZ.verbs.noteHole(a, z[2], p);
        CBZ.vitals.wound(a, o); CBZ.bodyWound(a, p, { cal: 0.7, dir });
      }
      W.hit = false;
    }
  },
  die: function (W, imp, cause) {
    const a = W.man; W.imp = imp; W.cause = cause;
    if (!imp.dir) { const x = a.pos.x - (imp.fromX == null ? a.pos.x : imp.fromX), z = a.pos.z - (imp.fromZ == null ? a.pos.z - 1 : imp.fromZ), l = Math.hypot(x, z) || 1; imp = Object.assign({}, imp, { dir: { x: x / l, y: 0, z: z / l } }); }
    // the city's kill (city/peds.js cityKillPed)
    a.dead = true; a.hp = 0; const head = cause === "headshot", boom = cause === "explosion";
    CBZ.gore(a.pos.x, a.pos.y + 1, a.pos.z, { dir: { x: imp.dir.x, z: imp.dir.z }, amount: boom ? 1.9 : head ? 1.3 : 1, cloth: a.outfit, skin: a.skin, actor: a, imp: imp, cause: cause, head: head, explosion: boom, melee: cause === "stabbed" ? "blade" : undefined, lens: true });
    if ((boom || (!CBZ.bodyFall.dies && imp.wkey === "shotgun" && imp.dist < 7)) && CBZ.cityRagdoll) { if (CBZ.cityRagdoll(a, imp.point || { x: a.pos.x - imp.dir.x * 0.25, y: a.pos.y + 1.25, z: a.pos.z - imp.dir.z * 0.25 }, imp.dir, boom ? 20 + Math.min(14, imp.force * 0.8) : 16)) return; }
    CBZ.body.knockdown(a, { dir: { x: imp.dir.x, z: imp.dir.z }, force: imp.force, t: 9999, fall: CBZ.bodyFall.roundOf(a, imp, cause) });
  },
  frame: function (W) { return [W.man.group]; },
  probe: function (W) {
    const a = W.man, ch = a.char, f = ch.fall || {}, g = ch.group.position, au = CBZ.goreBleedAudit ? CBZ.goreBleedAudit() : null, v = new THREE.Vector3();
    ch.head.getWorldPosition(v);
    return { ok: true, summary: (a.dead ? "dead" : "alive") + ", " + (a._ragSlot != null ? "solver" : f.on ? "keyed " + (f.style || f.variant) + " " + f.phase : "up") + ", hips at " + g.x.toFixed(2) + "," + g.y.toFixed(2) + "," + g.z.toFixed(2) + ", head " + v.y.toFixed(2) + ", pools " + (au && au.pools ? au.pools.map(function (p) { return Math.round(p.ml) + " ml r " + (p.radiusM || 0).toFixed(2); }).join(" + ") : "none") };
  },
});

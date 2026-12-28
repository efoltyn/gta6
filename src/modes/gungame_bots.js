/* ============================================================
   modes/gungame_bots.js: THE NINE PEOPLE YOU PLAY GUN GAME AGAINST.

   modes/gungame.js owns the maps, the walk grid, spawns, the ladder and who
   killed whom. This file owns the opponents: who they are, what they notice,
   what they decide, how their hands move a gun, the rounds they fire, and
   what their bodies show.

   1. PEOPLE   nine of them, the same nine every match: a face, clothes, and
               HABITS (hab). tune() bends the habits by the gun in hand.
   2. SENSES   sight is CBZ.brain's cone and awareness meter. Sound is
               CBZ.brain's too (gunfire, running feet), but a bot remembers a
               sound as a PLACE WITH AN ERROR that grows with distance. Nobody
               is told where anybody is.
   3. THINK    ten times a second: fight / take cover and work the edge / push,
               flank or wait on the man who broke sight / go to a sound / hold
               a post / wander toward the shooting.
   4. HAND     the gun points where a hand put it: a look 0.2 s old, a flick
               that lands short or long, small corrections, a wrist that
               follows a runner late, a tremor, recoil climbing and being
               pulled back down, a jolt when a round hits him.
   5. ROUNDS   there is no hit chance. Each trigger pull puts a round in the
               air at the gun's own muzzle speed along where the gun points;
               it hits the wall, the dirt, or the part of a body it crosses.
   6. BODY     gun up / low / swinging in a run, crouch, lean, slide, roll,
               hop, the reload worked by both hands (CBZ.gunReload's own
               table), the look at the man he dropped, the fist in the air.
   7. LEVEL    how good they are against YOU settles toward an even game.

   gungame.js calls gg.ai.*; CBZ.gungameBotReport() is the numbers.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  const gg = CBZ && CBZ.gungame, C = gg && gg.core;
  if (!C || !THREE) return;
  const g = CBZ.game, BR = CBZ.brain, MV = CBZ.moves, BA = CBZ.ballistics;
  const rand = Math.random;                      // live behavior only; nothing is built here
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (u) => { u = clamp01(u); return u * u * (3 - 2 * u); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
  const damp = (c, t, r, dt) => c + (t - c) * (1 - Math.exp(-r * dt));
  const mj = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 - 15 * u + 6 * u * u));   // a hand's way from A to B
  const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += rand(); return (s - 2) * 1.732; };
  const YOU = gg.playerTarget;

  // The distance each gun is fought at: closes to the far edge of its band,
  // backs off from the near one..
  const BAND = {
    sidearm: [7, 16], smg: [4, 12], shotgun: [2.5, 7], carbine: [12, 28], ak47: [11, 26],
    lmg: [12, 30], sniper: [24, 70], deagle: [6, 16], fists: [0.9, 1.4],
  };
  const bandOfGun = (b) => BAND[C.rungAt(b.rung).id] || BAND.carbine;

  /* ==== 1. THE PEOPLE =======================================================
     hab, 0..1 unless said:
       react  s from noticing you to moving the gun     hand  aim error (1 = most people)
       pull   waits for the sight to settle             nerve stays put under fire
       push   goes at you                               flank goes round you
       camp   sits on a spot with a view                cover works a corner
       hop    jumps, slides, dances                     look  checks behind him
       show   lets you know about it                    hunt  wants whoever is winning
       pace   how fast he gets about                    burst rounds per pull (1 = most)
       bash   would sooner hit you with the gun */
  const PEOPLE = [
    { name: "Walt", hab: { react: 0.26, hand: 0.8, pull: 0.75, nerve: 0.65, push: 0.2, flank: 0.1, camp: 0.95, cover: 0.8, hop: 0.03, look: 0.5, show: 0.15, hunt: 0.1, pace: 0.3, burst: 0.8, bash: 0 },
      look: { build: "m", age: 57, heritage: "white", physique: "heavy", stature: 1.0, hair: 0x8f8b86, hairStyle: "short", beard: "full", torso: 0x5d4a33, collar: 0x5d4a33, arms: 0x5d4a33, legs: 0x2e3b52, shoes: 0x3a3129, hat: "flatcap", hatColor: 0x4b4a44 } },
    { name: "Tasha", hab: { react: 0.2, hand: 1.12, pull: 0.25, nerve: 0.85, push: 0.95, flank: 0.2, camp: 0, cover: 0.1, hop: 0.9, look: 0.15, show: 0.6, hunt: 0.4, pace: 1, burst: 1.2, bash: 0.2 },
      look: { build: "f", age: 24, heritage: "black", physique: "athletic", stature: 0.98, hair: 0x17130f, hairStyle: "pony", torso: 0xb0402e, collar: 0xb0402e, arms: 0x8a5a3a, legs: 0x1e1f22, shoes: 0xc9c5bc } },
    { name: "Imre", hab: { react: 0.25, hand: 1.0, pull: 0.55, nerve: 0.6, push: 0.45, flank: 0.95, camp: 0.1, cover: 0.5, hop: 0.25, look: 0.6, show: 0.1, hunt: 0.3, pace: 0.7, burst: 0.9, bash: 0.1 },
      look: { build: "m", age: 38, heritage: "easteuro", physique: "slim", stature: 1.03, hair: 0x4a3526, hairStyle: "short", beard: "stubble", torso: 0x2b3b36, collar: 0x2b3b36, arms: 0x2b3b36, legs: 0x33302b, shoes: 0x1f1d1b, hat: "beanie", hatColor: 0x24282c } },
    { name: "Benny", hab: { react: 0.19, hand: 1.25, pull: 0.05, nerve: 0.08, push: 0.3, flank: 0.2, camp: 0.3, cover: 0.65, hop: 0.45, look: 0.95, show: 0, hunt: 0, pace: 0.65, burst: 1.9, bash: 0 },
      look: { build: "m", age: 21, heritage: "white", physique: "slim", stature: 0.95, hair: 0x7a4a2e, hairStyle: "curly", torso: 0x7f8f98, collar: 0x7f8f98, arms: 0x7f8f98, legs: 0x5f5543, shoes: 0x55595e, hat: "cap", hatColor: 0x3b5470, hatBack: true } },
    { name: "Nora", hab: { react: 0.29, hand: 0.72, pull: 0.95, nerve: 0.95, push: 0.4, flank: 0.3, camp: 0.35, cover: 0.45, hop: 0, look: 0.4, show: 0, hunt: 0.3, pace: 0.4, burst: 0.6, bash: 0 },
      look: { build: "f", age: 43, heritage: "white", physique: "average", stature: 1.02, hair: 0x6b5a48, hairStyle: "bun", torso: 0x3f4a2a, collar: 0x3f4a2a, arms: 0x3f4a2a, legs: 0x46494e, shoes: 0x3a3129 }, eyes: "eyepro" },
    { name: "Dez", hab: { react: 0.23, hand: 1.0, pull: 0.45, nerve: 0.75, push: 0.7, flank: 0.4, camp: 0, cover: 0.3, hop: 0.6, look: 0.3, show: 1, hunt: 1, pace: 0.85, burst: 1.1, bash: 0.3 },
      look: { build: "m", age: 29, heritage: "caribbean", physique: "muscular", stature: 1.04, hair: 0x121315, hairStyle: "locs", beard: "goatee", torso: 0x1f2a3a, collar: 0xb9862f, arms: 0x1f2a3a, legs: 0x1e1f22, shoes: 0xb9b4a8 }, kit: ["softVest"] },
    { name: "Paulie", hab: { react: 0.27, hand: 1.25, pull: 0.3, nerve: 0.9, push: 0.85, flank: 0.25, camp: 0, cover: 0.1, hop: 0.1, look: 0.15, show: 0.8, hunt: 0.5, pace: 0.8, burst: 1.3, bash: 1 },
      look: { build: "m", age: 45, heritage: "carlatino", physique: "big", stature: 1.02, hair: 0x2a2018, bald: true, beard: "goatee", torso: 0xcfcabf, collar: 0xcfcabf, arms: 0xd8a177, legs: 0x3a4456, shoes: 0x1f1d1b } },
    { name: "Wen", hab: { react: 0.21, hand: 0.82, pull: 0.55, nerve: 0.62, push: 0.45, flank: 0.35, camp: 0.25, cover: 1, hop: 0.15, look: 0.65, show: 0.1, hunt: 0.2, pace: 0.55, burst: 0.9, bash: 0 },
      look: { build: "f", age: 31, heritage: "eastasian", physique: "slim", stature: 0.96, hair: 0x121315, hairStyle: "bob", torso: 0x4f3a5c, collar: 0x4f3a5c, arms: 0x4f3a5c, legs: 0x28303f, shoes: 0x2f3236 }, eyes: "round" },
    { name: "Cole", hab: { react: 0.21, hand: 0.8, pull: 0.6, nerve: 0.7, push: 0.6, flank: 0.5, camp: 0.1, cover: 0.6, hop: 0.5, look: 0.5, show: 0.3, hunt: 0.5, pace: 0.75, burst: 1.0, bash: 0.1 },
      look: { build: "m", age: 34, heritage: "mixed", physique: "athletic", stature: 1.0, hair: 0x2a2018, hairStyle: "crop", beard: "stubble", torso: 0x4b5320, collar: 0x4b5320, arms: 0x4b5320, legs: 0x6b5b3e, shoes: 0x5a4a36 }, kit: ["plateCarrier", "helmet"] },
  ];
  /* THE FACE that goes with the name: his skin, his skull, his eyes and, unless it is said above, his hair, all of one people
     (entities/heritage.js CBZ.somebody), the same on every machine and in every match. */
  function faced(name, look) {
    if (look.skin != null) return look;
    const W = CBZ.somebody ? CBZ.somebody("gungame|" + name, { heritage: look.heritage, fem: look.build === "f", age: [look.age, look.age] }) : { skin: 0xd8a177, hair: 0x2a2018 };
    for (const k in W) if (look[k] == null) look[k] = W[k];
    return look;
  }
  // a bigger table than nine: strangers with one of the nine's habits and his clothes, and nobody's face but their own
  const MORE = ["Gil", "Rosa", "Otis", "Ines", "Hank", "Lena", "Omar", "June", "Pete", "Mara"];
  let cast = PEOPLE;
  function dealCast(n) {
    cast = PEOPLE.slice();
    for (let i = cast.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0, t = cast[i]; cast[i] = cast[j]; cast[j] = t; }
    for (let i = cast.length; i < n; i++) {
      const src = PEOPLE[i % PEOPLE.length], alt = PEOPLE[(i * 5 + 2) % PEOPLE.length];
      const who = MORE[(i - PEOPLE.length) % MORE.length], S = src.look;
      const look = { build: /a$|^Ines|^June/.test(who) ? "f" : "m", age: 21 + ((i * 17) % 34), physique: S.physique, stature: S.stature, torso: alt.look.torso, collar: alt.look.torso, arms: alt.look.torso, legs: S.legs, shoes: S.shoes, heritage: CBZ.heritageOfName ? CBZ.heritageOfName(who) : null };
      cast.push({ name: MORE[(i - PEOPLE.length) % MORE.length] + (i - PEOPLE.length >= MORE.length ? " " + (i - 8) : ""), hab: src.hab, look: look, kit: alt.kit });
    }
  }
  // the gun in the hand bends the man: anybody with a shotgun closes, anybody
  // behind a scope sits still, anybody down to his fists stops walking at guns
  function tune(b) {
    const H = b.who.hab, S = b.sty;
    for (const k in H) S[k] = H[k];
    const r = C.rungAt(b.rung);
    if (r.melee) { S.push = 0.4 + 0.4 * H.push; S.flank = 0.85; S.camp *= 0.4; S.cover = 0.9; S.hop = Math.max(0.4, H.hop); S.look += 0.2; S.pace = Math.max(0.8, H.pace); }
    else if (r.id === "sniper") { S.camp = Math.min(1, H.camp + 0.35); S.push *= 0.3; S.pull = Math.max(0.8, H.pull); S.hop *= 0.3; S.pace *= 0.8; S.cover = Math.min(1, H.cover + 0.2); }
    else if (r.id === "shotgun" || r.id === "smg") { S.push = Math.min(1, H.push + 0.25); S.flank = Math.min(1, H.flank + 0.15); S.camp *= 0.4; S.pull *= 0.7; }
    if (r.id === "lmg") { S.push *= 0.7; S.burst *= 1.7; S.pace *= 0.85; S.hop *= 0.3; S.cover = Math.min(1, H.cover + 0.15); }
    // AND SO DOES HOW IT IS GOING FOR HIM. Two quick kills and he comes on
    // harder; dying over and over makes a timid man hide and a bold one stupid
    const m = b.mood || 0;
    if (m > 0) { S.nerve = Math.min(1, S.nerve + 0.25 * m); S.push = Math.min(1, S.push + 0.2 * m); S.show = Math.min(1, S.show + 0.3 * m); }
    else if (m < 0) {
      if (H.nerve > 0.65) { S.push = Math.min(1, S.push - 0.35 * m); S.pull = Math.max(0, S.pull + 0.25 * m); }
      else { S.nerve = Math.max(0.03, S.nerve + 0.3 * m); S.cover = Math.min(1, S.cover - 0.25 * m); S.look = Math.min(1, S.look - 0.3 * m); }
    }
  }

  /* ==== 7. THE LEVEL ========================================================
     One number, 0..1, for how good they are AGAINST YOU (never against each
     other): it moves a little each time you drop one of them or one of them
     drops you, is kept between matches, and only touches how late and how
     wide the hand is. It never touches damage, and never what they know. */
  const LV_KEY = "cbz.gungame.level";
  const LV = { k: 0.42 };
  try { const v = parseFloat(window.localStorage.getItem(LV_KEY)); if (v >= 0 && v <= 1) LV.k = v; } catch (e) { /* private window */ }
  function level(d) { LV.k = clamp(LV.k + d, 0.06, 0.96); }
  function levelSave() { try { window.localStorage.setItem(LV_KEY, LV.k.toFixed(3)); } catch (e) { /* private window */ } }
  gg.on("kill", function () { level(0.012); });
  gg.on("death", function () { level(-0.019); });
  gg.on("matchend", function (e) { level(e && e.win ? 0.05 : -0.012); levelSave(); });
  function topRung() { let r = gg.playerRung; for (let i = 0; i < gg.bots.length; i++) if (gg.bots[i].rung > r) r = gg.bots[i].rung; return r; }
  // how sharp he is against this one (0 dull .. 1 sharp)
  function sharp(foe) {
    if (!foe || !foe.isPlayer) return 0.55;
    const gap = topRung() - gg.playerRung;
    return clamp(LV.k + (gap >= 3 ? -0.12 : gap <= 0 && gg.playerRung > 2 ? 0.07 : 0), 0.03, 1);
  }

  /* ==== THE NUMBERS (CBZ.gungameBotReport) ================================== */
  const EDGE = [6, 12, 20, 32, 999];
  const ST = {};
  function statReset() {
    ST.alive = 0; ST.stuck = 0; ST.cover = 0; ST.fight = 0; ST.shots = [0, 0, 0, 0, 0]; ST.hits = [0, 0, 0, 0, 0]; ST.heads = 0;
    ST.reload = 0; ST.reloadCover = 0; ST.bash = 0; ST.hop = 0; ST.slide = 0; ST.roll = 0; ST.flank = 0; ST.peek = 0; ST.run = 0; ST.dist = 0;
    ST.who = {};
  }
  statReset();
  function bandOf(d) { let i = 0; while (d > EDGE[i]) i++; return i; }
  function whoStat(b) { return ST.who[b.name] || (ST.who[b.name] = { shots: 0, hits: 0, cover: 0, alive: 0, dist: 0 }); }
  CBZ.gungameBotReport = function () {
    const acc = {}, lab = ["0-6", "6-12", "12-20", "20-32", "32+"];
    for (let i = 0; i < 5; i++) acc[lab[i]] = { shots: ST.shots[i], hit: ST.shots[i] ? +(ST.hits[i] / ST.shots[i]).toFixed(3) : null };
    const pc = (v) => +(v / Math.max(1, ST.alive)).toFixed(3);
    return { level: +LV.k.toFixed(3), aliveSec: Math.round(ST.alive), stuckShare: pc(ST.stuck), coverShare: pc(ST.cover), fightShare: pc(ST.fight),
      accuracy: acc, heads: ST.heads, reloads: ST.reload, reloadsBehindCover: ST.reloadCover, bashes: ST.bash, hops: ST.hop, slides: ST.slide, rolls: ST.roll,
      flanks: ST.flank, peeks: ST.peek, metres: Math.round(ST.dist), who: ST.who };
  };

  /* ==== THE GROUND THEY KNOW ================================================
     From the walk grid, once a match: the cells that hug something (cover
     candidates, bucketed), and POSTS: a back to a wall and a long view. */
  let spots = null, posts = [], SPB = 6;
  const _rh = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  const RAYO = { inside: true };
  function openTo(x, y, z, yaw, max) {
    const c = CBZ.rayColliders(x, y, z, Math.sin(yaw), 0, Math.cos(yaw), max, _rh, RAYO);
    return c ? _rh.t : max;
  }
  function survey() {
    const N = gg.nav; spots = null; posts = [];
    if (!N) return;
    const bw = Math.ceil(N.w / SPB), bh = Math.ceil(N.h / SPB);
    spots = { bw: bw, cell: new Array(bw * bh) };
    const edge = [];
    for (let k = 0; k < N.walk.length; k++) {
      if (!N.walk[k] || N.clear[k] > 2) continue;
      const b = (((k / N.w) | 0) / SPB | 0) * bw + ((k % N.w) / SPB | 0);
      (spots.cell[b] || (spots.cell[b] = [])).push(k);
      edge.push(k);
    }
    const tries = Math.min(150, edge.length); let base = 0;
    for (let i = 0; i < tries; i++) base += N.floor[edge[(i * 7919 + 13) % edge.length]] / tries;
    for (let i = 0; i < tries; i++) {
      const k = edge[(i * 7919 + 13) % edge.length], x = C.cellX(N, k), z = C.cellZ(N, k), y = N.floor[k] + 1.4;
      let best = 0, yaw = 0, open = 0;
      const d = [];
      for (let a = 0; a < 10; a++) { const v = openTo(x, y, z, a / 10 * TAU, 38); d.push(v); if (v > 12) open++; }
      for (let a = 0; a < 10; a++) { const s = d[a] + 0.7 * (d[(a + 1) % 10] + d[(a + 9) % 10]); if (s > best) { best = s; yaw = a / 10 * TAU; } }
      const s = best - open * 6 + clamp((N.floor[k] - base) * 5, -10, 20);      // and off the ground if there is one
      if (open <= 5 && best > 40) posts.push({ x: x, z: z, yaw: yaw, s: s, usedT: -99 });
    }
    posts.sort((a, b) => b.s - a.s);
    const keep = [];
    for (const p of posts) { if (keep.length >= 16) break; if (!keep.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 9)) keep.push(p); }
    posts = keep;
  }

  /* ==== THE BODY COUNT: make, arm, reset ==================================== */
  const _z3 = () => new THREE.Vector3();
  function dress(b) {
    const ch = b.char;
    if (b.who.kit && CBZ.cityArmorDressPed) { try { CBZ.cityArmorDressPed(b, b.who.kit); } catch (e) { /* no armour file */ } }
    if (b.who.eyes && CBZ.eyewear && ch.neck) { try { const m = CBZ.eyewear.make(ch, b.who.eyes); if (m) ch.neck.add(m); } catch (e) { /* no eyewear file */ } }
    ch.soldier = { carry: null, stance: "stand", cover: null };
  }
  function make(i, x, z) {
    const who = cast[i % cast.length];
    const ch = CBZ.makeCharacter(faced(who.name, who.look));
    ch.group.position.set(x, C.mapFloor(x, z), z);
    ch.group.rotation.y = rand() * TAU;
    const b = {
      kind: "gungame", _ggBot: true, isPlayer: false, who: who, sty: {},
      char: ch, group: ch.group, pos: ch.group.position,
      name: who.name, data: { name: who.name },
      hp: 100, maxHp: 100, dead: false, ko: 0, escaped: false,
      armed: true, weapon: C.rungAt(0).name, rung: 0, rungKills: 0, kills: 0, deaths: 0,
      outfit: who.look.torso, skin: who.look.skin, _lookOpts: who.look,
      speed: 0, target: new THREE.Vector3(x, 0, z), crouch: false, _hitX: 0, _hitY: 1.5, _hitZ: 0,
      spawnT: 1.2, respawnT: 0, _hpSeen: 100, meleeCD: 0,
      lk: { x: 0, z: 0, vx: 0, vz: 0, t: -99 }, snd: { x: 0, z: 0, t: -99, d: 0, kind: "" },
      A: { yaw: 0, pitch: 0, vy: 0, vp: 0, lwy: 0, lwp: 0, ay: 0, ap: 0, st: 1, sd: 1, wait: 0, ty: 0, tp: 0, ky: 0, kp: 0, fy: 0, fp: 0, err: 9, px: 0, py: 0, pz: 0, vx: 0, vz: 0, pd: 10 },
      H: new Float32Array(32 * 4), hi: 0, hn: 0, hc: 0,
      J0: new Float32Array(26), JF: new Float32Array(26), jKey: "", jT: 9, jD: 0.2,
      cv: { x: 0, z: 0, low: false, px: 0, pz: 0, side: 1, peek: false, tx: 0, tz: 0, why: "", ph: "go", t: 0, n: 0, wait: 0, fresh: 0 },
      nx: 0, ny: 0, beat: null, hop: null, slide: null, bolt: -1, pump: -1, w: null, mag: 0,
      mood: 0, owe: null, draw: null, down: 0, _mv: null,
    };
    b.lastX = x; b.lastZ = z;
    dress(b); tune(b); reset(b);
    return b;
  }
  function arm(b, fresh) {
    const r = C.rungAt(b.rung), old = b.w || null, had = !!(b._weaponProp && b._weaponProp.visible);
    if (r.melee) { b.armed = false; b.weapon = null; b.w = null; }
    else { b.armed = true; b.weapon = r.name; b.w = CBZ.weaponById ? CBZ.weaponById(r.id) : null; }
    b.mag = b.w ? b.w.magSize || b.w.mag || 10 : 0;
    b.rl = null; b.bolt = -1; b.pump = -1; b.burst = 0; b.fireCD = 0.25; b.upT = 0;
    tune(b);
    if (!fresh || !had) { b.draw = null; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(b); b.swapT = 0.3; return; }
    // THE NEXT GUN UP THE LADDER is drawn: the old one goes down behind his
    // hip (a long one over behind the shoulder blade), the new one comes out
    // of there, and he cannot shoot until it is up. A heavy gun takes longer.
    const hv = (g2) => (g2 && g2.hold && g2.hold.heavy ? g2.hold.heavy : 0);
    const T = 0.46 + 0.22 * hv(old) + 0.3 * hv(b.w);
    partsHome(b);
    b.draw = { t: 0, T: T, done: false, a: !!(old && old.hold && old.hold.heavy > 0.2), b: !!(b.w && b.w.hold && b.w.hold.heavy > 0.2) };
    b.swapT = T + 0.12;
  }
  function drawTick(b, dt) {
    const d = b.draw; if (!d) return;
    d.t += dt;
    if (!d.done && d.t >= d.T * 0.5) { d.done = true; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(b); if (nearEar(b, 22)) CBZ.sfxAt("shell", b.pos.x, b.pos.z, { volume: 0.35, pitch: 0.8, force: true, ghost: true }); }
    if (d.t >= d.T) { b.draw = null; if (!b.foeSeen && !b.foe && b.w) beat(b, "check"); }
  }
  function reset(b) {
    BR.memory.forget(b);
    b.foe = null; b.foeSeen = false; b.lostT = 99; b.react = 0; b.track = 0; b.hurtBy = null; b.hurtT = 99; b.glance = null;
    b.earT = BR.now(); b.lk.t = -99; b.snd.t = -99; b.hn = 0;
    b.plan = "roam"; b.lost = null; b.gx = null; b.gz = 0; b.pace = "run"; b.path = null; b.pathI = 0; b.repathT = 0; b.via = null; b.stuckT = 0;
    b.stance = "stand"; b.lx = null; b.lz = 0; b.gun = "low"; b.rattle = 0; b.fled = false; b.covNext = 0; b.footT = 0; b.holdT = 0; b.post = null;
    b.chkT = 3 + rand() * 8; b.chkK = 0; b.side = rand() < 0.5 ? 1 : -1; b.strideD = 0; b.thinkT = rand() * 0.12; b.percAcc = 0;
    upright(b); b.beat = null; b.rl = null; b.upT = 0; b.armsUp = false; b.hush = 0; b.down = 0; b.fendN = -1; b.cornerD = 99; b.snd.t0 = -99; b.scanT = 0; b.alertT = 0; b.roamT = 0; b.sndT = 0; b.earLook = 0; b.beatWait = 0; b.wayYaw = null; b.fireCD = 0.4 + rand() * 0.4; b.burst = 0; b.trig = 0; b.swapT = 0.3; b.track = 0; b.meleeCD = 0; b.shotsAt = 0;
    b.crouch = false; b._hitX = b._hitZ = 0; b._hitY = 1.5; b.nx = 0; b.ny = 0; b.jKey = ""; b.jT = 9; b.sprinting = false;
    const A = b.A; A.yaw = b.group.rotation.y; A.pitch = 0; A.vy = A.vp = A.ky = A.kp = A.fy = A.fp = A.ty = A.tp = 0; A.st = A.sd = 1; A.wait = 0; A.lwy = A.yaw; A.lwp = 0; A.err = 9;
    if (b.char) { b.char.fightStance = false; if (b.char.soldier) { b.char.soldier.carry = null; b.char.soldier.stance = "stand"; b.char.soldier.cover = null; } }
  }

  /* ==== 2. SENSES =========================================================== */
  const _spot = { range: 70, fovHalf: 1.5, eyeY: 1.5, targetY: 1.2 };
  function rungOf(e) { return e.isPlayer ? gg.playerRung : e.rung; }
  const rigOf = (e) => (e.isPlayer ? CBZ.playerChar : e.char);
  // 0 up, 1 low (crouched, sliding, on a knee), 2 flat on his face, 3 flat on his back
  function posture(e) {
    const f = rigOf(e) && rigOf(e).fall;
    if (f && f.on && f.phase !== "getup") return f.variant === "kneel" ? 1 : f.variant === "face" ? 2 : 3;
    return (e.isPlayer ? CBZ.player.crouch : e.crouch || e.slide || e.rollT > 0) ? 1 : 0;
  }
  function yawOf(e) { const o = e.isPlayer ? CBZ.playerChar && CBZ.playerChar.group : e.group; return o ? o.rotation.y : 0; }
  function hidden(e) { return e.dead || (e.isPlayer ? gg.spawnProtectT > 0 : e.spawnT > 0); }
  function consider(b, e, dt, top) {
    if (e === b || hidden(e)) return;
    const S = b.sty, dx = e.pos.x - b.pos.x, dz = e.pos.z - b.pos.z, d = Math.hypot(dx, dz);
    if (d > 70) return;
    const mine = e === b.foe && b.lostT < 2.5;
    _spot.fovHalf = mine ? 1.9 : 1.5;
    _spot.eyeY = C.eyeY(b) - (b.pos.y || 0);
    _spot.targetY = C.chestY(e) - (e.pos.y || 0);
    const aw = BR.perception.awareness(b, e, dt, _spot);
    const rec = BR.memory.lastSeen(b, e);
    if (!rec || !rec.visible) return;
    if (aw < 1 && !(mine || d < 3.5 || (e === b.hurtBy && b.hurtT < 1.5))) {
      if (aw > _pk.ga) { _pk.ga = aw; _pk.gl = e; }       // something moved over there
      return;
    }
    let s = d;
    if (mine) s -= 9;
    if (e === b.hurtBy && b.hurtT < 3) s -= 14;
    if (b.owe && b.owe.who === e) s -= 6 + 6 * S.show;    // the one who got him last time
    const er = rungOf(e);
    if (er >= top && top >= 3) s -= 3 + 12 * S.hunt;
    if (C.rungAt(er).melee) s -= 14;                      // one kill from winning: everybody wants him
    if (top - er >= 4) s += 8;
    const away = Math.cos(yawOf(e) - Math.atan2(-dx, -dz));
    if (away < 0) s -= 4;                                 // his back is turned
    let on = 0;
    for (let i = 0; i < gg.bots.length; i++) { const o = gg.bots[i]; if (o !== b && !o.dead && o.foe === e && o.foeSeen) on++; }
    s += Math.min(3, on) * 5;                             // he is busy with somebody else already
    if (s < _pk.bs) { _pk.bs = s; _pk.best = e; }
  }
  const _pk = { best: null, bs: 0, gl: null, ga: 0 };
  function perceive(b, dt) {
    const top = topRung();
    _pk.best = null; _pk.bs = 1e9; _pk.gl = null; _pk.ga = 0.3;
    if (!CBZ.player.dead) consider(b, YOU, dt, top);
    for (let i = 0; i < gg.bots.length; i++) consider(b, gg.bots[i], dt, top);
    const e = _pk.best;
    b.glance = e ? null : _pk.gl;
    if (!e) { b.foeSeen = false; return; }
    if (e !== b.foe || !b.foeSeen) {
      const S = b.sty, was = e === b.foe && b.lostT < 2;
      const ready = was || (e === b.hurtBy && b.hurtT < 1.5) || b.gun === "up";
      // his gun was already on that doorway: whoever walks into it is late
      const laid = b.gun === "up" && b.upT > 0.3 && b.speed < 1.6 && Math.abs(wrap(Math.atan2(e.pos.x - b.pos.x, e.pos.z - b.pos.z) - gunYaw(b))) < 0.4;
      if (!b.foeSeen || e !== b.foe) b.react = Math.max(b.react, S.react * (was ? 0.45 : laid ? 0.5 : ready ? 0.8 : 1.15) * (1.4 - 0.65 * sharp(e)) + rand() * 0.12);
      if (e !== b.foe) { b.track = 0; b.hn = 0; b.footT = 0; b.shotsAt = 0; b.hush = 0; b.aimUp = rand() < 0.1 + 0.3 * S.pull * (S.hand < 1 ? 1 : 0.3) ? 0.44 : (rand() - 0.5) * 0.24; b.burst = 0; }
      b.beat = null; b.beatWait = 0;
      if (CBZ.faceMood) CBZ.faceMood(b.char, S.nerve < 0.3 ? "fear" : S.push > 0.75 || S.show > 0.8 ? "angry" : "hard", 1, 2600);
    }
    // caught in the open at a sprint: down on his hip before the other man has settled his sights
    if (!b.foeSeen && b.speed > 4.4 && b.w && rand() < 0.4 * b.sty.hop) skid(b);
    b.foe = e; b.foeSeen = true; b.lost = null; b.lostT = 0;
    BR.memory.see(b, e);
  }
  // a sound is a place, give or take
  function ears(b) {
    const h = BR.memory.heard(b);
    if (!h || h.t <= b.earT) return;
    b.earT = h.t;
    const small = h.kind !== "gunshot";                   // feet on the floor, a magazine going in
    if (small && b.foeSeen) return;
    const err = small ? 0.4 + h.d * 0.12 : 1 + h.d * 0.11, a = rand() * TAU, e = err * (0.35 + rand() * 0.8);
    const s = b.snd;
    s.x = h.x + Math.sin(a) * e; s.z = h.z + Math.cos(a) * e; s.t = h.t; s.d = h.d; s.kind = h.kind;
    // whatever he decides to do about it, his head goes round, and close to he brings the gun up
    if (!b.foeSeen && h.d < 45 && clock > (b.earNext || 0)) { b.earLook = clock + 0.7 + rand() * 0.6; b.earNext = clock + 2.5 + rand() * 3; if (h.d < 18) b.alertT = 1.6; else if (!small && h.d < 40 && rand() < 0.4 + 0.5 * b.sty.look) b.alertT = 1.2; }
    if (h.source && h.source === b.foe && !b.foeSeen && b.lostT < 9) { b.lk.x = s.x; b.lk.z = s.z; b.lk.vx = b.lk.vz = 0; b.lk.t = h.t; }
  }
  function noise(src, x, z, r, kind) { BR.perception.noise(x, z, r, kind, src); if (kind === "gunshot") { heatAt(x, z); gg.troubleAt(x, z); } }
  // where the shooting has been lately (each bot only counts what was in earshot)
  const HEAT = []; let heatI = 0;
  function heatAt(x, z) { const h = HEAT[heatI] || (HEAT[heatI] = { x: 0, z: 0, t: -99 }); h.x = x; h.z = z; h.t = clock; heatI = (heatI + 1) % 14; }
  let clock = 0, stepP = 0, youRl = false;
  function playerSteps(dt) {
    const P = CBZ.player, sp = YOU.speed, rl = !!(CBZ.fps && CBZ.fps.reloading > 0);
    if (rl && !youRl && !P.dead) noise(YOU, P.pos.x, P.pos.z, 11, "reload");
    youRl = rl;
    if (P.dead || P.crouch || sp < 2.6) { stepP = 0.3; return; }
    stepP -= dt;
    if (stepP <= 0) { stepP = 0.42; noise(YOU, P.pos.x, P.pos.z, sp > 5 ? 17 : 12, "footstep"); }
  }

  /* ==== WALKING ABOUT ======================================================= */
  const SPEED = { sneak: 1.5, walk: 2.1, strafe: 2.7, run: 4.1, sprint: 5.5 };
  let budget = 0;
  function go(b, x, z, pace) { b.gx = x; b.gz = z; b.pace = pace; }
  function halt(b) { b.gx = null; b.path = null; }
  function at(b, x, z, r) { return (b.pos.x - x) * (b.pos.x - x) + (b.pos.z - z) * (b.pos.z - z) < r * r; }
  function walkable(x, z) { const N = gg.nav, k = N ? C.cellOf(N, x, z) : -1; return k >= 0 && !!N.walk[k]; }
  // the outside of a blind corner: the wide line, so the edge opens a slice at a time
  function widen(b, path) {
    let px = b.pos.x, pz = b.pos.z;
    for (let i = 0; i < path.length - 1; i++) {
      const w = path[i], n = path[i + 1];
      const ax = w.x - px, az = w.z - pz, al = Math.hypot(ax, az) || 1, bx = n.x - w.x, bz = n.z - w.z, bl = Math.hypot(bx, bz) || 1;
      const ox = ax / al - bx / bl, oz = az / al - bz / bl, ol = Math.hypot(ox, oz);
      px = w.x; pz = w.z;
      if (ol < 0.35) continue;
      for (let r = 1.3; r > 0.4; r -= 0.45) {
        const x = w.x + ox / ol * r, z = w.z + oz / ol * r;
        if (walkable(x, z) && C.navLine(gg.nav, x, z, n.x, n.z)) { w.x = x; w.z = z; px = x; pz = z; break; }
      }
    }
  }
  const _wp = { x: 0, z: 0, leg: false };
  function steer(b, dt) {
    if (b.gx == null) return null;
    const N = gg.nav;
    b.repathT -= dt;
    if (!N || C.navLine(N, b.pos.x, b.pos.z, b.gx, b.gz)) { b.path = null; _wp.x = b.gx; _wp.z = b.gz; _wp.leg = false; return _wp; }
    const moved = !b.path || Math.abs(b.pgx - b.gx) + Math.abs(b.pgz - b.gz) > 1.4;
    if (moved && b.repathT <= 0 && budget > 0) {
      budget--;
      b.path = C.findPath(N, b.pos.x, b.pos.z, b.gx, b.gz); b.pathI = 0; b.pgx = b.gx; b.pgz = b.gz; b.repathT = 0.4 + rand() * 0.3;
      if (!b.path) { b.gx = null; return null; }
      if (clock - Math.max(b.snd.t0 || -99, b.lostT < 9 ? clock : -99) < 9 || b.sty.pull > 0.6) widen(b, b.path);
    }
    if (!b.path) return null;
    while (b.pathI < b.path.length - 1 && at(b, b.path[b.pathI].x, b.path[b.pathI].z, 0.7)) b.pathI++;
    const w = b.path[Math.min(b.pathI, b.path.length - 1)];
    _wp.x = w.x; _wp.z = w.z; _wp.leg = b.pathI < b.path.length - 1;
    return _wp;
  }
  // half way over something: that finishes whatever he has changed his mind about since
  function vaulting(b, dt) {
    const T = CBZ.characterTraversal; if (!T) { b._traversal = null; return false; }
    const owned = T.step(b, b.char, dt, true);
    if (!b._traversal) b._ggTravT = 0.36;
    return owned;
  }
  // over the low stuff, on its top never (systems/physics.js)
  function vault(b, dt, tx, tz, spd) {
    const T = CBZ.characterTraversal;
    if (!T || !b.char || !(CBZ.modeHas && CBZ.modeHas("traverse"))) return false;
    b._ggTravT = (b._ggTravT || 0) - dt;
    if (b._ggTravT > 0 || b.hop || b.slide) return false;
    const vx = tx - b.pos.x, vz = tz - b.pos.z;
    if (Math.hypot(vx, vz) < 0.9) return false;
    b._ggTravT = 0.15;
    const ok = T.start(b, b.char, vx, vz, { speed: spd, radius: 0.5, height: (b.char.metric && b.char.metric.height) || 1.7,
      allowTop: false, cars: false, npc: true, running: true, sprinting: spd > 4 });
    return !!(ok && T.step(b, b.char, dt, true));
  }
  function jump(b, h) { if (b.hop || b.slide || b.rollT > 0 || b._traversal || b.char.landPose) return; b.hop = { t: -0.1, T: 0.4 + h * 0.35, h: h }; ST.hop++; }
  function skid(b) {
    if (b.hop || b.slide || b.rollT > 0 || b._traversal || b.speed < 3.8) return false;
    const m = MV.motor(b), l = Math.hypot(m.vx || 0, m.vz || 0);
    if (l < 3) return false;
    b.slide = { t: 0, T: 0.7, vx: m.vx / l * 6.2, vz: m.vz / l * 6.2 }; ST.slide++;
    if (nearEar(b, 26)) CBZ.sfxAt("whoosh", b.pos.x, b.pos.z, { volume: 0.4, force: true, ghost: true });
    return true;
  }
  const ROLL = 0.76;
  function roll(b) {
    if (b.hop || b.slide || b.rollT > 0 || b._traversal || b.char.landPose || b.speed < 3) return false;
    b.rollT = ROLL; b.rollS = rand() < 0.5 ? 1 : -1; ST.roll++;
    if (nearEar(b, 26)) CBZ.sfxAt("whoosh", b.pos.x, b.pos.z, { volume: 0.45, force: true, ghost: true });
    return true;
  }
  function nearEar(b, r) { const p = CBZ.player.pos; return !!CBZ.sfxAt && (b.pos.x - p.x) * (b.pos.x - p.x) + (b.pos.z - p.z) * (b.pos.z - p.z) < r * r; }

  /* ==== COVER ================================================================
     Something solid between him and where he thinks the other man is: over his
     head (he works the side of it) or chest high (he comes up over it). */
  function shut(tx, ty, tz, x, y, z) { return C.segBlocked(tx, ty, tz, x, y, z); }
  const DIRS = [0, 0.785, 1.571, 2.356, 3.142, 3.927, 4.712, 5.498];
  function takeCover(b, tx, tz, why) {
    const N = gg.nav; if (!N || !spots) return false;
    const R = why === "stalk" ? 3 : 2, ci = ((b.pos.x - N.x0) / SPB) | 0, cj = ((b.pos.z - N.z0) / SPB) | 0;
    const ey = C.mapFloor(tx, tz) + 1.5, dNow = Math.hypot(tx - b.pos.x, tz - b.pos.z);
    let best = -1, bestS = -1e9, low = false, rays = 0;
    for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
      if (i < 0 || j < 0 || i >= spots.bw) continue;
      const L = spots.cell[j * spots.bw + i]; if (!L) continue;
      for (let q = 0; q < 3 && rays < 46; q++) {
        const k = L[(rand() * L.length) | 0], x = C.cellX(N, k), z = C.cellZ(N, k);
        const d = Math.hypot(x - b.pos.x, z - b.pos.z), dT = Math.hypot(x - tx, z - tz);
        if (d > 15 || dT < 3.2) continue;
        let s = -d * (why === "peek" ? 1.5 : 1);
        if (why === "stalk") s -= dT * 1.3; else if (dT < dNow - 2) s -= (dNow - dT) * 1.2;
        for (let o = 0; o < gg.bots.length; o++) { const e = gg.bots[o]; if (e !== b && !e.dead && Math.abs(e.pos.x - x) + Math.abs(e.pos.z - z) < 2.5) s -= 12; }
        if (s < bestS) continue;
        rays++;
        const fy = N.floor[k];
        if (!shut(tx, ey, tz, x, fy + 0.8, z)) continue;
        const lo = !shut(tx, ey, tz, x, fy + 1.45, z);
        if (lo) s -= 1.5;
        s += clamp((fy - ey + 1.5) * 1.4, -2, 4);          // looking down at him beats looking up
        if (s > bestS) { bestS = s; best = k; low = lo; }
      }
    }
    if (best < 0) return false;
    const c = b.cv, x = C.cellX(N, best), z = C.cellZ(N, best), fy = N.floor[best];
    c.x = x; c.z = z; c.low = low; c.tx = tx; c.tz = tz; c.why = why; c.ph = "go"; c.t = 0; c.n = 0; c.fresh = clock; c.max = 1 + ((rand() * 2.6 * (0.5 + b.sty.cover)) | 0); c.wait = 0.4 + rand() * 0.5;
    c.peek = low; c.px = x; c.pz = z; c.side = 1; c.yaw = Math.atan2(tx - x, tz - z);
    if (!low) {
      // the edge he works: the nearest step from which the other place shows
      let bs = 1e9;
      for (let r = 0.9; r <= 1.8; r += 0.9) {
        for (let a = 0; a < 8; a++) {
          const px = x + Math.sin(DIRS[a]) * r, pz = z + Math.cos(DIRS[a]) * r;
          if (!walkable(px, pz) || shut(tx, ey, tz, px, fy + 1.4, pz)) continue;
          const s = r + Math.max(0, Math.cos(DIRS[a] - c.yaw)) * 0.6;
          if (s < bs) { bs = s; c.px = px; c.pz = pz; c.peek = true; }
        }
        if (c.peek) break;
      }
      // which way he leans out: + = toward the model's left (+X)
      if (c.peek) { const rx = c.px - x, rz = c.pz - z; c.side = rx * Math.cos(c.yaw) - rz * Math.sin(c.yaw) >= 0 ? 1 : -1; }
    }
    b.plan = "cover"; b.lost = null; b.path = null; b.repathT = 0; b.footT = 0;
    return true;
  }
  function goSee(b, x, z, quick) { b.plan = "check"; b.via = null; b.chkX = x; b.chkZ = z; b.chkQ = !!quick; b.snd.t0 = clock; b.sndT = b.snd.t; }
  function leaveCover(b) { b.plan = "roam"; b.stance = "stand"; b.peekK = 0; b.gx = null; b.lost = null; }
  function hurtLine(S) { return 24 + 38 * (1 - S.nerve); }
  function coverStep(b, dt) {
    const c = b.cv, S = b.sty, foe = b.foe, seen = b.foeSeen && foe, melee = !b.w;
    c.t += dt;
    if (seen) { c.tx = foe.pos.x; c.tz = foe.pos.z; c.fresh = clock; }
    const dT = Math.hypot(c.tx - b.pos.x, c.tz - b.pos.z);
    b.lx = c.tx; b.lz = c.tz; b.peekK = 0;
    const cap = b.w ? b.w.magSize || 10 : 0;
    if (c.ph === "go") {
      const d = Math.hypot(b.pos.x - c.x, b.pos.z - c.z);
      const back = seen && b.mag > 0 && !melee && d < 3.5 && !b.rl;         // a few steps: backs in with the gun on him
      go(b, c.x, c.z, back ? "strafe" : "sprint"); b.gun = back ? "up" : "low"; b.stance = "stand";
      if (!back && d < 3 && d > 1.6 && b.speed > 4.2 && S.hop > 0.2 && rand() < 0.3 + 0.5 * S.hop) skid(b);
      else if (!back && b.hurtT < 0.25 && S.hop > 0.35 && rand() < 0.3) roll(b);
      if (b.mag <= 0 && !b.rl && !seen && b.w) reload(b);
      if (d < 0.5) { c.ph = "in"; c.t = 0; halt(b); }
      else if (c.t > 6) leaveCover(b);
      return;
    }
    if (c.ph === "in") {
      halt(b);
      b.stance = c.low || S.nerve < 0.3 || c.why === "stalk" ? "crouch" : "stand";
      b.gun = "up";
      // FEET ON THE OTHER SIDE OF IT, or a magazine going into a gun over
      // there. The bold go round while his hands are full; the timid slip off
      // before he arrives; everybody else lets him come and has the gun on the
      // place he will come from
      const s = b.snd;
      if (!seen && s.kind !== "gunshot" && BR.now() - s.t < 0.9 && s.d < 11) {
        if (s.kind === "reload" && S.push > 0.35 && !b.rl && (melee || b.mag > 0)) { leaveCover(b); goSee(b, s.x, s.z, true); return; }
        if (S.nerve < 0.35 && c.slip !== 1 && (b.rl || b.hp < 55)) { if (takeCover(b, s.x, s.z, c.why)) { c.slip = 1; return; } }
        b.lx = s.x; b.lz = s.z; b.stance = c.low || S.pull > 0.5 ? "crouch" : "stand"; c.wait = Math.max(c.wait, c.t + 0.6);
      }
      if (!c.low && c.peek) { b.lx = lerp(c.px, c.tx, 0.3); b.lz = lerp(c.pz, c.tz, 0.3); }        // eyes on the edge
      if (b.w && b.mag < cap * 0.55 && !b.rl) reload(b);
      if (seen && c.t > 0.25) {                                            // he has come round it
        if (b.mag > 0 && !b.rl) { leaveCover(b); b.plan = "fight"; return; }
        if (dT < 4 && (S.push > 0.4 || melee)) { leaveCover(b); b.plan = "fight"; return; }
        if (b.rl && dT > 4) { if (!takeCover(b, c.tx, c.tz, c.why)) leaveCover(b); return; }
      }
      const whole = b.hp >= Math.min(95, hurtLine(S) + 30) || c.t > 7;
      if (b.rl || c.t < c.wait || (c.why === "heal" && !whole)) return;
      if (melee) { if (c.t > 1.2 + 2.5 * (1 - S.push) || dT < 6) { leaveCover(b); b.via = null; b.lost = rand() < S.flank ? "flank" : "push"; b.foe = b.foe || null; } return; }
      if (c.n < c.max && c.peek && clock - c.fresh < 9 && S.cover > 0.2) {
        // the quick ones show a shoulder first, to see who shoots at it
        c.bait = !c.bait && rand() < 0.3 * S.hop + (S.cover > 0.9 ? 0.35 : 0);
        c.ph = "out"; c.t = 0; if (!c.bait) c.n++; c.hp = b.hp; b.burstN = 0; ST.peek++; return;
      }
      leaveCover(b);
      if (b.foe && b.lostT < 12) b.lost = rand() < S.flank + 0.2 ? "flank" : rand() < S.push ? "push" : "hold";
      return;
    }
    // out on the edge, or up over it, gun first
    if (c.ph === "out") {
      b.gun = "up"; b.peekK = 1; b.stance = "stand";
      if (c.low) halt(b); else go(b, c.px, c.pz, "strafe");
      if (c.bait) { b.hush = clock + 0.3; if (c.t > 0.26 + 0.1 * S.pull) { c.ph = "back"; c.t = 0; } return; }
      const long = 0.7 + S.pull * 0.9;
      const hit = b.hp < c.hp - 1, done = seen && b.burstN >= (S.pull > 0.6 ? 2 : 1) && b.burst <= 0;
      if ((hit && S.nerve < 0.92) || b.mag <= 0 || (done && c.t > 0.5) || (!seen && c.t > long) || c.t > 3.2) {
        if (seen && S.nerve > 0.6 && foe.hp < 40 && b.mag > 3 && !hit) return;      // nearly has him: stays on it
        c.ph = "back"; c.t = 0;
      }
      return;
    }
    // and in again, gun still pointing where he was
    b.gun = "up"; b.stance = c.low ? "crouch" : "stand";
    if (c.low) halt(b); else go(b, c.x, c.z, "strafe");
    if (c.t > 1.3 || at(b, c.x, c.z, 0.45)) { c.ph = "in"; c.t = 0; c.wait = c.bait ? 0.15 + rand() * 0.25 : 0.35 + rand() * (0.6 + 1.3 * (1 - S.nerve)); }
  }

  /* ==== 3. WHAT HE DOES ABOUT IT ============================================ */
  function reload(b) {
    if (!b.w || b.rl) return;
    const cap = b.w.magSize || 10; if (b.mag >= cap) return;
    const per = b.w.shellReload ? 1 : 0;
    b.rl = { t: 0, dur: Math.max(0.42, (b.w.reload || 1.2)) * (per ? 1.25 : 1.12 + 0.25 * (1 - b.sty.nerve)), per: per, out: false, seat: false, first: true, last: !per };
    b.burst = 0; b.bolt = -1; ST.reload++; if (b.plan === "cover") ST.reloadCover++;
    if (nearEar(b, 30)) CBZ.sfxAt("reload", b.pos.x, b.pos.z, { volume: 0.75, force: true, ghost: true });
    noise(b, b.pos.x, b.pos.z, 11, "reload");
  }
  function reloadTick(b, dt) {
    const r = b.rl; if (!r) return;
    r.t += dt;
    // shell by shell: the gun stays down at his chest until he has decided this one is the last
    if (r.per && r.t < r.dur * 0.8) r.last = b.mag + 1 >= (b.w.magSize || 6) || (b.foeSeen && b.mag >= 1);
    if (r.t < r.dur) return;
    if (r.per) {
      b.mag++;
      if (r.last) { b.rl = null; b.fireCD = Math.max(b.fireCD, 0.25); }
      else { r.t = 0; r.seat = false; r.first = false; if (nearEar(b, 24)) CBZ.sfxAt("reload", b.pos.x, b.pos.z, { volume: 0.4, force: true, ghost: true }); }
    } else { b.mag = b.w.magSize || 10; b.rl = null; b.fireCD = Math.max(b.fireCD, 0.12); }
  }
  // his feet while they are shooting at each other
  function feet(b, d, back) {
    const foe = b.foe, S = b.sty, P = bandOfGun(b), lo = P[0], hi = P[1];
    if (b.footT > 0) return;
    const ux = (foe.pos.x - b.pos.x) / (d || 1), uz = (foe.pos.z - b.pos.z) / (d || 1), sx = -uz, sz = ux;
    b.stance = "stand";
    if (!back && d > hi) {
      // too far for this gun: comes on at an angle, not down the barrel
      const step = Math.min(6, d - hi + 1.5), sd = b.side * (1 + rand() * 2.4);
      b.footT = 0.45 + rand() * 0.6; if (rand() < 0.45) b.side = -b.side;
      go(b, b.pos.x + ux * step + sx * sd, b.pos.z + uz * step + sz * sd, d > hi * 1.7 && b.rattle < 0.4 ? "sprint" : "run");
      if (S.hop > 0.3 && rand() < S.hop * 0.22) jump(b, 0.42);
      return;
    }
    if (back || d < lo) {
      const sd = b.side * (0.8 + rand() * 1.6);
      b.footT = 0.4 + rand() * 0.5;
      if (!clearStep(b, -ux * 2.4 + sx * sd, -uz * 2.4 + sz * sd)) { b.side = -b.side; clearStep(b, sx * b.side * 2, sz * b.side * 2); }
      b.pace = "strafe"; return;
    }
    // at his range. Some plant their feet; most never stop moving
    const plant = b.w && b.w.id === "sniper" ? 0.85 : clamp01(0.75 * S.pull - 0.55 * S.hop + (d > 14 ? 0.2 : -0.1) - b.rattle * 0.5 + 0.6 * (b.w && b.w.hold ? b.w.hold.heavy || 0 : 0));
    if (rand() < plant && !b.moved) {
      halt(b); b.stance = d > 9 && rand() < 0.35 + 0.4 * S.pull ? "crouch" : "stand";
      b.footT = 0.6 + rand() * (0.6 + S.pull); b.moved = true; return;
    }
    b.moved = false;
    if (rand() < 0.62) b.side = -b.side;
    const w = 1.2 + rand() * 2.4, fw = (rand() - 0.4) * (S.push - 0.3) * 3;
    b.footT = 0.32 + rand() * 0.75;
    if (!clearStep(b, sx * b.side * w + ux * fw, sz * b.side * w + uz * fw)) { b.side = -b.side; clearStep(b, sx * b.side * w, sz * b.side * w); }
    b.pace = d < 12 && S.hop > 0.5 ? "run" : "strafe";
    if (rand() < S.hop * (d < 14 ? 0.42 : 0.14)) jump(b, 0.38 + rand() * 0.12);
    else if (rand() < 0.1 * (1 - S.hop) && d > 6) b.stance = "crouch";
  }
  function clearStep(b, dx, dz) {
    const x = b.pos.x + dx, z = b.pos.z + dz;
    if (!walkable(x, z) || !C.navLine(gg.nav, b.pos.x, b.pos.z, x, z)) return false;
    b.gx = x; b.gz = z; return true;
  }
  function busyHands(foe) { return foe.isPlayer ? !!(CBZ.fps && CBZ.fps.reloading > 0) : !!foe.rl; }
  function fightStep(b) {
    const foe = b.foe, S = b.sty, d = Math.hypot(foe.pos.x - b.pos.x, foe.pos.z - b.pos.z);
    b.plan = "fight"; b.gun = "up"; b.lx = foe.pos.x; b.lz = foe.pos.z; b.via = null; b.holdT = 0;
    const L = b.lk; L.x = foe.pos.x; L.z = foe.pos.z; L.t = clock; L.vx = b.A.vx; L.vz = b.A.vz;
    if (!b.w) { fists(b, foe, d); return; }
    const covered = clock > b.covNext;
    // HE HAS NOT SEEN ME. A patient man does not shoot at the edge of his
    // range at a back: he walks closer, gun on it, until it is a sure thing or
    // the other man starts to turn
    if (S.pull + S.flank > 0.9 && b.hurtT > 2 && !b.rl && b.mag > 0 && b.rattle < 0.3 && d > bandOfGun(b)[1] * 0.8 && d < 45 && turned(foe, b) < 0 && !(foe._ggBot && foe.foe === b && foe.foeSeen)) {
      if (!(b.sneakT > 0)) b.sneakT = clock + 2.5 + 3 * S.pull;
      if (clock < b.sneakT) { b.hush = clock + 0.25; go(b, foe.pos.x, foe.pos.z, "walk"); b.stance = "stand"; return; }
    } else if (b.sneakT > 0 && clock > b.sneakT + 8) b.sneakT = 0;
    if (b.mag <= 0 || b.rl) {
      if (d < 3.4 + 2.5 * S.bash && (S.bash > 0.5 || S.push > 0.55 || d < 2.4)) { go(b, foe.pos.x, foe.pos.z, "sprint"); b.gun = "low"; return; }     // the gun is a club now
      if (covered) { b.covNext = clock + 2.5; if (takeCover(b, foe.pos.x, foe.pos.z, "reload")) return; }
      if (!b.rl) reload(b);
      feet(b, d, true); return;
    }
    if (b.hp < hurtLine(S) && !b.fled && d > 2.5) { b.fled = true; if (takeCover(b, foe.pos.x, foe.pos.z, "heal")) return; }
    if (b.rattle > 0.3 && covered && S.cover > 0.2) { b.covNext = clock + 2.5 + rand() * 2.5; if (rand() < S.cover * 1.2 && takeCover(b, foe.pos.x, foe.pos.z, "peek")) return; }
    if (S.cover > 0.55 && covered && d > 9 && b.track > 0.3 + 0.8 * S.nerve) { b.covNext = clock + 5; if (takeCover(b, foe.pos.x, foe.pos.z, "peek")) return; }
    feet(b, d, false);
  }
  // how much he is looking my way: 1 straight at me, -1 his back is to me
  function turned(foe, b) { return Math.cos(yawOf(foe) - Math.atan2(b.pos.x - foe.pos.x, b.pos.z - foe.pos.z)); }
  // DOWN TO HIS FISTS, one good swing from winning. Nobody walks up a barrel:
  // he comes when the other man is reloading, looking away or already close,
  // and gets out of sight and round the side when he is not
  function fists(b, foe, d) {
    const S = b.sty, ux = (foe.pos.x - b.pos.x) / (d || 1), uz = (foe.pos.z - b.pos.z) / (d || 1);
    const face = turned(foe, b), facing = face > 0.6, gun = !C.rungAt(rungOf(foe)).melee;
    b.gun = "low";
    if (!gun && d < 3.2) { spar(b, foe, d, ux, uz); return; }
    // behind him, unseen: up on the balls of his feet, no sound, until he is
    // close enough that turning round is too late
    if (gun && face < -0.15 && d > 2.6 && d < 16 && b.hurtT > 1.5 && S.nerve > 0.2) {
      go(b, foe.pos.x - ux * 0.7, foe.pos.z - uz * 0.7, d > 9 ? "run" : "walk"); b.stance = d < 7 && foe.speed < 1 ? "crouch" : "stand"; return;
    }
    if (gun && facing && d > 7.5 && !busyHands(foe) && b.rattle < 2 && clock > b.covNext) {
      b.covNext = clock + 2.5;
      if (rand() < 0.75 && takeCover(b, foe.pos.x, foe.pos.z, "stalk")) return;
    }
    // weave on the way in, straight for the last steps
    const w = d > 3.5 && gun ? Math.sin(clock * 5.2 + b.side) * 1.7 : 0;
    go(b, foe.pos.x - uz * w - ux * 0.7, foe.pos.z + ux * w - uz * 0.7, d < 1.5 ? "strafe" : "sprint");
    b.stance = "stand";
    if (d > 4 && d < 8 && facing && gun && rand() < 0.05 + 0.06 * S.hop) { if (rand() < 0.5) skid(b); else jump(b, 0.45); }
  }
  /* TWO MEN WITH NOTHING BUT THEIR HANDS. In and out of reach, hands up,
     circling; finger()/swing() throws when he is in range, fend() reads what
     is coming. The brawler crowds; the careful one makes him miss first. */
  function spar(b, foe, d, ux, uz) {
    const S = b.sty; b.gun = "up"; b.stance = "stand"; b.lx = foe.pos.x; b.lz = foe.pos.z;
    if (b.footT > 0) return;
    const crowd = S.bash * 0.5 + S.push * 0.4 - (b.hp < 45 ? 0.3 : 0), sx = -uz * b.side, sz = ux * b.side, busy = b.meleeCD > 0.25;
    if (rand() < 0.35) b.side = -b.side;
    b.footT = 0.22 + rand() * 0.3;
    const want = busy && rand() > crowd ? 1.9 + rand() * 0.4 : 1.05, k = d - want;
    if (!clearStep(b, ux * k + sx * 0.7, uz * k + sz * 0.7)) go(b, foe.pos.x - ux, foe.pos.z - uz, "strafe");
    b.pace = "strafe";
  }
  // a way round: a point off to one side of him, out of his sight, then in
  function flankVia(b, x, z) {
    const N = gg.nav, dx = x - b.pos.x, dz = z - b.pos.z, d = Math.hypot(dx, dz) || 1, ey = C.mapFloor(x, z) + 1.5;
    let bx = 0, bz = 0, bs = -1e9;
    for (let q = 0; q < 8; q++) {
      const sd = q & 1 ? 1 : -1, r = 7 + (q >> 1) * 3 + rand() * 2, f = 0.55 + rand() * 0.6;
      const px = b.pos.x + dx * f - dz / d * sd * r, pz = b.pos.z + dz * f + dx / d * sd * r;
      const k = C.snapCell(N, px, pz, 3); if (k < 0) continue;
      const cx = C.cellX(N, k), cz = C.cellZ(N, k);
      const s = (shut(x, ey, z, cx, N.floor[k] + 1.3, cz) ? 10 : 0) - Math.hypot(cx - x, cz - z) * 0.25 - Math.hypot(cx - b.pos.x, cz - b.pos.z) * 0.15 + rand() * 3;
      if (s > bs) { bs = s; bx = cx; bz = cz; }
    }
    if (bs < -1e8) return false;
    b.via = { x: bx, z: bz }; ST.flank++;
    return true;
  }
  function searchStep(b) {
    const S = b.sty, cap = b.w ? b.w.magSize || 10 : 0, foe = b.foe;
    b.stance = "stand"; b.lx = null;
    const quiet = b.lostT > 0.9 && b.hurtT > 1.2;
    if (b.w && quiet && !b.rl && (b.mag <= 0 || b.mag < cap * (b.w.id === "lmg" ? 0.25 : 0.3 + 0.35 * S.look))) reload(b);
    // ---- he had him a moment ago
    if (foe && b.lostT < 11) {
      const L = b.lk;
      if (!b.lost) {
        if (foe.dead && b.lostT < 0.6) { b.foe = null; b.lost = null; return; }        // saw him drop
        const p = S.push * 0.9 + (foe.hp < 50 && b.shotsAt > 2 ? 0.35 : 0) + (b.w ? 0 : 0.2) - (b.hp < 45 ? 0.5 * (1 - S.nerve) : 0);
        const f = S.flank * 0.8, h = 0.25 + S.camp * 0.8 + S.pull * 0.35, q = rand() * (Math.max(0.05, p) + f + h);
        b.lost = q < p ? "push" : q < p + f ? "flank" : "hold";
        // where he was heading when he went
        L.x += clamp(L.vx, -5, 5) * 0.55; L.z += clamp(L.vz, -5, 5) * 0.55;
        b.holdT = 1 + rand() * 1.6 + S.camp * 3 + S.pull; b.via = null;
        if (b.w && b.mag < cap * 0.35 && takeCover(b, L.x, L.z, "reload")) return;
        // GETTING AWAY. Hurt, with him still coming: not to the nearest box,
        // round a corner and off to one side of the way he was going
        if (b.hp < hurtLine(S) && S.nerve < 0.8 && flankVia(b, b.pos.x * 2 - L.x, b.pos.z * 2 - L.z)) { b.plan = "shake"; b.shakeT = clock + 5; b.lost = null; b.foe = null; return; }
        if (b.lost === "flank" && !flankVia(b, L.x, L.z)) b.lost = "push";
      }
      const d = Math.hypot(L.x - b.pos.x, L.z - b.pos.z);
      b.gun = "up"; b.lx = L.x; b.lz = L.z;
      if (b.lost === "hold") {
        halt(b); b.stance = S.pull > 0.5 && d > 7 ? "crouch" : "stand";
        if ((b.holdT -= 0.1) <= 0) { if (S.camp > 0.6 && rand() < S.camp) { b.foe = null; b.lost = null; } else { b.lost = rand() < S.flank ? "flank" : "push"; if (b.lost === "flank" && !flankVia(b, L.x, L.z)) b.lost = "push"; } }
        return;
      }
      if (b.lost === "flank" && b.via) {
        go(b, b.via.x, b.via.z, "sprint"); b.gun = "low"; b.lx = null;
        if (at(b, b.via.x, b.via.z, 1.6)) { b.via = null; b.lost = "push"; }
        return;
      }
      const fast = S.push > 0.7 || d > 14 || !b.w;
      go(b, L.x, L.z, fast ? (S.push > 0.8 && d > 5 ? "sprint" : "run") : "walk");
      if (b.pace === "sprint") { b.gun = "low"; b.lx = null; }
      if (d < 1.6 || b.gx == null) { b.foe = null; b.lost = null; b.scanT = 0.9 + rand() * 0.7; }
      return;
    }
    if (foe) { b.foe = null; b.lost = null; }
    if (b.plan === "shake") {
      if (b.via && clock < b.shakeT && !at(b, b.via.x, b.via.z, 1.4)) { go(b, b.via.x, b.via.z, "sprint"); b.gun = "low"; if (b.speed > 4.6 && rand() < 0.05 * S.hop) skid(b); if (b.gx != null) return; }
      // and turns round to see whether anybody followed him
      b.via = null; b.plan = "listen"; b.snd.x = b.lk.x; b.snd.z = b.lk.z; b.snd.kind = "crack"; b.holdT = 1.6 + 1.5 * (1 - S.push);
    }
    // ---- a look round where he should have been
    if (b.scanT > 0) { b.scanT -= 0.1; halt(b); b.gun = "up"; const a = b.A.yaw + (Math.sin(clock * 3.1 + b.side) > 0 ? 1.1 : -1.1); b.lx = b.pos.x + Math.sin(a) * 6; b.lz = b.pos.z + Math.cos(a) * 6; return; }
    // ---- something moved at the edge of his eye
    if (b.glance) { b.lx = b.glance.pos.x; b.lz = b.glance.pos.z; b.gun = "up"; if (S.push < 0.8) { b.pace = b.pace === "sprint" ? "run" : b.pace; } b.alertT = 1; return; }
    // ---- something he heard
    const s = b.snd;
    if (b.sndT !== s.t && BR.now() - s.t < 6) {
      b.sndT = s.t; s.t0 = clock;
      const near = s.kind === "footstep", empty = s.kind === "reload";
      const want = near ? 1 : S.push * 0.75 + S.hunt * 0.2 + S.flank * 0.3 - s.d * 0.012 - (b.hp < 50 ? 0.4 : 0);
      if (empty && b.mag !== 0 && rand() < 0.25 + S.push) goSee(b, s.x, s.z, true);                  // his hands are full: now
      else if (near && s.d < 14 && (S.camp > 0.3 || S.pull > 0.5 || S.look > 0.5)) { b.plan = "listen"; b.holdT = 0.7 + rand() * 1.4 + S.camp * 2; }
      else if (rand() < want) { goSee(b, s.x, s.z, false); if (rand() < S.flank && s.d > 10) flankVia(b, s.x, s.z); }
      else if (S.camp > 0.5 && s.d < 40) { b.plan = "listen"; b.holdT = 1.5 + rand() * 2.5; }
    }
    if (b.plan === "listen") {
      halt(b); b.gun = "up"; b.lx = s.x; b.lz = s.z; b.stance = S.camp > 0.5 || S.nerve < 0.3 ? "crouch" : "stand";
      if ((b.holdT -= 0.1) <= 0) { b.plan = b.post ? "post" : "roam"; if (s.kind === "footstep" && S.camp < 0.8) goSee(b, s.x, s.z, false); }
      return;
    }
    if (b.plan === "check") {
      const tx = b.via ? b.via.x : b.chkX, tz = b.via ? b.via.z : b.chkZ, d = Math.hypot(tx - b.pos.x, tz - b.pos.z);
      go(b, tx, tz, b.chkQ || !b.w || d > 22 ? (S.pace > 0.6 || b.chkQ ? "sprint" : "run") : S.pace > 0.7 ? "run" : "walk");
      if (b.chkQ && d < 7) b.pace = "run";
      b.gun = b.pace === "sprint" ? "low" : "up";
      if (d < 1.8 || b.gx == null) { if (b.via) b.via = null; else { b.plan = "roam"; b.scanT = 0.6 + rand() * 0.8; b.gx = null; } }
      return;
    }
    // ---- a spot with a view
    if (b.plan === "post" && b.post) {
      const p = b.post;
      if (at(b, p.x, p.z, 0.8)) {
        halt(b); b.postT -= 0.1; b.gun = "up"; b.stance = b.postT % 9 < 5.5 ? "crouch" : "stand";
        const a = p.yaw + Math.sin(clock * 0.45 + b.side) * 0.75;
        b.lx = b.pos.x + Math.sin(a) * 12; b.lz = b.pos.z + Math.cos(a) * 12;
        // sitting still is work: he wipes his face, looks the gun over
        if (!b.beat && rand() < 0.014) beat(b, rand() < 0.5 ? "loose" : "check");
        if (b.w && b.mag < cap && !b.rl && b.lostT > 3) reload(b);
        if (b.postT <= 0 || (b.lostT > 14 && b.postT < 14 && heatSeen(p.x, p.z) < 1.5)) { b.post = null; b.plan = "roam"; }        // nobody comes this way
      } else { go(b, p.x, p.z, S.pace > 0.5 ? "run" : "walk"); b.gun = "low"; if (b.gx == null) b.post = null; }
      return;
    }
    // ---- nothing: go and find it
    if (b.earLook > clock && (S.pace < 0.9 || s.d < 24) && b.alertT > 0) { b.gun = "up"; b.lx = s.x; b.lz = s.z; b.pace = b.pace === "sprint" ? "run" : b.pace; return; }
    b.gun = "low";
    b.roamT = (b.roamT || 0) - 0.1;
    if (b.gx != null && b.plan === "roam" && b.roamT > 0 && !at(b, b.gx, b.gz, 1.5)) { b.pace = roamPace(b); return; }
    b.plan = "roam";
    // the man who dropped him, and where that was: some let it go, some do not
    const o = b.owe;
    if (o && !o.gone && clock - o.t < 35) {
      o.gone = true;
      if (rand() < 0.15 + 0.35 * S.show + 0.3 * S.push + 0.12 * o.n - 0.4 * S.camp) { goSee(b, o.x, o.z, false); if (rand() < S.flank + 0.2 * (o.n - 1)) flankVia(b, o.x, o.z); return; }
    }
    if (rand() < S.camp && posts.length) {
      let best = null, bs = -1e9;
      for (const p of posts) { const v = p.s * 0.5 - Math.hypot(p.x - b.pos.x, p.z - b.pos.z) * 0.8 - Math.max(0, 60 - (clock - p.usedT)) + rand() * 14 + heatSeen(p.x, p.z); if (v > bs) { bs = v; best = p; } }
      if (best) { best.usedT = clock; b.post = best; b.plan = "post"; b.postT = 9 + rand() * 16 * S.camp + 6 * S.camp; return; }
    }
    const N = gg.nav; if (!N || !N.open.length) return;
    let bx = b.pos.x, bz = b.pos.z, bs = -1e9;
    for (let q = 0; q < 7; q++) {
      const k = N.open[(rand() * N.open.length) | 0], x = C.cellX(N, k), z = C.cellZ(N, k), d = Math.hypot(x - b.pos.x, z - b.pos.z);
      let v = rand() * 10 - Math.abs(d - 24) * 0.25;
      for (let i = 0; i < HEAT.length; i++) {
        const h = HEAT[i]; if (clock - h.t > 14 || Math.hypot(h.x - b.pos.x, h.z - b.pos.z) > 70) continue;
        const dh = Math.hypot(h.x - x, h.z - z); if (dh < 18) v += (1 - dh / 18) * (S.push * 5 + S.hunt * 2 - S.camp * 3);
      }
      if (v > bs) { bs = v; bx = x; bz = z; }
    }
    go(b, bx, bz, roamPace(b)); b.roamT = 9;
  }
  // a spot is worth more with the shooting a street's width in front of it
  function heatSeen(x, z) {
    let v = 0;
    for (let i = 0; i < HEAT.length; i++) { const h = HEAT[i]; if (clock - h.t > 20) continue; const d = Math.hypot(h.x - x, h.z - z); if (d > 6 && d < 34) v += 2.4 * (1 - Math.abs(d - 18) / 18); }
    return v;
  }
  function roamPace(b) { const S = b.sty; return S.pace > 0.75 ? "sprint" : S.pace > 0.42 ? "run" : "walk"; }

  function think(b, dt) {
    perceive(b, dt); ears(b);
    if (b.plan === "cover") coverStep(b, dt);
    else if (b.foeSeen && b.foe) fightStep(b);
    else searchStep(b);
  }

  /* ==== 4. THE HAND =========================================================
     A.yaw/A.pitch is where the wrist has put the gun; gunYaw() adds the
     tremor, what recoil has done to it and the jolt of being hit. */
  const HN = 32;
  function look(b, dt) {
    // what he has seen of him, a sample every 1/40 s
    const f = b.foe; if (!f) return;
    b.hc -= dt; if (b.hc > 0) return; b.hc = 0.025;
    const i = b.hi * 4, H = b.H;
    H[i] = f.pos.x; H[i + 1] = C.chestY(f) - 0.05 + b.aimUp * (posture(f) > 1 ? 0.15 : posture(f) ? 0.7 : 1); H[i + 2] = f.pos.z; H[i + 3] = clock;
    b.hi = (b.hi + 1) % HN; if (b.hn < HN) b.hn++;
  }
  function hand(b, dt) {
    const A = b.A, S = b.sty, foe = b.foe, f = foe && b.lostT < 0.45 ? foe : null, sh = sharp(foe);
    const ex = b.pos.x, ey = C.eyeY(b) - 0.08 + (b.hopY || 0), ez = b.pos.z;
    let wy, wp, half = 0.03, on = false;
    if (f && b.hn > 0 && b.react <= 0) {
      on = true;
      // the picture he is working from is a fifth of a second old
      const lag = 0.12 + 0.1 * (1 - sh), H = b.H; let j = (b.hi - 1 + HN) % HN;
      for (let n = 1; n < b.hn && clock - H[j * 4 + 3] < lag; n++) j = (j - 1 + HN) % HN;
      const x = H[j * 4], y = H[j * 4 + 1], z = H[j * 4 + 2], tt = H[j * 4 + 3];
      if (A.tt !== tt) {
        const gap = tt - (A.tt || 0);
        if (gap > 0 && gap < 0.2 && b.hn > 2) { const k = 1 - Math.exp(-gap / 0.11); A.vx += ((x - A.px) / gap - A.vx) * k; A.vz += ((z - A.pz) / gap - A.vz) * k; } else { A.vx *= 0.5; A.vz *= 0.5; }
        A.px = x; A.py = y; A.pz = z; A.tt = tt;
      }
      // he leads by the lag and by the round's flight, as well as he can judge it
      const d0 = Math.hypot(A.px - ex, A.pz - ez), ld = (lag + (b.w && b.w.v0 ? d0 / b.w.v0 : 0)) * (0.78 + 0.22 * sh) * (S.hand < 0.9 ? 1.03 : 1);
      const tx = A.px + clamp(A.vx, -7, 7) * ld, tz = A.pz + clamp(A.vz, -7, 7) * ld, dh = Math.hypot(tx - ex, tz - ez) || 0.1;
      wy = Math.atan2(tx - ex, tz - ez); wp = Math.atan2(A.py - ey, dh); A.pd = dh; half = 0.2 / dh;
    } else if (b.foeSeen && b.react > 0) { wy = A.yaw; wp = A.pitch;      // seen, not yet taken in: the gun is still where it was
    } else if (b.lx != null) {
      const dx = b.lx - ex, dz = b.lz - ez, dh = Math.hypot(dx, dz);
      wy = dh > 0.5 ? Math.atan2(dx, dz) : A.yaw; wp = Math.atan2(C.mapFloor(b.lx, b.lz) + 1.35 - ey, Math.max(3, dh)); A.pd = Math.max(4, dh);
      half = 0.05;
    } else { wy = b.wayYaw != null ? b.wayYaw : b.group.rotation.y; wp = 0; A.pd = 12; half = 0.09; }
    // THE WRIST FOLLOWS what is already moving
    if (dt > 0) {
      const jy = wrap(wy - A.lwy), cut = Math.abs(jy) > 0.12 + 6 * dt;       // a new thing to point at is a flick, not a drift
      const ry = cut ? 0 : clamp(jy / dt, -5, 5), rp = cut ? 0 : clamp((wp - A.lwp) / dt, -3, 3), k = 1 - Math.exp(-dt / 0.12);
      A.vy += (ry - A.vy) * k; A.vp += (rp - A.vp) * k;
    }
    A.lwy = wy; A.lwp = wp;
    if (!on) { const k = Math.exp(-dt / 0.07); A.vy *= k; A.vp *= k; } else { const tr = 0.72 + 0.23 * sh - 0.12 * (S.hand - 1); A.yaw = wrap(A.yaw + A.vy * tr * dt); A.pitch += A.vp * tr * dt; }
    const got = 1 - 0.34 * smooth((b.track - 0.4) / 2.2);          // the longer he has been on the same man the better he has him
    // AND JUMPS the rest: quick, a bit short or a bit long, then again
    if (A.st < A.sd) {
      const u0 = A.st / A.sd; A.st = Math.min(A.sd, A.st + dt); const k = mj(A.st / A.sd) - mj(u0);
      A.yaw = wrap(A.yaw + A.ay * k); A.pitch += A.ap * k;
    } else if ((A.wait -= dt) <= 0) {
      const e = wrap(wy - A.yaw), ep = wp - A.pitch, mag = Math.hypot(e, ep);
      if (mag > Math.max(0.0025, half * 0.3)) {
        const er = S.hand * (1.5 - 0.85 * sh) * got * (b.track < 0.4 ? 1.25 : 1) * (1 + 0.5 * b.rattle * (1 - S.nerve));
        const gain = 0.96 + gauss() * 0.13 * er;
        A.ay = e * gain + ep * gauss() * 0.08 * er + gauss() * 0.0035 * er; A.ap = ep * (0.96 + gauss() * 0.1 * er) + e * gauss() * 0.05 * er + gauss() * 0.003 * er;
        A.st = 0; A.sd = clamp(0.1 + 0.05 * Math.log2(1 + mag / 0.025), 0.1, 0.46) * (b.w && b.w.hold ? 1 + 0.25 * (b.w.hold.heavy || 0) : 1);
        A.wait = 0.04 + rand() * 0.1 + 0.05 * (1 - sh);
      } else A.wait = 0.05;
    }
    // the shake: a heartbeat's worth standing, more on the move, more hit, less on one knee
    const sg = 0.0058 * S.hand * got * (1.35 - 0.6 * sh) * (1 + 0.55 * b.speed / 2.7 + (b.hurtT < 1.5 ? 0.8 * (1 - S.nerve) : 0) + b.rattle * (1 - S.nerve)) * (b.stance === "crouch" && b.speed < 0.4 ? 0.65 : 1) * (b.hop ? 2.4 : 1);
    const q = sg * Math.sqrt(2 * dt / 0.24), dk = 1 - dt / 0.24;
    A.ty = A.ty * dk + q * gauss(); A.tp = A.tp * dk + q * gauss() * 0.8;
    // the gun comes back down after each kick, and the jolt of a hit dies away
    const rc = Math.exp(-dt / (0.13 + 0.05 * S.hand)), fl = Math.exp(-dt / 0.2);
    A.ky *= rc; A.kp *= rc; A.fy *= fl; A.fp *= fl;
    // how far off him the gun points right now, in metres at his distance
    if (f) A.err = Math.hypot(wrap(wy - gunYaw(b)) * A.pd, (wp - gunPitch(b)) * A.pd); else A.err = 9;
    b.track = f && b.react <= 0 ? b.track + dt : Math.max(0, b.track - dt * 2);
  }
  function gunYaw(b) { const A = b.A; return A.yaw + A.ty + A.ky + A.fy; }
  function gunPitch(b) { const A = b.A; return A.pitch + A.tp + A.kp + A.fp; }

  /* THE FINGER. It goes when the gun looks right to HIM; a nervous man's
     sooner than a careful one's. Autos run a burst that suits the distance. */
  const _mz = _z3(), _to = _z3(), _dr = _z3();
  function finger(b, dt, near) {
    b.meleeCD -= dt; b.fireCD -= dt;
    if (b.swapT > 0) b.swapT -= dt;
    b.upT = b.gun === "up" && !b.rl && !b.draw && b.down < 2 && !b.sprinting && !b.slide ? b.upT + dt : 0;
    const foe = b.foe; if (!foe || b.down === 2) return;
    if (b.react > 0) { if (b.foeSeen) b.react -= dt; return; }
    const d = Math.hypot(foe.pos.x - b.pos.x, foe.pos.z - b.pos.z), S = b.sty, w = b.w;
    if (b.foeSeen && d < 1.75 && (!w || ((S.bash > 0.3 || b.mag <= 0 || b.rl || d < 1) && !b.hop))) { swing(b, foe, !w); return; }
    if (!w || b.rl || b.mag <= 0 || b.swapT > 0 || b.fireCD > 0 || clock < b.hush || b.upT < (RISE[w.id] || 0.22) || (near && !b.armsUp) || b.rollT > 0 || b._traversal) { if (b.mag <= 0) b.burst = 0; b.trig = 0; return; }
    if (hidden(foe) && !foe.dead) { b.burst = 0; return; }
    // too far for this gun: a careful man saves it, a frightened one does not
    const far = bandOfGun(b)[1] * (1.5 + 1.8 * (1 - S.pull) + (S.nerve < 0.3 ? 1 : 0));
    if (d > Math.min((w.range || 80) * 1.1, 110, Math.max(14, far))) { b.burst = 0; return; }
    const A = b.A;
    // he keeps shooting at the corner for a beat after the man has gone round it
    const spray = 0.18 + 0.75 * (1 - S.pull) * (1 - S.nerve) + (w.id === "lmg" ? 0.8 : 0);
    if (!b.foeSeen && b.lostT > spray) { b.burst = 0; b.trig = 0; return; }
    if (foe.dead && b.lostT > 0.12 + 0.2 * (1 - S.pull)) { b.burst = 0; return; }
    // "On him" is a matter of angle to an eye: the further off, the more air
    // round him looks like him. A scope brings that right down
    const slack = (w.pellets ? 0.3 : 0.18) + (1 - S.pull) * 0.3 + (b.burst > 0 ? 0.35 : 0) + (S.nerve < 0.3 ? b.rattle * 0.4 : 0) + d * (w.id === "sniper" ? 0.011 : 0.021 * (1.35 - 0.7 * S.pull) * (1.3 - 0.5 * sharp(foe)));
    if (A.err > slack) { b.trig = 0; if (A.err > 1.6) b.burst = 0; return; }
    b.trig += dt;
    if (b.trig < 0.02 + 0.06 * S.pull && b.burst <= 0) return;
    // not into the wall beside him
    const y = gunYaw(b), p = gunPitch(b), cp = Math.cos(p), ex = b.pos.x, ey = C.eyeY(b) - 0.08 + (b.hopY || 0), ez = b.pos.z;
    if (CBZ.rayColliders(ex, ey, ez, Math.sin(y) * cp, Math.sin(p), Math.cos(y) * cp, d * (b.foeSeen ? 0.85 : 0.35), _rh, RAYO)) { b.fireCD = 0.12; b.burst = 0; if (b.plan === "fight") b.footT = Math.min(b.footT, 0.1); return; }
    if (b.foeSeen && CBZ.clearLineOfFire && !CBZ.clearLineOfFire(ex, ey, ez, foe.pos.x, C.chestY(foe), foe.pos.z)) { b.fireCD = 0.2; b.burst = 0; return; }
    b.spawnT = 0;                                          // his first shot ends his grace, as yours does
    shoot(b, w, y, p, ex, ey, ez, near, d);
    // the next one
    const iv = w.interval || 0.12;
    if (w.auto) {
      if (b.burst <= 0) b.burst = Math.max(2, Math.round((d < 7 ? 10 : d < 14 ? 7 : d < 26 ? 5 : 3.4) * S.burst * (0.7 + rand() * 0.7)));
      if (--b.burst <= 0) { b.burstN = (b.burstN || 0) + 1; b.fireCD = 0.12 + rand() * 0.18 + 0.14 * S.pull + (d > 14 ? 0.08 : 0); b.trig = 0; }
      else b.fireCD = iv * (1.02 + rand() * 0.06);
    } else {
      b.burstN = (b.burstN || 0) + 0.5; b.trig = 0;
      b.fireCD = w.id === "sniper" ? iv * 1.05 + rand() * 0.35 : w.pump || w.id === "shotgun" ? iv * 1.05 + rand() * 0.12
        : Math.max(iv * 1.1, 0.1 + 0.009 * d * (0.5 + S.pull) + rand() * 0.12);
      if (w.id === "sniper") { b.bolt = 0; b.footT = 0; b.moved = true; }     // moves off the spot he just fired from
      if (w.id === "shotgun") b.pump = 0;
    }
  }

  /* ==== 5. THE ROUNDS ======================================================= */
  const RD = []; for (let i = 0; i < 128; i++) RD.push({ on: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, v: 0, drag: 0, dist: 0, max: 0, by: null, w: null, band: 0, shot: null, sx: 0, sz: 0 });
  let rdI = 0;
  const _tOpt = { shooter: null, weapon: null, muzzle: true, brass: true, hit: undefined };
  function shoot(b, w, yaw, pitch, ex, ey, ez, near, d) {
    const cp = Math.cos(pitch), A = b.A, S = b.sty;
    // out of the muzzle he is holding, along the line his eye has it on
    let have = false;
    if (near && CBZ.actorMuzzle) { CBZ.actorMuzzle(b, _mz); have = isFinite(_mz.x) && Math.abs(_mz.x - ex) + Math.abs(_mz.z - ez) < 1.6 && _mz.y > b.pos.y + 0.3; }
    if (!have) _mz.set(ex + Math.sin(yaw) * 0.5, ey - 0.1, ez + Math.cos(yaw) * 0.5);
    const far = Math.max(3, A.pd);
    _dr.set(ex + Math.sin(yaw) * cp * far - _mz.x, ey + Math.sin(pitch) * far - _mz.y, ez + Math.cos(yaw) * cp * far - _mz.z).normalize();
    const n = w.pellets || 1, cone = (w.spread || 0.008) * (n > 1 ? 1 : 0.75 * (1 + Math.max(0, (w.moveSpread || 1.7) - 1) * Math.min(1, b.speed / 4)) * (b.stance === "crouch" ? 0.7 : 1));
    const shot = n > 1 ? { hit: false } : null, range = Math.min((w.range || 80) * 1.1, 120), bd = bandOf(d);
    ST.shots[bd]++; whoStat(b).shots++; b.shotsAt++;
    for (let i = 0; i < n; i++) {
      const r = RD[rdI]; rdI = (rdI + 1) % RD.length;
      const a = rand() * TAU, s = cone * Math.sqrt(rand());
      const cy = Math.cos(a) * s, up = Math.sin(a) * s;
      let dx = _dr.x + _dr.z * cy, dy = _dr.y + up, dz = _dr.z - _dr.x * cy; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      r.on = true; r.x = _mz.x; r.y = _mz.y; r.z = _mz.z; r.sx = _mz.x; r.sz = _mz.z; r.dx = dx; r.dy = dy; r.dz = dz; r.v = w.v0 || 500; r.drag = w.dragK || 0.6;
      r.dist = 0; r.max = range; r.by = b; r.w = w; r.band = bd; r.shot = shot;
      // what you see and hear of it: the flash, the case, the streak, the mark
      // it leaves, the crack past your ear (systems/gunfx.js)
      const c = CBZ.rayColliders(r.x, r.y, r.z, dx, dy, dz, range, _rh, RAYO), t = c ? Math.max(0.3, _rh.t) : range;
      _to.set(r.x + dx * t, r.y + dy * t, r.z + dz * t);
      _tOpt.shooter = b; _tOpt.weapon = b.weapon; _tOpt.muzzle = i === 0; _tOpt.brass = i === 0;
      if (CBZ.tracer && (i < 5 || near)) CBZ.tracer(_mz, _to, _tOpt);
    }
    if (CBZ.gunVoice) CBZ.gunVoice(b.weapon, Math.hypot(_mz.x - CBZ.player.pos.x, _mz.z - CBZ.player.pos.z));
    noise(b, b.pos.x, b.pos.z, 66, "gunshot");
    b.mag--; b.kick = Math.min(1.4, (b.kick || 0) + (w.recoil || 0.2) * 1.5);
    // it climbs, and he hauls it down as well as he can
    const c = (w.climb || 0.015) * (0.55 + 0.35 * S.hand) * (b.stance === "crouch" ? 0.75 : 1);
    A.kp += c * (0.8 + rand() * 0.4); A.ky += (rand() - 0.5) * 2 * (w.sideKick || 0.02) * 0.5 * S.hand;
  }
  /* WHERE ON HIM. The man's own zones (weapons/ballistics.js MAN, metres), in
     his own frame, standing or crouched. */
  const _tr = { z: [], n: 0 };
  const DMG = { head: 1.8, torso: 1, gut: 0.92, armL: 0.6, armR: 0.6, legL: 0.65, legR: 0.65 };
  const _bh = { t: 0, zone: "" };
  function crossBody(e, r, len) {
    const p = e.pos, wx = p.x - r.x, wz = p.z - r.z, hl = r.dx * r.dx + r.dz * r.dz || 1e-9;
    const u = clamp((wx * r.dx + wz * r.dz) / hl, 0, len), cx = r.dx * u - wx, cz = r.dz * u - wz;
    if (cx * cx + cz * cz > 1.3) return false;             // (a man lying down is two metres long)
    const y = yawOf(e), s = Math.sin(y), c = Math.cos(y);
    const ps = posture(e), flip = ps === 3 ? -1 : 1;        // on his back his head lies behind his heels
    const of = -(wx * s + wz * c) * flip, or = -(-wx * c + wz * s), oy = r.y - (p.y || 0);
    BA.traceZones(ps > 1 ? BA.MAN.prone : ps ? BA.MAN.crouch : BA.MAN.stand, of, or, oy, (r.dx * s + r.dz * c) * flip, -r.dx * c + r.dz * s, r.dy, 1, 1, 1, _tr);
    _bh.t = 1e9;
    for (let i = 0; i < _tr.n; i++) { const z = _tr.z[i]; if (z.b < 0 || z.a > len) continue; const t = Math.max(0, z.a); if (t < _bh.t - 1e-4 && DMG[BA.HIT_ZONE[z.name]]) { _bh.t = t; _bh.zone = BA.HIT_ZONE[z.name]; } }
    return _bh.t < 1e8;
  }
  const HITS = []; let hitN = 0;
  function land(r, e, t, zone) {
    let h = null;
    for (let i = 0; i < hitN; i++) if (HITS[i].e === e && HITS[i].by === r.by) h = HITS[i];
    if (!h) { h = HITS[hitN] || (HITS[hitN] = { p: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: 0 } }); hitN++; h.e = e; h.by = r.by; h.dmg = 0; h.n = 0; h.zone = zone; h.best = 0; }
    const w = r.w, dist = r.dist + t, dm = (w.damage || 20) * DMG[zone] * (CBZ.weaponFalloffMul ? CBZ.weaponFalloffMul(w, dist) : 1);
    h.dmg += dm; h.n++; h.w = w; h.dist = dist;
    if (dm >= h.best) { h.best = dm; h.zone = zone; h.p.x = r.x + r.dx * t; h.p.y = r.y + r.dy * t; h.p.z = r.z + r.dz * t; h.dir.x = r.dx; h.dir.y = r.dy; h.dir.z = r.dz; }
    if (!r.shot || !r.shot.hit) { if (r.shot) r.shot.hit = true; ST.hits[r.band]++; whoStat(r.by).hits++; if (zone === "head") ST.heads++; }
  }
  const CAL = { sidearm: 1, smg: 0.85, shotgun: 1.6, carbine: 1.15, ak47: 1.3, lmg: 1.15, sniper: 2, deagle: 1.7 };
  const _imp = { by: null, cause: "", head: false, zone: "", point: null, dir: null, cal: 1, wkey: "", dist: 0, round: true };
  const _gw = { head: false, cal: 1, dir: null };
  function stepRounds(dt) {
    hitN = 0;
    for (let i = 0; i < RD.length; i++) {
      const r = RD[i]; if (!r.on) continue;
      let len = Math.min(r.v * dt, r.max - r.dist); r.v *= Math.max(0.2, 1 - r.drag * dt);
      if (len <= 1e-3 || g.mode !== "gungame") { r.on = false; continue; }
      const c = CBZ.rayColliders(r.x, r.y, r.z, r.dx, r.dy, r.dz, len, _rh, RAYO); let end = c ? _rh.t : len;
      const fy = C.mapFloor(r.x + r.dx * end, r.z + r.dz * end); if (r.y + r.dy * end < fy && r.dy < 0) end = clamp((fy - r.y) / r.dy, 0, end);
      let e = null, t = 1e9, zone = "";
      if (!YOU.dead && gg.spawnProtectT <= 0 && r.by !== YOU && crossBody(YOU, r, end)) { e = YOU; t = _bh.t; zone = _bh.zone; }
      for (let k = 0; k < gg.bots.length; k++) {
        const o = gg.bots[k];
        if (o === r.by || o.dead || o.spawnT > 0) continue;
        if (crossBody(o, r, end)) { if (_bh.t < t) { e = o; t = _bh.t; zone = _bh.zone; } }
        else {
          // close enough to feel: he ducks his head, and he knows where from
          const wx = o.pos.x - r.x, wz = o.pos.z - r.z, u = clamp(wx * r.dx + wz * r.dz, 0, end), q = (r.dx * u - wx) * (r.dx * u - wx) + (r.dz * u - wz) * (r.dz * u - wz);
          if (q < 1.7 && u > 0 && u < end) crackBy(o, r);
        }
      }
      if (e) { land(r, e, t, zone); r.on = false; continue; }
      if (end < len) { r.on = false; continue; }
      r.x += r.dx * len; r.y += r.dy * len; r.z += r.dz * len; r.dist += len;
      const v = r.dy * r.v - 9.81 * dt; r.dy = v / r.v;
      if (r.dist >= r.max - 0.01) r.on = false;
    }
    for (let i = 0; i < hitN; i++) {
      const h = HITS[i], e = h.e, by = h.by, w = h.w;
      if (e.dead) continue;
      let dmg = h.dmg * (e.isPlayer ? 0.56 : 0.46); if (!e.isPlayer) dmg = Math.min(dmg, h.zone === "head" ? 95 : 70);
      _imp.by = by; _imp.cause = (by.weapon || "gunfire").toLowerCase(); _imp.head = h.zone === "head"; _imp.zone = h.zone; _imp.point = h.p; _imp.dir = h.dir; _imp.cal = CAL[w.id] || 1; _imp.wkey = w.id; _imp.dist = h.dist;
      const near = CBZ.camera && Math.abs(h.p.x - CBZ.camera.position.x) + Math.abs(h.p.z - CBZ.camera.position.z) < 60;
      if (near && !e.isPlayer) {
        _gw.head = _imp.head; _gw.cal = _imp.cal; _gw.dir = h.dir; _gw.wkey = w.id; _gw.pellets = w.pellets || 1; _gw.zone = h.zone; _gw.dist = h.dist;
        _gw.exit = CBZ.verbs && CBZ.verbs.roundExits ? CBZ.verbs.roundExits(_gw) : undefined;
        if (CBZ.gore && CBZ.gore.spray) CBZ.gore.spray(h.p, 0.45 * _imp.cal, h.dir, _gw);
        if (CBZ.bodyWound) CBZ.bodyWound(e, h.p, _gw);
      }
      C.hurt(e, dmg, _imp);
    }
  }
  function crackBy(o, r) {
    if (o.crackR === r.by && clock - (o.crackT || -9) < 0.12) return;
    o.crackR = r.by; o.crackT = clock; o.rattle = Math.min(2.2, o.rattle + 0.16 * (1.25 - o.sty.nerve));
    if (!o.foeSeen) heardFrom(o, r.sx, r.sz, 0.14);
  }
  function heardFrom(o, x, z, k) {
    const s = o.snd, d = Math.hypot(x - o.pos.x, z - o.pos.z), a = rand() * TAU, e = d * k * (0.4 + rand() * 0.8);
    s.x = x + Math.sin(a) * e; s.z = z + Math.cos(a) * e; s.t = BR.now(); s.d = d; s.kind = "crack";
    if (o.plan === "roam" || o.plan === "post" || o.plan === "check") { o.plan = "listen"; o.sndT = s.t; s.t0 = clock; o.holdT = 0.5 + rand() * 0.8; }
  }

  /* HE HAS BEEN HIT (gungame.js hurt() and the player's own rounds): the gun
     jumps, he turns to where it came from, and it is worse for some. */
  function hit(b, by, dmg) {
    b.hurtBy = by || null; b.hurtT = 0; b.beat = null;
    const S = b.sty, k = clamp01(dmg / 45) * (1.15 - 0.6 * S.nerve), A = b.A;
    A.fp += 0.05 * k * (0.4 + rand()); A.fy += (rand() - 0.5) * 0.12 * k; A.st = A.sd; A.wait = 0.05;
    b.rattle = Math.min(2.2, b.rattle + 0.35 * (1.2 - S.nerve)); b.react = Math.min(b.react, 0.16);
    // hit on the run from somewhere he cannot see: some go over their shoulder and come up running
    if (dmg > 6 && b.speed > 3.4 && !b.foeSeen && !b.down && rand() < 0.15 + 0.5 * S.hop) roll(b);
    if (by && !b.foeSeen) heardFrom(b, by.pos.x, by.pos.z, 0.07);
    if (by && by._ggBot && by.foe === b) by.beatWait = 0;
  }

  /* FIST OR GUN BUTT: a real swing (CBZ.verbs.strike): it costs what it costs
     only if it reaches him. */
  function swing(b, foe, bare) {
    if (b.meleeCD > 0) return;
    const V = CBZ.verbs; if (!V || !V.strike) return;
    b.meleeCD = bare ? 0.6 + rand() * 0.3 + 0.25 * (1 - sharp(foe)) : 0.95; b.combo = (b.combo || 0) + 1; ST.bash++;
    const dmg = (bare ? 34 + rand() * 10 : 45) * (foe.isPlayer ? 1 : 0.7);
    V.strike(b, foe.isPlayer && V.playerActor ? V.playerActor() : foe, {
      kind: bare ? (b.combo % 3 === 0 ? "hook" : b.combo % 2 ? "jab" : "cross") : "hook", heavy: !bare,
      onLand: function (res) {
        if (b.dead || foe.dead) { res.reaction = "none"; return; }
        if (CBZ.sfx) CBZ.sfxAt ? CBZ.sfxAt("punch", b.pos.x, b.pos.z, { volume: 0.9 }) : CBZ.sfx("punch");
        C.hurt(foe, dmg * Math.min(1, res.dmgMul + 0.2), { by: b, cause: "melee", zone: res.zone, power: res.power, weapon: bare ? "fist" : "blunt", heavy: !bare });
        if (foe.dead || (foe.isPlayer && CBZ.player.dead)) res.reaction = "dead";
      },
    });
  }

  /* THE PUNCH HE SEES COMING (CBZ.verbs.telegraphOf: what the other man's arm
     has already shown). Once per punch he either has it or he does not: gets
     his forearms in the way, moves his head, or takes it. Against you, how
     often is the level's; a hurt or rattled man is slower. */
  const _tg = { kind: null, prog: 0, dur: 0, impactIn: 0, n: 0 };
  function fend(b, foe, d) {
    const V = CBZ.verbs; if (!V || !V.telegraphOf || d > 2.3 || b.slide || b.hop) return;
    const T = V.telegraphOf(foe.isPlayer && V.playerActor ? V.playerActor() : foe, _tg);
    if (!T || !T.kind || !(T.impactIn > 0.03) || T.n === b.fendN || T.prog * T.dur < 0.09) return;
    b.fendN = T.n;
    const S = b.sty, sh = sharp(foe);
    if (rand() > 0.12 + 0.42 * sh + 0.15 * S.nerve - 0.12 * Math.min(2, b.rattle) - (S.bash > 0.7 ? 0.12 : 0)) return;
    if (V.strikeOf && V.strikeOf(b)) return;
    if (rand() < 0.45 + 0.3 * S.hop) { V.slip(b, rand() < 0.5 ? 1 : -1, T.kind === "hook" ? "duck" : rand() < 0.4 ? "pull" : "slip"); b.meleeCD = Math.min(b.meleeCD, 0.26); }     // and answers it
    else V.block(b, 0.38 + rand() * 0.2);
  }

  /* ==== 6. THE BODY ========================================================= */
  const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _m5 = new THREE.Matrix4();
  const _v0 = _z3(), _v1 = _z3(), _v2 = _z3(), _sc = _z3(), UP = new THREE.Vector3(0, 1, 0), ZERO = _z3();
  function joints(ch, fn, A, o) {
    const ra = ch.parts.ra, la = ch.parts.la;
    fn(ra, A, o); fn(ra.userData.low, A, o + 4); fn(la, A, o + 8); fn(la.userData.low, A, o + 12);
    if (ra.userData.cap) fn(ra.userData.cap, A, o + 16);
    if (la.userData.cap) fn(la.userData.cap, A, o + 20);
  }
  const put = (n, A, o) => { const q = n.quaternion; A[o] = q.x; A[o + 1] = q.y; A[o + 2] = q.z; A[o + 3] = q.w; };
  let _bk = 0;
  const mix = (n, A, o) => { _q2.set(A[o], A[o + 1], A[o + 2], A[o + 3]); _q2.slerp(n.quaternion, _bk); n.quaternion.copy(_q2); };
  function snap(b, ch, A) { joints(ch, put, A, 0); A[24] = ch.parts.ra.position.z; A[25] = ch.parts.la.position.z; }
  // from the arms as they were to the arms as they should be, never in one frame
  function ease(b, ch, key, dur, dt) {
    if (key !== b.jKey) { b.JF.set(b.J0); b.jT = b.jKey ? 0 : 9; b.jD = dur; b.jKey = key; }
    b.jT += dt;
    if (b.jT < b.jD) { _bk = smooth(b.jT / b.jD); joints(ch, mix, b.JF, 0); ch.parts.ra.position.z = lerp(b.JF[24], ch.parts.ra.position.z, _bk); ch.parts.la.position.z = lerp(b.JF[25], ch.parts.la.position.z, _bk); }
    // shot again where he lies, his arms start covering up all over: they follow, they do not restart
    else if (b.down === 2 && key === "own" && b.J0[3]) { _bk = 1 - Math.exp(-dt * 17); joints(ch, mix, b.J0, 0); }
    snap(b, ch, b.J0);
  }
  const RISE = { sidearm: 0.17, deagle: 0.22, smg: 0.2, shotgun: 0.24, carbine: 0.22, ak47: 0.25, lmg: 0.36, sniper: 0.32 };
  // the gun worked by both hands: systems/gunhands.js's table, on this body
  function workGun(b, ch, prop, rec, p, cyc) {
    const RL = CBZ.gunReload, GH = CBZ.gunHold;
    const rows = cyc >= 0 ? RL.cycle(prop) : rec, u = cyc >= 0 ? cyc : p, aw = smooth(Math.min(u, 1 - u) / 0.05);
    if (!rows) return;
    if (cyc < 0) {
      // the gun comes in to the chest and turns to show the part he is working on
      const w = smooth(Math.min(b.rl && !b.rl.first ? 1 : p / 0.12, b.rl && !b.rl.last ? 1 : (1 - p) / 0.12)), pf = ch.profile, sc = pf && pf.torsoH ? (pf.legUp + pf.legLo + pf.torsoH) / 1.9 : 1;
      const k = rec.atCharge && rec.charge ? smooth(Math.min((p - rec.charge[0] + 0.05) / 0.05, (rec.charge[1] + 0.04 - p) / 0.04)) : 0, A0 = rec.at, A1 = rec.atCharge || rec.at, st = RL.styleOf(prop);
      if (rec.at && w > 0) {
        prop.updateWorldMatrix(true, false); prop.getWorldQuaternion(_q0);
        ch.sockets.rightHand.updateWorldMatrix(true, false); ch.sockets.rightHand.getWorldPosition(_v0);
        ch.body.updateWorldMatrix(true, false); ch.body.getWorldQuaternion(_q1);
        _v0.lerp(ch.body.localToWorld(_v1.set(lerp(A0[0], A1[0], k) * sc, lerp(A0[1], A1[1], k) * sc, lerp(A0[2], A1[2], k) * sc)), w);
        _v2.set(rec.work[0], rec.work[1], rec.work[2]).normalize().applyQuaternion(_q1);
        _q1.setFromRotationMatrix(_m4.lookAt(ZERO, _v2, UP));
        _q1.multiply(_q2.setFromAxisAngle(_v1.set(0, 0, 1), 0.62 * (st === "cylinder" ? 1.35 : st === "belt" ? 0.45 : st === "bolt" ? 0.6 : 1)));
        GH.free(ch, prop, _v0, _q0.slerp(_q1, w));
      }
      RL.pose(prop, p, { drop: "hide" });
      if (b.rl && !b.rl.out && rec.eject != null && p >= rec.eject) { b.rl.out = true; if (RL.dropEmpty) RL.dropEmpty(prop, b); }
      if (b.rl && !b.rl.seat && p >= rec.seat) { b.rl.seat = true; if (nearEar(b, 18)) CBZ.sfxAt("shell", b.pos.x, b.pos.z, { volume: 0.5, force: true, ghost: true }); }
    } else RL.pose(prop, -1, { cycle: cyc, drop: "hide" });
    if (!RL.pathWorld) return;
    const grips = prop.userData.grips || {};
    if (rows.l && (cyc < 0) && rec.carry !== "r") {
      ch.sockets.leftHand.updateWorldMatrix(true, false); ch.sockets.leftHand.getWorldPosition(_v1);
      const s = RL.pathWorld(ch, prop, grips, rows.l, u, _v1, _v0, 1);
      CBZ.charArmTo.rest(ch, "l", 0); CBZ.charArmTo(ch, _v0, "l", aw);
      if (ch.setHandPose) ch.setHandPose("l", s.dwell || (u >= rec.grab && u < rec.seat) ? "grip" : "relaxed");
    }
    if (rows.r) {
      prop.updateWorldMatrix(true, false); _m4.copy(prop.matrixWorld);
      ch.sockets.rightHand.updateWorldMatrix(true, false); ch.sockets.rightHand.getWorldPosition(_v1);
      const s = RL.pathWorld(ch, prop, grips, rows.r, u, _v1, _v0, -1);
      CBZ.charArmTo.rest(ch, "r", 0); CBZ.charArmTo(ch, _v0, "r", aw);
      if (ch.setHandPose) ch.setHandPose("r", s.dwell ? "grip" : "relaxed");
      prop.parent.updateWorldMatrix(true, false);
      _m5.copy(prop.parent.matrixWorld).invert().multiply(_m4); _m5.decompose(prop.position, prop.quaternion, _sc);
      b.seatBack = true;
    }
    if (cyc < 0) {
      const sock = rec.carry === "r" ? ch.sockets.rightHand : ch.sockets.leftHand;
      sock.updateWorldMatrix(true, false); prop.updateWorldMatrix(true, false);
      RL.pose(prop, p, { hand: prop.worldToLocal(sock.getWorldPosition(_v1)), drop: "hide" });
    }
  }
  function partsHome(b) {
    const p = b._weaponProp;
    if (p && p.userData._reloadRig && CBZ.gunReload) CBZ.gunReload.pose(p, -1);
    if (p && p.userData.pump && p.userData.pumpBaseZ != null) { p.userData.pump.position.z = p.userData.pumpBaseZ; p.userData._pumpDz = 0; }
  }
  /* small things people do, laid over the hold: [neck down, neck turn] and the left arm */
  const BEAT = { look: 0.95, nod: 0.75, fist: 1.15, beckon: 1.25, check: 0.7, loose: 1.3 };
  function beat(b, k) { b.beat = { k: k, t: 0, dur: BEAT[k] || 0.8 }; }
  function beatPose(b, ch, dt) {
    const B = b.beat; if (!B) return 0;
    B.t += dt; const u = B.t / B.dur; if (u >= 1) { b.beat = null; return 0; }
    const e = smooth(Math.min(u, 1 - u) / 0.22), la = ch.parts.la, lo = la.userData.low;
    const armTo = (x, y, z, el) => { la.rotation.set(lerp(la.rotation.x, x, e), lerp(la.rotation.y, y, e), lerp(la.rotation.z, z, e)); lo.rotation.x = lerp(lo.rotation.x, el, e); };
    if (B.k === "look") return 0.42 * e;
    if (B.k === "check") return 0.34 * e;
    if (B.k === "nod") return (0.1 + 0.26 * Math.max(0, Math.sin(u * PI * 4))) * e;
    if (B.k === "fist") { const s = Math.max(0, Math.sin(u * PI * 5 - 0.6)); armTo(-1.75 - 0.45 * s, 0.1, 0.35, -1.75 + 0.55 * s); if (ch.setHandPose) ch.setHandPose("l", "grip"); return -0.1 * e; }
    if (B.k === "beckon") { const s = 0.5 + 0.5 * Math.sin(u * PI * 6); armTo(-0.98, -0.08, 0.34, -0.42 - 0.95 * s); if (ch.setHandPose) ch.setHandPose("l", "relaxed"); return -0.06 * e; }
    if (B.k === "loose") {                            // rolls his neck out, one side then the other, and shakes the free hand
      b.neckZ = 0.3 * Math.sin(u * TAU) * e;
      if (!(b._weaponProp && CBZ.gunHold && CBZ.gunHold.isLong(b._weaponProp))) armTo(-0.1, 0, 0.2 + 0.09 * Math.sin(u * 34), -0.3 + 0.12 * Math.sin(u * 34 + 1));
      return 0.1 * e;
    }
    return 0;
  }
  /* PUTTING ONE AWAY AND DRAWING THE NEXT. The gun hand goes down behind the
     hip (a long gun back past the ribs), changes what it holds there, out of
     sight behind him, and comes back; the hold it comes up into is blended in
     by ease() like any other. */
  function drawPose(b, ch) {
    const d = b.draw, u = d.t / d.T, k = smooth(u < 0.5 ? u / 0.42 : (1 - u) / 0.5), long = u < 0.5 ? d.a : d.b;
    const pf = ch.profile, sc = pf && pf.torsoH ? (pf.legUp + pf.legLo + pf.torsoH) / 1.9 : 1;
    if (!CBZ.charArmTo || !ch.body) return;
    ch.body.updateWorldMatrix(true, false);
    ch.body.localToWorld(_v0.set(-0.34 * sc, (long ? 1.12 : 0.98) * sc, (long ? -0.2 : -0.12) * sc));
    CBZ.charArmTo.rest(ch, "r", 0); CBZ.charArmTo(ch, _v0, "r", k);
    ch.body.rotation.y -= 0.16 * k; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);      // the shoulder goes back with it
  }
  // the corner he is working, or passing: a lean that comes and goes
  function brace(b, ch, st) {
    const c = b.plan === "cover" && b.cv.ph !== "go" && !b.down ? b.cv : null;
    const pass = !c && b.cornerD < 1.7 && b.gun === "up" && !b.foeSeen && b.speed < 2.6 && b.speed > 0.3;
    let v = st.cover;
    if (c || pass) {
      const low = c ? c.low : false, side = c ? c.side : b.cornerS || 1, pk = ch._sPeek || 0;
      if (!v) v = st.cover = { low: low, side: side, peek: 0, blind: false };
      if ((v.low !== low || v.side !== side) && pk > 0.06 && !v.low) { v.peek = 0; return; }    // comes upright before he leans the other way
      v.low = low; v.side = side; v.peek = c ? b.peekK || 0 : 0.6;
    } else if (v) {
      if (v.low) { v.peek = 1; if ((ch._sPeek || 0) > 0.9) st.cover = null; }
      else { v.peek = 0; if ((ch._sPeek || 0) < 0.04) st.cover = null; }
    }
  }
  const _lq = [new THREE.Quaternion(), new THREE.Quaternion()];
  function body(b, dt, run, close) {
    const ch = b.char, S = ch.soldier, GH = CBZ.gunHold, V = CBZ.verbs;
    const prop = b.draw && !b.draw.done ? b._weaponProp : b.w ? b._weaponProp : null, hr = ch.hitReact, armHit = hr && hr.on && hr.kind === "arm" ? hr.side : "";
    const striking = ch.punchT > 0 || ch.kickT > 0 || !!(V && V.strikeOf && V.strikeOf(b));
    const tuck = b.rollT > 0 || !!b.slide, own = b._traversal || b.down === 2 || striking || armHit === "R";
    const long = prop && GH && GH.isLong(prop), id = prop && prop.userData.weaponId;
    let key, dur = 0.2;
    if (own || !prop || !prop.visible || !GH || !ch.sockets) { key = b.draw && !own ? "draw" : "own"; dur = 0.13; }
    else if (b.draw) { key = "draw"; dur = 0.12; }
    else if (b.rl) key = "rl";
    else if (b.rollT > 0 || (b.slide && b.gun !== "up")) { key = "tuck"; dur = 0.14; }
    else if (b.gun === "up") { key = "up"; dur = (RISE[id] || 0.22) * 1.15; }
    else if (long || b.alertT > 0) { key = run && b.pace === "sprint" && long ? "patrol" : "low"; dur = 0.26; }
    else { key = "free"; dur = 0.24; }
    if (b.wasOwn && key !== "own" && key !== "draw" && prop && CBZ.syncActorWeapon) CBZ.syncActorWeapon(b);      // a fist opened his gun hand: it closes on the grip again
    b.wasOwn = key === "own" && striking;
    // (animChar has already written: a carry is entities/soldier.js's own, set for the frame after)
    S.carry = key === "low" && long ? "low" : key === "patrol" ? "patrol" : null;
    if (key === "draw") { drawPose(b, ch); ch._aimHold = 0; }
    else if (key !== "own") {
      const la = ch.parts.la;
      if (armHit === "L") { _lq[0].copy(la.quaternion); _lq[1].copy(la.userData.low.quaternion); }
      // the barrel's own angle off the level, whatever his back is doing
      b.pitchV = damp(b.pitchV || 0, key === "up" ? clamp(b.A.pitch + b.A.kp + b.A.fp + clamp(ch.body.rotation.x, -0.5, 0.5), -0.72, 0.72) : 0, 22, dt);
      if (key === "up") GH.pitchNpc(ch, prop, -b.pitchV);
      else if (key === "rl") { if (long) GH.carry(ch, prop, "high"); else GH.ready(ch, prop, true); }
      else if (key === "tuck") { if (!long || !GH.carry(ch, prop, "high")) GH.pitchNpc(ch, prop, b.rollT > 0 ? -0.6 : 0); }        // in against his chest
      else if (key === "low" && !long) GH.pitchNpc(ch, prop, 0.55);
      else ch._aimHold = 0;
      if (key === "rl" && close) workGun(b, ch, prop, CBZ.gunReload.recipe(prop), clamp(b.rl.t / b.rl.dur, 0.001, 0.999), -1);
      else if (b.bolt >= 0 && id === "sniper") {
        b.bolt += dt / 0.85;
        if (b.bolt >= 1 || key !== "up") { b.bolt = -1; partsHome(b); if (b.seatBack) { b.seatBack = false; if (key === "up") GH.pitchNpc(ch, prop, -b.pitchV); } }
        else if (b.bolt > 0.12 && close) workGun(b, ch, prop, null, 0, b.bolt);
      } else if (b.pump >= 0 && prop.userData.pump) {
        b.pump += dt / 0.42;
        const dz = b.pump >= 1 ? 0 : CBZ.gunReload.rackAt(clamp01((b.pump - 0.25) / 0.75)); if (b.pump >= 1) b.pump = -1;
        prop.userData.pump.position.z = prop.userData.pumpBaseZ + dz; prop.userData._pumpDz = dz;
        if (dz && GH.support) GH.support(ch, prop, 1);
      }
      if (armHit === "L") { la.quaternion.copy(_lq[0]); la.userData.low.quaternion.copy(_lq[1]); }
    }
    if (b.wasRl && !b.rl && b._weaponProp) partsHome(b);
    b.wasRl = !!b.rl; b.armsUp = key === "up";
    // the butt comes back into him
    b.kick = Math.max(0, (b.kick || 0) - dt * 7 * (0.4 + (b.kick || 0)));
    if (b.kick > 0.01 && key === "up") { ch.body.rotation.x -= 0.075 * b.kick; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); }
    if (b.beat && (b.rl || b.draw || tuck || (key === "up" && b.foeSeen))) b.beat = null;
    const down = beatPose(b, ch, dt);
    ease(b, ch, key + armHit + (b.beat && key !== "own" ? b.beat.k : ""), dur, dt);
    // the head: where he is looking, his cheek to the stock, a glance down at the work
    if (ch.neck && !striking && b.down < 2 && !tuck && !(hr && hr.on && hr.kind === "snap") && !(ch.dodgeT > 0)) {
      const want = b.headYaw != null ? clamp(wrap(b.headYaw - b.group.rotation.y), -0.95, 0.95) : 0;
      b.ny = damp(b.ny, want, 9, dt); b.nx = damp(b.nx, key === "rl" ? 0.3 - 0.12 * b.sty.nerve : key === "draw" ? 0.12 : down || (key === "up" && long ? 0.07 : 0), 10, dt);
      ch.neck.rotation.y = b.ny; ch.neck.rotation.x = b.nx;
      if (b.beat && b.beat.k === "loose") ch.neck.rotation.z = b.neckZ; else if (b.neckZ) { b.neckZ = 0; ch.neck.rotation.z = 0; }
    }
    plant(b, ch, dt);
  }
  /* SLIDE, ROLL, JUMP. Laid over the gait at a weight that comes up and goes
     down with it, so his legs never change shape in one frame. Slide: down on
     the folded leg, the other out ahead of him, his back off the line, gun up.
     Roll: hands and head go down and under, a ball over one shoulder, up onto
     his feet in a crouch. Jump: a dip, both knees up, legs down for the floor. */
  const over = (n, x, y, z, w) => { const r = n.rotation; r.set(r.x + (x - r.x) * w, r.y + (y - r.y) * w, r.z + (z - r.z) * w); };
  const bend = (leg, x, w) => { const r = leg.userData.low.rotation; r.x += (x - r.x) * w; };
  const sole = (leg, x, w) => { const f = leg.userData.foot; if (f) f.rotation.x += (x - f.rotation.x) * w; };
  function acrobat(b, ch) {
    const P = ch.parts, L = P.ll, R = P.rl, M = ch.model; if (!L || !R || !M) return;
    b.floorK = 0;
    if (b.rollT > 0) {
      const u = 1 - b.rollT / ROLL, w = smooth(Math.min(u / 0.13, (1 - u) / 0.15)), turn = TAU * smooth((u - 0.05) / 0.85);
      const ball = smooth(u / 0.3) * (1 - 0.55 * smooth((u - 0.72) / 0.28)), up = Math.sin(PI * clamp01(u)), h = 0.5;
      M.rotation.set(turn > PI ? turn - TAU : turn, 0, 0.3 * b.rollS * up); M.position.z = -h * Math.sin(turn);
      over(ch.body, 0.25 + 0.6 * ball, 0.22 * b.rollS * up, 0, w);
      over(L, -0.25 - 1.45 * ball, 0, 0.1, w); bend(L, 0.35 + 1.75 * ball, w); sole(L, 0.3 * ball, w);
      over(R, -0.15 - 1.4 * ball, 0, -0.1, w); bend(R, 0.35 + 1.6 * ball, w); sole(R, 0.3 * ball, w);
      if (ch.neck) over(ch.neck, 0.6 * ball, 0, 0, w);
      over(P.la, -1.15 - 0.3 * ball, -0.3, 0.12, w); bend(P.la, -1.0 - 0.5 * ball, w);
      over(P.ra, -1.1 - 0.3 * ball, 0.3, -0.12, w); bend(P.ra, -1.0 - 0.5 * ball, w);
      b.floorK = w; b.acro = true;
    } else if (b.slide) {
      const s = b.slide, w = smooth(Math.min(s.t / 0.15, (s.T - s.t) / 0.17));
      over(ch.body, -0.3, 0.16, 0.06, w);
      over(L, -1.24, 0, 0.1, w); bend(L, 0.1, w); sole(L, -0.25, w);
      over(R, -1.2, 0, -0.42, w); bend(R, 2.35, w); sole(R, 0.7, w);
      if (ch.neck) over(ch.neck, 0.2, 0, 0, w);
      if (!b.w) { over(P.la, 0.5, 0, 0.5, w); bend(P.la, -0.2, w); over(P.ra, -0.8, 0, -0.2, w); bend(P.ra, -0.8, w); }
      b.floorK = w; b.acro = true;
    } else if (b.hop) {
      const h = b.hop;
      if (h.t < 0) { const k = Math.sin(PI * clamp01(1 + h.t / 0.1) * 0.5); over(ch.body, 0.22, 0, 0, k); over(L, -0.72, 0, 0.08, k); bend(L, 1.3, k); over(R, -0.62, 0, -0.08, k); bend(R, 1.2, k); b.floorK = k; b.acro = true; return; }
      const u = clamp01(h.t / h.T), kn = Math.pow(Math.sin(PI * clamp01(u * 1.08)), 0.8), w = 1 - 0.4 * smooth((u - 0.8) / 0.2);
      over(ch.body, 0.2 * kn + 0.05, 0, 0, w);
      over(L, -0.12 - 1.0 * kn, 0, 0.08, w); bend(L, 0.25 + 1.35 * kn, w); sole(L, 0.35 * kn, w);
      over(R, 0.12 - 0.72 * kn, 0, -0.08, w); bend(R, 0.35 + 1.45 * kn, w); sole(R, 0.45 * kn, w);
    }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
  }
  // whatever part of him is lowest is what is on the floor: no floating ball, no shin through the concrete
  function plant(b, ch, dt) {
    const M = ch.model; if (!M || !(b.acro || b.mLift)) return;
    if (b.floorK > 0.001 && b.acro) {
      const P = ch.parts, was = M.position.y; let low = 9;
      M.updateWorldMatrix(true, true);
      const at = (n, y, z, r) => { n.localToWorld(_v0.set(0, y, z)); if (_v0.y - r < low) low = _v0.y - r; };
      for (let i = 0; i < 2; i++) {
        const leg = i ? P.rl : P.ll, f = leg.userData.foot;
        at(leg.userData.low, 0, 0, 0.065); if (f) { at(f, 0, -0.02, 0.085); at(f, -0.03, 0.17, 0.04); }
        const so = ch.sockets && (i ? ch.sockets.rightHand : ch.sockets.leftHand); if (so) at(so, 0, 0, 0.05);
      }
      const hy = ch.hipY || 0.95; at(ch.body, hy, -0.07, 0.09); at(ch.body, hy + 0.24, -0.05, 0.12); at(ch.body, hy + 0.46, -0.03, 0.12);
      if (ch.neck) { ch.neck.updateWorldMatrix(true, false); at(ch.neck, 0.14, 0, 0.13); }
      b.mLift = was + (b.group.position.y - low) * b.floorK;
      M.position.y = b.mLift;
    } else {
      b.mLift = damp(b.mLift || 0, 0, 14, dt); if (Math.abs(b.mLift) < 0.004) b.mLift = 0;
      M.position.y = b.mLift; M.position.z = damp(M.position.z, 0, 14, dt); M.rotation.set(0, 0, 0);
    }
    if (!b.slide && !(b.rollT > 0) && !(b.hop && b.hop.t < 0)) b.acro = false;
  }
  function upright(b) {                              // let go of him mid-air: nothing of a roll is left on him
    const M = b.char && b.char.model; b.slide = null; b.hop = null; b.hopY = 0; b.rollT = 0; b.floorK = 0;
    if (M && (b.acro || b.mLift)) { M.rotation.set(0, 0, 0); M.position.y = 0; M.position.z = 0; }
    b.acro = false; b.mLift = 0;
  }
  // the feet you can hear
  function steps(b, dt) {
    if (b.speed < 1.2 || b.hop || b.slide) return;
    b.strideD += b.speed * dt;
    const L = 0.62 + 0.13 * b.speed;
    if (b.strideD < L) return;
    b.strideD -= L; if (b.strideD > L) b.strideD = 0;
    if (b.crouch) return;
    if (b.speed > 2.4 && (b.stepN = !b.stepN)) noise(b, b.pos.x, b.pos.z, b.speed > 4.8 ? 15 : 10, "footstep");
    if (nearEar(b, 26)) CBZ.sfxAt("step", b.pos.x, b.pos.z, { volume: clamp(0.25 + b.speed * 0.16, 0.3, 1.1), pitch: 0.86 + rand() * 0.14, force: true, ghost: true });
  }

  /* ==== THE FRAME =========================================================== */
  const _mo = { speed: 0, stop: 0.35, leg: false, accel: 9, decel: 8, face: null, strafe: false, nbrs: null, nbrN: 0, lod: 0, radius: 0.42, turnRate: 9 };
  function wayAhead(b, wp) {
    // where he looks and points on the move: past the next corner, before he is at it
    if (!wp) { b.wayYaw = null; return; }
    let x = wp.x, z = wp.z; const p = b.path, d = Math.hypot(x - b.pos.x, z - b.pos.z);
    b.cornerD = 99;
    if (p && wp.leg && b.pathI < p.length - 1) {
      const n = p[b.pathI + 1], ax = n.x - x, az = n.z - z, l = Math.hypot(ax, az) || 1;
      const turn = 1 - ((x - b.pos.x) * ax + (z - b.pos.z) * az) / ((d || 1) * l);
      if (turn > 0.2) { b.cornerD = d; b.cornerS = ax * Math.cos(b.group.rotation.y) - az * Math.sin(b.group.rotation.y) >= 0 ? 1 : -1; if (d < 7) { const q = Math.min(l, 4) * (1 - d / 9); x += ax / l * q; z += az / l * q; } }
    }
    if (Math.hypot(x - b.pos.x, z - b.pos.z) > 0.6) b.wayYaw = Math.atan2(x - b.pos.x, z - b.pos.z);
  }
  function move(b, dt, near, d2cam) {
    const m = MV.motor(b), ch = b.char, S = b.sty;
    if (b._traversal && vaulting(b, dt)) { MV.reset(m, b.pos); return false; }
    // sliding on his hip: the ground has him
    if (b.slide) {
      const s = b.slide; s.t += dt; b.group.rotation.y += clamp(wrap(Math.atan2(s.vx, s.vz) - b.group.rotation.y), -10 * dt, 10 * dt); const k = 1 - smooth(s.t / s.T) * 0.8;
      b.pos.x += s.vx * k * dt; b.pos.z += s.vz * k * dt;
      if (CBZ.collide) CBZ.collide(b.pos, 0.45, b.pos.y, b.pos.y + 0.9);
      b.speed = Math.hypot(s.vx, s.vz) * k;
      if (s.t >= s.T || !walkable(b.pos.x, b.pos.z)) { b.slide = null; b.stance = "crouch"; MV.reset(m, b.pos); }
      return true;
    }
    let wp = steer(b, dt);
    const alert = b.gun === "up", corner = b.cornerD < 3.2 && b.cornerD > 0;
    wayAhead(b, wp);
    let pace = b.pace;
    if (b.stance === "crouch" && wp) pace = "sneak";
    else if (alert && corner && !b.foeSeen && S.push < 0.75 && pace !== "strafe") pace = "walk";          // round it slowly
    if (alert && pace === "sprint") pace = "run";
    if (b.rl && pace === "sprint") pace = "run";
    b.sprinting = pace === "sprint" && b.speed > 4.3;
    const hw = b.w && b.w.hold ? b.w.hold.heavy || 0 : -0.1;
    let spd = wp ? SPEED[pace] * (1 - 0.14 * hw) * (ch.limpSpeedMul || 1) * (b.hp < 30 ? 0.93 : 1) : 0;
    if (b.beat && b.beat.k !== "check" && spd > 2.1) spd = 2.1;
    if (wp && near && spd > 3 && vault(b, dt, wp.x, wp.z, spd)) { MV.reset(m, b.pos); return false; }
    const O = _mo; O.speed = b.down ? 0 : spd; O.leg = !!(wp && wp.leg);
    // he looks back over his shoulder on the run
    b.chkT -= dt * (b.foeSeen || !wp ? 0 : 1);
    if (b.chkT <= 0) { b.chkT = (5 + rand() * 9) / (0.25 + S.look); b.chkK = rand() < S.look ? 0.55 + 0.3 * S.look : 0; b.chkS = rand() < 0.5 ? 1 : -1; }
    if (b.foeSeen) b.chkK = 0;
    let face = null;
    if (alert || (b.lx != null && b.pace !== "sprint") || (b.plan === "fight" && !b.w && b.speed < 1)) face = gunYaw(b);
    if (b.chkK > 0 && wp) { b.chkK -= dt; face = b.wayYaw + b.chkS * 2.5; b.headYaw = face; } else b.headYaw = b.lx != null ? Math.atan2(b.lx - b.pos.x, b.lz - b.pos.z) : b.wayYaw;
    if (b.earLook > clock && !b.foeSeen) b.headYaw = Math.atan2(b.snd.x - b.pos.x, b.snd.z - b.pos.z);
    if (b.beat && b.beat.k === "look" && b.beatX != null) b.headYaw = Math.atan2(b.beatX - b.pos.x, b.beatZ - b.pos.z);
    O.face = b.down === 2 || b.rollT > 0 ? null : face; O.strafe = O.face != null; O.turnRate = b.foeSeen ? 12 : 8;
    O.nbrs = gg.bots; O.nbrN = gg.bots.length; O.lod = MV.lodFor(d2cam, near);
    MV.step(m, b.pos, b.group.rotation.y, wp ? wp.x : b.pos.x, wp ? wp.z : b.pos.z, O, dt);
    if (O.face != null && b.foeSeen) { const e = wrap(O.face - m.yaw), q = 9 * dt; m.yaw += clamp(e, -q, q); }
    b.group.rotation.y = m.yaw;
    if (CBZ.collide) CBZ.collide(b.pos, 0.5, b.pos.y, b.pos.y + 1.7);
    C.clampZone(b.pos, 0.6);
    b.speed = m.gs;
    if (spd > 0 && m.speed > spd * 0.5) {
      const moved = Math.hypot(b.pos.x - b.lastX, b.pos.z - b.lastZ);
      if (moved < spd * dt * 0.25) { b.stuckT += dt; if (b.stuckT > 0.3) ST.stuck += dt; } else b.stuckT = Math.max(0, b.stuckT - dt * 2);
      if (b.stuckT > 0.8) { b.stuckT = 0; b.path = null; b.repathT = 0; b.side = -b.side; b.footT = 0; if (b.plan === "roam") b.gx = null; else if (b.plan === "cover") leaveCover(b); else if (b.lost) { b.lost = null; b.foe = null; } }
    }
    ST.dist += b.speed * dt; whoStat(b).dist += b.speed * dt;
    return true;
  }
  function air(b, dt) {
    const h = b.hop, ch = b.char; b.hopY = 0;
    if (!h) return;
    h.t += dt; if (h.t < 0) return;
    const u = h.t / h.T;
    if (u >= 1) { b.hop = null; ch.landPose = { t: 0, dur: 0.18, hard: 0.25, roll: false }; if (nearEar(b, 24)) CBZ.sfxAt("step", b.pos.x, b.pos.z, { volume: 1.1, pitch: 0.75, force: true, ghost: true }); noise(b, b.pos.x, b.pos.z, 14, "footstep"); return; }
    b.hopY = 4 * h.h * u * (1 - u);
  }
  function drop(b) {                                 // something else has his body: let go of all of it
    if (b._traversal && CBZ.characterTraversal) CBZ.characterTraversal.cancel(b, b.char, false, "interrupted");
    upright(b); b.beat = null; b.burst = 0; b.armsUp = false; b.upT = 0;
    if (b.rl) { b.rl = null; }                       // a dropped magazine: he starts that again
    if (b.draw) { if (!b.draw.done && CBZ.syncActorWeapon) CBZ.syncActorWeapon(b); b.draw = null; }
    b.crouch = false; b.jKey = "own"; b.speed = 0; partsHome(b);
  }
  /* WHERE HIS HEAD IS, for your rounds (systems/fpsmode.js): off the rig as it
     was last drawn, so a man leaning round a corner, down on his hip or half
     way through a roll is hit where you see him. Not drawn yet, or too far off
     to be posed: worked out from what he is doing. */
  function headAt(b, dt) {
    const h = b.char.head, e = h && h.matrixWorld.elements, o = b.group.matrixWorld.elements;      // (from his own root: both are as old as each other)
    const x = e ? e[12] - o[12] : 9, y = e ? e[13] - o[13] : 9, z = e ? e[14] - o[14] : 9;
    if (x * x + z * z < 3.6 && y > 0.05 && y < 2.4) { b._hitX = x; b._hitZ = z; b._hitY = y; return; }
    b._hitX = b._hitZ = 0;
    b._hitY = damp(b._hitY || 1.5, b.down === 2 ? 0.3 : b.slide || b.rollT > 0 ? 0.7 : b.crouch || b.down ? 1.05 : 1.5, 12, dt);
  }
  function frame(dt) {
    budget = 3; clock += dt;
    playerSteps(dt);
    const cam = CBZ.camera.position, ce = CBZ.camera.matrixWorld.elements, fx = -ce[8], fz = -ce[10], over = gg.match.over;
    for (let i = 0; i < gg.bots.length; i++) {
      const b = gg.bots[i], ch = b.char;
      if (b.dead) { if (!over) { b.respawnT -= dt; if (b.respawnT <= 0) C.respawnBot(b); } continue; }
      const ws = whoStat(b); ST.alive += dt; ws.alive += dt;
      headAt(b, dt);
      if (C.floored(b) || b.ko > 0) {                 // out cold: no gun, no brain
        if (b.ko > 0) b.ko = Math.max(0, b.ko - dt);
        drop(b); b.foeSeen = false; b.foe = null;
        if (!(CBZ.body && CBZ.body.busy(b)) && CBZ.animChar) CBZ.animChar(ch, 0, dt);
        continue;
      }
      if (b.hp < b._hpSeen - 0.5) hit(b, YOU, b._hpSeen - b.hp);        // your rounds (systems/fpsmode.js)
      b._hpSeen = b.hp;
      if (b.hp > 80) b.fled = false;
      b.mood = damp(b.mood, 0, 0.018, dt); if (b.owe && clock - b.owe.t > 45) b.owe = null;
      b.hurtT += dt; b.spawnT = Math.max(0, b.spawnT - dt); b.footT -= dt; b.alertT = (b.alertT || 0) - dt; b.rattle = Math.max(0, b.rattle - dt * 0.42);
      if (!b.foeSeen) b.lostT += dt; else ST.fight += dt;
      if (b.plan === "cover" && b.cv.ph !== "go") { ST.cover += dt; ws.cover += dt; }
      if (over) { b.speed = 0; MV.reset(MV.motor(b), b.pos); continue; }
      if (CBZ.body && CBZ.body.busy(b)) { MV.reset(MV.motor(b), b.pos); drop(b); continue; }
      const dx = b.pos.x - cam.x, dz = b.pos.z - cam.z, d2 = dx * dx + dz * dz, near = d2 < 4900;
      // before the horn he stands where he came in (modes/gungame_match.js); they do not all start on the same beat
      if (gg.match.hold > 0) { b.speed = 0; MV.reset(MV.motor(b), b.pos); b.thinkT = rand() * 0.35; if (near && CBZ.animChar) { CBZ.animChar(ch, 0, dt); body(b, dt, false, d2 < 1500); } continue; }
      b.thinkT -= dt; b.percAcc += dt;
      if (b.thinkT <= 0) { b.thinkT += near ? 0.1 : 0.14; if (b.thinkT < 0) b.thinkT = 0.1; think(b, b.percAcc); b.percAcc = 0; }
      if (b.foeSeen) look(b, dt);
      if (b.beatWait > 0 && (b.beatWait -= dt) <= 0 && !b.foeSeen && b.hurtT > 1) beat(b, b.beatNext);
      reloadTick(b, dt);
      drawTick(b, dt);
      hand(b, dt);
      // on a knee with a round in his leg he still has the gun; flat on the floor he does not
      const pv = posture(b); b.down = ch.fall && ch.fall.on ? (pv > 1 || ch.fall.phase === "getup" && ch.fall.variant !== "kneel" ? 2 : 1) : 0;
      if (b.down && (b.slide || b.hop || b.rollT > 0)) upright(b);
      if (b.down === 2) { b.burst = 0; if (b.rl) { b.rl = null; partsHome(b); } }
      air(b, dt);
      if (b.rollT > 0) b.rollT -= dt;
      const st = ch.soldier; b.crouch = b.stance === "crouch" && !b.hop && !b.slide && !b.down;
      st.stance = b.crouch ? "crouch" : "stand";
      brace(b, ch, st);
      const walked = move(b, dt, near, d2);
      if (walked) { b.pos.y = C.mapFloor(b.pos.x, b.pos.z) + (b.hopY || 0); steps(b, dt); }
      b.lastX = b.pos.x; b.lastZ = b.pos.z;
      ch.fightStance = !b.w && !!b.foe && b.lostT < 2 && Math.hypot(b.foe.pos.x - b.pos.x, b.foe.pos.z - b.pos.z) < 5;
      // out of sight his rig is only run while something on it is still timing him: a fall, a landing
      const rig = near || (ch.fall && ch.fall.on);
      if (!rig && ch.landPose && (ch.landPose.t += dt) >= ch.landPose.dur) ch.landPose = null;
      if (walked && rig) {
        // behind your back and only walking about: one frame in three, with the time saved up
        b.rigDt = (b.rigDt || 0) + dt;
        const busy = b.hop || b.slide || b.rollT > 0 || b.acro || b.mLift || b.rl || b.draw || ch.punchT > 0 || ch.kickT > 0 || ch.landPose || (ch.fall && ch.fall.on) || (ch.hitReact && ch.hitReact.on);
        if (busy || d2 < 64 || dx * fx + dz * fz > -2 || (b.rigN = ((b.rigN || 0) + 1) % 3) === 0) {
          if (CBZ.animChar) CBZ.animChar(ch, b.slide ? 0 : b.speed, b.rigDt);
          if (b.hop || b.slide || b.rollT > 0) acrobat(b, ch);
          body(b, b.rigDt, b.speed > 3, d2 < 1500); b.rigDt = 0;
        }
      }
      if (!b.w && b.foeSeen && b.foe) fend(b, b.foe, Math.hypot(b.foe.pos.x - b.pos.x, b.foe.pos.z - b.pos.z));
      finger(b, dt, near);
    }
    stepRounds(dt);
  }

  /* ==== WHAT A KILL MEANS TO HIM ============================================ */
  function scored(b, victim) {
    b.beatX = victim.pos.x; b.beatZ = victim.pos.z; b.burst = 0;
    if (b.foe === victim) { b.foeSeen = false; b.lostT = 0.3; }
    const S = b.sty, q = rand();
    b.beatNext = q < S.show * 0.8 ? (rand() < 0.55 ? "fist" : "beckon") : q < 0.45 + S.show * 0.4 ? "nod" : S.nerve < 0.3 ? "loose" : "look";
    b.beatWait = 0.3 + rand() * 0.35;
    if (CBZ.faceMood) CBZ.faceMood(b.char, S.show > 0.5 ? "smile" : S.nerve < 0.3 ? "fear" : "hard", 1, 2200);
    if (b.post && rand() < 0.5) b.post = null;       // they know where he is now
    b.mood = Math.min(1, b.mood + 0.3); if (b.owe && b.owe.who === victim) { b.owe = null; b.mood = Math.min(1, b.mood + 0.3); if (S.show > 0.4) b.beatNext = "fist"; }
  }
  // he died: he keeps who did it and where he thinks it came from, for a while
  function died(b, killer) {
    const o = b.owe, k = killer && killer !== b ? killer : null;
    drop(b);
    b.mood = Math.max(-1, b.mood - 0.34);
    if (!k || !k.pos) { b.owe = null; return; }
    const saw = b.foe === k && b.lostT < 3, kx = saw ? k.pos.x : b.snd.t > 0 ? b.snd.x : b.pos.x, kz = saw ? k.pos.z : b.snd.t > 0 ? b.snd.z : b.pos.z;
    b.owe = { who: k, n: o && o.who === k ? o.n + 1 : 1, x: kx, z: kz, t: clock, gone: false };
  }
  /* THE END OF IT. The match stops, the people in it do not: whoever won it
     throws his arms up, the rest let the guns hang and take it their own way. */
  CBZ.onAlways(23.4, function (dt) {
    if (g.mode !== "gungame" || !gg.match || !gg.match.over || !gg.bots.length || !(dt > 0)) return;
    gg.endT = (gg.endT || 0) + dt;
    for (let i = 0; i < gg.bots.length; i++) {
      const b = gg.bots[i], ch = b.char;
      if (!b.group || !CBZ.animChar) continue;
      if (b.dead || (CBZ.body && CBZ.body.busy(b))) { if (g.state !== "playing" && CBZ.body && CBZ.body.step) CBZ.body.step(b, dt); continue; }
      const dx = b.pos.x - CBZ.camera.position.x, dz = b.pos.z - CBZ.camera.position.z; if (dx * dx + dz * dz > 4900) continue;
      if (b._traversal && vaulting(b, dt)) continue;     // half way over a wall: he comes down first
      if (!b.ended) { drop(b); b.ended = 0.2 + rand() * 0.7; b.pos.y = C.mapFloor(b.pos.x, b.pos.z); ch.fightStance = false; ch.soldier.cover = null; ch.soldier.stance = "stand"; ch.soldier.carry = null; b.gun = "low"; b.gx = null; }
      const won = b.name === gg.winner, S = b.who.hab;
      if (gg.endT > b.ended) {
        ch.soldier.carry = !won && b._weaponProp && CBZ.gunHold && CBZ.gunHold.isLong(b._weaponProp) ? "low" : null;
        if (CBZ.setCharPose) CBZ.setCharPose(ch, won ? (gg.endT % 5 < 3 ? "pubCheer" : "pubFist") : !b.w || !b._weaponProp ? "foldarms" : null);
        if (CBZ.faceMood) CBZ.faceMood(ch, won ? "smile" : S.show > 0.5 ? "angry" : "worn", 1, 400);
      }
      CBZ.animChar(ch, 0, dt);
      if (ch.neck && !won && gg.endT > b.ended) {
        const t = gg.endT - b.ended, k = smooth(t / 0.5);
        // a shake of the head, or a nod to whoever did it
        ch.neck.rotation.x = (S.nerve > 0.6 && S.show < 0.5 ? 0.12 + 0.2 * Math.max(0, Math.sin(t * 4)) * Math.exp(-t * 0.6) : 0.34) * k;
        ch.neck.rotation.y = S.show > 0.4 || S.nerve < 0.3 ? 0.32 * Math.sin(t * 5.5) * Math.exp(-t * 0.8) * k : 0;
        // and then a look over at whoever won it, if he is anywhere about
        const w = gg.bots.find((o) => o.name === gg.winner && !o.dead) || (gg.winner === "You" || gg.winner === "player" ? YOU : null);
        if (w && w !== b) { const q = wrap(Math.atan2(w.pos.x - b.pos.x, w.pos.z - b.pos.z) - b.group.rotation.y), m = smooth((t - 1.1 - S.pull * 0.6) / 0.6); if (Math.abs(q) < 1.7 && Math.hypot(w.pos.x - b.pos.x, w.pos.z - b.pos.z) < 22) { ch.neck.rotation.y += clamp(q, -0.9, 0.9) * m; ch.neck.rotation.x *= 1 - 0.8 * m; } }
      }
    }
  });

  gg.ai = {
    deal: function (n) { dealCast(n); survey(); statReset(); clock = 0; heatI = 0; HEAT.length = 0; gg.endT = 0; for (const r of RD) r.on = false; },
    make: make, dress: dress, arm: arm, reset: reset, frame: frame, scored: scored, died: died,
    hit: hit, noise: noise, personality: function (b) { const H = b.who.hab; return { courage: 0.35 + 0.6 * H.nerve, aggression: 0.4 + 0.6 * H.push, discipline: 0.3 + 0.6 * H.pull }; },
    clear: function () { for (const r of RD) r.on = false; posts = []; spots = null; levelSave(); },
    level: LV, people: PEOPLE,
  };
})();

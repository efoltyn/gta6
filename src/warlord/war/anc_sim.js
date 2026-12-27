/* ============================================================
   warlord/war/anc_sim.js : A BATTLE OF 218 BC, MAN BY MAN. No pictures here.

   Everything that decides the fight, and nothing that draws it (anc_battle.js
   does), so it runs in a plain script as well. One seeded stream: the same
   seed, the same orders at the same ticks, the same field of dead.

   HOW IT WORKS
     A body of men has a frame (where its front is, which way it looks) and
     every man a place in it. The frame marches and wheels only as fast as the
     men keep up; running and broken ground pull the places apart (`ord`), and
     a line that has lost its order cannot keep horses out.
     Two fronts that meet PUSH: weight behind, breath left, heart, order. The
     loser's frame goes backward. Front men tire and change places with the
     man behind them when they get a breath for it.
     A blow lands where the shield is not: a shield covers an arc and a
     height, it opens to the right while its owner strikes, it sinks as he
     tires, a javelin standing in it drags it down until he throws it away,
     and nobody has one behind him.
     Horses will not run onto a hedge of points. They will run through men who
     have lost their order, or who look the other way.
     Fear starts with somebody: a man at the back, his captain down, his
     neighbors running. Who sees it takes some of it.
     An order is a shout. It is heard so far, by so many; captains pass it on.
     Before a town wall (o.siege, field.wall) the same men do what anc_siege.js
     tells them: ladders, a trunk for the gate, stones from above.
============================================================ */
(function (root) {
  "use strict";
  const CBZ = root.CBZ || (root.CBZ = {}), W = CBZ.warlord || (CBZ.warlord = {}), WAR = W.war || (W.war = {});
  const S = (WAR.ancSim = {});
  const PI = Math.PI, TAU = PI * 2;
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrap = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };
  const turn = (a, b, m) => a + cl(wrap(b - a), -m, m);

  // seconds of each act, and the share of it at which it lands (the poses in anc_kit.js are cut to these)
  const ACT = (S.ACT = {
    aThrust: { T: 0.72, at: 0.42 }, aCut: { T: 0.86, at: 0.46 }, aStab: { T: 0.78, at: 0.44 }, aPikeJab: { T: 0.95, at: 0.42 }, aCast: { T: 1.05, at: 0.56 },
    aHeave: { T: 1.15, at: 0.55 }, aBlock: { T: 0.46 }, aReel: { T: 0.70 }, aOrder: { T: 1.7, at: 0.5 }, aRideStab: { T: 0.62, at: 0.45 }, aRideCut: { T: 0.66, at: 0.48 }, aRideCast: { T: 0.90, at: 0.56 },
    fallBack: { T: 1.0 }, fallFace: { T: 1.05 }, thrownBack: { T: 1.35 }, thrownFace: { T: 1.3 }, riseBack: { T: 1.7 }, riseFace: { T: 1.5 },
  });
  /* THE KINDS OF SOLDIER. reach: how far his weapon does harm; lo/hi: what his
     shield covers when he is fresh; stam: how long his breath lasts; first: the
     weight of his first rush; dx/dz: the room he takes in the ranks. */
  const KIND = (S.KIND = {
    legion:  { foot: 1, w: "sword", hit: ["aThrust", "aThrust", "aCut"], reach: 1.25, sh: "oval", lo: 0.32, hi: 1.42, jav: 2, dmg: 74, pace: 1.35, run: 3.9, dx: 0.94, dz: 1.2, ranks: 4, skill: 0.64, heart: 0.80, stam: 1.15, first: 1.0, every: 1.9 },
    triarii: { foot: 1, w: "spear", hit: ["aStab"], reach: 2.1, sh: "oval", lo: 0.32, hi: 1.42, jav: 0, dmg: 70, mail: 1, pace: 1.35, run: 3.7, dx: 0.94, dz: 1.2, ranks: 3, skill: 0.72, heart: 0.90, stam: 1.1, first: 1.0, every: 2.0 },
    spear:   { foot: 1, w: "spear", hit: ["aStab"], reach: 2.1, sh: "round", lo: 0.55, hi: 1.38, jav: 0, dmg: 66, pace: 1.35, run: 3.8, dx: 0.94, dz: 1.15, ranks: 4, skill: 0.58, heart: 0.76, stam: 1.0, first: 1.0, every: 2.0 },
    warband: { foot: 1, w: "sword", hit: ["aCut", "aCut", "aThrust"], reach: 1.35, sh: "oval", lo: 0.40, hi: 1.36, jav: 0, dmg: 84, pace: 1.45, run: 4.3, dx: 1.06, dz: 1.25, ranks: 4, skill: 0.55, heart: 0.80, stam: 0.70, first: 1.35, every: 1.7 },
    pike:    { foot: 1, w: "pike", hit: ["aPikeJab"], reach: 3.7, sh: "round", lo: 0.70, hi: 1.30, jav: 0, dmg: 62, pace: 1.2, run: 2.6, dx: 0.94, dz: 1.05, ranks: 5, skill: 0.52, heart: 0.78, stam: 1.0, first: 1.1, every: 1.8, slow: 0.5 },
    skirm:   { foot: 1, w: "javelin", hit: ["aThrust"], reach: 1.2, sh: "round", lo: 0.55, hi: 1.30, jav: 5, dmg: 46, pace: 1.7, run: 4.7, dx: 2.0, dz: 2.1, ranks: 2, skill: 0.45, heart: 0.55, stam: 1.2, first: 0.6, every: 1.5, loose: 1 },
    cav:     { w: "spear", hit: ["aRideStab"], reach: 2.3, sh: "round", lo: 0.9, hi: 2.0, jav: 0, dmg: 80, dx: 2.0, dz: 3.2, ranks: 2, skill: 0.60, heart: 0.72, stam: 1.0, every: 1.2, pace: 1.35, run: 4.1, horse: 1 },
    nomad:   { w: "javelin", hit: ["aRideStab"], reach: 1.9, sh: "round", lo: 0.9, hi: 1.9, jav: 6, dmg: 46, dx: 2.4, dz: 3.4, ranks: 2, skill: 0.55, heart: 0.62, stam: 1.2, every: 1.4, pace: 1.4, run: 4.4, horse: 1 },
    ele:     { w: "none", hit: [], reach: 0, dx: 9, dz: 9, ranks: 1, skill: 0.5, heart: 0.8, stam: 1, every: 9 },
  });
  // who brings what (share of the men; elephants by the head)
  const ROSTER = (S.ROSTER = {
    rome:      { legion: 0.50, triarii: 0.12, skirm: 0.16, cav: 0.22 },
    carthage:  { spear: 0.42, warband: 0.16, skirm: 0.12, nomad: 0.18, cav: 0.12, ele: 3 },
    cisalpine: { warband: 0.78, cav: 0.22 }, celtiberi: { warband: 0.52, spear: 0.20, skirm: 0.12, cav: 0.16 }, illyria: { warband: 0.50, skirm: 0.32, cav: 0.18 },
    numidia:   { skirm: 0.38, spear: 0.20, nomad: 0.42, ele: 1 },
    macedon:   { pike: 0.60, skirm: 0.14, cav: 0.26 }, seleucid: { pike: 0.50, skirm: 0.12, cav: 0.18, warband: 0.20, ele: 3 }, egypt: { pike: 0.56, spear: 0.18, skirm: 0.08, cav: 0.18, ele: 1 },
    syracuse:  { spear: 0.70, skirm: 0.18, cav: 0.12 }, massalia: { spear: 0.70, skirm: 0.18, cav: 0.12 }, aetolia: { spear: 0.40, skirm: 0.42, cav: 0.18 }, achaea: { spear: 0.66, skirm: 0.14, cav: 0.20 },
    pergamon:  { spear: 0.46, warband: 0.24, skirm: 0.12, cav: 0.18 }, rhodes: { spear: 0.66, skirm: 0.28, cav: 0.06 },
    rogue:     { warband: 0.60, skirm: 0.32, cav: 0.08 }, town: { spear: 0.72, skirm: 0.28 },
  });
  const NAMES = {
    rome: [["Titus", "Marcus", "Gaius", "Lucius", "Quintus", "Aulus", "Publius", "Spurius"], ["Albius", "Vibius", "Cossus", "Rullus", "Naso", "Labeo", "Tubero", "Pansa"]],
    punic: [["Bostar", "Gisco", "Hanno", "Maharbal", "Adherbal", "Himilco", "Bomilcar", "Carthalo"], null],
    gaul: [["Brennos", "Ambio", "Catumar", "Dubno", "Lugor", "Orgeto", "Segomar", "Viro"], null],
    greek: [["Nikanor", "Kleon", "Philon", "Menes", "Drakon", "Lykos", "Timon", "Zenon"], null],
    berber: [["Naravas", "Gaia", "Capussa", "Lacumaz", "Mazaetul", "Tychaeus", "Isalca", "Zelalsan"], null],
  };
  const TONGUE = { rome: "rome", carthage: "punic", numidia: "berber", cisalpine: "gaul", celtiberi: "gaul", illyria: "gaul", rogue: "gaul" };

  S.create = function (o) {
    let sd = ((o.seed | 0) ^ 0x51ed270b) >>> 0;
    const R = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const rr = (a, b) => a + (b - a) * R(), pick = (a) => a[(R() * a.length) | 0], bell = () => (R() + R() + R() - 1.5) / 1.5;
    const field = o.ground, H = field.h, EDGE = field.R || 95;
    const B = { t: 0, phase: "fight", men: [], units: [], horses: [], eles: [], shots: [], litter: [], ev: [], sides: [], winner: -1, broke: -1, tick: 0, calls: [], over: 0, you: null, why: ["", ""] };
    const men = B.men, units = B.units, SL = { x: 0, z: 0 };
    const ev = (k, x, z, a, b) => { if (B.ev.length < 400) B.ev.push({ k, x, z, a, b }); };
    B.R = R;
    /* A WALL: SG is the siege, wall the place. Everybody has a level: floor(m)
       is what is under him, near(m, q) whether two of them can touch. */
    const outer = o.attacker | 0, wall = o.siege && field.wall && WAR.ancSiege ? field.wall : null; let SG = null;
    const floor = (m) => (SG ? SG.floor(m) : H(m.x, m.z)), level = (m, q) => !SG || SG.meets(m, q);
    const reachOf = (m) => (m.k === "pike" && m.w !== "pike" ? 1.25 : m.K.reach);

    // ============================================================ the muster
    function captainName(fac) { const N = NAMES[TONGUE[fac] || "greek"]; return N[1] ? pick(N[0]) + " " + pick(N[1]) : pick(N[0]); }
    function man(side, u, kind) {
      const K = KIND[kind];
      const m = { i: men.length, s: side, u, k: kind, K, x: 0, z: 0, y: 0, vx: 0, vz: 0, yaw: side ? PI : 0, row: 0, col: 0, st: "form", t: 0, act: null, hp: 100, fat: rr(0, 0.12), nerve: rr(0.04, 0.27) + (K.loose ? 0.06 : 0), skill: cl(K.skill + bell() * 0.14, 0.2, 0.95), rate: rr(0.92, 1.08), tall: rr(0.96, 1.05), foe: null, cool: rr(0, 1.2), look: rr(0, 0.3), jav: K.jav, shield: K.sh, sj: null, w: K.jav && kind === "legion" ? "javelin" : K.w, mail: !!K.mail || (kind === "legion" && R() < 0.18), helm: kind !== "skirm" && kind !== "nomad" && !(kind === "warband" && R() < 0.62), jx: bell(), jz: bell(), pass: 0, ps: 1, sp: 0, way: rr(0, 9), duty: null, h: null, guard: 0, warn: 0, hot: 0, kills: 0, cap: false, bear: null };
      men.push(m); return m;
    }
    // nobody brings a horse to a wall, or a pike: the riders walk, the long shafts stay in the camp
    function onFoot(ros, holds) {
      const q = {}, main = Object.keys(ros).filter((k) => k !== "ele" && KIND[k].foot && !KIND[k].loose).sort((a, b) => ros[b] - ros[a])[0] || "spear", as = (k) => (k === "pike" ? "spear" : k === "nomad" || holds && k === "cav" ? "skirm" : k === "cav" ? as(main) : k);
      for (const k in ros) if (k !== "ele") q[as(k)] = (q[as(k)] || 0) + ros[k]; return q;
    }
    for (let side = 0; side < 2; side++) {
      const d = o.sides[side], ros = wall ? onFoot(ROSTER[d.fac] || ROSTER.town, side !== outer) : ROSTER[d.fac] || ROSTER.town, n = Math.max(4, d.figs | 0), sgn = side ? -1 : 1, z0 = side ? 40 : -40;
      const SD = { i: side, fac: d.fac, n: 0, dead: 0, hurt: 0, taken: 0, fled: 0, sgn, home: side ? 1 : -1, ai: !!d.ai, plan: d.plan || (side === outer ? "attack" : "hold"), heart: d.heart || 0, horn: null };
      B.sides.push(SD);
      const want = []; let left = n;
      for (const k in ros) { if (k === "ele") continue; const c = Math.min(left, Math.round(n * ros[k])); if (c > 0) { want.push([k, c]); left -= c; } }
      if (left > 0) { if (want.length) want[0][1] += left; else want.push(["spear", left]); }
      const line = [], back = [], wings = [], front = [];
      const make = function (kind, c, to) {
        const K = KIND[kind], u = { i: units.length, s: side, k: kind, K, men: [], x: 0, z: z0, yaw: side ? PI : 0, files: 1, ord: 1, mor: cl(K.heart + SD.heart + bell() * 0.06, 0.3, 1), rout: 0, routT: 0, order: { k: "hold" }, heard: [], tgt: null, contact: 0, push: 0, cap: null, x0: 0, z0: 0, volley: 0, volT: 0, hurt: 0, n0: c, rush: 0, lost: 0, mode: "form", modeT: 0, side: 0, think: rr(0, 0.5), reserve: 0, rally: 1, run: false, lag: 0 };
        units.push(u); const ranks = Math.min(K.ranks, Math.max(1, Math.round(Math.sqrt(c * (K.ranks / 6)))));
        u.files = Math.ceil(c / ranks); if (K.ranks > 1 && c >= K.ranks * 3) u.files = Math.ceil(c / K.ranks);
        for (let i = 0; i < c; i++) { const m = man(side, u, kind); m.row = (i / u.files) | 0; m.col = i % u.files; u.men.push(m); if (K.horse) { const h = { x: 0, z: 0, y: 0, yaw: m.yaw, v: 0, hp: 130, rider: m, st: "ok", t: 0, coat: (R() * 6) | 0, tint: rr(0.8, 1.1), heart: R(), way: rr(0, 9), own: m, pitch: 0, roll: 0, s: side, wantYaw: m.yaw, wantV: 0, i: B.horses.length, loose: 0 }; B.horses.push(h); m.h = h; m.seat = rr(0, 1); } }
        // the captain stands at the right of the front rank; a man of the second carries the standard
        if (K.foot && !K.loose || K.horse) { const c0 = u.men[K.horse ? 0 : u.files - 1] || u.men[0]; c0.cap = true; c0.hp = 145; c0.skill = cl(c0.skill + 0.2, 0, 0.95); c0.nerve = 0.05; c0.helm = true; c0.name = captainName(d.fac); u.cap = c0; if (K.foot && u.men.length > u.files + 2) { u.men[u.files + (u.files >> 1)].bear = "standard"; } }
        to.push(u); return u;
      };
      for (const [k, c] of want) {
        const K = KIND[k];
        if (K.horse) { if (c >= 8) { make(k, c >> 1, wings); make(k, c - (c >> 1), wings); } else make(k, c, wings); }
        else if (k === "skirm") { if (c > 14) { make(k, c >> 1, front); make(k, c - (c >> 1), front); } else make(k, c, front); }
        else { const per = K.ranks * (k === "pike" ? 5.5 : 6); let q = Math.max(1, Math.round(c / per)); if (c < 10) q = 1; for (let i = 0; i < q; i++) make(k, Math.floor(c / q) + (i < c % q ? 1 : 0), k === "triarii" ? back : line); }
      }
      while (line.length > 4) back.push(line.pop());
      const span = (L, gap) => L.reduce((a, u) => a + u.files * u.K.dx, 0) + gap * (L.length - 1);
      const set = function (L, z, gap) { let x = -span(L, gap) / 2; for (const u of L) { const w = u.files * u.K.dx; u.x = (x + w / 2) * -sgn; u.z = z; x += w + gap; } };
      set(line, z0, 2.6); set(back, z0 - sgn * 13, 9); for (const u of back) u.reserve = 1; set(front, z0 + sgn * 13, 12);
      const half = Math.max(12, span(line, 2.6) / 2); let q = 0;
      for (const u of wings) { const w = u.files * u.K.dx, r = q % 2 ? 1 : -1; u.x = r * (half + 8 + w / 2 + (q >> 1) * 13); u.z = z0 - sgn * 4; u.wing = r; q++; }
      for (const u of line.concat(back, front, wings)) { u.x0 = u.x; u.z0 = u.z; for (const m of u.men) { const p = slot(u, m); m.x = p.x; m.z = p.z; if (m.h) { m.h.x = m.x; m.h.z = m.z; } } }
      if (ros.ele && n >= 16) { const ne = Math.min(ros.ele, Math.max(1, Math.round(n / 48))); for (let i = 0; i < ne; i++) B.eles.push({ i: B.eles.length, s: side, x: (i - (ne - 1) / 2) * 13, z: z0 + sgn * 9, y: 0, yaw: side ? PI : 0, v: 0, hp: 520, fear: 0, st: "wait", t: 0, act: null, way: rr(0, 9), roll: 0, vx: 0, vz: 0, big: 1, tint: rr(0.86, 1.06), crew: 2, cast: rr(2, 5), trum: rr(3, 9), jav: 10, heart: rr(0.9, 1.4), run: null }); }
      SD.n = men.reduce((a, m) => a + (m.s === side ? 1 : 0), 0);
      SD.line = line; SD.back = back; SD.wings = wings; SD.front = front;
    }
    function slot(u, m) {                               // where his place is now
      const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw), K = u.K, loose = (1 - u.ord) * 0.95;
      const a = (m.col - (u.files - 1) / 2) * K.dx + m.jx * (0.05 + loose) + (K.loose ? m.jx * 0.5 : 0) + (m.row % 2 && K.loose ? 0.9 : 0), b = -m.row * K.dz + m.jz * (0.06 + loose) + (K.loose ? m.jz * 0.6 : 0);
      SL.x = u.x - fz * a + fx * b; SL.z = u.z + fx * a + fz * b; return SL;
    }

    // ============================================================ who is near whom
    const CS = 2.2, GN = 128, head = new Int32Array(GN * GN), next = new Int32Array(men.length + 8);
    const cell = (v) => cl(((v / CS) | 0) + (v < 0 ? -1 : 0) + GN / 2, 0, GN - 1);
    function sort() { head.fill(-1); for (const m of men) { if (m.st === "gone" || m.st === "dead") continue; const c = cell(m.z) * GN + cell(m.x); next[m.i] = head[c]; head[c] = m.i; } }
    const near = [];
    function around(x, z, r) { near.length = 0; const x0 = cell(x - r), x1 = cell(x + r), z0 = cell(z - r), z1 = cell(z + r), r2 = r * r; for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) for (let k = head[j * GN + i]; k >= 0; k = next[k]) { const m = men[k], dx = m.x - x, dz = m.z - z; if (dx * dx + dz * dz <= r2) near.push(m); } return near; }
    B.around = (x, z, r) => around(x, z, r).slice();
    const UP = { form: 1, chase: 1, lone: 1, you: 1, seek: 1, siege: 1, haul: 1, climb: 1 };        // on his feet and fighting
    const fights = (m) => UP[m.st] === 1;
    const alive = (m) => m.st !== "dead" && m.st !== "gone";
    B.fights = fights; B.alive = alive;

    // ============================================================ acts, wounds, deaths
    function act(m, id, x) { m.act = { id, t: 0, T: ACT[id].T / m.rate, at: ACT[id].at, done: false, x: x || null }; }
    function dropShield(m) { if (!m.shield) return; m.mine = { k: m.shield, x: m.x + Math.sin(m.yaw + 0.8) * 0.5, z: m.z + Math.cos(m.yaw + 0.8) * 0.5, yaw: m.yaw + rr(-0.6, 0.6), y: 0.9, by: m.top ? m.y : null, s: m.s, sj: m.sj, t: 0, i: B.litter.length }; B.litter.push(m.mine); m.shield = null; m.sj = null; ev("drop", m.x, m.z); }
    function dropArm(m) { if (!m.w || m.w === "none") return; B.litter.push({ k: m.w, x: m.x - Math.cos(m.yaw) * 0.45, z: m.z + Math.sin(m.yaw) * 0.45, yaw: m.yaw + rr(-1.4, 1.4), y: 0.9, by: m.top ? m.y : null, s: m.s, t: 0, i: B.litter.length }); m.w = null; }
    // what lies there and is of use to him
    B.pick = function (x, z, r, want, top) { let best = null, bd = r; for (const l of B.litter) if (!l.gone && !l.broke && (l.by != null) === !!top && want(l.k)) { const d = Math.hypot(l.x - x, l.z - z); if (d < bd) { bd = d; best = l; } } return best; };
    B.drop = (m) => { dropShield(m); dropArm(m); };
    function leaveRanks(m) {                            // the man behind steps up
      const u = m.u; if (!u) return;
      const i = u.men.indexOf(m); if (i >= 0) u.men.splice(i, 1);
      if (u.K.horse) return;
      let last = null; for (const q of u.men) if (q.col === m.col && q.row > m.row) { q.row--; if (!last || q.row > last.row) last = q; }
      if (!last && m.row === 0) { let deep = null; for (const q of u.men) if (q.row > 0 && (!deep || q.row > deep.row)) deep = q; if (deep) { deep.col = m.col; deep.row = 0; } else { for (const q of u.men) if (q.col > m.col) q.col--; u.files = Math.max(1, u.files - 1); } }
    }
    // THE STANDARD does not walk by itself: it lies where he fell until one of them takes it up. The horn finds other hands
    function layDown(m) {
      if (!m.bear) return; const u = m.u, SD = B.sides[m.s];
      if (m.bear === "horn") { SD.horn = null; const q = u && u.men.find((q) => q !== m && fights(q) && !q.cap && !q.bear && q.row > 0); if (q) { q.bear = "horn"; SD.horn = q; } }
      else if (u) { u.std = { x: m.x, y: m.top ? m.y : null, z: m.z, yaw: m.yaw, t: 0 }; u.mor -= 0.04; ev("standard", m.x, m.z, u.i); }
      m.bear = null;
    }
    function fear(x, z, side, r, k) { for (const q of around(x, z, r)) if (q.s === side && q.u && fights(q)) q.u.mor -= k / Math.max(6, q.u.n0) * 0.9; }
    function fall(m, by, dx, dz, how) {
      if (!alive(m) || m.st === "down") return;
      const kill = how !== "leg" && (m.hp < -28 || R() < 0.42), v = Math.hypot(dx, dz), back = dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw) < 0.1 * v;
      const was = m.st, side = B.sides[m.s];
      if (m.h) unseat(m, dx, dz, true); if (m.lad) SG.off(m); if (m.haul) SG.release(m); m.roof = 0; m.pose = null;
      dropArm(m); dropShield(m);
      leaveRanks(m); m.st = kill ? "dead" : "down"; m.t = 0; m.vx = dx; m.vz = dz; m.face = back ? "Back" : "Face"; m.foe = null; m.duty = null; m.pass = 0;
      act(m, (v > 2.6 ? "thrown" : "fall") + m.face); if (kill) side.dead++; else side.hurt++;
      ev(kill ? "dead" : "down", m.x, m.z, m.i, v > 2.6 ? 1 : 0);
      if (m.u) { m.u.lost++; m.u.mor -= (was === "form" ? 0.34 : 0.2) / m.u.n0; if (m.u.cap === m) { m.u.cap = null; m.u.mor -= 0.13; m.u.capDown = B.t; B.why[m.s] = B.why[m.s] || "captain"; ev("captain", m.x, m.z, m.i); } } layDown(m);
      if (m === B.you) { m.st = kill ? "dead" : "down"; ev("youdown", m.x, m.z); side.ai = true; side.plan = "attack"; side.stage = 3; for (const u of units) if (u.s === m.s) u.mor -= 0.10; }
      fear(m.x, m.z, m.s, 5, 0.05);
      if (by && by.u) { by.kills++; by.u.mor = Math.min(1, by.u.mor + 0.18 / by.u.n0); by.hot = 1; }
    }
    /* A BLOW ARRIVES at height y from (fx, fz), what it does by where his
       shield is at that moment. Returns "miss" | "shield" | "armor" | "wound" | "fall" */
    function covers(m, fx, fz, y) {
      if (!m.shield) return false;
      const a = wrap(Math.atan2(fx - m.x, fz - m.z) - m.yaw);            // + is his left, the side the shield is on
      const busy = m.act && m.act.at && m.act.t < m.act.T * 0.8, K = m.K, up = m.act && m.act.id === "aBlock" || m.warn > 0 || m.guard ? 0.22 : 0, sag = 0.34 * m.fat + 0.16 * (m.sj ? m.sj.length : 0), top = (m.h ? 1.0 : 0) + K.hi - sag + up, low = (m.h ? 0.55 : 0) + K.lo - sag * 0.5 + up * 0.6;
      if (m.guard === -1) return false;
      if (m.roof && y > 1.0) return true;                                // the board is over his head
      return a > (busy ? 0.22 : -0.62) - (m.guard ? 0.2 : 0) && a < 1.45 && y < top && y > low;
    }
    function hurt(m, by, fx, fz, y, dmg, kind) {
      if (!alive(m) || m.st === "down" || m.st === "yield") return "miss";
      const dx = m.x - fx, dz = m.z - fz, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
      if (m === B.you && B.phase !== "fight" && B.phase !== "chase") return "miss";
      if (kind !== "crush" && covers(m, fx, fz, y)) {
        m.fat = Math.min(1, m.fat + (kind === "stone" ? 0.12 : kind === "cut" ? 0.045 : 0.028)); if (!m.act || !m.act.at || m.act.t > m.act.T * 0.7) if (m !== B.you && !m.h && !m.haul && !m.lad) act(m, "aBlock");
        m.vx += nx * 0.5; m.vz += nz * 0.5; ev("shield", m.x, m.z, y, kind); return "shield";
      }
      // no shield there: his own weapon may still be, if he sees it coming and is quick
      if (kind !== "javelin" && kind !== "stone" && kind !== "crush" && !m.h && !(m.act && m.act.at) && m !== B.you && Math.abs(wrap(Math.atan2(-dx, -dz) - m.yaw)) < 0.8 && R() < m.skill * 0.38 * (1 - m.fat) * (1 - 0.7 * glare(m, fx, fz))) { ev("parry", m.x, m.z, y); m.cool = Math.max(m.cool, 0.35); return "armor"; }
      const at = m.h ? y - 0.9 : y; let k = 1, leg = false;
      if (at > 1.45) k = m.helm ? 0.62 : 1.5; else if (at > 0.8) k = m.mail ? 0.55 : 1; else { k = 0.62; leg = true; }
      const D = dmg * k * rr(0.55, 1.15); m.hp -= D; ev("wound", m.x, m.z, y, D);
      if (m === B.you) ev("youhit", fx, fz, D);
      if (m.hp <= 0 || (leg && D > 40 && R() < 0.55 && m !== B.you)) { fall(m, by, nx * (kind === "crush" ? 3.6 : 0.9), nz * (kind === "crush" ? 3.6 : 0.9), leg && m.hp > 0 ? "leg" : kind); return "fall"; }
      if (m !== B.you && !m.h && !m.haul && !m.lad) act(m, "aReel"); m.vx += nx * 0.9; m.vz += nz * 0.9; m.cool = Math.max(m.cool, 0.8); if (m.u) m.u.mor -= 0.12 / m.u.n0;
      return "wound";
    }
    // how much sun is in his eyes when he looks there
    function glare(m, x, z) { if (!field.sun) return 0; const d = Math.hypot(x - m.x, z - m.z) || 1; return Math.max(0, ((x - m.x) * field.sun.x + (z - m.z) * field.sun.z) / d) * (field.sunEl < 0.5 ? 1 : 0.4); }
    B.hurt = hurt;
    // he aims at what is open: over the rim of a tired man, round the edge of one who is striking, else he beats on the board
    function aimAt(m, f) {
      const sees = R() < m.skill, busy = f.act && f.act.at && f.act.t < f.act.T * 0.7; let y = 1.12 + bell() * 0.30;
      if (sees) { const top = f.K.hi - 0.34 * f.fat - 0.16 * (f.sj ? f.sj.length : 0); if (!f.shield || busy) y = 1.15 + bell() * 0.15; else if (top < 1.32) y = 1.56 + bell() * 0.08; else if (f.K.lo > 0.45) y = 0.40 + bell() * 0.12; else y = R() < 0.5 ? 1.54 + bell() * 0.12 : 1.1; }
      return y + (f.h ? 0.75 : 0) - (m.h && !f.h ? -0.35 : 0);
    }
    function land(m) {                                  // the moment his blow is out at full length
      const A = m.act, f = A.x && A.x.foe; if (!f || !alive(f)) return;
      const d = Math.hypot(f.x - m.x, f.z - m.z), long = reachOf(m) + (m.h ? 0.5 : 0) + 0.45;
      if (d > long || !level(m, f) || Math.abs(wrap(Math.atan2(f.x - m.x, f.z - m.z) - m.yaw)) > 0.75) { ev("miss", m.x, m.z); return; }
      const sp = m.h ? Math.max(0, m.h.v) : m.sp, cut = A.id === "aCut" || A.id === "aRideCut", first = m.u && m.u.rush > 0 ? m.K.first : 1;
      const res = hurt(f, m, m.x, m.z, A.x.y, m.K.dmg * (cut ? 1.08 : 1) * first * (1 - 0.35 * m.fat) + sp * (m.h ? 9 : 4), cut ? "cut" : "thrust");
      // a lance that has gone home at the gallop is a splintered pole
      if (m.h && m.w === "spear" && sp > 5 && res !== "miss" && R() < 0.62) { m.w = "sword"; ev("snap", f.x, f.z, m.i); B.litter.push({ k: "spear", x: f.x, z: f.z, yaw: m.yaw, y: 1.0, s: m.s, t: 0, broke: 1, i: B.litter.length }); }
      if (m.k === "warband" && m.u) m.u.rush = Math.max(0, m.u.rush - 0.02);
    }

    // ============================================================ what is thrown
    const G = 9.81;
    function loose(m, tx, tz, ty, sp, spread, y0) {
      const sun = glare(m, tx, tz);
      // who throws into the low sun throws half blind
      const err = spread * (0.6 + 0.6 * m.fat + 0.8 * sun) * (1.3 - m.skill);
      const ax = tx + bell() * err, az = tz + bell() * err, dx = ax - m.x, dz = az - m.z, D = Math.hypot(dx, dz) || 1, y = (m.y || 0) + (y0 || 1.85), dy = H(ax, az) + ty - y;
      const v2 = sp * sp, q = v2 * v2 - G * (G * D * D + 2 * dy * v2), th = q > 0 ? Math.atan((v2 - Math.sqrt(q)) / (G * D)) : PI / 4, c = Math.cos(th);
      const P = { x: m.x + dx / D * 0.5, y, z: m.z + dz / D * 0.5, vx: dx / D * sp * c, vy: sp * Math.sin(th), vz: dz / D * sp * c, s: m.s, by: m, st: "air", t: 0, pilum: m.k === "legion", i: B.shots.length };
      let r = null; for (const o2 of B.shots) if (o2.st === "gone") { r = o2; break; } if (r) { P.i = r.i; B.shots[r.i] = P; } else if (B.shots.length < 420) B.shots.push(P); else { let old = null; for (const o2 of B.shots) if (o2.st === "ground" && (!old || o2.t > old.t)) old = o2; if (!old) return null; P.i = old.i; B.shots[old.i] = P; }
      ev("cast", m.x, m.z); return P;
    }
    B.loose = loose;
    function castNow(m) {
      const x = m.act.x; if (!x || !x.stone && m.jav <= 0) return; if (!x.stone) m.jav--; const f = x.foe, lead = 0.55; if (f && f.big) { f.vx = Math.sin(f.yaw) * f.v; f.vz = Math.cos(f.yaw) * f.v; }
      const tx = f && alive(f) ? f.x + f.vx * lead : x.tx, tz = f && alive(f) ? f.z + f.vz * lead : x.tz;
      if (x.stone) { const p = loose(m, tx, tz, 1.15 + (f && f.top ? f.y - H(tx, tz) + 0.25 : 0), 15.5, 1.5, 1.7); if (p) p.stone = p.light = 1; return; }          // what lay at his feet
      loose(m, tx, tz, (f && f.big ? 2.0 : f && f.h ? 1.7 : 1.05) + (f && f.top ? f.y - H(tx, tz) + 0.25 : 0), m.K.horse ? 20 : m.k === "skirm" ? 19 : 17.5, m.h ? 1.5 : 1.15, m.h ? 2.5 : 1.85);
      if (m.k === "legion" && m.jav <= 0) m.w = "sword"; else if (m.jav <= 0 && m.k !== "legion") m.w = m.k === "nomad" || m.k === "skirm" ? "sword" : m.w;
    }
    function stepShots(dt) {
      for (const p of B.shots) {
        p.t += dt; if (p.st !== "air") continue;
        const n = 2, h = dt / n;
        for (let q = 0; q < n && p.st === "air"; q++) {
          p.vy -= G * h; const x0 = p.x, z0 = p.z; p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h; if (wall && wall.stop(p, x0, z0)) { p.st = "ground"; p.t = 0; ev("stick", p.x, p.z); break; }
          const g = H(p.x, p.z), high = p.y - g;
          if (high <= 0) { p.y = g; p.st = "ground"; p.t = 0; ev("stick", p.x, p.z); break; }
          if (high > 3.2 && !wall) continue;
          if (!p.hitM) for (const m of around(p.x, p.z, 0.62)) {
            if (m.s === p.s && p.t < 0.45 || m.st === "down" || m === p.by) continue;
            const top = m.h ? 2.6 : 1.82, up = p.y - m.y; if (up > top || up < -0.05 || Math.hypot(m.x - p.x, m.z - p.z) > (m.shield ? 0.46 : 0.34)) continue;
            const v = Math.hypot(p.vx, p.vy, p.vz), res = hurt(m, p.by, p.x - p.vx * 0.2, p.z - p.vz * 0.2, p.stone ? Math.max(up, 1.5) : up, p.light ? 8 + v * 1.7 : p.stone ? 28 + v * 3 : 40 + v * 2.6, p.stone ? "stone" : "javelin");
            if (res === "miss") continue; if (p.stone) { ev("stone", m.x, m.z, res); p.vx *= -0.2; p.vz *= -0.2; p.vy = 0.5; p.hitM = 1; p.by = m; break; }
            if (res === "shield") {                     // it stands in the board, and hangs there
              const a = Math.atan2(p.vx, p.vz) - m.yaw; (m.sj || (m.sj = [])).push({ y: cl(up, 0.5, 1.5) - 0.92, x: R() * 0.44 - 0.22, a: a + bell() * 0.5, e: Math.atan2(p.vy, Math.hypot(p.vx, p.vz)) }); p.st = "gone"; ev("thud", m.x, m.z); if (m.sj.length >= (m === B.you ? 4 : 3) && !m.h) dropShield(m);          // that is what the javelins were for: nobody can hold it up now
             
              if (p.pilum && R() < 0.62) m.heavy = rr(0.8, 2.6);
            } else { p.st = "gone"; }
            break;
          }
          if (p.st === "air") for (const e of B.eles) if (e.st !== "dead" && Math.hypot(e.x - p.x, e.z - p.z) < 1.5 && high < 3.1 && (e.s !== p.s || p.t > 0.45)) { e.hp -= 24; e.fear += 0.085; p.st = "gone"; ev("hide", e.x, e.z); if (high > 2.5 && e.crew && R() < 0.3) { e.crew--; ev("crew", e.x, e.z, e.i); } break; }
          if (p.st === "air") for (const hs of B.horses) if (!hs.rider && hs.st !== "dead" && Math.hypot(hs.x - p.x, hs.z - p.z) < 0.7 && high < 1.7) { horseHit(hs, 50); p.st = "gone"; break; }
        }
        if (Math.abs(p.x) > 190 || Math.abs(p.z) > 190) p.st = "gone";
      }
    }

    // ============================================================ horses
    function horseHit(h, d) {
      h.hp -= d; ev("neigh", h.x, h.z, d); if (h.hp > 0) { if (h.st === "ok" && d > 35 && h.v < 5) { h.st = "rear"; h.t = 0; } return; }
      if (h.st === "fall" || h.st === "dead") return;
      h.st = "fall"; h.t = 0; h.side = R() < 0.5 ? -1 : 1; h.v0 = h.v; ev("horsedown", h.x, h.z, h.i);
      if (h.rider) { const m = h.rider; unseat(m, Math.sin(h.yaw) * (2 + h.v * 0.55), Math.cos(h.yaw) * (2 + h.v * 0.55), false); }
      fear(h.x, h.z, h.s, 9, 0.04);
    }
    // he leaves the saddle, dead or alive. alive: he flies, lands, and may get up
    function unseat(m, dx, dz, dead) {
      const h = m.h; if (!h) return; h.rider = null; m.h = null; m.on = 0; m.y0 = 1.0;
      if (h.st === "ok" || h.st === "rear" || h.st === "shy") { h.st = "loose"; h.t = 0; h.loose = 1; }
      if (dead) return;
      ev("thrown", m.x, m.z, m.i); dropArm(m); if (R() < 0.6) dropShield(m); leaveRanks(m);
      m.hp -= rr(8, 46); m.vx = dx; m.vz = dz; m.face = R() < 0.55 ? "Face" : "Back"; act(m, "thrown" + m.face); m.st = "stun"; m.t = 0; if (m.hp <= 0) { m.st = "dead"; B.sides[m.s].dead++; }
      if (m.u && m.u.cap === m) { m.u.cap = null; m.u.mor -= 0.15; }
    }
    /* WHAT A HORSE SEES AHEAD: how much of a hedge. Men who stand in their
       places, look at him and hold points out are a wall to a horse. */
    function hedge(h, side) {
      const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), L = 3.2 + h.v * 0.42; let k = 0;
      for (const m of around(h.x + fx * L * 0.5, h.z + fz * L * 0.5, L * 0.5 + 1.3)) {
        if (m.s === side || !fights(m) || m.h) continue; const dx = m.x - h.x, dz = m.z - h.z, a = dx * fx + dz * fz, b = Math.abs(dx * fz - dz * fx); if (a < 0.4 || a > L || b > 1.5) continue;
        const look = -(Math.sin(m.yaw) * fx + Math.cos(m.yaw) * fz), ord = m.u ? m.u.ord : 0.3; if (look < 0.35 || m.st !== "form" && m !== B.you) continue;
        k += (0.22 + (m.u && m.u.brace && m.row < 2 ? 0.25 : 0) + (m.K.w === "pike" ? 0.55 : m.K.w === "spear" ? 0.30 : 0.08) + (m.shield ? 0.10 : 0)) * cl((ord - 0.35) * 2.2, 0, 1) * (m.u && m.u.order.k === "hold" ? 1.25 : 1);
      }
      for (const e of B.eles) if (e.st !== "dead" && e.st !== "gone") { const dx = e.x - h.x, dz = e.z - h.z; if (dx * dx + dz * dz < 110 && dx * fx + dz * fz > 0) k += 0.9; }          // (the smell of them, and the noise)
      return k;
    }
    function trampleBy(h, m, v) {                        // his chest is in a man
      const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
      if (m.K.foot && m.w && (m.K.w === "spear" || m.K.w === "pike") && Math.sin(m.yaw) * fx + Math.cos(m.yaw) * fz < -0.4 && fights(m) && !(m.act && m.act.at)) horseHit(h, m.K.w === "pike" ? 95 : 60);
      m.vx += fx * v * 0.62; m.vz += fz * v * 0.62; ev("bowl", m.x, m.z, v);
      if (v > 4.2) { m.hp -= rr(18, 40) + v * 3.4; if (m.hp <= 0) fall(m, h.rider, fx * v * 0.7, fz * v * 0.7, "crush"); else if (m !== B.you) { knock(m, fx * v * 0.62, fz * v * 0.62); } else ev("youhit", h.x, h.z, 20); }
      else if (m !== B.you && !m.act) act(m, "aReel");
      h.v *= 0.80; if (m.u) m.u.ord = Math.max(0, m.u.ord - 0.035);
    }
    function knock(m, vx, vz) { m.face = vx * Math.sin(m.yaw) + vz * Math.cos(m.yaw) > 0 ? "Face" : "Back"; if (m.h) return; if (m.lad) SG.off(m); if (m.haul) SG.release(m); m.vx = vx; m.vz = vz; dropShield(m); act(m, "thrown" + m.face); m.was = m.st; m.st = "stun"; m.t = 0; }
    function stepHorse(h, dt) {
      h.t += dt; const m = h.rider, u = m && m.u;
      if (h.st === "dead" || h.st === "held") { h.y = H(h.x, h.z); return; }
      if (h.st === "fall") {                            // over his own knees, onto his side, and he slides
        h.v = Math.max(0, h.v - 9 * dt); h.x += Math.sin(h.yaw) * h.v * dt; h.z += Math.cos(h.yaw) * h.v * dt; const k = cl(h.t / 0.55, 0, 1); h.pitch = 0.42 * Math.sin(k * PI) * (h.v0 > 4 ? 1.5 : 0.7); h.roll = h.side * 1.5 * k * k; h.y = H(h.x, h.z);
        if (h.t > 0.6 && !h.hitG) { h.hitG = 1; ev("horsefell", h.x, h.z); for (const q of around(h.x, h.z, 1.2)) if (fights(q) && !q.h && q !== B.you) knock(q, (q.x - h.x) * 1.6, (q.z - h.z) * 1.6); }
        if (h.t > 3.4 + h.heart * 4) { if (h.hp > -34 && h.heart > 0.45) { h.st = "loose"; h.t = 0; h.hp = 40; h.loose = 1; h.roll = h.pitch = 0; h.up = 0.9; h.hitG = 0; } else { h.st = "dead"; ev("horsedead", h.x, h.z); } }
        return;
      }
      if (h.up > 0) { h.up -= dt; h.v = 0; h.roll = 1.5 * cl(h.up / 0.9, 0, 1) * (h.side || 1); if (h.up <= 0) h.roll = 0; return; }
      if (h.st === "shy" || h.st === "rear") {
        h.v = Math.max(0, h.v - (h.st === "shy" ? 11 : 6) * dt);
        if (h.st === "shy" && h.t > 0.5) { h.st = R() < 0.6 ? "rear" : "ok"; h.t = 0; if (h.st === "rear") ev("neigh", h.x, h.z, 1); if (m && h.v0 > 6 && m.seat < 0.24) unseat(m, Math.sin(h.yaw) * 4.2, Math.cos(h.yaw) * 4.2, false); }
        else if (h.st === "rear" && h.t > 1.6) { h.st = "ok"; h.t = 0; h.turnT = 1.6; h.turnS = R() < 0.5 ? -1 : 1; if (u) { u.balk = (u.balk || 0) + 1; } }
      }
      if (h.st === "loose") {                           // away from the noise, then he slows, and stands, and grazes
        if (h.leader) { const q = h.leader, d = Math.hypot(q.x - h.x, q.z - h.z); h.wantYaw = Math.atan2(q.x - h.x, q.z - h.z); h.wantV = d > 1.7 ? Math.min(2.4, d) : 0; }
        else { let ax = h.x * 0.012, az = h.z * 0.006 + B.sides[h.s].home * 0.25, c = 0; for (const q of around(h.x, h.z, 9)) if (alive(q) && q.st !== "down") { const d = Math.hypot(h.x - q.x, h.z - q.z) || 1; ax += (h.x - q.x) / d / d * 3; az += (h.z - q.z) / d / d * 3; c++; } h.wantYaw = Math.atan2(ax, az); h.wantV = c > 1 && B.phase !== "after" ? 9.5 : Math.hypot(h.x, h.z) > 82 || h.t > 26 ? 0 : c || h.t < 7 ? 6 : 1.4; if (h.wantV === 0 && Math.hypot(h.x, h.z) > 150) h.wantYaw += PI; }
      }
      if (h.turnT > 0) { h.turnT -= dt; h.wantYaw = h.yaw + h.turnS * 1.4; h.wantV = Math.min(h.wantV, 5); }
      const v = h.v, tr = Math.min(2.7, 6.4 / Math.max(1.6, v)); const y0 = h.yaw; h.yaw = turn(h.yaw, h.wantYaw, tr * dt); h.lean = cl(wrap(h.yaw - y0) / dt * v * 0.018, -0.24, 0.24);
      if (h.st === "ok" || h.st === "loose") { const wv = h.wantV * (Math.abs(wrap(h.wantYaw - h.yaw)) > 1.2 ? 0.5 : 1) * (1 - 0.35 * field.rough(h.x, h.z)); h.v += cl(wv - v, -7 * dt, 4.6 * dt); }
      const nx = h.x + Math.sin(h.yaw) * h.v * dt, nz = h.z + Math.cos(h.yaw) * h.v * dt; h.x = nx; h.z = nz; h.way += h.v * dt; h.y = H(h.x, h.z);
      const g = (H(h.x + Math.sin(h.yaw), h.z + Math.cos(h.yaw)) - H(h.x - Math.sin(h.yaw), h.z - Math.cos(h.yaw))) / 2; h.pitch += (-Math.atan(g) - h.pitch) * Math.min(1, 6 * dt); h.roll += (-(h.lean || 0) - h.roll) * Math.min(1, 6 * dt);
      if (h.v > 1.2) {
        const cx = h.x + Math.sin(h.yaw) * 1.05, cz = h.z + Math.cos(h.yaw) * 1.05;
        if (h.v > 2.6 && h.st === "ok" && m) { const k = hedge(h, h.s); if (k > 0.42 + 0.5 * h.heart) { h.st = "shy"; h.t = 0; h.v0 = h.v; ev("refuse", h.x, h.z, k); if (u && !u.balked) u.balked = B.t; } }
        if (h.st !== "shy" && h.st !== "rear") for (const q of around(cx, cz, 0.78)) if (q !== m && !q.h && (q.s !== h.s || h.v > 6 && R() < 0.05) && alive(q) && q.st !== "down" && q.st !== "stun") { trampleBy(h, q, h.v); if (h.st === "fall") break; }
      }
      // two horses do not stand in one place
      for (const q of B.horses) if (q !== h && q.st !== "dead" && q.st !== "fall") { const dx = h.x - q.x, dz = h.z - q.z, d2 = dx * dx + dz * dz; if (d2 < 2.4 && d2 > 1e-4) { const d = Math.sqrt(d2), k = (1.55 - d) * 1.6 * dt; h.x += dx / d * k; h.z += dz / d * k; } }
    }

    // ============================================================ elephants
    function stepEle(e, dt) {
      e.t += dt; e.y = H(e.x, e.z); if (e.act) { e.act.t += dt; if (e.act.t >= e.act.T) e.act = null; }
      if (e.st === "dead") return;
      if (e.st === "fall") { e.v = Math.max(0, e.v - 3 * dt); e.x += Math.sin(e.yaw) * e.v * dt; e.z += Math.cos(e.yaw) * e.v * dt; const k = cl(e.t / 1.5, 0, 1); e.roll = e.side * 1.42 * k * k; if (e.t > 1.5) { e.st = "dead"; ev("elefell", e.x, e.z); for (const q of around(e.x, e.z, 2.4)) if (fights(q) && !q.h) hurt(q, null, e.x, e.z, 1.2, 70, "crush"); } return; }
      e.trum -= dt; if (e.trum <= 0) { e.trum = rr(6, 14); ev("trumpet", e.x, e.z, e.i); if (e.v < 1 && !e.act) e.act = { id: "trumpet", t: 0, T: 2.0 }; }
      const SD = B.sides[e.s], foe = B.sides[1 - e.s];
      if (e.hp <= 0) { e.st = "fall"; e.t = 0; e.side = R() < 0.5 ? -1 : 1; ev("eledie", e.x, e.z); return; }
      if (e.fear > e.heart && e.st !== "panic") { e.st = "panic"; e.t = 0; e.run = Math.atan2(-Math.sin(e.yaw) + bell(), -Math.cos(e.yaw) + bell() * 0.6); ev("panic", e.x, e.z, e.i); B.why[e.s] = B.why[e.s] || "elephants"; }
      let wy = e.yaw, wv = 0;
      if (e.st === "panic") {
        wy = e.run; wv = 5.4; if (e.t > 2.5 && R() < dt * 0.5) e.run += bell() * 1.2;
        if (Math.hypot(e.x, e.z) > EDGE + 45) { e.st = "gone"; return; }
        // the driver has a chisel and a mallet for this
        if (e.t > 5 && e.crew && Math.cos(e.run) * SD.home > 0.5 && R() < dt * 0.22) { e.hp = 0; ev("chisel", e.x, e.z); }
      } else if (e.go) {
        // at the nearest men who still stand
        e.look = (e.look || 0) - dt; if (e.look <= 0 || !e.tgt || !fights(e.tgt)) { e.look = 0.7; let best = null, bd = 1e9; for (const m of men) if (m.s !== e.s && fights(m)) { const d = Math.hypot(m.x - e.x, m.z - e.z) + Math.abs(wrap(Math.atan2(m.x - e.x, m.z - e.z) - e.yaw)) * 6; if (d < bd) { bd = d; best = m; } } e.tgt = best; }
        if (e.through > 0) { e.through -= dt; wv = 4.6; } else if (e.tgt) { const d = Math.hypot(e.tgt.x - e.x, e.tgt.z - e.z); wy = Math.atan2(e.tgt.x - e.x, e.tgt.z - e.z); wv = d < 32 ? 5.0 : 1.7; if (d < 32 && !e.said) { e.said = 1; ev("trumpet", e.x, e.z, e.i); } if (d < 3) e.through = 1.8; }
        if (Math.abs(e.x) > EDGE || Math.abs(e.z) > EDGE) wy = Math.atan2(-e.x, -e.z);
      }
      const sl = field.rough(e.x, e.z); e.yaw = turn(e.yaw, wy, (e.v > 3 ? 0.75 : 1.2) * dt); e.v += cl(wv * (1 - 0.3 * sl) - e.v, -4 * dt, 1.9 * dt); e.x += Math.sin(e.yaw) * e.v * dt; e.z += Math.cos(e.yaw) * e.v * dt; e.way += e.v * dt;
      const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), hx = e.x + fx * 2.0, hz = e.z + fz * 2.0; let ahead = 0;
      for (const m of around(e.x + fx * 3.5, e.z + fz * 3.5, 6.5)) {
        if (!alive(m) || m.st === "down" || m.st === "stun") continue; const d = Math.hypot(m.x - hx, m.z - hz), b = (m.x - e.x) * fz - (m.z - e.z) * fx, a = (m.x - e.x) * fx + (m.z - e.z) * fz;
        // OPEN THE RANKS: men with a captain and their wits stand aside and let it through
        if (a > 1 && Math.abs(b) < 2.3 && e.v > 1.5 && fights(m) && m !== B.you && !m.h) { const cool = m.u && m.u.cap && m.u.ord > 0.55 && m.u.mor > 0.45; if (cool || m.nerve > 0.24) { m.dodge = 0.5; m.dx = Math.sign(b || 1) * fz; m.dz = -Math.sign(b || 1) * fx; } if (m.u) m.u.mor -= dt * 0.0018; }
        if (Math.hypot(m.x - e.x - fx * 0.6, m.z - e.z - fz * 0.6) < 1.55 || d < 1.25) { ahead++; if (e.v > 1.6) { m.vx += fx * e.v; m.vz += fz * e.v; ev("bowl", m.x, m.z, 9); if (m.h) horseHit(m.h, 90); else hurt(m, null, e.x, e.z, 1.1, 22 + e.v * 7, "crush"); if (alive(m) && fights(m) && m !== B.you) knock(m, fx * e.v * 0.9 + b * 0.8 * fz, fz * e.v * 0.9 - b * 0.8 * fx); if (m.u) m.u.ord = Math.max(0, m.u.ord - 0.016); } else if (!e.act && m.s !== e.s) { e.act = { id: R() < 0.6 ? "swat" : "gore", t: 0, T: 1.1, hit: 0 }; } }
      }
      if (e.act && (e.act.id === "swat" || e.act.id === "gore") && !e.act.hit && e.act.t > 0.5) { e.act.hit = 1; for (const m of around(hx + fx, hz + fz, 1.9)) if (m.s !== e.s && fights(m)) { hurt(m, null, e.x, e.z, 1.2, 64, "crush"); if (alive(m) && fights(m) && !m.h && m !== B.you) knock(m, (m.x - e.x) * 1.4, (m.z - e.z) * 1.4); } }
      // spears in its flank as it stands
      for (const m of around(e.x, e.z, 3.0)) if (m.s !== e.s && m.act && m.act.at && m.act.done === 1) { m.act.done = 2; e.hp -= 15; e.fear += 0.05; ev("hide", e.x, e.z); }
      if (e.crew > 1 && e.jav > 0) { e.cast -= dt; if (e.cast <= 0) { e.cast = rr(2.6, 5); let best = null, bd = 26; for (const m of around(e.x, e.z, 22)) if (m.s !== e.s && fights(m)) { const d = Math.hypot(m.x - e.x, m.z - e.z); if (d > 4 && d < bd) { bd = d; best = m; } } if (best) { e.jav--; loose({ x: e.x, z: e.z, y: e.y, s: e.s, fat: 0, skill: 0.5, k: "ele" }, best.x, best.z, 1.1, 17, 1.6, 3.4); } } }
      void foe; void ahead;
    }

    // ============================================================ orders
    /* A SHOUT GOES AS FAR AS A SHOUT. Whoever commands says it; captains within
       ear do it and say it on; the horn carries it over the whole field, but a
       horn knows only three words (forward, stand, back). */
    const EAR = 34, HORN = { advance: 1, hold: 1, back: 1, charge: 1 };
    B.order = function (side, kind, who, from, data) {
      const c = { id: (B.callN = (B.callN || 0) + 1), s: side, k: kind, who: who || "all", data: data || null, from: [{ x: from.x, z: from.z, t: B.t + 0.55, m: from.m || null }], got: new Set(), t: B.t }; B.calls.push(c); return c;
    };
    const takes = (u, who) => who === "all" || (who === "horse") === !!u.K.horse;
    function stepCalls(dt) {
      for (let q = B.calls.length - 1; q >= 0; q--) {
        const c = B.calls[q]; if (B.t - c.t > 12) { B.calls.splice(q, 1); continue; }
        const SD = B.sides[c.s], hm = SD.horn;
        for (const u of units) {
          if (u.s !== c.s || c.got.has(u.i) || !u.men.length || !takes(u, c.who) && !u.cap) continue;
          const ear = u.cap || u.men[0]; let hit = null;
          for (const f of c.from) { if (B.t < f.t) continue; const d = Math.hypot(ear.x - f.x, ear.z - f.z), r = f.horn ? 999 : EAR * (u.contact > 3 ? 0.72 : 1); if (d < r) { hit = f; break; } }
          if (!hit) continue;
          c.got.add(u.i); const lag = 0.35 + R() * 0.5 + (u.cap ? 0 : 1.8 + R() * 1.6);          // without a captain it is men asking one another
          u.heard.push({ at: B.t + lag, c });
        }
        if (c.who !== "foot") for (const e of B.eles) if (e.s === c.s && e.st === "wait" && !(c.ele && c.ele.has(e.i))) for (const f of c.from) if (B.t >= f.t && (f.horn || Math.hypot(e.x - f.x, e.z - f.z) < EAR)) { (c.ele || (c.ele = new Set())).add(e.i); e.go = c.k === "advance" || c.k === "charge" || c.k === "flank" ? 1 : c.k === "hold" ? 0 : e.go; break; }
        if (hm && !c.horn && HORN[c.k] && fights(hm) && B.t > c.t + 0.6 && Math.hypot(hm.x - c.from[0].x, hm.z - c.from[0].z) < 16) { c.horn = 1; hm.blow = 1.8; c.from.push({ x: hm.x, z: hm.z, t: B.t + 0.8, horn: 1 }); ev("horn", hm.x, hm.z, c.k); }
      }
      for (const u of units) for (let i = u.heard.length - 1; i >= 0; i--) {
        const q = u.heard[i]; if (B.t < q.at) continue; u.heard.splice(i, 1); if (u.rout) continue;
        const c = q.c, mine = takes(u, c.who); if (mine) take(u, c.k, c.data);          // (what is not meant for his own men he only passes on)
        if (u.cap && fights(u.cap)) { c.from.push({ x: u.cap.x, z: u.cap.z, t: B.t + 0.35, m: u.cap }); if (!u.cap.act && !u.cap.h && !u.cap.lad && !u.cap.haul && !u.contact) act(u.cap, "aOrder"); ev("relay", u.cap.x, u.cap.z, u.cap.i, c.k); }
      }
      void dt;
    }
    function take(u, k, data) {
      u.order = { k, data, t: B.t }; u.stage = 0; if (k === "charge") { u.rush = 0; } if (k === "back") { const f = data && data.far || 26; u.order.x = u.x - Math.sin(u.yaw) * f; u.order.z = u.z - Math.cos(u.yaw) * f; u.order.yaw = u.yaw; }
      if (k === "follow" && data) { const dx = u.x - data.x, dz = u.z - data.z, fx = Math.sin(data.yaw), fz = Math.cos(data.yaw); u.order.a = cl(dx * fz - dz * fx, -30, 30); u.order.b = u.K.loose ? 6 : u.reserve ? -11 : -3.5; }
      if (u.K.horse) { u.mode = "form"; u.balked = 0; }
      for (const m of u.men) if (m.st === "chase" && k !== "charge") m.st = "form";
    }
    B.take = take;

    // ============================================================ what a body of men does
    function nearestFoe(u, horse) {
      let best = null, bd = 1e9;
      for (const q of units) { if (q.s === u.s || !q.men.length || q.rout && !horse || !horse && q.K.horse && q.men.length < 3) continue; const d = Math.hypot(q.x - u.x, q.z - u.z) + (q.K.horse && !horse ? 30 : 0) + (q.K.loose && !horse ? 16 : 0) + Math.abs(q.x - u.x) * 0.5; if (d < bd) { bd = d; best = q; } }
      return best;
    }
    /* THE SECOND LINE walks behind the first and watches it. It goes in where
       the first one bends, or is gone; not before. -> where it waits, or null */
    const WT = { x: 0, z: 0, yaw: 0 };
    function second(u) {
      const L = B.sides[u.s].line; let ref = null, rd = 1e9, need = false;
      for (const q of L) { if (!q.men.length || q.rout) { need = true; continue; } if (q.mor < 0.44 || q.contact > 2 && q.push < -0.18) need = true; const d = Math.abs(q.x - u.x) + Math.abs(q.z - u.z) * 0.2; if (d < rd) { rd = d; ref = q; } }
      if (need || !ref) { u.sent = 1; ev("reserve", u.x, u.z, u.i); return null; }
      const fx = Math.sin(ref.yaw), fz = Math.cos(ref.yaw); if (u.lat == null) u.lat = cl((u.x - ref.x) * fz - (u.z - ref.z) * fx, -14, 14);
      WT.x = ref.x + fz * u.lat - fx * 12; WT.z = ref.z - fx * u.lat - fz * 12; WT.yaw = ref.yaw; return WT;
    }
    function raise(u, dt) {                              // the standard lies there: somebody takes it up
      if (u.std) { u.std.t += dt; if (u.std.t > 1.1 && !u.rout) { let q = null, bd = 2.6; for (const m of u.men) if (fights(m) && !m.cap && !m.bear && !m.act && !m.lad && !m.haul) { const d = Math.hypot(m.x - u.std.x, m.z - u.std.z); if (d < bd) { bd = d; q = m; } } if (q) { q.bear = "standard"; u.std = null; u.mor += 0.05; ev("raised", q.x, q.z, u.i); } } }
    }
    function stepFoot(u, dt) {
      const K = u.K, O = u.order; let n = 0, lag = 0, con = 0, F = 0, Q = 0, cx = 0, cz = 0, run = 0;
      for (const m of u.men) {
        if (m.st !== "form") continue; n++; const p = slot(u, m), d = Math.hypot(p.x - m.x, p.z - m.z); lag += Math.min(6, d); cx += m.x; cz += m.z; run += m.sp;
        const f = m.foe; if (f && fights(f)) { const D = Math.hypot(f.x - m.x, f.z - m.z); if (D < K.reach + 0.9) { con++; if (m.row === 0 || D < 1.8) { let deep = 0; for (const q of u.men) if (q.col === m.col && q.row > m.row) deep++; const w = (k, q, U, b) => (1 + 0.32 * Math.min(4, b)) * (1 - 0.6 * q.fat) * (0.55 + 0.6 * (U ? U.mor : 0.5)) * (0.65 + 0.45 * (U ? U.ord : 0.4)) * (U && U.rush > 0 ? k.first : 1); F += w(K, m, u, deep); let fd = 0; if (f.u && f.u.K.foot) for (const q of f.u.men) if (q.col === f.col && q.row > f.row) fd++; Q += w(f.K, f, f.u, fd) * (Math.abs(wrap(f.yaw - m.yaw - PI)) > 1.2 ? 0.45 : 1); } } }
      }
      u.lag = n ? lag / n : 0; u.contact = con; u.live = n; u.cx = n ? cx / n : u.x; u.cz = n ? cz / n : u.z;
      const wantP = con && F + Q > 0 ? cl((F - Q) / (F + Q) * 1.5, -0.6, 0.42) : 0; u.push += (wantP - u.push) * Math.min(1, 1.2 * dt);
      if (u.rush > 0) u.rush -= dt * (con ? 0.10 : 0.02);
      // where to
      const r = field.rough(u.x, u.z), fx = Math.sin(u.yaw), fz = Math.cos(u.yaw); let gx = u.x, gz = u.z, gy = u.yaw, sp = 0, T = null; u.run = false;
      const k = O.k, wait = u.reserve && !u.sent && (k === "advance" || k === "charge") ? second(u) : null;
      if (wait) { gx = wait.x; gz = wait.z; gy = wait.yaw; const d = Math.hypot(gx - u.x, gz - u.z); sp = d > 1.2 ? Math.min(K.pace * 1.25, d) : 0; }
      else if (k === "advance" || k === "charge" || k === "flank") {
        T = u.tgt = (u.tgt && u.tgt.men.length && !u.tgt.rout && B.t - (u.tgtT || 0) < 4) ? u.tgt : ((u.tgtT = B.t), nearestFoe(u, false));
        if (T) {
          let tx = T.cx != null ? T.cx : T.x, tz = T.cz != null ? T.cz : T.z; const ddx = tx - u.x, ddz = tz - u.z, d = Math.hypot(ddx, ddz) || 1;
          if (k === "flank" && !u.stage) {             // wide of him, then round
            const side = u.side || (u.side = (u.x - tx) * Math.cos(T.yaw) - (u.z - tz) * Math.sin(T.yaw) > 0 ? 1 : -1), ox = Math.cos(T.yaw) * side, oz = -Math.sin(T.yaw) * side, w = T.files * T.K.dx / 2 + 6 + u.files * K.dx * 0.25; tx += ox * w; tz += oz * w; if (Math.hypot(tx - u.x, tz - u.z) < 5) u.stage = 1; gy = Math.atan2(tx - u.x, tz - u.z); gx = tx; gz = tz; sp = K.pace * 1.25;
          } else {
            const w = Math.abs(ddx * fz - ddz * fx) < (T.files * T.K.dx + u.files * K.dx) * 0.4 && Math.abs(wrap(T.yaw - u.yaw - PI)) < 0.5;        // fronts that overlap go straight at one another, they do not all swing onto the middle man
            gy = w ? T.yaw + PI : Math.atan2(ddx, ddz); const a = w ? ddx * fx + ddz * fz : d; gx = w ? u.x + fx * a : tx; gz = w ? u.z + fz * a : tz; sp = a > 0.6 ? K.pace : 0;
            if (k === "charge" && a < 30 && !K.slow || u.warcry && a < 30) { u.run = true; sp = K.run * 0.86; if (!u.cry && a < 27) { u.cry = 1; u.rush = 1; ev("warcry", u.x, u.z, u.i); } }
          }
        }
      } else if (k === "back") { gx = O.x; gz = O.z; gy = O.yaw; sp = 0.95; if (Math.hypot(gx - u.x, gz - u.z) < 1) take(u, "hold"); }
      else if (k === "follow" && O.data) { const p = O.data, sx = Math.sin(p.yaw), sz = Math.cos(p.yaw); gx = p.x + sz * O.a + sx * O.b; gz = p.z - sx * O.a + sz * O.b; gy = p.yaw; const d = Math.hypot(gx - u.x, gz - u.z); sp = d > 9 ? K.run * 0.8 : d > 1.2 ? K.pace * 1.15 : 0; u.run = d > 9; }
      if (k === "hold" && !con) { let b = null, bd = 34; for (const q of units) if (q.s !== u.s && !q.rout && q.men.length) { const d = Math.hypot((q.cx || q.x) - u.x, (q.cz || q.z) - u.z); if (d < bd) { bd = d; b = q; } } if (b) gy = Math.atan2((b.cx || b.x) - u.x, (b.cz || b.z) - u.z); }
      const wide = Math.max(2, u.files * K.dx / 2), tr = (u.run ? 1.7 : 1.25) * (K.slow || 1) / wide;
      if (con > 1 && u.live) {                           // locked: the line goes where the weight goes
        if (Math.abs(wrap(gy - u.yaw)) < 0.9 || !T) u.yaw = turn(u.yaw, gy, tr * 0.35 * dt);
        const back = k === "back" ? -0.55 : k === "hold" ? Math.min(0.05, u.push) : u.push; u.x += fx * back * dt; u.z += fz * back * dt; u.ord += ((0.80 - 0.25 * r - (u.push < -0.2 ? 0.25 : 0)) - u.ord) * 0.16 * dt * 3; if (u.push < -0.15) u.mor -= dt * 0.010; else if (u.push > 0.12) u.mor = Math.min(1, u.mor + dt * 0.006);
      } else {
        const dx = gx - u.x, dz = gz - u.z, d = Math.hypot(dx, dz), slack = cl(1.55 - u.lag * 0.62, 0.06, 1); u.yaw = turn(u.yaw, gy, tr * dt * (0.4 + 0.6 * slack)); const v = sp > 0 && d > 0.3 ? sp * (1 - 0.45 * r) * slack : 0;
        if (v > 0) { const s = Math.min(d, v * dt); u.x += dx / d * s; u.z += dz / d * s; }
        const goal = v < 0.1 ? 1 : (u.run ? 0.55 : 0.93) - 0.62 * r - 0.08 * Math.min(2, Math.abs(wrap(gy - u.yaw)) * wide * 0.3); u.ord += (goal - u.ord) * dt * (goal < u.ord ? 0.55 : u.cap ? 0.42 : 0.20); u.v = v;
        if (u.run && r > 0.5 && !u.trip) u.trip = 1;
      }
      u.ord = cl(u.ord, 0, 1);
      // THE VOLLEY: rank by rank, at the distance it goes through a board
      if (K.jav && !K.loose) {
        u.volT -= dt; if (u.volT <= 0 && (k !== "back")) {
          u.volT = 0.4; let b = null, bd = 21; for (const q of units) if (q.s !== u.s && q.men.length) { const d = Math.hypot((q.cx || q.x) - u.cx, (q.cz || q.z) - u.cz) - q.K.ranks * 0.5; if (d < bd && Math.abs(wrap(Math.atan2((q.cx || q.x) - u.cx, (q.cz || q.z) - u.cz) - u.yaw)) < 0.7) { bd = d; b = q; } }
          let beast = null; for (const e of B.eles) if (e.s !== u.s && e.st !== "dead" && e.st !== "gone" && Math.hypot(e.x - u.cx, e.z - u.cz) < 19) beast = e;
          if (beast && !con) { for (const m of u.men) if (m.st === "form" && m.jav > 0 && !m.act && R() < 0.5) { m.castAt = B.t + m.row * 0.35 + R() * 0.5; m.castU = null; m.castB = beast; } u.volT = 2.2; }
          else if (b && !con) { let any = false; for (const m of u.men) if (m.st === "form" && m.jav > 0 && !m.act) { any = true; m.castAt = B.t + m.row * 0.55 + R() * 0.45; m.castU = b; } if (any) { u.volT = 3.4; ev("ready", u.x, u.z, u.i); for (const q of around(b.cx || b.x, b.cz || b.z, 12)) if (q.s !== u.s && q.shield && R() < 0.8) q.warnAt = B.t + 0.75 + R() * 0.5; } }
        }
      }
      // a breath for it, and the tired man goes back through the files
      raise(u, dt);
      u.think -= dt; if (u.think <= 0) {
        u.think = 0.5;
        if (con) for (const m of u.men) { if (m.row !== 0 || m.fat < 0.60 || m.act || m.st !== "form") continue; let b = null; for (const q of u.men) if (q.col === m.col && q.row === 1 && !q.act && q.st === "form") b = q; if (b && b.fat < m.fat - 0.22 && !b.bear) { b.row = 0; m.row = 1; b.pass = m.pass = 1.15; b.ps = 1; m.ps = -1; if (m.cap) { /* he does not go back: he only stands behind for a breath */ } ev("relief", m.x, m.z); } }
        if (!con && u.v < 0.2) for (const m of u.men) if (m.row > 0 && m.fat < 0.3) { /* rested men find the front on their own */ const f = u.men.find((q) => q.col === m.col && q.row === m.row - 1); if (f && f.fat > m.fat + 0.35 && !f.cap) { const t = f.row; f.row = m.row; m.row = t; f.pass = m.pass = 1; f.ps = -1; m.ps = 1; } }
      }
    }
    function stepRiders(u, dt) {                          // cavalry
      const K = u.K; let n = 0, cx = 0, cz = 0, yx = 0, yz = 0; for (const m of u.men) if (m.h) { n++; cx += m.x; cz += m.z; yx += Math.sin(m.h.yaw); yz += Math.cos(m.h.yaw); }
      u.live = n; if (!n) return; u.cx = cx / n; u.cz = cz / n; u.modeT += dt; u.contact = 0; u.ord = 0.7;
      const O = u.order.k; let T = u.tgt;
      if (u.mode === "form") {                             // to their places, the horses fidgeting
        let gx = u.x0, gz = u.z0, y = B.sides[u.s].sgn > 0 ? 0 : PI; if (O === "back") { gx = u.order.x; gz = u.order.z; } else if (O === "hold" || O === "follow") { gx = u.x; gz = u.z; if (O === "follow" && u.order.data) { const p = u.order.data; gx = p.x + Math.cos(p.yaw) * u.order.a; gz = p.z - Math.sin(p.yaw) * u.order.a; y = p.yaw; } }
        u.x = gx; u.z = gz; u.yaw = y; for (const m of u.men) if (m.h) { const p = slot(u, m), d = Math.hypot(p.x - m.h.x, p.z - m.h.z); m.h.wantYaw = d > 2.2 ? Math.atan2(p.x - m.h.x, p.z - m.h.z) : y; m.h.wantV = d > 14 ? 8 : d > 5 ? 4 : d > 2.2 ? 1.7 : 0; }
        if (O === "advance" || O === "charge" || O === "flank") { T = u.tgt = prey(u, O); if (T) { u.mode = "go"; u.modeT = 0; const s = u.wing || (u.x > T.x ? 1 : -1); u.wide = s; u.way = 0; } }
        return;
      }
      if (!T || !T.men.length) { u.tgt = null; u.mode = "form"; u.x = u.cx; u.z = u.cz; u.x0 = u.cx; u.z0 = u.cz; return; }
      const tx = T.cx != null ? T.cx : T.x, tz = T.cz != null ? T.cz : T.z, d = Math.hypot(tx - u.cx, tz - u.cz);
      if (u.mode === "go") {
        // straight at horses, skirmishers and men who run; round the end of a line that stands
        const straight = T.K.horse || T.K.loose || T.rout || O === "charge"; let gx = tx, gz = tz, v = d > 40 ? 7 : 11.5;
        if (!straight && !u.way) { const w = T.files * T.K.dx / 2 + 15; gx = tx + Math.cos(T.yaw) * w * u.wide * (T.s ? -1 : 1) * (T.yaw > 1 ? -1 : 1); gz = tz - Math.cos(T.yaw) * 9; gx = tx + u.wide * w; if (Math.hypot(gx - u.cx, gz - u.cz) < 9 || u.modeT > 16) { u.way = 1; } v = 8.5; }
        if (K.jav && K.w === "javelin" && u.men.some((m) => m.jav > 0)) { if (d < 19 || u.modeT > 14) { u.mode = "wheel"; u.modeT = 0; u.out = u.cx > tx ? 1 : -1; } }
        for (const m of u.men) if (m.h) { const p = m.h, jx = m.jx * 5 + (m.col - u.files / 2) * 1.7; let ax = gx, az = gz; if (d > 22 || !straight && !u.way) { ax += jx * Math.cos(Math.atan2(gx - u.cx, gz - u.cz)); az -= jx * Math.sin(Math.atan2(gx - u.cx, gz - u.cz)); } else if (m.foe && alive(m.foe)) { ax = m.foe.x; az = m.foe.z; } else { ax += jx; } p.wantYaw = Math.atan2(ax - p.x, az - p.z); p.wantV = v; }
        if (d < 7 && !(K.w === "javelin" && u.men.some((m) => m.jav > 0))) { u.mode = "melee"; u.modeT = 0; } if (u.balked && B.t - u.balked > 1.4) { u.mode = "wheel"; u.modeT = 0; u.balked = 0; u.out = u.cx > tx ? 1 : -1; ev("wheel", u.cx, u.cz, u.i); }
      } else if (u.mode === "melee") {                     // in among them: each rider his own man
        for (const m of u.men) if (m.h) { const f = m.foe; if (f && alive(f)) { const e = Math.hypot(f.x - m.x, f.z - m.z); m.h.wantYaw = Math.atan2(f.x - m.h.x, f.z - m.h.z); m.h.wantV = e > 3.4 ? 6 : e > 1.7 ? 2.2 : 0.5; } else { m.h.wantYaw = Math.atan2(tx - m.h.x, tz - m.h.z); m.h.wantV = 5; } }
        if (u.modeT > (T.rout ? 26 : T.K.horse ? 14 : 6.5)) { u.mode = "wheel"; u.modeT = 0; u.out = u.cx > tx ? 1 : -1; }
      } else {                                            // out, round, and again
        const hx = tx + u.out * 40, hz = tz + B.sides[u.s].home * 26; for (const m of u.men) if (m.h) { m.h.wantYaw = Math.atan2(hx + m.jx * 5 - m.h.x, hz + m.jz * 5 - m.h.z); m.h.wantV = Math.hypot(hx - m.h.x, hz - m.h.z) > 8 ? 9 : 2; }
        if (u.modeT > (K.w === "javelin" ? 5.5 : 7.5) || Math.hypot(hx - u.cx, hz - u.cz) < 8) { u.modeT = 0; u.balked = 0; u.x = u.cx; u.z = u.cz; if (O === "hold" || O === "back") u.mode = "form"; else { u.tgt = prey(u, u.balk > 2 ? "flank" : O); u.mode = u.tgt ? "go" : "form"; u.way = 0; if (u.balk > 1) u.wide = u.out; } }
      }
    }
    function prey(u, O) {
      let best = null, bs = -1e9; for (const q of units) { if (q.s === u.s || !q.men.length) continue; const d = Math.hypot((q.cx || q.x) - (u.cx || u.x), (q.cz || q.z) - (u.cz || u.z)); let s = -d * 0.05; if (q.rout) s += 3.2; else if (q.K.horse) s += 2.6; else if (q.K.loose) s += 2.2; else if (q.contact > 2) s += 1.6 + (q.ord < 0.6 ? 0.8 : 0); else s += O === "charge" ? 1 : -0.6 - (q.K.w === "pike" ? 1.4 : 0); if (s > bs) { bs = s; best = q; } }
      return best;
    }
    /* SKIRMISHERS hold their distance: near enough to throw, far enough to run. */
    function stepLoose(u, dt) {
      const K = u.K; let n = 0, cx = 0, cz = 0, jav = 0; for (const m of u.men) if (m.st === "form") { n++; cx += m.x; cz += m.z; jav += m.jav; } u.live = n; if (!n) return; u.cx = cx / n; u.cz = cz / n; u.contact = 0; u.ord = 0.6;
      const O = u.order.k; let b = null, bd = 1e9; for (const q of units) if (q.s !== u.s && q.men.length && !q.rout) { const d = Math.hypot((q.cx || q.x) - u.cx, (q.cz || q.z) - u.cz); if (d < bd) { bd = d; b = q; } }
      const SD = B.sides[u.s]; let gx = u.x, gz = u.z, sp = 0;
      if (O === "back") { gx = u.order.x; gz = u.order.z; sp = K.run * 0.7; }
      else if (O === "follow" && u.order.data) { const p = u.order.data; gx = p.x + Math.cos(p.yaw) * u.order.a + Math.sin(p.yaw) * u.order.b; gz = p.z - Math.sin(p.yaw) * u.order.a + Math.cos(p.yaw) * u.order.b; sp = K.pace * 1.6; u.yaw = turn(u.yaw, p.yaw, 2 * dt); }
      else if (b && jav > 0 && O !== "hold") { const bx = b.cx || b.x, bz = b.cz || b.z, dx = u.cx - bx, dz = u.cz - bz, want = 17, near = b.K.horse || b.run ? 24 : 12; if (bd > want + 3) { gx = bx + dx / bd * want; gz = bz + dz / bd * want; sp = bd > 34 ? K.pace * 1.2 : K.pace; } else if (bd < near) { gx = u.x + dx / bd * 14; gz = u.z + dz / bd * 14; sp = K.run * 0.86; } u.yaw = turn(u.yaw, Math.atan2(-dx, -dz), 2 * dt); }
      else if (b && jav <= 0) { gx = u.x0; gz = SD.home * 58; sp = K.pace * 1.4; }                         // empty hands: back through the gaps
      const dx = gx - u.x, dz = gz - u.z, d = Math.hypot(dx, dz); if (d > 0.5 && sp) { const s = Math.min(d, sp * dt); u.x += dx / d * s; u.z += dz / d * s; } u.run = sp > 3; u.retire = b && bd < 12;
      for (const m of u.men) { if (m.st !== "form" || m.act || m.jav <= 0) continue; m.cool -= dt * 0.55; if (m.cool <= 0 && b) { let t = null, td = 24; for (const e of B.eles) if (e.s !== u.s && e.st !== "dead" && e.st !== "gone" && Math.hypot(e.x - m.x, e.z - m.z) < 20) t = e; if (!t) for (const q of b.men) { const e = Math.hypot(q.x - m.x, q.z - m.z); if (e < td) { td = e; t = q; } } if (t && (td > 5 || t.big)) { m.cool = rr(2.2, 4.2); m.foe = null; m.want = t; act(m, "aCast", { foe: t }); if (t.shield && R() < 0.5) t.warnAt = B.t + 0.8; } else m.cool = 0.5; } }
    }

    // ============================================================ heart
    // men who ran stop, look at one another, and stand in some kind of line again
    function turnRound(u, x, z, by) {
      const SD = B.sides[u.s], back = u.men.filter((m) => m.st === "rout"); if (!back.length) return;
      u.rally--; u.rout = 0; u.first = null; u.saw = 0; u.turned = 0; u.mor = 0.46; u.ord = 0.2; u.x = x; u.z = z; u.yaw = SD.sgn > 0 ? 0 : PI; u.files = Math.max(3, Math.ceil(back.length / 3)); u.push = 0; let i = 0;
      for (const m of u.men) { if (m.st === "rout") { m.st = SG ? SG.wake(m) : "form"; m.caught = 0; m.nerve = 0.12 + R() * 0.2; } m.row = (i / u.files) | 0; m.col = i % u.files; i++; }
      if (u.K.horse) { u.mode = "form"; u.x0 = x; u.z0 = z; } take(u, "hold"); ev("rally", x, z, u.i, by.i);
    }
    /* YOU, IN THEIR WAY WITH YOUR ARMS OUT. Men who run past somebody they
       know, with nobody at their backs, may stop. -> how many bodies of men did */
    B.halt = function (m) {
      if (B.phase !== "fight") return 0; let foe = 0, n = 0; const c = new Map(); for (const q of around(m.x, m.z, 13)) { if (q.s !== m.s) { if (fights(q) && Math.hypot(q.x - m.x, q.z - m.z) < 9) foe++; } else if (q.st === "rout" && q.u) c.set(q.u, (c.get(q.u) || 0) + 1); }
      if (foe > 2) return 0; for (const [u, k] of c) if (k >= 3 && u.rally > 0) { if (u.rout) turnRound(u, m.x + Math.sin(m.yaw) * 2, m.z + Math.cos(m.yaw) * 2, m); else { for (const q of u.men) if (q.st === "rout" && Math.hypot(q.x - m.x, q.z - m.z) < 13) { q.st = SG ? SG.wake(q) : "form"; q.nerve *= 0.6; } u.mor = Math.min(1, u.mor + 0.12); } n++; }
      return n;
    };
    function stepHeart(u, dt) {
      if (!u.men.length) return; const SD = B.sides[u.s];
      if (u.rout) {
        u.routT += dt;
        // his captain, and air: some of them turn round
        if (u.rally > 0 && u.cap && u.routT > 7 && alive(u.cap) && B.phase === "fight") { let c = 0; for (const q of around(u.cap.x, u.cap.z, 22)) if (q.s !== u.s && fights(q)) c++; const left = u.men.filter((m) => m.st === "rout").length; if (!c && left >= 5) turnRound(u, u.cap.x, u.cap.z, u.cap); }
        return;
      }
      let flank = 0, runs = 0; for (const m of u.men) { if (m.st === "rout") runs++; const f = m.foe; if (f && fights(f) && m.st === "form") { const a = Math.abs(wrap(Math.atan2(f.x - m.x, f.z - m.z) - u.yaw)); if (a > 1.5) flank++; } }
      let away = 0; for (const q of units) if (q !== u && q.s === u.s && q.rout && !q.K.loose && q.routT < 9 && Math.hypot((q.cx || q.x) - (u.cx || u.x), (q.cz || q.z) - (u.cz || u.z)) < 34) away++;
      if (away) { u.mor -= dt * 0.009 * away; if (away >= 1 && !u.saw) { u.saw = 1; u.mor -= 0.05; } }
      if (flank > 1) { u.mor -= dt * 0.022 * Math.min(3, flank / 2); if (!u.turned && flank > 2) { u.turned = 1; ev("flanked", u.x, u.z, u.i); } }
      if (u.cap && u.mor < u.K.heart + SD.heart) u.mor += dt * 0.008;
      const y = B.you; if (y && y.s === u.s && fights(y) && Math.hypot(y.x - (u.cx || u.x), y.z - (u.cz || u.z)) < 15) u.mor = Math.min(1, u.mor + dt * 0.012);
      if (u.k === "warband" && u.rush <= 0 && u.contact > 2) u.mor -= dt * 0.004;
      u.mor -= dt * 0.08 * (runs / Math.max(4, u.n0));
      // IT STARTS WITH SOMEBODY: not the man who is fighting, the one behind him who watches
      for (const m of u.men) { if (m.st !== "form" && m.st !== "chase" && m.st !== "siege" || m.cap) continue; const e = m.row === 0 && m.foe ? -0.10 : m.row >= 2 ? 0.05 : 0, hurtK = (100 - m.hp) * 0.0012; if (u.mor + 0.02 < m.nerve + e + hurtK && R() < dt * 0.55) { flee(m); if (!u.first) { u.first = m; ev("first", m.x, m.z, m.i); } } }
      if (runs > u.men.length * 0.5 && u.men.length > 1 || u.mor < 0.06 || u.men.length <= Math.max(1, u.n0 * 0.16)) { u.rout = 1; u.routT = 0; ev("rout", u.cx || u.x, u.cz || u.z, u.i); for (const q of units) if (q.s !== u.s && Math.hypot((q.cx || q.x) - (u.cx || u.x), (q.cz || q.z) - (u.cz || u.z)) < 30) q.mor = Math.min(1, q.mor + 0.10); }
    }
    function flee(m) { if (m === B.you || !fights(m)) return; layDown(m); if (m.lad && m.hi >= 0) { m.down = 1; return; } if (m.lad) SG.off(m); m.haul = null; m.pose = null; if (m.h) { m.st = "rout"; m.t = 0; return; } m.st = "rout"; m.t = 0; m.foe = null; m.dropIn = rr(0.2, 2.2); m.act = null; if (m.u) for (const q of m.u.men) if (q !== m && Math.hypot(q.x - m.x, q.z - m.z) < 3.2) q.nerve = Math.min(0.6, q.nerve + 0.018); }

    // ============================================================ a man
    function seek(m, r) {
      let best = null, bs = 1e9; const y = m.yaw;
      for (const q of around(m.x, m.z, r)) { if (q.s === m.s || !alive(q) || q.st === "down" || q.st === "yield" || q.st === "stun" || q.st === "led" || SG && !SG.meets(m, q)) continue; const d = Math.hypot(q.x - m.x, q.z - m.z), a = Math.abs(wrap(Math.atan2(q.x - m.x, q.z - m.z) - y)); let s = d + a * (m.h ? 1.6 : 0.9); if (m.foe === q) s -= 0.5; if (q.cap && m.cap) s -= 3; if (s < bs) { bs = s; best = q; } }
      return best;
    }
    function stepMan(m, dt) {
      m.t += dt; if (m.act && (m !== B.you || m.st !== "you")) { const A = m.act; A.t += dt; if (A.at && !A.done && A.t >= A.T * A.at) { A.done = 1; if (A.id === "aCast" || A.id === "aRideCast") castNow(m); else if (A.id === "aHeave") SG.heave(m); else if (A.id !== "aOrder") land(m); } if (A.t >= A.T && m.st !== "dead" && m.st !== "down") m.act = null; }
      if (m.warnAt && B.t > m.warnAt) { m.warnAt = 0; m.warn = 0.9; } if (m.warn > 0) m.warn -= dt;
      if (m.hot > 0) m.hot -= dt * 0.4;
      if (m.st === "gone") return;
      if (m.st === "dead" || m.st === "down" || m.st === "stun") {
        const g = Math.exp(-(m.air || m.act && m.act.t < 0.6 ? 0.7 : 5) * dt), x0 = m.x, z0 = m.z; m.vx *= g; m.vz *= g; m.x += m.vx * dt; m.z += m.vz * dt; if (wall) wall.keep(m, x0, z0); if (m.air) SG.drop(m, dt); else m.y = floor(m);
        if (m.st === "stun" && m.t > ACT.thrownBack.T + 0.5 + (1 - m.hp / 100) * 1.4) { if (!m.act && !m.rising) { m.rising = 1; act(m, "rise" + (m.face || "Back")); } else if (m.rising && !m.act) { m.rising = 0; if (!m.w) m.w = "sword"; const q = m.mine; if (q && !q.gone && !m.shield && Math.hypot(q.x - m.x, q.z - m.z) < 3.2) { q.gone = 1; m.shield = q.k; m.sj = q.sj; m.mine = null; } m.st = SG ? (m.u && m.u.rout ? "rout" : SG.wake(m)) : m.K.horse ? "lone" : m.u && !m.u.rout && m.was === "form" ? "form" : m.was === "chase" ? "chase" : m.was === "rout" || m.u && m.u.rout ? "rout" : "lone"; } }
        if (m.st === "down" && m.t > 2.2) {               // he drags himself off, toward his own
          if (m.drag) return; const foeNear = m.t % 1 < dt ? around(m.x, m.z, 4).some((q) => q.s !== m.s && fights(q)) : m.fn; m.fn = foeNear; m.crawl = !foeNear && !m.top && m.hp > -26 && m.t < 60 && B.phase !== "after" ? 1 : 0; if (m.crawl) { const a = Math.atan2(-m.x * 0.004, B.sides[m.s].home); m.yaw = turn(m.yaw, a, 0.8 * dt); m.x += Math.sin(m.yaw) * 0.30 * dt; m.z += Math.cos(m.yaw) * 0.30 * dt; m.way += 0.30 * dt; }
        }
        return;
      }
      if (m.heavy > 0) { m.heavy -= dt; if (m.heavy <= 0 && m.shield && !(m.act && m.act.at)) { dropShield(m); if (m.u) m.u.mor -= 0.1 / m.u.n0; } }
      if (m === B.you) { if (m.air) SG.drop(m, dt); else if (!m.lad) m.y = floor(m); m.fat = Math.max(0, m.fat - dt * 0.05); if (m.blow > 0) m.blow -= dt; return; }
      if (m.blow > 0) m.blow -= dt;
      if (m.h) { ride(m, dt); return; }
      const u = m.u, K = m.K; let gx = m.x, gz = m.z, max = K.pace, face = m.yaw, look = 0;
      m.look -= dt; if (m.look <= 0) { m.look = 0.24 + R() * 0.14; m.foe = m.st === "rout" ? null : seek(m, m.st === "chase" || m.st === "lone" ? 13 : m.st === "siege" ? (m.s === SG.D ? 7 : 11) : m.st === "haul" ? 2.4 : K.reach + 2.4); }
      const f = m.foe && alive(m.foe) && m.foe.st !== "down" && m.foe.st !== "yield" ? m.foe : (m.foe = null), D = f ? Math.hypot(f.x - m.x, f.z - m.z) : 99;
      m.pass = Math.max(0, m.pass - dt);
      if (m.st === "form" && u) {
        const p = slot(u, m); gx = p.x; gz = p.z; max = u.run ? K.run : u.contact ? 1.5 : K.pace * 1.45; if (u.lag > 1.5) max *= 1.15; face = u.yaw;
        if (m.pass > 0) { const s = Math.sin(m.pass / 1.15 * PI) * 0.42 * m.ps; gx -= Math.cos(u.yaw) * s; gz += Math.sin(u.yaw) * s; }
        if (f && D < K.reach + 2.2 && (m.row <= (K.w === "sword" ? 0 : K.w === "pike" ? 2 : 1) || D < 1.9)) {
          // he closes to where his own weapon works. Before a hedge of pikes he stops where the points are
          let want = K.reach * 0.86; const pk = f.K.w === "pike" && f.u && f.u.ord > 0.45 && f.w === "pike" && Math.abs(wrap(Math.atan2(m.x - f.x, m.z - f.z) - f.yaw)) < 0.7; if (pk && K.w !== "pike") { want = m.warn > 0 || m.fat > 0.4 ? 3.3 : 2.5 - u.mor * 0.9; }
          if (m.row === 0 || K.w === "sword") { const ux = (m.x - f.x) / (D || 1), uz = (m.z - f.z) / (D || 1), ax = f.x + ux * want, az = f.z + uz * want, off = Math.hypot(ax - p.x, az - p.z), lim = m.cap && f.cap ? 5 : 2.3; const k = off > lim ? lim / off : 1; gx = p.x + (ax - p.x) * k; gz = p.z + (az - p.z) * k; max = u.rush > 0.5 && !u.met ? K.run : 1.7; if (D < K.reach && u.rush > 0.5) u.met = 1; }
          face = Math.atan2(f.x - m.x, f.z - m.z); look = 1;
        }
        if (m.castAt && B.t > m.castAt) { m.castAt = 0; if (m.castB) { if (!m.act && m.jav > 0 && m.castB.st !== "dead") act(m, "aCast", { foe: m.castB }); m.castB = null; } else if (!m.act && m.jav > 0 && m.castU && m.castU.men.length && !(f && D < 3)) { let t = null, td = 26; for (let i = 0; i < 5; i++) { const q = m.castU.men[(R() * m.castU.men.length) | 0]; const e = q ? Math.hypot(q.x - m.x, q.z - m.z) : 99; if (e < td) { td = e; t = q; } } if (t) act(m, "aCast", { foe: t }); } }
        if (f && f.st === "rout" && !SG && (u.order.k === "charge" || u.hunt) && u.men.length > 2) { m.st = "chase"; m.t = 0; }
        if (K.loose && f && D < 3.5 && !m.act) { gx = m.x + (m.x - f.x) * 3; gz = m.z + (m.z - f.z) * 3; max = K.run; look = 0; face = Math.atan2(gx - m.x, gz - m.z); if (D < 1.4) look = 1; }
        if (!u.contact && u.v < 0.1 && D > 6) max = K.pace * 1.2;
      } else if (m.st === "chase" || m.st === "lone") {
        if (m.st === "lone" && !u || m.st === "lone" && u && u.rout) { flee(m); return; }
        if (f) { gx = f.x; gz = f.z; max = K.run * (1 - 0.35 * m.fat); face = Math.atan2(f.x - m.x, f.z - m.z); look = D < 2.2 ? 1 : 0; if (D < K.reach * 0.8) { gx = m.x; gz = m.z; } if (m.st === "chase" && f.st !== "rout" && u) m.st = "form"; }
        else if (m.st === "chase" && m.t > 2) { let best = null, bd = 40; if (m.t % 0.6 < dt) for (const q of men) if (q.s !== m.s && q.st === "rout" && !q.h) { const e = Math.hypot(q.x - m.x, q.z - m.z); if (e < bd) { bd = e; best = q; } } if (best) m.foe = best; else if (m.t > 3 && B.phase === "fight") m.st = "form"; else { const s = B.sides[m.s].sgn; gx = m.x; gz = m.z + s * 6; max = K.pace; face = s > 0 ? 0 : PI; } if (m.fat > 0.8) m.st = "form"; }
        else if (m.st === "lone") { if (u && u.men.length && u.live) { gx = u.cx || u.x; gz = u.cz || u.z; max = K.horse ? 3 : K.run * 0.7; face = Math.atan2(gx - m.x, gz - m.z); } }
      } else if (m.st === "siege" || m.st === "haul" || m.st === "climb") {
        const q = m.st === "siege" ? SG.steer(m, f, D, dt) : m.st === "haul" ? SG.haul(m, f, D, dt) : SG.climb(m, dt); if (!q || q === "set") return;
        gx = q.x; gz = q.z; max = q.max; face = q.face; look = q.look;
      } else if (m.st === "rout") {
        m.dropIn -= dt; if (m.dropIn <= 0 && m.shield) dropShield(m); if (m.dropIn < -0.8 && m.w && m.w !== "sword") { dropArm(m); }
        const home = B.sides[m.s].home; let ax = m.x * 0.010, az = home; for (const q of around(m.x, m.z, 4.5)) if (q.s !== m.s && fights(q)) { const e = Math.hypot(m.x - q.x, m.z - q.z) || 1; ax += (m.x - q.x) / e * 1.2; az += (m.z - q.z) / e * 1.2; if (e < 2.1) m.caught = (m.caught || 0) + dt; }
        const l = Math.hypot(ax, az) || 1; gx = m.x + ax / l * 5; gz = m.z + az / l * 5; if (SG) { const q = SG.flee(m); if (m.st !== "rout") return; if (q) { gx = q.x; gz = q.z; } } max = 4.75 * (1 - 0.34 * m.fat) * (m.shield ? 0.88 : 1) * (m.hp < 60 ? 0.8 : 1); face = Math.atan2(gx - m.x, gz - m.z);
        // no breath, no friends, a blade behind him: he goes down on his knees
        if ((m.caught || 0) > 0.5 && m.nerve + m.fat * 0.3 > 0.36 && B.phase !== "after") { let mates = 0; for (const q of around(m.x, m.z, 5)) if (q.s === m.s && fights(q)) mates++; if (!mates) { yieldTo(m); return; } }
        if (Math.abs(m.z) > EDGE + 28 || Math.abs(m.x) > EDGE + 34) { m.st = "gone"; B.sides[m.s].fled++; if (m.u) leaveRanks(m); return; }
      } else if (m.st === "yield") { m.vx = m.vz = 0; m.sp = 0; m.y = floor(m); return; }
      else if (m.st === "seek") { duty(m, dt); return; }
      if (m.dodge > 0) { m.dodge -= dt; gx = m.x + m.dx * 4; gz = m.z + m.dz * 4; max = Math.max(max, 3.4); }
      // the blow
      m.cool -= dt;
      if (f && !m.act && m.cool <= 0 && m.w && D < reachOf(m) + 0.28 && m.warn <= 0 && Math.abs(wrap(face - m.yaw)) < 0.5 && !(m.pass > 0) && !(m.w === "javelin" && K.loose && D > 1.6)) { const room = f.cap && f.foe && f.foe.cap && f.foe !== m; if (!room) { const id = K.w === "sword" || m.w === "sword" ? (K.w === "sword" ? K.hit[(R() * K.hit.length) | 0] : "aThrust") : K.hit[0]; act(m, id, { foe: f, y: aimAt(m, f) }); m.fat = Math.min(1, m.fat + 0.042 / K.stam); m.cool = K.every * (0.7 + R() * 0.7) * (1 + m.fat * 0.9) * (m.cap ? 0.75 : 1); if (m.w === "javelin" && m.k === "legion") m.w = "sword"; } }
      // legs
      const slow = m.act && m.act.at ? 0.45 : m.act ? 0.6 : 1, r = field.rough(m.x, m.z), dx = gx - m.x, dz = gz - m.z, d = Math.hypot(dx, dz), v = d < 0.10 ? 0 : Math.min(max * slow * (1 - 0.4 * r) * (1 - 0.2 * m.fat), d * 2.6); const ax = d > 0 ? dx / d * v : 0, az = d > 0 ? dz / d * v : 0, k = Math.min(1, 7 * dt); m.vx += (ax - m.vx) * k; m.vz += (az - m.vz) * k;
      const x0 = m.x, z0 = m.z; for (const q of around(m.x, m.z, 0.72)) { if (q === m || q.st === "down" || q.lad || q.h && q.s !== m.s || SG && Math.abs(q.y - m.y) > 1.2) continue; const ex = m.x - q.x, ez = m.z - q.z, e = Math.hypot(ex, ez); if (e > 1e-3 && e < 0.72) { const w = (0.72 - e) * (q.s === m.s ? (m.pass > 0 ? 0.4 : 2.2) : 4.5) * dt; m.x += ex / e * w; m.z += ez / e * w; } }
      m.x += m.vx * dt; m.z += m.vz * dt; if (wall) wall.keep(m, x0, z0); m.y = floor(m); m.sp = Math.hypot(m.vx, m.vz); if (m.sp > 0.12) m.way += m.sp * dt * (m.vx * Math.sin(m.yaw) + m.vz * Math.cos(m.yaw) < -0.05 ? -1 : 1);
      if (!look && m.sp > 2.2 && m.st !== "form") face = Math.atan2(m.vx, m.vz); m.yaw = turn(m.yaw, face, (look ? 6 : 4) * dt);
      const climb = m.sp > 0.3 ? Math.max(0, (H(m.x + m.vx * 0.4, m.z + m.vz * 0.4) - m.y) / 0.4) : 0; m.fat = cl(m.fat + dt * (m.sp > 2.8 ? 0.021 : u && u.contact && m.row === 0 && f ? 0.008 : m.sp > 1 ? 0.001 : -0.030) / K.stam + dt * climb * 0.016, 0, 1);
    }
    function yieldTo(m) { m.st = "yield"; m.t = 0; m.act = null; dropArm(m); dropShield(m); m.vx = m.vz = 0; B.sides[m.s].taken++; if (m.u) leaveRanks(m); ev("yield", m.x, m.z, m.i); for (const q of around(m.x, m.z, 4)) if (q.foe === m) q.foe = null; }
    B.yieldTo = yieldTo;
    function ride(m, dt) {
      const h = m.h, K = m.K; m.x = h.x; m.z = h.z; m.y = h.y; m.yaw = h.yaw; m.vx = Math.sin(h.yaw) * h.v; m.vz = Math.cos(h.yaw) * h.v; m.sp = h.v; m.fat = Math.max(0, m.fat - dt * 0.02);
      if (m.st === "rout") { const s = B.sides[m.s].home; h.wantYaw = Math.atan2(h.x * 0.01, s); h.wantV = 11; if (Math.abs(m.z) > EDGE + 32) { m.st = "gone"; h.st = "gone"; h.rider = null; m.h = null; B.sides[m.s].fled++; leaveRanks(m); } return; }
      m.look -= dt; if (m.look <= 0) { m.look = 0.25; m.foe = seek(m, 11); } const f = m.foe; m.cool -= dt; if (!f || !alive(f) || m.act || m.cool > 0 || h.st === "shy" || h.st === "rear" || h.st === "fall") return;
      const D = Math.hypot(f.x - m.x, f.z - m.z), a = Math.abs(wrap(Math.atan2(f.x - m.x, f.z - m.z) - m.yaw));
      if (m.jav > 0 && D > 7 && D < 21 && a < 1.3) { act(m, "aRideCast", { foe: f }); m.cool = rr(1.6, 2.8); if (f.shield && R() < 0.5) f.warnAt = B.t + 0.6; return; }
      const lead = h.v * ACT.aRideStab.T * ACT.aRideStab.at; if (m.w && D - lead * Math.max(0, Math.cos(a)) < K.reach + 0.3 && a < 1.0) { act(m, m.w === "spear" ? "aRideStab" : "aRideCut", { foe: f, y: aimAt(m, f) }); m.cool = K.every * (0.7 + R() * 0.7); }
    }

    // ============================================================ afterward
    /* THE FIELD WHEN IT IS OVER. The ones who won shout, and then have nothing
       left: they sit down where they are. Some go and find the men who are
       lying there and calling; some stand over the ones on their knees, tie
       their hands and lead them in; somebody catches the horses. */
    function endFight() {
      B.phase = "after"; B.over = 0; const w = B.winner, SD = B.sides[w]; const st = men.find((m) => m.s === w && m.bear === "standard" && fights(m)) || men.find((m) => m.s === w && fights(m)); B.rallyAt = st ? { x: st.x, z: st.z } : { x: 0, z: SD.home * 20 };
      ev("won", B.rallyAt.x, B.rallyAt.z, w); const ok = men.filter((m) => m.s === w && fights(m) && m !== B.you && !m.h && !m.lad); for (const m of ok) if (m.haul) SG.release(m);
      for (const m of ok) { m.st = "seek"; m.duty = { k: "cheer", t: rr(3.2, 6.5) }; m.act = null; m.foe = null; m.t = 0; if (m.w === "javelin") m.jav = 0; }
      const free = ok.slice().sort((a, b) => a.fat - b.fat), take1 = (x, z) => { let b = null, bd = 1e9; for (const m of free) { const d = Math.hypot(m.x - x, m.z - z); if (d < bd && !m.cap && !m.bear) { bd = d; b = m; } } if (b) free.splice(free.indexOf(b), 1); return b; };
      B.jobs = []; for (const m of men) if (m.st === "yield") B.jobs.push(["lead", m]); for (const m of men) if (m.st === "down" && m.s === w) B.jobs.push(["carry", m]); for (const h of B.horses) if (h.st === "loose" && Math.hypot(h.x, h.z) < 120) B.jobs.push(["horse", h]);
      let n = 0; for (const j of B.jobs) { if (n > ok.length * 0.6) break; const m = take1(j[1].x, j[1].z); if (!m) break; if (SG && (m.top || j[1].top || SG.zone(m) !== SG.zone(j[1]))) continue; m.duty.next = { k: j[0], o: j[1] }; n++; }
      for (const m of men) if (m.h && m.s === w) { m.h.wantV = 0; if (m.u) { m.u.order = { k: "hold" }; m.u.mode = "form"; m.u.x = m.u.cx || m.u.x; m.u.z = m.u.cz || m.u.z; } }
    }
    // where the wounded and the tied are brought: by the standard, or on this side of the wall
    const campOf = (m) => (SG ? { x: m.x * 0.6 + wall.gx * 0.4, z: wall.zOf(SG.zone(m) === 0 ? -17 : 15) } : B.rallyAt);
    function duty(m, dt) {
      const d = m.duty, x0 = m.x, z0 = m.z; let gx = m.x, gz = m.z, max = 1.35, busy = false; m.fat = Math.max(0.3, m.fat - dt * 0.004);
      if (!d) return;
      if (d.k === "cheer") { m.pose = m.i % 3 ? "cheer" : "beat"; d.t -= dt; if (d.t <= 0) { m.duty = d.next || { k: "rest", x: m.x + bell() * 3, z: m.z + (m.top ? 0 : bell() * 3), how: m.fat > 0.42 || R() < 0.5 ? "sit" : "lean" }; m.pose = null; } }
      else if (d.k === "rest") { if (Math.hypot(d.x - m.x, d.z - m.z) > 0.5 && !d.at) { gx = d.x; gz = d.z; max = 1.0; } else { if (!d.at) { d.at = 1; if (d.how === "sit") { dropShield(m); if (m.w !== "sword") dropArm(m); else m.w = null; } } m.pose = d.how; } }
      else if (d.k === "lead") {
        const p = d.o; if (d.o.st !== "yield" && d.o.st !== "led") { m.duty = { k: "rest", x: m.x, z: m.z, how: "lean" }; return; }
        if (!d.on) { gx = p.x + Math.sin(p.yaw) * 1.1; gz = p.z + Math.cos(p.yaw) * 1.1; busy = true; if (Math.hypot(gx - m.x, gz - m.z) < 0.5) { d.w = (d.w || 0) + dt; m.yaw = turn(m.yaw, Math.atan2(p.x - m.x, p.z - m.z), 4 * dt); if (d.w > 2) { d.on = 1; p.st = "led"; p.t = 0; const c = campOf(m); d.x = c.x + (p.i % 5) * 1.3 - 3; d.z = c.z + B.sides[m.s].home * (5 + (p.i % 3) * 1.4); } } }
        else { gx = p.x - (d.x - p.x) * 0.05; gz = p.z; const e = Math.hypot(d.x - p.x, d.z - p.z) || 1; if (e > 0.8) { const s = 0.95 * dt; p.x += (d.x - p.x) / e * s; p.z += (d.z - p.z) / e * s; p.y = H(p.x, p.z); p.yaw = turn(p.yaw, Math.atan2(d.x - p.x, d.z - p.z), 3 * dt); p.sp = 0.95; p.way += s; gx = p.x - (d.x - p.x) / e * 1.2; gz = p.z - (d.z - p.z) / e * 1.2; } else { p.sp = 0; p.st = "held"; m.duty = { k: "rest", x: m.x, z: m.z, how: "lean" }; } }
      } else if (d.k === "carry") {
        const p = d.o; if (!d.on) { gx = p.x - Math.sin(p.yaw) * 0.3; gz = p.z - Math.cos(p.yaw) * 0.3; busy = true; if (p.st !== "down") { m.duty = { k: "rest", x: m.x, z: m.z, how: "sit" }; return; } if (Math.hypot(gx - m.x, gz - m.z) < 0.9) { d.w = (d.w || 0) + dt; if (d.w > 1.2) { d.on = 1; p.drag = m; p.crawl = 0; dropShield(m); if (m.w && m.w !== "sword") dropArm(m); const c = campOf(m); d.x = c.x + (p.i % 6) * 1.1 - 3; d.z = c.z + B.sides[m.s].home * (SG ? 2 : -6); } } }
        else { const e = Math.hypot(d.x - m.x, d.z - m.z) || 1, s = 0.85 * dt; if (e > 0.7) { const ux = (d.x - m.x) / e, uz = (d.z - m.z) / e; m.x += ux * s; m.z += uz * s; m.y = H(m.x, m.z); m.yaw = turn(m.yaw, Math.atan2(-ux, -uz), 3 * dt); m.sp = 0.85; m.way -= s; m.pose = "drag"; const px = p.x, pz = p.z; p.x = m.x - ux * 1.25; p.z = m.z - uz * 1.25; if (wall) wall.keep(p, px, pz); p.y = H(p.x, p.z); p.yaw = Math.atan2(-ux, -uz); return; } p.drag = null; p.laid = 1; m.pose = null; m.duty = { k: "rest", x: m.x + bell(), z: m.z + bell(), how: "sit" }; } }
      else if (d.k === "horse") { const h = d.o; if (h.st !== "loose") { m.duty = { k: "rest", x: m.x, z: m.z, how: "lean" }; return; } gx = h.x + Math.sin(h.yaw) * 1.5; gz = h.z + Math.cos(h.yaw) * 1.5; if (!d.on) { if (Math.hypot(gx - m.x, gz - m.z) < 1.4) { d.on = 1; h.leader = m; ev("caught", h.x, h.z); } } else { gx = B.rallyAt.x + 8; gz = B.rallyAt.z + B.sides[m.s].home * 9; if (Math.hypot(gx - m.x, gz - m.z) < 1.4) { h.st = "held"; h.v = 0; m.duty = { k: "rest", x: m.x, z: m.z, how: "lean" }; } } }
      const dx = gx - m.x, dz = gz - m.z, e = Math.hypot(dx, dz), v = e < 0.15 ? 0 : Math.min(max * (1 - 0.25 * m.fat), e * 2); m.vx += ((e ? dx / e * v : 0) - m.vx) * Math.min(1, 6 * dt); m.vz += ((e ? dz / e * v : 0) - m.vz) * Math.min(1, 6 * dt); m.x += m.vx * dt; m.z += m.vz * dt; if (wall) wall.keep(m, x0, z0); m.y = floor(m); m.sp = Math.hypot(m.vx, m.vz); m.way += m.sp * dt; if (m.sp > 0.2) { m.yaw = turn(m.yaw, Math.atan2(m.vx, m.vz), 4 * dt); if (!busy) m.pose = d.k === "cheer" ? m.pose : null; }
    }

    // ============================================================ the other commander
    /* He says things too, and his captains pass them on. Skirmishers and
       elephants first; the line when they are spent; horse round the ends;
       the second line where the first one bends. */
    function think(SD, dt) {
      SD.next = (SD.next || 1.2) - dt; if (SD.next > 0) return; SD.next = 1.6; if (SG) { SG.think(SD); return; } const mine = units.filter((u) => u.s === SD.i && u.men.length && !u.rout), foe = units.filter((u) => u.s !== SD.i && u.men.length && !u.rout); if (!mine.length || !foe.length) return;
      const at = SD.gen && fights(SD.gen) ? SD.gen : (mine.find((u) => u.cap) || mine[0]).men[0], say = (k, who) => B.order(SD.i, k, who, { x: at.x, z: at.z, m: at });
      let gap = 1e9; for (const u of mine) if (u.K.foot && !u.K.loose) for (const q of foe) gap = Math.min(gap, Math.hypot(q.x - u.x, q.z - u.z));
      SD.stage = SD.stage || 0; if (SD.plan !== "attack" && B.t > 55 && SD.stage < 3) { SD.plan = "attack"; SD.stage = 0; }          // (nobody comes: then he does)
      if (SD.stage === 0) { SD.stage = 1; for (const e of B.eles) if (e.s === SD.i) e.go = SD.plan === "attack" || gap < 48; for (const u of mine) if (u.K.loose) take(u, "advance"); if (SD.plan === "attack") say("advance", "foot"); return; }
      if (SD.stage === 1 && (SD.plan !== "attack" ? gap < 46 : B.t > 9)) { SD.stage = 2; for (const e of B.eles) if (e.s === SD.i) e.go = 1; say(SD.i && R() < 0.4 ? "charge" : "flank", "horse"); return; }
      if (SD.stage === 2 && gap < 27) { SD.stage = 3; const wild = mine.some((u) => u.k === "warband"), high = H(at.x, at.z) > H(foe[0].x, foe[0].z) + 1.4; say(wild || high || SD.plan === "attack" ? "charge" : "advance", "foot"); return; }
      if (SD.stage >= 2) for (const u of mine) if (u.reserve && !u.sent) { const bad = SD.line.some((q) => q.rout || q.mor < 0.45 || q.push < -0.2 && q.contact), late = B.t > 70; if (bad || late) { u.sent = 1; take(u, "advance"); ev("reserve", u.x, u.z, u.i); break; } }
      if (SD.stage === 3 && B.t > (SD.again || 0)) { SD.again = B.t + 14; for (const u of mine) if (u.K.foot && u.order.k === "hold" && !u.contact && !u.reserve) take(u, "advance"); }
    }
    // your captains look after themselves when something runs at them
    function sense() {
      for (const u of units) {
        if (!u.K.foot || u.K.loose || u.rout || !u.men.length || u.order.k !== "hold" || u.contact) continue;
        // horse coming at men who stand: the front goes down behind its shields and holds the points out
        let near = false; for (const q of units) if (q.s !== u.s && q.K.horse && q.live && !q.rout && Math.hypot((q.cx || q.x) - u.x, (q.cz || q.z) - u.z) < 30) near = true;
        u.brace = near && u.ord > 0.6 && !!u.cap;
      }
    }

    B.guardOf = function (side) {             // the men round a commander, and his horn
      const SD = B.sides[side]; const u = SD.back[0] || SD.line[(SD.line.length / 2) | 0]; if (!u) return null; const m = u.men.find((q) => !q.cap && !q.bear && q.row > 0) || u.men.find((q) => !q.cap && !q.bear) || u.men[0]; if (m) { m.bear = "horn"; SD.horn = m; m.nerve = 0.05; } SD.guard = u; return u;
    };
    B.addYou = function (o2) {
      const m = man(0, null, "legion"); m.hp = o2.hp || 170; m.hpMax = m.hp; m.st = "you"; m.x = o2.x; m.z = o2.z; m.w = "sword"; m.jav = 2; m.mail = true; m.helm = true; m.skill = 0.8; m.nerve = 0; m.u = null; m.fat = 0; m.shield = o2.shield || "oval"; if (SG && SG.D === 0) { m.top = 1; m.x = wall.gap(wall.gx + 3); m.z = wall.zOf(-0.4); } else if (SG) { m.x = wall.gx * 0.5; m.z = wall.zOf(-44); } m.y = floor(m); B.you = m; return m;
    };
    // what you do with your sword: whoever is really there when it is
    B.youBlow = function (id, yaw, y, reach) {
      const m = B.you; let hit = null, bd = 1e9; for (const q of around(m.x, m.z, reach + 1)) { if (q.s === m.s || !alive(q) || q.st === "down" || q.st === "yield" || !level(m, q)) continue; const d = Math.hypot(q.x - m.x, q.z - m.z), a = Math.abs(wrap(Math.atan2(q.x - m.x, q.z - m.z) - yaw)); if (d < reach + (q.h ? 0.7 : 0.25) && a < 0.16 + 0.42 / Math.max(0.6, d) && d + a < bd) { bd = d + a; hit = q; } }
      if (hit) return { m: hit, res: hurt(hit, m, m.x, m.z, y + (hit.h ? 0.6 : 0), id === "aCut" ? 96 : 88, id === "aCut" ? "cut" : "thrust") };
      for (const e of B.eles) if (e.s !== m.s && e.st !== "dead" && Math.hypot(e.x - m.x, e.z - m.z) < reach + 1.5) { e.hp -= 30; e.fear += 0.1; ev("hide", e.x, e.z); return { m: null, res: "hide" }; }
      return null;
    };
    B.knock = knock; B.act = act; B.fall = fall;

    // ============================================================ the clock
    B.step = function (dt) {
      B.t += dt; B.tick++; sort();
      if (B.phase !== "after") { stepCalls(dt); for (const SD of B.sides) if (SD.ai) think(SD, dt); sense(); }
      if (SG) SG.step(dt);
      for (const u of units) { if (!u.men.length) continue; if (B.phase === "after") { if (u.K.horse) stepRiders(u, dt); continue; } if (u.rout) { for (const m of u.men) if (fights(m) && m.st !== "rout" && R() < dt * 1.6) flee(m); } else if (SG) { SG.unit(u, dt); raise(u, dt); } else if (u.K.horse) stepRiders(u, dt); else if (u.K.loose) stepLoose(u, dt); else stepFoot(u, dt); stepHeart(u, dt); }
      for (const h of B.horses) if (h.st !== "gone") stepHorse(h, dt);
      for (const e of B.eles) if (e.st !== "gone") stepEle(e, dt);
      for (let i = 0; i < men.length; i++) stepMan(men[i], dt);
      stepShots(dt); for (const l of B.litter) l.t += dt;
      if (B.phase === "fight" && (B.tick & 15) === 0) {
        for (const SD of B.sides) { let up = 0, run = 0; for (const m of men) if (m.s === SD.i && m !== B.you) { if (fights(m)) up += m.K.horse && !m.h ? 0.5 : 1; else if (m.st === "rout") run++; } SD.up = up; SD.run = run; SD.lines = units.filter((u) => u.s === SD.i && u.men.length && !u.rout && u.K.foot && !u.K.loose).length; }
        for (const SD of B.sides) if (B.broke < 0 && (SD.up < Math.max(2, SD.n * 0.16) || !SD.lines && SD.up < SD.n * 0.34)) { B.broke = SD.i; B.winner = 1 - SD.i; B.phase = "chase"; B.over = 0; ev("broken", 0, SD.home * 20, SD.i); for (const u of units) if (u.s === SD.i && !u.rout) { u.rout = 1; u.routT = 0; } for (const u of units) if (u.s !== SD.i) { u.hunt = u.order.k !== "hold" || B.sides[u.s].ai; } break; }
      } else if (B.phase === "chase") { B.over += dt; if (B.over > 5 && (B.over > 16 || !men.some((m) => m.s === B.broke && m.st === "rout" && !m.h && Math.abs(m.z) < EDGE))) endFight(); }
      else if (B.phase === "after") B.over += dt;
    };
    B.quit = function (side) { if (B.phase !== "fight") return; B.broke = side; B.winner = 1 - side; B.phase = "chase"; B.over = 0; for (const u of units) if (u.s === side) { u.rout = 1; u.routT = 0; u.rally = 0; } else u.hunt = 1; ev("broken", 0, B.sides[side].home * 20, side); };
    B.tally = function () { return B.sides.map((s) => ({ n: s.n, dead: s.dead, hurt: s.hurt, taken: s.taken, fled: s.fled })); };
    if (wall) { SG = B.siege = WAR.ancSiege.create(B, wall, 1 - outer, { men, units, H, R, rr, around, act, ev, flee, loose, fights, alive, yieldTo, slot, turn, wrap, fall, knock, take, leaveRanks }); sort(); SG.muster(); }
    B.guardOf(0); B.guardOf(1);
    for (const m of men) m.y = floor(m); for (const h of B.horses) h.y = H(h.x, h.z);
    sort();
    return B;
  };
  if (typeof module !== "undefined" && module.exports) module.exports = S;
})(typeof window !== "undefined" ? window : globalThis);

/* ============================================================
   systems/prisonstash.js: WHAT YOU HAVE HIDDEN, AND WHERE.

   A pat-down takes what is on you. So you do not keep it on you. There are
   places in your cell to put a thing, each one a place you put your arm
   into and each with its own odds, which are not odds at all: an officer
   who looks hard enough finds it and one who does not, does not.

     mattress   up inside the seam at the foot of the bunk. Room for four
                small things. The first place anybody puts his hand.
     pan        taped up behind the bowl. Two things, and he has to kneel
                in it to find them.
     wall       behind the loosened block under the window (systems/
                prisonwork.js), once one is out. Six things. As good as the
                joints round it look, and nothing at all with the blocks out.

   One verb each way: Hide (the worst thing on you goes in first) and Take
   (the last thing in comes out first). No list, no menu: you know what you
   put in there.

   THE API an officer's search asks (whoever drives the officer):
     CBZ.stash.places(cellId)            [{id, at:{x,y,z}, stand:{x,z}, face, depth}]
     CBZ.stash.list(cellId)              [{name, place}] everything there
     CBZ.stash.find(cellId, th)          {items:[{name, place}], wall:null|"grit"|"wall"|"hole", dummy:bool}
                                         what a search of that thoroughness (0 a
                                         glance .. 1 on his knees with a torch)
                                         turns up. Takes nothing.
     CBZ.stash.seize(found, officer)     takes what was found, and it counts
     CBZ.stash.thoroughness(officer)     how hard this man looks by himself
     CBZ.stash.driver = "name"           set by a file that runs the cell
                                         searches itself: the fallback below
                                         (an officer sent to your cell goes
                                         through it) then stands aside
   cellId: a cell record, its index or its tag; only your own cell holds
   anything here.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g = CBZ.game;
  const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
  const live = () => !!(g && g.mode === "escape" && g.state === "playing" && g.role !== "cop");
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const pcell = () => (CBZ.cellblock && CBZ.cellblock.playerCell) || null;
  const W = () => CBZ.prisonWork;

  // how badly you do not want it found on you, and how big it is
  const GOODS = {
    "Gate Key": [100, 1], "Gun-Room Key": [98, 1], "Corridor Key": [96, 1], Keycard: [95, 1], "Cell Key": [94, 1], "Hacksaw Blade": [92, 1], "Wire Cutters": [91, 1], "Handcuff Key": [90, 1],
    Hatchet: [88, 3], Pickaxe: [87, 9], Shank: [86, 1], Shiv: [85, 1], Lockpick: [80, 1], "Bedsheet Rope": [78, 2], "Brass Knuckles": [74, 1], "Razor Blade": [72, 1], Spoon: [70, 1],
    Baton: [68, 2], "Guard Torch": [66, 1], "Burner Phone": [62, 1], "Burner SIM": [60, 1], Powder: [58, 1], Pills: [56, 1], "Tattoo Gun": [50, 1], "Pruno Hooch": [48, 2],
    "Contraband Map": [46, 1], "Cash Roll": [44, 1], "Luxury Watch": [42, 1], "Gold Chain": [41, 1], "Gold Tooth": [40, 1], "Stolen Wallet": [38, 1], Painkillers: [30, 1],
  };
  const PL = {
    mattress: { room: 4, deep: 0.34, bulge: 0.05, items: [] },
    pan: { room: 2, deep: 0.60, bulge: 0.04, items: [] },
    wall: { room: 6, deep: 0.80, bulge: 0, items: [] },
  };
  const ST = CBZ.stash = { driver: null, _P: PL };

  function spots() {
    const c = pcell();
    if (!c || !c.bunk) return null;
    if (spots.of === c) return spots.s;
    const b = c.bunk, lat = c.dz !== 0 ? 1 : c.dx, edge = b.x + lat * (b.mattLat / 2), H = CBZ.cellBackHole;
    spots.of = c;
    spots.s = {
      mattress: { at: V3(edge, b.top - 0.10, b.z + 0.74), stand: { x: b.x + lat * (b.latOut + 0.50), z: b.z + 0.66 }, face: Math.atan2(-lat, 0), n: V3(lat, 0, 0), into: V3(-lat, 0.04, 0) },
      pan: { at: V3(c.x + c.hx - 0.55 - 0.20, 0.30, c.z - c.hz + 0.30), stand: { x: c.x + c.hx - 0.55 - 0.34, z: c.z - c.hz + 0.92 }, face: Math.PI, n: V3(0, 0, 1), into: V3(0.35, -0.1, -0.9) },
      wall: H ? { at: V3((H.x0 + H.x1) / 2, H.y0 + 0.30, H.z1), stand: { x: (H.x0 + H.x1) / 2 + 0.05, z: H.z1 + 0.66 }, face: Math.PI, n: V3(0, 0, 1), into: V3(0, 0, -1) } : null,
    };
    return spots.s;
  }
  function used(p) { let n = 0; for (const i of p.items) n += (GOODS[i] || [0, 1])[1]; return n; }
  function wallState() { return W() && W().holeState ? W().holeState() : null; }
  // the block is a hiding place once it comes out, and only while something stands in front of it
  function placeLive(id) { if (id !== "wall") return true; const h = wallState(); return !!(h && h.out > 0); }
  function worst(id) {
    const inv = g.inventory || {}, p = PL[id], room = p.room - used(p);
    let best = null, bv = -1;
    for (const k in GOODS) if ((inv[k] | 0) > 0 && GOODS[k][1] <= room && GOODS[k][0] > bv) { bv = GOODS[k][0]; best = k; }
    return best;
  }
  function hideQ(id) {
    const p = PL[id];
    let q = p.deep - p.bulge * Math.max(0, used(p) - 1);
    if (id === "wall") { const h = wallState(); q = !h ? 0 : !h.up && !h.through ? 0 : h.paste > 0 ? 0.90 : 0.55; if (h && !h.up) q = 0; }
    return q;
  }

  /* ---- the arm going in ------------------------------------------------- */
  const held = {}; let heldNow = null;
  function thing(name) {
    if (held[name] && held[name].parent) return held[name];
    let o = null;
    try { o = W() && (W().makes(name) || name === "Hacksaw Blade" || name === "Shiv" || name === "Shank") ? W().model(name) : (CBZ.itemAssetPickup ? CBZ.itemAssetPickup(name, null, null) : null); } catch (e) {}
    if (!o) o = new THREE.Mesh(CBZ.boxGeom ? CBZ.boxGeom(0.08, 0.02, 0.05) : new THREE.BoxGeometry(0.08, 0.02, 0.05), CBZ.cmat(0x5a5347));
    const G = new THREE.Group(); G.add(o); G.userData.dynamic = true; G.traverse((m) => { m.userData.dynamic = true; });
    (CBZ.prisonRoot || CBZ.scene).add(G);
    held[name] = G; G.visible = false;
    return G;
  }
  const _a = V3(), _b = V3();
  function reachJob(id, name, putting) {
    const s = spots()[id], it = thing(name);
    let moved = false;
    heldNow = it;
    return {
      id: "stash", face: s.face, posture: "kneel", at: s.stand,
      tick: function (dt, j, H) {
        const t = j.pht, deep = id === "wall" ? 0.20 : 0.30;
        // to the lip, in up to the elbow, feel about, back out
        const inn = ease((t - 0.35) / 0.45), out = ease((t - 1.35) / 0.45), k = inn * (1 - out), feel = k > 0.9 ? Math.sin(t * 15) * 0.012 : 0;
        const r = H.r, l = H.l;
        r.on = l.on = true; r.kind = "palm"; l.kind = "palm";
        r.p.copy(s.at).addScaledVector(s.into, -0.10 + (deep + 0.10) * k); r.p.y += feel - (id === "mattress" ? 0.04 : 0); r.p.x += feel;
        r.n.set(0, 1, 0); r.along.copy(s.into).setY(0).normalize();
        // the other hand lifts the edge of it, or holds him up
        if (id === "mattress") { l.p.set(s.at.x, s.at.y - 0.02 + 0.05 * k, s.at.z + 0.20); l.n.set(0, -1, 0); l.along.set(s.into.x, 0, 0); }
        else if (id === "pan") { l.p.set(s.at.x - 0.02, 0.60, s.at.z + 0.10); l.n.set(-1, 0, 0.2).normalize(); l.along.set(0, 0.3, -1); }
        else { l.p.set(s.at.x - 0.34, s.at.y + 0.30, s.at.z + 0.004); l.n.set(0, 0, 1); l.along.set(0.2, 1, 0); }
        H.lean = (id === "pan" ? 0.62 : 0.34) + 0.16 * k; H.twist = (id === "wall" ? -0.05 : -0.16) * k; H.side = id === "pan" ? 0.12 : 0;
        const inHand = putting ? out < 0.05 : inn > 0.95;
        it.visible = inHand && !(k > 0.55);                            // out of sight past the lip
        it.position.copy(r.p); it.position.y += 0.022; it.rotation.set(0, s.face, 0);
        if (!moved && t > 1.1) {
          moved = true;
          const E = CBZ.econ, p = PL[id];
          if (putting) { if (E.hasItem(name) && E.takeItem(name)) p.items.push(name); }
          else { const i = p.items.lastIndexOf(name); if (i >= 0) { p.items.splice(i, 1); E.addItem(name, 1); } }
          if (CBZ.worldSfx) CBZ.worldSfx(id === "mattress" ? "cloth" : "step", s.at.x, s.at.z, { y: s.at.y, ref: 1.6, volume: 0.3, gap: 0.2 });
        }
        return t > 1.95;
      },
      onEnd: function () { it.visible = false; heldNow = null; },
    };
  }
  let near = null;
  CBZ.prisonStashHide = function () { if (!near || !W() || W().busy()) return; const n = worst(near); if (n) W().start(reachJob(near, n, true)); };
  CBZ.prisonStashTake = function () { if (!near || !W() || W().busy()) return; const p = PL[near]; if (p.items.length) W().start(reachJob(near, p.items[p.items.length - 1], false)); };

  function prompts() {
    near = null;
    if (!CBZ.prisonPrompt || !W() || W().busy() || CBZ.crawling || !W().free()) return;
    const s = spots(), p = CBZ.player;
    if (!s || !p || (p.pos.y || 0) > 1.4) return;
    let bd = 0.95, id = null;
    for (const k in s) {
      const q = s[k];
      if (!q || !placeLive(k)) continue;
      if (k === "wall" && wallState().up) continue;                  // with the blocks in there is no putting an arm in
      const dx = p.pos.x - q.stand.x, dz = p.pos.z - q.stand.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; id = k; }
    }
    if (!id) return;
    const h = worst(id), it = PL[id].items, q = s[id];
    near = id;
    // at the wall these ride under the wall's own verbs; at the pan under its own pill
    const grp = id === "wall" ? "dig" : id === "pan" ? "pan" : "stash", base = id === "wall" ? 2 : id === "pan" ? 2 : 0;
    const at = id === "wall" ? { x: q.at.x, y: CBZ.cellBackHole.y1 + 0.12, z: q.at.z + 0.06 } : { x: q.at.x, y: q.at.y + 0.30, z: q.at.z };
    const kH = id === "mattress" ? "e" : "g", kT = id === "mattress" ? "f" : "t";
    if (h) CBZ.prisonPrompt("stash-hide", "@prisonStashHide", "Hide", { sub: h.toLowerCase(), at: at, d2: bd + 0.05, key: kH, bind: true, group: grp, row: base, noReach: true });
    if (it.length) CBZ.prisonPrompt("stash-take", "@prisonStashTake", "Take", { sub: it[it.length - 1].toLowerCase(), at: at, d2: bd + 0.06, key: kT, bind: true, group: grp, row: base + (h ? 1 : 0), noReach: true });
  }
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "stash-hide", act: "@prisonStashHide", was: "(none: a pat-down took everything you owned)", now: "Hide, over the mattress / pan / loose block" },
    { id: "stash-take", act: "@prisonStashTake", was: "(none)", now: "Take, over the same" }
  );

  /* ---- the search -------------------------------------------------------- */
  function mine(id) {
    const c = pcell();
    if (!c) return false;
    return id == null || id === c || id === c.i || id === c.tag || id === "player" || (id && id.player);
  }
  ST.places = function (id) {
    const s = mine(id) && spots(), out = [];
    if (s) for (const k in s) if (s[k] && (k !== "wall" || placeLive(k))) out.push({ id: k, at: s[k].at, stand: s[k].stand, face: s[k].face, depth: hideQ(k) });
    return out;
  };
  ST.list = function (id) {
    const out = [];
    if (mine(id)) for (const k in PL) for (const n of PL[k].items) out.push({ name: n, place: k });
    return out;
  };
  ST.find = function (id, th) {
    const r = { items: [], wall: null, dummy: false };
    if (!mine(id)) return r;
    th = clamp(+th || 0, 0, 1);
    for (const k in PL) if (PL[k].items.length && th > hideQ(k)) for (const n of PL[k].items) r.items.push({ name: n, place: k });
    r.wall = W() && W().find ? W().find(th) : null;
    const D = CBZ.prisonDummy;
    r.dummy = !!(D && D.set && D.set() && th > D.quality() * 0.8);
    return r;
  };
  ST.seize = function (f, gd) {
    if (!f) return 0;
    let n = 0;
    for (const q of f.items) { const L = PL[q.place] && PL[q.place].items, i = L ? L.indexOf(q.name) : -1; if (i >= 0) { L.splice(i, 1); n++; } }
    if (f.wall && W() && W().discover) W().discover(gd);
    if (f.dummy && CBZ.prisonDummy && CBZ.prisonDummy.found) CBZ.prisonDummy.found(gd);
    if (n) {
      if (gd && !f.wall && CBZ.prisonSay) { try { CBZ.prisonSay(gd, n > 1 ? "Look at all this." : "What's this, then?", { force: true, secs: 2 }); } catch (e) {} }
      if (CBZ.reportCrime) { try { CBZ.reportCrime(12 + 6 * n, { type: "contraband" }); } catch (e) {} }
      if (CBZ.addHeat) CBZ.addHeat(8 + 4 * n);
    }
    return n;
  };
  // the man, not a die: some turn a mattress over and some lean on the bars
  ST.thoroughness = function (gd) {
    if (!gd) return 0.4;
    if (gd._thorough == null) { let h = 7; const s = String((gd.data && gd.data.name) || gd.id || ""); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1009; gd._thorough = 0.32 + 0.44 * (h / 1009) - (gd.corrupt ? 0.16 : 0); }
    return gd._thorough;
  };

  /* AN OFFICER SENT TO YOUR CELL GOES THROUGH IT (the warden's shakedown and
     systems/prisonwork.js send them): the bed, then the pan, then the wall,
     a hand in each, and what he finds he has. Only while no other file drives
     the search (ST.driver). */
  let toss = null, tossCd = 0;
  function tossTick(dt) {
    if (tossCd > 0) tossCd -= dt;
    const c = pcell();
    if (toss && (!toss.gd._duty || toss.gd._duty.kind !== "toss")) { toss = null; tossCd = 45; }        // called off it
    if (toss || tossCd > 0 || ST.driver || !c) return;
    for (const gd of CBZ.guards || []) {
      const I = gd && gd.investigate;
      if (!I || !(I.t > 0) || !gd.group || gd.dead || gd.ko > 0 || gd.hunt > 0 || gd._duty) continue;
      const q = gd.group.position;
      if ((I.type === "cell" || Math.hypot(I.x - c.x, I.z - c.z) < 1.2) && Math.abs(q.x - c.x) < c.hx + 0.1 && Math.abs(q.z - c.z) < c.hz + 0.4 && (q.y || 0) < 1.4) {
        toss = { gd: gd, i: 0, t: 0, L: ST.places(), th: Math.min(1, ST.thoroughness(gd) + (I.type === "cell" ? 0.16 : 0.08)), best: 9, stall: 0 };
        gd.investigate = null;
        gd._duty = { kind: "toss", torch: true, step: tossStep };
        return;
      }
    }
  }
  // systems/prisonschedule.js dutyStep runs him; this says where
  function tossStep(gd, dt) {
    if (!toss || toss.gd !== gd) { gd._duty = null; return false; }
    const q = toss.L[toss.i];
    if (!q) {
      const f = ST.find(null, toss.th);
      toss = null; tossCd = 45; gd._duty = null; gd._returning = true;
      ST.seize(f, gd);
      return false;
    }
    const gp = gd.group.position, d = Math.hypot(gp.x - q.stand.x, gp.z - q.stand.z);
    if (d > 0.5 && toss.stall < 2.5 && CBZ.guardWalkTo) {
      if (d < toss.best - 0.05) { toss.best = d; toss.stall = 0; } else toss.stall += dt;
      CBZ.guardWalkTo(gd, q.stand.x, q.stand.z, (gd.speed || 2.4) * 0.7, dt, 0.3);
      return true;
    }
    if (CBZ.guardStand) CBZ.guardStand(gd, dt);
    if (CBZ.guardFaceTo) CBZ.guardFaceTo(gd, q.at.x, q.at.z, 0.0001, dt);
    toss.t += dt;
    if (CBZ.verbs && CBZ.verbs.touch && toss.t > 0.35) {
      const s = spots()[q.id];
      _a.copy(q.at).addScaledVector(s.into, 0.12 + 0.06 * Math.sin(toss.t * 5)); _b.set(0, 1, 0);
      CBZ.verbs.touch(gd, { key: "toss", kind: "palm", point: _a, normal: _b, along: s.into, sustain: true, step: false });
    }
    if (toss.t > 1.1 + 1.2 * toss.th) { toss.i++; toss.t = 0; toss.best = 9; toss.stall = 0; }
    return true;
  }
  ST.searching = function () { return toss ? toss.gd : null; };

  function reset() { for (const k in PL) PL[k].items.length = 0; if (toss && toss.gd._duty && toss.gd._duty.kind === "toss") toss.gd._duty = null; toss = null; tossCd = 0; if (heldNow) heldNow.visible = false; }
  ST.reset = reset;
  ST.audit = function () { return { items: ST.list(), driver: ST.driver, q: { mattress: hideQ("mattress"), pan: hideQ("pan"), wall: hideQ("wall") }, toss: toss ? { i: toss.i, th: +toss.th.toFixed(2) } : null }; };
  let poll = null;
  CBZ.onUpdate(41.65, function (dt) {
    if (!g || g.mode !== "escape") return;
    if (!poll && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) poll = CBZ.jailBoost.newRunWatcher(0.5);
    if (poll && poll()) reset();
    if (!live()) return;
    tossTick(Math.min(0.1, dt || 0)); prompts();
  });
  if (CBZ.definePrison) CBZ.definePrison("systems/prisonstash.js", function () { spots.of = null; for (const k in held) delete held[k]; });
})();

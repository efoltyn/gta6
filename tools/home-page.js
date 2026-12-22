/* tools/home-page.js — A NIGHT IN A FLAT OF YOUR OWN, AND IN AN INN. Evaluated in the page (Gang City), one scene a call, window.__up = the scene.
   Every call steps the sim itself and gives numbers back; each scene stands alone. Set by hand: the hour, the night, that the flat is yours, and who comes.
     flat     what was found: your flat, its door, who lives beside it and what he is; the lens in the living room at the door
     hello    eleven in the morning, you knock beside you; the lens in the corridor over your shoulder
     beside   a night when it is loud (or somebody has a bag) next door, if that is who lives there; the lens in his living room
     crew     half past two: two officers at your door, you wait in the living room; until it is open. The lens behind you at the door
     steel    the same with a steel door: how many seconds it holds, in `held`
     house    half past two in a house (any with a street door): officers at the door, you in the biggest room; the lens behind you at the door, when it is open
     inn      nine in the evening in an inn: the room somebody has tonight, the lens in it; knock, and what is said is in `said` */
(async () => {
  const C = window.CBZ, P = C.player, scene = window.__up || "flat", DT = 1 / 20, T0 = performance.now(), out = { scene, NOT_REACHED: null }, K = window.__hmK || (window.__hmK = { said: [], own: null, t: 0 });
  if (!K.hook && C.speech) { K.hook = true; const f = C.speech.say; C.speech.say = function (p, l) { const r = f.apply(this, arguments); K.said.push((p && p.name) + ": " + l + (r ? "" : " (not heard)")); return r; }; const o = C.cityOwnsLot; C.cityOwnsLot = function (l) { return !!l && l === K.own || !!(o && o.apply(this, arguments)); }; }
  K.said.length = 0;
  const step = async (n) => { for (let i = 0; i < n; i++) { C.stepSim(DT); K.t += DT; if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (s, ok) => { for (let i = 0; i < s / DT; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const put = (x, z, y) => { P.pos.set(x, y, z); P.vy = 0; P.grounded = true; P.hp = P.maxHp || 200; if (C.playerChar) C.playerChar.group.position.copy(P.pos); };
  const stay = async (x, z, y) => { let back = -1; for (let i = 0; i < 14; i++) { if (Math.hypot(P.pos.x - x, P.pos.z - z) > 2 || Math.abs(P.pos.y - y) > 1.5) { put(x, z, y); back++; } await step(5); } return back; };
  const lens = async (a, b) => { const c = C.cineCam; if (!c) return; Object.assign(c, { active: true, rigid: null, snap: true, x: a.x, y: a.y, z: a.z, lx: b.x, ly: b.y, lz: b.z }); await step(2); };
  const night = async (h) => { C.dayPhase(((h - 6) / 24 + 1) % 1); await step(4); };
  if (C.cineCam) C.cineCam.active = false; if (C.setFPS) C.setFPS(false);
  // what the scene before left behind: a call, the stars and the officers they brought
  { const g = C.game; if (C.cityMotelCaller) C.cityMotelCaller.drop(); g.wanted = 0; g.heat = 0; g.cityCopTarget = 0; if (C.cityArrestAbort) { try { C.cityArrestAbort(); } catch (e) {} } g.busted = false; if (C.clearCityCops) { try { C.clearCityCops(); } catch (e) {} } P._traversal = null; }
  try {
    const N = C.cityMotelNight, Q = C.cityMotelCaller, A = C.city.arena, kit = N.kit, lots = [...new Set([...(A.homeLots || []), ...(A.lots || [])])].filter((l) => l && l.building && !l.demolished);
    const pt = (r, q, h) => Object.assign(kit.at(r, q), { y: r.gy + (h || 0) });
    if (scene === "inn") {
      let r = null; const inns = () => lots.filter((l) => l.building._house && l.building._house.use === "inn"), named = lots.filter((l) => /motel|\binn\b|\brooms\b|hostel|lodging|boarding/i.test(l.building.name || "") && !l.building.motelOf); out.inns = named.map((l) => l.building.name);
      for (const l of named.slice(0, 6)) { await night(21); await stay(l.cx, l.cz, 1); if (!inns().includes(l)) continue; const g = l.building._house, u = g.floors[0].rooms.find((q) => q.type === "corridor"); await step(20); let i = 0; for (; i < 30; i++) { const M = N.placeOf(l); r = M && M.next; if (r && N.tonight(l)) break; r = null; C.dayCount(C.dayCount() + 1); await step(1); } if (r) { out.inn = l.building.name + ", room " + r.label + ": " + N.tonight(l).kind; break; } }
      if (!r) throw new Error("no inn with somebody in a room"); put(r.walk.x, r.walk.z, r.gy); await step(60); N.knock(r.door); await step(50); out.bolted = !r.door.free(r.door); out.people = N.tonight(r.site).people.map((p) => p.name); const s = r.spots.couple[0]; await lens(pt(r, r.sill, 1.7), pt(r, s[0], 1.1));
    } else if (scene === "house") {
      let my = null; out.looked = 0; for (const l of lots.filter((q) => q.building.home && (q.kind === "home" || (q.building.storeys | 0) <= 2)).slice(0, 8)) { out.looked++; K.own = l; if (!l.building._house) { await stay(l.cx, l.cz + (l.d || 20) / 2 + 3, 0.2); await until(3, () => l.building._house); } my = C.cityHomeDoor.room(l); if (my && my.rec.house) break; my = null; } K.own = my ? my.lot : null;
      if (!my) throw new Error("no house found (" + out.looked + " looked at)"); const r = my.rec, q = pt(r, r.look[0]); out.house = r.label + ", looks in " + r.look.length + " rooms, " + (r.up ? "a floor above" : "one floor") + (r.back ? ", a back door" : ""); await night(2.5); out.putBack = await stay(q.x, q.z, r.gy + 0.05); r.door.street.stay = r.door.street.open = false; r.door.forced = false; C.game.wanted = 3; await step(20);
      if (!Q.start({ kind: "police", rec: r, lot: my.lot, wait: 0.6 })) throw new Error("nobody came"); const t = K.t; if (!(await until(40, () => r.door.open || !Q.live()))) out.NOT_REACHED = "the door stayed shut"; out.held = +(K.t - t).toFixed(1); await step(12); await lens(pt(r, [0.3, -3.4], 1.75), pt(r, [0, 0], 1.2)); const L = Q.live() || Q.last(); K.own = null; out.log = L.log; out.men = Q.live() && Q.live().men.map((p) => Math.hypot(p.pos.x - r.door.x, p.pos.z - r.door.z).toFixed(1) + " m from the door");
    } else {
      // a flat of your own in a block: one that has been built, or is when you come near
      let lot = K.own; const has = (l) => l.building._flat && l.building._flat.unit && !l.building._house; if (!lot) { const L = lots.filter((l) => l.building.home && !(l.building._house)); out.looked = 0; for (const l of L.filter(has).concat(L.filter((q) => !has(q))).slice(0, 8)) { out.looked++; if (!has(l)) { await stay(l.cx, l.cz + (l.d || 30) / 2 + 3, 0.2); await until(3, () => has(l)); } if (has(l)) { K.own = l; if (C.cityHomeDoor.room(l)) { lot = l; break; } K.own = null; } } }
      if (!lot) throw new Error("no flat in a block found (" + out.looked + " looked at)"); const NB = C.cityNeighbours, my = C.cityHomeDoor.room(lot), r = my.rec, home = pt(r, r.look[0]); await night(scene === "hello" ? 11 : 21); out.putBack = await stay(home.x, home.z, r.gy + 0.05); await step(30);
      const U = NB.beside(lot), him = U && NB.who(lot.building.ox || 0, lot.building.oz || 0, U); out.flat = (lot.building.name || "a block") + ", " + r.label + ", floor " + (lot.building._flat.unit.floor + 1); out.beside = U ? U.label + ": " + him.name + ", " + (NB.nature(lot) || "a quiet one") + ", " + (U.plan && U.plan.tenant) + (N.placeOf(lot) ? ", his flat is drawn" : "") : "nobody";
      const near = pt(r, [0, -1.6], 1.65), door = pt(r, [0, 0], 1.2);
      if (scene === "flat") await lens(Object.assign(home, { y: r.gy + 1.7 }), door);
      else if (scene === "hello") {
        const d = U && C.cityUnitDoors.on(lot.building, r.gy, 1).find((q) => q.id === U.id); if (!d) throw new Error("no door beside yours"); const nx = -U.inX, nz = -U.inZ; put(d.x + nx * 0.9, d.z + nz * 0.9, r.gy); await until(6, () => NB.tenantAt(d)); out.home = !!NB.tenantAt(d); out.answered = N.knock(d); await step(10); out.trust = NB.trust(U.id); await lens({ x: d.x + nx * 1.3 + nz * 1.6, y: r.gy + 1.75, z: d.z + nz * 1.3 - nx * 1.6 }, { x: d.x, y: r.gy + 1.4, z: d.z });
      } else if (scene === "beside") {
        let i = 0; for (; i < 40 && !N.tonight(lot); i++) C.dayCount(C.dayCount() + 1); if (i >= 40) throw new Error("a quiet one lives there"); const M = N.placeOf(lot).next; if (!M) throw new Error("his flat is not drawn"); await step(120); out.tonight = N.tonight(lot).kind; out.people = N.tonight(lot).people.map((p) => p.name + ", in his flat " + M.inside(p.pos)); await lens(pt(M, M.via, 1.7), pt(M, M.spots.couple[0][0], 1.1));
      } else {
        await night(2.5); C.game.wanted = Math.max(2, C.game.wanted | 0); my.rec.door.forced = false; if (my.rec.door.open) C.cityUnitDoors.setOpen(my.rec.door, false); (C.game.cityHomeLock || (C.game.cityHomeLock = {}))[Math.round(lot.cx) + "," + Math.round(lot.cz)] = scene === "steel" ? 2 : 0;
        if (!Q.start({ kind: "police", rec: r, lot, wait: 0.6 })) throw new Error("nobody came"); const t = K.t; if (!(await until(40, () => r.door.open || !Q.live()))) out.NOT_REACHED = "the door stayed shut"; out.held = +(K.t - t).toFixed(1); await step(12); await lens(Object.assign(pt(r, [0.35, -4], 1.75)), door); const L = Q.live() || Q.last(); out.log = L.log; out.men = Q.live() && Q.live().men.map((p) => Math.hypot(p.pos.x - r.door.x, p.pos.z - r.door.z).toFixed(1) + " m from the door, " + (p.pos.y - r.gy).toFixed(1) + " m off your floor");
      }
    }
  } catch (e) { out.NOT_REACHED = String((e && e.message) || e); out.stack = String((e && e.stack) || "").split("\n").slice(0, 4); }
  Object.assign(out, { said: K.said.slice(-8), hp: Math.round(P.hp), hour: +C.citySunHour().toFixed(1), took: ((performance.now() - T0) / 1000).toFixed(1) + " s" });
  return out;
})()

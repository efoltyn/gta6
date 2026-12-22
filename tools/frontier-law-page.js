/* tools/frontier-law-page.js — WHO COMES WHEN YOU ROB A SHOP IN FRONTIER, in the real page.

   One expression that returns JSON (await it): index.html?mode=city&frontier=1&seed=90210,
   after PLAY.
     window.__law = "office"    stand before the sheriff's door, looking at it: do his two men come to it?
                    "far"       rob a shop 190 to 340 m from the office, walk out, wait
                    "near"      the same, 40 to 130 m from it
     window.__lawTown = "river" (part of the town's name)
     window.__lawShot = async (name) => ...   called when somebody has got out near you (take the picture there)

   "office" also says who moves each man: his post, custody, an order, a thief he is after.
   It robs the counter through the game's own verb (cityRacket.rob) and touches no stars and
   no heat: what comes is what comes. Every five seconds: stars, heat, the car on its way, how
   far the nearest officers are ("*": the sheriff's own); at the end why each drive ended, and
   every hit you took: when, how hard, from whom, whether your gun was up.                    */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, g = C.game, what = window.__law || "far", T = F.towns.find((t) => t.name.toLowerCase().includes(window.__lawTown || "river")), p = F.lawPlan(T.id), A = C.city.arena;
  const step = window.__step || (async (s) => { if (window.__speed && __speed.step) __speed.step(Math.round(s * 60)); else await new Promise((r) => setTimeout(r, s * 1000)); }), D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), round = (n) => Math.round(n * 10) / 10;
  const look = (x, z) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = 0.05; } if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = y; }, put = (x, z) => { P.pos.set(x, C.cityGroundHeightAt ? C.cityGroundHeightAt(x, z) || 0 : 0, z); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P); };
  const cops = () => C.cityCops.filter((c) => !c.dead).map((c) => [Math.round(D(c.pos, P.pos)), c._office === T.id ? (c._post ? "*door" : "*") : ""]).sort((a, b) => a[0] - b[0]).slice(0, 5).map((q) => q.join("")).join(" "), S = () => F.lawPosts().get(T.id) || { men: [] };
  // who has this man's legs: his post, or whoever took him off it
  const who = (c) => !c ? "nobody" : [c._post ? "post" : "NO POST", c._custodyJob ? "custody " + c._custodyJob : "", c._order ? "order " + (c._order.kind || "?") + (c._order.target ? " of " + (c._order.target.name || "?") : "") : "", c.npcTarget ? "after " + (c.npcTarget.name || "?") : "", c.giveUp ? "going home" : "", c._duty ? "duty" : "", c.searchT > 0 ? "searching" : "", c.rage ? "rage" : "", c._leaving || c._leave ? "leaving" : "", c.state, Math.round((c.speed || 0) * 10) / 10 + " m/s"].filter(Boolean).join(", ");
  if (C.cityHour) C.cityHour(11.5); g.wanted = 0; g.heat = 0; P.hp = P.maxHp || 100; F.lawLog.length = 0; const log = [];
  if (what === "office") {
    const n = p.posts[0]; put(p.x + n.fx * 24, p.z + n.fz * 24); let both = null;
    for (let k = 0; k < 15; k++) { look(p.x, p.z); await step(2); const m = S().men.map((c, i) => c && !c.dead ? round(Math.hypot(c.pos.x - p.posts[i].x, c.pos.z - p.posts[i].z)) : null); log.push([(k + 1) * 2, m, S().car ? "car at the kerb" : S().coming ? "car " + Math.round(D(S().coming.pos, p.car)) + " m off" : "no car", S().men.map(who).join(" | ")]); if (both == null && m.length === 2 && m.every((d) => d != null && d < 1.2)) { both = (k + 1) * 2; if (window.__lawShot) await window.__lawShot("office"); } }
    return JSON.stringify({ what, town: T.name, office: p.name, bothAtTheDoorAfter: both, log });
  }
  const [lo, hi] = what === "near" ? [40, 130] : [190, 340], shops = A.shopLots.filter((l) => /^(food|clothing|barber|hardware|bar|pharmacy|electronics|pawn)$/.test(l.kind) && l.building && D({ x: l.cx, z: l.cz }, p) > lo && D({ x: l.cx, z: l.cz }, p) < hi).sort((a, b) => D({ x: a.cx, z: a.cz }, T) - D({ x: b.cx, z: b.cz }, T));
  let lot = null, way = null; for (const l of shops) { const w = C.cityErrand.wayIn(l); if (!w) continue; put(w.out.x, w.out.z); await step(6); if (l.building.vendor && !l.building.vendor.dead) { lot = l; way = w; break; } }
  if (!lot) return JSON.stringify({ what, error: "no shop with a keeper", tried: shops.length });
  // who hits you, with what, and what he may do by the book (city/law.js): every hit, for as long as the scene lasts
  const hits = [], t0 = C.now || 0, hurt = C.cityHurtPlayer, chain = C.cityCops.filter((c) => c.copRank).map((c) => c.copRank + (c.dead ? " dead" : ""));
  C.cityHurtPlayer = function (dmg, x, z, why, head, by) { if (hits.length < 40) hits.push([Math.round(((C.now || 0) - t0) / 100) / 10 + " s", Math.round((+dmg || 0) * 10) / 10, why || "-", by ? [by.kind, by.job, by.pos ? Math.round(D(by.pos, P.pos)) + " m" : "", by._law && by._law.roe, by._law && by._law.phase].filter(Boolean).join(", ") : "nobody named", "your gun " + (C.cityHasGun && C.cityHasGun() ? "yes" : "no") + (C.isAimingWeapon && C.isAimingWeapon() ? ", up" : ""), g._copsFiredUponT == null ? "no officer fired on" : "officer fired on " + Math.round(((C.now || 0) - g._copsFiredUponT) / 1000) + " s ago"]); return hurt.apply(this, arguments); };
  Object.assign(C.cityHurtPlayer, hurt);
  const c = way.counter || way.inside; put(c.x, c.z); const v = lot.building.vendor; look(v.pos.x, v.pos.z); await step(1.5); const before = { stars: g.wanted | 0, cash: g.cash }; C.cityRacket.rob(lot); await step(2); const o = way.out; put(o.x + (o.x - way.inside.x) * 0.8, o.z + (o.z - way.inside.z) * 0.8);
  const res = { what, town: T.name, shop: lot.building.name, office: Math.round(D(P.pos, p)), took: (g.cash || 0) - before.cash, starsAfter: g.wanted | 0, heat: Math.round(g.heat || 0), firstNear: null, busted: null }; let shot = false; look(p.x, p.z);
  for (let k = 0; k < 24; k++) {
    await step(5); const r = F.lawRuns().find((q) => q.town === T.id), t = (k + 1) * 5, near = C.cityCops.some((q) => !q.dead && !q._post && D(q.pos, P.pos) < 25);
    log.push([t, "stars " + (g.wanted | 0), "heat " + Math.round(g.heat || 0), r ? r.phase + " " + Math.round(D(r.car.pos, P.pos)) + " m at " + Math.round(Math.abs(r.car.v || 0)) + " m/s" : "-", cops(), "hp " + Math.round(P.hp)]);
    if (near && res.firstNear == null) res.firstNear = t; if (g.busted && res.busted == null) res.busted = t; if ((near || (r && r.phase === "out" && D(r.car.pos, P.pos) < 45)) && !shot) { shot = true; const q = r ? r.car.pos : C.cityCops.filter((q) => !q.dead && !q._post).sort((a, b) => D(a.pos, P.pos) - D(b.pos, P.pos))[0].pos; look(q.x, q.z); if (window.__lawShot) await window.__lawShot(what); }
    if (g.busted && t - res.busted > 6 || P.dead) break;
  }
  C.cityHurtPlayer = hurt; return JSON.stringify(Object.assign(res, { drives: F.lawLog.slice(), chain, hits, log }));
})()

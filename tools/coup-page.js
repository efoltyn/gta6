/* tools/coup-page.js — THE ARMY COMES FOR THE PRESIDENT, in the real page (city/presjunta.js, city/president_storm.js).
   Evaluated in the page with --origin president, one scene a call, window.__cp = the scene; every call steps the sim
   itself and gives numbers back. He sits in his office; nothing is set by hand but where the lens stands, and:
     road     (a fresh page) the coup begins; the two lorries on the access road, sixty metres from the gate
     gate     the first of them in the gate
     court    they have stopped; men climbing out over the tailgate
     door     a band at the first door they reach
     room     in the house. From here on his men have been told to stop (his own order, "Stop them"), so that he is found
              and not shot at; picture: over his shoulder at the first soldier who stands before him
     step     led out, on the step, the game's own lens
     after    twelve seconds later: who is President, what the news says
     turned   (a fresh page) the Secret Service is hardly his (loyalty 25): the gate opens, and some of his own come for him
     fight    (a fresh page) nobody is told to stop; until it is over, however it ends, or 45 s of your time
     more     (after fight) the rest of it, if it was not over
     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --origin president --file tools/coup-page.js --var __cp
       --scenes road,gate,court,door,room,step,after --params device=phone                                    */
(async () => {
  const C = window.CBZ, P = C.player, scene = window.__cp || "road", DT = 1 / 20, T0 = performance.now(), ST = C.presStorm, H = ST._H, JN = C.presJunta, J = JN._J, site = C.presidency.site(), D = site.security.doors, K = window.__cpK || (window.__cpK = { t: 0, said: [], news: [], hits: 0 });
  if (!K.hook) {
    K.hook = true; const h = C.cityHurtPlayer; C.cityHurtPlayer = function () { K.hits++; return h.apply(this, arguments); };
    if (C.speech && C.speech.phone) { const f = C.speech.phone; C.speech.phone = function (l) { K.said.push([Math.round(K.t), l]); return f.apply(this, arguments); }; }
    const O = C.presidentOffice; if (O && O.news) { const f = O.news; O.news = function (l) { K.news.push([Math.round(K.t), l]); return f.apply(this, arguments); }; }
  }
  const LIMIT = /^(fight|more)$/.test(scene) ? 45 : 17;                         // (a whole fight, all the way to its end)
  const wall = () => (performance.now() - T0) / 1000, step = async (n) => { for (let i = 0; i < n && wall() < LIMIT; i++) { C.stepSim(DT); K.t += DT; if (i % 30 === 29) await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (s, ok) => { for (let i = 0; i < s / DT && wall() < LIMIT; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), out = { scene, NOT_REACHED: null };
  const lens = async (x, y, z, lx, ly, lz) => { const c = C.cineCam; if (!c || (C.cineBusy && C.cineBusy())) return; Object.assign(c, { active: true, rigid: null, snap: true, x, y, z, lx, ly, lz }); await step(1); };
  const free = () => { if (C.cineCam && C.cineCam.active && !(C.cineBusy && C.cineBusy())) C.cineCam.active = false; }; free(); if (C.setFPS) C.setFPS(false);
  const G = site.gate, n = G.z > site.cz ? 1 : -1, first = () => J.cars[0] && J.cars[0].car, soldiers = () => C.cityPeds.filter((q) => q._presStorm && !q.dead);
  const finder = () => soldiers().filter((q) => !(q.ko > 0) && Math.abs(q.pos.y - P.pos.y) < 1 && d2(q.pos, P.pos) < 7 && !(C.wallBetween && C.wallBetween(q.pos.x, q.pos.z, P.pos.x, P.pos.z, P.pos.y + 1.4))).sort((a, b) => d2(a.pos, P.pos) - d2(b.pos, P.pos))[0];
  const over = async (p) => { const l = d2(p.pos, P.pos) || 1, ux = (p.pos.x - P.pos.x) / l, uz = (p.pos.z - P.pos.z) / l, y = P.pos.y + 1.7; for (const s of [0.7, -0.7, 0.3, -0.3]) { const x = P.pos.x - ux * 1.2 + uz * s, z = P.pos.z - uz * 1.2 - ux * s; if (!C.camClearDist || C.camClearDist(P.pos.x, y, P.pos.z, x, y, z, 0.2) >= Math.hypot(x - P.pos.x, z - P.pos.z) - 0.02) { await lens(x, y, z, p.pos.x, p.pos.y + 1.35, p.pos.z); return; } } };
  try {
    // (nothing has begun: no scene of what comes after it)
    if (K.dead && !/^(road|turned|fight)$/.test(scene)) throw new Error("the scene before it failed: " + K.dead);
    if (/^(road|turned|fight)$/.test(scene)) {
      C.cityHour(11); await step(6); const ss = C.politics && C.politics.instLoyalty ? C.politics.instLoyalty("ss") : null; if (scene === "turned" && C.politics.instNudge) C.politics.instNudge("ss", 25 - ss); if (scene !== "turned" && C.politics.instNudge && ss < 80) C.politics.instNudge("ss", 80 - ss); out.loyalty = C.politics.instLoyalty && Math.round(C.politics.instLoyalty("ss"));
      const M = C.milModels; if (M && M.load && !M.has("truck")) { try { await Promise.race([M.load(["truck"]), new Promise((r) => setTimeout(r, 6000))]); } catch (e) {} } out.lorryModel = !!(M && M.has && M.has("truck"));
      K.dead = null; out.can = JN.can(); if (!JN.start({ general: { name: "General Mensah" }, done: (kind, how) => (K.end = [kind, how]) })) throw new Error("they do not come: he is not at home, or a storm is on");
      await until(3, () => J.phase !== "call"); out.lorries = J.cars.filter((q) => !q.walk).length; out.way = Math.round(J.W.len);
      if (scene === "road") { if (!(await until(40, () => J.s > J.W.gate - 60))) out.NOT_REACHED = "not at the gate road"; const c = first(); if (c) await lens(G.x + 7, 2.1, G.z + n * 6, c.pos.x, 1.6, c.pos.z); }
      else if (scene === "turned") { if (!(await until(70, () => finder() || H.hold || K.end))) out.NOT_REACHED = "nobody came"; const p = finder(); if (p) { out.who = [p.job, p._turned ? "one of his own" : "a soldier"]; await over(p); } }
      else if (!(await until(300, () => K.end))) out.NOT_REACHED = "not over yet";
    } else if (scene === "gate") { if (!(await until(20, () => J.s > J.W.gate + 2))) out.NOT_REACHED = "not in the gate"; const c = first(); if (c) await lens(G.x + 9, 2.4, G.z - n * 15, c.pos.x, 1.7, c.pos.z); }
    else if (scene === "court") { if (!(await until(30, () => J.men.length > 7))) out.NOT_REACHED = "nobody got out"; const c = J.cars[1] && J.cars[1].car || first(); if (c) await lens(c.pos.x + 8.5, 2.2, c.pos.z + n * 9, c.pos.x, 1.3, c.pos.z + n * 3); }
    else if (scene === "door") { const b = () => H.bands && H.bands.find((q) => q.st === "door" || q.st === "in"); if (!(await until(70, b))) out.NOT_REACHED = "no band at a door"; await step(16); const q = b(), d = q ? q.door : D.mansion; await lens(d.x - d.nx * 10 + d.nz * 6, 2.3, d.z - d.nz * 10 - d.nx * 6, d.x, 1.4, d.z); out.door = d.name; }
    else if (scene === "room") { H.truce = true; H.mean = "take"; H.will = Math.max(H.will || 0, 0.9); if (!(await until(120, () => finder() || H.hold || K.end))) out.NOT_REACHED = "nobody came to him"; await step(4); const p = finder() || (H.hold && H.hold.a); if (p) { out.finder = p.name + ", " + d2(p.pos, P.pos).toFixed(1) + " m"; await over(p); } }
    else if (scene === "step") { if (!(await until(110, () => H.phase === "out" || K.end))) out.NOT_REACHED = "not on the step"; await step(30); out.lens = ST._shot && ST._shot(); }
    else if (scene === "after") { await until(30, () => K.end); await step(240); }
    else if (scene === "more") { if (!(await until(300, () => K.end))) out.NOT_REACHED = "not over yet"; }
    else throw new Error("no such scene");
  } catch (e) { if (scene === "road") K.dead = String(e && e.message || e); out.NOT_REACHED = String(e && e.message || e); out.stack = String(e && e.stack || "").split("\n").slice(0, 4); }
  const cur = C.presidency.current(), hs = ST.house(); Object.assign(out, { moment: !out.NOT_REACHED, t: Math.round(K.t), junta: JN.state(), end: K.end || null, alive: !P.dead, hp: Math.round(P.hp), president: cur && cur.name, he: cur && cur.kind, held: !!H.hold, bands: hs && hs.bands, storm: hs && hs.log, his: H.guards, hits: K.hits, said: K.said.slice(-6), news: K.news.slice(-6), wall: +wall().toFixed(1) });
  return JSON.stringify(out);
})()

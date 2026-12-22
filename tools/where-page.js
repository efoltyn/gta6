/* tools/where-page.js: WHERE HAS IT GONE? A thing was built and is not in the
   picture. One expression, returns JSON; the world is stepped, not waited for.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --file tools/where-page.js --var __where \
          --scenes foundry [--params "cfg_FOUNDRY_WORKS=1"]

     foundry      everything named foundry-, works- ;  capeharbor   cape-, diegetic-sign near its main street
   At three moments (`start`: where the page began; `town`: stood in the town until it is built;
   `view`: at the spot the picture is taken from) for each such thing:
     where     its parents by name, "(off)" after one that is not shown; "NOT IN THE SCENE" if they do not end there
     tris, ball (x, y, z, radius in the world), hid (by farcull), drawn (did the renderer draw it in the last frame)
   and for every streamed job that holds one: its name, state, rect, and what it holds. */
(async () => {
  const C = window.CBZ, T = window.THREE, P = C.player, id = String(window.__where || "foundry"), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), out = { asked: id };
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await sleep(200);
  const RE = id === "foundry" ? /^(foundry-|works-)/ : /^(cape-|diegetic-sign$)/, at = C.worldPlan.places[id].at, view = (C.harbourViews || {})[id] || [at[0], 2, at[1], at[0] + 1, 2, at[1]], R = C.renderer, cam = C.camera;
  const raf = window.requestAnimationFrame; let cb = null; window.requestAnimationFrame = (f) => { cb = f; return 0; }; let look = null; C.onAlways(9999, () => { P.hp = P.maxHp || 100; if (C.game) C.game.wanted = 0; if (look) { cam.position.set(look[0], look[1], look[2]); cam.lookAt(look[3], look[4], look[5]); cam.updateMatrixWorld(true); } });
  const drawn = new Set(); let rec = false; const rb = R.renderBufferDirect; R.renderBufferDirect = function (c, s, g, m, o) { if (rec) drawn.add(o); return rb.apply(this, arguments); };
  const step = async (n, x, z) => { for (let i = 0; i < n; i++) { if (x != null) { P._aircraft = null; P.driving = false; P.pos.x = x; P.pos.z = z; P.pos.y = (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0) + 0.02; P.vy = 0; } C.hitstop = C.slowmo = 0; C.stepSim(1 / 30); if (i % 10 === 9) { R.render(C.scene, cam); await sleep(0); } } };
  const ball = new T.Sphere(), r = Math.round, jobs = () => C.streamJobs || [];
  const say = (o) => { const w = []; let p = o.parent, end = o; for (; p; p = p.parent) { w.push((p.name || p.type) + (p.visible ? "" : " (off)")); end = p; } const g = o.geometry; let b = "?"; try { if (!g.boundingSphere) g.computeBoundingSphere(); ball.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); b = [ball.center.x, ball.center.y, ball.center.z, ball.radius].map(r).join(","); } catch (e) { b = "no ball: " + e.message; }
    return [o.name || o.type, o.visible ? "" : "(off)", end === C.scene ? "" : "NOT IN THE SCENE", "tris " + r((g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3), "ball " + b, "mat " + (o.material ? o.material.type + (o.material.visible ? "" : " off") + " op" + o.material.opacity : "?"), "layers " + o.layers.mask, o._cbzFarcullHid ? "hid" : "", C.farcullHides && C.farcullHides(o) ? "farcull" : "", drawn.has(o) ? "DRAWN" : "not drawn", "in " + w.join(" < ")].filter(Boolean).join(" | "); };
  const near = (o) => { const e = o.matrixWorld.elements; return !/^diegetic/.test(o.name) || Math.hypot(e[12] - 507, e[14] - 2943) < 30; };
  const moment = (name) => { rec = true; drawn.clear(); R.render(C.scene, cam); rec = false; const seen = new Set(), L = []; const take = (o) => { if ((o.isMesh || o.isPoints) && RE.test(o.name || "") && near(o) && !seen.has(o)) { seen.add(o); L.push(o); } }; C.scene.traverse(take); const J = [];
    jobs().forEach((j, i) => { let k = 0; for (const it of j.objs || []) if (it.o) it.o.traverse((o) => { if ((o.isMesh || o.isPoints) && RE.test(o.name || "") && near(o)) { k++; take(o); } if (/^batch-/.test(o.name || "") && j.rect && at[0] > j.rect.minX - 300 && at[0] < j.rect.maxX + 300 && at[1] > j.rect.minZ - 300 && at[1] < j.rect.maxZ + 300 && /^pruned/.test(j.name || "")) take(o); }); const Q = j.rect; if (k || (/^pruned|foundry|minicities/.test(j.name || "") && Q && Q.minX < view[0] + 200 && Q.maxX > view[0] - 200 && Q.minZ < view[2] + 200 && Q.maxZ > view[2] - 200)) J.push(i + " " + j.name + " " + j.state + (j.fn ? " (a builder)" : "") + " rect " + (Q ? [Q.minX, Q.maxX, Q.minZ, Q.maxZ].map(r).join(",") : "-") + (j.cells ? " cells " + j.cells.length : "") + " of these " + k + " holds " + (j.objs || []).slice(0, 14).map((it) => (it.o.name || it.o.type) + (it.o.parent ? "" : "(detached)") + (it.o.visible ? "" : "(off)")).join(", ")); });
    out[name] = { player: [r(P.pos.x), r(P.pos.z)], things: L.map(say), jobs: J }; };
  try { moment("start"); await step(420, at[0], at[1]); moment("town"); look = view; await step(240, view[0], view[2]); moment("view"); // asked outright, with the reason if it refuses; and what the page was told since it opened
    try { C.streamTick(true); out.forced = "no error"; } catch (e) { out.forced = String(e.stack || e).replace(/\?v=[^:)]*|https?:\/\/[^/]*\//g, "").slice(0, 900); } await step(30, view[0], view[2]); moment("forced1"); out.streamStats = { adds: (C.streamStats.adds || []).slice(-40), stats: Object.assign({}, C.streamStats, { adds: undefined, slow: undefined, worst: undefined }), prune: C.slicePruneResult && Object.assign({}, C.slicePruneResult) };
    out.works = C._foundryWorks || null; out.cull = [C.cityCullRadius, C.farcullStats ? C.farcullStats() : null]; } finally { R.renderBufferDirect = rb; window.requestAnimationFrame = raf; if (cb) raf.call(window, cb); }
  return JSON.stringify(out, null, 1);
})()

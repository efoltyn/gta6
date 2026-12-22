/* tools/outfits-page.js: THE WARDROBE, IN THE REAL PAGE.

   One expression that returns JSON (await it), for whoever has the browser:
   index.html?mode=city&seed=90210, after PLAY. It finds an open stretch of
   pavement, puts real people (cityMakePed, dressed by the city's own casting)
   in front of you and leaves the camera on them. They are held: they stand,
   walk or sit where the picture wants them. Pick a scene first:

     window.__fc = "camp"      six who sleep rough, midnight, 6 m
                   "campday"   the same by day
                   "corner"    two crews of five and a boss, 30 m
                   "crews"     one of each crew, 9 m
                   "suit"      suits from the front, 5 m
                   "suitwalk"  the same, walking at you
                   "sit"       long coats, a suit, an apron, sitting, 5 m
                   "militants" the eight and their commander, 60 m, night (your lights are yours to put on)
                   "law"       the six ranks, traffic, riot
                   "trades"    cook, clerk, builder, medic, fire, post, teller, doctor
                   "stage"     the dancers
                   "street"    forty people of every kind walking about, and the
                               frame time over 240 frames (out.ms: median, worst tenth)
   The JSON's "seen" says how many of them are in the picture, "lost" where the others are
   (across, up, in front, shown, still in the city's list).      */
(async () => {
  const C = window.CBZ, A = C.city.arena, P = C.player, scene = window.__fc || "street", out = { scene }, raf = () => new Promise((r) => requestAnimationFrame(r)), wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const floor = (x, z) => { try { const y = C.floorAt ? +C.floorAt(x, z, 3) : 0; return isFinite(y) ? y : 0; } catch (e) { return 0; } };
  // the last scene's people go home
  const S = window.__held || (window.__held = { list: [], on: false });
  for (const p of S.list) { const i = C.cityPeds.indexOf(p); if (i >= 0) C.cityPeds.splice(i, 1); if (p.group && p.group.parent) p.group.parent.remove(p.group); } S.list.length = 0;
  if (!S.on) { S.on = true; C.onUpdate(99, (dt) => { for (const p of S.list) { const v = p.__v || 0; if (v) { const y = p.group.rotation.y; p.pos.x += Math.sin(y) * v * dt; p.pos.z += Math.cos(y) * v * dt; if (p.__home && Math.hypot(p.pos.x - p.__home.x, p.pos.z - p.__home.z) > p.__far) { if (p.__back) { p.pos.x = p.__home.x; p.pos.z = p.__home.z; } else p.group.rotation.y += Math.PI; } } p.pos.y = floor(p.pos.x, p.pos.z); p.group.position.set(p.pos.x, p.pos.y, p.pos.z); if (p.char) { p.char.sitting = !!p.__sit; try { C.animChar(p.char, v, dt); } catch (e) { out.err = String(e); } } } });
    // the camera is held (it hung on you, and you could be run over, wake up at home and take it along); you stand behind it, unhurt, unseen
    C.onAlways(9999, () => { const q = S.cam; if (!q || !C.camera) return; if (P.maxHp) P.hp = P.maxHp; P.pos.set(q.you[0], q.you[1], q.you[2]); P.vy = 0; if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false; C.camera.position.set(q.eye[0], q.eye[1], q.eye[2]); C.camera.lookAt(q.at[0], q.at[1], q.at[2]); C.camera.updateMatrixWorld(true); }); }
  S.cam = null;
  const night = /^(camp|militants)$/.test(scene); if (C.dayPhase) C.dayPhase(night ? 0.75 : 0.25);
  if (C.game) C.game.wanted = 0; if (C.cityClosePhone) C.cityClosePhone();
  /* AN OPEN STRETCH: pavement downtown with nothing solid 9 m wide and as long as
     the scene needs, all on one level. A place far off has no walls yet, so each
     candidate is gone to first and asked when it stands. */
  const deep = { corner: 34, militants: 64 }[scene] || 16, free = (x, z, y) => { try { return !C.solidNear(x, y + 1, z, 0.8, 0.8); } catch (e) { return true; } }, home = S.home || (S.home = { x: P.pos.x, z: P.pos.z });
  const open = (q) => { const y0 = floor(q.x, q.z); for (let a = 0; a < 16; a++) { const y = a * Math.PI / 8, dx = Math.sin(y), dz = Math.cos(y); let ok = true; for (let d = 1; d <= deep && ok; d += 1.5) for (const s of [-4.5, -2.2, 0, 2.2, 4.5]) { const x = q.x + dx * d - dz * s, z = q.z + dz * d + dx * s; if (Math.abs(floor(x, z) - y0) > 0.6 || !free(x, z, y0)) { ok = false; break; } } if (ok) return { x: q.x, z: q.z, y }; } return null; };
  const stand = async (q, t) => { for (const k of [0, 1]) { P.pos.set(q.x, floor(q.x, q.z) + 0.05, q.z); P.vy = 0; P.vx = P.vz = 0; if (P.maxHp) P.hp = P.maxHp; await wait(k ? t : 0.3); } P.pos.set(q.x, floor(q.x, q.z), q.z); };
  let at = S.at && S.at.deep >= deep ? S.at : null; if (at) await stand(at, 1);
  for (let k = 0; k < 24 && !at; k++) { let q = null; for (let n = 0; n < 400 && !q; n++) { const c = A.randomSidewalkPoint ? A.randomSidewalkPoint() : { x: home.x, z: home.z }; if (Math.hypot(c.x - home.x, c.z - home.z) < 700 && open(c)) q = c; } if (!q) break; await stand(q, 2.5); at = open(q); if (at) S.at = Object.assign(at, { deep }); }
  out.open = !!at; at = at || { x: P.pos.x, z: P.pos.z, y: 0 }; await stand(at, 0.5);
  const F = [Math.sin(at.y), Math.cos(at.y)], R = [-F[1], F[0]], place = (d, s) => ({ x: at.x + F[0] * d + R[0] * s, z: at.z + F[1] * d + R[1] * s });
  let seed = 7; const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const put = (d, s, opts, how) => { const q = place(d, s), p = C.cityMakePed(q.x, q.z, rng, Object.assign({ aggr: 0.1, armed: false, cash: 5 }, opts)); if (!p) return null; A.root.add(p.group); C.cityPeds.push(p); p.controlled = true; p.pos.y = floor(q.x, q.z); Object.assign(p, how); if (opts.rank) p.copRank = opts.rank; p.group.rotation.y = at.y + Math.PI + ((how && how.turn) || 0); p.__home = { x: q.x, z: q.z }; p.__far = (how && how.far) || 6; S.list.push(p); return p; };
  const wear = (p, rec) => { if (p && rec) { p._wornOutfit = rec; C.cityRedressPed(p); } }, cat = C.cityOutfitCatalog(), line = (n, i, gap) => (i - (n - 1) / 2) * gap, look = (d) => { const y = floor(at.x, at.z); if (C.cam) { C.cam.yaw = at.y + Math.PI; C.cam.pitch = 0.05; } S.cam = { eye: [at.x, y + 1.65, at.z], at: [at.x + F[0] * d, floor(at.x + F[0] * d, at.z + F[1] * d) + (d > 20 ? 1.3 : 0.95), at.z + F[1] * d], you: [at.x - F[0] * 2.5, y, at.z - F[1] * 2.5] }; };
  const vag = { archetype: "vagrant", job: "panhandling" }, gangs = (C.CITY.gangs || []).map((g) => g.id);
  if (scene === "camp" || scene === "campday") for (let i = 0; i < 6; i++) put(6 + (i % 2) * 1.4, line(6, i, 1.15), vag, { turn: line(6, i, 0.16), __v: i === 4 ? 0.7 : 0, far: 2 });
  else if (scene === "corner") { for (const [g, s0] of [[gangs[1] || gangs[0], -3.4], [gangs[3] || gangs[0], 3.4]]) for (let i = 0; i < 5; i++) put(29 + (i % 3), s0 + line(5, i, 1.0), { gang: g, job: "gang member" }, { turn: line(5, i, 0.5) }); put(28, 0, { gang: gangs[0], job: "gang boss" }); }
  else if (scene === "crews") gangs.forEach((g, i) => put(9 + (i % 2) * 1.6, line(gangs.length, i, 0.85), { gang: g, job: "gang member" }));
  else if (scene === "suit" || scene === "suitwalk") ["executive", "lawyer", "chief of staff", "bodyguard", "senator"].forEach((job, i) => put(scene === "suit" ? 5 : 11, line(5, i, 1.1), { job }, scene === "suit" ? {} : { __v: 1.3, far: 7, __back: true }));
  else if (scene === "sit") { put(5, -2.6, vag, { __sit: 1 }); put(5, -1.3, { gang: gangs[0], job: "gang boss" }, { __sit: 1, turn: 0.5 }); put(5, 0, { job: "executive" }, { __sit: 1 }); put(5, 1.3, { job: "vendor" }, { __sit: 1, turn: -0.5 }); put(5, 2.6, { gang: gangs[4] || gangs[0], job: "gang member" }, { __sit: 1, turn: -0.9 }); }
  else if (scene === "militants") { for (let i = 0; i < 8; i++) put(60 + (i % 3), line(8, i, 1.5), { archetype: "militant" }); put(58, 0, { archetype: "militant", job: "militant commander" }); }
  else if (scene === "law") { [null, "corporal", "sergeant", "lieutenant", "captain", "chief"].forEach((rank, i) => wear(put(7, line(8, i, 1.05), { job: "police officer" }), C.cityOutfitFor({ cop: true, rank, band: "adult" }))); ["traffic police", "riot police"].forEach((job, i) => put(7, line(8, 6 + i, 1.05), { job })); }
  else if (scene === "trades") ["line cook", "clerk", "construction worker", "paramedic", "firefighter", "mail carrier", "bank teller", "doctor", "nurse", "mechanic"].forEach((job, i) => put(7, line(10, i, 0.95), { job }));
  else if (scene === "stage") for (let i = 0; i < 8; i++) put(6.5, line(8, i, 1.25), { job: "dancer", gender: i % 4 === 3 ? "m" : "f" });
  else { const kinds = [vag, ...gangs.map((g) => ({ gang: g, job: "gang member" })), { job: "executive" }, { job: "vendor" }, { job: "construction worker" }, { archetype: "militant" }]; for (let i = 0; i < 40; i++) put(4 + (i % 8) * 1.6, line(5, (i / 8) | 0, 1.7), kinds[i % kinds.length], { __v: 0.9 + 0.1 * (i % 5), turn: i * 2.4, far: 4 }); }
  look({ corner: 30, militants: 60, sit: 5, suit: 5, camp: 6.6, campday: 6.6, crews: 9.8, street: 9 }[scene] || 7); await wait(2.5);
  out.people = S.list.map((p) => (p._castFit || "?") + (p.char && p.char._wornKit ? ":" + p.char._wornKit.userData.kind : ""));
  // who is in the picture: in front of the lens, and nothing above him in the tree switched off
  { const v = new window.THREE.Vector3(), cm = C.camera; cm.updateMatrixWorld(true); const inv = cm.matrixWorldInverse.copy(cm.matrixWorld).invert(), lost = []; let seen = 0;
    for (const p of S.list) { v.set(p.pos.x, p.pos.y + 1, p.pos.z).applyMatrix4(inv); const front = v.z < 0; v.applyMatrix4(cm.projectionMatrix); let on = p.group.visible, top = p.group; while (top.parent) { top = top.parent; on = on && top.visible; } if (front && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && on && top === (C.scene || top)) seen++; else lost.push([+v.x.toFixed(2), +v.y.toFixed(2), front ? 1 : 0, on ? 1 : 0, C.cityPeds.includes(p) ? 1 : 0]); }
    out.seen = seen + " of " + S.list.length; if (lost.length) out.lost = lost.slice(0, 6); out.y = +floor(at.x, at.z).toFixed(2); out.eye = cm.position.toArray().map((n) => +n.toFixed(1)); }
  if (scene === "street") { const T = []; let t0 = performance.now(); for (let i = 0; i < 240; i++) { await raf(); const t = performance.now(); T.push(t - t0); t0 = t; } T.sort((a, b) => a - b); out.ms = [T[120].toFixed(1), T[216].toFixed(1)]; try { out.draws = C.renderer.info.render.calls; } catch (e) {} }
  return JSON.stringify(out);
})()

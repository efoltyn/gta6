/* tools/people-sets-page.js: WHAT THE PEOPLE OF A STREET ARE DRAWN AS, set by
   set. One expression, returns JSON; time is stepped, a scene is over in
   seconds, and nothing of the game is changed.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --file tools/people-sets-page.js --var __sets \
          --scenes a,b [--params "device=phone"]

     a   28,-700 looking up the street (downtown A)      b   the same place, looking back
     X_Z_DX_DZ   anywhere else

   sets    every set of body parts that is drawn: its shape (points, triangles),
           how many of it, whether it casts a shadow, and `look`: the number of
           its material in `looks`, that is everything but the shape
   looks   one line for each: what makes two sets of the same shape two draws
   own     the parts of people that draw themselves, and why
   world   what the rest of the picture is drawn by, most draws first
   calls   what the renderer counted for the whole frame, with and without people */
(async () => {
  const C = window.CBZ, T = window.THREE, P = C.player, s = String(window.__sets || "a"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await sleep(200);
  const n = s.split("_").map(Number), [x, z, dx, dz] = n.length === 4 && n.every(isFinite) ? n : s === "b" ? [28, -700, -1, 0] : [28, -700, 1, 0], raf = window.requestAnimationFrame; let cb = null; window.requestAnimationFrame = (f) => { cb = f; return 0; };
  if (C.dayPhase) C.dayPhase(0.22);
  const R = C.renderer, cam = C.camera, aim = () => { const y = P.pos.y; cam.position.set(x, y + 1.65, z); cam.lookAt(x + dx * 20, y + 1.2, z + dz * 20); cam.updateMatrixWorld(true); };
  if (!window.__setsAim) { window.__setsAim = { f: null }; C.onAlways(95.5, () => { P.hp = P.maxHp || 100; if (C.game) C.game.wanted = 0; if (window.__setsAim.f) window.__setsAim.f(); }); } window.__setsAim.f = aim;
  try {
    for (let i = 0; i < 240; i++) { P._aircraft = null; P.driving = false; P.pos.x = x; P.pos.z = z; P.pos.y = (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0) + 0.02; P.vy = 0; C.hitstop = C.slowmo = 0; C.stepSim(1 / 30); if (i % 10 === 9) { R.render(C.scene, cam); await sleep(0); } }
    const auto = R.info.autoReset, frame = () => { R.info.autoReset = false; R.info.reset(); R.render(C.scene, cam); const q = { calls: R.info.render.calls, kTris: Math.round(R.info.render.triangles / 1000) }; R.info.autoReset = auto; return q; };
    frame(); const all = frame(), group = C.scene.children.find((o) => o.name === "city-ped-instances"), out = { scene: s, device: C.deviceClass, calls: all, people: (C.cityPeds || []).length + (C.cityCops || []).length };
    const looks = new Map(), sets = [], hex = (c) => c ? "#" + c.getHexString() : "-", look = (m, o) => [m.type.replace("Mesh", "").replace("Material", ""), m.map ? (m.customProgramCacheKey && /page/.test(m.customProgramCacheKey()) ? "page" : "map") + m.map.id : "plain", "emis " + (m.emissive ? hex(m.emissive) + "*" + (+(m.emissiveIntensity || 0)).toFixed(1) : "-"), "rough " + m.roughness, "metal " + m.metalness, "alphaTest " + m.alphaTest, "side " + m.side, m.transparent ? "see-through " + m.opacity : "", m.flatShading ? "flat" : "", m._cbzLook ? "look" : "", m.fog === false ? "nofog" : "", m.depthWrite ? "" : "nodepth", o.receiveShadow ? "recv" : "norecv", "order " + o.renderOrder].filter(Boolean).join(", ");
    for (const o of group ? group.children : []) { if (!o.visible || !o.count) continue; const g = o.geometry, k = look(o.material, o); if (!looks.has(k)) looks.set(k, { n: looks.size, sets: 0, parts: 0 }); const L = looks.get(k); L.sets++; L.parts += o.count; sets.push({ shape: (g.name || g.uuid.slice(0, 6)).slice(0, 34), points: g.attributes.position.count, tris: (g.index ? g.index.count : g.attributes.position.count) / 3, parts: o.count, casts: o.castShadow, look: L.n, attrs: Object.keys(g.attributes).filter((a) => !/position|normal|^uv$|color|pinUv/.test(a)).join() || undefined }); }
    out.setsDrawn = sets.length; out.looks = [...looks].map(([k, v]) => v.n + ": " + v.sets + " sets, " + v.parts + " parts, " + k); out.sets = sets.sort((a, b) => a.look - b.look || b.tris * b.parts - a.tris * a.parts).map((q) => JSON.stringify(q).replace(/["{}]/g, ""));
    if (C.crowdAudit) { const A = C.crowdAudit((C.cityPeds || []).concat(C.cityCops || [])); out.own = { colour: A.colour, shadow: A.shadow, parts: A.parts, why: A.why, tier: A.tier }; out.world = A.worldTop; }
    const seen = []; for (const p of (C.cityPeds || []).concat(C.cityCops || [], group ? [{ char: { group } }] : [])) { const g = p && p.char && p.char.group; if (g && g.visible) { g.visible = false; seen.push(g); } } out.callsWithoutPeople = frame(); for (const g of seen) g.visible = true;
    return JSON.stringify(out, null, 1);
  } finally { window.__setsAim.f = null; window.requestAnimationFrame = raf; if (cb) raf.call(window, cb); }
})()

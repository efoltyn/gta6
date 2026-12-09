/* ANIMAL BODIES, JUMPS AND PET ORDERS — before/after in Gang City.

   Owner 2026-12-09: "add mesh colliders to animals and also make it so they
   can jump and also make it so you have interaction options to pet and feed
   if you have food and once you make it loyal you can tell it to sit and then
   to stay after it sits, and it follows you otherwise everywhere".

   One open, flat test yard is found off a road. Two solids are built there as
   real mesh colliders (CBZ.solidFromMesh): a 3 m wall in lane A and a 0.8 m
   fence in lane B. Every number is measured from the live sim (stepSim at
   1/30 s); nothing is posed.

     wall     a tamed deer follows you; you stand behind the wall
     jump     a tamed deer follows you across the fence (trail = its path)
     bodies   you walk into a standing horse for 1.5 s
     shots    rounds at a horse and a rabbit: leg gap, body, head, over
              the back. BEFORE = the human sphere stack fpsmode used
              (head 1.5 m, torso 1.0 m, legs 0.46 m, r 0.6); AFTER = the mesh.
     orders   a wild deer with food: the card, Feed to tame, the tamed card,
              Sit, the card while sitting, Stay, then you walk 25 m off.
     sitonly  told only to Sit, it gets up and follows when you walk off. */

const subjects = [
  { id: "wall", label: "1. A deer meets a 3 m wall", focus: "Tamed deer follows you; you stand behind a 3 m x 12 m wall. It should stop at the wall, not pass through it." },
  { id: "jump", label: "2. A deer jumps a 0.8 m fence", focus: "Tamed deer follows you across a 0.8 m x 12 m fence. Yellow line = the path of its body over 5 s." },
  { id: "bodies", label: "3. You walk into a horse", focus: "The horse is told to stay; you walk straight at its centre at 2.1 m/s for 1.5 s. You should stop at its side, not walk into it." },
  { id: "shots", label: "4. Shots at a horse and a rabbit", focus: "Green = the round hits the animal, red = miss, white dot = where it hits. Leg gap and over-the-back should miss. Body and head should hit." },
  { id: "orders", label: "5. Feed, Pet, Sit, Stay", focus: "Wild deer with food in your pockets: the card, Feed until tamed, Sit, then Stay; then you walk 25 m away." },
  { id: "sitonly", label: "6. Sit without Stay", focus: "Told only to Sit: when you walk 25 m away it gets up and follows you." },
];

async function stage(input) {
  const CBZ = window.CBZ, T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "engine" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budget, step) => {
    const end = Date.now() + budget;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(step || 250); }
    return false;
  };
  const sub = input.subject;
  let S = window.__abp;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return false;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.4);
    for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30);
    // an open, flat yard: 26 x 34 m free of colliders, ground within 0.25 m
    const A = CBZ.city.arena;
    const probe = { x: 0, y: 0, z: 0 };
    const free = (x, z, y) => { probe.x = x; probe.y = y; probe.z = z; CBZ.collide(probe, 0.6, y + 0.1, y + 3); return Math.abs(probe.x - x) + Math.abs(probe.z - z) < 1e-3; };
    let spot = null;
    for (let t = 0; t < 400 && !spot; t++) {
      const rp = A.randomRoadPoint ? A.randomRoadPoint() : null;
      if (!rp) continue;
      for (const off of [22, -22, 30, -30]) {
        const x0 = rp.x + off, z0 = rp.z;
        const y0 = CBZ.floorAt(x0, z0);
        let ok = isFinite(y0);
        for (let gx = -6; ok && gx <= 20; gx += 2) for (let gz = -8; ok && gz <= 30; gz += 2) {
          const y = CBZ.floorAt(x0 + gx, z0 + gz);
          if (!isFinite(y) || Math.abs(y - y0) > 0.25 || !free(x0 + gx, z0 + gz, y)) ok = false;
        }
        if (ok) { spot = { x: x0, z: z0, y: y0 }; break; }
      }
    }
    if (!spot) return { ok: false, err: "no open yard" };
    // the two solids, built as drawn meshes and measured into colliders
    const mk = (w, h, d, x, z, color) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshLambertMaterial({ color }));
      m.position.set(x, CBZ.floorAt(x, z) + h / 2, z);
      CBZ.scene.add(m); m.updateMatrixWorld(true);
      if (CBZ.solidFromMesh) CBZ.solidFromMesh(m, { tag: "abp" });
      return m;
    };
    const wall = mk(0.4, 3, 12, spot.x + 4, spot.z, 0x8a8f96);
    const fence = mk(0.4, 0.8, 12, spot.x + 4, spot.z + 16, 0x9b6b3d);
    const overlay = document.createElement("div");
    overlay.id = "__abpOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    const sp = CBZ.WILDLIFE_SPECIES || {};
    const pickId = (re) => { for (const k in sp) if (re.test(k) && !sp[k].aquatic) return k; return null; };
    S = window.__abp = {
      spot, wall, fence, overlay, made: [], deco: [],
      deer: pickId(/whitetail_deer/) || pickId(/deer/), horse: pickId(/^horse$/) || pickId(/horse/), rabbit: pickId(/cottontail_rabbit/) || pickId(/rabbit/),
    };
  }
  const g = CBZ.game, P = CBZ.player, sx = S.spot.x, sz = S.spot.z;
  const step = (n) => { for (let i = 0; i < n; i++) { if (g.state !== "playing") g.state = "playing"; CBZ.stepSim(1 / 30); } };
  // clear the last subject
  for (const a of S.made) { if (!a) continue; a.tamed = false; a.dead = true; a.skinT = 0; if (a.group) { a.group.visible = false; a.group.position.set(-9000, -60, -9000); } }
  S.made.length = 0;
  for (const o of S.deco) CBZ.scene.remove(o);
  S.deco.length = 0;
  g.wanted = 0; if (P) { P.dead = false; P.hp = P.maxHp || 100; P.driving = false; }
  const place = (x, z) => { P.pos.x = x; P.pos.z = z; P.pos.y = CBZ.floorAt(x, z); if (P.vel) P.vel.set && P.vel.set(0, 0, 0); P.vy = 0; };
  const spawn = (id, x, z, heading) => {
    const a = CBZ.cityWildlifeSpawnAt ? CBZ.cityWildlifeSpawnAt(id, x, z) : null;
    if (!a) return null;
    S.made.push(a);
    a.heading = heading || 0; a.faceH = a.heading;
    if (CBZ.faceAnimalHeading) CBZ.faceAnimalHeading(a, a.heading);
    a.group.position.y = CBZ.floorAt(x, z);
    return a;
  };
  const tame = (a) => { a.tamed = true; a.petName = "Test"; a.stay = false; a.sitCmd = false; a.state = "wander"; a.alarm = 0; };
  const metrics = {}, facts = {};
  const cam = CBZ.camera;
  let look = null;
  const line = (pts, color) => {
    const geo = new T.BufferGeometry().setFromPoints(pts);
    const l = new T.Line(geo, new T.LineBasicMaterial({ color, depthTest: false }));
    l.renderOrder = 999; CBZ.scene.add(l); S.deco.push(l); return l;
  };
  const dot = (p, color, r) => {
    const m = new T.Mesh(new T.SphereGeometry(r || 0.06, 10, 8), new T.MeshBasicMaterial({ color, depthTest: false }));
    m.position.copy(p); m.renderOrder = 1000; CBZ.scene.add(m); S.deco.push(m); return m;
  };
  const boxOf = (a) => new T.Box3().setFromObject(a.group, false);
  const has = !!CBZ.animalBody;
  facts.module = has ? "animal_body.js" : "(none)";

  if (sub.id === "wall" || sub.id === "jump") {
    const lane = sub.id === "wall" ? sz : sz + 16;
    const solid = sub.id === "wall" ? S.wall : S.fence;
    const a = spawn(S.deer, sx - 2, lane, 0);
    if (!a) return { ok: false, err: "no deer" };
    tame(a);
    place(sx + 11, lane);
    step(4);
    const sb = new T.Box3().setFromObject(solid);
    let seenAir = 0, seenMaxY = 0, pen = 0, lift = 0, minX = Infinity, inside = 0, crossZ = null;
    const trail = [];
    for (let f = 0; f < 150; f++) {
      step(1);
      place(sx + 11, lane);
      const gp = a.group.position, gy = CBZ.floorAt(gp.x, gp.z);
      lift = Math.max(lift, gp.y - gy);
      if (a._abody && a._abody.air) { seenAir++; seenMaxY = Math.max(seenMaxY, gp.y - gy); }
      trail.push(new T.Vector3(gp.x, gp.y + 0.9, gp.z));
      const b = boxOf(a);
      // body box below the top of the solid, overlapping it: how deep
      if (b.min.y < sb.max.y - 0.05 && b.max.z > sb.min.z && b.min.z < sb.max.z) {
        const ox = Math.min(b.max.x, sb.max.x) - Math.max(b.min.x, sb.min.x);
        if (ox > 0) pen = Math.max(pen, Math.min(ox, b.max.x - b.min.x));
      }
      minX = Math.min(minX, gp.x);
      // the body's centre inside the solid's footprint (its own collider, not a box overlap)
      if (gp.x > sb.min.x && gp.x < sb.max.x && gp.z > sb.min.z && gp.z < sb.max.z && gp.y - gy < sb.max.y - gy - 0.05) inside++;
      if (crossZ === null && gp.x > sb.max.x) crossZ = gp.z - lane;
    }
    const gp = a.group.position;
    void pen;
    if (sub.id === "jump") { metrics.jumpLiftCm = Math.round(lift * 100); metrics.crossedFence = gp.x > sx + 4.5 ? 1 : 0; }
    else metrics.passedWall = gp.x > sx + 4.5 ? 1 : 0;
    facts.deerX = (gp.x - (sx + 4)).toFixed(2) + " m past the solid's centre line";
    facts.lift = (lift * 100).toFixed(0) + " cm";
    metrics[sub.id === "wall" ? "framesInsideWall" : "framesInsideFence"] = inside;
    facts.crossedAt = crossZ === null ? "never crossed" : ("z " + crossZ.toFixed(1) + " m from lane centre (solid ends at +/-6)");
    if (has) facts.jumps = (a._abody && a._abody.jumps) || 0;
    if (has) { const st = a._abody || {}; facts.probe = JSON.stringify(CBZ.animalBody.stats().lastProbe || null); facts.flight = st.airF ? (st.airF + " frames in the air, peak " + Math.round((st.peak || 0) * 100) + " cm") : "never left the ground"; }
    line(trail, 0xffd23a);
    look = { at: new T.Vector3(sx + 4, CBZ.floorAt(sx + 4, lane) + 1, lane), from: new T.Vector3(sx + 2, CBZ.floorAt(sx, lane) + 4.2, lane - 11) };
  }

  if (sub.id === "bodies") {
    const a = spawn(S.horse, sx + 8, sz + 6, 0);
    if (!a) return { ok: false, err: "no horse" };
    tame(a); a.stay = true;                     // told to stay: it holds its spot
    step(20);
    const hp = a.group.position.clone();
    place(hp.x, hp.z - 3);
    let closest = Infinity;
    for (let f = 0; f < 45; f++) {
      // you walk straight at the horse's centre at 2.1 m/s
      const c = a.group.position;
      const dx = c.x - P.pos.x, dz = c.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
      P.pos.x += dx / d * 2.1 / 30; P.pos.z += dz / d * 2.1 / 30;
      step(1);
      closest = Math.min(closest, Math.hypot(a.group.position.x - P.pos.x, a.group.position.z - P.pos.z));
    }
    metrics.closestToHorseCentreCm = Math.round(closest * 100);
    facts.horseMoved = a.group.position.distanceTo(hp).toFixed(2) + " m";
    if (has) { const fb = CBZ.animalBody.fitOf(a); facts.horseKg = Math.round(CBZ.animalBody.massOf(a)); if (fb) facts.horseHalfWidth = Math.round(fb.r * a.group.scale.x * 100) + " cm"; }
    look = { at: new T.Vector3(hp.x, hp.y + 1, hp.z - 0.5), from: new T.Vector3(hp.x + 6.5, hp.y + 3.2, hp.z - 4.5) };
  }

  if (sub.id === "shots") {
    place(sx + 8, sz + 24);
    const horse = spawn(S.horse, sx + 4, sz + 8, 0), rabbit = spawn(S.rabbit, sx + 10, sz + 8, 0);
    if (!horse || !rabbit) return { ok: false, err: "no horse/rabbit" };
    tame(horse); tame(rabbit); horse.companionBusy = true; rabbit.companionBusy = true;
    step(6);
    let good = 0, total = 0;
    const shootAt = (a, label, lx, ly, wantHit) => {
      const gp = a.group.position, b = boxOf(a);
      const target = new T.Vector3(gp.x + lx, gp.y + ly, gp.z);
      const origin = new T.Vector3(target.x, target.y + 0.3, gp.z - 9);
      const dir = target.clone().sub(origin).normalize();
      let hit = null;
      if (has) {
        const r = CBZ.animalBody.ray(a, origin, dir, 30, true, 0);
        if (r) hit = { t: r.t, head: r.head };
      } else {
        // the human sphere stack fpsmode.js tested animals with
        const sph = (cy, r) => { const o = origin.clone().sub(new T.Vector3(gp.x, gp.y + cy, gp.z)); const bb = o.dot(dir), c = o.lengthSq() - r * r, h = bb * bb - c; if (h < 0) return -1; const t = -bb - Math.sqrt(h); return t >= 0 ? t : -1; };
        const hd = sph(1.5, 0.33), td = sph(1.0, 0.6), ld = sph(0.46, 0.6 * 0.82);
        const cand = [hd, td, ld].filter((v) => v >= 0);
        if (cand.length) hit = { t: Math.min(...cand), head: hd >= 0 && hd === Math.min(...cand) };
      }
      const ok = !!hit === wantHit;
      total++; if (ok) good++;
      const end = hit ? origin.clone().addScaledVector(dir, hit.t) : origin.clone().addScaledVector(dir, 14);
      line([origin, end], hit ? 0x35e07a : 0xff4040);
      if (hit) dot(end, 0xffffff, 0.07);
      facts[label] = hit ? ("hit" + (hit.head ? " (head)" : "")) : "miss";
      void b;
    };
    const hb = boxOf(horse), hL = hb.max.x - horse.group.position.x, hT = hb.min.x - horse.group.position.x, hH = hb.max.y - horse.group.position.y;
    const rb = boxOf(rabbit), rL = rb.max.x - rabbit.group.position.x, rH = rb.max.y - rabbit.group.position.y;
    const bodyF = (hL + hT) * 0.5;
    shootAt(horse, "horse leg gap", bodyF, hH * 0.25, false);
    shootAt(horse, "horse body", bodyF, hH * 0.55, true);
    shootAt(horse, "horse head", hL - 0.18, hH - 0.15, true);
    shootAt(horse, "over horse back", bodyF, hH + 0.35, false);
    shootAt(rabbit, "rabbit body", 0, rH * 0.45, true);
    shootAt(rabbit, "1 m over rabbit", 0, 1.0, false);
    metrics.shotsCorrect = good; metrics.shotsTotal = total;
    void rL;
    const c = horse.group.position.clone().add(new T.Vector3(3, 0.9, 0));
    look = { at: c, from: new T.Vector3(c.x - 1, c.y + 2.2, c.z - 10.5) };
  }

  if (sub.id === "orders" || sub.id === "sitonly") {
    const econ = CBZ.cityEcon;
    let food = null;
    if (econ && econ.ITEMS) for (const k in econ.ITEMS) if (econ.ITEMS[k].tag === "food") { food = k; break; }
    g.cityInv = g.cityInv || {};
    if (food) g.cityInv[food] = 12;
    facts.food = food || "(none)";
    const a = spawn(S.deer, sx + 6, sz + 22, Math.PI);
    if (!a) return { ok: false, err: "no deer" };
    a.state = "graze"; a.alarm = 0;
    place(sx + 8.2, sz + 22);
    if (CBZ.cam) { CBZ.cam.yaw = Math.PI / 2; }
    step(3);
    const I = CBZ.interactions;
    const cardOf = () => {
      if (I && I.refresh) I.refresh();
      step(2);
      const cand = I && I.candidateFor ? I.candidateFor(a) : null;
      if (!cand) return { cand: null, opts: [] };
      return { cand, opts: I.wheelOf(cand) };
    };
    const fire = (label) => {
      const c = cardOf();
      const o = c.opts.find((r) => r.label === label);
      if (!o) return false;
      I.fireOn(c.cand, o.opt);
      return true;
    };
    const show = (c) => c.opts.map((o) => (o.key ? "[" + o.key.toUpperCase() + "] " : "") + o.label).join(", ") || "(no card)";
    const wild = cardOf();
    facts.wildCard = show(wild);
    metrics.wildHasPet = wild.opts.some((o) => o.label === "Pet") ? 1 : 0;
    metrics.wildHasFeed = wild.opts.some((o) => o.label === "Feed") ? 1 : 0;
    let feeds = 0;
    for (let i = 0; i < 10 && !a.tamed; i++) {
      if (!fire("Feed") && !fire("Tame")) break;
      feeds++; a.state = "graze"; step(2);
    }
    facts.feedsToTame = feeds + (a.tamed ? " (tamed)" : " (not tamed)");
    const tc = cardOf();
    facts.tamedCard = show(tc);
    metrics.tamedHasSit = tc.opts.some((o) => o.label === "Sit") ? 1 : 0;
    const sat = fire("Sit");
    step(30);
    const sc = cardOf();
    facts.sittingCard = show(sc);
    metrics.sitThenStayOffered = sat && sc.opts.some((o) => o.label === "Stay") ? 1 : 0;
    metrics.sitting = (a._sitK || 0) > 0.5 ? 1 : 0;
    if (sub.id === "orders") fire("Stay");
    const p0 = a.group.position.clone();
    // you walk 25 m away
    for (let f = 0; f < 120; f++) { P.pos.x += 25 / 120; P.pos.z = sz + 22; step(1); }
    step(60);
    const moved = a.group.position.distanceTo(p0);
    facts.deerMovedAfterYouLeft = moved.toFixed(2) + " m";
    facts.deerToYou = Math.hypot(a.group.position.x - P.pos.x, a.group.position.z - P.pos.z).toFixed(1) + " m";
    if (sub.id === "orders") metrics.stayedPut = moved < 0.5 ? 1 : 0;
    else metrics.followedAfterSit = moved > 8 ? 1 : 0;
    const gp = a.group.position;
    look = { at: new T.Vector3((gp.x + P.pos.x) / 2, gp.y + 0.8, gp.z), from: new T.Vector3((gp.x + P.pos.x) / 2 - 2, gp.y + 7, gp.z - 17) };
  }

  if (look) { cam.position.copy(look.from); cam.lookAt(look.at); }
  cam.updateMatrixWorld(true);
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  for (const ch of Array.from(document.body.children)) {
    if (ch.id === "__abpOverlay" || ch === CBZ.renderer.domElement || (ch.contains && ch.contains(CBZ.renderer.domElement))) continue;
    ch.style.visibility = "hidden";
  }
  CBZ.renderer.render(CBZ.scene, cam);
  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = sub.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:22px;font-weight:800;max-width:680px";
  q("focus").textContent = sub.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#d6e4ee;font-size:12px;max-width:620px;line-height:1.45;background:rgba(10,16,24,.55);padding:6px 10px;border-radius:6px";
  q("facts").innerHTML = Object.entries(Object.assign({}, facts, metrics)).map(([k, v]) => `<div><b>${k}</b>: ${String(v).replace(/</g, "&lt;")}</div>`).join("");
  q("facts").style.cssText = "position:absolute;right:20px;bottom:20px;font:12px ui-monospace,Menlo,monospace;color:#9fe8c3;text-align:left;background:rgba(10,16,24,.78);padding:8px 12px;border-radius:7px;max-width:520px;line-height:1.45";
  return { ok: true, metrics, facts };
}

export default {
  id: "animal-body-pets",
  title: "Gang City: animal bodies, jumps, and Pet / Feed / Sit / Stay",
  description: "Mesh-measured animal colliders (walls, you, people, animals, bullets), ballistic jumps, and the pet order chain.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    framesInsideWall: { label: "Frames deer centre inside the wall", better: "lower" },
    framesInsideFence: { label: "Frames deer centre inside the fence", better: "lower" },
    jumpLiftCm: { label: "Deer lift over fence (cm)", better: "higher" },
    closestToHorseCentreCm: { label: "Closest you got to the horse's centre (cm)", better: "higher" },
    shotsCorrect: { label: "Shots right (of 6)", better: "higher" },
    wildHasPet: { label: "Wild card has Pet", better: "higher" },
    tamedHasSit: { label: "Tamed card has Sit", better: "higher" },
    sitThenStayOffered: { label: "Stay offered once sitting", better: "higher" },
    stayedPut: { label: "Stayed when you left", better: "higher" },
    followedAfterSit: { label: "Sit only: followed you", better: "higher" },
  },
  subjects,
  stage,
};

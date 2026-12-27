#!/usr/bin/env node
/* tools/fp-hands-check.mjs — your own hands, down the lens, in plain node.

   The owner on them: "first person hands and arms look like they're CROSSED
   sometimes", "too many fingers and white af hands", "the non-trigger hand is
   holding ABOVE the gun, not holding it". The game's own code is run
   (tools/lib/viewmodel-node.mjs: the hands, a real body, every gun, sights.js,
   the reload table and fpsmode.js's own blocks) and measured on what is drawn:

     1. THE HAND: every pose, side and level of detail is finite, closed the
        right way out and inside its triangle budget; the left is the right's
        mirror; an open hand cut across shows four fingers, and one thumb.
     2. UNARMED: in the guard and through every punch the wrists stay on their
        own sides, no elbow crosses the middle, no forearm meets the other arm.
     3. ARMED, a man and a woman, every gun, at the hip, down the sights and
        through a reload: every finger that has something to hold is on it and
        none is in it; the index lies along the frame, on the trigger only to
        fire; the off hand's palm is under a long gun and faces up at it; the
        forearms leave the frame downward, each on its own side, clear of each
        other and of the gun; no wrist past what a wrist does; one hand size;
        the watch is whole or out of the frame.
     4. THE PUMP: the off hand rides it back and home.
     5. A cockpit's controls, a steering wheel, a ledge.
     6. THE ARM IS THE BODY'S: its own geometry and material, and hand and arm
        one colour on every skin.

     node tools/fp-hands-check.mjs            exit 0 = ok */
import vm from "node:vm";
import { loadViewmodel, GUNS as ALL } from "./lib/viewmodel-node.mjs";

const ROOT = new URL("../", import.meta.url);
const VM = loadViewmodel(ROOT);
const { ctx, T, CBZ, H, F, FPS, read, cut } = VM, M = H.math;
let fails = 0, checks = 0;
function check(ok, msg) { checks++; if (!ok) { fails++; console.log("  FAIL " + msg); } }
const V = (a) => new T.Vector3(a[0], a[1], a[2]);
const arr = (v) => [v.x, v.y, v.z], DEG = 180 / Math.PI;
const RAD_WRIST = 0.029, RAD_BELLY = 0.046;

// ---------------------------------------------------------------- 1. THE HAND
const BUDGET = [3600, 1250, 80];          // triangles: your own, a body's near you, a body's far off
{
  const most = [0, 0, 0];
  for (const lod of [0, 1, 2]) for (const p of Object.keys(H.POSES)) for (const s of [1, -1]) {
    const g = lod ? H.bodyHandGeometry(s, p, lod) : H.handGeometry(s, p), P = g.attributes.position, n = (g.index ? g.index.count : P.count) / 3;
    most[lod] = Math.max(most[lod], n);
    check(P.array.every(Number.isFinite) && g.attributes.normal.array.every(Number.isFinite), `hand ${p} ${s} lod ${lod} finite`);
    check(n <= BUDGET[lod], `hand ${p} lod ${lod} within ${BUDGET[lod]} triangles (${n})`);
  }
  const r = H.handGeometry(1, "open"), l = H.handGeometry(-1, "open");
  r.computeBoundingBox(); l.computeBoundingBox();
  check(Math.abs(r.boundingBox.min.x + l.boundingBox.max.x) < 1e-6, "the left hand is the mirror of the right");
  for (const [tag, g] of [["right", r], ["left", l]]) {
    const P = g.attributes.position, N = g.attributes.normal, a = V([0, 0, 0]), b = a.clone(), c = a.clone(), n = a.clone();
    let out = 0, tot = 0;
    for (let i = 0; i < g.index.count; i += 3) {
      const I = [0, 1, 2].map((k) => g.index.getX(i + k));
      a.fromBufferAttribute(P, I[0]); b.fromBufferAttribute(P, I[1]).sub(a); c.fromBufferAttribute(P, I[2]).sub(a); b.cross(c);
      n.set(0, 0, 0); for (const j of I) n.add(a.fromBufferAttribute(N, j));
      if (b.lengthSq() > 1e-20) { tot++; if (b.dot(n) > 0) out++; }
    }
    check(out / tot > 0.97, `${tag} hand: the winding agrees with the normals (${(100 * out / tot).toFixed(1)}%)`);
  }
  // how many separate pieces a plane cuts the skin into
  const pieces = (g, axis, at, keep) => {
    const P = g.attributes.position, up = new Map(), find = (x) => { while (up.get(x) !== x) x = up.get(x); return x; };
    for (let i = 0; i < g.index.count; i += 3) {
      const I = [0, 1, 2].map((k) => g.index.getX(i + k)), cutE = [];
      for (let k = 0; k < 3; k++) {
        const p = I[k], q = I[(k + 1) % 3], u = P.array[p * 3 + axis] - at, w = P.array[q * 3 + axis] - at;
        if ((u < 0) !== (w < 0)) { const t = u / (u - w), pt = [0, 1, 2].map((d) => P.array[p * 3 + d] + (P.array[q * 3 + d] - P.array[p * 3 + d]) * t); if (!keep || keep(pt)) cutE.push(pt.map((v) => Math.round(v * 1e6)).join()); }
      }
      if (cutE.length === 2) { for (const e of cutE) if (!up.has(e)) up.set(e, e); up.set(find(cutE[0]), find(cutE[1])); }
    }
    return new Set([...up.keys()].map(find)).size;
  };
  const knuckle = Math.min(...H.FINGERS.map((f) => f.z)), tipZ = r.boundingBox.min.z;
  const four = pieces(r, 2, knuckle + (tipZ - knuckle) * 0.45), thumb = pieces(r, 0, r.boundingBox.min.x + 0.012);
  check(four === 4, `an open hand has four fingers (${four})`);
  check(thumb === 1, `and one thumb (${thumb})`);
  console.log(`THE HAND: ${most.join(" / ")} triangles (your own / a body near you / far off); ${four} fingers and ${thumb} thumb`);
}

// ---------------------------------------------------------------- 2. UNARMED
const MAN = VM.body({}), WOMAN = VM.body({ build: "f" });
const wear = VM.wear;
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/* two arms as drawn, in the lens' frame. from: measured from that far up the
   forearm (a reload puts one hand on the other's gun: hands may touch) */
function assertPair(tag, R, L, o) {
  o = o || {};
  const RW = arr(R.W), RE = arr(R.E), RS = arr(R.S), LW = arr(L.W), LE = arr(L.E), LS = arr(L.S), from = o.from || 0;
  if (!o.reach) check(RW[0] > LW[0] + 0.05, `${tag}: right wrist right of the left one (${RW[0].toFixed(3)}, ${LW[0].toFixed(3)})`);
  if (o.work) check(RE[0] > LE[0] + 0.1, `${tag}: the right elbow right of the left one (${RE[0].toFixed(3)}, ${LE[0].toFixed(3)})`);
  else check(RE[0] > 0.04 && LE[0] < -0.04, `${tag}: each elbow on its own side (${RE[0].toFixed(3)}, ${LE[0].toFixed(3)})`);
  const d = M.segDist(lerp3(RW, RE, from), RE, lerp3(LW, LE, from), LE), need = RAD_WRIST * (R.k + L.k);
  check(d > need, `${tag}: forearms clear of each other (${d.toFixed(3)} > ${need.toFixed(3)})`);
  const u = Math.min(M.segDist(lerp3(RW, RE, from), RE, LE, LS), M.segDist(lerp3(LW, LE, from), LE, RE, RS));
  check(u > need * 0.9, `${tag}: no forearm through the other upper arm (${u.toFixed(3)})`);
  return d;
}
console.log("UNARMED (the drawn arms: closest the two forearms come)");
{
  const row = [];
  const step = (dt) => { F.animFists(dt); F.vm.position.set(0.12 * (1 - F.guardK), -0.30, -0.66); F.vm.rotation.set(0, 0, 0); F.poseFpArms(dt); };
  F.fists.visible = true; F.gun.visible = false; F.vm.visible = true;
  for (const [who, ch] of [["man", MAN], ["woman", WOMAN]]) {
    wear(ch); F.guard(0);
    for (let s = 0; s < 80; s++) step(0.05);
    check(VM.arm("r") && VM.arm("r").E.x > 0.04, `${who} idle: the right elbow on its own side`);
    F.guard(20);
    for (let s = 0; s < 60; s++) step(0.02);
    row.push(`${who} guard ${assertPair(who + " guard", VM.arm("r"), VM.arm("l")).toFixed(2)}`);
    for (const kind of ["jab", "cross", "hook", "upper", "stab"]) for (const side of ["r", "l"]) {
      if (kind === "stab" && side === "l") continue;
      ch.punchT = 1; ch.punchKind = kind; ch.punchArm = side; ch.punchDur = 0.30;
      F.guard(20); F.triggerFistPunch(true);
      let min = 9;
      for (let s = 0; s < 17; s++) { step(0.018); min = Math.min(min, assertPair(`${who} ${kind}-${side} t${s}`, VM.arm("r"), VM.arm("l"), { reach: kind === "hook" })); }
      ch.punchT = 0;
      row.push(`${kind}-${side} ${min.toFixed(2)}`);
    }
  }
  console.log("  " + row.join("  "));
  F.fists.visible = false;
}

// ---------------------------------------------------------------- 3. ARMED
const GUNS = ALL.filter((id) => CBZ.weaponById(id));        // (the rest are only ever in somebody else's hands)
const NAMES = ["index", "middle", "ring", "little"];
const TOUCH = 0.010, SUNK = 0.0055, FINGER_R = H.FINGERS.map((f) => f.r * 0.86), THUMB_R = [0.0112, 0.0100, 0.0085];
/* what is drawn of a gun, in its own units: how far a point is from it, negative
   inside (a ray's crossings of each closed part) */
function solidOf(model) {
  const parts = [], hand = (o) => { for (let p = o; p && p !== model; p = p.parent) if (/^fp_hand/.test(p.name)) return true; return false; };
  model.traverse((o) => {
    if (!o.isMesh || o.visible === false || hand(o) || !o.geometry || !o.geometry.attributes.position) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.attributes.position, m = toModel(o, model), box = new T.Box3(), tris = [];
    for (let i = 0; i + 2 < P.count; i += 3) { const t = new T.Triangle(...[0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(P, i + k).applyMatrix4(m))); tris.push(t); box.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c); }
    parts.push({ tris, box });
  });
  const near = new T.Vector3(), ray = new T.Ray(), hit = new T.Vector3(), way = new T.Vector3(1, 0.0123, 0.0071).normalize();
  // is there gun between these two points
  const between = (a, b) => { const l = a.distanceTo(b); ray.set(a, b.clone().sub(a).normalize()); return parts.some(({ tris }) => tris.some((t) => ray.intersectTriangle(t.a, t.b, t.c, false, hit) && hit.distanceTo(a) < l)); };
  return Object.assign((p) => {
    let d = Infinity, inside = false;
    for (const { tris, box } of parts) {
      if (box.distanceToPoint(p) >= d) continue;
      let n = 0;
      const maybe = box.containsPoint(p); ray.set(p, way);
      for (const t of tris) {
        const e = t.closestPointToPoint(p, near).distanceTo(p);
        if (e < d) d = e;
        if (maybe && ray.intersectTriangle(t.a, t.b, t.c, false, hit)) n++;
      }
      if (n & 1) inside = true;
    }
    return inside ? -d : d;
  }, { between });
}
function toModel(o, model) { const m = new T.Matrix4(); for (let p = o; p && p !== model; p = p.parent) { p.updateMatrix(); m.premultiply(p.matrix); } return m; }
const toBone = (p, a, b) => { const u = b.map((v, i) => v - a[i]), t = Math.max(0, Math.min(1, u.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / (u.reduce((s, v) => s + v * v, 0) || 1))); return Math.hypot(...p.map((v, i) => v - a[i] - u[i] * t)); };
// a digit's bones against that: [nearest its two outer bones come to touching, the deepest any of it is in], metres
function digit(at, k, chain, radii, solid) {
  let gap = Infinity, deep = 0;
  for (let s = 0; s < 3; s++) for (let u = s ? 0 : 0.5; u <= 1.0001; u += 0.25) {
    const e = solid(at(lerp3(chain[s], chain[s + 1], u))) / k, r = Array.isArray(radii) ? radii[s] : radii;
    if (s) gap = Math.min(gap, e - r);
    deep = Math.max(deep, r - e);
  }
  return [gap, deep];
}
console.log("ARMED (gap / depth of the worst digit, mm; wrists past their limit, deg; the forearms' distance, m)");
const sizes = [], ASPECT = 16 / 10;
const outOfLens = (c, fov) => !VM.inLens(c, fov);
const EYE = new T.Vector3();
let watchWorst = 0;
for (const [who, ch] of [["man", MAN], ["woman", WOMAN]]) for (const id of GUNS.concat("shank")) {
  wear(ch);
  const model = VM.take(id), fire = model.userData.fpFire, sup = model.userData.fpSupport, tag = `${who} ${id}`, melee = id === "shank";
  check(!!fire, `${tag}: a firing hand`);
  if (!fire) continue;
  const solid = solidOf(model), bore = new T.Vector3(0, 0, -1), out = { gap: 0, deep: 0, wrist: 0, apart: 9 };
  const kOf = (h) => { let k = 1; for (let p = h; p && p !== model; p = p.parent) k *= p.scale.x; return k; };
  for (const [nm, h] of [["firing", fire], ["off", sup]]) {
    const G = h && h.userData.grasp;
    if (!G) continue;
    const m = toModel(h, model), at = (p) => new T.Vector3(h.userData.side * p[0], p[1], p[2]).applyMatrix4(m), k = kOf(h), J = G.pose.joints;
    // (a pistol's off hand closes round the firing hand: that is what it holds)
    const cup = nm === "off" && !(model.userData.grips && model.userData.grips.hold);
    let what = solid;
    if (cup) {
      const mf = toModel(fire, model), kf = kOf(fire), of = (p) => new T.Vector3(fire.userData.side * p[0], p[1], p[2]).applyMatrix4(mf), JF = fire.userData.grasp.pose.joints, caps = [];
      JF.fingers.forEach((c, i) => { for (let s = 0; s < 3; s++) caps.push([arr(of(c[s])), arr(of(c[s + 1])), FINGER_R[i] * kf]); });
      for (let s = 0; s < 3; s++) caps.push([arr(of(JF.thumb[s])), arr(of(JF.thumb[s + 1])), THUMB_R[s] * kf]);
      what = (p) => { let d = solid(p); const a = arr(p); for (const c of caps) d = Math.min(d, toBone(a, c[0], c[1]) - c[2]); return d; };
    }
    J.fingers.forEach((c, i) => {
      if (nm === "firing" && i === 0) return;
      const [gap, deep] = digit(at, k, c, FINGER_R[i], what), curl = Math.atan2(c[0][1] - c[3][1], c[0][2] - c[3][2]);
      const held = gap < TOUCH || curl > 2.0;                       // (past the end of a short grip: into the palm)
      check(held, `${tag} ${nm}: the ${NAMES[i]} finger on it (${(gap * 1000).toFixed(1)} mm off, curled ${(curl * DEG).toFixed(0)} deg)`);
      check(deep < SUNK, `${tag} ${nm}: the ${NAMES[i]} finger not in it (${(deep * 1000).toFixed(1)} mm)`);
      if (curl <= 2.0) out.gap = Math.max(out.gap, gap); out.deep = Math.max(out.deep, deep);
    });
    const [tg, td] = digit(at, k, J.thumb, THUMB_R, what);
    check(tg < TOUCH && td < 0.0105, `${tag} ${nm}: the thumb lies on it (${(tg * 1000).toFixed(1)} mm off, ${(td * 1000).toFixed(1)} mm in)`);
    if (nm === "firing" && !melee) {
      const c = J.fingers[0], d = at(c[3]).sub(at(c[0])).normalize();
      check(d.angleTo(bore) < 45 / DEG, `${tag}: the index lies along the frame (${(d.angleTo(bore) * DEG).toFixed(0)} deg off the barrel)`);
      check(!!G.shot && G.contacts.trigger != null && G.contacts.trigger < TOUCH, `${tag}: and reaches the trigger (${G.contacts.trigger == null ? "no" : (G.contacts.trigger * 1000).toFixed(1) + " mm off"})`);
      sizes.push([tag, k / fire.userData.handK / model.userData.unitsPerMetre]);
    }
    if (nm === "off" && !cup) {
      const face = new T.Vector3(0, -1, 0).transformDirection(m), palm = at([0, -0.02, -0.055]);
      if (h.userData.graspSpec.kind === "guard") check(face.y > 0.35, `${tag}: the off hand's palm faces up at the gun (${face.y.toFixed(2)})`);
      check(palm.y < model.userData.muzzle.y, `${tag}: and is under the barrel's line (${((palm.y - model.userData.muzzle.y) / k * 100).toFixed(1)} cm)`);
    }
  }
  const long = !melee && CBZ.holds.classOf(CBZ.weaponById(id)) === "long";
  for (const view of ["hip", "sights"].concat(sup || model.userData.fpReloadHand ? [0.08, 0.30, 0.50, 0.70, 0.90] : [])) {
    VM.pose(view);
    const t = `${tag} ${typeof view === "number" ? "reload " + view : view}`, R = VM.arm("r"), L = VM.arm("l"), hold = typeof view !== "number", fov = VM.fov(view);
    check(!!R, `${t}: the firing arm is drawn`);
    if (!R) continue;
    check(!!L === (long || (!melee && view === "sights" && !!sup) || !hold), `${t}: ${L ? "two hands" : "one hand"}`);
    if (hold) {
      check(outOfLens(R.E, fov), `${t}: the firing elbow out of the lens (${arr(R.E).map((v) => v.toFixed(2))})`);
      check(R.E.y < R.W.y + 0.02, `${t}: the firing forearm goes down`);
      // the firing forearm, a third of the way up it to the elbow, against the gun
      const inv = new T.Matrix4().multiplyMatrices(F.vm.matrix, toModel(model, F.vm)).invert(), w = R.W.clone().applyMatrix4(inv), e = R.E.clone().applyMatrix4(inv), kM = R.k * inv.getMaxScaleOnAxis();
      let clear = Infinity;
      for (let u = 0.33; u <= 1.0001; u += 0.067) { if (outOfLens(R.W.clone().lerp(R.E, u), fov)) continue; const s = M.foreHalf(u); clear = Math.min(clear, solid(w.clone().lerp(e, u)) / kM - Math.max(s.rx, s.ry)); }
      check(clear > -0.004, `${t}: what is seen of the firing forearm is clear of the gun (${(clear * 1000).toFixed(1)} mm)`);
      for (const [nm, a, h, sd] of [["firing", R, fire, 1], ["off", L, sup, -1]]) {
        if (!a || !h) continue;
        if (outOfLens(a.W, fov * 0.94) || solid.between(EYE.clone().applyMatrix4(inv), a.W.clone().applyMatrix4(inv))) continue;      // (under the lens or behind the gun: nobody sees how it bends)
        const v = F.wristOf(sd, a.W, a.E, a.q, null, h.userData.wristLim).viol * DEG;
        out.wrist = Math.max(out.wrist, v);
        check(v < 9, `${t}: the ${nm} wrist inside its range (${v.toFixed(1)} deg past)`);
      }
    }
    if (!L) continue;
    if (hold) { check(outOfLens(L.E, fov * 0.94), `${t}: the off elbow out of the lens (${arr(L.E).map((v) => v.toFixed(2))})`); check(L.E.y < L.W.y + 0.02, `${t}: the off forearm goes down`); }
    const d = assertPair(t, R, L, { reach: true, work: !hold, from: hold ? (long ? 0 : 0.25) : 0.3 });
    if (hold) out.apart = Math.min(out.apart, d);
    // the watch on the off wrist: whole or out of the frame, never a big dial before the lens
    const own = CBZ.wristwatch._test.recOf(ch).inst, dial = own && F.armL.userData.body && F.armL.userData.body.map.get(own.children[1]);
    if (hold) check(!!dial && dial.visible, `${t}: his watch is on the off wrist`);
    if (hold && dial && dial.visible) {
      F.vm.updateMatrixWorld(true);
      const P = dial.geometry.attributes.position, p = new T.Vector3(), tan = Math.tan(fov / 2 / DEG), lo = [9, 9], hi = [-9, -9];
      for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(dial.matrixWorld); const q = [p.x / (-p.z * tan * ASPECT), p.y / (-p.z * tan)]; for (let a = 0; a < 2; a++) { lo[a] = Math.min(lo[a], q[a]); hi[a] = Math.max(hi[a], q[a]); } }
      const cutOff = [0, 1].some((a) => (lo[a] < -1 && hi[a] > -1) || (lo[a] < 1 && hi[a] > 1)), span = (hi[0] - lo[0]) / 2;
      check(!cutOff || view === "sights", `${t}: the watch is whole in the frame or out of it (x ${lo[0].toFixed(2)}..${hi[0].toFixed(2)}, y ${lo[1].toFixed(2)}..${hi[1].toFixed(2)})`);
      check(span < (view === "sights" ? 0.14 : 0.12), `${t}: the watch spans ${(span * 100).toFixed(1)}% of the lens`);
      watchWorst = Math.max(watchWorst, span);
    }
  }
  console.log(`  ${tag.padEnd(16)} ${(out.gap * 1000).toFixed(1).padStart(5)} / ${(out.deep * 1000).toFixed(1).padStart(4)}   ${out.wrist.toFixed(1).padStart(4)}   ${out.apart < 9 ? out.apart.toFixed(2) : "one hand"}`);
}
for (const [tag, k] of sizes) check(Math.abs(k - 1) < 0.01, `${tag}: a life-size hand beside the gun (${k.toFixed(3)})`);
console.log(`  the watch: at most ${(watchWorst * 100).toFixed(1)}% of the lens`);

// ---------------------------------------------------------------- 4. THE PUMP
{
  wear(MAN);
  const model = VM.take("shotgun"), pump = model.userData.pump, sup = model.userData.fpSupport, base = model.userData.pumpBaseZ;
  check(!!pump && !!sup && sup.parent === pump, "shotgun: the off hand rides the pump");
  const fore = solidOf(pump), k = (() => { let q = 1; for (let p = sup; p && p !== model; p = p.parent) q *= p.scale.x; return q; })();
  let drift = 0, off = 0, travel = 0, wrist = 0, rel0 = null;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    pump.position.z = base + CBZ.gunReload.rackAt(Math.min(1, t));
    travel = Math.max(travel, pump.position.z - base);
    VM.pose("hip", 1); VM.pose("hip", 1);
    const palm = new T.Vector3(-F.HAND_PALM[0], F.HAND_PALM[1], F.HAND_PALM[2]).applyMatrix4(toModel(sup, pump));
    if (!rel0) rel0 = palm.clone();
    drift = Math.max(drift, palm.distanceTo(rel0) / k); off = Math.max(off, Math.abs(fore(palm)) / k);
    const L = VM.arm("l"); wrist = Math.max(wrist, F.wristOf(-1, L.W, L.E, L.q, null, sup.userData.wristLim).viol * DEG);
  }
  check(travel / k > 0.06 && Math.abs(pump.position.z - base) < 1e-9, `the pump goes back and comes home (${(travel / k * 100).toFixed(1)} cm)`);
  check(drift < 1e-3 && off < 0.014, `the palm stays on the fore-end (${(drift * 1000).toFixed(2)} mm of slide, ${(off * 1000).toFixed(1)} mm off the wood)`);
  check(wrist < 3, `and the wrist inside its range (${wrist.toFixed(1)} deg past)`);
  console.log(`THE PUMP: ${(travel / k * 100).toFixed(1)} cm back and home, the palm slides ${(drift * 1000).toFixed(2)} mm on it, ${(off * 1000).toFixed(1)} mm off the wood`);
}

// ---------------------------------------------------------------- 5. A COCKPIT, A WHEEL, A LEDGE
// ---------------------------------------------------------------- COCKPIT
/* The pilot's hands (city/cockpit.js buildHands/poseHands) on every costume's
   real controls (city/cockpit_shapes.js parts.handGrips), built off the same
   synthetic probes cockpitAudit uses, then swept through full stick / wheel /
   power travel:
     · two hands on every costume, each a grasp ON its grip (fingertips within
       1 cm, nothing buried, the thumb on the part), parented to the moving
       part so it rides the travel;
     · the arm grows out of the hand (forearm wrist == the hand's wrist) and
       the forearms never cross: the left elbow stays on the left (+X is the
       pilot's left), the two forearms clear of each other;
     · the watch (entities/watch.js) goes on the LEFT arm. */
console.log("COCKPIT (the pilot's hands on stick / yoke / throttle)");
{
  const updates = [];
  CBZ.onUpdate = (p, f) => updates.push(f);
  CBZ.PRIO = { VEHICLES: 40 };
  for (const f of ["src/city/cockpit_shapes.js", "src/city/cockpit.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const PROBES = [
    { airClass: "jet", displayName: "PROBE JET" },
    { airClass: "heli", displayName: "PROBE HELI" },
    { airClass: "airliner", displayName: "PROBE LINER", modelYawOffset: -Math.PI / 2 },
    { airClass: "jet", displayName: "B-2 SPIRIT" },
    { airClass: "prop", displayName: "PROBE PROP" },
  ];
  wear(MAN);
  for (const pr of PROBES) {
    const spec = CBZ.cockpitSpec(pr);
    const built = CBZ.cockpitShapes.build(spec, {});
    const rec = { spec, root: built.root, parts: built.parts };
    CBZ.cockpitHands.build(rec);
    const tag = `cockpit ${spec.id}`;
    const hands = rec.hands || [];
    check(hands.length === 2, `${tag}: two hands on the controls (${hands.length})`);
    const where = hands.map((h) => `${h.side > 0 ? "R" : "L"}:${h.hand.parent && h.hand.parent.name}`).join(" ");
    for (const h of hands) {
      const G = h.hand.userData.grasp, c = G.contacts;
      c.tips.forEach((t, i) => { if (t != null) check(t <= 0.010, `${tag} ${h.side > 0 ? "right" : "left"}: ${["index", "middle", "ring", "little"][i]} fingertip on the grip (${(t * 1000).toFixed(1)} mm)`); });
      let buried = 0;
      G.pose.joints.fingers.forEach((pts) => {
        for (let s = 0; s < 3; s++) for (let u = 0.25; u <= 1.0001; u += 0.25) {
          const q = G.toM([pts[s][0] + (pts[s + 1][0] - pts[s][0]) * u, pts[s][1] + (pts[s + 1][1] - pts[s][1]) * u, pts[s][2] + (pts[s + 1][2] - pts[s][2]) * u]);
          buried = Math.min(buried, H.prismSdf(G.prism, q.x, q.y, q.z) / G.k - 0.0095 * 0.85);
        }
      });
      check(buried > -0.0035, `${tag} ${h.side > 0 ? "right" : "left"}: no finger buried in the grip (${(buried * 1000).toFixed(1)} mm)`);
      check(c.thumb <= 0.025 && c.thumb > -0.004, `${tag} ${h.side > 0 ? "right" : "left"}: thumb on the grip (${(c.thumb * 1000).toFixed(1)} mm)`);
      check(h.hand.parent === rec.parts.stick || h.hand.parent === rec.parts.yoke || h.hand.parent === rec.parts.lever, `${tag}: the hand rides a moving control`);
      check(h.hand.geometry.attributes.position.array.every(Number.isFinite), `${tag}: hand geometry finite`);
    }
    let minD = 9, worst = "";
    for (const st of [-1, 0, 1]) for (const rl of [-1, 0, 1]) for (const pw of [0, 1]) {
      // the animator's own rotations (cockpit.js animate)
      const th = (spec.stick.throwDeg || 14) * Math.PI / 180, isYoke = spec.stick.type === "yoke";
      if (rec.parts.stick) { rec.parts.stick.rotation.x = -st * th; rec.parts.stick.rotation.z = isYoke ? 0 : -rl * th; }
      if (rec.parts.yoke) rec.parts.yoke.rotation.z = -rl * (spec.stick.throwDeg || 22) * Math.PI / 180 * 2.4;
      if (rec.parts.lever && spec.lever) rec.parts.lever.rotation.x = -pw * (spec.lever.throwDeg || 36) * Math.PI / 180;
      CBZ.cockpitHands.pose(rec);
      const seg = (h) => { const P = h.arm.userData.parts; return { W: arr(P.fore.position), E: arr(P.elbow.position), k: P.fore.scale.x }; };
      const segs = hands.map(seg);
      hands.forEach((h, i) => {
        const w = new T.Vector3(); for (let o = h.hand; o && o !== rec.root; o = o.parent) { o.updateMatrix(); w.applyMatrix4(o.matrix); }
        check(w.distanceTo(V(segs[i].W)) < 1e-6, `${tag}: the forearm grows out of the ${h.side > 0 ? "right" : "left"} wrist`);
        check(segs[i].W.concat(segs[i].E).every(Number.isFinite), `${tag}: arm finite`);
      });
      if (hands.length === 2) {
        const L = hands[0].side < 0 ? segs[0] : segs[1], R = hands[0].side < 0 ? segs[1] : segs[0];
        check(L.E[0] > R.E[0], `${tag} stick ${st} roll ${rl} power ${pw}: left elbow on the left (+X) of the right`);
        const d = M.segDist(L.W, L.E, R.W, R.E), need = RAD_BELLY * (L.k + R.k);
        check(d > need, `${tag} stick ${st} roll ${rl} power ${pw}: forearms clear (${d.toFixed(3)} > ${need.toFixed(3)})`);
        if (d < minD) { minD = d; worst = `stick ${st} roll ${rl} power ${pw}`; }
      }
    }
    // the watch rides the LEFT arm only
    const dial = CBZ.wristwatch._test.recOf(MAN).inst.children[1], onLeft = hands.filter((h) => { const px = h.arm.userData.body && h.arm.userData.body.map.get(dial); return px && px.visible; }).map((h) => h.side);
    check(onLeft.length === 1 && onLeft[0] < 0, `${tag}: the watch is on the left wrist (${onLeft.join(",") || "none"})`);
    console.log(`  ${spec.id.padEnd(9)} ${where}  closest forearm approach ${minD.toFixed(3)} m (${worst})`);
    CBZ.cockpitShapes.dispose(built.root);
  }
}

// ---------------------------------------------------------------- DRIVING
console.log("DRIVING (hands on the rim through full lock)");
{
  const PC = read("src/city/playercars.js");
  const src = "const THREE = window.THREE; const CBZ = window.CBZ;" + cut("  const DRIVER_MATS =", "  /* shadeCabin", PC) + "return { make: CBZ.carCabinHands, rimGrasp };";
  const { make, rimGrasp } = vm.runInContext("(function(){" + src + "})()", ctx);
  // the cabin dresses itself off the live body (fphands.dressOf), never off
  // the rig's painted atlas materials: a sleeved body, then the colours checked
  const flat = (hex) => [{ material: new T.MeshLambertMaterial({ color: hex }) }];
  const prevChar = CBZ.playerChar;
  CBZ.playerChar = { skinTone: 0xc08860, skinSlots: { hands: flat(0xc08860), armsLower: flat(0x223344), arms: flat(0x223344) } };
  const hands = make(0.18);
  const spin = new T.Group(); spin.add(hands);
  const S = [new T.Vector3(-0.20, 0.04, -0.50), new T.Vector3(0.20, 0.04, -0.50)];
  for (const [R, tube] of [[0.17, 0.017], [0.18, 0.024], [0.19, 0.024], [0.225, 0.024]]) {
    const G = rimGrasp(H, R, tube, H.bodyHandK()), far = 1000 * Math.max(...G.contacts.tips.map(Math.abs), Math.abs(G.contacts.thumb)), deep = G.rest.deep;
    check(far < 3 && deep < 2.5, `rim ${R}/${tube}: every finger lies on the tube (worst ${far.toFixed(1)} mm off, the palm ${deep.toFixed(1)} mm in)`);
  }
  let minD = 9, wrist = 0;
  for (let st = -1; st <= 1.0001; st += 0.1) {
    spin.rotation.z = -st * 1.55; spin.updateMatrix();
    hands.userData.tick(spin, S);
    const arms = hands.userData.arms.children;
    hands.children.forEach((h, i) => {
      const p = arms[i].userData.parts;
      const v = F.wristOf(h.userData.side, p.fore.position, p.elbow.position, h.quaternion, null).viol * DEG;
      wrist = Math.max(wrist, v);
      check(v < 3, `wheel ${st.toFixed(1)}: the ${h.userData.side > 0 ? "right" : "left"} wrist is in its range (${v.toFixed(1)} deg past)`);
      check(h.position.distanceTo(p.fore.position) < 1e-6, `wheel ${st.toFixed(1)}: the hand is on its forearm`);
    });
    // arm 0 is the driver's RIGHT (-X), arm 1 the left
    const seg = (a) => { const f = a.userData.parts.fore; const w = f.position.clone(); const e = new T.Vector3(0, 0, 1).applyQuaternion(f.quaternion).multiplyScalar(f.scale.z).add(w); return { W: arr(w), E: arr(e) }; };
    const R = seg(arms[0]), L = seg(arms[1]);
    // the driver's right is -X: mirror X so "right" reads positive like the other checks
    const flip = (o) => ({ W: [-o.W[0], o.W[1], o.W[2]], E: [-o.E[0], o.E[1], o.E[2]] });
    const Rf = flip(R), Lf = flip(L);
    check(Rf.E[0] > 0.04 && Lf.E[0] < -0.04, `wheel ${st.toFixed(1)}: elbows on their own sides (${Rf.E[0].toFixed(2)}, ${Lf.E[0].toFixed(2)})`);
    const d = M.segDist(R.W, R.E, L.W, L.E);
    check(d > RAD_BELLY * 2 * 1.08, `wheel ${st.toFixed(1)}: forearms clear (${d.toFixed(3)})`);
    minD = Math.min(minD, d);
  }
  console.log(`  closest forearm approach through lock-to-lock ${minD.toFixed(3)} m, wrists ${wrist.toFixed(1)} deg past their range`);
  const P0 = hands.userData.arms.children[0].userData.parts;
  check(!P0.fore.material.map && P0.fore.material.color.getHex() === 0x223344, "wheel: the forearm wears the body's sleeve colour, flat (no atlas)");
  check(P0.elbow.material.color.getHex() === 0x223344 && P0.upper.material.color.getHex() === 0x223344, "wheel: elbow + upper arm wear the shirt");
  check(P0.cuff.visible, "wheel: a sleeved driver's cuff is drawn");
  CBZ.playerChar = prevChar;
}

// ---------------------------------------------------------------- HANDS ON THE LEDGE (first person)
/* A vault / mantle plants the body's palms on the obstacle (character.js
   traversePlants, measured by tools/traverse-hands-check.mjs); fpsmode.js
   fpPlants puts the bare first-person hands on the same points: with a ledge
   ahead of and below the lens, each palm's contact point sits on the ray to its real
   point (it covers it on screen), lies flat (back of the hand up), fingers
   along the move, and the two arms still never cross. */
console.log("HANDS ON THE LEDGE (fpPlants -> poseFpArms)");
{
  const P = F, was = F.gun.visible;
  F.gun.visible = false; F.fists.visible = true; F.vm.visible = true; F.vm.position.set(0.12, -0.30, -0.66); F.vm.rotation.set(0, 0, 0);
  for (const [i, t] of F.fistT.entries()) Object.assign(t, { x: i ? -0.30 : 0.10, y: i ? -0.14 : -0.12, z: i ? 0.22 : 0.20, roll: 0.9, bend: -0.2, curl: "relaxed", hook: 0, handW: 0, plantW: 0 });
  const pc = H.PLANT_CONTACT;
  let worstAng = 0, worstUp = 1, worstFwd = 1;
  // ledges: a waist-high wall a stride ahead, a chest-high lip close in, off to one side
  // (camera space: the lens looks down -Z, so the LEFT hand's side is -X)
  const cases = [
    { tag: "wall", l: [-0.18, -0.85, -0.75], r: [0.18, -0.85, -0.75] },
    { tag: "lip", l: [-0.22, -0.25, -0.55], r: [0.22, -0.25, -0.55] },
    { tag: "left", l: [-0.30, -0.70, -0.60], r: null },
  ];
  for (const c of cases) {
    const plants = [];
    if (c.l) plants.push({ arm: "l", p: new T.Vector3(...c.l), w: 1 });
    if (c.r) plants.push({ arm: "r", p: new T.Vector3(...c.r), w: 1 });
    wear(MAN); MAN.traversePose = { dirX: 0, dirZ: -1, _plants: plants };
    P.fistT[0].vis = P.fistT[1].vis = true;
    const on = P.fpPlants();
    check(on, `${c.tag}: fpPlants engages`);
    P.poseFpArms(0);
    P.camera.updateMatrixWorld(true);
    for (const pl of plants) {
      const hand = pl.arm === "l" ? P.handL : P.handR, side = pl.arm === "l" ? -1 : 1;
      check(hand.visible, `${c.tag}/${pl.arm}: the hand is drawn`);
      check(hand.userData.pose === "plant", `${c.tag}/${pl.arm}: wears the plant pose (${hand.userData.pose})`);
      const cp = hand.localToWorld(new T.Vector3(pc[0] * side, pc[1], pc[2]));
      const ang = Math.acos(Math.min(1, cp.clone().normalize().dot(pl.p.clone().normalize()))) * 180 / Math.PI;
      worstAng = Math.max(worstAng, ang);
      check(ang < 2.5, `${c.tag}/${pl.arm}: palm over its point on screen (${ang.toFixed(2)} deg off the ray)`);
      const q = hand.getWorldQuaternion(new T.Quaternion());
      const up = new T.Vector3(0, 1, 0).applyQuaternion(q).y, fwd = -new T.Vector3(0, 0, -1).applyQuaternion(q).z;
      worstUp = Math.min(worstUp, up); worstFwd = Math.min(worstFwd, fwd);
      check(up > 0.97, `${c.tag}/${pl.arm}: palm flat (back of the hand up: ${up.toFixed(3)})`);
      check(fwd > 0.97, `${c.tag}/${pl.arm}: fingers along the move (${fwd.toFixed(3)})`);
    }
    if (c.l && c.r) {
      const R = VM.arm("r"), L = VM.arm("l"), d = M.segDist(arr(R.W), arr(R.E), arr(L.W), arr(L.E));
      check(d > RAD_WRIST * (R.k + L.k), `${c.tag}: forearms clear each other (${d.toFixed(3)})`);
    }
  }
  // off again: the weight goes to 0, the fists take their own pose back
  MAN.traversePose = null;
  check(!P.fpPlants() && !(P.fistT[0].plantW > 0) && !(P.fistT[1].plantW > 0), "no traversal: fpPlants lets go");
  console.log(`  palms on their rays within ${worstAng.toFixed(2)} deg; flat ${worstUp.toFixed(3)}; fingers along ${worstFwd.toFixed(3)}`);
  F.gun.visible = was; F.fists.visible = false;
}

// ---------------------------------------------------------------- THE ELBOW IS ONE CLOTH
// Owner: "shirts are not going well over joints". Both open tube ends that
// meet at the elbow (forearm z 1, upper arm z 0) must sit INSIDE the elbow
// ball's flat facets with margin, so no bend shows a notch or z-fights; the
// upper arm is closed (its shoulder end is a dome, no open rim).
{
  const E = H.ELBOW, g = H._geo;
  const ball = g.elbowGeo(), bp = ball.attributes.position, bi = ball.index.array;
  // the ball's inscribed radius: the nearest facet plane to its centre
  let inR = Infinity;
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3();
  for (let i = 0; i < bi.length; i += 3) {
    a.fromBufferAttribute(bp, bi[i]); b.fromBufferAttribute(bp, bi[i + 1]); c.fromBufferAttribute(bp, bi[i + 2]);
    n.subVectors(c, b).cross(new T.Vector3().subVectors(a, b));
    if (n.lengthSq() < 1e-16) continue;
    n.normalize();
    inR = Math.min(inR, Math.abs(n.dot(a)));
  }
  // the widest vertex of each tube within 1 mm of the joint
  const endR = (geo, zJoint, zScale) => {
    const p = geo.attributes.position; let r = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - zJoint) * zScale < 0.001) r = Math.max(r, Math.hypot(p.getX(i), p.getY(i)));
    return r;
  };
  const foreEnd = endR(g.foreGeo(), 1, 0.27), upEnd = endR(g.upperGeo(), 0, 0.29);
  check(foreEnd > 0 && inR - foreEnd >= 0.0012, `elbow: forearm end ${(foreEnd * 1000).toFixed(1)} mm inside the ball's facets (${(inR * 1000).toFixed(1)} mm)`);
  check(upEnd > 0 && inR - upEnd >= 0.0012, `elbow: upper-arm end ${(upEnd * 1000).toFixed(1)} mm inside the ball's facets (${(inR * 1000).toFixed(1)} mm)`);
  check(E.R > 0 && E.W >= 16, "elbow: ball fine enough to stay round");
  // the upper arm is a closed solid past its elbow end: every edge used twice except the elbow rim
  const ui = g.upperGeo().index.array, edges = new Map();
  for (let i = 0; i < ui.length; i += 3) for (let k = 0; k < 3; k++) {
    const p0 = ui[i + k], p1 = ui[i + (k + 1) % 3], key = Math.min(p0, p1) + ":" + Math.max(p0, p1);
    edges.set(key, (edges.get(key) || 0) + 1);
  }
  const up = g.upperGeo().attributes.position;
  let openAway = 0;
  edges.forEach((cnt, key) => { if (cnt !== 1) return; const [p0, p1] = key.split(":").map(Number); if (Math.abs(up.getZ(p0)) > 1e-6 || Math.abs(up.getZ(p1)) > 1e-6) openAway++; });
  check(openAway === 0, `upper arm: the only open rim is inside the elbow ball (${openAway} open edges elsewhere)`);
  console.log(`  elbow: ball facets at ${(inR * 1000).toFixed(1)} mm; forearm end ${(foreEnd * 1000).toFixed(1)} mm, upper end ${(upEnd * 1000).toFixed(1)} mm`);
}

// ---------------------------------------------------------------- THE ARM IS THE BODY'S ARM
/* Owner: "the way they look in third person and first person should look the
   same." With a player body, every FP arm draws the RIG's own arm (fphands
   poseBodyArm): the same limb geometry objects, a viewmodel twin of the same
   materials, at the body's size next to the same hand, the forearm's crease
   ON the hand's wrist and the upper arm's elbow on the forearm's. Run on a
   real rig (character.js) in its own context. */
console.log("BODY ARM (the rig's own arm down the lens)");
{
  const BT = T, BC = CBZ, BH = H;
  const look = { skin: 0xb87955, torso: 0xff7a1a, collar: 0xff7a1a, arms: 0xff7a1a, legs: 0xff7a1a, shoes: 0x201a18, hair: 0x2b1b12 };
  const like = new BT.MeshLambertMaterial({ color: 0xff7a1a }); like.transparent = true;
  const V3 = (x, y, z) => new BT.Vector3(x, y, z);
  for (const [tag, o] of [["man", {}], ["woman", { build: "f" }], ["tee", { shortSleeve: true }]]) {
    const rig = BC.makeCharacter(Object.assign({}, look, o));
    rig.group.updateMatrixWorld(true);
    BC.playerChar = rig;
    for (const side of [1, -1]) {
      const src = BH.bodyArmSource(rig, side);
      check(!!src, `${tag} ${side}: the rig's arm is readable`);
      if (!src) continue;
      const arm = BH.makeArm({ fore: like, upper: like }, side);
      arm.traverse((o) => { o.renderOrder = 1000; });          // (as fpsmode draws its viewmodel)
      const k = 2.56, lens = BH.bodyArmLens(k, rig, side);
      const W = V3(0.10 * side, -0.25, -1.0), S = V3(0.17 * side * k, -0.24 * k, 0.06 * k);
      const E = new BT.Vector3().fromArray(BH.math.solveElbow(S.toArray(), W.toArray(), [side * 0.5, -1, 0.2], lens[0], lens[1]));
      const hq = BH.orientAlong(side, W.clone().sub(E), 0.9, 0, new BT.Quaternion());
      BH.poseArm(arm, W, E, S, hq, k, false);
      arm.updateMatrixWorld(true);
      const B = arm.userData.body, P = arm.userData.parts;
      check(arm.userData.bodyOn === true && !P.fore.visible && !P.upper.visible, `${tag} ${side}: the body's arm draws, the stand-in lathe does not`);
      const px = [...B.map.entries()].filter(([, m]) => m.visible);
      const upper = B.map.get(src.part.userData.main), low = B.map.get(src.lower);
      check(!!upper && upper.visible && upper.geometry === src.part.userData.main.geometry, `${tag} ${side}: the upper arm IS the rig's`);
      // (the forearm too, but for the last of it, which is fitted to the hand however that is turned)
      const A0 = src.lower.geometry.attributes.position, A1 = low.geometry.attributes.position, limb = src.lower.geometry.userData.limb, end = limb.y0 - limb.sy;
      let off = 0, same = A0.count === A1.count;
      for (let i = 0; same && i < A0.count; i++) if (A0.getY(i) > end + 0.07) off = Math.max(off, Math.abs(A0.getX(i) - A1.getX(i)) + Math.abs(A0.getY(i) - A1.getY(i)) + Math.abs(A0.getZ(i) - A1.getZ(i)));
      check(low.visible && same && off < 1e-6, `${tag} ${side}: the forearm IS the rig's down to its wrist (${same ? off.toFixed(5) : A1.count + " corners, not " + A0.count})`);
      if (tag === "tee") check(px.some(([so]) => so === src.part.userData.main.userData.bare && so.material === src.lower.material), `${tag} ${side}: a short sleeve's bare arm comes too`);
      let twinOk = true, flagOk = true, roOk = true;
      for (const [so, m] of px) {
        const sm = so.material, tm = m.material;
        if (tm === sm || !tm.color || tm.color.getHex() !== sm.color.getHex() || tm.type !== sm.type || tm.map !== sm.map) twinOk = false;
        if (!tm.transparent) flagOk = false;
        if (m.renderOrder < 1000) roOk = false;
      }
      check(twinOk, `${tag} ${side}: every piece wears a twin of the rig's own material (type, colour, map)`);
      check(flagOk && roOk, `${tag} ${side}: twins ride the viewmodel's late queue (transparent, renderOrder >= the arm's)`);
      const crease = V3(0, -src.L2, 0).applyMatrix4(B.lo.matrixWorld);
      check(crease.distanceTo(W) < 1e-5, `${tag} ${side}: the forearm's crease is ON the hand's wrist (${(crease.distanceTo(W) * 1000).toFixed(3)})`);
      const elb = V3(0, -src.L1, 0).applyMatrix4(B.sh.matrixWorld), lo0 = V3(0, 0, 0).applyMatrix4(B.lo.matrixWorld);
      check(elb.distanceTo(lo0) < 1e-5, `${tag} ${side}: the upper arm's elbow is the forearm's elbow`);
      const sc = new BT.Vector3().setFromMatrixScale(B.lo.matrixWorld).x;
      check(Math.abs(sc - k * src.mpr) < 1e-6, `${tag} ${side}: the arm is the body's, at its real size beside a life-size hand (${sc.toFixed(3)})`);
      // the forearm's thumb side (+Z) follows the hand's thumb
      const tz = V3(0, 0, 1).transformDirection(B.lo.matrixWorld), th = V3(side > 0 ? -1 : 1, 0, 0).applyQuaternion(hq);
      check(tz.dot(th) > 0.5, `${tag} ${side}: the forearm rolls with the hand (${tz.dot(th).toFixed(2)})`);
      // live: a recolour of the body shows down the lens on the next pose
      const lowerPx = B.map.get(src.lower);
      const was = src.lower.material;
      src.lower.material = BC.cmat(0x2050a0);
      BH.poseArm(arm, W, E, S, hq, k, false);
      check(lowerPx.material.color.getHex() === 0x2050a0, `${tag} ${side}: a redress follows down the lens`);
      src.lower.material = was;
      // the hand wears the body's hand
      const hm = BH.bodyHandMaterial(side, like, rig);
      check(!!hm && hm.color.getHex() === src.cap.material.color.getHex() && hm.transparent, `${tag} ${side}: the FP hand wears the body hand's material`);
      // no body: the stand-in comes back
      BC.playerChar = null;
      BH.poseArm(arm, W, E, S, hq, k, false);
      check(arm.userData.bodyOn === false && P.fore.visible && !B.lo.visible, `${tag} ${side}: with no body the stand-in arm draws`);
      BC.playerChar = rig;
      // a new body replaces every piece of the old
      const rig2 = BC.makeCharacter(Object.assign({}, look, { arms: 0x203040 }));
      BC.playerChar = rig2;
      BH.poseArm(arm, W, E, S, hq, k, false);
      const old = [...B.map.keys()].some((so) => { for (let q = so; q; q = q.parent) if (q === src.part) return true; return false; });
      check(!old, `${tag} ${side}: a new body drops the old body's pieces`);
      BC.playerChar = rig;
    }
  }
  for (const skin of [0xf3d2c1, 0xe8c4b4, 0xc99b80, 0xb87955, 0x8a5a3a, 0x5a3a28, 0x3e271b]) {
    const rig = BC.makeCharacter(Object.assign({}, look, { skin, arms: skin, shortSleeve: true }));
    BC.playerChar = rig;
    for (const side of [1, -1]) {
      const src = BH.bodyArmSource(rig, side), h = BH.bodyHandMaterial(side, like, rig).color.getHex(), a = src.lower.material.color.getHex();
      check(h === skin && a === skin, `skin ${skin.toString(16)} ${side}: hand ${h.toString(16)} and arm ${a.toString(16)} are his skin`);
    }
  }
  BC.playerChar = MAN;
  const lm = BH.bodyArmLens(1, BC.playerChar, 1);
  console.log(`  man: upper arm ${(lm[0] * 100).toFixed(1)} cm, forearm ${(lm[1] * 100).toFixed(1)} cm (hand metres)`);
}

console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);

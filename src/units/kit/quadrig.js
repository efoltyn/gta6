/* ============================================================
   units/kit/quadrig.js — CBZ.quadRig: A QUADRUPED SKELETON FROM DIMS.

   Generalized out of city/dogmodel.js's 24-bone dog. One bone table for any
   four-legged animal: root, pelvis, chest, a neck chain, head, jaw, two ears,
   a tail chain, optional hackle / hump ridges, and three bones per leg
   (front: humerus / forearm / pastern+paw; hind: thigh / shin / hock+paw).
   With the default spec the indices are EXACTLY the dog's.

   API
     CBZ.quadRig.bones(spec?) -> table { BN, LEGB, PARENT, NB, spec, bindPoints(D) }
         spec: { neck: 1, tail: 3, tailStops: [0, .33, .66], ears: true,
                 hackle: true, hump: false }
         BN names: root pelvis chest neck (neck0..) head jaw earL earR
                   tail0.. hackle hump;  LEGB = [[upper, lower, foot] x FL FR HL HR]
         bindPoints(D) -> [[x, y, z] per bone] in model space (nose +X, up +Y,
         ground 0) from the dims the animal file computes:
           D.hipX hipH shX sh, neckB{x,y} headP{x,y} jawP{x,y} earP{x,y,z},
           tailP{x,y} tailL, hackleP{x,y} (hackle), humpP{x,y} (hump),
           FJ{x,y} HJ{x,y} shoulder / hip joints, fa fb (front upper/lower),
           ha hb (hind), legZf legZh (half track widths)
     CBZ.quadRig.makeSkeleton(table, D, name?) -> { bones, skeleton, bindPos }
     CBZ.quadRig.skinnedMesh(geo, mat, rig) -> THREE.SkinnedMesh bound to rig.bones
     CBZ.quadRig.ik2(jx, jy, tx, ty, a, b, bend, out) -> out[0], out[1]
         2-bone IK in the sagittal plane; bend -1 = joint behind (elbow),
         +1 = in front (stifle); writes the two absolute bone angles
     CBZ.quadRig.poseLegs(rig, G, D, body?, opts?)
         bends every leg onto the gait's feet (CBZ.quadGait G.feet) through
         ik2 — the dog's standing-leg solve. body = { pX, pY, pR, cX, cY, cR }
         (pelvis / chest positions + pitch; default = bind), opts.foot(Lg, f)
         may rewrite { x, y, a } (foot point + pastern angle) for postures.

     CBZ.quadRig.layer  THE BODY LAYER: what a blow, a clinch or a fall does
         to a body its own file has already posed. See the block below.

   HOW AN ANIMAL FILE USES IT: const T = CBZ.quadRig.bones({ neck: 2, tail: 5 });
   loft the shell with T.BN / T.LEGB bone ids (CBZ.loftKit), then per animal
   const rig = CBZ.quadRig.makeSkeleton(T, D); CBZ.quadRig.skinnedMesh(geo, mat, rig);
   per frame step CBZ.quadGait and call poseLegs(rig, G, D, body).
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W.CBZ || (W.CBZ = {});
  const PI = Math.PI, HALF = PI / 2;
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function bones(spec) {
    spec = Object.assign({ neck: 1, tail: 3, tailStops: null, ears: true, hackle: true, hump: false }, spec || {});
    const BN = {}, PARENT = [];
    let n = 0;
    const add = function (name, parent) { BN[name] = n; PARENT.push(parent == null ? -1 : BN[parent]); return n++; };
    add("root", null); add("pelvis", "root"); add("chest", "root");
    let prev = "chest";
    for (let i = 0; i < spec.neck; i++) { const nm = i === 0 ? "neck" : "neck" + i; add(nm, prev); prev = nm; }
    if (spec.neck > 1) BN.neck0 = BN.neck;
    add("head", prev); add("jaw", "head");
    if (spec.ears) { add("earL", "head"); add("earR", "head"); }
    prev = "pelvis";
    for (let i = 0; i < spec.tail; i++) { add("tail" + i, prev); prev = "tail" + i; }
    if (spec.hackle) add("hackle", "chest");
    if (spec.hump) add("hump", "chest");
    const LEGB = [];
    for (let L = 0; L < 4; L++) {
      const par = L < 2 ? BN.chest : BN.pelvis;
      const u = n++; PARENT.push(par);
      const l = n++; PARENT.push(u);
      const f = n++; PARENT.push(l);
      LEGB.push([u, l, f]);
    }
    const stops = spec.tailStops || (function () { const s = []; for (let i = 0; i < spec.tail; i++) s.push(spec.tail === 3 ? [0, 0.33, 0.66][i] : i / spec.tail); return s; })();
    function bindPoints(D) {
      const P = new Array(n);
      P[BN.root] = [0, 0, 0];
      P[BN.pelvis] = [D.hipX, D.hipH, 0];
      P[BN.chest] = [D.shX, D.sh, 0];
      for (let i = 0; i < spec.neck; i++) {
        const t = i / spec.neck, id = i === 0 ? BN.neck : BN["neck" + i];
        P[id] = [D.neckB.x + (D.headP.x - D.neckB.x) * t, D.neckB.y + (D.headP.y - D.neckB.y) * t, 0];
      }
      P[BN.head] = [D.headP.x, D.headP.y, 0];
      P[BN.jaw] = [D.jawP.x, D.jawP.y, 0];
      if (spec.ears) { P[BN.earL] = [D.earP.x, D.earP.y, -D.earP.z]; P[BN.earR] = [D.earP.x, D.earP.y, D.earP.z]; }
      for (let i = 0; i < spec.tail; i++) {
        P[BN["tail" + i]] = i === 0 ? [D.tailP.x, D.tailP.y, 0] : [D.tailP.x - D.tailL * stops[i], D.tailP.y, 0];
      }
      if (spec.hackle) { const h = D.hackleP || { x: D.shX, y: D.sh }; P[BN.hackle] = [h.x, h.y, 0]; }
      if (spec.hump) { const h = D.humpP || { x: D.shX, y: D.sh }; P[BN.hump] = [h.x, h.y, 0]; }
      for (let L = 0; L < 4; L++) {
        const front = L < 2, z = (L % 2 === 0 ? -1 : 1) * (front ? D.legZf : D.legZh);
        const J = front ? D.FJ : D.HJ, a = front ? D.fa : D.ha, b = front ? D.fb : D.hb;
        const ids = LEGB[L];
        P[ids[0]] = [J.x, J.y, z];
        P[ids[1]] = [J.x, J.y - a, z];
        P[ids[2]] = [J.x, J.y - a - b, z];
      }
      return P;
    }
    return { BN: BN, LEGB: LEGB, PARENT: PARENT, NB: n, spec: spec, bindPoints: bindPoints };
  }

  function makeSkeleton(table, D, name) {
    const THREE = W.THREE;
    const pts = table.bindPoints(D), NB = table.NB, PARENT = table.PARENT;
    const bs = [];
    for (let i = 0; i < NB; i++) { const b = new THREE.Bone(); b.name = (name || "quad") + i; bs.push(b); }
    for (let i = 0; i < NB; i++) {
      const p = PARENT[i], P = pts[i], Q = p >= 0 ? pts[p] : [0, 0, 0];
      bs[i].position.set(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]);
      if (p >= 0) bs[p].add(bs[i]);
    }
    bs[0]._quadTable = table;
    return { bones: bs, skeleton: null, bindPos: bs.map(function (b) { return b.position.clone(); }), table: table, dims: D };
  }
  function skinnedMesh(geo, mat, rig) {
    const THREE = W.THREE;
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.add(rig.bones[0]);
    mesh.updateMatrixWorld(true);
    rig.skeleton = new THREE.Skeleton(rig.bones);
    mesh.bind(rig.skeleton);
    mesh.castShadow = true;
    rig.mesh = mesh; mesh.userData.boneTable = rig.table; mesh.userData.dims = rig.dims;      // who each bone is (units/kit/coat.js)
    return mesh;
  }

  // 2-bone IK in the sagittal plane: root (jx, jy) -> joint -> end (tx, ty).
  function ik2(jx, jy, tx, ty, a, b, bend, out) {
    let dx = tx - jx, dy = ty - jy, d = Math.hypot(dx, dy);
    const dmin = Math.abs(a - b) + 1e-4, dmax = a + b - 1e-4;
    if (d < 1e-6) { dx = 0; dy = -1; d = dmin; }
    const dc = clamp(d, dmin, dmax);
    const base = Math.atan2(dy, dx);
    const A = Math.acos(clamp((a * a + dc * dc - b * b) / (2 * a * dc), -1, 1));
    const t1 = base + bend * A;
    const ex = jx + a * Math.cos(t1), ey = jy + a * Math.sin(t1);
    out[0] = t1; out[1] = Math.atan2(ty - ey, tx - ex);
    return out;
  }

  // the dog's standing-leg solve, for any rig made by makeSkeleton
  const _ik = [0, 0], _f = { x: 0, y: 0, a: 0 };
  function poseLegs(rig, G, D, body, opts) {
    const T = rig.table, b = rig.bones, bp = rig.bindPos, K = D.K || 1;
    body = body || { pX: D.hipX, pY: D.hipH, pR: 0, cX: D.shX, cY: D.sh, cR: 0 };
    for (let Lg = 0; Lg < 4; Lg++) {
      const front = Lg < 2, F = G.feet[Lg], ids = T.LEGB[Lg];
      const a = front ? D.fa : D.ha, bl = front ? D.fb : D.hb, cl = front ? D.fc : D.hc;
      const bx = front ? body.cX : body.pX, by = front ? body.cY : body.pY, br = front ? body.cR : body.pR;
      const off = bp[ids[0]];
      const jx = bx + Math.cos(br) * off.x - Math.sin(br) * off.y;
      const jy = by + Math.sin(br) * off.x + Math.cos(br) * off.y;
      const su = F.sw ? Math.sin(PI * F.u) : 0;
      _f.x = F.lx; _f.y = F.ly + (D.pawR || 0);
      _f.a = front ? (-HALF + 0.3 - 1.25 * su) : (-HALF + 0.08 - 0.55 * su);
      if (!front && !F.sw) _f.a += 0.25 * clamp((D.feet[Lg].x - F.lx) / (0.3 * K), -1, 1);   // push-off
      if (opts && opts.foot) opts.foot(Lg, _f, jx, jy);
      const wx = _f.x - cl * Math.cos(_f.a), wy = _f.y - cl * Math.sin(_f.a);
      ik2(jx, jy, wx, wy, a, bl, front ? -1 : 1, _ik);
      const t1 = _ik[0], t2 = _ik[1];
      b[ids[0]].rotation.set(0, 0, t1 + HALF - br);
      b[ids[1]].rotation.set(0, 0, t2 - t1);
      b[ids[2]].rotation.set(0, 0, _f.a - t2);
    }
  }

  /* ================================================================ THE BODY LAYER

     A species file poses an animal that is alone. What another body does to it
     (a shoulder driving into it, a grip on its neck, its legs going) is the
     same question on every skeleton, so it is answered once, on the FINISHED
     pose, for all three kinds of body in the game: this kit's bones, the
     canids' (kit/canid.js, five-bone legs) and the bestiary's flat matrices
     (city/wildlife/beast_kit.js).

       layer.begin(m)      before the species' animate: takes last frame's root
                           offset back off (nobody else writes that bone)
       layer.apply(m, o)   after it. o, every field optional, model frame
                           (nose +X, up +Y, radians and metres):
         pitch yaw roll    the trunk turned about (px, py, pz); + pitch lifts
                           the head end
         dx dy dz          and moved
         twist lean        the chest turned / rolled against the hips
         neckY neckP       the neck whipped aside / up
         aim {x,y,z}, aimW the muzzle reaches for this WORLD point
         legs[4]           FL FR HL HR: { plant 0..1, x, y, z, w, fold }
                           plant keeps the foot where the gait put it and
                           bends the leg to it (the default: a shoved animal's
                           feet stay on the ground while its body goes);
                           w brings the foot to (x, y, z) in the model frame;
                           fold draws it up toward its joint (a leg in the air);
                           world: x y z are a point of the world (a paw on him);
                           sx sy sz push the planted foot along with the body

     Legs are re-solved in 3-D about their own bend plane, so a foot that is
     planted stays planted whatever the trunk does over it.                    */
  const layer = (function () {
    let Q = null;
    function maths() {
      if (Q) return Q;
      const T = W.THREE, v = function () { return new T.Vector3(); }, m = function () { return new T.Matrix4(); };
      Q = { X: m(), C: m(), tA: m(), tB: m(), inv: m(), h: v(), k: v(), a: v(), h1: v(), k1: v(), a1: v(), pole: v(), d0: v(), d1: v(), e0: v(), e1: v(), n: v(), g: v(), s: v(),
        q: new T.Quaternion(), q2: new T.Quaternion(), eu: new T.Euler(0, 0, 0, "YZX"), fa: m(), fb: m(), one: new T.Vector3(1, 1, 1), W: [], N: [], has: [] };
      for (let i = 0; i < 80; i++) { Q.W.push(m()); Q.N.push(m()); Q.has.push(0); }
      return Q;
    }
    function def(g) {
      const u = g.userData;
      if (u._bodyLayer !== undefined) return u._bodyLayer;
      let R = null, bones = null, mesh = null, flat = false, BN = null, L = null, neck = null, head = -1, chest = -1, jaw = -1, pelvis = -1;
      if (u.beast && u.beast.bones && u.beast.bones.length >= 33) {
        flat = true; bones = u.beast.bones; mesh = u.beast.mesh;
        pelvis = 0; chest = 2; neck = [3, 4, 5]; head = 6; jaw = 7;
        L = [[15, 16, 17, 14], [20, 21, 22, 19], [24, 25, 26, -1], [28, 29, 30, -1]];
      } else {
        g.traverse(function (o) { if (!mesh && o.isSkinnedMesh && o.skeleton) mesh = o; });
        if (mesh) {
          bones = mesh.skeleton.bones;
          const tb = bones[0]._quadTable;                  // (makeSkeleton here and in canid.js)
          if (tb && tb.BN && tb.LEGB) {
            BN = tb.BN; neck = [BN.neck];
            for (let i = 1; BN["neck" + i] != null; i++) neck.push(BN["neck" + i]);
            head = BN.head; chest = BN.chest; jaw = BN.jaw; pelvis = BN.pelvis;
            // [upper, lower, foot, blade]: the canids' foreleg starts at the blade
            L = tb.LEGB.map(function (q, i) { return q.length === 5 ? [q[1], q[2], q[3], q[0]] : [q[0], q[1], q[2], -1]; });
          }
        }
      }
      if (L) {
        R = { bones: bones, mesh: mesh, flat: flat, L: L, neck: neck, head: head, chest: chest, jaw: jaw, pelvis: pelvis, root: 0, dirty: false,
          base: flat ? null : { p: bones[0].position.clone(), q: bones[0].quaternion.clone() }, par: null, drv: null, muz: null, hw: 0.2, st: {} };
        // who hangs from whom (the flat body's bones know no parents)
        const nb = bones.length, par = new Int16Array(nb).fill(-1);
        if (flat) {
          const P = [-1, 0, 0, 2, 3, 4, 5, 6, 6, 6, 0, 10, 11, 12, 2, 14, 15, 16, 17, 2, 19, 20, 21, 22, 0, 24, 25, 26, 0, 28, 29, 30, 6, 6, 33, 34, 35];
          for (let i = 0; i < nb; i++) par[i] = P[i];
        } else { const at = new Map(); bones.forEach(function (b, i) { at.set(b, i); }); bones.forEach(function (b, i) { par[i] = at.has(b.parent) ? at.get(b.parent) : -1; }); }
        R.par = par;
        // the muzzle (as it stands now, built) in the head's own frame
        const box = mesh.geometry.boundingBox || (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox);
        read(R);
        const M = maths(), hp = M.h.setFromMatrixPosition(M.W[head]), jp = M.k.setFromMatrixPosition(M.W[jaw]);
        const x1 = Math.max(hp.x + 0.05, Math.min(box ? box.max.x : hp.x + 0.2, hp.x + (hp.x - M.a.setFromMatrixPosition(M.W[neck[0]]).x) * 2 + 0.3));
        R.muz = new W.THREE.Vector3(x1, hp.y + (jp.y - hp.y) * 1.3 - (x1 - hp.x) * 0.25, 0).applyMatrix4(M.inv.copy(M.W[head]).invert());
        R.hw = box ? Math.min(box.max.z, -box.min.z) * 0.9 : 0.25;
        M.s.setFromMatrixPosition(M.W[neck[0]]); const nX = M.s.x, nY = M.s.y;
        R.muzX = x1; R.headY = hp.y;
        const mean = function (l, k, c) { return (M.a.setFromMatrixPosition(M.W[L[l][k]])[c] + M.k.setFromMatrixPosition(M.W[L[l + 1][k]])[c]) / 2; };
        R.hipX = mean(2, 0, "x"); R.hipY = mean(2, 0, "y"); R.shX = mean(0, 0, "x"); R.shY = mean(0, 0, "y");
        R.rest = Math.atan2(nY - R.hipY, nX - R.hipX);
        R.fore = mean(0, 2, "x"); R.hind = mean(2, 2, "x"); R.legZ = Math.abs(M.a.setFromMatrixPosition(M.W[L[0][2]]).z);
      }
      u._bodyLayer = R;
      return R;
    }
    // every bone's matrix in the mesh's own space, as it is posed now
    function read(R) {
      const M = maths(), b = R.bones, n = b.length;
      while (M.W.length < n) { M.W.push(new W.THREE.Matrix4()); M.N.push(new W.THREE.Matrix4()); M.has.push(0); }
      if (R.flat) { for (let i = 0; i < n; i++) M.W[i].copy(b[i].matrixWorld); return; }
      for (let i = 0; i < n; i++) {
        M.tA.compose(b[i].position, b[i].quaternion, b[i].scale);
        if (R.par[i] >= 0) M.W[i].multiplyMatrices(M.W[R.par[i]], M.tA); else M.W[i].copy(M.tA);
      }
    }
    function begin(m) {
      const g = m && m.group, R = g && g.userData._bodyLayer;
      if (!R || !R.dirty || R.flat) return;
      R.bones[0].position.copy(R.base.p); R.bones[0].quaternion.copy(R.base.q); R.dirty = false;
    }
    // a frame whose X runs along d and whose Y leans to p
    function frame(out, d, p) {
      const M = Q, x = M.e0.copy(d).normalize(), z = M.n.crossVectors(x, p);
      if (z.lengthSq() < 1e-9) z.set(0, 0, 1).addScaledVector(x, -x.z);
      z.normalize(); const y = M.e1.crossVectors(z, x);
      return out.makeBasis(x, y, z);
    }
    // m = the turn that takes the segment p0->q0 (bend plane pole0) to p1->q1 (pole1), about p0
    function swing(out, p0, q0, pole0, p1, q1, pole1) {
      const M = Q;
      frame(M.fa, M.d0.subVectors(q0, p0), pole0); frame(M.fb, M.d1.subVectors(q1, p1), pole1);
      M.fb.multiply(M.fa.transpose());
      out.makeTranslation(p1.x, p1.y, p1.z).multiply(M.fb).multiply(M.fa.makeTranslation(-p0.x, -p0.y, -p0.z));
      return out;
    }
    const REST = { plant: 1, w: 0, fold: 0, x: 0, y: 0, z: 0 };
    let P0 = null, P1 = null, D1 = null, D2 = null;
    function apply(m, o) {
      const g = m && m.group; if (!g) return null;
      const R = def(g); if (!R) return null;
      const M = maths(), n = R.bones.length;
      if (!P0) { P0 = new W.THREE.Vector3(); P1 = new W.THREE.Vector3(); D1 = new W.THREE.Matrix4(); D2 = new W.THREE.Matrix4(); }
      read(R);
      for (let i = 0; i < n; i++) M.has[i] = 0;
      // ---- the trunk, about its pivot
      M.eu.set(o.roll || 0, o.yaw || 0, o.pitch || 0);
      M.X.makeRotationFromEuler(M.eu);
      const px = o.px || 0, py = o.py || 0, pz = o.pz || 0;
      M.X.multiply(M.tA.makeTranslation(-px, -py, -pz)).premultiply(M.tA.makeTranslation(px + (o.dx || 0), py + (o.dy || 0), pz + (o.dz || 0)));
      // ---- the chest against the hips
      const c = R.chest, tw = o.twist || 0, ln = o.lean || 0;
      M.C.copy(M.X);
      if (tw || ln) {
        M.a.setFromMatrixPosition(M.W[c]);
        M.eu.set(ln, tw, 0);
        M.C.multiply(M.tA.makeTranslation(M.a.x, M.a.y, M.a.z)).multiply(M.tB.makeRotationFromEuler(M.eu)).multiply(M.tA.makeTranslation(-M.a.x, -M.a.y, -M.a.z));
      }
      const set = function (i, X) { M.N[i].multiplyMatrices(X, M.W[i]); M.has[i] = 1; };
      set(0, M.X); if (tw || ln) set(c, M.C);
      // ---- the neck: whipped, then reaching
      const nk = R.neck, J = nk.length + 1, chain = nk.concat([R.head]);
      const aim = o.aim && (o.aimW || 0) > 0.01, ny = o.neckY || 0, np = o.neckP || 0;
      if (aim || Math.abs(ny) + Math.abs(np) > 1e-4) {
        for (let i = 0; i < J; i++) M.N[chain[i]].multiplyMatrices(M.C, M.W[chain[i]]);
        if (ny || np) for (let i = 0; i < J; i++) {
          M.a.setFromMatrixPosition(M.N[chain[i]]);
          M.eu.set(0, ny / J, np / J);
          // about the trunk's own axes, wherever it has been turned
          M.q.setFromEuler(M.eu); M.q2.setFromRotationMatrix(M.C); M.q.premultiply(M.q2).multiply(M.q2.invert());
          D1.makeRotationFromQuaternion(M.q).premultiply(M.tA.makeTranslation(M.a.x, M.a.y, M.a.z)).multiply(M.tA.makeTranslation(-M.a.x, -M.a.y, -M.a.z));
          for (let j = i; j < J; j++) M.N[chain[j]].premultiply(D1);
        }
        if (aim) {
          R.mesh.updateWorldMatrix(true, false);
          M.g.set(o.aim.x, o.aim.y, o.aim.z).applyMatrix4(M.inv.copy(R.mesh.matrixWorld).invert());
          // a neck bends about seventy degrees off the chest and no further: past that the mark is brought round to where it can look
          M.a.setFromMatrixPosition(M.N[chain[0]]);
          { const gx = M.g.x - M.a.x, gz = M.g.z - M.a.z, r = Math.hypot(gx, gz), y = Math.atan2(gz, gx), Y = clamp(y, -1.2, 1.2), far = Math.max(r, 0.8 * (R.muzX - M.a.x));
            if (Y !== y || far > r) { M.g.x = M.a.x + Math.cos(Y) * far; M.g.z = M.a.z + Math.sin(Y) * far; } }
          for (let it = 0; it < 2; it++) for (let i = 0; i < J; i++) {
            M.a.setFromMatrixPosition(M.N[chain[i]]);
            M.d0.copy(R.muz).applyMatrix4(M.N[R.head]).sub(M.a).normalize(); M.d1.copy(M.g).sub(M.a);
            if (M.d1.lengthSq() < 1e-6) continue; M.d1.normalize();
            M.q.setFromUnitVectors(M.d0, M.d1);
            const ang = 2 * Math.acos(clamp(Math.abs(M.q.w), 0, 1)), lim = (i === J - 1 ? 0.4 : 0.55 / nk.length + 0.12);
            let f = o.aimW * (i === J - 1 ? 0.7 : 0.75); if (ang * f > lim) f = lim / ang;
            M.q2.identity().slerp(M.q, f);
            D1.makeRotationFromQuaternion(M.q2).premultiply(M.tA.makeTranslation(M.a.x, M.a.y, M.a.z)).multiply(M.tA.makeTranslation(-M.a.x, -M.a.y, -M.a.z));
            for (let j = i; j < J; j++) M.N[chain[j]].premultiply(D1);
          }
        }
        for (let i = 0; i < J; i++) M.has[chain[i]] = 1;
      }
      // ---- the legs, onto their feet
      for (let l = 0; l < 4; l++) {
        const q = R.L[l], T = l < 2 ? M.C : M.X, w = (o.legs && o.legs[l]) || REST;
        M.h.setFromMatrixPosition(M.W[q[0]]); M.k.setFromMatrixPosition(M.W[q[1]]); M.a.setFromMatrixPosition(M.W[q[2]]);
        const A = M.h.distanceTo(M.k), B = M.k.distanceTo(M.a);
        M.h1.copy(M.h).applyMatrix4(T);
        // where its foot goes: with the body, or where it stood
        M.a1.copy(M.a).applyMatrix4(T);
        if (w.fold) M.a1.lerp(M.h1, w.fold * 0.45);
        if (w.plant) { M.a1.lerp(M.a, w.plant); }
        if (w.sx || w.sy || w.sz) { M.a1.x += w.sx || 0; M.a1.y += w.sy || 0; M.a1.z += w.sz || 0; }
        if (w.w) { M.s.set(w.x, w.y, w.z); if (w.world) { R.mesh.updateWorldMatrix(true, false); M.s.applyMatrix4(M.inv.copy(R.mesh.matrixWorld).invert()); } M.a1.lerp(M.s, w.w); }
        // the bend plane, carried by the trunk
        P0.subVectors(M.k, M.h); M.s.subVectors(M.a, M.h); const sl = M.s.lengthSq() || 1;
        P0.addScaledVector(M.s, -P0.dot(M.s) / sl);
        if (P0.lengthSq() < 1e-8) P0.set(l < 2 ? -1 : 1, 0.01, 0);
        P0.normalize(); P1.copy(P0).transformDirection(T);
        M.s.subVectors(M.a1, M.h1); let d = M.s.length() || 1e-4; M.s.multiplyScalar(1 / d);
        d = clamp(d, Math.abs(A - B) + 1e-3, (A + B) * 0.999);
        M.a1.copy(M.h1).addScaledVector(M.s, d);
        const al = (A * A + d * d - B * B) / (2 * d), hh = Math.sqrt(Math.max(0, A * A - al * al));
        P1.addScaledVector(M.s, -P1.dot(M.s)); if (P1.lengthSq() < 1e-8) P1.set(-M.s.y, M.s.x, 0); P1.normalize();
        M.k1.copy(M.h1).addScaledVector(M.s, al).addScaledVector(P1, hh);
        M.N[q[0]].multiplyMatrices(swing(D1, M.h, M.k, P0, M.h1, M.k1, P1), M.W[q[0]]); M.has[q[0]] = 1;
        M.N[q[1]].multiplyMatrices(swing(D1, M.k, M.a, P0, M.k1, M.a1, P1), M.W[q[1]]); M.has[q[1]] = 1;
        // the foot: flat as it stood while it is down, else with its shin
        const fl = clamp((w.plant == null ? 0 : w.plant) - (w.w || 0), 0, 1);
        D2.makeTranslation(M.a1.x - M.a.x, M.a1.y - M.a.y, M.a1.z - M.a.z);
        if (fl < 0.999) {
          M.q.setFromRotationMatrix(D1); M.q2.identity().slerp(M.q, 1 - fl);
          D2.makeRotationFromQuaternion(M.q2).multiply(M.tA.makeTranslation(-M.a.x, -M.a.y, -M.a.z)).premultiply(M.tA.makeTranslation(M.a1.x, M.a1.y, M.a1.z));
        }
        M.N[q[2]].multiplyMatrices(D2, M.W[q[2]]); M.has[q[2]] = 1;
      }
      // ---- written back
      if (R.flat) {
        for (let i = 0; i < n; i++) {
          if (M.has[i]) continue;
          const p = R.par[i];                    // carried by what it hangs from (parents come first)
          if (p < 0) { set(i, M.X); continue; }
          if (p === 0) { M.N[i].multiplyMatrices(i === c ? M.C : M.X, M.W[i]); M.has[i] = 1; continue; }
          M.N[i].multiplyMatrices(M.N[p], M.inv.copy(M.W[p]).invert().multiply(M.W[i])); M.has[i] = 1;
        }
        for (let i = 0; i < n; i++) R.bones[i].matrixWorld.copy(M.N[i]);
      } else {
        for (let i = 0; i < n; i++) {
          const p = R.par[i];
          if (!M.has[i]) { M.N[i].multiplyMatrices(p >= 0 ? M.N[p] : M.X, p >= 0 ? M.tA.compose(R.bones[i].position, R.bones[i].quaternion, R.bones[i].scale) : M.W[i]); continue; }
          const b = R.bones[i];
          if (p < 0) M.tA.copy(M.N[i]); else M.tA.multiplyMatrices(M.inv.copy(M.N[p]).invert(), M.N[i]);
          if (i === 0) { M.tA.decompose(b.position, b.quaternion, M.s); R.dirty = true; }
          else b.quaternion.setFromRotationMatrix(M.tB.extractRotation(M.tA));
        }
      }
      return R;
    }
    // how far the species' own pose has its forehand up already (radians over the standing back)
    function tilt(R) {
      const M = maths(); read(R);
      M.h.setFromMatrixPosition(M.W[R.L[2][0]]).add(M.k.setFromMatrixPosition(M.W[R.L[3][0]])).multiplyScalar(0.5);
      M.a.setFromMatrixPosition(M.W[R.neck[0]]);
      const a = Math.atan2(M.a.y - M.h.y, M.a.x - M.h.x); if (R.rest == null) R.rest = a;
      return a - R.rest;
    }
    return { def: def, begin: begin, apply: apply, tilt: tilt };
  })();

  const API = { bones: bones, makeSkeleton: makeSkeleton, skinnedMesh: skinnedMesh, ik2: ik2, poseLegs: poseLegs, layer: layer };
  CBZ.quadRig = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})();

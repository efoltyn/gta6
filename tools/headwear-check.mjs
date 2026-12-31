#!/usr/bin/env node
/* tools/headwear-check.mjs — EVERY HAT SITS ON THE HEAD, in plain node.

   Loads the REAL entities/character.js + entities/headwear.js into a vm
   (three r128) and, for every kind x head form (m / f / child) x LOD:
     1. BUILDS: finite geometry, a sane triangle budget, the shell faces out.
     2. NO HEAD THROUGH THE HAT: no hat vertex is inside the head it was cut
        on: the widest of its form (faces.js widest), or, what lies on a face
        (masks, veils, straps), the form's mean one.
     3. SITS ON IT: round the band, every 1/16 of the way, the hat's lower
        edge comes within 5.5 mm of that head (7.5 where cloth bridges the
        folds of an ear): no floating gap.
        (Helmets ride on pads inside the shell and the hijab is a drape; they
        are exempt and say so.)
     4. HAIR UNDER IT: every hair style, built on a real rig, then the hat put
        on through CBZ.headwear.wear: no hair vertex the crown covers is
        outside the crown (no hair poking through), and taking the hat off
        restores the original hair.
     5. CHINSTRAPS hug the jaw: round the chin every strap vertex is within 12 mm
        of a corner of the skin.
     7. PENETRATION, on real rigs, triangle-exact: for every kind x variant x
        body (bearded long-haired man, long-haired woman, child, afro, bun,
        ponytail) x hat LOD x face LOD, a ray from the skull centre to EVERY
        vertex of the head, ears, nose, neck, brows, lids, lips, beard and hair
        must not cross a hat surface first: zero vertices poking through, near
        and far. (Straps are skin-side by design; hair falling OVER a strap is
        allowed, a beard through a chin cup is not.)
     6. THE RIG: c.cap builds the role hat into skinSlots.cap with the hair
        kept, c.hat comes off while swimming and the hair springs back, the
        LOD swap changes hat + hair geometry, owners stack (armor beats
        outfit) and headwear meshes are poolable (vertex colours only where the
        material reads them; only the glass is transparent: the riot shield and
        the moto / race visors).
     8. THE SHOP HAT: every hat economy.js sells names a real kind, and
        bling.js's player sync puts the worn one on the player's head, under a
        uniform's hat, over the gang rag, off on unequip / sell / leaving the
        city, onto a rebuilt rig.
    10. ON FACES OF THEIR OWN: worn by people of ten heritages, thin and heavy,
        young and old, with the hat cut onto each face: nothing of that face
        comes through it, near or in a crowd, and its band still touches.
     9. THE VISOR: a full-face helmet's shell is open behind its visor (the
        face shows) and the visor is tinted see-through glass.

     node tools/headwear-check.mjs [--verbose] [--only=kind,kind]
*/
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const VERBOSE = process.argv.includes("--verbose");
const ctx = vm.createContext({ console, Math, Map, Set, WeakMap, Float32Array, Float64Array, Int32Array, Uint16Array, Uint32Array });
ctx.window = ctx; ctx.self = ctx;
ctx.CBZ = { CONFIG: {}, onThird() {} };
vm.runInContext(read("src/vendor/three.r187.js"), ctx, { filename: "three" });
vm.runInContext(`
  (function(){
    const gc = new Map(), mc = new Map();
    CBZ.mat = (c) => new THREE.MeshLambertMaterial({ color: c });
    CBZ.cmat = (c, o) => { const k = c + "|" + JSON.stringify(o || {}); let m = mc.get(k); if (!m) { m = new THREE.MeshLambertMaterial({ color: c }); m._shared = true; mc.set(k, m); } return m; };
    CBZ.bodyMat = CBZ.cmat;
    CBZ.lookMat = (m) => m;
    CBZ.tintOf = (src, hex) => { const k = "t|" + (src && src.uuid) + "|" + hex; let m = mc.get(k); if (!m) { m = src ? src.clone() : new THREE.MeshLambertMaterial({ color: hex }); m.color.setHex(hex); m._shared = true; mc.set(k, m); } return m; };
    CBZ.paintMesh = (m, hex) => { if (m && m.material && hex != null) m.material = CBZ.tintOf(m.material, hex); };
    CBZ.pbrMat = (c, o) => { const k = "p" + c + "|" + JSON.stringify(o || {}); let m = mc.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: (o && o.roughness) || 0.8 }); m._shared = true; mc.set(k, m); } return m; };
    CBZ.boxGeom = (w, h, d) => { const k = w + "," + h + "," + d; let g = gc.get(k); if (!g) { g = new THREE.BoxGeometry(w, h, d); g._shared = true; gc.set(k, g); } return g; };
  })();`, ctx);
for (const f of ["src/systems/fphands.js", "src/entities/footwear.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js", "src/entities/heritage.js", "src/entities/headwear.js"]) {
  try { vm.runInContext(read(f), ctx, { filename: f }); }
  catch (e) { if (!f.includes("fphands")) throw e; }
}
const { THREE: T, CBZ } = ctx;
const HW = CBZ.headwear, FIT = HW._fit;
let fails = 0, checks = 0;
const seen = new Map();
function check(ok, msg) {
  checks++;
  if (ok) return;
  fails++;
  const k = msg.replace(/[-\d.]+/g, "#");
  const n = (seen.get(k) || 0) + 1; seen.set(k, n);
  if (n === 1 || VERBOSE) console.log("  FAIL " + msg);
}
const MM = 353;                            // a unit of the head frame in mm (faces.js D.unit: 300 across, 406 up, 353 deep)
const FORMS = ["m", "f", "t", "c"];
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const KINDS = ONLY.length ? HW.kinds.filter((k) => ONLY.includes(k)) : HW.kinds;   // --only=ballcap,riot for a quick loop
const VARIANTS = { hood: ["", "mask"], bandana: ["", "mask"], ballcap: ["", "back", "snap"], peaked: ["police", "captain", "chauffeur"], shemagh: ["", "agal", "veil"], beret: ["", "plain"], campaign: ["", "sheriff"], ballistic: ["", "swat"] };
const PADS = "rides on pads, its shell a finger off the head";
const NO_CONTACT = { moto: PADS, race: PADS, ballistic: PADS, pasgt: PADS, b6b47: PADS, riot: PADS, jockey: PADS, hijab: "a drape, not a band" };
const HAS_STRAP = { ballistic: 1, pasgt: 1, b6b47: 1, riot: 1, jockey: 1 };

function verts(g) { const p = g.attributes.position, out = []; for (let i = 0; i < p.count; i++) out.push([p.getX(i), p.getY(i), p.getZ(i)]); return out; }
function hatMeshes(entry) {
  const ms = [];
  for (const role in entry.geos) {
    if (role === "clear") continue;
    const m = new T.Mesh(entry.geos[role], new T.MeshBasicMaterial({ side: T.DoubleSide }));
    m.userData.role = role; m.updateMatrixWorld(true); ms.push(m);
  }
  return ms;
}
const ray = new T.Raycaster();
function hatDist(ms, dir) {
  ray.set(new T.Vector3(FIT.HC[0], FIT.HC[1], FIT.HC[2]), new T.Vector3(dir[0], dir[1], dir[2]));
  let best = Infinity;
  for (const m of ms) { if (m.userData.role === "strap") continue; const h = ray.intersectObject(m, false); for (const x of h) if (x.distance < best) best = x.distance; }
  return best;
}
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/* An exact ray-vs-triangle test from the skull centre, with the triangles
   binned by direction (azimuth x elevation from HC) so a ray only tests the
   handful in its bin. Independent of headwear.js's own maps on purpose. */
const HCx = FIT.HC[0], HCy = FIT.HC[1], HCz = FIT.HC[2];
const BA = 96, BE = 48;
function dirBin(x, y, z) {
  const dx = x - HCx, dy = y - HCy, dz = z - HCz, r = Math.hypot(dx, dy, dz) || 1e-9;
  return [(Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI) * BA, (Math.asin(Math.max(-1, Math.min(1, dy / r))) + Math.PI / 2) / Math.PI * BE];
}
const SLAB = 0.015;
function TriIndex() {
  const T = [], bins = new Map(), slabs = new Map();
  function add(a, b, c) {
    const id = T.length; T.push([a, b, c]);
    for (let j = Math.floor(Math.min(a[1], b[1], c[1]) / SLAB); j <= Math.floor(Math.max(a[1], b[1], c[1]) / SLAB); j++) { let L = slabs.get(j); if (!L) slabs.set(j, L = []); L.push(id); }
    const cs = [dirBin(a[0], a[1], a[2]), dirBin(b[0], b[1], b[2]), dirBin(c[0], c[1], c[2])];
    let a0 = Math.min(cs[0][0], cs[1][0], cs[2][0]), a1 = Math.max(cs[0][0], cs[1][0], cs[2][0]);
    if (a1 - a0 > BA / 2) { const u = cs.map((q) => (q[0] < BA / 2 ? q[0] + BA : q[0])); a0 = Math.min(...u); a1 = Math.max(...u); }
    let e0 = Math.min(cs[0][1], cs[1][1], cs[2][1]), e1 = Math.max(cs[0][1], cs[1][1], cs[2][1]);
    if (a1 - a0 > BA / 2 || e1 > BE - 2 || e0 < 2) { a0 = 0; a1 = BA - 1; if (e0 + e1 > BE) e1 = BE - 1; else e0 = 0; }
    for (let j = Math.max(0, Math.floor(e0) - 1); j <= Math.min(BE - 1, Math.floor(e1) + 1); j++)
      for (let ii = Math.floor(a0) - 1; ii <= Math.floor(a1) + 1; ii++) {
        const k = j * BA + ((ii % BA) + BA) % BA;
        let L = bins.get(k); if (!L) bins.set(k, L = []);
        if (L[L.length - 1] !== id) L.push(id);
      }
  }
  function addMesh(g, M) {
    const p = g.attributes.position, ix = g.index, v = new T3.Vector3(), P = [];
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)); if (M) v.applyMatrix4(M); P.push([v.x, v.y, v.z]); }
    const n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 3) add(P[ix ? ix.getX(i) : i], P[ix ? ix.getX(i + 1) : i + 1], P[ix ? ix.getX(i + 2) : i + 2]);
  }
  // every hit distance along the unit ray d from HC
  function hits(d) {
    const c = dirBin(HCx + d[0], HCy + d[1], HCz + d[2]);
    const L = bins.get(Math.min(BE - 1, c[1] | 0) * BA + (Math.min(BA - 1, c[0] | 0)));
    const out = [];
    if (!L) return out;
    for (const id of L) {
      const [a, b, q] = T[id];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [q[0] - a[0], q[1] - a[1], q[2] - a[2]];
      const pv = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
      const det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2];
      if (Math.abs(det) < 1e-12) continue;
      const tv = [HCx - a[0], HCy - a[1], HCz - a[2]];
      const u = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) / det;
      if (u < 0 || u > 1) continue;
      const qv = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
      const w = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) / det;
      if (w < 0 || u + w > 1) continue;
      const t = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) / det;
      if (t > 1e-6) out.push(t);
    }
    return out;
  }
  // every distance from the neck's axis, level, on v's side and at its height
  function level(v) {
    const h = Math.hypot(v[0], v[2]) || 1e-9, dx = v[0] / h, dz = v[2] / h, out = [];
    for (const id of slabs.get(Math.floor(v[1] / SLAB)) || []) {
      const q = T[id], X = [];
      for (let k = 0; k < 3; k++) { const A = q[k], B = q[(k + 1) % 3], u = A[1] - v[1], w = B[1] - v[1]; if (u * w > 0 || u === w) continue; const f = u / (u - w); X.push([A[0] + (B[0] - A[0]) * f, A[2] + (B[2] - A[2]) * f]); }
      for (let k = 1; k < X.length; k++) { const s0 = X[0][0] * dz - X[0][1] * dx, s1 = X[k][0] * dz - X[k][1] * dx; if (s0 * s1 > 0 || s0 === s1) continue; const f = s0 / (s0 - s1), r = (X[0][0] + (X[k][0] - X[0][0]) * f) * dx + (X[0][1] + (X[k][1] - X[0][1]) * f) * dz; if (r > 0) out.push(r); }
    }
    return out;
  }
  return { addMesh, hits, level, get size() { return T.length; } };
}
/* What is drawn on down a neck is measured there from the neck's own axis: a ray from the middle of the head runs along that skin.
   along(kind, form, v): [how far out v is, f(X) every distance of X's triangles on its way] */
const ON_NECK = { balaclava: 1 }, JAW = {};
function along(kind, form, v) {
  if (ON_NECK[kind] && v[1] < 0.12) { const S = JAW[form] || (JAW[form] = HW._fit.skull(form, true)); if (v[1] * 386.7 < S.jaw(Math.atan2(v[0] / S.ux, v[2] / S.uz)) - 3) return [Math.hypot(v[0], v[2]), (X) => X.level(v)]; }
  const dv = [v[0] - HCx, v[1] - HCy, v[2] - HCz], d = norm(dv); return [Math.hypot(dv[0], dv[1], dv[2]), (X) => X.hits(d)];
}
const T3 = T;
// the measured skin a hat is cut on (entities/faces.js): the widest head of a form, or its mean one
const FC = CBZ.faces, REAL = {}, SKIN = {};
function skinOf(P, U) { const L = FC.layout(0), S = FC.whole(P, L, null), g = new T.BufferGeometry(), a = new Float32Array(S.length); for (let i = 0; i < S.length; i++) a[i] = S[i] / U[i % 3]; g.setAttribute("position", new T.BufferAttribute(a, 3)); g.setIndex([...L.tri].reduce((o, v, i, A) => { if (i % 3 === 0 && FC.KIND[L.half[v]] !== 1) o.push(v, A[i + 1], A[i + 2]); return o; }, [])); return g; }
function realHead(form, mean) {
  const k = form + (mean ? "" : "+"); if (REAL[k]) return REAL[k];
  const X = TriIndex(); X.addMesh(SKIN[k] = skinOf(mean ? FC.FORM[form] : FC.widest(form), FC.D.unit[form])); return (REAL[k] = X);
}
// how far a band may stand off, by the way round (degrees): cloth drawn over an ear bridges the fold in front of it and behind
const loose = (deg, kind) => (Math.abs(Math.abs(deg) - 90) < 36 ? (kind === "trapper" ? 13 : 7.5) : 5.5);      // (a trapper's flaps hang over the ears)
const facedRole = (entry, role) => !!entry.faced && (entry.faced === "*" || entry.faced.includes(role));

// ---- 1-3, 5: geometry, fit, contact, straps
const report = [];
for (const kind of KINDS) {
  for (const variant of VARIANTS[kind] || [""]) {
    for (const form of FORMS) {
      for (const lod of [0, 1]) {
        const tag = kind + (variant ? ":" + variant : "") + "/" + form + (lod ? "/far" : "");
        let entry;
        try { entry = HW.geometry(kind, form, variant, lod); } catch (e) { check(false, tag + " threw " + e.message); continue; }
        check(!!entry && Object.keys(entry.geos).length > 0, tag + " builds");
        if (!entry) continue;
        let tris = 0, finite = true;
        for (const role in entry.geos) {
          const g = entry.geos[role];
          tris += g.index.count / 3;
          const a = g.attributes.position.array; for (let i = 0; i < a.length; i++) if (!isFinite(a[i])) { finite = false; break; }
          check(!g.attributes.color, tag + " " + role + " has no vertex colours (poolable)");
        }
        check(finite, tag + " finite");
        check(tris < (lod ? 2600 : 7000), tag + " triangle budget (" + tris + ")");
        if (!lod && form === "m") report.push([tag, tris]);
        // the main shell faces out: area-weighted normals point away from the head centre
        const gm = entry.geos.main;
        if (gm && kind !== "hijab" && kind !== "headband" && kind !== "plume" && kind !== "crown") {      // (a tube round the brow: half of it faces in)
          const p = gm.attributes.position, n = gm.attributes.normal; let out = 0, tot = 0;
          for (let i = 0; i < p.count; i++) { const d = [p.getX(i) - 0, p.getY(i) - 0.3, p.getZ(i)]; const s = d[0] * n.getX(i) + d[1] * n.getY(i) + d[2] * n.getZ(i); tot++; if (s > 0) out++; }
          check(out / tot > 0.6, tag + " main shell faces outward (" + (out / tot).toFixed(2) + ")");
        }
        // 2a. no hat vertex inside the head it was cut on (skull, ears, nose, neck):
        // nothing of the head lies further out along the ray from the skull centre
        let worst = 0, worstRole = "";
        for (const role in entry.geos) {
          if (role === "lip") continue;      // (cloth turned in at an opening: it ends on the skin)
          const RH2 = realHead(form, facedRole(entry, role));
          for (const v of verts(entry.geos[role])) {
            const [r, on] = along(kind, form, v);
            let far = 0;
            for (const t of on(RH2)) if (t > far) far = t;
            if (r - far < worst) { worst = r - far; worstRole = role; }
          }
        }
        check(worst > (kind === "trapper" ? -0.0036 : -0.0005), tag + " no hat vertex inside the real head (worst " + (worst * MM).toFixed(1) + " mm, " + worstRole + ")");
        if (lod) continue;
        const cov = entry.cover;
        // 3. contact round the band, against the REAL head
        if (cov && cov.band && !NO_CONTACT[kind]) {
          const cband = cov.band, RH = realHead(form, entry.faced === "*");
          const bins = new Array(16).fill(Infinity);
          for (const role in entry.geos) {
            if (role === "strap" || role === "clear" || role === "tail") continue;
            for (const v of verts(entry.geos[role])) {
              const a = Math.atan2(v[0], v[2]), y = cband(a);
              if (Math.abs(v[1] - y) > 0.03) continue;
              const b = Math.floor(((a + Math.PI) / (2 * Math.PI)) * 16) % 16;
              const dv = [v[0] - HCx, v[1] - HCy, v[2] - HCz], r = Math.hypot(dv[0], dv[1], dv[2]);
              const hs = RH.hits(norm(dv));
              if (!hs.length) continue;
              const d = r - Math.max.apply(null, hs);
              if (d < bins[b]) bins[b] = d;
            }
          }
          let gap = 0, over = -Infinity, gb = 0;
          bins.forEach((g, i) => { const deg = Math.round((i + 0.5) * 22.5 - 180); if (isFinite(g) && g * MM - loose(deg, kind) > over) { over = g * MM - loose(deg, kind); gap = g; gb = deg; } });
          check(over <= 0, tag + " sits on the head it was cut on all round the band (" + (gap * MM).toFixed(1) + " mm off at " + gb + " deg)");
        }
        // 5. chinstraps
        if (HAS_STRAP[kind] && entry.geos.strap) {
          let far = 0; realHead(form, true); const skin = verts(SKIN[form]);
          for (const v of verts(entry.geos.strap)) { if (v[1] > 0.10 || v[2] < 0.05) continue; let d = Infinity; for (const q of skin) { const e = (v[0] - q[0]) ** 2 + (v[1] - q[1]) ** 2 + (v[2] - q[2]) ** 2; if (e < d) d = e; } far = Math.max(far, Math.sqrt(d)); }
          check(far * MM <= 12, tag + " chinstrap hugs the jaw (farthest " + (far * MM).toFixed(1) + " mm)");
        }
      }
    }
  }
}

// ---- 7: PENETRATION on real rigs, both LODs, triangle-exact
const PEN_BODIES = [
  ["bearded man, long hair, broad nose, full lips", { build: "m", hairStyle: "long", beard: "full", faceId: FC.idOf({ form: "m", heritage: "black", seed: 5, weight: 1, years: 1 }) }],
  ["woman, long hair, narrow nose", { build: "f", hairStyle: "long", faceId: FC.idOf({ form: "f", heritage: "white", seed: 9, weight: -1, years: 0 }) }],
  ["child", { build: "m", age: 8, hairStyle: "short" }],
  ["man, afro", { build: "m", hairStyle: "afro", beard: "goatee" }],
  ["woman, bun", { build: "f", hairStyle: "bun" }],
  ["woman, ponytail", { build: "f", hairStyle: "pony" }],
];
// what of a face may stand out of a hat, by the tier of the head (mm): a tenth of a dot on the nearest one of that tier
const SEEN = [0.25, 2.2, 0.6];      // (and 7 under a far hat, which nobody sees nearer than 25 metres)
const PEN_TOL = 0.15 / MM;                 // float noise
function underHat(o) { let n = o; while (n) { if (n.userData && n.userData.headwear) return true; n = n.parent; } return false; }
let penCases = 0;
for (const kind of KINDS) for (const variant of VARIANTS[kind] || [""]) for (const [bname, bo] of PEN_BODIES) {
  const rig = CBZ.makeCharacter(Object.assign({ skin: 0xc89070, hair: 0x2a1c12, torso: 0x334455, legs: 0x223344 }, bo));
  const grp = HW.wear(rig, kind, { owner: "outfit", variant });
  if (!grp) { check(false, kind + " on " + bname + " wears"); continue; }
  for (const hatLod of [1, 2]) for (const headNear of [true, false]) {
    rig.setHandLod(hatLod);
    CBZ.human.faceLod(rig, headNear);
    rig.group.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(grp.matrixWorld).invert();
    const shell = TriIndex(), straps = TriIndex(), lining = [];
    for (const m of grp.children) {
      if (!m.isMesh || !m.visible) continue;
      const role = m.userData.hatRole;
      if (role === "clear") continue;
      // (a hood's lining runs from its rim back to the skin BEHIND the face: a
      // beard hangs over it. What it must not do is asked of it below.)
      // (worn, a hat is one mesh: its lining is a run of its triangles, userData.parts)
      // (and the ends of a tied cloth hang under long hair)
      const parts = m.geometry.userData.parts;
      if (role === "tail") continue;
      if (parts && parts.tail && !parts.inside) { const g = new T.BufferGeometry(); for (const k in m.geometry.attributes) g.setAttribute(k, m.geometry.attributes[k]); const ix = []; for (const r in parts) if (r !== "tail") for (let i = 0; i < parts[r][1]; i++) ix.push(m.geometry.index.array[parts[r][0] + i]); g.setIndex(ix); shell.addMesh(g, m.matrix); continue; }
      if (parts && parts.inside) {
        const some = (keep) => { const g = new T.BufferGeometry(); for (const k in m.geometry.attributes) g.setAttribute(k, m.geometry.attributes[k]); const ix = []; for (const r in parts) if (keep(r)) for (let i = 0; i < parts[r][1]; i++) ix.push(m.geometry.index.array[parts[r][0] + i]); g.setIndex(ix); return g; };
        const q = new T.Mesh(some((r) => r === "inside")); q.matrix.copy(m.matrix); q.matrixAutoUpdate = false; lining.push(q); shell.addMesh(some((r) => r !== "inside" && r !== "lip"), m.matrix); continue;
      }
      if (role === "inside") { lining.push(m); continue; }
      (role === "strap" ? straps : shell).addMesh(m.geometry, m.matrix);
    }
    const worst = {};
    rig.neck.traverse((o) => {
      if (!o.isMesh || underHat(o)) return;
      for (let n = o; n && n !== rig.neck; n = n.parent) if (!n.visible) return;
      const name = o.name || (o.userData.hairStyle ? "hair" : "?");
      if (!headNear && !(name === "head")) return;     // the far face tier changes the skull only
      const M = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld), p = o.geometry.attributes.position, v = new T.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(M);
        if (name === "hair" && kind === "crown" && v.y > rig._hw.active.cover.slice[1](Math.atan2(v.x, v.z))) continue;      // (it is open at the top: big hair comes out over the points)
        const [r, on] = along(kind, rig.headForm || "m", [v.x, v.y, v.z]);
        if (r < 1e-5) continue;
        let t = Infinity;
        for (const h of on(shell)) if (h < t) t = h;
        if (name === "beard") for (const h of on(straps)) if (h < t) t = h;
        if (name === "beard" && v.y < 0 && kind === "shemagh") continue;      // (below the chin a beard hangs over what is wound round the neck)
        if (t < r - PEN_TOL && (!worst[name] || r - t > worst[name][0])) worst[name] = [r - t, v.x.toFixed(3) + "," + v.y.toFixed(3) + "," + v.z.toFixed(3)];
      }
    });
    penCases++;
    // the opening is an opening: straight ahead of the eyes (and of the mouth,
    // where no cloth is tied over it) there is neither lining nor hood
    if (lining.length && headNear) {
      const R = rig.faceRest, ray = new T.Raycaster(), o3 = new T.Vector3(), fwd = new T.Vector3(0, 0, 1).transformDirection(grp.matrixWorld), all = grp.children.filter((m) => m.isMesh && m.visible), P = []; let shut = 0;
      for (const s of [-1, 1]) for (const x of [-0.036, -0.018, 0, 0.018, 0.036]) for (const y of [-0.012, 0, 0.012]) P.push([s * R.eyeX + x, R.eyeY + y, R.eyeZ + 0.045]);
      if (variant !== "mask") for (const x of [-0.07, -0.035, 0, 0.035, 0.07]) for (const y of [-0.02, 0, 0.02]) P.push([x, R.mouthY - 0.30 + y, R.lipZ + 0.02]);
      const asked = P.length; for (const q of P) { o3.set(q[0], q[1], q[2]).applyMatrix4(rig.head.matrixWorld); ray.set(o3, fwd); ray.far = 0.6; if (all.some((m) => ray.intersectObject(m, false).length)) shut++; }
      check(asked > 20 && shut / asked < 0.12, kind + (variant ? ":" + variant : "") + " on " + bname + ": the face looks out of it (" + shut + " of " + asked + " covered)");
    }
    const bad = Object.keys(worst).filter((k) => worst[k][0] * MM > (hatLod === 2 ? (kind === "headband" && k === "hair" ? Infinity : 7) : k === "hair" && NO_CONTACT[kind] === PADS ? 2 : headNear ? 0 : SEEN[1])).map((k) => k + " " + (worst[k][0] * MM).toFixed(1) + " mm" + (VERBOSE ? " at " + worst[k][1] : ""));
    check(!bad.length, kind + (variant ? ":" + variant : "") + " on " + bname + " (hat " + (hatLod === 2 ? "far" : "near") + ", face " + (headNear ? "near" : "far") + "): nothing through the hat" + (bad.length ? " (" + bad.join(", ") + ")" : ""));
  }
}

// ---- 4 + 6: on real rigs
const styles = CBZ.human.hairStyles();
const CROWN = KINDS.filter((k) => k !== "headband" && k !== "hijab" && k !== "plume" && k !== "crown");      // (a band has no crown: plumes stand behind one; and a crown is open at the top)
function rigOf(o) { const r = CBZ.makeCharacter(Object.assign({ skin: 0xc89070, hair: 0x2a1c12, torso: 0x334455, legs: 0x223344 }, o)); r.group.updateMatrixWorld(true); return r; }
let hairPairs = 0;
const HAIR_TOL = 0.9 / MM;                 // a hair's own thickness on his own face, half a dot at two metres
for (const build of ["m", "f"]) {
  for (const style of styles) {
    const rig = rigOf({ build, hairStyle: style });
    const hair = rig.skinSlots.hair[0];
    check(!!hair, build + "/" + style + " has hair");
    if (!hair) continue;
    const g0 = hair.geometry;
    const k = rig.profile.headSize / 0.6, form = rig.headForm;
    for (const kind of CROWN) {
      const grp = HW.wear(rig, kind, { owner: "outfit" });
      check(!!grp, build + "/" + style + " wears " + kind);
      if (!hair.visible) { hairPairs++; continue; }     // a durag / hijab takes long hair away entirely
      // (the hat and the hair as he wears them, both on his own face)
      const L = rig._hw.active, cov = L.cover, ms = L.meshes.filter((m) => m.visible && m.userData.hatRole !== "clear").map((m) => { const q = new T.Mesh(m.geometry, new T.MeshBasicMaterial({ side: T.DoubleSide })); q.userData.role = m.userData.hatRole; q.updateMatrixWorld(true); return q; });
      const hp = hair.geometry.attributes.position;
      let out = 0, n = 0, worst = 0, wv = null;
      for (let i = 0; i < hp.count; i += 2) {
        const v = [hp.getX(i) / k, hp.getY(i) / k, hp.getZ(i) / k];
        const a = Math.atan2(v[0], v[2]);
        if (v[1] < cov.band(a) + 0.02) continue;
        const d = [v[0] - FIT.HC[0], v[1] - FIT.HC[1], v[2] - FIT.HC[2]], r = Math.hypot(d[0], d[1], d[2]);
        const hd = hatDist(ms, norm(d));
        n++;
        if (hd < r - HAIR_TOL) { out++; if (r - hd > worst) { worst = r - hd; wv = v.map((x) => x.toFixed(3)).join(","); } }
      }
      hairPairs++;
      check(out === 0, build + "/" + style + " under " + kind + ": no hair through the crown (" + out + "/" + n + ", worst " + (worst * MM).toFixed(1) + " mm" + (VERBOSE && wv ? " at " + wv : "") + ")");
    }
    HW.wear(rig, null, { owner: "outfit" });
    check(hair.geometry === g0, build + "/" + style + " hat off restores the hair");
  }
}
{
  const cop = rigOf({ cap: 0x1b2233, capKind: "peaked:police", build: "f", longHair: true });
  check(cop.skinSlots.cap.length >= 3, "c.cap fills skinSlots.cap with the role hat (" + cop.skinSlots.cap.length + " meshes)");
  check(cop.skinSlots.hair.length === 1 && cop.skinSlots.hair[0].visible, "a capped rig keeps its hair");
  check(HW.worn(cop) === "peaked", "c.cap worn is the peaked cap");
  let tr = 0; cop.skinSlots.cap.forEach((m) => { if (m.material.transparent) tr++; if (m.geometry.attributes.color && !m.material.vertexColors) tr++; if (VERBOSE) console.log("  cap mesh " + m.name + " " + m.material.type + " colours " + m.material.vertexColors); });
  check(tr === 0, "role hat meshes are poolable (opaque, colours only where the material reads them)");
  HW.wear(cop, "ballistic", { owner: "armor" });
  const outfitGrp = cop.neck.children.find((c) => c.name === "headwear-peaked");
  const armorGrp = cop.neck.children.find((c) => c.name === "headwear-ballistic");
  check(outfitGrp && !outfitGrp.visible && armorGrp && armorGrp.visible, "armor helmet beats the outfit cap (one hat drawn)");
  HW.wear(cop, null, { owner: "armor" });
  check(outfitGrp.visible, "helmet off, the cap is back");
  const hairG = cop.skinSlots.hair[0].geometry, hatG = cop.skinSlots.cap[0].geometry;
  cop.setHandLod(2);
  check(cop.skinSlots.hair[0].geometry !== hairG && cop.skinSlots.cap[0].geometry !== hatG, "far LOD swaps hat and compressed hair");
  cop.setHandLod(1);
  check(cop.skinSlots.hair[0].geometry === hairG && cop.skinSlots.cap[0].geometry === hatG, "near LOD swaps them back");

  const bather = rigOf({ hat: "sun", hatColor: 0xe6d3a3, build: "f", longHair: true });
  const bh = bather.skinSlots.hair[0], g1 = bh.geometry;
  const grp = bather.neck.children.find((c) => c.name === "headwear-sun");
  check(grp && grp.visible, "c.hat 'sun' builds the sun hat");
  bather.swimming = true;
  check(!grp.visible && bh.geometry !== g1, "swimming: the hat comes off and the hair springs back");
  bather.swimming = false;
  check(grp.visible && bh.geometry === g1, "out of the water: the hat is back on");
  const capper = rigOf({ hat: "cap", hatColor: 0xc02828 });
  check(!!capper.neck.children.find((c) => c.name === "headwear-ballcap"), "c.hat 'cap' builds the ball cap");
  const kid = rigOf({ cap: 0xe8c020, capKind: "hardhat", age: 8 });
  const kg = kid.neck.children.find((c) => c.name === "headwear-hardhat");
  check(kg && Math.abs(kg.scale.x - kid.profile.headSize / 0.6) < 1e-6, "a child's hat is scaled to the child's head");
  const hj = rigOf({ build: "f", longHair: true });
  HW.wear(hj, "hijab", { owner: "outfit" });
  check(!hj.skinSlots.hair[0].visible, "a hijab covers all the hair");
  HW.wear(hj, null, { owner: "outfit" });
  check(hj.skinSlots.hair[0].visible, "hijab off, the hair shows");
}

// ---- 8: THE SHOP HAT reaches the player's head (economy.js rows -> bling.js
// syncPlayerHat -> headwear.js "shop" owner). The catalog is read from
// economy.js's source; bling.js is the real file, on a stub tick.
{
  const src = read("src/city/economy.js"), rows = {};
  for (const m of src.matchAll(/^\s*("?[\w ]+"?)\s*:\s*\{([^}]*slot:\s*"hat"[^}]*)\}/gm)) {
    const name = m[1].replace(/"/g, ""), body = m[2];
    const look = (body.match(/hatLook:\s*"(\w+)"/) || [])[1], col = (body.match(/hatColor:\s*(0x[0-9a-fA-F]+)/) || [])[1];
    rows[name] = { tag: "wearable", slot: "hat", hatLook: look, hatColor: col ? parseInt(col, 16) : undefined };
  }
  const names = Object.keys(rows);
  check(names.length >= 3, "economy.js sells hats (" + names.join(", ") + ")");
  for (const n of names) check(!!rows[n].hatLook && !!HW.canon(rows[n].hatLook), "shop hat " + n + " names a real headwear kind (" + rows[n].hatLook + ")");
  const inv = {}, fit = {};
  CBZ.game = { mode: "city" };
  CBZ.onUpdate = () => {}; CBZ.onAlways = () => {};
  CBZ.cityEcon = { ITEMS: rows, count: (n) => inv[n] | 0, outfit: () => fit };
  vm.runInContext(read("src/city/bling.js"), ctx, { filename: "bling.js" });
  const sync = CBZ.citySyncPlayerHat;
  check(typeof sync === "function", "bling.js exposes the player hat sync");
  if (sync) {
    const me = rigOf({ build: "m", hairStyle: "short" });
    CBZ.playerChar = me;
    const shopLayer = () => me._hw && me._hw.layers.shop;
    for (const n of names) {
      inv[n] = 1; fit.hat = n; sync(false);
      const want = HW.canon(rows[n].hatLook);
      check(HW.worn(me) === want && shopLayer() && shopLayer().group.visible, "equip " + n + ": the player wears the " + want);
    }
    fit.hat = "Snapback"; sync(false);
    check(shopLayer() && shopLayer().variant === "snap", "the Snapback is the flat-brim snap cut");
    HW.wear(me, "peaked:police", { owner: "outfit" });
    check(HW.worn(me) === "peaked", "a uniform's hat outranks the shop hat");
    HW.wear(me, null, { owner: "outfit" });
    check(HW.worn(me) === "ballcap", "back in civvies, the shop hat is back");
    HW.wear(me, "bandana", { owner: "bandana" });
    check(HW.worn(me) === "ballcap", "the chosen hat covers the gang rag");
    HW.wear(me, null, { owner: "bandana" });
    delete fit.hat; sync(false);
    check(!shopLayer() && HW.worn(me) === null, "unequip takes the hat off");
    fit.hat = "Beanie"; inv.Beanie = 0; sync(false);
    check(!shopLayer(), "a hat you no longer own is not worn");
    inv.Beanie = 1; sync(false);
    const me2 = rigOf({ build: "f", hairStyle: "long" });
    CBZ.playerChar = me2; sync(false);
    check(HW.worn(me2) === "beanie" && !shopLayer(), "a rebuilt player rig gets the hat, the old one loses it");
    sync(true);
    check(HW.worn(me2) === null, "out of the city the shop hat comes off");
    CBZ.playerChar = null;
  }
}

// ---- 9: the face behind a full-face visor
for (const kind of ["moto", "race"].filter((k) => KINDS.includes(k))) for (const form of FORMS) for (const lod of [0, 1]) {
  const entry = HW.geometry(kind, form, "", lod), glass = kind === "race" ? "accent2" : "smoke";
  const ms = hatMeshes(entry).filter((m) => m.userData.role !== glass);
  const gm = hatMeshes(entry).filter((m) => m.userData.role === glass);
  let blocked = 0, seen = 0;
  for (const x of [-0.11, -0.05, 0, 0.05, 0.11]) for (const y of [0.295, 0.33, 0.365]) {
    const d = norm([x, y - HCy, 0.33 - HCz]);
    if (hatDist(ms, d) < Infinity) blocked++;
    if (hatDist(gm, d) < Infinity) seen++;
  }
  check(!blocked && seen === 15, kind + "/" + form + (lod ? "/far" : "") + ": eyes and brows seen through the visor alone (" + blocked + " rays blocked, " + seen + "/15 through glass)");
  const mat = HW.build(kind).children.find((m) => m.userData.hatRole === glass).material;
  check(mat.transparent && !mat.depthWrite && mat.opacity >= 0.3 && mat.opacity <= 0.55, kind + " visor is tinted see-through glass (opacity " + mat.opacity + ")");
}

// ---- 10: on faces of their own
{
  const HERS = Object.values(FC.HER), PEOPLE = [];
  for (const form of ["m", "f"]) for (let i = 0; i < 5; i++) PEOPLE.push([form, FC.idOf({ form, heritage: HERS[(i * 7 + (form === "f" ? 3 : 0)) % HERS.length], seed: 11 + i * 13, weight: [0, 2, -1, 1, 0][i], years: [0, 1, 2, 0, 1][i] })]);
  PEOPLE.push(["c", FC.idOf({ form: "c", heritage: HERS[1], seed: 7, weight: 1, years: 0 })]);
  for (const [form, id] of PEOPLE) {
    const rig = rigOf(form === "c" ? { build: "m", age: 8, faceId: id, hairStyle: "buzz" } : { build: form, faceId: id, hairStyle: "buzz" }), K = FC.solve(id), who = form + " " + JSON.stringify(FC.partsOf(id)).replace(/"/g, "");
    for (const kind of KINDS) for (const variant of kind === "bandana" || kind === "hood" ? ["mask"] : kind === "shemagh" ? ["veil"] : [""]) for (const tier of [0, 2, 1]) {
      HW.wear(rig, kind, { owner: "outfit", variant }); rig.setHandLod(tier === 1 ? 2 : 1); CBZ.human.faceLod(rig, tier !== 1); if (tier !== 1) CBZ.human.faceMid(rig, tier === 2);
      rig.group.updateMatrixWorld(true);
      const grp = rig._hw.active.group, inv = new T.Matrix4().copy(grp.matrixWorld).invert(), X = TriIndex(), tag = kind + (variant ? ":" + variant : "") + " on " + who + " tier " + tier;
      for (const m of grp.children) if (m.isMesh && m.visible && m.userData.hatRole !== "clear" && m.userData.hatRole !== "smoke") X.addMesh(m.geometry, m.matrix);
      const M = new T.Matrix4().multiplyMatrices(inv, rig.head.matrixWorld), p = rig.head.geometry.attributes.position, v = new T.Vector3(), H = TriIndex(); H.addMesh(rig.head.geometry, M);
      let worst = 0, at = ""; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); const [r, on] = along(kind, form, [v.x, v.y, v.z]); if (r < 0.12 && v.y > 0) continue; let t = Infinity; for (const h of on(X)) if (h < t) t = h; if (r - t > worst) { worst = r - t; at = [v.x, v.y, v.z].map((q) => q.toFixed(3)).join(","); } }
      check(worst * MM < SEEN[tier], tag + ": the face stays inside it (" + (worst * MM).toFixed(1) + " mm out at " + at + ")");
      if (tier || NO_CONTACT[kind] || kind === "plume") continue;
      const cov = rig._hw.active.cover, band = cov.band, bins = new Array(16).fill(Infinity); if (!band) continue;
      for (const m of grp.children) { if (!m.isMesh || !m.visible || /strap|clear|tail/.test(m.userData.hatRole)) continue; for (const q of verts(m.geometry)) { const a = Math.atan2(q[0], q[2]); if (Math.abs(q[1] - band(a)) > 0.03) continue; const dv = [q[0] - HCx, q[1] - HCy, q[2] - HCz], hs = H.hits(norm(dv)); if (!hs.length) continue; const b = Math.floor(((a + Math.PI) / (2 * Math.PI)) * 16) % 16, d = Math.hypot(...dv) - Math.max(...hs); if (d < bins[b]) bins[b] = d; } }
      const off = bins.map((g, i) => { const deg = Math.round((i + 0.5) * 22.5 - 180); return isFinite(g) && g * MM > loose(deg, kind) ? (g * MM).toFixed(1) + " mm at " + deg : ""; }).filter(Boolean); check(!off.length, tag + ": its band touches him all round (" + off.join(", ") + ")");
    }
  }
}

if (VERBOSE) for (const [t, n] of report) console.log("  " + t.padEnd(26) + n + " tris");
console.log("headwear-check: " + (checks - fails) + "/" + checks + " passed (" + KINDS.length + " kinds, " + hairPairs + " hair x hat fits, " + penCases + " penetration cases)" + (fails ? "  FAIL" : "  PASS"));
for (const k in NO_CONTACT) if (VERBOSE) console.log("  exempt from band contact: " + k + " — " + NO_CONTACT[k]);
process.exit(fails ? 1 : 0);

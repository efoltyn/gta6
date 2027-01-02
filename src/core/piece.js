/* ============================================================
   core/piece.js — A WALL NOBODY DRAWS IS A HANDFUL OF NUMBERS.

   A house is built of boxes (city/buildings.js lbox). Then its boxes are merged into one mesh (core/batch.js), and the boxes
   themselves stay, hidden: a ray hands one back as what it struck, the hole in a wall is cut by one, the collapse takes the
   house apart by them, a collider names one as its owner. Nine in ten of a house's meshes are such boxes, some fifteen
   thousand in Gang City, and each held what a drawn thing needs: a place, a turn, two matrices of sixteen numbers, a list of
   children, a layer, thirteen objects in all, 1.3 KB on an iPhone, and every collection of garbage walks through all of it.

   CBZ.Piece is that box. To everybody it is a THREE.Mesh: instanceof, isMesh, its methods, its fields. But its place, size,
   turn, matrices and layer are made when somebody asks for one of them, and given back when it is hidden and nobody has asked
   for five seconds; between times there are its numbers. It is born as its numbers. What it was before is what it is again, to
   the bit: it is only given back if the matrices it has are those its numbers and its parent make, and nothing of its own
   hangs on it.
     new CBZ.Piece(geometry, material, x, y, z, sx, sy, sz)
     CBZ.worldOf(o, M)    where it stands, for whoever only wants to know that: o.matrixWorld of anything, and of a piece that
                          is numbers the same matrix, worked out into M. WHOEVER WALKS MANY WALLS ASKS THIS WAY (core/losgrid.js
                          read .matrixWorld of all of them at every rebuild, and all of them were full again)
     CBZ.sizeOf(o, V), CBZ.placeOf(o, V)   its scale and its position in the same way: V holds them if it is only numbers
     CBZ.dataOf(o)        its userData if it has any (null: none), without making one
     CBZ.thinPiece(p, now)  core/heldpack.js, as it walks the scene: true if it is only numbers now
     CBZ.pieceStats       { made, thin, again }: how many were made, are numbers now, were asked for again
   (One that is asked for again and again stays as it is: there is nothing to win.)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !THREE.Mesh || CBZ.Piece) return;
  const REST = 300, OFTEN = 12;                    // sixtieths of a second unasked; times made again, and then it stays
  const S = CBZ.pieceStats = { made: 0, thin: 0, again: 0 };
  // (time, not frames: at fifteen of them a second six hundred were forty seconds, and a town's walls stood whole all that while)
  let tick = 0; if (CBZ.onAlways) CBZ.onAlways(0.02, function () { tick = performance.now() * 0.06; });
  const EMPTY = Object.freeze([]), sample = new THREE.Object3D(), shared = sample.rotation._q === sample.quaternion;
  let ids = 1e9;                                   // (three counts its own from nought)

  function Piece(geometry, material, x, y, z, sx, sy, sz) {
    this.parent = null; this.visible = true; this.geometry = geometry; this.material = material;
    this._x = x; this._y = y; this._z = z; this._sx = sx; this._sy = sy; this._sz = sz;
    this._f = null;                                // what a mesh has besides, while somebody wants it
    this._st = 1;                                  // how many times it has been numbers
    this._ud = null; this._losB = this._losN = this._losJ = undefined;
    S.made++; S.thin++;
  }
  function Full(p) {
    this.t = tick;
    this.position = new THREE.Vector3(p._x, p._y, p._z); this.scale = new THREE.Vector3(p._sx, p._sy, p._sz);
    const q = this.quaternion = new THREE.Quaternion(), e = this.rotation = new THREE.Euler();
    if (shared) { e._q = q; q._e = e; }
    else { e._onChange(function () { q.setFromEuler(e, false); }); q._onChange(function () { e.setFromQuaternion(q, undefined, false); }); }
    if (p._q) q.set(p._q[0], p._q[1], p._q[2], p._q[3]);
    this.matrix = new THREE.Matrix4(); this.matrixWorld = new THREE.Matrix4(); this.layers = new THREE.Layers();
    this.matrix.compose(this.position, q, this.scale);
    if (p.parent) this.matrixWorld.multiplyMatrices(worldOf(p.parent, _pw), this.matrix); else this.matrixWorld.copy(this.matrix);
  }
  const _pw = new THREE.Matrix4(), _o = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
  function worldOf(o, M) {
    if (o.isPiece !== true || o._f !== null) return o.matrixWorld;
    if (o._q) _q.set(o._q[0], o._q[1], o._q[2], o._q[3]); else _q.set(0, 0, 0, 1);
    M.compose(_o.set(o._x, o._y, o._z), _q, _s.set(o._sx, o._sy, o._sz));
    return o.parent ? M.multiplyMatrices(o.parent.matrixWorld, M) : M;
  }
  CBZ.worldOf = worldOf;
  CBZ.sizeOf = function (o, V) { return o.isPiece !== true || o._f !== null ? o.scale : V.set(o._sx, o._sy, o._sz); };
  CBZ.placeOf = function (o, V) { return o.isPiece !== true || o._f !== null ? o.position : V.set(o._x, o._y, o._z); };
  // (and the box round a house asks every wall of it: three's own, with the wall's numbers)
  const _b = new THREE.Box3(), _bm = new THREE.Matrix4(), wholeBox = THREE.Box3.prototype.expandByObject;
  THREE.Box3.prototype.expandByObject = function (o, precise) {
    const g = o.geometry;
    if (o.isPiece !== true || o._f !== null || precise === true || !g || o._ch && o._ch.length) return wholeBox.call(this, o, precise);
    if (g.boundingBox === null) g.computeBoundingBox();
    return this.union(_b.copy(g.boundingBox).applyMatrix4(worldOf(o, _bm)));
  };
  CBZ.dataOf = function (o) { return o.isPiece === true ? o._ud : o.udV || null; };
  function full(p) {
    S.thin--; S.again++;
    if (CBZ.pieceWho) { const k = String(new Error().stack).split("\n").slice(2, 7).map(function (l) { const m = l.match(/([\w.$]*) ?\(?[^ (]*\/([\w-]+\.js)[^:]*:(\d+)/); return m ? m[1] + " " + m[2] + ":" + m[3] : ""; }).filter(function (x) { return x && x.indexOf("piece.js") < 0; }).slice(0, 4).join(" < "); CBZ.pieceWho[k] = (CBZ.pieceWho[k] || 0) + 1; }      // (tools: CBZ.pieceWho = {} says who asks)
    return (p._f = new Full(p));
  }

  const P = Piece.prototype = Object.create(THREE.Mesh.prototype), O = THREE.Object3D.prototype;
  const say = function (k, v) { Object.defineProperty(P, k, { value: v, writable: true, configurable: true }); };
  say("constructor", THREE.Mesh);                  // (a copy of one is a mesh like any other)
  say("isPiece", true); say("isMesh", true); say("type", "Mesh"); say("name", "");
  say("castShadow", false); say("receiveShadow", false); say("frustumCulled", true); say("renderOrder", 0);
  say("matrixAutoUpdate", THREE.Object3D.DEFAULT_MATRIX_AUTO_UPDATE !== false); say("matrixWorldNeedsUpdate", false);
  say("_q", null); say("_ch", null);
  const own = function (k, get, set) { const D = { get: get, configurable: true }; if (set) D.set = set; Object.defineProperty(P, k, D); };
  // (three's own four are not to be replaced; the matrices and the layer may be)
  own("position", function () { const f = this._f || full(this); f.t = tick; return f.position; });
  own("rotation", function () { const f = this._f || full(this); f.t = tick; return f.rotation; });
  own("quaternion", function () { const f = this._f || full(this); f.t = tick; return f.quaternion; });
  own("scale", function () { const f = this._f || full(this); f.t = tick; return f.scale; });
  own("matrix", function () { const f = this._f || full(this); f.t = tick; return f.matrix; }, function (v) { const f = this._f || full(this); f.t = tick; f.matrix = v; });
  own("matrixWorld", function () { const f = this._f || full(this); f.t = tick; return f.matrixWorld; }, function (v) { const f = this._f || full(this); f.t = tick; f.matrixWorld = v; });
  own("layers", function () { const f = this._f || full(this); f.t = tick; return f.layers; }, function (v) { const f = this._f || full(this); f.t = tick; f.layers = v; });
  Object.defineProperty(P, "userData", { configurable: true, get: function () { return this._ud || (this._ud = {}); }, set: function (v) { this._ud = v; } });
  // (the same two names three.js keeps them under, for whoever reads without making: a piece answers with what it has)
  Object.defineProperty(P, "udV", { configurable: true, get: function () { return this._ud === null ? undefined : this._ud; }, set: function (v) { this._ud = v; } });
  Object.defineProperty(P, "layV", { configurable: true, get: function () { return this._f === null ? undefined : this._f.layers; } });
  Object.defineProperty(P, "children", { configurable: true, get: function () { return this._ch || EMPTY; }, set: function (v) { this._ch = v; } });
  Object.defineProperty(P, "id", { configurable: true, get: function () { const v = ids++; Object.defineProperty(this, "id", { value: v }); return v; } });
  for (const k of ["add", "attach"]) say(k, function () { if (!this._ch) this._ch = new Array(0); return O[k].apply(this, arguments); });      // (asked by name: core/matrixskip.js and others hang their own before it)

  /* its matrices follow from its numbers whenever they are asked for: there is nothing to bring up to date */
  say("updateMatrix", function () { if (this._f !== null) O.updateMatrix.call(this); });
  say("updateMatrixWorld", function (force) { if (this._f !== null || this._ch && this._ch.length) O.updateMatrixWorld.call(this, force); });
  say("updateWorldMatrix", function (up, down) {
    if (this._f !== null || this._ch && this._ch.length) { O.updateWorldMatrix.apply(this, arguments); return; }
    if (up && this.parent) this.parent.updateWorldMatrix(true, false);
  });
  const _m = new THREE.Matrix4(), _w = new THREE.Matrix4();
  const same = function (a, b) { a = a.elements; b = b.elements; for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false; return true; };
  const bare = function (o) { for (const k in o) return false; return true; };
  CBZ.Piece = Piece;
  CBZ.thinPiece = function (p, now) {
    const f = p._f; if (f === null) { if (p._ud !== null && bare(p._ud)) p._ud = null; return true; }      // (asked for its userData once and nothing was put in)
    if (!now && tick - f.t < REST || p._st >= OFTEN || !p.parent || p._ch && p._ch.length || p._ud && !bare(p._ud) || f.layers.mask !== 1 || f.rotation.order !== "XYZ") return false;
    const o = f.position, s = f.scale, q = f.quaternion;
    // (its matrices as its numbers and its parent make them, or somebody has put them there himself)
    if (!same(_m.compose(o, q, s), f.matrix) || !same(_w.multiplyMatrices(p.parent.matrixWorld, f.matrix), f.matrixWorld)) return false;
    p._x = o.x; p._y = o.y; p._z = o.z; p._sx = s.x; p._sy = s.y; p._sz = s.z;
    if (q.x !== 0 || q.y !== 0 || q.z !== 0 || q.w !== 1) p._q = [q.x, q.y, q.z, q.w]; else if (p._q) p._q = null;
    p._ud = null; if (p._ch) p._ch = null; p._f = null; p._st++; S.thin++;
    return true;
  };
  // its numbers into a row of ten (place, turn, size), if it is only numbers now
  CBZ.pieceRow = function (p, T, o) {
    if (p.isPiece !== true || p._f !== null) return false;
    const q = p._q; T[o] = p._x; T[o + 1] = p._y; T[o + 2] = p._z; T[o + 3] = q ? q[0] : 0; T[o + 4] = q ? q[1] : 0; T[o + 5] = q ? q[2] : 0; T[o + 6] = q ? q[3] : 1;
    T[o + 7] = p._sx; T[o + 8] = p._sy; T[o + 9] = p._sz; return true;
  };
  /* one that has been numbers already (city/buildings.js, a far house's boxes coming back): its matrices stand */
  CBZ.pieceBack = function (geometry, material, T, o) {
    const p = new Piece(geometry, material, T[o], T[o + 1], T[o + 2], T[o + 7], T[o + 8], T[o + 9]);
    if (T[o + 3] !== 0 || T[o + 4] !== 0 || T[o + 5] !== 0 || T[o + 6] !== 1) p._q = [T[o + 3], T[o + 4], T[o + 5], T[o + 6]];
    return p;
  };
})();

/* ============================================================
   core/piece.js — A WALL NOBODY DRAWS IS A HANDFUL OF NUMBERS.

   A house is built of boxes (city/buildings.js lbox). Then its boxes are merged into one mesh (core/batch.js), and the boxes
   themselves stay, hidden: a ray hands one back as what it struck, the hole in a wall is cut by one, the collapse takes the
   house apart by them, a collider names one as its owner. Nine in ten of a house's meshes are such boxes, some fifteen
   thousand in Gang City, and each held what a drawn thing needs: a place, a turn, two matrices of sixteen numbers, a list of
   children, a layer, thirteen objects in all, 1.3 KB on an iPhone, and every collection of garbage walks through all of it.

   CBZ.Piece is that box. To everybody it is a THREE.Mesh: instanceof, isMesh, its methods, its fields. But its place, size,
   turn, matrices and layer are made when somebody asks for one of them, and given back when it is hidden and nobody has asked
   for ten seconds; between times there are its numbers. What it was before is what it is again, to the bit: it is only given
   back if the matrices it has are those its numbers and its parent make, and nothing of its own hangs on it.
     new CBZ.Piece(geometry, material, x, y, z, sx, sy, sz)
     CBZ.thinPiece(p)     core/heldpack.js, as it walks the scene: true if it is only numbers now
     CBZ.pieceStats       { made, thin, again }: how many were made, are numbers now, were asked for again
   (One that is asked for again and again stays as it is: there is nothing to win.)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !THREE.Mesh || CBZ.Piece) return;
  const REST = 600, OFTEN = 5;                     // frames unasked; times made again, and then it stays
  const S = CBZ.pieceStats = { made: 0, thin: 0, again: 0 };
  let tick = 0; if (CBZ.onAlways) CBZ.onAlways(0.02, function () { tick++; });
  const EMPTY = Object.freeze([]), sample = new THREE.Object3D(), turnQ = sample.rotation._onChangeCallback, turnE = sample.quaternion._onChangeCallback, shared = sample.rotation._q === sample.quaternion;
  let ids = 1e9;                                   // (three counts its own from nought)

  function Piece(geometry, material, x, y, z, sx, sy, sz) {
    this.parent = null; this.visible = true; this.geometry = geometry; this.material = material;
    this._x = x; this._y = y; this._z = z; this._sx = sx; this._sy = sy; this._sz = sz;
    this._f = null;                                // what a mesh has besides, while somebody wants it
    this._st = 0;                                  // 0: as it was made; n: it has been numbers n times (and then its matrices stood)
    this._ud = null; this._losB = this._losN = this._losJ = undefined;
    S.made++;
  }
  function Full(p) {
    this.t = tick;
    this.position = new THREE.Vector3(p._x, p._y, p._z); this.scale = new THREE.Vector3(p._sx, p._sy, p._sz);
    const q = this.quaternion = new THREE.Quaternion(), e = this.rotation = new THREE.Euler();
    if (shared) { e._q = q; q._e = e; e._onChangeCallback = turnQ; q._onChangeCallback = turnE; }
    else { e._onChange(function () { q.setFromEuler(e, false); }); q._onChange(function () { e.setFromQuaternion(q, undefined, false); }); }
    if (p._q) q.set(p._q[0], p._q[1], p._q[2], p._q[3]);
    this.matrix = new THREE.Matrix4(); this.matrixWorld = new THREE.Matrix4(); this.layers = new THREE.Layers();
    if (p._st) {
      this.matrix.compose(this.position, q, this.scale);
      if (p.parent) this.matrixWorld.multiplyMatrices(p.parent.matrixWorld, this.matrix); else this.matrixWorld.copy(this.matrix);
    }
  }
  function full(p) { if (p._st) { S.thin--; S.again++; } return (p._f = new Full(p)); }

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
  Object.defineProperty(P, "children", { configurable: true, get: function () { return this._ch || EMPTY; }, set: function (v) { this._ch = v; } });
  Object.defineProperty(P, "id", { configurable: true, get: function () { const v = ids++; Object.defineProperty(this, "id", { value: v }); return v; } });
  for (const k of ["add", "attach"]) say(k, function () { if (!this._ch) this._ch = []; return O[k].apply(this, arguments); });      // (asked by name: core/matrixskip.js and others hang their own before it)

  const _m = new THREE.Matrix4(), _w = new THREE.Matrix4();
  const same = function (a, b) { a = a.elements; b = b.elements; for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false; return true; };
  const bare = function (o) { for (const k in o) return false; return true; };
  CBZ.Piece = Piece;
  CBZ.thinPiece = function (p) {
    const f = p._f; if (f === null) return p._st > 0;
    if (tick - f.t < REST || p._st >= OFTEN || !p.parent || p._ch && p._ch.length || p._ud && !bare(p._ud) || f.layers.mask !== 1 || f.rotation.order !== "XYZ") return false;
    const o = f.position, s = f.scale, q = f.quaternion;
    // (its matrices as its numbers and its parent make them, or somebody has put them there himself)
    if (!same(_m.compose(o, q, s), f.matrix) || !same(_w.multiplyMatrices(p.parent.matrixWorld, f.matrix), f.matrixWorld)) return false;
    p._x = o.x; p._y = o.y; p._z = o.z; p._sx = s.x; p._sy = s.y; p._sz = s.z;
    if (q.x !== 0 || q.y !== 0 || q.z !== 0 || q.w !== 1) p._q = [q.x, q.y, q.z, q.w]; else if (p._q) p._q = null;
    p._ud = null; if (p._ch) p._ch = null; p._f = null; p._st++; S.thin++;
    return true;
  };
  /* one that has been numbers already (city/buildings.js, a far house's boxes coming back): its matrices stand */
  CBZ.pieceBack = function (geometry, material, T, o) {
    const p = new Piece(geometry, material, T[o], T[o + 1], T[o + 2], T[o + 7], T[o + 8], T[o + 9]);
    if (T[o + 3] !== 0 || T[o + 4] !== 0 || T[o + 5] !== 0 || T[o + 6] !== 1) p._q = [T[o + 3], T[o + 4], T[o + 5], T[o + 6]];
    p._st = 1; S.thin++; return p;
  };
})();

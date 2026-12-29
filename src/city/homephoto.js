/* ============================================================
   city/homephoto.js: A PICTURE OF A REAL PLACE IN THIS WORLD.

   The phone's listings (city/phone.js) and the estate agent's window
   (city/realtor_office.js) show the same photograph of the same house. It is
   one of two things:
     filed   assets/catalog/homes/<key>.jpg, taken in the running game by
             tools/multicam-studio.mjs --target homes, listed in its
             manifest. Good only for the world it was taken in: the key is the
             game and the place (never a listing's number, which moves when a
             lot is added), and a world with another seed files nothing.
     taken   no file: the house's own mesh, photographed here once into a
             small target and kept.

   CBZ.homePhoto
     key(lot)            "city-n43-n796"
     file(lotOrKey)      the filed picture's url, or null
     get(lot, done)      done(image) once: an Image or a canvas, null if there
                         is no taking one. Returns it at once when it is held.
     view(lot, aspect)   where the photographer stands: { cam, look, fov }
    stands(lot, aspect) every place worth trying, best first: functions, a view each
    still(lot, draw)    draw() with its doors shut and nobody about
     wanted()            what the catalogue should hold for this game
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const DIR = "assets/catalog/", W = 384, H = 240;

  function game() { return CBZ.frontier ? "front" : "city"; }
  function num(v) { v = Math.round(v); return v < 0 ? "n" + (-v) : String(v); }
  function key(lot) { return game() + "-" + num(lot.cx) + "-" + num(lot.cz); }
  // a lock-up, a hangar, the Spire's deck: things with a name of their own
  function idKey(id) { return game() + "-" + String(id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }

  /* ---- THE FILES --------------------------------------------------------------- */
  let book = null, asked = false;
  const waiting = [];
  function manifest(then) {
    if (book) { if (then) then(); return; }
    if (then) waiting.push(then);
    if (asked) return;
    asked = true;
    const done = function (m) {
      const ok = m && m.homes && (m.seed == null || (m.seed >>> 0) === (CBZ.WORLD_SEED >>> 0));
      book = ok ? m.homes : {};
      while (waiting.length) { try { waiting.shift()(); } catch (e) {} }
    };
    try { fetch(DIR + "manifest.json").then(function (r) { return r.ok ? r.json() : null; }).then(done, function () { done(null); }); }
    catch (e) { done(null); }
  }
  function file(lot) {
    if (!book) { manifest(); return null; }
    const e = book[typeof lot === "string" ? lot : key(lot)];
    return e ? (typeof e === "string" ? e : e.path || null) : null;
  }

  /* ---- WHERE THE PHOTOGRAPHER STANDS --------------------------------------------
     At a front corner of the house, on the side its drive is on, the lens two
     and a half metres off the ground there: the way a house is sold. He steps
     back until it fills seven tenths of the picture. A tower is taken from
     higher up, or it would be all soffit. */
  const FILL_W = 0.72, FILL_H = 0.66;
  function outward(lot) {
    const b = lot.building || {}, d = b.door || {};
    // (a filling station is its pumps: the way its shop's door looks, from the forecourt)
    if ((lot.metroHome || b.view || b.fuelStation || b.stationRec) && (d.nx || d.nz)) { const l = Math.hypot(d.nx, d.nz) * (lot.metroHome || b.fuelStation || b.stationRec ? 1 : -1); return { x: d.nx / l, z: d.nz / l }; }
    const x = b.ox != null ? b.ox : lot.cx, z = b.oz != null ? b.oz : lot.cz, dx = (d.x != null ? d.x : x) - x, dz = (d.z != null ? d.z : z - 1) - z;
    if (Math.abs(dx) / (b.w || 1) > Math.abs(dz) / (b.d || 1)) return { x: dx < 0 ? -1 : 1, z: 0 };
    return { x: 0, z: dz < 0 ? -1 : 1 };
  }
  function ground(x, z, or) {
    const A = CBZ.city && CBZ.city.arena;
    try { const g = A && A.groundHeightAt ? A.groundHeightAt(x, z) : CBZ.groundBaseAt ? CBZ.groundBaseAt(x, z) : or; return isFinite(g) && g != null ? g : or; } catch (e) { return or; }
  }
  // the house as a box, its roof on it. building.view is a big house with its grounds: the
  // picture is of the house, and as much of its wings and garden as stands close by
  function box(lot) {
    const b = lot.building || {}, v = b.view || b, near = function (all, own) { return b.view && own ? Math.min(all, own * 1.25) : all; };
    const w = near(v.w || lot.w || 20, b.w), d = near(v.d || lot.d || 20, b.d), st = b.storeys || 1;
    const road = b.dressStyle === "chalet" && !b.view ? (outward(lot).x ? d : w) : 0;      // (one tall gable to the road, its ridge going back from it)
    const h = road ? (b.h > 1 ? b.h : st * (b.FH || 3.2)) + road * 0.36 : b.view && b.view.h ? b.view.h : (b.h > 1 ? b.h : st * (b.FH || 3.2)) + (st <= 3 && lot.building ? Math.min(w, d) * 0.22 : 1.5);
    const x = b.view ? v.x : b.ox != null ? b.ox : b.x != null ? b.x : lot.cx, z = b.view ? v.z : b.oz != null ? b.oz : b.z != null ? b.z : lot.cz;
    const p = b.group && b.group.position ? b.group.position.y : 0;
    return { x: x, y: p || ground(x, z, 0), z: z, w: w, d: d, h: lot.building ? h : 3, yaw: b.yaw || 0, low: st <= 4, back: road ? (outward(lot).x ? 1 : -1) : 0 };
  }
  const lens = new THREE.PerspectiveCamera(), pt = new THREE.Vector3();
  // o: { turn: radians round from the front, height: the lens over the ground, fov, near, far }
  function view(lot, aspect, o) {
    o = o || {};
    const q = box(lot), n = outward(lot), b = lot.building || {}, low = q.low, fov = o.fov || 46;
    const turn = o.turn != null ? o.turn : b.driveAt < -0.5 ? -0.62 : 0.62, up = o.height != null ? o.height : low ? 2.5 : q.h * 0.5 + 6;
    const c = Math.cos(turn), s = Math.sin(turn), ax = n.x * c - n.z * s, az = n.z * c + n.x * s;     // from the house to the lens, on the level
    const cy = Math.cos(q.yaw), sy = Math.sin(q.yaw), P = [];
    const put = function (lx, y, lz) { P.push([q.x + lx * cy + lz * sy, q.y + y, q.z - lx * sy + lz * cy]); };
    // the foot and the eaves at the corners, the ridge over the middle (a flat roof: the corners go all the way up)
    const eaves = low ? q.h * 0.74 : q.h, along = q.back ? q.back > 0 : q.w >= q.d;
    for (const i of [-1, 1]) for (const j of [-1, 1]) { put(i * q.w / 2, 0, j * q.d / 2); put(i * q.w / 2, eaves, j * q.d / 2); }
    for (const i of [-1, 1]) { const m = q.back ? 0.56 : 0.36; put(along ? i * q.w * m : 0, q.h, along ? 0 : i * q.d * m); }
    lens.fov = fov; lens.aspect = aspect || 1.6; lens.near = 0.1; lens.updateProjectionMatrix();
    const tv = Math.tan(fov * Math.PI / 360), th = tv * lens.aspect, look = [q.x, q.y + q.h * 0.42, q.z];
    let D = Math.hypot(q.w, q.d) / (2 * th * FILL_W) + Math.min(q.w, q.d) / 2, cam = null;
    for (let i = 0; i < 9; i++) {
      const x = q.x + ax * D, z = q.z + az * D;
      cam = [x, (low ? Math.max(ground(x, z, q.y), q.y - 1.5) : q.y) + up, z];
      lens.position.set(cam[0], cam[1], cam[2]); lens.lookAt(look[0], look[1], look[2]); lens.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9, behind = false;
      for (const e of P) {
        pt.set(e[0], e[1], e[2]).applyMatrix4(lens.matrixWorldInverse); if (pt.z > -0.6) { behind = true; break; }
        const u = pt.x / (-pt.z * th), v = pt.y / (-pt.z * tv); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
      }
      if (behind) { D *= 1.35; continue; }
      const F = Math.max((x1 - x0) / 2 / FILL_W, (y1 - y0) / 2 / FILL_H), E = lens.matrixWorld.elements, l = Math.hypot(look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]);
      const mx = (x0 + x1) / 2 * th * l, my = ((y0 + y1) / 2 - 0.03) * tv * l;                        // to the middle of what is seen, a little more lawn than sky under it
      for (let a = 0; a < 3; a++) look[a] += E[a] * mx + E[4 + a] * my;
      D = Math.max(6, D * (1 + (F - 1) * 0.85));
      if (Math.abs(F - 1) < 0.01 && Math.abs(mx) + Math.abs(my) < 0.05) break;
    }
    return { cam: cam, look: look, fov: fov, dist: Math.hypot(cam[0] - look[0], cam[1] - look[1], cam[2] - look[2]), turn: turn, box: q, out: n };
  }
  /* the places he tries, best first: the front corners from eye height, nearer
     with a wider lens, and only then off a ladder, for what stands in the way */
  function stands(lot, aspect) {
    const s = lot.building && lot.building.driveAt < -0.5 ? -1 : 1, low = box(lot).low, out = [], best = lot.building && lot.building.photo;
    if (best) out.push(function () { return view(lot, aspect, { turn: best[0], height: best[1], fov: best[2] }); });      // (a design that says where it looks best: turn, eye height, lens)
    for (const [height, fov] of low ? [[2.5, 46], [2.5, 60], [3, 34], [4.5, 50], [7, 46], [11, 44]] : [[null, 46], [null, 60]])
      for (const t of [0.62, -0.62, 0.42, -0.42, 0.85, -0.85, 0.15]) out.push(function () { return view(lot, aspect, { turn: t * s, height: height, fov: fov }); });
    return out;
  }
  /* A HOUSE THAT IS BEING SOLD HAS ITS DOOR SHUT AND NOBODY ON THE STEP. draw()
     runs with the doors of this lot closed and every person out of the picture;
     both are as they were when it returns. */
  function still(lot, draw) {
    const undo = [], off = function (o) { if (o && o.visible) { o.visible = false; undo.push(function () { o.visible = true; }); } };
    for (const dr of (lot && lot.building && lot.building.doors) || []) for (const v of [dr && dr.pivot, dr && dr.pivot2]) {
      if (!v || !v.isObject3D || dr.sliding) continue;
      const r = v.rotation.y, was = v.visible; v.rotation.y = 0; v.visible = true; undo.push(function () { v.rotation.y = r; v.visible = was; });
    }
    for (const L of [CBZ.cityPeds, CBZ.cityCops]) for (const p of L || []) off(p && p.group);
    const ch = CBZ.playerChar || CBZ.player; off(ch && ch.group);
    const A = CBZ.city && CBZ.city.arena, S = CBZ.scene, C = CBZ.CONFIG || {}, inst = C.PED_INSTANCED;
    off(S && S.getObjectByName("city-ped-instances")); off(A && A.root && A.root.getObjectByName("city-crowd"));
    C.PED_INSTANCED = false;                                                 // (or the lens itself brings them back in: entities/pedinstance.js pedInstanceView)
    try { return draw(); }
    finally { C.PED_INSTANCED = inst; for (const f of undo) f(); }
  }

  /* ---- TAKING ONE --------------------------------------------------------------- */
  const held = new Map(), link = new Map(), jobs = [];
  const HOLD = CBZ.isMobileDevice ? 10 : 16;
  function keep(k, img) { held.delete(k); held.set(k, img); while (held.size > HOLD) held.delete(held.keys().next().value); }
  function near(lot) { const P = CBZ.player && CBZ.player.pos; return !!P && Math.hypot(P.x - lot.cx, P.z - lot.cz) < 130; }
  // the house's own mesh, apart from the world: a suburb's from its fabric, a town's from its far copy
  function model(lot) {
    const F = CBZ.metroFabric, b = lot.building;
    if (b && typeof b.portrait === "function") return b.portrait();          // (a house of several blocks: all of them)
    if (lot.metroHome) {
      if (!F || !F.housePortrait) return null;
      const m = (CBZ.metroCities || []).concat(CBZ.metroCountryside || []).find(function (q) { return q.id === lot.metro; });
      return m ? F.housePortrait(m.plan, lot.metroIndex) : null;
    }
    return CBZ.cityParcelPortrait ? CBZ.cityParcelPortrait(lot) : null;
  }
  const flat = function (hex) { return new THREE.MeshLambertMaterial({ color: hex }); };
  // a lawn, the walk to the door and the pavement at the kerb: what a house alone in a studio has not got
  function studio(V) {
    const s = new THREE.Scene(), q = V.box, n = V.out, yaw = Math.atan2(n.x, n.z);
    s.background = new THREE.Color(0xa9cfe8);
    s.fog = new THREE.Fog(0xbdd8e6, V.dist * 2.2, V.dist * 9);
    s.add(new THREE.HemisphereLight(0xdce8f4, 0x9a927c, 0.62));
    const sun = new THREE.DirectionalLight(0xfff1da, 0.85);
    sun.position.set(n.x + n.z, 1.6, n.z - n.x); s.add(sun);
    const depth = (Math.abs(n.x) * q.w + Math.abs(n.z) * q.d) / 2, g = new THREE.Group();
    g.position.set(q.x, q.y, q.z); g.rotation.y = yaw; s.add(g);
    const lay = function (w, d, x, z, y, hex) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), flat(hex)); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); g.add(m); };
    const far = V.dist * 12;
    lay(far, far, 0, 0, -0.06, 0x60794a);
    lay(1.6, 8, 0, depth + 4, 0.0, 0xa8a59b);
    lay(far, 2.4, 0, depth + 9.2, 0.01, 0xb0ada4);
    lay(far, 9, 0, depth + 15, 0.0, 0x4a4c50);
    return s;
  }
  function drop(o) { o.traverse(function (m) { if (m.geometry && !m.geometry._shared) m.geometry.dispose(); }); }
  // null: cannot be taken. "wait": the card is still linking what draws it.
  function take(lot) {
    const R = CBZ.renderer, b = lot.building, k = key(lot);
    if (!R || !R.readRenderTargetPixels || !b || !(b.w > 0 && b.d > 0)) return null;
    const ready = link.get(k); if (ready && !ready()) return "wait";
    const live = !!(b.group && b.group.parent && near(lot));
    let m = live ? null : model(lot), lent = false;
    if (!live && !m) {
      if (!b.group) return "wait";                                             // its builder is busy with another tile
      if (!b.group.parent) { m = b.group; lent = true; }                        // built, and streamed out
    }
    const V = view(lot, W / H), cam = new THREE.PerspectiveCamera(V.fov, W / H, 0.2, V.dist * 10);
    cam.position.set(V.cam[0], V.cam[1], V.cam[2]); cam.lookAt(V.look[0], V.look[1], V.look[2]); cam.updateMatrixWorld();
    // the world's own scene is cut off just before the lot, so that nothing across the street stands in the picture
    const r = Math.hypot(V.box.w, V.box.d) / 2;
    if (!m) { cam.near = Math.max(0.2, V.dist - r * 1.9); if (!live) cam.far = V.dist + r * 1.4; cam.updateProjectionMatrix(); }
    const scene = m ? studio(V) : CBZ.scene;
    if (m) scene.add(m);
    // through the screen's own tone curve, so it looks like the street and links nothing new
    const target = THREE.screenTarget(new THREE.WebGLRenderTarget(W, H)), was = R.getRenderTarget(), auto = R.autoClear, vis = b.group && b.group.visible;
    let out = null;
    try {
      if (m && !ready && CBZ.shaderAskScene) { link.set(k, CBZ.shaderAskScene(scene, cam, target)); return "wait"; }
      link.delete(k);
      if (b.group && (lent || !m)) b.group.visible = true;
      R.autoClear = true; R.setRenderTarget(target); if (m) R.render(scene, cam); else still(lot, function () { R.render(scene, cam); });
      const px = new Uint8Array(W * H * 4);
      R.readRenderTargetPixels(target, 0, 0, W, H, px);
      out = document.createElement("canvas"); out.width = W; out.height = H;
      const c = out.getContext("2d"), img = c.createImageData(W, H);
      for (let j = 0; j < H; j++) img.data.set(px.subarray(j * W * 4, (j + 1) * W * 4), (H - 1 - j) * W * 4);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      c.putImageData(img, 0, 0);
    } finally {
      if (b.group && (lent || !m)) b.group.visible = vis;
      R.autoClear = auto; R.setRenderTarget(was); target.dispose();
      if (m) { if (!lent) drop(m); scene.remove(m); scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    }
    return out;
  }

  /* ---- ASKING FOR ONE -------------------------------------------------------------
     One at a time, a breath apart: thirty cards in a window are thirty
     pictures, and none of them is wanted this frame. */
  let timer = 0;
  function pump() {
    timer = 0;
    const j = jobs[0]; if (!j) return;
    let img = null;
    try { img = take(j.lot); } catch (e) { img = null; if (window.console) console.warn("[homephoto]", e && e.message || e); }
    if (img === "wait" && j.tries++ < 80) { jobs.push(jobs.shift()); kick(60); return; }
    jobs.shift();
    if (img === "wait") img = null;
    if (img) keep(j.k, img);
    for (const f of j.done) { try { f(img); } catch (e) {} }
    kick(90);
  }
  function kick(ms) { if (!timer && jobs.length) timer = setTimeout(pump, ms); }
  function shoot(lot, k, done) {
    const j = jobs.find(function (q) { return q.k === k; });
    if (j) j.done.push(done); else jobs.push({ lot: lot, k: k, done: [done], tries: 0 });
    kick(30);
  }
  function get(lot, done) {
    done = done || function () {};
    const k = key(lot), hit = held.get(k);
    if (hit) { keep(k, hit); done(hit); return hit; }
    manifest(function () {
      const url = file(k);
      if (!url || typeof Image === "undefined") { shoot(lot, k, done); return; }
      const im = new Image();
      im.onload = function () { keep(k, im); done(im); };
      im.onerror = function () { delete book[k]; shoot(lot, k, done); };
      im.src = url;
    });
    return null;
  }

  /* ---- WHAT THE CATALOGUE SHOULD HOLD ----------------------------------------------
     The studio (tools/multicam-studio.mjs --target homes) asks this in each game: every
     home and parcel up for sale and every home of the city's own ladder, the
     businesses of the city itself, the lock-ups and hangars. A suburb's houses
     are photographed when they are looked at: there are thousands. */
  function wanted() {
    const Z = CBZ.cityZillow, S = CBZ.cityStorage, A = CBZ.city && CBZ.city.arena, out = [];
    const town = new Set((A && A.lots) || []);
    for (const rec of (Z && Z.listings()) || []) {
      const lot = rec.lot; if (!lot || lot.metroHome || rec.isPublic) continue;
      const land = !lot._homeLot && (rec.category === "land" || lot.isLandParcel), home = rec.category === "residence";
      if (!(land && !lot.survey || home && (rec.homeListed || Z.onMarket(rec)) || rec.category === "commercial" && town.has(lot) && Z.canBuyLot(lot))) continue;
      out.push({ key: key(lot), id: "zl:" + rec.id, name: rec.name, address: rec.address, badge: land ? "LAND" : home ? "HOME" : "BIZ", trade: lot.building && lot.building.fuelStation ? "gas" : lot.kind || "", x: lot.cx, z: lot.cz });
    }
    const spots = S && S.spots ? S.spots() || [] : [];
    for (const s of spots) if (s.prop) out.push({ key: idKey("st:" + s.prop.id), id: "st:" + s.prop.id, name: s.prop.name, badge: s.prop.kind === "hangar" ? "HANGAR" : s.prop.kind === "compound" ? "VAULT" : "GARAGE", x: s.x, z: s.z });
    const mt = CBZ.cityMegaTower ? CBZ.cityMegaTower() : null;
    if (mt && mt.hangar) out.push({ key: idKey("spire:hangar"), id: "spire:hangar", name: "Spire Deck Hangar", badge: "HANGAR", x: mt.hangar.x || 0, z: mt.hangar.z || 0 });
    return out;
  }

  CBZ.homePhoto = { key: key, idKey: idKey, file: file, get: get, view: view, stands: stands, still: still, wanted: wanted, ask: manifest, held: function (lot) { return held.get(key(lot)) || null; } };
})();

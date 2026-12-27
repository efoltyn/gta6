/* lab kit "houses": a row of ordinary homes on their own lots, the way a town
   lays them (city/house_yard.js houseLot.plan, cityMakeBuilding,
   houseLot.dress, at city/towngen.js's own sizes), on one block of real street.

   lab.html?kit=houses&style=ranch,adobe,trailer&tier=mid&storeys=1&seed=0
     style    one a lot, left to right (a town's own order of picking is by wealth)
     tier     poor | mid | rich, one or one a lot: the lot's size and its yard
     storeys  one or one a lot
     seed     moves the row to other ground, so every hash of place deals again
     yard     0 = the shells alone
     exposure, sun   the film's exposure; how far east the sun stands
     dump     1 = what the triangles are, by mesh
   Cameras: at:x,y,z:lx,ly,lz with the row about 0,0, the street at +z; a lot is
   18 m wide (20 for the rich), so lot i of n stands at x = (i - (n - 1) / 2) * 18.
   probe(): draws and triangles a lot, shell and yard. */
CBZ.lab.kit("houses", {
  about: "a row of town homes with their yards at a town's own sizes; draws and triangles a lot",
  uses: ["street", "building"],
  files: ["src/city/house_yard.js", "src/world/island_dressing.js", "src/city/interiorlight.js"],
  params: { style: "ranch,brickhouse,trailer", tier: "mid", storeys: "1", seed: "0", yard: "1", exposure: "0.62", sun: "34" },
  duration: 0.5,
  setup: function (W, P) {
    const THREE = window.THREE, styles = String(P.style).split(","), n = styles.length;
    const of = function (v, i) { const a = String(v).split(","); return a[Math.min(i, a.length - 1)]; };
    const LW = /rich/.test(P.tier) ? 20 : 18, LD = 26, seed = +P.seed || 0;
    // the lab's stage rig and the game's own (core/lights.js) are both lit: a pale wall burns out and its boards are gone
    W.scene.traverse(function (o) { if (o.isLight && o !== CBZ.sun && o !== CBZ.hemi) o.intensity = 0; });
    if (CBZ.renderer) CBZ.renderer.toneMappingExposure = +P.exposure;     // (0.62: about where the game's film grade leaves a mid tone)
    W.scene.background = new THREE.Color(0x5f86ad); W.scene.traverse(function (o) { if (o.isMesh && o.material && o.material.side === THREE.BackSide && o.geometry.type === "SphereGeometry") o.visible = false; });
    CBZ.sun.position.set(+P.sun || 34, 52, 40); CBZ.sun.castShadow = true;
    { const c = CBZ.sun.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 5; c.far = 160; c.updateProjectionMatrix(); CBZ.sun.shadow.mapSize.set(2048, 2048); }
    const S = W.add("street", { name: "street", lot: [n * LW, LD], footway: 2.2, road: 12 });
    const HL = CBZ.houseLot, rows = this.rows = [];
    const grass = new THREE.Mesh(new THREE.BoxGeometry(n * LW, 0.04, LD), new THREE.MeshLambertMaterial({ color: P.ground ? parseInt(P.ground, 16) : 0x33491f }));
    grass.position.set(0, S.kit.profile.yLot + 0.004, 0); grass.receiveShadow = true; W.scene.add(grass);
    // the hashes are of the place: a row somewhere else is another row, so the ground is told a lie and the root is moved back
    for (let i = 0; i < n; i++) {
      const st = Math.max(1, +of(P.storeys, i) || 1), tier = of(P.tier, i), style = styles[i], TR = style === "trailer";
      const cx = (i - (n - 1) / 2) * LW, dx = seed * 137, root = new THREE.Group(); W.scene.add(root); root.name = "home-" + i;
      const holder = new THREE.Group(); holder.name = "homeRoot"; root.add(holder);
      const p = HL.plan({ cx: cx + dx, cz: 0, w: LW, d: LD, nx: 0, nz: 1,
        want: TR ? { w: Math.min(16, LW - 2 * HL.SIDE), d: 8.6 } : { w: Math.min(tier === "poor" ? 10.4 : tier === "rich" ? 13.5 : 12.5, LW - 2 * HL.SIDE), d: Math.min(tier === "poor" ? 9.2 : 11.5, LD * (st >= 2 ? 0.6 : 0.55)) },
        minW: TR ? 11 : undefined, minD: TR ? 8.4 : st >= 2 ? 9 : 8,
        garage: !TR && st <= 3 && (tier !== "poor" || CBZ.hash01(cx + dx, 0, 0x9a8) < 0.4), garageW: tier === "rich" ? HL.GARAGE2 : undefined });
      const b = CBZ.cityMakeBuilding(holder, p.x, p.z, p.w, p.d, st, 0x8a8f96, 1, { stairs: false, retail: false, storefront: false, showroom: false, fh: TR ? 2.8 : undefined, dress: { style: style },
        backDoor: st >= 2 ? { t: p.w * 0.22 } : undefined });
      if (CBZ.cityFlushPools) CBZ.cityFlushPools();
      const shell = this.count(holder);
      const yr = P.yard === "0" ? null : HL.dress(holder, Object.assign({}, p, { y: S.kit.profile.yLot + 0.024, storeys: st, tier: tier, wealth: tier === "poor" ? 0.2 : tier === "rich" ? 0.85 : 0.5, lot: { building: b } }));
      if (CBZ.cityFlushPools) CBZ.cityFlushPools();
      const all = this.count(holder);
      holder.position.x = -dx;
      rows.push({ style: style, worn: b.dressStyle, storeys: st, tier: tier, w: +p.w.toFixed(1), d: +p.d.toFixed(1), garage: !!p.garage, draws: all[0], tris: all[1], shellDraws: shell[0], shellTris: shell[1], yard: !!yr });
    }
    this.S = S;
  },
  count: function (root) {
    let d = 0, t = 0;
    root.traverse(function (o) {
      if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes.position) return;
      const k = o.isInstancedMesh ? o.count : 1; if (!k) return;
      d++; t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * k;
    });
    return [d, t];
  },
  // dump=1: what the triangles are
  names: function (root) {
    const by = {};
    root.traverse(function (o) { if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return; const k = o.isInstancedMesh ? o.count : 1; if (!k) return;
      const m = o.material, n = (o.name || "-") + (m && m.color && !m.vertexColors ? "#" + m.color.getHexString() : ""), q = by[n] || (by[n] = [0, 0]); q[0]++; q[1] += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * k; });
    return Object.keys(by).sort(function (a, b) { return by[b][1] - by[a][1]; }).slice(0, 24).map(function (k) { return k + " " + by[k].join("/"); }).join(", ");
  },
  probe: function (W, P) {
    const self = this; if (P.dump) this.rows.forEach(function (r, i) { r.names = self.names(W.scene.getObjectByName("home-" + i)); });
    const R = this.rows, bad = R.filter(function (r) { return r.worn !== r.style; });
    return { ok: !bad.length, summary: R.map(function (r) { return r.style + " " + r.storeys + "st " + r.tier + " " + r.w + "x" + r.d + ": shell " + r.shellDraws + "/" + r.shellTris + ", lot " + r.draws + "/" + r.tris + (r.names ? "\n      " + r.names + "\n" : ""); }).join("; "), data: { rows: R } };
  },
});

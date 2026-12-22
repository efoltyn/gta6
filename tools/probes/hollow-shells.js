/* tools/probes/hollow-shells.js: WHAT STANDS WITHOUT ITS WALLS, in the live
   page. One read-only expression; returns JSON. Paste it in the console, or:
     node tools/speed.mjs --modes city --ask eval --eval-file tools/probes/hollow-shells.js
   For every building record in the world (root.userData.shells and the lots):
     hollow    its group is in the scene and something of it draws, but the wall
               that should hold it does not (no merged wall drawable, no wall mesh
               left): slabs, lifts, window rooms and fit-outs standing in the air
     lost      a lot whose shell was built and is neither in the scene nor held by
               a stream job: it can never come back
   and for the scene:
     blankMaps drawn materials whose texture has no picture and never got one on
               the GPU (black, or invisible when alpha-tested)
     prune     what the boot prune took, and how much of it was destroyed */
(() => {
  const C = window.CBZ, T = window.THREE, A = C.city && C.city.arena, root = A && A.root;
  if (!root) return JSON.stringify({ error: "no city" });
  const inScene = (o) => { for (let p = o; p; p = p.parent) if (p === C.scene) return true; return false; };
  const held = C.streamHeld ? C.streamHeld() : () => null;
  const seen = new Set(), recs = [];
  const add = (b, use) => { if (b && b.group && !b.park && !seen.has(b.group)) { seen.add(b.group); recs.push([b, use]); } };
  for (const l of (A.lots || []).concat((A.annex && A.annex.lots) || [])) if (l && l.building) add(l.building, (l.plan && l.plan.use) || l.kind);
  for (const b of root.userData.shells || []) add(b, b.facade || "shell");
  const P = C.player.pos, out = { player: [P.x | 0, P.y | 0, P.z | 0], shells: recs.length, standing: 0, hollow: [], lost: [], blankMaps: [], prune: C.slicePruneResult || null,
    destroyed: (C.streamStats && C.streamStats.prunedDisposed) || 0 };
  for (const [b, use] of recs) {
    const at = [use, Math.round(b.ox), Math.round(b.oz), b.storeys];
    if (!inScene(b.group)) { if (!held(b.group)) out.lost.push(at); continue; }
    if (b._tornDown || b.fallen || (C.isBuildingDown && C.isBuildingDown(null, b))) continue;
    out.standing++;
    const bw = (b.group.userData._batchWalls || []).filter((w) => w.parent);
    const own = (b.losMeshes || []).filter((m) => { for (let p = m; p; p = p.parent) if (p === b.group) return true; return false; }).length;
    const tall = bw.reduce((h, w) => { const s = w.geometry.boundingSphere; return Math.max(h, s ? s.radius * w.scale.x : 0); }, 0);
    let drawn = 0; b.group.traverseVisible((o) => { if (o.isMesh && !(o.isInstancedMesh && !o.count)) drawn++; });
    if (!bw.length && !own && drawn) out.hollow.push(at.concat(["drawn " + drawn]));
    else if (bw.length && b.group.visible) { const dead = bw.filter((w) => w.visible && w.geometry._cbzNoDraw).length; if (dead) out.hollow.push(at.concat([dead + " of " + bw.length + " walls packed away while shown", "r " + Math.round(tall)])); }
  }
  const R = C.renderer, maps = new Map();
  C.scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) for (const k in m) {
      const t = m[k]; if (!t || !t.isTexture || t._cbzLazy || t._cbzLive) continue;
      const d = Object.getOwnPropertyDescriptor(t, "image"); if (d && d.get) continue;
      const im = t.image; if (!im || !im.getContext || im.width * im.height > 1) continue;
      const p = R.properties.get(t);
      if (t._cbzW && p && p.__webglTexture && p.__version === t.version) continue;       // given back after a real upload
      const key = (o.name || (o.parent && o.parent.name) || "?") + " ." + k; maps.set(key, (maps.get(key) || 0) + 1);
    }
  });
  out.blankMaps = [...maps];
  const faces = []; C.scene.traverse((o) => { if (/^detail-sheet-sign-face/.test(o.name || "")) faces.push(!!o.visible); });
  out.signFaceSheets = faces;
  return JSON.stringify(out);
})()

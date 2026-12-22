/* tools/probes/hollow-shells.js: WHAT STANDS WITHOUT ITS WALLS, in the live
   page. One read-only expression; returns JSON. Paste it in the console, or:
     node tools/speed.mjs --modes city --ask eval --eval-file tools/probes/hollow-shells.js
   For every building record in the world (root.userData.shells and the lots):
     hollow    its group is in the scene, and more than a third of its storeys'
               faces have no wall: nothing standing 0.5 m or taller on that face
               of that storey. Floors do not count (a building that is only its
               floor slabs is the owner's picture). Or its merged walls are packed
               away while they are shown, which draws nothing.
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
  /* the faces of the storeys that have something standing on them: every solid
     piece the shell keeps (hidden behind its merged copy or not), in the
     building's own frame; a far shell's pieces are rows of boxes on a phone
     (city/buildings.js: _losBoxes, world metres) */
  const inv = new T.Matrix4(), m4 = new T.Matrix4(), bb = new T.Box3();
  const faces = (b) => {
    const got = new Set(), fh = b.FH || 3.2, hw = b.w / 2, hd = b.d / 2;
    b.group.updateWorldMatrix(true, false); inv.copy(b.group.matrixWorld).invert();
    const note = () => {
      if (bb.isEmpty() || bb.max.y - bb.min.y < 0.5) return;
      const on = [Math.abs(bb.min.z + hd) < 0.9, Math.abs(bb.max.z - hd) < 0.9, Math.abs(bb.min.x + hw) < 0.9, Math.abs(bb.max.x - hw) < 0.9];
      const wide = bb.max.x - bb.min.x > 1.6 && bb.max.z - bb.min.z > 1.6;      // (a deck or a core, not a wall)
      if (wide) return;
      for (let k = 0; k < b.storeys; k++) if (Math.min(bb.max.y, (k + 1) * fh - 0.2) - Math.max(bb.min.y, k * fh + 0.2) > 0.35) for (let f = 0; f < 4; f++) if (on[f]) got.add(k * 4 + f);
    };
    b.group.updateWorldMatrix(false, true);
    b.group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      if (o._losBoxes) { const L = o._losBoxes; for (let i = 0; i < L.length; i += 6) { bb.min.set(L[i], L[i + 1], L[i + 2]); bb.max.set(L[i + 3], L[i + 4], L[i + 5]); bb.applyMatrix4(inv); note(); } return; }
      if (/^(slab|lift|stair)/.test(o.name || "")) return;
      const g = o.geometry; if (!g || !g.attributes || !g.attributes.position) return;
      if (!g.boundingBox) { if (!g.attributes.position.array) return; g.computeBoundingBox(); }
      bb.copy(g.boundingBox).applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)); note();
    });
    return got;
  };
  const P = C.player.pos, out = { player: [P.x | 0, P.y | 0, P.z | 0], shells: recs.length, standing: 0, whole: 0, hollow: [], lost: [], blankMaps: [], prune: C.slicePruneResult || null,
    destroyed: (C.streamStats && C.streamStats.prunedDisposed) || 0 };
  for (const [b, use] of recs) {
    const at = [use, Math.round(b.ox), Math.round(b.oz), b.storeys];
    if (!inScene(b.group)) { if (!held(b.group)) out.lost.push(at); continue; }
    if (b._tornDown || b.fallen || (C.isBuildingDown && C.isBuildingDown(null, b))) continue;
    out.standing++;
    const bw = (b.group.userData._batchWalls || []).filter((w) => w.parent);
    const packed = bw.filter((w) => w.visible && w.geometry._cbzNoDraw).length;
    const F = faces(b), n = 4 * b.storeys, open = n - F.size;
    if (open > n / 3) out.hollow.push(at.concat([open + " of " + n + " storey faces have no wall"]));
    else if (packed) out.hollow.push(at.concat([packed + " of " + bw.length + " merged walls packed away while shown"]));
    else out.whole++;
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
  const sheets = []; C.scene.traverse((o) => { if (/^detail-sheet-sign-face/.test(o.name || "")) sheets.push(!!o.visible); });
  out.signFaceSheets = sheets;
  return JSON.stringify(out);
})()

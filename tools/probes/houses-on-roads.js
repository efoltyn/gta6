/* tools/probes/houses-on-roads.js: buildings standing on a carriageway in the
   live page (what is streamed in round the player). One read-only expression,
   returns JSON: [building, x, z, storeys, road owner, the road's run, metres
   onto it, is the drawn ground there road? (street kit region 0, or null where
   the kit laid nothing)]. */
(() => {
  const C = window.CBZ, A = C.city && C.city.arena; if (!A) return "no city";
  const live = (o) => { for (let p = o; p; p = p.parent) if (p === C.scene) return true; return false; };
  const out = [], seen = new Set();
  for (const b of A.root.userData.shells || []) {
    if (!b || !b.group || seen.has(b.group) || !live(b.group)) continue; seen.add(b.group);
    const e = b.group.matrixWorld.elements, c = Math.abs(e[0]), s = Math.abs(e[2]), hw = (b.w * c + b.d * s) / 2, hd = (b.w * s + b.d * c) / 2;
    for (const r of A.roads || []) {
      if (r.elevated || r.tunnel || !(r.len > 0)) continue;
      const w = (r.w || r.width || 10) / 2, x = hw + (r.vertical ? w : r.len / 2) - Math.abs(b.ox - r.x), z = hd + (r.vertical ? r.len / 2 : w) - Math.abs(b.oz - r.z);
      if (x < 0.4 || z < 0.4 || Math.abs((r.y || 0) - e[13]) > 4) continue;
      const px = r.vertical ? r.x : b.ox, pz = r.vertical ? b.oz : r.z;
      out.push([b.dressStyle || b.facade || "shell", Math.round(b.ox), Math.round(b.oz), b.storeys, r.owner || r.name || r.district || "road",
        (r.vertical ? "x " + Math.round(r.x) + ", z " + Math.round(r.z - r.len / 2) + ".." + Math.round(r.z + r.len / 2) : "z " + Math.round(r.z) + ", x " + Math.round(r.x - r.len / 2) + ".." + Math.round(r.x + r.len / 2)) + ", w " + (w * 2),
        +Math.min(x, z).toFixed(1), C.streetKit && C.streetKit.regionAt ? C.streetKit.regionAt(px, pz) : "?"]);
    }
  }
  return JSON.stringify({ player: [C.player.pos.x | 0, C.player.pos.z | 0], standing: seen.size, onRoads: out });
})()

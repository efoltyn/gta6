/* WHAT STANDS IN A WALL. Paste it into a running Frontier page (tools/lab/eval.mjs, or the console): it answers in milliseconds, for
   the towns that are built just then. Everything a town was given to stand about in it (frontier/street.js F.putDown: a fountain, a
   stall, a bench, each with the ground it takes) against every solid that is not its own, and against each other. A fountain ran
   through the garden wall of Rivergate's governor for a week, and every suite was green. */
(() => {
  const F = CBZ.frontier || {}, P = F.putDown || {}, out = [], B = 12, G = new Map(), cell = (x, z) => Math.floor(x / B) + "," + Math.floor(z / B);
  for (const c of CBZ.colliders) {
    if (c.y0 > 1.6 || c.y1 < .25 || c.pushProp) continue;
    for (let i = Math.floor(c.minX / B); i <= Math.floor(c.maxX / B); i++) for (let j = Math.floor(c.minZ / B); j <= Math.floor(c.maxZ / B); j++) { const k = i + "," + j; if (!G.has(k)) G.set(k, []); G.get(k).push(c); }
  }
  const towns = {};
  for (const id in P) {
    const L = P[id].filter((q) => q.what); let near = 0;
    for (const q of L) {
      const R = q.r * .8, seen = new Set(); let own = 0, bad = null;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of G.get(cell(q.x + i * B, q.z + j * B)) || []) {
        if (seen.has(c)) continue; seen.add(c);
        const mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2, dx = Math.max(c.minX - q.x, 0, q.x - c.maxX), dz = Math.max(c.minZ - q.z, 0, q.z - c.maxZ);
        if (Math.hypot(mx - q.x, mz - q.z) < q.r && c.maxX - c.minX < q.r * 2.4 && c.maxZ - c.minZ < q.r * 2.4) { own++; continue; }      // (his own)
        const deep = R - Math.hypot(dx, dz); if (deep > .15 && !(bad && bad[0] > deep)) bad = [deep, c];
      }
      if (own) near++;
      if (bad) out.push([+bad[0].toFixed(1), "town " + id, q.what, Math.round(q.x) + "," + Math.round(q.z), "in " + (bad[1].ref && bad[1].ref.name || "a solid") + " " + (bad[1].maxX - bad[1].minX).toFixed(1) + "x" + (bad[1].maxZ - bad[1].minZ).toFixed(1)].join(" "));
    }
    towns[id] = L.length + (near ? "" : " (not built)");
  }
  return JSON.stringify({ towns, inside: out }, null, 1);
})()

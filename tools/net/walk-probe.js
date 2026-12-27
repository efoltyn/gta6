/* tools/net/walk-probe.js — HOW THE PEOPLE YOU SEE ARE WALKING, body by body.
   Run in a live page (tools/net/live.mjs): curl --data-binary @tools/net/walk-probe.js localhost:18720/guest
   For everybody drawn and on the move, by how far off he is:
     legs   how many times a second the leg that is DRAWN changed (against the picture's own rate)
     still  the longest his legs stood while he went on, in ms (95th of all bodies)
     slide  how fast the foot that carries him goes over the ground, as a share of his pace (0: planted, 1: skating)
     jerk   how unevenly he covers the ground: spread of his pace from picture to picture over its mean        */
return (async () => {
  const SECS = window.__walkSecs || 5, B = [0, 12, 20, 36, 65, 125], T = window.THREE, S = new Map(), cam = CBZ.camera, m = new T.Matrix4(), v = new T.Vector3();
  const guest = CBZ.net && CBZ.net.guest && CBZ.net.guest(), row = () => ({ n: 0, ch: 0, t: 0, hold: 0, slide: [], pace: [] });
  const foot = (g, f) => { m.identity(); for (let o = f; o; o = o.parent) { if (o.matrixAutoUpdate) o.updateMatrix(); m.premultiply(o.matrix); if (o === g) break; } return v.setFromMatrixPosition(m).clone(); };
  let frames = 0, t0 = performance.now(), last = t0;
  const tick = { order: 99998, fn() {
    const now = performance.now(), dt = (now - last) / 1000; last = now; if (dt <= 0) return; frames++;
    const L = guest ? CBZ.netPuppetTargets([]) : (CBZ.cityPeds || []).concat(CBZ.cityCops || []);
    for (const p of L) {
      const ch = p.char, g = p.group; if (!ch || !g || !g.visible || p.dead || p.ko > 0 || p.inCar || p._npcAttached || !ch.low || !ch.low.ll) { S.delete(p); continue; }
      if (p._outN > 0) { S.delete(p); continue; }                        // (nobody has him in the picture)
      const d = Math.hypot(g.position.x - cam.position.x, g.position.z - cam.position.z), e = ch.low.ll.matrixWorld.elements;
      let s = S.get(p); const fl = foot(g, ch.parts.ll.userData.foot || ch.low.ll), fr = foot(g, ch.parts.rl.userData.foot || ch.low.rl);
      if (s) {
        const v0 = Math.hypot(g.position.x - s.x, g.position.z - s.z) / dt; s.v += (v0 - s.v) * 0.2;
        const turned = Math.abs(e[4] - s.a) + Math.abs(e[5] - s.b) + Math.abs(e[6] - s.c) > 1e-5;
        if (s.v > 0.5 && v0 < 9) {
          const k = B.findIndex((x, i) => d >= x && d < B[i + 1]); if (k >= 0) {
            const r = s.r[k] || (s.r[k] = row()); r.n++; r.t += dt; r.pace.push(v0);
            if (turned) { r.ch++; s.hold = 0; } else { s.hold += dt; if (s.hold > r.hold) r.hold = s.hold; }
            r.slide.push(Math.min(Math.hypot(fl.x - s.lx, fl.z - s.lz), Math.hypot(fr.x - s.rx, fr.z - s.rz)) / dt / s.v);
          }
        } else s.hold = 0;
      } else S.set(p, s = { v: 0, hold: 0, r: [] });
      s.x = g.position.x; s.z = g.position.z; s.a = e[4]; s.b = e[5]; s.c = e[6]; s.lx = fl.x; s.lz = fl.z; s.rx = fr.x; s.rz = fr.z; if (!s.all) { s.all = 1; ALL.push(s); }
    }
  } };
  const ALL = []; CBZ.always.push(tick); await new Promise((r) => setTimeout(r, SECS * 1000)); CBZ.always.splice(CBZ.always.indexOf(tick), 1);
  const fps = frames / ((performance.now() - t0) / 1000), mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1), pc = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] || 0;
  const out = { who: guest ? "guest" : "host", fps: +fps.toFixed(1), bands: {} };
  for (let k = 0; k < B.length - 1; k++) {
    const R = ALL.map((s) => s.r[k]).filter((r) => r && r.n > 12); if (!R.length) continue;
    out.bands[B[k] + "-" + B[k + 1] + "m"] = "bodies " + R.length + "  legs " + mean(R.map((r) => r.ch / r.t)).toFixed(1) + "/s  still " + (pc(R.map((r) => r.hold), .95) * 1000).toFixed(0) + "ms  slide " + mean(R.map((r) => mean(r.slide))).toFixed(2) +
      "  jerk " + mean(R.map((r) => { const q = mean(r.pace); return Math.sqrt(mean(r.pace.map((x) => (x - q) ** 2))) / (q || 1); })).toFixed(2);
  }
  return out;
})();

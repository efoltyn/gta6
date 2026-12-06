// THE DISASTER CHECK'S FAILING ROWS, run on Disaster Island in the live page
// the way tools/disaster-check.mjs runs them: a fresh match, the disaster
// forced and stepped to its end, up to eight seconds to settle, then
// CBZ.debrisAudit asked what is resting on nothing; and the match reset
// after the last one. Body of an async view (the last Disaster Island page:
// it leaves the town wrecked). The numbers go in window.__dcheck and in a
// box on the page.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const out = window.__dcheck || (window.__dcheck = { rows: [] });
const lines = [];
// (headless, the pointer lock taken when a match starts is lost again and
// systems/camera.js pauses the match: then stepSim steps nothing and every
// disaster reads never active)
const play = () => { if (CBZ.game.state !== "playing" && CBZ.setState) CBZ.setState("playing"); };
CBZ.requestLock = function () {};
if (!out.ran) {
  out.ran = true;
  for (const id of ["quake", "flood", "hurricane"]) {
    try {
      CBZ.modes.survival.reset(CBZ.game); play();
      if (!CBZ.disasters.force(id)) { out.rows.push({ id: id, err: "not known" }); continue; }
      let active = 0, ended = false;
      for (let i = 0; i < 5400 && !ended; i++) {
        if ((i & 63) === 0) play();
        CBZ.stepSim(1 / 60);
        const st = CBZ.disasters.state();
        if (st === "active") { active++; if (active >= 5400) ended = true; }
        else if (active > 0) ended = true;
        if (i % 150 === 0) await wait(0);
      }
      let quiet = 0;
      for (let k = 0; k < 480 && ended; k++) {
        CBZ.stepSim(1 / 60);
        if (k % 60 === 59 && CBZ.debrisAudit) {
          const a = CBZ.debrisAudit();
          const falling = (a.sources && a.sources.collapse ? a.sources.collapse.falling : 0) + (a.sources && a.sources.tsunami ? a.sources.tsunami.afloat || 0 : 0);
          if (a.debris.live === a.debris.asleep && !falling && !a.debris.gritAloft) { if (++quiet >= 2) break; } else quiet = 0;
        }
        if (k % 150 === 0) await wait(0);
      }
      const a = CBZ.debrisAudit ? CBZ.debrisAudit({ fast: 30, high: 120 }) : null;
      const by = {}, first = [];
      if (a) for (const k in a.sources) {
        const s = a.sources[k]; const n = (s.floating || 0) + (s.roofHover || 0);
        if (n) { by[k] = n; if (s.list && s.list[0]) first.push(k + " " + JSON.stringify(s.list[0]).slice(0, 90)); }
      }
      if (a && a.debris && a.debris.floatList && a.debris.floatList[0]) first.push("debris " + JSON.stringify(a.debris.floatList[0]).slice(0, 90));
      out.rows.push({ id: id, active: active, floating: a ? a.floating : null, roofHover: a ? a.roofHover : null, high: a ? a.high : null, by: by, first: first });
    } catch (e) { out.rows.push({ id: id, err: String(e && e.message || e) }); }
  }
  try {
    CBZ.modes.survival.reset(CBZ.game); play();
    for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 60);
    const r = CBZ.debrisAudit ? CBZ.debrisAudit() : null;
    out.reset = r ? { floating: r.floating, high: r.high, live: r.live, settled: r.settled } : null;
  } catch (e) { out.reset = { err: String(e && e.message || e) }; }
}
for (const r of out.rows) {
  lines.push(r.err ? r.id + ": " + r.err
    : r.id + ": " + (r.floating ? r.floating + " pieces resting on nothing" + (Object.keys(r.by).length ? " (" + Object.keys(r.by).map((k) => r.by[k] + " " + k).join(", ") + ")" : "") : "nothing resting on nothing") + ", " + r.active + " ticks active");
  for (const f of r.first || []) lines.push("   " + f);
}
if (out.reset) lines.push(out.reset.err ? "after the reset: " + out.reset.err : "after the match reset: " + (out.reset.floating || out.reset.live || out.reset.settled ? (out.reset.floating + " floating, " + out.reset.live + " live, " + out.reset.settled + " settled pieces left") : "nothing left behind"));
const el = document.createElement("pre");
el.style.cssText = "position:fixed;right:18px;bottom:18px;max-width:560px;white-space:pre-wrap;font:600 15px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#fff;background:rgba(10,14,20,.8);border-radius:10px;z-index:2147483647;padding:12px 14px;margin:0";
el.textContent = "The disaster check, run on this build:\n" + lines.join("\n");
document.body.appendChild(el);
// the town after the run
return H.air(H.I.cx + 250, H.I.cz + 370, 150, H.I.cx + 10, H.I.cz + 110, { stand: [H.I.cx + 16, 1, H.I.cz + 128] });

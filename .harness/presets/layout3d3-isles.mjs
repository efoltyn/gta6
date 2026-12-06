/* layout3d3-isles.mjs — the island worlds, third wave: what the second
   wave left open. The island towns re-planned (no longer one lattice with
   a building or two per block), every island of The Isles photographed,
   the fire station's engine bay, the used car lot, the island bank robbed
   at gunpoint, the disaster check and the phone. Its own stage
   (lib/layout3d-isles-stage.mjs) boots the island modes; the Disaster
   Island pages come first, then the game switches to The Isles once. */
import fs from "node:fs";
import { layout3dIslesPreset } from "./lib/layout3d-isles-stage.mjs";

// the bank robbery, played in the live page (lib/layout3d3-isles-robbery.js:
// the body of an async view; its verdict is left in window.__robbery)
const ROBBERY = fs.readFileSync(new URL("./lib/layout3d3-isles-robbery.js", import.meta.url), "utf8");

// fly to another island of The Isles and wait until it stands (the player is
// moved there; the archipelago builds it on the loop's always-chain)
const GOTO = (id) => `
  const M = CBZ.ARCHIPELAGO_MAP, o = M.origin, d = M.islands.find((i) => i.id === "${id}");
  const x = o.x + d.x, z = o.z + d.z;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ready = () => { const s = CBZ.archipelago.state(); return s.active === "${id}" && s.full.indexOf("${id}") >= 0 && CBZ.island && Math.hypot(CBZ.island.cx - x, CBZ.island.cz - z) < 5; };
  if (!ready()) {
    for (let k = 0; k < 9000 && !ready(); k++) {
      const gy = CBZ.archipelago.groundAt(x, z);
      CBZ.player.pos.set(x, Math.max(gy, 0) + 1.2, z + 60);
      CBZ.stepSim(1 / 30);
      if (k % 30 === 0) await wait(0);
    }
    for (let k = 0; k < 240; k++) { CBZ.stepSim(1 / 30); if (k % 30 === 0) await wait(0); }
  }
  // (what would fail to draw: an attribute whose array went GPU-only and
  // whose GPU buffer has since been released)
  try {
    const gl = CBZ.renderer.getContext(), KB = self.__cbzGLAttr && self.__cbzGLAttr.get(gl), bad = [];
    CBZ.scene.traverse((o) => {
      const g = o.geometry; if (!g || !g.attributes) return;
      for (const k in g.attributes) { const a = g.attributes[k]; if (a && a._cbzGone && !(KB && KB.get(a) && KB.get(a).buffer)) { bad.push((o.name || "?") + "<" + ((o.parent && o.parent.name) || "?") + ":" + k); break; } }
    });
    (window.__hopBad = window.__hopBad || {})["${id}"] = bad.slice(0, 12).concat(bad.length > 12 ? ["+" + (bad.length - 12)] : []);
  } catch (e) { (window.__hopBad = window.__hopBad || {})["${id}"] = ["diag threw " + e.message]; }
  const I = CBZ.island;`;

const ISLE = (id, name, h) => `return (async () => {${GOTO(id)}
  return H.top(I.cx, I.cz + 30, ${h}, { stand: [I.cx, 1, I.cz + 60], steps: 20, settleMs: 1200 });
})();`;

export default layout3dIslesPreset({
  id: "layout3d3-isles",
  title: "The island worlds (third wave)",
  description: "Disaster Island and The Isles: the towns re-planned, every island photographed, the fire station, the used car lot, the bank robbery, the disaster check and the phone",
  subjects: [
    { id: "isle-town-plan", mode: "survival", kind: "layout",
      label: "Disaster Island's town from above",
      focus: "BEFORE: one lattice: seven streets each way, every block the same square with a building or two in it and the rest lawn. AFTER: a harbour town: a tight core of full blocks behind the quay, Main Street running on west over the ghaut and east to the works, lanes and closes branching off it with houses side by side and gardens behind.",
      view: `return H.top(H.I.cx, H.I.cz + 128, 300, { stand: [H.I.cx + 16, 1, H.I.cz + 128] });` },
    { id: "isle-town-air", mode: "survival", kind: "layout",
      label: "The town from over the harbour",
      focus: "BEFORE: the same small blocks repeated to the edge of town, mostly grass with a box on each. AFTER: the core built up shoulder to shoulder behind the quay, the streets beyond it of different lengths, some ending in a T or a close.",
      view: `return H.air(H.I.cx + 250, H.I.cz + 370, 150, H.I.cx + 10, H.I.cz + 110, { stand: [H.I.cx + 16, 1, H.I.cz + 128] });` },
    { id: "isle-bay-street", mode: "survival", kind: "layout",
      label: "A street in the town centre, at eye level",
      focus: "BEFORE: Bay Street: a building, a gap of lawn, a building set back, another gap: a street that never got built. AFTER: shops wall to wall on both sides, the way a harbour town's centre stands.",
      view: `const I = H.I, x = I.cx - 30, z = I.cz + 156 + 1.8, y = I.groundAt(x, z) + 1.7;
        return { pos: [x, y, z], look: [I.cx + 90, y + 1, I.cz + 156], fov: 62, stand: [x, y - 1.6, z] };` },
    { id: "isle-west-side", mode: "survival", kind: "layout",
      label: "The west side, past the ghaut",
      focus: "BEFORE: the street grid ran on past the ghaut, a lone house in each square block. AFTER: Ghaut Road with a close of houses off it, side by side with fenced gardens behind, the mosque on the corner, the close stopping at the fields.",
      view: `return H.air(H.I.cx - 250, H.I.cz + 20, 70, H.I.cx - 150, H.I.cz + 85, { stand: [H.I.cx - 126, 1, H.I.cz + 112] });` },
    { id: "isles-bank-robbery", mode: "archipelago", kind: "play",
      label: "The Isles: the bank, robbed at gunpoint",
      focus: "PLAYED on Port Royal: a pistol on a teller (he has no key and says the manager has), the guards shot, the gun on the manager: he walks with his hands up through the staff door and the cash room to the strongroom and works the lock; the door swings and the money lands on the floor. Seen from the cash room afterwards.",
      view: "return (async () => {" + ROBBERY + "})();" },
    { id: "isles-highgate", mode: "archipelago", kind: "layout",
      label: "The Isles: Highgate from above",
      focus: "BEFORE: flying on from Port Royal broke the game's drawing (every frame stopped part-way with the error in red once Port Royal was taken down), and Highgate's town was the same lattice as every island. AFTER: it draws, with its own coast and its own town, laid its own way out from its harbour.",
      view: ISLE("highgate", "Highgate", 560) },
    { id: "isles-palm-cay", mode: "archipelago", kind: "layout",
      label: "The Isles: Palm Cay from above",
      focus: "BEFORE: flying there broke the drawing (the error in red), and Palm Cay was the same lattice with half its blocks empty. AFTER: its own coast, and a town of houses on lanes along its west coast, villas on the estates and a small core by the quay.",
      view: ISLE("palm-cay", "Palm Cay", 520) },
    { id: "isles-ironworks", mode: "archipelago", kind: "layout",
      label: "The Isles: Ironworks from above",
      focus: "BEFORE: flying there broke the drawing (the error in red), and Ironworks was the same lattice as every island. AFTER: its own coast and a works town: the yards on their own road off Main Street, the core by the quay, its own lanes.",
      view: ISLE("ironworks", "Ironworks", 540) },
    { id: "isles-saint-anne", mode: "archipelago", kind: "layout",
      label: "The Isles: Saint Anne from above",
      focus: "BEFORE: flying there broke the drawing (the error in red), and Saint Anne was the same lattice as every island. AFTER: its own coast and its own town plan, built up from the quay outwards.",
      view: ISLE("saint-anne", "Saint Anne", 580) },
  ],
});

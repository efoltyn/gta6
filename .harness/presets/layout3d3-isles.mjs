/* layout3d3-isles.mjs — the island worlds, third wave: what the second
   wave left open. The island towns re-planned (no longer one lattice with
   a building or two per block), every island of The Isles photographed,
   the fire station's engine bay, the used car lot, the island bank robbed
   at gunpoint, the disaster check and the phone. Its own stage
   (lib/layout3d-isles-stage.mjs) boots the island modes; the Disaster
   Island pages come first, then the game switches to The Isles once. */
import { layout3dIslesPreset } from "./lib/layout3d-isles-stage.mjs";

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
      focus: "BEFORE: one lattice: seven streets each way, every block the same square, a building or two in each and the rest lawn. AFTER: a harbour town: a tight core of full blocks by the quay, Main Street running on west over the ghaut and east to the works, lanes and closes branching off with houses side by side and gardens behind.",
      view: `return H.top(H.I.cx, H.I.cz + 128, 300);` },
    { id: "isle-town-air", mode: "survival", kind: "layout",
      label: "The town from over the harbour",
      focus: "BEFORE: the same small blocks repeated to the edge of town, mostly grass with a box on it. AFTER: the core built up shoulder to shoulder behind the quay, the streets past it of different lengths, some ending in a T or a close.",
      view: `return H.air(H.I.cx + 250, H.I.cz + 370, 150, H.I.cx + 10, H.I.cz + 110);` },
    { id: "isle-main-street", mode: "survival", kind: "layout",
      label: "Main Street at eye level",
      focus: "BEFORE: a shop, a gap of grass, a house set back, another gap: a street that never got built. AFTER: shops wall to wall on both sides, the street a street.",
      view: `const I = H.I, x = I.cx + 66, z = I.cz + 112 + 1.8, y = I.groundAt(x, z) + 1.7;
        return { pos: [x, y, z], look: [I.cx - 40, y + 1.2, I.cz + 112], fov: 62, stand: [x, y - 1.6, z] };` },
    { id: "isle-west-side", mode: "survival", kind: "layout",
      label: "The west side, past the ghaut",
      focus: "BEFORE: the street grid ran on past the ghaut, a lone house in each square block. AFTER: Ghaut Road with a close of houses off it, side by side, fenced gardens behind, a turning end.",
      view: `return H.air(H.I.cx - 250, H.I.cz + 20, 70, H.I.cx - 150, H.I.cz + 85);` },
    { id: "isles-highgate", mode: "archipelago", kind: "layout",
      label: "The Isles: Highgate from above",
      focus: "BEFORE: Highgate had its own coast but the same lattice town as every other island. AFTER: its own coast and its own town: the core by its harbour, its streets laid its own way out from there.",
      view: ISLE("highgate", "Highgate", 560) },
    { id: "isles-palm-cay", mode: "archipelago", kind: "layout",
      label: "The Isles: Palm Cay from above",
      focus: "BEFORE: Palm Cay's own coast round the same lattice, half its blocks empty. AFTER: a town of houses on lanes along the west coast and closes, villas on the estates, a small core by the quay.",
      view: ISLE("palm-cay", "Palm Cay", 520) },
    { id: "isles-ironworks", mode: "archipelago", kind: "layout",
      label: "The Isles: Ironworks from above",
      focus: "BEFORE: Ironworks' own coast round the same lattice as every island. AFTER: a works town: the yards on their own road off Main Street, the core by the quay, its own lanes.",
      view: ISLE("ironworks", "Ironworks", 540) },
    { id: "isles-saint-anne", mode: "archipelago", kind: "layout",
      label: "The Isles: Saint Anne from above",
      focus: "BEFORE: Saint Anne's own coast round the same lattice as every island. AFTER: its own coast and its own town plan, built up from the quay outwards.",
      view: ISLE("saint-anne", "Saint Anne", 580) },
  ],
});

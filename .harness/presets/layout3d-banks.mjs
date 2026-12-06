/* LAYOUT + FAKE-3D SWEEP — BANKS (and the estate agent)
   Before/after pages for the banks lane. One subject = one page = one finding.
   The stage and the view helpers are lib/layout3d-stage.mjs (read its header).

   Every view finds the bank from the lot kind and frames by the door frame
   (depth in from the front wall, lat across from the middle), which both
   builds have. Where the thing itself moved (the teller line stands seven
   metres further forward now) the view reads the new plan when the build has
   one and the old arithmetic when it does not, so each side photographs the
   same subject. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";
import fs from "node:fs";

// the bank, its shell, its door frame, and (new build only) its plan
const BANK = `
  const l = H.lots((l, b) => l.kind === "bank" || (b.shop && b.shop.kind === "bank"))[0];
  if (!l) return null;
  const b = l.building, F = H.frame(b), v = l._vaultRoom, P = (l._bankPlan && l._bankPlan.full) ? l._bankPlan : null;
  const pD = v ? (v.plx * F.nx + v.plz * F.nz + F.halfIn) : F.D - 5;   // the strongroom's front wall
  const vLat = v ? (v.plx * F.tx + v.plz * F.tz) : 0;
`;

// a town's bank (Lucky Row's "Jackpot Trust"): the town is built when the player
// gets there, so the first pass stands him at its door and the view is worked
// out again once the shell is up.
const TOWN = `
  const l = H.byName(/Jackpot Trust/);
  const far = { pos: [-2153.5, 46, -239], look: [-2153.5, 0, -239.01], up: [0, 0, 1], fov: 50, stand: [-2153.5, 0.4, -251], steps: 260, settleMs: 9000, again: true };
  if (!l || typeof l.building.lbox !== "function") return far;
  const b = l.building, F = H.frame(b);
`;

const subjects = [
  { id: "bank-plan", kind: "layout", label: "Meridian Trust: the ground floor from above",
    focus: "BEFORE: one hall the size of the building, the vault in the middle of the back wall facing the street door, tellers squeezed in front of it. AFTER: a banking hall, a teller line across it, a staff side behind, then a solid wall; the vault and the cash room are behind that wall.",
    view: BANK + `return H.plan(b, 0);` },

  { id: "bank-from-door", kind: "layout", label: "Meridian Trust: what you see from the front door",
    focus: "BEFORE: the vault door, wheel and all, straight ahead across an empty floor. AFTER: the teller windows in a wall, a queue, desks and seats. No vault in sight.",
    view: BANK + `return H.eye(b, 1.6, 0.4, F.D - 3, vLat * 0.5);` },

  { id: "bank-from-street", kind: "layout", label: "Meridian Trust: through the shop glass, from the pavement",
    focus: "BEFORE: the vault door and its wheel can be seen from the street, over the counter. AFTER: the same window shows desks, the queue and the teller wall. The vault cannot be seen from outside.",
    view: BANK + `const p = F.at(-3.4, vLat - 4.0, F.gy + 1.75), q = F.at(pD, vLat, F.gy + 1.45); return { pos: [p.x, p.y, p.z], look: [q.x, q.y, q.z], fov: 46, stand: [p.x, F.gy + 0.2, p.z] };` },

  { id: "bank-hall", kind: "layout", label: "Meridian Trust: the public hall",
    focus: "BEFORE: a hall with a desk, two posts and a box in it. AFTER: the officers' desks down one wall, the writing stand, the queue to the windows, waiting seats and the cash machines.",
    view: BANK + `return H.eye(b, 0.95, -F.halfTan + 1.1, 8.2, F.halfTan * 0.55, { fov: 84, eye: 2.35, aim: 0.5 });` },

  { id: "bank-teller-line", kind: "fake3d", label: "Meridian Trust: the teller line",
    focus: "BEFORE: two counters drawn through each other (a plain brown box through the marble one), the glass a solid block as deep as the counter. AFTER: one counter under a long opening in a wall, a thin pane and a tray per window, the tellers behind it.",
    view: BANK + `const d = P ? P.cD : pD - 1.9; return H.eye(b, d - 4.6, vLat + 4.4, d, vLat * 0.2 + 0.6, { fov: 64, aim: 1.25 });` },

  { id: "bank-staff-side", kind: "layout", label: "Meridian Trust: behind the counter",
    focus: "BEFORE: the staff stand in a one metre strip between the counter and the vault door, in full view of the hall. AFTER: a staff side of its own: the tellers' strip, work desks, cabinets, the lift and a door to the manager.",
    view: BANK + `if (P) return H.eye(b, P.cB + 0.9, -P.s * (P.hT - 0.9), P.w2 - 1.2, P.s * 4, { fov: 84, eye: 1.75, aim: 0.9 }); return H.eye(b, pD - 1.0, -F.halfTan + 1.4, pD - 1.3, F.halfTan, { fov: 84, eye: 1.75, aim: 0.9 });` },

  { id: "bank-vault-door", kind: "fake3d", label: "Meridian Trust: the vault door",
    focus: "BEFORE: a flat grey slab with a ring and a wheel stuck on it. AFTER: a round door in a steel plate with a round opening: a stepped plug, bolts round the rim, a spoked wheel, two dials, a crane hinge.",
    view: BANK + `return H.eye(b, pD - 2.95, vLat + 0.25, pD, vLat, { fov: 66, eye: 1.5, aim: 1.2 });` },

  { id: "bank-strongroom", kind: "layout", label: "Meridian Trust: inside the strongroom",
    focus: "BEFORE: a shop counter with a till on it stands inside the strongroom, and the clerk with it. AFTER: no counter and no clerk: safe deposit boxes up both walls, the cash racks and a cart.",
    view: BANK + `return H.eye(b, F.D - 1.5, vLat - 1.7, pD + 0.2, vLat + 1.2, { fov: 88, eye: 1.7, aim: 0.9 });` },

  { id: "bank-back-windows", kind: "layout", label: "Meridian Trust: the back of the building, from the pavement",
    focus: "BEFORE: the strongroom's back wall is the outside wall, so its windows look in at the shelves of money. AFTER: the strongroom and the cash room have a wall of their own inside; the windows show nothing.",
    view: BANK + `const p = F.at(F.D + 4.6, vLat + 1.0, F.gy + 1.75), q = F.at(F.D, vLat + 0.4, F.gy + 1.7); return { pos: [p.x, p.y, p.z], look: [q.x, q.y, q.z], fov: 62 };` },

  { id: "bank-cash-cart", kind: "fake3d", label: "Meridian Trust: the cash cart in the strongroom",
    focus: "BEFORE: a slab on four stilts with a wire box on top. AFTER: a caged cart: castors in forks, a deck and a shelf, wire sides, a gate, a push bar.",
    view: BANK + `
      const h = CBZ.hash01 ? CBZ.hash01(l.cx + 3 * 0.31, l.cz - 3 * 0.17, "vtroll") : 0.5;
      const tLat = vLat + (h - 0.5) * Math.max(0, (v ? v.rw : 6.4) - 2.4), tD = pD + (v ? v.rd : 4.6) * 0.45;
      return H.eye(b, tD + 1.5, tLat + 1.25, tD, tLat, { fov: 50, eye: 1.45, aim: 0.6 });` },

  { id: "bank-queue", kind: "fake3d", label: "Meridian Trust: the queue",
    focus: "BEFORE: two pale posts with grey caps in the middle of the floor, meant to be a rope line. AFTER: chrome posts on weighted bases with belts between them, making a lane to the windows.",
    view: BANK + `return H.eye(b, 8.0, 0.9, 3.4, -0.4, { fov: 64, eye: 1.7, aim: 0.5 });` },

  { id: "bank-exchange", kind: "fake3d", label: "Meridian Trust: the currency exchange",
    focus: "BEFORE: a beige box in the hall with a card floating over it. AFTER: an exchange window in the teller line with its own glass, a lit sign and a rate board on the wall.",
    view: BANK + `return H.eye(b, 2.2, 5.7, 8.8, 5.3, { fov: 64, eye: 1.7, aim: 1.3 });` },

  { id: "bank-upstairs", kind: "layout", label: "Meridian Trust: the first floor from above",
    focus: "BEFORE: a whole storey of empty carpet with the security console against one wall. AFTER: an open office, and across the back a security room, a meeting room and a staff room, each with a door.",
    view: BANK + `return H.plan(b, 1);` },
  { id: "town-bank-plan", kind: "layout", label: "A town bank (Jackpot Trust): the ground floor from above",
    focus: "BEFORE: arrive in town and its bank is a bare concrete room with a clerk standing in it: no counter, no vault. (Reached slowly, it got a plain counter with the vault in view behind it.) AFTER: the big branch's plan in less depth: hall, teller wall, the tellers' side, and a walled cash room in front of the vault.",
    view: TOWN + `const vw = H.plan(b, 0); vw.steps = 150; vw.settleMs = 4000; return vw;` },

  { id: "town-bank-door", kind: "layout", label: "A town bank (Jackpot Trust): from the front door",
    focus: "BEFORE: fitted out the way the old build did it when you came on it slowly: a plain counter with the vault door in view straight behind it. AFTER: a wall with the teller windows in it and the staff door at its end; the vault is behind that wall.",
    // (the old build never dressed a bank whose town was built with the player in it: the call a slow approach makes)
    view: TOWN + `if (!l._vaultRoom && CBZ.cityBankDress) { try { CBZ.cityBankDress(l); } catch (e) {} }
      const vw = H.eye(b, 1.3, -1.5, F.D - 2, 2.5, { fov: 80 }); vw.steps = 60; vw.settleMs = 1500; return vw;` },
];

// the estate agent's pages (built by a helper; kept beside the lane's scratch files)
try {
  const extra = JSON.parse(fs.readFileSync(new URL("./layout3d-banks.realtor.json", import.meta.url), "utf8"));
  if (Array.isArray(extra)) for (const s of extra) if (s && s.id && s.view) subjects.push(s);
} catch (_) { /* no realtor pages yet */ }

export default layout3dPreset({
  id: "layout3d-banks",
  title: "Banks",
  description: "The bank laid out as a bank (hall, teller line, staff side, cash room, vault behind a wall), its fixtures built as the real things, and the estate agent's office.",
  subjects,
});

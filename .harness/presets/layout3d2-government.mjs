/* LAYOUT + FAKE-3D SWEEP, WAVE 2 — THE SEATS OF POWER (lane "government")
   The government complexes out of town (the Capitol, the Executive
   Mansion, the Governor's Residence, City Hall, the Bureau Headquarters,
   the Defence Headquarters): their grounds and gates, and the rooms inside.
   One subject = one page = one finding.

   Every view finds its site from CBZ.govComplexes (claimed at boot on both
   builds) and a building from CBZ.govShells() by its name. A complex is
   built only when the player comes near it, so a view first stands the
   player there and steps the sim until the site says it is built. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// stand at a site and wait for it to be built (once per site per run)
// (the player is made invulnerable first: guards shoot a trespasser, and a
// player shot dead mid-run respawns elsewhere and spoils every later page)
const ENS = `if (CBZ.game) CBZ.game.invuln = 1e9;
const ens = async (id) => { const s = (CBZ.govComplexes || []).find((q) => q.id === id); if (!s || !s.rect) return null;
  if (!(s.lot && s.built) || !s.__seen) { CBZ.player.pos.set(s.cx, 1, s.cz + s.def.hz * 0.5);
    for (let k = 0; k < 40 && !(s.lot && s.built); k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 900)); }
    for (let k = 0; k < 5; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 700)); }
    s.__seen = true; } return s; };`;
// a site: s, its centre (cx, cz) and its plot (R)
const S = (id, body) => ENS + ` return (async () => { const s = await ens("${id}"); if (!s || !s.lot) throw new Error("${id} never built"); const cx = s.cx, cz = s.cz, R = s.rect; ${body} })();`;
// a building of a site, by name (null: the site's main building)
const B = (id, name, body) => S(id, (name
  ? `const sh = CBZ.govShells().find((q) => q.site === "${id}" && q.name === "${name}"); if (!sh) throw new Error("no ${name}"); const b = sh.b;`
  : `const b = s.lot.building;`) + ` ${body}`);
const V = (pos, look, fov, stand) => ` return { pos: ${pos}, look: ${look}, fov: ${fov || 60}, stand: ${stand || look}, steps: 120, settleMs: 5000 };`;
const PLAN = (k, o) => ` return Object.assign(H.plan(b, ${k}, ${JSON.stringify(o || {})}), { steps: 50, settleMs: 2500 });`;
const EYE = (args, o) => ` return Object.assign(H.eye(b, ${args}, ${JSON.stringify(o || {})}), { steps: 40, settleMs: 2000 });`;
// a closer plan of part of a long plate: centred `lat` m along the front, `dep` m in, from `hgt` m up
const MID = (k, dep, lat, hgt) => ` const F = H.frame(b), fy = F.floorY(${k}); const c = F.at(${dep}, ${lat}, fy);
  return { pos: [c.x, fy + ${hgt}, c.z], look: [c.x, fy, c.z], fov: 50, up: [F.nx, 0, F.nz], clipY: fy + 2.3, stand: [c.x, fy + 0.1, c.z], steps: 50, settleMs: 2500 };`;

// THE PRESIDENCY'S ROOMS exist only while a President sits: these views swear
// one in (once per run) and build the Situation Room. They come last, so no
// earlier page sees a presidency running.
const PRES = `if (!window.__gp) { window.__gp = {}; try { window.__gp.begin = CBZ.presidencyBegin && CBZ.presidencyBegin(); } catch (e) {}
  try { window.__gp.room = CBZ.presidency._buildRoom(); } catch (e) {} for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 1500)); }
  const RM = CBZ.presidency.sitRoom && CBZ.presidency.sitRoom(); if (!RM) throw new Error("no situation room");
  try { if (CBZ.propStand) CBZ.propStand(CBZ.player, { instant: true }); } catch (e) {}
  const T = RM.table, Y = RM.floorY, sp = (a, b, y) => { const p = T.spot(a, b); return [p.x, Y + y, p.z]; };`;

const subjects = [
  // ---------------------------------------------------------------- grounds and gates
  { id: "gov-capitol-grounds", kind: "layout", label: "The Capitol: the grounds from the air",
    focus: "BEFORE: the whole plot is one ruler-drawn slab of grey paving; the road stops dead at its edge and the two car parks have no way in. AFTER: the road meets a kerbed drive that runs into both car parks and a drop-off, with walks to the building and lawns and trees out to the edge.",
    view: S("capitol", `return H.air(cx, cz + 202, 95, cx, cz, { steps: 160, settleMs: 6000 });`) },
  { id: "gov-plaza-grass", kind: "fake3d", label: "The Capitol: the stone plaza",
    focus: "BEFORE: meadow grass grows straight through the stone paving, the kerbs and the road. AFTER: paving is paving; grass grows only on the lawns, and it is mown.",
    view: S("capitol", V("[cx + 10, 1.7, cz + 37]", "[cx - 3, 3.2, cz - 8]", 64, "[cx + 10, 0.3, cz + 37]")) },
  { id: "gov-cityhall-grounds", kind: "layout", label: "City Hall: the forecourt from the air",
    focus: "BEFORE: the building stands on a bare grey slab that runs to the edge of its plot. AFTER: a paved plaza under the building, lawns and trees round it, kerbed car parks joined to each other, and walks from them to the door.",
    view: S("cityhall", `return H.air(cx, cz + 150, 70, cx, cz - 4, { steps: 120, settleMs: 5000 });`) },
  { id: "gov-mansion-approach", kind: "layout", label: "Executive Mansion: the road to the gate, from above",
    focus: "BEFORE: the public road runs along the south fence, centred on it: the railings stand in the carriageway and half the road lies on the lawn inside (the Governor's Residence had the same). AFTER: the road leaves the gate head on and turns only well clear of the fence.",
    view: S("execmansion", `return H.top(cx + 46, R.maxZ + 10, 135, { steps: 160, settleMs: 6000 });`) },
  { id: "gov-gate-barriers", kind: "fake3d", label: "Governor's Residence: the gate barriers",
    focus: "BEFORE: each barrier is a red post with a nine metre yellow stick pointing at the sky. AFTER: a barrier machine: a cabinet on a plinth, the pivot, a counterweight and a striped boom, with bollards closing the gap beside it.",
    view: S("governor", V("[cx + 7.5, 2.5, R.maxZ + 9]", "[cx - 2.5, 2.3, R.maxZ - 6]", 62, "[cx, 0.3, R.maxZ + 4]")) },
  { id: "gov-fence", kind: "fake3d", label: "Bureau Headquarters: the perimeter fence",
    focus: "BEFORE: the fence is a sheet of grey glass between square sticks. AFTER: chain-link you can see through, on round posts with a top rail, and barbed wire on angled arms.",
    view: S("agency", V("[R.maxX + 6, 1.9, cz + 30]", "[R.maxX - 14, 3.8, cz + 3]", 62, "[R.maxX - 2, 0.3, cz + 3]")) },
  { id: "gov-checkpoint", kind: "fake3d", label: "Executive Mansion: the gate checkpoint",
    focus: "BEFORE: the sentry box is a white cube, the metal detector two posts and a lintel, the X-ray machine a stack of boxes, the barrier motor a yellow block. AFTER: a glazed sentry box with a door and a roof, a walk-through detector, an X-ray unit with roller beds and a screen, a barrier cabinet.",
    view: S("execmansion", V("[cx + 4.2, 2.2, R.maxZ + 5.5]", "[cx + 9.6, 1.25, R.maxZ - 3.4]", 60, "[cx + 4, 0.3, R.maxZ + 5]")) },
  { id: "gov-roof-stand", kind: "fake3d", label: "Executive Mansion: a counter-sniper post on the roof",
    focus: "BEFORE: the post is a steel slab standing on edge and a stick with a box on it for a spotting scope. AFTER: a two-leaf steel shield with a vision slot and braces, a spotting scope on a tripod, a deck mat and an equipment case.",
    view: S("execmansion", `const RF = s.security && s.security.roof; if (!RF || !RF.posts.length) throw new Error("no roof posts"); const p = RF.posts[0];
      return { pos: [p.x + 3.6, p.y + 2.4, p.z - 4.2], look: [p.x - 0.6, p.y + 0.7, p.z + 0.9], fov: 58, stand: [s.cx, 0.3, s.cz + 4], steps: 40, settleMs: 2500 };`) },
  { id: "gov-lectern", kind: "fake3d", label: "Executive Mansion: the President's lectern on the balcony",
    focus: "BEFORE: a plain brown box with a flat lid and a short black stick for a microphone (the rally stage's lectern was one box). AFTER: a real lectern, on the balcony and the rally stage: a base, panelled sides, the seal in a raised frame, a sloped reading desk with a lip, and two bent microphones.",
    view: S("execmansion", `const B2 = CBZ.presidentPublic && CBZ.presidentPublic.balcony(); if (!B2) throw new Error("no balcony");
      return { pos: [B2.x + 1.1, B2.y + 1.95, B2.z + 1.7], look: [B2.x - 0.25, B2.y + 0.9, B2.z + 0.8], fov: 70, stand: [s.cx, 0.3, s.cz + 4], steps: 20, settleMs: 1500 };`) },
  { id: "gov-antenna", kind: "fake3d", label: "Bureau Headquarters: the antenna farm",
    focus: "BEFORE: each satellite dish is a pole with half a ball on it. AFTER: dishes with a reflector, a feed on three struts, back ribs, a pedestal on a concrete pad and an equipment cabinet.",
    view: S("agency", V("[cx - 152, 2.4, cz - 90]", "[cx - 124, 4.4, cz - 112]", 60, "[cx - 140, 0.3, cz - 96]")) },
  { id: "gov-tower", kind: "fake3d", label: "Bureau Headquarters: the radio tower and generators",
    focus: "BEFORE: the radio tower is one grey cylinder and the standby generators four plain boxes. AFTER: a red and white lattice tower with antennas and a ladder; generator sets with doors, louvres and exhaust stacks, and their fuel tank in a bund.",
    view: S("agency", V("[cx + 136, 2.2, cz - 62]", "[cx + 114, 9, cz - 98]", 66, "[cx + 130, 0.3, cz - 66]")) },

  // ---------------------------------------------------------------- the Capitol's chambers
  { id: "gov-senate-plan", kind: "layout", label: "The Senate chamber from above",
    focus: "BEFORE: the members' desks are crammed against the rostrum at the far end; half the chamber is bare carpet, and the doors open straight onto the floor. AFTER: a members' lobby and two cloakrooms inside the doors, and the tiers of desks filling the floor to the bar.",
    view: B("capitol", "Senate Wing", PLAN(0)) },
  { id: "gov-senate-door", kind: "layout", label: "The Senate chamber from the great door",
    focus: "BEFORE: from the great door you face 13 m of bare carpet and the back of the bar. AFTER: the centre aisle runs from the door down through the tiers of desks to the well and the rostrum.",
    view: B("capitol", "Senate Wing", EYE("17.2, 0, 34, 0", { fov: 80, eye: 1.7 })) },
  { id: "gov-senate-rostrum", kind: "fake3d", label: "The Senate: the rostrum and the members' desks",
    focus: "BEFORE: the members' desks are brown blocks with a lid, the rostrum white slabs, the seal a pink square on the wall. AFTER: panelled desks with a writing slope and a chair each; the rostrum with the clerks' desk, the chair of state, columns, drapery and a cast seal.",
    view: B("capitol", "Senate Wing", EYE("26, -3, 37, 0.5", { fov: 70, eye: 1.9, aim: 2.6 })) },
  { id: "gov-capitol-screening", kind: "fake3d", label: "The Capitol: security in the entrance hall",
    focus: "BEFORE: the security check is two pairs of grey posts with a lintel and a table, in a hall 25 m wide that anyone walks round. AFTER: two walk-through detectors, an X-ray belt with its tables, and a glazed rail from wall to wall.",
    view: B("capitol", null, EYE("3.5, 5.5, 7, 1.5", { fov: 70 })) },
  { id: "gov-council-plan", kind: "layout", label: "City Hall: the council floor from above",
    focus: "BEFORE: the public sit on two short columns of benches in the middle of a chamber 30 m wide. AFTER: rows of benches across the chamber with a centre aisle and a cross aisle, and a lectern for the public that is a lectern.",
    view: B("cityhall", null, PLAN(1)) },
  { id: "gov-mayor-plan", kind: "layout", label: "City Hall: the Mayor's floor from above",
    focus: "BEFORE: the Mayor's office, an 'anteroom' 18 m deep and the deputy's office are three halls of 270 m2 each with a desk in the middle. AFTER: two rows of real rooms: outer offices and a waiting room on the corridor, and through them the Mayor's office, the conference room, the deputy mayor, the chief of staff and the press office on the windows.",
    // (the floor is dressed when someone is on it: stand there first and let it build)
    view: B("cityhall", null, ` const F0 = H.frame(b), fy = F0.floorY(2), c0 = F0.at(F0.halfIn, 0, fy);
      CBZ.player.pos.set(c0.x, fy + 0.2, c0.z);
      for (let k = 0; k < 6; k++) { for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 600)); }
      return Object.assign(H.plan(b, 2), { steps: 80, settleMs: 4000, again: true });`) },

  // ---------------------------------------------------------------- the Governor's Residence
  { id: "gov-residence-plan", kind: "layout", label: "Governor's Residence: the ground floor from above",
    focus: "BEFORE: the house is four 250 m2 rooms off a corridor, with no kitchen, no pantry and no cloakroom. AFTER: an entrance hall, drawing room, parlour, state dining room and servery at the front; the Governor's office, a morning room, the garden hall, the kitchen and pantry and the staff hall behind.",
    view: B("governor", null, PLAN(0)) },
  { id: "gov-residence-upper", kind: "layout", label: "Governor's Residence: the bedroom floor from above",
    focus: "BEFORE: four huge rooms and not one bathroom. AFTER: bedrooms each with a bathroom, a dressing room, the family's sitting room, a private study and a breakfast room.",
    view: B("governor", null, PLAN(1)) },

  // ---------------------------------------------------------------- the federal floors
  { id: "gov-bureau-plan", kind: "layout", label: "Bureau Headquarters: an office floor from above",
    focus: "BEFORE: each floor of the 124 m slab is one bare hall of 4,000 m2 with a single room of furniture in the middle. AFTER: a real office floor: corridors, offices on the windows, a core of meeting rooms, toilets and files, and the floor's own room in its bay.",
    view: B("agency", "Bureau Headquarters", PLAN(1)) },
  { id: "gov-bureau-corr", kind: "layout", label: "Bureau Headquarters: an office floor at eye level",
    focus: "BEFORE: a desk floor is one hall 124 m long with rows of desks to the horizon. AFTER: a corridor with offices, team rooms and meeting rooms off it behind doors.",
    view: B("agency", "Bureau Headquarters", EYE("10.4, -40, 10.4, 10", { floor: 2, fov: 75 })) },
  { id: "gov-defence-plan", kind: "layout", label: "Defence Headquarters: the entrance pavilion from above",
    focus: "BEFORE: the operations floor is a bare hall 60 m long with one glass box of consoles standing in the middle of it. AFTER: offices and meeting rooms on a corridor, and the operations room across the end of the building with its rows of consoles facing the video wall.",
    view: B("defence", "Joint Command Annex", PLAN(1)) },

  // ---------------------------------------------------------------- the Situation Room (presidency running)
  { id: "gov-sitroom-wall", kind: "fake3d", label: "The Situation Room: the end wall",
    focus: "BEFORE: the two flags are coloured cards on brass sticks, the seal is a plain brass disc, the clocks are flat squares and the screens beside the board are blank pale panels. AFTER: the nation's flag and the President's standard on real flag stands, a cast seal with stars and a shield, round wall clocks with hands, and thin framed screens showing the news and a drone feed.",
    view: S("execmansion", PRES + ` return { pos: sp(-T.len / 2 + 0.3, 0.6, 1.7), look: sp(T.len / 2 + 3.2, 0.3, 2.3), fov: 46, stand: sp(-T.len / 2 - 1.6, 0, 0.1), steps: 30, settleMs: 2000 };`) },
  { id: "gov-sitroom-watch", kind: "fake3d", label: "The Situation Room: the watch desks",
    focus: "BEFORE: each watch desk is a grey box with two box monitors on it and a dining chair. AFTER: one console run with a steel equipment bay, vented doors, wood end panels and a worktop with a rubber edge; each seat has two thin monitors on an arm, a keyboard, a mouse, a desk phone and an office chair.",
    view: S("execmansion", PRES + ` return { pos: sp(-2.9, -2.4, 1.75), look: sp(0.3, -6.6, 0.95), fov: 58, stand: sp(-T.len / 2 - 1.6, 0, 0.1), steps: 30, settleMs: 2000 };`) },
  // ---------------------------------------------------------------- the Mansion under another regime (changes the government: last)
  { id: "gov-regime-guardpost", kind: "fake3d", label: "Executive Mansion under a crown: the guard post by the steps",
    focus: "BEFORE: the guard post is a grey cube with a slab on top and a coloured card stuck on its face, standing in the mouth of the path along the house. AFTER: a sentry box you can stand in: a stone step, corner posts, panelled walls with windows above, an open front, a roof with eaves and a finial. It now stands at the foot of the steps, clear of the path (the camera follows it).",
    view: "if (CBZ.game) CBZ.game.invuln = 1e9; const ens = async (id) => { const s = (CBZ.govComplexes || []).find((q) => q.id === id); if (!s || !s.rect) return null; if (!(s.lot && s.built) || !s.__seen) { CBZ.player.pos.set(s.cx, 1, s.cz + s.def.hz * 0.5); for (let k = 0; k < 14 && !(s.lot && s.built); k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 900)); } for (let k = 0; k < 5; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 700)); } s.__seen = true; } return s; }; const regime = async (want, keys) => { if (!window.__gp) { window.__gp = {}; try { window.__gp.begin = CBZ.presidencyBegin && CBZ.presidencyBegin(); } catch (e) { window.__gp.begin = \"throw \" + e.message; } for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 1200)); } const P = CBZ.presidency, h = P && P.seat ? P.seat() : null, rec = h && h.rec; if (!rec) throw new Error(\"no presidency seat\"); if (rec.govType !== want) CBZ.regimes.transition(rec, want, CBZ.worldDay ? CBZ.worldDay() : 0, 0); const RG = CBZ.presidentRegime; for (let k = 0; k < 8 && keys.indexOf(RG.mode()) < 0; k++) { for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); } if (keys.indexOf(RG.mode()) < 0) throw new Error(\"regime dressing is \" + RG.mode() + \", wanted \" + want); }; return (async () => { const s = await ens(\"execmansion\"); if (!s || !s.lot) throw new Error(\"mansion never built\"); await regime(\"monarchy\", [\"monarchy\"]); const cx = s.cx, cz = s.cz, L = s.layout || {};  const G = CBZ.presidentRegime._dress && CBZ.presidentRegime._dress.group; const O = G && G.getObjectByName(\"regime-guardpost-e\"); let p = [cx + 30, 0, cz - 9]; if (O) { O.updateMatrixWorld(true); const v = new THREE.Vector3(); O.getWorldPosition(v); p = [v.x, 0, v.z]; } return { pos: [p[0] + 4.2, 1.75, p[2] + 6.8], look: [p[0] - 0.1, 1.35, p[2]], fov: 50, stand: [cx + 24, 0.3, cz + 2], steps: 20, settleMs: 1500 }; })();" },
  { id: "gov-regime-podium", kind: "fake3d", label: "Executive Mansion under communism: the speaking stage",
    focus: "BEFORE: the stage is two coloured slabs and the lectern three boxes, and it stood where the President's car stops. AFTER: a stage with a pleated skirt, a trimmed edge, a carpet and steps with handrails at both ends, and a lectern with a sloped desk and two microphones. It stands clear of the car.",
    view: "if (CBZ.game) CBZ.game.invuln = 1e9; const ens = async (id) => { const s = (CBZ.govComplexes || []).find((q) => q.id === id); if (!s || !s.rect) return null; if (!(s.lot && s.built) || !s.__seen) { CBZ.player.pos.set(s.cx, 1, s.cz + s.def.hz * 0.5); for (let k = 0; k < 14 && !(s.lot && s.built); k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 900)); } for (let k = 0; k < 5; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 700)); } s.__seen = true; } return s; }; const regime = async (want, keys) => { if (!window.__gp) { window.__gp = {}; try { window.__gp.begin = CBZ.presidencyBegin && CBZ.presidencyBegin(); } catch (e) { window.__gp.begin = \"throw \" + e.message; } for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 1200)); } const P = CBZ.presidency, h = P && P.seat ? P.seat() : null, rec = h && h.rec; if (!rec) throw new Error(\"no presidency seat\"); if (rec.govType !== want) CBZ.regimes.transition(rec, want, CBZ.worldDay ? CBZ.worldDay() : 0, 0); const RG = CBZ.presidentRegime; for (let k = 0; k < 8 && keys.indexOf(RG.mode()) < 0; k++) { for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); } if (keys.indexOf(RG.mode()) < 0) throw new Error(\"regime dressing is \" + RG.mode() + \", wanted \" + want); }; return (async () => { const s = await ens(\"execmansion\"); if (!s || !s.lot) throw new Error(\"mansion never built\"); await regime(\"communism\", [\"communism\"]); const cx = s.cx, cz = s.cz, L = s.layout || {};  return { pos: [cx + 8.5, 2.4, cz + 4.4], look: [cx - 0.3, 0.95, cz - 1.5], fov: 50, stand: [cx + 6, 0.3, cz + 6], steps: 20, settleMs: 1500 }; })();" },
];

export default layout3dPreset({
  id: "layout3d2-government", title: "The seats of power",
  description: "The Capitol, the Executive Mansion, the Governor's Residence, City Hall and the federal headquarters: their grounds and gates, and the rooms inside.",
  subjects,
});

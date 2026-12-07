/* LAYOUT + FAKE-3D SWEEP, third wave: towers, on the phone.

   The second wave's facade work (the Apex helideck, the shop fronts on their
   piers and the awnings, the town main streets, the metro roof plant and its
   door lamps) was only ever seen at a desktop's top quality. This preset
   boots the game AS A PHONE: the phone's user agent, touch and a mobile
   viewport (`frames`, honoured by ba), plus ?device=phone, the game's own
   switch for its device class. So the phone's build-time choices are made
   (the facades' near form for a phone, ctx.lite: hairline joints left out)
   and the shared stage keeps the phone's own quality tier instead of forcing
   the top one. Both builds are shot the same way. The views are the
   facades lane's own (layout3d2-facades.mjs), so the pages compare with its
   desktop ones. Each page records what the game says it is (device class,
   quality tier, the lite form) and what it drew. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
// what the game says it is, and what the last frame drew
const TIER = `if (CBZ.dayPhase) CBZ.dayPhase(0.42);
const tier = function () {
  const ri = CBZ.renderer && CBZ.renderer.info;
  const d = { device: CBZ.deviceClass || null, quality: CBZ.qualityLevel != null ? CBZ.qualityLevel : null, lite: CBZ.facadeLite ? !!CBZ.facadeLite() : null };
  if (ri) { d.calls = ri.render.calls; d.tris = ri.render.triangles; }
  window.__l3dData = d;
  return d;
};
const withTier = function (v) { const d = tier(); return Object.assign(v, { data: d, metrics: d, note: "Drawn as: " + d.device + ", quality tier " + d.quality + (d.lite ? ", the phone's facade form" : "") }); };
`;
const eye = (x, z, tx, ty, tz, fov) => `return withTier({ pos: [${x}, 1.75, ${z}], look: [${tx}, ${ty}, ${tz}], fov: ${fov || 62}, stand: [${x}, 0.3, ${z}], steps: 120, settleMs: 3000 });`;
const shop = (test) => `const l = H.lot(function (l, b) { return ${test}; }); if (!l) throw new Error("no such shop"); const b = l.building;
`;
const CHECK = "Not checked before: this had only been seen at a desktop's top quality. Here the game runs as a phone, on the phone's own quality, the way the owner plays it.";

const preset = layout3dPreset({
  id: "layout3d3-towers-phone",
  title: "Towers: the facade work on a phone",
  description: "The helideck, shop fronts and awnings, a town main street and the metro roofs, day and night, drawn by the game running as a phone at the phone's own quality.",
  urlParams: { device: "phone" },
  subjects: [
    { id: "phone-helideck", kind: "play",
      label: "On a phone: the Apex roof and its helideck",
      focus: CHECK + " The deck on its low frame on the open roof, its edge lights and windsock, its steps down to the roof by the lift's roof room.",
      view: TIER + `const l = H.byName(/Apex/); if (!l) throw new Error("no Apex tower"); const b = l.building;
return withTier(Object.assign(H.orbit([b.ox, b.h + 6, b.oz], 58, -58, 24), { steps: 30 }));` },
    { id: "phone-shop-front", kind: "play",
      label: "On a phone: a downtown shop front",
      focus: CHECK + " The brick piers down to the pavement, the glass between them on its low base, an awning over each bay.",
      view: TIER + shop(`l.kind === "food" && l.cz < -500`) + `return withTier(Object.assign(H.street(b, 16, 0), { steps: 30 }));` },
    { id: "phone-awnings", kind: "play",
      label: "On a phone: the awnings along a shop",
      focus: CHECK + " One canvas awning per window bay, on its rail with drop arms, valance and end cheeks.",
      view: TIER + shop(`l.kind === "guns" && l.cz < -500`) + `const F = H.frame(b); const p = F.at(-7.5, F.halfTan * 0.62, F.gy + 1.7), q = F.at(0, F.halfTan * 0.05, F.gy + 2.4);
return withTier({ pos: [p.x, p.y, p.z], look: [q.x, q.y, q.z], fov: 60, stand: [p.x, 0.3, p.z], steps: 30 });` },
    { id: "phone-town-main", kind: "play",
      label: "On a phone: Fairview's main street",
      focus: CHECK + " The main-street shops' raised fronts, cornices and their own colours (the phone's form leaves out the hairline joints and keeps the rest).",
      view: TIER + eye(240, -2266, 340, 4, -2262, 66) },
    { id: "phone-metro-roofs", kind: "play",
      label: "On a phone: north-east city's roofs",
      focus: CHECK + " The roof plant: units on curbs with fans and louvres, the stair and lift rooms with their doors under hoods, tanks on legs.",
      view: TIER + `return withTier(Object.assign(H.orbit([4364, 32.4, -1903], 31, 318, 36, { stand: [4364, 0.3, -1900] }), { steps: 160, settleMs: 6000 }));` },
    { id: "phone-roof-door-night", kind: "play",
      label: "On a phone, at night: the lamp over a roof's stair door",
      focus: CHECK + " At night the lamp beside the stair room's door lights the door and the wall round it (the old build: a lit square on a black wall).",
      view: TIER + `return (async function () {
  CBZ.player.pos.set(4364, 0.3, -1900);
  for (let k = 0; k < 6; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise(function (r) { setTimeout(r, 700); }); }
  CBZ.dayPhase(0.70); for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30);
  // day again once the picture is taken: this runs after the stage has drawn it
  setTimeout(function () { if (CBZ.dayPhase) CBZ.dayPhase(0.42); }, 0);
  return withTier(Object.assign(H.orbit([4364, 33.5, -1903], 9, 48, 14, { stand: [4364, 0.3, -1900] }), { steps: 4 }));
})();` },
  ],
});
// boots as the phone (ba applies a preset's own frames before the page loads):
// the book's page size, mobile, touch, the phone's user agent
preset.frames = [{ id: "phone-book", label: "a phone, the book's page size", width: 1180, height: 700, mobile: true, ua: UA }];
export default preset;

import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// Far mountains realism preset — compares Greater Mercy Range + Mount Mercy
// under real airborne flight visibility (CBZ.sightAirFar) matching the user's
// B-2 Spirit screenshot (~446 m altitude), plus south panorama, east approach,
// mid-range, and close-up inspection.

const ENSURE_BOTH = `
  function ensureMountains(camPos) {
    const named = (n) => { let hit = null; CBZ.scene.traverse((o) => { if (!hit && o.name === n) hit = o; }); return hit; };
    const range = () => named("Mercy Range land") || named("greater-mercy-rounded-alpine-range");
    if (!range()) {
      CBZ.player.pos.set(350, 250, -4350);
      for (let i = 0; i < 120 && !range(); i++) CBZ.stepSim(1 / 30);
    }
    if (CBZ.setTimeOfDay) { try { CBZ.setTimeOfDay(12.5); } catch (_) {} }
    // (what is drawn is chosen from where the eye is: before and after a step)
    const stand = () => { if (CBZ.camera && camPos) { CBZ.camera.position.set(camPos[0], camPos[1], camPos[2]); CBZ.camera.updateMatrixWorld(true); } };
    stand(); if (CBZ.stepSim) CBZ.stepSim(1 / 60); stand();
    // the sight of a pilot at that height (core/sight.js), not of a man on foot
    if (CBZ.scene && CBZ.scene.fog && CBZ.sightAirFar && camPos) {
      const af = CBZ.sightAirFar(camPos[1]);
      CBZ.scene.fog.far = af;
      CBZ.scene.fog.near = Math.round(af * 0.22);
    }
    const L = CBZ.mercy && CBZ.mercy.look;
    return { hasRange: !!range(), squares: L ? L.squares : null };
  }
`;

function shotView(pos, look, fov, extra) {
  return `
    ${ENSURE_BOTH}
    const pos = ${JSON.stringify(pos)};
    const look = ${JSON.stringify(look)};
    const m = ensureMountains(pos);
    return Object.assign({
      pos, look, fov: ${fov}, far: 18000, near: 1.0,
      stand: pos, steps: 20, settleMs: 400, again: true,
      metrics: m,
      note: "range " + m.hasRange + ", squares " + m.squares,
    }, ${JSON.stringify(extra || {})});
  `;
}

export default layout3dPreset({
  id: "far-mountains",
  title: "Far Mountains Realism (Greater Mercy Range vs Mount Mercy)",
  description: "Side-by-side comparison of Greater Mercy Range (large peaks) and Mount Mercy (smaller peak) under real B-2 airborne flight visibility from 2.3-4.5 km, south panorama, east approach, mid-range, and close-up.",
  subjects: [
    {
      id: "user-flight-angle",
      kind: "fake3d",
      label: "B-2 Flight Angle (~450 m alt, NW looking SE across Greater Mercy & Mount Mercy)",
      focus: "BEFORE: Giant left peaks have smooth rounded Gaussian dome tops and blocky snow, while mid/back peaks wash out into 72-85% flat pale-gray triangles beside crisp dark-rock Mount Mercy on the right. AFTER: Greater Mercy shares Mount Mercy's sharp alpine arêtes, bold dark granite + bright snow couloirs, and natural clear depth.",
      view: shotView([-2750, 446, -6050], [350, 150, -4750], 62),
    },
    {
      id: "far-west-telephoto",
      kind: "fake3d",
      label: "Long-Range Telephoto from West (3.4-4.5 km, both ranges side by side)",
      focus: "BEFORE: Large peaks wash out into pale flat gray silhouettes with rounded tops while smaller Mount Mercy on the right stays crisp and realistic. AFTER: Sharp multi-horn alpine spires, dark granite ribs, bright snow couloirs, and matching atmospheric clarity.",
      view: shotView([-2950, 440, -4850], [450, 260, -5650], 46),
    },
    {
      id: "far-south-panorama",
      kind: "fake3d",
      label: "South Approach Panorama (~3.8 km, Mount Mercy front + Greater Mercy behind)",
      focus: "BEFORE: Looking north across Mount Mercy toward Greater Mercy, the giant range behind turns into a pale-gray smooth wall (and drops to coarse 80k far-LOD). AFTER: Full-resolution jagged alpine skyline with natural layering and crisp rock/snow contrast.",
      view: shotView([220, 420, -1700], [220, 240, -5600], 56),
    },
    {
      id: "far-east-angle",
      kind: "fake3d",
      label: "East Flight Approach (~3.6 km, looking west across eastern giants & Mount Mercy)",
      focus: "BEFORE: Eastern giant peaks look like rounded pale-gray loaves while Mount Mercy on the left stays sharp and rocky. AFTER: Sharp alpine horns, branching arête spurs, and crisp dark rock vs snow streaks across the entire range.",
      view: shotView([3650, 460, -4650], [250, 210, -5200], 56),
    },
    {
      id: "mid-range-giants",
      kind: "fake3d",
      label: "Mid-Range Flight View (~1.8 km, giant western & central peaks)",
      focus: "BEFORE: Huge smooth white-frosted bread-loaf peaks with coarse snow stripes. AFTER: Monumental jagged alpine horns, steep concave faces, diagonal fall-line couloirs, and dark granite arêtes right to the summit.",
      view: shotView([-1850, 520, -4250], [-100, 290, -5750], 56),
    },
    {
      id: "close-range-aretes",
      kind: "fake3d",
      label: "Close-Range Inspection (~900 m, central giant & foothills seam)",
      focus: "BEFORE: Rounded summit domes and smooth valleys up close. AFTER: Crisp alpine arêtes, dark fractured granite, bright snow couloirs, and clean grounding onto the continent plate with no floating seams.",
      view: shotView([-350, 390, -4650], [220, 310, -5820], 58),
    },
  ],
});

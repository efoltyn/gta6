/* SIGNS, REAL BILLBOARDS & STADIUM OBSTRUCTION FIXES
   Before/after visual verification preset for Gang City.
   Covers: Ironjaw Arena exterior + interior signs, Civic Quarter (no wall/roof ads),
   real freestanding roadside billboards, Freeland Post Office & guarded shop signs
   (lobby canopy + CCTV clearance), Golden Ace Casino mast pylon, and Beach boulevard signs. */

const subjects = [
  {
    id: "stadium-exterior",
    label: "Ironjaw Arena — Exterior Stadium Nameplate",
    focus: "South exterior facade of Ironjaw Arena. BEFORE: vertical steel facade fins slice straight through the IRONJAW ARENA / FIGHT COMPLEX lettering. AFTER: architectural dark sign cabinet stands cleanly proud of the fins with zero bars cutting through the letters.",
    shot: "stadium-exterior",
  },
  {
    id: "stadium-interior",
    label: "Ironjaw Arena — Interior Corner Sponsor Hoardings",
    focus: "Inside the Ironjaw Arena bowl looking at a curved corner of ringside sponsor hoardings. BEFORE: mismatched 5.2 m hoarding chords cross the 4.5 m concrete bowl wall so dark concrete protrudes through every corner board. AFTER: matched 4.5 m chord pitch with crisp, unbroken sponsor hoardings.",
    shot: "stadium-interior",
  },
  {
    id: "civic-no-ads",
    label: "Civic Quarter — City Hall, Federal Building & Courthouse",
    focus: "Downtown civic quarter looking across City Hall, Federal Building, and Courthouse. BEFORE: SPRUNK and LOS VIBORAS ads bolted onto civic building fronts and a rooftop billboard on the Courthouse. AFTER: clean civic landmarks with zero ads slapped onto building fronts or civic roofs.",
    shot: "civic-no-ads",
  },
  {
    id: "real-billboards",
    label: "Real Freestanding Roadside Billboards",
    focus: "Waterfront ring road promenade looking along the outer apron. BEFORE: 0 standalone roadside billboards anywhere in Gang City (ads were stuck on building fronts instead). AFTER: real tall twin-leg steel billboards on concrete plinths with catwalk lights lining the waterfront ring roads.",
    shot: "real-billboards",
  },
  {
    id: "postoffice-sign",
    label: "Storefront Sign — Freeland Post Office",
    focus: "Entrance facade of Freeland Post Office. BEFORE: dark steel lobby canopy cuts straight across the FREELAND POST OFFICE fascia sign and a giant PREMIUM AUTOS ad is bolted above the door. AFTER: completely unobstructed storefront sign and clean stone facade.",
    shot: "postoffice-sign",
  },
  {
    id: "shop-cctv-clear",
    label: "Guarded Shopfront — CCTV Camera Clearance",
    focus: "Close-up of Lock & Load Firearms storefront fascia sign. BEFORE: wall CCTV camera mounted at y=3.15 directly inside the glowing shop signboard. AFTER: CCTV camera mounted cleanly above the fascia cap (y=3.56), leaving the shop sign 100% unobstructed.",
    shot: "shop-cctv-clear",
  },
  {
    id: "casino-mast",
    label: "The Golden Ace Casino — Street Mast Pylon & Blade Sign",
    focus: "Street approach to The Golden Ace Casino. BEFORE: mast pylon sits parallel to the brick wall with its rear face pierced by the facade and its pole blocking the shop blade sign. AFTER: mast pylon stands at the opposite corner rotated 90 degrees perpendicular to the facade so both illuminated faces read cleanly down the avenue.",
    shot: "casino-mast",
  },
  {
    id: "beach-signs",
    label: "Waterfront Boulevard — Street-Name Blades & Speed Sign",
    focus: "South waterfront boulevard beside the beach boardwalk. BEFORE: tall palm trees planted at d=0.75 m on the kerb bury the overhead street-name blades and speed-limit sign. AFTER: palms line the ocean side of the boardwalk (d=6.75 m), leaving every street blade and road sign 100% clear.",
    shot: "beach-signs",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = (keepCanvasOnly) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__sasOverlay") continue;
      child.style.visibility = keepCanvasOnly ? "hidden" : "";
    }
  };

  let S = window.__sasSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);
    // Warm up sim & wake Ironjaw Arena so all lazy venue geometry is loaded
    for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.set(540, 1.5, -950);
      for (let i = 0; i < 6; i++) CBZ.stepSim(1 / 30);
      CBZ.player.pos.set(0, 0.2, -700);
      for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30);
    }
    await wait(150);

    const overlay = document.createElement("div");
    overlay.id = "__sasOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__sasSeq = { overlay };
  }

  const A = CBZ.city.arena;
  const subject = input.subject;
  const boards = CBZ.cityAdBoards || [];
  const wallAds = boards.filter((b) => b.kind === "wall").length;
  const freestandingAds = boards.filter((b) => b.kind === "bill" || b.kind === "small").length;
  const roofAds = boards.filter((b) => b.kind === "roof").length;
  const facts = { freestanding: freestandingAds, wallAds, roofAds };

  if (CBZ.phoneClose) { try { CBZ.phoneClose(); } catch (_) {} }
  if (CBZ.player && CBZ.player.group) CBZ.player.group.visible = false;

  const lots = (A && A.lots) || [];
  const findShop = (kind) => lots.find((l) => l && l.building && (l.kind === kind || (l.building.shop && l.building.shop.kind === kind)));

  let cx = 0, cy = 8, cz = 0, tx = 0, ty = 3, tz = -20, fov = 50;

  if (subject.shot === "stadium-exterior") {
    // Ironjaw Arena south facade nameplate at (640, 12.7, -864.1) facing +z
    tx = 640; ty = 12.7; tz = -864.0;
    cx = 626; cy = 11.5; cz = -836.0;
    fov = 44;
  } else if (subject.shot === "stadium-interior") {
    // Inside Ironjaw Arena bowl aimed cleanly at the NE curved corner sponsor hoardings (clear of cage posts)
    tx = 661.5; ty = 3.5; tz = -925.5;
    cx = 648.0; cy = 7.4; cz = -940.0;
    fov = 48;
  } else if (subject.shot === "civic-no-ads") {
    // Elevated street view across City Hall (-26,-674), Federal Building (26,-674), and Courthouse (26,-726)
    tx = 0; ty = 8.0; tz = -682;
    cx = -2; cy = 10.5; cz = -720;
    fov = 56;
  } else if (subject.shot === "real-billboards") {
    // Fixed camera along the open North waterfront ring road promenade framing real freestanding
    // twin-leg steel billboards at (-82.5, -528.2) and (-18.0, -528.2) — zero parking stalls!
    tx = -76.0; ty = 8.6; tz = -528.2;
    cx = -104.0; cy = 6.8; cz = -550.0;
    fov = 52;
  } else if (subject.shot === "postoffice-sign") {
    const po = findShop("postoffice");
    if (po && po.building && po.building.door) {
      const d = po.building.door;
      const onx = -(d.nx || -1), onz = -(d.nz || 0);
      const fx = d.x + onx * 1.6, fz = d.z + onz * 1.6;
      tx = fx; ty = 4.2; tz = fz;
      cx = fx + onx * 13.5 - onz * 3.5;
      cy = 4.2;
      cz = fz + onz * 13.5 + onx * 3.5;
    } else {
      tx = -65.8; ty = 4.2; tz = -726;
      cx = -52.0; cy = 4.2; cz = -722;
    }
    fov = 48;
  } else if (subject.shot === "shop-cctv-clear") {
    const guns = findShop("guns") || findShop("bank") || findShop("jewelry");
    if (guns && guns.building && guns.building.door) {
      const d = guns.building.door;
      const onx = -(d.nx || 0), onz = -(d.nz || 1);
      const fx = d.x + onx * 1.6, fz = d.z + onz * 1.6;
      tx = fx; ty = 3.05; tz = fz;
      cx = fx + onx * 6.8 - onz * 1.8;
      cy = 3.2;
      cz = fz + onz * 6.8 + onx * 1.8;
    } else {
      tx = 78; ty = 3.05; tz = -635.5;
      cx = 76; cy = 3.2; cz = -642.5;
    }
    fov = 42;
  } else if (subject.shot === "casino-mast") {
    const cas = findShop("casino");
    if (cas && cas.building && cas.building.door) {
      const d = cas.building.door;
      const onx = -(d.nx || 1), onz = -(d.nz || 0);
      const fx = d.x + onx * 1.6, fz = d.z + onz * 1.6;
      tx = fx + onx * 0.6; ty = 6.8; tz = fz;
      // Stand across the avenue on the opposite approach so BOTH the storefront sign/marquee
      // AND the full front illuminated face of the rotated street mast pylon frame cleanly
      cx = fx + onx * 23.0 + onz * 13.0;
      cy = 6.8;
      cz = fz + onz * 23.0 - onx * 13.0;
    } else {
      tx = 115.5; ty = 6.8; tz = -778;
      cx = 92.5; cy = 6.8; cz = -791;
    }
    fov = 52;
  } else if (subject.shot === "beach-signs") {
    // Look east along the south waterfront boulevard at the street-name blades (-115, 6.05, -862.9) and speed sign (-122, 2.5, -865.6)
    tx = -114.9; ty = 5.2; tz = -863.2;
    cx = -132.0; cy = 4.2; cz = -857.5;
    fov = 48;
  }

  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set(cx, 0.2, cz);
  }
  for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 30);

  const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.35, 2400);
  camera.position.set(cx, cy, cz);
  camera.lookAt(tx, ty, tz);
  camera.updateMatrixWorld(true);

  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud(true);
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;letter-spacing:-.02em;max-width:700px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#c0cfda;font-size:12.5px;font-weight:550;max-width:680px;line-height:1.45";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k} ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  const metrics = {
    freestandingBillboards: freestandingAds,
    frontWallAds: wallAds,
    rooftopBillboards: roofAds,
    drawCalls: Number(render.calls || 0),
  };
  return { ok: true, cam: [camera.position.x, camera.position.y, camera.position.z].map((v) => +v.toFixed(1)), metrics };
}

export default {
  id: "signs-ads-stadium-fix",
  title: "Gang City: Real Billboards & Unobstructed Stadium/City Signs",
  description: "Removes misplaced building-front wall ads and restores real freestanding roadside billboards + non-civic rooftop billboards; fixes Ironjaw Arena exterior/interior sign obstructions, Freeland Post Office lobby canopy collision, guarded shop CCTV sign clipping, Golden Ace Casino mast pylon orientation, beach palm street-sign blockage, fuel station signs, and speedway liveries.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    freestandingBillboards: { label: "Freestanding roadside billboards", better: "higher" },
    frontWallAds: { label: "Ads bolted on building fronts", better: "lower" },
    rooftopBillboards: { label: "Clean rooftop billboards", better: "higher" },
  },
  subjects,
  stage: stageAll,
};

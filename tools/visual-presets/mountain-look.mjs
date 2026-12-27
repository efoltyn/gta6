/* ============================================================
   tools/visual-presets/mountain-look.mjs: the Mercy Range (city/snow_range.js)
   against photographs of coastal Alaska: slopes that rise green and give way
   to rock and then to snow, snow that lies in the gullies and is off the ribs,
   and one ridge behind the other, each paler than the last.

   No camera is typed: the stage looks for the summit in the game's own height
   functions and stands where the ground lets it see. The after side stands
   where the before side stood, as long as one can see from there.

     node tools/visual-compare.mjs --preset mountain-look --before URL --no-open
     node tools/visual-compare.mjs --preset mountain-look --only after --subjects flank --no-open --keep-going
============================================================ */

export default {
  id: "mountain-look",
  title: "The mountains: green flanks, snow in the gullies, ranges receding",
  description:
    "The Mercy Range from five places: a whole flank from its foot, the summit from the air, a steep " +
    "face from below, the range over water, and from the plain with one ridge behind the other.",
  beforeLabel: "BEFORE · DEPLOYED",
  afterLabel: "AFTER · LOCAL",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 900000,
  method:
    "One city boot per side at seed 90210. The rAF loop is frozen after boot and CBZ.stepSim(1/60) " +
    "is the only clock.",
  metrics: {
    drawCalls: { label: "Draw calls", unit: "", better: "lower" },
    triangles: { label: "Triangles (frame)", unit: "", better: "lower" },
    massifTris: { label: "Triangles of the mountains themselves", unit: "", better: "lower" },
  },
  defaultFocus:
    "Look at WHERE the white is (gullies and hollows, not a band), whether the green climbs the " +
    "steep ground, and whether the ranges separate from each other in depth.",

  subjects: [
    {
      id: "flank",
      label: "01 · Mid-distance flank — green, rock, snow",
      focus:
        "One mountain flank read bottom to top. The lower slope should be dense green climbing " +
        "steeply, grey-brown rock should belong to the ridgelines and the steep faces, and the " +
        "snow should arrive as streaks and patches — not as a horizontal white line across the " +
        "whole massif.",
      shot: "flank",
    },
    {
      id: "summit",
      label: "02 · Summit snowfield, broken by rock ribs",
      focus:
        "Close on the highest ground. The field should be broad but BROKEN — dark rock spines and " +
        "ridges cutting it into fingers, irregular blobs at its lower edge. A smooth white dome is " +
        "the failure this subject exists to catch.",
      shot: "summit",
    },
    {
      id: "couloir",
      label: "03 · Steep face from below",
      focus:
        "Looking up a steep face. Snow should hang in the concavities and run downslope in them; " +
        "the convex ribs between should stay bare dark rock.",
      shot: "couloir",
    },
    {
      id: "from-water",
      label: "04 · The range across water",
      focus:
        "The nearest framing this world can give the reference's fjord shot: the massif seen low " +
        "across open water. (The world's one range that actually rose OUT of the sea — " +
        "terrain_overhaul.js's offshore skyline — was deleted by owner order, TERRAIN_DARK_RANGE, " +
        "so nothing here stands in the water. See the report note.)",
      shot: "from-water",
    },
    {
      id: "panorama",
      label: "05 · Coastal panorama — ranges receding",
      focus:
        "Several ridgelines at once from the coast. The near headland should be dark and saturated, " +
        "the range behind it visibly paler, and the far snow range a desaturated blue-white that " +
        "reads almost like sky. If every ridge is the same brightness there is no depth.",
      shot: "panorama",
    },
  ],

  // NOT a shorthand method: visual-compare.mjs serializes this with
  // `(${preset.stage.toString()})(...)`, and `async stage(input){}` is not a
  // valid expression once wrapped in parentheses.
  stage: async function (input) {
    const CBZ = window.CBZ;
    const subject = input.subject || {};
    const shot = subject.shot || "flank";
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (test, budgetMs, stepMs) => {
      const deadline = Date.now() + budgetMs;
      while (Date.now() < deadline) {
        try { if (test()) return true; } catch (_) {}
        await wait(stepMs || 250);
      }
      return false;
    };
    const tick = (dt) => {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.stepSim(dt == null ? 1 / 60 : dt);
      if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.dead = false; }
    };
    // The frame sync that normally follows the sky rig to the camera is frozen.
    const syncSky = () => {
      if (typeof CBZ.skySync === "function") { CBZ.skySync(); return; }
      const rig = CBZ.skyDome && CBZ.skyDome.parent;
      if (rig && rig.position) rig.position.set(CBZ.camera.position.x, 0, CBZ.camera.position.z);
    };

    let S = window.__mtnLook;
    if (!S) {
      // ---- ONE-TIME BOOT INTO CITY FREE PLAY ----
      const booted = await until(
        () => CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title") &&
          CBZ.stepSim && document.getElementById("playBtn"),
        300000
      );
      if (!booted) return { ok: false, err: "never booted" };
      if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      const playing = await until(() => {
        if (CBZ.game.state === "playing") return true;
        const button = document.getElementById("playBtn");
        if (button) button.click();
        return CBZ.game.state === "playing";
      }, 180000, 300);
      if (!playing) return { ok: false, err: "never reached playing" };
      if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
      // Headless settles into the LOW tier and the owner plays high; pin it so
      // the backdrop scatter and shadow receive are actually in the frame.
      try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
      // Midday, clear: the look under test is albedo + aerial perspective, and
      // a random weather roll would be the loudest variable in the picture.
      try { if (CBZ.dayPhase) CBZ.dayPhase(0.42); } catch (_) {}
      try { if (CBZ.weatherRelease) CBZ.weatherRelease(); } catch (_) {}

      window.requestAnimationFrame = function () { return 0; };
      await wait(700);
      for (let i = 0; i < 150; i++) tick();

      // ---- FIND THE MOUNTAINS (never assume where they are) --------------
      const gH = CBZ.greaterSnowTerrainHeightAt;
      const mH = CBZ.snowTerrainHeightAt;
      const scan = (hAt, box, step) => {
        // coarse peak search + a slope/concavity read at each keeper, so every
        // framing below is anchored on real geometry rather than a guess
        let best = null;
        if (typeof hAt !== "function" || !box) return null;
        for (let x = box.minX; x <= box.maxX; x += step) {
          for (let z = box.minZ; z <= box.maxZ; z += step) {
            let h = 0;
            try { h = hAt(x, z); } catch (_) { h = 0; }
            if (!(h > 0)) continue;
            if (!best || h > best.h) best = { x, z, h };
          }
        }
        return best;
      };
      const gBox = CBZ.mtnGreatBounds || { minX: -1450, maxX: 1750, minZ: -4100, maxZ: -1780 };
      const mBox = CBZ.mtnMercyBounds || { minX: -70, maxX: 770, minZ: -1780, maxZ: -1120 };
      const great = scan(gH, gBox, 40);
      const mercy = scan(mH, mBox, 24);
      if (!great && !mercy) return { ok: false, err: "no mountain oracle answered" };
      const hero = great || mercy;
      const heroH = great ? gH : mH;

      // The steepest face on the hero, and the wettest gully on it: walk a ring
      // of bearings around the summit and score each by fall over 260 m.
      let face = { bx: 0, bz: 1, drop: -1 };
      for (let k = 0; k < 36; k++) {
        const th = (k / 36) * Math.PI * 2;
        const bx = Math.sin(th), bz = Math.cos(th);
        let h1 = 0;
        try { h1 = heroH(hero.x + bx * 260, hero.z + bz * 260); } catch (_) { h1 = 0; }
        const drop = hero.h - h1;
        if (drop > face.drop) face = { bx, bz, drop };
      }
      // Prefer a face pointing generally SOUTH (toward the world/city side),
      // so a camera standing off it is not inside another massif.
      if (face.bz < 0) {
        let alt = { bx: 0, bz: 1, drop: -1 };
        for (let k = 0; k < 36; k++) {
          const th = (k / 36) * Math.PI * 2;
          const bx = Math.sin(th), bz = Math.cos(th);
          if (bz < 0.25) continue;
          let h1 = 0;
          try { h1 = heroH(hero.x + bx * 260, hero.z + bz * 260); } catch (_) { h1 = 0; }
          const drop = hero.h - h1;
          if (drop > alt.drop) alt = { bx, bz, drop };
        }
        if (alt.drop > 0) face = alt;
      }

      const overlay = document.createElement("div");
      overlay.id = "__mtnOverlay";
      overlay.style.cssText =
        "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;" +
        "z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
      overlay.innerHTML =
        "<div data-side></div><div data-name></div><div data-focus></div><div data-source></div>";
      document.body.appendChild(overlay);
      window.__cbzVisualCompare = {
        render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
      };

      // the open water that is nearest to the summit
      let water = null;
      if (typeof CBZ.cityWaterAt === "function") {
        for (let k = 0; k < 36; k++) {
          const th = (k / 36) * Math.PI * 2;
          const bx = Math.sin(th), bz = Math.cos(th);
          for (let d = 600; d <= 12000; d += 150) {
            const x = hero.x + bx * d, z = hero.z + bz * d;
            let wet = false;
            try { wet = !!CBZ.cityWaterAt(x, z); } catch (_) { wet = false; }
            if (wet) {
              if (!water || d < water.d) water = { x, z, d, bx, bz };
              break;
            }
          }
        }
      }

      S = window.__mtnLook = { great, mercy, hero, face, overlay, gH, mH, water };
    }

    const camera = CBZ.camera;
    camera.aspect = input.width / input.height;
    const ref = input.referenceStage && input.referenceStage.ok ? input.referenceStage : null;
    const hero = (ref && ref.summit && Number.isFinite(ref.summit.h)) ? ref.summit : S.hero;
    const face = S.face;
    const seaY = CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48;

    // (streaming, detail and fog are those of where the player is)
    const standAt = (x, z, y) => {
      try {
        if (CBZ.player && CBZ.player.pos && CBZ.player.pos.set) {
          const g = (CBZ.floorAt && CBZ.floorAt(x, z));
          CBZ.player.pos.set(x, Number.isFinite(g) ? g : (y || 0), z);
          CBZ.player.grounded = true;
          if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
        }
      } catch (_) {}
    };

    // the highest of the height functions
    const groundAt = (x, z) => {
      let g = 0;
      for (const f of [S.gH, S.mH, CBZ.floorAt]) {
        if (typeof f !== "function") continue;
        let v = 0;
        try { v = +f(x, z); } catch (_) { v = 0; }
        if (Number.isFinite(v) && v > g) g = v;
      }
      return g;
    };
    const EYE = 1.7;
    // A camera is usable if its eye is >= EYE over the ground and the ray to
    // the target clears the terrain (the last 12% is the face being framed).
    const clearView = (p, t) => {
      if (!(p.y >= groundAt(p.x, p.z) + EYE)) return false;
      for (let s = 0.03; s <= 0.88; s += 0.03) {
        const x = p.x + (t.x - p.x) * s, y = p.y + (t.y - p.y) * s, z = p.z + (t.z - p.z) * s;
        if (groundAt(x, z) > y - 1) return false;
      }
      return true;
    };
    // Back down the face from d0 metres off the summit, up metres over the
    // ground, until one can see t; if one never can, up from the last place.
    const footCam = (t, d0, up) => {
      let p = null;
      for (let k = 0; k <= 40; k++) {
        const d = d0 + k * 45, x = hero.x + face.bx * d, z = hero.z + face.bz * d;
        p = { x, y: groundAt(x, z) + up, z };
        if (clearView(p, t)) return p;
      }
      for (let k = 0; k < 30 && !clearView(p, t); k++) p.y += 20;
      return p;
    };
    let camPos, look, air = false;
    const place = () => {
      if (shot === "flank") {
        look = { x: hero.x, y: hero.h * 0.72, z: hero.z };
        camPos = footCam(look, 900, 5);
        camera.fov = 46;
      } else if (shot === "summit") {
        look = { x: hero.x, y: hero.h - 40, z: hero.z };
        camPos = { x: hero.x + face.bx * 420, y: hero.h + 60, z: hero.z + face.bz * 420 };
        for (let k = 0; k < 20 && !clearView(camPos, look); k++) camPos.y += 20;
        air = true; camera.fov = 52;
      } else if (shot === "couloir") {
        look = { x: hero.x, y: hero.h * 0.92, z: hero.z };
        camPos = footCam(look, 430, 26);
        camera.fov = 55;
      } else if (shot === "from-water") {
        const W = S.water;
        camPos = { x: W.x + W.bx * 340, y: seaY + 9, z: W.z + W.bz * 340 };
        look = { x: hero.x, y: hero.h * 0.40, z: hero.z };
        camera.fov = 52;
      } else {
        // from the plain south of it: Mount Mercy before the high range
        camPos = { x: hero.x + 240, y: seaY + 110, z: hero.z + 3300 };
        look = { x: hero.x, y: hero.h * 0.62, z: hero.z };
        air = true; camera.fov = 48;
      }
    };
    if (shot === "from-water" && !S.water) return { ok: false, err: "no open water within 12 km of the hero summit" };
    place();

    // (a player in the sea has the eye of one: fog. He walks inland until it is dry)
    let standX = camPos.x, standZ = camPos.z;
    if (shot === "from-water") {
      const dx = hero.x - camPos.x, dz = hero.z - camPos.z;
      for (let t = 0; t <= 1.0; t += 0.02) {
        const x = camPos.x + dx * t, z = camPos.z + dz * t;
        let wet = true;
        try { wet = !!CBZ.cityWaterAt(x, z); } catch (_) { wet = true; }
        if (!wet) { standX = x; standZ = z; break; }
      }
    }
    if (ref && ref.camera && Number.isFinite(ref.camera.x)) {
      camPos = { x: ref.camera.x, y: ref.camera.y, z: ref.camera.z };
      if (ref.stand && Number.isFinite(ref.stand.x)) { standX = ref.stand.x; standZ = ref.stand.z; }
      else if (shot !== "from-water") { standX = camPos.x; standZ = camPos.z; }
      if (ref.fov) camera.fov = ref.fov;
    }
    if (shot !== "from-water" && !clearView(camPos, look)) { place(); standX = camPos.x; standZ = camPos.z; }
    standAt(standX, standZ, camPos.y);
    for (let i = 0; i < 60; i++) tick();

    camera.position.set(camPos.x, camPos.y, camPos.z);
    camera.lookAt(look.x, look.y, look.z);
    // (from the air one sees as far as a pilot does: core/sight.js)
    if (air && CBZ.scene.fog && CBZ.sightAirFar) { CBZ.scene.fog.far = CBZ.sightAirFar(Math.max(120, camPos.y)); CBZ.scene.fog.near = Math.round(CBZ.scene.fog.far * 0.22); }
    camera.far = Math.max(camera.far, 9000);
    camera.updateProjectionMatrix();
    syncSky();

    // ---- HUD off, render ----
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__mtnOverlay") continue;
      child.style.visibility = "hidden";
    }
    if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
    CBZ.renderer.render(CBZ.scene, camera);
    const info = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

    const before = input.side === "before";
    const q = (name) => S.overlay.querySelector("[data-" + name + "]");
    q("side").textContent = before ? input.beforeLabel : input.afterLabel;
    q("side").style.cssText =
      "position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:" +
      (before ? "#c94c4c" : "#218b60") + ";font-size:12px;font-weight:900;letter-spacing:.12em";
    q("name").textContent = subject.label;
    q("name").style.cssText =
      "position:absolute;top:64px;left:26px;font-size:27px;font-weight:800;letter-spacing:-.02em";
    q("focus").textContent = subject.focus;
    q("focus").style.cssText =
      "position:absolute;top:100px;left:28px;color:#c0cfda;font-size:13px;font-weight:550;max-width:760px";
    q("source").textContent = new URL(input.sourceUrl).host + new URL(input.sourceUrl).pathname;
    q("source").style.cssText =
      "position:absolute;bottom:18px;left:26px;color:#9cb0bf;font:11px ui-monospace,SFMono-Regular,Menlo,monospace";

    return {
      ok: true,
      summit: { x: hero.x, z: hero.z, h: hero.h },
      camera: { x: camPos.x, y: camPos.y, z: camPos.z },
      stand: { x: standX, z: standZ },
      fov: camera.fov,
      face: { bx: face.bx, bz: face.bz },
      fogFar: CBZ.scene && CBZ.scene.fog ? Math.round(CBZ.scene.fog.far) : null,
      metrics: {
        drawCalls: Number(info.calls || 0),
        triangles: Number(info.triangles || 0),
        massifTris: (function () {
          let t = 0;
          CBZ.scene.traverse(function (o) {
            if (!o.isMesh || !o.visible || !/^Mercy Range$|mount-mercy-earth-terrain|greater-mercy-rounded-alpine-range/.test(o.name || "")) return;
            const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count;
            t += Math.min(n, g.drawRange.count) / 3;
          });
          return Math.round(t);
        })(),
      },
    };
  },
};

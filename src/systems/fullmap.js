/* ============================================================
   systems/fullmap.js - shared full-screen navigation map.

   M opens a north-up map in every mode. Left-click or right-click places a
   mode-local waypoint; after the map closes a compact arrow keeps guiding the
   player without replacing the prison objective compass.

   In the city the map is the PLANNING board: district names lettered across
   their blocks + a busy-ness wash (bright = foot traffic = witnesses, marks
   and cops; dark = deals and body dumps), climb points (▲ lift lobbies, fire
   stairs) for roof routes, and the ad boards YOU rent printed in gold — so
   "where do I rob / dump / climb / flex" is answered before you commit.
   THE SCREEN (owner, iPhone, Frontier: "unclosable on mobile, buttons off
   screen, the map just looks terrible"): the canvas IS the map and is the
   size it is shown at, backed at the device's pixel ratio, so nothing is
   stretched; the title, Close, zoom, route and Key float over it inside the
   safe area, so a short screen can never push a control off it. The ground
   is the world's own coast, height and land cover sampled into rasters drawn
   SMOOTHED at the view's scale (a coarse world pass, then the view sharpened
   once it stops moving); roads, coastline and every building that exists
   are vector ink re-drawn for the settled view. Frontier draws Frontier:
   its sixteen countries (frontier/lands.js), towns, survey lots, landmarks
   and homes, and none of Gang City's countries, crews or geography.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const root = document.getElementById("fullMap");
  const cv = document.getElementById("fullMapCanvas");
  if (!CBZ || !root || !cv) return;

  let ctx = cv.getContext("2d");   // let: helpers retarget onto the offscreen ink plate
  const PHONE = CBZ.deviceClass === "phone";
  // W x H are the canvas in CSS pixels (every drawing below is in these
  // units); S is the backing scale. Measured on open and on every resize.
  let W = 960, H = 620, S = 1, PAD = 26;
  let LAY = null;          // mapLayout(): chrome bands + furniture anchors
  /* FULLMAP-LAYOUT:BEGIN — pure: tools/fullmap-layout-check.mjs runs this block */
  // rect: the canvas's CSS box; vw/vh: the viewport; safe: env(safe-area-inset-*)
  // {t,r,b,l}; chrome: the measured title/close bar bottom and the footer top
  // inside the canvas ({t,b} px from each edge, or null); dpr; phone.
  function mapLayout(rect, vw, vh, safe, chrome, dpr, phone) {
    const W = Math.max(200, Math.round(rect.width)), H = Math.max(160, Math.round(rect.height));
    // backing pixels: a phone holds one sharp canvas and one ink plate of it
    const budget = phone ? 1.05e6 : 3.6e6;
    let S = Math.min(Math.max(1, dpr || 1), 2);
    if (W * H * S * S > budget) S = Math.max(1, Math.sqrt(budget / (W * H)));
    safe = safe || {};
    // the unsafe bands that fall INSIDE the canvas (none where it stops short of the screen edge)
    const inset = {
      t: Math.max(0, (safe.t || 0) - rect.top), l: Math.max(0, (safe.l || 0) - rect.left),
      r: Math.max(0, (safe.r || 0) - (vw - rect.left - rect.width)),
      b: Math.max(0, (safe.b || 0) - (vh - rect.top - rect.height)),
    };
    // what the floating chrome covers: canvas furniture and tooltips stay out of it
    const ui = {
      t: Math.max(inset.t + 56, chrome && chrome.t > 0 ? chrome.t + 6 : 0),
      b: Math.max(inset.b + 58, chrome && chrome.b > 0 ? chrome.b + 6 : 0),
      l: inset.l + 10, r: inset.r + 10,
    };
    return {
      W: W, H: H, S: S, bw: Math.round(W * S), bh: Math.round(H * S), inset: inset, ui: ui,
      compass: { x: W - ui.r - 24, y: ui.t + 26, r: 18 },
      // the scale bar ends at this point (bottom right: the Key opens bottom left)
      scale: { x: W - ui.r - 8, y: H - ui.b - 10 },
      stars: { x: W / 2, y: ui.t + 12 },
      where: { x: ui.l, y: ui.t + 2 },
    };
  }
  /* FULLMAP-LAYOUT:END */
  // env(safe-area-inset-*) as numbers: a probe element that pads itself by them
  const safeProbe = document.createElement("div");
  safeProbe.setAttribute("aria-hidden", "true");
  safeProbe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  (document.body || document.documentElement).appendChild(safeProbe);
  function safeInsets() {
    const cs = getComputedStyle(safeProbe);
    return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  }
  // the map's own canvas holds pixels only while the map is open, like the
  // ink plate below (a phone never pays for a map it is not looking at)
  /* HOW BIG IT IS IS KNOWN BEFORE IT OPENS. Asking the page in the step that shows the map made it lay itself out there and then:
     69 ms (looks/tour/bl4, 24 Dec 2026). It is measured once behind the card and kept while the window is the same; what has
     changed since (a chip that came or went) is looked up behind the first picture, when the asking costs nothing. */
  const SIZE = { key: "", LAY: null, W: 0, H: 0 };
  function sizeKey() { return window.innerWidth + "x" + window.innerHeight + "@" + (window.devicePixelRatio || 1) + (root.classList.contains("key-open") ? "k" : ""); }
  function sizeCanvas(open) {
    if (!open) { if (cv.width !== 1 || cv.height !== 1) { cv.width = 1; cv.height = 1; } return; }
    if (map.opening && SIZE.LAY && SIZE.key === sizeKey()) {
      LAY = SIZE.LAY; map._chromeKey = chromeState();
      const later = function () { if (map.active && LAY) lookAgain(); };
      requestAnimationFrame(function () { setTimeout(later, 0); });
    } else measureSize();
    W = LAY.W; H = LAY.H; S = LAY.S;
    PAD = Math.round(Math.min(W, H) * 0.03 + 8);
    if (cv.width !== LAY.bw || cv.height !== LAY.bh) { cv.width = LAY.bw; cv.height = LAY.bh; }
    ink.key = "";   // a new size is a new ink plate
  }
  function lookAgain() {
    const was = JSON.stringify([LAY.bw, LAY.bh, LAY.ui, LAY.chrome]); measureSize();
    if (JSON.stringify([LAY.bw, LAY.bh, LAY.ui, LAY.chrome]) !== was) { sizeFrom(); draw(); }
  }
  function sizeFrom() {
    if (W === LAY.W && H === LAY.H && S === LAY.S) return;
    W = LAY.W; H = LAY.H; S = LAY.S; PAD = Math.round(Math.min(W, H) * 0.03 + 8);
    if (cv.width !== LAY.bw || cv.height !== LAY.bh) { cv.width = LAY.bw; cv.height = LAY.bh; }
    ink.key = ""; if (panMode()) clampPan();
  }
  function measureSize() {
    const r = cv.getBoundingClientRect();
    const head = root.querySelector(".fullmap-head"), foot = root.querySelector(".fullmap-foot");
    const hr = head && head.getBoundingClientRect(), fr = foot && foot.getBoundingClientRect();
    const chrome = { t: hr && hr.height ? hr.bottom - r.top : 0, b: fr && fr.height ? r.bottom - fr.top : 0 };
    LAY = mapLayout({ left: r.left, top: r.top, width: r.width || 960, height: r.height || 620 },
      window.innerWidth || r.width, window.innerHeight || r.height, safeInsets(), chrome, window.devicePixelRatio || 1, PHONE);
    measureChrome(true);
    SIZE.key = sizeKey(); SIZE.LAY = LAY;
  }
  // the controls over the chart, as boxes in canvas pixels (re-measured when
  // one of them appears, goes or the Key opens; never per frame)
  function measureChrome(now) {
    if (!LAY || !map.active && !now || map.opening && !now) return;      // (opening: lookAgain does it)
    const r = cv.getBoundingClientRect(), out = [];
    const sel = ".fullmap-titlechip, #fullMapClose, #fullMapZoom, #fullMapDiplomacy, #fullMapCountries, #fullMapKeyBtn, #fullMapReadout, #fullMapTargets, #fullMapCoords, .fullmap-actions, #fullMapLegend";
    root.querySelectorAll(sel).forEach(function (el) {
      if (el.hidden || !el.offsetParent && getComputedStyle(el).position !== "fixed") return;
      const b = el.getBoundingClientRect();
      if (!(b.width > 0 && b.height > 0)) return;
      out.push({ x0: b.left - r.left - 4, y0: b.top - r.top - 4, x1: b.right - r.left + 4, y1: b.bottom - r.top + 4 });
    });
    // the furniture drawn ON the canvas is chrome too: the scale bar (its
    // widest, a bar just under 140 px + its "3.2 km") and the compass rose
    // with its N. A town under the bar was half covered ("Marigo|ld").
    if (LAY.scale) out.push({ x0: LAY.scale.x - 198, y0: LAY.scale.y - 22, x1: LAY.scale.x + 4, y1: LAY.scale.y + 16 });
    if (LAY.compass) { const c = LAY.compass; out.push({ x0: c.x - c.r - 6, y0: c.y - c.r - 22, x1: c.x + c.r + 6, y1: c.y + c.r + 6 }); }
    if (!atlas && LAY.where && lands()) out.push({ x0: LAY.where.x - 4, y0: LAY.where.y - 4, x1: LAY.where.x + 236, y1: LAY.where.y + 30 });      // (the country he stands in)
    LAY.chrome = out;
    map._chromeKey = chromeState();
  }
  function chromeState() {
    return (map._keyOpen ? "k" : "") + (readout && !readout.hidden ? "r" + Math.round(readout.textContent.length / 6) : "") +
      (clearBtn && !clearBtn.hidden ? "c" : "") + (launchBtn && !launchBtn.hidden ? "l" : "");
  }
  const closeBtn = document.getElementById("fullMapClose");
  const titleEl = document.getElementById("fullMapTitle");
  const readout = document.getElementById("fullMapReadout");
  const placeHint = document.getElementById("fullMapPlaceHint");
  const clearBtn = document.getElementById("fullMapClear");
  const launchBtn = document.getElementById("fullMapLaunch");
  const legend = document.getElementById("fullMapLegend");
  const keyBtn = document.getElementById("fullMapKeyBtn");
  const zoomWrap = document.getElementById("fullMapZoom");
  const zoomInBtn = document.getElementById("fullMapZoomIn");
  const zoomOutBtn = document.getElementById("fullMapZoomOut");
  const guide = document.getElementById("waypointGuide");
  const mapKeyEl = document.querySelector("#waypointGuide .waypoint-mapkey");
  const arrow = document.getElementById("waypointArrow");
  const distEl = document.getElementById("waypointDist");
  const labelEl = document.getElementById("waypointLabel");
  const MODE_TITLE = { escape: "PRISON MAP", survival: "ISLAND MAP", city: "WORLD MAP", archipelago: "THE ISLES" };
  sizeCanvas(false);
  // FRONTIER: the city runtime on its own survey (src/frontier/*). The map
  // draws that survey, and none of Gang City's countries, crews or geography.
  function frontier() { return !!(CBZ.FRONTIER && CBZ.frontier) && mode() === "city"; }

  const map = {
    active: false, opening: false,
    points: { escape: null, survival: null, city: null },
    routes: { escape: null, survival: null, city: null },
    projection: null,
  };
  CBZ.fullMap = map;

  // sharksim reads as "survival" here on purpose: the island map IS its map.
  function mode() { const m = CBZ.game.mode || "escape"; return m === "sharksim" ? "survival" : m; }
  // the two charts you pan and zoom: Gang City's world and the isles
  function panMode(m) { m = m || mode(); return m === "city" || m === "archipelago"; }
  function launcherContext() {
    if (mode() !== "city" || (CBZ.CONFIG && CBZ.CONFIG.PATRIOT_V1 === false)) return null;
    try {
      const fm = CBZ.cityArmorFireMode ? CBZ.cityArmorFireMode() : null;
      if (fm === "patriot" || fm === "mlrs") return fm;
      const r = CBZ.cityArmorRec && CBZ.cityArmorRec();
      if (r && (r.kind === "patriot" || r.kind === "mlrs")) return r.kind;
      return null;
    } catch (e) { return null; }
  }
  function patriotContext() { return !!launcherContext(); }
  map.patriotContext = patriotContext;
  map.launcherContext = launcherContext;

  /* ---- THE TARGET BOARD (CBZ.fullMap.pick) ----------------------------------
     OWNER (President mode): an order to strike "just does it at a random
     location. It should ask you where. You should pick a spot." The map is
     already the one place a spot is chosen, so an order borrows it for one
     pick instead of growing a second picker: city/warroom.js pick() opens
     this with the weapon's blast rings, a tap or click puts the aimpoint
     EXACTLY there (no snap to a door: a strike does not land on the kerb of
     the place you meant), the rings are drawn on it at true scale, and the
     footer's one button confirms (Launch / Send). Closing the map any other
     way (Close/Cancel, Esc, M, the phone) is the cancel. No how-to text: a
     title, the place under the mark and how far it is from you, one button.
       map.pick({ title, confirm, rings:[{r, kind:"core"|"mid"|"outer"}],
                  at:{x,z}, labelAt(x,z), origin:{x,z}, minRange, range,
                  coordinates:true OR targets:[{id,x,z,label,detail}],
                  validateAt(x,z,item), reviewAt(x,z,item),
                  tone:"nuke"|"strike"|"person", onPick(x,z,label,item), onCancel() })
       map.picking() -> the open session or null */
  let PICK = null;
  map.picking = function () { return PICK ? { x: PICK.x, z: PICK.z, label: PICK.label, title: PICK.title } : null; };
  function pickLabel(x, z) {
    if (PICK && PICK.labelAt) { try { return PICK.labelAt(x, z) || ""; } catch (e) {} }
    return "";
  }
  const coords = document.getElementById("fullMapCoords");
  const targets = document.getElementById("fullMapTargets");
  function setupPicker() {
    if (coords) {
      coords.hidden = !PICK?.coordinates;
      coords.reset?.();
    }
    if (targets) {
      targets.hidden = !PICK?.targets;
      targets.textContent = "";
      if (PICK?.targets) {
        targets.add(new Option(PICK.ask || "Choose target", ""));
        PICK.targets.forEach((t, i) => targets.add(new Option([t.label,t.detail].filter(Boolean).join(" · "), String(i))));
      }
    }
  }
  function pickSet(x, z, item, center) {
    const P = PICK;
    if (!P || !Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (P.targets && !item) {
      // Require a real marker. The list disambiguates people sharing one location.
      let nearest = (CBZ.touchMode ? 23 : 14) / (map.projection?.sc || 1);
      for (const t of P.targets) {
        const d = Math.hypot(t.x - x, t.z - z);
        if (d < nearest) { item = t; nearest = d; }
      }
      if (!item) { clearSelection(); return false; }
      x = item.x; z = item.z;
    }
    const b = boundsFor("city");
    if (P.coordinates && (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ)) {
      clearSelection("Outside the map"); return false;
    }
    P.review = null;
    P.item = item || null;
    P.x = Math.max(b.minX, Math.min(b.maxX, x));
    P.z = Math.max(b.minZ, Math.min(b.maxZ, z));
    P.label = item ? item.label : pickLabel(P.x, P.z);
    P.error = P.validateAt?.(P.x, P.z, P.item) || "";
    if (targets && P.targets) targets.selectedIndex = P.targets.indexOf(item) + 1;
    if (coords?.elements && P.coordinates) {
      coords.elements.x.value = String(+P.x.toFixed(2));
      coords.elements.z.value = String(+P.z.toFixed(2));
    }
    if (center) {
      map.view.ox = P.x; map.view.oz = P.z;
      clampPan();
    }
    if (map.active) draw();
    return true;
  }
  function clearSelection(error, editing) {
    if (!PICK) return clearWaypoint();
    PICK.x = PICK.z = PICK.review = PICK.item = null;
    PICK.label = "";
    PICK.error = error || "";
    if (PICK.coordinates && !error && !editing) coords?.reset?.();
    if (targets && PICK.targets) targets.selectedIndex = 0;
    draw();
  }
  targets?.addEventListener("change", () => {
    const t = PICK?.targets?.[targets.selectedIndex - 1];
    if (t) pickSet(t.x, t.z, t, true);
    else if (PICK) clearSelection();
  });
  // Typed digits, minus, arrows and Space belong to the field, not game hotkeys.
  for (const el of [targets, coords]) el?.addEventListener("keydown", e => {
    if (e.key !== "Escape") e.stopPropagation();
    if (e.key === "Enter" && e.target === coords?.elements?.x) {
      e.preventDefault(); coords.elements.z.focus();
    }
  });
  coords?.addEventListener("input", () => {
    if (PICK?.coordinates && (PICK.x != null || PICK.error)) clearSelection(null, true);
  }, true);
  coords?.addEventListener("submit", e => {
    e.preventDefault();
    if (!PICK?.coordinates) return;
    const parse = v => {
      v = v.trim().replace("−","-").replace(",",".");
      return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v) ? Number(v) : NaN;
    };
    const x = parse(coords.elements.x.value), z = parse(coords.elements.z.value);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return clearSelection("Enter X and Z");
    document.activeElement?.blur();
    pickSet(x, z, null, true);
  });
  function pickConfirm() {
    if (!PICK || PICK.x == null) return false;
    const P = PICK;
    P.error = P.validateAt?.(P.x, P.z, P.item) || "";
    if (P.error) { P.review = null; draw(); return false; }
    // A change of borders or diplomatic status invalidates the review.
    if (P.reviewAt) {
      const review = P.reviewAt(P.x, P.z, P.item) || P.label || P.title;
      if (!P.review || P.review !== review) {
        P.review = review;
        P.reviewTime = performance.now();
        draw();
        return false;
      }
      if (performance.now() - P.reviewTime < 400) return false;
    }
    PICK = null;
    close();
    if (P.onPick) P.onPick(P.x, P.z, P.label, P.item);
    return true;
  }
  map.pick = function (o) {
    o = o || {};
    if (mode() !== "city") return false;
    if (PICK) { const old = PICK; PICK = null; if (old.onCancel) { try { old.onCancel(); } catch (e) {} } }
    if (atlas) atlasToggle(false,true);
    PICK = {
      title: o.title || "TARGET", confirm: o.confirm || "Launch", ask: o.ask || "", rings: (o.rings || []).slice(),
      tone: o.tone || "nuke", labelAt: o.labelAt || null, onPick: o.onPick || null, onCancel: o.onCancel || null,
      x: null, z: null, label: "", reviewAt: o.reviewAt, review: null,
      coordinates: !!o.coordinates && !o.targets, targets: o.targets || null, item: null,
      validateAt: o.validateAt, error: "", origin: o.origin, range: o.range, minRange: o.minRange,
    };
    setupPicker();
    if (atlasButton) atlasButton.hidden = true;
    if (o.at && isFinite(o.at.x) && isFinite(o.at.z)) pickSet(o.at.x, o.at.z);
    if (!map.active && !open()) { PICK = null; setupPicker(); return false; }
    pickFrame();
    draw();
    return true;
  };
  map.pickSpot = function (x, z) { return pickSet(x, z); };   // (map.pickAt is the tooltip hit-test)
  map.pickConfirm = pickConfirm;

  // ---- MAP_V2 (owner's overhaul flag) + the wanted-star read -----------------
  // MAP_V2 on ⇒ icons/marks/labels draw LIVE at the current zoom (never baked
  // into the zoom-magnified plate) and the map draws the REAL road network +
  // registered settlements. Wanted level always comes through CBZ.cityStars()
  // when the wanted system exposes it (guard-called — another module owns it).
  function MAP_V2() { return !CBZ.CONFIG || CBZ.CONFIG.MAP_V2 !== false; }
  function starCount() {
    try { if (CBZ.cityStars) return CBZ.cityStars() | 0; } catch (e) {}
    return (CBZ.game && CBZ.game.wanted) | 0;
  }

  // ---- MAP_ICONS_V2 ---------------------------------------------------------
  // OWNER, verbatim: "AND THE MAP SHOWS WAY WAY TOO MUCH TEXT. IT SHOULD SHOW
  // ICONS, AND TEXT WHEN AN ICON IS HOVERED OVER."
  //
  // Before this flag the map printed a NAME over every point of interest at the
  // zoom M drops you at, so ~90 shop names stacked on top of the geography and
  // the chart was unreadable. With MAP_ICONS_V2 on, a POI draws a PICTOGRAM that
  // says its trade at a glance and its name appears only for the icon under the
  // cursor (desktop) or the icon you tapped (touch). One-line revert to the
  // all-text map: CBZ.CONFIG.MAP_ICONS_V2 = false.
  if (CBZ.CONFIG && CBZ.CONFIG.MAP_ICONS_V2 == null) CBZ.CONFIG.MAP_ICONS_V2 = true;
  function ICONS_V2() { return !CBZ.CONFIG || CBZ.CONFIG.MAP_ICONS_V2 !== false; }

  function boundsFor(which) {
    if (which === "survival") {
      const A = CBZ.surv && CBZ.surv.arena;
      const S = A || (CBZ.SURV && CBZ.SURV.arena) || { cx: 0, cz: 600, radius: 120 };
      const c = A ? A.center : { x: S.cx, z: S.cz };
      const r = (A ? A.radius : S.radius) + 8;
      return { minX: c.x - r, maxX: c.x + r, minZ: c.z - r, maxZ: c.z + r };
    }
    if (which === "archipelago") return islesBounds();
    if (which === "city") {
      const A = CBZ.city && CBZ.city.arena;
      if (A) {
        let minX = A.minX, maxX = A.maxX, minZ = A.minZ, maxZ = A.maxZ;
        const mt = A.mapTerrain && A.mapTerrain.bounds;
        if (mt) {
          minX = Math.min(minX, mt.minX); maxX = Math.max(maxX, mt.maxX);
          minZ = Math.min(minZ, mt.minZ); maxZ = Math.max(maxZ, mt.maxZ);
        }
        if (A.annex) {
          minX = Math.min(minX, A.annex.cx - A.annex.radius);
          maxX = Math.max(maxX, A.annex.cx + A.annex.radius);
          minZ = Math.min(minZ, A.annex.cz - A.annex.radius);
          maxZ = Math.max(maxZ, A.annex.cz + A.annex.radius);
        }
        // worldmap.js islands & biomes extend the map to the whole archipelago
        if (A.regions) for (const rg of A.regions) {
          minX = Math.min(minX, rg.minX); maxX = Math.max(maxX, rg.maxX);
          minZ = Math.min(minZ, rg.minZ); maxZ = Math.max(maxZ, rg.maxZ);
        }
        // Leave an honest strip of navigable water around the surveyed coast.
        // Ten metres was effectively no margin at the whole-world scale and
        // made the terrain look like a board filling the map frame.
        const waterMargin = 90;
        return { minX: minX - waterMargin, maxX: maxX + waterMargin, minZ: minZ - waterMargin, maxZ: maxZ + waterMargin };
      }
      const C = CBZ.CITY || { center: { x: 0, z: -700 }, blocks: 6, block: 34, road: 9 };
      const step = (C.block || 34) + (C.road || 9);
      const r = (C.blocks || 6) * step * 0.5 + 18;
      return { minX: C.center.x - r, maxX: C.center.x + r, minZ: C.center.z - r, maxZ: C.center.z + r };
    }
    const B = CBZ.WORLD || { minX: -46, maxX: 46, minZ: -45, maxZ: 131 };
    return { minX: B.minX - 2, maxX: B.maxX + 2, minZ: B.minZ - 2, maxZ: B.maxZ + 2 };
  }

  // pan/zoom view applied on TOP of the fit-to-bounds base. Only used by the
  // city map (other modes ignore it); ox/oz = world point centred on canvas,
  // z = zoom multiplier over the base fit. fitted=false means "re-centre on the
  // player next open" (so M drops you where you stand, GTA-style).
  map.view = { z: 1, ox: 0, oz: 0, fitted: false };
  // The chart's frame: the canvas inside the safe area (a phone's notch and
  // home bar are not map), less a margin. The whole-world fit fills it and a
  // panned view is centred in it.
  function fitRect() {
    const i = LAY ? LAY.inset : { t: 0, r: 0, b: 0, l: 0 };
    if (atlas) return { x0: Math.max(i.l,atlas.left) + PAD, x1: W - i.r - PAD,
      y0: i.t + 52 + PAD, y1: H - Math.max(i.b,atlas.bottom) - PAD };
    return { x0: i.l + PAD, x1: W - i.r - PAD, y0: i.t + PAD, y1: H - i.b - PAD };
  }
  function fitScale(b) {
    const f = fitRect();
    return Math.max(1e-6, Math.min((f.x1 - f.x0) / (b.maxX - b.minX), (f.y1 - f.y0) / (b.maxZ - b.minZ)));
  }
  function makeProjection(bounds) {
    const sw = bounds.maxX - bounds.minX, sh = bounds.maxZ - bounds.minZ;
    const f = fitRect(), cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
    const sc0 = fitScale(bounds);
    const useView = panMode();
    const z = useView ? map.view.z : 1;
    const sc = sc0 * z;
    let left, top;
    if (useView) {
      // centre the frame on the view's world point (ox,oz) at the zoomed scale
      left = cx - (map.view.ox - bounds.minX) * sc;
      top = cy - (map.view.oz - bounds.minZ) * sc;
    } else {
      left = cx - sw * sc * 0.5; top = cy - sh * sc * 0.5;
    }
    return {
      bounds, sc, sc0, left, top,
      x(wx) { return left + (wx - bounds.minX) * sc; },
      z(wz) { return top + (wz - bounds.minZ) * sc; },
      wx(mx) { return bounds.minX + (mx - left) / sc; },
      wz(mz) { return bounds.minZ + (mz - top) / sc; },
    };
  }
  // The isles are 15 km of sea round islands 500 m across: they need the
  // deeper zoom. The world chart zooms in until a street block is legible on
  // THIS screen (1.4 px a metre), so a phone's smaller fit does not stop it short.
  function clampZoom(z) {
    const m = mode();
    let hi = m === "archipelago" ? 30 : 12;
    if (m === "city") hi = Math.max(hi, 1.4 / fitScale(boundsFor("city")));
    return Math.max(0.6, Math.min(hi, z));
  }
  // keep the panned centre within the bounds (+ a margin) so you can never
  // scroll the land off into the void.
  function clampPan() {
    const b = boundsFor(panMode() ? mode() : "city"), m = 120;
    map.view.ox = Math.max(b.minX - m, Math.min(b.maxX + m, map.view.ox));
    map.view.oz = Math.max(b.minZ - m, Math.min(b.maxZ + m, map.view.oz));
  }
  // a pick frames the weapon: the aimpoint (else you) with its outer ring
  // and you both on the board, never tighter than the street view
  function pickFrame() {
    if (!PICK) return;
    const b = boundsFor("city"), pos = CBZ.player && CBZ.player.pos;
    const sc0 = fitScale(b), f = fitRect();
    let R = 0;
    for (let i = 0; i < PICK.rings.length; i++) R = Math.max(R, PICK.rings[i].r || 0);
    const cx = PICK.x != null ? PICK.x : (pos ? pos.x : (b.minX + b.maxX) / 2);
    const cz = PICK.z != null ? PICK.z : (pos ? pos.z : (b.minZ + b.maxZ) / 2);
    let span = Math.max(260, R * 2.6, Math.min(3600, (PICK.range || 0) * 2.2));
    if (pos && PICK.x != null) span = Math.max(span, Math.hypot(pos.x - cx, pos.z - cz) * 2.3);
    map.view.ox = cx; map.view.oz = cz;
    map.view.z = clampZoom(((f.y1 - f.y0) / span) / sc0);
    map.view.fitted = true;
    clampPan();
  }
  // frame the view on the player (default) or fit the whole archipelago (F).
  function setCityView(fitAll) {
    const b = boundsFor(panMode() ? mode() : "city");
    if (fitAll) {
      map.view.z = 1;
      map.view.ox = (b.minX + b.maxX) * 0.5;
      map.view.oz = (b.minZ + b.maxZ) * 0.5;
      map.view.fitted = true;
      return;
    }
    const pos = CBZ.player && CBZ.player.pos;
    const wp = mode() === "city" ? activeWaypoint("city") : null;
    const sc0 = fitScale(b), f = fitRect(), fw = f.x1 - f.x0, fh = f.y1 - f.y0;
    // When a city GPS waypoint is active within regional range, frame the
    // route (player + destination) at street-readable zoom so you can read
    // directions immediately on opening [M].
    if (pos && wp && mode() === "city") {
      const dist = Math.hypot(wp.x - pos.x, wp.z - pos.z);
      if (dist > 15 && dist < 2400) {
        map.view.ox = (pos.x + wp.x) * 0.5;
        map.view.oz = (pos.z + wp.z) * 0.5;
        const span = Math.max(520, Math.min(3600, dist * 2.5 + 220));
        const wantSc = Math.min(fw, fh) / span;
        map.view.z = clampZoom(wantSc / sc0);
        map.view.fitted = true;
        clampPan();
        return;
      }
    }
    map.view.ox = pos ? pos.x : 0;
    map.view.oz = pos ? pos.z : -700;
    // the open view frames you at the scale where you can tell where you
    // are: in Gang City the country round you (its name, its borders, the
    // neighbours), on the isles your island and the water round it. Zoom in
    // for the streets, out (or F) for the whole world.
    const wantSc = mode() === "archipelago" ? fw / 1500 : Math.min(fw / 5200, fh / 3000);
    map.view.z = clampZoom(wantSc / sc0);
    map.view.fitted = true;
    clampPan();
  }

  // the whole world in view (as the F key does; for anything that looks at the whole chart)
  map.fit = function () { if (!panMode()) return false; setCityView(true); if (map.active) draw(); return true; };

  function activeWaypoint(which) { return map.points[which || mode()] || null; }
  function activeRoute(which) { return map.routes[which || mode()] || null; }
  map.waypoint = activeWaypoint;
  map.route = activeRoute;
  map.boundsFor = boundsFor;

  function clearWaypoint(which) {
    const key = which || mode();
    map.points[key] = null;
    map.routes[key] = null;
    updateGuide();
    if (map.active) draw();
  }
  map.clearWaypoint = clearWaypoint;

  /* ---- NO KEYBOARD ⇒ NO KEY LEGEND -----------------------------------------
     OWNER (iPad, prison): the map still shouted keystrokes at a device that has
     none — "Close [M]", "[Space] clear waypoint", "Click or right-click to
     place a waypoint". Two of those named the ONLY documented way to do the
     thing, so on a tablet the instruction was not merely wrong, it was a dead
     end: there was no other clear-waypoint affordance anywhere.

     Same rule the rest of the codebase already keeps (mobile.css's doctrine
     header, controls.js's isTouch card, interact.js's verb pills): a touch
     surface carries WORDS, never a key cap. Decided once, here, off the single
     CBZ.touchMode latch systems/touch.js raises — and re-run on every open()
     so a session that starts on a mouse and gets a finger later still flips.
     `.waypoint-mapkey`'s "[M] map" tail is the third site; it is
     pointer-events:none so mobile.css drops it instead of retitling it. */
  // CITY (HUD purge 2026-09-27, owner: no key legends, never the fourth
  // wall): the city map on a keyboard carries plain words too, and no
  // how-to line at all; clicking a map is not something to be taught.
  const KEYCAPS = {
    close: { key: "Close [M]", touch: "✕ Close", city: "Close" },
    clear: { key: "[Space] clear waypoint", touch: "Clear waypoint", city: "Clear waypoint" },
    place: { key: "Click or right-click to place a waypoint", touch: "Tap the map to place a waypoint", city: "" },
  };
  function keycaps() {
    if (CBZ.CONFIG && CBZ.CONFIG.MAP_TOUCH_LABELS === false) return;
    const t = !!CBZ.touchMode;
    const city = !t && CBZ.game && CBZ.game.mode === "city";
    const set = function (el, spec) {
      if (!el) return;
      const want = city ? spec.city : t ? spec.touch : spec.key;
      if (el.textContent !== want) el.textContent = want;
    };
    set(closeBtn, KEYCAPS.close);
    // The navigation compass also refreshes these at 8 Hz. Leave the
    // target board in sole control of its footer until that session ends.
    if (!PICK) {
      set(clearBtn, KEYCAPS.clear);
      if (!map.active || !patriotContext()) set(placeHint, KEYCAPS.place);
    }
    // The arrow's "[M] map" tail. #waypointGuide is pointer-events:none, so
    // there is no touch verb to swap in — a finger opens the map by tapping the
    // minimap (wired below), which the arrow is in no position to advertise.
    // Inline "" rather than a rule, so city.css's own !important hide still wins.
    if (mapKeyEl) mapKeyEl.style.display = t ? "none" : "";
  }
  map.keycaps = keycaps;
  // The footer chip is the clear-waypoint verb itself, not a caption of the
  // Space handler below — that key is what a hand on a keyboard reaches for,
  // and this is what a thumb reaches for. Both land on clearWaypoint().
  let _fcErr = "", _fcErrUntil = 0;
  function fireControlLaunch() {
    if (!patriotContext() || !activeWaypoint("city") || !CBZ.cityArmorFire) return false;
    let fired = false;
    try { fired = CBZ.cityArmorFire() !== false; } catch (err) { fired = false; }
    if (fired) {
      _fcErr = ""; _fcErrUntil = 0;
      close();
      return true;
    }
    let why = "Launcher not ready";
    try {
      const st = CBZ.cityArmorStatus ? CBZ.cityArmorStatus() : null;
      if (st && st.reason) why = st.reason;
    } catch (e) {}
    _fcErr = why;
    _fcErrUntil = performance.now() + 3000;
    draw();
    return false;
  }
  if (clearBtn) clearBtn.addEventListener("click", function (e) { e.preventDefault(); if (PICK) close(); else clearWaypoint(); });
  if (launchBtn) launchBtn.addEventListener("click", function (e) {
    e.preventDefault();
    if (PICK) { pickConfirm(); return; }
    fireControlLaunch();
  });

  function nearLabel(x, z, which) {
    if (which === "city") {
      // FRONTIER: a town, a survey lot, a landmark or a home by the click is the place meant
      // (an icon under the finger routes before this: tapAt)
      if (frontier()) {
        const d = frontierNear(x, z, 30);
        if (d) return { x: d.gx, z: d.gz, label: d.label };
      }
      const A = CBZ.city && CBZ.city.arena;
      let best = null, bd = 17;
      const lots = A ? (A.lots || []).concat(A.annex ? A.annex.lots || [] : []) : [];
      for (const lot of lots) {
        const info = poiInfo(lot);
        const d = Math.hypot(lot.cx - x, lot.cz - z);
        if (info && d < bd) { best = { lot, info }; bd = d; }
      }
      // each non-player gang's HQ is also a snap candidate, so clicking near a
      // rival block auto-labels it "<Gang> HQ" (same snap radius as POIs).
      let bestGang = null, gd = 17;
      for (const gang of frontier() ? [] : CBZ.cityGangs || []) {
        if (!gang || gang.isPlayer || gang.absorbed) continue;
        const c = gang.center; if (!c || (!c.x && !c.z)) continue;
        const d = Math.hypot(c.x - x, c.z - z);
        if (d < gd) { bestGang = gang; gd = d; }
      }
      // Owned properties snap cleanly when clicked on the map so you can route
      // straight back to your apartment or business door.
      if (!best && CBZ.cityPlots && CBZ.cityPlots.list) {
        let plots = []; try { plots = CBZ.cityPlots.list() || []; } catch (e) {}
        for (const pl of plots) {
          const lot = pl && pl.lot; if (!lot) continue;
          const d = Math.hypot(lot.cx - x, lot.cz - z);
          if (d < bd) { best = { lot, info: { label: pl.name || pl.title || "Your property", key: true } }; bd = d; }
        }
      }
      // whichever (POI vs HQ) is nearer wins
      if (bestGang && (!best || gd < bd)) {
        return { x: bestGang.center.x, z: bestGang.center.z, label: (bestGang.name || "Gang") + " HQ" };
      }
      if (best) {
        const door = best.lot.building && best.lot.building.door;
        return { x: door ? door.x : best.lot.cx, z: door ? door.z : best.lot.cz, label: best.info.label };
      }
    } else if (which === "archipelago") {
      // a venue near the click names it; else the island it is on; else sea
      let best = null, bd = 30;
      for (const I of islesList()) for (const v of isleVenues(I)) {
        const d = Math.hypot(v.x - x, v.z - z);
        if (d < bd) { bd = d; best = v; }
      }
      if (best) return { x: best.x, z: best.z, label: best.name };
      for (const I of islesList()) if (Math.hypot(x - I.x, z - I.z) < I.R + 60) return { x: x, z: z, label: I.name || "Island" };
      return { x: x, z: z, label: "Open water" };
    } else if (which === "escape") {
      let best = null, bd = 5.5;
      for (const vent of CBZ.vents || []) {
        const d = Math.hypot(vent.x - x, vent.z - z);
        if (d < bd) { best = vent; bd = d; }
      }
      if (best) return { x: best.x, z: best.z, label: best.name || "Maintenance route" };
      if (CBZ.EXIT && Math.hypot(CBZ.EXIT.x - x, CBZ.EXIT.z - z) < 8) return { x: CBZ.EXIT.x, z: CBZ.EXIT.z, label: "Freedom Gate" };
    } else {
      const A = CBZ.surv && CBZ.surv.arena;
      let best = null, bd = 10;
      for (const hill of (A && A.hills) || []) {
        const d = Math.hypot(hill.x - x, hill.z - z);
        if (d < Math.max(bd, hill.r * 0.6)) { best = hill; bd = d; }
      }
      if (best) return { x: best.x, z: best.z, label: best === A.hills[0] ? "High Ground" : "Hill" };
    }
    return { x, z, label: "Waypoint" };
  }

  function rebuildRoute(wp) {
    if (!wp || !CBZ.player || !CBZ.player.pos || !CBZ.navigation) return null;
    const key = mode();
    const route = CBZ.navigation.plan(key, CBZ.player.pos, wp);
    map.routes[key] = route;
    if (route && route.goal) { wp.x = route.goal.x; wp.z = route.goal.z; }
    return route;
  }

  function setWaypoint(x, z, label, opts) {
    if (PICK) { pickSet(x, z); return null; }
    const which = mode(), b = boundsFor(which);
    x = Math.max(b.minX, Math.min(b.maxX, x));
    z = Math.max(b.minZ, Math.min(b.maxZ, z));
    const launcher = launcherContext();
    const fireControl = !!launcher;
    const fcLabel = "Target";
    const exact = !!(opts && opts.exact);
    // Fire control and programmatic GPS pins (Zillow, phone) must preserve
    // their exact door coordinates and label instead of snapping to a neighbor.
    const snapped = fireControl ? { x: x, z: z, label: fcLabel }
      : exact ? { x: x, z: z, label: label || "Waypoint" }
      : nearLabel(x, z, which);
    const wp = map.points[which] = { x: snapped.x, z: snapped.z, label: fireControl ? fcLabel : (label || snapped.label), fireControl: fireControl };
    if (fireControl) { map.routes[which] = null; _fcErr = ""; _fcErrUntil = 0; } else rebuildRoute(wp);
    if (CBZ.flashHint) CBZ.flashHint((fireControl ? fcLabel + " - " : "Waypoint set - ") + waypointDistance(wp) + "m", 1.5);
    updateGuide();
    if (map.active) draw();
    return wp;
  }
  map.setWaypoint = setWaypoint;

  // ---- route to a GANG's HQ. Resolve via the gangs cluster's accessor when it's
  //      present (cityGangHQ → live boss / seeded hq / shifting centre), else fall
  //      back to the raw record's center/boss.pos. Null-guarded so escape/survival
  //      (where CBZ.cityGangs is absent) simply no-op. Absorbed/dead crews whose
  //      centre has collapsed to {0,0} are skipped — they have no real HQ. ----
  function setGangWaypoint(gangId) {
    if (gangId == null || !CBZ.cityGangs) return null;
    let hq = null, name = null;
    if (CBZ.cityGangHQ) {
      const h = CBZ.cityGangHQ(gangId);
      if (h) { hq = { x: h.x, z: h.z }; name = h.name; }
    }
    if (!hq && CBZ.cityGangById) {
      const rec = CBZ.cityGangById(gangId);
      if (rec) {
        name = (rec.name || "Gang") + " HQ";
        if (rec.boss && !rec.boss.dead && rec.boss.pos) hq = { x: rec.boss.pos.x, z: rec.boss.pos.z };
        else if (rec.center && (rec.center.x || rec.center.z)) hq = { x: rec.center.x, z: rec.center.z };
        else if (rec.turf && rec.turf.length) hq = { x: rec.turf[0].cx, z: rec.turf[0].cz };
      }
    }
    // skip an absorbed crew pushed to a dead {0,0} centre (no real HQ left)
    if (!hq || (!hq.x && !hq.z)) return null;
    return setWaypoint(hq.x, hq.z, name || "Gang HQ");
  }
  map.setGangWaypoint = setGangWaypoint;

  function clearMoveKeys() {
    const keys = CBZ.keys || {};
    for (const k of ["w", "a", "s", "d", "shift", " ", "arrowup", "arrowdown", "arrowleft", "arrowright"]) keys[k] = false;
  }

  function open() {
    if (map.active) return true;
    map.opening = false;
    if (CBZ.game.state !== "playing" && CBZ.game.state !== "paused") return false;
    if (!PICK && launcherContext() && CBZ.cityArmorPick?.()) return true;
    map.active = map.opening = true;
    // MUTUAL EXCLUSION with the phone(s): the map and a raised handset never
    // share the screen. map.active is set first so their close() paths skip
    // the pointer-relock (the map owns the cursor now).
    if (CBZ.campaignPhoneOpen && CBZ.campaignUI && CBZ.campaignUI.close) {
      try { CBZ.campaignUI.close(); } catch (e) {}
    }
    if (CBZ.cityClosePhone) { try { CBZ.cityClosePhone(); } catch (e) {} }
    clearMoveKeys();
    ink.key = "";      // re-ink fresh each open (ownership/renovations may have moved)
    TERR.detail = TERR.here;   // (the piece round him, painted while he played: the first picture is the sharp one)
    map._cursor = null; map._sel = null; map._hoverKey = "";
    root.setAttribute("aria-hidden", "false");
    document.body.classList.add("full-map-open");
    keycaps();   // touch: no M key, no Space bar, no right-click — see KEYCAPS
    atlasInit();
    setKeyOpen(map._keyOpen, true);
    // touch zoom chips: only the city map runs the pan/zoom view (other modes
    // ignore map.view entirely), so the chips hide with it. Desktop never sees
    // them regardless — CSS only reveals the stack under body.touch.
    if (zoomWrap) zoomWrap.style.display = (panMode() && (!CBZ.CONFIG || CBZ.CONFIG.MAP_ZOOM_BUTTONS !== false)) ? "" : "none";
    // the one how-to line shows for a moment, then gets out of the way
    root.classList.remove("hint-faded");
    clearTimeout(map._hintT);
    map._hintT = setTimeout(function () { root.classList.add("hint-faded"); setTimeout(function () { measureChrome(); }, 700); }, 3500);
    const ready = prepTake();
    if (!ready) {
      sizeCanvas(true);
      if (panMode()) setCityView(false);   // drop the view on the player
    } else { map._chromeKey = chromeState(); requestAnimationFrame(function () { setTimeout(function () { if (map.active && LAY) lookAgain(); }, 0); }); }
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    // Refresh the active GPS route on map open so street directions always
    // start from where the player is right now.
    const curWp = activeWaypoint();
    if (curWp && !PICK && !patriotContext()) rebuildRoute(curWp);
    if (!ready) draw();
    map.opening = false;
    updateGuide();
    return true;
  }

  function close(relock) {
    if (!map.active) return;
    if (atlas) atlasToggle(false,true);
    map.active = map.opening = false;
    if (PICK) { const P = PICK; PICK = null; if (P.onCancel) { try { P.onCancel(); } catch (e) {} } }
    setupPicker();
    root.classList.remove("fullmap-picking");
    // (the chart it opened with, clean of marks, is the next picture already)
    const clean = BASE.on && mode() === "city" && ink.cv.width === cv.width; if (clean) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(ink.cv, 0, 0); }
    BASE.on = false; releaseInk();
    if (mode() !== "city") sizeCanvas(false);      // (the city's stays: the next picture is made on it, PREP)
    PREP.ok = clean; PREP.it = null; PREP.wait = 0;
    drag = null; tGesture = null; _fcErr = ""; _fcErrUntil = 0;
    map._cursor = null; map._sel = null; map._hoverKey = "";
    zoomRepeatStop();   // a held zoom chip must never keep repeating past the map
    root.setAttribute("aria-hidden", "true");
    document.body.classList.remove("full-map-open");
    updateGuide();
    if (relock !== false && CBZ.game.state === "playing" && CBZ.requestLock) CBZ.requestLock();
  }

  map.open = open;
  map.close = close;
  map.toggle = function () { if (map.active) close(); else open(); };

  function waypointDistance(wp) {
    const p = CBZ.player && CBZ.player.pos;
    const route = activeRoute();
    return p ? Math.round(route && CBZ.navigation ? CBZ.navigation.remaining(route, p) : Math.hypot(wp.x - p.x, wp.z - p.z)) : 0;
  }

  function line(x1, z1, x2, z2, p, color, width) {
    ctx.strokeStyle = color; ctx.lineWidth = width || 1;
    ctx.beginPath(); ctx.moveTo(p.x(x1), p.z(z1)); ctx.lineTo(p.x(x2), p.z(z2)); ctx.stroke();
  }

  function dot(x, z, p, color, r) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x(x), p.z(z), r || 2.5, 0, Math.PI * 2); ctx.fill();
  }

  // world-anchored place text. Routed through mapLabel so EVERY permanent word
  // on the chart is measured by the same funnel the audit reads (see mapLabel).
  function text(s, x, z, p, color, size) {
    mapLabel(s, p.x(x), p.z(z), { size: size || 12, fill: color || "rgba(235,245,255,.62)", halo: false, force: true });
  }

  function traceRoute(g, toX, toZ, route) {
    route = route || activeRoute();
    if (!g || !route || !route.points || route.points.length < 2) return;
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    // High-contrast GPS route: dark casing under a vivid cyan ribbon so street
    // directions read clearly over roads, turf and buildings at every zoom.
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass === 0 ? "rgba(5,14,24,.88)" : "#4ce8ff";
      g.lineWidth = pass === 0 ? 6.2 : 3.4;
      for (let i = 0; i < route.points.length - 1; i++) {
        const a = route.points[i], b = route.points[i + 1];
        g.setLineDash(a.teleportToNext ? [6, 5] : []);
        g.beginPath(); g.moveTo(toX(a.x), toZ(a.z)); g.lineTo(toX(b.x), toZ(b.z)); g.stroke();
      }
    }
    g.setLineDash([]);
    // Directional chevrons along the route pointing toward the destination
    let carry = 22;
    g.strokeStyle = "#ffffff";
    g.lineWidth = 1.6;
    for (let i = 0; i < route.points.length - 1; i++) {
      const a = route.points[i], b = route.points[i + 1];
      if (a.teleportToNext) continue;
      const ax = toX(a.x), ay = toZ(a.z), bx = toX(b.x), by = toZ(b.z);
      const dx = bx - ax, dy = by - ay, segLen = Math.hypot(dx, dy);
      if (segLen < 1) continue;
      const ux = dx / segLen, uy = dy / segLen;
      let d = carry;
      while (d < segLen - 10) {
        const px0 = ax + ux * d, py0 = ay + uy * d;
        const sz = 4.2;
        g.beginPath();
        g.moveTo(px0 - ux * sz - uy * sz * 0.72, py0 - uy * sz + ux * sz * 0.72);
        g.lineTo(px0 + ux * sz * 0.45, py0 + uy * sz * 0.45);
        g.lineTo(px0 - ux * sz + uy * sz * 0.72, py0 - uy * sz - ux * sz * 0.72);
        g.stroke();
        d += 44;
      }
      carry = Math.max(12, d - segLen);
    }
    g.restore();
  }
  map.trace = traceRoute;

  function drawPlayer(p) {
    if (!CBZ.player || !CBZ.player.pos) return;
    const pos = CBZ.player.pos;
    const h = CBZ.playerChar && CBZ.playerChar.group ? CBZ.playerChar.group.rotation.y : 0;
    ctx.save(); ctx.translate(p.x(pos.x), p.z(pos.z)); ctx.rotate(Math.atan2(Math.cos(h), Math.sin(h)));
    // view cone (where you're looking) so "where I am AND what I face" is clear
    const cone = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
    cone.addColorStop(0, "rgba(255,176,80,.35)"); cone.addColorStop(1, "rgba(255,176,80,0)");
    ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 46, -0.5, 0.5); ctx.closePath(); ctx.fill();
    // bold facing chevron, ringed white over a dark edge so it reads on gold
    // road, orange desert and white snow alike
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, 6.5); ctx.lineTo(-4, 0); ctx.lineTo(-7, -6.5); ctx.closePath();
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 4.2; ctx.stroke();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = "#ff9b3d"; ctx.fill();
    ctx.restore();
  }

  // the weapon's reach, at true scale: filled core, rings outward, a crosshair
  const PICK_TONE = {
    nuke:   { core: "rgba(255,236,170,.55)", mid: "rgba(255,120,40,.22)", outer: "rgba(255,70,40,.08)", line: "#ffb04a", cross: "#fff3d6" },
    go:     { core: "rgba(120,190,255,.5)", mid: "rgba(90,160,255,.2)", outer: "rgba(90,160,255,.08)", line: "#8ec5ff", cross: "#ffffff" },      // (a place to be driven to)
    person: { line: "#90e5ff", cross: "#ffffff" },
    strike: { core: "rgba(255,150,60,.45)", mid: "rgba(255,120,40,.16)", outer: "rgba(255,90,40,.08)", line: "#ff9b3d", cross: "#fff3d6" },
  };
  function drawPickRings(x, z, p, rings, T, alphaMul) {
    const rs = rings.slice().sort(function (a, b) { return b.r - a.r; });
    for (let i = 0; i < rs.length; i++) {
      const rp = Math.max(2, rs[i].r * p.sc);
      ctx.save();
      ctx.globalAlpha = alphaMul;
      ctx.fillStyle = T[rs[i].kind] || T.mid;
      ctx.beginPath(); ctx.arc(x, z, rp, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = T.line; ctx.globalAlpha = (rs[i].kind === "outer" ? 0.45 : 0.8) * alphaMul;
      ctx.lineWidth = rs[i].kind === "core" ? 2 : 1.4;
      if (rs[i].kind === "outer") ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(x, z, rp, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
  function drawPick(p) {
    if (!PICK) return;
    const T = PICK_TONE[PICK.tone] || PICK_TONE.nuke;
    if (PICK.origin && PICK.range) {
      ctx.save();
      ctx.setLineDash([7, 5]); ctx.lineWidth = 2;
      for (const r of [PICK.minRange,PICK.range]) if (r > 0) {
        ctx.strokeStyle = r === PICK.range ? "#a5e4ef" : "#ffa876";
        ctx.beginPath(); ctx.arc(p.x(PICK.origin.x),p.z(PICK.origin.z),r*p.sc,0,Math.PI*2); ctx.stroke();
      }
      ctx.restore();
    }
    if (PICK.targets) {
      ctx.save();
      ctx.strokeStyle = "#0c1d2b"; ctx.lineWidth = 2;
      for (const t of PICK.targets) {
        ctx.fillStyle = t === PICK.item ? "#fff" : T.line;
        ctx.beginPath(); ctx.arc(p.x(t.x),p.z(t.z),6,0,Math.PI*2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    // Live hover preview before clicking (desktop): shows exact blast radius
    // under the cursor so target placement is surgical instead of guesswork.
    if (!PICK.targets && !CBZ.touchMode && map._cursor && !drag) {
      const cx = map._cursor.x, cy = map._cursor.y;
      drawPickRings(cx, cy, p, PICK.rings, T, PICK.x == null ? 0.55 : 0.25);
      ctx.save();
      ctx.globalAlpha = PICK.x == null ? 0.8 : 0.4;
      ctx.strokeStyle = T.cross; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 4, cy); ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy - 4); ctx.moveTo(cx, cy + 4); ctx.lineTo(cx, cy + 12); ctx.stroke();
      ctx.restore();
    }
    if (PICK.x == null) return;
    const x = p.x(PICK.x), z = p.z(PICK.z);
    drawPickRings(x, z, p, PICK.rings, T, 1);
    const k = 9 + Math.sin(performance.now() * 0.008) * 1.5;
    ctx.beginPath(); ctx.moveTo(x - 16, z); ctx.lineTo(x - 5, z); ctx.moveTo(x + 5, z); ctx.lineTo(x + 16, z);
    ctx.moveTo(x, z - 16); ctx.lineTo(x, z - 5); ctx.moveTo(x, z + 5); ctx.lineTo(x, z + 16);
    ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = T.cross; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, z, k, 0, Math.PI * 2); ctx.stroke();
    if (PICK.label) mapLabel(PICK.label, x, z - 22, { size: 12, fill: "#fff3d6", haloC: "rgba(0,0,0,.85)", force: true });
  }
  function drawActiveSorties(p) {
    if (mode() !== "city" || !CBZ.strategicSorties) return;
    let list = null;
    try { list = CBZ.strategicSorties(); } catch (e) { list = null; }
    if (!list || !list.length) return;
    const pulse = 8 + Math.sin(performance.now() * 0.01) * 2.5;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s || !s.pos) continue;
      const bx = p.x(s.pos.x), bz = p.z(s.pos.z);
      const isNuke = s.kind === "nuke";
      const col = isNuke ? "#ffcf5a" : "#ff8c42";
      if (s.phase !== "egress" && isFinite(s.tx) && isFinite(s.tz)) {
        const tx = p.x(s.tx), tz = p.z(s.tz);
        ctx.save();
        ctx.strokeStyle = isNuke ? "rgba(255,190,70,.65)" : "rgba(255,140,66,.55)";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.moveTo(bx, bz); ctx.lineTo(tx, tz); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = isNuke ? "#ff5244" : "#ff9b3d";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(tx, tz, pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(bx, bz);
      ctx.rotate(Math.atan2(s.az || 0, s.ax || 1));
      ctx.fillStyle = col; ctx.strokeStyle = "rgba(0,0,0,.8)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, 7); ctx.lineTo(-4, 0); ctx.lineTo(-7, -7); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      mapLabel(isNuke ? "BOMBER · NUKE" : "BOMBER", bx, bz - 15, { size: 10, fill: col, haloC: "rgba(0,0,0,.85)", force: true });
    }
  }
  // A scouted emplacement is charted quietly. A red ring means a live
  // battery has a track on this flight, independent of police stars.
  function drawGunSky(p) {
    if (mode() !== "city" || !CBZ.flak || atlas) return;
    const recon = CBZ.frontier?.recon;
    for (const q of CBZ.flak.zones()) {
      const x = p.x(q.x), z = p.z(q.z), r = q.r * p.sc;
      if (x+r < 0 || z+r < 0 || x-r > W || z-r > H) continue;
      const town = /^town:(\d+)$/.exec(q.id);
      if (!q.contact && (!town || !recon || !recon.seen(+town[1]).some(e => e.k === "guns"))) continue;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, z, q.contact ? r : 3.5, 0, Math.PI * 2);
      if (q.contact) {
        ctx.strokeStyle = q.engaged ? "rgba(248,78,57,.9)" : "rgba(248,186,82,.78)";
        ctx.lineWidth = q.engaged ? 2.2 : 1.6;
        ctx.setLineDash([9, 6]);
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(222,188,132,.75)";
        ctx.fill();
      }
      ctx.restore();
    }
  }
  function drawWaypoint(p) {
    if (PICK) { drawPick(p); return; }
    const launcher = launcherContext();
    const fireControl = !!launcher;
    // Subtle hover reticle in Fire Control so desktop players see exact placement
    if (fireControl && !CBZ.touchMode && map._cursor && !drag) {
      const cx = map._cursor.x, cy = map._cursor.y;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = "#ffb04a"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 4, cy); ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy - 4); ctx.moveTo(cx, cy + 4); ctx.lineTo(cx, cy + 12); ctx.stroke();
      ctx.restore();
    }
    const wp = activeWaypoint();
    if (!wp) return;
    if (!fireControl) traceRoute(ctx, p.x, p.z);
    const x = p.x(wp.x), z = p.z(wp.z), pulse = 7 + Math.sin(performance.now() * 0.008) * 2;
    if (fireControl) {
      const fcRings = launcher === "mlrs"
        ? [{ r: 75, kind: "outer" }, { r: 24, kind: "core" }]
        : [{ r: 45, kind: "outer" }, { r: 16, kind: "core" }];
      drawPickRings(x, z, p, fcRings, PICK_TONE.strike, 0.9);
    }
    ctx.strokeStyle = fireControl ? "#ff7a3d" : "#7de7ff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, z, pulse, 0, Math.PI * 2); ctx.stroke();
    if (fireControl) { ctx.beginPath(); ctx.arc(x, z, pulse + 7, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(x - 12, z); ctx.lineTo(x + 12, z); ctx.moveTo(x, z - 12); ctx.lineTo(x, z + 12); ctx.stroke();
    // YOUR OWN DESTINATION KEEPS ITS NAME. It is the one thing on this chart
    // you already chose, so making you hover to re-read it would be a downgrade.
    if (ICONS_V2() && wp.label) {
      // a waypoint ON a named place (a tapped town) is already lettered by
      // that place: a second copy of the same word over it read as a smear
      const wpStyle = { size: 11, fill: fireControl ? "#ffe4b8" : "#bff2ff", haloC: "rgba(0,0,0,.8)" };
      if (!mapLabel(wp.label, x, z - 17, wpStyle) && words.indexOf(wp.label) < 0) mapLabel(wp.label, x, z - 17, Object.assign({ force: true }, wpStyle));
      pickAdd(x, z, 13, "waypoint", wp.label, waypointDistance(wp) + " m away", wp.x, wp.z);
    }
  }

  function drawEscape(p) {
    ctx.fillStyle = "rgba(82,99,95,.48)"; ctx.fillRect(p.x(-30), p.z(-8), 60 * p.sc, 60 * p.sc);
    ctx.fillStyle = "rgba(58,70,85,.72)"; ctx.fillRect(p.x(-16), p.z(-44), 32 * p.sc, 36 * p.sc);
    ctx.fillStyle = "rgba(70,87,104,.64)"; ctx.fillRect(p.x(-44), p.z(52), 88 * p.sc, 76 * p.sc);
    text("CELL BLOCK", 0, -24, p); text("NORTH YARD", 0, 20, p); text("SOUTH BLOCK", 0, 91, p);

    ctx.fillStyle = "rgba(185,198,210,.30)";
    for (const c of CBZ.colliders || []) {
      if (c.maxX < p.bounds.minX || c.minX > p.bounds.maxX || c.maxZ < p.bounds.minZ || c.minZ > p.bounds.maxZ) continue;
      ctx.fillRect(p.x(c.minX), p.z(c.minZ), Math.max(1, (c.maxX - c.minX) * p.sc), Math.max(1, (c.maxZ - c.minZ) * p.sc));
    }
    for (const n of CBZ.npcs || []) {
      if (!n.escaped && !n._crowd) dot(n.group.position.x, n.group.position.z, p, n.dead ? "rgba(145,145,145,.48)" : "#d9d2c4", 2.4);
    }
    const ambient = CBZ.ambient;
    for (let i = 0; ambient && i < ambient.total; i++) {
      if (!ambient.dead[i]) dot(ambient.posX[i], ambient.posZ[i], p, "rgba(217,210,196,.38)", 1.35);
    }
    for (const g of CBZ.guards || []) if (!g.dead) dot(g.group.position.x, g.group.position.z, p, g.hunt > 0 ? "#ff3146" : "#ffd451", 3);
    if (CBZ.keycard && !CBZ.keycard.collected) dot(CBZ.keycard.group.position.x, CBZ.keycard.group.position.z, p, "#39ff88", 4);
    // Vents/hatches are ICONS with the name on hover — the prison map used to
    // stamp "HATCH" over every routed vent, which is the same clutter the world
    // map had, one floor down.
    for (const vent of CBZ.vents || []) {
      drawPoi(vent.x, vent.z, p, "#c792ea", ICONS_V2() ? "" : (vent.route ? "HATCH" : ""), false, "hatchpt");
      if (ICONS_V2()) pickAdd(p.x(vent.x), p.z(vent.z), 8, "hatchpt", vent.name || "Maintenance hatch", vent.route ? "Escape route" : "", vent.x, vent.z);
    }
    if (CBZ.EXIT) {
      if (ICONS_V2()) {
        drawIcon(ctx, p.x(CBZ.EXIT.x), p.z(CBZ.EXIT.z), "exitpt", { size: 9, tier: true }); stats.icons++;
        pickAdd(p.x(CBZ.EXIT.x), p.z(CBZ.EXIT.z), 10, "exitpt", "Freedom Gate", "", CBZ.EXIT.x, CBZ.EXIT.z);
      } else { dot(CBZ.EXIT.x, CBZ.EXIT.z, p, "#39ff88", 5); text("EXIT", CBZ.EXIT.x, CBZ.EXIT.z - 3, p, "#8dffb8", 11); }
    }
  }

  function drawSurvival(p) {
    const A = CBZ.surv && CBZ.surv.arena;
    const S = A || (CBZ.SURV && CBZ.SURV.arena);
    if (!S) return;
    const c = A ? A.center : { x: S.cx, z: S.cz }, r = A ? A.radius : S.radius;
    ctx.fillStyle = "rgba(78,142,86,.48)"; ctx.beginPath(); ctx.arc(p.x(c.x), p.z(c.z), r * p.sc, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(180,231,255,.55)"; ctx.lineWidth = 4; ctx.stroke();
    text("SURVIVAL ISLAND", c.x, c.z, p, "rgba(235,245,255,.45)", 16);
    for (let i = 0; A && i < (A.hills || []).length; i++) {
      const hill = A.hills[i];
      ctx.fillStyle = i === 0 ? "rgba(255,212,81,.18)" : "rgba(195,215,153,.15)";
      ctx.strokeStyle = i === 0 ? "rgba(255,212,81,.52)" : "rgba(195,215,153,.36)";
      ctx.lineWidth = i === 0 ? 3 : 1.5;
      ctx.beginPath(); ctx.arc(p.x(hill.x), p.z(hill.z), hill.r * p.sc, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (i === 0) text("HIGH GROUND", hill.x, hill.z, p, "#ffe38a", 11);
    }
    for (const b of CBZ.bots || []) if (!b.dead) dot(b.pos.x, b.pos.z, p, "rgba(232,238,245,.78)", 2);
  }

  function drawRoads(A, p) {
    ctx.strokeStyle = "rgba(156,168,182,.48)"; ctx.lineWidth = Math.max(2, (A.ROAD || 6) * p.sc * 0.62);
    for (const x of A.xLines || []) line(x, A.minZ, x, A.maxZ, p, ctx.strokeStyle, ctx.lineWidth);
    for (const z of A.zLines || []) line(A.minX, z, A.maxX, z, p, ctx.strokeStyle, ctx.lineWidth);
  }

  /* ---- THE ROADS, ON BOTH MAPS (this one and the radar, city/hud.js) --------
     One set of ribbons in world metres, laid once per road list: the roads
     that bend along the line they are drawn on (city/roadrules.js roadLines),
     the rest from their records. Round caps and joins, every edge under every
     fill and streets under highways, in colours that let nothing through: so
     two pieces of one road, a street and the highway it leaves, and a crossing
     all run into one another at any zoom. (Each stand-in record of a bend had
     been stroked by itself, with its own black edge.)
       an item: { hwy, big, w, own (whose streets: "grid", "metro"), path, x0, x1, z0, z1 } */
  const ROAD_CASE = "#1c222b", ROAD_HWY = "#f0c05a", ROAD_ST = "#e4e7ec";
  const ROAD_CELL = 900;                         // records of one width are gathered by the square kilometre, for the cull
  let ribbons = null;
  function roadRibbons(A) {
    const R = (A && A.roads) || [], S = CBZ.roadLines ? CBZ.roadLines() : null, L = S && S.roads === R ? S : null;
    if (ribbons && ribbons.R === R && ribbons.n === R.length && ribbons.L === L) return ribbons.items;
    const by = new Map(), items = [];
    const put = function (key, o, pts) {
      let it = key && by.get(key);
      if (!it) { it = Object.assign({ path: new Path2D(), x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }, o); items.push(it); if (key) by.set(key, it); }
      for (let i = 0; i < pts.length; i++) {
        const x = pts[i].x, z = pts[i].z; if (i) it.path.lineTo(x, z); else it.path.moveTo(x, z);
        it.x0 = Math.min(it.x0, x - o.w / 2); it.x1 = Math.max(it.x1, x + o.w / 2); it.z0 = Math.min(it.z0, z - o.w / 2); it.z1 = Math.max(it.z1, z + o.w / 2);
      }
    };
    for (const l of L ? L.list : []) put(null, { hwy: l.kind === "highway", big: l.kind === "highway", w: l.w, own: "" }, l.pts);
    for (const r of R) {
      if (!r || !(r.len > 0) || (L && L.of(r))) continue;
      const hwy = r.district === "highway", big = hwy || !!r.avenue, w = r.w != null ? r.w : A.ROAD || 18, own = r.grid ? "grid" : r.metro ? "metro" : "";
      const h = r.len / 2, pts = r.ax != null ? [{ x: r.ax, z: r.az }, { x: r.bx, z: r.bz }] : r.vertical ? [{ x: r.x, z: r.z - h }, { x: r.x, z: r.z + h }] : [{ x: r.x - h, z: r.z }, { x: r.x + h, z: r.z }];
      put([hwy, big, w, own, Math.floor(r.x / ROAD_CELL), Math.floor(r.z / ROAD_CELL)].join(), { hwy: hwy, big: big, w: w, own: own }, pts);
    }
    ribbons = { R: R, n: R.length, L: L, items: items };
    return items;
  }
  /* onto a canvas whose origin and scale are the world's (metres):
     o = { sc, x0, x1, z0, z1, streets, minHwy, minSt, edge(px) -> px, street (its colour), skip, dash } */
  function strokeRoads(c, A, o) {
    const hwys = [], streets = [], k = 1 / o.sc;
    for (const it of roadRibbons(A)) {
      if (it.x1 < o.x0 || it.x0 > o.x1 || it.z1 < o.z0 || it.z0 > o.z1 || (!it.big && !o.streets) || (o.skip && it.own === o.skip)) continue;
      (it.hwy ? hwys : streets).push(it);
    }
    const px = function (it) { return it.hwy ? Math.max(o.minHwy, it.w * o.sc) : Math.max(o.minSt, it.w * 0.82 * o.sc); };
    c.lineCap = "round"; c.lineJoin = "round";
    c.strokeStyle = ROAD_CASE;
    for (const l of [streets, hwys]) for (const it of l) { const w = px(it); c.lineWidth = (w + o.edge(w)) * k; c.stroke(it.path); }
    for (const l of [streets, hwys]) { c.strokeStyle = l === hwys ? ROAD_HWY : o.street || ROAD_ST; for (const it of l) { c.lineWidth = px(it) * k; c.stroke(it.path); } }
    // a dashed centreline once a highway is wide enough to carry one
    if (!o.dash) return;
    c.strokeStyle = "rgba(120,84,20,.55)"; c.setLineDash([5 * k, 6 * k]);
    for (const it of hwys) { const w = px(it); if (w < 8) continue; c.lineWidth = Math.max(1, w * 0.06) * k; c.stroke(it.path); }
    c.setLineDash([]);
  }
  map.strokeRoads = strokeRoads;
  // Highways and avenues at every scale; streets once one is a couple of
  // pixels wide. Drawn onto the ink plate for the settled view (inkLayer), so
  // the 12 fps redraw pays one drawImage for it.
  function drawArenaRoads(A, p, box) {
    if (!A.roads || !A.roads.length) { drawRoads(A, p); return; }
    box = box || viewBox(p);
    ctx.save(); ctx.translate(p.x(0), p.z(0)); ctx.scale(p.sc, p.sc);
    strokeRoads(ctx, A, { sc: p.sc, x0: box.x0 - 40, x1: box.x1 + 40, z0: box.z0 - 40, z1: box.z1 + 40, streets: p.sc >= 0.16, minHwy: 2.6, minSt: 1.4, edge: function (w) { return Math.max(1.6, w * 0.3); }, dash: true });
    ctx.restore();
  }

  // ---- SETTLEMENTS (MAP_V2) -------------------------------------------------
  // The 17 registered towns (CBZ.settlements) are real places out in the
  // biomes — a named marker + a shop/home tally so "there's a town in the
  // desert" is legible. A casino town gets a gold pip. Drawn LIVE at fixed
  // size so the marker never balloons at zoom.
  function drawSettlementsLive(p) {
    if (frontier()) return;   // Frontier's towns are lettered from the survey (drawFrontier)
    // Larger, more important settlements get first claim on label space.  The
    // source registry is build-order data, not cartographic priority, so using
    // it verbatim made tiny hamlets hide actual cities at the fit view.
    const list = (CBZ.settlements || []).slice().sort(function (a, b) {
      const an = (a && a.counts ? (a.counts.shops || 0) + (a.counts.homes || 0) : 0);
      const bn = (b && b.counts ? (b.counts.shops || 0) + (b.counts.homes || 0) : 0);
      return bn - an;
    });
    if (!list.length) return;
    const A = CBZ.city && CBZ.city.arena;
    // LEGACY ONLY (MAP_ICONS_V2 off): the region names are reserved up front,
    // as the old baked plate did, so a town name never lands on "Redhollow
    // Woods". With the flag on they share the one box list in label order.
    if (!ICONS_V2() && A) {
      const known = settlementNameSet();
      for (const rg of A.regions || []) {
        const name = placeLabel(rg); if (!name) continue;
        if (known.has(String(name).toLowerCase().replace(/[^a-z0-9]+/g, ""))) continue;
        const c = regionCentroid(rg);
        const wpx = (rg.kind === "circle" ? rg.r * 2 : (rg.maxX - rg.minX)) * p.sc;
        const size = Math.max(11, Math.min(20, wpx / Math.max(6, name.length * 0.55)));
        const half = name.length * size * 0.28, nx = p.x(c.x), ny = p.z(c.z);
        labelBoxes.push({ x0: nx - half, y0: ny - size, x1: nx + half, y1: ny + size * (rg.subtitle ? 2 : 1) });
      }
    }
    for (const s of list) {
      if (!s || !Number.isFinite(s.cx)) continue;
      // skip towns that sit inside the mainland footprint (the city itself owns
      // that ink) — settlements are the OUT-OF-CITY places worth naming.
      if (A && s.cx > A.minX && s.cx < A.maxX && s.cz > A.minZ && s.cz < A.maxZ) continue;
      const mx = p.x(s.cx), mz = p.z(s.cz);
      if (mx < -40 || mx > W + 40 || mz < -40 || mz > H + 40) continue;
      const name = s.name || "Town";
      const cnt = s.counts || {};
      if (ICONS_V2()) {
        // the town marker joins the ONE icon vocabulary (it used to hand-roll a
        // house path + a gold pip that meant "casino" to nobody)
        drawIcon(ctx, mx, mz, "town", { size: 8, tier: !!s.casino }); stats.icons++;
        const bits = [];
        if (cnt.shops) bits.push(cnt.shops + " shops");
        if (cnt.homes) bits.push(cnt.homes + " homes");
        if (s.casino) bits.push("casino");
        pickAdd(mx, mz, 9, "town", name, bits.join(", "), s.cx, s.cz);
      } else {
        ctx.fillStyle = "#e6c069"; ctx.strokeStyle = "rgba(0,0,0,.72)"; ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(mx, mz - 6.5); ctx.lineTo(mx + 5.5, mz - 1.5); ctx.lineTo(mx + 5.5, mz + 5);
        ctx.lineTo(mx - 5.5, mz + 5); ctx.lineTo(mx - 5.5, mz - 1.5); ctx.closePath();
        ctx.fill(); ctx.stroke();
        if (s.casino) { ctx.fillStyle = "#fff2c0"; ctx.beginPath(); ctx.arc(mx, mz + 1.5, 1.6, 0, Math.PI * 2); ctx.fill(); }
        stats.icons++;
      }
      // A TOWN NAME IS GEOGRAPHY, NOT CLUTTER — it stays permanent (you cannot
      // hover what you have not found yet). It still goes through the shared
      // funnel, so it declutters against the region names and is counted.
      mapLabel(name, mx, mz - (ICONS_V2() ? 12 : 9), { size: 11, fill: "#ffe9b0", haloC: "rgba(0,0,0,.78)" });
    }
  }

  // ---- WANTED STARS on the chart (MAP_V2): only ever shown when > 0. --------
  function drawWantedStars(wanted) {
    if (!(wanted > 0)) return;
    const n = 5, gap = 19, x0 = W / 2 - ((n - 1) * gap) / 2, y = LAY ? LAY.stars.y : 26;
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() * 0.006);
    for (let i = 0; i < n; i++) {
      const lit = i < wanted;
      starGlyph(x0 + i * gap, y, 8, lit ? "#ffd451" : "rgba(120,132,150,.35)", lit);
    }
    if (wanted >= 4) {   // molten label at high heat
      ctx.font = "800 11px Fredoka, sans-serif"; ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,120,90," + pulse.toFixed(2) + ")";
      ctx.fillText("WANTED", W / 2, y + 15); stats.furniture++;
    }
  }
  function starGlyph(cx, cy, r, color, glow) {
    ctx.save();
    if (glow) { ctx.shadowColor = "rgba(255,190,60,.9)"; ctx.shadowBlur = 6; }
    ctx.fillStyle = color; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.44 : r;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // ---- THE PLANNED CITIES (city/metro.js -> CBZ.metroCities) ----------------
  // A metro is kilometres of streets and thousands of buildings that are NOT
  // lots and mostly NOT road records (only its arterials are). They draw from
  // the plan itself, onto the ink plate for the settled view (inkLayer): the
  // river, parks and streets (a street grid is geography: every zoom), then
  // the building footprints with every other building. Only what is in view
  // is visited (the 200 m plan index, CBZ.metroEach), so a street is a crisp
  // line at any zoom.
  function metroCities() {
    const L = CBZ.metroCities;
    return (L && L.length) ? L.filter(function (mc) { return mc && mc.plan && mc.plan.bounds; }) : [];
  }
  function mOk(q) { return q && Number.isFinite(q.x) && Number.isFinite(q.z); }
  function mInBox(B, box) { return !box || !(B.maxX < box.x0 || B.minX > box.x1 || B.maxZ < box.z0 || B.minZ > box.z1); }
  // visit plan items, all of them (bake) or only those filed near `box` (live)
  function mEach(mc, kind, box, fn) {
    if (box && CBZ.metroEach) { CBZ.metroEach(mc, kind, box.x0, box.x1, box.z0, box.z1, fn); return; }
    const list = mc.plan[kind] || [];
    for (let i = 0; i < list.length; i++) fn(list[i]);
  }
  function strokePoly(pts, p) {
    for (let i = 0; i < pts.length; i++) {
      if (!mOk(pts[i])) return;
      if (i === 0) ctx.moveTo(p.x(pts[i].x), p.z(pts[i].z)); else ctx.lineTo(p.x(pts[i].x), p.z(pts[i].z));
    }
  }
  function drawMetroGround(p, box) {
    const cities = metroCities();
    if (!cities.length) return;
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const mc of cities) {
      const P = mc.plan;
      if (!mInBox(P.bounds, box)) continue;
      // parks and the river first: streets and bridges draw over them
      // the river under the parks (an island park sits in it); an island
      // river is its channels, the arms round the island
      const R = P.river;
      if (R && R.pts && R.pts.length > 1 && R.pts.every(mOk)) {
        ctx.strokeStyle = "rgba(39,126,143,.95)";
        for (const ch of R.channels || [{ pts: R.pts }]) {
          if (!ch.pts.every(mOk)) continue;
          ctx.lineWidth = Math.max(2, ((ch.half ? Math.max.apply(null, ch.half) : R.half) || 30) * 2 * p.sc);
          ctx.beginPath(); strokePoly(ch.pts, p); ctx.stroke();
        }
      }
      ctx.fillStyle = "rgba(76,153,82,.55)";
      mEach(mc, "parks", box, function (k) {
        if (![k.x0, k.x1, k.z0, k.z1].every(Number.isFinite)) return;
        ctx.fillRect(p.x(k.x0), p.z(k.z0), Math.max(1, (k.x1 - k.x0) * p.sc), Math.max(1, (k.z1 - k.z0) * p.sc));
      });
      // streets: every casing, then every fill, so crossings knit. Arterials
      // (and country roads) read brighter and a touch wider than the locals.
      for (const pass of [0, 1]) {
        mEach(mc, "streets", box, function (st) {
          if (!st.pts || st.pts.length < 2) return;
          const major = st.k === "art" || st.k === "rural";
          const wpx = Math.max(major ? 1.3 : 0.6, (st.w || 10) * p.sc * (major ? 0.9 : 0.8));
          if (pass === 0) { ctx.strokeStyle = "rgba(11,16,21,.8)"; ctx.lineWidth = wpx + Math.max(1, wpx * 0.3); }
          else { ctx.strokeStyle = major ? "rgba(176,186,200,.85)" : "rgba(136,146,160,.66)"; ctx.lineWidth = wpx; }
          ctx.beginPath(); strokePoly(st.pts, p); ctx.stroke();
        });
      }
      // cul-de-sac turning circles (a handful per city; plain culled loop)
      ctx.fillStyle = "rgba(136,146,160,.66)";
      for (const b of P.bulbs || []) {
        if (!mOk(b) || !(b.r > 0)) continue;
        if (box && (b.x < box.x0 - b.r || b.x > box.x1 + b.r || b.z < box.z0 - b.r || b.z > box.z1 + b.r)) continue;
        ctx.beginPath(); ctx.arc(p.x(b.x), p.z(b.z), Math.max(0.6, b.r * p.sc), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  const METRO_BLDG_FILL = { tower: "rgba(178,186,198,.95)", ware: "rgba(198,186,166,.92)", tank: "rgba(204,204,198,.9)" };
  function drawMetroBuildings(p, box) {
    for (const mc of metroCities()) {
      if (!mInBox(mc.plan.bounds, box)) continue;
      mEach(mc, "bldgs", box, function (b) {
        if (!mOk(b) || !(b.w > 0) || !(b.d > 0)) return;
        ctx.fillStyle = METRO_BLDG_FILL[b.type] || "rgba(214,209,198,.96)";
        const w = Math.max(0.7, b.w * p.sc), d = Math.max(0.7, b.d * p.sc), x = p.x(b.x), y = p.z(b.z);
        const rot = b.rot || 0;
        if (Math.abs(rot) < 1e-3 || w < 2.5) { ctx.fillRect(x - w / 2, y - d / 2, w, d); return; }
        // metroplan's footprint convention (obbCorners): world = centre +
        // R(rot) applied as (lx*c + lz*s, -lx*s + lz*c) — a canvas turn of -rot
        ctx.save(); ctx.translate(x, y); ctx.rotate(-rot); ctx.fillRect(-w / 2, -d / 2, w, d); ctx.restore();
      });
    }
  }
  // names: each planned city at the fit, its districts once you zoom in —
  // neighbourhood names are map lettering (not signage), collision-tested
  // through the one mapLabel funnel like every other place name.
  function drawMetroNames(p, detail) {
    const known = settlementNameSet();
    for (const mc of metroCities()) {
      const P = mc.plan;
      const B = P.bounds, cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2;
      if (!detail) {
        const nm = mc.name || P.name; if (!nm || idLike(nm)) continue;
        if (known.has(String(nm).toLowerCase().replace(/[^a-z0-9]+/g, ""))) continue;
        const wpx = (B.maxX - B.minX) * p.sc; if (wpx < 40) continue;
        mapLabel(String(nm).toUpperCase(), p.x(Number.isFinite(P.cx) ? P.cx : cx), p.z(Number.isFinite(P.cz) ? P.cz : cz), {
          size: Math.max(11, Math.min(20, wpx / Math.max(6, String(nm).length * 0.55))),
          fill: "rgba(228,238,250,.9)", haloC: "rgba(0,0,0,.55)",
        });
        continue;
      }
      for (const d of P.districts || []) {
        if (!d || !d.name || idLike(d.name) || !Number.isFinite(d.cx) || !Number.isFinite(d.cz)) continue;
        const nx = p.x(d.cx), ny = p.z(d.cz);
        if (nx < -40 || nx > W + 40 || ny < -20 || ny > H + 20) continue;
        mapLabel(d.name, nx, ny, { size: 10, fill: "rgba(214,224,236,.72)", haloC: "rgba(0,0,0,.6)" });
      }
    }
  }
  function viewBox(p) { return { x0: p.wx(0), x1: p.wx(W), z0: p.wz(0), z1: p.wz(H) }; }


  // ---- THE ISLES (world/archipelago.js) -------------------------------------
  // The archipelago's chart: every island's real coast and relief from its
  // own terrain phase (the same ground function the island is built from),
  // its name, its streets and buildings from its plan, its venues by use,
  // the sea between and you on it. Each island's land is painted ONCE to its
  // own small canvas (4 m a pixel, cached for the session: the islands do
  // not move) and composited at the view's scale; the island you are on gets
  // its streets and buildings drawn crisp over it once you are close enough
  // to read them.
  function islesList() {
    try { return (CBZ.archipelago && CBZ.archipelago.isles && CBZ.archipelago.isles()) || []; } catch (e) { return []; }
  }
  function isleExtent(I) {
    let x0 = I.x - I.R - 140, x1 = I.x + I.R + 140, z0 = I.z - I.R - 140, z1 = I.z + I.R + 140;
    const P = I.terrain && I.terrain.plan, A = P && P.airstrip;
    if (A && isFinite(A.x0)) { x0 = Math.min(x0, A.x0 - 40); x1 = Math.max(x1, A.x1 + 40); z0 = Math.min(z0, A.z0 - 40); z1 = Math.max(z1, A.z1 + 40); }
    return { x0: x0, x1: x1, z0: z0, z1: z1 };
  }
  function islesBounds() {
    const L = islesList();
    if (!L.length) return { minX: -500, maxX: 500, minZ: 29500, maxZ: 30500 };
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const I of L) {
      const e = isleExtent(I);
      minX = Math.min(minX, e.x0); maxX = Math.max(maxX, e.x1); minZ = Math.min(minZ, e.z0); maxZ = Math.max(maxZ, e.z1);
    }
    const m = 900;   // open water round the outermost coasts
    return { minX: minX - m, maxX: maxX + m, minZ: minZ - m, maxZ: maxZ + m };
  }
  const ISLE_MPP = 4;
  const isleArt = new Map();   // id -> { cv, ext, T }
  // (a color of the ground as the chart's paper takes it)
  function chartInk(c, k) { return [0, 1, 2].map(function (i) { return Math.min(255, 255 * k * Math.pow(Math.max(0, c[i]), 0.45)); }); }
  // any piece of land on this sea: an island with its plan, or one of the
  // small places between them (world/isles_wild.js), which have only a shape
  function isleArtFor(I) {
    const T = I.terrain || I.chart; if (!T || typeof T.groundAt !== "function") return null;
    const have = isleArt.get(I.id);
    if (have && have.T === T) return have;
    const ext = I.terrain ? isleExtent(I) : I.ext;
    const w = Math.max(8, Math.ceil((ext.x1 - ext.x0) / ISLE_MPP)), h = Math.max(8, Math.ceil((ext.z1 - ext.z0) / ISLE_MPP));
    const sea = isFinite(T.oceanY) ? T.oceanY : 0;
    const H0 = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      const z = ext.z0 + (j + 0.5) * ISLE_MPP;
      for (let i = 0; i < w; i++) {
        let y;
        try { y = +T.groundAt(ext.x0 + (i + 0.5) * ISLE_MPP, z); } catch (e) { y = -60; }
        H0[j * w + i] = isFinite(y) ? y - sea : -60;
      }
    }
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"), img = g.createImageData(w, h), d = img.data;
    // each island's own beach and stone, so the black one and the white one can be told apart
    const OWN = T.plan && T.plan.land || {};
    const sand = OWN.sand ? chartInk(OWN.sand, 1.04) : [196, 178, 128], rock = OWN.rock ? chartInk(OWN.rock, 1.12) : [128, 118, 102];
    const lowG = I.chart ? sand : [86, 122, 64], highG = I.chart ? rock : [70, 98, 56];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, y = H0[k], q = k * 4;
      if (y <= 0.05) {
        // shallows: turquoise over the shelf, fading to the open sea
        const t = Math.max(0, Math.min(1, -y / 14));
        d[q] = 54; d[q + 1] = 150; d[q + 2] = 160; d[q + 3] = Math.round(200 * (1 - t));
        continue;
      }
      let r, gg, b;
      if (y < 1.4) { r = sand[0]; gg = sand[1]; b = sand[2]; }
      else {
        const t = Math.min(1, y / 24), u = Math.max(0, Math.min(1, (y - 16) / 26));
        r = lowG[0] + (highG[0] - lowG[0]) * t; gg = lowG[1] + (highG[1] - lowG[1]) * t; b = lowG[2] + (highG[2] - lowG[2]) * t;
        r += (rock[0] - r) * u; gg += (rock[1] - gg) * u; b += (rock[2] - b) * u;
      }
      // hillshade from the north-west, off the same heights
      const hW = i > 0 ? H0[k - 1] : y, hN = j > 0 ? H0[k - w] : y;
      const sh = Math.max(0.74, Math.min(1.22, 1 + ((hW - y) + (hN - y)) * 0.05));
      d[q] = Math.min(255, r * sh); d[q + 1] = Math.min(255, gg * sh); d[q + 2] = Math.min(255, b * sh); d[q + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // what the plan made on it, at the chart's own scale: quay, runway,
    // streets, then every building's footprint
    const P = T.plan;
    const R = function (x0, x1, z0, z1) { g.fillRect((x0 - ext.x0) / ISLE_MPP, (z0 - ext.z0) / ISLE_MPP, Math.max(1, (x1 - x0) / ISLE_MPP), Math.max(1, (z1 - z0) / ISLE_MPP)); };
    if (P) {
      g.fillStyle = "rgba(150,148,140,.95)";
      const Q = P.harbour && P.harbour.quay; if (Q) R(Q.x0, Q.x1, Q.z0, Q.z1);
      const AS = P.airstrip; if (AS && isFinite(AS.x0)) { g.fillStyle = "rgba(52,54,58,.95)"; R(AS.x0, AS.x1, AS.z0, AS.z1); }
      g.fillStyle = "rgba(196,200,206,.8)";
      for (const s of P.streetRects || []) if (isFinite(s.x0)) R(s.x0, s.x1, s.z0, s.z1);
      g.fillStyle = "rgba(34,38,46,.85)";
      for (const l of P.lots || []) if (isFinite(l.bx0)) R(l.bx0, l.bx1, l.bz0, l.bz1);
    }
    const art = { cv: c, ext: ext, T: T };
    isleArt.set(I.id, art);
    return art;
  }
  // which island you are on (or nearest to)
  function isleHere() {
    const L = islesList(), pos = CBZ.player && CBZ.player.pos;
    if (!pos) return null;
    let best = null, bd = Infinity;
    for (const I of L) { const d = Math.hypot(pos.x - I.x, pos.z - I.z) - I.R; if (d < bd) { bd = d; best = I; } }
    return best && bd < 900 ? best : null;
  }
  // a building's use to the chart's pictogram
  const USE_ICON = {
    police: "police", hospital: "hospital", firestation: "fire", bank: "bank", bankhq: "bank", loans: "bank",
    guns: "guns", usedcars: "carlot", bar: "bar", jewelry: "jewelry", pawn: "pawn",
    clothing: "clothing", suits: "clothing", boutiques: "clothing", eyewear: "clothing",
    phones: "electronics", hotel: "hotel", motel: "hotel", cityhall: "cityhall",
  };
  function isleVenues(I) {
    const P = I.terrain && I.terrain.plan; if (!P) return [];
    if (P._mapVenues) return P._mapVenues;
    const out = [];
    for (const l of P.lots || []) {
      const kind = l.use && USE_ICON[l.use]; if (!kind) continue;
      const x = isFinite(l.bx0) ? (l.bx0 + l.bx1) / 2 : l.x, z = isFinite(l.bz0) ? (l.bz0 + l.bz1) / 2 : l.z;
      if (!isFinite(x) || !isFinite(z)) continue;
      out.push({ x: x, z: z, kind: kind, name: l.name || iconSpec(kind).n });
    }
    P._mapVenues = out;
    return out;
  }
  // the small places, as something the painter above can take
  let wildLand = null;
  function islesWildList() {
    const W0 = CBZ.islesWild, L = W0 && W0.places, first = islesList()[0];
    if (!L || !first || !first.terrain || L[0].wx == null) return [];
    if (wildLand && wildLand.at === L[0].wx) return wildLand;
    const sea = isFinite(first.terrain.oceanY) ? first.terrain.oceanY : 0;
    wildLand = L.map(function (p) {
      const r = p.R + 20, ground = function (x, z) { const y = W0.groundAt(x, z); return y == null ? -60 : y; };
      return { id: "wild:" + p.id, x: p.wx, z: p.wz, R: p.R, ext: { x0: p.wx - r, x1: p.wx + r, z0: p.wz - r, z1: p.wz + r }, chart: { groundAt: ground, oceanY: sea } };
    });
    wildLand.at = L[0].wx;
    return wildLand;
  }
  // the ferries' tracks: one path in world meters, stroked through the view
  let ferryPath = null;
  function ferryRoutes() {
    const S = CBZ.islesSea, L = S && S.lines && S.lines();
    if (!L || !L.length) return null;
    if (ferryPath && ferryPath.of === L) return ferryPath.path;
    const path = new Path2D();
    for (const l of L) for (const g of l.legs || []) {
      const q = g.q; path.moveTo(q.x[0], q.z[0]);
      for (let i = 4; i < q.n - 1; i += 4) path.lineTo(q.x[i], q.z[i]);
      path.lineTo(q.x[q.n - 1], q.z[q.n - 1]);
    }
    ferryPath = { of: L, path: path };
    return path;
  }
  let isleArtBudget = 0;
  function drawIsles(p) {
    const L = islesList();
    const here = isleHere();
    const spanM = W / p.sc;
    isleArtBudget = 2;   // at most two islands painted per frame: the chart fills in, never stalls
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    // the ferries' tracks under the land, dashed, as a chart prints them
    const routes = ferryRoutes();
    if (routes) {
      const b = p.bounds, sc = p.sc;
      ctx.save();
      ctx.translate(p.left - b.minX * sc, p.top - b.minZ * sc); ctx.scale(sc, sc);
      ctx.setLineDash([7 / sc, 5 / sc]); ctx.lineWidth = 1.1 / sc; ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(222,232,240,.42)"; ctx.stroke(routes);
      ctx.restore();
    }
    // (the small places have no name on it: a shape on the paper is all there is)
    for (const I of islesWildList()) {
      const e = I.ext, sx0 = p.x(e.x0), sx1 = p.x(e.x1), sy0 = p.z(e.z0), sy1 = p.z(e.z1);
      if (sx1 < 0 || sx0 > W || sy1 < 0 || sy0 > H) continue;
      let art = isleArt.get(I.id);
      if ((!art || art.T !== I.chart) && isleArtBudget > 0) { isleArtBudget--; try { art = isleArtFor(I); } catch (err) { art = null; } }
      if (art) ctx.drawImage(art.cv, sx0, sy0, sx1 - sx0, sy1 - sy0);
    }
    for (const I of L) {
      const e = isleExtent(I);
      const sx0 = p.x(e.x0), sx1 = p.x(e.x1), sy0 = p.z(e.z0), sy1 = p.z(e.z1);
      if (sx1 < 0 || sx0 > W || sy1 < 0 || sy0 > H) continue;
      let art = isleArt.get(I.id);
      if ((!art || art.T !== I.terrain) && isleArtBudget > 0) { isleArtBudget--; try { art = isleArtFor(I); } catch (err) { art = null; } }
      if (art && art.T === I.terrain) ctx.drawImage(art.cv, sx0, sy0, sx1 - sx0, sy1 - sy0);
      else {   // not painted yet: its footprint, so the chart is never empty
        ctx.fillStyle = "rgba(86,122,64,.85)";
        ctx.beginPath(); ctx.arc(p.x(I.x), p.z(I.z), I.R * p.sc, 0, Math.PI * 2); ctx.fill();
      }
    }
    // the island you are on, crisp once its streets are readable
    if (here && spanM < 2600 && here.terrain && here.terrain.plan) {
      const P = here.terrain.plan;
      const rect = function (x0, x1, z0, z1) { ctx.fillRect(p.x(x0), p.z(z0), Math.max(1, (x1 - x0) * p.sc), Math.max(1, (z1 - z0) * p.sc)); };
      ctx.fillStyle = "rgba(204,208,214,.9)";
      for (const s of P.streetRects || []) if (isFinite(s.x0)) rect(s.x0, s.x1, s.z0, s.z1);
      ctx.fillStyle = "rgba(28,32,40,.92)";
      for (const l of P.lots || []) if (isFinite(l.bx0)) rect(l.bx0, l.bx1, l.bz0, l.bz1);
    }
    ctx.restore();
    // names: every island, under its coast
    for (const I of L) {
      const nx = p.x(I.x), ny = p.z(I.z + I.R) + 16;
      if (nx < -100 || nx > W + 100 || ny < -30 || ny > H + 40) continue;
      if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px";
      mapLabel(String(I.name || I.id).toUpperCase(), nx, ny, {
        size: spanM > 6000 ? 12 : 15, weight: 800, force: true,
        fill: I === here ? "rgba(255,224,146,.95)" : "rgba(236,242,250,.9)", haloC: "rgba(4,10,18,.75)",
      });
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    }
    // venues by use: landmarks at island scale, every trade once you are close
    for (const I of L) {
      for (const v of isleVenues(I)) {
        const notable = iconSpec(v.kind).r >= LANDMARK || v.kind === "police" || v.kind === "hotel";
        if (spanM > 3200) continue;
        if (!notable && spanM > 1400) continue;
        const sx = p.x(v.x), sy = p.z(v.z);
        if (sx < -12 || sx > W + 12 || sy < -12 || sy > H + 12) continue;
        drawIcon(ctx, sx, sy, v.kind, { size: notable ? 7 : 6, tier: notable }); stats.icons++;
        pickAdd(sx, sy, 9, v.kind, v.name, I.name, v.x, v.z);
      }
    }
  }

  // ---- COUNTRIES (city/borders.js) ------------------------------------------
  // The land borders are ONE Path2D in world metres per partition version
  // (normal and at-war apart), stroked through the view transform: one
  // stroke a frame at any zoom, crisp, never a magnified baked line. The
  // wash under them is sampled into the ground raster (terrainSampler).
  let borderPaths = null;
  // Gang City's nations (city/polity.js + borders.js). Frontier registers its
  // towns with the same polity runtime, which hands every one of them to the
  // default "Republic of Liberty": that is bookkeeping, not geography it has.
  function lands() { const L = frontier() && CBZ.frontier.lands; return L && L.grid ? L : null; }      // (src/frontier/lands.js)
  function countriesShown() { return !!CBZ.countryList && (!frontier() || !!lands()); }
  function countryPaths() {
    if (!countriesShown() || !CBZ.countryBorders || !CBZ.countryVersion) return null;
    let list;
    try { list = CBZ.countryBorders(true); if (!list.length) list = CBZ.countryBorders(); } catch (e) { return null; }      // (what there is, however old: the new one is on its way)
    let key = CBZ.countryVersion() + ":";
    for (const b of list) key += b.war ? "1" : "0";
    if (borderPaths && borderPaths.key === key) return borderPaths;
    const peace = new Path2D(), war = new Path2D();
    let n = 0;
    for (const b of list) {
      const P2 = b.war ? war : peace;
      for (const pts of b.lines || [b.pts]) {
        if (!pts || pts.length < 4) continue;
        P2.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) P2.lineTo(pts[i], pts[i + 1]);
        n++;
      }
    }
    borderPaths = { key: key, peace: peace, war: war, n: n, hasWar: list.some(function (b) { return b.war; }) };
    return borderPaths;
  }
  // the country you are standing in, named in the chart's corner
  function drawWhereChip() {
    const pos = CBZ.player && CBZ.player.pos;
    if (!pos || !CBZ.countryRecAt || !countriesShown()) return;
    let rec = null;
    const FL = lands();
    if (FL) { const i = FL.at(pos.x, pos.z); rec = i < 0 ? null : { id: FL.id(i), name: FL.name(i) }; }
    else try { rec = CBZ.countryRecAt(pos.x, pos.z); } catch (e) { rec = null; }
    if (!rec) return;
    let col = "#d8d2c2";
    try { const c = (CBZ.countryList(true) || []).find(function (q) { return q.id === rec.id; }); if (c) col = c.color; } catch (e) {}
    const nm = String(rec.name || rec.id);
    ctx.save();
    ctx.font = "800 12px Fredoka, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    const w = ctx.measureText(nm).width + 34, x0 = LAY ? LAY.where.x : 14, y0 = LAY ? LAY.where.y : 14;
    ctx.fillStyle = "rgba(8,14,22,.72)"; rrect(ctx, x0, y0, w, 24, 7); ctx.fill();
    const fl = FL && flagChip(rec.id);
    if (fl) ctx.drawImage(fl, x0 + 8, y0 + 7, 15, 10); else { ctx.fillStyle = col; ctx.fillRect(x0 + 9, y0 + 7, 12, 10); }
    ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 1; ctx.strokeRect(x0 + 8, y0 + 7, fl ? 15 : 13, 10);
    ctx.fillStyle = "#f2ecdc"; ctx.fillText(nm, x0 + 27, y0 + 12.5);
    ctx.restore();
    stats.furniture++;
  }
  function drawCountryBorders(p) {
    const BP = countryPaths(); if (!BP || !BP.n) return;
    const sc = p.sc;
    ctx.save();
    ctx.translate(p.left - p.bounds.minX * sc, p.top - p.bounds.minZ * sc);
    ctx.scale(sc, sc);
    ctx.lineJoin = "round"; ctx.lineCap = "butt";
    const pass = function (path, casingW, w, col, dash) {
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(10,12,16,.5)"; ctx.lineWidth = casingW / sc; ctx.stroke(path);
      ctx.setLineDash([dash[0] / sc, dash[1] / sc]);
      ctx.strokeStyle = col; ctx.lineWidth = w / sc; ctx.stroke(path);
    };
    if (lands()) drawConquests(p);
    pass(BP.peace, 3.6, 1.7, "rgba(246,238,220,.9)", [9, 5]);
    // a border at war: red, heavier, longer dashes (a front line)
    if (BP.hasWar) {
      pass(BP.war, 5, 2.6, "rgba(255,84,70,.95)", [14, 4]);
    }
    ctx.restore();
    ctx.setLineDash([]);
    if (lands()) { drawBorderWalls(p); drawWars(p); drawSightings(p); }

  }
  /* THE POLITICAL MAP IS ALIVE (src/frontier/lands.js, walls.js). What a war has taken is striped in the colour of whoever took it, up to
     the front: a red line with teeth, and they point at the one who is losing. An arrow comes out of the winner's town. A country that
     lies under another flag is striped all over; a puppet has a dotted line of its master's colour just inside its border. */
  const hatches = new Map();
  function hatch(col, sc) {
    let h = hatches.get(col);
    if (!h) {
      const c = document.createElement("canvas"); c.width = c.height = 12; const x = c.getContext("2d");
      x.strokeStyle = col; x.lineWidth = 4.2; x.beginPath(); for (const k of [-12, 0, 12]) { x.moveTo(k - 2, 14); x.lineTo(k + 14, -2); } x.stroke();
      h = ctx.createPattern(c, "repeat"); hatches.set(col, h);
    }
    h.setTransform(new DOMMatrix().scale(1 / sc)); return h;
  }
  let heldPaths = null;
  function drawConquests(p) {             // in world metres, inside drawCountryBorders' transform
    const L = lands(), sc = p.sc;
    if (!heldPaths || heldPaths.key !== L.ver) {
      const G = L.grid, own = function (k) { return G.land[k] ? G.own[k] : 255; }; heldPaths = { key: L.ver, l: [] };
      for (let i = 0; i < L.KESH; i++) {
        const st = L.held(i); if (st !== "occupied" && st !== "puppet") continue;
        const segs = [], P2 = new Path2D();
        for (let k = G.W; k < G.W * (G.H - 1); k++) if (own(k) === i) {
          const a = k % G.W, b = Math.floor(k / G.W);
          if (own(k - 1) !== i) segs.push([a, b, a, b + 1]); if (own(k + 1) !== i) segs.push([a + 1, b, a + 1, b + 1]);
          if (own(k - G.W) !== i) segs.push([a, b, a + 1, b]); if (own(k + G.W) !== i) segs.push([a, b + 1, a + 1, b + 1]);
        }
        for (const t of L.trace(segs, 4)) { t.pts.forEach(function (q, n) { if (n) P2.lineTo(q[0], q[1]); else P2.moveTo(q[0], q[1]); }); if (t.loop) P2.closePath(); }
        heldPaths.l.push({ st: st, path: P2, col: L.color(L.head(i)) });
      }
    }
    for (const h of heldPaths.l) {
      ctx.save();
      if (h.st === "occupied") { ctx.globalAlpha = 0.5; ctx.fillStyle = hatch(h.col, sc); ctx.fill(h.path, "evenodd"); }
      else { ctx.clip(h.path, "evenodd"); ctx.lineCap = "round"; ctx.strokeStyle = h.col; ctx.globalAlpha = 0.45; ctx.lineWidth = 15 / sc; ctx.stroke(h.path); ctx.globalAlpha = 1; ctx.setLineDash([0.1 / sc, 8 / sc]); ctx.strokeStyle = "rgba(20,24,30,.5)"; ctx.lineWidth = 7.4 / sc; ctx.stroke(h.path); ctx.strokeStyle = h.col; ctx.lineWidth = 5.4 / sc; ctx.stroke(h.path); }      // (a wash of his colour inside the line, and beads of it on the line)
      ctx.restore();
    }
  }
  function drawBorderWalls(p) {
    const Wl = CBZ.frontier.walls; if (!Wl) return;
    const near = p.sc > 0.12, w = near ? 4.4 : 3.4, Lw = lands();      // (battlements, on the side of the one it was built against: with bars across it was a railway)
    for (const q of Wl.lines()) {
      if (!q.L.length) continue;
      const path = new Path2D(), teeth = new Path2D(); let last = null, run = 0;
      for (const s of q.L.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; })) {
        path.moveTo(p.x(s[0]), p.z(s[1])); path.lineTo(p.x(s[2]), p.z(s[3]));
      }
      const every = Math.max(1, Math.round(9 / (8 * p.sc)));
      for (let k = 0; k < q.L.length; k += every) { const s = q.L[k], x = p.x(s[0]), y = p.z(s[1]), l = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1, ux = (s[2] - s[0]) / l, uy = (s[3] - s[1]) / l; const m = Lw && Lw.at(s[0] + uy * 40, s[1] - ux * 40) === q.to ? 1 : -1, ex = uy * m * 2.9, ey = -ux * m * 2.9, h2 = 2.2; teeth.moveTo(x + ex - ux * h2, y + ey - uy * h2); teeth.lineTo(x + ex + ux * h2, y + ey + uy * h2); }
      ctx.save(); ctx.lineCap = "butt";
      ctx.strokeStyle = "rgba(18,18,20,.85)"; ctx.lineWidth = w + 2; ctx.stroke(path); ctx.lineWidth = 5.4; ctx.stroke(teeth);
      ctx.strokeStyle = "#d9d2c0"; ctx.lineWidth = w - 1; ctx.stroke(path); ctx.lineWidth = 3.4; ctx.stroke(teeth);
      ctx.restore();
    }
  }
  function drawWars(p) {
    const L = lands(), F = CBZ.frontier;
    for (const w of L.wars()) {
      const col = L.color(L.head(w.a)), red = "#ff4a3a", fx = p.x(w.x), fy = p.z(w.z);
      ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
      for (const z of w.zone) {
        const P2 = new Path2D(), n = z.pts.length;
        z.pts.forEach(function (q, k) { if (k) P2.lineTo(p.x(q[0]), p.z(q[1])); else P2.moveTo(p.x(q[0]), p.z(q[1])); }); P2.closePath();
        ctx.globalAlpha = 0.3; ctx.fillStyle = col; ctx.fill(P2); ctx.globalAlpha = 0.8; ctx.fillStyle = hatch(col, 1); ctx.fill(P2); ctx.globalAlpha = 1;
        // the front, and its teeth: outward, whichever way round the loop goes
        let area = 0; for (let k = 0; k < n; k++) { const a = z.pts[k], b = z.pts[(k + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
        const s = area > 0 ? 1 : -1, line = new Path2D(), T = new Path2D(); let d = 6;
        for (let k = 0; k < n; k++) {
          if (!z.tags[k]) continue;
          const a = z.pts[k], b = z.pts[(k + 1) % n], x = p.x(a[0]), y = p.z(a[1]), u = p.x(b[0]), v = p.z(b[1]), l = Math.hypot(u - x, v - y); if (!l) continue;
          line.moveTo(x, y); line.lineTo(u, v); const tx = (u - x) / l, ty = (v - y) / l;
          for (; d < l; d += 15) { const X = x + tx * d, Y = y + ty * d; T.moveTo(X - tx * 4.5, Y - ty * 4.5); T.lineTo(X + ty * s * 7.5, Y - tx * s * 7.5); T.lineTo(X + tx * 4.5, Y + ty * 4.5); T.closePath(); }
          d -= l;
        }
        ctx.strokeStyle = "rgba(24,8,6,.7)"; ctx.lineWidth = 6; ctx.stroke(line); ctx.lineWidth = 2.5; ctx.stroke(T);
        ctx.strokeStyle = red; ctx.lineWidth = 3.2; ctx.stroke(line); ctx.fillStyle = red; ctx.fill(T);
      }
      if (isFinite(w.x)) {
        // out of the winner's town, along to the front
        const q = F.places[w.a], x0 = p.x(q[1]), y0 = p.z(q[2]), dx = fx - x0, dy = fy - y0, l = Math.hypot(dx, dy);
        if (l > 46) {
          const ux = dx / l, uy = dy / l, bend = Math.min(26, l * 0.12), a0 = Math.min(26, l * 0.22), N2 = 16, at = function (t) { const m = a0 + (l - 14 - a0) * t, o = Math.sin(t * Math.PI) * bend; return [x0 + ux * m - uy * o, y0 + uy * m + ux * o]; };
          const A = [], B = []; for (let k = 0; k <= N2; k++) { const t = k / N2 * 0.86, c = at(t), e = at(t + 0.02), m = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1, nx = -(e[1] - c[1]) / m, ny = (e[0] - c[0]) / m, h = 2 + 5 * t; A.push([c[0] + nx * h, c[1] + ny * h]); B.unshift([c[0] - nx * h, c[1] - ny * h]); if (k === N2) { A.push([c[0] + nx * 13, c[1] + ny * 13], at(1)); B.unshift([c[0] - nx * 13, c[1] - ny * 13]); } }
          ctx.beginPath(); A.concat(B).forEach(function (c, k) { if (k) ctx.lineTo(c[0], c[1]); else ctx.moveTo(c[0], c[1]); }); ctx.closePath();
          ctx.globalAlpha = 0.86; ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = "rgba(255,250,240,.9)"; ctx.lineWidth = 1.6; ctx.stroke();
        }
        // two swords where they are fighting now
        ctx.fillStyle = "#2a1210"; ctx.strokeStyle = red; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(fx, fy, 10, 0, 7); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = "#fff1e6"; ctx.lineWidth = 1.8; ctx.beginPath(); for (const k of [-1, 1]) { ctx.moveTo(fx - 5 * k, fy + 5); ctx.lineTo(fx + 5 * k, fy - 5); ctx.moveTo(fx - 5.4 * k, fy + 1.6); ctx.lineTo(fx - 1.8 * k, fy + 5.2); } ctx.stroke();
        labelBoxes.push({ x0: fx - 12, y0: fy - 12, x1: fx + 12, y1: fy + 12 });
        pickAdd(fx, fy, 12, "hq", L.short(w.a) + " against " + L.short(w.b), w.p > 0.53 ? L.short(w.a) + " is winning" : "Nobody gives way", w.x, w.z);
      }
      ctx.restore();
    }
  }
  /* WHAT HAS BEEN SEEN over there, and what is up there now (src/frontier/recon.js). From far off one sign a country: its bunker, else the
     worst of it, with how many more. Closer each where it stands. Old news is pale. */
  function drawSightings(p) {
    const F = CBZ.frontier, R = F && F.recon; if (!R) return;
    const close = p.sc > 0.16, s = PHONE ? 7 : 8, now = CBZ.dayCount ? CBZ.dayCount() | 0 : 0;
    ctx.save();
    for (let i = 0; i < F.places.length; i++) {
      const L = R.seen(i); if (!L.length) continue;
      const say = function (q) { return q.k === "troops" ? "About " + Math.max(5, Math.round(q.n / 5) * 5) + " soldiers" : q.k === "missiles" ? q.n + (q.n === 1 ? " missile" : " missiles") : iconSpec("r_" + q.k).n; };
      const put = function (q, x, y, n, sub) { ctx.globalAlpha = Math.max(0.5, 1 - (now - q.d) * 0.14); drawIcon(ctx, x, y, "r_" + q.k, { size: s, count: n }); ctx.globalAlpha = 1; labelBoxes.push({ x0: x - s - 2, y0: y - s - 2, x1: x + s + 2, y1: y + s + 2 }); pickAdd(x, y, s + 3, "r_" + q.k, say(q), sub, q.x, q.z); };
      if (close) {
        const at = [];
        if (p.sc < 0.5 && F.bases[i]) {
          // half way: the kinds of it in a neat block over its ground, how many of each
          const by = {}; for (const q of L) { const o = by[q.k]; if (o) o.n++; else by[q.k] = { q: q, n: 1 }; }
          const K = Object.keys(R.NAME).filter(function (k) { return by[k]; }), per = K.length > 4 ? Math.ceil(K.length / 2) : K.length, rows = Math.ceil(K.length / per), cx = p.x(F.bases[i].x), cy = p.z(F.bases[i].z), g = s * 2.3;
          K.forEach(function (k, n) { const r = Math.floor(n / per), m = r === rows - 1 ? K.length - per * r : per; by[k].x = cx + (n % per - (m - 1) / 2) * g; by[k].y = cy + (r - (rows - 1) / 2) * g; at.push(by[k]); });
        } else for (const q of L) {      // (two that would lie on each other: one of them, twice)
          const x = p.x(q.x), y = p.z(q.z), o = at.find(function (e) { return Math.hypot(e.x - x, e.y - y) < s * 1.9; }); if (!o) at.push({ x: x, y: y, q: q, n: 1 }); else if (o.q.k === q.k) o.n++; else { const a = Math.atan2(y - o.y || 1, x - o.x || 1); at.push({ x: o.x + Math.cos(a) * s * 2.1, y: o.y + Math.sin(a) * s * 2.1, q: q, n: 1 }); } }
        for (const o of at) put(o.q, o.x, o.y, o.n, F.lands.short(i) + ", " + R.ago(o.q.d));
      } else {
        const top = L.find(function (q) { return q.k === "bunker"; }) || L.find(function (q) { return q.k === "missiles"; }) || L[0], kinds = new Set(L.map(function (q) { return R.NAME[q.k]; }));
        put(top, p.x(top.x), p.z(top.z), 1, F.lands.short(i) + ": " + Array.from(kinds).join(", ") + ", " + R.ago(top.d));
      }
    }
    ctx.restore();
  }
  // whatever flies with four propellers and is known to him: his own with a line back to where he stands
  function drawDrones(p) {
    const D = CBZ.quad, R = CBZ.frontier && CBZ.frontier.recon, s = PHONE ? 7 : 8; if (!D) return;
    const L = R ? R.live() : D.all.filter(function (q) { return !(q.wait > 0) && !q.downed; }).map(function (q) { return { x: q.pos.x, z: q.pos.z, yaw: q.yaw, kind: q.kind, me: q === D.on, ours: !!q.mine }; });
    if (!L.length) return; ctx.save();
    for (const q of L) {
      const x = p.x(q.x), y = p.z(q.z); if (q.me) { ctx.strokeStyle = "rgba(125,231,255,.5)"; ctx.setLineDash([3, 5]); ctx.lineWidth = 1.4; const P = CBZ.player.pos; ctx.beginPath(); ctx.moveTo(p.x(P.x), p.z(P.z)); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]); }
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI - q.yaw); ctx.fillStyle = q.ours ? "#7de7ff" : "#ff6a5a"; ctx.strokeStyle = "rgba(8,12,18,.85)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, -s - 8); ctx.lineTo(4, -s - 2); ctx.lineTo(-4, -s - 2); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      drawIcon(ctx, x, y, "drone", { size: s - 1, color: q.ours ? "#7de7ff" : "#ff6a5a" }); pickAdd(x, y, s + 2, "drone", q.ours ? q.kind === "scout" ? "Scout drone" : "Strike drone" : "A drone, not ours", "", q.x, q.z);
    }
    ctx.restore();
  }
  // a country's flag, small, painted once (city/flags.js)
  // FULLMAP-DIPLOMACY:BEGIN
  // The atlas is a temporary view of the same survey. Reading a country
  // must neither drop a pin nor move the navigation camera on return.
  let atlas = null, atlasButton, atlasPanel;
  function diplomacy(C) {
    const F = C.frontier, L = F.lands, Q = F.realm, P = C.player.pos;
    const here = L.at(P.x, P.z), citizen = F.travel?.citizen?.() ?? -1;
    const wars = [], allies = [], conquests = [], warrants = [], countries = [];
    const salt = F.saltlands;
    for (let i = 0; i < L.n; i++) {
      const id = L.id(i), v = F.travel?.status?.(i) || {};
      const wanted = v.wanted ?? C.jurisdiction?.wanted(id) ?? 0;
      const place = F.places[i], x = place ? place[1] : salt ? (salt.minX + salt.maxX) / 2 : 3200;
      const z = place ? place[2] : salt ? (salt.minZ + salt.maxZ) / 2 : -475;
      const head = L.head(i), held = L.held(i);
      countries.push({ i, id, name:L.name(i), x, z, head, held, wanted, warrant:v.warrant, apply:v.apply, border:v.border, travel:v.travel, allowed:v.allowed });
      if (wanted) warrants.push(i);
      if (head !== i) conquests.push([head, i]);
      for (let j = 0; j < i && i < Q.N; j++) if (Q.allied(i,j)) allies.push([j,i]);
    }
    for (const w of C.polwar?.allWars?.() || []) {
      const [a,b] = w.sides.map(L.index);
      if (a !== b && countries[a] && countries[b]) wars.push([a,b]);
    }
    return { countries, here, citizen, wars, allies, conquests, warrants };
  }
  function atlasHTML(data, page, name, message) {
    const {countries, here, citizen, wars, allies, conquests, warrants} = data;
    const country = countries[page], label = i => esc(countries[i].name);
    const title = (s, n, cls = "") => '<h3 class="' + cls + '">' + s + (n == null ? '' : '<b>' + n + '</b>') + '</h3>';
    const flag = i => '<canvas width="48" height="32" data-flag="' + i + '" aria-hidden="true"></canvas>';
    const action = (i, text) => '<button type="button" data-page="' + i + '"' + (page === i ? ' aria-current="page"' : '') + '>' + text + '</button>';
    const warning = i => countries[i].wanted ? 'Wanted ' + countries[i].wanted + '★' : countries[i].warrant ? 'Extradition' : '';
    const row = (i, text) => action(i, flag(i) + '<span>' + label(i) + (text ? '<small>' + esc(text) + '</small>' : '') + '</span>' +
      (warning(i) ? '<em>' + warning(i) + '</em>' : '') + '<b aria-hidden="true">›</b>');
    const summary = (k,v,cls="") => '<p class="' + cls + '"><b>' + k + '</b>' + esc(v) + '</p>';
    const pairs = (list, cls) => list.map(([a,b]) =>
      '<div class="atlas-pair ' + cls + '">' + action(a,flag(a)+label(a)) + '<strong>' +
      (cls === 'war' ? 'vs' : cls === 'ally' ? '+' : esc(countries[b].held)) +
      '</strong>' + action(b,flag(b)+label(b)) + '</div>').join('');
    let html = '<nav>' + action("world","World") + action("list","Countries") +
      action(here >= 0 ? here : citizen >= 0 ? citizen : "world",here >= 0 ? "Here" : "Home") + '</nav>';
    if (country) {
      const i = country.i, head = country.head, leader = name(i);
      html += '<h2>' + flag(i) + label(i) + '</h2>';
      if (i === citizen || i === here) html += '<small>' + [i === here && "You are here", i === citizen && "Your citizenship"].filter(Boolean).join("  ·  ") + '</small>';
      if (leader) html += summary("Leader",leader);
      if (head !== i) html += title(({annexed:"Annexed by",occupied:"Occupied by",puppet:"Puppet of"})[country.held] || "Ruled by") + row(head);
      html += title("Travel") + summary("Border", country.border || "Unknown") +
        summary("Entry",country.travel || "Unknown",country.allowed === false ? "war" : "ally") +
        summary("Police",warning(i) || "No local warrant",warning(i) ? "war" : "");
      if (country.apply) html += '<button type="button" class="visa" data-apply="' + i + '">Apply · ' + esc(country.apply) + '</button>';
      if (message) html += '<small role="status">' + esc(message) + '</small>';
      if (typeof country.warrant === "string" && country.warrant) html += summary("Requested by",country.warrant);
      if (country.residency) html += title("Citizenship") + summary("Legal entry days",country.stamps) +
        '<small>' + esc(country.residency) + '</small>' +
        (country.office ? '<button type="button" class="visa" data-office="' + i + '">Route to town hall</button>' : "");
      for (const [s, pairs, cls] of [["At war with",wars,"war"],["Allies",allies,"ally"],["Controls",conquests,""]]) {
        const other = pairs.filter(([a,b]) => a === i || (b === i && pairs !== conquests)).map(([a,b]) => i === a ? b : a);
        html += title(s,other.length,cls) + other.map(j=>row(j,pairs === conquests ? countries[j].held : "")).join("");
      }
    } else if (page === "list") {
      html += title("All countries",countries.length) + '<small>For citizenship, record two legal entries on separate days. At least three days after the first, see the town hall clerk with $250.</small>' + countries.map(c => row(c.i,[c.i === here && "Here",c.i === citizen && "Citizen",c.border,c.travel].filter(Boolean).join(" · "))).join("");
    } else {
      if (countries[citizen]) html += title("Your passport") + row(citizen,"Country of citizenship");
      html += title("Location") + (countries[here] ? row(here,countries[here].travel) : '<small>International waters</small>');
      html += title("Wars",wars.length,"war") + pairs(wars,"war") + title("Alliances",allies.length,"ally") + pairs(allies,"ally") +
        title("Conquests",conquests.length) + pairs(conquests,"held") +
        title("Your warrants",warrants.length,"war") + warrants.map(i=>row(i)).join("");
    }
    return html;
  }
  function atlasRefresh(page) {
    const a = atlas, data = a.data = diplomacy(CBZ), Q = CBZ.frontier.realm;
    if (a.page !== page) a.message = "";
    const country = data.countries[page];
    if (country) {
      country.residency = CBZ.frontier.travel?.residency?.(page);
      country.office = CBZ.frontier.travel?.office?.(page);
      country.stamps = CBZ.game.cityWorld?.passport?.stamps?.[country.id]?.visits || 0;
    }
    const html = atlasHTML(data, page, i => {
      const r = i < Q.N && Q.ruler?.(i);
      return r && (r.you ? "You" : r.name);
    }, a.message);
    const changed = a.page !== page;
    a.page = page;
    if (a.html !== html) {
      a.html = html;
      const top = changed ? 0 : atlasPanel.scrollTop;
      atlasPanel.innerHTML = html;
      for (const c of atlasPanel.querySelectorAll("canvas[data-flag]")) {
        const flag = flagChip(data.countries[+c.dataset.flag].id);
        if (flag) c.getContext("2d").drawImage(flag,0,0); else c.hidden = true;
      }
      atlasPanel.scrollTop = top;
    }
  }
  function atlasMeasure() {
    const r = atlasPanel.getBoundingClientRect(), chart = cv.getBoundingClientRect();
    atlas.left = r.width > W * .6 ? 0 : r.right - chart.left;
    atlas.bottom = atlas.left ? 0 : chart.bottom - r.top;
  }
  function atlasToggle(on, quiet) {
    if (!!atlas === on) return;
    if (on && (!lands() || PICK || patriotContext())) return;
    atlasPanel.hidden = !on;
    atlasButton.setAttribute("aria-expanded", String(on));
    atlasButton.textContent = on ? "Navigation" : "Diplomacy";
    root.classList.toggle("diplomacy-open",on);
    if (on) {
      atlas = {view:{...map.view},t:0};
      atlasRefresh("world"); atlasMeasure(); setCityView(true);
    } else {
      Object.assign(map.view,atlas.view); atlas = null;
    }
    map._sel = map._cursor = null; BASE.on = false; ink.key = "";
    if (!quiet) { measureChrome(); draw(); }
  }
  function atlasInit() {
    const show = !!lands() && !PICK && !patriotContext();
    if (show && !atlasButton) {
      atlasButton = document.createElement("button");
      atlasButton.type = "button"; atlasButton.textContent = "Diplomacy"; atlasButton.id = "fullMapDiplomacy";
      atlasButton.setAttribute("aria-expanded","false"); atlasButton.setAttribute("aria-controls","fullMapCountries");
      root.querySelector(".fullmap-head").insertBefore(atlasButton, closeBtn);
      atlasPanel = document.createElement("section"); atlasPanel.id = "fullMapCountries";
      atlasPanel.setAttribute("aria-label","World diplomacy"); atlasPanel.hidden = true;
      root.querySelector(".fullmap-shell").appendChild(atlasPanel);
      atlasButton.addEventListener("click",()=>atlasToggle(!atlas));
      atlasPanel.addEventListener("click", e => {
        const office=e.target.closest("[data-office]");
        if(office&&atlas&&+office.dataset.office===atlas.page){
          const d=atlas.data.countries[atlas.page]?.office;
          if(d){setWaypoint(d.x,d.z,"Town hall · Citizenship",{exact:true});close(true);}
          return;
        }
        const permit = e.target.closest("[data-apply]");
        if (permit && atlas && +permit.dataset.apply === atlas.page) {
          const result = CBZ.frontier.travel?.apply?.(atlas.page);
          atlas.message = result?.msg || "Application unavailable";
          atlasRefresh(atlas.page); draw(); return;
        }
        const page = e.target.closest("[data-page]")?.dataset.page;
        if (!atlas || !page) return;
        atlasRefresh(Number.isInteger(+page) ? +page : page); setCityView(true); draw();
      });
    }
    if (atlasButton) atlasButton.hidden = !show;
  }
  function drawAtlas(p) {
    const {countries,wars,allies,conquests} = atlas.data;
    const points = countries.map(c => ({x:p.x(c.x), y:p.z(c.z)}));
    const picked = countries[atlas.page];
    ctx.save(); ctx.lineCap = "round";
    for (const [pairs,col,dash] of [[allies,"#7bffde",[5,5]],[conquests,"#ffdc79",[2,4]],[wars,"#ff7168",[]]]) {
      for (const [i,j] of pairs) {
        if (picked && i !== picked.i && j !== picked.i) continue;
        const a = points[i], b = points[j];
        ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y);
        ctx.setLineDash([]); ctx.strokeStyle = "#081322aa"; ctx.lineWidth = 4.5; ctx.stroke();
        ctx.setLineDash(dash); ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    for (const c of countries) {
      const {x,y} = points[c.i], fl = flagChip(c.id), r = W < 650 ? 7 : 10;
      if (x < -20 || x > W+20 || y < -20 || y > H+20) continue;
      if (picked === c) { ctx.beginPath(); ctx.arc(x,y,r+7,0,2*Math.PI); ctx.lineWidth=3; ctx.strokeStyle="#fff"; ctx.stroke(); }
      ctx.fillStyle = "#081524"; ctx.fillRect(x-r-2,y-r*.67-2,r*2+4,r*1.34+4);
      if (fl) ctx.drawImage(fl,x-r,y-r*.67,2*r,r*1.34);
      if (c.wanted || c.warrant) {
        ctx.fillStyle="#ffce54"; ctx.strokeStyle="#190e09"; ctx.lineWidth=3; ctx.font="bold 14px system-ui";
        ctx.strokeText("★",x+r-3,y-r+4); ctx.fillText("★",x+r-3,y-r+4);
      }
      labelBoxes.push({x0:x-r-3,y0:y-r-4,x1:x+r+5,y1:y+r+4});
    }
    ctx.restore();
    drawLandNames(p);
  }
  // FULLMAP-DIPLOMACY:END

  const chips = new Map();
  function flagChip(id) {
    const B = CBZ.flags; if (!B || !B.paint || !B.designFor) return null;
    const over = B.resolveId ? B.resolveId(id) : id, d = B.designFor(over || id), key = id + ":" + over + ":" + JSON.stringify(d.colors) + d.layout;
    let c = chips.get(id);
    if (!c || c._key !== key) { c = document.createElement("canvas"); c.width = 48; c.height = 32; c._key = key; try { B.paint(c.getContext("2d"), d, 48, 32, { grain: false }); } catch (e) { return null; } chips.set(id, c); }
    return c;
  }
  /* FRONTIER'S COUNTRIES, lettered in their own ground: as large as the ground allows, in one line or up to three, where no
     town, road sign or control is. Where a country is too small for its name the town's own name and flag say it already. */
  const nameAt = { key: "", spots: null, at: [] };
  function drawLandNames(p) {
    const L = lands(); if (!L) return;
    const sc = p.sc, fade = Math.max(0, Math.min(1, (W / sc - 1000) / 900)); if (fade < 0.05) return;
    if (nameAt.key !== L.ver && !namesAhead(L, 3)) return;      // (a sixth of a second of looking for room: three milliseconds of it a picture, then they stand there)
    const prevA = ctx.globalAlpha;
    for (let i = 0; i < L.n; i++) {
      const w = L.name(i).toUpperCase().split(" "), forms = [[w.join(" ")]];
      if (w.length > 1) {   // two lines, three: broken where they come out most equal
        let b = null, bd = 1e9;
        for (let k = 1; k < w.length; k++) { const f = [w.slice(0, k).join(" "), w.slice(k).join(" ")], d = Math.max(f[0].length, f[1].length); if (d < bd) { bd = d; b = f; } }
        forms.push(b); if (w.length > 2) forms.push([w.slice(0, w.length - 2).join(" "), w[w.length - 2], w[w.length - 1]]);
      }
      ctx.font = "800 10px Fredoka, sans-serif";
      const wide = forms.map(function (f) { return Math.max.apply(null, f.map(function (t) { return ctx.measureText(t).width + t.length * 1.6; })); });
      const fit = function (q, k) { return Math.min(PHONE ? 15 : 22, 10 * q[2] * 1.7 * sc / wide[k], q[3] * 1.7 * sc / (forms[k].length * 1.2)); };
      const box = function (q, k, s) { const hw = wide[k] * s / 20 + 3, hh = forms[k].length * s * 0.6 + 2, x = p.x(q[0]), y = p.z(q[1]); return [x - hw, y - hh, x + hw, y + hh]; };
      const sub = i < L.KESH && /puppet|occupied/.test(L.held(i));      // (and the line under it needs its room as well)
      const free = function (b) { return inChart(b[0], b[1], 0) && inChart(b[2], b[3], 0) && !boxHit(labelBoxes, b[0], b[1], b[2], b[3]) && !chromeHit(b[0], b[1], b[2], b[3]); };
      let best = nameAt.at[i];
      if (best && (best.sc !== sc || !free(box(best.q, best.k, best.s)))) best = null;
      if (!best) for (const q of nameAt.spots[i]) for (let k = 0; k < forms.length; k++) {
        const s0 = fit(q, k); if (s0 < 9.5 || best && s0 <= best.s * 1.04) continue;
        const bx = box(q, k, s0); if (sub) bx[3] += Math.max(9, s0 * 0.56) * 1.4; if (free(bx)) best = { q: q, k: k, s: s0, sc: sc };
      }
      nameAt.at[i] = best;
      if (!best) {
        // (no room for its name, which its town says; whose it is has to be said all the same)
        const st = i < L.KESH ? L.held(i) : ""; if (st !== "puppet" && st !== "occupied") continue;
        const t = (st === "puppet" ? "puppet of " : "held by ") + L.short(L.head(i)); ctx.font = "700 10px Fredoka, sans-serif"; const hw = ctx.measureText(t).width / 2 + 3;
        for (const q of nameAt.spots[i]) { const x = p.x(q[0]), y = p.z(q[1]); if (!free([x - hw, y - 8, x + hw, y + 8])) continue; ctx.globalAlpha = prevA * fade; mapLabel(t, x, y + 3, { size: 10, weight: 700, fill: "rgba(255,240,214,.95)", haloC: "rgba(28,34,44,.6)", halo: 3, boxes: [], force: true }); labelBoxes.push({ x0: x - hw, y0: y - 8, x1: x + hw, y1: y + 8 }); break; }
        continue;
      }
      const f = forms[best.k], s0 = best.s, x = p.x(best.q[0]), y = p.z(best.q[1]);
      ctx.globalAlpha = prevA * fade;
      if ("letterSpacing" in ctx) ctx.letterSpacing = (s0 * 0.16).toFixed(1) + "px";
      for (let n = 0; n < f.length; n++) mapLabel(f[n], x, y + (n - (f.length - 1) / 2) * s0 * 1.2 + s0 * 0.36, { size: s0, weight: 800, fill: "rgba(255,252,242,.96)", haloC: "rgba(28,34,44,.55)", haloW: 3, boxes: [], force: true });
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      const b = box(best.q, best.k, s0), st = i < L.KESH ? L.held(i) : "";
      if (st === "puppet" || st === "occupied") { const s1 = Math.max(9, s0 * 0.56); mapLabel((st === "puppet" ? "puppet of " : "held by ") + L.short(L.head(i)), x, b[3] + s1 * 0.8, { size: s1, weight: 700, fill: "rgba(255,240,214,.95)", haloC: "rgba(28,34,44,.6)", halo: 3, boxes: [], force: true }); b[3] += s1 * 1.3; }
      labelBoxes.push({ x0: b[0], y0: b[1], x1: b[2], y1: b[3] });
    }
    ctx.globalAlpha = prevA;
  }
  // country names, lettered across the land at country scale: biggest on the
  // world view, gone by the time you are reading streets
  function drawCountryNames(p) {
    if (!countriesShown() || frontier()) return;
    const spanM = W / p.sc;   // metres across the chart
    const fade = Math.max(0, Math.min(1, (spanM - 1400) / 1600));
    if (fade <= 0.02) return;
    let list;
    try { list = CBZ.countryList(true); if (!list.length) list = CBZ.countryList(); } catch (e) { return; }
    const own = [];
    const prevA = ctx.globalAlpha;
    for (const c of list) {
      const L = c.label; if (!L) continue;
      const nx = p.x(L.x), ny = p.z(L.z);
      const name = String(c.name || c.id).toUpperCase();
      const wpx = Math.min(L.w, (L.extent.maxX - L.extent.minX)) * p.sc;
      if (wpx < 70) continue;
      if (nx < -wpx || nx > W + wpx || ny < -40 || ny > H + 40) continue;
      const size = Math.max(13, Math.min(34, wpx / Math.max(7, name.length * 1.05)));
      const foe = c.atWar === true;
      ctx.globalAlpha = prevA * fade;
      if ("letterSpacing" in ctx) ctx.letterSpacing = (size * 0.32).toFixed(1) + "px";
      mapLabel(name, nx, ny, {
        size: size, weight: 800,
        fill: c.home ? "rgba(255,224,146,.92)" : foe ? "rgba(255,150,132,.9)" : "rgba(244,238,224,.8)",
        haloC: "rgba(8,10,14,.6)", haloW: 3.4,
        // (no "Your country" / "At war" captions: owner, "YOUR COUNTRY text is
        // so dumb". Home is the gold name, an enemy the red one, the front the red border.)
        boxes: own, force: true,
      });
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    }
    ctx.globalAlpha = prevA;
  }

  // ============================================================
  //  THE MAP ICON VOCABULARY — `CBZ.mapIcon`
  //
  //  ONE table for "what does this place look like on a chart". It used to be
  //  POI_KINDS: a kind→colour map and nothing else, so every marker on both the
  //  full map and the corner radar was the SAME diamond and colour was the only
  //  thing telling a bank from a hospital — which is exactly why the old map had
  //  to print a name on every one of them.
  //
  //  Each row is {c: badge colour, r: RANK, n: human name, g: glyph, poi: it is
  //  a shop kind}. RANK does three jobs at once and is the reason no second
  //  table is needed: it is the zoom tier (>= LANDMARK is drawn at every city
  //  zoom, below it only once you zoom in), it is the declutter arbitration
  //  (when two icons collide the higher rank survives), and it is the label
  //  priority. Adding a trade is a ROW — never a second placer, never a second
  //  palette, and never a special case in a consumer.
  //
  //  Glyphs are authored on a 20×20 box centred on the origin and drawn in one
  //  ink colour over the badge, so they stay legible down to ~10 px (the radar)
  //  and up to ~22 px (a landmark on the full map). No image assets, no fonts —
  //  these are canvas primitives, which is what this map already draws with.
  // ============================================================
  const ICON_INK = "#0d1319";
  function rrect(g, x, y, w, h, r) {          // rounded rect with an arcTo fallback
    r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    if (g.roundRect) { g.beginPath(); g.roundRect(x, y, w, h, r); return; }
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function poly(g, pts, fill) {            // pts = [x0,y0,x1,y1,…]
    g.beginPath(); g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath(); if (fill !== false) g.fill(); else g.stroke();
  }
  function bars(g, list) {                 // list = [[x,y,w,h],…] filled rects
    for (let i = 0; i < list.length; i++) g.fillRect(list[i][0], list[i][1], list[i][2], list[i][3]);
  }
  function strokes(g, segs) {              // segs = [[x0,y0,x1,y1],…]
    g.beginPath();
    for (let i = 0; i < segs.length; i++) { g.moveTo(segs[i][0], segs[i][1]); g.lineTo(segs[i][2], segs[i][3]); }
    g.stroke();
  }
  function disc(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill === false) g.stroke(); else g.fill(); }

  // GLYPH CRAFT RULES this set is authored to (they are why it reads at 16px):
  //  • SILHOUETTE OVER DETAIL — every glyph must survive being filled solid;
  //    interior detail under ~2 authoring units is sub-pixel on the radar and
  //    is not drawn at all.
  //  • ONE IDEA PER GLYPH — a single referent, no compound scenes.
  //  • NEVER COLOUR ALONE — no two kinds share a silhouette. That rule is what
  //    forced `town` off the plain house (home has it), `crest` off the diamond
  //    (jewelry has it) and `racepark` off the chequered flag (raceway has it).
  //  • CONSISTENT OPTICAL WEIGHT — a glyph is roughly 35-55% ink, so no icon
  //    reads as louder than its neighbour purely by mass.
  //  • OPTICALLY CENTRED on the 20×20 box, not mathematically centred.
  const GLYPH = {
    house: function (g) { poly(g, [-7.5, -0.5, 0, -7.5, 7.5, -0.5]); bars(g, [[-5.2, -0.5, 10.4, 7.6]]); },
    houseOpen: function (g) { poly(g, [-7.5, -0.5, 0, -7.5, 7.5, -0.5], false); g.strokeRect(-5.2, -0.5, 10.4, 7.6); },
    // a SETTLEMENT is more than one roof — that is the whole difference from
    // "home", and it survives at 10px where a colour swap does not
    town: function (g) { poly(g, [-9, 1.4, -4.4, -3.6, 0.2, 1.4]); bars(g, [[-7.6, 1.4, 6.4, 6.6]]); poly(g, [0.6, 0.4, 4.8, -5.4, 9, 0.4]); bars(g, [[2, 0.4, 5.6, 7.6]]); },
    // a PENNANT: territory claimed. Distinct from the chequered flag (a race)
    // and from the diamond (a gem).
    pennant: function (g) { strokes(g, [[-5.6, -8.4, -5.6, 8.4]]); poly(g, [-5.6, -8, 7.6, -3.6, -5.6, 0.8]); },
    // a HORSESHOE, open end down, and a HOUND at full stretch
    shoe: function (g) { g.lineWidth = 4.6; g.beginPath(); g.arc(0, -0.8, 5.4, Math.PI * 0.86, Math.PI * 2.14); g.stroke(); strokes(g, [[-4.9, 1.2, -3.9, 7.4], [4.9, 1.2, 3.9, 7.4]]); },
    hound: function (g) { poly(g, [-9, -1.6, -4.6, -3.4, 1.6, -3, 4.8, -6.2, 9.2, -4.4, 5.6, -2.4, 4.6, 0.6, 9, 4.2, 7.6, 5.4, 2.4, 1.8, -2, 0.8, -4.2, 2.4, -8.6, 5.4, -9.4, 4, -6, 0.6, -5.4, -1.2]); },
    wheel: function (g) { g.lineWidth = 2.9; disc(g, 0, 0, 7.2, false); strokes(g, [[-7.2, 0, 7.2, 0], [0, 0, 0, 7.2]]); disc(g, 0, 0, 2.1); },
    gun: function (g) { poly(g, [-8, -4.2, 6.4, -4.2, 6.4, -0.6, 1.2, -0.6, -0.8, 6.4, -4.8, 6.4, -3.6, -0.6, -8, -0.6]); },
    gem: function (g) { poly(g, [0, -6.6, 7.4, -1.4, 0, 7.4, -7.4, -1.4]); g.strokeStyle = "rgba(255,255,255,.5)"; strokes(g, [[-7.4, -1.4, 7.4, -1.4], [-3.5, -1.4, 0, -6.6], [3.5, -1.4, 0, -6.6]]); },
    balls: function (g) { disc(g, 0, -4.4, 2.9); disc(g, -5, 2.6, 2.9); disc(g, 5, 2.6, 2.9); },
    pump: function (g) { bars(g, [[-7.4, -7, 8.6, 14]]); g.fillStyle = "rgba(255,255,255,.62)"; bars(g, [[-5.4, -5, 4.6, 4]]); g.fillStyle = ICON_INK; strokes(g, [[1.6, -2.6, 6.4, -2.6], [6.4, -2.6, 6.4, 3.4]]); },
    shirt: function (g) { poly(g, [-7.4, -4.4, -3, -7, 3, -7, 7.4, -4.4, 5, -0.6, 3.8, -1.6, 3.8, 7, -3.8, 7, -3.8, -1.6, -5, -0.6]); },
    pill: function (g) { g.save(); g.rotate(-0.72); rrect(g, -8, -4, 16, 8, 4); g.fill(); g.strokeStyle = "rgba(255,255,255,.6)"; strokes(g, [[0, -4, 0, 4]]); g.restore(); },
    cutlery: function (g) { g.lineWidth = 2.6; strokes(g, [[-6.8, -7.4, -6.8, -3], [-2.8, -7.4, -2.8, -3], [-4.8, -3, -4.8, 7.4]]); bars(g, [[-7.4, -3.8, 5.2, 2.2]]); poly(g, [6.4, -7.4, 6.4, 7.4, 3.4, 7.4, 3.4, -3.6]); },
    glass: function (g) { poly(g, [-7, -6.4, 7, -6.4, 0, 1.2]); strokes(g, [[0, 1.2, 0, 6], [-4.2, 6.4, 4.2, 6.4]]); },
    bank: function (g) { poly(g, [-8, -2.2, 0, -7.4, 8, -2.2]); bars(g, [[-5.4, -0.6, 2.1, 5.4], [-1.05, -0.6, 2.1, 5.4], [3.3, -0.6, 2.1, 5.4], [-8, 5.6, 16, 2.4]]); },
    hammer: function (g) { g.save(); g.lineWidth = 2.9; strokes(g, [[-6, 7, 1.4, -0.4]]); g.restore(); poly(g, [-1.2, -2.2, 2.8, -6.4, 7.2, -2.2, 3.2, 2]); },
    dumbbell: function (g) { bars(g, [[-8.2, -4.4, 3, 8.8], [5.2, -4.4, 3, 8.8], [-5.6, -1.6, 11.2, 3.2]]); },
    shield: function (g) { poly(g, [0, -7.4, 7, -4.4, 7, 0.6, 3.6, 5.4, 0, 7.6, -3.6, 5.4, -7, 0.6, -7, -4.4]); },
    cross: function (g) { bars(g, [[-2.6, -7.4, 5.2, 14.8], [-7.4, -2.6, 14.8, 5.2]]); },
    flame: function (g) { g.beginPath(); g.moveTo(0, -8); g.quadraticCurveTo(7.4, -1, 5.4, 3.6); g.quadraticCurveTo(3.6, 7.8, 0, 7.8); g.quadraticCurveTo(-3.6, 7.8, -5.4, 3.6); g.quadraticCurveTo(-6.4, -0.6, -2.2, -3.4); g.quadraticCurveTo(-1.4, 0.4, 0.6, 1.2); g.quadraticCurveTo(1.6, -4, 0, -8); g.closePath(); g.fill(); },
    bed: function (g) { bars(g, [[-8, -6, 2.6, 13], [-8, 1.4, 16, 3.6], [5.4, 1.4, 2.6, 5.6], [-4.4, -2.6, 5, 3.2], [1.6, -2, 6.4, 3.2]]); },
    pole: function (g) { rrect(g, -3.6, -8, 7.2, 16, 2.6); g.fill(); g.save(); g.clip(); g.strokeStyle = "rgba(255,255,255,.72)"; g.lineWidth = 2.4; strokes(g, [[-8, 2, 8, -6], [-8, 7, 8, -1], [-8, 12, 8, 4]]); g.restore(); },
    bolt: function (g) { poly(g, [1.6, -8, -5.4, 1.2, -0.6, 1.2, -1.6, 8, 5.4, -1.6, 0.6, -1.6]); },
    car: function (g) { poly(g, [-8, 2, -5.6, -1.4, -2.6, -4.4, 2.6, -4.4, 5.6, -1.4, 8, 2, 8, 4, -8, 4]); disc(g, -4.4, 4.6, 2); disc(g, 4.4, 4.6, 2); },
    wrench: function (g) { g.save(); g.rotate(-0.62); g.lineWidth = 3.2; g.beginPath(); g.arc(0, -4.6, 4.2, Math.PI * 0.62, Math.PI * 2.38); g.stroke(); g.restore(); g.save(); g.rotate(-0.62); bars(g, [[-1.7, -3.4, 3.4, 11]]); g.restore(); },
    chip: function (g) { disc(g, 0, 0, 7.4); g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 2.6; strokes(g, [[0, -7.4, 0, -4.6], [0, 4.6, 0, 7.4], [-7.4, 0, -4.6, 0], [4.6, 0, 7.4, 0]]); g.strokeStyle = ICON_INK; disc(g, 0, 0, 3.2, false); },
    flag: function (g) { strokes(g, [[-5.4, -8.4, -5.4, 8.4]]); bars(g, [[-5.4, -8.4, 4, 3.4], [-1.4, -5, 4, 3.4], [-1.4, -8.4, 4, 3.4]]); g.fillStyle = "rgba(255,255,255,.85)"; bars(g, [[-1.4, -8.4, 4, 3.4], [-5.4, -5, 4, 3.4]]); },
    stadium: function (g) { g.save(); g.scale(1, 0.62); g.lineWidth = 4.4; disc(g, 0, 0, 7.6, false); g.restore(); bars(g, [[-1.2, -2, 2.4, 4]]); },
    splat: function (g) { disc(g, 0, 0, 4.6); disc(g, 5.6, -4, 1.9); disc(g, -5.2, 3.4, 1.7); disc(g, 4.2, 5, 1.5); disc(g, -4.6, -4.6, 1.4); },
    bus: function (g) { rrect(g, -7.4, -7, 14.8, 11.6, 2.4); g.fill(); g.fillStyle = "rgba(255,255,255,.72)"; bars(g, [[-5.2, -4.8, 10.4, 4.6]]); g.fillStyle = ICON_INK; disc(g, -4.2, 5.4, 2.1); disc(g, 4.2, 5.4, 2.1); },
    civic: function (g) { g.beginPath(); g.arc(0, -1.4, 4.4, Math.PI, 0); g.closePath(); g.fill(); strokes(g, [[0, -5.8, 0, -9.4]]); poly(g, [0, -9.4, 4.6, -7.8, 0, -6.2]); bars(g, [[-8, 5.4, 16, 2.6], [-6.4, -1.4, 2, 6.4], [-1, -1.4, 2, 6.4], [4.4, -1.4, 2, 6.4]]); },
    plane: function (g) { poly(g, [0, -9, 1.7, -2.8, 8.4, 1.4, 8.4, 3.4, 1.7, 1.8, 1.7, 5.4, 4.2, 7.6, 4.2, 8.6, 0, 7.4, -4.2, 8.6, -4.2, 7.6, -1.7, 5.4, -1.7, 1.8, -8.4, 3.4, -8.4, 1.4, -1.7, -2.8]); },
    lift: function (g) { poly(g, [0, -6.4, 6, 1.4, -6, 1.4]); bars(g, [[-6, 3.6, 12, 2.6]]); },
    // what a drone has found (src/frontier/recon.js), and the drone
    earth: function (g) { g.beginPath(); g.moveTo(-9, 6.4); g.quadraticCurveTo(-5.6, -6.6, 0, -6.6); g.quadraticCurveTo(5.6, -6.6, 9, 6.4); g.closePath(); g.fill(); g.fillStyle = "rgba(255,255,255,.88)"; bars(g, [[-2.9, -0.6, 5.8, 7]]); },
    rocket: function (g) { g.save(); g.rotate(0.7); poly(g, [0, -9.4, 2.4, -5, 2.4, 4.4, 5, 8, -5, 8, -2.4, 4.4, -2.4, -5]); g.restore(); },
    tank: function (g) { rrect(g, -8.6, 0.6, 17.2, 6.4, 3); g.fill(); bars(g, [[-4.2, -4.4, 8, 4.4], [2, -3.4, 7.4, 1.8]]); },
    crate: function (g) { bars(g, [[-7, -5, 14, 11]]); g.strokeStyle = "rgba(255,255,255,.8)"; strokes(g, [[-7, 0.4, 7, 0.4], [0, -5, 0, 6]]); },
    dish: function (g) { g.beginPath(); g.arc(0.6, -2.4, 6.6, 0.4, 2.75); g.closePath(); g.fill(); strokes(g, [[0.6, -2.4, 4.6, -7], [-1, 3, -1, 8], [-5, 8, 3, 8]]); },
    men: function (g) { for (const x of [-5.2, 0, 5.2]) { disc(g, x, x ? -3 : -4.6, 2.3); poly(g, [x - 2.6, 6.6, x - 2.2, x ? 0.2 : -1.4, x + 2.2, x ? 0.2 : -1.4, x + 2.6, 6.6]); } },
    quad: function (g) { g.lineWidth = 2.2; strokes(g, [[-5.6, -5.6, 5.6, 5.6], [-5.6, 5.6, 5.6, -5.6]]); for (const x of [-5.6, 5.6]) for (const y of [-5.6, 5.6]) { g.lineWidth = 1.7; disc(g, x, y, 3, false); } bars(g, [[-2.2, -3, 4.4, 6]]); },
    ladder: function (g) { g.lineWidth = 2.8; strokes(g, [[-5, -8, -5, 8], [5, -8, 5, 8], [-5, -4, 5, -4], [-5, 1, 5, 1], [-5, 6, 5, 6]]); },
    coin: function (g) { disc(g, 0, 0, 7); g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2; g.beginPath(); g.moveTo(3.2, -3.4); g.arc(0, -2.2, 3.2, -0.35, Math.PI * 1.05); g.arc(0, 2.2, 3.2, Math.PI * 1.9, Math.PI * 0.68, true); g.stroke(); strokes(g, [[0, -6.4, 0, 6.4]]); },
    eye: function (g) { g.beginPath(); g.moveTo(-8, 0); g.quadraticCurveTo(0, -7.4, 8, 0); g.quadraticCurveTo(0, 7.4, -8, 0); g.closePath(); g.fill(); g.fillStyle = "rgba(255,255,255,.9)"; disc(g, 0, 0, 3); g.fillStyle = ICON_INK; disc(g, 0, 0, 1.4); },
    barrier: function (g) { bars(g, [[-8.4, -3.2, 16.8, 6.4]]); g.save(); rrect(g, -8.4, -3.2, 16.8, 6.4, 0.6); g.clip(); g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2.6; strokes(g, [[-10, 4, -3, -4], [-4, 4, 3, -4], [2, 4, 9, -4], [8, 4, 15, -4]]); g.restore(); },
    rotor: function (g) { g.lineWidth = 2.4; strokes(g, [[-8.4, -3, 8.4, 3], [-8.4, 3, 8.4, -3]]); disc(g, 0, 0, 2.6); },
    hatch: function (g) { g.strokeRect(-6.4, -6.4, 12.8, 12.8); strokes(g, [[-6.4, -2.2, 6.4, -2.2], [-6.4, 2.2, 6.4, 2.2]]); },
    exit: function (g) { strokes(g, [[-7.4, -6.6, -7.4, 6.6], [-7.4, -6.6, 0, -6.6], [-7.4, 6.6, 0, 6.6]]); g.lineWidth = 2.6; strokes(g, [[-1.4, 0, 6.6, 0]]); poly(g, [8.4, 0, 3.6, -3.6, 3.6, 3.6]); },
    pin: function (g) { disc(g, 0, -1.4, 4.4, false); strokes(g, [[0, 3, 0, 8]]); },
    // FRONTIER'S SURVEY: a board on a post is land for sale; a fenced plot is
    // land you hold; a key is a house you can buy; a crenellated keep is a fort.
    sign: function (g) { bars(g, [[-1.3, -1.6, 2.6, 9.6]]); rrect(g, -8, -8.4, 16, 8, 1.6); g.fill(); },
    fence: function (g) { bars(g, [[-7.6, -6, 2.8, 13], [-1.4, -6, 2.8, 13], [4.8, -6, 2.8, 13], [-8, -3, 16, 2.2], [-8, 2.4, 16, 2.2]]); },
    key: function (g) { g.lineWidth = 2.8; disc(g, -3.8, -3.4, 3.6, false); strokes(g, [[-1.2, -0.8, 6.6, 7], [3.4, 3.8, 1.2, 6], [5.6, 6, 3.4, 8.2]]); },
    turret: function (g) { bars(g, [[-7, -7.4, 3.2, 3.2], [-1.6, -7.4, 3.2, 3.2], [3.8, -7.4, 3.2, 3.2], [-7, -4.6, 14, 12.4]]); g.fillStyle = "rgba(255,255,255,.7)"; bars(g, [[-1.8, 2.4, 3.6, 5.4]]); },
  };

  // kind → {c colour, r rank, n name, g glyph, poi: is a shop trade}
  const LANDMARK = 60;   // rank at or above this is drawn at every city zoom
  const MAP_ICONS = {
    // --- your own things (never decluttered away) ---
    home:      { c: "#39ff88", r: 100, n: "Home",              g: GLYPH.house },
    waypoint:  { c: "#7de7ff", r: 99,  n: "Waypoint",          g: GLYPH.pin },
    mission:   { c: "#7ed957", r: 97,  n: "Job",               g: GLYPH.flag },
    // --- live world state ---
    chopper:   { c: "#ff5040", r: 95,  n: "Police helicopter", g: GLYPH.rotor },
    sealed:    { c: "#ff5a4c", r: 93,  n: "Bridge",            g: GLYPH.barrier },
    r_bunker:  { c: "#ff7a5c", r: 60,  n: "Bunker",            g: GLYPH.earth },
    r_missiles:{ c: "#ff7a5c", r: 60,  n: "Missiles",          g: GLYPH.rocket },
    r_planes:  { c: "#ff7a5c", r: 60,  n: "Aircraft",          g: GLYPH.plane },
    r_armour:  { c: "#ff7a5c", r: 60,  n: "Armour",            g: GLYPH.tank },
    r_ammo:    { c: "#ff7a5c", r: 60,  n: "Ammunition",        g: GLYPH.crate },
    r_guns:    { c: "#ff7a5c", r: 60,  n: "Anti-aircraft gun", g: GLYPH.gun },
    r_radar:   { c: "#ff7a5c", r: 60,  n: "Radar",             g: GLYPH.dish },
    r_troops:  { c: "#ff7a5c", r: 60,  n: "Soldiers",          g: GLYPH.men },
    drone:     { c: "#7de7ff", r: 96,  n: "Drone",             g: GLYPH.quad },
    seen:      { c: "#ff6a5a", r: 91,  n: "Last known position", g: GLYPH.eye },
    town:      { c: "#e6c069", r: 88,  n: "Settlement",        g: GLYPH.town },
    lot:       { c: "#f0b44c", r: 86,  n: "Land for sale",     g: GLYPH.sign },
    land:      { c: "#39ff88", r: 98,  n: "Your land",         g: GLYPH.fence },
    estate:    { c: "#c9b89a", r: 58,  n: "House for sale",    g: GLYPH.key },
    fort:      { c: "#9aa77a", r: 84,  n: "Fort",              g: GLYPH.turret },
    hq:        { c: "#d0d6e2", r: 80,  n: "Crew HQ",           g: GLYPH.pennant },
    // --- landmarks (rank >= LANDMARK): the fit-zoom tier ---
    hospital:  { c: "#ff5b6b", r: 82, n: "Hospital",           g: GLYPH.cross,    poi: 1 },
    casino:    { c: "#c9a227", r: 78, n: "Casino",             g: GLYPH.chip,     poi: 1 },
    bank:      { c: "#5b8bff", r: 76, n: "Bank",               g: GLYPH.bank,     poi: 1 },
    guns:      { c: "#8ed24a", r: 74, n: "Gun Store",          g: GLYPH.gun,      poi: 1 },
    cityhall:  { c: "#d8dde8", r: 72, n: "City Hall",          g: GLYPH.civic,    poi: 1 },
    transit:   { c: "#39c0d0", r: 70, n: "Transit",            g: GLYPH.bus,      poi: 1 },
    airfield:  { c: "#8a93a3", r: 68, n: "Airfield",           g: GLYPH.plane,    poi: 1 },
    arena:     { c: "#d94f45", r: 66, n: "Arena",              g: GLYPH.stadium,  poi: 1 },
    raceway:   { c: "#2f6fed", r: 66, n: "Raceway",            g: GLYPH.flag,     poi: 1 },
    racepark:  { c: "#c9a24c", r: 66, n: "Horse Racing",       g: GLYPH.shoe,     poi: 1 },
    dogtrack:  { c: "#d0793c", r: 65, n: "Dog Racing",         g: GLYPH.hound,    poi: 1 },
    funfair:   { c: "#b98a5a", r: 64, n: "Funfair",            g: GLYPH.wheel,    poi: 1 },
    carlot:    { c: "#e88a3c", r: 62, n: "Car Dealer",         g: GLYPH.car,      poi: 1 },
    chop:      { c: "#d0a23c", r: 61, n: "Chop Shop",          g: GLYPH.wrench,   poi: 1 },
    realtor:   { c: "#4fd0a0", r: 60, n: "Realtor",            g: GLYPH.houseOpen, poi: 1 },
    security:  { c: "#9aa6c2", r: 60, n: "Security",           g: GLYPH.shield,   poi: 1 },
    police:    { c: "#4a86e8", r: 80, n: "Police",             g: GLYPH.shield,   poi: 1 },
    fire:      { c: "#ff7a3d", r: 79, n: "Fire Station",       g: GLYPH.flame,    poi: 1 },
    firestation: { c: "#ff7a3d", r: 79, n: "Fire Station",     g: GLYPH.flame,    poi: 1 },
    // the public buildings round the Civic Square
    courthouse: { c: "#d8c98a", r: 64, n: "Courthouse",        g: GLYPH.civic,    poi: 1 },
    federal:   { c: "#8fb6e8", r: 62, n: "Federal Building",   g: GLYPH.civic,    poi: 1 },
    cityannex: { c: "#d8dde8", r: 60, n: "City Hall Annex",    g: GLYPH.civic,    poi: 1 },
    library:   { c: "#e0b96b", r: 60, n: "Library",            g: GLYPH.civic,    poi: 1 },
    postoffice: { c: "#6fa2e0", r: 58, n: "Post Office",       g: GLYPH.civic,    poi: 1 },
    dmv:       { c: "#9fc08a", r: 56, n: "Records & Licensing", g: GLYPH.civic,   poi: 1 },
    hotel:     { c: "#e0b3ff", r: 63, n: "Hotel",              g: GLYPH.bed,      poi: 1 },
    motel:     { c: "#7fc7c4", r: 59, n: "Motel",              g: GLYPH.bed,      poi: 1 },
    // --- ordinary trades (below LANDMARK): revealed once you zoom in ---
    gas:       { c: "#ff6b6b", r: 50, n: "Gas Station",        g: GLYPH.pump,     poi: 1 },
    food:      { c: "#ff9e6b", r: 48, n: "Food",               g: GLYPH.cutlery,  poi: 1 },
    bar:       { c: "#e85d8a", r: 46, n: "Bar",                g: GLYPH.glass,    poi: 1 },
    drugs:     { c: "#4caf6e", r: 44, n: "Trap House",         g: GLYPH.pill,     poi: 1 },
    pharmacy:  { c: "#2f8a5a", r: 45, n: "Pharmacy",           g: GLYPH.cross,    poi: 1 },
    jewelry:   { c: "#f2c43d", r: 42, n: "Jeweller",           g: GLYPH.gem,      poi: 1 },
    pawn:      { c: "#c08a3c", r: 40, n: "Pawn Shop",          g: GLYPH.balls,    poi: 1 },
    clothing:  { c: "#c792ea", r: 38, n: "Clothing",           g: GLYPH.shirt,    poi: 1 },
    electronics: { c: "#39d0c0", r: 37, n: "Electronics",      g: GLYPH.bolt,     poi: 1 },
    hardware:  { c: "#ffd166", r: 36, n: "Hardware",           g: GLYPH.hammer,   poi: 1 },
    gym:       { c: "#66d9c0", r: 34, n: "Gym",                g: GLYPH.dumbbell, poi: 1 },
    barber:    { c: "#6bb6ff", r: 32, n: "Barber",             g: GLYPH.pole,     poi: 1 },
    paintball: { c: "#7ed957", r: 30, n: "Paintball",          g: GLYPH.splat,    poi: 1 },
    // --- planning marks (zoomed-in detail) ---
    board:     { c: "#ffd451", r: 22, n: "Ad board (leased)",  g: GLYPH.coin },
    lift:      { c: "#9fd8ff", r: 18, n: "Roof lift",          g: GLYPH.lift },
    stairs:    { c: "#ffc46b", r: 16, n: "Fire stairs",        g: GLYPH.ladder },
    // --- prison map ---
    hatchpt:   { c: "#c792ea", r: 55, n: "Maintenance hatch",  g: GLYPH.hatch },
    exitpt:    { c: "#39ff88", r: 96, n: "Freedom Gate",       g: GLYPH.exit },
    _default:  { c: "#b9c4d4", r: 25, n: "Place",              g: GLYPH.pin },
  };
  function iconSpec(kind) { return MAP_ICONS[kind] || MAP_ICONS._default; }

  // Draw one icon at SCREEN pixels (x,y). `size` is the badge half-width, so a
  // 8 gives a 16px chip (the design target) and 5 gives the radar's 10px blip.
  // `tier` true = landmark ring; `count` > 1 stamps the merge badge.
  function drawIcon(g, x, y, kind, opts) {
    opts = opts || {};
    const sp = iconSpec(kind), s = opts.size || 8;
    g.save();
    g.translate(x, y);
    if (opts.shadow !== false) { g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 3; g.shadowOffsetY = 1; }
    g.fillStyle = opts.color || sp.c;
    g.strokeStyle = "rgba(0,0,0,.78)";
    g.lineWidth = Math.max(1, s * 0.2);
    rrect(g, -s, -s, s * 2, s * 2, s * 0.42);
    g.fill();
    g.shadowColor = "transparent"; g.shadowBlur = 0; g.shadowOffsetY = 0;
    g.stroke();
    if (opts.tier) {   // landmark: a hairline light rim so the tier reads instantly
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = Math.max(0.8, s * 0.11);
      rrect(g, -s * 0.82, -s * 0.82, s * 1.64, s * 1.64, s * 0.3); g.stroke();
    }
    g.beginPath();   // glyph, drawn in ink on a 20×20 authoring box
    g.fillStyle = ICON_INK; g.strokeStyle = ICON_INK;
    g.lineJoin = "round"; g.lineCap = "round";
    g.scale(s / 11.4, s / 11.4);
    g.lineWidth = 2.1;
    try { sp.g(g); } catch (e) {}
    g.restore();
    if (opts.count > 1) {   // MERGE BADGE: "and N more of the same trade here"
      const bs = Math.max(5, s * 0.72);
      g.save();
      g.fillStyle = "rgba(10,14,20,.92)"; g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1;
      disc(g, x + s * 0.86, y - s * 0.86, bs, true); g.stroke();
      g.fillStyle = "#e8eef6"; g.font = "700 " + Math.round(bs * 1.35) + "px Fredoka, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(opts.count > 9 ? "9+" : String(opts.count), x + s * 0.86, y - s * 0.86 + 0.5);
      g.restore();
    }
  }

  // The block's public face. Degrade-safe by construction: every accessor
  // answers for an unknown kind, so a consumer can adopt in ONE line and can
  // never be broken by a kind this table has not heard of.
  // An icon rendered once to a data URI, so the LEGEND can be the same
  // vocabulary the chart uses instead of a second colour-swatch language.
  const iconUrlCache = {};
  function iconDataURL(kind) {
    if (iconUrlCache[kind]) return iconUrlCache[kind];
    const c = document.createElement("canvas");
    c.width = c.height = 30;
    const g = c.getContext("2d", { willReadFrequently: true });      // (it is read, once, and never drawn: no business of the card's, 3 ms each)
    drawIcon(g, 15, 15, kind, { size: 12, shadow: false });
    let u = "";
    try { u = c.toDataURL("image/png"); } catch (e) {}
    iconUrlCache[kind] = u;
    return u;
  }

  CBZ.mapIcon = {
    kinds: MAP_ICONS,
    LANDMARK: LANDMARK,
    draw: drawIcon,
    dataURL: iconDataURL,
    color: function (k) { return iconSpec(k).c; },
    rank: function (k) { return iconSpec(k).r; },
    name: function (k) { return iconSpec(k).n; },
    notable: function (k) { return iconSpec(k).r >= LANDMARK; },
    has: function (k) { return !!MAP_ICONS[k]; },
  };

  // The legacy kind→colour map every older call site reads. DERIVED from the
  // one table above (shop trades only) so a colour can never disagree with its
  // icon and there is no second palette to keep in sync.
  const POI_KINDS = (function () {
    const o = {};
    for (const k in MAP_ICONS) if (MAP_ICONS[k].poi) o[k] = MAP_ICONS[k].c;
    return o;
  })();

  // ============================================================
  //  MEASURED INK + HOVER PICKING
  //
  //  "Way too much text" only stops being an opinion when it is a NUMBER, so
  //  every permanent label on the map surface goes through ONE function
  //  (mapLabel) which measures it, records its box, tests it against every box
  //  already placed and counts it. `CBZ.mapAudit()` reports what that funnel
  //  saw on the last draw. A label that does not go through mapLabel is
  //  invisible to the ratchet — which is the whole reason there is exactly one.
  //
  //  Picking is the other half: an icon that draws also REGISTERS itself, so
  //  hover/tap resolution is a distance test over the same list the frame just
  //  drew and can never point at something that is not on screen.
  // ============================================================
  const stats = { icons: 0, labels: 0, overlaps: 0, hoverable: 0, merged: 0, skipped: 0, furniture: 0, plate: 0, zoom: 1, mode: "" };
  let labelBoxes = [];    // permanent-label AABBs placed this frame (screen px)
  let words = [];         // every permanent word drawn this frame (CBZ.mapAudit().words)
  let bakeMode = false;   // true while the ink plate is being drawn (nothing on it is pickable)
  map._picks = [];        // {x,y,r,kind,label,sub,wx,wz} for hover/tap
  map._sel = null;        // touch: the selected pick (world-anchored, survives pan/zoom)

  function boxHit(boxes, x0, y0, x1, y1) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0) return true;
    }
    return false;
  }
  // THE ONE PERMANENT-LABEL DRAW. Returns true if the text was actually drawn.
  //   o.size / o.weight / o.fill / o.halo — appearance
  //   o.force  — draw even if it collides (counts an overlap instead of skipping)
  //   o.sub    — a dimmer second line under it (counts as part of the same label)
  function mapLabel(str, x, y, o) {
    str = String(str == null ? "" : str);
    if (!str) return false;
    o = o || {};
    const size = o.size || 12, weight = o.weight || 700;
    ctx.font = weight + " " + size.toFixed(1) + "px Fredoka, sans-serif";
    ctx.textAlign = o.align || "center";
    ctx.textBaseline = "alphabetic";
    const w = ctx.measureText(str).width;
    if (o.vertical) {
      // A name running along a north-south road: turned a quarter, centred on
      // (x, y). Its box is still axis-aligned (the turn is exactly 90 deg),
      // so it declutters against every other word like any label.
      const vx0 = x - size * 0.62, vx1 = x + size * 0.62, vy0 = y - w / 2 - 2, vy1 = y + w / 2 + 2;
      const vboxes = o.boxes || labelBoxes;
      const vhit = boxHit(vboxes, vx0, vy0, vx1, vy1);
      if ((vhit || chromeHit(vx0, vy0, vx1, vy1)) && !o.force) { stats.skipped++; return false; }
      if (vhit) stats.overlaps++;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      if (o.halo !== false) { ctx.lineWidth = o.haloW || 3; ctx.strokeStyle = o.haloC || "rgba(0,0,0,.72)"; ctx.strokeText(str, 0, 0); }
      ctx.fillStyle = o.fill || "rgba(232,242,255,.92)";
      ctx.fillText(str, 0, 0);
      ctx.restore();
      ctx.textBaseline = "alphabetic";
      vboxes.push({ x0: vx0, y0: vy0, x1: vx1, y1: vy1 });
      stats.labels++; words.push(str);
      return true;
    }
    const half = ctx.textAlign === "center" ? w / 2 : 0;
    const x0 = x - half - 2, x1 = x - half + w + 2;
    const y0 = y - size, y1 = y + size * (o.sub ? 1.2 : 0.28);
    const boxes = o.boxes || labelBoxes;
    const hit = boxHit(boxes, x0, y0, x1, y1);
    if ((hit || chromeHit(x0, y0, x1, y1)) && !o.force) { stats.skipped++; return false; }
    if (hit) stats.overlaps++;
    if (o.halo !== false) {
      ctx.lineWidth = o.haloW || 3; ctx.strokeStyle = o.haloC || "rgba(0,0,0,.72)";
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = o.fill || "rgba(232,242,255,.92)";
    ctx.fillText(str, x, y);
    if (o.sub) {
      const ss = Math.max(8, size * 0.78);
      ctx.font = "600 " + ss.toFixed(1) + "px Fredoka, sans-serif";
      if (o.halo !== false) { ctx.lineWidth = 2.4; ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.strokeText(o.sub, x, y + size * 0.95); }
      ctx.fillStyle = o.subFill || "rgba(198,212,228,.62)";
      ctx.fillText(o.sub, x, y + size * 0.95);
    }
    boxes.push({ x0: x0, y0: y0, x1: x1, y1: y1 });
    stats.labels++; words.push(str);
    return true;
  }
  // inside the chart: on the canvas and out of the phone's notch and home bar
  function inChart(x, y, pad) {
    const u = LAY ? LAY.inset : { t: 0, b: 0, l: 0, r: 0 };
    pad = pad || 0;
    return x > u.l - pad && x < W - u.r + pad && y > u.t - pad && y < H - u.b + pad;
  }
  // a word is never lettered under a control floating over the chart
  function chromeHit(x0, y0, x1, y1) {
    const L = LAY && LAY.chrome;
    if (!L) return false;
    for (let i = 0; i < L.length; i++) { const b = L[i]; if (x1 > b.x0 && x0 < b.x1 && y1 > b.y0 && y0 < b.y1) return true; }
    return false;
  }
  // Chart furniture (compass rose N, scale bar, WANTED banner) is NOT a place
  // label. Those four sites bump stats.furniture at the point they draw, so
  // they are counted APART and can never quietly absorb a place name.

  // ---- pick registry: an icon that draws also becomes hoverable -------------
  // `go` = {x,z,label}: a DESTINATION — a tap or click on it routes there at once
  function pickAdd(x, y, r, kind, label, sub, wx, wz, go) {
    if (!label || bakeMode) return;   // the ink plate is not screen space — never pickable
    map._picks.push({ x: x, y: y, r: r || 9, kind: kind, label: label, sub: sub || "", wx: wx, wz: wz, go: go || null });
    stats.hoverable++;
  }
  // Reserve the space every icon drawn so far occupies, so the place-name pass
  // that runs after it cannot letter over a symbol. The pick list already
  // carries an on-screen box for every icon in the frame, so this costs no
  // extra bookkeeping — it is the same list hover resolution uses.
  function reserveIconBoxes() {
    const list = map._picks;
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      labelBoxes.push({ x0: q.x - q.r, y0: q.y - q.r, x1: q.x + q.r, y1: q.y + q.r });
    }
  }
  function pickAt(cx, cy) {
    const list = map._picks;
    let best = null, bd = Infinity;
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      const d = Math.hypot(q.x - cx, q.y - cy), reach = q.r + 5;
      if (d > reach) continue;
      // a tie inside two reaches goes to the higher-ranked kind, so a bank never
      // loses its own tooltip to the pawn shop two doors down
      const score = d - iconSpec(q.kind).r * 0.06;
      if (score < bd) { bd = score; best = q; }
    }
    return best;
  }
  map.pickAt = pickAt;

  // ---- THE TOOLTIP: the name, and only for the ONE thing you are pointing at.
  // Deliberately drawn on the MAP SURFACE, not as a HUD card — the killfeed is
  // this game's only sanctioned popup and a floating panel would be a second one.
  function drawMapTip(pk, ax, ay, anchored) {
    const name = pk.label, sub = pk.sub;
    ctx.save();
    ctx.font = "700 13px Fredoka, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    const nw = ctx.measureText(name).width;
    ctx.font = "600 11px Fredoka, sans-serif";
    const sw = sub ? ctx.measureText(sub).width : 0;
    const padX = 9, ic = 9;
    const bw = Math.max(nw, sw) + padX * 2 + ic * 2 + 6;
    const bh = sub ? 36 : 24;
    // Both anchors are the ICON, never the cursor — a card that chases the
    // mouse jitters and can end up covering the very thing it names. Desktop
    // sets it beside the icon; touch centres it above, so a thumb never covers
    // what it just asked about. Both flip when they would leave the canvas.
    const u = LAY ? LAY.ui : { t: 6, b: 6, l: 6, r: 6 };
    let bx = anchored ? ax - bw / 2 : ax + 14;
    let by = anchored ? ay - bh - 16 : ay - bh - 12;
    if (bx + bw > W - u.r) bx = anchored ? W - u.r - bw : ax - bw - 14;
    if (bx < u.l) bx = u.l;
    if (by < u.t) by = ay + 18;
    if (by + bh > H - u.b) by = Math.max(u.t, H - u.b - bh);
    ctx.fillStyle = "rgba(8,14,21,.92)";
    ctx.strokeStyle = "rgba(125,231,255,.5)"; ctx.lineWidth = 1;
    rrect(ctx, bx, by, bw, bh, 7); ctx.fill(); ctx.stroke();
    drawIcon(ctx, bx + padX + ic, by + bh / 2, pk.kind, { size: ic, shadow: false });
    ctx.fillStyle = "#eaf3ff"; ctx.font = "700 13px Fredoka, sans-serif"; ctx.textAlign = "left";
    ctx.fillText(name, bx + padX + ic * 2 + 6, by + (sub ? 16 : 16.5));
    if (sub) {
      ctx.fillStyle = "rgba(178,196,216,.85)"; ctx.font = "600 11px Fredoka, sans-serif";
      ctx.fillText(sub, bx + padX + ic * 2 + 6, by + 29);
    }
    // a hairline leader back to the icon so there is never any doubt what it names
    ctx.strokeStyle = "rgba(125,231,255,.4)";
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx + bw / 2, by + (by > ay ? 0 : bh)); ctx.stroke();
    ctx.restore();
  }
  // Resolve + draw the single label the player asked for. Desktop = hover;
  // touch has no hover, so it is the icon the last tap SELECTED (world-anchored,
  // so it stays glued to its icon while you pan and zoom).
  function drawHoverTip(p) {
    if (!ICONS_V2()) return;
    if (CBZ.touchMode) {
      const s = map._sel; if (!s) return;
      const x = p.x(s.wx), y = p.z(s.wz);
      if (x < -40 || x > W + 40 || y < -40 || y > H + 40) return;
      drawMapTip(s, x, y - (s.r || 9), true);
      return;
    }
    const cur = map._cursor; if (!cur) return;
    const pk = pickAt(cur.x, cur.y); if (!pk) return;
    // ring the icon being named so the pairing is unambiguous
    ctx.save();
    ctx.strokeStyle = "rgba(125,231,255,.85)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(pk.x, pk.y, pk.r + 3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    drawMapTip(pk, pk.x, pk.y, false);
  }

  // ---- THE RATCHET -----------------------------------------------------------
  // `labels` = permanent text runs on the map surface (place names, region
  // names, owner tags). `overlaps` = how many of those were drawn on top of
  // another one. Both may only ever go DOWN. `icons`/`hoverable` are the
  // replacement capability and are reported beside them so a "fix" that simply
  // draws nothing at all cannot pass.
  CBZ.mapAudit = function (opts) {
    if ((!opts || opts.draw !== false) && !map.active) { try { draw(); } catch (e) {} }
    const kinds = {};
    for (let i = 0; i < map._picks.length; i++) kinds[map._picks[i].kind] = (kinds[map._picks[i].kind] || 0) + 1;
    return {
      icons: stats.icons, labels: stats.labels, overlaps: stats.overlaps,
      hoverable: stats.hoverable, merged: stats.merged, skipped: stats.skipped,
      furniture: stats.furniture, plateLabels: 0,
      kinds: Object.keys(kinds).length, mode: stats.mode, zoom: +stats.zoom.toFixed(2),
      iconsV2: ICONS_V2(), words: words.slice(), frontier: frontier(),
    };
  };
  // ---- BIOME PALETTE: every island/biome region paints with a land fill + a
  // coastline edge so the archipelago reads as REAL ground floating on a sea,
  // not a tiny blob in a black void. WHY: the city is one island among many
  // (desert, forest, snow, speedway, airport, military, farmland) and the map
  // is the only place you see how they connect — so each must be a recognisable
  // shape with its own terrain colour, the way GTA/RDR2 colour their biomes.
  const BIOME_FILL = {
    city: { fill: "#3d4859", edge: "#93a7c4" },
    commerce: { fill: "#3e4c3a", edge: "#a7c186" },
    wilds: { fill: "#526f43", edge: "#89a66d" },
    speedway: { fill: "#4a4150", edge: "#c99a66" },
    racecourse: { fill: "#4f7340", edge: "#c9b264" },
    airport: { fill: "#3a3f4a", edge: "#98a3b5" },
    military: { fill: "#414833", edge: "#7e8f5a" },
    desert: { fill: "#6e5c39", edge: "#eccf92" },
    forest: { fill: "#2e4a31", edge: "#6f9a58" },
    farmland: { fill: "#57532e", edge: "#c9b264" },
    snow: { fill: "#697585", edge: "#eef4fa" },
    _default: { fill: "#3d4859", edge: "#93a7c4" },
  };
  function biomePal(b) { return BIOME_FILL[b] || BIOME_FILL._default; }
  map.biomePal = biomePal;

  // ============================================================
  //  CARTOGRAPHY KIT — the visual language that makes the map read like a
  //  hand-finished chart instead of flat programmer-art rectangles.
  //  Every landmass gets: a drop shadow on the sea, shallow-water bands, an
  //  ORGANIC coastline (deterministic noise wobbles the rect/circle outline so
  //  islands look surveyed, not stamped), a sunlit gradient fill, an inner
  //  beach ring, a biome texture (dunes / trees / field strips / snow / the
  //  speedway's actual track ring / an airport runway), then surf + edge
  //  strokes. It paints a world that has no sampled ground (no A.mapTerrain),
  //  onto the ink plate; the sampled ground below is the map everywhere else.
  // ============================================================
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  // smooth periodic noise around a coast: a few random-phase harmonics, seeded
  // by the region's name so the same island always wobbles the same way.
  function coastNoise(seed) {
    const R = makeRng(seed), h = [];
    for (let i = 0; i < 5; i++) h.push({ f: 2 + i * 2 + ((R() * 2) | 0), a: 1 / (i + 1.5), p: R() * Math.PI * 2 });
    return function (t) {
      let v = 0;
      for (const k of h) v += Math.sin(t * Math.PI * 2 * k.f + k.p) * k.a;
      return v * 0.34;   // ≈ [-1, 1]
    };
  }
  let coastCache = new Map();   // region → Path2D, cleared on every ink re-draw
  function regionGeo(rg) {
    if (rg.kind === "circle") return { cx: rg.cx, cz: rg.cz, hx: rg.r, hz: rg.r, round: 1 };
    return {
      cx: (rg.minX + rg.maxX) / 2, cz: (rg.minZ + rg.maxZ) / 2,
      hx: (rg.maxX - rg.minX) / 2, hz: (rg.maxZ - rg.minZ) / 2, round: 0.72,
    };
  }
  // ---- THE DRAWN COAST IS THE REAL ONE (BIOME_ORGANIC_EDGES) --------------
  // A natural biome's functional edge is a domain-warped contour, not its
  // rect (city/worldmap.js cityBiomeAt). This outline used to be a
  // superellipse with a 5.5% cosmetic wobble — decorative irregularity over
  // a shape the world no longer uses, so the chart and the ground disagreed
  // about where the desert stops. Where the biome declared an organic
  // footprint we trace the SAME field the world reads, at the SAME 0.42
  // threshold, so a player reading the map is reading the terrain.
  function coastSpecFor(rg) {
    if (CBZ.CONFIG && CBZ.CONFIG.BIOME_ORGANIC_EDGES === false) return null;
    if (!CBZ.biomeBlendWeightAt || !rg || !rg.biome || rg.kind === "circle") return null;
    const A = CBZ.city && CBZ.city.arena;
    const specs = (A && A.biomeBlends) || CBZ._biomeBlendSpecs;
    if (!specs) return null;
    for (let i = 0; i < specs.length; i++) if (specs[i] && specs[i].biome === rg.biome) return specs[i];
    return null;
  }
  // How far out along this bearing does the biome still win? Bisection on the
  // live weight, floored at the rect (worldmap's law: the authored floor mesh
  // is always its own biome, so the drawn coast may bulge OUT of the rect and
  // never bite into it) and capped at 1.55x so a biome whose land-cover spread
  // runs for kilometres still draws as a landmass and not a smear over its
  // neighbours — the FILL layer already carries the full spread.
  const COAST_REACH = 1.55, COAST_STEPS = 9;
  function coastOut(spec, cx, cz, ux, uz, hx, hz) {
    function w(m) { return CBZ.biomeBlendWeightAt(spec, cx + ux * hx * m, cz + uz * hz * m); }
    if (w(COAST_REACH) >= 0.42) return COAST_REACH;
    if (w(1) < 0.42) return 1;
    let lo = 1, hi = COAST_REACH;
    for (let k = 0; k < COAST_STEPS; k++) {
      const mid = (lo + hi) * 0.5;
      if (w(mid) >= 0.42) lo = mid; else hi = mid;
    }
    return lo;
  }
  function coastPath(rg, p) {
    let path = coastCache.get(rg);
    if (path) return path;
    const g = regionGeo(rg);
    const noise = coastNoise(hashStr(rg.name || rg.biome || (g.cx + "," + g.cz)));
    const spec = coastSpecFor(rg);
    const N = 150;
    path = new Path2D();
    for (let i = 0; i <= N; i++) {
      const t = (i % N) / N, a = t * Math.PI * 2;
      const co = Math.cos(a), si = Math.sin(a);
      // superellipse: round=1 → circle, round≈0.72 → rounded rectangle
      const ux = Math.sign(co) * Math.pow(Math.abs(co), g.round);
      const uz = Math.sign(si) * Math.pow(Math.abs(si), g.round);
      // biased outward so edge POIs stay on land; the traced contour supplies
      // its own irregularity, so the cosmetic wobble is only the fallback's.
      const wob = spec ? coastOut(spec, g.cx, g.cz, ux, uz, g.hx, g.hz)
        : 1 + 0.055 * (noise(t) + 0.18);
      const x = p.x(g.cx + ux * g.hx * wob), y = p.z(g.cz + uz * g.hz * wob);
      if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
    }
    path.closePath();
    coastCache.set(rg, path);
    return path;
  }
  function hexRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function shade(hex, f, a) {   // f>0 lighten toward white, f<0 darken
    const c = hexRgb(hex).map(function (v) { return Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f)); });
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + (a == null ? 1 : a) + ")";
  }

  /* FULLMAP-TERRAIN:BEGIN — pure (no DOM): tools/fullmap-layout-check.mjs runs this block */
  // THE GROUND, SAMPLED. A raster job covers one world rectangle at one
  // resolution; terrainRows fills it a few rows at a time (the open map never
  // stalls), and the canvas it becomes is drawn SMOOTHED at the view's scale:
  // soft land, not a grid of 3 px squares magnified twelve times.
  //   T.shore(x,z)   signed metres to the coast, < 0 is water
  //   T.height(x,z)  ground height in metres
  //   T.color(x,z,h) the world's own land cover {r,g,b} 0..1 sRGB (Frontier), or
  //   T.cover(x,z)   a fallback cover [r,g,b] 0..255 (the biome blend field)
  //   T.tint(x,z)    an optional wash [r,g,b,a] (the countries)
  //   T.ink(x,z,h,shore,cell)  a printed map's own colour [r,g,b] 0..255 for land and water (Frontier): it takes the place of
  //                  color and cover, its relief is shaded full strength and it carries no contours
  const TERRAIN_WATER = { coast: [96, 170, 178], shallow: [52, 128, 150], shelf: [30, 86, 114], deep: [15, 46, 74] };
  function terrainJob(x0, z0, x1, z1, cols, rows) {
    cols = Math.max(2, cols | 0); rows = Math.max(2, rows | 0);
    return {
      x0: x0, z0: z0, x1: x1, z1: z1, cols: cols, rows: rows, dx: (x1 - x0) / cols, dz: (z1 - z0) / rows,
      // (the sheets are made when the first sample is taken: the whole country waits its turn for a long while)
      row: 0, done: false, px: null, h: null, s: null, coast: null,
    };
  }
  // contour interval for a sample spacing: only where the lines can be told apart
  function terrainContour(cell) { return cell <= 7 ? 20 : cell <= 16 ? 50 : cell <= 40 ? 100 : 0; }
  function terrainRows(job, T, until, now) {
    if (!job.s && job.row < job.rows) {
      const n = job.cols * job.rows;
      job.px = new Uint8ClampedArray(n * 4); job.s = new Float32Array(n);
      job.h = new Float32Array(job.cols * 2);      // (the light asks the row above and no further: two rows, by turns)
    }
    const cols = job.cols, px = job.px, H0 = job.h, S0 = job.s;
    const cell = Math.max(job.dx, job.dz), ci = terrainContour(cell);
    const W0 = TERRAIN_WATER;
    const mix = function (a, b, t) { return a + (b - a) * t; };
    const clock = until && now;
    while (job.row < job.rows) {
      const j = job.row, z = job.z0 + (j + 0.5) * job.dz, hr = (j & 1) * cols, hp = cols - hr;
      // (it may stop anywhere in a row: four rows of a view are two thousand samples, 25 ms)
      for (let i = job.col || 0; i < cols; i++) {
        if (clock && (i & 15) === 0 && i !== job.col && now() > until) { job.col = i; return false; }
        const k = j * cols + i, q = k * 4;
        const x = job.x0 + (i + 0.5) * job.dx;
        let s;
        try { s = +T.shore(x, z); } catch (e) { s = 1; }
        if (!Number.isFinite(s)) s = 1;
        S0[k] = s;
        if (s < 0 && T.ink) {
          const w = T.ink(x, z, 0, s, cell);
          H0[hr + i] = 0; px[q] = w[0]; px[q + 1] = w[1]; px[q + 2] = w[2]; px[q + 3] = 255;
          continue;
        }
        if (s < 0) {
          // bathymetry off the same signed coast field: pale at the beach,
          // the shelf, then open water
          const d = -s;
          const t0 = Math.min(1, d / 16), t1 = Math.min(1, Math.max(0, (d - 16) / 90)), t2 = Math.min(1, Math.max(0, (d - 106) / 220));
          let r = mix(W0.coast[0], W0.shallow[0], t0), g = mix(W0.coast[1], W0.shallow[1], t0), b = mix(W0.coast[2], W0.shallow[2], t0);
          r = mix(r, W0.shelf[0], t1); g = mix(g, W0.shelf[1], t1); b = mix(b, W0.shelf[2], t1);
          r = mix(r, W0.deep[0], t2); g = mix(g, W0.deep[1], t2); b = mix(b, W0.deep[2], t2);
          H0[hr + i] = 0;
          px[q] = r; px[q + 1] = g; px[q + 2] = b; px[q + 3] = 255;
          continue;
        }
        let h = 0;
        try { h = Math.max(0, +T.height(x, z) || 0); } catch (e) { h = 0; }
        H0[hr + i] = h;
        let r, g, b;
        const print = T.ink ? T.ink(x, z, h, s, cell) : null, c = !print && T.color ? T.color(x, z, h) : null;
        if (print) { r = print[0]; g = print[1]; b = print[2]; }
        else if (c) {
          // the world's own cover, toned for a chart: a touch darker and calmer
          // so white names over it read, never a different colour of ground
          const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
          r = (c.r + (l - c.r) * 0.16) * 232; g = (c.g + (l - c.g) * 0.16) * 232; b = (c.b + (l - c.b) * 0.16) * 232;
        }
        else {
          const cv = T.cover ? T.cover(x, z) : [82, 111, 67];
          r = cv[0]; g = cv[1]; b = cv[2];
          if (s < 16) { const t = s / 16, e = t * t * (3 - 2 * t); r = mix(170, r, e); g = mix(156, g, e); b = mix(108, b, e); }
          if (h > 0.5) { const t = Math.min(0.88, h / 180); r = mix(r, 224, t); g = mix(g, 230, t); b = mix(b, 232, t); }
        }
        // light from the north-west off the raster's own heights (one height
        // call a sample), and a contour where a band boundary is crossed
        const hW = i > 0 && S0[k - 1] >= 0 ? H0[hr + i - 1] : h;
        const hN = j > 0 && S0[k - cols] >= 0 ? H0[hp + i] : h;
        const fall = (hW - h) / job.dx + (hN - h) / job.dz;
        let L = 1 - fall * 0.26;
        L = L < 0.7 ? 0.7 : (L > 1.16 ? 1.16 : L);
        if (print) { L = Math.tanh(fall * 0.85); L = 1 - L * (L > 0 ? 0.46 : 0.17); }      // (the shadow side deep, the light side never burnt out)
        else if (ci && h > 2) {
          const band = Math.floor(h / ci);
          if (band !== Math.floor(hW / ci) || band !== Math.floor(hN / ci)) L *= 0.9;
        }
        r *= L; g *= L; b *= L;
        if (T.tint) {
          const w = T.tint(x, z);
          if (w) { r = mix(r, w[0], w[3]); g = mix(g, w[1], w[3]); b = mix(b, w[2], w[3]); }
        }
        px[q] = r; px[q + 1] = g; px[q + 2] = b; px[q + 3] = 255;
      }
      job.col = 0; job.row++;
      if (clock && now() > until) return false;
    }
    if (!job.done) { if (!terrainCoast(job, clock ? until : 0, now)) return false; job.done = true; }
    return true;
  }
  // The coastline as line segments (marching squares on the signed shore
  // samples), so the map can draw it crisp over the smoothed raster.
  function terrainCoast(job, until, now) {
    const cols = job.cols, rows = job.rows, S0 = job.s, out = job.line || (job.line = []);
    const X = function (i) { return job.x0 + (i + 0.5) * job.dx; }, Z = function (j) { return job.z0 + (j + 0.5) * job.dz; };
    const lerp = function (a, b) { return a / (a - b); };
    for (let j = job.shore || 0; j + 1 < rows; j++) { if (until && now() > until) { job.shore = j; return false; } for (let i = 0; i + 1 < cols; i++) {
      const a = S0[j * cols + i], b = S0[j * cols + i + 1], c = S0[(j + 1) * cols + i + 1], d = S0[(j + 1) * cols + i];
      const m = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
      if (m === 0 || m === 15) continue;
      // edge crossing points: top (a-b), right (b-c), bottom (d-c), left (a-d)
      const pts = [];
      if ((m & 1) !== (m >> 1 & 1)) pts.push(X(i) + lerp(a, b) * job.dx, Z(j));
      if ((m >> 1 & 1) !== (m >> 2 & 1)) pts.push(X(i + 1), Z(j) + lerp(b, c) * job.dz);
      if ((m >> 3 & 1) !== (m >> 2 & 1)) pts.push(X(i) + lerp(d, c) * job.dx, Z(j + 1));
      if ((m & 1) !== (m >> 3 & 1)) pts.push(X(i), Z(j) + lerp(a, d) * job.dz);
      if (pts.length === 4) out.push(pts[0], pts[1], pts[2], pts[3]);
      else if (pts.length === 8) out.push(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
    } }
    job.coast = new Float32Array(out); job.line = null;
    return true;
  }
  /* FULLMAP-TERRAIN:END */

  // ---- THE GROUND'S SAMPLER for this world ----------------------------------
  // The exact coast field and ground height the world itself is built from
  // (continent.js / frontier/world.js publish A.mapTerrain); land cover from
  // the world's own colour when it has one (Frontier), else the biome blend
  // field (Gang City); Gang City's nations as a faint wash.
  function terrainSampler(A) {
    const mt = A && A.mapTerrain;
    if (!mt || typeof mt.shoreAt !== "function") return null;
    const height = typeof mt.heightAt === "function" ? mt.heightAt
      : (A.groundHeightAt ? function (x, z) { return A.groundHeightAt(x, z); } : function () { return 0; });
    const T = { shore: mt.shoreAt, height: height, color: typeof mt.colorAt === "function" ? mt.colorAt : null, cover: null, tint: null };
    if (!T.color) T.cover = coverSampler(A);
    const FL = lands();
    if (FL) { T.ink = FL.ink; T.height = FL.relief; T.tint = FL.wash; return T; }
    if (countriesShown() && typeof CBZ.countryAtExact === "function") {
      const nTint = Object.create(null);
      try { for (const c of CBZ.countryList()) nTint[c.id] = hexRgb(c.color).concat([c.home ? 0.13 : 0.2]); } catch (e) {}
      T.tint = function (x, z) {
        let cid = null;
        try { cid = CBZ.countryNear && CBZ.countryNear(x, z) || CBZ.countryAtExact(x, z, true); } catch (e) { cid = null; }
        return (cid && nTint[cid]) || null;
      };
    }
    return T;
  }
  // Gang City's land cover: the world's organic biome blends (worldmap.js),
  // or soft warped region rects where a build has none.
  function coverSampler(A) {
    const regs = A.regions || [];
    const wild = hexRgb(BIOME_FILL.wilds.fill);
    const natural = { desert: 1, forest: 1, farmland: 1, snow: 1 };
    function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
    function smooth01(v) { v = clamp01(v); return v * v * (3 - 2 * v); }
    // position-hash value noise: deterministic, allocation-free, independent of worldgen rng
    function hash2(ix, iz, salt) {
      let h = Math.imul(ix | 0, 0x1f123bb5) ^ Math.imul(iz | 0, 0x5f356495) ^ (salt | 0);
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
      h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
      return ((h ^ (h >>> 15)) >>> 0) / 4294967295;
    }
    function coverNoise(x, z, cell, salt) {
      const gx = x / cell, gz = z / cell;
      const ix = Math.floor(gx), iz = Math.floor(gz);
      const fx = smooth01(gx - ix), fz = smooth01(gz - iz);
      const a = hash2(ix, iz, salt), b = hash2(ix + 1, iz, salt);
      const c = hash2(ix, iz + 1, salt), d = hash2(ix + 1, iz + 1, salt);
      return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz;
    }
    function signedRegionDistance(r, x, z) {
      if (r.kind === "circle") return r.r + (r.pad || 0) - Math.hypot(x - r.cx, z - r.cz);
      const pad = r.pad || 0;
      const minX = r.minX - pad, maxX = r.maxX + pad, minZ = r.minZ - pad, maxZ = r.maxZ + pad;
      const ox = Math.max(minX - x, 0, x - maxX), oz = Math.max(minZ - z, 0, z - maxZ);
      if (ox || oz) return -Math.hypot(ox, oz);
      return Math.min(x - minX, maxX - x, z - minZ, maxZ - z);
    }
    const covers = [];
    const registeredBlends = (A && A.biomeBlends) || [];
    if (registeredBlends.length && CBZ.biomeBlendWeightAt) {
      for (let i = 0; i < registeredBlends.length; i++) {
        const s = registeredBlends[i];
        if (!s || !natural[s.biome]) continue;
        covers.push({ spec: s, biome: s.biome, rgb: hexRgb(biomePal(s.biome).fill) });
      }
    } else for (let i = 0; i < regs.length; i++) {
      const r = regs[i];
      if (!r || r.underlay || isLink(r) || !natural[r.biome]) continue;
      const spanX = r.kind === "circle" ? r.r * 2 : r.maxX - r.minX;
      const spanZ = r.kind === "circle" ? r.r * 2 : r.maxZ - r.minZ;
      covers.push({ r: r, biome: r.biome, rgb: hexRgb(biomePal(r.biome).fill), salt: hashStr((r.name || r.biome) + "#cover"),
        feather: Math.max(52, Math.min(118, Math.min(spanX, spanZ) * 0.14)) });
    }
    const out = [0, 0, 0];
    return function (x, z) {
      // broad temperate variation keeps the country from one flat green fill
      const broad = coverNoise(x, z, 330, 0x41a7), mid = coverNoise(x, z, 92, 0x73d1);
      let r = wild[0] + (broad - 0.5) * 25 + (mid - 0.5) * 8;
      let g = wild[1] + (broad - 0.5) * 12 + (mid - 0.5) * 10;
      let b = wild[2] - (broad - 0.5) * 10 + (mid - 0.5) * 5;
      let sum = 0, rr = 0, gg = 0, bb = 0;
      for (let i = 0; i < covers.length; i++) {
        const c = covers[i], f = c.feather || 80;
        let w;
        if (c.spec && CBZ.biomeBlendWeightAt) w = CBZ.biomeBlendWeightAt(c.spec, x, z);
        else {
          const wx = (coverNoise(x, z, 230, c.salt) - 0.5) * f * 1.25;
          const wz = (coverNoise(x, z, 230, c.salt ^ 0x6d2b79f5) - 0.5) * f * 1.25;
          const edge = (coverNoise(x, z, 76, c.salt ^ 0x27d4eb2d) - 0.5) * f * 0.7;
          w = smooth01((signedRegionDistance(c.r, x + wx, z + wz) + edge + f) / (f * 2));
        }
        if (w <= 0.001) continue;
        const ww = w * w;
        sum += ww; rr += c.rgb[0] * ww; gg += c.rgb[1] * ww; bb += c.rgb[2] * ww;
      }
      if (sum > 0) {
        const t = smooth01(Math.min(1, sum));
        r += (rr / sum - r) * t; g += (gg / sum - g) * t; b += (bb / sum - b) * t;
      }
      const grain = 0.96 + (mid - 0.5) * 0.1;
      out[0] = r * grain; out[1] = g * grain; out[2] = b * grain;
      return out;
    };
  }

  // ---- THE GROUND, CACHED --------------------------------------------------
  // Per arena: a coarse world pass (drawn at once on the first open), the
  // full world pass and, zoomed in, the view sharpened once it settles. The
  // world passes are kept for the session (the ground does not move); a
  // pump works the queue a few milliseconds a frame while the map is open.
  const TERR = { A: null, key: "", T: null, coarse: null, world: null, detail: null, queue: [], raf: 0 };
  // Cache only the desktop opening terrain pass, keyed by the actual
  // land claims and map palette. Streets, markers and current borders
  // remain live. Reuse the exact pixel grid only inside its padded bounds.
  function openingTerrain(job, q) {
    if (frontier() || PHONE || !CBZ.bakeGet || !CBZ.countryMapKey || !CBZ._plateSig || !CBZ.cardUp) return;
    const hash = CBZ.bakeHash([job.cols,job.rows,q.w,q.h,CBZ.countryMapKey(),CBZ._plateSig]);
    job.bake = "map-local-1:" + hash;
    const old = CBZ.bakeGet("continent-map-local", job.bake);
    if (!old || !(old.px instanceof Uint8ClampedArray) || old.px.length !== job.cols * job.rows * 4 ||
        !(old.coast instanceof Float32Array) || old.coast.length % 4 || old.box?.length !== 4) return;
    const [x0,z0,x1,z1] = old.box;
    if (!hereFits({x0,z0,x1,z1,dx:job.dx},q)) return;
    Object.assign(job,{x0,z0,x1,z1,px:old.px,coast:old.coast,row:job.rows,done:true,bake:null});
  }
  function terrainCanvas(job) {
    if (job.bake && job.coast) CBZ.bakePut("continent-map-local", job.bake,
      { box:new Float64Array([job.x0,job.z0,job.x1,job.z1]), px:job.px, coast:job.coast });
    const c = document.createElement("canvas");
    c.width = job.cols; c.height = job.rows;
    const g = c.getContext("2d");
    if (typeof ImageData === "function") g.putImageData(new ImageData(job.px, job.cols, job.rows), 0, 0);
    else { const img = g.createImageData(job.cols, job.rows); img.data.set(job.px); g.putImageData(img, 0, 0); }
    job.cv = c;
    job.px = job.h = job.s = null;   // the canvas is the picture now, and the coast is its own line
    return job;
  }
  function terrainKey(A) {
    return (A.mapTerrain ? "t" : "-") + ":" + (countriesShown() && CBZ.countryVersion ? CBZ.countryVersion() : 0);
  }
  function terrainReady(A, b) {
    // (a border has moved since it was painted: what there is is shown, the new one is painted meanwhile and takes its place whole)
    if (TERR.A === A && TERR.T) { if (TERR.world && !TERR.world.cv && TERR.queue.indexOf(TERR.world) < 0) TERR.queue.push(TERR.world); return true; }
    const S = terrainSet(A, b); TERR.queue.length = 0; TERR.detail = TERR.pending = TERR.here = null;
    TERR.A = A; TERR.key = S.key; TERR.T = S.T; TERR.coarse = TERR.world = null;
    if (!S.T) return false;
    terrainRows(S.coarse, S.T); terrainCanvas(S.coarse);
    TERR.coarse = S.coarse; TERR.world = S.world; TERR.queue.push(S.world);
    return true;
  }
  // the passes of one world, laid out and not begun
  function terrainSet(A, b) {
    const S = { A: A, key: terrainKey(A), T: terrainSampler(A), coarse: null, world: null, here: null };
    if (!S.T) return S;
    // past the chart's edge by enough open sea that the shelf never meets the
    // raster's border, so zoomed out the water runs on into the flat deep fill
    const mg = 700, x0 = b.minX - mg, x1 = b.maxX + mg, z0 = b.minZ - mg, z1 = b.maxZ + mg;
    const sw = x1 - x0, sh = z1 - z0, big = Math.max(sw, sh);
    const fit = function (n) { return [Math.max(8, Math.round(n * sw / big)), Math.max(8, Math.round(n * sh / big))]; };
    const c0 = fit(120), c1 = fit(PHONE ? 400 : 760);
    // the coarse pass now (a few thousand samples), the full world queued
    S.coarse = terrainJob(x0, z0, x1, z1, c0[0], c0[1]);
    S.world = terrainJob(x0, z0, x1, z1, c1[0], c1[1]);
    return S;
  }
  /* PAINTED BEFORE HE ASKS FOR IT. Opening the map cost 290 ms in Gang City, and then one watched the country fill in. The borders
     and the coarse country are worked out behind the loading card; the whole country, and the piece round him that the map opens
     on (terrainHere), a millisecond a frame while he plays, from then on; the piece is made again when he has gone six hundred
     metres. What takes the place of something is put there whole. */
  const AHEAD = { S: null, here: null, bad: null, icons: 0, rest: 0, n: 0 };
  // the view the map opens on, as far as one knows before it is open: a little more than that on every side
  function terrainHere(b) {
    const P = CBZ.player && CBZ.player.pos; if (!P) return null;
    const w = LAY ? LAY.W : window.innerWidth || 812, h = LAY ? LAY.H : window.innerHeight || 375, pad = 2 * Math.round(Math.min(w, h) * 0.03 + 8);
    const sc = Math.max(1e-6, Math.min((w - pad) / 5200, (h - pad) / 3000)), m = 1.44, cell = 2.4 / sc, W0 = w / sc * m, H0 = h / sc * m;
    const x = Math.max(b.minX - 120, Math.min(b.maxX + 120, P.x)), z = Math.max(b.minZ - 120, Math.min(b.maxZ + 120, P.z));
    return { x: x, z: z, w: W0, h: H0, cell: cell };
  }
  const hereFits = function (J, q) { return !!J && Math.abs((J.x0 + J.x1) / 2 - q.x) < q.w * 0.11 && Math.abs((J.z0 + J.z1) / 2 - q.z) < q.h * 0.11 && Math.abs((J.x1 - J.x0) / q.w - 1) < 0.02 && Math.abs((J.z1 - J.z0) / q.h - 1) < 0.02; };
  function namesAhead(L, ms) {
    if (!L.spotsSteps) { nameAt.key = L.ver; nameAt.at = []; nameAt.spots = L.spots(); return true; }
    const until = performance.now() + ms;
    if (AHEAD.nameKey !== L.ver) { AHEAD.nameKey = L.ver; AHEAD.names = L.spotsSteps(); }
    let r; do r = AHEAD.names.next(); while (!r.done && performance.now() < until);
    if (r.done) { nameAt.key = L.ver; nameAt.at = []; nameAt.spots = r.value; AHEAD.nameKey = ""; }
    return !!r.done;
  }
  // what the first look needs, before anything else: true if it is all there
  function first(until, now, b, ms) {
    if (!hereAhead(b, until, now)) return false;
    const L = lands(); if (L && L.spotsSteps && nameAt.key !== L.ver) { namesAhead(L, ms); return false; }
    if (countriesShown() && !borderPaths) { countryPaths(); return false; }
    return !prepStep();
  }

  /* THE FIRST PICTURE IS DRAWN BEFORE HE ASKS FOR IT. Opening the map was one frame of 227 to 270 ms on a phone (24 Dec 2026):
     its page laid out for the first time, the names' room worked out, everything drawn, and all of that painted by the browser
     before it could show any of it. Now the chart lies ready on its own canvas, laid out but invisible (css/hud.css), drawn a
     piece a frame as he would find it, without whatever moves; opening shows it and puts him on it, and as long as he does not move
     it, that is all there is to draw (BASE). It is drawn again when he has gone a tenth of the chart's width, once he is slow and the
     frames are easy. One canvas (4 MB on a phone) stays for it; the ink plate and the rest go with the map as they did. */
  const PREP = { ok: false, it: null, p: null, view: null, size: "", here: null, map: "", at: 0, x: 0, z: 0, wait: 0 };
  const PREP_PX = 56;                                                  // so far he may be from the middle of it when it opens
  function prepFits() {
    if (!PREP.ok && !PREP.it || PREP.size !== sizeKey() || PREP.A !== TERR.A || PREP.which !== mode()) return false;
    const v = map.view, z = v.z, ox = v.ox, oz = v.oz, f = v.fitted;
    setCityView(false); const w = Object.assign({}, map.view); v.z = z; v.ox = ox; v.oz = oz; v.fitted = f;
    const q = PREP.view, sc = PREP.sc;
    return Math.abs(w.z / q.z - 1) < 0.08 && Math.hypot(w.ox - q.ox, w.oz - q.oz) * sc < PREP_PX;
  }
  function prepStep() {                                                // true: it did something
    if (map.active || PICK || mode() !== "city" || !TERR.T || !(CBZ.player && CBZ.player.pos)) return false;
    const t = performance.now();
    if (!PREP.it) {
      if (t < PREP.wait) return false; PREP.wait = t + 500;
      const P = CBZ.player.pos, far = PREP.seen ? Math.hypot(P.x - PREP.seen.x, P.z - PREP.seen.z) : 0; PREP.seen = { x: P.x, z: P.z };
      if (SIZE.key !== sizeKey()) { measureSize(); return true; }
      if (PREP.ok && PREP.map === TERR.key && PREP.here === TERR.here && prepFits() && t - PREP.at < 240000) return false;
      if (far > 6 && PREP.at) return false;                             // (driving, flying: it would be old before it is done)
      LAY = SIZE.LAY; W = LAY.W; H = LAY.H; S = LAY.S; PAD = Math.round(Math.min(W, H) * 0.03 + 8);
      if (cv.width !== LAY.bw || cv.height !== LAY.bh) { cv.width = LAY.bw; cv.height = LAY.bh; }
      setCityView(false);
      PREP.ok = false; PREP.view = Object.assign({}, map.view); PREP.size = SIZE.key; PREP.A = TERR.A; PREP.which = mode(); PREP.map = TERR.key; PREP.here = TERR.here; PREP.it = drawSteps();
    }
    Object.assign(map.view, PREP.view); TERR.detail = PREP.here; still = true;
    try { if (PREP.it.next().done) { PREP.it = null; PREP.ok = true; PREP.at = t; PREP.p = map.projection; PREP.sc = PREP.p.sc; } }
    catch (e) { PREP.it = null; PREP.at = t; PREP.wait = t + 60000; console.error("[map ahead: picture]", e); }
    finally { still = false; TERR.detail = null; }
    if (map.projection) PREP.sc = map.projection.sc;
    return true;
  }
  // the map opens: is the picture good? What is still missing of it is drawn now
  function prepTake() {
    if (PICK || launcherContext() || !prepFits()) { PREP.ok = false; PREP.it = null; return false; }
    if (PREP.it) { still = true; TERR.detail = PREP.here; Object.assign(map.view, PREP.view); try { while (!PREP.it.next().done); } catch (e) { PREP.it = null; return false; } finally { still = false; } PREP.it = null; }
    PREP.ok = false;                                                    // (from now on it is the live one)
    Object.assign(map.view, PREP.view); LAY = SIZE.LAY; const p = map.projection = makeProjection(boundsFor(mode()));
    baseKeep(p); ctx.setTransform(S, 0, 0, S, 0, 0); marks(p);
    drawWords(mode(), frontier(), false);
    return true;
  }
  // the piece he will see first: painted, or there is none to paint (true); else a little more of it is painted now (false)
  function hereAhead(b, until, now) {
    const q = terrainHere(b);
    if (!q || !TERR.world || !(TERR.world.dx > q.cell) || hereFits(TERR.here, q)) return true;
    if (!hereFits(AHEAD.here, q)) AHEAD.here = terrainJob(q.x - q.w / 2, q.z - q.h / 2, q.x + q.w / 2, q.z + q.h / 2, Math.round(q.w / q.cell), Math.round(q.h / q.cell));
    const J = AHEAD.here;
    if (!J.checked) { J.checked = true; openingTerrain(J,q); }
    if (J.done || terrainRows(J, TERR.T, until, now)) { J.detail = true; TERR.here = terrainCanvas(J); AHEAD.here = null; }
    return false;
  }
  function terrainAhead(ms) {
    const A = CBZ.city && CBZ.city.arena;
    if (mode() !== "city" || !A || !A.mapTerrain || AHEAD.bad === A) return false;
    if (countriesShown() && CBZ.countriesReady && !CBZ.countriesReady()) return false;          // (city/borders.js has its own share of the frame)
    const now = function () { return performance.now(); }, until = now() + ms, b = boundsFor("city"), key = terrainKey(A);
    try {
      let S = AHEAD.S;
      if (S && (S.A !== A || S.key !== key)) S = AHEAD.S = null;
      if (!S && (TERR.A !== A || TERR.key !== key || !TERR.T)) { S = AHEAD.S = terrainSet(A, b); if (!S.T) { AHEAD.S = null; AHEAD.bad = A; } return true; }
      if (S) {
        if (!S.coarse.cv) { if (terrainRows(S.coarse, S.T, until, now)) { terrainCanvas(S.coarse); if (TERR.A !== A) terrainTake(S, false); } return true; }
        if (TERR.T === S.T && TERR.A === A && !first(until, now, b, ms)) return true;
        if (!S.world.cv) { if (terrainRows(S.world, S.T, until, now)) { terrainCanvas(S.world); terrainTake(S, true, TERR.T === S.T ? TERR.here : null); AHEAD.S = null; } return true; }
        AHEAD.S = null;                                                                          // (an open map has finished it)
      }
      if (!first(until, now, b, ms)) return true;
      if (TERR.world && !TERR.world.cv) {                                                         // (begun by an early opening: go on with it)
        if (terrainRows(TERR.world, TERR.T, until, now)) { terrainCanvas(TERR.world); terrainDone(); } return true;
      }
      // where the names could stand
      const L = lands();
      if (L && L.spotsSteps && nameAt.key !== L.ver) { namesAhead(L, ms); return true; }
      // the key's little pictures, one a frame
      if (AHEAD.icons < KEY_ICONS.length) { iconDataURL(KEY_ICONS[AHEAD.icons++]); return true; }
      if (countriesShown() && !borderPaths) { countryPaths(); return true; }
    } catch (e) { AHEAD.S = AHEAD.here = null; AHEAD.bad = A; console.error("[map ahead]", e); }
    return false;
  }
  function terrainDone() { ink.key = ""; map._terrainTick = (map._terrainTick || 0) + 1; for (let i = TERR.queue.length - 1; i >= 0; i--) if (TERR.queue[i].cv) TERR.queue.splice(i, 1); }
  function terrainTake(S, whole, here) {
    TERR.A = S.A; TERR.key = S.key; TERR.T = S.T; TERR.coarse = S.coarse; TERR.world = S.world; TERR.detail = TERR.pending = null; TERR.here = here || null; TERR.queue.length = 0; if (whole) terrainDone();
  }
  const KEY_ICONS = ["home", "mission", "town", "chopper", "seen", "hospital", "bank", "guns", "gas", "casino", "carlot", "food", "board", "lot", "land", "estate", "fort", "sealed"];
  if (CBZ.onAlways) CBZ.onAlways(96.2, function () {
    if (map.active || !CBZ.game || CBZ.game.state !== "playing" || CBZ.cardUp || AHEAD.rest-- > 0) return;
    const netActive = !!(CBZ.net && CBZ.net.active);
    if (CBZ.frameWorkMs > (netActive ? 8 : 10) || (CBZ.stepLoad && CBZ.stepLoad() >= 1)) return;
    const l = CBZ.stepLoadStats ? CBZ.stepLoadStats().load : 0;
    const busyRoom = netActive && CBZ.frameWorkMs > 6;
    if ((l > 1 || busyRoom) && (++AHEAD.n & 3)) return;       // (a crowded frame gives a quarter)
    // (until the first picture is there, twice as much in an easy frame)
    if (!terrainAhead((PHONE ? 0.8 : 1) * (PREP.at || l > 0 || busyRoom ? 1 : 2.2))) AHEAD.rest = 30;
  });
  // the key's pictures, and how big the page makes it
  if (CBZ.beforePlay) CBZ.beforePlay(function* () {
    while (AHEAD.icons < KEY_ICONS.length) { iconDataURL(KEY_ICONS[AHEAD.icons++]); yield; }
    if (map.active || !panMode()) return;
    if (legend) setLegend(keyHTML(mode(), frontier())); yield; if (map.active) return;
    root.classList.toggle("key-open", map._keyOpen); if (zoomWrap) zoomWrap.style.display = (!CBZ.CONFIG || CBZ.CONFIG.MAP_ZOOM_BUTTONS !== false) ? "" : "none";
    measureSize();
  });
  if (CBZ.beforePlay) CBZ.beforePlay(function* () {
    if (countriesShown() && CBZ.countriesAhead && !CBZ.countriesReady()) yield* CBZ.countriesAhead();
    for (let i = 0; i < 400 && !(TERR.coarse && TERR.coarse.cv && TERR.A === (CBZ.city && CBZ.city.arena)); i++) { if (!terrainAhead(5)) return; yield; }
    // (the first picture, behind everybody else who wants something made before the game)
    CBZ.beforePlay(function* () { for (let i = 0; i < 900 && !PREP.ok && !map.active; i++) { if (!terrainAhead(8)) return; yield; } });
  });
  map.ahead = function () { return { coarse: !!(TERR.coarse && TERR.coarse.cv), world: !!(TERR.world && TERR.world.cv), here: !!TERR.here, rows: AHEAD.S && AHEAD.S.world ? AHEAD.S.world.row + "/" + AHEAD.S.world.rows : null }; };
  // the sharpened view: asked for once the view has held still, at ~2.6 px a
  // sample over the view and a margin round it, when the world pass is soft here
  function terrainWantDetail(p) {
    const base = TERR.world && TERR.world.done ? TERR.world : TERR.coarse;
    if (!base || !TERR.T) return;
    if (base.dx * p.sc <= 2.4) { TERR.detail = null; return; }       // the world pass is sharp enough here
    const step = 2.4;
    // a pass (done or under way) that covers this view at about this sharpness will do
    const fits = function (J) {
      if (!J) return false;
      const cell = J.dx * p.sc;
      return J.x0 <= p.wx(0) && J.x1 >= p.wx(W) && J.z0 <= p.wz(0) && J.z1 >= p.wz(H) && cell >= step * 0.7 && cell <= step * 1.6;
    };
    if (fits(TERR.pending) || (!TERR.pending && fits(TERR.detail))) return;
    if (fits(TERR.here)) { TERR.detail = TERR.here; TERR.pending = null; ink.key = ""; return; }
    const m = 0.22, vx0 = p.wx(-W * m), vx1 = p.wx(W * (1 + m)), vz0 = p.wz(-H * m), vz1 = p.wz(H * (1 + m));
    const cols = Math.round(W * (1 + 2 * m) / step), rows = Math.round(H * (1 + 2 * m) / step);
    const job = terrainJob(vx0, vz0, vx1, vz1, cols, rows);
    job.detail = true;
    for (let i = TERR.queue.length - 1; i >= 0; i--) if (TERR.queue[i].detail) TERR.queue.splice(i, 1);
    TERR.queue.unshift(job);   // the view you are looking at first
    TERR.pending = job;
    TERR.jobs = (TERR.jobs || 0) + 1;
    terrainPump();
  }
  function terrainPump() {
    if (TERR.raf || !TERR.queue.length && (!TERR.A || TERR.key === terrainKey(TERR.A))) return;
    const tick = function () {
      TERR.raf = 0;
      if (!map.active) return;
      if (!TERR.queue.length) { if (TERR.key !== terrainKey(TERR.A) && terrainAhead(PHONE ? 4 : 6)) TERR.raf = requestAnimationFrame(tick); return; }
      const now = function () { return performance.now(); };
      const until = now() + (PHONE ? 6 : 9);
      while (TERR.queue.length && now() < until) {
        const job = TERR.queue[0];
        let done = false;
        try { done = terrainRows(job, TERR.T, until, now); } catch (e) { done = true; job.failed = true; }
        if (!done) break;
        TERR.queue.shift();
        if (!job.failed) {
          terrainCanvas(job);
          if (job.detail) { if (TERR.pending === job) { TERR.detail = job; TERR.pending = null; } }
          ink.key = "";   // the coastline ink reads the newest pass
          map._terrainTick = (map._terrainTick || 0) + 1;
        }
      }
      if (TERR.queue.length) TERR.raf = requestAnimationFrame(tick);
    };
    TERR.raf = requestAnimationFrame(tick);
  }
  // the ground for this view: the best finished passes, drawn smoothed
  function drawTerrain(p) {
    const k = p.sc;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high";
    const put = function (job) {
      if (!job || !job.cv) return;
      ctx.drawImage(job.cv, p.x(job.x0), p.z(job.z0), (job.x1 - job.x0) * k, (job.z1 - job.z0) * k);
    };
    put(TERR.world && TERR.world.cv ? TERR.world : TERR.coarse);
    if (TERR.detail && TERR.detail.cv) put(TERR.detail);
    ctx.restore();
  }
  /* THE SAME GROUND FOR THE RADAR (city/hud.js), a piece of it round him: 72 samples a side, a few rows a call, and a new piece
     when he nears the edge of the old one. -> { cv, x0, z0, w } or null (no countries here, or not ready yet) */
  const RAD = { cur: null, job: null, T: null, key: "" };
  map.ground = function (x, z, R) {
    const L = lands(), A = CBZ.city && CBZ.city.arena; if (!L || !A || !A.mapTerrain) return null;
    const key = L.ver + ":" + Math.round(R / 20); if (RAD.key !== key || RAD.A !== A) { RAD.key = key; RAD.A = A; RAD.T = terrainSampler(A); RAD.job = null; }
    const w = R * 3.2, c = RAD.cur, off = c ? Math.max(Math.abs(x - c.x0 - c.w / 2), Math.abs(z - c.z0 - c.w / 2)) : 1e9;
    if (RAD.job && Math.max(Math.abs(x - RAD.job.x0 - w / 2), Math.abs(z - RAD.job.z0 - w / 2)) > w / 2 - R) RAD.job = null;
    if (!RAD.job && (!c || c.key !== key || off > R * 0.3)) RAD.job = terrainJob(x - w / 2, z - w / 2, x + w / 2, z + w / 2, 72, 72);
    if (RAD.job) {
      const now = function () { return performance.now(); };
      if (terrainRows(RAD.job, RAD.T, now() + 0.6, now)) { const J = terrainCanvas(RAD.job); RAD.job = null; RAD.cur = { cv: J.cv, x0: J.x0, z0: J.z0, w: w, key: key }; }
    }
    const q = RAD.cur; return q && x - R >= q.x0 && x + R <= q.x0 + q.w && z - R >= q.z0 && z + R <= q.z0 + q.w ? q : null;
  };
  // the sharpest finished pass that covers the view (its coastline is the one inked)
  function terrainBest(p) {
    const D = TERR.detail;
    if (D && D.cv && D.x0 <= p.wx(0) && D.x1 >= p.wx(W) && D.z0 <= p.wz(0) && D.z1 >= p.wz(H)) return D;
    return TERR.world && TERR.world.cv ? TERR.world : TERR.coarse;
  }

  // pass 1 (UNDER): shadow + shallow-water halo for every landmass FIRST, so
  // no island's glow smears over a neighbour's finished land.
  function paintLandUnder(rg, p) {
    const path = coastPath(rg, p);
    ctx.save();
    ctx.translate(3, 4);
    ctx.fillStyle = "rgba(2,8,14,.42)";
    ctx.fill(path);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = "rgba(110,190,215,.06)"; ctx.lineWidth = 26; ctx.stroke(path);
    ctx.strokeStyle = "rgba(130,205,230,.10)"; ctx.lineWidth = 12; ctx.stroke(path);
    ctx.restore();
  }
  // pass 2 (TOP): the land itself — gradient fill, inner beach ring, biome
  // texture, then coastline + surf strokes.
  function paintLandTop(rg, p, biome) {
    const path = coastPath(rg, p), pal = biomePal(biome), g = regionGeo(rg);
    const grad = ctx.createLinearGradient(p.x(g.cx - g.hx), p.z(g.cz - g.hz), p.x(g.cx + g.hx), p.z(g.cz + g.hz));
    grad.addColorStop(0, shade(pal.fill, 0.14));
    grad.addColorStop(1, shade(pal.fill, -0.16));
    ctx.fillStyle = grad;
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    ctx.strokeStyle = "rgba(216,196,140,.42)"; ctx.lineWidth = 8; ctx.stroke(path);   // beach ring just inside the coast
    biomeTexture(rg, p, biome, g);
    ctx.restore();
    ctx.strokeStyle = shade(pal.edge, 0, 0.55); ctx.lineWidth = 2.6; ctx.stroke(path);
    ctx.strokeStyle = "rgba(236,248,255,.5)"; ctx.lineWidth = 1.1; ctx.stroke(path);  // surf line
  }
  // per-biome land detail, drawn clipped inside the coast. Seeded per region,
  // so it never shimmers between bakes.
  function biomeTexture(rg, p, biome, g) {
    const R = makeRng(hashStr((rg.name || biome || "x") + "#tex"));
    const rx = function () { return g.cx + (R() * 2 - 1) * g.hx * 0.92; };
    const rz = function () { return g.cz + (R() * 2 - 1) * g.hz * 0.92; };
    if (biome === "desert") {
      // wind-combed dune crescents in two tones (sun side / shade side)
      for (let i = 0; i < 80; i++) {
        const x = p.x(rx()), y = p.z(rz()), r = 3 + R() * 7;
        ctx.strokeStyle = R() < 0.7 ? "rgba(235,210,150,.13)" : "rgba(70,55,30,.14)";
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.arc(x, y, r, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      }
    } else if (biome === "forest") {
      for (let i = 0; i < 150; i++) {
        const x = p.x(rx()), y = p.z(rz());
        ctx.fillStyle = R() < 0.5 ? "rgba(30,64,34,.30)" : "rgba(96,150,84,.20)";
        ctx.beginPath(); ctx.arc(x, y, 1 + R() * 1.8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (biome === "snow") {
      const sg = ctx.createRadialGradient(p.x(g.cx), p.z(g.cz), 4, p.x(g.cx), p.z(g.cz), Math.max(g.hx, g.hz) * p.sc);
      sg.addColorStop(0, "rgba(255,255,255,.34)"); sg.addColorStop(1, "rgba(255,255,255,.04)");
      ctx.fillStyle = sg;
      ctx.fillRect(p.x(g.cx - g.hx), p.z(g.cz - g.hz), g.hx * 2 * p.sc, g.hz * 2 * p.sc);
      for (let i = 0; i < 46; i++) {   // little ridge/peak marks
        const x = p.x(rx()), y = p.z(rz());
        ctx.strokeStyle = "rgba(160,180,205,.35)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x - 3, y + 1.5); ctx.lineTo(x, y - 2); ctx.lineTo(x + 3, y + 1.5); ctx.stroke();
      }
    } else if (biome === "farmland") {
      // patchwork field strips + hedgerows
      const step = 16;
      for (let wz = g.cz - g.hz; wz < g.cz + g.hz; wz += step) {
        ctx.fillStyle = ((wz / step) | 0) % 2 ? "rgba(205,185,95,.10)" : "rgba(120,145,60,.10)";
        ctx.fillRect(p.x(g.cx - g.hx), p.z(wz), g.hx * 2 * p.sc, step * p.sc);
      }
      for (let i = 0; i < 12; i++) {
        const x = p.x(g.cx + (R() * 2 - 1) * g.hx * 0.9);
        ctx.strokeStyle = "rgba(50,70,35,.22)"; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x, p.z(g.cz - g.hz * (0.3 + R() * 0.6))); ctx.lineTo(x, p.z(g.cz + g.hz * (0.3 + R() * 0.6))); ctx.stroke();
      }
    } else if (biome === "speedway") {
      // the island IS a racetrack — draw its ring + start/finish gate
      const cx = p.x(g.cx), cy = p.z(g.cz), r = g.hx * 0.62 * p.sc, half = Math.max(2, g.hx * 0.085 * p.sc);
      ctx.strokeStyle = "rgba(26,30,38,.72)"; ctx.lineWidth = half * 2;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "rgba(235,240,248,.35)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, r - half, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, r + half, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "rgba(240,244,250,.55)";
      ctx.fillRect(cx - 2, cy - r - half, 4, half * 2);
    } else if (biome === "racecourse") {
      // the oval itself, as wide as it is, and the finish across it
      const C = CBZ.courses && CBZ.courses[g.course], L = C && C.line && C.line();
      if (L) { ctx.strokeStyle = C.surface === "sand" ? "#c9b184" : "#8a6a4c"; ctx.lineWidth = Math.max(1.6, C.width * p.sc); ctx.lineJoin = "round"; ctx.beginPath(); L.forEach((q, i) => ctx[i ? "lineTo" : "moveTo"](p.x(q[0]), p.z(q[1]))); ctx.closePath(); ctx.stroke(); const a = C.at(0, 0, {}), b = C.at(0, C.width, {}); ctx.strokeStyle = "rgba(240,244,250,.8)"; ctx.lineWidth = Math.max(1, 2 * p.sc); ctx.beginPath(); ctx.moveTo(p.x(a.x), p.z(a.z)); ctx.lineTo(p.x(b.x), p.z(b.z)); ctx.stroke(); }
    } else if (biome === "airport") {
      const cx = p.x(g.cx), cy = p.z(g.cz), len = g.hx * 1.35 * p.sc, wid = Math.max(4, g.hz * 0.16 * p.sc);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.12);
      ctx.fillStyle = "rgba(30,34,42,.7)"; ctx.fillRect(-len / 2, -wid / 2, len, wid);
      ctx.strokeStyle = "rgba(240,244,250,.4)"; ctx.lineWidth = 1.4; ctx.setLineDash([7, 7]);
      ctx.beginPath(); ctx.moveTo(-len / 2 + 4, 0); ctx.lineTo(len / 2 - 4, 0); ctx.stroke();
      ctx.setLineDash([]); ctx.restore();
    } else if (biome === "military") {
      for (let i = 0; i < 26; i++) {   // camo blotches
        const x = p.x(rx()), y = p.z(rz()), r2 = 2 + R() * 5;
        ctx.fillStyle = R() < 0.5 ? "rgba(60,72,40,.25)" : "rgba(35,42,26,.25)";
        ctx.beginPath(); ctx.arc(x, y, r2, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // urban (city/commerce/default): quiet tonal blocks so the concrete
      // isn't one dead flat — roads and lots draw the real detail on top.
      for (let i = 0; i < 34; i++) {
        const x = p.x(rx()), y = p.z(rz()), w2 = (4 + R() * 16) * p.sc, d2 = (4 + R() * 16) * p.sc;
        ctx.fillStyle = R() < 0.5 ? "rgba(255,255,255,.025)" : "rgba(0,0,0,.05)";
        ctx.fillRect(x - w2 / 2, y - d2 / 2, w2, d2);
      }
    }
  }
  // the sea: depth gradient + a fixed field of pre-seeded wave glyphs (seeded,
  // not Math.random-per-frame, so the water doesn't shimmer at the 12fps redraw).
  const WAVES = (function () { const R = makeRng(52413), a = []; for (let i = 0; i < 110; i++) a.push({ x: R(), y: R(), r: 3 + R() * 6 }); return a; })();
  function drawOcean() {
    const og = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, Math.max(W, H) * 0.62);
    og.addColorStop(0, "#16374f");
    og.addColorStop(0.7, "#0f2a3e");
    og.addColorStop(1, "#0a1f30");
    ctx.fillStyle = og; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(170,215,235,.055)"; ctx.lineWidth = 1;
    for (const wv of WAVES) {
      const x = wv.x * W, y = wv.y * H;
      ctx.beginPath(); ctx.arc(x, y, wv.r, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + wv.r * 1.7, y, wv.r * 0.7, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke();
    }
  }
  // chart furniture: vignette, compass rose, scale bar.
  function drawVignette() {
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.30)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
  function drawCompassRose() {
    const cx = LAY ? LAY.compass.x : W - 46, cy = LAY ? LAY.compass.y : 48, r = LAY ? LAY.compass.r : 24;
    ctx.save();
    ctx.strokeStyle = "rgba(223,240,255,.35)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {   // 8-point star: long cardinals, short diagonals
      const a = i * Math.PI / 4 - Math.PI / 2, len = i % 2 ? r * 0.4 : r * 0.92, wid = i % 2 ? 2.4 : 3.6;
      ctx.fillStyle = i % 2 ? "rgba(160,190,210,.5)" : "rgba(228,242,255,.85)";
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      ctx.lineTo(cx + Math.cos(a + Math.PI / 2) * wid, cy + Math.sin(a + Math.PI / 2) * wid);
      ctx.lineTo(cx + Math.cos(a - Math.PI / 2) * wid, cy + Math.sin(a - Math.PI / 2) * wid);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = "#ffd451"; ctx.font = "800 12px Fredoka, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("N", cx, cy - r - 5); stats.furniture++;
    ctx.restore();
  }
  function drawScaleBar(p) {
    let m = 100;
    for (const cand of [25, 50, 100, 200, 400, 800, 1600, 3200, 6400, 12800]) { m = cand; if (cand * p.sc >= 70) break; }
    const px = m * p.sc, x0 = (LAY ? LAY.scale.x : W - 22) - px - 42, y0 = LAY ? LAY.scale.y : H - 24, seg = px / 4;
    ctx.save();
    ctx.fillStyle = "rgba(8,16,24,.55)";
    ctx.fillRect(x0 - 8, y0 - 18, px + 50, 30);
    for (let i = 0; i < 4; i++) {   // classic alternating survey bar
      ctx.fillStyle = i % 2 ? "rgba(230,240,250,.85)" : "rgba(40,52,64,.9)";
      ctx.fillRect(x0 + seg * i, y0 - 3, seg, 5);
    }
    ctx.strokeStyle = "rgba(230,240,250,.7)"; ctx.lineWidth = 1;
    ctx.strokeRect(x0, y0 - 3, px, 5);
    ctx.fillStyle = "rgba(230,240,250,.85)"; ctx.font = "700 10px Fredoka, sans-serif"; ctx.textAlign = "left";
    ctx.fillText(m >= 1000 ? (m / 1000) + " km" : m + " m", x0 + px + 7, y0 + 2); stats.furniture++;
    ctx.restore();
  }
  // Only explicitly named links are links. `pad<=1` used to misclassify the
  // continent's five underlay bands as roads, creating the giant grey/yellow
  // bars seen on the map.
  function isLink(rg) { return /causeway|bridge|link/i.test(rg.name || ""); }
  // THE ONE "what does the map call this region" answer. A region is lettered
  // only if it is a PLACE: a strip of road filed as land (`road: true`, a
  // causeway, a bridge, a highway link), the continent underlay and anything
  // that opted out get nothing. ID_LIKE is the last guard: a name that reads
  // like a builder's index ("Approach 2", "Link 3", "segment 4", "(2)",
  // snake_case) is an internal key that leaked, never a place name, so it is
  // dropped here even if some future builder files it. Shared with the
  // president's country map (CBZ.mapPlaceName) and tools/map-labels-check.mjs.
  // ("Route 9" and "Station 9" are real names: a bare trailing number is fine,
  //  an index on a part-of-a-road word is not.)
  function idLike(s) {
    s = String(s || "");
    return /\b(approach|link|leg|seg|segment|stub|spur|ramp|section|piece)\s*#?\d+\b/i.test(s) ||
      /\b(leg|seg|stub)\b/i.test(s) ||                 // never words a place is called
      /#\d|\(\d+\)|_/.test(s) ||                        // "#3", "(2)", snake_case
      /\b[a-z]+[A-Z]\w*/.test(s) ||                     // camelCase keys
      /[—·]/.test(s);                         // signage law: no em dash, no middle dot
  }
  function placeLabel(rg) {
    if (!rg || rg.road || rg.underlay || rg.mapLabel === false || isLink(rg)) return "";
    const name = String(rg.name || rg.biome || "").trim();
    if (!name || idLike(name)) return "";
    return name;
  }
  CBZ.mapPlaceName = placeLabel;
  CBZ.mapLabelIdLike = idLike;
  function regionCentroid(rg) {
    if (rg.kind === "circle") return { x: rg.cx, z: rg.cz };
    return { x: (rg.minX + rg.maxX) * 0.5, z: (rg.minZ + rg.maxZ) * 0.5 };
  }
  function fillRegion(rg, p, color) {
    ctx.fillStyle = color;
    if (rg.kind === "circle") { ctx.beginPath(); ctx.arc(p.x(rg.cx), p.z(rg.cz), rg.r * p.sc, 0, Math.PI * 2); ctx.fill(); }
    else ctx.fillRect(p.x(rg.minX), p.z(rg.minZ), (rg.maxX - rg.minX) * p.sc, (rg.maxZ - rg.minZ) * p.sc);
  }
  function strokeRegion(rg, p, color, w) {
    ctx.strokeStyle = color; ctx.lineWidth = w || 1.5;
    if (rg.kind === "circle") { ctx.beginPath(); ctx.arc(p.x(rg.cx), p.z(rg.cz), rg.r * p.sc, 0, Math.PI * 2); ctx.stroke(); }
    else ctx.strokeRect(p.x(rg.minX), p.z(rg.minZ), (rg.maxX - rg.minX) * p.sc, (rg.maxZ - rg.minZ) * p.sc);
  }
  // ---- ROUNDED land helpers: soften the hard rectangles so islands read like
  // shaped landmasses, not boxes. Circles are already round, so these only round
  // rects (radius ~ 12% of the shorter on-screen edge, clamped). r128's
  // ctx.roundRect is used when present, with a manual arc fallback.
  function roundRectPath(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function landRadius(rg, p) {
    const w = (rg.maxX - rg.minX) * p.sc, h = (rg.maxZ - rg.minZ) * p.sc;
    return Math.max(4, Math.min(w, h) * 0.12);
  }
  function fillRegionRounded(rg, p, color) {
    if (rg.kind === "circle") return fillRegion(rg, p, color);
    ctx.fillStyle = color;
    roundRectPath(p.x(rg.minX), p.z(rg.minZ), (rg.maxX - rg.minX) * p.sc, (rg.maxZ - rg.minZ) * p.sc, landRadius(rg, p));
    ctx.fill();
  }
  function strokeRegionRounded(rg, p, color, w) {
    if (rg.kind === "circle") return strokeRegion(rg, p, color, w);
    ctx.strokeStyle = color; ctx.lineWidth = w || 1.5;
    roundRectPath(p.x(rg.minX), p.z(rg.minZ), (rg.maxX - rg.minX) * p.sc, (rg.maxZ - rg.minZ) * p.sc, landRadius(rg, p));
    ctx.stroke();
  }

  // ---- HIGHWAY CASING: draw a link region (causeway/bridge) as a real ROAD —
  // a line down its long axis, stroked twice (dark casing + light asphalt) with
  // round caps so it reads as connected tarmac, plus a dashed yellow centerline.
  // Endpoints are pushed ~extend world-units past the rect toward the land each
  // end touches, so the highway visibly meets both shores instead of floating.
  // (ax,az)-(bx,bz) are WORLD coords; widthWorld = the road's world width.
  function drawHighway(ax, az, bx, bz, widthWorld, p, dashed) {
    const x1 = p.x(ax), y1 = p.z(az), x2 = p.x(bx), y2 = p.z(bz);
    const wide = Math.max(5, widthWorld * p.sc);
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(20,28,36,.85)"; ctx.lineWidth = wide;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = "rgba(150,160,176,.95)"; ctx.lineWidth = wide * 0.65;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (dashed !== false && wide > 9) {
      ctx.strokeStyle = "rgba(240,210,90,.5)"; ctx.lineWidth = Math.max(1, wide * 0.06);
      ctx.setLineDash([6, 7]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    ctx.restore();
  }
  // a link region's centerline endpoints (midpoints of its two short edges) +
  // its short-axis world width. Returns {ax,az,bx,bz,wWorld,horiz}.
  function linkAxis(rg) {
    if (rg.kind === "circle") {
      return { ax: rg.cx - rg.r, az: rg.cz, bx: rg.cx + rg.r, bz: rg.cz, wWorld: rg.r * 2, horiz: true };
    }
    const w = rg.maxX - rg.minX, h = rg.maxZ - rg.minZ, cx = (rg.minX + rg.maxX) / 2, cz = (rg.minZ + rg.maxZ) / 2;
    if (w >= h) return { ax: rg.minX, az: cz, bx: rg.maxX, bz: cz, wWorld: h, horiz: true };
    return { ax: cx, az: rg.minZ, bx: cx, bz: rg.maxZ, wWorld: w, horiz: false };
  }
  // push a causeway endpoint outward (away from the region centre) until it
  // lands on the nearest non-link land region / the mainland — so the highway
  // visibly TOUCHES the shore it connects. Falls back to a fixed extension.
  function snapEndpointToLand(ex, ez, cx, cz, regions, mainland) {
    let dx = ex - cx, dz = ez - cz; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    let best = null, bestT = Infinity;
    const cands = (regions || []).filter(function (r) { return !isLink(r) && !r.underlay; });
    if (mainland) cands.push(mainland);
    for (const r of cands) {
      // march outward a short way to find where this ray first hits a landmass
      for (let t = 0; t <= 60; t += 2) {
        const px = ex + dx * t, pz = ez + dz * t;
        const hit = r.kind === "circle"
          ? Math.hypot(px - r.cx, pz - r.cz) <= r.r + (r.pad || 2)
          : (px >= r.minX - (r.pad || 2) && px <= r.maxX + (r.pad || 2) && pz >= r.minZ - (r.pad || 2) && pz <= r.maxZ + (r.pad || 2));
        if (hit) { if (t < bestT) { bestT = t; best = { x: px, z: pz }; } break; }
      }
    }
    if (best) return best;
    return { x: ex + dx * 6, z: ez + dz * 6 };   // fallback: small fixed nudge onto the gap
  }

  function poiInfo(lot) {
    const b = lot.building; if (!b) return null;
    const home = CBZ.game.cityHome;
    if ((home && home.lot === lot) || (b.home && (b.home.owned || CBZ.cityHomeLives && CBZ.cityHomeLives(lot)))) {       // (or by the week: city/zillow.js)
      const hn = (b.home && b.home.name) || b.name || "Home";
      return { color: "#39ff88", label: hn === "Home" || hn === "HOME" ? "Home" : ("Home / " + hn), key: true };
    }
    const k = (b.shop && b.shop.kind) || lot.kind;
    if (POI_KINDS[k]) return { color: POI_KINDS[k], label: b.name || k };
    return null;
  }
  // A point of interest. With MAP_ICONS_V2 it is a PICTOGRAM badge (kind at a
  // glance); with the flag off it falls back to the old colour-only diamond, so
  // the revert really is one line.
  function drawPoi(x, z, p, color, label, key, kind) {
    const mx = p.x(x), mz = p.z(z), s = key ? 7 : 5;
    if (ICONS_V2() && !bakeMode) {   // never bake a fixed-size glyph onto a zoom-scaled plate
      drawIcon(ctx, mx, mz, kind || (key ? "home" : "_default"), { size: key ? 8.5 : 7, tier: !!key, color: kind ? null : color });
      stats.icons++;
      if (label) mapLabel(label, mx, mz - (key ? 12 : 10), { size: key ? 12 : 10, fill: key ? "#bfffd9" : "rgba(244,250,255,.96)", force: true });
      return;
    }
    ctx.fillStyle = color; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(mx, mz - s); ctx.lineTo(mx + s, mz); ctx.lineTo(mx, mz + s); ctx.lineTo(mx - s, mz); ctx.closePath();
    ctx.fill(); ctx.stroke();
    stats.icons++;
    if (label) {
      mapLabel(label, mx, mz - s - 3, { size: key ? 12 : 10, fill: key ? "#bfffd9" : "rgba(244,250,255,.96)", force: true });
    }
  }
  function drawPois(lots, p) {
    for (const lot of lots || []) { const info = poiInfo(lot); if (info) drawPoi(lot.cx, lot.cz, p, info.color, info.label, info.key); }
  }
  // glyph-only POIs (the legacy MAP_V2 = false chart; labels are decluttered apart)
  function drawPoiGlyphs(lots, p) {
    for (const lot of lots || []) { const info = poiInfo(lot); if (info) drawPoi(lot.cx, lot.cz, p, info.color, "", info.key); }
  }
  // ---- LOD + DECLUTTERED POI GLYPHS (MAP_V2) -------------------------------
  // WHY: drawing all ~180 shops at fit-zoom is a rainbow "measles map". So we
  // TIER by zoom (the design-ref LOD rule): zoomed OUT ⇒ only landmarks
  // (casinos/banks/hospital/civic/venues + your HOME); zoomed IN ⇒ every shop.
  // Then a cheap min-distance dedup drops glyphs that would stack into mush.
  // Landmarks and HOME/casinos never dedup away. Drawn live at fixed size.
  function poiKindOf(lot) {
    const b = lot.building;
    if (CBZ.cityLawOffice && CBZ.cityLawOffice(lot)) return "police";       // (a sheriff's office is a "security" shell)
    return (b && b.shop && b.shop.kind) || lot.kind || null;
  }
  // Screen-space declutter distances. SAME-KIND icons inside MERGE_PX collapse
  // into ONE with a count badge (three pawn shops on a block are one "pawn"
  // pin that says 3, which is more honest than three identical pins). Icons of
  // DIFFERENT kinds inside DROP_PX cannot merge — a bank fused with a hospital
  // would be a lie — so the lower RANK yields instead. Landmarks and your own
  // places never yield.
  const MERGE_PX = 20, DROP_PX = 15;
  function drawCityPoisLive(p, A) {
    const zoomAll = p.sc >= 0.22;   // zoomed in ⇒ reveal ordinary shops too
    const cands = [];
    const collect = (lots) => {
      for (const lot of lots || []) {
        const info = poiInfo(lot); if (!info) continue;
        // Owned homes/plots are drawn at all zoom levels by drawOwnedPlots()
        if (info.key && CBZ.cityPlots && CBZ.cityPlots.ofLot && CBZ.cityPlots.ofLot(lot)) continue;
        const raw = poiKindOf(lot);
        const k = info.key ? "home" : raw;
        const rank = iconSpec(k).r;
        const anchor = info.key || raw === "casino" || rank >= LANDMARK;   // never hidden/deduped
        if (!zoomAll && !anchor) continue;
        const mx = p.x(lot.cx), my = p.z(lot.cz);
        if (mx < -20 || mx > W + 20 || my < -20 || my > H + 20) continue;
        cands.push({ lot: lot, info: info, k: k, raw: raw, rank: rank, anchor: anchor, mx: mx, my: my, count: 1 });
      }
    };
    collect(A.lots); if (A.annex) collect(A.annex.lots); collect((A.venues || []).filter(l => l.course));
    if (!ICONS_V2()) {   // legacy: colour-only diamonds, first-come dedup
      const placed = [];
      const near = (x, y, d) => { for (let i = 0; i < placed.length; i++) { const q = placed[i]; if (Math.abs(q.x - x) < d && Math.abs(q.y - y) < d) return true; } return false; };
      for (const c of cands) {
        if (!c.anchor && near(c.mx, c.my, 9)) continue;
        placed.push({ x: c.mx, y: c.my });
        drawPoi(c.lot.cx, c.lot.cz, p, c.info.color, "", c.info.key || c.raw === "casino");
        if (c.raw === "casino") { ctx.strokeStyle = "rgba(201,162,39,.92)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(c.mx, c.my, 8.5, 0, Math.PI * 2); ctx.stroke(); }
      }
      return;
    }
    // Important first: rank decides who survives a collision, and within a rank
    // the icon nearest the middle of what you are looking at wins.
    const ccx = W / 2, ccy = H / 2;
    cands.sort(function (a, b) {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return (Math.hypot(a.mx - ccx, a.my - ccy) - Math.hypot(b.mx - ccx, b.my - ccy));
    });
    const placed = [];
    for (const c of cands) {
      let merge = null, blocked = false;
      for (let i = 0; i < placed.length; i++) {
        const q = placed[i];
        const d = Math.max(Math.abs(q.mx - c.mx), Math.abs(q.my - c.my));
        if (q.k === c.k) { if (d < MERGE_PX) { merge = q; break; } continue; }
        if (!c.anchor && d < DROP_PX) blocked = true;
      }
      if (merge) { merge.count++; stats.merged++; continue; }
      if (blocked) { stats.merged++; continue; }
      placed.push(c);
    }
    const owns = CBZ.cityOwnsLot;
    for (const c of placed) {
      const tier = c.anchor;
      const s = tier ? 8.5 : 7;
      drawIcon(ctx, c.mx, c.my, c.k, { size: s, tier: tier, count: c.count });
      stats.icons++;
      // the NAME lives here now — registered, not printed
      const bits = [iconSpec(c.k).n];
      if (c.count > 1) bits.push("+" + (c.count - 1) + " more nearby");
      if (owns) { try { if (owns(c.lot)) bits.push("yours"); } catch (e) {} }
      pickAdd(c.mx, c.my, s + 2, c.k, c.info.label || (c.info.key ? "Home" : iconSpec(c.k).n), bits.join(", "), c.lot.cx, c.lot.cz);
    }
  }
  // shared so the corner minimap (city/hud.js) colours shops by the SAME trade
  // palette as the full map — bank=blue, guns=green, hospital=red, HOME=lime…
  map.poi = poiInfo;

  // colour-tint each crew's held blocks, ring its boundary, label its name + drop
  // a diamond on the HQ — so the full map reads as a turf-control map at a glance.
  // O(gangs · lots-held), range-culled by the projection bounds. hex pulled per
  // the contract: '#'+(gang.color>>>0).toString(16) (padded to 6 digits).
  function hex6(c) { return "#" + ("000000" + ((c >>> 0).toString(16))).slice(-6); }
  // The DISTRICT CONTROL board — the city's 9 zones painted by who holds them,
  // like nations on a Risk map. WHY: the meta-goal is "own the city" (districts
  // held), so the map IS the scoreboard, and the coloured borders are the FRONT
  // LINE where turf flips. Fill intensity = control strength; your turf is gold;
  // weakly-held (flipping) districts get a dashed border. Crew HQs sit on top as
  // ringed crests, and a crown marks the takeover leader.
  function drawGangTurf(p) {
    const A = CBZ.city && CBZ.city.arena;
    const zones = CBZ.cityZones ? CBZ.cityZones() : null;
    const leader = CBZ.cityTakeoverLeader ? CBZ.cityTakeoverLeader() : null;
    if (zones && A && zones.length) {
      const zw = (A.maxX - A.minX) / 3, zd = (A.maxZ - A.minZ) / 3;
      for (const z of zones) {
        const isPlayer = z.owner === "player";
        const g = z.owner && !isPlayer && CBZ.cityGangById ? CBZ.cityGangById(z.owner) : null;
        const col = isPlayer ? 0xffd451 : (g ? g.color : 0x46505e);
        const hx = hex6(col), mx = p.x(z.cx), mz = p.z(z.cz);
        // (a planned district is drawn as the ground its lots cover: turf.js z.box)
        const w = (z.box ? z.box.maxX - z.box.minX : zw * 0.97) * p.sc, d = (z.box ? z.box.maxZ - z.box.minZ : zd * 0.97) * p.sc;
        ctx.fillStyle = hx; ctx.globalAlpha = (z.owner ? (0.1 + 0.3 * (z.strength || 0.4)) : 0.05) * (frontier() ? 0.35 : 1);      // (a town keeps its own ground under it)
        ctx.fillRect(mx - w / 2, mz - d / 2, w, d);
        ctx.globalAlpha = z.owner ? 0.72 : 0.22; ctx.strokeStyle = hx; ctx.lineWidth = isPlayer ? 2.6 : 1.6;
        ctx.setLineDash(z.owner && (z.strength || 1) < 0.5 ? [6, 5] : []);
        ctx.strokeRect(mx - w / 2, mz - d / 2, w, d); ctx.setLineDash([]); ctx.globalAlpha = 1;
        // WHO holds it, pinned to the zone's top edge like a flag on the line.
        // Under MAP_ICONS_V2 that is a CREST in the crew's colour (the fill and
        // border already carry the colour; the name is one hover away) — nine
        // district names shouting over the geography was nine labels too many.
        if (z.owner) {
          const who = isPlayer ? "Your turf" : (g ? (g.name || "Crew") : "Contested");
          if (ICONS_V2()) {
            const ty = mz - d / 2 + 11;
            drawIcon(ctx, mx, ty, "hq", { size: 6, color: hx, tier: isPlayer }); stats.icons++;
            pickAdd(mx, ty, 7, "hq", who, (z.name ? z.name + ", " : "") + Math.round((z.strength || 0) * 100) + "% hold",
              p.wx(mx), p.wz(ty));
          } else {
            ctx.textAlign = "center"; ctx.fillStyle = hx; ctx.font = "700 9px Fredoka, sans-serif";
            ctx.fillText(isPlayer ? "★ YOURS" : (g ? (g.name || "").toUpperCase() : "CONTESTED"), mx, mz - d / 2 + 13);
            stats.labels++;
          }
        }
      }
    }
    if (!CBZ.cityGangs) return;
    for (const gang of CBZ.cityGangs) {
      if (!gang || gang.absorbed) continue;
      const col = hex6(gang.isPlayer ? 0xffd451 : gang.color);
      const c = gang.center;
      const hq = (CBZ.cityGangHQ && CBZ.cityGangHQ(gang.id)) || (c && (c.x || c.z) ? { x: c.x, z: c.z } : null);
      if (hq && (hq.x || hq.z)) {
        const mx = p.x(hq.x), mz = p.z(hq.z), s = 8;
        const top = leader && leader.id === gang.id;
        if (ICONS_V2()) {
          drawIcon(ctx, mx, mz, "hq", { size: s, color: col, tier: true }); stats.icons++;
          // the crew holding the most districts (the one to beat) gets the star
          if (top) starGlyph(mx, mz - s - 6, 5.4, "#ffd451", true);
          pickAdd(mx, mz, s + 2, "hq", (gang.name || "Crew") + " HQ",
            (gang.isPlayer ? "Your crew" : "Rival crew") + (top ? ", leading the takeover" : ""), hq.x, hq.z);
        } else {
          ctx.fillStyle = col; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(mx, mz - s); ctx.lineTo(mx + s, mz); ctx.lineTo(mx, mz + s); ctx.lineTo(mx - s, mz); ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.beginPath(); ctx.arc(mx, mz, 2, 0, Math.PI * 2); ctx.fill();
          if (top) { ctx.fillStyle = "#ffd451"; ctx.font = "700 12px Fredoka, sans-serif"; ctx.textAlign = "center"; ctx.fillText("♛", mx, mz - s - 6); }
        }
      }
    }
    // a house you have seen guarded; whose it is once you know (city/gangmansion.js)
    for (const h of CBZ.gangMansion ? CBZ.gangMansion.known() : []) {
      const mx = p.x(h.x), mz = p.z(h.z); drawIcon(ctx, mx, mz, "home", { size: 8, color: h.whose ? hex6(h.gang.color) : "#aeb6c2", tier: true }); stats.icons++;
      pickAdd(mx, mz, 10, "home", h.whose ? (h.gang.bossName || "The boss") + "'s house" : "Guarded house", h.whose ? h.gang.name || "" : h.address || h.name || "", h.x, h.z);
    }
  }

  // ---- THE RACKET MAP (city/racket.js, feature-detected) ------------------
  // Every store paying protection wears its crew's colour as a small badge on
  // top of the lot ink — per STORE, not per district, so the conquest reads
  // at street grain: extort a counter and ITS square flips on this map, in
  // whichever city the store stands (racket state spans every settlement's
  // lots, unlike the mainland-only zone grid above). Drawn over the ink's
  // buildings so the badge sits on the building, hover-labelled through pickAdd like
  // every other live glyph. O(protected stores), range-culled.
  function drawStoreControl(p) {
    if (!CBZ.cityRacketStores) return;
    let stores = null;
    try { stores = CBZ.cityRacketStores(); } catch (e) { return; }
    if (!stores || !stores.length) return;
    for (const s of stores) {
      const lot = s.lot;
      const mx = p.x(lot.cx), mz = p.z(lot.cz);
      if (mx < -20 || mx > W + 20 || mz < -20 || mz > H + 20) continue;
      const col = hex6(s.mine ? 0xffd451 : s.color);
      const sz = Math.max(4, Math.min(11, (lot.w || 16) * p.sc * 0.32));
      ctx.fillStyle = col; ctx.globalAlpha = 0.85;
      ctx.fillRect(mx - sz / 2, mz - sz / 2, sz, sz);
      ctx.globalAlpha = 1; ctx.strokeStyle = "rgba(6,9,14,.85)"; ctx.lineWidth = 1;
      ctx.strokeRect(mx - sz / 2, mz - sz / 2, sz, sz);
      // your stores with money waiting flag it — the map is the collection route
      if (s.mine && s.owed > 0) {
        ctx.fillStyle = "#ffd451"; ctx.font = "700 8px Fredoka, sans-serif"; ctx.textAlign = "center";
        ctx.fillText("$", mx, mz - sz / 2 - 2);
        stats.labels++;
      }
      stats.icons++;
      pickAdd(mx, mz, sz + 2, "racket", s.name,
        (s.owner ? s.owner + ", " : "") +
        (s.mine ? "pays you" : "pays the " + ((CBZ.cityGangById && CBZ.cityGangById(s.gang)) || { name: "crew" }).name) +
        " $" + (s.trib || 0) + "/day" +
        (s.mine && s.owed > 0 ? ", $" + s.owed + " in the drawer" : ""), lot.cx, lot.cz);
    }
  }

  // ---- DISTRICT FIELD on the map: name + busy-ness at a glance ------------
  // WHY: districts have personalities (config CITY.districts — packed Midtown,
  // dead Dockyard, volatile Southside) and the full map is where a crime gets
  // PLANNED. The wash brightness IS the foot traffic (pop weight): bright =
  // witnesses, marks and beat cops; dark = quiet deals and body dumps. The
  // big lettered names make "meet me in Ironworks" mean something on sight.
  // Same 3×3 carve as the turf zones, so the wash and the control board agree.
  function eachDistrict(p, A, fn) {
    const list = (A.districts && A.districts.length) ? A.districts : ((CBZ.CITY && CBZ.CITY.districts) || []);
    if (!list.length) return;
    let popMax = 0.001;
    for (const d of list) popMax = Math.max(popMax, d.pop || 0);
    const zw = (A.maxX - A.minX) / 3, zd = (A.maxZ - A.minZ) / 3;
    /* THE PLANNED DOWNTOWN: a district is where its parcels are (city/
       downtown_plan.js), so its wash and its name go over the ground they
       cover. (It was a third of the slab each way, in grid order: the name
       "Ironworks" lettered over whatever happened to stand in the south
       middle.) */
    let boxes = null;
    if (A.plan && A.lots) {
      boxes = {};
      for (const l of A.lots) {
        if (!l || !l.plan || typeof l.district !== "number") continue;
        const b = boxes[l.district] || (boxes[l.district] = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
        const hw = (l.w || 30) / 2 + 2, hd = (l.d || l.w || 30) / 2 + 2;
        b.minX = Math.min(b.minX, l.cx - hw); b.maxX = Math.max(b.maxX, l.cx + hw);
        b.minZ = Math.min(b.minZ, l.cz - hd); b.maxZ = Math.max(b.maxZ, l.cz + hd);
      }
    }
    for (let i = 0; i < list.length; i++) {
      const d = list[i], q = d.q != null ? d.q : i;   // q = dj*3 + di (world.js carve)
      const b = boxes && boxes[q];
      if (boxes) { if (b) fn(d, p.x((b.minX + b.maxX) / 2), p.z((b.minZ + b.maxZ) / 2), (b.maxX - b.minX) * p.sc, (b.maxZ - b.minZ) * p.sc, (d.pop || 0) / popMax); continue; }
      fn(d, p.x(A.minX + ((q % 3) + 0.5) * zw), p.z(A.minZ + (((q / 3) | 0) + 0.5) * zd), zw * p.sc, zd * p.sc, (d.pop || 0) / popMax);
    }
  }

  // ---- CLIMB POINTS + AD BOARDS: where to go UP, and whose name is up -----
  // WHY: roofs are getaways, sniper perches and flex real estate. ▲ = a lift
  // lobby (the quiet ride to a roof), the ladder = fire stairs (the loud way
  // up under fire). Every board prints a faint tick; the ones YOU rent flip
  // to a gold $ — your money visible on the planning map like on the skyline.
  function drawLiftMark(x, z, p) {
    const mx = p.x(x), mz = p.z(z);
    if (ICONS_V2()) {
      drawIcon(ctx, mx, mz, "lift", { size: 6 }); stats.icons++;
      pickAdd(mx, mz, 7, "lift", "Roof lift", "Quiet ride to the roof", x, z);
      return;
    }
    ctx.fillStyle = "#9fd8ff"; ctx.strokeStyle = "rgba(0,0,0,.65)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(mx, mz - 5.5); ctx.lineTo(mx + 4.6, mz + 3.4); ctx.lineTo(mx - 4.6, mz + 3.4); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  function drawEscapeMark(x, z, p) {
    const mx = p.x(x), mz = p.z(z);
    if (ICONS_V2()) {
      drawIcon(ctx, mx, mz, "stairs", { size: 6 }); stats.icons++;
      pickAdd(mx, mz, 7, "stairs", "Fire stairs", "The loud way up", x, z);
      return;
    }
    for (const pass of [["rgba(0,0,0,.6)", 3.2], ["#ffc46b", 1.4]]) {   // dark underlay → amber ladder
      ctx.strokeStyle = pass[0]; ctx.lineWidth = pass[1]; ctx.beginPath();
      ctx.moveTo(mx - 2.2, mz - 5); ctx.lineTo(mx - 2.2, mz + 5);
      ctx.moveTo(mx + 2.2, mz - 5); ctx.lineTo(mx + 2.2, mz + 5);
      for (let r = -3; r <= 3; r += 3) { ctx.moveTo(mx - 2.2, mz + r); ctx.lineTo(mx + 2.2, mz + r); }
      ctx.stroke();
    }
  }
  function drawClimbMarks(p, A) {
    for (const el of (CBZ.cityElevators && CBZ.cityElevators()) || []) {
      const gp = el.stops && el.stops[0] && el.stops[0].pad; if (!gp) continue;   // the lift's ground landing
      const mx = p.x(gp.x); if (mx < -20 || mx > W + 20) continue;
      const my = p.z(gp.z); if (my < -20 || my > H + 20) continue;
      drawLiftMark(gp.x, gp.z, p);
    }
    const lots = (A.lots || []).concat(A.annex ? A.annex.lots || [] : []);
    for (const lot of lots) {
      const fe = lot.building && lot.building.fireEscape; if (!fe) continue;
      const mx = p.x(fe.x); if (mx < -20 || mx > W + 20) continue;
      const my = p.z(fe.z); if (my < -20 || my > H + 20) continue;
      drawEscapeMark(fe.x, fe.z, p);
    }
  }
  function drawBoardTicks(p) {
    ctx.fillStyle = "rgba(216,206,176,.5)";
    for (const b of CBZ.cityAdBoards || []) if (!b.highway) ctx.fillRect(p.x(b.x) - 1.5, p.z(b.z) - 1.5, 3, 3);      // (one along the road every few hundred metres says nothing on a map; one of yours is drawn below)
  }
  function drawRentedBoards(p) {   // dynamic: a lease can lapse while the map is open
    for (const b of CBZ.cityAdBoards || []) {
      if (!b.lease) continue;
      const mx = p.x(b.x), mz = p.z(b.z);
      if (mx < -20 || mx > W + 20 || mz < -20 || mz > H + 20) continue;
      if (ICONS_V2()) {
        drawIcon(ctx, mx, mz, "board", { size: 6.5 }); stats.icons++;
        pickAdd(mx, mz, 7.5, "board", (b.name || "Ad board"), "Leased by you", b.x, b.z);
        continue;
      }
      ctx.fillStyle = "#ffd451"; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(mx, mz, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#231a05"; ctx.font = "700 8px Fredoka, sans-serif"; ctx.textAlign = "center"; ctx.fillText("$", mx, mz + 2.8);
    }
  }

  // ---- THE INK ---------------------------------------------------------------
  // Roads, the coastline and every building that exists, as vector ink at the
  // device's pixel ratio for the SETTLED view. It is drawn again once the view
  // has held still for a moment and moved with the gesture in between (one
  // drawImage), so a pinch never pays for re-drawing thousands of buildings,
  // and a settled view is never a magnified blur of an old one.
  const ink = { cv: document.createElement("canvas"), key: "", p: null };
  ink.cv.width = 1; ink.cv.height = 1;
  const INK_SETTLE_MS = 140;
  let viewKey = "", viewMovedAt = 0;
  function releaseInk() {
    ink.cv.width = 1; ink.cv.height = 1; ink.key = ""; ink.p = null;
    TERR.detail = null; TERR.pending = null;
    for (let i = TERR.queue.length - 1; i >= 0; i--) if (TERR.queue[i].detail) TERR.queue.splice(i, 1);
  }
  function onPlate(c, fn) {
    const main = ctx; ctx = c.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(S, 0, 0, S, 0, 0);
    bakeMode = true;
    try { fn(); } finally { ctx = main; bakeMode = false; }
  }
  function worldVersion(A) {
    const sh = (A.root && A.root.userData && A.root.userData.shells) || [];
    let nb = 0;
    try { nb = ((CBZ.metroBuiltRecords && CBZ.metroBuiltRecords()) || []).length; } catch (e) { nb = 0; }
    return sh.length + "/" + nb + "/" + (A.roads || []).length + "/" + (map._terrainTick || 0) + "/" + (TERR.T ? 1 : 0);
  }
  function inkLayer(p, A) {
    const vk = p.sc.toFixed(5) + "," + p.left.toFixed(1) + "," + p.top.toFixed(1) + "," + W + "x" + H + "@" + S;
    const now = performance.now();
    if (vk !== viewKey) { viewKey = vk; viewMovedAt = now; }
    const want = vk + "|" + worldVersion(A);
    const settled = now - viewMovedAt >= INK_SETTLE_MS && !drag && !tGesture;
    if (want !== ink.key && (settled || !ink.key || !ink.p)) {
      if (ink.cv.width !== cv.width || ink.cv.height !== cv.height) { ink.cv.width = cv.width; ink.cv.height = cv.height; }
      onPlate(ink.cv, function () { drawInk(p, A); });
      ink.key = want; ink.p = p;
    }
    if (settled && TERR.T) terrainWantDetail(p);
    if (!ink.p) return;
    // the settled ink under the live view: one scale and shift (none once settled)
    const p0 = ink.p, k = p.sc / p0.sc;
    ctx.save();
    ctx.setTransform(S * k, 0, 0, S * k, S * (p.left - k * p0.left), S * (p.top - k * p0.top));
    ctx.drawImage(ink.cv, 0, 0, ink.cv.width / S, ink.cv.height / S);
    ctx.restore();
    // re-drawn as soon as the view holds still (the 12 Hz loop is not waited for)
    if (want !== ink.key && !map._inkT) map._inkT = setTimeout(function () { map._inkT = 0; if (map.active) draw(); }, INK_SETTLE_MS + 10);
  }
  function drawInk(p, A) { const it = inkSteps(p, A); while (!it.next().done); }
  function* inkSteps(p, A) {
    const box = viewBox(p);
    // land from the region shapes, for a world with no sampled ground (a build
    // without continent.js / frontier/world.js)
    if (!TERR.T) {
      coastCache = new Map();
      const landRegions = (A.regions || []).filter(function (r) { return !isLink(r) && !r.underlay; });
      const mainRg = { kind: "rect", minX: A.minX, maxX: A.maxX, minZ: A.minZ, maxZ: A.maxZ, name: "Downtown", biome: "city" };
      const annexRg = A.annex ? { kind: "circle", cx: A.annex.cx, cz: A.annex.cz, r: A.annex.radius, name: "Commerce Annex", biome: "commerce" } : null;
      for (const rg of landRegions) paintLandUnder(rg, p);
      paintLandUnder(mainRg, p);
      if (annexRg) paintLandUnder(annexRg, p);
      for (const rg of landRegions) paintLandTop(rg, p, rg.biome);
      paintLandTop(mainRg, p, "city");
      if (annexRg) paintLandTop(annexRg, p, "commerce");
    }
    drawCoastline(p, box);
    if (still) yield;
    if (!frontier()) drawMetroGround(p, box);   // Gang City's planned cities: river, parks, streets
    if (still) yield;
    drawParks(A, p, box);
    drawBuildings(A, p, box);
    if (still) yield;
    drawArenaRoads(A, p, box);
  }
  // the coast, crisp over the smoothed ground: the sharpest pass's contour
  function drawCoastline(p, box) {
    const job = terrainBest(p), seg = job && job.coast;
    if (!seg || !seg.length) return;
    const m = 40;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < seg.length; i += 4) {
      const ax = seg[i], az = seg[i + 1], bx = seg[i + 2], bz = seg[i + 3];
      if ((ax < box.x0 - m && bx < box.x0 - m) || (ax > box.x1 + m && bx > box.x1 + m) ||
          (az < box.z0 - m && bz < box.z0 - m) || (az > box.z1 + m && bz > box.z1 + m)) continue;
      ctx.moveTo(p.x(ax), p.z(az)); ctx.lineTo(p.x(bx), p.z(bz));
    }
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(8,30,44,.35)"; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.strokeStyle = "rgba(238,246,250,.62)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }
  function arenaLots(A) {
    return A.annex && A.annex.lots && A.annex.lots.length ? (A.lots || []).concat(A.annex.lots) : (A.lots || []);
  }
  function drawParks(A, p, box) {
    if (p.sc < 0.05) return;
    ctx.fillStyle = "rgba(86,160,88,.55)";
    for (const lot of arenaLots(A)) {
      if (!lot || lot.kind !== "park" || lot.demolished) continue;
      const w = (lot.w || 18), d = (lot.d || lot.w || 18);
      if (lot.cx + w / 2 < box.x0 || lot.cx - w / 2 > box.x1 || lot.cz + d / 2 < box.z0 || lot.cz - d / 2 > box.z1) continue;
      ctx.fillRect(p.x(lot.cx - w / 2), p.z(lot.cz - d / 2), Math.max(1, w * p.sc), Math.max(1, d * p.sc));
    }
  }
  /* EVERY BUILDING THAT EXISTS, from the world's own records, never a list
     kept here: each shell cityMakeBuilding has made (root.userData.shells,
     so a cabin raised on your lot a minute ago is on it), the far plan's
     record of every building including those a streamed boot has not built
     yet (CBZ.metroBuiltRecords), and Gang City's planned-city fabric. One
     footprint per 4 m spot; a demolished, collapsed or parked one is not
     drawn. Under a pixel a building is not drawn at all: the towns carry it. */
  const BLDG_MIN_SC = 0.06;
  function drawBuildings(A, p, box) {
    if (p.sc < BLDG_MIN_SC) return;
    const seen = new Set();
    const m = 30;
    ctx.beginPath();
    const put = function (x, z, w, d, rot) {
      if (!(w > 1 && d > 1) || !Number.isFinite(x) || !Number.isFinite(z)) return;
      if (x + m < box.x0 || x - m > box.x1 || z + m < box.z0 || z - m > box.z1) return;
      const k = Math.round(x / 4) * 131071 + Math.round(z / 4);
      if (seen.has(k)) return;
      seen.add(k);
      const pw = Math.max(1.2, w * p.sc), pd = Math.max(1.2, d * p.sc), cx = p.x(x), cy = p.z(z);
      if (!rot || Math.abs(Math.sin(rot * 2)) < 0.02 || pw < 3) {
        const turned = rot && Math.abs(Math.sin(rot)) > 0.7;
        const a = turned ? pd : pw, b = turned ? pw : pd;
        ctx.rect(cx - a / 2, cy - b / 2, a, b);
        return;
      }
      // a turned shell (three.js rotation.y: local (lx,lz) -> (lx c + lz s, -lx s + lz c))
      const c = Math.cos(rot), s = Math.sin(rot), hw = pw / 2, hd = pd / 2;
      ctx.moveTo(cx + (-hw * c + -hd * s), cy + (hw * s + -hd * c));
      ctx.lineTo(cx + (hw * c + -hd * s), cy + (-hw * s + -hd * c));
      ctx.lineTo(cx + (hw * c + hd * s), cy + (-hw * s + hd * c));
      ctx.lineTo(cx + (-hw * c + hd * s), cy + (hw * s + hd * c));
      ctx.closePath();
    };
    const shells = (A.root && A.root.userData && A.root.userData.shells) || [];
    for (let i = shells.length - 1; i >= 0; i--) {
      const b = shells[i];
      if (!b || b.park) continue;
      const g = b.group;
      if (g && (g._cbzCutShell || (g.userData && g.userData.demolished))) continue;
      put(b.ox, b.oz, +b.w, +b.d, g && g.rotation ? g.rotation.y : 0);
    }
    let recs = [];
    try { recs = (CBZ.metroBuiltRecords && CBZ.metroBuiltRecords()) || []; } catch (e) { recs = []; }
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (!r || r.gone || r.held) continue;
      if ((r.grp && r.grp._cbzCutShell) || (r.lot && r.lot.demolished)) continue;
      put(r.x, r.z, +r.w, +r.d, 0);
    }
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(14,18,24,.72)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = "rgba(214,209,198,.96)"; ctx.fill();
    if (!frontier()) drawMetroBuildings(p, box);
  }

  // A mini-city registers BOTH a terrain region and a settlement; this is the
  // one set that stops it being lettered twice.
  function settlementNameSet() {
    return new Set((CBZ.settlements || []).map(function (s) {
      return String((s && s.name) || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    }));
  }

  // ---- METROPOLIS TITLE: the mainland city is a named place too, equal to the
  //      islands. Live (not baked) under MAP_ICONS_V2 for the same reason the
  //      region names are: baked on the plate it multiplied by the zoom.
  function drawCityTitle(p, A) {
    const title = "PORT VANCE";
    const mw = (A.maxX - A.minX) * p.sc;
    const tsize = Math.max(16, Math.min(34, mw / Math.max(8, title.length * 0.6)));
    const tx = p.x((A.minX + A.maxX) / 2), ty = p.z(A.minZ) - tsize * 0.5;
    if (ICONS_V2()) {
      // hidden once the city fills the view — at that zoom the district and
      // shop layer is what you are reading, not the city's own name. No LOWER
      // bound: at the world fit this is the capital's name and must be there.
      if (mw > W * 2.6) return;
      if (tx < -80 || tx > W + 80 || ty < -20 || ty > H + 40) return;
    }
    if ("letterSpacing" in ctx) ctx.letterSpacing = "6px";   // cartographic tracking (no-op on old canvas)
    mapLabel(title, tx, ty, { size: tsize, weight: 800, fill: "rgba(232,242,255,.4)", haloC: "rgba(0,0,0,.45)", haloW: 4, force: true });
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  }

  // ---- REGION / BIOME NAMES: the map's geography legend ("where is the desert
  //      / the snow / the speedway"). THESE STAY PERMANENT — a place name you
  //      have to hover to discover is not a map, it is a quiz. What changed is
  //      WHERE they are drawn: baked onto the zoom-magnified plate they scaled
  //      with the zoom (a 14px name became 168px at 12x), so with MAP_ICONS_V2
  //      they draw LIVE at a fixed pixel size and tier by zoom — a region too
  //      small on screen to carry its name does not get one. ---------------
  /* ---- NAMED WATER ON THE CHART -----------------------------------------
     A river you cannot find is a river nobody uses. Every landmass on this
     map has carried its name since MAP_V2; the water never has, because until
     city/river.js there was no named water to draw — the sea is the sea and
     the bay ring is unlabelled by design.

     GENERAL, not river-specific: anything registered through
     CBZ.registerCityWaterBody with a `name` gets it, so the lake a future
     biome registers is labelled by this same pass with no edit here. Routed
     through mapLabel like every other permanent word on the chart, so it
     declutters against the region and town names and CBZ.mapAudit() counts
     it rather than it being a word the audit cannot see. */
  function drawWaterNames(p, A) {
    const list = (A && A.waterBodies) || [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!b || !b.name || b.mapLabel === false) continue;
      let x, z;
      if (b.kind === "path" && b.pts && b.pts.length > 2) {
        // a river is named at its MIDPOINT — the one place on a 9 km channel
        // that is unambiguously the river rather than its mouth or its head.
        // Deliberately NOT rotated along the bank: mapLabel's declutter works
        // in axis-aligned boxes, so a rotated word would reserve the wrong
        // rectangle and start overlapping the town names it is measured
        // against. A horizontal name that declutters beats a tilted one that
        // collides.
        x = b.pts[(b.pts.length / 2) | 0].x; z = b.pts[(b.pts.length / 2) | 0].z;
      } else if (b.kind === "circle") { x = b.cx; z = b.cz; }
      else if (b.minX != null) { x = (b.minX + b.maxX) / 2; z = (b.minZ + b.maxZ) / 2; }
      else continue;
      const nx = p.x(x), ny = p.z(z);
      if (nx < -60 || nx > W + 60 || ny < -40 || ny > H + 40) continue;
      mapLabel(b.name, nx, ny, {
        size: 11, fill: "rgba(150,215,240,.88)", haloC: "rgba(0,20,35,.75)",
      });
    }
    if (!frontier()) drawGeographyNames(p);   // Gang City's seas, gulf and capes (world/worldplan.js)
  }
  /* ---- THE COUNTRY'S OWN NAMES ------------------------------------------
     The seas, the gulf and the bays, the range and its passes, the capes:
     the WORLD PLAN's `labels` (src/world/worldplan.js). They are geography,
     not registered places, so no region carries them; without them the map
     showed a gulf five kilometres long with no name on it. Water in the
     water's colour, land in a quiet grey, the big ones bigger; all through
     mapLabel, so they declutter against the towns and the audit counts them. */
  function drawGeographyNames(p) {
    const L = CBZ.worldPlan && CBZ.worldPlan.labels;
    if (!L) return;
    for (let i = 0; i < L.length; i++) {
      const g = L[i];
      if (g.kind === "town") continue;               // lettered from the town itself (drawSettlementsLive)
      const nx = p.x(g.x), ny = p.z(g.z);
      if (nx < -80 || nx > W + 80 || ny < -40 || ny > H + 40) continue;
      const water = g.kind === "sea" || g.kind === "water";
      mapLabel(g.kind === "sea" || g.kind === "range" ? String(g.n).toUpperCase() : g.n, nx, ny, {
        size: g.kind === "sea" ? 14 : (g.kind === "range" ? 13 : 11),
        fill: water ? "rgba(150,215,240,.9)" : "rgba(226,222,206,.86)",
        haloC: water ? "rgba(0,20,35,.75)" : "rgba(0,0,0,.6)",
      });
    }
  }

  /* ---- ROAD NAMES -------------------------------------------------------
     A road is named ONCE per road, never once per piece. The name comes from
     the road itself (highwaynet.js's route table: "Continental Loop", "Kesh
     Road"; a named causeway or bridge: "Saltlands Causeway"), and is lettered
     ALONG the road on its longest straight stretch on screen, turned with it
     when it runs north-south. A long road on a wide view may carry it again,
     well apart, at most three times. Access roads, airport links and ramps
     have no name of their own and carry none.
     Priority (after the places, which drew first): highways, then country
     roads and causeways. Every word goes through mapLabel, so a road name
     never lands on a town or another road's name; it is the first thing to
     go when space runs out. */
  function roadNameRuns() {
    const out = [];
    const routes = (CBZ.cityHighwayNet && CBZ.cityHighwayNet()) || [];
    for (const r of routes) {
      if (!r || !r.name || !r.pts || r.pts.length < 2 || idLike(r.name)) continue;
      const legs = [];
      for (let i = 0; i + 1 < r.pts.length; i++) legs.push([r.pts[i], r.pts[i + 1]]);
      out.push({ name: r.name, major: !r.rural && (r.lanesPerDir || 1) >= 2, legs: legs });
    }
    // named causeways / bridges: the deck IS the road, one record per name
    const A = CBZ.city && CBZ.city.arena, byName = {};
    for (const rg of (A && A.regions) || []) {
      if (!rg || rg.road || rg.kind !== "rect" || !isLink(rg) || rg.mapLabel === false) continue;
      const nm = String(rg.name || "").trim();
      if (!nm || idLike(nm) || /\blink\b/i.test(nm)) continue;
      const wx = rg.maxX - rg.minX, wz = rg.maxZ - rg.minZ;
      const leg = wx >= wz
        ? [{ x: rg.minX, z: (rg.minZ + rg.maxZ) / 2 }, { x: rg.maxX, z: (rg.minZ + rg.maxZ) / 2 }]
        : [{ x: (rg.minX + rg.maxX) / 2, z: rg.minZ }, { x: (rg.minX + rg.maxX) / 2, z: rg.maxZ }];
      (byName[nm] = byName[nm] || { name: nm, major: false, legs: [] }).legs.push(leg);
    }
    for (const k in byName) out.push(byName[k]);
    return out;
  }
  function drawRoadNames(p) {
    if (!ICONS_V2()) return;
    const zm = p.sc;
    if (zm < 0.09) return;                         // the world fit is for places
    const runs = roadNameRuns();
    const tiers = [runs.filter(function (r) { return r.major; }), zm >= 0.14 ? runs.filter(function (r) { return !r.major; }) : []];
    for (const tier of tiers) {
      // each road's visible straight stretches, longest first
      const cand = [];
      for (const run of tier) {
        const spans = [];
        for (const lg of run.legs) {
          let ax = p.x(lg[0].x), ay = p.z(lg[0].z), bx = p.x(lg[1].x), by = p.z(lg[1].z);
          const dx = bx - ax, dy = by - ay;
          const vert = Math.abs(dy) > Math.abs(dx);
          // only axis-true stretches carry a name (a word on a diagonal would
          // reserve the wrong box and read as floating)
          if ((vert ? Math.abs(dx) / Math.max(1, Math.abs(dy)) : Math.abs(dy) / Math.max(1, Math.abs(dx))) > 0.18) continue;
          // clip to the canvas along the long axis
          if (vert) {
            let y0 = Math.min(ay, by), y1 = Math.max(ay, by);
            const xm = (ax + bx) / 2;
            if (xm < 8 || xm > W - 8) continue;
            y0 = Math.max(y0, 20); y1 = Math.min(y1, H - 20);
            if (y1 - y0 > 0) spans.push({ x: xm, y: (y0 + y1) / 2, len: y1 - y0, vert: true });
          } else {
            let x0 = Math.min(ax, bx), x1 = Math.max(ax, bx);
            const ym = (ay + by) / 2;
            if (ym < 14 || ym > H - 8) continue;
            x0 = Math.max(x0, 20); x1 = Math.min(x1, W - 20);
            if (x1 - x0 > 0) spans.push({ x: (x0 + x1) / 2, y: ym, len: x1 - x0, vert: false });
          }
        }
        spans.sort(function (a, b) { return b.len - a.len; });
        if (spans.length) cand.push({ run: run, spans: spans });
      }
      cand.sort(function (a, b) { return b.spans[0].len - a.spans[0].len; });
      for (const c of cand) {
        const size = c.run.major ? 11 : 10;
        ctx.font = "700 " + size + "px Fredoka, sans-serif";
        const need = ctx.measureText(c.run.name).width + 36;
        const placed = [];
        for (const s of c.spans) {
          if (placed.length >= 3) break;
          if (s.len < need) break;                   // sorted: nothing after fits either
          if (placed.some(function (q) { return Math.hypot(q.x - s.x, q.y - s.y) < 520; })) continue;
          const ok = mapLabel(c.run.name, s.x, s.vert ? s.y : s.y + size * 0.36, {
            size: size, weight: 700, vertical: s.vert,
            fill: c.run.major ? "rgba(255,226,150,.95)" : "rgba(226,232,240,.9)",
            haloC: "rgba(14,18,24,.9)", haloW: 3.2,
          });
          if (ok) placed.push(s);
        }
      }
    }
  }

  // FRONTIER letters only its own broad country here (the range, the desert,
  // the meadow, the isles): its towns and landmarks are named by drawFrontier
  // and the reused builders' sites (a fort, a precinct) are not geography.
  const NATURAL = { snow: 1, desert: 1, forest: 1, farmland: 1, beach: 1, wilds: 1, tundra: 1, swamp: 1, jungle: 1 };
  function drawRegionNames(p, A, settlementNames) {
    if (lands()) return;                                // (its countries are lettered there: drawLandNames)
    const cand = [];
    const seen = new Set();
    const FR = frontier();
    const towns = FR ? (CBZ.frontier.towns || []) : null;
    const townKeys = FR ? new Set(towns.map(function (t) { return String(t.name || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); })) : null;
    for (const rg of A.regions || []) {
      const name = placeLabel(rg); if (!name) continue;
      const key = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "");
      if (seen.has(key)) continue;
      if (FR && (!NATURAL[rg.biome] || townKeys.has(key) || towns.some(function (t) { return t.region === rg; }))) continue;
      seen.add(key);
      // Mini-city builders register both a terrain region and a settlement.
      // Let the collision-aware settlement layer draw that city once.
      if (settlementNames && settlementNames.has(key)) continue;
      const c = regionCentroid(rg);
      const wpx = (rg.kind === "circle" ? rg.r * 2 : (rg.maxX - rg.minX)) * p.sc;
      const hpx = (rg.kind === "circle" ? rg.r * 2 : (rg.maxZ - rg.minZ)) * p.sc;
      cand.push({ rg: rg, name: name, nx: p.x(c.x), ny: p.z(c.z), wpx: wpx, area: wpx * hpx });
    }
    // biggest landmass claims its name first — registry order is build order,
    // not cartographic importance, so a hamlet used to hide a continent
    cand.sort(function (a, b) { return b.area - a.area; });
    for (const q of cand) {
      const size = Math.max(11, Math.min(20, q.wpx / Math.max(6, q.name.length * 0.55)));
      if (ICONS_V2()) {
        if (q.wpx < 46) continue;                                        // too small on screen to carry a name
        if (q.nx < -70 || q.nx > W + 70 || q.ny < -40 || q.ny > H + 40) continue;
      }
      if (FR && (q.wpx < 120 || !inChart(q.nx, q.ny, 0))) continue;   // broad country, named only where it is broad
      if ("letterSpacing" in ctx) ctx.letterSpacing = FR ? "3px" : "1.5px";   // cartographic tracking (no-op on old canvas)
      mapLabel(FR ? q.name.toUpperCase() : q.name, q.nx, q.ny, {
        size: FR ? Math.min(13, size) : size, weight: FR ? 600 : 700,
        fill: FR ? "rgba(240,244,236,.62)" : "rgba(228,238,250,.92)", haloC: FR ? "rgba(0,0,0,.35)" : "rgba(0,0,0,.55)",
        force: !ICONS_V2(),   // legacy behaviour: baked names never collision-tested
        // Subtitles are useful only after zooming in. At the world fit they
        // duplicated the legend and turned geography into paragraphs.
        sub: (q.rg.subtitle && !FR && p.sc >= 0.12) ? q.rg.subtitle : null,
        subFill: "rgba(205,218,232,.5)",
      });
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    }
  }

  // ---- DECLUTTERED POI LABELS (the fix for "label mush") --------------------
  // WHY: drawing a name on every shop turns the map into noise. So labels are
  // TIERED: key POIs (your HOME) are always named; ordinary shops only when
  // you've zoomed IN (view.z>=1.8) or are hovering near them (~70px of the
  // cursor). Then a greedy collision pass measures each candidate and skips any
  // that would overlap one already placed — so what shows always reads clean.
  // LEGACY ONLY (MAP_ICONS_V2 = false). This is the "way way too much text"
  // pass: at the zoom M drops you at, `zoomShow` is true, so EVERY shop on
  // screen printed its name. Kept intact behind the flag as the one-line
  // revert, and routed through mapLabel so `CBZ.mapAudit()` can measure the
  // before-state honestly instead of the fix being marked by its own homework.
  function drawCityLabels(p, A) {
    const cur = map._cursor;   // {x,y} canvas px, or null
    const zoomShow = p.sc >= 0.22;
    const cands = [];
    const collect = (lots) => {
      for (const lot of lots || []) {
        const info = poiInfo(lot); if (!info || !info.label) continue;
        const sx = p.x(lot.cx), sy = p.z(lot.cz);
        if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) continue;   // off-canvas
        let cd = 1e9;
        if (cur) cd = Math.hypot(sx - cur.x, sy - cur.y);
        const near = cur && cd <= 70;
        // tier gate: key POIs always; shops only when zoomed-in or hovered
        if (!info.key && !zoomShow && !near) continue;
        cands.push({ info: info, sx: sx, sy: sy, cd: cd });
      }
    };
    collect(A.lots); if (A.annex) collect(A.annex.lots); collect((A.venues || []).filter(l => l.course));
    // key POIs first, then nearest-to-cursor — so the important names win the
    // greedy collision arbitration.
    cands.sort(function (a, b) {
      if (!!b.info.key !== !!a.info.key) return b.info.key ? 1 : -1;
      return a.cd - b.cd;
    });
    const priv = [];   // this pass owned a FRESH box list — keep the revert faithful
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i], s = c.info.key ? 7 : 5;
      const fs = c.info.key ? 12 : 10;
      mapLabel(c.info.label, c.sx, c.sy - s - 3, {
        size: fs, fill: c.info.key ? "#bfffd9" : "rgba(244,250,255,.96)",
        haloC: "rgba(0,0,0,.75)", boxes: priv,
        force: !!c.info.key,   // key POIs always drew, shops skipped on overlap
      });
    }
  }

  // ---- FRONTIER: its towns, survey lots, landmarks and homes ----------------
  // From Frontier's own list of where you can go (frontier/life.js
  // F.destinations(): [{x,z,label,kind:"town"|"lot"|"landmark"|"home",owned,built}])
  // when it has one, else from the survey records that list is made of. Each
  // is a DESTINATION: a tap or click on it routes there (tapAt).
  function frontierDests() {
    const F = CBZ.frontier;
    if (!F) return [];
    const out = [];
    const homeOwned = function (l) {
      if (!l) return false;
      try { if (CBZ.cityOwnsLot && CBZ.cityOwnsLot(l)) return true; } catch (e) {}
      return !!(l.building && l.building.home && (l.building.home.owned || CBZ.cityHomeLives && CBZ.cityHomeLives(l)));
    };
    let list = null;
    if (typeof F.destinations === "function") { try { list = F.destinations(); } catch (e) { list = null; } }
    if (Array.isArray(list)) {
      let homes = null;
      for (const d of list) {
        if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.z) || !d.label) continue;
        const e = { x: d.x, z: d.z, gx: d.x, gz: d.z, label: String(d.label), kind: d.kind, owned: !!d.owned, built: d.built || null, icon: d.icon || null, note: d.note || "", i: d.i };
        if (e.kind === "home" && !e.owned) {
          if (!homes) { homes = new Map(); for (const l of F.homes || []) if (l && l.building) homes.set(l.building.name, l); }
          e.owned = homeOwned(homes.get(e.label));
        }
        out.push(e);
      }
      return out;
    }
    for (const t of F.towns || []) if (t && Number.isFinite(t.x) && t.name) out.push({ x: t.x, z: t.z, gx: t.x, gz: t.z, label: t.name, kind: "town" });
    if (F.level == null || F.level >= 3) {
      const Z = CBZ.cityZillow;
      for (const pl of F.plots || []) {
        if (!pl || !Number.isFinite(pl.x)) continue;
        const sd = pl.side | 0;
        let owned = false;
        try { owned = !!(Z && Z.isOwned && Z.isOwned(pl.id)); } catch (e) { owned = false; }
        // a lot routes to its frontage (the survey sign), not the middle of the lot
        out.push({ x: pl.x, z: pl.z, gx: pl.x + [0, 0, -23, 23][sd], gz: pl.z + [-23, 23, 0, 0][sd], label: pl.label, kind: "lot",
          owned: owned, built: pl.building ? (pl.building.name || "Built") : null, price: pl.price });
      }
      for (const l of F.homes || []) {
        const b = l && l.building; if (!b) continue;
        const door = b.door;
        out.push({ x: l.cx, z: l.cz, gx: door ? door.x : l.cx, gz: door ? door.z : l.cz, label: b.name || "Home", kind: "home",
          owned: homeOwned(l), price: b.home && b.home.price });
      }
    }
    if (F.level == null || F.level >= 5) out.push({ x: -2920, z: -2350, gx: -2920, gz: -2350, label: "Fort Brandt", kind: "landmark" });
    if (F.level == null || F.level >= 6) for (const site of CBZ.govComplexes || []) {
      if (site && Number.isFinite(site.cx)) out.push({ x: site.cx, z: site.cz, gx: site.cx, gz: site.cz, label: (site.def && site.def.name) || "Government", kind: "landmark" });
    }
    return out;
  }
  // the destination nearest a world point, within r metres (nearLabel's snap)
  function frontierNear(x, z, r) {
    let best = null, bd = r;
    for (const d of frontierDests()) {
      const dd = Math.min(Math.hypot(d.x - x, d.z - z), Math.hypot(d.gx - x, d.gz - z));
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }
  function frontierIcon(d) {
    if (d.kind === "town") return "town";
    if (d.kind === "lot") return d.owned ? "land" : "lot";
    if (d.kind === "home") return d.owned ? "home" : "estate";
    if (d.kind === "motel") return "motel";
    if (d.kind === "post") return "sealed";
    if (d.kind === "place") return MAP_ICONS[d.icon] ? d.icon : "_default";      // (what a town is known for: frontier/life.js F.sights)
    return /fort|brandt|armory|base\b/i.test(d.label) ? "fort" : /renner|vane rock/i.test(d.label) ? "hq" : "cityhall";
  }
  function frontierSub(d) {
    const money = function (n) { return n > 0 ? " · $" + Math.round(n).toLocaleString("en-US") : ""; };
    if (d.kind === "town") { const L = lands(), r = L && d.i != null ? CBZ.frontier.realm.ruler(d.i) : null; return r ? L.name(L.head(d.i)) + " · " + (r.you ? "yours" : r.name) : "Town"; }
    if (d.kind === "post") return "Border post";
    if (d.kind === "motel") return "Motel · rooms from $30";
    if (d.kind === "place") return d.note || "Landmark";
    if (d.kind === "lot") return d.owned ? (d.built ? String(d.built) : "Your land") : "Land for sale" + money(d.price);
    if (d.kind === "home") return d.owned ? "Your home" : "House for sale" + money(d.price);
    return "Landmark";
  }
  // a place name tried above, below, right and left of its icon: the first
  // spot clear of every word and symbol already on the chart wins
  function labelAround(str, x, y, r, o) {
    const size = o.size || 11;
    ctx.font = (o.weight || 700) + " " + size.toFixed(1) + "px Fredoka, sans-serif";
    const w = ctx.measureText(str).width;
    const spots = [[x, y - r - 4], [x, y + r + 3 + size * 0.78], [x + r + 5 + w / 2, y + size * 0.36], [x - r - 5 - w / 2, y + size * 0.36]];
    for (let i = 0; i < spots.length; i++) {
      const sx = spots[i][0], sy = spots[i][1];
      if (!inChart(sx - w / 2, sy, 0) || !inChart(sx + w / 2, sy - size, 0)) continue;
      if (mapLabel(str, sx, sy, o)) return true;
    }
    if (o.force) return mapLabel(str, x, y - r - 4, o);
    return false;
  }
  // The tiers are by real scale, so a phone and a monitor show the same
  // amount of the survey at the same metres a pixel. A town's name outranks a
  // lot's sign: the lots and houses for sale go down after the names, and one
  // that would cover a name waits for the next zoom.
  function drawFrontier(p) {
    const list = frontierDests();
    if (!list.length) return;
    const sc = p.sc, m = 30;
    const first = [], second = [];
    for (const d of list) {
      const ik = frontierIcon(d), mine = ik === "land" || ik === "home";
      const sx = p.x(d.x), sy = p.z(d.z);
      if (sx < -m || sx > W + m || sy < -m || sy > H + m) continue;
      const minor = !mine && (ik === "lot" || ik === "estate" || ik === "motel" || d.kind === "place" || d.kind === "post");
      if (minor && sc < (d.kind === "post" ? 0.13 : 0.085)) continue;   // the survey's lots once a town is more than a dot
      const size = ik === "town" ? (sc < 0.07 ? 7.5 : 8.5) : mine ? 8.5 : (ik === "fort" || ik === "cityhall") ? 8 : 6.5;
      // at street scale a town IS its streets and buildings: its name stands
      // in its square instead of a badge over the plaza
      const bare = ik === "town" && sc >= 0.3;
      (minor ? second : first).push({ d: d, ik: ik, sx: sx, sy: sy, size: size, r: bare ? 0 : size + 1.5, mine: mine, bare: bare });
    }
    const put = function (q) {
      if (q.ik === "lot" && sc >= 0.22) {
        // the lot's own ground, dashed, once it is a few pixels across
        const half = 24 * sc;
        ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = "rgba(240,180,76,.85)"; ctx.lineWidth = 1.4;
        ctx.strokeRect(q.sx - half, q.sy - half, half * 2, half * 2); ctx.restore();
      } else if (q.ik === "land" && sc >= 0.22) {
        const half = 24 * sc;
        ctx.save(); ctx.fillStyle = "rgba(57,255,136,.16)"; ctx.strokeStyle = "rgba(57,255,136,.9)"; ctx.lineWidth = 1.6;
        ctx.fillRect(q.sx - half, q.sy - half, half * 2, half * 2); ctx.strokeRect(q.sx - half, q.sy - half, half * 2, half * 2); ctx.restore();
      }
      const go = { x: q.d.gx, z: q.d.gz, label: q.d.label };
      if (q.bare) { pickAdd(q.sx, q.sy, 22, q.ik, q.d.label, frontierSub(q.d), q.d.x, q.d.z, go); return; }
      // a town is a country's capital: its flag marks it
      const fl = q.ik === "town" && q.d.i != null && lands() ? flagChip(CBZ.frontier.realm.id(q.d.i)) : null;
      if (fl) {
        const w = q.size * 1.9, h = w * 2 / 3;
        ctx.fillStyle = "rgba(16,20,28,.85)"; ctx.fillRect(q.sx - w / 2 - 1.6, q.sy - h / 2 - 1.6, w + 3.2, h + 3.2);
        ctx.drawImage(fl, q.sx - w / 2, q.sy - h / 2, w, h);
      } else drawIcon(ctx, q.sx, q.sy, q.ik, { size: q.size, tier: q.ik === "town" || q.mine });
      stats.icons++;
      pickAdd(q.sx, q.sy, q.r, q.ik, q.d.label, frontierSub(q.d), q.d.x, q.d.z, go);
      labelBoxes.push({ x0: q.sx - q.r, y0: q.sy - q.r, x1: q.sx + q.r, y1: q.sy + q.r });
    };
    // yours, the towns and the landmarks, with their names
    first.forEach(put);
    const rank = { home: 0, land: 0, town: 1, cityhall: 1, fort: 2, hq: 2 };
    first.sort(function (a, b) { return rank[a.ik] - rank[b.ik]; });
    for (const q of first) {
      if (q.bare) mapLabel(q.d.label.toUpperCase(), q.sx, q.sy + 5, { size: 14, weight: 800, fill: "#ffe9b0", haloC: "rgba(0,0,0,.8)", haloW: 3.6, force: true });
      else if (q.ik === "town") labelAround(q.d.label, q.sx, q.sy, q.r, { size: sc < 0.07 ? 10.5 : 12, fill: "#ffe9b0", haloC: "rgba(0,0,0,.8)" });
      else if (q.mine) labelAround(q.d.label, q.sx, q.sy, q.r, { size: 11, fill: "#9bffbc", haloC: "rgba(0,0,0,.86)", force: true });
      else if (q.ik === "cityhall") labelAround(q.d.label, q.sx, q.sy, q.r, { size: sc < 0.07 ? 10.5 : 12, fill: "#eaf2ff", haloC: "rgba(0,0,0,.8)" });   // the White House and the Capitol are never too small to be named
      else if (sc >= 0.06) labelAround(q.d.label, q.sx, q.sy, q.r, { size: 10.5, fill: "rgba(226,232,214,.95)", haloC: "rgba(0,0,0,.75)" });
    }
    // then the lots and houses for sale, where there is room
    for (const q of second) {
      if (boxHit(labelBoxes, q.sx - q.r, q.sy - q.r, q.sx + q.r, q.sy + q.r)) continue;
      put(q);
      if (q.d.kind === "post") continue;
      if ((q.ik === "lot" && sc >= 0.22) || (q.ik === "estate" && sc >= 0.3) || (q.d.kind === "place" && sc >= 0.12)) {
        labelAround(q.d.label, q.sx, q.sy, q.r, { size: 10, fill: q.ik === "lot" ? "#ffd58a" : "rgba(236,226,206,.92)", haloC: "rgba(0,0,0,.78)" });
      }
    }
  }

  function* drawCity(p) {
    const A = CBZ.city && CBZ.city.arena;
    if (!A) { text("CITY DISTRICT", 0, (CBZ.CITY && CBZ.CITY.center.z) || -700, p, "rgba(235,245,255,.5)", 18); return; }
    const FR = frontier();
    // the ground (sampled, smoothed), then the ink (coast, roads, buildings)
    if (terrainReady(A, p.bounds)) { drawTerrain(p); terrainPump(); }
    if (atlas) { drawCountryBorders(p); drawAtlas(p); return; }
    if (still) { yield; bakeMode = true; try { yield* inkSteps(p, A); } finally { bakeMode = false; } yield; } else inkLayer(p, A);
    const wanted = MAP_V2() ? starCount() : ((CBZ.game && CBZ.game.wanted) || 0);
    // the tactical layer (blocks, crews, people) once a city block is legible
    const detail = p.sc >= 0.15;
    // THE BRIDGE — the sole chokepoint between mainland and island. WHY it matters
    // mechanically: at 3★+ the cops seal it (roadblocks), so it turns red + SEALED
    // — the map tells you your island escape is cut off.
    if (A.bridge) {
      const b = A.bridge, mz = (b.minZ + b.maxZ) / 2, sealed = wanted >= 3;
      // A small cartographic crossing marker carries the gameplay fact without
      // drawing another giant road ribbon across the terrain.
      if (sealed || detail) {
        const bx = (b.minX + b.maxX) / 2, by = mz;
        if (ICONS_V2()) {
          const sx = p.x(bx), sy = p.z(by);
          drawIcon(ctx, sx, sy, "sealed", { size: sealed ? 8 : 6, tier: sealed, color: sealed ? null : "rgba(220,232,240,.9)" });
          stats.icons++;
          pickAdd(sx, sy, 9, "sealed", "Bridge", sealed ? "Sealed, roadblocks up" : "To the island", bx, by);
          // SEALED is the one bridge word that survives: it is a live obstruction
          // between you and your escape, not a place name you can go and read.
          if (sealed) mapLabel("SEALED", sx, sy - 14, { size: 10, fill: "#ff8b7a", force: true });
        } else {
          dot(bx, by, p, sealed ? "#ff5a4c" : "rgba(220,232,240,.72)", sealed ? 5 : 3);
          text(sealed ? "BRIDGE SEALED" : "BRIDGE", bx, by - 12 / p.sc, p,
            sealed ? "#ff8b7a" : "rgba(225,240,255,.58)", 10);
        }
      }
    }
    // Tactical block/actor ink is useful only when zoomed into a city. At the
    // geographic fit it disappears so terrain and named cities own the map.
    if (detail) {
      drawGangTurf(p); drawStoreControl(p); if (still) yield;   // (in Frontier a quarter is a town, city/turf.js; and the shops that pay you, with what is waiting there)
      if (!still) drawDots(p);
    }
    if (still) yield;
    drawCountryBorders(p);           // whose ground: one stroked path, crisp at any zoom (Gang City)
    // ---- MAP_V2 LIVE GLYPH LAYER: fixed-size at the current zoom so nothing
    //      balloons. POI icons + settlements always; climb marks + board ticks
    //      only once you've zoomed IN (planning detail, not fit-view clutter). ----
    // LABEL PRIORITY, in the cartographic order: the metropolis banner, then
    // TOWNS (point features — a place you navigate to, with a short name that
    // cannot be moved), then REGIONS by size (area features, whose name is the
    // first thing a real chart drops when space runs out). One shared box list,
    // so nothing can ever be drawn on top of anything else.
    if (still) yield;
    drawCountryNames(p);             // nations under every place name (they fade as you zoom in)
    if (!FR) drawCityTitle(p, A);    // Gang City's capital
    if (FR) { drawFrontier(p); if (still) yield; drawLandNames(p); }      // Frontier: its towns, lots, landmarks and homes, and round them its countries
    if (MAP_V2()) {
      if (still) yield;
      if (detail) drawCityPoisLive(p, A); // city services only at city scale
      if (still) yield;
      drawSettlementsLive(p);        // named towns (labels collision-avoided)
    }
    if (still) yield;
    if (!FR) drawMetroNames(p, detail);   // planned cities at the fit, their districts zoomed in
    reserveIconBoxes();
    drawRegionNames(p, A, settlementNameSet());
    drawWaterNames(p, A);
    if (still) yield;
    drawRoadNames(p);                // last claim on space: highways, then country roads
    if (MAP_V2() && (p.sc >= 0.17 || (map._cursor && !ICONS_V2()))) { drawBoardTicks(p); }
    if (!MAP_V2()) {   // the legacy marks (CBZ.CONFIG.MAP_V2 = false), live like everything else now
      drawPoiGlyphs(A.lots, p); if (A.annex) drawPoiGlyphs(A.annex.lots, p);
      drawClimbMarks(p, A); drawBoardTicks(p);
    }
    if (detail && !ICONS_V2()) drawCityLabels(p, A);
    if (detail) drawRentedBoards(p);
    // ---- YOUR LAND & HOMES: always visible at EVERY zoom level so you can
    //      immediately spot your apartment/house the moment you open [M]. ----
    if (CBZ.cityPlots && CBZ.cityPlots.list) drawOwnedPlots(p, detail);
    else if (CBZ.cityOwnsLot && !FR) {   // (Frontier's homes are its destinations, drawn above)
      const ring = (lots) => {
        for (const lot of lots || []) {
          if (!lot.building || !CBZ.cityOwnsLot(lot)) continue;
          const hx0 = p.x(lot.cx), hy0 = p.z(lot.cz);
          drawIcon(ctx, hx0, hy0, "home", { size: 9.5, tier: true }); stats.icons++;
          const hn = (lot.building.home && lot.building.home.name) || lot.building.name || "Home";
          mapLabel("HOME / " + hn, hx0, hy0 - 14, { size: 11, fill: "#8fffb5", haloC: "rgba(0,0,0,.85)", force: true });
        }
      };
      ring(A.lots); if (A.annex) ring(A.annex.lots);
    }
    if (!still) drawBurning(p, A, wanted);
  }
  // who walks and drives about there
  function drawDots(p) {
    for (let i = 0; i < (CBZ.cityPeds || []).length; i += Math.max(1, Math.ceil(CBZ.cityPeds.length / 380))) {
      const ped = CBZ.cityPeds[i]; if (!ped.dead) dot(ped.pos.x, ped.pos.z, p,
        CBZ.cityTargetsPlayer && CBZ.cityTargetsPlayer(ped) ? "#ff3b35" : "rgba(232,238,245,.62)",
        CBZ.cityTargetsPlayer && CBZ.cityTargetsPlayer(ped) ? 3.0 : 1.6);
    }
    // the people a phone keeps off the roster (city/peds.js: the far crowd
    // asleep and THE FAR RECORD) are still standing where they are
    const DP = CBZ.cityDormantPeds;
    if (DP && DP.length) {
      const at = {}, stride = Math.max(1, Math.ceil(DP.length / 380));
      for (let i = 0; i < DP.length; i += stride) {
        const ped = DP[i]; if (!ped || ped.dead || !ped.pos) continue;
        const q = CBZ.cityPersonXZ ? CBZ.cityPersonXZ(ped, at) : ped.pos;
        dot(q.x, q.z, p, "rgba(232,238,245,.62)", 1.6);
      }
    }
    for (const car of CBZ.cityCars || []) if (!car.dead) dot(car.pos.x, car.pos.z, p, "rgba(245,245,255,.7)", 2);
    for (const cop of CBZ.cityCops || []) if (!cop.dead) {
      const hot = CBZ.cityTargetsPlayer && CBZ.cityTargetsPlayer(cop);
      dot(cop.pos.x, cop.pos.z, p, hot ? "#ff3b35" : "#5bd0ff", hot ? 3.2 : 2.7);
    }
    for (const a of CBZ.cityWildlife || []) if (a && !a.dead && CBZ.cityTargetsPlayer && CBZ.cityTargetsPlayer(a)) dot(a.pos.x, a.pos.z, p, "#ff3b35", 3.0);
  }
  // what presses, what burns, what flies, and the job
  function drawBurning(p, A, wanted) {
    // ---- NEED-SURFACING: when a need is pressing, pulse the place that fixes it,
    //      so the map answers "why is this lit? because you need it right now". ----
    const G = CBZ.game, npulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
    function pulseKind(kind, on, col) {
      if (!on) return;
      const want = (lots) => { for (const lot of lots || []) { const b = lot.building; if (b && b.shop && b.shop.kind === kind) { ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(p.x(lot.cx), p.z(lot.cz), 10 + npulse * 5, 0, Math.PI * 2); ctx.stroke(); } } };
      want(A.lots); if (A.annex) want(A.annex.lots);
    }
    pulseKind("food", (G.hunger != null && G.hunger < 35), "#ff9e6b");
    pulseKind("hospital", (CBZ.player && CBZ.player.hp != null && CBZ.player.hp < (CBZ.player.maxHp || 200) * 0.4), "#ff5b6b");
    // ---- HEAT LAYER: where the police think you are + the air threat ----
    if (wanted >= 1 && G.cityLastKnown) {
      const lk = G.cityLastKnown, rr2 = (12 + wanted * 10) * p.sc;
      ctx.strokeStyle = "rgba(255,70,55," + (0.35 + 0.25 * npulse).toFixed(2) + ")"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x(lk.x), p.z(lk.z), rr2 * (0.7 + 0.3 * npulse), 0, Math.PI * 2); ctx.stroke();
      if (ICONS_V2()) {
        // The pulsing red ring already says "they think you are here"; the eye
        // names it on hover instead of stamping LAST SEEN over the streets.
        const ex = p.x(lk.x), ey = p.z(lk.z) - Math.min(60, rr2 * 0.7) - 10;
        drawIcon(ctx, ex, ey, "seen", { size: 7 }); stats.icons++;
        pickAdd(ex, ey, 8, "seen", "Last known position", wanted + "★ search area", lk.x, lk.z);
      } else {
        text("LAST SEEN", lk.x, lk.z - (14 + wanted * 10), p, "rgba(255,140,120,.7)", 10);
      }
    }
    if (wanted >= 3 && CBZ.cityChopperPos) {
      const hp = CBZ.cityChopperPos();
      if (hp) {
        const mx = p.x(hp.x), mz = p.z(hp.z);
        ctx.save(); ctx.translate(mx, mz); ctx.rotate(performance.now() * 0.009);
        ctx.strokeStyle = "#ff5040"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke(); ctx.restore();
        ctx.fillStyle = "#ff5040"; ctx.beginPath(); ctx.arc(mx, mz, 3, 0, Math.PI * 2); ctx.fill();
        if (ICONS_V2()) pickAdd(mx, mz, 10, "chopper", "Police helicopter", "Hunting you", hp.x, hp.z);
      }
    }
    // the army's column, where somebody last saw it (city/armyhunt.js seen)
    if ((wanted >= 5 || CBZ.armyHunt && CBZ.armyHunt.quarry && CBZ.armyHunt.quarry()) && CBZ.armyHunt) {
      const L = CBZ.armyHunt.seen();
      for (let k = 0; k < L.length; k++) {
        const q = L[k], mx = p.x(q.x), mz = p.z(q.z);
        ctx.save(); ctx.globalAlpha = Math.max(0.35, 1 - q.ago / 24); ctx.fillStyle = "#ff9234"; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = 1.2;
        for (let j = -1; j <= 1; j += 2) { ctx.beginPath(); ctx.rect(mx - 4, mz + j * 5.4 - 3.6, 8, 7.2); ctx.fill(); ctx.stroke(); }
        ctx.restore();
        if (ICONS_V2()) pickAdd(mx, mz, 12, "seen", "Army column", q.ago < 3 ? "In sight" : "Seen " + Math.round(q.ago) + " s ago", q.x, q.z);
      }
    }
    // 5★ Military air threats: fighter jets, Apache gunship, inbound missiles
    if (CBZ.cityAirThreats) {
      const th = CBZ.cityAirThreats();
      if (th) {
        for (let k = 0; k < th.helis.length; k++) {
          const h = th.helis[k];
          const mx = p.x(h.x), mz = p.z(h.z);
          ctx.save(); ctx.translate(mx, mz); ctx.rotate(performance.now() * 0.009);
          ctx.strokeStyle = "#ff9234"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke(); ctx.restore();
          ctx.fillStyle = "#ff9234"; ctx.beginPath(); ctx.arc(mx, mz, 3.2, 0, Math.PI * 2); ctx.fill();
          if (ICONS_V2()) pickAdd(mx, mz, 11, "chopper", "AH-64 Gunship", "Military air support", h.x, h.z);
        }
        for (let k = 0; k < th.jets.length; k++) {
          const fj = th.jets[k];
          const mx = p.x(fj.x), mz = p.z(fj.z);
          // fullmap is north-up (-Z = screen up), jet world forward = (sin h, cos h)
          const rot = Math.atan2(Math.sin(fj.heading), -Math.cos(fj.heading));
          ctx.save(); ctx.translate(mx, mz); ctx.rotate(rot);
          ctx.fillStyle = "#ff5a36"; ctx.strokeStyle = "rgba(0,0,0,.8)"; ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, -9); ctx.lineTo(8, 5); ctx.lineTo(2.4, 3.2); ctx.lineTo(0, 7.5);
          ctx.lineTo(-2.4, 3.2); ctx.lineTo(-8, 5); ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.restore();
          if (ICONS_V2()) pickAdd(mx, mz, 11, "fighter", fj.label || "Fighter", "Air intercept (" + fj.phase + ")", fj.x, fj.z);
        }
        for (let k = 0; k < th.missiles.length; k++) {
          const ms = th.missiles[k];
          const mx = p.x(ms.x), mz = p.z(ms.z);
          ctx.fillStyle = npulse > 0.5 ? "#fff48a" : "#ff3b30";
          ctx.beginPath(); ctx.moveTo(mx, mz - 4.5); ctx.lineTo(mx + 4.5, mz); ctx.lineTo(mx, mz + 4.5); ctx.lineTo(mx - 4.5, mz); ctx.closePath(); ctx.fill();
        }
      }
    }
    const job = CBZ.game.cityJob;
    if (job && job.dest) {
      // THE OBJECTIVE KEEPS ITS WORD. Everything else on this map went silent;
      // the thing you are being paid to reach did not.
      const jx = p.x(job.dest.x), jy = p.z(job.dest.z);
      const jn = String(job.desc || "Job").slice(0, 34);
      if (ICONS_V2()) {
        drawIcon(ctx, jx, jy, "mission", { size: 9, tier: true }); stats.icons++;
        mapLabel(jn, jx, jy - 14, { size: 11, fill: "#bfffd9", force: true });
        pickAdd(jx, jy, 11, "mission", jn, job.reward ? "Pays $" + Math.round(job.reward).toLocaleString() : "Active objective", job.dest.x, job.dest.z);
      } else drawPoi(job.dest.x, job.dest.z, p, "#7ed957", "JOB", true, "mission");
    }
  }

  function drawOwnedPlots(p, detail) {
    let list = [];
    try { list = CBZ.cityPlots.list() || []; } catch (e) { list = []; }
    if (!list.length) return;
    const pg = CBZ.game.playerGang;
    const col = (pg && pg.founded && pg.color != null) ? pg.color : 0x7ed957;
    const hx = hex6(col), r = (col >> 16) & 255, gg = (col >> 8) & 255, b = col & 255;
    for (const plot of list) {
      const R = plot.rect; if (!R) continue;
      const x0 = p.x(R.minX), y0 = p.z(R.minZ), w = (R.maxX - R.minX) * p.sc, h = (R.maxZ - R.minZ) * p.sc;
      ctx.fillStyle = "rgba(" + r + "," + gg + "," + b + ",0.30)";
      ctx.fillRect(x0, y0, w, h);
      ctx.strokeStyle = hx; ctx.lineWidth = Math.max(1.5, Math.min(3, p.sc * 0.4));
      ctx.strokeRect(x0, y0, w, h);
      // what stands on it: pieces drawn at their true footprint once zoomed in
      if (detail && p.sc > 1.2 && CBZ.compoundKit && CBZ.compoundKit.piecesOn) {
        let pcs = [];
        try { pcs = CBZ.compoundKit.piecesOn(plot) || []; } catch (e) { pcs = []; }
        ctx.fillStyle = "rgba(24,26,30,.85)";
        for (const pc of pcs) {
          if (!pc || !pc.alive || !pc.colliders || !pc.colliders.length) continue;
          for (const c of pc.colliders) {
            if (c.minX == null) continue;
            ctx.fillRect(p.x(c.minX), p.z(c.minZ), Math.max(1, (c.maxX - c.minX) * p.sc), Math.max(1, (c.maxZ - c.minZ) * p.sc));
          }
        }
      }
      const cx = p.x(plot.center.x), cy = p.z(plot.center.z);
      const lot = plot.lot, bld = lot && lot.building;
      const isMainHome = !!(CBZ.game.cityHome && CBZ.game.cityHome.lot === lot);
      const isHomeProp = isMainHome || !!(bld && bld.home);
      const homeTitle = (bld && bld.home && bld.home.name) || plot.title || plot.name || "Home";
      const subParts = [];
      if (plot.address && plot.address !== homeTitle) subParts.push(plot.address);
      if (bld && bld.home && bld.home.floorY > 1) {
        const flNo = Math.round(bld.home.floorY / (bld.FH || 3.2));
        const unitLbl = (bld._flat && bld._flat.unit && bld._flat.unit.label) || bld.home.unitLabel || "";
        subParts.push("Floor " + flNo + (unitLbl ? " · " + unitLbl : ""));
      }
      const hoverSub = subParts.length ? subParts.join(" · ") : (plot.cleared ? "Your land, cleared" : "Your property");
      // Always draw a crisp Home badge on owned homes/properties at EVERY zoom
      // level so your apartment never disappears when the map opens zoomed out.
      if (ICONS_V2()) {
        if (isMainHome) {
          ctx.save();
          ctx.strokeStyle = "#39ff88"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(cx, cy, 12.5, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
        drawIcon(ctx, cx, cy, "home", { size: isMainHome ? 9.5 : 8, tier: true }); stats.icons++;
        pickAdd(cx, cy, Math.max(12, Math.min(w, h) * 0.5), "home", isHomeProp ? ("Home / " + homeTitle) : (plot.name || "Your property"), hoverSub, plot.center.x, plot.center.z);
      }
      if (isHomeProp || (detail && p.sc > 0.6)) {
        const lbl = isMainHome ? ("HOME / " + homeTitle) : (isHomeProp ? homeTitle : (plot.name || "Yours"));
        mapLabel(lbl, cx, Math.min(y0, cy - 11) - 6, { size: isMainHome ? 12 : 11, fill: isHomeProp ? "#9bffbc" : hx, haloC: "rgba(0,0,0,.86)", force: true });
      }
    }
  }

  function drawGrid(p) {
    const b = p.bounds;
    ctx.strokeStyle = "rgba(125,231,255,.08)"; ctx.lineWidth = 1;
    const gap = Math.max(10, Math.ceil(Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 12 / 10) * 10);
    for (let x = Math.ceil(b.minX / gap) * gap; x <= b.maxX; x += gap) line(x, b.minZ, x, b.maxZ, p, ctx.strokeStyle, 1);
    for (let z = Math.ceil(b.minZ / gap) * gap; z <= b.maxZ; z += gap) line(b.minX, z, b.maxX, z, p, ctx.strokeStyle, 1);
  }

  /* Whole, or a piece at a time (yield) for the picture made ahead: PREP. That one is without whatever moves: `still`. */
  let still = false;
  function draw() {
    if (!map.active) { PREP.ok = false; PREP.it = null; }
    if (BASE.on) { const p = makeProjection(boundsFor(mode())); if (baseGood(p)) { drawOnBase(p); return; } BASE.on = false; ink.key = ""; ink.p = null; }
    const it = drawSteps(); while (!it.next().done);
  }
  /* As long as he only looks, the chart under the marks is the one it opened with (kept on the ink plate, which has nothing else
     to do till he moves it), and a picture is that and whoever is about on it: twenty strokes, not six hundred. */
  const BASE = { on: false, vk: "", at: 0, wv: "", map: "", sealed: false, picks: null, boxes: null, stats: null };
  const viewOf = function (p) { return p.sc.toFixed(5) + "," + p.left.toFixed(1) + "," + p.top.toFixed(1) + "," + W + "x" + H + "@" + S; };
  function baseKeep(p) {
    if (ink.cv.width !== cv.width || ink.cv.height !== cv.height) { ink.cv.width = cv.width; ink.cv.height = cv.height; }
    const g = ink.cv.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(cv, 0, 0);
    BASE.on = true; BASE.vk = viewOf(p); BASE.at = performance.now(); BASE.wv = worldVersion(TERR.A); BASE.map = terrainKey(TERR.A); BASE.sealed = starCount() >= 3;
    BASE.picks = map._picks.slice(); BASE.boxes = labelBoxes.slice(); BASE.stats = Object.assign({}, stats); ink.key = "base"; ink.p = p;
  }
  function baseGood(p) {
    const A = CBZ.city && CBZ.city.arena;
    return map.active && mode() === "city" && A === TERR.A && !PICK && !drag && !tGesture && !launcherContext() && BASE.vk === viewOf(p) && ink.cv.width === cv.width &&
      BASE.map === terrainKey(A) && BASE.sealed === starCount() >= 3 && (performance.now() - BASE.at < 20000 || BASE.wv === worldVersion(A));
  }
  function drawOnBase(p) {
    map.projection = p; Object.assign(stats, BASE.stats); map._picks = BASE.picks.slice(); labelBoxes = BASE.boxes.slice();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(ink.cv, 0, 0); ctx.setTransform(S, 0, 0, S, 0, 0);
    marks(p); drawWords("city", frontier(), false);
  }
  function marks(p) {
    if (p.sc >= 0.15) drawDots(p);
    drawBurning(p, TERR.A, MAP_V2() ? starCount() : ((CBZ.game && CBZ.game.wanted) || 0));
    drawLive(p); drawHoverTip(p); if (MAP_V2()) drawWantedStars(starCount());
  }
  function* drawSteps() {
    if (!ctx) return;
    const which = mode(), p = map.projection = makeProjection(boundsFor(which));
    const launcher = !PICK ? launcherContext() : null;
    const fireControl = !!launcher;
    const FR = frontier();
    const mapName = which === "archipelago" && CBZ.ARCHIPELAGO_MAP && CBZ.ARCHIPELAGO_MAP.name ? String(CBZ.ARCHIPELAGO_MAP.name).toUpperCase() : null;
    if (titleEl) {
      const t = PICK ? PICK.title
        : fireControl ? "TARGET"
        : (mapName || (FR ? "FRONTIER" : MODE_TITLE[which]) || "AREA MAP");
      if (titleEl.textContent !== t) titleEl.textContent = t;
    }
    if (placeHint && (PICK || fireControl) && placeHint.textContent) placeHint.textContent = "";
    root.classList.toggle("hint-keep", !!(PICK || fireControl));
    if (launchBtn) {
      launchBtn.hidden = !fireControl && !PICK;
      launchBtn.disabled = PICK ? PICK.x == null || !!PICK.error : !activeWaypoint("city");
      const label = !PICK ? "Fire" : PICK.reviewAt && !PICK.review ? "Review" : PICK.confirm;
      if (launchBtn.textContent !== label) launchBtn.textContent = label;
    }
    if (clearBtn) {
      if (PICK) { if (clearBtn.textContent !== "Cancel") clearBtn.textContent = "Cancel"; }
      else if (clearBtn.textContent === "Cancel") keycaps();
      // there is nothing to clear until there is a waypoint
      clearBtn.hidden = !PICK && !activeWaypoint();
    }
    root.classList.toggle("fullmap-picking", !!PICK); root.classList.toggle("fullmap-kind", !!PICK && /^(?:person|go)$/.test(PICK.tone));
    // one frame, one census: every icon, label, overlap and pick below is
    // counted from scratch, which is what makes CBZ.mapAudit() a measurement
    // rather than an opinion.
    stats.icons = stats.labels = stats.overlaps = stats.hoverable = 0;
    stats.merged = stats.skipped = stats.furniture = stats.plate = 0;
    stats.zoom = panMode(which) ? map.view.z : 1; stats.mode = which;
    labelBoxes = []; words = []; map._picks = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(S, 0, 0, S, 0, 0);   // every drawing below is in CSS pixels
    if (which === "city") {
      // the open sea the sampled ground fades into at its edge
      const dw = TERRAIN_WATER.deep;
      ctx.fillStyle = "rgb(" + dw[0] + "," + dw[1] + "," + dw[2] + ")"; ctx.fillRect(0, 0, W, H);
    } else if (which === "survival" || which === "archipelago") {
      // OCEAN: the archipelago floats on water, not a black void — depth
      // gradient + pre-seeded wave glyphs so the sea reads as sea.
      drawOcean();
    } else {
      ctx.fillStyle = "#08111d"; ctx.fillRect(0, 0, W, H);
    }
    // The city view is a geographic terrain map, not graph paper. Prison and
    // survival retain their small tactical grid.
    if (!panMode(which)) drawGrid(p);
    if (still) yield;
    if (which === "survival") drawSurvival(p);
    else if (which === "city") yield* drawCity(p);
    else if (which === "archipelago") drawIsles(p);
    else drawEscape(p);
    if (atlas) drawPlayer(p); else if (!still) drawLive(p); else yield;
    drawVignette();   // soft dark edges pull the eye to the chart, not the frame
    // THE ONE LABEL YOU ASKED FOR, last so nothing can paint over it.
    if (atlas) return;
    if (!still) drawHoverTip(p);
    if (panMode(which)) {
      drawCompassRose();
      drawScaleBar(p);
      if (which === "city") drawWhereChip();
      if (MAP_V2() && !still) drawWantedStars(starCount());   // only rendered when > 0
    } else {
      ctx.fillStyle = "rgba(223,250,255,.82)"; ctx.font = "700 14px Fredoka, sans-serif"; ctx.textAlign = "center";
      ctx.fillText("N", LAY ? LAY.compass.x : W / 2, LAY ? LAY.compass.y : 18); stats.furniture++;
    }
    if (still) yield;
    drawWords(which, FR, fireControl);
  }
  function drawLive(p) { drawGunSky(p); drawActiveSorties(p); if (mode() === "city") drawDrones(p); drawWaypoint(p); drawPlayer(p); }
  // the chips and the key round the chart
  function drawWords(which, FR, fireControl) {
    const wp = activeWaypoint();
    const route = activeRoute();
    if (PICK) {
      const pp = PICK.origin || CBZ.player?.pos;
      const d = PICK.x != null && pp ? Math.hypot(PICK.x - pp.x, PICK.z - pp.z) : 0;
      if (readout) {
        const distance = d >= 1000 ? (d / 1000).toFixed(1) + " km" : Math.round(d) + " m";
        const line = PICK.error || (PICK.x == null ? (PICK.targets ? "" : PICK.ask || "Select a target") : PICK.review || [PICK.label, distance].filter(Boolean).join(" · "));
        readout.hidden = !line;
        if (readout.textContent !== line) readout.textContent = line;
      }
      if (legend && map._legendHTML !== "") { map._legendHTML = ""; legend.innerHTML = ""; }
      chromeCheck();
      return;
    }
    if (readout) {
      if (fireControl && _fcErr && performance.now() < _fcErrUntil) {
        readout.textContent = _fcErr;
      } else {
        readout.textContent = wp
          ? (fireControl ? "Impact point: " : "Route: ") + waypointDistance(wp) + "m - " + wp.label + (!fireControl && route && route.kind === "fallback" ? " (direct)" : "")
          : (fireControl ? "No impact point designated" : "No waypoint set");
      }
      // "No waypoint set" is not news: the chip shows when it has something to say
      readout.hidden = !wp && !fireControl;
    }
    if (legend) setLegend(keyHTML(which, FR));
    chromeCheck();
  }
  map.draw = draw;
  // THE KEY CHIP: folded on a phone, open on a desk; remembered for the session
  map._keyOpen = !CBZ.touchMode && !PHONE;
  function setKeyOpen(on, quiet) {
    map._keyOpen = !!on;
    root.classList.toggle("key-open", map._keyOpen);
    if (keyBtn) keyBtn.setAttribute("aria-expanded", map._keyOpen ? "true" : "false");
    if (map.active && !quiet) { measureChrome(); draw(); }
  }
  if (keyBtn) keyBtn.addEventListener("click", function (e) { e.preventDefault(); setKeyOpen(!map._keyOpen); });
  // a turned phone, a resized window: the chart is re-measured, the view kept
  function onResize() {
    if (!map.active) return;
    sizeCanvas(true);
    if (atlas) atlasMeasure();
    if (panMode()) clampPan();
    draw();
  }
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", function () { setTimeout(onResize, 120); });
  // a click on the dimmed page round the framed chart (a desk) closes it; a
  // pan that merely ends out there does not
  let downOnBackdrop = false;
  root.addEventListener("mousedown", function (e) { downOnBackdrop = e.target === root; });
  root.addEventListener("click", function (e) { if (e.target === root && downOnBackdrop) close(); downOnBackdrop = false; });
  // the controls changed (a waypoint appeared, the Key opened): re-measure them
  function chromeCheck() { if (map.active && chromeState() !== map._chromeKey) measureChrome(); }

  // ---- THE KEY ---------------------------------------------------------------
  // One compact panel, folded behind a "Key" chip on a phone and open beside
  // the chart on a desk. It names the marks actually on THIS map, in pictures
  // (the chart and its key are one vocabulary), and nothing that is not:
  // Frontier's key has no crews. No instructions in it: tapping a place is how you find out.
  function setLegend(html) {
    // rebuilt every redraw, written only when it changed (a dozen data-URI
    // pictograms re-decoded 12x a second would be the cost otherwise)
    if (html === map._legendHTML) return;
    map._legendHTML = html;
    legend.innerHTML = html;
    if (map.active && map._keyOpen) measureChrome();
  }
  function keyItem(kind, label) {
    const u = ICONS_V2() ? iconDataURL(kind) : null;
    return u ? "<span><i class='ki' style=\"background-image:url(" + u + ")\"></i>" + esc(label) + "</span>"
      : "<span><i style='background:" + iconSpec(kind).c + "'></i>" + esc(label) + "</span>";
  }
  function keySwatch(css, label, cls) { return "<span><i class='" + (cls || "") + "' style='" + css + "'></i>" + esc(label) + "</span>"; }
  function keyGroup(title, body) { return body ? "<div class='kg'><b>" + esc(title) + "</b>" + body + "</div>" : ""; }
  function keyHTML(which, FR) {
    const you = keySwatch("background:#ff9b3d", "You") + keySwatch("background:#7de7ff", "Route");
    if (which === "escape") return keyGroup("Map", you + keySwatch("background:#c792ea", "Hatch") + keySwatch("background:#ffd451", "Guard") + keySwatch("background:#39ff88", "Exit"));
    if (which === "survival") return keyGroup("Map", you + keySwatch("background:#ffe38a", "High ground") + keySwatch("background:#e8eef5", "Survivor"));
    if (which === "archipelago") {
      return keyGroup("Map", you) + keyGroup("Places", keyItem("police", "Police") + keyItem("hospital", "Hospital") + keyItem("fire", "Fire") +
        keyItem("bank", "Bank") + keyItem("hotel", "Hotel") + keyItem("guns", "Guns") + keyItem("carlot", "Cars") + keyItem("bar", "Bar") + keyItem("clothing", "Clothes"));
    }
    const road = keySwatch("background:" + ROAD_HWY + ";box-shadow:0 0 0 1.5px " + ROAD_CASE, "Highway", "bar") +
      keySwatch("background:#d6d1c6;box-shadow:0 0 0 1px rgba(14,18,24,.72)", "Building", "sq");
    if (FR) {
      return keyGroup("Map", you + road) +
        keyGroup("Places", (lands() ? keySwatch("background:repeating-linear-gradient(90deg,#f6eedc 0 5px,transparent 5px 8px)", "Border", "bar") + (countryPaths() && countryPaths().hasWar ? keySwatch("background:repeating-linear-gradient(90deg,#ff5446 0 8px,transparent 8px 10px)", "Front", "bar") : "") + keyItem("sealed", "Border post") : keyItem("town", "Town")) + keyItem("lot", "Land for sale") + keyItem("land", "Your land") +
          keyItem("estate", "House for sale") + keyItem("home", "Your home") + keyItem("fort", "Landmark")) +
        keyGroup("Heat", keySwatch("background:#ff6a5a", "Police") + keyItem("seen", "Last seen"));
    }
    // Gang City. Its nations are only in the key while there are any, the
    // front only while a war is on.
    let nations = "";
    if (countriesShown()) {
      let war = false;
      try {
        const bp = countryPaths();
        war = !!(bp && bp.hasWar) || (CBZ.countryList(true) || []).some(function (c) { return c && c.atWar === true; });
      } catch (e) { war = false; }
      nations = keySwatch("background:repeating-linear-gradient(90deg,#f6eedc 0 5px,transparent 5px 8px)", "Border", "bar") +
        (war ? keySwatch("background:repeating-linear-gradient(90deg,#ff5446 0 8px,transparent 8px 10px)", "Front", "bar") : "");
    }
    let html = keyGroup("Map", you + road + keyItem("home", "Home") + keyItem("mission", "Job") + keyItem("town", "Town") + nations);
    html += keyGroup("Heat", keySwatch("background:#ff6a5a", "Police") + keyItem("chopper", "Chopper") + keyItem("seen", "Last seen"));
    if (ICONS_V2()) html += keyGroup("Places", keyItem("hospital", "Hospital") + keyItem("bank", "Bank") + keyItem("guns", "Guns") +
      keyItem("gas", "Fuel") + keyItem("casino", "Casino") + keyItem("carlot", "Cars") + keyItem("food", "Food") + keyItem("board", "Your boards"));
    // one chip per rival crew: tapping it routes to their HQ
    let terr = "";
    for (const gang of CBZ.cityGangs || []) {
      if (!gang || gang.isPlayer || gang.absorbed || !gang.turf || !gang.turf.length) continue;
      terr += "<span class='fmGangChip' data-gang='" + esc(String(gang.id)) + "'>" +
        "<i style='background:" + hex6(gang.color) + "'></i>" + esc(gang.name || "Gang") + "</span>";
    }
    html += keyGroup("Crews", terr);
    return html;
  }
  function esc(s) { return String(s).replace(/[<>&"]/g, function (c) { return c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : "&quot;"; }); }
  // delegated click: a gang swatch in the legend routes to that crew's HQ, then
  // closes the map so the on-screen arrow takes over (mirrors clicking the canvas).
  if (legend) legend.addEventListener("click", function (e) {
    const chip = e.target && e.target.closest && e.target.closest(".fmGangChip");
    if (!chip) return;
    const id = chip.getAttribute("data-gang");
    if (id != null && setGangWaypoint(id)) close();
  });

  let _guideT = 0, _guideRot = "", _guideDist = "", _guideLab = "";
  function updateGuide(dt) {
    const wp = activeWaypoint();
    if (!guide) return;
    // ~8Hz is plenty for a HUD compass — this used to run nav pathing + three
    // DOM writes every frame, with the map closed, forever. Event-driven calls
    // (waypoint set/cleared, map open/close) pass no dt and refresh NOW.
    if (dt == null) _guideT = 0; else _guideT -= dt;
    if (_guideT > 0) return;
    _guideT = 0.125;
    // 8 Hz, and every set() is a compare-before-write: touch.js can raise
    // CBZ.touchMode long after the arrow first appeared (first finger on a
    // hybrid), and the arrow shows without the map ever having been opened.
    keycaps();
    guide.classList.toggle("show", !!wp && !map.active);
    if (!wp || !CBZ.player || !CBZ.player.pos) return;
    const nav = CBZ.navigation && CBZ.navigation.next(activeRoute(), CBZ.player.pos);
    const target = nav ? nav.target : wp;
    const dx = target.x - CBZ.player.pos.x, dz = target.z - CBZ.player.pos.z;
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
    const right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const forward = -dx * Math.sin(yaw) - dz * Math.cos(yaw);
    const rot = "rotate(" + (Math.atan2(right, forward) * 180 / Math.PI).toFixed(1) + "deg)";
    if (arrow && rot !== _guideRot) { arrow.style.transform = rot; _guideRot = rot; }
    const ds = (nav ? Math.round(nav.remaining) : Math.round(Math.hypot(dx, dz))) + "m";
    if (distEl && ds !== _guideDist) { distEl.textContent = ds; _guideDist = ds; }
    const lab = (nav ? nav.instruction + " - " : "") + (wp.label || "Waypoint");
    if (labelEl && lab !== _guideLab) { labelEl.textContent = lab; _guideLab = lab; }
  }

  // canvas-space (W×H) coords from a mouse event
  function evCanvas(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  // ---- TAP-TO-IDENTIFY (touch) ---------------------------------------------
  // Hover does not exist on a touch screen, so the label has to be asked for.
  // First tap on an icon SELECTS it and shows its name; tapping the SAME icon
  // again commits it as your waypoint (so identifying a place and routing to it
  // is one gesture repeated, not two different ones); tapping empty map
  // dismisses the label and drops a waypoint exactly as it always did.
  // Returns true when the tap was consumed by the icon layer.
  function touchTap(c) {
    if (PICK || patriotContext() || !CBZ.touchMode || !ICONS_V2()) return false;
    const hit = pickAt(c.x, c.y);
    if (!hit) { if (map._sel) { map._sel = null; draw(); } return false; }
    const same = map._sel && Math.abs(map._sel.wx - hit.wx) < 0.01 && Math.abs(map._sel.wz - hit.wz) < 0.01;
    if (same) {
      map._sel = null;
      if (hit.wx != null) setWaypoint(hit.wx, hit.wz, hit.label);
      return true;
    }
    map._sel = { wx: hit.wx, wz: hit.wz, kind: hit.kind, label: hit.label, sub: hit.sub, r: hit.r };
    draw();
    return true;
  }
  // ONE tap or click on the chart. A DESTINATION under it (a Frontier town,
  // lot, landmark or home) routes there at once, to its door or frontage, and
  // names it; any other icon is identified by the first touch tap and routed
  // by the second (touchTap); open map drops a waypoint where you touched.
  function destAt(cx, cy) {
    const list = map._picks, reach = CBZ.touchMode ? 14 : 5;
    let best = null, bd = Infinity;
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      if (!q.go) continue;
      const d = Math.hypot(q.x - cx, q.y - cy);
      if (d > q.r + reach) continue;
      const score = d - iconSpec(q.kind).r * 0.06;
      if (score < bd) { bd = score; best = q; }
    }
    return best;
  }
  function tapAt(c) {
    if (atlas) {
      const p = map.projection;
      let i = lands().at(p.wx(c.x), p.wz(c.y)), best = 14;
      for (const q of atlas.data.countries) {
        const d = Math.hypot(c.x-p.x(q.x), c.y-p.z(q.z));
        if (d < best) { best = d; i = q.i; }
      }
      if (i >= 0) { atlasRefresh(i); draw(); }
      return;
    }
    if (!PICK && !patriotContext()) {
      const d = destAt(c.x, c.y);
      if (d) {
        map._sel = { wx: d.wx, wz: d.wz, kind: d.kind, label: d.label, sub: d.sub, r: d.r };
        setWaypoint(d.go.x, d.go.z, d.go.label, { exact: true });
        return;
      }
    }
    if (touchTap(c)) return;
    const p = map.projection || makeProjection(boundsFor(mode()));
    setWaypoint(p.wx(c.x), p.wz(c.y));
  }
  function placeFromEvent(e) {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    tapAt(evCanvas(e));
  }

  // CITY map gets pan + zoom; every other mode keeps the plain place-on-click.
  // Drag-vs-click uses an 8px threshold so slight mouse jitter during a click
  // never swallows target placement while a real drag pans the chart cleanly.
  let drag = null;   // { startX, startY, button, ox, oz, moved }
  cv.addEventListener("mousedown", function (e) {
    if (!panMode()) { placeFromEvent(e); return; }
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    const c = evCanvas(e);
    drag = { startX: c.x, startY: c.y, button: e.button, ox: map.view.ox, oz: map.view.oz, moved: false };
  });
  cv.addEventListener("mousemove", function (e) {
    const c = evCanvas(e);
    // HOVER IS THE LABEL. Tracked in every mode now (the prison map has icons
    // too), but NEVER on touch: a synthesized mousemove at the tap point would
    // otherwise render a hover affordance on a device that cannot hover.
    if (!CBZ.touchMode) {
      const had = map._cursor;
      map._cursor = { x: c.x, y: c.y };
      if (map.active && !drag) {
        if (PICK || patriotContext()) {
          draw();
        } else if (ICONS_V2()) {
          const now = pickAt(c.x, c.y), was = map._hoverKey || "";
          const key = now ? now.label + "@" + now.x.toFixed(0) + "," + now.y.toFixed(0) : "";
          // redraw only when the NAMED thing changes, not on every mouse pixel
          if (key !== was) { map._hoverKey = key; draw(); }
          else if (!had) draw();
        }
      }
    } else if (panMode()) map._cursor = { x: c.x, y: c.y };
    if (!drag) return;
    const dx = c.x - drag.startX, dy = c.y - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 8) return;   // still a potential click
    drag.moved = true;
    const p = map.projection; if (!p) return;
    // pan: keep the world point under the press fixed by moving the centre
    map.view.ox = drag.ox - dx / p.sc;
    map.view.oz = drag.oz - dy / p.sc;
    clampPan();
    draw();
  });
  function endDrag(e) {
    if (!drag) return;
    const d = drag; drag = null;
    if (!panMode()) return;
    // a clean click (left OR right, as before): a destination, an icon, or the map
    if (!d.moved && (e.button === 0 || e.button === 2) && e.target === cv) tapAt(evCanvas(e));
    else if (d.moved && map.active) draw();   // the pan ended: the ink re-draws for where it stopped
  }
  window.addEventListener("mouseup", endDrag);
  cv.addEventListener("mouseleave", function () {
    // the cursor left the chart, so the one hover label goes with it
    if (map._cursor) { map._cursor = null; map._hoverKey = ""; if (map.active) draw(); }
  });
  // Native touch pan, two-finger pinch-zoom, and crisp tap-to-pick on #fullMapCanvas
  let tGesture = null;
  cv.addEventListener("touchstart", function (e) {
    if (!map.active || !e.touches || !e.touches.length) return;
    e.preventDefault();
    if (e.touches.length === 1) {
      const c = evCanvas(e.touches[0]);
      tGesture = { kind: "pan", startX: c.x, startY: c.y, lastX: c.x, lastY: c.y, ox: map.view.ox, oz: map.view.oz, moved: false };
    } else if (e.touches.length >= 2 && panMode()) {
      const a = evCanvas(e.touches[0]), b = evCanvas(e.touches[1]);
      const p = map.projection;
      const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
      tGesture = {
        kind: "pinch", dist0: Math.max(12, Math.hypot(b.x - a.x, b.y - a.y)), z0: map.view.z,
        wx: p ? p.wx(mx) : map.view.ox, wz: p ? p.wz(my) : map.view.oz, moved: true,
      };
    }
  }, { passive: false });
  cv.addEventListener("touchmove", function (e) {
    if (!tGesture || !map.active || !e.touches || !e.touches.length) return;
    e.preventDefault();
    if (tGesture.kind === "pinch" && e.touches.length >= 2 && panMode()) {
      const a = evCanvas(e.touches[0]), b = evCanvas(e.touches[1]);
      const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
      const d = Math.max(12, Math.hypot(b.x - a.x, b.y - a.y));
      map.view.z = clampZoom(tGesture.z0 * (d / tGesture.dist0));
      const np = makeProjection(boundsFor(mode()));
      map.view.ox += tGesture.wx - np.wx(mx);
      map.view.oz += tGesture.wz - np.wz(my);
      clampPan();
      draw();
    } else if (tGesture.kind === "pan" && e.touches.length === 1) {
      const c = evCanvas(e.touches[0]);
      tGesture.lastX = c.x; tGesture.lastY = c.y;
      const dx = c.x - tGesture.startX, dy = c.y - tGesture.startY;
      if (!tGesture.moved && Math.hypot(dx, dy) < 10) return;
      tGesture.moved = true;
      if (!panMode()) return;
      const p = map.projection; if (!p) return;
      map.view.ox = tGesture.ox - dx / p.sc;
      map.view.oz = tGesture.oz - dy / p.sc;
      clampPan();
      draw();
    }
  }, { passive: false });
  function endTouch(e) {
    if (!tGesture) return;
    const g0 = tGesture;
    if (!e.touches || e.touches.length === 0) tGesture = null;
    if (e.type === "touchend" && g0.kind === "pan" && !g0.moved && (!e.touches || e.touches.length === 0)) {
      if (e.cancelable) e.preventDefault();
      tapAt({ x: g0.lastX, y: g0.lastY });
    } else if (!tGesture && map.active) draw();   // the gesture ended: the ink re-draws for where it stopped
  }
  cv.addEventListener("touchend", endTouch, { passive: false });
  cv.addEventListener("touchcancel", endTouch, { passive: false });
  cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  // ZOOM-TO-CURSOR wheel: keep the world point under the cursor fixed while the
  // zoom changes (the standard map-zoom feel), then re-clamp the pan.
  cv.addEventListener("wheel", function (e) {
    if (!panMode() || !map.active) return;
    e.preventDefault();
    const c = evCanvas(e);
    const p = map.projection; if (!p) return;
    const wx = p.wx(c.x), wz = p.wz(c.y);
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nz = clampZoom(map.view.z * factor);
    if (nz === map.view.z) return;
    map.view.z = nz;
    // recompute the projection at the new zoom, then shift ox/oz so (wx,wz)
    // lands back under the cursor.
    const np = makeProjection(boundsFor(mode()));
    map.view.ox += wx - np.wx(c.x);
    map.view.oz += wz - np.wz(c.y);
    clampPan();
    draw();
  }, { passive: false });
  // ---- TOUCH ZOOM CHIPS (owner ask: "zoom the map on my iPad") --------------
  // The wheel above and the F fit key were the map's ONLY zoom inputs — neither
  // exists on touch, and open() drops the city view zoomed-IN on the player, so
  // an iPad could never zoom back out. The +/− chips (index.html, revealed only
  // under body.touch) step map.view.z through the SAME clampZoom the wheel
  // uses, with ox/oz untouched — zoom stays centred on the current view centre.
  // Tap = one step; hold = repeat after a beat. ONE global timer, killed on
  // touchend/touchcancel/mouseup/mouseleave AND in close(), so a lifted finger
  // can never leave the map zooming by itself (the touch layer's stale rule).
  const ZOOM_STEP = 1.25, ZOOM_HOLD_MS = 320, ZOOM_REPEAT_MS = 110;
  let zoomHoldT = 0, zoomTickT = 0;
  function zoomStep(dir) {
    if (!map.active || !panMode()) return;
    const nz = clampZoom(map.view.z * (dir > 0 ? ZOOM_STEP : 1 / ZOOM_STEP));
    if (nz === map.view.z) return;   // pinned at the clamp — nothing to redraw
    map.view.z = nz;
    clampPan();
    draw();
  }
  function zoomRepeatStop() {
    if (zoomHoldT) { clearTimeout(zoomHoldT); zoomHoldT = 0; }
    if (zoomTickT) { clearInterval(zoomTickT); zoomTickT = 0; }
    if (zoomInBtn) zoomInBtn.classList.remove("on");
    if (zoomOutBtn) zoomOutBtn.classList.remove("on");
  }
  function bindZoomBtn(b, dir) {
    if (!b) return;
    const start = function (e) {
      e.preventDefault();   // no synthesized mouse events → the canvas never sees a phantom waypoint click
      zoomRepeatStop();     // at most one live repeat loop, whichever chip was pressed last
      b.classList.add("on");
      zoomStep(dir);
      zoomHoldT = setTimeout(function () {
        zoomTickT = setInterval(function () {
          if (!map.active) { zoomRepeatStop(); return; }
          zoomStep(dir);
        }, ZOOM_REPEAT_MS);
      }, ZOOM_HOLD_MS);
    };
    let pressedAt = -1e9;
    const stop = function (e) { if (e.cancelable) e.preventDefault(); zoomRepeatStop(); };
    // a click that no press came before it (a keyboard, an accessibility
    // tool, a scripted click) is still one step
    b.addEventListener("click", function (e) { if (performance.now() - pressedAt > 600) zoomStep(dir); e.preventDefault(); });
    b.addEventListener("pointerdown", function () { pressedAt = performance.now(); });
    b.addEventListener("touchstart", start, { passive: false });
    b.addEventListener("touchend", stop, { passive: false });
    b.addEventListener("touchcancel", stop, { passive: false });
    // touch-first, but a touch-laptop's mouse press on the visible chip should
    // behave identically (systems/touch.js holdBtn wires both the same way).
    b.addEventListener("mousedown", start);
    b.addEventListener("mouseup", stop);
    b.addEventListener("mouseleave", stop);
  }
  bindZoomBtn(zoomInBtn, 1);
  bindZoomBtn(zoomOutBtn, -1);
  if (closeBtn) closeBtn.addEventListener("click", function () { close(); });
  // TOUCH (owner ask): tapping the minimap opens the map. Covers the city
  // radar canvas (#cRadar, city/hud.js) and the jail minimap (#minimap) —
  // both opt back into pointer-events under body.touch (css/mobile.css).
  // Same toggle the M key drives; gated so a stray tap never fires it while
  // a menu overlay is up.
  document.addEventListener("click", function (e) {
    if (!CBZ.touchMode) return;
    if (!e.target || !e.target.closest || !e.target.closest("#cRadar, #minimap")) return;
    if (CBZ.game.state !== "playing" || CBZ.cityMenuOpen) return;
    e.preventDefault();
    map.toggle();
  });

  addEventListener("keydown", function (e) {
    // (e.key is read before the repeat bail now — a synthetic tapKey() event
    // from the gamepad carries no code and, in principle, no key either.)
    const k = (e.key || "").toLowerCase();
    /* SPACE CLEARS THE WAYPOINT (CBZ.CONFIG.MAP_SPACE_CLEARS).
       OWNER: "space bar doesnt work to clear waypoint on map." It never has —
       this handler only ever bound Backspace/Delete (kept below as silent
       aliases) and the footer in index.html advertised [Backspace]. Both now
       say Space, which is the key the hand is already on.

       The un-latch is the load-bearing half. systems/input.js keeps CBZ.keys
       from a listener that knows nothing about overlays — it writes
       keys[" "] = true for every press, map open or not — and the frame loop
       keeps running while the map is up, so vehicles.js's handbrake (k[" "]),
       playeraircraft's throttle/collective and swim.js's ascend all read that
       latch underneath the map. open() already scrubs it via clearMoveKeys();
       a press made WHILE the map is up needs the same scrub, which is why this
       sits above the `e.repeat` bail and clears on repeats too (a held Space
       re-latches on every auto-repeat, but only the first one is a real press,
       so only the first one clears the waypoint). */
    if (atlas && (k === " " || k === "spacebar" || k === "backspace" || k === "delete")) {
      if (CBZ.keys) CBZ.keys[" "] = false;
      if (!e.target?.closest?.("button")) e.preventDefault();
      return;
    }
    if (map.active && (e.code === "Space" || k === " " || k === "spacebar") &&
        (!CBZ.CONFIG || CBZ.CONFIG.MAP_SPACE_CLEARS !== false)) {
      e.preventDefault();
      if (CBZ.keys) CBZ.keys[" "] = false;   // the map owns the key while it is up
      // ...except that a controls card ("Space / Esc to close", controls.js) is
      // the one overlay that can legitimately stand over the map — open a car,
      // its Driving card pops, press M. That card's Space DISMISSES the card,
      // and one press must not also throw the waypoint away. The un-latch above
      // still runs, because the card only preventDefaults; input.js latched the
      // key before it either way.
      const cardUp = !!(CBZ.controls && CBZ.controls.open && CBZ.controls.open());
      if (!e.repeat && !cardUp) clearSelection();
      return;
    }
    if (map.active && e.key === "Enter" && (PICK || patriotContext())) {
      if (e.repeat) { e.preventDefault(); return; }
      // Enter on a focused Cancel or Close must activate that button.
      if (e.target?.closest?.("button")) return;
    }
    if (e.repeat) return;
    // M ALWAYS toggles the full map (owner's order: the binding is M, layout-safe
    // via e.code; e.key kept for the gamepad's synthetic tapKey("m") which carries
    // no code). The old campaign branch that hijacked M to open the phone's
    // missions app is gone — map and phone are mutually exclusive instead: opening
    // the map puts the phone away first, so the two overlays never collide.
    if (e.code === "KeyM" || k === "m") {
      if (!map.active && CBZ.campaignUI && CBZ.campaignUI.isOpen && CBZ.campaignUI.isOpen()) {
        try { CBZ.campaignUI.close(); } catch (err) {}
      }
      map.toggle(); e.preventDefault();
    }
    else if (map.active && e.key === "Escape") { close(); e.preventDefault(); }
    else if (map.active && e.key === "Enter" && (PICK || patriotContext())) {
      if (PICK) pickConfirm(); else fireControlLaunch();
      e.preventDefault();
    }
    else if (map.active && (e.key === "Backspace" || e.key === "Delete")) { clearSelection(); e.preventDefault(); }
    else if (map.active && panMode() && k === "f") { setCityView(true); draw(); e.preventDefault(); }   // F = fit the whole world
    else if (map.active && panMode() && (k === "-" || k === "_")) { zoomStep(-1); e.preventDefault(); }
    else if (map.active && panMode() && (k === "=" || k === "+")) { zoomStep(1); e.preventDefault(); }
  });

  let redraw = 0, reroute = 0;
  CBZ.onAlways(73, function (dt) {
    // A pin can outlive the vehicle it was set in. Change planners on
    // boarding or leaving, and never leave a stale flight trail on the map.
    const P = CBZ.player, pin = activeWaypoint();
    if (pin && !pin.fireControl && P && P.pos && mode() === "city") {
      let course = activeRoute();
      if (!!P._aircraft !== (course?.kind === "air")) course = rebuildRoute(pin);
      if (course?.kind === "air") {
        course.points[0].x = P.pos.x; course.points[0].z = P.pos.z;
        course.distance = Math.hypot(pin.x - P.pos.x, pin.z - P.pos.z);
      }
    }
    if (map.active && CBZ.game.state !== "playing" && CBZ.game.state !== "paused") close(false);
    if (map.active) {
      if (atlas && (atlas.t += dt) >= 1) {
        atlas.t = 0;
        if (!lands() || patriotContext()) atlasToggle(false,true);
        else atlasRefresh(atlas.page);
      }
      redraw += dt;
      if (redraw >= 1 / 12) {
        redraw %= 1 / 12;
        // A rolling launcher can cross its range limit or finish reloading.
        if (PICK?.origin && PICK.x != null && PICK.validateAt) {
          PICK.error = PICK.validateAt(PICK.x,PICK.z) || "";
          if (PICK.error) PICK.review = null;
        }
        draw();
      }
    }
    // ARRIVAL CLEARS THE PIN. A waypoint used to stand forever once reached:
    // the arrow and a "3m" chip kept pointing at your own feet until you
    // found the clear key. Reaching it (6 m on foot, 14 m in a vehicle)
    // clears it. A pin owned by a live core/mission.js job is left alone:
    // the mission re-pins a moving mark and clears its own on completion, so
    // clearing it here would only make it flicker back.
    {
      const wp0 = activeWaypoint(), P = CBZ.player;
      if (wp0 && !map.active && CBZ.game.state === "playing" && P && P.pos && !P.dead &&
          !wp0.fireControl && !(CBZ.mission && CBZ.mission.focus && CBZ.mission.focus())) {
        const r = P.driving ? 14 : 6;
        // standing on a roof or an upper floor above a street pin is not arriving
        const A = mode() === "city" && CBZ.city && CBZ.city.arena;
        const gy = (A && A.groundHeightAt) ? A.groundHeightAt(wp0.x, wp0.z) : null;
        const level = gy == null ? !P._aircraft : P.pos.y < gy + 4;
        if (level && Math.hypot(wp0.x - P.pos.x, wp0.z - P.pos.z) < r) clearWaypoint();
      }
    }
    reroute += dt;
    const wp = activeWaypoint(), route = activeRoute();
    if (wp && route && CBZ.navigation && reroute >= 1.5) {
      reroute = 0;
      if (CBZ.navigation.offRoute(route, CBZ.player.pos) > 9) rebuildRoute(wp);
    }
    updateGuide(dt);
  });
})();

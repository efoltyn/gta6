/* ============================================================
   systems/buildmode.js — CBZ.buildMode: ghost preview, hotbar, confirm/
   rotate/undo/demolish, all calling CBZ.building.place()/remove().

   TWO FLAVOURS, one module:
     SURVIVAL — the Rust wood kit on the global grid, paid in Wood
       (CBZ.econ.itemStore). Hotbar, keys and costs are the original B2..B7
       behaviour.
     CITY — you build on a plot you OWN (city/plots.js), standing on or next
       to it. First come the HOUSES (city/homes.js): the one picked stands on
       your lot full size, where you look, and E orders it. Then the FENCES
       and WALLS (city/walls.js: a material, a look, a height, what is on
       top), then the kit's other pieces (city/compoundkit.js). Everything
       costs real money (cash first, then bank); X gives half back for a
       piece of your own, and takes a house down. Pieces snap to THAT plot's
       own grid (lots do not sit on the global 3 m lattice); a house stands on
       whole metres and faces any of the four ways.
     A THUMB has everything a key has: the groups and the things in them are
       tapped, and a row of buttons does the rest.

   ------------------------------------------------------------------
   KEY BINDINGS — audited against every existing keydown/mousedown
   listener in src/ (grepped, not guessed) before picking each one:

     N        toggle build mode (city/survival, state "playing", no menu/
              stash open, not driving/dead). CONFLICT: systems/killstreaks.js
              also binds N (tactical nuke at a 25-streak) with no mode gate;
              in city/survival build mode wins. Documented trade-off.
     T        rotate. Q was the obvious pick but fpsmode.js polls
              CBZ.keys["q"] every frame to swap guns while armed; T only
              opens net chat while CBZ.net.active and Enter does that too.
     R / F    working level up/down. Busy in fpsmode.js (reload/fire) while
              armed in third person, so city entry holsters (CBZ.cityHolster)
              and R/F fall through cleanly. Survival has no firearms.
     R/F again: a house's storeys, a wall's height.
     E/LMB    place (both owned by the capture-phase listeners while active).
     X        demolish the aimed piece (city: half the price back).
     Z        undo the last piece placed this session (city: full refund,
              it is an undo). Conflicts only with zillow.js's property menu,
              which cannot be open at the same time.
     1-6      survival: select a piece kind (inventory.js's hotbar also reads
              1-9; starved by the capture-phase listener while active).
     1-9      city: pick a thing in the group; the same number again is its
              next look (a house's colours, a wall's stone).
     G        city: a house's size; what is on top of a wall.
     P        city: the picked wall all round the lot, with its gate.
     TAB      city only: next group. Audit: leaderboard.js toggles its
              board on Tab in city (gated !cityMenuOpen), dashboard.js uses
              Tab only OUTSIDE city, zillow.js's "tab" is a click action, not
              a key, gamepad.js BACK taps Tab for the same leaderboard. So
              while city build mode is active Tab is starved from the
              leaderboard, the one real overlap, same trade as N. Survival
              never captures Tab. C was the runner-up but physics.js polls
              keys["c"] as the sneak key and playercars.js uses it in cars.

   INTERCEPTION MODEL: one CAPTURE-PHASE listener on window per event
   (keydown, mousedown), so stopPropagation() here starves every other
   module's listener for the keys build mode understands, regardless of
   script order. Movement and mouse-look are never claimed.

   TARGETING (~10Hz): raycast from the camera through screen centre.
     1) piece hit within ~20 m (same grid only in the city) -> socket snap
        (snapCandidate) or stack/edge rules;
     2) else the virtual plane at the working level, snapped to the grid.
   The result goes straight into CBZ.building.validate() for the ghost tint
   and the hint's reason: this file never re-implements occupancy, support
   or collision, it only asks.
   ------------------------------------------------------------------ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.building) return;
  if (CBZ.buildMode) return; // idempotent
  const THREE = window.THREE;
  const B = CBZ.building;
  const CELL = B.CELL, WALL_H = B.WALL_H;

  const KINDS = ["foundation", "wall", "floor", "roof", "stairs", "doorframe"];
  const LABEL = { foundation: "FND", wall: "WAL", floor: "FLR", roof: "ROF", stairs: "STR", doorframe: "DOR" };
  const TOGGLE_KEY = "n";
  const THROTTLE = 0.1;
  const PIECE_SCAN_R2 = 20 * 20;
  const LEVEL_MAX = 20;

  function isCity() { return CBZ.game && CBZ.game.mode === "city"; }
  function kit() { return CBZ.compoundKit || null; }

  /* ================= COSTS =====================
     Survival: CATALOG.cost {Wood:N} against CBZ.econ.itemStore(), deducted
     only on a successful placement. CBZ.CONFIG.BUILD_FREE overrides all.
     City: the def's dollar price (compoundkit.js), charged cash first then
     bank on a successful placement. */
  if (CBZ.CONFIG && CBZ.CONFIG.BUILD_FREE == null) CBZ.CONFIG.BUILD_FREE = false;
  function free() { return !!(CBZ.CONFIG && CBZ.CONFIG.BUILD_FREE); }
  function affordability(kind) {
    if (free()) return { ok: true, cost: null, price: 0 };
    if (bm.grid) {
      const d = B.defFor(kind, bm.grid);
      const price = (d && d.price) || 0;
      const K = kit();
      return { ok: !price || !K || K.canAfford(price), cost: null, price: price };
    }
    const def = B.CATALOG[kind];
    if (!def || !def.cost || CBZ.game.mode !== "survival") return { ok: true, cost: null, price: 0 };
    const S = CBZ.econ && CBZ.econ.itemStore ? CBZ.econ.itemStore() : null;
    if (!S) return { ok: true, cost: def.cost, price: 0 };
    for (const mat in def.cost) if (S.count(mat) < def.cost[mat]) return { ok: false, cost: def.cost, short: mat, price: 0 };
    return { ok: true, cost: def.cost, price: 0 };
  }
  function money(n) { const K = kit(); return K ? K.money(n) : "$" + Math.round(n); }

  const bm = CBZ.buildMode = {
    active: false,
    kind: KINDS[0],
    kindIdx: 0,
    cat: 0,           // city: category index into compoundKit.categories
    rot: 0,
    level: 0,
    gx: null, gy: 0, gz: null,
    lastValid: null,
    placedStack: [],
    house: null,      // city: the house being looked at (a spec, city/homes.js)
    gate: false,      // among the walls: the gate that goes with the picked one
    grid: null,       // city: the plot grid {id, ox, oz, oy}; null = survival's global grid
    plot: null,
  };

  /* ================= WHAT THERE IS TO BUILD (city) =================
     A group is houses ({homes}), walls ({walls}) or pieces ({kinds}). */
  const H = () => CBZ.homes || null, W = () => CBZ.walls || null;
  function cats() { const K = kit(), h = H(); return (h ? h.groups.map((q) => ({ name: q.name, homes: q.keys })) : []).concat((K && K.categories) || []); }
  const cat = () => cats()[bm.cat] || null;
  function what() { const c = cat(); return !bm.grid || !c ? "piece" : c.homes ? "house" : c.walls ? "wall" : "piece"; }
  // the group's things: { label, price, on }
  function items() {
    const c = cat(); if (!c) return [];
    if (c.homes) return c.homes.map((k) => { const on = bm.house && bm.house.k === k, q = on ? bm.house : H().spec({ k: k }); return { label: H().catalog[k].name, price: H().price(q), from: !on, on: on }; });
    if (c.walls) {
      const p = W().pick, g = W().gate();
      return c.walls.map((m) => { const on = p.mat === m && !bm.gate, q = W().clean({ mat: m, look: p.mat === m ? p.look : "", h: p.h, top: p.top }); return { label: W().MATS[m].name.replace(/ (fence|wall)$/, ""), price: W().price(q), on: on, pick: q }; })
        .concat([{ label: "Gate", price: (B.defFor(g, bm.grid) || {}).price || 0, on: bm.gate, gate: true }]);
    }
    return c.kinds.map((k) => { const d = B.defFor(k, bm.grid) || {}; return { label: d.label || k, price: d.price || 0, on: k === bm.kind, kind: k }; });
  }
  // the wall that is picked, or its gate, is the kind in hand
  function wallKind() { bm.kind = bm.gate ? W().gate() : W().kind(); }

  /* ================= ghosts: built lazily, one per def ================= */
  const ghostMatValid = new THREE.MeshBasicMaterial({ color: 0x33dd55, transparent: true, opacity: 0.4, depthWrite: false });
  const ghostMatInvalid = new THREE.MeshBasicMaterial({ color: 0xdd3333, transparent: true, opacity: 0.4, depthWrite: false });
  const ghosts = new Map(); // def -> { root, parts }
  let shownGhost = null;
  function ghostFor(kind) {
    const def = B.defFor(kind, bm.grid);
    if (!def) return null;
    let gh = ghosts.get(def);
    if (gh) return gh;
    const group = new THREE.Group();
    const built = def.build({ group: group, x: 0, y: 0, z: 0, rot: 0, rng: Math.random, scale: 1 });
    const root = (built && built.isObject3D) ? built : group;
    const parts = [];
    root.traverse(function (o) {
      if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.material = ghostMatValid; o.frustumCulled = false; parts.push(o); }
    });
    root.visible = false;
    root.matrixAutoUpdate = true;
    CBZ.scene.add(root);
    gh = { root: root, parts: parts };
    ghosts.set(def, gh);
    return gh;
  }
  function hideAllGhosts() { if (shownGhost) shownGhost.root.visible = false; shownGhost = null; }
  function renderGhost(v) {
    const gh = ghostFor(bm.kind);
    if (shownGhost && shownGhost !== gh) shownGhost.root.visible = false;
    shownGhost = gh;
    if (!gh || bm.gx == null) { if (gh) gh.root.visible = false; return; }
    const pos = v.pos || B.gridToWorld(bm.gx, bm.gy, bm.gz, bm.grid);
    gh.root.position.set(pos.x, pos.y, pos.z);
    gh.root.rotation.y = B.meshYaw(bm.kind, bm.rot, bm.grid);
    gh.root.visible = true;
    const tint = v.ok ? ghostMatValid : ghostMatInvalid;
    for (let i = 0; i < gh.parts.length; i++) gh.parts[i].material = tint;
  }

  /* ================= HUD: hint line + hotbar strip ================= */
  const hintEl = document.createElement("div");
  hintEl.className = "panel";
  hintEl.style.cssText = "position:fixed;left:50%;bottom:78px;transform:translateX(-50%);" +
    "display:none;padding:6px 14px;font:600 12px/1.4 inherit;color:#e8ecf2;" +
    "text-align:center;white-space:nowrap;z-index:15;pointer-events:none;max-width:96vw;overflow:hidden;";
  document.body.appendChild(hintEl);

  const stripEl = document.createElement("div");
  stripEl.style.cssText = "position:fixed;left:50%;bottom:132px;transform:translateX(-50%);" +
    "display:none;gap:6px;z-index:15;pointer-events:none;";
  const stripCells = KINDS.map(function (kind) {
    const c = document.createElement("div");
    c.className = "islot";
    c.style.cssText = "width:42px;height:42px;font:700 11px/1 inherit;";
    c.textContent = LABEL[kind];
    stripEl.appendChild(c);
    return c;
  });
  document.body.appendChild(stripEl);

  // city strip: the groups over the things in the one that is open, and a thumb's buttons
  const TOUCH = !!CBZ.isMobileDevice || document.body.classList.contains("touch");
  const css = document.createElement("style");
  css.textContent = ".bms{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);display:none;z-index:15;pointer-events:none;text-align:center;font:600 12px/1.25 inherit;color:#e8ecf2;max-width:98vw;padding:8px 12px 7px;border-radius:12px;background:rgba(10,12,16,.66)}" +
    ".bms .r{display:flex;gap:4px;justify-content:center;margin-bottom:6px;white-space:nowrap}" +
    ".bms .c{padding:2px 9px;border-radius:6px;color:#a8b2c0}.bms .c.on{background:rgba(255,209,102,.2);color:#ffd166}" +
    ".bms .t{padding:4px 9px;border-radius:7px;border:1px solid rgba(255,255,255,.12);font-size:11.5px}.bms .t.on{border-color:#ffd166;background:rgba(255,209,102,.13)}.bms .t i{font-style:normal;color:#7d8796;margin-right:4px}.bms .t b{display:block;color:#9fe58a}" +
    ".bms .h{font-size:12px;color:#cfd6df}.bms .h.no{color:#ff8a7a}" +
    ".bma{position:fixed;right:max(10px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));z-index:16;display:none;width:250px;flex-wrap:wrap;gap:7px;justify-content:flex-end;font:700 13px/1.2 inherit}.bma .a{padding:11px 13px;border-radius:10px;background:rgba(10,12,16,.74);color:#eef2f7;white-space:nowrap;user-select:none;-webkit-user-select:none}.bma .a.go{background:#2f7d46;color:#fff;padding:13px 28px}" +
    "body.touch .bms{pointer-events:auto;top:max(4px,env(safe-area-inset-top));bottom:auto;left:calc(66px + env(safe-area-inset-left));right:max(8px,env(safe-area-inset-right));transform:none;width:auto;max-width:none;box-sizing:border-box;padding:5px 8px}body.touch .bms .r{overflow-x:auto;justify-content:flex-start;scrollbar-width:none;margin-bottom:4px}body.touch .bms .r:first-child{margin-right:112px}body.touch .bms .c{padding:6px 11px}body.touch .bms .t{flex:none}body.touch .bms .t i{display:none}" +
    "body.touch.building #tbtns,body.touch.building #radar,body.touch.building #cRadar,body.touch.building #interact{display:none!important}";
  document.head.appendChild(css);
  const cityEl = document.createElement("div"); cityEl.className = "bms"; document.body.appendChild(cityEl);
  const actEl = document.createElement("div"); actEl.className = "bma"; document.body.appendChild(actEl);
  function tap(el, sel, fn) {
    let sx = 0, sy = 0; const stop = (e) => { e.stopPropagation(); };
    for (const t of ["touchstart", "touchmove", "touchend", "mousedown", "click"]) el.addEventListener(t, stop, { passive: true });
    el.addEventListener("pointerdown", (e) => { sx = e.clientX; sy = e.clientY; e.stopPropagation(); });
    el.addEventListener("pointerup", (e) => { e.stopPropagation(); const b = e.target.closest && e.target.closest(sel); if (b && Math.hypot(e.clientX - sx, e.clientY - sy) < 12) fn(b.dataset); });
  }
  tap(cityEl, "[data-c],[data-i]", (d) => { if (d.c != null) toCategory(+d.c); else selectKind(+d.i); });
  tap(actEl, "[data-k]", (d) => { act(d.k); updateTarget(); });
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"; }); }
  function renderCityStrip() {
    const C = cats(), key = TOUCH ? "" : "<span class='c' style='background:none;color:#7d8796'>Tab</span>", sx = cityEl.querySelector(".w"), keep = sx ? sx.scrollLeft : 0, sc = cityEl.firstChild ? cityEl.firstChild.scrollLeft : 0;
    cityEl.innerHTML = "<div class='r'>" + C.map((c, i) => "<span class='c" + (i === bm.cat ? " on" : "") + "' data-c='" + i + "'>" + esc(c.name) + "</span>").join("") + key + "</div><div class='r w'>" +
      items().map((q, i) => "<div class='t" + (q.on ? " on" : "") + "' data-i='" + i + "'><i>" + (i + 1) + "</i>" + esc(q.label) + "<b>" + money(q.price) + "</b></div>").join("") + "</div><div class='h'></div>";
    cityEl.firstChild.scrollLeft = sc; cityEl.children[1].scrollLeft = keep; if (_hint) setHint(_hint[0], _hint[1]);
    if (TOUCH) { const w = what(), L = w === "house" ? [["t", "Turn"], ["g", H().sizeName(bm.house)], ["f", "Floor −"], ["r", "Floor +"], ["l", "Look"]] : w === "wall" ? [["l", "Look"], ["g", "Top"], ["f", "Lower"], ["r", "Higher"], ["p", "All round"]] : [["t", "Turn"], ["f", "Down"], ["r", "Up"]];
      actEl.innerHTML = L.concat([["x", "Remove"], ["z", "Undo"], ["n", "Done"], ["e", w === "house" ? "Build" : "Place"]]).map((a) => "<span class='a" + (a[0] === "e" ? " go" : "") + "' data-k='" + a[0] + "'>" + a[1] + "</span>").join(""); }
  }
  function renderStrip() {
    if (bm.grid) { renderCityStrip(); return; }
    for (let i = 0; i < stripCells.length; i++) stripCells[i].classList.toggle("sel", i === bm.kindIdx);
  }
  let _hint = null;
  function setHint(text, warn) { if (bm.grid) { _hint = [text, warn]; const h = cityEl.lastChild; if (h && h.textContent !== text) h.textContent = text; if (h) h.className = warn ? "h no" : "h"; return; } hintEl.textContent = text; hintEl.style.color = warn ? "#ff6a6a" : ""; }
  function hintLine(v, afford) {
    if (bm.grid) {
      const keys = (t) => TOUCH ? "" : t;
      if (what() === "house") {
        const h = H(), q = bm.house; let s = h.line(q) + "  " + money(h.price(q)) + keys("  |  T turn  |  R/F floors  |  G size  |  same number: colour  |  E build  |  X take down  |  N exit");
        if (!afford.ok) s = "You need " + money(afford.price) + ". " + s; else if (v && !v.ok) s = cap(v.reason) + ". " + s; return s;
      }
      if (what() === "wall") {
        const s = (bm.gate ? (B.defFor(bm.kind, bm.grid) || {}).label : W().name()) + "  " + money(afford.price || 0) + keys("  |  R/F height  |  G top  |  same number: look  |  E place  |  P all round" + (bm.gate ? "" : " " + money(allRound())) + "  |  X down  |  Z undo  |  N exit");
        return !afford.ok ? "You need " + money(afford.price) + ". " + s : v && !v.ok ? cap(v.reason || "Can't place there") + ". " + s : s;
      }
      const d = B.defFor(bm.kind, bm.grid) || {};
      if (TOUCH) return (!afford.ok ? "You need " + money(afford.price) + ". " : v && !v.ok ? cap(v.reason || "Can't place there") + ". " : "") + (d.label || bm.kind) + "  " + money(afford.price || 0);
      let s = (d.label || bm.kind) + " " + money(afford.price || 0) + "  |  T rotate  |  R/F level " + bm.level + "  |  E place  |  X demolish, half back  |  Z undo  |  N exit";
      if (!afford.ok) s = "Not enough money for " + (d.label || bm.kind) + " (" + money(afford.price) + ")  |  " + s;
      else if (v && !v.ok) s = cap(v.reason || "Can't place there") + "  |  " + s;
      return s;
    }
    let s = "[" + bm.kind.toUpperCase() + "]  rot T  |  level R/F (" + bm.level + ")  |  click/E place  |  X demolish  |  Z undo  |  N exit";
    if (afford && afford.cost) {
      const parts = Object.keys(afford.cost).map(function (m) { return afford.cost[m] + " " + m; });
      s += "  |  cost " + parts.join(", ");
      if (!afford.ok) s += ", need " + afford.cost[afford.short] + " " + afford.short;
    }
    if (v && !v.ok) s += "  |  " + (v.reason || "invalid");
    return s;
  }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function showUI() {
    hintEl.style.display = bm.grid ? "none" : "block";
    if (bm.grid) { stripEl.style.display = "none"; cityEl.style.display = "block"; }
    else { stripEl.style.display = "flex"; cityEl.style.display = "none"; }
    renderStrip(); document.body.classList.toggle("building", !!bm.grid); actEl.style.display = bm.grid && TOUCH ? "flex" : "none";
  }
  function hideUI() { document.body.classList.remove("building"); actEl.style.display = "none"; hintEl.style.display = "none"; stripEl.style.display = "none"; cityEl.style.display = "none"; }

  /* ================= SOCKET SNAP ================================
     snapCandidate(kind, hitPiece, hitPoint, camDir, grid) -> {gx,gy,gz,rot}|null
     Pure (no THREE/DOM): a Rust-feel candidate from the piece actually hit.
     grid {ox, oz} (optional, default the global lattice at 0,0) is the
     cell-centre origin, so a plot grid snaps the same way. Returns null when
     the pair has no rule and the caller falls back. */
  const FILL_KINDS = { foundation: 1, floor: 1, roof: 1, stairs: 1 };
  function isEdgeKind(kind) {
    if (kind === "wall" || kind === "doorframe") return true;
    const st = B.slotTypeOf ? B.slotTypeOf(kind) : null;
    return st === "edge" || st === "cam";
  }
  function snapCandidate(kind, hitPiece, hitPoint, camDir, grid) {
    if (!hitPiece || !hitPiece.gridPos || !hitPoint) return null;
    const hp = hitPiece.gridPos;
    const ox = grid ? grid.ox || 0 : 0, oz = grid ? grid.oz || 0 : 0;
    const cx = ox + hp.gx * CELL, cz = oz + hp.gz * CELL;

    // 1) foundation on foundation -> the adjacent cell toward the hit point
    if (kind === "foundation" && hitPiece.kind === "foundation") {
      const dx = hitPoint.x - cx, dz = hitPoint.z - cz;
      if (Math.abs(dx) >= Math.abs(dz)) return { gx: hp.gx + (dx >= 0 ? 1 : -1), gy: hp.gy, gz: hp.gz, rot: 0 };
      return { gx: hp.gx, gy: hp.gy, gz: hp.gz + (dz >= 0 ? 1 : -1), rot: 0 };
    }

    // 2) an edge kind on a FILL piece -> the nearest edge of that cell; near a
    //    corner prefer the edge whose outward normal faces the camera
    if (isEdgeKind(kind) && FILL_KINDS[hitPiece.kind]) {
      const half = CELL / 2;
      const edges = [
        { rot: 0, d: Math.abs(hitPoint.z - (cz - half)), n: { x: 0, z: -1 } },
        { rot: 1, d: Math.abs(hitPoint.x - (cx + half)), n: { x: 1, z: 0 } },
        { rot: 2, d: Math.abs(hitPoint.z - (cz + half)), n: { x: 0, z: 1 } },
        { rot: 3, d: Math.abs(hitPoint.x - (cx - half)), n: { x: -1, z: 0 } },
      ];
      edges.sort(function (a, b) { return a.d - b.d; });
      let best = edges[0];
      const CORNER_EPS = 0.2;
      if (camDir && Math.abs(edges[1].d - edges[0].d) < CORNER_EPS) {
        const dot0 = edges[0].n.x * camDir.x + edges[0].n.z * camDir.z;
        const dot1 = edges[1].n.x * camDir.x + edges[1].n.z * camDir.z;
        best = dot1 < dot0 ? edges[1] : edges[0];
      }
      return { gx: hp.gx, gy: hp.gy, gz: hp.gz, rot: best.rot };
    }

    // 3) floor/roof on a wall/doorframe -> the cell above that wall
    if ((kind === "floor" || kind === "roof") && (hitPiece.kind === "wall" || hitPiece.kind === "doorframe")) {
      return { gx: hp.gx, gy: hp.gy + 1, gz: hp.gz, rot: 0 };
    }

    // 4) stairs on a FILL piece -> the adjacent cell, climbing away from it
    if (kind === "stairs" && FILL_KINDS[hitPiece.kind]) {
      const dx = hitPoint.x - cx, dz = hitPoint.z - cz;
      if (Math.abs(dx) >= Math.abs(dz)) {
        const east = dx >= 0;
        return { gx: hp.gx + (east ? 1 : -1), gy: hp.gy, gz: hp.gz, rot: east ? 1 : 3 };
      }
      const south = dz >= 0;
      return { gx: hp.gx, gy: hp.gy, gz: hp.gz + (south ? 1 : -1), rot: south ? 0 : 2 };
    }

    // 5) a camera on any edge-holding piece -> that piece's own edge
    if (kind === "camera" && isEdgeKind(hitPiece.kind)) {
      return { gx: hp.gx, gy: hp.gy, gz: hp.gz, rot: hitPiece.rot | 0 };
    }
    return null;
  }
  bm.snapCandidate = snapCandidate;

  /* ================= raycast helpers ================= */
  const raycaster = new THREE.Raycaster();
  const NDC_CENTER = new THREE.Vector2(0, 0);
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _planePt = new THREE.Vector3();
  const _nearbyMeshes = [];

  // the piece nearest the crosshair within ~20 m: the SAME answer for
  // snapping and for X, so what you aim at is what X removes
  function raycastNearbyPiece() {
    _nearbyMeshes.length = 0;
    const cp = CBZ.camera.position;
    CBZ.pieces.forEach(function (p) {
      if (!p.alive || !p.meshRef) return;
      const dx = p.pos.x - cp.x, dy = p.pos.y - cp.y, dz = p.pos.z - cp.z;
      if (dx * dx + dy * dy + dz * dz > PIECE_SCAN_R2 * (p.grid ? 2.5 : 1)) return;
      _nearbyMeshes.push(p.meshRef);
    });
    if (!_nearbyMeshes.length) return null;
    const hits = raycaster.intersectObjects(_nearbyMeshes, true);
    for (let i = 0; i < hits.length; i++) {
      let o = hits[i].object;
      if (o.material && o.material.userData && o.material.userData.noTint && o.material.transparent) continue; // light beams are not things
      while (o && (!o.userData || o.userData.pieceId == null)) o = o.parent;
      if (o && o.userData.pieceId != null) return { pieceId: o.userData.pieceId, hit: hits[i] };
    }
    return null;
  }

  // the edge of cell (gx,gz) nearest a world point
  function nearestEdge(gx, gz, pt) {
    const gr = bm.grid || { ox: 0, oz: 0 };
    const dx = pt.x - (gr.ox + gx * CELL), dz = pt.z - (gr.oz + gz * CELL);
    return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 2 : 0);
  }
  // a multi-cell prefab is anchored at its min corner: centre it on the aim
  function anchorFor(kind, gx, gz, rot) {
    const def = B.defFor(kind, bm.grid);
    if (!def || !def.span) return { gx: gx, gz: gz };
    const st = B.slotTypeOf(kind);
    if (st === "edge" || st === "cam") {
      const n = def.span.w || 1, sh = Math.floor((n - 1) / 2);
      return (rot === 0 || rot === 2) ? { gx: gx - sh, gz: gz } : { gx: gx, gz: gz - sh };
    }
    const sp = B.spanOf(def, rot);
    return { gx: gx - Math.floor((sp.W - 1) / 2), gz: gz - Math.floor((sp.D - 1) / 2) };
  }
  // does this kind pick its rot from the aimed edge (walls, gates, poles)?
  function autoEdge(kind) {
    if (isEdgeKind(kind)) return true;
    const d = B.defFor(kind, bm.grid);
    return !!(d && d.edgeInset != null);
  }

  /* ================= A HOUSE, WHERE YOU LOOK =================
     Its near wall comes to the spot you look at. The ground it takes is drawn
     round it, green or red. */
  let frame = null, frameKey = "";
  function outline(r, ok) {
    if (!r) { if (frame) frame.visible = false; return; }
    if (!frame) { frame = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })); frame.frustumCulled = false; frame.renderOrder = 3; CBZ.scene.add(frame); }
    const w = r.maxX - r.minX, d = r.maxZ - r.minZ, k = w + "," + d;
    if (k !== frameKey) {
      frameKey = k; const t = 0.14, q = [[-w / 2, -d / 2, w / 2, -d / 2 + t], [-w / 2, d / 2 - t, w / 2, d / 2], [-w / 2, -d / 2, -w / 2 + t, d / 2], [w / 2 - t, -d / 2, w / 2, d / 2]], P = [];
      for (const a of q) P.push(a[0], 0, a[1], a[0], 0, a[3], a[2], 0, a[3], a[0], 0, a[1], a[2], 0, a[3], a[2], 0, a[1]);
      frame.geometry.dispose(); frame.geometry = new THREE.BufferGeometry(); frame.geometry.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    }
    frame.position.set((r.minX + r.maxX) / 2, (bm.grid ? bm.grid.oy : 0) + 0.07, (r.minZ + r.maxZ) / 2); frame.material.color.setHex(ok ? 0x33dd55 : 0xe0402c); frame.visible = true;
  }
  const _flat = new THREE.Vector3();
  function targetHouse() {
    hideAllGhosts(); const h = H(), q = bm.house, plot = bm.plot; if (!h || !q || !plot) return;
    groundPlane.constant = -bm.grid.oy; const cp = CBZ.camera.position; _flat.copy(raycaster.ray.direction); _flat.y = 0; if (_flat.lengthSq() < 1e-6) _flat.set(0, 0, 1); _flat.normalize();
    let pt = raycaster.ray.intersectPlane(groundPlane, _planePt); if (!pt || Math.hypot(pt.x - cp.x, pt.z - cp.z) > 60) pt = _planePt.copy(cp).addScaledVector(_flat, 60);
    h.look(plot, q);                            // (standing, it knows how far its porch comes out)
    const F = h.foot(q), t = q.s > 1, half = (Math.abs(_flat.x) * (t ? F.d : F.w) + Math.abs(_flat.z) * (t ? F.w : F.d)) / 2;
    h.settle(plot, q, pt.x + _flat.x * half, pt.z + _flat.z * half);
    const k = h.check(plot, q), a = h.area(q, 0.15), c = plot.center; bm.lastValid = { ok: k.ok, reason: k.why }; bm.gx = null;
    h.look(plot, q); outline({ minX: c.x + a.minX, maxX: c.x + a.maxX, minZ: c.z + a.minZ, maxZ: c.z + a.maxZ }, k.ok);
    const price = h.price(q), K = kit(), afford = { ok: free() || !K || K.canAfford(price), price: price }; setHint(hintLine(bm.lastValid, afford), !afford.ok || !k.ok);
  }
  // what the picked wall costs all round the lot, asked again only when something changed
  let _round = { k: "", n: 0, t: 0 };
  function allRound() { const K = kit(), k = bm.plot.id + W().kind() + CBZ.pieces.size, t = performance.now(); if (_round.k !== k && t - _round.t > 250) _round = { k: k, n: K.estimate("perimeter", bm.plot).cost, t: t }; return _round.n; }

  /* ================= the throttled targeting + ghost update ================= */
  function updateTarget() {
    if (!bm.active) return;
    raycaster.setFromCamera(NDC_CENTER, CBZ.camera);
    if (what() === "house") { targetHouse(); return; }
    outline(null);
    const gr = bm.grid;
    const ox = gr ? gr.ox : 0, oz = gr ? gr.oz : 0, oy = gr ? gr.oy : 0;

    let gx = null, gy = bm.level, gz = null, rot = bm.rot;
    let pieceHit = raycastNearbyPiece();
    let piece = pieceHit ? CBZ.pieces.get(pieceHit.pieceId) : null;
    // a piece on another grid (a neighbour's lot, a survival base) is not a socket here
    if (piece && ((piece.grid ? piece.grid.id : null) !== (gr ? gr.id : null))) { piece = null; pieceHit = null; }
    // kit pieces (walls, towers, cages) are not sockets for other kit pieces:
    // aiming across your yard at a wall should land the stash on the ground,
    // not on the wall. Cameras are the exception, they mount on them.
    if (piece && gr && piece.defRef && piece.defRef.kit && bm.kind !== "camera") { piece = null; pieceHit = null; }

    if (piece && piece.gridPos) {
      const cand = snapCandidate(bm.kind, { kind: piece.kind, gridPos: piece.gridPos, rot: piece.rot }, pieceHit.hit.point, raycaster.ray.direction, gr);
      if (cand) {
        gx = cand.gx; gy = cand.gy; gz = cand.gz; rot = cand.rot;
      } else {
        const edgeK = isEdgeKind(bm.kind);
        const n = pieceHit.hit.face ? pieceHit.hit.face.normal : null;
        // stacking on a top face: survival stacks any non-edge kind (all its
        // kinds are slabs); in the city only the slab kinds stack
        if (!edgeK && n && n.y > 0.5 && (!gr || FILL_KINDS[bm.kind])) {
          gx = piece.gridPos.gx; gz = piece.gridPos.gz; gy = piece.gridPos.gy + 1;
        } else {
          gx = piece.gridPos.gx; gz = piece.gridPos.gz; gy = piece.gridPos.gy;
          if (edgeK || autoEdge(bm.kind)) rot = nearestEdge(gx, gz, pieceHit.hit.point);
        }
      }
    }

    if (gx == null) {
      groundPlane.constant = -(oy + bm.level * WALL_H);
      let pt = raycaster.ray.intersectPlane(groundPlane, _planePt);
      if (gr && bm.plot) {                       // (looking over your land at the horizon is looking at its far side)
        const c = CBZ.camera.position, d = raycaster.ray.direction, r = bm.plot.rect, h = Math.hypot(d.x, d.z) || 1;
        if (!pt || Math.hypot(pt.x - c.x, pt.z - c.z) > 70) pt = _planePt.set(c.x + d.x / h * 70, 0, c.z + d.z / h * 70);
        pt.x = Math.max(r.minX + 0.1, Math.min(r.maxX - 0.1, pt.x)); pt.z = Math.max(r.minZ + 0.1, Math.min(r.maxZ - 0.1, pt.z));
      }
      if (pt) {
        gx = Math.round((pt.x - ox) / CELL); gz = Math.round((pt.z - oz) / CELL); gy = bm.level;
        if (autoEdge(bm.kind)) rot = nearestEdge(gx, gz, pt);
      }
    }

    if (gx == null) {
      bm.gx = null; bm.gy = bm.level; bm.gz = null; bm.lastValid = null;
      hideAllGhosts();
      setHint(hintLine({ ok: false, reason: "no target" }, affordability(bm.kind)));
      return;
    }

    if (autoEdge(bm.kind) || bm.kind === "stairs") bm.rot = rot;
    const an = anchorFor(bm.kind, gx, gz, bm.rot);
    bm.gx = an.gx; bm.gy = gy; bm.gz = an.gz;

    const v = B.validate(bm.kind, bm.gx, bm.gy, bm.gz, bm.rot, CBZ.netPid ? CBZ.netPid() : null, gr);
    bm.lastValid = v;
    renderGhost(v);
    const afford = affordability(bm.kind);
    setHint(hintLine(v, afford), !afford.ok || (gr && !v.ok));
  }

  /* ================= actions ================= */
  function tryPlace() {
    if (!bm.active) return;
    if (what() === "house") {
      const h = H(), q = Object.assign({}, bm.house); h.look(null); const r = h.order(bm.plot, q, free());
      if (CBZ.city && CBZ.city.note) CBZ.city.note(r.msg, r.ok ? 3.5 : 2); if (r.ok) { CBZ.sfx && CBZ.sfx("coin"); exitBuildMode(); } return;
    }
    if (bm.gx == null) { CBZ.flashHint && CBZ.flashHint("No target", 1.0); return; }
    const afford = affordability(bm.kind);
    if (!afford.ok) {
      CBZ.flashHint && CBZ.flashHint(bm.grid ? "Need " + money(afford.price) : "Need " + afford.cost[afford.short] + " " + afford.short, 1.4);
      return;
    }
    const piece = B.place(bm.kind, bm.gx, bm.gy, bm.gz, bm.rot, { ownerId: CBZ.netPid ? CBZ.netPid() : null, grid: bm.grid });
    if (piece) {
      if (bm.grid) {
        const K = kit();
        if (afford.price && K) { K.charge(afford.price); if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } }
      } else if (afford.cost) {
        const S = CBZ.econ && CBZ.econ.itemStore ? CBZ.econ.itemStore() : null;
        if (S) for (const mat in afford.cost) S.take(mat, afford.cost[mat]);
        if (CBZ.market && afford.cost.Wood) CBZ.market.recordBuy("materials", afford.cost.Wood / 10);
      }
      bm.placedStack.push(piece.id);
      CBZ.sfx && CBZ.sfx("coin");
      updateTarget();
    } else {
      const v = B.validate(bm.kind, bm.gx, bm.gy, bm.gz, bm.rot, null, bm.grid);
      CBZ.flashHint && CBZ.flashHint(cap(v.reason || "Can't place there"), 1.4);
    }
  }
  const _box = new THREE.Box3();
  function aimsAt(e) { _box.min.set(e.x - e.w / 2, 0, e.z - e.d / 2); _box.max.set(e.x + e.w / 2, 3 + e.q.st * 3.4, e.z + e.d / 2); return raycaster.ray.intersectsBox(_box); }
  function tryDemolish() {
    if (!bm.active) return;
    raycaster.setFromCamera(NDC_CENTER, CBZ.camera);
    const hit = raycastNearbyPiece();
    // a house of yours: called off while it is being built, or the crew with the charges
    if (!hit && bm.grid && H() || hit && what() === "house") {
      const pt = raycaster.ray.intersectPlane((groundPlane.constant = -bm.grid.oy, groundPlane), _planePt), P = CBZ.player.pos;
      let e = null; for (const q of H().of(bm.plot.lot)) { const s = H().entry(q.id); if (!s || s.ruin) continue; const x = pt || P, d = Math.max(Math.abs(x.x - s.x) - s.w / 2, Math.abs(x.z - s.z) - s.d / 2); if (aimsAt(s) || d < 1) { e = q; break; } }
      if (e) { const r = H().raze(bm.plot, e.id); if (r.msg && CBZ.city && CBZ.city.note) CBZ.city.note(r.msg, 3); if (r.ok) exitBuildMode(); return; }
    }
    if (!hit) { CBZ.flashHint && CBZ.flashHint("Nothing in range to demolish", 1.0); return; }
    const piece = CBZ.pieces.get(hit.pieceId);
    // OWNERSHIP GATE: ownerless (legacy) pieces, pieces you built, pieces in a
    // base you're authorized on, or (city) anything standing on a plot you own.
    // Raiders take bases down through DAMAGE, never through this verb.
    if (!piece) { CBZ.flashHint && CBZ.flashHint("Can't demolish that", 1.0); return; }
    const me = CBZ.netPid ? CBZ.netPid() : null;
    const K = kit();
    const onMyPlot = !!(piece.grid && K && K.plotOf && K.plotOf(piece));
    const ownedByMe = onMyPlot || piece.ownerId == null || piece.ownerId === me;
    const inMyBase = !ownedByMe && CBZ.baseAt && (function () {
      const rec = CBZ.baseAt(piece.pos.x, piece.pos.z);
      return !!(rec && rec.authorized.indexOf(me) >= 0);
    })();
    if (!ownedByMe && !inMyBase) { CBZ.flashHint && CBZ.flashHint("Can't demolish that", 1.0); return; }
    const idx = bm.placedStack.indexOf(hit.pieceId);
    if (idx >= 0) bm.placedStack.splice(idx, 1);
    const back = (piece.grid && K && K.refund) ? K.refund(piece) : 0;
    B.remove(hit.pieceId);
    CBZ.sfx && CBZ.sfx("hit");
    if (back > 0 && CBZ.flashHint) CBZ.flashHint("Torn down, " + money(back) + " back", 1.4);
    updateTarget();
  }
  function tryUndo() {
    if (!bm.active) return;
    while (bm.placedStack.length) {
      const id = bm.placedStack.pop();
      const p = CBZ.pieces.get(id);
      if (p && p.alive) {
        // an undo is a mistake fixed: the full price comes back
        const d = p.grid ? (p.defRef || B.CATALOG[p.kind]) : null;
        if (d && d.price) { CBZ.game.cash = (CBZ.game.cash || 0) + d.price; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
        B.remove(id);
        updateTarget();
        return;
      }
    }
    CBZ.flashHint && CBZ.flashHint("Nothing to undo this session", 1.0);
  }
  function selectKind(idx) {
    if (bm.grid) {
      const L = items(), q = L[idx]; if (!q) return; const w = what();
      if (w === "house") { if (q.on) look(); else { const k = cat().homes[idx]; bm.house = H().spec({ k: k, s: bm.house ? bm.house.s : H().streetSide(bm.plot) }); } }
      else if (w === "wall") { if (q.gate) bm.gate = true; else if (q.on) look(); else { bm.gate = false; Object.assign(W().pick, q.pick); } wallKind(); }
      else { bm.kindIdx = idx; bm.kind = q.kind; }
    } else {
      if (idx < 0 || idx >= KINDS.length) return;
      bm.kindIdx = idx; bm.kind = KINDS[idx];
    }
    renderStrip();
    updateTarget();
  }
  // the next look of what is picked: a house's colours, a wall's stone
  function look() {
    const w = what(); if (w === "house") bm.house = H().spec(Object.assign({}, bm.house, { v: bm.house.v + 1 }));
    else if (w === "wall") { const p = W().pick, L = Object.keys(W().MATS[p.mat].looks); p.look = L[(L.indexOf(p.look) + 1) % L.length]; bm.gate = false; wallKind(); }
  }
  // R, F: a floor more or less; the wall higher or lower; the working level
  function step(d) {
    const w = what();
    if (w === "house") bm.house = H().spec(Object.assign({}, bm.house, { st: bm.house.st + d }));
    else if (w === "wall") { const p = W().pick, L = W().MATS[p.mat].H, i = L.indexOf(W().clean().h); p.h = L[Math.max(0, Math.min(L.length - 1, i + d))]; wallKind(); }
    else bm.level = Math.max(0, Math.min(LEVEL_MAX, bm.level + d));
  }
  function toCategory(i) {
    const C = cats(); if (!C.length) return;
    bm.cat = (i + C.length) % C.length; bm.kindIdx = 0; const w = what(), c = cat();
    if (w === "house") { if (!bm.house || c.homes.indexOf(bm.house.k) < 0) bm.house = H().spec({ k: c.homes[0], s: bm.house ? bm.house.s : H().streetSide(bm.plot) }); }
    else { if (H()) H().look(null); if (w === "wall") { bm.gate = false; if (c.walls.indexOf(W().pick.mat) < 0) Object.assign(W().pick, W().clean({ mat: c.walls[0], h: W().pick.h, top: W().pick.top })); wallKind(); } else bm.kind = c.kinds[0]; }
    renderStrip(); updateTarget();
  }
  // everything a key or a thumb can ask for
  function act(k) {
    const w = what();
    if (k === "t") { if (w === "house") bm.house.s = [3, 2, 0, 1][bm.house.s]; else bm.rot = (bm.rot + 1) % 4; }
    else if (k === "r") step(1);
    else if (k === "f") step(-1);
    else if (k === "e") { tryPlace(); return true; }
    else if (k === "x") { tryDemolish(); return true; }
    else if (k === "z") { tryUndo(); return true; }
    else if (k === "n") { exitBuildMode(); return true; }
    else if (k === "l") look();
    else if (k === "tab" && bm.grid) toCategory(bm.cat + 1);
    else if (k === "g" && w === "house") bm.house = H().spec(Object.assign({}, bm.house, { sz: (bm.house.sz + 1) % 3 }));
    else if (k === "g" && w === "wall") { const p = W().pick, L = W().TOPN; p.top = L[(L.indexOf(p.top) + 1) % L.length]; wallKind(); }
    else if (k === "p" && w === "wall") { const r = kit().blueprint("perimeter", bm.plot); if (r.placed) for (const id of r.placed) bm.placedStack.push(id); if (CBZ.city && CBZ.city.note) CBZ.city.note(r.placed && r.placed.length ? money(r.cost) + (r.reason ? ". " + r.reason : "") : r.reason, 2.5); }
    else return false;
    if (bm.active) renderStrip();
    return true;
  }

  function canEnter() {
    const g = CBZ.game;
    if (!g || g.state !== "playing") return false;
    if (g.mode !== "city" && g.mode !== "survival") return false; // NOT escape
    if (CBZ.cityMenuOpen || CBZ.invOpen) return false;
    if (CBZ.player && (CBZ.player.driving || CBZ.player.dead)) return false;
    return true;
  }
  function enterBuildMode(on) {
    bm.grid = null; bm.plot = null;
    if (isCity()) {
      const K = kit();
      const P = CBZ.player;
      const plot = on || (K && P ? K.plotAt(P.pos.x, P.pos.z, 6) : null);
      if (!plot) {
        if (CBZ.city && CBZ.city.note) CBZ.city.note("Buy the lot first", 1.8);
        else if (CBZ.flashHint) CBZ.flashHint("Buy the lot first", 1.8);
        return false;
      }
      bm.plot = plot; bm.grid = K.gridOf(plot);
      if (!bm.grid) return false;
    }
    bm.active = true;
    bm.rot = 0; bm.level = 0;
    if (bm.grid) {
      // (a bare lot opens on the houses, one with a house on it on the walls)
      const C = cats(), h = H(), has = h && h.of(bm.plot.lot).length > 0, bare = bm.plot.cleared || bm.plot.lot.demolished; let i = bm.cat < C.length ? bm.cat : 0;
      if (bm.plot !== bm._last) { i = bare && !has ? 0 : Math.max(0, C.findIndex((c) => c.walls && c.name === "Walls")); bm.house = null; bm._last = bm.plot; }
      toCategory(i);
    } else { bm.kindIdx = 0; bm.kind = KINDS[0]; }
    bm.placedStack.length = 0;
    if (isCity() && CBZ.cityHolster) CBZ.cityHolster(true); // frees R/F, see header
    showUI();
    updateTarget();
    return true;
  }
  function exitBuildMode() {
    bm.active = false; outline(null); if (H()) H().look(null);
    hideUI();
    hideAllGhosts();
  }

  // from the lot's own sign or post, or the phone's Zillow
  bm.open = function (plot) { if (bm.active) exitBuildMode(); CBZ.game && CBZ.phoneClose && CBZ.phoneIsOpen && CBZ.phoneIsOpen() && CBZ.phoneClose(); return canEnter() && enterBuildMode(plot); };
  bm.close = function () { if (bm.active) exitBuildMode(); };

  /* ================= input: capture-phase, see file header ================= */
  addEventListener("keydown", function (e) {
    if (e.repeat) return;
    const k = e.key.toLowerCase();

    if (k === TOGGLE_KEY) {
      if (bm.active) exitBuildMode();
      else { if (!canEnter()) return; enterBuildMode(); }
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }

    if (!bm.active) return;

    let handled = act(k);
    if (!handled) { const n = (bm.grid ? "123456789" : "123456").indexOf(k); if (n >= 0) { selectKind(n); handled = true; } }
    if (!handled) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    updateTarget();
  }, true);

  addEventListener("mousedown", function (e) {
    if (!bm.active || TOUCH) return;
    if (e.button === 0) tryPlace();
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  /* ================= per-frame: mode-gate safety net + throttle ================= */
  let acc = 0;
  CBZ.onUpdate(CBZ.PRIO ? CBZ.PRIO.GAMEPLAY + 0.2 : 40.2, function (dt) {
    if (!bm.active) return;
    if (!canEnter() || (bm.grid && !isCity())) { exitBuildMode(); return; }
    acc += dt;
    if (acc < THROTTLE) return;
    acc = 0;
    updateTarget();
  });
})();

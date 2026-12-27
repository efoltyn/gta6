/* ============================================================
   city/clothes.js — PAINTED CLOTHING: garment structure is PAINTED
   onto small shared CanvasTextures (the Minecraft-skin technique)
   instead of bolted-on geometry, so a tuxedo has real lapels, a cop
   has a badge and a duty belt, and even street basics stop being a
   single flat slab — at the SAME draw-call cost as flat colors.

   HOW (the makeLabelSprite caching pattern, applied to cloth):
     • ONE 128×256 atlas canvas per OUTFIT KEY → one CanvasTexture →
       ONE MeshLambertMaterial shared by EVERY wearer of that outfit.
       Atlas rows: torso / jacket-shell / arm / leg; columns within a
       row: front (64px) / back / side / cap — so each box face shows
       the right panel of the garment (lapels never wrap onto backs).
     • Geometry: BoxGeometry maps every face 0-1, so we keep ONE
       UV-remapped clone per PART TYPE (4 total, _shared, cached) that
       points each face into its atlas region. Swapping a part is
       `mesh.geometry = clothGeom(...); mesh.material = set.mat` —
       no new geometry/material per character, ever.
     • JACKET SHELL: tux/suit/police get one ~6%-inflated torso shell
       (pooled per rig, castShadow false) whose texture is the OPEN
       jacket — an alpha-cut front gap shows the painted shirt on the
       torso beneath. Silhouette from geometry, structure from paint.

   API:
     CBZ.cityClothesTex(recOrId)        → cached {mat, tex, parts} set
     CBZ.applyClothes(ch, rec, opts)    → dress/strip a character rig;
       returns the painted parts map ({torso,arms,legs,jacket}) or
       null when the outfit has no painted look (caller falls back to
       flat colors). opts.iso clones the material per-rig (crowd.js's
       pooled bodies tint materials in place — isolation stops bleed).
     Also exported as CBZ.cityApplyClothes (city-side name).

   SAFETY: character.js's default path is untouched — a rig only gets
   painted when something explicitly applies an outfit. Stripping
   restores the original geometry+material saved on first dress, so
   jail/survival rigs can never be left wearing city paint.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const THREE = window.THREE;   // bind locally so the bare-THREE refs resolve (browser always has it; harness stubs it). clothes.js stays defined even headless — outfits.js/peds.js consume its API unconditionally.

  // ---- the atlas layout (one canvas per outfit) ----------------------------
  /* TWO SHEETS SIDE BY SIDE. One column of rows gave the chest 64 texels across and 96 down:
     a texel of a print was half a centimetre by seven millimetres, and a number, a skull, a
     tie's stripe were a smear at two metres. The shirt and the sleeves have the left half
     now, the jacket and the trousers the right: twice the lines for each of them, a texel
     about four millimetres either way. A row is [top, bottom, where its columns begin]. */
  const W = 256, H = 256, W0 = W;
  const COLS = { front: [0, 72], back: [72, 104], side: [104, 120], cap: [120, 128] };
  const ROWS = { torso: [0, 176, 0], jacket: [0, 176, 128], arm: [176, 256, 0], leg: [176, 256, 128] };
  // a dot is round on the body: how many texels high for one across, by row and column
  const ROUND = { torso: { front: 1.15, back: 0.62, side: 0.95, cap: 1 }, jacket: { front: 1.15, back: 0.62, side: 0.95, cap: 1 }, arm: { front: 0.22, back: 0.42, side: 0.80, cap: 1 }, leg: { front: 0.24, back: 0.48, side: 0.90, cap: 1 } };
  // part dims MUST match entities/character.js boxes; jacket = inflated torso
  /* A SHORT SLEEVE ENDS MID-UPPER-ARM. The arm row runs shoulder (0) to wrist
     crease (1); the upper arm shows the top ~0.64 of it (character.js tags its
     band from armUp / (armUp + forearm): 0.64 adult, ~0.67 child), so row 0.29
     is ~45% down the upper arm on every body. Hem band above, bare skin below. */
  const SLEEVE_HEM = 0.29;
  function shortSleeve(A, hem, skin) {
    for (const col of ["front", "back", "side"]) { A.rect(col, 0, SLEEVE_HEM - 0.035, 1, 0.035, hem); A.rect(col, 0, SLEEVE_HEM, 1, 1 - SLEEVE_HEM, skin); }
  }
  /* WHERE THE SHAPED BODY PUTS THINGS ON THE TORSO ROW (entities/character.js
     TORSO block). v still runs the old box span (row 0 = column top, 1 = the
     hip line), but the body under it is not a box any more. Measured off the
     real rigs (men, women, heavy, children 3-15):
       · the COLLAR BAND stands over the neck base down to ~0.11 (0.21 on a
         toddler): whatever is painted above that at the front centre is only
         seen through the band's own atlas (yokeCanvas samples it);
       · shoulder line ~0.12, pecs / bust ~0.45-0.49;
       · the natural WAIST (narrowest ring) ~0.79;
       · the shirt TUCKS INTO THE PELVIS from ~0.82 (0.77 at seven, 0.74 on a
         toddler). Every old hem at 0.86-1.0 was painted inside the trousers
         and never seen once — the box torso ran to the hip, this one doesn't.
     So a hem sits just above the tuck and a waist seam on the waist. A child's
     garment (kid atlases are only ever cast on children) hems higher still,
     above the toddler's 0.74. */
  const TORSO_ROW = { waist: 0.765, hem: 0.895, hemH: 0.105, kidHem: 0.685 };      // (hem: a shirt that hangs out ends under the belt, parts.out; character.js humanShirtHem)
  function hemBand(R, css, y, h) {
    for (const col of ["front", "back", "side"]) R.rect(col, 0, y != null ? y : TORSO_ROW.hem, 1, h != null ? h : TORSO_ROW.hemH, css);
  }
  const DIMS = { torso: [0.92, 0.95, 0.5], jacket: [0.98, 1.0, 0.6], arm: [0.3, 0.92, 0.3], leg: [0.34, 0.95, 0.34] };

  // ---- the PLAIN-CIVVIE switch (owner's "plain civilians" rule) -------------
  // When CBZ.CONFIG.CITY_PLAIN_CIVVIES is on (and it is by default — undefined
  // reads as ON), ordinary civilians render PLAIN: a solid shirt color on the
  // torso+arms, blue-jean legs and shoes, with NO painted canvas/atlas at all.
  // Only deliberate ROLE templates (tuxedo, the uniforms, gang via a bandana
  // mesh) and explicitly-cast money fits keep the painted look. The generic
  // street ids (basics/hoodie/street/civvies) therefore resolve to no painted
  // look in this mode → recolorRig falls back to its exact flat-color path.
  // Reversible: flip the flag false to bring the painted street-basics seams
  // (collar/placket/waistband) back for every nobody.
  function plainCivvies() {
    const C = CBZ.CONFIG;
    return !C || C.CITY_PLAIN_CIVVIES == null || !!C.CITY_PLAIN_CIVVIES;
  }
  // ids that are "just a civilian in a shirt" — gated to PLAIN by the switch.
  const CIVVIE_IDS = { basics: 1, civvies: 1, street: 1, hoodie: 1 };

  // ============================================================
  //  BODY FIT — the painted atlas must land on the body it is DRESSING.
  //
  //  entities/character.js builds a real body from a profile now: an adult
  //  woman (and EVERY child) carries a WAIST BOX under the chest, so
  //  skinSlots.torso is [chest, waist] instead of [chest]. character.js tags
  //  the split LIMB segments with clothDims/clothBand, but the torso column
  //  is untagged — and left alone, dress() would stamp the adult-male
  //  DIMS.torso box (0.92 x 0.95 x 0.50) onto BOTH boxes:
  //    • the woman's silhouette snaps back to a man's the instant she gets
  //      dressed (the waist she was given is overwritten by a man's chest);
  //    • every horizontal feature in the garment row — hem, belt, waistband,
  //      reflective stripe — is painted TWICE, once on the chest and once on
  //      the waist, which is exactly the doubled belt line you would see.
  //  Fix: tag the torso meshes from the rig's OWN profile, once per rig. The
  //  chest takes the TOP slice of the garment row, the waist the bottom
  //  slice, so the two boxes read as ONE continuous garment column — a shirt
  //  cannot stop at the seam and show skin, because the texture is
  //  continuous across it.
  //
  //  IDENTITY GUARANTEE: ADULT_M's torso/jacket numbers ARE the DIMS literals
  //  (0.92/0.95/0.50 and 0.98/1.00/0.60) and its waistShare is 0, so an adult
  //  male — and any legacy rig with no .profile — comes out byte-identical to
  //  before this change. One-line revert: CBZ.CONFIG.CLOTHES_BODY_FIT=false.
  //  ONE EXCEPTION, added later and flagged separately: jacketFit() now holds
  //  the shell clear of the yoke's and the head's planes (CHAR_YOKE_CLEAR), so
  //  an adult male's shell is 0.62 deep rather than 0.60. Everything else here
  //  is still the literal. See the note in jacketFit for why 0.60 could not
  //  stay: it was EXACTLY the head's depth, and the head's bottom sits inside
  //  the shell — a z-fight band right under the chin on every jacketed fit.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.CLOTHES_BODY_FIT == null) CBZ.CONFIG.CLOTHES_BODY_FIT = true;
  function bodyFit() {
    const C = CBZ.CONFIG;
    return !C || C.CLOTHES_BODY_FIT == null || !!C.CLOTHES_BODY_FIT;
  }
  // Read from the rig that owns it, so the two files cannot drift apart; the
  // literal remains only as the fallback for a character.js that predates the
  // export. (character.js now also TAGS the chest/waist boxes itself, so the
  // recompute below is a degrade-safe backstop rather than the normal path.)
  const WAIST_TUCK = (CBZ.CHAR_WAIST_TUCK != null) ? CBZ.CHAR_WAIST_TUCK : 0.06;
  // the profile's torso column split, in row fractions: {colH, waistH, chestH}
  function torsoSplit(P) {
    const colH = (P && P.torsoH > 0) ? P.torsoH : 0.95;
    const waistH = (P && P.waistShare > 0) ? P.waistShare * colH : 0;
    return { colH: colH, waistH: waistH, chestH: colH - waistH };
  }
  // MEASURE, don't assume (the demolition-check doctrine): a THREE.BoxGeometry
  // keeps its .parameters, so the boxes the rig was actually built with are
  // readable — no constant of character.js's has to be copied here and can
  // therefore never drift out of sync. Profile arithmetic is the fallback for
  // an exotic/stub rig. Runs ONCE per rig, before the first dress() swaps the
  // geometry out (and reads the saved flat geometry if it already did).
  function boxOf(mesh) {
    if (!mesh || !mesh.position) return null;
    const g = (mesh.userData && mesh.userData._cbzFlat && mesh.userData._cbzFlat.g) || mesh.geometry;
    const p = g && g.parameters;
    if (!p || !(p.height > 0)) return null;
    return { w: p.width, h: p.height, d: p.depth, y: mesh.position.y || 0 };
  }
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  function tagCloth(mesh, dims, band) {
    // never overwrite an existing tag — if character.js starts tagging the
    // torso itself, its own numbers win and this becomes a no-op.
    if (!mesh || !mesh.userData || mesh.userData.clothDims) return;
    mesh.userData.clothDims = dims;
    mesh.userData.clothBand = [clamp01(band[0]), clamp01(band[1])];
  }
  function fitTorso(ch) {
    if (!ch || ch._clothFitDone) return;
    ch._clothFitDone = true;
    if (!bodyFit()) return;
    const s = ch.skinSlots;
    if (!s || !s.torso || !s.torso.length) return;
    const chest = s.torso[0], waist = s.torso[1] || null;
    const cb = boxOf(chest), wb = waist ? boxOf(waist) : null;
    if (cb && (!waist || wb)) {
      // the garment column spans the bottom of the LOWEST box to the top of the
      // chest; each box takes exactly the slice of the row it occupies, so the
      // texture runs continuously across the seam (the waist's tuck overlap
      // lands inside the chest, where nothing can see the doubled band).
      const top = cb.y + cb.h / 2;
      const bot = wb ? Math.min(cb.y - cb.h / 2, wb.y - wb.h / 2) : cb.y - cb.h / 2;
      const H = top - bot;
      if (!(H > 0)) return;
      tagCloth(chest, [cb.w, cb.h, cb.d], [(cb.y - cb.h / 2 - bot) / H, (cb.y + cb.h / 2 - bot) / H]);
      if (wb) tagCloth(waist, [wb.w, wb.h, wb.d], [(wb.y - wb.h / 2 - bot) / H, (wb.y + wb.h / 2 - bot) / H]);
      return;
    }
    const P = ch.profile;
    if (!P) return;                                  // nothing to go on → legacy behavior
    const sp = torsoSplit(P);
    tagCloth(chest, [P.torsoW, sp.chestH, P.torsoD], [sp.waistH / sp.colH, 1]);
    if (waist && sp.waistH > 0) {
      const wh = sp.waistH + WAIST_TUCK;             // the waist box tucks UP into the chest
      tagCloth(waist, [P.waistW, wh, P.waistD], [0, wh / sp.colH]);
    }
  }
  // the jacket SHELL rides skinSlots.torso[0] — which is now only the CHEST,
  // not the whole column. Size it off the profile and drop it by half the
  // waist height so it still wraps the whole torso instead of riding up.
  function jacketFit(ch) {
    const P = ch && ch.profile;
    if (!P || !bodyFit()) return null;
    let y = -torsoSplit(P).waistH / 2;
    let d = P.jacketD;
    /* THE SHELL MUST NOT SHARE A PLANE WITH ANYTHING IT OVERLAPS. Same fault
       as the shoulder yoke (see entities/character.js): this shell and the
       boxes it wraps are sized from independent profile fields, and two pairs
       came out EXACTLY equal on shipped bodies —
         • ADULT_F: the shell's TOP face and the yoke's TOP face both land at
           1.8650, two up-facing, both-visible surfaces, i.e. a stipple ring
           across the shoulders of every jacketed fit;
         • ADULT_M: jacketD 0.60 == headSize 0.60, and the head's bottom 0.04
           sits INSIDE the shell — so the head's front/back faces and the
           shell's share a plane in a band right under the chin.
       Both are cured by measuring what is actually on THIS rig and holding the
       shared CHAR_YOKE_CLEAR off it. The adult male comes out byte-identical
       (his shell top already cleared the yoke by exactly 0.01) except for the
       head clearance, which grows the shell 0.02 in depth — 7mm a side, buried
       under the jaw. One-line revert: CBZ.CONFIG.CHAR_YOKE_CLEAR = false. */
    const clear = (CBZ.CHAR_YOKE_CLEAR != null) ? CBZ.CHAR_YOKE_CLEAR : 0.01;
    if (!CBZ.CONFIG || CBZ.CONFIG.CHAR_YOKE_CLEAR !== false) {
      const s = ch.skinSlots || {};
      const cb = boxOf(s.torso && s.torso[0]);
      const yb = boxOf(s.collar && s.collar[0]);
      if (cb && yb) {
        const over = (cb.y + y + P.jacketH / 2) - (yb.y + yb.h / 2 - clear);
        if (over > 0) y -= over;                 // drop the shell just under the yoke
      }
      const head = P.headSize > 0 ? P.headSize : 0.60;
      if (Math.abs(d - head) < 2 * clear) d = head + 2 * clear;
    }
    return { dims: [P.jacketW, P.jacketH, d], y: y };
  }

  // ---- color helpers --------------------------------------------------------
  function hx(n) { return "#" + ("00000" + ((n | 0) & 0xffffff).toString(16)).slice(-6); }
  // lighten (amt>0) / darken (amt<0) a hex int, returns css string
  function tone(n, amt) {
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt > 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    return "rgb(" + (r | 0) + "," + (g | 0) + "," + (b | 0) + ")";
  }
  // a TRANSLUCENT wash of a hex — what a woven pattern needs, because the
  // colour a weave shows is the thread OVER the ground, and two washes that
  // cross must darken each other on their own rather than by a third literal.
  function rgba(n, a) {
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }

  // ============================================================
  //  THE FORMAL NECK, V2 — the reference-suit collar and the top of the tie.
  //
  //  OWNER (2026-08-04, with reference images): "the issue rn is with the
  //  collar and top of tie." Two measured faults, both geometry, not taste:
  //   (1) the shoulder-yoke slab overlaps the chest box's top ~0.145 and sits
  //       ~1 cm PROUD of it (character.js: yoke centre neckY-0.04, H 0.18;
  //       chest top neckY+0.015) — so the knot/bow painted on the chest's top
  //       0.115 of the torso row has NEVER been visible. Every suit read as a
  //       knotless blade emerging from under a slab, and the tuxedo showed no
  //       bow tie at all (verified in outfit-gallery shots, 2026-08-04).
  //   (2) the painted jacket V pinched at the throat (±0.035) and swung OPEN
  //       toward the hem — the reverse of a worn suit, which is wide open at
  //       the collar and converges to the fastened button. Nothing at the
  //       collar could ever read through a 7%-wide slit.
  //  V2, in three moves that keep every piece on the box it is seen on:
  //   • the painter DECLARES its neckwear in its parts return (parts.neck =
  //     {tie:hex, w:bladeWidth} or {bow:hex}) — suit, tuxedo, waiter, office,
  //     police and pilot all declare in this change;
  //   • the yoke atlas draws the collar leaves and the KNOT/BOW (the slab IS
  //     the collar zone), the knot running to the slab's bottom edge;
  //   • the chest carries only the BLADE, from row 0, so it runs continuously
  //     under the slab on every body profile and emerges below the seam with
  //     no gap — alignment by construction, not by per-profile arithmetic.
  //  One-line revert: CBZ.CONFIG.CLOTH_FORMAL_NECK_V2 = false — every painter
  //  takes its exact old branch (evaluated when an atlas is built, like
  //  CLOTH_YOKE_PAINT). The yoke atlas keeps its 128x32 size either way: the
  //  same fractions paint the same look, just not on 3px-wide texels.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.CLOTH_FORMAL_NECK_V2 == null) CBZ.CONFIG.CLOTH_FORMAL_NECK_V2 = true;
  function neckV2() {
    const C = CBZ.CONFIG;
    return !C || C.CLOTH_FORMAL_NECK_V2 == null || !!C.CLOTH_FORMAL_NECK_V2;
  }

  // ---- per-row painter: draws in 0-1 coords of a column region --------------
  function rowPainter(ctx, rowName) {
    const ry0 = ROWS[rowName][0], ry1 = ROWS[rowName][1], rh = ry1 - ry0, X0 = ROWS[rowName][2], RO = ROUND[rowName];
    function rect(col, x, y, w, h, color) {
      const c = COLS[col], cw = c[1] - c[0];
      // (nothing runs over a row's edge: the next one is another piece of the clothes. The last stripe of a shirt was a dark cap on its sleeves)
      if (y < 0) { h += y; y = 0; } if (y + h > 1) h = 1 - y; if (x < 0) { w += x; x = 0; } if (x + w > 1) w = 1 - x; if (!(h > 0 && w > 0)) return;
      ctx.fillStyle = color;
      ctx.fillRect(X0 + c[0] + x * cw, ry0 + y * rh, Math.max(1, w * cw), Math.max(1, h * rh));
    }
    function poly(col, pts, color) {
      const c = COLS[col], cw = c[1] - c[0];
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = X0 + c[0] + Math.max(0, Math.min(1, pts[i][0])) * cw, py = ry0 + Math.max(0, Math.min(1, pts[i][1])) * rh;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
    }
    function dot(col, x, y, r, color) {
      const c = COLS[col], cw = c[1] - c[0];
      ctx.fillStyle = color;
      const q = Math.max(1, r * cw), e = q * RO[col] / rh, cut = y - e < 0 || y + e > 1 || x * cw - q < 0 || x * cw + q > cw;
      if (cut) { ctx.save(); ctx.beginPath(); ctx.rect(X0 + c[0], ry0, cw, rh); ctx.clip(); }
      ctx.beginPath(); if (ctx.ellipse) ctx.ellipse(X0 + c[0] + x * cw, ry0 + y * rh, q, Math.max(1, q * RO[col]), 0, 0, 6.2832); else ctx.arc(X0 + c[0] + x * cw, ry0 + y * rh, q, 0, 6.2832); ctx.fill(); if (cut) ctx.restore();
    }
    function clear(col, x, y, w, h) {
      const c = COLS[col], cw = c[1] - c[0];
      ctx.clearRect(X0 + c[0] + x * cw, ry0 + y * rh, w * cw, h * rh);
    }
    function clearPoly(col, pts) {
      ctx.save(); ctx.globalCompositeOperation = "destination-out";
      poly(col, pts, "#fff"); ctx.restore();
    }
    // fill every column of the row (cap included — alphaTest would cut blanks)
    function fill(color) { for (const k in COLS) rect(k, 0, 0, 1, 1, color); }
    // the FABRIC read: subtle vertical gradient (top lighter, bottom darker).
    // source-atop keeps the shade off the jacket's transparent gap/cap.
    function shade() {
      ctx.save(); ctx.globalCompositeOperation = "source-atop";
      const g1 = ctx.createLinearGradient(0, ry0, 0, ry1);
      // (the top of a sleeve is the shoulder of the coat, the top of a leg its hip: a light there, on each piece for itself, drew the line between them)
      g1.addColorStop(0, "rgba(0,0,0,0)"); g1.addColorStop(0.6, "rgba(0,0,0,0)");
      g1.addColorStop(1, rowName === "leg" || rowName === "arm" ? "rgba(0,0,0,0.10)" : "rgba(0,0,0,0.05)");
      ctx.fillStyle = g1; ctx.fillRect(X0, ry0, COLS.side[1], rh);  // cap stays flat-lit
      // Tension folds on the inside bend of a sleeve and behind each knee.
      // Bake the crease and its raised edge only into existing cloth. No
      // extra meshes, uniforms or per-frame work, and bare skin stays clear.
      if (rowName === "arm" || rowName === "leg") {
        const arm = rowName === "arm", col = arm ? "front" : "back";
        const y = arm ? 0.51 : 0.49;
        poly(col, [[0.08,y-0.045],[0.89,y+0.006],[0.42,y+0.012]], "rgba(0,0,0,0.13)");
        poly(col, [[0.08,y-0.046],[0.43,y+0.012],[0.31,y+0.014]], "rgba(255,255,255,0.07)");
        poly(col, [[0.82,y+0.022],[0.14,y+0.044],[0.63,y+0.054]], "rgba(0,0,0,0.10)");
      }
      ctx.restore();
    }
    return { rect, poly, dot, clear, clearPoly, fill, shade, limb: rowName === "arm" || rowName === "leg" };
  }

  // ============================================================
  //  GARMENT PAINTERS — each gets {T,J,A,L} row painters + the outfit's
  //  base colors, and returns which parts it painted (the rest of the
  //  rig keeps its flat colors so e.g. random civvies keep their jeans).
  // ============================================================
  const PAINT = {};

  // ---- suit FABRIC overlays (drawn source-atop, like shade()) --------------
  // pinstripe: thin vertical light lines; windowpane: a wide grid; glen: a
  // small dense check. All clipped to existing paint so they never bleed onto
  // the jacket gap/cap. line color is a quiet tone of the body.
  // a generic source-atop pattern stamper that works through a rowPainter's
  // rect() (so it respects the row/column atlas regions automatically).
  // THE PATTERN CLASSES OF THIS WARDROBE, AND THE ONE THAT IS BANNED.
  // Everything here is built from RECT — a stripe, a grid, a check. That is not
  // an accident of taste, it is the rule (owner, verbatim: "GET THIS OUTFIT WITH
  // DUMB DOTS ON IT LITTLE CIRCLES GET THIS SHIT OUT OF THE GAME"). A SCATTERED
  // MOTIF FIELD — a loop that stamps many small discs at pseudo-random positions
  // — is banned from this file. It read as speckle, not fabric, at every
  // distance the game actually shows a person at. `PAINT.sundress`'s old
  // `flowers()` was the only one that ever existed and it is deleted; the
  // remaining ~40 `dot()` calls in this file are each ONE hand-placed button,
  // stud, badge or motif on a known coordinate, which is a different thing.
  // If you want a new print, add a kind HERE and draw it with rect().
  /* NO WOOL FLECK. "wool" used to stamp 260 random 1-texel dashes per column
     (+5% / -7%) and a lighter nap rectangle on one side of the chest, the
     back and every sleeve: a scattered motif field, the exact thing banned
     above. It was only worn by the role suits (the detail, the President, the
     cabinet, the top floor), and at every distance the game shows a person it
     read as the owner's "suits are weirdly spotted". A worsted at game range
     IS a solid; those styles are "solid" now. */
  function patternRow(R, ctx, bodyHex, kind, accentHex) {
    if (kind === "solid" || !kind) return;
    ctx.save(); ctx.globalCompositeOperation = "source-atop";
    const light = tone(bodyHex, 0.22), dark = tone(bodyHex, -0.18);
    if (kind === "pinstripe" || kind === "chalk") {
      // (chalk: a softer, wider stripe further apart — an executive's)
      // (as far apart on a sleeve as on the chest: a quarter of an arm is a quarter as broad)
      for (const col of ["front", "back", "side"]) { const k = R.limb ? 3.2 : col === "side" ? 2.6 : 1, step = (kind === "chalk" ? 0.13 : 0.105) * k, w = (kind === "chalk" ? 0.016 : 0.012) * Math.min(k, 2);
        for (let x = step * 0.45; x < 1; x += step) R.rect(col, x, 0, w, 1, kind === "chalk" ? rgba(0xffffff, 0.16) : light); }
    } else if (kind === "linen" || kind === "tweed") {
      // Low contrast cross threads on flax, paired check on the tweed.
      const check = kind === "tweed";
      for (const col of ["front", "back", "side"]) {
        const scale = R.limb || col === "side" ? 3 : 1;
        for (let x = 0.04; x < 1; x += scale * (check ? 0.23 : 0.085)) {
          R.rect(col, x, 0, 0.018 * scale, 1, rgba(0xffffff, check ? 0.10 : 0.05));
          if (check) R.rect(col, x+0.035*scale, 0, 0.017*scale, 1, rgba(0,0.23));
        }
        for (let y = 0.055; y < 1; y += check ? 0.16 : 0.09) {
          R.rect(col, 0, y, 1, 0.012, rgba(0xffffff, check ? 0.09 : 0.05));
          if (check) R.rect(col, 0, y+0.026, 1, 0.012, rgba(0,0.19));
        }
      }
    } else if (kind === "windowpane") {
      for (const col of ["front", "back", "side"]) {
        for (let x = 0.12; x < 1; x += 0.26) R.rect(col, x, 0, 0.016, 1, light);
        for (let y = 0.1; y < 1; y += 0.26) R.rect(col, 0, y, 1, 0.016, light);
      }
    } else if (kind === "glen") {                                  // dense small houndstooth-ish check
      for (const col of ["front", "back", "side"]) {
        for (let y = 0; y < 1; y += 0.1)
          for (let x = 0; x < 1; x += 0.1)
            R.rect(col, x, y, 0.05, 0.05, ((x * 10 + y * 10) & 1) ? dark : light);
        for (let x = 0.06; x < 1; x += 0.18) R.rect(col, x, 0, 0.01, 1, dark);  // faint windowpane over-check
      }
    } else if (kind === "gingham") {
      // GINGHAM — the summer-dress check, and the replacement for the deleted
      // dot field. A real gingham is ONE dyed thread run in both directions
      // over a white ground, so it has exactly three tones and you never pick
      // the third: the warp wash, the weft wash, and the squares where they
      // CROSS, which darken by themselves because the alpha composites twice.
      // Half-cell bands so cloth and check are equal width, which is what makes
      // the check read as a check rather than as a grid drawn on cloth.
      const cell = 0.125, half = cell / 2;                 // ~8px of a 64px column ≈ 11 cm of real dress
      const wash = rgba(accentHex != null ? accentHex : bodyHex, 0.42);
      for (const col of ["front", "back", "side"]) {
        for (let x = 0; x < 0.999; x += cell) R.rect(col, x, 0, half, 1, wash);  // warp
        for (let y = 0; y < 0.999; y += cell) R.rect(col, 0, y, 1, half, wash);  // weft
      }
    }
    ctx.restore();
  }

  /* ==== TAILORING — one suit, cut for the SHAPED body ======================
     Every formal look is ONE garment in three layers that must agree: the
     shirt (torso row), the jacket SHELL (jacket row, an offset of the torso
     surface, alpha-cut at the V) and the collar band round the neck base (the
     yoke atlas: shirt collar + knot). All three declare parts.fp, so their
     FRONT columns are addressed in BODY units (see TAILORING at fpPainter):
     u = 0.5 + x / (2 XR), XR = the jacket's front half-width at the chest
     line, so X = u - 0.5 is "fraction of the chest", the same on a woman, a
     child and a heavy man. Rows are the old box span, whose landmarks were
     MEASURED on the real rig (tools/lib/rig-vm.mjs, every sex / physique /
     age, spread <= 0.03):
                  collarbone  shoulder  chest  nat.waist  trouser top  hip joint
       jacket row    0.09       0.14    0.45     0.775       0.84        0.97
       torso row     0.065      0.12    0.46     0.79        0.855       0.99
     Below the trouser top the torso tucks inside the pelvis, so a belt lives
     on the PELVIS (parts.hips: it wears the top sliver of the leg row). The
     neck opening is the collar band's width (X ~0.21 on every adult), so
     the shirt collar and the knot show through the jacket instead of behind
     a slit in its stand collar. Wearer's LEFT is +x (the weapon hand is the
     -x arm), which is where a breast pocket and its square go. */
  const TAILOR = { jNotch: 0.09, jChest: 0.45, jWaist: 0.775, tWaist: 0.79, tBelt: 0.855, tHem: 0.765, neck: 0.215 };
  const SHIRT_HEX = 0xf1f2ec;
  const fx = (x) => 0.5 + x;                                   // front column, body-centred units
  const fpts = (pts) => pts.map((p) => [fx(p[0]), p[1]]);
  const fmir = (pts) => pts.map((p) => [fx(-p[0]), p[1]]);
  function fboth(R, pts, css) { R.poly("front", fpts(pts), css); R.poly("front", fmir(pts), css); }
  // A TIE: the knot's lower half (its top is on the collar band, yokeTailored,
  // meeting it at the same width), 3.5 cm under the knot broadening down the
  // blade, the tip at the belt (or tucked into a waistcoat at its V).
  // A BOW TIE: its lower half on the chest (the collar band shows only its
  // top 2-3 cm above the collarbone notch; yokeTailored draws the top half)
  function paintBow(T, hex) {
    const wing = [[0.13, 0], [0.02, 0.03], [0.02, 0.085], [0.13, 0.115]];
    T.poly("front", fpts(wing), hx(hex)); T.poly("front", fmir(wing), hx(hex));
    T.poly("front", fpts([[-0.024, 0], [0.024, 0], [0.024, 0.09], [-0.024, 0.09]]), tone(hex, 0.2));
  }
  // buttons that read on any cloth: lighter on a dark suit, darker on a pale one
  function buttonTone(hex) {
    const l = 0.3 * ((hex >> 16) & 255) + 0.59 * ((hex >> 8) & 255) + 0.11 * (hex & 255);
    return l < 70 ? tone(hex, 0.3) : tone(hex, -0.45);
  }
  // (a tie is cloth of its own now, a knot and a blade on the shirt: entities/wornkit.js "tie". A painter only says that there is one, and whether it goes in under a waistcoat)
  function paintTie(T, hex, y1, clipV) { T.tied = { tie: hex | 0, vest: clipV ? 1 : 0 }; }

  // formalTorso(T, J, jacketHex, lapelCss, opts) — the shirt row and the open
  // jacket shell. opts: tie(hex) | bow, vest(hex|true), db, lapelType
  // ('notch'|'peak'|'shawl'), satin (tux facings), square, belt, close (a
  // server's higher gorge), pattern, ctx. Returns the neckwear the collar band
  // draws ({tie|bow, fp:1}).
  function formalTorso(T, J, jacketHex, lapelCss, opts) {
    const shirtHex = opts.shirt != null ? opts.shirt : SHIRT_HEX;           // white unless a closet recipe says
    const jc = hx(jacketHex), shirt = hx(shirtHex), shirtLo = tone(shirtHex, -0.1);
    const ctx = opts.ctx, lt = opts.lapelType || "notch", db = !!opts.db;
    const vhex = opts.vest ? (opts.vest === true ? jacketHex : opts.vest) : null;
    // ---- the SHIRT (torso row). Painted whole here; buildSet then covers
    //      every texel the shell hides with the shell's own cloth (THE BODY
    //      UNDER A SHELL), so only the open V keeps the shirt.
    T.fill(shirt);
    T.rect("front", fx(-0.012), 0.08, 0.024, TAILOR.tBelt - 0.08, shirtLo);   // placket
    if (vhex != null) {
      // THE WAISTCOAT: a deep V to mid-chest, five buttons, two welts, and
      // the points below the waist that a waistcoat is recognised by.
      const vc = hx(vhex), vV = 0.17, vY = 0.36;
      T.rect("front", 0, 0, 1, TAILOR.tBelt - 0.02, vc);
      T.poly("front", fpts([[-vV, 0], [vV, 0], [0, vY]]), shirt);
      T.poly("front", fpts([[-0.14, TAILOR.tBelt - 0.03], [0, TAILOR.tBelt - 0.03], [-0.05, TAILOR.tBelt + 0.045]]), vc);
      T.poly("front", fmir([[-0.14, TAILOR.tBelt - 0.03], [0, TAILOR.tBelt - 0.03], [-0.05, TAILOR.tBelt + 0.045]]), vc);
      T.rect("front", fx(-0.006), vY, 0.012, TAILOR.tBelt - vY - 0.02, tone(vhex, -0.3));
      for (let i = 0; i < 5; i++) T.dot("front", fx(0), vY + 0.06 + i * 0.085, 0.011, tone(vhex, 0.3));
      T.rect("front", fx(-0.3), 0.64, 0.13, 0.016, tone(vhex, -0.35));
      T.rect("front", fx(0.17), 0.64, 0.13, 0.016, tone(vhex, -0.35));
      if (opts.bow) for (let i = 0; i < 2; i++) T.dot("front", fx(0), 0.17 + i * 0.09, 0.011, "#15161a");
    } else if (opts.bow) {
      // the dress shirt's pleated bib, three studs, and the cummerbund at the
      // natural waist (what the single button opens onto)
      for (const px of [-0.1, -0.06, 0.06, 0.1]) T.rect("front", fx(px) - 0.004, 0.1, 0.008, 0.5, shirtLo);
      for (let i = 0; i < 3; i++) T.dot("front", fx(0), 0.2 + i * 0.12, 0.012, "#15161a");
      const cb = "#0d0e12";
      T.rect("front", 0, TAILOR.tWaist - 0.05, 1, TAILOR.tBelt - TAILOR.tWaist + 0.05, cb);
      for (let i = 1; i < 4; i++) T.rect("front", 0, TAILOR.tWaist - 0.05 + i * 0.026, 1, 0.005, tone(0x0d0e12, 0.2));
    } else for (let i = 0; i < 7; i++) T.dot("front", fx(0.001), 0.13 + i * 0.095, 0.0075, tone(shirtHex, -0.30));      // (the buttons down it; the tie over them is cloth of its own, entities/wornkit.js)
    // THE SKIRT OF THE JACKET. The shell's front hem is swept up to the seated
    // lap line (entities/character.js partRings: hip joint + half a thigh),
    // which standing is the natural waist (torso row 0.77-0.81 on every body),
    // so a shell alone ends there and shows a band of shirt and the belt. What
    // a camera sees below that hem is the jacket's own lower front, so it is
    // painted on the body under it, down over the pelvis (which wears these
    // same rows): cloth all round, the quarters falling open below the button
    // over the fly and belt (a DB laps flat), the hip-pocket flaps (a dinner
    // jacket's are jetted). Seated, the thighs cover all of it.
    // (UNDER the shell — character.js partRings: THE JACKET COVERS THE SEAT —
    // the shirt runs to the belt, which the PELVIS wears with the trousers.
    // The jacket's skirt used to be PAINTED here and on the pelvis, a body-
    // tight panel in jacket cloth over the hips and crotch: on any suit whose
    // trousers were not the jacket's exact colour it was a pair of briefs
    // pulled on over the trousers — the owner's "underwear over pants".)
    T.shade();

    // ---- the JACKET SHELL (jacket row) ----
    J.fill(jc);
    if (ctx) patternRow(J, ctx, jacketHex, opts.pattern);    // cloth first: lapels/pockets draw over it
    const yb = db ? 0.66 : opts.bow ? 0.76 : vhex != null ? 0.72 : 0.74;   // the fastening (V apex)
    const g0 = opts.close ? 0.19 : TAILOR.neck, gy = 0.1;   // neck opening, straight down to the gorge
        // THE COLLAR: jacket cloth round the neck and down to the gorge, a shade
    // darker than the chest (it stands off it) so the notch below reads.
    /* (its collar and lapels are cloth of their own, one piece from the nape to the button:
       entities/wornkit.js rollCollar. They were painted here as well, a paler patch with a
       torn edge under the real one.) Where the cut runs stays here. */
    const collar = tone(jacketHex, -0.1); void lapelCss;
    if (lt === "shawl" && opts.satin) fboth(J, [[g0 - 0.02, 0], [g0 + 0.085, 0], [0.33, 0.14], [0.35, 0.26], [0.27, 0.44], [0.02, yb]], tone(jacketHex, 0.05));
    // THE BREAST POCKET: a welt high on the left chest, clear of the lapel
    // (the hip pockets are on the skirt, below the shell's swept hem)
    J.poly("front", fpts([[0.345, 0.375], [0.47, 0.36], [0.47, 0.382], [0.345, 0.397]]), tone(jacketHex, -0.32));
    if (opts.square) J.poly("front", fpts([[0.355, 0.377], [0.373, 0.343], [0.397, 0.366], [0.418, 0.346], [0.436, 0.369]]), hx(SHIRT_HEX));
    // (the lapel pin is on the lapel: entities/wornkit.js flagpin, lapelpin)
    // THE HIP POCKETS, on the skirt of the shell (flap + welt; jetted on a
    // dinner jacket), and the side vents / centre vent run to the hem below
    for (const s of [1, -1]) {
      const x0 = s > 0 ? 0.13 : -0.37, fy = 0.865;
      if (!opts.bow) J.rect("front", fx(x0), fy, 0.24, 0.05, tone(jacketHex, -0.06));   // the flap
      J.rect("front", fx(x0), fy, 0.24, 0.009, tone(jacketHex, -0.4));                   // the welt
      if (!opts.bow) J.rect("front", fx(x0), fy + 0.05, 0.24, 0.007, "rgba(0,0,0,0.32)");
    }
    // BUTTONS: one fastened at the waist (the lower one of a two-button sits
    // under the swept hem, unbuttoned, where nobody sees it); a DB's 2x3
    const btn = buttonTone(jacketHex);
    if (db) {
      for (const y of [yb - 0.1, yb + 0.02]) { J.dot("front", fx(-0.13), y, 0.016, btn); J.dot("front", fx(0.13), y, 0.016, btn); }
      J.poly("front", fpts([[0, yb], [0.008, yb], [-0.062, yb + 0.07], [-0.062, 1], [-0.07, 1], [-0.07, yb + 0.066]]), tone(jacketHex, -0.3));  // the lap's edge
    } else J.dot("front", fx(0), yb + 0.02, 0.017, btn);
    // back and sides: the collar from behind, a centre seam, the vent(s), side seams
    J.rect("back", 0, 0, 1, 0.08, collar);
    J.rect("back", 0.494, 0.1, 0.012, 0.7, tone(jacketHex, -0.14));
    if (db || opts.bow) { J.rect("back", 0.2, 0.8, 0.012, 0.2, tone(jacketHex, -0.3)); J.rect("back", 0.788, 0.8, 0.012, 0.2, tone(jacketHex, -0.3)); }
    else J.rect("back", 0.494, 0.8, 0.012, 0.2, tone(jacketHex, -0.3));
    J.rect("side", 0.494, 0.2, 0.012, 0.8, tone(jacketHex, -0.14));
    // THE CUT: the open neck and the V to the fastening; single-breasted
    // quarters fall away below the button. Last, so nothing paints into it.
    J.clear("cap", 0, 0, 1, 1);
    J.clearPoly("front", fpts([[-g0, 0], [g0, 0], [g0, gy], [0, yb], [-g0, gy]]));
    if (!db) J.clearPoly("front", fpts([[0, 0.865], [0.085, 1], [-0.085, 1]]));      // (from the waistband down: any higher and the tail of the shirt looked out under the button)
    J.shade();
    // (lap: the V's apex row — character.js models the lapels' roll off it)
    const cutAt = { fp: 1, lap: yb, gorge: g0, shirt: shirtHex, vest: vhex != null ? 1 : 0, pin: opts.pin };
    return Object.assign(cutAt, opts.bow ? { bow: 0x0b0c10 } : opts.tie != null ? { tie: opts.tie | 0 } : {});
  }
  // formalLimbs: sleeves with a shirt cuff and surgeon's cuff buttons; creased
  // trousers that break on the shoe; a satin braid down a dinner suit's outseam;
  // the belt on the leg row's top sliver, which the pelvis wears (parts.hips).
  function formalLimbs(A, L, jacketHex, legHex, cuff, opts) {
    opts = opts || {};
    const jc = hx(jacketHex), ctx = opts.ctx;
    A.fill(jc);
    if (ctx) patternRow(A, ctx, jacketHex, opts.pattern);
    A.rect("front", 0, 0.03, 1, 0.012, tone(jacketHex, -0.2));     // the sleeve head seam
    A.rect("side", 0, 0.03, 1, 0.012, tone(jacketHex, -0.2));
    A.rect("side", 0.64, 0.86, 0.12, 0.09, tone(jacketHex, -0.4));   // the cuff vent and its buttons
    // a centimetre of shirt cuff past the sleeve, a satin-cuffed dinner shirt a touch more
    const cw = cuff ? 0.045 : 0.03;
    const sh = opts.shirt != null ? opts.shirt : SHIRT_HEX;
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 1 - cw, 1, cw, col === "back" ? tone(sh, -0.06) : hx(sh));
    A.shade();
    L.fill(hx(legHex));
    if (ctx) patternRow(L, ctx, legHex, opts.pattern);
    L.rect("front", 0.49, 0.02, 0.02, 0.88, tone(legHex, 0.14));   // the pressed crease
    L.rect("back", 0.49, 0.02, 0.02, 0.88, tone(legHex, 0.08));
    if (opts.stripe) L.rect("side", 0.44, 0, 0.12, 1, tone(legHex, 0.22));   // the satin braid
    // THE BREAK: the crease dies in one soft fold where the hem meets the shoe
    for (const col of ["front", "side", "back"]) {
      L.rect(col, 0, 0.9, 1, 0.022, "rgba(0,0,0,0.22)");
      L.rect(col, 0, 0.922, 1, 0.012, "rgba(255,255,255,0.06)");
    }
    L.shade();
  }

  // tuxedo accepts an optional style record so the SUIT_STYLES table can ship
  // tux variants (shawl satin, midnight-blue, white dinner jacket, DB peak).
  PAINT.tuxedo = function (P, c, st) {
    st = st || {};
    const body = st.body != null ? st.body : 0x16171c;            // lifted off true black so shading reads
    const lapel = st.lapelCss || tone(body, 0.16);
    const legs = st.legs != null ? st.legs : 0x14151a;
    const neck = formalTorso(P.T, P.J, body, lapel, { bow: true, square: true, satin: st.satin !== false, lapelType: st.lapel || "shawl", db: !!st.db, ctx: P.ctx, pattern: st.pattern });
    formalLimbs(P.A, P.L, body, legs, true, { ctx: P.ctx, pattern: st.pattern, stripe: true });
    return { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: neck, skirt: { hex: body }, trousers: { hex: legs } };
  };
  // suit accepts a STYLE record (SUIT_STYLES entry) OR a raw colors record. The
  // style drives pattern/db/vest/lapel/tie; raw {torso,legs} still works.
  PAINT.suit = function (P, c, st) {
    if (typeof st === "number") st = { tie: st };                  // legacy: a bare tie hex
    st = st || {};
    const body = st.body != null ? st.body : (c && c.torso != null ? c.torso : 0x1c2030);
    const legs = st.legs != null ? st.legs : ((c && c.legs != null) ? c.legs : tone2(body, -0.08));
    const lapelCss = st.lapelCss || tone(body, st.pattern && st.pattern !== "solid" ? 0.1 : 0.16);
    const neck = formalTorso(P.T, P.J, body, lapelCss, {
      tie: st.tie != null ? st.tie : 0x7a1f2b, lapelType: st.lapel || "notch",
      pattern: st.pattern, db: !!st.db, vest: st.vest, ctx: P.ctx,
      shirt: st.shirt, pin: st.pin,
      // a pocket square is a DRESSIER stance, so the styles that already carry
      // one (waistcoat, double-breasted, shawl dinner jacket) get it without
      // twenty-two table edits; an explicit st.square still wins either way.
      square: st.square != null ? !!st.square : (!!st.vest || !!st.db || st.lapel === "shawl"),
    });
    formalLimbs(P.A, P.L, body, legs, false, { ctx: P.ctx, pattern: st.pattern, shirt: st.shirt });
    // an off-the-rack cut stands further off the body (boxier); a tailored
    // one hugs it (the shell offset, applyClothes)
    return { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: neck, skirt: { hex: body }, trousers: { hex: legs }, boxy: st.boxy ? 1 : 0 };
  };

  // ============================================================
  //  THE DUTY UNIFORM — one garment on the shaped body.
  //
  //  Owner: "a weird mix of geometric and paint, made for the old body." A
  //  cop wore an OPEN duty-jacket shell over a lighter shirt (it read as a
  //  sports coat), a painted gold badge AND a gold cube, a painted "holster
  //  block" and a painted radio rectangle. Now each detail is ONE thing:
  //    • CLOTH is paint, here, laid out for the shaped torso (character.js
  //      TORSO block: u is a planar projection across each face, v the old box
  //      span, so a fraction here is a fraction of the real chest). Measured
  //      on the profiles: the pectoral / bust apex sits at row ~0.45-0.49 and
  //      |x| ~0.41 of the section, i.e. u ~0.245 / 0.755 on the front face —
  //      the breast pockets are centred there and hang from a flap at 0.30, so
  //      on a woman they sit on the upper slope of the bust, where a uniform
  //      shirt's pockets are cut. Pockets are SEAMS and FLAPS in the shirt's
  //      own cloth, not tone blocks: a real pocket is the same fabric.
  //    • everything HARD is entities/dutykit.js geometry: belt, buckle,
  //      holster + grip, pouches, radio, torch, cuff case, epaulette straps,
  //      the metal badge. Nothing here paints a belt, a holster or a radio.
  //    • no jacket shell: a duty shirt is worn tucked, under the belt.
  //  o: {shirt, legs, tie, open (undershirt hex), stripe [w, hex], cargo,
  //      patch [body, border, inner], tape (nameplate css), shade}
  // ============================================================
  function dutyShirt(P, o) {
    const T = P.T, A = P.A, L = P.L, sh = o.shirt, sc = hx(sh);
    const seam = tone(sh, -0.2), deep = tone(sh, -0.34);
    T.fill(sc);
    let placketTop = 0.1;
    if (o.tie != null) {
      // blade from row 0 (the knot is on the collar band, clothes.js yoke atlas)
      placketTop = 0.06;
    } else if (o.open != null) {
      // open collar: the undershirt V and the two collar points lying open
      T.poly("front", [[0.41, 0], [0.59, 0], [0.5, 0.13]], hx(o.open));
      T.poly("front", [[0.35, 0], [0.43, 0], [0.5, 0.135], [0.42, 0.1]], seam);
      T.poly("front", [[0.65, 0], [0.57, 0], [0.5, 0.135], [0.58, 0.1]], seam);
      placketTop = 0.13;
    }
    T.rect("front", 0.487, placketTop, 0.026, 0.95 - placketTop, tone(sh, -0.12));       // button placket
    for (let y = 0.2; y < 0.9; y += 0.13) if (y > placketTop + 0.02) T.dot("front", 0.5, y, 0.011, deep);
    for (const cx of [0.245, 0.755]) {                                                   // the breast pockets
      const x0 = cx - 0.11, x1 = cx + 0.11;
      T.rect("front", x0, 0.335, 0.012, 0.145, seam);
      T.rect("front", x1 - 0.012, 0.335, 0.012, 0.145, seam);
      T.rect("front", x0, 0.468, 0.22, 0.012, seam);
      T.rect("front", cx - 0.004, 0.36, 0.008, 0.11, tone(sh, -0.14));                  // box pleat
      T.poly("front", [[x0 - 0.005, 0.3], [x1 + 0.005, 0.3], [x1 + 0.005, 0.338], [cx, 0.36], [x0 - 0.005, 0.338]], tone(sh, -0.08));
      T.rect("front", x0 - 0.005, 0.3, 0.23, 0.008, seam);                               // flap top seam
      T.dot("front", cx, 0.342, 0.011, deep);                                           // flap button
    }
    // the nameplate over the RIGHT pocket (u < 0.5 is the wearer's right). Blank:
    // no invented names.
    if (o.tape) T.rect("front", 0.16, 0.262, 0.17, 0.026, o.tape);
    T.rect("back", 0, 0.12, 1, 0.012, seam);                                             // back yoke seam
    T.rect("back", 0.28, 0.13, 0.01, 0.4, tone(sh, -0.1));                               // back pleats
    T.rect("back", 0.71, 0.13, 0.01, 0.4, tone(sh, -0.1));
    T.rect("side", 0.49, 0.1, 0.02, 0.9, tone(sh, -0.12));                               // side seam
    T.shade();
    // SLEEVES: long, a shoulder seam at the sleeve head, the agency patch on
    // the outer upper arm, a buttoned cuff at the wrist
    A.fill(sc);
    for (const col of ["front", "back", "side"]) {
      A.rect(col, 0, 0, 1, 0.03, seam);
      A.rect(col, 0, 0.9, 1, 0.07, tone(sh, -0.07));
      A.rect(col, 0, 0.9, 1, 0.01, seam);
    }
    A.dot("front", 0.72, 0.935, 0.03, deep);
    if (o.patch) {
      const pb = o.patch;
      A.poly("side", [[0.22, 0.065], [0.78, 0.065], [0.78, 0.17], [0.5, 0.215], [0.22, 0.17]], pb[1]);  // border
      A.poly("side", [[0.27, 0.074], [0.73, 0.074], [0.73, 0.165], [0.5, 0.203], [0.27, 0.165]], pb[0]);
      A.poly("side", [[0.4, 0.1], [0.6, 0.1], [0.6, 0.15], [0.5, 0.17], [0.4, 0.15]], pb[2]);
    }
    A.shade();
    // TROUSERS: a pressed crease, the agency's stripe down the outseam, a
    // cargo pocket if the agency wears one, and the break over the boot
    const lg = o.legs;
    L.fill(hx(lg));
    L.rect("front", 0.494, 0, 0.012, 0.93, tone(lg, 0.12));
    L.rect("back", 0.494, 0, 0.012, 0.93, tone(lg, 0.06));
    if (o.stripe) L.rect("side", 0.5 - o.stripe[0] / 2, 0, o.stripe[0], 0.95, o.stripe[1]);
    else L.rect("side", 0.492, 0, 0.016, 0.95, tone(lg, -0.2));
    if (o.cargo) {
      L.rect("side", 0.2, 0.26, 0.6, 0.012, tone(lg, -0.25));
      L.rect("side", 0.2, 0.26, 0.012, 0.17, tone(lg, -0.25));
      L.rect("side", 0.788, 0.26, 0.012, 0.17, tone(lg, -0.25));
      L.rect("side", 0.2, 0.42, 0.6, 0.012, tone(lg, -0.25));
    }
    for (const col of ["front", "back", "side"]) L.rect(col, 0, 0.93, 1, 0.07, tone(lg, -0.22));
    L.shade();
    const parts = { torso: 1, arms: 1, legs: 1 };
    if (o.tie != null && neckV2()) parts.neck = { tie: o.tie, w: 0.06 };
    return parts;
  }

  // city patrol: navy long-sleeve shirt and tie, silver nameplate, a thin
  // dark stripe down the trousers (entities/dutykit.js: silver shield, pistol)
  PAINT.police = function (P, c) {
    const uni = (c && c.torso != null) ? c.torso : 0x24407a, rank = c && c.rank, GOLD = "#e0b84a";
    /* RANK IS SEEN ACROSS A STREET (city/outfits.js lawFit): stripes on the
       sleeve of a corporal and a sergeant, a white shirt from lieutenant up,
       the chief in a dark dress coat with stars and ribbons. */
    if (rank === "chief") {
      const neck = formalTorso(P.T, P.J, uni, tone(uni, -0.12), { shirt: 0xf1f2ec, tie: 0x10131c, lapelType: "notch", db: true, ctx: P.ctx });
      const J = P.J, A = P.A, L = P.L;
      for (const y of [0.50, 0.62, 0.74]) for (const s of [-1, 1]) J.dot("front", 0.5 + s * 0.11, y, 0.018, GOLD);
      ["#b3282d", "#e8e4d8", "#2a5ea8", "#d8a93a", "#2f7a4a", "#8a3fa0"].forEach((h, i) => J.rect("front", 0.775 + (i % 3) * 0.055, 0.395 + ((i / 3) | 0) * 0.030, 0.048, 0.026, h));            // the ribbons
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) J.dot("front", 0.5 + s * (0.235 + i * 0.045), 0.095 + i * 0.018, 0.016, GOLD);                                                       // the stars at the collar
      formalLimbs(A, L, uni, (c && c.legs) || 0x141c33, false, { ctx: P.ctx });
      for (const col of ["front", "back", "side"]) for (const y of [0.80, 0.845, 0.89]) A.rect(col, 0, y, 1, 0.022, GOLD); L.rect("side", 0.44, 0, 0.12, 1, GOLD);
      return { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: neck, skirt: { hex: uni }, trousers: { hex: (c && c.legs) || 0x141c33 } };
    }
    const parts = dutyShirt(P, {
      shirt: uni, legs: (c && c.legs != null) ? c.legs : 0x1b2a44, tie: 0x16264a,
      stripe: [0.07, tone((c && c.legs != null) ? c.legs : 0x1b2a44, -0.5)],
      patch: rank === "lieutenant" || rank === "captain" ? ["#1b2a44", "#d4b04e", "#b9c6da"] : [tone(uni, -0.32), "#d4b04e", "#b9c6da"], tape: rank ? "#e0b84a" : "#c4cad3",
    });
    const n = rank === "sergeant" ? 3 : rank === "corporal" ? 2 : 0;
    for (let i = 0; i < n; i++) { const y = 0.27 + i * 0.062; P.A.poly("side", [[0.10, y + 0.075], [0.5, y], [0.90, y + 0.075], [0.90, y + 0.112], [0.5, y + 0.037], [0.10, y + 0.112]], GOLD); }
    if (c && c.short) { delete parts.arms; parts.sleeves = "short"; }
    if (rank === "lieutenant" || rank === "captain") { P.T.rect("side", 0.24, 0, 0.52, 0.085, "#1b2a44"); for (let i = 0; i < (rank === "captain" ? 2 : 1); i++) P.T.rect("side", 0.36 + i * 0.16, 0.010, 0.10, 0.066, GOLD); for (const x of [0.36, 0.60]) for (let i = 0; i < (rank === "captain" ? 2 : 1); i++) P.T.rect("front", x + i * 0.030, 0.085, 0.016, 0.040, GOLD); }
    return parts;
  };
  PAINT.precinct = PAINT.police;             // the desk officer's (non-cop) copy of the patrol uniform

  function paintSwat(P, c, wordmarks) {
    // SWAT tactical BDU combat fatigues: sleek dark graphite-slate combat shirt
    // + cargo trousers + knee pads. The actual 3D plate carrier, deltoid armor,
    // pouches and placards are real fitted geometry in city/armor.js (swatVest)
    // so there is no fake 2D jacket shell clashing with or poking above the
    // real body armour.
    const fat = (c && c.legs != null) ? c.legs : 0x262a28;          // dark tactical charcoal-olive fatigues
    const carr = (c && c.torso != null) ? c.torso : 0x222628;       // combat shirt torso
    const fc = hx(fat), cc = hx(carr);
    const strap = tone(fat, -0.35), seam = tone(fat, -0.22), hi = tone(fat, 0.08);
    const T = P.T, A = P.A, L = P.L;
    // ---- torso: tactical quarter-zip combat shirt under the 3D plate carrier
    T.fill(cc);
    T.rect("front", 0.485, 0.0, 0.03, 0.34, strap);                 // quarter-zip placket
    T.dot("front", 0.5, 0.32, 0.018, "#7b828c");                    // zip pull
    T.rect("front", 0.14, 0.0, 0.72, 0.045, seam);                  // collar stand seam
    T.rect("back", 0.14, 0.0, 0.72, 0.045, seam);
    T.rect("side", 0.48, 0.06, 0.04, 0.94, seam);                   // side gusset seam
    T.rect("front", 0.0, 0.16, 1.0, 0.02, seam);                    // chest yoke stitch
    T.rect("back", 0.0, 0.18, 1.0, 0.02, seam);
    T.shade();
    // ---- arms: tactical BDU sleeves with angled bicep pocket, velcro & elbow pad
    A.fill(fc);
    A.rect("side", 0.20, 0.08, 0.60, 0.18, tone(fat, -0.14));       // bicep velcro panel
    A.rect("side", 0.24, 0.10, 0.52, 0.06, "#2c313a");              // subdued unit patch
    A.rect("front", 0.14, 0.62, 0.72, 0.11, "#1c1f24");             // elbow-pad reinforcement
    A.rect("side", 0.14, 0.62, 0.72, 0.11, "#1c1f24");
    A.rect("front", 0.0, 0.93, 1.0, 0.07, strap);                   // velcro wrist cuff
    A.rect("side", 0.0, 0.93, 1.0, 0.07, strap);
    A.shade();
    // ---- legs: tactical cargo trousers + articulated knee pads
    L.fill(fc);
    L.rect("front", 0, 0.10, 1, 0.12, hi);
    L.rect("back", 0, 0.14, 1, 0.14, hi);
    L.rect("side", 0.18, 0.28, 0.64, 0.18, tone(fat, -0.12));       // cargo pocket
    L.rect("side", 0.18, 0.28, 0.64, 0.035, strap);                 // cargo flap
    L.rect("front", 0.16, 0.45, 0.68, 0.20, "#1c1f24");             // knee-pad housing
    L.rect("front", 0.23, 0.49, 0.54, 0.12, "#2a2e35");             // hard knee-pad cap
    L.rect("front", 0, 0.92, 1, 0.08, strap);                       // boot blouse
    L.rect("side", 0, 0.92, 1, 0.08, strap);
    L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  }
  PAINT.swat = function (P, c) { return paintSwat(P, c, true); };
  // Prison riot responders use Gang City's complete SWAT garment and armor
  // silhouette, but the owner rejected uniform wordmarks. This is one painter
  // with that cosmetic layer gated off, not a forked tactical outfit.
  PAINT.swat_unmarked = function (P, c) { return paintSwat(P, c, false); };

  // ---- PRISON ESCAPE: one painted-clothing language for both games --------
  // The direct prison used flat orange/navy boxes long after Gang City uniforms
  // had gained seams, pockets, patches, layered jackets and tactical carriers.
  // These painters deliberately use this atlas rather than adding geometry in
  // entities/player|guards|npc: one shared texture per fit, identical draw-call
  // cost, and the same yoke/body-fit guarantees as every City outfit.
  // ============================================================
  //  WORK-WEAR KIT on the shaped body. The landmarks are TORSO_ROW's (top of
  //  file) plus two more, measured the same way off men and women of every
  //  physique, children 7-15 and elders (all agree within 0.04):
  //    · the armpit ~0.25-0.31 on the torso row (side seams start there, and
  //      a vest's armhole ends there);
  //    · a man's pec peaks at 0.45, a woman's bust at 0.49 and is flat again
  //      by ~0.38 above it — so a CHEST POCKET at 0.24-0.38 sits on the upper
  //      chest of both, never across a bust;
  //    · arm row: elbow 0.64, wrist crease 1. Leg row: 0-0.12 is inside the
  //      pelvis, knee 0.505, ankle (the shoe) 1.
  //  Every band that goes round a body is painted on front, back AND side
  //  (TORSO_ROW's hemBand): a stripe on one face is a sticker, not a stripe.
  // ============================================================
  const WORK_ROW = { pocket: 0.24, pocketH: 0.14, armpit: 0.30 };
  // retroreflective trim: an edge colour with a silver core (NFPA triple trim /
  // the ANSI vest tape), round the body
  function tape(R, y, h, edge, core) { hemBand(R, edge, y, h); hemBand(R, core, y + h * 0.3, h * 0.4); }
  // a flapped patch pocket: bag, flap, and the flap's shadow line
  function flapPocket(R, col, x, y, w, h, body) {
    R.rect(col, x, y, w, h, tone(body, -0.1));
    R.rect(col, x, y, w, h * 0.3, tone(body, -0.2));
    R.rect(col, x, y + h * 0.3, w, 0.012, tone(body, -0.4));
  }
  // a cuff / trouser hem at the bottom of a limb row, with its stitch line
  function limbHem(R, y, body) { hemBand(R, tone(body, -0.12), y, 1 - y); hemBand(R, tone(body, -0.34), y, 0.012); }
  // trousers on the pelvis (THE SEAT): fly, slash pockets, seat pockets, seams
  function trouserSeat(J, legs) {
    J.fill(hx(legs));
    J.rect("front", 0.49, 0, 0.02, 0.62, tone(legs, -0.3));                     // fly
    J.poly("front", [[0.04, 0.04], [0.1, 0.04], [0.22, 0.4], [0.16, 0.4]], tone(legs, -0.24));   // slash pockets
    J.poly("front", [[0.96, 0.04], [0.9, 0.04], [0.78, 0.4], [0.84, 0.4]], tone(legs, -0.24));
    J.rect("back", 0.12, 0.1, 0.28, 0.34, tone(legs, -0.1)); J.rect("back", 0.6, 0.1, 0.28, 0.34, tone(legs, -0.1));
    J.rect("back", 0.49, 0, 0.02, 1, tone(legs, -0.22));                        // centre-back seam
    J.rect("side", 0.48, 0, 0.04, 1, tone(legs, -0.22));
    hemBand(J, tone(legs, -0.16), 0, 0.04);                                       // waistband
  }

  /* THE ONE-PIECE. A jumpsuit/coverall is one garment on four rows: the same
     cloth, one zip from the collarbone notch through the waist to the fork of
     the seat, chest pockets on the upper chest, an elastic waist at the real
     waist, seat pockets on the SEAT (the pelvis — they used to be painted on
     the small of the back), sleeves hemmed at the wrist crease, legs hemmed at
     the ankle. o.under: the tee in the open neck. o.panel: a racing suit's
     side panel colour, run shoulder to ankle. o.legStripe: a trustee's leg
     stripe, waistband to hem. */
  function jumpsuit(P, body, o) {
    o = o || {};
    const T = P.T, J = P.J, A = P.A, L = P.L, bc = hx(body);
    const seam = tone(body, -0.32), stitch = tone(body, -0.16);
    T.fill(bc);
    const zipTop = o.under != null ? 0.15 : 0.07;
    if (o.under != null) T.poly("front", [[0.40, 0], [0.60, 0], [0.5, zipTop]], hx(o.under));
    T.rect("front", 0.488, zipTop, 0.024, 1 - zipTop, seam);
    flapPocket(T, "front", 0.12, WORK_ROW.pocket, 0.24, WORK_ROW.pocketH, body);
    flapPocket(T, "front", 0.64, WORK_ROW.pocket, 0.24, WORK_ROW.pocketH, body);
    T.rect("back", 0, 0.19, 1, 0.012, stitch);                                  // back yoke seam
    T.rect("side", 0.48, WORK_ROW.armpit, 0.04, 1 - WORK_ROW.armpit, stitch);   // side seams
    const wy = TORSO_ROW.waist;                                                  // the elastic waist
    hemBand(T, tone(body, -0.08), wy - 0.02, 0.04);
    hemBand(T, seam, wy - 0.02, 0.01);
    hemBand(T, seam, wy + 0.01, 0.01);
    if (o.panel != null) T.rect("side", 0.22, WORK_ROW.armpit, 0.56, 1 - WORK_ROW.armpit, hx(o.panel));
    T.shade();
    J.fill(bc);
    J.rect("front", 0.488, 0, 0.024, 0.74, seam);                               // the zip runs to the fork
    J.poly("front", [[0.05, 0.03], [0.11, 0.03], [0.23, 0.42], [0.17, 0.42]], seam);    // slash hip pockets
    J.poly("front", [[0.95, 0.03], [0.89, 0.03], [0.77, 0.42], [0.83, 0.42]], seam);
    flapPocket(J, "back", 0.12, 0.1, 0.28, 0.36, body);                          // seat pockets
    flapPocket(J, "back", 0.6, 0.1, 0.28, 0.36, body);
    J.rect("back", 0.49, 0, 0.02, 1, stitch);
    J.rect("side", 0.48, 0, 0.04, 1, stitch);
    if (o.panel != null) J.rect("side", 0.22, 0, 0.56, 1, hx(o.panel));
    if (o.legStripe != null) J.rect("side", 0.36, 0, 0.28, 1, hx(o.legStripe));
    J.shade();
    A.fill(bc);
    hemBand(A, stitch, 0.03, 0.012);                                             // the set-in sleeve seam
    if (o.panel != null) A.rect("side", 0.3, 0, 0.4, 0.92, hx(o.panel));
    limbHem(A, 0.92, body);
    A.shade();
    L.fill(bc);
    L.rect("side", 0.48, 0, 0.04, 1, stitch);                                    // outside seam
    if (o.panel != null) L.rect("side", 0.22, 0, 0.56, 0.93, hx(o.panel));
    if (o.legStripe != null) L.rect("side", 0.36, 0, 0.28, 0.93, hx(o.legStripe));
    limbHem(L, 0.93, body);
    L.shade();
    return { torso: 1, arms: 1, legs: 1, seat: { hex: body } };
  }

  // the issue orange coverall — every inmate, and the player, wears this
  PAINT.inmate = function (P, c) {
    return jumpsuit(P, (c && c.torso != null) ? c.torso : 0xf27a1f, { under: 0xe8e2d4 });
  };
  PAINT.inmate_cap = PAINT.inmate;

  // Shared ribbed tank / A-shirt ("wife beater") painter. Uses fp: 2 (body-width
  // projection on both front and back) so the straps run straight over the
  // shoulders instead of pinching into a halter top on the trapezius rings.
  // Fabric + ribbing + shade() are painted FIRST; bare-skin neck/armhole cutouts
  // are painted LAST in exact unmodified hx(skin) so skin matches the bare arms
  // and neck with zero rib bleed or shade mismatch.
  function paintRibbedTank(T, white, skin, yBot) {
    const wc = hx(white), sk = hx(skin);
    const rib = tone(white, -0.075), ribHi = tone(white, 0.045);
    const trim = tone(white, -0.15), fold = tone(white, -0.10);
    const yb = yBot != null ? yBot : 1.0;

    // 1. White ribbed cotton ground
    T.fill(wc);
    // Fine vertical 2x2 knit ribbing on fabric only
    for (const col of ["front", "back", "side"]) {
      for (let x = 0.04; x < 0.98; x += 0.055) {
        T.rect(col, x, 0, 0.016, yb, rib);
        T.rect(col, x + 0.022, 0, 0.012, yb, ribHi);
      }
    }
    // Subtle natural side/contour shading on the fabric
    T.rect("front", 0, 0.30, 0.08, yb - 0.30, fold);
    T.rect("front", 0.92, 0.30, 0.08, yb - 0.30, fold);
    T.rect("back", 0, 0.30, 0.08, yb - 0.30, fold);
    T.rect("back", 0.92, 0.30, 0.08, yb - 0.30, fold);
    T.shade();

    // 2. Smooth U-neck & curved athletic armhole curves (with 2px ribbed binding trim)
    // Straps sit cleanly on the shoulders (|x|/xr in [0.46..0.72]) with a clear
    // bare-skin margin around the neck base and deep open armholes.
    const frontNeck = [
      [0.27, 0], [0.73, 0],
      [0.71, 0.07], [0.67, 0.14], [0.62, 0.20], [0.56, 0.235],
      [0.50, 0.245],
      [0.44, 0.235], [0.38, 0.20], [0.33, 0.14], [0.29, 0.07],
    ];
    const backNeck = [
      [0.27, 0], [0.73, 0],
      [0.71, 0.06], [0.66, 0.12], [0.58, 0.16],
      [0.50, 0.175],
      [0.42, 0.16], [0.34, 0.12], [0.29, 0.06],
    ];
    const frontArmL = [[0, 0], [0.14, 0], [0.14, 0.09], [0.11, 0.18], [0.06, 0.26], [0, 0.31]];
    const frontArmR = frontArmL.map((p) => [1 - p[0], p[1]]);
    const backArmL  = [[0, 0], [0.14, 0], [0.16, 0.10], [0.14, 0.20], [0.07, 0.28], [0, 0.33]];
    const backArmR  = backArmL.map((p) => [1 - p[0], p[1]]);

    // Expand polygons slightly outward for the stitched ribbed binding trim
    const padNeck = (pts, dx, dy) => pts.map((p) => [
      p[0] < 0.5 ? Math.max(0, p[0] - dx) : (p[0] > 0.5 ? Math.min(1, p[0] + dx) : p[0]),
      p[1] > 0 ? p[1] + dy : 0,
    ]);
    const padArm = (pts, sign, dx, dy) => pts.map((p) => [
      p[0] === 0 || p[0] === 1 ? p[0] : Math.max(0, Math.min(1, p[0] + sign * dx)),
      p[1] > 0 ? p[1] + dy : 0,
    ]);

    // Draw ribbed binding trim first
    T.poly("front", padNeck(frontNeck, 0.022, 0.022), trim);
    T.poly("back",  padNeck(backNeck,  0.022, 0.020), trim);
    T.poly("front", padArm(frontArmL, +1, 0.020, 0.020), trim);
    T.poly("front", padArm(frontArmR, -1, 0.020, 0.020), trim);
    T.poly("back",  padArm(backArmL,  +1, 0.020, 0.020), trim);
    T.poly("back",  padArm(backArmR,  -1, 0.020, 0.020), trim);
    // Side column (fp===2 maps u = |x|/xr): keep [0.46..0.72] white ribbed fabric
    // over the top of the trapezius so the straps bridge seamlessly from front to back,
    // with bare skin inboard around the neck [0..0.46] and outboard in the armhole [0.72..1].
    T.rect("side", 0, 0, 0.50, 0.24, trim);
    T.rect("side", 0.68, 0, 0.32, 0.35, trim);

    // 3. Bare skin cutouts in exact unmodified wearer skin tone
    T.rect("cap", 0, 0, 1, 1, sk);
    T.poly("front", frontNeck, sk);
    T.poly("back",  backNeck,  sk);
    T.poly("front", frontArmL, sk);
    T.poly("front", frontArmR, sk);
    T.poly("back",  backArmL,  sk);
    T.poly("back",  backArmR,  sk);
    T.rect("side", 0, 0, 0.46, 0.22, sk);
    T.rect("side", 0.72, 0, 0.28, 0.32, sk);
  }

  // THE JUMPSUIT TIED AT THE WAIST. The way half a real yard wears the issue
  // coverall: top peeled off, sleeves knotted round the waist, a ribbed tank
  // under it — and BARE ARMS, which is the only place arm ink is ever seen.
  // Skin-keyed (arms, neck scoop and armholes are the wearer's tone) and
  // ink-keyed (entities/heritage.js paints the sleeve set into the same row).
  // Below the knot it IS the coverall (jumpsuit): same seat, same legs.
  PAINT.inmate_tank = function (P, c) {
    const orange = (c && c.legs != null) ? c.legs : 0xf27a1f;
    const white = 0xeae8e1, skin = (c && c.skin != null) ? c.skin : 0xcf9a72;
    const parts = jumpsuit(P, orange, {});
    const oc = hx(orange), seam = tone(orange, -0.26), hi = tone(orange, 0.10), fold = tone(orange, -0.14);
    const sk = hx(skin);
    const T = P.T, A = P.A;
    paintRibbedTank(T, white, skin, 0.72);
    // the peeled-down coverall top gathered cleanly around the waist
    hemBand(T, oc, 0.72, 0.28);
    hemBand(T, seam, 0.72, 0.012);
    hemBand(T, hi, 0.74, 0.025);
    hemBand(T, fold, 0.79, 0.015);
    // soft knotted sleeves at front-centre
    T.poly("front", [[0.38, 0.72], [0.62, 0.72], [0.59, 0.83], [0.41, 0.83]], hi);
    T.poly("front", [[0.43, 0.73], [0.57, 0.73], [0.55, 0.81], [0.45, 0.81]], oc);
    T.rect("front", 0.492, 0.72, 0.016, 0.10, seam);
    A.fill(sk);
    A.shade();
    delete parts.arms;
    return Object.assign(parts, { yoke: skin, sleeves: "none", fp: 2, bareNeck: 1 });
  };

  // the infirmary orderly: a white pull-over scrub tunic over the issue orange
  // trousers, a red cross over the heart, sleeves to the wrist
  PAINT.inmate_orderly = function (P, c) {
    const top = (c && c.torso != null) ? c.torso : 0xe7edf0;
    const orange = (c && c.legs != null) ? c.legs : 0xe76518;
    const T = P.T, J = P.J, A = P.A, L = P.L, tc = hx(top);
    T.fill(tc);
    T.poly("front", [[0.35, 0], [0.50, 0.22], [0.65, 0]], tone(top, -0.2));         // V neck
    T.poly("front", [[0.38, 0], [0.50, 0.17], [0.62, 0]], tone(top, -0.06));
    T.rect("front", 0.18, 0.26, 0.12, 0.035, "#b73535");                         // red cross, left chest
    T.rect("front", 0.2225, 0.22, 0.035, 0.115, "#b73535");
    flapPocket(T, "front", 0.12, 0.56, 0.24, 0.16, top);                         // tunic hip pockets
    flapPocket(T, "front", 0.64, 0.56, 0.24, 0.16, top);
    T.rect("side", 0.48, WORK_ROW.armpit, 0.04, 1 - WORK_ROW.armpit, tone(top, -0.12));
    T.shade();
    A.fill(tc); hemBand(A, tone(top, -0.12), 0.03, 0.012); limbHem(A, 0.92, top); A.shade();
    trouserSeat(J, orange); J.shade();
    L.fill(hx(orange));
    L.rect("side", 0.48, 0, 0.04, 1, tone(orange, -0.22));
    limbHem(L, 0.93, orange);
    L.shade();
    return { torso: 1, arms: 1, legs: 1, seat: { hex: orange } };
  };

  // the chapel trustee: the same one-piece in grey, a white shirt collar in the
  // neck, and the orange trustee stripe down the outside of each leg
  PAINT.inmate_chapel = function (P, c) {
    return jumpsuit(P, (c && c.torso != null) ? c.torso : 0x505c6b, { under: 0xeee8dc, legStripe: 0xe77724 });
  };

  // prison officers: slate uniform shirt worn open over a black undershirt,
  // a light stripe and a cargo pocket on the trousers (entities/dutykit.js:
  // gold shield, radio, keys, a taser — no firearm inside the walls)
  PAINT.corrections = function (P, c) {
    const uni = (c && c.torso != null) ? c.torso : 0x34475d;
    const legs = (c && c.legs != null) ? c.legs : 0x202936;
    return dutyShirt(P, {
      shirt: uni, legs: legs, open: 0x15171b, stripe: [0.1, tone(uni, 0.22)], cargo: 1,
      patch: [tone(uni, -0.3), "#c9a94a", "#8ea596"], tape: "#c4cad3",
    });
  };

  PAINT.warden = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x222b3d;
    const legs = (c && c.legs != null) ? c.legs : 0x171c28;
    const gold = "#d8b44b", shirt = "#e8e3d8", tie = 0x6c2430;
    const T = P.T, J = P.J, A = P.A, L = P.L;
    T.fill(shirt);
    paintTie(T, tie, 0, 0);
    T.rect("front", 0, 0.84, 1, 0.16, "#111419");
    T.shade();
    J.fill(hx(body));
    J.clear("cap", 0, 0, 1, 1);
    J.clearPoly("front", [[0.47, 0], [0.53, 0], [0.59, 1], [0.41, 1]]);
    J.rect("front", 0.10, 0.27, 0.27, 0.14, tone(body, -0.13));
    J.rect("front", 0.63, 0.27, 0.27, 0.14, tone(body, -0.13));
    // (the badge is the rig's own fitted metal shield — character.js c.badge —
    // not a second one painted beside it)
    J.rect("front", 0.60, 0.12, 0.29, 0.055, gold);
    J.rect("front", 0.06, 0.02, 0.30, 0.055, gold);                 // rank bars
    J.rect("front", 0.64, 0.02, 0.30, 0.055, gold);
    J.shade();
    A.fill(hx(body));
    A.rect("front", 0.03, 0.03, 0.94, 0.13, gold);                  // dress epaulettes
    A.rect("side", 0.03, 0.03, 0.94, 0.13, gold);
    A.rect("front", 0, 0.90, 1, 0.08, gold);                       // cuff braid
    A.shade();
    L.fill(hx(legs)); L.rect("side", 0.44, 0, 0.12, 1, gold); L.shade();
    const parts = { torso: 1, arms: 1, legs: 1, jacket: 1 };
    if (neckV2()) parts.neck = { tie: tie, w: 0.08 };
    return parts;
  };

  PAINT.gang = function (P, c) {
    const hue = (c && c.torso != null) ? c.torso : 0xb079ea;
    const acc = (c && c.collar != null) ? c.collar : 0x141820;
    const T = P.T, A = P.A, L = P.L, hc = hx(hue), ac = hx(acc);
    T.fill(hc);
    // a single bandana SASH worn across the chest (the crew read) — one clean
    // diagonal band of the accent color, not a full hoop + polka dots + a
    // floating diamond. Reads instantly as "flying colors", looks intentional.
    // ONE BAND, LEFT SHOULDER TO RIGHT HIP AND BACK UP: the back used to carry
    // a level hoop at 0.18 and the flank another at 0.2, so the sash that left
    // the front at the right hip (0.46-0.62) met neither. The back column's u
    // runs +x -> -x, so the back is the front MIRRORED in u: it picks the band
    // up at the right hip and climbs to the left shoulder, and the flank
    // carries it level at the hip where the two meet.
    // (warlord/outfits.js's geometric sash over armour copies this angle.)
    T.poly("front", [[0, 0.18], [0.18, 0.1], [1, 0.46], [1, 0.58], [0.82, 0.62], [0, 0.3]], ac);
    T.poly("back", [[1, 0.18], [0.82, 0.1], [0, 0.46], [0, 0.58], [0.18, 0.62], [1, 0.3]], ac);
    T.rect("side", 0, 0.46, 1, 0.12, ac);
    T.rect("front", 0.49, 0.11, 0.02, 0.12, tone(hue, -0.15));      // collar placket, below the collar band
    hemBand(T, tone(hue, -0.4));                                    // waistband, above the tuck
    T.shade();
    // the crew ARMBAND, all the way round the upper arm (it had no back)
    A.fill(hc); for (const col of ["front", "back", "side"]) A.rect(col, 0, 0.3, 1, 0.09, ac); A.shade();
    L.fill(hx((c && c.legs != null) ? c.legs : 0x23262c));
    L.rect("side", 0.38, 0, 0.24, 1, ac);
    L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  /* THE VEST OVER A SHIRT. A safety vest is a second garment: the shirt is the
     base layer (sleeves, collar, the armholes and the neck V), and the vest is
     painted OVER it with its own edges — cut away round the arm to the armpit,
     open in a V to where its zip starts, hemmed at the belt line so a sliver
     of shirt shows before the trousers. ANSI Class 2 tape: two bands round the
     body under the chest and two braces over the shoulders that meet the upper
     band, front and back (o.backX: crossed on the back, the airside pattern).
     o.tape null = a plain blaze vest (hunter). o.under(R): a patterned shirt
     (camo) instead of a solid one. Collar = the shirt's (parts.yoke). */
  function workVest(P, o) {
    const T = P.T, A = P.A, L = P.L, vc = hx(o.vest), sc = hx(o.shirt);
    const hem = TORSO_ROW.waist + 0.02, edge = tone(o.vest, -0.22);
    if (o.under) o.under(T); else T.fill(sc);
    // the vest panels, cut round the arms (to the armpit) and open at the neck
    const ap = WORK_ROW.armpit;
    T.poly("front", [[0.12, 0], [0.3, 0], [0.5, 0.34], [0.7, 0], [0.88, 0], [0.93, 0.18], [1, ap], [1, hem], [0, hem], [0, ap], [0.07, 0.18]], vc);
    T.poly("back", [[0.12, 0], [0.34, 0], [0.5, 0.06], [0.66, 0], [0.88, 0], [0.93, 0.18], [1, ap], [1, hem], [0, hem], [0, ap], [0.07, 0.18]], vc);
    T.rect("side", 0, ap, 1, hem - ap, vc);
    T.poly("front", [[0.3, 0], [0.34, 0], [0.5, 0.3], [0.5, 0.34]], edge);        // the vest's bound neck edge
    T.poly("front", [[0.7, 0], [0.66, 0], [0.5, 0.3], [0.5, 0.34]], edge);
    T.rect("front", 0.49, 0.34, 0.02, hem - 0.34, tone(o.vest, -0.32));          // zip
    T.rect("front", 0, hem - 0.018, 1, 0.018, edge); T.rect("back", 0, hem - 0.018, 1, 0.018, edge);
    T.rect("side", 0, hem - 0.018, 1, 0.018, edge);
    if (o.tape) {
      const t1 = 0.52, t2 = 0.66, th = 0.07;
      // braces first so the bands lie over their feet
      for (const x of [0.15, 0.74]) T.rect("front", x, 0, 0.11, t1, o.tape);
      if (o.backX) {
        T.poly("back", [[0.12, 0], [0.26, 0], [0.9, t1], [0.76, t1]], o.tape);
        T.poly("back", [[0.88, 0], [0.74, 0], [0.1, t1], [0.24, t1]], o.tape);
      } else for (const x of [0.15, 0.74]) T.rect("back", x, 0, 0.11, t1, o.tape);
      for (const col of ["front", "back"]) for (const x of [0.185, 0.775]) if (col === "front" || !o.backX) T.rect(col, x, 0, 0.035, t1, o.core);
      for (const y of [t1, t2]) {
        for (const col of ["front", "back"]) { T.rect(col, 0, y, 1, th, o.tape); T.rect(col, 0, y + th * 0.3, 1, th * 0.4, o.core); }
        T.rect("side", 0, y, 1, th, o.tape); T.rect("side", 0, y + th * 0.3, 1, th * 0.4, o.core);
      }
      T.rect("front", 0.49, 0.34, 0.02, hem - 0.34, tone(o.vest, -0.32));        // the zip runs through the tape
    }
    T.shade();
    if (o.under) o.under(A); else A.fill(sc);
    hemBand(A, tone(o.shirt, -0.16), 0.03, 0.012);
    limbHem(A, 0.92, o.shirt);
    A.shade();
    L.fill(hx(o.legs));
    L.rect("side", 0.46, 0, 0.08, 1, tone(o.legs, -0.2));                        // outseam
    if (o.knee) L.rect("front", 0.16, 0.44, 0.68, 0.13, tone(o.legs, -0.12));   // work-jean knee
    limbHem(L, 0.94, o.legs);
    L.shade();
    return { torso: 1, arms: 1, legs: 1, yoke: o.shirt };
  }
  const TAPE = "#c9ced0", TAPE_CORE = "#eef1ee";

  // Dock hi-vis: an amber vest over a drab long-sleeve work shirt and jeans.
  // (It used to paint its vest BLACK: buildSet read the vest colour out of a
  // "hivis|<torso>" key that keyOf never made, so the colour was always 0.)
  PAINT.hivis = function (P, c) {
    const vest = (c && c.torso != null) ? c.torso : 0xffb43a;
    const shirt = (c && c.arms != null && c.arms !== vest) ? c.arms : 0x5d6052;
    return workVest(P, { vest, shirt, legs: (c && c.legs != null) ? c.legs : 0x2f4f8a, tape: TAPE, core: TAPE_CORE });
  };

  // Construction: site orange over a navy work shirt, work denim, the tape
  // silver read off the record's collar.
  PAINT.construction = function (P, c) {
    const vest = (c && c.torso != null) ? c.torso : 0xff5f08;
    const shirt = (c && c.arms != null) ? c.arms : 0x1d3352;
    const silver = (c && c.collar != null) ? hx(c.collar) : TAPE;
    return workVest(P, { vest, shirt, legs: (c && c.legs != null) ? c.legs : 0x2e4a6b, tape: silver, core: TAPE_CORE, knee: true });
  };

  /* A BIB APRON is worn over the shirt AND the lap: neck strap, a bib on the
     chest, ties round the real waist knotted at the back, and the skirt with
     its pouch pocket over the front of the pelvis (THE SEAT) — not a pocket on
     the belly and a tie line across the ribs. */
  function bibApron(T, J, apron, top) {
    const apc = hx(apron), lo = tone(apron, -0.16);
    T.rect("front", 0.3, 0, 0.07, top, apc); T.rect("front", 0.63, 0, 0.07, top, apc);   // neck strap
    T.rect("front", 0.2, top, 0.6, 1 - top, apc);
    T.rect("front", 0.2, top, 0.6, 0.012, lo);
    hemBand(T, apc, TORSO_ROW.waist - 0.01, 0.022);                              // the ties round the waist
    T.rect("back", 0.42, TORSO_ROW.waist - 0.025, 0.16, 0.05, lo);                // knotted at the back
    J.rect("front", 0.16, 0, 0.68, 1, apc);                                        // the skirt over the lap
    J.rect("front", 0.28, 0.18, 0.44, 0.34, tone(apron, -0.08));                  // pouch pocket
    J.rect("front", 0.28, 0.18, 0.44, 0.03, lo);
    J.rect("front", 0.495, 0.18, 0.01, 0.34, lo);
  }
  PAINT.vendor = function (P, c) {
    const shirt = (c && c.torso != null) ? c.torso : 0xc8553a, apron = (c && c.collar != null) ? c.collar : 0xf0ead8;
    const legs = (c && c.legs != null) ? c.legs : 0x2e3138;
    const T = P.T, J = P.J, A = P.A;
    T.fill(hx(shirt));
    T.poly("front", [[0.38, 0], [0.62, 0], [0.5, 0.12]], tone(shirt, -0.2));      // open collar
    trouserSeat(J, legs);
    bibApron(T, J, apron, 0.18);
    T.shade(); J.shade();
    A.fill(hx(shirt));
    hemBand(A, tone(shirt, -0.16), 0.03, 0.012);
    limbHem(A, 0.92, shirt);
    A.shade();
    return { torso: 1, arms: 1, seat: 1 };
  };

  // ---- HOSPITAL: teal scrubs (nurse) — the simple V-neck top + drawstring -
  // a scrub top is SHORT-SLEEVED: the arms stay flat (`sleeves: "short"`,
  // applyClothes hangs the rig's own teal sleeve and the wearer's skin below)
  PAINT.scrubs = function (P, c) {
    const teal = (c && c.torso != null) ? c.torso : 0x3d8a86, tc = hx(teal), lo = tone(teal, -0.28);
    const T = P.T, L = P.L;
    T.fill(tc);
    T.poly("front", [[0.34, 0], [0.5, 0.24], [0.66, 0]], lo);                   // V-neck with its binding
    T.poly("front", [[0.38, 0], [0.5, 0.19], [0.62, 0]], tone(teal, -0.12));
    T.rect("front", 0.64, 0.26, 0.18, 0.12, tone(teal, -0.1));                  // left chest pocket
    T.rect("front", 0.64, 0.26, 0.18, 0.015, lo);
    T.rect("front", 0.7, 0.26, 0.012, 0.12, lo);                               //   pen slot
    T.rect("front", 0.12, 0.58, 0.22, 0.15, tone(teal, -0.1)); T.rect("front", 0.12, 0.58, 0.22, 0.015, lo);   // hip pockets
    T.rect("front", 0.66, 0.58, 0.22, 0.15, tone(teal, -0.1)); T.rect("front", 0.66, 0.58, 0.22, 0.015, lo);
    T.rect("side", 0.48, WORK_ROW.armpit, 0.04, 1 - WORK_ROW.armpit, tone(teal, -0.14));
    T.shade();
    L.fill(hx((c && c.legs != null) ? c.legs : teal));
    L.rect("side", 0.48, 0, 0.04, 1, tone(teal, -0.18));
    L.rect("side", 0.26, 0.22, 0.48, 0.16, tone(teal, -0.1));                  // cargo pocket
    limbHem(L, 0.94, (c && c.legs != null) ? c.legs : teal);
    L.shade();
    return { torso: 1, legs: 1, sleeves: "short" };
  };

  // ---- HOSPITAL: doctor — open WHITE COAT over teal scrub front + steth ----
  // (websearch: white coat has lapels + a chest pocket, worn over teal scrubs,
  // stethoscope draped round the neck). The coat is the jacket SHELL; the
  // torso beneath is the scrub top the open front reveals.
  PAINT.doctor = function (P, c) {
    const coat = "#eef0f0", coatLow = "#d7dadb", scrub = (c && c.collar != null) ? c.collar : 0x3f8f8b;
    const T = P.T, J = P.J, A = P.A, L = P.L, sc = hx(scrub);
    // torso = the scrub top showing through the open coat
    T.fill(sc);
    T.poly("front", [[0.36, 0], [0.5, 0.2], [0.64, 0]], tone(scrub, -0.28));   // scrub V-neck
    T.shade();
    // the WHITE COAT shell — open front, lapels, breast pocket, two hip pockets
    J.fill(coat);
    J.clear("cap", 0, 0, 1, 1);
    J.clearPoly("front", [[0.5 - 0.05, 0], [0.5 + 0.05, 0], [0.5 + 0.18, 1], [0.5 - 0.18, 1]]); // open front
    J.poly("front", [[0.5 - 0.05 - 0.12, 0], [0.5 - 0.05, 0], [0.5 - 0.17, 0.4], [0.5 - 0.05 - 0.16, 0.34]], coatLow); // lapels
    J.poly("front", [[0.5 + 0.05, 0], [0.5 + 0.05 + 0.12, 0], [0.5 + 0.05 + 0.16, 0.34], [0.5 + 0.17, 0.4]], coatLow);
    J.rect("front", 0.14, 0.2, 0.16, 0.1, coatLow); J.rect("front", 0.14, 0.2, 0.16, 0.025, "#c4c8c9"); // breast pocket + lip
    J.rect("front", 0.1, 0.56, 0.22, 0.16, coatLow); J.rect("front", 0.68, 0.56, 0.22, 0.16, coatLow);  // hip pockets
    // THE STETHOSCOPE lies OVER the coat, round the collar and down both
    // lapels (it used to be painted on the scrub top, where the closed coat
    // front covered all but its two cut-off ends)
    J.poly("front", [[0.33, 0], [0.36, 0], [0.33, 0.36], [0.30, 0.36]], "#1c2024");
    J.poly("front", [[0.64, 0], [0.67, 0], [0.71, 0.30], [0.68, 0.30]], "#1c2024");
    J.dot("front", 0.695, 0.33, 0.035, "#9aa0a6");                               // chest piece
    J.rect("back", 0.2, 0, 0.6, 0.03, "#1c2024");                                // round the back of the collar
    J.shade();
    A.fill(coat); limbHem(A, 0.9, 0xeef0f0); A.shade();                          // coat cuff
    const slacks = (c && c.legs != null) ? c.legs : 0x39414f;
    L.fill(hx(slacks)); L.rect("front", 0.49, 0, 0.02, 0.9, tone(slacks, -0.14));  // pressed crease
    limbHem(L, 0.95, slacks);
    L.shade();
    return { torso: 1, arms: 1, legs: 1, jacket: 1 };
  };

  // ---- EMS: the navy paramedic duty jacket ----------------------------------
  // Two lime/silver/lime bands round the body (chest, under the pockets, and
  // at the hem), one round each upper arm and forearm, a band round each shin
  // on the cargo trousers; the Star of Life on the OUTSIDE of each sleeve at
  // the shoulder, where the patch really goes (it used to be a pentagon on
  // the chest). No invented name tape.
  PAINT.ems = function (P, c) {
    const navy = (c && c.torso != null) ? c.torso : 0x24304a, nc = hx(navy);
    const legs = (c && c.legs != null) ? c.legs : navy;
    const lime = "#d7e24a", silver = "#cfd5d9";
    const T = P.T, A = P.A, L = P.L;
    T.fill(nc);
    T.rect("front", 0.488, 0.07, 0.024, 0.93, tone(navy, -0.34));             // zip
    flapPocket(T, "front", 0.12, WORK_ROW.pocket, 0.24, 0.13, navy);
    flapPocket(T, "front", 0.64, WORK_ROW.pocket, 0.24, 0.13, navy);
    tape(T, 0.42, 0.065, lime, silver);
    tape(T, 0.68, 0.065, lime, silver);
    T.rect("side", 0.48, WORK_ROW.armpit, 0.04, 0.12, tone(navy, -0.16));
    T.shade();
    A.fill(nc);
    // the Star of Life: six blue arms on a white ground, outside of the sleeve
    const cx = 0.5, cy = 0.14, r = 0.3;
    A.dot("side", cx, cy, r * 1.15, "#e9eef2");
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI / 3, dx = Math.sin(a) * r, dy = Math.cos(a) * r * 0.14, wx = Math.cos(a) * 0.1, wy = -Math.sin(a) * 0.1 * 0.14;
      A.poly("side", [[cx - dx - wx, cy - dy - wy], [cx - dx + wx, cy - dy + wy], [cx + dx + wx, cy + dy + wy], [cx + dx - wx, cy + dy - wy]], "#2a62b0");
    }
    tape(A, 0.40, 0.06, lime, silver);
    tape(A, 0.80, 0.06, lime, silver);
    limbHem(A, 0.94, navy);
    A.shade();
    L.fill(hx(legs));
    L.rect("side", 0.48, 0, 0.04, 1, tone(legs, -0.2));
    flapPocket(L, "side", 0.18, 0.24, 0.64, 0.2, legs);                         // cargo pocket
    tape(L, 0.8, 0.05, lime, silver);
    limbHem(L, 0.94, legs);
    L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // ---- FIREFIGHTER: tan turnout, NFPA 1971 trim ------------------------------
  // Lime/silver/lime triple trim: one band round the coat at the chest (under
  // the arms), one round the hem, one round each sleeve between elbow and
  // wrist, one round each trouser leg between knee and ankle. Storm flap down
  // the front with its hook-and-dee closures, bellows pockets under the chest
  // band, black leather knee reinforcement, knit wristlets at the cuff. The
  // collar is the coat's own tan (the yoke atlas stands it round the neck).
  PAINT.firefighter = function (P, c) {
    const tan = (c && c.torso != null) ? c.torso : 0xb09a6e, tc = hx(tan);
    const legs = (c && c.legs != null) ? c.legs : tan;
    const lime = "#e5e54a", silver = "#cfd3cf";
    const T = P.T, A = P.A, L = P.L;
    T.fill(tc);
    T.rect("front", 0.44, 0.07, 0.12, 0.93, tone(tan, -0.14));                  // storm flap
    T.rect("front", 0.44, 0.07, 0.012, 0.93, tone(tan, -0.36));
    for (let y = 0.16; y < 0.8; y += 0.13) T.rect("front", 0.40, y, 0.05, 0.022, "#2b2620");   // hook-and-dee
    tape(T, 0.36, 0.075, lime, silver);                                         // chest band
    tape(T, 0.72, 0.075, lime, silver);                                         // hem band
    flapPocket(T, "front", 0.08, 0.47, 0.26, 0.2, tan);                          // bellows pockets
    flapPocket(T, "front", 0.66, 0.47, 0.26, 0.2, tan);
    T.shade();
    A.fill(tc);
    tape(A, 0.76, 0.08, lime, silver);                                          // sleeve band
    hemBand(A, "#2b2620", 0.95, 0.05);                                          // knit wristlet
    A.shade();
    L.fill(hx(legs));
    L.rect("front", 0.14, 0.42, 0.72, 0.17, "#2b2620");                         // leather knee
    L.rect("side", 0.48, 0, 0.04, 1, tone(legs, -0.2));
    flapPocket(L, "side", 0.14, 0.2, 0.72, 0.18, legs);                         // bellows thigh pocket
    tape(L, 0.78, 0.08, lime, silver);                                          // leg band
    limbHem(L, 0.94, legs);
    L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // ---- SOLDIER: digital UCP camo — mottled gray/tan/sage pixel blocks ------
  // (websearch: ~50% gray, 25% tan, 25% sage green, a pixelated/blocky mix).
  PAINT.soldier = function (P, c) {
    const base = (c && c.torso != null) ? c.torso : 0x4a5238, bc = hx(base);
    // a tiny deterministic blot field (no per-frame RNG; the canvas is built
    // once and cached) — gray/tan/sage chips scattered over the base.
    const CHIPS = ["#6f7264", "#8a8470", "#5b6347", "#9a9482", "#454b38"];
    function camo(R, n) {
      R.fill(bc);
      let seed = (base & 0xffff) ^ 0x9e37;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      for (const col of ["front", "back", "side", "cap"]) {
        for (let i = 0; i < n; i++) {
          const x = rnd(), y = rnd(), w = 0.08 + rnd() * 0.1, h = 0.05 + rnd() * 0.07;
          R.rect(col, x, y, w, h, CHIPS[(rnd() * CHIPS.length) | 0]);
        }
      }
      R.shade();
    }
    // the combat shirt: centre zip from the notch, two SLANTED chest pockets
    // on the upper chest (pocket-flap + edge in shade, not solid slabs, so the
    // camo still reads through), the sleeve pocket on the OUTSIDE of the upper
    // arm, elbow and knee patches where the joints bend, the cargo pocket on
    // the outside of the thigh, and the trousers bloused into the boots
    const T = P.T, A = P.A, L = P.L, sh = "rgba(0,0,0,0.22)", edge = "rgba(0,0,0,0.38)";
    camo(T, 22);
    T.rect("front", 0.49, 0.07, 0.02, 0.93, edge);
    for (const s of [-1, 1]) {
      const x0 = 0.5 + s * 0.08, x1 = 0.5 + s * 0.34;
      T.poly("front", [[x0, 0.25], [x1, 0.22], [x1, 0.36], [x0, 0.39]], sh);
      T.poly("front", [[x0, 0.25], [x1, 0.22], [x1, 0.24], [x0, 0.27]], edge);
    }
    camo(A, 8);
    A.rect("side", 0.14, 0.1, 0.72, 0.22, sh); A.rect("side", 0.14, 0.1, 0.72, 0.03, edge);   // sleeve pocket
    A.rect("back", 0.18, 0.56, 0.64, 0.16, sh);                                  // elbow patch
    hemBand(A, edge, 0.95, 0.05);
    camo(L, 12);
    L.rect("side", 0.16, 0.26, 0.68, 0.2, sh); L.rect("side", 0.16, 0.26, 0.68, 0.035, edge);  // cargo pocket
    L.rect("front", 0.18, 0.44, 0.64, 0.14, sh);                                 // knee patch
    hemBand(L, edge, 0.9, 0.012);                                                // bloused into the boot
    return { torso: 1, arms: 1, legs: 1 };
  };

  // ---- SECURITY: plain guard blacks, open collar, a silver-edged sleeve
  //      patch (entities/dutykit.js: silver shield, radio, torch, cuffs, no gun).
  //      The old gold chest bar stood in for a "SECURITY" wordmark nobody could
  //      read; the badge and the patch say guard without inventing text. ----
  PAINT.security = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x1c1f26;
    return dutyShirt(P, {
      shirt: body, legs: (c && c.legs != null) ? c.legs : 0x1c1f26, open: tone2(body, -0.35),
      patch: [tone(body, 0.1), "#9aa3ad", tone(body, 0.3)],
    });
  };

  // ---- OFFICE: a dress shirt + visible tie (no jacket — desk worker) -------
  PAINT.office = function (P, c) {
    const shirt = (c && c.torso != null) ? c.torso : 0x9ab4c8, tieHex = 0x223247;
    const T = P.T, A = P.A, sc = hx(shirt);
    // TAILORED (parts.fp): the collar and the knot's top on the collar band,
    // the rest of the knot and the tie on the shirt, in body units
    T.fill(sc);
    T.rect("front", fx(-0.012), 0.08, 0.024, TAILOR.tBelt - 0.08, tone(shirt, -0.12));   // button placket
    T.rect("front", fx(0.15), 0.27, 0.15, 0.13, tone(shirt, -0.05));           // the left chest pocket
    T.rect("front", fx(0.15), 0.27, 0.15, 0.012, tone(shirt, -0.2));
    paintTie(T, tieHex, TAILOR.tBelt - 0.025, 0);
    T.shade();
    A.fill(sc);
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.93, 1, 0.07, tone(shirt, -0.1));   // the buttoned cuff at the wrist
    A.shade();
    return { torso: 1, arms: 1, fp: 1, neck: { tie: tieHex, fp: 1 } };
  };

  // ---- SHERIFF: county khaki shirt open over a white undershirt, brown
  //      trousers with the wide dark stripe, a gold nameplate (entities/
  //      dutykit.js: the gold six-point star, a brown basketweave belt) ----
  PAINT.sheriff = function (P, c) {
    const khaki = (c && c.torso != null) ? c.torso : 0xb8a070;
    const legs = (c && c.legs != null) ? c.legs : 0x5a4632;
    return dutyShirt(P, {
      shirt: khaki, legs: legs, open: 0xe8e6df, stripe: [0.2, tone(legs, -0.35)],
      patch: [hx(0x5a4632), "#cfae52", "#cdb784"], tape: "#cfae52",
    });
  };

  // ---- DETECTIVE: plain clothes, jacket off at the desk — a pale dress shirt
  //      and tie, pressed trousers. The gold shield clipped on the belt and the
  //      pancake holster on the hip are entities/dutykit.js geometry (a jacket
  //      shell would bury the holster, and the holster is the point). ----
  PAINT.detective = function (P, c) {
    const shirt = (c && c.torso != null) ? c.torso : 0xc9d6e6, sc = hx(shirt);
    const tie = (c && c.tie != null) ? c.tie : 0x6b1f2a;
    const legs = (c && c.legs != null) ? c.legs : 0x3b3935;
    const T = P.T, A = P.A, L = P.L, seam = tone(shirt, -0.16);
    T.fill(sc);
    paintTie(T, tie, 0, 0);
    T.rect("front", 0.488, 0.7, 0.024, 0.25, tone(shirt, -0.1));
    T.dot("front", 0.5, 0.8, 0.01, seam);
    T.rect("back", 0, 0.12, 1, 0.012, seam);
    T.rect("side", 0.49, 0.1, 0.02, 0.9, tone(shirt, -0.08));
    T.shade();
    A.fill(sc);
    for (const col of ["front", "back", "side"]) { A.rect(col, 0, 0, 1, 0.03, seam); A.rect(col, 0, 0.9, 1, 0.07, tone(shirt, -0.06)); A.rect(col, 0, 0.9, 1, 0.01, seam); }
    A.shade();
    L.fill(hx(legs));
    L.rect("front", 0.494, 0, 0.012, 0.93, tone(legs, 0.14));
    L.rect("side", 0.492, 0, 0.016, 0.95, tone(legs, -0.18));
    for (const col of ["front", "back", "side"]) L.rect(col, 0, 0.94, 1, 0.06, tone(legs, -0.2));
    L.shade();
    const parts = { torso: 1, arms: 1, legs: 1 };
    if (neckV2()) parts.neck = { tie: tie, w: 0.065 };
    return parts;
  };

  /* ---- SLEEPING ROUGH -----------------------------------------------------------
     Everything he has is on him, none of it was bought together and all of it
     has been slept in. c.look says which man (city/outfits.js ROUGH deals them):
       coat    a heavy coat buttoned wrong over a jumper      (worn: wintercoat)
       parka   an open parka over a hoodie, taped where it tore
       bed     long underwear and a stretched cardigan, under a blanket
       layers  a jacket too small over a jumper too long
       liner   a track suit, the shins bagged and taped, under bin liners
     torso = the outer cloth, collar = what is under it, legs, tape / wrap.
     What hangs loose over this (skirts, blanket, sack) is
     entities/wornkit.js. */
  PAINT.homeless = function (P, c) {
    const look = (c && c.look) || "parka";
    const outer = (c && c.torso != null) ? c.torso : 0x4a4236, under = (c && c.collar != null) ? c.collar : 0x6b5a48, trou = (c && c.legs != null) ? c.legs : 0x3a3026;
    const T = P.T, J = P.J, A = P.A, L = P.L, oc = hx(outer), uc = hx(under), ALL = ["front", "back", "side"];
    let n = 17; for (let i = 0; i < look.length; i++) n = (n * 31 + look.charCodeAt(i)) >>> 0;
    const rnd = () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 8) / 16777216; };
    // dirt goes where a man lies, leans and wipes his hands: soft, one over another
    const stain = (R, col, x, y, r, dark) => { for (let i = 0; i < 5; i++) R.dot(col, x + (rnd() - 0.5) * r * 1.5, y + (rnd() - 0.5) * r * 1.2, r * (0.35 + 0.5 * rnd()), "rgba(" + (dark ? "16,13,10," : "44,33,20,") + (0.14 + 0.10 * rnd()).toFixed(2) + ")"); };
    // a tear: the hole, and what has come out of its edge
    const tear = (R, col, x, y, w, h, inside) => { R.poly(col, [[x, y], [x + w * 0.5, y - h * 0.35], [x + w, y + h * 0.1], [x + w * 0.62, y + h], [x + w * 0.2, y + h * 0.7]], inside); for (let i = 0; i < 4; i++) R.rect(col, x + w * (0.15 + 0.2 * i), y + h * (0.1 + 0.3 * rnd()), 0.012, h * 0.5, "rgba(205,195,175,0.45)"); };
    const sew = (R, col, x, y, w, h, hex) => { R.rect(col, x, y, w, h, hx(hex)); for (let i = 0; i < 6; i++) { R.rect(col, x + w * i / 6, y - 0.008, w * 0.07, 0.016, tone(hex, 0.45)); R.rect(col, x + w * i / 6, y + h - 0.008, w * 0.07, 0.016, tone(hex, 0.45)); } };
    const TAPE = "#8b9096", tape = (R, col, x, y, w, h) => { R.rect(col, x, y, w, h, TAPE); R.rect(col, x, y + h * 0.55, w, h * 0.14, "rgba(40,44,50,0.5)"); };
    // cloth wound round a wrist or a shin, y0 .. y1 of the row
    const wind = (R, y0, y1, hex, turns) => { const st = (y1 - y0) / turns; for (const col of ALL) for (let i = 0; i < turns; i++) { R.rect(col, 0, y0 + st * i, 1, st, tone(hex, (i & 1 ? -0.10 : 0.06) - 0.10 * rnd())); R.poly(col, [[0, y0 + st * (i + 0.80)], [1, y0 + st * (i + 0.55)], [1, y0 + st * (i + 0.72)], [0, y0 + st]], tone(hex, -0.50)); } for (const col of ALL) stain(R, col, 0.5, (y0 + y1) / 2, 0.3, true); };
    const WRAP = (c && c.wrap != null) ? c.wrap : 0x9a8f78;

    // ---- what is under the coat
    T.fill(uc);
    if (look === "suit") {                                            // a dress shirt nobody has washed, three buttons gone
      T.poly("front", [[0.44, 0], [0.56, 0], [0.5, 0.10]], tone(under, -0.35));
      T.rect("front", 0.488, 0.42, 0.024, 0.36, tone(under, -0.20)); for (let i = 0; i < 3; i++) T.dot("front", 0.5, 0.48 + i * 0.10, 0.011, "#efe9d8"); T.rect("back", 0, 0, 1, 0.78, oc); T.rect("side", 0, 0, 1, 0.78, oc); T.rect("front", 0, 0, 0.37, 0.78, oc); T.rect("front", 0.63, 0, 0.37, 0.78, oc); T.rect("front", 0, 0, 0.42, 0.11, oc); T.rect("front", 0.58, 0, 0.42, 0.11, oc); stain(T, "front", 0.46, 0.55, 0.20); stain(T, "front", 0.57, 0.36, 0.12, true); stain(T, "back", 0.5, 0.4, 0.4);
    } else if (look === "bed") {                                      // a vest that was white
      T.poly("front", [[0.30, 0], [0.70, 0], [0.62, 0.20], [0.50, 0.25], [0.38, 0.20]], tone(under, -0.42));
      T.rect("front", 0.488, 0.22, 0.024, 0.24, tone(under, -0.22)); for (let i = 0; i < 3; i++) T.dot("front", 0.5, 0.26 + i * 0.075, 0.013, tone(under, -0.5));
      stain(T, "front", 0.40, 0.42, 0.17); stain(T, "front", 0.60, 0.58, 0.15); stain(T, "back", 0.5, 0.4, 0.4);
    } else {
      for (let y = 0.04; y < 0.76; y += 0.036) T.rect("front", 0, y, 1, 0.012, tone(under, -0.13));          // (a knit)
      T.poly("front", [[0.34, 0], [0.66, 0], [0.5, 0.17]], tone(under, -0.45));
      if (look === "parka") { T.rect("front", 0.42, 0.13, 0.018, 0.26, "#b8b09c"); T.rect("front", 0.56, 0.13, 0.018, 0.17, "#b8b09c"); }   // (one drawstring has pulled through)
      stain(T, "front", 0.5, 0.45, 0.16, true); tear(T, "front", 0.40, 0.60, 0.12, 0.08, tone(under, -0.65));
    }
    hemBand(T, tone(under, -0.3));

    // ---- the coat
    const shell = look !== "bed" && look !== "liner" && look !== "suit";
    if (shell) {
      J.fill(oc); J.clear("cap", 0, 0, 1, 1);
      for (const col of ALL) for (let i = 0; i < 9; i++) J.rect(col, rnd(), 0.02 + rnd() * 0.7, 0.012, 0.2 + 0.2 * rnd(), i & 1 ? tone(outer, 0.08) : tone(outer, -0.14));   // (creases it was slept into)
      const w0 = look === "coat" ? 0.09 : look === "parka" ? 0.17 : 0.15, w1 = look === "coat" ? 0.012 : look === "parka" ? 0.24 : 0.20, yv = look === "coat" ? 0.34 : 1;
      J.clearPoly("front", [[0.5 - w0, 0], [0.5 + w0, 0], [0.5 + w1, yv], [0.5 - w1, yv]]);
      const lap = (sg) => [[0.5 + sg * w0, 0], [0.5 + sg * (w0 + 0.13), 0], [0.5 + sg * (w0 + 0.19), 0.17], [0.5 + sg * (w1 + (look === "coat" ? 0.05 : 0.04)), look === "coat" ? 0.36 : 0.50], [0.5 + sg * w1, look === "coat" ? 0.36 : 0.62]];
      if (look === "parka") for (const sg of [-1, 1]) J.poly("front", lap(sg), tone(outer, -0.30));      // (a coat has lapels of cloth: entities/wornkit.js)
      if (look === "coat") {
        // done up one button wrong, one hanging, two gone
        J.rect("front", 0.505, 0.36, 0.014, 0.64, tone(outer, -0.5)); J.rect("front", 0.519, 0.36, 0.010, 0.64, tone(outer, 0.14));
        for (const [x, y] of [[0.60, 0.44], [0.39, 0.52], [0.61, 0.74]]) { J.dot("front", x, y, 0.026, "#15120f"); J.dot("front", x - 0.006, y - 0.004, 0.012, "#5b5348"); }
        for (const [x, y] of [[0.60, 0.59], [0.39, 0.67]]) { J.rect("front", x - 0.01, y, 0.008, 0.03, "#b7ab92"); J.rect("front", x + 0.004, y, 0.006, 0.02, "#b7ab92"); }
        sew(J, "front", 0.13, 0.62, 0.17, 0.16, 0x5f4a2c); sew(J, "back", 0.56, 0.26, 0.28, 0.17, 0x44505c);
      } else if (look === "parka") {
        for (const sg of [-1, 1]) { const x = 0.5 + sg * 0.285; J.rect("front", x - 0.004, 0.30, 0.010, 0.70, "#9a9270"); }                       // (the zip, that does not)
        J.rect("front", 0.06, 0.60, 0.19, 0.20, tone(outer, -0.16)); J.rect("front", 0.06, 0.60, 0.19, 0.035, tone(outer, -0.4)); J.rect("front", 0.76, 0.60, 0.19, 0.20, tone(outer, -0.16));
        J.poly("front", [[0.76, 0.60], [0.95, 0.66], [0.93, 0.80], [0.80, 0.86]], tone(outer, -0.55));                                         // (a pocket torn down)
        tape(J, "front", 0.07, 0.33, 0.20, 0.055); 
        tear(J, "side", 0.2, 0.45, 0.5, 0.12, "#c9c2ae");                                                                                       // (the stuffing)
      } else {
        J.rect("front", 0.09, 0.30, 0.15, 0.016, tone(outer, -0.5)); sew(J, "front", 0.76, 0.44, 0.17, 0.15, 0x6a3a2a); tear(J, "back", 0.36, 0.20, 0.30, 0.22, tone(under, -0.35));
      }
      // (from the waist down it is wornkit's skirts that hang)
      stain(J, "front", 0.20, 0.85, 0.16, true); stain(J, "front", 0.80, 0.50, 0.16); stain(J, "back", 0.45, 0.72, 0.42, true); stain(J, "back", 0.70, 0.45, 0.3); stain(J, "side", 0.5, 0.6, 0.6, true);
      for (const col of ALL) J.clear(col, 0, 0.86, 1, 0.14);
      J.shade();
    }
    T.shade();

    // ---- the arms: the coat's sleeve, and the longer one under it, and rags round the wrist
    const slv = look === "bed" ? tone(outer, 0) : oc, cut = { coat: 0.80, parka: 0.74, bed: 0.92, layers: 0.50, liner: 0.90, suit: 0.93 }[look] || 0.80, wrap = look === "coat" || look === "parka" || look === "layers";
    A.fill(slv);
    for (const col of ALL) {
      A.rect(col, 0, cut, 1, 1 - cut, look === "bed" ? tone(outer, -0.2) : uc);
      if (look !== "bed") for (let y = cut + 0.02; y < 0.98; y += 0.035) A.rect(col, 0, y, 1, 0.012, tone(under, -0.16));
      A.rect(col, 0, cut - 0.03, 1, 0.03, tone(outer, -0.45));
      for (let x = 0.05; x < 1; x += 0.16) if (rnd() > 0.4) A.rect(col, x, cut, 0.04, 0.03 * rnd() + 0.01, tone(outer, 0.1));
    }
    tear(A, "back", 0.25, 0.52, 0.5, 0.10, look === "parka" ? "#c9c2ae" : tone(under, -0.3)); stain(A, "back", 0.5, 0.6, 0.4, true); stain(A, "front", 0.5, 0.72, 0.35);
    if (look === "parka") for (const col of ALL) A.rect(col, 0, 0.30, 1, 0.045, TAPE);
    if (wrap) wind(A, 0.88, 1, WRAP, 3);
    A.shade();

    // ---- the legs: out at the knee, another pair under them, hems walked away
    L.fill(hx(trou));
    if (look === "liner") { for (const col of ["side"]) L.rect(col, 0.38, 0, 0.24, 0.55, tone(trou, 0.5)); for (const col of ALL) { L.rect(col, 0, 0.56, 1, 0.44, "#191a1e"); for (const y of [0.57, 0.72, 0.88]) L.rect(col, 0, y, 1, 0.028, TAPE); for (let i = 0; i < 4; i++) L.poly(col, [[rnd(), 0.6], [rnd(), 0.75], [rnd(), 0.9]], "rgba(150,156,168,0.20)"); } }
    else {
      L.rect("side", 0.48, 0, 0.03, 1, tone(trou, -0.3));
      tear(L, "front", 0.22, 0.44, 0.52, 0.10, look === "bed" ? "#6d675b" : tone(under, -0.25)); tear(L, "front", 0.55, 0.60, 0.25, 0.05, "#14110d");
      if (look === "layers") tape(L, "front", 0.1, 0.66, 0.8, 0.035);
      if (look === "coat") sew(L, "back", 0.2, 0.2, 0.5, 0.12, 0x4c4a3a);
      stain(L, "front", 0.5, 0.30, 0.4, true); stain(L, "back", 0.5, 0.15, 0.5, true); stain(L, "side", 0.5, 0.7, 0.6);
      for (const col of ALL) { L.rect(col, 0, 0.80, 1, 0.20, "rgba(30,24,16,0.35)"); L.rect(col, 0, 0.90, 1, 0.10, "rgba(24,19,13,0.55)"); }
      if (look === "bed") wind(L, 0.80, 1, 0x7d745f, 3);
    }
    L.shade();
    const parts = { torso: 1, arms: 1, legs: 1 };
    if (shell) { parts.jacket = 1; if (look !== "coat") parts.boxy = 1; }
    return parts;
  };

  /* ---- THE CREWS -------------------------------------------------------------------
     Owner: each gang its own cut, told apart at 30 metres. They were one long
     sleeved vest in thirteen colours and a cap of the same. c.cut says which
     (city/outfits.js CREWS); torso = the cloth you see first, collar = what is
     under it, legs, accent. What stands off the body (a gilet, a coat's skirts,
     shirt tails, a club's leather) is entities/wornkit.js. */
  PAINT.crew = function (P, c) {
    const cut = c.cut || "hoodie", top = c.torso, under = c.collar != null ? c.collar : 0x1a1b1f, trou = c.legs != null ? c.legs : 0x23262c, acc = c.accent != null ? c.accent : under;
    const T = P.T, J = P.J, A = P.A, L = P.L, ALL = ["front", "back", "side"], oc = hx(top), uc = hx(under);
    const trousers = (o) => {
      L.fill(hx(trou));
      L.rect("side", 0.485, 0, 0.03, 1, tone(trou, -0.22)); L.rect("front", 0.49, 0, 0.012, 0.9, tone(trou, 0.05));
      for (const col of ALL) { L.rect(col, 0, 0.955, 1, 0.045, tone(trou, -0.24)); for (const y of [0.86, 0.91]) L.rect(col, 0, y, 1, 0.014, "rgba(0,0,0,0.16)"); }
      if (o && o.pocket) { L.rect("side", 0.12, 0.34, 0.76, 0.16, tone(trou, -0.10)); L.rect("side", 0.12, 0.34, 0.76, 0.035, tone(trou, -0.26)); }
      L.shade();
    };
    const check = (R, hex, y1) => { for (const col of ALL) { const nx = R === A ? 1 : col === "side" ? 2 : 4; for (let i = 0; i < nx; i++) R.rect(col, i / nx, 0, 0.5 / nx, y1, "rgba(10,10,14,0.42)"); for (let y = 0; y < y1; y += 0.115) R.rect(col, 0, y, 1, 0.055, "rgba(10,10,14,0.42)"); for (let i = 0; i < nx; i++) R.rect(col, i / nx + 0.24 / nx, 0, 0.03, y1, "rgba(255,255,255,0.28)"); for (let y = 0.026; y < y1; y += 0.115) R.rect(col, 0, y, 1, 0.008, "rgba(255,255,255,0.28)"); } };
    // the open front: half its width at the neck and at the hem
    const openFront = (w0, w1) => { J.clear("cap", 0, 0, 1, 1); J.clearPoly("front", [[0.5 - w0, 0], [0.5 + w0, 0], [0.5 + w1, 1], [0.5 - w1, 1]]); };

    if (cut === "varsity") { const r = PAINT.varsity(P, { torso: top, collar: acc }); trousers(); r.legs = 1; return r; }
    if (cut === "track") { const r = PAINT.tracksuit(P, { torso: top, stripe: acc, legs: trou }); return r; }
    if (cut === "puffer") { const r = PAINT.puffer(P, { torso: top }); trousers({ pocket: 1 }); r.legs = 1; return r; }
    if (cut === "hoodie") { const r = PAINT.hoodie(P, { torso: top }); if (c.up) delete r.hood; trousers({ pocket: 1 }); r.legs = 1; return r; }
    if (cut === "suit") {
      const neck = formalTorso(T, J, top, tone(top, -0.16), { shirt: under, tie: acc, lapelType: "peak", pattern: "chalk", ctx: P.ctx });
      formalLimbs(A, L, top, trou, true, { shirt: under, pattern: "chalk", ctx: P.ctx });
      return { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: neck, skirt: { hex: top }, trousers: { hex: trou } };
    }
    trousers({ pocket: cut === "tee" });

    if (cut === "tee") {                                    // the sleeves cut off it
      T.fill(oc);
      T.poly("front", [[0.33, 0], [0.67, 0], [0.5, 0.15]], tone(top, -0.4));
      T.rect("side", 0.1, 0, 0.8, 0.10, tone(top, -0.45)); for (const col of ALL) { T.rect(col, 0, 0.30, 1, 0.11, hx(acc)); T.rect(col, 0, 0.325, 1, 0.012, oc); T.rect(col, 0, 0.373, 1, 0.012, oc); }
      hemBand(T, tone(top, -0.22)); T.shade();
      return { torso: 1, legs: 1, sleeves: "none" };
    }
    if (cut === "braces") {                                 // a work shirt done up to the neck, braces, sleeves rolled
      T.fill(oc);
      T.rect("front", 0.488, 0, 0.024, 0.76, tone(top, -0.12)); for (let i = 0; i < 6; i++) T.dot("front", 0.5, 0.10 + i * 0.12, 0.011, tone(top, -0.5));
      T.rect("front", 0.60, 0.26, 0.17, 0.15, tone(top, -0.07)); T.rect("front", 0.60, 0.26, 0.17, 0.02, tone(top, -0.24));
      for (const x of [0.20, 0.715]) { T.rect("front", x, 0, 0.085, 0.86, hx(acc)); T.rect("front", x + 0.012, 0.60, 0.060, 0.05, "#b9b2a0"); }
      T.poly("back", [[0.10, 0], [0.32, 0], [0.60, 0.40], [0.60, 0.86], [0.40, 0.86], [0.40, 0.44]], hx(acc)); T.poly("back", [[0.90, 0], [0.68, 0], [0.40, 0.40], [0.50, 0.52]], hx(acc));
      T.shade();
      A.fill(oc); for (const col of ALL) { A.rect(col, 0, 0.46, 1, 0.09, tone(top, -0.12)); A.rect(col, 0, 0.545, 1, 0.012, tone(top, -0.4)); }
      A.shade();
      return { torso: 1, legs: 1, sleeves: "short" };
    }
    // ---- everything else is a jacket or a shirt open over something
    T.fill(uc);
    if (cut === "coat") { for (let y = 0; y < 0.76; y += 0.03) T.rect("front", 0, y, 1, 0.01, tone(under, -0.18)); T.rect("front", 0.2, 0, 0.6, 0.075, tone(under, 0.10)); }      // (a roll neck)
    else if (cut === "silk") { T.poly("front", [[0.33, 0], [0.67, 0], [0.60, 0.15], [0.5, 0.19], [0.40, 0.15]], tone(under, -0.5)); for (let x = 0.3; x < 0.7; x += 0.045) T.rect("front", x, 0.18, 0.010, 0.58, tone(under, -0.10)); }
    else T.poly("front", [[0.36, 0], [0.64, 0], [0.5, 0.13]], tone(under, -0.3));
    hemBand(T, tone(under, -0.2));
    J.fill(oc); A.fill(oc);
    if (cut === "check") {
      check(J, top, 1); check(A, top, 1);
      J.poly("front", [[0.30, 0], [0.70, 0], [0.66, 0.10], [0.5, 0.055], [0.34, 0.10]], tone(top, -0.35));
      J.rect("front", 0.63, 0.28, 0.20, 0.17, "rgba(0,0,0,0.22)");
      for (const col of ALL) A.rect(col, 0, 0.90, 1, 0.10, tone(top, -0.40));
      // one button, at the throat; under it the shirt falls open
      J.clear("cap", 0, 0, 1, 1); J.clearPoly("front", [[0.485, 0.11], [0.515, 0.11], [0.735, 1], [0.265, 1]]); J.dot("front", 0.5, 0.085, 0.014, "#e8e4da");
    } else if (cut === "silk") {
      for (const col of ALL) for (let i = 0; i < 6; i++) { const x = i / 6; J.poly(col, [[x, 0], [x + 0.05, 0], [x + 0.13, 1], [x + 0.06, 1]], i & 1 ? tone(top, 0.22) : tone(top, -0.12)); A.poly(col, [[x, 0], [x + 0.06, 0], [x + 0.14, 1], [x + 0.07, 1]], i & 1 ? tone(top, 0.22) : tone(top, -0.12)); }
      for (const s of [-1, 1]) J.poly("front", [[0.5 + s * 0.10, 0], [0.5 + s * 0.27, 0], [0.5 + s * 0.30, 0.13], [0.5 + s * 0.21, 0.20]], hx(acc));
      for (const s of [-1, 1]) J.poly("front", [[0.5 + s * 0.17, 0.2], [0.5 + s * 0.205, 0.2], [0.5 + s * 0.265, 1], [0.5 + s * 0.23, 1]], hx(acc));
      for (const col of ALL) A.rect(col, 0, 0.90, 1, 0.10, hx(acc));
      openFront(0.12, 0.23);
    } else if (cut === "western") {
      const yoke = tone(top, -0.26), st = tone(top, 0.34);
      J.poly("front", [[0, 0], [1, 0], [1, 0.24], [0.76, 0.33], [0.60, 0.22], [0.40, 0.22], [0.24, 0.33], [0, 0.24]], yoke); J.poly("back", [[0, 0], [1, 0], [1, 0.26], [0.5, 0.40], [0, 0.26]], yoke); J.rect("side", 0, 0, 1, 0.25, yoke);
      for (const s of [-1, 1]) { J.rect("front", 0.5 + s * 0.27 - 0.09, 0.44, 0.18, 0.012, st); J.poly("front", [[0.5 + s * 0.27 - 0.09, 0.44], [0.5 + s * 0.27 + 0.09, 0.44], [0.5 + s * 0.27, 0.53]], yoke); J.dot("front", 0.5 + s * 0.27, 0.485, 0.014, "#efe9dc"); }
      // (the fringe under the yoke behind)
      for (let x = 0.04; x < 0.98; x += 0.06) J.rect("back", x, 0.27 + 0.12 * (1 - Math.abs(x - 0.5) * 2), 0.018, 0.12, tone(top, -0.36));
      for (const col of ALL) { A.rect(col, 0, 0.88, 1, 0.12, yoke); A.rect(col, 0, 0.875, 1, 0.012, st); } A.rect("back", 0.42, 0.05, 0.05, 0.75, tone(top, -0.36));
      openFront(0.13, 0.17);
    } else if (cut === "work") {                             // a lined work jacket, zipped half way
      J.rect("front", 0.485, 0.30, 0.03, 0.70, "#c9c4b4"); J.rect("front", 0.497, 0.30, 0.008, 0.70, "#6b675c");
      for (const s of [-1, 1]) { J.poly("front", [[0.5 + s * 0.12, 0], [0.5 + s * 0.30, 0], [0.5 + s * 0.27, 0.13], [0.5 + s * 0.04, 0.31]], hx(acc)); J.poly("front", [[0.5 + s * 0.17, 0.56], [0.5 + s * 0.36, 0.50], [0.5 + s * 0.36, 0.53], [0.5 + s * 0.17, 0.59]], tone(top, -0.45)); }
      J.rect("back", 0, 0, 1, 0.09, hx(acc)); hemBand(J, tone(top, -0.3), 0.90, 0.10); for (const col of ALL) A.rect(col, 0, 0.90, 1, 0.10, tone(top, -0.3));
      J.clear("cap", 0, 0, 1, 1); J.clearPoly("front", [[0.40, 0], [0.60, 0], [0.5, 0.30]]);
    } else {                                                 // coat: long, double breasted, worn open
      for (const s of [-1, 1]) for (const y of [0.40, 0.56, 0.72]) J.dot("front", 0.5 + s * 0.30, y, 0.016, tone(top, -0.45));
      J.rect("back", 0, 0, 1, 0.10, tone(top, -0.16)); J.rect("back", 0.494, 0.1, 0.012, 0.9, tone(top, -0.2));
      for (const col of ALL) A.rect(col, 0, 0.84, 1, 0.022, tone(top, -0.34));
      openFront(0.17, 0.20);
    }
    
    T.shade(); J.shade(); A.shade();
    return { torso: 1, arms: 1, legs: 1, jacket: 1, crop: cut === "silk" || cut === "check" || cut === "western" ? 1 : 0, boxy: cut === "silk" || cut === "check" ? 0 : 1 };
  };

  /* ---- THE STAGE ----------------------------------------------------------------------
     A dancer's costume is made to be seen from the last row: stones, sequins,
     satin, cut like a gymnast's and lined like one. Glamour, never undress:
     the bodice closes at the collar bones, the legs are in tights or boots.
       revue    a sequinned bodice and short trunks, tights     (worn: feathers)
       cabaret  a satin waistcoat, a dress shirt front, a bow   (worn: tailcoat)
       flapper  a beaded dress, stockings                       (worn: fringe)
       gogo     a bright dress with a band of another, long boots (worn: swing)
       disco    one piece of metal cloth, neck to ankle, a wide belt
       show     a sequinned jacket over black, a stripe down the leg (men) */
  PAINT.stage = function (P, c) {
    const cut = c.cut || "revue", top = c.torso, acc = c.accent != null ? c.accent : 0xd9b24a, leg = c.legs != null ? c.legs : 0x2a2326, T = P.T, J = P.J, A = P.A, L = P.L, ALL = ["front", "back", "side"], tc = hx(top), ac = hx(acc);
    // sequins: scales in rows, every one a little turned, so the cloth flickers as she moves
    const sequins = (R, hex, y0, y1) => { const limb = R !== T && R !== J, dy = limb ? 0.05 : 0.021; let r = 0; for (let y = y0; y < y1; y += dy, r++) for (const col of ALL) { const n = (col === "front" ? 22 : 11) / (limb ? 3 : 1); for (let i = 0; i < n; i++) { const k = ((i * 7 + r * 5) % 11) / 11; R.rect(col, (i + (r & 1 ? 0.5 : 0)) / n, y, 0.62 / n, dy * 0.66, tone(hex, k > 0.8 ? 0.62 : k > 0.5 ? 0.20 : -0.16)); } } };
    const stones = (R, col, pts, r) => { for (const p of pts) { R.dot(col, p[0], p[1], r * 1.5, tone(acc, -0.35)); R.dot(col, p[0], p[1], r, ac); R.dot(col, p[0] - r * 0.3, p[1] - r * 0.2, r * 0.4, "#ffffff"); } };
    const tights = (y0) => { L.rect("side", 0.36, y0, 0.28, 1 - y0, "rgba(255,255,255,0.07)"); L.rect("front", 0.36, y0, 0.28, 1 - y0, "rgba(255,255,255,0.13)"); L.rect("back", 0.488, y0, 0.024, 1 - y0, tone(leg, -0.35)); };
    T.fill(tc); L.fill(hx(leg));
    if (cut === "revue") {
      sequins(T, top, 0, 0.80);
      for (const s of [-1, 1]) { T.poly("front", [[0.5, 0.80], [0.5 + s * 0.05, 0.80], [0.5 + s * 0.30, 0.10], [0.5 + s * 0.24, 0.06]], ac); }
      stones(T, "front", [[0.5, 0.20], [0.5, 0.32], [0.5, 0.44], [0.5, 0.56], [0.5, 0.68]], 0.022); T.rect("front", 0.18, 0, 0.64, 0.045, ac); T.rect("back", 0, 0, 1, 0.045, ac); T.rect("side", 0, 0, 1, 0.045, ac);
      for (const col of ALL) { L.rect(col, 0, 0, 1, 0.155, tc); L.rect(col, 0, 0.140, 1, 0.022, ac); } sequins(L, top, 0, 0.13);
      // (all one costume to the shoe: plain dark tights over flat shoes were office trousers from across the street)
      sequins(L, leg, 0.17, 1); for (const s of [0.44, 0.52]) L.rect("side", s, 0.165, 0.035, 0.835, ac); for (let y = 0.24; y < 0.97; y += 0.12) L.dot("side", 0.4975, y, 0.03, "#fff6d8");
      T.shade(); L.shade(); return { torso: 1, legs: 1, hips: 1, sleeves: "none", longGloves: c.gloves };
    }
    if (cut === "cabaret") {
      T.poly("front", [[0.28, 0], [0.72, 0], [0.53, 0.42], [0.47, 0.42]], "#f2efe8"); for (const x of [0.44, 0.56]) T.rect("front", x, 0.05, 0.010, 0.22, "rgba(0,0,0,0.12)"); for (let i = 0; i < 2; i++) T.dot("front", 0.5, 0.20 + i * 0.09, 0.012, "#17181c"); paintBow(T, 0x17181c);
      for (const s of [-1, 1]) T.poly("front", [[0.5 + s * 0.22, 0], [0.5 + s * 0.30, 0], [0.5 + s * 0.09, 0.44], [0.5 + s * 0.03, 0.42]], ac); for (let i = 0; i < 4; i++) T.dot("front", 0.5, 0.48 + i * 0.085, 0.014, ac); hemBand(T, tone(top, -0.3));
      for (const col of ALL) { L.rect(col, 0, 0, 1, 0.155, tc); L.rect(col, 0, 0.140, 1, 0.020, tone(top, -0.35)); } tights(0.16); L.rect("side", 0.44, 0, 0.12, 0.15, ac);
      J.fill(hx(c.coat != null ? c.coat : top)); for (const s of [-1, 1]) J.poly("front", [[0.5 + s * 0.20, 0], [0.5 + s * 0.33, 0], [0.5 + s * 0.40, 0.18], [0.5 + s * 0.30, 0.62]], ac); J.rect("back", 0.494, 0.1, 0.012, 0.9, "rgba(0,0,0,0.35)"); J.clear("cap", 0, 0, 1, 1); J.clearPoly("front", [[0.31, 0], [0.69, 0], [0.76, 1], [0.24, 1]]); for (const col of ALL) J.clear(col, 0, 0.84, 1, 0.16);
      A.fill(hx(c.coat != null ? c.coat : top)); for (const col of ALL) { A.rect(col, 0, 0.88, 1, 0.09, ac); A.rect(col, 0, 0.97, 1, 0.03, "#f2efe8"); }
      T.shade(); L.shade(); J.shade(); A.shade(); return { torso: 1, arms: 1, legs: 1, hips: 1, jacket: 1 };
    }
    if (cut === "flapper") {
      sequins(T, top, 0.06, 0.80); for (const col of ALL) for (let y = 0.14; y < 0.76; y += 0.20) { const n = col === "front" ? 4 : 2; for (let i = 0; i < n; i++) { const x = i / n; T.poly(col, [[x, y], [x + 0.5 / n, y + 0.12], [x + 1 / n, y], [x + 1 / n, y + 0.025], [x + 0.5 / n, y + 0.145], [x, y + 0.025]], ac); } }
      T.rect("front", 0.39, 0, 0.22, 0.05, ac); for (const col of ALL) L.rect(col, 0, 0, 1, 0.30, tone(top, -0.3)); tights(0.30); L.rect("front", 0, 0.955, 1, 0.045, ac);
      T.shade(); L.shade(); return { torso: 1, legs: 1, hips: 1, print: 1, sleeves: "none", longGloves: c.gloves };
    }
    if (cut === "gogo") {
      for (const col of ALL) { T.rect(col, 0, 0.36, 1, 0.16, ac); T.rect(col, 0, 0.40, 1, 0.08, "#f4f1ea"); } T.rect("front", 0.30, 0, 0.40, 0.05, ac); hemBand(T, ac, 0.75, 0.05); T.dot("front", 0.5, 0.775, 0.035, "#f4f1ea");
      for (const col of ALL) { L.rect(col, 0, 0, 1, 0.20, tc); L.rect(col, 0, 0.50, 1, 0.50, "#f4f1ea"); L.rect(col, 0, 0.50, 1, 0.020, "#cfcac0"); } L.rect("side", 0.47, 0.52, 0.06, 0.46, "#d8d3c8"); L.rect("front", 0.36, 0.20, 0.28, 0.30, "rgba(255,255,255,0.10)");
      T.shade(); L.shade(); return { torso: 1, legs: 1, hips: 1, sleeves: "short" };
    }
    if (cut === "disco") {
      A.fill(tc); L.fill(tc); sequins(T, top, 0, 0.80); sequins(A, top, 0, 0.88);
      L.rect("front", 0.30, 0, 0.18, 1, tone(top, 0.34)); L.rect("front", 0.62, 0, 0.06, 1, tone(top, 0.16)); L.rect("front", 0.06, 0, 0.12, 1, tone(top, -0.22)); L.rect("back", 0.40, 0, 0.16, 1, tone(top, 0.26)); L.rect("back", 0.80, 0, 0.14, 1, tone(top, -0.2));      // (satin of metal: a leg's length of light)
      T.poly("front", [[0.34, 0], [0.66, 0], [0.5, 0.22]], ac); hemBand(T, ac, 0.73, 0.09); T.dot("front", 0.5, 0.775, 0.045, "#fff6d8");
      for (const col of ALL) A.rect(col, 0, 0.88, 1, 0.12, ac); L.rect("side", 0.40, 0, 0.20, 1, ac);
      T.shade(); A.shade(); L.shade(); return { torso: 1, arms: 1, legs: 1, hips: 1 };
    }
    // show: his jacket
    T.fill("#17181c"); T.poly("front", [[0.38, 0], [0.62, 0], [0.5, 0.22]], tone(0x17181c, 0.25)); J.fill(tc); sequins(J, top, 0, 1); for (const s of [-1, 1]) J.poly("front", [[0.5 + s * 0.14, 0], [0.5 + s * 0.30, 0], [0.5 + s * 0.35, 0.20], [0.5 + s * 0.14, 0.66]], ac); J.clear("cap", 0, 0, 1, 1); J.clearPoly("front", [[0.37, 0], [0.63, 0], [0.62, 1], [0.38, 1]]); A.fill(tc); sequins(A, top, 0, 0.92); for (const col of ALL) A.rect(col, 0, 0.92, 1, 0.08, ac);
    L.rect("side", 0.43, 0, 0.14, 1, ac); L.rect("front", 0.494, 0, 0.012, 0.9, tone(leg, 0.12));
    T.shade(); J.shade(); A.shade(); L.shade(); return { torso: 1, arms: 1, legs: 1, jacket: 1 };
  };

  /* ---- THE MEN OUT OF THE DESERT -----------------------------------------------------
     No army's issue and no nation's or faith's marks: what they took, what they
     were given, what they had. c.cut:
       shirt   a long loose shirt to the knee, band collar, sleeves pushed up
       field   somebody's four pocket field jacket, a tee under it
       camo    a camouflage shirt of one pattern (trousers of another)
       tee     a washed out football shirt with no club on it, sleeves cut */
  PAINT.militant = function (P, c) {
    const cut = c.cut || "field", top = c.torso, trou = c.legs != null ? c.legs : 0x4c4a3c, under = c.collar != null ? c.collar : 0x3a3a34;
    const T = P.T, A = P.A, L = P.L, ALL = ["front", "back", "side"];
    let n = ((top ^ (trou << 3)) >>> 0) || 1; const rnd = () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 8) / 16777216; };
    const dust = (R, k) => { for (const col of ALL) for (let i = 0; i < k; i++) R.dot(col, rnd(), rnd(), 0.06 + 0.12 * rnd(), i % 3 ? "rgba(196,172,124,0.10)" : "rgba(40,30,18,0.12)"); };
    // big soft shapes in three tones: cloth with a pattern, from no army
    const blots = (R, tones, k, wide, high) => { for (const col of ALL) for (let i = 0; i < k; i++) { const x = rnd() * 1.1 - 0.15, y = rnd(), w = (col === "side" ? 0.5 : 0.22) * (0.6 + rnd()) * (wide || 1), h = 0.06 * (0.6 + rnd()) * (high || 1), t = tones[i % tones.length]; R.poly(col, [[x, y], [x + w * 0.4, y - h * 0.5], [x + w, y + h * 0.1], [x + w * 0.8, y + h * 0.8], [x + w * 0.45, y + h * 0.5], [x + w * 0.1, y + h]], t); } };
    T.fill(hx(top)); A.fill(hx(top)); L.fill(hx(trou));
    if (cut === "camo") { const q = [tone(top, -0.42), tone(top, 0.26), tone(top, -0.22)]; blots(T, q, 20); blots(A, q, 16, 2, 0.75); }
    if (c.legsCamo) blots(L, [tone(trou, -0.40), tone(trou, 0.24), tone(trou, -0.2)], 22, 2, 0.5);
    if (cut === "tee") {
      T.poly("front", [[0.34, 0], [0.66, 0], [0.5, 0.14]], tone(top, -0.4)); for (const col of ALL) for (const x of [0.12, 0.37, 0.62, 0.87]) T.rect(col, x, 0, 0.10, 1, tone(top, 0.20)); T.rect("back", 0.36, 0.24, 0.12, 0.26, "rgba(240,235,220,0.55)"); T.rect("back", 0.54, 0.24, 0.12, 0.26, "rgba(240,235,220,0.55)");
    } else if (cut === "shirt") {
      T.poly("front", [[0.44, 0], [0.56, 0], [0.525, 0.34], [0.475, 0.34]], hx(under)); T.rect("front", 0.468, 0, 0.012, 0.40, tone(top, -0.35)); T.rect("front", 0.520, 0, 0.012, 0.40, tone(top, -0.35)); for (let i = 0; i < 3; i++) T.dot("front", 0.545, 0.22 + i * 0.07, 0.010, "#e9e0c8");
      for (const col of ALL) for (let i = 0; i < 5; i++) T.rect(col, rnd(), 0.1 + 0.3 * rnd(), 0.014, 0.4, tone(top, -0.12));
    } else {
      T.poly("front", [[0.36, 0], [0.64, 0], [0.54, 0.20], [0.46, 0.20]], hx(under)); T.rect("front", 0.488, 0.18, 0.024, 0.82, tone(top, -0.34));
      for (const s of [-1, 1]) { const x = 0.5 + s * 0.22 - 0.095; for (const y of [0.24, 0.58]) { T.rect("front", x, y, 0.19, 0.17, tone(top, -0.10)); T.poly("front", [[x, y], [x + 0.19, y], [x + 0.19, y + 0.05], [x + 0.095, y + 0.075], [x, y + 0.05]], tone(top, -0.30)); } }
      T.rect("back", 0, 0.10, 1, 0.014, tone(top, -0.3)); T.rect("back", 0.494, 0.1, 0.012, 0.9, tone(top, -0.2));
      A.rect("side", 0.14, 0.12, 0.72, 0.18, tone(top, -0.14)); A.rect("side", 0.14, 0.12, 0.72, 0.03, tone(top, -0.34)); for (const col of ALL) A.rect(col, 0, 0.90, 1, 0.10, tone(top, -0.24));
      A.rect("back", 0.2, 0.50, 0.6, 0.14, tone(top, -0.18));
    }
    for (const col of ALL) { L.rect(col, 0, 0.80, 1, 0.20, "rgba(196,172,124,0.20)"); }
    L.rect("side", 0.14, 0.26, 0.72, 0.17, tone(trou, -0.14)); L.rect("side", 0.14, 0.26, 0.72, 0.035, tone(trou, -0.36)); L.rect("front", 0.2, 0.46, 0.6, 0.13, tone(trou, -0.16));
    hemBand(T, tone(top, -0.2)); dust(T, 9); dust(A, 6); dust(L, 9);
    T.shade(); A.shade(); L.shade();
    return cut === "tee" ? { torso: 1, legs: 1, sleeves: "none" } : cut === "shirt" ? { torso: 1, legs: 1, sleeves: "short" } : { torso: 1, arms: 1, legs: 1 };
  };

  /* ---- EVERYBODY ELSE WHO IS SOMEBODY ------------------------------------------------
     Owner: "make all outfits of all roles much much better ... everything realer".
     Ninety-eight trades had no clothes of their own, and every man on the pavement
     with them: one colour from the neck to the wrist, as tight as a swimmer's, no
     seam, no hem, no fold, clean as new (seen from two metres, 2026-12-22). Six
     keepers of six different shops were one man in a red shirt.
     c.cut says the garment, c.wear how he has treated it:
       tee polo shirt knit cardi waist tunic porter boiler wind suit2 frock tank hood
       (and the crews' own: work check braces hoodie coat western, PAINT.crew)
       wear   1 lived in · 2 worked in, dust and grease · 3 slept in, never washed
       mark   what is on the chest: 1 a band · 2 a faded print · 3 a pocket · 4 a name tag
              5 a letter on the back · 6 blood on the front
     The hem that hangs over the trousers is cloth of its own (entities/wornkit.js
     "hem"). Folds: where a sleeve bends, where a shirt is pulled from the armpit,
     where trousers break on the shoe. */
  const ALL3 = ["front", "back", "side"];
  function folds(P, c) {
    const T = P.T, A = P.A, L = P.L, J = P.J, d = "rgba(0,0,0,", l = "rgba(255,255,255,";
    /* A fold is a shadow with no edge. These were hard bars, twelve hundredths darker, laid
       across a chest and round every sleeve and shin: at two metres a man wore a ladder. */
    const soft = (R, col, x0, y0, x1, y1, w, a) => { for (let k = 0; k < 4; k++) { const q = w * (1 - k / 4) / 2; R.poly(col, [[x0, y0 - q * 0.5], [(x0 + x1) / 2, (y0 + y1) / 2 - q], [x1, y1 - q * 0.3], [x1, y1 + q * 0.3], [(x0 + x1) / 2, (y0 + y1) / 2 + q], [x0, y0 + q * 0.5]], d + a + ")"); } };
    for (const R of [T, J]) for (const s of [0, 1]) { const m = (x) => (s ? 1 - x : x); soft(R, "front", m(0.02), 0.24, m(0.24), 0.36, 0.030, 0.022); soft(R, "front", m(0.04), 0.60, m(0.34), 0.68, 0.030, 0.018); soft(R, "back", m(0.02), 0.26, m(0.36), 0.42, 0.034, 0.020); }
    soft(A, "front", 0.1, 0.60, 0.9, 0.56, 0.05, 0.022); soft(A, "side", 0.0, 0.53, 1, 0.60, 0.05, 0.020); soft(L, "back", 0.05, 0.47, 0.95, 0.44, 0.05, 0.024); soft(L, "front", 0.0, 0.90, 1, 0.93, 0.05, 0.026); soft(L, "side", 0, 0.93, 1, 0.89, 0.05, 0.022); void l;
    if (c.denim && !c.skirt) for (let k = 0; k < 6; k++) L.dot("front", 0.5, 0.26, 0.42 - k * 0.06, l + "0.022)");                 // (the thighs, paler from sitting)
  }
  function worn(P, c, k, seed) {
    if (!k) return; let n = (seed >>> 0) || 7; const rnd = () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 8) / 16777216; };
    // (a texel of a sleeve or a leg is seven times as long as it is wide: a round stain there was a stripe from the hip to the shoe)
    const blot = (R, col, x, y, r, rgb, a) => {
      const flat = R === P.L || R === P.A ? 0.22 : 0.62;
      for (let i = 0; i < 5; i++) { const cx = x + (rnd() - 0.5) * r * 1.4, cy = y + (rnd() - 0.5) * r * 1.4 * flat, q = r * (0.3 + 0.5 * rnd()), L = []; for (let k = 0; k < 10; k++) { const g = k / 10 * 6.2832, e = 0.78 + 0.44 * rnd(); L.push([Math.max(0, Math.min(1, cx + Math.cos(g) * q * e)), Math.max(0, Math.min(1, cy + Math.sin(g) * q * e * flat))]); } R.poly(col, L, "rgba(" + rgb + "," + (a * (0.6 + 0.6 * rnd())).toFixed(3) + ")"); }
    };
    const oil = c.oil ? "14,12,10" : c.dust ? "196,178,140" : "52,40,26";
    if (k >= 1) { blot(P.L, "front", 0.4, 0.42, 0.30, "60,50,38", 0.07); for (const col of ALL3) P.L.rect(col, 0, 0.93, 1, 0.07, "rgba(40,32,22,0.20)"); }
    if (k >= 2) {
      for (const R of [P.T, P.J]) { blot(R, "front", 0.34, 0.56, 0.12, oil, 0.20); blot(R, "front", 0.66, 0.40, 0.07, oil, 0.22); blot(R, "back", 0.5, 0.5, 0.28, oil, 0.08); }
      blot(P.L, "front", 0.5, 0.40, 0.42, oil, 0.20); blot(P.L, "front", 0.4, 0.18, 0.26, oil, 0.18); blot(P.L, "side", 0.5, 0.25, 0.5, oil, 0.14); blot(P.A, "front", 0.5, 0.72, 0.4, oil, 0.16); blot(P.A, "back", 0.5, 0.52, 0.4, oil, 0.16);
      for (const col of ALL3) { P.L.rect(col, 0, 0.84, 1, 0.16, "rgba(" + oil + ",0.16)"); P.A.rect(col, 0, 0.90, 1, 0.10, "rgba(" + oil + ",0.18)"); }
    }
    if (k >= 3) {
      for (const R of [P.T, P.J]) { blot(R, "front", 0.5, 0.18, 0.22, "90,72,36", 0.20); blot(R, "side", 0.5, 0.10, 0.6, "84,70,40", 0.24); blot(R, "front", 0.62, 0.62, 0.16, "30,22,14", 0.26); blot(R, "back", 0.4, 0.3, 0.4, "34,26,18", 0.12); }
      for (const [x, y, w] of [[0.2, 0.43, 0.5], [0.5, 0.60, 0.3]]) { P.L.poly("front", [[x, y], [x + w * 0.5, y - 0.03], [x + w, y + 0.01], [x + w * 0.6, y + 0.07], [x + w * 0.2, y + 0.05]], "#1a1613"); for (let i = 0; i < 5; i++) P.L.rect("front", x + w * i / 5, y - 0.01, 0.02, 0.06, "#b9ad96"); }
    }
  }
  // (only on cloth that is there: a jacket's open front stays open)
  function lived(P, c, seed) { const x = P.ctx; if (x) { x.save(); x.globalCompositeOperation = "source-atop"; } folds(P, c); worn(P, c, c.wear | 0, seed); if (x) x.restore(); }
  PAINT.trade = function (P, c) {
    const cut = c.cut || "tee", top = c.torso, under = c.collar != null ? c.collar : 0xe9e6dc, acc = c.accent != null ? c.accent : under, trou = c.legs != null ? c.legs : 0x2f3b4c, seed = (top ^ (trou << 5) ^ cut.length * 977) >>> 0;
    const T = P.T, J = P.J, A = P.A, L = P.L, tc = hx(top), uc = hx(under), ac = hx(acc), lo = tone(top, -0.20), lo2 = tone(top, -0.36), hi = tone(top, 0.14);
    if (CREW_CUTS[cut]) { const r = PAINT.crew(P, c); lived(P, c, seed); return r; }
    const trousers = () => {
      L.fill(hx(trou)); const jean = c.denim, st = jean ? "#b48a4e" : tone(trou, -0.2);
      L.rect("side", 0.485, 0, 0.03, 1, tone(trou, jean ? -0.14 : -0.12)); void st; for (const col of ALL3) L.rect(col, 0, 0.965, 1, 0.035, tone(trou, -0.26));
      if (c.cargo) { L.rect("side", 0.12, 0.33, 0.76, 0.17, tone(trou, -0.12)); L.rect("side", 0.12, 0.33, 0.76, 0.036, tone(trou, -0.30)); L.rect("front", 0.16, 0.36, 0.68, 0.15, tone(trou, -0.12)); }
      if (c.bands) for (const col of ALL3) for (const y of [0.62, 0.74]) { L.rect(col, 0, y, 1, 0.060, hx(c.bands)); L.rect(col, 0, y + 0.012, 1, 0.036, "#e4e7e2"); }
    };
    const mark = (R, m) => {
      if (m === 1) for (const col of ALL3) { R.rect(col, 0, 0.26, 1, 0.15, ac); R.rect(col, 0, 0.255, 1, 0.014, uc); R.rect(col, 0, 0.402, 1, 0.014, uc); }
      if (m === 2) { R.dot("front", 0.5, 0.34, 0.165, rgba(acc, 0.72)); R.dot("front", 0.5, 0.34, 0.120, tc); R.rect("front", 0.30, 0.315, 0.40, 0.055, rgba(acc, 0.80)); for (const y of [0.47, 0.505]) R.rect("front", 0.36, y, 0.28, 0.014, rgba(acc, 0.6)); }
      if (m === 3) { R.rect("front", 0.60, 0.25, 0.17, 0.17, lo); R.rect("front", 0.60, 0.25, 0.17, 0.020, lo2); }
      if (m === 4) { R.rect("front", 0.60, 0.25, 0.19, 0.060, "#f1efe6"); R.rect("front", 0.63, 0.272, 0.13, 0.014, "#3a3d44"); }
      if (m === 5) { R.rect("back", 0.14, 0.20, 0.72, 0.16, ac); R.rect("back", 0.20, 0.245, 0.60, 0.020, tc); R.rect("back", 0.20, 0.300, 0.44, 0.018, tc); R.rect("front", 0.60, 0.25, 0.17, 0.040, ac); }
      if (m === 6) { let n = seed | 1; const rnd = () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 8) / 16777216; }; for (let i = 0; i < 26; i++) R.dot("front", 0.18 + 0.64 * rnd(), 0.30 + 0.45 * rnd(), 0.012 + 0.050 * rnd() * rnd(), "rgba(112,16,14," + (0.30 + 0.4 * rnd()).toFixed(2) + ")"); }
    };
    /* WHAT IS PRINTED ON IT. Shapes one can name across a street: a number, a skull, a sun going down;
       and cloths: flowers, dots, leopard, stripes, palms, scales that glitter. */
    const rng = (n) => { n = (n >>> 0) | 1; return () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 8) / 16777216; }; };
    const digit = (R, col, d, x, y, w, h, css) => { const S = [119, 36, 93, 109, 46, 107, 123, 37, 127, 111][d], t = w * 0.27, g = h * 0.145; for (const [b, a] of [[1, [x, y, w, g]], [2, [x, y, t, h / 2]], [4, [x + w - t, y, t, h / 2]], [8, [x, y + h / 2 - g / 2, w, g]], [16, [x, y + h / 2, t, h / 2]], [32, [x + w - t, y + h / 2, t, h / 2]], [64, [x, y + h - g, w, g]]]) if (S & b) R.rect(col, a[0], a[1], a[2], a[3], css); };
    const num = (R, n, css, rim) => { for (const [col, y, h, w] of [["front", 0.27, 0.27, 0.17], ["back", 0.17, 0.38, 0.24]]) { const q = String(n).split("").map(Number), W = q.length * w * 1.18 - w * 0.18; q.forEach((d, i) => { const x = 0.5 - W / 2 + i * w * 1.18; if (rim) digit(R, col, d, x - 0.012, y - 0.010, w + 0.024, h + 0.020, rim); digit(R, col, d, x, y, w, h, css); }); } };
    /* A flower is as big on the sleeve as on the chest, and as round. A quarter of an arm is eight
       centimetres of cloth and a sleeve sixty-four: drawn in shares of both, a flower there was
       two millimetres wide and as long as a match. (sx, sy: a share of the chest's width, on this piece) */
    const cloth = (R, k) => {
      const r = rng(seed ^ (R === A ? 77 : 5)), limb = R === A || R === L;
      for (const col of ALL3) {
        const fr = col === "front" || col === "back", sx = limb ? (R === L ? 2.4 : 3.6) : fr ? 1 : 2.0, sy = limb ? 0.52 : 0.50, y0 = limb ? 0.12 : 0, at0 = (v) => y0 + (1 - y0) * v, n = (a) => (limb ? Math.ceil(a * 0.42) : fr ? a : Math.ceil(a * 0.55)), dot = (x, y, q, css) => { const p = []; for (let i = 0; i < 11; i++) { const g = i / 11 * 6.2832; p.push([x + Math.cos(g) * q * sx, y + Math.sin(g) * q * sy]); } R.poly(col, p, css); };
        if (k === 1) for (let i = 0; i < n(26); i++) { const e = limb ? 0 : Math.min(0.24, 0.085 * sx), x = e + (1 - 2 * e) * r(), y = at0((i + r()) / n(26)), q = 0.030 + 0.026 * r(); for (let j = 0; j < 5; j++) dot(x + Math.cos(j * 1.257) * q * sx, y + Math.sin(j * 1.257) * q * sy, q * 0.66, i % 3 ? ac : uc); dot(x, y, q * 0.42, i % 3 ? uc : ac); }
        if (k === 2) { const c = limb ? 2 : fr ? 7 : 3, w = limb ? 22 : 14; for (let j = 0; j < w; j++) for (let i = 0; i <= c; i++) dot((i + (j & 1 ? 0.5 : 0)) / c, (j + 0.5) / w, 0.022, ac); }
        if (k === 3) for (let i = 0; i < n(60); i++) { const x = r(), y = at0((i + r()) / n(60)), q = 0.018 + 0.020 * r(); dot(x, y, q * 1.35, "#2a1c12"); dot(x + 0.010 * sx, y + 0.004, q * 0.72, ac); }
        if (k === 4) for (let y = 0.05; y < 1; y += limb ? 0.075 : 0.105) R.rect(col, 0, y, 1, limb ? 0.032 : 0.046, ac);
        if (k === 5) for (let i = 7; i > 0; i--) dot(0.5, limb ? 0.3 : 0.38, i * 0.115, [ac, uc, tc][i % 3]);
        if (k === 6) for (let i = 0; i < n(15); i++) { const x = r(), y = at0((i + r()) / n(15)), a = r() * 6.28, q = 0.13 + 0.07 * r(); for (const t of [-0.9, -0.45, 0, 0.45, 0.9]) { const c2 = Math.cos(a + t), s2 = Math.sin(a + t), at = (u, v) => [x + (c2 * u - s2 * v) * sx, y + (s2 * u + c2 * v) * sy]; R.poly(col, [at(0, 0), at(q * 0.5, 0.022), at(q, 0), at(q * 0.5, -0.022)], i & 1 ? ac : uc); } }
        if (k === 7) { const w = limb ? 4 : fr ? 15 : 7; for (let j = 0; j < (limb ? 60 : 44); j++) for (let i = 0; i < w; i++) { const q = r(); if (q > 0.40) R.rect(col, (i + (j & 1 ? 0.5 : 0)) / w, j / (limb ? 60 : 44), 0.6 / w, limb ? 0.012 : 0.015, q > 0.93 ? "rgba(255,255,255,0.85)" : q > 0.7 ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.22)"); } }
        if (k === 8) for (let i = 0; i < n(30); i++) dot(r(), at0(r()), 0.05 + 0.06 * r(), i % 3 === 0 ? ac : i % 3 === 1 ? uc : lo2);
        if (k === 9) for (let x = 0.04; x < 1; x += limb ? 0.30 : fr ? 0.09 : 0.18) R.rect(col, x, 0, limb ? 0.075 : fr ? 0.022 : 0.044, 1, ac);
        if (k === 10) { const w = limb ? 2 : fr ? 6 : 3, h = limb ? 11 : 9; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((i + j) & 1) R.rect(col, i / w, j / h, 1 / w, 1 / h, ac); }
      }
    };
    const emblem = (R, m) => {
      const C = (x, y, r, css) => R.dot("front", x, y, r, css), P2 = (p, css) => R.poly("front", p, css);
      if (m === 8) num(R, c.num != null ? c.num : 23, ac, uc);
      if (m === 9) { C(0.5, 0.33, 0.150, ac); R.rect("front", 0.41, 0.40, 0.18, 0.085, ac); for (const s of [-1, 1]) C(0.5 + s * 0.062, 0.335, 0.042, tc); P2([[0.5, 0.36], [0.522, 0.395], [0.478, 0.395]], tc); for (let i = 0; i < 4; i++) R.rect("front", 0.432 + i * 0.040, 0.425, 0.008, 0.060, tc); }
      if (m === 10) { const p = []; for (let i = 0; i < 10; i++) { const g = i / 10 * 6.2832 - 1.5708, r = i & 1 ? 0.070 : 0.175; p.push([0.5 + Math.cos(g) * r, 0.36 + Math.sin(g) * r * 0.72]); } P2(p, ac); }
      if (m === 11) P2([[0.56, 0.20], [0.40, 0.37], [0.49, 0.37], [0.43, 0.53], [0.62, 0.32], [0.52, 0.32]], ac);
      if (m === 12) { C(0.5, 0.34, 0.165, ac); for (let i = 0; i < 4; i++) R.rect("front", 0.32, 0.355 + i * 0.030, 0.36, 0.010 + i * 0.003, tc); P2([[0.60, 0.46], [0.625, 0.46], [0.655, 0.25], [0.635, 0.25]], uc); for (const [a, b] of [[0.74, 0.27], [0.56, 0.24], [0.71, 0.21], [0.60, 0.20]]) P2([[0.645, 0.255], [a, b], [0.650, 0.235]], uc); }
      if (m === 13) { for (let i = 0; i < 3; i++) P2([[0.27 + i * 0.16, 0.47], [0.37 + i * 0.16, 0.47], [0.47 + i * 0.16, 0.26], [0.37 + i * 0.16, 0.26]], i === 1 ? uc : ac); R.rect("front", 0.25, 0.50, 0.50, 0.018, ac); }
      if (m === 14) for (const col of ALL3) { const n = col === "side" ? 3 : 6; for (let i = 0; i < n; i++) { const x = i / n, w = 1 / n; R.poly(col, [[x, 0.80], [x + w * 0.2, 0.56 + (i & 1) * 0.06], [x + w * 0.45, 0.68], [x + w * 0.7, 0.48 + (i & 1) * 0.05], [x + w, 0.80]], ac); R.poly(col, [[x + w * 0.1, 0.80], [x + w * 0.35, 0.72], [x + w * 0.7, 0.60], [x + w * 0.9, 0.80]], uc); } }
    };
    const done = (r) => { if (c.print && r.sleeves !== "none" || r.straps != null && !r.wide) r.print = 1; if (r.sleeves === "short" && (c.print || c.stripe)) r.sleeveArt = 1; lived(P, c, seed); T.shade(); if (r.jacket) J.shade(); if (r.arms || r.sleeves !== "none") A.shade(); L.shade(); for (const f of bared) f(); return r; };
    const bared = [];      // (skin has no folds in it and no hem's shadow: laid on again after those, in the shoulders' own tone)
    const bare = (f) => { f(); bared.push(f); };
    const cuffs = (css) => { for (const col of ALL3) A.rect(col, 0, 0.90, 1, 0.075, css); };

    // (what shows under a hem that ends at the knee: stockings, or her own legs. It was the skirt's cloth down to the shoe: trousers)
    const stockings = () => { const y0 = Math.min(0.34, c.len != null ? c.len - 0.07 : 0.34), h = c.sheer && !c.tights && c.skin != null ? hx(c.skin) : hx(trou); for (const col of ALL3) L.rect(col, 0, y0, 1, 1 - y0, h); for (const [x, w] of [[0.28, 0.44], [0.36, 0.28], [0.43, 0.14]]) L.rect("front", x, 0.34, w, 0.64, "rgba(255,255,255,0.022)"); L.rect("back", 0.488, 0.34, 0.024, 0.62, c.sheer ? "rgba(0,0,0,0)" : "rgba(0,0,0,0.22)"); };
    // no sleeves: the shoulder is his own, and the cloth is two broad straps over it
    const armholes = (w) => { for (const s of [0, 1]) { const m = (x) => (s ? 1 - x : x); for (const col of ["front", "back"]) { bare(() => T.poly(col, [[m(0), 0], [m(w), 0], [m(w * 0.85), 0.10], [m(w * 0.55), 0.18], [m(0), 0.235]], skinCss)); T.poly(col, [[m(w), 0], [m(w + 0.022), 0], [m(w * 0.85 + 0.022), 0.105], [m(w * 0.55 + 0.02), 0.193], [m(0), 0.255], [m(0), 0.235], [m(w * 0.55), 0.18], [m(w * 0.85), 0.10]], lo); } } bare(() => T.rect("side", 0, 0, 1, 0.235, skinCss)); T.rect("side", 0, 0.235, 1, 0.020, lo); };
    // the back of a jacket that says whose it is
    const emblemBack = (R) => { const D = (x, y, r, css) => R.dot("back", x, y, r, css); D(0.5, 0.46, 0.27, ac); D(0.5, 0.46, 0.225, tc); D(0.5, 0.44, 0.120, ac); R.rect("back", 0.42, 0.50, 0.16, 0.08, ac); for (const s of [-1, 1]) D(0.5 + s * 0.052, 0.445, 0.034, tc); R.rect("back", 0.16, 0.10, 0.68, 0.085, ac); for (let i = 0; i < 6; i++) R.rect("back", 0.20 + i * 0.105, 0.118, 0.055, 0.050, tc); R.rect("back", 0.24, 0.80, 0.52, 0.070, ac); };
    const skinCss = hx(c.skin != null ? c.skin : 0xcf9a72);
    /* A WESTERN SHIRT: a yoke with points before and behind, piped; pocket flaps cut like a saw; pearl
       snaps; three on a deep cuff. plaid: woven in checks of accent and pipe. rose: roses on the yoke.
       jkt "denim" | "suede" | "duster" (cloth jhex): what is over it, open in front. */
    const pearlShirt = () => {
      const yo = c.yoke != null ? c.yoke : tone2(top, -0.10), pi = c.pipe != null ? c.pipe : tone2(yo, 0.35), pc = hx(pi), jean = c.jean, seam = "#b98a4a", X = (s, x) => 0.5 + s * x;
      const line = (R, col, pts, w, css) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w; R.poly(col, [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], css); } };
      const snap = (R, col, x, y, r) => { R.dot(col, x, y, r * 1.35, "rgba(30,24,20,0.45)"); R.dot(col, x, y, r * 1.18, "#a9adb3"); R.dot(col, x, y, r * 0.92, "#f3efe6"); R.dot(col, x - r * 0.25, y - r * 0.18, r * 0.34, "#ffffff"); };
      const weave = (R, limb) => { if (!c.plaid) return; for (const col of ALL3) { const half = col === "side" && !limb, n = limb ? 2 : half ? 3 : 5, h = limb ? 12 : 10; for (let i = 0; i < n; i++) { const x = (i + 0.5) / n, w = 0.36 / n; R.rect(col, x - w / 2, 0, w, 1, rgba(acc, 0.55)); R.rect(col, x - w * 0.95, 0, w * 0.13, 1, rgba(pi, 0.7)); R.rect(col, x + w * 0.82, 0, w * 0.13, 1, rgba(pi, 0.7)); } for (let j = 0; j < h; j++) { const y = (j + 0.5) / h, w = 0.36 / h; R.rect(col, 0, y - w / 2, 1, w, rgba(acc, 0.5)); R.rect(col, 0, y - w * 0.95, 1, w * 0.13, rgba(pi, 0.6)); R.rect(col, 0, y + w * 0.82, 1, w * 0.13, rgba(pi, 0.6)); } } };
      const flower = (R, col, x, y, r, css) => { for (let i = 0; i < 6; i++) R.dot(col, x + Math.cos(i * 1.047) * r * 0.62, y + Math.sin(i * 1.047) * r * 0.42, r * 0.55, css); R.dot(col, x, y, r * 0.55, tone(c.rose, 0.18)); R.dot(col, x, y, r * 0.24, tone(c.rose, -0.45)); };
      const leaf = (R, col, x, y, a, l) => { const cs = Math.cos(a), sn = Math.sin(a), at = (u, v) => [x + (cs * u - sn * v), y + (sn * u + cs * v) * 0.7]; R.poly(col, [at(0, 0), at(l * 0.5, l * 0.24), at(l, 0), at(l * 0.5, -l * 0.24)], "#3f6b3a"); };
      T.fill(tc); A.fill(tc); weave(T); weave(A, 1);
      if (!c.tee) {
      // the yoke before: from the armhole down to a point over each breast and up to the placket; behind: three points
      const plain = !c.plaid || c.yoke != null, yf = (s) => [[X(s, 0.50), 0.155], [X(s, 0.40), 0.200], [X(s, 0.255), 0.285], [X(s, 0.11), 0.200], [X(s, 0.022), 0.185]], yb = [[0, 0.150], [0.16, 0.225], [0.30, 0.175], [0.5, 0.300], [0.70, 0.175], [0.84, 0.225], [1, 0.150]];
      if (plain) { for (const s of [-1, 1]) T.poly("front", [[X(s, 0.50), 0], [X(s, 0.022), 0]].concat(yf(s).slice().reverse()), hx(yo)); T.poly("back", [[0, 0]].concat(yb, [[1, 0]]), hx(yo)); T.rect("side", 0, 0, 1, 0.152, hx(yo)); }
      for (const s of [-1, 1]) { line(T, "front", yf(s), 0.0055, pc); line(T, "front", yf(s).map((q) => [q[0], q[1] + 0.012]), 0.0016, "rgba(20,14,10,0.35)"); } line(T, "back", yb, 0.0080, pc); T.rect("side", 0, 0.148, 1, 0.010, pc);
      // the placket, the pockets under it, sawtooth flaps
      T.rect("front", 0.478, 0, 0.044, 0.93, c.plaid ? "rgba(0,0,0,0.10)" : tone(top, -0.05)); for (const x of [0.476, 0.521]) T.rect("front", x, 0, 0.0035, 0.93, plain ? pc : "rgba(0,0,0,0.35)");
      for (const s of [-1, 1]) { const x0 = X(s, 0.255) - 0.088, y0 = 0.345, w = 0.176; T.rect("front", x0, y0, w, 0.155, "rgba(0,0,0,0.055)"); line(T, "front", [[x0, y0], [x0, y0 + 0.140], [x0 + w / 2, y0 + 0.158], [x0 + w, y0 + 0.140], [x0 + w, y0]], 0.0018, "rgba(0,0,0,0.38)"); const f = [[x0 - 0.005, y0], [x0 - 0.005, y0 + 0.030], [x0 + w * 0.25, y0 + 0.056], [x0 + w * 0.5, y0 + 0.032], [x0 + w * 0.75, y0 + 0.056], [x0 + w + 0.005, y0 + 0.030], [x0 + w + 0.005, y0]]; T.poly("front", f, plain ? hx(yo) : tone(top, -0.12)); line(T, "front", f.concat([f[0]]), 0.0036, pc); for (const k of [0.25, 0.75]) snap(T, "front", x0 + w * k, y0 + 0.034, 0.0095); }
      if (c.rose != null) for (const s of [-1, 1]) { const rc = hx(c.rose); for (const [x, y, a, l] of [[0.17, 0.13, 0.5, 0.09], [0.34, 0.12, 2.4, 0.09], [0.25, 0.19, 1.5, 0.08], [0.20, 0.09, -0.9, 0.07]]) leaf(T, "front", X(s, x), y, s > 0 ? a : Math.PI - a, l); flower(T, "front", X(s, 0.255), 0.135, 0.062, rc); flower(T, "front", X(s, 0.36), 0.165, 0.036, rc); flower(T, "back", X(s, 0.20), 0.120, 0.060, rc); leaf(T, "back", X(s, 0.13), 0.13, s > 0 ? 2.6 : 0.5, 0.09); leaf(T, "back", X(s, 0.27), 0.12, s > 0 ? 0.4 : 2.7, 0.09); }
      if (c.rose != null) { flower(T, "back", 0.5, 0.19, 0.075, hx(c.rose)); leaf(T, "back", 0.5, 0.25, 1.57, 0.07); }
      for (let i = 0; i < 7; i++) snap(T, "front", 0.5, 0.105 + i * 0.100, 0.0118);
      for (const col of ALL3) { A.rect(col, 0, 0.878, 1, 0.100, plain ? hx(yo) : tone(top, -0.12)); A.rect(col, 0, 0.874, 1, 0.006, pc); } for (let i = 0; i < 3; i++) snap(A, "side", 0.55, 0.898 + i * 0.026, 0.030);
      }
      hemBand(T, "rgba(0,0,0,0.14)");
      // jeans: the double seam, the thigh gone pale, a crease if they are for Sunday
      if (jean) { for (let i = 0; i < 9; i++) { const a = 0.86 - i * 0.09; L.rect("front", 0.5 - a / 2, 0.03 + i * 0.012, a, 0.56 - i * 0.034, "rgba(255,255,255," + (jean === 2 ? 0.010 : 0.022) + ")"); L.rect("back", 0.5 - a / 2, 0.03, a, 0.30 - i * 0.02, "rgba(255,255,255,0.012)"); } L.rect("side", 0.478, 0, 0.010, 1, seam); L.rect("side", 0.512, 0, 0.010, 1, seam); for (const col of ALL3) L.rect(col, 0, 0.955, 1, 0.006, seam); if (jean === 2) { L.rect("front", 0.492, 0, 0.016, 1, "rgba(255,255,255,0.30)"); L.rect("back", 0.492, 0, 0.016, 1, "rgba(255,255,255,0.16)"); } }
      if (!c.jkt) return { torso: 1, arms: 1, legs: 1 };
      const jh = c.jhex != null ? c.jhex : 0x4a6484, jc = hx(jh), jd = tone(jh, -0.30), jl = tone(jh, 0.12), st = c.jkt === "denim" ? "#c08a4c" : jd, w0 = c.jkt === "duster" ? 0.16 : 0.13, w1 = c.jkt === "duster" ? 0.20 : 0.17;
      J.fill(jc); A.fill(jc);
      for (const s of [-1, 1]) {
        J.poly("front", [[X(s, w0), 0], [X(s, w0 + 0.05), 0], [X(s, w1 + 0.045), 1], [X(s, w1), 1]], c.jkt === "suede" ? jl : jd);
        if (c.jkt === "denim") { line(J, "front", [[X(s, w0 + 0.06), 0.235], [X(s, 0.5), 0.235]], 0.0036, st); for (const x of [0.27, 0.40]) line(J, "front", [[X(s, x), 0.33], [X(s, x - 0.04), 0.90]], 0.0050, st); const x0 = X(s, 0.335), f = [[x0 - 0.085, 0.245], [x0 + 0.085, 0.245], [x0 + 0.085, 0.300], [x0, 0.335], [x0 - 0.085, 0.300]]; J.poly("front", f, tone(jh, -0.10)); line(J, "front", f.concat([f[0]]), 0.0040, st); J.dot("front", x0, 0.310, 0.011, "#b5793c"); for (let i = 0; i < 5; i++) J.dot("front", X(s, w0 + 0.028 + 0.036 * i / 5), 0.17 + i * 0.165, 0.011, s > 0 ? "#b5793c" : jd); }
        if (c.jkt === "suede") { const f = [[X(s, 0.50), 0.20], [X(s, 0.34), 0.30], [X(s, w0 + 0.05), 0.20]]; line(J, "front", f, 0.006, jd); J.rect("front", X(s, 0.34) - 0.08, 0.62, 0.16, 0.020, jd); }
        if (c.jkt === "duster") { const x0 = X(s, 0.345); J.rect("front", x0 - 0.095, 0.66, 0.19, 0.22, tone(jh, -0.08)); J.rect("front", x0 - 0.095, 0.66, 0.19, 0.060, jd); for (let i = 0; i < 4; i++) J.dot("front", X(s, w0 + 0.03), 0.16 + i * 0.20, 0.011, "#8d8a80"); for (let i = 0; i < 24; i++) { const q = (n) => { const v = Math.sin((i * 7 + n) * 12.9898 + s) * 43758.5453; return v - Math.floor(v); }; J.dot("front", X(s, 0.2 + 0.3 * q(1)), q(2), 0.02 + 0.05 * q(3), rgba(i & 1 ? tone2(jh, 0.25) : tone2(jh, -0.35), 0.10)); } }
      }
      if (c.jkt === "denim") { hemBand(J, tone(jh, -0.08), 0.90, 0.10); J.rect("back", 0, 0.235, 1, 0.006, st); for (const x of [0.29, 0.71]) line(J, "back", [[x, 0.24], [x + (x < 0.5 ? 0.05 : -0.05), 0.90]], 0.0055, st); for (const col of ALL3) { J.rect(col, 0, 0.897, 1, 0.006, st); A.rect(col, 0, 0.90, 1, 0.006, st); A.rect(col, 0, 0.906, 1, 0.070, tone(jh, -0.08)); } A.rect("side", 0.49, 0, 0.012, 0.9, st); }
      if (c.jkt === "suede") { line(J, "back", [[0, 0.20], [0.5, 0.36], [1, 0.20]], 0.006, jd); for (const col of ALL3) { A.rect(col, 0, 0.955, 1, 0.012, jd); } for (let i = 0; i < 90; i++) A.rect("back", 0.10 + 0.10 * ((i * 7) % 3) / 3, i / 90, 0.42, 0.0035, i & 1 ? jd : jl); }
      if (c.jkt === "duster") { J.rect("back", 0, 0.30, 1, 0.006, jd); J.rect("back", 0.497, 0.70, 0.006, 0.30, jd); for (const col of ALL3) { A.rect(col, 0, 0.90, 1, 0.005, jd); A.rect(col, 0, 0.86, 1, 0.028, tone(jh, -0.12)); } }
      J.clear("cap", 0, 0, 1, 1); J.clearPoly("front", [[0.5 - w0, 0], [0.5 + w0, 0], [0.5 + w1, 1], [0.5 - w1, 1]]);
      return { torso: 1, arms: 1, legs: 1, jacket: 1, crop: c.jkt === "duster" ? 0 : 1, boxy: 1 };
    };
    // (a skirt under any top, in a cloth of its own: `len` of the way to the ground)
    const skirted = (r) => { L.fill(hx(c.skirtc)); stockings(); return Object.assign(r, { hips: 1, legs: 1, hem: { len: c.len != null ? c.len : 0.42, flare: c.flare != null ? c.flare : 1.25, folds: c.flare > 1.5 ? 14 : 6, hex: c.skirtc } }); };
    if (cut === "slip" || cut === "sundr") {                  // a dress on two straps: for the night, for the sun
      T.fill(tc); if (c.print) cloth(T, c.print); if (c.shine) for (const [x, w] of [[0.24, 0.10], [0.60, 0.07]]) T.rect("front", x, 0, w, 1, "rgba(255,255,255,0.20)");
      // one edge, in a curve, hemmed, from under one arm to under the other; the straps are cloth of their own (entities/wornkit.js dressstraps)
      { const top = [], low = []; for (let i = 0; i <= 24; i++) { const x = i / 24, d = Math.abs(x - 0.5) * 2, y = 0.190 - 0.040 * Math.sin(Math.min(1, d / 0.62) * 1.5708) + 0.025 * Math.max(0, (d - 0.62) / 0.38); top.push([x, y]); low.push([x, y + 0.018]); } bare(() => T.poly("front", [[0, 0], [1, 0]].concat(top.slice().reverse()), skinCss)); T.poly("front", low.concat(top.slice().reverse()), lo); }
      for (const [col, y] of [["back", 0.300], ["side", 0.210]]) { bare(() => T.rect(col, 0, 0, 1, y, skinCss)); T.rect(col, 0, y, 1, 0.018, lo); }
      if (cut === "sundr") for (const col of ALL3) T.rect(col, 0, 0.72, 1, 0.045, ac);
      L.fill(tc); stockings(); return done({ torso: 1, legs: 1, hips: 1, sleeves: "none", bareNeck: 1, yoke: c.skin, straps: c.torso, hem: { len: c.len != null ? c.len : cut === "slip" ? 0.40 : 0.55, flare: c.flare != null ? c.flare : cut === "slip" ? 1.06 : 1.55, folds: cut === "slip" ? 4 : 12 } });
    }
    if (cut === "frock") {                                    // a maid's, a waitress's: collar, cuffs, buttons, to the knee
      T.fill(tc); A.fill(tc); L.fill(tc); T.rect("front", 0.492, 0.12, 0.016, 0.62, lo2); for (let i = 0; i < 5; i++) T.dot("front", 0.5, 0.20 + i * 0.115, 0.014, uc);
      for (const x of [0.31, 0.67]) T.poly("front", [[x, 0.30], [x + 0.02, 0.30], [x + (x < 0.5 ? 0.05 : -0.03), 0.76], [x + (x < 0.5 ? 0.03 : -0.05), 0.76]], lo); hemBand(T, lo, TORSO_ROW.waist, 0.03); mark(T, c.mark);
      stockings();
      return done({ torso: 1, legs: 1, hips: 1, sleeves: "short", hem: { len: 0.50, flare: 1.45, folds: 12 } });
    }
    if (cut === "suit2" || cut === "blazer" || cut === "leathj") {               // a jacket on its own, or with a skirt: cut as a suit's is, a shirt or a blouse in it
      if (c.skirtc != null) { L.fill(hx(c.skirtc)); stockings(); } else if (c.skirt) { L.fill(tc); stockings(); } else trousers();
      const neck = formalTorso(T, J, top, null, { shirt: under, pattern: c.pattern, ctx: P.ctx }); if (c.print) cloth(J, c.print); if (c.mark >= 8) emblem(T, c.mark);
      if (cut === "leathj") for (const s of [-1, 1]) { const X = (x) => 0.5 + s * x; J.rect("front", fx(-0.37 + (s > 0 ? 0.5 : 0)), 0.865, 0.24, 0.066, tc); J.rect("front", 0.76, 0.35, 0.22, 0.055, tc); J.poly("front", [[X(0.20), 0.60], [X(0.34), 0.70], [X(0.33), 0.712], [X(0.19), 0.612]], "#a9aeb4"); }
      A.fill(tc); if (c.print) cloth(A, c.print); if (cut !== "leathj") for (const col of ALL3) A.rect(col, 0, 0.955, 1, 0.045, uc);
      const q = { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: neck, crop: cut === "leathj" ? 1 : 0 };
      if (c.skirtc != null) return done(skirted(q)); return done(c.skirt ? Object.assign(q, { hips: 1, hem: { len: 0.48, flare: 1.10, folds: 4 } }) : q);
    }
    if (c.skirtc != null) { L.fill(hx(c.skirtc)); stockings(); }
    else if (c.legg) { L.fill(hx(trou)); if (c.legg === 2) { L.rect("side", 0.40, 0, 0.10, 1, ac); L.rect("side", 0.53, 0, 0.05, 1, ac); } if (c.shine) { L.rect("front", 0.30, 0, 0.14, 1, "rgba(255,255,255,0.22)"); L.rect("side", 0.4, 0, 0.12, 1, "rgba(255,255,255,0.14)"); } }
    else trousers();
    if (c.shorts) { for (const col of ALL3) { L.rect(col, 0, 0.440, 1, 0.560, skinCss); if (c.socks) L.rect(col, 0, 0.80, 1, 0.20, hx(c.socks)); } }
    if (cut === "jersey") {                                   // to the thigh, no sleeves, a number one reads from the other pavement
      T.fill(tc); if (c.print) cloth(T, c.print); T.poly("front", [[0.30, 0], [0.70, 0], [0.5, 0.24]], ac); T.poly("front", [[0.34, 0], [0.66, 0], [0.5, 0.20]], c.open ? skinCss : uc); T.rect("side", 0.10, 0, 0.80, 0.18, ac); T.rect("side", 0.36, 0.18, 0.28, 0.82, ac); T.rect("side", 0.44, 0.18, 0.12, 0.82, uc);
      num(T, c.num != null ? c.num : 23, ac, uc); armholes(0.085); return done({ torso: 1, legs: 1, sleeves: "none" });
    }
    if (cut === "mesh") {                                     // a net, and a lining in it
      const skinCss = c.skirtc != null ? tone(c.skirtc, -0.45) : tone(top, 0.30);
      T.fill(tone(top, 0.08)); for (const col of ALL3) { const n = col === "side" ? 6 : 12; for (let j = 0; j < 30; j++) for (let i = 0; i < n; i++) T.rect(col, (i + 0.2) / n, (j + 0.25) / 30, 0.45 / n, 0.016, skinCss); } hemBand(T, lo2, 0.775, 0.03); T.rect("front", 0.3, 0, 0.4, 0.05, lo2);
      A.fill(tc); for (const col of ALL3) for (let j = 0; j < 34; j++) for (let i = 0; i < 5; i++) A.rect(col, (i + 0.2) / 5, (j + 0.2) / 34, 0.12, 0.013, skinCss); return done(c.skirtc != null ? skirted({ torso: 1, arms: 1 }) : { torso: 1, arms: 1, legs: 1 });
    }
    if (cut === "denimj" || cut === "bomber" || cut === "parka" || cut === "leathj" || cut === "blazer") {
      const w1 = { denimj: 0.17, bomber: 0.10, parka: 0.13, leathj: 0.20, blazer: 0.05 }[cut], w0 = cut === "blazer" ? 0.17 : 0.13;
      T.fill(uc); T.poly("front", [[0.36, 0], [0.64, 0], [0.5, 0.15]], tone(under, -0.25)); if (c.mark >= 8) emblem(T, c.mark); hemBand(T, tone(under, -0.2)); J.fill(tc); A.fill(tc); if (c.print) { cloth(J, c.print); cloth(A, c.print); }
      const st = cut === "denimj" ? "#c98f4a" : lo2;
      for (const s of [-1, 1]) { const X = (x) => 0.5 + s * x; J.poly("front", [[X(w0), 0], [X(w0 + 0.05), 0], [X(w1 + 0.045), 1], [X(w1), 1]], cut === "bomber" || cut === "leathj" ? "#a9aeb4" : lo2); if (cut === "denimj") { J.rect("front", X(0.32) - 0.12, 0.225, 0.24, 0.012, st); J.poly("front", [[X(0.40), 0.24], [X(0.42), 0.24], [X(0.33), 0.88], [X(0.31), 0.88]], st); J.poly("front", [[X(0.25), 0.24], [X(0.27), 0.24], [X(0.27), 0.88], [X(0.25), 0.88]], st); J.rect("front", X(0.32) - 0.075, 0.27, 0.15, 0.13, lo); J.rect("front", X(0.32) - 0.075, 0.27, 0.15, 0.035, lo2); J.dot("front", X(0.32), 0.295, 0.013, "#d8c49a"); }
        if (cut === "leathj") { J.poly("front", [[X(0.20), 0.05], [X(0.40), 0.10], [X(0.36), 0.30], [X(0.24), 0.36]], hi); J.poly("front", [[X(0.27), 0.58], [X(0.42), 0.66], [X(0.41), 0.685], [X(0.26), 0.605]], "#b9bec4"); }
        if (cut === "bomber") { J.rect("front", X(0.31) - 0.085, 0.62, 0.17, 0.18, lo); J.rect("front", X(0.31) - 0.085, 0.62, 0.17, 0.045, lo2); }
        if (cut === "blazer") { J.poly("front", [[X(0.17), 0], [X(0.33), 0], [X(0.36), 0.17], [X(0.07), 0.55]], hi); J.rect("front", X(0.30) - 0.085, 0.66, 0.17, 0.030, lo2); } }
      if (cut === "bomber") { hemBand(J, ac, 0.90, 0.10); cuffs(ac); J.rect("side", 0.3, 0.40, 0.4, 0.014, lo2); } else if (cut === "denimj") { hemBand(J, lo, 0.92, 0.08); J.rect("back", 0.05, 0.24, 0.9, 0.012, st); for (const x of [0.28, 0.72]) J.rect("back", x, 0.24, 0.014, 0.68, st); cuffs(lo); for (const col of ALL3) A.rect(col, 0, 0.895, 1, 0.010, st); } else cuffs(lo2);
      if (c.num) emblemBack(J);
      J.clear("cap", 0, 0, 1, 1); J.clearPoly("front", [[0.5 - w0, 0], [0.5 + w0, 0], [0.5 + w1, 1], [0.5 - w1, 1]]);
      if (c.skirtc != null) return done(skirted({ torso: 1, arms: 1, jacket: 1 }));
      return done({ torso: 1, arms: 1, legs: 1, jacket: 1, crop: cut === "denimj" || cut === "bomber" ? 1 : 0, boxy: cut === "parka" || cut === "bomber" ? 1 : 0 });
    }
    if (cut === "hoody") {                                    // pulled over the head: a big print, a pouch, two strings
      T.fill(tc); A.fill(tc); if (c.print) { cloth(T, c.print); cloth(A, c.print); } T.poly("front", [[0.22, 0.56], [0.78, 0.56], [0.84, 0.76], [0.16, 0.76]], lo); T.poly("front", [[0.22, 0.56], [0.78, 0.56], [0.785, 0.575], [0.215, 0.575]], lo2); emblem(T, c.mark); for (const x of [0.435, 0.545]) { T.rect("front", x, 0.03, 0.018, 0.20, "#ece8de"); T.dot("front", x + 0.009, 0.235, 0.014, "#ece8de"); }
      hemBand(T, lo2); cuffs(lo2); const q = { torso: 1, arms: 1, legs: 1, hood: c.up ? undefined : { hex: top } }; return done(c.skirtc != null ? skirted(q) : q);
    }
    if (cut === "blouse") {                                   // soft, a bow or a bare collarbone, sleeves to the wrist
      T.fill(tc); A.fill(tc); if (c.print) { cloth(T, c.print); cloth(A, c.print); } if (c.shine) T.rect("front", 0.22, 0, 0.10, 0.8, "rgba(255,255,255,0.16)"); T.poly("front", [[0.35, 0], [0.65, 0], [0.5, 0.26]], skinCss); for (const s of [-1, 1]) T.poly("front", [[0.5 + s * 0.15, 0], [0.5 + s * 0.20, 0], [0.5 + s * 0.02, 0.32], [0.5, 0.26]], hi); T.rect("front", 0.493, 0.30, 0.014, 0.50, lo); cuffs(lo); hemBand(T, lo, 0.775, 0.02);
      return done(c.skirtc != null ? skirted({ torso: 1, arms: 1 }) : { torso: 1, arms: 1, legs: 1 });
    }
    if (cut === "crop") {                                     // it ends over the navel
      T.fill(tc); if (c.print) cloth(T, c.print); T.poly("front", [[0.26, 0], [0.74, 0], [0.5, 0.15]], skinCss); emblem(T, c.mark); for (const col of ALL3) { T.rect(col, 0, 0.60, 1, 0.20, skinCss); T.rect(col, 0, 0.575, 1, 0.025, lo2); } T.dot("front", 0.5, 0.70, 0.010, "rgba(60,30,20,0.6)");
      const q = { torso: 1, sleeves: c.long ? undefined : "short", legs: 1 }; if (c.long) { A.fill(tc); if (c.print) cloth(A, c.print); q.arms = 1; delete q.sleeves; } return done(c.skirtc != null ? skirted(q) : q);
    }
    if (cut === "boiler") {                                   // one piece, zipped, bands that shine in headlights
      L.fill(tc); L.rect("side", 0.485, 0, 0.03, 1, lo); T.fill(tc); A.fill(tc); T.rect("front", 0.485, 0, 0.030, 1, "#8d9196"); T.rect("front", 0.497, 0, 0.007, 1, "#55595e"); 
      for (const s of [-1, 1]) { T.rect("front", 0.5 + s * 0.24 - 0.09, 0.26, 0.18, 0.15, lo); T.rect("front", 0.5 + s * 0.24 - 0.09, 0.26, 0.18, 0.030, lo2); }
      if (c.bands) { for (const col of ALL3) { T.rect(col, 0, 0.47, 1, 0.075, hx(c.bands)); T.rect(col, 0, 0.485, 1, 0.045, "#e4e7e2"); A.rect(col, 0, 0.40, 1, 0.075, hx(c.bands)); A.rect(col, 0, 0.415, 1, 0.045, "#e4e7e2"); for (const y of [0.56, 0.70]) { L.rect(col, 0, y, 1, 0.075, hx(c.bands)); L.rect(col, 0, y + 0.015, 1, 0.045, "#e4e7e2"); } } for (const x of [0.16, 0.74]) { T.rect("back", x, 0, 0.10, 0.47, hx(c.bands)); T.rect("back", x + 0.02, 0, 0.06, 0.47, "#e4e7e2"); } }
      hemBand(T, lo2, 0.76, 0.05); cuffs(lo); mark(T, c.mark);
      return done({ torso: 1, arms: 1, legs: 1, hips: 1 });
    }
    if (cut === "waist") {                                    // a waistcoat over a shirt: tie, bow or none
      T.fill(tc); A.fill(uc); T.rect("back", 0, 0, 1, 1, tone(top, 0.10)); T.rect("back", 0.30, 0.62, 0.40, 0.035, lo2);
      T.poly("front", [[0.22, 0], [0.78, 0], [0.53, 0.40], [0.47, 0.40]], uc); for (const s of [-1, 1]) T.poly("front", [[0.5 + s * 0.30, 0], [0.5 + s * 0.25, 0], [0.5 + s * 0.015, 0.40], [0.5 + s * 0.05, 0.43]], c.piping ? ac : lo2);
if (!c.tie) T.poly("front", [[0.42, 0], [0.58, 0], [0.5, 0.17]], tone(under, -0.45));
      T.rect("front", 0.494, 0.42, 0.012, 0.36, lo2); for (let i = 0; i < 4; i++) T.dot("front", 0.522, 0.46 + i * 0.085, 0.014, c.brass ? "#d8b04c" : lo2); for (const s of [-1, 1]) T.rect("front", 0.5 + s * 0.25 - 0.07, 0.57, 0.14, 0.018, lo2);
      hemBand(T, lo2, 0.785, 0.03); if (c.garter) for (const col of ALL3) A.rect(col, 0, 0.30, 1, 0.030, "#1b1c20"); if (c.mark) mark(T, c.mark);
      if (!c.rolled) for (const col of ALL3) { A.rect(col, 0, 0.90, 1, 0.08, tone(under, -0.10)); }
      return done(Object.assign({ torso: 1, legs: 1 }, c.rolled ? { sleeves: "short", sleeveHex: under } : { arms: 1 }));
    }
    if (cut === "tunic") {                                    // white, closed at the side: a barber's, a butcher's, a chemist's
      T.fill(tc); A.fill(tc); T.rect("front", 0, 0, 1, 0.055, lo); T.poly("front", [[0.60, 0], [0.68, 0], [0.68, 0.78], [0.655, 0.78]], lo); for (let i = 0; i < 5; i++) T.dot("front", 0.635, 0.09 + i * 0.145, 0.016, ac);
      T.rect("front", 0.20, 0.27, 0.19, 0.17, lo); T.rect("front", 0.20, 0.27, 0.19, 0.020, lo2); if (c.comb) { T.rect("front", 0.24, 0.18, 0.030, 0.12, "#20242a"); T.rect("front", 0.31, 0.20, 0.022, 0.10, "#c9ced4"); }
      hemBand(T, lo, 0.925, 0.007); mark(T, c.mark);
      return done({ torso: 1, legs: 1, sleeves: "short" });
    }
    if (cut === "porter") {                                   // a hotel's jacket: two rows of brass, braid at the neck and the cuff
      T.fill(tc); A.fill(tc); T.rect("front", 0.30, 0, 0.40, 0.065, ac); for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) T.dot("front", 0.5 + s * (0.17 - i * 0.020), 0.14 + i * 0.13, 0.020, "#d8b04c"); T.poly("front", [[0.5 + s * 0.24, 0.05], [0.5 + s * 0.255, 0.05], [0.5 + s * 0.15, 0.76], [0.5 + s * 0.135, 0.76]], ac); T.rect("front", 0.5 + s * 0.38 - 0.10, 0, 0.20, 0.035, ac); }
      hemBand(T, ac, 0.765, 0.02); for (const col of ALL3) { A.rect(col, 0, 0.86, 1, 0.022, ac); A.rect(col, 0, 0.90, 1, 0.022, ac); } L.rect("side", 0.45, 0, 0.10, 1, ac);
      return done({ torso: 1, arms: 1, legs: 1 });
    }
    if (cut === "wind" || cut === "cardi" || cut === "hood") {
      const fed = cut === "wind", knit = cut === "cardi";
      T.fill(uc); if (cut === "hood") { T.poly("front", [[0.36, 0], [0.64, 0], [0.5, 0.17]], tone(under, -0.5)); } else { T.rect("front", 0.49, 0.1, 0.02, 0.66, tone(under, -0.14)); if (c.tie) T.poly("front", [[0.47, 0.02], [0.53, 0.02], [0.55, 0.62], [0.5, 0.68], [0.45, 0.62]], ac); } hemBand(T, tone(under, -0.2));
      J.fill(tc); A.fill(tc); if (knit) { for (const col of ALL3) for (let x = 0.03; x < 1; x += col === "front" ? 0.045 : 0.09) { J.rect(col, x, 0, 0.012, 1, "rgba(0,0,0,0.10)"); A.rect(col, x, 0, 0.03, 1, "rgba(0,0,0,0.07)"); } }
      const w0 = knit ? 0.10 : 0.13, w1 = cut === "hood" ? 0.22 : knit ? 0.05 : 0.16; for (const s of [-1, 1]) J.poly("front", [[0.5 + s * w0, 0], [0.5 + s * (w0 + 0.06), 0], [0.5 + s * (w1 + 0.045), 1], [0.5 + s * w1, 1]], knit ? lo2 : fed ? "#5a5f66" : lo2);
      if (knit) for (let i = 0; i < 4; i++) J.dot("front", 0.5 - lerpN2(w0, w1, 0.35 + i * 0.16) - 0.024, 0.35 + i * 0.16, 0.016, "#3a2a1c");
      for (const s of [-1, 1]) { J.rect("front", 0.5 + s * 0.31 - 0.08, 0.60, 0.16, 0.20, lo); J.rect("front", 0.5 + s * 0.31 - 0.08, 0.60, 0.16, 0.022, lo2); }
      hemBand(J, lo2, 0.90, 0.10); cuffs(lo2); J.clear("cap", 0, 0, 1, 1); J.clearPoly("front", [[0.5 - w0, 0], [0.5 + w0, 0], [0.5 + w1, 1], [0.5 - w1, 1]]); if (c.mark) mark(J, c.mark);
      return done({ torso: 1, arms: 1, legs: 1, jacket: 1, boxy: 1, hood: cut === "hood" && !c.up ? { hex: top } : undefined });
    }
    if (cut === "pearl") return done(pearlShirt());           // a cowboy's shirt, and what he has over it
    // ---- a shirt on its own
    T.fill(tc);
    if (cut === "knit") {
      for (const col of ALL3) for (let x = 0.02; x < 1; x += col === "front" ? 0.032 : 0.064) { T.rect(col, x, 0, 0.010, 0.80, "rgba(0,0,0,0.075)"); }
      A.fill(tc); for (const col of ALL3) for (let x = 0.06; x < 1; x += 0.16) A.rect(col, x, 0, 0.05, 1, "rgba(0,0,0,0.06)"); T.rect("front", 0.28, 0, 0.44, 0.045, lo2); if (c.mark === 1) mark(T, 1); else if (c.mark === 7) for (const [R, y0, h] of [[T, 0.215, 0.050], [A, 0.110, 0.036]]) for (const col of ALL3) {      // (a band round the chest, and on round the sleeves: it stopped at the arm like a patch)
        const n = R === A ? 5 : col === "front" ? 13 : 6; R.rect(col, 0, y0 - h * 0.75, 1, h * 0.22, uc); R.rect(col, 0, y0 + h * 2.55, 1, h * 0.22, uc);
        for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { const y = y0 + (k + 0.05) * h, o = k === 1 ? 0.5 : 0, w = k === 1 ? 0.46 : 0.30; R.poly(col, [[(i + o + 0.5 - w) / n, y], [(i + o + 0.5) / n, y - h * 0.42], [Math.min(1, (i + o + 0.5 + w) / n), y], [(i + o + 0.5) / n, y + h * 0.42]].map((q) => [Math.min(1, q[0]), q[1]]), k === 1 ? ac : uc); }
      }
      if (c.print) { cloth(T, c.print); cloth(A, c.print); } hemBand(T, lo2); cuffs(lo2); return done(c.skirtc != null ? skirted({ torso: 1, arms: 1 }) : { torso: 1, arms: 1, legs: 1 });
    }
    if (cut === "tank") {                                     // a vest that was white once
      for (const col of ALL3) for (let x = 0.03; x < 1; x += col === "front" ? 0.05 : 0.10) T.rect(col, x, 0, 0.012, 0.8, "rgba(0,0,0,0.06)"); T.rect("side", 0.1, 0, 0.8, 0.12, lo2); if (c.print) cloth(T, c.print); emblem(T, c.mark); armholes(0.115); T.poly("front", [[0.24, 0], [0.76, 0], [0.70, 0.12], [0.58, 0.19], [0.42, 0.19], [0.30, 0.12]], lo); bare(() => { T.poly("front", [[0.255, 0], [0.745, 0], [0.685, 0.115], [0.575, 0.178], [0.425, 0.178], [0.315, 0.115]], skinCss); T.poly("back", [[0.24, 0], [0.76, 0], [0.66, 0.085], [0.34, 0.085]], skinCss); });
      const q = { torso: 1, sleeves: "none", bareNeck: 1, yoke: c.skin, straps: c.torso, wide: 1 }; return done(c.skirtc != null ? skirted(q) : Object.assign(q, { legs: 1 }));
    }
    if (cut === "shirt" || cut === "polo") {
      if (c.stripe) for (const col of ALL3) for (let x = 0.02; x < 1; x += col === "front" ? 0.07 : 0.14) { T.rect(col, x, 0, 0.020, 0.82, rgba(acc, 0.55)); A.rect(col, x, 0, 0.05, 1, rgba(acc, 0.45)); }
      T.rect("front", 0.480, 0, 0.040, cut === "polo" ? 0.27 : 0.93, tone(top, -0.07)); for (let i = 0; i < (cut === "polo" ? 2 : 6); i++) T.dot("front", 0.5, 0.115 + i * 0.105, 0.0085, cut === "polo" ? "#efece2" : lo2);
      if (c.print) { cloth(T, c.print); T.rect("front", 0.497, 0.08, 0.006, 0.85, lo); }
      if (c.open) { T.poly("front", [[0.33, 0], [0.67, 0], [0.53, c.open === 2 ? 0.80 : 0.46], [0.47, c.open === 2 ? 0.80 : 0.46]], c.open === 2 && c.collar != null ? uc : skinCss); for (const s of [-1, 1]) T.poly("front", [[0.5 + s * 0.17, 0], [0.5 + s * 0.29, 0], [0.5 + s * 0.24, 0.20], [0.5 + s * 0.10, 0.24]], hi); }
      if (cut === "shirt" && !c.mark && !c.print) mark(T, 3); mark(T, c.mark);
      A.fill(tc); if (c.print) cloth(A, c.print); if (c.stripe) for (const col of ALL3) for (let x = 0.05; x < 1; x += 0.16) A.rect(col, x, 0, 0.05, 1, rgba(acc, 0.45)); for (const col of ALL3) { if (c.long) A.rect(col, 0, 0.90, 1, 0.08, lo); }
      return done(Object.assign({ torso: 1, legs: 1 }, c.long ? { arms: 1 } : { sleeves: "short" }));
    }
    A.fill(tc); if (c.print) { cloth(T, c.print); cloth(A, c.print); } mark(T, c.mark); emblem(T, c.mark);
    return done(c.skirtc != null ? skirted({ torso: 1, sleeves: "short" }) : { torso: 1, legs: 1, sleeves: "short" });
  };
  const CREW_CUTS = { work: 1, check: 1, braces: 1, hoodie: 1, coat: 1, western: 1, silk: 1, varsity: 1, puffer: 1, track: 1, suit: 1 };
  const lerpN2 = (a, b, t) => a + (b - a) * t;
  const TRADE_KEY = ["cut", "torso", "collar", "legs", "accent", "wear", "mark", "tie", "denim", "cargo", "bands", "oil", "dust", "skirt", "stripe", "long", "rolled", "garter", "piping", "brass", "comb", "up", "sheer", "print", "num", "shorts", "legg", "skirtc", "tights", "len", "flare", "shine", "socks", "open", "tr", "yoke", "pipe", "plaid", "rose", "jean", "jkt", "jhex", "tee"];

  // TRACK JACKET + TRACK PANTS. The stripe is ONE line: flank of the jacket,
  // the side of the sleeve (shoulder to cuff, both lofted segments read the
  // same column so it never breaks at the elbow) and the side of the leg.
  // The zip collar is the collar BAND itself (yokeCanvas samples the dark
  // collar at the throat); the zip pull hangs just below it where it is seen.
  PAINT.tracksuit = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x2bb673;
    const white = hx((c && c.stripe != null) ? c.stripe : 0xeef3f7);
    const T = P.T, A = P.A, L = P.L, bc = hx(body), rib = tone(body, -0.35);
    T.fill(bc);
    T.rect("front", 0.3, 0, 0.4, 0.06, tone(body, -0.3));           // zip collar (worn by the collar band)
    T.rect("front", 0.485, 0, 0.03, TORSO_ROW.hem, white);          // zipper line, collar to hem
    T.rect("front", 0.475, 0.12, 0.05, 0.05, "#aab4ba");            // zip pull, under the collar band
    T.rect("side", 0.38, 0, 0.24, 1, white);                        // side stripe down the flank
    hemBand(T, rib);                                                // elastic hem, above the tuck
    T.shade();
    A.fill(bc); A.rect("side", 0.38, 0, 0.24, 0.88, white);
    for (const col of ["front", "back", "side"]) A.rect(col, 0, 0.88, 1, 0.08, rib);   // elastic cuff, all round
    A.shade();
    L.fill(hx((c && c.legs != null) ? c.legs : 0x20242c));
    L.rect("side", 0.38, 0, 0.24, 1, white);
    L.shade();
    return { out: 1, torso: 1, arms: 1, legs: 1 };
  };

  // STREET BASICS — the floor: collar line + tiny chest print + waistband,
  // tinted to the wearer's own shirt color (cached per hex — the civvie
  // palette is small, so a dozen shared sets dress the whole street).
  // A PLAIN SHIRT reads as a shirt because of its SEAMS, not a billboard:
  // a soft crew collar, a centre placket, a low hem — all subtle tones of
  // the body color (no high-contrast print, which on a tan body read as a
  // random dark patch). Structure from quiet seams; the rest is the gradient.
  PAINT.basics = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x8a939c;
    const T = P.T, A = P.A, bc = hx(body);
    T.fill(bc);
    // the crew rib is worn by the COLLAR BAND (yokeCanvas samples this tone at
    // the throat); no placket — a crew-neck shirt has none, and the old seam
    // down the sternum read as a zip on a tee.
    T.poly("front", [[0.36, 0], [0.64, 0], [0.5, 0.15]], tone(body, -0.22));
    hemBand(T, tone(body, -0.2));                                   // hem, above the tuck
    T.shade();
    A.fill(bc); A.rect("front", 0, 0.9, 1, 0.06, tone(body, -0.18)); A.rect("side", 0, 0.9, 1, 0.06, tone(body, -0.18)); A.shade(); // sleeve cuff
    return { torso: 1, arms: 1 };                                   // legs keep their own flat color
  };

  // ============================================================
  //  STREETWEAR / WORKWEAR / SERVICE / DRESSES — the new garment painters.
  //  Each follows the scrubs/ems structure: fill base, paint the structure,
  //  shade(), return which parts it painted. colors.torso overrides the base.
  // ============================================================

  // HOODIE — kangaroo pocket + drawstrings + a hood lump at the neck.
  PAINT.hoodie = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x7a4a3a, bc = hx(body);
    const T = P.T, A = P.A, hoodLo = tone(body, -0.22);
    // ON THE SHAPED BODY. The old layout was a box's: a hood slab across the
    // whole top of the chest (under the collar band now, so all that showed
    // was a dark stripe), drawstring tips at the TOP of the strings, and a
    // pocket and ribbed hem at 0.6-1.0, half of which sat inside the trousers.
    const rib = tone(body, -0.3), seam = tone(body, -0.34);
    T.fill(bc);
    // the hood's two edges cross at the throat: a V of hood lining that the
    // collar band continues round the neck (it samples this tone at the top)
    T.poly("front", [[0.2, 0], [0.8, 0], [0.56, 0.22], [0.44, 0.22]], hoodLo);
    // the hood lying on the upper back, rounded, with its centre seam
    T.poly("back", [[0.14, 0], [0.86, 0], [0.82, 0.24], [0.64, 0.36], [0.36, 0.36], [0.18, 0.24]], hoodLo);
    T.rect("back", 0.49, 0, 0.02, 0.35, tone(body, -0.36));
    // drawstrings out of the hood eyelets, aglets at the ENDS
    T.rect("front", 0.43, 0.19, 0.018, 0.17, "#d9d3c4");
    T.rect("front", 0.552, 0.19, 0.018, 0.17, "#d9d3c4");
    T.rect("front", 0.426, 0.35, 0.026, 0.03, "#e9e4d8");
    T.rect("front", 0.548, 0.35, 0.026, 0.03, "#e9e4d8");
    // KANGAROO POCKET on the belly, just above the ribbed hem: one panel, a
    // top seam, and the two slanted hand openings that make it read
    const hem = (c && c.kid) ? TORSO_ROW.kidHem : TORSO_ROW.hem;     // a child's tucks in higher
    const pT = (c && c.kid) ? 0.46 : 0.52, pB = hem;
    T.poly("front", [[0.3, pT], [0.7, pT], [0.79, pB], [0.21, pB]], tone(body, -0.07));
    T.rect("front", 0.3, pT, 0.4, 0.02, seam);
    T.poly("front", [[0.3, pT], [0.33, pT], [0.24, pB], [0.21, pB]], seam);
    T.poly("front", [[0.7, pT], [0.67, pT], [0.76, pB], [0.79, pB]], seam);
    hemBand(T, rib, hem);                                          // ribbed hem, above the tuck
    T.shade();
    A.fill(bc); for (const col of ["front", "back", "side"]) A.rect(col, 0, 0.88, 1, 0.09, rib); A.shade(); // ribbed cuff, all round
    return { out: 1, torso: 1, arms: 1, hood: { hex: body } };
  };

  // WIFEBEATER — a ribbed white tank/undershirt: wide shoulder straps, a low
  // scoop neckline, and open armholes so the SHOULDERS AND ARMS READ AS BARE
  // SKIN, not sleeves. Every other garment here paints the arm ROW the same
  // hex as the torso (a sleeve matching the shirt) — that's exactly wrong for
  // a tank top, and simply NOT painting the arm row wouldn't give skin either
  // (an unpainted arm falls back to whatever flat "arms" color the wearer's
  // rig was first built/dressed with, e.g. a prior outfit's sleeve color —
  // see clothes.js's dress()/restore() pair). So this is the one painter that
  // deliberately fills the ARM row with a skin tone. The atlas is SHARED by
  // every wearer of this outfit (one canvas → one material, the whole point
  // of the atlas cache), so it can't know any individual wearer's own skin
  // tone — this paints one plausible mid tone as the closest the shared-atlas
  // architecture allows; outfits.js's flat-fallback path also carries the
  // same tone in colors.arms in case this painter is ever unavailable.
  PAINT.wifebeater = function (P, c) {
    const white = (c && c.torso != null) ? c.torso : 0xeae8e1;   // clean off-white ribbed cotton
    const skin = (c && c.skin != null) ? c.skin : 0xcf9a72;
    const T = P.T;
    paintRibbedTank(T, white, skin, 1.0);
    // Clean stitched hem above the trouser waistband
    // bare arms, full length: the wearer's OWN flat skin (sleeves "none"), so
    // his ink shows on them; bareNeck hides the raised collar band.
    return { torso: 1, yoke: skin, sleeves: "none", fp: 2, bareNeck: 1 };
  };

  // ---- STREET JACKETS, cut for the shaped body -----------------------------
  // All three are TAILORED (parts.fp: the front in body units, see TAILORING)
  // and hem where the body really stops showing: the torso tucks into the
  // pelvis from ~0.82, so the old hems at 0.9 were painted inside the
  // trousers. The hem sits on TORSO_ROW.hem; the collar is the COLLAR BAND's
  // (neck.band), which is the only place a collar can be seen now.
  // PUFFER — quilted channels that follow the body down to a ribbed hem, a zip.
  PAINT.puffer = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x223a55, bc = hx(body);
    const T = P.T, A = P.A, seam = tone(body, -0.3);
    const hem = TORSO_ROW.hem;
    // Each down chamber curves from its stitched trough into a broad crest.
    function quilt(start, step, stop, row) {
      const height = row[1] - row[0];
      for (let y = start; y < stop; y += step) {
        const y0 = row[0] + y * height;
        const g = P.ctx.createLinearGradient(0, y0, 0, y0 + step * height);
        g.addColorStop(0, seam); g.addColorStop(0.10, bc);
        g.addColorStop(0.27, tone(body, 0.115)); g.addColorStop(0.60, bc);
        g.addColorStop(0.90, tone(body, -0.10)); g.addColorStop(1, seam);
        P.ctx.fillStyle = g;
        P.ctx.fillRect(row[2], y0, COLS.side[1], Math.min(step, 1 - y) * height);
      }
    }
    T.fill(bc);
    quilt(0.10, hem / 5, hem - 0.05, ROWS.torso);
    hemBand(T, tone(body, -0.16), hem, TORSO_ROW.hemH);            // the ribbed hem
    T.rect("front", fx(-0.012), 0, 0.024, hem + TORSO_ROW.hemH, seam);                // the zip
    T.shade();
    A.fill(bc);
    quilt(0.12, 0.16, 0.9, ROWS.arm);
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.92, 1, 0.08, tone(body, -0.16));   // the cuff
    A.shade();
    return { out: 1, torso: 1, arms: 1, fp: 1, neck: { fp: 1, band: tone2(body, -0.12) } };   // the stand collar
  };

  // DENIM JACKET — placket and shank buttons, the two chest flap pockets, the
  // pointed yoke seam, contrast stitching, a waistband hem.
  PAINT.denim_jacket = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x3c5a7a, bc = hx(body);
    const T = P.T, A = P.A, stitch = "#d8b87a", dk = tone(body, -0.22);
    const hem = TORSO_ROW.hem;
    T.fill(bc);
    T.poly("front", fpts([[-0.5, 0.2], [-0.05, 0.2], [0, 0.24], [0.05, 0.2], [0.5, 0.2], [0.5, 0.212], [0.05, 0.212], [0, 0.252], [-0.05, 0.212], [-0.5, 0.212]]), stitch);  // the yoke seam
    T.rect("front", fx(-0.018), 0.08, 0.036, hem - 0.08, dk);        // the placket
    for (let i = 0; i < 5; i++) T.dot("front", fx(0), 0.14 + i * (hem - 0.14) / 5, 0.012, "#c9cdd2");
    for (const s of [1, -1]) {                                       // chest pockets, flap + stitch
      const x0 = s > 0 ? 0.1 : -0.3;
      T.rect("front", fx(x0), 0.26, 0.2, 0.15, dk);
      T.poly("front", fpts([[x0, 0.26], [x0 + 0.2, 0.26], [x0 + 0.2, 0.3], [x0 + 0.1, 0.33], [x0, 0.3]]), tone(body, -0.1));
      T.rect("front", fx(x0), 0.26, 0.2, 0.01, stitch);
    }
    hemBand(T, dk, hem, TORSO_ROW.hemH);                             // the waistband
    hemBand(T, stitch, hem, 0.01);
    T.shade();
    A.fill(bc);
    for (const col of ["front", "side", "back"]) { A.rect(col, 0, 0.9, 1, 0.1, dk); A.rect(col, 0, 0.9, 1, 0.012, stitch); }   // the buttoned cuff
    A.shade();
    return { out: 1, torso: 1, arms: 1, fp: 1, neck: { fp: 1, band: tone2(body, -0.18), open: 1 } };
  };

  // Twill work coat with a corduroy collar, a chest patch and two
  // oversized lower patch pockets. The stitching follows the pocket edges.
  PAINT.chore = function (P, c) {
    const T = P.T, A = P.A, body = c.torso, cord = c.collar, hem = TORSO_ROW.hem;
    const dk = tone(body, -0.24), stitch = "#a89773";
    T.fill(hx(body)); A.fill(hx(body));
    T.rect("front", fx(-0.026), 0.06, 0.052, hem-0.06, dk);
    for (let i = 0; i < 5; ++i) T.dot("front", fx(0), 0.16+i*0.15, 0.013, "#b49763");
    for (const side of [-1,1]) {
      T.poly("front", fpts([[0,0.11],[side*0.17,0],[side*0.29,0.16],[side*0.08,0.13]]), hx(cord));
      const x = side < 0 ? -0.42 : 0.10;
      T.rect("front", fx(x), 0.54, 0.32, 0.28, dk);
      T.rect("front", fx(x+0.01), 0.56, 0.30, 0.25, tone(body, 0.04));
      T.rect("front", fx(x), 0.56, 0.32, 0.009, stitch);
    }
    T.rect("front", fx(0.12), 0.23, 0.21, 0.19, dk);
    T.rect("front", fx(0.12), 0.24, 0.21, 0.01, stitch);
    T.rect("front", fx(0.16), 0.25, 0.015, 0.16, "#b49763");
    hemBand(T, dk, hem, TORSO_ROW.hemH); hemBand(T, stitch, hem, 0.009);
    for (const col of ["front","side","back"]) {
      A.rect(col, 0, 0.9, 1, 0.10, hx(cord)); A.rect(col, 0, 0.9, 1, 0.014, stitch);
    }
    A.shade(); T.shade();
    return { out: 1, torso: 1, arms: 1, fp: 1, neck: { fp: 1, band: cord, open: 1 } };
  };

  // VARSITY — wool body, CONTRAST sleeves, snap placket, striped rib knit at
  // the collar, cuffs and hem. (No chest letter: that would be invented text.)
  PAINT.varsity = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x6e1f2b, sleeve = (c && c.collar != null) ? c.collar : 0xeae6dc;
    const T = P.T, A = P.A, bc = hx(body), sc = hx(sleeve), rib = tone(body, -0.2);
    const hem = TORSO_ROW.hem;
    T.fill(bc);
    T.rect("front", fx(-0.012), 0, 0.024, hem, "#d8c98a");         // the snap placket
    for (let i = 0; i < 5; i++) T.dot("front", fx(0), 0.12 + i * (hem - 0.12) / 5, 0.012, "#e6dcb0");
    hemBand(T, rib, hem, TORSO_ROW.hemH);                            // striped rib hem
    hemBand(T, sc, hem + 0.02, 0.012); hemBand(T, sc, hem + 0.042, 0.012);
    T.shade();
    A.fill(sc);
    for (const col of ["front", "side", "back"]) { A.rect(col, 0, 0.9, 1, 0.1, rib); A.rect(col, 0, 0.93, 1, 0.012, sc); }   // rib cuffs
    A.shade();
    return { out: 1, torso: 1, arms: 1, fp: 1, neck: { fp: 1, band: tone2(body, -0.2) } };
  };

  // ============================================================
  //  MONEY FITS — the three boutique looks that had NO painter at all and so
  //  rendered as one flat tint per region: leather, designer, tactical. A $520
  //  jacket drawn as a solid brown box is the same failure as the collar slab —
  //  geometry with no garment on it. Every colour is read from the CAT record
  //  (city/outfits.js) so the record and the paint keep ONE source; nothing
  //  here invents a hex the wardrobe cannot see.
  // ============================================================

  // LEATHER — a waist-length moto jacket (its shell's swept front hem IS the
  // right length) hanging open over a tee. TAILORED (parts.fp): the shell's
  // front in body units — open at the neck so the tee's crew collar (the
  // collar band) shows, the asymmetric zip on the wearer's left, revers, slant
  // pockets, the waistband just above the hem. The pelvis wears the torso rows
  // below the trouser top (applyClothes), so the trousers are painted there.
  PAINT.leather = function (P, c) {
    const hide = (c && c.torso != null) ? c.torso : 0x241c18;
    const trim = (c && c.collar != null) ? c.collar : tone2(hide, -0.4);
    const legHex = (c && c.legs != null) ? c.legs : 0x23262e;
    const T = P.T, J = P.J, A = P.A, L = P.L;
    const hc = hx(hide), seam = tone(hide, -0.36), edge = tone(hide, 0.2), zip = "#b9bdc4";
    const tee = tone2(hide, 0.52);                                  // the tee under it, derived off the hide
    T.fill(hx(tee));
    T.shade();
    J.fill(hc);
    const gT = 0.11, gB = 0.07;                                      // the open front: at the neck, at the hem
    J.poly("front", fpts([[-0.26, 0], [0.26, 0], [0.24, 0.085], [-0.24, 0.085]]), hx(trim));   // the stand collar
    J.rect("back", 0, 0, 1, 0.09, hx(trim));
    fboth(J, [[gT - 0.01, 0.07], [0.3, 0.1], [0.27, 0.36], [gB + 0.04, 0.46], [gT - 0.01, 0.3]], edge);   // the revers
    J.rect("front", fx(0.1), 0.34, 0.06, 0.44, tone(hide, 0.12));   // storm flap, off centre
    J.rect("front", fx(0.118), 0.34, 0.022, 0.44, zip);
    J.dot("front", fx(0.13), 0.37, 0.022, "#e2e6ea");               // the pull
    J.poly("front", fpts([[-0.4, 0.56], [-0.2, 0.5], [-0.2, 0.52], [-0.4, 0.58]]), zip);   // slant zip pockets
    J.poly("front", fpts([[0.22, 0.5], [0.4, 0.56], [0.4, 0.58], [0.22, 0.52]]), zip);
    for (const col of ["front", "back", "side"]) J.rect(col, 0, 0.7, 1, 0.3, tone(hide, -0.2));   // the belted waistband
    J.rect("front", fx(-0.45), 0.72, 0.1, 0.05, zip);               // its buckle
    J.rect("back", 0.15, 0.28, 0.7, 0.03, seam);                    // back yoke seam
    J.clear("cap", 0, 0, 1, 1);
    J.clearPoly("front", fpts([[-gT, 0], [gT, 0], [gB, 1], [-gB, 1]]));   // it hangs open
    J.shade();
    A.fill(hc);
    for (const col of ["front", "side"]) { A.rect(col, 0, 0.4, 1, 0.025, seam); A.rect(col, 0, 0.56, 1, 0.025, seam); }   // elbow panel
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.9, 1, 0.1, tone(hide, -0.22));   // the cuff
    A.rect("side", 0.6, 0.86, 0.1, 0.14, zip);                      // cuff zip
    A.shade();
    L.fill(hx(legHex));
    for (const col of ["front", "side", "back"]) L.rect(col, 0, 0.9, 1, 0.022, "rgba(0,0,0,0.22)");   // the break
    L.shade();
    return { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: { fp: 1, band: tone2(tee, -0.1) }, trousers: { hex: legHex } };
  };

  // DESIGNER — the statement piece. A two-tone luxe jacket worn open: the
  // house colour on the body, a METAL trim on the lapels, the seam between the
  // tones and the pockets, cream trousers with the same braid down the
  // outseam. No logo anywhere. TAILORED (parts.fp) like the suits; its lower
  // tone continues on the body under the shell's swept hem (see THE SKIRT).
  PAINT.designer = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x7a3df0;
    const gold = (c && c.collar != null) ? c.collar : 0xffd451;
    const legHex = (c && c.legs != null) ? c.legs : 0xe9e4da;
    const T = P.T, J = P.J, A = P.A, L = P.L;
    const bc = hx(body), gc = hx(gold), lo = tone(body, -0.3), hi = tone(body, 0.22);
    const shirt = tone2(legHex, 0.1);                               // the shirt matches the trouser cream
    T.fill(hx(shirt));
    T.rect("front", fx(-0.008), 0.2, 0.016, 0.6, tone(shirt, -0.16));   // placket
    // the coat's lower tone under the swept hem, open over the shirt
    const h0 = TAILOR.tHem;
    for (const col of ["side", "back"]) T.rect(col, 0, 0.62, 1, 0.38, lo);
    for (const s of [1, -1]) T.poly("front", fpts([[s * 0.13, h0], [s * 0.5, h0], [s * 0.5, 1], [s * 0.17, 1]]), lo);
    T.shade();
    J.fill(bc);
    const gT = TAILOR.neck, gB = 0.13;                               // worn open: the neck, the hem
    for (const col of ["front", "back", "side"]) {
      J.rect(col, 0, 0.55, 1, 0.45, lo);
      J.rect(col, 0, 0.535, 1, 0.03, gc);
      J.rect(col, 0, 0, 1, 0.06, hi);                               // shoulder highlight
    }
    fboth(J, [[gT - 0.02, 0.05], [0.33, 0.12], [0.37, 0.2], [0.29, 0.34], [gB + 0.03, 0.5], [gB, 0.5]], gc);   // the metal-trim lapels
    for (const s of [1, -1]) J.rect("front", fx(s > 0 ? 0.2 : -0.38), 0.66, 0.18, 0.035, gc);                  // trimmed pocket welts
    J.rect("back", 0, 0, 1, 0.08, gc);                              // trimmed back collar
    J.clear("cap", 0, 0, 1, 1);
    J.clearPoly("front", fpts([[-gT, 0], [gT, 0], [gT, 0.1], [gB, 1], [-gB, 1], [-gT, 0.1]]));
    J.shade();
    A.fill(bc);
    A.rect("front", 0, 0, 1, 0.08, hi); A.rect("side", 0, 0, 1, 0.08, hi);
    for (const col of ["front", "side", "back"]) { A.rect(col, 0, 0.6, 1, 0.4, lo); A.rect(col, 0, 0.585, 1, 0.03, gc); A.rect(col, 0, 0.93, 1, 0.07, gc); }   // two-tone sleeve, gold cuff
    A.shade();
    L.fill(hx(legHex));
    L.rect("side", 0.44, 0, 0.12, 1, gc);                           // the braid down the outseam
    L.rect("front", 0.49, 0.02, 0.02, 0.88, tone(legHex, -0.1));    // crease
    for (const col of ["front", "side", "back"]) L.rect(col, 0, 0.9, 1, 0.022, "rgba(0,0,0,0.18)");   // the break
    L.shade();
    return { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: { fp: 1, open: 1, band: tone2(shirt, -0.06) }, trousers: { hex: legHex } };
  };


  // TACTICAL — all-black professional kit. Deliberately NOT swat: no plate
  // carrier, no placards, no bulk shell. A slim softshell with a stand collar,
  // a chest harness of narrow webbing and gunmetal hardware, so the two read as
  // different jobs at a glance instead of two shades of the same dark smudge.
  PAINT.tactical = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x121418;
    const acc = (c && c.collar != null) ? c.collar : tone2(body, -0.35);
    const T = P.T, A = P.A, L = P.L;
    const bc = hx(body), web = tone(body, 0.22), lo = hx(acc), metal = "#7d858f";
    T.fill(bc);
    // (the stand collar is the yoke atlas round the neck; the painted collar
    //  band that sat here was under it)
    T.rect("front", 0.485, 0.07, 0.03, 0.93, tone(body, 0.3));      // centre zip
    T.dot("front", 0.5, 0.12, 0.022, metal);                        // zip pull
    // the harness: two narrow shoulder runs meeting a chest strap, plus one
    // waist run — webbing reads as a HARNESS only if the lines actually meet.
    T.poly("front", [[0.2, 0.02], [0.3, 0.02], [0.46, 0.5], [0.38, 0.52]], web);
    T.poly("front", [[0.8, 0.02], [0.7, 0.02], [0.54, 0.5], [0.62, 0.52]], web);
    T.rect("front", 0.36, 0.48, 0.28, 0.06, web);
    T.dot("front", 0.5, 0.51, 0.03, metal);                         // the buckle
    hemBand(T, web, TORSO_ROW.waist - 0.02, 0.05);                  // waist run, at the waist
    // the shoulder runs go over the top and down the back to the waist run
    T.poly("back", [[0.2, 0], [0.3, 0], [0.4, TORSO_ROW.waist], [0.32, TORSO_ROW.waist]], web);
    T.poly("back", [[0.8, 0], [0.7, 0], [0.6, TORSO_ROW.waist], [0.68, TORSO_ROW.waist]], web);
    T.rect("front", 0.1, 0.58, 0.18, 0.12, lo);                     // low utility pockets
    T.rect("front", 0.72, 0.58, 0.18, 0.12, lo);
    T.shade();
    A.fill(bc);
    A.rect("side", 0.16, 0.08, 0.68, 0.18, lo);                     // sleeve pocket, outside of the arm
    A.rect("side", 0.16, 0.08, 0.68, 0.03, web);
    A.rect("back", 0.16, 0.56, 0.68, 0.14, lo);                     // elbow panel, where it bends
    hemBand(A, web, 0.93, 0.05);                                    // cuff tab
    A.shade();
    const trou = (c && c.legs != null) ? c.legs : body;
    L.fill(hx(trou));
    L.rect("side", 0.24, 0.3, 0.52, 0.2, lo);                       // thigh pocket
    L.rect("side", 0.24, 0.3, 0.52, 0.04, web);
    L.rect("front", 0.16, 0.44, 0.68, 0.15, lo);                    // knee panel
    hemBand(L, tone(trou, -0.3), 0.92, 0.08);                       // into the boot
    L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // GRAPHIC TEE — solid tee + a bold centered graphic block (color via collar).
  PAINT.graphic_tee = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x1c1d22, gfx = (c && c.collar != null) ? c.collar : 0xd84a3a;
    // A TEE HAS SHORT SLEEVES. This one used to paint the whole arm row the
    // shirt colour with a cuff at the wrist, i.e. a long-sleeved "tee". The
    // skin below a sleeve is the WEARER's, which a shared atlas cannot know,
    // so the arms stay flat: `sleeves: "short"` has applyClothes hang the
    // rig's own flat short sleeve (garment colour to mid-bicep, own skin
    // below). The print sits on the CHEST (pecs ~0.45), not the belly, and
    // the hem above the tuck; the crew rib is worn by the collar band.
    const T = P.T, bc = hx(body), gc = hx(gfx);
    T.fill(bc);
    T.poly("front", [[0.37, 0], [0.63, 0], [0.5, 0.15]], tone(body, -0.25)); // crew neck
    T.rect("front", 0.3, 0.22, 0.4, 0.32, gc);                    // graphic field
    T.poly("front", [[0.5, 0.24], [0.66, 0.38], [0.5, 0.52], [0.34, 0.38]], tone(gfx, 0.3)); // a diamond motif
    T.dot("front", 0.5, 0.38, 0.05, bc);                          // negative-space center
    hemBand(T, tone(body, -0.2), TORSO_ROW.hem, 0.04);            // hem, above the tuck
    T.shade();
    return { out: 1, torso: 1, sleeves: "short" };
  };

  // COVERALLS — the mechanic's one-piece (jumpsuit): the same garment grammar
  // as the prison issue, in shop blue-grey. (Its blank white "name patch" and
  // the waist seam painted across the middle of the ribs are gone.)
  PAINT.coveralls = function (P, c) {
    const parts = jumpsuit(P, (c && c.torso != null) ? c.torso : 0x394a5a, {});
    // the day's oil: where he wipes his hands, kneels and leans under a car
    let n = 91; const rnd = () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 8) / 16777216; };
    const oil = (R, col, x, y, r) => { for (let i = 0; i < 5; i++) R.dot(col, x + (rnd() - 0.5) * r * 1.6, y + (rnd() - 0.5) * r, r * (0.3 + 0.45 * rnd()), "rgba(12,12,14," + (0.16 + 0.12 * rnd()).toFixed(2) + ")"); };
    if (!(c && c.clean)) { oil(P.T, "front", 0.30, 0.55, 0.14); oil(P.T, "front", 0.70, 0.40, 0.10); oil(P.T, "back", 0.5, 0.35, 0.30); oil(P.A, "front", 0.5, 0.78, 0.4); oil(P.A, "back", 0.5, 0.6, 0.4); oil(P.L, "front", 0.4, 0.20, 0.3); oil(P.L, "front", 0.5, 0.50, 0.34); oil(P.L, "side", 0.5, 0.15, 0.5); }
    return parts;
  };

  PAINT.wingsuit = function (P, c) {
    const parts = jumpsuit(P, (c && c.torso != null) ? c.torso : 0x1d2733, { panel: 0x2c3a4a }), t = hx((c && c.accent != null) ? c.accent : 0xe2561f);
    P.T.poly("front", [[0.06, 0.02], [0.20, 0.02], [0.47, 0.62], [0.40, 0.66]], t); P.T.poly("front", [[0.94, 0.02], [0.80, 0.02], [0.53, 0.62], [0.60, 0.66]], t); P.A.rect("side", 0, 0.80, 1, 0.05, t); return parts;
  };

  // CHEF — white double-breasted jacket + a colored neckerchief.
  PAINT.chef = function (P, c) {
    const white = "#f0efe9", lo = "#dcdbd2";
    const T = P.T, A = P.A, kerch = (c && c.collar != null) ? c.collar : 0x9a2a2a;
    T.fill(white);
    // the double-breasted front: the wrap panel crosses to the wearer's side,
    // two columns of cloth knot buttons down to the waist
    T.poly("front", [[0.36, 0.1], [0.62, 0.1], [0.62, 1], [0.36, 1]], lo);
    T.poly("front", [[0.37, 0.1], [0.62, 0.1], [0.62, 1], [0.38, 1]], white);
    T.rect("front", 0.36, 0.1, 0.012, 0.9, tone(0xf0efe9, -0.2));                 // the wrap edge
    for (let i = 0; i < 4; i++) { T.dot("front", 0.43, 0.2 + i * 0.16, 0.02, lo); T.dot("front", 0.57, 0.2 + i * 0.16, 0.02, lo); }
    T.poly("front", [[0.34, 0], [0.5, 0.12], [0.66, 0]], hx(kerch)); // neckerchief at the throat
    T.rect("front", 0.66, 0.26, 0.16, 0.015, lo);                    // thermometer / pen pocket slit
    T.shade();
    A.fill(white);
    hemBand(A, lo, 0.84, 0.03); hemBand(A, lo, 0.97, 0.03);          // turned-back cuffs
    A.shade();
    // a kitchen's checked trousers
    P.L.fill("#d9d9d4"); for (const col of ["front", "back", "side"]) { const nx = col === "side" ? 4 : 8; for (let i = 0; i < nx; i++) P.L.rect(col, i / nx, 0, 0.5 / nx, 1, "rgba(24,26,32,0.42)"); for (let y = 0; y < 1; y += 0.05) P.L.rect(col, 0, y, 1, 0.025, "rgba(24,26,32,0.42)"); } P.L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // BANK TELLER: shirt sleeves held by garters, a waistcoat, a tie, a pressed
  // crease: a man who counts other people's money all day.
  PAINT.teller = function (P, c) {
    const vest = (c && c.torso != null) ? c.torso : 0x2d3340, tie = (c && c.accent != null) ? c.accent : 0x1f5a44, legs = (c && c.legs != null) ? c.legs : 0x2d3340, T = P.T, A = P.A, L = P.L, vc = hx(vest), sh = "#eef0ee";
    T.fill(vc); T.poly("front", [[0.27, 0], [0.73, 0], [0.5, 0.46]], sh); paintTie(T, tie, 0, 1);
    for (let i = 0; i < 4; i++) T.dot("front", 0.5, 0.49 + i * 0.075, 0.012, "#c9b26a"); for (const s of [-1, 1]) { T.rect("front", 0.5 + s * 0.24 - 0.06, 0.60, 0.12, 0.016, tone(vest, -0.4)); T.poly("front", [[0.5 + s * 0.23, 0], [0.5 + s * 0.245, 0], [0.5 + s * 0.015, 0.47], [0.5, 0.46]], tone(vest, -0.35)); } T.rect("side", 0, 0, 1, 0.10, sh); T.rect("back", 0.35, 0.66, 0.30, 0.03, tone(vest, -0.3)); T.poly("back", [[0, 0], [1, 0], [1, 0.05], [0, 0.05]], sh);
    A.fill(sh); for (const col of ["front", "back", "side"]) { A.rect(col, 0, 0.36, 1, 0.045, "#2a2c33"); A.rect(col, 0, 0.90, 1, 0.10, "#d6dad8"); A.rect(col, 0, 0.90, 1, 0.012, "#b9bfbd"); }
    L.fill(hx(legs)); L.rect("front", 0.49, 0.02, 0.02, 0.88, tone(legs, 0.14)); L.rect("side", 0.49, 0, 0.02, 1, tone(legs, -0.2));
    T.shade(); A.shade(); L.shade();
    const parts = { torso: 1, arms: 1, legs: 1 }; if (neckV2()) parts.neck = { tie: tie, w: 0.065 }; return parts;
  };

  // WAITER — black jacket over a black waistcoat, white shirt, black bow tie:
  // the suit cut (formalTorso), buttoned higher at the neck (close).
  PAINT.waiter = function (P, c) {
    const legs = 0x141519;
    const neck = formalTorso(P.T, P.J, 0x16171c, "rgb(30,31,37)", { bow: true, close: true, lapelType: "notch", vest: 0x141519, ctx: P.ctx });
    formalLimbs(P.A, P.L, 0x16171c, legs, false, { ctx: P.ctx });
    return { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: neck, skirt: { hex: 0x16171c }, trousers: { hex: legs } };
  };

  // PILOT — crisp white shirt, black tie, gold-barred EPAULETTES on the
  // shoulder straps (the shoulder tops: the front column's top rows out past
  // the collar, and the side column's), the wings over the left pocket.
  PAINT.pilot = function (P, c) {
    const white = "#eef0f2", lo = "#d6d9dd", gold = "#e8c454", strap = "#1a1c24";
    const T = P.T, A = P.A, L = P.L;
    T.fill(white);
    T.rect("front", fx(-0.012), 0.08, 0.024, TAILOR.tBelt - 0.08, lo);      // placket
    for (const s of [1, -1]) {
      const x0 = s > 0 ? 0.25 : -0.45;
      T.rect("front", fx(x0), 0.02, 0.2, 0.085, strap);                       // the strap, seen from the front
      for (let i = 0; i < 4; i++) T.rect("front", fx(x0 + 0.03 + i * 0.04), 0.03, 0.018, 0.065, gold);   // four bars: captain
    }
    T.rect("side", 0.3, 0, 0.4, 0.1, strap);
    for (let i = 0; i < 4; i++) T.rect("side", 0.33, 0.012 + i * 0.022, 0.34, 0.01, gold);
    T.rect("front", fx(0.13), 0.33, 0.17, 0.12, lo);                        // the left pocket…
    T.poly("front", fpts([[0.12, 0.29], [0.215, 0.275], [0.31, 0.29], [0.215, 0.305]]), gold);   // …and the wings over it
    paintTie(T, 0x15161c, TAILOR.tBelt - 0.025, 0);
    T.shade();
    A.fill(white);
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.93, 1, 0.07, lo);   // the cuff
    A.shade();
    const legHex = (c && c.legs != null) ? c.legs : 0x1a1c24;
    L.fill(hx(legHex)); L.rect("side", 0.46, 0, 0.08, 1, "#0d0e12");          // slacks with a braid
    L.rect("front", 0.49, 0.02, 0.02, 0.88, tone(legHex, 0.12));
    L.shade();
    return { torso: 1, arms: 1, legs: 1, fp: 1, neck: { tie: 0x15161c, fp: 1 } };
  };

  // ============================================================
  //  ROLE READS — compact uniforms for jobs that already exist in the world.
  //  They deliberately reuse the same four atlas rows and existing cap slot;
  //  no special rig, prop tree, or per-biome dresser is introduced here.
  // ============================================================
  PAINT.mailman = function (P, c) {
    const blue = (c && c.torso != null) ? c.torso : 0x3a6a96, dark = tone(blue, -0.3);
    const T = P.T, A = P.A, L = P.L;
    T.fill(hx(blue));
    T.rect("front", 0.49, 0.07, 0.02, 0.93, dark);                             // button placket
    flapPocket(T, "front", 0.12, WORK_ROW.pocket, 0.22, 0.14, blue);
    flapPocket(T, "front", 0.66, WORK_ROW.pocket, 0.22, 0.14, blue);
    // (the bag and its strap are entities/wornkit.js's)
    T.shade();
    A.fill(hx(blue));
    A.rect("side", 0.2, 0.08, 0.6, 0.16, dark);                                // shoulder patch, outside of the sleeve
    limbHem(A, 0.92, blue);
    A.shade();
    const trou = (c && c.legs != null) ? c.legs : 0x2f4a6b;
    L.fill(hx(trou)); L.rect("side", 0.4, 0, 0.2, 0.94, dark); limbHem(L, 0.94, trou); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  PAINT.janitor = function (P, c) {
    const grey = (c && c.torso != null) ? c.torso : 0x4a5560, lo = tone(grey, -0.25);
    const T = P.T, A = P.A, L = P.L;
    T.fill(hx(grey)); T.rect("front", 0.485, 0.07, 0.03, 0.93, lo);
    flapPocket(T, "front", 0.12, WORK_ROW.pocket, 0.23, 0.15, grey);
    flapPocket(T, "front", 0.65, WORK_ROW.pocket, 0.23, 0.15, grey);
    T.shade();
    A.fill(hx(grey)); limbHem(A, 0.92, grey); A.shade();
    const trou = (c && c.legs != null) ? c.legs : 0x3a3f46;
    L.fill(hx(trou)); L.rect("front", 0.18, 0.44, 0.64, 0.14, tone(trou, -0.18)); limbHem(L, 0.94, trou); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  PAINT.valet = function (P, c) {
    const red = (c && c.torso != null) ? c.torso : 0x8a1f24;
    // TAILORED: a red waistcoat (V to mid-chest, brass buttons, points at the
    // hem) over a white shirt and black tie; shirt sleeves with a cuff
    const T = P.T, A = P.A, L = P.L, rc = hx(red), hem = 0.815;
    T.fill("#eceae4");
    paintTie(T, 0x17191f, 0.36, 0.17);
    for (const col of ["side", "back"]) T.rect(col, 0, 0.12, 1, hem - 0.12, col === "back" ? tone(red, -0.25) : rc);
    for (const s of [1, -1]) T.poly("front", fpts([[s * 0.17, 0], [s * 0.5, 0], [s * 0.5, hem], [s * 0.1, hem], [s * 0.05, hem + 0.05], [0, hem], [0, 0.36]]), rc);
    T.rect("front", fx(-0.004), 0.36, 0.008, hem - 0.36, tone(red, -0.35));
    for (let i = 0; i < 4; i++) T.dot("front", fx(0), 0.42 + i * (hem - 0.46) / 3, 0.013, "#e8c454");
    T.shade();
    A.fill("#eceae4");
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.93, 1, 0.07, "#d6d4cc");
    A.shade();
    L.fill(hx((c && c.legs != null) ? c.legs : 0x16171c)); L.shade();
    return { torso: 1, arms: 1, legs: 1, fp: 1, neck: { tie: 0x17191f, fp: 1, band: 0xeceae4 } };
  };

  PAINT.busdriver = function (P, c) {
    const teal = (c && c.torso != null) ? c.torso : 0x2f5a6b, lo = tone(teal, -0.3);
    const T = P.T, A = P.A, L = P.L;
    T.fill(hx(teal)); T.rect("front", 0.49, 0.07, 0.02, 0.93, lo);             // button placket
    T.rect("front", 0.1, 0, 0.16, 0.1, tone(teal, 0.14)); T.rect("front", 0.74, 0, 0.16, 0.1, tone(teal, 0.14));   // epaulettes
    flapPocket(T, "front", 0.14, WORK_ROW.pocket, 0.2, 0.13, teal);
    flapPocket(T, "front", 0.66, WORK_ROW.pocket, 0.2, 0.13, teal);
    T.shade();
    A.fill(hx(teal)); A.rect("side", 0.16, 0.08, 0.68, 0.16, lo); limbHem(A, 0.92, teal); A.shade();   // transit patch, outside
    const trou = (c && c.legs != null) ? c.legs : 0x24304a;
    L.fill(hx(trou)); L.rect("front", 0.49, 0, 0.02, 0.92, tone(trou, -0.14)); limbHem(L, 0.95, trou); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // blaze orange (no tape: a hunting vest) over a woodland camo shirt
  PAINT.hunter = function (P, c) {
    const field = (c && c.torso != null) ? c.torso : 0x465038, orange = (c && c.collar != null) ? c.collar : 0xe86d16;
    const chips = [0x303a28, 0x5c6344, 0x756447, 0x3b432e];
    function camo(R, n, base) {
      R.fill(hx(base)); let s = 0x51f15e ^ base;
      const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
      for (const col of ["front", "back", "side", "cap"]) for (let i = 0; i < n; i++) R.rect(col, rnd(), rnd(), 0.1 + rnd() * 0.16, 0.05 + rnd() * 0.1, hx(chips[(rnd() * chips.length) | 0]));
    }
    const legs = (c && c.legs != null) ? c.legs : 0x4a4d32;
    const parts = workVest(P, { vest: orange, shirt: field, legs, under: function (R) { camo(R, R === P.T ? 15 : 8, field); } });
    const T = P.T, L = P.L;
    flapPocket(T, "front", 0.1, 0.5, 0.3, 0.2, orange); flapPocket(T, "front", 0.6, 0.5, 0.3, 0.2, orange);   // vest pockets
    camo(L, 10, legs);
    L.rect("side", 0.16, 0.26, 0.68, 0.2, "rgba(0,0,0,0.22)"); L.rect("side", 0.16, 0.26, 0.68, 0.035, "rgba(0,0,0,0.38)");   // cargo pocket
    hemBand(L, "rgba(0,0,0,0.3)", 0.92, 0.08);
    L.shade();
    return parts;
  };

  PAINT.ranger = function (P, c) {
    const khaki = (c && c.torso != null) ? c.torso : 0xb19a6a, green = (c && c.collar != null) ? c.collar : 0x4a5835;
    const T = P.T, A = P.A, L = P.L;
    T.fill(hx(khaki)); T.rect("front", 0.49, 0.07, 0.02, 0.93, tone(khaki, -0.25));
    T.rect("front", 0.1, 0, 0.16, 0.1, hx(green)); T.rect("front", 0.74, 0, 0.16, 0.1, hx(green));   // epaulettes
    flapPocket(T, "front", 0.13, WORK_ROW.pocket + 0.02, 0.23, 0.14, khaki);
    flapPocket(T, "front", 0.64, WORK_ROW.pocket + 0.02, 0.23, 0.14, khaki);
    T.poly("front", [[0.22, 0.13], [0.30, 0.13], [0.30, 0.19], [0.26, 0.225], [0.22, 0.19]], "#d9b94f");   // the badge over the pocket
    T.shade();
    A.fill(hx(khaki)); A.rect("side", 0.2, 0.07, 0.6, 0.18, hx(green)); limbHem(A, 0.92, khaki); A.shade();   // arm patch, outside
    const trou = (c && c.legs != null) ? c.legs : 0x3f4b2e;
    L.fill(hx(trou)); L.rect("side", 0.47, 0, 0.06, 1, tone(trou, -0.2)); limbHem(L, 0.95, trou); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  PAINT.hiker = function (P, c) {
    const shell = (c && c.torso != null) ? c.torso : 0xb94f2f, dark = (c && c.collar != null) ? c.collar : 0x27313a;
    const T = P.T, A = P.A, L = P.L;
    T.fill(hx(shell));
    hemBand(T, hx(dark), 0, 0.22);                                              // two-tone shoulders
    T.rect("front", 0.48, 0.07, 0.04, 0.93, tone(shell, -0.38));                // zip
    T.rect("front", 0.1, 0.5, 0.28, 0.18, tone(shell, -0.2)); T.rect("front", 0.62, 0.5, 0.28, 0.18, tone(shell, -0.2));   // hand pockets
    hemBand(T, tone(shell, -0.3), TORSO_ROW.waist - 0.01, 0.03);               // drawcord hem
    T.shade();
    A.fill(hx(shell)); hemBand(A, hx(dark), 0, 0.28); hemBand(A, hx(dark), 0.9, 0.1); A.shade();
    const trou = (c && c.legs != null) ? c.legs : 0x3d4650;
    L.fill(hx(trou)); L.rect("side", 0.18, 0.3, 0.64, 0.2, hx(dark)); L.rect("front", 0.14, 0.44, 0.72, 0.14, tone(dark, 0.12));
    limbHem(L, 0.94, trou); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // plaid work shirt under denim bib overalls (straps crossed on the back)
  PAINT.farmer = function (P, c) {
    const shirt = (c && c.torso != null) ? c.torso : 0x76543a, denim = (c && c.legs != null) ? c.legs : 0x3d5872;
    const T = P.T, A = P.A, L = P.L, dc = hx(denim);
    T.fill(hx(shirt));
    for (const x of [0.2, 0.5, 0.8]) for (const col of ["front", "back", "side"]) T.rect(col, x, 0, 0.035, 1, tone(shirt, -0.22));
    for (const y of [0.22, 0.5, 0.78]) hemBand(T, tone(shirt, 0.18), y, 0.03);
    T.rect("front", 0.2, 0.34, 0.6, 0.66, dc);                                  // the bib
    T.rect("front", 0.19, 0, 0.1, 0.36, dc); T.rect("front", 0.71, 0, 0.1, 0.36, dc);   // straps
    T.rect("front", 0.2, 0.33, 0.07, 0.04, "#b9a26a"); T.rect("front", 0.73, 0.33, 0.07, 0.04, "#b9a26a");   // buckles
    T.rect("front", 0.36, 0.42, 0.28, 0.18, tone(denim, -0.16));               // bib pocket
    T.poly("back", [[0.2, 0], [0.32, 0], [0.62, 0.5], [0.5, 0.5]], dc);        // straps crossed behind
    T.poly("back", [[0.8, 0], [0.68, 0], [0.38, 0.5], [0.5, 0.5]], dc);
    T.rect("back", 0.28, 0.5, 0.44, 0.5, dc);
    T.rect("side", 0, 0.62, 1, 0.38, dc);                                       // the overall's sides under the arm
    T.shade();
    A.fill(hx(shirt)); hemBand(A, tone(shirt, -0.2), 0.72, 0.06); A.shade();    // sleeves rolled
    L.fill(dc); L.rect("front", 0.16, 0.44, 0.68, 0.15, tone(denim, -0.2)); limbHem(L, 0.94, denim); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // oilskin bib trousers over a navy knit, straps crossed behind, sea boots
  PAINT.fisherman = function (P, c) {
    const knit = (c && c.torso != null) ? c.torso : 0x283d50, oil = (c && c.collar != null) ? c.collar : 0xe1bd45;
    const T = P.T, A = P.A, L = P.L, oc = hx(oil);
    T.fill(hx(knit));
    for (const col of ["front", "back", "side"]) for (let x = 0.1; x < 1; x += 0.2) T.rect(col, x, 0, 0.03, 1, tone(knit, -0.12));   // knit ribs
    T.rect("front", 0.2, 0.36, 0.6, 0.64, oc); T.rect("front", 0.19, 0, 0.1, 0.38, oc); T.rect("front", 0.71, 0, 0.1, 0.38, oc);
    T.rect("front", 0.32, 0.48, 0.36, 0.2, tone(oil, -0.15));
    T.poly("back", [[0.2, 0], [0.32, 0], [0.62, 0.5], [0.5, 0.5]], oc);
    T.poly("back", [[0.8, 0], [0.68, 0], [0.38, 0.5], [0.5, 0.5]], oc);
    T.rect("back", 0.24, 0.5, 0.52, 0.5, oc);
    T.rect("side", 0, 0.6, 1, 0.4, oc);
    T.shade();
    A.fill(hx(knit)); limbHem(A, 0.88, knit); A.shade();                        // rib-knit cuffs
    L.fill(hx((c && c.legs != null) ? c.legs : 0xc99928));
    hemBand(L, "#1d2924", 0.72, 0.28); hemBand(L, "#2d3a34", 0.72, 0.03);       // sea boots to the calf
    L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  PAINT.mariner = function (P, c) {
    const white = (c && c.torso != null) ? c.torso : 0xf0f1ed, navy = (c && c.collar != null) ? c.collar : 0x213a5a;
    const T = P.T, A = P.A, L = P.L;
    T.fill(hx(white)); T.rect("front", 0.49, 0.07, 0.02, 0.93, tone(white, -0.18));
    T.rect("front", 0.08, 0, 0.18, 0.1, hx(navy)); T.rect("front", 0.74, 0, 0.18, 0.1, hx(navy));   // shoulder boards
    for (const x of [0.11, 0.17]) { T.rect("front", x, 0.03, 0.03, 0.05, "#d5b24a"); T.rect("front", 0.66 + x, 0.03, 0.03, 0.05, "#d5b24a"); }
    flapPocket(T, "front", 0.14, WORK_ROW.pocket, 0.2, 0.13, white);
    flapPocket(T, "front", 0.66, WORK_ROW.pocket, 0.2, 0.13, white);
    T.shade();
    A.fill(hx(white)); limbHem(A, 0.92, white); A.shade();
    const trou = (c && c.legs != null) ? c.legs : 0x19283d;
    L.fill(hx(trou)); L.rect("front", 0.49, 0, 0.02, 0.92, tone(trou, -0.16)); limbHem(L, 0.95, trou); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // the lifeguard: a red top, the real "GUARD" across the chest, the white
  // cross on the back (the one wordmark this job actually wears)
  PAINT.lifeguard = function (P, c) {
    const red = (c && c.torso != null) ? c.torso : 0xc8342f, white = (c && c.collar != null) ? c.collar : 0xf1eee7;
    const T = P.T, L = P.L, ctx = P.ctx;
    T.fill(hx(red));
    T.poly("front", [[0.38, 0], [0.62, 0], [0.5, 0.1]], tone(red, -0.24));      // crew neck
    T.rect("back", 0.44, 0.26, 0.12, 0.32, hx(white)); T.rect("back", 0.3, 0.36, 0.4, 0.1, hx(white));
    T.shade();
    if (ctx && ctx.fillText) {
      ctx.save(); ctx.fillStyle = hx(white); ctx.font = "bold 14px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("GUARD", ROWS.torso[2] + (COLS.front[0] + COLS.front[1]) / 2, ROWS.torso[0] + 0.32 * (ROWS.torso[1] - ROWS.torso[0]));
      ctx.restore();
    }
    const trunks = (c && c.legs != null) ? c.legs : red;
    L.fill(hx(trunks)); L.rect("side", 0.38, 0, 0.24, 0.95, hx(white)); limbHem(L, 0.95, trunks); L.shade();
    return { torso: 1, legs: 1, sleeves: "short" };                            // a tee: the wearer's own arms
  };

  function skiShell(P, c, patrol) {
    const body = (c && c.torso != null) ? c.torso : (patrol ? 0xc83232 : 0x286ba6), accent = (c && c.collar != null) ? c.collar : (patrol ? 0xf2f0e8 : 0xe67925);
    const T = P.T, A = P.A, L = P.L;
    T.fill(hx(body)); T.rect("front", 0.48, 0.07, 0.04, 0.93, tone(body, -0.35));
    hemBand(T, hx(accent), 0, 0.22);                                             // contrast shoulders
    hemBand(T, tone(body, -0.28), TORSO_ROW.waist - 0.03, 0.06);                 // the powder skirt at the hem
    T.rect("front", 0.1, 0.5, 0.27, 0.16, tone(body, -0.18)); T.rect("front", 0.63, 0.5, 0.27, 0.16, tone(body, -0.18));
    if (patrol) for (const col of ["front", "back"]) {                           // the patrol cross, front and back
      T.rect(col, 0.46, 0.28, 0.08, 0.2, "#f2f0e8"); T.rect(col, 0.38, 0.345, 0.24, 0.07, "#f2f0e8");
    }
    T.shade();
    A.fill(hx(body)); hemBand(A, hx(accent), 0, 0.25); limbHem(A, 0.88, body); A.shade();
    const pant = (c && c.legs != null) ? c.legs : 0x202936;
    L.fill(hx(pant)); L.rect("front", 0.12, 0.42, 0.76, 0.16, tone(pant, 0.12)); hemBand(L, "#171b22", 0.86, 0.14); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  }
  PAINT.ski = function (P, c) { return skiShell(P, c, false); };
  PAINT.ski_patrol = function (P, c) { return skiShell(P, c, true); };

  // airside: a yellow vest with the tape crossed on the back, over navy
  PAINT.groundcrew = function (P, c) {
    const hi = (c && c.torso != null) ? c.torso : 0xd8ca2f, navy = (c && c.arms != null) ? c.arms : 0x24344d;
    const parts = workVest(P, { vest: hi, shirt: navy, legs: (c && c.legs != null) ? c.legs : 0x24344d, tape: TAPE, core: TAPE_CORE, backX: true });
    P.L.rect("side", 0.2, 0.3, 0.6, 0.2, tone(navy, -0.22));                    // cargo pocket
    return parts;
  };

  // CABIN CREW — a fitted navy jacket closed to the waist over a white blouse
  // V, the knotted scarf (round the neck on the collar band, its tail on the
  // blouse), the wings pin on the left breast, pocket welts, cuff stripe.
  PAINT.cabincrew = function (P, c) {
    const navy = (c && c.torso != null) ? c.torso : 0x223552, scarf = (c && c.collar != null) ? c.collar : 0xb52d3c;
    const T = P.T, A = P.A, L = P.L, hem = TORSO_ROW.hem;
    T.fill(hx(navy));
    T.poly("front", fpts([[-0.19, 0], [0.19, 0], [0, 0.3]]), "#eef0ec");             // the blouse V
    T.poly("front", fpts([[0.02, 0], [0.1, 0], [0.13, 0.2], [0.07, 0.22]]), hx(scarf));   // the scarf's tail
    T.poly("front", fpts([[-0.05, 0], [0.06, 0], [0.04, 0.06], [-0.03, 0.06]]), tone(scarf, -0.15));   // …its knot
    for (let i = 0; i < 3; i++) T.dot("front", fx(0), 0.38 + i * 0.13, 0.013, "#d5b24a");
    for (const s of [1, -1]) T.rect("front", fx(s > 0 ? 0.14 : -0.36), 0.6, 0.22, 0.014, tone(navy, -0.3));   // pocket welts
    T.poly("front", fpts([[0.18, 0.2], [0.26, 0.19], [0.34, 0.2], [0.26, 0.215]]), "#d5b24a");                // the wings pin

    T.shade();
    A.fill(hx(navy));
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.9, 1, 0.025, "#d5b24a");   // the cuff stripe
    A.shade();
    L.fill(hx((c && c.legs != null) ? c.legs : 0x18243a)); L.shade();
    return { torso: 1, arms: 1, legs: 1, fp: 1, neck: { fp: 1, band: scarf } };
  };

  // BARTENDER — black shirt, a long bistro apron tied at the waist (on the
  // torso below the tie line, the pelvis and the thigh fronts to the knee),
  // a bar towel tucked at the right hip, sleeves rolled to the forearm.
  PAINT.bartender = function (P, c) {
    const black = (c && c.torso != null) ? c.torso : 0x24282d, cloth = (c && c.collar != null) ? c.collar : 0xd9d7cf;
    const legHex = (c && c.legs != null) ? c.legs : 0x15181d, apron = tone(legHex, 0.14);
    const T = P.T, A = P.A, L = P.L, tieY = TORSO_ROW.waist - 0.04;
    T.fill(hx(black));
    T.rect("front", fx(-0.008), 0.08, 0.016, tieY - 0.08, tone(black, 0.12));       // placket
    T.rect("front", 0, tieY, 1, 1 - tieY, apron);
    T.rect("side", 0, tieY, 1, 0.02, apron); T.rect("back", 0, tieY, 1, 0.02, apron);   // the ties round the waist
    T.rect("back", 0.44, tieY - 0.01, 0.12, 0.04, apron);                               // knotted behind
    T.rect("front", fx(-0.42), tieY, 0.1, 0.16, hx(cloth));                            // the towel at the right hip
    T.shade();
    A.fill(hx(black));
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.6, 1, 0.07, tone(black, 0.1));   // the rolled cuff
    A.shade();
    L.fill(hx(legHex));
    L.rect("front", 0, 0, 1, 0.46, apron); L.rect("front", 0, 0.44, 1, 0.02, tone(legHex, -0.1));  // apron to the knee
    L.shade();
    return { torso: 1, arms: 1, legs: 1, fp: 1, neck: { fp: 1, band: tone2(black, 0.06), open: 1 } };
  };

  // DRIVER — a chauffeur: pale shirt, dark waistcoat, dark tie, a badge on the
  // left breast.
  PAINT.driver = function (P, c) {
    const shirt = (c && c.torso != null) ? c.torso : 0xc9d3dc, vest = (c && c.collar != null) ? c.collar : 0x27354a;
    const T = P.T, A = P.A, L = P.L, vc = hx(vest), hem = 0.815;
    const tieHex = tone2(vest, -0.2);
    T.fill(hx(shirt));
    paintTie(T, tieHex, 0.36, 0.17);
    for (const col of ["side", "back"]) T.rect(col, 0, 0.12, 1, hem - 0.12, vc);
    for (const s of [1, -1]) T.poly("front", fpts([[s * 0.17, 0], [s * 0.5, 0], [s * 0.5, hem], [s * 0.1, hem], [s * 0.05, hem + 0.05], [0, hem], [0, 0.36]]), vc);
    T.rect("front", fx(-0.004), 0.36, 0.008, hem - 0.36, tone(vest, -0.3));
    for (let i = 0; i < 4; i++) T.dot("front", fx(0), 0.42 + i * (hem - 0.46) / 3, 0.012, tone(vest, 0.3));
    T.rect("front", fx(0.18), 0.4, 0.12, 0.035, "#d1b14d");                         // the badge
    T.shade();
    A.fill(hx(shirt));
    for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.93, 1, 0.07, tone(shirt, -0.12));
    A.shade();
    L.fill(hx((c && c.legs != null) ? c.legs : 0x202733)); L.shade();
    return { torso: 1, arms: 1, legs: 1, fp: 1, neck: { tie: tieHex, fp: 1 } };
  };


  PAINT.housekeeping = function (P, c) {
    const teal = (c && c.torso != null) ? c.torso : 0x71939a, cream = (c && c.collar != null) ? c.collar : 0xe5e2d9;
    const T = P.T, J = P.J, A = P.A, L = P.L, trou = (c && c.legs != null) ? c.legs : 0x34434b;
    T.fill(hx(teal)); T.poly("front", [[0.36, 0], [0.5, 0.16], [0.64, 0]], hx(cream));   // the cream collar V
    for (let y = 0.2; y < 0.34; y += 0.07) T.dot("front", 0.5, y, 0.018, tone(teal, -0.3));   // tunic buttons above the bib
    trouserSeat(J, trou);
    bibApron(T, J, cream, 0.34);
    T.shade(); J.shade();
    A.fill(hx(teal)); hemBand(A, hx(cream), 0.9, 0.05); limbHem(A, 0.95, teal); A.shade();   // cream-piped cuffs
    L.fill(hx(trou)); L.rect("front", 0.49, 0, 0.02, 0.92, tone(trou, -0.14)); limbHem(L, 0.95, trou); L.shade();
    return { torso: 1, arms: 1, legs: 1, seat: 1 };
  };

  PAINT.athletic = function (P, c) {
    const blue = (c && c.torso != null) ? c.torso : 0x315f9b, white = (c && c.collar != null) ? c.collar : 0xe6e7e3;
    const T = P.T, A = P.A, L = P.L;
    // warm-up jacket: zip to the hem, white chevron panels off the shoulders,
    // a white rib hem ABOVE the tuck (it was at 0.86-0.96, inside the
    // trousers). The piping was two stripes, one on the front face and one
    // on the side face of the arm; it is one line down the side of the
    // sleeve and the leg now, centred, like the tracksuit's.
    T.fill(hx(blue)); T.rect("front", 0.485, 0, 0.03, TORSO_ROW.hem, tone(blue, -0.32));
    hemBand(T, hx(white));
    T.poly("front", [[0.12, 0], [0.28, 0], [0.46, 0.48], [0.38, 0.55]], hx(white)); T.poly("front", [[0.88, 0], [0.72, 0], [0.54, 0.48], [0.62, 0.55]], hx(white)); T.shade();
    A.fill(hx(blue)); A.rect("side", 0.4, 0, 0.2, 1, hx(white)); A.shade();
    L.fill(hx((c && c.legs != null) ? c.legs : 0x1f2936)); L.rect("side", 0.4, 0, 0.2, 1, hx(white)); L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };

  // the pit crew and the driver wear one-piece fire suits (jumpsuit) with the
  // team colour run down the side panels, shoulder to ankle; the driver's has
  // the shoulder epaulettes a rescuer grabs him by
  PAINT.pitcrew = function (P, c) {
    return jumpsuit(P, (c && c.torso != null) ? c.torso : 0x17253a, { panel: (c && c.collar != null) ? c.collar : 0xc93632 });
  };
  PAINT.racer = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0xb52d32, accent = (c && c.collar != null) ? c.collar : 0xf1eee7;
    const parts = jumpsuit(P, body, { panel: accent });
    P.T.rect("front", 0.08, 0, 0.18, 0.08, hx(accent)); P.T.rect("front", 0.74, 0, 0.18, 0.08, hx(accent));   // epaulettes
    P.T.rect("back", 0.08, 0, 0.18, 0.08, hx(accent)); P.T.rect("back", 0.74, 0, 0.18, 0.08, hx(accent));
    return parts;
  };
  /* RACING SILKS: a thin jacket in the owner's colours, white breeches. c.silk is the
     device on it: plain, stripes, hoops, sash, cross, diamond, diamonds, star, chevron(s),
     halves, quarters, braces, seams, spots. The sleeves are c.arms, and take the hoops, the
     chevrons, the diamonds or the armlet that go with it. */
  PAINT.jockey = function (P, c) {
    const T = P.T, J = P.J, A = P.A, L = P.L, body = c && c.torso != null ? c.torso : 0xb3202a, slv = c && c.arms != null ? c.arms : body, ac = hx(c && c.collar != null ? c.collar : 0xeeeae0), k = (c && c.silk) || "plain", wh = c && c.legs != null ? c.legs : 0xeeece6, F = ["front", "back", "side"], hem = 0.80;
    const both = function (f) { f("front"); f("back"); };
    T.fill(hx(body)); A.fill(hx(slv));
    if (k === "stripes") for (const f of F) for (let i = 0; i < 4; i++) T.rect(f, 0.06 + i * 0.25, 0, 0.125, hem, ac);
    else if (k === "hoops") { for (let i = 0; i < 4; i++) hemBand(T, ac, 0.10 + i * 0.18, 0.09); for (let i = 0; i < 5; i++) hemBand(A, ac, 0.08 + i * 0.18, 0.09); }
    else if (k === "sash") { T.poly("front", [[0, 0.02], [0.20, 0], [1, 0.62], [1, 0.80], [0.80, 0.80]], ac); T.poly("back", [[1, 0.02], [0.80, 0], [0, 0.62], [0, 0.80], [0.20, 0.80]], ac); }
    else if (k === "cross") both(function (f) { T.poly(f, [[0, 0], [0.18, 0], [1, 0.72], [1, 0.80], [0.82, 0.80], [0, 0.10]], ac); T.poly(f, [[1, 0], [0.82, 0], [0, 0.72], [0, 0.80], [0.18, 0.80], [1, 0.10]], ac); });
    else if (k === "diamond") both(function (f) { T.poly(f, [[0.5, 0.14], [0.80, 0.40], [0.5, 0.66], [0.20, 0.40]], ac); });
    else if (k === "diamonds") { for (const f of F) for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) { const x = (q + (r % 2 ? 0.5 : 0)) / 2.5 + 0.02, y = 0.10 + r * 0.19; T.poly(f, [[x, y - 0.095], [x + 0.15, y], [x, y + 0.095], [x - 0.15, y]], ac); } for (const f of F) for (let r = 0; r < 4; r++) A.poly(f, [[0.5, 0.05 + r * 0.22], [0.9, 0.15 + r * 0.22], [0.5, 0.25 + r * 0.22], [0.1, 0.15 + r * 0.22]], ac); }
    else if (k === "star") both(function (f) { const pt = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.13 : 0.32, a = i * Math.PI / 5; pt.push([0.5 + Math.sin(a) * r, 0.38 - Math.cos(a) * r * 0.86]); } T.poly(f, pt, ac); });
    else if (k === "chevron" || k === "chevrons") { both(function (f) { for (let i = 0; i < (k === "chevron" ? 1 : 3); i++) { const y = (k === "chevron" ? 0.26 : 0.06) + i * 0.2; T.poly(f, [[0, y], [0.5, y + 0.22], [1, y], [1, y + 0.12], [0.5, y + 0.34], [0, y + 0.12]], ac); } }); if (k === "chevrons") for (const f of F) for (let i = 0; i < 3; i++) { const y = 0.08 + i * 0.22; A.poly(f, [[0, y], [0.5, y + 0.09], [1, y], [1, y + 0.07], [0.5, y + 0.16], [0, y + 0.07]], ac); } }
    else if (k === "halves") { T.rect("front", 0.5, 0, 0.5, hem, ac); T.rect("back", 0, 0, 0.5, hem, ac); }
    else if (k === "quarters") { T.rect("front", 0.5, 0, 0.5, 0.40, ac); T.rect("front", 0, 0.40, 0.5, hem - 0.40, ac); T.rect("back", 0, 0, 0.5, 0.40, ac); T.rect("back", 0.5, 0.40, 0.5, hem - 0.40, ac); }
    else if (k === "braces") both(function (f) { T.rect(f, 0.20, 0, 0.13, hem, ac); T.rect(f, 0.67, 0, 0.13, hem, ac); });
    else if (k === "seams") { both(function (f) { T.rect(f, 0.44, 0, 0.12, hem, ac); }); A.rect("front", 0.34, 0, 0.32, 0.94, ac); A.rect("side", 0.34, 0, 0.32, 0.94, ac); }
    else if (k === "spots") { both(function (f) { for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) T.dot(f, (q + (r % 2 ? 0.75 : 0.25)) / 3, 0.10 + r * 0.19, 0.075, ac); }); }
    hemBand(T, hx(wh), hem, 1 - hem); hemBand(T, tone(wh, -0.25), hem, 0.008);                                       // tucked into the breeches
    hemBand(A, tone(slv, -0.2), 0.93, 0.07); T.shade(); A.shade(); J.fill(hx(wh)); J.shade(); L.fill(hx(wh)); L.rect("side", 0.47, 0, 0.06, 1, tone(wh, -0.12)); L.shade();
    return { torso: 1, arms: 1, legs: 1, seat: { hex: wh } };
  };
  // the track marshal: an orange tabard with one yellow band over navy
  PAINT.marshal = function (P, c) {
    const band = (c && c.collar != null) ? hx(c.collar) : "#f0e44c";
    const parts = workVest(P, {
      vest: (c && c.torso != null) ? c.torso : 0xe36f22, shirt: (c && c.arms != null) ? c.arms : 0x26313e,
      legs: (c && c.legs != null) ? c.legs : 0x26313e,
    });
    hemBand(P.T, band, 0.5, 0.1);
    return parts;
  };

  // DRESS — an A-line dress: fitted bodice, FLARED hem painted onto the LEG row
  // (the skirt sweeps out at the bottom). color via key/torso → many colors.
  PAINT.dress = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x8a2050, bc = hx(body);
    const T = P.T, L = P.L, hi = tone(body, 0.036), lo = tone(body, -0.2);
    T.fill(bc);
    // a scoop deep enough to show BELOW the collar band (which wears its tone
    // round the neck), so the neckline reads instead of hiding under the band
    T.poly("front", [[0.33, 0], [0.5, 0.24], [0.67, 0]], lo);
    // WAIST SEAM ON THE WAIST. It sat at 0.66 because that is where the
    // female rig's waist BOX began — a mesh split, not anatomy: on the shaped
    // body 0.66 is the lower ribcage, and the narrowest ring is ~0.79. The
    // seam goes all the way round, just above the tuck, and the pelvis below
    // it wears the top of the skirt (hips), so bodice meets skirt at the waist.
    // (The old "skirt begins flaring" sweep at 0.86-1.0 was inside the pelvis.)
    hemBand(T, lo, TORSO_ROW.waist, 0.03);
    // two princess seams from the bust down to the waist: a fitted bodice
    T.poly("front", [[0.3, 0.3], [0.32, 0.3], [0.37, TORSO_ROW.waist], [0.35, TORSO_ROW.waist]], lo);
    T.poly("front", [[0.7, 0.3], [0.68, 0.3], [0.63, TORSO_ROW.waist], [0.65, TORSO_ROW.waist]], lo);
    T.shade();
    // SLEEVELESS. The arm row was the dress colour to the wrist with a "cap
    // sleeve cuff" two-thirds down the upper arm, i.e. a long sleeve with a
    // stripe. The bare arm is the wearer's own skin, which the shared atlas
    // cannot know, so the arms stay flat in it (applyClothes, `sleeves`).
    // the LEG row carries the A-line skirt: flared (wider light wedge low),
    // hem sweep, so the legs read as a skirt, not trousers.
    L.fill(bc);
    for (const col of ["front", "back", "side"]) {
      L.poly(col, [[0.3, 0], [0.7, 0], [1, 1], [0, 1]], hi);       // flare outward to the hem
      L.rect(col, 0, 0.92, 1, 0.06, lo);                          // hem band
    }
    L.shade();
    return { torso: 1, legs: 1, hips: 1, sleeves: "none", hem: { len: 0.9, flare: 1.64, folds: 9, surface: "dress" } };
  };

  // SUNDRESS — a light summer dress in a woven GINGHAM check.
  //
  // WHAT USED TO BE HERE, AND WHY IT IS GONE. OWNER, verbatim: "GET THIS OUTFIT
  // WITH DUMB DOTS ON IT LITTLE CIRCLES GET THIS SHIT OUT OF THE GAME." This
  // painter ran a private `flowers()` blot field: an LCG scattering 14 discs
  // across each torso column and 12 across each skirt column, every disc a
  // coloured ring with a cream centre. That is 78 arcs on one dress, and the
  // ring-plus-centre construction is exactly the "dark rings + pink dots on
  // torso and legs" in the screenshot — the accent hue came straight off
  // `c.collar`, which `outfits.js`'s SUNDRESS_HUES fills with a rose, so the
  // whitish-pink variant was the loudest of the seven.
  //
  // It was the ONLY randomised motif field in the entire wardrobe. It is
  // DELETED, not flagged: a flag would keep a live code path that can put a
  // scattered circle on a person, and the owner asked for the class to leave
  // the game. `PAINT.soldier`'s camo scatters RECTS (that is camouflage and it
  // stays); every other `dot()` in this file is one hand-placed button, stud,
  // badge or chest motif at a known coordinate.
  //
  // The replacement is the shared `patternRow` stamper's `gingham` kind, so the
  // print belongs to the wardrobe rather than to this one garment and the next
  // checked shirt costs one argument. Rect-only by construction, and cheaper:
  // 24 fillRects a row against 78 arcs, on a canvas that is built once and
  // cached per colour key.
  PAINT.sundress = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0xf0d9a0, bc = hx(body);
    // the SECOND hue of the dress. It was the flower colour; it is now the
    // thread the check is woven from, so the seven SUNDRESS_HUES pairs still
    // produce seven visibly different dresses off exactly the same records.
    const accent = (c && c.collar != null) ? c.collar : 0xd86a8a;
    const T = P.T, L = P.L, ctx = P.ctx;
    const trim = tone(body, -0.22);
    T.fill(bc);
    if (ctx) patternRow(T, ctx, body, "gingham", accent);
    T.poly("front", [[0.34, 0], [0.5, 0.22], [0.66, 0]], tone(body, -0.2)); // neckline, deep enough to clear the collar band
    // the tie sits ON THE WAIST (~0.77-0.79 on the shaped body), right above
    // the tuck where the skirt (the pelvis, `hips`) takes over. It was at
    // 0.66, the old waist BOX seam — which the shaped body puts on the ribs.
    // (Two plain "strap" patches at the top broke the check for nothing and
    // are gone: a SLEEVELESS dress's straps are its bare shoulders, below.)
    hemBand(T, trim, TORSO_ROW.waist, 0.035);
    T.shade();
    // SLEEVELESS: the arm row was the dress fabric shoulder to wrist (a long-
    // sleeved sundress). Bare arms are the wearer's own skin — flat, via
    // applyClothes `sleeves` — never a guess painted into a shared atlas.
    L.fill(bc);
    if (ctx) patternRow(L, ctx, body, "gingham", accent);         // the skirt carries the same check
    for (const col of ["front", "back", "side"]) L.rect(col, 0, 0.92, 1, 0.05, tone(body, -0.2)); // hem
    L.shade();
    return { torso: 1, legs: 1, hips: 1, sleeves: "none", hem: { len: 0.81, flare: 1.74, folds: 10, surface: "summer" } };
  };

  // TRACKSUIT VARIANTS — color/stripe themes. PAINT.tracksuit already exists;
  // these are thin wrappers selecting palette via the color record so the cache
  // keys stay distinct (tracksuit2/tracksuit3) without duplicating the painter.
  PAINT.tracksuit2 = function (P, c) {                            // red w/ white stripes
    return PAINT.tracksuit(P, c && c.torso != null ? c : { torso: 0xb22a2a, legs: 0x161616 });
  };
  PAINT.tracksuit3 = function (P, c) {                            // navy w/ GOLD stripes (it said so and was white)
    return PAINT.tracksuit(P, c && c.torso != null ? c : { torso: 0x1c2440, legs: 0x14161c, stripe: 0xd8b04a });
  };

  // ============================================================
  //  WOMENSWEAR — the body carries the read now (real waist box), so the
  //  garment's job is to REINFORCE the taper, not to fake it with color.
  // ============================================================
  // BLOUSE — a fitted everyday top over jeans: soft open collar, front
  // placket, and DARTS that converge on the natural waist (row y ~0.67 —
  // exactly where the adult-female waist box starts, waistShare 0.325). The
  // hem runs to the bottom of the row so the shirt reads as ONE piece tucked
  // into the trousers: no bare-skin stripe can appear at the chest/waist seam.
  PAINT.blouse = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0xd8dce4, bc = hx(body);
    const T = P.T, A = P.A;
    const lo = tone(body, -0.16), lo2 = tone(body, -0.3), hi = tone(body, 0.16);
    // THE WAIST IS THE WAIST: 0.67 was where the female rig's waist BOX began
    // (a mesh split). On the shaped body that is the lower ribs; the darts
    // now converge on the narrowest ring, just above the tuck.
    const WAIST = TORSO_ROW.waist;
    T.fill(bc);
    // the open collar: the collar band covers the neck base to ~0.11, so the
    // V and the collar leaves run far enough down to be SEEN below it (they
    // ended at 0.13-0.17, a sliver under the band)
    T.poly("front", [[0.37, 0], [0.5, 0.24], [0.63, 0]], lo2);       // open neckline
    T.poly("front", [[0.28, 0.04], [0.42, 0.04], [0.47, 0.2], [0.4, 0.2]], lo);   // collar leaf L
    T.poly("front", [[0.72, 0.04], [0.58, 0.04], [0.53, 0.2], [0.6, 0.2]], lo);   // collar leaf R
    T.rect("front", 0.49, 0.22, 0.02, TORSO_ROW.hem - 0.22, lo);     // button placket
    for (let i = 0; i < 4; i++) T.dot("front", 0.5, 0.3 + i * 0.13, 0.012, hi);
    // princess/waist darts: shallow wedges pinching in toward the waist line
    T.poly("front", [[0.28, 0.26], [0.33, 0.26], [0.35, WAIST], [0.31, WAIST]], lo);
    T.poly("front", [[0.72, 0.26], [0.67, 0.26], [0.65, WAIST], [0.69, WAIST]], lo);
    T.poly("back", [[0.3, 0.28], [0.35, 0.28], [0.36, WAIST], [0.32, WAIST]], lo);
    T.poly("back", [[0.7, 0.28], [0.65, 0.28], [0.64, WAIST], [0.68, WAIST]], lo);
    // the garment CONTINUES past the seam and tucks in — a single shadow band
    // where it meets the waistband (was at 0.93, inside the trousers)
    hemBand(T, lo2, 0.785, 0.05);
    T.shade();
    // a long sleeve with a buttoned cuff. The "3/4 seam" at 0.52 was a line
    // round the arm just above the elbow, which is no seam a blouse has.
    A.fill(bc);
    for (const col of ["front", "back", "side"]) A.rect(col, 0, 0.84, 1, 0.07, lo2); // cuff, all round
    A.shade();
    return { torso: 1, arms: 1 };                    // legs keep their flat jean color
  };

  // ============================================================
  //  CHILDRENSWEAR — the SAME painted grammar, nothing new invented. A child
  //  is not a small adult and must never be dressed as one: these are the
  //  garments the baby / toddler / child / preteen bands actually wear, and
  //  outfits.js's age gate is what casts them. The rig's own profile-driven
  //  clothDims/clothBand tags (see BODY FIT) mean a kid's tee lands on a kid's
  //  torso instead of running off the end of it.
  // ============================================================

  // ONESIE — a footed babygrow. ONE PIECE: no waist hem anywhere, the fabric
  // runs torso → legs → painted feet, which is the whole silhouette read.
  PAINT.onesie = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0xbfd8e8, bc = hx(body);
    const trim = (c && c.collar != null) ? c.collar : tone2(body, -0.28);
    const T = P.T, A = P.A, L = P.L, tc = hx(trim), lo = tone(body, -0.16);
    T.fill(bc);
    T.rect("front", 0.3, 0, 0.4, 0.07, tc);                          // envelope neck binding
    T.rect("back", 0.3, 0, 0.4, 0.07, tc);
    // A BABY'S COLLAR BAND COVERS THE TOP QUARTER of this row (to ~0.27) and
    // the babygrow tucks into the pelvis from ~0.66, so the snaps run in the
    // strip actually seen between them. (A "crotch snap row" at 0.86-0.91
    // was painted inside the pelvis and never drawn once: deleted.)
    T.rect("front", 0.49, 0.2, 0.02, 0.48, lo);                      // snap placket
    for (let i = 0; i < 4; i++) T.dot("front", 0.5, 0.31 + i * 0.11, 0.014, tc);
    T.dot("front", 0.32, 0.38, 0.06, tc);                            // a little chest motif
    T.dot("front", 0.32, 0.38, 0.03, "#fdfaf2");
    T.shade();                                                        // NOTE: no hem — one piece
    A.fill(bc); A.rect("front", 0, 0.88, 1, 0.08, tc); A.rect("side", 0, 0.88, 1, 0.08, tc); A.shade();
    L.fill(bc);
    L.rect("front", 0, 0.86, 1, 0.14, tc);                           // the sewn-in FOOT
    L.rect("side", 0, 0.86, 1, 0.14, tc); L.rect("back", 0, 0.86, 1, 0.14, tc);
    L.shade();
    return { torso: 1, arms: 1, legs: 1, hips: 1 };
  };

  // PYJAMAS — horizontal stripes over a pastel ground, button placket, elastic
  // cuffs. Stripes run all the way round every row, so the two-box torso and
  // the split limbs read as one continuous striped suit.
  PAINT.pyjamas = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0xe8e2f0, bc = hx(body);
    const stripe = (c && c.collar != null) ? c.collar : 0x6a7ac0;
    const T = P.T, A = P.A, L = P.L, sc = hx(stripe), lo = tone(body, -0.2);
    // NOTE the loop bound: rowPainter.rect() does not clamp, so a stripe that
    // ran past y=1 would spill into the NEXT atlas row (a pyjama stripe across
    // the top of the trousers). Stop a full stripe short of the row edge.
    function stripes(R, step, off) {
      const h = step * 0.42;
      for (const col of ["front", "back", "side"])
        for (let y = off; y <= 1 - h; y += step) R.rect(col, 0, y, 1, h, sc);
    }
    T.fill(bc); stripes(T, 0.14, 0.05);
    T.rect("front", 0.3, 0, 0.4, 0.06, sc);                          // collar band
    T.rect("front", 0.49, 0.06, 0.02, 0.86, lo);                     // placket
    for (let i = 0; i < 5; i++) T.dot("front", 0.5, 0.14 + i * 0.16, 0.012, "#f6f4ee");
    T.rect("front", 0.16, 0.34, 0.2, 0.13, lo);                      // chest patch pocket (was at 0.72-0.86: inside a child's pelvis)
    T.shade();
    A.fill(bc); stripes(A, 0.16, 0.06); A.rect("front", 0, 0.88, 1, 0.08, lo); A.rect("side", 0, 0.88, 1, 0.08, lo); A.shade();
    L.fill(bc); stripes(L, 0.16, 0.06); L.rect("front", 0, 0.9, 1, 0.08, lo); L.rect("side", 0, 0.9, 1, 0.08, lo); L.shade();
    return { torso: 1, arms: 1, legs: 1, hips: 1 };
  };

  // ROMPER — a toddler's dungaree romper: a bib-and-straps front in the romper
  // color over a plain tee, short legs, BARE SHINS (skin rides the cache key —
  // the wifebeater precedent, see keyOf/SKIN_KEYED).
  PAINT.romper = function (P, c) {
    const denim = (c && c.torso != null) ? c.torso : 0x4a6a92, dc = hx(denim);
    const tee = (c && c.collar != null) ? c.collar : 0xf0e9dc, tc = hx(tee);
    const skin = (c && c.skin != null) ? c.skin : 0xcf9a72, sk = hx(skin);
    const T = P.T, A = P.A, L = P.L, dk = tone(denim, -0.24), stitch = "#e2c98a";
    T.fill(tc);                                                       // the tee underneath
    T.poly("front", [[0.36, 0], [0.64, 0], [0.5, 0.12]], tone(tee, -0.22));  // crew neck
    T.rect("front", 0.2, 0.14, 0.14, 0.86, dc);                      // strap L
    T.rect("front", 0.66, 0.14, 0.14, 0.86, dc);                     // strap R
    T.rect("back", 0.2, 0.1, 0.14, 0.9, dc); T.rect("back", 0.66, 0.1, 0.14, 0.9, dc);
    T.rect("front", 0.24, 0.46, 0.52, 0.54, dc);                     // the BIB
    T.rect("front", 0.24, 0.46, 0.52, 0.03, stitch);                 // bib top stitch
    T.rect("front", 0.32, 0.56, 0.36, 0.2, dk);                      // bib pocket
    T.dot("front", 0.26, 0.44, 0.03, "#d8b04a"); T.dot("front", 0.74, 0.44, 0.03, "#d8b04a"); // strap buttons
    T.rect("side", 0, 0.5, 1, 0.5, dc); T.rect("back", 0, 0.5, 1, 0.5, dc);   // the romper body wraps round
    T.shade();
    A.fill(tc); shortSleeve(A, tone(tee, -0.2), sk);
    A.shade();
    L.fill(dc);
    for (const col of ["front", "back", "side"]) {
      L.rect(col, 0, 0.34, 1, 0.05, stitch);                         // short-leg hem stitch
      L.rect(col, 0, 0.39, 1, 0.61, sk);                             // BARE SHINS
    }
    L.shade();
    return { torso: 1, arms: 1, legs: 1, hips: 1 };
  };

  // KIDTEE — the everyday child fit: a bright tee with a chest motif and
  // shorts, bare arms below the sleeve and bare shins below the hem.
  PAINT.kidtee = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0x4aa8d8, bc = hx(body);
    // The shorts are DERIVED from the tee, not read from c.legs: only torso and
    // skin ride this garment's cache key, so a c.legs read would silently give
    // every kid whichever shorts the first one to build the atlas happened to
    // have. A deep version of the tee color reads as denim/navy/khaki shorts.
    const legHex = tone2(body, -0.6), lc = hx(legHex);
    const skin = (c && c.skin != null) ? c.skin : 0xcf9a72, sk = hx(skin);
    const motif = (c && c.collar != null) ? c.collar : tone2(body, 0.4);
    const T = P.T, A = P.A, L = P.L, lo = tone(body, -0.22);
    T.fill(bc);
    T.poly("front", [[0.36, 0], [0.64, 0], [0.5, 0.13]], lo);        // crew neck
    T.rect("back", 0.34, 0, 0.32, 0.05, lo);
    T.dot("front", 0.5, 0.42, 0.16, hx(motif));                      // a big simple motif
    T.dot("front", 0.5, 0.42, 0.08, bc);
    hemBand(T, lo, TORSO_ROW.kidHem, 0.05);                          // hem (one line, above a child's tuck)
    T.shade();
    A.fill(bc);
    shortSleeve(A, lo, sk);
    A.shade();
    L.fill(lc);
    for (const col of ["front", "back", "side"]) {
      L.rect(col, 0, 0.36, 1, 0.04, tone(legHex, -0.3));             // shorts hem
      L.rect(col, 0, 0.4, 1, 0.6, sk);                               // bare shins
    }
    L.rect("front", 0.44, 0, 0.12, 0.36, tone(legHex, -0.18));       // shorts seam
    L.shade();
    return { torso: 1, arms: 1, legs: 1, hips: 1 };
  };

  // SCHOOL — a pale polo under a V-neck jumper, dark shorts and long socks.
  // No skin in this one (socks cover the shin), so it needs no skin key.
  PAINT.school = function (P, c, skirt) {
    const knit = (c && c.torso != null) ? c.torso : 0x2b3a5a, kc = hx(knit);
    const shirtHex = (c && c.collar != null) ? c.collar : 0xeceee8, shc = hx(shirtHex);
    const legHex = (c && c.legs != null) ? c.legs : 0x23283a, lc = hx(legHex);
    const T = P.T, A = P.A, L = P.L, lo = tone(knit, -0.22), sock = "#e8e9e4";
    T.fill(kc);
    T.poly("front", [[0.32, 0], [0.5, 0.3], [0.68, 0]], shc);        // the V of the jumper, shirt below
    T.poly("front", [[0.36, 0], [0.47, 0.1], [0.44, 0.02]], tone(shirtHex, -0.2)); // shirt collar L
    T.poly("front", [[0.64, 0], [0.53, 0.1], [0.56, 0.02]], tone(shirtHex, -0.2)); // shirt collar R
    T.rect("front", 0.47, 0.08, 0.06, 0.2, tone(knit, 0.35));        // a slip of school tie
    T.poly("front", [[0.32, 0], [0.5, 0.3], [0.68, 0], [0.72, 0], [0.5, 0.36], [0.28, 0]], lo); // V ribbing
    hemBand(T, lo, TORSO_ROW.kidHem, 0.06);                          // ribbed jumper hem, above a child's tuck
    T.shade();
    A.fill(kc); A.rect("front", 0, 0.88, 1, 0.08, lo); A.rect("side", 0, 0.88, 1, 0.08, lo); A.shade();
    L.fill(lc);
    if (skirt) {                                                      // pleated skirt
      for (const col of ["front", "back", "side"]) {
        for (let x = 0.08; x < 1; x += 0.16) L.rect(col, x, 0, 0.02, 0.46, tone(legHex, 0.22));
        L.rect(col, 0, 0.44, 1, 0.04, tone(legHex, -0.3));
      }
    } else {
      for (const col of ["front", "back", "side"]) L.rect(col, 0, 0.44, 1, 0.04, tone(legHex, -0.3)); // shorts hem
      L.rect("front", 0.44, 0, 0.12, 0.44, tone(legHex, -0.16));      // shorts seam
    }
    for (const col of ["front", "back", "side"]) {
      L.rect(col, 0, 0.62, 1, 0.38, sock);                            // long socks
      L.rect(col, 0, 0.62, 1, 0.035, "#c9cbc4");                      // sock welt
    }
    L.shade();
    return { torso: 1, arms: 1, legs: 1 };
  };
  // the girls' variant is the SAME painter with the pleated skirt (the
  // tracksuit2/3 wrapper grammar — one painter, distinct cache keys).
  PAINT.schoolgirl = function (P, c) { return Object.assign(PAINT.school(P, c, true), { hips: 1, hem: { len: 0.44, flare: 1.35, folds: 16, pleat: 1 } }); };
  // kids' hoodie: the adult hoodie painter, cast in a child's colors. Nothing
  // about a hoodie changes with age — only the palette and the BODY do.
  PAINT.kidhoodie = function (P, c) { return PAINT.hoodie(P, Object.assign({}, c, { kid: 1 })); };   // …hemmed above a child's tuck

  // PINAFORE — a little girl's sundress/pinafore: shoulder straps over a tee,
  // a gathered waist and a flared skirt to the knee, bare shins below.
  PAINT.pinafore = function (P, c) {
    const body = (c && c.torso != null) ? c.torso : 0xe2a2b8, bc = hx(body);
    const tee = (c && c.collar != null) ? c.collar : 0xf4efe4, tc = hx(tee);
    const skin = (c && c.skin != null) ? c.skin : 0xcf9a72, sk = hx(skin);
    const T = P.T, A = P.A, L = P.L, lo = tone(body, -0.22), hi = tone(body, 0.16);
    T.fill(tc);                                                       // the tee underneath
    T.poly("front", [[0.36, 0], [0.64, 0], [0.5, 0.12]], tone(tee, -0.2));
    T.rect("front", 0.22, 0.1, 0.13, 0.9, bc);                       // strap L
    T.rect("front", 0.65, 0.1, 0.13, 0.9, bc);                       // strap R
    T.rect("back", 0.22, 0.08, 0.13, 0.92, bc); T.rect("back", 0.65, 0.08, 0.13, 0.92, bc);
    T.rect("front", 0.26, 0.4, 0.48, 0.6, bc);                       // the pinafore bib
    T.rect("front", 0.34, 0.5, 0.32, 0.14, hi);                      // a little pocket
    T.rect("side", 0, 0.44, 1, 0.56, bc); T.rect("back", 0, 0.44, 1, 0.56, bc);
    hemBand(T, lo, TORSO_ROW.kidHem, 0.05);                          // gathered waist tie, above a child's tuck
    T.shade();
    A.fill(tc);
    shortSleeve(A, tone(tee, -0.2), sk);
    A.shade();
    L.fill(bc);
    for (const col of ["front", "back", "side"]) {
      L.poly(col, [[0.28, 0], [0.72, 0], [1, 0.5], [0, 0.5]], hi);    // the skirt flares out
      L.rect(col, 0, 0.48, 1, 0.05, lo);                              // hem band
      L.rect(col, 0, 0.53, 1, 0.47, sk);                              // BARE SHINS below the knee
    }
    L.shade();
    return { torso: 1, arms: 1, legs: 1, hips: 1, hem: { len: 0.5, flare: 1.55, folds: 9, hex: body } };
  };

  // ============================================================
  //  THE SHOULDER YOKE — ONE SOURCE FOR THE GARMENT'S BODY COLOUR, AND A
  //  GARMENT ON THE SLAB.
  //
  //  OWNER BUG (verbatim): "The collar of the player shirt is blue and
  //  geometric, not painted like the rest of the shirt — clearly a bug. And a
  //  weird neck."
  //
  //  He is describing entities/character.js's shoulder yoke (skinSlots.collar):
  //  a flat BoxGeometry at the top of the torso column that the painted atlas
  //  has never reached, tinted flat from the CATALOG RECORD's colors.torso. For
  //  most garments that is the same hex the painter fills with, which is
  //  exactly why the police uniform looks right — PAINT.police reads c.torso,
  //  so the slab and the cloth agree by accident.
  //
  //  A SUIT DOES NOT. PAINT.suit paints from SUIT_STYLES[style].body, and the
  //  suit record's colors.torso is a static navy (0x1c2030) nobody keeps in
  //  sync — so the Tan Suit, the Powder-Blue Suit and the All-White Suit all
  //  wear a navy slab across the shoulders. Same class of fault in the tuxedo
  //  and (before this change) the pilot, whose record said navy while the
  //  painter drew a white shirt.
  //
  //  TWO FIXES, both DERIVED so a 23rd suit style is right without being told:
  //   1. THE ATLAS ANSWERS THE QUESTION. After a set is painted we READ THE
  //      PIXEL — the modal colour of a patch of the garment's own shoulder, on
  //      the jacket row when the look has a shell and the torso row otherwise.
  //      That is not an approximation of the garment colour, it IS the garment
  //      colour, for every painter that exists or ever will. Exported as
  //      CBZ.cityPaintedBodyHex(rec) for outfits.js's flat fallback.
  //   2. THE YOKE WEARS CLOTH. A second tiny canvas (128x32, four columns, one
  //      per box face) gives the slab a collar stand, a neckline in the shirt's
  //      own sampled colour, lapel wedges when the look has an open jacket, and
  //      a darker top face so the shoulder line stops reading as a lit box.
  //      Under CLOTH_FORMAL_NECK_V2 it also carries the COLLAR LEAVES and the
  //      TIE KNOT / BOW the painter declared (see THE FORMAL NECK, V2 above) —
  //      the slab is the collar zone, and the chest rows it covers can't.
  //      One texture per outfit KEY, cached beside the atlas — never per wearer.
  //
  //  The sample points are chosen to sit where shade() is transparent (its
  //  gradient is fully clear between 0.3 and 0.6 of a row), so the answer is
  //  the painter's literal fill and the audit delta goes to zero rather than to
  //  "close". One-line revert: CBZ.CONFIG.CLOTH_YOKE_PAINT = false.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.CLOTH_YOKE_PAINT == null) CBZ.CONFIG.CLOTH_YOKE_PAINT = true;
  function yokePaint() {
    const C = CBZ.CONFIG;
    return !C || C.CLOTH_YOKE_PAINT == null || !!C.CLOTH_YOKE_PAINT;
  }
  // MEASURE THE CANVAS, DON'T RE-DERIVE THE PAINTER. Modal (most common) opaque
  // pixel over a small patch of one atlas region — modal, not mean, because a
  // mean of cloth-plus-seam is a colour neither of them is. Runs once per
  // outfit key, on the build path only.
  function modalHex(ctx, row, col, x0, x1, y0, y1) {
    if (!ctx || typeof ctx.getImageData !== "function") return null;
    const c = COLS[col], cw = c[1] - c[0], r = ROWS[row], rh = r[1] - r[0];
    const px = Math.floor(r[2] + c[0] + x0 * cw), py = Math.floor(r[0] + y0 * rh);
    const pw = Math.max(1, Math.round((x1 - x0) * cw)), ph = Math.max(1, Math.round((y1 - y0) * rh));
    let d = null;
    try { d = ctx.getImageData(px, py, pw, ph); } catch (e) { return null; }
    const data = d && d.data;
    if (!data || !data.length) return null;
    const tally = {};
    let best = null, bestN = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;              // the jacket's alpha-cut gap is not cloth
      const h = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      const n = (tally[h] = (tally[h] || 0) + 1);
      if (n > bestN) { bestN = n; best = h; }
    }
    return best;
  }
  // the yoke's own micro-atlas: four columns, one per box face. 128x32 (it was
  // 64x16): the slab now carries the collar leaves and the KNOT — the whole
  // formal-neck read — and at 24px a knot was 3px wide. Still a 16 KB texture,
  // no mips, sampled at level 0 forever.
  const YW = 128, YH = 32;
  const YCOLS = { front: [0, 48], back: [48, 80], side: [80, 104], cap: [104, 128] };
  const YFACE = ["side", "side", "cap", "cap", "front", "back"];   // +x -x +y -y +z -z
  // the ONE look that must not get lapels: a plate carrier has none, and a
  // shirt-notch on a SWAT yoke would read as a tie under body armour.
  const YOKE_NO_LAPEL = { swat: 1, swat_unmarked: 1 };
  function yokeCanvas(bodyHex, neckHex, lapels, neck) {
    if (typeof document === "undefined" || !document.createElement) return null;
    const cv = document.createElement("canvas");
    cv.width = YW; cv.height = YH;
    const ctx = cv.getContext("2d");
    if (!ctx) return null;
    function R(col, x, y, w, h, css) {
      const k = YCOLS[col], kw = k[1] - k[0];
      ctx.fillStyle = css;
      ctx.fillRect(k[0] + x * kw, y * YH, Math.max(1, w * kw), Math.max(1, h * YH));
    }
    function Q(col, pts, css) {
      const k = YCOLS[col], kw = k[1] - k[0];
      ctx.fillStyle = css;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const x = k[0] + pts[i][0] * kw, y = pts[i][1] * YH;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
    }
    if (neck && neck.fp) { yokeTailored(ctx, R, Q, neckHex, neck); return cv; }
    const hasNeck = !!(neck && (neck.tie != null || neck.bow != null));
    const bc = hx(bodyHex);
    ctx.fillStyle = bc; ctx.fillRect(0, 0, YW, YH);
    // TOP FACE. The whole complaint about this box is that it is flat-lit and
    // proud of the chest, so the face that catches the most light is the one
    // that must be DARKER than the cloth beside it — that single value break is
    // what turns a lit slab into a shoulder.
    R("cap", 0, 0, 1, 1, tone(bodyHex, -0.16));
    R("cap", 0.36, 0, 0.28, 1, tone(bodyHex, -0.34));              // the neck opening from above
    R("side", 0, 0, 1, 0.32, tone(bodyHex, 0.1));                  // shoulder roll
    R("side", 0, 0.82, 1, 0.18, tone(bodyHex, -0.24));             // armhole seam
    R("back", 0, 0, 1, 0.46, tone(bodyHex, 0.09));                 // standing collar, from behind
    R("back", 0, 0.9, 1, 0.1, tone(bodyHex, -0.18));
    R("front", 0, 0, 1, 0.3, tone(bodyHex, 0.1));                  // collar stand catches the light
    R("front", 0, 0.86, 1, 0.14, tone(bodyHex, -0.2));             // chest seam shadow
    // the neckline / shirt band — wider at its base under neckwear, so the
    // knot never meets a body-colour corner at the slab's bottom edge
    if (hasNeck) Q("front", [[0.33, 0], [0.67, 0], [0.615, 1], [0.385, 1]], hx(neckHex));
    else Q("front", [[0.34, 0], [0.66, 0], [0.6, 1], [0.4, 1]], hx(neckHex));
    // ---- NECKWEAR ON THE SLAB (CLOTH_FORMAL_NECK_V2) ----------------------
    // The slab IS the collar zone: it overlaps the chest's top ~0.145 and
    // sits proud of it, so nothing painted up there can ever be seen. The
    // collar leaves and the KNOT/BOW are drawn HERE, the knot running to the
    // slab's bottom edge where the chest's blade continues it.
    if (hasNeck && neck.tie != null) {
      const w = neck.w != null ? neck.w : 0.09;
      const kb = w / 2;                              // knot base = the blade's half-width
      const kt = Math.min(0.08, w * 0.78);           // knot top, ~1.55x the blade
      const leaf = tone(neckHex, -0.13);
      // collar leaves: two facets folding down-and-out around the knot — the
      // outer tips run under the jacket lapels, exactly where a collar goes.
      const lf = [[0.355, 0.05], [0.5 - kt + 0.015, 0.1], [0.5 - kt - 0.005, 0.44], [0.415, 0.68]];
      Q("front", lf, leaf);
      Q("front", lf.map((p) => [1 - p[0], p[1]]), leaf);
      // THE KNOT IS THE READ (the chest painter's own grammar, moved to the
      // box a camera can see): wider than the blade, a shade darker, dimpled.
      Q("front", [[0.5 - kt, 0.14], [0.5 + kt, 0.14], [0.5 + kb, 1], [0.5 - kb, 1]], tone(neck.tie, -0.28));
      R("front", 0.5 - kt + 0.01, 0.14, 2 * (kt - 0.01), 0.09, tone(neck.tie, -0.08)); // top fold catches the light
      R("front", 0.487, 0.78, 0.026, 0.2, tone(neck.tie, -0.5));   // the dimple
    } else if (hasNeck) {
      // BOW at the collar band: two wings + a lighter centre knot.
      const bw2 = hx(neck.bow);
      const wing = [[0.375, 0.26], [0.478, 0.42], [0.478, 0.7], [0.375, 0.88]];
      Q("front", wing, bw2);
      Q("front", wing.map((p) => [1 - p[0], p[1]]), bw2);
      R("front", 0.462, 0.36, 0.076, 0.38, tone(neck.bow, 0.22));
    }
    if (lapels) {
      const lc = tone(bodyHex, 0.16);
      if (hasNeck) {
        // pulled OUTBOARD so the collar + knot own the centre; through the V2
        // shell's wide collar opening these read as the jacket collar rolling
        // over the shirt collar's tips.
        Q("front", [[0.13, 0], [0.32, 0], [0.37, 1], [0.1, 1]], lc);
        Q("front", [[0.87, 0], [0.68, 0], [0.63, 1], [0.9, 1]], lc);
        Q("front", [[0.17, 0], [0.27, 0], [0.225, 0.42]], bc);     // the notch step, cut back out
        Q("front", [[0.83, 0], [0.73, 0], [0.775, 0.42]], bc);
      } else {
        Q("front", [[0.24, 0], [0.4, 0], [0.44, 1], [0.2, 1]], lc);
        Q("front", [[0.6, 0], [0.76, 0], [0.8, 1], [0.56, 1]], lc);
        Q("front", [[0.27, 0], [0.36, 0], [0.315, 0.46]], bc);     // the notch step, cut back out
        Q("front", [[0.64, 0], [0.73, 0], [0.685, 0.46]], bc);
      }
    }
    return cv;
  }
  /* THE TAILORED COLLAR BAND (parts.fp): the band round the neck base is the
     SHIRT collar (or the garment's own, neck.band), laid out in the same
     body units as the shirt and jacket fronts (fpYokePainter), magnified
     YOKE_FP_K x so the band's front, only ~a third of a chest wide, spends
     the whole 48 px column: the knot is 3.5 cm at its base to meet the blade
     on the chest exactly, 5.5 cm across the top, dimpled, with the collar
     points' edges running down and out from beside it. The jacket's own
     collar hides the band's sides and back; they wear the band colour. */
  const YOKE_FP_K = 2.5;
  function yokeTailored(ctx, R, Q, neckHex, neck) {
    const band = neck.band != null ? neck.band : neckHex, bc = hx(band);
    const F = (pts) => pts.map((p) => [0.5 + p[0] * YOKE_FP_K, p[1]]);
    const FM = (pts) => pts.map((p) => [0.5 - p[0] * YOKE_FP_K, p[1]]);
    ctx.fillStyle = bc; ctx.fillRect(0, 0, YW, YH);
    R("cap", 0, 0, 1, 1, tone(band, -0.3));                         // the inside of the collar, from above
    for (const col of ["front", "side", "back"]) R(col, 0, 0, 1, 0.1, tone(band, 0.1));   // the fold
    if (neck.tie != null || neck.bow != null || neck.collar) {
      // the collar points: stand darker outside their edges, leaf lighter inside
      const kt = 0.052, kb = 0.032;
      const edge = [[kt, 0.1], [kt + 0.012, 0.1], [0.172, 1], [0.158, 1]];
      const stand = [[kt + 0.012, 0.1], [0.5, 0.1], [0.5, 1], [0.172, 1]];
      Q("front", F(stand), tone(band, -0.06)); Q("front", FM(stand), tone(band, -0.06));
      Q("front", F(edge), tone(band, -0.2)); Q("front", FM(edge), tone(band, -0.2));
      if (neck.tie != null) {
        const t = neck.tie;
        Q("front", F([[-kt, 0.1], [kt, 0.1], [kb, 1], [-kb, 1]]), tone(t, -0.16));
        Q("front", F([[-kt + 0.006, 0.1], [kt - 0.006, 0.1], [kt - 0.01, 0.2], [-kt + 0.01, 0.2]]), tone(t, 0.02));   // the top fold
        Q("front", F([[-0.005, 0.72], [0.005, 0.72], [0.004, 1], [-0.004, 1]]), tone(t, -0.45));                      // the dimple
      } else if (neck.bow == null) {                                // an open collar: the top button undone
        Q("front", F([[-kt, 0.1], [kt, 0.1], [0, 1]]), tone(band, -0.3));
      } else {
        const b = neck.bow;
        // the top half of the bow (paintBow puts the rest on the chest below)
        const wing = [[0.13, 0.22], [0.02, 0.5], [0.02, 1], [0.13, 1]];
        Q("front", F(wing), hx(b)); Q("front", FM(wing), hx(b));
        Q("front", F([[-0.024, 0.45], [0.024, 0.45], [0.024, 1], [-0.024, 1]]), tone(b, 0.2));
      }
    } else if (neck.open) {
      Q("front", F([[-0.075, 0], [0.075, 0], [0, 0.95]]), tone(band, -0.32));   // the open neck
    }
  }

  // ONE UV-remapped box per yoke SIZE (adult male / female / the child bands —
  // a handful, ever), same shape as clothGeom's cache.
  const yokeGeoms = {};
  const YOKE_PAINTER = {
    key: "yoke",
    fn: function (face, u, v) { const col = YCOLS[face] || YCOLS.side; return [(col[0] + u * (col[1] - col[0])) / YW, v]; },
  };
  function yokeGeom(dims) {
    const key = dims[0].toFixed(3) + "," + dims[1].toFixed(3) + "," + dims[2].toFixed(3);
    let g = yokeGeoms[key];
    if (g) return g;
    g = new THREE.BoxGeometry(dims[0], dims[1], dims[2]);
    const uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) {
      const col = YCOLS[YFACE[f]];
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v, u = uv.getX(i);
        uv.setXY(i, (col[0] + u * (col[1] - col[0])) / YW, uv.getY(i));
      }
    }
    uv.needsUpdate = true;
    g._shared = true;
    yokeGeoms[key] = g;
    return g;
  }

  // ============================================================
  //  THE CACHE — one set per outfit key, shared by every wearer.
  // ============================================================
  const sets = {};                                  // key → {mat, tex, parts}
  // ---- CACHE-KEY CLASSES (tables, not branches) ----------------------------
  // COLOR_KEYED: same painter, one atlas PER COLOR, so the wardrobe can cast a
  //   dozen dress/hoodie/pyjama colors without collapsing them to one texture.
  //   (`hoodie` is in here to fix a real collision: the buyable Grey Hoodie and
  //   Black Hoodie both resolved to the bare key "hoodie" and therefore SHARED
  //   whichever atlas was built first.)
  // SKIN_KEYED: garments that show bare skin in the atlas (a tank's arms, a
  //   child's shins). The shared atlas can't know a wearer's tone unless the
  //   tone is part of the key — a handful of atlases, never one per rig.
  const COLOR_KEYED = { chore: 1, varsity: 1, dress: 1, sundress: 1, hoodie: 1, blouse: 1, onesie: 1, pyjamas: 1, school: 1, schoolgirl: 1, kidhoodie: 1 };
  const SKIN_KEYED = { wifebeater: 1, romper: 1, kidtee: 1, pinafore: 1, inmate_tank: 1 };

  // ============================================================
  //  SUIT_STYLES — the parameterized suit catalog. A suit's cache key is
  //  "suit|"+index, so these INDICES ARE A STABLE CONTRACT (outfits.js / NPC
  //  casting references "suit|N"). Append new styles to the END only; never
  //  reorder. Each: {body, tie, pattern, db, vest, lapel, legs, name}.
  //  tux:true routes through PAINT.tuxedo instead of PAINT.suit.
  // ============================================================
  const SUIT_STYLES = [
    // 0-3: the bread-and-butter 2-piece notch business suits
    { name: "Charcoal Suit",            body: 0x2c2f36, tie: 0x7a1f2b, pattern: "solid" },
    { name: "Navy Suit",                body: 0x1c2438, tie: 0x8a1f2b, pattern: "solid" },
    { name: "Mid-Grey Suit",            body: 0x53585f, tie: 0x274690, pattern: "solid" },
    { name: "Black Suit",               body: 0x191a1f, tie: 0x9a9da3, pattern: "solid" },
    // 4-5: pinstripe
    { name: "Navy Pinstripe Suit",      body: 0x1b2236, tie: 0x6e1f2b, pattern: "pinstripe" },
    { name: "Charcoal Pinstripe Suit",  body: 0x2b2e35, tie: 0x274690, pattern: "pinstripe" },
    // 6-7: double-breasted peak
    { name: "Navy Double-Breasted Suit",     body: 0x1a2236, tie: 0x8a1f2b, pattern: "solid", db: true, lapel: "peak" },
    { name: "Charcoal Double-Breasted Suit", body: 0x2a2d34, tie: 0x1c1d22, pattern: "solid", db: true, lapel: "peak" },
    // 8-10: 3-piece (waistcoat)
    { name: "Charcoal 3-Piece Suit",    body: 0x2c2f36, tie: 0x7a1f2b, pattern: "solid", vest: true },
    { name: "Navy 3-Piece Suit",        body: 0x1c2438, tie: 0x274690, pattern: "solid", vest: true },
    { name: "Burgundy 3-Piece Suit",    body: 0x4a1c28, tie: 0x1c1d22, pattern: "solid", vest: 0x3a1620 },
    // 11-14: color/seasonal suits
    { name: "Tan Suit",                 body: 0xae9468, tie: 0x4a3422, pattern: "solid", legs: 0xa68d62 },
    { name: "Olive Suit",              body: 0x55582f, tie: 0x2c2c20, pattern: "solid", legs: 0x4d5029 },
    { name: "Burgundy Dinner Suit",     body: 0x5a1f2c, tie: 0x141519, pattern: "solid", lapel: "shawl" },
    { name: "Powder-Blue Suit",         body: 0x7d9bb8, tie: 0x24405e, pattern: "solid", legs: 0x6f8da8 },
    { name: "All-White Suit",           body: 0xe9e7df, tie: 0x9a9d9a, pattern: "solid", legs: 0xe2e0d6 },
    // 15-16: patterned tailoring
    { name: "Brown Glen-Check Suit",    body: 0x6e5c44, tie: 0x3a2c1e, pattern: "glen", legs: 0x655439 },
    { name: "Grey Windowpane Suit",     body: 0x595d63, tie: 0x6e1f2b, pattern: "windowpane" },
    // 17-20: TUXEDOS (tux:true)
    { name: "Black Shawl Tuxedo",       tux: true, body: 0x16171c, lapel: "shawl" },
    { name: "Midnight-Blue Tuxedo",     tux: true, body: 0x141a2e, lapel: "shawl" },
    { name: "White Dinner Jacket",      tux: true, body: 0xeae8e0, lapel: "shawl", legs: 0x16171c, lapelCss: "rgb(225,222,212)" },
    { name: "Double-Breasted Peak Tuxedo", tux: true, body: 0x16171c, lapel: "peak", db: true },
    // 22: the protective-detail uniform (outfits.js CAT.detail; warlord's black suit too):
    // near-black two-piece, white shirt, BLACK tie. "Black Suit" (3) wears a banker's grey tie.
    { name: "Detail Black",             body: 0x121318, tie: 0x08090c, pattern: "solid", legs: 0x101115, pin: "detail" },
    // 23-28: THE ROLE SUITS (owner: "do a run on suits for Gang City,
    // especially for the executive and the president... a ton of suits worn
    // by staff look so fake"). Tailored navy / charcoal worsted for the
    // President and the top floor, a chalk stripe for some executives,
    // light-blue shirts, a real knotted tie, a square and a pin; the staff
    // in cheaper off-the-rack grey or black, cut boxier (`boxy`).
    { name: "President Navy",           body: 0x1b2540, tie: 0xa3162b, pattern: "solid", legs: 0x19223a, square: true, pin: "flag" },
    { name: "Executive Charcoal Chalk", body: 0x2a2d35, tie: 0x1f3f7a, pattern: "chalk", legs: 0x272a31, shirt: 0xd6e4f2, square: true, pin: "gold" },
    { name: "Executive Navy",           body: 0x1d2639, tie: 0x6e1f2b, pattern: "solid", legs: 0x1b2335, shirt: 0xd6e4f2 },
    { name: "Cabinet Charcoal",         body: 0x2c2f36, tie: 0x24405e, pattern: "solid", legs: 0x292c33, pin: "flag" },
    { name: "Staff Grey",               body: 0x5d6168, tie: 0x2b3d5c, pattern: "solid", legs: 0x585c63, boxy: true },
    { name: "Staff Black",              body: 0x1c1d22, tie: 0x3a3d44, pattern: "solid", legs: 0x1a1b20, boxy: true },
    // Keep role-only indices 22–28 stable for existing worlds.
    { name: "Sand Linen Suit", body: 0xc6b393, legs: 0xb5a384, shirt: 0xfaf5eb, tie: 0x64372c, pattern: "linen", square: true },
    { name: "Forest Tweed Suit", body: 0x384738, legs: 0x344030, vest: 0x67553c, tie: 0x832d25, pattern: "tweed" },
    { name: "Slate Chalk-Stripe Suit", body: 0x38475b, tie: 0x222738, pattern: "chalk", db: true, lapel: "peak" },
    { name: "Ivory Waistcoat Suit", body: 0x343339, vest: 0xeee4cb, tie: 0x7e3345, lapel: "peak", pattern: "solid" },
    { name: "Plum Velvet Tuxedo", body: 0x44213d, legs: 0x19171e, tux: true, lapel: "shawl", lapelCss: "#251622" },
    { name: "Ivory Peak Tuxedo", body: 0xe9dfc7, legs: 0x19191f, tux: true, lapel: "peak", lapelCss: "#27252a", db: true },
  ];
  CBZ.citySuitStyles = SUIT_STYLES;                 // outfits.js reads names/indices

  // resolve an outfit record/id to a cache key (null = no painted look)

  function keyOf(rec, ch) {
    if (!rec) return null;
    const id = rec.id || (typeof rec === "string" ? rec : null);
    if (!id) return null;
    const c = rec.colors || {};
    if (id.indexOf("gang:") === 0) {
      // a crew's own cut in the crew's colours: one atlas per cut and colours
      if (c.tr) return "trade|" + TRADE_KEY.map((k) => (c[k] === true ? 1 : c[k] != null ? c[k] : "")).join("|") + "|" + (c.sheer ? (c.skin != null ? c.skin | 0 : ch && ch.skinTone != null ? ch.skinTone | 0 : 0xcf9a72) : "");
      return "crew|" + (c.cut || "hoodie") + (c.up ? "+" : "") + "|" + (c.torso | 0) + "|" + (c.collar | 0) + "|" + (c.legs | 0) + "|" + (c.accent != null ? c.accent | 0 : -1);
    }
    if (CIVVIE_IDS[id] && !rec.forcePaint) {         // the street nobody
      // PLAIN by default — let recolorRig paint flat shirt + jean legs + shoes.
      // (a BOUGHT hoodie sets rec.forcePaint so the painted look still applies.)
      if (plainCivvies()) return null;
      return "basics|" + (c.torso != null ? c.torso | 0 : 0x8a939c);
    }
    // color-keyed garments: same painter, distinct cache per color so the store
    // can sell a dozen dress colors without collapsing them to one texture.
    if (COLOR_KEYED[id]) {
      return id + "|" + (c.torso != null ? c.torso | 0 : 0) + "|" + (c.collar != null ? c.collar | 0 : 0);
    }
    if (id === "suit") {
      // style index: explicit rec.style wins; else derive a stable per-rig pick.
      let si = (rec.style != null) ? (rec.style | 0)
        : (ch && ch.group && ch.group.id != null ? (ch.group.id % SUIT_STYLES.length) : 0);
      if (si < 0 || si >= SUIT_STYLES.length) si = 0;
      return "suit|" + si;
    }
    if (id === "police" && (c.rank || (c.torso != null && c.torso !== 0x24407a))) return "police|" + (c.rank || "") + (c.short ? "~" : "") + "|" + (c.torso | 0) + "|" + (c.legs | 0);
    if (id === "coveralls" && c.torso != null && (c.torso !== 0x3a4150 || c.clean)) return "coveralls|" + (c.torso | 0) + "|" + (c.clean ? 1 : 0);
    if (id === "jockey") return "jockey|" + (c.torso | 0) + "|" + (c.arms | 0) + "|" + (c.collar | 0) + "|" + (c.silk || "plain");
    if (id === "stage") return "stage|" + (c.cut || "revue") + "|" + (c.torso | 0) + "|" + (c.accent | 0) + "|" + (c.legs | 0) + "|" + (c.coat != null ? c.coat | 0 : -1);
    if (id === "trade") return "trade|" + TRADE_KEY.map((k) => (c[k] === true ? 1 : c[k] != null ? c[k] : "")).join("|") + "|" + (c.sheer ? (c.skin != null ? c.skin | 0 : ch && ch.skinTone != null ? ch.skinTone | 0 : 0xcf9a72) : "");
    if (id === "militant") return "militant|" + (c.cut || "field") + (c.legsCamo ? "+" : "") + "|" + (c.torso | 0) + "|" + (c.collar | 0) + "|" + (c.legs | 0);
    // sleeping rough: one atlas per man in the table (city/outfits.js ROUGH), not per person
    if (id === "homeless") return "homeless|" + (c.look || "parka") + "|" + (c.torso | 0) + "|" + (c.collar | 0) + "|" + (c.legs | 0);
    if (id === "construction") return "construction|" + (c.torso != null ? c.torso | 0 : 0xff5f08);
    // skin-showing garments: the bare shoulders/arms/shins in the atlas must
    // match the WEARER's actual skin, so the tone joins the cache key (one
    // atlas per tone actually seen — a handful, not per-rig). Garment color
    // rides too, so two kids in different tees don't share one texture.
    if (SKIN_KEYED[id]) {
      const sk = (c.skin != null) ? c.skin | 0 : (ch && ch.skinTone != null ? ch.skinTone | 0 : 0xcf9a72);
      // (ink is NOT part of the picture any more: bare arms are the wearer's
      // own flat skin and entities/tattoo.js inks them, so a yard of inked
      // men in tanks shares one atlas per skin tone)
      return id + "|" + (c.torso != null ? c.torso | 0 : 0) + "|" + sk;
    }
    // a closet recipe (cityApplyComposite): one atlas per recipe worn
    if (id === "comp") return "comp|" + COMP_FIELDS.map((k) => (c[k] != null ? c[k] | 0 : -1)).join("|");
    // a town's own force (frontier/law.js): the same cut, its own colours. Under the one name "sheriff" every deputy in the
    // country wore whatever the first one met had been painted.
    if (id === "sheriff" && c.torso != null) return "sheriff|" + (c.torso | 0) + "|" + (c.legs | 0);
    if (PAINT[id]) return id;
    // …and anything with no painter at all keeps the flat-colour path in
    // outfits.js recolorRig. (leather / designer / tactical used to land here —
    // the three most expensive fits in the catalog rendering as flat boxes.
    // They have painters now and resolve on the line above.)
    return null;
  }

  // ============================================================
  //  THE DEFAULT-LOOK GUARANTEE — a cloth region may never render NOTHING.
  //
  //  OWNER (2026-07-29, verbatim): "there's some weird NPCs that have no
  //  outfit, and it's like invisible where the outfit should be. It's dumb —
  //  instead of just having a default look."
  //
  //  The producer that shipped is named in entities/character.js (a rig never
  //  tagged itself `userData.dynamic`, so the build-time static passes merged
  //  its untagged chest / yoke / pelvis out of the scene graph). This block is
  //  the SECOND failure the same symptom has available to it, closed the same
  //  day, because it is the one no caller audit could ever prevent.
  //
  //  WHY THIS LIVES AT THE MATERIAL SEAM AND NOT AT THE CALLERS. Every painted
  //  garment in this game is ONE MeshLambertMaterial + ONE CanvasTexture per
  //  outfit KEY, shared by every wearer, and it wears `alphaTest: 0.5`. That
  //  combination has a failure mode nothing else in the engine has: if the
  //  texture ever stops sampling, EVERY texel fails the alpha test and the mesh
  //  is DISCARDED ENTIRELY — so torso/arms/legs vanish while the head, hands,
  //  hair and shoes (which are not on the atlas) keep drawing, for every wearer
  //  of that key at once. That is the owner's screenshot exactly, and a caller
  //  audit can never prevent it, because the caller did nothing wrong.
  //
  //  So the cache validates ITSELF (getSet below rebuilds a dead entry), the
  //  clone bank re-clones off the live entry, dress() refuses to install a
  //  degenerate box, and restore() refuses to hand a dead material back to a
  //  body. Whoever kills a texture, the next dress heals it — and outfits.js's
  //  sweep re-dresses the bodies that were already wearing the corpse.
  //
  //  Flag: CBZ.CONFIG.CITY_OUTFIT_GUARANTEE (declared in city/outfits.js, the
  //  file that owns the repair; undefined reads ON — the plainCivvies() shape).
  //  Off = this file behaves exactly as it did.
  // ============================================================
  function outfitGuarantee() {
    const C = CBZ.CONFIG;
    return !C || C.CITY_OUTFIT_GUARANTEE == null || !!C.CITY_OUTFIT_GUARANTEE;
  }
  const DEFAULT_CLOTH = 0x8a939c;                  // outfits.js's own civShirtFor fallback grey
  const DEFAULT_LEGS = 0x39414f;                   // == outfits.js JEAN
  // Is this material capable of putting pixels on the screen? A flat material
  // always is. A PAINTED one is only as good as its atlas: r128 leaves no
  // "disposed" flag on a Texture, so buildSet marks its own (below) and we also
  // read the canvas the texture actually samples — a zero-sized or detached
  // image is the other way a CanvasTexture goes quiet.
  function clothMatOk(mat) {
    if (!mat) return false;
    if (mat.visible === false) return false;
    if (mat.transparent && mat.opacity <= 0.02) return false;
    const map = mat.map;
    if (!map) return true;
    if (map._cbzDead) return false;
    if (map._cbzLazy && map._cbzLazyW > 0) return true;   // paints itself when read (core/texfree.js)
    const img = map.image;
    return !!(img && img.width > 0 && img.height > 0);
  }
  function geomOk(g) {
    if (!g) return false;
    const p = g.parameters;
    if (p && !(p.width > 0 && p.height > 0 && p.depth > 0)) return false;
    const pos = g.attributes && g.attributes.position;
    return !pos || pos.count > 0;
  }
  // "is this cloth mesh actually drawing?" — the ONE question the repair sweep
  // asks. Deliberately tests the MESH, never its ancestors: gore.js's
  // dismemberment hides the limb PIVOT (ch.parts.ll), so a severed leg is not a
  // bare leg and must never be repaired back on.
  function clothMeshRenders(mesh) {
    if (!mesh) return false;
    if (mesh.visible === false) return false;
    if (!mesh.parent) return false;
    if (!geomOk(mesh.geometry)) return false;
    if (!clothMatOk(mesh.material)) return false;
    /* THE THIRD WAY A GARMENT STOPS DRAWING, and the only one the four tests
       above cannot see. entities/pedinstance.js (default ON since 2026-08-03)
       stops a body part rendering by moving it to a private LAYER and drawing
       it from an InstancedMesh pool instead — deliberately NOT by touching
       `visible`, because `visible` on a rig part is gameplay state here. So a
       pooled part that lost its pool slot is `visible`, parented, geometrically
       sound and holding a live material, and every line above calls it healthy
       while the person has a hole in them. Ask the file that hid it; it is the
       only one that knows. Degrade-safe: absent, or a mesh it does not own,
       returns null and this line is a no-op. */
    if (CBZ.pedInstanceDraws && CBZ.pedInstanceDraws(mesh) === false) return limbOff(mesh);
    return true;
  }
  /* ...BUT A SLEEVE ON AN ARM THAT IS OFF IS NOT A HOLE. The instancer parks every
     part of a limb that is hidden at its pivot, as it should, and answers "no, I do
     not draw it": the man who had lost an arm counted as bare, was "repaired", and
     came out of it in another man's clothes. */
  function limbOff(mesh) { for (let q = mesh.parent; q; q = q.parent) if (q.visible === false) return true; return false; }
  CBZ.cityLimbOff = limbOff;
  CBZ.cityClothMatOk = clothMatOk;
  CBZ.cityClothMeshRenders = clothMeshRenders;

  /* THE BODY UNDER A SHELL WEARS THE SHELL. A jacketed look is two layers:
     the torso (torso row) and the jacket shell held 3-6 mm off it (jacket row,
     alpha-cut at the open V). The torso row was the SHIRT all the way round,
     white on every suit, so anywhere the inner surface reached the outer one
     — the gap between the stand collar and the shirt collar seen from above,
     the shoulder where the pad meets the arm, a swinging arm pressing the
     shell, the depth buffer at range on a phone — white showed through the
     jacket: the owner's "you can see their undershirt", the white-rimmed
     shoulders from above, and white speckle on a dark suit. A real jacket
     hides the shirt everywhere but the V, so the torso row now carries the
     shell's own cloth wherever the shell is opaque, and keeps what the painter
     drew (shirt, tie, waistcoat) only where the shell is cut, plus a 2-texel
     margin so the V never shows a sliver of jacket on the shirt. Same atlas,
     same material, no geometry: the inner layer is simply invisible where it
     is covered, whatever the pose, the depth precision or the body.
     The two rows share columns (u matches: front in body units on a tailored
     look, face fraction otherwise) but not box spans: v_jacket = 0.028 +
     0.951 v_torso (TAILORING's landmark table — collarbone 0.09 vs 0.065, hip
     joint 0.97 vs 0.99, every body within 0.03). */
  const SHELL_V0 = 0.028, SHELL_VK = 0.951, SHELL_MARGIN = 3;
  /* THE SHEET IS READ ONCE, WHEN IT IS FIRST PAINTED, AND NEVER AGAIN. A look gives its canvas back
     after the upload and is painted anew when somebody wears it once more; each time it asked its own
     pixels which colour the trousers were and where the coat is cut, and on a canvas the browser draws
     on the card that waits for everything the card has to do: a third of a second, in the street
     (2026-12-24). The answers are the look's own and never change: they are kept with it (`known`:
     the shell's colour, the trousers' colour, and the shirt's rows as they came out under the shell,
     packed as runs), and the second painting asks nothing. */
  function packRuns(px) {
    const P = new Uint32Array(px.buffer, px.byteOffset, px.length >> 2), out = [];
    for (let i = 0; i < P.length;) { const c = P[i]; let j = i + 1; while (j < P.length && P[j] === c) j++; out.push(j - i, c); i = j; }
    return new Uint32Array(out);
  }
  function putRuns(ctx, Z, x, y, w, h) {
    const T = ctx.createImageData ? ctx.createImageData(w, h) : null; if (!T || !T.data) return false;
    const P = new Uint32Array(T.data.buffer, T.data.byteOffset, w * h);
    for (let i = 0, o = 0; i < Z.length; i += 2) { P.fill(Z[i + 1], o, o + Z[i]); o += Z[i]; }
    ctx.putImageData(T, x, y); return true;
  }
  function askedOnce(known, name, ask) { if (known && known[name] !== undefined) return known[name]; const h = ask(); if (known) known[name] = h; return h; }
  function coverUnderShell(ctx, known) {
    if (known && known.shirt && putRuns(ctx, known.shirt, ROWS.torso[2], ROWS.torso[0], W0 / 2, ROWS.torso[1] - ROWS.torso[0])) return;
    if (!ctx || typeof ctx.getImageData !== "function" || typeof ctx.putImageData !== "function") return;
    // a hi-res repaint (CBZ.cityClothesHiRes) draws through ctx.scale(k, k);
    // this pass works in device pixels, so it scales its own layout by k
    // (k = 1 for every atlas the painted body wears: the exact old pass)
    const k = ctx.canvas && ctx.canvas.width > W0 ? Math.round(ctx.canvas.width / W0) : 1;
    const W = W0 / 2 * k;                             // (one sheet's width: the shirt's and the shell's lie side by side)
    const jr = [ROWS.jacket[0] * k, ROWS.jacket[1] * k], tr = [ROWS.torso[0] * k, ROWS.torso[1] * k], jh = jr[1] - jr[0], th = tr[1] - tr[0];
    let J, T;
    try { J = ctx.getImageData(ROWS.jacket[2] * k, jr[0], W, jh); T = ctx.getImageData(ROWS.torso[2] * k, tr[0], W, th); } catch (e) { return; }
    const jd = J && J.data, td = T && T.data;
    if (!jd || !td || jd.length !== W * jh * 4 || td.length !== W * th * 4) return;
    // the shell's cut, grown by the margin INSIDE its own face column (a
    // column edge is a seam on the body, not the edge of a hole)
    const cols = [], colOf = new Int16Array(W);
    for (const c in COLS) cols.push([COLS[c][0] * k, COLS[c][1] * k]);
    for (let x = 0; x < W; x++) for (let c = 0; c < cols.length; c++) if (x >= cols[c][0] && x < cols[c][1]) colOf[x] = c;
    const open = new Uint8Array(W * jh), M = SHELL_MARGIN * k;
    for (let y = 0; y < jh; y++) for (let x = 0; x < W; x++) {
      if (jd[(y * W + x) * 4 + 3] >= 128) continue;
      const c = cols[colOf[x]];
      for (let yy = Math.max(0, y - M); yy <= Math.min(jh - 1, y + M); yy++)
        for (let xx = Math.max(c[0], x - M); xx <= Math.min(c[1] - 1, x + M); xx++) open[yy * W + xx] = 1;
    }
    for (let y = 0; y < th; y++) {
      const yj = Math.min(jh - 1, Math.max(0, Math.floor((SHELL_V0 + SHELL_VK * (y + 0.5) / th) * jh)));
      for (let x = 0; x < W; x++) {
        const j = yj * W + x;
        if (open[j]) continue;                    // the V: the shirt shows here
        const ti = (y * W + x) * 4, ji = j * 4;
        td[ti] = jd[ji]; td[ti + 1] = jd[ji + 1]; td[ti + 2] = jd[ji + 2]; td[ti + 3] = 255;
      }
    }
    ctx.putImageData(T, ROWS.torso[2] * k, tr[0]);
    if (known && k === 1) known.shirt = packRuns(td);
  }

  let _deadCanvases = 0;
  // pre-fill the WHOLE atlas opaque (base cloth color) so rows a painter
  // skips can never mip-blend transparency into a used row at distance
  // (alphaTest would eat the edge texels). Painters overdraw their rows;
  // the jacket's gap/cap clears cut through this layer too.
  function clothFill(ctx, key, c) {
    ctx.fillStyle = hx(c.torso != null ? c.torso : (key.split("|")[1] | 0) || 0x444444);
    ctx.fillRect(0, 0, W, H);
  }
  // A fold picks up light at its lip and loses it in the hollow. Work in the
  // panel's native texels so that the two stay together on the narrow sleeve
  // and back columns, even on the shop's enlarged canvas. The tapered ends
  // disappear into the cloth instead of crossing the body in horizontal bars.
  function fabricFinish(P, parts, kind, c) {
    const ctx = P.ctx, body = parts.jacket ? P.J : P.T;
    const cut = kind === "trade" || kind === "crew" ? c.cut : kind;
    const pressed = !!parts.neck?.tie || /^(suit|suit2|blazer|tuxedo|warden|pilot|police|security|sheriff|waiter|office|porter)$/.test(cut);
    const denim = cut === "denimj" || cut === "denim_jacket" || cut === "farmer";
    const gloss = /^(leather|leathj|silk|slip|wind|bomber|puffer|track|tracksuit|ski|ski_patrol)$/.test(cut);
    const jeans = kind === "trade" && c.denim || cut === "farmer";
    const short = kind === "kidtee" || kind === "romper" || kind === "pinafore";
    const crop = cut === "crop", open = parts.bareNeck || parts.sleeves === "none";
    const dim = "rgba(10,12,18,0.17)", edge = "rgba(252,240,214,0.085)";
    function fold(R, col, x0, y0, x1, y1, width, shine) {
      const row = ROWS[R === P.A ? "arm" : R === P.L ? "leg" : R === P.J ? "jacket" : "torso"];
      const cx = COLS[col], w = cx[1] - cx[0], h = row[1] - row[0];
      const x = (x0 + x1) * 0.5, y = (y0 + y1) * 0.5;
      const dx = (x1 - x0) * w, dy = (y1 - y0) * h;
      const s = (dx < 0 ? -width : width) / Math.hypot(dx, dy);
      const a = -dy * s, b = dx * s, u = row[2] + cx[0] + x * w, v = row[0] + y * h;
      const g = ctx.createLinearGradient(u - a, v - b, u + a, v + b);
      g.addColorStop(0, "#ffffff00");
      g.addColorStop(shine ? 0.39 : 0.30, shine ? "#daeaff21" : "#fff6e610");
      g.addColorStop(0.48, "#ffffff00");
      g.addColorStop(0.49, "#090c1400");
      g.addColorStop(0.62, shine ? "#090c1433" : "#090c1426");
      g.addColorStop(1, "#090c1400");
      // Feather the ends too. A single opaque lozenge reads as a slit.
      const sx = x - x0, sy = y - y0;
      ctx.globalAlpha = 0.29;
      for (let i = 0; i < 3; i++) {
        const t = 1 - i * 0.20, r = (1 - i * 0.21);
        R.poly(col, [[x - t*sx, y - t*sy], [x - r*a/w, y - r*b/h],
          [x + t*sx, y + t*sy], [x + r*a/w, y + r*b/h]], g);
      }
      ctx.globalAlpha = 1;
    }
    // The atlas also contains skin, labels, the cut-out front of the jacket,
    // and two colour probes for the collar. Keep the neckline and chest clear.
    ctx.save(); ctx.globalCompositeOperation = "source-atop";
    if (parts.torso) {
      const waist = crop ? 0.48 : 0.70;
      if (!open) {
        if (!pressed || parts.jacket) {
          fold(body, "front", 0.015, 0.28, 0.25, 0.19, 5, gloss);
          fold(body, "front", 0.98, 0.27, 0.79, 0.205, 5, gloss);
        }
        fold(body, "back", 0.02, 0.29, 0.33, 0.46, 3.5, gloss);
        fold(body, "back", 0.98, 0.29, 0.71, 0.43, 3.5, gloss);
      }
      if (pressed) {
        // Long darts lead into the waist of a fitted coat.
        for (const x of [0.29, 0.71]) fold(body, "back", x, 0.35, x, 0.82, 2.5, false);
        fold(body, "front", 0.28, 0.52, 0.32, 0.78, 3, false);
        fold(body, "front", 0.72, 0.52, 0.68, 0.78, 3, false);
      } else {
        fold(body, "front", 0.02, waist + 0.035, 0.36, waist - 0.055, gloss ? 5 : 7, gloss);
        fold(body, "front", 0.96, waist - 0.073, 0.68, waist + 0.035, 6, gloss);
        fold(body, "back", 0.01, waist - 0.07, 0.72, waist + 0.03, 7, gloss);
        if (gloss) fold(body, "front", 0.78, open ? 0.4 : 0.18, 0.72, 0.68, 6, true);
      }
      // A turned side seam. Work jackets have a second row of warm thread.
      const top = open ? 0.36 : 0.23, length = waist + 0.066 - top;
      body.rect("side", 0.44, top, 0.064, length, dim);
      body.rect("side", 0.505, top, 0.062, length, denim ? "#f5c58140" : edge);
      if (denim || cut === "western" || cut === "work") {
        body.rect("back", 0, 0.207, 1, 0.010, dim);
        body.rect("back", 0, 0.218, 1, 0.006, "#f5c58138");
        body.rect("back", 0, 0.233, 1, 0.006, "#f5c58128");
      }
    }
    if (parts.arms || parts.sleeveArt) {
      if (short || parts.sleeveArt) {
        fold(P.A, "front", 0.06, 0.22, 0.72, 0.16, 2.6, false);
      } else {
        fold(P.A, "front", 0.03, 0.54, 0.85, 0.615, 3.4, gloss);
        fold(P.A, "front", 0.98, 0.52, 0.39, 0.57, 2.4, gloss);
        fold(P.A, "side", 0, 0.61, 1, 0.55, 3, gloss);
        if (!pressed) fold(P.A, "back", 0.03, 0.87, 0.9, 0.81, 4, gloss);
        if (gloss) fold(P.A, "front", 0.33, 0.04, 0.39, 0.49, 10, true);
      }
    }
    // Stockings, shorts, bare shins and skirt lining are different surfaces.
    if (parts.legs && !parts.hem && !short && !(kind === "trade" && (c.shorts || c.skirt || c.skirtc != null))) {
      if (pressed) {
        fold(P.L, "front", 0.50, 0.06, 0.505, 0.96, 8, false);
        fold(P.L, "back", 0.50, 0.55, 0.505, 0.96, 4, false);
      }
      if (jeans) {
        P.L.rect("side", 0.38, 0.015, 0.04, 0.93, "#f9c4823b");
        P.L.rect("side", 0.58, 0.015, 0.04, 0.93, "#f9c48230");
        fold(P.L, "front", 0.09, 0.19, 0.67, 0.13, 3.6, false);
        fold(P.L, "front", 0.07, 0.22, 0.51, 0.21, 2.1, false);
      }
      fold(P.L, "back", 0.09, 0.50, 0.95, 0.435, 3.2, false);
      fold(P.L, "front", 0.96, 0.54, 0.20, 0.49, 3.1, false);
      fold(P.L, "front", 0.02, 0.84, 0.86, 0.92, 4.2, false);
      if (!pressed) fold(P.L, "back", 0.91, 0.84, 0.15, 0.89, 3.5, false);
    }
    ctx.restore();
  }

  // the garment painters for this key over a filled atlas; null = no painter
  function clothPaint(ctx, key, c, known) {
    const P = { T: rowPainter(ctx, "torso"), J: rowPainter(ctx, "jacket"), A: rowPainter(ctx, "arm"), L: rowPainter(ctx, "leg"), ctx: ctx };
    const kind = key.split("|")[0];
    let parts = null;
    if (kind === "suit") {
      const st = SUIT_STYLES[(key.split("|")[1] | 0)] || SUIT_STYLES[0];
      parts = st.tux ? PAINT.tuxedo(P, c, st) : PAINT.suit(P, c, st);
    }
    else if (kind === "basics") parts = PAINT.basics(P, { torso: key.split("|")[1] | 0 });
    else if (kind === "construction") parts = PAINT.construction(P, { torso: key.split("|")[1] | 0, collar: c.collar, legs: c.legs, arms: c.arms });
    else if (kind === "gang") { const seg = key.split("|"); parts = PAINT.gang(P, { torso: seg[1] | 0, collar: seg[2] | 0, legs: c.legs }); }
    // the WEARER's skin tone isn't in rec.colors (it comes off the rig), so it
    // rides the cache key and is handed back to the painter here. The garment
    // colors stay exactly where every other painter reads them: rec.colors.
    else if (SKIN_KEYED[kind]) { const seg = key.split("|"); parts = PAINT[kind](P, Object.assign({}, c, { skin: seg[2] | 0 })); }
    else if (kind === "trade" && c.sheer) parts = PAINT.trade(P, Object.assign({}, c, { skin: key.slice(key.lastIndexOf("|") + 1) | 0 }));
    else if (PAINT[kind]) parts = PAINT[kind](P, c);
    if (parts && parts.jacket) coverUnderShell(ctx, known);
    // (in the armhole the shirt under it shows a finger wide, its stripes drawn out along the seam: there it is plain cloth)
    if (parts && parts.jacket && (parts.fp || c.cut === "coat")) { const h = askedOnce(known, "shell", () => modalHex(ctx, "jacket", "front", 0.02, 0.22, 0.32, 0.6)); if (h != null) { P.T.rect("front", 0, 0, 0.19, 0.50, hx(h)); P.T.rect("front", 0.81, 0, 0.19, 0.50, hx(h)); P.T.rect("side", 0, 0, 1, 0.50, hx(h)); P.T.rect("back", 0, 0, 0.26, 0.50, hx(h)); P.T.rect("back", 0.74, 0, 0.26, 0.50, hx(h)); } }
    if (parts && P.T.tied) parts.tied = P.T.tied;
    if (parts && parts.legs && !parts.hips && !parts.seat) { hipPanel(ctx, parts, c, known); parts.panel = 1; }
    if (parts) fabricFinish(P, parts, kind, c);
    return parts;
  }
  /* THE HIPS ARE THE TOP OF THE TROUSERS. They were a flat tint between a painted shirt and
     painted legs, or a grey mask in another shade: seen from in front, a pair of briefs. They
     wear a panel of the garment's own sheet now, in the very colour the legs start with: the
     waistband, the fly, the pockets. It lies where this garment has room: the jacket's sheet
     if it has no jacket, else the foot of the shirt's (that is tucked in there). */
  const PANEL_T = [0.0, 0.135];
  function hipPanel(ctx, parts, c, known) {
    const R = rowPainter(ctx, parts.jacket ? "torso" : "jacket"), y0 = parts.jacket ? 1 - PANEL_T[1] : 0, h = parts.jacket ? PANEL_T[1] : 1;
    let hex = askedOnce(known, "leg", () => modalHex(ctx, "leg", "front", 0.04, 0.44, 0.03, 0.40)); if (hex == null) hex = c.legs != null ? c.legs | 0 : 0x39414f;
    const rect = (col, x, y, w, q, css) => R.rect(col, x, y0 + y * h, w, q * h, css), poly = (col, p, css) => R.poly(col, p.map((a) => [a[0], y0 + a[1] * h]), css);
    const seam = tone(hex, -0.20), st = c.denim ? tone2(hex, 0.18) : null, stc = st == null ? tone(hex, -0.10) : hx(st), thin = 0.35 / (h * 100);
    for (const col of ["front", "back", "side", "cap"]) rect(col, 0, 0, 1, 1, hx(hex));
    for (const col of ["front", "back", "side"]) { rect(col, 0, 0.20, 1, thin * 2.4, seam); }
    rect("front", 0.495, 0.20, 0.010, 0.62, seam); poly("front", [[0.535, 0.22], [0.545, 0.22], [0.545, 0.62], [0.505, 0.80], [0.505, 0.76], [0.535, 0.60]], stc);
    for (const s of [0, 1]) { const m = (x) => (s ? 1 - x : x); poly("front", [[m(0.205), 0.22], [m(0.222), 0.22], [m(0.052), 0.72], [m(0.035), 0.72]], seam); if (st != null) poly("front", [[m(0.232), 0.22], [m(0.240), 0.22], [m(0.070), 0.74], [m(0.062), 0.74]], stc);
      const x0 = s ? 0.60 : 0.14; for (const q of [[x0, 0.38, 0.26, thin * 2], [x0, 0.38, 0.010, 0.55], [x0 + 0.25, 0.38, 0.010, 0.55]]) rect("back", q[0], q[1], q[2], q[3], seam); for (const col of ["front", "back"]) rect(col, m(0.30) - 0.014, 0, 0.028, 0.23, tone(hex, -0.09)); }
    rect("back", 0.495, 0.20, 0.010, 0.80, seam); rect("side", 0.485, 0.20, 0.03, 0.80, tone(hex, -0.12));
  }
  function buildSet(key, rec) {
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    // willReadFrequently: modalHex reads pixels back off this atlas after
    // painting (cityPaintedBodyHex / yoke sampling). On an accelerated canvas
    // every getImageData is a full GPU pipeline flush — measured 60+ms/tick
    // during crowd-promotion prewarm when many outfit keys build in a burst.
    // The CPU-side canvas paints marginally slower and reads for free; the
    // texture upload path (texImage2D from canvas) is unchanged.
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) { _deadCanvases++; return null; }
    // the colours as they are now: a repaint (below) must paint this key's
    // picture even if the record is edited later
    const c = Object.assign({}, (rec && rec.colors) || {});
    const kind = key.split("|")[0];
    clothFill(ctx, key, c);
    // A DEAD CANVAS IS A BODY WITH NO CLOTHES. iOS WebKit caps the memory all
    // canvases may hold; a canvas made past the cap still hands out a context,
    // but it draws nothing and reads back transparent. Uploaded, that atlas is
    // alpha 0 everywhere and this material's alphaTest discards the whole
    // torso, arms and legs (owner, iPad: "the outfit is nil"). The opaque fill
    // just above cannot read back fully transparent; if it does, refuse: null is this
    // cache's "no painted look", so the body is flat-painted in rec.colors.
    try { if (ctx.getImageData(W >> 1, H >> 1, 1, 1).data[3] === 0) { _deadCanvases++; return null; } } catch (e) {}
    const known = {};
    const parts = clothPaint(ctx, key, c, known);
    if (!parts) return null;
    /* ONE CANVAS, ONLY WHILE IT IS READ. The atlas is painted here (its body
       and neck colours are read back below), then handed to three as a lazy
       canvas texture (core/texfree.js): the canvas goes back after its upload
       or once the ped page has copied it, and any later read paints the same
       picture again from the key (clothFill + clothPaint are pure: no rng).
       Every outfit key used to hold its 128x256 canvas for the session: 67 of
       them, 8.4 MB of canvases at the phone boot, all but one of them already
       copied into the ped page. */
    let tex;
    if (CBZ.lazyCanvasTexture) {
      tex = CBZ.lazyCanvasTexture(W, H, function (c2) { clothFill(c2, key, c); clothPaint(c2, key, c, known); }, { cpu: true });      // (on the processor as the first time, so it is the same picture; and it reads nothing back: `known`)
      tex.image = cv;                               // the canvas just painted serves the first read
    } else tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.LinearFilter;
    // THIS CACHE IS PERMANENT — but nothing else in the engine knows that. Two
    // teardown sweeps walk a whole rig and dispose every material/geometry they
    // find (peds.js clearCityPeds, entities/npclife.js destroyCity); both SKIP
    // `_shared`, and an iso CLONE is deliberately NOT _shared, so a clone is a
    // legal door into the shared texture behind it. r128 leaves no flag when a
    // Texture dies, so we leave our own: the death becomes OBSERVABLE (getSet
    // rebuilds, outfitIntegrityAudit counts it) instead of silently emptying
    // every body wearing this outfit key. One closure per outfit, ever.
    const _texDispose = tex.dispose;
    tex.dispose = function () { tex._cbzDead = true; return _texDispose.apply(this, arguments); };
    const m = lookMat(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }));
    m._shared = true;                               // clearCityPeds must never dispose it
    m._cbzClothKey = key;                           // the audit's "this is painted cloth" mark
    const set = { mat: m, tex, parts, bodyHex: null, neckHex: null, yoke: null, partsY: parts, c: c, known: known };
    // ---- READ BACK WHAT WAS ACTUALLY PAINTED (see THE SHOULDER YOKE) --------
    // shoulder patch, well clear of plackets/pockets/the alpha gap, at a row
    // height where shade() contributes nothing — so a suit answers exactly
    // SUIT_STYLES[n].body and the yoke delta is 0, not "close".
    const bodyRow = parts.jacket ? "jacket" : "torso";
    let bodyHex = modalHex(ctx, bodyRow, "front", 0.02, 0.22, 0.32, 0.6);
    if (bodyHex == null) bodyHex = (c.torso != null ? c.torso | 0 : (key.split("|")[1] | 0) || 0x444444);
    // …and the THROAT: whatever the painter put at the top-centre of the torso
    // column is the collar/neckline this garment shows — a white dress shirt, a
    // hood gathered at the neck, a scrub V, a crew band. When the painter
    // DECLARED neckwear (V2), the blade occupies the top-centre from row 0, so
    // the shirt sample steps LEFT of the placket/blade; painters with no
    // declared neckwear keep the exact centre sample (the chef's kerchief IS
    // the neckline and must stay what the yoke wears).
    const neck = neckV2() && parts.neck ? parts.neck : null;
    let neckHex = neck
      ? modalHex(ctx, "torso", "front", 0.3, 0.42, 0, 0.018)
      : modalHex(ctx, "torso", "front", 0.42, 0.58, 0, 0.018);
    if (neckHex == null) neckHex = bodyHex;
    set.bodyHex = bodyHex; set.neckHex = neckHex;
    if (yokePaint()) {
      // parts.yoke: the painter NAMES the collar's cloth when the modal body
      // sample would be the wrong layer (a vest's collar is the shirt under it,
      // a tank has no collar: the band is bare skin)
      const yokeHex = parts.yoke != null ? parts.yoke : bodyHex;
      const cv2 = yokeCanvas(yokeHex, neckHex, !!parts.jacket && !YOKE_NO_LAPEL[kind], neck);
      if (cv2) {
        const yt = new THREE.CanvasTexture(cv2);
        yt.magFilter = THREE.LinearFilter;
        // NO MIPS. The yoke is a 0.18-tall slab, so it is always deep in the mip
        // chain — and at 128x32 with four adjacent face columns, mipping blends
        // the front's neckline into the side and the back. A 16 KB texture costs
        // nothing to sample at level 0 forever.
        yt.generateMipmaps = false;
        yt.minFilter = THREE.LinearFilter;
        const _yd = yt.dispose;
        yt.dispose = function () { yt._cbzDead = true; return _yd.apply(this, arguments); };
        // NO alphaTest here, deliberately: the yoke atlas has no cut regions,
        // and a dead texture on an alphaTest material discards the whole mesh
        // (see THE DEFAULT-LOOK GUARANTEE). A yoke that goes white is a blemish;
        // a yoke that vanishes is a hole in a neck.
        const ym = lookMat(new THREE.MeshLambertMaterial({ map: yt }));
        ym._shared = true;
        ym._cbzClothKey = key + "~yoke";
        set.yoke = { mat: ym, tex: yt, hex: yokeHex };
        set.partsY = Object.assign({}, parts, { collar: 1 });
      }
    }
    // its colours are read: the canvas goes now, and the first upload or page
    // copy paints it again (an outfit is often built for a body nobody sees
    // for a while: the boot builds ~70 of them before the first frame)
    if (tex._cbzRelease) tex._cbzRelease();
    // on the GPU while somebody wears it (core/texfree.js CBZ.lookTex): an
    // outfit nobody in the scene wears gives its GPU copy back, and the next
    // wearer's first draw paints it again from the key
    if (CBZ.lookTex) CBZ.lookTex.track("cloth:" + key, set.yoke ? [tex, set.yoke.tex] : [tex]);
    return set;
  }

  // a cached set is only worth handing out while it can still paint pixels
  function setAlive(s) {
    if (!s) return true;                            // null = a deliberate "no painted look"
    if (!s.tex || s.tex._cbzDead) return false;
    // (a lazy atlas paints itself when read: its size is the question, not a read)
    if (!(s.tex._cbzLazy && s.tex._cbzLazyW > 0)) {
      const img = s.tex.image;
      if (!img || !(img.width > 0) || !(img.height > 0)) return false;
    }
    return !!(s.mat && s.mat.map === s.tex && s.mat.visible !== false);
  }
  let _setsRebuilt = 0;
  CBZ.cityClothesSetsRebuilt = function () { return _setsRebuilt; };
  // atlases refused because their canvas came back dead (see buildSet)
  CBZ.cityClothesDeadCanvases = function () { return _deadCanvases; };
  function getSet(recOrId, ch) {
    const rec = typeof recOrId === "string" ? { id: recOrId } : recOrId;
    const key = keyOf(rec, ch);
    if (!key) return null;
    let s = sets[key];
    if (s === undefined) { s = sets[key] = buildSet(key, rec); }
    // SELF-HEALING CACHE (see THE DEFAULT-LOOK GUARANTEE above). An atlas that
    // stops sampling takes every wearer of its key with it, so the cache checks
    // its own entry rather than trusting that nobody ever disposed it. Two
    // property reads on a path that only runs when a body changes clothes.
    else if (s !== null && outfitGuarantee() && !setAlive(s)) {
      s = buildSet(key, rec); _setsRebuilt++;
      // A REBUILD THAT IS ALSO DEAD MUST NOT BE RETRIED FOREVER — that would
      // allocate a canvas + texture on every dress. Cache the refusal as null,
      // which is already a first-class state here: "this outfit has no painted
      // look", so recolorRig flat-paints the body. THE DEFAULT LOOK, by the
      // path the file already had. One canvas per key, ever, even pathological.
      sets[key] = setAlive(s) ? s : (s = null);
    }
    return s;
  }
  CBZ.cityClothesTex = getSet;

  /* THE BLENDER PEOPLE WEAR THE SAME GARMENT (entities/people.js). A real
     garment mesh is painted by this file's painters, projected onto it the
     way the box body maps a face — so a cop is still this cop, a scrub still
     this scrub. cityClothesWorn: the set a rig is dressed in. cityClothesHiRes:
     that set's atlas painted again at k x (the painters draw vectors through
     the context, so ctx.scale(k, k) is the whole port; coverUnderShell scales
     its pixel pass itself). One canvas per key per k, cached, never per rig. */
  CBZ.cityClothesWorn = function (ch) {
    const k = ch && ch._clothesKey;
    const s = k != null ? sets[k] : null;
    return s ? { key: k, set: s } : null;
  };
  const hiSets = {};
  CBZ.cityClothesHiRes = function (key, k, fresh) {
    k = Math.max(1, Math.min(8, k | 0 || 4));
    const set = sets[key];
    if (!set || typeof document === "undefined") return null;
    const hk = key + "@" + k;
    if (hiSets[hk] && !fresh) return hiSets[hk];
    const cv = document.createElement("canvas");
    cv.width = W * k; cv.height = H * k;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.scale(k, k);
    const c = set.c || {};
    clothFill(ctx, key, c);
    clothPaint(ctx, key, c, set.known && set.known.shirt ? { shell: set.known.shell, leg: set.known.leg } : set.known);      // (its shirt is cut again at this size, on a canvas kept for reading)
    if (fresh) return { canvas: cv, parts: set.parts, bodyHex: set.bodyHex, k: k };   // a look at it (tools), never uploaded
    const tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    return (hiSets[hk] = { tex: tex, canvas: cv, parts: set.parts, bodyHex: set.bodyHex, k: k });
  };

  // ============================================================
  //  CBZ.cityPaintedBodyHex(recOrId, ch) → the hex this record's garment
  //  ACTUALLY paints its torso with, or null when the outfit has no painted
  //  look (the caller keeps its flat colours — degrade-safe by construction).
  //
  //  THE ONE SOURCE. Not a lookup table of painter defaults, not a copy of
  //  SUIT_STYLES: the answer is read off the painted canvas, so it is right for
  //  a suit style that does not exist yet and for a painter nobody has written
  //  yet. Adoption is one line at any site that was reaching for
  //  rec.colors.torso to describe a painted garment:
  //      const hex = (CBZ.cityPaintedBodyHex && CBZ.cityPaintedBodyHex(rec)) || c.torso;
  // ============================================================
  function cityPaintedBodyHex(recOrId, ch) {
    const set = getSet(recOrId, ch);
    return set && set.bodyHex != null ? set.bodyHex : null;
  }
  CBZ.cityPaintedBodyHex = cityPaintedBodyHex;
  // the collar/neckline hex the same garment shows at the throat (what the yoke
  // paints its neck opening with). Same contract, same null.
  CBZ.cityPaintedNeckHex = function (recOrId, ch) {
    const set = getSet(recOrId, ch);
    return set && set.neckHex != null ? set.neckHex : null;
  };

  // ---- UV-remapped part geometries: ONE per part type, shared ---------------
  const geoms = {};
  const FACE_COL = ["side", "side", "cap", "cap", "front", "back"]; // +x -x +y -y +z -z
  // dims/band are optional overrides: two-segment limbs (entities/character.js)
  // tag each segment mesh with its own box size + the vertical BAND of the
  // garment row that segment shows (band [0,1] = whole row = legacy). An upper
  // arm shows ~the top half of the sleeve row; the forearm shows the bottom —
  // so a cuff painted low in the row still lands on the actual wrist.
  function clothGeom(part, dims, band) {
    let d = dims || DIMS[part];
    let b0 = band ? band[0] : 0, b1 = band ? band[1] : 1;
    // A DEGENERATE BOX IS AN INVISIBLE PERSON. clothDims/clothBand are tagged
    // off a PROFILE (character.js stamps every split segment from P.armW /
    // P.legW / P.armUp…, and fitTorso measures the real chest+waist), so a stub
    // rig, a hand-built rig or a profile field that came back 0/NaN hands us an
    // edge with no area — and the wearer loses that whole region while the rest
    // of the body draws. A shirt one size off beats a missing torso, so fall
    // back to the authored part dims and to the whole garment row. On every
    // healthy rig in the game this is a no-op (all four dims are positive and
    // both band ends land in [0,1]), which is why it is safe to leave in the
    // hot path. Gated with the guarantee so the revert is exact.
    if (outfitGuarantee()) {
      if (!d || d.length < 3 || !(d[0] > 0) || !(d[1] > 0) || !(d[2] > 0)) d = DIMS[part];
      if (!(b0 >= 0) || !(b1 > b0)) { b0 = 0; b1 = 1; }
    }
    const key = band || dims ? part + "|" + d.join(",") + "|" + b0.toFixed(3) + "," + b1.toFixed(3) : part;
    let g = geoms[key];
    if (g) return g;
    const row = part === "jacket" ? "jacket" : part;
    g = new THREE.BoxGeometry(d[0], d[1], d[2]);
    const uv = g.attributes.uv, ry0 = ROWS[row][0], ry1 = ROWS[row][1];
    for (let f = 0; f < 6; f++) {
      const col = COLS[FACE_COL[f]];
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v, u = uv.getX(i), vv0 = uv.getY(i);
        const vv = b0 + vv0 * (b1 - b0);            // this segment's slice of the row
        uv.setXY(i, (ROWS[row][2] + col[0] + u * (col[1] - col[0])) / W, 1 - (ry1 - vv * (ry1 - ry0)) / H);
      }
    }
    uv.needsUpdate = true;
    g._shared = true;
    geoms[key] = g;
    return g;
  }

  // ---- LOFTED LIMBS (entities/character.js LIMBS) ---------------------------
  // A limb segment is a rounded loft now, not a box. It carries its own shape,
  // so the garment row is handed to it as a PAINTER — the same face column, u
  // direction and band slice clothGeom writes into a box's UVs — and the body
  // bakes (and caches) the painted loft. One painter per (row, band), shared.
  const painters = {};
  function limbPainter(part, band) {
    let b0 = band ? band[0] : 0, b1 = band ? band[1] : 1;
    if (!(b0 >= 0) || !(b1 > b0)) { b0 = 0; b1 = 1; }
    const key = part + "|" + b0.toFixed(3) + "," + b1.toFixed(3);
    let p = painters[key];
    if (p) return p;
    const row = ROWS[part === "jacket" ? "jacket" : part] || ROWS.arm, ry0 = row[0], ry1 = row[1];
    p = painters[key] = {
      key: "cloth:" + key,
      fn: function (face, u, v) {
        const col = COLS[face] || COLS.side, vv = rowInset(b0 + v * (b1 - b0), ry1 - ry0);
        const cw = col[1] - col[0], ux = Math.max(0.9, Math.min(cw - 0.9, u * cw));      // (never on a column's edge: the next one is another side of the coat, or its hole)
        return [(row[2] + col[0] + ux) / W, 1 - (ry1 - vv * (ry1 - ry0)) / H];
      },
    };
    return p;
  }
  /* NEVER SAMPLE A ROW'S EDGE. Owner, swimming: "the top of my legs aren't
     connected to my torso" — every thigh wore a pale band where it came out
     from under the seat. The thigh's top end (and its dome over the hip
     joint) mapped to v exactly 1, the leg row's top edge, which is the arm
     row's last texel line: the SHIRT CUFF. Bilinear filtering (and every
     mip level) blended the cuff's white into the trouser at the root of each
     leg, and the shoulder ball took the jacket row's hem the same way. Every
     atlas lookup is held 2.5 texels inside its own row. */
  function rowInset(vv, rowPx) {
    const e = 2.5 / Math.max(8, rowPx);
    return vv < e ? e : (vv > 1 - e ? 1 - e : vv);
  }
  /* ---- TAILORING: the FRONT laid out in BODY units ------------------------
     A torso part's front face maps u ACROSS ITS OWN RING, and on the shaped
     body the ring width changes by 2.5x between the neck and the chest (the
     trapezius rings run from the collar out to the shoulder at almost the
     same height). A lapel painted "12% across the face" was 12% of the neck
     at the top and 12% of the chest lower down, and the whole shirt collar +
     tie knot sat behind a 6 cm slit in the jacket's stand collar. A garment
     that declares parts.fp gets its FRONT column addressed by the vertex's
     real body x instead: atlas u = 0.5 + x / (2 XR), XR = the jacket's front
     half-width at the chest line (0.8 (W + the shell offset)), so the front
     of the torso, the jacket shell and the collar band all read ONE
     front-projected layout in the same units, scaled to THIS body (a woman's,
     a child's, a heavy man's chest), and a V cut in it is the V the camera
     sees. Rows (v) stay the box span, whose landmarks measure the same on
     every profile (TAILOR below). Side/back/cap columns are untouched. One
     painter per (row, band, XR): the baked geometry is already one per body
     shape per painter, so the crowd pools do not grow. */
  function tailorXR(ch) {
    const S = ch && ch.torsoShape;
    return S && S.W > 0 ? 0.8 * (S.W + 0.03 * (S.vs || 1)) : 0;
  }
  const fpPainters = {};
  function fpPainter(part, band, xr, both) {
    let b0 = band ? band[0] : 0, b1 = band ? band[1] : 1;
    if (!(b0 >= 0) || !(b1 > b0)) { b0 = 0; b1 = 1; }
    const key = part + "|" + b0.toFixed(3) + "," + b1.toFixed(3) + "|" + xr.toFixed(4) + (both ? "|b" + both : "");
    let p = fpPainters[key];
    if (p) return p;
    const row = ROWS[part === "jacket" ? "jacket" : part] || ROWS.torso, ry0 = row[0], ry1 = row[1];
    // (printed cloth, both === 3: laid along the body, and turned back at the edge of the column, not held there)
    const far = part === "jacket" ? 0.68 : 0.94;      // (never as far as a jacket's opening)
    const lay = both === 3 ? (t, wrap) => { t -= 0.5; const s = t < 0 ? -1 : 1; t = Math.abs(t); if (t > far) t = 2 * far - t; if (t > 0.496) t = 0.992 - t; if (part === "jacket" && wrap && t < 0.38) t = 0.76 - t; return 0.5 + s * t; } : null;
    p = fpPainters[key] = {
      key: "cloth-fp:" + key, along: both === 3,
      fn: function (face, u, v, x) {
        if (lay && x != null && (face === "front" || face === "back" || face === "side")) { u = lay(0.5 + (face === "back" ? -x : x) / (2 * xr), face === "side"); if (face === "side") face = "front"; } else
        if (face === "front" && x != null) u = Math.min(0.996, Math.max(0.004, 0.5 + x / (2 * xr)));
        else if (both && face === "back" && x != null) u = Math.min(0.996, Math.max(0.004, 0.5 - x / (2 * xr)));
        else if (both === 1 && face === "side" && x != null) u = Math.min(0.996, Math.max(0.004, Math.abs(x) / xr));
        const col = COLS[face] || COLS.side, vv = rowInset(b0 + v * (b1 - b0), ry1 - ry0);
        const cw = col[1] - col[0], ux = Math.max(0.9, Math.min(cw - 0.9, u * cw));      // (never on a column's edge: the next one is another side of the coat, or its hole)
        return [(row[2] + col[0] + ux) / W, 1 - (ry1 - vv * (ry1 - ry0)) / H];
      },
    };
    return p;
  }
  // …and the collar band (the yoke atlas) in the same front units, magnified
  // YOKE_FP_K so the narrow band front spends its whole column (yokeTailored)
  const fpYokePainters = {};
  function fpYokePainter(xr) {
    const key = xr.toFixed(4);
    let p = fpYokePainters[key];
    if (p) return p;
    p = fpYokePainters[key] = {
      key: "yoke-fp:" + key,
      fn: function (face, u, v, x) {
        if (face === "front" && x != null) u = Math.min(0.996, Math.max(0.004, 0.5 + YOKE_FP_K * x / (2 * xr)));
        const col = YCOLS[face] || YCOLS.side;
        return [(col[0] + u * (col[1] - col[0])) / YW, v];
      },
    };
    return p;
  }

  // a SHAPED body part: a limb loft or a torso part (entities/character.js
  // TORSO block) — both bake the garment row onto their own surface
  function shaped(mesh) { return !!(mesh && mesh.userData && (mesh.userData.limb || mesh.userData.torsoPart)); }
  // the pelvis wears the top sliver of the leg row (where the skirt starts)
  const HIPS_PAINTER = limbPainter("leg", [0.94, 0.995]);
  // a one-piece's hips: the neutral mid-band of the leg row where L.shade()
  // is 0% (sampling 0.84..0.92 hit the +9% top white highlight, making the
  // pelvis glow paler than both the torso and thighs)
  const ONEPIECE_HIPS = limbPainter("leg", [0.48, 0.58]);
  /* THE SEAT. A garment that declares `seat` has a real pelvis to paint (a
     one-piece's fly and seat pockets, an apron's skirt over the lap), and the
     leg row's 6% sliver gives the pelvis ~2 texels of height: colour only. A
     garment with no jacket shell has the whole JACKET row free, so its pelvis
     wears that row instead, full height: row y 0 = the waistband (pTop), 0.40
     = 5 cm above the hip joint, 0.72 = the fullest point of the seat, 0.85+ =
     the crotch (entities/character.js TORSO block, pelvis box v span; the same
     fractions on every profile and age). One painter, one baked pelvis per
     body shape per atlas, shared like the legs. */
  const SEAT_PAINTER = limbPainter("jacket", null);
  const PANEL_PAINTER = limbPainter("torso", PANEL_T);
  function dressHips(list, m, painter) {
    if (!list || !m || !CBZ.humanLimbGeometry) return;
    for (let i = 0; i < list.length; i++) {
      const mesh = list[i];
      if (!mesh || !shaped(mesh)) continue;          // a stub box pelvis keeps its flat tint
      if (!mesh.userData._cbzFlat) mesh.userData._cbzFlat = { g: mesh.geometry, m: mesh.material };
      mesh.geometry = CBZ.humanLimbGeometry(mesh, painter || HIPS_PAINTER);
      mesh.material = m;
      mesh.userData._cbzPart = "hips";
    }
  }
  function limbDressGeom(mesh, part, xr, both) {
    if (!shaped(mesh) || !CBZ.humanLimbGeometry) return null;
    const band = mesh.userData.clothBand;
    return CBZ.humanLimbGeometry(mesh, xr > 0 && mesh.userData.torsoPart ? fpPainter(part, band, xr, both) : limbPainter(part, band));
  }

  // ============================================================
  //  DRESS / STRIP — swap part materials+geometry in place; the original
  //  flat geometry+material is saved ONCE per mesh and restored on strip,
  //  so the jail/survival look survives any number of city outfit changes.
  // ============================================================
  function dress(list, part, m, xr, both) {
    if (!list) return;
    if (outfitGuarantee() && !m) return;             // never hand a mesh a material it can't draw
    for (let i = 0; i < list.length; i++) {
      const mesh = list[i];
      if (!mesh) continue;
      if (!mesh.userData._cbzFlat) mesh.userData._cbzFlat = { g: mesh.geometry, m: mesh.material };
      // split-limb segments carry their own dims + row band (character.js tags);
      // a lofted limb bakes the same row onto its own shape (xr: TAILORING)
      mesh.geometry = limbDressGeom(mesh, part, xr, both) || clothGeom(part, mesh.userData.clothDims, mesh.userData.clothBand);
      mesh.material = m;
      mesh.userData._cbzPart = part;                 // "this mesh is wearing painted cloth" (audit read)
    }
  }
  // THE YOKE IS DRESSED, NOT TINTED. Same save-once/restore contract as dress()
  // (restore() puts _cbzFlat back and clears _cbzPart), but the geometry comes
  // from the mesh's OWN box — character.js clamps collarW/collarD per profile,
  // so the size is read off the rig instead of copied here and left to drift.
  function dressYoke(list, m, xr) {
    if (!list || !list.length || !m) return false;
    let any = false;
    for (let i = 0; i < list.length; i++) {
      const mesh = list[i];
      if (!mesh) continue;
      // tailored: the band's front in body units, but scaled off the NECK (the
      // band is the neck's part, shared by every physique of a head form —
      // keying it on the chest would split one band geometry per physique and
      // one crowd pool with it). An average chest is 2.53 neck radii wide, so
      // the knot still meets the blade within a few percent on any build.
      const nS = mesh.userData.torsoPart && mesh.userData.torsoPart.S;
      const painter = xr > 0 ? fpYokePainter(nS && nS.nRx > 0 ? 2.53 * nS.nRx : xr) : YOKE_PAINTER;
      const b = boxOf(mesh);
      if (!b) continue;                              // stub rig / no box params → leave it flat
      if (!mesh.userData._cbzFlat) mesh.userData._cbzFlat = { g: mesh.geometry, m: mesh.material };
      // the COLLAR BAND (character.js TORSO block) wears the same four columns
      // round the neck: the knot lands at the throat, the collar stand behind
      mesh.geometry = (mesh.userData.torsoPart && CBZ.humanLimbGeometry && CBZ.humanLimbGeometry(mesh, painter)) || yokeGeom([b.w, b.h, b.d]);
      mesh.material = m;
      mesh.userData._cbzPart = "yoke";
      any = true;
    }
    return any;
  }
  function restore(list) {
    if (!list) return;
    const guard = outfitGuarantee();
    for (let i = 0; i < list.length; i++) {
      const mesh = list[i], f = mesh && mesh.userData._cbzFlat;
      if (!f) continue;
      // _cbzPart is cleared on BOTH paths: outfits.js's paint() now refuses to
      // tint a mesh that still claims to be wearing painted cloth, so a stale
      // tag on a restored (flat) mesh would leave it permanently uncolourable.
      // a lofted limb goes back to its FLAT loft at its CURRENT lod (the saved
      // original may be a different lod by now — character.js setLimbLod)
      const flatLimb = shaped(mesh) && CBZ.humanLimbGeometry ? CBZ.humanLimbGeometry(mesh, null) : null;
      if (!guard) { mesh.geometry = flatLimb || f.g; mesh.material = f.m; mesh.userData._cbzPart = null; continue; }
      // A FLAT ORIGINAL THAT DIED TAKES THE BODY WITH IT. `_cbzFlat` is captured
      // ONCE, at the very first dress, and then held for the whole life of the
      // rig — which is long enough for a teardown sweep to have disposed it, for
      // a graphics-tier swap to have orphaned its Lambert/Standard twin, or for
      // it simply never to have existed on a stub rig. Putting an unrenderable
      // material back on the body IS the owner's bug, so a dead stash falls
      // through to a live flat default instead of onto a person.
      if (flatLimb) mesh.geometry = flatLimb;
      else if (geomOk(f.g)) mesh.geometry = f.g;
      mesh.material = clothMatOk(f.m) ? f.m : defaultFlat(mesh);
      mesh.userData._cbzPart = null;
    }
  }
  // the last-resort cloth material: keep whatever colour the body was reading
  // if it can still be read, else the same mid grey outfits.js's civShirtFor
  // falls back to. Comes off the SHARED cmat cache — no per-rig allocation.
  function defaultFlat(mesh, hex) {
    let c = hex;
    if (c == null) {
      const m = mesh && mesh.material;
      c = (m && m.color && m.color.getHex) ? m.color.getHex() : DEFAULT_CLOTH;
      if (c === 0xffffff) c = DEFAULT_CLOTH;         // a painted material's untouched white base
    }
    return cmat(c);
  }
  // per-rig isolated clone of a shared set material (crowd.js's pooled rigs
  // tint materials in place — give them their OWN instance so a setHex can
  // never bleed onto every other wearer of the outfit). Cached per rig+key.
  function isoMat(ch, key, m) {
    const bank = ch._clothesIso || (ch._clothesIso = {});
    let c = bank[key];
    // A CLONE OUTLIVES THE CACHE ENTRY IT CAME FROM. This bank is per-rig and
    // never cleared, so a clone taken before getSet() rebuilt a dead set still
    // points at the corpse — and being a clone it is NOT `_shared`, which is
    // exactly why the teardown sweeps are allowed to dispose it in the first
    // place. Re-clone whenever it no longer matches the LIVE set material.
    if (!c || (outfitGuarantee() && (c.map !== m.map || !clothMatOk(c)))) {
      c = bank[key] = m.clone();                    // clone shares the texture; _shared not copied → disposable
      c._cbzClothKey = key;
    }
    return c;
  }

  /* FLAT SLEEVES — a painter that returns `sleeves` ("short" | "none") instead
     of `arms`. A tee or a sleeveless dress shows the WEARER's skin below the
     sleeve, and a shared atlas cannot know it (wifebeater/kidtee key their
     atlas on skin for that; a dress in eight colours x every skin tone would
     be dozens of atlases and crowd pools). The flat arm already knows how:
     character.js cuts a flat upper arm at its sleeve line and hangs a bare
     piece below it wearing the FOREARM's material. So: sleeve piece = the
     garment's own painted colour ("none": skin), forearm = this rig's skin.
     Shared cmat materials, pooled by the crowd instancer like any flat limb.
     outfits.js recolorRig leaves arms alone when `sleeves` is declared. */
  function rigSkin(ch) {
    // tattoo.js owns this question once it is loaded (it also reads a hand
    // that wears ink as the skin under it)
    if (CBZ.tattoo && CBZ.tattoo.rigSkin) return CBZ.tattoo.rigSkin(ch);
    const h = ch.skinSlots && ch.skinSlots.hands && ch.skinSlots.hands[0];
    const m = h && h.material;
    // the hands ARE the visible skin (crowd promotion repaints them with the
    // imposter's tone, which is not ch.skinTone) — unless gloved
    if (ch._gloved == null && m && !m.map && m.color && m.color.getHex) return m.color.getHex();
    return ch.skinTone != null ? ch.skinTone : 0xcf9a72;
  }
  // a short sleeve in the shirt's own print: stripes and flowers ended at the shoulder, on two plain sleeves
  const SHORT = {};
  function shortSleeves(list, m) {
    for (const mesh of list || []) {
      if (!mesh || !shaped(mesh) || !CBZ.humanLimbGeometry) continue; if (!mesh.userData._cbzFlat) mesh.userData._cbzFlat = { g: mesh.geometry, m: mesh.material };
      const p = limbPainter("arm", mesh.userData.clothBand), q = SHORT[p.key] || (SHORT[p.key] = { key: p.key + "~short", fn: p.fn, short: 1 }); mesh.geometry = CBZ.humanLimbGeometry(mesh, q); mesh.material = m; mesh.userData._cbzPart = "arm";
    }
  }
  // glove: a glove to the elbow, in this colour (the hand is rec.colors.gloves)
  function flatSleeves(ch, kind, hex, glove) {
    const s = ch.skinSlots, skin = rigSkin(ch);
    const sleeve = kind === "none" || hex == null ? skin : hex;
    const put = function (list, c) {
      if (list) for (let i = 0; i < list.length; i++) { const m = list[i]; if (m && !m.userData._cbzPart) m.material = cmat(c); }
    };
    put(s.arms, sleeve); put(s.armsLower, glove != null ? glove : skin);
  }

  /* THE SLEEVE HEADS (entities/character.js THE ARMHOLE AND THE SLEEVE HEAD):
     a shaped jacket shell stops at two armholes, and each is filled by a cap
     hung on its ARM, in the garment's own sleeve cloth. They show exactly
     when the shell does: material null takes them off. The cap wears the
     upper sleeve's own painter (its row band), so the cloth — a pinstripe,
     a check — runs on over the shoulder instead of one flat texel. */
  function sleeveHeads(ch, m) {
    const P = ch && ch.parts;
    if (!P) return;
    const caps = ch._sleeveHeads || (m ? (ch._sleeveHeads = []) : null);
    if (!caps) return;
    const upper = (ch.skinSlots && ch.skinSlots.arms) || [];
    [P.la, P.ra].forEach(function (arm, i) {
      let c = caps[i];
      const side = arm && arm.position && arm.position.x < 0 ? -1 : 1;
      let band = null;
      for (let j = 0; j < upper.length; j++) {
        let o = upper[j];
        while (o && o !== arm) o = o.parent;
        if (o) { band = upper[j].userData.clothBand || null; break; }
      }
      const g = m && arm && CBZ.humanSleeveCap ? CBZ.humanSleeveCap(ch, side, limbPainter("arm", band)) : null;
      if (!g) { if (c) c.visible = false; return; }
      if (!c) {
        c = caps[i] = new THREE.Mesh(g, m);
        c.name = "sleeve-head";
        c.userData.clothingPart = "sleeve-head";
        c.castShadow = false; c.receiveShadow = false;
      }
      if (c.parent !== arm) arm.add(c);
      c.geometry = g; c.material = m; c.visible = true;
    });
  }
  CBZ.citySleeveHeads = sleeveHeads;

  /* ---- THE SKIRT IS CLOTH, NOT PAINT ON TWO LEGS ----------------------------
     Every dress, sundress, pinafore and pleated school skirt was painted onto
     the trouser legs: two separate tubes in the dress colour, i.e. a jumpsuit.
     A painter that declares `hem: {len, flare, folds, pleat}` now also hangs a
     real skirt from the hips: a lofted shell that hugs the shaped pelvis
     (character.js torsoShape.pel, the same surface the trousers are) down to
     the widest hip line and then falls free, flaring to its hem `len` of the
     way from the hip to the floor, with soft folds that deepen toward the hem
     (`pleat`: knife pleats, sharper and more of them). One geometry per body
     shape and hem, cached; one double-sided material per colour, cached. It
     rides rig.body (the hip-locked node the pelvis is on), so it bobs, sways
     and leans with the hips; the legs push it (skirtFollow). The painted
     legs stay underneath (what shows under the hem is the same fabric).
     Hidden on any other garment; one-line revert: CBZ.CONFIG.CITY_SKIRT_MESH = false. */
  const cl01s = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const SKIRT_GEO = Object.create(null), SKIRT_MAT = Object.create(null);
  function skirtGeometry(S, hem) {
    const key = S.key + "|" + hem.len + "|" + hem.flare + "|" + (hem.folds | 0) + "|" + (hem.pleat ? 1 : 0) + (hem.under ? "|u" : "");      // (under: a jacket hangs over its top, so that stays low and close)
    if (SKIRT_GEO[key]) return SKIRT_GEO[key];
    const N = 40, rings = 15;
    const pk = S.pk || 1;
    const yTop = S.pTop + (hem.under ? -0.020 : 0.030) * pk, yHip = S.hipY + 0.05 * pk;
    const yHem = S.hipY - hem.len * (S.hipY - 0.05);
    // (a seat is as deep as it is: the outline of the hips alone left it standing out through the cloth)
    const seatAt = (y) => (S.gluteBack ? S.gluteBack(y) * 1.06 + 0.006 : 0), w0 = Object.assign({}, S.pel(yHip)); w0.zb = Math.max(w0.zb + seatAt(yHip), S.pel(S.hipY + 0.012 * pk).zb + seatAt(S.hipY + 0.012 * pk));
    const pos = [], idx = [], uv = [];
    const ys = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      ys.push(i <= 3 ? [yTop, S.pTop - 0.036 * pk, (S.pTop - 0.036 * pk + yHip) / 2, yHip][i] : yHip + (yHem - yHip) * ((i - 3) / (rings - 3)));
    }
    ys.push(yHem + 0.012);                               // the turned-up hem, inside
    for (let r = 0; r < ys.length; r++) {
      const y = ys[r], inner = r === ys.length - 1;
      let a, zf, zb, n, u;
      if (y >= yHip) { const over = y > S.pTop, q = over ? S.at(y) : S.pel(y); a = q.a; zf = q.zf + (over ? 0.006 : 0); zb = lerpN2(q.zb + (over ? 0 : seatAt(y)), w0.zb, cl01s((yTop - y) / Math.max(0.01, yTop - yHip)) * 0.5); n = q.n || 2.6; u = 0; }
      else {
        u = (yHip - y) / Math.max(0.05, yHip - yHem);
        const f = 1 + (hem.flare - 1) * Math.pow(u, 1.15);
        a = w0.a * (1 + (f - 1) * 0.4 * u); zf = w0.zf * f; zb = w0.zb * (1 + (f - 1) * 0.9); n = 2.6 - 0.4 * u;
      }
      // (its waist is on her: standing two fingers off all round, it was a hoop she stood in)
      const off = (hem.under ? 0.004 + 0.018 * cl01s((yHip + 0.02 - y) / 0.05) : 0.009 + 0.013 * cl01s((S.pTop - 0.034 * pk - y) / (0.045 * pk))) + 0.006 * u;      // (and a belt goes round over it)
      const k = inner ? 0.965 : 1;
      for (let j = 0; j < N; j++) {
        const th = j / N * Math.PI * 2, sn = Math.sin(th), cs = Math.cos(th);
        const ex = 2 / n;
        // (the seat is broad: its corners stand further out than a round's)
        const bx = cs < 0 && y < S.pTop - 0.02 ? 1 + (hem.under && y > yHip - 0.02 ? 0 : 0.062) * Math.pow(Math.sin(2 * th), 2) * (1 - u) : 1;
        let x = Math.sign(sn) * Math.pow(Math.abs(sn), ex) * (a + off) * bx;
        let z = Math.sign(cs) * Math.pow(Math.abs(cs), ex) * ((cs > 0 ? zf : zb) + off) * bx;
        // folds: soft waves (or knife pleats) that grow toward the hem
        const fk = hem.folds || 10;
        // A soft fold wanders from hip to hem and merges into its neighbours.
        // Pressed pleats keep their crease straight.
        const phase = th * fk + 0.55 * u * Math.sin(3 * th + 1.8 * u);
        const wv = hem.pleat ? (Math.abs(((j * fk / N) % 1) - 0.5) * 2 - 0.5)
          : 0.76 * Math.sin(phase) + 0.24 * Math.sin((fk - 3) * th - 1.4 * u);
        const amp = (hem.pleat ? 0.095 : 0.078) * Math.pow(u, 1.15);
        x *= (1 + amp * wv) * k; z *= (1 + amp * wv) * k;
        pos.push(x, y, z);
        // Wrap one full fabric panel on each side. Mirror at the side seams
        // so a shared ring never interpolates across another atlas column.
        const f = 0.5 + Math.asin(sn) / Math.PI;
        const length = inner ? 0.96 : (yTop - y) / (yTop - yHem);
        uv.push((ROWS.leg[2] + 2.5 + (COLS.front[1]-5)*f)/W,
          1 - (ROWS.leg[0] + 2.5 + length * (ROWS.leg[1]-ROWS.leg[0]-5))/H);
      }
    }
    for (let r = 0; r < ys.length - 1; r++) for (let j = 0; j < N; j++) {
      const a0 = r * N + j, a1 = r * N + (j + 1) % N, b0 = a0 + N, b1 = a1 + N;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g._shared = true;
    g.userData.skirt = { N, rows: ys.length, from: 1, inner: ys.length - 1 };        // (the first row is the waistband)
    SKIRT_GEO[key] = g;
    return g;
  }
  /* ---- ..AND IT GOES WITH THE LEGS ------------------------------------------
     The shell hung stiff from the hips and every stride came out through it: two
     trouser legs in the dress's colour, scissoring in front of and behind a bell.
     Cloth is pushed. At each height the two legs are two rounds, and what is
     stretched round both of them is the least the skirt can be there; where it
     hangs wider than that anyway it hangs as it did, drawn in a little at the
     sides by what the stride takes. It is pushed at once and falls back in its own
     time. Five hundred points, for a woman near enough to see it; further off she is asked every third frame, and
     past that wears the stiff one, which the crowd draws together. */
  /* ON A CHAIR it is a sleeve round both thighs: out of the lap forward to the knee and
     down from there, the back of it under her. (It hung straight down through the seat,
     a bell with two bare trouser legs coming out in front.) So each ring keeps its
     distance along the cloth and is laid across the way the thighs go. One for each skirt
     and length of leg. */
  function skirtLap(base, ch) {
    const L = base.userData.laps || (base.userData.laps = {}), P = ch.profile, S = ch.torsoShape, k = P.legUp.toFixed(3) + "|" + (P.legW || 0).toFixed(3);
    if (L[k]) return L[k];
    const K = base.userData.skirt, N = K.N, p = new Float32Array(base.attributes.position.array), q = base.attributes.position.array, r = (P.legW || 0.2) * 0.5, T = P.legUp - 0.01, y0 = S.hipY + 0.02, sm = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
    for (let row = 1; row < K.rows; row++) {
      const y = q[row * N * 3 + 1], l = y0 - y; if (l <= 0) continue;
      let wx = 1e-5, wf = 1e-5, wb = 1e-5; for (let c = 0; c < N; c++) { const i = (row * N + c) * 3; wx = Math.max(wx, Math.abs(q[i])); wf = Math.max(wf, q[i + 2]); wb = Math.max(wb, -q[i + 2]); }
      // up: how far the front of the cloth has turned to face the ceiling; it turns back to the front over the knee
      const lap = sm(l / 0.13), knee = sm((l - T + 0.05) / 0.13), a = (lap * (1 - knee)) * Math.PI / 2, up = Math.sin(a), fr = Math.cos(a), hem = Math.max(0, l - T);
      const cy = y0 - 0.02 - Math.max(0, l - T - 0.02), cz = Math.min(l, T) * lap, half = P.hipX + r + 0.016 + 0.05 * hem, top = r + 0.033, under = r * (1.43 - 0.52 * knee) + 0.012 * (1 - knee);
      for (let c = 0; c < N; c++) {
        const i = (row * N + c) * 3, u = q[i] / wx, v = q[i + 2] >= 0 ? q[i + 2] / wf : q[i + 2] / wb, d = (v >= 0 ? top : under) * Math.sign(v) * Math.pow(Math.abs(v), 0.7), w = lap < 1 ? 1 - lap : 0;
        const x = Math.sign(u) * Math.pow(Math.abs(u), 0.8) * half, ny = cy + d * up, nz = cz + d * fr;
        p[i] = x + (q[i] - x) * w; p[i + 1] = ny + (y - ny) * w; p[i + 2] = nz + (q[i + 2] - nz) * w;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("uv",base.attributes.uv);
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(base.index.array, 1)); g.computeVertexNormals(); g.computeBoundingSphere(); g._shared = true; g.userData.lapOf = base;
    return (L[k] = g);
  }
  const _sh = [0, 1].map(() => ({ hx: 0, hy: 0, hz: 0, kx: 0, ky: 0, kz: 0, ax: 0, ay: 0, az: 0, flex: 0 }));
  const { sqrt, max, min, abs, exp } = Math;
  const _sk = new THREE.Vector3(), _sbq = new THREE.Quaternion(), _slq = new THREE.Quaternion();
  /* A CALF KICKED UP BEHIND LIES IN THE CLOTH, and the cloth lies over it: the hem is lifted there, in
     an arch as wide as a hand each side of the leg. (It went straight on down and the shin came out
     through the back of every long skirt and coat.) o: a leg as it stands, knee k, ankle b; gives the
     height at which the point (x, y, z) of the cloth hangs. */
  function overCalf(o, x, y, z, r) {
    const dz = o.bz - o.kz; if (dz > -0.10 || z > o.kz + 0.06) return y;
    const t = min(1, max(0, (z - o.kz) / dz)), slope = min(1, max(0, (-dz / max(0.02, o.ky - o.by) - 0.45) / 0.5)), top = o.ky + (o.by - o.ky) * t + r;
    if (slope <= 0 || y >= top) return y;
    const d = abs(x - (o.kx + (o.bx - o.kx) * t)), side = 1 - cl01s((d - r * 1.05) / (r * 2.2)), into = cl01s((o.kz + 0.06 - z) / 0.08);
    return y + (top - y) * side * into * slope;
  }
  CBZ.clothOverCalf = overCalf;
  function skirtFollow(ch, dt) {
    const sm = ch._skirtMesh; if (!sm || !sm.visible) return;
    const own = sm.userData.own, base = own && sm.geometry === own.g ? own.base : sm.geometry.userData.lapOf || sm.geometry, K = base.userData.skirt, P = ch.parts, L = ch.low, B = ch.body;
    if (!K || !P || !L || !L.ll || !L.rl) return;
    const shared = (g) => { if (own) { sm.userData.pedInstSkip = false; own.g.dispose(); sm.userData.own = null; } if (sm.geometry !== g) sm.geometry = g; };
    // (near: every frame. As far as a stride shows: every third, each in her turn. Past that, and on a chair: one shape for all)
    const px = CBZ.rigEyePx ? CBZ.rigEyePx(ch) : 99, bx0 = B.rotation.x, sat = Math.max(P.ll.rotation.x, P.rl.rotation.x) - bx0 < (sm.geometry.userData.lapOf ? -0.6 : -0.8);
    if (sat && ch.torsoShape && ch.profile) { shared(skirtLap(base, ch)); return; }
    if (px < 6.5) { shared(base); return; }
    if (px < 13 && own && (own.turn = (own.turn + 1) % 3)) { own.dt = (own.dt || 0) + (dt || 0); return; }
    if (own && own.dt) { dt = (dt || 0) + own.dt; own.dt = 0; }
    _sbq.copy(B.quaternion).invert();
    for (let i = 0; i < 2; i++) {
      const leg = i ? P.rl : P.ll, low = i ? L.rl : L.ll, foot = leg.userData.foot, o = _sh[i];
      _sk.copy(leg.position).sub(B.position).applyQuaternion(_sbq); o.hx = _sk.x; o.hy = _sk.y; o.hz = _sk.z;
      _slq.copy(_sbq).multiply(leg.quaternion);
      _sk.set(0, low.position.y, 0).applyQuaternion(_slq); o.kx = o.hx + _sk.x; o.ky = o.hy + _sk.y; o.kz = o.hz + _sk.z;
      o.flex = _sk.z / max(0.05, abs(low.position.y));
      _sk.set(0, foot ? foot.position.y : low.position.y, 0).applyQuaternion(_slq.multiply(low.quaternion)); o.ay = o.ky + _sk.y; o.bx = o.kx + _sk.x; o.by = o.ay; o.bz = o.kz + _sk.z;
      { const l = sqrt(_sk.x * _sk.x + _sk.z * _sk.z), k = min(1, 0.7 * max(0.05, -_sk.y) / (l || 1)); o.ax = o.kx + _sk.x * k; o.az = o.kz + _sk.z * k; }      // (a heel kicked up behind leaves the hem hanging from the calf)
    }
    let S = own;
    if (!S || S.base !== base) {
      const g = new THREE.BufferGeometry(), n = base.attributes.position.count;
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(base.attributes.position.array), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(base.attributes.normal.array), 3));
      g.setAttribute("uv",base.attributes.uv);
      g.setIndex(new THREE.BufferAttribute(base.index.array, 1)); g.boundingSphere = base.boundingSphere.clone(); g.boundingSphere.radius += 0.45;
      if (S) S.g.dispose();
      S = sm.userData.own = { g, base, out: new Float32Array(n), turn: ch.group ? ch.group.id % 3 : 0, dt: 0 };
    }
    if (sm.geometry !== S.g) { sm.geometry = S.g; sm.userData.pedInstSkip = true; }
    if (S.dropAge != null) {
      S.g.attributes.normal.array.set(base.attributes.normal.array);
      S.dropAge = null;
      S.lag.set(0, 0, 0);
    }
    // Signed stride and the turn of the hips steer the folds. Let the lower
    // edge trail a reversing stride, but keep the waist on the pelvis.
    const stretch = _sh[0].flex - _sh[1].flex;
    const slope = max(0, (_sh[0].kz - _sh[0].az) / max(.1,_sh[0].ky - _sh[0].ay),
                         (_sh[1].kz - _sh[1].az) / max(.1,_sh[1].ky - _sh[1].ay));
    S.stride = (S.stride || 0) + (stretch - (S.stride || 0)) * (1 - exp(-10 * (dt || 0.016)));
    const p = S.g.attributes.position.array, p0 = base.attributes.position.array, out = S.out, N = K.N, w = ((ch.profile && ch.profile.legW) || 0.2) * 0.5, back = 1 - exp(-9 * (dt || 0.016));
    for (let r = K.from; r < K.rows; r++) {
      const y = p0[r * N * 3 + 1];
      const hang = cl01s((ch.torsoShape.hipY + 0.04 - y) / 0.46);
      const trail = hang * (S.stride - stretch) * .034;
      const waist = cl01s((ch.torsoShape.hipY + .12 - y)/.18);
      let ax = 0, az = 0, bx = 0, bz = 0, rad = 0;
      for (let i = 0; i < 2; i++) {
        const o = _sh[i]; let x, z, q, t;
        if (y >= o.ky) { t = max(0, min(1, (o.hy - y) / max(0.05, o.hy - o.ky))); x = o.hx + (o.kx - o.hx) * t; z = o.hz + (o.kz - o.hz) * t; q = w * (1 - 0.17 * t) * (1 + 0.58 * o.flex * o.flex); }
        else { t = max(0, min(1, (o.ky - y) / max(0.05, o.ky - o.ay))); x = o.kx + (o.ax - o.kx) * t; z = o.kz + (o.az - o.kz) * t; q = w * (0.82 - 0.22 * t); }
        if (i) { bx = x; bz = z; } else { ax = x; az = z; } if (q > rad) rad = q;
      }
      const loose = min(1, (r - K.from + 0.15) / 3); rad += 0.036 * loose + (0.002 + 0.036 * min(0.45, max(0, -_sh[0].flex, -_sh[1].flex))) * (1 - loose); const soft = 0.0009 * loose;      // (snug on the hips)
      let ex = bx - ax, ez = bz - az; const len = sqrt(ex * ex + ez * ez) || 1e-6; ex /= len; ez /= len;
      const s0 = max(0, min(len, -(ax * ex + az * ez))), ox = ax + ex * s0, oz = az + ez * s0;        // (inside both the legs' round and the skirt's)
      const drawn = 1 - min(0.22, max(0, len - 0.30) * 0.5) * (r - K.from) / (K.rows - K.from);
      for (let j = 0; j < N; j++) {
        const k = r * N + j, c = k * 3; let dx = p0[c] - ox, dz = p0[c + 2] - oz + trail * p0[c] / .32; const R0 = sqrt(dx * dx + dz * dz) || 1e-6; dx /= R0; dz /= R0;
        const ds = dx * ex + dz * ez, dq = abs(dz * ex - dx * ez);
        let T = min(dq > 1e-4 ? rad / dq : 9, ds > 1e-4 ? (len - s0) / ds : ds < -1e-4 ? -s0 / ds : 9);
        for (let e = 0; e < 2; e++) { const b = (e ? len - s0 : -s0) * ds, h = e ? len - s0 : s0, disc = rad * rad - h * h + b * b; if (disc > 0) { const t = b + sqrt(disc); if (t > T) T = t; } }
        const free = R0 * drawn, d = free - T, want = 0.5 * (free + T + sqrt(d * d + soft)) - free;
        let o = out[k]; o = want > o ? want : o + (want - o) * back; out[k] = o;
        const R = (free + o) * (r === K.inner ? 0.97 : 1);
        p[c] = p0[c] + (ox + dx * R - p0[c]) * waist;
        p[c + 2] = p0[c + 2] + (oz + dz * R - p0[c + 2]) * waist;
        // Cloth follows the knee, then falls under its own weight. Lifting
        // every lower row to calf height collapsed the panel into a spike.
        const lift = overCalf(_sh[1], p[c], overCalf(_sh[0], p[c], y, p[c + 2], w * 0.95), p[c + 2], w * 0.95) - y;
        const pull = hang * min(.078, abs(p[c+2]-p0[c+2])*.22);
        p[c+1] = y + pull + hang * min(.18, lift*.45);
        if (r < K.inner) p[c+1] = min(p[c+1],p[c-N*3+1] - .38*(p0[c-N*3+1] - y));
        else p[c+1] = p[c-N*3+1] + .012;
        // A ring lifted over the forward knee is now higher on the shin.
        // Its first cross-section was narrower. Follow the new section out
        // to the cloth, with room for the flat chords between adjacent folds.
        const liftY = p[c+1] - y;
        if (liftY > 0 && dz > 0) {
          p[c+2] += hang * dz * min(.08, liftY * slope + .032 * min(1,abs(stretch)));
        }
      }
    }
    // which way it faces: down the cloth, across it (the turned-up hem keeps the one it had)
    const nn = S.g.attributes.normal.array;
    for (let r = 0; r < K.inner; r++) {
      const up = (r ? r - 1 : 0) * N * 3, dn = (r + 1 < K.inner ? r + 1 : r) * N * 3, at = r * N * 3;
      for (let j = 0; j < N; j++) {
        const c = j * 3, a = at + (j + 1 === N ? 0 : c + 3), b = at + (j ? c - 3 : (N - 1) * 3);
        const dx = p[dn + c] - p[up + c], dy = p[dn + c + 1] - p[up + c + 1], dz = p[dn + c + 2] - p[up + c + 2], ux = p[a] - p[b], uz = p[a + 2] - p[b + 2];
        const uy = p[a + 1] - p[b + 1];
        const x = dy * uz - dz * uy, y = dz * ux - dx * uz, z = dx * uy - dy * ux, l = 1 / (sqrt(x * x + y * y + z * z) || 1);
        nn[at + c] = x * l; nn[at + c + 1] = y * l; nn[at + c + 2] = z * l;
      }
    }
    S.g.attributes.position.needsUpdate = true; S.g.attributes.normal.needsUpdate = true;
  }
  // A fall owns the joint quaternions directly. Euler angles can still say
  // "sitting" long after the body has left a chair. Pin the waistband, carry
  // each side of the sheet down its own thigh, and fold it over the knees.
  // Use the same private buffers as the walking garment, never a shared mesh.
  const dropBones = Array.from({length:4}, () => ({
    root: new THREE.Vector3(), axis: new THREE.Vector3(), swing: new THREE.Quaternion(), length: 0
  }));
  const downAxis = new THREE.Vector3(0,-1,0), clothPoint = new THREE.Vector3();
  const clothWorld = new THREE.Matrix4(), clothInverse = new THREE.Matrix4();
  const clothTemp = new THREE.Matrix4(), panel = new THREE.Vector3(), other = new THREE.Vector3();

  function section(seg, offset, depth, z, out) {
    const thigh = dropBones[seg], calf = dropBones[seg + 2];
    const knee = depth - thigh.length;
    out.set(offset, -depth, z).applyQuaternion(thigh.swing).add(thigh.root);
    if (knee > -0.08) {
      _sk.set(offset, -knee, z).applyQuaternion(calf.swing).add(calf.root);
      out.lerp(_sk, cl01s((knee + 0.08) / 0.19));
    }
  }
  function drapePanel(mesh, ch, s, dt, contact) {
    if (!mesh || !mesh.visible) return;
    let own = mesh.userData.own;
    const base = own && mesh.geometry === own.g ? own.base : mesh.geometry.userData.lapOf || mesh.geometry;
    const low = base.userData.low, skirt = base.userData.skirt;
    if (!skirt && !low) return;
    const count = base.attributes.position.count;
    if (!own || own.base !== base) {
      // Skirt geometries can reference cached seated variants in userData.
      // Copy only the vertex buffers that this wearer will deform.
      const g = new THREE.BufferGeometry();
      for (const key in base.attributes) g.setAttribute(key, base.attributes[key].clone());
      g.setIndex(base.index.clone());
      g.boundingSphere = base.boundingSphere.clone(); g.boundingSphere.radius += 0.95;
      if (own) own.g.dispose();
      own = mesh.userData.own = {base, g, turn:0, dt:0, out:new Float32Array(low ? low.length : count)};
    }
    mesh.geometry = own.g;
    mesh.userData.pedInstSkip = true;
    const p = own.g.attributes.position.array, q = base.attributes.position.array;
    const hip = ch.torsoShape.hipY, width = ch.profile.legW || 0.2;
    // World-space drag changes sign when the body turns. Damp its response
    // through the impact, with a slower, shorter travel for heavy coats.
    const damp = 1 - exp(-(skirt ? 14 : 10) * dt), drag = skirt ? .019 : .012;
    const slack = skirt ? .058 : .037;
    const lag = own.lag || (own.lag = new THREE.Vector3());
    _sk.set(-s.v[0]*drag, -slack - s.v[1]*drag, -s.v[2]*drag).clampLength(0, .13);
    lag.lerp(_sk, damp);
    const bias = !skirt && ch._skirtMesh?.visible ? .03 : 0;
    const first = skirt ? skirt.N : 0, end = low ? low.length : count;
    for (let i=first; i<end; i++) {
      const k = (low ? low[i] : i)*3, x=q[k], y=q[k+1], z=q[k+2];
      const depth = hip-y, free = cl01s((depth+.02)/.19);
      clothPoint.set(x,y,z);
      if (free > 0) {
        section(0,x-dropBones[0].root.x,depth,z,panel);
        section(1,x-dropBones[1].root.x,depth,z,other);
        panel.lerp(other, cl01s(.5+x/(width*1.6)));
        clothPoint.lerp(panel,free);
        // The panel spans both legs. Keep the cloth outside the nearer
        // capsule even when the knees separate or one leg folds underneath.
        for (let j=0;j<4;j++) {
          const b=dropBones[j];
          _sk.subVectors(clothPoint,b.root);
          const a=max(0,min(b.length,_sk.dot(b.axis)));
          _sk.addScaledVector(b.axis,-a);
          const rad=width*(j<2 ? .51-.10*a/b.length : .41-.11*a/b.length)+.018+bias;
          const d2=_sk.lengthSq();
          if (d2<rad*rad && d2>1e-9) clothPoint.addScaledVector(_sk,free*(rad/sqrt(d2)-1));
        }
      }
      clothPoint.applyMatrix4(clothWorld);
      const loose = cl01s(depth / (hip*.70));
      clothPoint.addScaledVector(lag,loose);
      // A fraction of the previous shape carries through a collision.
      // Never ease through a hard surface, which is enforced last.
      if (own.dropAge === s.age && loose>0) {
        _sk.fromArray(p,k).applyMatrix4(clothWorld);
        clothPoint.lerp(_sk,loose*exp(-23*dt));
      }
      contact(s,clothPoint);
      clothPoint.applyMatrix4(clothInverse).toArray(p,k);
    }
    // A coat seam above the swinging tails can catch the edge of a desk.
    // Only project the fitted part while furniture is in contact range.
    if (low && s.nTops) {
      if (!own.upper) {
        const tails = new Set(low);
        own.upper = [];
        for (let i = 0; i < count; i++) if (!tails.has(i)) own.upper.push(i*3);
      }
      for (const k of own.upper) {
        clothPoint.fromArray(q,k).applyMatrix4(clothWorld);
        contact(s,clothPoint);
        clothPoint.applyMatrix4(clothInverse).toArray(p,k);
      }
      own.fittedContact = true;
    } else if (own.fittedContact) {
      for (const k of own.upper) { p[k]=q[k]; p[k+1]=q[k+1]; p[k+2]=q[k+2]; }
      own.fittedContact = false;
    }
    own.dropAge = s.age;
    own.g.attributes.position.needsUpdate = true;
    own.g.computeVertexNormals();
  }
  CBZ.drapeClothing = function (ch, s, dt, contact) {
    const B=ch.body, P=ch.parts, L=ch.low;
    if (!B || !ch.torsoShape || !ch.profile || !L?.ll || !L.rl || !P?.ll || !P.rl) return;
    if (ch._wornKit?.userData.seated) CBZ.wornKit.seat(ch,false);
    const m=ch.model, g=s.ped.group;
    clothWorld.compose(g.position,g.quaternion,g.scale);
    if (m && m!==g) clothWorld.multiply(clothTemp.compose(m.position,m.quaternion,m.scale));
    clothWorld.multiply(clothTemp.compose(B.position,B.quaternion,B.scale));
    clothInverse.copy(clothWorld).invert();
    _sbq.copy(B.quaternion).invert();
    for (let i=0;i<2;i++) {
      const leg=i?P.rl:P.ll, shin=i?L.rl:L.ll, foot=leg.userData.foot;
      const a=dropBones[i], b=dropBones[i+2];
      a.root.copy(leg.position).sub(B.position).applyQuaternion(_sbq);
      _slq.copy(_sbq).multiply(leg.quaternion);
      a.length=max(.01,abs(shin.position.y));
      a.axis.copy(downAxis).applyQuaternion(_slq).normalize();
      b.root.copy(a.root).addScaledVector(a.axis,a.length);
      b.length=max(.01,abs(foot ? foot.position.y : shin.position.y));
      b.axis.copy(downAxis).applyQuaternion(_slq.multiply(shin.quaternion)).normalize();
      a.swing.setFromUnitVectors(downAxis,a.axis);
      b.swing.setFromUnitVectors(downAxis,b.axis);
    }
    drapePanel(ch._skirtMesh,ch,s,dt,contact);
    drapePanel(ch._wornKit,ch,s,dt,contact);
  };

  CBZ.skirtFollow = skirtFollow;
  function skirtMaterial(hex) {
    const k = (hex | 0) & 0xffffff;
    let m = SKIRT_MAT[k];
    if (!m) {
      m = cmat(k).clone();
      m.side = THREE.DoubleSide;
      SKIRT_MAT[k] = m;
    }
    return m;
  }
  const panels = new WeakMap();
  function panelMaterial(m) {
    let sheet = panels.get(m);
    if (!sheet || sheet.map !== m.map) {
      sheet = m.clone();
      sheet.side = THREE.DoubleSide;
      sheet._shared = true;
      panels.set(m,sheet);
    }
    return sheet;
  }
  function dressSkirt(ch, hem, hex, atlas) {
    let sm = ch._skirtMesh;
    const S = ch.torsoShape, host = ch.body;
    const want = !!(hem && S && S.pel && host && hex != null && (!CBZ.CONFIG || CBZ.CONFIG.CITY_SKIRT_MESH !== false));
    if (!want) {
      if (sm) {
        sm.visible = false;
        const own=sm.userData.own;
        if (own) { sm.geometry=own.base; own.g.dispose(); sm.userData.own=null; sm.userData.pedInstSkip=false; }
      }
      return;
    }
    const geo = skirtGeometry(S, hem), mat = hem.surface && atlas?.map ? panelMaterial(atlas) : skirtMaterial(hex);
    if (!sm) {
      sm = new THREE.Mesh(geo, mat);
      sm.name = "skirt";
      sm.castShadow = true; sm.receiveShadow = false;
      sm.userData.clothingPart = "skirt";
      host.add(sm);
      ch._skirtMesh = sm;
    }
    if (sm.userData.own) { sm.userData.own.g.dispose(); sm.userData.own = null; }
    sm.geometry = geo; sm.userData.pedInstSkip = false;
    sm.material = mat;
    sm.visible = true;
  }
  CBZ.citySkirtGeometry = skirtGeometry;

  /* ---- THE HOOD, DOWN ON THE SHOULDERS ---------------------------------------
     A hoodie without a hood is a sweatshirt, and at street distance the hood is
     the whole read of the garment. A painter that declares `hood: {hex}` gets a
     real one: the hood's fabric lying down round the back and sides of the neck,
     a soft roll that is thin where its two edges cross at the throat and piles
     up into the bag of the hood on the upper back. It is a swept tube on the
     body's own neck ring (torsoShape nRx / nRz / nZc at yN), so it sits on this
     body's trapezius, and it rides the chest (moves with the spine like the
     jacket shell). One geometry per body shape, cached; the skirt's material
     cache (one per colour). CITY_HOOD_MESH=false reverts. */
  const HOOD_GEO = Object.create(null);
  function hoodGeometry(S) {
    if (HOOD_GEO[S.key]) return HOOD_GEO[S.key];
    const vs = S.vs || 1;
    const NP = 26, NS = 12;                       // path steps x section sides
    const rx = S.nRx + 0.035 * vs, rz = S.nRz + 0.035 * vs, zc = S.nZc;
    const pos = [], idx = [];
    for (let i = 0; i <= NP; i++) {
      const t = i / NP;
      const ph = (t - 0.5) * 2 * 0.86 * Math.PI;      // 0 = the back, +-0.86 pi = the throat
      const back = 0.5 + 0.5 * Math.cos(ph);         // 1 behind the neck, 0 at the throat
      // the section: a flattened roll that grows into the hood's bag at the back
      const r = (0.024 + 0.058 * Math.pow(back, 1.5)) * vs;
      const flat = 0.55 + 0.25 * back;               // lies down on the shoulders
      // the path: round the neck, lower and further out at the back
      const cx = Math.sin(ph) * (rx + r * 0.7);
      const cz = zc - Math.cos(ph) * (rz + r * 0.8 + 0.035 * vs * back);
      const cy = S.yN - 0.02 * vs - 0.05 * vs * back * back - (1 - back) * 0.035 * vs;
      // the frame: outward normal in xz, up
      const nx = Math.sin(ph), nz = -Math.cos(ph);
      for (let j = 0; j < NS; j++) {
        const a = j / NS * Math.PI * 2;
        let ox = Math.cos(a) * r, oy = Math.sin(a) * r * flat;
        // the bag hangs: its underside drops further down the back
        if (oy < 0) oy *= 1 + 1.6 * back * back;
        pos.push(cx + nx * ox, cy + oy, cz + nz * ox);
      }
    }
    for (let i = 0; i < NP; i++) for (let j = 0; j < NS; j++) {
      const a0 = i * NS + j, a1 = i * NS + (j + 1) % NS, b0 = a0 + NS, b1 = a1 + NS;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
    // cap both ends (the hood's edges at the throat)
    for (const e of [0, NP]) {
      const c0 = pos.length / 3; let sx = 0, sy = 0, sz = 0;
      for (let j = 0; j < NS; j++) { sx += pos[(e * NS + j) * 3]; sy += pos[(e * NS + j) * 3 + 1]; sz += pos[(e * NS + j) * 3 + 2]; }
      pos.push(sx / NS, sy / NS, sz / NS);
      for (let j = 0; j < NS; j++) { const a = e * NS + j, b = e * NS + (j + 1) % NS; if (e === 0) idx.push(c0, b, a); else idx.push(c0, a, b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g._shared = true;
    HOOD_GEO[S.key] = g;
    return g;
  }
  function dressHood(ch, hood) {
    let hm = ch._hoodMesh;
    const S = ch.torsoShape, chest = ch.skinSlots && ch.skinSlots.torso && ch.skinSlots.torso[0];
    const want = !!(hood && hood.hex != null && S && chest && (!CBZ.CONFIG || CBZ.CONFIG.CITY_HOOD_MESH !== false));
    if (!want) { if (hm) hm.visible = false; return; }
    if (!hm) {
      hm = new THREE.Mesh(hoodGeometry(S), skirtMaterial(hood.hex));
      hm.name = "hood";
      hm.castShadow = true; hm.receiveShadow = false;
      hm.userData.clothingPart = "hood";
      chest.add(hm);
      ch._hoodMesh = hm;
    }
    // the geometry is in the body frame; the chest mesh sits at its own y
    hm.position.set(-chest.position.x, -chest.position.y, -chest.position.z);
    hm.geometry = hoodGeometry(S);
    hm.material = skirtMaterial(hood.hex);
    hm.visible = true;
  }

  function applyClothes(ch, rec, opts) {
    if (!ch || !ch.skinSlots) return null;
    fitTorso(ch);                                    // chest+waist → ONE garment column
    const set = rec ? getSet(rec, ch) : null;
    const key = set ? keyOf(typeof rec === "string" ? { id: rec } : rec, ch) : null;
    if (!set) {                                      // no painted look → strip back to flat
      dressSkirt(ch,null,null);
      if (ch._hoodMesh) ch._hoodMesh.visible = false;
      if (ch._clothesKey != null) {
        const s = ch.skinSlots;
        restore(s.torso); restore(s.arms); restore(s.legs); restore(s.pelvis);
        restore(s.armsLower); restore(s.legsLower); restore(s.collar);
        if (s.collar) for (let i = 0; i < s.collar.length; i++) if (s.collar[i]) s.collar[i].visible = true;
        ch._bareNeck = false;
        if (ch._jacketMesh) ch._jacketMesh.visible = false;
        sleeveHeads(ch, null);
        if (CBZ.humanSeatBadge && s.badge && s.badge.length) CBZ.humanSeatBadge(ch, 0);   // off the shell, back onto the shirt
        ch._clothesKey = null;
        if (CBZ.lookTex) CBZ.lookTex.wear(ch, "cloth", null);
        // …and the MATERIAL memo with it. Behaviourally a no-op today (the
        // "already wearing it" early-out below needs BOTH to match and the key
        // is now null), but leaving a stripped rig pointing at the garment it
        // no longer wears is what lets a repair or a future caller believe a
        // bare body is dressed. The two fields are one fact; clear them together.
        ch._clothesMat = null;
      }
      return null;
    }
    const m = (opts && opts.iso) ? isoMat(ch, key, set.mat) : set.mat;
    const yokeOn = !!(set.yoke && yokePaint());
    const outParts = yokeOn ? set.partsY : set.parts;
    if (ch._clothesKey === key && ch._clothesMat === m) return outParts;    // already wearing it
    const s = ch.skinSlots;
    dressSkirt(ch, set.parts.hem && set.parts.jacket ? (set.parts.hemU || (set.parts.hemU = Object.assign({ under: 1 }, set.parts.hem))) : set.parts.hem, set.parts.hem && set.parts.hem.hex != null ? set.parts.hem.hex : set.bodyHex, m);
    dressHood(ch, set.parts.hood);
    /* TAILORING: the front laid out in body units, and the back. Only a suit was; on everything
       else the cloth was stretched across each ring of the body, and over the shoulders, where a
       ring is as wide as the neck and the next as wide as the man, one flower was drawn out into a
       stripe from the collar to the arm, and the straps of a vest were never seen. */
    const xr = tailorXR(ch);
    dress(s.torso, "torso", m, xr, set.parts.fp === 2 ? 1 : set.parts.print && !set.parts.jacket ? 3 : 2);
    if (set.parts.arms) { dress(s.arms, "arm", m); dress(s.armsLower, "arm", m); }
    else { restore(s.arms); restore(s.armsLower); if (set.parts.sleeveArt) shortSleeves(s.arms, m); if (set.parts.sleeves) flatSleeves(ch, set.parts.sleeves, set.parts.sleeveHex != null ? set.parts.sleeveHex : set.bodyHex, set.parts.longGloves); }
    if (set.parts.hem?.surface && ch._skirtMesh?.visible) {
      // The panel wears the printed fabric. A visible ankle should not
      // repeat the check and hem as a second pair of patterned trousers.
      dress(s.legs,"leg",m);
      restore(s.legsLower);
      const shin = cmat(set.parts.hem.surface === "summer" ? rigSkin(ch) : 0x29252c);
      for (const part of s.legsLower || []) if (part) part.material = shin;
    } else if (set.parts.legs) { dress(s.legs, "leg", m); dress(s.legsLower, "leg", m); }
    else { restore(s.legs); restore(s.legsLower); }
    // THE HIPS WEAR THE SKIRT. A dress / one-piece / derived-shorts garment
    // paints its skirt on the leg row, but the pelvis between waist and thighs
    // is flat-tinted c.legs (the trouser colour) by outfits.js — a band of
    // jeans at the hips of every dress. A garment that declares `hips` dresses
    // the pelvis with the TOP of its own leg row, on its own atlas material:
    // no new material, no per-colour geometry (one painted pelvis per body
    // form, shared like the legs), so the crowd pools stay per atlas.
    // A TAILORED JACKET'S SKIRT (formalTorso, THE SKIRT) and a SEAT that names
    // its colour wear THE SHARED PELVIS: a grey mask tinted the garment's colour,
    // one crowd pool per body shape per painter. A seat without a colour (an
    // apron over the lap) still wears its own atlas's jacket row.
    // THE PELVIS IS THE TOP OF THE TROUSERS. Under a jacket it wears the
    // TROUSERS (belt, fly, pockets) in the trouser colour, never the jacket's
    // skirt (that hangs from the shell now: character.js THE JACKET COVERS
    // THE SEAT). A one-piece SEAT wears its own colour.
    if (set.parts.panel) dressHips(s.pelvis, m, set.parts.jacket ? PANEL_PAINTER : SEAT_PAINTER);
    // (a one-piece WITH legs: the hips wear the top of its own leg row — the very
    // cloth and shade the thighs under them wear. Its seat row (zip, pockets)
    // was a second shade of the same colour: a band round the hips of every
    // jumpsuit. A seat with no legs under it (an apron) keeps its seat row.)
    else if (set.parts.seat && !set.parts.jacket) dressHips(s.pelvis, m, set.parts.legs ? ONEPIECE_HIPS : SEAT_PAINTER);
    else if (set.parts.hips && set.parts.legs) dressHips(s.pelvis, m);
    else restore(s.pelvis);
    // ---- the JACKET SHELL (tux/suit/police): silhouette via one inflated
    //      torso shell, structure via the alpha-cut open-jacket paint ----
    if (set.parts.jacket) {
      const jf = jacketFit(ch);                      // profile-sized shell (see BODY FIT)
      let jm = ch._jacketMesh;
      if (!jm) {
        jm = new THREE.Mesh(clothGeom("jacket", jf && jf.dims), m);
        jm.castShadow = false; jm.receiveShadow = false;
        const t = s.torso && s.torso[0];
        if (t) t.add(jm);                            // rides the CHEST — animates for free
        ch._jacketMesh = jm;
      }
      // torso[0] is only the chest on a body with a waist box, so the shell has
      // to drop half a waist to keep wrapping the whole column (0 for an adult
      // male — his chest IS the column).
      if (jf) jm.position.y = jf.y;
      // A SHELL OF THE BODY, not a box: on a shaped rig the jacket is the torso
      // surface held off it (shoulders, chest, a straight drape below), cut at
      // the old box's hem and open at the neck (character.js humanShellSpec).
      const chestM = s.torso && s.torso[0];
      const spec = jf && chestM && CBZ.humanShellSpec ? CBZ.humanShellSpec(ch, "jacket", {
        y0: chestM.position.y + jf.y - jf.dims[1] / 2, off: (set.parts.boxy ? 0.033 : 0.026) * ((ch.profile && ch.profile.torsoH) || 0.95) / 0.95,
        short: !!set.parts.hem || !!set.parts.crop, box: { w: jf.dims[0], h: jf.dims[1], d: jf.dims[2], y: chestM.position.y + jf.y }, origin: chestM.position.y + jf.y,
        // MODELLED LAPELS: the tailored fronts tell the shell where the V runs
        lapel: xr > 0 && set.parts.neck && set.parts.neck.lap ? { xr: xr, yb: set.parts.neck.lap, g0: set.parts.neck.gorge || 0.215 } : null,
      }) : null;
      if (spec) { jm.userData.torsoPart = spec; jm.geometry = CBZ.humanLimbGeometry(jm, xr > 0 ? fpPainter("jacket", null, xr, set.parts.print ? 3 : 2) : limbPainter("jacket", null)); }
      else if (jf) jm.geometry = clothGeom("jacket", jf.dims);
      jm.material = m;
      jm.visible = true;
      sleeveHeads(ch, spec ? m : null);
    } else {
      if (ch._jacketMesh) ch._jacketMesh.visible = false;
      sleeveHeads(ch, null);
    }
    // a c.badge (character.js) sits on the OUTERMOST layer: on the shell when
    // one is on (its clearance), on the shirt when not
    if (CBZ.humanSeatBadge && s.badge && s.badge.length) {
      const P0 = ch.profile;
      CBZ.humanSeatBadge(ch, set.parts.jacket ? 0.03 * ((P0 && P0.torsoH) || 0.95) / 0.95 + 0.006 : 0);
    }
    // ---- the SHOULDER YOKE wears the garment too (see THE SHOULDER YOKE) ----
    // Dressed LAST so a look with no yoke atlas — or the flag turned off —
    // falls back through the ordinary strip path and outfits.js flat-tints it.
    // Tank tops / bare-neck looks hide the raised collar band altogether so
    // the neck flows cleanly into the trapezius without a choker ring.
    let yoked = false;
    ch._bareNeck = !!set.parts.bareNeck;
    if (set.parts.bareNeck) {
      if (s.collar) for (let i = 0; i < s.collar.length; i++) if (s.collar[i]) s.collar[i].visible = false;
    } else {
      if (s.collar) for (let i = 0; i < s.collar.length; i++) if (s.collar[i]) s.collar[i].visible = true;
      if (yokeOn) yoked = dressYoke(s.collar, (opts && opts.iso) ? isoMat(ch, key + "~yoke", set.yoke.mat) : set.yoke.mat, set.parts.fp ? xr : 0);
      if (!yoked) restore(s.collar);
    }
    ch._clothesKey = key;
    ch._clothesMat = m;
    if (CBZ.lookTex) CBZ.lookTex.wear(ch, "cloth", "cloth:" + key);
    return (yoked || set.parts.bareNeck) ? outParts : set.parts;
  }

  CBZ.applyClothes = applyClothes;       // the character.js opt-in seam
  CBZ.cityApplyClothes = applyClothes;   // city-side name (outfits.js routes here)

  // ============================================================
  //  CBZ.cityClothesRepairRig(ch, colors) → count of meshes rescued
  //
  //  THE FLOOR UNDER EVERY DRESSER. Walk this rig's cloth slots and give a
  //  LIVE flat material + a real box to anything that is currently drawing
  //  nothing. It authors no look and makes no wardrobe decision — it only
  //  guarantees that the region EXISTS, so the ordinary dressing path
  //  (outfits.js recolorRig → applyClothes) has a body to paint. Clearing
  //  `_clothesKey`/`_clothesMat` is what makes the re-dress that follows
  //  actually run: applyClothes short-circuits on "already wearing it", and a
  //  rig that lost its garment is still nominally wearing the key that broke.
  //
  //  `visible` is FORCED on a rescued mesh, and that is safe by census: the
  //  only `.visible=false` writes that touch a rig in this codebase are on the
  //  limb PIVOTS (gore.js severBody / peds.js's explosion dismemberment, both
  //  ch.parts.*) and on ch._jacketMesh — never on a skinSlots mesh. So a
  //  severed limb stays severed and only a genuinely orphaned garment is
  //  brought back.
  // ============================================================
  // [slot, cloth part, wears the LEG colour, may have its box re-synthesised]
  // Only a DRESSABLE slot gets a synthesised box: dress() itself would give
  // that mesh exactly this geometry, so the fallback is the file's own answer.
  // The pelvis and the yoke are only ever dressed on their own shaped parts
  // (dressHips / dressYoke, never a clothGeom box), so a wrong-sized box there would
  // be a worse lie than the broken one — those get their material back only.
  const REPAIR_SLOTS = [
    ["torso", "torso", 0, 1], ["collar", "torso", 0, 0],
    ["arms", "arm", 0, 1], ["armsLower", "arm", 0, 1],
    ["legs", "leg", 1, 1], ["legsLower", "leg", 1, 1], ["pelvis", "leg", 1, 0],
  ];
  // WHERE A GARMENT HANGS, derived from the rig instead of remembered. This is
  // what lets the repair put back a mesh that was taken clean OUT of the scene
  // graph (core/batch.js merges an untagged static mesh and removes the
  // original) — the mesh keeps its LOCAL transform through all of that, so
  // re-adding it to the node it was built under restores it exactly.
  const LIMB_OF = { arms: ["la", "ra"], armsLower: ["la", "ra"], legs: ["ll", "rl"], legsLower: ["ll", "rl"] };
  function repairHost(ch, slot, i) {
    const keys = LIMB_OF[slot];
    if (!keys) return ch.body || ch.group || null;   // torso / yoke / pelvis ride the hip-locked body
    const pivot = ch.parts && ch.parts[keys[i]];
    if (!pivot) return null;
    if (slot === "armsLower" || slot === "legsLower") return (pivot.userData && pivot.userData.low) || null;
    return pivot;
  }
  // ONE definition of "this body has a hole in its clothes", shared by the
  // repair below and by outfits.js's ratchet — so the number the audit reports
  // and the condition the sweep acts on can never disagree.
  function cityClothesBare(ch) {
    if (!ch || !ch.skinSlots) return 0;
    const s = ch.skinSlots;
    let n = 0;
    for (let k = 0; k < REPAIR_SLOTS.length; k++) {
      if (ch._bareNeck && REPAIR_SLOTS[k][0] === "collar") continue;
      const list = s[REPAIR_SLOTS[k][0]];
      if (!list) continue;
      for (let i = 0; i < list.length; i++) if (list[i] && !clothMeshRenders(list[i])) n++;
    }
    const jm = ch._jacketMesh;
    if (jm && jm.visible && !clothMatOk(jm.material)) n++;
    return n;
  }
  CBZ.cityClothesBare = cityClothesBare;

  function cityClothesRepairRig(ch, colors) {
    if (!ch || !ch.skinSlots || !outfitGuarantee()) return 0;
    if (!cityClothesBare(ch)) return 0;              // healthy body → never touched
    // UNDRESS FIRST, THROUGH THE ONE STRIP PATH. A rig that lost ONE region is
    // still nominally wearing the outfit key that broke, and half its slots may
    // still carry a live atlas — leaving that state behind would hand the next
    // setLook a painted material to tint (the orange-tux bug). applyClothes(null)
    // is the sanctioned strip and, with the guarantee on, its restore() now
    // refuses to hand a dead flat original back, so this alone rescues most
    // bodies. It also clears _clothesKey, which is what lets the re-dress that
    // follows actually run instead of short-circuiting on "already wearing it".
    if (ch._clothesKey != null) applyClothes(ch, null);
    ch._clothesKey = null; ch._clothesMat = null;
    const s = ch.skinSlots, c = colors || {};
    const torsoHex = c.torso != null ? c.torso : DEFAULT_CLOTH;
    const legHex = c.legs != null ? c.legs : DEFAULT_LEGS;
    let n = 0;
    for (let k = 0; k < REPAIR_SLOTS.length; k++) {
      const row = REPAIR_SLOTS[k], list = s[row[0]];
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const mesh = list[i];
        if (!mesh || clothMeshRenders(mesh)) continue;
        // BACK ONTO THE SKELETON FIRST — a garment merged out of the graph is
        // not a colour problem, it is a missing limb of the body.
        if (!mesh.parent) {
          const host = repairHost(ch, row[0], i);
          if (host && host.add) host.add(mesh);
        }
        // HAND THE MESH BACK FROM THE INSTANCER FIRST. If pedinstance.js is
        // holding this part on its hide layer, everything below — a live
        // material, a real box, visible=true — still draws nothing, because
        // the layer is what stopped it. Release (never just un-mask): the
        // record has to die with the mask or part()'s `if (!rec.hidden)` can
        // never re-hide the part, and the body would draw twice forever. It
        // re-binds on its own on a later frame, cleanly.
        if (CBZ.pedInstanceRelease) CBZ.pedInstanceRelease(mesh);
        const f = mesh.userData && mesh.userData._cbzFlat;
        if (f && geomOk(f.g)) mesh.geometry = f.g;
        if (shaped(mesh) && CBZ.humanLimbGeometry) mesh.geometry = CBZ.humanLimbGeometry(mesh, null) || mesh.geometry;
        if (row[3] && !geomOk(mesh.geometry)) {
          mesh.geometry = clothGeom(row[1], mesh.userData && mesh.userData.clothDims, mesh.userData && mesh.userData.clothBand);
        }
        if (!clothMatOk(mesh.material)) mesh.material = defaultFlat(mesh, row[2] ? legHex : torsoHex);
        mesh.visible = true;
        mesh.userData._cbzPart = null;
        n++;
      }
    }
    // the shell is a garment too — a dead atlas leaves an open jacket drawing
    // nothing at all, and no jacket is a better look than a hole in a chest.
    const jm = ch._jacketMesh;
    if (jm && jm.visible && !clothMatOk(jm.material)) { jm.visible = false; sleeveHeads(ch, null); n++; }
    return n;
  }
  CBZ.cityClothesRepairRig = cityClothesRepairRig;

  // ============================================================
  //  GANG BANDANA — THE one gang headwear. A crew member wears a bandana
  //  tied over the head in the crew's flag colour: entities/headwear.js's
  //  "bandana" (a square fitted to the real skull, knot and two tails at the
  //  back) on the lowest owner, so a cap, a helmet or a warlord's headgear
  //  covers it and it shows again when they come off. bling.js used to draw
  //  a second rag (a 0.68 box ring) for the same crews; it now calls this.
  //  CBZ.cityAttachBandana(ch, hex) — pass null/undefined hex to remove it.
  //  ch._bandana is the worn group (null when bare) so callers can test it.
  // ============================================================
  // Cloth shows its authored colour on screen: every material this file makes
  // carries the look mark (world/materials.js CBZ.lookMat / CBZ.bodyMat).
  function lookMat(m) { return CBZ.lookMat ? CBZ.lookMat(m) : m; }
  function cmat(hex) {
    const f = CBZ.bodyMat || CBZ.cmat;
    return f ? f(hex) : new THREE.MeshLambertMaterial({ color: hex });
  }
  function cityAttachBandana(ch, hex) {
    const HW = CBZ.headwear;
    if (!ch || !HW) return null;
    if (hex == null) {
      HW.wear(ch, null, { owner: "bandana" });
      ch._bandana = null;
      return null;
    }
    ch._bandana = HW.wear(ch, "bandana", { owner: "bandana", color: hex }) || null;
    return ch._bandana;
  }
  CBZ.cityAttachBandana = cityAttachBandana;

  // ============================================================
  //  COMPOSABLES — simple buyable items layered onto the PLAIN base. Each is
  //  drawn with cheap shared geometry (collar mesh, tinted jacket shell, a tie
  //  strip, a bow) so the closet/store racks and the rig use ONE code path.
  //
  //  CBZ.cityComposableSpec(visualId) → { slot, drip, color, label, draw(group,ctx) }
  //  CBZ.cityApplyComposite(ch, { shirt, legs, items:[visualId,...] })
  //    — idempotent: restores the rig to PLAIN (shirt torso+arms, jean legs,
  //      shoes), then layers each item's meshes. Calling it again with a
  //      different recipe never accumulates stale meshes (a per-rig bin is
  //      cleared first).
  // ============================================================
  const NAMED = {                                  // the composable color palette
    navy: 0x1c2030, charcoal: 0x2a2d34, burgundy: 0x6e1f2b, forest: 0x244031,
    white: 0xf2f2f2, black: 0x141519, red: 0x8a1f24, silver: 0xb9bdc4,
    royal: 0x274690, pink: 0xd98aa6, tan: 0xb8a070,
  };
  function tone2(n, amt) {                          // hex-int → hex-int tone (for cmat keys)
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt > 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    return ((r | 0) << 16) | ((g | 0) << 8) | (b | 0);
  }
  /* A COMPOSITE IS ONE GARMENT, PAINTED. The closet's pieces (a collared
     shirt, a tie, a bow, a blazer, a bomber) used to be separate box meshes
     parked at the old box chest's coordinates (collar slabs at z 0.24, a
     placket stick, a tie prism) and snapped towards the shaped chest after the
     fact — and a blazer went through a whole painted SUIT, so a "blazer + red
     tie" wore the suit style's own painted tie with the mesh tie on top of it.
     Now the recipe IS the outfit key: PAINT.comp paints the shirt, its collar
     and neckwear, the blazer shell (the suit cut) or the bomber, and the
     trousers, tailored like every formal look. No per-rig meshes, one atlas
     per recipe actually worn. `comp` on a spec says what it adds. */
  const COMP = {};
  function mkCollar(hex) { return { slot: "shirt", drip: 1, color: hex, label: "Collared Shirt", comp: { shirt: hex, collar: 1 } }; }
  function mkBlazer(hex) { return { slot: "jacket", drip: 5, color: hex, label: "Blazer", comp: { blazer: hex } }; }
  function mkTie(hex) { return { slot: "neck", drip: 2, color: hex, label: "Tie", comp: { tie: hex } }; }
  ["white", "navy", "charcoal", "burgundy", "forest", "black", "pink", "royal"].forEach(function (cn) {
    COMP["shirt_" + cn + "_collar"] = mkCollar(NAMED[cn]);
  });
  COMP.shirt_white = { slot: "shirt", drip: 0, color: NAMED.white, label: "White Tee", comp: { shirt: NAMED.white } };
  ["navy", "charcoal", "burgundy", "forest", "black", "tan", "royal"].forEach(function (cn) {
    COMP["blazer_" + cn] = mkBlazer(NAMED[cn]);
  });
  ["navy", "burgundy", "red", "forest", "silver", "royal", "pink", "charcoal"].forEach(function (cn) {
    COMP["tie_" + cn] = mkTie(NAMED[cn]);
  });
  COMP.bowtie_black = { slot: "neck", drip: 2, color: NAMED.black, label: "Bow Tie", comp: { bow: NAMED.black } };
  COMP.pants_white = { slot: "legs", drip: 1, color: NAMED.white, label: "White Pants", legsHex: NAMED.white };
  // (hip-length, ribbed knit collar + cuffs + waistband, front zip)
  COMP.jacket_bomber = { slot: "jacket", drip: 6, color: 0x2b3a4a, label: "Bomber Jacket", comp: { bomber: 0x2b3a4a } };
  COMP.tuxedo = { slot: "outfit", drip: 28, color: 0x16171c, label: "Tuxedo", painted: "tuxedo" };

  // PAINT.comp — the recipe as one tailored garment (see A COMPOSITE IS ONE
  // GARMENT). c: {shirt, legs, collar, tie, bow, blazer, bomber} (-1 = none).
  PAINT.comp = function (P, c) {
    const has = (v) => v != null && v >= 0;
    const shirt = has(c.shirt) ? c.shirt : NAMED.white, legs = has(c.legs) ? c.legs : 0x39414f;
    const tie = has(c.tie) ? c.tie : null, bow = has(c.bow), collar = !!c.collar || tie != null || bow;
    const T = P.T, A = P.A, L = P.L;
    if (has(c.blazer)) {                                            // the suit cut, in the recipe's cloth
      const neck = formalTorso(T, P.J, c.blazer, tone(c.blazer, 0.16), { tie: tie, bow: bow, shirt: shirt, lapelType: "notch", ctx: P.ctx });
      formalLimbs(A, L, c.blazer, legs, false, { ctx: P.ctx, shirt: shirt });
      if (!bow && tie == null) neck.collar = collar ? 1 : 0;
      return { torso: 1, arms: 1, legs: 1, jacket: 1, fp: 1, neck: neck, skirt: { hex: c.blazer }, trousers: { hex: legs } };
    }
    const sc = hx(shirt);
    let neck;
    if (has(c.bomber)) {                                            // zipped over whatever is under it
      const b = c.bomber, rib = tone(b, -0.25), hem = TORSO_ROW.hem;
      T.fill(hx(b));
      T.rect("front", fx(-0.01), 0, 0.02, hem, tone(b, -0.4));      // the zip
      T.poly("front", fpts([[0.12, 0.5], [0.16, 0.34], [0.19, 0.34], [0.15, 0.5]]), tone(b, -0.35));   // slash pockets
      T.poly("front", fpts([[-0.12, 0.5], [-0.16, 0.34], [-0.19, 0.34], [-0.15, 0.5]]), tone(b, -0.35));
      hemBand(T, rib, hem, TORSO_ROW.hemH);
      T.shade();
      A.fill(hx(b));
      for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.9, 1, 0.1, rib);
      A.shade();
      neck = { fp: 1, band: tone2(b, -0.25), out: 1 };
    } else {
      T.fill(sc);
      if (collar) T.rect("front", fx(-0.012), 0.08, 0.024, TAILOR.tBelt - 0.08, tone(shirt, -0.12));   // placket
      T.shade();
      A.fill(sc);
      if (collar) for (const col of ["front", "side", "back"]) A.rect(col, 0, 0.93, 1, 0.07, tone(shirt, -0.1));   // the cuff
      A.shade();
      neck = tie != null ? { tie: tie, fp: 1 } : bow ? { bow: c.bow, fp: 1 } : collar ? { fp: 1, collar: 1 } : { fp: 1, band: tone2(shirt, -0.08) };
    }
    L.fill(hx(legs)); L.shade();
    // (hips: the pelvis wears the trousers' own paint. It kept a FLAT tint of the
    // leg colour between a painted shirt and painted legs: a block of a
    // different cloth at the crotch on every street-clothes body.)
    return { out: neck.out, torso: 1, arms: 1, legs: 1, fp: 1, neck: neck };
  };
  // the recipe a list of composable ids adds up to (the last piece in a slot wins)
  function compRecipe(items, shirt, legs) {
    const r = { shirt: shirt, legs: legs, collar: 0, tie: -1, bow: -1, blazer: -1, bomber: -1 };
    for (let i = 0; i < items.length; i++) {
      const sp = COMP[items[i]];
      if (!sp) continue;
      if (sp.legsHex != null) r.legs = sp.legsHex;
      if (sp.comp) for (const k in sp.comp) r[k] = sp.comp[k];
    }
    return r;
  }
  const COMP_FIELDS = ["shirt", "legs", "collar", "tie", "bow", "blazer", "bomber"];

  // ============================================================
  //  NEW BUYABLE FULL-LOOKS — each is a PAINTED outfit (painted:"<id>" short-
  //  circuits straight to PAINT.<id>, like the tuxedo). paintRec carries
  //  colors/style to applyClothes.
  // ============================================================
  function paintedLook(visualId, paintId, label, drip, color, paintRec) {
    COMP[visualId] = { slot: "outfit", drip: drip, color: color, label: label, painted: paintId, paintRec: paintRec || null };
  }
  // SUITS: one buyable look per SUIT_STYLES index → painted:"suit", style:N.
  SUIT_STYLES.forEach(function (st, i) {
    paintedLook("suit_" + i, "suit", st.name, st.tux ? 26 : (st.vest ? 18 : 14), st.body,
      { style: i, forcePaint: 1 });
  });
  // STREETWEAR / SERVICE / WORKWEAR full-looks
  paintedLook("chore_indigo",  "chore", "Indigo Chore Coat", 5, 0x293d56, { colors: { torso: 0x293d56, collar: 0x594537 } });
  paintedLook("varsity_cream", "varsity", "Cream Varsity Jacket", 8, 0xe3dbc3, { colors: { torso: 0xe3dbc3, collar: 0x164036 } });
  paintedLook("dress_wine", "dress", "Wine Dress", 10, 0x682035, { colors: { torso: 0x682035 } });
  paintedLook("hoodie",       "hoodie",       "Hoodie",          4,  0x7a4a3a, { forcePaint: 1, colors: { torso: 0x7a4a3a } });
  paintedLook("hoodie_grey",  "hoodie",       "Grey Hoodie",     4,  0x4a4d54, { forcePaint: 1, colors: { torso: 0x4a4d54 } });
  paintedLook("hoodie_black", "hoodie",       "Black Hoodie",    5,  0x1c1d22, { forcePaint: 1, colors: { torso: 0x1c1d22 } });
  paintedLook("puffer",       "puffer",       "Puffer Jacket",   7,  0x223a55, { colors: { torso: 0x223a55 } });
  paintedLook("denim_jacket", "denim_jacket", "Denim Jacket",    6,  0x3c5a7a, { colors: { torso: 0x3c5a7a } });
  paintedLook("varsity",      "varsity",      "Varsity Jacket",  8,  0x6e1f2b, { colors: { torso: 0x6e1f2b, collar: 0xeae6dc } });
  paintedLook("graphic_tee",  "graphic_tee",  "Graphic Tee",     2,  0x1c1d22, { colors: { torso: 0x1c1d22, collar: 0xd84a3a } });
  paintedLook("coveralls",    "coveralls",    "Coveralls",       4,  0x394a5a, { colors: { torso: 0x394a5a } });
  paintedLook("chef",         "chef",         "Chef Whites",     6,  0xf0efe9, { colors: { collar: 0x9a2a2a } });
  paintedLook("waiter",       "waiter",       "Waiter Set",      7,  0x16171c, null);
  paintedLook("pilot",        "pilot",        "Pilot Uniform",   9,  0xeef0f2, { colors: { legs: 0x1a1c24 } });
  paintedLook("tracksuit",    "tracksuit",    "Tracksuit",       5,  0x2bb673, { colors: { torso: 0x2bb673 } });
  paintedLook("tracksuit_red","tracksuit2",   "Red Tracksuit",   5,  0xb22a2a, null);
  paintedLook("tracksuit_navy","tracksuit3",  "Navy Tracksuit",  5,  0x1c2440, null);
  // DRESSES (color-keyed cache via paintRec.colors.torso)
  [["dress_black", 0x1c1d22, "Black Dress"], ["dress_red", 0x8a1f28, "Red Dress"],
   ["dress_navy", 0x1c2438, "Navy Dress"], ["dress_emerald", 0x1d5a44, "Emerald Dress"],
   ["dress_white", 0xe9e7df, "White Dress"]].forEach(function (d) {
    paintedLook(d[0], "dress", d[2], d[0] === "dress_emerald" || d[0] === "dress_white" ? 10 : 9, d[1], { colors: { torso: d[1] } });
  });
  // "Floral" was the name of the deleted dot field — see PAINT.sundress. The
  // print is a gingham check now, so the label says so (economy.js:264 carries
  // the same string for the shop row and was renamed with it).
  paintedLook("sundress",     "sundress",     "Gingham Sundress", 6, 0xf0d9a0, { colors: { torso: 0xf0d9a0, collar: 0xd86a8a } });
  paintedLook("sundress_blue","sundress",     "Blue Sundress",   6,  0xbcd6ea, { colors: { torso: 0xbcd6ea, collar: 0x3a6aa0 } });
  // BLOUSES — the everyday womenswear the rack was missing entirely (the only
  // female-read garments on sale were dresses).
  [["blouse_white", 0xeceef0, "White Blouse"], ["blouse_blush", 0xe8c6cc, "Blush Blouse"],
   ["blouse_navy", 0x2b3a5a, "Navy Blouse"], ["blouse_olive", 0x6a7050, "Olive Blouse"]].forEach(function (b) {
    paintedLook(b[0], "blouse", b[2], 4, b[1], { colors: { torso: b[1] } });
  });

  function cityComposableSpec(visualId) { return Object.hasOwn(COMP, visualId) ? COMP[visualId] : null; }
  CBZ.cityComposableSpec = cityComposableSpec;
  CBZ.cityAddComposable = function (id, spec) { COMP[id] = spec; };        // (city/westernwear.js brings its own)

  // ---- apply a composite recipe to a rig (idempotent) ----------------------
  // (a composite adds no meshes any more; the bin stays so a rig dressed by an
  // older build, or a caller that still clears it, is handled)
  function clearComposite(ch) {
    const bin = ch._compMeshes;
    if (bin) for (let i = 0; i < bin.length; i++) {
      const m = bin[i];
      if (m && m.parent) m.parent.remove(m);
    }
    ch._compMeshes = [];
  }
  CBZ.cityClearComposite = clearComposite;
  function cityApplyComposite(ch, comp) {
    if (!ch || !ch.skinSlots || !comp) return false;
    const items = comp.items || [];
    const shirt = comp.shirt != null ? comp.shirt : 0xf2f2f2;
    const legs0 = comp.legs != null ? comp.legs : 0x39414f;
    // a fully-painted special (tuxedo/suit/dress…) short-circuits the whole stack
    let painted = null, paintRec = null, paintedHex = null;
    for (let i = 0; i < items.length; i++) {
      const sp = COMP[items[i]];
      if (!sp || !sp.painted) continue;
      painted = sp.painted; paintRec = sp.paintRec || null;
      paintedHex = (paintRec && paintRec.colors && paintRec.colors.torso != null)
        ? paintRec.colors.torso : (sp.color != null ? sp.color : null);
    }
    clearComposite(ch);
    if (painted) {                                   // e.g. tuxedo → the painted look
      const rec = paintRec ? Object.assign({ id: painted }, paintRec) : { id: painted };
      const pp = applyClothes(ch, rec); ch._compRec = rec;
      // ONE SOURCE: ask the atlas what it painted (a suit's static colour field
      // is the catalog navy, not the style's own body).
      const derived = cityPaintedBodyHex(rec, ch);
      if (derived != null) paintedHex = derived;
      // when the wardrobe DRESSES the collar band, do not tint it (a colour on
      // a textured Lambert multiplies the map)
      if (pp && pp.collar) return true;
      // otherwise the band wears the garment's own cloth colour, never the
      // last look's (a white tee's band left round a black hoodie's neck)
      if (paintedHex != null && (!CBZ.CONFIG || CBZ.CONFIG.CITY_YOKE_GARMENT !== false)) {
        const yoke = ch.skinSlots.collar;
        if (CBZ.cityPaintSlot) CBZ.cityPaintSlot(yoke, paintedHex);
        else if (yoke) for (const m of yoke) if (m) CBZ.paintMesh(m, paintedHex);
      }
      return true;
    }
    // THE RECIPE: flat base first (shoes, hands, anything the atlas does not
    // cover), then the recipe as ONE painted garment (PAINT.comp).
    const r = compRecipe(items, shirt, legs0);
    applyClothes(ch, null);
    if (CBZ.cityRecolorRig) CBZ.cityRecolorRig(ch, { torso: r.shirt, arms: r.shirt, legs: r.legs, collar: r.shirt, shoes: 0x2b2b2b }, null);
    else {
      const s = ch.skinSlots, setHex = (list, hex) => { if (list) for (const m of list) if (m) CBZ.paintMesh(m, hex); };
      setHex(s.torso, r.shirt); setHex(s.arms, r.shirt); setHex(s.armsLower, r.shirt); setHex(s.legs, r.legs); setHex(s.legsLower, r.legs); setHex(s.collar, r.shirt);
    }
    ch._compRec = { id: "comp", colors: r }; applyClothes(ch, ch._compRec);
    ch._compRecipe = items.slice();
    return true;
  }

  CBZ.cityApplyComposite = cityApplyComposite;
})();

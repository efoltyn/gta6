/* ============================================================
   city/tower_lobby.js — the residents' lift lobby on the Spire's car deck.

   The flagship tower (The Apex Penthouse, 52 storeys) has a drive-in car
   deck and hangar for a ground floor, and its one lift stood on that deck as
   a lone steel box against the side wall: no lobby, no desk, nobody on the
   door, nowhere to collect the post, 50 m of concrete between you and it.
   Nobody builds a 52-storey residential tower without a lobby.

   So the lift gets one, built round its ground landing the moment the lift
   itself is built (city/elevators.js calls CBZ.cityTowerLobby): a room of
   about 7 x 10 m between the lift's wall and the drive aisle, glazed to the
   deck with a door, a solid back wall with the residents' mailboxes on it,
   a stone floor and a lowered ceiling with downlights, the concierge desk
   by the glass with the concierge's chair, a sofa and two armchairs to wait
   in, two planters, and a striped walkway across the deck from the drive-in
   bay to the lobby door. It keeps off the hangar bay (|x| < 6.6 m on that
   deck) and leaves the lift's own boarding apron clear.

   Drawn through the lift's own box() so it is merged with the lift (one
   draw per material), colliders on the walls, the desk and the seats.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;

  // stop0: the lift's ground stop (pt(lat, dep) -> world, fwd, half, door)
  // kit: { box(x,y,z,w,h,d,hex,o) group-local, solid(y0,y1,minX,maxX,minZ,maxZ,ref) world }
  CBZ.cityTowerLobby = function (lot, stop0, kit) {
    const b = lot && lot.building;
    if (!b || !stop0 || !stop0.pt || !kit) return null;
    const ox = b.ox, oz = b.oz;
    const wt = b.wt != null ? b.wt : 0.4;
    const fy = (Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    const fh = b.FH || 3.2;
    // the lift frame: lat across its door, dep from its back wall into the deck
    const L = function (lat, dep) { const p = stop0.pt(lat, dep); return { x: p.x - ox, z: p.z - oz }; };
    const o0 = L(0, 0), oL = L(1, 0), oD = L(0, 1);
    const tx = oL.x - o0.x, tz = oL.z - o0.z;       // +lat (unit, axis-aligned)
    const nx = oD.x - o0.x, nz = oD.z - o0.z;       // +dep (into the deck)
    const latX = Math.abs(tx) > 0.5;
    // which way along the wall is the street front (the door face)?
    const ld = b.localDoor || { x: 0, z: b.d / 2 };
    const sgn = ((ld.x - o0.x) * tx + (ld.z - o0.z) * tz) >= 0 ? 1 : -1;
    // the shell face in that direction, measured from the lift's centreline
    const shX0 = -b.w / 2 + wt, shX1 = b.w / 2 - wt, shZ0 = -b.d / 2 + wt, shZ1 = b.d / 2 - wt;
    const edge = function (dirx, dirz, p) {
      if (dirx > 0.5) return shX1 - p.x; if (dirx < -0.5) return p.x - shX0;
      if (dirz > 0.5) return shZ1 - p.z; return p.z - shZ0;
    };
    const toFront = edge(tx * sgn, tz * sgn, o0);
    // the room: lat from the back wall (behind the lift) to the street front
    const LB = -sgn * 4.4;                           // the solid back wall
    const LF = sgn * Math.min(toFront, 7.0);         // the street front (the facade, or a glass return)
    const frontIsShell = toFront <= 7.05;
    // depth: stop short of the hangar bay. Bay half-width 6.6 m from the centre.
    const bayHalf = 6.6;
    const depToCentre = Math.abs((0 - o0.x) * nx + (0 - o0.z) * nz);
    const DD = Math.max(5.2, Math.min(7.4, depToCentre - bayHalf));
    const latLo = Math.min(LB, LF), latHi = Math.max(LB, LF);
    // a box in the lift frame: centre (lat, dep), bottom yb, sizes along lat / dep
    const kb = function (lat, dep, yb, sl, hh, sd, hex, o) {
      const p = L(lat, dep);
      const w = latX ? sl : sd, d = latX ? sd : sl;
      const m = kit.box(p.x, fy + yb + hh / 2, p.z, w, hh, d, hex, o && o.mat ? null : (o || null));
      if (o && o.mat && m) {
        m.material = o.mat;
        if (o.mat.transparent) m.receiveShadow = false;
      }
      if (o && o.solid) kit.solid(fy + yb, fy + yb + hh, ox + p.x - w / 2, ox + p.x + w / 2, oz + p.z - d / 2, oz + p.z + d / 2, m);
      if (o && o.los && kit.los) kit.los(m);
      return m;
    };
    // the office kit's host-box contract, for its glass partition (x,y,z centre, local)
    const hostBox = function (x, y, z, w, h, d, hex, o) {
      const m = kit.box(x, y, z, w, h, d, hex, null);
      if (o && o.mat && m) {
        m.material = o.mat;
        if (o.mat.transparent) m.receiveShadow = false;
      }
      if (o && o.solid) {
        const c = kit.solid(o.y0 != null ? o.y0 : y - h / 2, o.y1 != null ? o.y1 : y + h / 2,
          ox + x - w / 2, ox + x + w / 2, oz + z - d / 2, oz + z + d / 2, m);
        if (c && o.noStep) c.noStep = true;
      }
      return m;
    };
    // the deck slab's underside is the lobby's ceiling (the lift's door frame
    // rises into it, so there is no lowered ceiling to cut round it)
    const CEIL = Math.max(2.5, (fh - 0.2) - fy);
    const BULK_H = 0.26;
    const GLASS_H = CEIL - BULK_H;
    // Calibrated linear-space palette matching the Spire's dark steel, walnut & honed limestone
    const STONE = 0x8d887f, STONE2 = 0x6f6a61, WALL = 0x9b968c;
    const FRAME = 0x2c323a, DARK = 0x1e2228, BRASS = 0xa07e3c, WOOD = 0x4c3626;

    // ---- floor and ceiling -----------------------------------------------
    const lmid = (latLo + latHi) / 2, lspan = latHi - latLo;
    // (its top 4 mm under the lift car's own floor, which stands on it: level, the
    // two fought in the open doors)
    kb(lmid, DD / 2, 0.0, lspan, 0.016, DD, STONE);
    // a darker honed stone border at the glass line and a runner from the door to the lift
    kb(lmid, DD - 0.16, 0.016, lspan, 0.006, 0.32, STONE2);
    kb(0, (DD + 2.0) / 2, 0.016, 1.8, 0.006, Math.max(0.5, DD - 2.3), STONE2);
    // dark architectural soffit bulkhead meeting the glass head track cleanly (zero overlap)
    kb(lmid, DD, GLASS_H, lspan + 0.08, BULK_H, 0.14, FRAME);
    if (!frontIsShell) kb(LF, DD / 2, GLASS_H, 0.14, BULK_H, DD + 0.08, FRAME);
    for (let a = 0; a < 3; a++) for (let e = 0; e < 2; e++) {
      const la = latLo + lspan * (a + 0.5) / 3, de = DD * (e + 0.5) / 2;
      if (Math.abs(la) < 1.6 && de < 3.0) continue;     // not inside the lift's boarding apron
      kb(la, de, CEIL - 0.006, 0.2, 0.006, 0.2, 0xf5e2b8, { emissive: 0xf5e2b8, ei: 0.7 });
    }

    // ---- the walls ----------------------------------------------------------
    // the back wall: solid (blocks LOS + walk), full height, honed stone dado
    kb(LB, DD / 2, 0, 0.2, CEIL, DD, WALL, { solid: true, los: true });
    kb(LB + sgn * 0.11, DD / 2, 0, 0.02, 1.1, DD - 0.1, STONE2);
    // the glazed wall to the deck at depth DD, doorway centred cleanly on the elevator axis
    const doorLat = 0;
    const glassAt = L(0, DD);
    const runAxis = latX ? "x" : "z";
    const a0 = L(latLo, DD), a1 = L(latHi, DD), dc = L(doorLat, DD);
    if (CBZ.officeKit && CBZ.officeKit.glassPartition) {
      CBZ.officeKit.glassPartition(hostBox, runAxis, latX ? glassAt.z : glassAt.x,
        latX ? a0.x : a0.z, latX ? a1.x : a1.z, fy, GLASS_H, [{ c: latX ? dc.x : dc.z, w: 1.8 }], { frame: FRAME, building: b });
    }
    // the return to the street front when the room stops short of the facade
    if (!frontIsShell && CBZ.officeKit && CBZ.officeKit.glassPartition) {
      const r0 = L(LF, 0), r1 = L(LF, DD);
      CBZ.officeKit.glassPartition(hostBox, latX ? "z" : "x", latX ? r0.x : r0.z, latX ? r0.z : r0.x, latX ? r1.z : r1.x, fy, GLASS_H, null, { frame: FRAME, building: b });
    }

    // ---- the mailboxes on the back wall: a 5 x 5 bank of brushed steel doors -
    { const cols = 5, rows = 5, cw = 0.32, rh = 0.24, sd = sgn, mc = 1.40;
      kb(LB + sd * 0.16, mc, 0.75, 0.12, rows * rh + 0.08, cols * cw + 0.08, 0x4a5058);
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        const de = mc - (cols * cw) / 2 + cw * (c + 0.5);
        kb(LB + sd * 0.225, de, 0.79 + r * rh, 0.012, rh - 0.03, cw - 0.03, 0x7d848c);
        kb(LB + sd * 0.235, de + cw * 0.3, 0.79 + r * rh + rh * 0.45, 0.01, 0.03, 0.03, DARK);
      } }

    // ---- the concierge desk, set cleanly to the street-front side of the aisle
    { const dl = LF - sgn * 1.95, dd = DD - 2.65;
      // walnut desk with honed stone top and brass vertical inlays
      kb(dl, dd, 0, 0.62, 0.1, 2.0, DARK);                                         // kick
      kb(dl, dd, 0.1, 0.7, 0.92, 2.2, WOOD, { solid: true });                      // body
      kb(dl - sgn * 0.36, dd, 0.15, 0.012, 0.8, 2.1, 0x3b281b);                    // recessed panel face
      for (let i = -1; i <= 1; i += 2) kb(dl - sgn * 0.37, dd + i * 0.55, 0.15, 0.014, 0.8, 0.014, BRASS);
      kb(dl, dd, 1.02, 0.78, 0.04, 2.3, STONE);                                    // stone top → 1.06
      kb(dl + sgn * 0.42, dd, 0.72, 0.48, 0.03, 2.1, 0x7c8086);                    // staff worktop behind
      // monitor and desk phone on the worktop
      kb(dl + sgn * 0.5, dd - 0.45, 0.75, 0.06, 0.1, 0.05, DARK);
      kb(dl + sgn * 0.5, dd - 0.45, 0.85, 0.03, 0.34, 0.54, DARK);
      kb(dl + sgn * 0.48, dd - 0.45, 0.87, 0.004, 0.3, 0.5, 0x7e96b0, { emissive: 0x7e96b0, ei: 0.35 });
      kb(dl + sgn * 0.45, dd + 0.45, 0.75, 0.18, 0.05, 0.2, 0x262a30);
      // concierge's task chair behind the desk, well clear of the return glass wall
      const cp = L(dl + sgn * 0.92, dd);
      if (CBZ.furnish && CBZ.furnish.taskChair) {
        try { CBZ.furnish.taskChair(cp.x, fy, cp.z, Math.atan2(-tx * sgn, -tz * sgn), { box: hostBox, ox: ox, oz: oz, oy: 0, tone: "exec" }); } catch (e) {}
      }
    }

    // ---- waiting lounge: sofa against back wall, coffee table, two armchairs, corner trees
    if (CBZ.furnish && CBZ.furnish.sofa) {
      const F = CBZ.furnish, fo = { box: hostBox, ox: ox, oz: oz, tone: "exec" };
      const sl = LB + sgn * 0.60, sdp = DD >= 6.0 ? DD - 2.45 : DD - 1.95;
      const sp = L(sl, sdp);
      try { F.sofa(sp.x, fy, sp.z, Math.atan2(tx * sgn, tz * sgn), Object.assign({ len: 2.0 }, fo)); } catch (e) {}
      const ct = L(sl + sgn * 1.35, sdp);
      try { if (F.coffee) F.coffee(ct.x, fy, ct.z, Math.atan2(tx * sgn, tz * sgn), Object.assign({ len: 1.0, deep: 0.55 }, fo)); } catch (e) {}
      for (const s of [-1, 1]) {
        const ad = sdp + s * 1.20;
        if (ad < 2.6 || ad > DD - 0.75) continue;
        const ap = L(sl + sgn * 1.35, ad);
        try { if (F.armchair) F.armchair(ap.x, fy, ap.z, Math.atan2(-nx * s, -nz * s), Object.assign({ len: 0.88 }, fo)); } catch (e) {}
      }
      for (const pl of [[LB + sgn * 0.85, DD - 0.85], [LF - sgn * 0.85, DD - 0.85]]) {
        const pp = L(pl[0], pl[1]);
        try { if (F.planter) F.planter(pp.x, fy, pp.z, 0, { box: hostBox, ox: ox, oz: oz, kind: "tree", s: 0.9, pot: 0x3a3d42 }); } catch (e) {}
      }
    }

    // ---- the walkway across the deck: straight from the hangar bay to the centred lobby door
    { const wl = doorLat, d0 = DD + 0.3, d1 = Math.min(depToCentre + 3, DD + 9);
      for (let d = d0; d < d1; d += 0.9) kb(wl, d, 0.0, 1.8, 0.006, 0.45, 0xb8962e);
    }
    return { latLo: latLo, latHi: latHi, depth: DD };
  };
})();

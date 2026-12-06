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
      if (o && o.mat && m) m.material = o.mat;
      if (o && o.solid) kit.solid(fy + yb, fy + yb + hh, ox + p.x - w / 2, ox + p.x + w / 2, oz + p.z - d / 2, oz + p.z + d / 2, m);
      return m;
    };
    // the office kit's host-box contract, for its glass partition (x,y,z centre, local)
    const hostBox = function (x, y, z, w, h, d, hex, o) {
      const m = kit.box(x, y, z, w, h, d, hex, null);
      if (o && o.mat && m) m.material = o.mat;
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
    const STONE = 0xd9d5cc, STONE2 = 0xc9c4b8, WALL = 0xe7e3da, DARK = 0x14181e, BRASS = 0xb99347, WOOD = 0x5d4330;

    // ---- floor and ceiling -----------------------------------------------
    const lmid = (latLo + latHi) / 2, lspan = latHi - latLo;
    kb(lmid, DD / 2, 0.0, lspan, 0.02, DD, STONE);
    // a border of darker stone at the glass line and a runner from the door to the lift
    kb(lmid, DD - 0.15, 0.02, lspan, 0.004, 0.3, STONE2);
    // a plaster bulkhead over the glass line, and downlights in the soffit
    kb(lmid, DD - 0.05, CEIL - 0.3, lspan, 0.3, 0.1, 0xf4f2ed);
    for (let a = 0; a < 3; a++) for (let e = 0; e < 2; e++) {
      const la = latLo + lspan * (a + 0.5) / 3, de = DD * (e + 0.5) / 2;
      if (Math.abs(la) < 1.6 && de < 3.0) continue;     // not inside the lift's boarding apron
      kb(la, de, CEIL - 0.006, 0.2, 0.006, 0.2, 0xfff1cd, { emissive: 0xfff1cd, ei: 0.9 });
    }

    // ---- the walls ----------------------------------------------------------
    // the back wall: solid, full height to the lowered ceiling, stone-clad to dado
    kb(LB, DD / 2, 0, 0.2, CEIL, DD, WALL, { solid: true });
    kb(LB + sgn * 0.11, DD / 2, 0, 0.02, 1.1, DD - 0.1, STONE2);
    // the glazed wall to the deck at depth DD, its door toward the street front
    const doorLat = LF - sgn * 1.6;
    const glassAt = L(0, DD);
    const runAxis = latX ? "x" : "z";
    const a0 = L(latLo, DD), a1 = L(latHi, DD), dc = L(doorLat, DD);
    if (CBZ.officeKit && CBZ.officeKit.glassPartition) {
      CBZ.officeKit.glassPartition(hostBox, runAxis, latX ? glassAt.z : glassAt.x,
        latX ? a0.x : a0.z, latX ? a1.x : a1.z, fy, CEIL, [{ c: latX ? dc.x : dc.z, w: 1.4 }]);
    }
    // the return to the street front when the room stops short of the facade
    if (!frontIsShell && CBZ.officeKit && CBZ.officeKit.glassPartition) {
      const r0 = L(LF, 0), r1 = L(LF, DD);
      CBZ.officeKit.glassPartition(hostBox, latX ? "z" : "x", latX ? r0.x : r0.z, latX ? r0.z : r0.x, latX ? r1.z : r1.x, fy, CEIL, null);
    }

    // ---- the mailboxes on the back wall: a 6 x 5 bank of little doors -------
    { const m0 = 0.5, cols = 6, rows = 5, cw = 0.32, rh = 0.24, sd = sgn;
      kb(LB + sd * 0.16, m0 + 0.95, 0.75, 0.12, rows * rh + 0.08, cols * cw + 0.08, 0x8a939c);
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        const de = m0 + 0.95 - (cols * cw) / 2 + cw * (c + 0.5);
        kb(LB + sd * 0.225, de, 0.79 + r * rh, 0.012, rh - 0.03, cw - 0.03, 0xb9bec4);
        kb(LB + sd * 0.235, de + cw * 0.3, 0.79 + r * rh + rh * 0.45, 0.01, 0.03, 0.03, DARK);
      } }

    // ---- the concierge desk, by the glass, facing the door and the lift ------
    { const dl = LF - sgn * 1.3, dd = DD - 2.1;
      // the desk: a stone-topped counter with a raised transaction ledge on the visitor side
      kb(dl, dd, 0, 0.62, 0.1, 2.2, DARK);                                         // kick
      kb(dl, dd, 0.1, 0.7, 0.92, 2.4, WOOD, { solid: true });                      // body
      kb(dl - sgn * 0.36, dd, 0.15, 0.012, 0.8, 2.3, 0x4a3524);                     // panel face
      for (let i = -1; i <= 1; i += 2) kb(dl - sgn * 0.37, dd + i * 0.6, 0.15, 0.014, 0.8, 0.01, BRASS);
      kb(dl, dd, 1.02, 0.78, 0.04, 2.5, STONE);                                     // top → 1.06
      kb(dl + sgn * 0.42, dd, 0.72, 0.5, 0.03, 2.3, 0xc9ccd2);                      // the staff worktop behind
      // a monitor and a phone on the worktop
      kb(dl + sgn * 0.5, dd - 0.5, 0.75, 0.06, 0.1, 0.05, DARK);
      kb(dl + sgn * 0.5, dd - 0.5, 0.85, 0.03, 0.34, 0.54, DARK);
      kb(dl + sgn * 0.48, dd - 0.5, 0.87, 0.004, 0.3, 0.5, 0x9fb0c4, { emissive: 0x9fb0c4, ei: 0.4 });
      kb(dl + sgn * 0.45, dd + 0.45, 0.75, 0.18, 0.05, 0.2, 0x2f3338);
      // the concierge's chair behind it, facing the door
      const cp = L(dl + sgn * 0.95, dd);
      if (CBZ.furnish && CBZ.furnish.taskChair) {
        try { CBZ.furnish.taskChair(cp.x, fy, cp.z, Math.atan2(-tx * sgn, -tz * sgn), { box: hostBox, ox: ox, oz: oz, oy: 0 }); } catch (e) {}
      }
    }

    // ---- somewhere to wait: a sofa against the back wall corner, two armchairs, a low table
    if (CBZ.furnish && CBZ.furnish.sofa) {
      const F = CBZ.furnish, fo = { box: hostBox, ox: ox, oz: oz, tone: "exec" };
      const sl = LB + sgn * 0.55, sdp = DD - 2.0;
      const sp = L(sl, sdp);
      try { F.sofa(sp.x, fy, sp.z, Math.atan2(tx * sgn, tz * sgn), Object.assign({ len: 2.2 }, fo)); } catch (e) {}
      const ct = L(sl + sgn * 1.35, sdp);
      try { if (F.coffee) F.coffee(ct.x, fy, ct.z, Math.atan2(tx * sgn, tz * sgn), Object.assign({ len: 1.0, deep: 0.55 }, fo)); } catch (e) {}
      for (const s of [-1, 1]) {
        const ap = L(sl + sgn * 1.35, sdp + s * 1.25);
        try { if (F.armchair) F.armchair(ap.x, fy, ap.z, Math.atan2(-nx * s, -nz * s), fo); } catch (e) {}
      }
      for (const pl of [[LB + sgn * 0.5, DD - 0.45], [LF - sgn * 0.5, DD - 0.5]]) {
        const pp = L(pl[0], pl[1]);
        try { if (F.planter) F.planter(pp.x, fy, pp.z, 0, { box: hostBox, ox: ox, oz: oz, kind: "tree", s: 1.1 }); } catch (e) {}
      }
    }

    // ---- the walkway across the deck: from the lobby door to the street bay
    { const wl = doorLat, d0 = DD + 0.3, d1 = Math.min(depToCentre + 3, DD + 9);
      for (let d = d0; d < d1; d += 0.9) kb(wl, d, 0.0, 1.6, 0.006, 0.45, 0xe8c23a);
    }
    return { latLo: latLo, latHi: latHi, depth: DD };
  };
})();

/* ============================================================
   city/firehouse.js — ENGINE CO. 7: ITS DOORS AND ITS ENGINES.

   The fire station stood on its street with a shop's front (one roll-up
   hole between two panes of shop glass) and nothing in its bays. A fire
   house is its apparatus floor: tall doors as wide as an engine, the
   engines standing behind them nose out, ready.

     CBZ.firehouseFront(E, FO, f, bays, o)
         the hardware of the engine doors city/buildings.js cut in the shell
         (apparatusBays): each door raised, its sections lying up under the
         ceiling on their tracks, the jamb guides and the radius at the head,
         a steel lintel, guard bollards, a lamp over each door and the bay
         lines carried out across the apron. Merged into the shell's trim.
     the engines
         a real fire engine (city/emergencykit.js, through traffic.js's
         CBZ.cityEmergencyPark: enterable and stealable like any car) parked
         in each bay, nose to its door. One that is taken, wrecked or sent
         out is replaced when nobody is looking.
     CBZ.cityFirehouseBays()
         where the bays and their engines are (probes, the call-out below).

   A call to a fire downtown takes the station's engine (city/traffic.js
   spawnEmergency): it leaves from the street in front of the station.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const YEL = 0xe0b83a, STEEL = 0x6f757b, DARK = 0x2a2d31, RED = 0xb3281e, WHITE = 0xe8e6e0, RUBBER = 0x16171a, GLASS = 0x2e3c48;

  /* ---- THE DOORS --------------------------------------------------------
     f is the door face (city/facade_openings.js: t along it, o out of the
     wall's outer plane, o < 0 inside); bays [{t0, t1, h}]; o.WT the wall,
     o.reach the setback to the footway. */
  CBZ.firehouseFront = function (E, FO, f, bays, o) {
    if (!E || !FO || !f || !bays) return;
    const WT = o.WT || 0.4, reach = Math.max(0.6, o.reach || 3);
    const box = function (t0, t1, y0, y1, o0, o1, col) { FO.box(E, f, Math.min(t0, t1), Math.max(t0, t1), y0, y1, Math.min(o0, o1), Math.max(o0, o1), col); };
    for (const b of bays) {
      const t0 = b.t0, t1 = b.t1, h = b.h, W = t1 - t0;
      const iw = -WT;                                   // the wall's inner plane
      // the steel lintel over the opening, proud of the wall
      box(t0 - 0.18, t1 + 0.18, h, h + 0.32, 0, 0.07, DARK);
      box(t0 - 0.18, t1 + 0.18, h + 0.32, h + 0.36, 0, 0.1, STEEL);
      // jamb guards: a steel angle up each jamb's outer arris, painted
      for (const e of [t0, t1]) {
        const s = e === t0 ? -1 : 1;
        box(e + s * 0.0, e + s * 0.1, 0.13, 1.4, 0, 0.1, YEL);
        box(e - s * 0.0, e - s * 0.02, 0.13, h, -WT, 0, STEEL);
      }
      // THE DOOR, RAISED: the guides up each jamb inside the wall, the radius
      // at the head, the horizontal tracks back under the ceiling, and the
      // sections lying on them (bottom section forward, at the head, the one
      // you see from the street, with its rubber seal and its lift handle)
      // the tracks' line: just over the head, under the bay's ceiling (the
      // fit-out hangs it 0.2 under the slab above, ~h + 0.2 on a 4.6 m storey)
      const H2 = h + 0.12;
      const deep = Math.min(h + 0.3, 4.6);              // a door's height of track
      for (const e of [t0 - 0.08, t1 + 0.08]) {
        box(e - 0.05, e + 0.05, 0.13, h - 0.25, iw - 0.1, iw, STEEL);                 // the vertical guide
        // the radius: three short pieces turning the guide from up to back
        box(e - 0.05, e + 0.05, h - 0.25, h - 0.05, iw - 0.14, iw - 0.02, STEEL);
        box(e - 0.05, e + 0.05, h - 0.12, h + 0.02, iw - 0.26, iw - 0.1, STEEL);
        box(e - 0.05, e + 0.05, h, H2 + 0.05, iw - 0.42, iw - 0.22, STEEL);
        box(e - 0.05, e + 0.05, H2 - 0.03, H2 + 0.05, iw - 0.4 - deep, iw - 0.4, STEEL);  // the horizontal track
        box(e - 0.03, e + 0.03, H2 + 0.05, H2 + 0.3, iw - 0.4 - deep + 0.1, iw - 0.4 - deep + 0.2, STEEL);   // its hanger to the slab
      }
      const nSec = 5, sec = deep / nSec;
      for (let i = 0; i < nSec; i++) {
        const oa = iw - 0.4 - i * sec, ob = oa - sec + 0.02;
        box(t0 - 0.02, t1 + 0.02, H2 - 0.1, H2 - 0.04, ob, oa, i === 3 ? WHITE : RED);
        // the glazed section: a row of windows, seen from below as dark glass
        if (i === 3) for (let k = 0; k < 4; k++) {
          const a = t0 + 0.25 + k * (W - 0.5) / 4, c = a + (W - 0.5) / 4 - 0.15;
          box(a, c, H2 - 0.105, H2 - 0.1, ob + 0.1, oa - 0.1, GLASS);
        }
        box(t0 - 0.02, t1 + 0.02, H2 - 0.11, H2 - 0.1, oa - 0.03, oa, DARK);         // the joint between sections
      }
      box(t0 + 0.02, t1 - 0.02, H2 - 0.14, H2 - 0.1, iw - 0.42, iw - 0.36, RUBBER); // the bottom seal, at the head
      box(t0 + W / 2 - 0.25, t0 + W / 2 + 0.25, H2 - 0.17, H2 - 0.14, iw - 0.5, iw - 0.44, DARK);   // the lift handle
      // a lamp over the door
      if (E.lamp) {
        const L = FO.at(f, (t0 + t1) / 2, h + 0.62, 0.16, 0.5, 0.12, 0.12);
        E.lamp(L[0], L[1], L[2], L[3], L[4], L[5], 0xfff3d6);
        box((t0 + t1) / 2 - 0.04, (t0 + t1) / 2 + 0.04, h + 0.62, h + 0.72, 0, 0.18, DARK);
      }
      // guard bollards on the apron either side of the door: steel posts,
      // painted, a cap on each
      for (const e of [t0 - 0.35, t1 + 0.35]) {
        box(e - 0.085, e + 0.085, 0.12, 1.1, 0.55, 0.72, YEL);
        box(e - 0.1, e + 0.1, 1.1, 1.16, 0.53, 0.74, DARK);
      }
      // the bay's lines carried out across the apron to the footway
      for (const e of [t0 + 0.08, t1 - 0.08]) box(e - 0.06, e + 0.06, 0.145, 0.155, 0.02, reach - 0.15, YEL);
      // and a red keep-clear bar at the apron's outer edge
      box(t0 + 0.2, t1 - 0.2, 0.145, 0.155, reach - 0.75, reach - 0.25, RED);
    }
  };

  /* ---- THE ENGINES ------------------------------------------------------ */
  const S = { arena: null, lot: null, bays: null, units: [], t: 0, built: 0 };
  function findStation(A) {
    const lots = (A && A.lots) || [];
    for (const l of lots) {
      const b = l && l.building;
      if (l && l.kind === "firestation" && b && b.apparatus && b.group && b.localDoor && !l.demolished) return l;
    }
    return null;
  }
  // a bay's engine stand, in the world: the door's centre line, the nose 1.2 m
  // in from the door (city/downtown_rooms.js stands its chocks to this)
  function baysOf(l) {
    const b = l.building, D = b.localDoor, wt = b.wt != null ? b.wt : 0.4;
    const horiz = D.nz !== 0, tx = horiz ? 1 : 0, tz = horiz ? 0 : 1;
    const ec = wt + 5.7, out = { x: -D.nx, z: -D.nz };
    return b.apparatus.bays.map(function (ab) {
      const lx = D.x + D.nx * ec + tx * ab.t, lz = D.z + D.nz * ec + tz * ab.t;
      // and the near lane of the street in front of the door, where a
      // call-out leaves from: across the apron (the setback), the 2 m
      // footway and 1.9 m into the carriageway
      const reach = Math.max(0, ((horiz ? l.d : l.w) - (horiz ? b.d : b.w)) / 2);
      const k = reach + 2 + 1.9;
      return { x: b.ox + lx, z: b.oz + lz, heading: Math.atan2(out.x, out.z), t: ab.t,
        doorX: b.ox + D.x + tx * ab.t + out.x * k, doorZ: b.oz + D.z + tz * ab.t + out.z * k, out: out };
    });
  }
  function unseen(x, z) { return CBZ.leave && CBZ.leave.unseen ? CBZ.leave.unseen({ x: x, y: 2, z: z }) : true; }
  if (CBZ.onUpdate) CBZ.onUpdate(36.85, function (dt) {
    const g = CBZ.game;
    if (!g || g.mode !== "city" || g.state !== "playing" || !CBZ.cityEmergencyPark) return;
    S.t -= dt;
    if (S.t > 0) return;
    S.t = 1.2;
    const A = CBZ.city && CBZ.city.arena;
    if (!A) return;
    if (S.arena !== A) { S.arena = A; S.lot = null; S.bays = null; S.units = []; S.built = 0; }
    if (!S.lot) { S.lot = findStation(A); if (!S.lot) return; S.bays = baysOf(S.lot); }
    const P = CBZ.player && CBZ.player.pos;
    const parked = CBZ.cityEmergencyParked ? CBZ.cityEmergencyParked() : [];
    for (let i = 0; i < S.bays.length; i++) {
      const B = S.bays[i], u = S.units[i];
      // sent out, taken, wrecked or cleared with the traffic: the bay is empty
      if (u && parked.indexOf(u) < 0) S.units[i] = null;
      if (S.units[i]) continue;
      // never in front of you: past 60 m, or out of sight
      const far = !P || Math.hypot(P.x - B.x, P.z - B.z) > 60;
      if (!far && !unseen(B.x, B.z)) continue;
      let blocked = false;
      for (const c of CBZ.cityCars || []) if (c && c.pos && Math.hypot(c.pos.x - B.x, c.pos.z - B.z) < 4.6) { blocked = true; break; }
      if (blocked) continue;
      const e = CBZ.cityEmergencyPark("firetruck", B.x, B.z, B.heading);
      if (!e) continue;
      e._firehouse = S.lot; e._firehouseBay = i;
      S.units[i] = e; S.built++;
    }
  });
  CBZ.cityFirehouseBays = function () {
    if (!S.lot || !S.bays) return null;
    return { name: S.lot.building.name, bays: S.bays.map(function (B, i) {
      const u = S.units[i];
      return { x: +B.x.toFixed(2), z: +B.z.toFixed(2), heading: +B.heading.toFixed(3), doorX: +B.doorX.toFixed(2), doorZ: +B.doorZ.toFixed(2),
        engine: u ? { x: +u.pos.x.toFixed(2), z: +u.pos.z.toFixed(2), heading: +(u.heading || 0).toFixed(3), kind: u.kind, player: !!u.player } : null };
    }), parkedTotal: S.built };
  };
  // the call-out (city/traffic.js): where in front of the station a unit leaves from
  CBZ.cityFirehouseExit = function (u) {
    if (!u || !u._firehouse || !S.bays) return null;
    const B = S.bays[u._firehouseBay | 0];
    return B ? { x: B.doorX, z: B.doorZ, heading: B.heading } : null;
  };
})();

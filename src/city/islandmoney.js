/* ============================================================
   city/islandmoney.js — THE ISLANDS' MONEY: banks, vaults everywhere,
   loans, and the loan shark.

   OWNER (2026-10-22): "Banks, which are like a loan shark at a better rate.
   And also they are where the vaults are. There's vaults everywhere. Every
   place should have some sort of vault, but banks have the big vaults with
   tons of fucking money in them." And the loan shark is a place you walk
   into.

   Nothing here is a second bank. Every piece is Gang City's, standing in an
   island building through world/island_venue.js:
     • THE BANK (b.use "bank"; the downtown tower is the Island Bank HQ): the
       ground floor cleared and built as a bank is (THE PLAN, below): the
       public hall in front, the teller line across it (glass over the
       counter, a teller behind every window with a real drawer, city/bank.js
       cityBankDrawerDeclare, the staff door at its end), the staff side
       behind it, a solid secure wall, and behind that the back office, the
       cash room and the strongroom (city/bank.js cityVaultRoom: "reserve" at
       the HQ, "count" at a branch), its door across the building into the
       cash room, never at the street. The manager's glass office with the
       loan desk (city/bank.js's lending panel and loan engine), an ATM in the
       street wall with its own cassette, armed guards (one in the cash room,
       one on the hall). Robbing it is the strongroom's own two ways in: a
       charge on the door, or the man with its key (the manager, the vault
       guard) walked to it at gunpoint (city/keepers.js, along the vault's
       route through the staff doors).
     • A VAULT IN EVERY PLACE (islandVenue.on("*")): after a building's own
       fit-out, it gets the safe that kind of place has (city/bank.js
       citySafe): a cash box in a house's bedroom, a wall safe in a villa,
       a floor safe in a shop's back corner, an office safe at the pawn shop,
       the jeweller, the dealer, the town hall, the evidence safe at the
       police station. A trade with no fit-out of its own gets a till on a
       counter. Other venues can ask for theirs exactly where they want it:
         CBZ.islandVenue.safe(b, { k, lx, lz, ly, yaw, grade, of, name })
         CBZ.islandVenue.till(b, { k, lx, lz, ly, of, name })
       and the automatic pass then leaves that building alone.
     • THE LOAN SHARK (b.use "loans"): a cheque casher's counter behind
       glass, and in the back office the man himself with his muscle and his
       strongbox. He lends with no questions at twenty a week, three days to
       pay (CBZ.loanShark). Miss it and his collectors find you, through the
       ONE demand ladder (CBZ.brain.demand, mood "debt"): they ask, they warn,
       they beat it out of you and take what you carry; behind again, they
       want the keys: your car (driven off in front of you), then your flat
       (the lock changed, the wardrobe emptied). Kill him and the
       debt dies with him. The bank (city/bank.js creditRefusal) will not
       lend to a man who is behind with him.
     • THE PEOPLE are Gang City's (city/peds.js, on the islands through
       world/island_people.js): tellers, managers, guards, the shark and his
       muscle posted with CBZ.islandVenue.staff (hands up under a gun, the
       building's hours, home at closing); guards step up through the city's
       demand ladder ("security") and fight with the city's ped combat once it
       is a robbery; the collectors are stood with CBZ.islandPeople.spawnAt
       and run the city ladder's "rob" kind with the tab as their take.

   Everything a fit-out builds is under the building's group and leaves with
   its island (the fit-out's dispose).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  function econOn() { return CBZ.economyMode ? CBZ.economyMode(g && g.mode) : false; }
  function isles() { return !!(g && g.mode === "archipelago"); }
  function fmt$(n) { n = Math.round(n || 0); return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function note(t, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s || 2); }
  function say(p, text) { if (p && text && CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(p, text, { force: true }); } catch (e) {} } }
  function h01(b, salt) { return CBZ.hash01 ? CBZ.hash01(b.ox || b.x || 0, b.oz || b.z || 0, salt) : 0.5; }
  function pace() { return CBZ.paceTime ? CBZ.paceTime() : ((CBZ.now || 0) / 150); }
  function P() { return CBZ.player; }
  function gunOut() { return !!(CBZ.cityHasGun && CBZ.cityHasGun()); }
  function aiming() { return gunOut() && !!(CBZ.isAimingWeapon && CBZ.isAimingWeapon()); }
  function addCol(rec) {
    if (CBZ.colliderAddMany) CBZ.colliderAddMany([rec]); else (CBZ.colliders || (CBZ.colliders = [])).push(rec);
  }

  /* ---- shared materials (one each for the session) ----------------------- */
  let GLASS = null;
  function glassMat() {
    if (GLASS) return GLASS;
    GLASS = new THREE.MeshLambertMaterial({ color: 0xbfd6e2, transparent: true, opacity: 0.22, depthWrite: false });
    GLASS._shared = true; GLASS.name = "island-money-glass";
    return GLASS;
  }
  const BOX = { g: null };
  function unitBox() { if (!BOX.g) { BOX.g = new THREE.BoxGeometry(1, 1, 1); BOX.g._shared = true; } return BOX.g; }
  // a pane of real glass in the building's own frame (w, d along its local x,
  // z): the pane sits in the building's group, its collider is turned with
  // the building (a quarter-turned bank had its panes' colliders across the
  // glass instead of along it)
  function pane(b, F, lx, ly, lz, w, h, d, solid) {
    if (CBZ.addBreakableGlass) {
      const recs = CBZ.addBreakableGlass(b.group, {
        x: lx, y: ly, z: lz, w: w, h: h, d: d, oy: b.gy || 0, yaw: F.yaw, localYaw: 0,
        worldPt: function (px, pz) { const p = F.toWorld(px, pz); return [p.x, p.z]; },
        solid: !!solid, view: true, maxBayW: 2.2, individual: true,
      });
      const ud = b.group.userData;
      const rooms = ud.rooms || (ud.rooms = []);
      for (const r of recs) if (r && r.mesh) {
        rooms.push(r.mesh);
        if (ud.roomsOn !== true) r.mesh.visible = false;
      }
      return (recs[0] && recs[0].mesh) || null;
    }
    const m = new THREE.Mesh(unitBox(), glassMat());
    m.scale.set(w, h, d); m.position.set(lx, ly, lz);
    m.castShadow = false; m.renderOrder = 2;
    b.group.add(m);
    const ud = b.group.userData;
    (ud.rooms || (ud.rooms = [])).push(m);
    if (ud.roomsOn !== true) m.visible = false;
    if (solid) {
      const a = F.toWorld(lx - w / 2, lz - d / 2), c = F.toWorld(lx + w / 2, lz + d / 2);
      addCol({ minX: Math.min(a.x, c.x), maxX: Math.max(a.x, c.x), minZ: Math.min(a.z, c.z), maxZ: Math.max(a.z, c.z),
        y0: b.gy + ly - h / 2, y1: b.gy + ly + h / 2 });
    }
    return m;
  }

  /* ---- free space: keep-outs and the furniture already standing ---------- */
  function rectHits(a, r) { return a.x0 < r.x1 && a.x1 > r.x0 && a.z0 < r.z1 && a.z1 > r.z0; }
  function furnCols(b, k) {
    const out = [], I = b.interior;
    if (I && I.furn) for (const r of I.furn) if (r.L === k && !r.cleared && r.cols) for (const c of r.cols) out.push(c);
    return out;
  }
  // is the local rect free on storey k (inside the walls, off the keep-outs,
  // clear of the furniture standing there)?
  function free(b, F, k, r) {
    const L = F.local;
    if (r.x0 < L.x0 + 0.02 || r.x1 > L.x1 - 0.02 || r.z0 < L.z0 + 0.02 || r.z1 > L.z1 - 0.02) return false;
    for (const q of F.keepOut) if (rectHits(r, q)) return false;
    const cols = furnCols(b, k);
    if (cols.length) {
      const a = F.toWorld(r.x0, r.z0), c = F.toWorld(r.x1, r.z1);
      const wr = { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
      for (const col of cols) if (rectHits(wr, { x0: col.minX, x1: col.maxX, z0: col.minZ, z1: col.maxZ })) return false;
    }
    for (const t of (b._moneyRects || [])) if (t.k === k && rectHits(r, t)) return false;
    // what a venue's dressing stood (world/island_fitkit.js dress claims it)
    for (const t of (b._claims || [])) if ((t.k | 0) === k && rectHits(r, t)) return false;
    // what the building's other fit-outs stood there (a counter, a rack, a
    // cell): its colliders on this storey that are not its walls
    const bc = b.colliders;
    if (bc && bc.length) {
      const a = F.toWorld(r.x0, r.z0), c = F.toWorld(r.x1, r.z1), B = F.bounds;
      const wr = { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
      for (const col of bc) {
        if (!col || col.minX == null) continue;
        if (col.y1 != null && col.y1 < F.y + 0.1) continue;
        if (col.y0 != null && col.y0 > F.y + 1.6) continue;
        if (col.minX < B.x0 - 0.02 || col.maxX > B.x1 + 0.02 || col.minZ < B.z0 - 0.02 || col.maxZ > B.z1 + 0.02) continue;   // a wall
        if (rectHits(wr, { x0: col.minX, x1: col.maxX, z0: col.minZ, z1: col.maxZ })) return false;
      }
    }
    return true;
  }
  function claim(b, k, r) { (b._moneyRects || (b._moneyRects = [])).push({ k: k, x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 }); }

  /* ======================================================================
     THE PEOPLE AT THEIR POSTS. The body is world/island_venue.js's
     CBZ.islandVenue.staff: a Gang City ped (world/island_people.js) held on
     his spot, who already throws his hands up under a gun, can be robbed and
     killed, keeps his building's hours and walks home at closing. This file
     only adds what a bank's and a shark's people DO beyond that:
       • a guard answers a drawn gun in his building through the city's
         demand ladder (CBZ.cityLadder, kind "security");
       • once it is a robbery (a hold-up, a blown door, a man shot) every
         armed man in the building fights: he leaves his post and the city's
         ped combat takes him (his gun, his aim, his cover).
     ====================================================================== */
  const POSTS = [];
  const VENUES = [];
  function unseen(x, y, z) {
    if (CBZ.leave && CBZ.leave.unseen) { try { return !!CBZ.leave.unseen({ x: x, y: y, z: z }); } catch (e) {} }
    return true;
  }
  function despawn(ped) {
    if (!ped) return;
    const PP = CBZ.islandPeople;
    if (PP && PP.despawn) { PP.despawn(ped); return; }
    if (CBZ.cityDespawnPed) CBZ.cityDespawnPed(ped);
  }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }
  // post(b, lx, lz, face, spec): face is building-local (0 = into the room,
  // PI = toward the street door); spec { venue, job, armed, name, exit
  // {lx, lz}: where he leaves from at closing (staff behind a counter go out
  // the back, not through it), vault: the strongroom he works at (city/
  // keepers.js "Open the vault" asks him), key: he carries its key }
  function post(b, lx, lz, face, spec) {
    const IV = CBZ.islandVenue;
    if (!IV || !IV.staff) return null;
    const rec = {
      venue: spec.venue || null, job: spec.job || "staff", name: spec.name || null,
      armed: !!spec.armed, ps: null, setFor: null, lostSeen: false, upSeen: false, cdT: 0,
      vault: spec.vault || null, key: !!spec.key,
    };
    rec.ps = IV.staff(b, lx, lz, face, { job: rec.job, armed: rec.armed, exit: spec.exit || null });
    if (!rec.ps) return null;
    claim(b, 0, { x0: lx - 0.3, x1: lx + 0.3, z0: lz - 0.3, z1: lz + 0.3 });
    POSTS.push(rec);
    if (rec.venue) rec.venue.staff.push(rec);
    return rec;
  }
  function body(rec) { return rec && rec.ps ? rec.ps.body() : null; }
  // hands up: the city's gunpoint path (peds.js markGunpoint) put them there
  function handsUp(p) { return !!(p && (p.surrender || p.gunpoint || p.state === "surrender" || (p.surrenderT || 0) > 0)); }
  // a man who fights leaves his post: the city's combat has him now
  function fightNow(p) {
    if (!p || p.dead) return;
    if (CBZ.cityLadder && p._ladder) { try { CBZ.cityLadder.cancel(p); } catch (e) {} }
    if (p.staffPost) { p._occupyPost = p._occupyPost || { x: p.staffPost.x, z: p.staffPost.z, face: p.staffPost.face }; p.staffPost = null; }
    const pa = PA();
    p.mem = pa; p.rage = pa; p.state = "fight"; p.alarmed = Math.max(p.alarmed || 0, 4);
    if (p.target && pa && pa.pos) p.target.set(pa.pos.x, 0, pa.pos.z);
  }
  function gunIn(V) { const p = P(); return !!(p && V && V.inside(p) && gunOut()); }
  CBZ.onUpdate(34.6, function (dt) {
    if (!isles() || !POSTS.length) return;
    dt = Math.min(0.1, dt || 0);
    for (let i = 0; i < POSTS.length; i++) {
      const rec = POSTS[i];
      const p = body(rec);
      if (!p) {
        // SHOT STAYS VACANT (island_people.js keeps him dead): the room knows
        if (rec.ps && rec.ps.lost && !rec.lostSeen) { rec.lostSeen = true; if (rec.venue) rec.venue.alarm("killed", rec); }
        continue;
      }
      if (rec.setFor !== p) {
        rec.setFor = p;
        if (rec.name) p.name = rec.name;
        if (rec.venue) p._venueStaff = rec.venue.kind;
        // the strongroom's people: every one of them knows which door it is
        // (a teller says who has the key); the manager and the vault guard
        // carry it (city/keys.js), so a gun on one of them walks him to the
        // door (city/keepers.js, along the vault's route)
        if (rec.vault && !rec.vault.open) {
          p._vaultStaff = rec.vault.id;
          if (rec.key && CBZ.cityKeys && CBZ.cityKeys.givePed) CBZ.cityKeys.givePed(p, rec.vault.id, "Vault Key, " + (rec.vault.name || "the bank"));
        }
        rec.upSeen = false;
      }
      // a hold-up at a window is a robbery: the building's alarm
      if (handsUp(p)) { if (!rec.upSeen) { rec.upSeen = true; if (rec.venue) rec.venue.alarm("holdup", rec); } }
      else rec.upSeen = false;
      // the guard: a drawn gun inside his building, he steps up
      rec.cdT = Math.max(0, rec.cdT - dt);
      if (rec.armed && !p._ladder && !p.rage && rec.cdT <= 0 && gunIn(rec.venue) && CBZ.cityLadder) {
        const V = rec.venue;
        const pl = P();
        if (pl && Math.hypot(pl.pos.x - p.pos.x, pl.pos.z - p.pos.z) < 14) {
          rec.cdT = 8;
          try {
            CBZ.cityLadder.begin(p, "security", {
              armed: true, inside: function () { return gunIn(V); },
              onAct: function (ped, r) { if (r && (r.act === "shoot" || r.act === "aim")) { V.alarm("guard"); return true; } return false; },
            });
          } catch (e) {}
        }
      }
    }
  });

  CBZ.islandStaff = { post: post, posts: function () { return POSTS.slice(); } };

  /* ---- A VENUE: whose staff these are, where its floor is, its alarm ------ */
  function venue(kind, b, F) {
    const V = {
      kind: kind, b: b, bounds: F.bounds, y: F.y, staff: [], alarmed: 0,
      inside: function (p) {
        const B = V.bounds;
        return !!p && p.pos.x >= B.x0 - 0.3 && p.pos.x <= B.x1 + 0.3 && p.pos.z >= B.z0 - 0.3 && p.pos.z <= B.z1 + 0.3 && Math.abs((p.pos.y || 0) - V.y) < 2.6;
      },
      // a robbery in progress: every armed man here takes it up, the street hears
      alarm: function (why, who) {
        const t = CBZ.now || 0;
        for (const r of V.staff) { const bb = body(r); if (r.armed && bb && !bb.rage) fightNow(bb); }
        if (t - V.alarmed < 8) return;
        V.alarmed = t;
        const c = F.toWorld(0, 0);
        if (CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(c.x, c.z, 1.2); } catch (e) {} }
        if (CBZ.cityCrime) { try { CBZ.cityCrime(why === "killed" ? 220 : 170, { instant: true, x: c.x, z: c.z, type: "armed-robbery" }); } catch (e) {} }
      },
    };
    VENUES.push(V);
    return V;
  }
  function dropVenue(V) {
    for (const r of V.staff) { const i = POSTS.indexOf(r); if (i >= 0) POSTS.splice(i, 1); }
    V.staff.length = 0;
    const i = VENUES.indexOf(V);
    if (i >= 0) VENUES.splice(i, 1);
  }
  // a clerk is one of ours (a record with .ps) or anybody's island_venue post
  function clerkBody(c) { return !c ? null : c.ps ? c.ps.body() : c.body ? c.body() : null; }
  function cowed(c) { const b = clerkBody(c); return !b || handsUp(b); }

  /* ======================================================================
     TILLS — a register on a counter, a real balance (CBZ.cityTill.declare)
     ====================================================================== */
  const TILLS = CBZ.islandTills = CBZ.islandTills || [];
  function tillBalance(t) {
    const now = pace();
    if (t._t == null) t._t = now;
    const dt = Math.max(0, now - t._t);
    // a register fills over a trading day
    if (dt > 0) { t._bal = Math.min(t.of, t._bal + t.of * dt); t._t = now; }
    return Math.floor(t._bal);
  }
  // draw: which way its drawer slides, in the plan ([0, 1] is +z: toward
  // whoever serves there); false when the counter has its register drawn already
  function makeTill(b, F, lx, ly, lz, of, name, clerk, draw) {
    const w = F.toWorld(lx, lz);
    const t = { x: w.x, z: w.z, y: b.gy + ly, of: Math.max(40, Math.round(of)), _bal: Math.round(of), _t: null, name: name || "register", clerk: clerk || null, b: b };
    if (draw !== false) {
      const lb = CBZ.islandVenue.lotFor(b).building.lbox, o = draw || [0, 1], side = !!o[0];
      const at = function (y, back, wide, h, deep, c) { lb(lx + o[0] * back, ly + y, lz + o[1] * back, side ? deep : wide, h, side ? wide : deep, c); };
      // the machine: a drawer in its base, a keypad, the figures turned to whoever pays
      at(0.055, 0, 0.42, 0.11, 0.34, 0x2a2d31);
      at(0.15, -0.03, 0.36, 0.08, 0.26, 0x3a3f46);
      at(0.20, 0.05, 0.28, 0.02, 0.10, 0x9aa0a6);
      at(0.25, -0.12, 0.26, 0.12, 0.05, 0x23262a);
      const q = F.toWorld(lx + o[0] * 0.171, lz + o[1] * 0.171);
      const e = F.toWorld(lx + o[0] * 1.171, lz + o[1] * 1.171);
      t.drawerPos = { x: q.x, y: t.y + 0.056, z: q.z, outX: e.x - q.x, outZ: e.z - q.z };
    }
    if (CBZ.cityTill && CBZ.cityTill.declare) {
      CBZ.cityTill.declare(t, { name: t.name, kind: "register", point: "register",
        amount: function () { return tillBalance(t); },
        drain: function (n) { tillBalance(t); t._bal = Math.max(0, t._bal - n); } });
    }
    TILLS.push(t);
    (b._tills || (b._tills = [])).push(t);
    return t;
  }
  function tillHolds(t) { return CBZ.cityTill && CBZ.cityTill.holds ? (CBZ.cityTill.holds(t, {}).amount || 0) : tillBalance(t); }
  function robTill(t) {
    const R = CBZ.cityRegisters, c = clerkBody(t.clerk), P = CBZ.player && CBZ.player.pos;
    const rec = R && R.forSource ? R.forSource(t, c ? c.pos.x : NaN, c ? c.pos.z : NaN) : null;
    const heard = function () {
      // witnessed or not, that is the world's call (cityCrime without instant)
      if (CBZ.cityCrime) { try { CBZ.cityCrime(c ? 120 : 45, { x: t.x, z: t.z, type: c ? "armed-robbery" : "theft" }); } catch (e) {} }
      if (t.clerk && t.clerk.venue) t.clerk.venue.alarm("till", t.clerk);
    };
    if (rec && rec.job) return;
    // over the counter from him it is his own hands at your gun; round the back, or with nobody there, yours
    if (rec && c && P && CBZ.cityHasGun && CBZ.cityHasGun() && (P.x - rec.x) * rec.outX + (P.z - rec.z) * rec.outZ < -0.1 && CBZ.cityKeeper && CBZ.cityKeeper.handOver && CBZ.cityKeeper.handOver(c, rec)) { heard(); return; }
    if (rec && R.grab) { rec.heard = heard; R.grab(rec); return; }
    const r = CBZ.cityTill && CBZ.cityTill.take ? CBZ.cityTill.take(t, { by: "player", rob: true }) : { taken: 0 };
    if (!(r.taken > 0)) return;
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(r.taken);
    if (CBZ.sfx) CBZ.sfx("coin");
    heard();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  /* ======================================================================
     SAFES — city/bank.js citySafe in every building with a use
     ====================================================================== */
  // what each kind of place keeps, and where: [grade, $ lo, $ hi, floor, name]
  const SAFE_OF = {
    house: ["box", 300, 1500, "top", "cash box"],
    villa: ["wall", 6000, 25000, "top", "wall safe"],
    apartments: ["floor", 1500, 5000, 0, "safe"],
    office: ["office", 4000, 15000, "mid", "office safe"],
    hotel: ["office", 6000, 15000, 0, "office safe"],
    motel: ["floor", 1500, 4000, 0, "safe"],
    police: ["office", 8000, 30000, 0, "evidence safe"],
    cityhall: ["office", 10000, 40000, 0, "office safe"],
    guns: ["floor", 3000, 9000, 0, "safe"],
    pawn: ["office", 6000, 18000, 0, "safe"],
    jewelry: ["office", 8000, 25000, 0, "safe"],
    cardealer: ["office", 8000, 20000, 0, "office safe"],
    usedcars: ["floor", 3000, 9000, 0, "safe"],
    recruit: ["wall", 300, 1200, 0, "wall safe"],
    fuel: ["floor", 1000, 3500, 0, "drop safe"],
    market: ["floor", 1500, 4500, 0, "drop safe"],
    warehouse: ["floor", 1000, 5000, 0, "safe"],
    works: ["floor", 1000, 5000, 0, "safe"],
    church: ["box", 100, 600, 0, "poor box"],
    mosque: ["box", 100, 600, 0, "donation box"],
    school: ["wall", 200, 900, 0, "wall safe"],
    civic: ["wall", 500, 2000, 0, "wall safe"],
  };
  const SAFE_DEFAULT = ["floor", 800, 3500, 0, "drop safe"];
  const GRADE_DIM = { box: [0.36, 0.16, 0.28], wall: [0.48, 0.48, 0.34], floor: [0.62, 0.8, 0.62], office: [0.84, 1.3, 0.74], strong: [1.3, 1.95, 1.0] };
  function storeyOf(b, which) {
    const n = Math.max(1, b.storeys | 0);
    if (which === "top") return n - 1;
    if (which === "mid") return Math.min(n - 1, 2);
    return Math.max(0, Math.min(n - 1, which | 0));
  }
  // the safe goes against the +x wall (the stairs run up -x), at the back first
  function safeSpot(b, F, k, grade, zMin) {
    const dim = GRADE_DIM[grade] || GRADE_DIM.floor;
    const w = dim[0], d = dim[2];
    const L = F.local;
    const tries = [];
    for (const zf of [0.85, 0.55, 0.3]) { const z = L.z0 + (L.z1 - L.z0) * zf; if (zMin == null || z >= zMin) tries.push({ side: "x1", z: z }); }
    for (const xf of [0.75, 0.5]) tries.push({ side: "z1", x: L.x0 + (L.x1 - L.x0) * xf });
    for (const t of tries) {
      let r, lx, lz, yaw;
      if (t.side === "x1") {
        lx = L.x1 - d / 2 - 0.04; lz = Math.min(L.z1 - w / 2 - 0.3, t.z);
        yaw = -Math.PI / 2;                        // its door faces -x, into the room
        r = { x0: lx - d / 2 - 0.6, x1: lx + d / 2, z0: lz - w / 2 - 0.1, z1: lz + w / 2 + 0.1 };
      } else {
        lz = L.z1 - d / 2 - 0.04; lx = t.x;
        yaw = Math.PI;                             // its door faces -z
        r = { x0: lx - w / 2 - 0.1, x1: lx + w / 2 + 0.1, z0: lz - d / 2 - 0.6, z1: lz + d / 2 };
      }
      if (free(b, F, k, r)) return { lx: lx, lz: lz, yaw: yaw, r: r };
    }
    return null;
  }
  function placeSafe(b, o) {
    const IV = CBZ.islandVenue;
    if (!CBZ.citySafe || !IV || !b || !b.group) return null;
    const grade = o.grade || "floor";
    const k = o.k != null ? o.k : 0;
    const F = IV.floor(b, k);
    let spot = null;
    if (o.lx != null && o.lz != null) spot = { lx: o.lx, lz: o.lz, yaw: o.yaw != null ? o.yaw : -Math.PI / 2, r: null };
    else spot = safeSpot(b, F, k, grade, o.zMin);
    if (!spot) return null;
    const ly = o.ly != null ? o.ly : (F.yLocal + (grade === "wall" ? 1.05 : 0));
    const sf = CBZ.citySafe({
      parent: b.group, lx: spot.lx, ly: ly, lz: spot.lz, yaw: spot.yaw,
      toWorld: F.toWorld, gy: b.gy, floorY: F.y, grade: grade, of: o.of || 2000, refillDays: o.refillDays || (grade === "box" ? 4 : 3),
      stones: o.stones || 0, name: o.name || "safe", venue: o.venue || b.use || null,
    });
    if (!sf) return null;
    if (spot.r) claim(b, k, spot.r);
    (b._safes || (b._safes = [])).push(sf);
    b._safeDone = true;
    return sf;
  }
  // an ordinary trade with nobody fitting it out: a counter and its register
  function placeTillCounter(b) {
    const IV = CBZ.islandVenue;
    const F = IV.floor(b, 0), L = F.local, fy = F.yLocal;
    const lb = IV.lotFor(b).building.lbox;
    for (const zo of [3.0, 3.8, 4.6]) {
      const cw = 0.6, cl = 1.8;
      const lx = L.x1 - cw / 2 - 0.5, lz = L.z0 + zo;
      const r = { x0: lx - cw / 2 - 0.9, x1: L.x1 - 0.05, z0: lz - cl / 2, z1: lz + cl / 2 };
      if (!free(b, F, 0, r)) continue;
      lb(lx, fy + 0.5, lz, cw, 1.0, cl, 0x6b5440, { solid: true });
      lb(lx, fy + 1.02, lz, cw + 0.06, 0.04, cl + 0.06, 0x3d3229);
      claim(b, 0, r);
      return makeTill(b, F, lx + 0.08, fy + 1.04, lz - 0.35, 120 + h01(b, "till") * 480, (b.name || "shop") + " register", null, [1, 0]);
    }
    return null;
  }
  const TRADE_USES = { bakery: 1, chemist: 1, hardware: 1, cafe: 1, grocer: 1, barber: 1, books: 1, diner: 1, deli: 1,
    florist: 1, butcher: 1, icecream: 1, laundry: 1, newsagent: 1, surfshop: 1, diveshop: 1, shop: 1, chandlery: 1 };

  /* ======================================================================
     THE BANK — the banking hall, the strongroom, the staff
     ====================================================================== */
  const BANK_NAMES = ["Island Savings", "Harbour Trust", "Coral Bank"];
  function vaultTill(of, days) {
    const t = { of: Math.round(of), _bal: Math.round(of), _t: null };
    const bal = function () {
      const now = pace();
      if (t._t == null) t._t = now;
      const dt = Math.max(0, now - t._t);
      if (dt > 0) { t._bal = Math.min(t.of, t._bal + t.of * dt / days); t._t = now; }
      return Math.floor(t._bal);
    };
    if (CBZ.cityTill && CBZ.cityTill.declare) {
      CBZ.cityTill.declare(t, { name: "vault", kind: "bank", point: "vault", amount: bal,
        drain: function (n) { bal(); t._bal = Math.max(0, t._bal - n); } });
    }
    return t;
  }
  // a window is open while its teller is behind it, not with his hands up,
  // and nobody is waving a gun at the bank
  function open(rec) {
    return function () {
      const bb = body(rec), V = rec.venue;
      if (V && CBZ.islandPeople && CBZ.islandPeople.isOpen && !CBZ.islandPeople.isOpen(V.b)) return false;   // banking hours
      return !!bb && !handsUp(bb) && !gunOut() && !(V && V.alarmed && (CBZ.now || 0) - V.alarmed < 60);
    };
  }
  // (the fit-outs are generators on the island build's slice clock,
  // world/disaster_arena.js CBZ.sliceLate: a stage of the room a step)
  function late() { return !!(CBZ.sliceLate && CBZ.sliceLate()); }
  /* ---- THE PLAN -----------------------------------------------------------
     A bank is built the way Gang City's branches are (city/bank.js
     CBZ.bankPlan: hall, teller line, staff side, secure wall, cash room,
     strongroom). bankPlan itself wants an 18 x 19 m shell with the stair core
     in a corner; an island bank is 16 x 12 with its stair strip down the
     whole -x side, and a tower's lift stands in the middle of its lobby, so
     the same rooms are laid out here, front to back (building-local: the
     street door on -z at x = 0, the stair on -x):

       the banking hall    the public's: the queue, the advisers' desks, the
                           manager's glass office in the front corner away
                           from the stair; the ATM outside on the street wall
       the teller line     a wall across the building, glazed over the
                           counter where the windows are, solid elsewhere,
                           the staff door at its far end (a tower's line is
                           cut round the lift shaft: a counter either side)
       the staff side      the tellers' strip behind the windows
       the secure wall     solid, floor to ceiling; its one door, the back
                           office's, at the stair end, behind the solid part
                           of the line
       the back office     the staff room behind it, its own windows
       the cash room       off the back office through a door on its side
                           wall, its window lined; the strongroom opens into it
       the strongroom      in the back corner away from the stair, its door
                           ACROSS the building (city/bank.js cityVaultRoom,
                           handed a door on the stair-side wall), never at
                           the street

     So from the street door, the windows and the hall you see the line and a
     wall; a robbery goes through the staff door, the strip, the back office
     and the cash room's door before it is looking at the vault. */
  const PT = 0.2;            // a partition: the line's wall, the secure wall
  const SDW = 1.0;           // a staff door's clear width
  const CASH_W = 3.0;        // the cash room, in front of the strongroom door
  const WIN = 1.9;           // a teller window
  // a tower lobby's lift shaft (its keep-out is the shaft and the apron round it)
  function coreOf(F) {
    for (const q of F.keepOut) if (q.why === "lift") {
      // HARNESS TRAP: the apron is 1.25 m round the shaft's outer face
      // (world/disaster_arena.js: the keep-out is the car's half-size + 1.4,
      // the shaft's wall 0.15 outside the car)
      const a = 1.25;
      return { x0: q.x0 + a, x1: q.x1 - a, z0: q.z0 + a, z1: q.z1 - a };
    }
    return null;
  }
  function planBank(b, F, R, hq) {
    const L = F.local, core = coreOf(F);
    const lw = b.lw || b.w, ld = b.ld || b.d;
    const wt = Math.max(0.1, lw / 2 - L.x1);
    const x0 = R.x0, x1 = R.x1, z0 = R.z0, z1 = R.z1;
    // the strongroom, by cityVaultRoom's own numbers for a room whose door is
    // on the stair-side wall: its depth rd runs along x from the far wall,
    // its width rw front to back, its place lat in z
    const hDeep = lw / 2 - wt, hTan = ld / 2 - wt;
    const rdMax = Math.min(Math.min(hq ? 6.2 : 4.6, Math.max(2.9, hDeep * 0.55)), 2 * hDeep - 6.4);
    const rwMax = Math.min(Math.min(hq ? 8.4 : 6.4, Math.max(3.4, hTan * 0.86)), hTan - 0.4);
    const back = hTan - 0.3;                       // (its clamp keeps it 0.3 off the back wall)
    const hallMin = core ? 3.3 : 4.4;              // the door band and a queue
    let zS, rw;
    if (core) { zS = core.z1; rw = Math.min(rwMax, back - zS); }
    else {
      rw = Math.min(rwMax, 3.4);
      zS = back - rw;
      // a shallow plate keeps its hall: the strongroom gives up width first
      const need = z0 + hallMin + 0.7 + 1.3 + 0.18;
      if (zS < need) { zS = need; rw = back - zS; }
    }
    if (rw < 3.0) return null;
    const sw0 = zS - 0.18;                          // the secure wall's face on the staff side
    const zc = core ? Math.max(z0 + hallMin + 0.35, core.z0 + 0.35)
      : sw0 - Math.min(1.6, sw0 - 0.7 - (z0 + hallMin)) - 0.35;
    const sm = Math.max(zc + 0.95, sw0 - 0.6);      // the walk along the strip, behind the tellers
    // along the back: the strongroom, its partition, the cash room, a wall,
    // the back office (the rest: 2.4 at least)
    const W = x1 - x0;
    let rd = Math.min(rdMax, W - 0.15 - CASH_W - PT - 3.0);
    if (rd < 2.9) rd = Math.min(rdMax, W - 0.15 - CASH_W - PT - 2.4);
    if (rd < 2.6) return null;
    const xP = hDeep - rd, xPf = xP - 0.15, xW = xPf - CASH_W - PT / 2;
    if (xW - PT / 2 - x0 < 2.2) return null;
    const lat = Math.min(Math.max(0, hTan - rw / 2 - 0.3), zS + rw / 2);
    // the teller line: across the room, cut round a lift shaft; each run's
    // staff door at its outside-wall end, 0.6 of wall beside it, and its
    // windows in the middle of what is left
    const segs = [];
    if (core) {
      if (core.x0 - x0 > 3.2) segs.push({ a: x0, b: core.x0, out: -1 });
      if (x1 - core.x1 > 3.2) segs.push({ a: core.x1, b: x1, out: 1 });
    } else segs.push({ a: x0, b: x1, out: 1 });
    let left = hq ? 4 : 3;
    for (const s of segs) {
      const dc = s.out > 0 ? s.b - 0.6 - SDW / 2 : s.a + 0.6 + SDW / 2;
      s.door = { c: dc, w: SDW };
      const u0 = s.out > 0 ? s.a + (core ? 0.02 : 0.3) : dc + SDW / 2 + 0.06;
      const u1 = s.out > 0 ? dc - SDW / 2 - (core ? 0.06 : 0.3) : s.b - 0.02;
      const len = u1 - u0;
      const n = len >= WIN ? Math.max(0, Math.min(left, Math.floor(len / WIN))) : (len >= 1.4 && left > 0 ? 1 : 0);
      s.wins = [];
      if (!n) { s.ca = s.cb = null; continue; }
      left -= n;
      const ww = len >= WIN ? WIN : len, mid = (u0 + u1) / 2;
      s.ca = mid - n * ww / 2; s.cb = mid + n * ww / 2;
      for (let i = 0; i < n; i++) s.wins.push(s.ca + ww * (i + 0.5));
    }
    // the back office's door: in the secure wall at the stair end, off the
    // strip of the run in front of it
    const d2 = { c: x0 + 0.5 + SDW / 2, w: SDW };
    let d2seg = null;
    for (const s of segs) if (d2.c > s.a && d2.c < s.b) d2seg = s;
    if (!d2seg || !segs.some(function (s) { return s.wins.length; })) return null;
    // the cash room's door: in its side wall, near the front
    const d3 = { c: zS + 0.35 + SDW / 2, w: SDW };
    // the manager's glass office in the front corner away from the stair
    let office = null, loanDesk = null;
    if (!core) {
      const ox0 = x1 - 3.4, oz1 = z0 + 3.2;
      if (ox0 > 2.2 && oz1 < zc - 0.35 - 1.5) office = { x0: ox0, x1: x1, z0: z0, z1: oz1, door: { c: oz1 - 0.75, w: 0.9 } };
    }
    // (a tower's hall has no corner for it: the loan desk stands by the stair-side wall)
    if (!office) loanDesk = { x: x0 + 1.15, z: z0 + 1.5 };
    return { x0: x0, x1: x1, z0: z0, z1: z1, core: core, hq: hq, zc: zc, zS: zS, sw0: sw0, sm: sm, segs: segs,
      d2: d2, d2seg: d2seg, rd: rd, rw: rw, lat: lat, xP: xP, xPf: xPf, xW: xW, d3: d3,
      office: office, loanDesk: loanDesk, hDeep: hDeep, hTan: hTan, wt: wt, lw: lw, ld: ld };
  }

  /* ---- THE BUILDING OF IT ------------------------------------------------- */
  const BKC = { trim: 0xf1eee6, skirt: 0xc9c1b2, leaf: 0x6b5a48, steel: 0x59616b, sill: 0x8a8478,
    marble: 0xd9d3c7, vein: 0xbab2a3, top: 0x23392f, brass: 0xc9a24a, dark: 0x1c1d1f, screen: 0x2e5a86,
    concrete: 0x8a8c88, vinyl: 0x9a978f, dado: 0xd9d4c7, mullion: 0x3a3d42, handle: 0xc8ccd2 };
  const NOTE_HEX = 0x5f9c52;     // city/bank.js cityVaultRoom's placeholder for a brick of notes
  const DOOR_H = 2.15;
  // a box in the building's frame by (a along the run, n across it from `at`)
  function runBox(K, run, at, a0, a1, y0, y1, n0, n1, col, o) {
    if (a1 - a0 < 0.005 || y1 - y0 < 0.005 || n1 - n0 < 0.002) return null;
    const ca = (a0 + a1) / 2, cn = at + (n0 + n1) / 2;
    if (run === "x") return K.lbox(ca, (y0 + y1) / 2, cn, a1 - a0, y1 - y0, n1 - n0, col, o);
    return K.lbox(cn, (y0 + y1) / 2, ca, n1 - n0, y1 - y0, a1 - a0, col, o);
  }
  // a door leaf standing open in doorway d of a wall `t` thick: folded flat
  // against the wall face it swung to (d.side +1/-1 across the wall), or
  // square to the wall (d.square); hung on the jamb d.hinge (-1 the low end,
  // +1 the high end)
  function openLeaf(KF, run, at, d, fy, t) {
    const d0 = d.c - d.w / 2, d1 = d.c + d.w / 2, dh = d.h || DOOR_H;
    const lw = d.w - 0.04, side = d.side || 1, hinge = d.hinge || 1, col = d.leafCol || BKC.leaf;
    if (d.square) {
      const a = hinge > 0 ? d1 - 0.04 : d0 + 0.04;
      const n0 = side > 0 ? t / 2 + 0.01 : -t / 2 - 0.01 - lw, n1 = n0 + lw;
      runBox(KF, run, at, a - 0.02, a + 0.02, fy + 0.01, fy + dh - 0.03, n0, n1, col);
      const nh = side > 0 ? n1 - 0.08 : n0 + 0.08;
      runBox(KF, run, at, a - 0.075, a + 0.075, fy + 0.98, fy + 1.01, nh - 0.05, nh + 0.05, BKC.handle);
      return;
    }
    const la = hinge > 0 ? d1 + 0.075 : d0 - 0.075 - lw, lb = la + lw;
    const n0 = side > 0 ? t / 2 + 0.022 : -t / 2 - 0.062, n1 = n0 + 0.04;
    runBox(KF, run, at, la, lb, fy + 0.01, fy + dh - 0.03, n0, n1, col);
    const ah = hinge > 0 ? lb - 0.09 : la + 0.09;
    runBox(KF, run, at, ah - 0.06, ah + 0.06, fy + 0.98, fy + 1.01, side > 0 ? n1 : n0 - 0.05, side > 0 ? n1 + 0.05 : n0, BKC.handle);
  }
  // a partition floor to ceiling along x (at z = at) or z (at x = at), from
  // a0 to a1, with doorways in it: each an opening with the wall over it, a
  // casing on both faces, a threshold and its leaf standing open (a bare one,
  // the counter's glazed opening, is only the hole and the wall over it)
  function partition(KW, KF, run, at, a0, a1, fy, top, col, doors, t) {
    t = t || PT;
    const SOLID = { solid: true };
    const ds = (doors || []).filter(Boolean).slice().sort(function (p, q) { return p.c - q.c; });
    let a = a0;
    const solidRun = function (p0, p1) {
      runBox(KW, run, at, p0, p1, fy, top, -t / 2, t / 2, col, SOLID);
      for (const s of [-1, 1]) runBox(KF, run, at, p0, p1, fy, fy + 0.1, s > 0 ? t / 2 : -t / 2 - 0.012, s > 0 ? t / 2 + 0.012 : -t / 2, BKC.skirt);
    };
    for (const d of ds) {
      const d0 = d.c - d.w / 2, d1 = d.c + d.w / 2, dh = d.h || DOOR_H;
      solidRun(a, d0);
      runBox(KW, run, at, d0, d1, fy + dh, top, -t / 2, t / 2, col, SOLID);      // the wall over it
      if (!d.bare) {
        for (const s of [-1, 1]) {
          const n0 = s > 0 ? t / 2 : -t / 2 - 0.018, n1 = n0 + 0.018;
          runBox(KF, run, at, d0 - 0.07, d0, fy, fy + dh + 0.07, n0, n1, BKC.trim);
          runBox(KF, run, at, d1, d1 + 0.07, fy, fy + dh + 0.07, n0, n1, BKC.trim);
          runBox(KF, run, at, d0, d1, fy + dh, fy + dh + 0.07, n0, n1, BKC.trim);
        }
        runBox(KF, run, at, d0, d1, fy - 0.004, fy + 0.008, -t / 2, t / 2, BKC.sill);
        if (d.leaf !== false) openLeaf(KF, run, at, d, fy, t);
      }
      a = d1;
    }
    solidRun(a, a1);
  }
  // a glazed office wall: a solid dado, real glass to 2.4, a header to the
  // ceiling (over the doorway too), mullions; its doorway's leaf stands open
  function glassWall(b, F, KW, KF, run, at, a0, a1, fy, top, door) {
    const t = 0.1, SOLID = { solid: true };
    const pieces = door ? [[a0, door.c - door.w / 2], [door.c + door.w / 2, a1]] : [[a0, a1]];
    for (const p of pieces) {
      const l = p[1] - p[0];
      if (l < 0.05) continue;
      runBox(KW, run, at, p[0], p[1], fy, fy + 0.9, -t / 2, t / 2, BKC.dado, SOLID);
      const c = (p[0] + p[1]) / 2;
      if (run === "x") pane(b, F, c, fy + 1.65, at, l - 0.05, 1.5, 0.03, true);
      else pane(b, F, at, fy + 1.65, c, 0.03, 1.5, l - 0.05, true);
      for (const e of [p[0] + 0.02, p[1] - 0.02]) runBox(KF, run, at, e - 0.02, e + 0.02, fy + 0.9, fy + 2.4, -0.035, 0.035, BKC.mullion);
      runBox(KF, run, at, p[0], p[1], fy + 0.88, fy + 0.93, -0.065, 0.065, BKC.mullion);
    }
    runBox(KW, run, at, a0, a1, fy + 2.4, top, -t / 2, t / 2, BKC.dado, SOLID);
    runBox(KF, run, at, a0, a1, fy + 2.38, fy + 2.42, -0.065, 0.065, BKC.mullion);
    if (door) {
      for (const e of [door.c - door.w / 2, door.c + door.w / 2]) runBox(KF, run, at, e - 0.025, e + 0.025, fy, fy + 2.4, -0.06, 0.06, BKC.mullion);
      openLeaf(KF, run, at, door, fy, t);
    }
  }
  // the teller counter in the line's glazed opening: the public face to -z
  // (marble panels between dark pilasters on a plinth, a brass bead, the
  // green marble top, a brass foot rail), the glass on the counter's middle
  // line; per window a deal tray, a speak grille, the window's number, the
  // teller's screen and keyboard on his half of the top, his cash drawer
  function tellerCounter(b, F, KF, s, zc, fy) {
    const ca = s.ca, cb = s.cb, len = cb - ca, cx = (ca + cb) / 2, D = 0.7;
    const zf = zc - D / 2, zb = zc + D / 2, ww = len / s.wins.length;
    KF.lbox(cx, fy + 0.06, zc + 0.02, len, 0.12, D - 0.04, BKC.dark);
    KF.lbox(cx, fy + 0.6, zc + 0.03, len, 0.96, D - 0.1, BKC.marble);
    const np = Math.max(1, Math.round(len / 0.75));
    for (let i = 0; i < np; i++) {
      const x = ca + (i + 0.5) * len / np, pw = len / np - 0.12;
      KF.lbox(x, fy + 0.6, zf + 0.035, pw, 0.72, 0.03, BKC.marble);
      KF.lbox(x, fy + 0.6, zf + 0.017, pw - 0.1, 0.62, 0.006, BKC.vein);
    }
    for (let i = 0; i <= np; i++) KF.lbox(ca + i * len / np, fy + 0.6, zf + 0.04, 0.05, 0.96, 0.05, BKC.dark);
    KF.lbox(cx, fy + 1.105, zf + 0.04, len, 0.03, 0.04, BKC.brass);
    KF.lbox(cx, fy + 1.145, zc, len + 0.04, 0.05, D + 0.1, BKC.top);
    KF.lbox(cx, fy + 0.16, zf - 0.15, len - 0.1, 0.04, 0.04, BKC.brass);
    const ns = Math.max(2, Math.round((len - 0.4) / 0.9) + 1);
    for (let i = 0; i < ns; i++) KF.lbox(ca + 0.2 + i * (len - 0.4) / (ns - 1), fy + 0.16, zf - 0.08, 0.025, 0.025, 0.15, BKC.brass);
    // the collider: the counter, to the top
    KF.lbox(cx, fy + 0.585, zc, len, 1.17, D, 0, { solid: true, noVis: true });
    // the glass and its brass frame, a pane a window
    for (let i = 0; i <= s.wins.length; i++) KF.lbox(ca + i * ww, fy + 1.75, zc, 0.05, 1.16, 0.06, BKC.brass);
    KF.lbox(cx, fy + 2.3, zc, len, 0.04, 0.08, BKC.brass);
    for (const wx of s.wins) {
      pane(b, F, wx, fy + 1.805, zc, ww - 0.07, 1.01, 0.03, true);                        // (a hand's height off the counter)
      KF.lbox(wx, fy + 1.178, zc - 0.17, 0.34, 0.016, 0.26, 0x8c8f93);                    // the deal tray
      KF.lbox(wx, fy + 1.55, zc - 0.024, 0.13, 0.13, 0.012, 0x6b6f75);                    // the speak grille
      KF.lbox(wx, fy + 2.41, zc - PT / 2 - 0.004, 0.16, 0.1, 0.006, 0xf2ecd8, { glow: true });   // its number
      KF.lbox(wx - 0.2, fy + 1.178, zc + 0.24, 0.2, 0.016, 0.14, 0x1a1b1e);              // the teller's screen, on its foot
      KF.lbox(wx - 0.2, fy + 1.28, zc + 0.24, 0.03, 0.2, 0.03, 0x1a1b1e);
      KF.lbox(wx - 0.2, fy + 1.46, zc + 0.215, 0.46, 0.29, 0.035, 0x1a1b1e);
      KF.lbox(wx - 0.2, fy + 1.46, zc + 0.235, 0.42, 0.25, 0.004, BKC.screen, { glow: true, screen: "sheet" });
      KF.lbox(wx + 0.14, fy + 1.178, zc + 0.26, 0.4, 0.016, 0.14, 0x23262b);             // the keyboard
      KF.lbox(wx, fy + 0.86, zb + 0.008, 0.46, 0.13, 0.016, 0x2a2c30);                   // the cash drawer
      KF.lbox(wx, fy + 0.86, zb + 0.024, 0.14, 0.014, 0.016, 0xb4b8bd);
    }
  }
  // a ceiling of lay-in panels over a room (lenses only: no light objects)
  function ceilPanels(K, x0, x1, z0, z1, top) {
    const W = x1 - x0, D = z1 - z0;
    if (W < 0.8 || D < 0.8) return;
    const nx = Math.max(1, Math.round(W / 2.4)), nz = Math.max(1, Math.round(D / 2.4));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = x0 + W * (i + 0.5) / nx, z = z0 + D * (j + 0.5) / nz;
      K.lbox(x, top - 0.012, z, 0.64, 0.024, 0.64, 0xdcdad4);
      K.lbox(x, top - 0.028, z, 0.58, 0.006, 0.58, 0xf7f4ea, { glow: true });
    }
  }
  // a brick of notes for the strongroom's shelves: the stack, its printed top
  // note, two paper straps round it (city/bank.js draws it as one green box)
  function noteBrick(K, lx, ly, lz, w, h, d) {
    K.lbox(lx, ly, lz, w, h, d, 0x6c8a5e);
    K.lbox(lx, ly + h / 2 + 0.002, lz, w * 0.96, 0.004, d * 0.96, 0x9db48a);
    const alongX = w >= d, Lg = alongX ? w : d;
    for (const s of [-0.27, 0.27]) {
      if (alongX) K.lbox(lx + s * Lg, ly, lz, 0.035, h + 0.006, d + 0.006, 0xe9e1c9);
      else K.lbox(lx, ly, lz + s * Lg, w + 0.006, h + 0.006, 0.035, 0xe9e1c9);
    }
  }
  // the keeper's way to the strongroom door (city/keepers.js asks v.route):
  // through the staff door, along the strip, the back office's door, round
  // to the cash room's door, to the face of the strongroom door
  function bankRoute(F, BP) {
    const W = function (x, z) { return F.toWorld(x, z); };
    return function (px, pz) {
      const l = F.toLocal(px, pz), way = [];
      const front = { x: BP.xPf - 0.85, z: BP.lat };
      if (l.x > BP.xW && l.z > BP.zS) return [W(front.x, front.z)];
      if (l.z <= BP.zS) {
        const s2 = BP.d2seg, O = BP.office;
        if (l.z > BP.zc + 0.35) {
          // on a strip: along it, and out through its staff door if it is not the one by the back office
          let seg = s2;
          for (const s of BP.segs) if (l.x >= s.a && l.x <= s.b) seg = s;
          way.push({ x: l.x, z: BP.sm });
          if (seg !== s2) way.push({ x: seg.door.c, z: BP.sm }, { x: seg.door.c, z: BP.zc - 0.95 });
        } else if (O && l.x > O.x0 && l.z < O.z1) {
          // the manager's office: round his desk, out through his door
          way.push({ x: Math.min(l.x, O.x1 - 0.35), z: O.z1 - 0.45 }, { x: O.x0 + 0.55, z: O.door.c }, { x: O.x0 - 0.7, z: O.door.c }, { x: O.x0 - 0.7, z: O.z1 + 0.6 });
        } else if (l.z < BP.zc - 1.25) {
          // the hall: up to the row in front of the counter first (round the office)
          way.push({ x: O && l.z < O.z1 + 0.3 ? Math.min(l.x, O.x0 - 0.35) : l.x, z: BP.zc - 0.95 });
        }
        if (l.z <= BP.zc + 0.35 || way.length > 1) way.push({ x: s2.door.c, z: BP.zc - 0.95 }, { x: s2.door.c, z: BP.sm });
        way.push({ x: BP.d2.c, z: BP.sm }, { x: BP.d2.c, z: BP.zS + 0.8 });
      }
      way.push({ x: BP.xW - 0.7, z: BP.d3.c }, { x: BP.xW + 0.8, z: BP.d3.c }, front);
      return way.map(function (p) { return W(p.x, p.z); });
    };
  }

  function* fitBank(b, lot) {
    const IV = CBZ.islandVenue, FIT = CBZ.islandFit;
    if (!FIT || !FIT.kit || !FIT.room) return null;
    IV.clear(b, 0);
    const F = IV.floor(b, 0), L = F.local, fy = F.yLocal;
    const hq = (b.storeys | 0) >= 8;
    const name = b.name || BANK_NAMES[(h01(b, "bankname") * BANK_NAMES.length) | 0];
    const V = venue("bank", b, F);
    const made = { vault: null, safes: [], drawers: [], stations: [] };
    // (a window, the loan desk, the ATM: they leave with the island, or a
    // bank built again stood two of each on the same spot)
    const station = function (st) { CBZ.bankStations.push(st); made.stations.push(st); return st; };
    const top = FIT.ceil(b, 0);
    const paint = b.interior && b.interior.paint != null ? b.interior.paint : 0xe4ded2;
    const BP = planBank(b, F, FIT.room(b, 0), hq);
    const KW = FIT.kit(b, { name: "bank-walls", los: true });
    const KF = FIT.kit(b, { name: "bank" });
    const KO = FIT.kit(b, { name: "bank-street", rooms: false });
    const money = hq ? 12e6 + h01(b, "vault$") * 18e6 : 4e5 + h01(b, "vault$") * 8e5;
    const till = vaultTill(money, hq ? 30 : 7);

    // ---- THE STRONGROOM: its "street door" is the stair-side wall, so it
    // opens across the building into the cash room
    let v = null;
    if (BP && CBZ.cityVaultRoom) {
      const vbox = function (lx, ly, lz, w, h, d, col, o) {
        o = o || {};
        if (col === NOTE_HEX && h > 0.1 && h < 0.13) { noteBrick(KF, lx, ly, lz, w, h, d); return true; }
        if (o.solid) return KW.lbox(lx, ly, lz, w, h, d, col, { solid: true });
        if (o.emissive != null) return KF.lbox(lx, ly, lz, w, h, d, col, { emissive: o.emissive });
        return KF.lbox(lx, ly, lz, w, h, d, col);
      };
      const shim = { cx: b.ox, cz: b.oz, x: b.x, z: b.z, kind: "bank",
        building: { lbox: vbox, w: BP.lw, d: BP.ld, wt: BP.wt, floorTops: lot.building.floorTops, FH: top + 0.06,
          ox: 0, oz: 0, door: { x: -BP.lw / 2, z: 0, nx: 1, nz: 0 }, frame: { toWorld: F.toWorld },
          gy: b.gy, group: b.group, name: name } };
      try { v = CBZ.cityVaultRoom(shim, { tier: hq ? "reserve" : "count", kind: "bank", name: name, lat: BP.lat, rd: BP.rd, rw: BP.rw, till: { src: till, point: "vault" } }); }
      catch (e) { v = null; console.error("[island bank vault]", e); }
      // the walls round it follow the room it actually got
      if (v) {
        BP.xP = v.plx; BP.xPf = v.plx - 0.15; BP.lat = v.plz;
        // (it was built in the building's own frame; from here on its facing
        // is read in the world: city/keepers.js steps the man who opened it
        // out of the doorway along it)
        const o = F.toWorld(0, 0), e = F.toWorld(1, 0);
        v.inx = Math.round(e.x - o.x); v.inz = Math.round(e.z - o.z);
      }
    }
    made.vault = v;
    if (late()) yield 0;

    if (BP) {
      // ---- THE WALLS: the teller line, the secure wall, the cash room's side
      // wall and its lined window, the manager's glass office
      for (const s of BP.segs) {
        const doors = [{ c: s.door.c, w: s.door.w, side: 1, hinge: s.out > 0 ? -1 : 1, square: !!BP.core }];
        if (s.wins.length) doors.push({ c: (s.ca + s.cb) / 2, w: s.cb - s.ca, h: 2.32, bare: true });
        partition(KW, KF, "x", BP.zc, s.a, s.b, fy, top, paint, doors);
        if (s.wins.length) tellerCounter(b, F, KF, s, BP.zc, fy);
        claim(b, 0, { x0: s.a, x1: s.b, z0: BP.zc - 0.45, z1: BP.zc + 0.45 });
      }
      const zw = BP.zS - 0.08;
      if (BP.core) {
        partition(KW, KF, "x", zw, BP.x0, BP.core.x0, fy, top, paint, [{ c: BP.d2.c, w: BP.d2.w, side: 1, hinge: 1 }]);
        partition(KW, KF, "x", zw, BP.core.x1, BP.x1, fy, top, paint, []);
      } else partition(KW, KF, "x", zw, BP.x0, BP.x1, fy, top, paint, [{ c: BP.d2.c, w: BP.d2.w, side: 1, hinge: 1 }]);
      partition(KW, KF, "z", BP.xW, BP.zS + 0.02, BP.z1, fy, top, paint, [{ c: BP.d3.c, w: BP.d3.w, side: 1, hinge: 1, leafCol: BKC.steel }]);
      // (the cash room's window, and the slot behind the strongroom: lined)
      KW.lbox((BP.xW + BP.x1) / 2, (fy + top) / 2, BP.z1 - 0.075, BP.x1 - BP.xW, top - fy, 0.15, paint, { solid: true });
      // the floors behind the line: vinyl on the staff side, concrete where the money is
      const stripZ0 = BP.zc + 0.35, stripZ1 = BP.sw0;
      for (const s of BP.segs) {
        KF.lbox((s.a + s.b) / 2, fy + 0.004, (stripZ0 + stripZ1) / 2, s.b - s.a, 0.008, stripZ1 - stripZ0, BKC.vinyl);
        ceilPanels(KF, s.a, s.b, stripZ0, stripZ1, top);
      }
      KF.lbox((BP.x0 + BP.xW) / 2, fy + 0.004, (BP.zS + BP.z1) / 2, BP.xW - BP.x0, 0.008, BP.z1 - BP.zS, BKC.vinyl);
      KF.lbox((BP.xW + BP.x1) / 2, fy + 0.004, (BP.zS + BP.z1) / 2, BP.x1 - BP.xW, 0.008, BP.z1 - BP.zS, BKC.concrete);
      ceilPanels(KF, BP.x0, BP.xW - 0.1, BP.zS, BP.z1 - 0.1, top);
      ceilPanels(KF, BP.xW + 0.1, BP.xPf, BP.zS, BP.z1 - 0.15, top);
      // the cash room: the key cabinet by its door, the camera in its corner, the sign on its door
      // (the cabinet past the door's open leaf; the sign over the door, on the office side)
      const kz = Math.min(BP.d3.c + 2.1, BP.z1 - 0.45);
      KF.lbox(BP.xW + PT / 2 + 0.03, fy + 1.55, kz, 0.06, 0.5, 0.36, BKC.steel);
      KF.lbox(BP.xW + PT / 2 + 0.065, fy + 1.55, kz, 0.01, 0.42, 0.3, 0x3a3f46);
      KF.lbox(BP.xW + PT / 2 + 0.1, top - 0.1, BP.z1 - 0.4, 0.12, 0.1, 0.22, 0xe8e4da);
      KF.lbox(BP.xW - PT / 2 - 0.006, fy + DOOR_H + 0.27, BP.d3.c, 0.008, 0.16, 0.56, 0xb8322a);
      KF.lbox(BP.xW - PT / 2 - 0.011, fy + DOOR_H + 0.27, BP.d3.c, 0.004, 0.04, 0.44, 0xf2efe6);
      if (BP.office) {
        const O = BP.office;
        glassWall(b, F, KW, KF, "z", O.x0, O.z0, O.z1 + 0.05, fy, top, { c: O.door.c, w: O.door.w, side: 1, hinge: -1, leafCol: 0x4a3426 });
        glassWall(b, F, KW, KF, "x", O.z1, O.x0 - 0.05, O.x1, fy, top, null);
        claim(b, 0, { x0: O.x0 - 0.1, x1: O.x1, z0: O.z0, z1: O.z1 + 0.1 });
        KF.lbox((O.x0 + O.x1) / 2, fy + 0.004, (O.z0 + O.z1) / 2, O.x1 - O.x0, 0.008, O.z1 - O.z0, 0x6a5a4a);   // the office's carpet
      }
    } else {
      // a plate too small for the rooms still has the bank's strongbox
      const sf = placeSafe(b, { grade: "strong", of: Math.round(money * 0.25), name: name + " strongbox", venue: V.kind });
      if (sf) made.safes.push(sf);
    }
    if (late()) yield 0;

    // ---- THE TELLERS, a drawer and a window each
    let n = 0;
    if (BP) for (const s of BP.segs) {
      for (const wx of s.wins) {
        const tp = F.toWorld(wx, BP.zc + 0.75), sp = F.toWorld(wx, BP.zc - 0.75);
        const rec = post(b, wx, BP.zc + 0.75, Math.PI, { venue: V, job: "bank teller", vault: v, exit: { lx: s.door.c, lz: BP.zc + 0.75 } });
        let dr = null;
        if (CBZ.cityBankDrawerDeclare) {
          dr = CBZ.cityBankDrawerDeclare(null, n, tp.x, tp.z, hq ? 8000 + h01(b, "drw" + n) * 12000 : 2500 + h01(b, "drw" + n) * 6500);
          if (dr) {
            const q = F.toWorld(wx, BP.zb + 0.01), q1 = F.toWorld(wx, BP.zb + 1.01), tr = F.toWorld(wx, BP.zc - 0.17);
            dr.drawerPos = { x: q.x, y: F.y + 0.86, z: q.z, outX: q1.x - q.x, outZ: q1.z - q.z }; dr.spotAt = { x: tr.x, y: F.y + 1.19, z: tr.z };
            dr.body = function () { return clerkBody(rec); };
            dr.y = F.y; dr.teller = rec; dr.venue = V; dr.x = sp.x; dr.z = sp.z; DRAWERS.push(dr); made.drawers.push(dr);
          }
        }
        station({ kind: "teller", x: sp.x, y: F.y, z: sp.z, reach: 2.4, name: name, teller: rec, ok: open(rec) });
        n++;
      }
    }

    // ---- THE MANAGER: in his glass office with the loan desk (in a tower's
    // hall, at a desk by the wall). He carries the strongroom's key.
    let manager = null;
    if (BP && BP.office) {
      const O = BP.office, midZ = (O.z0 + O.z1) / 2 - 0.2, dx = O.x1 - 1.15;
      KF.furnish("desk", dx, midZ, fy, -Math.PI / 2, { len: 1.6, deep: 0.8, tone: "exec" });
      KF.furnish("chair", dx - 0.95, midZ - 0.36, fy, Math.PI / 2, { tone: "exec" });
      KF.furnish("chair", dx - 0.95, midZ + 0.36, fy, Math.PI / 2, { tone: "exec" });
      KF.furnish("credenza", O.x1 - 0.25, O.z0 + 0.55, fy, -Math.PI / 2, { len: 0.9 });
      claim(b, 0, { x0: O.x0, x1: O.x1, z0: O.z0, z1: O.z1 });
      // (he stands at the end of his desk, not in its chair: an island
      // post stands; at closing he goes from behind it, not through it)
      manager = post(b, O.x1 - 0.55, midZ + 1.05, -Math.PI / 2, { venue: V, job: "bank manager", vault: v, key: true, exit: { lx: O.x1 - 0.4, lz: O.z1 - 0.35 } });
      const lp = F.toWorld(dx - 1.25, midZ);
      station({ kind: "loan", x: lp.x, y: F.y, z: lp.z, reach: 2.6, name: name, manager: manager, ok: open(manager) });
    } else if (BP && BP.loanDesk) {
      // (planned clear of the lift: its keep-out's apron is only the lift door's)
      const D = BP.loanDesk;
      KF.furnish("desk", D.x, D.z, fy, Math.PI / 2, { len: 1.5, deep: 0.8, tone: "exec" });
      KF.furnish("chair", D.x + 0.95, D.z, fy, -Math.PI / 2, { tone: "exec" });
      claim(b, 0, { x0: D.x - 1.0, x1: D.x + 1.1, z0: D.z - 0.85, z1: D.z + 0.85 });
      manager = post(b, D.x - 0.6, D.z + 1.0, Math.PI / 2, { venue: V, job: "bank manager", vault: v, key: true, exit: { lx: D.x - 0.6, lz: D.z + 1.1 } });
      const lp = F.toWorld(D.x + 1.25, D.z);
      station({ kind: "loan", x: lp.x, y: F.y, z: lp.z, reach: 2.6, name: name, manager: manager, ok: open(manager) });
    }
    if (late()) yield 0;

    // ---- THE ATM in the street wall, right of the door, with its own cassette
    // HARNESS TRAP: 2 m right of the door is where it always stood; the
    // facade's windows are placed by city/facade_openings.js's scan, which
    // this file cannot read, so one may sit behind its surround
    const ldh = (b.ld || b.d) / 2, ax = Math.min(L.x1 - 0.7, 2.0), zw = -ldh;
    KO.lbox(ax, fy + 1.15, zw - 0.03, 1.0, 2.3, 0.06, 0x23262b);                        // the surround
    KO.lbox(ax, fy + 2.12, zw - 0.065, 0.86, 0.16, 0.012, 0x2f6fd6, { glow: true });     // the lit header
    KO.lbox(ax, fy + 2.12, zw - 0.072, 0.4, 0.05, 0.004, 0xeaf2ff, { glow: true });
    KO.lbox(ax, fy + 0.5, zw - 0.2, 0.74, 1.0, 0.34, 0x2e3238, { solid: true });          // the body
    KO.lbox(ax, fy + 1.27, zw - 0.14, 0.7, 0.56, 0.22, 0xa9afb6);                       // the brushed fascia
    for (const sx of [-1, 1]) KO.lbox(ax + sx * 0.37, fy + 1.32, zw - 0.25, 0.04, 0.5, 0.18, 0x2e3238);   // the hood's cheeks
    KO.lbox(ax, fy + 1.59, zw - 0.27, 0.78, 0.04, 0.22, 0x2e3238);                      // the hood
    KO.lbox(ax, fy + 1.36, zw - 0.255, 0.4, 0.28, 0.012, 0x15181c);                     // the screen
    KO.lbox(ax, fy + 1.36, zw - 0.262, 0.34, 0.22, 0.004, 0x3a7fd0, { glow: true, screen: "atm" });
    KO.lbox(ax, fy + 1.03, zw - 0.33, 0.34, 0.03, 0.16, 0x3a3e44);                      // the keypad shelf
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++)
      KO.lbox(ax - 0.06 + c * 0.05, fy + 1.05, zw - 0.28 - r * 0.03, 0.036, 0.012, 0.022, r === 3 && c !== 1 ? (c ? 0x2e9a4a : 0xc23a2e) : 0xc9cdd2);
    KO.lbox(ax + 0.22, fy + 1.16, zw - 0.255, 0.1, 0.03, 0.02, 0x111214);               // the card slot
    KO.lbox(ax + 0.22, fy + 1.16, zw - 0.266, 0.07, 0.006, 0.004, 0x3adf6a, { glow: true });
    KO.lbox(ax, fy + 0.96, zw - 0.255, 0.3, 0.05, 0.02, 0x111214);                      // the cash slot
    const cas = { _of: hq ? 120000 : 40000, _bal: 0, _day: -1 };
    cas._bal = cas._of;
    if (CBZ.cityTill && CBZ.cityTill.declare) {
      CBZ.cityTill.declare(cas, { name: name + " ATM", kind: "atm", point: "vault",
        amount: function () { const d = (CBZ.paceDay ? CBZ.paceDay() : 0) | 0; if (cas._day !== d) { cas._day = d; cas._bal = cas._of; } return cas._bal; },
        drain: function (nn) { cas._bal = Math.max(0, cas._bal - nn); } });
    }
    const ap = F.toWorld(ax, zw - 1.0);
    station({ kind: "atm", x: ap.x, y: b.gy + fy, z: ap.z, reach: 2.2, name: name, box: cas });
    if (late()) yield 0;

    // ---- THE GUARDS: the vault guard in the cash room, out of the door's
    // swing (the HQ's second by the back office door), and one on the hall by
    // the staff door, watching the room
    if (BP) {
      // (facing the cash room's door: the way anybody comes in)
      const gx = BP.xW + 0.65;
      post(b, gx, BP.lat, Math.atan2(BP.xW - gx, BP.d3.c - BP.lat), { venue: V, job: "vault guard", armed: true, vault: v, key: true, exit: { lx: gx, lz: BP.lat } });
      if (hq) post(b, BP.d2.c + 0.9, BP.sw0 - 0.45, Math.PI, { venue: V, job: "vault guard", armed: true, vault: v, key: true, exit: { lx: BP.d2.c, lz: BP.sm } });
      // (by the staff door, or inside the street door watching the room)
      const s = BP.segs[0];
      for (const c of [[s.door.c - s.out * 1.1, BP.zc - 0.95, Math.PI], [s.door.c, BP.zc - 1.7, Math.PI], [2.3, BP.z0 + 1.0, 0]]) {
        if (!free(b, F, 0, { x0: c[0] - 0.3, x1: c[0] + 0.3, z0: c[1] - 0.3, z1: c[1] + 0.3 })) continue;
        post(b, c[0], c[1], c[2], { venue: V, job: "security guard", armed: true, vault: v });
        break;
      }
    }
    if (late()) yield 0;

    // ---- the rooms' furnishing, then the merge
    if (BP) {
      yield* dressHall(b, BP, KF, name);
      yield* dressBack(b, BP, KF);
    }
    yield* KW.flushSteps();
    yield* KF.flushSteps();
    yield* KO.flushSteps();
    if (v) {
      v._venue = V;
      if (BP) {
        v.route = bankRoute(F, BP);
        // its door is worked from the cash room, not through the secure wall
        const a = F.toWorld(BP.xW, BP.zS), c = F.toWorld(BP.x1, BP.z1);
        v._room = { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
      }
    }
    b._safeDone = true;
    return function () {
      dropVenue(V);
      if (made.vault && CBZ.cityVaultDrop) CBZ.cityVaultDrop(made.vault);
      for (const sf of made.safes) if (CBZ.citySafeDrop) CBZ.citySafeDrop(sf);
      for (const dr of made.drawers) { const i = DRAWERS.indexOf(dr); if (i >= 0) DRAWERS.splice(i, 1); }
      for (const st of made.stations) { const i = CBZ.bankStations.indexOf(st); if (i >= 0) CBZ.bankStations.splice(i, 1); }
    };
  }
  /* ---- THE BANKING HALL'S FURNISHING (world/island_fitkit.js dress) -----
     A banking hall, not a living room with a counter in it: a stone floor
     with its border, the bank's name over the windows, the rope-and-post
     queue that leads to them, the writing stand in the middle, the advisers'
     desks (and the chair you sit in) down the stair-side wall, brochure
     racks, benches, plants, panel lights. Into the fit-out's own merge. */
  function* dressHall(b, BP, K, name) {
    const FIT = CBZ.islandFit;
    if (!FIT || !FIT.dressSteps) return null;
    const PAL = FIT.PAL;
    const hall = { x0: BP.x0, x1: BP.x1, z0: BP.z0, z1: BP.zc - 0.4 };
    if (hall.z1 - hall.z0 < 3) return null;
    let run = null;
    for (const s of BP.segs) if (s.wins.length && (!run || s.cb - s.ca > run.cb - run.ca)) run = s;
    // the way to each staff door stays clear, and so does the lift's apron
    const keep = BP.segs.map(function (s) { return { x0: s.door.c - 0.8, x1: s.door.c + 0.8, z0: BP.zc - 1.6, z1: BP.zc }; });
    if (BP.core) keep.push({ x0: BP.core.x0 - 0.3, x1: BP.core.x1 + 0.3, z0: BP.z0, z1: BP.core.z0 + 0.1 });
    const zc = BP.zc;
    try {
      return yield* FIT.dressSteps(b, {
        kind: "bank", K: K, room: hall, keep: keep,
        floor: { col: 0xd6cfc2, border: 0x5a4a3a, rect: hall },
        lights: "panel",
        sign: name, signBg: "#1d2a44", signFg: "#e2c98a", signBack: 0x15203a,
        signAt: run ? { lx: (run.ca + run.cb) / 2, lz: zc - PT / 2 - 0.03, ly: FIT.ceil(b, 0) - 0.42, w: Math.min(2.8, (run.cb - run.ca) * 0.7) } : null,
        walls: [
          { edge: "x0", mods: ["brochures"], w: 0.8, d: 0.3, front: 0.9, max: 1, from: hall.z0 + 1.6, pal: PAL.paper },
          { edge: "x1", mods: ["brochures"], w: 0.8, d: 0.3, front: 0.9, max: 1, from: hall.z0 + 1.6, pal: PAL.paper },
        ],
        extra: function (D) {
          const Kd = D.K, y = D.y;
          // the queue: brass posts on weighted round bases, a velvet rope
          // hung between each pair with its sag (they were square sticks of
          // box with a straight box for a rope). Turned in quads: the kit's
          // boxes are square.
          if (run) {
            const gy = b.gy || 0, W3 = function (lx, ly, lz) { const c = Kd.F.w(lx, lz); return [c.x, gy + ly, c.z]; };
            const ring = function (lx, lz, y0, y1, r0, r1, col) {          // a turned band: eight faces
              for (let i = 0; i < 8; i++) {
                const a0 = i * Math.PI / 4, a1 = (i + 1) * Math.PI / 4, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
                Kd.quad(W3(lx + c0 * r0, y0, lz + s0 * r0), W3(lx + c1 * r0, y0, lz + s1 * r0), W3(lx + c1 * r1, y1, lz + s1 * r1), W3(lx + c0 * r1, y1, lz + s0 * r1), col);
              }
            };
            const disc = function (lx, lz, yy, r, col) {
              for (let i = 0; i < 8; i += 2) {
                const p = function (k) { const a = k * Math.PI / 4; return W3(lx + Math.cos(a) * r, yy, lz + Math.sin(a) * r); };
                Kd.quad(W3(lx, yy, lz), p(i), p(i + 1), p(i + 2), col);
              }
            };
            const BRASS = BKC.brass, BRASSD = 0x8f7230, ROPE = 0x7a1f28;
            const qx0 = Math.max(D.R.x0 + 0.6, (run.ca + run.cb) / 2 - 1.6), qx1 = Math.min(D.R.x1 - 0.6, qx0 + 3.2);
            for (const zq of [zc - 1.6, zc - 2.6]) {
              const r = { x0: qx0 - 0.18, x1: qx1 + 0.18, z0: zq - 0.18, z1: zq + 0.18 };
              if (qx1 - qx0 < 1.5 || !D.place(r)) continue;
              const nq = Math.max(2, Math.round((qx1 - qx0) / 1.05) + 1);
              for (let i = 0; i < nq; i++) {
                const x = qx0 + (qx1 - qx0) * i / (nq - 1);
                ring(x, zq, y, y + 0.035, 0.17, 0.16, BRASSD); disc(x, zq, y + 0.035, 0.16, BRASS);     // the weighted base
                ring(x, zq, y + 0.035, y + 0.09, 0.06, 0.03, BRASS);                                     // its collar
                ring(x, zq, y + 0.09, y + 0.9, 0.024, 0.024, BRASS);                                     // the post
                ring(x, zq, y + 0.9, y + 0.95, 0.03, 0.045, BRASSD); disc(x, zq, y + 0.95, 0.045, BRASS); // the cap the hooks hang from
                if (i) {                                                                                 // the rope: its sag in two lengths
                  const xa = qx0 + (qx1 - qx0) * (i - 1) / (nq - 1) + 0.04, xb = x - 0.04, xm = (xa + xb) / 2, t = 0.018;
                  for (const seg of [[xa, y + 0.87, xm, y + 0.74], [xm, y + 0.74, xb, y + 0.87]]) {
                    Kd.quad(W3(seg[0], seg[1] + t, zq), W3(seg[2], seg[3] + t, zq), W3(seg[2], seg[3] - t, zq), W3(seg[0], seg[1] - t, zq), ROPE);
                    Kd.quad(W3(seg[0], seg[1] + t, zq - t), W3(seg[2], seg[3] + t, zq - t), W3(seg[2], seg[3] + t, zq + t), W3(seg[0], seg[1] + t, zq + t), ROPE);
                  }
                }
              }
            }
          }
          // the writing stand in the middle of the hall: a pedestal, the top
          // at standing height under a sheet of glass, the slips, a foot
          // (off the street door's walk: between it and the manager's office)
          const sx = BP.office ? (1.6 + BP.office.x0) / 2 : (D.R.x0 + D.R.x1) / 2 - 0.4, sz = zc - 3.77;
          if (sz - 0.75 > D.R.z0 + 0.5 && D.place({ x0: sx - 1.0, x1: sx + 1.0, z0: sz - 0.7, z1: sz + 0.7 })) {
            Kd.lbox(sx, y + 0.5, sz, 0.3, 1.0, 0.3, 0x4a2e1c, { solid: true });
            Kd.lbox(sx, y + 1.04, sz, 1.3, 0.05, 0.62, 0x2a1a10);
            Kd.lbox(sx, y + 1.072, sz, 1.24, 0.012, 0.56, 0xcfe0e6);
            for (const so of [-0.4, 0, 0.4]) Kd.lbox(sx + so, y + 1.085, sz, 0.18, 0.012, 0.24, 0xf2efe6);
            Kd.lbox(sx, y + 0.02, sz, 0.7, 0.04, 0.5, 0x2a1a10);
          }
          // the advisers' desks down the stair-side wall, the chairs you sit in
          let nd = 0;
          for (let z = D.R.z0 + 2.4; z < zc - 2.2 && nd < 2; z += 0.3) {
            const r = { x0: D.R.x0, x1: D.R.x0 + 2.5, z0: z - 0.85, z1: z + 0.85 };
            if (!D.place(r)) continue;
            D.furnish("desk", D.R.x0 + 1.15, z, Math.PI / 2, { len: 1.4, deep: 0.7, tone: "exec" });
            D.furnish("chair", D.R.x0 + 2.05, z - 0.32, -Math.PI / 2, { tone: "exec" });
            D.furnish("chair", D.R.x0 + 2.05, z + 0.32, -Math.PI / 2, { tone: "exec" });
            nd++; z += 1.7;
          }
          // benches along the front, plants by the line
          // (the stair-side one clear of the street door's walk)
          for (const bx of [D.R.x0 + 1.0, D.R.x1 - 1.4]) {
            const r = { x0: bx - 1.0, x1: bx + 1.0, z0: D.R.z0 + 1.35, z1: D.R.z0 + 2.2 };
            if (D.place(r)) D.furnish("bench", bx, D.R.z0 + 1.75, 0, { len: 1.6, tone: "exec" });
          }
          for (const px of [D.R.x0 + 0.4, D.R.x1 - 0.4]) {
            const r = { x0: px - 0.35, x1: px + 0.35, z0: zc - 1.2, z1: zc - 0.5 };
            if (D.place(r)) D.furnish("planter", px, zc - 0.85, 0, { kind: "tree", s: 1.2 });
          }
        },
      });
    } catch (e) { console.error("[island bank hall]", e); return null; }
  }
  /* ---- BEHIND THE LINE: the back office (a table for the staff, their
     lockers, files under the window) and the clock on the strip's wall ---- */
  function* dressBack(b, BP, K) {
    const FIT = CBZ.islandFit;
    if (!FIT || !FIT.dressSteps) return null;
    const room = { x0: BP.x0, x1: BP.xW - PT / 2, z0: BP.zS + 0.02, z1: BP.z1 };
    // the way through it, from its door to the cash room's, stays clear
    const keep = [
      { x0: BP.d2.c - 0.75, x1: BP.xW, z0: room.z0, z1: BP.d3.c + 0.6 },
    ];
    try {
      yield* FIT.dressSteps(b, {
        kind: "bank-office", K: K, room: room, keep: keep, lights: false,
        walls: [{ edge: "z1", mods: ["cabinets"], w: 0.96, d: 0.5, front: 0.7, max: 2 }],
        extra: function (D) {
          const R = D.R;
          // the staff's table and chairs in the middle of what is left
          const tz = (Math.max(BP.d3.c + 0.6, R.z0) + R.z1) / 2 - 0.2, tx = (R.x0 + R.x1) / 2;
          if (D.place({ x0: tx - 1.1, x1: tx + 1.1, z0: tz - 0.9, z1: tz + 0.9 })) D.furnish("table", tx, tz, 0, { seats: 4, len: 1.4, deep: 0.8 });
          // their lockers against the stair-side wall
          const lz = R.z1 - 1.2;
          if (D.place({ x0: R.x0, x1: R.x0 + 0.6, z0: lz - 0.7, z1: lz + 0.7 })) D.furnish("locker", R.x0 + 0.27, lz, Math.PI / 2, { n: 3 });
        },
      });
    } catch (e) { console.error("[island bank back office]", e); }
    // the strip: a clock on the secure wall over the walk
    const cx = (BP.d2.c + (BP.d2seg.ca != null ? BP.d2seg.ca : BP.d2.c + 2)) / 2;
    K.lbox(cx, FIT.ceil(b, 0) - 0.55, BP.sw0 - 0.02, 0.36, 0.36, 0.04, 0x2a2c30);
    K.lbox(cx, FIT.ceil(b, 0) - 0.55, BP.sw0 - 0.045, 0.3, 0.3, 0.01, 0xf2efe6);
    if (CBZ.clock && CBZ.clock.hang) CBZ.clock.hang({ group: b.group, x: cx, y: FIT.ceil(b, 0) - 0.55, z: BP.sw0 - 0.05, yaw: Math.PI, r: 0.15, d1: 0.004, d2: 0.007 });
    return null;
  }
  /* ---- THE CHEQUE CASHER'S FRONT (the loan shark's shop) ------------------
     Grim on purpose: grey vinyl, bare tube lights, the counter clad in steel
     with the thick glass framed in black mullions over it, speaker grilles
     and deal trays at each position, a camera in the corner, plastic chairs
     against the wall, the name over the glass. Behind it the cashier's side:
     filing cabinets, a wall of box files. */
  function* dressLoans(b, h) {
    const FIT = CBZ.islandFit;
    if (!FIT || !FIT.dress) return null;
    const R = FIT.room(b, 0), P = FIT.PAL;
    const front = { x0: R.x0, x1: R.x1, z0: R.z0, z1: Math.min(R.z1, h.zc - 0.32) };
    if (front.z1 - front.z0 < 2) return null;
    try {
      yield* FIT.dressSteps(b, {
        kind: "loans", room: front,
        floor: { col: 0x8a8a82, rect: front },
        lights: "tube",
        sign: h.name, signBg: "#1a1a1a", signFg: "#f2c230",
        signAt: { lx: (h.cx0 + h.cx1) / 2, lz: h.zc + 0.12, ly: FIT.ceil(b, 0) - 0.3, w: Math.min(2.6, (h.cx1 - h.cx0) * 0.6) },
        extra: function (D) {
          const K = D.K, y = D.y, len = h.cx1 - h.cx0;
          if (len > 1.4) {
            const cxm = (h.cx0 + h.cx1) / 2, zf = h.zc - 0.31;
            // the steel cladding and the kick
            K.lbox(cxm, y + 0.55, zf - 0.01, len, 1.0, 0.02, 0x7a7e84);
            K.lbox(cxm, y + 0.05, zf - 0.02, len, 0.1, 0.02, 0x2a2c30);
            // the glass's frame: black mullions every position, a head rail
            const n = Math.max(1, Math.round(len / 1.1));
            for (let i = 0; i <= n; i++) K.lbox(h.cx0 + len * i / n, y + 2.0, h.zc + 0.05, 0.07, 1.72, 0.08, 0x15171b);
            K.lbox(cxm, y + 2.88, h.zc + 0.05, len, 0.08, 0.1, 0x15171b);
            for (let i = 0; i < n; i++) {
              const x = h.cx0 + len * (i + 0.5) / n;
              K.lbox(x, y + 1.55, h.zc + 0.02, 0.12, 0.12, 0.02, 0x3a3d42);        // the speaker grille
              K.lbox(x, y + 1.13, h.zc - 0.2, 0.36, 0.04, 0.22, 0x8a9096);         // the deal tray
            }
          }
          // the camera in the corner, watching the door
          K.lbox(D.R.x1 - 0.2, D.ceil - 0.12, D.R.z0 + 0.25, 0.12, 0.1, 0.22, 0xe8e4da);
          K.lbox(D.R.x1 - 0.22, D.ceil - 0.06, D.R.z0 + 0.2, 0.04, 0.12, 0.04, 0xe8e4da);
          // plastic chairs along the stair-side wall
          for (let i = 0; i < 3; i++) {
            const z = D.R.z0 + 1.62 + i * 0.54;
            const r = { x0: D.R.x0, x1: D.R.x0 + 0.65, z0: z - 0.26, z1: z + 0.26 };
            if (z + 0.3 > D.R.z1 || !D.place(r)) continue;
            D.furnish("chair", D.R.x0 + 0.3, z, Math.PI / 2, { tone: { wood: 0x3a5a7a, frame: 0x8a9096, cloth: 0x3a5a7a } });
          }
        },
      });
      // the cashier's side: box files and cabinets on the office wall
      yield* FIT.dressSteps(b, {
        kind: "loans-back", room: { x0: R.x0, x1: h.cx1, z0: h.zc + 0.4, z1: h.zp - 0.08 }, lights: false,
        walls: [{ edge: "z1", mods: ["cabinets", FIT.MODS.shelf && function (D, Fr, a, w, d, o) { FIT.MODS.shelf(D, Fr, a, w, d, Object.assign({}, o, { style: "files", pal: P.paper, back: 0x8a8273 })); }], w: 1.0, d: 0.45, front: 0.6 }],
      });
    } catch (e) { console.error("[island loans front]", e); }
    return null;
  }
  // the island branches' drawers (the city's are city/bank.js's own list)
  const DRAWERS = [];
  function drawerHolds(dr) { return CBZ.cityTill && CBZ.cityTill.holds ? (CBZ.cityTill.holds(dr, {}).amount || 0) : 0; }

  /* ======================================================================
     THE LOAN SHARK — CBZ.loanShark
     ====================================================================== */
  const SHARK_NAMES = ["Sal", "Vinnie", "Benny", "Ray", "Lou", "Dino", "Frankie", "Marco"];
  const VIG_WEEK = 0.20;            // twenty a week, compounding
  const TERM_DAYS = 3;              // three days to pay (pace days)
  const REVISIT_DAYS = 0.7;         // a missed visit: they come back sooner than you'd like
  const SHARKS = {};                // key -> { name, dead, rec }
  function loans() { return (g.sharkLoans = g.sharkLoans || []); }
  function sharkKey(b) { return Math.round(b.ox) + "," + Math.round(b.oz); }
  function loanOf(key) { const L = loans(); for (const l of L) if (l.key === key && l.owed > 1) return l; return null; }
  function owedNow(l) { return Math.ceil(l.owed); }
  function creditCap() { return Math.min(25000, 2000 + Math.round((g.sharkRepaid || 0) * 0.5)); }
  function overdue(l) { return l.owed > 1 && pace() > l.due; }
  function sharkTick(dtPace) {
    const L = loans();
    for (let i = L.length - 1; i >= 0; i--) {
      const l = L[i];
      const S = SHARKS[l.key];
      // the man you owe is dead: so is the debt
      if (S && S.dead) { L.splice(i, 1); continue; }
      if (l.owed <= 1) { L.splice(i, 1); continue; }
      if (dtPace > 0) l.owed *= Math.pow(1 + VIG_WEEK, dtPace / 7);
    }
  }
  function borrow(key, name, amt, shark) {
    if (loanOf(key)) return false;
    amt = Math.max(100, Math.round(amt));
    const now = pace();
    loans().push({ key: key, shark: name, principal: amt, owed: amt, t0: now, due: now + TERM_DAYS, next: now + TERM_DAYS, stage: 0, visits: 0 });
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(amt); else g.cash = (g.cash | 0) + amt;
    if (CBZ.sfx) CBZ.sfx("coin");
    say(shark, "Twenty a week. Three days.");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  function payLoan(l, amt, who) {
    if (!l) return 0;
    amt = Math.min(Math.max(0, Math.floor(amt)), g.cash | 0, owedNow(l));
    if (amt <= 0) return 0;
    if (CBZ.city && CBZ.city.spend) { if (!CBZ.city.spend(amt)) return 0; } else g.cash = (g.cash | 0) - amt;
    l.owed -= amt;
    g.sharkRepaid = (g.sharkRepaid || 0) + amt;
    if (CBZ.sfx) CBZ.sfx("coin");
    if (l.owed <= 1) {
      l.owed = 0;
      const L = loans(), i = L.indexOf(l); if (i >= 0) L.splice(i, 1);
      if (who) say(who, l.stage > 0 ? "We're square." : "Pleasure.");
    } else {
      // part of it buys a day
      l.next = Math.max(l.next, pace() + REVISIT_DAYS);
      if (who) say(who, "That's a start.");
    }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return amt;
  }
  CBZ.loanShark = {
    loans: function () { return loans().map(function (l) { return { shark: l.shark, owed: owedNow(l), principal: l.principal, due: l.due, overdue: overdue(l), stage: l.stage }; }); },
    owed: function () { let s = 0; for (const l of loans()) s += owedNow(l); return s; },
    inDefault: function () { for (const l of loans()) if (overdue(l)) return true; return false; },
    creditCap: creditCap,
    VIG_WEEK: VIG_WEEK, TERM_DAYS: TERM_DAYS,
    // the save (world/isles_save.js): the book as plain data, and back. The
    // vig runs on the pace clock, which the save restores, so a debt grows by
    // the time played and never by the time the game was shut.
    snapshot: function () {
      return { repaid: +g.sharkRepaid || 0, loans: loans().filter(function (l) { return l.owed > 1; }).map(function (l) {
        return { key: l.key, shark: l.shark, principal: l.principal, owed: l.owed, t0: l.t0, due: l.due, next: l.next, stage: l.stage | 0, visits: l.visits | 0 };
      }) };
    },
    // moved: the slice is from before the island towns were re-planned
    // (world/isles_save.js TOWN): fitLoans hands each debt to its island's shark
    restore: function (s, moved) {
      const out = [];
      for (const l of (s && Array.isArray(s.loans) ? s.loans : [])) {
        if (!l || typeof l.key !== "string" || !(+l.owed > 1) || !isFinite(+l.owed) || !isFinite(+l.due)) continue;
        out.push({ key: l.key, shark: String(l.shark || ""), principal: +l.principal || +l.owed, owed: +l.owed, t0: +l.t0 || 0,
          due: +l.due, next: isFinite(+l.next) ? +l.next : +l.due, stage: l.stage | 0, visits: l.visits | 0, moved: !!moved });
      }
      g.sharkLoans = out;
      g.sharkRepaid = s && isFinite(+s.repaid) ? +s.repaid : 0;
      _lastPace = null;
    },
  };

  function* fitLoans(b, lot) {
    const IV = CBZ.islandVenue;
    IV.clear(b, 0);
    const F = IV.floor(b, 0), L = F.local, fy = F.yLocal;
    const lb = lot.building.lbox;
    const V = venue("loans", b, F);
    const key = sharkKey(b);
    let name = SHARK_NAMES[(h01(b, "shark") * SHARK_NAMES.length) | 0];
    // a debt saved before the island towns were re-planned is keyed to where
    // his office stood then: the shark on the same island is the man you owe
    // (world/isles_save.js TOWN), and he keeps his name
    for (const l of loans()) {
      if (!l.moved) continue;
      const c = String(l.key).split(","), ox = +c[0], oz = +c[1];
      if (!(Math.hypot(ox - b.ox, oz - b.oz) < 900)) continue;
      l.key = key; l.moved = false;
      if (l.shark) name = l.shark;
    }
    const S = SHARKS[key] = SHARKS[key] && !SHARKS[key].dead ? SHARKS[key] : { name: name, dead: false };
    S.name = name;
    // where the stair strip ends (the room starts there)
    let xs = L.x0;
    for (const q of F.keepOut) if (q.why === "stairs" || q.why === "lift") xs = Math.max(xs, Math.min(q.x1, 0));
    const made = { safes: [] };

    // ---- THE COUNTER: cheques cashed behind glass to the ceiling, a pass at its +x end
    const zc = L.z0 + 3.0;
    const cx0 = Math.max(xs + 0.15, L.x0 + 0.2), cx1 = L.x1 - 1.3;
    let clerk = null;
    if (cx1 - cx0 > 1.4) {
      const cxm = (cx0 + cx1) / 2, len = cx1 - cx0;
      lb(cxm, fy + 0.55, zc, len, 1.1, 0.6, 0x6e6a60, { solid: true });
      lb(cxm, fy + 1.12, zc, len + 0.04, 0.05, 0.66, 0x9a9488);
      pane(b, F, cxm, fy + 1.15 + 0.85, zc + 0.05, len, 1.7, 0.05, true);
      lb(cxm, fy + 1.16, zc - 0.31, 0.5, 0.03, 0.12, 0x2a2d31);          // the pass tray
      claim(b, 0, { x0: cx0, x1: cx1, z0: zc - 0.35, z1: zc + 0.35 });
      clerk = post(b, cxm, zc + 0.7, Math.PI, { venue: V, job: "cashier" });
      makeTill(b, F, cxm + 0.6, fy + 1.15, zc + 0.12, 800 + h01(b, "loanstill") * 2400, "cash drawer", clerk, [0, 1]);
    }

    // ---- THE BACK OFFICE: a wall across the shop with a doorway, his desk, his muscle
    const zp = L.z0 + (L.z1 - L.z0) * 0.55;
    const wallH = Math.min(3.0, (CBZ.islandBuilding && CBZ.islandBuilding.FH ? CBZ.islandBuilding.FH : 3.2) - 0.15);
    const dw = 1.1, dX = L.x1 - 0.9;            // the office door, at the +x end
    const wx0 = Math.max(xs + 0.05, L.x0), wx1 = dX - dw / 2;
    if (wx1 - wx0 > 0.4) lb((wx0 + wx1) / 2, fy + wallH / 2, zp, wx1 - wx0, wallH, 0.14, 0x8a8273, { solid: true, los: true });
    if (L.x1 - (dX + dw / 2) > 0.05) lb((dX + dw / 2 + L.x1) / 2, fy + wallH / 2, zp, L.x1 - (dX + dw / 2), wallH, 0.14, 0x8a8273, { solid: true, los: true });
    lb(dX, fy + 2.15 + (wallH - 2.15) / 2, zp, dw, wallH - 2.15, 0.14, 0x8a8273);
    claim(b, 0, { x0: wx0, x1: L.x1, z0: zp - 0.15, z1: zp + 0.15 });
    // the desk across the office, facing the door wall
    const ofz0 = zp + 0.15, ofz1 = L.z1;
    const deskX = Math.max(wx0 + 1.2, (Math.max(wx0, xs) + L.x1) / 2 - 0.3), deskZ = ofz0 + (ofz1 - ofz0) * 0.62;
    lb(deskX, fy + 0.38, deskZ, 1.7, 0.76, 0.8, 0x3b2a1f, { solid: true });
    lb(deskX - 0.5, fy + 0.8, deskZ, 0.28, 0.06, 0.2, 0x1e7a44);          // a stack on the desk
    lb(deskX + 0.4, fy + 0.85, deskZ + 0.1, 0.3, 0.16, 0.22, 0x23262b);   // the phone, the ledger
    lb(deskX, fy + 0.3, deskZ - 1.05, 0.5, 0.6, 0.5, 0x5b2c2a);           // the chair you sit in
    claim(b, 0, { x0: deskX - 0.9, x1: deskX + 0.9, z0: deskZ - 1.35, z1: deskZ + 0.45 });
    const shark = post(b, deskX, deskZ + 0.75, Math.PI, { venue: V, job: "loan shark", name: name });
    S.rec = shark;
    post(b, dX - 0.2, zp + 0.8, -Math.PI / 2, { venue: V, job: "muscle", armed: true, hp: 160 });
    post(b, Math.min(L.x1 - 0.5, deskX + 1.5), deskZ + 0.2, Math.PI, { venue: V, job: "muscle", armed: true, hp: 160 });
    // his strongbox, in the office corner
    const sf = placeSafe(b, { grade: "office", k: 0, of: 20000 + h01(b, "sharkbox") * 40000, name: name + "'s safe", venue: V.kind, zMin: zp + 0.6 });
    if (sf) made.safes.push(sf);
    if (late()) yield 0;
    yield* dressLoans(b, { zc: zc, cx0: cx0, cx1: cx1, zp: zp, name: name });
    const st = F.toWorld(deskX, deskZ - 1.0);
    SHARK_DESKS.push({ x: st.x, y: F.y, z: st.z, key: key, name: name, rec: shark, V: V });
    b._safeDone = true;
    return function () {
      dropVenue(V);
      for (const s2 of made.safes) if (CBZ.citySafeDrop) CBZ.citySafeDrop(s2);
      for (let i = SHARK_DESKS.length - 1; i >= 0; i--) if (SHARK_DESKS[i].key === key) SHARK_DESKS.splice(i, 1);
      if (S.rec === shark) S.rec = null;
    };
  }
  const SHARK_DESKS = [];
  // his death is the end of the debt (the post layer marks a shot man lost)
  function sharkWatch() {
    for (const k in SHARKS) {
      const S = SHARKS[k];
      if (S.rec && S.rec.ps && S.rec.ps.lost && !S.dead) S.dead = true;
    }
  }

  /* ---- THE COLLECTORS: the city's demand ladder, mood "debt" -------------
     Two (then three, one armed) of the island's people sent out to you. Each
     is on CBZ.cityLadder's "rob" kind with the tab as his take: he walks up,
     asks for it by name, warns, and beats it out of you (the ladder's act:
     the city's ped combat, and the pockets of a man on the floor). Paying is
     the ladder's own decision on him ("Pay $N"). Whatever ends up in their
     pockets comes off the debt. */
  const CREW = [];          // { ped, loan, cash0, lead, t, done }
  function collectorsOut(l) { for (const c of CREW) if (c.loan === l) return true; return false; }
  function pickSpawn(minD, maxD) {
    const A = CBZ.surv && CBZ.surv.arena, p = P();
    if (!A || !A.randomPoint || !p) return null;
    let best = null, bd = 1e9;
    for (let i = 0; i < 40; i++) {
      let q = null;
      try { q = A.randomPoint(0, A.radius * 0.85); } catch (e) { q = null; }
      if (!q) continue;
      const d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z);
      if (d < minD || d > maxD) continue;
      const y = A.groundHeightAt ? A.groundHeightAt(q.x, q.z) : 0;
      if (y < 0.4) continue;                       // not in the sea
      if (!unseen(q.x, y, q.z)) continue;
      if (Math.abs(d - (minD + maxD) / 2) < bd) { bd = Math.abs(d - (minD + maxD) / 2); best = q; }
    }
    return best;
  }
  function crewLadder(c) {
    const l = c.loan;
    if (!CBZ.cityLadder || c.ped.dead) return null;
    if (c.lead) c.want = wantOf(l);
    return CBZ.cityLadder.begin(c.ped, "rob", {
      mood: "debt", armed: !!c.ped.armed, hard: l.stage >= 1, leaveR: 0, silent: !c.lead,
      patience: [60, 4.5, 3.5], take: Math.max(10, owedNow(l)),
      lines: { demand: c.want ? [askFor(c.want)] : ["You owe " + l.shark + ".", l.shark + " wants his money."] },
    });
  }

  /* ---- WHEN THE CASH IS NOT ENOUGH: THE CAR, THEN THE FLAT ----------------
     Behind for the second visit and on, they want property: a car of yours
     first (g.isleCars, world/island_dealers.js), then your flat (g.isleHomes,
     world/island_homes.js). The lead asks for the keys. Handing them over is
     the decision on him ("Give the keys", beside "Pay $N"); refuse and you
     get the beating, and they take them anyway. A car of yours that is
     standing near is driven off by him in front of you (one that is not is
     simply gone from your list); the flat's lock is changed (its door no
     longer opens for you) and what you kept in its wardrobe goes with it.
     A piece comes off the debt at half what it is worth. Paying the loan off
     is the end of it. */
  const KEY_STAGE = 2;
  function askFor(want) { return want === "car" ? "Keys." : "Keys to the flat."; }
  function islandNow() { const A = CBZ.surv && CBZ.surv.arena; return A ? (A.id || null) : null; }
  function carLive(c) { return !!(c && !c._scrapped && !c.dead && (CBZ.cityCars || []).indexOf(c) >= 0); }
  function carValue(r) {
    const E = CBZ.cityEcon, m = E && E.carByName && r && r.model ? E.carByName(r.model) : null;
    return (m && +m.value) || 4000;
  }
  function carToTake() {
    const L = g.isleCars;
    if (!L || !L.length) return null;
    const id = islandNow(), p = P();
    let best = null, bs = -1;
    for (const r of L) {
      if (!r || (r.car && r.car.player)) continue;                 // not out from under you
      // the one standing near first (they drive it away), else the dearest
      const near = !!(p && carLive(r.car) && r.island === id && Math.hypot(r.car.pos.x - p.pos.x, r.car.pos.z - p.pos.z) < 160);
      const s = (near ? 1e9 : 0) + carValue(r);
      if (s > bs) { bs = s; best = r; }
    }
    return best;
  }
  function inFlat(F) {
    const p = P(), B = F && F.flat && F.flat.box;
    return !!(p && B && p.pos.x > B.minX && p.pos.x < B.maxX && p.pos.z > B.minZ && p.pos.z < B.maxZ && p.pos.y > B.y0 && p.pos.y < B.y1);
  }
  function flatToTake() {
    const H = g.isleHomes;
    if (!H) return null;
    const standing = CBZ.islandHomes && CBZ.islandHomes.flats ? CBZ.islandHomes.flats() : [];
    let best = null;
    for (const k in H) {
      const r = H[k];
      if (!r || (r.mode !== "own" && r.mode !== "rent")) continue;
      let F = null;
      for (const f of standing) if (f.key === k) { F = f; break; }
      if (F && inFlat(F)) continue;                                // never locking you in
      if (!best || (r.mode === "own" && best.r.mode !== "own")) best = { key: k, r: r, F: F };
    }
    return best;
  }
  function wantOf(l) {
    if ((l.stage | 0) < KEY_STAGE) return null;
    if (carToTake()) return "car";
    if (flatToTake()) return "flat";
    return null;
  }
  function credit(l, v) {
    if (!(v > 0)) return;
    l.owed -= v;
    if (l.owed <= 1) { l.owed = 0; const L = loans(), k = L.indexOf(l); if (k >= 0) L.splice(k, 1); }
    else for (const o of CREW) if (o.loan === l && o.ped._ladder) o.ped._ladder.take = Math.max(10, owedNow(l));
  }
  function takeCar(l, ped) {
    const r = carToTake();
    if (!r) return false;
    const L = g.isleCars, i = L.indexOf(r);
    if (i >= 0) L.splice(i, 1);
    credit(l, carValue(r) * 0.5);
    const c = r.car;
    if (carLive(c)) {
      c._playerOwned = false; c.owned = false; c.stolen = false; c._forSale = null; c._islandSpot = null;
      c._repo = true;
      if (!repoDrive(ped, c)) REPO_CARS.push(c);                 // nobody to drive it: it goes where nobody sees
    }
    note("They took the car.", 2.6);
    return true;
  }
  function takeFlat(l) {
    const f = flatToTake();
    if (!f) return false;
    const r = f.r, S = r.stash || {};
    const worth = r.mode === "own" ? ((f.F && f.F.price) || 20000) * 0.5 : 0;
    credit(l, worth + (+S.cash || 0) + ((S.guns && S.guns.length) || 0) * 150);
    r.mode = null; r.seized = true; r.paidTo = 0;
    r.seizedDay = CBZ.dayCount ? CBZ.dayCount() : 0;     // off the market a while (world/island_homes.js offMarket)
    r.stash = { cash: 0, guns: [] };
    note("They took the flat.", 2.6);
    return true;
  }
  function seizeProperty(c) {
    const w = c.want;
    c.want = null;
    if (w === "car") return takeCar(c.loan, c.ped);
    if (w === "flat") return takeFlat(c.loan);
    return false;
  }
  // "Give the keys": the decision on the man who asked for them
  function giveKeys(ped) {
    let c = null;
    for (const o of CREW) if (o.ped === ped && o.lead && !o.done) { c = o; break; }
    if (!c || !c.want || c.taken) return false;
    c.taken = true;
    const l = c.loan;
    if (!seizeProperty(c)) return false;
    for (const o of CREW) if (o.loan === l && o.ped._ladder) o.ped._ladder.paid = true;
    return true;
  }

  /* ---- THE REPO: the lead walks to your car, gets in and drives it away --
     His own legs to the driver's door (the controlled path, CBZ.leave's way
     of walking a city ped), the driver's seat (npcLife.attach on the car's
     seat placement), then the car steered away from you by the same loop
     giglife.js / boarding.js drive with (road null: the ambient traffic AI
     leaves it alone; the shared wall resolver). Car and man leave the world
     only where nobody sees them. */
  const REPO = [];          // { ped, car, phase, t, nudge, dest, off }
  const REPO_CARS = [];     // seized cars with no driver: scrapped unseen
  function repoDrive(ped, car) {
    const p = P();
    if (!ped || ped.dead || ped._repo || !car || car.player || !p) return false;
    if (Math.hypot(car.pos.x - ped.pos.x, car.pos.z - ped.pos.z) > 160) return false;
    const R = { ped: ped, car: car, phase: "walk", t: 0, nudge: 0, dest: null, off: 0 };
    ped._repo = R;
    REPO.push(R);
    return true;
  }
  function driverDoor(car) {
    // the driver sits on the car's +x (LHD); +x in the world is (cos h, -sin h)
    const h = car.heading || 0;
    return { x: car.pos.x + Math.cos(h) * 1.6, z: car.pos.z - Math.sin(h) * 1.6 };
  }
  function awayPoint(car) {
    const A = CBZ.surv && CBZ.surv.arena, p = P();
    let best = null, bd = -1;
    for (let i = 0; i < 24 && A && A.randomPoint; i++) {
      let q = null;
      try { q = A.randomPoint(0, A.radius * 0.8); } catch (e) { q = null; }
      if (!q || (A.groundHeightAt && A.groundHeightAt(q.x, q.z) < 0.4)) continue;
      const d = p ? Math.hypot(q.x - p.pos.x, q.z - p.pos.z) : 0;
      if (d > bd) { bd = d; best = { x: q.x, z: q.z }; }
    }
    if (best) return best;
    let hx = p ? car.pos.x - p.pos.x : 1, hz = p ? car.pos.z - p.pos.z : 0;
    const L = Math.hypot(hx, hz) || 1;
    return { x: car.pos.x + hx / L * 300, z: car.pos.z + hz / L * 300 };
  }
  function seatOff(ped, car) {
    try { if (ped._npcAttached && CBZ.npcLife && CBZ.npcLife.detach) CBZ.npcLife.detach(ped, {}); } catch (e) {}
    ped._aboard = false; ped.inCar = null;
    const d = driverDoor(car), A = CBZ.surv && CBZ.surv.arena;
    if (ped.pos) ped.pos.set(d.x, A && A.groundHeightAt ? A.groundHeightAt(d.x, d.z) : car.pos.y, d.z);
    if (ped.char) ped.char.sitting = false;
  }
  function repoEnd(R, gone) {
    const i = REPO.indexOf(R);
    if (i >= 0) REPO.splice(i, 1);
    const ped = R.ped, car = R.car;
    if (ped && ped._repo === R) ped._repo = null;
    if (car && car.npcDriver === ped) { car.npcDriver = null; car.ai = false; car.v = 0; car.vx = car.vz = 0; }
    if (gone) {
      if (ped && CBZ.cityPeds.indexOf(ped) >= 0) { if (ped.inCar) seatOff(ped, car); despawn(ped); }
      if (carLive(car) && !car.player) CBZ.cityScrapCar(car);
      return;
    }
    // it did not come off (he was shot, you took the wheel): the car stays
    // where it is, his now, and he is the street's
    if (ped && ped.inCar && car) seatOff(ped, car);
    if (ped) ped.controlled = false;
    if (ped && !ped.dead && CBZ.cityPeds.indexOf(ped) >= 0 && CBZ.leave && CBZ.leave.go) CBZ.leave.go(ped, { remove: despawn, tag: "isle:collector" });
    if (car) car._repo = false;
  }
  function repoTick(dt) {
    const p = P();
    for (let i = REPO.length - 1; i >= 0; i--) {
      const R = REPO[i], ped = R.ped, car = R.car;
      if (!carLive(car)) { repoEnd(R, true); continue; }
      if (!ped || ped.dead || CBZ.cityPeds.indexOf(ped) < 0 || car.player || car.dead) { repoEnd(R, false); continue; }
      R.t += dt;
      if (R.phase === "walk") {
        const d = driverDoor(car), dist = Math.hypot(ped.pos.x - d.x, ped.pos.z - d.z);
        const hid = unseen(ped.pos.x, ped.pos.y, ped.pos.z) && unseen(d.x, car.pos.y, d.z);
        // looked at, he gets in by its door (city/boarding.js) and the seat is his when he sits in it
        if (ped._cbzArc) continue;
        const sat = !!(ped._cbzSeat && ped._cbzSeat.veh === car);
        if (!sat && dist < 6 && !hid && (R.doors | 0) < 2 && CBZ.boarding && CBZ.boarding.board) {
          R.doors = (R.doors | 0) + 1; ped.path = null; let goes = false;
          try { goes = !!CBZ.boarding.board(ped, car, { slot: "driver", role: "driver" }); } catch (e) { goes = false; }
          if (goes) continue;
        }
        if (sat || dist < 1.3 || (R.t > 25 && hid)) {
          ped._cbzSeat = null;
          const seat = CBZ.carSeatPlacement ? CBZ.carSeatPlacement(car, "driver") : null;
          let ok = false;
          if (seat && CBZ.npcLife && CBZ.npcLife.attach) { try { ok = !!CBZ.npcLife.attach(ped, seat.parent, seat.anchor); } catch (e) { ok = false; } }
          if (!ok) { repoEnd(R, false); REPO_CARS.push(car); continue; }
          ped._aboard = true; ped.inCar = car; ped.controlled = true; ped.state = "idle"; ped.path = null;
          car.npcDriver = ped; car.ai = true; car.road = null; car.pullover = 0;
          car._parkX = car._parkZ = car._parkH = null; car._terrY = car._terrPitch = car._terrRoll = null;
          const A = CBZ.surv && CBZ.surv.arena;
          R.off = car.group ? car.group.position.y - (A && A.groundHeightAt ? A.groundHeightAt(car.pos.x, car.pos.z) : car.group.position.y) : 0;
          R.dest = awayPoint(car); R.phase = "drive"; R.t = 0;
          continue;
        }
        if (R.t > 50) { repoEnd(R, false); REPO_CARS.push(car); continue; }
        if ((R.nudge -= dt) <= 0) {
          R.nudge = 0.6;
          ped.controlled = true; ped.staffPost = null; ped.rage = null; ped.vendor = false;
          ped.path = [{ x: d.x, z: d.z }]; ped.finalGoal = { x: d.x, z: d.z };
          if (ped.target && ped.target.set) ped.target.set(d.x, 0, d.z);
          ped.state = "walk"; ped.pause = 0;
        }
        continue;
      }
      // ---- driving it away
      const dx = R.dest.x - car.pos.x, dz = R.dest.z - car.pos.z, dist = Math.hypot(dx, dz);
      const far = !p || Math.hypot(car.pos.x - p.pos.x, car.pos.z - p.pos.z) > 45;
      if (R.t > 2 && far && unseen(car.pos.x, car.pos.y, car.pos.z)) { repoEnd(R, true); continue; }
      const want = dist < 8 ? 0 : (dist < 20 ? dist * 0.6 : 11);
      if (CBZ.lerpAngle) car.heading = CBZ.lerpAngle(car.heading || 0, Math.atan2(dx, dz), 1 - Math.pow(0.0009, dt));
      else car.heading = Math.atan2(dx, dz);
      car.v = Math.max(0, (car.v || 0) + Math.max(-22 * dt, Math.min(9 * dt, want - (car.v || 0))));
      car.vx = Math.sin(car.heading) * car.v; car.vz = Math.cos(car.heading) * car.v;
      car.pos.x += car.vx * dt; car.pos.z += car.vz * dt;
      if (CBZ.cityCollideVehicle) { try { CBZ.cityCollideVehicle(car); } catch (e) {} }
      const A = CBZ.surv && CBZ.surv.arena;
      const gy = A && A.groundHeightAt ? A.groundHeightAt(car.pos.x, car.pos.z) : null;
      if (car.group) {
        car.group.position.set(car.pos.x, gy != null ? gy + R.off : car.group.position.y, car.pos.z);
        car.group.rotation.y = car.heading;
      }
      if (gy != null) car.pos.y = gy + R.off;
      // there and still in sight: a new way to go
      if (dist < 8) R.dest = awayPoint(car);
    }
    for (let i = REPO_CARS.length - 1; i >= 0; i--) {
      const c = REPO_CARS[i];
      if (!carLive(c) || !c._repo) { REPO_CARS.splice(i, 1); continue; }
      if (c.player) { c._repo = false; REPO_CARS.splice(i, 1); continue; }   // you took it back: a stolen car now
      const far = !p || Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) > 30;
      if (far && unseen(c.pos.x, c.pos.y, c.pos.z)) { REPO_CARS.splice(i, 1); CBZ.cityScrapCar(c); }
    }
  }
  function sendCrew(l) {
    const p = P(), PP = CBZ.islandPeople;
    if (!p || p.dead || p.driving || !PP || !PP.spawnAt) return false;
    const n = l.stage >= 2 ? 3 : 2;
    let sent = 0;
    for (let i = 0; i < n; i++) {
      const q = pickSpawn(28, 75);
      if (!q) break;
      const armed = l.stage >= 2 && i === 0;
      let ped = null;
      try { ped = PP.spawnAt(q.x, q.z, { job: "collector", archetype: "thug", aggr: 0.8, armed: armed, weapon: armed ? "Pistol" : null }); } catch (e) { ped = null; }
      if (!ped) break;
      ped._venueStaff = "collector"; ped.job = "collector";
      const c = { ped: ped, loan: l, cash0: ped.cash || 0, lead: i === 0, t: 0, said: false, done: false };
      CREW.push(c);
      if (!crewLadder(c)) { despawn(ped); CREW.pop(); break; }
      sent++;
    }
    if (sent) { l.visits++; l.next = pace() + REVISIT_DAYS; }
    return sent > 0;
  }
  // the most a man carries that they can sell: his best item
  function seizeItem() {
    const inv = g.cityInv, E = CBZ.cityEcon;
    if (!inv || !E || !E.ITEMS) return null;
    let best = null, bv = 0;
    for (const n in inv) {
      if ((inv[n] | 0) <= 0) continue;
      const it = E.ITEMS[n];
      const v = it ? (+it.price || +it.value || 0) : 0;
      if (v > bv) { bv = v; best = n; }
    }
    if (!best || bv < 50) return null;
    let gone = false;
    if (E.take) { try { gone = E.take(best, 1) !== false; } catch (e) { gone = false; } }
    if (!gone) inv[best] = Math.max(0, (inv[best] | 0) - 1);
    return { name: best, value: bv };
  }
  function crewLeave(c) {
    if (c.done) return;
    c.done = true;
    const ped = c.ped;
    if (CBZ.cityLadder && ped._ladder) { try { CBZ.cityLadder.cancel(ped); } catch (e) {} }
    if (ped.dead) return;
    ped.rage = null;
    if (ped._repo) return;                 // he is leaving in your car (repoTick)
    if (CBZ.leave && CBZ.leave.go) CBZ.leave.go(ped, { remove: despawn, tag: "isle:collector" });
  }
  function crewTick(dt) {
    const p = P();
    for (let i = CREW.length - 1; i >= 0; i--) {
      const c = CREW[i], ped = c.ped, l = c.loan;
      if (!ped || CBZ.cityPeds.indexOf(ped) < 0) { CREW.splice(i, 1); continue; }
      c.t += dt;
      // what is in his pockets now that was not when he came is yours, paid
      const got = Math.max(0, (ped.cash || 0) - c.cash0);
      if (got > 0) {
        c.cash0 = ped.cash || 0;
        l.owed -= got;
        g.sharkRepaid = (g.sharkRepaid || 0) + got * 0.5;
        if (l.owed <= 1) { l.owed = 0; const L = loans(), k = L.indexOf(l); if (k >= 0) L.splice(k, 1); }
        else for (const o of CREW) if (o.loan === l && o.ped._ladder) o.ped._ladder.take = Math.max(10, owedNow(l));
      }
      if (ped.dead) {
        // you fought them off: the rest go for you, and the next crew comes harder
        CREW.splice(i, 1);
        l.stage = Math.max(l.stage, 2);
        for (const o of CREW) if (o.loan === l && !o.done && !o.ped.dead) fightNow(o.ped);
        continue;
      }
      if (c.done) { if (c.t > 120) CREW.splice(i, 1); continue; }
      if (!p || p.dead || !(l.owed > 1) || loans().indexOf(l) < 0) {
        if (c.lead && p && !p.dead) say(ped, "We're done here.");
        crewLeave(c); continue;
      }
      // he says it to your face, not from across the street
      const d = Math.hypot(p.pos.x - ped.pos.x, p.pos.z - ped.pos.z);
      if (c.lead && !c.said && d < 3.2) { c.said = true; say(ped, c.want ? askFor(c.want) : "You owe " + l.shark + "."); }
      const e = ped._ladder;
      if (e) {
        // one paid, they all were
        if (e.paid) for (const o of CREW) if (o.loan === l && o.ped._ladder) o.ped._ladder.paid = true;
        continue;
      }
      // the ladder is over: a beating goes through your pockets (the ladder's
      // own after-act), then they take what you carry and go
      if (ped.rage && c.t < 90) continue;
      if (!c.taken && c.lead && l.owed > 1 && l.stage >= 1 && ped.rage == null && c.t > 4) {
        c.taken = true;
        // the keys they asked for, else the best thing in your pockets
        if (!(c.want && seizeProperty(c))) {
          const it = seizeItem();
          if (it) { l.owed -= it.value * 0.5; note("They took your " + it.name + ".", 2.6); }
        }
      }
      l.stage++;
      l.next = pace() + REVISIT_DAYS;
      if (c.lead && l.owed > 1) say(ped, "Same time next week.");
      crewLeave(c);
    }
  }
  let _lastPace = null;
  CBZ.onUpdate(41.7, function (dt) {
    if (!econOn() || g.state !== "playing") return;
    const now = pace();
    const dp = _lastPace == null ? 0 : Math.max(0, Math.min(1, now - _lastPace));
    _lastPace = now;
    sharkWatch();
    sharkTick(dp);
    if (!isles()) return;
    crewTick(Math.min(0.1, dt || 0));
    if (REPO.length || REPO_CARS.length) repoTick(Math.min(0.1, dt || 0));
    // a loan past its day, and nobody has come yet: they come
    const p = P();
    if (!p || p.dead) return;
    for (const l of loans()) {
      if (!overdue(l) || collectorsOut(l) || now < l.next) continue;
      if (!sendCrew(l)) l.next = now + 0.1;
      break;
    }
  });

  /* ======================================================================
     THE FIT-OUTS, registered with world/island_venue.js
     ====================================================================== */
  function wireFits() {
    const IV = CBZ.islandVenue;
    if (!IV || !IV.on || wireFits.done) return !!wireFits.done;
    wireFits.done = true;
    IV.on("bank", function (b, lot) { return fitBank(b, lot); });
    IV.on("loans", function (b, lot) { return fitLoans(b, lot); });
    // the vault every other place keeps, after its own fit-out
    IV.on("*", function (b) {
      const out = [];
      if (!b._safeDone && b.group && b.interior) {
        const spec = SAFE_OF[b.use] || SAFE_DEFAULT;
        const k = storeyOf(b, spec[3]);
        const of = spec[1] + h01(b, "safe$") * (spec[2] - spec[1]);
        const sf = placeSafe(b, { grade: spec[0], k: k, of: of, name: spec[4] });
        if (!sf && k !== 0) placeSafe(b, { grade: spec[0], k: 0, of: of, name: spec[4] });
      }
      if (!(b._tills && b._tills.length) && TRADE_USES[b.use] && !IV.has(b.use) && b.interior) placeTillCounter(b);
      return function () {
        for (const sf of (b._safes || [])) if (CBZ.citySafeDrop) CBZ.citySafeDrop(sf);
        b._safes = null; b._safeDone = false; b._tills = null; b._moneyRects = null;
        for (let i = TILLS.length - 1; i >= 0; i--) if (TILLS[i].b === b) TILLS.splice(i, 1);
        void out;
      };
    });
    // the hooks other venues call to put theirs exactly where they want them
    IV.safe = function (b, o) { return placeSafe(b, o || {}); };
    IV.till = function (b, o) {
      o = o || {};
      const F = IV.floor(b, o.k | 0);
      // a shop's register holds what it takes in a day: a few hundred dollars
      const of = o.of || (150 + h01(b, "till$") * 550);
      return makeTill(b, F, o.lx || 0, o.ly != null ? o.ly : F.yLocal + 1.05, o.lz || 0, of, o.name || (b.name ? b.name + " register" : "register"), o.clerk || null, o.draw);
    };
    return true;
  }
  if (!wireFits()) CBZ.onUpdate(0.5, function () { wireFits(); });

  /* ======================================================================
     THE VERBS (city/interactions.js fixtures, islands only): decisions
     ====================================================================== */
  const _out = [];
  function nearList(arr, ctx, px, pz, r) {
    if (g.mode === "city" || !arr.length) return null;
    const py = ctx && ctx.pos ? ctx.pos.y : (P() ? P().pos.y : 0);
    _out.length = 0;
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      if (f.y != null && Math.abs(f.y - py) > 2.2) continue;
      if (Math.abs(f.x - px) > r || Math.abs(f.z - pz) > r) continue;
      _out.push(f);
    }
    return _out.length ? _out.slice() : null;
  }
  let verbsWired = false;
  function wireVerbs() {
    const I = CBZ.interactions;
    if (verbsWired || !I || !I.registerFixtures) return;
    verbsWired = true;
    // ---- the shark's collector asking for your keys: handing them over is a decision
    if (I.register) I.register("ped", {
      id: "collector-keys", slot: "i", prio: 94,
      canShow: function (p) {
        if (!p || !p._ladder || p.dead) return false;
        for (const o of CREW) if (o.ped === p && o.lead && !o.done && o.want && !o.taken) return true;
        return false;
      },
      label: function () { return "Give the keys"; },
      onSelect: function (p) { giveKeys(p); },
    });
    // ---- the loan shark's desk
    I.registerFixtures({
      id: "loan-shark", thumb: true, kind: "loan-shark", prio: 9, islands: true,
      list: function (ctx, px, pz) { return nearList(SHARK_DESKS, ctx, px, pz, 4); },
      reach: function () { return 2.6; }, dot: function () { return 0.4; },
      name: function (d) { return d.name; },
      verbs: [
        { id: "shark-borrow-s", slot: "e", prio: 6, campaignSafe: true,
          label: function () { return "Borrow " + fmt$(500); },
          canShow: function (d) { return sharkHere(d) && !loanOf(d.key); },
          onSelect: function (d) { borrow(d.key, d.name, 500, body(d.rec)); } },
        { id: "shark-borrow-m", slot: "i", prio: 5,
          label: function () { return "Borrow " + fmt$(2000); },
          canShow: function (d) { return sharkHere(d) && !loanOf(d.key) && creditCap() >= 2000; },
          onSelect: function (d) { borrow(d.key, d.name, 2000, body(d.rec)); } },
        { id: "shark-borrow-l", slot: "j", prio: 4,
          label: function () { return "Borrow " + fmt$(creditCap()); },
          canShow: function (d) { return sharkHere(d) && !loanOf(d.key) && creditCap() > 2000; },
          onSelect: function (d) { borrow(d.key, d.name, creditCap(), body(d.rec)); } },
        { id: "shark-pay", slot: "e", prio: 8,
          label: function (d) { const l = loanOf(d.key); return "Pay " + fmt$(l ? owedNow(l) : 0); },
          canShow: function (d) { const l = loanOf(d.key); return sharkHere(d) && !!l && (g.cash | 0) >= owedNow(l); },
          onSelect: function (d) { payLoan(loanOf(d.key), 1e12, body(d.rec)); } },
        { id: "shark-pay-part", slot: "i", prio: 7,
          label: function () { return "Pay " + fmt$(g.cash | 0); },
          canShow: function (d) { const l = loanOf(d.key); return sharkHere(d) && !!l && (g.cash | 0) > 0 && (g.cash | 0) < owedNow(l); },
          onSelect: function (d) { payLoan(loanOf(d.key), g.cash | 0, body(d.rec)); } },
      ],
    });
    // ---- a register
    I.registerFixtures({
      id: "island-till", thumb: true, kind: "island-till", prio: 7, islands: true,
      list: function (ctx, px, pz) { return nearList(TILLS, ctx, px, pz, 3.5); },
      reach: function () { return 2.4; }, dot: function () { return 0.45; },
      name: function (t) { return t.name; },
      verbs: [
        { id: "island-till-rob", slot: "e", prio: 6, bad: true,
          label: function (t) { return "Rob " + fmt$(tillHolds(t)); },
          canShow: function (t) { return tillHolds(t) > 0 && cowed(t.clerk); },
          onSelect: robTill },
      ],
    });
    // ---- a teller's window, once she is not stopping you
    I.registerFixtures({
      id: "island-drawer", thumb: true, kind: "island-drawer", prio: 8, islands: true,
      list: function (ctx, px, pz) { return nearList(DRAWERS, ctx, px, pz, 3.5); },
      reach: function () { return 2.4; }, dot: function () { return 0.45; },
      name: function () { return "Teller's drawer"; },
      verbs: [
        { id: "island-drawer-take", slot: "f", prio: 6, bad: true,
          label: function (dr) { return "Empty drawer " + fmt$(drawerHolds(dr)); },
          canShow: function (dr) { return drawerHolds(dr) > 0 && cowed(dr.teller); },
          onSelect: function (dr) {
            if (CBZ.cityBankDrawerTake && CBZ.cityBankDrawerTake(dr) && dr.venue) dr.venue.alarm("drawer", dr.teller);
          } },
      ],
    });
    // ---- the strongroom door (Gang City's card lives in city/interact.js)
    I.registerFixtures({
      id: "island-vault", thumb: "armed", kind: "island-vault", prio: 9, islands: true,
      list: function (ctx, px, pz) {
        if (g.mode === "city" || !CBZ.cityVaultAt) return null;
        const py = ctx && ctx.pos ? ctx.pos.y : (P() ? P().pos.y : 0);
        const v = CBZ.cityVaultAt(px, pz, 3.6, py);
        // an island bank's strongroom is worked from its cash room, never
        // through the secure wall from the strip in front of it
        const R = v && v._room;
        if (R && (px < R.x0 - 0.2 || px > R.x1 + 0.2 || pz < R.z0 - 0.2 || pz > R.z1 + 0.2)) return null;
        return v ? [v] : null;
      },
      reach: function () { return 3.6; }, dot: function () { return 0.35; },
      name: function (v) { return v.tier === "reserve" ? "The vault" : "Vault"; },
      verbs: [
        { id: "island-vault-try", slot: "e", prio: 7, bad: true,
          label: function (v) { return CBZ.cityVaultLabel ? CBZ.cityVaultLabel(v) : "Try"; },
          canShow: function (v) { return !v.open; },
          onSelect: function (v) {
            if (CBZ.cityVaultTry) CBZ.cityVaultTry(v, function () { if (v._venue) v._venue.alarm("vault"); });
          } },
      ],
    });
    // ---- a duffel on the floor (Gang City's pickup is city/interact.js's)
    I.registerFixtures({
      id: "island-cashbag", thumb: "armed", kind: "island-cashbag", prio: 12, islands: true,
      list: function (ctx, px, pz) {
        if (g.mode === "city" || !CBZ.cashBags || !CBZ.cashBags.list) return null;
        if (CBZ.cashBags.full()) return null;
        const all = CBZ.cashBags.list();
        if (!all || !all.length) return null;
        const py = ctx && ctx.pos ? ctx.pos.y : null;
        const out = [];
        for (let i = 0; i < all.length; i++) {
          const b = all[i];
          if (!b || b.carried || b.air || b.dead || b.car) continue;   // (b.car: in a vehicle, interact.js zone-cashbag-car)
          if (py != null && Math.abs((b.y || 0) - py) > 2.4) continue;
          const dx = b.x - px, dz = b.z - pz;
          if (dx * dx + dz * dz <= 3.1 * 3.1) out.push(b);
        }
        return out.length ? out : null;
      },
      reach: function () { return 3.1; },
      dot: function (b) {
        const P = CBZ.player && CBZ.player.pos;
        if (P && Math.hypot(b.x - P.x, b.z - P.z) <= 1.55) return -1;
        return 0.2;
      },
      name: function (b) { return b && b.style === "sack" ? "Cash sack" : "Duffel"; },
      verbs: [
        { id: "island-cashbag-pick", slot: "e", prio: 10,
          label: function (b) { return "Pick up " + fmt$(b.amount); },
          canShow: function (b) { return !b.carried && !CBZ.cashBags.full(); },
          onSelect: function (b) { CBZ.cashBags.pickup(b); } },
        // a pocketful out of it, to spend (inventory.js bagSkim)
        { id: "island-cashbag-skim", slot: "l", prio: 10,
          label: function (b) {
            const n = Math.min(b.amount | 0, CBZ.cashBags.STACK || 20000);
            return (n >= (b.amount | 0) ? "Take the last " : "Take ") + fmt$(n);
          },
          canShow: function () { return !!CBZ.cashBags.skim; },
          onSelect: function (b) { CBZ.cashBags.skim(b); } },
      ],
    });
  }
  function sharkHere(d) {
    const r = d && d.rec;
    const bot = body(r);
    if (!bot || handsUp(bot) || bot.rage) return false;
    const p = P();
    return !!p && !gunOut() && Math.abs((bot.pos.y || 0) - (p.pos.y || 0)) < 2.4;
  }
  wireVerbs();
  if (!verbsWired) CBZ.onUpdate(38.6, function () { wireVerbs(); });

  // a vault blown or opened in an island bank: its guards answer it
  CBZ.onUpdate(38.47, function () {
    if (!isles() || !VENUES.length || !CBZ.cityVaults) return;
    for (const V of VENUES) {
      if (V.kind !== "bank" || V._vaultAlarmed) continue;
      const vs = CBZ.cityVaults();
      for (const v of vs) if (v._venue === V && v.open) { V._vaultAlarmed = true; V.alarm("vault"); break; }
    }
  });

  CBZ.islandMoneyAudit = function () {
    let staff = 0, manned = 0, lost = 0;
    for (const r of POSTS) { staff++; if (body(r)) manned++; if (r.ps && r.ps.lost) lost++; }
    return { venues: VENUES.length, staff: staff, manned: manned, lost: lost, tills: TILLS.length,
      drawers: DRAWERS.length, sharkDesks: SHARK_DESKS.length, safes: CBZ.citySafes ? CBZ.citySafes().length : 0,
      loans: loans().length, crew: CREW.length, owed: CBZ.loanShark.owed() };
  };
})();

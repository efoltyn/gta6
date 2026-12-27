/* ============================================================
   city/board_rack.js: A RACK OF SNOWBOARDS, AND THE MAN THEY BELONG TO.

   Owner, 2026-12-27: "this type of walk up and press a buy option is the
   exact kind of slop I hate ... maybe it should just be a rack you can steal
   from". So nothing is asked and nothing has a price. Walk into the rack and
   the board is out of it and in your hand. Whoever minds the rack sees his
   board go: he shouts and runs after you.

     he reaches you     he takes it off you, and carries it back to the rack
     you hit him        he forgets the board and fights
     you are away       on it, in a car, or simply faster: he gives up, and
                        goes home. The board is yours, and hot
     a cop saw it       is the law's business as with any theft (cityCrime)

   CBZ.boardRack({ boards: [Mesh, in world place], x, z, minder: staff post })
   The mesh in the rack is the board you ride: what is gone is gone from it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const NAME = "Snowboard", RACKS = [], g = () => CBZ.game || {}, E = () => CBZ.cityErrand;
  const REACH = 1.0, RUN = 2.9, GIVE_UP = 60, TIRED = 38;
  let hunt = null;                                   // one man after you at a time
  const at = new THREE.Vector3();
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const owns = () => ((g().cityInv || {})[NAME] | 0) > 0;
  const say = (p, s) => { if (CBZ.citySay) CBZ.citySay(p, s, "#ffffff", 2.2); };

  CBZ.boardRack = function (o) {
    const R = { x: o.x, z: o.z, boards: o.boards.slice(), minder: o.minder || null };
    for (const b of R.boards) { b.userData.dynamic = true; b.updateWorldMatrix(true, false); }
    RACKS.push(R); return R;
  };
  CBZ.boardRacks = RACKS;

  // (in the world that is on now, not one that was taken down)
  function stands(R) { let o = R.boards[0]; while (o && o.parent) o = o.parent; return o === CBZ.scene; }
  function pushing() { const s = CBZ.touchStickAxis && CBZ.touchStickAxis(), k = CBZ.keys || {}; return s ? Math.hypot(s.x, s.y) > .2 : !!(k.w || k.a || k.s || k.d); }
  function fit(p) { return p && p.pos && p.group && !p.dead && !(p.ko > 0) && !p.child && !p.surrender && !p.inCar && !p.rage && !p.controlled; }
  // his own man; where there is none (or he is down), whoever stands about up there
  function minder(R) {
    const own = R.minder && R.minder.ped; if (fit(own) && dist(own.pos, R) < 45) return own;
    let best = null, bd = 26; const e = E(); if (!e) return null;
    for (const p of CBZ.cityPeds || []) { if (!fit(p) || !(/lift|ski|snowboard/.test(p.job || "") || e.fit(p))) continue; const d = dist(p.pos, R); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  function take(R, b) {
    const E0 = CBZ.cityEcon; if (!E0) return;
    b.visible = false; E0.add(NAME, 1); if (CBZ.cityMarkHot) CBZ.cityMarkHot(NAME, 1, "rack");
    if (CBZ.sfx) CBZ.sfx("equip", { volume: .6 });
    if (CBZ.heldItem && CBZ.heldItem.current() !== "board" && CBZ.inventory) CBZ.inventory.selectKind("board");
    if (CBZ.cityCrime) CBZ.cityCrime(35, { type: "theft", x: R.x, z: R.z });
    if (hunt) return;
    const p = minder(R); if (!p) return;
    hunt = { p, R, board: b, ph: "sees", t: 0, go: 0, lost: 0, hp: p.hp, base: p.baseSpeed, post: p.staffPost || null, home: { x: p.pos.x, z: p.pos.z }, arm: null };
  }
  function over() {
    const h = hunt; hunt = null; if (!h) return;
    if (h.arm) { if (CBZ.carry && h.p.char) CBZ.carry.drop(h.p.char, h.arm, { leave: true }); if (h.arm.parent) h.arm.parent.remove(h.arm); }
    h.p.baseSpeed = h.base; if (h.aggr != null) h.p.aggr = h.aggr; if (h.p.dead) return;
    if (h.post) h.p.staffPost = h.post; if (E()) E().free(h.p);
  }
  function home(line) { if (line) say(hunt.p, line); hunt.ph = "home"; hunt.t = hunt.go = 0; hunt.p.baseSpeed = hunt.base; }
  function chase(dt) {
    const h = hunt, p = h.p, P = CBZ.player, e = E(); h.t += dt; h.go -= dt;
    if (!e || !p.pos || p.dead || p.ko > 0 || p.surrender || (CBZ.cityPeds || []).indexOf(p) < 0) { over(); return; }
    if (p.hp < h.hp - .5 && h.ph !== "home" && h.ph !== "fights") {                                            // struck: it is no longer about the board
      // (off his post while it lasts: a man at a post is a timid one, and ran)
      h.ph = "fights"; h.t = 0; h.aggr = p.aggr; p.staffPost = null; p.baseSpeed = h.base; e.free(p);
      p.aggr = Math.max(p.aggr || 0, .95); p.fear = 0; p.alarmed = 0; p.rage = CBZ.city && CBZ.city.playerActor; p.state = "fight"; return;
    }
    if (h.ph === "fights") {
      if (P.dead || !p.rage || dist(p.pos, P.pos) > GIVE_UP || h.t > 90) { p.rage = null; p.aggr = h.aggr; home(); h.hp = p.hp; }
      return;
    }
    if (h.ph === "sees") {
      if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, P.pos.x, P.pos.z, .2);
      if (h.t < .55) return;
      say(p, "Hey! That's my board!"); p.staffPost = null; p.baseSpeed = Math.max(RUN, h.base || 0); h.ph = "after"; h.t = h.go = 0;
    }
    if (h.ph === "after") {
      const d = dist(p.pos, P.pos);
      if (P.dead || !owns()) { home(); return; }
      if (d > GIVE_UP || h.t > TIRED) { home("I know your face!"); return; }
      const sb = CBZ.snowboardState, fast = P.driving || (sb && sb.mounted && Math.hypot(sb.vx, sb.vz) > 5);
      if (d < 1.25 && !fast && Math.abs((p.pos.y || 0) - P.pos.y) < 1.6) {
        CBZ.cityEcon.take(NAME, 1); if (CBZ.cityHotDrop) CBZ.cityHotDrop(NAME, 1); if (CBZ.heldItem && CBZ.heldItem.current() === "board") CBZ.heldItem.clear();
        if (CBZ.sfx) CBZ.sfx("hit", { volume: .5 }); if (CBZ.shake) CBZ.shake(.25);
        const m = h.arm = CBZ.heldItem && CBZ.heldItem.thing("board");                                      // (under his arm: entities/carry.js)
        if (m && p.char && CBZ.carry) CBZ.carry(p.char, m, { keep: true });
        home("Mine."); return;
      }
      if (h.go <= 0) { h.go = d > 12 ? .4 : .12; e.go(p, P.pos.x, P.pos.z, true); }
      return;
    }
    // back to his place, and the board into the rack
    if (h.go <= 0) { h.go = 1; e.go(p, h.home.x, h.home.z, false); }
    if (dist(p.pos, h.home) < 1.6 || h.t > 60) { if (h.arm) h.board.visible = true; over(); }
  }

  CBZ.onUpdate(10.8, function (dt) {
    const P = CBZ.player; if (g().mode !== "city" || !P || !P.pos) { if (hunt) over(); return; }
    if (hunt) chase(dt);
    if (P.dead) return;
    for (const R of RACKS) {
      const d = dist(P.pos, R); if (d < 240 && !stands(R)) continue;
      // (new boards in it only while nobody can see it)
      if (d > 220) { if (!hunt || hunt.R !== R) for (const b of R.boards) b.visible = true; continue; }
      if (d > 3.4 || owns() || P.driving || P._onLift || P._ragSlot != null || (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) || !pushing()) continue;
      const y = CBZ.playerChar.group.rotation.y, fx = Math.sin(y), fz = Math.cos(y); let best = null, bd = REACH;
      for (const b of R.boards) {
        if (!b.visible) continue; at.setFromMatrixPosition(b.matrixWorld);
        const q = dist(P.pos, at); if (q < bd && Math.abs(at.y - .82 - P.pos.y) < 1.3 && ((at.x - P.pos.x) * fx + (at.z - P.pos.z) * fz) > q * .45) { bd = q; best = b; }
      }
      if (best) take(R, best);
    }
  });
  CBZ.boardHunt = () => hunt && { phase: hunt.ph, far: +dist(hunt.p.pos, CBZ.player.pos).toFixed(1), job: hunt.p.job, t: +hunt.t.toFixed(1) };
})();

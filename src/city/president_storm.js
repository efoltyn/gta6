/* ============================================================
   city/president_storm.js — THEY COME FOR HIM IN HIS OWN HOUSE.

   OWNER (2026-10-28): "Being overthrown is a card. Right now he sits in one
   room he can't leave, and losing is 'OVERTHROWN' text on screen. Make it
   real: a coup or assassination is people actually coming for him in the
   building. Soldiers / agents come through the doors, guns come out, his
   protection detail fights or turns, he can run or fight or hide, and he can
   be shot dead."

   THE THREE WAYS THE PRESIDENT GAME'S WORLD (president/world.js) SENDS MEN:
     coup      the General and a squad of soldiers come up through the West
               Wing to wherever he is. The General says it once: step down,
               or else. "Step down" and he is walked out of office alive.
               Anything else (or saying nothing) and it is a firefight.
     traitor   his own Security Chief's men: an agent of his own detail with
               the resignation and a gun. Sign, or it is a firefight.
     hit       a foreign government's gunmen, dressed as staff, walk in and
               draw. No question.
   Every one of them is a real city ped (city/occupy.js cityPostNpc: the
   shipped rig, real guns, real hits, real deaths through cityKillPed and the
   ragdoll); their brain is peds.js's own fight brain with the one field every
   tactical surface reads (huntPlayer); the Secret Service is
   protection.js's real detail on its real brain, and the men who turn are
   taken off it and pointed at him. Nobody here is scripted to hit or miss.

   WHO WALKS OUT DECIDES IT (world action "storm"): all of them down, or a
   coup that has lost its nerve after four minutes, and he survived it; dead,
   and he was shot; past his own estate wall and away, and he got out (exile).
   The President's page (city/president_game.js) puts up its last card only
   after the shooting is over.

   AND THE FOURTH, which nobody sends: the crowd at his gate, when the gate is
   lost (THE CROWD COMES IN, below).

   PUBLIC  CBZ.presStorm = { start(matter, ctx), active(), audit(),
                             crowd(o), crowdOn(), house(), ready() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.presStorm) return;
  const g = CBZ.game || (CBZ.game = {});

  const ST = { on: false, kind: null, m: null, ctx: null, t: 0, phase: null, men: [], lead: null, turned: [], route: null, wp: [], asked: false,
    result: null, armedPlayer: false, rec: null, log: [] };
  function PO() { return CBZ.presidentOffice || null; }
  function P() { return CBZ.player || null; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player || null; }
  function say(ped, text, secs) { if (ped && !ped.dead && CBZ.citySay) { try { CBZ.citySay(ped, text, "#f2e6c8", secs || 2.6); } catch (e) {} } }
  function note(s) { ST.log.push(Math.round(ST.t) + "s " + s); if (ST.log.length > 30) ST.log.shift(); }
  function seatId() { try { const h = CBZ.gov && CBZ.gov.holds ? CBZ.gov.holds() : null; return h ? h.id : null; } catch (e) { return null; } }
  function detail() {
    const id = seatId(), Pr = CBZ.protection;
    const d = id && Pr && Pr.get ? Pr.get("off_" + id) : null;
    return d ? d.memberPedRefs.filter(function (q) { return q && !q.dead; }) : [];
  }
  function mansionRect() { try { const s = CBZ.presidency && CBZ.presidency.site ? CBZ.presidency.site() : null; return s && s.rect ? s.rect : null; } catch (e) { return null; } }
  function office() {
    const O = PO();
    const a = O && O.audit ? O.audit() : null;
    return { inOffice: !!(a && a.inOffice), door: O && O.doorway ? O.doorway() : null, floorY: P() && P().pos ? P().pos.y : 0 };
  }
  function hyp(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  // THEY COME THROUGH THE DOOR: a shut leaf in their way swings open (the
  // office's own openDoorAt: systems/bodydoors.js's provider, the same door
  // the player opens)
  function openDoorsNear(x, z, y, r) { const O = PO(); return O && O.openDoorAt ? O.openDoorAt(x, z, y, r) : 0; }

  // ---- the men
  function post(x, z, y, opts) {
    if (!CBZ.cityPostNpc) return null;
    let p = null;
    try {
      p = CBZ.cityPostNpc(x, z, Object.assign({ aggr: 0.95, wealth: 0.4, floorY: y > 0.3 ? y : undefined, src: "presstorm" }, opts));
    } catch (e) { p = null; }
    if (!p) return null;
    p._presStorm = true; p._campaignTarget = true; p._iOnly = true;
    if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(p); } catch (e) {} }
    return p;
  }
  function walkTo(p, x, z) {
    if (!p || p.dead) return;
    p.controlled = true; p.staffPost = null;
    p.path = [{ x: x, z: z }]; p.finalGoal = { x: x, z: z };
    if (p.target && p.target.set) p.target.set(x, 0, z);
    p.state = "walk"; p.pause = 0;
  }
  function hold(p) {
    if (!p || p.dead) return;
    p.path = null; p.finalGoal = null; p.state = "idle"; p.pause = 2; p.speed = 0;
    if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z);
    const Pp = P();
    if (Pp && p.group) p.group.rotation.y = Math.atan2(Pp.pos.x - p.pos.x, Pp.pos.z - p.pos.z);
  }
  // he means it now: peds.js's fight brain, aimed at the President
  function hunt(p) {
    if (!p || p.dead) return;
    p.controlled = false; p.staffPost = null; p.pause = 0;
    if (!p.armed) { p.armed = true; p.weapon = p.weapon || "Pistol"; if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(p); } catch (e) {} } }
    p.ammo = Math.max(p.ammo || 0, 90);
    p.aggr = 0.98;
    p.huntPlayer = 1; p.hunt = Math.max(p.hunt || 0, 1);
    p.rage = PA(); p.state = "fight";
    p.organization = ST.kind === "coup" ? "junta" : "assassins";
    if (CBZ.cityNpcOffense) { try { CBZ.cityNpcOffense(p, 90, "attempt on the President"); } catch (e) {} }
  }

  // ---- the arrival. In the office: through the outer office and the door,
  // ONE AT A TIME from the spot the office's own visitors are posted at
  // (president_office.js doorway().out2), the next as soon as the last is
  // clear of it, the way a squad comes through a door. A file of men posted at
  // once jammed the outer office (measured: five bodies stuck against its
  // furniture for half a minute). Away from the office: a ring 22 m out.
  function spawnPoint(i) {
    const O = office(), Pp = P();
    if (O.inOffice && O.door) return { x: O.door.out2.x, z: O.door.out2.z, y: O.floorY, door: true };
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
    const a = yaw + Math.PI * 0.8 + i * 0.22;
    return { x: Pp.pos.x - Math.sin(a) * 22, z: Pp.pos.z - Math.cos(a) * 22, y: Pp.pos.y };
  }
  function specs(kind) {
    const S = ST.ctx.state(), me = S.c[ST.ctx.me], out = [];
    if (kind === "coup") {
      out.push({ lead: true, name: "General " + (me.cab.general.name.split(" ").pop()), named: true, o: { job: "military general", archetype: "military", armed: true, weapon: "Pistol", gender: "m" } });
      const n = 4 + Math.min(3, Math.floor((me.armyPower || 30) / 25));
      for (let i = 1; i <= n; i++) out.push({ name: "Soldier", o: { job: "soldier", archetype: "soldier", armed: true, weapon: i % 3 ? "Rifle" : "SMG", gender: "m" } });
    } else if (kind === "traitor") {
      for (let i = 0; i < 2; i++) out.push({ name: "Agent", o: { job: "close protection", archetype: "professional", armed: true, weapon: "SMG", gender: "m" } });
    } else {
      // gunmen in suits: they walk in like anybody with a folder and draw at the desk
      const n = 2 + (S.day % 2);
      for (let i = 0; i < n; i++) out.push({ lead: i === 0, name: "Aide", o: { job: "aide", archetype: "professional", armed: false, weapon: "Pistol", gender: i % 2 ? "f" : "m" } });
    }
    return out;
  }
  function make(spec, i) {
    const q = spawnPoint(i);
    const p = post(q.x, q.z, q.y, spec.o);
    if (!p) return null;
    p.name = spec.name; if (spec.named) p.nameKnown = true;
    p._hp0 = p.hp;
    const D = office().door;
    if (q.door && D && p.group) p.group.rotation.y = Math.atan2(-D.ox, -D.oz);
    ST.men.push(p);
    if (spec.lead && !ST.lead) ST.lead = p;
    const k = ST.men.length - 1;
    ST.route[k] = routeTo(standFor(k));
    ST.wp[k] = 0;
    const w0 = ST.route[k][0];
    walkTo(p, w0.x, w0.z);
    return p;
  }
  function spawnSquad(kind) {
    ST.men = []; ST.route = []; ST.wp = [];
    ST.queue = specs(kind);
    if (kind === "traitor") {
      // one of his own: the agent nearest him walks over with the paper
      const det = detail(), Pp = P();
      det.sort(function (a, b) { return hyp(a.pos, Pp.pos) - hyp(b.pos, Pp.pos); });
      const lead = det[0] || null;
      if (lead) {
        turn(lead); ST.lead = lead; ST.men.push(lead); lead._hp0 = lead.hp;
        ST.route[0] = [standFor(0)]; ST.wp[0] = 0;
        walkTo(lead, ST.route[0][0].x, ST.route[0][0].z);
      } else ST.queue.unshift({ lead: true, name: "Agent", o: { job: "close protection", archetype: "professional", armed: true, weapon: "Pistol", gender: "m" } });
    }
    const O = office();
    if (O.inOffice && O.door) { const s0 = ST.queue.shift(); if (s0) make(s0, 0); }
    else { while (ST.queue.length) make(ST.queue.shift(), ST.men.length); }
    note("men coming: " + (ST.men.length + ST.queue.length));
  }
  // the next man through the door, once the last one is clear of it
  function feedDoor() {
    if (!ST.queue || !ST.queue.length) return;
    const D = office().door;
    if (!D) { while (ST.queue.length) make(ST.queue.shift(), ST.men.length); return; }
    for (const p of ST.men) if (p && !p.dead && Math.hypot(p.pos.x - D.out2.x, p.pos.z - D.out2.z) < 1.1) return;
    make(ST.queue.shift(), ST.men.length);
  }
  // where the k-th man stands when he gets to him: a short arc in front of
  // him, on the doorway's side; the first one closest
  function standFor(k) {
    const Pp = P(), D = office().door;
    const tox = D ? D.inside.x - Pp.pos.x : 1, toz = D ? D.inside.z - Pp.pos.z : 0;
    const l = Math.hypot(tox, toz) || 1, ux = tox / l, uz = toz / l;
    const row = k === 0 ? 0 : 1 + ((k - 1) % 2) + Math.floor((k - 1) / 4);
    const off = k === 0 ? 0 : ((k % 2 ? 1 : -1) * (0.9 + Math.floor((k - 1) / 2) % 2 * 0.9));
    const dist = k === 0 ? 2.4 : 3.3 + (row > 2 ? 0.9 : 0);
    // a spot a man can stand on (not the coffee table, not a sofa): the nearest
    // free one round the planned spot
    const O = PO(), ok = function (x, z) { return !O || !O.standable || O.standable(x, z); };
    const bx = Pp.pos.x + ux * dist - uz * off, bz = Pp.pos.z + uz * dist + ux * off;
    if (ok(bx, bz)) return { x: bx, z: bz };
    for (let r = 0.4; r <= 2.0; r += 0.4) for (let a = 0; a < 8; a++) {
      const x = bx + Math.cos(a * Math.PI / 4) * r, z = bz + Math.sin(a * Math.PI / 4) * r;
      if (ok(x, z)) return { x: x, z: z };
    }
    return { x: bx, z: bz };
  }
  // take an agent off the detail and point him at the President
  function turn(p) {
    const id = seatId(), Pr = CBZ.protection;
    const d = id && Pr && Pr.get ? Pr.get("off_" + id) : null;
    if (d) { const i = d.memberPedRefs.indexOf(p); if (i >= 0) { d.memberPedRefs.splice(i, 1); d.memberCount = Math.max(0, d.memberCount - 1); } }
    p._protUnit = null; p.moveOrder = null; p._presStorm = true;
    ST.turned.push(p);
  }
  function routeTo(stand) {
    const O = PO();
    return O && O.entryRoute && office().inOffice ? O.entryRoute(stand) : [{ x: stand.x, z: stand.z }];
  }

  // ---- the question, once, from the man in front
  function ask() {
    if (ST.asked) return;
    ST.asked = true;
    const UI = CBZ.campaignUI, S = ST.ctx.state(), m = ST.m;
    const line = CBZ.presHoller ? CBZ.presHoller.line(S, ST.ctx.me, m) : "";
    const lead = ST.lead;
    if (lead) hold(lead);
    const choices = ST.kind === "coup" ? [{ id: "yield", label: "Step down" }, { id: "fight", label: "Arrest him" }] : [{ id: "yield", label: "Sign it" }, { id: "fight", label: "Refuse" }];
    if (!UI || !UI.say || !lead) { fight(); return; }
    let pr = null;
    try { pr = UI.say(lead.name || "General", line, choices.map(function (c, i) { return Object.assign({ dir: i ? "right" : "left" }, c); }), { cinematic: true, actor: lead, timeout: 10, silent: { line: "Take him.", as: "fight" } }); } catch (e) { pr = null; }
    if (!pr || !pr.then) { fight(); return; }
    pr.then(function (pick) {
      const id = pick && typeof pick === "object" ? pick.id : pick;
      if (id === "yield") yieldOffice(); else fight();
    });
  }
  function yieldOffice() {
    note("he signs");
    ST.phase = "yielded";
    say(ST.lead, ST.kind === "coup" ? "Just come with us, sir, and nobody gets hurt." : "Thank you, sir.", 3);
    ST.ctx.submit({ type: "answer", m: ST.m.id, o: 0 });           // resign: the world takes it from here
    finish(false, "resigned", true);
  }
  function fight() {
    if (ST.phase === "fight" || ST.phase === "over") return;
    ST.phase = "fight"; ST.ft = 0;
    note("guns out");
    if (ST.kind === "coup") say(ST.lead, "Take him.", 2);
    while (ST.queue && ST.queue.length) make(ST.queue.shift(), ST.men.length);
    for (const p of ST.men) hunt(p);
    // the detail: some of them were never his
    const S = ST.ctx.state(), me = S.c[ST.ctx.me];
    const loyal = me.cab.security ? me.cab.security.loyalty : 60;
    const det = detail();
    const frac = ST.kind === "coup" ? Math.max(0, Math.min(0.5, (55 - loyal) / 80 + (me.armyPower || 0) / 400)) : ST.kind === "traitor" ? 0.25 : 0;
    const k = Math.round(det.length * frac);
    for (let i = 0; i < k; i++) { const p = det[det.length - 1 - i]; turn(p); hunt(p); }
    if (k) note(k + " of the detail turned");
    // the ones who are his: a gun for him, and between him and them
    const keep = detail();
    const Pp = P();
    if (!ST.armedPlayer && CBZ.cityGiveWeapon) {
      const has = CBZ.equippedWeapon && CBZ.equippedWeapon();
      if (!has) {
        ST.armedPlayer = true;
        const g0 = keep[0];
        if (g0) say(g0, "Sir! Take my gun!", 2.2);
        try { CBZ.cityGiveWeapon("Pistol"); } catch (e) {}
      }
    }
    if (CBZ.protection && CBZ.protection.alarm && Pp) { try { CBZ.protection.alarm(Pp.pos.x, Pp.pos.z, "gunfire at the President"); } catch (e) {} }
    if (CBZ.cityPanicRaise && Pp) { try { CBZ.cityPanicRaise(Pp.pos.x, Pp.pos.z, 2.2); } catch (e) {} }
  }

  // ---- the end of it
  function finish(won, why, quiet) {
    if (ST.phase === "over") return;
    ST.phase = "over";
    ST.result = { won: won, why: why || null };
    note(won ? "he lived" : "he did not: " + why);
    if (!quiet) ST.ctx.submit({ type: "storm", m: ST.m.id, won: !!won, why: why || null });
    const N = CBZ.presGame && CBZ.presGame.news;
    if (won && N) N(ST.kind === "coup" ? "The coup has failed. The President is alive" : "The President survives an attempt on his life", { kind: "breaking", cat: "NATION" });
    // the living who came for him put their guns down and go; the dead stay where they fell
    setTimeout(function () {
      for (const p of ST.men.concat(ST.turned)) {
        if (!p || p.dead) continue;
        p.huntPlayer = 0; p.rage = null; p.state = "flee"; p.armed = !won && p.armed;
        if (won && PO() && PO().walkOut) { try { PO().walkOut(p, "presstorm"); } catch (e) {} }
      }
      if (won && CBZ.protection && CBZ.protection.standDown) { try { CBZ.protection.standDown("president"); } catch (e) {} }
      ST.on = false;
    }, won ? 6000 : 4000);
  }
  function standing(p) { return p && !p.dead && !(p.ko > 0) && !p.surrendered && !p.cuffed; }

  // ---- the tick
  if (CBZ.onUpdate) CBZ.onUpdate(39.3, function (dt) {
    if (!ST.on || g.mode !== "city") return;
    if (g.state !== "playing") return;
    dt = Math.min(0.1, dt || 0);
    ST.t += dt;
    const Pp = P();
    if (!Pp) return;
    if (ST.phase === "over" || ST.phase === "yielded") return;
    if (Pp.dead) { finish(false, ST.kind === "coup" ? "coup" : "assassinated"); return; }
    if (ST.phase === "enter" || ST.phase === "ask") {
      feedDoor();                       // the next man through the door (and the rest keep coming while he talks)
      // they walk their routes in; the lead holds in front of him
      let arrived = 0;
      for (let i = 0; i < ST.men.length; i++) {
        const p = ST.men[i];
        if (!p || p.dead) continue;
        openDoorsNear(p.pos.x, p.pos.z, p.pos.y || 0, 2.6);
        const r = ST.route[i]; if (!r) continue;
        const w = r[ST.wp[i]];
        if (!w) { arrived++; continue; }
        const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z);
        if (w.door && d < 3.5) openDoorsNear(w.x, w.z, p.pos.y || 0, 1.4);
        // a waypoint he cannot reach (a sofa, a man in the way) is given up after
        // four seconds without getting closer; the last one means he is there
        ST.st = ST.st || []; ST.bd = ST.bd || [];
        if (ST.bd[i] == null || ST.bd[i] - d >= 0.4) { ST.bd[i] = d; ST.st[i] = 0; } else ST.st[i] = (ST.st[i] || 0) + dt;
        if (d < 0.8 || ST.st[i] > 4) {
          ST.wp[i]++; ST.st[i] = 0; ST.bd[i] = null;
          const n = r[ST.wp[i]]; if (n) walkTo(p, n.x, n.z); else { hold(p); arrived++; }
        }
        else if (p.state !== "walk") walkTo(p, w.x, w.z);
        // the gunmen in suits draw at four metres
        if (ST.kind === "hit" && hyp(p.pos, Pp.pos) < 4.5) { fight(); return; }
      }
      // he shot first (or anybody did): the talking is over
      if (ST.men.some(function (p) { return p && (p.dead || (p._hp0 != null && p.hp < p._hp0)); })) { fight(); return; }
      if (ST.phase === "ask") return;
      const lead = ST.lead;
      const near = lead && !lead.dead && hyp(lead.pos, Pp.pos) < 3.6;
      const inRoom = lead && !lead.dead && hyp(lead.pos, Pp.pos) < 7.5 && Math.abs((lead.pos.y || 0) - (Pp.pos.y || 0)) < 2;
      // in the room with him, or as close as the furniture lets him: he says it
      ST.inRoomT = inRoom ? (ST.inRoomT || 0) + dt : 0;
      if (ST.kind !== "hit" && (near || (inRoom && (arrived >= 1 || ST.inRoomT > 5)) || ST.t > 60)) { ST.phase = "ask"; ask(); }
      if (ST.kind === "hit" && ST.t > 45) fight();
      return;
    }
    if (ST.phase === "fight") {
      ST.ft += dt;
      // keep them on him: a brain that lost him is pointed back
      for (const p of ST.men.concat(ST.turned)) if (standing(p) && p.state !== "fight" && p.state !== "flee") { p.rage = PA(); p.state = "fight"; p.huntPlayer = 1; }
      const left = ST.men.concat(ST.turned).filter(standing).length;
      if (!left) { finish(true); return; }
      // out over the wall and away: he lives, the country is theirs
      const R = mansionRect();
      if (R && (Pp.pos.x < R.minX - 70 || Pp.pos.x > R.maxX + 70 || Pp.pos.z < R.minZ - 70 || Pp.pos.z > R.maxZ + 70)) { finish(false, "exile"); return; }
      // four minutes and he is still standing: they lose their nerve
      if (ST.ft > 240) finish(true);
    }
  });

  function start(m, ctx) {
    if (ST.on) return true;
    const Pp = P();
    if (!Pp || !Pp.pos || g.mode !== "city" || g.state !== "playing") return false;
    ST.on = true; ST.kind = m.kind; ST.m = m; ST.ctx = ctx; ST.t = 0; ST.ft = 0; ST.phase = "enter";
    ST.men = []; ST.turned = []; ST.lead = null; ST.asked = false; ST.result = null; ST.armedPlayer = false; ST.log = []; ST.queue = []; ST.route = []; ST.wp = []; ST.st = []; ST.bd = []; ST.inRoomT = 0;
    ctx.submit({ type: "stormBegin", m: m.id });
    // whatever he was reading, he puts it down
    if (CBZ.presBook && CBZ.presBook.isOpen && CBZ.presBook.isOpen()) CBZ.presBook.close();
    spawnSquad(m.kind);
    if (!ST.men.length && !ST.queue.length) { finish(false, m.kind === "coup" ? "coup" : "assassinated"); return true; }
    if (ST.kind === "coup" && ST.lead) say(ST.lead, "Move.", 1.5);
    note("storm: " + m.kind);
    return true;
  }

  /* ============================================================
     THE CROWD COMES IN.

     OWNER (2026-12-22): "the crowds outside the White House they can when
     really riled up storm in and search and kill the president or capture etc
     ... no fake shit."

     It was: the front of the crowd turned into fighters with the President's
     place in their heads, who ran at him through whatever was between. Now the
     gate is lost (city/president_public.js) and this happens, with the people
     who are there and nobody else:

       THE LAWN    thousands run for the house and stand before it (city/mob.js
                   yard). The guards who can still run are at its doors
                   (city/protection.js fallBack). Whoever goes further is a whole
                   body (mob.js promoteStormers), in bands of five.
       THE DOOR    a band goes for a door. Men stand in front of it: fists. It is
                   shut: shoulders, for as long as so many shoulders need.
       THE HOUSE   from the door they go room by room, on the house's own ways
                   (president_office.js houseRoute, planned once a room), and
                   nobody knows where he is. A room somebody has looked through is
                   not looked through again. They see him with their own eyes, or
                   they do not; when one of theirs is shot they go where the shot
                   came from. Everybody inside the house is shot at by whoever
                   guards it, as long as he has rounds.
       THE ARMORY  those who came with empty hands ask for that room first
                   (city/whitehouse_armoury.js): a gun off the wall for each, a
                   vest while there are any, and then they look for him. One band
                   at a time, until the wall is bare.
       THEIR NERVE goes with every one of theirs who falls, and comes back with
                   every door and every guard. It breaks, and they run.
       HE IS FOUND people who came over blood have come to kill. People who came
                   over an order take him by the arms, down the stairs and out on
                   the step, in front of everybody, and there he stops being
                   President (presidency.js oust): alive, on the street, a private
                   man. He can fight, tear himself loose, hide where they do not
                   look, or be gone before they are in: they search an empty house.
     The same for a President who is not you, while you are near enough to see it.
     ============================================================ */
  const H = { on: false };
  const BAND = 5, SIGHT = 22, LOOK_T = 3.4, HOLD_MAX = 100;
  /* SOLDIERS DO NOT DAWDLE WITH HIM. (page, r44: held at 102 s, still in the corridor at 179: at a crowd's pace, three
     abreast, seven seconds in every doorway before somebody took him along by himself.) They march him, and it is
     settled within a minute of the first hand. */
  const PACE = { crowd: { walk: 1.6, carry: 1.5, wait: 7, max: HOLD_MAX }, army: { walk: 2.6, carry: 2.4, wait: 3, max: 60 } };
  function pace() { return H.army ? PACE.army : PACE.crowd; }
  const now = function () { return (CBZ.now || 0) / 1000; };
  const phone = function () { return CBZ.deviceClass === "phone"; };
  function hy(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function secNow() { try { const s = CBZ.presidency && CBZ.presidency.site ? CBZ.presidency.site() : null; return s && s.security && s.security.doors ? s.security : null; } catch (e) { return null; } }
  function houseOf(q) { const F = H.sec && H.sec.footprints; if (F) for (let i = 0; i < F.length; i++) { const f = F[i]; if (q.x > f.minX && q.x < f.maxX && q.z > f.minZ && q.z < f.maxZ) return f.name; } return null; }
  function clearWay(a, b) {                                     // three sight lines at the knee, a man wide
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), y = (a.y || 0) + 0.7;
    if (L < 0.4 || !CBZ.rayColliders) return L < 0.4;
    for (let k = -1; k <= 1; k++) if (CBZ.rayColliders(a.x - dz / L * 0.3 * k, y, a.z + dx / L * 0.3 * k, dx / L, 0, dz / L, L, _cw, { any: true })) return false;
    return true;
  }
  const _cw = {};
  // (a look also stops at a shut door and at a wall between two rooms, which the line of fire knew nothing of: somebody saw him from the next room, eleven
  // metres off, and three bands ran against that wall for two minutes and went home; page, storm6)
  function canSee(p, t, crouched) {
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(p.x, (p.y || 0) + 1.55, p.z, t.x, (t.y || 0) + (crouched ? 0.75 : 1.35), t.z)) return false;
    return !CBZ.wallBetween || !houseOf(p) || !CBZ.wallBetween(p.x, p.z, t.x, t.z, (p.y || 0) + 1.5);
  }

  // ---- the house, as a stranger learns it: one way from its front door to every room
  const HOUSE = { sec: null, rooms: [], at: 0, lanes: {} };
  function rooms() {
    const sec = H.sec || secNow();
    if (!sec || !CBZ.presidentInteriorRooms) return [];
    if (HOUSE.sec === sec && HOUSE.rooms.length) return HOUSE.rooms;
    HOUSE.sec = sec; HOUSE.rooms = []; HOUSE.lanes = {};
    const R = CBZ.presidentInteriorRooms() || [], F = sec.footprints || [];
    for (let i = 0; i < R.length; i++) {
      const r = R[i], f = F.filter(function (q) { return r.x > q.minX && r.x < q.maxX && r.z > q.minZ && r.z < q.maxZ; })[0];
      if (f && sec.doors[f.name]) HOUSE.rooms.push({ key: r.key, house: f.name, x: r.x, z: r.z, y: r.floorY || 0, spot: null, way: undefined, done: false, by: null, corners: null });
    }
    const A = CBZ.whArmoury && CBZ.whArmoury.place && CBZ.whArmoury.place(), f = A && F.filter(function (q) { return A.x > q.minX && A.x < q.maxX && A.z > q.minZ && A.z < q.maxZ; })[0];
    if (f && sec.doors[f.name]) HOUSE.rooms.unshift({ key: "armory", house: f.name, x: A.x, z: A.z, y: A.y, spot: null, way: undefined, done: false, by: null, corners: null });      // (first: its way is known before the door gives)
    return HOUSE.rooms;
  }
  function doorIn(d, m) { return { x: d.x + d.nx * m, y: 0.14, z: d.z + d.nz * m }; }
  // one room's way a call, one call a second; true: all of them are known. (Asked from the moment a crowd turns furious: about a minute's warning.)
  function ready(force) {                                         // force: the next one at once (a page script that starts at the breach)
    const O = PO(), L = rooms();
    if (!O || !O.houseRoute || !L.length) return false;
    if (!force && now() < HOUSE.at) return false;
    // the last bit to a door first (a step, a planter, a rail beside it), from open ground on the gate's side of the house, and where a man can stand and put his shoulder to it
    for (const n in HOUSE.sec.doors) if (!HOUSE.lanes[n] && HOUSE.sec.footprints.some(function (f) { return f.name === n; })) {
      HOUSE.at = now() + 0.9;
      const d = HOUSE.sec.doors[n], G = HOUSE.sec.gate, top = Math.max.apply(null, HOUSE.sec.footprints.map(function (f) { return G && G.z < f.minZ ? -f.minZ : f.maxZ; })), front = G && G.z < d.z ? -top : top, s = G && G.z < d.z ? -1 : 1;
      const from = { x: d.x - d.nx * 5, y: 0, z: front + s * 13 }, to = Object.assign(doorIn(d, -1.7), { y: 0 }), near = O.colsNear ? O.colsNear(d.x - 7, d.x + 7, d.z - 7, d.z + 7) : null; let w = null;
      try { w = O.houseRoute(from, to); } catch (e) { w = null; }
      // More than one band can arrive at the same porch. Cache the outer
      // positions too, using the same collision and sight checks as the front.
      const spots = [], limit = BAND * (phone() ? 2 : 3);
      for (let q = 0; q <= 4 && spots.length < limit; q++) for (let k = 0; k < (q ? 7 : 1) && spots.length < limit; k++) { const a = Math.atan2(-d.nx, -d.nz) + (q ? (k - 3) * 0.5 : 0), r = 1.1 + q * 0.75, x = d.x + Math.sin(a) * r, z = d.z + Math.cos(a) * r; if ((!O.standableAt || O.standableAt(x, z, 0.1, 0.42, near)) && !spots.some(function (p) { return Math.hypot(p.x - x, p.z - z) < 0.62; }) && clearWay({ x: x, y: 0.1, z: z }, to)) spots.push({ x: x, z: z }); }
      HOUSE.lanes[n] = { from: from, pts: w && w.length ? [from].concat(w) : [from, to], spots: spots.length ? spots : [to] };
      return false;
    }
    let r = null; for (let i = 0; i < L.length && !r; i++) if (L[i].way === undefined) r = L[i];
    if (!r) return true;
    HOUSE.at = now() + 0.9;
    const near = O.colsNear ? O.colsNear(r.x - 7, r.x + 7, r.z - 7, r.z + 7) : null, at = function (x, z) { return O.standableAt ? O.standableAt(x, z, r.y, 0.5, near) : true; };
    for (let q = 0; q <= 10 && !r.spot; q++) for (let a = 0; a < (q ? 12 : 1) && !r.spot; a++) { const x = r.x + Math.cos(a * Math.PI / 6) * q * 0.4, z = r.z + Math.sin(a * Math.PI / 6) * q * 0.4; if (at(x, z)) r.spot = { x: x, y: r.y, z: z }; }
    const d = HOUSE.sec.doors[r.house]; let w = null;
    if (r.spot) { try { w = O.houseRoute(doorIn(d, 1.4), r.spot); } catch (e) { w = null; } }
    r.way = w && w.length ? [doorIn(d, 1.4)].concat(w) : null;
    if (r.way) {
      r.corners = [];                                          // where the others look while the first stands in the middle
      for (let a = 0; a < 8 && r.corners.length < BAND - 1; a++) for (let q = 4.4; q >= 1.6; q -= 0.7) { const x = r.spot.x + Math.cos(a * 2.4) * q, z = r.spot.z + Math.sin(a * 2.4) * q; if (at(x, z) && clearWay(r.spot, { x: x, y: r.y, z: z })) { r.corners.push({ x: x, y: r.y, z: z }); break; } }
    }
    return false;
  }
  function len(P) { let l = 0; for (let i = 1; i < P.length; i++) l += hy(P[i - 1], P[i]) + Math.abs((P[i].y || 0) - (P[i - 1].y || 0)); return l; }
  /* FROM ONE ROOM TO ANOTHER without asking the planner: back along the way to
     this one as far as the point nearest the other's, and on along that. from:
     a way he stands at the end of (null: he is at the door). */
  function legOf(from, to) {
    if (!to) return null;
    if (!from || from.length < 2) return to.slice();
    const la = [], lb = []; let l = 0;
    for (let i = from.length - 1; i >= 0; i--) { la[i] = l; if (i) l += hy(from[i], from[i - 1]); }
    l = 0; for (let j = to.length - 1; j >= 0; j--) { lb[j] = l; if (j) l += hy(to[j], to[j - 1]); }
    const C = [];
    for (let i = 0; i < from.length; i++) for (let j = 0; j < to.length; j++) {
      const a = from[i], b = to[j]; if (Math.abs((a.y || 0) - (b.y || 0)) > 0.3 || (a.stair && i && from[i - 1].stair) || (b.stair && j && to[j - 1].stair)) continue;
      const d = hy(a, b); if (d < 9) C.push([la[i] + d + lb[j], i, j, d]);
    }
    C.sort(function (p, q) { return p[0] - q[0]; });
    for (let k = 0; k < C.length && k < 14; k++) if (C[k][3] < 0.5 || clearWay(from[C[k][1]], to[C[k][2]])) return from.slice(C[k][1]).reverse().concat(to.slice(C[k][2]));
    return from.slice().reverse().concat(to);
  }
  // he has been off the known ways (a fight, a chase): the nearest point of any of them that he can walk straight to
  function joinAt(q) {
    const L = rooms(), h = houseOf(q); let best = null, bd = 10;
    for (let r = 0; r < L.length; r++) { const W = L[r].way; if (!W || L[r].house !== h) continue; for (let i = 0; i < W.length; i++) { const d = hy(W[i], q); if (d < bd && Math.abs((W[i].y || 0) - (q.y || 0)) < 0.6 && !(W[i].stair && i && W[i - 1].stair) && clearWay(q, W[i])) { bd = d; best = W.slice(0, i + 1); } } }
    return best;
  }

  // ---- him
  function himNow() {
    const c = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null;
    if (c && c.kind === "player" && P() && P().pos) return { a: PA(), player: true, name: c.name };
    if (c && c.kind === "npc" && c.ped && !c.ped.dead) return { a: c.ped, player: false, name: c.name };
    return null;
  }
  function himPos() { const h = H.him; return !h ? null : h.player ? P().pos : h.a.pos; }
  function himDead() { const h = H.him; return !!h && (h.player ? !!P().dead : !!h.a.dead); }
  function himLow() { const p = P(); return !!(H.him && H.him.player && p && (p.crouch || p.prone)); }
  function himDown() { const h = H.him; if (!h) return false; if (h.a.ko > 0 || h.a.surrender) return true; try { const s = CBZ.vitals && CBZ.vitals.state ? CBZ.vitals.state(h.player ? P() : h.a) : "ok"; return s === "down" || s === "ko"; } catch (e) { return false; } }
  // he is out of their reach: over the wall and away, in the air, in a car that is outside
  function himGone() {
    const q = himPos(), R = mansionRect(), p = P(); if (!q || !R) return true;
    if (H.him.player && CBZ.presTunnel && CBZ.presTunnel.inside()) return true;       // (behind the cupboard: city/prestunnel.js)
    if (H.him.player && p && p._aircraft && (q.y || 0) > 6) return true;
    return q.x < R.minX - 14 || q.x > R.maxX + 14 || q.z < R.minZ - 14 || q.z > R.maxZ + 14;
  }

  // ---- what is said, on the lawn and into his ear
  const SAY = {
    lawn: ["Find him!", "To the house!", "He's in there!", "Don't stop! Go!"], door: ["Put your shoulder into it!", "Again! Again!", "It's giving!"],
    inn: ["Spread out!", "Every room!", "Where is he?"], up: ["Up the stairs!", "He'll be up there!"], empty: ["Not in here.", "Empty.", "Nobody.", "Next one."],
    look: ["Come out!", "We know you're here!", "Check behind that."], found: ["He's here! He's in here!", "There he is!", "I've got him! In here!"], lost: ["Where did he go?", "He was right here!"],
    guns: ["Guns! There are guns in here!", "Take one! Everybody take one!", "Get the vests!"], ready: ["Now find him!", "Who's got ammo? Let's go!", "Now let them try!"],
    take: ["Get hold of him.", "You're coming with us.", "Bring him out. Let them see him."], loose: ["Hold him!", "Don't let him go!"], kill: ["You killed them!", "This is for them!"],
    gone: ["He's not here. He ran.", "He's gone. He left us an empty house."], rout: ["They're killing us! Get out!", "Back! Get back! Out!"], armed: ["He's got a gun!"] };
  /* AND WHEN IT IS THE ARMY (city/presjunta.js): the same machine with soldiers in it. They come out of lorries instead
     of out of a crowd (o.source), carry rifles, break a door faster, and say it their way. */
  const SAYA = {
    lawn: ["Move! To the house!", "First section, with me!", "Go, go!"], door: ["Ram it!", "Again!", "It's giving!"], inn: ["Clear left!", "Room by room!", "Watch the doors!"], up: ["Upstairs!", "On the stairs, go!"],
    empty: ["Clear.", "Nothing here.", "Clear! Next!"], look: ["Come out with your hands up!", "Check behind that.", "Nobody in here?"], found: ["Contact! He's here!", "I've got him! In here!"], lost: ["Where did he go?", "He was right here!"],
    take: ["Grab him.", "You're coming with us, sir.", "Easy, sir. Nobody wants to hurt you."], loose: ["Hold him!", "Don't let him go!"], kill: ["He's shooting! Take him down!", "Put him down!"],
    gone: ["The house is empty, sir. He's gone.", "He's not here. Somebody must've warned him."], rout: ["We're losing too many! Fall back!", "Back to the trucks!"], armed: ["He's got a gun!"] };
  function shout(p, k, secs) { if (!p || p.dead || (H.sayT || 0) > now()) return; H.sayT = now() + 1.1; const L = (H.army ? SAYA : SAY)[k]; H.sayN = (H.sayN | 0) + 1; say(p, L[H.sayN % L.length], secs || 2.2); }
  function radio(k, line) { if (!H.told[k]) { H.told[k] = 1; if (H.him && H.him.player && CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(line, { secs: 3.4 }); } catch (e) {} } } }
  function tell(text, o) { const O = PO(); if (O && O.news) { try { O.news(text, o || { kind: "breaking", cat: "NATION" }); } catch (e) {} } }
  const NAME = { ovaloffice: "in your office", outeroffice: "in the outer office", privatesuite: "in your bedroom", stateresidence: "upstairs in the residence", familysalon: "in the family rooms", familydining: "in the family dining room", stateprivate: "on the top floor", study: "in your study",
    statehall: "in the front hall", statedining: "in the State Dining Room", blueroom: "in the Blue Room", eastroom: "in the East Room", cabinetroom: "in the Cabinet Room", pressroom: "in the press room", chiefofstaff: "in the Chief of Staff's office", vpoffice: "in the Vice President's office" };

  // ---- the bodies
  function order(p, x, z, speed, face) {
    let o = p.moveOrder; if (!o) o = p.moveOrder = { x: 0, z: 0, speed: 0, stop: 0.3, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 };
    o.x = x; o.z = z; o.speed = speed; o.stop = 0.3; o.face = face != null ? face : null; o.strafe = false; o.vffX = o.vffZ = 0; o.leg = false; o.t = CBZ.now || 0;
    if (p.target && p.target.set) p.target.set(x, 0, z);
    p.controlled = true; p.staffPost = null; p.path = null; p.finalGoal = null; p.pause = 0; p.state = "walk"; p._boardRun = false;
  }
  function runTo(p, x, z) {                                      // over open ground: the routed mover, at a run
    p.moveOrder = null; p.controlled = true; p.staffPost = null; p.path = null; p.finalGoal = null; p.pause = 0; p.state = "walk"; p._boardRun = true; p.baseSpeed = Math.max(p.baseSpeed || 0, 2.3);
    if (p.target && p.target.set) p.target.set(x, 0, z);
  }
  function still(p, face) { order(p, p.pos.x, p.pos.z, 0, face); }
  function offWalk(p) { const O = PO(); if (O && O.walkCancel) { try { O.walkCancel(p); } catch (e) {} } }
  function able(p) { return !!(p && !p.dead && !(p.ko > 0) && !p.surrendered && !p.restraint && !p.cuffed && p.pos); }
  function enlist(p, b) {
    if (H.arms > 0 && !H.army && !p.weapon) { H.arms--; p.armed = true; p.weapon = H.arms % 5 === 4 ? "LMG" : H.arms % 2 ? "AK-47" : "Rifle"; p.ammo = 240; p._holstered = false; if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(p); } catch (e) {} } }
    p._stormer = true; p._stormIn = false; p.aggr = 0.98; p.fear = 0; p.path = null; p.rage = null; p._order = null; p._st = { b: b, t: 0, bd: 1e9, side: Math.random() };
    if (p.state === "fight" || p.state === "confront" || p.state === "flee") p.state = "walk";      // (in the middle of a fight at the gate: he lets go of it. Nine of fifteen stood there with their fists up until it was over)
    if (p._pubProp && CBZ.dropHeldProp) { try { CBZ.dropHeldProp(p, null); } catch (e) {} }
    if (CBZ.cityNpcOffense && !p._stormOffense) { p._stormOffense = true; try { CBZ.cityNpcOffense(p, 90, "storming the White House"); } catch (e) {} }
  }
  function letGo(p) {
    if (!p) return;
    offWalk(p); p.huntPlayer = 0; p.rage = null; p._boardRun = false; p.moveOrder = null; p._st = null; if (p.state === "fight" || p.state === "loot") p.state = "walk";
    if (H.army || !(CBZ.mob && CBZ.mob.outAgain && CBZ.mob.outAgain(p))) { p._stormer = false; p._stormIn = false; p.controlled = false; if (!p.dead && CBZ.leave && CBZ.leave.go) { try { CBZ.leave.go(p, { tag: "storm" }); } catch (e) {} } }
  }
  function newBand(near) {
    const M = CBZ.mob; if (!H.source && (!M || !M.promoteStormers)) return null;
    let L = []; try { L = (H.source ? H.source(BAND, near) : M.promoteStormers(H.mob, BAND, near)) || []; } catch (e) { L = []; }
    L = L.filter(function (p) { return able(p) && !p._st; });
    if (!L.length) return null;
    const b = { id: ++H.bandN, men: L, st: "lawn", door: null, room: null, at: null, t: 0, pts: null, crumbs: [], walk: false };
    for (let i = 0; i < L.length; i++) enlist(L[i], b);
    // the door: where the fewest of them are, the one nearest him a little more likely (they see which house has the lights and the guards)
    let best = null, bw = 1e9; for (let i = 0; i < H.doors.length; i++) { const d = H.doors[i], w = H.bands.filter(function (q) { return q.door === d; }).length + (d.broken ? -0.4 : 0) + i * 0.1; if (w < bw) { bw = w; best = d; } }
    b.door = best; H.bands.push(b); H.sent += L.length;
    shout(L[0], "lawn");
    return b;
  }
  const hasHim = function (p) { return !!(H.hold && (p === H.hold.a || p === H.hold.b)); };          // his hands are full
  function lead(b) { for (let i = 0; i < b.men.length; i++) if (able(b.men[i]) && !hasHim(b.men[i]) && b.men[i].state !== "fight" && b.men[i].state !== "loot") return b.men[i]; for (let i = 0; i < b.men.length; i++) if (able(b.men[i])) return b.men[i]; return null; }

  // ---- those in the way
  function blockers() {
    const T = H.block || (H.block = []); T.length = 0;
    // he has told them to put their hands down, and they do; when it turns out that this will kill him, they do not for long
    if (H.truce && H.mean === "kill" && H.t - (H.turned || 0) > 5) { H.truce = false; note("his men do not stand by any longer"); }
    if (H.truce) return T;
    // (a man who has been beaten to the ground and has no gun is not in anybody's way any more, whether he gets up or not: two bands of five
    // fought the same four officers in front of the West Wing for five minutes, down and up again; page, storm3)
    const seen = new Set(), add = function (q) { if (q && !q.dead && q.pos && !(q.ko > 0) && !seen.has(q) && !q._stormer && !(H.down.has(q) && !q.armed)) { seen.add(q); T.push(q); } }, Pr = CBZ.protection;
    try { const g0 = Pr && Pr._presidential ? Pr._presidential().posts : []; for (let i = 0; i < g0.length; i++) if (g0[i].role !== "counter-sniper") add(g0[i].ped); } catch (e) {}
    const D = detail(); for (let i = 0; i < D.length; i++) add(D[i]);
    if (!H.army) try { const L = CBZ.mob.lineGuards(H.mob) || []; for (let i = 0; i < L.length; i++) add(L[i]); } catch (e) {}
    if (H.him && !H.him.player && CBZ.powerGuardsOf) { try { const L = CBZ.powerGuardsOf(H.him.a) || []; for (let i = 0; i < L.length; i++) add(L[i]); } catch (e) {} }
    // Rebuild the count from bodies still on their feet. The per-fight
    // increments alone leak when an attacker falls or switches guards.
    for (const guard of T) guard._stormN = 0;
    for (const b of H.bands) for (const p of b.men) {
      if (able(p) && p.rage && seen.has(p.rage)) p.rage._stormN++;
    }
    return T;
  }
  function between(a, b, g0) {
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = ((g0.x - a.x) * dx + (g0.z - a.z) * dz) / l2;
    return t > 0 && t < 1 && Math.hypot(g0.x - a.x - dx * t, g0.z - a.z - dz * t) < 0.75;
  }
  function inTheWay(p) {
    const T = H.block || [], R = p.armed ? 15 : 5.5;
    let best = null, bd = Infinity;
    // he stands there, in front of them, and his men have empty hands: whoever is not between them or has not laid hands on this man is let be. (Eight
    // guards round him, nine seconds of fists with each: that was the time he had.)
    const q = himPos(), dh = q ? hy(p.pos, q) : 99, there = dh < 9 && Math.abs((q.y || 0) - (p.pos.y || 0)) < 1.6 && canSee(p.pos, q, himLow());
    // (once he has been torn from them they know better: whoever has his hands free keeps one of the guards off the two who hold him)
    const screen = H.taken > 1 && !!H.hold;
    for (let i = 0; i < T.length; i++) {
      const g0 = T[i];
      if (there && !screen && !g0.armed && g0.rage !== p && !between(p.pos, q, g0.pos)) continue;
      if (!able(g0) || (p._st && p._st.skip === g0 && p._st.skipT > now()) ||
          Math.abs((g0.pos.y || 0) - (p.pos.y || 0)) > 1.8) continue;
      const engaged = p.rage === g0, n = g0._stormN | 0;
      if (!engaged && n >= 3) continue;
      const d = hy(g0.pos, p.pos);
      if (d >= R) continue;
      // Stick with a scuffle already in progress. A free officer a step
      // farther away matters more than a third person in the same fight.
      const score = d + (engaged ? -2 : n * 1.25) - (g0.rage === p ? 1 : 0);
      if (score < bd && canSee(p.pos, g0.pos)) { best = g0; bd = score; }
    }
    return best;
  }
  function fightHim(p, t, isHim) {
    offWalk(p); p.moveOrder = null; p.controlled = false; p.staffPost = null; p.pause = 0; p.path = null; p.fear = 0;
    p.rage = t; p.state = "fight"; p._order = { kind: "attack" }; p._boardRun = true; p.huntPlayer = isHim && H.him.player ? 1 : 0;
    if (p.target && p.target.set) p.target.set(t.pos.x, 0, t.pos.z);
  }
  function backFromFight(p) { p.rage = null; p._order = null; p.huntPlayer = 0; p._boardRun = false; p.controlled = true; if (p.state === "fight" || p.state === "confront" || p.state === "loot") p.state = "walk"; }
  // a gun on the floor, near enough to see: he has it (city/peds.js takes it with his hand). Seven seconds; then he goes on without it
  // (behind a table it could be seen and not got at: he stood there for good, and two agents with their guns up stood there opposite him)
  function forTheGun(p) {
    if (p.armed || p._pickingUp || !CBZ.cityNearestDrop || H.t < (p._gunNo || 0)) return !!p._pickingUp;
    const i = CBZ.cityNearestDrop(p.pos.x, p.pos.z, 8, { y: p.pos.y, ped: p }), d = i >= 0 && CBZ.cityDrops ? CBZ.cityDrops[i] : null;
    if (!d || !canSee(p.pos, { x: d.x, y: (d.y || p.pos.y || 0) - 1, z: d.z })) { if (p.state === "loot") p.state = "walk"; return false; }
    if (p.state !== "loot") { offWalk(p); p.moveOrder = null; p.controlled = false; p.path = null; p.rage = null; p._gunT0 = H.t; }
    else if (H.t - (p._gunT0 || 0) > 7) { d._claimedBy = null; p._gunNo = H.t + 30; backFromFight(p); return false; }
    d._claimedBy = p; p.state = "loot"; p._boardRun = true; if (p.target && p.target.set) p.target.set(d.x, 0, d.z);
    if (hy(d, p.pos) <= 2.2 && CBZ.cityPedTakeDrop) CBZ.cityPedTakeDrop(p, i, function (q) { if (q && !q.dead) { q.state = "walk"; q._boardRun = false; H.will = Math.min(1.2, H.will + 0.05); shout(q, "inn"); } });
    return true;
  }

  // ---- in single file behind the first
  function trail(b, L, only) {
    const C = b.crumbs, l = C[C.length - 1], q = L.pos;
    if (!l || hy(l, q) > 0.45 || Math.abs((l.y || 0) - (q.y || 0)) > 0.4) { C.push({ x: q.x, y: q.y || 0, z: q.z }); if (C.length > 170) C.shift(); }      // (75 m of it, and through room after room: with twenty, whoever was held up in the hall stood there until it was over)
    let k = 0;
    for (let i = 0; i < b.men.length; i++) {
      const p = b.men[i]; if (p === L || (only && !only(p)) || !able(p) || hasHim(p) || p.state === "fight" || p.state === "loot" || p._pickingUp) continue;
      k++;
      const w = C[Math.max(0, C.length - 1 - Math.round(k * 1.05 / 0.45))]; if (!w) { still(p, null); continue; }
      const d = hy(w, p.pos), dy = Math.abs((w.y || 0) - (p.pos.y || 0));
      if (d > 5 || dy > 1.6) {
        // he has lost them (a fight on the way): along the trail from the bit of it nearest him
        let bi = -1, bd = 6; for (let j = 0; j < C.length; j++) { const e = hy(C[j], p.pos); if (Math.abs((C[j].y || 0) - (p.pos.y || 0)) < 1 && e < bd + 0.4) { bd = Math.min(bd, e); bi = j; } }      // (the last time he came by there)
        if (bi >= 0) { const n = C[Math.min(C.length - 1, bi + 2)]; order(p, n.x, n.z, 3.8); continue; }
      }
      order(p, w.x, w.z, d > 2.2 ? 3.8 : d > 0.5 ? 2.7 : 0);
    }
  }
  function walkBand(b, pts, speed) {
    const L = lead(b), O = PO(); if (!L || !pts || !pts.length || !O || !O.walkHouse) return false;
    const e = pts[pts.length - 1]; b.pts = pts; b.walk = true; b.lead = L; b.t = 0;
    return O.walkHouse(L, { x: e.x, y: e.y || 0, z: e.z, pts: pts.map(function (q) { return { x: q.x, y: q.y, z: q.z, door: q.door, stair: q.stair }; }) }, { tag: "storm", speed: speed || 2.7, done: function (ok) { if (b.lead === L) { b.walk = false; b.ok = ok; } } });
  }
  // WITH EMPTY HANDS, and there are guns in this house
  function unarmed(b) { let n = 0; for (let i = 0; i < b.men.length; i++) if (able(b.men[i]) && !b.men[i].armed) n++; return n; }
  function wantsArms(b) { return !H.army && !b.fitted && !!CBZ.whArmoury && unarmed(b) > 0 && CBZ.whArmoury.left(false) > 0; }
  function armUp(b, L) {
    const A = CBZ.whArmoury, V = CBZ.verbs, late = function (p) { return p !== L && p._st && !p._st.inn && !(p._st.inn = A.inside(p.pos)); }; let busy = 0;
    trail(b, L, late);                                           // (who is still in the corridor comes round by the door like the first)
    if (!b.fit) {
      b.fit = { n: 0 }; H.sayT = 0; shout(L, "guns", 2.6);
      if (!H.told.armory) { H.told.armory = 1; note("they are in the armory"); radio("armory", "They're in the armory, sir. They've got our guns."); tell("Protesters have broken into the White House armory and are arming themselves."); }
    }
    for (let i = 0; i < b.men.length; i++) {
      const p = b.men[i], q = p._st; if (!able(p) || !q || p.state === "fight" || p.state === "loot") continue;
      if (late(p)) { if (b.t < 16) busy++; continue; }
      if (q.hand) { if (b.t < q.hand) { busy++; continue; } q.hand = 0; q.slot = null; }      // (his hand is on it)
      if (!q.slot && !q.fitted) { const s = A.claim(p, !!p.armed); if (s) { q.slot = s; q.by = b.t + 9; } else if (A.left(!!p.armed) <= 0 || b.t > 24) q.fitted = true; else busy++; }
      const s = q.slot; if (!s) { still(p, null); continue; }
      busy++; if (b.t > q.by) { q.slot.whoT = 0; q.slot = null; q.miss = (q.miss | 0) + 1; q.fitted = q.miss > 1; continue; }
      const d = Math.hypot(s.by.x - p.pos.x, s.by.z - p.pos.z), face = Math.atan2(s.x - s.by.x, s.z - s.by.z);
      if (d > 0.32 && !(d < 0.85 && b.t > q.by - 6)) { order(p, s.by.x, s.by.z, d > 1.6 ? 3.2 : 1.9, d < 0.8 ? face : null); continue; }
      still(p, face); q.hand = b.t + 2.4;
      const got = function () { if (!p._st || !able(p) || !A.loot(s, p)) return; b.fit.n++; H.fresh = H.t; H.will = Math.min(1.2, H.will + 0.02); q.hand = b.t + 0.35; if (s.kit) q.fitted = true; };
      if (!V || !V.pickup || !V.pickup(p, { x: s.x, y: s.y, z: s.z, kind: s.kit ? "box" : "gun" }, { key: s, pose: "grip", onTaken: got })) got();
    }
    if (busy && b.t < 36) return;
    const r = b.room; r.done = true; r.by = null; H.searched++; H.fresh = H.t; b.fitted = true; b.room = null; b.st = "in"; note("armed in the armory: " + b.fit.n + " things taken"); H.sayT = 0; shout(L, "ready", 2.6);
  }
  function claim(b) {
    const arms = wantsArms(b);
    const L = rooms(); let best = null, bs = 1e9, legs = null; const from = b.at || joinAt((lead(b) || {}).pos || { x: 0, z: 0 });
    for (let i = 0; i < L.length; i++) {
      const r = L[i]; if (r.house !== b.house || r.by || !r.way || (r.done && !(arms && r.key === "armory"))) continue;
      const g0 = legOf(from, r.way); if (!g0) continue;
      let s = len(g0);
      if (H.heard && H.heard.house === r.house) s -= Math.abs(H.heard.y - r.y) < 1.5 ? Math.max(0, 60 - hy(H.heard, r) * 2) : 0;
      if (arms && r.key === "armory") s -= 1000;
      if (r.key === "ovaloffice" || r.key === "privatesuite") s -= 9;            // where a President is, if you ask anybody
      if (s < bs) { bs = s; best = r; legs = g0; }
    }
    if (best) { best.by = b; b.room = best; b.legs = legs; }
    return best;
  }
  function openUp(d) {                                            // the door gives
    d.broken = true; H.fresh = H.t; H.will = Math.min(1.2, H.will + 0.08);
    if (!H.army) try { CBZ.mob.forceDoor(H.mob, { x: d.x, z: d.z }); } catch (e) {}
    if (CBZ.sfxAt) { try { CBZ.sfxAt("collapse", d.x, d.z, { vol: 0.5 }); } catch (e) {} }
    if (!H.inT) { H.inT = H.t; tell(H.army ? "Soldiers have entered the White House." : "Protesters have broken into the White House."); }
    radio("door:" + d.name, d.name === "wing" ? "They're in the West Wing, sir. The door's down." : "The front door's gone, sir. They're in the house.");
    note("door " + d.name);
  }

  /* WHOEVER IS IN ANOTHER ROOM. Thirty people fight and look under tables while he sits in the cabinet room: those further off
     than a room's length, or on another floor, think and step one picture in three (city/peds.js). Not a man of them is fewer. */
  function hushed(p) { const q = P(); if (!q || !q.pos || !p.pos) return; const d = Math.hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z), dy = Math.abs((p.pos.y || 0) - (q.pos.y || 0)); if (d > 26 || (d > 9 && dy > 2.4)) p._quietT = (CBZ.now || 0) + 650; }
  // Keep the same side of the lawn as the band in front reaches the
  // porch. New arrivals can use the lane it vacated.
  const LAWN_OFFSETS = [0, -3, 3, -1.5, 1.5];
  function lawnLane(b) {
    if (b.laneDoor === b.door) return b.lane;
    let used = 0;
    for (const other of H.bands) {
      if (other !== b && other.st === "lawn" && other.laneDoor === b.door) used |= 1 << other.lane;
    }
    let row = 0;
    while (row + 1 < LAWN_OFFSETS.length && (used & (1 << row))) row++;
    b.laneDoor = b.door;
    b.lane = row;
    return row;
  }
  function porchOffset(b) {
    let offset = 0;
    for (const other of H.bands) {
      if (other === b) break;
      if (other.door === b.door && other.st === "door") offset += other.men.length;
    }
    return offset;
  }
  function tickBand(b, dt) {
    for (let i = b.men.length - 1; i >= 0; i--) { const p = b.men[i]; if (!p || p.dead || !p._stormer || (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0)) { b.men.splice(i, 1); if (p && p.dead) fell(p); } }
    if (!b.men.length) { drop(b); return; }
    b.t += dt;
    const L = lead(b); if (!L) return;
    if (b.lead && b.lead !== L && b.walk) { offWalk(b.lead); b.walk = false; if (b.st === "go") { b.at = null; b.legs = null; if (b.room) b.room.by = null; b.room = null; b.st = "in"; } b.lead = L; }
    // each of them: what is in front of him, what is on the floor
    for (let i = 0; i < b.men.length; i++) {
      const p = b.men[i]; if (!able(p)) continue;
      p._stormIn = !/^(lawn|to|door)$/.test(b.st) && (b.st !== "leave" || p._stormIn) && !!houseOf(p.pos);           // (under the porch, at a door that still holds, he is outside: hands, not guns)
      if ((p._st.t -= dt) > 0) continue; p._st.t = 0.25; hushed(p);
      if (H.phase === "out" || b.st === "leave") { if (p.state === "fight" && (p.rage !== H.him.a || H.mean !== "kill")) backFromFight(p); continue; }       // (they have him, and want him out: nobody beats him to death over a curfew on his own step)
      if (hasHim(p)) continue;
      const g0 = inTheWay(p);
      if (p.rage && p.rage === H.him.a) { if (!(H.mean === "kill" || H.armed) || himDead() || !canSee(p.pos, himPos(), himLow())) backFromFight(p); continue; }
      if (g0) {
        if (p.rage !== g0) { if (p.rage && p.rage._stormN) p.rage._stormN--; fightHim(p, g0); g0._stormN = (g0._stormN | 0) + 1; p._st.fT = now(); }
        else if (!(H.taken > 1 && H.hold) && !p.armed && (!g0.armed || !p._stormIn) && now() - p._st.fT > 9) { p._st.skip = g0; p._st.skipT = now() + 12; if (g0._stormN) g0._stormN--; backFromFight(p); }      // (fists against fists, and nobody falls: he did not come here for this man, he goes past him)
        continue;
      }
      if (p.rage || p.state === "fight" || p.state === "confront") { if (p.rage && p.rage._stormN) p.rage._stormN--; backFromFight(p); }
      forTheGun(p);
    }
    if (b.st === "lawn") {                                         // over the grass at a run, each for himself
      const N = HOUSE.lanes[b.door.name], q = N ? N.from : Object.assign(doorIn(b.door, -9), { y: 0 });
      const row = H.army ? 0 : lawnLane(b), lane = LAWN_OFFSETS[row];
      for (let i = 0; i < b.men.length; i++) {
        const p = b.men[i]; if (!able(p) || p.state === "fight" || p.state === "loot" || p._pickingUp) continue;
        if ((p._st.g = (p._st.g || 0) - dt) <= 0 || p.state !== "walk") {
          p._st.g = 0.5 + p._st.side * 0.2;
          if (H.army) { runTo(p, q.x + (i % 3 - 1) * 1.1, q.z + (i % 2) * 1.2); continue; }
          const side = lane + (i < 3 ? i - 1 : i - 3.5);
          const back = (row >= 3 ? 2.4 : 0) + (i >= 3 ? 1.1 : 0) + p._st.side * 0.16;
          runTo(p, q.x + side * b.door.nz - back * b.door.nx, q.z - side * b.door.nx - back * b.door.nz);
        }
      }
      // half a minute and still not there (a car on the court, a hedge): the way as it is planned, from where he is
      if (b.t > 26 && hy(L.pos, q) >= 6 && (H.planT || 0) < now() && (b.nextPlan || 0) < now()) { H.planT = now() + 0.6; b.nextPlan = now() + 8; const e = N ? N.pts[N.pts.length - 1] : q; let w = null; try { w = PO().houseRoute({ x: L.pos.x, y: 0, z: L.pos.z }, { x: e.x, y: 0, z: e.z }); } catch (e2) { w = null; } if (w && walkBand(b, w, 3.6)) { b.st = "to"; b.t = 0; b.crumbs.length = 0; return; } }
      if (hy(L.pos, q) < 6 || hy(L.pos, b.door) < 4 || (b.t > 45 && hy(L.pos, q) < 16)) { b.st = "to"; b.t = 0; b.crumbs.length = 0; const P2 = N ? N.pts.slice(1) : []; if (hy(L.pos, b.door) < 4 || !walkBand(b, P2, 3.8)) b.walk = false; }
      return;
    }
    if (b.st === "to") { b.laneDoor = null; trail(b, L); if (!b.walk || b.t > 45) { if (b.walk) offWalk(L); b.walk = false; b.st = "door"; b.t = 0; } return; }
    if (b.st === "door") {
      const d = b.door, N = HOUSE.lanes[d.name], C = N ? N.spots : [doorIn(d, -1.5)]; let at = 0;
      const offset = d.broken || H.army ? 0 : porchOffset(b);
      for (let i = 0, k = offset; i < b.men.length; i++) {
        const p = b.men[i]; if (!able(p) || p.state === "fight" || p.state === "loot" || p._pickingUp) continue;
        const c = C[k++ % C.length], e = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (hy(p.pos, d) < 3) at++;
        if (e < 5) order(p, c.x, c.z, e > 0.4 ? 2.4 : 0, Math.atan2(d.nx, d.nz)); else if ((p._st.g = (p._st.g || 0) - dt) <= 0 || p.state !== "walk") { p._st.g = 0.6; runTo(p, c.x, c.z); }
      }
      if (!at && b.t > 12 && hy(L.pos, d) > 5) { b.st = "lawn"; b.t = 0; return; }             // pushed off it: again
      if (d.broken) { if (at || hy(L.pos, d) < 3.5) { b.st = "in"; b.house = d.name; b.at = null; b.t = 0; shout(L, "inn"); } return; }
      if (at) {
        d.did += at * dt; d.thud -= dt; if (d.thud <= 0) { d.thud = 0.9; if (CBZ.sfxAt) { try { CBZ.sfxAt("thud", d.x, d.z, { vol: 0.5 + at * 0.1 }); } catch (e) {} } shout(L, "door"); radio("at:" + d.name, d.name === "wing" ? "They're at the West Wing door, sir." : "They're at the front door, sir. It won't hold long."); }
        if (d.did >= d.need) openUp(d);
      }
      return;
    }
    if (b.st === "in") {                                           // the next room
      b.house = houseOf(L.pos) || b.house; if (!b.house) { b.st = "lawn"; b.t = 0; return; }
      if (H.last && now() - H.last.t < 12 && H.last.house === b.house) { b.st = "him"; b.planT = 0; return; }
      const r = claim(b);
      if (!r) {
        // nothing left in this house: across to the other one, or it is over
        const o = H.doors.filter(function (d) { return d.name !== b.house && rooms().some(function (q) { return q.house === d.name && q.way && !q.done && !q.by; }); })[0];
        const w = b.at || joinAt(L.pos), D = H.doors.filter(function (d) { return d.name === b.house; })[0];
        if (o) { b.door = o; b.st = "cross"; b.at = null; walkBand(b, (w ? w.slice().reverse() : []).concat([doorIn(D, -3)]), 2.9); }
        else { b.st = "wait"; b.t = 0; }
        return;
      }
      if (r.y > (L.pos.y || 0) + 2) shout(L, "up");
      if (NAME[r.key] && (r.key === "ovaloffice" || r.key === "privatesuite" || r.y > 2)) b.radio = r;
      b.st = walkBand(b, b.legs, 2.8) ? "go" : "in"; if (b.st === "in") { r.by = null; r.done = true; }
      return;
    }
    if (b.st === "go") {
      trail(b, L);
      if (b.walk && b.t < 75) return;
      const r = b.room; b.at = r.way; b.t = 0;
      if (hy(L.pos, r.spot) > 3 || Math.abs((L.pos.y || 0) - r.y) > 1.2) { offWalk(L); r.by = null; r.tries = (r.tries | 0) + 1; if (r.key === "armory") b.fitted = true; if (r.tries > 1) r.done = true; b.at = joinAt(L.pos); b.room = null; b.st = "in"; return; }
      b.st = "look"; shout(L, "look"); if (b.radio === r) { radio("room:" + r.key, "They're " + NAME[r.key] + ", sir."); }
      return;
    }
    if (b.st === "look" && b.room.key === "armory" && (b.fit || wantsArms(b))) { if (!b.fitted) { armUp(b, L); return; } }
    if (b.st === "look") {
      const r = b.room, C = r.corners || []; let k = 0;
      for (let i = 0; i < b.men.length; i++) { const p = b.men[i]; if (!able(p) || p.state === "fight" || p.state === "loot" || p._pickingUp) continue; const c = p === L ? r.spot : C[k++ % Math.max(1, C.length)] || r.spot, e = hy(c, p.pos); order(p, c.x, c.z, e > 0.6 ? 2.6 : 0, e > 0.6 ? null : Math.atan2(c.x - r.spot.x, c.z - r.spot.z) + (p === L ? b.t * 1.4 : 0)); }
      if (b.t < LOOK_T) return;
      r.done = true; r.by = null; H.searched++; H.fresh = H.t; b.room = null; b.st = "in"; if (b.id % 2) shout(L, "empty");
      return;
    }
    if (b.st === "cross") {
      trail(b, L);
      if (b.walk && b.t < 60) return;
      b.st = "lawn"; b.t = 0; b.crumbs.length = 0; return;
    }
    if (b.st === "him") { afterHim(b, L, dt); return; }
    if (b.st === "wait") { for (let i = 0; i < b.men.length; i++) { const p = b.men[i]; if (able(p) && p.state !== "fight" && p.state !== "loot") still(p, null); } return; }
    if (b.st === "leave") {
      trail(b, L);
      if (b.walk && b.t < 80) return;
      for (let i = b.men.length - 1; i >= 0; i--) letGo(b.men[i]);
      b.men.length = 0; drop(b);
    }
  }
  function drop(b) { const i = H.bands.indexOf(b); if (i >= 0) H.bands.splice(i, 1); if (b.room && b.room.by === b) b.room.by = null; }
  function fell(p) {                                               // one of theirs is dead: who, where, and what it does to the rest
    H.killed++; H.fresh = H.t; H.will -= (p._stormIn || p.armed ? 0.085 : 0.05) + (H.t - (H.lastFell != null ? H.lastFell : -99) < 5 ? 0.02 : 0); H.lastFell = H.t;      // (two in a breath is worse than two)
    // they came to put him out. Nine of them shot dead on the way to him, and whoever gets there wants something else
    if (H.mean === "take" && !H.hold && H.phase === "in" && H.blood + H.killed * 0.07 >= 0.6) { H.mean = "kill"; H.turned = H.t; note("now they want him dead"); if (H.seenBy && able(H.seenBy)) { H.sayT = 0; shout(H.seenBy, "kill", 2.8); } }
    const by = (p._vt && p._vt.by) || p.mem; if (by && by.pos && houseOf(p.pos)) { H.heard = { x: by.pos.x, y: by.pos.y || 0, z: by.pos.z, house: houseOf(by.pos) || houseOf(p.pos), t: now() }; if (H.him && by === H.him.a) { H.hisKills++; H.armed = true; } }
  }

  function dark() { let h = 12; try { h = CBZ.citySunHour ? CBZ.citySunHour() : 12; } catch (e) {} return h < 6 || h > 20; }
  // ---- he has been seen
  function eyes() {
    const q = himPos(); if (!q || himDead() || himGone()) return;
    const house = houseOf(q), far = house ? SIGHT : dark() ? 22 : 48;      // (across a lawn by day they know him from the gate drive)
    // (four lines of sight a look, not fifteen: whoever was not asked now is asked at the next one, a quarter of a second on)
    const ALL = []; for (let k = 0; k < H.bands.length; k++) for (let i = 0; i < H.bands[k].men.length; i++) ALL.push(H.bands[k].men[i]);
    let looks = 0; const n0 = ALL.length ? (H.eyeAt | 0) % ALL.length : 0;
    for (let e0 = 0; e0 < ALL.length; e0++) {
      const p = ALL[(n0 + e0) % ALL.length]; if (!able(p)) continue; if (looks >= 4) { H.eyeAt = (n0 + e0) % ALL.length; return; }
      const dx = q.x - p.pos.x, dz = q.z - p.pos.z, d = Math.hypot(dx, dz); if (d > far || Math.abs((q.y || 0) - (p.pos.y || 0)) > 2.4) continue;
      const h = p.group ? p.group.rotation.y : 0; if (d > (himLow() ? 1.6 : 2.6) && (Math.sin(h) * dx + Math.cos(h) * dz) / (d || 1) < 0.25) continue;      // behind him: he does not see it
      if (himLow() && d > 9) continue;
      looks++; if (!canSee(p.pos, q, himLow())) continue;
      const fresh = !H.last || now() - H.last.t > 6;
      H.last = { x: q.x, y: q.y || 0, z: q.z, t: now(), house: house }; H.seenBy = p;
      if (house && house === houseOf(p.pos)) { H.known++; H.spot = H.last; }     // (from the lawn, through a window, is not "found")
      if (d < 3) H.fresh = H.t;
      if (fresh) {
        H.finds++; H.fresh = H.t; H.will = Math.min(1.3, H.will + (H.finds === 1 ? 0.15 : 0.03)); H.sayT = 0; shout(p, "found", 2.8); note("seen by " + (p.name || "?"));
        // whoever can hear the shout comes; the rest of the house has it from mouth to mouth in a few seconds
        for (let j = 0; j < H.bands.length; j++) { const b = H.bands[j], l = lead(b); if (l && (house == null ? /^(lawn|to|door|in|go|look|wait)$/.test(b.st) && (b.house == null || !houseOf(l.pos) || hy(l.pos, q) < 30) : /^(in|go|look|wait)$/.test(b.st) && b.house === house)) { b.told = now() + Math.min(5, hy(l.pos, q) / 9); } }
      }
      return;
    }
  }
  function toHim(b) {                                              // let everything else be
    if (b.st === "him" || b.st === "leave" || b.st === "cross" || (/^(lawn|to|door)$/.test(b.st) && houseOf(H.last))) return;
    if (b.lead) offWalk(b.lead); b.walk = false; if (b.room) { b.room.by = null; b.room = null; } b.at = null; b.st = "him"; b.planT = 0; b.crumbs.length = 0;
  }
  // the rooms round where he was, the nearest first
  function lookAgain(q) {
    const R = rooms(); for (let i = 0; i < R.length; i++) if (R[i].done && Math.abs(R[i].y - q.y) < 1.5 && hy(R[i], q) < 16) { R[i].done = false; R[i].tries = 0; }
    H.heard = { x: q.x, y: q.y, z: q.z, house: q.house, t: now() };
  }
  function afterHim(b, L, dt) {
    const q = H.last, p0 = himPos(); if (!q || !p0) { b.st = "in"; return; }
    if (now() - q.t > 1.2 && hy(L.pos, q) < 2.2 && Math.abs((L.pos.y || 0) - q.y) < 1.5) {
      // where he was, and he is not: the rooms near it again
      if (now() - q.t > 3) { shout(L, "lost"); lookAgain(q); H.last = null; b.at = joinAt(L.pos); b.st = "in"; return; }
    }
    let seen = false;
    for (let i = 0; i < b.men.length; i++) {
      const p = b.men[i]; if (!able(p) || p.state === "loot" || p._pickingUp || hasHim(p)) continue;
      if (p.state === "fight" && p.rage) continue;
      const d = hy(p.pos, p0), level = Math.abs((p.pos.y || 0) - (p0.y || 0)) < 1.6, see = level && d < (houseOf(p0) ? SIGHT : 50) && now() - q.t < 0.8 && (d < 1.4 || canSee(p.pos, p0, himLow()));
      if (!see) continue;
      seen = true;
      if (H.hold) { const e = d < 1.9 ? 0 : 2.6; order(p, p0.x, p0.z, e, Math.atan2(p0.x - p.pos.x, p0.z - p.pos.z)); continue; }
      if ((H.mean === "kill" || H.armed) && !himDown()) { if (H.mean === "kill") shout(p, "kill"); fightHim(p, H.him.a, true); continue; }
      if (H.mean === "kill") { fightHim(p, H.him.a, true); continue; }
      if (d < 1.75 && !(p._st.no > now())) { seize(p); continue; }
      order(p, p0.x, p0.z, d > 3 ? 4.4 : 2.8);
    }
    if (seen) { if (b.walk) { offWalk(b.lead); b.walk = false; } b.crumbs.length = 0; return; }
    // round a corner, up a stair: to where he was last seen
    b.planT = (b.planT || 0) - dt;
    if (!b.walk && b.planT <= 0 && (H.planT || 0) < now() && (!PO().mayPlan || PO().mayPlan())) { b.planT = 1.6; H.planT = now() + 0.5; let w = null; try { w = PO().houseRoute(L.pos, { x: q.x, y: q.y, z: q.z }); } catch (e) { w = null; } if (!w || !walkBand(b, w, 3.6)) { b.fail = (b.fail | 0) + 1; if (b.fail > 3) { b.fail = 0; lookAgain(q); H.last = null; b.at = joinAt(L.pos); b.st = "in"; return; } } else b.fail = 0; }
    trail(b, L);
  }

  /* THEY CAME TO KILL. Fists alone never do in this game: a man at his last lies
     there, gets up, lies there (systems/vitals.js; page, storm-b: seventy seconds
     of blows, and he stood at one). With several of them over him it is not a
     brawl. He has the seconds in which nobody reaches him. */
  function finishHim(dt) {
    if (H.mean !== "kill" || H.phase !== "in" || !H.him.player || himDead() || !(himDown() || (P().hp || 0) <= 1.5)) return;
    const q = himPos(); let n = 0, by = null;
    for (let k = 0; k < H.bands.length; k++) for (let i = 0; i < H.bands[k].men.length; i++) { const p = H.bands[k].men[i]; if (able(p) && p.rage === H.him.a && hy(p.pos, q) < 1.9 && Math.abs((p.pos.y || 0) - (q.y || 0)) < 1.2) { n++; by = by || p; } }
    if (!n) return;
    H.onHim = (H.onHim || 0) + dt * Math.min(3, n);
    if (H.onHim > 6 && CBZ.cityKillPlayer) CBZ.cityKillPlayer(H.army ? "killed by the army in your own house" : "beaten to death by the crowd", { attacker: by, fromX: by.pos.x, fromZ: by.pos.z });
  }
  /* HIS MEN DO NOT STAND BY. A gun or none: whoever of them is in the room takes
     hold of the one who has him, or who is on him. */
  function guardsAnswer() {
    const q = himPos(), T = H.block || []; if (!q || H.phase === "over" || H.truce) return;       // (he has told them to stop)
    for (let i = 0; i < T.length; i++) {
      const g0 = T[i];
      if (!able(g0) || (g0.rage && !g0.rage.dead)) continue;
      const near = hy(g0.pos, q) <= 8 && Math.abs((g0.pos.y || 0) - (q.y || 0)) <= 1.6;
      let best = null, bd = 9;
      // A guard at the porch can defend himself even when the President
      // is upstairs. Do not send him chasing people across the lawn.
      if ((g0._stormN | 0) > 0 && (H.taken > 1 || (!near && !H.army))) {
        for (const b of H.bands) for (const p of b.men) {
          if (!able(p) || p.rage !== g0 || Math.abs((p.pos.y || 0) - (g0.pos.y || 0)) > 1.6) continue;
          const d = hy(p.pos, g0.pos);
          if (d < 3 && d < bd && canSee(g0.pos, p.pos)) { best = p; bd = d; }
        }
      }
      if (!near && !best) continue;
      if (!best) for (let k = 0; k < H.bands.length; k++) for (let j = 0; j < H.bands[k].men.length; j++) { const p = H.bands[k].men[j]; if (!able(p) || !(hasHim(p) || p.rage === H.him.a || p._turned)) continue; const d = hy(p.pos, g0.pos) + (p._onMe && p._onMe !== g0 && able(p._onMe) ? 3 : 0); if (d < bd && canSee(g0.pos, p.pos)) { bd = d; best = p; } }
      if (!best) continue;
      best._onMe = g0; g0.moveOrder = null; g0.controlled = false; g0.path = null; g0.pause = 0; g0.rage = best; g0.state = "fight"; if (g0.target && g0.target.set) g0.target.set(best.pos.x, 0, best.pos.z);
    }
  }

  // ---- hands on him
  function seize(p) {
    const V = CBZ.verbs, h = H.him; if (!V || !V.escort || H.hold || h.a._cbzSeat || (h.player && (P().driving || P()._vehicle || P()._aircraft))) return false;
    let S = null; const down = himDown();
    try { S = down && V.drag ? V.drag(p, h.player ? V.playerActor() : h.a, { far: true }) : V.escort(p, h.player ? V.playerActor() : h.a, { far: true, struggle: h.player ? 0 : 0.25 }); } catch (e) { S = null; }
    if (!S) { H.noHold = (H.noHold | 0) + 1; return false; }
    offWalk(p); p.moveOrder = null; p.controlled = true;
    if (!h.player) { offWalk(h.a); h.a.moveOrder = null; h.a.controlled = true; h.a.path = null; h.a.rage = null; h.a.state = "walk"; }
    H.hold = { S: S, a: p, b: null, pts: null, i: 0, t: 0 }; H.taken++; H.fresh = H.t; if (H.heldAt == null) H.heldAt = H.t; H.sayT = 0; shout(p, "take", 2.6); note("held by " + (p.name || "?"));
    return true;
  }
  /* SEVEN SECONDS IN ONE PLACE (three abreast on a stair, a chair, a guard in the
     doorway): the one who has him takes him along by himself, along the way they
     know, whoever stands there. The way was found for a walking man, so it goes
     through no wall. */
  function carry(K, q, w, d, ux, uz, dt) {
    const A = K.a.pos, s = Math.min(d, pace().carry * dt), k = Math.min(1, s / Math.max(d, 0.05)), up = ((w.y || 0) - (q.y || 0)) * k;
    for (const o of [A, q]) { o.x += ux * s; o.z += uz * s; o.y = (o.y || 0) + up; }
    K.a.moveOrder = null; K.a.path = null; if (K.a.target && K.a.target.set) K.a.target.set(A.x, 0, A.z);
    if (K.a.group) K.a.group.rotation.y = Math.atan2(ux, uz);
  }
  function tickHold(dt) {
    const K = H.hold, V = CBZ.verbs, q = himPos(); if (!K) return;
    K.t += dt;
    if (himDead()) { H.hold = null; return; }
    if (!K.S || K.S.done || !able(K.a) || K.S.tFree) {               // torn loose, or the man who had him is down
      if (K.S && !K.S.done && V.release) { try { V.release(K.S); } catch (e) {} }
      if (K.b && V.unassist) V.unassist(K.b);
      H.hold = null; H.last = { x: q.x, y: q.y || 0, z: q.z, t: now(), house: houseOf(q) }; H.sayT = 0; if (H.seenBy && able(H.seenBy)) shout(H.seenBy, "loose"); note("loose"); return;
    }
    H.last = { x: q.x, y: q.y || 0, z: q.z, t: now(), house: houseOf(q) };
    if (K.S.phase === "approach" && K.t > 4) {                         // a table between them: he lets that be, and goes round
      try { V.release(K.S); } catch (e) {} if (V.cancel) { try { V.cancel(K.S); } catch (e) {} } K.a._st && (K.a._st.no = now() + 3); H.hold = null; return;
    }
    if (!K.b && !K.carry && K.S.phase !== "approach" && V.assist) { let best = null, bd = 6; for (let k = 0; k < H.bands.length; k++) for (let i = 0; i < H.bands[k].men.length; i++) { const p = H.bands[k].men[i]; if (p !== K.a && able(p) && p.state !== "fight" && hy(p.pos, q) < bd && Math.abs((p.pos.y || 0) - (q.y || 0)) < 1) { bd = hy(p.pos, q); best = p; } } if (best) { offWalk(best); best.moveOrder = null; if (V.assist(best, K.S)) K.b = best; } }
    if (K.b && !able(K.b)) { if (V.unassist) V.unassist(K.b); K.b = null; }
    if (H.phase === "out") return;                                  // (they stand with him between them)
    if (!K.pts && K.S.phase !== "approach" && K.t > 0.6) {
      const h = houseOf(q), D = H.doors.filter(function (d) { return d.name === h; })[0] || H.doors[0]; let w = null;
      if (h) { try { w = PO().houseRoute({ x: q.x, y: q.y || 0, z: q.z }, doorIn(D, 1.2)); } catch (e) { w = null; } if (!w) { const j = joinAt(q); w = j ? j.slice().reverse() : null; } }
      K.pts = (w || []).concat([doorIn(D, -1.5), Object.assign(doorIn(D, -5.4), { y: 0 })]); K.i = 0; K.step = K.pts[K.pts.length - 1];
      if (h && !D.broken) openUp(D);
    }
    if (!K.pts || K.S.phase === "approach") return;
    const w = K.pts[K.i]; if (!w) return;
    const dx = w.x - q.x, dz = w.z - q.z, d = Math.hypot(dx, dz);
    const O = PO(); if (O && O.openDoorAt && (K.doorT = (K.doorT || 0) - dt) <= 0) { K.doorT = 0.2; O.openDoorAt(q.x, q.z, q.y || 0, 2); }
    if (d < (K.i < K.pts.length - 1 ? 0.34 : 0.8)) { K.i++; K.pd = null; K.stuck = 0; if (K.i >= K.pts.length) onTheStep(); return; }          // (three abreast through a doorway: no corner is cut)
    if (K.pd == null || d < K.pd - 0.02) { K.pd = d; K.stuck = 0; } else K.stuck += dt;
    // no way on (somebody, a chair, a door): the way out again from where they are; the third time one point further along it
    if (!K.at || hy(K.at, q) > 2 || Math.abs((K.at.y || 0) - (q.y || 0)) > 1) K.at = { x: q.x, y: q.y || 0, z: q.z, t: K.t };       // (two metres further on, whatever way)
    if (K.t - K.at.t > pace().wait && !K.carry) { K.carry = true; note("they carry him"); if (K.b && V.unassist) { V.unassist(K.b); K.b = null; } }
    if (K.carry) { carry(K, q, w, d, dx / d, dz / d, dt); return; }
    if (K.stuck > 3.5) { K.stuck = 0; K.pd = null; if ((K.again = (K.again | 0) + 1) % 3) K.pts = null; else if (K.i < K.pts.length - 1) K.i++; return; }
    const ux = dx / d, uz = dz / d, work = K.S.verb === "drag" ? 0 : K.S.work || 0.6;
    // (his own legs go nowhere by themselves meanwhile: city/wanted.js marchTo does the same)
    for (const p of [K.a, K.b]) if (p) { p.moveOrder = null; p.path = null; if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z); }
    try { V.walk(K.S, K.S, w.x - ux * work, w.z - uz * work, pace().walk, dt, Math.atan2(ux, uz)); } catch (e) {}
    if (H.him.player && CBZ.cam) { const want = Math.atan2(ux, uz) + Math.PI; CBZ.cam.yaw = CBZ.lerpAngle ? CBZ.lerpAngle(CBZ.cam.yaw, want, 1 - Math.pow(0.55, dt)) : want; }
  }

  /* ---- YOU SEE IT FROM WHERE THEY STAND
     Through the house he is followed from behind, as always. On the step the lens
     goes to the people: in front of him, at the height of a man's eyes, him and
     whoever holds him in the picture, the broken door behind them. (From behind
     it showed a pillar and the back of a head: page, storm4.) The spot is looked
     for: nothing solid and nobody's head between, straight ahead first; when
     somebody stands in it for half a second, the next one. It is
     city/cinematics.js's lens, and it is his again three seconds after they let
     go of him, or when he tears loose, or dies. */
  const SHOT = { on: false, x: 0, y: 0, z: 0, badT: 0, look: 0, moved: 0 };
  function outOfDoor(q) { let D = null, bd = 1e9; for (let i = 0; i < H.doors.length; i++) { const d = hy(H.doors[i], q); if (d < bd) { bd = d; D = H.doors[i]; } } return D ? { x: -D.nx, z: -D.nz } : { x: 0, z: 1 }; }
  function shotAt() { const q = himPos(), a = H.hold && H.hold.a && H.hold.a.pos, k = a && hy(a, q) < 1.6 ? 0.36 : 0; return { x: q.x + (a ? (a.x - q.x) * k : 0), y: (q.y || 0) + 1.22, z: q.z + (a ? (a.z - q.z) * k : 0) }; }
  // how many heads stand between the lens and him, and is there anything solid (Infinity)
  function lensBlocked(x, y, z, c) {
    const dx = x - c.x, dz = z - c.z, l2 = dx * dx + dz * dz, len = Math.sqrt(l2 + (y - c.y) * (y - c.y)); let n = 0;
    if (CBZ.camClearDist ? CBZ.camClearDist(c.x, c.y, c.z, x, y, z, 0.22) < len - 0.02 : CBZ.clearLineOfFire && !CBZ.clearLineOfFire(x, y, z, c.x, c.y, c.z)) return Infinity;
    const E = CBZ.estateLamps || []; for (let i = 0; i < E.length; i++) if (E[i].y < c.y + 3 && Math.hypot(E[i].x - x, E[i].z - z) < 1.6) { n++; break; }      // (not with a lantern hanging into the picture)
    const L = CBZ.cityPeds || [];
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (!p || p.dead || p.ko > 0 || !p.pos || p === (H.hold && H.hold.a) || p === (H.hold && H.hold.b) || Math.abs((p.pos.y || 0) - (c.y - 1.22)) > 1.6) continue;
      const ex = p.pos.x - c.x, ez = p.pos.z - c.z; if (ex * ex + ez * ez > 36) continue;
      const t = (ex * dx + ez * dz) / l2; if (t < 0.12 || t > 1.25) continue;
      if (c.y + (y - c.y) * t > (p.pos.y || 0) + 1.95) continue;      // (it goes over his head)
      if (Math.hypot(ex - dx * t, ez - dz * t) < 0.3 + 0.25 * t) n++;
    }
    return n;
  }
  function findShot() {
    const c = shotAt(), o = outOfDoor(c), cam = CBZ.camera, base = cam && cam.aspect && cam.aspect < 0.9 ? 3.7 : 3.1; let best = null, bs = Infinity;
    for (const a of [0.22, -0.22, 0, 0.5, -0.5, 0.8, -0.8, 1.15, -1.15]) for (const k of [1, 0.8, 1.25]) for (const h of [0.42, 1.0, 2.1]) {      // (2.1: over the heads of a crowd that stands all round him)
      const d = base * k, ca = Math.cos(a), sa = Math.sin(a), x = c.x + (o.x * ca - o.z * sa) * d, z = c.z + (o.z * ca + o.x * sa) * d, y = c.y + h, w = lensBlocked(x, y, z, c), s = w * 3 + Math.abs(a) + Math.abs(k - 1) * 1.2 + (h > 2 ? Math.max(0, 1.5 - SHOT.moved * 0.75) : h > 0.5 ? 0.35 : 0);      // (they keep walking into it: it goes up and stays up)
      if (s < bs) { bs = s; best = { x: x, y: y, z: z }; }
    }
    if (best) { SHOT.x = best.x; SHOT.y = best.y; SHOT.z = best.z; SHOT.badT = 0; }
    return !!best;
  }
  function shotOver() { return !H.on || H.phase === "in" || (H.phase === "over" && H.overT > 3); }
  function showHim() {
    SHOT.moved = 0; if (!H.him || !H.him.player || !CBZ.cinePlay || (CBZ.cineBusy && CBZ.cineBusy()) || !findShot()) return;
    SHOT.on = true; SHOT.look = 0;
    const cam = function () { return { pos: SHOT, look: shotAt() }; };
    SHOT.on = CBZ.cinePlay([{ dur: 0.5, cut: true, track: true, hideRig: false, cam: cam, until: shotOver }], {}, function () { SHOT.on = false; }, { noHolster: true, keepBody: true }) !== false;
  }
  function tickShot(dt) {
    if (!SHOT.on || (SHOT.look -= dt) > 0) return;
    SHOT.look = 0.15;
    if (!lensBlocked(SHOT.x, SHOT.y, SHOT.z, shotAt())) { SHOT.badT = 0; return; }
    if ((SHOT.badT += 0.15) > 0.4) { const x = SHOT.x, z = SHOT.z; SHOT.moved++; findShot(); if (CBZ.cineCam && Math.hypot(SHOT.x - x, SHOT.z - z) > 0.8) CBZ.cineCam.snap = true; }
  }

  /* ---- WHAT HE CAN DO WHILE THEY HAVE HIM
     Three words, and each can go either way. What decides: whether he ever
     answered them at the gate (spoke to them, met their leader, gave in), whether
     people have died of it, how angry they are, and a little the man who has him.
       Plead      he gives his word on what they came for. They believe him: it is
                  done (president_public.js giveIn), they let go of him, and he is
                  still President. They do not: a blow, and on they go.
       Stop them  he calls his men off. His men obey. The crowd has what it wants
                  and nobody else is hurt, and nobody hands him to the law for the
                  dead afterwards; or, with blood on it, somebody sees that nobody
                  is in the way any more.
       Resign     he is not the President any more from that word on. They let go
                  of him there; or it is not enough, and the law has him as well.
     No answer is an answer: they take him out. */
  // On a phone the three words stand in the thumb's bar at the bottom, where Loot and Strip do (interactions.js asks words()): in the middle they lay over the
  // head of the man who holds him. Elsewhere they ride on that man like any other answer.
  const ASK = { open: null, t: 0, dock: null, then: null };
  function takeBackAsk() {
    const UI = CBZ.campaignUI; ASK.dock = null; if (!ASK.open) return;
    const D = UI && UI.state ? UI.state().dialogue : null; if (D && D === ASK.open && UI.clearDialogue) { try { UI.clearDialogue(); } catch (e) {} }
    ASK.open = null;
  }
  function askHim() {
    const K = H.hold, UI = CBZ.campaignUI;
    if (!K || !H.him.player || K.S.phase === "approach" || H.phase === "over" || H.done1 || !able(K.a)) { takeBackAsk(); return; }
    if (ASK.dock || ASK.then) return;
    if (ASK.open) { const D = UI && UI.state ? UI.state().dialogue : null; if (D !== ASK.open) ASK.open = null; else return; }
    if (K.t < 1.4 || now() < ASK.t || (UI && UI.state && UI.state().dialogue)) return;
    const L = []; if (!H.did.plead && !H.army) L.push({ id: "plead", label: "Plead" });       // (a crowd came over something he can give; the army came for him)
    if (!H.truce && (H.block || []).some(function (q) { return q && !q.dead && !(q.ko > 0) && q.pos && hy(q.pos, himPos()) < 12; })) L.push({ id: "stop", label: "Stop them" });
    L.push({ id: "resign", label: "Resign" });
    const W = H.army ? ["Is there anything you want to say, sir?", "Now's the time, sir."] : H.mean === "kill" || H.blood >= 0.35 ? ["People are dead because of you! Say something!", "Look at me! Say it to my face!"] : ["Now you want to talk to us? Go ahead.", "What do you have to say for yourself?", "Well? We're listening now."];
    if (CBZ.touchMode) {
      H.sayT = now() + 3; say(K.a, W[(H.sayN | 0) % W.length], 3);
      ASK.dock = { name: K.a.name || "", set: L.map(function (w) { return { id: "storm-" + w.id, label: w.label, fn: function () { if (!ASK.dock) return; ASK.dock = null; ASK.t = now() + 7; answer(w.id); } }; }) };
      return;
    }
    if (!UI || !UI.say) return;
    let pr = null; try { pr = UI.say(K.a.name || "", W[(H.sayN | 0) % W.length], L, { actor: K.a, timeout: false }); } catch (e) { pr = null; }
    ASK.t = now() + 9; if (!pr || !pr.then) return;
    ASK.open = UI.state ? UI.state().dialogue : null;
    pr.then(function (c) { ASK.open = null; ASK.t = now() + 7; if (c && H.hold && H.phase !== "over" && !H.done1) answer(c); });
  }
  // the same man on the same day answers the same way: no dice
  function mood(p, salt) { const s = (p && p.name || "") + salt + (CBZ.worldDay ? CBZ.worldDay() | 0 : 0); let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; return ((h >>> 0) % 1000) / 1000 - 0.5; }
  function letLoose(line) { const K = H.hold, V = CBZ.verbs; H.hold = null; if (!K) return; if (K.b && V.unassist) V.unassist(K.b); try { V.release(K.S); } catch (e) {} if (line) say(K.a, line, 3.4); }
  // he says it, and two seconds later comes what it does: one voice at a time
  function answer(c) {
    if (!H.hold || H.phase === "over" || H.done1 || H.did[c] || ASK.then) return;
    H.did[c] = 1; H.sayT = now() + 5.5;
    say(PA(), c === "plead" ? "Listen to me! I'll do it. You have my word." : c === "stop" ? "Stop! Put your guns down! I don't want anyone else getting hurt." : "All right, all right! I resign! I'm done!", 2.1);
    ASK.then = { c: c, at: H.t + 2.2 };       // (the scene's own seconds: whatever sets the page's clock, the answer comes)
  }
  function tickAnswer() {
    const T = ASK.then; if (!T || H.t < T.at) return; ASK.then = null;
    if (H.phase === "over" || H.done1 || himDead() || (!H.hold && T.c !== "resign")) return;
    comesOf(T.c);
  }
  function comesOf(c) {
    const K = H.hold, a = K ? K.a : H.seenBy || (H.bands[0] && lead(H.bands[0])), blood = Math.min(1, H.blood + H.killed * 0.07); let r = false;
    if (c === "plead") {
      const good = 0.42 + (H.heard ? 0.3 : -0.12) - blood * 0.7 - ((H.anger || 0.9) - 0.85) * 1.2 + mood(a, "plead") * 0.3 > 0.3;
      let g0 = null; if (good) { try { g0 = CBZ.presidentPublic && CBZ.presidentPublic.crowdGive ? CBZ.presidentPublic.crowdGive() : null; } catch (e) { g0 = null; } }
      r = !!(g0 && g0.ok); note("he gives his word: " + (r ? "they let go of him" : good ? "it is not his to give" : "they do not believe him"));
      if (r) { letLoose("Okay. Everybody here heard you say it. You'd better mean it."); over("gave"); return; }
      say(a, good ? "You can't even do that? Then why are you President?" : H.heard ? "That's what you said last time!" : "Oh, now you want to talk? We've been outside for days!", 3.2);
      H.will = Math.min(1.2, H.will + 0.05); if (CBZ.cityHurtPlayer) { try { CBZ.cityHurtPlayer(9, a.pos.x, a.pos.z, "beaten by the crowd", false, a, true); } catch (e) {} }
    } else if (c === "stop") {
      H.truce = true;
      const T = H.block || []; for (let i = 0; i < T.length; i++) { const q = T[i]; if (!q || q.dead) continue; q.rage = null; q._stormN = 0; if (q.state === "fight" || q.state === "confront") q.state = "idle"; }
      for (let k = 0; k < H.bands.length; k++) for (let i = 0; i < H.bands[k].men.length; i++) { const p = H.bands[k].men[i]; if (p.state === "fight" && p.rage !== H.him.a) backFromFight(p); }
      r = blood * 0.9 - (H.heard ? 0.25 : 0) + mood(a, "stop") * 0.2 < 0.3; note("he calls his men off: " + (r ? "and nobody else is hurt" : "and somebody sees that nobody is in the way"));
      if (r) { H.spared = true; H.will = Math.max(H.will, 0.6); say(a, "That's the first good thing you've ever done.", 3); }
      else { letLoose("It's over. You've got nobody left to protect you."); H.mean = "kill"; H.turned = H.t; }
    } else {
      r = blood + mood(a, "resign") * 0.2 < 0.4; note("he resigns: " + (r ? "they let go of him" : "it is not enough for them"));
      let S = null; const Pz = CBZ.presidency; H.done1 = true; H.told.resigned = 1;
      if (Pz && Pz.oust) { try { S = Pz.oust(H.army ? { how: "resigned in the hands of the army", why: H.what, line: "Soldiers broke into the White House and forced him to resign." } : { how: "resigned in the hands of the crowd", why: H.what, line: "Protesters broke into the White House and forced him to resign." + (r ? " They let him go." : " The police were waiting for him outside.") }); } catch (e) { console.error("[storm] oust", e); } }
      H.after = S; if (CBZ.presGame && CBZ.presGame.end) { try { CBZ.presGame.end("resigned"); } catch (e) {} }
      try { CBZ.mob.react("roar", H.mob); } catch (e) {} tell(H.army ? "The President has resigned and is being held by the army." : "The President has resigned after protesters stormed the White House.");
      if (r) { letLoose(H.army ? "That's all we needed, sir. You're free to go." : "Then get out of here. Go on. Go!"); over("ousted"); }
      else { H.charge = true; say(a, "You think you can just resign? After what you did?", 3); if (H.phase === "out") H.outT = 4.5; }
    }
  }

  // ---- in front of everybody
  function onTheStep() {
    if (H.phase === "out") return;
    H.phase = "out"; H.outT = 0; note("on the step"); showHim();
    try { CBZ.mob.react("roar", H.mob); } catch (e) {}
    say(H.hold && H.hold.a, H.line || "Here he is, everybody! He's not the President anymore!", 4);
    tell(H.army ? "Soldiers have taken the President out of the White House." : "Protesters have dragged the President out of the White House.");
  }
  function tickOut(dt) {
    // (torn loose, or the man who held him has been shot, before it was said and done: they are after him again. It stood still for ever here.)
    if (!H.hold && !H.done1) { H.phase = "in"; return; }
    H.outT += dt;
    // (as long as he has not answered they wait a little for it: the whole lawn is listening)
    if (!H.done1 && !ASK.then && H.outT > (ASK.open || ASK.dock ? 11 : 4.5)) {
      H.done1 = true; H.outT = Math.max(H.outT, 4.5); H.saidT = H.outT;
      const h = H.him, Pz = CBZ.presidency; let r = null;
      if (Pz && Pz.oust) { try { r = Pz.oust(H.army ? { how: "arrested in his house by the army", why: H.what, line: "Soldiers took you out of the White House. The General is running the country now." } : { how: "dragged out of his house by the crowd", why: H.what, line: H.told.story }); } catch (e) { console.error("[storm] oust", e); } }
      if (CBZ.presGame && CBZ.presGame.end && h.player) { try { CBZ.presGame.end(H.army ? "coup" : "revolution"); } catch (e) {} }
      if ((H.army ? H.hisKills > 0 : H.blood >= 0.35) && !H.spared && h.player && Pz && Pz.charge) H.charge = true;
      H.after = r;
    }
    if (H.done1 && H.outT > (H.saidT || 4.5) + 2.5) {
      const K = H.hold, V = CBZ.verbs; H.hold = null;
      if (K) { if (K.b && V.unassist) V.unassist(K.b); try { V.release(K.S); } catch (e) {} }
      if (K) say(K.a, H.charge ? (H.army ? "Take him away." : "Let the police have him.") : H.army ? "You're free to go, sir. I'd leave town if I were you." : "Now get out of here!", 3.2);
      if (H.charge) { try { CBZ.presidency.charge("The people killed on your orders", "TAKEN"); } catch (e) {} }
      if (!H.him.player) {                                          // a private man: he goes, on his own feet, and is gone when nobody looks
        const q = H.him.a; q.controlled = false; q.staffPost = null; q.moveOrder = null; q.state = "walk"; q._iOnly = false;
        if (CBZ.leave && CBZ.leave.go) { const G = H.gate; try { CBZ.leave.go(q, { tag: "ousted", route: [{ x: G.x - G.ox * 8, z: G.z - G.oz * 8 }, { x: G.x + G.ox * 30, z: G.z + G.oz * 30 }] }); } catch (e) {} }
      }
      over("ousted");
    }
  }

  function armyOver(how) {
    if (how === "driven") { tell("Soldiers tried to storm the White House and failed. " + H.killed + (H.killed === 1 ? " is dead." : " are dead.")); radio("driven", "They're retreating, sir. It's over. You're still the President."); }
    else if (how === "empty") { tell("The army has seized the White House, but the President got away."); radio("empty", "They took the White House, sir, but you're safe. That's what matters."); }
    else if (how === "hidden") { tell("Soldiers searched the White House but couldn't find the President."); radio("hidden", "They're leaving, sir. They think you're somewhere else."); }
  }
  // ---- how it ends
  function over(how) {
    if (H.phase === "over") return;
    H.phase = "over"; H.how = how; H.overT = 0; note("over: " + how);
    if (H.hold) { try { CBZ.verbs.release(H.hold.S); } catch (e) {} H.hold = null; }
    if (how === "killed" && CBZ.presGame && CBZ.presGame.end && H.him.player) { try { CBZ.presGame.end(H.army ? "coup" : "mob"); } catch (e) {} }
    if (H.army) armyOver(how);
    else if (how === "driven") { tell("Protesters who broke into the White House have been forced out. " + H.killed + (H.killed === 1 ? " is dead." : " are dead.")); radio("driven", "They're running, sir. It's over. Stay where you are until we've checked every room."); }
    if (H.army) {} else if (how === "empty") { tell("Protesters broke into the White House, but the President was already gone."); radio("empty", "They searched the whole house, sir. They know you're not there, so they're going home."); }
    if (H.army) {} else if (how === "hidden" && !H.inT) { tell("Protesters tried to break into the White House but couldn't get in."); radio("hidden", "The doors held, sir. They're giving up and going home."); }
    else if (how === "hidden" && H.known) { tell("Protesters have left the White House. The President is safe."); radio("hidden", "They're leaving, sir. They couldn't get to you. Stay put until we come get you."); }
    else if (how === "hidden") { tell("Protesters have left the White House without finding the President."); radio("hidden", "They're leaving, sir. I have no idea how they missed you. Stay put until we come get you."); }
    // everybody who went in goes out the way he came
    for (let k = 0; k < H.bands.length; k++) sendOut(H.bands[k], how === "driven" ? 4.2 : 2.3);
    takeBackAsk(); ASK.then = null;
    if (how === "gave") tell("Protesters cornered the President inside the White House and let him go after he agreed to their demands.");
    if ((how === "ousted" || how === "gave") && H.him && H.him.player) letHimBe();
    if (how === "driven") { const l = H.bands[0] && lead(H.bands[0]); H.sayT = 0; if (l) shout(l, "rout", 3); }
    if (H.ended) { try { H.ended(how, { killed: H.killed, blood: H.blood }); } catch (e) { console.error("[storm]", e); } }
  }
  /* AND THEN HE STANDS ON THE STREET, a private man among people who have just
     thrown him out. They let him go: nobody of the crowd or of his old guard is
     after him any more. If somebody kills him all the same within the next minutes
     it is told, and who it was. */
  const AFTER = { until: 0, told: false };
  function letHimBe() {
    if (H.how === "ousted") { AFTER.until = now() + 240; AFTER.told = false; }
    const A = H.him && H.him.a, L = CBZ.cityPeds || [];
    for (let i = 0; i < L.length; i++) { const p = L[i]; if (p && p.rage && p.rage === A && (p._stormer || p._mob)) backFromFight(p); }
    const T = H.block || []; for (let i = 0; i < T.length; i++) { const q = T[i]; if (q && q.rage && q.rage._stormer) { q.rage = null; if (q.state === "fight") q.state = "idle"; } }
  }
  function tickAfter() {
    if (!AFTER.until || AFTER.told) return;
    if (now() > AFTER.until) { AFTER.until = 0; return; }
    const p = P(); if (!p || !p.dead) return;
    AFTER.told = true;
    let by = null, bd = 6; const A = PA(), L = CBZ.cityPeds || []; for (let i = 0; i < L.length; i++) { const q = L[i]; if (q && q.pos && !q.dead && q.rage && (q.rage === A || q.rage === p) && hy(q.pos, p.pos) < bd) { bd = hy(q.pos, p.pos); by = q; } }
    note("killed after they had let him go, by " + (by ? by.name || "somebody" : "nobody seen"));
    tell("The former President is dead. " + (by ? (by.name || "Somebody") + (by._mob || by._stormer ? ", one of the crowd," : "") + " killed him " : "He was killed ") + "minutes after protesters dragged him out of the White House.");
  }
  function sendOut(b, v) {
    const L = lead(b); if (!L) return;
    if (b.lead) offWalk(b.lead); if (b.room) { b.room.by = null; b.room = null; }
    for (let i = 0; i < b.men.length; i++) if (b.men[i].state === "fight" || b.men[i].state === "loot") backFromFight(b.men[i]);
    const h = houseOf(L.pos); b.st = "leave"; b.t = 0; b.walk = false; b.crumbs.length = 0;
    if (!h) { b.t = 99; return; }
    const w = joinAt(L.pos), D = H.doors.filter(function (d) { return d.name === h; })[0]; if (!w || !walkBand(b, w.slice().reverse().concat([doorIn(D, -3), Object.assign(doorIn(D, -8), { y: 0 })]), v)) b.t = 99;
  }

  function tickCrowdStorm(dt) {
    H.t += dt; H.scan -= dt; H.waveT -= dt;
    if (g.mode !== "city") { stopCrowd(); return; }
    ready(); tickShot(dt); if (!H.army && CBZ.whArmoury && CBZ.whArmoury.want && !tooFar()) CBZ.whArmoury.want(20);
    if (H.phase === "over") {
      H.overT += dt;
      for (let k = H.bands.length - 1; k >= 0; k--) tickBand(H.bands[k], dt);
      if (!H.bands.length || H.overT > 90) stopCrowd();
      return;
    }
    if (himDead()) { over("killed"); return; }
    if ((H.blockT -= dt) <= 0) {
      // a guard who goes down gives them heart, once a man (he may get up again; the sight of it was the thing)
      const was = H.block.slice(); H.blockT = 0.5; blockers(); H.guards = H.block.length; guardsAnswer(); for (let i = 0; i < H.block.length; i++) hushed(H.block[i]);
      for (let i = 0; i < was.length; i++) if ((was[i].dead || was[i].ko > 0) && !H.down.has(was[i])) { H.down.add(was[i]); H.fresh = H.t; H.will = Math.min(1.2, H.will + 0.025); }
    }
    if (H.scan <= 0) { H.scan = 0.25; eyes(); if (H.last) for (let k = 0; k < H.bands.length; k++) if (H.bands[k].told && now() > H.bands[k].told) { H.bands[k].told = 0; toHim(H.bands[k]); } }
    // seen from the lawn, through a window, and nobody in the house was told: whoever is nearest to that room goes there. (page, a coup in the
    // city: they had looked through sixteen rooms and stood about for four minutes, and that one look kept the search from ending as well)
    if (H.last && !H.hold && H.scan > 0.2 && now() - H.last.t > 5 && H.bands.length && H.bands.every(function (b) { return /^(wait|in|lawn|to|door)$/.test(b.st) && !b.told; })) {
      let n = null, nd = 1e9; for (let k = 0; k < H.bands.length; k++) { const l = lead(H.bands[k]); if (!l || !/^(wait|in)$/.test(H.bands[k].st)) continue; const d = hy(l.pos, H.last) + Math.abs((l.pos.y || 0) - H.last.y) * 4; if (d < nd) { nd = d; n = H.bands[k]; } } if (n) toHim(n);
    }
    if (H.hold) tickHold(dt); else finishHim(dt);
    if (H.him.player) { tickAnswer(); askHim(); }
    for (let k = H.bands.length - 1; k >= 0; k--) tickBand(H.bands[k], dt);
    if (H.phase === "out") { tickOut(dt); return; }
    /* IT IS SETTLED WITHIN TWO MINUTES of the first hand on him (page, storm2: held
       at 126 s and still held at 350, on a stair, his men at it and nobody the
       stronger). Either they have him then, and it is said to him there, in his own
       house; or he has kept out of their hands, and they lose heart. */
    if (H.heldAt != null && H.t - H.heldAt > pace().max) {
      if (H.hold && H.hold.S && H.hold.S.phase !== "approach") { note("here and now"); onTheStep(); return; }
      if (H.will > 0.19) { note("he has kept out of their hands"); H.will = 0.19; }
    }
    // THEIR NERVE: a man brave enough to break a door down is not brave for ever
    if (H.inT) H.will -= dt * (H.last ? 0.0006 : H.t - H.inT > 200 ? 0.003 : 0.0008);
    /* IT NEVER JUST GOES ON. A minute and a half in which no door gave, no room was
       looked through, nobody fell and nobody was seen: people who break into a
       house for something and get nowhere lose heart, whatever it is that holds
       them up, and go home. */
    const stale = H.t - Math.max(H.fresh, 0) > 90 && !H.hold;
    /* THEY DO NOT FORGET HIM. Somebody has seen him in this house: they go through
       the rooms round that place again, twice, before they believe he is gone. */
    const left0 = rooms().some(function (r) { return r.way && !r.done; });
    if (H.known && H.spot && H.again < 2 && !H.hold && !himGone() && (stale || (!left0 && !H.last && H.bands.every(function (b) { return /^(wait|in)$/.test(b.st); })))) {
      H.again++; H.fresh = H.t; H.emptyT = 0; note("they look again where he was seen"); lookAgain(H.spot); H.last = null; H.will = Math.max(H.will, 0.5);
      for (let k = 0; k < H.bands.length; k++) { const b = H.bands[k], l = lead(b); if (l && b.house && /^(him|look|wait|go)$/.test(b.st)) { if (b.lead) offWalk(b.lead); b.walk = false; if (b.room) { b.room.by = null; b.room = null; } b.at = joinAt(l.pos); b.st = "in"; } }
      const l = H.bands[0] && lead(H.bands[0]); H.sayT = 0; if (l) shout(l, "lost", 3);
      return;
    }
    /* A HANDFUL IS NOT A COUP. (page, r45: thirteen of eighteen had fallen, his guard stood round him, and the last five
       went on looking under tables at three and a half minutes.) When less than a third of the soldiers stand and more of
       his men than that, they have twenty seconds to find him; then somebody says it, and they run. */
    // (who stands is counted, not who is dead: most of them lay there wounded, and nobody's nerve had noticed)
    if (H.army && !H.hold && H.sent > 8) {
      let n = 0; for (let k = 0; k < H.bands.length; k++) for (let i = 0; i < H.bands[k].men.length; i++) if (able(H.bands[k].men[i])) n++;
      H.few = n <= Math.max(3, H.sent * 0.34) && (H.guards || 0) >= n ? (H.few || 0) + dt : 0;
      if (H.few > 20 || (H.few > 6 && n <= 1)) { over("driven"); return; }
    } else H.few = 0;
    if (stale) { if (!H.told.stale) { H.told.stale = 1; note("nothing new"); } H.will -= dt * 0.016; } else H.told.stale = 0;
    if (H.will < 0.2 && H.done1) { over("ousted"); return; }             // (he has resigned already: they have what they came for)
    if (H.will < 0.2 && H.army && himGone()) { over("empty"); return; }      // (an army that has lost ten men in a house he is not in has the house)
    if (H.will < 0.2) { over(stale && H.killed * 2 < H.sent ? (himGone() ? "empty" : "hidden") : "driven"); return; }      // (most of them lie dead: that is not "they never found him")
    if (himGone()) { if (!H.goneT) { H.goneT = H.t; note("he is gone"); } } else H.goneT = 0;
    // the next five, from those who stand at the door (while there is anything left to look for)
    const more = rooms().some(function (r) { return r.way && !r.done && !r.by; }) || H.last;
    if (tooFar()) {
      // nobody of theirs can be a body so far from you: the house is taken, looked through and left, in the time that takes
      if (H.t > 70 && !H.told.far) { H.told.far = 1; tell("Protesters have broken into the White House."); }
      if (H.t > 260 && !H.bands.length) over(himGone() ? "empty" : "hidden");
      return;
    }
    if (H.waveT <= 0 && more && H.bands.length < H.max && H.will > 0.35) {
      H.waveT = H.t < 6 ? 0.8 : 7;
      const d = H.doors[H.bandN % H.doors.length], at = H.t < 6 ? { x: H.gate.x - H.gate.ox * 5, z: H.gate.z - H.gate.oz * 5, r: 26 } : { x: d.x - d.nx * 5, z: d.z - d.nz * 5, r: 24 };
      newBand(at);
    }
    // every room looked through, and he was in none of them
    const L = rooms(), left = L.filter(function (r) { return r.way && !r.done; }).length;
    if (H.inT && !left && !H.last && !(CBZ.presTunnel && CBZ.presTunnel.chased()) && H.bands.every(function (b) { return /^(wait|in|lawn|to|door)$/.test(b.st); })) {
      H.emptyT = (H.emptyT || 0) + dt;
      if (H.emptyT > 3 && !H.told.gone) { H.told.gone = 1; const l = H.bands[0] && lead(H.bands[0]); H.sayT = 0; if (l) shout(l, "gone", 3); }
      if (H.emptyT > 7) over(himGone() ? "empty" : "hidden");
    } else H.emptyT = 0;
  }
  function tooFar() { const p = P(), d = H.doors[0]; return !p || !p.pos || !d || Math.hypot(p.pos.x - d.x, p.pos.z - d.z) > 225; }
  function stopCrowd() {
    for (let k = 0; k < H.bands.length; k++) for (let i = 0; i < H.bands[k].men.length; i++) letGo(H.bands[k].men[i]);
    H.bands.length = 0; H.on = false;
    const T = H.block || []; for (let i = 0; i < T.length; i++) T[i]._stormN = 0;
  }
  /* o: { mob, gate: {x, z, ox, oz} (out of the estate), what: "the curfew", blood 0..1,
          anger, line: what is said over him, ended(how, info) } */
  function crowd(o) {
    if (H.on || !o || !(o.source || o.mob && CBZ.mob)) return false;
    const sec = secNow(), him = himNow(); if (!sec || !him) return false;
    H.sec = sec;
    const D = []; for (const n of ["mansion", "wing"]) { const d = sec.doors[n]; if (d) D.push({ name: n, x: d.x, z: d.z, nx: d.nx, nz: d.nz, need: (n === "wing" ? 34 : 48) * (o.army ? 0.35 : (o.arms | 0) >= 24 ? 0.6 : 1), did: 0, thud: 0, broken: false }); }
    if (!D.length) return false;
    const h0 = houseOf(him.player ? P().pos : him.a.pos); D.sort(function (a, b) { return (b.name === h0 ? 1 : 0) - (a.name === h0 ? 1 : 0); });
    Object.assign(H, { on: true, t: 0, army: !!o.army, source: o.source || null, mob: o.mob, gate: o.gate, him: him, what: o.what || "you", blood: o.blood || 0, line: o.line || null, ended: o.ended || null, mean: (o.blood || 0) >= 0.6 ? "kill" : "take",
      will: Math.min(1.1, 0.3 + (o.anger || 0.8) * 0.6 + (o.blood || 0) * 0.2), doors: D, bands: [], bandN: 0, sent: 0, max: phone() ? 3 : 5, phase: "in", told: {}, last: null, heard: null, hold: null, inT: 0, goneT: 0, emptyT: 0, scan: 0, waveT: 0, blockT: 0, guards: null, block: [], down: new Set(),
      fresh: 0, few: 0, killed: 0, hisKills: 0, lastFell: null, armed: (o.arms | 0) > 0 || (o.taken | 0) > 0, arms: o.arms | 0, finds: 0, onHim: 0, heldAt: null, truce: false, did: {}, spared: false, saidT: 0, heard: !!o.heard, anger: o.anger || 0.9, known: 0, spot: null, again: 0, taken: 0, searched: 0, done1: false, charge: false, after: null, how: null, outT: 0, overT: 0, sayT: 0, planT: 0, seenBy: null });
    const L = rooms(); for (let i = 0; i < L.length; i++) { L[i].done = false; L[i].by = null; L[i].tries = 0; }
    ST.log = []; ST.t = 0; note((H.army ? "the army" : "the crowd") + " is in: " + H.mean + ", blood " + H.blood.toFixed(2) + ", nerve " + H.will.toFixed(2));
    return true;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(39.31, function (dt) { if (AFTER.until) tickAfter(); if (!H.on || g.state !== "playing") return; if (!ST.on) ST.t = H.t; tickCrowdStorm(Math.min(0.1, dt || 0)); });

  CBZ.presStorm = {
    start: start,
    active: function () { return ST.on || H.on; },
    // the people through the gate (city/president_public.js breachGate); their ways through the house, one a call, before they are
    crowd: crowd, ready: ready, stop: stopCrowd, crowdOn: function () { return H.on; }, army: function () { return H.on && H.army; },
    // the three words, while they stand (a phone's thumb bar shows them): { name, set: [{ id, label, fn }] }
    words: function () { return ASK.dock; },
    hasHim: function () { return !!(H.on && H.hold && H.hold.S && H.hold.S.phase !== "approach"); },
    _shot: function () { return SHOT.on ? { x: SHOT.x, y: SHOT.y, z: SHOT.z, way: lensBlocked(SHOT.x, SHOT.y, SHOT.z, shotAt()) } : null; },
    /* SOME OF HIS OWN ARE THEIRS (city/presjunta.js): that share of his detail, those furthest from him first, comes
       off it and is a band of its own. They do not have to look for him. */
    turnCoats: function (share) {
      if (!H.on || !H.him || !H.him.player) return 0; const D = detail(), q = himPos(), k = Math.round(D.length * share); if (k <= 0) return 0; D.sort(function (a, b) { return hyp(b.pos, q) - hyp(a.pos, q); });
      const L = D.slice(0, k), b = { id: ++H.bandN, men: L, st: "him", door: H.doors[0], room: null, at: null, t: 0, pts: null, crumbs: [], walk: false, planT: 0, house: houseOf(q) };
      for (let i = 0; i < L.length; i++) { turn(L[i]); L[i].organization = "junta"; L[i]._turned = true; enlist(L[i], b); L[i]._stormIn = !!houseOf(L[i].pos); }
      ST.turned.length = 0; H.bands.push(b); H.sent += L.length; H.last = { x: q.x, y: q.y || 0, z: q.z, t: now(), house: houseOf(q) }; note(k + " of his guard are theirs"); say(L[0], "I'm sorry, sir. I'm with them.", 3); radio("turned", "Some of our own are with them, sir!");
      return k;
    },
    // those who went after him down the way out are back (city/prestunnel.js): with him, or without (`room`: where they come up)
    rejoin: function (men, room) {
      if (!H.on || H.phase === "over" || !men || !men.length) return false; const q = himPos(), p0 = men[0].pos, b = { id: ++H.bandN, men: men, st: room ? "in" : "him", door: H.doors[0], room: null, at: null, t: 0, pts: null, crumbs: [], walk: false, planT: 0, house: houseOf(p0) };
      for (let i = 0; i < men.length; i++) { const p = men[i]; p._st = { b: b, t: 0, bd: 1e9, side: 0.5 }; p._stormer = true; p._stormIn = true; p.rage = null; p.controlled = true; } b.at = joinAt(p0); H.bands.push(b); H.fresh = H.t;
      if (!room) { H.known++; H.last = { x: q.x, y: q.y || 0, z: q.z, t: now(), house: houseOf(q) }; H.spot = H.last; note("they have him out of the way out"); } return true;
    },
    // he gives himself up (city/presjunta.js: the General has asked him): he resigns where he stands, and nobody has to find him
    giveUp: function () { if (!H.on || H.phase === "over" || H.done1 || !H.him || !H.him.player) return false; comesOf("resign"); return true; },
    house: function () {
      if (!H.on && !H.how) return null;
      return { on: H.on, phase: H.phase, how: H.how, t: Math.round(H.t), mean: H.mean, will: +H.will.toFixed(2), doors: H.doors.map(function (d) { return { name: d.name, did: Math.round(d.did), need: d.need, broken: d.broken }; }), sent: H.sent, inside: H.bands.reduce(function (n, b) { return n + b.men.filter(function (p) { return p._stormIn; }).length; }, 0),
        bands: H.bands.map(function (b) { const l = b.men[0] && lead(b), f = b.men.filter(function (p) { return p.state === "fight"; }).length; return b.id + ":" + b.st + (b.room ? " " + b.room.key : "") + " x" + b.men.length + (f ? ", " + f + " fighting" : "") + (l && b.door && !b.house ? ", " + Math.round(hy(l.pos, b.door)) + " m from the " + b.door.name + " door" : ""); }), searched: H.searched, rooms: rooms().filter(function (r) { return r.way; }).length, killed: H.killed, guards: H.guards, seen: H.finds, taken: H.taken, held: !!H.hold, log: ST.log.slice() };
    },
    _H: H, _rooms: rooms,
    audit: function () {
      if (!ST.on && H.on) return { on: true, kind: H.army ? "coup" : "crowd", phase: H.phase, t: Math.round(H.t), men: H.sent, standing: H.bands.reduce(function (n, b) { return n + b.men.length; }, 0), turned: 0, result: H.how, log: ST.log.slice() };
      return { on: ST.on, kind: ST.kind, phase: ST.phase, t: Math.round(ST.t), men: ST.men.length, standing: ST.men.concat(ST.turned).filter(standing).length,
        turned: ST.turned.length, result: ST.result, log: ST.log.slice() };
    },
    // harness: what the shooting would decide
    _finish: finish, _fight: fight,
  };
})();

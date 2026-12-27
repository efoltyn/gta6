/* ============================================================
   modes/survival.js — NATURAL DISASTER SURVIVAL (battle royale).

   100 players (you + ~99 bots) dropped on an island. Wave after wave of
   realistic, deadly disasters — earthquakes, tsunamis, tornadoes,
   lightning, wildfire, volcanic eruption, blizzard, meteor showers,
   sinkholes, and a final nuke. No zones, no rings — each disaster is
   announced, happens, and is declared over; the hazards themselves are
   the whole pressure. No combat: just survive longer than everyone
   else. Last one standing wins.

   This module owns the shared survival namespace CBZ.surv (the actor
   model + damage), the mode descriptor (build/reset), the arena lighting
   override (so disasters can recolour the whole sky), and the stamina /
   last-alive logic. It reuses the entire FPS engine: the character rig,
   procedural animation, movement, physics and third-person camera.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const g = CBZ.game;

  // ---- the player as a uniform "actor" so disasters treat it like a bot ----
  const playerActor = {
    isPlayer: true,
    get pos() { return CBZ.player.pos; },
    get group() { return CBZ.playerChar.group; },
    get hp() { return CBZ.player.hp; },
    set hp(v) { CBZ.player.hp = v; },
    get dead() { return CBZ.player.dead; },
    get speed() { return CBZ.player.speed; },
    outfit: 0x3a6fd6, skin: 0xdfb7a3,   // gore colours for the player's own death
  };

  function liveBots() { let n = 0; const b = CBZ.bots; for (let i = 0; i < b.length; i++) if (!b[i].dead) n++; return n; }

  /* WHERE A BODY LANDS IS MATCH STATE. The ragdoll launch on a generic
     disaster death used Math.random, so two clients on the same seed ended a
     tsunami with the dead in different places — and this island's whole read
     is where the bodies are. One named stream, reseeded per match by reset().
     The DEBRIS puffs above it are left on Math.random deliberately: they are
     particles nobody else can see. */
  let deathRng = null;
  function deathRnd() { return deathRng ? deathRng() : Math.random(); }
  let matchNo = 0;
  function reseedDeaths() {
    deathRng = CBZ.seedStream ? CBZ.seedStream("surv-deaths-" + (++matchNo)) : null;
  }

  /* HOW EACH DEATH GOES DOWN. Every death with no direction used to be thrown 5
     to 9 m/s straight up with a random spin: the drowned, the frozen, the man
     who choked on ash, each hopped into the air like popcorn. And a death with a
     direction was thrown whatever it was: gas from a vent 20 m off, a bullet.
     What a cause does to a BODY, in the order they are asked:
       throw    something moved all of him: he goes the way it went
       wash     water has him: his strength goes and the current takes him
       else     nothing moved him. He falls where he stands (systems/bodyfall.js):
                `v` on his face or his back, `style` how the legs go, `rate`
                how fast (1 = a shot man) */
  const FALLS = [
    [/drown|swept|undertow|\bflood|tsunami|hypotherm/, { how: "wash", v: "face", style: "fold", rate: 0.75 }],
    [/frozen|blizzard|\bcold\b/, { how: "drop", v: "face", rate: 0.55 }],                       // to his knees, and over
    [/chok|\bash\b|asphyx|smoke|starv|thirst|fallout|radiation|bled out/, { how: "drop", v: "face", rate: 0.62 }],
    [/lightning|current|electrocut/, { how: "drop", style: "drop", rate: 1.0 }],                  // every muscle at once, then none
    [/lava|burned|wildfire|scald|\bfire\b/, { how: "drop", v: "face", rate: 0.85 }],
    [/crushed|rubble|buried|collaps|ash-laden/, { how: "drop", style: "drop", rate: 1.0 }],        // a roof does not wait for his knees
    [/tornado|torn apart|nuclear|vaporiz|meteor|pyroclastic|blast|explosion|bomb|hurricane|winds|debris|car\b|vehicle|gorilla|\bape\b|thrown/, { how: "throw" }],
    [/shot|gun|stab|beaten|headshot/, { how: "drop" }],
  ];
  function fallOf(cause) {
    const c = ("" + (cause || "")).toLowerCase();
    for (let i = 0; i < FALLS.length; i++) if (FALLS[i][0].test(c)) return FALLS[i][1];
    return { how: "drop" };
  }
  // the push a hit record carries, as a direction (null = it has none)
  function pushOf(pos, imp) {
    if (!imp) return null;
    let x = 0, z = 0;
    if (imp.dir) { x = imp.dir.x || 0; z = imp.dir.z || 0; }
    else if (imp.fromX != null && imp.fromZ != null) { x = pos.x - imp.fromX; z = pos.z - imp.fromZ; }
    const l = Math.hypot(x, z);
    return l > 1e-3 ? { x: x / l, z: z / l } : null;
  }
  function inWater(p) { return !!(CBZ.waterSubmergence && CBZ.waterSubmergence(p.x, p.y + 0.9, p.z) > 0); }

  // where a body hits: the ground it hit
  // kicked up (clods and grit of the dirt itself, not grey cubes)
  function deathBurst(x, z) {
    if (!CBZ.fx) return;
    if (CBZ.debris) {
      const gy = CBZ.floorAt ? CBZ.floorAt(x, z) : 0;
      CBZ.debris.chips(x, gy + 0.15, z, { kind: "dirt", count: 10, power: 0.9, spread: 1.2, size: 0.09 });
    }
  }

  /* ---- ONE DEATH BUS ------------------------------------------------------
     OWNER DOCTRINE (scrolls/claude/engine-systems.md): every death funnels
     through city/killfeed.js, and it owns the ONLY sanctioned HUD popup —
     the corner feed. This mode used to run a FIFTH parallel text channel
     instead (a "Casualties" list in the prison objective panel; deleted
     2026-10-22 with that panel).

     CBZ.cityLogDeath is the one bus. The one thing we do NOT accept from it
     is the cause NORMALISATION — its label table is written for the city, so
     "incinerated by lava" comes back as "explosion" and "burned alive in the
     wildfire" comes back the same, which throws away exactly the detail that
     makes a disaster death readable. It returns the record it pushed, so the
     precise cause goes straight back on. */
  function reportDeath(actor, cause, imp) {
    if (!actor) return;
    const who = actor.isPlayer ? "You" : (actor.name || "A survivor");
    const label = cause || "eliminated";
    if (CBZ.cityLogDeath) {
      const e = CBZ.cityLogDeath(who, label, { you: !!actor.isPlayer });
      if (e) { e.cause = label; e.name = who; }
    }
    /* ---- BLOOD IS EARNED, NOT ANNOUNCED --------------------------------
       This used to be an unconditional CBZ.gore() on EVERY death at a flat
       amount, which made blood the engine's way of saying "someone died".
       Nine of this island's causes do not break skin at all — a man who FROZE
       SOLID, DROWNED, CHOKED on ash, took a fatal dose of FALLOUT, was
       INCINERATED BY LAVA or VAPORIZED by the nuke sprayed exactly as much
       arterial red as one torn apart by a tornado. So the whole point of gore
       (this death was VIOLENT) was gone, and the owner's read was simply
       correct: "it shows for nothing… it shows too easily."

       systems/trauma.js owns the cause table now: it decides whether this
       death opened a body, and fires the gore that matches its PHYSICS
       (tear / crush / splat / burst / blunt / boom) rather than one generic
       burst for all of them. It also carries the beating that got them here,
       so a survivor you punched six times dies gorier than a clean kill.
       An unrecognised cause draws no blood — silence is the default now.

       CBZ.CONFIG.SURV_TRAUMA=false restores the original line below verbatim. */
    if (CBZ.trauma && CBZ.CONFIG.SURV_TRAUMA !== false) { CBZ.trauma.deathGore(actor, label, imp); return; }
    if (CBZ.gore && actor.pos) {
      let dir = null;
      if (imp && (imp.fromX != null || imp.dir)) {
        dir = imp.dir ? { x: imp.dir.x, z: imp.dir.z } : { x: actor.pos.x - imp.fromX, z: actor.pos.z - imp.fromZ };
      }
      const big = /lava|nuclear|vaporiz|meteor|bomb|tornado/.test(label);
      CBZ.gore(actor.pos.x, actor.pos.y + 1.0, actor.pos.z, {
        dir, amount: actor.isPlayer ? 1.4 : (big ? 1.25 : 0.95),
        cloth: actor.outfit, skin: actor.skin, player: actor.isPlayer,
      });
    }
  }

  /* ---- DEATH, THEN THE ISLAND IS YOURS TO WATCH --------------------------
     Owner: "when you die, after showing your death, zoom out and you're like
     Minecraft creative mode where you can zoom in and out and basically watch
     the rest of the natural disaster".

     So a death is: the body flung into a ragdoll (physics.js integrates
     _death), one hard jolt, ONE slow-mo (trauma.js's, priced per cause: none
     for a blast), and the lens handed to systems/spectator.js, which orbits
     the body for a beat, rises off it and gives you a free camera. The round
     does not end and does not wait: the director keeps rolling disasters, the
     crowd keeps thinning, and the HUD keeps naming what is happening
     (systems/survivalhud.js draws the small ELIMINATED panel and the one
     PLAY AGAIN button). When the field is decided the panel says who won;
     nothing is forced on you. Play again is R or Enter on a keyboard, the
     button on a phone.

     The run is recorded at the moment of death (placement is final then),
     not when you leave, so walking away mid-spectate still counts it. */
  function killPlayer(reason) {
    if (CBZ.player.dead) return;
    CBZ.player.dead = true;
    CBZ.player.hp = 0;
    surv.stats.placement = liveBots() + 1;     // everyone still alive beat you
    surv.stats.survivedT = g.elapsed || 0;
    surv.stats.round = CBZ.disasters && CBZ.disasters.round ? CBZ.disasters.round() : 0;
    /* YOUR OWN BODY DIES OF WHAT KILLED YOU. (It was thrown 6 to 9 m/s straight
       up with two random spins for every cause there is.) physics.js reads
       this once: a speed is a throw (the one body solver), none is a fall. */
    const P = CBZ.player, F = fallOf(reason), imp = surv._lastImp, d = pushOf(P.pos, imp), ph = P._phys;
    const D = P._death = { vx: 0, vy: 0, vz: 0, t: 0, landed: false, seed: deathRnd() * 6.28, cause: reason || "",
      fall: { style: F.style, variant: F.v, rate: F.rate }, dir: d };
    if (F.how === "wash" && inWater(P.pos)) D.wash = true;
    else if (F.how === "throw" && (d || (ph && ph.air))) {
      const out = Math.min(9, 3.5 + 0.45 * ((imp && (imp.fling || imp.force)) || 6)) * (0.85 + 0.3 * deathRnd());
      D.vx = d ? d.x * out : ph.vx || 0; D.vz = d ? d.z * out : ph.vz || 0; D.vy = 2.4 + 0.25 * Math.min(12, (imp && imp.fling) || 4);
    }
    if (CBZ.player._phys) { CBZ.player._phys.air = false; CBZ.player._phys.down = 0; CBZ.player._phys.kx = CBZ.player._phys.kz = 0; }
    if (CBZ.shake) CBZ.shake(0.9);
    if (CBZ.sfx) CBZ.sfx("ko");
    deathBurst(CBZ.player.pos.x, CBZ.player.pos.z);
    surv._deathCause = reason || "eliminated";
    reportDeath(playerActor, reason, surv._lastImp);
    if (g.mode === "survival") recordSurvRun(surv.stats.placement);
    enterSpectate();
  }

  function enterSpectate() {
    if (surv.spectating) return;
    surv.spectating = true; surv.spectateT = 0; surv.decided = null;
    if (g.mode === "survival" && CBZ.spectator) { CBZ.spectator.begin(); return; }
    // any other island mode that routes a death here (none ships today) gets
    // camera.js's orbit of the body, the grammar Shark Sim uses
    surv.deathCam = { t: 0, dur: 5.2 };
  }
  function clearSpectate() {
    surv.spectating = false; surv.deathCam = null; surv.decided = null;
    if (CBZ.spectator) CBZ.spectator.end();
  }
  CBZ.clearSpectate = clearSpectate;
  // the field is down to one (or none) while you watch: say who, force nothing
  function decide() {
    let winner = null;
    const b = CBZ.bots;
    for (let i = 0; i < b.length; i++) if (!b[i].dead) { winner = b[i].name || "A survivor"; break; }
    surv.decided = { winner, t: g.elapsed || 0 };
  }
  function playAgain() {
    if (g.mode !== "survival") return;
    clearSpectate();
    if (CBZ.startRunPresented) CBZ.startRunPresented();
    else if (CBZ.modes && CBZ.modes.survival) CBZ.modes.survival.reset(g);
  }

  /* ONE KEY TO GO AGAIN. Enter or R: on the result card (the shared
     #survwin card after a win), and while you are watching as a ghost. */
  document.addEventListener("keydown", function (e) {
    if (g.mode !== "survival" || e.repeat) return;
    const k = e.key;
    if (k !== "Enter" && k !== "r" && k !== "R") return;
    if (g.state === "lost" || g.state === "won") {
      const btn = document.getElementById(g.state === "won" ? "survAgainBtn" : "loseAgainBtn");
      if (btn) { e.preventDefault(); btn.click(); }
    } else if (g.state === "playing" && surv.spectating) { e.preventDefault(); playAgain(); }
  });

  /* THE BODY GOES DOWN, once, the way `F` (FALLS) says. */
  function bringDown(b, F, imp, why) {
    const B = CBZ.body, p = b.pos, ph = b._phys;
    // already in the air or down (the blast that killed him threw him first):
    // he dies in that flight, he is not thrown a second time
    if (b._ragSlot != null || (ph && ph.air)) { if (B.phys) B.phys(b).down = 9999; return; }
    const d = pushOf(p, imp);
    if (F.how === "wash" && inWater(p) && CBZ.ragdollThrow) {
      const mv = b._mv || {};
      if (CBZ.ragdollThrow(b, { vx: mv.vx || 0, vy: 0, vz: mv.vz || 0 })) return;
    }
    if (F.how === "throw" && d) {
      const f = (imp && imp.force) || 6 + 0.8 * ((imp && imp.fling) || 4);
      B.hit(b, { fromX: p.x - d.x, fromZ: p.z - d.z, force: f, fling: Math.max(3, (imp && imp.fling) || 0) });
      return;
    }
    // he falls: along the push when a round or a blow made it, else the way his
    // own weight takes him
    const yw = b.group ? b.group.rotation.y : 0, k = F.v === "face" ? 1 : -1;
    const shot = d && /shot|gun|stab|beaten|headshot|debris/.test(("" + (why || "")).toLowerCase());
    B.hit(b, { dir: shot ? d : { x: Math.sin(yw) * k, z: Math.cos(yw) * k }, force: shot ? (imp.force || 6) : 1, knockdown: 9999,
      fall: { style: F.style, variant: shot ? null : F.v, rate: F.rate, cause: why, zone: imp && imp.zone, cal: imp && imp.cal, wkey: imp && imp.wkey, dist: imp && imp.dist, point: imp && imp.point } });
  }

  const surv = {
    arena: null,
    built: false,
    spectating: false,     // true from your death until the next round (systems/spectator.js flies the lens)
    deathCam: null,        // {t, dur}: camera.js's body orbit, for an island mode without spectator.js
    decided: null,         // {winner, t} once the field is decided while you watch
    playerActor,
    playAgain,
    stats: { total: 0, placement: 0, disastersSurvived: 0 },

    /* THE GROUND YOU SEE IS THE GROUND YOU STAND ON — INCLUDING WHERE IT IS
       GONE. A sinkhole is a hole in the FLOOR, not a black disc with an
       instakill radius painted on the grass (which is exactly what it was).
       systems/disasters.js publishes CBZ.survHoles; subtracting them here is
       the whole implementation, because everything that moves in this mode —
       the player's vertical physics, the bots' terrain follow, a thrown car —
       already asks this one function where the ground is. You fall in because
       there is nothing to stand on, and the landing is what kills you. */
    floorAt(x, z) {
      if (!CBZ.islandModeOn(g.mode) || !surv.arena) return 0;
      const holes = CBZ.survHoles;
      if (holes && holes.length) {
        for (let i = 0; i < holes.length; i++) {
          const h = holes[i];
          const dx = x - h.x, dz = z - h.z;
          if (dx * dx + dz * dz < h.mouth * h.mouth) return h.bottom;
        }
      }
      return surv.arena.groundHeightAt(x, z);
    },
    liveBots,
    aliveCount() { return (CBZ.player.dead ? 0 : 1) + liveBots(); },

    forEachActor(fn) {
      if (!CBZ.player.dead) fn(playerActor);
      const b = CBZ.bots;
      for (let i = 0; i < b.length; i++) if (!b[i].dead) fn(b[i]);
    },
    actors() { const a = []; surv.forEachActor(function (x) { a.push(x); }); return a; },

    hurt(actor, dmg, imp) {
      if (!actor || dmg <= 0 || actor.dead) return;
      // resolve the cause for the kill feed: explicit on the hit, else the
      // active disaster's default, else a generic fallback
      const cause = (imp && imp.cause) || surv._cause || null;
      if (CBZ.riotShield && imp && imp.fromX != null) { dmg *= CBZ.riotShield.against(actor.isPlayer ? CBZ.player : actor, imp.fromX, imp.fromZ, imp.sheet ? "" : cause, imp.by, imp); if (!(dmg > 0)) return; }
      if (actor.isPlayer) {
        // THE FAIRNESS LAW (systems/disasterhurt.js) prices every hit on the
        // player first and comes back through here with what it decided
        if (CBZ.disasterHurt && CBZ.disasterHurt.active() && !CBZ.disasterHurt.passing()) { CBZ.disasterHurt(dmg, imp || cause || null); return; }
        if (g.invuln > 0) return;
        if (CBZ.survKit && CBZ.survKit.soften) dmg = CBZ.survKit.soften(dmg, cause);      // a mask against the ash, a blanket against the cold
        CBZ.player.hp -= dmg;
        if (CBZ.player.hp <= 0) { surv._lastImp = imp || null; killPlayer(cause || "eliminated"); }
      } else {
        actor.hp -= dmg;
        if (actor.hp <= 0) surv.killBot(actor, imp, cause);
      }
    },

    hurtRadius(x, z, radius, dmg, opts) {
      opts = opts || {};
      const r2 = radius * radius;
      // opts.box {w, d} (a building record works): the hit is the FOOTPRINT,
      // not the circle round it — a collapse crushes who is under it, not who
      // is standing on the pavement past its corner. opts.y: the height the
      // hazard is at (disasterhurt.js ignores a ground hit a floor away).
      const B = opts.box, bx = B ? (B.w || 0) * 0.5 + 0.3 : 0, bz = B ? (B.d || 0) * 0.5 + 0.3 : 0;
      surv.forEachActor(function (a) {
        const dx = a.pos.x - x, dz = a.pos.z - z;
        const d2 = dx * dx + dz * dz;
        if (B ? (Math.abs(dx) <= bx && Math.abs(dz) <= bz) : d2 <= r2) {
          // physically BLAST everyone in the radius, the nearest hardest
          const near = 1 - 0.55 * Math.min(1, Math.sqrt(d2) / Math.max(0.5, radius));
          if (CBZ.body && (opts.knockback || opts.fling)) {
            CBZ.body.hit(a, { fromX: x, fromZ: z, force: (opts.knockback || 7) * near, fling: (opts.fling || 0) * near });
          }
          surv.hurt(a, opts.instakill ? 1e6 : dmg, { fromX: x, fromZ: z, fromY: opts.y != null ? opts.y : opts.fromY, blastR: opts.blastR, fling: (opts.fling || 0) * near, cause: opts.cause });
        }
      });
    },

    fallOf,

    killBot(b, imp, cause) {
      if (b.dead) return;
      /* THE CURVE (systems/disasters.js spareBot): once this disaster has
         taken its share of the lobby the rest of the crowd is left standing,
         hurt and knocked about, instead of one hurricane ending the match.
         Never applies to the player. */
      const why = cause != null ? cause : ((imp && imp.cause) || surv._cause);
      if (CBZ.disasters && CBZ.disasters.spareBot && CBZ.disasters.spareBot(b, why)) {
        b.hp = Math.max(b.hp || 0, 8 + deathRnd() * 14);
        if (CBZ.survLife && CBZ.survLife.spared(b, why)) return;       // under the edge of what came down, alive (entities/survivorlife.js)
        if (CBZ.survAid) CBZ.survAid.hurt(b, why, imp);                // ..or left with what it did to him (modes/surv_aid.js)
        if (CBZ.body && imp && (imp.fromX != null || imp.dir) && !(CBZ.body.busy && CBZ.body.busy(b))) {
          CBZ.body.hit(b, { fromX: imp.fromX, fromZ: imp.fromZ, dir: imp.dir, force: 3, fling: 0 });
        }
        return;
      }
      b.dead = true; b.deadT = 0; b.hp = 0;
      if (CBZ.body) bringDown(b, fallOf(why), imp, why);
      reportDeath(b, cause != null ? cause : ((imp && imp.cause) || surv._cause), imp);
    },
  };
  CBZ.surv = surv;

  /* ---- THE BODY'S SEAM (systems/vitals.js) on the island ----
     A fist knocks a man out here; it does not kill him. vitals lays him down
     through the shared collapse (CBZ.body.knockdown -> bodyfall, the fall
     every body on the island takes) for as long as he is out, lets him up
     when he comes round, and the one death it can hand out (beaten while
     out cold, bled out) is this mode's own killBot / killPlayer. */
  if (CBZ.vitals) CBZ.vitals.on("survival", {
    hold(a, secs, o) {
      if (!CBZ.body || !a || a.isPlayer) return false;
      const dir = o && (o.dirX || o.dirZ) ? { x: o.dirX || 0, z: o.dirZ || 0 } : null;
      CBZ.body.knockdown(a, { fromX: o && o.fromX, fromZ: o && o.fromZ, dir, force: 2.5, t: secs });
      return true;
    },
    rise(a) { const p = a && a._phys; if (p && p.down > 0.05 && !a.dead) p.down = 0.05; return true; },
    kill(a, cause, o) {
      if (!a || a.isPlayer) return false;
      surv.killBot(a, { fromX: o && o.fromX, fromZ: o && o.fromZ, cause }, cause || "beaten to death");
      return true;
    },
    playerKill(cause) { killPlayer(cause || "beaten to death"); },
    playerDown(on, o) {
      const P = CBZ.player;
      if (!P || !CBZ.body) return;
      const ph = CBZ.body.phys(playerActor);
      const s = Math.min((o && o.secs) || 2.5, 3.5);
      if (on) { ph.down = Math.max(ph.down, s); ph._downEl = 0; P.stun = Math.max(P.stun || 0, s); }
      else { if (ph.down > 0.25) ph.down = 0.25; if (P.stun > 0.25) P.stun = 0.25; P._kdGrace = Math.max(P._kdGrace || 0, 1.8); }
    },
  });

  // ---- persistent survival record (mirrors systems/save.js's localStorage
  //      pattern, own key). state.js's winGame() calls CBZ.recordSurvWin();
  //      killPlayer calls recordSurvRun(placement) the moment you die.
  //      Guarded by surv._runRecorded so each round counts exactly once.
  //      Kept as data (CBZ.survStats); no screen prints it any more. ----
  const STATS_KEY = "cellblockz_surv_stats";
  let survSaved = (function () { try { return JSON.parse(localStorage.getItem(STATS_KEY)) || {}; } catch (e) { return {}; } })();
  function persistSurvStats() { try { localStorage.setItem(STATS_KEY, JSON.stringify(survSaved)); } catch (e) {} }
  function recordSurvRun(placement) {
    if (surv._runRecorded) return;
    surv._runRecorded = true;
    survSaved.runs = (survSaved.runs || 0) + 1;
    if (placement === 1) survSaved.wins = (survSaved.wins || 0) + 1;
    if (placement >= 1 && (!survSaved.bestPlacement || placement < survSaved.bestPlacement)) survSaved.bestPlacement = placement;
    persistSurvStats();
  }
  CBZ.recordSurvWin = function () {
    if (!surv.stats.placement) surv.stats.placement = 1;
    recordSurvRun(1);
  };
  CBZ.survStats = function () { return { wins: survSaved.wins || 0, runs: survSaved.runs || 0, bestPlacement: survSaved.bestPlacement || 0 }; };

  /* THE CLEAR-DAY LIGHT, in one place (systems/disasters.js resets the
     env to this every tick before the live disaster re-tints it). It was
     sun 1.08 against a hemisphere fill of 0.98 under a 80-380 m fog: the
     fill nearly matched the key so nothing had a shadow side, and the fog
     ate the island from a boat 230 m out, which together is why every
     screenshot read as a pale diorama. A stronger warm key, a cooler fill
     at two thirds of it, and a fog that starts past the far shore. */
  CBZ.SURV_CLEAR_SKY = {
    fog: 0xc4d8ea, fogNear: 170, fogFar: 760,
    sunInt: 1.28, sunColor: 0xfff0d6, hemiInt: 0.64, hemiColor: 0xd9e6f5,
    // the disaster's print (CBZ.setGrade: gains and saturation as offsets
    // from 1) and what its cloud is made of (core/sky.js: 0 pale .. 1 black)
    gR: 0, gG: 0, gB: 0, gS: 0, deckDark: 0.5, deckTint: 0xffffff,
  };

  // ---- arena lighting override: re-aim the sun onto the far island and
  //      let CBZ.survEnv (written by disasters) recolour sky/fog/flash ----
  let shadowMode = "escape";
  function setShadow(mode) {
    const sun = CBZ.sun; if (!sun || shadowMode === mode) return;
    shadowMode = mode;
    const sc = mode === "survival" ? 132 : 70;
    sun.shadow.camera.left = -sc; sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc; sun.shadow.camera.bottom = -sc;
    sun.shadow.camera.far = mode === "survival" ? 420 : 260;
    // (the normal bias follows the live texel for every box now:
    //  core/lights.js stabilizeShadow, run by the @94.5 finalizer)
    if (sun.shadow.camera.updateProjectionMatrix) sun.shadow.camera.updateProjectionMatrix();
  }

  /* THE ISLAND HAS A NIGHT. This override used to pin the sun 70/140/-50
     over the island at the clear-day colour every frame, so the island was
     noon forever while core/daynight.js's sky clock quietly ran through dusk
     and night behind it (the sky dome went dark, the lights did not). Now
     the clock is the island's clock too: every round starts at its own hour
     (ROUND_HOURS, rotating per match), core/daynight.js runs a 15-minute
     island day from there, and the disaster's mood in CBZ.survEnv is treated
     as what it is, a DAYLIGHT grade (storm grey, ash brown, blizzard white),
     that the hour then darkens:
       - the key light is the sun while it is up, the MOON when it is down
         (same arc mirrored, held above 16 degrees so shadows stay sane),
         at moonlight strength scaled by the disaster's own dimming;
       - the sky fill and fog darken to night blue, but lightning (e.flash)
         still adds on top at full strength: a night storm is lit by it;
       - street lamps, forecourt canopies and lanterns already switch on off
         the rig's measured darkness (fuel_station.js CBZ.lightsOnAmount), so
         they come on by themselves at dusk and under a black storm.
     Lava, fire and the nuke are emissive/additive and read brighter against
     the dark. Shark Sim keeps the same hours over the same island, at its
     own pace (core/daynight.js MODE_CYCLE). It used to be pinned to noon up
     here while the water under it (world/water_underwater.js reads
     CBZ.dayness) went dark and light again every 150 s. */
  const ROUND_HOURS = [0.14, 0.46, 0.64, 0.30, 0.49, 0.82, 0.41, 0.99];   // morning, golden, night, noon, sunset into night, midnight, afternoon, dawn
  function islandDayF(up) { const k = Math.max(0, Math.min(1, (up + 0.1) / 0.42)); return k * k * (3 - 2 * k); }
  CBZ.survIslandDayF = islandDayF;
  const _gA = new THREE.Color(), _gB = new THREE.Color();
  const MOON = 0x8fa7dc, NIGHT_SKY = 0x2a3a60, NIGHT_FOG = 0x0c1422, DUSK_FOG = 0xd98a62, DUSK_SUN = 0xff9a52;
  /* THE ISLES' NIGHT IS DARK. The archipelago (world/archipelago.js) runs
     this same clock grade with a darker floor. The disaster round keeps its
     readable 0.30 moonlight (a match has to be playable at midnight); the
     isles do not. Unlit is deep blue-black, the moon's phase decides how much
     you see by it, and what you DO see by is real light: street lamps, the
     lit rooms behind the windows (world/island_night.js), headlights, your
     torch. Never a grey wash laid over the day. */
  const ARCH_NIGHT = { moon: 0.15, sky: 0x0a1222, fog: 0x02050b, hemi0: 0.035, hemiMoon: 0.05 };
  /* COLOURS ON THE DISASTER ISLAND ARE WHAT THEY SAY THEY ARE. A hex here is
     a screen colour, but the engine lit it as if it were linear light and the
     tone map then lifted it: a "slate" storm fog of 0x3a4150 showed as a pale
     grey, every cream wall clipped to paper, and each disaster's mood was the
     same bright haze in a slightly different tint. The island runs the look
     curve the bodies already use over everything lit (CBZ.setWorldLook), over
     the fog, and in the dome's shader. */
  const grade = { r: 0, g: 0, b: 0, s: 0 };
  /* THE ISLAND'S LIGHT HOLDS ALL FRAME. core/daynight.js writes a plain day
     into the sun, the sky fill and the fog at the top of every frame and the
     block below replaces it near the end, so everything that updated in
     between (every blast cloud, smoke column, plume and funnel) lit and
     fogged itself with a sunny afternoon: explosions under an ash cloud came
     out paper white. What was drawn last frame is put back straight after
     the day clock. */
  const held = { on: false, sunC: new THREE.Color(), sunI: 1, sunP: new THREE.Vector3(), hemiC: new THREE.Color(), hemiI: 1, fogN: 1, fogF: 100 };
  CBZ.onAlways(2.5, function () {
    if (g.mode !== "survival" || !surv.arena) { held.on = false; return; }
    if (!held.on) return;
    const S = CBZ.sun, H = CBZ.hemi, F = CBZ.scene.fog;
    if (S) { S.color.copy(held.sunC); S.intensity = held.sunI; S.position.copy(held.sunP); }
    if (H) { H.color.copy(held.hemiC); H.intensity = held.hemiI; }
    if (F) { F.color.copy(CBZ.islandFog); F.near = held.fogN; F.far = held.fogF; }
  });
  CBZ.fogAuthored = new THREE.Color();
  CBZ.islandFog = new THREE.Color();
  CBZ.onAlways(93, function (dt) {
    const isSurv = CBZ.islandModeOn(g.mode);   // sharksim shares the island's sky
    setShadow(isSurv ? "survival" : "escape");
    const real = g.mode === "survival" && !!surv.arena;
    CBZ.worldLook = real ? 0.85 : 0;
    if (CBZ.setWorldLook) CBZ.setWorldLook(CBZ.worldLook);
    if (CBZ.setGrade) {
      // a print is eased in: the light may jump with a strike, the film stock does not
      const e = CBZ.survEnv, k = real ? Math.min(1, (dt || 0.016) * 1.4) : 1;
      grade.r += ((real ? e.gR || 0 : 0) - grade.r) * k; grade.g += ((real ? e.gG || 0 : 0) - grade.g) * k;
      grade.b += ((real ? e.gB || 0 : 0) - grade.b) * k; grade.s += ((real ? e.gS || 0 : 0) - grade.s) * k;
      CBZ.setGrade(grade.r, grade.g, grade.b, grade.s);
    }
    if (!isSurv) return;                 // (the sun and its target are core/daynight.js's; the water reads them after this)
    const A = surv.arena; if (!A) return;
    const e = CBZ.survEnv;
    const arch = g.mode === "archipelago";
    const graded = g.mode === "survival" || g.mode === "sharksim" || arch;
    const illum = Number.isFinite(CBZ.moonIllum) ? Math.max(0, Math.min(1, CBZ.moonIllum)) : 0.8;
    const ang = graded && Number.isFinite(CBZ.sunAngle) ? CBZ.sunAngle : 0.95;
    const up = Math.sin(ang);
    const dayF = graded ? islandDayF(up) : 1;
    const dusk = graded ? Math.max(0, 1 - Math.abs(up) * 3) : 0;
    const clear = CBZ.SURV_CLEAR_SKY;
    const mood = Math.max(0.25, Math.min(1.2, e.sunInt / clear.sunInt));   // the disaster's own dimming
    if (CBZ.sun) {
      if (graded) {
        // sun while it is up, the moon (the mirrored arc) once it is down
        let dx = Math.cos(ang), dy = up;
        if (up < -0.04) { dx = -dx; dy = -dy; }
        dy = Math.max(0.28, dy);
        const L = 170 / Math.hypot(dx, dy, 0.35);
        CBZ.sun.position.set(A.center.x + dx * L, dy * L, A.center.z - 0.35 * L);
        _gA.setHex(e.sunColor);
        if (dusk > 0) _gA.lerp(_gB.setHex(DUSK_SUN), dusk * 0.55 * dayF);
        CBZ.sun.color.copy(_gA.lerp(_gB.setHex(MOON), 1 - dayF));
        const moonK = arch ? ARCH_NIGHT.moon * mood * (0.2 + 0.8 * illum) : 0.46 * mood;
        CBZ.sun.intensity = e.sunInt * dayF + (1 - dayF) * moonK;
      } else {
        CBZ.sun.position.set(A.center.x + 70, 140, A.center.z - 50);
        CBZ.sun.color.setHex(e.sunColor); CBZ.sun.intensity = e.sunInt;
      }
    }
    if (CBZ.sunTarget) CBZ.sunTarget.position.set(A.center.x, 6, A.center.z);
    if (CBZ.hemi) {
      CBZ.hemi.color.setHex(e.hemiColor);
      if (graded) CBZ.hemi.color.lerp(_gB.setHex(arch ? ARCH_NIGHT.sky : NIGHT_SKY), (1 - dayF) * (arch ? 1 : 0.85));
      const floor = arch ? ARCH_NIGHT.hemi0 + ARCH_NIGHT.hemiMoon * illum : 0.48;
      CBZ.hemi.intensity = e.hemiInt * (floor + (1 - floor) * dayF) + e.flash * 4;
    }
    if (CBZ.scene.fog) {
      const fc = CBZ.scene.fog.color.setHex(e.fog);
      if (graded) {
        if (dusk > 0) fc.lerp(_gB.setHex(DUSK_FOG), dusk * 0.45 * dayF);
        if (arch) _gA.setHex(ARCH_NIGHT.fog);
        // (the disaster island's fog goes through the look curve below, which
        // crushes the darks: authored lighter, or the horizon is a black wall)
        else if (real) _gA.copy(fc).multiplyScalar(0.42).lerp(_gB.setHex(0x3a4356), 0.45);
        else _gA.copy(fc).multiplyScalar(0.16).lerp(_gB.setHex(NIGHT_FOG), 0.5);
        fc.lerp(_gA, 1 - dayF);
      }
      CBZ.fogAuthored.copy(fc);
      if (real) { CBZ.lookColor(fc, CBZ.worldLook); CBZ.islandFog.copy(fc); }
      CBZ.scene.fog.near = e.fogNear; CBZ.scene.fog.far = e.fogFar;
    }
    if (real) {
      const S = CBZ.sun, H = CBZ.hemi, F = CBZ.scene.fog;
      if (S) { held.sunC.copy(S.color); held.sunI = S.intensity; held.sunP.copy(S.position); }
      if (H) { held.hemiC.copy(H.color); held.hemiI = H.intensity - e.flash * 4; }
      if (F) { held.fogN = F.near; held.fogF = F.far; }
      held.on = true;
    }
    // tint the sky dome to the disaster mood so the whole sky reads cohesively
    // (clear blue → storm grey → volcanic red → blizzard white → nuke orange);
    // after dark the tint eases off so sky.js's own night palette shows
    if (CBZ.skyDome && CBZ.skyDome.material) {
      const dc = CBZ.skyDome.material.color.setHex(e.fog);
      if (graded) dc.lerp(_gB.setRGB(1, 1, 1), (1 - dayF) * (arch ? 1 : 0.6));
    }
  });

  /* ---- THE PLAYER IS THE SAME PERSON IN EVERY GAME -------------------------
     Owner, 2026-11-21: "look at player in nat disaster and it should be same
     as other games."

     Nothing dressed the player here. entities/player.js builds the rig as the
     convict (flat orange jumpsuit, three stripes) and each game then puts its
     own look on it: systems/prisonoutfits.js the painted prison issue,
     city/outfits.js your street clothes. The island never did, and
     disaster.html did not even load the wardrobe, so the one person on the
     island wearing a prison jumpsuit was you.

     Now the island wears what the city wears: your worn fit through the same
     dresser (city/outfits.js's record when that file is on the page, else the
     same closet recipe — white tee, jeans — straight through city/clothes.js,
     which disaster.html now carries). A watcher, not a one-shot at match
     start, because the rig is handed between games by other files' ticks
     (outfits.js strips its paint the frame after you leave the city) and
     whoever goes last must not be the one who undresses you. Leaving the
     island hands the rig back flat, as the next game expects to find it. */
  const STREET = { shirt: 0xf2f2f2, legs: 0x39414f };
  let islandRig = null, islandMat = null;
  function islandFit() {
    let rec = null;
    try { rec = CBZ.cityOutfitGetEffective ? CBZ.cityOutfitGetEffective() : null; } catch (e) { rec = null; }
    if (rec && rec.colors) return rec;
    const f = (g.cityFit && typeof g.cityFit === "object") ? g.cityFit : {};
    const shirt = f.shirt != null ? f.shirt : STREET.shirt, legs = f.legs != null ? f.legs : STREET.legs;
    return {
      id: "civvies", colors: { legs: legs, torso: shirt, collar: shirt, arms: shirt, shoes: 0x2b2b2b },
      composite: { shirt: shirt, legs: legs, items: Array.isArray(f.items) ? f.items.slice() : [] },
    };
  }
  function dressIslandPlayer(ch) {
    const rec = islandFit(), c = rec.colors, s = ch.skinSlots;
    const flat = function (list, hex) { if (list && hex != null) for (let i = 0; i < list.length; i++) if (list[i]) CBZ.paintMesh(list[i], hex); };
    if (CBZ.cityRecolorRig) CBZ.cityRecolorRig(ch, c, rec);                       // the city's own dresser
    else if (rec.composite && CBZ.cityApplyComposite) {                            // the wardrobe without the city (disaster.html)
      if (CBZ.footwear) CBZ.footwear.restyle(ch, rec, c);
      CBZ.cityApplyComposite(ch, rec.composite, ch._fw ? { style: ch._fw.style, hex: c.shoes } : null);
      flat(s.pelvis, c.legs);                                                      // the hips are the top of the trousers
    } else {                                                                       // no wardrobe at all: the same clothes, flat
      flat(s.torso, c.torso); flat(s.collar, c.collar != null ? c.collar : c.torso);
      flat(s.arms, c.arms != null ? c.arms : c.torso); flat(s.armsLower, ch.skinTone);
      flat(s.legs, c.legs); flat(s.legsLower, c.legs); flat(s.pelvis, c.legs); flat(s.shoes, c.shoes);
      if (CBZ.humanDressed) CBZ.humanDressed(ch);
    }
    // the convict's own kit comes off with the jumpsuit: the stripes, the role's cap
    if (s.stripes) for (let i = 0; i < s.stripes.length; i++) if (s.stripes[i]) s.stripes[i].visible = false;
    if (CBZ.headwear) CBZ.headwear.wear(ch, null, { owner: "player" });
    islandRig = ch;
    islandMat = s.torso && s.torso[0] ? s.torso[0].material : null;
  }
  CBZ.onUpdate(34.75, function () {            // (just ahead of city/outfits.js's own watcher at 34.8)
    const ch = CBZ.playerChar;
    if (!ch || !ch.skinSlots) return;
    if (g.mode !== "survival") {
      if (islandRig) {
        islandRig = null; islandMat = null;
        if (CBZ.cityClearComposite) CBZ.cityClearComposite(ch);
        if (CBZ.cityApplyClothes && ch._clothesKey != null) CBZ.cityApplyClothes(ch, null);
        // the city dresses you itself this same frame; every other game starts from the role's flat look
        if (g.mode !== "city" && CBZ.applyPlayerRole && CBZ.player) CBZ.applyPlayerRole(CBZ.player.role);
      }
      return;
    }
    // a body that died keeps how it died on it (systems/gore.js corpseTreat swaps the cloth for ash / frost)
    if (ch._treated || (CBZ.player && CBZ.player.dead)) return;
    // still wearing it? (another game's tick repainting or stripping the chest shows as a different material)
    const t = ch.skinSlots.torso && ch.skinSlots.torso[0];
    if (islandRig === ch && t && t.material === islandMat) return;
    dressIslandPlayer(ch);
  });

  // ---- stamina + spectate watcher + last-one-standing check ----
  CBZ.onUpdate(30, function (dt) {
    if (!CBZ.islandModeOn(g.mode)) return;
    const P = CBZ.player, S = CBZ.SURV;
    if (P.stamina === undefined) P.stamina = S.staminaMax;
    // cuffed (systems/cuffedplayer.js): running with your hands behind you blows you faster
    const cufK = CBZ.cuffedPlayer ? CBZ.cuffedPlayer.staminaMul(CBZ.cuffedPlayer.on()) : 1;
    if (P.sprint) P.stamina = Math.max(0, P.stamina - S.staminaDrain * cufK * dt);
    else P.stamina = Math.min(S.staminaMax, P.stamina + S.staminaRegen * dt);

    // LAST ONE STANDING is the DISASTER game's win alone. The shark sim keeps
    // its crowd restocked, but a restock can lag a frame — an empty beach must
    // never hand the shark an unearned victory card.
    if (g.mode === "survival" && g.state === "playing" && !P.dead && liveBots() === 0) {
      surv.stats.placement = 1;
      if (CBZ.winGame) CBZ.winGame("survival");   // fills #survwin + CBZ.recordSurvWin
      return;
    }

    // watching as a ghost: the round runs on; when the field is decided the
    // HUD says who won and the island keeps going until you play again.
    // DISASTER ONLY: Shark Sim borrows surv.spectating for its own replay
    // (systems/camera.js reads the flag) and has no field to decide.
    if (surv.spectating && g.state === "playing" && g.mode === "survival") {
      surv.spectateT += dt;
      if (!surv.decided && liveBots() <= 1) decide();
    }
  });

  // ---- static arena memory/transform optimization (matches archipelago.js ONE_COPY) ----
  const SURV_ONE_COPY = /^(island-(shell$|streets|rocks|town|props|interior-|fit-|office|cityhall|dressing-|breakwater|harbour-|bridge|airstrip|door$)|survival-(land|seabed($|-rock)|volcano|beach-shore|islets|roads|sidewalks|road-paint|street-furniture)$)/;
  const SURV_NOT_ONE = /glass|lit|sign|ocean|water|kelp|lift|lens/;
  const SURV_ONE_ATTRS = ["normal", "color"];
  function optimizeStaticArena(A) {
    if (!A || !A.root || A._survStaticOpt) return;
    A._survStaticOpt = true;
    // 1) Release CPU copies of static normal/color buffers after GPU upload
    //    (keeps position/index/uv intact for raycasts and physics).
    if (CBZ.gpuOnlyAttrs) {
      A.root.traverse(function (o) {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.name) return;
        if (!SURV_ONE_COPY.test(o.name) || SURV_NOT_ONE.test(o.name)) return;
        const geo = o.geometry;
        if (geo && !geo._shared) CBZ.gpuOnlyAttrs(geo, SURV_ONE_ATTRS);
      });
    }
    // 2) Tag moving subtrees before freezing static terrain/seabed/roads/dressing/shells
    if (A.ocean) A.ocean.userData.dynamic = true;
    if (A.harbour && A.harbour.lens) A.harbour.lens.userData.mover = true;
    if (A.boats) for (let i = 0; i < A.boats.length; i++) if (A.boats[i] && A.boats[i].group) A.boats[i].group.userData.dynamic = true;
    if (A.harbour && A.harbour.bridges) for (let i = 0; i < A.harbour.bridges.length; i++) if (A.harbour.bridges[i] && A.harbour.bridges[i].group) A.harbour.bridges[i].group.userData.dynamic = true;
    if (A.flammable) for (let i = 0; i < A.flammable.length; i++) {
      const t = A.flammable[i];
      if (t && t.group) t.group.userData.dynamic = true;
    }
    if (A.elevators) for (let i = 0; i < A.elevators.length; i++) {
      const e = A.elevators[i];
      if (e && e.mesh) e.mesh.userData.dynamic = true;
      if (e && e.litBtn) e.litBtn.userData.mover = true;
    }
    if (A.fragile) for (let i = 0; i < A.fragile.length; i++) {
      const b = A.fragile[i];
      if (b && b.group) b.group.userData.mover = true;
    }
    if (CBZ.freezeStaticUnder) { try { CBZ.freezeStaticUnder(A.root); } catch (e) {} }
    if (CBZ.texFreeSweepNow) { try { CBZ.texFreeSweepNow(); } catch (e) {} }
  }

  // ---- the mode descriptor ----
  function build() {
    // (built: the disaster island takes the stage back, as surv.arena and as
    // the island the shared sea and ground answer for, from the archipelago)
    if (surv.built) { surv.arena = CBZ.buildDisasterArena(); CBZ.island = surv.arena.island; optimizeStaticArena(surv.arena); return; }
    surv.arena = CBZ.buildDisasterArena();
    optimizeStaticArena(surv.arena);
    /* The BASE is the island with nothing subtracted. The holes are carvings
       now (world/groundshaft.js registers them), so this must NOT be
       surv.floorAt — that one subtracts CBZ.survHoles itself and is kept for
       the bots, which call it directly and are the one actor that cannot
       climb out. Handing it in here would subtract every hole twice. */
    CBZ.registerGroundBase("survival", function (x, z) { return surv.arena.groundHeightAt(x, z); });
    /* THE SEA AROUND THIS ISLAND IS ALIVE.

       OWNER: "gang city too and nat disaster should all have these sharks."
       Gang City had them for a reason that had nothing to do with Gang City:
       city/wildlife.js registers itself as a landmass and buildCity runs the
       landmass chain. This mode builds its own world, so that chain never
       fires and Natural Disaster had NO wildlife at all — not one fish, not
       one shark, in a game mode whose signature disaster is a tsunami.

       One call fixes it, because wildlife.js grew the entry point to take an
       arena instead of assuming Gang City's. buildDisasterArena() already
       returns { root, center, radius }, which is exactly what it wants: the
       ocean band is derived as a ring around this island's own radius rather
       than read off Gang City's hardcoded coordinates, and the population is
       sized from that band's area, so a small island gets a small island's
       worth of sea life instead of a continent's.

       Land species need no exclusion here. The arena has no `.regions`, and
       seeding returns early for a land species with no biome regions to place
       it in — so the island gets its sharks and no deer, without a species
       row or a mode flag. */
    const wlOpts = CBZ.deviceClass === "phone" ? { density: 0.45 } : undefined;
    if (CBZ.cityWildlifeStock) { try { CBZ.cityWildlifeStock(surv.arena, wlOpts); } catch (e) {} }
    surv.built = true;
  }

  CBZ.registerMode("survival", {
    id: "survival",
    label: "Disaster Survival",
    objective: "Outlast every disaster. Read the sky and run for the RIGHT kind of shelter, high ground when the sea comes, indoors when the air kills, open ground when the buildings fall. The disasters never stop. Be the last one standing.",
    build,
    reset(game) {
      build();
      /* LATE SCRIPTS STILL GET A SEA. The buttons are interactive while the
         page is still streaming scripts, so PLAY can land before wildlife.js
         has parsed — build() then skips the stock guard above and latched
         surv.built means it never runs again: an island with no sea life for
         the whole session. Stocking is idempotent per world (builtFor), so
         healing it here costs one truthy check per match. */
      if (surv.built && CBZ.cityWildlifeStock && !(CBZ.cityWildlife && CBZ.cityWildlife.length)) {
        const wlOpts = CBZ.deviceClass === "phone" ? { density: 0.45 } : undefined;
        try { CBZ.cityWildlifeStock(surv.arena, wlOpts); } catch (e) {}
      }
      if (CBZ.texFreeSweepNow) { try { CBZ.texFreeSweepNow(); } catch (e) {} }
      if (CBZ.fx) CBZ.fx.clear();
      if (CBZ.clearGore) CBZ.clearGore();
      if (CBZ.blizzard && CBZ.blizzard.clear) CBZ.blizzard.clear();       // last match's snow
      if (CBZ.weatherGroundReset) CBZ.weatherGroundReset();
      surv._cause = null; surv._lastImp = null; surv._deathCause = null; surv._runRecorded = false;
      reseedDeaths();
      const A = surv.arena;
      A.root.visible = true;
      if (A.reset) A.reset();   // restore buildings/trees/craters from a prior match

      const n = CBZ.SURV_BOTS;
      CBZ.spawnSurvivorBots(n);
      surv.stats = { total: n + 1, placement: 0, disastersSurvived: 0 };

      // drop the player at a random spawn on the island
      const p = A.randomPoint(A.hills && A.hills[0] ? A.hills[0].r + 4 : 12, A.radius * 0.78);   // spawn in town, never halfway up the volcano
      const gy = A.groundHeightAt(p.x, p.z);
      CBZ.player.pos.set(p.x, gy, p.z);
      CBZ.player.vy = 0; CBZ.player.grounded = true;
      CBZ.player.hp = 100; CBZ.player.dead = false; CBZ.player.ko = 0; CBZ.player.stun = 0;
      CBZ.player._death = null;                 // clear any prior death ragdoll
      // last match's beatings/falls (and the "this body was charred/frozen, it
      // never bleeds again" seal) must not follow you into this one. Bots are
      // built fresh by spawnSurvivorBots, so only the player carries state over.
      if (CBZ.trauma) CBZ.trauma.reset(playerActor);
      if (CBZ.disasterHurt) CBZ.disasterHurt.reset();   // a new round: no grace, i-frames or ledger carried over
      if (CBZ.vitals) CBZ.vitals.reset(CBZ.player);
      if (CBZ.player._phys) { CBZ.player._phys.air = false; CBZ.player._phys.down = 0; CBZ.player._phys.kx = CBZ.player._phys.kz = 0; }
      surv.spectating = false; if (CBZ.clearSpectate) CBZ.clearSpectate();
      CBZ.playerChar.group.rotation.x = 0; CBZ.playerChar.group.rotation.z = 0;
      CBZ.player.stamina = CBZ.SURV.staminaMax; CBZ.player.sprint = false; CBZ.player.crouch = false;
      CBZ.player.captureState = "normal"; CBZ.player.captureT = 0;
      if (CBZ.playerChar.cuffed) CBZ.playerChar.cuffed = false;
      CBZ.playerChar.group.position.copy(CBZ.player.pos);
      CBZ.playerChar.group.rotation.set(0, Math.random() * 6.28, 0);
      CBZ.playerChar.group.scale.y = 1;
      if (CBZ.cam) { CBZ.cam.yaw = CBZ.playerChar.group.rotation.y + Math.PI; CBZ.cam.pitch = 0.52; } // survival sits a touch higher
      if (CBZ.resetZoom) CBZ.resetZoom();

      // neutral daytime baseline (disasters take over from here)
      Object.assign(CBZ.survEnv, CBZ.SURV_CLEAR_SKY, { flash: 0, flashColor: 0xffffff });
      // ...and the hour this round starts at: the first match of a session
      // is morning, later ones rotate through golden hour, dusk, night, dawn
      if (CBZ.dayPhase) CBZ.dayPhase(ROUND_HOURS[(matchNo - 1) % ROUND_HOURS.length]);

      // PHYSICAL SHELTER: the hazards themselves are the whole pressure, and
      // the right TYPE of place (altitude for water, indoors for ash/cold,
      // distance from the vent) is what saves you. There is no zone system in
      // this mode — the old shrinking-ring storm (systems/safezone.js) was
      // purged outright; the flag (defaulted in disasters.js) only governs
      // the shelter checks now.
      if (CBZ.disasters) CBZ.disasters.start();
      // ONE FEED. Deaths go to city/killfeed.js's corner feed like every other
      // death in the game, so the reset is ITS reset.
      if (CBZ.killFeedReset) CBZ.killFeedReset();
    },
    winStats(game) {
      return [
        { label: "Placement", value: "#" + (surv.stats.placement || 1) + " / " + surv.stats.total },
        { label: "Survived", value: CBZ.fmtTime(game.elapsed) },
        { label: "Disasters", value: surv.stats.disastersSurvived },
      ];
    },
  });
})();

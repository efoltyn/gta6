/* ============================================================
   city/keepers.js — THE PEOPLE BEHIND THE COUNTER.

   Owner (2026-11-22): "Look at the jail game and how all characters are
   real and all interaction options are legit, and then look at Gang City:
   many stores have different character models that are fake, not
   interactable characters. Just make it real." And of the bank: "threaten
   a worker at the bank with a gun and eventually they open the safe, but
   not all workers have access."

   WHAT WAS FAKE. Every shop's vendor (peds.js postVendor) and every posted
   bank body (citystaff.js cityStaffPost: tellers, the manager, the vault
   guard) was a real rig on the roster, but the brain skipped them: think()
   returned on ped.vendor, a staff post's think wiped rage and state every
   tick, move() rooted both, the gunpoint sweep, markGunpoint and cityScare
   all skipped a vendor, and the player's fists could not even pick one as a
   target. So the gun-shop owner "went for his gun" by having a rage field
   set that nothing ever read, a teller in a robbery stood still, a vault
   guard whose drawer was emptied in front of him never fought, and any
   member of bank staff with their hands up within 9 m of the strongroom
   made its door open on a button press.

   WHAT IS REAL NOW. This file is the brain a keeper runs while he holds his
   post (peds.js think() asks it first; move() roots him only while he is
   not _keepFree):
     - A GUN ON HIM: the gunpoint sweep raises his hands (an unarmed keeper)
       or he levels his own back (an armed one). Held long enough, an armed
       keeper fires: the stand-off has an end.
     - FEAR BUILDS while the gun stays on him, and is what a demand spends.
     - LOOK AWAY from a man you held up and he may hit the alarm under the
       counter (a real report: CBZ.cityCrime, instant), then gets down.
       Unless one of your men has his own gun on him (city/stickup.js: the
       crew covering the room): then he is still held.
     - GUNFIRE IN THE ROOM: he cowers at his post.
     - HURT: an armed keeper fights (the ordinary fight brain, his own gun);
       an unarmed one runs (the ordinary flee brain).
     - CALM AGAIN, and nobody watching: he walks back to his post.
     - THE VAULT (a bank's staff, gunpoint row "Open the vault"): only a man
       carrying the vault's key (city/keys.js: the manager and the vault
       guard) can open it. A teller says so and points at who can. The man
       with the key stalls until his fear is up, then walks to the door with
       his hands up, works the lock while you keep the gun on him (or one
       of your men does), and the door swings (city/bank.js
       CBZ.cityVaultOpenBy); then he backs out of the doorway along the
       wall. Lose him, and he stops, hits the alarm and runs.
     - THE DRAWER (a teller, gunpoint row "Empty the drawer"; a shop's till,
       city/racket.js "Rob"): his own hands, onto the counter in front of you.

   Everything a keeper does is an existing verb of the city's: the gunpoint
   sweep, cityScare/fleeFrom, the fight brain, cityCrime, cityAlarm,
   cityPanicRaise, moveOrder, the posePoint arm. Nothing here is a menu.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  function now() { return (CBZ.now || 0) / 1000; }
  function P() { return CBZ.player; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }
  function say(p, text, secs) {
    if (!p || p.dead || !text) return;
    if (CBZ.citySay) { try { CBZ.citySay(p, text, null, { secs: secs || 2.4, force: true }); return; } catch (e) {} }
    if (CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(p, text, { force: true }); } catch (e) {} }
  }
  function pick(list, p) { const h = (p && p.slice != null ? p.slice : 0) + ((now() * 7) | 0); return list[h % list.length]; }
  function d2(a, x, z) { const dx = a.pos.x - x, dz = a.pos.z - z; return dx * dx + dz * dz; }

  // his post, in the world
  function postOf(p) {
    if (p.staffPost) return p.staffPost;
    const b = p.vendor && p.vendor.building;
    return (b && b.vendorSpot) || null;
  }
  function K(p) {
    let k = p._keep;
    if (!k) {
      k = p._keep = {
        fear: 0, hp: p.hp || 100, lastCovered: -99, held: false, heldAt: -99,
        alarmRolled: false, alarmed: false, standoff: 0, calmT: 0,
        mode: "post", demand: false, stallT: 0, vault: null, way: null, openT: 0, awayT: 0,
        said: {},
      };
    }
    return k;
  }
  // A GUN ON HIM IS YOURS, OR ONE OF YOUR MEN'S. city/stickup.js stamps the
  // people the crew are covering while you hold the room; to a keeper that is
  // the same thing as your own muzzle: his fear builds, his hands stay up, he
  // keeps walking to the vault, and he cannot reach the alarm.
  function crewCovered(p) { return (p._stickCov || -99) > now() - 0.9 && !!(p.surrender || p.poseHandsUp || p._keepBusy); }
  function covered(p) { return crewCovered(p) || !!(p._covered && (p.surrender || p.poseHandsUp || p.poseAimBack || p._keepBusy)); }
  function playerArmed() { return !!(CBZ.cityHasGun && CBZ.cityHasGun()); }
  function once(k, key, secs) {
    const t = now();
    if ((k.said[key] || -99) + (secs || 6) > t) return false;
    k.said[key] = t;
    return true;
  }

  // let him go: the ordinary brain runs him from the next tick
  function free(p) {
    p._keepFree = true;
    p._keepBusy = false;
    p.moveOrder = null;
  }
  // `who`: the man he is going for. Defaults to you; a keeper set on someone
  // else (a rival crew, whoever shot him) keeps HIS target.
  function fight(p, k, who) {
    free(p);
    k.mode = "loose";
    p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false; p.poseAimBack = false;
    who = who && !who.dead && who.pos ? who : PA();
    p.rage = who; p.mem = who; p.state = "fight";
    p.alarmed = Math.max(p.alarmed || 0, 6);
    if (who === PA() && once(k, "fight", 8)) say(p, p.vendor ? pick(["Not in my store!", "Wrong place, pal.", "Drop it!"], p) : pick(["Drop the weapon!", "Security! Drop it!"], p));
  }
  function bolt(p, k, why) {
    free(p);
    k.mode = "loose";
    const Pl = P();
    p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false; p.poseAimBack = false;
    p.rage = null; p.fear = Math.max(p.fear || 0, 9); p.alarmed = Math.max(p.alarmed || 0, 6);
    if (CBZ.cityFleeFrom && Pl) CBZ.cityFleeFrom(p, Pl.pos.x, Pl.pos.z);
    else p.state = "flee";
    if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 0.8);
    if (why && once(k, "bolt", 8)) say(p, why);
  }
  // THE BUTTON UNDER THE COUNTER: a held-up keeper who gets a moment calls it
  // in. It is a real report (instant: he is the witness) and the room hears it.
  function alarm(p, k) {
    if (k.alarmed) return;
    k.alarmed = true;
    CBZ.cityPoliceDispatch?.(p.pos.x,p.pos.z,{alarm:true});
    const Pl = P();
    if (CBZ.cityCrime) { try { CBZ.cityCrime(190, { instant: true, x: p.pos.x, z: p.pos.z, type: "armed-robbery" }); } catch (e) {} }
    if (CBZ.cityAlarm && Pl) CBZ.cityAlarm(p.pos.x, p.pos.z, 30, 1.4, PA());
    if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 0.9);
    if (CBZ.sfxAt) { try { CBZ.sfxAt("shopalarm", p.pos.x, p.pos.z); } catch (e) {} }
    p._keepAlarmAt = now();
  }

  /* ---- THE VAULT ---------------------------------------------------------- */
  function vaultOf(p) {
    if (!p || !p._vaultStaff || !CBZ.cityVaults) return null;
    const L = CBZ.cityVaults();
    for (let i = 0; i < L.length; i++) if (L[i].id === p._vaultStaff) return L[i];
    return null;
  }
  function hasAccess(p, v) { return !!(v && CBZ.cityKeys && CBZ.cityKeys.pedHas && CBZ.cityKeys.pedHas(p, v.id)); }
  function titleOf(p) {
    const j = String((p && p.job) || "").toLowerCase();
    if (/manager/.test(j)) return "the manager";
    if (/guard/.test(j)) return "the guard";
    return p && p.name ? p.name.split(" ")[0] : "him";
  }
  // the walk from his post to the strongroom door: to the hall side of the
  // counter's staff gap (bank.js cuts it in line with the vault door), then
  // through it to the door's face
  function vaultWay(p, v) {
    // a bank with rooms (city/bank.js CBZ.bankPlan) knows its own way: through
    // the staff door, along the aisle behind the tellers, round to the cash
    // room's door
    if (typeof v.route === "function") {
      try { const r = v.route(p.pos.x, p.pos.z); if (r && r.length) return r; } catch (e) {}
    }
    const ix = v.inx, iz = v.inz, tx = -iz, tz = ix;
    const door = { x: v.x - ix * 0.8, z: v.z - iz * 0.8 };
    const way = [];
    // how far out from the partition he is, and how far along it
    const depth = (p.pos.x - v.x) * -ix + (p.pos.z - v.z) * -iz;
    const lat = (p.pos.x - v.x) * tx + (p.pos.z - v.z) * tz;
    if (depth > 2.3) {
      // the hall side of the counter: round to the staff gap in line with the door
      way.push({ x: v.x - ix * 2.9, z: v.z - iz * 2.9 });
    } else if (Math.abs(lat) > 1.2) {
      // behind the counter: along the partition, behind the teller line
      way.push({ x: p.pos.x + ix * (depth - 0.45), z: p.pos.z + iz * (depth - 0.45) });
      way.push({ x: v.x - ix * 0.45 + tx * Math.sign(lat) * 0.9, z: v.z - iz * 0.45 + tz * Math.sign(lat) * 0.9 });
    }
    way.push(door);
    return way;
  }
  function demandVault(p) {
    const v = vaultOf(p);
    if (!v || v.open) return false;
    const k = K(p);
    k.fear = Math.min(1.6, k.fear + 0.3);
    if (!hasAccess(p, v)) {
      // HE CANNOT, AND SAYS WHO CAN — and points at him, a real person you
      // can go and put the gun on
      const keeper = CBZ.cityKeys && CBZ.cityKeys.holderOf ? CBZ.cityKeys.holderOf(v.id) : null;
      if (keeper && keeper !== p && !keeper.dead) {
        say(p, "I can't open it! Only " + titleOf(keeper) + " has the key!", 2.8);
        p._pointAt = keeper; p.posePoint = 2.2;
      } else {
        say(p, pick(["I don't have a key! I just work the window!", "I can't, I swear, I don't have access!"], p), 2.6);
      }
      return true;
    }
    if (k.mode === "escort" || k.mode === "open") return true;
    k.demand = true; k.vault = v;
    if (k.fear < 1) {
      k.stallT = 0;
      say(p, pick(["Please, I can't, they'll know it was me...", "It's on a timer, I can't just...", "I've got kids. Please."], p), 2.6);
    }
    return true;
  }
  /* ---- THE STORE'S SAFE (city/bank.js CBZ.cityStoreSafeSite) -------------
     Owner (2026-12-03): "getting them to open safe is another step". The
     register is the first ask (city/racket.js "Rob"); the safe behind the
     counter is the second. The keeper knows the combination, but he does not
     open it because you asked once: he stalls until he is scared enough
     (fear builds under the muzzle; "Threaten" adds to it; a round fired
     near him adds the most), and a man with nerve takes longer. Then he
     walks to it with his hands up and works the dial while you keep the gun
     on him; look away and he hits the button and runs. A charge needs no
     keeper at all (city/bank.js: the safe's breach target). */
  function safeOfKeeper(p) {
    const lot = p && p.vendor, sf = lot && lot._realSafe;
    return sf && sf.keeper && sf.keeper() === p ? sf : null;
  }
  function safeNeed(p) { const nerve = p.nerve != null ? p.nerve : 0.5; return 0.85 + nerve * 0.55; }
  function demandSafe(p) {
    const sf = safeOfKeeper(p);
    if (!sf || sf.open) return false;
    const k = K(p);
    if (k.mode === "escort" || k.mode === "open") return true;
    if (p.armed && p.poseAimBack) { say(p, pick(["The safe? Come and get it.", "You want what's in the back? Over my body."], p), 2.4); return true; }
    k.fear = Math.min(1.6, k.fear + 0.12);
    k.demand = true; k.vault = null; k.safe = sf; k.stallT = 0;
    if (k.fear < safeNeed(p)) say(p, pick(["There's nothing in it! It all goes to the bank!", "I don't have the combination, the owner does!", "It's on a time lock, man, I can't!"], p), 2.6);
    return true;
  }
  // THREATEN: words. They count for less than a gun going off.
  function threatenKeeper(p) {
    const k = K(p), Pl = P();
    if (!Pl || p.dead) return false;
    // his own gun up against yours: words do not win a stand-off. He backs
    // down, laughs at you, or ends it.
    if (p.armed && p.poseAimBack) {
      const nerve = p.nerve != null ? p.nerve : 0.5;
      const close = d2(p, Pl.pos.x, Pl.pos.z) < 4.5 * 4.5;
      const roll = ((p.slice || 0) * 0.173 + now() * 0.53) % 1;
      const yieldOdds = 0.3 + (crewCovered(p) ? 0.3 : 0) + (close ? 0.12 : 0) - nerve * 0.3;
      if (roll < yieldOdds) { k.yields = true; k.standoff = Math.max(k.standoff, 1.31); return true; }
      if (roll > 0.72 - nerve * 0.15) { say(p, pick(["Talk to this.", "Wrong store to run your mouth in."], p), 2); fight(p, k); return true; }
      say(p, pick(["You're gonna talk me to death? My gun's pointed at you too.", "Cute. Still my store.", "Big words. Smaller gun."], p), 2.6);
      return true;
    }
    k.fear = Math.min(1.6, k.fear + 0.35);
    p.fear = Math.min(10, (p.fear || 0) + 2);
    if (!p.surrender && CBZ.citySurrender && playerArmed()) CBZ.citySurrender(p, { hold: 4, pause: 0.6, fear: 8, toward: PA(), panic: false });
    say(p, k.fear >= 1.2
      ? pick(["Okay! OKAY! Whatever you want!", "Please! I'll do it, I'll do it!"], p)
      : pick(["Easy... easy, man. I hear you.", "Alright, alright. Nobody needs to get hurt.", "I've got kids, man. Please."], p), 2.4);
    return true;
  }
  // A ROUND FIRED NEAR HIM (yours: law.js CBZ.cityGunshot, the player's one
  // noise door) scares a held keeper more than anything you can say
  const SHOT = { x: 0, z: 0, t: -99 };
  function shotNear(p, k) {
    if (SHOT.t <= (k.shotSeen || -99)) return;
    if (now() - SHOT.t > 1.2) return;
    if (d2(p, SHOT.x, SHOT.z) > 16 * 16) return;
    k.shotSeen = SHOT.t;
    if (p.armed && p.poseAimBack) {
      // a shot near an armed man in a stand-off: he takes it as the first one
      const nerve = p.nerve != null ? p.nerve : 0.5;
      if (((p.slice || 0) * 0.37 + now() * 0.71) % 1 < 0.35 + nerve * 0.4) { fight(p, k); return; }
      k.yields = true; k.standoff = Math.max(k.standoff, 1.31);
      return;
    }
    k.fear = Math.min(1.6, k.fear + 0.6);
    p.fear = Math.min(10, (p.fear || 0) + 4);
    if (once(k, "shot", 3)) say(p, pick(["DON'T SHOOT! Okay! OKAY!", "Jesus! Alright! Alright!", "Stop! I'll do it!"], p), 2.2);
  }

  function beginEscort(p, k) {
    const v = k.safe || k.vault;
    if (!v || v.open) { k.demand = false; k.safe = null; return; }
    k.mode = "escort"; k.awayT = 0; k.best = 1e9; k.stuckT = 0;
    k.way = k.safe ? [{ x: v.fx, z: v.fz }] : vaultWay(p, v);
    free(p);
    say(p, k.safe ? pick(["Okay! Okay. The safe. Don't shoot.", "Alright... it's back here. Easy."], p)
      : pick(["Okay! Okay. I'll open it. Don't shoot.", "Alright, alright, it's this way."], p), 2.6);
  }
  // walking to the door with his hands up, then working the lock
  function escortThink(p, k, dt) {
    const v = k.safe || k.vault, Pl = P();
    if (!v || v.open || !Pl) { endEscort(p, k); return; }
    const watched = covered(p) || (now() - k.lastCovered < 0.5);
    if (watched) k.awayT = 0; else k.awayT += dt;
    // you let him go: he stops, hits the button and runs for it
    if (k.awayT > 4.0 || !playerArmed()) {
      k.demand = false;
      alarm(p, k);
      bolt(p, k, k.safe ? "Help! Robbery! Somebody call it in!" : "Help! He's robbing the bank!");
      return;
    }
    if (k.mode === "escort") {
      const w = k.way && k.way[0];
      if (!w) { k.mode = "open"; k.openT = 0; return; }
      const dd = Math.sqrt(d2(p, w.x, w.z));
      if (dd < (k.way.length > 1 ? 0.22 : 0.5)) { k.way.shift(); k.best = 1e9; k.stuckT = 0; return; }
      // a body in the way (a teller at his window): give it a moment, then
      // take the next leg rather than walking into him forever
      if (dd < (k.best || 1e9) - 0.05) { k.best = dd; k.stuckT = 0; } else k.stuckT = (k.stuckT || 0) + dt;
      if (k.stuckT > 1.8 && k.way.length > 1) { k.way.shift(); k.best = 1e9; k.stuckT = 0; return; }
      // at arm's length from the door and held there (a body on the floor in
      // front of it): that is close enough to reach the wheel
      if (k.stuckT > 1.2 && k.way.length === 1 && d2(p, v.x, v.z) < 1.7 * 1.7) { k.way.shift(); return; }
      // a colleague standing frozen in the strip behind the windows (the room
      // is being held): he reaches the wheel past him, from as far as the
      // door can be worked at all (city/bank.js: 2.6 m)
      if (k.stuckT > 2.5 && k.way.length === 1 && d2(p, v.x, v.z) < 2.5 * 2.5) { k.way.shift(); return; }
      p.surrender = true; p.state = "surrender"; p.poseHandsUp = true;
      // (busy at your order: the gunpoint sweep keeps him covered but does not
      // freeze him where he stands, which held him at his post for as long as
      // you kept the gun on him: the walk only ever happened when you looked away)
      p._keepThrough = true; p._keepBusy = true; p.pause = 0;
      p.moveOrder = { x: w.x, z: w.z, speed: (p.baseSpeed || 1.3) * 0.85, stop: 0.3, t: CBZ.now || 0 };
      return;
    }
    // AT THE DOOR: his own hands on the dial and the wheel, his back to you
    // (city/boltwork.js; his own brain is quiet while he does it)
    if (!k.tried) {
      k.tried = true; p.moveOrder = null; p._keepBusy = true;
      p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false; p.state = "idle"; p.poseCower = 0;
      if (p.char) p.char.handsUp = false;
      const sf = k.safe, BW = CBZ.boltwork;
      say(p, sf ? "Left... right... it sticks. Hold on." : "Code... and the wheel. It takes a second.", 2.2);
      const let_go = function (J) {                       // you stopped watching him: he stops
        if (onHim(p)) k.lastCovered = now();
        return now() - k.lastCovered > 4 || !playerArmed() ? "left" : null;
      };
      const done = function (cut) {
        if (p.dead || p.ko > 0) return;
        if (v.open) { opened(p, k, sf, v); return; }
        k.tried = false;
        if (cut === "left") { k.demand = false; alarm(p, k); bolt(p, k, sf ? "Help! Robbery! Somebody call it in!" : "Help! He's robbing the bank!"); }
      };
      if (sf ? CBZ.citySafeWork && BW && BW.safe && workable(p) && CBZ.citySafeWork(p, sf, "insider", done, let_go)
             : BW && BW.vault && workable(p) && BW.vault(p, v, { how: "dial", open: function () { if (CBZ.cityVaultOpenBy) CBZ.cityVaultOpenBy(v, p); }, done: done, broken: let_go })) return;
    }
    if (CBZ.verbs && CBZ.verbs.workOf && CBZ.verbs.workOf(p)) return;
    p.moveOrder = null;
    p._keepBusy = true;
    p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false; p.state = "idle";
    if (p.char) p.char.handsUp = false;
    if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, v.x, v.z, 0.5);
    k.openT += dt;
    // (nobody to see him do it: the time it takes)
    if (k.openT < (k.safe ? 3.2 : 4.0)) return;
    if (k.safe ? CBZ.citySafeOpen && CBZ.citySafeOpen(k.safe, "insider") : CBZ.cityVaultOpenBy && CBZ.cityVaultOpenBy(v, p)) opened(p, k, k.safe, v);
    else endEscort(p, k);
  }
  // a gun on him (the sweep that says so does not look at a man at a job)
  function onHim(p) {
    if (crewCovered(p)) return true;
    const Pl = P(); if (!playerArmed()) return false;
    const dx = p.pos.x - Pl.pos.x, dz = p.pos.z - Pl.pos.z, d = Math.hypot(dx, dz), y = CBZ.cam ? CBZ.cam.yaw : 0;
    return d < 1.8 || d < 14 && (-dx * Math.sin(y) - dz * Math.cos(y)) / d > 0.35;
  }
  function workable(p) { return !!(p.char && p.char.parts); }
  /* He did it; now he wants to be anywhere else: a step aside, away from you,
     with his hands up. Clear of a vault's leaf, which hangs open on one side. */
  function opened(p, k, sf, v) {
    const Pl = P();
    endEscort(p, k);
    p.surrender = true; p.surrenderT = 3; p.state = "surrender"; p.poseHandsUp = true;
    say(p, sf ? "It's open. That's all of it. Take it." : "It's open. Take it. Just take it.", 2.4);
    k.mode = "aside"; k.asideT = 0;
    if (sf) {
      const nx = sf.fx - sf.x, nz = sf.fz - sf.z, nl = Math.hypot(nx, nz) || 1, tx = -nz / nl, tz = nx / nl;
      const sd = (Pl.pos.x - sf.fx) * tx + (Pl.pos.z - sf.fz) * tz >= 0 ? -1 : 1;
      k.aside = { x: sf.fx + tx * sd * 0.9, z: sf.fz + tz * sd * 0.9 };
    } else {
      const far = (v.dw || 2.2) / 2 + 0.75, e = v.group && v.group.matrixWorld.elements, s = v.hingeSign || 1;
      const ux = e ? e[0] * s : -v.inz, uz = e ? e[2] * s : v.inx;
      k.aside = { x: v.x - v.inx * 0.55 + ux * far, z: v.z - v.inz * 0.55 + uz * far };
    }
  }
  // stepping clear of the vault's doorway, hands still up
  function asideThink(p, k, dt) {
    const a = k.aside;
    k.asideT = (k.asideT || 0) + dt;
    if (a && k.asideWay && k.asideWay.length && d2(p, a.x, a.z) < 0.4 * 0.4) { k.aside = k.asideWay.shift(); return; }
    if (!a || k.asideT > (k.asideMax || 5) || d2(p, a.x, a.z) < 0.35 * 0.35) {
      // (walked somewhere at gunpoint: he stands there with his hands up a while)
      if (a && k.asideMax) {
        p.surrender = true; p.surrenderT = 10; p.state = "surrender"; p.poseHandsUp = true;
        const done = k.asideDone; k.asideDone = null;
        if (done && d2(p, a.x, a.z) < 1.2 * 1.2) { try { done(p); } catch (e) {} }
      }
      k.mode = "loose"; k.aside = null; k.asideMax = 0; p._keepThrough = false; p._keepBusy = false; p.moveOrder = null;
      return;
    }
    p.surrender = true; p.surrenderT = Math.max(p.surrenderT || 0, 1.5); p.state = "surrender"; p.poseHandsUp = true;
    p._keepThrough = true; p._keepBusy = true; p.pause = 0;
    p.moveOrder = { x: a.x, z: a.z, speed: (p.baseSpeed || 1.3) * 0.9, stop: 0.3, t: CBZ.now || 0 };
  }
  function endEscort(p, k) {
    k.mode = "loose"; k.demand = false; k.way = null; k.openT = 0; k.safe = null; k.tried = false;
    p._keepBusy = false; p._keepThrough = false; p.moveOrder = null;
  }

  /* ---- THE DRAWER: a teller empties his own window ------------------------ */
  function drawerOf(p) {
    if (!CBZ.cityBankDrawerAt || !p || p._venueStaff !== "bank") return null;
    return CBZ.cityBankDrawerAt(p.pos.x, p.pos.z, 1.6, null);
  }
  function emptyDrawer(p, dr) {
    dr = dr || drawerOf(p);
    const TL = CBZ.cityTill, R = CBZ.cityRegisters, rec = dr && R && R.forBankDrawer ? R.forBankDrawer(dr) : null;
    if (!dr || !TL || p._keepBusy) return false;
    if (!(TL.holds(dr, {}).amount > 0)) { say(p, "They counted it out. It's empty, I swear!", 2.4); return false; }
    const k = K(p);
    k.fear = Math.min(1.6, k.fear + 0.3);
    say(p, pick(["Here! Here, I'm getting it!", "Okay, okay, take it!"], p), 2.2);
    if (CBZ.cityBankDrawerAlarm) CBZ.cityBankDrawerAlarm(dr);
    return handOver(p, rec);
  }
  /* WHOEVER'S TILL IT IS, EMPTYING IT FOR YOU: on the counter, by his own
     hands (city/tillwork.js), for as long as a gun is on him. Out of anybody's
     sight, or with no body to do it, it is only the arithmetic.
     o: max dollars, done(dollars, cut) */
  function handOver(p, rec, o) {
    o = o || {};
    if (!p || !rec || !(rec.left() > 0)) return false;
    if (rec.job) return true;                               // (hands are in it already)
    const k = K(p), W = CBZ.tillWork, Pl = P();
    let seen = now();
    const J = W && W.hand && workable(p) && d2(p, rec.x, rec.z) < 36 && d2(p, Pl.pos.x, Pl.pos.z) < 60 * 60 ? W.hand(p, rec, {
      fear: k.fear, max: o.max,
      broken: function () {
        const t = now(), away = d2(p, Pl.pos.x, Pl.pos.z);
        if (p.rage || (p.hp || 0) < k.hp - 0.5) return "hurt";
        if (onHim(p) || away < 9 && playerArmed()) { seen = t; k.fear = Math.min(1.6, k.fear + 0.004); return false; }
        return t - seen > 1.8 ? "gun" : false;
      },
      done: function (n, cut) {
        k.lastCovered = seen; k.held = true; k.alarmRolled = false; p._keepBusy = false;
        if (!p.dead && !(p.ko > 0) && !p.rage) {
          p.surrender = true; p.surrenderT = 2.4; p.state = "surrender"; p.poseHandsUp = true;
          if (!cut) say(p, rec.left() > 0 ? "That's what I've got. That's it!" : pick(["That's all of it. Take it, please.", "It's empty. That's everything!"], p), 2.4);
        }
        if (o.done) o.done(n, cut);
      },
    }) : null;
    if (J) { p._keepBusy = true; k.hp = p.hp || k.hp; return true; }
    const n = rec.take(Math.min(rec.left(), o.max > 0 ? o.max : 1e9), 1) | 0;
    if (CBZ.cityRegisters) CBZ.cityRegisters.pop(rec);
    if (n > 0) { if (rec.lot && CBZ.cityTakeToHands) CBZ.cityTakeToHands(rec.lot, n); else if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); }
    if (o.done) o.done(n, null);
    return true;
  }
  // a drawer emptied in the same room: the man who is paid for that goes for you
  function heard(p) { const k = K(p); if (k.mode === "post" || k.mode === "loose") fight(p, k); }

  function handsDown(p) {
    p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false; if (p.state === "surrender") p.state = "idle";
    if (p.char) { p.char.surrender = false; p.char.handsUp = false; }
  }
  /* ROBBED BY SOMEBODY ELSE (city/chase.js). His hands stay up while the man is in the shop. Then he shouts after
     him, and then he is on the telephone; the shop is shut for as long as that takes (city/customers.js). */
  function robbed(p, k, t, cov) {
    const r = k.rob, w = r.who, in_ = w && !w.dead && !(w.ko > 0) && w._thief && d2(p, w.pos.x, w.pos.z) < 81 && (r.out ? false : true);
    if (cov) { k.rob = null; if (p.reportState === "phone") p.reportState = null; return; }                 // (and now you)
    if (r.ph === 0) {
      if (in_ && t - r.t < 20) { p.surrender = true; p.surrenderT = Math.max(p.surrenderT || 0, 0.6); return; }
      r.out = true; if (t - r.t < 1.2) return;
      handsDown(p); r.ph = 1; r.t = t; p.fear = Math.max(p.fear || 0, 4);
      say(p, pick(["He robbed me! Stop him!", "Stop that man! Somebody stop him!", "That's my money! Hey!"], p), 2.6);
    } else if (r.ph === 1 && t - r.t > 2) { r.ph = 2; r.t = t; if (!p.armed) p.reportState = "phone"; if (CBZ.cityPoliceCall && CBZ.cityThief) { const lot = p.vendor, w = CBZ.cityErrand && lot ? CBZ.cityErrand.wayIn(lot) : null; try { CBZ.cityPoliceCall({ x: w ? w.out.x : p.pos.x, z: w ? w.out.z : p.pos.z, ped: r.who, lot: lot, last: function () { return CBZ.cityThief.last(r.who); } }); } catch (e) {} } say(p, pick(["Police? I've been robbed. Just now.", "Yes, a gun. He had a gun."], p), 3); }
    else if (r.ph === 2 && t - r.t > 8) { if (p.reportState === "phone") p.reportState = null; k.rob = null; p.fear = Math.min(p.fear || 0, 2); }
  }

  /* ---- THE BRAIN ---------------------------------------------------------- */
  // true = this file owns the tick; false = peds.js carries on (the staff-post
  // stand when he is at his post, the ordinary brain when he is free)
  function think(p, dt) {
    if (!p || p.dead || (p.ko || 0) > 0) return false;
    if (CBZ.CONFIG && CBZ.CONFIG.KEEPERS_V1 === false) return false;
    const k = K(p), t = now(), Pl = P();
    if (!Pl) return false;
    const cov = covered(p);
    if (cov) k.lastCovered = t;
    if (p.posePoint > 0) { p.posePoint -= dt; if (p.posePoint <= 0) p._pointAt = null; }

    // walking to the vault / working its lock
    if (k.mode === "escort" || k.mode === "open") { escortThink(p, k, dt); return true; }
    if (k.mode === "aside") { asideThink(p, k, dt); return true; }

    // HURT. Who did it is the man in the room with a gun (a stray from
    // outside is still a reason to get down or get out).
    const hurt = (p.hp || 0) < k.hp - 0.5;
    k.hp = p.hp || k.hp;
    if (p._keepFree) {
      // LOOSE: the ordinary brain has him (fleeing, fighting). Calm again,
      // with the trouble gone, he goes back to work.
      // THE TROUBLE IS OVER when no gun is on the room and nothing is going
      // off near him: then his fear runs down and he stops running (the flee
      // brain alone never let go of a man trapped in his own banking hall:
      // he ran laps of it at fear 10 for as long as you watched)
      // (a man who fought you lets it go once you are out of his shop)
      const pd2 = d2(p, Pl.pos.x, Pl.pos.z);
      const threat = (playerArmed() && pd2 < 16 * 16) || (!!p.rage && p.rage === PA() && pd2 < 20 * 20);
      const quietPanic = CBZ.cityPanicAt ? CBZ.cityPanicAt(p.pos.x, p.pos.z) : 0;
      if (!threat && quietPanic < 0.25 && !p.restraint && !hurt && !(p.rage && p.rage !== PA())) k.quiet = (k.quiet || 0) + dt;
      else k.quiet = 0;
      // (a fight whose man is gone is over too: his anger was let go elsewhere and he stood in "fight" for good, the shop shut)
      if (k.quiet > 6 && (p.rage || p.state === "fight")) { p.rage = null; p.mem = null; if (p.state === "fight") p.state = "idle"; }
      if (k.quiet > 6) {
        p.fear = Math.max(0, (p.fear || 0) - dt * 1.2);
        if ((p.fear || 0) <= 3) {
          if (p.state === "flee") { p.state = "idle"; p.path = null; }
          if (p.surrender) { p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false; if (p.state === "surrender") p.state = "idle"; }
        }
      }
      const busy = p.rage || p.state === "flee" || p.state === "fight" || p.surrender || (p.fear || 0) > 3 || p.restraint;
      const post = postOf(p);
      if (busy || !post || k.alarmed && t - (p._keepAlarmAt || 0) < 40) { k.calmT = 0; return false; }
      k.calmT += dt;
      if (k.calmT < 12) return false;
      if (d2(p, post.x, post.z) < 0.6 * 0.6) {
        p._keepFree = false; p.moveOrder = null; p.state = "idle"; k.mode = "post"; k.held = false; k.fear = 0;
        if (k.gunDown) { k.gunDown = false; p.armed = true; }
        if (CBZ.cityPedFaceYaw && post.face != null) CBZ.cityPedFaceYaw(p, post.face, 1.5);
        return true;
      }
      p.moveOrder = { x: post.x, z: post.z, speed: p.baseSpeed || 1.3, stop: 0.3, t: CBZ.now || 0 };
      p.state = "walk";
      return true;
    }

    // ---- AT HIS POST ----
    if (k.rob) robbed(p, k, t, cov);
    /* NOBODY HOLDS HIM UP ANY MORE: his hands come down. A walker's do in the half of think() (peds.js) that a man
       at a counter never gets to, and the gunpoint sweep lets down only those YOUR gun put up: whoever another man
       robbed stood there with his hands in the air until you had left the quarter, and served nobody. */
    if (!cov && !k.rob && p.surrender && !(p.surrenderT > 0) && !p._covered) handsDown(p);
    shotNear(p, k);
    // somebody already set him on you (city/shopfloor.js defend, a drawer
    // emptied in front of the vault guard)
    // (whoever he was set on: this used to rewrite ANY rage to the player, so
    // a gang HQ guard squaring up to a rival woke the building against you)
    if (p.rage && p.armed) { fight(p, k, p.rage); return false; }
    if (hurt) {
      if (p.armed) { fight(p, k, p.lastAttacker || p.mem); return false; }
      bolt(p, k, pick(["Don't shoot! Don't shoot!", "Help! Somebody help!"], p));
      return false;
    }
    // a customer turning over a gun off this man's own wall is not holding
    // him up: he watches it, he does not put his hands up for it
    p._keepCalm = !!(p.vendor && CBZ.shopFloor && CBZ.shopFloor.handedBy && CBZ.shopFloor.handedBy(p));
    if (cov && p._keepCalm) {
      p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false; p.poseAimBack = false;
      if (p.state === "surrender") p.state = "idle";
      k.standoff = 0;
      return false;
    }
    if (cov) {
      k.held = true; k.heldAt = t; k.alarmRolled = false;
      if (p.armed && p.poseAimBack) {
        // THE STAND-OFF ENDS: he backs down, or he fires. He levelled his own
        // the moment yours came up; a second later he has measured you. Close
        // in over his own counter, or with your men's guns on him too, he
        // lays it down and his hands come up (and then he is a man held up
        // like any other: the back room's key, the safe, the till). Otherwise
        // hold yours on him and he fires. (He always fired: an armed keeper
        // could not be held up at all.)
        k.standoff += dt;
        if (k.standoff > 0.6 && once(k, "standoff", 10)) say(p, pick(["Put it down. Now.", "You don't want to do this here."], p));
        if (k.standoff > 1.3 && k.yields == null) {
          const nerve = p.nerve != null ? p.nerve : 0.5;
          const close = d2(p, Pl.pos.x, Pl.pos.z) < 4.5 * 4.5;
          const odds = 0.5 + (crewCovered(p) ? 0.35 : 0) + (close ? 0.15 : 0) - nerve * 0.35;
          const roll = ((p.slice || 0) * 0.291 + t * 0.37) % 1;
          k.yields = roll < odds;
        }
        if (k.yields) {
          p.armed = false; p._holster = false; k.gunDown = true;
          p.poseAimBack = false; p.surrender = true; p.surrenderT = 2; p.poseHandsUp = true; p.state = "surrender";
          k.fear = Math.max(k.fear, 0.6);
          say(p, pick(["Okay! Okay. It's down. It's down.", "Alright! I'm putting it down."], p), 2.4);
          return false;
        }
        if (k.standoff > 2.6) { fight(p, k); return false; }
        return false;
      }
      // fear builds under the muzzle; a demand already made is answered when it is high enough
      k.fear = Math.min(1.6, k.fear + dt * 0.22);
      if (k.demand) {
        k.stallT += dt;
        if (k.fear >= (k.safe ? safeNeed(p) : 1)) { beginEscort(p, k); return true; }
        if (k.stallT > 3 && once(k, "stall", 5)) say(p, pick(["Okay, okay... just give me a second...", "Please... please don't..."], p));
      }
      return false;
    }
    k.standoff = Math.max(0, k.standoff - dt);
    if (k.standoff <= 0) k.yields = null;
    // the gun he laid down goes back under the counter once it is long over
    if (k.gunDown && t - k.lastCovered > 25 && !k.alarmed) { k.gunDown = false; p.armed = true; }
    // HELD UP, AND YOU LOOKED AWAY. A keeper with any nerve hits the button.
    if (k.held && !k.alarmed) {
      const away = t - k.lastCovered;
      if (away > 1.6 && away < 30 && !k.alarmRolled) {
        k.alarmRolled = true;
        const nerve = p.nerve != null ? p.nerve : 0.5;
        const roll = ((p.slice || 0) * 0.137 + t * 0.61) % 1;
        if (roll < 0.35 + nerve * 0.5) alarm(p, k);
      }
    }
    if (t - k.lastCovered > 45) { k.held = false; k.fear = Math.max(0, k.fear - dt * 0.05); }
    // shooting in the room, or he just called it in: he gets down behind his counter
    const panic = CBZ.cityPanicAt ? CBZ.cityPanicAt(p.pos.x, p.pos.z) : 0;
    // (down at one level and up at a lower one: at a single line a dying panic
    // had him ducking and standing by turns)
    k.duck = panic > (k.duck ? 0.12 : 0.35);
    if (k.duck || (k.alarmed && t - (p._keepAlarmAt || 0) < 20)) {
      p.poseCower = Math.max(p.poseCower || 0, 1.2);
      // a hard enough panic with the gunman close and nobody covering him: he runs
      // (not from you, when it is another man who robbed him or you are the one he pays: he ran from his own help, and rang nobody)
      const mine = !!k.rob || !!(p.vendor && CBZ.cityRacketMine && CBZ.cityRacketMine(p.vendor));
      if (!p.armed && !mine && panic > 1.1 && playerArmed() && d2(p, Pl.pos.x, Pl.pos.z) < 14 * 14 && (p.nerve || 0.5) < 0.6) {
        bolt(p, k, "I'm out, I'm out!");
        return false;
      }
    }
    return false;
  }

  CBZ.cityKeeper = {
    robbedBy: function (p, who) { if (p && !p.dead) K(p).rob = { who: who, t: now(), ph: 0 }; },
    think: think,
    demandVault: demandVault, emptyDrawer: emptyDrawer, handOver: handOver, heard: heard, demandSafe: demandSafe, threaten: threatenKeeper,
    // how scared he is (0..1.6): city/racket.js's robbery reads it
    fearOf: function (p) { return p && p._keep ? p._keep.fear : 0; },
    // walk a held-up keeper somewhere with his hands up (city/gunstore.js: the
    // clerk who opened the back room goes in ahead of you, to the safe)
    walkTo: function (p, pts, done) {
      if (!p || p.dead || !pts || !pts.length) return false;
      const k = K(p); free(p); k.asideDone = done || null;
      k.mode = "aside"; k.asideT = 0; k.asideMax = 20; k.asideWay = pts.slice(1); k.aside = pts[0];
      return true;
    },
    state: function (p) { const k = p && p._keep; return k ? { mode: k.mode, fear: +k.fear.toFixed(2), held: k.held, alarmed: k.alarmed, free: !!p._keepFree, demand: k.demand } : null; },
  };

  /* ---- THE GUNPOINT ROWS (city/interactions.js's gunpoint grammar: aim a
     drawn gun at a bank's staff and these replace his street verbs) -------- */
  function wire() {
    const I = CBZ.interactions;
    if (!I || !I.register || wire.done) return !!wire.done;
    wire.done = true;
    I.register("ped:civ", {
      id: "keep-vault", slot: "l", prio: 60, needsGunDrawn: true, bad: true,
      label: "Open the vault",
      canShow: function (p) { const v = vaultOf(p); const k = p && p._keep; return !!(v && !v.open && !p.dead && !(k && (k.mode === "escort" || k.mode === "open"))); },
      onSelect: function (p) { demandVault(p); },
    });
    I.register("ped:civ", {
      id: "keep-drawer", slot: "k", prio: 60, needsGunDrawn: true, bad: true,
      label: "Empty drawer",
      canShow: function (p) {
        if (!p || p.dead || p._venueStaff !== "bank" || !/teller/i.test(p.job || "")) return false;
        const dr = drawerOf(p), TL = CBZ.cityTill;
        return !!(dr && TL && TL.holds && TL.holds(dr, {}).amount > 0);
      },
      onSelect: function (p) { emptyDrawer(p); },
    });
    // THE STORE'S COUNTER at gunpoint (city/racket.js's card: Rob, Extort):
    // Threaten, and the safe behind him
    I.register("ped:vendor:gp", {
      id: "keep-threaten", slot: "j", needsGunDrawn: true, bad: true,
      label: "Threaten",
      sub: function (v) { return v && v.armed && v.poseAimBack ? "his gun is up too" : "scare him into doing what you say"; },
      canShow: function (v) { const k = v && v._keep; return !!(v && !v.dead && v.vendor && !(k && (k.mode === "escort" || k.mode === "open" || k.mode === "aside"))); },
      onSelect: function (v) { threatenKeeper(v); },
    });
    I.register("ped:vendor:gp", {
      id: "keep-safe", slot: "k", needsGunDrawn: true, bad: true,
      label: "Open the safe",
      sub: function (v) {
        const sf = safeOfKeeper(v), TL = CBZ.cityTill;
        const n = sf && TL && TL.holds ? (TL.holds(sf, {}).amount | 0) : 0;
        return n > 0 ? "~$" + n.toLocaleString("en-US") + " behind the counter" : "the safe behind the counter";
      },
      canShow: function (v) { const sf = safeOfKeeper(v); const k = v && v._keep; return !!(sf && !sf.open && !v.dead && !(k && (k.mode === "escort" || k.mode === "open"))); },
      onSelect: function (v) { demandSafe(v); },
    });
    // your shots, heard (law.js's one noise door)
    if (CBZ.cityGunshot && !CBZ.cityGunshot._keepers) {
      const G0 = CBZ.cityGunshot;
      const G1 = function (x, z, shooter) {
        if (shooter && (shooter === PA() || shooter === P() || shooter.isPlayer)) { SHOT.x = x; SHOT.z = z; SHOT.t = now(); }
        return G0.apply(this, arguments);
      };
      G1._keepers = true;
      CBZ.cityGunshot = G1;
    }
    return true;
  }
  if (!wire() && CBZ.onUpdate) CBZ.onUpdate(46.9, function () { if (g && g.mode === "city") wire(); });
})();

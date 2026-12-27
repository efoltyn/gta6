/* ============================================================
   systems/combat.js — the prison player's fists and shank.

   CBZ.punch(actor, {blade}) / CBZ.prisonStab(actor) choose WHAT is thrown
   (the jab-cross-hook rhythm, the shank's deep fourth, stamina) and what it
   COSTS (the law, the loot). HOW it lands is systems/verbs_strike.js: the
   swing is a real rig strike that resolves on the frame your fist reaches
   his jaw, head, ribs or legs. WHAT IT DOES TO HIS BODY is CBZ.vitals
   (systems/vitals.js), the one injury model:

     · FISTS KNOCK MEN OUT, they do not kill them. Every landed blow is
       vitals.blunt: the jaw rocks him, a rocked man goes out on the next good
       one, lies there 12-30 s and comes to groggy. A punch opens no hole.
       The only way fists kill is beating a man who is already out, for a
       long time (kick him on the floor: that swing is below).
     · THE SHANK OPENS PEOPLE. vitals.wound kind "stab": a bleed whose rate
       is where it went in, a man who goes down bleeding when he can take no
       more, and a death only when vitals says so (the neck, the heart, or he
       bled out). The kill still gets its slow-motion beat.
     · A MAN ON THE FLOOR (out, down, or dead) can still be hit: the swing
       at a body at your feet is a kick (or the blade driven down into him).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const maxHpOf = (a) => (a.kind === "guard" || a.kind === "warden" ? 140 : 100);

  /* THE IMPACT GLOW: DELETED. (OWNER: "glow on punch impact is super dumb...
     just like the words on the screen saying Swing...")

     An additive white-to-orange radial sprite, depthTest:false, flashed at the
     midpoint between you and whoever you hit, every landed punch. He is right
     that it is the same object as the caption: a symbol drawn on top of an
     event to announce that the event happened. Knuckles do not emit light.

     What it was sitting on top of, and hiding, is a full physical impact on
     the same frame: both bodies freeze together (hitstop), the camera takes
     the hit, his head goes the way the fist went, a body shot folds him, a
     hard one puts him on a step back to keep his feet (systems/verbs_strike.js).
     Taking the flare off is what lets any of that be seen.
     (The floating health bar over people went the same way: a beaten man
     reads on his body — the reactions, the blood, the fall.) */

  /* ---------- THE HIT REACTION (what a punch does to YOUR body) ----------
     Three timers on CBZ.player, all read by systems/physics.js:
       hitT     — the reaction: movement at 45%, no sprint (0.12-0.45 s)
       hitLock  — the impact beat: you cannot start a swing (0.11 s)
       poiseT   — while > 0 a new hit lands (damage, flash, shake) but does
                  NOT re-arm the reaction. Set from the start of each
                  reaction to outlast it by POISE, so a crowd landing a fist
                  every third of a second gets one reaction per ~0.9 s and
                  you can always move and swing back between them.
     `player.stun` (the hard lock) is untouched and still means what it
     always meant: tased, tackled, grabbed. */
  const HIT_LOCK = 0.11, HIT_POISE = 0.55;
  CBZ.playerHitReact = function (secs, opts) {
    const P = CBZ.player; if (!P || P.dead) return false;
    if ((P.poiseT || 0) > 0) { P.hitT = Math.max(P.hitT || 0, 0.06); return false; }
    const s = Math.max(0.12, Math.min(0.45, +secs || 0.3));
    P.hitT = Math.max(P.hitT || 0, s);
    P.hitLock = Math.max(P.hitLock || 0, HIT_LOCK);
    P.poiseT = s + HIT_POISE;
    P.hitN = (P.hitN || 0) + 1;
    if (CBZ.fpsHitTaken) CBZ.fpsHitTaken(opts);   // the first-person guard flinches
    return true;
  };

  /* The uppercut "launch" integrator (no caller left), the comic POW pop-up
     and the showHP meter no-ops are gone: a landed blow reads through the
     body it lands on (systems/verbs_strike.js + entities/meleeposes.js). */

  let combo = 0, lastPunch = -1e9, stamina = 1;

  const VT = () => CBZ.vitals || null;
  // on the floor: dead, out cold, down bleeding, tased, or mid-fall
  function floored(a) {
    if (!a || !a.group || a.escaped) return false;
    if (a.dead || a.ko > 0) return true;
    const V = VT();
    if (V && V.state) { const s = V.state(a); if (s !== "ok") return true; }
    const ch = a.char;
    return !!(ch && ch.fall && ch.fall.on && ch.fall.phase !== "getup");
  }
  // a man on his feet the swing can meet
  function punchable(actor) {
    return !!(actor && actor.group && !actor.escaped && !floored(actor));
  }
  // who a swing with no named target may land on — the FIST decides which
  function candidates(out) {
    const add = (list) => { if (list) for (let i = 0; i < list.length; i++) if (punchable(list[i])) out.push(list[i]); };
    add(CBZ.guards); add(CBZ.npcs);
    return out;
  }
  /* THE MAN AT YOUR FEET. A swing with nobody standing in front of you and a
     body on the floor right there goes into the body: a kick, or the blade
     driven down. Standing men in front always win the swing. */
  const floorBody = (out) => { const a = floorTarget(); if (a) out.push(a); };
  const bashGlass = () => { const p = CBZ.player.pos, y = cameraFacingYaw(); if (CBZ.cityShatterRay) CBZ.cityShatterRay(p.x, (p.y || 0) + 1.3, p.z, Math.sin(y), 0, Math.cos(y), 1.9, true, { directPlayer: true, back: 0.45 }); };
  function floorTarget() {
    const P = CBZ.player, ch = CBZ.playerChar;
    if (!P || !ch) return null;
    const yaw = CBZ.cam ? cameraFacingYaw() : ch.group.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw);
    let best = null, bs = 1e9, standing = false;
    const scan = (list) => {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a || !a.group || a.escaped) continue;
        const p = a.group.position;
        const dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz);
        if (d > 2.3 || d < 0.05 || Math.abs((p.y || 0) - (P.pos.y || 0)) > 1.2) continue;
        const dot = (dx * fx + dz * fz) / d;
        if (dot < 0.35) continue;
        if (!floored(a)) { if (d < 2.0) standing = true; continue; }
        if (d > 1.9) continue;
        const sc = d - dot * 0.6 + (a.dead ? 0.4 : 0);
        if (sc < bs) { bs = sc; best = a; }
      }
    };
    scan(CBZ.guards); scan(CBZ.npcs);
    return standing ? null : best;
  }
  // centre-to-centre distance to the man you are about to hit (the named one,
  // or the nearest standing man in front of you)
  const _cf = [];
  function closeFoe(actor) {
    const P = CBZ.player;
    if (actor && actor.group) { const p = actor.group.position; return Math.hypot(p.x - P.pos.x, p.z - P.pos.z); }
    _cf.length = 0; candidates(_cf);
    const ch = CBZ.playerChar, yaw = CBZ.cam ? cameraFacingYaw() : (ch ? ch.group.rotation.y : 0);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let best = 99;
    for (let i = 0; i < _cf.length; i++) {
      const p = _cf[i].group.position, dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d < best && d > 0.05 && (dx * fx + dz * fz) / d > 0.5) best = d;
    }
    _cf.length = 0;
    return best;
  }
  const PA = { isPlayer: true, get pos() { return CBZ.player.pos; } };
  function playerActor() { return CBZ.verbs && CBZ.verbs.playerActor ? CBZ.verbs.playerActor() : PA; }

  function cameraFacingYaw() {
    if (!CBZ.cam) return CBZ.playerChar.group.rotation.y;
    return Math.atan2(-Math.sin(CBZ.cam.yaw), -Math.cos(CBZ.cam.yaw));
  }

  // what putting a man down COSTS him and earns you (the fall and the time
  // on the floor are CBZ.vitals': it already dropped him and holds a.ko)
  function downConsequences(actor, guardish) {
    if (actor.dead) return;
    actor.hp = Math.max(actor.hp || 0, guardish ? 55 : 45);
    CBZ.game.kos = (CBZ.game.kos || 0) + 1;
    CBZ.game.koLog[actor.data.name] = true;
    if (!guardish && actor.gang >= 0 && CBZ.noteGangIncident) CBZ.noteGangIncident(actor, "ko", 8, { source: "melee down" });
    if (CBZ.killstreakOnDown) CBZ.killstreakOnDown(actor, "melee");
    // NO AUTO-FRISK. His pockets used to empty into your bag the frame he
    // hit the floor; now they are a verb on him (Search, systems/interact.js),
    // with your hand in them and a screw able to see it.
  }


  /* ============================================================
     THE SHANK (CBZ.CONFIG.PRISON_SHANK — set 0 and every line below falls
     back to the exact body this file shipped with).

     WHAT WAS HERE. One line, `11 + (hasItem("Shiv") ? 9 : 0)`. A shiv was a
     PASSIVE +82% on a bare-knuckle punch that you got for having one in the
     bag. You could not draw it, could not see it, could not drop it, and the
     hole it left was `melee:"blunt"` — a bruise. Half this prison walks around
     carrying one and not one of them has ever held it.

     WHY IT IS A `punch()` PROFILE AND NOT A SECOND FUNCTION. Everything a stab
     needs already lives in this file and is already right: the combo counter,
     the stamina curve, the deferred hit on the animation's drive frame, the
     arc/reach test, the miss, the block, the KO, the execution, the loot on the
     floor. A `stab()` that duplicated that would be a second melee system to
     keep in sync — which is how the city ended up with `weaponFeel()` while
     the prison ended up with a magic number. So the blade is a set of numbers
     `punch()` reads, taken from the weapon row itself (weapons/weapon-data.js
     `id:"shank"`) rather than typed here, and the four places a blade genuinely
     differs from a fist are the four `attack.blade` branches below:

       · it goes in the RIGHT hand, because that is the socket the model hangs
         off, and the animation is `punchKind:"stab"` (entities/character.js) —
         a chambered piston, not a swing;
       · it OPENS people: `melee:"blade"` makes wounds.js draw the slit instead
         of the bruise, and vitals.wound opens a bleed that gore.js bleeds
         (and spurts, if it found an artery). Both of those have been in this engine for
         months with nothing in the prison able to reach them;
       · you cannot forearm-block a point the way you can block a fist, so the
         block roll drops from 0.16 to 0.06;
       · a shank does not knock men down, it puts them down. Less knockback,
         more damage, and the "heavy" beat is the DEEP one (every fourth), not
         a wind-up hook.
     ============================================================ */
  function shankOn() { return !CBZ.CONFIG || CBZ.CONFIG.PRISON_SHANK !== false; }

  // The tuning lives in the weapon row so the stash, the icon, the floor drop
  // and the hit all read one number. Falls back to the authored values if
  // weapon-data has not registered yet (headless gates build in odd orders).
  const BLADE_DEF = { damage: 26, range: 2.12, bleed: 0.55, headMult: 1.9, knock: 0.55 };
  function bladeSpec() {
    const w = CBZ.weaponById && CBZ.weaponById("shank");
    return w || BLADE_DEF;
  }

  // Is the player holding the shank RIGHT NOW — drawn, in hand, on screen?
  // `playerArmed()` is fpsmode's canonical "a weapon is out" and is the same
  // test holsterprops uses to decide whether to build the hand prop, so the
  // thing you stab with is by construction the thing you can see.
  function shankInHand() {
    if (!shankOn()) return false;
    if (!(CBZ.playerArmed && CBZ.playerArmed())) return false;
    const w = CBZ.equippedWeapon && CBZ.equippedWeapon();
    return !!(w && w.melee);
  }
  CBZ.prisonShankInHand = shankInHand;

  // the [3] Fight action, LMB and fpsmode's unarmed click route here. The
  // swing is a real strike (CBZ.verbs.strike); the blow lands on the frame
  // the fist reaches him, or it does not.
  // `opts.blade` runs the shank profile — fpsmode's shoot() sets it when the
  // drawn weapon is a melee row, which is the one place LMB is owned while a
  // weapon is out (the mousedown listener at the bottom of this file
  // deliberately stands down whenever playerArmed() is true).
  const BLADE_W = { kind: "shank", blade: true, mass: 0.2 };
  // what each blow is worth over a jab, before where it lands (a kick has
  // the leg behind it; a knee is the hardest thing you can throw inside)
  const KIND_DMG = { cross: 1.16, hook: 1.25, upper: 1.25, body: 1.1, bodyStraight: 1.05, overhand: 1.4,
    elbow: 1.3, knee: 1.45, headbutt: 1.3, shieldFace: 1.2, shieldEdge: 1.4, shieldSweep: 1.25, shieldCharge: 1.6, shieldDrop: 1.6, kick: 1.25, lowKick: 1.1, roundKick: 1.6 };
  // the strike's name in vitals' vocabulary (how much daze it carries)
  const BLUNT_W = { elbow: "elbow", headbutt: "headbutt", knee: "knee", kick: "kick", roundKick: "kick", lowKick: "kick" };
  function punch(actor, opts) {
    const V = CBZ.verbs;
    if (!V || !V.strike) return { ok: false, msg: "" };
    if (CBZ.player.dead || (CBZ.player.stun || 0) > 0 || (CBZ.player.hitLock || 0) > 0) return { ok: false, msg: "" };
    // a named man on the floor, or nobody standing in front and a body at your feet
    // already on top of him: every press is the next blow on him
    const onHim = CBZ.player._gnpOn && floored(CBZ.player._gnpOn) && !CBZ.player._gnpOn.escaped ? CBZ.player._gnpOn : null;
    const bash = !!(opts && opts.shield);
    const low = bash ? null : onHim || (actor ? (floored(actor) && actor.group && !actor.escaped ? actor : null) : floorTarget());
    if (CBZ.prisonStory && CBZ.prisonStory.custody()) return { ok: false, msg: "" };      // (an officer has him by the arm)
    if (low) return groundBlow(low, !!(opts && opts.blade) && shankOn(), opts && opts.floorKick);
    const hasTarget = punchable(actor);
    if (actor && !hasTarget) return { ok: false, msg: "" };
    // Fists never stop working. Tired means WEAKER, not blocked — the damage
    // scales off stamina below, and the guard visibly drops (ch.winded).
    if (hasTarget && actor.hp == null) actor.hp = maxHpOf(actor);

    /* CUFFED (CBZ.arrest.playerCuffed): the hands are behind your back, so
       what leaves you is a FOOT. One front kick, no combo, no hook, no blade,
       off-balance: it lands softer than a fresh cross, costs more wind, and
       you cannot throw them back to back. */
    const cuffs = !!(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on());
    if (cuffs && CBZ.now - lastPunch < 900) return { ok: false, msg: "" };
    const blade = !cuffs && !bash && !!(opts && opts.blade) && shankOn();
    const spec = blade ? bladeSpec() : null;

    const next = cuffs ? 1 : CBZ.now - lastPunch < 980 ? combo + 1 : 1;
    // WHAT IS THROWN is systems/melee.js's one control grammar when the
    // button came through it (opts.kind: tap / tap+direction / the power
    // release); a bare call keeps the old rhythm. A fist winds up every third
    // beat into a hook; a shank's "heavy" is the DEEP one, every fourth.
    const picked = !cuffs && opts && opts.kind ? opts.kind : null;
    const heavy = picked ? !!opts.heavy : !cuffs && (blade ? next % 4 === 0 : next % 3 === 0);
    // CHEST TO CHEST the heavy beat is the HEADBUTT: there is no room to
    // turn a hook over, so the forehead goes through his nose instead
    const close = !cuffs && !blade && !picked && heavy && closeFoe(hasTarget ? actor : null) < 0.82;
    // cuffed: the forehead for a man chest to chest, the foot further out
    const butt = cuffs && (!!(opts && opts.butt) || closeFoe(hasTarget ? actor : null) < ((CBZ.melee && CBZ.melee.BUTT_D) || 1.0));
    const kind = cuffs ? (butt ? "headbutt" : "kick") : picked ? (blade && (picked === "slash" || picked === "stab") ? picked : blade ? "stab" : picked)
      : blade ? "stab" : (heavy ? (close ? "headbutt" : "hook") : (next % 2 ? "jab" : "cross"));
    // no man named: square up to where you are looking; the swing finds
    // whoever is actually there
    // (he TURNS there over the wind-up, verbs_strike faceYaw: he used to be
    // put 85% of the way round in the frame the button went down)
    const lookYaw = !hasTarget && CBZ.playerChar ? cameraFacingYaw() : null;
    /* THE BAG BUFF, RETIRED. A shiv in your pocket does not make your KNUCKLES
       harder; a shiv in the bag lets you DRAW it (systems/inventory.js hands
       the weapon row over on pickup). Bare fists are an honest 11.
       Flag off → the exact old expression. */
    const baseDmg = blade ? (spec.damage || BLADE_DEF.damage)
      : (shankOn() ? 11 : 11 + (CBZ.econ.hasItem("Shiv") ? 9 : 0));
    const cost = cuffs ? 0.30 : blade ? (heavy ? 0.20 : 0.13) : (heavy ? 0.34 : 0.22);
    const stam = Math.max(0, stamina - cost);
    // gassed punches land soft: 100% fresh down to 35% empty. A blade loses
    // only a third of its bite to a tired arm — steel does the work.
    const fresh = blade ? (0.66 + 0.34 * stam) : (0.35 + 0.65 * stam);
    const attack = {
      heavy, kind, blade, fresh,
      dmg: baseDmg * (blade ? (heavy ? 1.55 : 1) : (heavy ? 1.8 : (KIND_DMG[kind] || 1))) * fresh * (cuffs ? 0.9 : 1),
    };
    // a held point reaches further than a fist: the step in covers the rest
    const maxLunge = blade ? Math.max(0.75, (spec.range || BLADE_DEF.range) + (heavy ? 0.16 : 0) - 0.95) : (picked && opts.lunge ? 0.95 : 0.75);
    const S = V.strike(playerActor(), hasTarget ? actor : null, {
      kind, heavy, arm: blade ? "r" : (picked && opts.arm) || undefined, speed: cuffs ? 0.8 : undefined,
      weapon: blade ? BLADE_W : null,
      candidates: hasTarget ? null : candidates, floor: bash ? floorBody : null, onWorld: bash ? bashGlass : null,
      faceYaw: lookYaw,
      maxLunge,
      onLand: function (res) { landPunch(res, attack); if (butt) hurtSelf(); },
      onBlocked: function (res) { blockedPunch(res, attack); },
      onWhiff: whiffPunch,
    });
    if (!S) return { ok: false, msg: "" };           // the last swing still owns the fists
    combo = next; lastPunch = CBZ.now; stamina = stam;
    CBZ.meleeFocusT = Math.max(CBZ.meleeFocusT || 0, heavy ? 0.85 : 0.62);
    // HE SEES IT COMING. A man you are squaring up to gets his hands up in
    // time for some of them — what was a 16% dice roll on the damage (6% for
    // a point) is now his forearms actually in front of his face: a head shot
    // lands on them, and a hook to the body or a shank low goes under.
    const T = S.aimT;
    if (T && !heavy && CBZ.econ.rng() < (blade ? 0.06 : 0.16)) V.block(T, 0.42, true);   // already up: a cover, never a parry
    // a swing is a swing: systems/capture.js reads it as resisting an order
    CBZ.game._lawSwingT = CBZ.game.elapsed || 0;
    return { ok: true, msg: "" };
  }

  // a headbutt in cuffs: the skull that does it rings too
  function hurtSelf() {
    const P = CBZ.player;
    if (P && typeof P.hp === "number" && P.hp > 6) P.hp -= 4;
    if (CBZ.shake) CBZ.shake(0.35);
  }

  // WHO YOU HIT, AND WHERE, DECIDES WHAT IT COSTS THEM. `attack.dmg` is the
  // swing; res.dmgMul is where it landed (jaw 1.3, head 1, liver 1.25, body
  // 0.8, legs 0.6); systems/bodymass.js turns the two bodies into a ratio
  // (two adult men = 1.0).
  function hurtOf(res, attack, actor) {
    return attack.dmg * res.dmgMul * (CBZ.meleeScale ? CBZ.meleeScale(CBZ.player, actor) : 1);
  }
  function landPunch(res, attack) {
    const actor = res.target;
    if (!punchable(actor)) { res.reaction = "none"; return; }
    if (actor.hp == null) actor.hp = maxHpOf(actor);
    const heavy = attack.heavy;
    const blade = !!attack.blade;
    const guardish = actor.kind === "guard" || actor.kind === "warden";
    const dmg = hurtOf(res, attack, actor);
    const V = VT();
    // YOU BEAT HIM TO THE PUNCH: verbs_strike has already cut his swing
    actor.hitCD = Math.max(actor.hitCD || 0, heavy ? 0.85 : 0.45);
    stamina = Math.min(1, stamina + 0.05);
    CBZ.sfx(blade ? "hit" : "punch");
    theLaw(actor, blade, guardish);
    // his words (the yard's brains answer with his body), and the men who saw it
    if (CBZ.voice) {
      CBZ.voice.react(actor, "hit", { by: CBZ.player, bodyless: true });
      CBZ.voice.witness(actor.group.position.x, actor.group.position.z, "seeHit", { by: CBZ.player, victim: actor, bodyless: true }, 12);
    }
    if (blade) {
      bladeWounds++; stabHits++;
      /* THE POINT GOES IN (verbs_strike opens the slit at res.point). hp is
         only how much more he can take on his feet: when it runs out he goes
         down BLEEDING (vitals' critical), and he dies only of what the blade
         actually hit, or of the blood, or of nobody wrapping it. */
      actor.hp -= dmg;
      const W = V ? V.wound(actor, { kind: "stab", zone: res.zone, point: res.point, by: CBZ.player,
        dirX: res.dir.x, dirZ: res.dir.z, fromX: CBZ.player.pos.x, fromZ: CBZ.player.pos.z, critical: actor.hp <= 0 }) : null;
      if (actor.hp <= 0) actor.hp = 1;
      if (actor.dead || (W && W.outcome === "dead")) { execute(actor, guardish, true, res); return; }
      if (W && W.outcome === "down") { res.reaction = "none"; CBZ.sfx("ko"); downConsequences(actor, guardish); combo = 0; }
      return;
    }
    /* A FIST. His hp is a gauge the yard's brains read (a hurt man backs off),
       never a death: what the blow does to him is vitals.blunt's call. */
    actor.hp = Math.max(1, actor.hp - dmg);
    const scale = CBZ.meleeScale ? CBZ.meleeScale(CBZ.player, actor) : 1;
    // walking into it (res.counter) or never seeing it (res.blind) is what
    // turns an ordinary shot into the one that drops him
    const moment = (res.counter ? 1.35 : 1) * (res.blind ? 1.25 : 1);
    const out = V ? V.blunt(actor, { zone: res.zone || "head", power: res.power, weapon: BLUNT_W[res.kind] || "fist", heavy,
      by: CBZ.player, dirX: res.dir.x, dirZ: res.dir.z, mul: attack.fresh * scale * moment,
      fromX: CBZ.player.pos.x, fromZ: CBZ.player.pos.z }) : "none";
    /* BLOOD IS EARNED (owner: "no fake shit blood on every punch"): whether
       this one split his face is vitals.blunt's call (VT.lacerate), and the
       split bleeds from then on; what flies at the blow is only what was
       already wet on him (gore.js goreBlow, from verbs_strike's landing). */
    if (out === "ko") {
      // OUT COLD: vitals already put him on the floor for 12-30 s
      res.reaction = "none";
      CBZ.doHitstop(0.1);
      CBZ.shake(0.5);
      CBZ.sfx("ko");
      downConsequences(actor, guardish);
      combo = 0;
    } else if (out === "knockdown") {
      res.reaction = "knockdown";
    } else if (out === "stagger") {
      res.stagger = true;
    } else if (out === "dead") {
      execute(actor, guardish, false, res);
    }
  }
  /* THE SWING AT A BODY ON THE FLOOR: a kick, or the blade driven down. It
     resolves on the blow's beat (there is no standing rig to meet). Beating a
     man who is out is how fists kill (vitals: brain damage, and it takes a
     long time); a blade into him opens another bleed; a blade into a corpse
     is another hole and more blood under him. */
  const _gp = { x: 0, y: 0, z: 0 };
  let _gv = null;
  function floorPoint(a) {
    const ch = a.char, THREE = window.THREE;
    const part = ch && (ch.body || (ch.parts && ch.parts.body));
    if (part && part.getWorldPosition && THREE) {
      const v = _gv || (_gv = new THREE.Vector3());
      part.getWorldPosition(v);
      _gp.x = v.x; _gp.y = v.y; _gp.z = v.z;
    } else {
      const p = a.group.position;
      _gp.x = p.x; _gp.y = (p.y || 0) + 0.25; _gp.z = p.z;
    }
    return _gp;
  }
  function groundBlow(actor, blade, floorKick) {
    const V = CBZ.verbs;
    const next = CBZ.now - lastPunch < 980 ? combo + 1 : 1;
    const cost = blade ? 0.16 : floorKick === "stomp" ? 0.32 : 0.26;
    const stam = Math.max(0, stamina - cost);
    const fresh = blade ? (0.66 + 0.34 * stam) : (0.35 + 0.65 * stam);
    // STANDING OVER HIM, the stick pulled back: the boot (V.groundKick: a
    // soccer kick on the tap, the stomp on the power release). Anything
    // else, or once you are on him, is the mount below.
    let S = null;
    if (floorKick && !blade && V.groundKick && !(V.mountOf && V.mountOf(playerActor()))) {
      S = V.groundKick(playerActor(), actor, {
        kind: floorKick, heavy: floorKick === "stomp",
        onLand: function (res) { landOnFloor(actor, false, fresh * (floorKick === "stomp" ? 1.5 : 1.15), res); },
        onWhiff: whiffPunch,
      });
    }
    // a man down is MOUNTED and pounded (verbs_strike V.groundStrike); a body
    // the mount cannot take (no rig) still gets the boot or the blade
    if (!S) S = V.groundStrike ? V.groundStrike(playerActor(), actor, {
      weapon: blade ? BLADE_W : null,
      onLand: function (res) { landOnFloor(actor, blade, fresh, res); },
    }) : null;
    if (!S && !(V.mountOf && V.mountOf(playerActor()))) S = V.strike(playerActor(), actor, {
      kind: blade ? "stab" : "lowKick", heavy: !blade, arm: blade ? "r" : undefined,
      weapon: blade ? BLADE_W : null, maxLunge: 0.45,
      onBeat: function () { landOnFloor(actor, blade, fresh, null); },
    });
    if (!S) return { ok: false, msg: "" };
    combo = next; lastPunch = CBZ.now; stamina = stam;
    CBZ.meleeFocusT = Math.max(CBZ.meleeFocusT || 0, 0.7);
    CBZ.game._lawSwingT = CBZ.game.elapsed || 0;
    return { ok: true, msg: "" };
  }
  function landOnFloor(actor, blade, fresh, res) {
    if (!actor || !actor.group || CBZ.player.dead) return;
    const p = actor.group.position, P = CBZ.player.pos;
    let dx = p.x - P.x, dz = p.z - P.z;
    const d = Math.hypot(dx, dz);
    if (d > 2.1) { CBZ.sfx("whoosh", { volume: .55 }); return; }                // he was dragged off / you stepped away
    dx /= d || 1; dz /= d || 1;
    const V = VT(), pt = floorPoint(actor);
    const guardish = actor.kind === "guard" || actor.kind === "warden";
    const wasDead = !!actor.dead;
    if (!res && CBZ.verbs.hitstop) CBZ.verbs.hitstop(playerActor(), actor, 0.05, true);   // the mount does its own
    if (!res) CBZ.shake(blade ? 0.2 : 0.3);
    CBZ.sfx(blade ? "hit" : "punch");
    if (!wasDead) theLaw(actor, blade, guardish);
    if (blade) {
      stabHits++; bladeWounds++;
      if (CBZ.bodyWound) { try { CBZ.bodyWound(actor, pt, { melee: "blade", cal: 0.7, fromX: P.x, fromZ: P.z }); } catch (e) { /* wounds off */ } }
      // (the mount's own landing throws the blood; the plain boot-or-blade path has no landing of its own)
      if (!res && CBZ.goreBlow) CBZ.goreBlow(actor, playerActor(), pt, { dir: { x: dx, z: dz }, dy: -0.4, force: 0.7, blade: true });
      const W = V ? V.wound(actor, { kind: "stab", point: pt, by: CBZ.player, dirX: dx, dirZ: dz, fromX: P.x, fromZ: P.z, critical: !wasDead }) : null;
      if (!wasDead && (actor.dead || (W && W.outcome === "dead"))) finishFx(actor, guardish, true);
      return;
    }
    if (wasDead) return;                                      // a boot into a corpse moves nothing but the air
    // from the mount: a fist, an elbow or a hammerfist into a head with the
    // floor behind it; a hard one can split him (vitals), and it bleeds there
    const heavyG = !!(res && (res.kind === "gnpElbow" || res.kind === "hammer"));
    const out = V ? V.blunt(actor, { zone: "head", power: (res ? res.power * (res.dmgMul || 1) : 0.7) * fresh,
      weapon: res ? (res.kind === "gnpElbow" ? "elbow" : "fist") : "kick", heavy: res ? heavyG : true, by: CBZ.player,
      dirX: dx, dirZ: dz, fromX: P.x, fromZ: P.z }) : "none";
    if (out === "dead" || actor.dead) finishFx(actor, guardish, false);
  }
  // his forearms took it: a chip through the guard, and you eat the rebound
  function blockedPunch(res, attack) {
    const actor = res.target;
    if (punchable(actor)) {
      if (actor.hp == null) actor.hp = maxHpOf(actor);
      if (!res.shield) actor.hp = Math.max(1, actor.hp - hurtOf(res, attack, actor));
      theLaw(actor, !!attack.blade, actor.kind === "guard" || actor.kind === "warden");
    }
    CBZ.player.hitLock = Math.max(CBZ.player.hitLock || 0, 0.30);
    CBZ.player.hitT = Math.max(CBZ.player.hitT || 0, 0.30);
    stamina = Math.max(0, stamina - 0.12);
    combo = 0;
    CBZ.sfx("hit");
  }
  // he was not there: the fist went through air (or he slipped it)
  function whiffPunch() {
    combo = 0;
    CBZ.player.hitLock = Math.max(CBZ.player.hitLock || 0, 0.10);
    CBZ.sfx("whoosh", { volume: .55 });
  }
  /* THE LAW (systems/prisonlaw.js). Who you hit and who started it decide what
     it is: a screw is ASSAULT, always on file. A man who came for you and gets
     hit back is self-defence. Throwing first where a screw can see it is a
     FIGHT on file; steel in front of a screw is a serious one. */
  function theLaw(actor, blade, guardish) {
    const inPen = CBZ.game.mode === "escape" && CBZ.game.role !== "cop";
    const nowT = CBZ.game.elapsed || 0;
    const selfDefense = !guardish && (((actor.huntPlayer || 0) > 0) || (nowT - (actor._lawHitPlayerT || -1e9)) < 10);
    if (CBZ.game.role === "cop" && CBZ.prisonShiftMen) CBZ.prisonShiftMen.force(actor, blade, selfDefense);     // the officer's own hands, and who saw them
    CBZ.reportCrime(7, { type: "melee", actorRole: CBZ.game.role, selfDefense: selfDefense && !blade });
    if (inPen) {
      if (guardish) {
        if (CBZ.prisonOffense) CBZ.prisonOffense("assault", { seenBy: actor, severity: blade ? 4 : 3 });
      } else {
        if (CBZ.prisonLawNoteBlow) CBZ.prisonLawNoteBlow("player", actor);
        if (blade && CBZ.prisonOffense && CBZ.guardWatching) {
          let w = null;
          try { w = CBZ.guardWatching(CBZ.player.pos.x, CBZ.player.pos.y || 0, CBZ.player.pos.z); } catch (e) { w = null; }
          if (w) CBZ.prisonOffense("fight", { seenBy: w, severity: 3 });
        }
      }
    }
    if (guardish) actor.hunt = 3; else if (CBZ.provokeGang) CBZ.provokeGang(actor, 12);
  }

  // THE BLOW THAT ENDS IT. vitals has already killed him (the blade found
  // the neck or the heart, or a man who was out took one too many); this is
  // the beat: hitstop, a breath of slow motion, the ledger.
  function execute(actor, guardish, blade, res) {
    res.reaction = "dead";                           // prisoncorpse / aiKill own the body now
    finishFx(actor, guardish, blade);
  }
  function finishFx(actor, guardish, blade) {
    if (blade) stabKills++;
    CBZ.meleeFocusT = Math.max(CBZ.meleeFocusT || 0, 1.0);
    CBZ.doHitstop(blade ? 0.11 : 0.14);
    CBZ.doSlowmo(0.5);
    CBZ.shake(blade ? 0.55 : 0.85);
    CBZ.sfx("ko");
    // a death routed around vitals (no vitals loaded): the old choke point
    if (!actor.dead && CBZ.aiKill) CBZ.aiKill(actor, { group: CBZ.playerChar.group }, { noKnock: true, melee: blade ? "blade" : "blunt", cause: blade ? "stabbed" : "beaten to death" });
    if (CBZ.game.koLog && actor.data) CBZ.game.koLog[actor.data.name] = true;
    if (CBZ.killstreakOnDown) CBZ.killstreakOnDown(actor, "melee");
    combo = 0;
  }

  CBZ.onUpdate(58, function (dt) {
    stamina = Math.min(1, stamina + dt * 0.42);
    /* STAMINA GETS A BODY. This value gated every punch and lived and died
       inside this file — nothing read it, nothing drew it, and the bar in
       #survBars is display:none outside survival/gungame. Publishing it as
       `winded` (0 fresh → 1 gassed) lets entities/character.js's fight stance
       drop the guard, slow the weave and start the chest heaving, which is
       what the deleted "Catch your breath." was standing in for. The ramp
       starts at the same 0.45 the punch gate lives under, so the guard is
       already visibly sagging by the time the fists actually refuse. */
    const ch = CBZ.playerChar;
    if (ch) ch.winded = Math.min(1, Math.max(0, 1 - stamina));
  });

  CBZ.punch = punch;
  // THE one entry point for a shank thrust. fpsmode's shoot() calls this the
  // moment the drawn weapon's row says `melee`, instead of reaching for a
  // magazine. Nothing else in the tree needs to know a blade exists.
  CBZ.prisonStab = function (actor) { return punch(actor, { blade: true }); };

  /* ---------- THE COMPLAINT, AS NUMBERS ----------
     The owner's note was "shanks aren't actually a thing that you physically
     have and can stab people with", and every clause of that is countable.
     Read live, at the instant of capture, by tools/visual-presets/prison-shank.mjs.

       carried        — living actors whose rolled loadout holds a Shiv. This
                        does not move: the loot tables were always right, and
                        that is the point. ~half the wing walks around with one.
       heldPhysical   — of those, how many have the blade as a real MESH in a
                        real hand socket. Was structurally 0: no actor in this
                        mode has ever been given `weapon:"Shiv"`.
       drawable       — can the PLAYER draw it? `unlockWeapon("shank")` has to
                        resolve against a weapon row for this to be 1.
       modelIsPistol  — actorweapons' normalizeWeaponId() answers "sidearm" for
                        any name it does not know, so before the NAME_TO_ID rows
                        landed, asking the game for a shiv's model handed back a
                        9 mm. 1 = the blade is literally a gun.
       phantomBuff    — is the shiv still a passive +9 on a bare fist you never
                        draw? 1 = the old body (PRISON_SHANK=0).
       stabHits/stabKills/bledOut/bladeWounds — a stab actually happening. All
                        four are structurally 0 before this pass because there
                        was no stab to count. */
  let stabHits = 0, stabKills = 0, bladeWounds = 0;
  CBZ.prisonShankAudit = function () {
    let carried = 0, carriedRoster = 0, heldPhysical = 0;
    const scan = (list) => {
      for (let i = 0; i < (list || []).length; i++) {
        const a = list[i];
        if (!a) continue;
        const ld = a.loadout || (CBZ.econ && CBZ.econ.rollLoadout ? CBZ.econ.rollLoadout(a) : null);
        const items = (ld && ld.items) || [];
        if (items.indexOf("Shiv") < 0 && items.indexOf("Shank") < 0) continue;
        /* TWO counts, because they answer two different questions.
           `carriedRoster` is what the LOOT TABLES did — every man in the cast
           they put a blade on, alive or not. It is a fact about
           systems/economy.js's rollLoadout and it cannot wobble.
           `carried` is how many of them are still breathing, which drifts with
           whatever has happened in the yard — useful live, useless as the
           headline of an A/B, because two runs of a living prison do not kill
           the same men and the number that is not supposed to move appears to. */
        carriedRoster++;
        if (a.dead) continue;
        carried++;
        const prop = a._weaponProp;
        if (prop && prop.visible && prop.userData && prop.userData.weaponId === "shank") heldPhysical++;
      }
    };
    scan(CBZ.npcs); scan(CBZ.guards);
    const row = CBZ.weaponById && CBZ.weaponById("shank");
    const modelId = CBZ.weaponIdFromName ? CBZ.weaponIdFromName("Shiv") : "sidearm";
    return {
      carried, carriedRoster, heldPhysical,
      // "Can the player draw it" — which needs the weapon row to EXIST and the
      // feature to be on. Reported as `row ? 1 : 0` this read 1 on both sides
      // of the A/B, because reverting the flag cannot un-register a table
      // entry; a metric that cannot move is not evidence of anything.
      drawable: (row && shankOn()) ? 1 : 0,
      modelIsPistol: modelId === "sidearm" ? 1 : 0,
      phantomBuff: shankOn() ? 0 : 1,
      inHandNow: shankInHand() ? 1 : 0,
      stabHits, stabKills, bladeWounds,
      bledOut: CBZ.prisonBledOut ? CBZ.prisonBledOut() : 0,       // entities/ai.js counts the vitals deaths
    };
  };

  // LEFT-CLICK to throw a punch (prison mode). Melee is a direct action now,
  // not a numbered row in the social menu — click to swing, chain for combos.
  // Gated so it never steps on the things that already own the left button:
  //   • survival mode  → grapple.js owns LMB (punch/throw there)
  //   • first-person   → fpsmode owns LMB (shoot / FPS-punch)
  //   • armed          → LMB fires the gun (over-the-shoulder)
  // Requires pointer-lock so the click that re-grabs the cursor doesn't swing.
  //
  // THE BUTTON IS systems/melee.js's ONE GRAMMAR (CBZ.melee.trigger): the
  // press throws (tap = the next in the combination; with the stick held it
  // is the step-in cross, the hook from that side, the push kick, the
  // tackle at a sprint), holding it raises the guard, letting go of a hold
  // throws the power shot. This file is the prison's adapter: what can be
  // hit, and what a landed blow costs. The city has its own (city/combat.js).
  function fightReady() {
    if (CBZ.islandModeOn(CBZ.game.mode) || CBZ.game.mode === "city" || CBZ.game.mode === "gungame") return false;
    if (CBZ.game.state !== "playing" || CBZ.player.dead) return false;
    if (CBZ.fps && CBZ.fps.active) return false;
    if (CBZ.playerArmed && CBZ.playerArmed()) return false;
    // held: the click is a wrench against his grip (verbs.js)
    if (CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld()) return false;
    return true;
  }
  // the man you would tackle: the nearest standing man in front of you
  function frontStanding(maxD) {
    _cf.length = 0; candidates(_cf);
    const P = CBZ.player, ch = CBZ.playerChar, yaw = CBZ.cam ? cameraFacingYaw() : (ch ? ch.group.rotation.y : 0);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let best = null, bd = maxD;
    for (let i = 0; i < _cf.length; i++) {
      const p = _cf[i].group.position, dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d < bd && d > 0.05 && (dx * fx + dz * fz) / d > 0.6) { bd = d; best = _cf[i]; }
    }
    _cf.length = 0;
    return best;
  }
  if (CBZ.melee && CBZ.melee.adapt) {
    CBZ.melee.adapt("*", {
      ready: fightReady,
      context(c) {
        c.dist = closeFoe(null);
        c.down = !!((CBZ.player._gnpOn && floored(CBZ.player._gnpOn)) || (c.dist > 1.9 && floorTarget()));
        c.cuffed = !!(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on());
      },
      strike(spec) {
        if (spec.verb === "tackle") {
          const t = frontStanding(3.4), V = CBZ.verbs;
          if (!t || !V || !V.tackle) return punch(null, { kind: "cross", heavy: true, lunge: 1 }).ok;
          const S = V.tackle(playerActor(), t, {});
          if (S) { stamina = Math.max(0, stamina - 0.3); CBZ.game._lawSwingT = CBZ.game.elapsed || 0; theLaw(t, false, t.kind === "guard" || t.kind === "warden"); }
          return !!S;
        }
        return punch(null, spec.verb === "ground" ? (spec.kind === "stomp" || spec.kind === "soccer" ? { floorKick: spec.kind } : null) : spec).ok;
      },
      guard(on) { CBZ.player._blocking = on ? 1 : 0; if (CBZ.playerChar) CBZ.playerChar.fightStance = !!on; },
      // walked in cuffs: the back of the head into the screw holding you
      // (verbs.js V.headbuttHold), landed as any blow on him: his hp, his
      // vitals, the assault on an officer (theLaw -> prisonOffense)
      landButt(res) {
        const actor = res.target;
        if (!actor || actor.dead) { res.reaction = "none"; return; }
        if (actor.hp == null) actor.hp = maxHpOf(actor);
        stamina = Math.max(0, stamina - 0.3);
        lastPunch = CBZ.now;
        CBZ.game._lawSwingT = CBZ.game.elapsed || 0;
        landPunch(res, { heavy: true, kind: "headbutt", blade: false, fresh: 0.35 + 0.65 * stamina, dmg: 11 * (KIND_DMG.headbutt || 1.3) * 0.9 });
      },
    });
  }
  addEventListener("mousedown", (e) => {
    if (e.button !== 0 || !document.pointerLockElement || !fightReady()) return;
    if (CBZ.melee && CBZ.melee.trigger) CBZ.melee.trigger(true);
    else punch();   // the swing is the feedback; there is no line left to print
  });
  addEventListener("mouseup", (e) => {
    if (e.button !== 0 || !CBZ.melee || !CBZ.melee.trigger || !CBZ.melee.holding()) return;
    if (CBZ.game.mode === "city") return;
    CBZ.melee.trigger(false);
  });
})();

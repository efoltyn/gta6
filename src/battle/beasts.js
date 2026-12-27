"use strict";
/* src/battle/beasts.js — NPC War: THE BEASTS: an animal unit in the battle.
   Split out of games/battle.html (docs/npcwar/ARCHITECTURE.md). Every
   src/battle file shares ONE script scope: top-level names here are visible
   to the other battle files. Anything that needs the loaded engine runs in
   CBZ.npcwar.onBoot(), in file order, once the armoury is in. */

/* ============================================================ THE BEASTS
   An army out of the bestiary. The body is the species' own build() — the
   same low-poly animal the mainland hunts — walked by the shared gait rig
   and fought by creature_combat's one strike driver. NOTHING here is a new
   animal AI: stats come off the species row (hp, spd, danger, bite), the
   lope comes from wildlife_rig's class table, and the bite comes from
   CBZ.creatureFight with this page's ground and damage funnel plugged into
   its seams. */
const BEAST_TUNE = {};
/* THE SPECIES' OWN FILE WINS. src/units/species/<id>.js carries the numbers
   this page fights the animal with (they were derived below, and are baked
   there now so the animal's agent owns them); the formula is the fallback
   for a species with no file. */
function beastTuning(sp) {
  let b = BEAST_TUNE[sp.id];
  if (b) return b;
  const kit = CBZ.unitKit && CBZ.unitKit.get(sp.id);
  const ks = kit && kit.stats;
  if (ks && ks.chase != null) {
    b = BEAST_TUNE[sp.id] = {
      chase: ks.chase, march: ks.march != null ? ks.march : Math.max(2.6, ks.chase * 0.55),
      dmg: ks.dmg != null ? ks.dmg : Math.max(6, (sp.bite || 10) * 1.35),
      rate: ks.rate != null ? ks.rate : 0.95 + (1 - Math.min(1, sp.danger || 0)) * 0.7,
      brave: ks.brave != null ? !!ks.brave : (sp.danger || 0) >= 0.7,
      prey: ks.prey != null ? !!ks.prey : (sp.danger || 0) < 0.15,
    };
    return b;
  }
  const cls = CBZ.wildlifeRig.classify(sp);
  // charge speed off the species' own wander speed and its class's attack
  // multiplier, lifted into the men's speed register (walkers 4.6–8.0) so
  // a wolf runs a man down and an elephant arrives like weather
  const chase = Math.max(4.2, Math.min(8.6, (sp.spd || 2) * (cls.atkM || 2.2) * 1.15));
  b = BEAST_TUNE[sp.id] = {
    chase: chase,
    march: Math.max(2.6, chase * 0.55),
    dmg: Math.max(6, (sp.bite || 10) * 1.35),   // the men's own +45% band rule, scaled for teeth
    // a dangerous animal strikes FASTER, not just harder — measured on the
    // first arena run: at a flat 1.24 s a gorilla ring-fenced by circling
    // brawlers landed ~7% of its potential strikes and thirty of them lost
    // to thirty thugs, which is not what a silverback is
    rate: 0.95 + (1 - Math.min(1, sp.danger || 0)) * 0.7,
    brave: (sp.danger || 0) >= 0.7,             // bears, cats, the gorilla: no rout in them
    prey: (sp.danger || 0) < 0.15,              // deer and rabbits fight nobody
  };
  return b;
}
function makeBeast(teamId, i, spIdIn) {
  const spId = spIdIn || unitIdAt(teamId, i);
  const sp = (CBZ.WILDLIFE_SPECIES || {})[spId];
  if (!sp || !sp.build) return null;
  const T = TEAMS[teamId];
  let group = null;
  // the body: the species file's build if it has one, else the bestiary's
  const kit = CBZ.unitKit ? CBZ.unitKit.get(spId) : null;
  try {
    group = CBZ.unitKit ? CBZ.unitKit.build(spId, { THREE: THREE, mat: CBZ.cmat, rng: lcg, id: spId, seed: i + (teamId === "red" ? 0 : 7919) })
      : sp.build({ THREE: THREE, mat: CBZ.cmat, rng: lcg });
  } catch (e) { console.warn("[war] species build failed:", spId, e); }
  if (!group) return null;
  /* EVERY ANIMAL IS AN INDIVIDUAL, if a neighbour publishes the draw.
     city/wildlife_traits.js gives each body its own multiplier off a position
     hash — most of a shoal near the species norm, the extremes earned, and
     roughly one in a few hundred off the monster tail. Read GUARDED, so this
     page behaves exactly as it always did when that file is not loaded.

     The hash argument is the spawn INDEX rather than the spawn point, and
     deliberately: the point is not known until after the body is measured,
     and (i, team) is just as order-independent, which is the property the
     traits file actually needs. */
  let sizeMul = 1;
  if (CBZ.wildlifeTraits && CBZ.wildlifeTraits.sampleSize) {
    try {
      // + the battle's seed (settings.js): another round, other individuals
      const v = +CBZ.wildlifeTraits.sampleSize(sp, (teamId === "red" ? -1 : 1) * (i + 1) * 3.7 + BATTLE_SEED * 17.31, (i + 1) * 2.3 + BATTLE_SEED * 5.77);
      /* HALF THE WORLD'S SPREAD. The bestiary's draw is for a whole population
         (calves, runts, the one-in-260 monster): 0.62-1.86 in LENGTH, i.e.
         0.24-6.4x in mass. An army is adults of fighting age, and adult
         body length varies ~10-15% (a male Bengal tiger 2.7-3.1 m). Measured
         by tools/npcwar-arena.mjs: one gorilla drew 0.66 and fought as a
         24 kg, 86 hp animal, and a 1 v 1 was decided by the dice of the size
         draw more than by the species. So the battle keeps the direction
         and half the distance from the norm. */
      if (v > 0.05 && v < 4) sizeMul = 1 + (v - 1) * 0.5;
    } catch (e) {}
  }
  const s = (sp.scale || 1) * sizeMul;
  group.scale.setScalar(s);
  // measure the body once: separation radius, aim heights, the collar seat
  const bb = new THREE.Box3().setFromObject(group);
  const H = Math.max(0.5, bb.max.y - bb.min.y);
  /* THE FOOTPRINT AN ANIMAL ACTUALLY OCCUPIES.

     The first pass took 0.3 of the SMALLER of (length, 1.6 x width) and
     capped it at 1.1 m, which asked a 2.2 m dog to keep 0.84 m from the
     next dog and a lion 1.26 m — so a pack closed up and drew straight
     through itself, exactly as reported. A body's separation circle has to
     account for the length as well as the beam, because an animal is long
     and it turns: half the mean of the two spans is the honest radius for a
     circle standing in for a body that can face any way. */
  const spanX = Math.max(0.3, bb.max.x - bb.min.x);     // nose to tail (+X authored)
  const spanZ = Math.max(0.3, bb.max.z - bb.min.z);     // across the shoulders
  const rad = Math.min(3.4, Math.max(0.45, (spanX + spanZ) * 0.28));
  /* ...AND WHERE ITS TEETH ARE, WHICH IS NOT THE SAME NUMBER AND ON A LONG
     ANIMAL IS NOT EVEN CLOSE.

     `rad` is a circle standing in for a body that can face any way, and it is
     CAPPED at 3.4 m because an uncapped one would have a herd of elephants
     spawning a bus apart. creature_combat's tooth-contact gate does not care
     about that circle at all: it asks whether the attacker's own JAW POINT —
     out at the front of the model — landed inside the victim. For a lion
     those two numbers are within a body's breadth of each other and nobody
     ever noticed. For a MEGALODON the nose is ~10 m in front of the centre
     and the cap holds the centre 3.9 m off the mark, so the jaws close eleven
     metres BEYOND the man being bitten: MEASURED, one megalodon against
     twenty men landed 0 bites in 45 s and missed 12. It was not a balance
     problem; the animal was physically unable to reach anything.

     So the nose gets measured too, and both the strike range and the
     stand-off below are stated in terms of it. Man-sized animals answer
     exactly what they always did — the max() only bites when the body is
     genuinely longer than it is wide. */
  const noseR = Math.max(0.2, bb.max.x);
  noteBodyRadius(rad);
  // the coat stays the animal's own: no team block, no collar. Owner
  // (2026-10-26): "I hate the red and blue team shit... remove that." Who
  // an animal fights for is read from what it does, not paint on its back.
  const at = HOST.spawnAt(teamId, i, rad);
  group.position.set(at.x, HOST.groundAt(at.x, at.z), at.z);
  CBZ.scene.add(group);
  const tn = beastTuning(sp);
  const m = {
    id: teamId + i, team: teamId, i: i, beast: true, species: sp, tn: tn, kit: kit,
    group: group, pos: group.position, target: V(),
    heading: teamId === "red" ? 0 : Math.PI, faceH: teamId === "red" ? 0 : Math.PI,
    yaw: 0, speed: 0, state: "wander",           // gait's flee-bound reads .state
    /* SIZE IS LOAD-BEARING, NOT COSMETIC — the traits file's own words. The
       exponent is that file's too (sizeKit: dmg *= k^1.35), used on BOTH the
       bite and the body so a fight between two average individuals of the
       same species is numerically identical and only the MISMATCHES move.
       Exactly 1.0 when no size draw landed, so a page without
       wildlife_traits is byte-for-byte what it always was. */
    hp: bench ? 1e9 : Math.round((sp.hp || 40) * Math.pow(sizeMul, 1.35)),
    maxHp: bench ? 1e9 : Math.round((sp.hp || 40) * Math.pow(sizeMul, 1.35)),
    _sizeMul: sizeMul, _sizeEff: s,
    armed: false, weapon: null, launcher: false, mag: 0, magSize: 0,
    cool: 0, reloadT: 0,
    rad: rad,
    /* REACH IS A DISTANCE BETWEEN CENTRES, so it has to clear whatever the
       separation pass will hold this body away from — the men's melee
       circle (IQ.melee orbits at ~1.8 m; measured as the run where thirty
       gorillas lost to thirty thugs by idling at the edge of their own
       strike gate) AND, now that bodies keep their real footprints, a
       second animal of its own kind. Two lions holding 2.6 m apart with a
       2.47 m reach would have circled each other forever. */
    reach: Math.max(1.2 + s * 1.1, rad * 2 + 0.55, noseR * 0.95),
    noseR: noseR,
    // THE BODY A ROUND GOES THROUGH (src/battle/fire.js): the measured box in
    // the animal's own frame, nose +X, so a bullet finds the heart behind the
    // shoulder and not a circle's centre
    bodyL: spanX, bodyW: spanZ, bodyH: H, bodyX0: bb.min.x, bodyY0: bb.min.y,
    eyeH: Math.max(0.5, H * 0.8), losY: Math.max(0.35, H * 0.55),
    aimY: Math.max(0.3, H * 0.5), headY: Math.max(0.45, H * 0.8),
    tgt: null, losBadT: 0, slot: "hold", thinkAt: simT + lcg() * 0.3, lastThink: simT,
    dead: false, dieT: 0, dieDir: 1, animF: (i % 4),
    lastShotT: -9, sq: Math.floor(i / 10), sqSlot: i % 10,
    kills: 0, shotsF: 0, hitsF: 0, reloads: 0,
  };
  CBZ.faceAnimalHeading(m, m.heading);
  /* THE BODY THAT SWIMS GETS THE RIG THAT SWIMS. buildGait bails on an
     aquatic species by construction (a shark has no leg columns), so before
     the swim rig moved out of the hunting engine into wildlife_rig.js this
     page could put a megalodon on the field and it would slide through the
     sea as one rigid mesh with its jaw welded shut. Same discovery pass, same
     file, same pack — creature_combat's lunge already reaches for CBZ.swimJaw
     and now finds something on the other end of it. */
  if (CBZ.buildSwimRig && !SWIM_OLD) { try { CBZ.buildSwimRig(m); } catch (e) {} }
  // a species file that animates its own body needs no discovered leg rig
  if (!m.swim && CBZ.wildlifeRig && !(kit && kit.animate)) CBZ.wildlifeRig.buildGait(m);
  if (HOST.water) { m.swimD = cruiseDepth(m); m.pos.y = HOST.bodyY(m, at.x, at.z); }
  m.target.set(at.x, 0, at.z);
  (squads[teamId][m.sq] = squads[teamId][m.sq] || []).push(m);
  if (AIR.on && CBZ.ordnance && CBZ.ordnance.addTarget) {
    m.ordTgt = CBZ.ordnance.addTarget({
      pos: m.pos, team: teamId, unit: m,
      onDamage: function (dmg, info) {
        hurtMan(m, dmg, { byTeam: info && info.team, cause: "bomb" });
      },
    });
  }
  return m;
}
/* ONE ANIMAL'S POSE FOR ONE FRAME (frame()'s render pass, LOD-skipped there).
   The species file's own animate if it has one; else the body that swims
   beats its tail and the body with legs walks on the shared discovered rig.
   Then what the other animals are doing to it: CLASH.pose, on the kit's body
   layer (src/units/kit/quadrig.js), the same for every skeleton. */
function animateBeast(m, dt) {
  const L = CBZ.quadRig && CBZ.quadRig.layer, on = L && !m.dead && !m.swim;
  if (on) L.begin(m);
  if (m.kit && m.kit.animate) { try { m.kit.animate(m, dt); } catch (e) {} }
  else if (m.swim) { if (CBZ.animateSwim) { try { CBZ.animateSwim(m, dt); } catch (e) {} } }
  else if (CBZ.wildlifeRig) { try { CBZ.wildlifeRig.animateGait(m, dt); } catch (e) {} }
  if (on) { try { CLASH.bx(m); CLASH.pose(m, dt, L); } catch (e) { if (PROBE) console.warn("[war] clash pose", e); } }
}

/* ============================================================ BODY AGAINST BODY

   Every species file fights on its own: it knows its moves and bills its own
   bites. What none of them can know alone is what TWO bodies do to each other,
   and without it a tiger and a bear stood a metre apart, one on its hind legs
   pawing the air and one looking past it, while the numbers went down. This is
   the one owner of the pair:

     beastKeep(a, b)   how close they stand: the length of the body along the
                       line between them, nose or flank, not a circle
     CLASH.meet        two bodies running into each other share momentum
     CLASH.blow        a landed strike has the striker's weight behind it: the
                       struck body is moved (addKnock), turned, thrown about on
                       its springs, and knocked off its feet if that is what the
                       momentum says
     CLASH.fall        down on its side, legs working, up again chest first
     CLASH.pairs       THE CLINCH: two animals of a size who are at each other
                       take hold. Cats, bears, apes and dogs go up chest to
                       chest; horned and tusked animals lock heads and push. The
                       pair is one body with two motors: the stronger drives the
                       other back, it swings round as it goes, and it ends with
                       one of them shoved off or put down
     CLASH.grips       A CAT ON A BIGGER ANIMAL HANGS ON: claws in the back,
                       teeth in the spine, hauled along by it. Its weight slows
                       the prey and in the end brings it down; a horn or a hoof
                       that lands takes it off again. (The canids' own hold does
                       this for dogs with the jaw: kit/canid.js holdOn)
     CLASH.pose        all of that on the skeleton, and the back laid along the
                       slope the feet stand on

   The species go on striking through a clinch at their own rate, so who wins is
   still decided by their numbers; this decides where the bodies are.         */
const CLASH = {
  pairs: [], grips: [],
  LIE: 1.2,      // rad of a fall that the body itself lies over; the skeleton has the rest, so the killing blow's roll ends on the flank
  audit: { meets: 0, blows: 0, falls: 0, clinches: 0, locks: 0, breaks: 0, throws: 0, grips: 0, pulled: 0, shaken: 0 },
  // how it fights: "cat" "dog" "bear" "ape" (they grapple), "horn" "tusk" (they push), "hoof" (it kicks), else null
  way: function (m) {
    if (m._way !== undefined) return m._way;
    const id = String(m.species && m.species.id || "");
    return m._way = m.swim || (m.species && m.species.aquatic) ? null
      : /lion|tiger|leopard|cheetah|panther|jaguar|cougar|puma|lynx|cat/.test(id) ? "cat"
      : /wolf|dog|coyote|fox|hyena|jackal|dingo|shepherd|hound|malinois|rottweiler|pit|mutt/.test(id) ? "dog"
      : /bear|panda|badger|wolverine/.test(id) ? "bear"
      : /gorilla|chimp|orang|\bape/.test(id) ? "ape"
      : /elephant|mammoth/.test(id) ? "tusk"
      : /rhino|bison|bull|buffalo|cow|ox|moose|elk|caribou|deer|stag|goat|ibex|ram|sheep|bighorn|boar|hog|warthog|pig|hippo/.test(id) ? "horn"
      : /horse|zebra|donkey|mule|giraffe|camel|llama|ostrich|kangaroo/.test(id) ? "hoof" : null;
  },
  GRAPPLE: { cat: 1, dog: 1, bear: 1, ape: 1 }, PUSH: { horn: 1, tusk: 1 },
  /* What a landed blow of its kind puts through the other body, as metres a
     second given to a body of its OWN mass (the striker's effective mass over
     its whole mass x how fast that arrives): a bear's forearm swing is a tenth
     of it at 8 m/s, a dog's bite is a tug, a rhino's hook is its neck and the
     whole forehand behind it. */
  KICK: { cat: 0.75, dog: 0.35, bear: 0.95, ape: 1.0, horn: 1.35, tusk: 1.5, hoof: 0.9 },
  bx: function (m) {
    return m._bx || (m._bx = { v: [0, 0, 0, 0, 0, 0], x: [0, 0, 0, 0, 0, 0],   // springs: pitch roll yaw neckY neckP sag
      rear: 0, rearTo: 0, brace: 0, braceTo: 0, aimW: 0, aimT: 0, ax: 0, ay: 0, az: 0, fall: null, pair: null, grip: null, ride: 0, load: 0, clT: 0, brkT: 0, t: (m.i * 7 % 13), hp: m.hp, sw: [0, 0] });
  },
  busy: function (m) { return !!(m._bx && m._bx.fall); },

  // ---- two bodies meeting at speed: u = a -> b, v the closing speed
  meet: function (a, b, ux, uz, v) {
    if (v < 3.2 || !a.beast || !b.beast || a._metAt > simT) return;
    a._metAt = simT + 2.2;
    const ka = bodyKg(a), kb = bodyKg(b), J = 0.62 * (1 + RESTITUTION) * Math.min(v, 12) * ka * kb / (ka + kb);
    CLASH.audit.meets++;
    CLASH.shake(b, ux, uz, J / kb, 0.5, a); CLASH.shake(a, -ux, -uz, J / ka * 0.6, 0.5, b);
    addKnock(b, ux * J / kb, uz * J / kb, a, { noDown: true, noFling: true });
    addKnock(a, -ux * J / ka * 0.5, -uz * J / ka * 0.5, b, { noDown: true, noFling: true });
    CLASH.topple(b, ux, uz, J / kb, a);
  },
  // ---- a landed strike
  blow: function (m, t, dealt) {
    const dx = t.pos.x - m.pos.x, dz = t.pos.z - m.pos.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    const B = CLASH.bx(m); B.aimT = 0.4;
    if (!t.beast) return;                               // (a man goes down by his own rules: physics.js, melee.js)
    CLASH.audit.blows++;
    const w = CLASH.way(m), km = bodyKg(m), kt = bodyKg(t);
    // a light blow of a fast row (a dog snapping) carries less than a full one
    const full = Math.min(w === "horn" ? 2.6 : 1.25, Math.max(0.35, dealt / Math.max(1, m.tn.dmg)));
    let dv = Math.min(kt > 800 ? 4.6 : 7.5, (CLASH.KICK[w] || 0.5) * full * (0.8 + lcg() * 0.5) * Math.pow(km / kt, 0.85));
    if (m._bx.pair) dv *= 0.45;                         // no room to swing in a clinch
    if (m._bx.grip) dv *= 0.25;                         // it is hanging on him, not standing off and hitting
    const G = t._bx && t._bx.grip;
    if (G && G.t === m && dv > 0.7) { CLASH.audit.shaken++; CLASH.drop(t); }
    // it is rarely struck dead centre: the push goes a little across, and turns it
    const s = lcg() < 0.5 ? -1 : 1, px = ux * 0.94 - uz * 0.34 * s, pz = uz * 0.94 + ux * 0.34 * s;
    CLASH.shake(t, px, pz, dv, w === "horn" || w === "tusk" ? 0.25 : 0.65, m);
    if (dv > 0.12) addKnock(t, px * dv, pz * dv, m, { noDown: true, noFling: dv < 5 });
    if (dv > 0.5) { const turn = Math.min(0.5, dv * 0.16) * s; if (!t._bx.pair) t.heading = (t.heading || 0) + turn; }
    if (!t.dead && !t._tossed && !CLASH.topple(t, px, pz, dv, m)) CLASH.seize(m, t, w, km, kt, ux, uz);
  },
  // ---- hanging on
  seize: function (m, t, w, km, kt, ux, uz) {
    const B = m._bx; if (w !== "cat" || B.grip || B.pair || m.you || kt < km * (t.tn && t.tn.prey ? 1.15 : 2.1) || kt > km * 30 || B.clT > simT || t.swim) return;
    const h = t.heading || 0, c = Math.cos(h), s = Math.sin(h), lx = -(ux * c + uz * s), lz = -(-ux * s + uz * c);     // where it stands, in his frame
    if (lx > 0.75 || lcg() < 0.25) return;              // not from under his horns
    const side = lz >= 0 ? 1 : -1, rump = lx < -0.8, L = -(t.bodyX0 || -1);
    const G = B.grip = { m: m, t: t, age: 0, dur: 1.8 + lcg() * 3.2, side: side, rump: rump, tk: 0,
      lx: rump ? -L * 0.78 - m.rad * 0.55 : Math.max(-L * 0.6, Math.min((t.noseR || 1) * 0.35, lx * L)), lz: rump ? side * 0.12 : side * ((t.bodyW || 0.6) * 0.46 + m.rad * 0.62) };
    CLASH.grips.push(G); CLASH.audit.grips++;
  },
  drop: function (m) {
    const B = m._bx, i = B && B.grip ? CLASH.grips.indexOf(B.grip) : -1; if (i >= 0) CLASH.grips.splice(i, 1);
    if (B && B.grip) { B.grip = null; B.clT = simT + 0.8 + lcg() * 1.4; }
  },
  hang: function (sdt) {
    for (let i = 0; i < men.length; i++) {
      const u = men[i], b = u._bx; if (!b) continue; b.load = 0;
      if (u.dead && !b.grip && !b.pair) { if (CBZ.quadRig && CBZ.quadRig.layer) CBZ.quadRig.layer.begin(u); u._bx = null; }      // a carcass is the corpse solver's
    }
    // DOGS HANG ON BY THE JAW (kit/canid.js holds them there): every one of them is weight on him, and a pack of them has him down
    for (let i = 0; i < men.length; i++) {
      const m = men[i], t = m.tgt; if (m.dead || !m.beast || !m._cf || m._cf.ph !== "hold" || !t || t.dead || !t.beast) continue;
      const T = CLASH.bx(t), load = bodyKg(m) / bodyKg(t); T.load += load;
      if (!T.fall && lcg() < sdt * 0.9 * Math.min(1, T.load) * (1.4 - t.hp / t.maxHp)) { const h = t.heading || 0, s = lcg() < 0.5 ? 1 : -1; CLASH.audit.pulled++; CLASH.fall(t, Math.sin(h) * s, -Math.cos(h) * s, 0.8 + lcg()); }
    }
    for (let i = CLASH.grips.length - 1; i >= 0; i--) {
      const G = CLASH.grips[i], m = G.m, t = G.t, B = m._bx;
      if (m.dead || m.fled || m._tossed || B.fall || t.dead || t.fled || t._tossed || m.tgt !== t || m.state === "flee" || m.you) { CLASH.drop(m); continue; }
      G.age += sdt; const T = CLASH.bx(t), load = bodyKg(m) / bodyKg(t); T.load += load;
      const h = t.heading || 0, c = Math.cos(h), s = Math.sin(h), k = Math.min(1, sdt * 12);
      const dx = t.pos.x + c * G.lx - s * G.lz - m.pos.x, dz = t.pos.z + s * G.lx + c * G.lz - m.pos.z;
      if (dx * dx + dz * dz > 9) { CLASH.drop(m); continue; }
      m.pos.x += dx * k; m.pos.z += dz * k;
      HOST.resolveCircle(m.pos, m.rad || 0.6, m.pos.y, 1.8); m.pos.y = HOST.bodyY(m, m.pos.x, m.pos.z);
      const want = G.rump ? h : h - G.side * 1.05; let dh = want - m.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      m.heading += dh * Math.min(1, sdt * 9); m.faceH = m.heading; CBZ.faceAnimalHeading(m, m.heading);
      // HAULED DOWN: the more weight on him and the worse he is, the sooner his legs go
      G.tk += sdt;
      if (G.tk > 0.5) {
        G.tk -= 0.5;
        if (!T.fall && G.age > 0.9 && lcg() < 0.5 * Math.pow(Math.min(1, load * 1.5), 1.1) * (1.5 - t.hp / t.maxHp)) { CLASH.audit.pulled++; CLASH.fall(t, s * G.side, -c * G.side, 1.0 + lcg()); }
      }
      if (G.age > G.dur && !T.fall) { CLASH.drop(m); B.brkT = simT + 0.35 + lcg() * 0.5; }
    }
  },
  /* the struck body on its springs. (ux, uz) which way it is pushed, dv how
     hard, hi 0 low .. 1 high on the body. */
  shake: function (t, ux, uz, dv, hi) {
    const B = CLASH.bx(t), h = t.heading || 0, f = ux * Math.cos(h) + uz * Math.sin(h), r = -ux * Math.sin(h) + uz * Math.cos(h);
    const k = Math.min(2.6, 0.55 + dv * 0.9), v = B.v;
    v[0] += -f * k * 1.5 * (hi - 0.2) * (f < 0 ? -1 : 1) * (f < 0 ? -1 : 1);        // struck in the face it rocks back on its haunches; from behind it pitches on its nose
    v[1] += r * k * 2.6; v[2] += -r * k * 1.2;
    v[3] += r * k * 4.2; v[4] += (f < 0 ? 1 : -0.6) * k * 2.4 * (hi > 0.4 ? 1 : 1.6);
    v[5] -= k * 1.3;
  },
  /* OFF ITS FEET. A body topples when the push outruns its legs: about 2 m/s
     from the side and 3.2 end on for something the size of a wolf, more for a
     wide heavy one. Nothing in a clinch or in the air. */
  topple: function (t, ux, uz, dv, by) {
    const B = CLASH.bx(t); if (B.fall || t.dead || t._tossed || t.swim || dv < 1.5) return false;
    const h = t.heading || 0, side = Math.abs(-ux * Math.sin(h) + uz * Math.cos(h)), kg = bodyKg(t);
    const need = (3.0 - 1.1 * side) * Math.pow(Math.max(kg, 40) / 60, 0.1) * (B.downAt > simT - 5 ? 1.5 : 1);
    if (dv < need * (0.85 + lcg() * 0.4)) return false;
    CLASH.fall(t, ux, uz, 0.55 + Math.min(0.9, (dv - need) * 0.3), by);
    return true;
  },
  fall: function (t, ux, uz, dur) {
    const B = CLASH.bx(t), h = t.heading || 0, r = -ux * Math.sin(h) + uz * Math.cos(h);
    if (B.fall || t.dead) return;
    CLASH.audit.falls++;
    if (B.pair) CLASH.end(B.pair, null); if (B.grip) CLASH.drop(t);
    if (t._atkAnim >= 0 && CBZ.creatureEndAttack) { try { CBZ.creatureEndAttack(t); } catch (e) {} }
    B.downAt = simT; B.fall = { t: 0, dur: dur, side: Math.abs(r) > 0.12 ? Math.sign(r) : (lcg() < 0.5 ? -1 : 1), up: 0.75 * Math.pow(Math.max(30, bodyKg(t)) / 100, 0.12) };
  },
  // one sub-step of an animal that is down: true while it is
  down: function (m, sdt) {
    const B = m._bx, F = B && B.fall; if (!F) return false;
    F.t += sdt; m.speed = 0;
    // KEPT DOWN: with jaws and claws still in it, it does not get up
    const men_ = m._mob && simT - m._mob.at < 1 ? m._mobLoad || 0 : 0;       // (by how much of them there is on top of it: melee.js)
    if ((B.load > 0.12 || men_ > 0.3) && F.t > 0.3 + F.dur - 0.1 && F.t < 0.3 + F.dur && (F.kept || 0) < (B.load > 0.12 ? 7 : Math.min(6, 2 * men_))) { F.dur += sdt; F.kept = (F.kept || 0) + sdt; }
    if (F.t > 0.3 + F.dur + F.up) { B.fall = null; m.group.rotation.x = 0; m.thinkAt = simT; return false; }
    // the BODY is what lies down, so an animal killed on the ground dies lying on it (the corpse solver starts from where the body is)
    const a = Math.min(1, F.t / 0.3), u = Math.max(0, Math.min(1, (F.t - 0.3 - F.dur) / F.up)), r = Math.min(1, u / 0.45);
    F.u = u; F.over = a * a * (3 - 2 * a) * (1 - r * r); m.group.rotation.order = "YXZ"; m.group.rotation.x = CLASH.LIE * F.over * F.side;
    m.pos.y = HOST.bodyY(m, m.pos.x, m.pos.z);
    return true;
  },

  // ---- the clinch
  want: function (m, t, gap) {
    if (!t.beast || t.dead || m.swim) return;
    const A = CLASH.bx(m), B = CLASH.bx(t);
    if (A.pair || B.pair || A.fall || B.fall || A.clT > simT || B.clT > simT || gap > 0.5) return;
    if (t.tgt !== m && !(t.tgt && lcg() < 0.15)) return;
    if (m.state === "flee" || t.state === "flee" || m.you || t.you || m._tossed || t._tossed || (CBZ.apeOwns && (CBZ.apeOwns(m) || CBZ.apeOwns(t)))) return;
    const wa = CLASH.way(m), wb = CLASH.way(t), up = CLASH.GRAPPLE[wa] && CLASH.GRAPPLE[wb], lock = CLASH.PUSH[wa] && CLASH.PUSH[wb];
    if (!up && !lock) return;
    const ka = bodyKg(m), kb = bodyKg(t), q = ka > kb ? ka / kb : kb / ka;
    if (q > (lock ? 2.2 : 2.6)) return;
    // both have to be coming at it: facing each other
    const ax = Math.atan2(t.pos.z - m.pos.z, t.pos.x - m.pos.x);
    if (Math.cos((m.heading || 0) - ax) < 0.6 || Math.cos((t.heading || 0) - ax) > -0.5) return;
    const P = { a: m, b: t, up: !!up, t: 0, dur: (up ? 1.7 : 2.6) + lcg() * 1.8, v: 0, w: (lcg() - 0.5) * (up ? 1.3 : 0.5), psi: ax, cx: (m.pos.x + t.pos.x) / 2, cz: (m.pos.z + t.pos.z) / 2,
      won: 0, d: Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z), na: 0, nb: 0, nT: 0 };
    A.pair = B.pair = P; CLASH.pairs.push(P);
    if (up) CLASH.audit.clinches++; else CLASH.audit.locks++;
  },
  end: function (P, loser) {
    const i = CLASH.pairs.indexOf(P); if (i >= 0) CLASH.pairs.splice(i, 1);
    const A = CLASH.bx(P.a), B = CLASH.bx(P.b); A.pair = B.pair = null;
    A.clT = B.clT = simT + 1.6 + lcg() * 2.2;
    if (!loser || loser.dead) return;
    const win = loser === P.a ? P.b : P.a, s = loser === P.a ? -1 : 1, ux = Math.cos(P.psi) * s, uz = Math.sin(P.psi) * s;
    const kw = bodyKg(win), kl = bodyKg(loser), dv = Math.min(4.5, (P.up ? 1.9 : 2.1) * Math.pow(kw / kl, 0.7));
    CLASH.audit.breaks++;
    CLASH.shake(loser, ux, uz, dv, 0.8);
    addKnock(loser, ux * dv, uz * dv, win, { noDown: true, noFling: true });
    // put down: thrown by the hold, not only pushed
    if (lcg() < (P.up ? 0.42 : CLASH.way(win) === "tusk" ? 0.3 : 0.16) * Math.min(1.6, kw / kl) * (loser.hp < loser.maxHp * 0.5 ? 1.5 : 1)) {
      CLASH.audit.throws++; const q = lcg() < 0.5 ? -1 : 1;
      CLASH.fall(loser, ux * 0.4 - uz * q, uz * 0.4 + ux * q, 0.5 + lcg() * 0.5);
    } else CLASH.bx(loser).brkT = simT + 0.5 + lcg() * 0.5;
  },
  step: function (sdt) {
    CLASH.hang(sdt);
    for (let i = CLASH.pairs.length - 1; i >= 0; i--) {
      const P = CLASH.pairs[i], a = P.a, b = P.b;
      if (a.dead || b.dead || a.fled || b.fled || a._tossed || b._tossed || a.state === "flee" || b.state === "flee" || a.you || b.you) { CLASH.end(P, null); continue; }
      P.t += sdt; P.nT -= sdt;
      if (P.nT <= 0) { P.nT = 0.25 + lcg() * 0.45; P.na = 0.55 + lcg() * 0.9; P.nb = 0.55 + lcg() * 0.9; if (lcg() < 0.3) P.w = -P.w * (0.6 + lcg() * 0.6); }
      // what each can push with: its weight on its feet, as fresh as it is
      const fa = Math.pow(bodyKg(a), 0.9) * (0.55 + 0.45 * a.hp / a.maxHp) * P.na, fb = Math.pow(bodyKg(b), 0.9) * (0.55 + 0.45 * b.hp / b.maxHp) * P.nb;
      P.v += ((fa - fb) / (fa + fb) * (P.up ? 7 : 9) - P.v * 2.2) * sdt;
      P.won += P.v * sdt; P.psi += P.w * sdt * Math.min(1, P.t * 2);
      const c = Math.cos(P.psi), s = Math.sin(P.psi), ra = a.rad || 0.6, rb = b.rad || 0.6;
      const want = P.up ? (ra + rb) * 0.98 : Math.max((ra + rb) * 0.8, (a.noseR + b.noseR) * 0.86);
      P.d += (want - P.d) * Math.min(1, sdt * 7);
      P.cx += c * P.v * sdt; P.cz += s * P.v * sdt;
      const sa = P.d * rb / (ra + rb), sb = P.d - sa, k = Math.min(1, sdt * 14);
      a.pos.x += (P.cx - c * sa - a.pos.x) * k; a.pos.z += (P.cz - s * sa - a.pos.z) * k;
      b.pos.x += (P.cx + c * sb - b.pos.x) * k; b.pos.z += (P.cz + s * sb - b.pos.z) * k;
      const x0 = a.pos.x, z0 = a.pos.z, x1 = b.pos.x, z1 = b.pos.z;
      HOST.resolveCircle(a.pos, ra, a.pos.y, 1.8); HOST.resolveCircle(b.pos, rb, b.pos.y, 1.8);
      P.cx += (a.pos.x - x0 + b.pos.x - x1); P.cz += (a.pos.z - z0 + b.pos.z - z1);    // a wall takes the pair with it
      a.pos.y = HOST.bodyY(a, a.pos.x, a.pos.z); b.pos.y = HOST.bodyY(b, b.pos.x, b.pos.z);
      a.heading = a.faceH = P.psi; b.heading = b.faceH = P.psi + Math.PI;
      CBZ.faceAnimalHeading(a, a.heading); CBZ.faceAnimalHeading(b, b.heading);
      if (P.t > P.dur || Math.abs(P.won) > (P.up ? 2.2 : 5)) CLASH.end(P, P.won > 0 ? b : P.won < 0 ? a : null);
    }
  },

  // ---- on the skeleton
  _o: { legs: [{}, {}, {}, {}], aim: { x: 0, y: 0, z: 0 } },
  pose: function (m, dt, L) {
    const B = m._bx, x = B.x, v = B.v, kg = bodyKg(m);
    if (!(dt > 0)) dt = 0.016; if (dt > 0.12) dt = 0.12;
    B.t += dt;
    // shot, bitten by something that is not a beast, burnt: it still feels it
    if (m.hp < B.hp - m.maxHp * 0.012 && simT - (B.shookAt || -9) > 0.2) { B.shookAt = simT; const k = Math.min(1.6, 6 * (B.hp - m.hp) / m.maxHp); v[3] += (Math.random() - 0.5) * 7 * k; v[1] += (Math.random() - 0.5) * 3 * k; v[5] -= 1.6 * k; v[4] += 1.4 * k; }
    B.hp = m.hp;
    // the springs: a big body swings slower. Under-damped, so it follows through
    const w0 = 13 * Math.pow(100 / Math.max(25, kg), 0.11), n = Math.ceil(dt / 0.02), h = dt / n;
    let live = 0;
    for (let q = 0; q < 6; q++) {
      const w = q === 3 || q === 4 ? w0 * 0.85 : w0, z = q === 3 || q === 4 ? 0.32 : 0.42;
      for (let i = 0; i < n; i++) { v[q] += (-w * w * x[q] - 2 * z * w * v[q]) * h; x[q] += v[q] * h; }
      live += Math.abs(x[q]) + Math.abs(v[q]) * 0.05;
    }
    const P = B.pair, F = B.fall, ease = function (a, b, r) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
    B.rear = ease(B.rear, P && P.up ? 1 : 0, P ? 7 : 5); B.ride = ease(B.ride, B.grip ? 1 : 0, B.grip ? 9 : 6); B.brace = ease(B.brace, P && !P.up ? 1 : 0, 6);
    if (B.aimT > 0) B.aimT -= dt;
    const t = m.tgt, near = t && !t.dead && !F && Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z) < beastKeep(m, t) + 0.6;
    B.aimW = ease(B.aimW, F || m._apeHold ? 0 : P ? 0.85 : near && B.aimT > 0 ? 0.8 : near && t.beast ? 0.45 : 0, P || B.aimT > 0 ? 14 : 5);
    // the back lies along the slope, hips over the hind feet and shoulders over the fore (the canids, the small cats and the bestiary's bodies do it themselves)
    const u = m.group.userData; let slope = 0, D = null;
    if (!u.canid && !u.felid && !u.beast && CBZ.floorAt && !HOST.water && (D = L.def(m.group))) {
      const h = m.heading || 0, sc = m.group.scale.x * (D.mesh.scale.x || 1) || 1, c = Math.cos(h) * sc, s = Math.sin(h) * sc, yf = CBZ.floorAt(m.pos.x + c * D.shX, m.pos.z + s * D.shX), yh = CBZ.floorAt(m.pos.x + c * D.hipX, m.pos.z + s * D.hipX), w = D.shX - D.hipX;
      if (isFinite(yf) && isFinite(yh)) { slope = Math.max(-0.42, Math.min(0.42, Math.atan2(yf - yh, w * sc))); B.sy = ease(B.sy || 0, ((yh - yf) * D.shX / w + yf - m.pos.y) / sc, 9); B.fy0 = ease(B.fy0 || 0, Math.min(0, yf - m.pos.y) / sc, 9); B.fy2 = ease(B.fy2 || 0, Math.min(0, yh - m.pos.y) / sc, 9); }
    }
    B.slope = ease(B.slope || 0, slope, 7);
    if (Math.abs(B.slope) < 0.03 && Math.abs(B.sy || 0) < 0.03 && B.ride < 0.01 && live < 0.004 && B.rear < 0.01 && B.brace < 0.01 && B.aimW < 0.01 && !F) return;
    if (!D) D = L.def(m.group); if (!D) return;
    const o = CLASH._o, g = o.legs, K = D.muzX, lim = function (a, b) { return a > b ? b : a < -b ? -b : a; };
    o.pitch = lim(x[0], 0.32); o.roll = lim(x[1], 0.42); o.yaw = lim(x[2], 0.3); o.neckY = lim(x[3], 0.8); o.neckP = lim(x[4], 0.6);
    o.dx = 0; o.dy = lim(x[5], 1.2) * D.hipY * 0.16; o.dz = 0; o.px = 0; o.py = D.hipY * 0.6; o.pz = 0; o.twist = -o.yaw * 0.6; o.lean = o.roll * 0.35;
    if (o.dy > 0) o.dy *= 0.4;
    o.pitch += B.slope; o.dy += B.sy || 0;
    for (let i = 0; i < 4; i++) { const l = g[i]; l.plant = 1; l.w = 0; l.fold = 0; l.sx = l.sz = 0; l.sy = 0.88 * ((i < 2 ? B.fy0 : B.fy2) || 0); l.world = false; }      // a leg off a level body cannot reach a foot down the slope: now the body has come down to it, it can
    // THE NECK GOES TO WHAT IT IS BITING: his nearest side, at a height the mouth can get to
    o.aimW = B.aimW; o.aim.x = B.ax; o.aim.y = B.ay; o.aim.z = B.az;
    if (t && !t.dead && B.aimW > 0.01) {
      const hh = t.beast ? t.heading || 0 : 0, fx = Math.cos(hh), fz = Math.sin(hh), rx = m.pos.x - t.pos.x, rz = m.pos.z - t.pos.z;
      const al = t.beast ? Math.max((t.bodyX0 || -1) * 0.6, Math.min(t.noseR * 0.6, rx * fx + rz * fz)) : 0, cx = t.pos.x + fx * al, cz = t.pos.z + fz * al;
      const ex = m.pos.x - cx, ez = m.pos.z - cz, el = Math.hypot(ex, ez) || 1, hw = t.beast ? (t.bodyW || 0.5) * 0.36 : 0.12, lo = CLASH.PUSH[CLASH.way(m)];
      let ty = t.pos.y + (t.beast ? (t.bodyH || 1) * (lo ? 0.42 : 0.6) : t.ko > 0 ? 0.35 : 1.2);
      if (P && P.up) ty = t.pos.y + (t.bodyH || 1) * 1.0 + 0.1 * Math.sin(B.t * 5.3) * (t.bodyH || 1);
      if (B.grip) ty = t.pos.y + (t.bodyH || 1) * (t._bx && t._bx.fall ? 0.35 : 0.74);
      if (P && !P.up) ty = Math.min(m.pos.y + (m.bodyH || 1) * 0.42, t.pos.y + (t.bodyH || 1) * 0.5);
      const q = Math.min(1, dt * 16), jx = P ? Math.sin(B.t * 3.7) * 0.16 * (t.bodyW || 0.5) : 0;
      if (!(B.aimAt > simT - 0.6)) { B.ax = cx; B.ay = ty; B.az = cz; } B.aimAt = simT;
      B.ax += (cx + ex / el * hw - ez / el * jx - B.ax) * q; B.az += (cz + ez / el * hw + ex / el * jx - B.az) * q; B.ay += (ty - B.ay) * q;
      o.aim.x = B.ax; o.aim.y = B.ay; o.aim.z = B.az;
    }
    // UP, CHEST TO CHEST: he stands on his hind legs, his forepaws on the other's shoulders, working
    if (B.rear > 0.01) {
      const e = B.rear, th = Math.max(0, (0.95 + 0.07 * Math.sin(B.t * 2.9)) * e - L.tilt(D)), sc = m.group.scale.x * (D.mesh.scale.x || 1) || 1;
      o.pitch += th; o.px = D.hipX; o.py = D.hipY; o.dy += 0.06 * D.hipY * e;
      const front = D.hipX + (D.shX + 0.22 * K - D.hipX) * Math.cos(th) - (D.shY - D.hipY) * Math.sin(th);
      o.dx = ((m.rad || 0.6) * 0.92 / sc - front) * e; o.roll += 0.1 * Math.sin(B.t * 2.1) * e; o.yaw += 0.08 * Math.sin(B.t * 1.7) * e;
      for (let i = 2; i < 4; i++) { g[i].sx = o.dx + (i === 2 ? 0.1 : -0.12) * K * e; g[i].sz = (i === 2 ? -1 : 1) * 0.08 * K * e; }
      const ot = P ? (P.a === m ? P.b : P.a) : null;
      for (let i = 0; i < 2; i++) {
        const l = g[i], sg = i ? 1 : -1, k = Math.sin(B.t * 4.6 + i * 2.5), hit = Math.max(0, k);
        l.plant = 1 - e;
        if (ot) {
          const h1 = m.heading || 0, sx = -Math.sin(h1) * sg, sz = Math.cos(h1) * sg, hb = ot.bodyH || 1, wb = (ot.bodyW || 0.5) * (0.42 + 0.2 * hit);
          l.world = true; l.w = e; l.x = ot.pos.x - Math.cos(h1) * (ot.rad || 0.6) * (0.75 - 0.25 * hit) + sx * wb; l.z = ot.pos.z - Math.sin(h1) * (ot.rad || 0.6) * (0.75 - 0.25 * hit) + sz * wb;
          l.y = ot.pos.y + hb * (0.92 + 0.22 * k);
        } else l.fold = 0.5 * e;
      }
    }
    // ON HIS BACK: hind feet running under it, forepaws over his spine
    if (B.ride > 0.01) {
      const G = B.grip, pr = G ? G.t : t, e = B.ride, sc = m.group.scale.x * (D.mesh.scale.x || 1) || 1, dn = pr && pr._bx && pr._bx.fall;
      const hgt = pr ? (pr.bodyH || 1) * (dn ? 0.4 : 0.78) : 1, up = Math.max(0.2, Math.min(1.0, Math.atan2(hgt / sc - D.hipY * 0.9, D.shX - D.hipX))) + 0.05 * Math.sin(B.t * 3.3);
      const th = Math.max(0, up * e - L.tilt(D)); o.pitch += th; o.px = D.hipX; o.py = D.hipY;
      o.dx = (0.1 * K + 0.03 * K * Math.sin(B.t * 5)) * e; o.roll += 0.09 * Math.sin(B.t * 2.6) * e;
      for (let i = 2; i < 4; i++) g[i].sx = o.dx;
      if (pr) for (let i = 0; i < 2; i++) {
        const l = g[i], sg = i ? 1 : -1, h1 = m.heading || 0, f = (m.noseR || 1) * (0.62 + 0.12 * Math.sin(B.t * 3.9 + i * 3)), w = (m.bodyW || 0.5) * 0.42 * sg;
        l.plant = 1 - e; l.world = true; l.w = e; l.x = m.pos.x + Math.cos(h1) * f - Math.sin(h1) * w; l.z = m.pos.z + Math.sin(h1) * f + Math.cos(h1) * w; l.y = pr.pos.y + hgt * 0.98;
      }
    }
    // HEADS LOCKED: down on his forehand, hind legs driving, the neck taking it
    if (B.brace > 0.01) {
      const e = B.brace, p = Math.sin(B.t * 6.1) * 0.5 + Math.sin(B.t * 2.3) * 0.5;
      o.pitch -= 0.07 * e; o.dy -= (CLASH.way(m) === "tusk" ? 0.03 : 0.09) * D.hipY * e; o.dx += (0.07 + 0.03 * p) * K * e; o.neckY += 0.13 * p * e; o.roll += 0.05 * Math.sin(B.t * 2.7) * e; o.py = D.hipY * 0.6; o.px = 0;
    }
    // DOWN: over onto the side it was pushed to, legs going, then up chest first
    if (F) {
      const s = F.side, u = F.u || 0, over = F.over || 0;
      const low = u <= 0 ? 0 : u < 0.45 ? u / 0.45 : 1 - (u - 0.45) / 0.55, hw = D.hw;
      o.roll = (1.45 - CLASH.LIE) * over * s; o.pz = 0; o.py = 0; o.px = 0; o.pitch = x[0] * 0.3 + 0.22 * Math.sin(Math.PI * Math.max(0, Math.min(1, (u - 0.4) / 0.5)));
      o.yaw = x[2] * 0.4; { // over the edge of its own flank, not over its middle
        const th = CLASH.LIE * over * s, ph = 1.45 * over * s, p = s * hw * 0.85, ty = p * Math.sin(ph) - low * D.hipY * 0.5, tz = p * (1 - Math.cos(ph)); o.dy = Math.cos(th) * ty + Math.sin(th) * tz; o.dz = Math.cos(th) * tz - Math.sin(th) * ty; } o.twist = 0.12 * Math.sin(B.t * 5) * over * s; o.lean = 0;
      o.neckP = -0.18 * over + 0.22 * Math.sin(B.t * 6.5) * over + 0.3 * Math.min(1, u * 3) * over; o.neckY = -0.25 * s * over * Math.min(1, u * 3 + 0.3);
      for (let i = 0; i < 4; i++) { const l = g[i], k = Math.sin(B.t * 11 + i * 2.2 + (i > 1 ? 1 : 0)); l.plant = Math.max(0, 1 - over * 2.2); l.fold = over * (0.42 + 0.34 * k); l.sx = over * 0.16 * K * Math.cos(B.t * 11 + i * 2.2); }
    }
    L.apply(m, o);
  },
};
CBZ.beastClash = CLASH;
CBZ.beastKeep = beastKeep;
// how far his hide is from his middle on the side `m` stands: his head is two metres nearer than his flank
CBZ.beastEdge = function (t, m) {
  if (!t.beast || t.swim || !t.noseR) return t.rad || 0.45;
  const dx = m.pos.x - t.pos.x, dz = m.pos.z - t.pos.z, d = Math.hypot(dx, dz) || 1;
  return Math.max((t.rad || 0.45) * 0.85, beastSpan(t, dx / d, dz / d));
};
/* HOW FAR APART TWO ANIMALS STAND WITH THEIR BODIES TOUCHING. An animal is
   three times as long as it is wide, so it is an ellipse, nose to rump and
   flank to flank, and the distance is how far each reaches along the line
   between them; less what the mouth goes in. (It was the sum of two circles
   or 0.86 of the nose, whichever was more: a lion on a rhino's flank bit the
   air 0.7 m short of it.) A mark that is not an animal is still its circle. */
function beastSpan(m, ux, uz) {
  const h = m.heading || 0, c = Math.cos(h) * ux + Math.sin(h) * uz, L = c >= 0 ? (m.noseR || 1) : -(m.bodyX0 || -1), w = (m.bodyW || 0.6) * 0.5;
  return L * w / Math.max(1e-3, Math.sqrt(c * c * w * w + (1 - c * c) * L * L));
}
function beastKeep(a, b) {
  const circ = (a.rad || 0.5) + (b.rad || 0.45);
  if (!a.beast || !b.beast || a.swim || b.swim || !a.noseR || !b.noseR) return Math.max(circ, (a.noseR || 0) * 0.86);
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  return Math.max(circ * 0.72, beastSpan(a, ux, uz) + beastSpan(b, -ux, -uz) - 0.12 * Math.min(a.noseR, b.noseR));
}
/* HOW CLOSE TWO BODIES CAN GET, so a fist can always land on what it is
   standing next to. The separation pass holds a pair `radA + radB` apart;
   an arm swung at a fixed 1.9 m connects with a man and whiffs forever at
   a bear, which is not a difficulty setting, it is a bug. Man on man this
   answers 1.85 — the number it always used — and it grows with whatever is
   actually in front of him. */
function meleeReach(a, b) {
  return 0.95 + (a.rad || 0.45) + (b.rad || 0.45);
}
// one mover for the strike bubble: creature_combat decides where, this page
// answers to its own walls and ground — the exact locomotion seam the file
// published for water, used here for a city
function beastMove(a, dx, dz, step) {
  /* AND IT DOES NOT WALK INTO THE BODY IT IS BITING. creature_combat closes
     to 70% of the reach it was handed — right for a driver that cannot know
     how wide either party is, and a guaranteed overlap once both parties are
     lions: 0.7 x 3.13 m is 2.19 m, and two lions owe each other 2.58 m. The
     locomotion seam is the honest place to say so, because the seam exists
     exactly so the caller can own what "moving" means in its own world. */
  const t = a.tgt;
  if (t && !t.dead) {
    const cx = t.pos.x - a.pos.x, cz = t.pos.z - a.pos.z;
    const d = Math.hypot(cx, cz);
    /* AND IT STOPS WHERE ITS MOUTH ARRIVES, not where its middle does — see
       noseR in makeBeast. A body whose nose is well in front of its centre
       has to hold FURTHER OFF, or the jaws close past the thing they are
       biting. Man-sized animals take the first term, exactly as before. */
    const keep = beastKeep(a, t);
    if (d - step < keep) {
      // it arrives: the run it came in on goes through the other body
      if (t.beast && step > 0 && a._vx != null) CLASH.meet(a, t, cx / (d || 1), cz / (d || 1), ((a._vx - (t._vx || 0)) * cx + (a._vz - (t._vz || 0)) * cz) / (d || 1));
      step = Math.max(0, d - keep);
    }
  }
  if (step <= 0) return;
  a.pos.x += dx * step;
  a.pos.z += dz * step;
  HOST.resolveCircle(a.pos, a.rad || 0.6, a.pos.y, 1.8);
  a.pos.y = HOST.bodyY(a, a.pos.x, a.pos.z);
}
function beastFight(m, tgt, sdt) {
  // just thrown off: it gives ground, facing him, before it comes again
  if (m._bx && m._bx.brkT > simT) {
    const dx = m.pos.x - tgt.pos.x, dz = m.pos.z - tgt.pos.z, d = Math.hypot(dx, dz) || 1, st = Math.min(2.2, m.tn.march) * sdt, s = (m.i & 1) ? 1 : -1;
    m.pos.x += (dx / d * 0.7 - dz / d * 0.7 * s) * st; m.pos.z += (dz / d * 0.7 + dx / d * 0.7 * s) * st;
    HOST.resolveCircle(m.pos, m.rad || 0.6, m.pos.y, 1.8); m.pos.y = HOST.bodyY(m, m.pos.x, m.pos.z);
    let dh = Math.atan2(-dz, -dx) - m.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    m.heading += dh * Math.min(1, sdt * 6); m.faceH = m.heading; CBZ.faceAnimalHeading(m, m.heading);
    return;
  }
  let o = m._bf;
  if (!o) {
    o = m._bf = {
      speed: 0, reach: m.reach, rate: m.tn.rate, dmg: m.tn.dmg, move: beastMove,
      onHit: null,
    };
    o.onHit = function (dmg) {
      const t = m.tgt;
      if (!t || t.dead) return;
      /* THE SAME LAW FROM THE OTHER SIDE — but through meleeAbsorb, NOT
         meleeScale, and the difference is the whole balance of this page.
         `tn.dmg` comes off the species' `bite`, which is already authored as
         what that animal does TO A MAN; running it through the two-body ratio
         would multiply the silverback by its own weight a second time and
         hand it a 70% buff nobody wrote. meleeAbsorb asks only what the
         TARGET soaks, so a beast hitting a man is worth exactly its row (no
         change at all) and a beast hitting another beast finally is not. */
      // (a horn or a tusk goes IN: the weight of what it is driven into does not blunt it as it blunts a paw)
      let ab = CBZ.meleeAbsorb ? CBZ.meleeAbsorb(t, m) : 1;
      if (t.beast && ab < 1 && CLASH.PUSH[CLASH.way(m)] && bodyKg(m) > 300) ab = Math.pow(ab, 0.45);
      hurtMan(t, dmg * ab, { by: m });
      // a struck beast shudders (creature_combat's own flinch); a struck man
      // already staggers through the damage funnel's suppression
      if (t.beast && !t.dead && CBZ.creatureFlinch) { try { CBZ.creatureFlinch(t); } catch (e) {} }
    };
  }
  o.speed = m.tn.chase * 0.9;
  /* WHAT AN INDIVIDUAL BRINGS TO THE STRIKE, both read GUARDED and both 1.0
     when the neighbour that publishes them is not loaded:
       size    a bigger animal bites harder (^1.6, a linear-dimension bite
               force — city/marine_predation.js's exponent, not a new one);
       hunger  a starving predator commits faster and a fed one dawdles.
               wildlife_traits states that as visible behaviour; this is the
               one line that makes it visible in a battle. */
  const k = m._sizeMul || 1;
  let hgM = 1;
  if (CBZ.wildlifeHunger) { try { hgM = 0.78 + (1 - CBZ.wildlifeHunger(m)) * 0.44; } catch (e) {} }
  o.dmg = m.tn.dmg * (k === 1 ? 1 : Math.pow(k, 1.35));
  o.rate = m.tn.rate * (k === 1 ? 1 : Math.sqrt(k)) * hgM;
  // men hanging off it: it drags them, and swings slower (melee.js mobOf, by their mass against its own)
  if (m._mob && simT - m._mob.at > 1) { m._mobLoad = 0; m._mobArms = 0; }
  const ld = m._mobLoad || 0;
  if (m._bx && m._bx.load > 0) { o.speed /= 1 + m._bx.load * 2; o.rate *= 1 + m._bx.load * 0.35; }     // and a cat on its back
  if (ld > 0) { o.speed /= 1 + ld; o.rate *= (1 + ld * 0.7) * (1 + 0.3 * (m._mobArms || 0) * Math.min(1, ld * 2)); }       // (a foreleg with a man on the end of it: by what he weighs to it)
  if (m._wind < 1) { o.speed *= 0.4 + 0.6 * m._wind; o.rate /= 0.35 + 0.65 * m._wind; }                                    // and it is blown
  m.speed = 2;                       // close-quarters footwork, for the sprint-target test
  // the species file's own close fight, else the one shared strike driver
  const res = m.kit && m.kit.fight ? m.kit.fight(m, tgt, sdt, o) : CBZ.creatureFight(m, tgt, sdt, o);
  /* THE TEETH, COUNTED. creature_combat now lands a strike on real jaw
     contact rather than on a centre-to-centre range test, and `missed` is
     its verdict when the animal committed and the jaws closed short. A
     spectator can SEE that snap; a checker needs the number, and a bite
     ledger that never records a miss is the tell that the gate is off. */
  if (!m.swim) {
    if (res && res.dealt > 0 && tgt) CLASH.blow(m, tgt, res.dealt);
    if (!m.dead && tgt.beast && !tgt.dead) CLASH.want(m, tgt, Math.hypot(tgt.pos.x - m.pos.x, tgt.pos.z - m.pos.z) - beastKeep(m, tgt));
  }
  if (res && PROBE) {
    if (res.dealt > 0) BITES.landed++;
    else if (res.missed) BITES.missed++;
  }
  m.heading = typeof m.heading === "number" ? m.heading : 0;
  m.faceH = m.heading;
}

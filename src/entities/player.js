/* ============================================================
   entities/player.js — the escapee: model + movement state container
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;

  CBZ.SPAWN = new THREE.Vector3(-11, 0, -39);
  CBZ.COP_SPAWN = new THREE.Vector3(23, 0, 36);

  // ---- W4: player build (m/f) — persisted across sessions -------------------
  // The rig's proportions (character.js's c.build gate) are baked in at
  // makeCharacter() time, and everything downstream (cop accessories below,
  // bling/armor/outfit systems in 30+ other files) grabs live mesh references
  // off THIS object at various points during play. Re-pointing every one of
  // those in place is fragile, so the choice is only read at BOOT: change it
  // via CBZ.setPlayerBuild(), which persists + reloads. See that function for
  // the full reasoning.
  function readSavedBuild() {
    try {
      const v = localStorage.getItem("cbz_playerBuild");
      return v === "f" ? "f" : "m";
    } catch (e) { return "m"; }
  }
  // The title editor, portrait and multiplayer all use the same compact record.
  // Indices are part of saved data and the wire format. Append choices at the end.
  const LOOK_KEY = CBZ.FRONTIER ? "cbz.frontier.look.v1" : "cbz.city.look.v1";
  const FACES = CBZ.faces ? CBZ.faces.HER : [], FACE_OF = [9,5,10,15,20,25,30,35,40,45,50,55];      // (the first is the one everybody starts with)
  // an old save: a face that goes with his skin; hooded eyes were Asian, a broad nose on brown skin of the south
  const rootsOf = (skin,eyes,nose) => {
    const L = (.3*(skin>>16&255)+.59*(skin>>8&255)+.11*(skin&255))/255;
    return L<.36 ? "black" : eyes===2 ? (L>.66?"eastasian":"seasian") : L<.5 ? (nose===2?"black":"southasian") : L<.64 ? (nose===2?"centralam":nose?"latino":"mideast") : "white";
  };
  const options = [
    ["m", "f"],
    [0xf2d8cc,0xedccbe,0xe8c4b4,0xd9af98,0xca9d82,0xbb8c6f,0xa27459,0x8d634a,0x734f3b,0x644534,0x4e362a,0x39271f],
    ["short","buzz","crop","curly","afro","locs","bob","bun","pony","long","pigtail",
     "fade","swept","slick","messy","cornrows","receding","balding","straight","waves","curls","braids","pixie","ponylow","lowbun"],
    [0x171516,0x4a3526,0x805132,0xb3643e,0xe6bf80,0xaaa5a2,0xf4edd8,0x613884,0x286675,0xd95586],
    [null,"stubble","moustache","goatee","boxed","full","longstache"],
    [0x2a1a10,0x4a2c18,0x6b5028,0x4d6a3a,0x4a6f9a,0x6f7c86,0x7a5220],
    // whose face, and which of them (entities/faces.js). 0..2 are what an old save calls the shape
    // of his eyes and of his nose: his skin says the rest. The heritages and nine more faces follow
    [0,1,2,...FACES], [0,1,2,3,4,5,6,7,8,9,10,11],
    ["average","slim","athletic","muscular","stocky","big","heavy","obese"]
  ];
  function lookOptions(v) {
    if (!Array.isArray(v) || v.length !== options.length) return null;
    for (let i=0; i<options.length; i++) if (!Number.isInteger(v[i]) || v[i]<0 || v[i]>=options[i].length) return null;
    const [build,skin,hairStyle,hair,beard,eye,roots,which,physique] = options.map((row,i)=>row[v[i]]);
    const heritage = typeof roots === "string" ? roots : rootsOf(skin,roots,which);
    return {build,skin,hairStyle,hair,beard:build==="m"?beard:null,eye,heritage,face:FACE_OF[which],physique,stature:1};
  }
  function savedLook() {
    try {
      const v = JSON.parse(localStorage.getItem(LOOK_KEY));
      return lookOptions(v) ? v : null;
    } catch (_) { return null; }
  }
  const selected = CBZ.game?.mode === "city" ? savedLook() : null;
  CBZ.readPlayerLook = () => selected && selected.slice();
  CBZ.playerLookOptions = lookOptions;
  CBZ.playerLookChoices = () => options.map(row=>row.slice());
  CBZ.savePlayerLook = v => {
    if (!lookOptions(v)) return false;
    try {
      localStorage.setItem(LOOK_KEY,JSON.stringify(v));
      return true;
    } catch (_) { return false; }
  };
  const measurements = CBZ.game?.mode === "city" && CBZ.careerBuild?.stats();
  const playerBuild = selected ? options[0][selected[0]] : readSavedBuild();

  // orange prison jumpsuit with darker stripes — unmistakably "the convict"
  const playerChar = CBZ.makeCharacter({
    legs: 0xff7a1a, torso: 0xff7a1a, collar: 0xff9747, arms: 0xff7a1a,
    // a fair skin, as authored: every body material shows its hex on screen
    // through the look curve (world/materials.js)
    skin: 0xdfb7a3, hair: 0x4a3526, shoes: 0x2b2b2b, heritage: "white", face: FACE_OF[0],
    stripes: 0xc85c00, belt: 0x6b4a2a, ownEyes: true,      // (spectacles are bought, not dealt: entities/eyewear.js)
    build: playerBuild, hairStyle: playerBuild === "f" ? "long" : "short",
    ...lookOptions(selected),
    stature: measurements?.height || 1, physique: measurements?.physique || "average",
  });
  CBZ.scene.add(playerChar.group);

  // The officer's kit is not built here. Two boxes used to hang at fixed
  // old-body coordinates (a 16 cm gold "badge" cube and a radio brick in
  // front of the chest); the badge, belt, radio and the rest now come with the
  // corrections uniform itself (systems/prisonoutfits.js dresses the cop role
  // through city/outfits.js -> entities/dutykit.js), and the cap is
  // entities/headwear.js's peaked police cap (applyPlayerRole below).

  function paint(list, color, visible) {
    list.forEach((m) => {
      if (!m) return;
      if (color != null && m.material && m.material.color) {
        // characters now share cached materials (world/materials.js cmat) —
        // clone-on-write so recolouring the PLAYER never bleeds onto NPCs
        // that share that colour.
        CBZ.paintMesh(m, color);
      }
      if (visible != null) m.visible = visible;
    });
  }

  function applyPlayerRole(role) {
    const cop = role === "cop";
    const s = playerChar.skinSlots;
    paint(s.legs, cop ? 0x202a44 : 0xff7a1a);
    paint(s.legsLower, cop ? 0x202a44 : 0xff7a1a);
    // THE PELVIS IS A LEG. character.js registers it as its OWN recolor slot
    // (`pelvis: [pelvis]`) and builds it from `c.legs` — and until now NOTHING
    // IN THE GAME EVER PAINTED THAT SLOT. Not this function, not outfits.js,
    // not clothes.js. So it kept its build colour for the life of the rig: for
    // the player that is 0xff7a1a, the PRISON JUMPSUIT ORANGE, which is why a
    // gold-orange band sat between the shirt hem and the jeans no matter what
    // you were wearing. It reads as a belt, which is what made it hard to find
    // — it survived the belts being deleted because it was never a belt.
    paint(s.pelvis, cop ? 0x202a44 : 0xff7a1a);
    paint(s.torso, cop ? 0x263a67 : 0xff7a1a);
    paint(s.collar, cop ? 0x1b2848 : 0xff9747);
    paint(s.arms, cop ? 0x263a67 : 0xff7a1a);
    paint(s.armsLower, cop ? 0x263a67 : 0xff7a1a);
    paint(s.shoes, cop ? 0x101010 : 0x2b2b2b);
    if (CBZ.humanDressed) CBZ.humanDressed(playerChar);
    paint(s.stripes, 0xc85c00, !cop);
    // the officer's peaked cap, fitted on the head with the hair under it. The
    // jail role owns the whole look, so a city fit's role hat (outfits.js,
    // "outfit" owner — same rank) comes off with the rest of the city cloth.
    if (CBZ.headwear) {
      CBZ.headwear.wear(playerChar, null, { owner: "outfit" });
      if (cop) CBZ.headwear.wear(playerChar, "peaked:police", { owner: "player", color: 0x17223c, metal: "silver" });
      else CBZ.headwear.wear(playerChar, null, { owner: "player" });
    }
    CBZ.player.role = cop ? "cop" : "inmate";
    // The base role swap happens before the shared painted wardrobe in the
    // script-tag monolith. Invalidate its memo so systems/prisonoutfits.js can
    // immediately lay the detailed correctional/jumpsuit garment back on top;
    // otherwise applyClothes' "already wearing it" fast path preserves this
    // temporary flat tint across a restart or inmate/officer role change.
    playerChar._clothesKey = null;
    playerChar._clothesMat = null;
    playerChar._prisonOutfitKey = null;
  }

  const player = {
    pos: CBZ.SPAWN.clone(),
    vy: 0,
    grounded: true,
    crouch: false,
    // Scale a linear clearance with the cube root of mass. Reach stays on the rig.
    radius: CBZ.TUNE.playerRadius * Math.cbrt(measurements?.weight || 1),
    speed: 0,
    hp: 100,
    dead: false,
    ko: 0,
    // capability ratings + a combat record so the protagonist ranks on the
    // yard dashboard alongside everyone else (record is credited by ai.js).
    ratings: { fighting: 78, toughness: 72, speed: 80, stealth: 70, marksman: 74, cunning: 68 },
    behavior: "player",
    record: { kills: 0, knockdowns: 0, downs: 0, fights: 0 },
  };
  playerChar.group.position.copy(player.pos);

  CBZ.player = player;
  // The first-person view, aim ray and third-person transitions share an eye line.
  CBZ.playerEyeHeight = () => (player.prone ? 0.55 : player.crouch ? 1.18 : 1.65) * (measurements?.height || 1);
  CBZ.playerChar = playerChar;
  CBZ.applyPlayerRole = applyPlayerRole;

  // current saved build ("m"/"f") — read once at boot; the panel toggle
  // (city/charpanel.js) reads this to highlight the active choice.
  CBZ.getPlayerBuild = function () { return playerBuild; };

  // ---- W4: change build ------------------------------------------------------
  // WHY RELOAD INSTEAD OF A LIVE REBUILD: makeCharacter's fem/male proportions
  // (leg/torso/arm width, head size, hip flare — character.js) are structural,
  // not a recolor, and CBZ.playerChar is dereferenced live all over the place —
  // cop accessories mounted directly onto THIS rig's neck/body at boot above,
  // bling.js/armor.js mounting worn jewellery+kit shells onto specific mesh
  // anchors, gore.js severed-leg state tied to specific leg meshes, facial.js
  // rewriting eye/mouth mesh positions, ragdoll/physics/capture/combat reading
  // ch.parts directly, plus outfit/clothes canvas painting on the current
  // skinSlots meshes. Re-pointing every one of those consumers to a freshly
  // built rig's new meshes (and moving/re-mounting every attachment) is a long
  // tail of easy-to-miss breakage for a cosmetic toggle. Persist + reload is
  // simple, always correct, and the boot path above already re-creates the
  // rig with the saved build.
  CBZ.setPlayerBuild = function (build) {
    build = (build === "f") ? "f" : "m";
    if (build === playerBuild) return false;   // already the active build
    if (selected) { const v = selected.slice(); v[0] = build === "f" ? 1 : 0; CBZ.savePlayerLook(v); }
    else try { localStorage.setItem("cbz_playerBuild", build); } catch (e) {}
    if (typeof CBZ.flashHint === "function") {
      CBZ.flashHint((build === "f" ? "Female" : "Male") + " build set. Reloading…", 1.6);
    }
    const doReload = function () { try { CBZ.playLog?.log("buildChange"); location.reload(); } catch (e) {} };
    // small delay so the hint has a chance to paint before a blocking confirm()
    setTimeout(function () {
      let ok = true;
      try { ok = window.confirm ? window.confirm("Changing build reloads the game. Continue?") : true; } catch (e) { ok = true; }
      if (ok) doReload();
    }, 30);
    return true;
  };
})();

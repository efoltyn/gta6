/* ============================================================
   entities/watch.js — THE WRISTWATCH. One real watch, every wrist, every game.

   OWNER: "improve the watches, make them more realistic." What shipped was
   bling.js's parts list: a torus band, an 8-sided puck, a torus "bezel", a
   disc and four boxes, 12 o'clock pointing up the forearm (so the lugs stuck
   out sideways into nothing), no hands, no time, no crystal, no buckle — and
   only people carrying a looted Rolex wore one at all.

   Now a watch is built the way a watch is built:
     · a CASE turned on a lathe (round, cushion, squircle, tonneau), with a
       chamfered back, lugs at 12 and 6, and a crown at 3 pointing at the hand
       (or pushers on a digital, a crown and button on a smartwatch);
     · a BEZEL: polished, fluted (Day-Date), coin-edged dive insert with a pip
       at 12, the Royal Oak octagon with its eight screws, or pavé;
     · a DIAL recessed under the bezel with real indices (batons, lume dots,
       a minute track, a tapisserie grid, an LCD window);
     · HANDS that show THE IN-GAME TIME (CBZ.clock, core/daynight.js: the one clock), the
       seconds hand stepping once a real second on a quartz and sweeping on an
       automatic; a digital shows HH:MM on a seven-segment LCD with a blinking
       colon; lume and LCD glow come up at night;
     · a domed CRYSTAL that catches the light;
     · a STRAP swept round the MEASURED wrist: leather/rubber/nylon/resin
       tapering to a buckle and keeper on the inner wrist, or a link bracelet
       with grooved links, a raised centre row (gold on a two-tone) and a clasp.

   WHO WEARS WHAT (by role, rolled per body, never a menu): inmates a clear
   commissary digital (the only case a prison sells — nothing hides in it) or
   a black resin one; cops and guards a steel diver on rubber; SWAT, soldiers
   and athletes a chunky tactical digital; the protective detail black-dial
   steel; the warden a thin gold dress watch; money a two-tone or gold; old
   money a gold Day-Date, a Calatrava, a dress watch; civilians a mix of
   resin digitals, smartwatches, field watches and steel — or nothing. The
   bling watches (a Rolex / Patek / AP / RM in ped.valuables or your stash)
   OVERRIDE the role watch through CBZ.wristwatch.attach, the same wrist.

   WHERE IT SITS. Nothing is typed against one body: the forearm's real cross
   section is MEASURED at the watch line (whatever mesh character.js draws
   there — box or tube), the strap is swept round it with 1.5 mm of clearance.
   The HEAD is sized by the HAND, not by the arm (a 40 mm case is 40 mm at
   the scale the hand beside it is drawn): sized off the measured section it
   grew with every chunky forearm and every sleeve, to a dial as wide as the
   forearm. The head sits on the BACK of the wrist (outboard on a hanging
   arm), crown to the hand, and above the wrist crease so no hand pose ever
   reaches it. UNDER A SLEEVE the watch is worn on the wrist, not over the
   cloth: the strap wraps the real wrist inside the sleeve (hidden), and the
   head sits at the hem, sunk under the fabric's surface, so the lower part
   of the dial peeks out past the cuff and nothing floats over the fabric.
   First person: the arm down the lens is the body's arm (fphands poseArm),
   this watch included.

   COST. Geometry is shared (head per style, strap per style x wrist fit),
   materials are shared, a watch is two meshes (strap + head) using material
   groups — which also keeps pedinstance.js from pooling it (a multi-material
   mesh is an "attachment that draws itself", so a rare watch combo can never
   knock a whole body out of instancing). Mounted only within VIS_D of the
   camera, hands/crystal/LCD only within NEAR_D (or on you), the roster
   time-sliced. Past ~12 m a watch is under two pixels; it is not drawn.

   HOOK: character.js makeCharacter calls CBZ.wristwatch.fit(rig, c) once
   (the only line this file needs there). Everything else feature-detects.
   Pure geometry + slicing are exported on CBZ.wristwatch._test for
   tools/watch-check.mjs (plain node, no browser).
============================================================ */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis;
  const CBZ = root.CBZ = root.CBZ || {};
  const THREE = root.THREE;
  if (!THREE) return;
  if (CBZ.wristwatch && CBZ.wristwatch.version) return;

  const PI = Math.PI, TAU = PI * 2;
  const VIS_D = 12, NEAR_D = 2.4;             // metres from the camera
  const SLICE = 48;                            // roster records examined per frame
  const REF_HALF_WRIST = 0.030;                // the head is authored for a 60 mm wrist
  const CLEAR = 0.0015;                        // strap clearance off the skin, metres (x s)

  /* ------------------------------------------------------------ what it is made of
     ONE MATERIAL FOR EVERY WATCH. What a face of one is made of is in its corners: its colour, how much of a metal it is, how
     polished, whether it is painted from the sheet (assets/watches: every dial, bezel insert, strap, drawn by
     tools/watches/build-sheet.mjs), whether it glows at night. So a watch is one draw, and a shop window of them is one
     program. The metals are the jewelry's (entities/jewelry_kit.js: the same measured colours, the same lamps thrown back). */
  const lin = function (h) { const f = function (v) { v /= 255; return v < 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return [f(h >> 16 & 255), f(h >> 8 & 255), f(h & 255)]; };
  const raw = function (h) { return [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255]; };
  // [colour, metal, rough, off the sheet, glow]
  const FIN = {
    steel: [raw(0xc4c7cc), 1, 0.13], steelB: [raw(0xa6a9ae), 1, 0.36], gold: [raw(0xf2b04a), 1, 0.13], goldB: [raw(0xdd9e42), 1, 0.33],
    rose: [raw(0xec9874), 1, 0.14], roseB: [raw(0xd58a69), 1, 0.33], ice: [raw(0xf0f5ff), 0.62, 0.04], iceB: [raw(0xdfe4ea), 0.8, 0.16],
    black: [raw(0x1c1d21), 1, 0.22], blackB: [raw(0x17181b), 1, 0.42], ceramic: [lin(0x101114), 0, 0.08], carbon: [lin(0x1d1f23), 0, 0.30], carbonB: [lin(0x15171a), 0, 0.42],
    alu: [raw(0x33363b), 1, 0.34], aluB: [raw(0x2a2c31), 1, 0.45], resin: [lin(0x1d1e21), 0, 0.40], resinB: [lin(0x17181a), 0, 0.55], kid: [lin(0xd23a30), 0, 0.38], kidB: [lin(0xb82f27), 0, 0.5],
    clear: [lin(0xdfe8ee), 0, 0.10], clearB: [lin(0xcfdae2), 0, 0.2], lume: [lin(0xe4ecd4), 0, 0.6, 0, 1], red: [lin(0xd0281c), 0, 0.3], orange: [lin(0xef6a16), 0, 0.3], blue: [raw(0x1c3f94), 1, 0.18], white: [lin(0xf2f2ee), 0, 0.3], ink: [lin(0x17181a), 0, 0.3], sapphire: [lin(0x1d49a8), 0, 0.04],
    dark: [lin(0x0b0b0d), 0, 0.7], velvet: [lin(0xd8d2c4), 0, 0.95], glass: [lin(0x050607), 0, 0.05],
    face: [[1, 1, 1], 0, 0.34, 1], sunray: [[1, 1, 1], 0.55, 0.30, 1], insert: [[1, 1, 1], 0, 0.10, 1], plate: [[1, 1, 1], 1, 0.34, 1], lcd: [[1, 1, 1], 0, 0.22, 1], screen: [[1, 1, 1], 0, 0.05, 1, 0.8],
    leather: [[1, 1, 1], 0, 0.52, 1], cloth: [[1, 1, 1], 0, 0.9, 1], rubber: [[1, 1, 1], 0, 0.55, 1], links: [[1, 1, 1], 0.7, 0.34, 1],
  };
  // what each is where the sheet has not come (yet, or a page without pictures)
  const PLAIN = { brown: 0x5a3420, black: 0x1b1918, tan: 0xa8703f, croc: 0x1a1614, crocBrown: 0x4a2a1a, nylon: 0x565c40, navy: 0x25304a, rubber: 0x1a1b1d, resin: 0x1c1d20, kid: 0xd23a30, mesh: 0xc4c7cc, grey: 0x6a6c70, suede: 0x9a7a58, clear: 0xdfe8ee, sport: 0x202226, white: 0xe8e8e4 };
  const U = { night: { value: 0 }, sheet: { value: 0 } };
  let _M = null;
  function mats() {
    if (_M) return _M;
    const J = CBZ.jewel, seg = function (c, em) { const m = new THREE.MeshLambertMaterial({ color: c, emissive: em || 0, side: THREE.DoubleSide }); m._shared = true; return m; };
    const paint = function (sh) {
      sh.uniforms.wwNight = U.night; sh.uniforms.wwSheet = U.sheet;
      sh.vertexShader = "attribute vec4 wwFx;\nvarying vec4 vWw;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvWw = wwFx;");
      sh.fragmentShader = "uniform float wwNight;\nuniform float wwSheet;\nvarying vec4 vWw;\n" + sh.fragmentShader
        .replace("#include <map_fragment>", "\n\tfloat wwOn = vWw.z * wwSheet;\n\t#ifdef USE_MAP\n\tif (wwOn > 0.5) diffuseColor.rgb = texture2D(map, vMapUv).rgb;\n\t#endif")
        .replace("#include <color_fragment>", "\n\tif (wwOn < 0.5) diffuseColor.rgb *= vColor.rgb;")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vWw.y;")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vWw.x;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vWw.w * (wwOn > 0.5 ? diffuseColor.rgb : vec3(0.30, 0.95, 0.55) * wwNight);        // (a screen is always lit, lume after dark)")
        // (a black dial under glass is black, not grey: what is painted throws back little)
        .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n\tif (metalnessFactor < 0.5 && roughnessFactor > 0.2) { material.specularF90 = 0.5; }");
    };
    const make = function (name, o) {
      const m = new THREE.MeshStandardMaterial(Object.assign({ color: 0xffffff, vertexColors: true, metalness: 1, roughness: 1, envMapIntensity: 1.25 }, o || {}));
      m.onBeforeCompile = paint; m.customProgramCacheKey = function () { return "cbzWatch1"; }; m.name = name; m._shared = true; if (J && J.adopt) J.adopt(m);
      return m;
    };
    _M = {
      w: make("watch"), clear: make("watch-clear", { transparent: true, opacity: 0.5, depthWrite: false }),
      lcdSeg: seg(0x1a1f1a), screenSeg: seg(0xffffff, 0xdff4ff),
      // the crystal: nothing but what it throws back, over what is under it
      crystal: Object.assign(new THREE.MeshStandardMaterial({ color: 0x000000, metalness: 0, roughness: 0.03, envMapIntensity: 0.5, transparent: true, opacity: 0.03, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), { _shared: true, name: "watch-crystal" }),
    };
    if (J && J.mat) J.mat("steel"); if (J && J.adopt) J.adopt(_M.crystal);
    sheet();
    return _M;
  }
  /* THE SHEET is fetched when the first watch is made. Until it is here dials and straps are their plain colours. */
  let _sheet = 0;
  function sheet() {
    if (_sheet || typeof document === "undefined" || typeof Image === "undefined") return; _sheet = 1;
    const im = new Image(); im.decoding = "async";
    im.onload = function () {
      const t = new THREE.Texture(im); if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = CBZ.isMobileDevice ? 4 : 8; t.needsUpdate = true; t._shared = true; t.name = "watch-sheet";
      for (const m of [_M.w, _M.clear]) { m.map = t; m.needsUpdate = true; } _fpMat.forEach(function (v, m) { if (m === _M.w || m === _M.clear) { v.map = t; v.needsUpdate = true; } });
      U.sheet.value = 1; _sheet = 2; for (const f of WAIT.splice(0)) f();
    };
    im.onerror = function () { _sheet = 3; for (const f of WAIT.splice(0)) f(); };
    im.src = "assets/watches/" + (CBZ.isMobileDevice ? "sheet-s.jpg" : "sheet.jpg") + "?v=1";
  }
  const WAIT = [];
  function whenSheet(f) { mats(); if (_sheet >= 2 || !_sheet) f(); else WAIT.push(f); }

  /* ------------------------------------------------------------ styles
     R case radius, hc case height, hb bezel height (metres, real size); dialR: the dial, in R;
     m = [strap, case, bezel, dial, marks, accent]: what each is made of (FIN; a case and a bezel have a brushed half, name + "B").
     hands: baton | dauphine | sword | leaf | syringe | broad; hand, sec: their finishes. */
  const DIG = { digital: true, marks: "none", hands: "none", crown: "buttons" };
  const STYLES = {
    clear:      Object.assign({ shape: "cushion", R: 0.0178, hc: 0.0078, hb: 0.0020, bezel: "resin", dialR: 0.78, strap: "resin", tile: "clear", strapW: 0.018, lugs: "block", m: ["clear", "clear", "clear", "lcd", "ink", "steel"] }, DIG),
    resin:      Object.assign({ shape: "cushion", R: 0.0178, hc: 0.0078, hb: 0.0020, bezel: "resin", dialR: 0.78, strap: "resin", tile: "resin", strapW: 0.018, lugs: "block", m: ["rubber", "resin", "resin", "lcd", "ink", "steel"] }, DIG),
    kid:        Object.assign({ shape: "cushion", R: 0.0155, hc: 0.0070, hb: 0.0018, bezel: "resin", dialR: 0.78, strap: "resin", tile: "kid", strapW: 0.016, lugs: "block", m: ["rubber", "kid", "kid", "lcd", "ink", "steel"] }, DIG),
    tactical:   Object.assign({ shape: "cushion", R: 0.0232, hc: 0.0102, hb: 0.0040, bezel: "chunky", dialR: 0.70, strap: "rubber", tile: "sport", strapW: 0.022, lugs: "block", m: ["rubber", "resin", "resin", "lcd", "ink", "steelB"] }, DIG),
    smart:      Object.assign({ shape: "squircle", R: 0.0200, hc: 0.0092, hb: 0.0012, bezel: "none", dialR: 0.90, glow: true, strap: "rubber", tile: "rubber", strapW: 0.021, lugs: "block", m: ["rubber", "alu", "alu", "screen", "ink", "alu"] }, DIG, { crown: "smart" }),
    field:      { shape: "round", R: 0.0190, hc: 0.0078, hb: 0.0018, bezel: "smooth", brushed: true, dialR: 0.86, marks: "print", strap: "nylon", tile: "nylon", strapW: 0.020, lugs: "pair", crown: "crown", hands: "syringe", hand: "white", sec: "orange", m: ["cloth", "steelB", "steelB", "face", "lume", "steelB"] },
    pilot:      { shape: "round", R: 0.0210, hc: 0.0085, hb: 0.0018, bezel: "smooth", brushed: true, dialR: 0.88, marks: "print", strap: "leather", tile: "brown", strapW: 0.021, lugs: "pair", crown: "onion", hands: "sword", hand: "white", sec: "white", sweep: true, m: ["leather", "steelB", "steelB", "face", "lume", "steelB"] },
    steel:      { shape: "round", skip: [3], R: 0.0200, hc: 0.0082, hb: 0.0026, bezel: "smooth", dialR: 0.82, marks: "baton", strap: "oyster", strapW: 0.020, lugs: "pair", crown: "crown", hands: "baton", hand: "steel", sec: "steel", sweep: true, m: ["steel", "steel", "steel", "sunray", "steel", "steel"] },
    steelBlack: { shape: "round", skip: [3], R: 0.0200, hc: 0.0082, hb: 0.0026, bezel: "smooth", dialR: 0.82, marks: "baton", strap: "oyster", strapW: 0.020, lugs: "pair", crown: "crown", hands: "baton", hand: "steel", sec: "steel", sweep: true, m: ["steel", "steel", "steel", "face", "steel", "steel"] },
    diver:      { shape: "round", R: 0.0205, hc: 0.0088, hb: 0.0030, bezel: "dive", dialR: 0.76, marks: "dots", strap: "oyster", strapW: 0.020, lugs: "pair", crown: "guard", hands: "broad", hand: "steel", sec: "steel", sweep: true, m: ["steel", "steel", "insert", "face", "lume", "steel"] },
    diverBlue:  { shape: "round", R: 0.0205, hc: 0.0088, hb: 0.0030, bezel: "dive", dialR: 0.76, marks: "dots", strap: "oyster", strapW: 0.020, lugs: "pair", crown: "guard", hands: "broad", hand: "steel", sec: "orange", sweep: true, m: ["steel", "steel", "insert", "sunray", "lume", "steel"] },
    police:     { shape: "round", R: 0.0205, hc: 0.0088, hb: 0.0030, bezel: "dive", dialR: 0.76, marks: "dots", strap: "rubber", tile: "rubber", strapW: 0.020, lugs: "pair", crown: "guard", hands: "broad", hand: "blackB", sec: "red", m: ["rubber", "blackB", "insert", "face", "lume", "blackB"] },
    gmt:        { shape: "round", R: 0.0203, hc: 0.0085, hb: 0.0030, bezel: "dive", dialR: 0.77, marks: "dots", strap: "jubilee", strapW: 0.020, lugs: "pair", crown: "guard", hands: "broad", hand: "steel", sec: "steel", fourth: "red", sweep: true, m: ["steel", "steel", "insert", "face", "lume", "steel"] },
    chrono:     { shape: "round", R: 0.0205, hc: 0.0092, hb: 0.0028, bezel: "tachy", dialR: 0.80, marks: "baton", strap: "oyster", strapW: 0.020, lugs: "pair", crown: "chrono", hands: "baton", hand: "steel", sec: "red", sweep: true, m: ["steel", "steel", "insert", "face", "steel", "steel"] },
    mesh:       { shape: "round", R: 0.0195, hc: 0.0056, hb: 0.0014, bezel: "thin", dialR: 0.90, marks: "print", strap: "mesh", tile: "mesh", strapW: 0.020, lugs: "wire", crown: "crown", hands: "baton", hand: "ink", sec: "red", m: ["links", "steel", "steel", "face", "ink", "steel"] },
    moon:       { shape: "round", R: 0.0200, hc: 0.0070, hb: 0.0018, bezel: "thin", dialR: 0.88, marks: "print", strap: "leather", tile: "tan", strapW: 0.020, lugs: "pair", crown: "onion", hands: "leaf", hand: "blue", sec: "blue", sweep: true, m: ["leather", "rose", "rose", "face", "rose", "rose"] },
    tank:       { shape: "rect", R: 0.0162, hc: 0.0062, hb: 0.0012, bezel: "thin", dialR: 0.90, rt: 1.32, marks: "print", strap: "leather", tile: "croc", strapW: 0.0225, lugs: "bars", crown: "cabochon", hands: "sword", hand: "blue", sec: "none", m: ["leather", "gold", "gold", "face", "ink", "gold"] },
    twoTone:    { shape: "round", skip: [3], R: 0.0198, hc: 0.0082, hb: 0.0027, bezel: "fluted", dialR: 0.80, marks: "baton", strap: "jubilee", strapW: 0.020, lugs: "pair", crown: "crown", hands: "baton", hand: "gold", sec: "gold", sweep: true, m: ["steel", "steel", "gold", "sunray", "gold", "gold"] },
    gold:       { shape: "round", skip: [3], R: 0.0200, hc: 0.0085, hb: 0.0027, bezel: "fluted", dialR: 0.80, marks: "baton", strap: "president", strapW: 0.020, lugs: "pair", crown: "crown", hands: "baton", hand: "gold", sec: "gold", sweep: true, m: ["gold", "gold", "gold", "sunray", "gold", "gold"] },
    goldDress:  { shape: "round", R: 0.0190, hc: 0.0056, hb: 0.0013, bezel: "thin", dialR: 0.90, marks: "print", strap: "leather", tile: "croc", strapW: 0.019, lugs: "pair", crown: "crown", hands: "leaf", hand: "gold", sec: "gold", sweep: true, m: ["leather", "gold", "gold", "face", "gold", "gold"] },
    repeater:   { shape: "round", R: 0.0200, hc: 0.0082, hb: 0.0022, bezel: "thin", dialR: 0.88, marks: "print", strap: "leather", tile: "croc", strapW: 0.020, lugs: "pair", crown: "onion", hands: "leaf", hand: "blue", sec: "blue", sub: [0.44, 0.27], slide: true, sweep: true, m: ["leather", "rose", "rose", "face", "rose", "rose"] },
    bluewater:  { shape: "round", R: 0.0212, hc: 0.0085, hb: 0.0030, bezel: "fluted", dialR: 0.80, marks: "baton", strap: "oyster", strapW: 0.022, lugs: "pair", crown: "crown", hands: "dauphine", hand: "steel", sec: "gold", sub: [0.42, 0.30], sweep: true, m: ["steel", "steel", "gold", "sunray", "gold", "gold"] },
    patek:      { shape: "round", R: 0.0195, hc: 0.0058, hb: 0.0013, bezel: "thin", dialR: 0.90, marks: "baton", strap: "leather", tile: "crocBrown", strapW: 0.019, lugs: "pair", crown: "crown", hands: "dauphine", hand: "gold", sec: "gold", sub: [0.46, 0.22], sweep: true, m: ["leather", "gold", "gold", "sunray", "gold", "gold"] },
    iced:       { shape: "round", R: 0.0208, hc: 0.0088, hb: 0.0030, bezel: "pave", dialR: 0.76, marks: "stones", strap: "oyster", stones: true, strapW: 0.021, lugs: "pair", crown: "crown", hands: "baton", hand: "blue", sec: "blue", sweep: true, m: ["steel", "steel", "ice", "face", "ice", "ice"] },
    ap:         { shape: "round", skip: [3], R: 0.0205, hc: 0.0078, hb: 0.0024, bezel: "octagon", dialR: 0.78, marks: "baton", strap: "integrated", strapW: 0.026, lugs: "plate", crown: "crown", hands: "baton", hand: "steel", sec: "steel", sweep: true, m: ["steel", "steel", "steel", "sunray", "steel", "steel"] },
    rm:         { shape: "tonneau", R: 0.0210, hc: 0.0102, hb: 0.0022, bezel: "screws", dialR: 0.84, rt: 1.2, marks: "print", strap: "rubber", tile: "white", strapW: 0.022, lugs: "block", crown: "crown", hands: "sword", hand: "white", sec: "orange", sweep: true, m: ["rubber", "carbon", "carbon", "face", "steel", "roseB"] },
  };
  // the sheet: where each face and each strap is on it (tools/watches/build-sheet.mjs paints them in this order), in a square of 2048
  const TILES = ["clear", "resin", "kid", "tactical", "smart", "field", "pilot", "steel", "steelBlack", "diver", "diverBlue", "police", "gmt", "chrono", "mesh", "moon", "tank", "twoTone", "gold", "goldDress", "repeater", "bluewater", "patek", "iced", "ap", "rm"];
  const STRAPS = ["brown", "black", "tan", "croc", "crocBrown", "nylon", "navy", "rubber", "resin", "mesh", "kid", "sport", "white", "clear", "grey", "suede"];
  const SHEET = { size: 2048, face: 320, cols: 5, strapX: 1608, strapW: 104, strapPitch: 110, strapH: 500, strapRows: 4 };
  const _uv = [0, 0], _uv0 = [0, 0];      // (where on the sheet, for the corner being made: read at once)
  function faceUv(style) { const i = TILES.indexOf(style), S = STYLES[style], F = SHEET.face, half = S.R * (S.rt || 1.05); const cx = (i % SHEET.cols + 0.5) * F, cy = ((i / SHEET.cols | 0) + 0.5) * F, k = (F / 2 - 2) / half; return function (x, y) { _uv[0] = (cx - y * k) / SHEET.size; _uv[1] = 1 - (cy - x * k) / SHEET.size; return _uv; }; }
  // across: -1 .. 1; along: 0 at the lugs .. 1 at the buckle
  function strapUv(tile) { const i = Math.max(0, STRAPS.indexOf(tile)), x0 = SHEET.strapX + (i % 4) * SHEET.strapPitch, y0 = (i / 4 | 0) * (SHEET.strapH + 10) + 4; return function (a, l) { _uv[0] = (x0 + 2 + (a * 0.5 + 0.5) * (SHEET.strapW - 4)) / SHEET.size; _uv[1] = 1 - (y0 + 2 + Math.min(1, Math.max(0, l)) * (SHEET.strapH - 4)) / SHEET.size; return _uv; }; }
  // bling.js look key -> style
  const LOOK_STYLE = {
    watchSteel: "steel", watchSilver: "steel", watchGold: "gold", watchIced: "iced",
    watchRepeater: "repeater", watchBluewater: "bluewater",
    watchDiver: "diver", watchAP: "ap", watchPatek: "patek", watchRM: "rm",
    watchDigital: "resin", watchSport: "tactical", watchSmart: "smart", watchField: "field", watchPilot: "pilot", watchBlack: "steelBlack", watchBlue: "diverBlue",
    watchGMT: "gmt", watchChrono: "chrono", watchMesh: "mesh", watchMoon: "moon", watchTank: "tank", watchTwoTone: "twoTone", watchDress: "goldDress",
  };
  function styleKey(k) { return STYLES[k] ? k : (LOOK_STYLE[k] || null); }
  // which one a thing in the bag or on a shelf is, by its row in the catalogue or else by its name
  const NAMED = [[/richard|mille/i, "rm"], [/piguet|audemars|octagon/i, "ap"], [/patek|philippe/i, "patek"], [/iced|diamond/i, "iced"], [/rolex|gold/i, "gold"], [/omega/i, "diverBlue"], [/diver/i, "diver"], [/digital/i, "resin"], [/smart/i, "smart"], [/sport|shock/i, "tactical"], [/field|army/i, "field"], [/dress/i, "goldDress"]];
  function named(name, row) { const E = CBZ.cityEcon, it = row && row.blingLook ? row : E && E.ITEMS && E.ITEMS[name]; if (it && it.blingLook && styleKey(it.blingLook)) return styleKey(it.blingLook); for (const q of NAMED) if (q[0].test(name || "")) return q[1]; return "steel"; }

  /* ------------------------------------------------------------ geometry kit */
  /* The sheets a watch is laid out in (places, colours, finish, where on the sheet; and its triangles by slot) are kept from one to the
     next: `finish` copies out what there is and hands them back. Two open at once: the second has its own. */
  const SPARE = [];
  function sheets(n) { return { most: n, p: new Float64Array(n * 3), c: new Uint8Array(n * 3), x: new Uint8Array(n * 4), u: new Float32Array(n * 2), lists: [] }; }
  const byte = function (v) { return Math.max(0, Math.min(255, Math.round(v * 255))); };
  function List() { this.a = new Int32Array(768); this.n = 0; }
  List.prototype.tri = function (a, b, c) { if (this.n + 3 > this.a.length) { const o = new Int32Array(this.a.length * 2); o.set(this.a); this.a = o; } const A = this.a, n = this.n; A[n] = a; A[n + 1] = b; A[n + 2] = c; this.n = n + 3; };
  function Kit(fine) { const q = this.sheets = SPARE.pop() || sheets(2048); this.p = q.p; this.n = 0; this.slots = []; this.fine = fine !== false; this.uv = null; this.up = 0; this.turned = null;        // (up: how high all of it lies; turned: about +Z, [cos, sin])
    this.of("steel"); }
  // what is made from here on is made of this; uv(x, y, z): where on the sheet, for what is painted
  Kit.prototype.of = function (name, uv, plain) { const f = FIN[name] || FIN.steel; this.col = plain != null ? lin(plain) : f[0]; this.fx = [f[1], f[2], f[3] ? 1 : 0, f[4] || 0]; if (uv !== undefined) this.uv = uv; return this; };
  Kit.prototype.v = function (x, y, z, uv) {
    const t = this.turned, n = this.n++; let S = this.sheets; if (n === S.most) { const o = sheets(n * 2); o.p.set(S.p); o.c.set(S.c); o.x.set(S.x); o.u.set(S.u); o.lists = S.lists; this.sheets = S = o; this.p = o.p; }
    const q = uv || (this.fx[2] && this.uv ? this.uv(x, y, z) : _uv0), i = n * 3, j = n * 4, c = this.col, f = this.fx; S.u[n * 2] = q[0]; S.u[n * 2 + 1] = q[1];
    S.p[i] = t ? x * t[0] - y * t[1] : x; S.p[i + 1] = t ? x * t[1] + y * t[0] : y; S.p[i + 2] = z + this.up; S.c[i] = byte(c[0]); S.c[i + 1] = byte(c[1]); S.c[i + 2] = byte(c[2]); S.x[j] = byte(f[0]); S.x[j + 1] = byte(f[1]); S.x[j + 2] = byte(f[2]); S.x[j + 3] = byte(f[3]);
    return n;
  };
  Kit.prototype.list = function (slot) { let L = this.slots[slot]; if (!L) { L = this.slots[slot] = this.sheets.lists.pop() || new List(); L.n = 0; } return L; };
  // a quad a-b-c-d wound so its face normal agrees with (nx,ny,nz)
  Kit.prototype.quad = function (slot, a, b, c, d, nx, ny, nz) {
    const P = this.p, t = this.turned; if (t) { const n = nx * t[0] - ny * t[1]; ny = nx * t[1] + ny * t[0]; nx = n; }
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-30) {           // a-b-c degenerate: judge by a-c-d
      const wx = P[d * 3] - P[a * 3], wy = P[d * 3 + 1] - P[a * 3 + 1], wz = P[d * 3 + 2] - P[a * 3 + 2];
      fx = vy * wz - vz * wy; fy = vz * wx - vx * wz; fz = vx * wy - vy * wx;
    }
    const L = this.list(slot);
    if (fx * nx + fy * ny + fz * nz >= 0) { L.tri(a, b, c); L.tri(a, c, d); } else { L.tri(a, d, c); L.tri(a, c, b); }
  };
  // box on an arbitrary right-handed basis: centre c, unit axes u v w, half sizes
  Kit.prototype.box = function (slot, c, u, v, w, hu, hv, hw) {
    const self = this;
    const face = function (n, hn, t1, h1, t2, h2) {
      const q = [];
      const sg = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let i = 0; i < 4; i++) {
        q.push(self.v(
          c[0] + n[0] * hn + t1[0] * h1 * sg[i][0] + t2[0] * h2 * sg[i][1],
          c[1] + n[1] * hn + t1[1] * h1 * sg[i][0] + t2[1] * h2 * sg[i][1],
          c[2] + n[2] * hn + t1[2] * h1 * sg[i][0] + t2[2] * h2 * sg[i][1]));
      }
      self.quad(slot, q[0], q[1], q[2], q[3], n[0], n[1], n[2]);
    };
    const neg = function (a) { return [-a[0], -a[1], -a[2]]; };
    face(u, hu, v, hv, w, hw); face(neg(u), hu, v, hv, w, hw);
    face(v, hv, u, hu, w, hw); face(neg(v), hv, u, hu, w, hw);
    face(w, hw, u, hu, v, hv); face(neg(w), hw, u, hu, v, hv);
  };
  const EX = [1, 0, 0], EY = [0, 1, 0], EZ = [0, 0, 1];
  // a box lying on the dial plane pointing radially at clock angle th (12 = +X,
  // clockwise seen from +Z): radial half hr, tangential half ht, height half hz
  Kit.prototype.radialBox = function (slot, th, rMid, z, hr, ht, hz) {
    const u = [Math.cos(th), -Math.sin(th), 0], v = [Math.sin(th), Math.cos(th), 0];
    this.box(slot, [u[0] * rMid, u[1] * rMid, z], u, v, EZ, hr, ht, hz);
  };
  // cylinder along an axis (unit a, with a perpendicular basis p q), closed
  Kit.prototype.cyl = function (slot, c, a, p, q, r, hl, seg) {
    seg = seg || 10;
    const ring = function (self, sgn) {
      const ids = [];
      for (let k = 0; k < seg; k++) {
        const t = k / seg * TAU, cs = Math.cos(t) * r, sn = Math.sin(t) * r;
        ids.push(self.v(c[0] + a[0] * hl * sgn + p[0] * cs + q[0] * sn,
                        c[1] + a[1] * hl * sgn + p[1] * cs + q[1] * sn,
                        c[2] + a[2] * hl * sgn + p[2] * cs + q[2] * sn));
      }
      return ids;
    };
    const s0 = ring(this, -1), s1 = ring(this, 1), c0 = ring(this, -1), c1 = ring(this, 1);
    for (let k = 0; k < seg; k++) {
      const k1 = (k + 1) % seg, t = (k + 0.5) / seg * TAU;
      const n = [p[0] * Math.cos(t) + q[0] * Math.sin(t), p[1] * Math.cos(t) + q[1] * Math.sin(t), p[2] * Math.cos(t) + q[2] * Math.sin(t)];
      this.quad(slot, s0[k], s0[k1], s1[k1], s1[k], n[0], n[1], n[2]);
    }
    const m0 = this.v(c[0] - a[0] * hl, c[1] - a[1] * hl, c[2] - a[2] * hl);
    const m1 = this.v(c[0] + a[0] * hl, c[1] + a[1] * hl, c[2] + a[2] * hl);
    for (let k = 0; k < seg; k++) {
      const k1 = (k + 1) % seg;
      this.quad(slot, m0, c0[k], c0[k1], m0, -a[0], -a[1], -a[2]);
      this.quad(slot, m1, c1[k], c1[k1], m1, a[0], a[1], a[2]);
    }
  };
  /* LATHE about +Z. profile = [[r, z, ripple?], ...] walked bottom-centre ->
     outward -> up -> inward (outward-facing by construction). shape(th) scales
     the radius per angle (cushion / tonneau / octagon). A repeated profile
     point makes a hard edge. flat: faceted columns (the octagon). */
  Kit.prototype.lathe = function (slot, profile, seg, shape, opts) {
    opts = opts || {};
    const phase = opts.phase || 0, flat = !!opts.flat, ripN = opts.ripN || 0, ox = opts.at ? opts.at[0] : 0, oy = opts.at ? opts.at[1] : 0;
    const rad = function (th, pr) {
      let f = shape ? shape(th) : 1;
      if (pr[2] && ripN) f *= 1 + pr[2] * Math.cos(th * ripN);
      return pr[0] * f;
    };
    const cols = flat ? seg * 2 : seg;
    const angle = function (col) { return phase + (flat ? (((col >> 1) + (col & 1)) / seg) : (col / seg)) * TAU; };
    const from = this.n;      // (a ring after the other, `cols` corners each)
    for (let j = 0; j < profile.length; j++) {
      const pr = profile[j];
      for (let col = 0; col < cols; col++) {
        const th = angle(col), r = rad(th, pr);
        this.v(ox + Math.cos(th) * r, oy - Math.sin(th) * r, pr[1]);
      }
    }
    for (let j = 0; j + 1 < profile.length; j++) {
      const A = from + j * cols, B = A + cols;
      const dr = profile[j + 1][0] - profile[j][0], dz = profile[j + 1][1] - profile[j][1];
      if (Math.abs(dr) < 1e-12 && Math.abs(dz) < 1e-12) continue;   // the hard-edge duplicate
      for (let k = 0; k < seg; k++) {
        const c0 = flat ? 2 * k : k, c1 = flat ? 2 * k + 1 : (k + 1) % seg;
        const th = phase + (k + 0.5) / seg * TAU;
        // intended normal: rotate the profile tangent (dr, dz) by -90° in (r, z)
        const nr = dz, nz = -dr;
        const rx = Math.cos(th), ry = -Math.sin(th);
        this.quad(slot, A + c0, A + c1, B + c1, B + c0, rx * nr, ry * nr, nz);
      }
    }
  };
  /* a rounded block, as a watchmaker leaves one: centre c, right-handed unit axes u v w, half sizes; its top edges cut at 45 degrees
     by b (the cut in finish `cut`), its underside only if asked for */
  Kit.prototype.block = function (slot, c, u, v, w, hu, hv, hw, b, cut, under) {
    const col = this.col, fx = this.fx, x = w[0], y = w[1], z = w[2], hb = hw - b, ub = hu - b, vb = hv - b;
    const at = (a, d, e) => this.v(c[0] + u[0] * a + v[0] * d + w[0] * e, c[1] + u[1] * a + v[1] * d + w[1] * e, c[2] + u[2] * a + v[2] * d + w[2] * e);
    this.quad(slot, at(-hu + b, -hv + b, hw), at(ub, -hv + b, hw), at(ub, vb, hw), at(-hu + b, vb, hw), x, y, z);
    if (cut) this.of(cut);
    for (let s = -1; s < 2; s += 2) {
      if (b > 0) {
        this.quad(slot, at(s * hu, -hv, hb), at(s * hu, hv, hb), at(s * ub, vb, hw), at(s * ub, -hv + b, hw), u[0] * s + x, u[1] * s + y, u[2] * s + z);
        this.quad(slot, at(-hu, s * hv, hb), at(hu, s * hv, hb), at(ub, s * vb, hw), at(-hu + b, s * vb, hw), v[0] * s + x, v[1] * s + y, v[2] * s + z);
      }
      this.quad(slot, at(s * hu, -hv, -hw), at(s * hu, hv, -hw), at(s * hu, hv, hb), at(s * hu, -hv, hb), u[0] * s, u[1] * s, u[2] * s);
      this.quad(slot, at(-hu, s * hv, -hw), at(hu, s * hv, -hw), at(hu, s * hv, hb), at(-hu, s * hv, hb), v[0] * s, v[1] * s, v[2] * s);
    }
    if (under) this.quad(slot, at(-hu, -hv, -hw), at(hu, -hv, -hw), at(hu, hv, -hw), at(-hu, hv, -hw), -x, -y, -z);
    this.col = col; this.fx = fx;
  };
  Kit.prototype.now = function () { return [this.col, this.fx]; };
  Kit.prototype.back = function (s) { this.col = s[0]; this.fx = s[1]; };
  // strips of one lathe, each smooth in itself and sharp against the next: { f: finish, p: [[r, z, ripple?], ...], flat, n }
  Kit.prototype.turn = function (slot, strips, seg, shape) {
    for (const s of strips) if (s) { this.of(s.f, s.uv, s.plain); this.lathe(slot, this.fine || s.p.length < 4 ? s.p : [s.p[0], s.p[s.p.length >> 1], s.p[s.p.length - 1]], s.n || seg, s.round ? null : shape, { flat: s.flat, ripN: s.rip || 0, phase: s.phase || 0 }); }
  };
  /* a brilliant: a table, a ring of facets down to the girdle; c its girdle's middle, r its radius; n axes in the dial's plane or of (u, v, w) */
  Kit.prototype.stone = function (slot, c, u, v, w, r, sides) {
    const self = this, at = function (a, d, e) { return self.v(c[0] + u[0] * a + v[0] * d + w[0] * e, c[1] + u[1] * a + v[1] * d + w[1] * e, c[2] + u[2] * a + v[2] * d + w[2] * e); }, h = r * 0.42, k = r * 0.56;
    for (let i = 0; i < sides; i++) {
      const a = (i + 0.5) / sides * TAU, b = (i + 1.5) / sides * TAU, m = (a + b) / 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), n = [0, 1, 2].map(function (j) { return u[j] * Math.cos(m) + v[j] * Math.sin(m) + w[j]; });
      this.quad(slot, at(ca * r, sa * r, 0), at(cb * r, sb * r, 0), at(cb * k, sb * k, h), at(ca * k, sa * k, h), n[0], n[1], n[2]);
      const t = at(0, 0, h); this.quad(slot, t, at(ca * k, sa * k, h), at(cb * k, sb * k, h), t, w[0], w[1], w[2]);
    }
  };
  /* ONE DRAW, or two where part of it is glass-clear: the opaque slots, then the clear. userData.slots: where each slot's
     triangles are (tools/watch-check.mjs). names: what each slot is made of. */
  function finish(kit, names, glass) {
    const g = new THREE.BufferGeometry(), at = {}, n = kit.n, S = kit.sheets, isClear = function (s) { return !!names && names[s] === "clear"; };
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(S.p.subarray(0, n * 3)), 3));
    g.setAttribute("color", new THREE.BufferAttribute(S.c.slice(0, n * 3), 3, true)); g.setAttribute("wwFx", new THREE.BufferAttribute(S.x.slice(0, n * 4), 4, true)); g.setAttribute("uv", new THREE.BufferAttribute(S.u.slice(0, n * 2), 2));
    let all = 0, m = 0; for (const L of kit.slots) if (L) all += L.n; const idx = n > 65535 ? new Uint32Array(all) : new Uint16Array(all);
    for (let pass = 0; pass < (glass ? 3 : 2); pass++) {
      const start = m;
      for (let s = 0; s < kit.slots.length; s++) { const L = kit.slots[s]; if (!L || (s === glass ? 2 : isClear(s) ? 1 : 0) !== pass) continue; at[s] = { start: m, count: L.n }; for (let i = 0; i < L.n; i++) idx[m++] = L.a[i]; }
      if (m > start) g.addGroup(start, m - start, pass);
    }
    for (const L of kit.slots) if (L) S.lists.push(L); kit.slots = []; kit.sheets = kit.p = null; if (SPARE.length < 2) SPARE.push(S);
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere(); g._shared = true; g.userData.slots = at;
    return g;
  }

  // case outline scalers (radius multiplier per clock angle, 12 = +X)
  function superEllipse(n, sx, sy) {
    return function (th) {
      const c = Math.abs(Math.cos(th)) / (sx || 1), s = Math.abs(Math.sin(th)) / (sy || 1);
      return 1 / Math.pow(Math.pow(c, n) + Math.pow(s, n), 1 / n);
    };
  }
  const SHAPES = {
    round: null,
    cushion: superEllipse(4.2),
    squircle: superEllipse(5.0, 1.0, 0.86),        // taller along 12-6, like the real thing
    tonneau: superEllipse(3.0, 1.12, 0.86),
    rect: superEllipse(14, 1.16, 0.84),
  };

  /* ------------------------------------------------------------ the head
     fine: on a wrist beside him, in his hand, in a case before him; otherwise across the shop: a tenth of the triangles, the
     same outline, what is applied to the dial only painted on it. */
  const SL = { strap: 0, case: 1, bezel: 2, dial: 3, marks: 4, accent: 5 };
  const _headGeo = Object.create(null);
  function dialZ(S) { return S.hc + S.hb - (S.bezel === "none" ? 0.0004 : S.digital ? 0.0012 : 0.0019); }
  function dialRad(S) { return S.R * S.dialR; }
  // the marks laid on a dial, in its radius: [from, to, half width] (the sheet has them painted in the same places)
  function markAt(S, i) { return S.marks === "dots" ? (i === 0 ? [0.66, 0.92, 0.105] : i % 3 === 0 ? [0.66, 0.92, 0.055] : [0.72, 0.90, 0.09]) : S.thinMarks ? [i % 3 ? 0.78 : 0.74, 0.92, 0.016] : [i % 3 ? 0.71 : 0.66, 0.90, i % 3 ? 0.030 : 0.034]; }
  function buildHead(k, style) {
    const S = STYLES[style], fine = k.fine, R = S.R, hc = S.hc, hb = S.hb, shape = SHAPES[S.shape], seg = fine ? (shape ? 56 : 60) : 16, zD = dialZ(S), Rd = dialRad(S), top = hc + hb;
    if (k.tiny) {       // (from the other end of a shop: its outline and its face)
      const f = S.bezel === "dive" || S.bezel === "tachy" ? "insert" : S.bezel === "none" ? "glass" : S.m[2] === "insert" ? S.m[1] : S.m[2];
      k.turn(SL.case, [{ f: S.m[1], p: [[R, 0.001], [R, hc + hb * 0.5]] }, { f: f, p: [[R, hc + hb * 0.5], [Rd, top]], uv: f === "insert" ? faceUv(style) : null, plain: f === "insert" ? 0x101216 : null }, { f: S.m[3], p: [[Rd, top], [0, top]], uv: faceUv(style), plain: PLAIN_DIAL[style] }], 10, shape);
      return;
    }
    const cs = S.m[1], cB = cs + "B", bz = S.m[2] === "insert" ? cs : S.m[2], bB = FIN[bz + "B"] ? bz + "B" : bz, uv = faceUv(style), lip = Math.max(Rd + 0.0003, R * Math.min(0.92, S.dialR + 0.045)), flat = { uv: uv, plain: PLAIN_DIAL[style] };
    // CASE: its back, a bevel, the flank, the polished shoulder the bezel sits in
    k.turn(SL.case, [
      { f: cB, p: [[0, 0], [0.86 * R, 0]] }, { f: cs, p: [[0.86 * R, 0], [0.965 * R, 0.0010], [R, 0.0022]] },
      { f: S.brushed || S.bezel === "octagon" || S.bezel === "dive" ? cB : cs, p: [[R, 0.0022], [R, hc - 0.0011]] }, { f: cs, p: [[R, hc - 0.0011], [0.992 * R, hc - 0.0004], [0.965 * R, hc]] },
    ].slice(fine ? 0 : 1), seg, shape);
    // BEZEL
    const t = S.bezel, inner = { f: bz, p: [[0.86 * R, top - 0.0001], [lip, top - 0.0006], [lip, zD + 0.0006]] };
    if (t === "fluted") {
      const N = fine ? 72 : 36;
      k.turn(SL.bezel, [{ f: bz, p: [[0.965 * R, hc], [0.985 * R, hc + 0.0002], [0.985 * R, hc + hb * 0.26]] }], seg, shape);
      k.of(bz); flutes(k, SL.bezel, N, [0.985 * R, hc + hb * 0.26], [0.875 * R, top - 0.0001], 0.018 * R * (72 / N));
      k.turn(SL.bezel, [{ f: bz, p: [[0.875 * R, top - 0.0001], [0.85 * R, top], [lip, top - 0.0007], [lip, zD + 0.0006]] }], seg, shape);
    } else if (t === "dive" || t === "tachy") {
      const grip = t === "dive";
      if (grip) k.turn(SL.bezel, [{ f: cs, p: [[0.99 * R, hc], [1.022 * R, hc + hb * 0.12, 0.010], [1.022 * R, hc + hb * 0.72, 0.010], [0.985 * R, top - 0.0002, 0.004], [0.965 * R, top - 0.0002]], n: fine ? 180 : 20, rip: fine ? 60 : 0 }], seg, shape);
      else k.turn(SL.bezel, [{ f: cs, p: [[0.965 * R, hc], [0.99 * R, hc + hb * 0.5], [0.965 * R, top - 0.0001]] }], seg, shape);
      k.turn(SL.bezel, [{ f: "insert", p: [[0.965 * R, top - 0.0002], [0.95 * R, top], [lip + 0.0006, top + 0.0002]], uv: uv, plain: 0x101216 }, { f: cs, p: [[lip + 0.0006, top + 0.0002], [lip, top - 0.0003], [lip, zD + 0.0007]] }], seg, shape);
      if (grip) { k.of("lume"); k.cyl(SL.marks, [(0.965 * R + lip) / 2 + 0.0004, 0, top + 0.00022], EZ, EX, EY, 0.0006, 0.00012, fine ? 12 : 6); }
    } else if (t === "octagon") {
      const oc = 1 / Math.cos(PI / 8);
      k.turn(SL.bezel, [
        { f: cs, p: [[0.93 * R * oc, hc - 0.0002], [0.97 * R * oc, hc + 0.0003]], flat: true, n: 8, phase: PI / 8 }, { f: cB, p: [[0.97 * R * oc, hc + 0.0003], [0.97 * R * oc, hc + hb * 0.62]], flat: true, n: 8, phase: PI / 8 },
        { f: cs, p: [[0.97 * R * oc, hc + hb * 0.62], [0.925 * R * oc, top]], flat: true, n: 8, phase: PI / 8 }], 8, null);
      k.of("plate", uv, 0xa6a9ae); eightRing(k, SL.bezel, 0.925 * R * oc, 0.835 * R, top, PI / 8);
      k.turn(SL.bezel, [{ f: cs, p: [[0.835 * R, top], [lip, top - 0.0004], [lip, zD + 0.0006]] }], seg, null);
      if (fine) for (let i = 0; i < 8; i++) {           // the eight screws, white gold in the steel, their slots in a line round it
        const th = PI / 8 + i / 8 * TAU, r = 0.905 * R, c = [Math.cos(th) * r, -Math.sin(th) * r, top + 0.00012];
        k.of("steel"); k.cyl(SL.accent, c, EZ, EX, EY, 0.00105, 0.00016, 6); k.of("dark"); k.box(SL.accent, [c[0], c[1], top + 0.0003], [Math.sin(th), Math.cos(th), 0], [-Math.cos(th), Math.sin(th), 0], EZ, 0.0008, 0.00012, 0.00002);
      }
    } else if (t === "screws") {
      k.turn(SL.bezel, [{ f: bB, p: [[0.965 * R, hc], [0.975 * R, hc + 0.0003], [0.975 * R, top - 0.0004]] }, { f: bz, p: [[0.975 * R, top - 0.0004], [0.955 * R, top]] }, { f: bB, p: [[0.955 * R, top], [lip + 0.0004, top]] }, { f: S.m[5], p: [[lip + 0.0004, top], [lip, top - 0.0003], [lip * 0.97, zD + 0.0008]] }], seg, shape);
      if (fine) for (let i = 0; i < 8; i++) {
        const th = PI / 8 + i / 8 * TAU, r = 0.915 * R * (shape ? shape(th) : 1), c = [Math.cos(th) * r, -Math.sin(th) * r, top + 0.0001];
        k.of("steel"); k.cyl(SL.accent, c, EZ, EX, EY, 0.0009, 0.0002, 10); k.of("dark"); for (const a of [0.4, 0.4 + PI / 2]) k.box(SL.accent, [c[0], c[1], top + 0.00031], [Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], EZ, 0.0006, 0.0001, 0.00002);
      }
    } else if (t === "pave") {
      k.turn(SL.bezel, [{ f: cs, p: [[0.965 * R, hc], [0.985 * R, hc + hb * 0.3], [0.97 * R, top - 0.0004], [lip + 0.0002, top - 0.0003], [lip, zD + 0.0006]] }], seg, shape);
      k.of("ice"); const N = fine ? 38 : 19, r = (0.965 * R + lip) / 2; for (let i = 0; i < N; i++) { const th = i / N * TAU, a = [Math.cos(th), -Math.sin(th), 0], b = [Math.sin(th), Math.cos(th), 0]; k.stone(SL.accent, [a[0] * r, a[1] * r, top - 0.0004], a, b, EZ, Math.min((0.965 * R - lip) / 2, PI * r / N) * 0.98, fine ? 8 : 5); }
    } else if (t === "none") {      // a smartwatch: the glass runs to the edge and round it
      k.turn(SL.bezel, [{ f: "glass", p: [[0.965 * R, hc], [0.945 * R, top - 0.0003], [0.90 * R, top], [Rd, top]] }], seg, shape);
    } else if (t === "chunky") {
      k.turn(SL.bezel, [{ f: cB, p: [[0.965 * R, hc], [1.03 * R, hc + hb * 0.25], [1.03 * R, hc + hb * 0.6]] }, { f: cs, p: [[1.03 * R, hc + hb * 0.6], [0.99 * R, top]] }, { f: cB, p: [[0.99 * R, top], [0.80 * R, top]] }, { f: cs, p: [[0.80 * R, top], [Rd, zD + 0.0003]] }], seg, shape);
      if (fine) for (let i = 0; i < 4; i++) { const th = PI / 4 + i * PI / 2, r = 0.90 * R * shape(th); k.of("steelB"); k.cyl(SL.accent, [Math.cos(th) * r, -Math.sin(th) * r, top + 0.0002], EZ, EX, EY, 0.0011, 0.0003, 8); }
    } else if (t === "resin") {
      k.turn(SL.bezel, [{ f: cs, p: [[0.965 * R, hc], [0.965 * R, hc + hb * 0.45], [0.93 * R, top], [0.86 * R, top]] }, { f: cB, p: [[0.86 * R, top], [Rd, zD + 0.0002]] }], seg, shape);
    } else {
      const thin = t === "thin", f = S.brushed ? bB : bz;
      k.turn(SL.bezel, [{ f: f, p: thin ? [[0.965 * R, hc], [0.975 * R, hc + hb * 0.35], [0.962 * R, hc + hb * 0.8], [0.94 * R, top], [lip, top - 0.0003]] : [[0.965 * R, hc], [0.982 * R, hc + hb * 0.25], [0.972 * R, hc + hb * 0.6], [0.94 * R, hc + hb * 0.9], [0.905 * R, top], [lip, top - 0.0005]] }, { f: bz, p: [[lip, top - (thin ? 0.0003 : 0.0005)], [lip, zD + 0.0005]] }], seg, shape);
    }
    // the ring between glass and dial, with the minutes on it, and the DIAL
    const dShape = S.shape === "round" ? null : shape, fd = S.m[3];
    if (S.digital) k.turn(SL.dial, [Object.assign({ f: fd, p: [[Rd + 0.0004, zD], [0, zD]] }, flat)], seg, dShape);
    else k.turn(SL.dial, [Object.assign({ f: fd === "sunray" ? "face" : fd, p: [[lip, zD + 0.0009], [Rd, zD]] }, flat), Object.assign({ f: fd, p: [[Rd, zD], [0, zD]] }, flat)], seg, dShape);
    // WHAT IS LAID ON IT
    if (fine && S.marks === "baton") for (let i = 0; i < 12; i++) {
      if (S.sub && i === 6 || S.skip && S.skip.indexOf(i) >= 0) continue;
      const m = markAt(S, i), th = i / 12 * TAU, mid = Rd * (m[0] + m[1]) / 2, hr = Rd * (m[1] - m[0]) / 2, w = Rd * m[2];
      for (const o of i === 0 ? [-1.25, 1.25] : [0]) { const u = [Math.cos(th), -Math.sin(th), 0], v = [Math.sin(th), Math.cos(th), 0]; k.of(S.m[4]); k.block(SL.marks, [u[0] * mid + v[0] * o * w, u[1] * mid + v[1] * o * w, zD + 0.00022], u, v, EZ, hr, w, 0.00022, w * 0.62); }
    } else if (fine && S.marks === "dots") for (let i = 0; i < 12; i++) {
      const m = markAt(S, i), th = i / 12 * TAU, mid = Rd * (m[0] + m[1]) / 2, u = [Math.cos(th), -Math.sin(th), 0], v = [Math.sin(th), Math.cos(th), 0], hr = Rd * (m[1] - m[0]) / 2, w = Rd * m[2];
      if (S.date === i || (S.date == null && i === 3)) continue;
      if (i === 0) for (const q of [[S.m[5], 1, 0.0002], ["lume", 0.74, 0.00036]]) { k.of(q[0]); wedge(k, SL.marks, u, v, mid, hr * q[1], w * q[1], zD, zD + q[2]); }
      else if (i % 3 === 0) { k.of(S.m[5]); k.block(SL.marks, [u[0] * mid, u[1] * mid, zD + 0.00016], u, v, EZ, hr, w, 0.00016, 0.00008); k.of("lume"); k.block(SL.marks, [u[0] * mid, u[1] * mid, zD + 0.00033], u, v, EZ, hr * 0.84, w * 0.7, 0.00004, 0); }
      else { k.of(S.m[5]); k.cyl(SL.marks, [u[0] * mid, u[1] * mid, zD + 0.00015], EZ, EX, EY, w, 0.00015, 16); k.of("lume"); k.cyl(SL.marks, [u[0] * mid, u[1] * mid, zD + 0.00032], EZ, EX, EY, w * 0.76, 0.00003, 16); }
    } else if (S.marks === "stones") { k.of("ice"); for (let i = 0; i < 12; i++) { const th = i / 12 * TAU, a = [Math.cos(th), -Math.sin(th), 0], b = [Math.sin(th), Math.cos(th), 0]; k.stone(SL.marks, [a[0] * Rd * 0.80, a[1] * Rd * 0.80, zD + 0.0001], a, b, EZ, Rd * 0.075, fine ? 8 : 4); } }
    if (S.sub && fine) { k.of(S.m[5]); k.lathe(SL.accent, [[Rd * S.sub[1] * 1.06, zD], [Rd * S.sub[1] * 1.04, zD + 0.00016], [Rd * S.sub[1] * 0.98, zD + 0.00004]], 32, null, { at: [-Rd * S.sub[0], 0] }); }
    if (S.slide) { k.of(cs); k.block(SL.case, [0, R + 0.0004, hc * 0.48], EX, EZ, EY, 0.0061, 0.00125, 0.0008, 0.0004); }        // (the slide that sets it chiming, opposite the crown)
    // LUGS
    const sw = S.strapW / 2;
    if (S.lugs === "pair" || S.lugs === "bars") for (const sg of [-1, 1]) for (const side of [-1, 1]) {
      const bars = S.lugs === "bars"; if (bars && sg < 0) continue;
      const w = bars ? 0.0014 : 0.00125, y = side * (sw + w + 0.0001), x0 = R * (bars ? 1.24 : 0.70), x1 = R * (bars ? 1.24 : 1) + (bars ? 0.0050 : 0.0062);
      lug(k, SL.case, bars ? -x1 : sg * x0, sg * x1, y, w, hc, cs, S.brushed || S.bezel === "dive" ? cB : bars ? cs : cB, fine ? (bars ? 10 : 7) : 2, bars);
    } else if (S.lugs === "wire") for (const sg of [-1, 1]) { k.of(cs); k.cyl(SL.case, [sg * (R + 0.0022), 0, hc * 0.4], EY, EX, EZ, 0.0011, sw + 0.0012, fine ? 10 : 5); for (const side of [-1, 1]) k.box(SL.case, [sg * (R + 0.0002), side * (sw + 0.0006), hc * 0.4], EX, EY, EZ, 0.0026, 0.0006, 0.0011); }
    else for (const sg of [-1, 1]) {
      const plate = S.lugs === "plate", x0 = R * 0.72, x1 = R * (shape ? shape(0) : 1) + (plate ? 0.0030 : 0.0018), hw = sw + (plate ? -0.0008 : 0.0012), z1 = hc * (plate ? 0.88 : 0.80);
      k.of(plate ? cB : cs); slab(k, SL.case, sg * x0, sg * x1, hw * (plate ? 1.0 : 1.06), hw * (plate ? 0.94 : 1), z1, plate ? hc * 0.70 : hc * 0.66, 0.0006, cs);
    }
    // CROWN at 3 (toward the hand, -Y), or pushers / a smartwatch's crown and button
    const ry = R * (shape ? shape(-PI / 2) : 1), knob = function (x, r, len, f) { k.of(f || cs); crown(k, SL.case, [x, -ry, hc * 0.5], r, len, fine ? 18 : 0); };
    if (S.crown === "crown") knob(0, 0.0026, 0.0032);
    else if (S.crown === "onion") knob(0, 0.0031, 0.0036);
    else if (S.crown === "cabochon") { knob(0, 0.0018, 0.0024); k.of("sapphire"); k.cyl(SL.accent, [0, -ry - 0.0028, hc * 0.5], [0, -1, 0], EX, EZ, 0.0012, 0.0006, 8); }
    else if (S.crown === "guard") { knob(0, 0.0030, 0.0034); for (const s2 of [-1, 1]) { k.of(cB); k.block(SL.case, [s2 * 0.0047, -(R + 0.0006), hc * 0.5], EX, EZ, [0, -1, 0], 0.0014, hc * 0.30, 0.0016, 0.0006, cs); } }
    else if (S.crown === "chrono") { knob(0, 0.0027, 0.0032); for (const s2 of [-1, 1]) { const th = s2 * 0.48, d = [Math.sin(th), -Math.cos(th), 0], q = [Math.cos(th), Math.sin(th), 0], c = function (l) { return [d[0] * l, d[1] * l, hc * 0.5]; }; k.of(cs); k.cyl(SL.case, c(R + 0.0008), d, q, EZ, 0.0011, 0.0014, fine ? 12 : 5); k.cyl(SL.case, c(R + 0.0028), d, q, EZ, 0.0017, 0.0007, fine ? 14 : 5); } }
    else if (S.crown === "buttons") for (const sx of [-1, 1]) for (const sy of [-1, 1]) { k.of(S.m[5]); k.block(SL.accent, [sx * R * 0.45, sy * (R * (shape ? shape(PI / 2) : 1) + 0.0008), hc * 0.5], EX, EZ, [0, sy, 0], 0.0019, 0.0013, 0.0012, 0.0005); }
    else if (S.crown === "smart") { knob(R * 0.30, 0.0032, 0.0022); k.of(cB); k.block(SL.accent, [-R * 0.34, -(ry + 0.0002), hc * 0.55], EX, EZ, [0, -1, 0], 0.0046, 0.0012, 0.0007, 0.0004); }
  }
  // what a dial's own colour is without its picture
  const PLAIN_DIAL = { clear: 0xa8b098, resin: 0xa8b098, kid: 0xa8b098, tactical: 0x9aa48c, smart: 0x050607, field: 0x1d2119, pilot: 0x15161a, steel: 0xd8dcdf, steelBlack: 0x121316, diver: 0x0f1114, diverBlue: 0x16356e, police: 0x101113, gmt: 0x0f1013, chrono: 0xeeeeea, mesh: 0xf0f0ec, moon: 0xf1ebde, tank: 0xf2ecdc, twoTone: 0xd9b878, gold: 0xd9b36a, goldDress: 0xf2eee2, repeater: 0xf3f0e8, bluewater: 0x1a4a9a, patek: 0xe8dcc0, iced: 0xdfe6ee, ap: 0x23406e, rm: 0x16181b };
  // flutes: N prisms round a slope, from its foot to its head
  function flutes(k, slot, N, a, b, d) {
    for (let i = 0; i < N; i++) { const t0 = i / N * TAU, t1 = (i + 0.5) / N * TAU, t2 = (i + 1) / N * TAU, P = function (t, r, z) { return k.v(Math.cos(t) * r, -Math.sin(t) * r, z); };
      for (const q of [[t0, t1, 0], [t1, t2, 1]]) { const ra = q[2] ? a[0] : a[0] - d, rb = q[2] ? a[0] - d : a[0], sa = q[2] ? b[0] : b[0] - d * 0.5, sb = q[2] ? b[0] - d * 0.5 : b[0], m = (q[0] + q[1]) / 2; k.quad(slot, P(q[0], ra, a[1]), P(q[1], rb, a[1]), P(q[1], sb, b[1]), P(q[0], sa, b[1]), Math.cos(m), -Math.sin(m), 1); } }
  }
  // a flat ring, eight-sided outside, round inside
  function eightRing(k, slot, r8, r0, z, ph) {
    const N = 48, out = function (t) { const e = ((t - ph) % (PI / 4) + PI / 4) % (PI / 4) - PI / 8; return r8 * Math.cos(PI / 8) / Math.cos(e); };
    for (let i = 0; i < N; i++) { const a = ph + i / N * TAU, b = ph + (i + 1) / N * TAU, P = function (t, r) { return k.v(Math.cos(t) * r, -Math.sin(t) * r, z); }; k.quad(slot, P(a, out(a)), P(b, out(b)), P(b, r0), P(a, r0), 0, 0, 1); }
  }
  // the triangle at twelve on a diver's dial
  function wedge(k, slot, u, v, mid, hr, w, z0, z1) {
    const q = [[hr, w], [hr, -w], [-hr, 0]], P = function (i, z) { const a = q[i]; return k.v(u[0] * (mid + a[0]) + v[0] * a[1], u[1] * (mid + a[0]) + v[1] * a[1], z); }, a = P(0, z1); k.quad(slot, a, P(1, z1), P(2, z1), a, 0, 0, 1);
    for (let i = 0; i < 3; i++) { const j = (i + 1) % 3, m = [q[i][0] + q[j][0], q[i][1] + q[j][1]]; k.quad(slot, P(i, z0), P(j, z0), P(j, z1), P(i, z1), u[0] * m[0] + v[0] * m[1], u[1] * m[0] + v[1] * m[1], 0); }
  }
  /* a horn from the case down to the wrist: x0 in the case, x1 its tip; its top in `f`, its cut edges and sides polished */
  function lug(k, slot, x0, x1, y, w, hc, pol, f, n, bars) {
    const b = 0.00035, secs = []; for (let i = 0; i <= n; i++) {
      const t = i / n, e = bars ? Math.abs(t * 2 - 1) : t, z1 = bars ? hc - 0.0003 - (hc * 0.42) * Math.pow(e, 5) : hc * 0.90 - (hc * 0.90 - 0.0030) * Math.pow(e, 1.9), z0 = bars ? 0.0004 : 0.0011 * (1 - e) + 0.0002, ww = w * (1 - 0.16 * (bars ? 0 : e));
      secs.push({ x: x0 + (x1 - x0) * t, q: [[-ww, z0], [-ww, z1 - b], [-ww + b, z1], [ww - b, z1], [ww, z1 - b], [ww, z0]] });
    }
    const nn = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0]], s = x1 > x0 ? 1 : -1;
    for (let j = k.fine ? 0 : 1; j < (k.fine ? 5 : 4); j++) { k.of(j === 2 ? f : pol); const A = secs.map(function (c) { return k.v(c.x, y + c.q[j][0], c.q[j][1]); }), B = secs.map(function (c) { return k.v(c.x, y + c.q[j + 1][0], c.q[j + 1][1]); }); for (let i = 0; i < n; i++) k.quad(slot, A[i], B[i], B[i + 1], A[i + 1], (j === 2 ? 0.2 : 0) * s, nn[j][0], nn[j][1]); }
    k.of(pol); for (const e of bars ? [0, n] : [n]) { const c = secs[e], P = c.q.map(function (q) { return k.v(c.x, y + q[0], q[1]); }), d = e ? s : -s; k.quad(slot, P[0], P[1], P[4], P[5], d, 0, 0); k.quad(slot, P[1], P[2], P[3], P[4], d, 0, 0); }
  }
  // one piece from case to strap (a resin watch, an integrated bracelet)
  function slab(k, slot, x0, x1, w0, w1, z0, z1, b, pol) {
    const s = x1 > x0 ? 1 : -1, top = k.now(), P = function (x, y, z) { return k.v(x, y, z); }, zb = 0.0003, zz = 0.0006;
    k.quad(slot, P(x0, -w0 + b, z0), P(x0, w0 - b, z0), P(x1 - s * b, w1 - b, z1), P(x1 - s * b, -w1 + b, z1), 0.2 * s, 0, 1); k.of(pol);
    for (const e of [-1, 1]) { k.quad(slot, P(x0, e * w0, z0 - b), P(x1, e * w1, z1 - b), P(x1 - s * b, e * (w1 - b), z1), P(x0, e * (w0 - b), z0), 0, e, 1); k.quad(slot, P(x0, e * w0, zb), P(x1, e * w1, zz), P(x1, e * w1, z1 - b), P(x0, e * w0, z0 - b), 0, e, 0); }
    k.quad(slot, P(x1, -w1, z1 - b), P(x1, w1, z1 - b), P(x1 - s * b, w1 - b, z1), P(x1 - s * b, -w1 + b, z1), s, 0, 1); k.quad(slot, P(x1, -w1, zz), P(x1, w1, zz), P(x1, w1, z1 - b), P(x1, -w1, z1 - b), s, 0, 0); k.back(top);
  }
  // a crown: its stem's collar, the milled grip, the polished end; c on the case's flank, out along -Y
  function crown(k, slot, c, r, len, teeth) {
    const ring = function (R0, y, n, tooth) { const o = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, q = R0 * (tooth && i & 1 ? 0.88 : 1); o.push([Math.cos(a) * q, y, Math.sin(a) * q]); } return o; };
    const P = function (q) { return k.v(c[0] + q[0], c[1] - q[1], c[2] + q[2]); }, side = function (A, B, out) { const n = A.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n, m = (i + 0.5) / n * TAU; k.quad(slot, P(A[i]), P(A[j]), P(B[j]), P(B[i]), Math.cos(m), out, Math.sin(m)); } }, cap = function (A) { const n = A.length, o = P([0, A[0][1], 0]); const v = A.map(P); for (let i = 0; i < n; i++) k.quad(slot, o, v[i], v[(i + 1) % n], o, 0, -1, 0); };
    const n = teeth ? teeth * 2 : 7, y0 = -0.0006, y1 = 0.0007, y2 = len; if (teeth) side(ring(r * 0.62, y0, 12), ring(r * 0.62, y1, 12), 0);
    side(ring(r * 0.94, teeth ? y1 : y0, n), ring(r, y1 + 0.0002, n, teeth), 0.6); side(ring(r, y1 + 0.0002, n, teeth), ring(r, y2 - 0.0004, n, teeth), 0); side(ring(r, y2 - 0.0004, n, teeth), ring(r * 0.80, y2, n), -0.8); cap(ring(r * 0.80, y2, n));
  }
  function headGeometry(style) {
    if (_headGeo[style]) return _headGeo[style];
    const k = new Kit(); buildHead(k, style); return (_headGeo[style] = finish(k, STYLES[style].m));
  }

  /* ------------------------------------------------------------ the strap
     Swept round a rounded rectangle of half extents A (across, wrist X) and
     B (depth, wrist Z: dorsal +B, palm -B) with corner radius rc, in the
     wrist frame's XZ plane; width along Y (the forearm). Frame units. */
  function loopPath(A, B, rc, N) {
    rc = Math.max(1e-6, Math.min(rc, A, B));
    const ax = A - rc, bz = B - rc;
    const segs = [
      { t: "l", x0: A, z0: 0, x1: A, z1: bz, nx: 1, nz: 0 },
      { t: "a", cx: ax, cz: bz, a0: 0, a1: PI / 2 },
      { t: "l", x0: ax, z0: B, x1: -ax, z1: B, nx: 0, nz: 1 },
      { t: "a", cx: -ax, cz: bz, a0: PI / 2, a1: PI },
      { t: "l", x0: -A, z0: bz, x1: -A, z1: -bz, nx: -1, nz: 0 },
      { t: "a", cx: -ax, cz: -bz, a0: PI, a1: 1.5 * PI },
      { t: "l", x0: -ax, z0: -B, x1: ax, z1: -B, nx: 0, nz: -1 },
      { t: "a", cx: ax, cz: -bz, a0: 1.5 * PI, a1: TAU },
      { t: "l", x0: A, z0: -bz, x1: A, z1: 0, nx: 1, nz: 0 },
    ];
    let L = 0;
    for (const s of segs) { s.len = s.t === "l" ? Math.hypot(s.x1 - s.x0, s.z1 - s.z0) : rc * (s.a1 - s.a0); L += s.len; }
    const px = [], pz = [], nx = [], nz = [];
    for (let i = 0; i < N; i++) {
      let u = i / N * L, j = 0;
      while (j < segs.length - 1 && u > segs[j].len) { u -= segs[j].len; j++; }
      const s = segs[j], f = s.len > 0 ? Math.min(1, u / s.len) : 0;
      if (s.t === "l") { px.push(s.x0 + (s.x1 - s.x0) * f); pz.push(s.z0 + (s.z1 - s.z0) * f); nx.push(s.nx); nz.push(s.nz); }
      else { const a = s.a0 + (s.a1 - s.a0) * f; px.push(s.cx + Math.cos(a) * rc); pz.push(s.cz + Math.sin(a) * rc); nx.push(Math.cos(a)); nz.push(Math.sin(a)); }
    }
    return { px, pz, nx, nz, N, L };
  }
  const _strapGeo = Object.create(null);
  function q4(x) { return Math.round(x * 1e4) / 1e4; }
  // the bracelets: how long a link is, the row of pieces across it [from, to, polished, how far it is set back in lengths, height]
  const BRACELET = {
    oyster:     { pitch: 0.0062, t: 0.0030, taper: 0.20, row: [[-1, -0.36, 0, 0, 1], [-0.34, 0.34, 1, 0.5, 1.08], [0.36, 1, 0, 0, 1]] },
    jubilee:    { pitch: 0.0050, t: 0.0028, taper: 0.20, row: [[-1, -0.52, 0, 0, 1], [-0.49, -0.18, 1, 0.5, 1.14], [-0.155, 0.155, 1, 0.5, 1.16], [0.18, 0.49, 1, 0.5, 1.14], [0.52, 1, 0, 0, 1]], round: 1 },
    president:  { pitch: 0.0050, t: 0.0032, taper: 0.18, row: [[-1, -0.40, 0, 0, 1], [-0.37, 0.37, 1, 0.5, 1.10], [0.40, 1, 0, 0, 1]], round: 1 },
    integrated: { pitch: 0.0078, t: 0.0032, taper: 0.42, row: [[-1, -0.26, 0, 0, 1], [-0.20, -0.02, 1, 0.5, 0.94], [0.02, 0.20, 1, 0.5, 0.94], [0.26, 1, 0, 0, 1]] },
  };
  /* THE WAY A STRAP GOES: tight round the wrist and the two bars between the lugs (a strap pulled over all of it: their hull), so it leaves
     the case at the case's height and comes down to the skin, as one does. xb: how far out the bars are, zb: how high. */
  function overBars(P, xb, zb, N) {
    const pts = []; for (let i = 0; i < P.N; i++) if (P.pz[i] < zb) pts.push([P.px[i], P.pz[i]]); pts.push([xb, zb], [-xb, zb]); pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    const half = function (L) { const h = []; for (const p of L) { while (h.length > 1) { const a = h[h.length - 2], b = h[h.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) <= 0) h.pop(); else break; } h.push(p); } h.pop(); return h; };
    const H = half(pts).concat(half(pts.reverse())), acc = [0]; for (let i = 0; i < H.length; i++) { const a = H[i], b = H[(i + 1) % H.length]; acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const L = acc[H.length], o = { N: N, L: L, px: [], pz: [], nx: [], nz: [] }; for (let i = 0, j = 0; i < N; i++) { const d = i / N * L; while (acc[j + 1] < d) j++; const f = (d - acc[j]) / (acc[j + 1] - acc[j] || 1), a = H[j], b = H[(j + 1) % H.length]; o.px.push(a[0] + (b[0] - a[0]) * f); o.pz.push(a[1] + (b[1] - a[1]) * f); }
    for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N, tx = o.px[b] - o.px[a], tz = o.pz[b] - o.pz[a], l = Math.hypot(tx, tz) || 1; o.nx.push(tz / l); o.nz.push(-tx / l); }
    return o;
  }
  function buildStrap(k, style, fit) {
    const S = STYLES[style], kind = S.strap, s = fit.s, A = fit.a + CLEAR * s, B = fit.b + CLEAR * s, link = BRACELET[kind], fine = k.fine, W = S.strapW * s, base = S.m[0];
    const thick = link ? link.t : kind === "leather" ? 0.0044 : kind === "nylon" ? 0.0013 : kind === "mesh" ? 0.0019 : 0.0038;
    const P = overBars(loopPath(A, B, fit.rc + CLEAR * s, 96), (S.R * (SHAPES[S.shape] ? SHAPES[S.shape](0) : 1) + 0.0030) * s, B + Math.max(0.0003, S.hc * (kind === "nylon" ? 0.4 : 0.80) - thick) * s, fine ? 72 : k.tiny ? 14 : 26), half = P.L / 2;
    P.x0 = S.R * 0.66 * s;        // (under the case there is no strap)
    if (k.tiny) { const f = link ? { f: base === "links" ? "steelB" : FIN[base + "B"] ? base + "B" : base } : { f: base, uv: strapUv(S.tile), plain: PLAIN[S.tile] }; return band(k, P, 0, function () { return thick * s; }, function (l) { return W * (1 - 0.18 * l) / 2; }, function (i) { return Math.min(1, Math.abs(P.px[i]) / A * 0.5 + (P.pz[i] < 0 ? 0.5 : 0)); }, null, f); }
    // along: 0 at the lugs .. 1 at the buckle (the middle of the back of the wrist to the middle of its inside)
    let i0 = 0, best = -1e9; for (let i = 0; i < P.N; i++) if (P.pz[i] - Math.abs(P.px[i]) * 1e-3 > best) { best = P.pz[i] - Math.abs(P.px[i]) * 1e-3; i0 = i; }
    const along = function (i) { const d = Math.abs(i - i0); return Math.min(d, P.N - d) / (P.N / 2); };
    if (link) {
      const t = link.t * s, wide = function (l) { return W * (1 - link.taper * Math.min(1, l * 1.1)) / 2; }, cs = S.m[1] === "ice" ? "steel" : base === "links" ? "steel" : base, mid = S.m[2] !== cs && FIN[S.m[2]] && S.m[2] !== "insert" && S.m[2] !== "ice" ? S.m[2] : cs, two = kind === "jubilee" || S.bezel === "fluted" ? mid : cs;
      if (!fine) {        // (across the shop: three bands, a dark line between them)
        band(k, P, -0.0002 * s, function () { return t * 0.94; }, wide, along, null, { f: "dark" });
        for (const r of link.row) if (!(kind === "jubilee" && r[0] > -0.5 && r[0] < -0.1)) { const r1 = kind === "jubilee" && r[0] === -0.155 ? [-0.49, 0.49] : r; k.of(r[2] ? two : cs + "B"); links(k, SL.strap, P, s, t, wide, r1, link, 1, 16); }
        return;
      }
      k.of("dark"); band(k, P, 0.0001 * s, function () { return t * 0.52; }, function (l) { return wide(l) * 0.96; }, along, null, { f: "dark" });
      for (const r of link.row) { k.of(r[2] ? two : cs + "B"); links(k, SL.strap, P, s, t, wide, r, link, 0, 0, r[2] ? two : cs); if (S.stones && !r[2]) { k.of("ice"); studs(k, SL.accent, P, s, t, wide, r, link); } }
      // the clasp on the inner wrist, two fine lines across it
      const zc = -(B + t * 0.62); k.of(cs + "B"); k.block(SL.accent, [0, 0, zc], [-1, 0, 0], EY, [0, 0, -1], 0.0145 * s, wide(1) * 1.03, t * 0.62, 0.0006 * s, cs);
      k.of("dark"); for (const x of [-0.0128, 0.0128]) k.box(SL.accent, [x * s, 0, zc - t * 0.62], EX, EY, EZ, 0.00012 * s, wide(1) * 0.96, 0.00004 * s);
      return;
    }
    const uv = strapUv(S.tile), f = { f: base, uv: uv, plain: PLAIN[S.tile] }, steel = S.m[5] === "ink" ? "steelB" : S.m[5], soft = kind === "leather", thin = kind === "nylon" || kind === "mesh";
    const T = function (l) { return (soft ? 0.0021 + 0.0023 * (1 - Math.min(1, l * 1.25)) : kind === "nylon" ? 0.0013 : kind === "mesh" ? 0.0019 : 0.0026 + 0.0012 * (1 - l)) * s; };
    const wide = function (l) { return W * (1 - (thin ? 0 : soft ? 0.20 : 0.14) * Math.min(1, l * 1.2)) / 2; };
    band(k, P, 0, T, wide, along, soft ? [[-1, 0.42], [-0.90, 0.80], [-0.55, 1], [0.55, 1], [0.90, 0.80], [1, 0.42]] : thin ? null : [[-1, 0.70], [-0.88, 1], [0.88, 1], [1, 0.70]], f);
    if (!fine) return;
    // THE BUCKLE: a round-cornered frame, its bar, its tongue; the loops that hold the end; the holes
    const zb = -(B + T(1) + 0.0006 * s), bw = wide(1) + 0.0016 * s, bl = 0.0058 * s, r = 0.00085 * s, frame = [], n = 5;
    if (kind === "mesh") { k.of(steel + (FIN[steel + "B"] ? "B" : "")); k.block(SL.accent, [0, 0, zb], [-1, 0, 0], EY, [0, 0, -1], 0.0085 * s, bw * 0.98, 0.0010 * s, 0.0004 * s, steel); return; }
    for (let c = 0; c < 4; c++) for (let i = 0; i <= n; i++) { const a = (c + i / n) * PI / 2, q = 0.0022 * s, cx = (c === 0 || c === 3 ? 1 : -1) * (bl - q), cy = (c < 2 ? 1 : -1) * (bw - q); frame.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q, zb]); }
    k.of(kind === "resin" && style !== "clear" ? "blackB" : steel); tube(k, SL.accent, frame, r, 6, true);
    k.box(SL.accent, [-0.0002 * s, 0, zb - 0.0004 * s], EX, EY, EZ, bl * 0.98, 0.0008 * s, 0.0005 * s);
    k.of(base, uv, PLAIN[S.tile]); for (const x of kind === "nylon" ? [] : [-0.0115, -0.0185]) keeper(k, P, along, x * s, function (l) { return T(l) + 0.0011 * s; }, wide, i0, uv);
    if (kind === "nylon") { k.of(steel); for (const x of [-0.013, -0.021]) keeper(k, P, along, x * s, function (l) { return T(l) + 0.0011 * s; }, wide, i0, null); }
    k.of("dark"); for (let h = 0; h < 5; h++) { const at = pathAt(P, i0, 1, half * (0.60 + h * 0.065)); k.cyl(SL.accent, [at.x + at.nx * T(0.7), 0, at.z + at.nz * T(0.7)], [at.nx, 0, at.nz], EY, [-at.nz, 0, at.nx], 0.0007 * s, 0.00006 * s, 6); }
  }
  function hid(P, i) { return P.pz[i] > 0 && Math.abs(P.px[i]) < P.x0; }
  // a point on the loop, `d` along it from the dial's middle, on either side of the wrist (dir)
  function pathAt(P, i0, dir, d) {
    const st = P.L / P.N, n = d / st, a = Math.floor(n), f = n - a, i = ((i0 + dir * a) % P.N + P.N) % P.N, j = ((i + dir) % P.N + P.N) % P.N, x = P.nx[i] + (P.nx[j] - P.nx[i]) * f, z = P.nz[i] + (P.nz[j] - P.nz[i]) * f, l = Math.hypot(x, z) || 1;
    return { x: P.px[i] + (P.px[j] - P.px[i]) * f, z: P.pz[i] + (P.pz[j] - P.pz[i]) * f, nx: x / l, nz: z / l };
  }
  /* one closed band round the wrist: its inside on the path (lift off it), tFn(l) thick, wFn(l) half as wide; sec: the shape of its
     outer face, [across, how thick] from edge to edge */
  function band(k, P, lift, tFn, wFn, along, sec, f) {
    const N = P.N, slot = SL.strap, uv = f.uv || null, S5 = sec || [[-1, 1], [1, 1]]; k.of(f.f, null, f.plain);
    const row = (e, h, u) => { const at = k.n; for (let i = 0; i < N; i++) { const l = along(i), t = h ? lift + tFn(l) * h : lift; k.v(P.px[i] + P.nx[i] * t, wFn(l) * e, P.pz[i] + P.nz[i] * t, uv && uv(u, l)); } return at; };      // (N corners round the wrist: where they begin)
    const C0 = k.n; for (const q of S5) row(q[0], q[1], q[0]);
    const inn = k.n; row(-1, 0, -1); row(1, 0, 1);
    const edge = k.n; for (let e = -1; e < 2; e += 2) { const h = S5[e > 0 ? S5.length - 1 : 0][1]; for (let i = 0; i < N; i++) { const l = along(i), t = lift + tFn(l) * h; k.v(P.px[i] + P.nx[i] * lift, wFn(l) * e, P.pz[i] + P.nz[i] * lift, uv && uv(e, l)); k.v(P.px[i] + P.nx[i] * t, wFn(l) * e, P.pz[i] + P.nz[i] * t, uv && uv(e * 0.98, l)); } }
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, mx = P.nx[i] + P.nx[j], mz = P.nz[i] + P.nz[j]; if (hid(P, i) && hid(P, j)) continue;
      for (let c = 0; c + 1 < S5.length; c++) { const A = C0 + c * N, B = A + N; k.quad(slot, A + i, A + j, B + j, B + i, mx, 0, mz); }
      if (k.fine) k.quad(slot, inn + i, inn + j, inn + N + j, inn + N + i, -mx, 0, -mz);
      if (!k.tiny) for (let e = 0; e < 2; e++) { const A = edge + e * N * 2; k.quad(slot, A + i * 2, A + j * 2, A + j * 2 + 1, A + i * 2 + 1, 0, e ? 1 : -1, 0); }
    }
  }
  // a row of links: each its own bevelled block, laid along the loop from the lugs down both sides
  function links(k, slot, P, s, t, wide, r, link, plain, few, pol) {
    let i0 = 0; for (let i = 0; i < P.N; i++) if (P.pz[i] - Math.abs(P.px[i]) * 1e-3 > P.pz[i0] - Math.abs(P.px[i0]) * 1e-3) i0 = i;
    const n = few || Math.round(P.L / (link.pitch * s)), st = P.L / n, gap = plain ? 0 : 0.00022 * s, dep = t * r[4];
    for (let q = 0; q < n; q++) {
      const d = ((q + r[3]) * st) % P.L, l = Math.min(d, P.L - d) / (P.L / 2); if (l > 0.93 && !plain) continue;       // (the clasp is there)
      const at = pathAt(P, i0, 1, d), w = wide(l), y0 = r[0] * w, y1 = r[1] * w, hu = st / 2 - gap, hw = plain ? dep * 0.5 : dep * 0.40; if (at.z > 0 && Math.abs(at.x) < P.x0) continue;
      if (plain) { const tx = -at.nz, tz = at.nx, z = dep * 1.02, V = function (a, y) { return k.v(at.x + at.nx * z + tx * a, y, at.z + at.nz * z + tz * a); }; k.quad(slot, V(-hu * 0.92, y0 + 0.0001 * s), V(hu * 0.92, y0 + 0.0001 * s), V(hu * 0.92, y1 - 0.0001 * s), V(-hu * 0.92, y1 - 0.0001 * s), at.nx, 0, at.nz); continue; }
      k.block(slot, [at.x + at.nx * (dep - hw), (y0 + y1) / 2, at.z + at.nz * (dep - hw)], [-at.nz, 0, at.nx], EY, [at.nx, 0, at.nz], hu, (y1 - y0) / 2, hw, Math.min(link.round ? hu * 0.46 : 0.0005 * s, hw * 0.8), pol, false);
    }
  }
  function studs(k, slot, P, s, t, wide, r, link) {
    let i0 = 0; for (let i = 0; i < P.N; i++) if (P.pz[i] - Math.abs(P.px[i]) * 1e-3 > P.pz[i0] - Math.abs(P.px[i0]) * 1e-3) i0 = i;
    const n = Math.round(P.L / (link.pitch * s)), st = P.L / n;
    for (let q = 0; q < n; q++) { const d = ((q + r[3]) * st) % P.L, l = Math.min(d, P.L - d) / (P.L / 2); if (l > 0.6 || l < 0.18) continue; const at = pathAt(P, i0, 1, d), w = wide(l), y = (r[0] + r[1]) / 2 * w, R0 = Math.min(st * 0.42, Math.abs(r[1] - r[0]) * w * 0.42); for (const e of [-0.5, 0.5]) k.stone(slot, [at.x + at.nx * t * r[4], y + e * R0 * 1.15, at.z + at.nz * t * r[4]], [-at.nz, 0, at.nx], EY, [at.nx, 0, at.nz], R0 * 0.62, 5); }
  }
  // a loop over the strap that holds its end
  function keeper(k, P, along, x, tFn, wFn, i0, uv) {
    const at = pathAt(P, i0, 1, P.L / 2 + x), l = 0.97, h = 0.0024 * (uv ? 1 : 0.5) * (P.L / 0.19), w = wFn(l) + 0.0008 * (P.L / 0.19), t = tFn(l), ux = -at.nz, uz = at.nx, sec = [[-w, 0], [-w, t * 0.8], [-w * 0.93, t], [w * 0.93, t], [w, t * 0.8], [w, 0]];
    const V = function (e, q) { return k.v(at.x + at.nx * q[1] + ux * h * e, q[0], at.z + at.nz * q[1] + uz * h * e, uv && uv(q[0] / w * 0.6, 0.05 + e * 0.02)); };
    for (let i = 0; i < 5; i++) { const n = [sec[i][1] - sec[i + 1][1], sec[i + 1][0] - sec[i][0]]; k.quad(SL.strap, V(-1, sec[i]), V(1, sec[i]), V(1, sec[i + 1]), V(-1, sec[i + 1]), at.nx * n[1], n[0], at.nz * n[1]); }
    for (const e of [-1, 1]) for (let i = 0; i < 5; i++) { const q = function (o) { return [o[0] * 0.94, Math.max(0, o[1] - 0.0009)]; }; k.quad(SL.strap, V(e, sec[i]), V(e, sec[i + 1]), V(e, q(sec[i + 1])), V(e, q(sec[i])), ux * e, 0, uz * e); }
  }
  // a wire along a flat closed line (z its height)
  function tube(k, slot, L, r, m) {
    const n = L.length, rings = L.map(function (p, i) { const a = L[(i + n - 1) % n], b = L[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = ty / l, ny = -tx / l, o = []; for (let j = 0; j < m; j++) { const t = j / m * TAU; o.push([k.v(p[0] + nx * Math.cos(t) * r, p[1] + ny * Math.cos(t) * r, p[2] + Math.sin(t) * r), nx * Math.cos(t), ny * Math.cos(t), Math.sin(t)]); } return o; });
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = rings[i][j], b = rings[(i + 1) % n][j], c = rings[(i + 1) % n][(j + 1) % m], d = rings[i][(j + 1) % m]; k.quad(slot, a[0], b[0], c[0], d[0], a[1] + d[1], a[2] + d[2], a[3] + d[3]); }
  }
  function strapGeometry(style, fit) {
    const S = STYLES[style];
    const key = [S.strap, S.tile || "", S.m[0], S.m[1], S.m[2], S.m[5], S.strapW, S.R, q4(fit.a), q4(fit.b), q4(fit.rc), q4(fit.s)].join("|");
    if (_strapGeo[key]) return _strapGeo[key];
    const k = new Kit(); buildStrap(k, style, fit); const g = finish(k, S.m); g._strapKey = key;
    return (_strapGeo[key] = g);
  }

  /* ------------------------------------------------------------ near detail
     The hands, made as hands are: a ridge down the middle that is light on one side and dark on the other, the glow let into
     them, a seconds hand with its tail. r: how long, in the dial's radius. */
  const HANDS = {
    baton:    { h: [0.52, 0.050, 0.050], m: [0.80, 0.040, 0.040], lume: 0.5 }, broad: { h: [0.52, 0.085, 0.085], m: [0.82, 0.075, 0.075], lume: 0.66, point: 1 },
    sword:    { h: [0.54, 0.030, 0.080], m: [0.84, 0.024, 0.062], lume: 0.6, point: 1 }, syringe: { h: [0.52, 0.062, 0.062], m: [0.82, 0.050, 0.050], lume: 0.7, point: 2 },
    dauphine: { h: [0.55, 0.085, 0.085], m: [0.84, 0.065, 0.065], point: 3 }, leaf: { h: [0.55, 0.016, 0.060], m: [0.84, 0.014, 0.044], point: 1 },
  };
  function hand(k, slot, Rd, z, q, H, f, lume) {
    // its outline, tail to tip: half widths at stations along it
    const L = q[0] * Rd, a = q[1] * Rd, b = q[2] * Rd, T = 0.12 * Rd, ridge = 0.00016, P = H.point === 3 ? [[-T, 0.35 * a], [0.10 * L, a], [L, 0.10 * a]] : H.point === 2 ? [[-T, 0.35 * a], [0.12 * L, 0.35 * a], [0.18 * L, a], [0.72 * L, a], [0.78 * L, 0.30 * a], [L, 0.22 * a]] : H.point === 1 ? [[-T, a * 0.8], [0.06 * L, a * 0.8], [0.62 * L, b], [0.80 * L, b * 0.8], [L, 0.10 * b]] : [[-T, a], [L, a * 0.86]];
    k.of(f); for (const s of [-1, 1]) { const mid = P.map(function (o) { return k.v(o[0], 0, z + ridge); }), out = P.map(function (o) { return k.v(o[0], s * o[1], z); }), low = P.map(function (o) { return k.v(o[0], s * o[1], z); }), un = P.map(function (o) { return k.v(o[0], s * o[1], z - 0.00012); }); for (let i = 0; i + 1 < P.length; i++) { k.quad(slot, mid[i], mid[i + 1], out[i + 1], out[i], 0, s * 0.5, 1); k.quad(slot, low[i], low[i + 1], un[i + 1], un[i], 0, s, 0); } }
    if (H.lume && lume) { k.of("lume"); const w = Math.max(a, b) * H.lume, x0 = (H.point === 1 && q[1] < q[2] ? 0.36 : 0.22) * L, x1 = (H.point ? 0.80 : 0.92) * L, z1 = z + ridge + 0.00002; const v = [k.v(x0, -w * 0.8, z1), k.v(x1, -w * 0.72, z1), k.v(x1, w * 0.72, z1), k.v(x0, w * 0.8, z1)]; k.quad(slot, v[0], v[1], v[2], v[3], 0, 0, 1); }
  }
  function buildHands(k, style, which, slot) {
    slot = slot || 0;
    const S = STYLES[style], Rd = dialRad(S), zD = dialZ(S), H = HANDS[S.hands]; if (!H) return;
    const dark = S.hand === "blue" || S.hand === "ink" || S.hand === "gold" && S.hands !== "baton";
    if (which === "hour") { hand(k, slot, Rd, zD + 0.00055, H.h, H, S.hand, !dark); k.of(S.hand === "white" ? "steel" : S.hand); k.cyl(slot, [0, 0, zD + 0.0005], EZ, EX, EY, 0.075 * Rd, 0.00016, k.fine ? 16 : 6); }
    if (which === "minute") { hand(k, slot, Rd, zD + 0.00090, H.m, H, S.hand, !dark); }
    if (which === "fourth" && S.fourth) { const z = zD + 0.00038, L = 0.90 * Rd, w = 0.00022; k.of(S.fourth); k.block(slot, [L * 0.42, 0, z], EX, EY, EZ, L * 0.44, w, 0.00006, 0); const V = [k.v(L * 0.84, -0.0011, z + 0.00006), k.v(L, 0, z + 0.00006), k.v(L * 0.84, 0.0011, z + 0.00006)]; k.quad(slot, V[0], V[1], V[2], V[0], 0, 0, 1); }
    if (which === "second" && S.sec !== "none") {
      k.of(S.sec); const sub = S.sub, L = sub ? S.sub[1] * Rd * 0.86 : 0.88 * Rd, w = sub ? 0.00012 : 0.00016, z = sub ? zD + 0.0003 : zD + 0.00118, T = sub ? 0.3 * L : 0.26 * L;
      const V = [k.v(-T, -w * 1.5, z), k.v(L, -w * 0.6, z), k.v(L, w * 0.6, z), k.v(-T, w * 1.5, z)]; k.quad(slot, V[0], V[1], V[2], V[3], 0, 0, 1); k.cyl(slot, [0, 0, z], EZ, EX, EY, sub ? 0.00045 : 0.0008, 0.0001, k.fine ? 12 : 5);
      if (!sub && k.fine) { k.block(slot, [-T * 0.86, 0, z], EX, EY, EZ, T * 0.16, w * 3.4, 0.00006, 0); if (S.marks === "dots") { k.cyl(slot, [L * 0.70, 0, z], EZ, EX, EY, 0.0010, 0.00008, 14); k.of("lume"); k.cyl(slot, [L * 0.70, 0, z + 0.0001], EZ, EX, EY, 0.0007, 0.00003, 12); } }
    }
  }
  const _handGeo = Object.create(null);
  function handGeometries(style) {
    if (_handGeo[style]) return _handGeo[style];
    const S = STYLES[style], out = {};
    for (const w of S.fourth ? ["hour", "minute", "second", "fourth"] : ["hour", "minute", "second"]) { const k = new Kit(); buildHands(k, style, w); if (!k.n) { k.v(0, 0, 0); k.list(0).tri(0, 0, 0); } out[w] = finish(k); }
    const c = new Kit(); buildCrystal(c, S); out.crystal = finish(c);
    return (_handGeo[style] = out);
  }
  function buildCrystal(k, S, slot) {
    const none = S.bezel === "none", Rc = none ? S.R * 0.90 : Math.max(dialRad(S) + 0.0003, S.R * Math.min(0.92, S.dialR + 0.045)), top = S.hc + S.hb - (none ? 0 : 0.0005), dome = none ? 0.0003 : S.digital ? 0.0002 : 0.0007;
    k.of("glass"); k.lathe(slot || 0, [[Rc, top], [Rc * 0.92, top + dome * 0.42], [Rc * 0.6, top + dome * 0.8], [0, top + dome]], 40, none || S.digital || S.shape !== "round" ? SHAPES[S.shape] : null);
  }
  /* SEVEN SEGMENTS. Text reads with 12 o'clock up: text-right = -Y, text-up
     = +X. 4 digits + a colon = 30 quads; an unlit quad collapses to its centre. */
  const SEG = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
  function lcdLayout(S) {
    const kk = (S.R * S.dialR) / 0.0126, dh = 0.0068 * kk, dw = 0.0036 * kk, st = 0.0008 * kk, pitch = 0.0047 * kk;
    const quads = [];   // {cx, cy, hx, hy} in text space, grouped per digit
    const segs = { a: [0, dh / 2, 1], g: [0, 0, 1], d: [0, -dh / 2, 1], f: [-dw / 2, dh / 4, 0], b: [dw / 2, dh / 4, 0], e: [-dw / 2, -dh / 4, 0], c: [dw / 2, -dh / 4, 0] };
    const xs = [-1.5 * pitch - 0.0006 * kk, -0.5 * pitch - 0.0006 * kk, 0.5 * pitch + 0.0006 * kk, 1.5 * pitch + 0.0006 * kk];
    for (let d = 0; d < 4; d++) for (const name of "abcdefg") {
      const sgm = segs[name];
      quads.push({ d: d, name: name, cx: xs[d] + sgm[0], cy: sgm[1], hx: sgm[2] ? dw / 2 - st * 0.35 : st / 2, hy: sgm[2] ? st / 2 : dh / 4 - st * 0.35 });
    }
    quads.push({ d: 4, name: ":", cx: 0, cy: dh / 5, hx: st / 2, hy: st / 2 });
    quads.push({ d: 4, name: ":", cx: 0, cy: -dh / 5, hx: st / 2, hy: st / 2 });
    return quads;
  }
  function makeLcd(S, material) {
    const quads = lcdLayout(S), n = quads.length, z = dialZ(S) + 0.00015;
    const lit = new Float32Array(n * 12), pos = new Float32Array(n * 12), nrm = new Float32Array(n * 12), idx = [];
    const shear = 0.12;
    for (let q = 0; q < n; q++) {
      const Q = quads[q], cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let c = 0; c < 4; c++) {
        const ty = Q.cy + Q.hy * cs[c][1], tx = Q.cx + Q.hx * cs[c][0] + ty * shear;
        lit[q * 12 + c * 3] = ty; lit[q * 12 + c * 3 + 1] = -tx; lit[q * 12 + c * 3 + 2] = z;
        nrm[q * 12 + c * 3 + 2] = 1;
      }
      // text (x right, y up) -> (X = ty, Y = -tx): that map is a proper rotation, so
      // the text-space CCW order stays CCW seen from +Z
      idx.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    g.setIndex(idx);
    g.addGroup(0, idx.length, 0);
    g.computeBoundingSphere = function () { this.boundingSphere = new THREE.Sphere(new THREE.Vector3(), S.R); };
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, [material]);
    mesh.userData.lcd = { quads: quads, lit: lit, shown: "" };
    return mesh;
  }
  function setLcd(mesh, text, colon) {
    const L = mesh.userData.lcd, key = text + (colon ? ":" : " ");
    if (L.shown === key) return;
    L.shown = key;
    const pos = mesh.geometry.attributes.position, a = pos.array, lit = L.lit;
    for (let q = 0; q < L.quads.length; q++) {
      const Q = L.quads[q];
      let on;
      if (Q.d === 4) on = colon;
      else { const ch = text[Q.d]; on = ch !== " " && SEG[ch] && SEG[ch].indexOf(Q.name) >= 0; }
      const o = q * 12;
      if (on) for (let i = 0; i < 12; i++) a[o + i] = lit[o + i];
      else {
        const cx = (lit[o] + lit[o + 6]) / 2, cy = (lit[o + 1] + lit[o + 7]) / 2, cz = lit[o + 2];
        for (let c = 0; c < 4; c++) { a[o + c * 3] = cx; a[o + c * 3 + 1] = cy; a[o + c * 3 + 2] = cz; }
      }
    }
    pos.needsUpdate = true;
  }

  /* ------------------------------------------------------------ materials per style */
  const _fpMat = new Map();
  function fpVariant(m) {
    let v = _fpMat.get(m);
    if (!v) {
      v = m.clone();
      if (m.defines) v.defines = Object.assign({}, m.defines); if (m.onBeforeCompile) { v.onBeforeCompile = m.onBeforeCompile; v.customProgramCacheKey = m.customProgramCacheKey; }
      if (CBZ.jewel && CBZ.jewel.adopt && m.isMeshStandardMaterial) CBZ.jewel.adopt(v);
      v.transparent = true; v.depthTest = true;
      if (!m.transparent) { v.opacity = 1; v.depthWrite = true; }
      v._shared = true;
      _fpMat.set(m, v);
    }
    return v;
  }
  const _styleMats = Object.create(null);
  function styleMats(style, fp) {
    const key = (STYLES[style].glow ? "glow" : "") + (fp ? "|fp" : "");
    if (_styleMats[key]) return _styleMats[key];
    const M = mats(), of = function (m) { return fp ? fpVariant(m) : m; };
    return (_styleMats[key] = { arr: [of(M.w), of(M.clear)], hand: [of(M.w)], crystal: [of(M.crystal)], seg: of(STYLES[style].glow ? M.screenSeg : M.lcdSeg) });
  }

  /* A STRAP IS FITTED TO ONE FOREARM (its key carries the wrist's section to
     0.1 mm), so the cache above holds one per body that ever wore a watch
     near the camera. Counted by the instances wearing it: the last one taken
     off gives it back (tools/probes/isles-leak.mjs found them piling up on
     the GPU as the street crowd turned over). */
  /* NOT AT ONCE, THOUGH: a watch comes off whoever is out of the picture or a step past VIS_D, so a look round a crowd took a dozen straps
     off and cut the same ones again when it came back. The last ones taken off wait: LATE_N at most, LATE_S seconds. */
  const _strapUse = Object.create(null), LATE = new Map(), LATE_N = 16, LATE_S = 45;
  function strapDrop(k) { LATE.delete(k); const g = _strapGeo[k]; if (!g || _strapUse[k]) return; delete _strapGeo[k]; try { g.dispose(); } catch (e) {} }
  function strapLate(now) { for (const q of LATE) { if (now - q[1] < LATE_S && LATE.size <= LATE_N) break; strapDrop(q[0]); } }      // (the longest off is the first)
  function strapTake(g) { const k = g && g._strapKey; if (k) { LATE.delete(k); _strapUse[k] = (_strapUse[k] | 0) + 1; } return g; }
  function strapGive(inst) {
    const strap = inst && inst.children && inst.children[0];
    const g = strap && strap.geometry, k = g && g._strapKey;
    if (!k || !_strapUse[k]) return;
    if (--_strapUse[k] > 0) return;
    delete _strapUse[k];
    if (_strapGeo[k] !== g) { try { g.dispose(); } catch (e) {} return; }
    LATE.set(k, nowReal()); if (LATE.size > LATE_N) strapLate(nowReal());
  }
  /* ------------------------------------------------------------ an instance */
  function buildInstance(style, fit, fp) {
    const S = STYLES[style], Mt = styleMats(style, fp);
    const g = new THREE.Group();
    g.name = "wristwatch";
    g.userData.wristwatch = style;
    const strap = new THREE.Mesh(strapTake(strapGeometry(style, fit)), Mt.arr);
    const head = new THREE.Mesh(headGeometry(style), Mt.arr);
    head.position.set(0, 0, fit.b + CLEAR * fit.s);
    head.scale.setScalar(fit.s);
    strap.castShadow = head.castShadow = false;
    strap.receiveShadow = head.receiveShadow = false;
    g.add(strap, head);
    g.userData.ww = { style: style, S: S, head: head, near: null, fp: !!fp, fitKey: fit.key };
    return g;
  }
  function setNear(inst, on) {
    const W = inst.userData.ww;
    if (!!W.near === !!on) return;
    if (!on) {
      W.head.remove(W.near.group);
      if (W.near.lcd) W.near.lcd.geometry.dispose();
      W.near = null;
      return;
    }
    const S = W.S, Mt = styleMats(W.style, W.fp), grp = new THREE.Group();
    const n = { group: grp, hour: null, minute: null, second: null, lcd: null, sweep: !!S.sweep };
    if (S.digital) {
      n.lcd = makeLcd(S, Mt.seg);
      grp.add(n.lcd);
    } else {
      const H = handGeometries(W.style);
      n.hour = new THREE.Mesh(H.hour, Mt.hand);
      n.minute = new THREE.Mesh(H.minute, Mt.hand);
      n.second = new THREE.Mesh(H.second, Mt.hand);
      if (S.sub) n.second.position.x = -dialRad(S) * S.sub[0];
      grp.add(n.hour, n.minute, n.second);
      if (S.fourth) { n.fourth = new THREE.Mesh(H.fourth, Mt.hand); grp.add(n.fourth); }
    }
    const cr = new THREE.Mesh(handGeometries(W.style).crystal, Mt.crystal);
    grp.add(cr);
    grp.traverse(function (o) { o.castShadow = false; o.receiveShadow = false; });
    if (W.fp) grp.traverse(function (o) { o.renderOrder = inst.renderOrder; o.frustumCulled = false; });
    cr.renderOrder = (W.fp ? inst.renderOrder : 0) + 1;
    W.head.add(grp);
    W.near = n;
    tickInstance(inst, clockNow());
  }

  /* ------------------------------------------------------------ the time */
  const _clock = { h: 10, m: 10, s: 0, real: 0, frame: -1 };
  let _frame = 0;
  function nowReal() { return (root.performance && root.performance.now ? root.performance.now() : Date.now()) / 1000; }
  // THE hour: CBZ.clock (core/daynight.js), the one every wall, screen and board reads
  // (a page without the day has a bare THREE.Timer there: no hour to ask, and asking threw this whole tick away)
  function gameHours() { return CBZ.clock && CBZ.clock.hour ? CBZ.clock.hour() : 10 + 10 / 60; }
  function clockNow() {
    if (_clock.frame === _frame) return _clock;
    const hrs = gameHours();
    _clock.h = hrs; _clock.m = (hrs % 1) * 60; _clock.real = nowReal(); _clock.frame = _frame;
    return _clock;
  }
  function tickInstance(inst, t) {
    const n = inst.userData.ww.near;
    if (!n) return;
    if (n.lcd) {
      const mnt = CBZ.clock ? CBZ.clock.minute() : Math.floor(t.h) * 60 + Math.floor(t.m), h24 = Math.floor(mnt / 60) % 24, mm = mnt % 60, h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      const txt = (h12 < 10 ? " " + h12 : "" + h12) + (mm < 10 ? "0" + mm : "" + mm);
      setLcd(n.lcd, txt, Math.floor(t.real) % 2 === 0);
      return;
    }
    n.hour.rotation.z = -((t.h % 12) / 12) * TAU;
    n.minute.rotation.z = -(t.m / 60) * TAU;
    if (n.fourth) n.fourth.rotation.z = -(t.h / 24) * TAU;        // (once round in a day: the ring outside it has twenty-four)
    const sec = n.sweep ? Math.floor(t.real * 8) / 8 : Math.floor(t.real);
    n.second.rotation.z = -((sec % 60) / 60) * TAU;
  }
  // lume + LCD backglow come up after dark
  let _lumeT = 0;
  function tickLume(dt) {
    _lumeT -= dt;
    if (_lumeT > 0 || !_M) return;
    _lumeT = 1;
    const h = gameHours(), night = h >= 20 || h < 6 ? 1 : (h >= 18.5 ? (h - 18.5) / 1.5 : (h < 7 ? 1 - (h - 6) : 0));
    U.night.value = 0.75 * Math.max(0, Math.min(1, night));
  }

  /* ------------------------------------------------------------ measuring a wrist
     Cross-section of a mesh (its geometry transformed by M into the anchor
     frame) at `value` along axis ax. Returns the half extents along the two
     other axes (u = (ax+1)%3, w = (ax+2)%3), their centres, and squareness
     (1 = box corners, ~0.7 = round). Works for a box (two vertex levels) and
     a tube (a ring per level) alike: levels are bracketed and interpolated. */
  const _v = new THREE.Vector3();
  /* (under a sleeve one placement asks this up to fifty times, of one forearm: its
     rings are measured once and kept until another arm is asked about. 6 to 8 ms in
     the step somebody's watch was put on, phone profile, 2026-12-22) */
  let secG = null, secV = -1, secAx = -1, secGood = null;
  const secM = new Float64Array(16);
  function sliceSection(geometry, M, ax, value) {
    const pos = geometry && geometry.attributes && geometry.attributes.position;
    if (!pos) return null;
    let same = secG === pos && secV === (pos.version | 0) && secAx === ax;
    for (let i = 0; i < 16; i++) { const e = M ? M.elements[i] : (i % 5 ? 0 : 1); if (secM[i] !== e) { same = false; secM[i] = e; } }
    const good = same ? secGood : ringsOf(pos, M, ax);
    secG = pos; secV = pos.version | 0; secAx = ax; secGood = good;
    if (!good.length) return null;
    let lo = good[0], hi = good[good.length - 1];
    for (let i = 0; i < good.length; i++) {
      if (good[i].at <= value) lo = good[i];
      if (good[i].at >= value) { hi = good[i]; break; }
    }
    if (value < good[0].at) lo = hi = good[0];
    if (value > good[good.length - 1].at) lo = hi = good[good.length - 1];
    const f = hi.at > lo.at ? (value - lo.at) / (hi.at - lo.at) : 0;
    const mix = function (a, b) { return a + (b - a) * f; };
    return { hu: mix(lo.hu, hi.hu), hw: mix(lo.hw, hi.hw), cu: mix(lo.cu, hi.cu), cw: mix(lo.cw, hi.cw), sq: Math.max(lo.sq, hi.sq), min: good[0].at, max: good[good.length - 1].at };
  }
  function ringsOf(pos, M, ax) {
    const u = (ax + 1) % 3, w = (ax + 2) % 3;
    const lv = new Map();
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i);
      if (M) _v.applyMatrix4(M);
      const h = ax ? ax > 1 ? _v.z : _v.y : _v.x, key = Math.round(h * 1e5);
      let L = lv.get(key);
      if (!L) { L = { at: h, pts: [] }; lv.set(key, L); }
      L.pts.push(u ? u > 1 ? _v.z : _v.y : _v.x, w ? w > 1 ? _v.z : _v.y : _v.x);
    }
    const levels = Array.from(lv.values()).sort(function (a, b) { return a.at - b.at; });
    for (const L of levels) {
      let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
      for (let i = 0; i < L.pts.length; i += 2) {
        u0 = Math.min(u0, L.pts[i]); u1 = Math.max(u1, L.pts[i]);
        w0 = Math.min(w0, L.pts[i + 1]); w1 = Math.max(w1, L.pts[i + 1]);
      }
      L.hu = (u1 - u0) / 2; L.hw = (w1 - w0) / 2; L.cu = (u1 + u0) / 2; L.cw = (w1 + w0) / 2;
      let sq = 0;
      for (let i = 0; i < L.pts.length; i += 2) {
        const a = L.hu > 1e-9 ? Math.abs(L.pts[i] - L.cu) / L.hu : 0, b = L.hw > 1e-9 ? Math.abs(L.pts[i + 1] - L.cw) / L.hw : 0;
        sq = Math.max(sq, Math.min(a, b));
      }
      L.sq = sq;
    }
    // drop degenerate levels (a closed tube's cap centre)
    const good = levels.filter(function (L) { return L.hu > 1e-6 && L.hw > 1e-6; });
    return good;
  }
  // a fit record from a section: a = across (wrist X), b = depth (wrist Z)
  // a, b: the wrist's half-extents the strap wraps; hs: the head's scale (the
  // hand's: rig units per real metre) — omitted, the old wrist-derived guess
  function makeFit(a, b, square, hs) {
    const s = hs > 0 ? hs : a / REF_HALF_WRIST;
    const rc = square > 0.9 ? Math.min(a, b) * 0.18 : Math.min(a, b) * 0.92;
    return { a: a, b: b, rc: rc, s: s, key: q4(a) + "|" + q4(b) + "|" + q4(rc) + "|" + q4(s) };
  }
  /* THE WRIST UNDER A SLEEVE: the strap cinches the REAL wrist (the hand's
     own, fphands WRIST, a little tighter), never the cloth: it may grow
     toward the sleeve's inside (cu, cw: its half-extents over the strap)
     only while clearance + strap + buckle still fit inside it. `sec0`: the
     bare forearm section, the fallback with no fphands loaded. */
  function wristUnderSleeve(cu, cw, hs, sec0) {
    const WR = CBZ.fpHands && CBZ.fpHands.WRIST;
    const room = (CLEAR + 0.0090) * hs;               // clearance + strap + buckle
    const a0 = WR ? WR.hw * 0.9 * hs : sec0.hu * 0.6, b0 = WR ? WR.ht * 0.95 * hs : sec0.hw * 0.6;   // a strap cinches the wrist a little
    return { a: Math.max(a0, Math.min(a0 * 1.15, cu * 0.96 - room)), b: Math.max(b0, Math.min(b0 * 1.2, cw * 0.96 - room)),
      fits: cu * 0.96 - room >= a0 && cw * 0.96 - room >= b0 };
  }
  // the head's resting place on its instance: `drop` toward the hand, `sink` into the wrist
  function seatHead(inst, fit, drop, sink) {
    inst.userData.ww.head.position.set(0, -(drop || 0), fit.b + CLEAR * fit.s - (sink || 0));
  }
  function caseHeight(style) { const S = STYLES[style]; return S ? S.hc + S.hb : 0.01; }

  /* ------------------------------------------------------------ third person */
  const _m4 = new THREE.Matrix4();
  function matrixTo(mesh, anchor) {
    const M = new THREE.Matrix4();
    let o = mesh;
    while (o && o !== anchor) {
      o.updateMatrix();
      M.premultiply(o.matrix);
      o = o.parent;
    }
    return o === anchor ? M : null;
  }
  function anchorOf(rig) { return rig && ((rig.low && rig.low.la) || (rig.parts && rig.parts.la && rig.parts.la.userData && rig.parts.la.userData.low)) || null; }
  function sideOf(anchor) {
    const own = anchor && anchor.position ? anchor.position.x : 0;
    const up = anchor && anchor.parent && anchor.parent.position ? anchor.parent.position.x : 0;
    return (own || up) < 0 ? -1 : 1;
  }
  /* Where the watch sits on this rig's LEFT forearm, in the elbow group's
     frame: the forearm mesh is sliced at the watch line and the head is
     lifted clear of the wrist crease by its own radius. Measured with the
     forearm UNtwisted (character.js wristTwist turns it with a gun hand;
     sync() turns the watch with it). Sleeved: see WHERE IT SITS. */
  // `right` measures the RIGHT wrist instead (the tennis bracelet, jewelry_kit.js)
  function rightAnchorOf(rig) { return rig && ((rig.low && rig.low.ra) || (rig.parts && rig.parts.ra && rig.parts.ra.userData && rig.parts.ra.userData.low)) || null; }
  /* IS THIS FOREARM COVERED, NOW. It was the loft's build-time variant
     ("cloth" / "bare"), but a body is dressed long after it is built: a tee
     body put in a jacket (a painted garment on the forearm, or outfits.js
     tinting the bare loft the shirt's colour) kept a "bare" forearm, so the
     watch was wrapped round the sleeve's surface and sat ON the cloth. What
     the forearm wears decides: a painted garment (a map that is not ink) is
     cloth; a flat colour is cloth unless it is the skin (or the hand). */
  function hexNear(a, b) {
    const dr = ((a >> 16) & 255) - ((b >> 16) & 255), dg = ((a >> 8) & 255) - ((b >> 8) & 255), db = (a & 255) - (b & 255);
    return dr * dr + dg * dg + db * db < 300;
  }
  function matOf(o) { const m = o && o.material; return Array.isArray(m) ? m[0] : m; }
  // (the shirt's own cuff, that looks out of a jacket's sleeve, wornkit cuffs: it is what lies on the watch then)
  function shirtOf(rig, fore) { const c = rig && rig._cuffs; if (c) for (const m of c) if (m.parent === fore && m.geometry.userData.limb) return m; return null; }
  const SKINS = ["head", "hands"];
  function sleevedNow(rig, fore) {
    const m = matOf(fore);
    if (!m) return false;
    const ink = CBZ.tattoo && CBZ.tattoo.isInk && CBZ.tattoo.isInk(m);
    if (m.map && !ink) return true;
    if (!m.color || !m.color.getHex) return !!(fore.userData && fore.userData.limb && fore.userData.limb.variant === "cloth");
    const hex = m.color.getHex();
    if (rig && rig.skinTone != null && hexNear(hex, rig.skinTone | 0)) return false;
    // the live skin (heritage repaints it off the build tone): the head's, else
    // the hand's — a glove the colour of the sleeve must not read as skin
    const sk = rig && rig.skinSlots;
    let live = null;
    for (const slot of SKINS) {
      const sm = matOf(sk && sk[slot] && sk[slot][0]);
      if (sm && sm.color && (!sm.map || (CBZ.tattoo && CBZ.tattoo.isInk && CBZ.tattoo.isInk(sm)))) { live = sm.color.getHex(); break; }
    }
    if (live != null && hexNear(hex, live)) return false;
    if (rig && rig.skinTone == null && live == null) return !!(fore.userData && fore.userData.limb && fore.userData.limb.variant === "cloth");
    return true;
  }
  function rigPlacement(rig, right) {
    const anchor = right ? rightAnchorOf(rig) : anchorOf(rig);
    const fore = rig && rig.skinSlots && rig.skinSlots.armsLower && rig.skinSlots.armsLower[right ? 1 : 0];
    if (!anchor || !fore || !fore.geometry) return null;
    const tw = fore.rotation.y;
    fore.rotation.y = 0;
    try {
      const M = matrixTo(fore, anchor);
      if (!M) return null;
      const lm = CBZ.charArmLandmarks ? CBZ.charArmLandmarks(rig) : null;
      // the crease: the landmark, else the forearm mesh's own bottom
      let crease = lm && isFinite(lm.handTop) ? lm.handTop : null;
      const probe = sliceSection(fore.geometry, M, 1, crease != null ? crease + 0.05 : -1e9);
      if (!probe) return null;
      if (crease == null) crease = probe.min;
      // the head's scale: the hand's (rig units per metre, as drawn)
      const arm = rig.parts && (right ? rig.parts.ra : rig.parts.la);
      const hand = arm && arm.userData && arm.userData.cap;
      const sec0 = sliceSection(fore.geometry, M, 1, crease + 0.05);
      const hs = hand && hand.scale && hand.scale.x > 0 ? hand.scale.x : sec0.hu / REF_HALF_WRIST;
      const side = sideOf(anchor);
      // wrist frame: X = 12 o'clock, Y = toward the elbow, Z = dorsal (outboard)
      const q = new THREE.Quaternion().setFromRotationMatrix(_m4.makeBasis(
        new THREE.Vector3(0, 0, -side), new THREE.Vector3(0, 1, 0), new THREE.Vector3(side, 0, 0)));
      const covered = sleevedNow(rig, fore);
      const sig = fore.geometry.uuid + "|" + q4(fore.scale.x) + "|" + q4(fore.scale.z) + (covered ? "|s" + (shirtOf(rig, fore) ? 1 : "") : "|b");
      if (covered) {
        // UNDER THE SLEEVE: the real wrist (the hand's own, a little up the
        // arm) inside the cloth, the strap 2-4 cm (hand) above the hem,
        // the head dropped to the hem and sunk under the fabric (sync)
        const WR = CBZ.fpHands && CBZ.fpHands.WRIST;
        // the cloth's narrowest inside over the strap's width, less the strap's
        // own build. A tight cuff (a bare-shaped loft dressed as a sleeve hugs
        // the wrist) has no room 3 cm up: the strap slides up the arm until it
        // fits inside, and the head still drops to the hem
        let y = crease + 0.030 * hs, wr = null;
        for (let up = 0.030; up <= 0.0601; up += 0.005) {
          const yy = Math.min(probe.max - 0.02, crease + up * hs);
          let cu = Infinity, cw = Infinity;
          for (let dy = -0.012; dy <= 0.0121; dy += 0.004) {
            const c = sliceSection(fore.geometry, M, 1, yy + dy * hs);
            cu = Math.min(cu, c.hu); cw = Math.min(cw, c.hw);
          }
          y = yy; wr = wristUnderSleeve(cu, cw, hs, WR ? null : sec0);
          if (wr.fits) break;
        }
        const at = sliceSection(fore.geometry, M, 1, y);
        return { anchor: anchor, fit: makeFit(wr.a, wr.b, 0.7, hs), pos: new THREE.Vector3(at.cw, y, at.cu), quat: q, sig: sig,
          sleeve: true, drop: y - crease - 0.0065 * hs, crease: crease, foreGeo: (shirtOf(rig, fore) || fore).geometry, foreInv: M.clone().invert() };
      }
      const y = Math.min(probe.max - 0.02, crease + (0.0215 + 0.0045) * hs);
      const sec = sliceSection(fore.geometry, M, 1, y);
      return { anchor: anchor, fit: makeFit(sec.hu, sec.hw, sec.sq, hs), pos: new THREE.Vector3(sec.cw, y, sec.cu), quat: q, sig: sig, sleeve: false, drop: 0, crease: crease };
    } finally {
      fore.rotation.y = tw;
      fore.updateMatrix();
    }
  }
  /* How far a head sinks toward the arm so nothing of it above the hem is
     outside the sleeve: measured against the cloth loft itself
     (CBZ.humanLimbHalfAt, flats 3.4% in), by bisection, once per mount. */
  const _sv = new THREE.Vector3(), _sq = new THREE.Quaternion();
  function sleeveSink(place, style) {
    if (!place.sleeve || !CBZ.humanLimbHalfAt) return 0;
    const f = place.fit, pos = headGeometry(style).attributes.position;
    const out = function (sink) {
      for (let i = 0; i < pos.count; i++) {
        _sv.fromBufferAttribute(pos, i).multiplyScalar(f.s);
        _sv.y -= place.drop; _sv.z += f.b + CLEAR * f.s - sink;
        _sv.applyQuaternion(place.quat).add(place.pos);
        if (_sv.y <= place.crease + 0.001) continue;
        _sv.applyMatrix4(place.foreInv);
        const h = CBZ.humanLimbHalfAt(place.foreGeo, _sv.y);
        if (h && Math.hypot(_sv.x / (h.hx * 0.96), (_sv.z - h.cz) / (h.hz * 0.96)) > 1) return true;
      }
      return false;
    };
    if (!out(0)) return 0;
    let lo = 0, hi = 0.04 * f.s;
    for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (out(m)) lo = m; else hi = m; }
    return hi;
  }

  /* ------------------------------------------------------------ roles */
  function rnd(seed, salt) {
    let h = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function pickOf(list, r) { return list[Math.min(list.length - 1, Math.floor(r * list.length))]; }
  /* What this person wears on their wrist. `rec` = an outfit catalog record
     (city/outfits.js) when the wardrobe dressed them; else the build colours. */
  function roleFor(rig, c, rec, R) {
    const age = rig.ageYears;
    if (rig.child || (age != null && age < 16)) {
      return { tier: "kid", style: (age != null && age >= 7 && R(1) < 0.3) ? "kid" : null };
    }
    if (rec) {
      const id = rec.id || "", tier = rec.tier || "", nm = rec.name || "";
      if (tier === "kid" || rec.kid) return { tier: "kid", style: R(1) < 0.3 ? "kid" : null };
      if (tier === "institution") return { tier: "institution", style: R(2) < 0.55 ? "clear" : (R(3) < 0.45 ? "resin" : null) };
      if (id === "warden" || rec.uniform === "warden") return { tier: "law", style: "goldDress" };
      if (id === "swat" || id === "soldier" || id === "ski_patrol" || id === "tactical") return { tier: "law", style: "tactical" };
      if (rec.uniform === "detail" || /protective/i.test(nm) || id === "security") return { tier: "law", style: null };
      if (rec.cop || tier === "law") return { tier: "law", style: R(2) < 0.8 ? "police" : "tactical" };
      if (id === "pilot") return { tier: "work", style: "pilot" };
      if (id === "doctor") return { tier: "work", style: R(2) < 0.7 ? "steel" : "smart" };
      if (id === "athletic" || id === "racer" || id === "lifeguard") return { tier: "work", style: R(2) < 0.5 ? "smart" : "tactical" };
      if (tier === "apex") return { tier: "apex", style: pickOf(["gold", "patek", "goldDress", "gold"], R(2)) };
      if (tier === "money") return { tier: "money", style: pickOf(["gold", "twoTone", "twoTone", "steel", "steelBlack"], R(2)) };
      if (tier === "fit") return { tier: "fit", style: R(2) < 0.35 ? null : pickOf(["steel", "smart", "steelBlack", "field"], R(3)) };
      if (tier === "work") return { tier: "work", style: R(2) < 0.45 ? null : pickOf(["field", "resin", "smart", "steel"], R(3)) };
      return { tier: "street", style: R(2) < 0.5 ? null : pickOf(["resin", "smart", "field", "resin"], R(3)) };
    }
    if (c && c.stripes) return { tier: "institution", style: R(2) < 0.55 ? "clear" : (R(3) < 0.45 ? "resin" : null) };
    if (c && c.badge) return { tier: "law", style: "police" };
    return { tier: "street", style: R(2) < 0.5 ? null : pickOf(["resin", "smart", "field", "steel"], R(3)) };
  }
  // the protagonist always has a watch (and in first person it is the clock)
  const PLAYER_DEFAULT = { institution: "clear", law: "police", kid: "kid", apex: "gold", money: "twoTone" };

  /* ------------------------------------------------------------ the roster */
  const reg = [];
  const anchorRig = new WeakMap();
  const mounted = new Set();
  const parked = [];       // WeakRefs to bodies detached long enough to leave the roster
  let cursor = 0;
  function recOf(rig) { return rig && rig._ww || null; }
  function fit(rig, c) {
    if (!rig || !rig.group || rig._ww) return rig ? rig._ww : null;
    const seed = ((rig.phase || Math.random() * 6.28) * 1e6) | 0;
    const R = function (s) { return rnd(seed, s); };
    const role = roleFor(rig, c || null, null, R);
    const r = { rig: rig, seed: seed, R: R, tier: role.tier, role: role.style, over: null, overMark: null, inst: null, place: null, near: false, detachedT: 0 };
    rig._ww = r;
    const an = anchorOf(rig);
    if (an) anchorRig.set(an, rig);
    reg.push(r);
    return r;
  }
  // (taken apart for good: city/peds.js rigRelease)
  function forget(rig) { const r = recOf(rig); if (!r) return; unmount(r); const i = reg.indexOf(r); if (i >= 0) { reg.splice(i, 1); if (cursor >= i) cursor = Math.max(0, cursor - 1); } rig._ww = null; }
  // the wardrobe dressed this body: re-roll the role watch against the record
  function restyle(rig, rec) {
    const r = recOf(rig) || fit(rig, null);
    if (!r || !rec) return;
    const role = roleFor(rig, null, rec, r.R);
    r.tier = role.tier; r.role = role.style;
  }
  function styleOf(r) {
    if (!r) return null;
    // NO WATCH ON YOU IN THE PRISON (owner: the jail's 24-hour clock "isn't
    // shown"). A commissary LCD on your own wrist would print the hour every
    // time your hands are up. The sky, the PA and the screws tell it.
    const G = CBZ.game;
    if (r.rig === CBZ.playerChar && G && G.mode === "escape" && G.role !== "cop") return null;
    if (r.over) return r.over;
    if (r.role) return r.role;
    if (r.rig === CBZ.playerChar && !r.rig.child) return PLAYER_DEFAULT[r.tier] || "field";
    return null;
  }
  // where a rig lives: "world" (CBZ.scene), "studio" (another scene: a portrait), or null. (Your own hidden body
  // still lives: first person draws its arms)
  function placeOf(rig) {
    let o = rig.group, top = null;
    for (let i = 0; o && i < 24; i++) { if (o.visible === false && !(o === rig.group && rig === CBZ.playerChar)) return null; top = o; o = o.parent; }
    if (!top || top === rig.group) return null;
    if (CBZ.scene && top === CBZ.scene) return "world";
    return top.isScene ? "studio" : null;
  }
  function unmount(r) {
    if (r.inst) {
      if (r.inst.userData.ww.near) setNear(r.inst, false);
      if (r.inst.parent) r.inst.parent.remove(r.inst);
      strapGive(r.inst);
      r.inst = null;
    }
    mounted.delete(r);
  }
  const _twq = new THREE.Quaternion(), _twY = new THREE.Vector3(0, 1, 0);
  function sync(r, cam) {
    const rig = r.rig;
    if (r.overMark && r.overMark.parent !== r.place_anchor) { r.over = null; r.overMark = null; }
    const style = styleOf(r);
    const where = style ? placeOf(rig) : null;
    if (!where) {
      unmount(r);
      if (!rig.group.parent) { r.detachedT = r.detachedT || nowReal(); }
      return;
    }
    r.detachedT = 0;
    let near = where === "studio" || rig === CBZ.playerChar;
    if (!near) {
      const e = rig.group.matrixWorld.elements;
      if (!cam) { unmount(r); return; }
      const dx = e[12] - cam.x, dy = e[13] - cam.y, dz = e[14] - cam.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > VIS_D * VIS_D) { unmount(r); return; }
      near = d2 < NEAR_D * NEAR_D;
    }
    // measure (once per forearm shape)
    const fore = rig.skinSlots && rig.skinSlots.armsLower && rig.skinSlots.armsLower[0];
    const covered = !!(fore && sleevedNow(rig, fore));
    // Under a long sleeve on a third-person NPC, the cuff covers the wrist —
    // hiding the watch avoids detached lugs & metal edges sticking out at hip height.
    if (covered && rig !== CBZ.playerChar) { unmount(r); return; }
    // (re-measured when the shape changes OR the forearm is dressed / undressed)
    const sig = fore && fore.geometry ? fore.geometry.uuid + "|" + q4(fore.scale.x) + "|" + q4(fore.scale.z) + (covered ? "|s" + (shirtOf(rig, fore) ? 1 : "") : "|b") : "";
    if (!r.place || r.place.sig !== sig) {
      r.place = rigPlacement(rig);
      if (r.inst) unmount(r);
      if (!r.place) return;
    }
    if (r.inst && (r.inst.userData.ww.style !== style || r.inst.parent !== r.place.anchor)) unmount(r);
    if (!r.inst) {
      r.inst = buildInstance(style, r.place.fit, false);
      seatHead(r.inst, r.place.fit, r.place.drop, sleeveSink(r.place, style));
      if (r.place.sleeve && r.inst.children[0]) r.inst.children[0].visible = false;
      r.place.anchor.add(r.inst);
      r.tw = null;
    }
    // the forearm pronates with a gun hand (character.js wristTwist): so does the watch on it
    const tw = fore ? fore.rotation.y : 0;
    if (r.tw !== tw) {
      r.tw = tw;
      _twq.setFromAxisAngle(_twY, tw);
      r.inst.position.copy(r.place.pos).applyQuaternion(_twq);
      r.inst.quaternion.copy(r.place.quat).premultiply(_twq);
      r.inst.userData.foreTwist = tw;           // (fphands relMatrix: your own arm is drawn without the twist)
    }
    r.place_anchor = r.place.anchor;
    setNear(r.inst, near);
    mounted.add(r);
  }

  /* ------------------------------------------------------------ overrides (bling)
     attach(anchor, look) puts THAT watch on the rig owning `anchor` in place
     of its role watch; the returned marker is the handle — detach(marker), or
     simply removing it from the anchor (the portrait's strip), gives the wrist
     back to the role watch. Null if the anchor is no known wrist. */
  function attach(anchor, look) {
    const style = styleKey(look);
    const rig = anchor && anchorRig.get(anchor);
    if (!style || !rig) return null;
    const r = recOf(rig) || fit(rig, null);
    const mark = new THREE.Object3D();
    mark.name = "wristwatch-override";
    mark.userData.wristwatch = style;
    mark.userData.wwRig = rig;
    anchor.add(mark);
    r.over = style; r.overMark = mark; r.place_anchor = anchor;
    sync(r, camPos());
    return mark;
  }
  function detach(mark) {
    if (!mark) return;
    const rig = mark.userData && mark.userData.wwRig, r = recOf(rig);
    if (mark.parent) mark.parent.remove(mark);
    if (r && r.overMark === mark) { r.over = null; r.overMark = null; sync(r, camPos()); }
  }

  /* ------------------------------------------------------------ the wardrobe seam
     city/outfits.js's recolorRig IS the dressing (CBZ.human.dress delegates to
     it); wrap it lazily, as armor.js / pelts.js already do, so the role watch
     follows the record the body was dressed in. */
  function wrapRecolor() {
    const orig = CBZ.cityRecolorRig;
    if (typeof orig !== "function") return false;
    if (orig._wwWrapped) return true;
    const w = function (ch, colors, rec) {
      const ret = orig.apply(this, arguments);
      try { if (rec && ch && ch.skinSlots) restyle(ch, rec); } catch (e) { /* never break dressing */ }
      return ret;
    };
    w._wwWrapped = true; w._wwOrig = orig;
    CBZ.cityRecolorRig = w;
    return true;
  }

  /* ------------------------------------------------------------ per frame */
  const _cam = new THREE.Vector3();
  function camPos() {
    const c = CBZ.camera;
    if (!c || !c.matrixWorld) return null;
    const e = c.matrixWorld.elements;
    return _cam.set(e[12], e[13], e[14]);
  }
  let _wrappedDress = false;
  function update(dt) {
    _frame++;
    if (!_wrappedDress) _wrappedDress = wrapRecolor();
    tickLume(dt || 0.016);
    const cam = camPos();
    // what is mounted: re-judged every frame (it is a short list)
    mounted.forEach(function (r) { sync(r, cam); });
    // the roster, a slice at a time; long-detached bodies are forgotten
    const n = reg.length;
    if (n) {
      const now = nowReal();
      for (let i = 0; i < Math.min(SLICE, n); i++) {
        cursor = (cursor + 1) % reg.length;
        const r = reg[cursor];
        if (!r) continue;
        /* A BODY DETACHED FOR A WHILE LEAVES THE ROSTER, AND THE ROSTER STOPS
           OWNING IT. It used to be kept until the roster passed 2000 bodies,
           so every crowd the disaster island dropped at a new match (99 rigs,
           their meshes and arrays) stayed alive here for twenty matches
           (tools/probes/disaster-leak.mjs). A pooled crowd parks bodies
           off-graph and brings them back, so a parked body is remembered
           WEAKLY: back on the graph it rejoins the roster with its own
           record; dropped for good, the GC takes it and the note. */
        if (r.detachedT && now - r.detachedT > 1.5) {
          unmount(r); reg.splice(cursor, 1); cursor--;
          if (r.rig && typeof WeakRef === "function") parked.push(new WeakRef(r.rig));
          else if (r.rig) r.rig._ww = null;
          if (!reg.length) break;
          continue;
        }
        if (!mounted.has(r)) sync(r, cam);
      }
    }
    // the parked bodies: back on the graph -> back on the roster; gone -> forgotten
    if (parked.length && (_frame % 30) === 0) {
      for (let i = parked.length - 1; i >= 0; i--) {
        const rig = parked[i].deref();
        if (rig && !(rig.group && rig.group.parent)) continue;
        parked[i] = parked[parked.length - 1]; parked.pop();
        if (rig && rig._ww) { rig._ww.detachedT = 0; reg.push(rig._ww); }
      }
    }
    const pr = recOf(CBZ.playerChar);
    if (pr && !mounted.has(pr)) sync(pr, cam);
    if (LATE.size && _frame % 60 === 0) strapLate(nowReal());
    const t = clockNow();
    mounted.forEach(function (r) { if (r.inst) tickInstance(r.inst, t); });
  }
  if (typeof CBZ.onUpdate === "function") CBZ.onUpdate(36.2, update);
  else if (typeof CBZ.onAlways === "function") CBZ.onAlways(36.2, update);
  wrapRecolor();

  /* ------------------------------------------------------------ a display piece
     A watch on a shop pillow (city/jewelry.js): wrapped round a cylinder of
     radius `radius` whose axis is +X, dial tilted `tilt` rad up from +Z, the
     right way up for whoever stands there.
     Real metres. Nobody ticks it: its hands are shapes that turn themselves
     (core/clockface.js turn), shared by every copy of the piece. */
  const _shopHands = Object.create(null);
  function shopHands(style) {
    if (_shopHands[style]) return _shopHands[style];
    const H = handGeometries(style), out = {};
    for (const k of ["hour", "minute", "second"]) { const g = out[k] = H[k].clone(); g._shared = true; if (CBZ.clock && CBZ.clock.turn) CBZ.clock.turn(g, { axis: "z", hands: [[0, g.attributes.position.count, k[0]]] }); }
    return (_shopHands[style] = out);
  }
  function display(look, radius, tilt) {
    const style = styleKey(look) || "steel";
    const f = makeFit(radius, radius, 0.7);
    const inst = buildInstance(style, f, false);
    setNear(inst, true);
    const n = inst.userData.ww.near;
    if (!n.lcd) { const H = shopHands(style); for (const k of ["hour", "minute", "second"]) { n[k].geometry = H[k]; n[k].rotation.z = 0; n[k].userData.live = true; } }
    const t = tilt || 0, c = Math.cos(t), s = Math.sin(t);
    inst.quaternion.setFromRotationMatrix(_m4.makeBasis(
      new THREE.Vector3(0, c, -s), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, s, c)));
    return inst;
  }

  /* A WATCH FOR SALE, all of it one shape: fastened round nothing (or round its pillow), its face tilted up at who looks down on it,
     standing on y 0, front +z, metres; its hands at nine past ten, as in every window. far: as seen across the shop.
     -> { geo, mat: [watch, clear, crystal] } (a group for each it has) */
  const _shelf = Object.create(null);
  function shelf(look, far, pillow) {
    const style = styleKey(look) || "steel", tiny = far === 2, key = style + (tiny ? "|tiny" : far ? "|far" : "") + (pillow ? "|" + pillow : ""), M = mats(); if (_shelf[key]) return _shelf[key];
    const S = STYLES[style], fit = makeFit(0.030, 0.0265, 0.72), k = new Kit(!far), tilt = 0.62, c = (k.tiny = tiny, Math.cos(tilt)), n = Math.sin(tilt);
    buildStrap(k, style, fit);
    if (pillow) { k.of("velvet", null, pillow); cushion(k, 7, fit.a, fit.b, tiny ? 8 : far ? 12 : 28, tiny ? 2 : far ? 3 : 7); }
    k.up = fit.b + CLEAR; buildHead(k, style);
    if (tiny) { /* (its hands are too thin to see) */ }
    else if (S.digital) { if (!far || !S.glow) { k.of(S.glow ? "white" : "ink"); lcdLayout(S).forEach(function (Q) { if (Q.d < 4 && SEG["1009"[Q.d]].indexOf(Q.name) < 0) return; const V = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (e) { const ty = Q.cy + Q.hy * e[1], tx = Q.cx + Q.hx * e[0] + ty * 0.12; return k.v(ty, -tx, dialZ(S) + 0.00012); }); k.quad(SL.marks, V[0], V[1], V[2], V[3], 0, 0, 1); }); } }
    else for (const h of [["hour", (10 + 9 / 60) / 12], ["minute", 9 / 60], ["second", 36 / 60], ["fourth", 0.42]]) { const a = -h[1] * TAU; k.turned = [Math.cos(a), Math.sin(a)]; const at = k.n; if (far && h[0] === "second") continue; buildHands(k, style, h[0], SL.marks); k.turned = null; if (S.sub && h[0] === "second") for (let i = at; i < k.n; i++) k.p[i * 3] -= dialRad(S) * S.sub[0]; }
    if (!far) buildCrystal(k, S, 6);
    let lo = 1e9; for (let i = 0; i < k.n * 3; i += 3) { const x = k.p[i], y = k.p[i + 1], z = k.p[i + 2]; k.p[i] = -y; k.p[i + 1] = x * c + z * n; k.p[i + 2] = -x * n + z * c; lo = Math.min(lo, k.p[i + 1]); }
    for (let i = 1; i < k.n * 3; i += 3) k.p[i] -= lo;
    const geo = finish(k, S.m, 6); if (CBZ.putAway) CBZ.putAway(geo);
    return (_shelf[key] = { geo: geo, mat: [M.w, M.clear, M.crystal], style: style });
  }
  // the little pillow it is fastened round
  function cushion(k, slot, a, b, seg, n) {
    const w = 0.0275, rows = []; for (let j = 0; j <= n; j++) { const u = j / n * 2 - 1, r = Math.pow(1 - Math.pow(Math.abs(u), 3.2), 0.5) * 0.36 + 0.62; const ring = []; for (let i = 0; i < seg; i++) { const t = i / seg * TAU, cx = Math.cos(t), cz = Math.sin(t), e = 1 / Math.pow(Math.pow(Math.abs(cx), 2.6) + Math.pow(Math.abs(cz), 2.6), 1 / 2.6); ring.push(k.v(cx * e * a * r, u * w, cz * e * b * r)); } rows.push(ring); }
    for (let j = 0; j < n; j++) for (let i = 0; i < seg; i++) { const q = (i + 1) % seg, t = (i + 0.5) / seg * TAU; k.quad(slot, rows[j][i], rows[j][q], rows[j + 1][q], rows[j + 1][i], Math.cos(t), 0, Math.sin(t)); }
    for (const j of [0, n]) { const o = k.v(0, j ? w : -w, 0); for (let i = 0; i < seg; i++) k.quad(slot, o, rows[j][i], rows[j][(i + 1) % seg], o, 0, j ? 1 : -1, 0); }
  }

  CBZ.wristwatch = {
    version: 2,
    STYLES: STYLES,
    LOOK_STYLE: LOOK_STYLE,
    forget: forget,
    fit: fit,                       // character.js: every body built
    restyle: restyle,               // (rig, outfitRecord) — the wardrobe wrapper calls it
    wear: function (rig, style) {   // force a role watch (null = bare wrist)
      const r = recOf(rig) || fit(rig, null);
      if (r) { r.role = style ? styleKey(style) : null; sync(r, camPos()); }
      return r ? r.role : null;
    },
    styleOf: function (rig) { return styleOf(recOf(rig)); },
    attach: attach, detach: detach, display: display, shelf: shelf, named: named, whenSheet: whenSheet, coming: function () { mats(); return _sheet === 1; },
    // the measured wrist (either arm) for anything else worn there: { anchor,
    // fit {a, b, s}, pos, quat (X 12 o'clock, Y to the elbow, Z dorsal), sleeve }
    wristPlace: function (rig, right) { try { return rigPlacement(rig, !!right); } catch (e) { return null; } },
    count: function () { return mounted.size; },
    _test: { sliceSection, makeFit, rigPlacement, buildInstance, setNear, tickInstance, headGeometry, strapGeometry, loopPath, sync, recOf, lcdLayout, setLcd, SEG, gameHours, update, sheet: { TILES, STRAPS, SHEET } },
  };
})();

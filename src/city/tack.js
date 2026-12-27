/* ============================================================
   city/tack.js — CBZ.tack: WHAT A HORSE WEARS, AND WHO SITS ON IT.

   The pieces are modelled on the sculpted horse itself (tools/sculpt/tack.py ->
   assets/animals/horse_tack.bin: saddles, cloths, bridles, bits, stirrups), so
   they lie on it; here they are bent into the breed, dressed in leather, wool,
   steel, and hung on the horse's own bones.

     CBZ.tack.put(group, { saddle, pad, bridle, breast, number, blinkers, halter })
                                      group: any horse of ours (its userData.beast)
     CBZ.tack.mesh(id)                a piece on its own, for a rack in a shop
     CBZ.tack.IDS                     what there is: { saddles, pads, bridles }
     CBZ.tack.sit(group, ch, style)   a person of ours on its back -> a Seat
         style "western" | "jockey" | "english" | "bare"
         seat.update(dt, { urge })    after the horse has moved: puts him there
         seat.up(from) / seat.down()  climbs on from the left, or gets off (seat.t 0..1)
         seat.end()                   lets go of him
     CBZ.tack.dressJockey(ch, { body, sleeves, cap, pattern, accent })
     CBZ.cityRide.carry(H, style) / drop(x, z)    the player on a horse somebody else moves

   Rest places are in the sculptor's units (withers = 1), carried by the bones.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE || !CBZ.animalMesh) return;
  const A = CBZ.animalMesh, W = A.KINDS.horse.W, V3 = THREE.Vector3;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; }, lerp = function (a, b, k) { return a + (b - a) * k; }, ss = function (a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const ease = function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };

  // ================================================================ WHAT THERE IS
  /* hide, trim (its edges and straps), seat, wood, metal, art: 0 plain 1 basket stamp 2 flowers carved */
  const STOCK = ["western", "cinch", "strings"], SILVER = 0xc9ccd0, STEEL = 0x9ea3a8, GOLD = 0xd0a24a;
  const SADDLES = {
    saddle_cordura: { hide: 0x4a4b4e, trim: 0x6a4a30, seat: 0x7a6248, wood: 0x2b2a29, cloth: 1 },
    saddle_trail: { hide: 0x7a4a28, trim: 0x55331c, seat: 0x4c3222, wood: 0x9a7040 },
    saddle_roper: { hide: 0x8d5226, trim: 0x5f3416, seat: 0x9a6b42, wood: 0x8d5226, horn: 0xe6dfcf, art: 1, conchos: 1 },
    saddle_barrel: { hide: 0xb0733a, trim: 0x7d4a1f, seat: 0x2d8a8c, wood: 0x9aa0a6, wmetal: 1, art: 2, conchos: 1, metal: SILVER },
    saddle_parade: { hide: 0x45352b, trim: 0x2a201a, seat: 0x35291f, wood: 0x45352b, horn: SILVER, art: 2, conchos: 1, plates: 1, taps: 1, metal: SILVER },
    saddle_custom: { hide: 0x5c1f1b, trim: 0xd8c8a6, seat: 0xd8c8a6, wood: 0x5c1f1b, horn: GOLD, art: 2, conchos: 1, plates: 1, metal: GOLD },
    saddle_english: { kind: "e", hide: 0x5a331c, trim: 0x4a2916, seat: 0x643a21 },
    saddle_race: { kind: "r", hide: 0x2f2e31, trim: 0x3a393c, seat: 0x343336 },
    saddle_pad: { kind: "b", hide: 0x4a3a2c, trim: 0x2e2019, seat: 0x4a3a2c, fleece: 0x8a7a62 },
  };
  /* style: 0 plain 1 stripes across 2 navajo steps */
  const PADS = {
    pad_army: { c: [0x74756c, 0x1d1e20], w: 1 }, pad_felt: { c: [0x6a5038, 0x4a3524], w: 0 },
    pad_red: { c: [0x7a2a22, 0xe6d9bd, 0x1c1a1a, 0xc98a3a], w: 2 }, pad_blue: { c: [0x27436b, 0xd9c9a0, 0xf0ece2, 0x8d3a2a], w: 2 }, pad_wool: { c: [0x15605f, 0x121416, 0xb9693a, 0xe9e2d2], w: 1 },
    pad_numnah: { c: [0xeeece4, 0xd9d6cc], w: 0, cut: "numnah" },
  };
  const BRIDLES = {
    bridle_halter: { kind: "halter", hide: 0x2f5a8a }, bridle_work: { kind: "west", hide: 0x5b3820, trim: 0x3d2414 }, bridle_ranch: { kind: "west", hide: 0x8d5226, trim: 0x5f3416, art: 1 },
    bridle_show: { kind: "west", hide: 0x17120f, trim: 0x0d0b0a, silver: 1, art: 2, metal: SILVER }, bridle_race: { kind: "race", hide: 0x1c1613, trim: 0x17120f }, bridle_english: { kind: "race", hide: 0x3f2415, trim: 0x33200f },
  };
  const SHORT_B = { western: "work", halter: "halter", silver: "show", parade: "show" };
  const SHORT = { western: "saddle_trail", ranch: "saddle_trail", roper: "saddle_roper", show: "saddle_barrel", parade: "saddle_parade", english: "saddle_english", race: "saddle_race", jockey: "saddle_race", bareback: "saddle_pad", endurance: "saddle_pad" };
  // the colours of the trap, 1 to 12: cloth, number
  const CLOTHS = [null, [0xb3202a, 0xffffff], [0xeeeae0, 0x141414], [0x1f3f94, 0xffffff], [0xe6c02a, 0x141414], [0x1f7a3d, 0xffffff], [0x17171a, 0xe9c63a], [0xe0701c, 0x141414], [0xe79ab4, 0x141414], [0x35aeb0, 0x141414], [0x57318a, 0xffffff], [0x8a8d90, 0x9b1c22], [0x9cc83a, 0x141414]];
  const lookOf = function (table, id) {
    if (id && typeof id === "object") return id; id = table[id] ? id : (table === SADDLES ? SHORT[id] : "bridle_" + (SHORT_B[id] || id)) || id; const own = table[id], shop = CBZ.tackShop && CBZ.tackShop.ITEMS && CBZ.tackShop.ITEMS[id];
    if (!own) return shop && shop.hide != null ? Object.assign({}, table === SADDLES ? SADDLES.saddle_trail : BRIDLES.bridle_work, shop) : null;
    return own;
  };

  // ================================================================ LEATHER, WOOL, STEEL
  const lin = function (hex) { return new THREE.Color(hex).convertSRGBToLinear(); }, NM = 13;
  //                hide  trim  seat metal wood wool numb  web rubb flee rope horn bind
  const GLOSS = [20, 16, 26, 90, 40, 6, 8, 10, 14, 4, 8, 50, 30], SPEC = [.055, .045, .085, .95, .10, .01, .02, .03, .05, .0, .03, .16, .08];
  let carveT = null;
  /* what a stamp and a swivel knife leave in it, as a height: r flowers and leaves on a matted ground, g basket stamp */
  function carving() {
    if (carveT) return carveT; const n = 256, pic = function (f) { const c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d"); f(x); return x.getImageData(0, 0, n, n).data; };
    let s = 11; const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const flowers = pic(function (x) {
      x.fillStyle = "#383838"; x.fillRect(0, 0, n, n); for (let i = 0; i < 2600; i++) { x.fillStyle = rnd() < .5 ? "#1c1c1c" : "#4c4c4c"; x.fillRect(rnd() * n, rnd() * n, 2, 2); }
      const all = function (f) { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { x.save(); x.translate(a * n, b * n); f(); x.restore(); } };
      const leaf = function (px, py, an, L) { all(function () { x.translate(px, py); x.rotate(an); const g = x.createLinearGradient(0, -L * .3, 0, L * .3); g.addColorStop(0, "#e8e8e8"); g.addColorStop(.5, "#8c8c8c"); g.addColorStop(1, "#d8d8d8"); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(L * .3, -L * .42, L * .8, -L * .3, L, 0); x.bezierCurveTo(L * .7, L * .22, L * .3, L * .3, 0, 0); x.fill(); x.strokeStyle = "#141414"; x.lineWidth = 1.6; x.stroke(); x.beginPath(); x.moveTo(3, 0); x.quadraticCurveTo(L * .5, -L * .08, L * .86, 0); x.stroke(); }); };
      const stem = function (cx, cy, r, a0, a1) { all(function () { x.lineCap = "round"; x.strokeStyle = "#141414"; x.lineWidth = 9; x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke(); x.strokeStyle = "#c8c8c8"; x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke(); }); };
      const rose = function (px, py, R) { all(function () { x.translate(px, py); for (let ring = 0; ring < 2; ring++) for (let k = 0; k < 5; k++) { x.save(); x.rotate(k * 1.2566 + ring * .63); const r = R * (ring ? .62 : 1), g = x.createRadialGradient(0, 0, r * .1, 0, 0, r); g.addColorStop(0, "#5a5a5a"); g.addColorStop(.7, "#d0d0d0"); g.addColorStop(1, "#ffffff"); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(r * .35, -r * .62, r * .9, -r * .62, r, -r * .12); x.lineTo(r * .9, 0); x.lineTo(r, r * .12); x.bezierCurveTo(r * .9, r * .62, r * .35, r * .62, 0, 0); x.fill(); x.strokeStyle = "#101010"; x.lineWidth = 1.8; x.stroke(); x.restore(); } x.fillStyle = "#e0e0e0"; x.beginPath(); x.arc(0, 0, R * .2, 0, 7); x.fill(); x.stroke(); }); };
      stem(70, 74, 52, .3, 5.2); stem(196, 200, 54, 3.5, 8.5); stem(196, 68, 46, 1.6, 6.2); stem(66, 200, 48, -1.2, 3.4);
      for (const c of [[70, 74, 52], [196, 200, 54], [196, 68, 46], [66, 200, 48]]) for (let k = 0; k < 7; k++) { const a = k * .9 + c[0]; leaf(c[0] + Math.cos(a) * c[2], c[1] + Math.sin(a) * c[2], a + (k % 2 ? .9 : 2.3), 30 + rnd() * 12); }
      rose(70, 74, 34); rose(196, 200, 36); rose(196, 68, 27); rose(66, 200, 28);
    });
    const D = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4, u = (x + y) / 32, v = (x - y + 256) / 32, k = (Math.floor(u) + Math.floor(v)) % 2, a = k ? u % 1 : v % 1, b = k ? v % 1 : u % 1, lob = Math.pow(Math.sin(Math.PI * a), .35) * (.45 + .55 * Math.pow(Math.abs(Math.sin(Math.PI * 3 * b)), .5)) * Math.pow(Math.sin(Math.PI * b), .2);
      D[o] = flowers[o]; D[o + 1] = 255 * clamp(lob, 0, 1); D[o + 2] = 255 * rnd(); D[o + 3] = 255;
    }
    carveT = new THREE.DataTexture(D, n, n, THREE.RGBAFormat); carveT.wrapS = carveT.wrapT = THREE.RepeatWrapping; carveT.magFilter = THREE.LinearFilter; carveT.minFilter = THREE.LinearMipmapLinearFilter; carveT.generateMipmaps = true; carveT.anisotropy = 4; carveT.needsUpdate = true; carveT._shared = true; return carveT;
  }
  const NUMS = {};
  function numberPic(no, back, ink) {
    const key = no + "|" + back + "|" + ink; if (NUMS[key]) return NUMS[key]; const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d"), css = function (h) { return "#" + ("000000" + h.toString(16)).slice(-6); };
    x.fillStyle = css(back); x.fillRect(0, 0, 256, 256); x.fillStyle = css(ink); x.textAlign = "center"; x.textBaseline = "middle"; const t = String(no); x.save(); x.translate(128, 136); x.scale(t.length > 1 ? .84 : 1.16, 1); x.font = "900 212px Arial, Helvetica, sans-serif"; x.fillText(t, 0, 0); x.restore();
    const T = NUMS[key] = new THREE.CanvasTexture(c); T.anisotropy = 4; T._shared = true; return T;
  }
  const HEAD_V = "attribute vec3 mark; attribute vec3 home; varying vec3 vMk; varying vec3 vHm; varying vec2 vTu; varying vec3 vEn; uniform vec3 uFoot[2];\n";
  const HEAD_F = "varying vec3 vMk; varying vec3 vHm; varying vec2 vTu; varying vec3 vEn; uniform vec3 uC[" + NM + "]; uniform vec2 uS[" + NM + "]; uniform vec4 uArt; uniform vec3 uW[4]; uniform sampler2D uCarve; uniform sampler2D uNum; uniform sampler2D uNz;\n" +
    "vec2 tkS; vec3 tkEnv = vec3(0.); float tkH = 0.;\n" +
    "vec3 tkBump(vec3 p, vec3 n, float h){ vec3 a = dFdx(p), b = dFdy(p), r1 = cross(b, n), r2 = cross(n, a); float d = dot(a, r1); vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(d) * n - g); }\n" +
    "vec3 navajo(vec2 t, vec3 a, vec3 b, vec3 c, vec3 d){ vec2 q = vec2(t.x, t.y * 1.02); float e = min(q.x, 1. - q.x); vec2 z = floor(vec2(e * 44., q.y * 30.)); float k = abs(mod(z.y, 10.) - 5.); vec3 o = a;" +
    " if (z.x < 1.) o = c; else if (z.x < 2.) o = b; else if (z.x < 8.) { float m = abs(z.x - 5.) + k; o = m < 2. ? d : m < 3. ? b : m < 4.6 ? c : a; } else if (z.x < 9.) o = b; else if (z.x < 10.) o = c; else if (z.x > 15. && z.x < 18.) o = mix(a, c, .55); return o; }\n" +
    "vec3 serape(vec2 t, vec3 a, vec3 b, vec3 c, vec3 d){ float e = min(t.x, 1. - t.x) * 60.; return e < 1.2 ? b : e < 3. ? a : e < 4. ? c : e < 6.5 ? b : e < 7.4 ? d : e < 9. ? b : e < 9.8 ? c : a; }\n";
  const DYE = "int mi = int(vMk.y * 16. * (255. / 256.) + .55); vec3 kc = uC[mi]; tkS = uS[mi]; float ed = vMk.z * .08; vec3 hp = vHm * 1.55; vec3 an = abs(normalize(vEn)); vec2 sp = an.y > .72 ? hp.xz : hp.xy; float far = clamp(length(fwidth(sp)) * 260., 0., 1.); float nz = texture2D(uNz, sp * 3.1).r, n2 = texture2D(uNz, sp * 21.).a;\n" +
    "if (mi < 3 || mi == 12) {\n" +
    " float gr = texture2D(uNz, sp * 60.).b; kc *= .82 + .30 * nz + .10 * (n2 - .5) * (1. - far); tkH = (gr * .00006 + n2 * .00016) * (1. - far);\n" +
    " float ar = uArt.x; if (mi == 0 && ar > .5) { vec3 cv = texture2D(uCarve, sp * (ar > 1.5 ? 6.2 : 6.5)).rgb; float h = ar > 1.5 ? cv.r : cv.g, on = smoothstep(.0135, .0165, ed); h = mix(.8, h, on); kc *= ar > 1.5 ? mix(.46, 1.16, h) : mix(.66, 1.08, h); tkH += h * .0013 * (1. - far * .8); tkS.y *= .6 + .7 * h; }\n" +
    " if (mi == 2) { float q = abs(fract(sp.x * 0. + hp.z * 0.) ); tkS.y *= .8; }\n" +
    " if (ed < .079 && uArt.w < .5) { vec3 gx = dFdx(hp), gy = dFdy(hp); float ex = dFdx(ed), ey = dFdy(ed); vec3 g = normalize(gx * ex / max(1e-9, dot(gx, gx)) + gy * ey / max(1e-9, dot(gy, gy)) + 1e-6); vec3 tn = cross(normalize(vEn), g); float al = dot(hp, tn); float ln = smoothstep(.0011, .0006, abs(ed - .0085)) , st = ln * step(.30, fract(al * 170.)) * (1. - far); kc = mix(kc * (1. - .35 * ln * (1. - far)), vec3(.62, .52, .36), st * .75 * step(.015, dot(uC[0], vec3(1.)) + .02)); tkH += st * .0004 - ln * .0003 * (1. - far);\n" +
    "  float rub = smoothstep(.006, .0, ed) * (.4 + .8 * n2); kc = mix(kc, kc * 1.55 + .012, rub * .55); }\n" +
    "} else if (mi == 3 || (mi == 11 && uArt.z > .5) || (mi == 4 && uArt.y > .5)) { float cv = texture2D(uCarve, sp * 9.).r; if (uArt.x > 1.5) { kc *= .55 + .6 * cv; tkH = cv * .0006 * (1. - far); } vec3 vd = normalize(vViewPosition), nn = normalize(vNormal), rr = reflect(-vd, nn); float up = rr.y; tkEnv = kc * (mix(vec3(.10, .09, .08), vec3(.62, .70, .80), smoothstep(-.15, .5, up)) + pow(clamp(up, 0., 1.), 8.) * .6); kc *= .22; tkS = vec2(90., .95); }\n" +
    "else if (mi == 4) { float g = texture2D(uNz, vec2(sp.x * 2.2, sp.y * 34.)).a; kc *= .72 + .5 * g; }\n" +
    "else if (mi == 5) { vec2 t = vTu; float wv = sin(sp.x * 1500.) * sin(sp.y * 1500.); vec2 cell = floor(t * vec2(150., 100.)) / vec2(150., 100.) + .003; kc = uArt.y > 1.5 ? navajo(cell, uW[0], uW[1], uW[2], uW[3]) : uArt.y > .5 ? serape(cell, uW[0], uW[1], uW[2], uW[3]) : uW[0]; if (ed < .010 && uArt.y < .5) kc = uW[1]; kc *= .80 + .34 * nz + .22 * (n2 - .5); kc *= 1. - .10 * wv * (1. - far); tkH = (n2 * .0011 + wv * .00025) * (1. - far); }\n" +
    "else if (mi == 6) { vec2 t = vec2((vTu.x - .29) * (vHm.z < 0. ? -1. : 1.) * 2.2 + .5, (vTu.y - .66) * -2.0 + .5); kc = (t.x > .0 && t.x < 1. && t.y > .0 && t.y < 1.) ? pow(texture2D(uNum, t).rgb, vec3(2.2)) : uC[6]; kc = mix(kc, uW[1], smoothstep(.0085, .0065, ed) * uArt.y); float fo = texture2D(uNz, vec2(sp.x * 1.6, sp.y * .4)).r; kc *= .86 + .22 * fo; tkH = fo * .004; }\n" +
    "else if (mi == 9) { float f = texture2D(uNz, sp * 9.).a; kc *= .6 + .6 * f; tkH = f * .006 * (1. - far); }\n" +
    "else if (mi == 7 || mi == 10) { float wv = sin(vTu.y * 40.) * sin((vTu.x * 32.) * 3.14159); kc *= .82 + .2 * wv * (1. - far) + .15 * nz; tkH = wv * .0003 * (1. - far); }\n" +
    "kc *= .90 + .20 * nz; diffuseColor.rgb = kc;\n";
  /* one material a look: c the thirteen colours, art, the wool's colours */
  function matOf(o) {
    const C = o.c, m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0xffffff, shininess: 30 });
    m.userData.u = { uC: { value: C }, uS: { value: GLOSS.map(function (g, i) { return new THREE.Vector2(g, SPEC[i]); }) }, uArt: { value: new THREE.Vector4(o.art || 0, o.a2 || 0, o.a3 || 0, o.plain || 0) }, uW: { value: o.w || [C[5], C[5], C[5], C[5]] }, uCarve: { value: carving() }, uNum: { value: o.num || carving() }, uNz: { value: A.noise() }, uFoot: { value: [new V3(), new V3()] } };
    m.onBeforeCompile = function (s) {
      Object.assign(s.uniforms, m.userData.u);
      s.vertexShader = HEAD_V + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvMk = mark; vHm = home; vTu = uv; vEn = normal; { float k = smoothstep(.86, .66, home.y); transformed += uFoot[home.z < 0. ? 0 : 1] * k; }");
      s.fragmentShader = HEAD_F + s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + DYE)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = tkBump(-vViewPosition, normal, tkH);")
        .replace("#include <specularmap_fragment>", "float specularStrength = tkS.y;").replace("#include <lights_phong_fragment>", "#include <lights_phong_fragment>\nmaterial.specularShininess = tkS.x;")
        .replace("#include <opaque_fragment>", "outgoingLight += tkEnv;\n#include <opaque_fragment>");
    };
    m.customProgramCacheKey = function () { return "tack1"; }; m.name = "tack"; m._shared = true; return m;
  }
  function colours(q) {
    const d = { hide: 0x7a4a28, trim: 0x55331c, seat: 0x4c3222, metal: STEEL, wood: 0x9a7040, wool: 0x6a5038, number: 0x17171a, web: 0x2b2825, rubber: 0x1b1b1c, fleece: 0x9a8a70, rope: 0x2f5a8a }; for (const k in d) if (q[k] != null) d[k] = q[k];
    const L = ["hide", "trim", "seat", "metal", "wood", "wool", "number", "web", "rubber", "fleece", "rope"].map(function (k) { return lin(d[k]); }); L.push(lin(q.horn != null ? q.horn : d.hide), lin(q.bind != null ? q.bind : d.trim)); return L;
  }
  const MATS = new Map();
  const shared = function (key, f) { let m = MATS.get(key); if (!m) MATS.set(key, m = f()); return m; };

  // ================================================================ THE SHAPES, in each breed's cut
  const GEO = new Map();
  function geoOf(breed, parts) {
    const br = A.BUILD[breed] ? breed : "thoroughbred", key = br + "|" + parts.join(","); let g = GEO.get(key); if (g) return g;
    g = new THREE.BufferGeometry(); g.userData._shared = true; g._shared = true; GEO.set(key, g);
    const none = function (n, s) { g.setAttribute(n, new THREE.BufferAttribute(new (n === "skinIndex" ? Uint8Array : Float32Array)(3 * s), s)); }; none("position", 3); none("normal", 3); none("uv", 2); none("mark", 3); none("home", 3); none("skinIndex", 4); none("skinWeight", 4); g.setIndex([0, 1, 2]);
    const F = A.file("horse_tack"), fill = function (D) { A.build(g, "horse", A.BUILD[br], D, parts); g.boundingSphere = null; g.computeBoundingSphere(); };
    if (F.data) fill(F.data); else F.wait.push(fill); return g;
  }
  const PTS = {};
  // a rest place on this breed, with what carries it
  function point(breed, name) {
    const br = A.BUILD[breed] ? breed : "thoroughbred", key = br + name; if (PTS[key]) return PTS[key]; const F = A.file("horse_tack"); if (!F.data) return null; const q = F.points[name]; if (!q) return null;
    const p = [0, 0, 0]; A.bend("horse", A.BUILD[br], q.p, p); return PTS[key] = { p: [p[0] * W, p[1] * W, p[2] * W], b: q.b, w: q.w };
  }
  const _c = [0, 0, 0], _r = [0, 0, 0];
  /* where that place is now, in the world. side -1 his left; dx dy dz metres of his own rest space */
  function at(rig, q, side, out, dx, dy, dz) {
    _r[0] = q.p[0] + (dx || 0); _r[1] = q.p[1] + (dy || 0); _r[2] = q.p[2] * (side || 1) + (dz || 0); let x = 0, y = 0, z = 0;
    for (let i = 0; i < 4; i++) if (q.w[i] > .01) { let b = q.b[i]; CBZ.beastMove.carry(rig, b, _r, _c); x += _c[0] * q.w[i]; y += _c[1] * q.w[i]; z += _c[2] * q.w[i]; }
    return out.set(x, y, z).applyMatrix4(rig.mesh.matrixWorld);
  }

  // ================================================================ ON THE HORSE
  function hang(rig, breed, parts, mat, name) {
    const M = rig.mesh, h = new THREE.SkinnedMesh(geoOf(breed, parts), mat); h.bindMode = "detached"; h.bind(M.skeleton, new THREE.Matrix4()); h.boundingSphere = M.boundingSphere || new THREE.Sphere(new V3(0, 1, 0), 2.4); h.scale.copy(M.scale); h.castShadow = true; h.receiveShadow = true; h.name = "tack:" + name; (rig.root || M.parent).add(h); return h;
  }
  /* rig.root: what is moved about the world. A wild one's is the herd's own group, not the group its body was built in. */
  const horseOf = function (group) { const r = group && group.userData && group.userData.beast; if (r && r.root !== group) r.root = group; return r && r.T && r.T.sculpt === "horse" ? r : group && group.T && group.T.sculpt === "horse" ? group : null; };
  const breedOf = function (rig) { const k = rig.T.key || ""; return k.slice(k.indexOf("|") + 1); };
  /* dresses the horse: only what is named changes; null takes it off */
  function put(group, t) {
    const rig = horseOf(group); if (!rig) return null; const K = rig.tack || (rig.tack = { want: {}, meshes: [] }), breed = breedOf(rig); Object.assign(K.want, t); const w = K.want;
    for (const m of K.meshes) { if (m.parent) m.parent.remove(m); if (m.material && !m.material._shared) m.material.dispose(); } K.meshes = []; K.gear = null; K.reins = null; K.kind = null;
    if (!w) return K;
    const S = w.saddle ? lookOf(SADDLES, w.saddle) || SADDLES.saddle_trail : null, num = w.number | 0, kind = S ? S.kind || "w" : null; K.kind = kind; K.look = S;
    if (num) { const c = w.cloth != null && typeof w.cloth === "object" ? w.cloth : CLOTHS[(num - 1) % 12 + 1]; K.meshes.push(hang(rig, breed, ["cloth"], shared("num|" + num + "|" + c, function () { return matOf({ c: colours({ number: c[0] }), num: numberPic(num, c[0], c[1]), w: [lin(c[0]), lin(c[1]), lin(c[1]), lin(c[1])], a2: 0 }); }), "cloth")); }
    const P = w.pad;
    if (P != null && P !== false && !(kind === "b") && !num) { let L = typeof P === "number" ? { c: [P, 0xe6d9bd, 0x1c1a1a, 0xc98a3a], w: 2 } : typeof P === "object" ? P : PADS[P] || (function () { const q = CBZ.tackShop && CBZ.tackShop.ITEMS && CBZ.tackShop.ITEMS[P]; return q && q.hide != null ? { c: [q.hide].concat(q.stripes || [q.stripe || 0x222222]), w: q.stripes ? 2 : 0 } : PADS.pad_felt; })();
      const c = [0, 1, 2, 3].map(function (i) { return lin(L.c[Math.min(i, L.c.length - 1)]); }), cut = L.cut || (kind === "e" || kind === "r" ? "numnah" : "pad"); K.meshes.push(hang(rig, breed, [cut], shared("pad|" + L.c.join() + L.w, function () { return matOf({ c: colours({}), w: c, a2: L.w }); }), "pad")); }
    if (S) {
      const body = kind === "e" ? ["english", "girth"] : kind === "r" ? ["race", "girth"] : kind === "b" ? ["bareback", "surcingle"] : STOCK.concat(S.conchos ? ["conchos"] : [], S.plates ? ["plates"] : []), gear = kind === "e" ? ["leather_e", "iron_e"] : kind === "r" ? ["leather_r", "iron_j"] : kind === "b" ? null : ["fender", "stirrup_w"].concat(S.taps ? ["taps"] : []);
      const make = function () { return matOf({ c: colours(S), art: S.art, a2: S.wmetal ? 1 : 0, a3: S.horn === SILVER || S.horn === GOLD ? 1 : 0, plain: S.cloth && 0 }); }, key = "saddle|" + JSON.stringify([S.hide, S.trim, S.seat, S.horn, S.metal, S.art, S.wood, S.fleece]);
      K.meshes.push(hang(rig, breed, body, shared(key, make), "saddle"));
      if (gear) { const m = make(); m._shared = false; K.gear = hang(rig, breed, gear, m, "stirrups"); K.meshes.push(K.gear); K.foot = "foot_" + (kind || "w"); }
      if (w.breast && kind === "w") K.meshes.push(hang(rig, breed, ["breast"], shared(key, make), "breast"));
    }
    let B = w.bridle === 1 || w.bridle === true ? (kind === "r" || num ? "bridle_race" : kind === "e" ? "bridle_english" : "bridle_work") : w.bridle; if (!B && w.halter) B = "bridle_halter";
    if (B) {
      const L = lookOf(BRIDLES, B) || BRIDLES.bridle_work, parts = L.kind === "halter" ? ["halter"] : L.kind === "race" ? ["bridle_race"] : ["bridle_west"].concat(L.silver ? ["bridle_silver"] : []);
      const bm = shared("bridle|" + [L.kind, L.hide, L.trim, L.metal, L.art], function () { return matOf({ c: colours(Object.assign({}, L, L.kind === "halter" ? { web: L.hide } : null)), art: L.art === 2 ? 0 : 0, plain: 1 }); });
      K.meshes.push(hang(rig, breed, parts, bm, "bridle")); K.bit = L.kind === "halter" ? "chin" : L.kind === "race" ? "bit_r" : "bit_w"; K.rope = L.kind === "halter";
      if (!K.rope || w.lead) K.reins = reins(rig, K, lin(L.trim != null ? L.trim : L.hide), K.rope);
      if (w.blinkers) { const bc = w.blinkers === true || w.blinkers === 1 ? 0x17171a : w.blinkers; K.meshes.push(hang(rig, breed, ["blinkers"], shared("blink|" + bc, function () { return matOf({ c: colours({ wool: bc, trim: 0x101010 }), w: [lin(bc), lin(bc), lin(bc), lin(bc)] }); }), "blinkers")); }
    }
    if (K.seat) K.seat.refit(); rest(rig); return K;
  }

  // ---------------------------------------------------------------- the reins: a strap from the bit to his hand, or over the neck
  const RN = 23;
  function reins(rig, K, col, rope) {
    const g = new THREE.BufferGeometry(), n = RN * 2 * 4, P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = [];
    for (let s = 0; s < 2; s++) for (let i = 0; i < RN - 1; i++) for (let k = 0; k < 4; k++) { const a = (s * RN + i) * 4 + k, b = (s * RN + i) * 4 + (k + 1) % 4; I.push(a, a + 4, b, b, a + 4, b + 4); }
    g.setAttribute("position", new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(I);
    const m = new THREE.Mesh(g, shared("rein|" + col.getHex() + rope, function () { const q = new THREE.MeshPhongMaterial({ color: col, specular: 0x222222, shininess: 20, side: THREE.DoubleSide }); q._shared = true; return q; })); m.frustumCulled = false; m.castShadow = true; m.name = "tack:reins"; m.matrixAutoUpdate = false; m.rope = rope; rig.root.add(m); K.meshes.push(m); return m;
  }
  const _p = Array.from({ length: 12 }, function () { return new V3(); }), _inv = new THREE.Matrix4(), _q = [new V3(), new V3(), new V3(), new V3(), new V3()];
  const crv = function (a, b, c, d, t, o) { const t2 = t * t, t3 = t2 * t; for (const k of ["x", "y", "z"]) o[k] = .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3); return o; };
  /* where the skin of his neck is just now, on one side: a net of places with the middle of him behind each (only when he is near enough to see it) */
  const NET = { n: 0, m: [], d: [], l: [] };
  function net(rig, breed, sd) {
    const c = CBZ.camera; NET.n = 0; if (c && c.position.distanceToSquared(rig.root.position) > 900) return;
    for (let i = 0; ; i++) { const q = point(breed, "net" + i); if (!q) break; const m = NET.m[i] || (NET.m[i] = new V3()), d = NET.d[i] || (NET.d[i] = new V3()); at(rig, q, 1, m, 0, 0, -q.p[2]); if (q.p[2] > .001) { at(rig, q, sd, d).sub(m); NET.l[i] = d.length(); d.multiplyScalar(1 / NET.l[i]); } else { at(rig, q, 1, d, 0, 0, sd * .1).sub(m).normalize(); NET.l[i] = 0; } NET.n = i + 1; }
  }
  const _m = new V3(), _d = new V3(), _e = new V3();
  // a place on the rein, put outside him if it was in him
  function clear(p) {
    let W0 = 0, l = 0; _m.set(0, 0, 0); _d.set(0, 0, 0);
    for (let i = 0; i < NET.n; i++) { const d = NET.d[i]; _e.subVectors(p, NET.m[i]); _e.addScaledVector(d, -_e.dot(d)); const q = _e.lengthSq() + 1e-4, w = 1 / (q * q); W0 += w; l += w * NET.l[i]; _m.addScaledVector(NET.m[i], w); _d.addScaledVector(d, w); }
    if (!W0) return; l /= W0; _m.multiplyScalar(1 / W0); _d.normalize(); const need = l + .018 - _e.subVectors(p, _m).dot(_d); if (l > .012 && need > 0) p.addScaledVector(_d, need);
  }
  /* L, R: his hands (world), or null: it lies on the neck. slack 0 tight .. 1 a deep loop */
  function drawReins(rig, L, R, slack, lead) {
    const K = rig.tack, m = K && K.reins; if (!m) return; const breed = breedOf(rig), b = point(breed, K.bit), n = [0, 1, 2, 3].map(function (i) { return point(breed, "neck" + i); }), c0 = point(breed, "crest0"); if (!b || !n[0]) return;
    _inv.copy(rig.root.matrixWorld).invert(); const P = m.geometry.attributes.position.array, N = m.geometry.attributes.normal.array, w = m.rope ? .007 : .0075, th = m.rope ? .007 : .0022; let o = 0;
    for (let s = 0; s < 2; s++) {
      const sd = s ? 1 : -1, H = s ? R || L : L || R, K0 = []; net(rig, breed, sd);
      K0.push(at(rig, b, sd, _p[0]));
      if (lead) { K0.push(_p[1].copy(_p[0]).lerp(lead, .5)); _p[1].y -= .22; K0.push(_p[2].copy(lead)); }
      else if (!H) { K0.push(at(rig, n[3], sd, _p[1])); _p[1].y -= .05; K0.push(at(rig, n[2], sd, _p[2]), at(rig, n[1], sd, _p[3]), at(rig, n[0], sd, _p[4], 0, .03, 0), at(rig, c0, 1, _p[5], -.04, .012, 0)); }
      else {                                                     // hung between the bit and the hand, and outside the neck
        for (let i = 1; i < 4; i++) { const t = i / 4, q = _p[i].copy(_p[0]).lerp(H, t); q.y -= slack * .34 * 4 * t * (1 - t); const e = at(rig, n[3 - i + (i > 2 ? 0 : 0)], sd, _q[0]), cc = at(rig, point(breed, "crest" + (3 - i)), 1, _q[1]), nx = _q[2].subVectors(e, cc); nx.y = 0; const l = nx.length(); if (l > 1e-4) { nx.multiplyScalar(1 / l); const d = _q[3].subVectors(q, cc).dot(nx), up = q.y - cc.y; const need = up > .02 ? 0 : l * clamp(1.05 - Math.max(0, up + .10) * 6, .15, 1.05); if (d < need) q.addScaledVector(nx, need - d); } K0.push(q); }
        if (L === R || !L || !R || L.distanceToSquared(R) < .0016) {                          // both in one hand: up his side and over the crest to it
          at(rig, c0, 1, _p[3], .05, .016, sd * .062); if (_p[3].y > H.y - .02) _p[3].y = H.y - .02; const e = at(rig, n[1], sd, _q[0]); _p[2].lerp(e, .6);
        }
        K0.push(_p[4].copy(H));
      }
      for (let i = 0; i < RN; i++) {
        const u = i / (RN - 1) * (K0.length - 1), j = Math.min(K0.length - 2, Math.floor(u)), a = K0[Math.max(0, j - 1)], d = K0[Math.min(K0.length - 1, j + 2)], p = crv(a, K0[j], K0[j + 1], d, u - j, _q[0]), q = crv(a, K0[j], K0[j + 1], d, Math.min(1, u - j + .05) - (u - j > .94 ? .1 : 0), _q[1]); if (NET.n && i > 1 && i < RN - 1) { clear(p); clear(q); }
        const t = _q[2].subVectors(q, p); if (u - j > .94) t.multiplyScalar(-1); t.normalize(); const sx = _q[3].set(0, 1, 0).cross(t); if (sx.lengthSq() < 1e-6) sx.set(1, 0, 0); sx.normalize(); const up = _q[4].crossVectors(t, sx);
        for (let k = 0; k < 4; k++) { const a1 = k === 0 || k === 3 ? 1 : -1, a2 = k < 2 ? 1 : -1; _p[8].copy(p).addScaledVector(up, a1 * w).addScaledVector(sx, a2 * th).applyMatrix4(_inv); _p[9].copy(sx).multiplyScalar(a2).addScaledVector(up, a1 * .5).transformDirection(_inv); P[o] = _p[8].x; P[o + 1] = _p[8].y; P[o + 2] = _p[8].z; N[o] = _p[9].x; N[o + 1] = _p[9].y; N[o + 2] = _p[9].z; o += 3; }
      }
    }
    m.geometry.attributes.position.needsUpdate = m.geometry.attributes.normal.needsUpdate = true;
  }
  // nobody up: the stirrups hang, the reins lie on the neck. A mount does this every frame he moves (tack.tend)
  function rest(rig) { const K = rig.tack; if (!K) return; if (K.gear) for (const v of K.gear.material.userData.u.uFoot.value) v.set(0, 0, 0); rig.root.updateWorldMatrix(true, false); rig.mesh.updateWorldMatrix(false, false); drawReins(rig, null, null, 0, K.lead); }
  function tend(rig) { const K = rig.tack; if (!K || K.seat || !K.reins) return; const c = CBZ.camera; if (c && (K.n = (K.n || 0) + 1) % 8 && c.position.distanceToSquared(rig.root.position) > 2500) return; rig.root.updateWorldMatrix(true, false); rig.mesh.updateWorldMatrix(false, false); drawReins(rig, null, null, 0, K.lead); }

  // ================================================================ HE WHO SITS ON IT
  /* hip: over the seat, m; pitch: his back off upright; heel: how far the leg may straighten */
  const STYLES = {
    western: { seat: "w", lift: .085, back: -.015, pitch: [.03, .05, .08, .20], rise: [0, 0, 0, 0], fwd: [0, 0, 0, .01], deep: 1, hands: 1, slack: [.30, .28, .22, .14], reach: .80, toe: .30, heel: .14, knee: .12 },
    bare: { seat: "b", lift: .10, back: 0, pitch: [.03, .06, .14, .34], rise: [0, 0, 0, 0], fwd: [0, 0, 0, 0], hands: 2, slack: [.2, .2, .15, .06], reach: .83, toe: .22, heel: -.35, knee: .16 },
    english: { seat: "e", lift: .10, back: 0, pitch: [.05, .16, .16, .55], rise: [0, .05, .0, .10], fwd: [0, .02, .0, .05], hands: 2, slack: [.12, .08, .06, .03], reach: .86, toe: .22, heel: .2, knee: .2 },
    jockey: { seat: "r", lift: .10, back: 0, pitch: [.42, .55, 1.05, 1.42], rise: [.0, .05, .13, .150], fwd: [-.03, -.02, -.03, -.05], hands: 2, slack: [.12, .08, .03, .0], reach: .86, toe: .12, heel: .22, knee: .1 },
  };
  const T1 = new V3(), T2 = new V3(), T3 = new V3(), T4 = new V3(), T5 = new V3(), T6 = new V3(), FLAT = new V3(), ACROSS = new V3(), HIP = new V3(), FX = new V3(), RX = new V3(), UP = new V3(0, 1, 0), MX = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion(), QY = new THREE.Quaternion(), E1 = new THREE.Euler();
  const kf = function (K, t) { if (t <= K[0][0]) return K[0][1]; for (let i = 0; i < K.length - 1; i++) if (t < K[i + 1][0]) { const k = ss(0, 1, (t - K[i][0]) / (K[i + 1][0] - K[i][0])), a = K[i][1], b = K[i + 1][1]; return a.length ? a.map(function (v, j) { return lerp(v, b[j], k); }) : lerp(a, b, k); } return K[K.length - 1][1]; };
  /* thigh a and shin b from the hip to where the ankle must be (all in the model), knee to the pole side */
  function leg(part, ankle, pole, footQ, dt, kFoot) {
    const low = part.userData.low, foot = part.userData.foot; if (!low) return; const a = Math.abs(low.position.y) || .56, b = foot ? Math.abs(foot.position.y) : .58, h = part.position;
    T1.subVectors(ankle, h); let d = T1.length(); const mx = (a + b) * .995; if (d > mx) { T1.multiplyScalar(mx / d); d = mx; } d = Math.max(d, Math.abs(a - b) + .05); T1.normalize();
    const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca); T2.copy(pole).addScaledVector(T1, -pole.dot(T1)).normalize();
    T3.copy(T1).multiplyScalar(ca).addScaledVector(T2, sa);                      // the way the thigh points
    const kn = T4.copy(T3).multiplyScalar(a), sh = T5.copy(T1).multiplyScalar(d).sub(kn).normalize();
    const y = T4.copy(T3).multiplyScalar(-1), bend = Math.acos(clamp(T3.dot(sh), -1, 1)), z = T6.copy(sh).addScaledVector(T3, -T3.dot(sh)).multiplyScalar(-1); if (z.lengthSq() < 1e-6) z.copy(pole).addScaledVector(T3, -pole.dot(T3)); z.normalize();
    MX.makeBasis(T1.crossVectors(y, z), y, z); part.quaternion.setFromRotationMatrix(MX); low.rotation.set(bend, 0, 0); part.scale.y = 1; low.scale.y = 1;
    if (foot) { Q1.copy(part.quaternion).multiply(low.quaternion).invert().multiply(footQ); const an = 2 * Math.acos(clamp(Math.abs(Q1.w), 0, 1)); if (an > .85) Q1.slerp(Q2.identity(), 1 - .85 / an); foot.quaternion.copy(Q1); }
  }
  const POSE = "reins";
  function sit(group, ch, style) {
    const rig = horseOf(group); if (!rig || !ch || !ch.parts || !ch.group) return null; const breed = breedOf(rig), S = { rig: rig, ch: ch, style: style || "western", t: 1, dir: 0, urge: 0, w: [1, 0, 0, 0], sp: 0, yL: null, whip: null, on: true }; let ST;
    if (rig.tack && rig.tack.seat) rig.tack.seat.end(); const K = rig.tack || (rig.tack = { want: {}, meshes: [] }); K.seat = S;
    const hold = ch.riding = Object.assign({ width: rig.D.saddle.width, moving: false, airborne: false, phase: 0, speed: 0 }, { own: true });
    S.refit = function () { const k = K.kind; ST = STYLES[S.style] || STYLES.western; if (!k || k === "b") ST = S.style === "jockey" ? ST : STYLES.bare; else if (S.style === "western" && k !== "w") ST = STYLES.english; S.seat = "seat_" + (k || "b"); S.foot = k && k !== "b" ? "foot_" + k : null; S.ST = ST; };
    S.refit(); if (CBZ.charSetHandPose) for (const s of ["l", "r"]) CBZ.charSetHandPose(ch, s, "grip");
    /* he is on foot beside it at t 0 and in the saddle at t 1 */
    S.up = function (secs, walk) { S.t = 0; S.dir = 1 / (secs || 1.7); S.pre = walk ? { p: ch.group.position.clone(), y: ch.group.rotation.y, u: 0, T: 0 } : null; return S; }; S.down = function (secs) { S.dir = -1 / (secs || 1.35); return S; };
    S.busy = function () { return S.dir !== 0; };
    S.end = function () {
      if (!S.on) return; S.on = false; if (K.seat === S) K.seat = null; ch.riding = null; ch.group.rotation.set(0, ch.group.rotation.y, 0); if (S.whip) { if (S.whip.parent) S.whip.parent.remove(S.whip); }
      const fix = [ch.parts.ll, ch.parts.rl, ch.parts.la, ch.parts.ra]; for (const p of fix) if (p) { p.rotation.set(0, 0, 0); const l = p.userData.low; if (l) l.rotation.set(0, 0, 0); if (p.userData.foot) p.userData.foot.rotation.set(0, 0, 0); if (p.userData._armRestZ != null) p.position.z = p.userData._armRestZ; }
      if (CBZ.charSetHandPose) for (const s of ["l", "r"]) CBZ.charSetHandPose(ch, s, "relaxed"); rest(rig);
    };
    S.update = function (dt, c) {
      if (!S.on) return S; dt = clamp(dt || 0, 0, .1); c = c || {}; const seat = point(breed, S.seat); if (!seat) return S; const st = rig.st || {}, G = st.G, gs = rig.root.scale.x || 1, hs = (ch.group.userData && ch.group.userData.humanScale) || ch.model && ch.model.scale.x || .7;
      if (S.dir && !S.pre) { S.t += S.dir * dt; if (S.t >= 1) { S.t = 1; S.dir = 0; } else if (S.t <= 0) { S.t = 0; S.dir = 0; S.off = true; } }
      S.urge = ease(S.urge, clamp(c.urge || 0, 0, 1), 5, dt);
      const v = Math.abs(st.v || 0) * rig.mesh.scale.x * gs, ph = G ? G.phase : 0, f = G && G.mix ? G.mix.f || 1 : 1, mw = G && G.mix ? G.mix.w : [1]; for (let i = 0; i < 4; i++) S.w[i] = ease(S.w[i], v < .15 ? (i ? 0 : 1) : mw[i] || 0, 5, dt); S.sp = ease(S.sp, v, 6, dt);
      const w = S.w, mixw = function (a) { return a[0] * w[0] + a[1] * w[1] + a[2] * w[2] + a[3] * w[3]; }, mv = ss(.2, 1.4, S.sp);
      rig.root.updateMatrix(); rig.root.updateWorldMatrix(true, false); rig.mesh.updateMatrix(); rig.mesh.updateWorldMatrix(false, false);      // (an animal out of sight has its matrices asleep: wildlife.js setLiveMats)
      // ---- the horse under him: where the seat is, which way is forward and across
      at(rig, seat, 1, HIP); at(rig, seat, 1, FX, .3).sub(HIP).normalize(); at(rig, seat, 1, RX, 0, 0, .3).sub(HIP).normalize(); const pit = Math.asin(clamp(FX.y, -1, 1)), rol = Math.asin(clamp(RX.y, -1, 1)), yaw = Math.atan2(FX.x, FX.z), base = rig.root.position;
      // what it lifts and drops, without the lie of the land
      const bob = HIP.y - rig.root.getWorldPosition(T1).y; if (S.yL == null) { S.yL = bob; S.pL = pit; } S.yL = ease(S.yL, bob, 7, dt); S.pL = ease(S.pL, pit, 2.2, dt); const dip = clamp(S.yL - bob, -.06, .06), dp = pit - S.pL;
      const urge = S.urge, jock = S.style === "jockey", beat = Math.sin((ph + .12) * 6.2832), stroke = mv * (w[2] + w[3]), trot = w[1] * mv;
      if (jock && S.sp < 9) { const k = ss(9, 4.5, S.sp); S.calm = ease(S.calm || 0, k, 2, dt); } else S.calm = ease(S.calm || 0, 0, 2, dt); const calm = jock ? S.calm : 0;
      let pitch = mixw(ST.pitch), rise = mixw(ST.rise), fw = mixw(ST.fwd); if (calm) { pitch = lerp(pitch, .40, calm); rise = lerp(rise, .015, calm); fw = lerp(fw, -.05, calm); }
      pitch += stroke * (jock ? beat * (.035 + .06 * urge) : -dp * .75 + beat * .03) + S.pL * .35; rise += (jock ? Math.max(0, dip) * .5 : Math.max(0, dip) * (ST.deep ? .3 : .8 * trot + .35 * stroke + .3)) + (jock ? -beat * .012 * urge * stroke : 0);
      const flat = FLAT.set(FX.x, 0, FX.z).normalize(), across = ACROSS.set(RX.x, 0, RX.z).normalize();
      const seatY = HIP.y; HIP.addScaledVector(flat, ST.back + fw - (jock ? 0 : dp * .10)); HIP.y = seatY + ST.lift + rise; if (rise < .03) HIP.addScaledVector(across, -rol * .02);
      const lean = clamp(rol * .45 + (st.bank || 0) * 0, -.3, .3);
      // ---- getting up there: left foot in the stirrup, up along his side, the right leg over the croup
      const t = S.t, off = 1 - t; let turn = 0, gp = pitch * (jock ? .52 : .30), bp = pitch - gp; const groundY = c.floor != null ? c.floor : base.y, hipH = (ch.hipY || 1.25) * hs;
      const K1 = t < 1 ? kf([[0, [-.02, 0, -.62, 0]], [.22, [.0, .03, -.52, .0]], [.34, [.02, .12, -.46, .1]], [.56, [.03, 1, -.30, 1]], [.70, [.0, 1.12, -.17, 1]], [.84, [-.01, 1.10, -.02, 1]], [1, [0, 1, 0, 1]]], t) : null;
      if (K1) { const top = HIP.y + .13 * Math.sin(Math.PI * ss(.4, 1, t)); T4.copy(HIP); HIP.addScaledVector(flat, K1[0]).addScaledVector(across, K1[2]); HIP.y = lerp(groundY + hipH * .985, top, clamp(K1[1], 0, 1.1)); turn = kf([[0, 1.15], [.34, .95], [.6, .55], [.86, .1], [1, 0]], t); pitch = kf([[0, .05], [.3, .18], [.5, .42], [.75, .50], [1, pitch]], t); gp = pitch * .4; bp = pitch - gp; }
      // ---- his root: yaw with the horse, his hips on that place
      const gr = ch.group, y0 = yaw - turn; Q3.setFromEuler(E1.set(gp, 0, 0)); QY.setFromAxisAngle(UP, y0); gr.quaternion.copy(QY).multiply(Q3); if (lean) gr.quaternion.premultiply(Q2.setFromAxisAngle(flat, lean));
      if (ch.model) { ch.model.position.set(0, 0, 0); ch.model.rotation.set(0, 0, 0); } const hy = (ch.hipY || 1.25) * hs; T4.set(0, hy, 0).applyQuaternion(gr.quaternion); T5.copy(HIP).sub(T4); S.hip = (S.hip || new V3()).copy(HIP);
      if (gr.parent && gr.parent !== CBZ.scene) { gr.parent.updateWorldMatrix(true, false); gr.parent.worldToLocal(T5); } gr.position.copy(T5); gr.updateMatrixWorld(true);
      const B = ch.body; if (B) { B.position.set(0, 0, 0); ch._hipCompX = ch._hipCompY = ch._hipCompZ = 0; B.rotation.set(bp, 0, -lean * .6 + (jock ? 0 : (w[0] * mv * .03) * Math.sin(ph * 6.2832))); if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); }
      if (ch.neck) { ch.neck.rotation.x = -clamp(pitch * (jock ? .88 : .78) - .04 + (c.lookDown || 0), -.2, 1.3); ch.neck.rotation.y = clamp(turn * .5, -.6, .6); ch.neck.rotation.z = 0; }
      // ---- the legs: the ball of the foot on the tread, the knee outside his ribs
      const treadP = S.foot && point(breed, S.foot), gu = K.gear ? K.gear.material.userData.u.uFoot.value : null, L0 = ch.parts.ll, a = Math.abs(L0.userData.low.position.y) * hs, bb = (L0.userData.foot ? Math.abs(L0.userData.foot.position.y) : .58) * hs, sole = L0.userData.foot && L0.userData.foot.userData.dims ? (Math.abs(L0.userData.foot.userData.dims.sole) - Math.abs(L0.userData.foot.position.y)) * hs : .07, inv = MX2.copy((ch.model || gr).matrixWorld).invert(), hipX = Math.abs(L0.position.x) * hs;
      for (let i = 0; i < 2; i++) {
        const part = i ? ch.parts.rl : ch.parts.ll, sd = i ? -1 : 1, j = i ? 0 : 1;           // ll hangs on his right
        const hp = T4.copy(HIP).addScaledVector(across, sd * hipX), out = rig.D.half * gs, A0 = AN;
        if (treadP) {                                               // his length of stirrup: taken up or let down to his leg
          at(rig, treadP, sd, A0); const drop = S.drop == null || !S.len || S.len !== ST.reach ? (function () { at(rig, seat, 1, T5).addScaledVector(across, sd * hipX); const dx = Math.hypot(A0.x - T5.x, A0.z - T5.z), want = (a + bb) * (jock ? .66 : ST.reach), vy = Math.sqrt(Math.max(.02, want * want - dx * dx * .8)), restHip = T5.y + ST.lift + (jock ? .16 : 0); S.len = ST.reach; return clamp(restHip - vy - sole - A0.y, -.34, .34); })() : S.drop; S.drop = drop;
          A0.y += drop; A0.addScaledVector(across, sd * (jock ? -.012 : -.015)); const sway = jock ? 0 : (w[1] * .012 + (w[2] + w[3]) * .03) * mv * beat; A0.addScaledVector(flat, sway + (jock ? -.03 : 0));
          if (gu) { T5.copy(A0); at(rig, treadP, sd, T6); T5.sub(T6); const s1 = 1 / (rig.mesh.scale.x * gs); gu[j].set(T5.dot(flat) * s1, T5.y * s1, T5.dot(across) * s1); }
        } else { A0.copy(hp).addScaledVector(flat, .06 + .02 * beat * mv).addScaledVector(across, sd * (out * .82 - hipX + .09)); A0.y = hp.y - Math.sqrt(Math.max(.02, Math.pow((a + bb) * ST.reach, 2) - .05)) - sole; }
        let toe = ST.toe, heel = ST.heel - (jock ? .10 * beat * stroke : 0), mine = 1; const TR = TREAD[j].copy(A0);
        if (t < 1) {
          const gy = groundY + .005, own = T5;
          if (sd < 0) { own.copy(HIP).addScaledVector(flat, .10).addScaledVector(across, .02); own.y = gy; const k = ss(.06, .30, t), u = Math.sin(Math.PI * k) * .16; TR.lerp(own, 1 - k); TR.y += u; toe += turn * .9 * k; if (k < 1) { heel = lerp(0, heel, k); mine = 1; } }
          else { own.copy(T4).addScaledVector(flat, -.06); own.y = gy; const path = kf([[.30, [0, 0, 0, 0]], [.44, [-.30, .28, -.42, 1]], [.60, [-.52, .98, -.22, 1]], [.72, [-.42, 1.18, .10, 1]], [.86, [-.10, .74, .42, 1]], [1, [0, 0, 0, 1]]], t); const q = AN2; if (t < .30) TR.copy(own); else { at(rig, seat, 1, q); const sy = q.y - .42; q.addScaledVector(flat, path[0]).addScaledVector(across, path[2]); q.y = groundY + (sy + .42 - groundY) * path[1] * 1.02; const k1 = ss(.30, .46, t), k2 = ss(.80, 1, t); T6.copy(own).lerp(q, k1).lerp(A0, k2); TR.copy(T6); heel = lerp(-.6 * Math.sin(Math.PI * ss(.3, 1, t)), heel, k2); } }
        }
        // the foot: along the horse, toes a little out, the heel down
        const fy = (t < 1 ? lerp(y0, yaw, ss(.5, .9, t)) : yaw) - sd * toe; Q1.setFromEuler(E1.set(-heel, 0, 0)); QF.setFromAxisAngle(UP, fy).multiply(Q1); const ball = T5.set(0, sole, -.085).applyQuaternion(QF); const an = AN2.copy(TR).add(ball).applyMatrix4(inv);
        QF.premultiply(QG.copy(gr.quaternion).invert());
        // knee: ahead, and out as far as the ribs and the skirts want
        let best = null; for (let k = 0; k <= 6; k++) { const o = ST.knee + k * .22; POLE.set(-sd * Math.sin(Math.min(1.35, o)), jock ? .25 : .1, Math.cos(Math.min(1.35, o))); if (t < 1 && t < .8) { best = POLE; break; } const kz = kneeOut(part, an, POLE, Math.abs(part.userData.low.position.y), bb / hs) * hs; if (kz > out * (jock ? .80 : .92) + .035) { best = POLE; break; } }
        POLE.normalize(); leg(part, an, POLE, QF, dt);
      }
      // ---- the hands
      hands(S, dt, { flat: flat, across: across, t: t, urge: urge, beat: beat, stroke: stroke, calm: calm, mv: mv, gs: gs, jock: jock, slack: lerp(mixw(ST.slack), .10, calm) });
      if (S.pre) around(S, dt, c.floor != null ? c.floor : base.y, yaw);
      hold.moving = mv > .1; hold.speed = S.sp; hold.phase = ph * 6.2832; return S;
    };
    return S;
  }
  /* on foot to its near side, round the front if he has to, never through it */
  function around(S, dt, floor, yaw) {
    const p = S.pre, gr = S.ch.group, hs = (gr.userData && gr.userData.humanScale) || .7, o = S.rig.root.position, to = gr.position.clone(), ry = new THREE.Euler().setFromQuaternion(gr.quaternion, "YXZ").y;
    const pol = function (v) { const x = v.x - o.x, z = v.z - o.z, f = x * Math.sin(yaw) + z * Math.cos(yaw), l = x * Math.cos(yaw) - z * Math.sin(yaw); return [Math.atan2(l, f), Math.hypot(f, l)]; }, A0 = pol(p.p), A1 = pol(to), mid = 1.25 * (S.rig.root.scale.x || 1) + .5;
    if (!p.T) { const turn = Math.abs(A1[0] - A0[0]), far = turn > 1.2 ? turn * mid : p.p.distanceTo(to); p.T = clamp(far / 2.3, .12, 2.4); p.go = far > .5; p.wide = turn > 1.2; }
    p.u += dt / p.T; if (p.u >= 1) { S.pre = null; S.first = false; return; } const u = p.u, k = ss(0, 1, u) * .35 + u * .65, a = lerp(A0[0], A1[0], k), r = lerp(A0[1], A1[1], k) * (1 - Math.sin(Math.PI * k)) + Math.max(mid, lerp(A0[1], A1[1], k)) * Math.sin(Math.PI * k) * (p.wide ? 1 : 0) + (p.wide ? 0 : lerp(A0[1], A1[1], k) * Math.sin(Math.PI * k));
    const f = Math.cos(a) * r, l = Math.sin(a) * r, x = o.x + f * Math.sin(yaw) + l * Math.cos(yaw), z = o.z + f * Math.cos(yaw) - l * Math.sin(yaw), px = p.x == null ? p.p.x : p.x, pz = p.z == null ? p.p.z : p.z, d = Math.hypot(x - px, z - pz); if (p.go && d > 1e-4) p.h = Math.atan2(x - px, z - pz); p.x = x; p.z = z;
    const mix = function (a, b, k) { return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k; }, face = p.h == null ? mix(p.y, ry, k) : mix(mix(p.y, p.h, ss(0, .2, u)), ry, ss(.78, 1, u));
    gr.position.set(x, lerp(p.p.y, floor, Math.min(1, u * 4)), z); gr.quaternion.setFromAxisAngle(UP, face); p.s = (p.s || 0) + d / .62 * Math.PI; const w = Math.min(1, d / Math.max(.001, dt) / 1.6), sw = Math.sin(p.s), P = S.ch.parts;
    [[P.ll, 1], [P.rl, -1]].forEach(function (q) { const g = q[0], b = Math.max(0, Math.cos(p.s) * q[1]); g.rotation.set(-sw * q[1] * .5 * w, 0, 0); if (g.userData.low) g.userData.low.rotation.set(b * .85 * w, 0, 0); if (g.userData.foot) g.userData.foot.rotation.set(0, 0, 0); });
    [[P.la, 1], [P.ra, -1]].forEach(function (q) { const g = q[0]; g.rotation.set(sw * q[1] * -.4 * w, 0, 0); if (g.userData.low) g.userData.low.rotation.set(-.35 * w, 0, 0); }); S.ch.body.rotation.set(.04 * w, 0, 0); if (S.ch.neck) S.ch.neck.rotation.set(0, 0, 0); gr.updateMatrixWorld(true);
  }
  const MX2 = new THREE.Matrix4(), AN = new V3(), AN2 = new V3(), TREAD = [new V3(), new V3()], POLE = new V3(), QF = new THREE.Quaternion(), QG = new THREE.Quaternion(), HL = new V3(), HR = new V3(), KO = new V3(), KP = new V3(), WD = new V3();
  // how far out the knee would come
  function kneeOut(part, ankle, pole, a, b) { KO.subVectors(ankle, part.position); const d = clamp(KO.length(), .1, (a + b) * .995); KO.normalize(); const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1); KP.copy(pole).addScaledVector(KO, -pole.dot(KO)).normalize(); return Math.abs(part.position.x + KO.x * a * ca + KP.x * a * Math.sqrt(1 - ca * ca)); }
  function hands(S, dt, o) {
    const rig = S.rig, ch = S.ch, breed = breedOf(rig), to = CBZ.charArmTo, horn = point(breed, "horn"), n1 = point(breed, "crest1"), n0 = point(breed, "crest0"); if (!to || !horn) return; const f = o.flat, r = o.across, one = S.ST.hands === 1; let slack = o.slack;
    if (o.jock) {                                                 // both on the neck, and with it: they follow the nod, and push
      const push = o.stroke * (.035 + .075 * o.urge) * Math.sin((rig.st.G.phase + .30) * 6.2832);
      at(rig, n0, 1, HL).lerp(at(rig, n1, 1, T1), .62 - .72 * o.calm); HL.y += .015 + .07 * o.calm; HL.addScaledVector(f, push - .06 * o.calm); HR.copy(HL).addScaledVector(r, .055 + .02 * o.calm); HL.addScaledVector(r, -.055 - .02 * o.calm);
    } else if (one) { at(rig, horn, 1, HL, .02, .055 + .02 * S.w[3], -.015); at(rig, n0, 1, T1); HL.lerp(T1, .16 * S.w[3]); HL.y += .02 * S.w[3]; HL.addScaledVector(f, .02 * o.beat * o.stroke); }
    else { at(rig, horn, 1, HL, .02, .03, 0); HL.addScaledVector(f, .02 * o.beat * o.stroke); HR.copy(HL).addScaledVector(r, .07); HL.addScaledVector(r, -.07); }
    let freeR = false;
    if (one) { const k = ch.parts.ll.userData.low; k.updateWorldMatrix(true, false); T2.setFromMatrixPosition(k.matrixWorld); HR.copy(S.hip).addScaledVector(r, .10).lerp(T2, .60); HR.y += .125; HR.addScaledVector(r, .035); const k3 = S.w[3] * o.mv; if (k3 > .01) { T3.copy(HL).addScaledVector(r, .20).addScaledVector(f, -.12 - .05 * o.beat); T3.y += .0; HR.lerp(T3, k3 * .8); } freeR = true; }
    // the whip, when he asks for everything: back, across the quarter, and again
    if (o.jock) {
      if (!S.whip) S.whip = whip(ch); const T = S.wt == null ? -1 : S.wt; if (T >= 0) { S.wt += dt / .62; if (S.wt >= 1) S.wt = -(.35 + (S.n = ((S.n || 0) * 7 + 3) % 5) * .12); } else if (S.strike) { S.strike = false; S.wt = 0; } else if (ridden && ridden.seat === S) S.wt = -.4; else if (o.urge > .72 && o.stroke > .6 && o.calm < .2) { S.wt = (S.wt == null ? -.4 : S.wt) + dt; if (S.wt >= 0) S.wt = 0; } else S.wt = -.4;
      let k = 0; if (S.wt >= 0) { k = Math.sin(Math.PI * ss(0, 1, S.wt)); const u = S.wt, up = Math.sin(Math.PI * clamp(u / .55, 0, 1)); T1.copy(S.hip).addScaledVector(f, -.10).addScaledVector(r, .34); T1.y += .10 + .34 * up - .12 * ss(.5, .62, u) * (1 - ss(.62, .9, u)); HR.lerp(T1, ss(.0, .28, u) * (1 - ss(.70, 1, u))); }
      // held along his leg, the tip behind and down; raised when he draws back, and laid across the quarter
      const u = S.wt >= 0 ? S.wt : 0; WD.copy(f).multiplyScalar(-.80).addScaledVector(r, .30); WD.y = -.52; if (k > 0) { T3.copy(f).multiplyScalar(.25).addScaledVector(r, .35); T3.y = .9; T4.copy(f).multiplyScalar(-.92).addScaledVector(r, -.22); T4.y = -.34; WD.lerp(T3, ss(0, .32, u) * (1 - ss(.36, .56, u))).lerp(T4, ss(.40, .56, u) * (1 - ss(.72, 1, u))); } S.wd = (S.wd || new V3()).copy(WD).normalize();
    }
    if (o.t < 1) {                                                // climbing: the reins and the mane in the left, the right on the horn, then the cantle
      const t = o.t; at(rig, n0, 1, T1, -.05, .03, -.02); if (t < .75) HL.lerp(T1, 1 - ss(.7, .95, t)); at(rig, horn, 1, T2, -.02, .02, .03); const cant = at(rig, horn, 1, T3, -.50, -.02, -.02); if (S.ST === STYLES.bare) { T2.addScaledVector(f, -.06); T2.y -= .06; } T2.lerp(cant, ss(0, .2, .2 - Math.abs(t - .3)) * .9); HR.lerp(T2, 1 - ss(.72, .95, t)); T4.copy(S.hip).addScaledVector(r, .2); if (t < .12) { HR.lerp(T4, 1 - ss(0, .12, t)); } slack = .3;
    }
    if (S.pat) S.pat(HL, HR, dt); const kk = S.first ? 1 - Math.exp(-22 * dt) : 1; S.first = true; for (const q of [[S.hl || (S.hl = HL.clone()), HL], [S.hr || (S.hr = HR.clone()), HR]]) { T5.copy(q[0]).sub(S.hip0 || S.hip); q[0].copy(S.hip).add(T5).lerp(q[1], kk); } S.hip0 = (S.hip0 || new V3()).copy(S.hip);
    to(ch, S.hl, "l", 1); to(ch, S.hr, "r", 1); if (S.whip && S.wd) { const s = S.whip.parent; s.updateWorldMatrix(true, false); s.getWorldQuaternion(Q1).invert(); S.whip.quaternion.setFromUnitVectors(UP, S.wd).premultiply(Q1); } if (rig.tack && rig.tack.reins) { const k = rig.tack; const l = ch.sockets && ch.sockets.leftHand ? ch.sockets.leftHand.getWorldPosition(T1) : S.hl, rr = freeR ? l : ch.sockets && ch.sockets.rightHand && !(S.wt >= 0) ? ch.sockets.rightHand.getWorldPosition(T2) : l; drawReins(rig, HL.copy(l), HR.copy(rr), slack, null); }
  }
  function whip(ch) {
    const g = new THREE.Group(), k = 1 / (((ch.group.userData || {}).humanScale) || .7), m = shared("whip", function () { const q = new THREE.MeshPhongMaterial({ color: lin(0x15151a), shininess: 40, specular: 0x333333 }); q._shared = true; return q; }), s = new THREE.Mesh(shared("whipG", function () { const q = new THREE.CylinderGeometry(.0035, .0065, .62, 6); q.translate(0, .22, 0); q._shared = true; return q; }), m), h = new THREE.Mesh(shared("whipF", function () { const q = new THREE.BoxGeometry(.022, .10, .005); q.translate(0, .57, 0); q._shared = true; return q; }), m); g.add(s, h); g.scale.setScalar(k); (ch.sockets && ch.sockets.rightHand || ch.group).add(g); s.castShadow = true; g.name = "whip"; return g;
  }

  // ================================================================ A PIECE ON A RACK
  function mesh(id) {
    const S = lookOf(SADDLES, id), P = PADS[id], B = lookOf(BRIDLES, id), g = new THREE.Group(), add = function (parts, mat) { const src = geoOf("thoroughbred", parts), m = new THREE.Mesh(src, mat); m.scale.setScalar(1); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; }; g.name = "tack:" + id;
    const isS = SADDLES[SHORT[id] || id], isB = BRIDLES[id];
    if (P) add([P.cut || "pad"], matOf({ c: colours({}), w: [0, 1, 2, 3].map(function (i) { return lin(P.c[Math.min(i, P.c.length - 1)]); }), a2: P.w }));
    else if (isB) add(B.kind === "halter" ? ["halter"] : B.kind === "race" ? ["bridle_race"] : ["bridle_west"].concat(B.silver ? ["bridle_silver"] : []), matOf({ c: colours(Object.assign({}, B, B.kind === "halter" ? { web: B.hide } : null)), plain: 1 }));
    else if (S) { const k = S.kind || "w"; add(k === "e" ? ["english", "leather_e", "iron_e"] : k === "r" ? ["race", "leather_r", "iron_j"] : k === "b" ? ["bareback"] : ["western", "strings", "fender", "stirrup_w"].concat(S.conchos ? ["conchos"] : [], S.plates ? ["plates"] : [], S.taps ? ["taps"] : []), matOf({ c: colours(S), art: S.art, a2: S.wmetal ? 1 : 0, a3: S.horn === SILVER || S.horn === GOLD ? 1 : 0 })); }
    // the bar of the rack is the horse's back: its top at 0, the seat over the middle; a bridle hangs from its crown
    const y = isB ? 1.29 : .985, x = isB ? .74 : .02; for (const m of g.children) m.position.set(-x * W, -y * W, 0); return g;
  }

  // ================================================================ THE SILKS
  const dye = function (h) { return new THREE.Color(h).convertSRGBToLinear().lerp(new THREE.Color(h), .12).getHex(); };        // (cloth pictures are read as light, not as paint: a true red has to be given darker)
  function dressJockey(ch, s) {
    s = Object.assign({ body: 0xb3202a, sleeves: 0xeeeae0, cap: 0xb3202a, accent: 0xeeeae0, pattern: "plain" }, s || {}); const HW = CBZ.headwear, rec = { id: "jockey", name: "Jockey silks", colors: { torso: dye(s.body), arms: dye(s.sleeves), collar: dye(s.accent), legs: 0xd2cec4, shoes: 0x121214, silk: s.pattern, cap: s.cap }, forcePaint: 1, footwear: "jockey" };
    const base = CBZ.cityOutfitCatalog && CBZ.cityOutfitCatalog().jockey; const R = Object.assign({}, base || {}, rec); if (CBZ.human && CBZ.human.dress) CBZ.human.dress(ch, R); else if (CBZ.applyClothes) CBZ.applyClothes(ch, R);
    if (HW) HW.wear(ch, "jockey", { owner: "outfit", color: s.cap, accent: s.capAccent != null ? s.capAccent : s.accent }); boots(ch); ch._silks = s; return R;
  }

  /* his boots, to the knee: black, the top turned down brown, over the breeches (every body of ours wears them: they hang on the shin) */
  let bootG = null;
  function boots(ch, col) {
    if (!bootG) { const R = [[-.075, .124, .128, -.004, 1], [-.080, .131, .135, -.004, 1], [-.165, .128, .134, -.010, 1], [-.170, .122, .128, -.010, 0], [-.26, .119, .128, -.016, 0], [-.37, .110, .121, -.012, 0], [-.47, .097, .110, -.004, 0], [-.56, .092, .112, .004, 0], [-.63, .093, .118, .012, 0]], n = 20, P = [], C = [], I = [];
      R.forEach(function (q, i) { for (let j = 0; j <= n; j++) { const a = j / n * 6.2832; P.push(Math.sin(a) * q[1], q[0] - (i < 3 ? .010 * Math.cos(a) : 0), q[3] + Math.cos(a) * q[2]); const c = q[4] ? [.20, .085, .035] : [.014, .013, .014]; C.push(c[0], c[1], c[2]); if (i && j) { const b = i * (n + 1) + j; I.push(b - n - 2, b - 1, b, b - n - 2, b, b - n - 1); } } });
      bootG = new THREE.BufferGeometry(); bootG.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); bootG.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); bootG.setIndex(I); bootG.computeVertexNormals(); bootG._shared = true; }
    const m = shared("boot", function () { const q = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, specular: 0x555555, shininess: 46, side: THREE.DoubleSide }); q._shared = true; return q; });
    for (const s of ["ll", "rl"]) { const low = ch.parts && ch.parts[s] && ch.parts[s].userData.low; if (!low) continue; let b = low.userData.bootTop; if (!b) { b = low.userData.bootTop = new THREE.Mesh(bootG, m); b.name = "boot-top"; b.castShadow = true; b.userData.clothingPart = "boot-top"; b.userData.overReal = true; low.add(b); } b.visible = col !== null; }
  }

  function undressJockey(ch) {
    if (CBZ.headwear) CBZ.headwear.wear(ch, null, { owner: "outfit" }); ch._silks = null;
    for (const s of ["ll", "rl"]) { const low = ch.parts && ch.parts[s] && ch.parts[s].userData.low, b = low && low.userData.bootTop; if (b) { low.remove(b); low.userData.bootTop = null; } }
  }

  // ================================================================ THE PLAYER ON A HORSE SOMEBODY ELSE MOVES
  let ridden = null; const cam = { last: null, idle: 9 };
  function carry(H, style) {
    const P = CBZ.player, ch = CBZ.playerChar; if (!P || !ch || !H) return null; if (ridden) drop(null, null, true); if (CBZ.cityMountedAnimal && CBZ.cityMountedAnimal() && CBZ.cityDismount) CBZ.cityDismount(true);
    H.rider(ch, style || "western"); ridden = H; P._carried = H; P._mountedAnimal = H; P.vy = 0; P.grounded = true; P.crouch = P.prone = false; cam.last = null; cam.idle = 9; if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-Math.cos(H.heading || 0), -Math.sin(H.heading || 0)); return H;
  }
  function drop(x, z, quiet) {
    const P = CBZ.player, ch = CBZ.playerChar, H = ridden; if (!H) return; ridden = null; H.rider(null); P._carried = null; if (P._mountedAnimal === H) P._mountedAnimal = null; if (quiet) return; const h = H.heading || 0;
    if (x == null) { x = H.group.position.x + Math.sin(h) * 1.1; z = H.group.position.z - Math.cos(h) * 1.1; } P.pos.x = x; P.pos.z = z; const y = CBZ.groundAt ? CBZ.groundAt(x, z, H.group.position.y + 1.5) : null; P.pos.y = y != null && isFinite(y) ? y : H.group.position.y; P.vy = 0; P.grounded = true; P.speed = 0; if (ch && ch.group) { ch.group.position.set(P.pos.x, P.pos.y, P.pos.z); ch.group.rotation.set(0, Math.PI / 2 - h, 0); }
  }
  if (CBZ.onAlways) CBZ.onAlways(49.85, function (dt) {
    const H = ridden, P = CBZ.player, c = CBZ.cam; if (!H || !P) return; if (P.dead) { drop(null, null, true); return; } const g = H.group.position; P.pos.x = g.x; P.pos.z = g.z; P.pos.y = g.y + .95 * (H.group.scale.x || 1); P.vy = 0; P.grounded = true; P.speed = H.seat ? H.seat.sp : 0;
    if (!c || !(dt > 0)) return; if (cam.last != null && Math.abs(c.yaw - cam.last) > 1e-6) cam.idle = 0; else cam.idle += dt;                       // (his own hand on the view: it waits, then drifts back behind the horse)
    const h = H.heading || 0; let d = Math.atan2(-Math.cos(h), -Math.sin(h)) - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (cam.idle > .7) c.yaw += d * (1 - Math.exp(-2.4 * dt * ss(.7, 1.6, cam.idle))); cam.last = c.yaw;
  });
  CBZ.cityRide = { carry: carry, drop: drop, on: function () { return ridden; } };
  CBZ.tack = { IDS: { saddles: Object.keys(SADDLES), pads: Object.keys(PADS), bridles: Object.keys(BRIDLES) }, SADDLES: SADDLES, PADS: PADS, BRIDLES: BRIDLES, CLOTHS: CLOTHS, put: put, mesh: mesh, sit: sit, tend: tend, dressJockey: dressJockey, undressJockey: undressJockey, horseOf: horseOf, ready: function () { return A.file("horse_tack").ready; }, point: point, at: at };
})();

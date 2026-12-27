/* ============================================================
   entities/pedinstance.js — SHADOW-RIG INSTANCING for full-rig people.

   THE MEASUREMENT (2026-08-03, M1 Pro, seed 90210, in-game perfReport,
   calm scenario). core/profile.js renderAttribution:
       full                = 5354 draw calls
       withoutPedsAndCops  =  329 draw calls
   i.e. 560 live full rigs (CBZ.cityPeds + CBZ.cityCops) were spending
   ~5,025 of the frame's 5,354 draw calls — 94% of everything the renderer
   was asked to do, for ~228 rigs that actually passed peds.js's 95 m
   VIS_D2 draw gate. render.avgCpuMs was 76 ms of a 121 ms frame. Each rig
   built by entities/character.js makeCharacter is ~22 SEPARATE meshes
   (pelvis, chest, waist, collar, 2 arms x upper/lower/hand, 2 legs x
   upper/lower/shoe, head, 4 face boxes, hair/cap, badge, stripes...), and
   every one of them is its own draw call because it is its own Object3D.

   WHY THIS WORKS HERE AND NOWHERE ELSE. materials.js hands out CACHED,
   SHARED geometry (boxGeom keyed on "w,h,d") and CACHED, SHARED materials
   (cmat keyed on colour|emissive|ei). Every adult male civilian therefore
   builds his chest out of the SAME BoxGeometry instance as every other
   adult male civilian. That is the precondition for instancing and it is
   already true — this file adds no geometry, no material and no state, it
   only stops asking the renderer to draw the same buffer 560 times.

   THE HOUSE PATTERN IS city/crowd.js. That file proved InstancedMesh with
   per-instance tint in this codebase (760 ambient bodies for ~11 draw
   calls) and its two hard-won lessons are copied verbatim below:
     (1) PRE-SEED EVERY SLOT WHITE. r128's setColorAt lazily allocates a
         ZERO-filled Float32Array, so any instance drawn before its first
         setColorAt renders BLACK (crowd.js hit the mirror-image bug and
         called it "white-pop"). Every new pool is filled with 1.0 the
         instant it is built.
     (2) PARK, DON'T DELETE. A slot whose body died / despawned / walked
         out of the LOD band gets a zero-scale matrix (crowd.js's collapsed
         shattered-pane trick), never a pool rebuild.

   HOW THE HIDE WORKS — AND WHY IT IS `layers`, NOT `visible`.
   The source meshes must stop rendering but must otherwise stay EXACTLY as
   they are, because `visible` on a rig part is LOAD-BEARING GAMEPLAY STATE
   in this repo, not a render hint:
     • systems/gore.js:1041  `if (part.visible === false && !opts.adopt) return false;`
       — pre-hiding a limb would silently disable dismemberment.
     • city/peds.js:2611     `if (limb && limb.visible !== false)` — same for
       the explosion limb-loss roll.
     • city/clothes.js:2343  `mesh.visible = true` on dressed garment parts.
   So `visible` is left completely untouched. Instead each pooled mesh is
   moved to a private LAYER (30) that no camera in this game enables. In
   r128 the layer test and the visibility test are NOT the same thing —
   verified against the vendored build (WebGLRenderer projectObject):
       function At(t,e,n,i){ if(!1===t.visible) return;              // visible: SKIPS CHILDREN
         if(t.layers.test(e.layers)) ...push to render list...       // layers: object only
         const r=t.children; for(...) At(r[t],e,n,i) }               // children ALWAYS recurse
   That difference is the whole design: a pooled head stops drawing while
   an earring, a hat or a bullet-hole decal parented to it keeps drawing
   normally. WebGLShadowMap.renderObject has the identical shape, so a
   pooled part leaves the shadow pass too.

   THE ONE THING LAYERS COSTS US is r128's Raycaster, which ignores
   `visible` but DOES test layers. A full census of every Raycaster in
   src/ found exactly ONE that can reach a ped rig mesh:
   systems/touch.js:859 `tapRay.intersectObjects(objects, true)` (iPad
   tap-to-target). It is paid for with a single line there —
   `tapRay.layers.enable(CBZ.PED_INST_LAYER)` — and nothing else changes.
   EVERY other human hit test in this game is analytic: fpsmode.js
   findActorHit (:1743) is ray-vs-sphere against `a.group.position` plus
   the fixed HEAD_Y 1.50 / TORSO_Y 1.00 / LEG_Y 0.46 offsets, melee is a
   forward cone over `a.pos`, and LOS raycasts only ever hit
   CBZ.losBlockers (static world). No hit test reads a rig mesh's
   geometry, bounds or matrixWorld — bodyRegionAt (:2120) uses the ROOT
   group's worldToLocal, and the one getWorldPosition on `char.head`
   (:1791, aircraft-cabin occupants) works fine on a hidden object.

   MATRICES ARE COMPOSED HERE, NOT READ FROM THE RENDERER. This pass runs
   at onAlways(96) — after every gameplay/animation system has posed the
   rigs and before core/loop.js:107 calls renderer.render. At that instant
   the scene graph's matrixWorlds are still LAST frame's (updateMatrixWorld
   runs inside render), so this file walks each rig itself: updateMatrix on
   every node, then matrixWorld = parent.matrixWorld * matrix, parents
   before children (explicit DFS stack). It deliberately does NOT trust the
   hidden mesh's own matrixWorld — a sibling change that skips
   updateMatrixWorld for non-rendering subtrees must not be able to freeze
   the instanced crowd. The composed matrix is written BACK into
   mesh.matrixWorld so anything that reads it (gore.js's severed-limb
   decompose, getWorldPosition) sees this frame's pose, not last frame's.

   ---- REDESIGN, 2026-08-03 (same day, after the first merged measurement).
   The first cut of this file pooled on GEOMETRY IDENTITY and captured ~3% of
   the target: pedInstanceAudit() came back {pools:17, instancesLive:78,
   drawCallsSaved:61, fallbackMeshes:2331} against ~5,025 ped/cop draw calls.
   TWO separate bugs, both fixed here:

   (1) THE BOX-GROUPS BUG — the bigger one. r128's BoxGeometry calls
   addGroup() SIX TIMES (one per face, for optional per-face materials), so
   `geometry.groups.length === 6` on every single body box. The old
   poolable() refused any geometry with more than one group, which silently
   rejected EVERY box part in the game — the 101 meshes it did pool were the
   merged hair shells and other non-box leftovers. Groups only ever matter
   when `material` is an ARRAY, which poolable() already rejects one line
   earlier, so the check was pure cost. Gone.

   (2) GEOMETRY IDENTITY IS THE WRONG POOL KEY FOR A BOX. materials.js
   boxGeom caches on the exact string "w,h,d", and this rig varies every
   dimension by body profile (charProfile: build "m"/"f", the GROWTH age
   table, statureMul) — so an adult male's chest and a 40-year-old woman's
   chest are two cache entries, and most entries end up shared by a handful
   of rigs. Pooling per-entry can only ever produce a long tail.
   A box does not need its own geometry: ONE unit BoxGeometry(1,1,1) maps
   exactly onto any axis-aligned box under an affine local matrix
       L = translate(bbox.centre) * scale(bbox.size)
   and the instance matrix becomes worldMatrix * L. UVs are per-face 0..1 on
   both, so a texture lands identically; normals are axis-aligned and r128's
   defaultnormal_vertex already de-scales instanceMatrix
   (transformedNormal /= vec3(dot(m[0],m[0]), ...)), so non-uniform instance
   scale is handled. L is taken from the BOUNDING BOX and never from
   `geometry.parameters`, because character.js's hair builder and clothes.js
   both `.translate()` box geometries for pivots — parameters would give the
   size but lose the offset. L is computed ONCE PER GEOMETRY (cached on the
   geometry as `_cbzPinL`, so ~40 distinct body dims cost ~40 Matrix4s, not
   one per part) and only after the geometry PROVES it is a true unit-mappable
   box: 1x1x1 segments, 24 verts, every vertex component exactly on a bbox
   face, and every UV exactly 0 or 1. That last test is what excludes
   clothes.js's clothGeom (city/clothes.js:2078 rewrites a BoxGeometry's UVs
   into an atlas sub-rect — remapping it onto the unit cube would paint the
   wrong garment row) and character.js's sculpted hair side panels. Anything
   that fails falls back to the old exact-geometry pooling path, which is
   still correct, just narrower.

   KNOWN COST, STATED HONESTLY. Because the source meshes keep
   `visible === true` (they must — see the layers argument above),
   core/matrixskip.js cannot prune them, so their world matrices are
   composed TWICE per frame: once here, once by the renderer's own
   updateMatrixWorld. That is roughly two Matrix4 multiplies per pooled
   part — a fraction of a millisecond against ~5,000 draw calls removed,
   and the trade is deliberate. The clean follow-up, if it ever matters, is
   for matrixskip.js to learn the pooled-and-already-composed mark rather
   than for this file to start lying about `visible`.

   WHAT STAYS A REAL MESH (the fallback path, counted by the audit):
     • a WHOLE BODY, never part of one: if any poolable part of a rig cannot
       get a pool slot (table or capacity full), the entire rig draws itself
       that frame (placeRig — the owner's "hands but no shirt or pants" was a
       body split between the two mechanisms). There is no share threshold any
       more: a pool of one costs the one draw call the real mesh would have,
       and a threshold is what split rare-outfit bodies in the first place.
     • transparent / multi-material / invisible-material parts (sorting).
     • held weapons and hand/weapon sockets — they hang off socket GROUPS,
       are per-weapon unique, and are not part of the 22-mesh body.
     • the PLAYER. CBZ.player's rig is not in cityPeds/cityCops and is
       never touched: first person is sacred (owner mandate) and one rig is
       not a draw-call problem.

   EMISSIVE. The brief for this file assumed reactions.js still flashed a
   hit actor's head emissive (which cannot vary per instance). It does not
   any more — reactions.js:268 is explicit: "a hit writes NO head color and
   NO emissive, ever (owner doctrine)". So no whitening hack is needed. The
   general answer is cheaper AND more faithful: emissive+intensity are part
   of the POOL KEY, so if any future system does light a part up, that part
   simply re-keys into its own (correctly emissive) pool for the duration
   and re-keys back. Intensity is quantised to 0.1 so a smooth ramp cannot
   spray pools, and MAX_POOLS caps the blast radius by falling back to real
   meshes.

   DETERMINISM: render-only. No RNG of any kind, no writes to any
   simulation field — the only things this file mutates are
   mesh.layers.mask, mesh.matrixWorld/matrix (recomputed from state it did
   not author) and its own InstancedMesh buffers.

   REVERT: CBZ.CONFIG.PED_INSTANCED = false, or ?cfg_PED_INSTANCED=0.
   The flag is honoured LIVE — flipping it at runtime restores every
   source mesh's layer mask on the next frame and empties the pools, so
   the owner can A/B it without a reload.

   PROBE: CBZ.pedInstanceAudit() → {pools, instancesLive, drawCallsSaved,
   rigsTracked, fallbackMeshes, ...}.

   MEASURING IT: core/profile.js renderAttribution samples
   `withoutPedsAndCops` by hiding each p.group. The pooled draws live
   OUTSIDE those groups (one root, "city-ped-instances", parented to the
   scene), so with this system ON that sample under-reports what people
   cost. Read `full` against a ?cfg_PED_INSTANCED=0 run, or read
   drawCallsSaved from the audit.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  CBZ.CONFIG = CBZ.CONFIG || {};
  // One-line revert (config.js's cfg_ URL sniffer already ran, so a
  // ?cfg_PED_INSTANCED=0 value is present here and wins over this default).
  if (CBZ.CONFIG.PED_INSTANCED == null) CBZ.CONFIG.PED_INSTANCED = true;

  /* The private hide layer. 30, not 31: (1 << 31) is NEGATIVE in JS and
     Layers.test does a bitwise AND on a signed int. Layers already in use
     elsewhere and deliberately avoided: 1 (systems/simulation.js's strategy
     map camera), 2 (world/water_underwater.js FX_LAYER). Published so
     systems/touch.js can let its tap raycaster reach hidden rig meshes. */
  const HIDE_LAYER = 30;
  const HIDE_MASK = 1 << HIDE_LAYER;
  CBZ.PED_INST_LAYER = HIDE_LAYER;

  // Live-combo cap; past it a body that needs a new pool draws itself WHOLE
  // (see placeRig). 700 posted peds in every wardrobe want ~440 live pools
  // (tools/human-audit.mjs) — each is one draw call, against ~22 per real rig.
  const MAX_POOLS = 1024;
  const START_CAP = 16;     // initial instance capacity (doubles on demand); most combos hold a few bodies
  // Per-pool ceiling. With the unit-box remap a single pool legitimately
  // holds one skin-coloured box for every head/arm/hand/face box on ~600
  // rigs, so the old 8192 was inside the working set, not outside it.
  const MAX_CAP = 65536;

  const WHITE = new THREE.Color(1, 1, 1);
  const _col = new THREE.Color();
  const _park = new THREE.Matrix4().makeScale(0, 0, 0);   // degenerate → zero pixels
  const _inst = new THREE.Matrix4();                      // scratch: world * L

  // The ONE geometry every axis-aligned body box is drawn from.
  let _unit = null;
  function unitBox() {
    if (!_unit && THREE.BoxGeometry) { _unit = new THREE.BoxGeometry(1, 1, 1); _unit._shared = true; }
    return _unit;
  }

  /* ---- THE WHITE COLOUR ATTRIBUTE — WITHOUT IT EVERY BODY IS BLACK -------
     This file's first cut set `vertexColors = true` on the pool material (it
     has to: r128's color_fragment applies vColor only under USE_COLOR, so
     instanceColor is uploaded and IGNORED without it) and then trusted
     Material.defaultAttributeValues to stand in for the missing `color`
     attribute. It does not exist on a MeshLambertMaterial — in the vendored
     r128 build that field is assigned in the ShaderMaterial constructor and
     NOWHERE else, so WebGLBindingStates' fallback branch
         else if ( void 0 !== defaultAttributeValues ) { ...vertexAttrib3fv... }
     never runs and `color` keeps the WebGL generic default (0,0,0,1). Then
         color_vertex : vColor = vec3(1.0);  #ifdef USE_COLOR vColor *= color;
         color_fragment: diffuseColor.rgb *= vColor;
     multiplies every pooled ped part by ZERO. Every instanced NPC in the city
     rendered as a black silhouette; only the parts instancing REFUSED (the
     fallback meshes) kept their colour.

     The house answer is city/crowd.js's `tintUnit` — that file hit this exact
     bug, named it "the black faces", and fixed it by baking a white `color`
     attribute into the geometry it instances. Same fix here, with one
     difference: a pool may draw a SHARED game geometry (the "G" bucket), and
     mutating a CBZ.boxGeom cache entry would hand a stray `color` attribute
     to every static prop built from that box — enough to make a mid-play
     BufferGeometryUtils merge (occupy.js) fail on mismatched attribute sets.
     So the white attribute goes on a companion geometry that REFERENCES the
     source's own attribute objects (same GPU buffers, no vertex data copied)
     and is cached on the source, one per geometry ever. */
  function tintGeo(g) {
    if (!g || !g.attributes || !g.attributes.position) return g;
    if (g.attributes.color) return g;                    // already tintable
    if (g._cbzTintGeo) return g._cbzTintGeo;
    let t;
    try {
      t = new THREE.BufferGeometry();
      for (const name in g.attributes) t.setAttribute(name, g.attributes[name]);
      if (g.index) t.setIndex(g.index);
      const white = new Uint8Array(g.attributes.position.count * 3);
      white.fill(255);
      t.setAttribute("color", new THREE.BufferAttribute(white, 3, true));
      t.name = (g.name || "pedinst") + "~tint";
      t._shared = true;            // the rig teardown sweeps must never dispose it
    } catch (e) { t = g; }         // degrade-safe: worst case is today's behaviour
    g._cbzTintGeo = t;
    return t;
  }

  /* ---- TEXTURE PAGES: ONE POOL PER SHAPE, NOT PER SHAPE x OUTFIT ----------
     THE MEASUREMENT (tools/human-audit.mjs, 2026-09-28, the 864-body crowd,
     right after the outfit remake ca969395): 1,748 distinct pool keys wanted
     against the 1,024-pool table, so every body whose last combo came late
     drew itself whole — fallbackMeshes 5,823 -> 10,729, instancesLive
     19,891 -> 14,723. The same crowd with the map left OUT of the key is 345
     keys. The texture was the whole multiplier: city/clothes.js paints ONE
     128x256 atlas per outfit key (the remake added ~30 more of them), every
     garment part's UVs index the SAME layout whatever the outfit (clothGeom /
     limbPainter never read the outfit), and the key was geometry x map — so
     each body shape was a pool per outfit it wore.

     So a pool no longer holds a texture, it holds a PAGE: a big texture the
     small textures are copied into, slot by slot, and each instance carries
     its slot as a per-instance UV offset+scale (attribute `pinUv`, applied to
     vUv right after uv_vertex). The pixels are the same pixels (1:1 copy,
     smoothing off), each slot is ringed with a gutter of its own edge texels
     (8 px where the texture mips, 1 px where it does not) so bilinear and the
     first mip levels never reach a neighbour, and the page carries the
     source's filter/mip/encoding settings (a class per setting set, so a
     no-mip yoke never shares a page with a mipped jacket). Nothing about the
     SOURCE changes: its material and texture are untouched, a body that draws
     itself (the fallback, the player, every non-city game) samples its own
     128x256 canvas exactly as before. Shadows are unaffected: r128's depth
     pass ignores `map` unless an alphaMap is set.

     Only the plain case is paged — a canvas map, ClampToEdge, flipY, identity
     UV transform, no second map sharing vUv. Anything else keeps the old
     exact-map key (still correct, just narrower). Page memory: pages are 2048
     wide and double in height as they fill (a full 2048x2048 page holds 98
     outfit atlases; the 864-body audit crowd needs 5 pages, ~pageMB in
     pedInstanceAudit()). The per-outfit textures of pooled bodies never
     upload at all (their meshes sit on the hide layer), so GPU memory is
     roughly a wash.

     PAGES ARE PIXELS IN A TYPED ARRAY, NEVER A CANVAS (owner, 2026-09-29, on
     the iPad: "the Secret Service now have no torso and no arms and no legs.
     It's basically like the outfit is nil"). The first cut kept every page
     as a 2048-wide <canvas> (the audit crowd: 14 of them, 173 MB) and sent
     each new slot up as texSubImage2D FROM A CANVAS with UNPACK_FLIP_Y. Both
     halves are exactly the ground iOS WebKit fails on without a word: its
     canvas budget is capped, and a canvas made or grown past the cap is a
     context that draws nothing and reads back all-transparent; and a sub-
     image upload from a canvas is the one path that never ran headless. An
     outfit first worn late in a session (the President's detail's black
     suit arrives when you take office, long after the street's outfits went
     up at boot) went to its slot through that path, so its slot on the GPU
     held alpha 0, the garment material's alphaTest 0.5 threw away every
     fragment of it, and the only parts left were the ones no page carries:
     the flat skin head and hands. A torso, arms and legs that do not exist.

     So a page is now a THREE.DataTexture over a Uint8Array (GL row order,
     flipY off; slot math unchanged: image row y is texture v = 1 - y / PH).
     A slot is filled from the source's own pixels (getImageData on its 2D
     context; clothes.js atlases are willReadFrequently, so that read is
     free) with the edge-texel gutter built in the array, written into the
     page array (so a full upload, a grow and a WebGL context restore all
     carry it), and sent up as texSubImage2D FROM THAT ARRAY — the one
     upload path WebGL defines the same on every browser. A source whose
     pixels cannot be read, or read back with no opaque texel at all (a dead
     canvas), is NOT paged: it keeps its own exact-map pool, which draws
     exactly what the source would draw by itself. Paging can therefore never
     make a garment vanish that the unpaged renderer would have shown. */
  const PAGE_MAX = 2048, PAGES_PER_CLASS = 6;
  // a page this tall or taller lives on the GPU only (no CPU copy); see growPage
  const GPU_ROWS = 1024;
  const pageClasses = new Map();    // settings key -> class { w, h, g, sw, sh, PW, PH0, cols, pages }
  const slotOf = new Map();         // source texture uuid -> slot
  let pageSeq = 0, pageCopies = 0, pageFullUploads = 0, pageRefused = 0;
  const _pagePos = new THREE.Vector2();
  let _pageSrc = null;              // the texSubImage2D source: { isDataTexture, image: { data, width, height } }

  const VUV_MAPS = ["alphaMap", "emissiveMap", "bumpMap", "normalMap", "specularMap", "displacementMap",
    "roughnessMap", "metalnessMap", "lightMap", "aoMap", "gradientMap", "clearcoatMap", "clearcoatNormalMap",
    "clearcoatRoughnessMap", "transmissionMap", "sheenColorMap"];
  const PAGED_TYPES = { MeshLambertMaterial: 1, MeshPhongMaterial: 1, MeshStandardMaterial: 1, MeshPhysicalMaterial: 1, MeshBasicMaterial: 1, MeshToonMaterial: 1 };
  /* A source's size WITHOUT reading .image: a lazy canvas texture
     (core/texfree.js) paints itself when .image is read, so a size question
     must not repaint it (its canvas would then live on with nobody to give it
     back); it knows its size, and it is always a canvas.
     NOR IS A CANVAS THAT WAS GIVEN BACK 1x1 (texfree.js, _cbzFreed: its picture
     is on the GPU, and what is left of it is one empty pixel). Read as that size
     it was a picture that had changed: its place in the page was thrown away and
     the empty pixel copied into another, and on a phone everybody who came after
     with those eyes had two black holes and no eyebrows. It is the size it was;
     its place in the page holds it still; and one that has no place is refused
     there (nothing is left to copy) and draws from its own texture. */
  const _dims = { w: 0, h: 0, canvas: false };
  function srcDims(t) {
    if (t._cbzLazy && t._cbzLazyW > 0) { _dims.w = t._cbzLazyW; _dims.h = t._cbzLazyH; _dims.canvas = true; return _dims; }
    if (t._cbzFreed && t._cbzW > 0) { _dims.w = t._cbzW; _dims.h = t._cbzH; _dims.canvas = true; return _dims; }
    const im = t.image;
    _dims.w = im ? im.width : 0; _dims.h = im ? im.height : 0; _dims.canvas = !!(im && typeof im.getContext === "function");
    return _dims;
  }
  function pageable(m) {
    const t = m.map;
    if (!t || !t.isTexture || t.isDataTexture || t.isCompressedTexture || t.isVideoTexture || t.isCubeTexture) return false;
    if (!PAGED_TYPES[m.type]) return false;
    for (let i = 0; i < VUV_MAPS.length; i++) if (m[VUV_MAPS[i]]) return false;
    const im = srcDims(t);
    if (!im.canvas || !(im.w > 0) || !(im.h > 0) || im.w > 512 || im.h > 512) return false;
    if (t.wrapS !== THREE.ClampToEdgeWrapping || t.wrapT !== THREE.ClampToEdgeWrapping || t.flipY !== true) return false;
    if (t.offset.x !== 0 || t.offset.y !== 0 || t.repeat.x !== 1 || t.repeat.y !== 1 || t.rotation !== 0 || t.matrixAutoUpdate === false) return false;
    // the array holds straight 8-bit RGBA, which is what a canvas uploads as
    // under these settings and nothing else
    if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.premultiplyAlpha) return false;
    return true;
  }
  /* WHO STANDS IN FRONT OF YOU WEARS HIS CLOTHES WHOLE. A phone's page holds every painted
     coat at half its width and half its height, a quarter of what was painted, and that was
     drawn on the man two metres off as well: a tie, a badge, a stain and a seam were a blur
     on the one body one looks at. The clothes of whoever is within NEAR_M (and your own) go
     onto one small page of their own at full size: NEAR_ROWS rows of four, 3 MB at the most
     where every coat of the street at that size would be thirty. One coat moves at a time,
     and only while you stand or stroll: its picture has to be painted again for it, and
     nobody reads a badge at a run. */
  const NEAR_M = 4.5, NEAR_ROWS = 3, NEAR_FOR = 240;
  let nearMoves = 0, _nearX = 0, _nearZ = 0;
  const nearNow = (t) => t._cbzNearAt !== undefined && stamp - t._cbzNearAt < NEAR_FOR;
  function pageClass(t, near) {
    const im = srcDims(t), srcW = im.w, srcH = im.h;
    const phone = CBZ.deviceClass === "phone";
    const mobile = !!CBZ.isMobileDevice || phone;
    const full = mobile && (near || nearNow(t));
    const pageMax = full ? Math.min(1024, (srcH + 2) * NEAR_ROWS) : mobile ? 1024 : PAGE_MAX;
    const mips = mobile ? false : (t.generateMipmaps !== false && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter);
    const minFilter = mips ? t.minFilter : (t.minFilter === THREE.NearestFilter ? THREE.NearestFilter : THREE.LinearFilter);
    const aniso = mips ? t.anisotropy : 1;
    const halve = full ? false : phone ? (srcW >= 96 || srcH >= 96) : (mobile ? (srcW >= 256 || srcH >= 256) : false);
    const w = halve ? Math.max(16, srcW >> 1) : srcW;
    const h = halve ? Math.max(16, srcH >> 1) : srcH;
    const own = full && (phone ? srcW >= 96 || srcH >= 96 : srcW >= 256 || srcH >= 256);      // (what was never halved has no other page to go to)
    const key = (own ? "near|" : "") + srcW + "x" + srcH + ">" + w + "x" + h + "|" + minFilter + "|" + t.magFilter + "|" + (mips ? 1 : 0) + "|" + aniso + "|" + t.colorSpace;
    let C = pageClasses.get(key);
    if (C !== undefined) return C;
    const g = mips ? 8 : 1, sw = w + 2 * g, sh = h + 2 * g;
    /* A page is pageMax wide and starts one slot-row tall (power of two on
       WebGL1 or when mipped; exact slot-row on WebGL2 non-mipped mobile pages
       so a few slots cost a slim strip, not a huge padded sheet). */
    const PW = full ? (srcW >= 256 ? 4 * (srcW + 2) : 1024) : pageMax;
    const R = CBZ.renderer;
    const npot = !!(R && R.capabilities && R.capabilities.isWebGL2);
    let PH0;
    if (!mips && npot) {
      PH0 = Math.min(pageMax, sh);
    } else if (!mobile && npot) {
      // Pre-size desktop mipped pages to 8 slot rows (capped at pageMax) with
      // zero CPU allocation via source.dataReady = false so desktop gameplay
      // doesn't stall on runtime gpuGrow reallocations.
      PH0 = Math.min(pageMax, sh * 8);
    } else {
      PH0 = 64;
      while (PH0 < sh && PH0 < pageMax) PH0 *= 2;
    }
    C = null;
    if (Math.floor(PW / sw) >= (mobile ? 2 : 4) && Math.floor(pageMax / sh) >= 2) {
      C = { key: key, srcW: srcW, srcH: srcH, w: w, h: h, scaled: (w !== srcW || h !== srcH),
        g: g, sw: sw, sh: sh, PW: PW, PH0: PH0, pageMax: pageMax, cols: Math.floor(PW / sw),
        mips: mips, minFilter: minFilter, aniso: aniso,
        near: own, pages: [], proto: t, block: new Uint8Array(sw * sh * 4) };
    }
    pageClasses.set(key, C);
    return C;
  }

  function pageImage(C, PH, data) { return { data: data || new Uint8Array(C.PW * PH * 4), width: C.PW, height: PH }; }
  function newPage(C) {
    const gpu = gpuPagesOk();
    const s = C.proto;
    const R = CBZ.renderer;
    const emptyGpu = !!(gpu && R && R.capabilities && R.capabilities.isWebGL2);
    const img = emptyGpu ? { data: null, width: C.PW, height: C.PH0 } : pageImage(C, C.PH0);
    const t = new THREE.DataTexture(img.data, img.width, img.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    t._cbzStay = true;
    t.flipY = false; t.premultiplyAlpha = false; t.unpackAlignment = 4;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = C.minFilter; t.magFilter = s.magFilter; t.generateMipmaps = C.mips;
    t.anisotropy = C.aniso; t.colorSpace = s.colorSpace;
    t.name = "pedinst-page";
    t._shared = true;
    if (emptyGpu) t.source.dataReady = false;
    t.needsUpdate = true;
    const P = { id: ++pageSeq, cls: C, data: img.data, tex: t, PH: C.PH0, next: 0, cap: C.cols * Math.floor(C.PH0 / C.sh), slots: [] };
    /* ONE COPY OF A FULL PAGE: once a page is at its full height (it can no
       longer grow, so nothing will ever need its pixels back in JS) and on
       the GPU, its CPU array goes; every later slot is written straight into
       the texture (copyTextureToTexture). 16 MB per full page, measured 18 MB
       live on the phone. A lost context reloads (CBZ.freedStaticArrays). */
    t.onUpdate = function () {
      if (P.PH < GPU_ROWS || !P.data || CBZ.CONFIG && CBZ.CONFIG.TEX_FREE === false) return;
      P.data = null; t.image.data = null; P.gpuOnly = true;
      CBZ.freedStaticArrays = true;
    };
    /* EVERY PAGE IS BORN ON THE GPU when there is a renderer to hold it: on
       WebGL2, source.dataReady = false allocates immutable texStorage2D directly
       with zero CPU bytes and zero texSubImage2D upload (same pattern as
       core/drawpack.js:1132). */
    if (gpu) {
      let born = false;
      try {
        R.initTexture(t);
        const pr = R.properties.get(t);
        born = !!(pr && pr.__webglInit);
      } catch (e) { born = false; }
      if (born) { P.data = null; if (t.image) t.image.data = null; P.gpuOnly = true; CBZ.freedStaticArrays = true; }
      else if (emptyGpu) {
        const buf = new Uint8Array(C.PW * C.PH0 * 4);
        t.image.data = buf; t.source.dataReady = true; P.data = buf; t.needsUpdate = true;
      }
    }
    C.pages.push(P);
    return P;
  }

  // image row y (from the top) is texture v = 1 - y / PH
  function slotUv(s) {
    const P = s.page, C = P.cls;
    return [(s.x + C.g) / C.PW, 1 - (s.y + C.g + C.h) / P.PH, C.w / C.PW, C.h / P.PH];
  }

  /* Double a full page's height. Rows are stored bottom-up (GL order), so the
     old page is the TOP of the new one: every slot keeps its image position,
     only the normalised v of each slot moves, so every live instance on the
     page gets its pinUv rewritten here (a rare event: a handful per session).

     ONE DOUBLING AT A TIME: 64 .. 512, 1024, 2048. A busy class (the 128x256
     outfit atlases: ~40 at the city boot, 42 fit in 1024 rows) used to jump
     from 512 straight to 2048 rows, a 21 MB texture (mips included) holding
     39 slots of 98; at 1024 rows it is 10.7 MB. From GPU_ROWS up a page is
     BORN ON THE GPU and has no CPU copy at all: the taller texture is
     allocated empty (texImage2D with no pixels) and the old rows are copied
     into its top, from the CPU rows while the page still has them, else read
     back off the GPU (readOldRows: one readPixels of the old page, garbage
     the moment it is copied, on a growth that happens a handful of times a
     session). The doublings below GPU_ROWS are small (the page at 512 rows is
     4 MB). */
  function gpuPagesOk() {
    const R = CBZ.renderer;
    return !!(R && R.initTexture && R.copyTextureToTexture && R.properties && R.state && R.getContext &&
      !(CBZ.CONFIG && CBZ.CONFIG.TEX_FREE === false));
  }
  /* GROW A GPU-ONLY PAGE ON THE GPU: the old rows go texture -> scratch
     texture -> the re-allocated page (copyTexSubImage2D through a scratch
     framebuffer; the scratch is a three DataTexture with the page's own
     format, so both copies are format-identical, sRGB or not). Bindings go
     through three's state cache and the framebuffer binding is put back, so
     the renderer never sees a binding it did not make. false = not done (the
     caller reads the rows back instead). */
  function gpuGrow(R, P, PH) {
    const gl = R.getContext(), C = P.cls, oldPH = P.PH, st = R.state;
    const pr = R.properties.get(P.tex);
    if (!gl || !pr || !pr.__webglTexture || !gl.copyTexSubImage2D) return false;
    const npot = !!(R.capabilities && R.capabilities.isWebGL2);
    // On WebGL2, source.dataReady = false allocates immutable texStorage2D directly
    // with zero CPU allocation and zero texSubImage2D upload (core/drawpack.js:1132).
    const tmp = new THREE.DataTexture(npot ? null : new Uint8Array(C.PW * oldPH * 4), C.PW, oldPH, THREE.RGBAFormat, THREE.UnsignedByteType);
    tmp._cbzStay = true; if (npot) tmp.source.dataReady = false; tmp.needsUpdate = true;
    tmp.flipY = false; tmp.generateMipmaps = false; tmp.minFilter = tmp.magFilter = THREE.NearestFilter;
    tmp.colorSpace = P.tex.colorSpace;
    const prevFb = (R.getRenderTarget && R.getRenderTarget() === null) ? null : gl.getParameter(gl.FRAMEBUFFER_BINDING);
    // WebGL2 guarantees RGBA8 (RGBAFormat + UnsignedByteType) is color-renderable;
    // skip the synchronous checkFramebufferStatus() pipeline flush.
    if (npot) C.fbOk = true;
    const fb = gl.createFramebuffer();
    let ok = false;
    try {
      R.initTexture(tmp);
      if (tmp.image) tmp.image.data = null;
      const tp = R.properties.get(tmp);
      if (!tp || !tp.__webglTexture) return false;
      // 1. old rows -> scratch
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pr.__webglTexture, 0);
      if (!C.fbOk && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;      // (asked once for each kind of page: to ask waits for all the card has in hand)
      st.activeTexture(gl.TEXTURE0);
      st.bindTexture(gl.TEXTURE_2D, tp.__webglTexture);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, C.PW, oldPH);
      st.unbindTexture();
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
      // 2. the page, taller and empty (disposed first: texStorage2D is immutable).
      P.tex.dispose();
      P.tex.image = { data: npot ? null : new Uint8Array(C.PW * PH * 4), width: C.PW, height: PH };
      if (npot) P.tex.source.dataReady = false;
      P.tex.needsUpdate = true;
      R.initTexture(P.tex);
      if (P.tex.image) P.tex.image.data = null;
      const pp = R.properties.get(P.tex);
      if (!pp || !pp.__webglInit) throw new Error("page not re-allocated");
      // 3. scratch -> the top rows of the page, then defer mips to flushPageMipmaps()
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tp.__webglTexture, 0);
      if (!C.fbOk && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("scratch not readable");
      C.fbOk = true;
      st.activeTexture(gl.TEXTURE0);
      st.bindTexture(gl.TEXTURE_2D, pp.__webglTexture);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, PH - oldPH, 0, 0, C.PW, oldPH);
      if (P.tex.generateMipmaps) _mipDirtyPages.add(P);
      st.unbindTexture();
      ok = true;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
      gl.deleteFramebuffer(fb);
      tmp.dispose();
    }
    return ok;
  }
  function readOldRows(R, P) {
    const gl = R.getContext && R.getContext();
    const pr = R.properties.get(P.tex);
    if (!gl || !pr || !pr.__webglTexture) return null;
    const C = P.cls, prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const fb = gl.createFramebuffer();
    let out = null;
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pr.__webglTexture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        out = new Uint8Array(C.PW * P.PH * 4);
        gl.readPixels(0, 0, C.PW, P.PH, gl.RGBA, gl.UNSIGNED_BYTE, out);
      }
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, prev);
      gl.deleteFramebuffer(fb);
    }
    return out;
  }
  /* The next height. Doubling up to GPU_ROWS; past it, on WebGL2 (which mips
     any height), ONE SLOT ROW at a time: the 128x256 outfit class fits 42 in
     1024 rows, and its 43rd outfit used to double the page to 2048 rows
     (21 MB with mips, for 45 slots) where 1088 rows hold 56 (12 MB). Slot
     rows stay where they were from the page's top and every row offset is a
     multiple of the slot height, so mip levels 0..3 (the 8-texel gutter's
     reach) sample exactly the texels they did on a power-of-two page. */
  function nextRows(P) {
    const C = P.cls, R = CBZ.renderer;
    const npot = !!(R && R.capabilities && R.capabilities.isWebGL2);
    const mobile = !!CBZ.isMobileDevice || CBZ.deviceClass === "phone";
    if (!npot || !mobile) return Math.min(C.pageMax, P.PH * 2);
    if (!C.mips || P.PH * 2 > GPU_ROWS) return Math.min(C.pageMax, (Math.floor(P.PH / C.sh) + 1) * C.sh);
    return Math.min(C.pageMax, P.PH * 2);
  }
  function growPage(P) {
    const C = P.cls;
    if (P.PH >= C.pageMax) return false;
    const PH = nextRows(P);
    if (C.cols * Math.floor(PH / C.sh) <= P.cap) return false;     // no new slot row in it
    const R = CBZ.renderer;
    if ((PH >= GPU_ROWS || P.gpuOnly) && R && R.initTexture && R.copyTextureToTexture && R.properties && !(CBZ.CONFIG && CBZ.CONFIG.TEX_FREE === false)) {
      const oldPH = P.PH;
      let old = P.data;
      if (!old && P.gpuOnly) {
        let done = false;
        try { done = gpuGrow(R, P, PH); } catch (e) { console.error("[pedinstance] page grow on the GPU", e); }
        if (done) {
          CBZ.freedStaticArrays = true;
          P.PH = PH;
          P.cap = C.cols * Math.floor(PH / C.sh);
          pageFullUploads++;
          for (let i = 0; i < P.slots.length; i++) P.slots[i].uv = slotUv(P.slots[i]);
          reUv(P);
          return true;
        }
      }
      try {
        if (!old && P.gpuOnly) old = readOldRows(R, P);
        if (!old) throw new Error("no rows to carry");
        P.data = null;
        P.tex.dispose();                         // (immutable storage: see gpuGrow)
        P.tex.image = { data: new Uint8Array(C.PW * PH * 4), width: C.PW, height: PH };
        P.tex.needsUpdate = true;
        R.initTexture(P.tex);
        P.tex.image.data = null;
        const pr = R.properties.get(P.tex);
        if (!pr || !pr.__webglInit) throw new Error("page not on the GPU");
        R.copyTextureToTexture({ isDataTexture: true, image: { data: old, width: C.PW, height: oldPH } }, P.tex, null, new THREE.Vector2(0, PH - oldPH));
        P.gpuOnly = true; CBZ.freedStaticArrays = true;
        P.PH = PH;
        P.cap = C.cols * Math.floor(PH / C.sh);
        pageFullUploads++;
        for (let i = 0; i < P.slots.length; i++) P.slots[i].uv = slotUv(P.slots[i]);
        reUv(P);
        return true;
      } catch (e) {
        // (no GPU page: the CPU path below, from the rows we hold or read
        // back; a GPU-only page whose rows could not be read stays as it is,
        // and the class opens a new page instead)
        if (!old) return false;
        P.data = old; P.gpuOnly = false; P.tex.dispose(); P.tex.image = pageImage(C, oldPH, old); P.tex.needsUpdate = true;
      }
    }
    if (!P.data) return false;
    const img = pageImage(C, PH);
    img.data.set(P.data, (PH - P.PH) * C.PW * 4);
    P.data = img.data; P.PH = PH;
    P.cap = C.cols * Math.floor(PH / C.sh);
    P.tex.dispose();                             // (immutable storage: see gpuGrow)
    P.tex.image = img;
    P.tex.needsUpdate = true;
    pageFullUploads++;
    for (let i = 0; i < P.slots.length; i++) P.slots[i].uv = slotUv(P.slots[i]);
    reUv(P);
    return true;
  }
  // every live instance on a grown page gets its pinUv rewritten
  function reUv(P) {
    pools.forEach(function (p) {
      if (p.page !== P || !p.uv) return;
      for (let i = 0; i < p.recs.length; i++) {
        const rec = p.recs[i];
        if (rec.slot >= 0 && rec.ps) p.uv.array.set(rec.ps.uv, rec.slot * 4);
      }
      p.uDirty = true;
    });
  }

  /* The source's own pixels, straight RGBA rows top-down, or null when they
     cannot be read (no 2D context, a tainted canvas) or hold no opaque texel
     at all — a canvas the browser never gave a backing store reads back all
     zero, and paging that would be paging a hole. */
  function downsample2x(d, sw, sh, dw, dh) {
    const out = new Uint8Array(dw * dh * 4);
    const rowBytes = sw * 4;
    for (let y = 0; y < dh; y++) {
      const r0 = (y * 2) * rowBytes, r1 = r0 + rowBytes, dr = y * dw * 4;
      for (let x = 0; x < dw; x++) {
        const i0 = r0 + x * 8, i1 = i0 + 4, i2 = r1 + x * 8, i3 = i2 + 4;
        const a0 = d[i0 + 3], a1 = d[i1 + 3], a2 = d[i2 + 3], a3 = d[i3 + 3];
        const as = a0 + a1 + a2 + a3;
        const di = dr + x * 4;
        if (as > 0) {
          out[di]     = ((d[i0] * a0 + d[i1] * a1 + d[i2] * a2 + d[i3] * a3 + (as >> 1)) / as) | 0;
          out[di + 1] = ((d[i0 + 1] * a0 + d[i1 + 1] * a1 + d[i2 + 1] * a2 + d[i3 + 1] * a3 + (as >> 1)) / as) | 0;
          out[di + 2] = ((d[i0 + 2] * a0 + d[i1 + 2] * a1 + d[i2 + 2] * a2 + d[i3 + 2] * a3 + (as >> 1)) / as) | 0;
          out[di + 3] = (as + 2) >> 2;
        }
      }
    }
    return out;
  }
  function sourcePixels(t, C) {
    const im = t && t.image;
    if (!im || im.width !== C.srcW || im.height !== C.srcH) return null;
    let d = null;
    try {
      if (C.scaled && !(C.w * 2 === C.srcW && C.h * 2 === C.srcH)) {
        const tmp = document.createElement("canvas");
        tmp.width = C.w; tmp.height = C.h;
        const tc = tmp.getContext("2d", { willReadFrequently: true });
        if (tc) {
          tc.imageSmoothingEnabled = true;
          tc.drawImage(im, 0, 0, C.srcW, C.srcH, 0, 0, C.w, C.h);
          d = tc.getImageData(0, 0, C.w, C.h).data;
        }
        tmp.width = 1; tmp.height = 1;
      } else {
        const ctx = im.getContext("2d");
        d = ctx && ctx.getImageData ? ctx.getImageData(0, 0, C.srcW, C.srcH).data : null;
        if (d && C.scaled) d = downsample2x(d, C.srcW, C.srcH, C.w, C.h);
      }
      // a self-painting canvas (core/texfree.js) is not needed once copied here
      if (d && t._cbzRelease) t._cbzRelease();
    } catch (e) { d = null; }
    if (!d || d.length !== C.w * C.h * 4) return null;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return d;
    return null;
  }
  // Evict a lazy source texture's standalone GPU copy once copied into a page
  // (e.g. if it uploaded standalone during an earlier PAGE_MS-deferred frame).
  // Kept lazy so any future fallback rig cleanly re-paints & re-uploads it.
  function releaseDuplicateSourceGpu(t) {
    if (!t || !t._cbzLazy) return;
    const R = CBZ.renderer, pr = R && R.properties ? R.properties.get(t) : null;
    if (!pr || !pr.__webglTexture) return;
    t._cbzPageEvicting = true;
    try { THREE.Texture.prototype.dispose.call(t); } catch (e) {}
    t._cbzPageEvicting = false;
  }

  // copy the source into its slot (1:1 body + edge-texel gutter) in the page
  // array, then to the GPU. `px` = sourcePixels(). Returns false if unreadable.
  /* A SOURCE THE BROWSER DRAWS ON THE GPU IS COPIED THERE, NEVER READ BACK.
     getImageData on an accelerated canvas (one made without
     willReadFrequently: a clothes yoke, a lazily painted face or tattoo
     sheet) is a full GPU pipeline flush: the read waits for everything queued
     before it, and on an arriving island that is the island's whole upload
     (measured 2.4-5.4 s for ONE read, 4x-throttled headless). So such a
     source goes up the way three uploads every canvas texture (texImage2D
     from the canvas, flipY, straight alpha) into a scratch texture of its
     class, and is blitted into its slot on the GPU: the body 1:1 (or LINEAR
     downsampled on mobile), each gutter strip stretched from its edge row /
     column / corner texel, then the page's mips if enabled.
     WebGL2 only (blitFramebuffer); a willReadFrequently canvas (the clothes
     atlases: their reads are free) and every WebGL1 page keep the array
     path. Framebuffer completeness is checked once per scratch and per page
     size (the check is a round trip), and the read/draw bindings are put
     back as they were. */
  function gpuSource(t, C) {
    const R = CBZ.renderer;
    if (!R || !R.capabilities || !R.capabilities.isWebGL2 || !R.getContext || !gpuPagesOk()) return false;
    const im = t && t.image;
    if (!im || im.width * im.height <= 1 || im.width !== C.srcW || im.height !== C.srcH || typeof im.getContext !== "function") return false;
    try {
      const c = im.getContext("2d");
      const a = c && c.getContextAttributes ? c.getContextAttributes() : null;
      return !!a && !a.willReadFrequently;
    } catch (e) { return false; }
  }
  function gpuCopy(s) {
    const P = s.page, C = P.cls, R = CBZ.renderer, T = P.tex;
    if (!P.gpuOnly) return false;
    const gl = R.getContext(), st = R.state;
    const pr = R.properties.get(T);
    if (!gl || !gl.blitFramebuffer || !pr || !pr.__webglTexture || !pr.__webglInit || pr.__version !== T.version) return false;
    const im = s.tex && s.tex.image;
    if (!im || im.width !== C.srcW || im.height !== C.srcH) return false;
    const S = C.scr || (C.scr = { tex: gl.createTexture(), fb: gl.createFramebuffer(), att: false, ok: false });
    // (the page stays attached across a grow: the attachment is the texture
    // object, and an RGBA8 level 0 is complete at any height, so the check,
    // a round trip that waits on the whole GPU queue, is made once a page)
    const F = P.fb || (P.fb = { fb: gl.createFramebuffer(), tex: null, ok: false });
    const prevR = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), prevD = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    let ok = false;
    try {
      st.activeTexture(gl.TEXTURE0);
      st.bindTexture(gl.TEXTURE_2D, S.tex);
      // through the renderer's own state, never gl.pixelStorei: three remembers
      // what it last set and skips a "repeat", so a value changed behind its
      // back turned the NEXT canvas upload upside down (the phone's screen, a
      // sign, a TV), whichever came first after somebody new was dressed
      st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      st.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      if (!S.att) {
        const flt = C.scaled ? gl.LINEAR : gl.NEAREST;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, flt);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, flt);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      st.unbindTexture();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, S.fb);
      if (!S.att) { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, S.tex, 0); S.att = true; }
      if (!S.ok) { if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false; S.ok = true; }
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.fb);
      if (F.tex !== pr.__webglTexture) {
        gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pr.__webglTexture, 0);
        F.tex = pr.__webglTexture; if (!C.fbOk) F.ok = false;
      }
      if (!F.ok) { if (gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false; F.ok = true; C.fbOk = true; }
      st.disable(gl.SCISSOR_TEST);
      const sw0 = C.srcW, sh0 = C.srcH, w = C.w, h = C.h, g = C.g, X = s.x, Y = P.PH - s.y - C.sh;
      const N = gl.NEAREST, Flt = C.scaled ? gl.LINEAR : gl.NEAREST, B = gl.COLOR_BUFFER_BIT;
      const X1 = X + g, X2 = X + g + w, X3 = X + C.sw, Y1 = Y + g, Y2 = Y + g + h, Y3 = Y + C.sh;
      gl.blitFramebuffer(0, 0, sw0, sh0, X1, Y1, X2, Y2, B, Flt);            // the body
      gl.blitFramebuffer(0, 0, 1, sh0, X, Y1, X1, Y2, B, Flt);               // left gutter
      gl.blitFramebuffer(sw0 - 1, 0, sw0, sh0, X2, Y1, X3, Y2, B, Flt);      // right
      gl.blitFramebuffer(0, 0, sw0, 1, X1, Y, X2, Y1, B, Flt);               // bottom (image bottom row)
      gl.blitFramebuffer(0, sh0 - 1, sw0, sh0, X1, Y2, X2, Y3, B, Flt);      // top
      gl.blitFramebuffer(0, 0, 1, 1, X, Y, X1, Y1, B, N);                    // the four corners
      gl.blitFramebuffer(sw0 - 1, 0, sw0, 1, X2, Y, X3, Y1, B, N);
      gl.blitFramebuffer(0, sh0 - 1, 1, sh0, X, Y2, X1, Y3, B, N);
      gl.blitFramebuffer(sw0 - 1, sh0 - 1, sw0, sh0, X2, Y2, X3, Y3, B, N);
      ok = true;
    } catch (e) {
      ok = false;
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevR);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prevD);
      // Release scratch texture backing storage right after blitting so
      // 448x224 / 320x320 / 320x160 class scratch textures don't linger in VRAM.
      try {
        st.activeTexture(gl.TEXTURE0);
        st.bindTexture(gl.TEXTURE_2D, S.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        st.unbindTexture();
      } catch (e2) {}
    }
    if (!ok) return false;
    // Defer mipmap generation to once per dirty page at the end of tick()
    // instead of flushing Metal on a 2048x1088 texture after every single slot copy.
    if (T.generateMipmaps) _mipDirtyPages.add(P);
    // a self-painting canvas (core/texfree.js) is not needed once it is on the page
    if (s.tex._cbzRelease) s.tex._cbzRelease();
    releaseDuplicateSourceGpu(s.tex);
    s.ver = s.tex.version;
    pageCopies++; pageGpuCopies++;
    return true;
  }
  const _mipDirtyPages = new Set();
  function flushPageMipmaps() {
    if (!_mipDirtyPages.size) return;
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext(), st = R && R.state;
    if (gl && st && R.properties) {
      _mipDirtyPages.forEach(function (P) {
        const pr = P && P.tex && R.properties.get(P.tex);
        if (!pr || !pr.__webglTexture) return;
        try {
          st.activeTexture(gl.TEXTURE0);
          st.bindTexture(gl.TEXTURE_2D, pr.__webglTexture);
          gl.generateMipmap(gl.TEXTURE_2D);
          st.unbindTexture();
        } catch (e) {}
      });
    }
    _mipDirtyPages.clear();
  }
  function paintSlot(s, px) {
    const P = s.page, C = P.cls;
    if (!px && gpuSource(s.tex, C) && gpuCopy(s)) return true;
    px = px || sourcePixels(s.tex, C);
    if (!px) return false;
    const w = C.w, h = C.h, g = C.g, sw = C.sw, sh = C.sh, B = C.block;
    // block row j (GL order, bottom-up) is slot image row sh-1-j; the gutter
    // repeats the nearest edge texel (clamped), corners included
    for (let j = 0; j < sh; j++) {
      const sy = Math.min(h - 1, Math.max(0, sh - 1 - j - g));
      const srow = sy * w * 4, brow = j * sw * 4;
      for (let bx = 0; bx < sw; bx++) {
        const si = srow + Math.min(w - 1, Math.max(0, bx - g)) * 4, bi = brow + bx * 4;
        B[bi] = px[si]; B[bi + 1] = px[si + 1]; B[bi + 2] = px[si + 2]; B[bi + 3] = px[si + 3];
      }
    }
    const y0 = P.PH - s.y - sh;                 // the slot's first GL row
    const D = P.data, PW4 = C.PW * 4;
    if (D) for (let j = 0; j < sh; j++) D.set(B.subarray(j * sw * 4, (j + 1) * sw * 4), (y0 + j) * PW4 + s.x * 4);
    s.ver = s.tex.version;
    // incremental upload once the page lives on the GPU (the array already
    // holds the slot for any later full upload); otherwise the whole page
    // goes up with its next (or first) upload
    const R = CBZ.renderer, T = P.tex;
    if (R && R.copyTextureToTexture && R.properties) {
      const pr = R.properties.get(T);
      if (pr && pr.__webglInit && pr.__version === T.version) {
        if (!_pageSrc) _pageSrc = { isDataTexture: true, image: { data: null, width: 0, height: 0 } };
        _pageSrc.image.data = B; _pageSrc.image.width = sw; _pageSrc.image.height = sh;
        try {
          R.copyTextureToTexture(_pageSrc, T, null, _pagePos.set(s.x, y0));
          releaseDuplicateSourceGpu(s.tex);
          pageCopies++;
          return true;
        } catch (e) { /* fall through to the whole-page upload */ }
      }
    }
    // a GPU-only page cannot be uploaded whole again (its array is gone)
    if (P.gpuOnly) return false;
    T.needsUpdate = true;
    releaseDuplicateSourceGpu(s.tex);
    pageFullUploads++;
    return true;
  }

  function freeSlotOf(t) {
    const s = slotOf.get(t.uuid);
    if (s && s.tex === t) { slotOf.delete(t.uuid); s.tex = null; }
  }
  // a coat to another page: whoever wears it is bound afresh when he is next walked (claim)
  function moveSlot(t) {
    const s = slotOf.get(t.uuid);
    if (s && s.tex === t) { slotOf.delete(t.uuid); s.tex = null; s.moved = true; }
  }
  function roomNear(C) {
    if (!C || !C.near) return false;
    const P = C.pages[0];
    if (!P || P.next < P.cap || P.PH < C.pageMax && C.cols * Math.floor(nextRows(P) / C.sh) > P.cap) return true;
    let old = null;
    for (const c of P.slots) { if (c.refs === 0) return true; if (c.tex && !nearNow(c.tex) && (!old || c.tex._cbzNearAt < old.tex._cbzNearAt)) old = c; }
    if (!old) return false;
    // its wearers have gone past: those out of the picture let go of it now, the others as they are walked
    moveSlot(old.tex);
    rigs.forEach(function (r) { if (r.parked) for (let i = r.recs.length - 1; i >= 0; i--) if (r.recs[i].ps === old) release(r.recs[i]); });
    return old.refs === 0;
  }
  // every tenth picture: whose clothes are near, and one of them that is not yet on the near page
  function nearClothes() {
    if (_driving || !_stagger || CBZ.CONFIG.PED_NEAR_CLOTH === false || !(CBZ.isMobileDevice || CBZ.deviceClass === "phone")) return;
    let one = null; const slow = Math.abs(_px - _nearX) + Math.abs(_pz - _nearZ) < 0.4; _nearX = _px; _nearZ = _pz;
    rigs.forEach(function (r) {
      const g = r.group.position, dx = g.x - _px, dz = g.z - _pz;
      if (r.parked || dx * dx + dz * dz > NEAR_M * NEAR_M) return;
      for (let i = 0; i < r.recs.length; i++) {
        const c = r.recs[i], t = c.map; if (!c.ps || !t || !c.mat._cbzClothKey) continue;
        if (c.ps.page.cls.near) t._cbzNearAt = stamp;
        else if (slow && !one && !c.ps.moved && c.ps.tex === t) { const C = pageClass(t, true); if (C && C.near && roomNear(C)) one = t; }
      }
    });
    if (one) { one._cbzNearAt = stamp; moveSlot(one); nearMoves++; }
  }
  function onSourceDispose(ev) {
    if (ev && ev.target && ev.target._cbzPageEvicting) return;
    freeSlotOf(ev.target);
  }

  /* The slot holding this texture, allocating (or re-copying) as needed; null
     when the texture is not pageable, its pixels cannot be read, or every page
     of its class is full of slots still worn by somebody. */
  function takeCell(C) {
    for (let i = 0; i < C.pages.length; i++) {
      const P = C.pages[i];
      if (P.next >= P.cap) continue;
      const k = P.next++;
      const s = { page: P, x: (k % C.cols) * C.sw, y: ((k / C.cols) | 0) * C.sh, tex: null, ver: -1, refs: 0, last: 0, uv: null };
      P.slots.push(s);
      return s;
    }
    return null;
  }
  // a slot nobody wears: an orphan (its source was disposed) first, then —
  // only when every page is full — the one worn least recently
  // (idle: only one nobody has worn for that many pictures)
  function reuseSlot(C, orphansOnly, idle) {
    let best = null;
    for (let i = 0; i < C.pages.length; i++) {
      const sl = C.pages[i].slots;
      for (let j = 0; j < sl.length; j++) {
        const c = sl[j];
        if (c.refs > 0 || (orphansOnly && c.tex) || (idle && c.tex && stamp - c.last < idle)) continue;
        if (!best || (!c.tex && best.tex) || ((!c.tex) === (!best.tex) && c.last < best.last)) best = c;
      }
    }
    if (best && best.tex) freeSlotOf(best.tex);
    return best;
  }
  // a page none of whose coats was worn for half a minute, and which no set draws from, goes (one a look, never the first of its kind)
  const IDLE_COAT = 600, IDLE_PAGE = 1800;
  function dropPages() {
    let done = false;
    pageClasses.forEach(function (C) {
      if (done || !C || C.pages.length < 2) return;
      for (let i = C.pages.length - 1; i > 0; i--) {
        const P = C.pages[i]; let worn = false; for (const c of P.slots) if (c.refs > 0 || stamp - c.last < IDLE_PAGE) { worn = true; break; }
        if (!worn) pools.forEach(function (p) { if (p.page === P) worn = true; });
        if (worn) continue;
        for (const c of P.slots) if (c.tex) freeSlotOf(c.tex);
        C.pages.splice(i, 1); P.tex.dispose(); done = true; pagesDropped++; return;
      }
    });
  }
  let pagesDropped = 0;
  const DEFER = { deferred: true };
  const PAGE_MS = CBZ.isMobileDevice ? 2 : 4;
  let _pageNew = 0, _pageMs = 0, pageDeferred = 0, pageGpuCopies = 0;
  function slotFor(t) {
    let s = slotOf.get(t.uuid);
    if (s && s.tex === t) {
      const im = srcDims(t), C = s.page.cls;
      if (im.w !== C.srcW || im.h !== C.srcH) freeSlotOf(t);   // resized: re-slot below
      else { if (s.ver !== t.version) paintSlot(s); s.last = stamp; return s; }
    }
    const C = pageClass(t);
    if (!C) return null;
    /* NEW SOURCES ARE PAGED A FEW A FRAME. Reading a source's pixels can be
       a GPU round trip (a canvas the browser rasterises on the GPU: the read
       waits for everything queued before it), and an arriving island brings
       dozens of first-seen outfits, faces and hats at once: 5.4 s of one
       4x-throttled frame on the Isles. Past PAGE_MS of new-slot work in a
       frame (the first one always goes), the body waits: it draws itself
       whole this frame (placeRig's one-mechanism rule) and is paged on a
       later one. */
    if (_pageNew > 0 && _pageMs >= PAGE_MS) { pageDeferred++; return DEFER; }
    const pt0 = performance.now();
    // a GPU-drawn source is copied on the GPU (gpuCopy): its pixels are never read here
    const gpu = gpuSource(t, C);
    const px = gpu ? null : sourcePixels(t, C);
    if (!gpu && !px) { _pageNew++; _pageMs += performance.now() - pt0; pageRefused++; return null; }   // unreadable or blank: its own exact-map pool draws it as-is
    /* A COAT NOBODY WEARS GIVES ITS PLACE TO THE NEXT. It kept it until there were as many pages as there may be: every town he had been
       in lay on the card in pages of 42 coats, eighteen megabytes, and none of them on anybody (Frontier, 24 Dec 2026). */
    s = takeCell(C) || reuseSlot(C, true) || reuseSlot(C, false, IDLE_COAT);
    // grow before opening a new page: every page is a pool per shape
    for (let i = 0; !s && i < C.pages.length; i++) if (growPage(C.pages[i])) s = takeCell(C);
    if (!s && C.pages.length < (C.near ? 1 : PAGES_PER_CLASS) && newPage(C)) s = takeCell(C);
    if (!s) s = reuseSlot(C, false);
    if (!s && C.near) { t._cbzNearAt = undefined; return slotFor(t); }      // (no room beside you: the street's size)
    if (!s) { _pageNew++; _pageMs += performance.now() - pt0; return null; }
    s.tex = t; s.moved = false; s.last = stamp;
    s.uv = slotUv(s);
    slotOf.set(t.uuid, s);
    if (!t._cbzPageHooked) { t._cbzPageHooked = true; t.addEventListener("dispose", onSourceDispose); }
    const ok = paintSlot(s, px);
    _pageNew++; _pageMs += performance.now() - pt0;
    // a GPU copy that could not be made and pixels that could not be read:
    // the slot goes back and the source draws as-is (its exact-map pool)
    if (!ok && gpu) { freeSlotOf(t); pageRefused++; return null; }
    return s;
  }

  // the map's uv lands in the slot: after uv_vertex (which already applied
  // the page's identity mapTransform), scale+offset by this instance's pinUv.
  // r187 samples `map` through vMapUv, not vUv (r128 used vUv for both): the
  // r187 port left this writing vUv only, so every paged body sampled the
  // WHOLE page, a row of other outfits squeezed onto each box (the striped
  // suits; a trouser box landing on the page's empty rows drew nothing).
  function pagePatch(shader) {
    shader.vertexShader = "attribute vec4 pinUv;\n" + shader.vertexShader.replace(
      "#include <uv_vertex>",
      "#include <uv_vertex>\n#ifdef USE_MAP\n\tvMapUv = vMapUv * pinUv.zw + pinUv.xy;\n#endif\n#ifdef USE_UV\n\tvUv = vUv * pinUv.zw + pinUv.xy;\n#endif");
  }
  const pageKey = function () { return "pedinst-page"; };
  // the wrapper a paged pool draws: the (shared) base geometry's own buffers,
  // plus this pool's own per-instance slot attribute
  function pagedGeo(base) {
    const g = new THREE.BufferGeometry();
    for (const name in base.attributes) g.setAttribute(name, base.attributes[name]);
    if (base.index) g.setIndex(base.index);
    g.name = (base.name || "pedinst") + "~paged";
    g._shared = true;
    return g;
  }

  let poolRoot = null;
  const pools = new Map();          // key -> pool
  const rigs = new Map();           // rig root Group -> rig record
  let stamp = 0;                    // frame counter used as a liveness mark
  let hiddenMeshes = 0;             // source meshes currently on the hide layer
  let fallbackMeshes = 0;           // meshes we looked at but left real
  let armed = false;                // true once anything has been hidden

  // ---- pooling policy ---------------------------------------------------

  /* A WOUND IS A SHARED PIECE TOO (systems/wounds.js). A hole, its torn cloth and
     the wet ring round it are three see-through scraps out of a dozen shapes and
     a handful of materials, laid on in an order of their own (renderOrder); each
     drew itself, so thirty people killed at once were a hundred draw calls. A set
     of them is drawn in that same order, with that same material. The ones bent
     round a limb are one of a kind, and draw themselves as before. */
  function isWound(o) {
    const m = o.material;
    return !!o._baseGeo && o.geometry === o._baseGeo && m.depthWrite === false && m.vertexColors === true && !m.map;
  }

  /* A part is poolable only if it is an ordinary opaque single-material
     mesh. Everything rejected here keeps drawing exactly as it does today
     (that is the point of a fallback: the worst case is the status quo). */
  function poolable(o) {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return false;
    // an attachment that asks to draw itself (entities/jewelry_kit.js: a chain
    // draped per body shape would take a pool per shape and push whole bodies
    // out of instancing when the table fills)
    if (o.userData && o.userData.pedInstSkip) return false;
    const g = o.geometry, m = o.material;
    if (!g || !m || Array.isArray(m)) return false;
    if (m.visible === false || (m.transparent === true && !isWound(o))) return false;
    if (g.morphAttributes && g.morphAttributes.position) return false;
    // A geometry carrying its OWN vertex colours poolS only when its material
    // already draws them (vertexColors:true): r128's color_vertex multiplies
    // the attribute by instanceColor, and the pool's instance colour is the
    // material colour — so a white-material vertex-coloured mesh (the police
    // duty kit, entities/dutykit.js: one merged belt/holster/radio/badge per
    // officer) draws byte-identical, and every officer of one body shape and
    // kit shares a single draw. A colour attribute on a material that IGNORES
    // it would be applied by the pool and not by the source: leave it real.
    if (g.attributes && g.attributes.color && m.vertexColors !== true) return false;
    /* NOTE for the next reader: `g.groups.length > 1` is NOT a rejection.
       r128 BoxGeometry emits SIX groups (one per face) and every body box in
       this game is one, so testing it here rejected the entire population —
       that was the first cut's headline bug. Groups are only consulted by the
       renderer when `material` is an array, which is rejected two lines up. */
    return true;
  }

  /* Is this geometry a TRUE axis-aligned box that the shared unit cube can
     stand in for, and if so what is the local matrix that reshapes the cube
     into it? Returns a cached Matrix4, or null for "pool this one on its own
     geometry". Cached on the GEOMETRY (not the mesh): boxGeom hands the same
     instance to every rig with the same dimensions, so ~40 distinct body
     sizes cost ~40 Matrix4s instead of one per part.

     The proof is deliberately paranoid, because a false positive silently
     paints the wrong thing on a person:
       • declared BoxGeometry with 1x1x1 segments and 24 verts;
       • EVERY vertex component sits exactly on a bounding-box face (this is
         what rejects character.js's tapered hair side panels, which are built
         as BoxGeometry and then have their positions rewritten);
       • EVERY uv component is exactly 0 or 1 (this is what rejects
         city/clothes.js clothGeom, a BoxGeometry whose UVs are remapped into
         a garment-atlas sub-rect at clothes.js:2078);
       • non-degenerate on all three axes.
     The bounding box — never `geometry.parameters` — supplies both the size
     AND the centre, so a geometry that was `.translate()`d for a pivot maps
     correctly. */
  const EPS = 1e-6;
  function boxLocal(g) {
    // A LOFTED LIMB (entities/character.js LIMBS) is the same trick with a
    // different unit shape: its geometry is a canonical loft baked through one
    // affine L, and it says so. The canonical is drawn, L rides the instance.
    if (g._cbzUnit && g._cbzUnit.L && g._cbzUnit.geo) return g._cbzUnit.L;
    if (g._cbzPinL !== undefined) return g._cbzPinL;
    let L = null;
    const par = g.parameters, at = g.attributes;
    const pos = at && at.position, uv = at && at.uv;
    if (g.type === "BoxGeometry" && par && unitBox() &&
        par.widthSegments === 1 && par.heightSegments === 1 && par.depthSegments === 1 &&
        pos && pos.count === 24 && uv && uv.count === 24) {
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox;
      const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
      if (sx > EPS && sy > EPS && sz > EPS) {
        let ok = true;
        for (let i = 0; i < 24; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          if ((Math.abs(x - bb.min.x) > EPS && Math.abs(x - bb.max.x) > EPS) ||
              (Math.abs(y - bb.min.y) > EPS && Math.abs(y - bb.max.y) > EPS) ||
              (Math.abs(z - bb.min.z) > EPS && Math.abs(z - bb.max.z) > EPS)) { ok = false; break; }
          const u = uv.getX(i), v = uv.getY(i);
          if ((Math.abs(u) > EPS && Math.abs(u - 1) > EPS) ||
              (Math.abs(v) > EPS && Math.abs(v - 1) > EPS)) { ok = false; break; }
        }
        if (ok) {
          L = new THREE.Matrix4().makeScale(sx, sy, sz);
          L.setPosition((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2);
        }
      }
    }
    g._cbzPinL = L;
    return L;
  }

  /* The pool identity. Colour is DELIBERATELY absent — it rides as
     per-instance instanceColor, which is the whole reason one pool can
     serve a street of differently-dressed people. Everything else that
     changes how the surface rasterises has to be in here or two unlike
     parts would render as one. Computed only on (re)bind, never per frame.

     For a unit-mappable box the geometry drops out of the key entirely (the
     "B" bucket): shape is carried by the instance matrix, so a toddler's arm
     and a soldier's chest share one pool if they share a material class.
     Everything else keeps the exact-geometry bucket ("G" + uuid). */
  const MICRO_PART_RE = /eye|pupil|iris|brow|lash|tooth|teeth|lip|tongue|button|lace|buckle|ring|earring|badge|tag|lens|watch|nail|stud|pin|zip/i;
  function keyOf(o, L, ps) {
    const g = o.geometry, m = o.material;
    if (m.transparent === true) return "W" + g.uuid + "|" + m.uuid + "|" + o.renderOrder;      // (its blending and its offset are the material's own)
    const wantCast = !!o.castShadow && !MICRO_PART_RE.test(o.name || "");
    return (L ? (g._cbzUnit ? "U" + g._cbzUnit.geo.uuid : "B") : "G" + g.uuid) + "|" + m.type +
      "|" + (ps ? "P" + ps.page.id : m.map ? m.map.uuid : "-") +
      "|" + (m.emissive ? m.emissive.getHex() : 0) +
      "|" + Math.round((m.emissiveIntensity != null ? m.emissiveIntensity : 1) * 10) +
      "|" + (m.roughness != null ? Math.round(m.roughness * 20) : -1) +
      "|" + (m.metalness != null ? Math.round(m.metalness * 20) : -1) +
      "|" + (m.alphaTest || 0) + "|" + (m.side | 0) + "|" + (m.opacity != null ? m.opacity : 1) +
      "|" + (m.flatShading ? 1 : 0) + (m._cbzLook ? "L" : "") + "|" + (m.fog === false ? 0 : 1) +
      "|" + (m.depthWrite === false ? 0 : 1) +
      "|" + (wantCast ? 1 : 0) + (o.receiveShadow ? 1 : 0) +
      "|" + (o.renderOrder || 0);
  }

  // ---- pools ------------------------------------------------------------

  function root() {
    if (poolRoot || !CBZ.scene) return poolRoot;
    poolRoot = new THREE.Group();
    poolRoot.name = "city-ped-instances";
    // Identity, frozen: instance matrices are then WORLD matrices verbatim
    // (modelMatrix = instancedMesh.matrixWorld * instanceMatrix).
    poolRoot.matrixAutoUpdate = false;
    CBZ.scene.add(poolRoot);
    return poolRoot;
  }

  // the material a set draws with: the part's own, white, tinted per instance
  function setMaterial(src) {
    const mat = src.clone();
    if (mat.color) mat.color.setRGB(1, 1, 1);
    mat.vertexColors = true;
    mat._shared = false;              // ours alone; never handed to the caches
    return mat;
  }
  /* WHAT A PART WILL LOOK LIKE TO THE DRIVER IN A SET, for whoever declares it
     ahead of its first use (core/fxwarm.js warmSets): drawn in a set it is
     another shader than drawn alone, and the first thirty people wounded in
     one frame waited a fifth of a second for theirs. Made of what makePool
     makes a set of, so the two are the same program. */
  CBZ.pedInstanceStandIn = function (o) {
    const L = boxLocal(o.geometry), mat = setMaterial(o.material);
    let geo = tintGeo(L ? (o.geometry._cbzUnit ? o.geometry._cbzUnit.geo : unitBox()) : o.geometry);
    if (pageable(o.material)) { mat.onBeforeCompile = pagePatch; mat.customProgramCacheKey = pageKey; geo = pagedGeo(geo); }      // (a garment's or an eye's: out of a page)
    const im = new THREE.InstancedMesh(geo, mat, 1);
    im.setColorAt(0, WHITE);
    im.castShadow = false; im.receiveShadow = !!o.receiveShadow; im.renderOrder = o.renderOrder || 0; im.frustumCulled = false;
    im.name = "pedinst-stand-in";
    return im;
  };
  function makePool(o, key, L, ps) {
    if (pools.size >= MAX_POOLS) return null;
    const src = o.material;
    /* The pool material is a CLONE with colour forced white and
       vertexColors on. Two reasons, both r128-specific:
       - the shared cmat/mat cache entries must never be mutated (batch.js
         and gfx.js both key behaviour off `_shared`), and
       - in r128 the fragment multiply by vColor is gated on USE_COLOR,
         which comes from material.vertexColors. Without it instanceColor
         is uploaded and ignored.
       vertexColors alone is HALF the contract: USE_COLOR also makes the
       vertex shader multiply by the `color` attribute, so the pool geometry
       must carry a white one or every instance renders black. That is what
       tintGeo() above supplies, and it is the same fix city/crowd.js's
       tintUnit carries for the same reason. */
    const mat = setMaterial(src);
    // A box pool draws the SHARED unit cube; every other pool draws the
    // exact geometry its members carry. Both go through tintGeo so the
    // instance tint has a white attribute to multiply (see above).
    let geo = tintGeo(L ? (o.geometry._cbzUnit ? o.geometry._cbzUnit.geo : unitBox()) : o.geometry);
    if (ps) {
      // a PAGED pool (TEXTURE PAGES above): the page is the map, each
      // instance's slot rides pinUv, and the geometry is this pool's own
      // wrapper so the per-instance attribute is not shared with other pools
      mat.map = ps.page.tex;
      mat.onBeforeCompile = pagePatch;
      mat.customProgramCacheKey = pageKey;
      geo = pagedGeo(geo);
    }
    const wantCast = !!o.castShadow && !MICRO_PART_RE.test(o.name || "");
    const p = {
      key: key, geo: geo, mat: mat, paged: !!ps, page: ps ? ps.page : null, uv: null, uDirty: false,
      box: !!L && !o.geometry._cbzUnit, unit: !!(L && o.geometry._cbzUnit),
      ownGeo: !L && geo !== o.geometry,      // a wrapper of this look's own (killPool frees it)
      cast: wantCast, recv: !!o.receiveShadow, order: o.renderOrder || 0,
      mesh: null, cap: 0, next: 0, free: [],
      recs: [], mDirty: false, cDirty: false, live: 0, unparked: 0, idleAt: -1,
    };
    pools.set(key, p);
    return p;
  }

  /* Grow by doubling. r128 InstancedMesh capacity is fixed at construction,
     so growth means a new mesh + a straight typed-array copy of both
     buffers. Slot indices are preserved, so no record has to be touched. */
  function ensureCap(p, need) {
    if (p.mesh && need < p.cap) return true;
    let cap = p.cap || START_CAP;
    while (cap <= need) cap *= 2;
    if (cap > MAX_CAP) return false;
    // Claim the parent BEFORE disposing anything: a half-grown pool with its
    // old mesh already destroyed would draw nothing at all.
    const r = root(); if (!r) return false;
    if (p.paged) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      if (p.uv) a.array.set(p.uv.array);
      p.geo.setAttribute("pinUv", a);
      p.uv = a; p.uDirty = true;
    }
    const im = new THREE.InstancedMesh(p.geo, p.mat, cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = p.cast; im.receiveShadow = p.recv;
    im.renderOrder = p.order;
    im.frustumCulled = false;         // the pool spans the whole street
    im.matrixAutoUpdate = false;      // root is identity; nothing to compose
    im.name = "pedinst:" + p.key.slice(0, 8);
    // Allocate instanceColor NOW (setColorAt sizes it off this.count) and
    // seed it WHITE — see the crowd.js black/white-pop note in the header.
    im.setColorAt(0, WHITE);
    im.instanceColor.array.fill(1);
    if (im.instanceColor.setUsage) im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    // Every slot starts PARKED, so a slot that is allocated but not written
    // this frame can never flash an identity-matrix body at the origin.
    for (let i = 0; i < cap; i++) im.setMatrixAt(i, _park);
    if (p.mesh) {
      im.instanceMatrix.array.set(p.mesh.instanceMatrix.array);
      if (p.mesh.instanceColor) im.instanceColor.array.set(p.mesh.instanceColor.array);
      if (poolRoot) poolRoot.remove(p.mesh);
      p.mesh.dispose();               // buffers only — geometry/material are shared
    }
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
    r.add(im);
    p.mesh = im; p.cap = cap;
    return true;
  }

  // ---- hiding -----------------------------------------------------------

  function hide(rec) {
    if (rec.hidden) return;
    rec.savedMask = rec.mesh.layers.mask;
    rec.mesh.layers.mask = HIDE_MASK;
    rec.hidden = true; hiddenMeshes++; armed = true;
  }
  function show(rec) {
    if (!rec.hidden) return;
    // Only restore if nobody else has since rewritten the mask — a foreign
    // write is authoritative over ours.
    if (rec.mesh.layers.mask === HIDE_MASK) rec.mesh.layers.mask = rec.savedMask || 1;
    rec.hidden = false; hiddenMeshes--;
    if (rec.rig && rec.rig.group) rec.rig.group._cbzInstancedAll = false;
  }

  /* Object3D.copy() carries layers.mask across, so a CLONE of a hidden rig
     part is born invisible. systems/gore.js:1093 clones a severed limb for
     the flying gib — it calls this so the gib renders. Public + guarded so
     any future cloner can do the same in one line. */
  // entities/people.js: give a rig back whole (every part on its own layer
  // again, its instances freed) before a real body takes it over
  CBZ.pedInstanceForget = function (g) { const r = g && rigs.get(g); if (r) dropRig(r); };
  CBZ.pedInstanceReveal = function (obj) {
    if (!obj || !obj.traverse) return obj;
    obj._cbzInstancedAll = false;
    obj.traverse(function (o) { if (o.layers && o.layers.mask === HIDE_MASK && !o._wset) o.layers.mask = 1; });      // (a wound that a set of its own draws stays off: systems/wounds.js)
    return obj;
  };

  /* ---- ANSWERING FOR OURSELVES ----------------------------------------
     CBZ.pedInstanceDraws(mesh) -> true | false | null

     WHY THIS HAD TO BE EXPORTED. This file introduced a way for a body part
     to stop drawing that NOTHING else in the engine can observe. Every other
     "is this part missing" test in the repo — and city/clothes.js's
     clothMeshRenders() is THE one, shared by cityClothesBare(), the
     CITY_OUTFIT_GUARANTEE repair sweep and outfitIntegrityAudit() — reads
     `visible`, `parent`, geometry and material. A pooled part passes all four
     while rendering nothing, because what stopped it was `layers`. Measured on
     seed 90210: 334 garment meshes on the hide layer, clothMeshRenders() calls
     334 of them healthy, and the audit prints bare 0. So the guarantee that
     exists precisely to stop a body rendering with a hole in it is structurally
     blind to the newest thing that can put one there, and would stay blind
     however many times somebody ran it (CLAUDE.md: "an audit nobody has
     executed is not a measurement" — this is its sibling, an audit that cannot
     measure).

     THE ANSWER IS DELIBERATELY THREE-VALUED:
       null  — not ours. The mesh is not on our layer, so the caller's own
               test is the whole truth (and is byte-identical to today).
       true  — ours AND being carried: either a live instance holds this
               frame's pose, or we PARKED THE WHOLE RIG on purpose because
               nobody is drawing that body. A deliberate park is not a hole;
               reporting it as one would have the repair sweep rebuild bodies
               that are off-screen, every sweep, forever.
       false — ours, the rig is being drawn, and this part has no live
               instance behind it. That is a hole in a person, and it is the
               only state this function exists to name.

     CBZ.pedInstanceRelease(mesh) hands a part BACK: it drops our record,
     frees the slot and restores the layer mask, so the mesh draws itself
     again. A repair must use this rather than pedInstanceReveal — clearing
     the mask alone would leave `rec.hidden` true, and part()'s
     `if (!rec.hidden) hide(rec)` would then never re-hide it, so the body
     would draw twice for the rest of its life. */
  CBZ.pedInstanceDraws = function (mesh) {
    if (!mesh || !mesh.layers || mesh.layers.mask !== HIDE_MASK) return null;
    const rec = mesh._pinst;
    if (!rec || rec.dead) return false;             // hidden by us, nothing owns it
    if (rec.rig && rec.rig.parked) return true;     // whole body parked on purpose
    if (rec.parked || rec.slot < 0) return false;
    const p = rec.pool;
    if (!p || !p.mesh || rec.slot >= p.mesh.count) return false;
    return true;
  };
  CBZ.pedInstanceRelease = function (mesh) {
    const rec = mesh && mesh._pinst;
    if (rec && !rec.dead) release(rec);
    else if (mesh && mesh.layers && mesh.layers.mask === HIDE_MASK) mesh.layers.mask = 1;
    return mesh;
  };

  // ---- slot binding -----------------------------------------------------

  /* THE SET A SHAPE AND A MATERIAL BELONG TO, remembered. The key is a hundred
     letters put together from both, and thirty people wounded in one frame ask
     for a few dozen of them five hundred times. (Not a garment out of a texture
     page: its page is the key.) */
  const known = new WeakMap();
  // (whatever the key is made of, and the version three.js counts up when a
  // material is changed in a way its shader must know about)
  const SAME = ["version", "opacity", "emissiveIntensity", "roughness", "metalness", "alphaTest", "side", "flatShading", "_cbzLook", "fog", "depthWrite", "transparent"];
  function setOf(o) {
    const M = known.get(o.geometry), m = o.material, e = M && M.get(m), em = m.emissive;
    const wantCast = !!o.castShadow && !MICRO_PART_RE.test(o.name || "");
    if (!e || e.cast !== wantCast || e.recv !== o.receiveShadow || e.order !== o.renderOrder || e.unit !== o.geometry._cbzUnit ||
        (em && (em.r !== e.er || em.g !== e.eg || em.b !== e.eb)) || pools.get(e.pool.key) !== e.pool) return null;
    for (let i = 0; i < SAME.length; i++) if (e.same[i] !== m[SAME[i]]) return null;
    return e.pool;
  }
  function know(o, pool) {
    let M = known.get(o.geometry); if (!M) known.set(o.geometry, M = new WeakMap());
    const m = o.material, em = m.emissive;
    const wantCast = !!o.castShadow && !MICRO_PART_RE.test(o.name || "");
    M.set(m, { pool: pool, cast: wantCast, recv: o.receiveShadow, order: o.renderOrder, unit: o.geometry._cbzUnit,
      same: SAME.map(function (k) { return m[k]; }), er: em ? em.r : 0, eg: em ? em.g : 0, eb: em ? em.b : 0 });
  }
  function bind(rig, o) {
    const L = boxLocal(o.geometry);
    const ps = pageable(o.material) ? slotFor(o.material.map) : null;
    if (ps === DEFER) return null;          // paged on a later frame (slotFor); the body draws itself meanwhile
    let p = o.material.map ? null : setOf(o);
    const key = p ? p.key : keyOf(o, L, ps);
    if (!p) { p = pools.get(key); if (p && !o.material.map) know(o, p); }
    if (!p) {
      p = makePool(o, key, L, ps);
      // Pool table full. Don't rebuild this mesh's key string every frame
      // for the rest of its life — try again in a few seconds, in case a
      // pool frees up (a whole archetype despawning, a wardrobe change).
      if (!p) { o._pinstSkip = stamp + 180; return null; }
    }
    const m = o.material;
    const rec = {
      mesh: o, pool: p, rig: rig, slot: -1, hidden: false, savedMask: 1,
      parked: true, dead: false, stamp: stamp,
      geo: o.geometry, mat: m, map: m.map || null, cast: !!o.castShadow, L: L, Ld: diagOf(L),       // (Ld: putInstance)
      cr: -1, cg: -1, cb: -1,                                  // last uploaded tint
      er: m.emissive ? m.emissive.r : 0, eg: m.emissive ? m.emissive.g : 0,
      eb: m.emissive ? m.emissive.b : 0,
      ei: m.emissiveIntensity != null ? m.emissiveIntensity : 1,
      pi: p.recs.length, ri: rig.recs.length,
      ps: ps,                                                  // texture page slot (paged pools only)
    };
    if (ps) { ps.refs++; ps.last = stamp; }
    o._pinst = rec;
    p.recs.push(rec);
    rig.recs.push(rec);
    if (acquire(rec) && p.ask === undefined) p.ask = CBZ.programTicket ? CBZ.programTicket(p.mesh) : null;       // (NOBODY IN PIECES, at placeRig)
    return rec;
  }

  function acquire(rec) {
    const p = rec.pool;
    if (rec.slot >= 0) return true;
    const reused = p.free.length > 0;
    const slot = reused ? p.free.pop() : p.next;
    // Past MAX_CAP the pool refuses to grow: the mesh simply keeps drawing
    // itself, which is the pre-instancing behaviour and therefore safe.
    if (!ensureCap(p, slot)) { if (reused) p.free.push(slot); return false; }
    if (!reused) p.next++;
    rec.slot = slot;
    if (p.paged && rec.ps) { p.uv.array.set(rec.ps.uv, slot * 4); p.uDirty = true; }
    rec.cr = rec.cg = rec.cb = -1;    // force a colour upload on first write
    // NOT hidden here. A slot still holds its parked matrix until part()
    // writes this frame's pose into it, and a body that is hidden one frame
    // before its instance exists is a one-frame hole in a person. hide() is
    // called from part(), immediately after the matrix lands.
    return true;
  }

  function park(rec) {
    if (rec.parked) return;
    rec.parked = true; rec.rig.qAt = -1;                 // (whatever a quick walk knew about him is off: walk him)
    const p = rec.pool;
    if (p && p.unparked > 0) p.unparked--;
    if (rec.slot >= 0 && p.mesh) {
      const a = p.mesh.instanceMatrix.array, k = rec.slot << 4;
      a[k] = a[k + 1] = a[k + 2] = a[k + 3] = a[k + 4] = a[k + 5] = a[k + 6] = a[k + 7] =
      a[k + 8] = a[k + 9] = a[k + 10] = a[k + 11] = a[k + 12] = a[k + 13] = a[k + 14] = 0;
      a[k + 15] = 1;
      p.mDirty = true;
    }
  }

  // Swap-pop out of BOTH indexes (its pool and its rig) so neither list can
  // grow without bound as parts re-key across a long session.
  function release(rec) {
    if (rec.dead) return;
    const p = rec.pool, r = rec.rig;
    park(rec); r.qAt = -1;
    show(rec);
    if (rec.slot >= 0) { p.free.push(rec.slot); rec.slot = -1; }
    let last = p.recs.pop();
    if (last && last !== rec) { last.pi = rec.pi; p.recs[rec.pi] = last; }
    last = r.recs.pop();
    if (last && last !== rec) { last.ri = rec.ri; r.recs[rec.ri] = last; }
    if (rec.mesh._pinst === rec) rec.mesh._pinst = null;
    if (rec.ps) { rec.ps.refs--; rec.ps.last = stamp; }
    rec.dead = true;
  }

  // ---- the per-frame pass -----------------------------------------------

  const _stack = [];

  /* Walk one rig, composing world matrices ourselves, parents before
     children (pop-order DFS guarantees it). An invisible subtree is skipped
     whole: that is how gore.js's severed limb and peds.js's blown-off limb
     stop drawing — their `visible` flag is untouched by this file, so the
     instanced copy disappears for exactly the same reason the real mesh
     used to. */
  const _parts = [];                // this rig's visible meshes, filled by walk()
  const _allStack = [];
  function syncInstancedAll(r) {
    const g = r && r.group;
    if (!g) return false;
    if (r.selfDrawn || r.parked || r.loose.length > 0 || ((g.isMesh || g.isLine || g.isPoints || g.isSprite || g.isLight || g.isLOD) && (g.layers.mask & ~HIDE_MASK) !== 0)) {
      g._cbzInstancedAll = false;
      r._allQAt = r.qAt;
      return false;
    }
    const st = _allStack; st.length = 0;
    const c0 = g.children;
    for (let i = 0; i < c0.length; i++) st.push(c0[i]);
    let ok = true;
    while (st.length) {
      const o = st.pop();
      if (o.visible === false) continue;
      if ((o.isMesh || o.isLine || o.isPoints || o.isSprite || o.isLight || o.isLOD) && (o.layers.mask & ~HIDE_MASK) !== 0) {
        ok = false; break;
      }
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) st.push(ch[i]);
    }
    g._cbzInstancedAll = ok;
    r._allQAt = r.qAt;
    return ok;
  }
  function walk(rig, g) {
    const st = _stack;
    st.length = 0;
    _parts.length = 0;
    let hasOtherLayer0 = false;
    const c0 = g.children;
    for (let i = 0; i < c0.length; i++) st.push(c0[i]);
    while (st.length) {
      const o = st.pop();
      if (o.visible === false) continue;
      if (o._wset) {                                        // (a wound is drawn by the wounds' own sets: systems/wounds.js)
        if (o.children.length > 0 || ((o.isMesh || o.isLine || o.isPoints || o.isSprite || o.isLight || o.isLOD) && (o.layers.mask & ~HIDE_MASK) !== 0)) hasOtherLayer0 = true;
        continue;
      }
      if (o.matrixAutoUpdate) o.updateMatrix();
      // Compose from the PARENT'S freshly-written matrixWorld, never from
      // this node's own (which may be a frame stale, or never written at
      // all if something skips updateMatrixWorld for non-rendering trees).
      o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      o.matrixWorldNeedsUpdate = false;
      // (on a light body the hole in a bent wound, and the tear round it, are a
      // pixel inside its red ring, two draw calls apiece)
      if (o._wrapGeo && o.renderOrder > 0.1) {
        if (rig.light) { if (o.layers.mask === 1) o.layers.mask = HIDE_MASK; continue; }
        if (o.layers.mask === HIDE_MASK) o.layers.mask = 1;
      }
      if (o.isMesh) _parts.push(o);
      else if ((o.isLine || o.isPoints || o.isSprite || o.isLight || o.isLOD) && (o.layers.mask & ~HIDE_MASK) !== 0) hasOtherLayer0 = true;
      if (rig.q) rig.q.push(o);
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) st.push(ch[i]);
    }
    placeRig(rig, hasOtherLayer0);
    if (rig.q) {
      // (his parts came off the stack in the order the nodes did)
      let k = 0; const N = rig.q, Q = rig.qr;
      Q.length = N.length;
      for (let i = 0; i < N.length; i++) Q[i] = N[i].isMesh ? _parts[k++] : undefined;
      rig.qAt = rig.selfDrawn ? -1 : stamp;
    }
    rig._allQAt = rig.qAt;
  }
  /* A MAN WALKING ALONG IS THE SAME MAN: seventeen joints of a body move, and
     its other thirty nodes hang off them as they did a moment ago, in the same
     clothes. Between full walks (every sixteenth frame, or at once when anything
     of his is swapped: _tierN) only the joints are worked out again and the
     world matrices run down the list the last walk left. The disaster crowd
     only: whatever else may appear on a body between two
     frames (a gun, a wound, a missing arm) is somebody else's. */
  const QUICK = 16, QUICK_DEAD = 6;                           // (a body may be given a wound or a mark: he is looked over twice as often)
  function jointsOf(ch) {
    const P = ch.parts, L = ch.low || {}, S = new Set([ch.model, ch.body, ch.neck, ch._pelv]);
    for (const k of ["la", "ra", "ll", "rl"]) { S.add(P[k]); S.add(L[k]); if (P[k] && P[k].userData.foot) S.add(P[k].userData.foot); }
    return S;
  }
  /* WHAT MOVES AND WHAT RIDES. Of a person's fifty nodes seventeen are joints;
     the rest sit on one of them as they were put. So the last full walk notes,
     for every part drawn in a set, the joint it rides and where on it its
     instance sits (the set's own stretch included), and a quick walk works the
     joints out and writes each part from its joint, once. Whatever draws itself
     (hair that bends, a head) still gets its own matrix.
     THE PARTS' OWN matrixWorld ARE AS OLD AS THE LAST FULL WALK then: whoever is
     about to read them asks CBZ.pedInstanceFresh(group) first (systems/
     trauma.js, before anybody is wounded). */
  const _rel = new THREE.Matrix4(), _down = [], _spare = [];
  const _riderAt = new Map();
  let _riderMoves = new Uint8Array(128);
  function riders(rig, ch) {
    const N = rig.q, Q = rig.qr, J = rig.joints || (rig.joints = jointsOf(ch)), face = ch.faceRest && ch.faceRest.near && !ch.faceRest.mid;
    const n = N.length, grip = (ch._carry || ch._carryHome) && CBZ.carry && CBZ.carry.joints ? CBZ.carry.joints(ch) : null;      // (the wrists of whoever holds something, and the thing)
    _riderAt.clear();
    if (_riderMoves.length < n) _riderMoves = new Uint8Array(Math.max(n, _riderMoves.length * 2));
    const at = _riderAt, moves = _riderMoves;
    for (let i = 0; i < n; i++) { at.set(N[i], i); moves[i] = J.has(N[i]) || face || (N[i].isMesh && !Q[i]) || (grip && grip.has(N[i])) ? 1 : 0; }
    // (a plain group with a joint hanging in it is on the way to that joint)
    for (let i = n - 1; i >= 0; i--) if (moves[i]) { const p = at.get(N[i].parent); if (p !== undefined) moves[p] = 1; }
    const M = rig.mv || (rig.mv = []), P = rig.rd || (rig.rd = []), B = rig.rb || (rig.rb = []);
    M.length = P.length = B.length = 0;
    if (!rig.rel || rig.rel.length < n * 12) rig.rel = new Float32Array(n * 12 + 48);
    const A = rig.rel;
    // from a part down to its joint: the local matrices between them (the walk's
    // order has every parent before its children)
    _down.length = n;
    for (let i = 0, k = 0, sp = 0; i < n; i++) {
      const o = N[i], rec = Q[i];
      if (moves[i]) { M.push(o); _down[i] = null; if (!rec) continue; }
      else {
        const p = at.get(o.parent), up = p === undefined ? null : _down[p];
        _down[i] = up ? (_spare[sp] || (_spare[sp] = new THREE.Matrix4())).multiplyMatrices(up, o.matrix) : o.matrix;
        if (up) sp++;
        if (!rec) continue;
      }
      let b = o; if (!moves[i]) { b = o.parent; for (let q; b && b !== rig.group && ((q = at.get(b)) === undefined || !moves[q]);) b = b.parent; if (!b) return false; }
      if (moves[i]) { if (rec.L) _rel.copy(rec.L); else _rel.identity(); }
      else if (rec.L) _rel.multiplyMatrices(_down[i], rec.L); else _rel.copy(_down[i]);
      const e = _rel.elements, q = k * 12;
      A[q] = e[0]; A[q + 1] = e[1]; A[q + 2] = e[2]; A[q + 3] = e[4]; A[q + 4] = e[5]; A[q + 5] = e[6];
      A[q + 6] = e[8]; A[q + 7] = e[9]; A[q + 8] = e[10]; A[q + 9] = e[12]; A[q + 10] = e[13]; A[q + 11] = e[14];
      P.push(rec); B.push(b); k++;
    }
    seats(rig);
    return true;
  }
  // his places in the sets (closeUp moves people up into the gaps: rig.moved)
  function seats(rig) {
    const P = rig.rd, L = rig.pools || (rig.pools = []);
    if (!rig.seats || rig.seats.length < P.length) rig.seats = new Int32Array(P.length + 8);
    L.length = P.length;
    for (let i = 0; i < P.length; i++) { L[i] = P[i].pool; rig.seats[i] = P[i].slot; }
    rig.moved = false;
  }
  function quickWalk(rig, ch) {
    /* HE IS TOUCHED AS LITTLE AS CAN BE: a crowd is megabytes of nodes, and
       fetching fifty of them a man, to find each as it was, cost three times
       the sums. His joints, his numbers, his places in the sets; anything that
       changes those puts qAt back and has him walked. */
    if (rig.rideAt !== rig.qAt) { rig.rideAt = rig.qAt; rig.rides = riders(rig, ch); }
    if (!rig.rides) return false;
    const M = rig.mv, P = rig.pools, B = rig.rb, A = rig.rel;
    if (rig.moved) seats(rig);
    const S = rig.seats;
    // An attachment can leave the rig between pose samples. Fall back to
    // a full walk before writing any stale joints into the instance pools.
    for (let i = 0; i < M.length; i++) if (!M[i].parent || M[i].visible === false) return false;
    for (let i = 0; i < M.length; i++) {
      const o = M[i];
      if (o.matrixAutoUpdate) o.updateMatrix();
      o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); o.matrixWorldNeedsUpdate = false;
    }
    for (let i = 0, q = 0; i < P.length; i++, q += 12) {
      const w = B[i].matrixWorld.elements, p = P[i], a = p.mesh.instanceMatrix.array;
      const k0 = S[i] << 4;
      const w0 = w[0], w1 = w[1], w2 = w[2], w4 = w[4], w5 = w[5], w6 = w[6], w8 = w[8], w9 = w[9], w10 = w[10];
      let chg = p.mDirty;
      for (let c = 0, k = k0; c < 4; c++, k += 4) {
        const x = A[q + c * 3], y = A[q + c * 3 + 1], z = A[q + c * 3 + 2];
        let v0 = w0 * x + w4 * y + w8 * z, v1 = w1 * x + w5 * y + w9 * z, v2 = w2 * x + w6 * y + w10 * z;
        if (c === 3) { v0 += w[12]; v1 += w[13]; v2 += w[14]; }
        if (!chg && (Math.fround(v0) !== a[k] || Math.fround(v1) !== a[k + 1] || Math.fround(v2) !== a[k + 2])) chg = true;
        a[k] = v0; a[k + 1] = v1; a[k + 2] = v2;
      }
      if (chg) p.mDirty = true;
      p.live++;
    }
    rig.clean = stamp;
    return true;
  }
  CBZ.pedInstanceFresh = function (g) {
    const r = g && rigs.get(g), N = r && r.q;
    if (N) for (let i = 0; i < N.length; i++) {
      if (!N[i].parent) { r.qAt = 0; continue; }
      N[i].matrixWorld.multiplyMatrices(N[i].parent.matrixWorld, N[i].matrix);
    }
  };

  /* ---- A BODY IS DRAWN WHOLE, BY ONE MECHANISM, OR NOT BY THIS FILE ------
     Owner (2026-09-27): "some female characters (female security) have an
     INVISIBLE BODY: hands but no shirt or pants."

     This pass used to decide PART BY PART. A part whose combo had a live pool
     went to the hide layer and was drawn by the pool; a part whose combo did
     not (below MIN_SHARE, or the pool table already full) stayed a real mesh.
     So a person could be — and in a live city MOST people were — drawn by two
     unrelated mechanisms at once: head, hands and shoes (a handful of combos
     every body in the city shares, pooled on the first frames of the session)
     by InstancedMeshes under the scene root, and the garments (one combo per
     outfit atlas x body shape, hundreds of them) by the rig's own meshes.
     Measured headless (tools/human-audit.mjs's live stage, 700 posted peds,
     2026-09-27): the 160-pool table was full within the first frame, every
     head / hand / shoe was pooled and ~40-50% of all torso, sleeve and
     trouser meshes were real. A body split like that is one render-time
     disagreement away from exactly the owner's picture — anything that stops
     the rig's own subtree drawing after this pass ran (a group hidden later in
     the frame, a culled or stale mesh) leaves the pooled hands, head and
     shoes standing in the street with nothing between them. It skewed to
     women because a woman is a second set of box shapes: every painted outfit
     on her is a combo of its own, so more of her garments than a man's landed
     past the full table (the audit's 540-body crowd before this change: all
     270 women split, 239 of 270 men).

     So the rule is now per BODY: every poolable part of the rig is carried by
     a live pool slot this frame, or the rig draws itself — all of it, the
     pre-instancing renderer, which cannot split. Parts that are not poolable
     at all (a transparent prop, a multi-material gun) are attachments that
     always drew themselves and still do. */
  function claim(rig, o) {
    let rec = o._pinst;
    if (rec && !rec.dead) {
      const m = o.material, g = o.geometry;
      if (rec.geo === g && rec.mat === m && m && m.visible !== false && m.transparent !== true &&
          !o.isInstancedMesh && !o.isSkinnedMesh && (!o.userData || !o.userData.pedInstSkip)) {
        const map = m.map || null, em = m.emissive;
        if (rec.map === map && rec.cast === !!o.castShadow &&
            rec.ei === (m.emissiveIntensity != null ? m.emissiveIntensity : 1) &&
            (!em || (em.r === rec.er && em.g === rec.eg && em.b === rec.eb)) &&
            (!rec.ps || (!rec.ps.moved && rec.ps.ver === map.version))) {
          rec.stamp = stamp;
          return rec;
        }
      }
    } else if (rec && rec.dead) { o._pinst = null; rec = null; }
    if (!poolable(o)) { if (rec) release(rec); return null; }
    const m = o.material;
    if (rec) {
      // Cheap identity/emissive drift check — a garment swap (clothes.js),
      // a gfx.js Lambert->Standard tier swap, or a future emissive flash all
      // land here and simply re-key into the right pool. All comparisons are
      // reference or raw-float: no getHex(), no string, no allocation.
      const em = m.emissive;
      if (rec.geo !== o.geometry || rec.mat !== m || rec.map !== (m.map || null) ||
          rec.cast !== !!o.castShadow ||
          rec.ei !== (m.emissiveIntensity != null ? m.emissiveIntensity : 1) ||
          (em && (em.r !== rec.er || em.g !== rec.eg || em.b !== rec.eb))) {
        release(rec); rec = null;
      } else if (rec.ps && (rec.ps.moved || rec.ps.ver !== rec.map.version)) {
        // the source canvas was repainted: re-copy its slot (or re-bind if
        // the slot no longer belongs to it)
        if (rec.ps.tex === rec.map) paintSlot(rec.ps);
        else { release(rec); rec = null; }
      }
    }
    if (!rec) {
      if (o._pinstSkip > stamp) return false;
      rec = bind(rig, o);
      if (!rec) return false;
    }
    rec.stamp = stamp;
    return rec;
  }
  /* THE INSTANCE, WRITTEN IN PLACE. setMatrixAt is a Matrix4.toArray into
     the pool's Float32Array, and a box part's world * L went through a
     scratch Matrix4 first: two passes, a polymorphic store (toArray is fed
     plain arrays all over the game) and the measured largest single cost of
     this pass. Here the product lands straight in the array. A unit box's L
     is a scale plus a translation (boxLocal: rec.Ld), so world * L is each
     axis column scaled and the translation column carried through, in the
     same multiply-add order Matrix4.multiplyMatrices uses (the same floats);
     any other L (a lofted limb's) takes the full product. */
  function putInstance(a, k, w, rec, alreadyDirty) {
    const L = rec.L;
    if (!L) {
      if (alreadyDirty) {
        a[k] = w[0]; a[k + 1] = w[1]; a[k + 2] = w[2]; a[k + 3] = w[3];
        a[k + 4] = w[4]; a[k + 5] = w[5]; a[k + 6] = w[6]; a[k + 7] = w[7];
        a[k + 8] = w[8]; a[k + 9] = w[9]; a[k + 10] = w[10]; a[k + 11] = w[11];
        a[k + 12] = w[12]; a[k + 13] = w[13]; a[k + 14] = w[14]; a[k + 15] = w[15];
        return false;
      }
      let chg = false;
      for (let i = 0; i < 16; i++) {
        const v = w[i];
        if (!chg && Math.fround(v) !== a[k + i]) chg = true;
        a[k + i] = v;
      }
      return chg;
    }
    const d = rec.Ld;
    if (d) {
      const sx = d[0], sy = d[1], sz = d[2], tx = d[3], ty = d[4], tz = d[5];
      const w0 = w[0], w1 = w[1], w2 = w[2], w3 = w[3];
      const w4 = w[4], w5 = w[5], w6 = w[6], w7 = w[7];
      const w8 = w[8], w9 = w[9], w10 = w[10], w11 = w[11];
      const w12 = w[12], w13 = w[13], w14 = w[14], w15 = w[15];
      const v0 = w0 * sx, v1 = w1 * sx, v2 = w2 * sx, v3 = w3 * sx;
      const v4 = w4 * sy, v5 = w5 * sy, v6 = w6 * sy, v7 = w7 * sy;
      const v8 = w8 * sz, v9 = w9 * sz, v10 = w10 * sz, v11 = w11 * sz;
      const v12 = w0 * tx + w4 * ty + w8 * tz + w12;
      const v13 = w1 * tx + w5 * ty + w9 * tz + w13;
      const v14 = w2 * tx + w6 * ty + w10 * tz + w14;
      const v15 = w3 * tx + w7 * ty + w11 * tz + w15;
      if (alreadyDirty ||
          Math.fround(v12) !== a[k + 12] || Math.fround(v13) !== a[k + 13] || Math.fround(v14) !== a[k + 14] ||
          Math.fround(v0) !== a[k] || Math.fround(v1) !== a[k + 1] || Math.fround(v2) !== a[k + 2] ||
          Math.fround(v4) !== a[k + 4] || Math.fround(v5) !== a[k + 5] || Math.fround(v6) !== a[k + 6] ||
          Math.fround(v8) !== a[k + 8] || Math.fround(v9) !== a[k + 9] || Math.fround(v10) !== a[k + 10] ||
          Math.fround(v3) !== a[k + 3] || Math.fround(v7) !== a[k + 7] || Math.fround(v11) !== a[k + 11] || Math.fround(v15) !== a[k + 15]) {
        a[k] = v0; a[k + 1] = v1; a[k + 2] = v2; a[k + 3] = v3;
        a[k + 4] = v4; a[k + 5] = v5; a[k + 6] = v6; a[k + 7] = v7;
        a[k + 8] = v8; a[k + 9] = v9; a[k + 10] = v10; a[k + 11] = v11;
        a[k + 12] = v12; a[k + 13] = v13; a[k + 14] = v14; a[k + 15] = v15;
        return !alreadyDirty;
      }
      return false;
    }
    const e = _inst.multiplyMatrices(rec.mesh.matrixWorld, L).elements;
    if (alreadyDirty) {
      a[k] = e[0]; a[k + 1] = e[1]; a[k + 2] = e[2]; a[k + 3] = e[3];
      a[k + 4] = e[4]; a[k + 5] = e[5]; a[k + 6] = e[6]; a[k + 7] = e[7];
      a[k + 8] = e[8]; a[k + 9] = e[9]; a[k + 10] = e[10]; a[k + 11] = e[11];
      a[k + 12] = e[12]; a[k + 13] = e[13]; a[k + 14] = e[14]; a[k + 15] = e[15];
      return false;
    }
    let chg = false;
    for (let i = 0; i < 16; i++) {
      const v = e[i];
      if (!chg && Math.fround(v) !== a[k + i]) chg = true;
      a[k + i] = v;
    }
    return chg;
  }
  // L as [sx, sy, sz, tx, ty, tz] when it is exactly a scale plus a translation
  function diagOf(L) {
    if (!L) return null;
    const e = L.elements;
    if (e[1] !== 0 || e[2] !== 0 || e[3] !== 0 || e[4] !== 0 || e[6] !== 0 || e[7] !== 0 || e[8] !== 0 || e[9] !== 0 || e[11] !== 0 || e[15] !== 1) return null;
    return L._cbzDiag || (L._cbzDiag = [e[0], e[5], e[10], e[12], e[13], e[14]]);
  }
  /* NOBODY IN PIECES (owner: "faces go invisible, only eyes are visible"). The rule
     above says who draws a body. This one says WHEN. The game's own frames leave out
     whatever has a program still with the driver (core/fxwarm.js, job 4), a third of a
     second and more on a phone, and a part at a time: the first people of a session came
     as hands and eyes, and the bodies followed. So a body that nobody has seen yet is
     not shown before everything he draws with is linked, in the sets or, if those are
     late, by himself: he comes a moment later, whole. Whoever is already before you is
     never taken away; he does not change to anything unlinked instead (systems/
     facial.js: the near head waits for its program). Never longer than LATE_MS. */
  const _all = [];                    // the meshes of the body in hand
  const LATE_MS = 20000;               // (a driver that never answers)
  let nLate = 0, nLateSeen = 0, _held = 0;            // (_held: kept out of the frame in hand)
  function unlinked(rig) {
    let late = false;
    for (let i = 0; i < _parts.length; i++) {
      const rec = _parts[i], p = rec && rec.pool;
      if (!p || !p.ask) continue;
      if (!CBZ.programLinked(p.ask)) late = true; else if (p.ask.ok) p.ask = null;
    }
    return selfLate(rig.loose) || late;
  }
  // (these draw themselves: is any of them still with the driver?)
  function selfLate(list) {
    let late = false;
    if (CBZ.programTicket) for (let i = 0; i < list.length; i++) {
      const o = list[i]; let A = o._cbzAsk;
      if (!A || A.g !== o.geometry || A.m !== o.material) A = o._cbzAsk = { g: o.geometry, m: o.material, t: CBZ.programTicket(o) };
      if (!A.t) continue;
      if (!CBZ.programLinked(A.t)) late = true; else if (A.t.ok) A.t = null;
    }
    return late;
  }
  /* WHAT PEOPLE DRAW WITH, ASKED FOR WHILE THE CITY LOADS. The city queues its programs
     when it is built, and that is before anybody lives in it; a set exists from its first
     draw on. So the twenty programs of people were each asked for at the first sight of
     the first person who needed it: Nell Ferris, the first face of the game, stood there
     as a head on a neck. Four bodies between them wear every kind of thing there is
     (counted over the wardrobe, 22 Dec); each part is asked about as a
     set draws it and as it draws itself. A kind nobody thought of is still never seen in
     pieces: notYet below.
       CBZ.peopleWarmSteps()   the same a body at a time, for whoever loads in slices
       CBZ.peopleLinked()      true: the driver has them all (asks, never waits)
       CBZ.peopleWarmObjects() one bare mesh a program, to ask about them under other lights */
  // (what most people wear first: the driver may take them one after the other)
  const WARM = [["f", "vagrant", (r) => r.worn === "sack"], ["f", "resident", (r) => r.id === "sundress"], ["m", "vagrant", (r) => r.worn === "parka"], ["m", "vagrant", (r) => r.worn === "liner"]];
  let ALONE = [], ALL = [], KINDS = [];
  function* warmSteps() {
    if (!CBZ.programTicket || !CBZ.makeCharacter || CBZ.CONFIG.PED_INSTANCED === false) return 0;
    const had = new Set(), all = [], alone = [], kinds = [];
    const ask = function (o, self) {
      const t = CBZ.programTicket(o); if (!t || had.has(t)) return;
      had.add(t); all.push(t); if (self) alone.push(t);
      let k = o; if (self) { k = new THREE.Mesh(o.geometry, o.material); k.castShadow = o.castShadow; k.receiveShadow = o.receiveShadow; }      // (never his own part: it would keep all of him)
      k.matrixAutoUpdate = false; kinds.push(k);
    };
    for (const w of WARM) {
      if (all.length) yield all.length;
      try {
        let rec = null;
        for (let seed = 1; seed < 90 && CBZ.cityOutfitFor; seed++) { const r = CBZ.cityOutfitFor({ sex: w[0], build: w[0], band: "adult", age: 34, seed: seed, archetype: w[1] }); if (r && (!rec || w[2](r))) rec = r; if (r && w[2](r)) break; }
        const ch = CBZ.makeCharacter({ build: w[0], skin: 0xba8b6f, hair: 0x2a1d16, torso: 0x8a939c, collar: 0x8a939c, arms: 0x8a939c, legs: 0x2a3446, shoes: 0x2b2b2b });
        yield all.length;
        if (rec && CBZ.cityDressSteps) yield* CBZ.cityDressSteps(ch, rec.colors, rec);
        else if (rec && CBZ.cityRecolorRig) CBZ.cityRecolorRig(ch, rec.colors, rec);
        yield all.length;
        ch.group.traverse(function (o) { if (!o.isMesh || !o.geometry || Array.isArray(o.material)) return; ask(o, true); if (poolable(o)) ask(CBZ.pedInstanceStandIn(o), false); });
      } catch (e) { console.warn("[pedinstance] warm " + w[0] + " " + w[1], e); }
      ALL = all; ALONE = alone; KINDS = kinds;
    }
    return all.length;
  }
  CBZ.peopleWarmSteps = warmSteps;
  CBZ.peopleWarmObjects = function () { return KINDS; };
  CBZ.peopleWarm = function () { const it = warmSteps(); let q; while (!(q = it.next()).done) {} return q.value; };
  CBZ.peopleLinked = function () { for (let i = ALL.length - 1; i >= 0; i--) { if (!CBZ.programLinked(ALL[i], true)) return false; ALL.splice(i, 1); } return true; };
  // may a body draw itself this frame, all of it? (nobody asked: nobody knows)
  let aloneAsked = false;
  function aloneOk() {
    if (ALONE.length) aloneAsked = true;
    for (let i = ALONE.length - 1; i >= 0; i--) { if (!CBZ.programLinked(ALONE[i])) return false; if (ALONE[i].ok) ALONE.splice(i, 1); }
    return aloneAsked;
  }
  // -> true: he is not to be seen yet
  function notYet(r, late) {
    if (!late) { r.lateAt = 0; return false; }
    if (!CBZ.renderer || CBZ.renderer.cbzDeferUnlinked !== true) return false;     // (a photograph, the first frames: everything waits and is there)
    if (stamp - (r.shown || -99) < 8) { nLateSeen++; return false; }
    const t = performance.now();
    if (!r.lateAt) r.lateAt = t;
    if (t - r.lateAt > LATE_MS) return false;
    nLate++; _held++;
    return true;
  }
  const _fallbackTexs = new Set();
  let _pageHadDefers = false;
  function placeRig(rig, hasOtherLayer0) {
    let whole = true, stamped = 0, anyAsk = false;
    const parts = _parts, n = parts.length, loose = rig.loose, all = _all;
    loose.length = 0;
    all.length = n;
    for (let i = 0; i < n; i++) {
      const part = parts[i];
      all[i] = part;
      const rec = claim(rig, part);
      if (rec === null) loose.push(part);                 // draws itself, always (a head with a bending neck)
      parts[i] = rec;                                     // the mesh is rec.mesh from here on
      if (rec === false) whole = false;                   // poolable, but no pool would take it
      else if (rec) {
        if (rec.rig === rig) stamped++;
        if (rec.slot < 0) whole = false;
        else if (rec.pool && rec.pool.ask) anyAsk = true;
      }
    }
    // every record this rig holds was reached this frame: sweepRig has
    // nothing to park or reap, so it can skip the second pass over them
    if (stamped === rig.recs.length) rig.clean = stamp;
    // (NOBODY IN PIECES, above: a set of his is not linked yet. Then he draws himself, all of him, if that is)
    rig.late = whole && (anyAsk || loose.length > 0) ? unlinked(rig) : false;
    if (rig.late || !whole) { rig.late = selfLate(all); if (!rig.late) whole = false; }
    if (!whole) {
      // The whole body draws itself this frame: nothing on the hide layer,
      // no instance left holding a pose. It re-checks every frame, so the
      // moment its last combo gets a live pool the body moves over in one go.
      for (let i = 0; i < n; i++) {
        const o0 = all[i], m0 = o0 && o0.material;
        if (m0 && m0.map) _fallbackTexs.add(m0.map);
        const rec = parts[i];
        if (!rec) continue;
        park(rec); show(rec);
      }
      fallbackMeshes += n;
      rig.selfDrawn = true;
      rig.group._cbzInstancedAll = false;
      return;
    }
    rig.selfDrawn = false;
    const rg = rig.group;
    let allInst = !hasOtherLayer0 && loose.length === 0 && !((rg.isMesh || rg.isLine || rg.isPoints || rg.isSprite || rg.isLight || rg.isLOD) && (rg.layers.mask & 1) !== 0);
    for (let i = 0; i < n; i++) {
      const rec = parts[i];
      if (!rec) {
        const o0 = all[i], m0 = o0 && o0.material;
        if (m0 && m0.map) _fallbackTexs.add(m0.map);
        fallbackMeshes++;
        allInst = false;
        continue;                                         // an attachment that was never poolable
      }
      const o = rec.mesh, p = rec.pool, m = o.material;
      const pm = p.mesh, slot = rec.slot, dirty = p.mDirty;
      /* The instance matrix is world * L — L reshapes the shared unit cube
         into THIS part's box. o.matrixWorld itself is left as the TRUE part
         transform (walk() wrote it a moment ago), because gore.js decomposes
         it for the flying limb and getWorldPosition callers read it; folding L
         into it would hand them a body-sized object at a corner offset. */
      if (putInstance(pm.instanceMatrix.array, slot << 4, o.matrixWorld.elements, rec, dirty)) p.mDirty = true;
      if (rec.parked) { rec.parked = false; p.unparked++; p.mDirty = true; }
      p.live++;
      if (!rec.hidden) hide(rec);       // the instance now carries this pose
      if (allInst && (o.layers.mask & 1) !== 0) allInst = false;
      const c = m.color;
      if (c && (c.r !== rec.cr || c.g !== rec.cg || c.b !== rec.cb)) {
        rec.cr = c.r; rec.cg = c.g; rec.cb = c.b;
        const ic = pm.instanceColor;
        if (ic) {
          const ca = ic.array, ci = slot * 3;
          ca[ci] = c.r; ca[ci + 1] = c.g; ca[ci + 2] = c.b;
        } else {
          _col.setRGB(c.r, c.g, c.b);
          pm.setColorAt(slot, _col);
        }
        p.cDirty = true;
      }
    }
    rg._cbzInstancedAll = allInst;
  }

  /* An ancestor Group going invisible (mode switch, arena teardown, a
     building interior hiding its occupants) must park the bodies inside it
     — the rig's own group.visible is only half the story. Four or five
     links, once per rig, once per frame. */
  function underRoot(o, root) {
    for (let n = o; n; n = n.parent) if (n === root) return true;
    return false;
  }
  function chainVisible(o) {
    let n = o;
    while (n) { if (n.visible === false) return false; n = n.parent; }
    return true;
  }

  function rigOf(g) {
    let r = rigs.get(g);
    if (!r) { r = { group: g, recs: [], loose: [], stamp: stamp, parked: false }; rigs.set(g, r); }
    return r;
  }

  // where a pooled figure was last DRAWN (tools/smooth-page.js), or null: not from the pools, or parked
  CBZ.pedPoolAt = function (g, out) { const r = rigs.get(g); if (!r || !r.recs.length || r._lwX == null) return null; out.x = r._lwX; out.z = r._lwZ; out.yaw = r._lwR; out.on = !r.parked; return out; };
  function parkRig(r) {
    r.group._cbzInstancedAll = false;
    if (r.parked) return;
    r.parked = true; r.qAt = -1;
    for (let i = 0; i < r.recs.length; i++) park(r.recs[i]);
  }

  // release() swap-pops out of r.recs, so draining from the tail terminates.
  function emptyRig(r) {
    r.group._cbzInstancedAll = false;
    while (r.recs.length) {
      const rec = r.recs[r.recs.length - 1];
      if (rec.dead) { r.recs.pop(); continue; }
      release(rec);
    }
  }
  function dropRig(r) { emptyRig(r); rigs.delete(r.group); }

  let _lastParent = null;
  /* FAR-RIG SYNC STAGGER — the full rig walk (updateMatrix + matrixWorld
     compose + setMatrixAt per part) is this file's whole per-frame cost, and
     it was being paid for every body in the 95m band every frame. A ped 40m+
     away re-posing at 20Hz instead of 60Hz is not a visible difference, so
     far rigs only walk on their phase frame (group.id spreads the phases so
     the load is flat, not spiky). Everything that must stay same-frame DOES:
     the culled/parent/visibility park gates above run every frame, a rig
     leaving the list still drops the same frame via the sweep, and a skipped
     rig's instances simply keep last frame's pose — sweepRig leaves them
     alone instead of mis-reading the skip as "part went missing" and parking
     the body. ?cfg_PED_SYNC_STAGGER=0 reverts to every-frame walks. */
  // Only slow, calm walkers past 64 m ever skip a limb-pose frame (at most
  // every 2nd frame, SYNC_K = 2 — NEVER 1-in-8 freeze-teleporting!). Running,
  // fleeing, fighting, turning, or close (<64 m) people ALWAYS walk every frame,
  // and even skipped calm walkers translate their GPU slots smoothly by (dx,dy,dz).
  const FAR_SYNC_D2 = 64 * 64, SYNC_K = 2;
  const NEW_RIG_BUDGET_MS = CBZ.isMobileDevice ? 2.5 : 4.0;
  let _px = 0, _pz = 0, _stagger = false, _own = 0, _newBindMs = 0, _newBinds = 0, _driving = false, _occOn = false, _shPass = true;
  function shiftRig(r, dx, dy, dz) {
    const recs = r.recs;
    for (let i = 0; i < recs.length; i++) {
      const rec = recs[i];
      if (rec.parked || rec.slot < 0) continue;
      const p = rec.pool;
      if (!p || !p.mesh) continue;
      const arr = p.mesh.instanceMatrix.array, off = rec.slot << 4;
      arr[off + 12] += dx;
      arr[off + 13] += dy;
      arr[off + 14] += dz;
      p.mDirty = true;
    }
    // ..and the parts that draw themselves go with him: the render walk skips
    // this subtree (it is ours this frame), so a head left out of the shift
    // trailed its own body by a step
    const loose = r.loose;
    for (let i = 0; i < loose.length; i++) { const e = loose[i].matrixWorld.elements; e[12] += dx; e[13] += dy; e[14] += dz; }
    const e = r.group.matrixWorld.elements; e[12] += dx; e[13] += dy; e[14] += dz;
  }
  const networkPeds = [];
  function scan(list) {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a) continue;
      const g = a.group;
      if (!g || !g.isObject3D) continue;
      const r = rigOf(g);
      r.stamp = stamp;
      // A RIG WEARING A REAL BODY (entities/people.js) draws that body: it is
      // never pooled, and its subtree's matrices are left to the render walk
      // (the skinned driver rides it). people.js hands it back on detach.
      if (a.char && a.char._people) { if (r.recs.length) emptyRig(r); g._cbzInstancedAll = false; g._cbzMatrixOwnedFrame = undefined; continue; }
      // A BODY FADING IN (CBZ.rigFadeIn, below) draws itself in its fade
      // materials for those few frames; it rejoins the pools when it is done.
      if (a._pedFade) { if (r.recs.length) emptyRig(r); g._cbzInstancedAll = false; g._cbzMatrixOwnedFrame = undefined; continue; }
      if (a.culled || !g.parent || !chainVisible(g)) { parkRig(r); continue; }
      // Budget brand-new unpooled rig binding to NEW_RIG_BUDGET_MS per frame so
      // entering a dense downtown block never stalls for 285 ms binding 150 rigs
      // at once; deferred rigs draw whole via Three.js for 1-2 frames then pool.
      const isFresh = !r.recs.length;
      if (isFresh && _newBinds > 0 && _newBindMs >= NEW_RIG_BUDGET_MS) { g._cbzInstancedAll = false; if (a.char && !aloneOk() && notYet(r, true)) parkRig(r); else { r.parked = false; r.shown = stamp; } continue; }
      // A rig waiting for texture paging draws itself via Three.js; retry
      // claiming its parts 1-in-4 frames instead of re-probing 35 parts every frame.
      // (not when he has just changed his face or his hands: a part that comes with that lies where the sets left it)
      if (r.selfDrawn && !isFresh && !r.parked && !a._npcAttached && r._tierN === (a.char ? a.char._tierN | 0 : 0) && ((stamp + g.id) & 3) !== 0) { g._cbzInstancedAll = false; r.skipStamp = stamp; r.shown = stamp; continue; }
      // BEHIND-CAMERA & OCCLUDED PED FAST-PARK: a pooled rig strictly outside
      // this frame's padded view frustum or strictly behind a solid skyscraper
      // (viewscope.js 94.6) skips its 50-node walk + GPU instance draw completely.
      // The exact frame it enters view or clears the building corner, it walks
      // and unparks BEFORE renderer.render() — zero pop-in, zero gameplay loss.
      if (!isFresh && !r.selfDrawn && (!a._npcAttached || a._aircraftCabin) && !a.player && (_camFrOn || _occOn)) {
        // (in a cabin his own place is one in the hull; where he is in the world is written by whoever moves it)
        const at = a._npcAttached ? a.pos : g.position, gx = at.x, gy = (at.y || 0) + 1.0, gz = at.z;
        let skipVis = false;
        if (_camFrOn) {
          _pedSph.center.set(gx, gy, gz); _pedSph.radius = a._npcAttached ? 7 : 2.4;
          if (!_camFr.intersectsSphere(_pedSph) && !(_lensOn && _lensFr.intersectsSphere(_pedSph))) skipVis = true;
        }
        if (!skipVis && _occOn && !a._npcAttached && CBZ.isSphereOccluded(gx, gy, gz, 1.85)) skipVis = true;
        // (how many pictures in a row nobody could see him: his mover, city/peds.js, saves his limbs by it)
        if (!skipVis) a._outN = 0;
        else {
          a._outN = (a._outN | 0) + 1;
          r.unseen = stamp;
          parkRig(r);
          if (_own) g._cbzMatrixOwnedFrame = _own;
          continue;
        }
      }
      // STATIC SETTLED CORPSE FREEZE: once a dead body has finished falling and
      // settled, hold its uploaded GPU instance matrices at 0.00 ms CPU cost
      // (re-verifying once every 32 frames or if moved/disturbed). Allows 100+
      // persistent corpses in a shootout room with zero per-frame CPU overhead.
      // (or as soon as whoever laid him down says he is at rest: bodyfall.js, city/ragdoll.js)
      const atRest = a.dead && !a._ragActive && ((a.deadT || 0) > 4.5 || (a._bf && a._bf.on && a._bf.asleep) || a._ragSlot != null);
      if (atRest && !a._beingCarried && !a._dragged &&
          !r.parked && !isFresh && !r.selfDrawn && !a._npcAttached) {
        const gx = g.position.x, gy = g.position.y, gz = g.position.z, gry = g.rotation.y;
        if (r._czX === gx && r._czY === gy && r._czZ === gz && r._czR === gry && r._tierN === (a.char ? a.char._tierN | 0 : 0) && ((stamp + g.id) & 31) !== 0) {
          if (g._cbzInstancedAll === true && (r._allQAt !== r.qAt || r._allArmed !== !!a.armed)) { syncInstancedAll(r); r._allArmed = !!a.armed; }
          r.skipStamp = r.shown = stamp;
          if (_own) g._cbzMatrixOwnedFrame = _own;
          continue;
        }
        r._czX = gx; r._czY = gy; r._czZ = gz; r._czR = gry;
      }
      /* A BODY RIDING SOMETHING NEVER HOLDS A POSE. Running, fleeing, fighting,
         ragdolling, or turning bodies also walk every single frame so distant
         runners NEVER freeze-teleport. Calm distant walkers (>64 m) skip at most
         every other limb-pose frame while translating their GPU slots smoothly. */
      /* POSE HELD (entities/survivorbot.js poseStride): his mover says no
         joint was written this frame, only his place. A move is a shift of the
         slots he has; a turn is not, so a turning body is walked. */
      const tierN = a.char ? a.char._tierN | 0 : 0;
      // (his lean as well as his way: a man thrown over a street tumbles about
      // his other two axes, and slid along he was drawn a frame behind himself)
      const lean = g.rotation.x + 7.31 * g.rotation.z;
      // (WHO SITS IN SOMETHING THAT MOVES has not moved in his seat, and is somewhere else all the same: a cabin full of people
      // stayed over the runway when the airliner flew)
      let rode = false;
      if (a._npcAttached && g.parent) {
        const pq = g.parent; if (pq !== _lastParent) { pq.updateWorldMatrix(true, false); _lastParent = pq; }
        const e = pq.matrixWorld.elements; rode = r._pX !== e[12] || r._pY !== e[13] || r._pZ !== e[14] || r._pA !== e[0] || r._pB !== e[1]; r._pX = e[12]; r._pY = e[13]; r._pZ = e[14]; r._pA = e[0]; r._pB = e[1];
      }
      if (!rode && a._poseHeld && !r.parked && !isFresh && r._lwX != null && g.rotation.y === r._lwR && lean === r._lwL && r._tierN === tierN) {
        const mx = g.position.x - r._lwX, my = g.position.y - r._lwY, mz = g.position.z - r._lwZ;
        if (mx * mx + my * my + mz * mz > 1e-10) {
          shiftRig(r, mx, my, mz);
          r._lwX = g.position.x; r._lwY = g.position.y; r._lwZ = g.position.z;
        }
        if (g._cbzInstancedAll === true && (r._allQAt !== r.qAt || r._allArmed !== !!a.armed)) { syncInstancedAll(r); r._allArmed = !!a.armed; }
        r.skipStamp = r.shown = stamp;
        if (_own) g._cbzMatrixOwnedFrame = _own;
        continue;
      }
      if (_stagger && !a.dead && lean === r._lwL && !r.parked && !isFresh && !a._npcAttached && !a._ragActive && !a.player && a.netId == null && r._tierN === tierN) {
        const dx = g.position.x - _px, dz = g.position.z - _pz;
        const syncD2 = (CBZ.deviceClass === "phone" && _driving) ? (28 * 28) : (CBZ.net && CBZ.net.active && !CBZ.isMobileDevice) ? (40 * 40) : FAR_SYNC_D2;
        if (dx * dx + dz * dz > syncD2 && ((stamp + g.id) & 1) !== 0) {
          const spd = a._mv ? (a._mv.gs || a._mv.speed || 0) : (a.speed || 0);
          const fastOrActive = spd > 1.75 || a.state === "flee" || a.state === "fight" || a.state === "chase" || a.rage || a.armed;
          const dyaw = r._lwR != null ? Math.abs(g.rotation.y - r._lwR) : 1;
          if (!fastOrActive && dyaw < 0.08 && r._lwX != null) {
            const mx = g.position.x - r._lwX, my = g.position.y - r._lwY, mz = g.position.z - r._lwZ;
            if (mx * mx + my * my + mz * mz > 1e-6) {
              shiftRig(r, mx, my, mz);
              r._lwX = g.position.x; r._lwY = g.position.y; r._lwZ = g.position.z;
            }
            if (g._cbzInstancedAll === true && (r._allQAt !== r.qAt || r._allArmed !== !!a.armed)) { syncInstancedAll(r); r._allArmed = !!a.armed; }
            r.skipStamp = r.shown = stamp;
            if (_own) g._cbzMatrixOwnedFrame = _own;
            continue;
          }
        }
      }
      // Ancestors first. Rigs overwhelmingly share ONE parent (the arena
      // root), so cache it and pay the walk-to-scene once per frame.
      const pg = g.parent;
      if (pg !== _lastParent) { pg.updateWorldMatrix(true, false); _lastParent = pg; }
      if (g.matrixAutoUpdate) g.updateMatrix();
      g.matrixWorld.multiplyMatrices(pg.matrixWorld, g.matrix);
      g.matrixWorldNeedsUpdate = false;
      r.parked = false;
      const bt0 = isFresh ? performance.now() : 0;
      r.light = !!a.char && a.char._tierAt === 2;
      const calm = a._poseHeld != null && a.char;
      if (!(calm && r.q && r.qAt > 0 && stamp - r.qAt < (a.dead ? QUICK_DEAD : QUICK) && r._tierN === tierN && !isFresh && quickWalk(r, a.char))) {
        if (calm) { r.q = r.q || []; r.qr = r.qr || []; r.q.length = 0; } else r.q = null;
        walk(r, g);
      } else {
        r.late = false;
        if (g._cbzInstancedAll === true && (r._allQAt !== r.qAt || r._allArmed !== !!a.armed)) syncInstancedAll(r);
      }
      r._allArmed = !!a.armed;
      r._lwX = g.position.x; r._lwY = g.position.y; r._lwZ = g.position.z; r._lwR = g.rotation.y; r._lwL = lean; r._tierN = tierN;
      if (isFresh) { _newBinds++; _newBindMs += performance.now() - bt0; }
      if (a.char && notYet(r, r.late)) { parkRig(r); continue; }
      r.shown = stamp;
      /* MATRIX AUTHORITY: walk() just composed a fresh, correct world matrix
         for every visible node of this rig — the render pass recomputing the
         same ~50 nodes again is pure duplicate work. Stamp the rig root so
         core/matrixskip.js skips the whole subtree this frame (the stamp is
         re-earned every tick; see the handoff note there). Off with
         ?cfg_PED_MATRIX_OWN=0 independently of instancing itself. */
      if (_own) g._cbzMatrixOwnedFrame = _own;
    }
  }

  /* Full teardown — the live revert. Restores every layer mask, empties
     every pool and forgets every rig, so ?cfg_PED_INSTANCED=0 (or flipping
     the flag in the console) gives back the byte-identical old renderer. */
  function killPool(p) {
    if (p.mesh) { if (poolRoot) poolRoot.remove(p.mesh); p.mesh.dispose(); p.mesh = null; }
    if (p.mat) { p.mat.dispose(); p.mat = null; }   // the pool's own clone (makePool); maps are not ours
    /* ..and the pool's own geometry wrapper (tintGeo's white-tinted twin or a
       paged pool's pagedGeo): marked _shared so no rig sweep disposes it, so
       nothing ever did, and every idle pool left one on the GPU for good
       (tools/probes/isles-leak.mjs: ~30 a round trip between two islands).
       The box pools share ONE wrapper of the unit cube, and a look that was
       tintable already draws its own geometry: those stay. A later pool of
       the same look re-uploads its wrapper. */
    if (p.ownGeo && p.geo && p.geo.dispose) { try { p.geo.dispose(); } catch (e) {} }
  }
  function teardown() {
    rigs.forEach(emptyRig);
    rigs.clear();
    pools.forEach(killPool);
    pools.clear();
    hiddenMeshes = 0; fallbackMeshes = 0; armed = false;
    _lastParent = null;
  }

  // Hoisted so the per-frame Map.forEach passes allocate no closures.
  const _gone = [];
  function resetLive(p) { p.live = 0; }
  /* Park what the walk did not reach, and REAP what it has not reached for a
     while. The reap is what stops two slow leaks that a park alone cannot:
     a mesh DETACHED from the rig (clothes.js reparents garment meshes,
     gore.js strips sockets) would otherwise sit hidden and slot-holding
     forever — and if it were ever re-attached elsewhere it would come back
     invisible; and a rig that walked out of peds.js's 95 m band would hold
     pool capacity that near bodies need. Releasing restores the source
     mesh's layer mask and frees its slot; coming back into view simply
     re-binds. Iterating backwards is safe with release()'s swap-pop, since
     the element swapped in comes from the tail we have already passed. */
  const STALE = 240;
  function sweepRig(r) {
    if (r.stamp !== stamp) { _gone.push(r); return; }
    if (r.skipStamp === stamp) return;   // far rig on an off-phase frame: instances hold last pose
    if (r.clean === stamp) return;       // the walk reached every record (placeRig counted them)
    // A PARKED body draws nothing, and every one of its records was parked
    // when it was (parkRig): the only work left here is the reap (STALE, or a
    // part taken off), and a reap that lands a few frames later on a body
    // nobody is drawing is invisible. Once per 8 frames, phased by id so the
    // culled crowd is not all swept on one frame.
    if (r.parked && ((stamp + r.group.id) & 7) !== 0) return;
    const recs = r.recs;
    for (let i = recs.length - 1; i >= 0; i--) {
      const rec = recs[i];
      if (rec.stamp === stamp) continue;
      // a part taken OFF the body (clothes.js clears a composite tie, a shell
      // is swapped) can never be walked again: hand it back now, or the body
      // counts as half-pooled while it draws itself
      if (stamp - rec.stamp > STALE || !rec.mesh.parent) release(rec);
      else park(rec);
    }
  }
  // An EMPTY pool is kept for POOL_IDLE frames, hidden, before it retires.
  // Retiring on the first empty frame made walking/driving through the crowd a
  // pool factory: a combo leaves with one body and comes back with the next,
  // and every comeback was a fresh material + InstancedMesh + GPU buffers
  // (138 pools built in 180 frames of walking — the renderer's per-frame
  // garbage while moving). The cap still holds: past 3/4 of MAX_POOLS an
  // empty pool retires at once.
  const POOL_IDLE = CBZ.deviceClass === "phone" ? 180 : 900;
  let _shX = 0, _shZ = 0, _shR2 = 0;
  const _camFr = new THREE.Frustum(), _camPM = new THREE.Matrix4();
  const _pedSph = new THREE.Sphere(), _pedV = new THREE.Vector3();
  let _camFrOn = false;
  // the lens that took the last picture, when it was not the one cut for (a film
  // camera, a scope, a tool): whoever it sees is in the next cut as well
  const _lensFr = new THREE.Frustum(), _lensPM = new THREE.Matrix4();
  let _lensOn = false, _lensAt = -9;
  /* HOLES ARE CLOSED UP. A slot somebody left is used again by the next man, but
     until there is one it is still sent to the GPU, a whole trunk or skull of
     triangles shrunk to a point: a crowd that had all gone over to their light
     bodies was drawing a third of its old ones as nothing. When enough of a
     pool is holes, the men at its end move into them. */
  function closeUp(p) {
    const live = p.recs.length, holes = p.free;
    if (!p.mesh || holes.length < 4 || holes.length * 6 < live) return;
    const m = p.mesh.instanceMatrix.array, c = p.mesh.instanceColor && p.mesh.instanceColor.array, u = p.uv && p.uv.array;
    let h = 0;
    holes.sort((a, b) => a - b);
    for (let i = 0; i < live; i++) {
      const rec = p.recs[i], from = rec.slot;
      if (from < live) continue;
      const to = holes[h++];
      if (to === undefined || to >= live) return;            // (a slot nobody accounts for: leave the pool as it is)
      m.copyWithin(to * 16, from * 16, from * 16 + 16);
      if (c) c.copyWithin(to * 3, from * 3, from * 3 + 3);
      if (u) u.copyWithin(to * 4, from * 4, from * 4 + 4);
      rec.slot = to; rec.rig.moved = true;
    }
    // (what is left over: a hole for everybody who has no slot, and the end of the pool, which is gone)
    let n = 0;
    for (; h < holes.length; h++) if (holes[h] < live) holes[n++] = holes[h];
    holes.length = n; p.next = live;
    p.mDirty = p.cDirty = p.uDirty = true;
  }
  function uploadOrRetire(p, key) {
    if (!p.recs.length) {
      if (p.idleAt < 0) {
        p.idleAt = stamp;
        p.free.length = 0; p.next = 0; p.unparked = 0; p.mDirty = p.cDirty = p.uDirty = false; p.bValid = false;
        if (p.mesh) { p.mesh.count = 0; p.mesh.visible = false; p.mesh.castShadow = false; }
      }
      if (stamp - p.idleAt > POOL_IDLE || pools.size > (MAX_POOLS * 3) >> 2) { killPool(p); pools.delete(key); }
      return;
    }
    if (p.idleAt >= 0) p.idleAt = -1;
    if (p.free.length) closeUp(p);
    uploadPool(p);
  }
  function uploadPool(p) {
    if (!p.mesh) return;
    const hasLive = p.unparked > 0 && p.next > 0;
    if (!hasLive) {
      if (p.mesh.visible) p.mesh.visible = false;
      if (p.mesh.castShadow) p.mesh.castShadow = false;
      p.bValid = false;
      return;
    }
    if (p.mesh.count !== p.next) p.mesh.count = p.next;   // never draw beyond high water
    if (p.mDirty || !p.bValid) {
      const a = p.mesh.instanceMatrix.array, recs = p.recs;
      let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, mnz = 1e9, mxz = -1e9, cnt = 0;
      for (let i = 0; i < recs.length; i++) {
        const rec = recs[i];
        if (rec.parked || rec.slot < 0) continue;
        const k = rec.slot << 4;
        const x = a[k + 12], y = a[k + 13], z = a[k + 14];
        if (y < -5000) continue;
        if (x < mnx) mnx = x; if (x > mxx) mxx = x;
        if (y < mny) mny = y; if (y > mxy) mxy = y;
        if (z < mnz) mnz = z; if (z > mxz) mxz = z;
        cnt++;
      }
      if (cnt > 0) {
        p.bx = (mnx + mxx) * 0.5; p.by = (mny + mxy) * 0.5; p.bz = (mnz + mxz) * 0.5;
        p.br = Math.hypot((mxx - mnx) * 0.5, (mxy - mny) * 0.5, (mxz - mnz) * 0.5) + 2.5;
        p.bValid = true;
      } else {
        p.bValid = false;
      }
    }
    if (p.cast) {
      if (_shR2 <= 0) {
        if (p.mesh.castShadow) p.mesh.castShadow = false;
      } else if (p.mDirty || ((stamp + p.mesh.id) & 15) === 0) {
        const a = p.mesh.instanceMatrix.array, lim = p.next << 4;
        let near = false;
        for (let k = 0; k < lim; k += 16) {
          if (a[k + 13] < -5000) continue;
          const dx = a[k + 12] - _shX, dz = a[k + 14] - _shZ;
          if (dx * dx + dz * dz <= _shR2) { near = true; break; }
        }
        if (p.mesh.castShadow !== near) p.mesh.castShadow = near;
      }
    } else if (p.mesh.castShadow) {
      p.mesh.castShadow = false;
    }
    // Upload only the slots in use: a pool's capacity is a power of two past
    // its high water, and with one pool per live combo (hundreds of them, many
    // holding a single body) whole-capacity uploads were mostly empty slots.
    // Every slot ever written is < p.next, so [0, next) is the whole truth.
    if (p.mDirty) {
      const a = p.mesh.instanceMatrix;
      a.clearUpdateRanges(); a.addUpdateRange(0, p.next * 16);
      a.needsUpdate = true; p.mDirty = false;
    }
    if (p.uDirty && p.uv) {
      const u = p.uv;
      u.clearUpdateRanges(); u.addUpdateRange(0, p.next * 4);
      u.needsUpdate = true; p.uDirty = false;
    }
    if (p.cDirty && p.mesh.instanceColor) {
      const c = p.mesh.instanceColor;
      c.clearUpdateRanges(); c.addUpdateRange(0, p.next * 3);
      c.needsUpdate = true; p.cDirty = false;
    }
    // Tight world-sphere frustum cull for ped pools so behind-camera peds don't
    // submit invisible InstancedMesh draws. On shadow-update frames keep
    // shadow-casting pools visible so behind-camera casters still throw shadows.
    let wantVis = true;
    if (_camFrOn && (!p.mesh.castShadow || !_shPass) && p.bValid) {
      _pedV.set(p.bx, p.by, p.bz);
      _pedSph.set(_pedV, p.br);
      wantVis = _camFr.intersectsSphere(_pedSph) || (_lensOn && _lensFr.intersectsSphere(_pedSph));
    }
    if (p.mesh.visible !== wantVis) p.mesh.visible = wantVis;
  }

  /* THE CAMERA THAT DRAWS. This pass parks every rig its camera cannot see, and
     it runs once, off CBZ.camera, before the frame is drawn. A page that then
     moves the lens (a film take, a photograph, two shots of one tick) drew the
     world without the people the first camera had its back to. So the pass
     remembers the view it cut for, and CBZ.pedInstanceView(camera), asked by
     systems/facial.js from the scene's own before-render hook, cuts again when
     the lens really drawing is somewhere else. The game's own frames never
     are: same matrix, one compare. */
  /* A PARKED BODY IS NOT THERE. Parking used to empty his instance slots and
     nothing else. But a few parts of a person draw themselves (a head whose
     neck bends, hair that follows it, hips) and any part that has only just
     been shown has no slot yet; and the render walk leaves a parked body's
     matrices alone because this pass owns them. So those parts were drawn
     where he was LAST walked: a street of people thrown by a meteor left
     their heads, hair and hips hanging in the air behind them
     (wave3/looks/01-meteor-hit-floating-heads.jpg), and the same waited in
     every game for anybody who left the picture fast. Now whatever this pass
     parked is out of the scene for exactly the length of the draw: his root is
     hidden in the before-render hook and shown again right after, so no part
     of him, slotted or not, known or not, can be drawn without him. (visible
     on a rig's ROOT and only inside render(): the parts' own flags, which the
     games read, are never touched.) */
  const _away = [];
  let _hooked = null;
  function comeBack() { for (let i = 0; i < _away.length; i++) _away[i].visible = true; _away.length = 0; }
  function _hideParkedRig(r) { if (r.parked && r.group.visible) { r.group.visible = false; _away.push(r.group); } }
  function hookScene() {
    const S = CBZ.scene;
    if (!S || _hooked === S) return;
    _hooked = S;
    const before = S.onBeforeRender, after = S.onAfterRender;
    S.onBeforeRender = function () {
      if (before) before.apply(this, arguments);             // (systems/facial.js: the heads, and the cut for this camera)
      if (_away.length) comeBack();
      rigs.forEach(_hideParkedRig);
    };
    S.onAfterRender = function () { comeBack(); if (after) after.apply(this, arguments); };
  }
  const _cutM = new THREE.Matrix4(), _cutP = new THREE.Matrix4();
  let _cutFor = null, _cutOn = false;
  CBZ.pedInstanceView = function (camera, force) {
    if (!camera || !_cutOn || CBZ.CONFIG.PED_INSTANCED === false) return false;
    const same = camera === _cutFor && _cutM.equals(camera.matrixWorld) && _cutP.equals(camera.projectionMatrix);
    // (a photograph waits for every program, so whoever this frame's cut kept back is in it: notYet)
    if (_held && CBZ.renderer && CBZ.renderer.cbzDeferUnlinked !== true) force = true;
    if (same && !force) return false;
    // (we are inside the draw, and its walk goes by the list of batches that had anybody in
    // view of the FIRST lens. A woman only the second one sees was drawn as far as her parts
    // are somebody else's as well: two brown hands beside a counter, and no Nell)
    if (CBZ.walkWhole) CBZ.walkWhole(poolRoot);
    if (!same) {
      /* ANOTHER LENS THAN THE ONE CUT FOR. The crowd was cut again for it every
         time, and everybody the game's camera had not in view was put away and
         taken out again, each frame, for as long as a picture was taken by any
         other. The next cut takes this lens in; this one is only made again if
         somebody it left out is in the picture. */
      _lensPM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _lensFr.setFromProjectionMatrix(_lensPM); _lensAt = stamp;
      if (!force) {
        let missing = false;
        for (const r of rigs.values()) {
          if (r.unseen !== stamp || !r.group) continue;
          _pedSph.center.set(r.group.position.x, (r.group.position.y || 0) + 1, r.group.position.z); _pedSph.radius = 1.6;
          if (_lensFr.intersectsSphere(_pedSph)) { missing = true; break; }
        }
        if (!missing) {
          // (a set of parts the first camera had none of in view was left out whole)
          pools.forEach(function (p) {
            if (!p.mesh || p.mesh.visible || !(p.next > 0) || !p.bValid) return;
            _pedSph.center.set(p.bx, p.by, p.bz); _pedSph.radius = p.br;
            if (_lensFr.intersectsSphere(_pedSph)) p.mesh.visible = true;
          });
          return false;
        }
      }
    }
    tick(0, camera);
    return true;
  };
  function _evictDupSlot(s) {
    if (s && s.tex && s.tex._cbzLazy && !_fallbackTexs.has(s.tex)) releaseDuplicateSourceGpu(s.tex);
  }
  function tick(dt, lens) {
    if (CBZ.CONFIG.PED_INSTANCED === false) { if (armed || pools.size) teardown(); return; }
    if (!THREE.InstancedMesh || !CBZ.scene) return;      // headless → no-op
    if (_away.length) comeBack();                        // (a draw that threw half way)
    hookScene();
    const P = CBZ.player;
    const _cam = lens || CBZ.camera;
    // At cruising altitude (1.7 m peds are <1 px), skip pedinst scans/uploads
    // and hide the instanced ped root so zero ped pools submit during flight.
    const _highAir = !!((P && P._aircraft && P.pos && P.pos.y > 160) || (_cam && _cam.position && _cam.position.y > 220 && !(CBZ.sight && CBZ.sight().onHill))) &&
      !(CBZ.cityCabinAboard && CBZ.cityCabinAboard()) &&      // (in the cabin of an airliner they sit beside him)
      !(CBZ.bots && CBZ.bots.length);             // a spectator over the island still has people under him
    if (_highAir) {
      // (and nobody's head, which draws itself, stays behind in the air without him)
      if (poolRoot && poolRoot.visible) { poolRoot.visible = false; rigs.forEach(parkRig); }
      return;
    }
    if (poolRoot && !poolRoot.visible) poolRoot.visible = true;
    stamp++;
    _lastParent = null;
    fallbackMeshes = 0; _held = 0;
    _fallbackTexs.clear();
    const defBefore = pageDeferred;
    _pageNew = 0; _pageMs = 0; _newBindMs = 0; _newBinds = 0;
    _stagger = !!(P && P.pos) && CBZ.CONFIG.PED_SYNC_STAGGER !== false;
    _driving = !!(P && P.driving);
    if (_stagger) { _px = P.pos.x; _pz = P.pos.z; }
    const _sun = CBZ.sun;
    const _shOn = !!(_sun && _sun.castShadow);
    const _sm = CBZ.renderer && CBZ.renderer.shadowMap;
    _shPass = !!(_shOn && _sm && _sm.enabled && (_sm.autoUpdate || _sm.needsUpdate));
    const _pedSh = CBZ.pedLOD && typeof CBZ.pedLOD.shadow === "number" ? CBZ.pedLOD.shadow : (CBZ.isMobileDevice ? 28 : 50);
    if (_shOn && _pedSh > 0) {
      const _t = _sun.target && _sun.target.position;
      _shX = _t ? _t.x : (P && P.pos ? P.pos.x : 0);
      _shZ = _t ? _t.z : (P && P.pos ? P.pos.z : 0);
      const _r = _pedSh + 14;
      _shR2 = _r * _r;
    } else {
      _shR2 = 0;
    }
    // Build camera frustum & read software occlusion BEFORE scan() so off-screen
    // and skyscraper-occluded rigs skip 50-node matrix walks & GPU uploads on
    // THIS exact frame (and unpark instantaneously the frame they enter view).
    const cam = _cam;
    _cutOn = false;
    if (cam && cam.projectionMatrix && cam.matrixWorldInverse) {
      cam.updateMatrixWorld();
      _cutFor = cam; _cutM.copy(cam.matrixWorld); _cutP.copy(cam.projectionMatrix); _cutOn = true;
      _camPM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      _camFr.setFromProjectionMatrix(_camPM);
      _camFrOn = true;
    } else {
      _camFrOn = false;
    }
    _lensOn = !lens && stamp - _lensAt <= 2;
    _occOn = !lens && !_lensOn && !!(CBZ.viewOcclusionValid && CBZ.viewOcclusionValid());   // (the occluders were drawn for the game's own camera)
    // the loop bumps CBZ._matrixOwnStamp once per frame; a stamp equal to it
    // is only ever good for THIS frame, so nothing here needs a teardown path
    _own = CBZ.CONFIG.PED_MATRIX_OWN !== false ? (CBZ._matrixOwnStamp || 0) : 0;
    pools.forEach(resetLive);
    // (phone pool: the near list, city/peds.js, holds every drawn body; a rig
    // past it draws nothing and leaves the pools as any rig leaving a list)
    if (CBZ.game && CBZ.game.mode === "escape") {
      scan(CBZ.npcs);
      scan(CBZ.guards);
    } else {
      scan((CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds);
      scan(CBZ.cityCops);
      // A guest draws host-owned pedestrians in place of the city lists.
      // Their rigs use the same pools, camera checks and matrix ownership.
      // Actual remote players and vehicles keep their own render paths.
      const puppetFn = CBZ.netPuppetList || CBZ.netPuppetTargets;
      if (puppetFn && CBZ.net && CBZ.net.guest() && CBZ.net.tune.instancePeds !== false) {
        puppetFn(networkPeds);
        scan(networkPeds);
        networkPeds.length = 0;
      }
      // the disaster crowd, the sharks' beach, the gun game: a hundred full
      // rigs were ~2,900 draws, which is why half of them used to be mannequins
      scan(CBZ.bots);
    }
    // torn limbs (systems/gore.js), until it takes them away
    const GL = CBZ.goreLimbs;
    if (stamp % 10 === 0) nearClothes();
    if (GL && GL.length) { for (let i = GL.length - 1; i >= 0; i--) if (!GL[i].group.parent) GL.splice(i, 1); scan(GL); }
    // Park anything the walk did not reach this frame (a severed limb, a
    // subtree someone hid, a rig that stopped drawing) and retire the rigs
    // that left the lists — a despawn/cull must vanish on the SAME frame,
    // never linger as a frozen body (crowd.js's collapse contract).
    _gone.length = 0;
    rigs.forEach(sweepRig);
    for (let i = 0; i < _gone.length; i++) dropRig(_gone[i]);
    // One upload per dirty buffer per frame — never per instance. A pool
    // nobody belongs to any more is RETIRED here: the table is a cap on the
    // combos alive now, not on every combo the session has ever seen (it used
    // to fill with the dead keys of every re-dress and never empty, which is
    // what left every body spawned later half-pooled).
    pools.forEach(uploadOrRetire);
    if ((stamp & 255) === 97) dropPages();
    flushPageMipmaps();
    // Evict standalone GPU copies of lazy textures (e.g. ink:* sheets) that
    // uploaded during earlier PAGE_MS-deferred fallback frames and are now
    // drawn strictly from pedinst-page slots.
    if (pageDeferred > defBefore) _pageHadDefers = true;
    if ((_pageHadDefers && _pageNew === 0 && pageDeferred === defBefore) || (slotOf.size > 0 && (stamp & 31) === 0)) {
      if (_pageNew === 0 && pageDeferred === defBefore) _pageHadDefers = false;
      slotOf.forEach(_evictDupSlot);
    }
  }

  // LATE, just before core/loop.js:107 renders: every pose/animation/
  // reaction system has already written this frame (HUD sits at 94,
  // gfx material sync at 94.5, cockpit frustum at 94.6/95, sky at 99 —
  // none of them move a ped rig). Registered on the ALWAYS chain so the
  // bodies keep their pose while the game is paused.
  if (CBZ.onAlways) CBZ.onAlways(96, tick);

  /* ---- A BODY COMING INTO THE DRAWN BAND IN VIEW FADES IN ---------------
     CBZ.rigFadeIn(actor) -> true once the fade has started.

     Owner 2026-12-09: "when you go to places like saltlands ... the workers
     at stores only spawn in when you get inside the store, it looks like a
     ghost town from running or driving up."

     city/peds.js draws a full rig only inside the drawn band (pedLOD.vis:
     45 m on a phone, 115 m at the top tier). A body past it is real but not
     drawn, and the rule for one coming back into the band was "only while
     the camera cannot see it". So a man you walked straight towards stayed
     invisible until you looked away: everybody down an open street, everybody
     in a desert town you drove into, every clerk seen through a shop window.
     That is the ghost town. The other old choice, drawing him the frame he
     crosses the line, is a pop. GTA's answer is the one here: a body that
     enters the band where you can see it dissolves in over FADE_SECS.

     HOW. Each of his materials is swapped for a clone with three's alphaHash
     on (hashed alpha: each pixel is drawn or not, so no blending, no sorting
     and no depth problems) and its opacity ramps 0 -> 1. The clones come from
     a per-material free list and go back to it; the originals are put back
     when the fade ends, unless something else replaced a material meanwhile
     (a repaint, blood), in which case that newer material stays. While he
     fades the rig is out of the instancing pools (the scan skip above) and
     draws whole, so the pools never see a fade material.

     A fade program is a new shader variant (USE_ALPHAHASH). The first time a
     variant is asked for, it is queued through core/fxwarm.js's shaderQueue
     (the GPU links it off the main thread) and this returns false; peds.js
     asks again 0.2 s later, by when it is ready. No compile hitch at the edge.
     A part whose material cannot fade (a ShaderMaterial, a transparent lens)
     is kept off the screen for the first half of the fade instead. */
  const FADE_SECS = 0.8;
  const _fading = [];
  const _fadeFree = new Map();      // base material -> spare fade clones
  const _fadeSigs = new Set();      // program signatures already queued
  let _fadeWarm = null;

  function fadeable(m) {
    return !!(m && m.isMaterial && !m.isShaderMaterial && !m.isSpriteMaterial && !m.isPointsMaterial &&
      !m.isLineBasicMaterial && m.visible !== false && m.transparent !== true);
  }
  // null = this material cannot be cloned (Material.copy deep-copies userData
  // through JSON, which throws on a cycle): the part is treated as unfadeable
  function fadeClone(base) {
    const list = _fadeFree.get(base);
    let c = list && list.pop();
    try {
      if (c) c.copy(base);
      else { c = base.clone(); c._shared = true; c._cbzFadeOf = base; }
    } catch (e) { return null; }
    // what clone()/copy() leave behind: the patch and its cache key
    c.onBeforeCompile = base.onBeforeCompile;
    c.customProgramCacheKey = base.customProgramCacheKey;
    c.alphaHash = true; c.transparent = false; c.depthWrite = true;
    c.opacity = 0;
    return c;
  }
  function fadeGive(base, c) {
    let list = _fadeFree.get(base);
    if (!list) { list = []; _fadeFree.set(base, list); }
    if (list.length < 6) list.push(c);
  }
  // the parts of a program key that differ between rig materials (a miss
  // here costs one ordinary first-draw compile, never a wrong picture)
  function fadeSig(o, m) {
    if (m._fadeSigV !== m.version || m._fadeSig == null) {
      m._fadeSigV = m.version;
      let k = "";
      try { k = m.customProgramCacheKey ? String(m.customProgramCacheKey()) : ""; } catch (e) { k = "?"; }
      m._fadeSig = m.type + "|" + (m.map ? 1 : 0) + (m.alphaMap ? 1 : 0) + (m.normalMap ? 1 : 0) + (m.bumpMap ? 1 : 0) +
        (m.emissiveMap ? 1 : 0) + (m.aoMap ? 1 : 0) + (m.lightMap ? 1 : 0) + (m.envMap ? 1 : 0) + (m.specularMap ? 1 : 0) +
        (m.roughnessMap ? 1 : 0) + (m.metalnessMap ? 1 : 0) + "|" + (m.vertexColors ? 1 : 0) + (m.flatShading ? 1 : 0) +
        (m.fog === false ? 0 : 1) + (m.alphaTest > 0 ? 1 : 0) + "|" + m.side + "|" + (m.defines ? JSON.stringify(m.defines) : "") + "|" + k.length + ":" + k.slice(0, 64) + k.slice(-64);
    }
    const ga = o.geometry && o.geometry.attributes;
    return m._fadeSig + "|" + (ga && ga.color ? ga.color.itemSize : 0) + (ga && ga.uv1 ? 1 : 0) + (ga && ga.tangent ? 1 : 0) +
      (o.geometry && o.geometry.morphAttributes && o.geometry.morphAttributes.position ? 1 : 0) + (o.isSkinnedMesh ? 1 : 0);
  }
  // true = this variant was not ready, and has just been queued
  function fadeWarm(o, m) {
    const sig = fadeSig(o, m);
    if (_fadeSigs.has(sig)) return false;
    _fadeSigs.add(sig);
    if (!CBZ.shaderQueue) return false;
    if (o.isSkinnedMesh) return false;   // a stand-in cannot carry a skeleton: first draw compiles
    if (!_fadeWarm) { _fadeWarm = new THREE.Group(); _fadeWarm.name = "pedfade-warm"; }
    // the stand-in keeps this variant's clone (and so its program) alive for
    // the session: one per variant, a few dozen at most
    const wc = fadeClone(m);
    if (!wc) return false;
    const px = new THREE.Mesh(o.geometry, wc);
    px.matrixAutoUpdate = false; px.frustumCulled = false;
    _fadeWarm.add(px);
    return true;
  }
  function hideLayer(q) { if (q.hid && q.mesh.layers.mask !== HIDE_MASK) { q.mask = q.mesh.layers.mask; q.mesh.layers.mask = HIDE_MASK; } }
  function unhide(q) { if (q.hid) { if (q.mesh.layers.mask === HIDE_MASK) q.mesh.layers.mask = q.mask || 1; q.hid = false; } }

  CBZ.rigFadeIn = function (a) {
    if (!a || !a.group || a.isPlayer || a === CBZ.player) return false;
    if (CBZ.deviceClass === "phone") return false;
    if (a._pedFade) return true;
    const g = a.group;
    let cold = false;
    g.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh) return;
      const m = o.material;
      if (Array.isArray(m)) { for (let j = 0; j < m.length; j++) if (fadeable(m[j]) && fadeWarm(o, m[j])) cold = true; }
      else if (fadeable(m) && fadeWarm(o, m)) cold = true;
    });
    if (cold) {
      let queued = null;
      try { queued = CBZ.shaderQueue(_fadeWarm, {}); } catch (e) { queued = null; }
      // no lazy-program queue on this page: the first draw compiles, as for anything else
      if (queued) return false;
    }
    // out of the pools first (they put the source meshes' layers back), then dress
    if (CBZ.pedInstanceForget) CBZ.pedInstanceForget(g);
    const parts = [];
    let cl = null;
    g.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh) return;
      const m = o.material;
      if (Array.isArray(m)) {
        let any = false;
        for (let j = 0; j < m.length; j++) {
          if (!fadeable(m[j])) continue;
          const c = fadeClone(m[j]);
          if (!c) continue;
          parts.push({ mesh: o, idx: j, base: m[j], clone: c, op: m[j].opacity == null ? 1 : m[j].opacity, hid: false, mask: 0 });
          m[j] = c; any = true;
        }
        if (!any) { const q = { mesh: o, idx: -1, base: null, clone: null, op: 1, hid: true, mask: 0 }; hideLayer(q); parts.push(q); }
      } else if (fadeable(m) && (cl = fadeClone(m))) {
        parts.push({ mesh: o, idx: -1, base: m, clone: cl, op: m.opacity == null ? 1 : m.opacity, hid: false, mask: 0 });
        o.material = cl;
      } else if (m && o.layers) {
        const q = { mesh: o, idx: -1, base: null, clone: null, op: 1, hid: true, mask: 0 };
        hideLayer(q); parts.push(q);
      }
    });
    a._pedFade = { t: 0, parts: parts };
    _fading.push(a);
    return true;
  };
  // the other way: true while he dissolves (called again each step); then false, and whoever asked hides him
  CBZ.rigFadeOut = function (a) {
    if (a._pedFade) { if (!a._pedFade.out) a._pedFade.out = true; return true; }
    if (!CBZ.rigFadeIn(a)) return false;
    a._pedFade.out = true; a._pedFade.t = FADE_SECS; return true;
  };
  function endFade(a, i) {
    const F = a._pedFade;
    if (F) for (let j = 0; j < F.parts.length; j++) {
      const q = F.parts[j];
      if (!q.clone) { unhide(q); continue; }
      const o = q.mesh;
      if (q.idx >= 0) { if (Array.isArray(o.material) && o.material[q.idx] === q.clone) o.material[q.idx] = q.base; }
      else if (o.material === q.clone) o.material = q.base;
      fadeGive(q.base, q.clone);
    }
    a._pedFade = null;
    if (i >= 0) _fading.splice(i, 1);
  }
  CBZ.rigFadeStats = function () { return { fading: _fading.length, variants: _fadeSigs.size, warm: _fadeWarm ? _fadeWarm.children.length : 0 }; };
  // 95.6: after peds.js's post-camera reveal pass (95.5) starts a fade, before
  // the pools (96) and the render
  if (CBZ.onAlways) CBZ.onAlways(95.6, function (dt) {
    for (let i = _fading.length - 1; i >= 0; i--) {
      const a = _fading[i], F = a._pedFade, g = a.group;
      if (!F || !g || !g.parent || a.culled || g.visible === false) { endFade(a, i); continue; }
      F.t += Math.min(dt || 0, 0.1) * (F.out ? -1 : 1);
      // (he keeps his fade, at nothing, until he is hidden: put back into his own materials he would stand there for a frame)
      if (F.out && F.t <= 0) { F.t = 0; g.visible = false; endFade(a, i); continue; }
      const k = Math.min(1, F.t / FADE_SECS), s = k * k * (3 - 2 * k);
      if (k >= 1) { endFade(a, i); continue; }
      for (let j = 0; j < F.parts.length; j++) {
        const q = F.parts[j];
        if (q.clone) q.clone.opacity = q.op * s;
        else if (q.hid) { if (s >= 0.5) unhide(q); else hideLayer(q); }
      }
    }
  });

  /* ---- RATCHET ---------------------------------------------------------
     drawCallsSaved is the honest number: the instances actually drawn this
     frame minus the pools drawn to carry them. Pin it against the measured
     5,025 ped/cop draw calls.

     `fallbackMeshes` is the ratchet that matters. It counts parts instancing
     REFUSED this frame, and it is how this system decays silently: the first
     merged measurement read fallbackMeshes 2331 / drawCallsSaved 61 because
     one over-cautious `groups.length > 1` test was rejecting every box in
     the game. If it climbs again, something stopped being poolable — a
     per-ped material, a transparent garment, a geometry that stopped being a
     provable box. `boxPools` should stay a small number (material classes,
     not body sizes); if it starts tracking the population, the unit-box
     remap has stopped matching and every part is falling into its own
     exact-geometry pool again. */
  /* CBZ.pedPageGrowCheck(): grows the tallest page that can still grow (the
     GPU-only readback path once it is past GPU_ROWS) and reads back one slot
     of it before and after: the same bytes, at the slot's new rows, is a
     carried page. A check hook, never called by the game. */
  CBZ.pedPageGrowCheck = function () {
    let P = null;
    pageClasses.forEach(function (C) { if (C) for (const p of C.pages) if (p.PH < C.pageMax && p.slots.length && (!P || p.PH > P.PH)) P = p; });
    const R = CBZ.renderer;
    if (!P || !R) return { ok: false, why: "no page to grow" };
    const before = P.data ? P.data.slice() : readOldRows(R, P), ph0 = P.PH, gpu0 = !!P.gpuOnly;
    if (!before) return { ok: false, why: "page unreadable" };
    if (!growPage(P)) return { ok: false, why: "growPage refused", rows: ph0 };
    const after = P.data ? P.data : readOldRows(R, P);
    if (!after) return { ok: false, why: "grown page unreadable" };
    // the old rows are the TOP of the new page (GL order: the last rows)
    const off = (P.PH - ph0) * P.cls.PW * 4;
    let diff = 0;
    for (let i = 0; i < before.length; i += 997) if (before[i] !== after[off + i]) diff++;
    return { ok: diff === 0, rows: ph0 + "->" + P.PH, wasGpuOnly: gpu0, gpuOnly: !!P.gpuOnly, sampledDiffs: diff };
  };
  /* CBZ.pedPageCopyCheck(tex): pages a pageable canvas texture whose canvas
     draws on the GPU (gpuCopy, no readback), reads its slot back off the
     page and compares it with the block the array path would have written
     from the same canvas's pixels (gutters included). A check hook, never
     called by the game: it reads pixels, which is the cost gpuCopy avoids. */
  CBZ.pedPageCopyCheck = function (tex) {
    const R = CBZ.renderer;
    if (!tex || !R || !pageable({ map: tex, type: "MeshLambertMaterial" })) return { ok: false, why: "not pageable" };
    const C = pageClass(tex);
    if (!C) return { ok: false, why: "no class" };
    const gpu = gpuSource(tex, C);
    const px = sourcePixels(tex, C);
    if (!px) return { ok: false, why: "unreadable", gpu: gpu };
    _pageNew = 0; _pageMs = 0;
    const s = slotFor(tex);
    if (!s || s === DEFER) return { ok: false, why: "not paged", gpu: gpu };
    const P = s.page, gl = R.getContext(), pr = R.properties.get(P.tex);
    const fb = gl.createFramebuffer(), prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const got = new Uint8Array(C.sw * C.sh * 4);
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pr.__webglTexture, 0);
      gl.readPixels(s.x, P.PH - s.y - C.sh, C.sw, C.sh, gl.RGBA, gl.UNSIGNED_BYTE, got);
    } finally { gl.bindFramebuffer(gl.FRAMEBUFFER, prev); gl.deleteFramebuffer(fb); }
    let diff = 0, maxd = 0;
    for (let j = 0; j < C.sh; j++) {
      const sy = Math.min(C.h - 1, Math.max(0, C.sh - 1 - j - C.g));
      for (let bx = 0; bx < C.sw; bx++) {
        const si = (sy * C.w + Math.min(C.w - 1, Math.max(0, bx - C.g))) * 4, bi = (j * C.sw + bx) * 4;
        for (let k = 0; k < 4; k++) { const d = Math.abs(px[si + k] - got[bi + k]); if (d > 1) diff++; if (d > maxd) maxd = d; }
      }
    }
    return { ok: diff === 0, gpu: gpu, gpuCopies: pageGpuCopies, slot: [s.x, s.y], cls: C.key, diffs: diff, maxDelta: maxd };
  };
  /* CBZ.pedInstanceMatrixCheck(): every instance drawn this frame against the
     product it stands for, recomputed from scratch (the rig root's parent
     world, then every local matrix down to the part, times its L): the proof
     that putInstance writes what setMatrixAt(world * L) would. A check hook,
     never called by the game. */
  CBZ.pedInstanceMatrixCheck = function () {
    const W = new THREE.Matrix4(), I = new THREE.Matrix4(), chain = [];
    let n = 0, bad = 0, worst = 0;
    rigs.forEach(function (r) {
      if (r.parked || r.selfDrawn) return;
      for (let i = 0; i < r.recs.length; i++) {
        const rec = r.recs[i];
        if (rec.dead || rec.parked || rec.slot < 0 || (rec.stamp !== stamp && r.clean !== stamp) || !rec.pool.mesh) continue;
        chain.length = 0;
        for (let o = rec.mesh; o && o !== r.group.parent; o = o.parent) chain.push(o);
        W.copy(r.group.parent ? r.group.parent.matrixWorld : I.identity());
        for (let k = chain.length - 1; k >= 0; k--) W.multiply(chain[k].matrix);
        if (rec.L) W.multiply(rec.L);
        const a = rec.pool.mesh.instanceMatrix.array, o = rec.slot * 16, e = W.elements;
        let d = 0;
        for (let k = 0; k < 16; k++) d = Math.max(d, Math.abs(a[o + k] - e[k]) / Math.max(1, Math.abs(e[k])));   // (relative: the array is float32)
        n++; if (d > 1e-5) bad++; if (d > worst) worst = d;
      }
    });
    return { ok: bad === 0, instances: n, mismatched: bad, worst: worst };
  };
  /* WHAT THE CROWD IS DRAWN AS, RIGHT NOW. Read only: call it after a picture has
     been taken (CBZ.renderFrame, or any frame of play).
       CBZ.crowdAudit()        every number below
     tier    full / middle head / light body / far head, of those in the picture
     px      heads in device pixels and as big as they are to the eye
     colour, shadow   draws and thousands of triangles by part: `sets` are the
             instanced ones, `own` the parts that drew themselves
     why     what kept a body out of the sets
     ready   what the title screen makes beforehand */
  CBZ.crowdAudit = function (list) {
    const L = list || CBZ.bots || [], cam = CBZ.camera, R = CBZ.renderer, dom = R && R.domElement, sun = CBZ.sun;
    const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sp = new THREE.Sphere();
    pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
    const triOf = (g) => (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3;
    const shown = (o) => { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; };
    const sees = (o) => { const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); return fr.intersectsSphere(sp.copy(g.boundingSphere).applyMatrix4(o.matrixWorld)); };
    const partOf = (ch, o) => {
      if (o === ch.head) return "skull";
      const P = ch.parts, l = P.ll && P.ll.userData, r = P.rl && P.rl.userData;
      for (let p = o; p; p = p.parent) {
        if (p === ch.neck) return o.userData.hairStyle ? "hair" : (o.name || "face").replace(/[0-9_.:-]+.*/, "") || "face";
        if ((l && p === l.foot) || (r && p === r.foot)) return "foot";
        if (/hand/i.test(p.name)) return "hand";
        if (p === P.la || p === P.ra) return "arm"; if (p === P.ll || p === P.rl) return "leg";
      }
      return "trunk";
    };
    const out = { stamp: stamp, device: CBZ.deviceClass, level: CBZ.qualityLevel, canvas: dom ? dom.width + "x" + dom.height + " css " + dom.clientWidth + "x" + dom.clientHeight : "?",
      fov: +(+cam.fov).toFixed(1), aspect: +(+cam.aspect).toFixed(3), sunShadow: !!(sun && sun.castShadow) && !!(R && R.shadowMap && R.shadowMap.enabled), shadowFrom: (CBZ.pedLOD || {}).shadow,
      people: L.length, noBody: 0, dead: 0, inPicture: 0, tier: {}, dyingTier: {}, hands: {}, castsShadow: 0, measured: 0, px: null, eyePx: null,
      colour: { people: { sets: 0, own: 0, kTris: 0 }, world: { draws: 0, kTris: 0 } }, shadow: { people: { sets: 0, own: 0, kTris: 0 }, world: { draws: 0, kTris: 0 } },
      parts: {}, why: { fading: 0, parked: 0, fallback: 0, notYetBound: 0, drawsItself: 0 }, lensCut: _lensOn, ready: {} };
    const px = [], eye = [], poolPart = new Map(), mine = new Set(), add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
    for (const b of L) {
      const ch = b && b.char; if (b && b.dead) out.dead++;
      if (!ch || !ch.group) { out.noBody++; continue; }
      const r = rigs.get(ch.group), p = ch._pxAt != null ? ch._px : -1;
      if (p >= 0) out.measured++;
      if (b._pedFade) out.why.fading++; if (r && r.parked) out.why.parked++; if (r && r.selfDrawn) out.why.drawsItself++; if (!r || !r.recs.length) out.why.notYetBound++;
      if (b._rigSlot && b._rigSlot.shadowOn) out.castsShadow++;
      const inside = p > 0 && shown(ch.group);
      if (inside) {
        out.inPicture++; px.push(p); eye.push(CBZ.rigEyePx ? CBZ.rigEyePx(ch) : p);
        const F = ch.faceRest, t = (ch._tierAt === 2 ? "light body" : "full body") + ", " + (!F ? "?" : !F.near ? "far head" : F.mid ? "middle head" : "real head");
        add(b.dead ? out.dyingTier : out.tier, t, 1); add(out.hands, ch._handAt === 2 ? "light" : "full", 1);
      }
      ch.group.traverse(function (o) {
        if (!o.isMesh) return; mine.add(o);
        const n = partOf(ch, o), rec = o._pinst;
        if (rec && !rec.parked && rec.slot >= 0) { if (!poolPart.has(rec.pool)) poolPart.set(rec.pool, {}); add(poolPart.get(rec.pool), n, 1); return; }
        if (o.layers.mask === HIDE_MASK || (r && r.parked) || !shown(o)) return;
        const P = out.parts[n] || (out.parts[n] = { sets: 0, own: 0, kTris: 0 }), t = triOf(o.geometry) / 1000;
        if (sees(o)) { P.own++; P.kTris += t; out.colour.people.own++; out.colour.people.kTris += t; out.why.fallback++; }
        if (out.sunShadow && o.castShadow) { out.shadow.people.own++; out.shadow.people.kTris += t; }
      });
    }
    const sets = new Set();
    pools.forEach(function (p) {
      if (!p.mesh) return; sets.add(p.mesh);
      if (!p.mesh.count || !shown(p.mesh)) return;
      const by = Object.entries(poolPart.get(p) || { others: 1 }).sort((a, b) => b[1] - a[1])[0][0], t = triOf(p.mesh.geometry) * p.mesh.count / 1000;
      const P = out.parts[by] || (out.parts[by] = { sets: 0, own: 0, kTris: 0 });
      P.sets++; P.kTris += t; out.colour.people.sets++; out.colour.people.kTris += t;
      if (out.sunShadow && p.mesh.castShadow) { out.shadow.people.sets++; out.shadow.people.kTris += t; }
    });
    const W = {};
    CBZ.scene.traverse(function (o) {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.geometry || mine.has(o) || sets.has(o) || !o.layers.test(cam.layers) || !shown(o) || (o.isInstancedMesh && !o.count)) return;
      const t = triOf(o.geometry) * (o.isInstancedMesh ? o.count : 1) / 1000;
      if (o.frustumCulled === false || (o.isInstancedMesh && o.boundingSphere ? fr.intersectsSphere(sp.copy(o.boundingSphere).applyMatrix4(o.matrixWorld)) : sees(o))) {
        out.colour.world.draws++; out.colour.world.kTris += t;
        let n = o; while (n && !n.name) n = n.parent; const k = (n && n.name || o.type).replace(/[0-9.:_-]+$/, "").slice(0, 28); W[k] = W[k] || [0, 0]; W[k][0]++; W[k][1] += t;
      }
      if (out.sunShadow && o.castShadow) { out.shadow.world.draws++; out.shadow.world.kTris += t; }
    });
    out.worldTop = Object.entries(W).sort((a, b) => b[1][0] - a[1][0]).slice(0, 14).map((e) => e[0] + " " + e[1][0] + " draws " + Math.round(e[1][1]) + "k");
    const span = (a) => { a.sort((x, y) => x - y); return a.length ? { far: +a[0].toFixed(1), middle: +a[a.length >> 1].toFixed(1), near: +a[a.length - 1].toFixed(1) } : null; };
    out.px = span(px); out.eyePx = span(eye);
    const G = CBZ.gait || {}, WK = G.shareWalks; let full = 0; if (WK) WK.forEach((t) => { if (t.full === true || (t.at && t.at.every(Boolean))) full++; });
    out.ready = Object.assign({ walks: WK ? full + " whole of " + WK.size : "none" }, CBZ.crowdPrepared ? CBZ.crowdPrepared() : {});
    const tidy = (o) => { for (const k in o) { if (typeof o[k] === "number") o[k] = +o[k].toFixed(1); else if (o[k] && typeof o[k] === "object" && !Array.isArray(o[k])) tidy(o[k]); } };
    tidy(out.colour); tidy(out.shadow); tidy(out.parts);
    out.renderer = R && R.info && R.info.render ? { calls: R.info.render.calls, kTris: Math.round(R.info.render.triangles / 1000) } : null;
    return out;
  };
  CBZ.pedInstanceAudit = function () {
    let active = 0, capacity = 0, live = 0, boxPools = 0, unitPools = 0, blackPools = 0, pagedPools = 0;
    let pages = 0, pageSlots = 0, pageTexels = 0;
    const pageList = [];
    pageClasses.forEach(function (C) { if (!C) return; pages += C.pages.length; for (const P of C.pages) { pageSlots += P.next; pageTexels += C.PW * P.PH; pageList.push(C.w + "x" + C.h + " slots " + P.next + "/" + P.cap + " rows " + P.PH + (P.gpuOnly ? " gpu-only" : "")); } });
    pools.forEach(function (p) {
      capacity += p.cap;
      if (p.paged && p.mesh && p.next > 0) pagedPools++;
      // THE BLACK-BODY GUARD: vertexColors with no `color` attribute paints
      // the whole pool black (see tintGeo). Must stay 0, forever.
      if (p.mat && p.mat.vertexColors && p.geo && p.geo.attributes && !p.geo.attributes.color) blackPools++;
      if (p.mesh && p.next > 0) {
        active++; live += p.live;
        if (p.box) boxPools++;          // drawing the shared unit cube
        if (p.unit) unitPools++;        // drawing a shared canonical limb loft
      }
    });
    return {
      on: CBZ.CONFIG.PED_INSTANCED !== false,
      layer: HIDE_LAYER,
      pools: active,
      boxPools: boxPools,               // active pools drawing the shared unit cube
      unitPools: unitPools,             // active pools drawing a canonical limb loft (character.js LIMBS)
      pagedPools: pagedPools,           // active pools sampling a texture PAGE (one pool per shape, not per outfit)
      pages: pages, pagesDropped: pagesDropped, pageSlots: pageSlots, // page textures and the source textures copied into them
      pageMB: Math.round(pageTexels * 4 / 1e5) / 10, // level-0 RGBA bytes of every page (mips add a third)
      pageList: pageList,               // per page: source size, slots used / capacity, height
      pageCopies: pageCopies, pageFullUploads: pageFullUploads,
      nearMoves: nearMoves,             // coats put on the full-size page of whoever stands by you (phones)
      pageRefused: pageRefused,         // sources left unpaged: unreadable, or read back with no opaque texel (a dead canvas)
      pageGpuCopies: pageGpuCopies,     // slots copied GPU to GPU (a GPU-drawn source: never read back)
      pageDeferred: pageDeferred,       // new sources put off to a later frame by the per-frame paging budget (PAGE_MS)
      blackPools: blackPools,           // RATCHET: pools that would render black. Pin at 0.
      poolsTotal: pools.size,
      instancesLive: live,
      // Every source mesh currently parked on the hide layer, INCLUDING the
      // ones whose rig is outside peds.js's 95 m draw band (those were not
      // costing a draw call before either, which is why the honest
      // frame-accurate saving below is measured off the LIVE instances).
      hiddenMeshes: hiddenMeshes,
      drawCallsSaved: Math.max(0, live - active),
      rigsTracked: rigs.size,
      fallbackMeshes: fallbackMeshes,
      capacity: capacity,
      maxPools: MAX_POOLS,
      // RATCHET: tracked rigs being drawn part-pooled, part-real. placeRig
      // makes this 0 by construction; it is counted so nobody can quietly
      // bring the per-part decision back. Pin at 0.
      splitRigs: countSplit(),
      // bodies drawing themselves whole because a pool could not take them
      // (table or capacity full). Evidence, not an invariant — expect 0.
      selfDrawnRigs: countSelfDrawn(),
      // bodies kept out of a frame because not everything of theirs was linked, and
      // those already in view whom that caught in pieces (NOBODY IN PIECES). Pin the second at 0.
      notYet: nLate, inPieces: nLateSeen,
    };
  };
  function countSplit() {
    let n = 0;
    rigs.forEach(function (r) {
      if (r.parked) return;                       // not being drawn by anyone
      let pooled = 0, real = 0;
      for (let i = 0; i < r.recs.length; i++) {
        const rec = r.recs[i];
        if (rec.dead) continue;
        // only parts that DRAW count: a parked record (a part taken off the
        // body, hidden by its owner, or waiting out STALE) draws nothing by
        // either mechanism, so it cannot split a body
        // …and a part taken off WITH its holder (a hat group removed from the
        // head: the mesh still has a parent, the group has none) is not on
        // this body at all, so it draws nothing either
        if (rec.parked && (rec.hidden || !chainVisible(rec.mesh) || !rec.mesh.parent || !underRoot(rec.mesh, r.group))) continue;
        if (rec.hidden) pooled++; else real++;
      }
      if (pooled && real) n++;
    });
    return n;
  }
  function countSelfDrawn() { let n = 0; rigs.forEach(function (r) { if (r.selfDrawn && !r.parked) n++; }); return n; }
})();

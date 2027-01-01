/* ============================================================
   core/gfx.js — THE RENDER-REALISM LAYER. Loads LAST of the render
   stack (after core/quality.js and after core/batch.js, both of which
   it hooks) and owns five things nothing else could own alone:

   1. THE LIGHT-WRITER ARBITER. core/daynight.js (@2), modes/survival.js
      (@93) and city/mode.js (@94) each used to write sun/hemi intensity
      and colour with their own private literals, last-one-wins. This
      file runs at @94.5 — after ALL of them — and re-applies the ONE
      shared rig (CBZ.lightRig.daylight) in city mode, aims the ground
      bounce fill from whatever sun position finally survived, and pins
      the shadow frustum to the quality tier. So the old writers are
      CORRECTED rather than fought, and city/mode.js needs no edit to
      benefit (though a one-liner makes it tidy — see lights.js).

   2. TONE-MAP-AWARE EXPOSURE. A filmic curve without a matching
      exposure is just a dimmer. Exposure now rides the day clock as a
      gentle eye adaptation: opened up at night so the city reads as
      lit-by-neon rather than black, stopped down at noon so highlights
      have somewhere to roll off into.

   3. WORLD PBR PROMOTION — and the draw-call trap it has to dodge.
      core/batch.js merges the entire static city shell into a handful
      of meshes that share a handful of white vertex-colour
      MeshLambertMaterials. Lambert cannot do roughness, cannot do
      metalness, cannot take a normal map and, in r128, cannot see an
      environment map at all — which is why the world reads as
      construction paper. We promote the BATCHER'S OWN OUTPUT materials
      to MeshStandardMaterial *after* the merge has happened. That is
      the whole trick: the merge set, the vertex buffers and the draw
      call count are bit-for-bit unchanged, and the number of materials
      we touch is single digits, but every merged surface in the world
      gains energy-conserving shading plus real environment light.

   4. IN-MATERIAL DETAIL + CONTACT AO. The promoted materials carry an
      onBeforeCompile that adds (a) a world-space projected micro normal
      map — merged geometry's UVs are per-box and useless for tiling, so
      the detail is projected from WORLD position onto the dominant axis,
      which is exact for an axis-aligned box city and costs one texture
      fetch — and (b) an ambient-occlusion approximation that darkens
      only the INDIRECT terms near the ground and on down-facing
      surfaces. That contact darkening at the base of every wall is the
      single strongest "this object is really standing there" cue
      available without a real AO pass.

   5. ENVIRONMENT REACH. CBZ.ENV (world/carfx.js's PMREM) was scoped to
      vehicles. Everything Standard in the world now gets it, and any
      other module can opt a material in with CBZ.gfxRegisterPbr(mat).

   Everything here is behind a CBZ.CONFIG flag and gated by the quality
   tier table in core/quality.js (CBZ.gfxTier). Tier 0 receives NONE of
   it and stays exactly as cheap as it has always been.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  CBZ.CONFIG = CBZ.CONFIG || {};

  // GFX_WORLD_PBR — promote the batcher's merged output materials to
  // MeshStandardMaterial (+ env light). Flip false (or ?cfg_GFX_WORLD_PBR=0)
  // and the merged world stays exactly the Lambert it is today.
  if (CBZ.CONFIG.GFX_WORLD_PBR == null) CBZ.CONFIG.GFX_WORLD_PBR = true;
  // GFX_WORLD_DETAIL — world-space projected micro normal map on promoted
  // materials. Costs one texture fetch per fragment on merged geometry.
  if (CBZ.CONFIG.GFX_WORLD_DETAIL == null) CBZ.CONFIG.GFX_WORLD_DETAIL = true;
  // GFX_CONTACT_AO — indirect-only ambient occlusion approximation (ground
  // contact + down-facing crevice darkening) on promoted materials.
  if (CBZ.CONFIG.GFX_CONTACT_AO == null) CBZ.CONFIG.GFX_CONTACT_AO = true;
  // GFX_ENV_WORLD — extend CBZ.ENV past vehicles to every Standard material.
  if (CBZ.CONFIG.GFX_ENV_WORLD == null) CBZ.CONFIG.GFX_ENV_WORLD = true;
  // GFX_AUTO_EXPOSURE — day/night eye adaptation on toneMappingExposure.
  if (CBZ.CONFIG.GFX_AUTO_EXPOSURE == null) CBZ.CONFIG.GFX_AUTO_EXPOSURE = true;
  // GFX_TIGHT_SHADOWS — let the quality tier own the city shadow frustum
  // half-size (see the GFX table in core/quality.js). Off = whatever the
  // mode override set (city/mode.js's hard-coded 190).
  if (CBZ.CONFIG.GFX_TIGHT_SHADOWS == null) CBZ.CONFIG.GFX_TIGHT_SHADOWS = true;
  // Detail-normal projection scale, in tiles per world metre, and strength.
  // 2026-09-05: was 0.42 / 0.55 with the CONCRETE author — pores and grit
  // every 0.42 m on everything, i.e. sandpaper on a painted beam at the high
  // tier and nothing at the low one (owner: "at fastest and low res it's
  // perfect, at high res it looks like sandpaper"). The map is now the
  // grit-free `detail` author (world/textures_surface.js), one tile per
  // 1.6 m, at a third of the strength.
  if (CBZ.CONFIG.GFX_DETAIL_SCALE == null) CBZ.CONFIG.GFX_DETAIL_SCALE = 0.62;
  if (CBZ.CONFIG.GFX_DETAIL_STRENGTH == null) CBZ.CONFIG.GFX_DETAIL_STRENGTH = 0.30;

  function tier() { return CBZ.gfxTier || {}; }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  /* =================================================================
     A. MATERIAL TWIN SYNC (world/materials.js's cmat PBR path)
     ================================================================= */

  // CBZ.cmat() hands out a Lambert and a Standard body for every cache key,
  // each pointing at the other through `_cbzTwin`. Walking the scene and
  // flipping mesh.material between them is what lets us (a) present the
  // batcher with the exact Lambert world it has always merged, and (b) drop
  // the whole world back to Lambert instantly when the tier falls.
  function wantTwins() {
    return !!(CBZ.CONFIG.GFX_PBR_MATERIALS && tier().pbr && CBZ.gfxPbrArmed);
  }

  function swapMaterial(o, wantPbr) {
    const m = o.material;
    if (!m) return;
    if (Array.isArray(m)) {
      for (let i = 0; i < m.length; i++) {
        const e = m[i];
        if (e && e._cbzTwin && !!e._cbzPbr !== wantPbr) m[i] = e._cbzTwin;
      }
      return;
    }
    if (m._cbzTwin && !!m._cbzPbr !== wantPbr) o.material = m._cbzTwin;
  }

  // (the same, and it may stop between two of the root's own parts: config.js CBZ.steps)
  function* swapTreeSteps(root, wantPbr) {
    if (!root || !root.traverse) return;
    const one = function (o) { if (o.material) swapMaterial(o, wantPbr); }, tired = CBZ.pacer();
    one(root);
    for (const c of root.children.slice()) { c.traverse(one); if (tired()) { yield; tired(true); } }
  }
  function swapTree(root, wantPbr) {
    if (!root || !root.traverse) return 0;
    let n = 0;
    root.traverse(function (o) { if (o.material) { swapMaterial(o, wantPbr); n++; } });
    return n;
  }

  // Public: re-sync the whole scene's shared materials to the live tier.
  let synced = null;                     // which of the two the scene wears since the last walk
  CBZ.gfxSyncMaterials = function (force) {
    const want = force != null ? !!force : wantTwins();
    synced = want;
    swapTree(CBZ.scene, want);
    if (CBZ.prisonRoot) swapTree(CBZ.prisonRoot, want);
    return want;
  };

  /* =================================================================
     B. MERGED-WORLD PBR PROMOTION  (the draw-call-safe half)
     ================================================================= */

  // srcLambert -> promoted Standard. One entry per batcher output class, so
  // the ENTIRE merged city typically costs 2-4 promoted materials.
  const promoted = new Map();
  // Every merged mesh we touched, held weakly so freed streamed chunks never
  // leak forever, and compacted on sweep.
  const promotedMeshes = [];
  const okWR = typeof WeakRef === "function";

  let detailTex = null;
  function getDetailTex() {
    if (detailTex !== null) return detailTex;
    if (!CBZ.CONFIG.GFX_WORLD_DETAIL || !tier().normals || !CBZ.surfaceMaps) { detailTex = false; return false; }
    // repeat:1 — we sample this texture with our OWN world-projected UVs, so
    // three's uv-transform (texture.repeat/offset) never applies to it.
    const maps = CBZ.surfaceMaps("detail", { repeat: 1 });
    detailTex = (maps && maps.normalMap) || false;
    return detailTex;
  }

  function installShader(mat) {
    worldShader(mat);
    if (mat._cbzWallSkin && CBZ.wallSkin) CBZ.wallSkin.wear(mat);        // a building's walls: brick, stone, concrete (core/wallskin.js)
    return mat;
  }
  function worldShader(mat) {
    const tex = getDetailTex();
    const wantDetail = !!tex;
    const wantAO = !!(CBZ.CONFIG.GFX_CONTACT_AO);
    if (!wantDetail && !wantAO) {
      mat.onBeforeCompile = THREE.Material.prototype.onBeforeCompile;
      mat.customProgramCacheKey = THREE.Material.prototype.customProgramCacheKey;
      return mat;
    }

    const cacheKey = "cbzWorldPbr:" + (wantDetail ? 1 : 0) + ":" + (wantAO ? 1 : 0);
    mat.customProgramCacheKey = function () { return cacheKey; };
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.cbzDetail = { value: tex || null };
      sh.uniforms.cbzDetailScale = { value: +CBZ.CONFIG.GFX_DETAIL_SCALE || 0.42 };
      sh.uniforms.cbzDetailStrength = { value: +CBZ.CONFIG.GFX_DETAIL_STRENGTH || 0.55 };
      sh.uniforms.cbzAoHeight = { value: 2.6 };
      sh.uniforms.cbzAoStrength = { value: 0.34 };

      // ---- vertex: publish world position + world normal ------------------
      // Merged meshes are plain, un-instanced, un-skinned children of the city
      // root, so modelMatrix is the whole story here (unlike the global fog
      // patch in core/renderer.js, which must survive instancing and therefore
      // reconstructs world space from mvPosition instead).
      // EVERY anchor is verified before anything downstream is emitted: a
      // fragment shader that READS a varying its vertex partner never WROTE
      // is the one failure mode here that is not visibly obvious, so if any
      // chunk name ever moves we bail out and ship the plain promoted material
      // instead of a subtly wrong one.
      const vSrc = sh.vertexShader, fSrc = sh.fragmentShader;
      if (vSrc.indexOf("#include <common>") < 0 ||
          vSrc.indexOf("#include <project_vertex>") < 0 ||
          fSrc.indexOf("#include <common>") < 0) return;

      sh.vertexShader = vSrc
        .replace("#include <common>",
          "#include <common>\nvarying vec3 cbzWPos;\nvarying vec3 cbzWNrm;")
        .replace("#include <project_vertex>",
          "#include <project_vertex>\n" +
          "  cbzWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n" +
          // `normal` (the raw attribute) rather than `objectNormal`: both are
          // in scope here, but the attribute is declared by three's own vertex
          // prefix on every non-raw shader, so this survives any future
          // re-ordering of the normal chunks.
          "  cbzWNrm = normalize( mat3( modelMatrix ) * normal );");

      sh.fragmentShader = fSrc.replace("#include <common>",
        "#include <common>\n" +
        "varying vec3 cbzWPos;\nvarying vec3 cbzWNrm;\n" +
        "uniform sampler2D cbzDetail;\nuniform float cbzDetailScale;\n" +
        "uniform float cbzDetailStrength;\nuniform float cbzAoHeight;\nuniform float cbzAoStrength;");

      if (wantDetail && sh.fragmentShader.indexOf("#include <normal_fragment_maps>") >= 0) {
        // DOMINANT-AXIS world projection, faded smoothly over 35..110 m so
        // distant geometry pays no detail-normal fetch or specular shimmer.
        sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_maps>",
          "#include <normal_fragment_maps>\n" +
          "  {\n" +
          "    float cbzDetFade = 1.0 - smoothstep( 35.0, 110.0, length( vViewPosition ) );\n" +
          "    if ( cbzDetFade > 0.001 ) {\n" +
          "      vec3 cbzA = abs( cbzWNrm );\n" +
          "      bool cbzUp = ( cbzA.y >= cbzA.x && cbzA.y >= cbzA.z );\n" +
          "      bool cbzSideX = ( !cbzUp && cbzA.x >= cbzA.z );\n" +
          "      vec2 cbzUV = cbzUp ? cbzWPos.xz : ( cbzSideX ? cbzWPos.zy : cbzWPos.xy );\n" +
          "      vec3 cbzN = texture2D( cbzDetail, cbzUV * cbzDetailScale ).xyz * 2.0 - 1.0;\n" +
          "      vec3 cbzOff = cbzUp ? vec3( cbzN.x, 0.0, cbzN.y )\n" +
          "                  : ( cbzSideX ? vec3( 0.0, cbzN.y, cbzN.x ) : vec3( cbzN.x, cbzN.y, 0.0 ) );\n" +
          "      vec3 cbzPert = normalize( cbzWNrm + cbzOff * ( cbzDetailStrength * cbzDetFade ) );\n" +
          "      normal = normalize( normal + mat3( viewMatrix ) * ( cbzPert - cbzWNrm ) );\n" +
          "    }\n" +
          "  }");
      }

      if (wantAO && sh.fragmentShader.indexOf("#include <aomap_fragment>") >= 0) {
        // Occlude ONLY the indirect terms — that is what ambient occlusion
        // physically is, using Lagarde/r187 specular occlusion on IBL specular.
        sh.fragmentShader = sh.fragmentShader.replace("#include <aomap_fragment>",
          "#include <aomap_fragment>\n" +
          "  {\n" +
          "    float cbzGround = mix( 1.0 - cbzAoStrength, 1.0, saturate( cbzWPos.y / cbzAoHeight ) );\n" +
          "    float cbzFace = mix( 1.0 - cbzAoStrength * 0.55, 1.0, saturate( cbzWNrm.y * 0.5 + 0.75 ) );\n" +
          "    float cbzAo = cbzGround * cbzFace;\n" +
          "    reflectedLight.indirectDiffuse *= cbzAo;\n" +
          "    #ifdef STANDARD\n" +
          "      reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), cbzAo, material.roughness );\n" +
          "    #else\n" +
          "      reflectedLight.indirectSpecular *= cbzAo;\n" +
          "    #endif\n" +
          "  }");
      }
    };
    return mat;
  }

  function promoteMat(src) {
    let out = promoted.get(src);
    if (out) return out;
    out = new THREE.MeshStandardMaterial({
      color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
      vertexColors: !!src.vertexColors,
      side: src.side,
      fog: src.fog,
      transparent: !!src.transparent,
      opacity: src.opacity != null ? src.opacity : 1,
      // A city is overwhelmingly rough dielectric. The point of the promotion
      // is the environment term and the specular falloff, not gloss.
      roughness: 0.88,
      metalness: 0.03,
      envMap: envOn() ? envTex() : null,
      envMapIntensity: 0.50,
    });
    out._shared = true;
    out._cbzPbr = true;
    out._cbzPromoted = true;
    out._cbzWallSkin = !!src._cbzWallSkin;
    installShader(out);
    promoted.set(src, out);
    registerPbr(out);
    return out;
  }

  function worldPbrOn() {
    return !!(CBZ.CONFIG.GFX_WORLD_PBR && tier().pbr);
  }

  // Promote (or demote) every merged mesh under `root`. batch.js names its
  // output "batch-wall" / "batch-inert" — that name IS the contract here, and
  // it is checked rather than assumed so a non-merged mesh can never be caught.
  function promoteMerged(root, on) {
    if (!root || !root.traverse) return 0;
    let n = 0;
    root.traverse(function (o) {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      if (o.name !== "batch-wall" && o.name !== "batch-inert") return;
      if (on) {
        if (o.material._cbzPromoted) return;
        const known = !!(o.userData && o.userData._cbzMergeSrc);
        const src = known ? o.userData._cbzMergeSrc : o.material;
        o.userData._cbzMergeSrc = src;
        o.material = promoteMat(src);
        if (!known) promotedMeshes.push(okWR ? new WeakRef(o) : o);   // never double-register on re-promote
        n++;
      } else if (o.material._cbzPromoted && o.userData._cbzMergeSrc) {
        o.material = o.userData._cbzMergeSrc;
        n++;
      }
    });
    return n;
  }

  function refreshPromotion() {
    const on = worldPbrOn();
    // meshes we already know about (compact dead WeakRefs as we sweep)
    let live = 0;
    for (let i = 0; i < promotedMeshes.length; i++) {
      const ref = promotedMeshes[i];
      const o = (ref && typeof ref.deref === "function") ? ref.deref() : ref;
      if (!o) continue;
      promotedMeshes[live++] = ref;
      const src = o.userData && o.userData._cbzMergeSrc;
      if (!src) continue;
      if (on && !o.material._cbzPromoted) o.material = promoteMat(src);
      else if (!on && o.material._cbzPromoted) o.material = src;
    }
    promotedMeshes.length = live;
    // and any root that has been batched since
    if (on) {
      if (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) promoteMerged(CBZ.city.arena.root, true);
      if (CBZ.prisonRoot) promoteMerged(CBZ.prisonRoot, true);
      promoteMerged(CBZ.scene, true);
    }
  }

  /* ---- the batch protocol wrap ----------------------------------------
     Present the batcher with a pure-Lambert world (so mergeableKeyV2's
     "Standard/Phong keep their look" rejection can never fire on a material
     that used to merge), then promote the merge OUTPUT and restore the
     Standard twins on the meshes that survived un-merged. Net effect on the
     merge set and on the draw-call count: exactly zero. */
  const _origBatchUnder = CBZ.batchStaticUnder;
  if (typeof _origBatchUnder === "function") {
    // (late: core/batch.js's late form. The same protocol over the subtrees
    // it walks and the merged meshes it returns, not over the whole root: a
    // late call's root is the city.)
    CBZ.batchStaticUnder = CBZ.steps(function* (root, late) {          // (it may stop where the batcher may: config.js CBZ.steps)
      const walked = late && late.tops ? late.tops : [root];
      for (let i = 0; i < walked.length; i++) yield* swapTreeSteps(walked[i], false);
      yield;
      let r = null;
      try { r = yield* CBZ.stepped(_origBatchUnder, this, [root, late]); }
      finally {
        if (!late) promoteMerged(root, worldPbrOn());
        else if (worldPbrOn() && r && r.made) for (let i = 0; i < r.made.length; i++) promoteMerged(r.made[i], true);
        for (let i = 0; i < walked.length; i++) yield* swapTreeSteps(walked[i], wantTwins());
      }
      return r;
    });
  }

  // batch.js's own window-load pass holds a direct reference to its internal
  // runOnce, so it cannot be wrapped — we simply register AFTER it (listeners
  // fire in registration order) and do the promotion/arming pass there.
  function afterLoadBatch() {
    CBZ.gfxPbrArmed = true;            // cmat may hand out Standard twins now
    promoteMerged(CBZ.scene, worldPbrOn());
    if (CBZ.prisonRoot) promoteMerged(CBZ.prisonRoot, worldPbrOn());
    CBZ.gfxSyncMaterials();
    envBackfill();
    if (CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(true);
  }
  // (registered at the very bottom of this file — afterLoadBatch reaches state
  //  declared further down, and the "already complete" branch would otherwise
  //  run it before those declarations were initialised.)

  /* =================================================================
     C. ENVIRONMENT REACH
     ================================================================= */

  /* (held WEAKLY: this list only keeps their envMap in step with the sky's.
     A material an island built (world/disaster_arena.js's volcano skin, its
     onBeforeCompile a closure over the island build's whole scope) held
     here strongly kept that island, every array of it, alive for the
     session after it was dropped: ~235 MB a visited island on a phone.) */
  const pbrClients = [];          // WeakRef<Material>
  const pbrSeen = new WeakSet();

  /* THE ENVIRONMENT FOLLOWS THE SKY. CBZ.ENV is ONE PMREM of a fixed
     daylight gradient (world/carfx.js), and every Standard material in the
     world reads it at a constant envMapIntensity. So at midnight the whole
     city was still lit by a noon-blue sky from every direction: the night
     plate was a blue daytime diorama, and dusk had no warmth in its shade.
     Rebaking the PMREM per frame is not an option, but every lit program
     already receives the hemisphere light's sky colour (colour x intensity,
     written by the day clock each frame), and that IS the sky's brightness
     and hue. The IBL terms are scaled by it in the shader: 1.0 at any normal
     daylight level (so daytime is untouched in every mode), warm at dusk,
     down to a few percent at night. Zero CPU, no new uniforms.
     THE FEW PERCENT IS NOT A FLOOR UNDER NO SKY AT ALL. The 0.10 minimum kept
     a noon PMREM lighting every Standard surface at ~6% when the sky light
     was zero (the prison's blackout), a grey world with nothing lighting it.
     Only a sky that is effectively OFF (luminance under 1e-5: the isles'
     darkest new-moon night is ~0.002) loses the floor; at or above that the
     curve is the same float as before, in every mode. The city's own dark
     takes the floor away as well (cbzEye.w, core/renderer.js installNightEye:
     zero everywhere else): a parked car in a black field is black. */
  (function envFollowsSky() {
    const SC = THREE.ShaderChunk;
    if (!SC || typeof SC.lights_fragment_maps !== "string" || SC.lights_fragment_maps.indexOf("cbzEnvSky") >= 0) return;
    let src = SC.lights_fragment_maps;
    const r187Irr = "iblIrradiance += getIBLIrradiance(";
    const r187Rad = "radiance += iblRadiance;";
    const r187Cc = "clearcoatRadiance += getIBLRadiance(";
    const r128Irr = "iblIrradiance += getLightProbeIndirectIrradiance(";
    const r128Rad = "radiance += getLightProbeIndirectRadiance(";
    // (declared by core/renderer.js installNightEye, which steps back on a build it does not know)
    const EYE_IN = String(SC.lights_pars_begin).indexOf("uniform float cbzSkyTwice;") >= 0;
    let matched = false;
    if (src.indexOf(r187Irr) >= 0 && src.indexOf(r187Rad) >= 0) {
      src = src.split(r187Irr).join("iblIrradiance += cbzEnvSky * " + (EYE_IN ? "( 1.0 - cbzTwice ) * " : "") + "getIBLIrradiance(");
      src = src.split(r187Rad).join("radiance += cbzEnvSky * iblRadiance;");
      if (src.indexOf(r187Cc) >= 0) {
        src = src.split(r187Cc).join("clearcoatRadiance += cbzEnvSky * getIBLRadiance(");
      }
      matched = true;
    } else if (src.indexOf(r128Irr) >= 0 && src.indexOf(r128Rad) >= 0) {
      src = src.split(r128Irr).join("iblIrradiance += cbzEnvSky * getLightProbeIndirectIrradiance(");
      src = src.split(r128Rad).join("radiance += cbzEnvSky * getLightProbeIndirectRadiance(");
      matched = true;
    }
    if (!matched) return;   // unknown three build: leave it alone
    // (declared by core/renderer.js installNightEye, which steps back on a build it does not know)
    const NIGHT_EYE = String(SC.lights_pars_begin).indexOf("uniform vec4 cbzEye;") >= 0;
    SC.lights_fragment_maps = [
      // (a portrait, an icon, a studio is a scene of its own, with its own lamps and no air in it: all of its sky)
      EYE_IN ? "#ifdef USE_FOG\nfloat cbzTwice = cbzSkyTwice;\n#else\nconst float cbzTwice = 0.0;\n#endif" : "",
      "vec3 cbzEnvSky = vec3( 1.0 );",
      "#if NUM_HEMI_LIGHTS > 0",
      "  {",
      "    vec3 cbzSky = hemisphereLights[ 0 ].skyColor;",
      "    float cbzSkyL = dot( cbzSky, vec3( 0.2126, 0.7152, 0.0722 ) );",
      "    float cbzK = clamp( cbzSkyL" + (EYE_IN ? " * ( 1.0 + 0.6 * cbzTwice )" : "") + " / 0.45, min( 0.10" + (NIGHT_EYE ? " * ( 1.0 - cbzEye.w )" : "") + ", cbzSkyL * 10000.0 ), 1.0 );",
      "    cbzEnvSky = mix( vec3( 1.0 ), cbzSky / max( cbzSkyL, 1e-4 ), 0.35 ) * cbzK;",
      "  }",
      "#endif",
      src,
    ].join("\n");
  })();

  // WHICH environment. There are two producers and they must not fight:
  //   * world/carfx.js bakes CBZ.ENV (a PMREM of a 4-stop canvas gradient) as
  //     soon as a renderer exists — always available, deterministic, no assets.
  //   * city/official_assets.js MAY later load a real HDR and publish it as
  //     scene.environment. That is strictly better lighting, so if it turns
  //     up we adopt it and never overwrite it.
  function envTex() {
    if (CBZ.scene && CBZ.scene.environment) return CBZ.scene.environment;
    return CBZ.ENV || null;
  }
  function envOn() { return !!(CBZ.CONFIG.GFX_ENV_WORLD && tier().env); }

  function registerPbr(mat) {
    if (!mat || pbrSeen.has(mat)) return mat;
    pbrSeen.add(mat);
    pbrClients.push(new WeakRef(mat));
    const e = envOn() ? envTex() : null;
    if (e && "envMap" in mat && !mat.envMap) { mat.envMap = e; mat.needsUpdate = true; }
    return mat;
  }
  // Public: any module with a MeshStandardMaterial can opt into the shared
  // environment + tier management with one call.
  CBZ.gfxRegisterPbr = registerPbr;

  let lastEnv = undefined;
  function envBackfill() {
    const on = envOn();
    // Only ever claim scene.environment when nobody else has: carfx already
    // writes it when it is null, and the HDR loader's write is authoritative.
    if (on && CBZ.scene && CBZ.scene.environment == null && CBZ.ENV) CBZ.scene.environment = CBZ.ENV;
    // Tier gating cannot be done by clearing scene.environment (that would
    // stomp the HDR loader), so the tier gate lives entirely in the per-
    // material envMap + envMapIntensity we control.
    const want = on ? envTex() : null;
    if (want === lastEnv) return !!want;
    lastEnv = want;
    const sync = function (m) {
      if (!m || !("envMap" in m)) return;
      if (m.envMap !== want) { m.envMap = want; m.needsUpdate = true; }
    };
    let live = 0;
    for (let i = 0; i < pbrClients.length; i++) { const m = pbrClients[i].deref(); if (m) { sync(m); pbrClients[live++] = pbrClients[i]; } }
    pbrClients.length = live;
    const twins = CBZ.pbrTwins || [];
    for (let i = 0; i < twins.length; i++) sync(twins[i]);
    return !!want;
  }
  // CBZ.ENV is built lazily by world/carfx.js once a renderer exists, and the
  // optional HDR arrives later still — so this stays registered and simply
  // early-outs on an identity compare once the texture stops changing.
  CBZ.onAlways(1.3, function () { envBackfill(); });

  /* =================================================================
     D. TIER APPLICATION
     ================================================================= */

  function applyTier() {
    const t = tier();
    if (CBZ.setExposure) CBZ.setExposure(t.exposure != null ? t.exposure : 1);
    detailTex = null;                    // re-evaluate against the new tier
    for (const m of promoted.values()) { installShader(m); m.needsUpdate = true; }
    refreshPromotion();
    // (from one plain tier to the next there is nothing to change: the finer body is only handed out in a tier that has it,
    // world/materials.js. On a phone the walk of all the scene was 40 ms in flight, for nothing)
    if (wantTwins() || synced !== false) CBZ.gfxSyncMaterials();
    lastEnv = undefined;                 // force the env gate to re-evaluate
    envBackfill();
    if (CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(true);
  }
  if (CBZ.onQualityChange) CBZ.onQualityChange(applyTier);

  /* =================================================================
     E. THE @94.5 FINALIZER — last word on the light rig
     ================================================================= */

  let expo = 1;
  const _focus = { x: 0, y: 4, z: 0 };

  /* THE EYE IN THE CITY'S DARK. core/lights.js lets the night be as dark as
     the place is (rig.place); this is the person standing in it.

     `dark` is how far the eye has gone over: 0 among lamps, 1 after some
     seconds in a black field. It closes in under half a second when you walk
     into light and opens over EYE_OPEN seconds when you leave it, so the
     street outside a lit shop is BLACK as you step out and then its shapes
     come up. Four things hang on it, and nothing else in the frame:
       lens    the exposure: 0.70 of the noon calibration under the lamps (a
               lamp is a lamp, not a white-out), 1.10 fully open. Never more:
               opened further, a night field turns into a grey day.
       near    the light that lets you see your own body and the ground a few
               steps ahead (CBZ.setNightEye), gone past NEAR metres. Out of a
               lit door it is all but nothing for a second (that is the black
               you step into), half way there by three, all there by six;
               moonlight and lamps replace it.
       rods    colour drains out of what is dark.
       black   the film grade's lifted blue black goes, or "black" is a blue.
     Inside a lit building at night the near light IS the room's own light:
     warm, reaching across a room and no further. */
  const EYE = { dark: 0, r: 0, g: 0, b: 0, r0: 0, r1: 0, cut: 0, rod: 0, black: 0, lens: 1, rough: 0, back: 0 };
  const EYE_OPEN = 7;                    // seconds from lamplight to all you will ever see
  const NEAR_IN = 1.5, NEAR_OUT = 10;    // m past the body: full light to, gone by
  // a phone is looked at in daylight, with a hand over half of it: it keeps
  // more of the near light through the first black beat, and a little more of it
  const NEAR_START = CBZ.isMobileDevice ? 0.22 : 0.10, NEAR_GAIN = CBZ.isMobileDevice ? 1.25 : 1.1;
  const NEAR_COOL = [0.27, 0.31, 0.37], ROOM_WARM = [0.78, 0.68, 0.54];
  const ROOM_LIT = [1.50, 1.34, 1.10];                // under a building's ceiling lights, everywhere in it (core/renderer.js cbzRoom)
  let boom = 0, heldNeed = 0, heldRoom = 0;
  function cityEye(dt, pl) {
    const N = pl.night, room = pl.room;
    const lit = Math.max(pl.lit, room);
    let k = clamp01((lit - 0.05) / 0.45); k = k * k * (3 - 2 * k);
    const want = N * (1 - k);
    dt = dt > 0 ? Math.min(dt, 0.25) : 0;
    if (want < EYE.dark) EYE.dark += (want - EYE.dark) * Math.min(1, dt * 6);
    else EYE.dark = Math.min(want, EYE.dark + dt / EYE_OPEN);
    const D = EYE.dark;
    EYE.lens = 0.94 * (1 - N) + N * (0.70 + 0.40 * D * (1 - 0.4 * pl.moon));
    // moonlight and the town's own glow do the near light's work where there is any
    const up = clamp01((D - 0.10) / 0.75), open = up * up * (3 - 2 * up);          // nothing for the first beat, then it comes
    const need = N * (1 - k) * (1 - 0.4 * pl.moon) * (1 - 0.55 * pl.town) * (NEAR_START + (1 - NEAR_START) * open) * NEAR_GAIN;
    const inR = N * room;
    if (Math.abs(need - heldNeed) > 0.03 || (need === 0) !== (heldNeed === 0)) heldNeed = need;
    if (Math.abs(inR - heldRoom) > 0.03 || (inR === 0) !== (heldRoom === 0)) heldRoom = inR;
    EYE.r = NEAR_COOL[0] * heldNeed + ROOM_WARM[0] * heldRoom;
    EYE.g = NEAR_COOL[1] * heldNeed + ROOM_WARM[1] * heldRoom;
    EYE.b = NEAR_COOL[2] * heldNeed + ROOM_WARM[2] * heldRoom;
    // measured from the lens: the boom behind the body is not part of the reach
    const P = CBZ.player && CBZ.player.pos, C = CBZ.camera && CBZ.camera.position;
    // (held until it has really moved: every new number is written into every
    // program there is, and a boom that breathes would write one a frame)
    const far = P && C ? Math.min(12, Math.hypot(P.x - C.x, P.y + 1.4 - C.y, P.z - C.z)) : 0;
    if (Math.abs(far - boom) > 0.6) boom = far;
    const lift = heldNeed + heldRoom > 0.002;
    EYE.r0 = lift ? boom + NEAR_IN + 4 * room : 0;
    EYE.r1 = lift ? boom + NEAR_OUT + 4 * room : 0;
    // in a building its own light; in the street, that of the lit one you stand before (who is in it is not a black shape)
    EYE.peeked = pl.peek; EYE.also = pl.peeks || null; EYE.box = inR > 0.05 ? pl.box : pl.peek; EYE.lamps = inR > 0.05 ? heldRoom : pl.peek ? N : 0;
    EYE.cut = N;
    EYE.rod = 0.75 * D * (1 - 0.5 * pl.town);
    EYE.black = N * (0.35 + 0.45 * D);
    EYE.rough = 0.72 * N; EYE.back = pl.roof ? 0 : 3 * N;          // a lamp on a road, on paint, on a sign (core/renderer.js cbzLampOn); under a roof a white door is only paint
  }

  /* THE DAYLIGHT PRINT (core/renderer.js CBZ.setDayPrint), the city's days only.
       curve  the longer way up to white, by the open day's own share
              (core/lights.js cityDay): none in the twilight, little under cloud
       vib    colour given back to what is pale, while the sun is up
       low    the haze lit by a low sun: from sunset to some 25 degrees, and
              gone before the moon takes the key (its tint is then the moon's)
     Under a roof the first two go: a room's light is a third of the street's,
     nothing in it is bleached, and a cream wall turned olive. Night has none
     of the three. */
  const PRINT = { curve: 0.55, vib: 0.70, low: 0.85 };
  const _disc = new THREE.Vector3();
  function ramp(a, b, x) { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); }
  function dayPrint(pl) {
    const up = Number.isFinite(CBZ.sunHeight) ? CBZ.sunHeight : 1, open = 1 - pl.cloud;
    const wet = !!(CBZ.cityCameraSubmerged && CBZ.cityCameraSubmerged());
    const low = wet ? 0 : ramp(-0.034, 0.03, up) * (1 - ramp(0.18, 0.42, up)) * open * open;
    const a = Number.isFinite(CBZ.sunAngle) ? CBZ.sunAngle : 1.1;
    _disc.set(Math.cos(a) * 80, Math.sin(a) * 95, -10).normalize();      // (where core/sky.js draws the sun)
    CBZ.setDayPrint(PRINT.curve * pl.day * (1 - 0.7 * pl.cloud), PRINT.vib * ramp(-0.02, 0.25, up) * (1 - pl.inside) * (1 - 0.3 * pl.cloud), PRINT.low * low, _disc, CBZ.sunTint);
  }

  CBZ.onAlways(94.5, function (dt) {
    const rig = CBZ.lightRig;
    const g = CBZ.game;
    const t = tier();

    // ---- city mode: one canonical writer. Re-apply cityFrame after every
    //      mode override so its city-only night grade cannot be clobbered, and
    //      so position/intensity/bounce/shadow focus all come from one owner.
    if (rig && rig.cityFrame && g && g.mode === "city") {
      const P = CBZ.player && CBZ.player.pos;
      rig.cityFrame(P || (CBZ.city && CBZ.city.arena && CBZ.city.arena.center) || _focus);
    }

    // ---- tone-map compensation. The keyframes in core/lights.js are authored
    //      for the filmic curve; if the tone map is switched OFF the same
    //      numbers blow out, so scale back down.
    const gain = (CBZ.toneMappingOn ? (t.lightGain != null ? t.lightGain : 1) : 0.88);
    if (gain !== 1 && CBZ.sun) {
      CBZ.sun.intensity *= gain;
      if (CBZ.hemi) CBZ.hemi.intensity *= gain;
      if (CBZ.bounce) CBZ.bounce.intensity *= gain;
    }

    // ---- bounce fill: aim from the FINAL sun state, at the player.
    if (rig && rig.aimBounce) {
      const P = CBZ.player && CBZ.player.pos;
      if (P) { _focus.x = P.x; _focus.z = P.z; }
      rig.aimBounce(_focus.x, 6, _focus.z);
    }

    // ---- shadow frustum: the quality tier owns the half-size now. Applied
    //      every frame but idempotent (setShadowFrustum early-outs when
    //      nothing changed), which is also what re-tightens the box after
    //      city/mode.js's one-shot widen to 190 on its first city frame.
    if (CBZ.CONFIG.GFX_TIGHT_SHADOWS && rig && rig.setShadowFrustum && g && g.mode === "city" && t.shadowHalf) {
      rig.setShadowFrustum(t.shadowHalf, t.shadowHalf * 2.6 + 40);
    }
    // ---- the shadow grid, last: snap the box onto whole light-space texels
    //      and size the normal bias to the live texel, whatever mode wrote
    //      the sun this frame (core/lights.js stabilizeShadow).
    if (rig && rig.stabilizeShadow) rig.stabilizeShadow();

    // ---- the city's night and the eye in it (cityEye, above) ------------
    const cityOn = !!(g && g.mode === "city" && CBZ.CONFIG.CITY_STREET_REALISM_V1 !== false && rig && rig.place);
    if (cityOn) cityEye(dt, rig.place);
    else { EYE.box = null; EYE.lamps = 0; EYE.dark = 0; EYE.r = EYE.g = EYE.b = EYE.r0 = EYE.r1 = EYE.cut = EYE.rod = EYE.black = EYE.rough = EYE.back = 0; }
    if (CBZ.setNightEye) CBZ.setNightEye(EYE.r, EYE.g, EYE.b, EYE.r0, EYE.r1, EYE.cut, EYE.rod, EYE.rough, EYE.back);
    if (CBZ.setDayPrint) { if (cityOn) dayPrint(rig.place); else CBZ.setDayPrint(0, 0, 0); }
    if (CBZ.setRoomLight) CBZ.setRoomLight(EYE.box, ROOM_LIT[0] * EYE.lamps, ROOM_LIT[1] * EYE.lamps, ROOM_LIT[2] * EYE.lamps, EYE.box && EYE.box === EYE.peeked ? EYE.also : null);
    if (CBZ.setBlackLevel) CBZ.setBlackLevel(Math.max(+CBZ.skyCut || 0, EYE.black));

    // ---- eye adaptation. Slow, bounded, and purely presentational.
    if (CBZ.setExposure && CBZ.CONFIG.GFX_AUTO_EXPOSURE) {
      const day = clamp01(CBZ.dayness != null ? CBZ.dayness : 1);
      // The city's lens is cityEye's: closed down among the lamps, open only
      // where the eye has been in the dark for a while.
      const signedSun = Number(CBZ.sunHeight);
      const deepNight = Number.isFinite(signedSun) ? Math.max(0, Math.min(1, -signedSun)) : (1 - day);
      // THE PRISON DOES NOT GET A NIGHT-VISION LENS either. It opened to 1.18
      // at midnight, lifting the whole lights-out block back toward grey and
      // taking the torch's value with it. The eye still opens through the
      // twilight (blue hour reads), then closes back to the noon calibration
      // as the night deepens: the dark is dark, and lamps are islands.
      // core/lights.js now runs daylight off the real sun height (full day
      // light by ~35 degrees, not only at noon), so the old compensation that
      // opened the lens all afternoon is gone too: the eye holds the noon
      // calibration while the sun is up and opens only through twilight.
      // Survival writes its own light table (@93) and keeps its own curve.
      const survival = g && g.mode === "survival";
      const twi = Number.isFinite(signedSun) ? 1 - clamp01((signedSun + 0.02) / 0.2) : (1 - day);
      const eye = cityOn ? EYE.lens
        : survival ? (1.18 - 0.24 * day)
        : (0.94 + 0.24 * twi * (1 - Math.min(1, deepNight * 3.3)));
      const want = (t.exposure != null ? t.exposure : 1) * eye;
      const rate = dt ? Math.min(1, dt * 0.9) : 1;
      expo += (want - expo) * rate;
      CBZ.setExposure(expo);
    } else if (CBZ.setExposure) {
      CBZ.setExposure(t.exposure != null ? t.exposure : 1);
    }
  });

  /* =================================================================
     F. debug surface (numbers only — no HUD, per HUD doctrine)
     ================================================================= */
  CBZ.gfxStats = function () {
    let livePromoted = 0;
    for (let i = 0; i < promotedMeshes.length; i++) {
      const r = promotedMeshes[i];
      if ((r && typeof r.deref === "function") ? r.deref() : r) promotedMeshes[livePromoted++] = r;
    }
    promotedMeshes.length = livePromoted;
    return {
      toneMapping: !!CBZ.toneMappingOn,
      exposure: CBZ.renderer ? CBZ.renderer.toneMappingExposure : 0,
      tier: CBZ.qualityLevel,
      pbrArmed: !!CBZ.gfxPbrArmed,
      promotedMaterials: promoted.size,
      promotedMeshes: livePromoted,
      pbrTwins: (CBZ.pbrTwins || []).length,
      envReady: !!CBZ.ENV,
      shadowHalf: CBZ.lightRig ? CBZ.lightRig.shadowHalf() : 0,
      shadowTexel: CBZ.shadowFrustumInfo ? CBZ.shadowFrustumInfo().texel : 0,
      eye: EYE,                 // the city's dark (cityEye): adaptation, near light, rods
    };
  };

  /* ---- post-load arming (see section B) --------------------------------
     core/batch.js registers its own window-load handler at parse time and we
     parse after it, so registering here puts us second in the queue: the
     merge has finished by the time afterLoadBatch runs. */
  if (typeof document !== "undefined" && document.readyState === "complete") afterLoadBatch();
  else addEventListener("load", afterLoadBatch, { once: true });
})();

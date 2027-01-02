/* ============================================================
   core/sight.js — WHAT THE CAMERA CAN SEE. One rule for every spawner.

   Owner, 2026-10-11 (iPad, helicopter): "The forest spawns in view, but
   cities don't. I don't like things spawning in view, it's very dumb. You
   can see the bare ground, and then the trees spawn in." And: "this is not
   just the forest, it's a deeper problem with the game logic."

   THE DEEPER PROBLEM. Every system that decided "is this far enough away
   to not exist yet" kept its OWN answer: the streamer a ring of ground fog
   around the player's feet, the backcountry forest a 3.5 km disc, Redhollow
   a 420 m band around the biome centre, farcull the player's position, the
   phone reach pass 1.8x fog below 250 m. None of them knew that the fog
   opens from ~760 m to 4-11 km the moment the eye leaves the ground
   (city/mode.js), so from a helicopter they were all inside the picture.

   THE RULE. There are exactly two distances, both measured from the EYE
   (the camera, not the body: a chase cam, a heli boom or a photo lens is
   where the picture is taken from):

     far     where the scene fog closes for this eye. Ground: the quality
             tier's city fog (CBZ.cityFogFar). Airborne: grows with the eye's
             height, 4200 m skimming roofs to 11 km at 760 m and up (the
             formula moved here from city/mode.js, which now reads it). This
             is the horizon. ANYTHING inside it must already exist, in some
             form that looks like itself.
     detail  how far the full-detail form is kept: the ground fog's end
             (+36 m for its soft edge and the camera boom). On the ground it
             equals `far`, so nothing changes form inside view. In the air,
             `far` outruns it, and whatever stands between the two must be
             drawn by a FAR FORM of the same thing (metro HLOD tiles, which
             carry the far copy of every building in the world; trees:
             world/treelod.js's mid copies and impostors) that crossfades to
             the near form.

   THE AIR AND THE THINGS (2026-12-20). `far` is one number wherever the
   device can stand everything inside it, which is everywhere but a phone
   in the air: there `far` stops at 1800 m (memory: what a group, a pool
   or a builder may keep) while the air has to stay open, or a pilot looks
   at a sheet of fog colour. So the air has its own distance:

     horizon where the scene fog closes for this eye (fog.far; the fog
             starts at `near`). Equal to `far` except on a phone in the
             air, where it opens with the eye's height (THE AIR FROM A
             HEIGHT, below).
             Only what is ALREADY a far form may be drawn out to it: the
             terrain plate and the sea (never culled), the metro far tiles
             and the built world's far copies (city/metro.js), the tree
             impostors (world/treelod.js). They ask `horizon` and
             `horizonReach`. Everything else keeps asking far / reach /
             build, so a farther horizon builds nothing and keeps nothing.

   A system asks:
     CBZ.sight()                     -> { far, horizon, near, detail, reach,
                                          horizonReach, build, camFar,
                                          airborne (in the air, or so high on a
                                          mountain that the haze lies below:
                                          then onHill too), x, y, z (eye),
                                          px, pz (player), eyeOff }
     CBZ.sightSees(x, z, r)          could a thing of radius r at x,z still be
                                     a pixel short of full fog (within reach)?
     CBZ.sightNeedsDetail(x, z, r)   ... inside detail?
     CBZ.sightFade(mat, which, opts) the dithered near/far crossfade (below)
     CBZ.SIGHT_DITHER_GLSL           its screen dither, cbzDither(): the ONE
                                     dither every crossfade uses (treelod.js)
     CBZ.sightAhead(T)               where the body will be after T s of
                                     travel (streamers build there first)
     CBZ.sightU                      the shared fade uniforms (cbzSightEye:
                                     the eye), refreshed every frame by
                                     CBZ.sightPublish().

   Loads right after core/slice.js (THREE is in by then); touches nothing at
   load. Gang City only: the other modes own their fog.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const THREE = window.THREE;

  // ground fog the quality tier pays for (core/quality.js publishes it)
  function groundFar() { const f = +CBZ.cityFogFar; return (f > 0 ? f : 1000); }

  // the fog for an eye at height eyeY (see the derivation that used to live
  // in city/mode.js: Koschmieder haze carries the kilometres, THREE.Fog only
  // closes the world where real air has finished it)
  function airFar(eyeY) {
    const t = Math.max(0, Math.min(1, (eyeY - 60) / 700));
    return 4200 + 6800 * t * t * (3 - 2 * t);
  }
  CBZ.sightAirFar = airFar;

  /* ---- THE AIR FROM A HEIGHT (CBZ.CONFIG.AIR_HORIZON, read on every call) --
     Owner, 2026-12-20, iPhone, from the B-2: the picture is "mostly flat
     white" at ALT 614 and ALT 1286. Measured in the phone world, near-white
     share of the frame below the horizon: 32% at 614 m, 63% at 1286 m, and
     7% / 21% with the fog pushed away. The fog is by VIEW DEPTH and the
     aerial melt (core/renderer.js) takes everything in the last 23% of the
     fog slab to fog colour once the eye is up, so a fog that ends at a
     fixed distance is a ceiling on the eye: the nearest ground a level
     camera has in its frame is 1.5 eye-heights of depth away, so from half
     the fog's end up even that ground is melting, and from two thirds up
     there is none. Two fixed ends did that:

       the phone's 1800 m (commit 69892964). It was put on `far` to stop a
       raised camera building the continent; `build` and the streamer's own
       airborne rules have bounded building since, and what `far` still
       bounds is what a phone DRAWS as itself (farcull's ring, the pools'
       reach). That stays. The air no longer ends there.

       every device's 11 km above 760 m: the same sheet from 5.2 km of
       height up (all of it by 6.4 km), and the aircraft has no ceiling.

     THE RULE. The air closes a fixed number of EYE-HEIGHTS out, so the
     picture is the same at every height: with the end at N heights the
     ground melts between about asin(1 / 0.77 N) and asin(1 / N) under the
     horizon and is fog colour, which is the dome's colour, above that.
       a phone       its AIR ends 8 heights out (AIR_HORIZON), never nearer
                     than the 1800 m it had: unchanged up to 225 m of
                     height, then clear from 9.3 deg under the horizon and
                     sky colour from 7.2 deg, at every height. Up to 300 m
                     the melt still starts inside the 1830 m ring where a
                     phone's groups stop (0.77 x 8 x 297 m), so low flight
                     looks as it did; from there up the far forms are the
                     picture. `far`, `reach` and `build` do not move.
       the others    `far` is still the one number, the 11 km law, but never
                     nearer than 5 heights (AIR_FLOOR): untouched up to
                     2200 m of height, and no longer a ceiling above it.
       all of them   the air ends where the sea does. The sea is a disc of
                     CBZ.SEA_DISC_R (32 km) round the camera (world/
                     water_spec.js), and a pixel of its rim is never nearer
                     than R / k of view depth (k: the lens's corner), so
                     with the air closed by then the rim is fog colour in
                     every frame: 26 km on a portrait phone, 20 km at 16:9.
                     That is the one ceiling left: a level camera keeps its
                     nearest ground out of the melt up to 13 km of height on
                     the phone, 9 km at 16:9.
     CBZ.CONFIG.AIR_HORIZON: absent / true = this rule; a number = the
     phone's heights (A/B 5, 8, 12 in a running world); false or 0 = the
     rule it replaced, exactly. tools/air-horizon-check.mjs is the proof. */
  const PHONE_AIR_FAR = 1800, AIR_FLOOR = 5, AIR_HORIZON = 8;
  function airHeights() {
    const v = CBZ.CONFIG ? CBZ.CONFIG.AIR_HORIZON : null;
    if (v === false || v === 0 || v === "0") return 0;
    return +v > 1 ? +v : AIR_HORIZON;
  }

  const S = { far: 1000, horizon: 1000, near: 160, detail: 1036, reach: 1400, horizonReach: 1400, build: 1400, camFar: 1400, airborne: false, onHill: false, x: 0, y: 0, z: 0, px: 0, pz: 0, eyeOff: 0 };
  let _airSince = 0;

  /* THE AIR OPENS, IT DOES NOT JUMP. "In the air" is a yes or a no (24 m over the ground), and
     with it the haze went from 680 m to 1,800 and more from one frame to the next: a whole
     country stood there at once, and was gone at once on the way down (owner, 2026-12-23, B-2:
     "I NEVER WANT TO SEE SHIT SPAWN IN VIEW"). It takes about two seconds now, both ways, so
     that things come out of the haze and go into it. At once where nobody sees it: behind the
     card, off the game, after a jump of the lens. */
  const OPEN_S = 0.75; let _op = 0, _ox = 0, _oz = 0, _of = 0, _oh = 0;
  function opening(x, z, ground) {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now(), dt = (now - _op) / 1000, G = CBZ.game;
    const still = _op > 0 && dt < 1.5 && Math.abs(x - _ox) + Math.abs(z - _oz) < 300 && !CBZ.cardUp && G && G.state === "playing" && G.mode === "city";
    _op = now; _ox = x; _oz = z;
    // (the ground's own haze, a step of the quality or of the memory watch, is not the air's: only what is over it is eased)
    if (still && (_of > ground + 1 || S.far > ground + 1)) {
      const k = 1 - Math.exp(-dt / OPEN_S), go = function (a, b) { return Math.abs(b - a) < 4 ? b : a + (b - a) * k; };
      S.far = Math.max(ground, go(Math.max(ground, _of), S.far)); S.horizon = Math.max(S.far, go(Math.max(ground, _oh), S.horizon));
    }
    _of = S.far; _oh = S.horizon;
  }

  /* ASKED FOR EVERY CELL AND EVERY JOB (core/citystream.js planTick, core/slice.js: hundreds
     of times a step, 0.3 ms of it at Rivergate), it is worked out once: as long as it is the
     same step, the same eye in the same place with the same lens and the same settings,
     the answer stands. */
  let _st = -1, _fov = 0, _asp = 0, _fog = 0, _cull = 0, _lx = NaN, _ly = NaN, _lz = NaN, _py = NaN, _lm = 0;
  /* IS HE UP IN THE AIR, over `y` metres: in an aircraft, falling out of one, or under a canopy. Whatever is not
     worth building for somebody up there asks THIS, not "is he in an aircraft": he was no longer in one the moment
     he jumped, at 900 m, and fifteen things at once took him for a man standing in the street (rooms, shop fittings,
     the near streets, the people's ways) on top of everything he saw from up there: a phone does not hold both. */
  CBZ.aloft = function (y) {
    const P = CBZ.player, p = P && P.pos;
    return !!(p && (p.y || 0) > (y || 24) && (P._aircraft || CBZ.sight().airborne));
  };
  CBZ.sight = function () {
    const cam = CBZ.camera, P = CBZ.player, pos = P && P.pos;
    const ex = cam ? cam.position.x : (pos ? pos.x : 0);
    const ey = cam ? cam.position.y : (pos ? pos.y : 0);
    const ez = cam ? cam.position.z : (pos ? pos.z : 0);
    const st = CBZ._matrixOwnStamp || 0, fov = cam ? cam.fov : 0, asp = cam ? cam.aspect : 0, lm = (+CBZ.cityDistantLandmarkFar || 0) + (+CBZ.metroViewFar || 0) * 1e6;
    if (st === _st && st > 0 && ex === _lx && ey === _ly && ez === _lz && pos && pos.x === S.px && pos.z === S.pz && pos.y === _py && fov === _fov && asp === _asp &&
        CBZ.cityFogFar === _fog && CBZ.cityCullRadius === _cull && lm === _lm) return S;
    _st = st; _lx = ex; _ly = ey; _lz = ez; _py = pos ? pos.y : NaN; _fov = fov; _asp = asp; _fog = CBZ.cityFogFar; _cull = CBZ.cityCullRadius; _lm = lm;
    S.x = ex; S.y = ey; S.z = ez;
    S.px = pos ? pos.x : ex; S.pz = pos ? pos.z : ez;
    S.eyeOff = Math.hypot(ex - S.px, ez - S.pz);
    // AIRBORNE IS AN ALTITUDE, NOT A VEHICLE: a plane, a heli, a chute, a
    // real freefall, or a lens hung far above a body on the ground.
    // Guard against ungrounded flickers when walking over a high-rise floor
    // sill, stepping into an elevator cab, or during an indoor origin intro
    // (e.g. Executive Floor 50 at y=160 m): require genuine downward velocity
    // so standing/walking indoors at height never blows fog/stream reach to
    // 6+ km and triggers a continent-wide synchronous build stall.
    const chuting = !!(CBZ.cityChuteState && CBZ.cityChuteState());
    const inLift = !!(CBZ.liftPanel && CBZ.liftPanel.isOpen && CBZ.liftPanel.isOpen());
    const inOriginIntro = !!(CBZ.cityOriginIntroActive && CBZ.cityOriginIntroActive());
    const nowMs = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const descending = !!(P && P.vy != null && P.vy < -3);
    if (pos && pos.y > 24 && !P.grounded && !inLift && !inOriginIntro && descending) {
      if (!_airSince) _airSince = nowMs;
    } else {
      _airSince = 0;
    }
    const falling = !!(pos && pos.y > 24 && !P.grounded && !inLift && !inOriginIntro && ((P.vy != null && P.vy < -5) || (_airSince && (nowMs - _airSince) > 450)));
    const lifted = !!(pos && cam && !inOriginIntro && cam.position.y - pos.y > 60);
    /* ONCE OPEN, IT STAYS OPEN WHILE HE IS UP THERE. Thrown out of a wreck he goes UP first, for a second: he was not
       "falling", he had no aircraft any more, and the sea went white to the horizon in the very moment of the crash
       (film air_two_liner, 2026-12-24). In the air is whoever was in the air and has not come down on anything. */
    const still = S.airborne && !!(pos && pos.y > 24 && (!P.grounded || P.dead) && !inLift && !inOriginIntro && pos.y - (CBZ.surfaceTopAt ? Math.max(CBZ.floorAt ? +CBZ.floorAt(pos.x, pos.z) || 0 : 0, +CBZ.surfaceTopAt(pos.x, pos.z, pos.y + 1, 0) || 0) : 0) > 6);
    // On a mountain he stands over the valley's haze as surely as in a plane (Frontier's range: src/frontier/world.js F.height).
    const F = CBZ.frontier, hill = S.airborne ? 70 : 90;
    const summit = !!(pos && F && F.height && pos.y > hill && !inLift && F.height(pos.x, pos.z) > hill - 25);
    const flies = !!(pos && ((pos.y > 24 && (P._aircraft || chuting || falling)) || lifted || still));
    S.airborne = flies || summit;
    S.onHill = summit && !flies;            // (his haze is the plane's; what is beside him is not)
    const g = groundFar();
    const eyeY = Math.max(ey, pos ? pos.y : 0);
    const isPhone = CBZ.deviceClass === "phone";
    // THE FOG IS PLANAR, A DISTANCE TEST IS RADIAL. r128 fogs by view depth
    // (-mvPosition.z), so a thing in the corner of the frame is as hazy as
    // its depth, not its range: it reaches `far` depth at far / cos(the
    // half-diagonal of the lens), which is far x k.
    let k = 1.4;
    if (cam && cam.isPerspectiveCamera) {
      const tv = Math.tan((cam.fov || 60) * Math.PI / 360), th = tv * (cam.aspect || 1.5);
      k = Math.sqrt(1 + tv * tv + th * th);
    }
    // THE AIR FROM A HEIGHT (above): the sea's rim, what a device that
    // stands everything it sees is given, what a phone stands, and its air
    const heights = airHeights();
    const rim = Math.max(11000, (+CBZ.SEA_DISC_R || 0) / k);
    const open = S.airborne ? Math.max(g, heights ? Math.min(rim, Math.max(airFar(eyeY), AIR_FLOOR * eyeY)) : airFar(eyeY)) : g;
    S.far = S.airborne && isPhone ? Math.max(g, Math.min(PHONE_AIR_FAR, open)) : open;
    S.horizon = S.airborne && isPhone && heights ? Math.max(S.far, Math.min(rim, heights * eyeY)) : S.far;
    opening(ex, ez, g);
    // Start scene fog at 54% of fogFar so mid-distance architecture and avenues
    // stay crisp with deep clarity while still saturating cleanly onto fog.color at fogFar.
    S.near = Math.max(140, Math.round(S.horizon * 0.54));
    const cull = (+CBZ.cityCullRadius || 0);
    S.detail = (cull > 0 ? Math.min(g, cull) : g) + 36;
    // `reach` is the range of the fog's end through the lens's corner (k,
    // above): the farthest a pixel still short of full fog can stand.
    // Drop-past tests use it.
    // A raised eye (a roof, a hill road) also thins the height fog along the
    // line of sight (core/renderer.js cbzHaze), so past `far` a pool keeps a
    // trace of contrast that grows with the eye's height: 2 m of range per
    // metre of eye height (the phone reach pass's measured margin).
    S.reach = S.far * k + Math.max(0, ey) * 2;
    // the same range for the air's end: how far a FAR FORM can stand and
    // still be a pixel short of fog colour
    S.horizonReach = S.reach + (S.horizon - S.far) * k;
    /* WHAT WE BUILD (memory & frame-budget policy). `reach` keeps the raised
       eye's haze margin, and while airborne `far` stretches 4-11 km so terrain
       and far HLOD skylines stay crisp to the horizon. Streamed near-detail
       jobs (interiors, street props, local towns, colliders) must NEVER build
       out to 6+ km — terrain, far HLOD skylines, and sea already persist as
       horizon layers past this cap. Capping `build` keeps scene triangles,
       colliders, and RAM bounded on both mobile and desktop without popping. */
    if (CBZ.isMobileDevice && CBZ.CONFIG && CBZ.CONFIG.PHONE_BUILD_REACH !== false) {
      S.build = S.airborne ? (isPhone ? Math.min(S.reach, 1100) : Math.min(S.reach, 1500)) : S.far * k + 40;
    } else {
      S.build = S.airborne ? Math.min(S.reach, 1650) : Math.min(S.reach, S.far * k + 140);
    }
    // distant landmarks / metro HLOD may ask for projection room past the fog
    const landmarkFar = Math.max(CBZ.cityDistantLandmarkFar || 0, CBZ.metroViewFar || 0);
    S.camFar = S.airborne ? Math.max(7000, S.horizon + 900, landmarkFar) : Math.max(1400, S.horizon + 180, landmarkFar);
    return S;
  };

  // nearest horizontal distance from the eye to a disc
  function eyeDist(x, z, r) { return Math.hypot(x - S.x, z - S.z) - (r || 0); }
  CBZ.sightSees = function (x, z, r) { CBZ.sight(); return eyeDist(x, z, r) < S.reach; };
  CBZ.sightNeedsDetail = function (x, z, r) { CBZ.sight(); return eyeDist(x, z, r) < S.detail; };

  /* ---- how far a thing of `size` metres is still a pixel ----------------
     size x (drawing-buffer height / (2 tan(fov/2))). Street hardware sizes
     its draw range by this. */
  CBZ.sightPixelRange = function (size) {
    let k = 1000;
    const cam = CBZ.camera, cv = CBZ.renderer && CBZ.renderer.domElement;
    if (cam && cam.isPerspectiveCamera && cv && cv.height > 0) k = cv.height / (2 * Math.tan((cam.fov || 60) * Math.PI / 360));
    return size * k;
  };

  /* ---- HOW FAR A THING OF THAT SIZE HAS TO BE DRAWN: until it is two and a half points tall in the picture (not of the
     drawing buffer: a phone's is smaller than its screen, and the eye is no worse for it). A fixed distance for everything
     was a barrier, a garage door and a cart coming out of nowhere fifty metres off. */
  CBZ.sightTo = function (size, px) {
    const w = window.innerWidth || 800, h = window.innerHeight || 800;
    return size * (CBZ.isMobileDevice ? Math.min(w, h) : h) / 1.1547 / (px || 2.5);
  };

  /* ---- could the camera see a thing there right now? --------------------
     For anything that is about to appear, vanish or be moved (a recycled
     car, a despawned group): inside the eye's reach AND on a padded screen
     (the frame plus a margin for the turn the next half second makes).
     Occlusion is not asked: a wall the camera might clear next frame is no
     licence to pop something behind it. y defaults to 1 m over the ground
     at the eye's height. */
  const _sv = THREE ? new THREE.Vector3() : null;
  CBZ.sightCanSee = function (x, y, z, r) {
    CBZ.sight();
    if (eyeDist(x, z, r || 0) > S.reach) return false;
    const cam = CBZ.camera;
    if (!cam || !_sv || !cam.projectionMatrix || !cam.matrixWorldInverse) return true;
    _sv.set(x, y == null ? (CBZ.player && CBZ.player.pos ? CBZ.player.pos.y + 1 : 1) : y, z).project(cam);
    return _sv.z >= -1.05 && _sv.z <= 1.05 && Math.abs(_sv.x) <= 1.3 && Math.abs(_sv.y) <= 1.4;
  };

  /* ---- CAN NOBODY SEE THIS SPOT? ------------------------------------------
     A thing that comes into the world, goes out of it or is changed for another
     while somebody plays (an event, a timer, a distance) asks here, and only then.

       CBZ.unseen(what)        true | false, now
       CBZ.unseen(what, fn)    fn() at once if so, else as soon as it is so.
                               -> a job { done, t: seconds waited, off() }
         in    CBZ.unseen(grp, () => root.add(grp));
         out   CBZ.unseen(grp, () => root.remove(grp));
       what: the thing itself (its box is taken; it need not hang in the world yet,
       its own place is where it will stand), or a spot { x, z, y, r: half its
       width (1), h: its height (2), waited }. A row of things is asked one by one.

     Seen is: in the picture of this player or of a guest (net/networld.js), or close
     enough to him that he only has to turn round (20 m and five times its size, 60 at
     the most). Not seen is: behind the loading card; past the haze; smaller than a
     point of the screen, through a scope too; or every part of it behind something an
     eye does not go through (core/losgrid.js: no fence, no glass), from the lens and
     from his head. While one waits "close" shrinks, in twenty seconds, to a few metres:
     then he need only look the other way.

     IT CAN TAKE FOR EVER: he stands there and looks at it. What the play needs comes
     another way as well, carried in by somebody (city/president_public.js, the gate),
     and whoever throws his world away calls off(). */
  const UJ = [], _ub = THREE ? new THREE.Box3() : null, _uc = THREE ? new THREE.Box3() : null, _uv = THREE ? new THREE.Vector3() : null, _ud = THREE ? new THREE.Vector3() : null;
  let _ur = null, _ut = 0;
  function spotOf(w) {
    if (w.isObject3D) {
      // (a pool by where its copies stand: three's own box of an object, as this game builds it, measures the one shape at the pool's origin)
      _ub.makeEmpty(); w.updateWorldMatrix(true, true);
      w.traverse(function (m) {
        const g = m.geometry; if (!g || !g.attributes || !g.attributes.position) return;
        if (m.isInstancedMesh) { m.computeBoundingBox(); _uc.copy(m.boundingBox); } else { if (!g.boundingBox) g.computeBoundingBox(); _uc.copy(g.boundingBox); }
        if (!_uc.isEmpty()) _ub.union(_uc.applyMatrix4(m.matrixWorld));
      });
      const a = _ub.min, b = _ub.max;
      if (b.x >= a.x && isFinite(a.x + b.x + a.y + b.y + a.z + b.z)) return { x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2, r: Math.hypot(b.x - a.x, b.z - a.z) / 2, h: b.y - a.y };
      w = w.getWorldPosition(_uv);
    }
    return { x: w.x, y: w.y != null ? w.y : CBZ.floorAt ? +CBZ.floorAt(w.x, w.z) || 0 : 0, z: w.z, r: w.r == null ? 1 : w.r, h: w.h == null ? 2 : w.h };
  }
  // all of it behind walls, for an eye there: its foot and its top, every two metres across
  function walled(ex, ey, ez, q) {
    const L = CBZ.losBlockers, dx = q.x - ex, dz = q.z - ez, d = Math.hypot(dx, dz);
    if (!L || !L.length || !CBZ.losCut || d < q.r + 0.5) return false;
    const n = Math.max(1, Math.min(6, Math.ceil(q.r / 2))), R = _ur || (_ur = new THREE.Raycaster());
    for (let i = -n; i <= n; i++) for (let k = 0; k < 2; k++) {
      const a = q.r * i / n; _uv.set(ex, ey, ez); _ud.set(q.x - dz / d * a - ex, q.y + q.h * (k ? 0.08 : 1) - ey, q.z + dx / d * a - ez);
      const l = _ud.length(); R.set(_uv, _ud.multiplyScalar(1 / l)); R.near = 0; R.far = l - 0.05;
      if (!CBZ.losCut(R)) return false;      // (nothing see-through cuts it: core/losgrid.js)
    }
    return true;
  }
  function nobodySees(q, waited) {
    const size = Math.max(2 * q.r, q.h), near = Math.max(q.r + 5, Math.min(60, 20 + 5 * size) * (1 - waited / 20));
    CBZ.sight();
    if (CBZ.netSees && CBZ.netSees(q.x, q.z, near, q.y, S.reach, function (x, y, z) { return walled(x, y, z, q); })) return false;
    const G = CBZ.game, cam = CBZ.camera, st = G && G.state, p = CBZ.player && CBZ.player.pos;
    if (!cam || !_uv || !st || st === "title" || CBZ.cardUp || (st === "playing" && CBZ.openingShot)) return true;
    const d = eyeDist(q.x, q.z, q.r), dp = p ? Math.hypot(q.x - p.x, q.z - p.z) - q.r : d;
    if (d > S.reach || d > CBZ.sightPixelRange(size)) return true;
    // in the lens's own frame: how far ahead, how far off its middle (a scope comes down in a moment: never narrower than the naked eye)
    _uv.set(q.x, q.y + q.h / 2, q.z).applyMatrix4(cam.matrixWorldInverse);
    const z = -_uv.z, R = Math.hypot(q.r, q.h / 2), tv = Math.tan(Math.max(70, cam.fov || 60) * Math.PI / 360) * 1.1;
    if (z - q.r > S.far + 2 * Math.max(0, S.y)) return true;
    const there = z > -R && Math.abs(_uv.x) < z * tv * (cam.aspect || 1.5) + R * 1.3 && Math.abs(_uv.y) < z * tv + R * 1.3;
    if (!there && Math.min(d, dp) > near) return true;
    return walled(S.x, S.y, S.z, q) && (!p || walled(p.x, (p.y || 0) + 1.6, p.z, q));
  }
  function runJob(J) {
    if (!J.fn) return true;
    if (!nobodySees(spotOf(J.what), J.t)) return false;
    const fn = J.fn; J.fn = null; J.done = true;
    try { fn(); } catch (e) { console.error("[unseen]", e); }
    return true;
  }
  CBZ.unseen = function (what, fn) {
    if (!fn) return nobodySees(spotOf(what), what.waited || 0);
    const J = { what: what, fn: fn, t: 0, done: false, off: function () { J.fn = null; } };
    if (!runJob(J)) UJ.push(J);
    return J;
  };
  /* ---- SOMETHING WITH A TIME TO LIVE, AND A LIST WITH A LIMIT ---------------
     A dropped gun after its thirty seconds, the thirteenth scorch mark: gone in front of him, and a fade is no better.

       CBZ.unseenAge(rec, what)     its time is over: may it go now? rec is its own note (asked as often as one likes, answered
                                    twice a second; it waits as a job does, above)
       CBZ.unseenThin(list, cap, where, out, hard)    takes from the list, oldest first, whatever nobody sees until it is down
                                    to cap. If all are seen it may grow to hard (twice the cap), and then the farthest goes.
                                    where(rec): the thing or its spot; out(rec): takes it out of the world (not of the list). */
  /* WHO WAS MADE IN THIS VERY STEP (he may be thrown away again at once: nobody has seen him). Kept here and not on him: the record
     of a person is as long as it may get. With one more field the browser keeps all of them as a dictionary, and every step of the
     game took a third longer (2 Jan 2027). */
  let _madeAt = -1; const _made = [];
  CBZ.madeNow = function (o) { const t = CBZ._matrixOwnStamp || 0; if (t !== _madeAt) { _madeAt = t; _made.length = 0; } _made.push(o); return o; };
  CBZ.isMadeNow = function (o) { return _madeAt === (CBZ._matrixOwnStamp || 0) && _made.indexOf(o) >= 0; };
  let _now = 0, _nth = 0;
  CBZ.unseenAge = function (rec, what) {
    if (rec._goAt > _now) return false;
    if (rec._goT0 == null || _now - rec._goAt > 5) rec._goT0 = _now;
    rec._goAt = _now + 0.45 + (_nth++ % 5) * 0.05;
    return nobodySees(spotOf(what), Math.min(20, _now - rec._goT0));
  };
  CBZ.unseenThin = function (list, cap, where, out, hard) {
    if (list.length <= cap) return;
    for (let i = 0, asked = 0; i < list.length && list.length > cap && asked < 16;) {
      const e = list[i], w = where(e);
      if (!w || (!(e._goAt > _now) && (asked++, CBZ.unseenAge(e, w)))) { list.splice(i, 1); out(e); } else i++;
    }
    CBZ.sight();
    for (const top = hard || 2 * cap; list.length > top;) {
      let k = 0, far = -1;
      // (not the one that came last: it is what he looks at)
      for (let i = 0; i < list.length - 1; i++) { const w = where(list[i]), q = w && w.isObject3D ? w.getWorldPosition(_uv) : w, d = q ? Math.hypot(q.x - S.x, q.z - S.z) : 1e9; if (d > far) { far = d; k = i; } }
      out(list.splice(k, 1)[0]);
    }
  };
  // who waits is asked five times a second, three of them at a time; behind the card all of them
  if (CBZ.onAlways) CBZ.onAlways(94.6, function (dt) {
    _now += dt;
    if (!UJ.length || (_ut += dt) < 0.2) return;
    if (CBZ.game && CBZ.game.state === "playing" && !CBZ.cardUp) for (const J of UJ) J.t += _ut;
    _ut = 0;
    for (let n = CBZ.cardUp ? UJ.length : Math.min(3, UJ.length); n > 0; n--) { const J = UJ.shift(); if (!runJob(J)) UJ.push(J); }
  });

  /* ---- THE CROSSFADE: every near/far hand-over is a dithered fade ------
     Owner + research (2026-10-12): "every near/far switch is a CROSSFADE,
     never a hard cut". A far form and a near form of the same thing both
     cover a place; across a BAND (30 m) round the swap distance each pixel
     is drawn by exactly one of them, chosen by a 4x4 ordered (Bayer)
     threshold on the screen (cbzDither below): the near form keeps a pixel
     whose threshold is at or over the fade t, the far form one under it, so
     the two are complementary (no hole, no double) and the share moves
     smoothly from all-near to all-far across the band. A discard in the fragment
     shader through onBeforeCompile: r128, WebGL1, phones.

       t = clamp((distance from the eye - (swap - band/2)) / band, 0, 1)
       t = max(t, 1 - ready)          ready: is the near form there? (0..1)

     READY is the time half of the fade. A far form whose near form has not
     loaded yet has ready 0: it draws everywhere, up to the camera, so a
     thing still loading is shown as ITS OWN simplified copy, never as
     nothing. When the near form arrives its owner ramps ready to 1 over half
     a second and the two dissolve into each other; when it leaves, ready
     drops to 0 at once (the far form is whole the same frame).

     CBZ.sightFade(mat, which, opts)   which "near" | "far"; opts:
       anchor   "world" (each pixel by its own ground position: a big merged
                tile), "instance" (each instance by its root: a scatter) or
                "object" (each mesh by its origin). Default "world".
       swap     a uniform {value} with the swap distance (metres from the
                eye); default the shared `detail` ring (CBZ.sightU.cbzSightSwap)
       band     a uniform {value}: over how many metres (default BAND below)
       ball     true: metres through the air, not over the ground (what flies
                over a wood is as far from the trees below as it is high)
       ready    a uniform {value} 0..1 for this material (default 1)
       readyMap { map: uniform(texture), size: uniform(vec2), attr } a per-
                building ready read from a texture by a vertex attribute id
                (r = ready, g > 0.5 = gone: never drawn). city/metro.js's far
                form of the built world uses it.
       cover    true: the far form wins the depth test against a coplanar
                near form (polygon offset), so it can dissolve OVER a near
                form that is not itself dithered (a building shell is a
                hundred materials; its far copy is one).
     CBZ.sightFadeT(d, swap) is the same t on the CPU, and
     CBZ.SIGHT_FADE_BAND the band, for owners deciding what to draw. */
  const BAND = 30;
  CBZ.SIGHT_FADE_BAND = BAND;
  const U = CBZ.sightU = {
    cbzSightEye: { value: THREE ? new THREE.Vector3() : { x: 0, y: 0, z: 0 } },
    cbzSightSwap: { value: 1036 },
    cbzSightBand: { value: BAND },
  };
  const ONE = { value: 1 };
  CBZ.sightFadeT = function (d, swap) {
    const s = swap == null ? S.detail : swap;
    return Math.max(0, Math.min(1, (d - (s - BAND / 2)) / BAND));
  };

  /* ---- WHERE THE BODY IS GOING (streaming ahead) ------------------------
     The body's ground velocity, measured on GAME time (dt clamped like the
     game's: a phone at 20 fps moving a car at 30 m/s reads 30 m/s), smoothed
     over ~half a second; a jump of more than 400 m (a teleport) resets it.
     CBZ.sightAhead(T) -> { x, z, lead, hx, hz, speed }: where the body will
     be after T seconds of travel, capped (450 m on the ground, 2 km in the
     air: a plane at 200 m/s). Every streamer reads this one answer. */
  const MV = { t: 0, wall: 0, x: 0, z: 0, at: 0, has: false };
  S.vx = 0; S.vz = 0; S.speed = 0; S.hx = 0; S.hz = 0;
  function track() {
    const P = CBZ.player, pos = P && P.pos;
    if (!pos) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const step = MV.wall ? Math.min(0.05, Math.max(0, (now - MV.wall) / 1000)) : 0;
    MV.wall = now; MV.t += step;
    if (!MV.has) { MV.has = true; MV.x = pos.x; MV.z = pos.z; MV.at = MV.t; return; }
    const dt = MV.t - MV.at;
    if (dt < 0.1) return;
    const dx = pos.x - MV.x, dz = pos.z - MV.z, d = Math.hypot(dx, dz);
    MV.x = pos.x; MV.z = pos.z; MV.at = MV.t;
    if (d > 400) { S.vx = S.vz = S.speed = 0; return; }
    const k = Math.min(1, dt / 0.5);
    S.vx += (dx / dt - S.vx) * k; S.vz += (dz / dt - S.vz) * k;
    S.speed = Math.hypot(S.vx, S.vz);
    if (S.speed > 0.5) { S.hx = S.vx / S.speed; S.hz = S.vz / S.speed; }
  }
  const AHEAD = { x: 0, z: 0, lead: 0, hx: 0, hz: 0, speed: 0 };
  CBZ.sightAhead = function (T) {
    const lead = S.speed > 3 ? Math.min(S.airborne ? 2000 : 450, S.speed * (T == null ? 6 : T)) : 0;
    AHEAD.hx = S.hx; AHEAD.hz = S.hz; AHEAD.speed = S.speed; AHEAD.lead = lead;
    AHEAD.x = S.px + S.hx * lead; AHEAD.z = S.pz + S.hz * lead;
    return AHEAD;
  };

  /* NOTHING DISSOLVES IN THE OPENING SHOT. Whoever hands a far form over to its near one does it point by point, half a second
     long. Eighty-four houses round the stop where a game begins (the White House across the road among them) did it all at once,
     in the first picture after the loading card: their owners look round every 0.4 s, and had not while it was up. So the card's
     time and the first pictures after it count as unseen: what has come by then is simply there. */
  let _open = 0;
  CBZ.openingShot = true;
  CBZ.sightPublish = function () {
    _open = CBZ.cardUp || !CBZ.game || CBZ.game.state !== "playing" ? 0 : _open + 1; CBZ.openingShot = _open < 5;
    _softF = -1;
    CBZ.sight();
    track();
    const e = U.cbzSightEye.value;
    if (e.set) e.set(S.x, S.y, S.z); else { e.x = S.x; e.y = S.y; e.z = S.z; }
    U.cbzSightSwap.value = S.detail;
    return S;
  };

  /* THE DITHER: a 4x4 ordered (Bayer) threshold per screen pixel, 16
     levels in [0, 1), centred in its step (no arrays: GLSL ES 1.0). A form
     KEEPS a pixel whose cbzDither falls in its keep window [lo, hi); the
     forms either side of a seam use complementary windows (near [t, 1),
     far [0, t)), so every pixel is drawn by exactly one of them. Every
     crossfade in the game calls this one function (world/treelod.js's
     bands too: CBZ.SIGHT_DITHER_GLSL). */
  const GLSL_DITHER = [
    "",
    "#ifndef CBZ_DITHER",                       // (a material may have two reasons to dissolve: its haze and its far form)
    "#define CBZ_DITHER",
    "float cbzBayer2( vec2 a ) { a = floor( a ); return fract( a.x * 0.5 + a.y * a.y * 0.75 ); }",
    "float cbzDither( vec2 p ) { return cbzBayer2( 0.5 * p ) * 0.25 + cbzBayer2( p ) + 0.03125; }",
    "#endif",
    "",
  ].join("\n");
  CBZ.SIGHT_DITHER_GLSL = GLSL_DITHER;
  /* A POOL THAT IS NOT DRAWN PAST A DISTANCE (userData.drawDist) DISSOLVES BEFORE IT.
     Lamps, signs, sills, benches: each was there whole at one metre and gone at the next, eight or
     fifty pixels tall ("I hate how trees spawn in view find all things like this and fix"). Now each
     INSTANCE goes by its own distance to the eye, in the game's one dither, over the last quarter of
     the way: whole at SOFT_FROM of its distance, gone at all of it. It costs nothing that was not
     drawn before, for the end is where it was.
       CBZ.softEdge(mat)              the pool's material (once, before it is first drawn). One of three's
                                      own, or one that keeps <project_vertex> and <clipping_planes_fragment>
       CBZ.softGlsl(root, l)          the vertex half for a shader that places its things itself
       userData.softEnd = 320         the same end, said by whoever leaves out whole cells past it (core/farcull.js)
       userData.drawAir = [y0, y1, groundY]    heights relative to optional groundY. Above y1 it is gone: its distance draws in from afar while the eye rises
                                      from y0, and all the way there it thins, near and far alike: what lies straight
                                      below was whole to 400 m and gone twenty metres higher
       userData.packFar = 1           a building's fittings: they end where it stands as its far copy (CBZ.fitFar)
       CBZ.endOf(o)                   where this pool ends for the eye as it stands now (whole metres; 0: nowhere). What is
                                      behind the point is the share of it that is gone at any distance
     The number itself reaches the shader a draw at a time (tools/three/build.mjs, __cbzSoft). */
  const SOFT_FROM = CBZ.SOFT_FROM = 0.75, _soft = new Float32Array(4), _softZero = new Float32Array(4);
  let _softF = -1, _softCam = null, _softY = 0;
  function softSync() {
    const cam = CBZ.camera;
    if (!cam) { _softCam = null; return false; }
    const rf = CBZ.renderer && CBZ.renderer.info && CBZ.renderer.info.render ? CBZ.renderer.info.render.frame : -1;
    if (cam !== _softCam || rf < 0 || rf !== _softF) {
      const c = cam.matrixWorld.elements;
      _soft[0] = c[12]; _soft[1] = _softY = c[13]; _soft[2] = c[14];
      _softCam = cam; _softF = rf;
    }
    return true;
  }
  self.__cbzSoft = function (o) {
    const u = o.userData;
    // Packed draws store the fade distance per instance in r3.w. They still need the camera position.
    if (!u || (!u.packLets && !u.drawDist && !u.softEnd && !u.packFar && !u.drawAir)) return _softZero;
    softSync();
    _soft[3] = CBZ.endOf(o);
    return _soft;
  };
  /* NOTHING ENDS WHERE IT CAN STILL BE SEEN. Every kind of thing had a distance of its own, put down by whoever built it: a lamp
     post ended at 274 m eleven points tall, a dumpster at 246, roof plant at 87, a camera's arm at 99, each dissolving in as
     one came. The number in userData.drawDist is a wish: the pool goes on at least until one of it is a point across, or the
     fog has it. How big one is: the middle one of its three measures times the longest (a mast's arm is long and thin, a sign
     flat), its largest copy counting. userData.inside: a room's own things, behind a wall or a painted window: as the owner says.
       CBZ.drawEnd(o)                 userData.drawDist, or farther (0: it has none) */
  const _bs = THREE ? new THREE.Vector3() : null, _ends = new WeakMap();
  let _endK = 0, _endF = 0, _endT = -1e9;
  function endSize(o) {
    let e = _ends.get(o); const g = o.geometry, M = o.instanceMatrix, n = o.isInstancedMesh ? o.count | 0 : 1;
    if (e && e.g === g && e.n === n && (e.w > 3 || !M || e.v === M.version)) return e.s;
    if (!e) _ends.set(o, e = { g: null, n: 0, v: 0, s: 0, w: 0 }); else if (M && e.v !== M.version) e.w++;      // (written over and over: things that move, and their size does not)
    e.g = g; e.n = n; e.v = M ? M.version : 0;
    if (!g || !g.attributes.position) return e.s; if (!g.boundingBox) { if (!g.attributes.position.array) return e.s; g.computeBoundingBox(); }
    g.boundingBox.getSize(_bs); let x = 1, y = 1, z = 1;
    if (o.isInstancedMesh) { const a = M && (CBZ.held && CBZ.held.peek(M) || M.array); if (!a || !n || a.length < 16) return e.s; x = y = z = 0; const step = Math.max(1, n >> 5); for (let i = 0; i < n; i += step) { const q = i * 16; x = Math.max(x, Math.hypot(a[q], a[q + 1], a[q + 2])); y = Math.max(y, Math.hypot(a[q + 4], a[q + 5], a[q + 6])); z = Math.max(z, Math.hypot(a[q + 8], a[q + 9], a[q + 10])); } }
    x *= _bs.x; y *= _bs.y; z *= _bs.z; const hi = Math.max(x, y, z), lo = Math.min(x, y, z), mid = x + y + z - hi - lo;
    return e.s = Math.sqrt(mid * hi);
  }
  CBZ.drawEnd = function (o) {
    const u = o.userData, d = u ? +u.drawDist : 0; if (!(d > 0)) return 0; if (u.inside) return d;
    const t = CBZ.now || 0; if (Math.abs(t - _endT) > 500 || !_endK) { _endT = t; const f = CBZ.scene && CBZ.scene.fog, c = CBZ.camera; _endF = f && f.far > 0 ? f.far : 0; _endK = (window.innerHeight || 800) / (2 * Math.tan((c && c.fov || 60) * Math.PI / 360)); }
    if (!(_endF > d)) return d;
    return Math.max(d, Math.min(_endF, Math.ceil(endSize(o) * _endK / 16) * 16));
  };
  CBZ.endOf = function (o) {
    const u = o.userData;
    if (!u || (!u.drawDist && !u.softEnd && !u.packFar && !u.drawAir)) return 0;
    let d = CBZ.drawEnd(o); if (u.softEnd > 0 && !(d > 0 && d < u.softEnd)) d = u.softEnd;
    if (u.packFar) { const f = CBZ.fitFar(); if (f < 1e8 && !(d > 0 && d < f)) d = f; }
    d = Math.ceil(d);
    const A = u.drawAir; if (!A || !CBZ.camera) return d;
    const eyeY = (CBZ.renderer && CBZ.renderer.info && CBZ.renderer.info.render && CBZ.camera === _softCam && CBZ.renderer.info.render.frame === _softF) ? _softY : CBZ.camera.matrixWorld.elements[13];
    const y = eyeY - (A[2] || 0); if (!(y > A[0])) return d;
    const t = Math.floor(Math.min(1, (y - A[0]) / (A[1] - A[0])) * 64) / 64, a = Math.min(d || 1e9, S.reach || 2500);
    return Math.max(1, Math.round(a + (Math.min(a, A[1] * 0.98) - a) * t)) + Math.min(t, 63 / 64);      // (in steps of two metres: whoever keeps a list by it makes it anew for each)
  };
  // where a building's own fittings end (its far copy has them painted on)
  CBZ.fitFar = function () {
    return CBZ.game && CBZ.game.mode === "city" && +CBZ.cityCullRadius > 0 ? (CBZ.deviceClass === "phone" && CBZ.cityHouseR > 0 ? CBZ.cityHouseR + 40 : CBZ.sight().detail + 50) : 1e9;
  };
  CBZ.softGlsl = function (root, l) { return "{ float cbzL = floor( " + l + " ); vCbzSoft = cbzL > 0.0 ? clamp( max( fract( " + l + " ), ( distance( " + root + ", cbzSoft.xyz ) / cbzL - " + SOFT_FROM.toFixed(2) + " ) / " + (1 - SOFT_FROM).toFixed(2) + " ), 0.0, 1.0 ) : 0.0; if ( vCbzSoft >= 1.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }\n"; };
  CBZ.softCut = function (d, l) { return l > 0 ? Math.max(0, Math.min(1, (d / l - SOFT_FROM) / (1 - SOFT_FROM))) : 0; };      // (the same on the CPU)
  if (THREE && THREE.ShaderChunk) {
    const SC = THREE.ShaderChunk;
    SC.clipping_planes_pars_vertex = "#ifdef CBZ_SOFT\nuniform vec4 cbzSoft;\nvarying float vCbzSoft;\n#endif\n" + SC.clipping_planes_pars_vertex;
    SC.project_vertex += "\n#if defined( CBZ_SOFT ) && defined( USE_INSTANCING )\n" + CBZ.softGlsl("( modelMatrix * instanceMatrix[3] ).xyz", "cbzSoft.w") + "#elif defined( CBZ_SOFT ) && ! defined( CBZ_SOFT_OWN )\nvCbzSoft = 0.0;\n#endif\n";
    SC.clipping_planes_pars_fragment = "#ifdef CBZ_SOFT\nvarying float vCbzSoft;\n" + GLSL_DITHER + "#endif\n" + SC.clipping_planes_pars_fragment;
    SC.clipping_planes_fragment = "#ifdef CBZ_SOFT\nif ( vCbzSoft > 0.0 && cbzDither( gl_FragCoord.xy ) < vCbzSoft ) discard;\n#endif\n" + SC.clipping_planes_fragment;
  }
  CBZ.softEdge = function (m) {
    if (Array.isArray(m)) { m.forEach(CBZ.softEdge); return m; }
    if (!m || m.isShaderMaterial || m.defines && m.defines.CBZ_SOFT !== undefined) return m;
    m.defines = Object.assign({}, m.defines, { CBZ_SOFT: "" }); if (m.version > 0) m.needsUpdate = true; return m;
  };
  CBZ.sightFade = function (mat, which, o) {
    if (!mat || (mat.userData && mat.userData._cbzSightFade)) return mat;
    o = o || {};
    const far = which === "far";
    const anchor = o.anchor === "instance" || o.anchor === "object" ? o.anchor : "world";
    const swapU = o.swap || U.cbzSightSwap, bandU = o.band || U.cbzSightBand, readyU = o.ready || ONE;
    const RM = o.readyMap && o.readyMap.map ? o.readyMap : null;
    const idAttr = RM ? (RM.attr || "aFarId") : null;
    mat.userData = mat.userData || {};
    mat.userData._cbzSightFade = which;
    if (far && o.cover) {
      // the far form wins a tie with the near form it stands over
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = Math.min(mat.polygonOffsetFactor || 0, -1);
      mat.polygonOffsetUnits = Math.min(mat.polygonOffsetUnits || 0, -4);
    }
    const ball = !!o.ball && anchor !== "world", tag = "|fade-" + which + "-" + anchor + (ball ? "-ball" : "") + (RM ? "-rm" : "");
    // r128's default key is this.onBeforeCompile.toString(), which after the
    // wrap below is the same text for every faded material: key on the
    // material's own key, else on the hook it had before (two materials with
    // different hooks must never share a program)
    // the fade itself never moves a corner (it only throws away what is wholly
    // the other form's), so a material that could be culled by its bounds
    // before still can (core/instcull.js, core/drawpack.js)
    const cull = THREE && THREE.InstancedMesh && THREE.InstancedMesh.cbzCull;
    if (cull && cull.materialOk && cull.materialOk(mat)) mat.userData.cbzInstanceBounded = true;
    const prev = mat.onBeforeCompile;
    const ownKey = Object.prototype.hasOwnProperty.call(mat, "customProgramCacheKey") ? mat.customProgramCacheKey : null;
    const prevSrc = prev ? String(prev) : "";
    mat.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + tag; };
    mat.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      if (sh.vertexShader.indexOf("#include <project_vertex>") < 0 || sh.fragmentShader.indexOf("#include <clipping_planes_fragment>") < 0) return;
      sh.uniforms.cbzSightEye = U.cbzSightEye;
      sh.uniforms.cbzSightBand = bandU;
      sh.uniforms.cbzFadeSwap = swapU;
      sh.uniforms.cbzFadeReady = readyU;
      if (RM) { sh.uniforms.cbzReadyMap = RM.map; sh.uniforms.cbzReadySize = RM.size; }
      const head = "uniform vec3 cbzSightEye;\nuniform float cbzSightBand;\nuniform float cbzFadeSwap;\nuniform float cbzFadeReady;\n";
      const fadeOf = function (d) {
        return "max( clamp( ( " + d + " - ( cbzFadeSwap - 0.5 * cbzSightBand ) ) / cbzSightBand, 0.0, 1.0 ), 1.0 - cbzFadeReady )";
      };
      let vHead = head, vBody = "";
      if (anchor === "world") {
        vHead += "varying vec2 vCbzW;\n";
        vBody =
          "#ifdef USE_INSTANCING\n" +
          "  vCbzW = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xz;\n" +
          "#else\n" +
          "  vCbzW = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;\n" +
          "#endif\n";
      } else {
        vHead += "varying float vCbzT;\n";
        vBody =
          (anchor === "instance" ? "#ifdef USE_INSTANCING\n  vec3 cbzRoot = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;\n#else\n" : "") +
          "  vec3 cbzRoot = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;\n" +
          (anchor === "instance" ? "#endif\n" : "") +
          "  vCbzT = " + fadeOf(ball ? "distance( cbzRoot, cbzSightEye )" : "length( cbzRoot.xz - cbzSightEye.xz )") + ";\n" +
          // wholly the other form's: not even a vertex of it
          (far ? "  if ( vCbzT <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );\n"
               : "  if ( vCbzT >= 1.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );\n");
      }
      if (RM) { vHead += "attribute float " + idAttr + ";\nvarying float vCbzId;\n"; vBody += "  vCbzId = " + idAttr + ";\n"; }
      sh.vertexShader = vHead + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n" + vBody);
      let fHead = head + GLSL_DITHER + "\n" + (anchor === "world" ? "varying vec2 vCbzW;\n" : "varying float vCbzT;\n");
      let fBody = "{\n  float cbzT = " + (anchor === "world" ? fadeOf("length( vCbzW - cbzSightEye.xz )") : "vCbzT") + ";\n";
      if (RM) {
        fHead += "uniform sampler2D cbzReadyMap;\nuniform vec2 cbzReadySize;\nvarying float vCbzId;\n";
        fBody +=
          "  float cbzI = floor( vCbzId + 0.5 );\n" +
          "  vec4 cbzR = texture2D( cbzReadyMap, vec2( ( mod( cbzI, cbzReadySize.x ) + 0.5 ) / cbzReadySize.x, ( floor( cbzI / cbzReadySize.x ) + 0.5 ) / cbzReadySize.y ) );\n" +
          "  if ( cbzR.g > 0.5 ) discard;\n" +
          "  cbzT = 1.0 - cbzR.r;\n";
      }
      // near keeps [t, 1), far keeps [0, t)
      fBody += "  float cbzDn = cbzDither( gl_FragCoord.xy );\n" +
        (far ? "  if ( cbzDn >= cbzT ) discard;\n" : "  if ( cbzDn < cbzT ) discard;\n") + "}\n";
      sh.fragmentShader = fHead + sh.fragmentShader.replace("#include <clipping_planes_fragment>", fBody + "#include <clipping_planes_fragment>");
    };
    mat.needsUpdate = true;
    return mat;
  };
})();

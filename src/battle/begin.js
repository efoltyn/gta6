"use strict";
/* src/battle/begin.js — NPC War: BEGIN: raise the field, spawn the armies.
   Split out of games/battle.html (docs/npcwar/ARCHITECTURE.md). Every
   src/battle file shares ONE script scope: top-level names here are visible
   to the other battle files. Anything that needs the loaded engine runs in
   CBZ.npcwar.onBoot(), in file order, once the armoury is in. */

/* ============================================================ BEGIN */
function begin(asBench) {
  el("menu").style.display = "none"; LOADS.step("ground");
  // a restart must not inherit a body from the last war: apeReset drops every
  // live hold and puts anything still in the air back on its feet, unowned
  if (CBZ.apeReset) { try { CBZ.apeReset(); } catch (e) {} }
  // packsFor() sets this on every route that loads ground packs; the bench
  // button reaches begin() without one, so state it here too.
  HAS_BEASTS = rosterHasBeasts();
  // who is on each side, in words, with the flags now that city/flags.js is in
  refreshSides();
  /* THE AIR BELONGS TO THE PLACE. One desert haze over all five grounds put
     an orange dust horizon behind a glass downtown and washed the streets
     out to paper. Three skies: a hard flat light for the kill box, a clean
     maritime one for the city and the two islands, and the original basin
     haze for the dunes, which is the only map it was ever describing. */
  const SKY = {
    arena: {
      fov: 72, far: 3200, exposure: 0.92,
      sky: { top: 0x46586c, bottom: 0xb4ac96, fogNear: 260, fogFar: 1500, radius: 2600 },
      lights: { sun: 0.9, hemi: 0.5, shadowSpan: 320, groundColor: 0x6b6657 },
    },
    city: {
      fov: 70, far: 9000, exposure: 0.8,
      sky: { top: 0x27528c, bottom: 0x9fb6cc, fogNear: 420, fogFar: 3400, radius: 7000 },
      lights: { sun: 0.86, hemi: 0.52, shadowSpan: 420, groundColor: 0x6a6f76 },
    },
    dunes: {
      /* The sun came down from 0.98: at that level the sand's own vertex
         colours clipped to white and the whole erg rendered as a sheet of
         paper — the exact wash the city map already fixed for its stone.
         Sand is TAN, and the men and the dead have to read against it. */
      /* LATE AFTERNOON, NOT NOON. A sun 55° up over sand lights every face
         the same and the erg reads flat whatever its shape; at ~20° the
         slip faces fall into shade, the crests catch the light, and every
         man throws a long shadow down the slope — which is the picture of a
         desert war. The fill drops so the shade is shade (warm sand bounce,
         cool sky), and the haze goes gold toward the horizon. */
      fov: 64, far: 16000, exposure: 0.7,
      sky: { top: 0x4a78ad, bottom: 0xdccdb0, fogNear: 500, fogFar: 6200, radius: 12000, exponent: 0.5 },
      lights: { sun: 1.12, hemi: 0.42, shadowSpan: 160, shadowMap: 2048, sunColor: 0xffe6c2,
        skyColor: 0xa9bcd2, groundColor: 0xb7a380 },
      sunDir: [0.66, 0.62, 0.42],
    },
    /* OPEN WATER. A maritime sun high enough to put caustic-bright tops on
       the swell, a short fog so the horizon is haze and not a hard rim on a
       26 km plate, and a GROUND colour for the hemisphere light that is the
       sea itself — bounce off water is blue-green, and lighting a shark with
       a tan desert bounce is what made the first draft read as a toy. */
    water: {
      fov: 70, far: 9000, exposure: 0.88,
      sky: { top: 0x1b4c80, bottom: 0x9dc0d4, fogNear: 240, fogFar: 2400, radius: 7000 },
      lights: { sun: 1.2, hemi: 0.5, shadowSpan: 240, sunColor: 0xfff0d8, skyColor: 0xc4dced, groundColor: 0x1d4258 },
      sunDir: [0.72, 0.5, 0.48],
    },
  };
  /* SNOW: an overcast-bright northern day, short haze, a cold bounce off the
     snow itself. FIELDS: a temperate afternoon over green ground. */
  SKY.snow = {
    fov: 64, far: 16000, exposure: 0.84,
    sky: { top: 0x7d95b2, bottom: 0xdfe6ec, fogNear: 320, fogFar: 4200, radius: 12000, exponent: 0.7 },
    lights: { sun: 0.88, hemi: 0.62, shadowSpan: 160, shadowMap: 2048, sunColor: 0xfff4e6,
      skyColor: 0xc8d6e6, groundColor: 0xd5dbe0 },
    sunDir: [0.6, 0.42, 0.55],
  };
  SKY.grass = {
    fov: 64, far: 16000, exposure: 0.82,
    sky: { top: 0x2f63a3, bottom: 0xbcd0dc, fogNear: 600, fogFar: 6000, radius: 12000, exponent: 0.6 },
    lights: { sun: 1.0, hemi: 0.45, shadowSpan: 160, shadowMap: 2048, sunColor: 0xffe6c4,
      skyColor: 0xa9c2dc, groundColor: 0x5f6e3e },
    sunDir: [0.7, 0.42, 0.52],
  };
  /* THE WOOD: a high summer sun for the flecks to come through, a short
     green-grey haze (you cannot see far in a wood, and the belt of trees at
     the window's edge is where the fog should close), a dark bounce off the
     litter. */
  SKY.forest = {
    fov: 64, far: 9000, exposure: 0.86,
    sky: { top: 0x3d6a9c, bottom: 0xb9c6c2, fogNear: 140, fogFar: 1300, radius: 9000, exponent: 0.7 },
    lights: { sun: 1.05, hemi: 0.42, shadowSpan: 160, shadowMap: 2048, sunColor: 0xfff1d6,
      skyColor: 0xb4c8dc, groundColor: 0x3a3524 },
    sunDir: [0.55, 0.68, 0.48],
  };
  // every raised venue is coastal or downtown light: the desert haze was
  // only ever the dunes' (harbor, marina, the seat of state and the speedway
  // all used to fall through to it and stood under an orange sky)
  SKY.gov = SKY.city;
  /* ...and the open ones by the sea a clear noon. The downtown's light is set for pale
     stone; tarmac, grass and earth give back a third of what stone does, and a man in
     camouflage on an apron was a dark thing on a dark thing. */
  SKY.island = SKY.field = SKY.harbor = SKY.marina = SKY.speedway = {
    fov: 70, far: 9000, exposure: 0.9,
    sky: { top: 0x2b62a4, bottom: 0xb4cbdc, fogNear: 520, fogFar: 4200, radius: 7000 },
    lights: { sun: 1.08, hemi: 0.56, shadowSpan: 420, sunColor: 0xfff4e2, groundColor: 0x74776f },
  };
  /* WHAT THE GROUND THROWS BACK. The exposures above are set for the ground
     (0.70 on the dunes, or the sand burns out), and what people are made of is
     matched to a brighter one (world/materials.js cbzLook: 1.16), so on this
     page a man with the sun behind him was a black cut-out: camouflage at
     (10, 6, 0) against sand at (188, 177, 157). In a desert the shaded side of
     a man is lit by the ground he stands on. The hemisphere light's ground half
     goes up by `bounce` and its sky half is held where it was, so everything
     facing up (the ground itself) stays as it is and everything standing on it
     gets the light off it. Pale sand and snow give back the most. */
  const PLACE = CBZ.npcwar.sky.place(SKY[SET.map] || SKY.dunes), BOUNCE = { dunes: 2.6, snow: 1.9, grass: 2, forest: 1.8, arena: 1.8, water: 1 };
  const kB = BOUNCE[SKY[SET.map] ? SET.map : "dunes"] || 2, LT = PLACE.lights;
  if (kB !== 1 && THREE.Color) {
    const hemi0 = LT.hemi, sky0 = LT.skyColor != null ? LT.skyColor : 0xbcd7f0;
    PLACE.lights = Object.assign({}, LT, { hemi: hemi0 * kB, skyColor: new THREE.Color(sky0).multiplyScalar(1 / kB), groundColor: new THREE.Color(LT.groundColor) });
  }
  CBZ.micro.boot(PLACE);
  CBZ.micro.pauseKey = null;                       // the clock is ours (Space)
  sunRig(PLACE.sunDir);
  if (!CBZ.groundAt) CBZ.groundAt = function (x, z) { return MAP ? MAP.groundAt(x, z) : 0; };

  MAP = buildMap(SET.map);
  fillLight(PLACE, SKY[SET.map] ? SET.map : "dunes");
  CBZ.npcwar.sky.start();                         // (the hour and the weather: conditions.js)
  CBZ.npcwar.camoLift = { dunes: 1.6, snow: 1.3, city: 1.3 }[SKY[SET.map] ? SET.map : "dunes"] || 1;      // men.js liftCamo
  HOST = CBZ.battleHost.fromArena(MAP, CBZ.micro, CBZ.scene);
  STORE = CBZ.battleStore.create(Math.max(1024, SET.redN + SET.blueN));
  // THE GROUND IS FINISHED — settle it before a single man walks on. The
  // real fabric costs 17 000 draw calls raw and a fraction of that merged,
  // and the pass must run while the scene is still nothing but scenery:
  // anything added afterwards keeps its own live matrix, which is how the
  // men and the aircraft stay animated through it.
  if (Q.get("settle") !== "0") CBZ.studio.settle(CBZ.scene);
  // the walkable map, once, off the colliders the ground just registered
  navBuild(MAP.cx, MAP.cz, { city: 330, island: 340, field: 540, arena: 150, dunes: 220, snow: 220, grass: 220, forest: 220, water: 200 }[SET.map] || 260);
  AIR.on = /bomber|nuke/.test(SET.redS + SET.blueS);
  // WHO HOLDS (ORDERS): the outnumbered men
  ORDER.red = ORDER.blue = "advance";
  if (!asBench && Q.get("hold") !== "0") {      // ?hold=0: the old meeting engagement, always
    const menRed = CBZ.battleRoster.has(SET.redU, "men"), menBlue = CBZ.battleRoster.has(SET.blueU, "men");
    /* HEADS ARE NOT STRENGTH. Two infantry fighting vehicles with eighteen men were "outnumbered" by thirty rifles
       and told to hold; the thirty, who can do nothing to them, stayed out of their sight: ten minutes and not a
       shot. A hull counts for what it is felt to be worth (vehicles.js _w: a tank a squad). */
    const weight = function (t, n) { let w = 0; for (let i = 0; i < n; i++) { const d = i < 400 && typeof vehDef === "function" && CBZ.unitKit && CBZ.unitKit.kindOf(unitIdAt(t, i)) === "vehicle" ? vehDef(unitIdAt(t, i)) : null; w += d && d.stats ? Math.max(2, (d.stats.armour && d.stats.armour.front >= 8 ? 12 : 4)) : 1; } return w; };
    const wr = weight("red", SET.redN), wb = weight("blue", SET.blueN);
    if (menBlue && wr >= wb * 1.5) ORDER.blue = "hold";
    else if (menRed && wb >= wr * 1.5) ORDER.red = "hold";
  }
  // ?hold=a|b: that side holds its ground whatever the numbers (an ambush waits)
  if ((Q.get("hold") === "a" || Q.get("hold") === "b")) { ORDER.red = Q.get("hold") === "a" ? "hold" : "advance"; ORDER.blue = Q.get("hold") === "b" ? "hold" : "advance"; }
  // A SIDE MOVING AS A CONVOY (src/battle/convoyhost.js): ?ac=1 / ?bc=1
  convoyBegin();
  // a small war is short: the warhead arms early enough to matter
  AIR.nukeAt = 20 + Math.min(22, (SET.redN + SET.blueN) / 36);
  if (AIR.on && CBZ.ordnance && CBZ.ordnance.init) {
    CBZ.ordnance.init({ scene: CBZ.scene, groundAt: MAP.groundAt });
  }
  if (asBench) {
    const step = benchStepFor();
    bench = { t: 0, nextAt: 3.2, step: step, lastGood: 0, dips: 0, grown: 0, fpsAcc: 0, fpsN: 0,
      unit: benchUnit(), scale: Math.round(benchScale() * 100) / 100 };
    // the opening size is one step plus a little, so the first measurement is
    // taken on a field that is already doing something. Men: 40, as always.
    SET.redN = SET.blueN = Math.max(4, Math.min(400, step + 10));
    SET.redW = SET.blueW = (SET.redW === "everything" || SET.redW === "mixed") ? "ak47" : SET.redW;
  }

  // SHADOWS PAY TWICE (a shadow pass draws every caster again). Big armies
  // buy frames with the sun instead.
  const total = SET.redN + SET.blueN;
  const R = CBZ.renderer || (CBZ.micro && CBZ.micro.renderer);
  if (R && R.shadowMap && (total > 170 || asBench)) R.shadowMap.enabled = false;

  // the studio HUD carries one line, and only for the bench: its running
  // census IS the measurement. A war you watch gets no ticker.
  hud = CBZ.studio.hud({ health: false, clock: false, score: false, feed: false, note: !!asBench, prompt: false, danger: false, pause: false });

  spawnQueue.length = 0;
  // interleave the queues so uneven armies still stream in fairly
  for (let i = 0; i < Math.max(SET.redN, SET.blueN); i++) {
    if (i < SET.redN) spawnQueue.push(["red", i]);
    if (i < SET.blueN) spawnQueue.push(["blue", i]);
  }
  spawnCount.red = SET.redN; spawnCount.blue = SET.blueN;
  spawnTotal = SET.redN + SET.blueN;
  /* A BATTLE BIGGER THAN THE FULL RIGS THIS DEVICE CARRIES is fought in
     tiers (src/battle/mass.js): the rows are spawned now, the nearest
     squads get rigs as the lens reaches them. A smaller one never enters. */
  MASS.begin(asBench);
  SETTINGS.apply();
  // the colours: each army's flag bearers and the tally (src/battle/colours.js)
  if (!asBench) COLOURS.begin();                     // shadows, the pixel ceiling, the crowd's bands (src/battle/settingspanel.js)

  cam.focus.set(MAP.cx, MAP.groundAt(MAP.cx, MAP.cz) + 2, MAP.cz);
  cam.wFocus.copy(cam.focus);
  cam.wDist = Math.min(300, 40 + Math.sqrt(spawnTotal) * 3.2);
  cam.dist = cam.wDist + 60;
  /* THE OPENING IS A CRANE DOWN BEHIND THE RED LINE, not a satellite view:
     it starts high and settles low across the field so the first thing a
     stranger sees is two armies facing each other over the ground. */
  cam.yaw = cam.wYaw = Math.atan2(MAP.bare ? 0.8 : -0.8, 0.6);
  cam.pitch = 0.62; cam.wPitch = MAP.water ? 0.3 : 0.2;
  cam.cutAt = 5;

  el("ctl").style.display = "flex";
  wakeCtl();
  setSpeed(1);
  setCamMode(asBench ? "free" : "auto");
  if (asBench) { cam.wPitch = 0.9; cam.wDist = 170; }
  initRes(spawnTotal);
  started = true;
  if (AIR.on) spawnPlanes();
  paintCtl();
  CBZ.micro.onFrame(frame);
  CBZ.micro.onFrame(COLOURS.frame);
  if (SET.cam || SET.freeze) CBZ.micro.onFrame(urlLens);
  if (!asBench) curtainDown();                        // (loop.js: nothing is shown until it runs smoothly)
}

/* ?cam= and ?freeze=1: A MATCHUP YOU CAN PHOTOGRAPH BY URL. Once the field
   is up (every body spawned), the lens goes to the named subject and holds
   on it (the STUDY desk: it never cuts), and freeze stops the clock there.
     cam=a | b            ride that side's front (FOLLOW)
     cam=ride | ride:a | ride:b   one soldier's eyes, passed on when he dies
                          (SOLDIER, camera/ride.js)
     cam=<unit id>        the first living body of that kind (STUDY)
     cam=a:3 | b:0        that side's body by spawn index (STUDY)
   Runs once and stands down. */
let urlLensDone = false;
function urlLens() {
  if (urlLensDone || !started || spawnQueue.length) return;
  urlLensDone = true;
  const c = SET.cam;
  if (c === "a" || c === "b") setCamMode("follow", c === "a" ? "red" : "blue");
  else if (/^ride(:[ab])?$/.test(c || "")) RIDE.start(c === "ride:b" ? "blue" : "red");
  else if (c) {
    // the study desk follows it, and finds the next of its kind if it falls
    const pick = studyFind(c);
    if (pick) { STUDY.m = pick; STUDY.want = c; setCamMode("study"); }
  }
  if (SET.freeze) setSpeed(0);
}

/* A MAN WITH THE SUN BEHIND HIM. Measured on the dunes: his cloth came out at 3
   of 255, a cut-out, and raising the ground's bounce alone made it 7. A camera
   exposed for bright sand puts dark cloth in the black end of the film. What a
   real desert has is a mile of sunlit ground in FRONT of him: a broad, low,
   warm light on the side of him the sun does not reach. That is this light,
   from the horizon opposite the sun, with no shadow of its own.
   THE LAND DOES NOT SEE IT (landOnly: the skin, the plain round it, the
   craters). It is the land's own light, and it would fill the shaded slip
   faces, which are what gives a dune its shape. Their shaders are given the
   lights with this one left off the end of the list. */
const FILL = { dunes: 0.75, snow: 0.6, grass: 0.45, forest: 0.4, arena: 0.4, city: 0.45 };       // a share of the sun's own strength
function landOnly(mat) {
  if (!mat || mat.userData.landOnly) return mat;
  mat.userData.landOnly = mat.userData.progKey = true;                 // (progKey: weather.js keeps this key under its coat)
  const prev = mat.onBeforeCompile, k0 = mat.customProgramCacheKey ? mat.customProgramCacheKey() : "", chunk = THREE.ShaderChunk && THREE.ShaderChunk.lights_fragment_begin;
  if (typeof chunk !== "string") return mat;
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_begin>", chunk.replace(/\bNUM_DIR_LIGHTS\b/g, "1"));
  };
  mat.customProgramCacheKey = function () { return k0 + "|land"; };
  mat.needsUpdate = true;
  return mat;
}
function fillLight(place, id) {
  const k = FILL[id], sun = CBZ.micro.sun, d = place.sunDir;
  if (!k || !sun || !d || !CBZ.scene || !THREE.DirectionalLight) return;
  CBZ.scene.traverse(function (o) { const L = o.isMesh && (Array.isArray(o.material) ? o.material : [o.material]); if (L) for (let i = 0; i < L.length; i++) if (L[i] && L[i].userData && L[i].userData.land) landOnly(L[i]); });
  CBZ.npcwar.landOnly = landOnly;                 // (a crater's own ground is made when it is dug: arenas/ground.js)
  const l = Math.hypot(d[0], d[2]) || 1;
  const f = new THREE.DirectionalLight(place.fill || (id === "snow" ? 0xe8f0ff : id === "dunes" ? 0xffe6c6 : 0xf2efdc), place.fillI || sun.intensity * k);
  f.name = "fill";
  f.position.set(-d[0] / l * 100, 14, -d[2] / l * 100);      // (its target is the origin: a direction, not a place)
  f.updateMatrixWorld(); f.target.updateMatrixWorld();
  CBZ.scene.add(f);
}

/* THE SUN IS AIMED, AND ITS SHADOW FOLLOWS THE LENS'S SUBJECT.
   microboot parks the sun at a fixed noon bearing over the CAMERA and spans
   its shadow map 600 m — at 2048 texels that is 0.6 m a texel, so a man
   (0.5 m across) cast no readable shadow at all and the armies floated on
   the sand. Here the map owns the bearing (`sunDir`, low and warm on the
   dunes), the shadow box is centred on what the lens is LOOKING AT, and it
   is sized to the arm: tight and crisp on a follow shot, wide on a crane.
   The sky dome gets the sun too — a glow and a disc where the light comes
   from, so the key light has a source in frame. */
function sunRig(dir) {
  const sun = CBZ.micro.sun;
  if (!sun) return;
  const v = new THREE.Vector3(0.55, 1, 0.35);
  if (dir) v.fromArray(dir);
  v.normalize();
  CBZ.npcwar.sunDir = v;
  const aim = v;
  const D = 700;
  let lastSpan = 0;
  /* THE BUG THAT HID EVERY SHADOW ON THIS PAGE. studio.settle() freezes the
     scene's static matrices, and the sun's TARGET is a plain Object3D in the
     scene — so it was frozen where boot put it, at the world origin, while
     the sun itself (a light, skipped by the freeze) followed the camera. The
     key light aimed from over the battle toward a point two kilometres away:
     wrong direction, and a shadow frustum that never contained a single man.
     The target is marked dynamic before the settle, and its matrix is
     rebuilt by hand every frame regardless. */
  sun.target.userData.dynamic = true;
  sun.target.matrixAutoUpdate = true;
  CBZ.micro.onFrame(function () {
    const f = cam.focus, v = CBZ.npcwar.sky.key || aim;      // (a flare has the light while it burns)
    sun.position.set(f.x + v.x * D, f.y + v.y * D, f.z + v.z * D);
    sun.target.position.set(f.x, f.y, f.z);
    sun.target.updateMatrix();
    sun.target.updateMatrixWorld(true);
    if (!sun.castShadow) return;
    const span = Math.max(38, Math.min(460, cam.dist * camOccl * 1.2 + 26));
    if (Math.abs(span - lastSpan) > lastSpan * 0.12) {
      lastSpan = span;
      const sc = sun.shadow.camera;
      sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span;
      sc.near = 20; sc.far = D * 2;
      sc.updateProjectionMatrix();
      const texel = span * 2 / (sun.shadow.mapSize.width || 2048);
      // IN METRES. The bias is a share of the light's depth (1380 m here): at 0.0004 every shadow began
      // 55 cm away from the boots that cast it, and men and trucks seemed to float over the sand.
      sun.shadow.bias = -(0.015 + texel * 0.4) / (sc.far - sc.near);
      sun.shadow.normalBias = texel * 1.6;
    }
  }, { order: 50 });
  const dome = CBZ.micro.skyDome;
  if (SET.map !== "arena" && dome && dome.material && dome.material.uniforms) {
    /* THE SKY IS AS FAR AS ANYTHING CAN BE. The dome was a ball 9 km out around the world's
       origin, and wherever it passed the far plane the lens cut it: a pale faceted hill standing over
       the trees. It rides with the lens now, at the far plane exactly, drawn after the ground
       (so its clouds are only paid for where there is sky to see).
       THE CLOUDS: a low sheet of fair weather cumulus and a high thin cirrus combed along the
       wind, seen in perspective on two planes overhead: bright on the sun's side, grey below,
       lost in the haze before they reach the horizon. How much of each is the place's own. */
    const LK = CBZ.npcwar.sky.look, CL = LK.cover || { dunes: [0.0, 0.5], snow: [0.3, 0.75], grass: [0.56, 0.35], forest: [0.5, 0.3], water: [0.6, 0.4], island: [0.55, 0.35] }[SET.map] || [0.45, 0.4];
    const U = dome.material.uniforms;
    U.sunDir = { value: v.clone() }; U.cloud = { value: new THREE.Vector3(CL[0], CL[1], 0) };
    U.deep = { value: SET.map === "water" ? 1 : 0 };
    U.sunCol = { value: new THREE.Vector3().fromArray(LK.sun) }; U.cldCol = { value: new THREE.Vector3().fromArray(LK.cloud) }; U.hour = { value: new THREE.Vector3().fromArray(LK.hour) };
    dome.renderOrder = 900;
    dome.onBeforeRender = function () { U.cloud.value.z = (CBZ.now ? CBZ.now : performance.now() * 0.001) % 36000; };
    dome.material.vertexShader =
      "varying vec3 vW;void main(){vW=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);gl_Position=vec4(p.xy,p.w*0.999999,p.w);}";
    dome.material.fragmentShader =
      "uniform vec3 topColor;uniform vec3 bottomColor;uniform float offset;uniform float exponent;uniform vec3 sunDir;uniform vec3 cloud;uniform float deep;uniform vec3 sunCol;uniform vec3 cldCol;uniform vec3 hour;" +
      "varying vec3 vW;" +
      "float sH(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}" +
      "float sN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.0-15.0)+10.0);return mix(mix(sH(i),sH(i+vec2(1,0)),f.x),mix(sH(i+vec2(0,1)),sH(i+vec2(1,1)),f.x),f.y);}" +
      "const mat2 sR=mat2(0.8,0.6,-0.6,0.8);" +
      "float sF(vec2 p){float a=0.5,s=0.0;for(int k=0;k<6;k++){s+=a*sN(p);p=sR*p*2.07+vec2(13.1,7.7);a*=0.5;}return s;}" +
      "float cum(vec2 p){float b=sN(p*0.55+4.0)*0.5+sN(p*1.3)*0.5;float d=sF(p*2.2+vec2(3.0,9.0));return b*0.62+d*0.5-0.02;}" +
      "void main(){vec3 dir=normalize(vW);float h=normalize(dir*9000.0+vec3(0.0,offset,0.0)).y;" +
      "vec3 col=mix(bottomColor,topColor,pow(max(h,0.0),exponent));" +
      "float s=max(dot(dir,sunDir),0.0);vec3 glow=sunCol*hour.x*(pow(s,6.0)*0.32+pow(s,48.0)*0.5)*(1.0-max(h,0.0)*0.6);" +
      "float disc=smoothstep(0.9993,0.9997,s);float veil=0.0;" +
      "if(dir.y>0.012){float far=smoothstep(0.02,0.2,dir.y);float t=cloud.z;" +
      // cirrus: long combed fibres, curling
      "vec2 q=dir.xz/(dir.y+0.09)*0.62+vec2(t*0.0007,0.0);q+=0.35*vec2(sN(q*0.9),sN(q*0.9+7.0));" +
      "float ci=sF(vec2(q.x*0.75+q.y*0.3,q.y*3.4-q.x*0.8))*sF(q*0.8+21.0)*2.4;ci=smoothstep(0.52,1.05,ci)*cloud.y*far;" +
      "col=mix(col,mix(bottomColor*1.1,cldCol,0.55),ci*0.75);veil=ci*0.5;" +
      // cumulus
      "if(cloud.x>0.01){vec2 p=dir.xz/(dir.y+0.05)*0.9+vec2(t*0.0022,t*0.0009);float c=cum(p),th=0.86-cloud.x*0.5;" +
      "float d=smoothstep(th,th+0.13,c);if(d>0.002){float up=cum(p+sunDir.xz*0.11+vec2(0.02));" +
      "float lit=clamp(0.62+(c-up)*3.4,0.0,1.0);float thick=smoothstep(th+0.02,th+0.3,c);" +
      "vec3 cc=mix(mix(topColor,vec3(0.62,0.65,0.7),0.72),vec3(1.0,0.985,0.96),lit*(1.0-thick*0.42));cc=cc*cldCol+sunCol*hour.x*vec3(1.0,1.2,1.5)*pow(s,14.0)*(1.0-thick)*0.5;" +
      "cc=mix(bottomColor*1.04,cc,smoothstep(0.03,0.3,dir.y));col=mix(col,cc,d*far*0.96);veil=max(veil,d*far*0.92);}}}" +
      // the stars: one to a cell of the sky, few of them bright, none through cloud or down in the haze
      "if(hour.y>0.01&&dir.y>0.0){vec3 sp=dir*150.0,sc=floor(sp);float r=sH(sc.xy+sc.z*17.31);if(r>0.972){vec3 off=fract(sp)-0.5;float b=(r-0.972)/0.028;" +
      "float tw=0.8+0.2*sin(cloud.z*3.0+r*900.0);col+=mix(vec3(0.75,0.85,1.0),vec3(1.0,0.9,0.75),fract(r*413.0))*smoothstep(0.42,0.0,length(off))*(0.12+0.9*b*b*b)*tw*hour.y*(1.0-veil)*smoothstep(0.02,0.35,dir.y);}}" +
      "col+=glow*(1.0-veil*0.75);col=mix(col,mix(vec3(1.0,0.95,0.84),sunCol+vec3(0.4),0.5)*2.2*max(hour.z,0.4),disc*step(0.01,hour.z)*(1.0-veil));" +
      // over the sea there is no sky below the horizon: there is the deep, and the water is painted over it
      "if(deep>0.5)col=mix(col,vec3(0.03,0.115,0.16),smoothstep(0.0,-0.02,dir.y));" +
      "gl_FragColor=vec4(col,1.0);}";
    dome.material.needsUpdate = true;
  }
}

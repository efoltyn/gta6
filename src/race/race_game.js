/* ============================================================
   race/race_game.js — RACE NIGHT: renderer, sky, input, cameras, and the
   order things happen in: the grid walk → the lamps → the laps → the flag →
   the replays and victory lane → the money → the next night.

   It owns no physics, no car model, no stadium and no race rules. It wires:
     race_core     the circuit (frame, surface, grid, pit)
     race_session  the rules: grid, lights, laps, flag, standings (shared
                   with Gang City's Bullring, city/speedway_race.js)
     race_physics  every car's dynamics, walls and contact
     race_ai       the nine other drivers
     race_car      the car you see (and the cockpit you sit in)
     race_track    racing surface, walls, fence, tyre marks
     race_venue    stands + crowd, pit road, gantry lights, pylon
     race_audio    the engine you hear
     race_officials  pit road, the stops, the cautions, the penalties
     race_people   the bodies and what they hold; brought in after the first
                   frame. These three wait for them:
     race_pit        the ten crews
     race_safety     the pace car, the trucks, the ones who get out
     race_show       before the race, the flagman, the stands, afterwards
     race_radio    the spotter and the crew chief, and the sound of things
     race_weekend  six nights, the purse, the bills, the points
   Take any of the last seven away and there is still a race.
     ui/race_hud   place, time, lap, the map, the lamps, the result

   This page is the dev/test bench for the racing modules. In Gang City the
   race is run in the world itself: your own character walks into the
   Bullring and gets into a car with F (city/speedway_race.js), on the same
   circuit, cars, drivers and rules as here.

   URL: ?laps=N (one race of N, outside the season)  ?q=low|high  ?cam=cockpit  ?auto=1 (you drive as an AI
   too; a demo/attract mode)  ?go=1 (skip the tap-to-race card).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const R = CBZ.race = CBZ.race || {};
  const THREE = window.THREE;
  const core = R.core, PH = R.physics, AI = R.ai;
  const Q = new URLSearchParams(location.search);

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const $ = (id) => document.getElementById(id);

  // ---- who and how many -------------------------------------------------------
  const PLAYER_SLOT = 5;                       // row 3, outside: you start mid-pack and race forward
  const ONE_OFF = clamp(+Q.get("laps") || 0, 0, 60);
  const TOUCH = ("ontouchstart" in window) || navigator.maxTouchPoints > 0;
  const QUALITY = Q.get("q") || (TOUCH || Math.min(screen.width, screen.height) < 700 ? "low" : "high");
  const AUTO = Q.get("auto") === "1";
  // the miles-per-hour readout (1 m/s = 2.23694 mph), the same number Gang City's gauges show
  const MPH = 2.2369362920544;

  // ---- renderer, scene, sky -------------------------------------------------
  const renderer = THREE.createRenderer({ antialias: QUALITY === "high", powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY === "high" ? 2 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  $("stage").appendChild(renderer.domElement);
  CBZ.renderer = renderer;                      // tools/speed.mjs reads the one renderer here

  const scene = new THREE.Scene();
  const FOG = new THREE.Color(0x1b2233);
  scene.fog = new THREE.Fog(FOG, 260, 900);
  scene.background = FOG;

  /* A NIGHT RACE UNDER THE LIGHTS. The sky is a dome with the last of the
     dusk low in the west and the town's glow all round the rim; the stadium
     lamps do the rest. Stars are one Points draw. */
  (function sky() {
    const g = new THREE.SphereGeometry(1400, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: [
        "varying vec3 vP;",
        "void main(){",
        "  float h = clamp(vP.y, -0.2, 1.0);",
        "  vec3 top = vec3(0.012, 0.018, 0.045);",
        "  vec3 mid = vec3(0.045, 0.06, 0.12);",
        "  vec3 rim = vec3(0.16, 0.15, 0.2);",
        "  vec3 c = mix(rim, mid, smoothstep(0.0, 0.12, h));",
        "  c = mix(c, top, smoothstep(0.12, 0.7, h));",
        // the last of the dusk, low in the west (-x)
        "  float w = max(0.0, dot(normalize(vec3(vP.x, 0.0, vP.z)), vec3(-0.85, 0.0, 0.52)));",
        "  c += vec3(0.42, 0.16, 0.06) * pow(w, 6.0) * (1.0 - smoothstep(0.0, 0.22, h));",
        "  gl_FragColor = vec4(c, 1.0);",
        "}",
      ].join("\n"),
    });
    const dome = new THREE.Mesh(g, m);
    dome.renderOrder = -10; dome.frustumCulled = false;
    scene.add(dome);
    const N = QUALITY === "high" ? 1400 : 600, p = new Float32Array(N * 3);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2, y = 0.12 + rnd() * 0.88, r = Math.sqrt(1 - y * y);
      p[i * 3] = Math.cos(a) * r * 1300; p[i * 3 + 1] = y * 1300; p[i * 3 + 2] = Math.sin(a) * r * 1300;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(p, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0x9fb0d0, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8, depthWrite: false }));
    stars.frustumCulled = false; stars.renderOrder = -9;
    scene.add(stars);
  })();

  // the light: a cool sky fill, a warm bounce off the infield, and the lamp
  // banks as one high key over the track (no shadow maps: the car ships its
  // own contact shade)
  scene.add(new THREE.HemisphereLight(0x9fb4d8, 0x3b3226, 0.85));
  const key = new THREE.DirectionalLight(0xfff1dc, 1.35);
  key.position.set(60, 180, 90);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fa8ff, 0.35);
  rim.position.set(-120, 60, -140);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 2000);
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + "px"; renderer.domElement.style.height = h + "px";
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize); resize();

  // ---- the place ----------------------------------------------------------------
  const track = R.track.build(THREE, core, { quality: QUALITY });
  scene.add(track.group);
  const venue = R.venue.build(THREE, core, { quality: QUALITY, mode: "race", alive: !!R.show });
  scene.add(venue.group);
  const fx = R.car.createFx(THREE, scene, { quality: QUALITY });

  // ---- the field: the rules are race_session.js (shared with Gang City's Bullring) ----
  const HUD = CBZ.raceHud;                      // what every race shows (ui/race_hud.js); this page adds the speed
  const RULES = {
    field: 10, laps: ONE_OFF || 8, playerSlot: PLAYER_SLOT, playerNumber: 17, auto: AUTO, coolPlayer: true,
    on: {
      lights(n, green) { venue.setLights(n, green); HUD.lights(n, green); if (R.audio && (n || green)) R.audio.beep(green); },
      flash(text, kind) { if (kind === "yellow" || kind === "green") HUD.say(text, kind === "yellow" ? "warn" : "green"); },
      finish(e, place) { if (!SES.alone) homeNow(place); },
      results() { results(); },
    },
  };
  const SES = R.session.create(RULES);
  const liveries = R.car.liveries(SES.field);
  const entries = SES.entries;
  for (const e of entries) {
    e.visual = R.car.build(THREE, { number: e.number, livery: liveries[e.i], player: e.player, quality: QUALITY, fx });
    scene.add(e.visual.group);
  }
  const me = SES.me;

  // ---- race control, the season, and who comes once the page is up ----------------------
  const CREW = { tank: 14, bay: 7, crew: 1, on: control };
  const OFF = R.officials ? R.officials.attach(SES, CREW) : null;
  const WK = R.weekend && !ONE_OFF && !AUTO ? R.weekend.open({ names: entries.map((e) => e.name), sponsors: liveries.map((l) => l.sponsor), me: me.i }) : null;
  const SND = R.sound || null;
  const sound = (name, x, y, z, g) => { if (SND) SND.play(name, x, y, z, g); };
  if (R.radio) R.radio.attach({ S: SES, O: OFF, me, hud: HUD, liveries, name: (e) => e.name, rival: (e) => !!(WK && WK.hot(e.i)) });
  let PIT = null, SAFE = null, SHOW = null, coming = false;                // (coming: they are on their way)
  function bringPeople() {
    if (!R.people || !OFF) return;
    coming = true;
    const base = { THREE, core, officials: OFF, entries, liveries, scene, fx, sound, quality: QUALITY };
    R.people.load({ THREE, scene, camera, renderer }).then((ok) => {
      if (ok && venue.dress) venue.dress();
      if (R.pit) { PIT = R.pit.build(base); PIT.cast(me); }
      if (R.safety) SAFE = R.safety.build(Object.assign({ cheer: (s) => { SES.excite = 1; SES.focusS = s; SES.trigger++; }, hit(e, foe) { if (foe === me && R.radio) R.radio.on("helmet", { e: me }); } }, base));
      if (R.show) SHOW = R.show.build({ THREE, core, scene, camera, S: SES, O: OFF, entries, liveries, venue, fx, sound, quality: QUALITY, engine(on) { if (R.audio) R.audio.mute(!on || S.paused); } });
    }).catch((e) => { console.warn("[race] the rest of race night did not come:", e); }).then(() => { coming = false; });
  }
  // what race control says goes to whoever it is for
  function control(kind, d) {
    if (SES.alone) return;
    if (R.radio) R.radio.on(kind, d);
    const mine = d && d.e === me;
    if (kind === "wheel" && SAFE) SAFE.wheel(d.e, d.wheel, d.v);
    if (kind === "out") { if (d.e.foe === me && WK) N.wrecked.push(d.e.i); if (mine) { S.out = 0.001; if (SHOW) SHOW.wreckOff(); } }
    if (!SHOW) return;
    if (kind === "yellow") { const w = OFF.wrecks[0]; if (w) { const p = core.toWorld(w.s, w.u, 0, {}); SHOW.wreck(w.s, p.x, p.z); } }
    else if (kind === "penalty" && mine) SHOW.blackFlag(me.number);
    else if ((kind === "served" || kind === "lapped") && mine) SHOW.noBlack();
  }

  // ---- input: keyboard, gamepad, touch ----------------------------------------------
  const keys = Object.create(null);
  window.addEventListener("keydown", (ev) => {
    keys[ev.code] = true;
    if (R.audio) R.audio.start();                 // the first key is the gesture audio needs
    if (SND) SND.start();
    if (ev.code === "KeyC") cycleCam();
    else if (!ev.repeat) onward();
    if (ev.code === "KeyR" && S.phase === "results") begin();
    if (ev.code === "Escape" || ev.code === "KeyP") togglePause();
    if (/^Arrow/.test(ev.code) || ev.code === "Space") ev.preventDefault();
  });
  window.addEventListener("keyup", (ev) => { keys[ev.code] = false; });
  window.addEventListener("pointerdown", () => { if (R.audio) R.audio.start(); if (SND) SND.start(); onward(); });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; if (SES.phase === "race") setPause(true); });

  // TOUCH: the left thumb steers (drag from where it lands: a virtual wheel,
  // analog), the right thumb works two pedals. Big targets, no text.
  const touch = { steer: 0, gas: 0, brake: 0, steerId: null, steerX0: 0 };
  function bindPedal(el, field) {
    const on = (ev) => { ev.preventDefault(); touch[field] = 1; el.classList.add("on"); };
    const off = (ev) => { ev.preventDefault(); touch[field] = 0; el.classList.remove("on"); };
    el.addEventListener("touchstart", on, { passive: false });
    el.addEventListener("touchend", off, { passive: false });
    el.addEventListener("touchcancel", off, { passive: false });
    el.addEventListener("mousedown", on); el.addEventListener("mouseup", off); el.addEventListener("mouseleave", off);
  }
  bindPedal($("gas"), "gas");
  bindPedal($("brk"), "brake");
  (function steerPad() {
    const pad = $("steerPad"), knob = $("steerKnob");
    const RANGE = () => Math.min(120, window.innerWidth * 0.16);
    pad.addEventListener("touchstart", (ev) => {
      ev.preventDefault();
      const t = ev.changedTouches[0];
      touch.steerId = t.identifier; touch.steerX0 = t.clientX;
      pad.classList.add("on");
    }, { passive: false });
    pad.addEventListener("touchmove", (ev) => {
      ev.preventDefault();
      for (const t of ev.changedTouches) {
        if (t.identifier !== touch.steerId) continue;
        const d = clamp((t.clientX - touch.steerX0) / RANGE(), -1, 1);
        touch.steer = -d;                                   // drag right = steer right = negative (contract: +1 = LEFT)
        knob.style.transform = "translateX(" + (d * 56).toFixed(0) + "px)";
      }
    }, { passive: false });
    const end = (ev) => {
      for (const t of ev.changedTouches) if (t.identifier === touch.steerId) {
        touch.steerId = null; touch.steer = 0; knob.style.transform = ""; pad.classList.remove("on");
      }
    };
    pad.addEventListener("touchend", end); pad.addEventListener("touchcancel", end);
  })();
  if (TOUCH) document.body.classList.add("touch");

  const input = { steer: 0, throttle: 0, brake: 0 };
  let kbSteer = 0;
  function readInput(dt) {
    let steer = 0, gas = 0, brake = 0;
    const L = keys.ArrowLeft || keys.KeyA, Rt = keys.ArrowRight || keys.KeyD;
    // keyboard steering ramps like a hand on a wheel instead of snapping
    const target = (L ? 1 : 0) - (Rt ? 1 : 0);
    const rate = target === 0 ? 5.5 : (Math.sign(target) !== Math.sign(kbSteer) && kbSteer !== 0 ? 7 : 3.2);
    kbSteer += clamp(target - kbSteer, -rate * dt, rate * dt);
    steer = kbSteer;
    if (keys.ArrowUp || keys.KeyW) gas = 1;
    if (keys.ArrowDown || keys.KeyS || keys.Space) brake = 1;
    if (touch.steerId != null || touch.steer) steer = touch.steer;
    gas = Math.max(gas, touch.gas); brake = Math.max(brake, touch.brake);
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.08) steer = -ax;
      if (p.buttons[7]) gas = Math.max(gas, p.buttons[7].value);
      if (p.buttons[6]) brake = Math.max(brake, p.buttons[6].value);
      if (p.buttons[0] && p.buttons[0].pressed) gas = 1;
      if (p.buttons[2] && p.buttons[2].pressed) brake = 1;
      if (gas) onward();
      break;
    }
    input.steer = steer;                         // raw: the session applies the steering assist
    input.throttle = gas; input.brake = brake;
    return input;
  }

  // ---- cameras ---------------------------------------------------------------------
  const CAMS = ["chase", "cockpit", "far"];
  let camMode = Q.get("cam") === "cockpit" ? 1 : 0;
  function cycleCam() { camMode = (camMode + 1) % CAMS.length; me.visual.setCockpit(CAMS[camMode] === "cockpit"); }
  $("camBtn").addEventListener("click", cycleCam);
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();
  let camInit = false, orbitT = 0;

  function chaseCam(e, dt, far) {
    const c = e.car, sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    // follow the velocity a little, not only the nose, so a slide reads as a slide
    const sp = Math.max(1, Math.hypot(c.vel.x, c.vel.z));
    const vx = c.vel.x / sp, vz = c.vel.z / sp, wv = clamp(sp / 30, 0, 0.35);
    const fx_ = lerp(sy, vx, wv), fz_ = lerp(cy, vz, wv);
    const back = far ? 12.5 : 7.4, up = far ? 4.6 : 2.35;
    _v.set(c.pos.x - fx_ * back, c.pos.y + up, c.pos.z - fz_ * back);
    // never inside the wall: clamp the camera to the track side of the fence
    const n = core.nearest(_v.x, _v.z, c.s);
    if (n.u > core.DIMS.WALL_U - 0.6) { const f = core.frame(n.s); const du = n.u - (core.DIMS.WALL_U - 0.6); _v.x -= f.nx * du; _v.z -= f.nz * du; }
    _v.y = Math.max(_v.y, core.surfaceY(n.s, Math.min(n.u, core.DIMS.WALL_U)) + 1.1);
    const k = camInit ? 1 - Math.exp(-dt * (far ? 5 : 7.5)) : 1;
    camPos.lerp(_v, k);
    _w.set(c.pos.x + sy * 7, c.pos.y + 1.0, c.pos.z + cy * 7);
    camLook.lerp(_w, camInit ? 1 - Math.exp(-dt * 12) : 1);
    camInit = true;
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(camLook);
    const fov = lerp(60, 74, clamp(sp / 75, 0, 1));
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, "YXZ");
  let shake = 0, lastImpact = 0;
  function cockpitCam(e, dt) {
    const eye = e.visual.eye;
    e.visual.group.updateMatrixWorld(true);
    eye.getWorldPosition(camera.position);
    eye.getWorldQuaternion(_q);
    camera.quaternion.copy(_q);
    // the head: a little road buzz with speed, a jolt on contact
    const c = e.car, sp = Math.abs(c.speed);
    shake *= Math.exp(-dt * 6);
    if (c.fx && c.fx.impactSeq !== lastImpact) { lastImpact = c.fx.impactSeq; if (c.fx.impact) shake = Math.max(shake, clamp(c.fx.impact.mag / 25, 0, 1)); }
    const t = performance.now() / 1000, b = 0.0012 * clamp(sp / 60, 0, 1) + shake * 0.02;
    _e.set(Math.sin(t * 37) * b, Math.sin(t * 29) * b, 0);
    _q.setFromEuler(_e); camera.quaternion.multiply(_q);
    const fov = lerp(70, 78, clamp(sp / 75, 0, 1));
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camInit = false;
  }
  /* IN THE STALL. From over the lane, in front of the car: the crew comes
     round this side for the second half of it, and the board is in the shot. */
  const _p = {};
  function pitCam(dt) {
    const c = me.car, s = Math.sin(c.yaw), y = Math.cos(c.yaw), st = me.pit.stop, k = clamp((st ? st.t : 0) / 8, 0, 1);
    const x = lerp(5.6, 4.9, k), z = lerp(6.6, 3.4, k);
    _v.set(c.pos.x + y * x + s * z, c.pos.y + lerp(2.9, 2.35, k), c.pos.z - s * x + y * z);
    camPos.lerp(_v, camInit ? 1 - Math.exp(-dt * 3.2) : 1);
    _w.set(c.pos.x - y * 0.5 + s * 0.25, c.pos.y + 0.72, c.pos.z + s * 0.5 + y * 0.25);
    camLook.lerp(_w, camInit ? 1 - Math.exp(-dt * 6) : 1); camInit = true;
    camera.position.copy(camPos); camera.up.set(0, 1, 0); camera.lookAt(camLook);
    const fov = camera.fov + (52 - camera.fov) * Math.min(1, dt * 3); if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  // before the start: the TV opening, a slow sweep round the bowl
  function orbitCam(dt) {
    orbitT += dt * 0.06;
    const r = 250, a = orbitT + 0.6;
    camera.position.set(Math.cos(a) * r, 95, Math.sin(a) * r * 0.75);
    camera.lookAt(0, 0, 10);
    if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
    camInit = false;
  }

  // ---- the race display, and the speed ------------------------------------------
  const hud = { spd: $("hSpd"), gear: $("hGear"), rpm: $("hRpm"), fuel: $("hFuel") };
  const AT = {}, line = core.frame(0), oval = core.outline(0, 6), PTS = [];
  for (let i = 0; i < oval.length; i += 2) PTS.push([oval[i], oval[i + 1]]);
  const night = () => (WK ? WK.night : null);
  function showRace(title, laps, who) {
    HUD.start({
      id: "bullring", title, laps, me: me.i, track: { pts: PTS, closed: true, start: [line.x, line.z] },
      racers: (who || entries).map((e) => ({ key: e.i, label: e.name, num: e.number, color: liveries[e.i].base })),
    });
  }
  function rows() {
    return SES.board().rows.map((r) => ({ key: r.slot, place: r.place, label: r.name, you: r.slot === me.i, best: r.best > 0 ? r.best : 0,
      time: !r.finish ? "" : r.place === 1 ? r.finish : r.gap }));
  }
  let hudAcc = 0, rowsT = 0;
  function updateHud(dt) {
    const c = me.car, order = SES.standings(), n = me.pit, solo = SES.alone;
    for (const e of entries) {
      if (solo && e !== me) continue;
      const a = AT[e.i] || (AT[e.i] = {});
      a.x = e.car.pos.x; a.z = e.car.pos.z; a.heading = Math.PI / 2 - e.car.yaw; a.place = e.place; a.out = !!e.out;
    }
    const gap = (e) => (e ? SES.interval(me, e) : null), pen = !!n && n.pen === "through";
    HUD.update({ time: SES.raceT, lap: Math.max(1, c.lap + 1), laps: SES.laps, place: solo ? 0 : me.place, last: c.lastLap, best: c.bestLap, racers: solo ? { [me.i]: AT[me.i] } : AT,
      ahead: solo ? null : gap(order[me.place - 2]), behind: solo ? null : gap(order[me.place]),
      note: c.trackCut ? "Lap does not count" : pen ? "Drive through" : SES.caution ? "Caution" : "", tone: c.trackCut || pen ? "bad" : "warn" });
    if (me.finishT && !solo && (rowsT -= dt) <= 0) { rowsT = 0.5; HUD.finish({ rows: rows() }); }
    hudAcc += dt;
    if (hudAcc < 1 / 12) return;
    hudAcc = 0;
    hud.spd.textContent = Math.round(Math.abs(c.speed) * MPH);
    hud.gear.textContent = c.gear > 0 ? c.gear : (c.gear < 0 ? "R" : "N");
    hud.rpm.style.transform = "scaleX(" + clamp((c.rpm || 0) / 9500, 0, 1).toFixed(3) + ")";
    if (OFF && n && hud.fuel) { const f = clamp(OFF.fuelLaps(me) / OFF.TANK, 0, 1); hud.fuel.style.transform = "scaleX(" + f.toFixed(3) + ")"; hud.fuel.parentNode.classList.toggle("low", f < 0.17); }
  }

  // ---- the race --------------------------------------------------------------------
  /* S.phase   intro    the bowl from the air, one button
               wait     RACE was pressed before everybody was here
               pre      the walk down the grid (race_show.js)
               run      the lamps, the race, the lap against the clock
               results  the card is up; the show goes on behind it
     S.out     seconds since the player's own race ended against a wall
     S.home    seconds since he took the flag                                */
  const S = { phase: "intro", paused: false, lastPylon: 0, out: 0, home: 0, wait: 0, fast: false, shown: 0, chart: "race" };
  // what the season wants to know about tonight
  const N = { led: {}, hits: {}, wrecked: [], lap: 0, first: false, seq: [], res: null };
  window.__race = { S, SES, entries, core, restart: () => { S.phase = "results"; begin(); }, start: () => begin(), get pit() { return PIT; }, get safe() { return SAFE; }, get show() { return SHOW; }, season: WK, out: N };

  function begin() {
    if (S.phase !== "intro" && S.phase !== "results") return;
    $("card").classList.add("gone");
    $("board").classList.remove("show");
    if (R.audio) R.audio.start();
    if (SND) SND.start();
    HUD.stop();
    if (coming && !AUTO) { S.phase = "wait"; S.wait = 6; } else toGrid();      // they are nearly here: hold on for them
  }
  // everything back in its place for a race of this night
  function clean() {
    S.out = S.home = S.shown = 0; S.fast = false; S.chart = "race"; $("dim").classList.remove("on"); $("skip").classList.remove("show");
    Object.assign(N, { led: {}, hits: {}, wrecked: [], lap: 0, first: false, res: null }); N.seq.length = 0;
    lastMark.length = 0; acc = 0;
    for (const e of entries) { e.visual.setVisible(true); e.visual.reset(); }
    if (SHOW) SHOW.reset(); if (SAFE) SAFE.reset(); if (PIT) PIT.reset(); if (R.radio) R.radio.reset();
  }
  function deal() {
    if (WK) { WK.deal(entries); RULES.laps = WK.night.laps; CREW.crew = WK.crewK(); }
  }
  function toGrid() {
    deal(); SES.layGrid(); clean();
    if (WK) WK.bend(me.car);
    S.board = SES.board(); camInit = false;
    if (SHOW && !AUTO) { S.phase = "pre"; me.visual.setCockpit(false); SHOW.pre(lamps); } else lamps();
  }
  function lamps() {
    document.body.classList.add("racing");
    const nt = night(); RULES.laps = nt ? nt.laps : RULES.laps;
    showRace(nt ? nt.name : RULES.laps + " laps", RULES.laps);
    SES.begin();
    if (WK) WK.bend(me.car);
    S.told = false;
    me.visual.setCockpit(CAMS[camMode] === "cockpit");
    S.phase = "run"; S.board = SES.board();
    camInit = false;
  }
  // alone on the track, rolling out of turn three: two laps, the better one counts
  function qualify() {
    if (S.phase !== "results" || !WK) return;
    $("board").classList.remove("show"); HUD.stop();
    deal(); SES.solo(me, core.wrapS(-330), 48, 2); clean();
    WK.bend(me.car);
    for (const e of entries) e.visual.setVisible(e === me);
    document.body.classList.add("racing");
    showRace("Qualifying", 2, [me]);
    me.visual.setCockpit(CAMS[camMode] === "cockpit");
    S.phase = "run"; S.board = SES.board(); camInit = false;
  }
  function qualified() {
    const t = me.car.bestLap || 0, all = WK.times(entries); WK.hurt(me.car.damage);
    WK.qualified(t > 0 ? t : 999, entries);
    all.push({ slot: me.i, t: t || 0 }); all.sort((a, b) => (a.t || 999) - (b.t || 999));
    const place = all.findIndex((x) => x.slot === me.i) + 1;
    S.phase = "results"; S.shown = 6; document.body.classList.remove("racing");
    HUD.finish({ place, time: t || 0, hold: 0, rows: all.map((x, i) => ({ key: x.slot, place: i + 1, label: entries[x.slot].name, you: x.slot === me.i, time: x.t || "" })) });
  }

  // the player is over the line
  function homeNow(place) {
    S.home = 0.001;
    HUD.finish({ place, time: me.finishT, rows: rows(), hold: 0 });
    if (R.radio) R.radio.on("home", { place });
    if (SHOW) { SHOW.home(place, me); if (place > 1) SHOW.keep("mine", me, 3.4, 1.6, 0, 0.6); }
  }
  // a press of anything, where there is something to be cut short
  function onward() {
    if (S.phase === "pre" && SHOW) SHOW.skip();
    else if (S.phase === "results" && SES.alone && S.shown < 4.5) S.shown = 0.01;
  }

  function setPause(p) {
    if (SES.phase !== "race" && SES.phase !== "grid" || S.phase !== "run") p = false;
    S.paused = p;
    if (p) { const nt = night(); $("pauseNote").textContent = nt ? nt.name + ", " + nt.laps + " laps. " + WK.wish().text + ", $" + WK.wish().pay.toLocaleString("en-US") : ""; }
    $("pause").classList.toggle("show", p);
    if (R.audio) R.audio.mute(p);
    if (SND) SND.mute(p);
  }
  function togglePause() { setPause(!S.paused); }
  $("resume").addEventListener("click", () => setPause(false));
  $("pauseBtn").addEventListener("click", togglePause);
  // his car is on the hook: he can stay and watch, or have the rest of it over with
  $("skip").addEventListener("click", () => { if (S.out && SES.phase === "race") { S.fast = true; $("skip").classList.remove("show"); $("dim").classList.add("on"); } });

  function results() {
    if (SES.alone) { qualified(); return; }
    S.phase = "results"; S.fast = false; $("dim").classList.remove("on"); $("skip").classList.remove("show");
    S.board = SES.board();
    const order = SES.standings();
    if (WK) N.res = WK.finish({ order: order.map((e) => e.i), out: !!me.out, laps: me.laps, led: N.led, hits: N.hits, wrecked: N.wrecked, damage: Object.assign({}, me.car.damage), best: me.car.bestLap });
    HUD.finish({ place: me.place, time: me.finishT, rows: rows(), hold: 0 });
    document.body.classList.remove("racing");
    money(); $("board").classList.add("show");
    if (SHOW) SHOW.after(order[0]);
  }

  // ---- the money: what tonight paid, what the car wants, who works on it ---------------------
  const low = (t) => t.charAt(0).toLowerCase() + t.slice(1), backer = liveries[me.i].sponsor.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  const usd = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US");
  function money() {
    const box = $("purse"), r = N.res; $("again").textContent = WK ? (r && r.last ? "NEW SEASON" : "NEXT RACE") : "RACE AGAIN";
    for (const id of ["fix", "hire", "qual", "chart"]) $(id).hidden = !WK;
    if (!WK || !r) { box.textContent = ""; return; }
    const chip = (label, value, cls) => { const d = document.createElement("div"), a = document.createElement("span"), b = document.createElement("b"); a.textContent = label; b.textContent = value; d.className = cls || ""; d.appendChild(a); d.appendChild(b); box.appendChild(d); };
    box.textContent = "";
    chip("Purse", usd(r.purse)); chip(r.sponsor.want, r.sponsor.won ? usd(r.sponsor.pay) : "$0", r.sponsor.won ? "won" : "lost");
    if (r.bonus) chip("Season", usd(r.bonus), "won");
    chip("Cash", usd(WK.state.cash), "cash");
    const bill = WK.bill(), hire = WK.crewCost(), fix = $("fix"), crew = $("hire");
    fix.hidden = !(bill > 0); fix.textContent = "FIX CAR " + usd(Math.min(bill, Math.max(0, WK.state.cash))); fix.disabled = WK.state.cash <= 0;
    crew.hidden = !hire; crew.textContent = "FASTER CREW " + usd(hire); crew.disabled = WK.state.cash < hire;
    $("qual").hidden = false; const nt = WK.night, wish = WK.wish();
    $("next").textContent = nt.name + ", " + nt.laps + " laps, " + usd(nt.purse) + ". " + backer + ": " + low(wish.text) + ", " + usd(wish.pay);
    chart();
  }
  // the table beside it: tonight, or the season
  function chart() {
    const r = N.res; if (!r) return; const season = S.chart === "season"; $("chart").textContent = season ? "TONIGHT" : "POINTS";
    const at = r.table.findIndex((x) => x.slot === me.i), lead = r.table[0];
    HUD.finish({ rows: season ? r.table.map((x, i) => ({ key: x.slot, place: i + 1, label: entries[x.slot].name, you: x.slot === me.i, time: String(x.pts) })) : rows(),
      note: r.last ? (at === 0 ? "Season champion" : entries[lead.slot].name + " takes the season") : (at === 0 ? "You lead the season" : HUD.ordinal(at + 1) + " in the season, " + (lead.pts - r.table[at].pts) + " back") });
  }
  const press = (id, f) => $(id).addEventListener("click", f);
  press("fix", () => { if (WK) { WK.fix(); money(); } });
  press("hire", () => { if (WK) { WK.hire(); money(); } });
  press("chart", () => { S.chart = S.chart === "season" ? "race" : "season"; chart(); });
  press("qual", qualify);
  press("again", begin);
  press("go", begin);
  // six nights on the front card: how the ones so far went, and which one is next
  function pips() {
    const box = $("nights"); if (!box || !WK) return; box.textContent = ""; const P = WK.places();
    for (let i = 0; i < WK.nights; i++) { const d = document.createElement("i"), p = P[i]; d.className = i < P.length ? (p < 4 ? "p" + p : "ran") : i === P.length ? "now" : ""; box.appendChild(d); }
  }

  /* the rest of the race with nobody in the seat, as fast as this machine does
     it: the running order goes on ticking over in the dark. Nobody is there to
     be waited for. */
  function hurry() {
    const t0 = performance.now(); let n = 0;
    while (SES.phase === "race" && performance.now() - t0 < 22 && n++ < 400) { for (const v of OFF.veh) v.hold = false; SES.step(DT, null); watch(DT); }
  }
  // what happened in this step that somebody will want to know about later
  function watch(dt) {
    if (SES.alone) return;
    if (SHOW && !S.fast) SHOW.record(dt);
    // what the sponsor wants, once the first lap has sorted itself out
    if (WK && R.radio && !S.told && !me.driver && me.car.lap >= 1 && core.wrapS(me.car.s) > 90) { S.told = true; const w = WK.wish(); R.radio.say("chief", "wish", backer + " wants something tonight. " + w.text + ".", { p: 1, life: 9, gap: 999 }); }
    if (SES.leaderLap > N.lap && SES.leader) { N.lap = SES.leaderLap; N.led[SES.leader.i] = (N.led[SES.leader.i] || 0) + 1; }
    if (!N.first && SES.finishOrder.length) { N.first = true; if (SHOW && !S.fast) SHOW.keep("finish", SES.finishOrder[0], 3.6, 1.5, 0, 0.55); }
    for (const e of entries) {
      const f = e.car.fx, q = f && f.impactSeq; if (!q || q === N.seq[e.i]) continue; N.seq[e.i] = q; const m = f.impact ? f.impact.mag : 0;
      if (e !== me && e.foe === me && m > 3 && e.car.carContact > 0.9) N.hits[e.i] = Math.min(1.4, (N.hits[e.i] || 0) + m / 26);
      if (m > 10 && SHOW && !S.fast && SES.phase === "race") SHOW.keep("wreck", e, 2.6, 3.4, m, 0.5);
    }
  }

  // ---- tyre marks and the pylon ---------------------------------------------------
  const lastMark = [];
  function marks(e) {
    const c = e.car, w = c.wheels;
    if (!w || !track.skid) return;
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    for (let k = 2; k < 4; k++) {                       // the driven (rear) wheels lay the rubber
      const wl = w[k]; if (!wl || wl.slip < 0.45 || Math.abs(c.speed) < 4) { lastMark[e.i * 4 + k] = null; continue; }
      const side = k === 2 ? 0.86 : -0.86;
      const x = c.pos.x + cy * side - sy * 1.4, z = c.pos.z - sy * side - cy * 1.4;
      const lm = lastMark[e.i * 4 + k];
      if (lm && Math.hypot(x - lm.x, z - lm.z) < 0.7) continue;
      track.skid(x, c.pos.y + 0.02, z, c.yaw, 0.3, clamp((wl.slip - 0.45) * 2, 0.15, 1));
      lastMark[e.i * 4 + k] = { x, z };
    }
  }

  // ---- the loop ----------------------------------------------------------------------
  let last = performance.now(), acc = 0;
  const DT = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (S.paused) dt = 0;
    if (S.phase === "wait" && ((S.wait -= dt) <= 0 || !coming)) toGrid();
    if (S.fast) hurry();
    else if (S.phase === "run" || S.phase === "results") {
      acc += dt;
      let n = 0;
      while (acc >= DT && n < 6) { SES.step(DT, S.phase === "run" && SES.phase === "race" && !me.finishT ? readInput(DT) : null); acc -= DT; n++; if (SES.phase === "race" || SES.phase === "done") watch(DT); }
      if (n === 6) acc = 0;
    }
    if (S.phase === "run" && !S.paused) {
      if (S.home) { S.home += dt; if (S.home > 4.2 && SHOW && SES.finishOrder.length) { document.body.classList.remove("racing"); SHOW.after(SES.finishOrder[0]); } }
      if (S.out) { const was = S.out; S.out += dt; if (was < 7 && S.out >= 7 && SES.phase === "race") { $("skip").classList.add("show"); document.body.classList.remove("racing"); } }
    }
    if (S.phase === "results" && SES.alone && (S.shown -= dt) <= 0) { HUD.stop(); toGrid(); }

    // ---- presentation: the cars, then whoever is at them, then where it is seen from
    const pre = S.phase === "pre", tv = !!SHOW && SHOW.busy, inside = CAMS[camMode] === "cockpit" && S.phase === "run" && !tv && !S.out;
    if (SHOW && dt > 0) SHOW.roll(dt);
    for (const e of entries) {
      if (!e.car) continue;
      const g = SHOW ? SHOW.ghost(e) : null;
      if (!SES.alone) e.visual.setVisible(!(g && g.off));
      e.visual.update(g || e.car, dt, camera, e.player && inside);
      if (dt > 0 && !g && (SES.phase === "race" || tv)) marks(e);
    }
    if (PIT) PIT.update(dt, camera);
    if (SAFE) SAFE.update(dt, camera);
    if (S.phase === "intro" || S.phase === "wait") orbitCam(dt);
    else if (tv && SHOW.camera(dt)) camInit = false;
    else if (S.out > 1.6 && SHOW) { SHOW.wreckCam(me, dt); camInit = false; }
    else if (inside) cockpitCam(me, dt);
    else if (me.pit && me.pit.mode === "box") pitCam(dt);
    else chaseCam(me, dt, CAMS[camMode] === "far");
    if (SHOW) SHOW.update(dt);
    if (fx) fx.update(dt, camera, renderer.domElement.clientHeight || window.innerHeight);
    if (S.phase === "run") updateHud(dt);
    if (S.phase === "run" && SES.phase === "race" && R.radio && dt > 0) R.radio.tick(dt);
    if (SES.phase === "race") {
      S.lastPylon -= dt;
      if (S.lastPylon <= 0) {
        S.lastPylon = 0.5;
        const st = SES.standings();
        if (venue.setPylon) venue.setPylon(st.map((e) => e.number));
        S.board=SES.board(st);
      }
    }
    const stands = SHOW ? SHOW.stands(dt) : null;
    if (SND) { camera.updateMatrixWorld(); SND.listen(camera); SND.crowd(S.phase === "intro" || SES.alone ? 0.1 : SHOW ? SHOW.noise() : 0.12 + SES.excite, dt, inside, !!(stands && stands.wreck)); }
    if (R.people && R.people.ready) R.people.tick(dt);
    venue.update(dt, { board:S.board, trigger:SES.trigger, focusS:SES.focusS, excite: SES.excite, flag: SES.flag, leaderNumber: SES.leader ? SES.leader.number : 0, camera, stands });
    if (track.update) track.update(dt, camera);
    if (R.audio && me.car) R.audio.update(me.car, entries, camera, dt);
    renderer.render(scene, camera);
  }

  // the first frame: the stadium, from the air, and the one button
  deal(); SES.layGrid();                          // the cars stand on the grid under the opening sweep
  pips();
  if (Q.get("go") === "1" || AUTO) setTimeout(begin, 50);
  window.__raceReady = true;
  const b = $("boot"); if (b) b.remove();
  requestAnimationFrame(frame);
  setTimeout(bringPeople, 120);                    // (after that frame is on the glass)
})();

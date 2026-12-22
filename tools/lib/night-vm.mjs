/* tools/lib/night-vm.mjs — THE NIGHT, IN NODE, DOWN TO THE PIXEL VALUE.

   core/lights.js + daynight.js + gfx.js (and whatever else is asked for) run
   on the vendored three r187 with a scene and no renderer, and the last step
   is a port of the shader's own arithmetic: hemisphere + key + bounce + the
   near term on a matte surface, then core/renderer.js's tone map, grade and
   lifted black, then sRGB. So a check can say "midnight grass under no moon is
   (4, 7, 12) on the screen", which is the number the owner's eye gets.
   It cannot judge a picture: no shadows, textures, windows or people.

     import { bootNight } from "./lib/night-vm.mjs";
     const N = bootNight({ root, files: [...] });
     N.at(0, 6);                    // midnight on sky day 6 (new moon)
     N.settle(10);                  // ten seconds of frames
     N.surface(N.ALB.grass, "up", 6) -> [r, g, b] 0..255, 6 m from the lens */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

export const ALB = {                       // linear, as the game's hexes are read
  asphalt: [0.11, 0.11, 0.12], grass: [0.18, 0.26, 0.10], sand: [0.78, 0.66, 0.45],
  skin: [0.70, 0.50, 0.40], shirt: [0.30, 0.32, 0.36], wall: [0.62, 0.58, 0.52],
};
const DIR = { up: [0, 1, 0], down: [0, -1, 0], x: [1, 0, 0], "-x": [-1, 0, 0], z: [0, 0, 1], "-z": [0, 0, -1] };

export function bootNight(o) {
  const root = o.root;
  const require = createRequire(import.meta.url);
  const THREE = require(path.join(root, "src/vendor/three.r187.js"));
  const upd = [];
  const seen = { eye: [0, 0, 0, 0, 0, 0, 0], black: 0, expo: 1, room: null };
  const CBZ = {
    CONFIG: Object.assign({}, o.config), scene: new THREE.Scene(), searchlights: [],
    game: { mode: o.mode || "city", state: "playing", cityInv: {}, inventory: {} },
    player: { pos: { x: 0, y: 0, z: 0 } }, camera: new THREE.PerspectiveCamera(60, 1.6, 0.2, 2000),
    onAlways: (ord, f) => upd.push({ o: ord, f, n: upd.length }), onUpdate: (ord, f) => upd.push({ o: ord, f, n: upd.length }),
    toneMappingOn: true, gfxTier: { lightGain: 1, exposure: 1, bounce: 1, shadowHalf: 150 }, now: 0,
    setExposure(m) { seen.expo = 1.16 * m; }, setNightEye(...a) { seen.eye = a; }, setFlameLight(...a) { seen.flame = a[3] > 0 ? a : null; }, setRoomLight(b, ...c) { seen.room = b && c[0] + c[1] + c[2] > 0.02 ? { b: Object.assign({}, b), c } : null; }, setBlackLevel(k) { seen.black = k; },
    requestShadowUpdate() {},
    definePrison() {},              // the prison is never built here, as in a city game (core/prisonlazy.js)
    skyDome: { material: { color: new THREE.Color() } },
    ...(o.cbz || {}),
  };
  CBZ.scene.fog = new THREE.Fog(0, 1, 1000);
  CBZ.camera.position.set(0, 2.6, 5.2);
  const win = { CBZ, THREE, location: { search: "" }, addEventListener: (k, f) => { (win.listen = win.listen || {})[k] = (win.listen[k] || []).concat(f); }, console, performance, URLSearchParams, Math, Date };
  win.window = win; win.self = win; win.globalThis = win;
  if (o.document) win.document = o.document;
  Object.assign(win, o.globals || {});
  const ctx = vm.createContext(win);
  for (const f of ["src/core/lights.js", ...(o.sky ? ["src/core/sky.js"] : []), "src/core/daynight.js", "src/core/gfx.js", ...(o.files || [])]) {
    const p = path.join(root, f);
    if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, "utf8"), ctx, { filename: f });
  }
  const order = () => upd.sort((a, b) => a.o - b.o || a.n - b.n);
  order();
  let frames = 0;
  function frame(dt) {
    CBZ.now += dt * 1000; frames++;
    for (const u of upd) { if (u.o === 1.3) continue; u.f(dt); }
  }
  const N = {
    CBZ, THREE, win, ALB, seen, frame, reorder: order, frames: () => frames,
    at(hour, day) { if (day != null) CBZ.dayCount(day); CBZ.dayPhase((((hour - 6) / 24) % 1 + 1) % 1); },
    settle(sec, hz) { hz = hz || 20; const p = CBZ.dayPhase(), d = CBZ.dayCount(); for (let i = 0; i < sec * hz; i++) { frame(1 / hz); CBZ.dayCount(d); CBZ.dayPhase(p); } },
    // street lamps near the eye (city/props.js's pooled point lights), for the
    // places that have them: [{ x, y, z }]
    lamps: [],
    // what a matte surface sends back, before the tone map: `dist` metres from
    // the lens, straight ahead of it (the eye stands 5.2 m behind the body)
    radiance(alb, face, dist, where) {
      const n = DIR[face] || DIR.up, S = CBZ.sun, B = CBZ.bounce, H = CBZ.hemi;
      const unit = (a, b) => { const v = [a.x - b.x, a.y - b.y, a.z - b.z], l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const nl = Math.max(0, dot(n, unit(S.position, CBZ.sunTarget.position)));
      const nb = Math.max(0, dot(n, unit(B.position, CBZ.bounceTarget.position)));
      const w = 0.5 * n[1] + 0.5;
      const lum = alb[0] * 0.2126 + alb[1] * 0.7152 + alb[2] * 0.0722;
      // the near term (renderer.js installNightEye); irradiance there is over PI
      const E = seen.eye, d = dist == null ? 1e9 : dist;
      let k = 0;
      if (E[4] > 0) { let t = (d - E[3]) / (E[4] - E[3]); t = Math.max(0, Math.min(1, t)); k = 1 - t * t * (3 - 2 * t); }
      const facing = face === "up" ? 0.45 : 0.9;            // the ground is seen at a slant, a body square on
      k *= (0.55 + 0.45 * facing) * 0.40 / (0.12 + lum) / Math.PI;
      let lamp = 0;
      if (dist != null && N.lamps.length) {
        const P = CBZ.player.pos, q = [P.x, face === "up" ? 0 : 1.2, P.z + 5.2 - dist];
        for (const L of N.lamps) { const v = [L.x - q[0], L.y - q[1], L.z - q[2]], r = Math.hypot(...v); if (r < 18) lamp += 2.2 * (1 - r / 18) ** 2 * Math.max(0, dot(n, v) / r); }
        lamp *= Math.max(0, Math.min(1, CBZ.nightAmount || 0));
      }
      // the light under the ceiling of the building you stand in (core/renderer.js cbzRoom), at `where` or straight ahead
      const R = seen.room, room = [0, 0, 0];
      if (R && (where || dist != null)) {
        const P = CBZ.player.pos, w = where || { x: P.x, y: face === "up" ? P.y : P.y + 1.2, z: P.z + 5.2 - dist }, b = R.b, dx = w.x - b.cx, dz = w.z - b.cz;
        const o = Math.max(Math.abs(dx * b.c - dz * b.s) - b.hx, Math.abs(dx * b.s + dz * b.c) - b.hz, b.y0 - w.y, w.y - b.y1), t = Math.max(0, Math.min(1, o / Math.max(0.05, b.soft)));
        // (what looks out of the box within half a metre of its edge is the street's: a closed door, the pane over it)
        const px = dx * b.c - dz * b.s, pz = dx * b.s + dz * b.c, sm = (a, z, v) => { const k = Math.max(0, Math.min(1, (v - a) / (z - a))); return k * k * (3 - 2 * k); };
        const out = b.soft > 0.5 ? 0 : Math.max(sm(0.35, 0.75, (n[0] * b.c - n[2] * b.s) * Math.sign(px)) * sm(-0.5, -0.42, Math.abs(px) - b.hx), sm(0.35, 0.75, (n[0] * b.s + n[2] * b.c) * Math.sign(pz)) * sm(-0.5, -0.42, Math.abs(pz) - b.hz));
        for (let i = 0; i < 3; i++) room[i] = R.c[i] * (1 - out) * (1 - t * t * (3 - 2 * t)) * (0.8 + (n[1] > 0 ? 0.2 : 0.17) * n[1]) / Math.PI;
      }
      const L7 = seen.flame, fire = [0, 0, 0];
      if (L7 && (where || dist != null)) {
        const P = CBZ.player.pos, w = where || { x: P.x, y: face === "up" ? P.y : P.y + 1.2, z: P.z + 5.2 - dist }, v = [L7[0] - w.x, L7[1] - w.y, L7[2] - w.z], d = Math.hypot(...v), t = Math.max(0, 1 - d / L7[3]);
        for (let i = 0; i < 3; i++) fire[i] = L7[4 + i] * t * t * Math.max(0, Math.min(1, (dot(n, v) / Math.max(0.01, d) + 0.15) / 1.15)) / Math.PI;
      }
      const WARM = [1, 0.88, 0.63];
      return ["r", "g", "b"].map((c, i) => alb[i] * (lamp * WARM[i] + S.color[c] * S.intensity * nl + B.color[c] * B.intensity * nb
        + (H.groundColor[c] + (H.color[c] - H.groundColor[c]) * w) * H.intensity + Math.max(E[i] * k, room[i]) + fire[i]));
    },
    // every burning spot light on a surface at p with normal n, seen from the
    // lens at eye: getSpotLightInfo + cbzLampOn (core/renderer.js)
    spots(alb, p, n, eye) {
      const out = [0, 0, 0], E = seen.eye, rough = E[7] || 0, back = E[8] || 0;
      const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      const V = unit(eye.map((q, i) => q - p[i]));
      CBZ.scene.traverseVisible((l) => {
        if (!l.isSpotLight || !(l.intensity > 0)) return;
        const lv = [l.position.x - p[0], l.position.y - p[1], l.position.z - p[2]], d = Math.hypot(...lv), Ld = unit(lv);
        const axis = unit([l.position.x - l.target.position.x, l.position.y - l.target.position.y, l.position.z - l.target.position.z]);
        const cone = ss(Math.cos(l.angle), Math.cos(l.angle * (1 - l.penumbra)), dot(Ld, axis)), nl = dot(n, Ld);
        if (cone <= 0 || nl <= 0) return;
        const k = l.intensity * cone * (rough > 0 ? cone * cone : 1) * Math.pow(Math.max(0, 1 - d / l.distance), l.decay) * nl;
        const dip = rough > 0 && l.decay > 3.05 && l.decay < 3.25 ? ss(-0.20, -0.10, Ld[1]) : 1;         // a car's lamps: the cut-off
        const f = dip * (rough > 0 ? Math.pow(Math.max(nl, 0.004), -rough) * ss(0, 0.010, nl) * (1 + back * Math.pow(Math.max(0, dot(V, Ld)), 32) * ss(0.80, 0.90, Math.max(...alb))) : 1);
        ["r", "g", "b"].forEach((c, i) => { out[i] += alb[i] * l.color[c] * k * f; });
      });
      return out;
    },
    screen(lin) { return toneMap(lin, seen.expo, seen.black, seen.eye[6] || 0); },
    surface(alb, face, dist, where) { return N.screen(N.radiance(alb, face, dist, where)); },
    haze() { const c = CBZ.scene.fog.color; return N.screen([c.r, c.g, c.b]); },
  };
  return N;
}

// core/renderer.js installToneMap, line for line
export function toneMap(c, expo, black, rod) {
  const sat = (x) => Math.min(1, Math.max(0, x));
  const I = [[0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777]];
  const O = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
  const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  c = mul(I, c.map((v) => v * expo / 0.6)).map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081));
  c = mul(O, c).map(sat).map((v) => Math.pow(Math.max(v / 0.18, 1e-5), 1.075) * 0.18);
  const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  c = c.map((v) => l + (v - l) * 1.14);
  if (rod > 0) { let t = sat((l - 0.004) / 0.051); t = t * t * (3 - 2 * t); const k = rod * (1 - t), R = [0.86, 1.0, 1.22]; c = c.map((v, i) => v + (l * R[i] - v) * k); }
  const G = [1.025, 1.005, 0.982], L = [0.0015, 0.0032, 0.0072];
  return c.map((v, i) => sat(v * G[i] + L[i] * (1 - black))).map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
}
export const lumOf = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];

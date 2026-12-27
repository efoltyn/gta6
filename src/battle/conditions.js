"use strict";
/* src/battle/conditions.js — NPC War: THE HOUR AND THE WEATHER.

   Every battle was fought at the same bright hour. The war room's CONDITIONS row:

     dusk     the sun on the horizon. Whoever looks into it sees nothing far off
     night    the moon. A man is made out as far as his eyes and his kit allow: a
              conscript fifty metres, a professional with a tube on his helmet two
              hundred. A muzzle flash gives a man away for a second and more.
              Hulls look through a thermal sight. Side with the worse eyes puts up
              flares: one lights the ground under it, its shadows swinging, for the
              best part of a minute, and everybody caught out in it goes flat
     storm    what the place has: rain on the fields, the wood and the streets, a
              blizzard on the snow, a dust storm on the erg. Sight is short, for a
              thermal sight too; wheels lose their grip, and a truck in soft
              ground digs itself in and has to be rocked out

   The falling rain and snow, the wet ground, the lightning and thunder are the
   engine's own (systems/weather.js, driven from here). No light is ever added: a
   flare IS the key light while it burns, and what fires and shells throw on the
   ground is worked out in the ground's own shader (lamp below).

   CBZ.npcwar.sky = { id, dark, wet, place, start, hides(m,o), flare, going(u) } */
CBZ.npcwar.onBoot(function () {
  const M = CBZ.npcwar.machines,
    id = SET.light,
    map = MAPS[SET.map] ? SET.map : "dunes";
  const kind = id !== "storm" ? null : map === "snow" ? "snow" : map === "dunes" ? "dust" : "rain";
  const S = (CBZ.npcwar.sky = {
    id: id,
    storm: kind,
    dark: id === "night",
    wet: kind === "rain",
    lum: 1,
    exp: 1,
    wind: { x: 0.8, z: 0.6, v: 0 },
    flares: [],
    stats: { flares: 0, hand: 0, froze: 0, bogged: 0 },
  });
  const near = function (p, r) {
    return !!CBZ.camera && camDist2(p) < r * r;
  };
  const HOURS = { dusk: 1, night: 1, storm: 1 },
    on = !!HOURS[id];

  /* ------------------------------------------------------------ THE SKY AND THE LIGHT */
  // how much of the moon a ground gives back: pale sand and snow light themselves
  const MOON = { dunes: 0.9, snow: 0.62, grass: 1.25, forest: 1.5, water: 1.2, arena: 1.2 };
  const mixHex = function (a, b, k) {
    return new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();
  };
  S.look = { sun: [1, 0.66, 0.36], cloud: [1, 1, 1], hour: [1, 0, 1], cover: null }; // (dome: the glow round the sun, the clouds' own light, [glow, stars, disc], how much cloud)
  S.place = function (p) {
    if (!on) return p;
    const q = Object.assign({}, p, { sky: Object.assign({}, p.sky), lights: Object.assign({}, p.lights) }),
      K = q.sky,
      L = q.lights,
      d = p.sunDir || [0.55, 1, 0.35],
      h = Math.hypot(d[0], d[2]) || 1,
      sun = L.sun,
      hemi = L.hemi,
      gnd = L.groundColor != null ? L.groundColor : 0x8a7550;
    if (id === "dusk") {
      K.top = 0x27365e;
      K.bottom = map === "snow" ? 0xd9a08c : 0xd98a5a;
      K.exponent = 0.42;
      K.fogNear *= 0.6;
      K.fogFar *= 0.75;
      L.sun = sun * 0.85;
      L.sunColor = 0xffa25e;
      L.hemi = hemi * 0.72;
      L.skyColor = 0x7d86b4;
      L.groundColor = mixHex(gnd, 0x6b4a3a, 0.35);
      // (in a wood and in a street a sun on the horizon reaches nobody)
      q.sunDir = [
        d[0] / h,
        map === "forest" ? 0.34 : MAPS[map].bare || map === "snow" || map === "grass" || map === "dunes" || map === "water" ? 0.13 : 0.27,
        d[2] / h,
      ];
      S.lum = 0.7;
      S.look.sun = [1, 0.5, 0.2];
      S.look.cloud = [1, 0.7, 0.56];
      S.look.hour = [1.9, 0, 1];
    } else if (id === "night") {
      const k = MOON[map] || 1.35;
      K.top = 0x03060f;
      K.bottom = 0x111c2e;
      K.exponent = 0.6;
      K.fogNear *= 0.5;
      K.fogFar = Math.max(700, K.fogFar * 0.5);
      L.sun = 0.13 * k;
      L.sunColor = 0x9ab2ea;
      L.hemi = hemi * 0.2 * k;
      L.skyColor = 0x5a78b8;
      L.groundColor = mixHex(gnd, 0x1c2740, 0.6);
      q.exposure = p.exposure * 1.15;
      q.fillI = 0.17; // (what stands up on the ground is lit a little against it: a man has to be made out)

      q.sunDir = [-d[0] / h, 0.85, d[2] / h];
      S.lum = 0.17;
      S.look.sun = [0.45, 0.58, 0.9];
      S.look.cloud = [0.085, 0.105, 0.15];
      S.look.hour = [0.22, 1, 0.42];
    } else if (kind === "dust") {
      K.top = 0x8a7350;
      K.bottom = 0xab8f64;
      K.exponent = 1;
      K.fogNear = 6;
      K.fogFar = 270;
      L.sun = 0.34;
      L.sunColor = 0xd8b078;
      L.hemi = hemi * 1.15;
      L.skyColor = 0xc8ad84;
      S.look.hour = [0.1, 0, 0];
      S.look.cover = [0, 0];
      S.lum = 0.8;
    } else if (kind === "snow") {
      K.top = 0x8d99a8;
      K.bottom = 0xaab4bf;
      K.exponent = 0.8;
      K.fogNear = 8;
      K.fogFar = 310;
      L.sun = 0.18;
      L.sunColor = 0xdfe8f2;
      L.hemi = hemi * 1.15;
      S.look.hour = [0.05, 0, 0];
      S.look.cover = [0, 0];
      S.lum = 0.85;
    } else {
      K.top = 0x4c565f;
      K.bottom = 0x7b858b;
      K.exponent = 0.7;
      K.fogNear = 24;
      K.fogFar = map === "forest" ? 320 : 640;
      L.sun = 0.22;
      L.sunColor = 0xc9d4dc;
      L.hemi = hemi * 1.02;
      L.skyColor = 0xaab6c0;
      L.groundColor = mixHex(gnd, 0x20262a, 0.35);
      S.look.hour = [0.08, 0, 0];
      S.look.cloud = [0.52, 0.55, 0.58];
      S.look.cover = [1, 0];
      S.lum = 0.62;
    }
    S.exposure = q.exposure;
    S.sunAt = q.sunDir || null;
    q.fill = S.dark ? 0x8ea4d0 : id === "dusk" ? 0x9aa2cc : null;
    return q;
  };

  /* WHAT BURNS LIGHTS THE GROUND ROUND IT, with no light in the scene: up to eight
     places at a time, given to every big still surface's own shader. */
  const NL = CBZ.deviceClass === "phone" ? 4 : 8,
    uP = { value: [] },
    uC = { value: [] },
    GLOW = [],
    CAND = [];
  for (let i = 0; i < NL; i++) {
    uP.value.push(new THREE.Vector4(0, 0, 0, 0));
    uC.value.push(new THREE.Vector3());
  }
  // a flare lights what is under it and leaves the rest to the moon: x, z, how high it hangs, how much of the light is its
  const uF = { value: new THREE.Vector4(0, 0, 200, 0) };
  const AT = "#include <tonemapping_fragment>",
    FOGV = "#include <fog_vertex>",
    DECL = "uniform vec4 uLampP[" + NL + "];\nuniform vec3 uLampC[" + NL + "];\nuniform vec4 uFlare;\n";
  const POS = "vec4 lW = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n lW = instanceMatrix * lW;\n#endif\n vLampW = (modelMatrix * lW).xyz;\n";
  const FALL =
    "vec2 fD = (vLampW.xz - uFlare.xy) / uFlare.z; float fA = 1.0 + dot(fD, fD); float lampF = 1.0 - uFlare.w * (1.0 - 1.0 / (fA * sqrt(fA)));\n";
  const EACH =
    "for (int i = 0; i < " + NL + "; i++) { vec3 lD = uLampP[i].xyz - vLampW; float l2 = dot(lD, lD); lS += uLampC[i] * uLampP[i].w / (5.0 + l2) * ";
  // many: a card of wheat, a tree. Thin, and one over the other: theirs is worked out at the corners
  function lamp(mat, many) {
    if (!mat || mat.isShaderMaterial || mat.isRawShaderMaterial || !mat.userData || mat.userData.lamp) return mat;
    mat.userData.lamp = mat.userData.progKey = true;
    const prev = mat.onBeforeCompile,
      k0 = mat.customProgramCacheKey ? mat.customProgramCacheKey() : "";
    mat.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      if (sh.vertexShader.indexOf(FOGV) < 0 || sh.fragmentShader.indexOf(AT) < 0) return;
      sh.uniforms.uLampP = uP;
      sh.uniforms.uLampC = uC;
      sh.uniforms.uFlare = uF;
      if (many) {
        sh.vertexShader =
          DECL +
          "varying vec4 vLampL;\n" +
          sh.vertexShader.replace(FOGV, FOGV + "\n{ vec3 vLampW, lS = vec3(0.0);\n" + POS + EACH + "0.6; }\n" + FALL + "vLampL = vec4(lS, lampF); }");
        sh.fragmentShader =
          "varying vec4 vLampL;\n" +
          sh.fragmentShader.replace(AT, "gl_FragColor.rgb = gl_FragColor.rgb * vLampL.w + diffuseColor.rgb * vLampL.rgb;\n" + AT);
        return;
      }
      sh.vertexShader = "varying vec3 vLampW;\n" + sh.vertexShader.replace(FOGV, FOGV + "\n{ " + POS + " }");
      sh.fragmentShader =
        DECL +
        "varying vec3 vLampW;\n" +
        sh.fragmentShader.replace(
          AT,
          "{ vec3 lN = normalize(cross(dFdx(vLampW), dFdy(vLampW))), lS = vec3(0.0);\n" +
            EACH +
            "(0.2 + 0.8 * abs(dot(lN, lD)) / sqrt(l2 + 0.01)); }\n" +
            FALL +
            "gl_FragColor.rgb = gl_FragColor.rgb * lampF + diffuseColor.rgb * lS; }\n" +
            AT
        );
    };
    mat.customProgramCacheKey = function () {
      return k0 + "|lamp" + NL + (many ? "v" : "");
    };
    mat.needsUpdate = true;
    return mat;
  }
  function dress() {
    let n = 0;
    const land = CBZ.npcwar.landOnly;
    CBZ.scene.traverse(function (o) {
      if (o.isInstancedMesh) {
        const m = o.material;
        if (m && !Array.isArray(m) && !m.transparent && m.userData && !m.userData.lamp && n < 90) {
          lamp(land ? land(m) : m, true);
          n++;
        }
        return;
      } // (crops, hedges, trees, what lies about)
      if (!o.isMesh || o.isSkinnedMesh || !o.geometry || !o.material || n > 70) return;
      const L = Array.isArray(o.material) ? o.material : [o.material];
      let big = false;
      for (let i = 0; i < L.length; i++) if (L[i] && L[i].userData && L[i].userData.land) big = true;
      if (!big) {
        try {
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
          big = o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.z) > 9;
        } catch (e) {
          return;
        }
      }
      if (big)
        for (let i = 0; i < L.length; i++)
          if (L[i] && !L[i].transparent && L[i].userData && !L[i].userData.lamp) {
            lamp(L[i]);
            n++;
          }
    });
    if (land)
      CBZ.npcwar.landOnly = function (m) {
        return lamp(land(m));
      }; // (a crater's own ground, dug later: arenas/ground.js)
  }
  // a flash: a shell going off, a gun. w is what it is worth at a metre
  S.flash = function (p, w, life, r, g, b) {
    if (!S.dark || !p) return;
    if (GLOW.length > 40) GLOW.shift();
    GLOW.push({ x: p.x, y: p.y + 0.8, z: p.z, w: w, t: 0, life: life, r: r, g: g, b: b });
  };
  function lamps(dt) {
    CAND.length = 0;
    const f = cam.focus;
    const add = function (x, y, z, w, r, g, b) {
      const dx = x - f.x,
        dz = z - f.z;
      CAND.push({ x: x, y: y, z: z, w: w, r: r, g: g, b: b, k: w / (900 + dx * dx + dz * dz) });
    };
    for (let i = GLOW.length - 1; i >= 0; i--) {
      const q = GLOW[i];
      q.t += dt;
      if (q.t >= q.life) {
        GLOW.splice(i, 1);
        continue;
      }
      const k = 1 - q.t / q.life;
      add(q.x, q.y, q.z, q.w * k * k, q.r, q.g, q.b);
    }
    let i = 0;
    M.busy.forEach(function (u) {
      const b = u.blaze ? u.blaze.k : 0;
      if (b < 0.1) return;
      const t = wallT * 9 + ++i * 3.7,
        n = 0.78 + 0.13 * Math.sin(t) + 0.09 * Math.sin(t * 2.3 + 1);
      add(u.pos.x, u.pos.y + (u.vheight || 2.4) + 0.8, u.pos.z, 62 * b * n, 1, 0.42, 0.13);
    });
    for (let i = 0; i < rockets.length && CAND.length < 40; i++) {
      const r = rockets[i];
      if (r.shell || r.ke || !(r.t > 0.05) || r.t > 2.5) continue;
      add(r.pos.x, r.pos.y, r.pos.z, 26, 1, 0.66, 0.36);
    }
    CAND.sort(function (a, b) {
      return b.k - a.k;
    });
    for (let i = 0; i < NL; i++) {
      const c = CAND[i];
      if (c) {
        uP.value[i].set(c.x, c.y, c.z, c.w);
        uC.value[i].set(c.r, c.g, c.b);
      } else uP.value[i].w = 0;
    }
  }

  /* ------------------------------------------------------------ FLARES */
  const LIT = [],
    FD = new THREE.Vector3(),
    KC = new THREE.Color(),
    MOONC = new THREE.Color(),
    FLC = new THREE.Color(0xffe6b4);
  let litT = 0,
    wallT = 0,
    SP = null,
    eye = 1,
    kLast = 0;
  S.key = null; // (begin.js sunRig: the way the key light comes from while a flare has it)
  function burn(f) {
    const t = simT - f.at;
    return t < 0 || t > f.life ? 0 : Math.min(1, t / 0.7) * Math.min(1, (f.life - t) / 3.5) * (0.93 + 0.07 * Math.sin(t * 23 + f.x));
  }
  // one put up over a place: `delay` seconds until it opens
  S.flare = function (x, z, delay, team, o) {
    o = o || {};
    const h = o.h || 240;
    S.stats.flares++;
    const f = {
      x: x,
      z: z,
      y: HOST.groundAt(x, z) + h,
      h: h,
      at: simT + delay,
      t0: simT,
      life: o.life || 52,
      fall: o.fall || 3.7,
      team: team,
      from: o.from || null,
      open: false,
      puff: 0,
    };
    S.flares.push(f);
    return f;
  };
  function flares(dt) {
    for (let i = S.flares.length - 1; i >= 0; i--) {
      const f = S.flares[i],
        t = simT - f.at;
      if (t < 0) {
        // on its way up: a hand flare is a spark climbing off the man who fired it
        if (!f.from) continue;
        const k = 1 + t / Math.max(0.1, f.at - f.t0),
          e = 1 - (1 - k) * (1 - k);
        f.puff -= dt;
        if (f.puff > 0) continue;
        f.puff = 0.05;
        const x = f.from.x + (f.x - f.from.x) * k,
          z = f.from.z + (f.z - f.from.z) * k,
          y = f.from.y + (f.y - f.from.y) * e;
        if (CBZ.munitions && CBZ.munitions.fire && near({ x: x, y: y, z: z }, 900)) {
          try {
            CBZ.munitions.fire(x, y, z, 0, -4, 0, 0.5, 0.15, 0.55, 0.9, 1, 0.75, 0.4, { drag: 1 });
            CBZ.munitions.smoke(x, y, z, 0, 0, 0, 0.2, 1, 1.6, 0.3, 0.5, 0.5, 0.5, { wind: 1 });
          } catch (e) {}
        }
        continue;
      }
      if (!f.open) {
        f.open = true;
        litT = 0;
        if (near(f, 1500)) M.sfx("explosion", f, { volume: 0.16, pitch: 2.4 });
        caught(f);
      }
      f.y -= f.fall * dt;
      f.x += S.wind.x * 1.5 * dt;
      f.z += S.wind.z * 1.5 * dt;
      const g = HOST.groundAt(f.x, f.z);
      if (t > f.life || f.y < g + 3) {
        S.flares.splice(i, 1);
        litT = 0;
        continue;
      }
      f.puff -= dt;
      if (f.puff <= 0 && CBZ.munitions && CBZ.munitions.smoke && near(f, 900)) {
        f.puff = 0.35;
        try {
          CBZ.munitions.smoke(f.x, f.y + 3, f.z, 0, 1.6, 0, 0.5, 5.5, 8, 0.09, 1, 0.92, 0.76, { drag: 0.6, wind: 1, fadeIn: 1.2 });
          if (fxr() < 0.5) CBZ.munitions.fire(f.x, f.y, f.z, fxr() - 0.5, -9 - fxr() * 6, fxr() - 0.5, 0.25, 0.08, 0.9, 0.9, 1, 0.85, 0.6, {});
        } catch (e) {}
      }
    }
  }
  // it opens over them: whoever is up and moving out there drops where he is
  function caught(f) {
    if (f.team) S.stats.froze += M.flatNear(f.x, f.z, 125, 0.6, f.team === "red" ? "blue" : "red", true);
  }
  function sprites() {
    if (SP || !THREE.Sprite) return SP;
    SP = [];
    let tex = null;
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const x = c.getContext("2d"),
        g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.12, "rgba(255,246,222,0.9)");
      g.addColorStop(0.3, "rgba(255,220,160,0.25)");
      g.addColorStop(1, "rgba(255,200,130,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
      tex = new THREE.CanvasTexture(c);
    } catch (e) {
      return SP;
    }
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })
      );
      s.visible = false;
      s.renderOrder = 950;
      s.name = "flare";
      s.userData.dynamic = true;
      s.raycast = function () {};
      CBZ.scene.add(s);
      SP.push(s);
    }
    return SP;
  }
  function lit(x, z) {
    for (let i = 0; i < LIT.length; i += 3) {
      const dx = x - LIT[i],
        dz = z - LIT[i + 1];
      if (dx * dx + dz * dz < LIT[i + 2]) return true;
    }
    return false;
  }
  function litUp() {
    LIT.length = 0;
    for (let i = 0; i < S.flares.length; i++) {
      const f = S.flares[i],
        k = burn(f);
      if (k < 0.15) continue;
      const h = f.y - HOST.groundAt(f.x, f.z),
        r = Math.min(170, 70 + h * 0.6) * Math.min(1, h / 25 + 0.3);
      LIT.push(f.x, f.z, r * r);
    }
    M.busy.forEach(function (u) {
      const b = u.blaze ? u.blaze.k : 0;
      if (b > 0.25) LIT.push(u.pos.x, u.pos.z, 26 * 26 * b);
    });
  }

  /* WHO PUTS ONE UP. The side with the worse eyes, when somebody out there is shooting
     at it or it is lying in wait and hears them come. The other leaves the dark alone. */
  const SIDE = { red: null, blue: null };
  function sides() {
    ["red", "blue"].forEach(function (t) {
      const n = t === "red" ? SET.redN : SET.blueN,
        u = t === "red" ? SET.redU : SET.blueU;
      SIDE[t] = {
        n: CBZ.battleRoster.has(u, "men") ? Math.min(14, 3 + Math.ceil(n / 15)) : 0,
        eye: REACH[t === "red" ? SET.redT : SET.blueT] || 100,
        next: 6 + lcg() * 8,
        shots: 0,
        shotT: -99,
      };
    });
  }
  function putUp(t) {
    const A = SIDE[t],
      foe = t === "red" ? "blue" : "red",
      B = SIDE[foe];
    if (stats[foe].shots > A.shots) {
      A.shots = stats[foe].shots;
      A.shotT = simT;
    }
    if (!A.n || simT < A.next) return;
    const C = teamCOM[t],
      E = teamCOM[foe];
    if (!C || !E) return;
    const d = Math.hypot(E.x - C.x, E.z - C.z);
    if (d > 340 || (A.eye > 180 && A.eye >= B.eye)) return;
    if (!(simT - A.shotT < 5) && !(ORDER[t] === "hold" && d < 170)) return;
    const q = densestCellOf(foe) || E;
    for (let i = 0; i < S.flares.length; i++)
      if (Math.hypot(S.flares[i].x - q.x, S.flares[i].z - q.z) < 130) {
        A.next = simT + 8;
        return;
      }
    let by = null,
      bd = 1e9;
    for (let i = 0; i < men.length; i++) {
      const m = men[i];
      if (m.team !== t || m.dead || m.downed || m.fled || m.beast || m.vehicle || m._exit) continue;
      const e = Math.hypot(m.pos.x - C.x, m.pos.z - C.z);
      if (e < bd) {
        bd = e;
        by = m;
      }
    }
    const p = by ? by.pos : C,
      k = Math.min(1, 260 / Math.max(1, Math.hypot(q.x - p.x, q.z - p.z))),
      x = p.x + (q.x - p.x) * k + (lcg() - 0.5) * 50,
      z = p.z + (q.z - p.z) * k + (lcg() - 0.5) * 50,
      y = HOST.groundAt(p.x, p.z) + 1.9;
    A.n--;
    A.next = simT + 24 + lcg() * 16;
    S.stats.hand++;
    S.flare(x, z, 2.4, t, { h: 165, life: 34, fall: 3.2, from: { x: p.x, y: y, z: p.z } });
    if (near(p, 400)) {
      M.sfx("whoosh", { x: p.x, y: y, z: p.z }, { volume: 0.5, pitch: 1.3 });
      if (CBZ.muzzleFlash)
        try {
          CBZ.muzzleFlash({ x: p.x, y: y + 0.4, z: p.z }, { scale: 1.2, dir: { x: 0, y: 1, z: 0 } });
        } catch (e) {}
    }
  }

  /* ------------------------------------------------------------ HOW FAR A MAN IS SEEN */
  const REACH = { civ: 50, thug: 56, pro: 120, elite: 220, swat: 290 }; // under the moon, a man on his feet, by who is looking
  const PALE = { dunes: 1.15, snow: 1.35, grass: 0.95, forest: 0.6, city: 1.1, water: 1.3, arena: 1.2 }[map] || 1.05,
    THIN = { rain: 230, snow: 115, dust: 105 }[kind] || 0,
    HOT = S.dark ? 1500 : { rain: 620, snow: 360, dust: 300 }[kind] || 1e9;
  const NOEYES = /^(technical|m35_truck|fmtv|hmmwv)$/; // (no thermal sight on these: the gunner has his own eyes)
  const reach = function (trn) {
      return S.dark ? (REACH[trn] || 90) * PALE : THIN * (map === "forest" ? 0.7 : 1);
    },
    RT = [];
  const FL2 = S.dark ? 650 * 650 : THIN * THIN * 2.6;
  function glare(dx, dz, d2) {
    const v = S.sunAt,
      h = v ? Math.hypot(v[0], v[2]) : 0;
    return h > 0 && d2 > 160 * 160 && (dx * v[0] + dz * v[2]) / (h * Math.sqrt(d2)) > 0.94;
  }
  // the crews and the men the page moves (fire.js eyeLos)
  S.hides = !on
    ? null
    : function (m, o) {
        const dx = o.pos.x - m.pos.x,
          dz = o.pos.z - m.pos.z,
          d2 = dx * dx + dz * dz;
        if (d2 < 400) return false;
        if (id === "dusk") return !m.vehicle && glare(dx, dz, d2);
        let R = (m.vehicle || m.air) && !m.blind && !NOEYES.test(m.unitId || "") ? HOT : m.beast ? 210 : reach(m.tier);
        R *=
          o.vehicle || o.air
            ? 2.3
            : o.stance === "prone"
              ? 0.55
              : o.stance === "crouch"
                ? 0.8
                : o.beast
                  ? Math.max(0.8, Math.min(2.2, (o.rad || 0.45) / 0.45))
                  : 1;
        if (o.speed > 2) R *= 1.25;
        if (d2 <= R * R || (simT - (o.lastShotT != null ? o.lastShotT : -99) < 1.4 && d2 < FL2)) return false;
        if (!S.dark) return true;
        return !(o.blaze && o.blaze.k > 0.3) && !lit(o.pos.x, o.pos.z);
      };
  // can a man of this training, standing there, make out that ground (mortars.js: the spotter)
  S.shows = function (ax, az, trn, x, z) {
    if (!on || id === "dusk") return true;
    const d = Math.hypot(x - ax, z - az);
    return d < reach(trn) * (S.dark ? 1.3 : 1) || (S.dark && lit(x, z));
  };
  // the infantry core's men, row on row (core/infantry.js inDark)
  function rowDark(r, o) {
    const C = STORE.cols,
      dx = C.x[o] - C.x[r],
      dz = C.z[o] - C.z[r],
      d2 = dx * dx + dz * dz;
    if (d2 < 400) return false;
    if (id === "dusk") return glare(dx, dz, d2);
    const ty = C.typ[r];
    let R = RT[ty];
    if (R === undefined) {
      const T = MASS.I.types[ty];
      R = RT[ty] = reach(T && T.trn);
    }
    const p = C.post[o];
    if (p === 2) R *= 0.55;
    else if (p === 1) R *= 0.8;
    if (C.vx[o] * C.vx[o] + C.vz[o] * C.vz[o] > 4) R *= 1.25;
    if (d2 <= R * R || (simT - C.flashT[o] < 1.4 && d2 < FL2)) return false;
    return !(S.dark && lit(C.x[o], C.z[o]));
  }

  /* ------------------------------------------------------------ THE GROUND UNDER IT */
  const GO = { v: 1, a: 1, g: 1 },
    SOFT = kind === "rain" ? { grass: 1, forest: 1, dunes: 0.4, city: 0, water: 0 }[map] : kind === "snow" ? 0.7 : 0;
  const soft = SOFT == null ? (kind ? 0.35 : 0) : SOFT;
  S.going = !kind
    ? null
    : function (u, ctrl, dt) {
        if (u.air || u.drone) return null;
        const tr = u.def.drive === "tracked",
          v = Math.abs(u.ds.v || 0);
        GO.v = (tr ? 1 - 0.14 * soft : 1 - 0.38 * soft) * (kind === "dust" ? 0.7 : kind === "snow" ? 0.8 : 0.94);
        GO.a = tr ? 1 - 0.2 * soft : 1 - 0.45 * soft;
        GO.g = kind === "dust" ? 0.9 : 0.72 - 0.2 * soft;
        if (tr || !soft || kind !== "rain") return GO;
        // A SOFT PLACE. The heavier, the sooner; the slower he goes in, the surer. The wheels spin, it settles, and it takes him some seconds of forward and back to climb out
        if (!u._bog) {
          u._way = (u._way || 0) + v * dt;
          if (u._way > 14) {
            u._way = 0;
            if (simT > (u._bogT || 25) && v > 0.6 && lcg() < 0.05 * soft * Math.min(2.2, bodyKg(u) / 9000) * (v < 5 ? 1.5 : 1)) {
              u._bog = { t: 0, need: 5 + lcg() * 7, x: u.pos.x, z: u.pos.z };
              S.stats.bogged++;
            }
          }
          return GO;
        }
        const b = u._bog;
        b.t += Math.abs(ctrl.throttle || 0) > 0.15 ? dt : 0;
        const rock = Math.sin(b.t * 2.6);
        GO.v = 0.05 + 0.05 * Math.max(0, rock);
        GO.a = 0.5;
        if (ctrl.throttle) ctrl.throttle = rock > -0.2 ? Math.abs(ctrl.throttle) : -0.7;
        u._sink = Math.min(0.24, (u._sink || 0) + dt * 0.05);
        mud(u, dt);
        if (b.t > b.need) {
          u._bog = null;
          u._bogT = simT + 40;
          if (CBZ.battleGround && CBZ.battleGround.mark) {
            const c = Math.cos(u.h),
              s = Math.sin(u.h);
            for (let i = -1; i <= 1; i += 2)
              CBZ.battleGround.mark(b.x + c * i * (u.vwid || 1.2) * 0.8, b.z - s * i * (u.vwid || 1.2) * 0.8, u.h, 4, 0.55, 3.4, 1);
          }
        }
        return GO;
      };
  function mud(u, dt) {
    // off the spinning wheels, back and up
    u._mudT = (u._mudT || 0) - dt;
    if (u._mudT > 0 || !near(u.pos, 160) || !CBZ.munitions || !CBZ.munitions.smoke) return;
    u._mudT = 0.06;
    const c = Math.cos(u.h),
      s = Math.sin(u.h),
      k = fxr() < 0.5 ? -1 : 1,
      x = u.pos.x - s * u.vlen * 0.6 + c * k * (u.vwid || 1.2) * 0.8,
      z = u.pos.z - c * u.vlen * 0.6 - s * k * (u.vwid || 1.2) * 0.8;
    try {
      for (let i = 0; i < 2; i++)
        CBZ.munitions.smoke(
          x,
          u.pos.y + 0.25,
          z,
          -s * (3 + fxr() * 4) + (fxr() - 0.5) * 2,
          2.5 + fxr() * 3,
          -c * (3 + fxr() * 4) + (fxr() - 0.5) * 2,
          0.06,
          0.16,
          0.8,
          0.9,
          0.2,
          0.15,
          0.1,
          { rise: -9 }
        );
    } catch (e) {}
  }

  /* ------------------------------------------------------------ THE STORM, SEEN AND HEARD */
  let gust = 0,
    sheet = 0,
    bed = null;
  function blow(dt) {
    gust = 0.62 + 0.24 * Math.sin(wallT * 0.31) + 0.14 * Math.sin(wallT * 0.83 + 2);
    const W = CBZ.weatherDrive;
    if (W && kind !== "dust")
      W(
        kind === "snow"
          ? { rain: 0, snow: 0.95, wind: S.wind.v * gust, windDir: S.wind, lightning: 0, fog: 0 }
          : { rain: 0.86, snow: 0, wind: S.wind.v * gust, windDir: S.wind, lightning: 0.45, fog: 0 },
        1
      );
    if (kind === "rain" || !CBZ.camera || !CBZ.munitions || !CBZ.munitions.smoke) return;
    // banks of it going by the lens
    sheet -= dt;
    if (sheet > 0 || CBZ.camera.position.y - HOST.groundAt(CBZ.camera.position.x, CBZ.camera.position.z) > 90) return;
    sheet = (kind === "dust" ? 0.09 : 0.16) / gust;
    const p = CBZ.camera.position,
      a = (fxr() - 0.5) * 70,
      b = -(18 + fxr() * 24),
      x = p.x + S.wind.x * b - S.wind.z * a,
      z = p.z + S.wind.z * b + S.wind.x * a,
      v = S.wind.v * gust,
      dust = kind === "dust";
    try {
      CBZ.munitions.smoke(
        x,
        HOST.groundAt(x, z) + 0.4 + fxr() * (dust ? 5 : 2),
        z,
        S.wind.x * v,
        0.5,
        S.wind.z * v,
        3,
        8 + fxr() * 4,
        3.6,
        dust ? 0.17 : 0.13,
        dust ? 0.72 : 0.95,
        dust ? 0.58 : 0.97,
        dust ? 0.4 : 1,
        { drag: 0 }
      );
    } catch (e) {}
  }
  function sound() {
    const c = CBZ.getAudioCtx && CBZ.getAudioCtx();
    if (!c || c.state !== "running" || !c.createBiquadFilter) return;
    if (!bed || bed.c !== c) {
      const rate = 22050,
        n = c.createBuffer(1, rate * 3, rate),
        d = n.getChannelData(0);
      let s = 7919;
      for (let i = 0; i < d.length; i++) {
        s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
        d[i] = (s / 0x7fffffff) * 1.6 - 0.8;
      }
      const out = (CBZ.audioLoopBus && CBZ.audioLoopBus()) || c.destination;
      bed = { c: c };
      const chain = function (type, f, q, rateK, buf) {
        const src = c.createBufferSource(),
          F = c.createBiquadFilter(),
          g = c.createGain();
        src.buffer = buf || n;
        src.loop = true;
        src.playbackRate.value = rateK;
        F.type = type;
        F.frequency.value = f;
        F.Q.value = q;
        g.gain.value = 0;
        src.connect(F);
        F.connect(g);
        g.connect(out);
        src.start(0, Math.random() * 2);
        return { f: F, g: g };
      };
      if (kind === "rain") {
        bed.hiss = chain("bandpass", 3400, 0.35, 1);
        bed.body = chain("lowpass", 460, 0.3, 0.7);
      }
      if (kind) bed.wind = chain("bandpass", 320, 1.6, 0.6);
      // a warm night in the grass, when nobody has fired for a while
      if (S.dark && /grass|forest|island|field/.test(map)) {
        const w = c.createBuffer(1, rate * 4, rate),
          e = w.getChannelData(0);
        for (let v = 0; v < 5; v++) {
          const f = 3900 + v * 260,
            p = 0.31 + v * 0.057;
          for (let i = 0; i < e.length; i++) {
            const t = i / rate,
              q = t % p;
            if (q < 0.13) e[i] += Math.sin(6.2832 * f * t) * Math.pow(Math.max(0, Math.sin(q * 6.2832 * 23)), 2) * (0.1 + 0.05 * (v & 1));
          }
        }
        bed.bugs = chain("highpass", 2600, 0.3, 1, w);
      }
    }
    const t = c.currentTime,
      h = Math.max(0, CBZ.camera.position.y - HOST.groundAt(CBZ.camera.position.x, CBZ.camera.position.z)),
      low = 1 / (1 + h / 45),
      set = function (b, v) {
        if (b) b.g.gain.setTargetAtTime(v, t, 0.4);
      };
    set(bed.hiss, 0.085 * (0.45 + 0.55 * low));
    set(bed.body, 0.1 * low);
    if (bed.wind) {
      set(bed.wind, (kind === "rain" ? 0.07 : 0.2) * gust);
      bed.wind.f.frequency.setTargetAtTime(200 + 330 * gust + 40 * Math.sin(wallT * 1.7), t, 0.5);
    }
    set(bed.bugs, simT - (QUAL.lastShotT || -99) > 14 ? 0.05 * low : 0);
  }

  /* ------------------------------------------------------------ EVERY FRAME */
  function frame(dt) {
    dt = Math.min(0.1, dt || 0.016);
    wallT += dt;
    if (!started || !HOST) return;
    if (kind) blow(speed > 0 ? dt : 0.001);
    sound();
    if (S.fogC && CBZ.scene.fog && !(typeof SEA === "object" && SEA.under)) CBZ.scene.fog.color.copy(S.fogC);
    if (!S.dark) return;
    const sun = CBZ.micro.sun,
      hemi = CBZ.micro.hemiLight,
      L = sprites(),
      f = cam.focus;
    let best = null,
      bk = 0;
    if (speed > 0) lamps(dt);
    for (let i = 0; i < S.flares.length; i++) {
      const q = S.flares[i],
        k = burn(q);
      if (!k) continue;
      const d = Math.hypot(q.x - f.x, q.z - f.z),
        w = k * Math.max(0, 1 - d / 460);
      if (w > bk) {
        bk = w;
        best = q;
      }
    }
    if (L)
      for (let i = 0; i < L.length; i++) {
        const q = S.flares[i],
          k = q ? burn(q) : 0;
        L[i].visible = k > 0.01;
        if (!L[i].visible) continue;
        const d = Math.sqrt(camDist2(q));
        L[i].position.set(q.x, q.y, q.z);
        L[i].scale.setScalar(Math.max(14, d * 0.075) * (0.6 + 0.4 * k));
        L[i].material.opacity = k;
      }
    kLast += (bk - kLast) * Math.min(1, dt * 10);
    if (!sun) return;
    if (best && bk > 0.04) {
      // it swings under its canopy, and every shadow on the field swings with it
      const t = simT - best.at;
      FD.set(
        best.x + Math.sin(t * 1.55) * best.h * 0.07 - f.x,
        Math.max(30, best.y - f.y),
        best.z + Math.cos(t * 1.21) * best.h * 0.07 - f.z
      ).normalize();
      if (FD.y < 0.2) {
        FD.y = 0.2;
        FD.normalize();
      }
      S.key = FD;
      sun.intensity = sun.intensity * (1 - kLast) + 0.5 * kLast;
      uF.value.set(best.x, best.z, Math.max(45, best.y - HOST.groundAt(best.x, best.z)), kLast * 0.9);
      sun.color.copy(KC.copy(MOONC).lerp(FLC, Math.min(1, kLast * 1.8)));
      if (hemi) hemi.intensity *= 1 + kLast * 1.4;
    } else {
      S.key = null;
      sun.color.copy(MOONC);
      uF.value.w = 0;
    }
    // the eye: opens in the dark, shuts when something goes up
    eye += ((kLast > 0.1 ? 1 - 0.22 * kLast : 1.12) - eye) * Math.min(1, dt * (kLast > 0.1 ? 4 : 0.35));
    if (CBZ.renderer && S.exposure) CBZ.renderer.toneMappingExposure = S.exposure * eye;
    CBZ.smokeLum = 0.3 + 0.7 * kLast;
  }
  let sideT = 0;
  M.parts.push(function (dt) {
    // on the battle's own clock
    if (!on) return;
    if (MASS.I && !MASS.I.dark) MASS.I.dark = rowDark;
    if (!S.dark) return;
    flares(dt);
    litT -= dt;
    if (litT <= 0) {
      litT = 0.3;
      litUp();
    }
    sideT -= dt;
    if (sideT <= 0 && teamCOM.red && teamCOM.blue) {
      sideT = 1;
      if (!SIDE.red) sides();
      putUp("red");
      putUp("blue");
    }
  });
  // begin.js, when the ground is up and before it is settled
  S.start = function () {
    if (!on) return;
    const V = CBZ.npcwar.veil,
      a = hash2(SET.map.length, 7, 31) * 6.283;
    S.wind.x = Math.cos(a);
    S.wind.z = Math.sin(a);
    S.wind.v = kind === "dust" ? 17 : kind === "snow" ? 14 : kind === "rain" ? 8 : 1;
    S.exposure = S.exposure || (CBZ.renderer && CBZ.renderer.toneMappingExposure);
    if (V && V.wind && kind) {
      V.wind.x = S.wind.x * (kind === "rain" ? 2 : 4.5);
      V.wind.z = S.wind.z * (kind === "rain" ? 2 : 4.5);
      V.wash = kind === "rain" ? 0.7 : 0.55;
    }
    if (CBZ.scene.fog) S.fogC = CBZ.scene.fog.color.clone();
    if (CBZ.micro.sun) MOONC.copy(CBZ.micro.sun.color);
    if (S.dark) {
      CBZ.nightAmount = 0.9;
      CBZ.sunHeight = -0.4;
      dress();
      // what goes off is seen on the ground round it
      const boom = STUDIO.boom,
        mf = CBZ.muzzleFlash;
      if (boom)
        STUDIO.boom = function (p, o) {
          const w = Math.cbrt(Math.max(0.05, (o && (o.W || (o.mun === "m821" ? 0.7 : 0) || (o.power || 0.6) * 0.5)) || 0.4));
          S.flash(p, 520 * w, 0.22 + 0.2 * w, 1, 0.68, 0.38);
          return boom.apply(this, arguments);
        };
      let last = 0;
      if (mf)
        CBZ.muzzleFlash = function (p, o) {
          if (wallT - last > 0.03 && near(p, 420)) {
            last = wallT;
            S.flash(p, 11 * ((o && o.scale) || 1), 0.07, 1, 0.74, 0.42);
          }
          return mf.apply(this, arguments);
        };
    }
    if ((kind === "rain" || kind === "snow") && CBZ.studio && CBZ.studio.need) {
      try {
        const w = CBZ.studio.need(["weather"]);
        if (w && w.catch)
          w.catch(function (e) {
            console.warn("[conditions]", e);
          });
      } catch (e) {
        console.warn("[conditions]", e);
      }
    }
    if (CBZ.onAlways) CBZ.onAlways(95, frame);
  };
});

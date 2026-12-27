/* ============================================================
   world/prisonworks.js — THE PRISON'S WATER AND ITS MACHINES RUN.

   Every cell had a stainless toilet and basin nobody could use, the showers
   were dry pipes men stood under, the washers were four boxes with a round
   window and the boilers were cold. This is what they do.

   1. WATER. Each fitting is a record in CBZ.prisonPlumbing, put there by
      whoever drew it (world/cellblock.js toiletSink / showerAlcove /
      utilityAlcove, world/prisonkit.js combi). A fitting has a tap, a pan, or
      a rose; it runs because somebody pressed its button: the player (one
      verb, chosen by what he is looking at), or a man who has walked up to it.
      What runs is seen (stream, swirl, spray, a wet floor that dries) and
      heard where it is (systems/prisonsound.js).

   2. A PAN CAN BE STOPPED UP. Small things go down it, which is where they go
      when a search is coming; each leaves something in the trap. A sheet stops
      it at once. A stopped pan that is flushed comes over the rim, and three
      flushes jam the valve open: the water crosses the cell, goes out under
      the bars and off the edge of the gallery. An officer who can get there
      comes, shuts that cell's water at the wall and writes up whoever he finds
      in there. The water is back on when the plumber has been.

   3. RUNNING WATER AND MACHINES COVER A NOISE. guardHear asks
      CBZ.prisonNoiseMask: a saw next to a running tap carries half as far.

   4. THE MACHINES. Washers turn their loads through the working day, the
      boilers fire and rest in turn, the kettles steam before a meal, two wall
      fans turn at the end of the hall. The blackout stops every one of them.

   Nothing here thinks per frame unless it is running and near; every effect
   is a small pool of meshes moved by its shader.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.definePrison) return;
  const THREE = window.THREE;
  const MOB = function () { return !!CBZ.isMobileDevice; };
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  /* ==========================================================
     1. HOW WATER LOOKS. One clock and four little shaders. `uL` is how lit the
        spot is, so water in a dark cell is dark.
     ========================================================== */
  const T = { value: 0 };
  const NOISE = "float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n" +
    "float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}\n";
  const shader = function (uni, vert, frag, o) {
    uni.uT = T; uni.uL = { value: 1 };
    return new THREE.ShaderMaterial(Object.assign({ uniforms: uni, vertexShader: vert, fragmentShader: NOISE + frag, transparent: true, depthWrite: false }, o || {}));
  };
  // a rope of water from a spout: necks as it falls, never quite still
  function streamMat() {
    return shader({ uR: { value: 0.007 } },
      "uniform float uT,uR;varying vec2 vU;varying float vN;void main(){vU=uv;float k=uR*(0.72+0.42*uv.y+0.10*sin(uv.y*31.+uT*38.)+0.06*sin(uv.y*73.-uT*61.));" +
      "vec3 p=vec3(position.x*k,position.y,position.z*k);p.x+=sin(uv.y*9.+uT*7.)*uR*0.16*(1.-uv.y);vec4 m=modelViewMatrix*vec4(p,1.);vN=abs(normalize(normalMatrix*normal).z);gl_Position=projectionMatrix*m;}",
      "uniform float uT,uL;varying vec2 vU;varying float vN;void main(){float s=n2(vec2(vU.x*9.,vU.y*7.+uT*13.));float e=1.-vN;" +
      "gl_FragColor=vec4((vec3(.62,.70,.74)+s*.38+e*.25)*uL,.30+.34*s*e+.22*e);}");
  }
  // the pan: a still surface that spins down a hole and comes back
  function panMat() {
    return shader({ uSpin: { value: 0 } },
      "varying vec2 vP;varying vec3 vW;void main(){vP=position.xz;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
      "uniform float uT,uL,uSpin;varying vec2 vP;varying vec3 vW;void main(){float r=length(vP),a=atan(vP.y,vP.x);" +
      "float w=sin(a*3.+log(r+.05)*7.+uT*11.)*.5+.5;float f=n2(vec2(a*4.+uT*5.,r*13.-uT*3.));" +
      "vec3 V=normalize(cameraPosition-vW);float fr=pow(1.-max(V.y,0.),3.);" +
      "vec3 c=mix(vec3(.20,.25,.26),vec3(.72,.78,.80),fr*.7+uSpin*(w*.42+f*.4));c+=smoothstep(.75,.8,n2(vP*6.+uT*.4))*.12*(1.-uSpin);" +
      "c*=1.-uSpin*.6*smoothstep(.34,.0,r);gl_FragColor=vec4(c*uL,(.55+.35*uSpin)*(1.-smoothstep(.93,1.,r)));}");
  }
  /* Water in the air: thin quads the shader drops from a mouth of uS.x by uS.y
     metres, spreading at uS.z and leaning at uD; nothing on the CPU moves. */
  function sprayGeo(n) {
    const seed = [], c = [], idx = [], pos = [];
    for (let i = 0; i < n; i++) {
      const a = CBZ.hash01 ? CBZ.hash01(i, 1, 71) : (i * 0.618) % 1, b = CBZ.hash01 ? CBZ.hash01(i, 2, 72) : (i * 0.414) % 1, p = (i * 0.7548776) % 1;
      for (const q of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { seed.push(a, b, p); c.push(q[0], q[1]); pos.push(0, 0, 0); }
      const k = i * 4; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aS", new THREE.Float32BufferAttribute(seed, 3));
    g.setAttribute("aC", new THREE.Float32BufferAttribute(c, 2));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1.5, 0), 3.4);
    return g;
  }
  function sprayMat() {
    return shader({ uS: { value: new THREE.Vector3(0.06, 0.06, 0.4) }, uD: { value: new THREE.Vector3() }, uH: { value: 2 }, uA: { value: 0 }, uW: { value: 0.0035 }, uV: { value: 1.5 } },
      "attribute vec3 aS;attribute vec2 aC;uniform float uT,uH,uA,uW,uV;uniform vec3 uS,uD;varying vec2 vC;varying float vA;void main(){" +
      "float tf=(-uV+sqrt(uV*uV+19.6*uH))/9.8;float ph=fract(uT/tf+aS.z);float t=max(0.,ph*tf-aC.y*(.022+.03*fract(aS.z*3.7)));float a=aS.x*6.2832,r=sqrt(aS.y);" +
      "vec3 p=vec3(cos(a)*r*(uS.x+uS.z*t),0.,sin(a)*r*(uS.y+uS.z*t))+uD*t;p.y=-uV*t-4.9*t*t;" +
      "vec4 m=modelViewMatrix*vec4(p,1.);m.x+=aC.x*uW;vC=aC;vA=step(fract(aS.z*7.31+aS.x),uA);gl_Position=projectionMatrix*m;}",
      "uniform float uL;varying vec2 vC;varying float vA;void main(){if(vA<.5)discard;float e=1.-vC.x*vC.x;gl_FragColor=vec4(vec3(.84,.90,.94)*uL,.72*e*(1.-.75*vC.y));}");
  }
  // steam: soft puffs that rise, spread, tear and are gone
  function steamGeo(n) {
    const seed = [], c = [], idx = [], pos = [];
    for (let i = 0; i < n; i++) { const p = (i * 0.61803) % 1, a = (i * 0.7548) % 1, b = (i * 0.5698) % 1;
      for (const q of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { seed.push(a, b, p); c.push(q[0], q[1]); pos.push(0, 0, 0); }
      const k = i * 4; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aS", new THREE.Float32BufferAttribute(seed, 3)); g.setAttribute("aC", new THREE.Float32BufferAttribute(c, 2));
    g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 2.4);
    return g;
  }
  function steamMat() {
    return shader({ uH: { value: 1.4 }, uR: { value: 0.5 }, uB: { value: 0.2 }, uA: { value: 0 } },
      "attribute vec3 aS;attribute vec2 aC;uniform float uT,uH,uR,uB;varying vec2 vC;varying float vP,vS;void main(){float ph=fract(uT*.21*(.8+.4*aS.y)+aS.z);" +
      "float a=aS.x*6.2832;vec3 p=vec3(cos(a)*uB*(1.+ph),ph*uH,sin(a)*uB*(1.+ph));p.x+=sin(uT*.6+aS.x*9.+ph*3.)*.12*ph;p.z+=cos(uT*.5+aS.y*9.+ph*3.)*.12*ph;" +
      "vec4 m=modelViewMatrix*vec4(p,1.);float s=mix(uR*.28,uR,ph);m.xy+=aC*s;vC=aC;vP=ph;vS=aS.x*17.+aS.y*5.;gl_Position=projectionMatrix*m;}",
      "uniform float uT,uL,uA;varying vec2 vC;varying float vP,vS;void main(){float r=length(vC);float n=n2(vC*2.1+vec2(vS,vS*1.7-uT*.35))*.62+n2(vC*5.3+vec2(vS*2.,-uT*.6))*.38;" +
      "float a=smoothstep(1.,.15,r+(.5-n)*.7)*sin(3.1416*min(1.,vP*1.02))*uA;if(a<.004)discard;gl_FragColor=vec4(vec3(.86,.89,.91)*uL,a);}");
  }
  /* A WET FLOOR. In a cell (uF > 0) it keeps between the partitions until it is
     past the bars, then spreads. Local x runs along the back wall, local z out
     from it. Dark because it is wet, bright where it gives a lamp back, with a
     rounded lip; rings where something falls into it. */
  function sheetMat() {
    return shader({ uR: { value: 0 }, uW: { value: 0 }, uHw: { value: 1.2 }, uF: { value: 0 }, uEnd: { value: 99 }, uC: { value: new THREE.Vector2() }, uDrip: { value: new THREE.Vector3(0, 0, 0) }, uFoot: { value: new THREE.Vector3(0, 0, 9) }, uLamp: { value: new THREE.Vector3(0, 3.3, 0) } },
      "varying vec2 vP;varying vec3 vW;void main(){vP=position.xz*vec2(length(modelMatrix[0].xyz),length(modelMatrix[2].xyz));vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
      "uniform float uT,uL,uR,uW,uHw,uF,uEnd;uniform vec2 uC;uniform vec3 uDrip,uFoot,uLamp;varying vec2 vP;varying vec3 vW;" +
      "float ring(vec2 c,float age){float d=length(vP-c),w=age*.85;return sin((d-w)*34.)*exp(-abs(d-w)*7.)*exp(-age*2.1);}" +
      "void main(){float d;if(uF>0.){if(vP.y>uF+uEnd)discard;if(vP.y<uF){if(abs(vP.x)>uHw||vP.y<0.)discard;d=length(vP-uC);}else{vec2 q=vec2(clamp(vP.x,-uHw*.86,uHw*.86),uF);d=length(q-uC)+length(vP-q)*1.15;}}else d=length(vP-uC);" +
      "float e=uR+(n2(vP*1.6+3.)-.5)*.55+(n2(vP*5.)-.5)*.20-d;float a=smoothstep(0.,.07,e);if(a<=0.)discard;" +
      "float lip=smoothstep(0.,.03,e)*(1.-smoothstep(.03,.10,e));" +
      "vec2 g=vec2(n2(vP*7.+uT*.5)-.5,n2(vP*7.+31.-uT*.4)-.5)*.05*uW;float rr=0.;" +
      "if(uDrip.z>0.){for(int i=0;i<3;i++){float k=fract(uT*1.9+float(i)*.333);vec2 o=(vec2(h2(vec2(floor(uT*1.9+float(i)*.333),float(i))),h2(vec2(float(i)+4.,floor(uT*1.9+float(i)*.333))))-.5)*uDrip.z;rr+=ring(uDrip.xy+o,k*.8);}}" +
      "if(uFoot.z<2.)rr+=ring(uFoot.xy,uFoot.z)*1.6;" +
      "vec3 V=normalize(cameraPosition-vW);vec3 N=normalize(vec3(g.x+rr*.09,1.,g.y+rr*.07));vec3 R=reflect(-V,N);float f=.04+.80*pow(1.-max(dot(V,N),0.),4.);" +
      // the fitting overhead, lying in the water where a mirror would put it
      "vec2 hq=vW.xz+R.xz*((uLamp.y-vW.y)/max(R.y,.05))-uLamp.xz;float sp=exp(-dot(hq,hq)*7.)+.35*exp(-dot(hq,hq)*.9);" +
      "vec3 c=vec3(.04,.045,.05)*(1.-f)+vec3(.70,.75,.80)*f+vec3(1.,.95,.84)*sp*.9+lip*.10+max(rr,0.)*.14;gl_FragColor=vec4(c*uL,a*uW*clamp(.42+f*.5+sp*.4+lip*.12,0.,.94));}",
      { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }

  /* ---- the pools. A slot belongs to one owner until it lets go. ---------- */
  const P = { stream: [], pan: [], spray: [], steam: [], sheet: [] };
  const lit = function (x, z) {
    const L = CBZ.prisonLights; let v = 0.8;
    if (L && L.level) { try { v = L.level(x, z); } catch (e) {} }
    return 0.10 + 0.86 * clamp(v, 0, 1);
  };
  function take(kind, owner) {
    const L = P[kind]; let s = null;
    for (let i = 0; i < L.length; i++) { if (L[i].by === owner) return L[i]; if (!s && !L[i].by) s = L[i]; }
    if (s) { s.by = owner; s.m.visible = true; s.lt = 0; }
    return s;
  }
  function drop(kind, owner) { const L = P[kind]; for (let i = 0; i < L.length; i++) if (L[i].by === owner) { L[i].by = null; L[i].m.visible = false; } }
  const light = function (s, x, z, dt) { s.lt -= dt; if (s.lt <= 0) { s.lt = 0.4; s.m.material.uniforms.uL.value = lit(x, z); } };

  /* ==========================================================
     2. WHAT STANDS HERE FOR GOOD: the pools, the fans, the washers' loads.
     ========================================================== */
  const M = { fans: null, loads: null, flame: null, hums: [] };
  const FANS = [{ x: -5.6, y: 6.75, z: -8.62 }, { x: 5.6, y: 6.75, z: -8.62 }];
  const WASHERS = [90, 93.5, 97, 100.5];               // z, along x -39.45 (world/southblock.js)
  const BOILERS = [-104, -96, -88];                    // x, z 70 (world/prisonwings.js)
  const KETTLES = [[90.2, 66], [92.2, 66]];
  CBZ.definePrison("world/prisonworks.js", function () {
    const root = CBZ.prisonRoot || CBZ.scene, K = CBZ.prisonKit, few = MOB();
    const put = function (kind, geo, mat, order) {
      const m = new THREE.Mesh(geo, mat); m.visible = false; m.userData.dynamic = true; m.renderOrder = order; m.castShadow = m.receiveShadow = false;
      m.name = "water-" + kind; root.add(m); P[kind].push({ m: m, by: null, lt: 0 });
    };
    const rope = new THREE.CylinderGeometry(1, 1, 1, 8, 8, true).translate(0, -0.5, 0);
    const disc = new THREE.CircleGeometry(1, few ? 20 : 32).rotateX(-Math.PI / 2);
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const drops = sprayGeo(few ? 90 : 220), puffs = steamGeo(few ? 7 : 11);
    for (let i = 0; i < 3; i++) put("stream", rope, streamMat(), 6);
    for (let i = 0; i < 2; i++) put("pan", disc, panMat(), 5);
    for (let i = 0; i < 4; i++) put("spray", drops, sprayMat(), 7);
    for (let i = 0; i < 5; i++) put("sheet", quad, sheetMat(), 3);
    for (let i = 0; i < 6; i++) put("steam", puffs, steamMat(), 8);
    if (!K) return;

    /* THE HALL'S TWO WALL FANS, high in the south wall over the way out: a
       plate-steel housing, a wire guard on three rings, four pitched blades.
       The blades are one instanced pair; the rest is folded into the shell. */
    const dark = K.skin("steel", 0x3b4248, 0.6), wire = K.skin("steel", 0x7b848c, 0.45), louvre = K.skin("roller", 0x4b535b), NC = { cast: false };
    for (const f of FANS) {
      K.stat(new THREE.BoxGeometry(1.56, 1.56, 0.05), dark, f.x, f.y, -8.53, NC);
      K.stat(new THREE.CircleGeometry(0.62, 28), louvre, f.x, f.y, -8.556, { ry: Math.PI, cast: false });
      K.stat(new THREE.CylinderGeometry(0.68, 0.68, 0.20, 28, 1, true), dark, f.x, f.y, -8.64, { rx: Math.PI / 2, cast: false });
      K.stat(new THREE.TorusGeometry(0.68, 0.022, 6, 32), wire, f.x, f.y, -8.75, NC);
      for (const r of [0.50, 0.32, 0.14]) K.stat(new THREE.TorusGeometry(r, 0.006, 4, 26), wire, f.x, f.y, -8.75, NC);
      for (let k = 0; k < 4; k++) K.stat(new THREE.BoxGeometry(1.34, 0.012, 0.012), wire, f.x, f.y, -8.75, { rz: k * Math.PI / 4, cast: false });
      K.tube(f.x + 0.86, f.y, -8.56, f.x + 0.86, 8.9, -8.56, 0.014, wire, NC);                                    // its supply, up into the lid
      K.stat(new THREE.BoxGeometry(0.14, 0.2, 0.1), dark, f.x + 0.86, f.y - 0.1, -8.57, NC);
    }
    const mergeG = THREE.BufferGeometryUtils.mergeBufferGeometries;
    const inst = function (geo, mat, n, name) { const m = new THREE.InstancedMesh(geo, mat, n); m.name = name; m.userData.dynamic = m.userData.mover = true; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; root.add(m); return m; };
    {
      const G = [];
      for (let k = 0; k < 4; k++) { const b = new THREE.BoxGeometry(0.44, 0.20, 0.012); b.rotateX(0.5); b.translate(0.35, 0, 0); b.rotateZ(k * Math.PI / 2); G.push(b); }
      const hub = new THREE.CylinderGeometry(0.12, 0.10, 0.1, 14); hub.rotateX(Math.PI / 2); G.push(hub);
      M.fans = inst(mergeG(G, false), new THREE.MeshLambertMaterial({ color: 0x8d969d }), FANS.length, "wing-fan-blades");
    }
    {
      // a load of whites seen through the glass, and the glass bulging over it
      const G = [], tint = [[0.86, 0.85, 0.80], [0.62, 0.68, 0.74], [0.80, 0.78, 0.72], [0.52, 0.56, 0.62], [0.90, 0.89, 0.86]];
      for (let k = 0; k < 15; k++) {
        // folds, not balls: long flat shapes lying across one another, heavier on one side
        const q = function (n) { const v = Math.sin(k * 41.7 + n * 17.3) * 9871.3; return v - Math.floor(v); };
        const g = new THREE.IcosahedronGeometry(1, 1), a = q(1) * 6.283, r = 0.05 + 0.15 * Math.sqrt(q(2)), l = Math.min(0.31 - r, 0.10 + 0.10 * q(3)) + 0.04;
        g.scale(0.018 + 0.012 * q(4), l * (0.42 + 0.25 * q(5)), l); g.rotateX(q(6) * 6.283);
        g.translate(0.006 * (k % 4), Math.cos(a) * r - 0.03, Math.sin(a) * r);
        const c = [], t = tint[k % 5], n = g.attributes.position.count; for (let i = 0; i < n; i++) c.push(t[0], t[1], t[2]);
        g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); G.push(g);
      }
      M.loads = inst(mergeG(G, false), new THREE.MeshLambertMaterial({ vertexColors: true }), WASHERS.length, "laundry-loads");
      const dome = new THREE.SphereGeometry(0.42, 20, 8, 0, Math.PI * 2, 0, 1.0); dome.scale(1, 0.35, 1); dome.rotateZ(-Math.PI / 2); dome.translate(-0.079, 0, 0);
      const D = WASHERS.map(function (z) { const g = dome.clone(); g.translate(-39.43, 0.95, z); return g; });
      const gl = new THREE.Mesh(mergeG(D, false), new THREE.MeshPhongMaterial({ color: 0x8fa4b0, transparent: true, opacity: 0.20, shininess: 90, specular: 0xffffff, depthWrite: false }));
      gl.name = "laundry-glass"; gl.userData.dynamic = true; root.add(gl);
    }
    // the burners' sight glasses: a disc of flame the width of a hand
    M.flame = inst(new THREE.CircleGeometry(0.075, 14).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), BOILERS.length, "boiler-flames");
    for (const bx of BOILERS) K.stat(new THREE.TorusGeometry(0.09, 0.016, 6, 18), dark, bx + 2.292, 1.98, 70, { ry: Math.PI / 2, cast: false });
    M.ready = false;
  });

  /* ==========================================================
     3. A FITTING AT WORK.
     ========================================================== */
  const list = function () { return CBZ.prisonPlumbing || []; };
  const G = function () { return CBZ.game; };
  const on = function () { const g = G(); return !!(g && g.mode === "escape"); };
  const hum = function () { return CBZ.prisonHum; };
  const once = function (kind, p, o) { const H = hum(); if (H) H.once(kind, p.x, p.y, p.z, o); };
  const busy = new Set();                        // fittings with something still running, wet or shut off
  function wake(F) {
    if (F.st) return F.st;
    F.st = { tap: 0, rose: 0, pan: -1, level: 1, clog: 0, over: 0, stuck: false, flushes: 0, wet: 0, reach: 0, dry: 0, sent: null, cry: 0, steam: 0, fall: 0, cd: 0, who: null, flooded: false };
    return F.st;
  }
  function voice(F, key, kind, p, vol, ref, lv) {
    const H = hum(); if (!H) return;
    if (!F.v) F.v = {};
    if (!F.v[key]) F.v[key] = H.add({ kind: kind, x: p.x, y: p.y, z: p.z, vol: vol, ref: ref, level: lv });
  }
  function hush(F, key) { if (F.v && F.v[key] && hum()) { hum().remove(F.v[key]); F.v[key] = null; } }

  function hand(actor, F, p) {
    const V = CBZ.verbs;
    if (!V || !V.touch || !actor) return;
    try { V.touch(actor, { point: p, normal: { x: F.out.x, y: 0, z: F.out.z }, kind: "press", key: "plumb-" + p.x.toFixed(1) + p.z.toFixed(1), again: true }); } catch (e) {}
  }
  const click = function (p) { if (CBZ.worldSfx) CBZ.worldSfx("switch", p.x, p.z, { y: p.y, ref: 4, volume: 0.35, gap: 0.2 }); };

  /* use(F, what, who): the button is pressed. what = "tap" | "flush" | "rose".
     Returns false when the water to it is off (the button gives, nothing comes). */
  function use(F, what, who, secs) {
    const S = wake(F), b = what === "flush" ? F.flushBtn : F.btn;
    busy.add(F);
    if (b) { hand(who, F, b); click(b); }
    if (S.dry > 0) { once("drip", F.spout || F.bowl || F.head, { vol: 0.3, ref: 3 }); return false; }
    if (what === "tap" && F.spout) { S.tap = Math.max(S.tap, secs || 5); return true; }
    if (what === "rose" && F.head) { S.rose = Math.max(S.rose, secs || 14); return true; }
    if (what === "flush" && F.bowl) {
      if (S.pan >= 0 && S.pan < 2.2) return true;                  // still going: a second press adds nothing
      S.pan = 0; S.who = who || null;
      const full = S.clog >= 1;
      S.flushes++;
      once(full ? "spill" : "flush", F.bowl, { dur: full ? 2.6 : 3.3, vol: full ? 0.4 : 0.6, ref: 5, rise: 0.12, fall: 1.5 });
      if (full) { S.over = Math.max(S.over, 5.5); if (S.flushes >= 3) S.stuck = true; }
      return true;
    }
    return false;
  }

  const PAN_Y = function (F, S) { return F.bowl.y + (S.level - 1) * 0.10; };
  function runFitting(F, dt, near) {
    const S = F.st, H = near;
    // out of sight it still runs, but it hands its meshes to what can be seen
    if (H) F.shown = true; else if (F.shown) { F.shown = false; quiet(F); }
    // ---- the tap
    if (S.tap > 0) {
      S.tap -= dt; if (S.dry > 0) S.tap = 0;
      const q = H && take("stream", F);
      if (q) {
        const h = F.spout.y - F.basinY;
        q.m.position.set(F.spout.x, F.spout.y, F.spout.z); q.m.scale.set(1, h, 1);
        q.m.material.uniforms.uR.value = (F.wide || 0.007) * Math.min(1, S.tap * 2.2 + 0.15); light(q, F.spout.x, F.spout.z, dt);
      }
      voice(F, "tap", "tap", F.spout, F.loud || 0.34, 3.5, function () { return S.tap > 0 ? Math.min(1, S.tap * 2) : 0; });
      if (S.tap <= 0) { S.tap = 0; drop("stream", F); hush(F, "tap"); S.dripT = 0.5; S.drips = 5; }
    }
    // it never shuts off clean
    if (S.drips > 0) { S.dripT -= dt; if (S.dripT <= 0) { S.drips--; S.dripT = 0.5 + (5 - S.drips) * 0.45; once("drip", F.spout || F.head, { vol: 0.26, ref: 2.6, rate: 0.9 + 0.06 * S.drips }); } }
    // ---- the pan
    if (S.pan >= 0) {
      S.pan += dt;
      const t = S.pan, stop = S.clog >= 1;
      if (stop) S.level = Math.min(1.45, S.level + dt * 0.35);
      else if (t < 2.1) S.level = 1 - 0.95 * clamp((t - 0.35) / 1.5, 0, 1);
      else { if (!S.gulp) { S.gulp = 1; once("boil", F.bowl, { dur: 0.7, vol: 0.4, ref: 4, rate: 0.7 }); once("refill", F.bowl, { dur: 4.4, vol: 0.20, ref: 4, rise: 0.4, fall: 1.2 }); } S.level = 0.05 + 0.95 * clamp((t - 2.4) / 4.0, 0, 1); }
      const q = H && take("pan", F);
      if (q) {
        const w = F.bowl.r * (0.60 + 0.42 * Math.min(1.1, S.level));
        q.m.position.set(F.bowl.x, PAN_Y(F, S), F.bowl.z); q.m.scale.set(w, 1, w);
        q.m.material.uniforms.uSpin.value = stop ? 0.25 : clamp(t * 4, 0, 1) * (1 - clamp((t - 2.0) / 0.9, 0, 1)); light(q, F.bowl.x, F.bowl.z, dt);
      }
      if (t > 6.6 && !S.stuck && S.over <= 0) { S.pan = -1; S.gulp = 0; if (!stop) S.level = 1; }
    } else if (F.bowl && H) {
      // still water in it, seen when you stand over it
      const q = S.look && take("pan", F);
      if (q) { const w = F.bowl.r * (0.60 + 0.42 * S.level); q.m.position.set(F.bowl.x, PAN_Y(F, S), F.bowl.z); q.m.scale.set(w, 1, w); q.m.material.uniforms.uSpin.value = 0; light(q, F.bowl.x, F.bowl.z, dt); }
      else drop("pan", F);
    }
    if (F.bowl && !H) drop("pan", F);
    // ---- over the rim
    if (S.over > 0 || S.stuck) {
      if (S.dry > 0) { S.over = 0; S.stuck = false; } else {
        S.over -= dt; S.level = 1.45;
        S.wet = 1;
        const far = !S.stuck ? 2.4 : F.cell ? toBars(F) + 2.6 : 4.2;
        S.reach = Math.min(far, S.reach + dt * (S.stuck ? far / 26 : 0.20)); S.age = (S.age || 0) + dt;
        S.flooded = S.flooded || S.reach > 1.5;
        const q = H && take("spray", F);
        if (q) {
          const U = q.m.material.uniforms;
          q.m.position.set(F.bowl.x, F.bowl.y + 0.13, F.bowl.z); U.uS.value.set(F.bowl.r, F.bowl.r, 0.25); U.uD.value.set(F.out.x * 0.35, 0, F.out.z * 0.35);
          U.uH.value = F.bowl.y + 0.13 - F.y; U.uV.value = 0.05; U.uA.value = 1; U.uW.value = 0.013; light(q, F.bowl.x, F.bowl.z, dt);
        }
        voice(F, "over", "spill", F.bowl, 0.42, 6, function () { return S.over > 0 || S.stuck ? 1 : 0; });
      }
    } else if (F.v && F.v.over) { hush(F, "over"); drop("spray", F); }
    // ---- the rose
    if (S.rose > 0) {
      S.rose -= dt; if (S.dry > 0) S.rose = 0;
      S.steam = Math.min(1, S.steam + dt * 0.10); S.wet = Math.min(1, S.wet + dt * 0.5); S.reach = Math.min(1.15, S.reach + dt * 0.30);
      const q = H && take("spray", F);
      if (q) {
        const U = q.m.material.uniforms;
        q.m.position.set(F.head.x, F.head.y, F.head.z); U.uS.value.set(0.05, 0.05, 0.62); U.uD.value.set(F.out.x * 0.75, 0, F.out.z * 0.75);
        U.uH.value = F.head.y - F.y; U.uV.value = 2.4; U.uA.value = clamp(S.rose * 1.4, 0, 1); U.uW.value = 0.0065; light(q, F.head.x, F.head.z, dt);
      }
      voice(F, "rose", "shower", F.head, 0.46, 5.5, function () { return S.rose > 0 ? Math.min(1, S.rose * 1.5) : 0; });
      if (S.rose <= 0) { S.rose = 0; hush(F, "rose"); drop("spray", F); S.dripT = 0.3; S.drips = 5; }
    } else S.steam = Math.max(0, S.steam - dt * 0.045);
    if (F.head) {
      const q = S.steam > 0.03 && H && take("steam", F);
      if (q) { const U = q.m.material.uniforms; q.m.position.set(F.head.x + F.out.x * 0.4, F.y + 0.5, F.head.z); U.uH.value = 2.2; U.uR.value = 0.95; U.uB.value = 0.35; U.uA.value = 0.20 * S.steam; light(q, F.head.x, F.head.z, dt); }
      else drop("steam", F);
    }
    // ---- the wet floor
    if (S.wet > 0) {
      const feeding = S.over > 0 || S.stuck || S.rose > 0;
      if (!feeding) { S.wet = Math.max(0, S.wet - dt / (S.reach > 2 ? 90 : 45)); if (S.wet < 0.4) S.reach = Math.max(0.2, S.reach - dt * 0.03); }
      const q = H && take("sheet", F);
      if (q) sheet(q, F, S, dt, feeding);
      // the tier: past the bars and across the gallery it goes over the edge
      const c = F.cell, edge = c && F.bowl && F.y > 2 ? toBars(F) + 1.5 : 0;
      if (edge && S.reach > edge && feeding) S.fall = Math.min(1, S.fall + dt * 0.4); else S.fall = Math.max(0, S.fall - dt * 0.5);
      if (S.fall > 0.02) {
        if (!F.edge) { const h = c.dx ? c.hx : c.hz; F.edge = { x: c.x + c.dx * (h + 1.42), y: F.y - 0.05, z: c.z + c.dz * (h + 1.42) }; F.lip = {}; }
        const s2 = H && take("spray", F.lip), w2 = H && take("sheet", F.lip);
        if (s2) { const U = s2.m.material.uniforms; s2.m.position.set(F.edge.x, F.edge.y, F.edge.z); U.uS.value.set(c.dx ? 0.05 : 0.75, c.dx ? 0.75 : 0.05, 0.05); U.uD.value.set(c.dx * 0.15, 0, c.dz * 0.15); U.uH.value = F.edge.y; U.uV.value = 0.1; U.uA.value = S.fall; U.uW.value = 0.015; light(s2, F.edge.x, F.edge.z, dt); }
        if (w2) {
          F.lipR = Math.min(1.7, (F.lipR || 0.1) + dt * 0.14);
          const U = w2.m.material.uniforms; w2.m.position.set(F.edge.x, 0.022, F.edge.z); w2.m.rotation.y = 0; w2.m.scale.set(6, 1, 6);
          U.uF.value = 0; U.uC.value.set(0, 0); U.uR.value = F.lipR; U.uW.value = Math.min(1, S.fall * 2); U.uDrip.value.set(0, 0, 1.2); U.uFoot.value.z = 9; U.uLamp.value.set(0, 7.88, F.edge.z); light(w2, F.edge.x, F.edge.z, dt);
        }
        voice(F, "fall", "spill", { x: F.edge.x, y: 0.2, z: F.edge.z }, 0.4, 7, function () { return S.fall; });
      } else if (F.lip) { drop("spray", F.lip); drop("sheet", F.lip); hush(F, "fall"); F.lipR = 0; }
      if (S.wet <= 0) { drop("sheet", F); S.reach = 0; }
    }
    if (S.cd > 0) S.cd -= dt;
    if (S.dry > 0) {
      S.dry -= dt; S.over = 0; S.stuck = false;
      // the plumber has been: the trap is clear and the valve is open again
      if (S.dry <= 0) { S.dry = 0; S.clog = 0; S.flushes = 0; S.level = 1; S.flooded = false; S.cry = 0; S.pan = -1; S.age = 0; }
    }
    if (S.flooded && S.dry <= 0) callOfficer(F, S, dt);
    const idle = S.tap <= 0 && S.rose <= 0 && S.pan < 0 && S.over <= 0 && !S.stuck && S.wet <= 0 && S.steam <= 0 && !(S.drips > 0) && S.dry <= 0 && S.cd <= 0 && !S.look;
    if (idle) { quiet(F); if (S.clog <= 0) S.flushes = 0; busy.delete(F); }
  }
  function quiet(F) {
    drop("stream", F); drop("pan", F); drop("spray", F); drop("steam", F); drop("sheet", F);
    if (F.lip) { drop("spray", F.lip); drop("sheet", F.lip); }
    if (F.v) for (const k in F.v) hush(F, k);
  }
  // how far it is from the pan to the bars, along the cell
  function toBars(F) {
    if (F.run == null) { const c = F.cell, h = c.dx ? c.hx : c.hz; F.run = h + (c.x - F.bowl.x) * c.dx + (c.z - F.bowl.z) * c.dz; }
    return F.run;
  }
  const _foot = { x: 0, z: 0, t: 9, d: 0 };
  function sheet(q, F, S, dt, feeding) {
    const U = q.m.material.uniforms, c = F.cell, sz = 2 * (S.reach + 1.6);
    if (c && F.bowl) {
      const h = c.dx ? c.hx : c.hz, w = c.dx ? c.hz : c.hx, ry = Math.atan2(c.dx, c.dz), X = Math.cos(ry), Z = -Math.sin(ry);
      const ox = c.x - c.dx * h, oz = c.z - c.dz * h;
      q.m.rotation.y = ry; q.m.position.set(ox, F.y + 0.014, oz); q.m.scale.set(16, 1, 16);
      const lx = (F.bowl.x - ox) * X + (F.bowl.z - oz) * Z, lz = (F.bowl.x - ox) * c.dx + (F.bowl.z - oz) * c.dz;
      U.uHw.value = w - 0.09; U.uF.value = 2 * h; U.uEnd.value = F.y > 2 ? 1.36 : 99; U.uLamp.value.set(c.x, F.y + 3.35, c.z); U.uC.value.set(lx, lz); U.uDrip.value.set(lx, lz + 0.25, feeding ? 0.5 : 0);
      if (_foot.t < 2) U.uFoot.value.set((_foot.x - ox) * X + (_foot.z - oz) * Z, (_foot.x - ox) * c.dx + (_foot.z - oz) * c.dz, _foot.t); else U.uFoot.value.z = 9;
    } else {
      const p = F.head || F.bowl || F.spout, d = F.head ? 0.55 : 0;
      const cx = p.x + F.out.x * d, cz = p.z + F.out.z * d;
      q.m.rotation.y = 0; q.m.position.set(cx, F.y + 0.030, cz); q.m.scale.set(sz, 1, sz);
      U.uF.value = 0; U.uC.value.set(0, 0); U.uDrip.value.set(0, 0, feeding ? 1.0 : 0); U.uLamp.value.set(cx + F.out.x * 0.9, F.y + 3.0, cz);
      if (_foot.t < 2) U.uFoot.value.set(_foot.x - cx, _foot.z - cz, _foot.t); else U.uFoot.value.z = 9;
    }
    U.uR.value = S.reach; U.uW.value = clamp(S.wet, 0, 1); light(q, F.x, F.z, dt);
  }

  /* THE OFFICER. The first able man in the building who can come is sent to
     the front of the cell; at the wall beside it he turns the water off. If the
     man who did it is standing there he is written up, and a cell full of water
     is reason enough to take him out of it. */
  function able(gd) {
    return !!(gd && gd.group && !gd.dead && !(gd.ko > 0) && !gd.asleep && !gd.tied && !(gd.bribed > 0) && gd.intimidMode !== "scared" &&
      !gd._escort && !gd._wardenEscort && !gd._wardenCall && !gd._shakedown && !gd._yardCase && !(gd.hunt > 0));
  }
  function callOfficer(F, S, dt) {
    S.cry -= dt;
    const c = F.cell, h = c ? (c.dx ? c.hx : c.hz) + 0.7 : 0;
    const fx = c ? c.x + c.dx * h : F.x + F.out.x * 1.2, fz = c ? c.z + c.dz * h : F.z + F.out.z * 1.2;
    const gd = S.sent;
    if (gd && able(gd)) {
      const p = gd.group.position, d = Math.hypot(p.x - fx, p.z - fz);
      // (the risers run through both floors: a man who cannot get up there shuts it off below)
      if (d < 1.9 && (Math.abs((p.y || 0) - F.y) < 1.6 || S.age > 24)) {
        S.dry = 240; S.over = 0; S.stuck = false; S.pan = -1; S.sent = null;
        const V = CBZ.verbs, wall = { x: fx - (c ? c.dx : F.out.x) * 0.62, y: F.y + 1.25, z: fz - (c ? c.dz : F.out.z) * 0.62 };
        if (V && V.touch) { try { V.touch(gd, { point: wall, normal: { x: c ? c.dx : F.out.x, y: 0, z: c ? c.dz : F.out.z }, kind: "handle", axis: { x: 0, y: 1, z: 0 }, key: "water-off" }); } catch (e) {} }
        if (CBZ.worldSfx) CBZ.worldSfx("rack_lever", wall.x, wall.z, { y: wall.y, ref: 6, volume: 0.4 });
        const pl = CBZ.player && CBZ.player.pos;
        if (S.who === CBZ.player && pl && Math.hypot(pl.x - F.x, pl.z - F.z) < 4.2 && Math.abs((pl.y || 0) - F.y) < 1.6 && CBZ.prisonOffense) CBZ.prisonOffense("restricted", { at: { x: pl.x, z: pl.z }, seenBy: gd });
        return;
      }
      if (S.cry <= 0) { S.cry = 6; gd.investigate = { x: fx, z: fz, t: 14, scan: 0, type: "report", looking: false, npts: 1 }; gd._returning = false; }
      return;
    }
    if (S.cry > 0) return;
    S.cry = 3; S.sent = null;
    let best = null, bd = 60;
    const L = CBZ.guards || [];
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (!able(o) || o.investigate) continue;
      const p = o.group.position, d = Math.hypot(p.x - fx, p.z - fz) + Math.abs((p.y || 0) - F.y) * 4;
      if (d < bd) { bd = d; best = o; }
    }
    if (best) { S.sent = best; S.cry = 0; }
  }

  /* ==========================================================
     4. THE PLAYER'S VERB. One word, for what he is looking at: the basin, the
        pan, the button on the shower wall. With a search on, the pan takes
        what he should not be holding.
     ========================================================== */
  // what fits down it, worst first, and how much of the trap it fills
  const GOES = [["Powder", 0], ["Pills", 0], ["Lockpick", 0.2], ["Hacksaw Blade", 0.45], ["Shiv", 0.4], ["Razor Blade", 0.1], ["Handcuff Key", 0.1],
    ["Contraband Map", 0.2], ["Burner SIM", 0], ["Burner Phone", 0.6], ["Painkillers", 0]];
  let mine = null, want = null, wantItem = null, scan = 0;
  function hot() {
    if (CBZ.prisonOffenseNow && CBZ.prisonOffenseNow()) return true;
    if (CBZ.lockdown && CBZ.lockdown.active && (typeof CBZ.lockdown.active !== "function" || CBZ.lockdown.active())) return true;
    const p = CBZ.player.pos, L = CBZ.guards || [];
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o && o.group && !o.dead && (o._shakedown || o.hunt > 0 || o.investigate) && Math.hypot(o.group.position.x - p.x, o.group.position.z - p.z) < 26) return true; }
    return false;
  }
  function evidence() { const I = G().inventory || {}; for (let i = 0; i < GOES.length; i++) if ((I[GOES[i][0]] | 0) > 0) return GOES[i]; return null; }
  function choose() {
    const p = CBZ.player && CBZ.player.pos, L = list();
    let best = null, bd = 1.45 * 1.45;
    for (let i = 0; i < L.length; i++) {
      const F = L[i]; if (Math.abs((p.y || 0) - F.y) > 1.2) continue;
      const dx = p.x - F.x, dz = p.z - F.z, d = dx * dx + dz * dz;
      if (d < bd && dx * F.out.x + dz * F.out.z > 0.05) { bd = d; best = F; }
    }
    if (mine && mine !== best && mine.st) { mine.st.look = false; }
    mine = best; want = null; wantItem = null;
    if (!best) return;
    const m = CBZ.camera && CBZ.camera.matrixWorld && CBZ.camera.matrixWorld.elements;
    const face = function (q) { if (!m) return 0; const dx = q.x - m[12], dy = q.y - m[13], dz = q.z - m[14]; return -(dx * m[8] + dy * m[9] + dz * m[10]) / (Math.hypot(dx, dy, dz) || 1); };
    if (best.bowl) {
      const a = face(best.bowl), b = face(best.spout);
      if (Math.max(a, b) < 0.45) return;
      const S = wake(best); S.look = true; busy.add(best);
      if (a > b) { want = "flush"; const e = evidence(); if (e && hot()) wantItem = e; } else want = "tap";
    } else if (best.head) { if (face(best.btn) > 0.5 || face(best.head) > 0.5) want = "rose"; }
    else if (best.spout && face(best.spout) > 0.5) want = "tap";
  }
  let drank = -1e9;
  CBZ.prisonWaterUse = function () {
    const F = mine; if (!F || !want) return null;
    const S = wake(F), g = G();
    if (want === "flush") {
      if (S.pan >= 0 && S.pan < 2.2) return null;
      if (wantItem && S.dry <= 0 && CBZ.econ && CBZ.econ.takeItem && CBZ.econ.takeItem(wantItem[0])) S.clog = Math.min(1, S.clog + wantItem[1]);
      use(F, "flush", CBZ.player); scan = 0; return "flush";
    }
    if (want === "rose") { if (S.rose > 0.4) { S.rose = 0.35; hand(CBZ.player, F, F.btn); click(F.btn); return "off"; } use(F, "rose", CBZ.player, 20); return "on"; }
    if (F.valve) { if (S.tap > 0.4) { S.tap = 0.3; hand(CBZ.player, F, F.btn); click(F.btn); return "off"; } use(F, "tap", CBZ.player, 90); return "on"; }
    if (use(F, "tap", CBZ.player, 4.5) && g.elapsed - drank > 60 && g._oocHunger != null && g._oocHunger < 60) { drank = g.elapsed; g._oocHunger = Math.min(60, g._oocHunger + 5); }
    return "tap";
  };
  // a sheet pushed down the pan
  CBZ.prisonPanBlock = function () {
    const F = mine; if (!F || !F.bowl) return null;
    const S = wake(F);
    if (S.clog >= 1 || !(CBZ.econ && CBZ.econ.takeItem && CBZ.econ.takeItem("Bedsheet Rope"))) return null;
    S.clog = 1; S.flushes = Math.max(S.flushes, 1); busy.add(F);
    hand(CBZ.player, F, { x: F.bowl.x, y: F.bowl.y + 0.12, z: F.bowl.z });
    return "blocked";
  };
  function offer() {
    if (!mine || !want || !CBZ.prisonPrompt) return;
    const F = mine, S = wake(F), p = CBZ.player.pos;
    const at = want === "flush" ? F.bowl : want === "rose" ? F.btn : F.spout, d2 = (p.x - F.x) * (p.x - F.x) + (p.z - F.z) * (p.z - F.z);
    const verb = want === "flush" ? "Flush" : want === "rose" || F.valve ? ((want === "rose" ? S.rose : S.tap) > 0.4 ? "Turn off" : "Turn on") : "Drink";
    const rope = want === "flush" && !wantItem && S.clog < 1 && ((G().inventory || {})["Bedsheet Rope"] | 0) > 0;
    CBZ.prisonPrompt("water", "@prisonWaterUse", verb, { at: { x: at.x, y: at.y + 0.12, z: at.z }, d2: d2, bind: true, sub: wantItem && want === "flush" ? wantItem[0] : undefined, group: rope ? "water" : undefined, row: 0 });
    if (rope) CBZ.prisonPrompt("water-block", "@prisonPanBlock", "Block", { at: { x: at.x, y: at.y + 0.12, z: at.z }, d2: d2, key: "I", bind: true, sub: "Bedsheet Rope", group: "water", row: 1 });
  }

  /* ==========================================================
     5. EVERYBODY ELSE. A man sent to the showers (systems/prisoncars.js) gets
        there and the water comes on; a man who comes to stand at a unit uses
        it. Only looked at near the player, twice a second.
     ========================================================== */
  function men() {
    const p = CBZ.player.pos, L = list(), N = CBZ.npcs || [];
    for (let i = 0; i < L.length; i++) {
      const F = L[i];
      if (Math.abs(F.x - p.x) > 34 || Math.abs(F.z - p.z) > 34) continue;
      const S = F.st;
      if (S && S.cd > 0 && !F.head) continue;
      for (let k = 0; k < N.length; k++) {
        const n = N[k];
        if (!n || !n.group || n.dead || n.ko > 0 || n.escaped) continue;
        const q = n.group.position, H0 = F.head || F, dx = q.x - H0.x, dz = q.z - H0.z;
        if (dx * dx + dz * dz > (F.head ? 0.9 : 0.62) || Math.abs((q.y || 0) - F.y) > 1.2) continue;
        if (F.head) {
          const e = n._carErrand;
          if (!e || e.kind !== "shower") continue;
          if (!S || S.rose <= 0.6) use(F, "rose", n, 7);
          break;
        }
        if (n._propLie || n._propBed || n.aiState === "fight" || n.aiState === "flee" || dx * F.out.x + dz * F.out.z < 0.1) continue;
        // one man in three flushes and washes, the rest want the tap
        const flush = F.bowl && (k + i) % 3 === 0;
        use(F, flush ? "flush" : "tap", n, 3.2);
        if (flush && F.st.dry <= 0) F.st.then = 3.4;
        F.st.cd = 50 + (k * 7) % 30;
        break;
      }
      if (F.st && F.st.then > 0) { F.st.then -= 0.5; if (F.st.then <= 0) use(F, "tap", null, 3); }
    }
  }

  // the player's own feet in it: a ring and a splash to every pace
  function paddle(dt) {
    const p = CBZ.player.pos;
    _foot.t += dt;
    const step = Math.hypot(p.x - (_foot.px == null ? p.x : _foot.px), p.z - (_foot.pz == null ? p.z : _foot.pz));
    _foot.px = p.x; _foot.pz = p.z; if (step < 1) _foot.d += step;
    if (_foot.d < 0.75) return;
    _foot.d = 0;
    let in_ = false;
    busy.forEach(function (F) {
      const S = F.st; if (in_ || S.wet < 0.3 || Math.abs((p.y || 0) - F.y) > 0.8) return;
      const c = F.cell, q = F.bowl || F.head || F.spout;
      if (Math.hypot(p.x - q.x, p.z - q.z) < S.reach && (!c || Math.abs(c.dx ? p.z - c.z : p.x - c.x) < (c.dx ? c.hz : c.hx) + 0.9)) in_ = true;
    });
    if (in_) { _foot.x = p.x; _foot.z = p.z; _foot.t = 0; once("spill", { x: p.x, y: p.y + 0.1, z: p.z }, { dur: 0.26, vol: 0.26, ref: 4, rate: 1.25, rise: 0.01, fall: 0.2 }); }
  }

  /* ==========================================================
     6. THE MACHINES.
     ========================================================== */
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
  const AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
  const wash = WASHERS.map(function (z, i) { return { z: z, a: i * 1.7, w: 0, lv: 0, off: i * 23 }; });
  const fires = BOILERS.map(function (x, i) { return { x: x, on: false, k: 0, off: i * 31 }; });
  let fanA = 0, fanW = 0, powered = true, blk = "", hr = 12, mt = 0;
  function layMachines() {
    const H = hum(); if (!H || M.ready) return;
    M.ready = true;
    for (const f of FANS) H.add({ kind: "fan", x: f.x, y: f.y, z: f.z, vol: 0.30, ref: 9, level: function () { return fanW / 7; }, rateOf: function () { return 0.5 + fanW / 14; } });
    for (const w of wash) H.add({ kind: "washer", x: -39.8, y: 1, z: w.z, vol: 0.42, ref: 5, level: function () { return w.lv; }, rateOf: function () { return 0.7 + Math.min(1.5, w.w / 9); } });
    for (const b of fires) H.add({ kind: "boiler", x: b.x + 1.6, y: 1.9, z: 70, vol: 0.62, ref: 8, level: function () { return b.k; } });
    for (const k of KETTLES) H.add({ kind: "boil", x: k[0], y: 1.1, z: k[1], vol: 0.34, ref: 3.5, level: cooking });
    // the hood over the range, and the cold store's compressor
    for (const x of [69, 81]) H.add({ kind: "fan", x: x, y: 3, z: 66, vol: 0.34, ref: 6, rate: 1.15, level: cooking });
    H.add({ kind: "fridge", x: 64, y: 2.8, z: 88.6, vol: 0.34, ref: 5, level: function () { return powered && T.value % 71 < 46 ? 1 : 0; } });
    failing(H);
  }
  /* A FITTING THAT IS FAILING. Lit and buzzing, then every half minute it loses
     its arc, stutters and strikes again. One of the hall's cage lamps (its pool
     on the floor goes with it) and a tube each in the laundry and the kitchen. */
  const h1 = function (n) { const v = Math.sin(n * 91.7 + 3.1) * 43758.5; return v - Math.floor(v); };
  function sick(off) {
    const t = T.value + off, c = t % 29;
    if (c < 1.9) return h1(Math.floor(t * 16)) > 0.45 + 0.2 * Math.sin(t * 3) ? 1 : 0.07;
    if (c > 12 && c < 12.3) return h1(Math.floor(t * 21)) > 0.5 ? 0.92 : 0.2;
    return 0.95 + 0.05 * Math.sin(t * 43);
  }
  const BAD = [];
  function failing(H) {
    BAD.length = 0;
    const cages = CBZ.cellblockCages || [];
    let cage = null;
    for (const c of cages) if (c.x > 5 && (!cage || c.z > cage.z)) cage = c;            // the east gallery's end pair
    if (cage) BAD.push({ cage: cage, x: cage.x, y: 7.5, z: cage.z, off: 5, was: 1 });
    const F = (CBZ.prisonLights && CBZ.prisonLights.fixtures) || [];
    for (const at of [[-34, 99], [80, 84]]) {
      let best = null, bd = 100;
      for (let i = 0; i < F.length; i++) { const f = F[i]; if (!f.mesh || f.pool || f.kind === "flood" || f.kind === "perimeter") continue; const d = (f.x - at[0]) * (f.x - at[0]) + (f.z - at[1]) * (f.z - at[1]); if (d < bd) { bd = d; best = f; } }
      if (best) { const b = { rec: best, x: best.x, y: 4, z: best.z, off: at[0], was: 1 }; best.sick = function () { return b.k == null ? 1 : b.k; }; BAD.push(b); }
    }
    for (const b of BAD) H.add({ kind: "buzz", x: b.x, y: b.y, z: b.z, vol: 0.16, ref: 4.5, level: function () { return lampOn(b) ? (b.k < 0.5 ? 1 : 0.6) : 0; } });
  }
  function lampOn(b) { return b.rec ? b.rec.level > 0.02 : !!(b.cage.mesh && b.cage.mesh.material.emissive && b.cage.mesh.material.emissive.getHex()); }
  function flicker() {
    for (let i = 0; i < BAD.length; i++) {
      const b = BAD[i];
      b.k = sick(b.off);
      if (b.cage) { b.cage.k = b.k; const m = b.cage.mesh && b.cage.mesh.material; if (m && m.emissiveIntensity != null && lampOn(b)) m.emissiveIntensity = 0.9 * b.k; }
      if (b.was < 0.5 && b.k > 0.5 && lampOn(b) && CBZ.worldSfx) CBZ.worldSfx("switch", b.x, b.z, { y: b.y, ref: 4, volume: 0.14, gap: 0.12, pitch: 1.5 });
      b.was = b.k;
    }
  }
  const cooking = function () { return powered && (blk === "mess" || blk === "supper" || (blk === "yard" && hr > 9.5) || (blk === "work" && hr > 15) || (blk === "wake" && hr > 5.7)) ? 1 : 0; };
  function machines(dt) {
    mt -= dt;
    if (mt <= 0) {
      mt = 0.5;
      const Sx = CBZ.prisonSchedule, L = CBZ.prisonLights, D = CBZ.breaker;
      blk = Sx && Sx.id ? Sx.id() : "yard"; hr = Sx && Sx.hour ? Sx.hour() : 12;
      powered = !(L && L.blackout && L.blackout()) && !(D && D.sabotaged);
      layMachines();
    }
    const p = CBZ.player.pos, t = T.value;
    flicker();
    // fans: run down when the power goes, and take a while about it
    fanW += ((powered ? 7 : 0) - fanW) * Math.min(1, dt * (powered ? 0.7 : 0.22));
    const nearF = Math.abs(p.x) < 60 && p.z < 20 && p.z > -80;
    if (M.fans && M.fans.visible !== nearF) M.fans.visible = nearF;
    if (M.fans && nearF) {
      fanA = (fanA + fanW * dt) % (Math.PI * 2);
      for (let i = 0; i < FANS.length; i++) { const f = FANS[i]; _q.setFromAxisAngle(AZ, i ? -fanA * 0.93 : fanA); _m.compose(_p.set(f.x, f.y, f.z), _q, _s); M.fans.setMatrixAt(i, _m); }
      M.fans.instanceMatrix.needsUpdate = true;
    }
    // washers: forty-five seconds rolling one way and the other, then the spin
    const day = blk === "yard" || blk === "work" || blk === "wake" || blk === "mess";
    if (M.loads) {
      const near = Math.abs(p.x + 39) < 45 && Math.abs(p.z - 95) < 45;
      if (M.loads.visible !== near) M.loads.visible = near;
      for (let i = 0; i < wash.length; i++) {
        const w = wash[i], c = (t + w.off) % 92, run = powered && day && c < 80;
        const go = !run ? 0 : c < 52 ? (Math.floor(c / 9) % 2 ? -3.4 : 3.4) * (c % 9 < 7.6 ? 1 : 0) : 26 * clamp((c - 54) / 8, 0, 1);
        w.w += (go - w.w) * Math.min(1, dt * 1.6); w.a = (w.a + w.w * dt) % (Math.PI * 2);
        w.lv = clamp(Math.abs(w.w) / 3.4, 0, 1);
        if (!near) continue;
        // on the slow roll the load climbs the drum and falls; in the spin it is pressed to the wall
        const slow = Math.abs(w.w) < 8, lift = slow ? Math.abs(Math.sin(w.a * 1.5)) * 0.05 * w.lv : 0, sp = slow ? 1 : 1.08;
        const shake = slow ? 0 : Math.sin(t * 61 + i) * 0.003;
        _q.setFromAxisAngle(AX, w.a); _m.compose(_p.set(-39.445, 0.93 + lift + shake, w.z + shake), _q, _s.set(1, sp, sp)); M.loads.setMatrixAt(i, _m);
      }
      _s.set(1, 1, 1);
      if (near) M.loads.instanceMatrix.needsUpdate = true;
    }
    // boilers: two of the three carry the load at any time
    const nearB = Math.abs(p.x + 96) < 40 && Math.abs(p.z - 74) < 40;
    if (M.flame && M.flame.visible !== nearB) M.flame.visible = nearB;
    for (let i = 0; i < fires.length; i++) {
      const b = fires[i], want = powered && (t + b.off) % 93 < 62;
      if (want !== b.on) { b.on = want; if (CBZ.worldSfx) CBZ.worldSfx("switch", b.x + 2, 70, { y: 1.9, ref: 6, volume: 0.4 }); if (want) once("boiler", { x: b.x + 2, y: 1.9, z: 70 }, { dur: 0.9, vol: 0.9, ref: 8, rate: 0.62, rise: 0.03, fall: 0.8 }); }
      b.k += ((b.on ? 1 : 0) - b.k) * Math.min(1, dt * (b.on ? 1.4 : 2.6));
      if (nearB && M.flame) {
        const f = b.k * (0.82 + 0.10 * Math.sin(t * 23 + i * 2) + 0.08 * Math.sin(t * 37 + i));
        _m.makeTranslation(b.x + 2.288, 1.98, 70); M.flame.setMatrixAt(i, _m); M.flame.setColorAt(i, _c.setRGB(0.06 + 0.94 * f, 0.05 + 0.50 * f, 0.05 + 0.16 * f * f));
      }
    }
    if (nearB && M.flame) { M.flame.instanceMatrix.needsUpdate = true; if (M.flame.instanceColor) M.flame.instanceColor.needsUpdate = true; }
    // kettles steam on the boil
    const ck = cooking(), nearK = Math.abs(p.x - 91) < 26 && Math.abs(p.z - 66) < 26;
    M.boil = M.boil || 0; M.boil += (ck - M.boil) * Math.min(1, dt * 0.25);
    for (const k of KETTLES) {
      const q = nearK && M.boil > 0.04 && take("steam", k);
      if (q) { const U = q.m.material.uniforms; q.m.position.set(k[0], 1.0, k[1]); U.uH.value = 1.5; U.uR.value = 0.55; U.uB.value = 0.22; U.uA.value = 0.24 * M.boil; light(q, k[0], k[1], dt); }
      else drop("steam", k);
    }
  }

  /* ==========================================================
     7. THE CLOCK, AND PUTTING IT ALL BACK.
     ========================================================== */
  let newRun = null, menT = 0;
  function reset() {
    busy.forEach(quiet); busy.clear();
    const L = list(); for (let i = 0; i < L.length; i++) { if (L[i].st) quiet(L[i]); L[i].st = null; L[i].lipR = 0; }
    mine = null; want = null; wantItem = null; drank = -1e9; _foot.d = 0; _foot.t = 9;
  }
  CBZ.onUpdate(45.3, function (dt) {
    if (!on() || !CBZ.player || !CBZ.player.pos || !P.stream.length) return;
    T.value = (T.value + dt) % 3600;
    if (!newRun && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) newRun = CBZ.jailBoost.newRunWatcher(0.5);
    if (newRun && newRun()) reset();
    scan -= dt;
    if (scan <= 0) { scan = 0.12; choose(); }
    offer();
    menT -= dt;
    if (menT <= 0) { menT = 0.5; men(); }
    const p = CBZ.player.pos;
    busy.forEach(function (F) { runFitting(F, dt, Math.abs(F.x - p.x) < 40 && Math.abs(F.z - p.z) < 40); });
    paddle(dt);
    machines(dt);
  });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () {
    busy.clear(); mine = null; want = null;
    for (const k in P) P[k].length = 0;
    M.fans = M.loads = M.flame = null; M.ready = false; BAD.length = 0;
  });

  CBZ.prisonWater = {
    use: function (F, what, who, secs) { return use(F, what, who, secs); },
    nearest: function (x, z, y, kind) { let b = null, bd = 1e9; const L = list(); for (let i = 0; i < L.length; i++) { const F = L[i]; if (kind && !F[kind]) continue; const d = Math.hypot(F.x - x, F.z - z) + Math.abs(F.y - (y || 0)) * 5; if (d < bd) { bd = d; b = F; } } return b; },
    wetAt: function (x, z, y) { let w = 0; busy.forEach(function (F) { const q = F.bowl || F.head || F.spout; if (Math.abs(F.y - (y || 0)) < 1 && Math.hypot(q.x - x, q.z - z) < F.st.reach) w = Math.max(w, F.st.wet); }); return w; },
    reset: reset,
    state: function () { const o = []; busy.forEach(function (F) { o.push({ x: F.x, z: F.z, y: F.y, tap: F.st.tap, rose: F.st.rose, reach: F.st.reach, clog: F.st.clog, stuck: F.st.stuck, dry: F.st.dry }); }); return { fittings: list().length, busy: o, fan: fanW, wash: wash.map(function (w) { return +w.lv.toFixed(2); }), fires: fires.map(function (b) { return +b.k.toFixed(2); }) }; },
  };
})();

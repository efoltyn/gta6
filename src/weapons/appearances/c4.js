/* ============================================================
   weapons/appearances/c4.js — THE CHARGE AND THE DETONATOR, AS OBJECTS.

   The charge is the real 5 lb breaching bundle: four M112 blocks taped
   two by two, a blasting cap in one end, its leads to a receiver taped on
   the face with a blinking LED and a stub antenna. Its thin axis is local
   +Y (7.6 cm, see systems/helditem_model.js BRICK) so "flush on a surface"
   is one setFromUnitVectors(+Y, normal).

   The DETONATOR is a hand-sized olive firing device with a hinged squeeze
   lever on its back and a safety bail; userData.lever is the lever pivot the
   hand animates (rotation.x 0 = open, -0.5 = squeezed). The lever is the
   whole reason it reads: you see your hand close on it and things go off.

   ONE geometry + material set, built on first use, shared by every copy
   (planted charges, the held prop, the store's display crate).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const LEAN = !!CBZ.isMobileDevice;       // a phone's are plain solids
  let A = null;

  function labelTexture(THREE) {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas"); c.width = 256; c.height = 64;
    const x = c.getContext("2d");
    x.fillStyle = "#4a5236"; x.fillRect(0, 0, 256, 64);
    // film sheen streaks
    for (let i = 0; i < 18; i++) {
      x.fillStyle = "rgba(255,255,255," + (0.02 + (i % 5) * 0.012) + ")";
      x.fillRect((i * 37) % 256, 0, 3 + (i % 3) * 2, 64);
    }
    x.fillStyle = "#d8cf9f"; x.fillRect(18, 14, 220, 36);
    x.fillStyle = "#1f2216";
    x.font = "bold 13px Arial, sans-serif";
    x.fillText("CHARGE, DEMOLITION", 26, 29);
    x.font = "11px Arial, sans-serif";
    x.fillText("COMPOSITION C-4  1.25 LB", 26, 44);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }

  function assets(THREE) {
    if (A) return A;
    A = {
      geo: {},
      mat: {
        film: new THREE.MeshPhongMaterial({ color: 0xdfe6d8, transparent: true, opacity: 0.22, shininess: 90, specular: 0x999999, depthWrite: false }),
        led: new THREE.MeshBasicMaterial({ color: 0xff2a22 }),
        det: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 14, specular: 0x23261d }),
      },
    };
    Object.keys(A.geo).forEach((k) => { A.geo[k]._shared = true; });
    Object.keys(A.mat).forEach((k) => { A.mat[k]._shared = true; });
    return A;
  }

  /* THE ANCHORS (contract: weapons/appearances/sidearm.js, "ANCHOR
     CONTRACT"), written inline in plain THREE: disaster.html loads this file
     without the appearances index. Metres, so k = 1. Every point is
     { pos, quat } in the prop's own frame; an absent part is null. */
  function stampAnchors(THREE, g, s) {
    const pt = function (p, q) {
      return p ? { pos: new THREE.Vector3(p[0], p[1], p[2]), quat: q ? q.clone() : new THREE.Quaternion() } : null;
    };
    g.userData.anchors = {
      k: 1,
      grip: pt(s.grip), trigger: pt(s.trigger), support: null, muzzle: null,
      mag: null, stock: null, bolt: null, charge: pt(s.charge),
      sight: null, lens: null, optic: { type: "none", mag: 1 },
    };
  }

  function mesh(THREE, g, m, parent, x, y, z) {
    const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); parent.add(o); return o;
  }
  /* THE CHARGE: five pounds of C-4, which is FOUR M112 demolition blocks
     (each 11 x 2 x 1.5 in = 279 x 51 x 38 mm, 1.25 lb, olive film wrap with a
     printed label) bundled two wide by two deep and bound with two wraps of
     black tape. A blasting cap is pushed into the end of one block; its two
     leads run over the top to the small radio receiver/initiator taped on
     the face, which carries the arming LED and a stub antenna.
     Local frame: +X along its length, +Y out of its face (the surface normal
     when stuck), +Z across. Origin = its centre. Thin axis = +Y (76 mm).
     Draw cost: ONE merged vertex-coloured body + the film + the label + the
     LED = 4 meshes (was 16), all geometry built once. */
  const BLK = { len: 0.279, w: 0.051, t: 0.038 };
  const B = { len: BLK.len, thick: BLK.t * 2, wide: BLK.w * 2 };
  function brickAssets(THREE) {
    const a = assets(THREE);
    if (a.brick) return a.brick;
    const K = CBZ.munitions.kit;
    const P = [];
    const gap = 0.0015;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const y = (i - 0.5) * BLK.t, z = (j - 0.5) * BLK.w;
      // each block slightly rounded at the ends: a box a hair short plus end pads
      P.push({ g: K.box(BLK.len - 0.006, BLK.t - gap, BLK.w - gap, 0, y, z), c: 0x5b6443 });
      P.push({ g: K.box(0.003, BLK.t - gap * 3, BLK.w - gap * 3, BLK.len / 2 - 0.0015, y, z), c: 0x4d5538 });
      P.push({ g: K.box(0.003, BLK.t - gap * 3, BLK.w - gap * 3, -BLK.len / 2 + 0.0015, y, z), c: 0x4d5538 });
    }
    // two wraps of black tape round the bundle, each lapped over itself, one end left lifting
    for (const x of [-0.075, 0.07]) {
      P.push({ g: K.box(0.024, B.thick + 0.003, B.wide + 0.003, x, 0, 0), c: 0x1d1f1c });
      if (LEAN) continue;
      P.push({ g: K.box(0.0215, B.thick + 0.0042, B.wide + 0.0042, x + 0.0028, 0, 0), c: 0x23251f });
      const end = K.box(0.0225, 0.0008, 0.0200, 0, 0, 0); end.rotateX(-0.22); end.translate(x + 0.0028, B.thick / 2 + 0.0040, B.wide / 2 - 0.0080); P.push({ g: end, c: 0x2a2c26 });
    }
    // the receiver/initiator on the face, taped down by the forward wrap
    const RX = { x: 0.07, y: B.thick / 2 + 0.014, w: 0.07, h: 0.026, d: 0.046 };
    P.push({ g: K.box(RX.w, RX.h, RX.d, RX.x, RX.y, 0), c: 0x23262a });
    P.push({ g: K.box(0.026, 0.028, 0.049, RX.x, RX.y, 0), c: 0x1d1f1c });              // tape over it
    P.push({ g: K.box(0.012, 0.006, 0.012, RX.x - 0.024, RX.y + RX.h / 2 + 0.002, 0.012), c: 0x3a0d0b });   // LED bezel
    if (!LEAN) {
      // the film's folded ends: a flap turned over each block's end and its fold lines
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (const s of [-1, 1]) {
        const y = (i - 0.5) * BLK.t, z = (j - 0.5) * BLK.w;
        const flap = K.box(0.0010, BLK.t * 0.46, BLK.w * 0.86, 0, 0, 0); flap.rotateZ(s * 0.05); flap.translate(s * (BLK.len / 2 + 0.0008), y + BLK.t * 0.18, z); P.push({ g: flap, c: 0x667050 });
        P.push({ g: K.box(0.0012, 0.0012, BLK.w * 0.88, s * (BLK.len / 2 + 0.0008), y - BLK.t * 0.06, z), c: 0x3f462e });
      }
      // the receiver's lid line and four screws, its arming switch, the two posts the leads go under
      P.push({ g: K.box(RX.w + 0.0010, 0.0012, RX.d + 0.0010, RX.x, RX.y + 0.0060, 0), c: 0x111315 });
      for (const x of [-0.031, 0.031]) for (const z of [-0.019, 0.019]) { const h = new THREE.CylinderGeometry(0.0023, 0.0025, 0.0012, 8); h.translate(RX.x + x, RX.y + RX.h / 2 + 0.0005, z); P.push({ g: h, c: 0x8a9096 }); }
      P.push({ g: K.box(0.0110, 0.0030, 0.0070, RX.x - 0.024, RX.y + RX.h / 2 + 0.0012, -0.0060), c: 0x111315 });
      P.push({ g: K.box(0.0036, 0.0080, 0.0030, RX.x - 0.0225, RX.y + RX.h / 2 + 0.0050, -0.0060), c: 0xc9ced4 });
      for (const z of [-0.0070, 0.0070]) { const p = new THREE.CylinderGeometry(0.0030, 0.0030, 0.0070, 8); p.rotateZ(Math.PI / 2); p.translate(RX.x + RX.w / 2 + 0.0030, RX.y - 0.0040, z); P.push({ g: p, c: 0xb8903c }); }
    }
    // stub antenna, standing off the receiver's far end
    const ant = new THREE.CylinderGeometry(0.0022, 0.0028, 0.075, LEAN ? 4 : 8); ant.translate(RX.x + 0.028, RX.y + RX.h / 2 + 0.037, -0.016);
    P.push({ g: ant, c: 0x111111 });
    // the blasting cap in the end of the top block, crimped to its leads
    const capY = BLK.t / 2, capZ = BLK.w / 2;
    const cap = new THREE.CylinderGeometry(0.0038, 0.0038, 0.045, LEAN ? 5 : 10); cap.rotateZ(Math.PI / 2); cap.translate(BLK.len / 2 + 0.014, capY, capZ);
    P.push({ g: cap, c: 0xa8966a });
    // the two leads: from the cap, up over the end and along the face to the receiver
    const ex = BLK.len / 2 + 0.036;
    const lead = function (dz, col) {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ex, capY, capZ + dz),
        new THREE.Vector3(ex + 0.016, capY + 0.02, capZ * 0.7 + dz),
        new THREE.Vector3(ex + 0.004, B.thick / 2 + 0.018, capZ * 0.3 + dz),
        new THREE.Vector3(BLK.len / 2 - 0.02, B.thick / 2 + 0.008, dz),
        new THREE.Vector3(RX.x + RX.w / 2 + 0.002, RX.y - 0.004, dz * 2),
      ]);
      P.push({ g: new THREE.TubeGeometry(c, LEAN ? 7 : 18, 0.0019, LEAN ? 3 : 6, false), c: col });
    };
    lead(-0.0035, 0xa3231b); lead(0.0035, 0x151515);
    const lab = labelTexture(THREE);
    a.brick = {
      body: K.merge(P),
      film: new THREE.BoxGeometry(B.len + 0.004, B.thick + 0.003, B.wide + 0.004),
      label: new THREE.PlaneGeometry(BLK.len * 0.62, BLK.w * 0.8),
      led: new THREE.SphereGeometry(0.0045, LEAN ? 5 : 10, LEAN ? 3 : 6),
      mat: new THREE.MeshLambertMaterial({ vertexColors: true }),
      labelMat: new THREE.MeshLambertMaterial({ map: lab, color: lab ? 0xffffff : 0xcfc59a }),
      rx: RX,
    };
    a.brick.film._shared = a.brick.label._shared = a.brick.led._shared = a.brick.mat._shared = a.brick.labelMat._shared = true;
    return a.brick;
  }
  CBZ.buildC4Brick = function (THREE) {
    THREE = THREE || window.THREE;
    const a = assets(THREE), M = a.mat, K = brickAssets(THREE);
    const g = new THREE.Group();
    g.name = "c4_brick";
    g.add(new THREE.Mesh(K.body, K.mat));
    g.add(new THREE.Mesh(K.film, M.film));
    // the printed label on the top block's face, behind the tape wrap
    const lab = new THREE.Mesh(K.label, K.labelMat);
    lab.rotation.x = -Math.PI / 2;
    lab.position.set(-0.035, B.thick / 2 + 0.0022, -BLK.w / 2);
    g.add(lab);
    const led = new THREE.Mesh(K.led, M.led);
    led.position.set(K.rx.x - 0.024, K.rx.y + K.rx.h / 2 + 0.005, 0.012);
    g.add(led);
    g.userData.led = led;
    g.userData.thick = B.thick;
    // held across the palm by its middle; +Y (the face) outward
    stampAnchors(THREE, g, { grip: [0, 0, 0] });
    return g;
  };

  // A low, four-lobed sci-fi disc. The back and face are equidistant
  // from the hand anchor, so its own thickness also gives the exact
  // offset from any supporting plane. Three shared draws per copy.
  let disc = null;
  const MINE = { radius: .095, thick: .05 };
  function mineAssets(T) {
    if (disc) return disc;
    const graphite = 0x243342, edge = 0x546778, boot = 0x101820, ivory = 0xdce4df;
    const copper = 0xe8863e, inset = 0x18232d, silver = 0x95afb9;
    const body = [], light = [], tau = Math.PI * 2;
    // A profile follows the outside of the shell from bottom to top.
    // Adjacent bevels have their own normals. Cut sectors close at both
    // ends to keep the profile visible in the hand as well as overhead.
    function shell(parts, profile, n, start = 0, arc = tau) {
      for (let i = 1; i < profile.length; i++) {
        const [r, y, color] = profile[i-1], [r1, y1] = profile[i];
        const positions=[], normals=[], indices=[];
        const len = Math.hypot(y1-y,r1-r), axial=(r-r1)/len, outward=(y1-y)/len;
        for (let j=0; j<=n; j++) {
          const a=start+j*arc/n, x=Math.sin(a), z=Math.cos(a);
          positions.push(x*r,y,z*r,x*r1,y1,z*r1);
          normals.push(x*outward,axial,z*outward,x*outward,axial,z*outward);
          if (j===n) break;
          const k=j*2;
          if(r)indices.push(k,k+2,k+1);
          if(r1)indices.push(k+1,k+2,k+3);
        }
        const g = new T.BufferGeometry();
        g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
        g.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
        g.setIndex(indices);
        parts.push({g, color});
      }
      if (arc < tau) {
        for (const a of [start, start + arc]) {
          const p = [];
          for (const [r,y] of profile) p.push(r*Math.sin(a), y, r*Math.cos(a));
          const g = new T.BufferGeometry(), idx = [];
          for (let j=1; j<profile.length-1; j++) {
            if (a === start) idx.push(0,j,j+1); else idx.push(0,j+1,j);
          }
          g.setAttribute("position",new T.Float32BufferAttribute(p,3)); g.setIndex(idx); g.computeVertexNormals();
          parts.push({g, color:edge});
        }
      }
    }
    function box(w,h,l,a,y,r,color) {
      const g = new T.BoxGeometry(w,h,l);
      g.translate(0,y,r); g.rotateY(a); body.push({g,color});
    }
    // Keep the light guides separate from the shell. Each disc toggles
    // two shared material references without mutating its neighbours.
    shell(body, [[0,-.025,boot],[.079,-.025,boot],[.092,-.019,graphite],
      [.095,-.013,boot],[.095,-.008,edge],[.091,-.005,inset],[.091,.006,graphite],
      [.085,.011,edge],[.058,.012,boot],[.052,.016,inset],[.032,.016,silver],
      [.028,.019,graphite],[.022,.023,inset],[.014,.023,boot],[.011,.0215,inset],[0,.0215]],32);
    shell(light, [[.057,.014],[.055,.018],[.043,.018],[.041,.0161]],32);
    for(let i=0;i<4;i++) {
      const a=i*tau/4;
      // The grip panels wrap over the lip to the illuminated stripe.
      shell(body, [[.093,-.0045,ivory],[.093,.005,silver],[.087,.012,ivory],
        [.077,.017,ivory],[.062,.017,edge],[.058,.013]],7,a+.107,tau/4-.214);
      shell(light,[[.095,-.0077],[.095,-.0042]],7,a+.109,tau/4-.218);
      box(.013,.009,.025,a,.011,.074,boot);
      box(.009,.003,.015,a,.016,.075,copper);
      const centre=a+tau/8;
      for (const side of [-1,1]) {
        const socket = new T.CylinderGeometry(.0034,.0034,.0018,6);
        const angle=centre+side*.43;
        socket.translate(Math.sin(angle)*.069,.0174,Math.cos(angle)*.069);
        body.push({g:socket,color:graphite});
      }
      for(let j=-1;j<=1;j++)box(.003,.0015,.008,centre+j*.085,.017,.070,graphite);
    }
    function batch(parts, colors) {
      const positions = [], normals = [], rgb = [], indices = [], paint = new T.Color();
      for (const {g,color} of parts) {
        const p=g.attributes.position, normal=g.attributes.normal, start=positions.length/3;
        positions.push(...p.array); normals.push(...normal.array);
        if (colors) {
          paint.setHex(color);
          for(let k=0;k<p.count;k++)rgb.push(paint.r,paint.g,paint.b);
        }
        for(const i of g.index.array) indices.push(start+i);
        g.dispose();
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(positions,3));
      g.setAttribute("normal", new T.Float32BufferAttribute(normals,3));
      if(colors)g.setAttribute("color", new T.Float32BufferAttribute(rgb,3));
      g.setIndex(indices); g.computeBoundingSphere();
      return g;
    }
    disc = {
      body: batch(body,true), ring: batch(light,false),
      lens: new T.CylinderGeometry(.009,.011,.0035,16),
      finish: new T.MeshPhongMaterial({vertexColors:true,shininess:36,specular:0x414955}),
      idle: new T.MeshBasicMaterial({color:0x2aeeff,toneMapped:false}),
      armed: new T.MeshBasicMaterial({color:0xff9726,toneMapped:false})
    };
    for (const o of Object.values(disc)) o._shared = true;
    return disc;
  }
  CBZ.buildProximityMine = function (THREE) {
    const T = THREE || window.THREE, a = mineAssets(T), g = new T.Group();
    g.name = "proximity_mine";
    const body = mesh(T,a.body,a.finish,g), ring = mesh(T,a.ring,a.idle,g);
    const led = mesh(T,a.lens,a.idle,g,0,.02325,0);
    body.name = "mine-shell"; ring.name = "mine-ring"; led.name = "mine-pulse";
    body.castShadow = body.receiveShadow = true;
    Object.assign(g.userData, MINE, {led,ring,armed:false});
    stampAnchors(T,g,{grip:[0,0,0]});
    return g;
  };
  CBZ.cityMineMesh = function () { return CBZ.buildProximityMine(window.THREE); };
  CBZ.setMineArmed = function (group, armed) {
    const ud = group && group.userData;
    if (!disc || !ud || !ud.ring || !ud.led) return false;
    ud.armed = !!armed;
    ud.ring.material = ud.led.material = armed ? disc.armed : disc.idle;
    return true;
  };

  /* The parts of the clacker: a moulded olive body (its side drawn [z, y] and
     given width), the squeeze lever with turned-in flanges and finger ribs,
     the wire bail, the connector at its foot and a tied coil of its lead. */
  function detAssets(THREE) {
    const a = assets(THREE), K = CBZ.munitions.kit;
    if (a.det) return a.det;
    const OLIVE = 0x4b5438, DARK = 0x3a4230, STEEL = 0x767c80, WIRE = 0x23271c, MARK = 0xc8b460;
    const slab = function (pts, w, bevel) {
      const s = new THREE.Shape(); pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); }); s.closePath();
      const b = LEAN ? 0 : bevel, g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 2 });
      g.translate(0, 0, -(w - 2 * b) / 2); g.rotateY(-Math.PI / 2); return g;               // [z, y] across x
    };
    const turn = function (pts, n, x, y, z) { const g = new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), LEAN ? 6 : n); g.translate(x, y, z); return g; };
    const coil = function () { const g = new THREE.TorusGeometry(0.026, 0.0021, LEAN ? 3 : 5, LEAN ? 9 : 22); return g; };
    const B = [
      { g: slab([[-0.016, 0.044], [-0.010, 0.055], [0.008, 0.055], [0.0155, 0.047], [0.0160, 0.020], [0.0145, 0.000], [0.0160, -0.022], [0.0150, -0.046], [0.0090, -0.055], [-0.010, -0.055], [-0.016, -0.046]], 0.045, 0.0032), c: OLIVE },
      { g: turn([[0, -0.070], [0.0082, -0.070], [0.0082, -0.060], [0.0100, -0.059], [0.0100, -0.054], [0, -0.054]], 14, 0, 0, 0), c: STEEL },
    ];
    // the lead: out of the connector, round into three loose turns held by a tie
    for (let i = 0; i < (LEAN ? 1 : 3); i++) { const g = coil(); g.rotateX(Math.PI / 2 + (i - 1) * 0.10); g.translate((i - 1) * 0.0016, -0.0775 - i * 0.0036, 0.018 + (i - 1) * 0.0014); B.push({ g: g, c: WIRE }); }
    if (!LEAN) {
      B.push({ g: K.box(0.0455, 0.1080, 0.0007, 0, 0, 0), c: DARK });                                       // the two halves' joint
      B.push({ g: K.box(0.0200, 0.0052, 0.0165, 0, -0.0830, 0.0440), c: 0x15170f });                           // the tie round the turns
      for (const x of [-0.0145, 0.0145]) for (const y of [-0.040, 0.040]) B.push({ g: (function () { const g = turn([[0.0026, 0], [0.0026, 0.0007], [0.0016, 0.0010], [0, 0.0006]], 10, 0, 0, 0); g.rotateX(Math.PI / 2); g.translate(x, y, 0.0152); return g; })(), c: STEEL });
      for (let i = 0; i < 5; i++) B.push({ g: K.box(0.0300, 0.0022, 0.0018, 0, -0.022 + i * 0.0074, 0.0152), c: DARK });   // ribs under the palm
      for (let i = 0; i < 3; i++) B.push({ g: K.box(0.0200 - i * 0.005, 0.0016, 0.0004, 0, 0.0290 - i * 0.0034, 0.0159), c: MARK });
      for (const x of [-0.0205, 0.0205]) B.push({ g: K.box(0.0040, 0.0120, 0.0090, x * 0.94, 0.0500, -0.0170), c: OLIVE });   // the ears the lever hinges in
      const pin = new THREE.CylinderGeometry(0.0016, 0.0016, 0.0460, 8); pin.rotateZ(Math.PI / 2); pin.translate(0, 0.0500, -0.0195); B.push({ g: pin, c: STEEL });
    }
    const wire = new THREE.TorusGeometry(0.014, 0.0011, LEAN ? 3 : 5, LEAN ? 6 : 14, Math.PI); wire.rotateY(Math.PI / 2); wire.translate(0, 0.055, -0.022); B.push({ g: wire, c: STEEL });
    const L = [{ g: slab([[0.0036, 0.0500], [-0.0010, 0.0500], [-0.0040, 0.0380], [-0.0040, -0.0400], [-0.0010, -0.0500], [0.0016, -0.0500], [-0.0012, -0.0390], [-0.0012, 0.0370]], 0.036, 0.0008), c: OLIVE }];
    if (!LEAN) {
      for (const x of [-0.0170, 0.0170]) L.push({ g: slab([[-0.0036, 0.0370], [0.0050, 0.0440], [0.0050, 0.0000], [0.0020, -0.0380], [-0.0036, -0.0390]], 0.0016, 0.0003).translate(x, 0, 0), c: OLIVE });
      for (let i = 0; i < 6; i++) L.push({ g: K.box(0.0290, 0.0030, 0.0014, 0, -0.030 + i * 0.0105, -0.0042), c: DARK });
    }
    a.det = { body: K.merge(B), lever: K.merge(L) };
    a.det.body._shared = a.det.lever._shared = true;
    return a.det;
  }

  /* The detonator, held upright in a fist: local +Y up the body, the lever
     on its -Z face (the palm side), hinged at its top. */
  CBZ.buildC4Detonator = function (THREE) {
    THREE = THREE || window.THREE;
    const M = assets(THREE).mat, D = detAssets(THREE);
    const g = new THREE.Group();
    g.name = "c4_detonator";
    mesh(THREE, D.body, M.det, g);
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.05, -0.02);
    g.add(pivot);
    const lever = mesh(THREE, D.lever, M.det, pivot, 0, -0.05, -0.004);
    pivot.rotation.x = 0.30;           // open (sprung out)
    g.userData.lever = pivot;
    g.userData.leverOpen = 0.30;
    g.userData.leverShut = 0.02;
    // the fist closes on the body's middle; the fingers press the lever's
    // outer (-Z) face, measured where the sprung-open lever actually is;
    // the safety bail's crown is what the thumb flips first
    g.updateMatrixWorld(true);
    const face = lever.localToWorld(new THREE.Vector3(0, -0.01, -0.004));
    stampAnchors(THREE, g, { grip: [0, 0, 0], trigger: [face.x, face.y, face.z], charge: [0, 0.069, -0.022] });
    return g;
  };

  CBZ.c4PropDims = function () { return { len: B.len, thick: B.thick, wide: B.wide }; };
})();

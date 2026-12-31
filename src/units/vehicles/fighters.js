/* Four military airframes, +Z nose, +X port, contact plane y=0.
   Load together, build independently. Each type keeps one indexed, coloured
   template, sliced for the city's runway streaming budget. Only hinges,
   tailpipe light, occupancy and stores have per-aircraft state. */
(function () {
  "use strict";
  const C = window.CBZ, T = window.THREE;
  if (!C || !C.unitKit || !T) return;
  const PI = Math.PI, sides = [1, -1];
  const steel = 0x727679, dark = 0x282d32, trim = 0x454b51, pit = 0x171d22;
  // Planforms use [station along span, leading z, trailing z, height], read
  // off the Army's recognition three-views (FM 44-80 1996, TC 3-01.80 2017:
  // tools/refs) at the published span and length. Cross-check: the wing areas
  // come out at 56 (F-15, 56.5), 28 (F-16, 27.9) and 47 m2 (Rafale, 45.7).
  // Inlets use [lateral offset, y, lip z, half width, half height, squareness].
  const types = {
    harrier: {
      family: "AV-8B", length: 14.12, span: 9.25, height: 3.55, bodyW: 2.42, eyeY: 2.63, eyeZ: 3.78,
      paint: 0x7a817b, upper: 0x58635e, nose: 0x444b4d, flash: 0xc49038,
      wing: [[.38,1.9,-1.88,2.48],[1.19,1.24,-1.97,2.38],[3.19,-.19,-2.12,1.96],[4.625,-1.35,-2.28,1.66]],
      stab: [[.28,-4.5,-6.16,1.95],[2.13,-6.02,-6.5,1.5]],
      fin: [0,1.92,-3.6,-6.42,-5.65,-6.55],
      main: [0,-1.79], front: 3.32, intake: [.865,1.60,3.55,.40,.54,2.05],
      hull: [[1.16,1.6,.98,1.0,.65],[-.65,1.6,.93,1.04,.61],[-2.02,1.65,.75,.97,.47],
        [-3.4,1.84,.54,.72,.44],[-5.6,2.02,.30,.42,.36],[-6.5,2.2,.13,.2,.16],[-7.06,2.27,.07,.07,.07]],
      speed: 198, mass: 10300, hp: 278, gun: [.32,1.012,2.04]
    },
    f16: {
      family: "F-16C", length: 15.03, span: 9.96, height: 4.88, bodyW: 2.05, eyeY: 2.83, eyeZ: 3.2,
      paint: 0x939eaa, upper: 0x576575, nose: 0x646f77, flash: 0xda6740,
      wing: [[.49,4.3,-3.36,2.02],[1.05,2.1,-3.31,2.01],[1.78,.1,-3.31,1.99],[4.98,-2.42,-3.33,1.94]],
      stab: [[.71,-4.05,-6.82,1.94],[2.79,-5.92,-6.68,1.59]],
      fin: [0,2.41,-3.2,-6.3,-6.25,-7.5],
      main: [1.21,-1.6], front: 2.4, intake: [0,1.36,2.9,.64,.35,2.68],
      engine: [0,1.85,-7.05,.46],
      hull: [[1.81,1.93,.78,.64,.68],[.4,1.93,.83,.66,.82],[-1.58,1.91,.85,.66,.8],
        [-3.54,1.89,.79,.63,.69],[-5.4,1.85,.67,.63,.63],[-6.18,1.85,.589,.59,.59]],
      speed: 270, mass: 12400, hp: 295, gun: [.86,2.12,2.58]
    },
    f15: {
      family: "F-15C", length: 19.43, span: 13.05, height: 5.63, bodyW: 3.95, eyeY: 3.19, eyeZ: 4.5,
      paint: 0x8998a5, upper: 0x596c7c, nose: 0x717b83, flash: 0x4879af,
      wing: [[.73,1.55,-5.45,2.52],[1.95,.33,-5.49,2.52],[5.46,-3.3,-5.86,2.49],[6.525,-4.38,-5.0,2.46]],
      stab: [[1.23,-5.7,-9.2,2.08],[4.35,-8.85,-9.715,1.83]],
      fin: [1.76,2.38,-5.75,-9.02,-8.2,-9.2],
      main: [1.44,-1.68], front: 4.66, intake: [1.08,2.07,4.02,.47,.67,5.35],
      engine: [.84,2.08,-8.45,.504], radome: [1.35,1.42,1.15],
      hull: [[3.06,2.24,.89,.65,.74],[.7,2.31,1.21,.63,.56],[-2.52,2.27,1.57,.55,.55],
        [-5.76,2.20,1.33,.42,.46],[-7.49,2.14,.79,.31,.27],[-7.85,2.13,.31,.22,.24]],
      speed: 300, mass: 20550, hp: 345, gun: [-1.99,2.52,2.51]
    },
    rafale: {
      family: "Rafale C", length: 15.30, span: 10.9, height: 5.30, bodyW: 2.84, eyeY: 2.81, eyeZ: 4.05,
      paint: 0x91989a, upper: 0x77838b, nose: 0x656f75, flash: 0x38729a,
      wing: [[.51,1.95,-5.05,2.02],[1.37,.96,-4.97,2.01],[3.45,-1.32,-4.82,1.98],[5.45,-3.5,-4.72,1.93]],
      canard: [[.6,3.3,1.4,2.37],[2.35,1.1,.8,2.55]],
      fin: [0,2.17,-2.7,-6.1,-6.2,-7.62],
      main: [1.46,-1.5], front: 3.55, intake: [1.04,1.67,3.09,.43,.49,2.1],
      engine: [.57,1.74,-6.6,.363],
      hull: [[1.64,1.99,.89,.65,.65],[-.1,1.97,1.1,.66,.71],[-3.5,1.86,1.09,.60,.51],
        [-5.2,1.89,.9,.45,.33],[-6.2,1.9,.32,.36,.18],[-6.75,1.96,.11,.11,.11]],
      speed: 258, mass: 14900, hp: 305, gun: [-1.225,1.43,1.61]
    }
  };

  function* shapes(id, d) {
    const K = C.milAir.kit, { loft, wing, annulus, box, cylX, cylZ, sph, rod, rnd, xf } = K;
    const jump = id === "harrier", falcon = id === "f16", eagle = id === "f15", delta = id === "rafale";
    const eye = d.eyeY, sill = eye - .4, cz = d.eyeZ, nose = d.length * .5, fat = d.radome || [1,1,1];
    const pivot = {}, buckets = {}, parts = [];
    let wash;
    function hinge(key, x, y, z) { pivot[key] = [x,y,z]; }
    function put(key, mesh, color, type = "skin") {
      const bucket = key + ":" + type;
      (buckets[bucket] ||= []).push({ mesh, color });
    }
    function skin(g, col = d.paint) { put("body", g, col); }
    function mirror(g, side) { return side < 0 ? xf(g, 0,0,0,0,0,0,-1,1,1) : g; }
    function oval(x,y,z,w,h,l) { return xf(sph(1,12,8),x,y,z,0,0,0,w,h,l); }
    function plate(w,h,l,x,y,z,rx,ry,rz) { return xf(box(w,h,l),x,y,z,rx,ry,rz); }
    function panels(rows) { return rows.map(([z,y,w,t,b,p]) => ({z,y,w,t,b,p:p || 2.45})); }
    const radome = panels([
      [nose,sill-.68,.009,.009,.009], [nose-.28,sill-.63,.124*fat[0],.13*fat[0],.13*fat[0]],
      [(nose+cz+1.62)*.5,sill-.52,.358*fat[1],.333*fat[1],.35*fat[1]], [cz+1.62,sill-.5,.533*fat[2],.42*fat[2],.45*fat[2]]
    ]);
    skin(loft(radome,{n:20,capBack:false}),d.nose);
    // Remove, rather than cover, the hull over the ejection seat. At
    // ±45 degrees each port sill shares its vertices with the hull rim.
    const skinRows = [radome.at(-1), ...panels([
      [cz+1.23,sill-.47,.585,.46,.5],[cz+.99,sill-.425,.64,.497,.56,2],
      [cz-.96,sill-.425,.64,.497,.60,2],[cz-1.34,sill-.438,.712,.574,.634],
      ...d.hull
    ])];
    const [shell,cap] = loft(skinRows, {n:24, capFront:false,
      split:(z,theta) => Math.abs(z-cz)<.99 && theta>PI/4 && theta<3*PI/4});
    cap.dispose(); skin(shell);
    skin(annulus(radome.at(-1),{...radome.at(-1),z:cz+1.59,w:.545,t:.435,b:.46},20),trim);
    // Spine behind the canopy blends into the fin roots.
    const spine = d.hull.slice(0, -1).map(([z,y,w,t],i) => ({z,y:y+t-.11,w:Math.min(.43,w*.47),t:i<2 ? .23 : .16,b:.26}));
    spine.unshift({z:cz-1.15,y:sill+.047,w:.29,t:.17,b:.23});
    skin(loft(spine,{n:14}),d.upper);
    yield;
    // Canopy only has an upper arc. The view from the helmet is through
    // one thickness of tinted glass and the opening goes to a real tub.
    const arch = [[1.52,.19,.03],[.99,.468,.549],[.47,.5,.67],[0,.5,.698],
      [-.57,.495,.675],[-.96,.466,.542],[-1.28,.393,.369],[-1.64,.23,.132]];
    const sillY = z => sill-.043 - Math.max(0,z-.99)*.14 + Math.max(0,-z-.95)*.31;
    const glass = arch.map(([z,w,t])=>({z:z+cz,w,t,y:sillY(z),b:.02,open:PI/2}));
    hinge("canopy",0,sill+.145,cz-1.64);
    put("canopy",loft(glass,{n:14}),null,"glass");
    for (const s of sides) {
      for(let i=1;i<glass.length;i++) {
        const a=glass[i-1], b=glass[i];
        put("canopy",rod([a.w*s,a.y,a.z],[b.w*s,b.y,b.z],.027,6),d.upper);
      }
      skin(plate(.061,.565,1.98,s*.433,sill-.353,cz+.015),trim);
      // Rescue arrow and access hatch below the canopy rail.
      skin(plate(.024,.076,.291,s*.635,sill-.409,cz+.358),0xe1b751);
      skin(plate(.025,.036,.116,s*.635,sill-.409,cz+.554),0xf3d96b);
      skin(plate(.026,.169,.069,s*.638,sill-.403,cz-.26),d.upper);
      skin(plate(.031,.031,.074,s*.637,sill-.384,cz-.262),trim);
      skin(plate(.126,.182,1.28,s*.338,eye-.58,cz+.18),pit);
      skin(plate(.036,.722,.09,s*.25,eye-.26,cz-.38,-.16),trim);
      for(let i=0;i<5;i++) skin(plate(.062,.021,.025,s*.345,eye-.486,cz+.505+i*.055),i===3?0xdd963d:steel);
      put("dash",rod([s*.33,eye-.493,cz+.245],[s*.33,eye-.342,cz+.24],.021,6),steel);
      put("dash",plate(s>0 ? .096 : .051,.063,.075,s*.33,eye-.336,cz+.24),pit);
    }
    for(const i of (falcon?[5]:[1,5])){
      const q=glass[i];
      let prev;
      for(let j=0;j<=14;j++){
        const a=j*PI/14,p=[q.w*Math.cos(a),q.y+q.t*Math.sin(a),q.z];
        if(j)put("canopy",rod(prev,p,.021,5),trim);
        prev=p;
      }
    }
    skin(plate(.84,.08,2,0,eye-1.024,cz),pit);
    for (const s of sides) skin(plate(.894,.541,.052,0,eye-.733,cz+.98*s),pit);
    skin(plate(.54,.129,.604,0,eye-.684,cz),0x383e39);
    skin(plate(.51,.684,.105,0,eye-.333,cz-.288,-.165),0x383e39);
    skin(plate(.375,.222,.174,0,eye+.018,cz-.391,-.165),dark);
    skin(plate(.202,.028,.042,0,eye+.146,cz-.389),0xe4a839);
    put("dash",plate(.78,.30,.103,0,eye-.394,cz+.73,.23),pit);
    put("dash",plate(.811,.057,.229,0,eye-.227,cz+.77,.12),trim);
    for(let j=-1;j<=1;j++){
      put("dash",plate(.217,.185,.025,j*.245,eye-.385,cz+.66,.23),0x06090c);      // dark glass
    }
    put("pilot",oval(0,eye-.337,cz-.053,.228,.32,.161),0x5f6951);
    put("pilot",oval(0,eye-.012,cz-.049,.161,.171,.174),jump?0x9fa7aa:0x59636c);
    put("pilot",oval(0,eye+.006,cz+.064,.153,.092,.081),0x0f1b22);
    put("pilot",oval(0,eye-.08,cz+.112,.072,.068,.075),0x3b4234);
    put("pilot",rod([0,eye-.11,cz+.14],[.13,eye-.31,cz+.085],.027,7),pit);
    for(const s of sides){
      put("pilot",rod([s*.168,eye-.204,cz],[s*.064,eye-.536,cz+.073],.029,5),0x222623);
      put("pilot",rod([s*.18,eye-.241,cz-.048],[s*.26,eye-.425,cz],.062,6),0x59614f);
      put("pilot",rod([s*.26,eye-.425,cz],[s*.315,eye-.35,cz+.246],.048,6),0x59614f);
      put("pilot",oval(s*.31,eye-.345,cz+.231,.049,.05,.061),pit);
    }
    yield;
    // Real inlet lips, dark internal ducts and an opaque stop behind
    // each duct. The Eagle has twin raked rectangular intakes; the F-16
    // feeds a single lower scoop from under the cockpit.
    const [ix,iy,iz,iw,ih,ip] = d.intake;
    for (const s of (ix ? sides : [1])) {
      const lip={x:s*ix,y:iy,z:iz,w:iw,t:ih,b:ih,p:ip};
      const edge={...lip,z:iz-.085,w:iw+.03,t:ih+.028,b:ih+.027};
      const bore={...lip,z:iz-.024,w:iw-.053,t:ih-.055,b:ih-.055};
      const end={...bore,z:iz-.71,w:iw-.127,t:ih-.082,b:ih-.082};
      const duct=[edge,{...edge,z:iz-1,w:iw+.063,b:ih+.055}];
      if (jump) duct.push({z:.98,x:s*.58,y:1.68,w:.39,t:.34,b:.49});
      else if (falcon) duct.push({z:1.36,y:1.57,w:.635,t:.48,b:.459},{z:-.48,y:1.72,w:.596,t:.44,b:.344});
      else {
        const [x,y,z,r]=d.engine;
        duct.push({z:.56,x:s*x*1.36,y:y+.065,w:eagle ? .817 : .735,t:ih,b:ih,p:3.4},
          rnd(z+3.65,r*1.437,y,x*s,{p:2.52}),rnd(z+1.49,r*1.33,y,x*s),rnd(z+1.91*r,r*1.275,y,x*s));
      }
      function rake(g) {
        if (!eagle) return g;
        const p = g.attributes.position;
        for(let i=0;i<p.count;i++) p.setZ(i,p.getZ(i)+.57*(p.getY(i)-iy)*Math.max(0,1+(p.getZ(i)-iz)/1.73));
        g.computeVertexNormals(); return g;
      }
      skin(rake(loft(duct,{n:20,capFront:false,capBack:false})));
      skin(rake(loft([edge,lip],{n:20,caps:false})),d.upper);
      skin(rake(annulus(lip,bore,20)),steel);
      skin(rake(loft([bore,end],{n:20,caps:false,flipped:true})),trim);
      skin(rake(annulus(end,{...end,w:0,t:0,b:0},20)),0x101418);
      if (eagle) skin(plate(.08,.93,1.63,s*.66,2.05,3.55,.09),trim);
      if (jump) {
        for (let j=0;j<6;j++) {
          const a=(j-2)*.335;
          skin(plate(.026,.143,.205,s*(ix+.458*Math.cos(a)),iy+.588*Math.sin(a),iz-.545,0,0,s*a),trim);
        }
      }
    }
    if (d.engine) {
      const [off,y,z,r] = d.engine;
      for(const s of (off ? sides : [1])){
        const x=off*s;
        const ring=(dist,mul)=>rnd(z+dist*r,mul*r,y,x);
        skin(loft([ring(2.02,1.284),ring(1.54,1.26)],{n:24,caps:false}),steel);
        skin(loft([ring(1.54,1.26),ring(1.27,1.27)],{n:24,caps:false}),0x403f40);
        skin(loft([ring(1.27,1.27),ring(.12,1.105),ring(0,1.09)],{n:24,caps:false}),0x77726e);
        skin(annulus(ring(0,1.09),ring(0,.996),24,[0,0,-1]),0x9e938c);
        skin(loft([ring(0,.996),ring(.81,.894)],{n:24,caps:false,flipped:true}),0x3c3331);
        // Tapered petal seams and actuation rods.
        for(let i=0;i<12;i++){
          const c=Math.cos(i*PI/6)*r, h=Math.sin(i*PI/6)*r;
          skin(rod([x+c*1.266,y+h*1.266,z+r*1.24],[x+c*1.104,y+h*1.104,z+.045],eagle ? .025 : .014,4),eagle?0xada699:trim);
        }
      }
    } else {
      // A short, transparent wash behind each guide vane is easiest
      // to see in hover. The different slopes follow the front and aft
      // shaft centres, with no flame or pressure diamonds on the Harrier.
      const plumes=[];
      for(const front of [false,true]){
        const pieces=[];
        for(const side of sides) {
          const x=(front?1.12:.96)*side, r=front ? .215 : .179;
          pieces.push(loft([rnd(-.39,r,0,x),rnd(-.63,r*1.18,0,x),
            rnd(-1.25,r*1.6,0,x),rnd(-2.15,r*1.946,0,x),rnd(-3.24,r*2.09,0,x)],{n:10,caps:false}));
        }
        const geo=K.merge(pieces), p=geo.attributes.position;
        const colors=new Float32Array(p.count*4);
        for(let i=0;i<p.count;i++){
          const k=i*4, fade=1-(-p.getZ(i)-.39)/2.85;
          colors[k]=front ? .735 : .157; colors[k+1]=front ? .804 : .146; colors[k+2]=front ? .901 : .135;
          colors[k+3]=fade*fade;
        }
        geo.setAttribute("color",new T.BufferAttribute(colors,4));
        plumes.push(geo);
      }
      wash=plumes;
      // The Pegasus has a cold front pair and a hotter rear pair.
      // The bends and guide vanes turn around the actual shaft, so
      // airborne at zero speed the aperture faces the ground.
      for (const s of sides) for(const front of [false,true]){
        const key = (front?"bypass":"hot")+s, x=s*(front?.87:.71);
        const y=front?1.44:1.466, z=front?1.216:-1.382, r=front ? .269 : .23;
        const elbow=x+s*.25;
        hinge(key,x,y,z);
        skin(xf(cylX(r+.049,.274),x-s*.11,y,z),trim);
        put(key,oval(x+s*.178,y,z,.329,r,r),front?0xa4a9a6:steel);
        const exit={x:elbow,y,z:z-.413,w:r*.86,t:r,b:r,p:2.68};
        const throat={...exit,w:exit.w-.037,t:r-.029,b:r-.029};
        const back={...throat,z:z-.21};
        put(key,loft([rnd(z+.016,r,y,elbow),exit],{caps:false}),front?0xb1b4ac:steel);
        put(key,annulus(exit,throat,16,[0,0,-1]),front?0xcbcdc6:0x99958b);
        put(key,loft([back,throat],{caps:false,flipped:true}),trim);
        put(key,annulus(back,{...back,w:0,t:0,b:0},16,[0,0,-1]),pit);
        for (const j of [-1,0,1]) put(key,plate(.022,r*1.725,.161,elbow+j*r*.366,y,z-.327,0,-.12*s),front?steel:0x60504a);
        if(!front) skin(plate(.077,.55,1.46,s*.752,1.551,-1.984,0,s*.148),0x625d57);
      }
    }
    yield;
    // Split the trailing edges along the actual hinge lines. Each side
    // has an independent flaperon and an all-moving tail or canard.
    const axes={};
    function foil(plan) {
      return wing(plan.map(([x,le,te,y])=>({x,le,c:le-te,y,tc:Math.min(.115,.255/(le-te))})), {K:9});
    }
    const tip = d.wing.at(-1), start=d.wing[1], flapEnd=eagle?d.wing[2]:tip;
    for (const s of sides) {
      const flap="flap"+s, stab="stab"+s;
      const inner = jump ? .58 : delta ? .83 : .61, outer = jump ? .264 : .32;
      const line = (p)=>inner + (outer-inner)*(p[0]-start[0])/(flapEnd[0]-start[0]);
      const fixed = d.wing.map(p=>[p[0],p[1],p[2]+line(p),p[3]]);
      // Last swept tip of the F-15 has its own fixed trailing edge.
      if(eagle) { fixed[3][2]=tip[2]; fixed.splice(3,0,[...flapEnd]); }
      const wingSkin=mirror(foil(fixed),s);
      skin(wingSkin);
      // Follow the actual aerofoil: two slat seams and inspection
      // joints hug the surface even on the Harrier's drooping wing.
      const verts=wingSkin.attributes.position;
      const at=(row,j)=>new T.Vector3().fromBufferAttribute(verts,19*row+j);
      // Narrow conforming strips suffice for panel joints. Tubes here
      // cost a thousand extra triangles and showed gaps grazing the wing.
      function seam(a,b) {
        const piece=new T.PlaneGeometry(), pos=piece.attributes.position;
        const dx=b.x-a.x, dz=b.z-a.z, w=.009/Math.hypot(dx,dz);
        for(let i=0;i<4;i++){
          const p=i%2?b:a, scale=i<2?-w:w;
          pos.setXYZ(i,p.x-dz*scale,p.y+.004,p.z+dx*scale);
        }
        piece.computeVertexNormals();
        skin(piece,trim);
      }
      for(let i=2;i<(eagle?3:fixed.length);i++) {
        seam(at(i-1,7),at(i,7));
        for(const f of (jump?[.5]:[.33,.74])){
          let prev=at(i-1,0).lerp(at(i,0),f);
          for(let j=1;j<=7;j++) {
            const a=at(i-1,j),b=at(i,j),v=a.clone().lerp(b,f);
            // Each quad is two triangles with a diagonal between
            // the outboard trailing and inboard leading corners.
            const mid=a.lerp(at(i,j-1),f);
            seam(prev,mid); seam(mid,v);
            prev=v;
          }
        }
      }
      const f1=start[2]+inner, f2=flapEnd[2]+outer;
      hinge(flap,s*start[0],start[3],f1);
      axes[flap]=new T.Vector3(flapEnd[0]-start[0],s*(flapEnd[3]-start[3]),s*(f2-f1)).normalize();
      const move=d.wing.slice(1,eagle?3:undefined).map(p=>[p[0],p[2]+line(p)-.009,p[2],p[3]]);
      put(flap,mirror(foil(move),s),d.upper);
      const stabPlan=d.stab||d.canard, [x,le,te,y] = stabPlan[0];
      hinge(stab,s*x,y,le*.54+te*.46);
      put(stab,mirror(foil(stabPlan),s),delta?d.upper:d.paint);
      skin(rod([s*start[0],start[3],f1],[s*flapEnd[0],flapEnd[3],f2],.014,5),trim);
      skin(rod([s*tip[0],tip[3],tip[1]],[s*tip[0],tip[3],tip[2]+outer],.036,6),d.upper);
      put("lights",oval(s*tip[0],tip[3],tip[1],.054,.045,.084),s>0?0xff4638:0x3be492,"lamp");
      // Fuel and antenna blisters, plus the separate stabilator roots.
      if(delta) skin(oval(.732*s,2.317,1.88,.181,.156,1.39),d.upper);
      if(eagle) skin(oval(1.64*s,2.205,-4.42,.402,.397,4.54),d.upper);
      if(falcon) {
        skin(oval(.84*s,1.946,-4.19,.434,.207,2.78),d.upper);
        skin(xf(foil([[0,-2.54,-4.59,0],[.57,-3.5,-4.55,0]]),s*.49,1.43,0,0,0,-PI*.5+s*.31),d.upper);
      }
    }
    const [fx,fy,fle,fte,tle,tte] = d.fin;
    const fh = d.height-fy;
    for (const s of (fx ? sides : [1])) {
      const key="rudder"+s, x=s*fx;
      const profile=(h)=>[h,fle+(tle-fle)*h/fh,fte+(tte-fte)*h/fh,0];
      const base=profile(.20*fh), end=profile(.84*fh);
      const r1=base[2]+.56, r2=end[2]+.31;
      const fin=(plane)=>xf(foil(plane),x,fy,0,0,0,PI*.5);
      const finPlan=[profile(0),base,[base[0],base[1],r1,0],[end[0],end[1],r2,0],end,profile(.9*fh)];
      const tail=fin(finPlan);
      skin(tail,d.upper);
      skin(fin([profile(.90*fh),profile(.958*fh)]),d.flash);
      skin(fin([profile(.958*fh),profile(fh)]),trim);
      hinge(key,x,fy+base[0],r1);
      axes[key]=new T.Vector3(0,end[0]-base[0],r2-r1).normalize();
      put(key,fin([[base[0],r1-.012,base[2],0],[end[0],r2-.012,end[2],0]]),d.paint);
      skin(rod([x,d.height-.032,tle+.11],[x,d.height-.032,tte-.075],.039,6),dark);
      // Drape the nation's marking over the real curved sides of
      // each fin. A flat rectangle disappeared into thicker tail roots.
      const markZ=(profile(.68*fh)[1]+profile(.68*fh)[2])*.5+.102;
      const w=Math.min(.8,.328*fh), h=.625*w;
      for (const side of (eagle?[s]:sides)) {
        const flag=new T.PlaneGeometry(w,h,4,3), pos=flag.attributes.position;
        const ray=new T.Raycaster(), surface=new T.Mesh(tail);
        ray.ray.direction.set(-side,0,0);
        for(let i=0;i<pos.count;i++) {
          const y=fy+.685*fh+pos.getY(i), z=markZ-side*pos.getX(i);
          ray.ray.origin.set(x+side,y,z);
          const q=ray.intersectObject(surface,false)[0];
          pos.setXYZ(i,(q?q.point.x:x+side*.12)+.007*side,y,z);
        }
        surface.material.dispose();
        flag.computeVertexNormals();
        put("finMark",flag,null,"flag");
      }
    }
    if(delta || jump) {
      const s=delta?-1:1;
      skin(rod([s*.47,sill-.114,cz+.05],[s*.932,sill+.014,cz+1.33],.062,8),d.upper);
      skin(rod([s*.932,sill+.014,cz+1.33],[s*.966,sill+.24,cz+2.23],.047,7),steel);
      skin(xf(cylZ(.063,.052,.166),s*.966,sill+.24,cz+2.23,.19),trim);
    }
    const [gx,gy,gz]=d.gun;
    skin(oval(gx,gy,gz-.502,.114,.105,.549),d.upper);
    skin(xf(cylZ(.047,.052,.281),gx,gy,gz-.059),dark);
    yield;
    // Nose wheel and folding mains. Harrier's bicycle arrangement has
    // a twin rear wheel and two outriggers on the anhedral wings.
    const gear = [];
    function strut(key,x,y,z,dx,r,dir) {
      const axle=x+dx, width=r*.54;
      hinge(key,x,y,z); gear.push({key,dir});
      put(key,rod([x,y,z],[axle,r,z-.084],.058,9),0xcccecf);
      put(key,rod([x,y,z-.432],[x+dx*.65,.35*y+.65*r,z-.054],.033,7),steel);
      put(key,rod([axle-.132,r,z-.084],[axle+.132,r,z-.084],.045,7),trim);
      if(dx)put(key,plate(.035,.58,.715,x+dx*.27,y-.21,z-.064,0,0,dx*.48),d.paint);
      else put(key,plate(.022,.295,.69,x+.18,y-.12,z-.09),d.paint);
      for(const off of (jump && key==="main" ? [-.115,.115] : [0])) {
        put(key,xf(cylX(r,width,20),axle+off,r,z-.084),0x15181a);
        put(key,xf(cylX(r*.578,width+.02,14),axle+off,r,z-.084),0xc6c6c1);
        put(key,xf(cylX(r*.307,width+.028,12),axle+off,r,z-.084),steel);
      }
    }
    strut("noseGear",0,sill-.84,d.front,0,.277,0);
    if(jump) {
      strut("main",0,1.27,d.main[1],0,.372,0);
      for (const s of sides) {
        skin(oval(3.19*s,1.944,-.985,.157,.192,.91),d.upper);
        strut("gear"+s,3.19*s,1.836,-1.027,0,.183,0);
      }
    } else for(const s of sides) {
      const x=(falcon ? .52 : eagle?1.20:.83)*s;
      strut("gear"+s,x,d.engine[1]-.372,d.main[1],d.main[0]*s-x,eagle ? .426 : .356,s);
    }
    yield;
    const rails=[];
    const knots = d.wing.map(([x,le,te,y])=>({x,le,te,y}));
    for(const f of [.836,jump ? .508 : .569]) for (const s of sides) {
      const x=f*d.span*.5, p=K.planAt(knots,x), z=p.le-.33*p.c;
      const y=p.y-.381;
      skin(K.pylon(s*x,p.y,y,z+.51,1.265),d.upper);
      skin(plate(.114,.062,1.584,x*s,y,z),trim);
      rails.push([x*s,y-.112,z]);
    }
    for (const g of K.missile(3.04,.078)) put("store",g,0xc3c8ca);
    for(const z of [-1.034,.864,1.15])put("store",xf(cylZ(.080,.080,.056),0,0,z),z>1?0xdbac36:trim);

    // One indexed vertex palette per moving part. No per-panel draw calls.
    const materials = {
      skin: new T.MeshPhongMaterial({vertexColors:true, specular:0x252629, shininess:21}),
      glass: new T.MeshPhongMaterial({color:falcon?0x72552e:0x324859,specular:0xcce1f2,shininess:104,
        transparent:true,opacity:.34,side:T.DoubleSide,depthWrite:false}),
      lamp: new T.MeshBasicMaterial({vertexColors:true})
    };
    for(const mat of Object.values(materials)) mat._shared=true;
    for (const [name,list] of Object.entries(buckets)) {
      const [key,type]=name.split(":"), geos=list.map(a=>a.mesh);
      const g=K.merge(geos);
      // Only national markings sample a texture.
      if (type!=="flag") g.deleteAttribute("uv");
      if (type==="skin"||type==="lamp") {
        const colors=new Float32Array(g.attributes.position.count*3);
        const normals=g.attributes.normal.array;
        let n=0;
        for(const piece of list) {
          const col=C.unitKit.linearRGB(piece.color);
          for(let i=0;i<piece.mesh.attributes.position.count;i++) {
            const shade=1+.091*normals[n+1];
            colors[n++]=col[0]*shade; colors[n++]=col[1]*shade; colors[n++]=col[2]*shade;
          }
        }
        g.setAttribute("color",new T.BufferAttribute(colors,3));
      }
      const p=pivot[key];
      if(p)g.translate(-p[0],-p[1],-p[2]);
      parts.push({key,g,mat:materials[type],type});
      yield;
    }
    return {parts,pivot,axes,rails,gear,delta,wash,skin:materials.skin};
  }

  const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
  function build(id,d,model) {
    const group=new T.Group(), nodes={};
    group.name=id;
    const stores=[];
    for (const part of model.parts) {
      const {key,g,mat,type}=part;
      if(key==="store") {
        for (const rail of model.rails) {
          const store=new T.Mesh(g,mat);
          store.name=id+"-store"+stores.length;
          store.position.fromArray(rail);
          group.add(store); stores.push(store);
        }
        continue;
      }
      let node=nodes[key];
      if(!node) {
        node=nodes[key]=new T.Group();
        const p=model.pivot[key];
        if(p)node.position.fromArray(p);
        node.name=id+"-"+key;
        group.add(node);
      }
      const mesh=new T.Mesh(g,mat||model.skin);
      if(type==="flag") node.visible=false;
      if(type==="glass") mesh.userData.glass=true;
      mesh.castShadow=mesh.receiveShadow=type==="skin";
      node.add(mesh);
    }
    const engine=d.engine?C.milAir.kit.burner(group,id,...d.engine):null;
    let wash;
    if(model.wash) {
      const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,opacity:0});
      wash=model.wash.map((geo,i)=>{
        const m=new T.Mesh(geo,mat);
        m.name=id+(i?"-cool-duct":"-hot-duct");
        m.position.copy(nodes[i?"bypass1":"hot1"].position); m.position.x=0;
        m.userData.fx=m.userData.noHit=true;
        group.add(m);
        return m;
      });
    }
    const surfaces=sides.map(s=>({
      s, flap:nodes["flap"+s], flapAxis:model.axes["flap"+s],
      stab:nodes["stab"+s], rudder:nodes["rudder"+s], rudderAxis:model.axes["rudder"+s]
    }));
    const R={nodes,group,model,engine,stores,wash,surfaces,ab:engine?.ab,abK:0,clock:0,gearK:1,vector:0,canopyK:0,
      roll:0,pitch:0,rudder:0,rx:0,rz:0,seeded:false,force:null};
    function canopy(t) {
      const k=R.canopyK=clamp(+t||0), open=k*k*(3-2*k);
      if(id==="harrier") {
        nodes.canopy.position.z=model.pivot.canopy[2]-1.32*open;
        nodes.canopy.position.y=model.pivot.canopy[1]+.188*open;
      } else nodes.canopy.rotation.x=-.712*open;
    }
    const rig = {
      state:R,canopy,
      mark(nation,ground,side){
        const mat=C.milAir.kit.flagMat(nation||side?.flagId,side?.flag);
        if(mat)nodes.finMark.children[0].material=mat;
        return nodes.finMark.visible=!!mat;
      },
      setNation(id,design){return rig.mark(id,null,{flag:design});},
      settle(){R.seeded=false;},
      setGear(k){R.gearK=clamp(+k||0);poseGear(R);},
      pose(p){
        R.force=p||null;
        if(p?.canopy!=null)canopy(p.canopy);
        if(p?.gear!=null)R.gearK=clamp(p.gear);
        animate(R,0,{},false);
      },
      muzzleWorld(out,shot) {
        const index=(shot.n||0)%stores.length;
        return out.fromArray(shot.wid==="aim120c"?model.rails[index]:d.gun).applyMatrix4(group.matrixWorld);
      },
      fire(shot) { if(shot.wid==="aim120c") stores[(shot.n||0)%stores.length].visible=false; },
      rearm() { for(const store of stores) store.visible=true; }
    };
    const ud=group.userData;
    ud.rig=rig;
    ud.pilot=nodes.pilot;
    ud.pilot.userData.crewFigure=ud.pilot.userData.pilot=true;
    ud.cabinShell=nodes.dash;
    ud.canopy=nodes.canopy;
    ud.canopyPose=canopy;
    ud.canopySill={x:d.bodyW*.5+.36,z:d.eyeZ,out:d.bodyW*.5+1.29};
    ud.flightDeck=true;
    ud.cockpit={eye:{x:0,y:d.eyeY,z:d.eyeZ}};
    ud.crewSeats=[{job:"Pilot",x:0,y:d.eyeY-.62,z:d.eyeZ-.03,yaw:0,cushionH:.42,floorBelow:.42}];
    ud.aircraftDims={family:d.family,length:d.length,span:d.span,height:d.height,bodyW:d.bodyW,bodyL:d.length};
    animate(R,0,{parked:true},false);
    return {group,rig,footW:d.span,footL:d.length,height:d.height};
  }

  function poseGear(R) {
    const m=R.model,N=R.nodes;
    const fold=(1-R.gearK)*PI*.49;
    for(const leg of m.gear){
      const node=N[leg.key];
      node.visible=R.gearK>.025;
      if(leg.dir)node.rotation.z=-leg.dir*fold;
      else node.rotation.x=leg.key==="main"?-fold:fold;
    }
  }

  function animate(R,dt,ctx,mission) {
    const N=R.nodes,m=R.model,rot=R.group.rotation;
    dt=clamp(dt,0,.25);
    R.clock+=dt;
    const dead=ctx.dead||ctx.wreck;
    const target=clamp(R.force?.gear??ctx.flightGear??((ctx.agl||0)<8?1:0));
    R.gearK+=clamp(target-R.gearK,-dt/1.6,dt/2.5);
    poseGear(R);
    if(dt>0 && R.seeded) {
      const k=1-Math.exp(-dt*7);
      R.roll+=k*(clamp((rot.z-R.rz)/dt,-1,1)-R.roll);
      R.pitch+=k*(clamp((R.rx-rot.x)*1.65/dt,-1,1)-R.pitch);
      R.rudder+=k*(clamp(ctx.yawRate*2||0,-1,1)-R.rudder);
    }
    R.rx=rot.x; R.rz=rot.z; R.seeded=true;
    const elevon=m.delta, droop=R.gearK*(elevon ? .063 : .145);
    for(const q of R.surfaces) {
      q.flap.quaternion.setFromAxisAngle(q.flapAxis,-q.s*.31*R.roll-droop+(elevon ? .31*R.pitch : 0));
      q.stab.rotation.x=(elevon ? -.36 : .31)*R.pitch-q.s*.1*R.roll;
      if(q.rudder) q.rudder.quaternion.setFromAxisAngle(q.rudderAxis,-.42*R.rudder);
    }
    N.lights.visible=!dead&&!ctx.parked&&ctx.throttle>.01;
    if(R.engine) C.milAir.kit.driveBurner(R,ctx,dt,dead,mission);
    else {
      // Forward -Z exhaust rotates to -Y with negative pitch.
      R.vector=clamp(R.force?.vector??ctx.vector??0);
      const angle=-R.vector*PI/2;
      N.bypass1.rotation.x=N["bypass-1"].rotation.x=N.hot1.rotation.x=N["hot-1"].rotation.x=angle;
      const power=dead||ctx.parked?0:clamp(((ctx.throttle||0)-.3)/.7);
      for(const duct of R.wash) {
        duct.rotation.x=angle;
        duct.visible=power>.005;
        if(duct.visible) {
          duct.material.opacity=(.079+.128*R.vector)*power*(1+.098*Math.sin(41*R.clock));
          duct.scale.z=.905+.095*power+.033*Math.sin(29*R.clock);
        }
      }
    }
  }

  for(const [id,d] of Object.entries(types)){
    let cache;
    const template=C.unitKit.sliced(function*(){return cache||(cache=yield* shapes(id,d));});
    C.unitKit.register(id,{
      kind:"vehicle",domain:"air",drive:"jet",prepare:template.steps,
      stats:{hp:d.hp,mass:d.mass,speed:d.speed,accel:27,turn:.36,alt:3000,length:d.length,width:d.span,height:d.height,
        armour:{front:3,side:2,rear:2,top:2},standoff:0},
      crew:[{seat:"pilot",pos:[0,d.eyeY-.2,d.eyeZ]}],passengers:0,
      weapons:[
        {id:"aim120c",kind:"missile",seat:"pilot",vs:"air",mount:"fixed",arc:1,rof:.5,mun:"aim120c",range:15000,minRange:800,ammo:4},
        {id:"gau22_25mm",kind:"autocannon",seat:"pilot",mount:"fixed",mun:"pgu32",rof:45,range:1800,ammo:260,grav:9.8}
      ],
      build(){return build(id,d,template());},
      animate(veh,dt,ctx){
        if(veh?.rig?.state) animate(veh.rig.state,dt,ctx||{},!veh.flownBy&&ctx?.air&&(ctx.gamma>.12||veh.egress));
      }
    });
  }
})();

// Sunlit air and close focus for the main city camera. One world draw.
// Both effects consume its resolved color and depth. No copies of the
// scene, CPU readbacks, radial sun decals, or filters on the HUD.
(function (C, T) {
  "use strict";
  if (!C || !T) return;
  const config = C.CONFIG || (C.CONFIG = {});
  if (config.CITY_SUN_SHAFTS == null) config.CITY_SUN_SHAFTS = true;
  if (config.CITY_LENS_FOCUS == null) config.CITY_LENS_FOCUS = true;
  const sat = v => Math.max(0, Math.min(1, v));
  const point = new T.Vector3(), other = new T.Vector3(), dir = new T.Vector3(), forward = new T.Vector3();
  const sunUV = new T.Vector2(), size = new T.Vector2(), lightView = new T.Matrix4();
  const state = { volume:0, focus:0, aperture:0, width:0, height:0, samples:0, airPixels:0, steps:0, failed:false };
  let shadowed = false, headroom = 0, buffers, post, lastDraw = -Infinity, lastTime, tracking, locked = 0;
  // A focal plane is perpendicular to the view axis. Focusing by radial
  // distance instead would throw a face at the edge of a portrait out of focus.
  function depthOfEyes(ch, camera) {
    if (!ch?.head || ch.group?.visible === false || ch.head.visible === false) return 0;
    const eyes = ch.face;
    if (eyes?.eyeL && eyes.eyeR) {
      eyes.eyeL.getWorldPosition(point);
      point.lerp(eyes.eyeR.getWorldPosition(other), .5);
    } else ch.head.getWorldPosition(point);
    point.applyMatrix4(camera.matrixWorldInverse);
    const depth = -point.z;
    if (!(depth > .32 && depth < 7)) return 0;
    point.applyMatrix4(camera.projectionMatrix);
    return Math.abs(point.x) < .83 && Math.abs(point.y) < .91 ? depth : 0;
  }
  function focusSubject(cam, p, dt) {
    // A moving crosshair and a driver's horizon need the full depth range.
    if (!config.CITY_LENS_FOCUS || C.isADS?.() || p.aiming || p.dead || p.driving ||
        p._aircraft || p.swimming || p._mountedAnimal || p._phys?.down > 0 || p.ko > 0 ||
        C.playerChar?.punchT > 0 || C.playerChar?.kickT > 0 || C.playerChar?.fall?.on) {
      tracking = null; state.aperture = 0; locked = 0; return;
    }
    const talk = C.cityDialogue?.active?.(), shot = C.cineCam;
    let target = talk?.char, strength = 1, depth = 0;
    if (!target && C.cam?.close > 0 && C.cam.close < 2.8 && !C.fpsActive?.()) target = C.playerChar;
    if (!target && shot?.active && !shot.rigid) {
      point.set(shot.lx,shot.ly,shot.lz).applyMatrix4(cam.matrixWorldInverse);
      if (-point.z > .6 && -point.z < 6) { target = shot; depth = -point.z; strength = .7; }
    }
    if (!target && Math.abs(p.speed || 0) < .65 && !C.cityHasGun?.()) {
      const pick = C.interactions?.current?.(), ped = pick?.target;
      if (ped && !pick.gunpoint && !ped.dead && !ped.animal && !ped.ko &&
          !ped.attacking && Math.abs(ped.speed || 0) < .9) {
        target = ped.char;
        strength = .57;
      }
    }
    if (target && !depth) depth = depthOfEyes(target, cam);
    if (target !== tracking) { tracking = target; locked = 0; }
    if (depth > 0) locked += dt; else locked = 0;
    // Require a deliberate pause before a passing name can pull focus.
    if (!depth || (strength < .6 && (locked < .32 || depth > 4.9))) strength = 0;
    if (strength) {
      if (state.aperture < .025 || Math.abs(depth-state.focus) > 1.2) state.focus = depth;
      else state.focus += (depth-state.focus)*(1-Math.exp(-dt*22));
    }
    state.aperture += (strength-state.aperture)*(1-Math.exp(-dt*(strength ? 8 : 14)));
    if (state.aperture < .012) state.aperture = 0;
  }
  function air(cam, r, quality) {
    const sun = C.sun;
    if (!config.CITY_SUN_SHAFTS || !sun?.visible || !(sun.intensity > .05) || cam.position.y > 130 ||
        C.player?._aircraft || C.player?.driving || C.lightRig?.place?.inside > .98) return 0;
    dir.subVectors(sun.position, sun.target.position).normalize();
    const clear = C.directSunVisibility ?? (1 - (C.weather?.overcast || 0)) ** 2;
    const daylight = sat((dir.y-.025)*9) * sat(clear) * sat((C.dayness ?? 1)*4);
    if (daylight < .025) return 0;
    cam.getWorldDirection(forward);
    const toward = dir.dot(forward);
    if (toward <= .10) return 0;
    shadowed = r.shadowMap?.enabled && sun.castShadow && sun.shadow?.map?.depthTexture?.compareFunction != null;
    if (!shadowed) {
      // Phones may keep the sun's shadow map off for a whole life.
      // Only integrate toward a light source we can see on this screen.
      point.copy(dir).transformDirection(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
      sunUV.set(point.x*.5+.5,point.y*.5+.5);
      const border = Math.max(Math.abs(point.x),Math.abs(point.y));
      return daylight * sat((1.04-border)*5) * .18;
    }
    const low = C.isMobileDevice || quality < 3 || C.net?.active;
    // Fade out before dropping the pass. Avoid a light veil across open
    // terrain when the sun is behind the camera or far above it.
    const angle = sat((toward - (low ? .42 : .10)) * 2.8);
    const mist = sat(1 - (C.scene.fog?.far || 1200)/1400);
    return angle * daylight * (.15 + .085*mist + .055*(1-dir.y)) * sat((130-cam.position.y)/42);
  }

  const vertex = `
    varying vec2 vScreen;
    void main(){
      vScreen = position.xy * .5 + .5;
      gl_Position = vec4(position.xy,0.,1.);
    }`;
  const shared = `
    varying vec2 vScreen;
    uniform highp sampler2D worldDepth;
    uniform vec2 clipRange;
    float eyeDepth(vec2 uv){
      float z = texture2D(worldDepth, uv).r;
      return clipRange.x / max(1. - z * clipRange.y, .000001);
    }`;
  // Integrate single scattering only up to the first visible surface.
  // The sun is orthographic. One matrix multiply gives the change in
  // shadow coordinates per metre, independent of the number of steps.
  const scatter = shared + `
    uniform highp sampler2DShadow sunDepth;
    uniform mat4 viewToShadow, inverseLens;
    uniform vec3 lightInView;
    uniform int steps;
    float jitter(vec2 p) {
      return fract(52.982 * fract(dot(p, vec2(.06711056,.00583715))));
    }
    void main(){
      vec3 ray = (inverseLens * vec4(2.*vScreen-1.,1.,1.)).xyz;
      float surface = eyeDepth(vScreen);
      float segment = min(54., surface * length(ray));
      ray = normalize(ray);
      vec3 origin = viewToShadow[3].xyz;
      vec3 slope = mat3(viewToShadow)*ray;
      float du = 1. / float(steps);
      float u = jitter(gl_FragCoord.xy) * du;
      float sum = 0.;
      for(int i=0; i<24; ++i){
        if(i>=steps) break;
        // Quadratic placement resolves the gaps in a crown overhead
        // more closely than shafts at the far end of a boulevard.
        float t = u*u*segment;
        vec3 q = origin + t*slope;
        vec3 edge = min(q,1.-q);
        float fade = smoothstep(.0,.068,min(edge.x,min(edge.y,edge.z)));
        float lit = texture(sunDepth, vec3(q.xy,q.z-.00014));
        sum += fade * lit * exp2(-.082*t) * (2.*u);
        u += du;
      }
      float mu = max(0.,dot(ray,lightInView));
      float phase = .19 + .81*pow(mu,5.);
      // Store path length with the radiance so upsampling cannot leak
      // distant sunlight over a nearer face or a window frame.
      gl_FragColor=vec4(clamp(sum*segment*du*.058*phase,0.,1.),sqrt(min(1.,surface/54.)),0.,1.);
    }`;

  // With no shadow map, screen depth tells us which samples in the path
  // to the sun are open sky. Only those samples add light. Density falls
  // off toward the lens, and a close surface bounds the whole integral.
  const screenAir = shared + `
    uniform vec2 sunUV;
    void main(){
      float surface=eyeDepth(vScreen);
      vec2 path=sunUV-vScreen;
      float jit=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float sum=0.;
      for(int i=0;i<10;++i) {
        float t=(float(i)+jit)*.1;
        float gap=eyeDepth(vScreen+path*t*.77);
        sum+=smoothstep(100.,390.,gap)*(1.-t*.6);
      }
      float fade=1.-exp2(-.105*surface);
      float energy=sum*.136*fade*exp2(-5.2*dot(path,path));
      gl_FragColor=vec4(energy,sqrt(min(1.,surface/54.)),0.,1.);
    }`;

  const resolve = shared + `
    uniform sampler2D image, airMap;
    uniform vec2 pixel, airSize;
    uniform vec3 sunlight;
    uniform float aperture, focus;
    uniform int taps;
    float beam(float z){
      vec2 cell = vScreen * airSize - .5;
      vec2 pos = (floor(cell)+.5)/airSize, f = fract(cell);
      vec2 value = vec2(0.);
      for(int j=0;j<4;++j){
        vec2 o=vec2(float(j%2),float(j/2));
        vec2 s=texture2D(airMap,pos+o/airSize).rg;
        vec2 w=mix(1.-f,f,o);
        float delta=abs(54.*s.g*s.g-min(z,54.));
        float weight=w.x*w.y*exp2(-delta*4./max(1.,min(z,54.)));
        value+=vec2(s.r,1.)*weight;
      }
      return value.x/max(.22,value.y);
    }
    vec3 lens(vec3 sharp,float z) {
      // A thin lens's background circle of confusion tends to a finite
      // radius at infinity. Keep the eyes, nose and nearer silhouettes sharp.
      float coc = max(0.,1.-(focus+.095)/z);
      float radius = min(8.,.009/pixel.y) * min(1.,2.8/max(.5,focus)) * aperture*coc;
      if (radius < .42) return sharp;
      vec2 unit=vec2(.92388,.38268);
      vec3 energy=sharp*sharp;
      float total=1.;
      for(int i=0;i<16;i++){
        if(i>=taps) break;
        float ring=sqrt((float(i)+.5)/float(taps));
        vec2 uv=vScreen+unit*(pixel*radius*ring);
        float sampleDepth=eyeDepth(uv);
        float weight=smoothstep(focus+.05,focus+.36,sampleDepth);
        // A nearer edge cannot contribute its colour to background bokeh.
        weight*=smoothstep(.1,.6, sampleDepth/z);
        vec3 c=texture2D(image,uv).rgb;
        energy+=c*c*weight;
        total+=weight;
        unit=mat2(-.737369,.67549,-.67549,-.737369)*unit;
      }
      return mix(sharp,sqrt(energy/total),smoothstep(.42,1.25,radius));
    }
    void main(){
      float z=eyeDepth(vScreen);
      vec4 c=texture2D(image,vScreen);
      if(aperture>.0) c.rgb=lens(c.rgb,z);
      if(sunlight.r>.0) c.rgb+=(1.-c.rgb)*sunlight*beam(z);
      gl_FragColor=c;
    }`;

  function makePost() {
    const uniforms = {};
    for (const key of ["image","worldDepth","airMap","sunDepth","inverseLens","viewToShadow","steps","taps","aperture","focus"])
      uniforms[key] = { value:null };
    for (const key of ["pixel","airSize","clipRange"]) uniforms[key] = { value:new T.Vector2() };
    uniforms.sunUV = { value:sunUV };
    uniforms.lightInView = { value:new T.Vector3() };
    uniforms.sunlight = { value:new T.Vector3() };
    const mat = (name, body) => new T.ShaderMaterial({
      name, uniforms, vertexShader:vertex, fragmentShader:body, depthTest:false,
      depthWrite:false, blending:T.NoBlending, toneMapped:false, fog:false
    });
    const scene = new T.Scene(), lens = mat("cityFocus",resolve), air = mat("cityAir",scatter);
    scene.userData.cityOpticsPass = true;
    const screen = mat("citySkyGaps",screenAir);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
    const triangle = new T.Mesh(geometry,lens);
    triangle.frustumCulled = false;
    scene.add(triangle);
    return { scene, lens, air, screen, triangle, uniforms, camera:new T.Camera() };
  }
  // Link only the small fullscreen programs while the city loads. The
  // full-size surfaces remain unallocated until the effect is visible.
  function warm(r) {
    if (post || !r.compileAsync) return;
    const kit=post=makePost(), offscreen=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
    const airScene=new T.Scene();
    airScene.add(new T.Mesh(kit.triangle.geometry,kit.air), new T.Mesh(kit.triangle.geometry,kit.screen));
    kit.waiting=true;
    try {
      const finish=r.compileAsync(kit.scene,kit.camera);
      r.setRenderTarget(offscreen);
      Promise.all([finish,r.compileAsync(airScene,kit.camera)]).then(()=>{
        kit.waiting=false;
      }).catch(err=>{
        if (post!==kit) return;
        state.failed=true; release(); console.warn("[city optics] warm",err);
      });
    } finally { r.setRenderTarget(null); offscreen.dispose(); }
  }
  function dropTargets() {
    if (!buffers) return;
    buffers.world.dispose(); buffers.air.dispose();
    for (const name of ["worldDepth","sunDepth","image","airMap"]) post.uniforms[name].value = null;
    buffers = null;
    state.width = state.height = state.airPixels = state.samples = 0;
  }
  function release() {
    if (post) {
      dropTargets();
      post.screen.dispose(); post.lens.dispose(); post.air.dispose(); post.triangle.geometry.dispose();
      post = null;
    }
    headroom=0; lastTime = tracking = null; locked = state.aperture = state.focus = state.volume = 0;
  }
  function allocate(w,h,samples,low) {
    if (buffers && w === state.width && h === state.height && samples === state.samples && buffers.low === low) return;
    dropTargets();
    const depth = new T.DepthTexture(w,h,T.UnsignedIntType);
    const world = T.screenTarget(new T.WebGLRenderTarget(w,h,{depthTexture:depth, samples, stencilBuffer:false}));
    world.cityOpticsMain = true;      // (in Safari it is drawn in the screen's own samples, and has none: tools/three/screen.js cbzShare)
    world.texture.name = "city camera color";
    const scale = Math.min(low ? .25 : .38, Math.sqrt((low ? 72000 : 282000)/(w*h)));
    const aw = Math.max(1,Math.ceil(w*scale)), ah = Math.max(1,Math.ceil(h*scale));
    const air = new T.WebGLRenderTarget(aw,ah,{depthBuffer:false, minFilter:T.NearestFilter, magFilter:T.NearestFilter});
    air.texture.name = "city air scatter and depth";
    buffers = {world, air, low};
    state.width=w; state.height=h; state.samples=samples; state.airPixels=aw*ah;
    const u=post.uniforms;
    u.pixel.value.set(1/w,1/h); u.airSize.value.set(aw,ah);
    u.image.value=world.texture;
    u.worldDepth.value=depth;
  }
  function render(r,cam,low) {
    const {world,air} = buffers;
    const {uniforms:u,triangle,scene,camera} = post;
    const deferred = r.cbzDeferUnlinked, reset = r.info.autoReset;
    try {
      r.setRenderTarget(world);
      r.render(C.scene,cam);
      // Fullscreen passes cannot be skipped while a program links. Keep
      // the world's draw counters intact across the two triangle draws.
      r.cbzDeferUnlinked=false; r.info.autoReset=false;
      u.clipRange.value.set(cam.near,1-cam.near/cam.far);
      u.aperture.value=state.aperture; u.focus.value=state.focus; u.taps.value=low?9:16;
      const shadow=C.sun?.shadow;
      if (state.volume) {
        if (shadowed && shadow?.map?.depthTexture?.compareFunction != null) {
          u.steps.value=state.steps;
          u.inverseLens.value=cam.projectionMatrixInverse;
          u.viewToShadow.value=lightView.multiplyMatrices(shadow.matrix,cam.matrixWorld);
          u.lightInView.value.copy(dir).transformDirection(cam.matrixWorldInverse);
          u.sunDepth.value=shadow.map.depthTexture;
          triangle.material=post.air;
        } else triangle.material=post.screen;
        const col=C.sunTint || C.sun.color;
        u.sunlight.value.set(1,.58+.4*col.g,.34+.56*col.b).multiplyScalar(state.volume);
        r.setRenderTarget(air);
        r.render(scene,camera);
        u.airMap.value=air.texture;
      } else {
        u.sunlight.value.setScalar(0);
        u.airMap.value=world.texture;
      }
      triangle.material=post.lens;
      r.setRenderTarget(null);
      r.render(scene,camera);
    } finally {
      r.setRenderTarget(null);
      r.cbzDeferUnlinked=deferred;
      r.info.autoReset=reset;
    }
  }
  function draw() {
    const r=C.renderer, cam=C.camera, p=C.player;
    if (state.failed || C.safeBoot || !r?.isWebGLRenderer || !cam?.isPerspectiveCamera || !p ||
        !T.screenTarget || r.xr?.isPresenting || r.getRenderTarget() || C.game?.mode!=="city") return false;
    const now=performance.now(), q=C.qualityLevel ?? 2;
    if (C.cardUp) {
      dropTargets();      // (nobody sees through it: five megabytes on a phone, at the very moment a world is loaded)
      if (q>0 || (C.qualityAuto && !C.qualityLocked && C.isMobileDevice)) {
        try { warm(r); } catch(err) {
          state.failed=true; release(); console.warn("[city optics] warm",err);
        }
      }
      return false;
    }
    if (post?.waiting) return false;
    const low=C.isMobileDevice || q<3 || !!C.net?.active;
    const dt = Math.min(.08,C.wallDt || (lastTime == null ? 1/60 : Math.max(.001, (now-lastTime)*.001)));
    lastTime=now;
    // A deliberate Fast selection stays cheap. On an automatic phone
    // start, wait for sustained room in the frame before enabling optics.
    if (C.qualityAuto && !C.qualityLocked && C.isMobileDevice) {
      if (dt > .041 || C.frameWorkMs > 31) headroom = Math.max(0,headroom-dt*4);
      else if (dt < .027 && C.frameWorkMs < 21) headroom = Math.min(2,headroom+dt);
    } else headroom = 0;
    if ((q<1 && headroom<1) || C.cityCameraSubmerged?.() || p._aircraft || p.driving || C.isADS?.()) {
      state.volume=state.aperture=locked=0; tracking=null;
    } else {
      cam.updateWorldMatrix(true,false);
      focusSubject(cam,p,dt);
      state.volume=air(cam,r,q);
    }
    if (state.volume < .004 && !state.aperture) {
      if (buffers && now-lastDraw>4500) dropTargets();
      return false;
    }
    r.getDrawingBufferSize(size);
    const w=size.x,h=size.y,pixels=w*h;
    const mobile=C.isMobileDevice;
    if (!pixels || pixels>(mobile ? 2400000 : 9400000)) { dropTargets(); return false; }
    // Keep the screen's edge sampling when the resolved target plus
    // multisample storage fit. Do not downscale the player's color image.
    const samples = C.bootAA?.on && pixels<=(mobile ? 970000 : 3300000) ? Math.min(4,r.capabilities.maxSamples) : 0;
    try {
      lastDraw=now;
      state.steps=!state.volume ? 0 : !shadowed ? 10 : low ? 12 : q>=4 ? 24 : 18;
      if (!post) post=makePost();
      allocate(w,h,samples,low);
      render(r,cam,low);
      return true;
    } catch (err) {
      state.failed=true; release();
      console.warn("[city optics] returning to the direct camera",err);
      return false;
    }
  }
  // a menu or a card stands before the world and draw() is not asked: the pictures go after the same few seconds
  function rest() { if (buffers && performance.now()-lastDraw>4500) dropTargets(); }
  C.cityOptics={ draw, rest, release, audit:()=>({...state}) };
})(window.CBZ,window.THREE);

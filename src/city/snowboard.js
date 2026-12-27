/* ============================================================
   city/snowboard.js — Mount Mercy snowboard controller.

   This is slope physics, not a downhill cutscene: gravity is projected onto
   the sampled terrain tangent, edges redirect momentum, curved snow lips
   release ground snap, and airborne motion/landings use vertical velocity.
   The terrain, renderer and this controller all read the same floor oracle.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.player || !CBZ.playerChar) return;

  const P = CBZ.player, ch = CBZ.playerChar, keys = CBZ.keys || {};
  // Mount Mercy rides the world-layout snow dial (world/worldplan.js): every
  // authored coordinate below shifts by (SNX,SNZ) so the controller follows
  // the island wherever the map-enlargement pass parks it.
  const _SN = (CBZ.worldOff && CBZ.worldOff("snow")) || { dx: 0, dz: 0 };
  const SNX = _SN.dx, SNZ = _SN.dz;
  const state = {
    mounted: false, grounded: true,
    vx: 0, vz: 0, vy: 0, dirX: 0, dirZ: 1,
    steer: 0, airT: 0, airSpin: 0, points: 0, bestAir: 0,
    spaceWas: false, lastGround: 0, justLanded: 0,
  };
  const RIDE_Y = 0.042;
  const up = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
  const basis = new THREE.Matrix4(), airEuler = new THREE.Euler(0, 0, 0, "YXZ");

  function floorAt(x, z) { return CBZ.floorAt ? (+CBZ.floorAt(x, z) || 0) : 0; }
  function normalAt(x, z, out) {
    if (!CBZ.FRONTIER && CBZ.snowTerrainNormalAt && x >= -80 + SNX && x <= 780 + SNX && z >= -1790 + SNZ && z <= -1110 + SNZ) {
      return CBZ.snowTerrainNormalAt(x, z, out);
    }
    const e = .72;
    const dx = floorAt(x + e, z) - floorAt(x - e, z);
    const dz = floorAt(x, z + e) - floorAt(x, z - e);
    return out.set(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  }
  function speed() { return Math.hypot(state.vx, state.vz); }
  function inSnow() {
    if (CBZ.FRONTIER && P.pos.y > 230) return true;
    if (CBZ.cityBiomeAt) {
      const b = CBZ.cityBiomeAt(P.pos.x, P.pos.z);
      if (b === "snow" || (b && b.biome === "snow")) return true;
    }
    return !CBZ.FRONTIER && P.pos.x >= -80 + SNX && P.pos.x <= 780 + SNX && P.pos.z >= -1790 + SNZ && P.pos.z <= -1110 + SNZ;
  }

  // 1.64 m twin tip, cambered waist, steel edges and two ratchet bindings.
  // Bake the top sheet graphics and hardware into one shared, vertex-coloured mesh.
  let shape, finish;
  function createSnowboard() {
    if (!shape) {
      const pos = [], colors = [], color = new THREE.Color();
      const steel = 0x98abb8, ink = 0x111e2b, ember = 0xf15324, frost = 0xd1eee8, rubber = 0x20242a;
      function quad(a,b,c,d,paint) {
        color.setHex(paint);
        for (const q of [a,b,c,a,c,d]) { pos.push(...q); colors.push(color.r,color.g,color.b); }
      }
      const ends = [0,.20,.40,.57,.64,.69,.73,.76,.785,.805,.816,.82];
      const path = ends.slice(1).reverse().map(n=>-n).concat(ends);
      function cross(z) {
        const d = Math.abs(z), tip = Math.max(0,(d-.63)/.19);
        const w = (.13 + .023*Math.min(1,d*d/.38)) * Math.sqrt(Math.max(.001,1 - Math.pow(Math.max(0,(d-.69)/.13),2)));
        const y = tip*tip*.063 + .004*Math.cos(z*7);
        return (f,b=0,o=0)=>[w*f,y+b,z+o];
      }
      for (let i=1;i<path.length;i++) {
        const z = path[i], a = cross(path[i-1]), b = cross(z);
        quad(a(-1,-.019),a(1,-.019),b(1,-.019),b(-1,-.019),z>.4 ? ember : ink);
        for (const s of [-1,1]) {
          quad(a(s),b(s),b(s,-.019),a(s,-.019),steel);
          quad(a(.94*s),b(.94*s),b(s),a(s),frost);
          quad(a(.94*s),a(0),b(0),b(.94*s),z>.69||z<-.785 ? ember : ink);
        }
      }
      // Staggered peaks in the top sheet with a narrow stripe along the waist.
      quad([-.05,.006,-.55],[-.036,.006,-.55],[-.036,.006,.55],[-.05,.006,.55],ember);
      for (const d of [-1,1]) for(let i=0;i<3;i++) for (const s of [-1,1]) {
        const z = .46+i*.061;
        quad([0,.006,d*z],[0,.006,d*(z+.04)],[s*.116,.006,d*(z-.038)],[s*.116,.006,d*(z-.078)],i===1 ? ember : frost);
      }
      for (const z of [-.265,.265]) {
        const q = (x,y,w)=>[x,y,z+w];
        function block(x,y,w,dx,dy,dw,paint) {
          const p = (i,j,k)=>q(x+dx*i/2,y+dy*j/2,w+dw*k/2);
          for (const s of [-1,1]) {
            quad(p(s,-1,-1),p(s,1,-1),p(s,1,1),p(s,-1,1),paint);
            quad(p(-1,s,-1),p(1,s,-1),p(1,s,1),p(-1,s,1),paint);
            quad(p(-1,-1,s),p(1,-1,s),p(1,1,s),p(-1,1,s),paint);
          }
        }
        block(0,.018,0,.285,.035,.128,rubber);
        for (const s of [-1,1]) {
          block(-.046,.051,s*.062,.189,.041,.014,steel);
          block(-.032,.086,s*.067,.044,.017,.018,ember);
          quad(q(-.148,.04,s*.062),q(-.04,.04,s*.062),q(-.104,.186,s*.049),q(-.135,.186,s*.049),ink);
        }
        quad(q(-.148,.04,-.062),q(-.148,.04,.062),q(-.135,.20,.049),q(-.135,.20,-.049),rubber);
        quad(q(-.136,.162,-.049),q(-.136,.162,.049),q(-.134,.190,.049),q(-.134,.190,-.049),ember);
        for (const x of [-.044,.078]) {
          for (let j=0;j<8;j++) {
            const at = (w,k)=>q(x+w,.039+(x>0?.067:.111)*Math.sin(k*Math.PI/8),.071*Math.cos(k*Math.PI/8));
            quad(at(-.024,j),at(.024,j),at(.024,j+1),at(-.024,j+1),j===4?steel:ink);
          }
        }
      }
      shape = new THREE.BufferGeometry();
      shape.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
      shape.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
      shape.computeVertexNormals(); shape._shared = true;
      finish = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    }
    const mesh = new THREE.Mesh(shape,finish);
    mesh.name = "Frostback 164"; mesh.castShadow = true;
    return mesh;
  }
  CBZ.createSnowboard = createSnowboard;
  const board = createSnowboard();
  board.name = "player-snowboard"; board.visible = false;
  ch.group.add(board);

  let hud, lastReadout;
  function ensureHud() {
    if (hud || !document.body) return;
    hud = document.createElement("div");
    hud.id = "snowboard-hud";
    hud.style.cssText = "position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top));transform:translateX(-50%);z-index:70;display:none;pointer-events:none;color:white;font:800 17px/1.35 system-ui,sans-serif;font-variant-numeric:tabular-nums;text-shadow:0 1px 4px #000,0 0 8px #123;white-space:nowrap";
    document.body.appendChild(hud);
  }
  function showHud() {
    if (!hud) return;
    const sp = Math.hypot(state.vx,state.vy,state.vz);
    const rd = CBZ.speedRead ? CBZ.speedRead(sp) : {n:Math.round(sp*2.23694),unit:"MPH"};
    const line = rd.n+" "+rd.unit+(state.grounded ? "" : "   "+state.airT.toFixed(1)+" s");
    if (lastReadout !== line) { hud.textContent = line; lastReadout = line; }
    if (hud.style.display !== "block") hud.style.display = "block";
  }

  function setFacing(dx, dz) {
    const l = Math.hypot(dx, dz);
    if (l > 0.01) { state.dirX = dx / l; state.dirZ = dz / l; }
  }
  function mount(opts = {}) {
    if (state.mounted || P.dead || P.driving || P._onLift || P._aircraft || P._mountedAnimal || P.swimming ||
        P._traversal || P.prone || ch.sitting || ch.cuffed || CBZ.game.mode !== "city" ||
        CBZ.body?.busy?.(CBZ.city?.playerActor)) return false;
    if (opts.summit) {
      if (CBZ.FRONTIER) return false;
      P.pos.x = CBZ.snowRunXAt ? CBZ.snowRunXAt(-1670 + SNZ) : 470 + SNX;
      P.pos.z = -1670 + SNZ;
    }
    const gy = floorAt(P.pos.x, P.pos.z);
    if (!opts.summit && Math.abs(P.pos.y - gy) > 0.45) return false;
    P.pos.y = gy + RIDE_Y; P.vy = 0; P.grounded = true;
    Object.assign(state, { mounted:true, grounded:true, steer:0, tuck:0, brake:0, airT:0, airSpin:0,
      bestAir:0, points:0, spaceWas:!!keys[" "], lastGround:gy, justLanded:0, crash:null, impact:0,
      cameraFree:0, camYaw:null, camPitch:null, pitch:0, dirX:0, dirZ:1, arena:CBZ.city?.arena });
    const yaw = CBZ.cam?.yaw || 0;
    setFacing(opts.dirX ?? -Math.sin(yaw), opts.dirZ ?? -Math.cos(yaw));
    const launch = opts.speed ?? 2;
    normalAt(P.pos.x,P.pos.z,up);
    const slope = -(up.x*state.dirX + up.z*state.dirZ) / up.y;
    const v = launch / Math.hypot(1,slope);
    state.vx = state.dirX * v; state.vz = state.dirZ * v; state.vy = v * slope;
    P._snowboard = state; P.crouch = false;
    ch.airPose = null; ch.landPose = null; ch.crouch = false;
    board.visible = true;
    ensureHud(); pose(0); showHud();
    return true;
  }
  function dismount(silent) {
    if (!state.mounted || (!silent && (!state.grounded || speed() > 3))) return false;
    state.mounted = false; P._snowboard = null; board.visible = false;
    if (state.grounded && !P.driving && !P.dead && CBZ.game.mode === "city" && state.arena === CBZ.city?.arena) { P.pos.y = floorAt(P.pos.x, P.pos.z); P.vy = 0; P.grounded = true; }
    P.speed = 0;
    ch.group.rotation.set(0, Math.atan2(state.dirX,state.dirZ), 0);
    if (ch.model) { ch.model.rotation.set(0,0,0); ch.model.position.set(0,0,0); }
    for (const limb of ["ll","rl","la","ra"]) {
      ch.parts?.[limb]?.rotation.set(0,0,0,"XYZ"); ch.low?.[limb]?.rotation.set(0,0,0);
      ch.parts?.[limb]?.userData?.foot?.rotation.set(0,0,0);
    }
    ch.body?.rotation.set(0,0,0); ch.neck?.rotation.set(0,0,0);
    CBZ.lockCharacterHips?.(ch);
    state.arena = null;
    if (hud) hud.style.display = "none";
    return true;
  }
  function bail(reason, impact) {
    const {vx,vz,vy} = state;
    state.crash = reason; state.impact = impact;
    dismount(true);
    // Damage follows the component stopped by the surface. Keep the speed
    // along the slope for the same body solver that handles ejections.
    P._impVx = vx; P._impVz = vz;
    const loss = Math.max(0, impact - 5);
    CBZ.cityHurtPlayer?.(0.95 * loss * loss + 2 * loss, null, null, "snowboard crash", false, null, false);
    if (!P.dead && CBZ.city?.playerActor) {
      const force = Math.min(9, Math.max(1,Math.hypot(vx,vz) * 0.45));
      CBZ.body?.fling(CBZ.city.playerActor, {dir:{x:vx,z:vz}, force, up:Math.max(-9, Math.min(2.4, vy * 0.35 + 1.6)) || 0.1});
    }
    CBZ.shake?.(Math.min(1,impact * 0.047));
    CBZ.sfx?.("hit");
  }

  // Leave the rider free to look around. With no look input the camera
  // follows the direction of travel and pitches over the brow of a drop.
  function chase(dt, sp) {
    const c = CBZ.cam;
    if (!c || !Number.isFinite(c.yaw) || !Number.isFinite(c.pitch)) return;
    if (state.camYaw != null && (Math.abs(c.yaw - state.camYaw) > .008 || Math.abs(c.pitch - state.camPitch) > .008)) state.cameraFree = 1.15;
    state.cameraFree = Math.max(0,state.cameraFree-dt);
    if (!state.cameraFree && sp > 1) {
      const d = Math.atan2(-state.dirX,-state.dirZ) - c.yaw;
      c.yaw += Math.atan2(Math.sin(d),Math.cos(d)) * (1-Math.exp(-5*dt));
      const pitch = Math.min(0.84,Math.max(0.08,0.22+Math.atan2(-state.vy,sp)*0.66));
      c.pitch += (pitch-c.pitch) * (1-Math.exp(-3.6*dt));
    }
    state.camYaw = c.yaw; state.camPitch = c.pitch;
  }
  function pose(dt) {
    const sp = speed();
    if (sp > 0.25) setFacing(state.vx, state.vz);
    if (state.grounded) {
      forward.set(state.dirX, -(up.x*state.dirX + up.z*state.dirZ) / up.y, state.dirZ).normalize();
      right.crossVectors(up, forward).normalize();
      basis.makeBasis(right, up, forward);
      ch.group.quaternion.setFromRotationMatrix(basis);
      state.pitch = Math.atan2(-state.vy,Math.max(.1,sp));
    } else {
      state.pitch += (Math.atan2(-state.vy,sp)-state.pitch)*(1-Math.exp(-3.4*dt));
      airEuler.set(state.pitch, Math.atan2(state.dirX, state.dirZ) + state.airSpin, state.steer * 0.17);
      ch.group.quaternion.setFromEuler(airEuler);
    }
    // The rider stands across the board. Two equal leg segments fold in
    // opposite directions, then the ankle cancels the thigh's spread.
    const edge = state.grounded ? state.steer * Math.min(.24,sp*.018) : 0;
    board.rotation.z = edge;
    const compress = Math.min(1, state.justLanded * 2.6);
    const bend = .36 + .23*state.tuck + .21*Math.abs(state.steer) + .16*state.brake + .32*compress + (!state.grounded ? .23 : 0);
    if (ch.model && ch.parts && ch.low) {
      const scale = ch.model.scale.y, leg = -(ch.low.ll?.position.y || -.58)*2;
      const spread = Math.asin(Math.min(.48, (.265 / scale - (ch.profile?.hipX || .13)) / (leg*Math.cos(bend))));
      ch.model.rotation.set(0, Math.PI/2, 0);
      ch.model.position.y = .036 - scale*leg*(1-Math.cos(bend)*Math.cos(spread));
      ch.model.position.x = -.045 - edge*.34;
      for (const s of [-1,1]) {
        const k = s < 0 ? "ll" : "rl", a = s < 0 ? "la" : "ra";
        ch.parts[k].rotation.set(-bend, 0, s*spread, "ZXY");
        ch.low[k].rotation.set(2*bend,0,0);
        ch.parts[k].userData.foot?.rotation.set(-bend,0,-s*spread,"XYZ");
        ch.parts[a].rotation.set(-.24-s*.42*state.steer, .08*s, -s*(.9-.48*state.tuck+.22*compress));
        ch.low[a].rotation.x = -.36 - .32*state.tuck;
      }
      ch.body.position.set(ch._hipCompX || 0, ch._hipCompY || 0, ch._hipCompZ || 0);
      ch.body.rotation.set(.14+.33*state.tuck+.22*compress+edge,-.52,.08);
      CBZ.lockCharacterHips?.(ch);
      ch.neck.rotation.set(-.14-.25*state.tuck,-.84,-.04);
    }
    ch.group.position.copy(P.pos);
    if (state.grounded) {
      const piste = CBZ.frontier?.pisteAt?.(P.pos.x,P.pos.z);
      // The groomed ribbon is 13 cm above the triangle mesh.
      if (piste?.d < 15) ch.group.position.y += .13*Math.min(1,(15-piste.d)/3);
    }
    P.speed = sp; P.vy = state.vy; P.grounded = state.grounded;
    chase(dt,sp);
  }

  const GRAVITY = 10.5;
  function travel(dt) {
    const p = P.pos, v = state;
    const x = p.x + v.vx*dt, z = p.z + v.vz*dt;
    p.x = x; p.z = z;
    // Resolve collisions even while airborne. A glancing scrape loses
    // velocity into the obstacle only, regardless of frame length.
    CBZ.collideSlide?.(p, P.radius || .42, p.y+.06, p.y+1.5);
    const dx = p.x-x, dz = p.z-z, d = Math.hypot(dx,dz);
    if (d > .001) {
      const into = -(dx*v.vx+dz*v.vz)/d;
      if (into > 8) { bail("obstacle",into); return false; }
      if (into > 0) { v.vx += into*dx/d; v.vz += into*dz/d; }
    }
    return true;
  }

  function integrate(dt, jump) {
    const v = state, p = P.pos;
    if (v.grounded) {
      // up is the support normal computed by the previous contact.
      // Gravity in the tangent plane. Edge force has a finite lateral
      // budget, so a steep straight line needs braking before a tight turn.
      v.vx += up.x*up.y*GRAVITY*dt;
      v.vz += up.z*up.y*GRAVITY*dt;
      v.vy -= (1-up.y*up.y)*GRAVITY*dt;
      const sp = Math.hypot(v.vx,v.vy,v.vz);
      if (sp < 1.4 && v.tuck > .1) {
        v.vx += v.dirX*2.6*dt; v.vz += v.dirZ*2.6*dt;
      }
      const a = -v.steer * Math.min(1.95, 12/Math.max(1,sp)) * dt;
      const cs = Math.cos(a), sn = Math.sin(a), vx = v.vx;
      v.vx = vx*cs+v.vz*sn; v.vz = -vx*sn+v.vz*cs;
      v.vy = -(up.x*v.vx+up.z*v.vz)/up.y;
      const drag = .34 + (1-.47*v.tuck)*.0078*sp*sp + 10.8*v.brake + Math.abs(v.steer)*1.5;
      if (sp < .2 && v.steer) {
        const x = v.dirX;
        v.dirX = x*cs+v.dirZ*sn;
        v.dirZ = -x*sn+v.dirZ*cs;
      }
      const norm = Math.hypot(v.vx,v.vy,v.vz);
      const k = norm > 0 ? Math.max(0, Math.min(43, sp + (sp < 1.4 ? v.tuck*2.6*dt : 0) - drag*dt)/norm) : 0;
      v.vx *= k; v.vy *= k; v.vz *= k;
      if (jump) {
        // A push away from the snow adds the same impulse on every slope,
        // including one where the rider is already falling at 20 m/s.
        v.vx += up.x*3.85; v.vz += up.z*3.85; v.vy += up.y*3.85;
        v.grounded = false; v.airT = 0; v.airSpin = 0;
        CBZ.sfx?.("jump");
      }
    }
    if (!v.grounded) {
      v.airT += dt;
      v.airSpin -= v.steer*2.3*dt;
      const wind = Math.exp(-.0045*Math.hypot(v.vx,v.vy,v.vz)*dt);
      v.vx *= wind; v.vz *= wind;
      v.vy = v.vy*wind - GRAVITY*dt;
    }
    if (!travel(dt)) return;
    const floor = floorAt(p.x,p.z);
    const expected = p.y + v.vy*dt, gap = expected-floor-RIDE_Y;
    // A kicker: the snow runs flat, and in front of the nose it falls away further than knees can follow.
    const fast = speed() > 4, nose = fast ? 1.6/speed() : 0;
    const lip = fast && v.vy > -.2*speed() && expected + v.vy*nose - floorAt(p.x+v.vx*nose,p.z+v.vz*nose) - RIDE_Y > .64;
    if (v.grounded && fast && (gap > 0.045 || lip && gap > -0.06)) {
      v.grounded = false; v.airT = dt; v.airSpin = 0;
    }
    if (!v.grounded && (gap > 0 || lip && gap > -0.06)) { p.y = Math.max(expected,floor+RIDE_Y); return; }
    p.y = floor+RIDE_Y;
    v.lastGround = floor;
    normalAt(p.x,p.z,up);
    // Contact while rising into the opposite bank is still a landing.
    // Remove the normal component, never duplicate the full downhill speed.
    const normal = up.x*v.vx + up.y*v.vy + up.z*v.vz;
    const impact = Math.max(0,-normal);
    const across = Math.abs(Math.sin(v.airSpin))*speed();
    if (impact > 11.5 || across > 9.5) {
      bail(across > impact ? "sideways" : "landing",Math.max(impact,across)); return;
    }
    v.vx -= up.x*normal; v.vy -= up.y*normal; v.vz -= up.z*normal;
    if (!v.grounded) {
      if (v.airT > .18) {
        v.points += Math.round(v.airT*120+Math.abs(v.airSpin)*90);
        v.bestAir = Math.max(v.bestAir,v.airT);
        v.justLanded = Math.min(.48,.12+impact*.033);
        if (impact > 5) CBZ.shake?.(Math.min(.42,impact*.025));
      }
      v.grounded = true; v.airT = v.airSpin = 0;
    }
  }
  function step(dt) {
    if (!state.mounted) return false;
    if (CBZ.game.mode !== "city" || P.dead || P.driving || P._aircraft || P._mountedAnimal || P._ragSlot != null || CBZ.body?.busy?.(CBZ.city?.playerActor) || state.arena !== CBZ.city?.arena) {
      dismount(true); return false;
    }
    const elapsed = Math.min(.10,Math.max(0,CBZ.feelDt ?? dt));
    if (!elapsed) return true;
    const jump = !!keys[" "] && !state.spaceWas;
    state.spaceWas = !!keys[" "];
    const stick = CBZ.touchStickAxis?.();
    const steer = stick ? stick.x : +!!keys.d - +!!keys.a;
    const pedal = stick ? stick.y : +!!keys.w - +!!keys.s;
    const slices = Math.max(1, Math.ceil(elapsed * 120 - 1e-7)), h = elapsed/slices;
    for (let i=0;i<slices && state.mounted;i++) {
      const k = 1 - Math.exp(-10*h);
      state.steer += (steer-state.steer)*k;
      state.tuck += (Math.max(0,pedal)-state.tuck)*k;
      state.brake += (Math.max(0,-pedal)-state.brake)*k;
      state.justLanded = Math.max(0,state.justLanded-h);
      integrate(h,i===0 && jump);
    }
    if (state.mounted) { pose(elapsed); showHud(); }
    return true;
  }

  CBZ.citySnowboardStep = step;
  CBZ.mountSnowboard = mount;
  CBZ.dismountSnowboard = dismount;
  CBZ.startSnowboardRun = function () { return mount({ summit: true, dirX: 0, dirZ: 1, speed: 4.2 }); };
  CBZ.snowboardState = state;

  CBZ.onAlways?.(10.7, () => {
    if (state.mounted && (CBZ.game.mode !== "city" || CBZ.game.state === "menu" || P.dead || P.driving)) dismount(true);
  });

  // Offer the same action on a phone or keyboard where there is actually
  // a run. Keep it out of town menus, and off the HUD at riding speed.
  function canStrap() {
    return !P.dead && !P.driving && !P._aircraft && !P._onLift && !P.swimming && P.grounded &&
      P.pos.y > 3 && !P._mountedAnimal && !ch.sitting && !ch.cuffed && !P.prone && !P._traversal && inSnow() && !CBZ.cityHasGun?.() && Math.abs(P.pos.y - floorAt(P.pos.x,P.pos.z)) < .4;
  }
  function wire() {
    if (!CBZ.interactions?.registerZone) return false;
    CBZ.interactions.registerZone({
      id:"snowboard-stance", kind:"snowboard", thumb:"last", near:1, radius:1, prio:-2, driving:false,
      find:()=> (state.mounted ? state.grounded && speed() < 3 : canStrap()) ? P : null,
      options:[{ id:"strap-board", thumb:true, slot:"e",
        label:()=>state.mounted ? "Unstrap" : "Snowboard",
        onSelect:()=>state.mounted ? dismount(false) : canStrap() && mount() }]
    });
    return true;
  }
  let wired = wire();
  if (!wired) CBZ.onUpdate?.(10.65,()=>{ if (!wired) wired = wire(); });

  // X is intentionally used instead of B (B already detonates explosives).
  addEventListener("keydown", function (e) {
    if ((e.key || "").toLowerCase() !== "x" || e.repeat) return;
    if (!CBZ.game || CBZ.game.mode !== "city" || CBZ.game.state !== "playing" || CBZ.cityMenuOpen || e.defaultPrevented || e.target?.isContentEditable || /^(INPUT|TEXTAREA)$/.test(e.target?.tagName)) return;
    if (state.mounted) { e.preventDefault(); dismount(false); return; }
    if (!canStrap()) return;
    e.preventDefault(); mount({ speed: 0.5 });
  });

  if (CBZ.addLandmass) CBZ.addLandmass(function (city) {
    const root = city && city.root; if (!root || CBZ.FRONTIER) return;
    const rack = new THREE.Group(); rack.name = "mount-mercy-board-rental";
    const metal = new THREE.MeshLambertMaterial({ color: 0x43505b });

    for (const x of [-1.25, 1.25]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), metal);
      post.position.set(x, 1.1, 0); rack.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.14), metal);
    bar.position.y = 1.65; rack.add(bar);
    for (let i = 0; i < 3; i++) {
      const b = createSnowboard(); b.rotation.x = Math.PI / 2;
      b.position.set(-0.72 + i * 0.72, 0.82, 0.12); rack.add(b);
    }
    const rackX = 325 + SNX, rackZ = -1272 + SNZ;
    rack.position.set(rackX, floorAt(rackX, rackZ), rackZ); root.add(rack);
    if (CBZ.interactions && CBZ.interactions.registerZone) {
      const target = { x: rackX, z: rackZ, kind: "snowboard-rental" };
      CBZ.interactions.registerZone({
        id: "mount-mercy-snowboard-rental", thumb: true, near: 3.4, kind: "snowboard-rental", radius: 4.2, prio: 24, driving: false,
        find: function (x, z) { return Math.hypot(x - target.x, z - target.z) <= 4.2 ? target : null; },
        options: [{
          id: "snowboard-lift-run", slot: "e",
          label: function () { return state.mounted ? "Return" : "Ride up"; },
          onSelect: function () { if (state.mounted) dismount(false); else CBZ.startSnowboardRun(); },
        }],
      });
    }
  }, 32);
})();

/* ============================================================
   city/snowboard.js: ONE BOARD, ON WHATEVER THE HILL IS MADE OF.

   It goes down because the slope is steeper than the ground is sticky, and it
   turns because an edge holds. Both numbers belong to the surface (WHAT IT
   RUNS ON, below; measured runs, Wolfsperger et al. 2021, for snow): a groomed
   run takes 0.055 of his weight and holds 1.2 g sideways, ice next to nothing
   of either, powder ploughs, and dry sand takes 0.35, so a dune is ridden on
   its slip face and nowhere else.

     the edge    A board stood on its edge runs round a circle of its own,
                 8 m x cos(edge). The rider can only lean as far as he goes
                 fast: over some 30 km/h the circle he can lean into is the
                 bigger one, the tail comes out, and the turn is skidded.
     the board   has a heading of its own (dirX, dirZ), and `slip` is the angle
                 from the way he travels to it. Across the travel it scrapes:
                 that is the brake, there is no other.
     the ground  is flat facets with creases between them. He feels it over
                 the length of the board, and stands on it to the millimetre.
     the air     He leaves it where the ground bends away faster than he falls
                 and his knees can follow.

   What it leaves is a line in CBZ.marks; what it throws is CBZ.hoofDirt's
   clods and a little of gpufx's dust.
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
    sunk: 0, slip: 0, skid: 0, side: 1, lean: 0, flex: 0, sw: false, swE: 0, thump: 0,
  };
  const RIDE_Y = 0.042;
  const up = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
  const basis = new THREE.Matrix4(), airEuler = new THREE.Euler(0, 0, 0, "YXZ");

  function floorAt(x, z) { return CBZ.floorAt ? (+CBZ.floorAt(x, z) || 0) : 0; }
  /* THE GROUND AS THE BOARD FEELS IT, going (dx, dz): over two metres ahead and behind and an arm's length to
     either side. -> how sharply it bends away under him, 1/m, more than 0 over a crest */
  function feel(x, z, dx, dz, out) {
    const A = 2, B = .6, h = floorAt(x, z), a = floorAt(x+dx*A, z+dz*A), b = floorAt(x-dx*A, z-dz*A),
      l = floorAt(x+dz*B, z-dx*B), r = floorAt(x-dz*B, z+dx*B), sa = (a-b)/(2*A), sb = (l-r)/(2*B);
    out.set(-(sa*dx+sb*dz), 1, -(sa*dz-sb*dx)).normalize();
    return (2*h-a-b)/(A*A)/Math.pow(1+sa*sa,1.5);
  }
  function speed() { return Math.hypot(state.vx, state.vz); }
  // Frontier's high mountains: between the patches of rock the painter draws he keeps going as on snow
  function high() { return !!CBZ.FRONTIER && P.pos.y > 230; }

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
      slip:0, side:1, lean:0, flex:0, sunk:0, sw:false, swE:0, thump:0, askX:1e9,
      cameraFree:0, camYaw:null, camPitch:null, pitch:0, dirX:0, dirZ:1, arena:CBZ.city?.arena });
    const yaw = CBZ.cam?.yaw || 0;
    setFacing(opts.dirX ?? -Math.sin(yaw), opts.dirZ ?? -Math.cos(yaw));
    const launch = opts.speed ?? 2;
    feel(P.pos.x,P.pos.z,state.dirX,state.dirZ,up);
    const slope = -(up.x*state.dirX + up.z*state.dirZ) / up.y;
    const v = launch / Math.hypot(1,slope);
    lens();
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
    if (pen >= 0) CBZ.marks?.lift?.(pen);
    hush();
    if (state.grounded && !P.driving && !P.dead && CBZ.game.mode === "city" && state.arena === CBZ.city?.arena) { P.pos.y = floorAt(P.pos.x, P.pos.z); P.vy = 0; P.grounded = true; }
    P.speed = 0;
    ch.group.rotation.set(0, Math.atan2(state.dirX,state.dirZ) + (state.sw ? Math.PI : 0), 0);
    straight(ch);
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
      const d = Math.atan2(-state.vx,-state.vz) - c.yaw;
      c.yaw += Math.atan2(Math.sin(d),Math.cos(d)) * (1-Math.exp(-5*dt));
      const pitch = Math.min(0.84,Math.max(0.08,0.22+Math.atan2(-state.vy,sp)*0.66));
      c.pitch += (pitch-c.pitch) * (1-Math.exp(-3.6*dt));
    }
    state.camYaw = c.yaw; state.camPitch = c.pitch;
  }
  // off the board: every joint back to nought
  function straight(ch) {
    if (ch.model) { ch.model.rotation.set(0,0,0); ch.model.position.set(0,0,0); }
    for (const limb of ["ll","rl","la","ra"]) {
      ch.parts?.[limb]?.rotation.set(0,0,0,"XYZ"); ch.low?.[limb]?.rotation.set(0,0,0);
      ch.parts?.[limb]?.userData?.foot?.rotation.set(0,0,0);
    }
    ch.body?.rotation.set(0,0,0); ch.neck?.rotation.set(0,0,0);
    CBZ.lockCharacterHips?.(ch);
  }
  /* HOW ONE STANDS ON IT, any body on any board: q { edge, bend, tuck, steer, squat, sand, look 1 nose first .. -1 tail first, turn }.
     The rider stands across the board. Two equal leg segments fold in opposite directions, then the ankle cancels the thigh's spread. */
  const how = { edge:0, bend:0, tuck:0, steer:0, squat:0, sand:0, look:1, turn:0 };
  function stance(ch, board, q) {
    board.rotation.z = q.edge; if (!ch.model || !ch.parts || !ch.low) return;
    const scale = ch.model.scale.y, leg = -(ch.low.ll?.position.y || -.58)*2, bend = q.bend;
    const spread = Math.asin(Math.min(.48, (.265 / scale - (ch.profile?.hipX || .13)) / (leg*Math.cos(bend))));
    ch.model.rotation.set(0, Math.PI/2, 0);
    ch.model.position.y = .036 - scale*leg*(1-Math.cos(bend)*Math.cos(spread));
    ch.model.position.x = -.045 - q.edge*.34;
    for (const s of SIDES) {
      const k = s < 0 ? "ll" : "rl", a = s < 0 ? "la" : "ra";
      ch.parts[k].rotation.set(-bend, 0, s*spread, "ZXY");
      ch.low[k].rotation.set(2*bend,0,0);
      ch.parts[k].userData.foot?.rotation.set(-bend,0,-s*spread,"XYZ");
      ch.parts[a].rotation.set(-.24-s*.42*q.steer, .08*s, -s*(.9-.48*q.tuck+.22*q.squat));
      ch.low[a].rotation.x = -.36 - .32*q.tuck;
    }
    ch.body.position.set(ch._hipCompX || 0, ch._hipCompY || 0, ch._hipCompZ || 0);
    // (his shoulders stay over the way he goes, whichever end of the board is in front)
    ch.body.rotation.set(.14+.33*q.tuck+.22*q.squat-.05*q.sand,-.52*q.look+q.turn,.08);
    CBZ.lockCharacterHips?.(ch);
    ch.neck.rotation.set(-.14-.25*q.tuck,-.84*q.look+q.turn*.6,-.04);
  }
  const SIDES = [-1,1];
  function pose(dt) {
    const sp = speed();
    // (the nose points where the board does, which is not where he is going; backwards after half a spin)
    const nose = state.sw ? -1 : 1, nx = state.dirX*nose, nz = state.dirZ*nose;
    const ease = (r) => 1-Math.exp(-r*dt);
    state.swE += ((state.sw ? 1 : 0)-state.swE)*ease(5);
    // he leans into the turn from the edge that is in the ground
    const roll = state.grounded ? state.lean*nose*.8 : 0;
    if (state.grounded) {
      forward.set(nx, -(up.x*nx + up.z*nz) / up.y, nz).normalize();
      right.crossVectors(up, forward).normalize();
      basis.makeBasis(right, up, forward);
      ch.group.quaternion.setFromRotationMatrix(basis).multiply(tip.setFromAxisAngle(AZ, roll));
      state.pitch = Math.atan2(-state.vy,Math.max(.1,sp));
    } else {
      state.pitch += (Math.atan2(-state.vy,sp)-state.pitch)*(1-Math.exp(-3.4*dt));
      airEuler.set(state.pitch, Math.atan2(nx, nz) + state.airSpin, state.steer * 0.17);
      ch.group.quaternion.setFromEuler(airEuler);
    }
    const q = how; q.edge = state.grounded ? state.lean*nose*.28 + state.brake*state.side*Math.min(.16,sp*.05)*nose : 0;
    q.tuck = state.tuck; q.steer = state.steer; q.sand = grain.sand; q.squat = Math.min(1, state.justLanded * 2.6);
    q.bend = .36 + .23*q.tuck + .21*Math.abs(q.steer) + .16*state.brake + .32*q.squat + state.flex - .06*q.sand + (!state.grounded ? .23 : 0);
    q.look = 1-2*state.swE; q.turn = Math.max(-.5,Math.min(.5,state.slip*.5))*nose;
    stance(ch,board,q);
    ch.group.position.copy(P.pos);
    // (rolled about its middle the board would dig in by half its width: it stands on the edge instead)
    if (roll) ch.group.position.addScaledVector(up, .135*Math.abs(Math.sin(roll)));
    // It lies in the snow, not on it: up to the top sheet in powder and loose sand while it is slow. Speed lifts it out again, nose first.
    const deep = state.grounded ? .036*grain.soft*Math.min(1,grain.snow+grain.sand)*(1-.65*smooth(2,10,sp)) : 0;
    state.sunk += (deep-state.sunk)*ease(6);
    if (state.sunk > .001) { ch.group.position.addScaledVector(up,-state.sunk); ch.group.quaternion.multiply(tip.setFromAxisAngle(AX,-nose*state.sunk*smooth(.4,2,sp)*1.1)); }
    P.speed = sp; P.vy = state.vy; P.grounded = state.grounded;
    chase(dt,sp);
  }

  const GRAVITY = 9.81, RAD = Math.PI/180, SIDECUT = 8;
  const tip = new THREE.Quaternion(), AZ = new THREE.Vector3(0,0,1), AX = new THREE.Vector3(1,0,0), sensed = new THREE.Vector3();
  const smooth = (a,b,v) => { v = (v-a)/(b-a); v = v<0?0:v>1?1:v; return v*v*(3-2*v); };

  /* WHAT IT RUNS ON. firm: what CBZ.surfaceAt says (snow 0 powder .. .88 groomed .. 1 ice; sand 0 the fresh slip face .. 1).
     mu: rubbing under a flat board. grip: g an edge holds sideways. skid: rubbing of a board across its way.
     dig: m/s2 of ploughing, at rest and from 8 m/s on. soft: how much there is to throw.                          */
  const SNOW = [ // firm  mu    grip  skid  dig0 dig8  soft
    [0,    .080, .75,  .60,  .90, .15, 1],
    [.45,  .070, .90,  .50,  .15, .15, .7],
    [.75,  .062, 1.05, .45,  .03, .03, .35],
    [.88,  .055, 1.20, .40,  0,   0,   .22],
    [.94,  .050, 1.05, .36,  0,   0,   .16],
    [1,    .025, .30,  .12,  0,   0,   .04],
  ], SAND = [[0, .40, .50, .70, .20, .20, 1], [1, .35, .50, .70, 0, 0, .55]], HARD = [[0, .60, .60, .70, 0, 0, 0], [1, .60, .60, .70, 0, 0, 0]];
  const grain = { kind:"snow", firm:.45, mu:.07, grip:.9, skid:.5, dig0:.15, dig8:.15, soft:.7, sand:0, snow:1 };
  // asked again every half metre
  function under() {
    const p = P.pos, L = CBZ.snowLook; if (Math.abs(p.x-state.askX) + Math.abs(p.z-state.askZ) < .5) return;
    state.askX = p.x; state.askZ = p.z;
    const s = CBZ.surfaceAt?.(p.x,p.z,p.y), run = !!L?.onRun?.(p.x,p.z), kind = run ? "snow" : s ? s.kind : CBZ.ground ? CBZ.ground.at(p.x,p.z,p.y) : "snow";
    const snow = kind === "snow" || kind === "packed" || kind === "ice" || (kind !== "sand" && high() && (kind !== "asphalt" || sensed.y < .99)), sand = !snow && kind === "sand";
    let f = s && !run ? s.firm : null;
    if (f == null) f = snow ? L ? L.firmAt(p.x,p.z,p.y,Math.acos(Math.min(1,sensed.y||1)),run) : kind === "packed" ? .88 : .45 : 1-smooth(20*RAD,30*RAD,Math.acos(Math.min(1,sensed.y||1)));
    if (kind === "packed" && !(f >= .88)) f = .88;
    const T = snow ? SNOW : sand ? SAND : HARD; let i = 0; while (i < T.length-2 && f > T[i+1][0]) i++;
    const a = T[i], b = T[i+1], t = Math.max(0,Math.min(1,(f-a[0])/(b[0]-a[0]))), g = grain;
    g.kind = snow ? "snow" : kind; g.firm = f; g.sand = sand ? 1 : 0; g.snow = snow ? 1 : 0;
    g.mu = a[1]+(b[1]-a[1])*t; g.grip = a[2]+(b[2]-a[2])*t; g.skid = a[3]+(b[3]-a[3])*t; g.dig0 = a[4]+(b[4]-a[4])*t; g.dig8 = a[5]+(b[5]-a[5])*t; g.soft = a[6]+(b[6]-a[6])*t;
  }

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

  // a horizontal direction turned to his right by a (he looks along +z and turns toward -x)
  function aim(x, z, a) { const c = Math.cos(a), n = Math.sin(a); setFacing(x*c-z*n, x*n+z*c); }
  const wrap = (a) => a - 2*Math.PI*Math.round(a/(2*Math.PI));

  /* One step on the ground. Everything is worked out in the plane of the slope: t is the way he goes, q the way to his
     left of it. */
  function slide(dt) {
    const v = state, g = grain, n = up;
    under();
    const N = GRAVITY*n.y, gx = n.x*n.y*GRAVITY, gy = -(1-n.y*n.y)*GRAVITY, gz = n.z*n.y*GRAVITY, pull = Math.sqrt(Math.max(0,1-n.y*n.y))*GRAVITY;
    let sp = Math.hypot(v.vx,v.vy,v.vz), tx, ty, tz;
    // pushing off he stands with the board the way he means to go, and it is that way it runs, whatever the slope would like
    const moving = sp > .05, shove = v.tuck > .1 && sp < 1.4 && g.snow+g.sand > 0;
    if (moving) { tx = v.vx/sp; ty = v.vy/sp; tz = v.vz/sp; }
    else if (shove) { tx = v.dirX; tz = v.dirZ; ty = -(n.x*tx+n.z*tz)/n.y; const l = Math.hypot(tx,ty,tz); tx /= l; ty /= l; tz /= l; }
    else if (pull > .05) { tx = gx/pull; ty = gy/pull; tz = gz/pull; }              // (standing: what matters is how he stands to the slope)
    else { tx = v.dirX; tz = v.dirZ; ty = 0; }
    const lx = n.y*tz-n.z*ty, lz = n.x*ty-n.y*tx;                                    // q, level parts
    const wayX = tx, wayZ = tz;
    let slip = wrap(Math.atan2(-wayX,-wayZ)-Math.atan2(-v.dirX,-v.dirZ));
    // slid back the way he came, or landed backwards: the other end leads. It has two noses.
    if (moving && Math.abs(slip) > 1.75) { v.dirX = -v.dirX; v.dirZ = -v.dirZ; v.sw = !v.sw; slip = wrap(slip+Math.PI); }
    const s = v.steer, S = Math.abs(s), dirS = s < 0 ? -1 : 1, B = v.brake;
    if (S > .15) v.side = dirS;
    // the circle of the edge, and the circle he can lean into
    const edge = S*55*RAD, kSide = smooth(0,.45,edge)/(SIDECUT*Math.cos(edge)), kLean = GRAVITY*Math.tan(Math.min(edge,50*RAD))/Math.max(.2,sp*sp);
    const k = Math.min(kSide,kLean), over = S > .02 ? Math.min(1,Math.max(0,kSide/Math.max(1e-4,kLean)-1)/2) : 0;
    let want = v.side*80*RAD*B + dirS*25*RAD*over*S*(1-B);
    const right = -(gx*lx + gz*lz + gy*(n.z*tx-n.x*tz));                              // what the slope pulls him to his right
    const hold = shove ? 1 : Math.min(1,.35+.65*S+B), face = Math.max(0,Math.cos(slip));
    // (a tail that has not come out as far as he wants it pushes nothing: only what is over that, or the wrong way, does)
    const err = slip > Math.max(0,want) ? slip-Math.max(0,want) : slip < Math.min(0,want) ? slip-Math.min(0,want) : 0;
    let a = (sp*sp*k*dirS*(S>.02?1:0) + 6*sp*Math.sin(err)*(1-B) - right*hold)*face;
    const most = g.grip*N*(1-.4*B);
    if (Math.abs(a) > most) { want += dirS*32*RAD*(1-.6*g.soft*g.snow)*S*Math.min(1,Math.abs(a)/most-1); a = a < 0 ? -most : most; }
    if (!moving && !shove) a = 0;
    const lean = Math.atan2(Math.abs(a),N), load = 1/Math.cos(Math.min(lean,1));
    v.lean += (Math.max(-40*RAD,Math.min(40*RAD,Math.atan2(a,N)))*(g.sand ? .6 : 1)-v.lean)*(1-Math.exp(-9*dt));
    // rubbing (stood across the hill he digs himself a step, the deeper the softer it is)
    const down = -ty/Math.max(.2,Math.hypot(tx,tz)), bite = Math.min(g.grip*(1+.45*g.soft),Math.max(g.skid,down+.30)), slow = 1-smooth(.4,1.6,sp);
    const across = Math.abs(Math.sin(slip)), skid = g.skid+(bite-g.skid)*Math.max(B,slow);
    const mu = g.mu + (g.sand ? .06 : g.snow ? .04 : 0)*(1-smooth(1.5,3,sp));
    const drag = (mu+skid*across)*N*load + (.0038-.0014*v.tuck)*sp*sp + g.dig8+(g.dig0-g.dig8)*Math.max(0,1-sp/8);
    let fx = gx-a*lx, fz = gz-a*lz, fy = gy-a*(n.z*tx-n.x*tz);
    const go = g.sand ? 1-smooth(1.5,2.3,sp) : sp < 1.4 ? 1 : 0;
    if (go > 0 && v.tuck > .1 && g.snow+g.sand) {                                  // a shove with the back foot (on sand he hops it along, and up the back of a dune to its brink)
      const f = (g.sand ? mu*N+1.2+Math.max(0,Math.min(4.2,-(gx*v.dirX+gz*v.dirZ))) : 2.6)*v.tuck*go; fx += v.dirX*f; fz += v.dirZ*f; fy -= (n.x*v.dirX+n.z*v.dirZ)/n.y*f;
    }
    v.vx += fx*dt; v.vy += fy*dt; v.vz += fz*dt;
    const to = Math.hypot(v.vx,v.vy,v.vz), keep = to > 0 ? Math.max(0,to-drag*dt)/to : 0;
    v.vx *= keep; v.vy *= keep; v.vz *= keep; sp = to*keep;
    // the board comes round to where the feet want it, and about freely when he hardly moves
    // (and pushed off from a stand it swings its nose down the hill by itself, where the hill is steep enough to take him)
    const free = 1-(g.sand ? smooth(1.2,3.8,sp) : smooth(.8,3,sp));
    let pivot = s*(g.sand ? 2 : 1.6)*free*dt;
    if (v.tuck > .1 && S < .2 && pull > .6*mu*N && free > 0) pivot += Math.max(-1,Math.min(1,3*wrap(Math.atan2(v.dirX,v.dirZ)-Math.atan2(n.x,n.z))))*1.8*v.tuck*free*dt;
    if (sp > .3) {
      /* AT A WALK HE TURNS BY HOPPING IT ROUND. No edge carries him there: he takes the weight off and sets the board down
         on another line, and what little way he has goes with it. (else the board was turned and dragged straight back, and on sand he never came round) */
      if (free > 0 && B < .5) {
        const c = Math.cos(pivot), n = Math.sin(pivot), x = v.vx*c-v.vz*n, z = v.vx*n+v.vz*c, y = -(up.x*x+up.z*z)/up.y, f = Math.hypot(v.vx,v.vy,v.vz)/Math.max(1e-4,Math.hypot(x,y,z));
        v.vx = x*f; v.vz = z*f; v.vy = y*f; pivot = 0;
      }
      slip += (want-slip)*(1-Math.exp(-(B > .1 ? 7 : 5)*dt)) + pivot;
      aim(v.vx,v.vz,slip);
    } else aim(v.dirX,v.dirZ,pivot);
    v.slip = sp > .3 ? slip : 0; v.skid = across;
  }

  function integrate(dt, jump) {
    const v = state, p = P.pos;
    if (v.grounded) {
      slide(dt);
      if (jump) {
        // A push away from the snow adds the same impulse on every slope,
        // including one where the rider is already falling at 20 m/s.
        v.vx += up.x*3.85; v.vz += up.z*3.85; v.vy += up.y*3.85;
        v.grounded = false; v.airT = 0; v.airSpin = 0; v.jumped = true;
        CBZ.sfx?.("jump");
      }
    }
    if (!v.grounded) {
      v.airT += dt;
      // (he winds up for a spin before he jumps. Thrown up by a bump in a turn he only begins to come round)
      v.airSpin -= v.steer*2.3*(v.jumped ? 1 : smooth(.25,.9,v.airT))*dt;
      const wind = Math.exp(-.0045*Math.hypot(v.vx,v.vy,v.vz)*dt);
      v.vx *= wind; v.vz *= wind;
      v.vy = v.vy*wind - GRAVITY*dt;
    }
    if (!travel(dt)) return;
    const floor = floorAt(p.x,p.z), sp = speed();
    const expected = p.y + v.vy*dt, gap = expected-floor-RIDE_Y;
    const bend = sp > .3 ? feel(p.x,p.z,v.vx/sp,v.vz/sp,sensed) : feel(p.x,p.z,v.dirX,v.dirZ,sensed);
    if (v.grounded && gap > 0) {
      // Over a crest: his knees come up by as much again as he falls. Past that, or off a ledge, he flies.
      const all = sp*sp+v.vy*v.vy;
      if (gap > .25 || all*bend > GRAVITY*(1+up.y)) { v.grounded = false; v.airT = dt; v.airSpin = 0; v.jumped = false; }
    }
    if (!v.grounded && gap > 0) { p.y = expected; return; }
    p.y = floor+RIDE_Y;
    v.lastGround = floor;
    const landed = !v.grounded;
    // (a hard edge in the ground is taken by the length of the board and by the knees, in a twelfth of a second)
    if (landed) up.copy(sensed); else up.lerp(sensed,1-Math.exp(-dt/.08)).normalize();
    // Contact while rising into the opposite bank is still a landing.
    // Remove the normal component, never duplicate the full downhill speed.
    const hit = Math.max(0,-(sensed.x*v.vx+sensed.y*v.vy+sensed.z*v.vz)), normal = up.x*v.vx + up.y*v.vy + up.z*v.vz;
    // (what he turned in the air is what he pays for; a slide he was in when a bump lifted him only goes on)
    if (landed) aim(v.dirX,v.dirZ,-v.airSpin);
    const across = landed ? Math.abs(Math.sin(v.airSpin))*sp : 0;
    if (hit > 11.5+2.5*grain.soft*(grain.snow+grain.sand) || across > 9.5) {
      bail(across > hit ? "sideways" : "landing",Math.max(hit,across)); return;
    }
    const was = Math.hypot(v.vx,v.vy,v.vz);
    v.vx -= up.x*normal; v.vy -= up.y*normal; v.vz -= up.z*normal;
    if (landed) {
      if (v.airT > .18) {
        v.points += Math.round(v.airT*120+Math.abs(v.airSpin)*90);
        v.bestAir = Math.max(v.bestAir,v.airT);
        v.justLanded = Math.min(.48,.12+hit*.033);
        v.thump = Math.min(1,hit/8);
        if (hit > 5) CBZ.shake?.(Math.min(.42,hit*.025));
      }
      v.grounded = true; v.airT = v.airSpin = 0;
    } else {
      // a slope that bends takes no speed away, it only points it elsewhere
      const now = Math.hypot(v.vx,v.vy,v.vz); if (now > 0 && Math.abs(normal) < .3*was) { const f = was/now; v.vx *= f; v.vy *= f; v.vz *= f; }
      v.flex += (Math.max(-.12,Math.min(.4,bend*was*was/GRAVITY*(bend < 0 ? -.10 : .16)))-v.flex)*(1-Math.exp(-7*dt));
    }
  }

  // ---- what it leaves, throws and sounds like: once a frame --------------------
  let pen = -1, clods = 0, puffs = 0;
  const smoke = { x:0, y:0, z:0, n:1, r:.22, rUp:.4, vx:0, vy:0, vz:0, vr:.5, life:1.2, lifeR:.3, size:.4, grow:2, color:0xeef2f6, op:.2, drag:1.2, buoy:.05 };
  function trail(dt) {
    const v = state, g = grain, sp = speed(), M = CBZ.marks;
    if (!v.grounded || !(g.snow || g.sand)) { if (pen >= 0) M?.lift?.(pen); clods = Math.min(clods,0); return; }
    if (sp < .1) return;
    const tx = v.vx/sp, tz = v.vz/sp, x = P.pos.x, z = P.pos.z, y = P.pos.y-RIDE_Y, turn = v.lean, T = Math.min(1,Math.abs(turn)/.45), into = turn < 0 ? -1 : 1;
    const at = (dx,dz) => y-(up.x*dx+up.z*dz)/up.y;
    if (M?.line) {
      if (pen < 0) pen = M.slot(0);
      // the working edge alone in a clean turn, the whole base when he runs flat, a scraped band when he slides
      const carve = g.sand ? .30 : g.firm < .45 ? .35-.47*g.firm : g.firm < .88 ? .14-.186*(g.firm-.45) : .06;
      const flat = carve+(Math.max(.28,carve)-carve)*(1-T), slid = smooth(.09,.26,v.skid), w = flat+(1.5*v.skid+.25-flat)*slid, inside = .12*T*(1-slid)*into, dx = -tz*inside, dz = tx*inside;
      const down = M.line(pen,"board",x+dx,at(dx,dz),z+dz,Math.atan2(v.vx,v.vz),w,v.thump ? 1.6 : .55+.45*Math.max(T,slid),-into*Math.max(T*.6,slid)*(Math.abs(turn) > .06 || slid > .2 ? 1 : 0),0);
      if (down == null) pen = -1;                                                     // (somebody else has that pen: a new one, next frame)
    }
    // Out of the outside of the turn, up and along. A clean carve on a groomed run throws nothing.
    const cut = Math.max(0,v.skid-(g.firm > .8 && g.snow ? .10 : 0)) + (g.soft > .5 ? .10*T+.02 : 0) + (v.thump ? .5 : 0), amount = Math.min(1,cut*sp*g.soft*.32+(g.firm > .97 ? v.skid*sp*.02 : 0));
    clods = Math.min(2,clods+dt*30); puffs = Math.min(1.5,puffs+dt*12);
    const out = Math.abs(v.slip) > .12 ? (v.slip > 0 ? 1 : -1) : into, ox = tz*out, oz = -tx*out, fore = .25+.6*v.skid;      // (outward: away from the side the nose has gone to)
    if (amount > .03 && clods >= 1 && CBZ.hoofDirt?.fling) {
      clods -= 1; const u = sp*(.34+.2*amount), dx = ox*.16, dz = oz*.16, long = (((x*7.13+z*3.71)%1+1)%1-.5)*1.2, hx = v.dirX*long, hz = v.dirZ*long;
      CBZ.hoofDirt.fling(g.kind,x+dx+hx,at(dx+hx,dz+hz)+.03,z+dz+hz,(ox*.8+tx*fore)*u,(g.sand ? .5+u*.16 : .9+u*(.18+.24*g.soft)),(oz*.8+tz*fore)*u,.5+u*.22,3+Math.round(7*amount),g.firm > .97 ? .35 : g.sand ? .7 : .6+.7*g.soft);
    }
    // what is fine enough hangs behind him: powder a man high, sand only where a wind takes it
    const powder = g.snow*smooth(.25,.8,g.soft)*amount, W = CBZ.weatherWind?.(), dusty = g.sand*amount*smooth(5,9,W?.speed || 0);
    if (powder+dusty > .06 && puffs >= 1 && CBZ.gpuParticles?.emit) {
      puffs -= 1; const o = smoke, u = sp*.32;
      o.x = x+ox*.3; o.y = at(ox*.3,oz*.3)+.18; o.z = z+oz*.3; o.vx = (ox*.7+tx*.8)*u; o.vz = (oz*.7+tz*.8)*u;
      o.wet = !!g.snow;                                                                     // (else gpufx takes it for crushed stone and greys it)
      if (g.snow) { o.vy = 1.1+1.5*powder; o.life = 1.3; o.size = .35; o.grow = 1.3+1.2*powder; o.color = 0xeef2f6; o.op = .10+.20*powder; }
      else { o.vy = .25; o.life = .9; o.size = .25; o.grow = 1.1; o.color = 0xcfae82; o.op = .10*dusty; }
      CBZ.gpuParticles.emit("dust",o);
    }
    v.thump = 0;
  }
  /* One loop of noise through one filter. It is made at the first ride and rests between them. */
  let voice = null;
  function hush() { if (voice) voice.gain.gain.setTargetAtTime(0,voice.ctx.currentTime,.05); }
  function hiss() {
    const ctx = CBZ.getAudioCtx?.(), bus = CBZ.audioLoopBus?.(); if (!ctx || !bus || ctx.state !== "running") return;
    if (!voice) {
      const n = ctx.sampleRate*2|0, b = ctx.createBuffer(1,n,ctx.sampleRate), d = b.getChannelData(0); let r = 90210, low = 0;
      for (let i=0;i<n;i++) { r = Math.imul(r,1664525)+1013904223|0; const w = r/2147483648; low += (w-low)*.35; d[i] = (.55*w+.8*low)*Math.min(1,i/400,(n-i)/400); }
      const src = ctx.createBufferSource(), hi = ctx.createBiquadFilter(), body = ctx.createBiquadFilter(), gain = ctx.createGain();
      src.buffer = b; src.loop = true; hi.type = "highpass"; body.type = "bandpass"; gain.gain.value = 0;
      src.connect(hi); hi.connect(body); body.connect(gain); gain.connect(bus); src.start(); voice = {ctx,src,hi,body,gain};
    }
    voice.told = performance.now();
    const v = state, g = grain, sp = speed(), t = ctx.currentTime, on = v.grounded && (g.snow || g.sand || sp > .3) ? 1 : 0, edge = Math.max(v.skid,Math.min(1,Math.abs(v.lean)*.7)), fast = Math.min(1,sp/18);
    //             hush of powder ............ scrape of a groomed run ......... rattle of ice;  dry sand hisses high and thin
    const hard = g.sand ? 0 : g.snow ? g.firm : 1, f = g.sand ? 3600+1500*fast : 520+900*hard*hard+(700+2200*hard)*edge+500*fast, q = g.sand ? .45 : .4+.9*smooth(.9,1,hard)+.5*hard*edge;
    let vol = on*Math.pow(fast,.8)*(.05+(g.sand ? .16 : .06+.20*hard)*edge); if (g.snow && g.firm > .96) vol *= .75+.45*Math.sin(t*61)*Math.sin(t*23);
    voice.body.frequency.setTargetAtTime(f,t,.05); voice.body.Q.setTargetAtTime(q,t,.08); voice.hi.frequency.setTargetAtTime(g.sand ? 1700 : 120+500*hard,t,.08); voice.gain.gain.setTargetAtTime(Math.max(0,vol),t,on ? .04 : .02);
  }
  // six degrees more of the world at 45 mph: the camera asks a ride for its lens (systems/camera.js), and eases to it itself
  function lens() {
    const was = CBZ.cityRideFov; if (was?._board) return;
    const f = CBZ.cityRideFov = (base) => Math.max(was ? +was(base) || 0 : 0, state.mounted && base > 20 ? base+6*smooth(5,20,speed()) : 0); f._board = true;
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
    if (state.mounted) { trail(elapsed); hiss(); pose(elapsed); showHud(); }
    return true;
  }

  /* SOMEBODY ELSE ON HIS (net/netactors.js). He says how he stands on it, five small numbers beside where he is; the slope under
     him, the line he draws and what flies off it are worked out here from the ground everybody has. */
  const r2 = (v) => Math.round(v*100)/100, tell = [0,0,0,0,0];
  function said() {
    if (!state.mounted) return null;
    tell[0] = r2(state.lean); tell[1] = r2(state.steer); tell[2] = r2(state.tuck-state.brake); tell[3] = state.grounded ? 0 : 1; tell[4] = state.sw ? 1 : 0; return tell.slice();
  }
  function facing() { return Math.atan2(state.dirX,state.dirZ) + (state.sw ? Math.PI : 0) + (state.grounded ? 0 : state.airSpin); }
  const oUp = new THREE.Vector3(), oF = new THREE.Vector3(), oR = new THREE.Vector3(), oM = new THREE.Matrix4(), oq = { edge:0, bend:0, tuck:0, steer:0, squat:0, sand:0, look:1, turn:0 };
  function other(R, s, sb, dt) {
    const ch = R.ch; let O = R.board;
    if (!O || O.ch !== ch) { O = R.board = { ch, mesh:createSnowboard(), up:new THREE.Vector3(0,1,0), lean:0, steer:0, tuck:0, look:1, vx:0, vz:0, x:s.x, z:s.z, y:s.y, vy:0, pitch:0, pen:-1, clods:0, soft:.5 }; ch.group.add(O.mesh); ch.airPose = ch.landPose = null; }
    const e = 1-Math.exp(-12*dt), d = Math.max(dt,.004), nose = sb[4] ? -1 : 1, fly = !!sb[3];
    O.lean += (sb[0]-O.lean)*e; O.steer += (sb[1]-O.steer)*e; O.tuck += (sb[2]-O.tuck)*e; O.look += ((sb[4] ? -1 : 1)-O.look)*(1-Math.exp(-5*dt));
    if (Math.abs(s.x-O.x)+Math.abs(s.z-O.z) < 6) { O.vx += ((s.x-O.x)/d-O.vx)*e; O.vz += ((s.z-O.z)/d-O.vz)*e; O.vy += ((s.y-O.y)/d-O.vy)*e; } O.x = s.x; O.z = s.z; O.y = s.y;
    const sp = Math.hypot(O.vx,O.vz), hx = Math.sin(s.h), hz = Math.cos(s.h), cam = CBZ.camera?.position, near = !cam || cam.distanceToSquared(ch.group.position) < 90*90;
    if (near) feel(s.x,s.z,hx,hz,oUp); else oUp.set(0,1,0);
    if (fly) { O.pitch += (Math.atan2(-O.vy,Math.max(1,sp))*nose-O.pitch)*(1-Math.exp(-3.4*dt)); airEuler.set(O.pitch,s.h,O.steer*.17); ch.group.quaternion.setFromEuler(airEuler); O.up.copy(oUp); }
    else {
      O.up.lerp(oUp,1-Math.exp(-dt/.08)).normalize(); O.pitch = 0;
      oF.set(hx,-(O.up.x*hx+O.up.z*hz)/O.up.y,hz).normalize(); oR.crossVectors(O.up,oF).normalize(); const roll = O.lean*nose*.8;
      ch.group.quaternion.setFromRotationMatrix(oM.makeBasis(oR,O.up,oF)).multiply(tip.setFromAxisAngle(AZ,roll)); ch.group.position.addScaledVector(O.up,.135*Math.abs(Math.sin(roll))-.02*O.soft);
    }
    const q = oq, tuck = Math.max(0,O.tuck), brake = Math.max(0,-O.tuck); q.edge = fly ? 0 : O.lean*nose*.28; q.tuck = tuck; q.steer = O.steer; q.look = O.look;
    q.bend = .36+.23*tuck+.21*Math.abs(O.steer)+.16*brake+(fly ? .23 : 0); stance(ch,O.mesh,q);
    // his line and his spray: the same as ours, as far as they are seen
    const M = CBZ.marks, on = !fly && near && sp > .3 ? CBZ.ground?.lying(CBZ.ground.at(s.x,s.z,s.y)) : null, kind = on === "packed" || on === "ice" ? "snow" : on;
    if (kind !== "snow" && kind !== "sand") { if (O.pen >= 0) M?.lift?.(O.pen); O.clods = 0; return; }
    const f = CBZ.surfaceAt?.(s.x,s.z,s.y), firm = f ? f.firm : .45, T = Math.min(1,Math.abs(O.lean)/.45), into = O.lean < 0 ? -1 : 1, tx = O.vx/sp, tz = O.vz/sp, skid = Math.min(1,Math.abs(hx*tz-hz*tx)), slid = smooth(.09,.26,skid);
    O.soft = kind === "sand" ? 1-.45*firm : 1-.85*firm; const w = .30+(.12-.30)*T*smooth(.4,.9,kind === "sand" ? 0 : firm)+1.2*skid*slid;
    if (M?.line) { if (O.pen < 0) O.pen = M.slot(1); if (O.pen >= 0 && M.line(O.pen,"board",s.x,s.y-RIDE_Y,s.z,Math.atan2(tx,tz),w,.55+.45*Math.max(T,slid),-into*Math.max(T*.6,slid)*(T > .13 || slid > .2 ? 1 : 0),1) == null) O.pen = -1; }
    const much = Math.min(1,(skid+(O.soft > .5 ? .10*T+.02 : 0))*sp*O.soft*.32); O.clods = Math.min(1.5,O.clods+dt*12);
    if (much > .05 && O.clods >= 1 && CBZ.hoofDirt?.fling) { O.clods -= 1; const ox = -tz*into, oz = tx*into, u = sp*(.34+.2*much); CBZ.hoofDirt.fling(kind,s.x+ox*.16,s.y,s.z+oz*.16,(ox*.8+tx*.4)*u,.7+u*.3,(oz*.8+tz*.4)*u,.5+u*.22,3+Math.round(6*much),.8); }
  }
  function otherOff(R) {
    const O = R.board; if (!O) return; R.board = null; if (O.pen >= 0) CBZ.marks?.lift?.(O.pen);
    O.ch.group.remove(O.mesh); O.ch.group.rotation.set(0,O.ch.group.rotation.y,0); straight(O.ch);
  }
  CBZ.snowboardNet = { said, facing, ride:other, off:otherOff };
  CBZ.citySnowboardStep = step;
  CBZ.mountSnowboard = mount;
  CBZ.dismountSnowboard = dismount;
  CBZ.startSnowboardRun = function () { if (CBZ.heldItem && !out()) CBZ.inventory?.selectKind("board"); board.position.set(0,0,0); board.rotation.set(0,0,0); return mount({ summit: true, dirX: 0, dirZ: 1, speed: 4.2 }); };
  CBZ.snowboardState = state;

  /* THE BOARD IS A THING OF HIS (owner, 2026-12-27: "just a board you can buy and equip like a gun"). It has its cell on the
     bar beside the guns and the bat; systems/helditems.js says whether it is out. Out, and snow or sand under him: he is on it.
     Out anywhere else: under his arm. Put away, or a gun in its place: off it. Nobody asks him anything. */
  const out = () => CBZ.heldItem?.current() === "board";
  // is what he stands on something a board runs on (never a floor, a road or a yard, whatever the country is called)
  function runs() {
    const p = P.pos; if (CBZ.snowLook?.onRun?.(p.x,p.z)) return true;
    const G = CBZ.ground, k = G ? G.lying(G.at(p.x,p.z,p.y)) : null;
    return (k === "sand" || k === "snow" || k === "packed" || k === "ice") && !G.built?.(p.x,p.z,p.y);
  }
  let wait = 0, idle = 0, carried = false;
  function stow() { if (carried) { carried = false; board.visible = false; } }
  function follow(dt) {
    if (voice?.told && performance.now()-voice.told > 250) { voice.told = 0; hush(); }      // (a menu stops the ride and not the clock of the sound)
    const city = CBZ.game.mode === "city" && CBZ.game.state !== "menu";
    if (state.mounted) {
      if (!city || P.dead || P.driving) { dismount(true); return; }
      if (!out()) {                                                                        // put away: a step down, or at speed a tumble
        const {vx,vz} = state, sp = Math.hypot(vx,vz); dismount(true);
        if (sp > 8 && CBZ.city?.playerActor) CBZ.body?.fling(CBZ.city.playerActor,{dir:{x:vx,z:vz},force:Math.min(7,sp*.4),up:1});
        return;
      }
      // run out onto a road or a floor: when it has stopped he picks it up
      idle = state.grounded && speed() < .8 && !runs() ? idle+dt : 0;
      if (idle > .35) { dismount(true); wait = .6; }
      return;
    }
    idle = 0;
    if (!city || !out() || P.dead || P.driving || P._aircraft || P._mountedAnimal || P.swimming) { stow(); wait = Math.max(wait,.25); return; }
    if (P._ragSlot != null || CBZ.body?.busy?.(CBZ.city?.playerActor)) wait = .7;           // (thrown off: on his feet first)
    else wait = Math.max(0,wait-dt);
    if (!wait && CBZ.game.state === "playing" && P.grounded && Math.abs(P.pos.y-floorAt(P.pos.x,P.pos.z)) < .4 && runs()) {
      const sp = Math.min(4,Math.abs(P.speed || 0)), yaw = ch.group.rotation.y;
      board.position.set(0,0,0); board.rotation.set(0,0,0);
      if (mount(sp > .5 ? {speed:sp,dirX:Math.sin(yaw),dirZ:Math.cos(yaw)} : {speed:0})) { carried = false; return; }
      wait = .3;
    }
    // under his arm on its edge, the bindings out
    carried = board.visible = true;
    board.position.set(-.33,.90,.06); board.rotation.set(.10,0,Math.PI/2);
  }
  CBZ.onAlways?.(10.7,follow);
  const grab = new THREE.Vector3();
  CBZ.onAlways?.(51.95,() => {                                                             // (after his walk has posed him)
    if (!carried || !board.visible || ch.sitting || CBZ.fps?.active || !CBZ.charArmTo) return;
    const yaw = ch.group.rotation.y, bx = Math.sin(yaw), bz = Math.cos(yaw), p = P.pos;
    grab.set(p.x-bz*.38+bx*.10,p.y+.77,p.z+bx*.38+bz*.10);
    CBZ.charArmTo.rest?.(ch,"r",0); CBZ.charArmTo(ch,grab,"r",1); ch.setHandPose?.("r","grip");
  });
  // off a rack: the money, the board, and it is out
  const NAME = "Snowboard";
  CBZ.snowboardOwned = () => ((CBZ.game.cityInv || {})[NAME] | 0) > 0;
  CBZ.snowboardPrice = () => CBZ.cityEcon?.ITEMS?.[NAME]?.value || 320;      // (a rack has a price tag, not a market)
  CBZ.buySnowboard = function () {
    if (CBZ.snowboardOwned()) return false;
    const price = CBZ.snowboardPrice(); if (!CBZ.city?.spend?.(price)) { CBZ.city?.note?.("The board is $"+price+".",2); return false; }
    CBZ.sfx?.("coin"); CBZ.cityEcon.add(NAME,1); if (!out()) CBZ.inventory?.selectKind("board"); return true;
  };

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
        find: function (x, z) { return !state.mounted && Math.hypot(x - target.x, z - target.z) <= 4.2 ? target : null; },
        options: [{
          id: "snowboard-lift-run", slot: "e",
          label: function () { return CBZ.snowboardOwned() ? "Ride up" : "Buy $" + CBZ.snowboardPrice(); },
          onSelect: function () { if (CBZ.snowboardOwned()) CBZ.startSnowboardRun(); else CBZ.buySnowboard(); },
        }],
      });
    }
  }, 32);
})();

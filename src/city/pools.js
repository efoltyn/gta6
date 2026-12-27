// A pool is a local water column. It must never change the coast, navigation
// or water level for a room below it. The rendered plane owns its transform.
(function () {
  "use strict";
  const C = window.CBZ, T = window.THREE;
  const pools = new Set();
  const rectangle = new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const circle = new T.CircleGeometry(.5,48).rotateX(-Math.PI/2);
  let seq = 0, occupied = null;

  // A ship is a clone of its template, and a clone keeps neither its draw hooks
  // nor its place in the list: it gets a pool of its own when it is first drawn.
  class Water extends T.Mesh {
    copy(o, deep) {
      super.copy(o, deep);
      if (o.pool) bind(this, Object.assign({}, o.pool, {copy:true}));
      return this;
    }
  }
  function add(parent, kind, x, y, z, w, d, depth, round=false) {
    const mesh = new Water(round ? circle : rectangle, C.waterPoolMaterial());
    mesh.name = "water-" + kind;
    mesh.userData.dynamic = true; // preserve the local frame through static batching
    mesh.scale.set(w,1,d);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    const p = bind(mesh, {kind, round, depth, a:w/2, b:d/2});
    pools.add(p);
    mesh.addEventListener("removed",()=>pools.delete(p));
    mesh.addEventListener("added",()=>pools.add(p));
    return p;
  }
  function bind(mesh, p) {
    p.id=++seq; p.mesh=mesh; p.hit=new T.Vector4(0,0,-100,0); mesh.pool=p;
    const w=p.a*2, d=p.b*2, round=p.round, kind=p.kind, depth=p.depth;
    mesh.onBeforeRender = function (_,scene,camera,geometry,material) {
      const u=material.uniforms;
      if (p.copy) pools.add(p);
      if (occupied===p && material===mesh.material) refractPlayer(camera);
      u.uPoolSize.value.set(w,d,round?(kind==="pond"?2:1):p.steps?-p.steps:0);
      if (swimmer===p && occupied===p) {
        const pos=C.player.pos;
        u.uSwimmer.value=target.texture;
        u.uSwimmerPos.value.set(pos.x,pos.z,Math.max(.18,p.y-pos.y-.95));
      } else u.uSwimmerPos.value.z=-1;
      material.uniforms.uPoolDepth.value = depth;
      material.uniforms.uPoolHit.value.copy(p.hit);
      material.uniformsNeedUpdate = true;
    };
    mesh.onAfterRender = function () {
      mesh.material.uniforms.uPoolSize.value.set(0,0,0);
      mesh.material.uniforms.uPoolDepth.value=1.6;
      mesh.material.uniforms.uPoolHit.value.w=0;
      mesh.material.uniforms.uSwimmerPos.value.z=-1;
    };
    return p;
  }
  function sync(p) {
    const m = p.mesh;
    for (let o=m;o;o=o.parent) {
      if (!o.visible) return false;
      if (o===C.scene) break;
      if (!o.parent) { if (p.copy) pools.delete(p); return false; }   // (a ship that is gone)
    }
    m.updateWorldMatrix(true,false);
    const e=m.matrixWorld.elements;
    p.x=e[12]; p.y=e[13]; p.z=e[14];
    const n=Math.hypot(e[0],e[2]) || 1;
    p.ux=e[0]/n; p.uz=e[2]/n;
    return true;
  }
  function at(pos, active, above=.38) {
    for (const p of pools) {
      if (!sync(p)) continue;
      const dy=pos.y-p.y, dx=pos.x-p.x, dz=pos.z-p.z;
      const inside=active===p;
      if (dy>above || dy < -(inside ? p.depth+.25 : .95)) continue;
      const u=dx*p.ux+dz*p.uz, v=dz*p.ux-dx*p.uz;
      const pad=inside ? .45 : 0;
      if (p.round ? Math.hypot(u,v)<=p.a+pad : Math.abs(u)<=p.a+pad && Math.abs(v)<=p.b+pad) return p;
    }
    return null;
  }
  // Resolve in the basin's axes, including yards rotated onto diagonal roads.
  // Return the nearest point on the deck only within arm's reach.
  function edge(p,pos) {
    const dx=pos.x-p.x, dz=pos.z-p.z;
    let u=dx*p.ux+dz*p.uz, v=dz*p.ux-dx*p.uz;
    let du=0,dv=0, gap;
    if (p.round) {
      const r=Math.hypot(u,v);
      if (!r) return null;
      du=u/r; dv=v/r; gap=p.a-r;
    } else {
      const a=p.a-Math.abs(u), b=p.b-Math.abs(v);
      if (a<b) du=u<0?-1:1; else dv=v<0?-1:1;
      gap=Math.min(a,b);
      u=Math.max(.24-p.a,Math.min(p.a-.24,u));
      v=Math.max(.24-p.b,Math.min(p.b-.24,v));
    }
    const nx=du*p.ux-dv*p.uz, nz=du*p.uz+dv*p.ux;
    if (p.round && gap<.24) { u-=du*(.24-gap); v-=dv*(.24-gap); }
    pos.x=p.x+u*p.ux-v*p.uz; pos.z=p.z+u*p.uz+v*p.ux;
    if (gap>1.05) return null;
    const reach=Math.max(.24,gap)+.56;
    return {x:pos.x+nx*reach, z:pos.z+nz*reach, y:p.y};
  }
  // Moving platforms carry standing passengers only. A swimmer instead
  // keeps a local anchor while the yacht translates, heaves and turns.
  function occupy(p) {
    occupied=p;
    if (!p || p.kind!=="yacht") return;
    const pos=C.player.pos, dx=pos.x-p.x, dz=pos.z-p.z;
    p.anchorU=dx*p.ux+dz*p.uz;
    p.anchorV=dz*p.ux-dx*p.uz;
    p.anchorY=p.y;
  }
  function carry(p,x,z) {
    if (p!==occupied || !sync(p)) return null;
    const dx=p.x+p.anchorU*p.ux-p.anchorV*p.uz-x;
    const dz=p.z+p.anchorU*p.uz+p.anchorV*p.ux-z;
    if (Math.hypot(dx,dz)>6) return null;
    return {dx,dz,dy:p.y-p.anchorY};
  }
  function ripple(p,x,z,strength) {
    p.hit.set(x,z,C.waterClock(),strength);
    if (C.waterEmit && strength>.08) {
      const n=Math.ceil(strength*48);
      for (let i=0;i<n;i++) {
        const angle=i*2.4, speed=.6+(i%4)*.24;
        C.waterEmit({x,y:p.y+.04,z,vx:Math.cos(angle)*speed,vz:Math.sin(angle)*speed,
          vy:1+strength*5+(i%3)*.36,size:.055+strength*.08,ttl:.32,alpha:.86,grow:-.08});
      }
    }
  }
  // The city floor continues under a basin (and the floor below a spa
  // must remain intact). Render just the submerged part of the live rig
  // into a small top-down refraction map, once for the occupied pool.
  let view, target, swimmer, rigScene;
  const clearColor = new T.Color();
  function refractPlayer(camera) {
    swimmer=null;
    const state=C.citySwimState && C.citySwimState();
    const rig=C.playerChar && C.playerChar.group, r=C.renderer;
    if (!state || !state.pool || !rig || !r || !C.player) return;
    const pos=C.player.pos;
    const basin=occupied;
    if (!basin) return;
    if (!view) {
      view=new T.OrthographicCamera(-1.7,1.7,1.7,-1.7,3,7);
      view.rotation.x=-Math.PI/2;
      target=new T.WebGLRenderTarget(192,192);
      rigScene=new T.Scene();
      rigScene.add(new T.HemisphereLight(0xffffff,0x7fd7f0,2));
      const sun=new T.DirectionalLight(0xffffff,1.6);
      sun.position.set(1,3,1); rigScene.add(sun);
    }
    view.position.set(pos.x,basin.y+3,pos.z);
    // Oblique orthographic projection along the refracted view ray. Keep the
    // near clip horizontal at the waterline so the two halves meet exactly.
    const dx=pos.x-camera.position.x, dz=pos.z-camera.position.z;
    const h=Math.max(.1,camera.position.y-basin.y);
    const slope=.75/Math.sqrt(h*h+(1-.75*.75)*(dx*dx+dz*dz));
    const m=view.projectionMatrix.elements;
    m[8]=dx*slope/1.7; m[9]=-dz*slope/1.7;
    m[12]=3*m[8]; m[13]=3*m[9];
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    const old=r.getRenderTarget(), alpha=r.getClearAlpha(), auto=r.autoClear;
    const wasVisible=rig.visible;
    rig.visible=true;
    r.getClearColor(clearColor);
    // Borrow the rig for this pass only. Keep its parent and world frame.
    rigScene.children.push(rig);
    try {
      r.setRenderTarget(target); r.setClearColor(0,0); r.autoClear=true;
      r.render(rigScene,view);
      swimmer=basin;
    } finally {
      rigScene.children.pop();
      rig.visible=wasVisible;
      r.setRenderTarget(old); r.setClearColor(clearColor,alpha); r.autoClear=auto;
    }
  }
  if (C.streamBusHook) C.streamBusHook({
    mark:()=>seq, since:id=>Array.from(pools).filter(p=>p.id>id),
    drop:items=>items.forEach(p=>pools.delete(p))
  });
  C.cityPools={add,at,edge,ripple,occupy,carry,
    eyeDepth:pos=>occupied && at(pos,occupied)===occupied ? occupied.y-pos.y : -1,
    reset:()=>{pools.clear(); occupied=swimmer=null;},list:()=>Array.from(pools).filter(sync),all:()=>Array.from(pools)};
})();

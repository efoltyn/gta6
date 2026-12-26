// Synthetic host messages drive the actual guest rigs in a fixed city scene.
async function stage(input) {
  const C = window.CBZ, T = window.THREE;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  if (!window.__netCast) {
    C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const until = performance.now() + 140000;
    while (C.game.state !== "playing" || !C.city?.arena?.root || C.cardUp) {
      if (performance.now() > until) return { ok: false, err: "City did not start" };
      if (C.bootComplete && C.game.state !== "playing") {
        document.querySelector('[data-mode="city"]')?.click();
        document.getElementById("playBtn")?.click();
      }
      await wait(250);
    }
    window.requestAnimationFrame = () => 0;
    await wait(500);
    const canvas = C.renderer.domElement;
    for (const el of document.body.children) if (!el.contains(canvas)) el.style.visibility = "hidden";
    const pos = C.player.pos;
    window.__netCast = { x: pos.x, y: pos.y + 30, z: pos.z };
    const {x,y,z} = window.__netCast;
    const back = new T.Mesh(new T.BoxGeometry(12, 8, .2), new T.MeshBasicMaterial({ color: 0x536174 }));
    back.position.set(x, y+1, z-2); C.scene.add(back);
    const floor = new T.Mesh(new T.BoxGeometry(12,.2,10), new T.MeshBasicMaterial({ color: 0x323942 }));
    floor.position.set(x,y-.1,z); C.scene.add(floor);
    const n = C.net;
    n.active = true; n.id = 2; n.hostId = 1;
    const peds = [0x883827,0x305991,0x1a774d].map((o,i)=>({i:800+i,o,s:0xbf8862,nm:"Guest "+i}));
    for (const f of n._evHandlers.meta) f({ peds });
  }
  const n = C.net;
  const { x,y,z } = window.__netCast, sub = input.subject;
  const cam = C.camera, r = C.renderer;
  cam.fov = 33; cam.aspect = r.domElement.width/r.domElement.height;
  cam.position.set(x + sub.side, y+1.36, z+4.9);
  cam.lookAt(x,y+.95,z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const pd = [0,1,2].map(i=>[800+i,x+(i-1)*1.28,z,0,sub.speed,0,100,y]);
  for (const fn of n._handlers.world) fn({ t:"world", id:1, n:performance.now(), pd, cp:[], cr:[] });
  const move = C.always.find(a=>a.order===46.3).fn;
  const pool = C.always.find(a=>a.order===96 && a.fn.toString().includes("PED_INSTANCED"));
  const render = () => r.render(C.scene,cam);
  // Gait measures actual displacement. Drive the received tracks through
  // one stride at 60 Hz and end at the same marked position on both builds.
  for (let i=0;i<24;i++) {
    for (const actor of C.netPuppetTargets([])) {
      const x0 = x+(actor.nid-801)*1.28;
      actor.way.clear();
      actor.way.push(performance.now(), {x:x0, y, z:z+(i-23)*sub.speed/60, h:0, s:sub.speed});
    }
    C._matrixOwnStamp++; C.now+=1000/60;
    move(1/60); pool.fn(1/60);
    if (i===5 || i===14) render();
  }
  render();
  const actors = C.netPuppetTargets([]);
  const metrics = { actors: actors.length, bad: C.pedInstanceMatrixCheck().mismatched };
  window.__cbzVisualCompare = { render, metrics:()=>metrics };
  return {ok:actors.length===3, metrics};
}
export default {
  id:"network-pedestrians", title:"Multiplayer pedestrian rendering",
  description:"Three guest-side pedestrians built from host snapshots at rest and in motion.",
  viewport:{width:1000,height:600}, readyExpression:"window.THREE && window.CBZ && CBZ.CONFIG && CBZ.game",
  urlParams:{mode:"city",seed:90210}, stageTimeoutMs:180000,
  metrics:{actors:{label:"Pedestrians"},bad:{label:"Mismatched matrices"}},
  subjects:[{id:"idle",label:"Standing",speed:0,side:0},{id:"walk",label:"Walking",speed:2,side:1.4},{id:"run",label:"Running",speed:6,side:-1.4}],stage
};

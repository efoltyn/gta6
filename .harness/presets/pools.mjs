const labels={yard:"Ivory Ridge · Treading water",dive:"Ivory Ridge · Dive",edge:"Ivory Ridge · Climb out",finca:"La Finca · Courtyard",cliffhouse:"Cliff House · Infinity pool",indoor:"The Spire · Pool floor"};
const subjects=Object.keys(labels).map(id=>({id,shot:id,label:labels[id],focus:"Gang City · Seed 90210"}));
async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = (keepCanvasOnly) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__pzsOverlay") continue;
      child.style.visibility = keepCanvasOnly ? "hidden" : "";
    }
  };

  let S = window.__pzsSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);
    for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30);
    CBZ.game.cash = 50000000;
    CBZ.game.cityBank = 50000000;
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (_) {} }
    await wait(200);

    const overlay = document.createElement("div");
    overlay.id = "__pzsOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__pzsSeq = { overlay };
  }

  CBZ.game.cash = 50000000;
  CBZ.game.cityBank = 50000000;
  const A = CBZ.city.arena;
  const ref = ((A && A.shopLots) || [])[0] || { cx: 0, cz: 0 };
  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set((ref.cx || 0) + 18, 0.2, (ref.cz || 0) + 18);
    if (CBZ.cam) { CBZ.cam.yaw = 0.6; CBZ.cam.pitch = -0.05; }
  }


  const subject = input.subject;
  const facts = {};
  const Ap = CBZ.phoneApps;


  if (CBZ.phoneClose) { try { CBZ.phoneClose(); } catch (_) {} }

  const id = subject.id;
  const P=CBZ.player;
  const tick=n=>{for(let k=0;k<n;k++) CBZ.stepSim(1/30);};
  const yard=A.lots.find(l=>l.outskirtsId==="outer_0").yard;
  const pa=-yard.lotA/2+3.25;
  let x=yard.cx+yard.tx*yard.t*.4+yard.nx*pa, z=yard.cz+yard.tz*yard.t*.4+yard.nz*pa, y=.108;
  let nx=yard.nx,nz=yard.nz,range=4.3;
  if(id==="finca"||id==="cliffhouse"){
    const site=CBZ.govComplexes.find(s=>s.id===id);
    x=site.cx+(id==="finca"?8:0);z=site.cz+(id==="finca"?-2:2);
    y=id==="finca"?.14:1.84; nx=0;nz=1;range=9;
  } else if(id==="indoor") {
    const b=CBZ.cityMegaTower().lot.building;
    x=b.ox;z=b.oz;y=(b.storeys-(b.execOffice?3:2))*3.2+.105;
    nx=0;nz=1;range=4;
  }
  P.pos.set(x,y+.04,z);P.vy=0;
  tick(30);
  if(id==="dive") { CBZ.keys.c=true;tick(23);CBZ.keys.c=false; }
  if(id==="edge") {
    P.pos.set(x+yard.tx*3.4,y,z+yard.tz*3.4);tick(80);
    facts.offered=CBZ.citySwimState().climb;
    CBZ.citySwimClimbOut(); tick(5);
    x+=yard.tx*2;z+=yard.tz*2;
  }
  const state=CBZ.citySwimState();
  facts.pool=state.pool||"none";facts.swimming=state.swimming;facts.under=state.headUnder;
  facts.feet=P.pos.y.toFixed(2); facts.level=y.toFixed(2);
  facts.xz=[P.pos.x.toFixed(1),P.pos.z.toFixed(1)];
  CBZ.camera.position.set(x+nx*range+nz*range*.4,y+(id==="indoor"?1.9:range*.78),z+nz*range-nx*range*.4);
  CBZ.camera.lookAt(x,y,z);
  await wait(350);
  const camera = CBZ.camera;
  camera.updateMatrixWorld(true);
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud(true);
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);
  // HARNESS TRAP: capture the frame before a later simulation tick moves the camera.
  let frame=document.getElementById("marketFrame");
  if (!frame) {frame=document.createElement("img"); frame.id="marketFrame"; document.body.appendChild(frame);}
  frame.style.cssText="position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483646;pointer-events:none";
  frame.src=CBZ.renderer.domElement.toDataURL("image/png"); await frame.decode();

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;letter-spacing:-.02em;max-width:620px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#c0cfda;font-size:12.5px;font-weight:550;max-width:600px;line-height:1.45";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  return {ok:true,metrics:facts,cam:camera.position.toArray()};
}
export default {
  id:"pools", title:"Gang City · Pool swimming",
  defaultBefore:"local", beforeLabel:"BEFORE", afterLabel:"AFTER",
  viewport:{width:1180,height:700},readyExpression:"window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams:{seed:90210},stageTimeoutMs:600000,subjects,stage:stageAll
};

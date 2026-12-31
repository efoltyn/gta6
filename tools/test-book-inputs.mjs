// Program book ownership, late reuse and failed links, with real phone shader text.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync("src/core/programbook.js","utf8");
for (const slug of ["city_frontier_phone","city_-_phone"]) {
  const {lines,rows} = JSON.parse(fs.readFileSync("assets/programs/"+slug+".json","utf8"));
  function text(a) {
    const out = [];
    for (let i=0;i<a.length;i+=2) for(let k=0;k<a[i+1];k++)out.push(lines[a[i]+k]);
    return out.join("\n");
  }
  for (const scenario of ["normal","diagnostics","pending","failed","lost","borrowed","busy","late","timeout"]) {
    const detached = [], disposed = [], programs=[], timers=[];
    let t=0;
    const gl = {
      LINK_STATUS:35714,
      getExtension:()=>({}),
      getProgramParameter(p,k){
        if (k===this.LINK_STATUS) {
          assert.equal(p.done,true,"LINK_STATUS before completion can block a frame");
          return scenario!=="failed";
        }
        assert.equal(k,0x91b1);
        const slow = p===programs[0] && (scenario==="busy" || (scenario==="late" && t<300));
        return p.done = !slow && scenario!=="pending";
      },
      createProgram(){const p={};programs.push(p);return p;},
      createShader:()=>({}),shaderSource(s,v){s.str=v;},compileShader(){},attachShader(){},
      bindAttribLocation(){},linkProgram(){},flush(){},isContextLost:()=>scenario==="lost"&&t>30,
      detachShader(p,s){assert(s.str.length);detached.push(s);},
      deleteShader(s){disposed.push(s);},deleteProgram(){throw Error("deleted linked program");},
    };
    const r={isWebGLRenderer:true,getContext:()=>gl,debug:{checkShaderErrors:scenario==="diagnostics"}};
    const C={game:{mode:"city",state:"title"},FRONTIER:slug.includes("frontier"),isMobileDevice:true,deviceClass:"phone",onAlways(n,f){this.step=f;}};
    vm.runInNewContext(src,{window:{CBZ:C},performance:{now:()=>t},fetch:async()=>({json:async()=>({lines,rows:rows.slice(0,4)})}),setTimeout:f=>timers.push(f)});
    C.programBook.attach(r);
    await new Promise(resolve=>setImmediate(resolve));
    t += scenario==="timeout" ? 3200 : 30;
    timers.shift()?.();
    assert.equal(programs.length,4);
    const use=i=>r.cbzBook.take(text(rows[i][2]),text(rows[i][3]),rows[i][1]);
    if(scenario==="borrowed")assert(use(3));
    C.game.state="playing";
    // No quiet frames. An unfinished first link must not hold later
    // pairs, and a link that missed the title deadline can still finish.
    for(let i=0;i<16;i++){
      t+=54;const n=detached.length;C.step(.054);
      assert(detached.length-n<=2);
    }
    const count=["normal","timeout","late"].includes(scenario)?4:["borrowed","busy"].includes(scenario)?3:0;
    assert.equal(C.programBook.stats().detached,count,scenario);
    assert.equal(new Set(detached).size,count*2);
    assert.deepEqual(new Set(detached),new Set(disposed));
    for(let i=0;i<4;i++){
      const rec=use(i);
      assert.equal(rec.program,programs[i]);
      assert.equal(rec.vs==null,!!rec.program.cbzLet);
      assert.equal(rec.fs==null,!!rec.program.cbzLet);
    }
  }
  console.log("PASS",slug,"reuse, diagnostics, pending, failed, lost, borrowed, busy, late, timeout");
}

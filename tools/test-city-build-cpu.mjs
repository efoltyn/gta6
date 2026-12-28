// Node, one scene at a time. Run with --frontier and/or --desktop.
// --terrain compares fresh and cached Frontier terrain at different spawn
// points. The cache crosses processes so no other game state can be reused.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {deserialize, serialize} from "node:v8";
import {loadGame} from "./lib/city-node.mjs";

const has = arg => process.argv.includes("--" + arg);
const device = has("desktop") ? "desktop" : "phone";
const frontier = has("frontier") || has("terrain");

function wardrobe() {
  const G = loadGame({device, frontier, linkFrames:1});
  const {CBZ:C, print} = G;
  C.game.mode = "city";
  const pack = C.warmSets.find(s => s.id === "packer-sheets").make();
  const make = C.makeCharacter;
  let bodies = 0;
  C.makeCharacter = function(...args) { bodies++; return make.apply(this, args); };
  const started = performance.now(), count = C.peopleWarm(), warmMs = Math.round(performance.now()-started);
  C.makeCharacter = make;
  assert.equal(bodies, 1);
  const prepared = C.peopleWarmObjects();
  const tickets = new Set(prepared.map(o => C.programTicket(o)));
  assert.equal(tickets.size, count);
  assert(!tickets.has(null));
  for (const o of [...pack, ...prepared]) {
    assert(o.material.isMaterial);
    assert.equal(typeof o.material.onBeforeRender, "function", o.material.name);
  }
  // Exercise the full outfits the previous warmup built. Compare the
  // renderer's program tickets, since a count can hide a missing variant.
  const needed = new Set();
  for (const [sex, item] of [["f","sack"], ["f","sundress"], ["m","parka"], ["m","liner"]]) {
    let rec;
    for (let seed=1; seed<90; seed++) {
      const r = C.cityOutfitFor({sex, build:sex, band:"adult", age:34, seed, archetype:item==="sundress"?"resident":"vagrant"});
      if (r && (r.id===item || r.worn===item)) { rec=r; break; }
    }
    assert(rec, item);
    const ch = C.makeCharacter({build:sex,skin:0xba8b6f,hair:0x2a1d16,torso:0x8a939c,collar:0x8a939c,arms:0x8a939c,legs:0x2a3446,shoes:0x2b2b2b});
    for (const step of C.cityDressSteps(ch, rec.colors, rec)) void step;
    ch.group.traverse(o => {
      const m=o.material, g=o.geometry;
      if (!o.isMesh || !g || !m || Array.isArray(m)) return;
      needed.add(C.programTicket(o));
      if (!m.transparent && m.visible && !o.userData.pedInstSkip && !g.morphAttributes.position &&
          (!g.attributes.color || m.vertexColors)) needed.add(C.programTicket(C.pedInstanceStandIn(o)));
    });
  }
  for (const t of needed) assert(tickets.has(t), "A real outfit requires an unprepared program");
  assert.deepEqual(G.errors, []);
  print({device, frontier, warmMs, bodies, programs:count, covered:needed.size, packMaterials:pack.length});
}

function terrainChild(restore) {
  const {CBZ:C, errors} = loadGame({frontier:true, device, search:"seed=90210"});
  Object.assign(C.game, {mode:"city", cityOrigin:"exec"});
  const store = restore ? deserialize(readFileSync(0)) : new Map();
  const hits = [];
  C.bakeGet = (name,key) => {
    const rec=store.get(name);
    if (rec && rec.key===key) { hits.push(name); return rec.arrays; }
    return null;
  };
  C.bakePut = (name,key,arrays) => store.set(name,{key,arrays});
  let begin, done=false;
  C.bootStep = k => {
    if (k==="lm:frontier-range.js") begin=performance.now();
    if (k==="lm:frontier-lands.js") done=true;
  };
  const it=C.buildCity.steps(restore ? 45 : 648, -683);
  while (!it.next().done && !done) {}
  assert(done && begin!=null);
  const ms = Math.round(performance.now()-begin);
  assert.deepEqual(errors, []);
  assert.equal(hits.includes("frontier-lowlands"), restore);
  const hash=createHash("sha256");
  let tiles=0;
  C.frontier.arena.root.traverse(o => {
    if (o.name!=="Frontier land") return;
    tiles++;
    const g=o.geometry;
    for (const a of Object.values(g.attributes)) hash.update(a.array);
    if (g.index) hash.update(g.index.array);
  });
  assert(tiles>100);
  const points=[];
  for(let x=-3650;x<6400;x+=39.08) for(let z=-3920;z<2870;z+=41.97) points.push(C.frontier.height(x,z));
  hash.update(new Float32Array(points));
  const bytes=Object.values(store.get("frontier-lowlands").arrays).reduce((n,a)=>n+a.byteLength,0);
  const result={ms,tiles,points:points.length,bytes,digest:hash.digest("hex")};
  process.stdout.write(serialize({store:restore ? null : store,result}));
}
function terrain() {
  function run(stage,input) {
    const p=spawnSync(process.execPath,[...process.argv.slice(1),"--"+stage],{input,maxBuffer:32*1024*1024});
    if (p.error) throw p.error;
    assert.equal(p.status,0,p.stderr.toString());
    return deserialize(p.stdout);
  }
  const fresh=run("create");
  const again=run("restore",serialize(fresh.store)).result;
  assert.equal(fresh.result.digest, again.digest);
  console.log({device,fresh:fresh.result.ms,restored:again.ms,tiles:again.tiles,points:again.points,bytes:again.bytes,digest:again.digest});
}
if (!has("terrain")) wardrobe();
else if (has("create") || has("restore")) terrainChild(has("restore"));
else terrain();

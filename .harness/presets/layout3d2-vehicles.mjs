/* LAYOUT + FAKE-3D SWEEP, second wave: vehicles and where they park.
   Shot with the shared stage in lib/layout3d-stage.mjs. Every view finds its
   place from things both builds have: the metro plan's parking lots and its
   Downtown Loop, the airport's car-park group, the grain town's fixed siding,
   fixed downtown coordinates. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// the biggest painted car park of a metro city, framed from the air toward the building it serves
const metroLot = (id, back, h) => `const M=(CBZ.metroCities||[]).find(m=>m.id==='${id}'); if(!M) return null; let best=null; for (const pk of (M.plan.parking||[])) if(pk.kind==='lot'){const a=(pk.x1-pk.x0)*(pk.z1-pk.z0); if(!best||a>best.a) best={a,pk};} if(!best) return null; const r=best.pk, c=[(r.x0+r.x1)/2,(r.z0+r.z1)/2]; let b=null,bd=1e9; for(const q of (M.plan.bldgs||[])){const d=Math.hypot(q.x-c[0],q.z-c[1]); if(d<bd){bd=d;b=q;}} const dx=(b?b.x:c[0])-c[0], dz=(b?b.z:c[1])-c[1], L=Math.hypot(dx,dz)||1; return Object.assign(H.air(c[0]-dx/L*${back}, c[1]-dz/L*${back}, ${h}, c[0]+dx/L*20, c[1]+dz/L*20), { stand:[c[0],1,c[1]], steps:150, settleMs:4000 });`;

export default layout3dPreset({
  id: "layout3d2-vehicles",
  title: "Vehicles and where they park",
  description: "The rail vehicles rebuilt from their real parts; car parks that were painted and empty now hold parked cars; street cars wear real paint instead of one colour per model.",
  subjects: [
    { id: "street-paint", kind: "layout",
      label: "Downtown from the air: the cars on the streets",
      focus: "BEFORE: every car model came in one colour, so the streets were full of toy-bright clones (every Voltra Nova the same blue, every Adler 901 the same yellow), and a third of the parked cars were hypercars. AFTER: cars wear real paint (mostly white, black, grey and silver, some blue and red) and the kerbs hold everyday cars, with the odd sports car; taxis and police keep their liveries.",
      view: `return Object.assign(H.air(-100, -540, 60, -40, -640), { steps: 30 });` },
    { id: "kingsport-lot", kind: "layout",
      label: "Kingsport: the biggest car park, from the air",
      focus: "BEFORE: hundreds of painted bays and not one car, at midday, beside the building they serve. AFTER: real parked cars, densest in the rows by the entrance and thinning toward the far end, nose in, a few backed in.",
      view: metroLot("kingsport", 90, 45) },
    { id: "mall-lot-kerb", kind: "layout",
      label: "Kingsport: the same car park, at the mall's doors",
      focus: "BEFORE: standing in the mall's car park by its entrance: not one car in any bay. AFTER: the rows by the doors full of real cars, ones you can walk up to and get into, in everyday models and real paint, thinning out behind.",
      view: `const M=(CBZ.metroCities||[]).find(m=>m.id==='kingsport'); if(!M) return null; let best=null; for (const pk of (M.plan.parking||[])) if(pk.kind==='lot'){const a=(pk.x1-pk.x0)*(pk.z1-pk.z0); if(!best||a>best.a) best={a,pk};} if(!best) return null; const r=best.pk, c=[(r.x0+r.x1)/2,(r.z0+r.z1)/2]; let b=null,bd=1e9; for(const q of (M.plan.bldgs||[])){const d=Math.hypot(q.x-c[0],q.z-c[1]); if(d<bd){bd=d;b=q;}} if(!b) return null; const dx=Math.max(r.x0,Math.min(r.x1,b.x)), dz=Math.max(r.z0,Math.min(r.z1,b.z)); const ux=c[0]-dx, uz=c[1]-dz, L=Math.hypot(ux,uz)||1; const px=dx+ux/L*48+uz/L*10, pz=dz+uz/L*48-ux/L*10; return { pos:[px, 3.2, pz], look:[dx-uz/L*6, 1.2, dz+ux/L*6], fov:62, stand:[px,1,pz], steps:150, settleMs:4000 };` },
    { id: "airport-lots", kind: "layout",
      label: "Airport: the long-stay lot and the multi-storey",
      focus: "BEFORE: the airport's surface lot and its four-level car park stood completely empty. AFTER: cars in the bays, fullest near the terminal and on the lower decks, the roof barely used.",
      view: `let p=null; CBZ.scene.traverse(o=>{ if(o.name==='car-park'){ const q=new THREE.Vector3(); o.getWorldPosition(q); if(!p||Math.hypot(q.x+525,q.z+120)<Math.hypot(p.x+525,p.z+120)) p=q; } }); if(!p) return null; return Object.assign(H.air(p.x-60, p.z+75, 45, p.x-50, p.z), { stand:[p.x-40,1,p.z+30], steps:150, settleMs:4000 });` },
    { id: "marina-demo", kind: "layout",
      label: "The marina brokerage's demo berths",
      focus: "BEFORE: the boat dealer's demo berths held five identical cruisers, the same model in the same colour, jammed so close their hulls ran into each other. AFTER: each berth shows a different boat from the range that fits it, with water between them.",
      view: `return Object.assign(H.orbit([245, 0, -456], 40, 160, 26), { stand: [240, 1, -420], steps: 60 });` },
    { id: "mover-train", kind: "fake3d",
      label: "Kingsport's Downtown Loop train on its guideway",
      focus: "BEFORE: each car was a white brick with a dark brick through it and a slab on top: no ends, doors, wheels or lamps. AFTER: two people-mover cars with a raked cab, wrap windscreen, sign, flush windows, sliding doors, stripe, skirts, bogies and wheels, roof units, lamps and the gangway between them.",
      view: `const M=(CBZ.metroCities||[]).find(m=>m.id==='kingsport'); if(!M||!M.plan.structs||!M.plan.structs.mover) return null; const mv=M.plan.structs.mover, st=mv.stations[0]; let tr=null; CBZ.scene.traverse(o=>{if(!tr&&o.name==='metro-mover-train')tr=o;}); const p=tr?tr.position:null; if(!p || (Math.abs(p.x)<1 && Math.abs(p.z)<1) || !window.__moverGo) { window.__moverGo=1; return { pos:[st.x+40, mv.deckY+20, st.z+40], look:[st.x, mv.deckY, st.z], stand:[st.x,1,st.z], steps:780, again:true }; } const yaw=tr.rotation.y; return Object.assign(H.orbit([p.x, mv.deckY+1.6, p.z], 22, yaw*180/Math.PI+60, 12), { stand:[p.x,1,p.z] });` },
    { id: "freight-yard", kind: "layout",
      label: "Kingsport freight yard beside the main line",
      focus: "BEFORE: six tracks of ballast, sleepers and rail for over a kilometre, and not one wagon on any of them. AFTER: cuts of cars standing on the yard tracks: strings of grain hoppers and tank cars, mixed boxcars, open track between.",
      view: `const M=(CBZ.metroCities||[]).find(m=>m.id==='kingsport'); if(!M) return null; const y=(M.plan.rail||[]).find(r=>r.yard); if(!y) return null; const m=(y.a0+y.a1)/2; const P=(a,l)=>y.axis==='x'?[a,y.at+l]:[y.at+l,a]; const c=P(m-90,62), t=P(m+30,0); return Object.assign(H.air(c[0], c[1], 32, t[0], t[1]), { stand:[t[0],1,t[1]+(y.axis==='x'?40:0)], steps:120, settleMs:4000 });` },
    { id: "container-berth", kind: "layout",
      label: "Kingsport container terminal: the berth under the cranes",
      focus: "BEFORE: four ship-to-shore cranes with their booms out over open water and no ship at the quay. AFTER: a container ship moored under them: a lofted hull with its bow, stern and red boot-top, the deckhouse and bridge aft, the funnel, the lifeboat, bays of boxes stacked on deck.",
      view: `return Object.assign(H.air(-2840, 4585, 42, -2990, 4712), { stand: [-2950, 1, 4610], steps: 120, settleMs: 4000 });` },
    { id: "grain-hoppers", kind: "fake3d",
      label: "Harlan grain elevator: the hopper cars on the siding",
      focus: "BEFORE: five tan crates standing on blocks on the rails. AFTER: three-bay covered hoppers: posted sides, sloped ends, an arched roof with its hatch, the bays and gates under the floor, trucks with wheels on the rails, ladders, platforms and couplers.",
      view: `return Object.assign(H.orbit([2782, 2.2, -3216], 30, 200, 14), { stand: [2782, 1, -3195], steps: 120, settleMs: 4000 });` },
  ],
});

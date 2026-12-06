/* LAYOUT + FAKE-3D SWEEP: street props (pavements, squares, parks).
   Shot with the shared stage in lib/layout3d-stage.mjs. Every view finds
   its place from things both builds have: the city's ad-board list, the
   camp anchors, the one park lot, or fixed downtown coordinates. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const ad = (k, i) => `const a = (CBZ.cityAdBoards||[]).filter(a=>${k}).sort((p,q)=>Math.hypot(p.x,p.z+700)-Math.hypot(q.x,q.z+700))[${i || 0}]; if(!a) return null;`;
// a camp anchor and the direction from its building out to the street
const camp = (i) => `const c=(CBZ.cityCamps||[])[${i}]; if(!c) return null; let best=null,bd=1e9; for(const l of CBZ.city.arena.lots){ if(!l.building||l.building.park) continue; const b=l.building; const ox=isFinite(b.ox)?b.ox:l.cx, oz=isFinite(b.oz)?b.oz:l.cz; const d=Math.hypot(ox-c.x,oz-c.z); if(d<bd){bd=d;best={ox,oz};} } let nx=c.x-best.ox, nz=c.z-best.oz; if(Math.abs(nx)>Math.abs(nz)){nx=Math.sign(nx);nz=0;}else{nz=Math.sign(nz);nx=0;} `;
const park = `const l = CBZ.city.arena.lots.find(l=>l.kind==="park"); if(!l) return null; `;

export default layout3dPreset({
  id: "layout3d-street-props",
  title: "Street props",
  description: "Billboards, the homeless camps, park trees and hedges rebuilt from real parts; the pavement furniture that never got built now stands on every street.",
  subjects: [
    { id: "bare-avenue", kind: "layout",
      label: "Downtown corner: the pavement",
      focus: "BEFORE: not one bin, hydrant, meter, news box or street tree on any pavement in the city. The street furniture pass quit on its first line every time (it was handed a street record missing two fields). AFTER: it runs: trees in grates, meters, bins, news boxes and hydrants at the kerb.",
      view: `return { pos: [3.2, 1.6, -693.5], look: [10.5, 0.8, -680], fov: 64, stand: [3.2, 0.2, -693.5] };` },
    { id: "bus-stop", kind: "layout",
      label: "Avenue kerb where the bus stops",
      focus: "BEFORE: buses had nowhere to stop; no shelter, no stop sign, nothing on the avenues. AFTER: a glass shelter with a bench, an ad box and the stop's flag pole, back to the shops and open to the road.",
      view: `return { pos: [-40.9, 1.7, -715], look: [-42.6, 1.0, -725], fov: 64, stand: [-40.9, 0.2, -715] };` },
    { id: "billboard", kind: "fake3d",
      label: "Roadside billboard",
      focus: "BEFORE: two round sticks on blocks, two loose bars, and a black slab with the ad pasted on it. AFTER: I-beam columns on footings with cross bracing, a steel frame behind the face, trim, a grated catwalk with a rail, flood lights and a caged ladder.",
      view: ad(`a.kind==="bill"||a.kind==="small"`) + `const d=a.mesh.getWorldDirection(new THREE.Vector3()); return {pos:[a.x+d.x*9+d.z*5,1.7,a.z+d.z*9-d.x*5], look:[a.x,5,a.z], fov:70, stand:[a.x+d.x*9,0.2,a.z+d.z*9]};` },
    { id: "roof-billboard", kind: "fake3d",
      label: "Rooftop billboard",
      focus: "BEFORE: a black slab on two thin sticks standing on bare roof. AFTER: steel A-frames on timber sleepers with kicker braces, a framed face, catwalks and floods.",
      view: ad(`a.kind==="roof"`) + `return H.orbit([a.x,(a.y||0)+2.6,a.z], 12, 30, 20, {stand:[a.x,0.2,a.z]});` },
    { id: "camp", kind: "fake3d",
      label: "Homeless camp on the pavement",
      focus: "BEFORE: pastel three-sided prisms for tents, a plain can for the fire barrel, a white box frame for the cart. AFTER: tarp tents on poles with guy lines, pegs, an open door and a bedroll; a ribbed rusted drum with vents and burnt wood; a wire shopping cart.",
      view: camp(0) + `return {pos:[c.x+nx*4.2+nz*1.8,1.8,c.z+nz*4.2-nx*1.8], look:[c.x+nx*0.8,0.5,c.z+nz*0.8], fov:65, stand:[c.x+nx*4,0.2,c.z+nz*4]};` },
    { id: "park-tree", kind: "fake3d",
      label: "City park: a tree",
      focus: "BEFORE: the park's tree trunks drew pitch black (the bark material reads a colour the trunk shape never had). AFTER: the bark shows, darker at the root flare.",
      view: park + `return {pos:[l.cx-l.w*0.28+3.5,1.6,l.cz-l.d*0.28+3.5], look:[l.cx-l.w*0.28,1.6,l.cz-l.d*0.28], fov:65, stand:[l.cx,0.2,l.cz]};` },
    { id: "park-hedge", kind: "fake3d",
      label: "City park: the hedges",
      focus: "BEFORE: each hedge was a flat green slab with a half-pipe on top. AFTER: a clipped hedge, narrower at the top with a rounded crown and an uneven, regrowing surface.",
      view: park + `const hd=(l.d-1.6)/2-0.9; return {pos:[l.cx+l.w*0.05,1.3,l.cz-hd+2.6], look:[l.cx-l.w*0.3,0.5,l.cz-hd], fov:60, stand:[l.cx,0.2,l.cz]};` },
  ],
});

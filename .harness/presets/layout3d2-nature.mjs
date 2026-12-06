import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// ground height under (x, z), whatever builds it
const G = `const g=(x,z)=>(CBZ.cityGroundHeightAt?CBZ.cityGroundHeightAt(x,z):0);`;
const eye = (x, z, tx, tz, aimUp, fov) => `${G} const y=g(${x},${z}); return { pos:[${x},y+1.7,${z}], look:[${tx},g(${tx},${tz})+${aimUp == null ? 3 : aimUp},${tz}], fov:${fov || 70}, stand:[${x},y+0.3,${z}], steps:90, settleMs:3000 };`;
// the trees of one instanced trunk mesh (found by its bark material and size),
// the one nearest (x, z), seen from close by. First pass stands the player
// there so the place streams in; the second finds the tree.
const trunkNear = (x, z, matName, lo, hi, dist, yaw) => `
  let best=null, bd=1e9; const m=new THREE.Matrix4(), p=new THREE.Vector3();
  CBZ.scene.traverse(o=>{ if(!o.isInstancedMesh||!o.material||o.material.name!==${JSON.stringify(matName)}||o.count<${lo}||o.count>${hi}) return;
    o.updateMatrixWorld(true);
    for(let i=0;i<o.count;i++){ o.getMatrixAt(i,m); p.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld); const d=Math.hypot(p.x-(${x}),p.z-(${z})); if(d<bd){bd=d; best=p.clone();} } });
  if(!best||bd>400) return { pos:[${x}+30,30,${z}+30], look:[${x},0,${z}], stand:[${x},1,${z}], steps:60, settleMs:2500, again:true };
  return H.orbit([best.x,best.y+2.2,best.z], ${dist}, ${yaw}, 8);`;

export default layout3dPreset({
  id: "layout3d2-nature",
  title: "Nature",
  description: "Rivers, lakes, fields, hedgerows, the desert's edge, the mountain's ground, the big wood and its trees.",
  subjects: [
    { id: "river-water", kind: "fake3d", label: "The Mercy River from the air",
      focus: "BEFORE: the middle of the river was a flat grey slab with blue only at its edges: the water there was drawn as clear as glass, so you saw the bare riverbed. AFTER: the same water from bank to bank, the bed showing only in the shallows at the edges.",
      view: `return H.air(1650,-1600,180,1440,-1800);` },
    { id: "forest-lake", kind: "fake3d", label: "The lake in Redhollow Woods",
      focus: "BEFORE: the lake was a white disc inside a blue ring, the same fault as the river: its middle was drawn as no water at all. AFTER: one lake of deep, dark water out to its shore.",
      view: `return H.air(-3100,-3120,110,-3250,-3260);` },
    { id: "river-trees", kind: "layout", label: "Trees along the Mercy River",
      focus: "BEFORE: one file of equal trees, 18 to 25 m back from the water, every 16 m on both banks, like two dotted lines, on bands of bare earth. AFTER: belts of trees from the top of the bank back 15 to 70 m, in clumps, broken where the meadow runs down to a grass bank.",
      view: `return H.air(1650,-2250,140,1420,-2050);` },
    { id: "fields", kind: "layout", label: "Mercy Valley's farms from 1,800 m",
      focus: "BEFORE: every hedgerow in the country stood on one 190 m grid, each line dead straight north-south or east-west, like a ruled sheet laid over the valley. AFTER: each farm lays out its fields to its own bearing, and its hedges follow those field edges, stopping at the corners and where the farm ends.",
      view: `return H.top(700,-3100,1800);` },
    { id: "hedgerows", kind: "layout", label: "Hedgerows in Mercy Valley, closer",
      focus: "BEFORE: rows of trees on a world grid, dead straight north-south and east-west, whatever the fields did. AFTER: hedges stand on the fields' own edges, follow the farm's bearing, stop at the corners and leave a gap for the gate.",
      view: `return H.air(950,-2150,200,950,-2600);` },
    { id: "mesa", kind: "fake3d", label: "A mesa in the Saltlands",
      focus: "BEFORE: the mesas were round mounds of sand-red earth 55 to 100 m across, a smooth dome with a flat top, like a pimple on the basin. AFTER: a table of rock the size a butte is, with a flat caprock, a sheer band, a ledge and a talus apron, its outline bitten into bays and spurs.",
      view: `return H.air(6486+360,3184-260,110,6486,3184,{ fov: 50 });` },
    { id: "wood-outline", kind: "layout", label: "Redhollow Woods from 1,500 m",
      focus: "BEFORE: the wood was a dark square: a square of trees on a square floor with four straight sides. AFTER: the wood has its own outline, rounded and bayed, and the dark floor lies only under the trees; glades and meadows are grass.",
      view: `return H.top(-3100,-3350,1500);` },
    { id: "pale-poles", kind: "fake3d", label: "Inside Redhollow Woods",
      focus: "BEFORE: the young trees under the canopy had trunks that were smooth pale poles with no bark. AFTER: they wear the same bark as the big trees round them.",
      view: eye(-3200, -3500, -3185, -3490, 2, 60) },
    { id: "island-trunks", kind: "fake3d", label: "A tree on the round island",
      focus: "BEFORE: the trunk drew pitch black: the bark material needs a colour on the trunk shape and the shape had none. AFTER: the trunk shape carries its bark colour everywhere it is used: the islands, the estates, the streets and the parks.",
      view: trunkNear(380, -700, "CBZ vegetation wood", 10, 120, 10, 30) },
    { id: "estate-trunks", kind: "fake3d", label: "Trees at the Executive Mansion",
      focus: "BEFORE: the trees on the estate lawns had black trunks, the same missing bark colour. AFTER: brown barked trunks.",
      view: trunkNear(-2175, -4416, "CBZ vegetation wood#9202248", 4, 400, 12, 200) },
  ],
});

/* The builders tools/prop-sheet.mjs --lab draws: [name, expression giving an Object3D, note]. Every thing of CBZ.PROP_MODELS
   (world/propkit.js) is drawn without being named here. */
export const FILES = ["src/world/treeaudit.js", "src/world/vegetation.js", "src/world/propkit.js", "src/world/propmodels.js", "src/world/propmodels_country.js", "src/world/propmodels_yard.js", "src/city/props.js", "src/world/detail_kit.js", "src/world/street_furniture.js", "src/city/street_hardware.js", "src/world/utility_lines.js", "src/city/biome_farmland.js", "src/city/streetprops_kit.js", "src/world/island_dressing.js", "src/city/facades/house_skin.js", "src/city/house_yard.js"];
// a whole house lot, laid by city/house_yard.js, a plain block where the house stands; userData.look: the two boxes to look at
const YARD = (tier, style, at) => `(function(){const H=CBZ.houseLot,g=new THREE.Group(),p=H.plan({cx:${at},cz:0,w:24,d:32,nx:0,nz:1,want:{w:11,d:9}}),r=H.dress(g,Object.assign({},p,{y:0,tier:"${tier}",style:"${style}",storeys:1,back:null}));
  CBZ.houseSkin.flush();
  const b=new THREE.Mesh(new THREE.BoxGeometry(p.w,3,p.d),new THREE.MeshLambertMaterial({color:0xb9ae98}));b.position.set(p.x,1.5,p.z);g.add(b);const o=new THREE.Group();g.position.x=-(${at});o.add(g);o.userData.look=[[[-11,0,p.z+p.d/2],[1,2,15.5]],[[-8,0,-14],[8,2,p.z-p.d/2]]];return o})()`;
const vc = (geo) => `new THREE.Mesh(${geo},new THREE.MeshLambertMaterial({vertexColors:true}))`;
// (what comes in several: [its options, ...])
const VARIANTS = { washing: ["", "{w:3.2,pipe:1,n:1}"], houseBox: ["", "{hex:0xb8b6ae,no:\"1207\"}"], wheelieBin: ["{no:\"14\"}", "{hex:0x4a4d50,lid:0x2a5a92}"], yardChair: ["", "{pad:0xc9c0a8}"], campfire: ["", "{pot:1}"], channelBuoy: ["{can:1,n:2}", "{n:1}"], newsbox: ["{v:0}", "{v:1}", "{v:2}"], logs: ["", "{snow:1}"], woodstack: ["", "{snow:1}"], crate: ["", "{w:1.1,h:0.8,d:0.8,mark:'FRAGILE'}"], parasol: ["{hex:0x96332e}", "{hex:0xd8cfb8}"], drum: ["{mark:'OIL'}", "{open:1,rust:0.9}"], wreck: ["{n:0}", "{n:1}", "{n:2}"] };
export const MODELS = (names) => names.flatMap((k) => (VARIANTS[k] || [""]).map((o) => [k + (o ? " " + o : ""), vc(`CBZ.propModel("${k}"${o ? "," + o : ""})`)]));
export const LIST = [
  ...["signPost", "bollard", "drain", "dumpster", "bags", "bike", "litter"].map((k) => ["street " + k, vc(`CBZ.streetFurnitureProtos.${k}()`)]),
  ...["street", "big", "fir"].map((k) => ["tree " + k, `(function(){const V=CBZ.vegetationKit,P=V.planted("${k}"),g=new THREE.Group(),t=V.thin(P.crown),c=new THREE.Mesh(t,V.thinMaterial(P.hex[0]));c.position.y=P.seat;g.add(new THREE.Mesh(P.wood,V.material("wood",P.bark)),c);return g})()`]),
  ...["mature", "landscape", "conifer"].map((k) => ["wild " + k, `(function(){const V=CBZ.vegetationKit,g=new THREE.Group(),n=${JSON.stringify({ mature: ["mature-crown", 12.5], landscape: ["landscape-crown", 12.5], conifer: ["conifer-spire", 2] }[k])},c=new THREE.Mesh(V.thin(V.geometry(n[0],0)),V.thinMaterial(0x6f8a4e));c.position.y=n[1];g.add(new THREE.Mesh(V.geometry("${k}-wood"),V.material("wood",0x85796b)),c);return g})()`]),
  ...["thicket", "krummholz", "canopy-patch", "subcanopy"].map((k) => ["wild " + k, `new THREE.Mesh(CBZ.vegetationKit.thin(CBZ.vegetationKit.geometry("${k}",0)),CBZ.vegetationKit.thinMaterial(0x6f8a4e))`]),
  ...["mastPole", "mastArm", "pedPole", "vehicleHead", "pedHead"].map((k) => ["signal " + k, vc(`CBZ.streetHW.${k}(${k === "vehicleHead" ? "'arm'" : ""})`)]),
  ["lamp street", vc(`CBZ.streetHW.luminaire(CBZ.lampMast({ poleH: 8, reach: 2.8, rise: 0.35, poleR: 0.1 }), true, "sheet")`)],
  ...["pole", "transformer", "pad", "cabinet", "mastArm", "lampHead"].map((k) => ["utility " + k, vc(`CBZ.utilityProtos.${k}()`)]),
  ...["tent().tarp", "shelter(0x3f6e9e).tarp", "barrel()", "cart()"].map((k) => ["kit " + k.replace(/[(].*/, ""), vc(`CBZ.streetPropKit.${k}`)]),
  // (the one garden: city/facades/house_skin.js)
  ...[["hedge", "w.hedge([-2.4,0],[2.4,0],0,1.15,{green:0})"], ["hedge low", "w.hedge([-1.8,0],[1.8,0],0,.7,{w:.5,green:1})"], ["hedge parterre", "w.hedge([-2.7,0],[2.7,0],0,1.6,{w:1.6,green:2})"], ["ball", "w.bush(0,0,0,.5,.96,'ball',5,0)"], ["cone", "w.bush(0,0,0,.48,1.75,'cone',5,0)"], ["column", "w.bush(0,0,0,.56,3.4,'column',5,0)"], ["loose", "w.bush(0,0,0,.5,.8,'loose',5,1)"], ["spike", "w.bush(0,0,0,.4,.6,'spike',5,0)"]]
    .map(([n, e]) => ["garden " + n, `(function(){const g=new THREE.Group();CBZ.houseSkin.garden(g,"x",function(w){${e}});return g})()`]),
  // (what city/props.js puts together of several: the shelter with its panes, bench and poster; a parasol through its table)
  ["set busShelter", `(function(){const g=new THREE.Group(),k=(n,z)=>{const m=${vc('CBZ.propModel(n)')};m.position.z=z||0;g.add(m)},p=(w,h,x,y,z,ry,m)=>{const q=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m);q.position.set(x,y,z);q.rotation.y=ry;g.add(q)},gl=new THREE.MeshLambertMaterial({color:0xa9c7d6,transparent:true,opacity:.3,side:2,depthWrite:false}),ad=new THREE.MeshLambertMaterial({color:0x2f5f86});k("busShelter");k("bench",-.33);p(3.42,1.98,0,1.19,-.62,0,gl);p(1.1,1.98,-1.75,1.19,-.04,Math.PI/2,gl);p(1.06,1.7,1.72,1.2,-.04,-Math.PI/2,ad);p(1.06,1.7,1.88,1.2,-.04,Math.PI/2,ad);return g})()`],
  ["set tumbleweed", `(function(){const g=new THREE.Group(),m=${vc('CBZ.propModel("tumbleweed")')};m.position.y=.38;m.rotation.set(.7,0,.4);g.add(m);return g})()`],
  ["set patio", `(function(){const g=new THREE.Group();for(const n of ["bistroTable","parasol"])g.add(${vc('CBZ.propModel(n)')});return g})()`],
  ["shrub scrub", `(function(){const V=CBZ.vegetationKit,m=V.leaves(V.shrub("scrub").geometry,0xb09f98);return new THREE.Mesh(m.geometry,m.material)})()`],
  ...["post", "board"].map((k) => ["farm " + k, `new THREE.Mesh(CBZ.farmKit.${k}(),CBZ.farmKit.material(${{ post: "0x6e5132", board: "0x9b7b4e" }[k]}))`]),
  ...["hedge", "hedgeTree"].map((k) => ["farm " + k, `(function(){const g=new THREE.Group();for(const p of CBZ.farmKit.${k}())g.add(new THREE.Mesh(p.geo,p.mat));return g})()`]),
  ["yard poor", YARD("poor", "chain", 11)], ["yard poor open", YARD("poor", "open", 57)], ["yard mid", YARD("mid", "hedge", 23)], ["yard mid picket", YARD("mid", "picket", 95)], ["yard rich", YARD("rich", "hedge", 41)],
];

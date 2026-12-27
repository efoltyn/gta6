/* The builders tools/prop-sheet.mjs --lab draws: [name, expression giving an Object3D, note]. Every thing of CBZ.PROP_MODELS
   (world/propkit.js) is drawn without being named here. */
export const FILES = ["src/world/treeaudit.js", "src/world/vegetation.js", "src/world/propkit.js", "src/world/propmodels.js", "src/world/propmodels_country.js", "src/city/props.js", "src/world/detail_kit.js", "src/world/street_furniture.js", "src/city/street_hardware.js", "src/world/utility_lines.js", "src/city/biome_farmland.js", "src/city/streetprops_kit.js"];
const vc = (geo) => `new THREE.Mesh(${geo},new THREE.MeshLambertMaterial({vertexColors:true}))`;
// (what comes in several: [its options, ...])
const VARIANTS = { campfire: ["", "{pot:1}"], channelBuoy: ["{can:1,n:2}", "{n:1}"], newsbox: ["{v:0}", "{v:1}", "{v:2}"], logs: ["", "{snow:1}"], woodstack: ["", "{snow:1}"], crate: ["", "{w:1.1,h:0.8,d:0.8,mark:'FRAGILE'}"], parasol: ["{hex:0x96332e}", "{hex:0xd8cfb8}"], drum: ["{mark:'OIL'}", "{open:1,rust:0.9}"], wreck: ["{n:0}", "{n:1}", "{n:2}"] };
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
  ["desert scrub", `(function(){const V=CBZ.vegetationKit,L=V.leaves(V.customCrown({ r: 0.62, h: 0.86, n: 3, cards: 7, shape: "ellipsoid", even: true, floor: 0.5, pow: 0.7, seed: 41 }),0x8f9070);return new THREE.Mesh(L.geometry,L.material)})()`],
  ["kit hedge", "new THREE.Mesh(CBZ.streetPropKit.hedge(3,1.2,0.7,1),new THREE.MeshLambertMaterial({color:0x4b6237}))"],
  ...["post", "board"].map((k) => ["farm " + k, `new THREE.Mesh(CBZ.farmKit.${k}(),CBZ.farmKit.material(${{ post: "0x6e5132", board: "0x9b7b4e" }[k]}))`]),
  ...["hedge", "hedgeTree"].map((k) => ["farm " + k, `(function(){const g=new THREE.Group();for(const p of CBZ.farmKit.${k}())g.add(new THREE.Mesh(p.geo,p.mat));return g})()`]),
];

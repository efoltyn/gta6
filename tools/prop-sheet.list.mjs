/* The builders tools/prop-sheet.mjs --lab draws: [name, expression giving an Object3D, note]. Every thing of CBZ.PROP_MODELS
   (world/propkit.js) is drawn without being named here. */
export const FILES = ["src/world/treeaudit.js", "src/world/vegetation.js", "src/world/propkit.js", "src/world/propmodels.js", "src/world/propmodels_country.js", "src/city/props.js", "src/world/detail_kit.js", "src/world/street_furniture.js", "src/city/street_hardware.js", "src/city/streetprops_kit.js"];
const vc = (geo) => `new THREE.Mesh(${geo},new THREE.MeshLambertMaterial({vertexColors:true}))`;
// (what comes in several: [its options, ...])
const VARIANTS = { newsbox: ["{v:0}", "{v:1}", "{v:2}"], logs: ["", "{snow:1}"], woodstack: ["", "{snow:1}"], crate: ["", "{w:1.1,h:0.8,d:0.8,mark:'FRAGILE'}"], drum: ["{mark:'OIL'}", "{open:1,rust:0.9}"], wreck: ["{n:0}", "{n:1}", "{n:2}"] };
export const MODELS = (names) => names.flatMap((k) => (VARIANTS[k] || [""]).map((o) => [k + (o ? " " + o : ""), vc(`CBZ.propModel("${k}"${o ? "," + o : ""})`)]));
export const LIST = [
  ...["signPost", "bollard", "drain", "dumpster", "bags", "bike", "litter"].map((k) => ["street " + k, vc(`CBZ.streetFurnitureProtos.${k}()`)]),
  ...["street", "big", "fir"].map((k) => ["tree " + k, `(function(){const V=CBZ.vegetationKit,P=V.planted("${k}"),g=new THREE.Group(),t=V.thin(P.crown),c=new THREE.Mesh(t,V.thinMaterial(P.hex[0]));c.position.y=P.seat;g.add(new THREE.Mesh(P.wood,V.material("wood",P.bark)),c);return g})()`]),
  ...["mature", "landscape", "conifer"].map((k) => ["wild " + k, `(function(){const V=CBZ.vegetationKit,g=new THREE.Group(),n=${JSON.stringify({ mature: ["mature-crown", 12.5], landscape: ["landscape-crown", 12.5], conifer: ["conifer-spire", 2] }[k])},c=new THREE.Mesh(V.thin(V.geometry(n[0],0)),V.thinMaterial(0x6f8a4e));c.position.y=n[1];g.add(new THREE.Mesh(V.geometry("${k}-wood"),V.material("wood",0x85796b)),c);return g})()`]),
  ...["thicket", "krummholz", "canopy-patch", "subcanopy"].map((k) => ["wild " + k, `new THREE.Mesh(CBZ.vegetationKit.thin(CBZ.vegetationKit.geometry("${k}",0)),CBZ.vegetationKit.thinMaterial(0x6f8a4e))`]),
];

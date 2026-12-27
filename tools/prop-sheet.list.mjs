/* The builders tools/prop-sheet.mjs --lab draws: [name, expression giving an Object3D, note]. Every thing of CBZ.PROP_MODELS
   (world/propkit.js) is drawn without being named here. */
export const FILES = ["src/world/propkit.js", "src/world/propmodels.js", "src/city/props.js", "src/world/detail_kit.js", "src/world/street_furniture.js", "src/city/street_hardware.js", "src/city/streetprops_kit.js"];
const vc = (geo) => `new THREE.Mesh(${geo},new THREE.MeshLambertMaterial({vertexColors:true}))`;
// (what comes in several: [its options, ...])
const VARIANTS = { newsbox: ["{v:0}", "{v:1}", "{v:2}"] };
export const MODELS = (names) => names.flatMap((k) => (VARIANTS[k] || [""]).map((o) => [k + (o ? " " + o : ""), vc(`CBZ.propModel("${k}"${o ? "," + o : ""})`)]));
export const LIST = [
  ...["signPost", "bollard", "drain", "dumpster", "bags", "bike", "litter"].map((k) => ["street " + k, vc(`CBZ.streetFurnitureProtos.${k}()`)]),
];

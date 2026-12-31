/* tools/lib/animals-sandbox.mjs — the animals of Gang City and Frontier (src/city/wildlife), and NPC War's own big ones
   (src/units/species), built in plain node for tools/match.mjs.

   animals() -> { G, CBZ, THREE, errors, wild(id, want) -> THREE.Group, war(id, want) -> THREE.Group }   (await it: two are read off files)
   A wild one stands on its feet, nose +X, in its own units. want: which of a species' variants ("male": horns, mane). */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { sandbox, ROOT } from "./units-sandbox.mjs";
import vm from "node:vm";

const FILES = ["src/world/birdkit.js", "src/units/kit/gait.js", "src/units/kit/quadrig.js", "src/units/kit/loft.js", "src/city/wildlife_rig.js", "src/city/wildlife_species.js", "src/city/wildlife/beast_kit.js", "src/city/wildlife/beast_move.js",
  "src/units/kit/canid.js", "src/city/wildlife/animal_mesh.js", "src/city/wildlife/beast_bodies.js", "src/city/wildlife/forest_deer.js", "src/city/wildlife/bears.js", "src/city/wildlife/canines.js", "src/city/wildlife/apes.js",
  "src/city/wildlife/bigcats.js", "src/city/wildlife/megafauna.js", "src/city/wildlife/farm.js", "src/city/wildlife/snow_ungulates.js", "src/city/wildlife/small_game.js", "src/city/wildlife/snakes.js", "src/city/wildlife/aquatic.js",
  "src/city/wildlife/reef_animals.js", "src/city/wildlife_orca.js"];
export async function animals(edit) {
  const sb = sandbox({}), { G, CBZ, THREE, errors } = sb;
  THREE.TextureLoader.prototype.load = () => new THREE.Texture();
  G.fetch = (u) => { const f = path.join(ROOT, String(u).split("?")[0]); return Promise.resolve({ ok: existsSync(f), arrayBuffer: () => { const b = readFileSync(f); return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, json: () => Promise.resolve(JSON.parse(readFileSync(f, "utf8"))) }); };
  Object.assign(G, { TextDecoder, DataView, ArrayBuffer, Int8Array, performance, requestAnimationFrame: () => 0, Image: function () {}, navigator: { userAgent: "node" }, location: { search: "" } });
  CBZ.boxGeom = CBZ.boxGeom || ((w, h, d) => new THREE.BoxGeometry(w, h, d));
  CBZ.game = CBZ.game || { mode: "city" };
  const load = (f) => { try { const src = readFileSync(path.join(ROOT, f), "utf8"); vm.runInContext(edit ? edit(f, src) : src, G, { filename: f }); } catch (e) { errors[f] = String((e && e.stack) || e).split("\n").slice(0, 3).join(" | "); } };
  FILES.forEach(load);
  // what the city spawns is what the rows build now; the war's species files put some of theirs on top
  const rows = {}; for (const id in CBZ.WILDLIFE_SPECIES) rows[id] = CBZ.WILDLIFE_SPECIES[id].build;
  for (const f of ["felid", "canid", "ursid", "quadrig"]) if (existsSync(path.join(ROOT, "src/units/kit/" + f + ".js")) && !FILES.includes("src/units/kit/" + f + ".js")) load("src/units/kit/" + f + ".js");
  const first = ["bison.js", "lion.js", "brown_bear.js"], all = readdirSync(path.join(ROOT, "src/units/species")).filter((f) => f.endsWith(".js"));
  for (const f of first.concat(all.filter((q) => !first.includes(q)))) load("src/units/species/" + f);
  if (CBZ.animalMesh) for (const k in CBZ.animalMesh.KINDS) await CBZ.animalMesh.file(k).ready;
  const seeded = (n) => { let s = n * 7919 + 13; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  // a species draws its sex and coat off one or two throws: the low ones are the male with everything on
  const draw = (want) => { const first = want === "female" ? 0.99 : want === "any" ? null : 0.01, r = seeded(3); let n = 0; return () => (n++ === 0 && first !== null ? first : r()); };
  const wild = (id, want) => { const sp = CBZ.WILDLIFE_SPECIES[id]; if (!rows[id]) return null; const g = rows[id]({ rng: draw(want), mat: CBZ.cmat, id }); if (g) { g.scale.multiplyScalar(sp.scale || 1); g.updateMatrixWorld(true); } return g; };
  const war = (id, want) => { const u = CBZ.unitKit.get(id); if (!u || !u.build) return null; const g = u.build({ THREE, rng: draw(want), mat: CBZ.cmat, id }), r = g && (g.group || g.root || g); if (r) { r.scale.multiplyScalar((u.stats && u.stats.scale) || 1); r.updateMatrixWorld(true); } return r; };
  return Object.assign(sb, { wild, war, ids: Object.keys(rows) });
}

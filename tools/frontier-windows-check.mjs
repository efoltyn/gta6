#!/usr/bin/env node
// Real mesh rays plus the collision volumes that players and shots encounter.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadPeople } from "./rig-render.mjs";

const world = loadPeople(["src/city/airport_kit.js", "src/city/outskirts_kit.js", "src/frontier/base_shapes.js"]);
const { CBZ: C, THREE: T } = world;
const read = file => readFileSync(new URL("../src/frontier/" + file + ".js", import.meta.url), "utf8");
const F = C.frontier = {};
vm.runInContext(read("hulks"), world);
const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
let windows = 0, huts = 0, probes = 0;
function probe(meshes, cols, x, y, z, dx, dz, blocked, name) {
  const ray = new T.Raycaster(new T.Vector3(x - dx * .30, y, z - dz * .30), new T.Vector3(dx, 0, dz), 0, .60);
  assert.equal(ray.intersectObjects(meshes, false).length > 0, blocked, name + " visual " + [x,y,z,ray.intersectObjects(meshes,false)[0]?.distance]);
  const solid = cols.some(c => x > c.minX && x < c.maxX && y > c.y0 && y < c.y1 && z > c.minZ && z < c.maxZ);
  assert.equal(solid, blocked, name + " collision");
  probes++;
}
for (const name of ["port", "resort", "border", "airstrip", "carlots", "prison", "oil", "marina", "estate_south"]) {
  const spec = read(name).match(/F\.hut\(\w+,\s*(\{[^}]+\})\)/)[1];
  for (const face of name === "marina" ? ["x+", "x-", "z+", "z-"] : name === "border" ? ["z+", "z-"] : ["z+"]) {
    const o = vm.runInNewContext("(" + spec + ")", { x: 7, z: 9, X: face[0] === "x", Z: 1, s: face[1] === "+" ? 1 : -1, P: { d: 100 }, q: { w: 5, d: 6 }, face });
    const K = new C.outskirts.Frame(new T.Group(), 0, 0, 0, 0);
    F.hut(K, o);
    const meshes = Object.values(K.bk).flat().map(g => new T.Mesh(g, material));
    const sideways = o.face[0] === "x", sign = o.face[1] === "+" ? 1 : -1;
    const length = sideways ? o.d : o.w, depth = sideways ? o.w : o.d;
    function at(side, offset, height, blocked, label) {
      const across = side === "left" || side === "right";
      const a = across ? (side === "left" ? -1 : 1) * (length / 2 - .11) : offset;
      const b = sign * (across ? -offset : (side === "front" ? 1 : -1) * (depth / 2 - .11));
      const axisX = sideways !== across;
      probe(meshes, K.cols, o.x + (sideways ? b : a), height, o.z + (sideways ? a : b), +axisX, +!axisX, blocked, name + " " + label);
    }
    at("front", o.at, 1.6, false, "door");
    at("front", o.at, o.dh + .1, true, "lintel");
    for (const [side, mid, width, low, high] of o.windows) {
      for (const dir of [-1, 1]) {
        const x = mid + dir * width * .25;
        at(side, x, 1.65, false, "view");
        at(side, x, low - .14, true, "sill");
        at(side, x, high + .10, true, "head");
        at(side, mid + dir * (width / 2 + .08), 1.65, true, "jamb");
      }
      windows++;
    }
    huts++;
  }
}
let baseWindows = 0;
for (const [name, buildings] of [
  ["post", [[13, 36.5, 14, 6], [44.5, 37, 9, 5.6]]],
  ["camp", [[16, 60, 24, 7], [16, 90, 24, 7]]],
  ["field", [[143, 58, 12, 7]]],
]) {
  const model = C.baseShapes[name];
  const cols = model.solids.map(([minX, minZ, maxX, maxZ, y0, y1]) => ({ minX, minZ, maxX, maxZ, y0, y1 }));
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(model.P, 3));
  const mesh = new T.Mesh(geo, material);
  for (const tier of ["near", "far", "air"]) {
    geo.setIndex(model[tier]);
    for (const [x, z, w, d] of buildings) {
      for (let i = w * .09; i < w / 2 - 1.1; i += 2.5) {
        for (const [offset, side] of [[i, -1], [i, 1], [-i, 1]]) {
          const test = (y, blocked) => probe([mesh], cols, x + offset + .22, y, z + side * (d / 2 - .07), 0, 1, blocked, name + "/" + tier);
          test(1.65, false); test(.7, true); test(2.12, true);
          if (tier === "near") baseWindows++;
        }
      }
    }
  }
}
console.log("PASS", probes, "paired visual and collision probes,", windows, "windows on", huts, "hut variants,", baseWindows, "base windows at all three detail levels");

#!/usr/bin/env node
// Node software canvas. Compare the real garment painters with and without
// their final fabric pass, including the lazy canvas upload/repaint path.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadPeople } from "./rig-render.mjs";
import { FakeCanvas } from "./lib/fake-canvas.mjs";

const baseline = loadPeople(), world = loadPeople();
const file = new URL("../src/city/clothes.js", import.meta.url);
const source = readFileSync(file, "utf8");
const withoutFinish = source.replace(/if \(parts\) fabricFinish\([^;]+;/, "");
assert.notEqual(withoutFinish, source, "fabric pass is connected");
vm.runInContext(withoutFinish, baseline, { filename: "clothes-base.js" });
let repaint;
world.CBZ.lazyCanvasTexture = (w, h, paint) => {
  if (w === 256 && h === 256) repaint = paint;             // (the atlas; a yoke is painted late too, and on its canvas)
  return new world.THREE.CanvasTexture(new FakeCanvas(w, h));
};
const pixels = cv => cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
const skin = 0xb4735c, bareTone = parseInt(world.CBZ.citySkinInCloth(skin).slice(1), 16);      // (a bare panel is painted in the tone that skin has beside it, on the body)
let total = 0, altered = 0, samples = 0, bare = 0;
function check(id, colors = {}, style = 0) {
  const rec = { id, forcePaint: true, style, colors: { torso: 0x466a87, legs: 0x25394a, skin, ...colors } };
  const base = baseline.CBZ.cityClothesTex(rec), set = world.CBZ.cityClothesTex(rec);
  const desc = id + "/" + (colors.cut || style);
  assert.ok(set && base, desc);
  assert.equal(set, world.CBZ.cityClothesTex(rec), desc + " shares one atlas");
  assert.equal(set.bodyHex, base.bodyHex, desc + " collar cloth");
  assert.equal(set.neckHex, base.neckHex, desc + " throat");
  const a = pixels(base.tex.image), b = pixels(set.tex.image);
  const copy = new FakeCanvas(); copy.width = copy.height = 256;
  repaint(copy.getContext("2d"));
  assert.ok(Buffer.from(b).equals(Buffer.from(pixels(copy))), desc + " lazy repaint");
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const x = (i / 4) % 256, y = i >> 10;
    if (a[i + 3] !== b[i + 3]) assert.fail(desc + " changed alpha at " + x + "," + y);
    const isSkin = (a[i] << 16 | a[i + 1] << 8 | a[i + 2]) === bareTone;
    if (isSkin) bare++;
    const delta = Math.max(Math.abs(b[i] - a[i]), Math.abs(b[i + 1] - a[i + 1]), Math.abs(b[i + 2] - a[i + 2]));
    if (!delta) continue;
    const child = ["kidtee", "romper", "pinafore"].includes(id);
    const exposed = y >= 176 && (child && (x < 128 ? y >= 200 : y >= 207) ||
      x >= 128 && (set.parts.hem || colors.shorts && y >= 212));
    if (isSkin || exposed || x % 128 >= 120 || y < 4) assert.fail(desc + " changed protected panel at " + x + "," + y);
    if (id === "police" && x < 72 && y < 90) assert.fail("changed duty shirt insignia");
    if (delta > 56) assert.fail(desc + " excessive contrast");
    changed++;
  }
  assert.ok(changed > 60 && changed < 12000, desc + " fabric coverage " + changed);
  total += b.length / 4; altered += changed; samples++;
}
for (const id of ["police", "swat", "sheriff", "soldier", "firefighter", "scrubs", "puffer", "pilot", "hoodie", "denim_jacket", "farmer", "leather", "wifebeater", "kidtee", "romper", "pinafore", "inmate", "inmate_tank", "graphic_tee", "tuxedo", "tracksuit", "dress", "homeless"]) check(id);
for (const rank of ["chief", "captain", "sergeant"]) check("police", { rank });
for (const style of [0, 1, 3, 5]) check("suit", {}, style);
for (const cut of ["western", "denimj", "work", "silk", "blazer", "coat", "wind", "suit2", "tank", "slip", "sundr", "crop", "jersey", "shirt", "blouse", "tee"]) {
  check("trade", { cut, wear: 2, denim: true, sheer: true, open: 2, shorts: cut === "tee" });
}
assert.ok(bare > 10000, "covered bare panels");
console.log("PASS", samples, "outfits,", altered, "changed texels,", total, "alpha and", bare, "skin texels preserved, all lazy repaints exact");

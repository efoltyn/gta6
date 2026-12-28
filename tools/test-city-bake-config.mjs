// The generator loads index.html. The portal prunes mode-specific modules.
// Both builds must compute the exact same order-sensitive terrain key.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pruneHtmlForMode } from "./mode-slices.mjs";

const root = new URL("../", import.meta.url);
const read = file => readFileSync(new URL(file, root), "utf8");
const html = read("index.html").replace(/<!--[^]*?-->/g, "");
const page = pruneHtmlForMode(html, "city", { sourceRoot: fileURLToPath(root) });
const missing = "src/systems/disasters.js";
assert(page.dropped.includes(missing));
assert(page.kept.includes("src/world/water_spec.js"));
assert(html.indexOf(missing) < html.indexOf("src/world/water_spec.js"));
const defaults = {};
for (const [,key] of read(missing).matchAll(/CBZ\.CONFIG\.(SURV_SHARED_\w+) = true;/g)) defaults[key] = true;
assert.equal(JSON.stringify(defaults).length - 1, 81);
const C = {};
vm.runInNewContext(read("src/core/bakecache.js"), { window:{CBZ:C}, location:{search:""}, URLSearchParams });
const before = { CITY_CONTINENT:true, WEATHER_GROUND_WATER:true };
const after = { WATER_V2:true, WATER_UNDERWATER:true, SEA_TRANSLUCENT:true };
const portal = Object.freeze({ ...before, ...after, ADS_RECOIL_SETTLE:true });
const generator = Object.freeze({ ...before, ...defaults, ...after });
const hash = cfg => {
  C.CONFIG = cfg;
  return C.bakeHash({ cfg });
};
// The expected bytes do not use the config replacer.
const expected = C.bakeHash(JSON.stringify({ cfg:generator }));
assert.equal(hash(generator), expected);
assert.equal(hash(portal), expected);
assert.notEqual(hash({ ...portal, WATER_UNDERWATER:false }), expected);
assert.notEqual(hash({ ...generator, SURV_SHARED_WATER:false }), expected);
assert.notEqual(hash({ ...portal, SURV_SHARED_WATER:false }), expected);
C.FRONTIER = true;
assert.equal(hash(portal), C.bakeHash(JSON.stringify({ cfg:{ ...before, ...after } })));
console.log("PASS Gang City portal and full-page terrain keys match, overrides and Frontier stay distinct");

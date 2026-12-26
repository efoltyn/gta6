// No GL required. Exercise the room manifest, idle queue and fallback builders.
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import vm from "node:vm";
const source = readFileSync(new URL("../src/city/itemicons.js", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../assets/icons/items/index.json", import.meta.url)));
async function check({ phone, solo, force, disabled, missing, stalled, fail, joining } = {}) {
  const idle = [], timers = [];
  let builds = 0, requests = 0, resolveIndex;
  const CBZ = {
    CONFIG: { ITEM_ICONS_BAKED: !disabled, ITEM_ICONS_RENDERED: force ? "force" : true },
    net: { active: !solo && !joining, joining: joining ? "guest" : null },
    deviceClass: phone ? "phone" : "desktop",
    itemAsset() { builds++; return null; },
  };
  const document = { baseURI: "https://example.org/game/", readyState: "loading" };
  const window = { CBZ, addEventListener() {}, requestIdleCallback(fn) { idle.push(fn); } };
  vm.runInNewContext(source, {
    window, document, URL, setTimeout(fn) { timers.push(fn); },
    fetch() { requests++; return new Promise(resolve => { resolveIndex = resolve; }); },
  });
  const ask = () => CBZ.itemIconGun("pistol");
  assert.equal(ask(), "");
  ask();
  idle.shift()?.();
  const useIndex = phone || !(solo || force || disabled);
  assert.equal(requests, Number(useIndex));
  if (useIndex) {
    assert.equal(builds, 0);
    if (stalled) timers.shift()();
    else resolveIndex({ ok: !fail, json: () => missing ? { icons: {} } : manifest });
    await new Promise(resolve => setImmediate(resolve));
  }
  const fallback = !useIndex || missing || stalled || fail;
  assert.equal(builds, fallback ? 1 : 0);
  assert.equal(CBZ.iconStudio.pending(), 0);
  if (!fallback) {
    assert.equal(ask(), document.baseURI + "assets/icons/items/" + manifest.icons["gun|pistol"]);
    assert.match(CBZ.iconStudio.photo("guard-torch", () => assert.fail()), /\.webp$/);
  }
}
for (const mode of [{}, { joining:true }, { phone:true }, { solo:true }, { force:true },
  { disabled:true }, { missing:true }, { fail:true }, { stalled:true }]) await check(mode);
console.log("9 item photo paths passed");

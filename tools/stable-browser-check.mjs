#!/usr/bin/env node
/* tools/stable-browser-check.mjs [folder for pictures]: the western store, the county's yard and the house stables built in
   a browser without the game round them (tools/stable-page.html), about half a minute. Everything in the catalogue is on a
   shelf with its price, there is a horse in every pen, and every stable looks lived in. */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), OUT = process.argv[2];
const { chromium } = createRequire(import.meta.url)("playwright");
let bad = 0; const ok = (v, s) => { if (!v) bad++; console.log((v ? "  ok   " : "  FAIL ") + s); };
const TYPE = { ".html": "text/html", ".js": "text/javascript" };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": TYPE[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); }).listen(0, "127.0.0.1");
await new Promise((go) => server.once("listening", go));
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), page = await browser.newPage({ viewport: { width: 1400, height: 800 } }), errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
await page.goto(`http://127.0.0.1:${server.address().port}/tools/stable-page.html`); await page.waitForTimeout(2500);
const shop = await page.evaluate(() => build.store());
const want = await page.evaluate(() => ({ wear: CBZ.westernWear.PIECES.length, tack: Object.keys(CBZ.tackShop.ITEMS).length, levels: ["hat", "feet"].map((s) => CBZ.westernWear.list(s).length).concat(CBZ.tackShop.list("saddle").length), got: store.slots.reduce((n, s) => (n[s.kind] = (n[s.kind] || 0) + 1, n), {}) }));
ok(want.got.wear === want.wear && want.got.tack === want.tack, `on the shelves: ${want.got.wear} of ${want.wear} clothes, ${want.got.tack} of ${want.tack} pieces of tack`);
ok(want.levels.every((n) => n >= 5), `prices of hats, boots, saddles: ${want.levels.join(", ")} steps`);
ok(shop.goods < 700000 && shop.shell < 90000, `triangles: ${shop.shell} the building, ${shop.goods} the goods`);
const lone = await page.evaluate(() => store.slots.filter((s) => !(s.ay > .1 && s.ay < 3.4)).length); ok(!lone, "every piece where a hand reaches it");
const yard = await page.evaluate(() => build.yard()), pens = await page.evaluate(() => build.horses()); ok(pens[0] === 8 && pens[1] === yard.pens, `horses in the pens: ${pens.join(" for sale, ")} to adopt`);
const homes = await page.evaluate(() => build.homes()); ok(homes.length === 3 && homes[2] >= homes[0] && homes.every((n) => n > 0), "horses at the houses: " + homes.join(", "));
const lost = await page.evaluate(() => { const L = []; S.traverse((o) => { if (o.isMesh && o.name !== "tack:reins" && !(o.geometry.boundingSphere || (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere)).radius && o.geometry.attributes.position.count > 3) L.push(o.name || (o.parent && o.parent.name) || "?"); if (!Number.isFinite(o.position.x + o.position.y + o.position.z)) L.push(o.name); }); return L; }); ok(!lost.length, "nothing without a place " + lost.slice(0, 6).join(", "));
if (OUT) { fs.mkdirSync(OUT, { recursive: true }); for (const [n, a, b, f] of [["store", [-26, 3, -40], [-8, 3.2, -10], 55], ["inside", [-10, 2, -13], [-9, 1.6, 0], 75], ["saddles", [-5.5, 2.2, -9], [-.5, 1.5, -8.6], 60], ["pens", [5.5, 2, -13], [9, 1.2, 4], 62], ["yard", [76, 2.4, -26], [70, 1.4, 0], 60], ["homes", [0, 5, 58], [4, 1.4, 80], 62]]) fs.writeFileSync(path.join(OUT, n + ".jpg"), Buffer.from((await page.evaluate(([a, b, f]) => look(a, b, f), [a, b, f])).split(",")[1], "base64")); }
ok(!errors.length, "no errors" + (errors.length ? ": " + errors.slice(0, 4).join(" | ") : ""));
await browser.close(); server.close(); console.log(bad ? bad + " FAILED" : "ok"); process.exit(bad ? 1 : 0);

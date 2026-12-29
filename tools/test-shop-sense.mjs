// node tools/test-shop-sense.mjs [--list]
// WHAT A SHOP SELLS FOLLOWS FROM THE SIGN OVER ITS DOOR. Every sign the source can put up in either game is asked what it
// sells (city/trades.js through cityEcon.stockFor). It fails when
//   - a counter sells what its sign does not justify: the words below, written down here and not read from the table;
//   - a good has no row in the catalogue, no place in the counter's three words, or no model of its own (a brown parcel);
//   - an office of the law sells, haggles, hires a guard, pays protection or has a till.
// --list prints every sign with its trade and its goods.
import { readFileSync, readdirSync } from "node:fs";
import { loadGame } from "./lib/city-node.mjs";

const root = new URL("..", import.meta.url).pathname, bad = [], fail = (m) => bad.push(m);

// ---- every sign: `shop("NAME", "kind")`, `{ name, shopKind }` in the towns' own files, and the name pools the small towns draw from
const SIGNS = new Map();
const add = (kind, name, file) => { const k = kind + "|" + name.toUpperCase(); if (!SIGNS.has(k)) SIGNS.set(k, { kind, name, file }); };
const STR = '"((?:[^"\\\\]|\\\\.)*)"';
const SHAPES = [
  [new RegExp("name:\\s*" + STR + '[^{}\\n]*?shopKind:\\s*"(\\w+)"', "g"), 1, 2],
  [new RegExp('shopKind:\\s*"(\\w+)"[^{}\\n]*?name:\\s*' + STR, "g"), 2, 1],
  [new RegExp("\\b(?:shop|UNDER|CORNER|law)\\(" + STR + ',\\s*"(\\w+)"', "g"), 1, 2],
  [new RegExp("\\blaw\\(" + STR, "g"), 1, 0],
  [new RegExp("\\{\\s*kind:\\s*\"(\\w+)\",\\s*name:\\s*" + STR, "g"), 2, 1],
];
const POOL = { food: "food", store: "hardware", gunsmith: "guns", pawn: "pawn", clothing: "clothing", clinic: "hospital" };
function walk(dir) {
  for (const f of readdirSync(root + dir, { withFileTypes: true })) {
    const p = dir + "/" + f.name;
    if (f.isDirectory()) { walk(p); continue; }
    if (!/\.js$/.test(f.name) || /slice_manifest|\/far_/.test(p)) continue;
    const s = readFileSync(root + p, "utf8");
    for (const [re, n, k] of SHAPES) for (const m of s.matchAll(re)) add(k ? m[k] : "security", m[n], f.name);
    if (/settlements|citytemplates/.test(f.name)) for (const m of s.matchAll(/^\s+(food|store|gunsmith|pawn|clothing|clinic): \[(.*?)\],/gm))
      for (const q of m[2].matchAll(new RegExp(STR, "g"))) add(POOL[m[1]], q[1], f.name);
  }
}
["src/city", "src/frontier"].forEach(walk);

const G = loadGame({ frontier: false, device: "desktop" }), C = G.CBZ, E = C.cityEcon, I = E.ITEMS;
const KINDS = new Set(["food", "store", "pharmacy", "hardware", "electronics", "clothing", "boutique", "eyewear", "guns", "pawn", "gas", "gym", "barber", "hospital", "security", "jewelry",
  "bar", "motel", "lodging", "raceway", "arena", "airfield", "transit", "paintball", "drugs", "chop", "bank", "carlot", "casino", "realtor"]);

// ---- where a good stands in the counter's catalogue is what sort of thing it is ("Food/Drink/Liquor/Beer")
const PATH = {};
(function down(T, at, deep) {
  if (Array.isArray(T)) { for (const n of T) { if (PATH[n]) fail("two places in the catalogue: " + n); PATH[n] = at; } if (T.length > 3) fail("more than three words at " + at); return; }
  if (deep && Object.keys(T).length > 3) fail("more than three words at " + at);
  for (const w in T) down(T[w], w ? (at ? at + "/" : "") + w : at, deep + 1);
})(C.shopSorts, "", 0);

// ---- what a word on a sign lets you sell (prefixes of that path); several words on one sign: all of theirs
const EATS = "Food/Eat/Meals Food/Eat/Snacks Food/Drink Food/Eat/Groceries/Larder Food/Eat/Groceries/Fresh Food/Eat/Groceries/Meat/Fish", KIOSK = "Goods/Things/Kiosk", LARDER = "Food/Eat/Groceries Food/Drink Food/Eat/Snacks";
const WORDS = [
  [/\b(sheriff|marshal|police|constable)\b/i, ""],
  [/port authority|harbour office/i, ""],
  [/liquor|off.?licen/i, "Food/Drink Food/Eat/Snacks " + KIOSK],
  [/\bnews|tobacco/i, KIOSK + " Food/Drink/Cold Food/Eat/Snacks"],
  [/duty.?free/i, "Food/Drink/Liquor Food/Eat/Snacks Goods/Health/Toiletries Wear/Extras/Glasses " + KIOSK],
  [/\bfish (market|hall)|^fish$|fishmonger/i, "Food/Eat/Groceries/Meat/Fish Food/Eat/Meals Food/Drink/Cold"],
  [/\bmeats?\b|butcher/i, "Food/Eat/Groceries/Meat Food/Eat/Groceries/Larder Food/Eat/Snacks/Salty Food/Animals"],
  [/\bbread\b|baker/i, "Food/Eat/Snacks/Bakery Food/Eat/Groceries/Larder Food/Drink"],
  [/farm stand|fruit|\bveg/i, "Food/Eat/Groceries/Fresh Food/Eat/Groceries/Larder Food/Drink"],
  [/gelato|ice cream/i, "Food/Eat/Snacks/Sweets Food/Drink"],
  [/caf[eé]|coffee|tea rooms|samovar|bistro/i, "Food/Drink Food/Eat/Snacks Food/Eat/Meals"],
  [/noodle|ramen|pizza|\bslice\b|taco|taqueria|fondue|chowder|diner|grill|canteen|kitchen|chophouse|tavern|\bdeli\b/i, EATS + " Food/Eat/Groceries/Meat"],
  [/\bbooks?\b|bookshop/i, "Goods/Things/Kiosk/Reading"],
  [/optic|spectacle|eyewear/i, "Wear/Extras/Glasses"],
  [/pictures|photo|camera/i, "Goods/Things/Electronics Goods/Hardware/Supplies/Light Goods/Things/Outdoors/Water/Sea " + KIOSK],
  [/telegraph|\bphones?\b/i, "Goods/Things/Electronics Goods/Hardware/Supplies/Light"],
  [/chandler|net loft|rigging|ship'?s stores|\bbait\b/i, "Goods/Hardware Goods/Things/Outdoors Goods/Health/Medicine Arms/Blades Goods/Things/Electronics Goods/Things"],
  [/\barms\b|gun|sporting|ranger outfitters/i, "Arms Goods/Hardware Goods/Things/Outdoors"],
  [/second hand/i, "Goods Wear Arms"],
  [/provisions|general|sundr|(village|town) market$|company store/i, LARDER + " Food/Eat/Meals Goods Wear Food/Animals"],
  [/feed|furrow|grange supply/i, "Food/Animals Food/Eat/Groceries/Fresh Goods/Hardware Wear/Shoes/Boots"],
  [/lumber|timber (supply|yard)|\bsaw\b/i, "Goods/Hardware Goods/Health/Medicine"],
  [/hatter|\bhats?\b/i, "Wear/Extras/Hats"],
  [/botas|\bboots?\b/i, "Wear"],
  [/tailor|menswear/i, "Wear/Clothes/Smart Wear/Shoes/Smart Wear/Extras/Accessories/Leather"],
  [/outfitters/i, "Wear Goods Food/Drink/Cold Food/Eat/Snacks/Salty Arms/Blades"],      // (packs, tents, a knife, something to chew)
  [/outfitters|clothes|threads|apparel|oilskin/i, "Wear Goods Food/Drink/Cold"],
  [/\bsurf/i, "Wear Goods/Things/Outdoors Goods/Health/Toiletries Food/Drink/Cold"],
  [/carpet|blanket|shawl|weaver/i, "Goods/Hardware/House Goods/Things/Outdoors/Water/Beach Wear"],
  [/bail/i, ""],
  [/pawn|loans?\b|money lender/i, "Goods Wear Arms Food/Drink/Liquor"],
  [/jewell?er/i, "Wear/Extras/Accessories Goods"],
  [/barber|cuts/i, "Goods/Health/Toiletries"],
  [/\bspa\b/i, "Goods/Health/Toiletries Goods/Things/Outdoors/Water/Beach Food/Drink/Cold"],
  [/apothecary|pharmac|dispensary|drugs$|farmacia/i, "Goods/Health Goods/Hardware/Supplies/Light Goods/Things Food/Drink/Cold Food/Eat/Snacks Wear/Extras/Glasses"],
  [/hospital|clinic|infirmary/i, "Goods/Health Goods/Things/Kiosk Food/Drink"],
  [/blasting|dynamite|powder house/i, "Arms/Guns/Explosives Goods/Hardware Goods/Health/Medicine"],
];
// ---- and what a plain shop of its kind may have when its sign has none of them ("THE BLUE DOOR")
const PLAIN = {
  food: EATS, store: LARDER + " Goods Food/Animals Food/Eat/Meals", pharmacy: "Goods/Health Goods/Hardware/Supplies/Light Goods/Things Food/Drink/Cold Food/Eat/Snacks Wear/Extras/Glasses",
  hardware: "Goods Wear Arms/Blades Food", electronics: "Goods/Things/Electronics Goods/Hardware/Supplies/Light Goods/Things/Outdoors Goods/Things", clothing: "Wear Goods/Things Goods/Hardware",
  boutique: "Wear", eyewear: "Wear/Extras/Glasses", guns: "Arms Goods/Hardware Goods/Things/Outdoors", pawn: "Goods Wear Arms", gas: "Food Goods",
  gym: "Food/Drink/Cold Food/Eat/Snacks/Salty Food/Eat/Groceries/Fresh Goods/Health Wear/Clothes/Casual Wear/Shoes/Trainers Goods/Things/Outdoors/Water/Beach", barber: "Goods/Health/Toiletries", hospital: "Goods/Health Goods/Things/Kiosk Food/Drink", security: "Arms/Armor Arms Goods/Hardware",
  jewelry: "Wear/Extras Goods", motel: "Food/Drink Food/Eat/Snacks " + KIOSK, lodging: "Food/Drink Food/Eat " + KIOSK, raceway: "Food/Drink Food/Eat/Snacks Food/Eat/Meals Wear Goods/Things/Kiosk",
  arena: "Food/Drink Food/Eat Wear", airfield: "Goods/Things/Outdoors Goods/Hardware Wear/Extras/Glasses Food/Drink Food/Eat/Snacks Food/Eat/Meals " + KIOSK, transit: "Food/Drink Food/Eat/Snacks Food/Eat/Meals Goods/Things/Electronics/Phones " + KIOSK, paintball: "Food/Drink Food/Eat/Snacks Wear Arms",
  drugs: "Drugs",
};
const ARMS_OK = /^(guns|pawn|security|paintball)$/;

// ---- a lot as the counters see one
const lotOf = (s) => ({ kind: s.kind, cx: 0, cz: 0, w: 12, d: 12, town: "Test", building: { name: s.name, w: 12, d: 12, door: { x: 0, z: 6, nx: 0, nz: 1 }, shop: { kind: s.kind, name: s.name }, vendorSpot: { x: 0, z: 0, face: 0 } } });
C.game.mode = "city"; C.game.state = "playing"; C.game.cityInv = {}; C.game.cash = 1000;
const labels = (L) => L.flatMap((r) => [r.id, ...(r.next ? labels(r.next) : [])]);
const used = new Set(), trades = new Set(); let law = 0;
for (const s of SIGNS.values()) {
  if (!KINDS.has(s.kind)) continue;
  const lot = lotOf(s), L = E.stockFor(s.kind, lot), t = C.shopTrade(lot), at = "\"" + s.name + "\" (" + s.kind + ", " + s.file + ")";
  if (t) trades.add(t.id);
  const words = WORDS.filter((w) => w[0].test(s.name)), ok = (words.length ? words.map((w) => w[1]).join(" ") : PLAIN[s.kind] || "").split(" ").filter(Boolean);
  const may = (n) => { const p = PATH[n] || ""; return ok.some((q) => q && (p === q || p.startsWith(q + "/"))); };
  const wrong = L.filter((n) => { used.add(n); return !may(n) || (I[n] && (I[n].gun || I[n].armor || I[n].throwable || I[n].ordnance) && !ARMS_OK.test(s.kind)); });
  if (wrong.length) fail(at + " sells " + wrong.map((n) => n + " [" + (PATH[n] || "no place") + "]").join(", "));
  if (process.argv.includes("--list")) G.print(at + " -> " + (t ? t.id : "plain") + ": " + L.join(", "));
  const office = C.cityLawOffice(lot), saysLaw = /\b(sheriff|marshal|police|constable)\b/i.test(s.name) && s.kind === "security";
  if (saysLaw && !office) fail(at + " is the law and is not a law office");
  if (office || t && t.desk) {
    law++;
    if (L.length) fail(at + " is an office and sells " + L.join(", "));
    if (C.cityTill && C.cityTill.flow && C.cityTill.flow(lot) > 0) fail(at + " takes money over a till");
    if (C.cityTill && C.cityTill.points && C.cityTill.points(lot).length) fail(at + " has a till to rob");
    const ids = labels(C.cityCounterRows({ vendor: lot, pos: { x: 0, y: 0, z: 0 }, name: "Ann Lund", kind: "vendor", cash: 0 }));
    const shop = ids.filter((i) => /^(buy|sell|haggle|guard|work|rk-|goods)/.test(i));
    if (shop.length) fail(at + " offers " + shop.join(", "));
    if (office && !/^(Deputy|Officer)$/.test(office.rank)) fail(at + ": rank " + office.rank);
  }
}
if (!law) fail("no office of the law among the signs: the patterns above read nothing");
for (const k of KINDS) for (const n of E.stockFor(k)) used.add(n);
for (const r of C.shopTrades) if (Array.isArray(r[2].stock)) for (const n of r[2].stock) used.add(n);

// ---- the goods themselves
const box = new G.THREE.Box3(); let models = 0;
for (const n of used) {
  if (!I[n]) { fail("no such thing in the catalogue: " + n); continue; }
  if (!PATH[n]) fail("no place on the counter's menu: " + n);
  if (I[n].gun && !C.itemKind(n)) continue;
  const kind = C.itemKind(n);
  if (!kind || /^(parcel|box|package|bag|default)$/.test(kind)) { fail("drawn as a parcel: " + n + " (" + kind + ")"); continue; }
  const m = C.itemAsset(n); box.setFromObject(m);
  if (box.isEmpty() || !(box.max.y - box.min.y > 0.0005)) fail("no model: " + n); else models++;
}

G.print(bad.length ? "FAIL\n  " + bad.join("\n  ") : "ok: " + SIGNS.size + " signs, " + trades.size + " trades, " + used.size + " goods with a model each (" + models + "), " + law + " offices that sell nothing");
process.exit(bad.length ? 1 : 0);

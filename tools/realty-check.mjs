#!/usr/bin/env node
/* What may be sold, and where a FOR SALE board may stand, in both games.
     node tools/realty-check.mjs [gang|front]
   Fails when a public building can be bought, is on the phone or the agent's
   list or has a board; when a board stands anywhere but at a home or a parcel;
   when a street is a row of boards; when the agency's window is not made of
   homes that are really for sale. */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const print = (t) => process.stdout.write(t + "\n");
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const which = process.argv[2];
if (which !== "gang" && which !== "front") {
  let bad = 0;
  for (const g of ["gang", "front"]) bad += spawnSync(process.execPath, [fileURLToPath(import.meta.url), g], { stdio: "inherit" }).status ? 1 : 0;
  process.exit(bad ? 1 : 0);
}

const { loadGame, bootCity } = await import(path.join(ROOT, "tools/lib/city-node.mjs"));
const G = loadGame({ device: "desktop", frontier: which === "front" });
bootCity(G, { passes: false });
const CBZ = G.CBZ, Z = CBZ.cityZillow, all = Z.listings();
let failed = 0;
const say = (ok, what, list) => {
  if (!ok) failed++;
  print(`${ok ? "ok  " : "FAIL"} ${which}: ${what}${!ok && list && list.length ? "\n       " + list.slice(0, 12).join("\n       ") : ""}`);
};
const label = (r) => `${r.kind} "${r.name}", ${r.address}`;

// by what they are called, so that a kind the ledger has not heard of is caught too
const CIVIC = /\b(city|town|village) hall\b|\bsheriff|\bpolice\b|\bcourt ?house\b|\bpost office\b|\blibrary\b|\bhospital\b|\bfire (station|house|dept|department)\b|\bfederal\b|\bD\.?M\.?V\b|\bcathedral\b|\bchurch\b|\bchapel\b|\belementary\b|\bhigh school\b|\bmonument\b|\bmemorial\b/i;
const civic = all.filter((r) => Z.isPublic(r.lot) || (CIVIC.test(r.name || "") && r.category !== "residence"));
print(`     ${which}: ${all.length} on the ledger, ${civic.length} public`);
say(civic.length > 0, "the ledger knows the public buildings");
const sold = civic.filter((r) => Z.canBuyLot(r.lot) || r.marketable);
say(!sold.length, `no public building can be bought (${civic.length} asked)`, sold.map(label));
let taken = [];
for (const r of civic) {
  const cash = CBZ.game.cash; CBZ.game.cash = 1e12;
  try { Z.buyByLot(r.lot); } catch (e) { taken.push("threw " + e.message); }
  CBZ.game.cash = cash;
  if (Z.isOwned(r)) taken.push(label(r));
}
say(!taken.length, "and none changes hands when it is asked for outright", taken);

const lots = new Set(civic.map((r) => r.lot));
if (CBZ.phoneApps && CBZ.phoneApps.zillowList) {
  const shown = [];
  for (const tab of ["all", "homes", "biz", "land", "hangars"]) for (const it of CBZ.phoneApps.zillowList(tab) || []) if (it.rec && lots.has(it.rec.lot)) shown.push(tab + ": " + it.name);
  say(!shown.length, "none is on the phone", shown);
}
const H = CBZ.cityHome;
if (H && H.market) {
  const shown = [].concat(H.market(true) || [], H.market() || []).map((x) => x.lot || x).filter((l) => lots.has(l));
  say(!shown.length, "none is on the agent's list", shown.map((l) => l.building && l.building.name));
}

// ---- the boards ----
const boards = all.filter((r) => r.lot.forSale);
const odd = boards.filter((r) => r.category !== "residence" && r.category !== "land" && !r.lot.isLandParcel);
say(!odd.length, `boards stand at homes and parcels only (${boards.length})`, odd.map(label));
const town = boards.filter((r) => !r.lot.metroHome && !r.lot.isLandParcel);
say(town.length >= 3, `there are homes to be had (${town.length} with a board in the towns)`);
const crowd = [];
for (const r of town) {
  const near = town.filter((q) => q !== r && Math.hypot(q.lot.cx - r.lot.cx, q.lot.cz - r.lot.cz) < 90);
  if (near.length > 4) crowd.push(`${label(r)}: ${near.length} more within 90 m`);
}
say(!crowd.length, "a street has a couple of boards, not a row of them", crowd);

// ---- the agency's window ----
const book = CBZ.realtorOffice && CBZ.realtorOffice.book && CBZ.realtorOffice.book();
say(!!book && book.cards.length >= 12, `the window is full (${book ? book.cards.length : 0} homes and the feature)`);
if (book) {
  const cards = [book.top].concat(book.cards);
  say(new Set(cards.map((r) => r.lot)).size === cards.length, "no home hangs twice");
  const not = cards.filter((r) => r.category !== "residence" || !Z.canBuyLot(r.lot) && !Z.isOwned(r));
  say(!not.length, "every card can be bought", not.map(label));
  const bare = cards.map((r) => Z.facts(r.id)).filter((f) => !(f && f.price > 0 && f.address && f.beds > 0 && f.baths > 0 && f.sqft > 100));
  say(!bare.length, "every card has a price, an address, beds, baths and square feet", bare.map((f) => JSON.stringify(f)));
  const W = CBZ.homePhoto.wanted(), keys = new Set(W.map((w) => w.key));
  const lost = cards.filter((r) => !keys.has(CBZ.homePhoto.key(r.lot)));
  say(!lost.length, `the catalogue is asked for a picture of each (${W.length} wanted in all)`, lost.map(label));
  say(keys.size === W.length, "no two pictures are filed under one name");
  const f = Z.facts(book.top.id);
  print(`     ${which}: the feature is ${f.name}, ${f.address}, $${Math.round(f.price).toLocaleString("en-US")}, ${f.beds} bed ${f.baths} bath ${f.sqft} sq ft`);
}
say(!(G.errors && G.errors.length), "the city builds without an error", (G.errors || []).map(String));
process.exit(failed ? 1 : 0);

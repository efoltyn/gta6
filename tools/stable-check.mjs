// node tools/stable-check.mjs: the book of your horses. Buy, adopt, sell, tack, feed, brush, vet, a day
// goes by, save and load; and that what is for sale has a real spread of prices.
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let day = 3, hour = 8, bad = 0;
const ok = (v, s) => { if (!v) bad++; console.log((v ? "  ok   " : "  FAIL ") + s); };
const game = { mode: "city", cash: 5000, cityBank: 60000, cityInv: { Hay: 2, Oats: 1, Carrot: 1 }, cityWorld: { version: 2 } };
const CBZ = { CONFIG: {}, game, player: { pos: { x: 0, y: 0, z: 0 } }, cam: { yaw: 0 }, onUpdate() {}, onReset() {}, onAlways() {}, addLandmass() {}, worldDay: () => day, cityHour: () => hour, cityWorldEnsure: () => game.cityWorld, cityEcon: { ITEMS: {} }, cityWildlife: [], city: { note() {}, addCash: (n) => { game.cash += n; } } };
const ctx = vm.createContext({ window: { CBZ }, console, Math, Object, JSON, Map, Array });
CBZ.horses = { BREEDS: eval("(" + /const BREEDS = (\{[\s\S]*?\n  \});/.exec(fs.readFileSync(root + "/src/city/horses.js", "utf8"))[1] + ")") };
for (const f of ["stable", "tackshop"]) vm.runInContext(fs.readFileSync(root + "/src/city/" + f + ".js", "utf8"), ctx, { filename: f });
const S = CBZ.stable, T = CBZ.tackShop;

const a = S.roll({ breed: "quarter", seed: 41 }), b = S.roll({ breed: "quarter", seed: 41 });
ok(JSON.stringify(a) === JSON.stringify(b), "the same number is the same horse: " + a.name + ", " + a.coat + ", " + a.age);
const price = (breed, n) => Array.from({ length: n }, (_, i) => S.worth(S.roll({ breed, seed: i * 7 + 3, lift: breed === "thoroughbred" && i % 5 === 0 ? 1 : 0 }))).sort((x, y) => x - y);
const tb = price("thoroughbred", 400), po = price("pony", 200), qh = price("quarter", 200);
ok(tb[399] > 150000 && tb[200] < 30000, `thoroughbreds $${tb[0]} .. $${tb[200]} .. $${tb[399]}`);
ok(po[0] <= 500 && po[199] < 2500, `ponies $${po[0]} .. $${po[199]}`); ok(qh[100] > 2500 && qh[100] < 7000, `quarter horses $${qh[0]} .. $${qh[100]} .. $${qh[199]}`);
const diff = Array.from({ length: 200 }, (_, i) => { const r = S.roll({ breed: "quarter", seed: i }); return S.asking(r) / S.worth(r); }).sort((x, y) => x - y);
ok(diff[10] < .8 && diff[190] > 1.4, "a good eye pays: asked for " + diff[10].toFixed(2) + " to " + diff[190].toFixed(2) + " of what it is worth");

const h = S.add(a, "bought"); ok(S.owned().length === 1 && S.get(h.id).name === a.name, "bought " + h.name);
const m = S.add(S.roll({ breed: "mustang", seed: 9, wild: 1 }), "adopted"); ok(m.wild > .7, "adopted " + m.name + ", " + S.temper(m));
ok(!S.equip(h.id, "saddle", "saddle_roper"), "no saddle on the peg, none on the horse");
ok(T.buy("saddle_roper") && T.buy("pad_red") && game.cash === 5000 - 1900 - 95, "bought a saddle and a blanket, $" + game.cash + " left");
ok(S.equip(h.id, "saddle", "saddle_roper") && !S.has("saddle_roper") && S.saddleUp(h.id) && h.tack.pad === "pad_red", "saddled: " + JSON.stringify(h.tack));
h.state.hunger = .7; const bond = h.state.bond;
ok(S.feed(h.id, "Hay") === "Hay" && game.cityInv.Hay === 1 && h.state.hunger < .25 && h.state.bond > bond, "fed, " + h.state.hunger.toFixed(2) + " hungry, bond " + h.state.bond.toFixed(3));
ok(S.brush(h.id) && !S.brush(h.id), "brushed once, not twice in an hour");
h.state.hp = .4; h.hurt = .5; const fee = S.vetFee(h); ok(S.vet(h.id) === fee && h.state.hp === 1 && !h.hurt, "the vet, $" + fee);
S.tick(); h.state.energy = .2; h.where = "home:1"; m.where = "out"; day += 1; S.tick();
ok(h.state.energy === 1 && h.state.hunger < .1, "a night in the stable: rested and fed"); day += 6; S.tick(); ok(m.state.hunger <= .8 && m.state.hp > .9, "a week in a field: hungry " + m.state.hunger.toFixed(2) + ", alive");
const keep = JSON.parse(JSON.stringify(game.cityWorld)); game.cityWorld = keep;
ok(S.owned().length === 2 && S.get(h.id).tack.saddle === "saddle_roper", "saved and loaded");
const cash = game.cash, w = S.worth(S.get(h.id)), got = S.sell(h.id); ok(got > 0 && game.cash === cash + got && S.owned().length === 1 && S.has("saddle_roper"), `sold for $${got} (worth $${w}), saddle back on its peg`);
day += 13; S.tick(); ok(S.get(m.id).age === m.age + 1, "a year older"); const L = S.lookOver(S.get(m.id)); ok(L && L.line, "looked over: " + (L && L.line));
console.log(bad ? bad + " FAILED" : "ok"); process.exit(bad ? 1 : 0);

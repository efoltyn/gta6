// Node only. Load the live scripts and build just the wildlife roots. Exercise
// the same transaction, interactions, individual rigs and update drivers as play.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const G = loadGame({ device: frontier ? "phone" : "desktop", frontier });
const C = G.CBZ, g = C.game, care = C.animalCare;
assert.equal(!!C.frontier, frontier);
assert.ok(care && C.cityShopAcquire);
const arena = C.city.arena = { root: new G.THREE.Group(), regions: [] };
const verbs = {}, ticks = {}, notices = [];
const register = C.interactions.register;
C.interactions.register = (kind, o) => { verbs[o.id] = o; return register(kind, o); };
C.onUpdateSorted = (order, fn) => { ticks[order] = fn; };
C.city.note = text => notices.push(text);
C.player.pos.set(10, 0, 12);
C.game.cityInv = {}; C.game.cash = 2000;
C.cityWildlifeStock(arena, { populate() {} });
C._landmassBuilders.find(x => x.order === 96 && String(x.fn).includes("CBZ.DOGS")).fn(arena);
C._landmassBuilders.find(x => x.order === 97 && String(x.fn).includes("registerInteractions")).fn(arena);
const companions = C.updaters.find(x => x.order === 55 && String(x.fn).includes("companionTarget")).fn;
for (const [item,n] of [["Apple", 7], ["Fresh Meat", 16], ["Dog Food", 5], ["Beef Jerky", 4], ["Soda", 1]]) {
  assert.ok(C.cityEcon.stockFor("store").includes(item), "stock " + item);
  assert.equal(C.cityShopAcquire({kind: "store"}, item, n), true, "buy " + item);
  assert.equal(g.cityInv[item], n);
}
assert.ok(g.cash < 2000);
const dog = C.citySpawnDog({x:11,z:12,breed:"lab",seed:415,role:"stray"});
const bear = C.cityWildlifeSpawnAt("polar_bear",12,12);
const deer = C.cityWildlifeSpawnAt("whitetail_deer",13,12);
assert.equal(C.animalFeedTarget("Fresh Meat"), dog);
assert.equal(C.animalFeedTarget("Apple"), deer);
assert.equal(C.animalFeedTarget("Soda"), null);
assert.equal(C.animalFeed(deer, "Fresh Meat"), false);
assert.equal(C.animalFeed(bear, "Dog Food"), false);
assert.equal(C.animalFeed(bear, "Apple"), false);
assert.equal(C.animalFeed(dog, "Soda"), false);
assert.equal(verbs["dog-feed"].label(dog), "Offer Dog Food");
assert.equal(C.itemVerb("Dog Food").id, "feed");
assert.equal(C.cityUseItem("Dog Food"), true);
assert.equal(C.animalFeed(dog), false, "stray feed cooldown");
assert.equal(g.cityInv["Dog Food"], 4);
verbs["dog-pet-stray"].onSelect(dog);
assert.equal(verbs["dog-adopt"].canShow(dog), true);
verbs["dog-adopt"].onSelect(dog);
assert.equal(dog.tamed, true);
assert.equal(verbs["dog-feed-own"].label(dog), "Feed Dog Food");
dog.hp = 12; dog.hunger = .94;
assert.equal(C.animalFeed(dog, "Beef Jerky"), true);
assert.equal(g.cityInv["Beef Jerky"], 3);
assert.ok(dog.hp > 12 && dog.hunger < .7);
for (const [a,n,food] of [[deer,2,"Apple"], [bear,10,"Fresh Meat"]]) {
  assert.equal(C.animalFeedChoice(a), food);
  assert.equal(verbs["animal-tame"].label(a), "Offer " + food);
  for (let i=0;i<n;i++) {
    assert.ok(!a.tamed);
    if (a === bear && !i) {
      const current = C.interactions.current;
      C.interactions.current = () => ({kind:"animal",target:bear});
      assert.equal(C.cityUseItem("Fresh Meat"), true);
      C.interactions.current = current;
    } else assert.equal(verbs["animal-tame"].onSelect(a), true);
  }
  assert.ok(a.tamed);
}
assert.equal(g.cityInv["Fresh Meat"], 6);
assert.equal(g.cityInv.Apple, 5);
for (const species of Object.values(C.WILDLIFE_SPECIES)) {
  assert.ok(C.animalFeedChoice({species}), "store suitable food for " + species.id);
}
const wild = Object.keys(C.cityEcon.ITEMS).find(k => C.cityEcon.ITEMS[k].wild && C.cityEcon.ITEMS[k].meat);
assert.ok(wild); C.cityEcon.add(wild, 1);
assert.equal(C.animalFeedChoice(bear, wild), wild);
assert.equal(C.animalFeedChoice(deer, wild), null);
const oldLOS = C.clearLineOfFire;
C.clearLineOfFire = () => false;
assert.equal(C.animalFeed(bear), false);
C.clearLineOfFire = oldLOS;
deer.pos.y = 8; assert.equal(C.animalFeed(deer), false); deer.pos.y = 0;
const oldSim = C.net.noSim;
C.net.noSim = () => true;
bear.hunger = .99;
assert.equal(C.animalFeed(bear), false);
assert.equal(care.hunt(bear, 2), null);
care.step(bear, 90);
assert.equal(bear.hunger, .99);
assert.equal(g.cityInv["Fresh Meat"], 6);
C.net.noSim = oldSim;
deer.hunger = 1;
care.step(deer, 50);
assert.ok(deer.hp < deer.maxHp);
assert.equal(care.hunt(deer, 2), null);
assert.equal(C.animalFeed(deer), true);
assert.ok(deer.hp === deer.maxHp && deer.hunger < .7);
const human = (x, extras={}) => Object.assign({kind:"ped", name:"Sam", pos:new G.THREE.Vector3(x,0,12), hp:1}, extras);
const victim = human(13);
C.cityPeds = [human(12.1,{inCar:true}), human(12.2,{dead:true}), human(12.3,{armed:true}), victim];
C.cityKillPed = (target, hit, why) => {
  assert.equal(target, victim); assert.equal(hit.attacker, bear);
  assert.equal(why, "mauled"); target.dead = true;
};
assert.equal(care.hunt(bear, 2), victim);
for (let i=0;i<180 && !victim.dead;i++) companions(1/30);
assert.ok(victim.dead, "real companion attack struck the NPC");
assert.ok(!bear._foodTarget && bear.hunger < .3, "lethal contact fed the bear");
for (const id of ["cow", "bison", "gorilla", "goat", "whitetail_deer", "horse", "african_elephant"]) {
  const grazer = {species:C.WILDLIFE_SPECIES[id], pos:deer.pos, hunger:1, tamed:true};
  assert.equal(care.hunt(grazer, 2), null);
}
C.cityPeds = [];
ticks[47.1](.05);
assert.ok(bear._careChew < 2.6 && bear._careChew > 0);
const random = Math.random; Math.random = () => 0;
bear.hunger = 1; care.step(bear, 1);
assert.ok(!care.hunt(bear, 2), "no owner attack before warning expires");
care.step(bear, 31);
assert.equal(care.hunt(bear, 2), C.player);
Math.random = () => .999; // strike instead of a seize (the full predator loop owns a seize)
let damage = 0;
C.cityHurtPlayer = dm => { damage += dm; };
for (let i=0;i<180 && !damage;i++) companions(1/30);
assert.ok(damage > 0, "owner strike used game damage path");
assert.ok(C.animalFeed(bear, "Fresh Meat"));
assert.ok(!bear._foodTarget && !bear.companionBusy);
Math.random = () => .999;
dog.hunger = 1; care.step(dog, 35);
assert.ok(!care.hunt(dog, 2));
Math.random = () => 0;
assert.ok(!care.hunt(dog, 2), "no reroll every tick");
Math.random = random;
assert.ok(notices.some(t => t.includes("turn on you")));
assert.ok(C.animalFeed(dog, "Dog Food"));
const w = C.cityWorldCollect();
assert.equal(w.animalCare.length, 3);
const hp = bear.hp / bear.maxHp, h = bear.hunger;
C.cityWildlife.splice(0);
C.cityDogs.splice(0);
assert.equal(C.cityWorldAdopt(JSON.parse(JSON.stringify(w))), true);
for (let i=0;i<4;i++) care.restore();
assert.equal(C.cityWildlife.length, 3);
const restored = C.cityWildlife.find(a => a.species.id === "polar_bear");
assert.ok(restored.tamed && restored.petName === bear.petName && restored.hunger === h);
assert.ok(Math.abs(restored.hp/restored.maxHp - hp) < .001);
assert.equal(C.cityDogs[0]._dogSeed, 415);
assert.equal(restored._sizeMul, bear._sizeMul);
assert.equal(restored.eatenMass, bear.eatenMass);
restored.pos.x += 1;
care.load(w);
const autosave = {}; care.save(autosave);
assert.equal(autosave.animalCare.length, 3, "autosave mid-restore preserves exactly three pets");
for (let i=0;i<4;i++) care.restore();
assert.equal(C.cityWildlife.length, 3, "repeat restore cannot duplicate pets after moving");
const living = C.cityDogs[0];
living.hunger = 1; living._starving = 80; living.hp = .0001;
ticks[47.4](.05);
assert.equal(living.dead, true, "starvation through native dog death");
restored.hunger = 1; restored._starving = 80; restored.hp = .0001;
ticks[47.1](.05);
assert.ok(restored.dead, "starvation through native wildlife death");
// The guest owns its character ledger and unreplicated animals, never the
// shared peds. Drive netpersist's actual reliable csave / cload handlers.
Object.assign(C.net, {active:true, id:2, hostId:1});
const events = [];
C.net.ws = {readyState:1, sendObj:m => events.push(m)};
C.net._handlers.welcome.find(fn => String(fn).includes("featPersist"))({feat:["persist"]});
const persist = C.always.find(u => u.order === 62 && String(u.fn).includes("featPersist")).fn;
g.state = "playing";
const guestDog = C.citySpawnDog({x:11,z:12,role:"stray",breed:"lab",seed:6871});
const n = g.cityInv["Dog Food"];
assert.ok(C.net.guest());
guestDog.nid = 518;
assert.equal(C.animalFeed(guestDog, "Dog Food"), false, "never feed a network puppet");
delete guestDog.nid;
assert.equal(C.animalFeed(guestDog, "Dog Food"), true);
assert.equal(C.animalFeed(guestDog, "Dog Food"), false);
assert.equal(g.cityInv["Dog Food"], n-1);
verbs["dog-pet-stray"].onSelect(guestDog);
verbs["dog-adopt"].onSelect(guestDog);
assert.equal(guestDog.tamed, true, "local guest dog adoption");
guestDog.hunger = .95; guestDog.eatT = 0;
C.cityPeds = [human(11.5)];
assert.equal(C.cityDogOrder(guestDog, "attack", C.cityPeds[0]), false);
assert.equal(care.hunt(guestDog, 2), null);
ticks[47.4](.05);
assert.ok(guestDog.hunger > .95 && !guestDog._fight);
assert.equal(C.cityPeds[0].hp, 1);
C.player.pos.x += 12;
const start = guestDog.pos.distanceTo(C.player.pos);
const track = C.updaters.find(u=>u.order===46.9 && u.fn.name==="trackPlayer").fn;
for (let i=0; i<40; i++) { track(.05); ticks[47.4](.05); }
assert.ok(guestDog.pos.distanceTo(C.player.pos) < start-1, "guest dog follows its owner");
const guestDeer = C.cityWildlife.find(a=>a.species.id === "whitetail_deer");
guestDeer.pos.x = C.player.pos.x + 1;
guestDeer.hunger = .8;
assert.equal(C.animalFeed(guestDeer, "Apple"), true);
assert.ok(guestDeer.hunger < .5);
persist(61);
const saves = events.filter(m => m.t === "ev" && m.e === "csave");
assert.equal(saves.length, 1);
const save = saves[0].char;
assert.equal(save.ledger.inventory["Dog Food"], n-1);
assert.equal(save.ledger.inventory.Apple, g.cityInv.Apple);
assert.equal(save.ledger.animalCare.find(p=>p.species === "whitetail_deer").hunger, guestDeer.hunger);
assert.equal(save.ledger.animalCare.filter(a => a.seed === 6871).length, 1);
assert.equal(events.filter(m => m.e === "wsave").length, 0);
C.cityWildlife.splice(0); C.cityDogs.splice(0); g.cityInv = {};
for (let pass=0;pass<2;pass++) {
  for (const fn of C.net._evHandlers.cload) fn({char:JSON.parse(JSON.stringify(save))});
  persist(.6);
  for (let i=0;i<4;i++) care.restore();
  assert.equal(g.cityInv["Dog Food"], n-1);
  assert.equal(C.cityDogs.filter(a=>a._dogSeed === 6871).length,1);
}
G.print(JSON.stringify({game:frontier ? "Frontier" : "Gang City", status:"pass", bought:2000-g.cash,
  trust:dog.trust, polarMeals:bear.feeds, ownerDamage:damage, warnings:notices.filter(s=>s.includes("starving")).length,
  restored:w.animalCare.length, deaths:2, guestSaves:saves.length, guestReplays:2}));

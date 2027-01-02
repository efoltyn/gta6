/* A meal is a real unit of inventory. The dog and wildlife drivers still own
   movement, trust, contacts and death. Only the host attacks shared actors. */
(function () {
  "use strict";
  const C = window.CBZ, g = C.game;
  const dogMenu = ["Dog Food", "Dog Treat", "Bone", "Fresh Meat", "Beef Jerky", "Burger", "Hotdog"];
  const meatMenu = ["Fresh Meat", "Beef Jerky", "Burger", "Hotdog"];
  const plants = ["Apple", "Banana", "Bread", "Orange"];
  const horseMenu = ["Carrot", "Apple", "Oats", "Hay", "Sugar Cube", "Bread"];
  // Combat categories alone would make a gorilla hunt people and a fox
  // refuse meat. Diet and combat ability are different questions.
  const carnivores = new Set(["red_fox", "coyote", "garter_snake", "tuna", "marlin", "barracuda",
    "dolphin", "humpback_whale", "manta_ray", "harbor_seal"]);
  const omnivores = new Set(["pig", "wild_boar", "raccoon", "chicken"]);
  const mixed = plants.concat(meatMenu);
  const portions = { "Dog Food": .78, "Dog Treat": .28, Bone: .2, "Beef Jerky": .32, Apple: .44, Banana: .42, Bread: .33, Burger: .48, Hotdog: .38, Hay: .6, Oats: .5, Carrot: .3 };
  const isDog = a => a.kind === "dog";
  const name = a => a.petName || a.name || a.species.name || "Your pet";
  const sim = () => !C.net?.noSim?.();
  // Wildlife has no networld puppets today. Its owner is the same character
  // that owns the food. netpersist sends both together in one csave ledger.
  // Never spend during join, on a remote body or on a future puppet. No
  // second event requests a debit or a pet spawn on another machine.
  function personal(a) {
    if (!sim() && !C.net?.guest?.()) return false;
    return !a || (!a.remote && !a.isRemote && !a.netKind && a.nid == null && a.netId == null);
  }
  const note = text => C.city?.note?.(text, 3);
  const dogType = { kind: "dog" };
  const clamp = v => Math.min(1, Math.max(0, +v || 0));
  function menu(a) {
    if (isDog(a)) return dogMenu;
    const sp = a.species;
    if (!sp || sp.id === "gorilla") return plants;
    if (sp.id === "horse") return horseMenu;
    if (omnivores.has(sp.id)) return mixed;
    return carnivores.has(sp.id) || C.predatorEats?.(sp) || sp._isPred ? meatMenu : plants;
  }
  function choice(a, item) {
    const inv = g.cityInv, items = C.cityEcon?.ITEMS;
    if (!a || !inv || !items || !personal(a)) return null;
    const food = menu(a);
    if (item != null) {
      if (!(inv[item] > 0) || !items[item]) return null;
      return (food.includes(item) || (food !== plants && food !== horseMenu && items[item].meat) ||
        (food === dogMenu && items[item].dogfeed)) ? item : null;
    }
    for (const key of food) if (inv[key] > 0 && items[key]) return key;
    if (food !== plants && food !== horseMenu) for (const key in inv) {
      if (inv[key] > 0 && (items[key]?.meat || (food === dogMenu && items[key]?.dogfeed))) return key;
    }
    return null;
  }
  function clear(a, p) {
    return !C.clearLineOfFire || C.clearLineOfFire(a.x, (a.y || 0) + .78, a.z, p.x, (p.y || 0) + .86, p.z);
  }
  function distance(a, b) {
    const p = a?.pos, q = b?.pos;
    if (!p || !q || Math.abs((p.y || 0) - (q.y || 0)) > 2.3) return Infinity;
    return (p.x-q.x)**2 + (p.z-q.z)**2;
  }
  function eligible(a) {
    if (!a?.species || a.dead || a.ridden || a._seizedBy || a._jawHeld || (a._seizing && !a._foodTarget) ||
        C.player?.dead || C.player?.driving || distance(a, C.player) > 4.2**2) return false;
    if (isDog(a)) return a.tamed || (a.role === "stray" && !a.brain && !a.aggro && !C.dogBrain?.canAdopt(a));
    return !a.external;
  }
  function target(item) {
    const cur = C.interactions?.current?.();
    if (cur?.kind === "animal" || cur?.kind === "dog") {
      const a = cur.target;
      return eligible(a) && choice(a, item) && clear(a.pos, C.player.pos) ? a : null;
    }
    let best = null, d = Infinity;
    for (const a of C.cityWildlife || []) {
      if (!eligible(a)) continue;
      const q = distance(a, C.player);
      if (q < d && choice(a, item) && clear(a.pos, C.player.pos)) { best = a; d = q; }
    }
    return best;
  }
  function offer(a, item) {
    if (!eligible(a) || !clear(a.pos, C.player.pos)) return false;
    if (!C.cityWildlife?.includes(a) && !(isDog(a) && C.cityDogs?.includes(a))) return false;
    const food = choice(a, item);
    if (!food) return false;
    return isDog(a) ? !!C.cityDogFeed?.(a, food) : !!C.cityWildlifeFeed?.(a, food);
  }

  function status(a) {
    if (a.stableId && C.stable) return C.stable.status(a.stableId);
    const h = a.hunger || 0, m = menu(a);
    const diet = m === horseMenu ? "hay or oats" : m === plants ? "fruit or bread" : isDog(a) ? "dog food or meat" : "meat";
    return h >= 1 ? "Starving · needs " + diet : h >= .65 ? "Hungry · needs " + diet :
      h <= .24 ? "Well fed" : "Fed";
  }
  function stop(a) {
    if (a._foodTarget) {
      a._foodTarget = null;
      a.companionBusy = false;
      if (a._fight?.why === "hunger") a._fight = null;
      if (a.companionState === "hunt") a.companionState = "idle";
      if (a._seizing) C.predatorRelease?.(a._seizing, "fed");
      C.creatureEndAttack?.(a);
    }
  }
  function nourish(a, item) {
    // (a horse of yours keeps its own book: city/stable.js)
    if (a.stableId && C.stable) { C.stable.fed(a.stableId, item); a._petCheckIn = 1; a._beatT = 0; return note(name(a) + " ate the " + item.toLowerCase() + " · " + status(a)); }
    const portion = portions[item] || .72;
    if (!Number.isFinite(a.hunger)) a.hunger = .45;
    if (C.wildlifeTraits?.feed) C.wildlifeTraits.feed(a, portion);
    else a.hunger = clamp(a.hunger - portion * .92);
    stop(a);
    a._starving = a._foodScan = a._ownerRisk = a._careWarn = 0;
    if (a.tamed) {
      a.hp = Math.min(a.maxHp, a.hp + Math.max(1, Math.round(a.maxHp * portion * .32)));
      a._petCheckIn = 1; a._beatT = 0;
      note(name(a) + " ate " + item + " · " + status(a));
    }
  }
  function dangerous(a) {
    if (isDog(a)) return (a.species.bite || 0) >= 8;
    const s = a.species;
    return !s.aquatic && !s.venom && !s.constrictor && !a.bird && s.danger >= .55 &&
      (a._sizeEff || s.scale || 1) >= .8 && menu(a) === meatMenu;
  }
  // Only active play counts. At a full stomach a dog has 15 minutes to
  // starvation. Big carnivores burn food sooner. No offline damage.
  function step(a, dt) {
    if (!a.tamed || a.stableId || a.dead || !personal(a) || C.CONFIG?.WILDLIFE_HUNGER === false) return false;
    if (a._foodTarget === C.player && C.player?.dead) kill(a, C.player);
    if (a._foodTarget && (a.stay || a.sit || a.ridden || a._seizedBy || a._jawHeld)) stop(a);
    const h = Number.isFinite(a.hunger) ? a.hunger : .25;
    const seconds = isDog(a) ? 900 : 920 / Math.max(.82, Math.min(1.5, a._sizeEff || a.species.scale || 1));
    a.hunger = clamp(h + dt / seconds);
    const band = a.hunger >= 1 ? 3 : a.hunger >= .86 ? 2 : a.hunger >= .65 ? 1 : 0;
    if (band > (a._careWarn || 0)) {
      const risk = sim() && dangerous(a);
      note(name(a) + (risk && band === 2 ? " is hungry enough to hunt people." :
        risk && band === 3 ? " is starving and could turn on you!" : " · " + status(a)));
    }
    a._careWarn = band;
    if (a.hunger < 1) { a._starving = a._ownerRisk = 0; return false; }
    a._starving = (a._starving || 0) + dt;
    if (a._starving > 45) {
      a.hp = Math.max(0, a.hp - a.maxHp * Math.min(dt, a._starving - 45) / 180);
      if (!a.hp) {
        if (a.ridden && C.cityMountedAnimal?.() === a) C.cityDismount?.(true);
        stop(a); note(name(a) + " died of starvation."); return true;
      }
    }
    return false;
  }
  function vulnerable(a, p) {
    return p && !p.dead && !(p.hp <= 0) && !p.inCar && !p.driving && !p._aircraft && !p.isPlayer &&
      !p.remote && !p.isRemote && !p.armed && !p.crew && !p.hired && !p.detained && !p.cuffed && !p._seizedBy && !(p.ko > 0) &&
      p !== C.city?.playerActor && p !== C.player && p.kind !== "cop" && p.kind !== "security" &&
      p.group?.visible !== false && distance(a, p) < 23**2;
  }
  function canHuntOwner(a) {
    const p = C.player;
    return p && !p.dead && !p.driving && !p._aircraft && !p._seizedBy && !C.outOfJaws?.(p) && distance(a, p) < 8**2;
  }
  function hunt(a, dt) {
    if (!a.tamed || !(a.hunger >= .9) || !dangerous(a) || !sim() || a.stay || a.sit ||
        a.ridden || a.group?.visible === false || a._order || a._seizedBy || a._jawHeld ||
        distance(a, C.player) > 75**2) { stop(a); return null; }
    const old = a._foodTarget;
    if (old === C.player && a._seizing) return old;
    if (old && !(old === C.player ? canHuntOwner(a) : vulnerable(a, old))) stop(a);
    a._foodScan = (a._foodScan || 0) - dt;
    if (a._foodScan > 0) return a._foodTarget;
    a._foodScan = 1.3 + Math.random() * .7;
    if (a._foodTarget && clear(a.pos, old.pos)) return old;
    stop(a);
    let victim = null, dist = 14**2;
    for (const p of C.cityPeds || []) {
      const d = distance(a, p);
      if (d < dist && vulnerable(a, p) && clear(a.pos, p.pos)) { victim = p; dist = d; }
    }
    // One roll per starvation episode, after a grace period. A bonded
    // dog is much less likely to turn than a wild predator.
    if (!victim && a._starving > 30 && !a._ownerRisk && canHuntOwner(a) && clear(a.pos, C.player.pos)) {
      const chance = isDog(a) ? .16 - .12 * clamp(a.loyalty) : .18;
      a._ownerRisk = Math.random() < chance ? 1 : -1;
      if (a._ownerRisk > 0) victim = C.player;
    }
    if (victim) {
      note(name(a) + (victim === C.player ? " has turned on you!" : " is hunting " + (victim.name || "someone") + "!"));
      a._foodTarget = victim;
    }
    return victim;
  }
  // Credit a human meal only after an actual lethal contact.
  function kill(a, victim) {
    if (!sim() || !victim || a._foodTarget !== victim || !(victim.dead || victim.hp <= 0) || distance(a, victim) > 5**2) return;
    stop(a);
    if (!isDog(a)) C.wildlifeCreditMeal?.(a, victim, "human");
    if (C.wildlifeTraits?.feed) C.wildlifeTraits.feed(a, .88);
    else a.hunger = .18;
    a._starving = a._careWarn = a._ownerRisk = 0;
    if (isDog(a)) a.eatT = 3;
    else a._careChew = 2.6;
  }

  // Actors live in the scene. Save just the stable identity, condition and
  // position. Restore one body per tick after the two scene roots exist.
  let pending = [], nextId = 1;
  function save(w) {
    if (!personal()) return;
    const saved = [];
    for (const a of C.cityWildlife || []) {
      if (!a.tamed || a.stableId || a._stableTrial || a.dead || !a.pos || !a.species || !personal(a) || (a.external && !isDog(a))) continue;
      if (!a._careId) a._careId = nextId++;
      saved.push({ id: a._careId, species: a.species.id, breed: isDog(a) ? a.breed : undefined, seed: a._dogSeed,
        name: name(a), health: a.hp / a.maxHp, hunger: a.hunger ?? .25, loyalty: a.loyalty,
        starving: a._starving, risk: a._ownerRisk, stay: !!(a.stay || a.sit), grow: a.grow,
        size: a._sizeMul, mass: a.eatenMass, meals: a.eatenCount,
        x: a.pos.x, z: a.pos.z });
    }
    // Autosaving mid-restore must keep unbuilt bodies without duplicating
    // those already in this scene (including an in-place network rejoin).
    if (pending.length) {
      const seen = new Set(saved.map(r => r.id));
      for (const r of pending) if (!seen.has(r.id)) { saved.push(r); seen.add(r.id); }
    }
    w.animalCare = saved;
  }
  function load(w) {
    pending = personal() && Array.isArray(w.animalCare) ? w.animalCare.filter(r =>
      r && Number.isSafeInteger(r.id) && r.id > 0 && r.health > 0 && typeof r.name === "string" &&
      typeof r.species === "string" && Number.isFinite(r.x) && Number.isFinite(r.z)) : [];
    for (const r of pending) nextId = Math.max(nextId, r.id + 1);
  }
  let askIn = 0;
  const waited = new WeakMap();
  function restore(dt) {
    if (!pending.length || !personal() || !C.player?.pos || !C.cityWildlife) return;
    const r = pending[0];
    if (C.cityWildlife.some(a => a.tamed && !a.dead && a._careId === r.id)) {
      pending.shift(); return;
    }
    if (!r.breed && C.WILDLIFE_SPECIES && !C.WILDLIFE_SPECIES[r.species]) { pending.shift(); return; }
    // not before his eyes; one that has to wait goes to the back, so the others are not held up
    if (C.unseen) {
      if ((askIn -= dt || 0) > 0) return;
      const w = waited.get(r) || 0;
      if (!C.unseen({ x: r.x, z: r.z, r: .7, h: 1.4, waited: w })) { askIn = .25; waited.set(r, w + .25 * pending.length); pending.push(pending.shift()); return; }
    }
    const a = r.breed ? C.citySpawnDog?.({ x: r.x, z: r.z, role: "pet", breed: r.breed, seed: r.seed, name: r.name, tamed: true })
      : C.cityWildlifeSpawnAt?.(r.species, r.x, r.z);
    if (!a) return;
    pending.shift();
    a.tamed = true; a._careId = r.id; a.hunger = clamp(r.hunger);
    a._starving = +r.starving || 0; a._ownerRisk = r.risk || 0;
    if (r.breed) {
      a.loyalty = clamp(r.loyalty);
      if (r.stay) C.cityDogOrder?.(a, "hold");
    } else {
      a.petName = r.name;
      a.stay = !!r.stay;
      if (r.grow != null) a.grow = clamp(r.grow);
      if (r.size > 0) a._sizeMul = Math.min(C.wildlifeTraits?.K_MAX || 1.86, r.size);
      if (r.mass > 0) {
        a.eatenMass = r.mass;
        a.eatenCount = r.meals | 0;
        a._growMul = C.wildlifeTraits?.growth(a) || 1;
      }
      C.wildlifeApplyScale?.(a, a.grow);
    }
    a.hp = a.maxHp * clamp(r.health);
  }
  // (in the first pictures after the card all of them: whoever lay beside him when he left lies there)
  C.onUpdate?.(54, dt => { restore(dt); if (C.openingShot) for (let i = 0; i < 12 && pending.length; i++) restore(dt); });
  C.animalFeedChoice = choice;
  C.animalFeedTarget = target;
  C.animalFeed = offer;
  C.animalCare = { personal, step, hunt, kill, status, nourish, save, load, restore, meatOnly: sp => menu({ species: sp }) === meatMenu, dogFood: () => choice(dogType) };
})();

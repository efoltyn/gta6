/* ============================================================
   city/economy.js — money, items, the city inventory, the buy/sell
   layer, and the REALISTIC market: most people carry little cash, drug
   prices float by supply/demand + heat, stolen goods fence at a haircut,
   and cars have real values you cash out at the chop shop.

   Money is g.cash ($). The city inventory is g.cityInv ({ item: count }).
   ITEMS are tagged so each shop pulls the right stock:
     food / weapon / ammo / drug / wearable / valuable / tool.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const g = CBZ.game;
  const E = (CBZ.CITY && CBZ.CITY.econ) || {};

  // value = base $ price. heal = hunger restored. dmg/rof/ammo = gun stats.
  const ITEMS = {
    // --- food ---
    Burger:        { value: 9,   tag: "food", heal: 42 },
    Hotdog:        { value: 6,   tag: "food", heal: 28 },
    "Pizza Slice": { value: 7,   tag: "food", heal: 34 },
    Soda:          { value: 3,   tag: "food", heal: 12, drink: true },
    "Energy Drink":{ value: 5,   tag: "food", heal: 18, boost: true },
    Fries:         { value: 4,   tag: "food", heal: 20 },
    // REAL GROCERIES, not just counter food. The catalog carried six items,
    // all of them fast food off a counter, which is why a grocer and a farm
    // stand sold you a burger. These are what a market actually has — and,
    // like every other food row, `heal` is the hunger they put back, so they
    // ride the hotbar and eat through the ONE path (city/hunger.js's cityEat).
    // (Five, not six: the shop menu shows `stock.slice(0, 9)`, so a sixth
    // grocery would be a row nobody could ever buy — a stat fiction with a
    // price tag. Everything added here is reachable from a real counter.)
    Apple:         { value: 2,   tag: "food", heal: 10 },
    Bread:         { value: 3,   tag: "food", heal: 24 },
    "Canned Beans":{ value: 3,   tag: "food", heal: 22 },
    Coffee:        { value: 3,   tag: "food", heal: 8,  boost: true },
    Water:         { value: 2,   tag: "food", heal: 6, drink: true },
    // THE SHELF CATALOG (2026-10-31). OWNER: "it should be empty shelves and
    // then real assets, like an apple on the shelf that you can have in your
    // inventory." A gas station, a corner store and a grocer now stock their
    // shelves with ONLY these rows (and the ones above): every one a real
    // model in city/itemassets.js at its real size, bought off the shelf at
    // the till, eaten through cityEat (`heal` is the hunger it puts back).
    // The menu's nine-row limit no longer binds them: shelved goods are
    // bought off the shelf (storegoods.js), not out of the counter list.
    Banana:        { value: 1,   tag: "food", heal: 12 },
    Orange:        { value: 2,   tag: "food", heal: 10 },
    Sandwich:      { value: 6,   tag: "food", heal: 30 },
    Supper:        { value: 8,   tag: "meal", heal: 75, art: "supper" },        // a plate at the landlady's table, eaten there (city/supper.js)
    "Candy Bar":   { value: 2,   tag: "food", heal: 10 },
    Chips:         { value: 2,   tag: "food", heal: 12 },
    // Sealed pet supplies stay in the bag until deliberately offered.
    "Dog Food":    { value: 7,   tag: "petfood", dogfeed: true },
    "Fresh Meat":  { value: 12,  tag: "meat", meat: true, dogfeed: true },
    "Beef Jerky":  { value: 6,   tag: "food", heal: 18 },
    Gum:           { value: 1,   tag: "food", heal: 2 },
    Milk:          { value: 4,   tag: "food", heal: 16, drink: true },
    Cereal:        { value: 5,   tag: "food", heal: 26 },
    // --- what each trade keeps (city/trades.js says who sells which). `art`
    //     names the model in city/itemassets.js, so a new row can never fall
    //     through a name pattern onto the parcel.
    Croissant:     { value: 4,   tag: "food", heal: 18, art: "croissant" },
    Doughnut:      { value: 2,   tag: "food", heal: 16, art: "doughnut" },
    "Cherry Pie":  { value: 6,   tag: "food", heal: 26, art: "pie" },
    Taco:          { value: 4,   tag: "food", heal: 26, art: "taco" },
    Burrito:       { value: 9,   tag: "food", heal: 42, art: "burrito" },
    "Noodle Soup": { value: 12,  tag: "food", heal: 48, art: "noodles" },
    Chowder:       { value: 11,  tag: "food", heal: 44, art: "chowder" },
    "Fried Fish":  { value: 10,  tag: "food", heal: 40, art: "friedfish" },
    Gelato:        { value: 6,   tag: "food", heal: 18, art: "gelato" },
    Fondue:        { value: 28,  tag: "food", heal: 60, art: "fondue" },
    Pancakes:      { value: 8,   tag: "food", heal: 40, art: "pancakes" },
    Tea:             { value: 3, tag: "food", heal: 6, drink: true, art: "tea" },
    Milkshake:     { value: 5,   tag: "food", heal: 22, drink: true, art: "milkshake" },
    Cheese:        { value: 14,  tag: "food", heal: 34, art: "cheese" },
    Corn:          { value: 1,   tag: "food", heal: 8,  art: "corn" },
    Tomato:        { value: 1,   tag: "food", heal: 6,  art: "tomato" },
    Honey:         { value: 9,   tag: "food", heal: 14, art: "honey" },
    Eggs:          { value: 4,   tag: "food", heal: 12, art: "eggs" },
    Crab:          { value: 22,  tag: "food", heal: 36, art: "crab" },
    Prawns:        { value: 16,  tag: "food", heal: 30, art: "prawns" },
    Sausages:      { value: 9,   tag: "food", heal: 34, art: "sausages" },
    Steak:         { value: 18,  tag: "meat", meat: true, dogfeed: true, art: "steak" },
    "Fresh Fish":  { value: 14,  tag: "food", heal: 20, fish: true, wild: true, meat: true, art: "fish" },
    // --- DRINK. `booze` is what it does to your head (city/drinking.js). Its
    //     own tag, so the pocket that feeds you by itself never opens a bottle.
    Beer:          { value: 4,   tag: "liquor", heal: 5, drink: true, booze: 1, art: "beer" },
    "Six-Pack":    { value: 18,  tag: "liquor", opens: ["Beer", 6], art: "sixpack" },
    "Red Wine":    { value: 16,  tag: "liquor", heal: 5, drink: true, booze: 2.5, art: "wine" },
    Whiskey:       { value: 34,  tag: "liquor", heal: 3, drink: true, booze: 3.5, art: "whiskey" },
    Vodka:         { value: 24,  tag: "liquor", heal: 3, drink: true, booze: 3.5, art: "vodka" },
    Rum:           { value: 26,  tag: "liquor", heal: 3, drink: true, booze: 3.5, art: "rum" },
    // --- convenience goods: real things a counter sells that are not food.
    //     `fuel` is litres a can pours into the car you are in (city/fuel.js).
    Cigarettes:      { value: 9,  tag: "goods" },
    Lighter:         { value: 2,  tag: "goods" },
    "Phone Charger": { value: 15, tag: "goods" },
    Batteries:       { value: 5,  tag: "goods" },
    Newspaper:       { value: 2,  tag: "goods" },
    Letter:          { value: 0,  tag: "key" },              // somebody's own (city/carthings.js): worth nothing to anybody else
    "Duct Tape":     { value: 6,  tag: "goods" },
    // what ties a man's hands (city/restrain.js): tape and ties are used up, cuffs come back
    "Zip Ties":      { value: 4,  tag: "goods", art: "zipties" },
    Handcuffs:       { value: 30, tag: "goods", art: "handcuffs" },
    "Motor Oil":     { value: 9,  tag: "goods" },
    "Gas Can":       { value: 25, tag: "goods", fuel: 10 },
    // the newsagent, the bookshop, the camera counter
    Cigar:           { value: 12, tag: "goods", art: "cigar" },
    Magazine:        { value: 6,  tag: "goods", art: "magazine" },
    "Comic Book":    { value: 4,  tag: "goods", art: "comic" },
    Paperback:       { value: 12, tag: "goods", art: "paperback" },
    Hardcover:       { value: 28, tag: "goods", art: "hardback" },
    "Road Map":      { value: 7,  tag: "goods", map: true, art: "roadmap" },
    Postcard:        { value: 1,  tag: "goods", art: "postcard" },
    Film:            { value: 14, tag: "goods", art: "film" },
    "Photo Frame":   { value: 18, tag: "goods", art: "frame" },
    // the barber's shelf, the beach
    Comb:            { value: 3,  tag: "goods", art: "comb" },
    Pomade:          { value: 14, tag: "goods", art: "pomade" },
    Shampoo:         { value: 9,  tag: "goods", art: "shampoo" },
    "Safety Razor":  { value: 16, tag: "goods", art: "razor" },
    Sunscreen:       { value: 11, tag: "goods", art: "sunscreen" },
    "Board Wax":     { value: 5,  tag: "goods", art: "boardwax" },
    "Beach Towel":   { value: 22, tag: "goods", art: "towel" },
    Carpet:          { value: 420, tag: "goods", art: "carpet" },
    "Wool Blanket":  { value: 65, tag: "goods", art: "blanket" },
    "Printed Cloth": { value: 24, tag: "goods", art: "printcloth" },
    Perfume:         { value: 85, tag: "goods", art: "perfume" },
    // the chandler, the feed store, the flying club
    Rope:            { value: 24, tag: "goods", art: "hemprope" },
    "Life Jacket":   { value: 65, tag: "goods", art: "lifejacket" },
    Compass:         { value: 38, tag: "goods", art: "compass" },
    Binoculars:      { value: 140, tag: "goods", art: "binoculars" },
    Lantern:         { value: 32, tag: "goods", art: "lantern" },
    // the outfitter's: what you sleep in, and carry it in
    Backpack:        { value: 95, tag: "goods", art: "backpack" },
    // what money is carried in (city/inventory.js MAKES): bought, it is on you
    "Duffel Bag":    { value: 60, tag: "goods", art: { kind: "moneybag", state: "closed", canvas: 0x2f3a2c, flash: false } },
    Briefcase:       { value: 240, tag: "goods", art: { kind: "stashcase", metal: true, W: 0.37, L: 0.51, HB: 0.118, HL: 0.034 } },
    Tent:            { value: 180, tag: "goods", art: "tentroll" },
    "Sleeping Bag":  { value: 75, tag: "goods", art: "bedroll" },
    "Camp Stove":    { value: 48, tag: "goods", art: "campstove" },
    "Work Gloves":   { value: 14, tag: "goods", art: "gloves" },
    "Seed Packet":   { value: 3,  tag: "goods", art: "seeds" },
    "Chicken Feed":  { value: 18, tag: "goods", art: "feedsack" },
    Headset:         { value: 220, tag: "goods", art: "headset" },
    // --- weapons ---
    Pistol:        { value: 350,  tag: "weapon", gun: "pistol",  dmg: 34, rof: 0.32, ammo: 17 },
    Kestrel:       { value: 825,  tag: "weapon", gun: "kestrel",dmg: 33, rof: 0.128,ammo: 18 },
    Tempest:       { value: 2950, tag: "weapon", gun: "tempest",dmg: 25, rof: 0.072,ammo: 30 },
    Ranger:        { value: 4350, tag: "weapon", gun: "ranger", dmg: 62, rof: 0.285,ammo: 20 },
    Revolver:      { value: 700,  tag: "weapon", gun: "revolver",dmg: 64, rof: 0.5,  ammo: 6 },
    "Desert Eagle":{ value: 1500, tag: "weapon", gun: "deagle",  dmg: 75, rof: 0.4,  ammo: 7 },
    SMG:           { value: 1200, tag: "weapon", gun: "smg",     dmg: 22, rof: 0.09, ammo: 30 },
    Uzi:           { value: 1600, tag: "weapon", gun: "uzi",     dmg: 16, rof: 0.05, ammo: 25 },
    Shotgun:       { value: 900,  tag: "weapon", gun: "shotgun", dmg: 80, rof: 0.85, ammo: 8 },
    Rifle:         { value: 2600, tag: "weapon", gun: "rifle",   dmg: 48, rof: 0.13, ammo: 30 },
    "AK-47":       { value: 3200, tag: "weapon", gun: "ak47",    dmg: 34, rof: 0.097,ammo: 30 },
    LMG:           { value: 6500, tag: "weapon", gun: "lmg",     dmg: 27, rof: 0.075,ammo: 100 },
    Sniper:        { value: 5200, tag: "weapon", gun: "sniper",  dmg: 130,rof: 1.25, ammo: 5 },
    Bazooka:       { value: 9000, tag: "weapon", gun: "bazooka", dmg: 1,  rof: 1.4,  ammo: 1 },
    // "Rocket Launcher" is the same engine launcher as the Bazooka (gun:'bazooka'
    // → fpsmode explosive shoot()), surfaced under the name players asked for so it
    // shows up & buys/equips/fires/explodes through the exact same RPG chain.
    "Rocket Launcher": { value: 9500, tag: "weapon", gun: "bazooka", dmg: 1, rof: 1.4, ammo: 1 },
    // 40mm drum launcher: the RPG's exact explosion (same engine blast data),
    // six lobbed rounds per reload instead of one — see weapons/weapon-data.js.
    "Grenade Launcher": { value: 8500, tag: "weapon", gun: "glauncher", dmg: 1, rof: 0.72, ammo: 6 },
    Bat:           { value: 80,   tag: "weapon", melee: true, dmg: 28 },
    Knife:         { value: 120,  tag: "weapon", melee: true, dmg: 40 },
    Machete:       { value: 260,  tag: "weapon", melee: true, sever: true, dmg: 52 },
    Sword:         { value: 650,  tag: "weapon", melee: true, sever: true, dmg: 64 },
    Katana:        { value: 1200, tag: "weapon", melee: true, sever: true, dmg: 68 },
    Baton:         { value: 95,   tag: "weapon", melee: true, dmg: 22 },
    // --- throwables (lobbed, arcing — see city/combat.js grenade system) ---
    // a real area weapon: power/radius a bit under the RPG. Carried as a COUNT in
    // g.cityGrenades; thrown with [T]. tag:'throwable' so shops stock/sell it.
    "Car Bomb":    { value: 400, tag: "ordnance", ordnance: true, carBomb: true },
    Grenade:       { value: 250,  tag: "throwable", throwable: "grenade", blastPower: 1.0, blastRadius: 5.5 },
    // --- ammo ---
    "Ammo Box":    { value: 60,   tag: "ammo", rounds: 60 },
    // AIRPOWER resupply: a crate of air-to-ground missiles that rearms your F-22
    // / attack chopper (playeraircraft.js spends this to top up its salvo). Priced
    // as a serious munition — owning airpower means paying to keep it armed.
    "Air-to-Ground Missile": { value: 25000, tag: "ammo", missiles: 4, airmunition: true },
    // --- drugs (float per the street market below) ---
    Weed:          { value: 30,   tag: "drug" },
    Coke:          { value: 120,  tag: "drug" },
    Meth:          { value: 90,   tag: "drug" },
    Pills:         { value: 45,   tag: "drug" },
    // --- wearables → DRIP (your visible STATUS; the club's gate). Each has a
    //   'slot' so an outfit is one item per slot (hat/top/outer/bottom/shoes/
    //   glasses/chain/watch/ring) and 'drip' the status it adds when WORN. Three
    //   tiers: cheap STREETWEAR (1-4), mid DESIGNER (5-10), LUXURY (12-30). Money
    //   → clothes → drip → past the rope. Existing pieces kept, now slotted. ----
    //   STREETWEAR — cheap, low drip (a broke fit stays well under CLUB_DRIP):
    // `hatLook` names the entities/headwear.js kind the worn hat puts on the
    // player's head (city/bling.js syncPlayerHat), with its colour.
    Snapback:        { value: 45,   tag: "wearable", slot: "hat",     drip: 1, hatLook: "snapback", hatColor: 0x1b1d22 },
    "Beanie":        { value: 35,   tag: "wearable", slot: "hat",     drip: 1, hatLook: "beanie", hatColor: 0x2a2d33 },
    Hoodie:          { value: 90,   tag: "wearable", slot: "top",     drip: 2 },
    Tee:             { value: 40,   tag: "wearable", slot: "top",     drip: 1 },
    Tracksuit:       { value: 180,  tag: "wearable", slot: "outer",   drip: 3 },
    "Cargo Pants":   { value: 70,   tag: "wearable", slot: "bottom",  drip: 2 },
    "Ripped Jeans":  { value: 80,   tag: "wearable", slot: "bottom",  drip: 2 },
    // `shoe` NAMES THE REAL ONE (entities/shoepack.js): what stands on the shelf, lies in the bag and goes on the feet.
    Sneakers:      { value: 220,  tag: "wearable", slot: "shoes",   drip: 3, shoe: "court" },
    Jordans:         { value: 280,  tag: "wearable", slot: "shoes",   drip: 4, shoe: "highs" },
    // `blingLook` NAMES THE LOOK bling.js mounts (its LOOK_SLOT table also
    // decides which body slot it hangs on). Declared here rather than left to
    // bling.js's keyword fallback because a keyword ladder cannot tell a grill
    // from a pair of shades or an EARRING from a ring — and that last one shipped
    // as a real bug: the player wore nothing and a ped wore a stray ring glint.
    Sunglasses:    { value: 140,  tag: "wearable", slot: "glasses", drip: 2, blingLook: "shades" },
    // THE EYEWEAR WALL (the "SHADES" storefront, buildings.js SHOPS). One shop
    // kind needs more than two frames on its shelves or it is a shop selling
    // one thing twice — so the glasses slot gets a real ladder, each rung a
    // DISTINCT look bling.js actually mounts on the face (city/bling.js
    // _looks), not the same lens at three prices.
    "Retro Frames":  { value: 95,   tag: "wearable", slot: "glasses", drip: 2, blingLook: "shadesRetro" },
    "Sport Wraps":   { value: 210,  tag: "wearable", slot: "glasses", drip: 3, blingLook: "shadesSport" },
    Aviators:        { value: 290,  tag: "wearable", slot: "glasses", drip: 4, blingLook: "shadesAviator" },
    Earrings:      { value: 320,  tag: "wearable", slot: "chain",   drip: 3, blingLook: "earrings" },
    //   DESIGNER — mid drip (a full designer fit clears CLUB_DRIP, not VIP):
    "Bomber Jacket": { value: 650,  tag: "wearable", slot: "outer",   drip: 6 },
    "Silk Shirt":    { value: 520,  tag: "wearable", slot: "top",     drip: 6 },
    "Designer Jeans":{ value: 480,  tag: "wearable", slot: "bottom",  drip: 5 },
    Loafers:         { value: 560,  tag: "wearable", slot: "shoes",   drip: 6, shoe: "penny" },
    "Designer Shades":{ value: 420, tag: "wearable", slot: "glasses", drip: 5, blingLook: "shadesDesigner" },
    "Fedora":        { value: 380,  tag: "wearable", slot: "hat",     drip: 5, hatLook: "fedora", hatColor: 0x3b3a38 },
    "Designer Jacket": { value: 450, tag: "wearable", slot: "outer", drip: 5 },
    "Gold Chain":  { value: 600,  tag: "wearable", slot: "chain",   drip: 7,  blingLook: "chainGold" },
    "Diamond Ring":{ value: 1500, tag: "wearable", slot: "ring",    drip: 10, blingLook: "ring" },
    //   LUXURY — high drip (only a luxury fit reaches VIP_DRIP):
    "Tailored Suit": { value: 4200, tag: "wearable", slot: "outer",   drip: 18 },
    "Velvet Blazer": { value: 3200, tag: "wearable", slot: "outer",   drip: 15 },
    "Dress Shoes":   { value: 1100, tag: "wearable", slot: "shoes",   drip: 9, shoe: "oxford" },
    Rolex:         { value: 2200, tag: "wearable", slot: "watch",   drip: 14, blingLook: "watchGold" },
    "Iced Watch":    { value: 12000,tag: "wearable", slot: "watch",   drip: 24, blingLook: "watchIced" },
    "Iced Chain":    { value: 8500, tag: "wearable", slot: "chain",   drip: 22, blingLook: "chainIced" },
    // the grill's econ slot is "glasses" (it is a FACE piece) but it hangs on
    // the mouth — the declared look is what keeps it off the eyes.
    "Diamond Grill": { value: 1800, tag: "wearable", slot: "glasses",drip: 12, blingLook: "grill", art: "grill" },
    "Diamond Pinky": { value: 9000, tag: "wearable", slot: "ring",    drip: 20, blingLook: "ringPinky" },
    Fur:             { value: 6000, tag: "wearable", slot: "outer",   drip: 16 },
    // --- valuables (loot → fence at pawn) ---
    Wallet:        { value: 40,   tag: "valuable" },
    Phone:         { value: 110,  tag: "valuable" },
    Laptop:        { value: 380,  tag: "valuable" },
    "Cash Stack":  { value: 500,  tag: "valuable" },
    "Gold Bar":    { value: 3000, tag: "valuable" },
    // a folded paper of graded stones, as the trade keeps them: what is in a jeweller's safe (city/bank.js citySafe stones)
    "Loose Diamonds": { value: 22000, tag: "valuable" },
    // --- WHAT PEOPLE PAWN (city/pawnshop.js): the goods on a broker's shelves,
    // each a real model you take off the shelf and pay for, or fence back ---
    "Electric Guitar": { value: 480, tag: "valuable" },
    "Acoustic Guitar": { value: 260, tag: "valuable" },
    "Flat TV":         { value: 340, tag: "valuable" },
    "Guitar Amp":      { value: 190, tag: "valuable" },
    "Power Drill":     { value: 120, tag: "valuable" },
    "Flowers":         { value: 14, tag: "goods", art: "flowers" },            // for somebody in a hospital bed (city/hospital.js)
    "Deadbolt":        { value: 90, tag: "goods", art: "deadbolt" },          // fitted at your own flat's door (city/homedoor.js)
    "Steel Door":      { value: 1200, tag: "goods", art: "steeldoor" },
    Toolbox:           { value: 90,  tag: "valuable" },
    Camera:            { value: 260, tag: "valuable" },
    "Game Console":    { value: 210, tag: "valuable" },
    Boombox:           { value: 80,  tag: "valuable" },
    Speakers:          { value: 150, tag: "valuable" },
    // --- LUXURY VALUABLES (the wealth catalog: the jackpot fences) ----------
    // tag:"valuable" with a real pawn `value`. `luxe:true` marks the >=$90k
    // mega-items so other systems can gate their rarity + flag them as jackpots.
    // Watches climb from the everyday Omega up to the obscene Richard Mille.
    // These are LOOT rows, not wardrobe rows, so they carry no `blingLook`:
    // bling.js's keyword fallback is what puts them on a body, and it is
    // written against exactly these names (Omega = steel, Audemars = Royal-Oak
    // octagon, Patek = gold dress, Richard Mille = carbon tonneau, Tiara = the
    // head arc, Engagement Ring = the rock). Rename one and it goes plain.
    "Designer Bag":      { value: 6000,    tag: "valuable" },
    Omega:               { value: 4000,    tag: "valuable" },
    // (note: "Rolex" also exists as a wearable wristpiece; this valuable is the
    // lifted-loot version that fences at the pawn for its pawn value.)
    "Audemars Piguet":   { value: 90000,   tag: "valuable", luxe: true },
    "Patek Philippe":    { value: 350000,  tag: "valuable", luxe: true },
    "Richard Mille":     { value: 900000,  tag: "valuable", luxe: true },
    "Tennis Bracelet":   { value: 60000,   tag: "valuable" },
    "Diamond Necklace":  { value: 250000,  tag: "valuable", luxe: true },
    // a tiara only a mob wife / heiress wears — part of her seven-figure set.
    // Kept RARE in rollValuables so it stays a jackpot, not a common drop.
    "Diamond Tiara":     { value: 1200000, tag: "valuable", luxe: true },
    // the crown jewel: a rare ring is a life-changing score. The truly absurd
    // 5,000,000 stone is gated even rarer in rollValuables.
    "Engagement Ring":   { value: 5000000, tag: "valuable", luxe: true },
    "Briefcase of Cash": { value: 80000,   tag: "valuable" },
    "Bearer Bonds":      { value: 500000,  tag: "valuable", luxe: true },
    "Art Piece":         { value: 200000,  tag: "valuable", luxe: true },
    // --- tools ---
    // --- keys: things that open a specific door, and only that door. Tagged
    //     `key` so NO shop ever stocks one: a key is found or taken, never
    //     bought (owner, 2026-08-18: "a box doesn't open up for money, it
    //     opens up with a key"). The seal comes off its plinth inside the
    //     government strongroom (city/govcomplex.js) and is what the office
    //     contract on the hitman wall reads.
    "City Seal":   { value: 1500, tag: "key" },
    // the key to the room you rented for the night (world/island_lodging.js):
    // handed over at the desk, it opens that door, it goes back at checkout
    "Room Keycard":{ value: 0, tag: "key" },
    "Motel Key":   { value: 0, tag: "key" },
    Lockpick:      { value: 90,   tag: "tool" },
    Crowbar:       { value: 70,   tag: "tool" },
    // a hand torch: its use is LIGHT (systems/playerflashlight.js), never a swing
    Flashlight:    { value: 25,   tag: "tool" },
    "Burner Phone":{ value: 60,   tag: "tool" },
    Medkit:        { value: 150,  tag: "tool", medkit: 40 },
    // a roll of gauze: one wrap over one open wound (systems/vitals.js). You
    // do it yourself, hands on the hole for a few seconds; it does not heal
    // anything, it stops the bleeding. Cheap, and on every first-aid shelf.
    Bandage:       { value: 12,   tag: "tool", bandage: true },
    // the shelf's first aid: a soft zip kit (less than the trauma Medkit) and a
    // blister strip of painkillers. Both heal through the same "Patch up" verb.
    "First Aid Kit": { value: 45, tag: "tool", medkit: 25 },
    Painkillers:   { value: 8,    tag: "tool", medkit: 10 },
    "Body Armor":  { value: 400,  tag: "tool", armor: 50, kit: "softVest" },
    // --- B7: RESOURCES (harvested from city nodes — trees/rocks/scrap piles;
    // see systems/resources.js) + the two gathering TOOLS (bought/looted —
    // crafting is deleted). Hatchet/Pickaxe also carry melee:true/dmg so
    // equipping one routes through the EXACT SAME slot city/combat.js already
    // uses for Bat/Knife (CBZ.cityGiveWeapon → g.cityMeleeWeapon) with zero
    // special-casing — weaponFeel() just doesn't recognize their name, so
    // they swing with the plain "melee" profile rather than a tuned one.
    Wood:          { value: 2,   tag: "resource" },
    Stone:         { value: 3,   tag: "resource" },
    Scrap:         { value: 4,   tag: "resource" },
    Hatchet:       { value: 40,  tag: "tool", melee: true, sever: true, dmg: 44 },
    Pickaxe:       { value: 45,  tag: "tool", melee: true, dmg: 38 },
    Shovel:        { value: 30,  tag: "tool", melee: true, dmg: 34 },
    "Scout Drone": { value: 900, tag: "tool", fly: 1 },   // flown by its own camera (systems/quadcopter.js)
    "FPV Drone":   { value: 400, tag: "tool", fly: 1 },   // the same with a warhead under it: it does not come back
    Wingsuit:      { value: 2400, tag: "tool", worn: 1 },  // flown from an aircraft or a roof (city/bailout.js); a parachute comes with it
    Parachute:     { value: 600, tag: "tool", worn: 1 },   // an aircraft has one for everybody; this one is his, for roofs
    "Riot Shield":      { value: 480, tag: "tool" },          // on his left arm beside the pistol, on his back beside a rifle (systems/shieldhand.js)
    "Ballistic Shield": { value: 3400, tag: "tool" },
    Snowboard:     { value: 320, tag: "tool" },          // on the bar like a gun; taken out on snow or sand he is on it (city/snowboard.js)
    Ladder:        { value: 90,  tag: "tool" },          // a double one, with hooks: over a wall and down the other side (frontier/breach.js)
  };

  // ============================================================
  //  COMPOSABLE WARDROBE CATALOG — the NEW buy/wear pipeline (contract C)
  // ------------------------------------------------------------
  //  These entries are addressed by a canonical `visualId` (NOT by their map
  //  key) so the storefront modules (clothingstore.js / jewelry.js / pawnshop.js)
  //  and the rig painter (clothes.js: cityComposableSpec / cityApplyComposite)
  //  all reference the EXACT same string. They layer onto a PLAIN civilian base
  //  one item per slot, so dressing up is composable instead of a single canned
  //  outfit. tag:"clothing" / tag:"jewelry" keep them OUT of the legacy
  //  "wearable" shop stock + fence paths (those filter tag==="wearable"); the new
  //  modules pull them via cityEcon.itemsByTag(). Prices are research-grounded:
  //  a plain tee ~$40, a collared shirt $60–120, a real (non-fused) blazer
  //  $200–600, ties $40–90, a bowtie ~$50, white trousers ~$80, a bomber ~$300,
  //  a tuxedo ~$2,500; watches climb from an everyday steel piece up through a
  //  diver, a gold case, to a fully iced-out diamond watch.
  //
  //  visualId vocabulary (MUST equal clothes.js / contract [A]):
  //    shirt_white, shirt_<c>_collar, blazer_<c>, tie_<c>, bowtie_black,
  //    pants_white, jacket_bomber, tuxedo   (<c> ∈ a sensible subset of
  //    navy/charcoal/burgundy/forest/white/black/red/silver/royal/pink/tan)
  //  jewelry visualIds map to bling.js looks where one exists; gaps noted.
  // ------------------------------------------------------------
  // colors carried so the catalog can tint the rack sample + the rig without a
  // second lookup. hex matches the sensible tailoring palette.
  const FIT_HEX = {
    navy: 0x27324a, charcoal: 0x3a3f47, burgundy: 0x5d2230, forest: 0x27432f,
    white: 0xf2f2f2, black: 0x1b1d22, red: 0xb23030, silver: 0xb9c0c8,
    royal: 0x2f5fd0, pink: 0xe4a7bd, tan: 0xc3a373,
  };
  function clothing(visualId, slot, drip, price, label, hex) {
    ITEMS[label] = { value: price, tag: "clothing", slot: slot, drip: drip, visualId: visualId, label: label, hex: hex };
  }
  function jewel(visualId, slot, drip, price, label, look) {
    ITEMS[label] = { value: price, tag: "jewelry", slot: slot, drip: drip, visualId: visualId, label: label, blingLook: look, luxe: price >= 90000 };
  }

  // ---- CLOTHING (composable, layered on the plain base) --------------------
  // shirts (slot top). white tee is the cheap default everyone can afford.
  clothing("shirt_white", "top", 1, 40, "White Tee", FIT_HEX.white);
  // collared dress shirts in a tailoring palette ($60–120 by color/finish).
  clothing("shirt_white_collar",    "top", 3, 80,  "White Collared Shirt",    FIT_HEX.white);
  clothing("shirt_navy_collar",     "top", 3, 75,  "Navy Collared Shirt",     FIT_HEX.navy);
  clothing("shirt_charcoal_collar", "top", 3, 70,  "Charcoal Collared Shirt", FIT_HEX.charcoal);
  clothing("shirt_burgundy_collar", "top", 4, 95,  "Burgundy Collared Shirt", FIT_HEX.burgundy);
  clothing("shirt_pink_collar",     "top", 4, 110, "Pink Collared Shirt",     FIT_HEX.pink);
  clothing("shirt_royal_collar",    "top", 3, 65,  "Royal Collared Shirt",    FIT_HEX.royal);
  // blazers (slot outer). a real half-canvas blazer, not a fused $80 slab.
  clothing("blazer_navy",     "outer", 8,  280, "Navy Blazer",     FIT_HEX.navy);
  clothing("blazer_charcoal", "outer", 8,  300, "Charcoal Blazer", FIT_HEX.charcoal);
  clothing("blazer_burgundy", "outer", 9,  420, "Burgundy Blazer", FIT_HEX.burgundy);
  clothing("blazer_forest",   "outer", 9,  380, "Forest Blazer",   FIT_HEX.forest);
  clothing("blazer_black",    "outer", 10, 600, "Black Blazer",    FIT_HEX.black);
  clothing("blazer_tan",      "outer", 8,  260, "Tan Blazer",      FIT_HEX.tan);
  // ties (slot tie — a thin chest strip layered over the shirt) $40–90.
  clothing("tie_navy",     "tie", 2, 50, "Navy Tie",     FIT_HEX.navy);
  clothing("tie_charcoal", "tie", 2, 45, "Charcoal Tie", FIT_HEX.charcoal);
  clothing("tie_burgundy", "tie", 3, 70, "Burgundy Tie", FIT_HEX.burgundy);
  clothing("tie_forest",   "tie", 2, 60, "Forest Tie",   FIT_HEX.forest);
  clothing("tie_red",      "tie", 3, 90, "Red Power Tie", FIT_HEX.red);
  clothing("tie_silver",   "tie", 3, 75, "Silver Tie",   FIT_HEX.silver);
  // bowtie (slot tie — the formal alternative, at the collar).
  clothing("bowtie_black", "tie", 4, 50, "Black Bow Tie", FIT_HEX.black);
  // white trousers (slot bottom) — the summer/formal bottom.
  clothing("pants_white", "bottom", 4, 80, "White Trousers", FIT_HEX.white);
  // bomber (slot outer) — solid shell w/ ribbed hem, a streetwear staple.
  clothing("jacket_bomber", "outer", 6, 300, "Black Bomber", FIT_HEX.black);
  // tuxedo (slot outer) — the painted formal special; the apex of the rack.
  clothing("tuxedo", "outer", 20, 2500, "Evening Tuxedo", FIT_HEX.black);

  // ---- PAINTED FULL-LOOK SUITS (visualId "suit_N" ↔ clothes.js SUIT_STYLES[N]) ----
  // These are the apex of the rack: complete painted tailoring (jacket+shirt+
  // trousers in one look), each a distinct SUIT_STYLES index. Slot "suit" so
  // they occupy the dedicated suit slot (one suit at a time). Prices climb with
  // tailoring: 2-piece business < pinstripe/3-piece/DB < color/pattern < tux.
  const SUIT_CAT = [
    // [index, label, price]  — index MUST match clothes.js SUIT_STYLES order
    [0, "Charcoal Suit", 900], [1, "Navy Suit", 900], [2, "Mid-Grey Suit", 850], [3, "Black Suit", 950],
    [4, "Navy Pinstripe Suit", 1300], [5, "Charcoal Pinstripe Suit", 1300],
    [6, "Navy Double-Breasted Suit", 1600], [7, "Charcoal Double-Breasted Suit", 1600],
    [8, "Charcoal 3-Piece Suit", 1900], [9, "Navy 3-Piece Suit", 1900], [10, "Burgundy 3-Piece Suit", 2100],
    [11, "Tan Suit", 1100], [12, "Olive Suit", 1150], [13, "Burgundy Dinner Suit", 2400],
    [14, "Powder-Blue Suit", 1250], [15, "All-White Suit", 1800],
    [16, "Brown Glen-Check Suit", 1700], [17, "Grey Windowpane Suit", 1700],
    [18, "Black Shawl Tuxedo", 2600], [19, "Midnight-Blue Tuxedo", 2900],
    [20, "White Dinner Jacket", 3200], [21, "Double-Breasted Peak Tuxedo", 3400],
    // 22–28 are work uniforms, with their own acquisition paths.
    [29, "Sand Linen Suit", 1450], [30, "Forest Tweed Suit", 1750], [31, "Slate Chalk-Stripe Suit", 2050],
    [32, "Ivory Waistcoat Suit", 2350], [33, "Plum Velvet Tuxedo", 3600], [34, "Ivory Peak Tuxedo", 3950],
  ];
  const SUIT_HEX = [0x2c2f36, 0x1c2438, 0x53585f, 0x191a1f, 0x1b2236, 0x2b2e35, 0x1a2236, 0x2a2d34,
    0x2c2f36, 0x1c2438, 0x4a1c28, 0xae9468, 0x55582f, 0x5a1f2c, 0x7d9bb8, 0xe9e7df,
    0x6e5c44, 0x595d63, 0x16171c, 0x141a2e, 0xeae8e0, 0x16171c];
  Object.assign(SUIT_HEX, {29:0xc6b393, 30:0x384738, 31:0x38475b, 32:0x343339, 33:0x44213d, 34:0xe9dfc7});
  SUIT_CAT.forEach(function (s) {
    clothing("suit_" + s[0], "suit", s[0] >= 33 || (s[0] >= 18 && s[0] <= 21) ? 26 : (s[0] === 30 || s[0] === 32 || (s[0] >= 8 && s[0] <= 10) ? 18 : 14), s[2], s[1], SUIT_HEX[s[0]]);
  });

  // ---- STREETWEAR / CASUAL full-looks (painted; slot outer/top) ----
  clothing("chore_indigo", "outer", 5, 165, "Indigo Chore Coat", 0x293d56);
  clothing("varsity_cream", "outer", 8, 335, "Cream Varsity Jacket", 0xe3dbc3);
  clothing("dress_wine", "outer", 10, 355, "Wine Dress", 0x682035);
  clothing("hoodie",        "outer", 4,  90,  "Hoodie",          0x7a4a3a);
  clothing("hoodie_grey",   "outer", 4,  90,  "Grey Hoodie",     0x4a4d54);
  clothing("hoodie_black",  "outer", 5,  120, "Black Hoodie",    0x1c1d22);
  clothing("puffer",        "outer", 7,  240, "Puffer Jacket",   0x223a55);
  clothing("denim_jacket",  "outer", 6,  160, "Denim Jacket",    0x3c5a7a);
  clothing("varsity",       "outer", 8,  320, "Varsity Jacket",  0x6e1f2b);
  clothing("graphic_tee",   "top",   2,  45,  "Graphic Tee",     0x1c1d22);
  clothing("tracksuit",     "outer", 5,  180, "Tracksuit",       0x2bb673);
  clothing("tracksuit_red", "outer", 5,  180, "Red Tracksuit",   0xb22a2a);
  clothing("tracksuit_navy","outer", 5,  180, "Navy Tracksuit",  0x1c2440);

  // ---- WORK / SERVICE full-looks (painted uniforms anyone can buy) ----
  clothing("coveralls",     "outer", 4,  110, "Coveralls",       0x394a5a);
  clothing("chef",          "outer", 6,  150, "Chef Whites",     0xf0efe9);
  clothing("waiter",        "outer", 7,  200, "Waiter Set",      0x16171c);
  clothing("pilot",         "outer", 9,  420, "Pilot Uniform",   0xeef0f2);

  // ---- DRESSES (painted A-line; slot outer — a full look) ----
  clothing("dress_black",   "outer", 9,  260, "Black Dress",     0x1c1d22);
  clothing("dress_red",     "outer", 9,  290, "Red Dress",       0x8a1f28);
  clothing("dress_navy",    "outer", 9,  250, "Navy Dress",      0x1c2438);
  clothing("dress_emerald", "outer", 10, 340, "Emerald Dress",   0x1d5a44);
  clothing("dress_white",   "outer", 10, 380, "White Dress",     0xe9e7df);
  clothing("sundress",      "outer", 6,  140, "Gingham Sundress", 0xf0d9a0);
  clothing("sundress_blue", "outer", 6,  140, "Blue Sundress",   0xbcd6ea);

  // ---- JEWELRY (composable; renders via bling.js real meshes) --------------
  // `look` is bling.js's LOOK NAME and bling.js reads it FIRST — before any
  // keyword guess — so this column is the contract, not a hint. Every name
  // below exists in bling.js's look table (see LOOK_SLOT there); a typo shows
  // up as an unclassified row in CBZ.cityBlingAudit().
  // watches (slot watch). steel = everyday case; diver = sport tool watch (dark
  // bezel + lume pip — it has its OWN look and used to be pointed at the steel
  // one); gold = a precious-metal case; iced = a diamond-paved bust-down.
  jewel("watch_steel", "watch", 6,  1200,  "Steel Watch",        "watchSteel");
  jewel("watch_diver", "watch", 9,  8000,  "Diver Watch",        "watchDiver");
  jewel("watch_gold",  "watch", 14, 18000, "Gold Watch",         "watchGold");
  jewel("watch_iced",  "watch", 26, 45000, "Iced-Out Watch",     "watchIced");
  // (the rest of a watch counter, cheapest first: entities/watch.js makes each, its LOOK_STYLE names them)
  for (const w of [
    ["watch_digital", 1, 45, "Digital Watch", "watchDigital"], ["watch_shock", 2, 150, "Shock Watch", "watchSport"], ["watch_field", 3, 260, "Field Watch", "watchField"], ["watch_mesh", 3, 320, "Mesh-Band Watch", "watchMesh"],
    ["watch_smart", 3, 400, "Smart Watch", "watchSmart"], ["watch_pilot", 4, 640, "Pilot Watch", "watchPilot"], ["watch_black", 6, 1400, "Black-Dial Watch", "watchBlack"], ["watch_chrono", 7, 2900, "Racing Chronograph", "watchChrono"],
    ["watch_dress", 9, 6800, "Gold Dress Watch", "watchDress"], ["watch_twotone", 9, 7400, "Two-Tone Watch", "watchTwoTone"], ["watch_blue", 9, 8600, "Blue Diver Watch", "watchBlue"], ["watch_tank", 10, 9200, "Gold Rectangle Watch", "watchTank"],
    ["watch_gmt", 10, 9800, "Dual-Time Watch", "watchGMT"], ["watch_moon", 12, 14500, "Moonphase Watch", "watchMoon"], ["watch_thin", 16, 28000, "Thin Gold Watch", "watchPatek"], ["watch_octagon", 17, 32000, "Octagon Steel Watch", "watchAP"],
    ["watch_tonneau", 22, 95000, "Skeleton Racer Watch", "watchRM"],
  ]) jewel(w[0], "watch", w[1], w[2], w[3], w[4]);
  jewel("watch_repeater", "watch", 53, 3200000, "Imperial Minute Repeater", "watchRepeater");
  jewel("watch_bluewater", "watch", 46, 1800000, "Bluewater Tourbillon", "watchBluewater");
  jewel("chain_regent", "chain", 51, 2700000, "Regent Diamond Collar", "chainRegent");
  jewel("ring_monarch", "ring", 41, 1250000, "Monarch Signet Ring", "ringMonarch");
  // chains (slot chain). bling.js chainGold / chainIced looks map 1:1.
  jewel("chain_gold",  "chain", 7,  600,   "Gold Curb Chain",  "chainGold");
  jewel("chain_iced",  "chain", 22, 8500,  "Iced Curb Chain",  "chainIced");
  // ring (slot ring). bling.js `ring` = a band round the finger with a stone.
  jewel("ring_diamond", "ring", 10, 1500,  "Solitaire Ring", "ring");
  // grill (slot glasses — the mouth piece rides the face slot like the legacy
  // Diamond Grill, and the look is what sends it to the MOUTH). bling.js has a
  // real grill (six teeth) — this row used to claim it did not and fall back to
  // the ring glint, which is why a $4,000 grill showed up as a dot on a hand.
  jewel("grill_diamond", "glasses", 12, 4000, "Six-Tooth Grill", "grill");
  ITEMS["Six-Tooth Grill"].art = "grill";

  // (a word of the workshop stood on six price tags, "Gold Chain (Composable)": who carries one under its old name still has it)
  Object.entries({"Bomber Jacket (Composable)": "Black Bomber", "Tuxedo (Composable)": "Evening Tuxedo", "Gold Chain (Composable)": "Gold Curb Chain", "Iced Chain (Composable)": "Iced Curb Chain", "Diamond Ring (Composable)": "Solitaire Ring", "Diamond Grill (Composable)": "Six-Tooth Grill"}).forEach(function (q) { Object.defineProperty(ITEMS, q[0], { value: ITEMS[q[1]], enumerable: false }); });

  // These wear and save just like the original five. No parallel closet
  // or extra network record. Their look keys resolve to fitted frames.
  const optical = [
    ["Honey Squares","honey",165,2], ["Onyx Squares","onyx",260,3],
    ["Rose Cat Eyes","rose",225,3], ["Ivory Cat Eyes","ivory",465,5],
    ["Tea Octagons","tea",340,4], ["Smoke Octagons","octane",360,4],
    ["Silver Ovals","oval",185,2], ["Ruby Ovals","ruby",540,5],
    ["Sunset Aviators","sunset",320,4], ["Chrome Aviators","chrome",385,4],
    ["Titanium Pilots","titan",740,6], ["Rose Gold Pilots","pilot",1750,8],
    ["Gold Aviators","bullion",4200,10], ["Carbon Wraps","carbon",310,3],
    ["Flare Wraps","flare",245,3], ["Ice Wraps","ice",195,3],
    ["Ski Goggles","alpine",135,2], ["Aurora Goggles","aurora",250,3], ["Glacier Goggles","glacier",390,4],
  ];
  // THE REST OF THE SHOE SHOP: each a scan of a shoe that was made (entities/shoepack.js)
  const cobbler = [
    ["Canvas Lows","canvas",75,1], ["Black Canvas Lows","canvas-black",75,1], ["Slip-Ons","slipon",85,1], ["Black Slip-Ons","slipon-black",85,1],
    ["Runners","runner",160,2], ["Blue Runners","runner-blue",160,2], ["Boat Shoes","deck",180,3], ["Work Boots","wheat",210,2],
    ["Suede Chukkas","chukka",230,3], ["High-Tops","blackhi",240,3], ["Lace-Up Boots","lace",320,4], ["Ankle Boots","ankle",340,4],
    ["Suede Heels","heel",420,5], ["Black Heels","heel-black",420,5], ["Tassel Loafers","tassel",620,6], ["Wingtips","wingtip",780,7],
  ];
  for (const [name,shoe,value,drip] of cobbler) ITEMS[name] = {value, drip, tag:"wearable",slot:"shoes",shoe};
  for (const [name,id,value,drip] of optical) ITEMS[name] = {value, drip, tag:"wearable",slot:"glasses",blingLook:"shades_"+id};

  const SHOP_STOCK = {
    guns:        ["Pistol", "Kestrel", "Revolver", "Desert Eagle", "SMG", "Uzi", "Shotgun", "Rifle", "Tempest", "AK-47", "LMG", "Ranger", "Sniper", "Bazooka", "Rocket Launcher", "Grenade Launcher", "Grenade", "Car Bomb", "Air-to-Ground Missile", "Riot Shield", "Ballistic Shield", "Ammo Box", "Body Armor", "Knife", "Bat", "Machete", "Sword", "Katana"],
    jewelry:     ["Gold Chain", "Diamond Ring", "Rolex", "Diamond Grill", "Earrings", "Iced Chain", "Iced Watch", "Diamond Pinky"],
    pawn:        ["Electric Guitar", "Acoustic Guitar", "Camera", "Game Console", "Boombox", "Phone", "Laptop", "Power Drill", "Binoculars", "Knife", "Sword", "Lockpick", "Crowbar"],
    // the boutique: streetwear → designer → luxury, every wearable slot covered.
    clothing:    ["Indigo Chore Coat", "Cream Varsity Jacket", "Wine Dress", "Sand Linen Suit", "Forest Tweed Suit", "Slate Chalk-Stripe Suit", "Ivory Waistcoat Suit", "Plum Velvet Tuxedo", "Ivory Peak Tuxedo",
                  "Snapback", "Beanie", "Hoodie", "Tee", "Tracksuit", "Cargo Pants", "Ripped Jeans", "Sneakers", "Jordans", "Canvas Lows", "Slip-Ons", "High-Tops", "Work Boots", "Suede Chukkas", "Sunglasses",
                  "Bomber Jacket", "Silk Shirt", "Designer Jeans", "Loafers", "Designer Shades", "Fedora", "Designer Jacket",
                  "Tailored Suit", "Velvet Blazer", "Dress Shoes", "Wingtips", "Suede Heels", "Ankle Boots"],
    boutique:    ["Plum Velvet Tuxedo", "Ivory Peak Tuxedo", "Slate Chalk-Stripe Suit", "Ivory Waistcoat Suit", "Wine Dress", "Silk Shirt", "Designer Jeans", "Bomber Jacket", "Loafers", "Designer Shades", "Fedora",
                  "Tailored Suit", "Velvet Blazer", "Dress Shoes", "Wingtips", "Tassel Loafers", "Suede Heels", "Black Heels", "Ankle Boots", "Fur"],
    // THE SHELVED TRADES. Order is the counter menu's order (it lists the
    // first nine the shelves are NOT already standing) and the shelf planner's
    // priority (city/storegoods.js): the hot food first (the counter warmer),
    // the cold drinks (the cooler), then the dry goods down the bays.
    food:        ["Burger", "Hotdog", "Fries", "Pancakes", "Cherry Pie", "Sandwich", "Milkshake", "Soda", "Water", "Coffee"],
    gas:         ["Hotdog", "Coffee", "Water", "Soda", "Energy Drink", "Milk", "Sandwich", "Doughnut", "Chips", "Candy Bar", "Beef Jerky",
                  "Gum", "Banana", "Apple", "Dog Food", "Cigarettes", "Lighter", "Newspaper", "Road Map", "Batteries", "Phone Charger",
                  "Motor Oil", "Gas Can", "Duct Tape", "Painkillers", "Bandage", "First Aid Kit", "Burner Phone"],
    // the corner store / grocer (the island's grocer and newsagent, and any
    // shell whose kind is "store"): groceries first, a little hardware last
    store:       ["Water", "Dog Food", "Fresh Meat", "Soda", "Energy Drink", "Milk", "Eggs", "Beer", "Bread", "Cereal", "Canned Beans", "Apple", "Banana", "Orange", "Tomato",
                  "Sandwich", "Chips", "Candy Bar", "Beef Jerky", "Gum", "Coffee", "Cigarettes", "Lighter", "Newspaper",
                  "Batteries", "Painkillers", "Bandage", "First Aid Kit", "Flashlight"],
    drugs:       ["Weed", "Pills"],
    hardware:    ["Deadbolt", "Steel Door", "Crowbar", "Flashlight", "Lantern", "Batteries", "Duct Tape", "Zip Ties", "Rope", "Work Gloves", "Power Drill", "Toolbox", "Hatchet",
                  "Pickaxe", "Shovel", "Ladder", "Snowboard", "Gas Can", "Motor Oil", "First Aid Kit"],
    electronics: ["Phone", "Laptop", "Burner Phone", "Phone Charger", "Batteries", "Camera", "Scout Drone", "FPV Drone", "Game Console", "Speakers",
                  "Boombox", "Flat TV"],
    gym:         ["Water", "Energy Drink", "Banana", "Tee", "Tracksuit", "Sneakers", "Runners", "Blue Runners", "Beach Towel"],
    // the chemist's: the medicine first (the dispensary), first aid, then the
    // drugstore's front of shop
    pharmacy:    ["Painkillers", "Bandage", "First Aid Kit", "Medkit", "Shampoo", "Comb", "Sunscreen", "Water", "Soda", "Candy Bar",
                  "Sunglasses", "Batteries", "Phone Charger", "Newspaper", "Magazine"],
    barber:      ["Comb", "Pomade", "Shampoo", "Safety Razor"],
    // SHADES — the sunglass store. Everything it sells is a real pair of
    // glasses that goes on your face (slot "glasses"), cheapest first.
    eyewear:     ["Retro Frames", "Sunglasses", "Sport Wraps", "Aviators", "Designer Shades", ...optical.map(q=>q[0])].sort((a,b)=>ITEMS[a].value-ITEMS[b].value),
    // every shoe there is, cheapest first
    shoes:       ["Sneakers", "Jordans", "Loafers", "Dress Shoes", ...cobbler.map(q=>q[0])].sort((a,b)=>ITEMS[a].value-ITEMS[b].value),
    // a private firm's front office. A sheriff's or a marshal's is the law's
    // own and sells nothing (city/trades.js)
    security:    ["Body Armor", "Baton", "Flashlight", "Handcuffs", "Deadbolt", "Steel Door"],
    // a boarding house's board: what the landlady hands over the office hatch
    // (the rooms are city/lodging.js's)
    lodging:     ["Coffee", "Sandwich"],
    // a motel clerk's side of the counter (the rooms are city/lodging.js's too)
    motel:       ["Coffee", "Soda", "Chips", "Candy Bar", "Newspaper"],
    bank:        [],
    hospital:    ["Flowers", "Bandage", "Painkillers", "First Aid Kit", "Medkit", "Water"],
    realtor:     [],
    chop:        [],
    casino:      [],
    raceway:     ["Hotdog", "Beer", "Soda", "Water", "Energy Drink", "Chips", "Candy Bar", "Snapback"],
    arena:       ["Hotdog", "Beer", "Soda", "Water", "Energy Drink", "Chips", "Candy Bar"],
    paintball:   ["Water", "Energy Drink", "Soda", "Candy Bar", "Chips"],
    transit:     ["Hotdog", "Coffee", "Water", "Soda", "Energy Drink", "Sandwich", "Doughnut", "Chips", "Candy Bar", "Gum", "Newspaper", "Magazine",
                  "Road Map", "Phone Charger"],
    cityhall:    [],
    airfield:    ["Parachute", "Wingsuit", "Headset", "Aviators", "Road Map", "Coffee", "Water", "Sandwich", "Candy Bar", "Newspaper"],
    racepark:    [],
  };

  // a trade's list, less what this game has no row for (the western pieces are
  // registered by city/westernwear.js, long after this file)
  function tradeStock(t) {
    if (t._goods) return t._goods;
    if (!t.stock) return null;                                  // (a trade that only names its keeper: the kind's own list)
    if (typeof t.stock === "string") return SHOP_STOCK[t.stock] || [];
    const L = t.stock.filter(function (n) { return !!ITEMS[n]; });
    if (L.length === t.stock.length) t._goods = L;
    return L;
  }

  // ---- car models with real values (chop-shop payouts + spawning) ----------
  // rarity 0 = everywhere, 1 = exotic. `s` = body length scale (visual variety).
  // The NAME tells you the tier (a Kotori is clearly a shitbox, a Falcone
  // clearly isn't) — the actual $ value stays HIDDEN until you chop it.
  //
  // THE MANUFACTURER UNIVERSE (design languages live in city/carparts.js):
  //   kotori  — Japanese economy giant        (Sprout / Pip / Kaze)
  //   bison   — American muscle, trucks, vans (Vista / Hauler / Rampart /
  //             Frontier / Stampede / Eldorado / Apex — and the Metro Cab
  //             is a fleet-livery Vista)
  //   voltra  — the EV disruptor              (Ion / Halo / Surge / Nova /
  //             Colossus)
  //   adler   — German precision marque       (Kanzler / 901 Turbo / Massiv /
  //             Schwinge)
  //   falcone — Italian exotic house          (Furia / Rondine / Tempesta /
  //             Saetta / Lido)
  //   vitesse — French hyper-luxury           (Millenne)
  //   albion  — British coachbuilder          (Obelisk / Menhir / Spinnaker)
  // `detailStyle` still selects the playercars.js SILHOUETTE (those keys are
  // load-bearing across racing/modshop/net code); `designStyle` + `brand`
  // drive the carparts.js identity chain. `maker` ("KAI" = Kaido Motors for
  // kotori, "VLT" = Volante Auto Group for the rest) books dealership sales
  // to sim/corporations.js via shops.js — the Metro Cab stays makerless
  // (fleet livery, not a manufacturer's product).
  const CARS = [
    { name: "Kotori Sprout",   brand: "kotori", maker: "KAI",  value: 1200,  rarity: 0.0,  color: 0x9fb4c4, s: 1.0,  body: "hatch",  detailStyle: "hatch", designStyle: "sprout" },
    { name: "Kotori Pip",      brand: "kotori", maker: "KAI",  value: 2800,  rarity: 0.0,  color: 0x4caf6e, s: 0.92, body: "hatch",  detailStyle: "hatch", designStyle: "pip" },
    { name: "Metro Cab",       brand: "bison",   value: 3000,  rarity: 0.05, color: 0xf2c43d, s: 1.0,  body: "sedan",  detailStyle: "vista", livery: "taxi", designStyle: "cab" },
    { name: "Bison Vista",     brand: "bison", maker: "VLT",   value: 3800,  rarity: 0.0,  color: 0x3c6fd6, s: 1.05, body: "sedan",  detailStyle: "vista", designStyle: "vista" },
    { name: "Bison Hauler",    brand: "bison", maker: "VLT",   value: 4600,  rarity: 0.1,  color: 0xe8e8ee, s: 1.12, body: "van",    detailStyle: "van", designStyle: "hauler" },
    { name: "Bison Rampart",   brand: "bison", maker: "VLT",   value: 5400,  rarity: 0.15, color: 0xe24b4b, s: 1.15, body: "pickup", detailStyle: "pickup", designStyle: "rampart" },
    { name: "Kotori Kaze",     brand: "kotori", maker: "KAI",  value: 9500,  rarity: 0.4,  color: 0x2a2d33, s: 0.98, body: "coupe",  detailStyle: "porsche", designStyle: "kaze" },
    { name: "Bison Frontier",  brand: "bison", maker: "VLT",   value: 12000, rarity: 0.45, color: 0x44505e, s: 1.18, body: "suv",    detailStyle: "suv", designStyle: "frontier" },
    { name: "Bison Stampede",  brand: "bison", maker: "VLT",   value: 17000, rarity: 0.6,  color: 0xe88a3c, s: 1.08, body: "muscle", detailStyle: "muscle", designStyle: "stampede" },
    { name: "Bison Eldorado",  brand: "bison", maker: "VLT",   value: 21000, rarity: 0.68, color: 0x7d2bd6, s: 1.1,  body: "muscle", detailStyle: "lowrider", designStyle: "eldorado" },
    { name: "Bison Apex",      brand: "bison", maker: "VLT",   value: 26000, rarity: 0.78, color: 0xd03b3b, s: 0.96, body: "coupe",  detailStyle: "porsche", designStyle: "apex" },
    { name: "Voltra Ion",      brand: "voltra", maker: "VLT",  value: 31000, rarity: 0.72, color: 0x67717b, s: 1.0,  body: "sedan",  detailStyle: "tesla-3", designStyle: "ion" },
    { name: "Voltra Halo",     brand: "voltra", maker: "VLT",  value: 39000, rarity: 0.78, color: 0x1470e3, s: 1.04, body: "suv",    detailStyle: "tesla-y", designStyle: "halo" },
    { name: "Adler Kanzler",   brand: "adler", maker: "VLT",   value: 88000, rarity: 0.88, color: 0x18213c, s: 1.1,  body: "sedan",  detailStyle: "kanzler", designStyle: "kanzler",
      paints: [[0x18213c, 50], [0x0e0f12, 28], [0x14281f, 7], [0x3a1016, 7], [0x5c6166, 8]] },     // (what it is ordered in: deep blue, then black),
    /* LIMITED EDITIONS. They cost what a house costs. `single`: nobody meets two of a kind
       (pickCar below, and the kerb does not grow them: vehicles.js parkedModelAt); one stands in the
       GRAND MARQUE, one in a rich man's yard, and once in a long while one drives past. */
    { name: "Adler Massiv",    brand: "adler", maker: "VLT",   value: 185000, rarity: 0.984, color: 0x3c4334, s: 1.16, body: "suv",    detailStyle: "massiv", designStyle: "massiv", single: true,
      paints: [[0x3c4334, 34], [0x0f1012, 30], [0xc9c4b8, 14], [0x6d5a42, 12], [0x23303c, 10]] },
    { name: "Albion Obelisk",  brand: "albion", maker: "VLT",  value: 460000, rarity: 0.993, color: 0x101f1c, s: 1.2,  body: "sedan",  detailStyle: "obelisk", designStyle: "obelisk", single: true,
      paints: [[0x101f1c, 34], [0x0b0c0f, 30], [0x2b1220, 18], [0xb4b0a6, 18]] },
    { name: "Falcone Saetta",  brand: "falcone", maker: "VLT", value: 640000, rarity: 0.996, color: 0x1337c4, s: 0.97, body: "coupe",  detailStyle: "saetta", designStyle: "saetta", single: true,
      paints: [[0x1337c4, 50], [0xb51208, 20], [0xd8dadd, 15], [0x0d1a16, 15]] },
    { name: "Falcone Lido",    brand: "falcone", maker: "VLT", value: 890000, rarity: 0.999, color: 0x6d1016, s: 0.94, body: "coupe",  detailStyle: "lido", designStyle: "lido", single: true,
      paints: [[0x6d1016, 50], [0xa9b7bd, 20], [0x0f2a1c, 15], [0xe3dcc4, 15]] },
    { name: "Voltra Surge",    brand: "voltra", maker: "VLT",  value: 54000, rarity: 0.86, color: 0xd1262f, s: 1.06, body: "sedan",  detailStyle: "tesla-s", designStyle: "surge" },
    { name: "Voltra Nova",     brand: "voltra", maker: "VLT",  value: 61000, rarity: 0.9,  color: 0x185bd6, s: 1.12, body: "suv",    detailStyle: "tesla-x", designStyle: "nova" },
    { name: "Voltra Colossus", brand: "voltra", maker: "VLT",  value: 68000, rarity: 0.91, color: 0xa8afb2, s: 1.18, body: "pickup", detailStyle: "cybertruck", designStyle: "colossus" },
    { name: "Adler 901 Turbo", brand: "adler", maker: "VLT",   value: 69000, rarity: 0.93, color: 0xf3cf39, s: 0.94, body: "coupe",  detailStyle: "porsche", designStyle: "adler901" },
    { name: "Falcone Furia",   brand: "falcone", maker: "VLT", value: 71000, rarity: 0.95, color: 0xf28c28, s: 0.98, body: "coupe",  detailStyle: "aventador", designStyle: "furia" },
    { name: "Falcone Rondine", brand: "falcone", maker: "VLT", value: 72000, rarity: 0.96, color: 0xffd451, s: 0.94, body: "coupe",  detailStyle: "ferrari", designStyle: "rondine" },
    { name: "Falcone Tempesta", brand: "falcone", maker: "VLT", value: 86000, rarity: 0.975, color: 0xe02025, s: 0.96, body: "coupe", detailStyle: "enzo", designStyle: "tempesta" },
    { name: "Vitesse Millenne", brand: "vitesse", maker: "VLT", value: 99000, rarity: 0.99, color: 0x202225, s: 0.97, body: "coupe", detailStyle: "veyron", designStyle: "millenne" },
    // Append to keep saved catalogue indices stable. Rare stock also appears at wealthy homes.
    { name: "Albion Kestrel", brand: "albion", maker: "VLT", value: 1125000, rarity: 0.997, color: 0xcf6734, s: 1, body: "coupe", detailStyle: "kestrel", designStyle: "kestrel", single: true,
      specLine: "Front V12 · Rear-wheel drive", paints: [[0xcf6734, 48], [0x103128, 27], [0x7c1e1e, 15], [0xe6dbc8, 10]] },
    { name: "Falcone Vortice", brand: "falcone", maker: "VLT", value: 1850000, rarity: 0.998, color: 0xc6e726, s: 0.97, body: "coupe", detailStyle: "vortice", designStyle: "vortice", single: true,
      specLine: "Mid V8 · Track suspension", paints: [[0xc6e726, 48], [0xff4822, 24], [0xeaedf1, 16], [0x151f26, 12]] },
    { name: "Vitesse Aurore", brand: "vitesse", maker: "VLT", value: 3250000, rarity: 0.9995, color: 0x059da7, s: 1, body: "coupe", detailStyle: "aurore", designStyle: "aurore", single: true,
      specLine: "Mid V12 · All-wheel drive", paints: [[0x059da7, 45], [0x082d5e, 25], [0x761648, 16], [0xbeb9ae, 14]] },
    { name: "Albion Menhir", brand: "albion", maker: "VLT", value: 620000, rarity: 0.9983, color: 0x2a1420, s: 1.2, body: "suv", detailStyle: "menhir", designStyle: "menhir", single: true,
      specLine: "Twin-turbo V12 · Rear lounge", paints: [[0x2a1420, 34], [0x0c0d10, 26], [0x9aa39c, 22], [0x14304a, 18]] },
    { name: "Albion Spinnaker", brand: "albion", maker: "VLT", value: 28000000, rarity: 0.9999, color: 0x0b3a48, s: 1.2, body: "coupe", detailStyle: "spinnaker", designStyle: "spinnaker", single: true,
      specLine: "Coachbuilt drophead · V12 · Teak deck", paints: [[0x0b3a48, 46], [0x3b1016, 22], [0x10182e, 18], [0x1c3a28, 14]] },
    { name: "Adler Schwinge", brand: "adler", maker: "VLT", value: 142000000, rarity: 0.99999, color: 0xb4b9be, s: 0.94, body: "coupe", detailStyle: "schwinge", designStyle: "schwinge", single: true,
      specLine: "1955 · Chassis No. 2 · Straight eight", paints: [[0xb4b9be, 1]] },
    { name: "Vitesse Couronne", brand: "vitesse", maker: "VLT", value: 4800000, rarity: 0.99995, color: 0x2f6fae, s: 1, body: "coupe", detailStyle: "couronne", designStyle: "couronne", single: true,
      specLine: "Mid W16, four turbos · All-wheel drive", paints: [[0x2f6fae, 44], [0xcfd3d6, 22], [0x6a1220, 18], [0xd9b98a, 16]] },
    { name: "Falcone Artiglio", brand: "falcone", maker: "VLT", value: 3600000, rarity: 0.99992, color: 0xd8341a, s: 0.97, body: "coupe", detailStyle: "artiglio", designStyle: "artiglio", single: true,
      specLine: "Mid V8 hybrid · Track suspension", paints: [[0xd8341a, 46], [0xe6e8ea, 20], [0x0d3f3a, 18], [0xf0b400, 16]] },
    { name: "Albion Halcyon", brand: "albion", maker: "VLT", value: 13000000, rarity: 0.99999, color: 0x4a0f1c, s: 1.05, body: "coupe", detailStyle: "halcyon", designStyle: "halcyon", single: true,
      specLine: "Blown straight-eight · One was built", paints: [[0x4a0f1c, 100]] },
    { name: "Falcone Maratona", brand: "falcone", maker: "VLT", value: 52000000, rarity: 0.99999, color: 0xb01510, s: 0.95, body: "coupe", detailStyle: "maratona", designStyle: "maratona", single: true,
      specLine: "1962 · V12 · Won its class at 24 hours", paints: [[0xb01510, 1]] },
    { name: "Adler Meridian", brand: "adler", maker: "VLT", value: 7900000, rarity: 0.99998, color: 0x0f3d2c, s: 1, body: "coupe", detailStyle: "meridian", designStyle: "meridian", single: true,
      specLine: "Coachbuilt targa · Front V12 · Nine built", paints: [[0x0f3d2c, 40], [0x1b2433, 24], [0x5a1a22, 20], [0xc3b69c, 16]] },
  ];

  // ---- NO-DECOY FIX: motorcycles + a boat — playercars.js already has full
  // makeBoat()/makeMotorcycle() rigs (V-hull/console/seats/animated prop;
  // clip-ons/tank/tail-cowl/rider) that were reachable ONLY via the player's
  // [C] style-cycler on a car already being driven, never as a real world
  // spawn. These entries make them real, discoverable ambient vehicles.
  // `body`/`detailStyle: "motorcycle"|"boat"` route straight through
  // cityInferCarStyle (playercars.js) to the matching rig — the SAME visual,
  // no parallel geometry.
  //   Kept OUT of the `CARS` array (a SEPARATE catalog, same shape) rather
  // than appended to it: CARS feeds every generic "pick a car" caller
  // (pickCar/street traffic, empire.js's flip market, island_speedway's
  // showroom floor, buildings.js car lots) AND tools/harness.js's named-
  // vehicle audit, which asserts every CARS entry builds through the
  // standard 4-wheel car-hull pipeline (body in a fixed sedan/hatch/van/
  // pickup/coupe/suv/muscle set, dims.width>1.5, dims.length>3.5, a merged
  // car-hull mesh budget) — assumptions a 2-wheeled bike or an open boat
  // hull can never satisfy (and rightly shouldn't be asked to: the harness
  // is validating car BODIES, not the whole vehicle roster). Splitting them
  // out keeps that contract intact while still giving carByName() one
  // combined namespace to resolve either catalog by name.
  const SPECIAL_VEHICLES = [
    { name: "Street Bike",      value: 4200,  rarity: 0.2, color: 0x2a2d33, s: 1.0, body: "motorcycle", detailStyle: "motorcycle", designStyle: "streetbike" },
    { name: "Summit 450 Enduro", value: 8700, rarity: 0.38, color: 0xe74f1e, s: 1, body: "motorcycle", detailStyle: "motorcycle", designStyle: "enduro" },
    { name: "Ridge 900 Rally", value: 16800, rarity: 0.58, color: 0x28579b, s: 1, body: "motorcycle", detailStyle: "motorcycle", designStyle: "rally" },
    { name: "Ducati Superbike", value: 21000, rarity: 0.7, color: 0x16a0e0, s: 1.0, body: "motorcycle", detailStyle: "motorcycle", designStyle: "superbike" },
    { name: "Speedboat",        value: 15000, rarity: 0.5, color: 0xeceff2, s: 1.0, body: "boat",       detailStyle: "boat",       designStyle: "speedboat" },
  ];
  // Old real-world names → the fictional roster. Keeps every stored garage
  // string (realestate/netpersist saves), millionaires.js's supercar list and
  // island_airport's carByName("Taxi") resolving after the rebrand.
  const CAR_NAME_ALIASES = {
    "Toyota Prius": "Kotori Sprout", "Honda Civic": "Kotori Pip",
    "Yellow Cab": "Metro Cab", "Taxi": "Metro Cab", "Sedan": "Bison Vista",
    "Chevy Malibu": "Bison Vista", "Dodge Caravan": "Bison Hauler",
    "Ford F-150": "Bison Rampart", "Nissan 370Z": "Kotori Kaze",
    "Jeep Cherokee": "Bison Frontier", "Dodge Charger": "Bison Stampede",
    "Chevy Corvette": "Bison Apex", "Mercedes S-Class": "Adler Kanzler",
    "Tesla Model 3": "Voltra Ion", "Tesla Model Y": "Voltra Halo",
    "Tesla Model S": "Voltra Surge", "Tesla Model X": "Voltra Nova",
    "Cybertruck": "Voltra Colossus", "Porsche 911 Turbo": "Adler 901 Turbo",
    "Lamborghini Aventador": "Falcone Furia", "Ferrari 488": "Falcone Rondine",
    "Ferrari Enzo": "Falcone Tempesta", "Bugatti Veyron": "Vitesse Millenne",
  };

  let _seed = 1357913 & 0x7fffffff;
  function rng() { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }

  // All catalog entries carrying a given tag, as an array of records. Each record
  // is the ITEMS value augmented with its map `name` (so callers get the display
  // key alongside value/slot/drip/visualId). Used by the storefront modules
  // (clothingstore.js / jewelry.js / pawnshop.js) to build their racks. Cached
  // (the catalog is static after load) keyed by tag.
  const _byTag = {};
  function itemsByTag(tag) {
    if (_byTag[tag]) return _byTag[tag].slice();
    const out = [];
    for (const name in ITEMS) { const it = ITEMS[name]; if (it && it.tag === tag) out.push(Object.assign({ name: name }, it)); }
    _byTag[tag] = out;
    return out.slice();
  }

  function add(name, n) { n = n || 1; g.cityInv = g.cityInv || {}; g.cityInv[name] = (g.cityInv[name] || 0) + n; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
  function has(name) { return ((g.cityInv && g.cityInv[name]) || 0) > 0; }
  function count(name) { return (g.cityInv && g.cityInv[name]) || 0; }
  function take(name, n) { n = n || 1; if (count(name) < n) return false; g.cityInv[name] -= n; if (g.cityInv[name] <= 0) delete g.cityInv[name]; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true; }

  // THE PLAYER'S ROLLS OF GAUZE are the "Bandage" rows in the city bag: vitals
  // spends one per finished wrap (and a pickup/buy is just the bag count).
  if (CBZ.vitals && CBZ.vitals.on) {
    CBZ.vitals.on("city", {
      rolls: function () { return count("Bandage"); },
      useRoll: function (n) { if (n < 0) take("Bandage", -n); else if (n > 0) add("Bandage", n); },
    });
  }

  // LEGACY whole-inventory drip: sums drip across everything you OWN. Kept so any
  // older caller keeps working — but the PLAYER's club status now comes from the
  // equipped outfit (cityPlayerDrip), not from owning a pile of chains.
  function drip() { let s = 0; const inv = g.cityInv || {}; for (const k in inv) { const it = ITEMS[k]; if (it && it.drip) s += it.drip; } return s; }

  // ============================================================
  //  THE OUTFIT — what you're WEARING (distinct from what you OWN).
  // ------------------------------------------------------------
  //  g.cityOutfit maps a clothing SLOT -> the item name worn there. You can only
  //  ever wear ONE item per slot, so dressing up is a real choice (the iced
  //  chain or the gold one). cityPlayerDrip() sums the drip of the worn pieces +
  //  a baseline; THAT number is your visible STATUS — the club's bouncer reads it
  //  against CBZ.CITY.CLUB_DRIP / VIP_DRIP. Equipping doesn't consume the item
  //  (it's worn, still owned); you must OWN it (in g.cityInv) to put it on.
  // ============================================================
  const SLOTS = ["hat", "top", "outer", "bottom", "shoes", "glasses", "chain", "watch", "ring"];
  function outfit() { if (!g.cityOutfit) g.cityOutfit = {}; return g.cityOutfit; }
  function resetOutfit() { g.cityOutfit = {}; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
  function slotOf(name) { const it = ITEMS[name]; return it && (it.tag === "wearable" || it.tag === "jewelry") ? (it.slot || null) : null; }
  // Equip a wearable into its slot (replaces whatever was there). Must own it.
  function equip(name) {
    const it = ITEMS[name];
    if (!it || (it.tag !== "wearable" && it.tag !== "jewelry") || !it.slot) return false;
    if (count(name) <= 0) return false;                 // you have to OWN it to wear it
    outfit()[it.slot] = name;                            // worn, not consumed
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityBlingPlayerDirty) CBZ.cityBlingPlayerDirty();   // on the body this frame (the hat)
    return true;
  }
  // Take off whatever is in a slot (or a named item's slot).
  function unequip(slotOrName) {
    const o = outfit();
    let slot = slotOrName;
    if (!SLOTS.includes(slotOrName)) { const s = slotOf(slotOrName); if (s) slot = s; }
    if (slot && o[slot]) {
      delete o[slot];
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      if (CBZ.cityBlingPlayerDirty) CBZ.cityBlingPlayerDirty();
      return true;
    }
    return false;
  }
  function isEquipped(name) { const o = g.cityOutfit; if (!o) return false; for (const s in o) if (o[s] === name) return true; return false; }
  // The player's STATUS number = baseline + sum of drip over the WORN outfit.
  // A worn piece you no longer own (impossible normally — equipping requires
  // ownership) is skipped defensively. This REPLACES "sum all inventory" as the
  // club's read on the player.
  function playerDrip() {
    const base = (CBZ.CITY && CBZ.CITY.BASE_DRIP) || 0;
    let s = base;
    const o = g.cityOutfit || {};
    for (const slot in o) {
      const name = o[slot];
      const it = ITEMS[name];
      // outfits.js already includes the best owned jewellery in every slot.
      if (it && it.tag !== "jewelry" && it.drip && count(name) > 0) s += it.drip;
    }
    return Math.round(s);
  }

  function buyPrice(name) {
    const it = ITEMS[name]; if (!it) return 0;
    // Drugs you buy at the trap house track the wholesale market: when product
    // is OVERSUPPLIED (a district dumped, or a glut event) it's cheap to stock
    // up — buy low. Everything else is flat retail.
    if (it.tag === "drug") return wholesalePrice(name);
    // E2: every non-drug tag now tracks its live city-wide category price via
    // sim/market.js's itemPrice() (E1 wired food only; this generalizes the
    // multiplier to goods/guns/materials/fuel/luxury too). Guarded: CBZ.market
    // may not be loaded (load order / feature-detect), so this falls back to
    // the flat ×1.0 retail it's always been.
    if (CBZ.market) return CBZ.market.itemPrice(name);
    return Math.round(it.value * 1.0);
  }
  function sellPrice(name, kind) {
    const it = ITEMS[name]; if (!it) return 0;
    // E2: symmetric with buyPrice above — every non-drug tag's fence/counter
    // price tracks the live category level now (E1 wired food only). Drugs
    // stay untouched: the district engine (streetPrice/wholesalePrice above)
    // is the sole authority on drug economics.
    const base = (it.tag !== "drug" && CBZ.market) ? CBZ.market.itemPrice(name) : it.value;
    let mul = 0.45;
    if (kind === "pawn") mul = it.tag === "valuable" ? 0.65 : 0.5;
    if (kind === "jewelry" && (it.tag === "wearable" || it.tag === "jewelry")) mul = 0.6;
    if (kind === "pawn" && it.tag === "jewelry" && CBZ.cityPawnFenceQuote) return CBZ.cityPawnFenceQuote(name);
    if (kind === "electronics" && it.tag === "valuable") mul = 0.62;
    // LUXE valuables (Patek, Engagement Ring, Bearer Bonds, Art…) fence FAT at a
    // proper jeweller/pawn: a fence who can move a $350k watch takes a thinner
    // cut, so pawning one nets a real fortune (a jackpot, not a haircut to dust).
    if (it.luxe && (kind === "pawn" || kind === "jewelry")) mul = Math.max(mul, 0.80);
    // a fenced item is worth more when you've built a rep with the fences
    // (a real money sink to chase): higher Fence Rep = a smaller haircut.
    const fence = fenceBonus();
    if (it.tag === "valuable" || it.tag === "wearable" || it.tag === "jewelry") {
      // luxe goods earn the rep bonus on top of their already-fat base, capped
      // a touch higher so a maxed-rep fence on a Patek pays close to clean value.
      const cap = it.luxe ? 0.95 : 0.92;
      mul = Math.min(cap, mul + fence);
    }
    return Math.max(1, Math.round(base * mul));
  }
  // Pawn/fence loyalty: each fence sale nudges a hidden rep up; it bumps your
  // resale multiplier (capped). This rewards the buy-low/sell-high loop without
  // ever paying more than the item's clean value.
  function fenceBonus() { return Math.min(0.18, (g.cityFenceRep || 0) * 0.012); }
  function bumpFenceRep(n) { g.cityFenceRep = Math.min(40, (g.cityFenceRep || 0) + (n || 1)); }

  // ============================================================
  //  THE LIVING STREET DRUG MARKET  (supply & demand, per district)
  // ------------------------------------------------------------
  //  Real economics, GTA:Chinatown-Wars style. Each of the city's DISTRICTS
  //  has its own price level per drug that mean-reverts to a baseline "demand"
  //  that varies by neighbourhood (the projects love cheap highs; downtown
  //  pays top dollar for coke). Selling FLOODS that district's price down;
  //  buying (you draining stock, or NPC demand) lifts it. Scarcity + a hot
  //  "tip" event spike prices for a short window — sell into the spike. Heat
  //  scares buyers everywhere. Prices recover toward baseline over time.
  // ============================================================
  const DRUGS = ["Weed", "Coke", "Meth", "Pills"];

  // Districts are derived from world position (see districtAt). Each has a
  // demand profile: a per-drug baseline multiplier. >1 = pays a premium here,
  // <1 = saturated / low demand. Tuned so a smart dealer arbitrages between
  // them (buy coke cheap uptown, sell it downtown).
  const DISTRICTS = {
    downtown:  { name: "Downtown",   tier: 1.00, demand: { Weed: 0.9, Coke: 1.45, Meth: 0.8,  Pills: 1.25 } },
    projects:  { name: "The Projects", tier: 0.78, demand: { Weed: 1.3, Coke: 0.85, Meth: 1.5, Pills: 1.05 } },
    waterfront:{ name: "Waterfront", tier: 0.92, demand: { Weed: 1.1, Coke: 1.2,  Meth: 1.15, Pills: 0.9 } },
    uptown:    { name: "Uptown",     tier: 1.15, demand: { Weed: 0.8, Coke: 1.6,  Meth: 0.7,  Pills: 1.4 } },
    island:    { name: "The Island", tier: 1.30, demand: { Weed: 1.0, Coke: 1.7,  Meth: 0.9,  Pills: 1.55 } },
  };
  const DISTRICT_KEYS = Object.keys(DISTRICTS);

  // figure out which district a world (x,z) sits in. Mainland is split into
  // quadrants around the city centre; the connected annex is "island".
  function districtAt(x, z) {
    const A = CBZ.city && CBZ.city.annex;
    if (A && Math.hypot(x - A.cx, z - A.cz) <= A.radius + 6) return "island";
    const c = CBZ.city && CBZ.city.center;
    if (!c) return "downtown";
    const dx = x - c.x, dz = z - c.z;
    // NE = uptown (rich), SW = projects (poor), NW = downtown, SE = waterfront
    if (dx >= 0 && dz < 0) return "uptown";
    if (dx < 0 && dz >= 0) return "projects";
    if (dx >= 0 && dz >= 0) return "waterfront";
    return "downtown";
  }
  function districtAtPos(p) { p = p || (CBZ.player && CBZ.player.pos) || { x: 0, z: 0 }; return districtAt(p.x, p.z); }
  /* FRONTIER HAS TOWNS, NOT DISTRICTS. The market's five parts are the four quarters of its
     map there, but they kept Gang City's names, and in a street of Red Bluff he was told
     that Uptown was paying big. A part is called by a town that lies in it: the one you
     are in, or for a tip one of them by its hour. null: Gang City, or no town there. */
  function townIn(key, n) {
    const F = CBZ.frontier; if (!F || !F.places) return null;
    if (n == null && F.townHere && CBZ.player && CBZ.player.pos && key === playerDistrict()) { const i = F.townHere(CBZ.player.pos.x, CBZ.player.pos.z); if (i >= 0) return F.places[i][0]; }
    const L = F.places.filter(function (p) { return districtAt(p[1], p[2]) === key; }); return L.length ? L[Math.abs(n | 0) % L.length][0] : null;
  }
  function districtName(key) { key = key || playerDistrict(); const t = townIn(key); if (t) return t; const d = DISTRICTS[key]; return d && !CBZ.frontier ? d.name : "the city"; }
  function playerDistrict() { return districtAtPos(CBZ.player && CBZ.player.pos); }

  // ---- TERRITORY → MARGINS (Chinatown-Wars inter-gang arbitrage) ------------
  // Each district maps to a representative world point so we can ask the turf
  // system who CONTROLS the ground there. Dealing on turf you (or an ally) own
  // is safer and FATTER; dealing on a rival's block is hostile, low-margin
  // ground. The classic play: source product cheap on one crew's turf, haul it
  // to a rival district that pays a premium. We cache the (x,z) anchor once.
  function districtAnchor(dk) {
    const c = (CBZ.city && CBZ.city.center) || { x: 0, z: 0 };
    const A = CBZ.city && CBZ.city.annex;
    const R = 70;   // step out from centre into the quadrant
    switch (dk) {
      case "uptown":     return { x: c.x + R, z: c.z - R };
      case "projects":   return { x: c.x - R, z: c.z + R };
      case "waterfront": return { x: c.x + R, z: c.z + R };
      case "island":     return A ? { x: A.cx, z: A.cz } : { x: c.x, z: c.z };
      default:           return { x: c.x - R, z: c.z - R };   // downtown
    }
  }
  // Who owns the player's current crew? (turf uses the string id "player".)
  function playerGangId() {
    const pg = g.playerGang;
    if (pg && pg.founded) return pg.id || "player";
    return g.playerGangId || null;
  }
  // Turf relationship of a district to the player: "home" (you own it),
  // "allied", "rival" (an enemy crew holds it), or "neutral".
  function turfStanding(dk) {
    if (!CBZ.cityZoneOwner) return "neutral";
    const a = districtAnchor(dk);
    const owner = CBZ.cityZoneOwner(a.x, a.z);
    if (!owner) return "neutral";
    const me = playerGangId();
    if (me && owner === me) return "home";
    if (me && CBZ.cityAreAllied && CBZ.cityAreAllied(me, owner)) return "allied";
    if (me && CBZ.cityAtWar && CBZ.cityAtWar(me, owner)) return "rival";
    // any non-player owner with no explicit relation: mildly hostile ground
    return owner === "player" ? "home" : "rival";
  }
  // Sell-side margin multiplier for a district given who controls it. Home turf
  // pays you the best (your protection, your prices, no tax to a rival); a rival
  // block skims you. This is the real reward for TAKING territory.
  function turfSellMult(dk) {
    switch (turfStanding(dk)) {
      case "home":   return 1.22;   // your block, your cut
      case "allied": return 1.08;   // friendly ground
      case "rival":  return 0.82;   // they tax outsiders / squeeze you
      default:       return 1.0;
    }
  }
  // Buy-side: sourcing wholesale on turf you control is cheaper (your supplier,
  // your terms); a rival's connect gouges you. Inverse-ish of the sell side, so
  // owning supply districts cheap + selling on demand districts is the loop.
  function turfBuyMult(dk) {
    switch (turfStanding(dk)) {
      case "home":   return 0.86;   // friends-and-family wholesale
      case "allied": return 0.94;
      case "rival":  return 1.18;   // rival connect taxes you hard
      default:       return 1.0;
    }
  }
  // bust-risk multiplier other modules (careers.js) can fold in: rival ground is
  // dangerous, your own block is covered.
  function turfRiskMult(dk) {
    switch (turfStanding(dk || playerDistrict())) {
      case "home":   return 0.5;
      case "allied": return 0.8;
      case "rival":  return 1.9;
      default:       return 1.0;
    }
  }

  // Per-district, per-drug live price-level state (mean-reverts to baseline).
  function initMarket() {
    g.cityDrugMkt = { Weed: 1, Coke: 1, Meth: 1, Pills: 1 };   // legacy global (kept for compat)
    g.cityDrugNoise = 1;
    const lvl = {};
    for (const dk of DISTRICT_KEYS) { lvl[dk] = {}; for (const d of DRUGS) lvl[dk][d] = 1; }
    g.cityDrugDist = lvl;
    // a rolling "hot tip": one district pays a big premium for one drug for a
    // limited window (Chinatown-Wars dealer tip-offs). null until first event.
    g.cityDrugTip = null;
    g.cityMktClock = 0;
  }
  function distLevels(dk) {
    if (!g.cityDrugDist) initMarket();
    if (!g.cityDrugDist[dk]) { g.cityDrugDist[dk] = {}; for (const d of DRUGS) g.cityDrugDist[dk][d] = 1; }
    return g.cityDrugDist[dk];
  }

  // The wholesale (buy) price you pay the trap house — also district-aware and
  // supply-driven, so a glutted district is cheap to source from. Baseline is
  // 0.8× value; oversupply (level<1) drops it, scarcity (level>1) raises it.
  function wholesalePrice(drug, dk) {
    const it = ITEMS[drug]; if (!it || it.tag !== "drug") return it ? Math.round(it.value * 0.8) : 0;
    dk = dk || playerDistrict();
    const lv = distLevels(dk)[drug] != null ? distLevels(dk)[drug] : 1;
    // wholesale tracks the level but is dampened (the supplier keeps a margin):
    // a GLUTTED block (lv<1) dumps cheap, a DRY block (lv>1) charges scarcity.
    const supply = 0.6 + 0.4 * lv;
    // Territory: your own supply connect is cheap, a rival's gouges you. This is
    // half the arbitrage — buy where you control, sell where they pay.
    const turf = turfBuyMult(dk);
    return Math.max(1, Math.round(it.value * 0.8 * supply * turf));
  }

  // What a street buyer pays you for one unit, here & now. Combines:
  //   value × retail markup × district demand × live level × heat × tip × noise
  function streetPrice(drug, dk) {
    const it = ITEMS[drug]; if (!it || it.tag !== "drug") return 0;
    dk = dk || playerDistrict();
    const D = DISTRICTS[dk] || DISTRICTS.downtown;
    const lv = distLevels(dk)[drug] != null ? distLevels(dk)[drug] : 1;
    const demand = (D.demand[drug] || 1) * D.tier;             // neighbourhood appetite + wealth
    // HEAT as a RISK PREMIUM: a hot block has fewer dealers willing to work it,
    // so product on the street gets SCARCER and pricier — up to a point. Past a
    // few stars the buyers themselves get spooked and it caves. Net: a gentle
    // bump (risk premium) then a fall (panic), so working hot is a real gamble.
    const w = g.wanted | 0;
    const risk = w <= 3 ? (1 + 0.06 * w) : (1.18 - 0.10 * (w - 3));
    const noise = 0.86 + rng() * 0.42;                         // per-deal haggling
    const retail = 2.15;                                       // street markup over wholesale
    const turf = turfSellMult(dk);                             // your block pays best
    let tip = 1;
    const t = g.cityDrugTip;
    if (t && t.dk === dk && t.drug === drug && (CBZ.now == null || CBZ.now < t.until)) tip = t.mult;
    const p = it.value * retail * demand * lv * Math.max(0.45, risk) * turf * tip * noise;
    return Math.max(1, Math.round(p));
  }

  // Selling DUMPS product into the local district: price level drops (more so
  // for bigger dumps — diminishing the deeper you flood). Recovers over time.
  function recordSale(drug, n, dk) {
    if (!g.cityDrugDist) initMarket();
    dk = dk || playerDistrict();
    n = n || 1;
    const lvl = distLevels(dk);
    const cur = lvl[drug] != null ? lvl[drug] : 1;
    const flood = (E.drugFlood || 0.14) * n * (0.5 + 0.5 * cur);   // bites harder near baseline
    lvl[drug] = Math.max(0.32, cur - flood);
    // a small ripple to neighbouring districts (regional glut)
    for (const k of DISTRICT_KEYS) if (k !== dk) { const v = distLevels(k); v[drug] = Math.max(0.4, (v[drug] != null ? v[drug] : 1) - flood * 0.18); }
    // dumping a big load with heat on you risks a bust tip-off (handled by
    // careers.js); record demand satisfaction so prices sag here.
    g.cityDrugMkt[drug] = Math.max(0.35, (g.cityDrugMkt[drug] != null ? g.cityDrugMkt[drug] : 1) - (E.drugFlood || 0.14) * n);
  }
  // Buying wholesale DRAINS supply here → local scarcity lifts the level a bit
  // (so panic-buying a district's whole stock pushes prices up).
  function recordBuy(drug, n, dk) {
    if (!g.cityDrugDist) initMarket();
    dk = dk || playerDistrict();
    n = n || 1;
    const lvl = distLevels(dk);
    const cur = lvl[drug] != null ? lvl[drug] : 1;
    lvl[drug] = Math.min(2.4, cur + (E.drugFlood || 0.14) * 0.5 * n);
  }

  // The best place to OFF-LOAD a drug right now (for HUD hints / tips).
  function bestMarket(drug) {
    let best = null, bp = -1;
    for (const dk of DISTRICT_KEYS) { const p = streetPriceNoNoise(drug, dk); if (p > bp) { bp = p; best = dk; } }
    return { dk: best, name: districtName(best), price: bp };
  }
  function streetPriceNoNoise(drug, dk) {
    const it = ITEMS[drug]; if (!it || it.tag !== "drug") return 0;
    const D = DISTRICTS[dk] || DISTRICTS.downtown;
    const lv = distLevels(dk)[drug] != null ? distLevels(dk)[drug] : 1;
    const demand = (D.demand[drug] || 1) * D.tier;
    const turf = turfSellMult(dk);
    let tip = 1; const t = g.cityDrugTip;
    if (t && t.dk === dk && t.drug === drug && (CBZ.now == null || CBZ.now < t.until)) tip = t.mult;
    return Math.round(it.value * 2.15 * demand * lv * turf * tip);
  }
  // current tip-off, if active (careers/HUD can surface it as "word on the street")
  function activeTip() {
    const t = g.cityDrugTip;
    if (t && (CBZ.now == null || CBZ.now < t.until)) return t;
    return null;
  }

  // ---- market drift: recovery + boom/bust events + rolling hot tips --------
  CBZ.onThirdDriving(30, function (dt) {
    // prices move wherever the money is real (Gang City and the islands)
    if (!(CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city")) return;
    if (!g.cityDrugDist) return;
    const drift = (E.drugDrift || 0.05) * dt;
    // every district recovers toward its demand-shaped fair level (≈1)
    for (const dk of DISTRICT_KEYS) {
      const lvl = g.cityDrugDist[dk];
      for (const d of DRUGS) lvl[d] += (1 - lvl[d]) * drift;
    }
    // keep the legacy global level alive too (other code may read it)
    for (const k in g.cityDrugMkt) g.cityDrugMkt[k] += (1 - g.cityDrugMkt[k]) * drift;

    /* ONE PART OF TOWN CANNOT GET ENOUGH OF ONE THING, for eight to fourteen minutes, a few times a day: long enough to go there. (It was
       twenty to forty seconds, at the other end of town, and told by a note every three quarters of a minute that nobody could read.) Who
       buys from him says so (city/careers.js) */
    g.cityMktClock = (g.cityMktClock || 0) + dt;
    const tip = g.cityDrugTip;
    const expired = !tip || (CBZ.now != null && CBZ.now >= tip.until);
    if (expired && g.cityMktClock > (tip ? 420 : 60)) {
      if (rng() < dt * 0.01) {
        const dk = DISTRICT_KEYS[(rng() * DISTRICT_KEYS.length) | 0];
        const drug = DRUGS[(rng() * DRUGS.length) | 0];
        const mult = 1.4 + rng() * 0.6;
        const dur = (480 + rng() * 360) * 1000;   // CBZ.now is in ms
        g.cityDrugTip = { dk, drug, mult, until: (CBZ.now || 0) + dur, started: CBZ.now || 0, at: CBZ.frontier ? townIn(dk, (CBZ.now || 0) / 1000) : DISTRICTS[dk].name };
        g.cityMktClock = 0;
        // also create the scarcity that justifies the premium
        const lvl = distLevels(dk); lvl[drug] = Math.min(2.6, lvl[drug] + 0.6);
      }
    }
  });

  // ---- realistic cash on a person, by wealth tier (0 poor .. 1 rich) -------
  function rollCash(wealth) {
    wealth = wealth == null ? rng() : wealth;
    // most people carry < $60; the wealthy carry a few hundred; a rare WHALE
    // is walking around with an insane wad — you just can't tell until you rob them.
    if (wealth > 0.985) return 1500 + ((rng() * 8500) | 0);    // whale ($1.5k–$10k)
    if (wealth < 0.15) return (rng() * 12) | 0;                 // broke
    if (wealth < 0.6) return 8 + ((rng() * 55) | 0);            // average
    if (wealth < 0.88) return 40 + ((rng() * 180) | 0);         // comfortable
    return 120 + ((rng() * 520) | 0);                          // wealthy
  }

  // ============================================================
  //  THE WEALTH CATALOG — realistic cash + carried valuables BY WHO YOU ARE
  // ------------------------------------------------------------
  //  Two helpers peds.js calls when it spawns a person: rollCashFor (loose cash
  //  in their pocket, keyed to their archetype) and rollValuables (the array of
  //  jewellery/loot they're carrying). The whole point: most people are broke
  //  and carry nothing worth fencing — but a rare tycoon is walking around with
  //  a Richard Mille, and an affluent whale with a ring you could retire on. The MEGA
  //  items stay RARE so getting insanely rich is a JACKPOT, not the norm.
  // ------------------------------------------------------------
  //  Both accept an optional `rng` (a function returning [0,1)) so a caller can
  //  drive them off its own deterministic stream; otherwise they use ours.
  // ============================================================
  function archKey(archetype) { return ("" + (archetype || "")).toLowerCase(); }
  function randIn(R, lo, hi) { return lo + ((R() * (hi - lo + 1)) | 0); }

  // Cash on a person, by who they are. Archetype wins when it implies wealth;
  // otherwise we fall back to the wealth tier (0 poor .. 1 rich). Ranges follow
  // the contract: poor $5–40, normal $20–200, well-off $300–2000, dealer
  // $1.5k–15k, mobster/made $5k–40k, boss/tycoon $10k–90k.
  function rollCashFor(archetype, wealth, rng2, opts) {
    const R = (typeof rng2 === "function") ? rng2 : rng;
    const a = archKey(archetype);
    const affluent = !!(opts && opts.affluent);
    // a boss's / tycoon's WIFE carries head-of-household money too (fat clutch of
    // cash on top of the seven-figure jewellery), so she's boss-tier to rob.
    if (a === "mobwife" || a === "mob-wife" || a === "bosswife" || a === "kingpinwife" || a === "tycoonwife")
      return randIn(R, 8000, 60000);
    if (a === "tycoon" || a === "billionaire" || a === "boss" || a === "kingpin")
      return randIn(R, 10000, 90000);
    if (a === "mobster" || a === "made" || a === "underboss" || a === "capo")
      return randIn(R, 5000, 40000);
    if (a === "dealer" || a === "kingpin" || a === "trapper")
      return randIn(R, 1500, 15000);
    if (affluent || a === "exec" || a === "tourist" || a === "merchant" || a === "watcher")
      return randIn(R, 300, 2000);           // well-off
    if (a === "panhandler" || a === "junkie" || a === "homeless")
      return randIn(R, 5, 40);               // poor
    // generic resident/jogger/busker etc.: let wealth decide the tier.
    if (wealth != null) {
      if (wealth >= 0.97) return randIn(R, 10000, 90000);   // a hidden whale
      if (wealth >= 0.88) return randIn(R, 300, 2000);      // well-off
      if (wealth >= 0.6)  return randIn(R, 40, 300);        // comfortable
      if (wealth < 0.15)  return randIn(R, 5, 40);          // broke
    }
    return randIn(R, 20, 200);               // normal
  }

  // The array of VALUABLE item NAMES a ped is carrying. Most people: none, or a
  // Phone/Wallet at low wealth. The luxury archetypes carry the catalog's crown
  // jewels — but the mega-items (Patek/RM/Engagement Ring/Bearer Bonds) are RARE
  // rolls so they stay a jackpot. Returns [] for the broke majority.
  function rollValuables(archetype, wealth, rng2, opts) {
    const R = (typeof rng2 === "function") ? rng2 : rng;
    const a = archKey(archetype);
    const affluent = !!(opts && opts.affluent);
    const out = [];
    const w = wealth == null ? 0.4 : wealth;

    // TYCOON / BILLIONAIRE → a luxury WATCH. Omega common, AP rarer, Patek rare,
    // Richard Mille the rarest of all (a true once-in-a-run jackpot). Plus a
    // chance at a Briefcase of Cash, and a slim shot at Bearer Bonds / Art.
    if (a === "tycoon" || a === "billionaire") {
      const r = R();
      if (r < 0.015) out.push("Richard Mille");        // 1.5% — the unicorn
      else if (r < 0.07) out.push("Patek Philippe");   // ~5.5%
      else if (r < 0.27) out.push("Audemars Piguet");  // ~20%
      else out.push("Omega");                          // the rest: still a $4k watch
      if (R() < 0.12) out.push("Briefcase of Cash");
      if (R() < 0.03) out.push("Bearer Bonds");        // rare mega
      if (R() < 0.04) out.push("Art Piece");
      return out;
    }

    // MOB WIFE / KINGPIN'S WIFE → the JACKPOT target. The wife of a mob boss (or a
    // tycoon's spouse) is a walking vault: she carries the $5M Engagement Ring, a
    // Diamond Necklace AND a Tennis Bracelet for certain, plus a strong shot at a
    // $1.2M Diamond Tiara and a Designer Bag. Clipping/robbing her is several
    // million in ice in one go — but (see social.js) the whole crew hunts you for
    // it. Her wealth is proportional to her husband: she's loaded BECAUSE he is.
    if (a === "mobwife" || a === "mob-wife" || a === "bosswife" || a === "kingpinwife") {
      out.push("Engagement Ring");                     // the $5M rock — guaranteed
      out.push("Diamond Necklace");                    // +$250k
      out.push("Tennis Bracelet");                     // +$60k
      if (R() < 0.5) out.push("Diamond Tiara");        // +$1.2M, half the time
      if (R() < 0.7) out.push("Designer Bag");         // +$6k
      return out;
    }

    // AFFLUENT / HIGH-NET-WORTH → an Engagement Ring (mega, kept RARE) + sometimes a
    // Designer Bag and a Diamond Necklace. A tycoon's spouse rolls richer than an
    // affluent street whale — far likelier to be carrying the ring + the tiara.
    if (affluent || a === "richwoman" || a === "rich woman" || a === "heiress" || a === "tycoonwife") {
      const wife = (a === "tycoonwife");
      if (R() < (wife ? 0.55 : 0.06)) out.push("Engagement Ring");     // tycoon's wife: usually carries the rock
      else if (R() < 0.30) out.push("Diamond Necklace");
      else if (R() < 0.50) out.push("Tennis Bracelet");
      if (wife && R() < 0.30) out.push("Diamond Tiara");
      if (R() < 0.45) out.push("Designer Bag");
      return out;
    }

    // DEALER / MOBSTER / MADE / BOSS → street ice: a Gold Chain, maybe a Rolex,
    // and the bosses sometimes a Briefcase of Cash.
    if (a === "dealer" || a === "mobster" || a === "made" || a === "boss" ||
        a === "underboss" || a === "capo" || a === "trapper" || a === "kingpin") {
      if (R() < 0.7) out.push("Gold Chain");
      if (R() < 0.35) out.push("Rolex");
      const bossish = (a === "boss" || a === "underboss" || a === "kingpin" || a === "made");
      if (bossish && R() < 0.18) out.push("Briefcase of Cash");
      if (bossish && R() < 0.04) out.push("Diamond Necklace");
      return out;
    }

    // WELL-OFF generic (high wealth, ordinary archetype) → maybe a Rolex or a
    // Diamond Necklace, occasionally a Tennis Bracelet. Rarely a hidden whale's
    // Audemars.
    if (w >= 0.88 || a === "exec" || a === "merchant" || a === "tourist") {
      const r = R();
      if (r < 0.03 && w >= 0.95) out.push("Audemars Piguet");  // hidden whale
      else if (r < 0.10) out.push("Diamond Necklace");
      else if (r < 0.22) out.push("Rolex");
      else if (r < 0.34) out.push("Tennis Bracelet");
      if (R() < 0.30) out.push("Phone");
      return out;
    }

    // EVERYONE ELSE: mostly nothing. A Phone is the common "score"; the broke
    // sometimes have a Wallet (the truly poor have neither).
    if (w >= 0.4 && R() < 0.35) out.push("Phone");
    else if (R() < 0.18) out.push(w < 0.2 ? "Wallet" : "Phone");
    return out;
  }

  // ============================================================
  //  WEALTH TIERS, FAUCETS & SINKS — make money MEANINGFUL
  // ------------------------------------------------------------
  //  A player's total NET WORTH (cash + bank + property + cars + worn ice)
  //  places them in a tier: broke → hustler → comfortable → rich → KINGPIN.
  //  Tiers gate flavour, drive the cost of luxury sinks (which scale with how
  //  rich you are, the elastic-sink trick that keeps high earners spending),
  //  and let other modules react ("the kingpin walks in"). NET WORTH is the
  //  scoreboard, not raw cash.
  // ============================================================
  // EARTH-CALIBRATED, log-scale (one rung ≈ 10x the last — how real money
  // works). $250k is a paid-off house, not rich; RICH is never-work-again
  // money (~$10M), a real KINGPIN clears $100M, and the summit is the
  // billionaire class. The bottom of the economy already mirrors real prices
  // (a $9 burger, a $3M jet), so the ladder extends UP — nothing rebalances.
  // Career-fame faucets (fight purses, racing renown, business empires) are
  // what reach the top rungs; crime money is the early ladder.
  const TIERS = [
    { id: "broke",       name: "Broke",        min: 0,          color: "#8a93a3" },
    { id: "hustler",     name: "Hustler",      min: 10000,      color: "#9fd07e" },
    { id: "comfortable", name: "Comfortable",  min: 100000,     color: "#7fd0ff" },
    { id: "millionaire", name: "Millionaire",  min: 1000000,    color: "#ffd166" },
    { id: "rich",        name: "Rich",         min: 10000000,   color: "#ff9e6b" },
    { id: "kingpin",     name: "KINGPIN",      min: 100000000,  color: "#ff5d7e" },
    { id: "billionaire", name: "BILLIONAIRE",  min: 1000000000, color: "#e8c1ff" },
  ];
  // total value of items the player is carrying (jewellery, valuables, drugs)
  function invWorth() {
    const inv = g.cityInv || {}; let s = 0;
    for (const k in inv) { const it = ITEMS[k]; if (it && it.value) s += it.value * inv[k] * (it.tag === "drug" ? 1.5 : 1); }
    return s | 0;
  }
  // property + business equity, asked from zillow/empire if present. (Every guard round a man of rank asks how rich you
  // are, and each time every property in the city was asked whether it is yours: once a step now, and at once when money moves.)
  let _hwAt = -1, _hwCash = 0, _hwBank = 0, _hw = 0;
  function holdingsWorth() {
    const t = CBZ._matrixOwnStamp || 0;
    if (t > 0 && t === _hwAt && g.cash === _hwCash && g.cityBank === _hwBank) return _hw;
    _hw = holdingsNow(); _hwAt = t; _hwCash = g.cash; _hwBank = g.cityBank; return _hw;
  }
  function holdingsNow() {
    let s = 0;
    if (CBZ.cityZillow && CBZ.cityZillow.portfolioValue) s += CBZ.cityZillow.portfolioValue() | 0;
    else if (g.cityProps) { for (const p of g.cityProps) s += (p.equity || p.value || 0); }
    if (CBZ.cityEmpire && CBZ.cityEmpire.bizValue) s += CBZ.cityEmpire.bizValue() | 0;
    if (g.cityGarage) { for (const c of g.cityGarage) { const car = carByName(c.name || c); if (car) s += (car.value * 0.85) | 0; } }
    // live market value of the exchange portfolio (sim/stocks.js) — brokerage
    // wealth is real wealth: without this the Executive's opening portfolio
    // (and any player stock position) was invisible to every net-worth readout.
    if (CBZ.stocks && CBZ.stocks.portfolioValue) s += CBZ.stocks.portfolioValue() | 0;
    return s | 0;
  }
  function netWorth() {
    return ((g.cash || 0) + (g.cityBank || 0) + invWorth() + holdingsWorth()) | 0;
  }
  function wealthTier(nw) {
    nw = nw == null ? netWorth() : nw;
    let t = TIERS[0];
    for (const x of TIERS) if (nw >= x.min) t = x;
    return t;
  }
  // 0..1 progress toward the NEXT tier (for a HUD bar)
  function tierProgress(nw) {
    nw = nw == null ? netWorth() : nw;
    let cur = TIERS[0], next = null;
    for (let i = 0; i < TIERS.length; i++) { if (nw >= TIERS[i].min) { cur = TIERS[i]; next = TIERS[i + 1] || null; } }
    if (!next) return 1;
    return Math.max(0, Math.min(1, (nw - cur.min) / (next.min - cur.min)));
  }

  // ============================================================
  //  TURF INCOME — protection / taxes off the blocks you CONTROL
  // ------------------------------------------------------------
  //  Every zone your crew holds pays a daily street tax: shops kick up
  //  protection, dealers pay rent on the corner, residents pay "insurance".
  //  Per-zone take scales with the DISTRICT'S WEALTH (uptown/island blocks are
  //  worth far more than the projects), your CREW SIZE (more soldiers = more
  //  collectors working the doors), your GANG RANK (a boss skims the whole
  //  operation; a soldier just gets a cut), and HEAT (a hot block earns less —
  //  people lie low, cops sniff around). This is the backbone faucet that makes
  //  TAKING TERRITORY the point of the game. Other modules read turfIncome().
  // ------------------------------------------------------------
  //  Map a zone's centre to the richest-matching district tier so its tax tracks
  //  neighbourhood wealth even though zones are finer-grained than districts.
  function zoneWealthMul(cx, cz) {
    const D = DISTRICTS[districtAt(cx, cz)] || DISTRICTS.downtown;
    return D.tier;                          // 0.78 (projects) .. 1.30 (island)
  }
  // crew multiplier: 1 soldier ~ base; it scales sub-linearly so a huge crew
  // doesn't print infinite money (diminishing collectors).
  function crewMul() {
    let n = 0;
    if (CBZ.cityPlayerGangMembers) { const m = CBZ.cityPlayerGangMembers(); n = (m && m.length) || 0; }
    else n = (g.cityCrew | 0);
    return 1 + 0.5 * Math.sqrt(Math.max(0, n));   // 0 crew→1×, 4→2×, 16→3×
  }
  // rank multiplier: a member of an NPC crew skims less than a boss of their own.
  function rankMul() {
    // your OWN gang's blocks pay the men standing on them, and you collect it
    // from them by hand (city/playergang.js THE MONEY): nothing arrives here.
    // This faucet is the cut a MEMBER of somebody else's crew is paid.
    const pg = g.playerGang;
    if (pg && pg.founded && !g.cityMembership) return 0;
    const mem = g.cityMembership;
    if (mem) {
      const r = mem.rank;
      if (r === "boss" || r === "underboss") return 0.85;
      if (r === "lt" || r === "lieutenant" || r === "capo") return 0.45;
      return 0.22;                                // soldier's cut of the street tax
    }
    return 0;                                      // no crew → no turf income
  }
  // $/sec the player earns right now from every zone their crew controls.
  function turfIncome() {
    if (!CBZ.cityZoneControl || !CBZ.cityZones) return 0;
    if (CBZ.frontier) return 0;                    // (a town pays by hand: the envelopes of its shops, and what your men carry. No money by the second)
    const me = playerGangId();
    if (!me) return 0;
    const ctrl = CBZ.cityZoneControl();
    const owned = (ctrl.byGang && ctrl.byGang[me]) || 0;
    if (owned <= 0) return 0;
    const rank = rankMul(); if (rank <= 0) return 0;
    const base = (E.turfTaxPerZone || 4.5);       // $/sec per held zone, baseline
    const crew = crewMul();
    const heatPenalty = Math.max(0.4, 1 - 0.06 * (g.wanted | 0));
    // weight each held zone by its neighbourhood wealth
    let wealthSum = 0, n = 0;
    for (const z of CBZ.cityZones()) {
      if (z.owner === me) { wealthSum += zoneWealthMul(z.cx, z.cz); n++; }
    }
    const wealthAvg = n > 0 ? wealthSum / n : 1;
    // wealth-TIER perk: a tighter, more feared operation skims more off the
    // blocks (a kingpin's tax collectors don't get shorted). Feature-detected
    // from wealth.js so economy.js stays standalone.
    const perk = (CBZ.cityWealth && CBZ.cityWealth.tierPerk) ? (CBZ.cityWealth.tierPerk("turfMul") || 1) : 1;
    return base * owned * wealthAvg * crew * rank * heatPenalty * perk;
  }
  // a HUD-friendly breakdown of where the turf money comes from
  function turfIncomeInfo() {
    const me = playerGangId();
    const ctrl = (me && CBZ.cityZoneControl) ? CBZ.cityZoneControl() : { byGang: {}, total: 0 };
    const owned = (ctrl.byGang && ctrl.byGang[me]) || 0;
    return { zones: owned, total: ctrl.total || 0, perSec: Math.round(turfIncome()), crewMul: crewMul(), rankMul: rankMul() };
  }

  // ---- HIGH-VALUE FAUCETS (let a hustler actually get filthy rich) ---------
  // A risk-scaled cash drop for big scores (heist, robbery, kill bounty). The
  // payout scales with how RISKY it was (heat) and your respect (rep = access
  // to bigger jobs), so a kingpin's scores dwarf a rookie's. This is the faucet
  // that funds the climb — other modules call it for their reward amounts.
  function scoreReward(base, opts) {
    opts = opts || {};
    const heatMul = 1 + 0.10 * (g.wanted | 0);                 // riskier = richer
    const repMul = 1 + Math.min(1.4, (g.respect || 0) / 400);  // rep unlocks bigger paydays
    const luck = 0.85 + rng() * 0.4;
    let v = base * heatMul * repMul * luck;
    if (opts.tier) v *= (1 + 0.25 * (wealthTier().min > 0 ? TIERS.indexOf(wealthTier()) : 0));
    return Math.max(1, Math.round(v));
  }

  // ---- SERIOUS MONEY SINKS (so wealth stays meaningful) --------------------
  // Luxury / vanity sinks PRICE UP with your net worth (an elastic sink — the
  // richer you are, the more it costs to flex), which keeps draining whales so
  // money never becomes infinite & worthless. Other modules query these.
  const SINKS = {
    // a night out / bottle service / flexing — pure vanity drain
    bottleService(nw) { nw = nw == null ? netWorth() : nw; return Math.max(250, Math.round(250 + nw * 0.01)); },
    // daily property TAX as a fraction of holdings (recurring drain on the rich)
    propertyTaxRate: 0.00008,  // light background upkeep; Zillow owns property cashflow
    // bribing the cops scales with how much you're worth (they smell money) —
    // but your wealth-TIER perk (bribeDisc, from wealth.js) shaves it down: a
    // kingpin has cops on payroll, so money literally talks.
    bribeCost(stars, nw) {
      nw = nw == null ? netWorth() : nw;
      const base = (E.bribeBase || 150) * Math.max(1, stars || 1);
      let cost = base * (1 + Math.min(3, nw / 400000));
      const disc = (CBZ.cityWealth && CBZ.cityWealth.tierPerk) ? (CBZ.cityWealth.tierPerk("bribeDisc") || 0) : 0;
      cost *= (1 - Math.min(0.6, disc));
      return Math.max(1, Math.round(cost));
    },
    // hospital / repair / re-arm after a death — a sink that bites the careless
    medicalBill(nw) { nw = nw == null ? netWorth() : nw; return Math.max(200, Math.round(200 + nw * 0.004)); },
    // launder dirty cash: you lose a cut but it becomes safe (bank). The cut
    // SHRINKS as you build laundering infrastructure (businesses) — a real sink
    // that also rewards investing in the empire.
    launderCut() {
      let cut = 0.25;
      if (CBZ.cityEmpire && CBZ.cityEmpire.laundromats) cut -= 0.03 * (CBZ.cityEmpire.laundromats() | 0);
      return Math.max(0.06, cut);
    },
  };
  // Recurring tax/upkeep drain on the wealthy — called by the wage/income tick
  // (careers.js). Returns the $ to deduct this tick; keeps the rich spending.
  function upkeepDue() {
    const h = holdingsWorth();
    if (h <= 0) return 0;
    return Math.round(h * SINKS.propertyTaxRate);
  }
  // Convert dirty street cash to safe banked cash, minus a laundering haircut.
  // Returns { banked, lost } and applies it. A core sink for drug profits.
  function launder(amount) {
    amount = Math.max(0, amount | 0);
    if (amount <= 0) return { banked: 0, lost: 0 };
    // MONEY-CREATION GUARD: the debit and the credit used to be independent.
    // CBZ.city.spend() returns FALSE and deducts nothing when the wallet can't
    // cover `amount`, and the no-spend fallback clamped the debit at zero — but
    // `g.cityBank += banked` ran unconditionally either way, so laundering more
    // than you were carrying minted clean money out of nothing. Today's two
    // callers (wealth.js launderAll, empire.js launderHere) both pre-clamp to
    // g.cash so the exploit isn't reachable from the menus, but the hole was in
    // the primitive, not the callers. Take the cash FIRST; bank only what
    // actually left the wallet. Both callers already handle a {banked:0}
    // result, so the failure path is strictly safer and the success path is
    // byte-identical to before.
    const paid = (CBZ.city && CBZ.city.spend)
      ? CBZ.city.spend(amount)
      : ((g.cash || 0) >= amount ? ((g.cash = (g.cash || 0) - amount), true) : false);
    if (!paid) return { banked: 0, lost: 0 };
    const cut = SINKS.launderCut();
    const lost = Math.round(amount * cut);
    const banked = amount - lost;
    g.cityBank = (g.cityBank || 0) + banked;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return { banked, lost };
  }
  // a wallet/phone you might lift in addition to loose cash
  function rollWallet(wealth) {
    const cash = rollCash(wealth);
    let item = null;
    const r = rng();
    if (wealth > 0.8 && r < 0.5) item = ["Phone", "Cash Stack", "Rolex", "Laptop"][(rng() * 4) | 0];
    else if (r < 0.3) item = ["Wallet", "Phone", "Sunglasses"][(rng() * 3) | 0];
    return { cash, item };
  }

  // ---- car helpers ----------------------------------------------------------
  /* ONE OF A KIND (CARS `single`). free(model): nobody has met one yet, no such car stands or
     drives anywhere in the world that is built. COMMON: the catalogue without them, for whoever
     fills a car park by drawing from it. */
  const COMMON = CARS.filter((c) => !c.single);
  function free(model) { if (!model || !model.single) return true; for (const c of CBZ.cityCars || []) if (c && c.model && c.model.name === model.name && !c._scrapped) return false; return true; }
  function pickCar(rare) {
    // rarity-weighted: bias toward common unless `rare` asks for the good stuff
    // (deliberately CARS-only, never SPECIAL_VEHICLES — a boat has no business
    // rolling up as random street traffic or a random garage pull; see the
    // SPECIAL_VEHICLES comment above)
    const r = rare ? Math.pow(rng(), 0.4) : Math.pow(rng(), 2.2);  // skew
    // map r∈[0,1] onto the rarity-sorted list
    let best = CARS[0], bd = 9;
    for (const c of CARS) { const d = Math.abs(c.rarity - r); if (d < bd && !(c.single && !free(c))) { bd = d; best = c; } }
    return best;
  }
  // Resolve a model by name across BOTH catalogs — old real-world names are
  // canonicalized through CAR_NAME_ALIASES first, then ordinary cars (the
  // common case), then the special (motorcycle/boat) roster, so callers like
  // world.js's harbor (carByName("Speedboat")) and legacy-named callers
  // (millionaires.js SUPERCARS) all resolve through one lookup.
  function carByName(name) {
    const canon = CAR_NAME_ALIASES[name] || name;
    return CARS.find((c) => c.name === canon) || SPECIAL_VEHICLES.find((c) => c.name === canon) || CARS[0];
  }

  // ---- the city PROPERTY market index --------------------------------------
  // A single macro index that drifts slowly around 1.0. Zillow multiplies every
  // listing's base estimate by this index so values can move over a run without
  // twitching every frame.
  const MKT = {
    floor: 0.90, ceil: 1.14,     // housing should drift, not arcade-pulse
    sample: 18,                  // seconds between market samples
    revert: 0.018,               // pull back toward fair value per sample
    vol: 0.004,                  // small sample impulse
    momentumDecay: 0.62,
  };
  function initPropMarket() {
    g.cityPropMkt = { index: 1, momentum: 0, trend: "steady", sampleT: 0, shockT: 240 + rng() * 180, history: [1] };
  }
  function propMarket() { if (!g.cityPropMkt) initPropMarket(); return g.cityPropMkt; }
  // current macro multiplier applied to every property's base value
  function propIndex() { return propMarket().index; }
  function stepPropMarket(dt) {
    const m = propMarket();
    m.sampleT = (m.sampleT || 0) + dt;
    if (m.sampleT < MKT.sample) return;
    const elapsed = Math.min(90, m.sampleT);
    m.sampleT = 0;
    const scale = Math.max(0.25, Math.min(2, elapsed / 60));
    // mean reversion toward 1.0
    let v = (1 - m.index) * MKT.revert * scale;
    m.momentum = m.momentum * MKT.momentumDecay + (rng() - 0.5) * MKT.vol * scale;
    v += m.momentum;
    // rare, mild neighborhood headline. No boom/bust slot-machine swings.
    m.shockT -= elapsed;
    if (m.shockT <= 0) {
      m.shockT = 240 + rng() * 240;
      const shock = (rng() - 0.5) * 0.018;
      m.momentum += shock;
    }
    m.index = Math.max(MKT.floor, Math.min(MKT.ceil, m.index + v));
    m.trend = m.momentum > 0.0015 ? "rising" : m.momentum < -0.0015 ? "falling" : "steady";
    if (CBZ.now != null) {
      const h = m.history;
      if (!h._t || CBZ.now - h._t > 30000) { h._t = CBZ.now; h.push(m.index); if (h.length > 40) h.shift(); }
    }
  }
  // mortgage / finance terms (used by zillow.js for financed buys)
  const FINANCE = {
    minDownFrac: 0.20,    // smallest down payment on a financed purchase
    rate: 0.06,           // periodic interest charged on the outstanding balance
    minPaymentFrac: 0.04, // minimum principal+interest payment per finance tick
    maxLTV: 0.80,         // most you can borrow vs. value (1 - minDown)
  };

  CBZ.onThirdDriving(30.2, function (dt) {
    if (!(CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city")) return;
    stepPropMarket(dt);
  });

  // ---- recurring upkeep/tax drain on the wealthy (a real money SINK) -------
  // Once you own property/business, you owe upkeep + tax every payTick. This
  // keeps the rich from sitting on a static pile — money must keep MOVING.
  CBZ.onThirdDriving(30.4, function (dt) {
    if (g.mode !== "city") return;
    g._upkeepClock = (g._upkeepClock || 0) + dt;
    const tick = (E.payTick || 6);
    if (g._upkeepClock < tick) return;
    g._upkeepClock -= tick;
    const due = upkeepDue();
    if (due > 0) {
      const bank = g.cityBank || 0;
      if (bank >= due) { g.cityBank = bank - due; }
      else { g.cityBank = 0; if (CBZ.city && CBZ.city.spend) CBZ.city.spend(due - bank); }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    }
  });

  // ---- TURF INCOME PAYOUT (the protection/tax faucet) ----------------------
  // Pay out the held-turf street tax every payTick. Accumulates fractional cash
  // so even a one-zone crew eventually gets paid, and surfaces a one-line note
  // on the first collection so the player learns the loop. CHEAP: one timer,
  // gated to city mode + actually holding turf.
  let _turfShown = false;
  CBZ.onThirdDriving(30.6, function (dt) {
    if (g.mode !== "city") return;
    const rate = turfIncome();
    if (rate <= 0) { g._turfAcc = 0; return; }
    g._turfClock = (g._turfClock || 0) + dt;
    const tick = (E.payTick || 6);
    if (g._turfClock < tick) return;
    g._turfClock -= tick;
    g._turfAcc = (g._turfAcc || 0) + rate * tick;
    const pay = Math.floor(g._turfAcc);
    if (pay >= 1) {
      g._turfAcc -= pay;
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(pay);
      g.cityTurfEarned = (g.cityTurfEarned || 0) + pay;
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      if (!_turfShown && CBZ.city && CBZ.city.note) {
        _turfShown = true;
        const info = turfIncomeInfo();
        CBZ.city.note("Street tax from your " + info.zones + " block" + (info.zones === 1 ? "" : "s") + ": +$" + pay + ".", 3);
      }
    }
  });

  // ---- H4: THE CITY-WIDE RENT TICK (the WHY behind every job) --------------
  // housing.js leases EVERY resident a real micro-unit; this is the faucet/sink
  // side of that lease. Once per ~45s we sum the rent owed by all OCCUPIED
  // units in CBZ.cityHousing and move the money the way a real city does:
  //   • a unit in a building the PLAYER owns → that rent is INCOME (your
  //     tenants pay you): credited via CBZ.city.addCash with a throttled note.
  //   • every OTHER unit → a pure world SINK: the cash leaves the NPC's pocket
  //     to an off-screen landlord and never touches g.cash. This is the
  //     Cities:Skylines money sink that stops NPC wallets ballooning, and it's
  //     what makes "rent is due" a felt pressure rather than a UI number.
  // SCOPE: strictly cityHousing units — it never double-collects against
  // zillow's portfolio faucet (that pays off g.cityTenants[rec.id] LISTING
  // records, a separate player rent-out layer; zillow already skips the player's
  // own residence, and these per-floor micro-units are not zillow recs at all).
  // CHEAP: one accumulator, the units array walked once per cycle, early-out
  // when housing is absent. WHY (codebase voice): a corner is worth holding
  // because the 1st of the month always comes.
  const RENT_TICK = 45;          // seconds between city-wide rent cycles
  let _rentNoteShown = false;    // throttle the player "rent collected" note
  CBZ.cityRentTick = function (dt) {
    if (g.mode !== "city") return;
    const H = CBZ.cityHousing;
    if (!H || !H.units) return;                  // housing layer absent → no-op
    g._cityRentClock = (g._cityRentClock || 0) + (dt || 0);
    if (g._cityRentClock < RENT_TICK) return;
    g._cityRentClock -= RENT_TICK;
    let units;
    try { units = H.units(); } catch (e) { return; }
    if (!units || !units.length) return;
    let ownerIncome = 0;                          // rent owed to the PLAYER
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      // W8: a unit can hold a whole household now (occupants[]) — rent is
      // billed ONCE per unit, to the PRIMARY leaseholder only (occupants[0]).
      // A spouse/kid who joined via cityHouseholdJoin never gets their own
      // rent line — one address, one bill, exactly like a real lease.
      const occ = u.occupants && u.occupants[0];
      if (!occ || occ.dead) continue;             // empty/dead → no rent flows
      const rent = u.rent || 0;
      if (rent <= 0) continue;
      // does the PLAYER own this building? (home.owned flag set by realestate/
      // zillow, or an explicit player owner record). Their tenants pay them.
      const b = u.lot && u.lot.building;
      const home = b && b.home;
      const owner = b && b.owner;
      const playerOwned = !!(home && home.owned) || !!(owner && owner.type === "player");
      if (playerOwned) {
        ownerIncome += rent;
      }
      // OPTIONAL flavour (guarded HARD): nick the rent off the NPC's own wallet
      // so a broke ped reads as 'behind on rent'. Only when a numeric wallet
      // already exists (most peds carry ped.cash) — we never invent one, never
      // let an NPC go negative, and it's a modest debit so it's a pressure not a
      // wipe. This is the sink made personal: the money left their pocket.
      if (typeof occ.cash === "number" && occ.cash > 0) {
        const pay = Math.min(occ.cash, Math.max(1, Math.round(rent * 0.5)));
        occ.cash -= pay;
        occ._rentDue = Math.max(0, (occ._rentDue | 0) + (rent - pay));   // shortfall = how far behind
      } else if (typeof occ.cash === "number") {
        // already broke → the arrears climb (read elsewhere as 'behind').
        occ._rentDue = (occ._rentDue | 0) + rent;
      }
    }
    if (ownerIncome > 0 && CBZ.city && CBZ.city.addCash) {
      const credited = Math.round(ownerIncome);
      CBZ.city.addCash(credited);
      if (!_rentNoteShown && CBZ.city.note) {
        _rentNoteShown = true;                    // one-time teach, then the HUD carries it
        CBZ.city.note("Rent collected from your tenants: +$" + credited + ".", 3);
      }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    }
  };
  // drive the rent tick from the city onUpdate (own slot, after the other
  // money ticks). Gated to city mode inside the function above.
  CBZ.onThirdDriving(30.8, function (dt) { CBZ.cityRentTick(dt); });

  // --- the EQUIPPED-OUTFIT / DRIP API (the foundation everything else reads) --
  // Top-level globals so club.js (bouncer), shops.js (boutique equips on buy),
  // and hud.js (DRIP stat) can call them directly. cityPlayerDrip is the
  // PLAYER's status (equipped outfit); econ.drip stays the legacy whole-inv sum.
  CBZ.cityEquip = function (name) { return equip(name); };
  CBZ.cityUnequip = function (slotOrName) { return unequip(slotOrName); };
  CBZ.cityPlayerDrip = function () { return playerDrip(); };
  CBZ.cityIsEquipped = function (name) { return isEquipped(name); };
  CBZ.cityOutfitSlots = function () { return SLOTS.slice(); };
  // Reset hook for a new run (mode.js / worldstate reset should call this so the
  // worn outfit clears with the rest of city state — see "issues").
  CBZ.cityResetOutfit = function () { resetOutfit(); };

  // ============================================================
  //  AIRPOWER PRICES — the apex of the empire.
  // ------------------------------------------------------------
  //  The F-22 RAPTOR is the most expensive thing in the game: a $3M jet you can
  //  only base once you own the penthouse + its HANGAR. The actual purchase
  //  charge lives in playeraircraft.js / realestate (they read JET_PRICE here);
  //  economy.js just owns the number so the price is consistent everywhere.
  //  MISSILE_RESUPPLY is the cost to rearm one "Air-to-Ground Missile" crate.
  // ============================================================
  const JET_PRICE = 3000000;                              // $3,000,000 — the F-22 Raptor
  const MISSILE_RESUPPLY = ITEMS["Air-to-Ground Missile"].value;   // $/crate to rearm airpower

  // ============================================================
  //  ECONOMY_V2 — A REAL WEALTH DISTRIBUTION (owner: "the richest ones are
  //  not rich at all… one super rich driver is such a dumb rich list").
  //  ONE function answers "what is this person actually WORTH?" on a
  //  power-law by ROLE: listed-corp founders at the very top ($100M–$10B,
  //  read from sim/billionaires.js's shareholder ledger), city-company CEOs
  //  next (fortune ∝ their firm's live value — bigger company, richer CEO),
  //  tycoons/moguls $5M–$500M with a rare ultra outlier, crime bosses & VIPs
  //  in the low millions, PRO RACERS at their honest purse (mid-tier — a
  //  driver must never top this board again), and workers at the floor.
  //
  //  DETERMINISM SCOPE: a runtime UI/mission read, NEVER a world-build input
  //  — do not call from any generation path. The shared fortunes (company
  //  value, billionaire ledger) are already deterministic; the per-identity
  //  CBZ.hash01 channels below key on identity ids (spawn-order dependent),
  //  which is fine for a local read and keeps one individual's fortune
  //  STABLE for their whole life (no jitter between renders).
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.ECONOMY_V2 == null) CBZ.CONFIG.ECONOMY_V2 = true;
  const SALT_TY = 73020, SALT_TY2 = 73021, SALT_BOSS = 73030, SALT_VIP = 73040;
  function idNum(id) { const n = parseInt(String(id == null ? "" : id).replace(/^\D+/, ""), 10); return isFinite(n) ? n : 0; }
  function pedValuables(p) {
    let s = 0; const vals = p && p.valuables;
    if (vals) for (let i = 0; i < vals.length; i++) { const it = ITEMS[vals[i]]; if (it && it.value) s += it.value; }
    return s;
  }
  function pocketOf(p) { return Math.max(0, (p.cash || 0) + pedValuables(p)); }
  // is this ped one of the listed-corp founders? (ordinary peds carry _sid too,
  // so membership in the founder roster is the test — never sid presence alone)
  function founderRecOf(p) {
    const B = CBZ.billionaires; if (!B || !B.founders) return null;
    const sid = p._bilFounder || p._sid; if (!sid) return null;
    const fs = B.founders();
    for (let i = 0; i < fs.length; i++) if (fs[i].sid === sid) return fs[i];
    return null;
  }
  /* A FORTUNE YOU CAN TAKE FROM IS A FORTUNE THAT FALLS.
     Six of the seven branches below are COMPUTED — a power law, a treasury
     multiple, a VIP tier, a wage-class cushion. There is no wallet behind them,
     so before city/take.js there was no way to make one of them poorer: you
     could ransom a tycoon's daughter and the rich list showed him unchanged the
     next second. `_drained` is the dollars that have actually been taken off
     this person (written ONLY by city/take.js's estate pool, which is the one
     place that can move a computed fortune), and every readout in the game —
     the phone, both leaderboards, the dossier, the next ransom's own purse —
     reads this function, so subtracting it once here is the whole fix.
     Byte-identical for anybody who has never been taken from. */
  function drainedOf(p) { const d = p && p._drained; return (typeof d === "number" && isFinite(d) && d > 0) ? d : 0; }
  function netWorthOf(p) {
    return Math.max(0, netWorthGross(p) - drainedOf(p));
  }
  function netWorthGross(p) {
    if (!p) return 0;
    const pk = pocketOf(p);
    if (!(CBZ.CONFIG && CBZ.CONFIG.ECONOMY_V2)) return pk + (p.bounty || 0);
    // 1) LISTED-CORP FOUNDER — shares × live price + ledger cash: the true top.
    const fr = founderRecOf(p);
    if (fr && CBZ.billionaires.netWorthOf) return Math.round(CBZ.billionaires.netWorthOf(fr.sid) + pk);
    // 2) CITY-COMPANY CEO — fortune ∝ the firm's live value (companies.js owns the math).
    if (p.isCompanyOwner && CBZ.cityCompanies && CBZ.cityCompanies.ownerNetWorth) {
      const co = CBZ.cityCompanies.coByOwnerPed ? CBZ.cityCompanies.coByOwnerPed(p) : null;
      if (co) return Math.round(CBZ.cityCompanies.ownerNetWorth(co) + pk);
    }
    // 3) TYCOON / MOGUL — power-law $5M–$500M; the top decile goes ultra (to ~$5B).
    if (p._milli) {
      const idn = idNum(p._identityId) || idNum(p.name) || 7;
      const u = CBZ.hash01(idn, 1, SALT_TY);
      let nw = 5e6 * Math.pow(100, Math.pow(u, 1.6));
      if (u > 0.9) nw *= 4 + CBZ.hash01(idn, 2, SALT_TY2) * 16;
      return Math.round(nw + (p._milliBag || 0));
    }
    // 4) CRIME BOSS — treasury-linked millions.
    if (p.gang && (p.isBoss || p.rank === "boss")) {
      const gRec = CBZ.cityGangById ? CBZ.cityGangById(p.gang) : null;
      const u = CBZ.hash01(idNum(p.gang) || 3, 4, SALT_BOSS);
      const strength = (gRec && CBZ.cityGangStrength) ? CBZ.cityGangStrength(gRec) : 0;
      return Math.round(400000 + (((gRec && gRec.treasury) || 0) * 8) + strength * 15000 + u * 2e6 + pk);
    }
    // 5) VIP principal (vips.js) — famous money, not founder money.
    if (p.vipTitle || p.vipLvl) {
      const u = CBZ.hash01(idNum(p._identityId) || 5, 6, SALT_VIP);
      return Math.round(2e6 * (1 + (p.vipLvl || 0)) * (0.7 + u * 0.9) + pk);
    }
    // 6) PRO RACER — the honest purse (seed + points + wins, NO player-scale
    //    inflation), capped mid-tier: a hot season reads rich, never #1.
    if (p._racer) {
      const r = p._racer;
      const purse = (r.purseSeed || 3) * 1e6 + (r.points || 0) * 120000 + (r.wins || 0) * 750000;
      return Math.round(Math.min(20e6, purse) + pk);
    }
    // 7) everyone else — pocket + a wage-class cushion. Drivers/service stay at the floor.
    return Math.round(pk + (p.bounty || 0) + Math.pow(p.wealth || 0, 3) * 40000);
  }
  // short role text for the rich list's occupation column
  function occupationOf(p) {
    if (!p) return "Civilian";
    const fr = founderRecOf(p);
    if (fr) {
      const co = CBZ.corps && CBZ.corps.get ? CBZ.corps.get(fr.companyId) : null;
      return "Founder · " + ((co && co.name) || fr.sym || "listed corp");
    }
    if (p.isCompanyOwner && CBZ.cityCompanies && CBZ.cityCompanies.coByOwnerPed) {
      const co = CBZ.cityCompanies.coByOwnerPed(p);
      if (co) return "CEO · " + co.name;
    }
    if (p._milli) return p._milliTitle || "Tycoon";
    if (p.gang && (p.isBoss || p.rank === "boss")) return "Crime Boss";
    if (p.vipTitle) return p.vipTitle;
    if (p._racer) return "Racer #" + (p._racer.number != null ? p._racer.number : "?");
    return p.job || p.archetype || "Civilian";
  }
  CBZ.cityNetWorthOf = netWorthOf;
  CBZ.cityOccupationOf = occupationOf;

  CBZ.cityEcon = {
    ITEMS, SHOP_STOCK, CARS, SPECIAL_VEHICLES, rng,
    // --- airpower prices (the F-22 + its rearm) ---
    JET_PRICE, MISSILE_RESUPPLY,
    add, has, count, take, drip, buyPrice, sellPrice, wholesalePrice,
    // composable wardrobe catalog (contract C): tag-filtered item records
    itemsByTag,
    // equipped-outfit drip model
    SLOTS, equip, unequip, slotOf, isEquipped, outfit, resetOutfit, playerDrip,
    /* what this counter sells: by its own sign where you have the shop
       (city/trades.js), else by its kind */
    stockFor(kind, lot) {
      const t = lot && CBZ.shopTrade ? CBZ.shopTrade(lot, kind) : null;
      return (t && tradeStock(t)) || SHOP_STOCK[kind] || [];
    },
    streetPrice, recordSale, recordBuy, initMarket,
    rollCash, rollCashFor, rollValuables, rollWallet, pickCar, carByName, free: free, COMMON: COMMON,
    // --- living street market (supply & demand, per district) ---
    DISTRICTS, districtAt, districtAtPos, districtName, playerDistrict,
    bestMarket, activeTip, fenceBonus, bumpFenceRep,
    // --- territory → margins + risk + the turf-tax faucet ---
    turfStanding, turfSellMult, turfBuyMult, turfRiskMult, playerGangId,
    turfIncome, turfIncomeInfo,
    // --- wealth tiers, faucets & sinks ---
    TIERS, netWorth, invWorth, holdingsWorth, wealthTier, tierProgress,
    // ECONOMY_V2: NPC net worth + occupation (mirrors CBZ.cityNetWorthOf/-OccupationOf)
    netWorthOf, occupationOf,
    scoreReward, SINKS, upkeepDue, launder,
    // property market: a drifting macro index Zillow multiplies prices by
    propIndex, propMarket, initPropMarket, FINANCE,
    propTrend() { return propMarket().trend; },
    propHistory() { return propMarket().history.slice(); },
    randomLoot(rich) {
      const pool = rich
        ? ["Phone", "Wallet", "Cash Stack", "Gold Chain", "Rolex", "Laptop", "Diamond Ring"]
        : ["Wallet", "Phone", "Sunglasses", "Sneakers"];
      return pool[(rng() * pool.length) | 0];
    },
  };
})();

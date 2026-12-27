/* ============================================================
   city/trades.js: WHAT THE SIGN OVER THE DOOR SAYS THIS PLACE SELLS.

   A building's `kind` says how it is built and which systems run in it. It
   does not say what it trades in: a sheriff's office is a "security" shell,
   a bakery and a fishmonger are both "food". This is the one table that does.
   Shelves, counters, tills, crates, shoplifters and the word over the
   keeper's head all ask here:

     CBZ.shopTrade(lot)        { id, keeper, stock, ... } | null
                               null: an ordinary shop of its kind, whose stock
                               is cityEcon's list for that kind
     CBZ.cityEcon.stockFor(kind, lot)   the names it sells (city/economy.js)
     CBZ.cityLawOffice(lot)    { rank, kind, name } | null
     CBZ.shopKeeper(lot)       the word for whoever stands behind the counter

   A row: [kinds, sign, trade]. First match wins, so the narrow sign stands
   above the broad one. A trade:
     id       its own word (the till's average ticket is kept by it)
     keeper   what the person behind the counter is called
     stock    the goods, best first; or the name of a kind whose list it shares
     room     city/storegoods.js's fixtures where the kind's would be wrong
     shelved  a clothes shop whose goods are not the racks' (hats, boots): it is
              fitted with shelves, never with city/clothingstore.js's room
     tailor   that room in its tailor's finish, suits and ties only
     desk     an office with a counter: nothing for sale, no till, no jobs going
     bag      a food shop you carry things home from (a kitchen's you eat there)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const LAW = /\b(sheriff|marshal|police|constable|rangers?)\b/i;
  CBZ.LAW_SIGN = LAW;

  const SPIRITS = ["Beer", "Six-Pack", "Red Wine", "Whiskey", "Vodka", "Rum"];
  const SHELVES = { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 0, coffee: false };
  const WITH_COLD = { walls: [-1, 1], wallStart: 3.4, lanes: 2, cooler: 4, coffee: false };
  const EAT = "food", SHOP = "food store", STORE = "food store hardware";

  const ROWS = [
    // ---- the law: a desk, not a shop
    ["security", LAW, { id: "law", desk: true, stock: [] }],
    ["security", /authority|office/i, { id: "office", keeper: "Harbour officer", desk: true, stock: [] }],

    // ---- food you take home
    [SHOP, /liquor|off.?licen[cs]e|spirits/i, { id: "liquor", bag: true, keeper: "Clerk", room: WITH_COLD,
      stock: SPIRITS.concat(["Cigarettes", "Cigar", "Lighter", "Soda", "Water", "Chips"]) }],
    [STORE, /news|tobacco/i, { id: "news", keeper: "Newsagent", room: WITH_COLD,
      stock: ["Newspaper", "Magazine", "Comic Book", "Paperback", "Cigarettes", "Cigar", "Lighter", "Road Map", "Postcard", "Gum", "Candy Bar", "Soda", "Water"] }],
    [SHOP, /duty.?free/i, { id: "dutyfree", bag: true, keeper: "Clerk", room: SHELVES,
      stock: ["Whiskey", "Vodka", "Rum", "Red Wine", "Cigarettes", "Cigar", "Perfume", "Candy Bar", "Sunglasses", "Road Map", "Postcard"] }],
    [SHOP, /farm stand|fruit|\bveg/i, { id: "greengrocer", bag: true, keeper: "Greengrocer",
      stock: ["Apple", "Banana", "Orange", "Tomato", "Carrot", "Corn", "Eggs", "Milk", "Cheese", "Honey", "Water"] }],
    [SHOP, /fish (market|hall)|\bfish$|fishmonger/i, { id: "fishmonger", bag: true, keeper: "Fishmonger",
      stock: ["Fresh Fish", "Prawns", "Crab", "Fried Fish", "Water", "Soda"] }],
    [SHOP, /\bmeats?\b|butcher/i, { id: "butcher", bag: true, keeper: "Butcher",
      stock: ["Steak", "Sausages", "Fresh Meat", "Beef Jerky", "Dog Food", "Eggs"] }],
    [SHOP, /grocer|general|(company|county|corner|mill) store|\bstores$|\bmarket$|provisions|convenience/i, { id: "grocer", bag: true, keeper: "Grocer", stock: "store", room: "store" }],
    ["food store", /\bbread\b|baker/i, { id: "bakery", bag: true, keeper: "Baker",
      stock: ["Bread", "Croissant", "Doughnut", "Cherry Pie", "Coffee", "Milk", "Water"] }],

    // ---- food made for you
    [EAT, /fish (&|and) chips/i, { id: "chippy", keeper: "Fryer", stock: ["Fried Fish", "Fries", "Sausages", "Soda", "Water"] }],
    [EAT, /steak|chophouse/i, { id: "steakhouse", keeper: "Cook", stock: ["Supper", "Burger", "Fries", "Red Wine", "Beer", "Whiskey", "Water"] }],
    [EAT, /kitchen|common pot|hearth|saffron|clay oven|cardamom|charcoal|plantain|canteen/i, { id: "kitchen", keeper: "Cook", stock: ["Supper", "Corn", "Cherry Pie", "Sandwich", "Tea", "Coffee", "Soda", "Water"] }],
    [EAT, /gelato|ice cream/i, { id: "gelato", keeper: "Gelato maker", stock: ["Gelato", "Milkshake", "Coffee", "Soda", "Water"] }],
    [EAT, /caf[eé]|coffee|\btea\b|samovar|bistro/i, { id: "cafe", keeper: "Barista", stock: ["Coffee", "Tea", "Croissant", "Doughnut", "Cherry Pie", "Sandwich", "Milk", "Water"] }],
    [EAT, /noodle|ramen/i, { id: "noodles", keeper: "Cook", stock: ["Noodle Soup", "Prawns", "Beer", "Soda", "Water"] }],
    [EAT, /slice|pizza/i, { id: "pizza", keeper: "Pizza cook", stock: ["Pizza Slice", "Soda", "Beer", "Water"] }],
    [EAT, /hermanos|taco|cantina|taqueria/i, { id: "tacos", keeper: "Cook", stock: ["Taco", "Burrito", "Corn", "Beer", "Soda", "Water"] }],
    [EAT, /fondue/i, { id: "fondue", keeper: "Cook", stock: ["Fondue", "Cheese", "Bread", "Red Wine", "Coffee", "Water"] }],
    [EAT, /tavern|anchor|\binn\b|saloon/i, { id: "tavern", keeper: "Landlord", stock: ["Beer", "Red Wine", "Rum", "Fried Fish", "Burger", "Fries", "Water"] }],
    [EAT, /chowder|sea room|galley|old salt|sandbar|smokehouse|kipper|fish grill/i, { id: "seafood", keeper: "Cook", stock: ["Chowder", "Fried Fish", "Prawns", "Crab", "Fries", "Beer", "Coffee", "Soda", "Water"] }],
    [EAT, /\bdeli\b/i, { id: "deli", keeper: "Deli clerk", stock: ["Sandwich", "Hotdog", "Sausages", "Cheese", "Doughnut", "Chips", "Coffee", "Soda", "Water"] }],
    [EAT, /automat/i, { id: "automat", keeper: "Cashier", stock: ["Sandwich", "Cherry Pie", "Doughnut", "Apple", "Coffee", "Milk", "Soda", "Water"] }],
    [EAT, /drive.?in/i, { id: "drivein", keeper: "Carhop", stock: ["Burger", "Hotdog", "Fries", "Milkshake", "Soda", "Water"] }],

    // ---- books, pictures, glasses, wires
    ["electronics store", /\bbook/i, { id: "books", keeper: "Bookseller", room: SHELVES,
      stock: ["Paperback", "Hardcover", "Comic Book", "Magazine", "Newspaper", "Road Map", "Postcard"] }],
    ["electronics eyewear", /optic|spectacle|eyewear/i, { id: "optician", keeper: "Optician", stock: "eyewear", room: "eyewear" }],
    ["electronics", /pictures|photo|camera/i, { id: "camera", keeper: "Photographer", stock: ["Camera", "Film", "Photo Frame", "Batteries", "Binoculars", "Postcard"] }],
    ["electronics", /telegraph|phone|repair/i, { id: "phones", keeper: "Repairer", stock: ["Phone", "Burner Phone", "Phone Charger", "Batteries", "Laptop"] }],

    // ---- tools, and the stores that are called hardware
    ["hardware", /sundr|provisions|convenience|(company|crossroads) store/i, { id: "sundries", keeper: "Grocer", stock: "store", room: "store" }],
    ["hardware", /gift|souvenir/i, { id: "gifts", keeper: "Clerk", room: SHELVES,
      stock: ["Postcard", "Road Map", "Photo Frame", "Snapback", "Tee", "Sunglasses", "Beach Towel", "Candy Bar", "Water", "Cigarettes", "Lighter"] }],
    ["hardware", /paraffin|lantern|lamp|brass|copper/i, { id: "lamps", keeper: "Lamp seller",
      stock: ["Lantern", "Flashlight", "Batteries", "Lighter", "Gas Can", "Rope", "Toolbox", "Work Gloves"] }],
    ["hardware", /feed|farm|furrow|fence|grange|stockyard/i, { id: "feed", keeper: "Feed merchant",
      stock: ["Chicken Feed", "Seed Packet", "Hay", "Oats", "Dog Food", "Dandy Brush", "Carrot", "Rope", "Work Gloves", "Shovel", "Hatchet", "Gas Can", "Work boots, square toe"] }],
    ["hardware", /aero|aviation/i, { id: "aero", keeper: "Parts clerk",
      stock: ["Parachute", "Wingsuit", "Headset", "Aviators", "Toolbox", "Power Drill", "Motor Oil", "Batteries", "Flashlight", "Duct Tape", "First Aid Kit"] }],
    ["hardware", /implement/i, { id: "implements", keeper: "Machinery dealer", stock: ["Shovel", "Pickaxe", "Hatchet", "Toolbox", "Power Drill", "Motor Oil", "Gas Can", "Rope", "Work Gloves"] }],
    ["hardware", /\bparts\b/i, { id: "carparts", keeper: "Parts clerk",
      stock: ["Motor Oil", "Gas Can", "Batteries", "Toolbox", "Power Drill", "Duct Tape", "Flashlight", "Rope", "Work Gloves"] }],
    ["hardware", /chandler|net loft|net & rope|dockers|rigging|marine|tackle|\bbait\b|ship'?s stores|tar & twine/i, { id: "chandlery", keeper: "Chandler",
      stock: ["Rope", "Life Jacket", "Compass", "Binoculars", "Lantern", "Flashlight", "Batteries", "Duct Tape", "Knife", "Work Gloves", "Motor Oil", "Gas Can", "First Aid Kit"] }],
    ["hardware", /general store|trading post|mercantile|dry goods|town supply|supplies|traders|bazaar|bicycles/i, { id: "general", keeper: "Storekeeper",
      stock: ["Canned Beans", "Bread", "Beef Jerky", "Candy Bar", "Water", "Cigarettes", "Lighter", "Newspaper", "Road Map", "Lantern", "Batteries", "Rope", "Work Gloves", "Hatchet", "Shovel",
        "Duct Tape", "First Aid Kit", "Feed store straw hat", "Red bandana", "Work boots, square toe"] }],
    ["hardware", /\bsaw\b|lumber|timber/i, { id: "lumber", keeper: "Clerk",
      stock: ["Hatchet", "Rope", "Work Gloves", "Ladder", "Toolbox", "Power Drill", "Gas Can", "Motor Oil", "Lantern", "Flashlight", "First Aid Kit"] }],

    // ---- clothes. (what hangs on a clothingstore.js rack is the part of `stock` it has a cut for)
    ["clothing boutique", /carpet|blanket|kanga|weaver|\bcloth\b|shawl/i, { id: "cloth", keeper: "Draper", shelved: true,
      stock: ["Carpet", "Wool Blanket", "Printed Cloth", "Beach Towel", "Gingham Sundress", "Blue Sundress", "Red bandana", "Navy bandana"] }],
    ["clothing boutique", /hatter|\bhats?\b/i, { id: "hatter", keeper: "Hatter", shelved: true,
      stock: ["Feed store straw hat", "Wool felt hat", "Palm leaf hat, open crown", "Fur felt hat, Gus crease", "20X beaver hat, black", "Telescope hat, bone", "100X silverbelly hat", "Fedora", "Snapback", "Beanie"] }],
    ["clothing boutique", /oilskin|salt & thread|foghorn|workwear|overalls|gansey|sou'?wester|sailmaker/i, { id: "workwear", keeper: "Outfitter", shelved: true,
      stock: ["Oilskin duster", "Denim jacket", "Work jeans", "Coveralls", "Hoodie", "Beanie", "Work Gloves", "Work boots, square toe", "Leather belt", "Life Jacket"] }],
    ["clothing boutique", /botas|\bboots?\b/i, { id: "boots", keeper: "Bootmaker", shelved: true,
      stock: ["Work boots, square toe", "Ropers", "Stitched boots, blue shaft", "Wingtip boots, red shaft", "Lone Star boots", "Black boots, inlaid roses", "Caiman boots", "Leather belt", "Tooled belt, silver buckle"] }],
    ["clothing boutique", /surf/i, { id: "surf", keeper: "Clerk", shelved: true,
      stock: ["Sunscreen", "Board Wax", "Beach Towel", "Tee", "Graphic Tee", "Sunglasses", "Sport Wraps", "Snapback", "Water"] }],
    ["clothing boutique", /army|slop chest|surplus/i, { id: "surplus", keeper: "Clerk", shelved: true,
      stock: ["Cargo Pants", "Bomber Jacket", "Coveralls", "Beanie", "Work boots, square toe", "Leather belt", "Work Gloves", "Binoculars", "Compass", "Lantern", "Rope", "Aviators"] }],
    ["clothing boutique", /prairie|clover|dry goods|mercantile|desert outfitters|frontier|ranch|western/i, { id: "western", keeper: "Outfitter", shelved: true,
      stock: ["Work jeans", "Dark bootcut jeans", "Blue snap shirt", "Red plaid snap shirt", "Green plaid snap shirt", "Denim jacket", "Canvas waistcoat", "Feed store straw hat", "Wool felt hat",
        "Leather belt", "Red bandana", "Navy bandana", "Work boots, square toe", "Ropers", "Coveralls"] }],
    ["clothing boutique", /silk|counsel|meridian|continental|tailor|menswear|sunday best/i, { id: "tailor", keeper: "Tailor", tailor: true,
      stock: ["White Collared Shirt", "Navy Collared Shirt", "Navy Tie", "Burgundy Tie", "Black Bow Tie", "Navy Blazer", "Charcoal Blazer", "Charcoal Suit", "Navy Pinstripe Suit", "Slate Chalk-Stripe Suit",
        "Ivory Waistcoat Suit", "Plum Velvet Tuxedo", "Ivory Peak Tuxedo", "Evening Tuxedo", "Silk Shirt", "Dress Shoes", "Loafers"] }],
    ["clothing boutique", /alpine|powder|peak|northlight|pass outfitters|timberfrost|glacier|\bski\b/i, { id: "ski", keeper: "Outfitter",
      stock: ["Ski Goggles", "Aurora Goggles", "Glacier Goggles", "Beanie", "Work Gloves", "Puffer Jacket", "Black Bomber", "Navy Tracksuit", "Red Tracksuit", "Grey Hoodie", "Black Hoodie", "Hoodie", "White Tee"] }],
    ["clothing boutique", /second act|thrift|vintage|outside clothes/i, { id: "thrift", keeper: "Clerk",
      stock: ["Indigo Chore Coat", "Denim Jacket", "Varsity Jacket", "Cream Varsity Jacket", "Gingham Sundress", "Blue Sundress", "Black Dress", "Graphic Tee", "Grey Hoodie", "Tan Blazer", "Brown Glen-Check Suit",
        "Fedora", "Ripped Jeans", "Retro Frames"] }],

    ["store", /\bdiv(e|ing)\b/i, { id: "dive", keeper: "Dive master", stock: ["Life Jacket", "Compass", "Flashlight", "Batteries", "Rope", "Sunscreen", "Water", "First Aid Kit"] }],

    // ---- money
    ["pawn", /bail/i, { id: "bail", keeper: "Bail bondsman", stock: [] }],
    ["pawn", /liquor/i, { id: "liquorloans", keeper: "Pawnbroker", stock: ["Beer", "Six-Pack", "Whiskey", "Vodka", "Rum", "Cigarettes", "Electric Guitar", "Camera", "Game Console", "Boombox", "Phone", "Knife"] }],

    ["pawn", /chandler|sextant|ship'?s pawn|compass|slop chest|wrecker|seamen/i, { id: "seapawn", keeper: "Pawnbroker",
      stock: ["Compass", "Binoculars", "Lantern", "Life Jacket", "Rope", "Knife", "Acoustic Guitar", "Camera", "Phone", "Toolbox", "Power Drill"] }],

    // ---- guns, and what is sold beside them
    ["guns", /blast|powder house|dynamite/i, { id: "blasting", keeper: "Powderman", shelved: true, stock: ["C4 Charge", "Pickaxe", "Shovel", "Rope", "Lantern", "Flashlight", "Batteries", "Work Gloves", "Toolbox", "First Aid Kit"] }],
    ["guns", /sporting|buck|harpoon|hunt|tackle|rods|wildfowl|ranger|warden|marsh|varmint|rifle co/i, { id: "hunting", keeper: "Gunsmith",
      stock: ["Rifle", "Shotgun", "Ranger", "Sniper", "Revolver", "Ammo Box", "Knife", "Body Armor", "Hatchet", "Binoculars", "Compass", "Flashlight", "Rope"] }],

    ["hospital", /apothecary|dispensary/i, { id: "chemist", keeper: "Pharmacist", stock: "pharmacy" }],
    ["gym", /\bspa\b/i, { id: "spa", keeper: "Attendant", stock: ["Beach Towel", "Shampoo", "Perfume", "Sunscreen", "Water"] }],
  ];

  const BY_KIND = {};
  for (const r of ROWS) for (const k of r[0].split(" ")) (BY_KIND[k] || (BY_KIND[k] = [])).push(r);

  const signOf = (lot) => { const b = lot.building; return String((b && (b.name || (b.shop && b.shop.name))) || lot.name || ""); };
  const memo = new Map();
  function tradeOf(kind, sign) {
    const key = kind + "|" + sign;
    let t = memo.get(key);
    if (t === undefined) {
      const L = BY_KIND[kind] || [];
      t = null;
      for (let i = 0; i < L.length; i++) if (L[i][1].test(sign)) { t = L[i][2]; break; }
      memo.set(key, t);
    }
    return t;
  }
  CBZ.shopTrade = function (lot, kind) {
    if (!lot) return null;
    // (an island shop is told its trade: world/island_shops.js)
    if (lot.building && lot.building.trade) return byId[lot.building.trade] || null;
    const k = kind || lot.kind || (lot.building && lot.building.shop && lot.building.shop.kind);
    return k && BY_KIND[k] ? tradeOf(k, signOf(lot)) : null;
  };
  const byId = {};
  for (const r of ROWS) if (!byId[r[2].id]) byId[r[2].id] = r[2];
  CBZ.shopTradeById = function (id) { return byId[id] || null; };
  // the same answer for a sign with no building yet (a town being planned)
  CBZ.shopTradeOf = function (kind, sign) { return BY_KIND[kind] ? tradeOf(kind, String(sign || "")) : null; };
  CBZ.shopTrades = ROWS;

  // ---- WHO STANDS BEHIND IT: his trade's word, and it is his job as well (what he wears goes by it, city/outfits.js)
  const KEEPER = {
    bank: "Teller", pawn: "Pawnbroker", guns: "Gunsmith", jewelry: "Jeweler", bar: "Bartender", barber: "Barber", hospital: "Nurse", food: "Cook", gas: "Clerk", drugs: "Dealer",
    store: "Grocer", hardware: "Clerk", electronics: "Clerk", eyewear: "Optician", pharmacy: "Pharmacist", clothing: "Clerk", carlot: "Car dealer", chop: "Mechanic", gym: "Trainer",
    casino: "Cashier", realtor: "Realtor", lodging: "Desk clerk", motel: "Desk clerk", raceway: "Race marshal", arena: "Promoter", paintball: "Referee", transit: "Dispatcher",
    cityhall: "Clerk", airfield: "Dispatcher", racepark: "Bookie",
  };
  CBZ.shopKeeper = function (lot) {
    const o = CBZ.cityLawOffice(lot), t = o ? null : CBZ.shopTrade(lot);
    if (o) return o.rank === "Deputy" ? "Sheriff's deputy" : "Police officer";
    return (t && t.keeper) || (lot.kind === "security" ? "Private security" : KEEPER[lot.kind]) || "Store owner";
  };

  const offices = new Map();
  CBZ.cityLawOffice = function (lot) {
    const t = lot && CBZ.shopTrade(lot);
    if (!t || t.id !== "law") return null;
    const name = signOf(lot);
    let o = offices.get(name);
    if (!o) {
      const w = LAW.exec(name)[1].toLowerCase().replace(/^rangers$/, "ranger");
      offices.set(name, o = { rank: w === "sheriff" ? "Deputy" : "Officer", kind: w, name: name });
    }
    return o;
  };
})();

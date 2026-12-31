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
     hours    [from, till] where its kind's would be wrong; null: it never shuts
     board    what it chalks on the board by its door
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
    ["security", /authority|office/i, { id: "office", keeper: "Harbour clerk", desk: true, stock: [] }],

    // ---- food you take home
    [SHOP, /liquor|off.?licen[cs]e|spirits/i, { id: "liquor", hours: [10, 0], board: ["COLD BEER", "six for the price of five"], bag: true, keeper: "Clerk", room: WITH_COLD,
      stock: SPIRITS.concat(["Cigarettes", "Cigar", "Lighter", "Soda", "Water", "Chips"]) }],
    [STORE, /news|tobacco/i, { id: "news", hours: [6, 20], board: ["LATE EDITION", "read it here first"], keeper: "Newsagent", room: WITH_COLD,
      stock: ["Newspaper", "Magazine", "Comic Book", "Paperback", "Cigarettes", "Cigar", "Lighter", "Road Map", "Postcard", "Gum", "Candy Bar", "Soda", "Water"] }],
    [SHOP, /duty.?free/i, { id: "dutyfree", bag: true, keeper: "Clerk", room: SHELVES,
      stock: ["Whiskey", "Vodka", "Rum", "Red Wine", "Cigarettes", "Cigar", "Perfume", "Candy Bar", "Sunglasses", "Road Map", "Postcard"] }],
    [SHOP, /farm stand|fruit|\bveg/i, { id: "greengrocer", hours: [7, 19], board: ["PICKED TODAY", "apples, corn, tomatoes"], bag: true, keeper: "Greengrocer",
      stock: ["Apple", "Banana", "Orange", "Tomato", "Carrot", "Corn", "Eggs", "Milk", "Cheese", "Honey", "Water"] }],
    [SHOP, /fish (market|hall)|\bfish$|fishmonger/i, { id: "fishmonger", hours: [6, 18], board: ["FRESH CATCH", "off the boat this morning"], bag: true, keeper: "Fishmonger",
      stock: ["Fresh Fish", "Prawns", "Crab", "Fried Fish", "Water", "Soda"] }],
    [SHOP, /\bmeats?\b|butcher/i, { id: "butcher", hours: [7, 18], board: ["SAUSAGES", "made in the back"], bag: true, keeper: "Butcher",
      stock: ["Steak", "Sausages", "Fresh Meat", "Beef Jerky", "Dog Food", "Eggs"] }],
    [SHOP, /grocer|general|(company|county|corner|mill) store|\bstores$|\bmarket$|provisions|convenience/i, { id: "grocer", board: ["FRESH BREAD", "and eggs, and milk"], bag: true, keeper: "Grocer", stock: "store", room: "store" }],
    ["food store", /\bbread\b|baker/i, { id: "bakery", hours: [5, 18], board: ["OUT OF THE OVEN", "bread at seven, pie at noon"], bag: true, keeper: "Baker",
      stock: ["Bread", "Croissant", "Doughnut", "Cherry Pie", "Coffee", "Milk", "Water"] }],

    // ---- food made for you
    [EAT, /fish (&|and) chips/i, { id: "chippy", board: ["FISH AND CHIPS", "salt, vinegar, out you go"], keeper: "Fryer", stock: ["Fried Fish", "Fries", "Soda", "Water"] }],
    [EAT, /steak|chophouse/i, { id: "steakhouse", hours: [11, 0], board: ["SUNDAY ROAST", "with everything"], keeper: "Cook", stock: ["Supper", "Burger", "Fries", "Red Wine", "Beer", "Whiskey", "Water"] }],
    [EAT, /kitchen|common pot|hearth|saffron|clay oven|cardamom|charcoal|plantain|canteen/i, { id: "kitchen", board: ["PLATE OF THE DAY", "ask what it is"], keeper: "Cook", stock: ["Supper", "Corn", "Cherry Pie", "Sandwich", "Tea", "Coffee", "Soda", "Water"] }],
    [EAT, /gelato|ice cream/i, { id: "gelato", hours: [11, 22], board: ["TWO SCOOPS", "pistachio is back"], keeper: "Gelato maker", stock: ["Gelato", "Milkshake", "Coffee", "Soda", "Water"] }],
    [EAT, /caf[eé]|coffee|\btea\b|samovar|bistro/i, { id: "cafe", hours: [6, 20], board: ["GOOD COFFEE", "sit down for it"], keeper: "Barista", stock: ["Coffee", "Tea", "Croissant", "Doughnut", "Cherry Pie", "Sandwich", "Milk", "Water"] }],
    [EAT, /noodle|ramen/i, { id: "noodles", board: ["HOT BOWLS", "ready in four minutes"], keeper: "Cook", stock: ["Noodle Soup", "Prawns", "Beer", "Soda", "Water"] }],
    [EAT, /slice|pizza/i, { id: "pizza", board: ["BY THE SLICE", "eat it on the way"], keeper: "Pizza cook", stock: ["Pizza Slice", "Soda", "Beer", "Water"] }],
    [EAT, /hermanos|taco|cantina|taqueria/i, { id: "tacos", board: ["THREE TACOS", "all day tuesday"], keeper: "Cook", stock: ["Taco", "Burrito", "Corn", "Beer", "Soda", "Water"] }],
    [EAT, /fondue/i, { id: "fondue", board: ["FONDUE FOR TWO", "bring somebody"], keeper: "Cook", stock: ["Fondue", "Cheese", "Bread", "Red Wine", "Coffee", "Water"] }],
    [EAT, /tavern|anchor|\binn\b|saloon/i, { id: "tavern", hours: [11, 1], board: ["PIE AND A PINT", "until it runs out"], keeper: "Landlord", stock: ["Beer", "Red Wine", "Rum", "Fried Fish", "Burger", "Fries", "Water"] }],
    [EAT, /chowder|sea room|galley|old salt|sandbar|smokehouse|kipper|fish grill/i, { id: "seafood", board: ["CHOWDER", "it was swimming yesterday"], keeper: "Cook", stock: ["Chowder", "Fried Fish", "Prawns", "Crab", "Fries", "Beer", "Coffee", "Soda", "Water"] }],
    [EAT, /\bdeli\b/i, { id: "deli", board: ["HOT SANDWICHES", "made while you wait"], keeper: "Deli clerk", stock: ["Sandwich", "Hotdog", "Sausages", "Cheese", "Doughnut", "Chips", "Coffee", "Soda", "Water"] }],
    [EAT, /automat/i, { id: "automat", board: ["ALWAYS OPEN", "coffee for coins"], keeper: "Cashier", stock: ["Sandwich", "Cherry Pie", "Doughnut", "Apple", "Coffee", "Milk", "Soda", "Water"] }],
    [EAT, /drive.?in/i, { id: "drivein", board: ["MILKSHAKES", "drink it in the car"], keeper: "Carhop", stock: ["Burger", "Hotdog", "Fries", "Milkshake", "Soda", "Water"] }],

    // ---- books, pictures, glasses, wires
    ["electronics store", /\bbook/i, { id: "books", board: ["USED BOOKS", "three for the price of two"], keeper: "Bookseller", room: SHELVES,
      stock: ["Paperback", "Hardcover", "Comic Book", "Magazine", "Newspaper", "Road Map", "Postcard"] }],
    ["electronics eyewear", /optic|spectacle|eyewear/i, { id: "optician", board: ["EYE TESTS", "walk in, see better"], keeper: "Optician", stock: "eyewear", room: "eyewear" }],
    ["electronics", /pictures|photo|camera/i, { id: "camera", board: ["FILM DEVELOPED", "ready tomorrow"], keeper: "Photographer", stock: ["Camera", "Film", "Photo Frame", "Batteries", "Binoculars", "Postcard"] }],
    ["electronics", /telegraph|phone|repair/i, { id: "phones", board: ["SCREENS MENDED", "while you wait"], keeper: "Repairer", stock: ["Phone", "Burner Phone", "Phone Charger", "Batteries", "Laptop"] }],

    // ---- tools, and the stores that are called hardware
    ["hardware", /sundr|provisions|convenience|(company|crossroads) store/i, { id: "sundries", board: ["MILK AND BREAD", "and the rest"], keeper: "Grocer", stock: "store", room: "store" }],
    ["hardware", /gift|souvenir/i, { id: "gifts", board: ["POSTCARDS", "five for a dollar"], keeper: "Clerk", room: SHELVES,
      stock: ["Postcard", "Road Map", "Photo Frame", "Snapback", "Tee", "Sunglasses", "Beach Towel", "Candy Bar", "Water", "Cigarettes", "Lighter"] }],
    ["hardware", /paraffin|lantern|lamp|brass|copper/i, { id: "lamps", board: ["LAMPS FILLED", "clean paraffin"], keeper: "Lamp seller",
      stock: ["Lantern", "Flashlight", "Batteries", "Lighter", "Gas Can", "Rope", "Toolbox", "Work Gloves"] }],
    ["hardware", /feed|farm|furrow|fence|grange|stockyard/i, { id: "feed", board: ["CHICKEN FEED", "and hay, by the bale"], keeper: "Feed merchant",
      stock: ["Chicken Feed", "Seed Packet", "Hay", "Oats", "Dog Food", "Dandy Brush", "Carrot", "Rope", "Work Gloves", "Shovel", "Hatchet", "Gas Can", "Work boots, square toe"] }],
    ["hardware", /aero|aviation/i, { id: "aero", keeper: "Parts clerk",
      stock: ["Parachute", "Wingsuit", "Headset", "Aviators", "Toolbox", "Power Drill", "Motor Oil", "Batteries", "Flashlight", "Duct Tape", "First Aid Kit"] }],
    ["hardware", /implement/i, { id: "implements", keeper: "Machinery dealer", stock: ["Shovel", "Pickaxe", "Hatchet", "Toolbox", "Power Drill", "Motor Oil", "Gas Can", "Rope", "Work Gloves"] }],
    ["hardware", /\bparts\b/i, { id: "carparts", keeper: "Parts clerk",
      stock: ["Motor Oil", "Gas Can", "Batteries", "Toolbox", "Power Drill", "Duct Tape", "Flashlight", "Rope", "Work Gloves"] }],
    ["hardware", /chandler|net loft|net & rope|dockers|rigging|marine|tackle|\bbait\b|ship'?s stores|tar & twine/i, { id: "chandlery", board: ["ROPE", "by the fathom"], keeper: "Chandler",
      stock: ["Rope", "Life Jacket", "Compass", "Binoculars", "Lantern", "Flashlight", "Batteries", "Duct Tape", "Knife", "Work Gloves", "Motor Oil", "Gas Can", "First Aid Kit"] }],
    ["hardware", /general store|trading post|mercantile|dry goods|town supply|supplies|traders|bazaar|bicycles/i, { id: "general", board: ["IF WE HAVE NOT GOT IT", "you do not need it"], keeper: "Storekeeper",
      stock: ["Canned Beans", "Bread", "Beef Jerky", "Candy Bar", "Water", "Cigarettes", "Lighter", "Newspaper", "Road Map", "Lantern", "Batteries", "Rope", "Work Gloves", "Hatchet", "Shovel",
        "Duct Tape", "First Aid Kit", "Feed store straw hat", "Red bandana", "Work boots, square toe"] }],
    ["hardware", /\bsaw\b|lumber|timber/i, { id: "lumber", keeper: "Clerk",
      stock: ["Hatchet", "Rope", "Work Gloves", "Ladder", "Toolbox", "Power Drill", "Gas Can", "Motor Oil", "Lantern", "Flashlight", "First Aid Kit"] }],

    // ---- clothes. (what hangs on a clothingstore.js rack is the part of `stock` it has a cut for)
    ["clothing boutique", /carpet|blanket|kanga|weaver|\bcloth\b|shawl/i, { id: "cloth", board: ["CUT BY THE YARD", "carpets inside"], keeper: "Draper", shelved: true,
      stock: ["Carpet", "Wool Blanket", "Printed Cloth", "Beach Towel", "Gingham Sundress", "Blue Sundress", "Red bandana", "Navy bandana"] }],
    ["clothing boutique", /hatter|\bhats?\b/i, { id: "hatter", board: ["HATS STEAMED", "and shaped to you"], keeper: "Hatter", shelved: true,
      stock: ["Feed store straw hat", "Wool felt hat", "Palm leaf hat, open crown", "Fur felt hat, Gus crease", "20X beaver hat, black", "Telescope hat, bone", "100X silverbelly hat", "Fedora", "Snapback", "Beanie"] }],
    ["clothing boutique", /oilskin|salt & thread|foghorn|workwear|overalls|gansey|sou'?wester|sailmaker/i, { id: "workwear", board: ["OILSKINS", "it will rain"], keeper: "Outfitter", shelved: true,
      stock: ["Oilskin duster", "Denim jacket", "Work jeans", "Coveralls", "Hoodie", "Beanie", "Work Gloves", "Work boots, square toe", "Leather belt", "Life Jacket"] }],
    ["clothing boutique", /botas|\bboots?\b/i, { id: "boots", board: ["BOOTS RESOLED", "ready thursday"], keeper: "Bootmaker", shelved: true,
      stock: ["Work boots, square toe", "Ropers", "Stitched boots, blue shaft", "Wingtip boots, red shaft", "Lone Star boots", "Black boots, inlaid roses", "Caiman boots", "Leather belt", "Tooled belt, silver buckle"] }],
    ["clothing boutique", /surf/i, { id: "surf", board: ["BOARDS WAXED", "the swell is up"], keeper: "Clerk", shelved: true,
      stock: ["Snowboard", "Sunscreen", "Board Wax", "Beach Towel", "Tee", "Graphic Tee", "Sunglasses", "Sport Wraps", "Snapback", "Water"] }],
    ["clothing boutique", /army|slop chest|surplus/i, { id: "surplus", board: ["EX-ARMY", "it has seen worse than you"], keeper: "Clerk", shelved: true,
      stock: ["Cargo Pants", "Bomber Jacket", "Coveralls", "Beanie", "Work boots, square toe", "Leather belt", "Work Gloves", "Binoculars", "Compass", "Lantern", "Rope", "Aviators"] }],
    ["clothing boutique", /prairie|clover|dry goods|mercantile|desert outfitters|frontier|ranch|western/i, { id: "western", board: ["DENIM", "made to be worn out"], keeper: "Outfitter", shelved: true,
      stock: ["Work jeans", "Dark bootcut jeans", "Blue snap shirt", "Red plaid snap shirt", "Green plaid snap shirt", "Denim jacket", "Canvas waistcoat", "Feed store straw hat", "Wool felt hat",
        "Leather belt", "Red bandana", "Navy bandana", "Work boots, square toe", "Ropers", "Coveralls"] }],
    ["clothing boutique", /silk|counsel|meridian|continental|tailor|menswear|sunday best/i, { id: "tailor", board: ["MADE TO MEASURE", "two fittings, one suit"], keeper: "Tailor", tailor: true,
      stock: ["White Collared Shirt", "Navy Collared Shirt", "Navy Tie", "Burgundy Tie", "Black Bow Tie", "Navy Blazer", "Charcoal Blazer", "Charcoal Suit", "Navy Pinstripe Suit", "Slate Chalk-Stripe Suit",
        "Ivory Waistcoat Suit", "Plum Velvet Tuxedo", "Ivory Peak Tuxedo", "Evening Tuxedo", "Silk Shirt", "Dress Shoes", "Loafers", "Briefcase"] }],
    ["clothing boutique", /alpine|powder|peak|pass outfitters|timberfrost|glacier|\bski\b/i, { id: "ski", board: ["SKI HIRE", "wax and edges done"], keeper: "Outfitter",
      stock: ["Snowboard", "Ski Goggles", "Aurora Goggles", "Glacier Goggles", "Beanie", "Work Gloves", "Puffer Jacket", "Black Bomber", "Navy Tracksuit", "Red Tracksuit", "Grey Hoodie", "Black Hoodie", "Hoodie", "White Tee"] }],
    ["clothing boutique", /second act|thrift|vintage|outside clothes/i, { id: "thrift", board: ["RAIL SALE", "everything had a life"], keeper: "Clerk",
      stock: ["Indigo Chore Coat", "Denim Jacket", "Varsity Jacket", "Cream Varsity Jacket", "Gingham Sundress", "Blue Sundress", "Black Dress", "Graphic Tee", "Grey Hoodie", "Tan Blazer", "Brown Glen-Check Suit",
        "Fedora", "Ripped Jeans", "Retro Frames"] }],

    // (an outfitter that is none of those sells the outdoors)
    ["clothing boutique store hardware electronics", /outfitter|outdoor|camping|expedition|mountaineer|trailhead/i, { id: "outdoors", board: ["PACKS AND TENTS", "the weather is your problem"], keeper: "Outfitter", shelved: true,
      stock: ["Snowboard", "Puffer Jacket", "Oilskin duster", "Work boots, square toe", "Backpack", "Duffel Bag", "Tent", "Sleeping Bag", "Camp Stove", "Lantern", "Flashlight", "Compass", "Binoculars", "Rope", "Wool Blanket", "Beanie", "Work Gloves", "Hatchet", "Knife", "Beef Jerky"] }],

    ["store", /\bdiv(e|ing)\b/i, { id: "dive", keeper: "Dive master", stock: ["Life Jacket", "Compass", "Flashlight", "Batteries", "Rope", "Sunscreen", "Water", "First Aid Kit"] }],

    // ---- who brings you a bottle on ice with a sparkler in it (a saloon does not)
    ["bar", /club|lounge|cocktail|boardroom|bull & bear|velvet|vault|after/i, { id: "club", keeper: "Bartender", stock: "bar", bottles: true }],

    // ---- money
    ["pawn", /bail/i, { id: "bail", hours: null, board: ["BAIL BONDS", "ten per cent, day or night"], keeper: "Bail bondsman", stock: [] }],
    ["pawn", /liquor/i, { id: "liquorloans", board: ["LOANS", "and a drink on the way out"], keeper: "Pawnbroker", stock: ["Beer", "Six-Pack", "Whiskey", "Vodka", "Rum", "Cigarettes", "Electric Guitar", "Camera", "Game Console", "Boombox", "Phone", "Knife"] }],

    ["pawn", /chandler|sextant|ship'?s pawn|compass|slop chest|wrecker|seamen/i, { id: "seapawn", board: ["WE BUY", "compasses, clocks, tools"], keeper: "Pawnbroker",
      stock: ["Compass", "Binoculars", "Lantern", "Life Jacket", "Rope", "Knife", "Acoustic Guitar", "Camera", "Phone", "Toolbox", "Power Drill"] }],

    // ---- guns, and what is sold beside them
    ["guns", /blast|powder house|dynamite/i, { id: "blasting", board: ["DANGER", "no smoking past this door"], keeper: "Powderman", shelved: true, stock: ["C4 Charge", "Pickaxe", "Shovel", "Rope", "Lantern", "Flashlight", "Batteries", "Work Gloves", "Toolbox", "First Aid Kit"] }],
    ["guns", /sporting|buck|harpoon|hunt|tackle|rods|wildfowl|ranger|warden|marsh|varmint|rifle co/i, { id: "hunting", board: ["LICENCES", "rods, rifles, bait"], keeper: "Gunsmith",
      stock: ["Rifle", "Shotgun", "Ranger", "Sniper", "Revolver", "Ammo Box", "Knife", "Hatchet", "Binoculars", "Compass", "Flashlight", "Rope"] }],

    ["hospital", /apothecary|dispensary/i, { id: "chemist", board: ["REMEDIES", "ask at the counter"], keeper: "Pharmacist", stock: "pharmacy" }],
    ["gym", /\bspa\b/i, { id: "spa", board: ["HOT TOWELS", "come in cold"], keeper: "Attendant", stock: ["Beach Towel", "Shampoo", "Perfume", "Sunscreen", "Water"] }],
  ];

  const BY_KIND = {};
  for (const r of ROWS) for (const k of r[0].split(" ")) (BY_KIND[k] || (BY_KIND[k] = [])).push(r);

  const signOf = (lot) => { const b = lot.building; return String((b && (b.name || (b.shop && b.shop.name))) || lot.name || ""); };
  const memo = new Map(), OPEN = { store: ["hardware", "clothing", "electronics"], hardware: ["clothing", "electronics"] };
  function tradeOf(kind, sign) {
    let of = memo.get(kind); if (!of) memo.set(kind, of = new Map());
    let t = of.get(sign);
    if (t === undefined) {
      const read = function (L) { for (const r of L || []) if (r[1].test(sign)) return r[2]; return null; };
      t = read(BY_KIND[kind]);
      // (a plain "store" or "hardware" shell is whatever its sign says, in any trade that stands its goods on shelves)
      if (!t && OPEN[kind]) for (const k of OPEN[kind]) if ((t = read(BY_KIND[k]))) break;
      of.set(sign, t);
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
  // a trade another file brings (city/venues.js); its lots carry the id in building.trade
  CBZ.shopTradeAdd = function (t) { byId[t.id] = t; };
  CBZ.shopTradeById = function (id) { return byId[id] || null; };
  // the same answer for a sign with no building yet (a town being planned)
  CBZ.shopTradeOf = function (kind, sign) { return BY_KIND[kind] ? tradeOf(kind, String(sign || "")) : null; };
  CBZ.shopTrades = ROWS;

  // ---- WHO STANDS BEHIND IT: his trade's word, and it is his job as well (what he wears goes by it, city/outfits.js)
  const KEEPER = {
    bank: "Teller", pawn: "Pawnbroker", guns: "Gunsmith", jewelry: "Jeweler", bar: "Bartender", barber: "Barber", hospital: "Nurse", food: "Cook", gas: "Clerk", drugs: "Dealer",
    store: "Grocer", hardware: "Clerk", electronics: "Clerk", eyewear: "Optician", shoes: "Clerk", pharmacy: "Pharmacist", clothing: "Clerk", carlot: "Car dealer", chop: "Mechanic", gym: "Trainer",
    casino: "Cashier", realtor: "Realtor", lodging: "Desk clerk", motel: "Desk clerk", raceway: "Race marshal", arena: "Promoter", paintball: "Referee", transit: "Dispatcher",
    cityhall: "Clerk", cityannex: "Clerk", dmv: "Clerk", federal: "Clerk", courthouse: "Court clerk", library: "Librarian", postoffice: "Postal clerk", fire: "Firefighter", airfield: "Dispatcher", racepark: "Bookie",
  };
  CBZ.shopKeeper = function (lot) {
    const o = CBZ.cityLawOffice(lot), t = o ? null : CBZ.shopTrade(lot);
    if (o) return o.rank === "Deputy" ? "Sheriff's deputy" : "Police officer";
    return (t && t.keeper) || (lot.kind === "security" ? "Private security" : KEEPER[lot.kind]) || "Clerk";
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

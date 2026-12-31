/* ============================================================
   city/itemicons.js — WHAT A THING IN YOUR BAG *IS*.

   OWNER (2026-07-28, verbatim): "I killed a wild boar, and it put these
   things in my inventory that just have, like, the generic icon... There's
   all these things in the inventory with these super unclear icons that you
   can't even hold. It's, like, just some very undone things."

   He was righter than he knew. The city inventory, the HUD hotbar, the
   character panel and the escape-mode stash each carried their OWN icon
   table — four of them — and at some point every emoji in this repo was
   stripped, so all four tables are now literally maps of EMPTY STRINGS:

       Pistol: "", Burger: "", "Gold Bar": "", Wood: "", ...

   `ICON[name] || TAG_ICON[tag] || "▪"` therefore resolves to "▪" for EVERY
   item in the game, and hud.js's chip resolves to "▣" for every item in the
   game. Nothing was "missing an icon for wild meat" — nothing had an icon
   at all. That is the bug, and it cannot be fixed by adding rows to a table
   that four files disagree about.

   THIS FILE IS THE ONE ANSWER. An item's face is DRAWN, from its KIND:

     CBZ.itemIcon(name, row)            -> a data: URI (cached forever)
     CBZ.itemIconHtml(name, row, cls)   -> "<img class='itemIcn ...'>"
     CBZ.itemIconGun(engineId)          -> the same face for a weapon-slot chip
     CBZ.itemKind(name, row)            -> the pictogram kind string
     CBZ.itemRow(name, row)             -> the catalog row (the one lookup)
     CBZ.itemTone(name, row)            -> [base, accent, deep] — the one tint
     CBZ.itemVerb(name, row)            -> { id, label, hint } — what you DO
     CBZ.itemTip(name, row, count)      -> the slot tooltip (worth + verb)
     CBZ.cityUseItem(name)              -> run that verb (existing primitives)
     CBZ.itemIconAudit() / itemVerbAudit()

   ============================================================
   THE ART — SECOND PASS (2026-07-28). OWNER, seeing the first one live:
   "Look how guns are a tiny actual gun in the icon but all other things in the
   icon are retarded. Fix the others — make them the exact same thing. We have
   so many assets built that can be shrunk for an icon, and if it isn't an asset
   that can be shrunk, why is it a thing that can be an icon? Make the asset
   then."

   He is right and the diagnosis is exact. A gun icon was never a drawing: the
   `row.gun` branch below has always handed off to `weapon_thumbnails.js`, which
   photographs `CBZ.buildActorWeapon(id)` — the SAME model an NPC holds — with
   one offscreen renderer and caches the PNG. Every other item got a 12x12
   hand-drawn sprite. Two art forms in one grid, and the doodle loses on sight.

   SO THE ICONS *ARE* THE ASSETS NOW. `city/itemassets.js` is the registry
   ("what does this item look like"); this file is the CAMERA. One lazily-made
   offscreen WebGL context, one orthographic camera at a fixed 3/4 hero angle,
   one light rig — and the light rig is *literally weapon_thumbnails.js's*,
   copied value for value, because that is the rig the owner has already
   approved. Every item in the bag is now photographed under the lamps that
   made the gun read.

   THE FRAMING IS ARITHMETIC, NOT TASTE, and that is what makes the bag read as
   ONE system rather than fifty stickers: the asset's 8 bounding-box corners are
   projected onto the camera's own right/up axes, and the ortho half-extent is
   `max(|x|, |y|) * 1.10` on BOTH axes. Same angle, same lamps, same 10% of air
   around the widest dimension, for a pistol and for a boar hide. A long object
   is not a special case either — under this camera a Z-aligned model lays
   itself across the frame's DIAGONAL, which is 1.41x the room a horizontal one
   would get, so a rifle survives a 30 px cell. (That is why itemassets.js's
   authoring convention is "long axis along Z"; buildActorWeapon was obeying it
   before it was written down.)

   Two details that are bugs if you get them wrong. (a) A material may be a
   MeshStandardMaterial PBR twin whose envMap is the LIVE SKY — an icon baked
   at midnight would then be cached darker than the same icon baked at noon, so
   the bake swaps to the Lambert twin for the shot and swaps back. (b) The
   context is created ONCE and reused forever; browsers cap WebGL contexts and
   a renderer per slot is how you lose the game's own canvas.

   THE SPRITES STAY, AS THE DEGRADE. If context creation fails (a headless gate,
   a browser out of contexts, a blacklisted GPU) every icon falls back to the
   12x12 pixel sprite below — the EXACT technique city/hud.js uses for its
   hearts/shanks/armour plates. No fetches, no atlas; a sprite costs one string
   and is cached per (kind x palette), so 40 species share ~36 drawings.
   `CBZ.CONFIG.ITEM_ICONS_RENDERED = false` is the one-line revert to it.

   WHY KIND AND NOT NAME. Half the catalog is registered at RUNTIME — every
   pelt and every meat in wildlife.js, the fishing catch, roleverbs' produce,
   C4, the chest, ordnance. A name table can never cover those; it is the
   very hole the owner fell into. So the classifier reads the ROW's own facts
   first (`meat` / `pelt` / `gun` / `melee` / `medkit` / `armor` / `throwable`
   / `slot` / `rounds`), then the name, then the TAG — and every tag resolves,
   which is what makes `itemIconAudit().generic` structurally 0 rather than
   aspirationally 0. A species added to the bestiary tomorrow is drawn for
   free, IN ITS OWN COLOUR: the tint comes off the species' declared `color`,
   so a Polar Bear Pelt is white and a Boar Hide is dark brown with no table.

   GLYPH CRAFT (the map's rules, applied at slot size — see CLAUDE.md's
   "THE MAP SPEAKS IN ICONS"): silhouette over detail; ONE idea per glyph;
   never colour alone (a fillet is a slab with cut lines, not "pink meat");
   consistent optical weight; optically centred in the 12x12 box.

   Flag: CBZ.CONFIG.ITEM_ICONS_V2 (default true). Off = every consumer keeps
   its old glyph expression byte-identically (which is the "▪" world).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const C = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (C.ITEM_ICONS_V2 == null) C.ITEM_ICONS_V2 = true;
  // ITEM_ICONS_RENDERED — icons are photographs of the real 3D asset. False is
  // a one-line revert to the 12x12 sprite sheet below, byte-identically.
  if (C.ITEM_ICONS_RENDERED == null) C.ITEM_ICONS_RENDERED = true;
  function on() { return C.ITEM_ICONS_V2 !== false; }
  /* THE PHONE'S PHOTOGRAPHS. A phone never opens the icon studio (below), and
     it used to fall back to the 12x12 sprite sheet: the bag became doodles
     again (owner, 2026-12-20, on the iPhone). The studio's photographs are
     baked once on a desktop (tools/bake-item-icons.mjs) into
     assets/icons/items/, one small image per render key, and a phone shows
     those. A key the bake never saw still draws its sprite. */
  let ROOT = "";
  try {
    const cs = document.currentScript && document.currentScript.src;
    ROOT = cs ? cs.replace(/src\/city\/itemicons\.js(?:[?#].*)?$/, "") : "";
    if (ROOT === cs) ROOT = "";
  } catch (e) { ROOT = ""; }
  // (joined, not one literal: tools/build-ios.mjs copies every assets folder a quoted path names)
  const BAKE_DIR = ["assets", "icons", "items", ""].join("/");
  function bakeUrl(n) { try { return new URL(BAKE_DIR + n, ROOT || document.baseURI).href; } catch (e) { return BAKE_DIR + n; } }
  let BAKED = null;                 // render key -> file, once the manifest lands
  function bakedOn() { return CBZ.deviceClass === "phone" && C.ITEM_ICONS_BAKED !== false; }
  function baked(k) { const f = BAKED && BAKED[k]; return f ? bakeUrl(f) : ""; }
  // A second GL context and its first readback can occupy a whole second
  // during combat. Reuse the shipped studio photos in rooms. Missing keys
  // still go through the normal desktop queue.
  let requested = false, pendingIndex = null;
  function roomPhotos() {
    return CBZ.deviceClass !== "phone" && C.ITEM_ICONS_BAKED !== false &&
      C.ITEM_ICONS_RENDERED === true && CBZ.net && (CBZ.net.joining || CBZ.net.active);
  }
  function loadPhotos() {
    if (requested || typeof fetch !== "function") return;
    requested = true;
    pendingIndex = fetch(bakeUrl("index.json?v=mines1226")).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
      if (!m || !m.icons) return;
      BAKED = m.icons;
      if (typeof htmlCache === "object") for (const h in htmlCache) delete htmlCache[h];
      CBZ.itemIconVersion = (CBZ.itemIconVersion | 0) + 1;   // the hotbar and the bag repaint on it
    }).catch(function () {}).then(function () { pendingIndex = null; });
  }
  function roomPhoto(k) {
    if (!roomPhotos()) return "";
    loadPhotos();
    return baked(k);
  }
  if (bakedOn()) loadPhotos();
  function rendersOn() {
    // On phones skip spinning up a second WebGLRenderer (~25-35 MB iOS Metal/ANGLE
    // context + renderbuffer overhead) and use the built-in crisp 2D sprite sheet.
    if (CBZ.deviceClass === "phone" && C.ITEM_ICONS_RENDERED !== "force") return false;
    return C.ITEM_ICONS_RENDERED !== false && !!CBZ.itemAsset;
  }

  // ============================================================
  //  1. THE SPRITE SHEET — 12x12, one string per row.
  //  legend:  .  nothing      O  outline      A  fill      B  shade
  //           C  highlight    D  accent       E  accent-light   F  detail
  //  Rows are padded/clipped to 12 on bake, so a miscounted row degrades
  //  into a slightly-off drawing instead of a broken sprite.
  // ============================================================
  const W = 12;
  const ART = {
    // ---- the hunt pays ----------------------------------------------------
    // a bone-in cut: the knuckle is what says MEAT and not "a red blob".
    meat: [
      "....OOO.....",
      "...OEEEO....",
      "...OEEEO....",
      "....OEO.....",
      "..OOOEOOO...",
      ".OCCAAAAAO..",
      "OCCAAADAAABO",
      "OCAAAADAAABO",
      "OAAAAAAAABBO",
      ".OAAAAAABBO.",
      "..OOAAABOO..",
      "....OOOO....",
    ],
    // a boneless slab — the cut striations are the whole idea
    fillet: [
      "............",
      "...OOOOOO...",
      "..OACACACAO.",
      ".OACACACAABO",
      "OACACACAAABO",
      "OACACACAAABO",
      "OAACACAAAABO",
      "OAAACAAAABBO",
      ".OAAAAAABBO.",
      "..OOAAABBO..",
      "....OOOOO...",
      "............",
    ],
    // whole fish, nose right, forked tail left, pale belly band
    fish: [
      "............",
      "......OOO...",
      "O....OAAAOO.",
      "OO..OAAAAAAO",
      "OBOOAAAAAFAO",
      "OBBAAAAAAAAO",
      "OBBAACCCCCAO",
      "OBOOACCCCAO.",
      "OO..OBBBBOO.",
      "......OOO...",
      "............",
      "............",
    ],
    // the classic stretched hide — four lobes and a pale belly
    pelt: [
      "..O......O..",
      ".OAO....OAO.",
      ".OAAO..OAAO.",
      "..OAAOOAAO..",
      "..OAACCAAO..",
      ".OAACCCCAAO.",
      ".OAACCCCAAO.",
      "..OAACCAAO..",
      "..OAAOOAAO..",
      ".OAAO..OAAO.",
      ".OAO....OAO.",
      "..O......O..",
    ],
    feather: [
      ".........OO.",
      "........OCAO",
      ".......OCAAO",
      "......OCACAO",
      ".....OCACAO.",
      "....OCACAO..",
      "...OCACAO...",
      "..OCACAO....",
      ".OCAOAO.....",
      "OCAO.OO.....",
      "OOO.........",
      "............",
    ],
    fin: [
      "......OO....",
      ".....OCAO...",
      ".....OCAAO..",
      "....OCAAAO..",
      "....OCAAABO.",
      "...OCAAAABO.",
      "...OCAAAABO.",
      "..OCAAAAABO.",
      "..OCAAAAABBO",
      ".OCAAAAAABBO",
      "OOOOOOOOOOOO",
      "............",
    ],
    tooth: [
      "..OOOOOOOO..",
      ".OCCCCCCCCO.",
      "OCCCCCCCCCBO",
      "OCCCCCCCCBBO",
      ".OCCCCCCCBO.",
      ".OCCCCCCCBO.",
      "..OCCCCCBO..",
      "..OCCCCCBO..",
      "...OCCCBO...",
      "....OCBO....",
      ".....OO.....",
      "............",
    ],
    bone: [
      "............",
      "..OO....OO..",
      ".OCAO..OCAO.",
      ".OAAOOOOAAO.",
      "..OAAAAAAO..",
      "..OAAAAAAO..",
      ".OAAOOOOAAO.",
      ".OCAO..OCAO.",
      "..OO....OO..",
      "............",
      "............",
      "............",
    ],
    // ---- food you buy -----------------------------------------------------
    meal: [
      "............",
      "..OOOOOOOO..",
      ".OCCAAAAAAO.",
      "OCAAAAAAAABO",
      "OOOOOOOOOOOO",
      "ODDDDDDDDDDO",
      "OEEEEEEEEEEO",
      "OOOOOOOOOOOO",
      "OAAAAAAAAABO",
      ".OAAAAAAABO.",
      "..OOOOOOOO..",
      "............",
    ],
    pizza: [
      ".....OO.....",
      "....OAAO....",
      "....OAAO....",
      "...OAADAO...",
      "...OAAAAO...",
      "..OADAAADO..",
      "..OAAAAAAO..",
      ".OAAADAAAAO.",
      ".OAAAAAAAAO.",
      "OEEEEEEEEEEO",
      "OOOOOOOOOOOO",
      "............",
    ],
    fries: [
      "..O...O...O.",
      ".OEO.OEO.OEO",
      ".OEO.OEO.OEO",
      ".OEOOOEOOOEO",
      ".OEEEEEEEEEO",
      "OOOOOOOOOOOO",
      "OCAAAAAAAABO",
      ".OAAAAAAAABO",
      ".OAAAAAAAABO",
      "..OAAAAAABO.",
      "..OOOOOOOO..",
      "............",
    ],
    drink: [
      "........O...",
      ".......OEO..",
      "..OOOOOEOO..",
      ".OEEEEEEEEO.",
      ".OOOOOOOOOO.",
      ".OCAAAAAABO.",
      ".OCAAAAAABO.",
      "..OCAAAAABO.",
      "..OCAAAAABO.",
      "...OAAAABO..",
      "...OOOOOOO..",
      "............",
    ],
    bread: [
      "............",
      "...OOOOOO...",
      "..OCCCAAAO..",
      ".OCCAAAAAAO.",
      "OCAAAAAAAABO",
      "OCAADAADAABO",
      "OAAADAADAABO",
      "OAAAAAAAAABO",
      "OAAAAAAAABBO",
      ".OAAAAAABBO.",
      "..OOOOOOOO..",
      "............",
    ],
    can: [
      "............",
      "..OOOOOOOO..",
      ".OEEEEEEEEO.",
      ".OOOOOOOOOO.",
      "OCAAAAAAAABO",
      "OCADDDDDDABO",
      "OCADDDDDDABO",
      "OCADDDDDDABO",
      "OCAAAAAAAABO",
      ".OOOOOOOOOO.",
      "..OOOOOOOO..",
      "............",
    ],
    produce: [
      ".....OO.....",
      "...OODDO....",
      "..OODDDOO...",
      ".OAACAAAAO..",
      "OACCAAAAAABO",
      "OACCAAAAAABO",
      "OAACAAAAAABO",
      "OAAAAAAAABBO",
      ".OAAAAAABBO.",
      "..OAAAABBO..",
      "...OOOOOO...",
      "............",
    ],
    // ---- product ----------------------------------------------------------
    drug: [
      "...OOOOOO...",
      "..OEEEEEEO..",
      "..OOOOOOOO..",
      ".OAAAAAAAAO.",
      ".OACCAAAAAO.",
      ".OACCAAAAAO.",
      ".OAAADDDAAO.",
      ".OAADDDDDAO.",
      ".OADDDDDDAO.",
      ".ODDDDDDDDO.",
      "..OOOOOOOO..",
      "............",
    ],
    pill: [
      "............",
      ".......OOOO.",
      "......ODDDDO",
      ".....ODDDDDO",
      "....ODDDDDO.",
      "...OCCDDOO..",
      "..OCCAAOO...",
      ".OCAAAAO....",
      ".OAAAAO.....",
      ".OAAAO......",
      "..OOO.......",
      "............",
    ],
    // ---- arms -------------------------------------------------------------
    gun: [
      "............",
      "............",
      ".OOOOOOOO...",
      "OCAAAAAAAO..",
      "OAAAAAAAAAO.",
      "OOOOAAOOOOO.",
      "..OAAAO.....",
      "..OBAAO.....",
      "..OBAAO.....",
      "..OBAAO.....",
      "..OOOOO.....",
      "............",
    ],
    melee: [
      ".........OO.",
      "........OCAO",
      ".......OCAAO",
      "......OCAAO.",
      ".....OCAAO..",
      "....OCAAO...",
      "...OCAAO....",
      "..OOAAO.....",
      ".ODDDO......",
      "ODDDO.......",
      "OOOO........",
      "............",
    ],
    ammo: [
      "..O.O.O.....",
      ".ODODODO....",
      ".ODODODO....",
      ".OOOOOOO....",
      "OOOOOOOOOOO.",
      "OAAAAAAAAABO",
      "OACCAAAAAABO",
      "OAAAAAAAAABO",
      "OAAAAAAAAABO",
      "OABBBBBBBBBO",
      "OOOOOOOOOOOO",
      "............",
    ],
    grenade: [
      "....OOO.....",
      "...ODDDO....",
      "..OODDDOO...",
      ".OOOOOOOOO..",
      ".OACAAAAABO.",
      "OACAAAAAAABO",
      "OAAAAAAAAABO",
      "OAAAAAAAAABO",
      "OABAAAAAABBO",
      ".OABBBBBBBO.",
      "..OOOOOOOO..",
      "............",
    ],
    mine: [
      "............",
      "............",
      "...OOOOOO...",
      ".OOBBCCAABO.",
      "OABBBAABBBAO",
      "OBBAACCAABBO",
      "OABBBAABBBAO",
      "OCCBBCBBCCCO",
      ".OCBBBBBBCO.",
      "..OOOOOOOO..",
      "............",
      "............",
    ],
    bomb: [
      "..........OO",
      ".........OCO",
      "....OOOO.OO.",
      "..OOCCCCOO..",
      ".OCCAAAAAO..",
      "OCCAAAAAAAO.",
      "OCAAAAAAAAO.",
      "OAAAAAAAAAO.",
      "OAAAAAAAABO.",
      ".OAAAAAABO..",
      "..OOOOOOO...",
      "............",
    ],
    // ---- kit --------------------------------------------------------------
    bandage: [
      "............",
      "............",
      "...OOOOOO...",
      "..OCAAAAAO..",
      ".OCAAOOAAAO.",
      ".OCAO..OABO.",
      ".OCAO..OABO.",
      ".OCAAOOAABOO",
      "..OAAAABBOAO",
      "...OOOOOOAAO",
      "..........OO",
      "............",
    ],
    medkit: [
      "............",
      "....OOOO....",
      "...OO..OO...",
      ".OOOOOOOOOO.",
      "OCAAAAAAAABO",
      "OCAADDDAAABO",
      "OCADDDDDAABO",
      "OCAADDDAAABO",
      "OCAAAAAAAABO",
      "OABBBBBBBBBO",
      ".OOOOOOOOOO.",
      "............",
    ],
    armor: [
      "..OO....OO..",
      ".OCAOOOOAAO.",
      "OCAAAAAAAABO",
      "OCAAAAAAAABO",
      "OCAADDDDAABO",
      "OCAADDDDAABO",
      "OCAADDDDAABO",
      "OCAAAAAAAABO",
      ".OAAAAAAABO.",
      ".OAAAAAAABO.",
      "..OOOOOOOO..",
      "............",
    ],
    tool: [
      ".......OOO..",
      "......OCAAO.",
      "......OAOAO.",
      "......OAOAO.",
      ".....OCAAAO.",
      "....OCAAAO..",
      "...OCAAO....",
      "..OCAAO.....",
      ".OCAAO......",
      "OCAAO.......",
      "OOAO........",
      ".OO.........",
    ],
    wingsuit: [
      ".....CC.....",
      ".....CC.....",
      "BAAAAAAAAAAB",
      ".BAOAAAAOAB.",
      ".BAOAAAAOAB.",
      "..BAOAAOAB..",
      "...BOAAOB...",
      "....AAAA....",
      "...BAOOAB...",
      "...BAOOAB...",
      "..BAAOOAAB..",
      "..BBBBBBBB..",
    ],
    chute: [
      "...BAABAA...",
      ".AABAABAABA.",
      "BAABAABAABAA",
      "OOOOOOOOOOOO",
      "C..C....C..C",
      ".C..C..C..C.",
      "..C.C..C.C..",
      "...CC..CC...",
      "....C..C....",
      "....OAAO....",
      "....OAAO....",
      "....OOOO....",
    ],
    board: [
      "........OOO.",
      ".......OBBBO",
      "......OABBBO",
      ".....OACABBO",
      "....OAACAAO.",
      "...OAACAAO..",
      "..OAACAAO...",
      ".OAACAAO....",
      "OBBCAAO.....",
      "OBBBAO......",
      "OBBBO.......",
      ".OOO........",
    ],
    // a riot shield: the sheet, its light, its dark rim, the slot he looks through
    shield: [
      "..OOOOOOOO..",
      ".OBABBBBBBO.",
      ".OBABBBBBBO.",
      ".OBCCCCCCBO.",
      ".OBCCCCCCBO.",
      ".OBABBBBBBO.",
      ".OBABBBBBBO.",
      ".OBABBBBBBO.",
      ".OBABBBBBBO.",
      ".OBABBBBBBO.",
      ".OBABBBBBBO.",
      "..OOOOOOOO..",
    ],
    quad: [
      "OOOO....OOOO",
      "CBBC....CBBC",
      "OOOO....OOOO",
      "..OBO..OBO..",
      "...OAAAAO...",
      "...OACCAO...",
      "...OACCAO...",
      "...OAAAAO...",
      "..OBO..OBO..",
      "OOOO.CC.OOOO",
      "CBBC.OO.CBBC",
      "OOOO....OOOO",
    ],
    shovel: [
      ".........OO.",
      "........OBBO",
      ".......OBBBO",
      "......OB.BO.",
      ".....OB.OO..",
      "....OBO.....",
      ".OOOBO......",
      "OCCABO......",
      "OCAAAO......",
      "OCAAAO......",
      "OAAAO.......",
      ".OOO........",
    ],
    ladder: [
      ".OO......OO.",
      ".CAOOOOOOCA.",
      ".CABBBBBBCA.",
      ".CAOOOOOOCA.",
      ".CABBBBBBCA.",
      ".CAOOOOOOCA.",
      ".CABBBBBBCA.",
      ".CAOOOOOOCA.",
      ".CABBBBBBCA.",
      ".CAOOOOOOCA.",
      ".CA......CA.",
      ".OO......OO.",
    ],
    crowbar: [
      "........OOO.",
      ".......OCAAO",
      ".......OAAO.",
      "......OCAO..",
      ".....OCAO...",
      "....OCAO....",
      "...OCAO.....",
      "..OCAO......",
      ".OCAO.......",
      "OCAOO.......",
      "OAAAO.......",
      ".OOO........",
    ],
    pick: [
      "..........OO",
      ".........OCO",
      "..OOOOOOOCO.",
      ".OCAAAAAACO.",
      "OCAAOOOOOOO.",
      "OCAAO.......",
      "OOAAO.......",
      ".OOOO.......",
      "............",
      "............",
      "............",
      "............",
    ],
    key: [
      "............",
      "..OOOO......",
      ".OCAAAO.....",
      "OCAOOAO.....",
      "OCAO.OAOOOOO",
      "OCAO.OAAAAAO",
      "OCAOOAOOAOAO",
      ".OCAAAO.O.O.",
      "..OOOO......",
      "............",
      "............",
      "............",
    ],
    keycard: [
      "............",
      "............",
      ".OOOOOOOOOO.",
      ".ODDDDDDDDO.",
      ".OAAAAAAAAO.",
      ".OBBBAAAAAO.",
      ".OBEBAOOOAO.",
      ".OBBBAAAAAO.",
      ".OAAAAAOOAO.",
      ".OAAAAAAAAO.",
      "..OOOOOOOO..",
      "............",
    ],
    chest: [
      "............",
      ".OOOOOOOOOO.",
      "OCAAAAAAAABO",
      "OCAAAAAAAABO",
      "OOOOODDOOOOO",
      "OCAAAODOAABO",
      "OCAAAOOOAABO",
      "OCAAAAAAAABO",
      "OCAAAAAAAABO",
      "OABBBBBBBBBO",
      ".OOOOOOOOOO.",
      "............",
    ],
    // ---- materials --------------------------------------------------------
    wood: [
      "............",
      "..OOOOOOOO..",
      ".OEEEOAAAAO.",
      "OEDDDEOAAAO.",
      "OEDFDEOAAAO.",
      "OEDDDEOAAAO.",
      "OEEEEEOAAAO.",
      ".OEEEOAAAAO.",
      "..OOOOOOOO..",
      "............",
      "............",
      "............",
    ],
    stone: [
      "............",
      "....OOOO....",
      "..OOCCCAOO..",
      ".OCCCAAAABO.",
      "OCCAAAAAAABO",
      "OCAAAAAAAABO",
      "OAAAAAAAABBO",
      "OAAAAAAABBBO",
      ".OAAAABBBBO.",
      "..OOBBBBOO..",
      "....OOOO....",
      "............",
    ],
    scrap: [
      "............",
      "..OOOO......",
      ".OCAAAOO....",
      "OCAAAAAAOO..",
      "OAAAABAAAAO.",
      ".OOAAAABAAO.",
      "...OOAAAAAO.",
      "..OOOOAAAOO.",
      ".OCAAAOOOO..",
      "OCAAAAAO....",
      ".OOOOOO.....",
      "............",
    ],
    // ---- money & shine ----------------------------------------------------
    cash: [
      "............",
      ".OOOOOOOOOO.",
      "OCAAADDDAAAO",
      "OAAADDDDDAAO",
      "OAAAADDDAAAO",
      "OOOOOOOOOOOO",
      "OEEEEEEEEEEO",
      "OOOOOOOOOOOO",
      "OAAAAAAAAABO",
      "OAAAAAAAAABO",
      ".OOOOOOOOOO.",
      "............",
    ],
    briefcase: [
      "............",
      "....OOOO....",
      "...OO..OO...",
      ".OOOOOOOOOO.",
      "OCAAAAAAAABO",
      "OCAAAAAAAABO",
      "OOOOOEEOOOOO",
      "OCAAAAAAAABO",
      "OCAAAAAAAABO",
      "OABBBBBBBBBO",
      ".OOOOOOOOOO.",
      "............",
    ],
    gold: [
      "............",
      "............",
      "...OOOOOO...",
      "..OCCCCCCO..",
      ".OOOOOOOOOO.",
      "OCCAAAAAAABO",
      "OCAAAAAAAABO",
      "OAAAAAAAABBO",
      "OAAAAAAABBBO",
      "OOOOOOOOOOOO",
      "............",
      "............",
    ],
    gem: [
      "............",
      "..OOOOOOOO..",
      ".OCCCEEECCO.",
      "OCCEEEEEECCO",
      "OOOOOOOOOOOO",
      ".OCAAEEAACO.",
      "..OCAAEACO..",
      "...OCAEACO..",
      "....OCEACO..",
      ".....OCAO...",
      "......OO....",
      "............",
    ],
    pouch: [
      "............",
      "...OOOOOO...",
      "..OEEEEEEO..",
      "..OOEEEEOO..",
      ".OCAAAAAAAO.",
      "OCAAAAAAAABO",
      "OCAAAAAAAABO",
      "OAAAAAAAAABO",
      "OAAAAAAAABBO",
      ".OAAAAAABBO.",
      "..OOOOOOOO..",
      "............",
    ],
    phone: [
      "..OOOOOOOO..",
      ".OCAAAAAAAO.",
      ".OAOOOOOOAO.",
      ".OAOEEEEOAO.",
      ".OAOEEEEOAO.",
      ".OAOEEEEOAO.",
      ".OAOEEEEOAO.",
      ".OAOEEEEOAO.",
      ".OAOOOOOOAO.",
      ".OABBBBBBAO.",
      "..OOOOOOOO..",
      "............",
    ],
    laptop: [
      "............",
      "..OOOOOOOO..",
      ".OEEEEEEEEO.",
      ".OEEEEEEEEO.",
      ".OEEEEEEEEO.",
      ".OEEEEEEEEO.",
      ".OOOOOOOOOO.",
      "OCAAAAAAAABO",
      "OAAAAAAAAABO",
      "OOOOOOOOOOOO",
      "............",
      "............",
    ],
    wallet: [
      "............",
      "..OOOOOOOO..",
      ".OCAAAAAAAO.",
      "OCAAAAAAAABO",
      "OAAOOOOOOABO",
      "OAAODDDDOABO",
      "OAAOOOOOOABO",
      "OAAAAAAAAABO",
      "OAAAAAAOOABO",
      ".OAAAAAOOAO.",
      "..OOOOOOOO..",
      "............",
    ],
    // ---- what you wear ----------------------------------------------------
    hat: [
      "............",
      "...OOOOOO...",
      "..OCCAAAAO..",
      ".OCAAAAAAAO.",
      "OCAAAAAAAABO",
      "OAAAAAAAAABO",
      "OOOOOOOOOOOO",
      "OEEEEEEEEEEO",
      ".OOOOOOOOOO.",
      "............",
      "............",
      "............",
    ],
    top: [
      "..OOO..OOO..",
      ".OCAOOOOAAO.",
      "OCAAAAAAAABO",
      "OCAAAAAAAABO",
      "OOOAAAAAAOOO",
      "..OAAAAAAO..",
      "..OAAAAAAO..",
      "..OAAAAAAO..",
      "..OAAAAAAO..",
      "..OABBBBAO..",
      "..OOOOOOOO..",
      "............",
    ],
    outer: [
      "..OOOOOOOO..",
      ".OCAOOOOAAO.",
      "OCAAAOOAAABO",
      "OCAAAODAAABO",
      "OCAAAODAAABO",
      "OCAAAODAAABO",
      "OCAAAODAAABO",
      "OCAAAODAAABO",
      "OAAAAODAAABO",
      "OABBBODBBBBO",
      ".OOOOOOOOOO.",
      "............",
    ],
    bottom: [
      "..OOOOOOOO..",
      ".OCAAAAAAAO.",
      ".OCAAAAAAAO.",
      ".OCAAAAAAAO.",
      ".OCAAOOAAAO.",
      ".OCAAOOAAAO.",
      ".OCAAOOAAAO.",
      ".OCAAOOAAAO.",
      ".OCAAOOAAAO.",
      ".OAAAOOAABO.",
      ".OOOOOOOOOO.",
      "............",
    ],
    shoes: [
      "............",
      "............",
      "......OOOO..",
      ".....OCAAAO.",
      "....OCAAAAO.",
      "...OCAAEAAO.",
      "..OCAAEAAAO.",
      ".OCAAAAAAAO.",
      "OCAAAAAAAABO",
      "OEEEEEEEEEEO",
      "OOOOOOOOOOOO",
      "............",
    ],
    glasses: [
      "............",
      "............",
      "............",
      "OOOOOOOOOOOO",
      "OEEEOOOOEEEO",
      "OEEEO..OEEEO",
      "OEEEO..OEEEO",
      ".OOO....OOO.",
      "............",
      "............",
      "............",
      "............",
    ],
    chain: [
      ".OO......OO.",
      "OCAO....OCAO",
      ".OO......OO.",
      "..OO....OO..",
      ".OCAO..OCAO.",
      "..OO....OO..",
      "...OO..OO...",
      "..OCAOOCAO..",
      "...OO..OO...",
      "....OOOO....",
      "....OCAO....",
      "....OOOO....",
    ],
    watch: [
      "....OOOO....",
      "....ODDO....",
      "..OOOOOOOO..",
      ".OCAAAAAAAO.",
      "OCAAAEEAAABO",
      "OCAAEEEEAABO",
      "OCAAAEEAAABO",
      ".OAAAAAAABO.",
      "..OOOOOOOO..",
      "....ODDO....",
      "....OOOO....",
      "............",
    ],
    ring: [
      "............",
      ".....OO.....",
      "....OEEO....",
      "...OOEEOO...",
      "..OCAAAACO..",
      ".OCAOOOOACO.",
      ".OAO....OAO.",
      ".OAO....OAO.",
      ".OCAO..OACO.",
      "..OCAAAACO..",
      "...OOOOOO...",
      "............",
    ],
    // ---- the last resort: a sealed parcel. Still a DRAWING, never a "▪".
    parcel: [
      "............",
      "..OOOOOOOO..",
      ".OCAAODAAAO.",
      ".OCAAODAAAO.",
      ".OOOOODOOOO.",
      ".ODDDDDDDDO.",
      ".OOOOODOOOO.",
      ".OCAAODAAAO.",
      ".OCAAODAAAO.",
      ".OABBODBBBO.",
      "..OOOOOOOO..",
      "............",
    ],
  };
  const GENERIC = "parcel";       // the ONE kind the audit counts against us

  // ============================================================
  //  2. COLOUR — a palette is derived, never authored per item.
  // ============================================================
  function clamp8(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }
  function rgb(hex) { return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]; }
  function hex(r, g, b) { return "#" + ((1 << 24) | (clamp8(r) << 16) | (clamp8(g) << 8) | clamp8(b)).toString(16).slice(1); }
  function lum(h) { const c = rgb(h); return (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) / 255; }
  function mix(a, b, t) {
    const x = rgb(a), y = rgb(b);
    return ((clamp8(x[0] + (y[0] - x[0]) * t) << 16) | (clamp8(x[1] + (y[1] - x[1]) * t) << 8) | clamp8(x[2] + (y[2] - x[2]) * t));
  }
  function shade(h, k) { const c = rgb(h); return hex(c[0] * k, c[1] * k, c[2] * k); }
  function light(h, t) { const c = rgb(h); return hex(c[0] + (255 - c[0]) * t, c[1] + (255 - c[1]) * t, c[2] + (255 - c[2]) * t); }

  // outline is the item's OWN colour crushed toward black, so a white pelt
  // still reads as a pelt against the dark slot instead of vanishing.
  function palette(base, acc, acc2) {
    return {
      O: shade(base, 0.22),
      A: hex.apply(null, rgb(base)),
      B: shade(base, 0.68),
      C: light(base, 0.34),
      D: hex.apply(null, rgb(acc)),
      E: light(acc, 0.32),
      F: shade(acc2 == null ? base : acc2, 0.45),
    };
  }

  // Per-kind default colours. A row with a `species` overrides the base.
  const TONE = {
    meat:      [0xa8443f, 0xe9dfc6, 0x6b2626],  // meat + fat marbling
    fillet:    [0xc06a63, 0xf0dcd2, 0x7a3a34],
    fish:      [0x7f9db2, 0x1a2630, 0x28323a],
    pelt:      [0x8a5a32, 0xd9c3a0, 0x3a2617],
    feather:   [0xd8d2c4, 0x8d8577, 0x4a463c],
    fin:       [0x6b7880, 0xd4dade, 0x2c3439],
    tooth:     [0xe8e2cf, 0xb9b09a, 0x6b6455],
    bone:      [0xe4dcc6, 0xb2a992, 0x5f5949],
    meal:      [0xc98a45, 0x7a3b22, 0x8fbe5c],  // bun / patty / lettuce
    pizza:     [0xe0b25a, 0xb63a2c, 0x8a5a22],
    fries:     [0xc9302c, 0xe8bd52, 0x7a1d1a],
    bread:     [0xc08a4a, 0x7a4c22, 0x6b4a1e],
    can:       [0xb9c2cb, 0xc4402f, 0x5f666e],
    drink:     [0xd8443c, 0xdfe6ee, 0x7a2320],
    produce:   [0xc4342f, 0x4f8f38, 0x7a1f1c],
    drug:      [0xcfd6de, 0xf0f2f5, 0x6d7480],
    pill:      [0xe4e8ee, 0xd8483f, 0x757c88],
    gun:       [0x6e7782, 0x2a2f36, 0x2a2f36],
    melee:     [0xbcc6d0, 0x35302a, 0x4a5058],
    ammo:      [0x8d6a3a, 0xc9a24a, 0x4c3820],
    grenade:   [0x4f5c3f, 0x2a2f22, 0x2a3024],
    mine:      [0xdfedea, 0x27edff, 0x253542],
    bomb:      [0x3a4048, 0xc8b46a, 0x20242a],
    medkit:    [0xd8d3c8, 0xd23a34, 0x6f6b62],
    bandage:   [0xeeeae0, 0xd8d1c1, 0x8f8878],   // gauze / its shadowed turns / the core
    armor:     [0x3d4552, 0x8e99a6, 0x22272f],
    tool:      [0xa9b3bd, 0x59616b, 0x40464e],
    board:     [0x111e2b, 0xf15324, 0xd1eee8],
    shield:    [0x9fb8bd, 0xe6f2f2, 0x24282b],
    quad:      [0x4a5058, 0x9aa3ab, 0x1b1e22],
    wingsuit:  [0x2c3a4a, 0xe2561f, 0xd8c0a4],
    chute:     [0xe2561f, 0xf1ede2, 0xa9b0b6],
    shovel:    [0x9aa3ab, 0x8a6236, 0x3c3630],
    ladder:    [0xaeb6bc, 0x858d94, 0x3f464c],
    crowbar:   [0xb0362f, 0x6d2019, 0x4a1611],
    pick:      [0xc3ccd6, 0x5b636d, 0x3e444b],
    key:       [0xc9a44a, 0x8a6c22, 0x5c4715],
    keycard:   [0xf1f1ec, 0x2f5fa8, 0x1d3a6a],   // white card / issuer stripe / lanyard
    chest:     [0x7a5230, 0xc9a44a, 0x3d2716],
    wood:      [0x6c4526, 0xd9b483, 0x3a2411],   // bark / end-grain
    stone:     [0x8b9099, 0x5b6068, 0x3c4046],
    scrap:     [0x9aa2ab, 0x5d646c, 0x3d4249],
    cash:      [0x7fae72, 0x2f5a34, 0xdad6c4],
    briefcase: [0x3a2719, 0xc9a44a, 0x1a110a],
    gold:      [0xe0b13c, 0xf6e08a, 0x8a6a16],
    gem:       [0x9fe4ff, 0xffffff, 0x2f6f8a],
    pouch:     [0x6b4a2a, 0xc9a44a, 0x3a2617],
    phone:     [0x2e343d, 0x6fc7e8, 0x181c22],
    laptop:    [0x4a525c, 0x8fd2e8, 0x272c33],
    wallet:    [0x4a2f1e, 0xd8d2c0, 0x24160d],
    hat:       [0x2f3b52, 0x1d2532, 0x131822],
    top:       [0xd8dde4, 0x8f98a4, 0x6d747e],
    outer:     [0x35404f, 0xc9a44a, 0x1c232c],
    bottom:    [0x3a4a63, 0x24303f, 0x1a222e],
    shoes:     [0xe4e7ea, 0xb6bcc4, 0x767d86],
    glasses:   [0x2a2f36, 0x1a1f26, 0x14181e],
    chain:     [0xe0b13c, 0xf6e08a, 0x8a6a16],
    watch:     [0xc9cfd6, 0x2a3038, 0x767d86],
    ring:      [0xe0b13c, 0x9fe4ff, 0x8a6a16],
    parcel:    [0xb59a72, 0x8a6a3a, 0x5c4a2c],
    // the ones whose phone sprite would otherwise come out parcel brown
    beer: [0x6a3a16, 0xefe6cf, 0x3a1f0c], sixpack: [0xa8231f, 0xefe6cf, 0x5a1512], wine: [0x2c3f2a, 0xefe8d6, 0x5a1420], whiskey: [0x9a4f14, 0xf0e6cc, 0x4a2408],
    vodka: [0xc9dbe4, 0x2a5a9a, 0x7f97a4], rum: [0x5a2a10, 0xf0e2b8, 0x2a1408], milkshake: [0xef9ab0, 0xf6f1e4, 0xb05a70], cigar: [0x6a4020, 0xd2a64a, 0x3a2210],
    magazine: [0x2f6fa8, 0xf0e8d8, 0x1a3a5a], paperback: [0xa8402c, 0xf0e8d8, 0x5a2016], hardback: [0x2f4a3a, 0xc9a44a, 0x16261c], comic: [0xe8b02c, 0xc8322b, 0x7a5a14],
    roadmap: [0x5f9f6a, 0xf0e8d8, 0x2f5a3a], postcard: [0x6fb0cf, 0xf2d6a0, 0x2f5a7a], seeds: [0x5f9f3e, 0xf2b81c, 0x2f5a20],
    crab: [0xc84a26, 0xefc9a0, 0x6a2010], prawns: [0xef9a74, 0xd9704c, 0x8a4028], steak: [0xa83238, 0xf0e0c8, 0x5a1a1e], sausages: [0xb5604a, 0xecc6b0, 0x6a3024],
    carrot: [0xe07a24, 0x4f8f38, 0x8a4410], corn: [0xf2c838, 0x7fae4c, 0x8a6a14], tomato: [0xcf3226, 0x4a7f34, 0x7a1c14], honey: [0xd98a1c, 0xf4ead0, 0x7a4a0c],
    lifejacket: [0xe8621c, 0x1c1d20, 0x8a3a10], lantern: [0xb52c24, 0xf4e6b4, 0x5a1612], gloves: [0xc9964c, 0x4a6a86, 0x6a4a20], flowers: [0xe0455c, 0x4f8a3c, 0x7a2030],
    handcuffs: [0xb8c0c8, 0x868e98, 0x5a626a], deadbolt: [0xcaa04a, 0xc0c6cc, 0x7a5c20], hay: [0xd2b04e, 0xd2642a, 0x7a6424], steeldoor: [0x7f8a94, 0xc4cbd2, 0x3f4850],
    zipties: [0x3a3f46, 0xe8b02c, 0x1f2226], towel: [0x2a7fa8, 0xf4efe2, 0x174860], tea: [0x9a4a1c, 0xf4f1e8, 0x5a2a10], carpet: [0x8a2a24, 0xe8d4a4, 0x4a1614], blanket: [0x8a8478, 0x9a2f2a, 0x4a463e], printcloth: [0xd2502a, 0xf2c23a, 0x1f3f6a], shampoo: [0x1f8a8a, 0xf4f6f4, 0x0f4a4c], sunscreen: [0xf0922a, 0x1f6fa8, 0x8a5012],
    grill: [0xdcae3a, 0xf6dd8c, 0x8a6a16], belt: [0x4a2f1c, 0xc4cbd2, 0x24160d], chaps: [0x5a3a22, 0xc4cbd2, 0x2c1c10], boots: [0x4a2f1c, 0x6b4526, 0x24160d],
    waistcoat: [0x8a7550, 0x2a1f16, 0x463a26], bandana: [0xa5242c, 0xf2ead8, 0x541216], westshirt: [0x4a6d96, 0xe9dcc0, 0x24384e],
  };

  function speciesColor(id) {
    const S = CBZ.WILDLIFE_SPECIES;
    const sp = S && id && S[id];
    return sp && sp.color != null ? sp.color : null;
  }

  // The tint IS the animal. A hide keeps the beast's own colour; a cut of its
  // meat keeps only the beast's LIGHTNESS, ramped along a real flesh ladder
  // (dark game -> pale poultry), so venison reads dark and chicken reads pale
  // without one species name being typed.
  function toneFor(kind, name, row) {
    const t = TONE[kind] || TONE[GENERIC];
    let base = t[0], acc = t[1], acc2 = t[2];
    const sc = row && row.species ? speciesColor(row.species) : null;
    if (sc != null) {
      if (kind === "pelt" || kind === "feather" || kind === "fin" || kind === "tooth") base = sc;
      else if (kind === "fish") { base = sc; acc = mix(sc, 0x101820, 0.6); }
      else if (kind === "meat" || kind === "fillet") {
        const L = lum(sc);
        base = mix(0x77282a, 0xd99080, Math.max(0, Math.min(1, L)));
        acc2 = mix(base, 0x000000, 0.55);
      }
    }
    // a wearable/clothing row already declares its own colour — wear it.
    if (row && row.hex != null) base = row.hex;
    // a PRISTINE hide is visibly cleaner, not just worth more
    if (row && row.pristine) { base = mix(base, 0xffffff, 0.20); acc = mix(acc, 0xffffff, 0.25); }
    return [base, acc, acc2];
  }

  // ============================================================
  //  3. BAKE — rows -> one SVG data URI. Horizontal runs are merged so a
  //  sprite is ~30 rects, not 144, and the whole URI stays short.
  // ============================================================
  function bake(rows, pal) {
    // one PATH PER COLOUR, not one rect per pixel: a 12x12 sprite is ~55 runs,
    // and "M3,5h4v1h-4z" is a quarter of "<rect x='3' y='5' width='4' .../>".
    // The whole sprite lands around 1 KB, which matters because these strings
    // are pasted into innerHTML for 27 grid cells + 9 hotbar chips.
    const d = Object.create(null);
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      let x = 0;
      while (x < W) {
        const ch = x < row.length ? row[x] : ".";
        const col = ch === "." ? null : pal[ch];
        if (!col) { x++; continue; }
        let run = 1;
        while (x + run < W && (x + run < row.length ? row[x + run] : ".") === ch) run++;
        d[col] = (d[col] || "") + "M" + x + "," + y + "h" + run + "v1h-" + run + "z";
        x += run;
      }
    }
    let body = "";
    for (const col in d) body += "<path fill='" + col + "' d='" + d[col] + "'/>";
    // MINIMAL escaping, not encodeURIComponent: a sprite URI is pasted into
    // innerHTML for ~36 slots on every grid render, and blanket-encoding the
    // quotes/slashes/spaces more than DOUBLES it. Only the five characters a
    // data: URI in an attribute genuinely cannot carry are escaped.
    const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + W + " " + W + "' shape-rendering='crispEdges'>" + body + "</svg>";
    return "data:image/svg+xml," + svg
      .replace(/%/g, "%25").replace(/#/g, "%23")
      .replace(/</g, "%3C").replace(/>/g, "%3E")
      .replace(/"/g, "%22").replace(/'/g, "%27").replace(/ /g, "%20");
  }

  const cache = Object.create(null);
  const htmlCache = Object.create(null);
  function toneKey(kind, name, row) {
    const t = toneFor(kind, name, row);
    return { t: t, k: kind + "|" + t[0] + "|" + t[1] + "|" + t[2] };
  }
  // the 12x12 degrade (no WebGL) for the prison's objects: the nearest
  // drawing that exists. Only ever seen when the icon studio cannot open.
  const SPRITE_ALIAS = {
    knuckles: "melee", razor: "melee", hacksaw: "melee", shank: "melee", baton: "melee",
    cuffkey: "key", flipphone: "phone", charger: "phone", sim: "keycard", cupnoodle: "meal",
    snackbar: "meal", energycan: "drink", pruno: "drink", blister: "pill", cashroll: "cash",
    goldtooth: "tooth", tattoo: "tool", lighter: "drink",
    banana: "produce", orange: "produce", waterbottle: "drink", sodacan: "drink", coffeecup: "drink",
    sandwich: "bread", chipbag: "fries", dogfood: "bone", meatpack: "meat", jerky: "meal", gum: "meal", milk: "drink", cereal: "meal",
    hotdog: "meal", motoroil: "drink", gascan: "ammo", batteries: "pill", newspaper: "parcel",
    firstaid: "medkit", ducttape: "tool", flashlight: "tool", eguitar: "pouch", aguitar: "pouch",
    amp: "pouch", flattv: "laptop", toolbox: "ammo", camera: "phone", console: "phone", boombox: "pouch",
    speakers: "pouch", handbag: "pouch", drill: "tool", candybar: "meal",
    beer: "drink", sixpack: "drink", wine: "drink", whiskey: "drink", vodka: "drink", rum: "drink", milkshake: "drink", cigar: "drug",
    magazine: "cash", paperback: "cash", hardback: "cash", comic: "cash", roadmap: "cash", postcard: "cash", seeds: "cash",
    croissant: "bread", doughnut: "bread", pie: "pizza", taco: "meal", burrito: "bread", noodles: "meal", chowder: "meal", friedfish: "fries",
    gelato: "meal", fondue: "meal", pancakes: "meal", supper: "meal", cheese: "bread", carrot: "produce", corn: "produce", tomato: "produce",
    eggs: "bread", honey: "can", crab: "fish", prawns: "fish", steak: "fillet", sausages: "meat",
    comb: "tool", pomade: "can", shampoo: "drink", film: "pill", frame: "laptop", lifejacket: "armor", compass: "watch", binoculars: "glasses",
    lantern: "can", gloves: "wallet", feedsack: "pouch", headset: "phone", sunscreen: "drink", boardwax: "pill", towel: "bandage", tea: "drink", carpet: "bandage", blanket: "bandage", printcloth: "bandage", perfume: "drink",
    hemprope: "pelt", zipties: "tool", handcuffs: "ring", flowers: "produce", deadbolt: "key", hay: "bread", oats: "pouch", sugarcube: "pill",
    brush: "tool", boots: "shoes", belt: "chain", chaps: "bottom", waistcoat: "top", bandana: "top", westshirt: "top", steeldoor: "scrap", grill: "tooth",
  };
  function sprite(kind, name, row) {
    const art = ART[kind] || ART[SPRITE_ALIAS[kind]] || ART[GENERIC];
    const tk = toneKey(kind, name, row);
    let uri = cache[tk.k];
    if (!uri) { uri = cache[tk.k] = bake(art, palette(tk.t[0], tk.t[1], tk.t[2])); }
    return uri;
  }

  // ============================================================
  //  3b. THE PHOTOGRAPH — one context, one camera, one light rig, forever.
  //
  //  Everything below exists so that a pistol and a boar hide are shot under
  //  identical conditions. Nothing here knows what an item IS; it is handed an
  //  Object3D by city/itemassets.js and it takes a picture of it.
  // ============================================================
  const ICON_PX = 128;           // a 64px trade tile at 2x: sharp on retina, ~6 KB/PNG, baked once
  const HERO_YAW = 0.62;         // rad, ~35.5 deg — the product-shot three-quarter
  const HERO_PITCH = 0.40;       // rad, ~22.9 deg above the horizon
  const FRAME = 1.10;            // 10% air on the widest dimension. THE margin.
  let R3 = null, RSCENE = null, RCAM = null, RHOLD = null, glDead = false;
  const rcache = Object.create(null);   // renderKey -> data:image/png (or "")

  function boot3() {
    if (R3) return true;
    if (glDead) return false;
    // no THREE / no document at the moment an icon is first ASKED FOR is
    // permanent, not transient — boot3 runs long after DOM ready.
    if (!window.THREE || typeof document === "undefined") { glDead = true; return false; }
    const T = window.THREE;
    try {
      R3 = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
      R3.setPixelRatio(1);
      R3.setSize(ICON_PX, ICON_PX, false);
      R3.setClearColor(0x000000, 0);
      if (T.SRGBColorSpace != null) R3.outputColorSpace = T.SRGBColorSpace;
      RSCENE = new T.Scene();
      RHOLD = new T.Group();
      RSCENE.add(RHOLD);
      // THE APPROVED RIG, copied value for value out of weapon_thumbnails.js.
      // It is hot on purpose: a near-black gun has to lift off a near-black
      // inventory cell, and blown highlights on the top faces are what give a
      // 30 px silhouette its edge. Do not "correct" these numbers — they are
      // the reason the owner said guns read right.
      RSCENE.add(new T.HemisphereLight(0xeaf5ff, 0x1a2027, 2.0));
      const key = new T.DirectionalLight(0xffffff, 2.6); key.position.set(4, 6, 3); RSCENE.add(key);
      const rim = new T.DirectionalLight(0x82c8ff, 1.2); rim.position.set(-4, 2, -5); RSCENE.add(rim);
      RCAM = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 400);
      return true;
    } catch (e) { R3 = null; glDead = true; return false; }
  }

  // free only what this asset OWNS — every geometry and material in the
  // registry is `_shared` and outlives any one photograph.
  function dropAsset(obj) {
    if (!obj) return;
    if (obj.parent) obj.parent.remove(obj);
    obj.traverse(function (o) {
      if (o.geometry && o.geometry.dispose && !o.geometry._shared) o.geometry.dispose();
      const m = o.material;
      if (m && !Array.isArray(m) && !m._shared && m.dispose) m.dispose();
    });
  }

  /* NO PHOTOGRAPH IS TAKEN ON THE PATH THAT ASKED FOR IT. shoot() used to end
     in toDataURL: a synchronous readback + PNG encode, and the first one also
     paid for this context and its shader programs, 1.6-1.7 s on a 4x-throttled
     core, the moment the hotbar first drew. Now the asking path gets what is
     cached (or the sprite, or "" for a hotbar face, which the bar retries) and
     the shot is QUEUED: the pump below takes one per idle slice, renders it,
     and the canvas goes out through toBlob (encoded off the main thread) as a
     short blob: URL. The studio itself is opened in the idle time after load,
     on the title card, so the context and its programs are paid for before
     anybody plays. Blob URLs are also ~60 bytes where a data: URI was ~4 KB in
     every innerHTML rebuild of every grid cell. */
  /* IN TWO STEPS: he is put before the lens and what he is made of is linked, and the picture is taken when the card says it
     is. Each new kind of cloth or metal was linked in the draw, one after the other: 750 ms in one frame for a hat with a
     band and a badge (looks/tour/links.txt, Gang City, 131.5 s). */
  function stand(obj, then) {
    if (!boot3()) { dropAsset(obj); then(false); return; }
    let said = false; const go = function () { if (said) return; said = true; then(shoot(obj)); };
    if (!R3.compileAsync) { go(); return; }
    try {
      while (RHOLD.children.length) RHOLD.remove(RHOLD.children[0]);
      RHOLD.add(obj); const back = plain(obj);
      let p = null; try { p = R3.compileAsync(RSCENE, RCAM); } finally { unplain(back); }
      p.then(function () { if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 250 }); else go(); }, go);
      setTimeout(go, 6000);
    } catch (e) { go(); }
  }
  // the Lambert twin of whatever is shaded by the sky (see (a) below), and back
  function plain(obj) {
    const L = [];
    obj.traverse(function (o) { const m = o.material; if (m && !Array.isArray(m) && m._cbzPbr && m._cbzTwin) { L.push([o, m]); o.material = m._cbzTwin; } });
    return L;
  }
  function unplain(L) { for (let i = 0; i < L.length; i++) L[i][0].material = L[i][1]; }
  function shoot(obj) {
    const T = window.THREE;
    if (!boot3()) { dropAsset(obj); return false; }
    let swapped = null;
    try {
      while (RHOLD.children.length) RHOLD.remove(RHOLD.children[0]);
      RHOLD.position.set(0, 0, 0);
      RHOLD.add(obj);
      RHOLD.updateMatrixWorld(true);

      // (a) THE PBR TWIN. CBZ.cmat hands back a MeshStandardMaterial on high
      // graphics tiers, and its envMap is the LIVE sky — so the same item baked
      // at midnight would cache darker than at noon. An icon must not depend on
      // the hour. Shoot the Lambert twin, restore afterwards.
      swapped = plain(obj);

      let box = new T.Box3().setFromObject(RHOLD);
      if (!isFinite(box.min.x) || box.min.x > box.max.x) return false;
      const cx = (box.min.x + box.max.x) * 0.5, cyy = (box.min.y + box.max.y) * 0.5, cz = (box.min.z + box.max.z) * 0.5;
      RHOLD.position.set(-cx, -cyy, -cz);
      RHOLD.updateMatrixWorld(true);

      // (b) THE FRAME. Project the 8 recentred corners onto the camera's own
      // right/up axes and take the larger half-extent for BOTH — one margin,
      // no stretch, identical for every item in the game.
      const hx = (box.max.x - box.min.x) * 0.5, hy = (box.max.y - box.min.y) * 0.5, hz = (box.max.z - box.min.z) * 0.5;
      const sy = Math.sin(HERO_YAW), cyw = Math.cos(HERO_YAW);
      const sp = Math.sin(HERO_PITCH), cp = Math.cos(HERO_PITCH);
      // camera basis: z = (sy*cp, sp, cyw*cp); right = (cyw, 0, -sy); up = z x right
      const rX = cyw, rZ = -sy;
      const uX = -sp * sy, uY = cp, uZ = -sp * cyw;
      // a box's extent along an axis is the sum of |half * axis| per component
      const ex = Math.abs(hx * rX) + Math.abs(hz * rZ);
      const ey = Math.abs(hx * uX) + Math.abs(hy * uY) + Math.abs(hz * uZ);
      const rad = Math.sqrt(hx * hx + hy * hy + hz * hz) || 0.2;
      const half = Math.max(ex, ey, 1e-3) * FRAME;
      const d = rad * 3 + 1;
      RCAM.position.set(sy * cp * d, sp * d, cyw * cp * d);
      RCAM.up.set(0, 1, 0);
      RCAM.lookAt(0, 0, 0);
      RCAM.left = -half; RCAM.right = half; RCAM.top = half; RCAM.bottom = -half;
      RCAM.near = Math.max(0.01, d - rad * 1.8);
      RCAM.far = d + rad * 2.6;
      RCAM.updateProjectionMatrix();
      RCAM.updateMatrixWorld(true);

      R3.render(RSCENE, RCAM); if (window.CBZ && window.CBZ.boothRests) window.CBZ.boothRests(R3);
      return true;
    } catch (e) {
      return false;
    } finally {
      if (swapped) unplain(swapped);
      dropAsset(obj);
      if (RHOLD) { while (RHOLD.children.length) RHOLD.remove(RHOLD.children[0]); RHOLD.position.set(0, 0, 0); }
    }
  }

  // WHAT COUNTS AS THE SAME PICTURE. Tone-only for the kinds whose model is one
  // model in many colours (that is the same policy the sprite sheet has always
  // had — 40 species, ~36 drawings); NAME for the kinds where the name really
  // does pick a different object out of the registry.
  // drug is by name too: weed, crystal, a gram bag and a kilo brick are four
  // different objects of one tone, and keying them by tone photographed the
  // first one asked for and handed that picture to all four.
  const BY_NAME = { glasses: 1, mine: 1, gun: 1, melee: 1, tool: 1, pick: 1, crowbar: 1, shovel: 1, ladder: 1, board: 1, shield: 1, quad: 1, wingsuit: 1, chute: 1, drug: 1,
    hat: 1, boots: 1, belt: 1, chaps: 1, waistcoat: 1, bandana: 1, westshirt: 1, grill: 1 };
  function renderKey(kind, name, row) {
    // A suit's cloth colour alone cannot distinguish a double-breasted
    // jacket from a two-piece or a tux in the same navy.
    if ((kind === "top" || kind === "outer") && /^(suit_\d+|dress_\w+|sundress\w*|varsity_cream|chore_indigo)$/.test(row?.visualId)) {
      return "garment|" + row.visualId;
    }
    if (kind === "gun") return "gun|" + String((row && row.gun) || name || "").toLowerCase();
    if (kind === "shoes") return "shoes|" + ((row && row.shoe) || String(name || "").toLowerCase());
    if (kind === "watch") return "watch|" + (/compass/i.test(name || "") || !CBZ.wristwatch || !CBZ.wristwatch.named ? String(name || "").toLowerCase() : CBZ.wristwatch.named(name, row));
    if (BY_NAME[kind]) return kind + "|" + String(name || "").toLowerCase();
    return toneKey(kind, name, row).k;
  }
  const waits = Object.create(null);
  function photo(kind, name, row, forceKind) {
    const k = renderKey(kind, name, row);
    const uri = roomPhoto(k) || rcache[k];
    if (uri !== undefined) return uri;
    // (a real shoe is photographed when its scan is here, a watch when its dial is: entities/shoepack.js, watch.js)
    const P = kind === "shoes" ? CBZ.shoepack : kind === "watch" ? CBZ.wristwatch : null;
    if (P && P.coming && P.coming()) {
      if (!waits[kind]) { waits[kind] = true; (P.whenReady || P.whenSheet)(function () { waits[kind] = false; for (const h in htmlCache) delete htmlCache[h]; CBZ.itemIconVersion++; }); }
      return "";
    }
    queueShot(k, function () { return CBZ.itemAsset(name, row, forceKind ? { kind: forceKind } : null); });
    return "";
  }

  // ---- THE PUMP: one photograph per idle slice, never on the asking path ----
  const queue = [], queued = Object.create(null);
  let busy = false, pumpArmed = false;
  CBZ.itemIconVersion = 0;          // bumps when a photograph lands (the hotbar repaints on it)
  function queueShot(k, build) {
    if (queued[k] || rcache[k] !== undefined) return;
    queued[k] = 1;
    queue.push({ k: k, build: build });
    armPump();
  }
  function armPump() {
    if (pumpArmed || busy || !queue.length) return;
    pumpArmed = true;
    const go = function () { pumpArmed = false; pumpOne(); };
    if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 250 });
    else setTimeout(go, 16);
  }
  function landed(k, url) {
    rcache[k] = url;
    delete queued[k];
    for (const h in htmlCache) delete htmlCache[h];   // the next draw of that cell carries the photograph
    CBZ.itemIconVersion++;
    busy = false;
    armPump();
  }
  function pumpOne() {
    // An icon can be requested before its index arrives. Bound the wait so
    // an unavailable manifest cannot block the desktop fallback.
    const job = queue.shift();
    if (!job) return;
    busy = true;
    if (roomPhotos()) {
      loadPhotos();
      if (pendingIndex) {
        const pending = pendingIndex;
        const resume = function () {
          if (pendingIndex === pending) pendingIndex = null;
          runJob(job);
        };
        Promise.race([pending, new Promise(resolve => setTimeout(resolve, 2000))]).then(resume);
        return;
      }
    }
    runJob(job);
  }
  function runJob(job) {
    const url = roomPhoto(job.k);
    if (url) { landed(job.k, url); return; }
    let obj = null;
    try { obj = job.build(); } catch (e) { obj = null; }
    if (!obj) { landed(job.k, ""); return; }
    stand(obj, function (ok) {
      if (!ok) { landed(job.k, ""); return; }
      const cv = R3.domElement;
      if (!cv.toBlob || !window.URL || !URL.createObjectURL) { landed(job.k, cv.toDataURL("image/png")); return; }
      try {
        cv.toBlob(function (b) { landed(job.k, b ? URL.createObjectURL(b) : ""); }, "image/png");
      } catch (e) { landed(job.k, ""); }
    });
  }
  /* THE TORCH AND THE WEAPON-SLOT FACES (city/weapon_thumbnails.js used to run
     a SECOND offscreen WebGL context for these, with its own toDataURL). One
     studio: the same queue, the same camera, the same lamps. */
  CBZ.iconStudio = {
    // (key, build) -> blob URL once photographed, "" until then (queued)
    photo: function (key, build) {
      const k = "$" + key;
      if (!rendersOn()) return baked(k);
      const uri = roomPhoto(k) || rcache[k];
      if (uri !== undefined) return uri;
      if (glDead) return "";
      queueShot(k, build);
      return "";
    },
    pending: function () { return queue.length + (busy ? 1 : 0); },
    forget: function (key) {
      if (key == null) { for (const k in rcache) if (k.charAt(0) === "$") delete rcache[k]; }
      else delete rcache["$" + key];
      for (const h in htmlCache) delete htmlCache[h];
    },
  };
  // open the studio while the title card is up: the context and its programs
  // are paid for before PLAY, and the officer's belt is already photographed
  function warm() {
    if (!on() || !rendersOn()) return;
    const go = function () {
      try {
        if (roomPhotos()) { loadPhotos(); return; }
        if (!boot3()) return;
        if (CBZ.itemIconGun) { CBZ.itemIconGun("sidearm"); CBZ.itemIconGun("taser"); }
        if (CBZ.flashlightThumbnail) CBZ.flashlightThumbnail();
        CBZ.itemIcon("Keycard", {});
      } catch (e) {}
    };
    if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 4000 });
    else setTimeout(go, 1500);
  }
  if (document.readyState === "complete") warm();
  else window.addEventListener("load", warm, { once: true });

  // ============================================================
  //  4. THE CLASSIFIER — row facts, then the name, then the tag. Every tag
  //  resolves, which is what makes itemIconAudit().generic structurally 0.
  // ============================================================
  const SLOT_KIND = {
    hat: "hat", top: "top", outer: "outer", bottom: "bottom", shoes: "shoes",
    glasses: "glasses", chain: "chain", watch: "watch", ring: "ring",
  };
  // name -> the object it is, for the things a prison pocket holds. Order
  // matters only where one name could match two (a SIM before a phone).
  const PRISON_KINDS = [
    [/^cig(arette)?s?$|pack of cig/, "cigpack"],
    [/carton/, "carton"],
    [/lighter/, "lighter"],
    [/\bsoap\b/, "soap"],
    [/knuckle/, "knuckles"],
    [/hacksaw/, "hacksaw"],
    [/razor/, "razor"],
    [/^shiv$|^shank$/, "shank"],
    [/phone charger|charging cable|usb cable/, "charger"],
    [/\bsim\b/, "sim"],
    [/burner phone|flip ?phone/, "flipphone"],
    [/tattoo/, "tattoo"],
    [/ramen|noodle/, "cupnoodle"],
    [/candy bar|chocolate bar/, "candybar"],
    [/energy bar|granola|protein bar/, "snackbar"],
    [/energy drink/, "energycan"],
    [/pruno|hooch/, "pruno"],
    [/painkiller/, "blister"],
    [/bedsheet rope|\brope\b/, "rope"],
    [/\bmap\b/, "map"],
    [/handcuff key|cuff key/, "cuffkey"],
    [/\bbaton\b|nightstick/, "baton"],
    [/cash roll|roll of (cash|bills|notes)/, "cashroll"],
    [/gold tooth|gold teeth/, "goldtooth"],
    [/bandage|gauze/, "bandage"],
    // THE SHELF CATALOG (2026-10-31): what a gas station, a corner store, a
    // grocer, a hardware store and a pawnbroker put on their shelves. Each is
    // its own model in city/itemassets.js, the same object on the shelf, in
    // the hand, on the pavement and in this slot.
    [/^banana/, "banana"],
    [/^oranges?$/, "orange"],
    [/^water$|bottled water|water bottle/, "waterbottle"],
    [/^soda$|^cola$|soda can/, "sodacan"],
    [/^coffee$|cup of coffee/, "coffeecup"],
    [/sandwich|\bsub\b|hoagie/, "sandwich"],
    [/^chips$|crisps|bag of chips/, "chipbag"],
    [/^dog food$/, "dogfood"],
    [/^fresh meat$/, "meatpack"],
    [/jerky/, "jerky"],
    [/^gum$|chewing gum/, "gum"],
    [/^milk$|milk carton/, "milk"],
    [/cereal/, "cereal"],
    [/hot ?dog/, "hotdog"],
    [/motor oil/, "motoroil"],
    [/gas can|jerry ?can|petrol can/, "gascan"],
    [/batter(y|ies)/, "batteries"],
    [/newspaper/, "newspaper"],
    [/first aid/, "firstaid"],
    [/duct tape/, "ducttape"],
    [/^flashlight$|guard torch/, "flashlight"],
    [/electric guitar/, "eguitar"],
    [/acoustic guitar/, "aguitar"],
    [/guitar amp/, "amp"],
    [/flat tv|television/, "flattv"],
    [/toolbox|tool box/, "toolbox"],
    [/^camera$/, "camera"],
    [/game console/, "console"],
    [/boombox/, "boombox"],
    [/^speakers?$/, "speakers"],
    [/designer bag|handbag/, "handbag"],
    [/power drill/, "drill"],
    // the stable's shelf (city/tackshop.js registers these four)
    [/^hay$/, "hay"], [/^oats$/, "oats"], [/^sugar cube/, "sugarcube"], [/^dandy brush$/, "brush"], [/^carrots?$/, "carrot"],
  ];
  function PRISON_KIND(n) {
    for (let i = 0; i < PRISON_KINDS.length; i++) if (PRISON_KINDS[i][0].test(n)) return PRISON_KINDS[i][1];
    return null;
  }
  // a western piece's slot -> its model (city/westernwear.js registers the rows)
  const WEST_KIND = { hat: "hat", shirt: "westshirt", legs: "bottom", jacket: "outer", chaps: "chaps", belt: "belt", neck: "bandana", feet: "boots" };
  function kindOf(name, row) {
    const n = String(name == null ? "" : name).toLowerCase();
    row = row || null;
    if (row && row.art) return row.art;            // the row names its own model (city/itemassets.js)
    if (row && row.tag === "western" && WEST_KIND[row.slot]) return /waistcoat/.test(n) ? "waistcoat" : WEST_KIND[row.slot];
    if (n === "proximity mine" || row?.mine) return "mine";
    // a named prison object outranks the row's generic facts (a city row may
    // call brass knuckles `melee`, which draws the shop knife); only a real
    // firearm row keeps its gun.
    const pk = PRISON_KIND(n);
    if (pk && !(row && row.gun)) return pk;

    // --- what the ROW says it is (covers every runtime registration) -------
    if (row) {
      if (row.pelt) {
        if (/\bfin\b|fin$/.test(n)) return "fin";
        if (/tooth|tusk|ivory|horn$/.test(n)) return "tooth";
        if (/feather|plume|down$/.test(n)) return "feather";
        return "pelt";
      }
      if (row.fish) return /fillet|steak|loin/.test(n) ? "fillet" : "fish";
      if (row.meat) return /fillet|steak|cut|loin|chop/.test(n) ? "fillet" : "meat";
      if (row.dogfeed && /bone/.test(n)) return "bone";
      if (row.ordnance || row.c4) return "bomb";
      if (row.missiles || row.airmunition) return "bomb";
      if (row.gun) return "gun";
      if (row.melee) return "melee";
      if (row.bandage) return "bandage";
      if (row.medkit) return "medkit";
      if (row.armor) return "armor";
      if (row.rounds) return "ammo";
      if (row.throwable) return "grenade";
      if (row.slot && SLOT_KIND[row.slot]) return SLOT_KIND[row.slot];
    }

    // --- the name, where it is genuinely more specific than the tag -------
    // THE PRISON'S POCKETS first (2026-10-28, owner: "what the fuck is the
    // cube?"). Every one of these used to land on the parcel cube, the
    // burger, the shop knife or a smartphone. Each is now its own object in
    // city/itemassets.js, the same model that lies on the floor when dropped.
    if (/\bblade\b|machete|cleaver|knife|hatchet|\baxe\b|pickaxe/.test(n)) return "melee";
    if (/soup|snack|candy|jerky/.test(n)) return "meal";
    if (/\btooth\b|\bteeth\b|\bfang\b/.test(n)) return "tooth";
    if (/^gun$/.test(n)) return "gun";
    if (/lockpick|\bpicks?\b/.test(n)) return "pick";
    if (/ crate$|gauge box$/.test(n)) return "ammo";              // the stash's cans of rounds (city/storage.js)
    if (/tattoo|drill|wrench|spanner/.test(n)) return "tool";
    if (/crowbar|prybar|pry bar/.test(n)) return "crowbar";
    if (/drone/.test(n)) return "quad";
    if (/wingsuit/.test(n)) return "wingsuit"; if (/parachute/.test(n)) return "chute";
    if (/snowboard/.test(n)) return "board"; if (/(riot|ballistic) shield/.test(n)) return "shield";
    if (/shovel|spade/.test(n)) return "shovel";
    if (/ladder/.test(n)) return "ladder";
    if (/^chest$|foot ?locker|stash box/.test(n)) return "chest";
    // a CARD is not a key: "Keycard" never matched \bkey\b and fell to the
    // tag, where it drew a brass key. It is a rounded card on a lanyard now.
    if (/keycard|key card|access card|swipe card|vault card|pass card/.test(n)) return "keycard";
    if (/\bkey\b/.test(n)) return "key";
    if (/laptop|computer|tablet/.test(n)) return "laptop";
    if (/phone|burner|sim\b/.test(n)) return "phone";
    if (/wallet|purse|billfold/.test(n)) return "wallet";
    if (/briefcase|case of|duffel|attach/.test(n)) return "briefcase";
    if (/gold bar|bullion|ingot/.test(n)) return "gold";
    if (/cash|bonds|bills|roll$|stack$|banknote/.test(n)) return "cash";
    if (/bone/.test(n)) return "bone";
    if (/rock|pebble|boulder|brick/.test(n)) return "stone";
    if (/wood|log|timber|plank|lumber/.test(n)) return "wood";
    if (/scrap|metal|steel|alloy/.test(n)) return "scrap";
    if (/pill|painkiller|antidote|meds?\b/.test(n)) return "pill";
    if (/pizza/.test(n)) return "pizza";
    if (/frie|chips|crisps/.test(n)) return "fries";
    if (/bread|loaf|bun|bagel/.test(n)) return "bread";
    if (/canned|\bcan\b|\btin\b|preserve/.test(n)) return "can";
    if (/soda|drink|water|juice|beer|coffee|hooch|liquor|bottle|can$/.test(n)) return "drink";
    if (/produce|apple|fruit|veg|corn|grain|crop|greens|herb/.test(n)) return "produce";
    if (/fillet|steak|loin|brisket|\bcut\b/.test(n)) return "fillet";
    if (/fish|trout|cod|bass|salmon|tuna|mackerel/.test(n)) return "fish";

    // --- the TAG. Nothing below here may fall through. The plural tags are
    //     systems/economy.js's vocabulary (the escape-mode bag), which uses
    //     "drugs"/"tools"/"valuables"/"goods"/"key" for the same ideas.
    const tag = row && row.tag;
    switch (tag) {
      case "food": return "meal";
      case "weapon": return "gun";
      case "throwable": return "grenade";
      case "ammo": return "ammo";
      case "ordnance": return "bomb";
      case "drug": case "drugs": return "drug";
      case "resource": return "stone";
      case "tool": case "tools": return "tool";
      case "key": return "key";
      case "wearable": case "clothing": case "jewelry":
        return (row && SLOT_KIND[row.slot]) || "top";
      case "valuable": case "valuables":
        if (/watch|omega|rolex|patek|piguet|mille/.test(n)) return "watch";
        if (/ring|necklace|tiara|bracelet|diamond|jewel|gem|stone/.test(n)) return "gem";
        if (/chain/.test(n)) return "chain";
        if (/art|paint|canvas/.test(n)) return "gem";
        return "pouch";
      default: break;
    }
    return GENERIC;
  }

  // ============================================================
  //  5. PUBLIC FACE
  // ============================================================
  // BOTH catalogs: the city's first, then the prison's. It used to read
  // whichever existed first, so with the city catalog loaded (it always is)
  // every prison-only row (Powder, Soap, ...) came back null and fell to the
  // cube.
  function rowFor(name, row) {
    if (row) return row;
    const A = CBZ.cityEcon && CBZ.cityEcon.ITEMS, B = CBZ.econ && CBZ.econ.ITEMS;
    return (A && A[name]) || (B && B[name]) || null;
  }
  CBZ.itemKind = function (name, row) { return kindOf(name, rowFor(name, row)); };
  // The two seams city/itemassets.js reads. It must never carry a second
  // catalog lookup and never a second tint table — two tables that disagree
  // about what a boar is would put a brown hide in the bag and a grey one on
  // the pavement.
  CBZ.itemRow = rowFor;
  CBZ.itemTone = function (name, row) {
    row = rowFor(name, row);
    return toneFor(kindOf(name, row), name, row);
  };

  CBZ.itemIcon = function (name, row) {
    if (!on()) return "";
    // THE FLASHLIGHT IS ITS OWN MODEL (weapons/flashlight.js), photographed by
    // weapon_thumbnails: the same torch the guards hold, in every bag and shelf.
    if (/^(flashlight|guard torch)$/i.test(String(name || "")) && CBZ.flashlightThumbnail) {
      let s = "";
      try { s = CBZ.flashlightThumbnail(); } catch (e) { s = ""; }
      if (s) return s;
    }
    row = rowFor(name, row);
    const kind = kindOf(name, row);
    if (kind === "glasses" && (!rendersOn() || roomPhotos())) {
      const card = CBZ.eyewear?.icon?.(name);
      if (card) return card;
    }
    if (rendersOn()) {
      const src = photo(kind, name, row);
      if (src) return src;
    } else {
      const src = baked(renderKey(kind, name, row));
      if (src) return src;
    }
    return sprite(kind, name, row);
  };
  // every photograph this page has taken, by render key (tools/bake-item-icons.mjs)
  CBZ.itemIconPhotos = function () { const o = {}; for (const k in rcache) if (rcache[k]) o[k] = rcache[k]; return o; };
  // The SAME face for a weapon-slot chip, which is addressed by the ENGINE id
  // (city/inventory.js's grid and city/hud.js's hotbar both hold weapon entries,
  // not catalog rows). This is what stops a gun in the weapon slot and a gun in
  // the item slot being two different photographs of the same object.
  CBZ.itemIconGun = function (id) {
    if (!on() || !id) return "";
    if (!rendersOn()) return baked(renderKey("gun", id, { gun: id }));
    return photo("gun", id, { gun: id }, "gun");
  };
  // Legendary/pristine wear a ring of light — a rank you can see in the bag.
  function rarityClass(row) {
    if (!row) return "";
    if (row.luxe || row.legendary || /legendary/i.test(row.label || "")) return " rar-legend";
    if (row.pristine) return " rar-pristine";
    if (row.rarity && row.rarity !== "common") return " rar-pristine";
    return "";
  }
  CBZ.itemIconRarity = function (name, row) { return rarityClass(rowFor(name, row)); };

  // The one call a renderer makes. Returns "" when the flag is off so every
  // consumer keeps its own old expression (degrade-safe by construction).
  // GUNS NO LONGER TAKE A SIDE DOOR: they used to short-circuit to
  // weapon_thumbnails.js's own renderer and its own 180x100 wide frame, which
  // is exactly the inconsistency the owner saw — a photograph beside a doodle,
  // in a differently-shaped chip. Now every kind, gun included, goes through
  // photo() and comes back square, at the same angle, under the same lamps.
  CBZ.itemIconHtml = function (name, row, cls) {
    if (!on()) return "";
    row = rowFor(name, row);
    const kind = kindOf(name, row);
    const rc = rarityClass(row);
    // the whole <img> string is cached, not just the URI, and the cache is
    // consulted FIRST: the grid rebuilds 27 cells of innerHTML on every click
    // and the fallback bar at 5 Hz, so a hit must cost one property read.
    const hk = renderKey(kind, name, row) + "|" + (cls || "") + rc;
    let html = htmlCache[hk];
    if (html === undefined) {
      const src = CBZ.itemIcon(name, row);
      // `px` re-arms nearest-neighbour scaling ONLY for the sprite degrade — a
      // photographed icon smoothed is right, a 12x12 sprite smoothed is mush.
      const px = kind !== "glasses" && src && src.lastIndexOf("data:image/svg", 0) === 0 ? " px" : "";
      const gf = kind === "gun" ? " gunFace" : "";
      html = htmlCache[hk] = src
        ? "<img class='itemIcn" + gf + px + " " + (cls || "") + rc + "' src='" + src + "' alt='' draggable='false'>"
        : "";
    }
    return html;
  };

  // ============================================================
  //  6. EVERY ITEM ANSWERS TO A VERB (or it is a stat fiction).
  //  This resolves the verb; it never invents one. Selling is a real verb —
  //  a pelt's whole point is the fence — so a sellable says WHAT it is worth
  //  and WHERE, which is what turns "an unclear icon you can't hold" into a
  //  thing with a purpose.
  // ============================================================
  function fmt$(n) { n = Math.round(n || 0); return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function pawnPrice(name) {
    const E = CBZ.cityEcon;
    if (E && E.sellPrice) { try { const v = E.sellPrice(name, "pawn"); if (isFinite(v) && v > 0) return v; } catch (e) {} }
    const row = rowFor(name, null);
    return Math.round(((row && row.value) || 0) * 0.5);
  }
  // what a kit gives back: half as much again in hands that took the class (city/venue_college.js)
  function healOf(row) { return Math.round((row.medkit || 40) * (CBZ.game && CBZ.game.firstAider ? 1.5 : 1)); }
  function verbOf(name, row) {
    row = rowFor(name, row);
    if (!row) return null;
    // an animal's food is the ANIMAL'S — a dog treat is a thing you give, not
    // a snack you eat, so this outranks the heal it also carries.
    if (row.dogfeed) return { id: "feed", label: "Feed", hint: "to an animal" };
    if (row.opens) return { id: "open", label: "Open", hint: row.opens[1] + " " + row.opens[0].toLowerCase() + "s" };
    if (row.map && CBZ.fullMap && CBZ.fullMap.open) return { id: "map", label: "Unfold", hint: "the map" };
    if (row.heal) return { id: "eat", label: row.boost || row.drink ? "Drink" : "Eat", hint: "+" + Math.round(row.heal) + " food" };
    if (row.gun) return { id: "equip", label: "Equip", hint: "sidearm" };
    if (row.melee) return { id: "equip", label: "Equip", hint: "melee" };
    if (row.throwable || row.c4 || row.tag === "throwable") return { id: "throw", label: "Throw", hint: "[T]" };
    if (row.fly) return { id: "fly", label: "Fly", hint: /fpv/i.test(name) ? "it goes off on what it hits" : "a camera in the air" };
    if (row.worn && CBZ.cityJump) return { id: "worn", label: CBZ.cityJump.worn(name) ? "Take off" : "Put on", hint: "it goes on by itself when you jump" };
    if (row.place) return { id: "place", label: "Place", hint: "set it down here" };
    if (row.bandage) return { id: "bandage", label: "Bandage", hint: "wrap a bleeding wound" };
    if (row.medkit) return { id: "heal", label: "Patch up", hint: "+" + healOf(row) + " hp" };
    if (row.armor) return { id: "armor", label: "Strap on", hint: row.armor + " armor" };
    if (row.rounds) return { id: "ammo", label: "Load", hint: "+" + row.rounds + " rounds" };
    if (row.missiles) return { id: "ammo", label: "Rearm", hint: "+" + row.missiles + " missiles" };
    if (row.ordnance) return { id: "arm", label: "Arm", hint: "aircraft ordnance" };
    if (row.tag === "wearable" || row.tag === "clothing" || row.tag === "jewelry" || row.tag === "western" && row.visualId) {
      return { id: "wear", label: "Wear", hint: (row.slot || "fit") + (row.drip ? " · +" + row.drip + " drip" : "") };
    }
    if (row.tag === "drug") return { id: "deal", label: "Deal", hint: "sell to a dealer" };
    // a HIDE is wearable (city/pelts.js — hood + mantle) and STILL sells; the
    // verb toggles, the hint keeps the fence price visible so the hunt economy
    // read is never lost.
    if (row.pelt && CBZ.peltWearable && CBZ.peltWearable(name)) {
      return (CBZ.peltWorn && CBZ.peltWorn() === name)
        ? { id: "wear", label: "Take off", hint: "unhood · sells " + fmt$(pawnPrice(name)) + " at a fence" }
        : { id: "wear", label: "Wear", hint: "hood + mantle · sells " + fmt$(pawnPrice(name)) + " at a fence" };
    }
    // a can of petrol pours into the car you are sitting in (city/fuel.js)
    if (row.fuel) return { id: "fuel", label: "Pour", hint: "+" + row.fuel + " L into your car" };
    if (row.value > 0) {
      const where = row.pelt ? "pawn / fence" : row.tag === "resource" ? "any counter" : "pawn shop";
      return { id: "sell", label: "Sell", hint: fmt$(pawnPrice(name)) + " at a " + where };
    }
    return null;
  }
  CBZ.itemVerb = verbOf;

  // the slot tooltip: name, count, what it IS, and what it is worth/does.
  CBZ.itemTip = function (name, row, count) {
    row = rowFor(name, row);
    const k = kindOf(name, row);
    const v = verbOf(name, row);
    let s = String(name) + (count > 1 ? "  x" + (count | 0) : "");
    const what = row && row.pristine ? "pristine hide"
      : k === "pelt" ? "pelt"
      : k === "meat" || k === "fillet" ? (row && row.wild ? "wild meat" : "meat")
      : k === "fish" ? "fresh catch"
      : (row && row.tag) || k;
    s += "\n" + what;
    if (v) s += "  ·  " + v.label + " — " + v.hint;
    return s;
  };

  // ============================================================
  //  7. USE — one dispatcher, and every branch is an EXISTING primitive.
  //  Nothing here writes hunger, hp, ammo or the wardrobe itself.
  // ============================================================
  CBZ.cityUseItem = function (name) {
    const E = CBZ.cityEcon; if (!E || !name) return false;
    const row = E.ITEMS && E.ITEMS[name];
    const v = verbOf(name, row);
    if (!v || !(E.count(name) > 0)) return false;
    const note = (m, s) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(m, s || 1.6); };
    switch (v.id) {
      case "eat":
        return CBZ.cityEat ? !!CBZ.cityEat(name) : false;
      case "open":
        if (!E.take(name, 1)) return false;
        E.add(row.opens[0], row.opens[1]);
        if (CBZ.sfx) CBZ.sfx("pickup");
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
        return true;
      case "map":
        CBZ.fullMap.open();
        return true;
      case "equip":
        if (CBZ.cityGiveWeapon) { CBZ.cityGiveWeapon(name); return true; }
        return false;
      case "throw":
        if (CBZ.cityThrowFromInventory) { CBZ.cityThrowFromInventory(); return true; }
        return false;
      case "bandage": {
        // hands on the hole for a few seconds (systems/vitals.js): the roll is
        // spent when the wrap is finished, not when it is started. Nothing
        // open: nothing happens (the roll stays in your pocket).
        const P = CBZ.player, V = CBZ.vitals;
        if (!P || !V || P.dead) return false;
        if (V.bandaging(P) >= 0) return false;
        return !!V.bandage(P);
      }
      case "heal": {
        const P = CBZ.player; if (!P) return false;
        const V = CBZ.vitals;
        if ((P.hp || 0) >= (P.maxHp || 100) && !(V && (V.bleeding(P) || V.blood(P) < 0.95))) return false;
        if (!E.take(name, 1)) return false;
        P.hp = Math.min(P.maxHp || 100, (P.hp || 0) + healOf(row));
        if (CBZ.cityHealWounds) { try { CBZ.cityHealWounds(); } catch (e) {} }
        if (CBZ.sfx) CBZ.sfx("pickup");
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
        return true;
      }
      case "armor": {
        const P = CBZ.player; if (!P) return false;
        const kit = row.kit || "softVest";
        if (!CBZ.cityEquipArmor || !CBZ.cityArmorUpgrade?.(kit)) {
          note("Keep this vest as a spare.");
          return false;
        }
        if (!E.take(name, 1)) return false;
        if (!CBZ.cityEquipArmor(kit)) { E.add(name, 1); return false; }
        if (CBZ.sfx) CBZ.sfx("equip");
        note("Vest on · " + Math.round(P._armor) + " armor");
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
        return true;
      }
      case "ammo": {
        if (row.rounds && CBZ.cityAddAmmo) {
          if (!E.take(name, 1)) return false;
          CBZ.cityAddAmmo(row.rounds);
          if (CBZ.sfx) CBZ.sfx("reload");
          note("+" + row.rounds + " rounds.");
          return true;
        }
        note("Rearm at your aircraft.");
        return false;
      }
      case "wear":
        // hides route to the pelt hood/mantle (toggle) BEFORE the clothing
        // wardrobe — peltWearItem answers true only for hide rows, so shirts
        // and chains fall through to outfits.js untouched.
        if (CBZ.peltWearItem && CBZ.peltWearItem(name)) return true;
        if (row.visualId && CBZ.cityWear && CBZ.cityGrantItem?.(row.visualId)) return !!CBZ.cityWear(row.visualId);
        if (E.equip && E.equip(name)) { note("Wearing " + name + "."); return true; }
        return false;
      case "fuel": {
        const P = CBZ.player, car = P && P.driving ? P._vehicle || P._aircraft : null;
        if (!car || !CBZ.fuelPour) { note("Get in the car first, then pour the can in."); return false; }
        if (P._aircraft && !car.onGround) { note("Land first, then pour the can in."); return false; }
        const f = P._aircraft ? CBZ.aircraftFuel(car) : CBZ.vehicleFuel ? CBZ.vehicleFuel(car) : null;
        if (f && f.frac >= 0.999) { note("The tank's already full."); return false; }
        if (!E.take(name, 1)) return false;
        const got = CBZ.fuelPour(car, row.fuel || 10);
        note("Poured " + Math.round(got) + " L into the tank.");
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
        return true;
      }
      case "fly":
        return !!(CBZ.quad && CBZ.quad.fly(name));
      case "worn":
        return !!(CBZ.cityJump && CBZ.cityJump.wear(name));
      case "place":
        if (CBZ.cityInventory && CBZ.cityInventory.placeChest) return !!CBZ.cityInventory.placeChest({});
        return false;
      case "feed": {
        const animal = CBZ.animalFeedTarget?.(name);
        if (animal && CBZ.animalFeed) return CBZ.animalFeed(animal, name);
        note("Face a nearby animal that eats " + name + ".");
        return false;
      }
      case "deal":
        note("Sell " + name + " to a dealer, not for using.", 1.4);
        return false;
      case "sell":
        note(name + " fences for " + fmt$(pawnPrice(name)) + " · take it to a pawn shop.", 2);
        return false;
      default: return false;
    }
  };

  // ============================================================
  //  8. CSS — one style block, self-mounted, shared by every consumer.
  // ============================================================
  CBZ.itemIconCss = function () {
    if (typeof document === "undefined" || !document.head || document.getElementById("itemIcnCss")) return;
    const st = document.createElement("style");
    st.id = "itemIcnCss";
    st.textContent =
      // Every icon is a SQUARE photograph now, so the sizes below are the only
      // sizes: the gun's old 42x28 letterbox is gone, which is half of what the
      // owner was seeing (a wide chip beside square ones reads as two systems
      // even when both are good). `.px` re-arms nearest-neighbour ONLY for the
      // 12x12 sprite degrade — a photograph must be smoothed.
      ".itemIcn{display:block;image-rendering:auto;pointer-events:none;object-fit:contain;" +
      "width:30px;height:30px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.7))}" +
      ".itemIcn.px{image-rendering:pixelated;image-rendering:crisp-edges}" +
      ".itemIcn.lg{width:34px;height:34px}" +
      ".itemIcn.md{width:28px;height:28px}" +
      ".itemIcn.sm{width:22px;height:22px}" +
      ".itemIcn.xs{width:18px;height:18px}" +
      ".itemIcn.rar-pristine{filter:drop-shadow(0 0 3px rgba(180,226,255,.85)) drop-shadow(0 1px 1px rgba(0,0,0,.6))}" +
      ".itemIcn.rar-legend{filter:drop-shadow(0 0 4px rgba(255,196,74,.95)) drop-shadow(0 1px 1px rgba(0,0,0,.6))}" +
      // the two drag-cursor ghosts are fixed-size boxes that used to hold an
      // inline glyph; a block <img> needs centring inside them.
      "#invCursor .itemIcn{margin:11px auto}#ci2Cursor .itemIcn{margin:0 auto}";
    document.head.appendChild(st);
  };
  if (typeof document !== "undefined" && document.head) CBZ.itemIconCss();

  // ============================================================
  //  9. RATCHETS — `generic` is the count of catalog rows that still fall to
  //  the parcel, i.e. items the game cannot say anything about. It is
  //  STRUCTURALLY 0 while every row carries a tag; `inert` is the stat-fiction
  //  count (an item you own that answers to no verb at all). Both may only
  //  ever go DOWN. `items`/`iconed`/`verbed` print beside them so a "fix"
  //  that just registers fewer items cannot pass.
  //
  //  The rendered pass adds three. `assetless` — catalog rows city/itemassets.js
  //  cannot build a real object for — is the owner's law made countable ("if it
  //  isn't an asset that can be shrunk, why is it a thing that can be an icon")
  //  and is STRUCTURALLY 0, because the registry covers every kind the
  //  classifier can return. `rendered` counts photographs actually taken this
  //  session and `spriteFallback` counts the ones GL refused — that second one
  //  is REPORTED, never pinned: it is nonzero only on a machine with no working
  //  WebGL, where falling back to sprites is the correct outcome, not a
  //  regression. It reads 0 on any machine that can run the game at all.
  // ============================================================
  CBZ.itemIconAudit = function () {
    const IT = (CBZ.cityEcon && CBZ.cityEcon.ITEMS) || {};
    let items = 0, iconed = 0, generic = 0;
    const kinds = {}, genericNames = [];
    for (const n in IT) {
      items++;
      const k = kindOf(n, IT[n]);
      kinds[k] = (kinds[k] | 0) + 1;
      if (k === GENERIC) { generic++; if (genericNames.length < 20) genericNames.push(n); }
      else iconed++;
    }
    // rendered / failed are read off the photo cache, NOT forced — an audit
    // that bakes 130 PNGs to count them would be the measurement changing the
    // thing measured (and would stall whoever ran it).
    let rendered = 0, failed = 0;
    for (const k in rcache) { if (rcache[k]) rendered++; else failed++; }
    const A = CBZ.itemAssetAudit ? CBZ.itemAssetAudit() : null;
    // the prison's pockets (systems/economy.js) + the smokes themselves: the
    // owner's cube. prisonGeneric must be 0.
    const PI = (CBZ.econ && CBZ.econ.ITEMS) || {};
    const prisonKinds = { Cigarettes: kindOf("Cigarettes", null) };
    let prisonGeneric = 0;
    for (const n in PI) { const k = kindOf(n, PI[n]); prisonKinds[n] = k; if (k === GENERIC) prisonGeneric++; }
    return {
      items, iconed, generic, genericNames, kinds, prisonKinds, prisonGeneric,
      sprites: Object.keys(ART).length, baked: Object.keys(cache).length,
      rendered: rendered,
      spriteFallback: failed + (rendersOn() ? 0 : items),
      assetless: A ? A.assetless : items,
      assetlessNames: A ? A.assetlessNames : null,
      assets: A ? A.builders : 0,
      gl: !rendersOn() ? "off" : glDead ? "failed" : R3 ? "on" : "idle",
      mode: rendersOn() ? "rendered" : BAKED ? "baked" : "sprite",
      bakedIcons: BAKED ? Object.keys(BAKED).length : 0,
    };
  };
  CBZ.itemVerbAudit = function () {
    const IT = (CBZ.cityEcon && CBZ.cityEcon.ITEMS) || {};
    let items = 0, verbed = 0, inert = 0, sellOnly = 0;
    const verbs = {}, inertNames = [];
    for (const n in IT) {
      items++;
      const v = verbOf(n, IT[n]);
      if (v) {
        verbed++;
        verbs[v.id] = (verbs[v.id] | 0) + 1;
        // "sell" is a REAL verb (a pelt's whole point is the fence) but it is
        // the WEAKEST one: an item whose only answer is "a shop gives you money
        // for it" is the closest this catalog gets to inert. Tracked separately
        // so growing the loot table can never hide a genuinely dead item.
        if (v.id === "sell") sellOnly++;
      } else { inert++; if (inertNames.length < 20) inertNames.push(n); }
    }
    return { items, verbed, inert, inertNames, sellOnly, verbs };
  };
})();

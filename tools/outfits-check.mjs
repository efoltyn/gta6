#!/usr/bin/env node
/* tools/outfits-check.mjs: WHO WEARS WHAT, held to it (pure node, no browser).

   The clothes of a role are decided once (city/outfits.js) and everybody reads
   them there; what hangs over them is entities/wornkit.js, what the life did to
   the body character.js charGroom. This holds:
     the homeless   every door into that life gives one of its looks, no minor ever,
                    and a body that becomes somebody else gets itself back;
     the cost       a role's hanging clothes are a few shapes for every body in the
                    city, not one a person, and one part a person;
     the cloth      finite, off the ground, outside the body it hangs on.

     node tools/outfits-check.mjs */
import { readFileSync } from "node:fs";
import { loadPeople, lookFor } from "./rig-render.mjs";

const { CBZ, THREE } = loadPeople(["src/core/matrixskip.js", "src/entities/moves.js", "src/entities/gait.js", "src/entities/eyewear.js", "src/entities/combatkit.js", "src/entities/poses.js", "src/city/itemassets.js", "src/city/carryitems.js"]);
let ok = 0, bad = 0;
const say = (good, what, more) => { if (good) ok++; else { bad++; console.log("BAD   " + what + (more ? ": " + more : "")); } };
const body = (who, extra) => CBZ.makeCharacter(Object.assign(lookFor(who, 0, "long"), extra));
const dress = (ch, rec) => CBZ.cityRecolorRig(ch, rec.colors, rec);
const shown = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
// what of a look hangs over the clothes (a shirt worn out is the shirt itself, longer)
const hung = (r) => (r.worn || "").split("+").map((k) => k.split("@")[0]).filter((k) => k && !/^(hem|longhem|tails|checktails)$/.test(k));
// (what he wears hangs on him as one piece with his collar and his belt)
const wears = (ch, kind) => !!ch._wornKit && String(ch._wornKit.userData.kind).split("+").some((k) => k.split("@")[0] === kind);
const parts = (ch) => { let n = 0; ch.group.traverse((o) => { if (o.isMesh && shown(o)) n++; }); return n; };

// ---- the homeless ---------------------------------------------------------------
{
  const looks = new Map();
  for (let s = 1; s < 900; s++) for (const sex of ["m", "f"]) for (const spec of [{ archetype: "vagrant", job: "panhandling" }, { archetype: "vagrant", job: null }]) {
    const r = CBZ.cityOutfitFor(Object.assign({ seed: s, sex, band: "adult", age: 40 }, spec));
    if (!r || r.id !== "homeless" || !r.worn || !r.groom) { say(false, "a homeless person is dressed as one", JSON.stringify(spec) + " -> " + (r && r.id)); break; }
    looks.set(r.worn, (looks.get(r.worn) || 0) + 1);
    if (sex === "f" && r.groom.beard) say(false, "a woman has no beard");
  }
  say(looks.size >= 10, "ten different people and more", [...looks.keys()].join(" "));
  for (const [k, n] of looks) say(n > 3596 * 0.4 / looks.size, "no look is rare: " + k, String(n));
  for (const band of ["baby", "toddler", "child", "preteen", "teen"]) for (let s = 1; s < 60; s++) { const r = CBZ.cityOutfitFor({ seed: s, band, age: 9, archetype: "vagrant", job: "panhandling" }); if (r && (r.id === "homeless" || r.worn || r.groom)) { say(false, "no child sleeps rough", band); break; } }
  const kid = body("9"); CBZ.wornKit.wear(kid, "ropecoat"); say(!kid._wornKit, "a child wears no kit");

  // one body, there and back
  for (const who of ["m:average", "f:slim"]) {
    const ch = body(who), s = ch.skinSlots, F = ch.face, was = { hair: s.hair[0].geometry, hm: s.hair[0].material, brow: F.brow.material, eye: F.eyeL.material, head: ch.head.geometry, teeth: ch.mouthIn.teethUp.geometry, n: parts(ch) };
    const rec = [1, 15, 22, 36, 141].map((q) => CBZ.cityOutfitFor({ seed: q, sex: who[0], band: "adult", archetype: "vagrant" }));
    for (const r of rec) {
      dress(ch, r);
      say(ch._wornKit && ch._wornKit.parent === ch.body && ch.stoop > 0.1, who + " in " + r.worn + ": kit on, bent over");
      say(ch.head.geometry !== was.head && ch.mouthIn.teethUp.geometry !== was.teeth && F.eyeL.material !== was.eye, who + " in " + r.worn + ": the face has lived");
      say(who[0] === "f" ? !(s.beard[0] && s.beard[0].visible) : s.beard[0] && s.beard[0].visible && s.beard[0].geometry.attributes.position.count > 400, who + " in " + r.worn + ": the beard");
      say(parts(ch) - was.n <= 7, who + " in " + r.worn + ": parts", was.n + " -> " + parts(ch));
      CBZ.human.facePose(ch, { open: 0.04 }); say(ch.mouthIn.teethUp.visible, "the mouth opens"); CBZ.human.facePose(ch, null);
      // the far tier wears the same face, and comes back to it
      const near = ch.head.geometry; CBZ.human.faceLod(ch, false); say(ch.head.geometry !== near, "a far head"); CBZ.human.faceLod(ch, true); say(ch.head.geometry === near, who + " in " + r.worn + ": near again, the same face");
    }
    CBZ.charGroom(ch, null); dress(ch, { id: "x", colors: { torso: 0x334455, arms: 0x334455, legs: 0x222222, collar: 0x334455, shoes: 0x2b2b2b } });
    say(!ch._wornKit && !ch.stoop && !ch.limp && s.hair[0].geometry === was.hair && s.hair[0].material === was.hm && F.brow.material === was.brow && F.eyeL.material === was.eye && ch.head.geometry === was.head && ch.mouthIn.teethUp.geometry === was.teeth && !(s.beard[0] && s.beard[0].visible), who + ": somebody else again, nothing left on him");
    say(!(ch._hw && ch._hw.active), who + ": the hat went with it");
  }
}

// ---- the crews --------------------------------------------------------------------
{
  say(CBZ.CITY && CBZ.CITY.gangs && CBZ.CITY.gangs.length >= 13, "the city's own crews (config.js)");
  const atlases = new Set(), shapes = new Set();
  for (const d of CBZ.CITY.gangs) {
    const recs = new Map();
    for (let s = 1; s < 80; s++) { const r = CBZ.cityOutfitFor({ seed: s, sex: s & 1 ? "m" : "f", band: "adult", age: 30, gang: d.id, job: "gang member" }); recs.set(r.worn + "|" + r.colors.cut + "|" + r.colors.torso + "|" + r.hat, r); if (r.id !== "gang:" + d.id || r.gang !== d.id || !r.tier) say(false, d.id + ": the record says whose it is", r.id); }
    const boss = CBZ.cityOutfitFor({ seed: 3, sex: "m", band: "adult", age: 50, gang: d.id, job: "gang boss" });
    say(recs.size >= 3 && recs.size <= 8, d.id + ": a few cuts each", String(recs.size));
    say(boss && boss.gang === d.id && hung(boss).includes("furcoat") !== ["angels", "vipers", "brand"].includes(d.id), d.id + ": a boss you can point at");
    for (const r of [...recs.values(), boss]) {
      const hexes = [r.colors.torso, r.colors.collar, r.colors.legs, r.colors.accent, r.colors.shoes, r.wornHex, r.capColor, r.capAccent, r.colors.gloves].filter((h) => h !== undefined);
      say(hexes.every((h) => typeof h === "number" && isFinite(h)), d.id + ": every colour is a colour", JSON.stringify(hexes));
      const ch = body("m:average"), n0 = parts(ch); dress(ch, r);
      say(/^(crew|trade)\|/.test(ch._clothesKey || ""), d.id + ": painted", ch._clothesKey); atlases.add(ch._clothesKey); shapes.add((r.colors.cut || "") + "/" + (r.worn || "-") + "/" + (r.hat || (r.rag === false ? "bare" : "rag")));
      say(hung(r).every((k) => ch._wornKit && ch._wornKit.visible && ch._wornKit.userData.kind.includes(k)), d.id + ": what stands off him is on", r.worn + " / " + (ch._wornKit && ch._wornKit.userData.kind)); say(parts(ch) - n0 <= 9, d.id + ": parts", n0 + " -> " + parts(ch));
      if (r.wornHex != null && ch._wornKit && ch._wornKit.userData.kind === r.worn && CBZ.wornKit.KINDS[r.worn].tint) say(ch._wornKit.material.color.getHex() === r.wornHex, d.id + ": in its own colour");
      const seen = [r.colors.torso, r.colors.accent, r.colors.legs, r.capColor, r.wornHex, r.colors.collar, r.capAccent];
      say(seen.includes(d.color) || seen.includes(d.accent) || d.id === "angels", d.id + ": wears the crew's colour");
    }
    for (const band of ["child", "teen"]) { const k = CBZ.cityOutfitFor({ seed: 5, band, age: 12, gang: d.id }); if (k && (k.gang || k.worn)) say(false, "no child in a crew's colours", band); }
  }
  // yours: one record whose colour you pick, a hoodie in it
  { const ch = body("m:average"); dress(ch, { id: "gang:player", gang: "player", tier: "gang", colors: { torso: 0x7ed957, arms: 0x7ed957, legs: 0x23262c, collar: 0x141820, shoes: 0x191b20 } }); say(ch._clothesKey && ch._clothesKey.startsWith("crew|hoodie|"), "your own crew has a cut", ch._clothesKey); }
  say(shapes.size >= 22, "crews are told apart by shape", String(shapes.size));
  // which of the cuts: dealt as peds.js makePed deals it (its own line, read out of the file), off skins and names of the street
  { const src = readFileSync(new URL("../src/city/peds.js", import.meta.url), "utf8"), line = (src.match(/let fitSeed = [^\n]*/) || [""])[0], list = (n) => { const m = src.match(new RegExp("const " + n + " = (\\[[^\\]]*\\])")); return m ? (0, eval)(m[1]) : []; };
    const skins = list("SKIN"), first = list("FIRST_M").concat(list("FIRST_F")), last = list("SURNAMES"); say(line && skins.length > 5 && first.length > 20 && last.length > 10, "makePed's seed is found in peds.js");
    const seed = new Function("castSkin", "outfit", "nm", line + "; return fitSeed;");
    for (const d of CBZ.CITY.gangs) { let one = 0, n = 0, alike = 0, five = []; for (let i = 0; i < 900; i++) { const nm = first[(i * 7) % first.length] + " " + last[(i * 5 + (i / 17 | 0)) % last.length], r = CBZ.cityOutfitFor({ seed: seed(skins[(i * 3 + (i / 11 | 0)) % skins.length], d.color, nm), sex: i % 2 ? "m" : "f", band: "adult", age: 25, gang: d.id, job: "gang member" }); const k = JSON.stringify([r.colors, r.worn || 0, r.wornHex || 0, r.hat || 0, r.rag || 0, !!r.kit]); if (i === 0) five.first = k; const c = k === five.first ? 1 : 0; one += c; n++; five.push(c); if (five.length === 5) { const t = five.reduce((a, b) => a + b, 0); if (t === 0 || t === 5) alike++; five.length = 0; } }
      const two = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((q) => { const r = CBZ.cityOutfitFor({ seed: q, sex: "m", band: "adult", age: 25, gang: d.id, job: "gang member" }); return JSON.stringify([r.colors, r.worn || 0, r.wornHex || 0, r.hat || 0, r.rag || 0, !!r.kit]); })).size;
      if (process.env.SPLIT) console.log("  " + d.id + ": " + one + " of " + n + " in the first cut, " + alike + " of 180 fives all alike, " + two + " cuts"); say(one > n * 0.06 && one < n * 0.6, d.id + ": every cut is worn", one + " of " + n); } }
  console.log("  crews: " + shapes.size + " silhouettes, " + atlases.size + " painted atlases");
}

// ---- the militants -----------------------------------------------------------------
{
  const recs = new Map(), lum = (h) => 0.3 * (h >> 16 & 255) + 0.59 * (h >> 8 & 255) + 0.11 * (h & 255);
  for (let s = 1; s < 500; s++) for (const spec of [{ archetype: "militant" }, { job: "militant" }, { job: "insurgent" }]) { const r = CBZ.cityOutfitFor(Object.assign({ seed: s, sex: "m", band: "adult", age: 30 }, spec)); if (!r || r.id !== "militant") { say(false, "a militant is dressed as one", JSON.stringify(spec) + " -> " + (r && r.id)); break; } recs.set(r, 1); }
  say(recs.size === 8, "eight of them", String(recs.size));
  const lead = CBZ.cityOutfitFor({ seed: 9, sex: "m", band: "adult", age: 60, archetype: "militant", job: "militant commander" }); say(lead && !recs.has(lead) && lead.hat === "beret", "and the man they listen to");
  for (const r of [...recs.keys(), lead]) {
    const ch = body("m:average"), n0 = parts(ch); dress(ch, r); say(ch._clothesKey && ch._clothesKey.startsWith("militant|"), "painted", ch._clothesKey); say(ch._wornKit && ch._wornKit.userData.kind === r.worn, r.worn + " is on him"); say(parts(ch) - n0 <= 7, r.worn + "/" + r.hat + ": parts", n0 + " -> " + parts(ch));
    say(!r.cop && !r.gang && !r.nation && typeof r.kit !== "string", "nobody's army");
  }
  // seen in headlights: something pale on every one of the men (the kit's own cloth and brass counts)
  for (const r of recs.keys()) { const g = CBZ.wornKit.geometry(body("m:average"), r.worn), c = g.attributes.color; let pale = Math.max(lum(r.colors.torso), lum(r.capColor), lum(r.colors.legs)), k = 0; for (let i = 0; i < c.count; i++) if (0.3 * c.getX(i) + 0.59 * c.getY(i) + 0.11 * c.getZ(i) > 0.5) k++; say(pale > 100 || k > 60, r.worn + "/" + r.hat + " takes the light", pale.toFixed(0) + ", " + k); }
  for (const band of ["child", "preteen", "teen"]) for (let s = 1; s < 40; s++) { const r = CBZ.cityOutfitFor({ seed: s, band, age: 13, archetype: "militant", job: "militant" }); if (r && (r.id === "militant" || r.worn)) { say(false, "no child is a militant", band); break; } }
}

// ---- the stage --------------------------------------------------------------------
{
  for (const [sex, want] of [["f", 9], ["m", 3]]) {
    const recs = new Set(); for (let s = 1; s < 400; s++) for (const spec of [{ job: "dancer" }, { archetype: "dancer" }, { job: "showgirl" }]) { const r = CBZ.cityOutfitFor(Object.assign({ seed: s, sex, band: "adult", age: 27 }, spec)); if (!r || r.id !== "stage") { say(false, "a dancer is dressed for the stage", JSON.stringify(spec) + " -> " + (r && r.id)); break; } recs.add(r); }
    say(recs.size === want, "costumes, " + sex, String(recs.size));
    for (const r of recs) {
      const ch = body(sex + ":average"), n0 = parts(ch), skin = ch.skinTone; dress(ch, r);
      say(ch._clothesKey && ch._clothesKey.startsWith("stage|"), "painted", ch._clothesKey); say(parts(ch) - n0 <= 8, r.colors.cut + ": parts", n0 + " -> " + parts(ch));
      // a costume, not undress: the trunk, the hips and the legs are cloth on everybody
      const s = ch.skinSlots, bare = (list) => (list || []).filter((m) => m.visible !== false && !m.material.map && m.material.color.getHex() === skin).length;
      say(!bare(s.torso) && !bare(s.pelvis) && !bare(s.legs) && !bare(s.legsLower), r.colors.cut + ": covered from the collar to the shoe");
      // and none of that cloth is the colour of her
      const near = (h) => Math.hypot((h >> 16 & 255) - (skin >> 16 & 255), (h >> 8 & 255) - (skin >> 8 & 255), (h & 255) - (skin & 255)); say(near(r.colors.torso) > 40 && near(r.colors.legs) > 40, r.colors.cut + ": seen to be cloth");
    }
  }
  for (const band of ["child", "preteen", "teen"]) for (let s = 1; s < 60; s++) { const r = CBZ.cityOutfitFor({ seed: s, sex: "f", band, age: 14, archetype: "dancer", job: "dancer" }); if (r && (r.id === "stage" || r.worn)) { say(false, "adults only on the stage", band); break; } }
}

// ---- the law, the army, the trades ------------------------------------------------
{
  const of = (o) => CBZ.cityOutfitFor(Object.assign({ seed: 5, sex: "m", band: "adult", age: 40 }, o)), cat = CBZ.cityOutfitCatalog();
  // six rungs, six looks, and a man with no rank is the patrolman he was
  const ranks = [undefined, "corporal", "sergeant", "lieutenant", "captain", "chief"], seen = new Map();
  for (const rank of ranks) { const r = of({ kind: "cop", cop: true, rank }), ch = body("m:average"); dress(ch, r); say(r.cop && r.id === "police", "a " + (rank || "patrolman") + " is the police"); seen.set(ch._clothesKey + "|" + r.hat, rank); say(r === of({ kind: "cop", cop: true, rank }), "one record a rank"); }
  say(seen.size === 6, "every rung can be told", [...seen.keys()].join("  ")); say(of({ cop: true }) === cat.police && of({ cop: true, swat: true, rank: "sergeant" }) === cat.swat, "patrol and SWAT are the catalogue's own");
  for (const how of [{ kind: "cop", cop: true, job: "sheriff's deputy" }, { cop: true, job: "sheriff", rank: "sergeant" }, { job: "sheriff's deputy" }]) say(of(how) === cat.sheriff, "a county man is in khaki, sworn in or not", JSON.stringify(how) + " -> " + (of(how) || {}).id);
  { const p = { kind: "cop", char: body("m:average"), name: "Hank Reyes", gender: "m" }; CBZ.cityRedressPed(p); const blue = p.char._clothesKey; p.job = "sheriff's deputy"; CBZ.cityRedressPed(p); say(p.char._clothesKey !== blue && p._castFit === "sheriff", "an officer who is given a county changes for it", blue + " -> " + p.char._clothesKey); }
  for (const [job, worn] of [["traffic police", "hivest"], ["riot police", "riotgear"]]) for (const how of [{ cop: true, job }, { job }]) { const r = of(how); say(r && r.worn === worn && r.cop, job + " " + (how.cop ? "as a cop" : "by his job"), r && r.worn); }
  // the army by the job
  for (const [job, want] of [["soldier", "rifleman"], ["medic", "medic"], ["machine gunner", "gunner"], ["sniper", "marksman"], ["lieutenant", "officer"]]) { const r = of({ archetype: "military", job }); say(r && r.kit === want, "army " + job, r && r.kit); }
  say(of({ archetype: "military", job: "military general" }).uniform === "general" && of({ archetype: "military", job: "military police" }).hat === "beret" && of({ archetype: "military", job: "fighter pilot" }).name === "Flight Suit" && of({ archetype: "military", job: "motor pool mechanic" }).colors.torso === 0x4a5238, "a general, a gate, a pilot and a motor pool");
  // the trades: what he works with is on him, and it is on nobody else's hip afterwards
  const want = { chef: "apron", vendor: "bibapron", waiter: "apron", construction: "toolbelt", coveralls: "toolbelt", scrubs: "steth", doctor: "labcoat", ems: "medbag", firefighter: "airtank", mailman: "satchel", office: "pass", teller: "pass", housekeeping: "apron" };
  for (const id in want) { const ch = body(id === "scrubs" ? "f:average" : "m:average"), n0 = parts(ch), r = cat[id]; dress(ch, r); say(wears(ch, want[id]), id + " wears his " + want[id]); say(!r.hat || r.cap, id + ": a named hat is worn"); say(parts(ch) - n0 <= 7, id + ": parts", n0 + " -> " + parts(ch)); dress(ch, cat.police); say(!wears(ch, want[id]), id + ": and it comes off"); }
  say(of({ job: "bank teller" }) === cat.teller && of({ job: "line cook" }) === cat.chef && of({ job: "paramedic" }) === cat.ems, "asked for by the job");
}

// ---- the cloth, on every body, and how many shapes that is ----------------------
{
  const PH = ["m:average", "m:slim", "m:athletic", "m:muscular", "m:heavy", "f:average", "f:slim", "f:athletic", "f:curvy", "f:heavy"], AGES = [28, 55, 75];
  const bodies = []; for (const p of PH) for (const age of AGES) { try { bodies.push(body(p, { age })); } catch (e) { /* no such physique here */ } }
  for (const kind of Object.keys(CBZ.wornKit.KINDS)) {
    const sets = new Set(), own = new Set(); let worst = "";
    for (const ch of bodies) {
      const g = CBZ.wornKit.geometry(ch, kind), a = g.attributes.position; own.add(g);
      sets.add(g._cbzUnit ? g._cbzUnit.geo : g);
      let lo = 1e9, inside = 0, fin = true; const S = ch.torsoShape;
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i), y = a.getY(i), z = a.getZ(i); if (!isFinite(x + y + z)) fin = false; lo = Math.min(lo, y);
        if (y > S.hipY + 0.05 && y < S.shoulderY - 0.15) { const q = CBZ.bodySection.at(CBZ.bodySection.outline(ch, y), Math.atan2(x, z)); if (Math.hypot(x, z) < Math.hypot(q[0], q[1]) - 0.035) inside++; }
      }
      if (!fin) worst = "not a number"; else if (lo < 0.02) worst = "through the ground " + lo.toFixed(3); else if (inside / a.count > 0.02) worst = "inside the body: " + inside + " of " + a.count;
    }
    say(!worst, kind + " hangs outside every body", worst);
    say(sets.size <= Math.ceil(own.size * 0.9), kind + ": " + own.size + " shapes of body are drawn in " + sets.size + " sets");
    const tri = [...own][0].index.count / 3; say(tri < 2600, kind + ": light", tri + " triangles");
    console.log("  " + kind.padEnd(10) + own.size + " bodies, " + sets.size + " shapes, " + tri + " triangles");
  }
}
// ---- sitting down: a coat goes over the lap and comes back ------------------------
for (const [sex, spec] of [["m", { archetype: "vagrant", seed: 22 }], ["m", { archetype: "vagrant", seed: 141 }], ["m", { gang: "saints", job: "gang boss", seed: 2 }], ["f", { archetype: "vagrant", seed: 22 }]]) {
  const r = CBZ.cityOutfitFor(Object.assign({ sex, band: "adult", age: 40 }, spec)), ch = body(sex + ":average"); dress(ch, r); for (let i = 0; i < 20; i++) CBZ.animChar(ch, 0, 1 / 30);
  const up = ch._wornKit.geometry; ch.sitting = true; for (let i = 0; i < 60; i++) CBZ.animChar(ch, 0, 1 / 30); const down = ch._wornKit.geometry;
  say(down !== up && ch._wornKit.userData.seated === true, r.worn + ": sat down, the coat with him");
  // nothing of the cloth stands under the seat, where it went through chair and thigh
  const p = down.attributes.position, S = ch.torsoShape, low = S.hipY - ch.profile.legW * 1.1; let under = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) < low && p.getZ(i) < ch.profile.legUp * 0.8 && Math.abs(p.getX(i)) < S.thighOut) under++; say(under / p.count < 0.03, r.worn + ": nothing hangs through the seat", under + " of " + p.count);
  ch.sitting = false; for (let i = 0; i < 90; i++) CBZ.animChar(ch, 0, 1 / 30); say(ch._wornKit.geometry === up, r.worn + ": up again, it hangs");
}

console.log((bad ? "FAIL " : "PASS ") + ok + " of " + (ok + bad));
process.exit(bad ? 1 : 0);

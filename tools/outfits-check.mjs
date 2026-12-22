#!/usr/bin/env node
/* tools/outfits-check.mjs: WHO WEARS WHAT, held to it (pure node, no browser).

   The clothes of a role are decided once (city/outfits.js) and everybody reads
   them there; what hangs over them is entities/wornkit.js, what the life did to
   the body character.js charGroom. This holds:
     the homeless   every door into that life gives one of the five, no minor ever,
                    and a body that becomes somebody else gets itself back;
     the cost       a role's hanging clothes are a few shapes for every body in the
                    city, not one a person, and one part a person;
     the cloth      finite, off the ground, outside the body it hangs on.

     node tools/outfits-check.mjs */
import { loadPeople, lookFor } from "./rig-render.mjs";

const { CBZ, THREE } = loadPeople(["src/core/matrixskip.js", "src/entities/moves.js", "src/entities/gait.js", "src/entities/eyewear.js", "src/entities/combatkit.js", "src/entities/poses.js"]);
let ok = 0, bad = 0;
const say = (good, what, more) => { if (good) ok++; else { bad++; console.log("BAD   " + what + (more ? ": " + more : "")); } };
const body = (who, extra) => CBZ.makeCharacter(Object.assign(lookFor(who, 0, "long"), extra));
const dress = (ch, rec) => CBZ.cityRecolorRig(ch, rec.colors, rec);
const shown = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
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
  say(looks.size === 5, "five different people", [...looks.keys()].join(" "));
  for (const [k, n] of looks) say(n > 3596 * 0.12, "no look is rare: " + k, String(n));
  for (const band of ["baby", "toddler", "child", "preteen", "teen"]) for (let s = 1; s < 60; s++) { const r = CBZ.cityOutfitFor({ seed: s, band, age: 9, archetype: "vagrant", job: "panhandling" }); if (r && (r.id === "homeless" || r.worn || r.groom)) { say(false, "no child sleeps rough", band); break; } }
  const kid = body("9"); CBZ.wornKit.wear(kid, "ropecoat"); say(!kid._wornKit, "a child wears no kit");

  // one body, there and back
  for (const who of ["m:average", "f:slim"]) {
    const ch = body(who), s = ch.skinSlots, F = ch.face, was = { hair: s.hair[0].geometry, hm: s.hair[0].material, brow: F.brow.material, eye: F.eyeL.material, lip: F.mouth.material, head: ch.head.geometry, teeth: ch.mouthIn.teethUp.geometry, n: parts(ch) };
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
    say(!ch._wornKit && !ch.stoop && !ch.limp && s.hair[0].geometry === was.hair && s.hair[0].material === was.hm && F.brow.material === was.brow && F.eyeL.material === was.eye && F.mouth.material === was.lip && ch.head.geometry === was.head && ch.mouthIn.teethUp.geometry === was.teeth && !(s.beard[0] && s.beard[0].visible), who + ": somebody else again, nothing left on him");
    say(!(ch._hw && ch._hw.active), who + ": the hat went with it");
  }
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
    say(sets.size <= Math.ceil(own.size * 0.4), kind + ": " + own.size + " shapes of body are drawn in " + sets.size + " sets");
    const tri = [...own][0].index.count / 3; say(tri < 2600, kind + ": light", tri + " triangles");
    console.log("  " + kind.padEnd(10) + own.size + " bodies, " + sets.size + " shapes, " + tri + " triangles");
  }
}
console.log((bad ? "FAIL " : "PASS ") + ok + " of " + (ok + bad));
process.exit(bad ? 1 : 0);

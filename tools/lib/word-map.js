/* ============================================================
   tools/lib/word-map.js — EVERY WORD ONE CAN SAY TO EVERY KIND OF PERSON.

   Runs inside the game (a browser page or tools/lib/city-node.mjs): puts the
   player beside one person of each kind, in each state (standing, in the
   hands, out cold, dead, cuffed, under a gun), asks city/interactions.js what
   stands on the card and walks every word that leads to others. Returns
   { "<kind> / <state>": tree } where a tree is [{ id, label, kids? }].
   wordMap(CBZ, { kinds?: [name], states?: [name] })
============================================================ */
(function (root) {
  "use strict";
  function layersOf(p, held) {
    if (held) return { kind: "pedheld", layers: ["pedheld"], held: true };
    if (p.dead) return { kind: "corpse", layers: ["corpse"] };
    if (p.kind === "cop") return { kind: "cop", layers: ["ped:cop", "ped"] };
    if (p.vendor) return { kind: "vendor", layers: ["ped:vendor", "ped"] };
    return { kind: "ped", layers: ["ped:civ", "ped"] };
  }
  function candOf(p, o) { return Object.assign({ t: p, d: 1.4, base: 0, gunpoint: false, held: false, zone: null, src: {} }, layersOf(p, o && o.held), o && o.gunpoint ? { kind: "ped:gunpoint", gunpoint: true, layers: ["ped:civ", "ped"] } : null); }
  function walk(CBZ, t, list, depth, seen) {
    return list.map(function (v) {
      const o = v.opt || v, lab = typeof v.label === "function" ? v.label(t, CBZ.interactions.ctx()) : v.label;
      const e = { id: String(o.id || ""), label: String(lab == null ? "" : lab), key: v.key || "" };
      if (o.next && depth < 7) {
        let L = []; try { L = o.next(t, CBZ.interactions.ctx()) || []; } catch (x) { L = [{ id: "ERR", label: String(x && x.message) }]; }
        e.kids = walk(CBZ, t, L.filter(function (k) { return k && (!k.canShow || k.canShow(t)); }), depth + 1);
      }
      return e;
    });
  }
  // the card of one person as he stands there now
  function card(CBZ, p, o) {
    const P = CBZ.player.pos, was = { x: P.x, y: P.y, z: P.z }; let L = [];
    const near = !(o && o.stay);
    if (near) { P.x = p.pos.x + 1.0; P.z = p.pos.z + 1.0; P.y = p.pos.y || 0; }
    try { L = walk(CBZ, p, CBZ.interactions.listOf(candOf(p, o)), 0); } finally { if (near) { P.x = was.x; P.y = was.y; P.z = was.z; } }
    return L;
  }
  function print(tree, ind) {
    return tree.map(function (e) { return (ind || "") + (e.key ? "[" + e.key + "] " : "- ") + e.label + (e.kids ? "\n" + print(e.kids, (ind || "") + "    ") : ""); }).join("\n");
  }
  // every word with the way to it: [["Security", "Kill"], ...]
  function paths(tree, at) {
    let out = []; at = at || [];
    for (const e of tree) { const w = at.concat([e.label]); if (e.kids) out = out.concat(paths(e.kids, w)); else out.push({ id: e.id, path: w }); }
    return out;
  }
  /* WHAT NO CARD MAY BE (owner, 2026-12-29: "it gets dumb and repetitive"): a word that only means "the rest", the same deed
     twice, a deed more than two words away (a named trade three), more words than there is room for. -> [complaint] */
  const EMPTY = /^(?:more|other|others|security|get rough|orders|by force|end it|demand|(?:deal with|lean on|take|hurt|win over) (?:him|her))$/i;
  function faults(tree, o) {
    const out = [], P = paths(tree), seen = {}, names = {}, room = o && o.held ? 7 : o && o.service ? 6 : 5;
    (function heads(L, d) { for (const e of L) { if (EMPTY.test(e.label.trim())) out.push("empty word: " + e.label); if (!e.label.trim()) out.push("no word: " + e.id); if (e.kids) { if (!e.kids.length) out.push("leads nowhere: " + e.label); if (e.kids.length > 4) out.push(e.kids.length + " words behind " + e.label); heads(e.kids, d + 1); } } })(tree, 0);
    for (const p of P) {
      const w = p.path.join(" > "), last = p.path[p.path.length - 1].toLowerCase(), under = p.path.slice(0, -1).join(" > ");
      if (seen[p.id]) out.push("twice: " + seen[p.id] + " and " + w); seen[p.id] = w;
      if (names[last] && !/^(?:buy|yes|no|accept|reject)$/.test(last)) out.push("the same word twice: " + names[last] + " and " + w); names[last] = w;
      if (p.path.length > 3) out.push("too deep: " + w); if (last === "shoot") out.push("Shoot beside Kill: " + w); void under;
    }
    if (tree.length > room) out.push(tree.length + " words at once: " + tree.map((e) => e.label).join(", "));
    return out;
  }
  root.wordMap = { card: card, candOf: candOf, print: print, paths: paths, faults: faults };
})(typeof window !== "undefined" ? window : globalThis);

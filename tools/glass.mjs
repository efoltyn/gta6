#!/usr/bin/env node
/* ============================================================
   WHERE THINGS LIE ON A PHONE'S GLASS, WITHOUT A BROWSER.

   Reads the game's own style sheets (css/*.css, index.html, and the css the
   scripts write), puts the game's own elements through a small layout
   calculator for seven phone screens, and says what is off the glass, what
   lies on what, and what is too small for a thumb. Seconds, one process.

   ASK IT
     node tools/glass.mjs                       every state, every phone, worst first
     node tools/glass.mjs driving               only states with that word in the name
     node tools/glass.mjs driving --on side     only those phones
     node tools/glass.mjs driving --show        where everything lies: x,y,width,height
     node tools/glass.mjs --reach [px]          which buttons lie farther than that (260) from both lower corners
     node tools/glass.mjs driving --why "#tExit"   the rule behind each of its measures
     node tools/glass.mjs asks --css try.css    the same with a sheet of yours on top, to try a place before it is written
     node tools/glass.mjs --list                the states and the phones

   YOU ADD A BUTTON. Put it on the glass before you write the code; only what
   it touches is told:
     node tools/glass.mjs foot --add '<button class="tbtn" style="position:fixed;right:20px;bottom:240px">Horn</button>'
   or one whose css a script writes with cssText:
     node tools/glass.mjs foot --add src/city/gigs.js#cityGigBar
   When it is in the game, give it a line in ITEMS and a place in the STATES
   where it stands.

   THE NUMBER BEFORE A FAULT
     5 off the glass, or cut off where nothing scrolls
     4 a button on a button
     3 a word on a button, or a button in the notch or on the home bar
     2 a word on a word
     1 under 40 px

   WHAT IT DOES NOT KNOW: what a script measures and moves while the game
   runs, except the two it repeats here: systems/touch.js syncTouchFloor (in
   build) and systems/touch_layout.js (called as it is). Text is measured by
   an average width for each letter, good to about 5 in 100. Checked against
   a picture of the page: the round buttons, stick, radar and bar to the pixel.
============================================================ */
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = process.env.WT || join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = new Map();
const rd = (f) => { if (!FILE.has(f)) FILE.set(f, readFileSync(join(ROOT, f), "utf8")); return FILE.get(f); };

// ------------------------------------------------------------ the css
export function splitTop(s, ch) {
  const out = []; let d = 0, c = "", str = "";
  for (const k of s) {
    if (str) { if (k === str) str = ""; } else if (k === '"' || k === "'") str = k; else if (k === "(" || k === "[") d++; else if (k === ")" || k === "]") d--;
    if (k === ch && !d && !str) { out.push(c); c = ""; } else c += k;
  }
  out.push(c); return out;
}
const words = (s) => splitTop(s.replace(/\s+/g, " ").trim(), " ").filter(Boolean);
function decls(b) {
  const out = [];
  for (const q of splitTop(b, ";")) {
    const k = q.indexOf(":"); if (k < 0) continue;
    let v = q.slice(k + 1).trim(), n = q.slice(0, k).trim(); const imp = /!important\s*$/.test(v);
    v = v.replace(/!important\s*$/, "").trim(); if (!n.startsWith("--")) n = n.toLowerCase();
    for (const [a, x] of expand(n, v)) out.push([a, x, imp]);
  }
  return out;
}
// four sides and shorthands written out
function expand(k, v) {
  const four = () => { const p = words(v); return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]]; };
  if (k === "inset") return ["top", "right", "bottom", "left"].map((s, i) => [s, four()[i]]);
  if (k === "margin" || k === "padding") return ["top", "right", "bottom", "left"].map((s, i) => [k + "-" + s, four()[i]]);
  if (k === "padding-block") { const p = words(v); return [["padding-top", p[0]], ["padding-bottom", p[1] ?? p[0]]]; }
  if (k === "padding-inline") { const p = words(v); return [["padding-left", p[0]], ["padding-right", p[1] ?? p[0]]]; }
  if (k === "border") { const m = v.match(/([\d.]+)px/); return [["border-width", !m || /none/.test(v) ? "0px" : m[0]]]; }
  if (k === "gap" || k === "grid-gap") { const p = words(v); return [["row-gap", p[0]], ["column-gap", p[1] ?? p[0]]]; }
  if (k === "flex-flow") return words(v).map((w) => [/wrap/.test(w) ? "flex-wrap" : "flex-direction", w]);
  if (k === "font") {
    const out = [];
    for (const w of words(v)) {
      if (/^([1-9]00|bold|normal)$/.test(w)) out.push(["font-weight", w]);
      else { const [a, b] = splitTop(w, "/"); if (/^(\d|\.|clamp|calc|min|max)/.test(a)) { out.push(["font-size", a]); if (b) out.push(["line-height", b]); break; } }
    }
    return out;
  }
  return [[k, v]];
}
function parseSheet(t, out, from, med = []) {
  t = t.replace(/\/\*[\s\S]*?\*\//g, "");
  for (let i = 0; i < t.length;) {
    const a = t.indexOf("{", i); if (a < 0) break;
    const head = t.slice(i, a).split(";").pop().trim(); let d = 1, j = a + 1;
    while (j < t.length && d) { if (t[j] === "{") d++; else if (t[j] === "}") d--; j++; }
    const body = t.slice(a + 1, j - 1); i = j;
    if (/^@media/.test(head)) parseSheet(body, out, from, med.concat(head.slice(6).trim()));
    else if (/^@supports/.test(head)) parseSheet(body, out, from, med);
    else if (!/^@/.test(head)) { const dc = decls(body); for (const s of splitTop(head, ",")) if (s.trim()) out.push({ sel: s.trim(), decl: dc, med, order: out.length, from }); }
  }
}
// the css a script writes: its joined string literals that look like rules
const STR = String.raw`(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|` + "`(?:[^`\\\\]|\\\\.)*`)";
const LIT = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
const lits = (s) => { let o = ""; for (const p of s.matchAll(LIT)) o += (p[1] ?? p[2] ?? p[3]).replace(/\\(["'`])/g, "$1").replace(/\\n/g, "\n"); return o; };
const NOTE = String.raw`(?:\/\/[^\n]*\n\s*)*`;
const CHAIN = new RegExp(STR + String.raw`(?:\s*` + NOTE + String.raw`\+\s*` + NOTE + "(?:" + STR + String.raw`|[A-Za-z_.]+(?:\([^)]*\))?))*`, "g");
const ARR = new RegExp(String.raw`\[\s*` + NOTE + "(" + STR + String.raw`(?:\s*,\s*` + NOTE + STR + String.raw`)+)\s*,?\s*\]\.join\(["'](?:\\n)?["']\)`, "g");
function scriptCss(t) {
  const out = [];
  t = t.replace(ARR, (m, b) => JSON.stringify(lits(b)));
  for (const m of t.matchAll(CHAIN)) {
    if (!/\{[^{}]*:[^{}]*\}/.test(m[0])) continue;
    const s = lits(m[0]);
    if (/[#.\]\w)]\s*\{[^{}]*:/.test(s) && !/^\s*[{[]?\s*["\w]+\s*:/.test(s) && /[;}]/.test(s)) out.push(s);
  }
  return out;
}
let RULES = null; const SHEETS = [];
function rules() {
  if (RULES) return RULES;
  const out = RULES = [], html = rd("index.html");
  for (const m of html.matchAll(/<link[^>]*href="(css\/[^"?]+)[^>]*>|<style[^>]*>([\s\S]*?)<\/style>/g)) parseSheet(m[1] ? rd(m[1]) : m[2], out, m[1] || "index.html");
  for (const d of ["src/core", "src/systems", "src/city", "src/frontier", "src/entities"]) for (const f of readdirSync(join(ROOT, d)).sort()) {
    if (!f.endsWith(".js") || !html.includes(d + "/" + f)) continue;
    const t = rd(d + "/" + f); if (!/["'<]style["'>]/.test(t)) continue;
    for (const s of scriptCss(t)) parseSheet(s, out, f);
  }
  for (const t of SHEETS) parseSheet(t, out, "your sheet");
  for (const r of out) { r.sp = weight(r.sel); r.dead = /::|:(before|after|hover|active|focus|disabled|checked)/.test(r.sel); const p = parts(r.sel); r.key = p.length ? (p[p.length - 1][1].replace(/:(not|is|where)\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\]/g, "").match(/#[\w-]+/) || p[p.length - 1][1].replace(/:(not|is|where)\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\]/g, "").match(/\.[\w-]+/) || p[p.length - 1][1].match(/^[a-z][\w-]*/i) || ["*"])[0] : "*"; if (/^[a-z]/i.test(r.key)) r.key = r.key.toLowerCase(); }
  return out;
}

// ------------------------------------------------------------ the elements
const VOID = /^(img|br|input|canvas|hr|path|circle|rect|line)$/;
export function tree(html) {
  const root = { tag: "#", cls: [], kids: [], attr: {} }; let cur = root;
  const re = /<\/(\w+)>|<(\w+)((?:\s+[\w:-]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
  for (const m of html.matchAll(re)) {
    if (m[5] != null) { if (m[5].trim()) cur.kids.push({ text: m[5].replace(/\s+/g, " ").trim().replace(/&#?\w+;/g, "*"), up: cur, kids: [] }); continue; }
    if (m[1]) { if (cur.up && cur.tag === m[1].toLowerCase()) cur = cur.up; continue; }
    const attr = {}; for (const a of m[3].matchAll(/([\w:-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attr[a[1]] = a[2] ?? a[3] ?? a[4] ?? "";
    const e = { tag: m[2].toLowerCase(), id: attr.id || "", cls: (attr.class || "").split(/\s+/).filter(Boolean), attr, kids: [], up: cur, st: attr.style ? decls(attr.style) : [] };
    cur.kids.push(e); if (!m[4] && !VOID.test(e.tag)) cur = e;
  }
  return root;
}
const all = (root, f) => { const out = []; const go = (e) => { if (f(e)) out.push(e); e.kids.forEach(go); }; go(root); return out; };
export const q = (root, sel) => { const L = splitTop(sel, ",").map((s) => s.trim()); return all(root, (e) => e.tag && e.tag !== "#" && L.some((s) => match(e, s))); };
const words1 = (e) => { const t = []; const go = (x) => { if (x.text) t.push(x.text); x.kids.forEach(go); }; go(e); return t.join(" ").trim().replace(/^\d+$/, "a number"); };

// ------------------------------------------------------------ selectors
const PART = new Map();
function parts(sel) {
  let p = PART.get(sel); if (p) return p; p = []; let c = "", d = 0, comb = " ";
  const push = () => { if (c.trim()) { p.push([comb, c.trim()]); comb = " "; c = ""; } };
  for (const k of sel.replace(/\s*([>+~])\s*(?![^()]*\))/g, "$1")) {
    if (k === "(" || k === "[") d++; if (k === ")" || k === "]") d--;
    if (!d && /[\s>+~]/.test(k)) { push(); if (k !== " ") comb = k; } else c += k;
  }
  push(); PART.set(sel, p); return p;
}
const SIMPLE = /:has\(((?:[^()]|\([^()]*\))*)\)|:not\(([^()]*(?:\([^()]*\)[^()]*)*)\)|:(?:is|where)\(([^()]*)\)|::?([\w-]+)(\([^)]*\))?|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([~|^$*]?=)["']?([^\]"']*)["']?)?\]|^(\w+|\*)/g;
function simple(e, s) {
  let used = 0; const sibs = () => e.up.kids.filter((k) => k.tag);
  for (const m of s.matchAll(SIMPLE)) {
    used += m[0].length;
    if (m[1] != null) { if (!q({ tag: "#", kids: e.kids }, m[1]).length) return false; continue; } m.splice(1, 1);
    if (m[1] != null) { if (splitTop(m[1], ",").some((x) => match(e, x.trim()))) return false; }
    else if (m[2] != null) { if (!splitTop(m[2], ",").some((x) => match(e, x.trim()))) return false; }
    else if (m[3]) {
      if (m[3] === "first-child") { if (sibs()[0] !== e) return false; }
      else if (m[3] === "last-child") { if (sibs().pop() !== e) return false; }
      else if (m[3] === "root") { if (e.tag !== "html") return false; }
      else if (m[3] === "empty") { if (e.kids.length) return false; }
      else return false;
    }
    else if (m[5]) { if (e.id !== m[5]) return false; }
    else if (m[6]) { if (!e.cls.includes(m[6])) return false; }
    else if (m[7]) { const v = e.attr[m[7]]; if (v == null) return false; if (m[8] === "=" && v !== m[9]) return false; if (m[8] === "^=" && !v.startsWith(m[9])) return false; if (m[8] === "*=" && !v.includes(m[9])) return false; }
    else if (m[10] && m[10] !== "*" && e.tag !== m[10].toLowerCase()) return false;
  }
  return used === s.length;
}
export function match(e, sel) {
  const p = parts(sel);
  const go = (n, i) => {
    if (!n || !n.tag || !simple(n, p[i][1])) return false; if (!i) return true; const c = p[i][0];
    if (c === ">") return go(n.up, i - 1);
    if (c === "+" || c === "~") { const k = n.up.kids.filter((x) => x.tag), a = k.indexOf(n); if (c === "+") return a > 0 && go(k[a - 1], i - 1); for (let j = a - 1; j >= 0; j--) if (go(k[j], i - 1)) return true; return false; }
    for (let u = n.up; u; u = u.up) if (go(u, i - 1)) return true; return false;
  };
  return p.length ? go(e, p.length - 1) : false;
}
function weight(sel) {
  const t = sel.replace(/:not\(|:is\(/g, " ").replace(/:where\([^)]*\)/g, " ").replace(/\)/g, " ");
  const a = (t.match(/#[\w-]+/g) || []).length, b = (t.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  return a * 10000 + b * 100 + (t.replace(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|::?[\w-]+/g, " ").match(/\b[a-z]\w*/gi) || []).length;
}
function media(m, S) {
  return splitTop(m, ",").some((one) => {
    one = one.trim(); const neg = /^not /.test(one); if (neg) one = one.slice(4);
    const ok = one.split(/\s+and\s+/).every((c) => {
      c = c.trim(); if (/^(only )?(screen|all)$/.test(c)) return true;
      const k = c.match(/^\(\s*([\w-]+)\s*(?::\s*([^)]+))?\)$/); if (!k) return false; const v = (k[2] || "").trim(), n = parseFloat(v), [a, b] = v.split("/");
      switch (k[1]) {
        case "max-width": return S.w <= n; case "min-width": return S.w >= n; case "max-height": return S.h <= n; case "min-height": return S.h >= n;
        case "orientation": return (S.h >= S.w ? "portrait" : "landscape") === v; case "pointer": case "any-pointer": return v === "coarse"; case "hover": case "any-hover": return v === "none";
        case "prefers-reduced-motion": return v === "no-preference"; case "max-aspect-ratio": return S.w / S.h <= a / b; case "min-aspect-ratio": return S.w / S.h >= a / b; default: return false;
      }
    });
    return neg ? !ok : ok;
  });
}

// ------------------------------------------------------------ which rule wins
const INHERIT = ["font-size", "font-weight", "line-height", "letter-spacing", "visibility", "white-space", "text-align", "text-transform", "pointer-events"];
function indexOf(S) {
  if (S._idx) return S._idx; const ix = new Map(), ok = new Map();
  for (const r of rules()) { if (r.dead) continue; if (!r.med.every((m) => { if (!ok.has(m)) ok.set(m, media(m, S)); return ok.get(m); })) continue; if (!ix.has(r.key)) ix.set(r.key, []); ix.get(r.key).push(r); }
  Object.defineProperty(S, "_idx", { value: ix }); return ix;
}
const BIG = 1e6;
export function style(root, S) {
  const ix = indexOf(S); const EMPTY = [];
  const walk = (e, inh, vars) => {
    if (e.text != null) { e.cs = inh; e.fs = inh._fs; return; }
    const pick = {}; const put = (k, v, imp, sp, o, r) => { const c = pick[k], w = (imp ? 1e9 : 0) + sp; if (!c || w > c.w || (w === c.w && o >= c.o)) pick[k] = { v, w, o, r }; };
    if (e.hit == null) { e.hit = []; for (const k of ["*", e.tag, e.id ? "#" + e.id : "", ...e.cls.map((c) => "." + c)]) for (const r of ix.get(k) || EMPTY) if (match(e, r.sel)) e.hit.push(r); }
    if (e.tag === "h1") put("font-size", "2em", 0, -1, 0);
    for (const r of e.hit) for (const [k, v, imp] of r.decl) put(k, v, imp, r.sp, r.order, r);
    for (const [k, v, imp] of e.st) put(k, v, imp, BIG, 1e9, { sel: "its own style", from: "" });
    e.pick = pick;
    const cs = {}; for (const k of INHERIT) if (inh[k] != null) cs[k] = inh[k];
    const V = Object.create(vars); for (const k in pick) if (k.startsWith("--")) V[k] = pick[k].v;
    const sub = (v, n = 0) => {
      const i = v.lastIndexOf("var("); if (i < 0 || n > 12) return v; let d = 1, j = i + 4; while (d && j < v.length) { if (v[j] === "(") d++; if (v[j] === ")") d--; j++; }
      const [nm, ...fb] = splitTop(v.slice(i + 4, j - 1), ","); return sub(v.slice(0, i) + (V[nm.trim()] ?? (fb.length ? fb.join(",").trim() : "0px")) + v.slice(j), n + 1);
    };
    for (const k in pick) if (!k.startsWith("--")) { const v = sub(pick[k].v); if (v === "inherit") { if (inh[k] != null) cs[k] = inh[k]; } else cs[k] = v; }
    if (e.tag === "button" && !pick["font-size"]) cs["font-size"] = "13.33px"; if (e.tag === "button" && !pick["text-align"]) cs["text-align"] = "center";
    if (e.attr.hidden != null && !pick.display) cs.display = "none"; if (e.up.tag === "details" && e.up.attr.open == null && e.tag !== "summary") cs.display = "none";
    e.fs = pick["font-size"] || e.tag === "button" ? len(cs["font-size"], inh._fs, S, inh._fs) || inh._fs : inh._fs; cs._fs = e.fs; e.cs = cs;
    for (const k of e.kids) walk(k, cs, V);
  };
  walk(root.kids[0], { _fs: 16 }, {}); return root;
}

// ------------------------------------------------------------ lengths
const LEN = new Map(), UNIT = { vh: "H/100", svh: "H/100", dvh: "H/100", lvh: "H/100", vw: "W/100", svw: "W/100", dvw: "W/100", vmin: "Math.min(W,H)/100", vmax: "Math.max(W,H)/100", em: "f", rem: "16", "%": "b/100", px: "1", s: "1", deg: "1" };
export function len(v, base, S, fs) {
  if (v == null) return null; let f = LEN.get(v);
  if (f === undefined) {
    let t = String(v).trim();
    if (/^(auto|none|normal|max-content|min-content|fit-content|initial|unset|)$/.test(t)) f = null;
    else {
      t = t.replace(/env\(\s*safe-area-inset-(\w+)[^)]*\)/g, (m, s) => "(s." + s + "||0)").replace(/(?<![\w.])(-?[\d.]+)(px|svh|dvh|lvh|vh|svw|dvw|vw|vmin|vmax|rem|em|%|s|deg)?/g, (m, n, u) => (isNaN(parseFloat(n)) ? m : "(" + parseFloat(n) + (u ? "*(" + UNIT[u] + ")" : "") + ")"))
        .replace(/calc/g, "").replace(/\bmin\(/g, "Math.min(").replace(/\bmax\(/g, "Math.max(").replace(/Math\.Math\./g, "Math.").replace(/\bclamp\(/g, "K(");
      try { f = Function("b", "W", "H", "f", "s", "K", "return " + t); f(0, 1, 1, 1, {}, Math.max); } catch (e) { f = null; }
    }
    LEN.set(v, f);
  }
  if (!f) return null; const r = f(base || 0, S.w, S.h, fs, S.safe, (a, b, c) => Math.max(a, Math.min(b, c))); return typeof r === "number" && isFinite(r) ? r : null;
}
const NOS = { w: 0, h: 0, safe: {} };
export function textW(s, fs, cs) {
  let w = 0; for (const c of s) w += /[MWmw@%]/.test(c) ? 0.82 : /[iljtfrI.,'’:;!|() ]/.test(c) ? 0.31 : /[A-Z]/.test(c) ? 0.62 : /[0-9$]/.test(c) ? 0.53 : 0.55;
  return w * fs * (/(700|800|900|bold)/.test(cs["font-weight"] || "") ? 1.05 : 1) * (cs["text-transform"] === "uppercase" ? 1.14 : 1) + (len(cs["letter-spacing"], 0, NOS, fs) || 0) * s.length;
}

// ------------------------------------------------------------ the layout. size(): how large it wants to be. place(): where it lies.
export function layout(root, S) {
  const L = (e, k, b) => len(e.cs[k], b, S, e.fs), num = (e, k, b) => L(e, k, b) || 0;
  const box = (e, b) => { const w = num(e, "border-width", b); return { pl: num(e, "padding-left", b) + w, pr: num(e, "padding-right", b) + w, pt: num(e, "padding-top", b) + w, pb: num(e, "padding-bottom", b) + w, ml: num(e, "margin-left", b), mr: num(e, "margin-right", b), mt: num(e, "margin-top", b), mb: num(e, "margin-bottom", b) }; };
  const gone = (e) => e.tag && (e.cs.display === "none" || (e.tag === "svg" && !L(e, "width", 0) && !L(e, "height", 0)));
  const outOf = (e) => e.tag && /^(absolute|fixed)$/.test(e.cs.position || "");
  const inl = (e) => e.text != null || /^inline/.test(e.cs.display || "") || (!e.cs.display && /^(span|b|i|small|button|a|em|strong|svg|label|canvas|img|time|input)$/.test(e.tag));
  const flow = (e) => e.kids.filter((k) => k.text != null || (!gone(k) && !outOf(k)));
  const isFlex = (e) => /flex/.test(e.cs.display || ""), isGrid = (e) => /grid/.test(e.cs.display || ""), noWrap = (e) => /nowrap|^pre$/.test(e.cs["white-space"] || "");
  const lineH = (e) => { const v = e.cs["line-height"]; return !v || v === "normal" ? e.fs * 1.2 : /^[\d.]+$/.test(v) ? parseFloat(v) * e.fs : L(e, "line-height", e.fs) || e.fs * 1.2; };
  function text(k, avail, e) {
    const W = textW(k.text, e.fs, e.cs), H = lineH(e); if (noWrap(e) || W <= avail || avail <= 0) return { w: W, h: H, lines: 1 };
    let n = 1, x = 0, mx = 0; for (const w of k.text.split(" ")) { const a = textW(w + " ", e.fs, e.cs); if (x + a > avail && x) { n++; x = 0; } x += a; mx = Math.max(mx, x); } return { w: Math.min(avail, mx), h: H * n, lines: n };
  }
  const lim = (e, w, avail, ex) => { const mx = L(e, "max-width", avail), mn = L(e, "min-width", avail); if (mx != null) w = Math.min(w, mx + ex); if (mn != null) w = Math.max(w, mn + ex); return w; };
  function size(e, avail, hAvail) {
    const key = avail + "|" + hAvail; if (e.mem && e.mem[key]) return Object.assign({}, e.mem[key]);
    const b = box(e, avail), out = e.cs["box-sizing"] === "content-box", ex = out ? b.pl + b.pr : 0;
    const clampH = (h) => { const mx = L(e, "max-height", hAvail ?? S.h), mn = L(e, "min-height", hAvail ?? S.h); if (mx != null) h = Math.min(h, mx); if (mn != null) h = Math.max(h, mn); return h; };
    let w = L(e, "width", avail), h = hAvail == null && /%/.test(e.cs.height || "") ? null : L(e, "height", hAvail ?? S.h);
    if (w != null) w = lim(e, w + ex, avail, ex); if (h != null && out) h += b.pt + b.pb;
    if (/^(canvas|img)$/.test(e.tag)) { w = w ?? (+e.attr.width || 40); h = h ?? (+e.attr.height || 40); } if (e.tag === "svg") { w = w ?? 24; h = h ?? 24; }
    if (e.tag === "input") { w = w ?? (e.attr.type === "range" ? 129 : 13); h = h ?? (e.attr.type === "range" ? 16 : 13); }
    const room = avail - b.ml - b.mr, inner = Math.max(0, (w ?? lim(e, room, avail, ex)) - b.pl - b.pr), c = content(e, inner);
    const ww = w ?? lim(e, Math.max(Math.min(room, Math.ceil(c.w) + b.pl + b.pr), minW(e, inner) + b.pl + b.pr), avail, ex);
    const ar = e.cs["aspect-ratio"]; if (h == null && ar && ar !== "auto") { const [x, y] = ar.split("/"); h = ww / (parseFloat(x) / (parseFloat(y) || 1)); }
    const r = { w: ww, h: clampH(h ?? c.h + b.pt + b.pb), b, auto: w == null, tall: h == null }; (e.mem || (e.mem = {}))[key] = r; return Object.assign({}, r);
  }
  function minW(e, inner) {      // the narrowest it can be: its longest word
    const K = flow(e); if (!K.length) return 0;
    const one = (k) => {
      if (k.text != null) return noWrap(e) ? textW(k.text, e.fs, e.cs) : Math.max(...k.text.split(" ").map((w) => textW(w, e.fs, e.cs)));
      const b = box(k, inner), w = L(k, "width", inner); let v = w != null && !/%/.test(k.cs.width) ? w : /hidden|auto|scroll/.test(k.cs.overflow || "") ? 0 : minW(k, inner) + b.pl + b.pr;
      const mn = L(k, "min-width", inner), mx = L(k, "max-width", inner); if (mx != null) v = Math.min(v, mx); if (mn != null) v = Math.max(v, mn); return v + b.ml + b.mr;
    };
    if (isFlex(e) && !/column/.test(e.cs["flex-direction"] || "") && e.cs["flex-wrap"] !== "wrap") return K.reduce((a, k) => a + one(k), 0) + num(e, "column-gap", inner) * (K.length - 1);
    if (isGrid(e)) return 0; if (noWrap(e) && K.every(inl)) return K.reduce((a, k) => a + one(k), 0); return Math.max(...K.map(one));
  }
  function content(e, inner) {
    const K = flow(e); if (!K.length) return { w: 0, h: 0 };
    if (isFlex(e)) return flex(e, K, inner); if (isGrid(e)) { const g = grid(e, K, inner); return { w: sum(g.cols) + g.cg * Math.max(0, g.cols.length - 1), h: sum(g.rows) + g.rg * Math.max(0, g.rows.length - 1) }; }
    let w = 0, h = 0, line = 0, lw = 0; const end = () => { w = Math.max(w, lw); h += line; line = 0; lw = 0; };
    for (const k of K) {
      if (k.text != null) { const t = text(k, inner, e); if (t.lines > 1) { end(); w = Math.max(w, t.w); h += t.h; } else { if (lw + t.w > inner && line) end(); line = Math.max(line, t.h); lw += t.w; } continue; }
      const s = size(k, inner), ow = s.w + s.b.ml + s.b.mr, oh = s.h + s.b.mt + s.b.mb;
      if (inl(k)) { if (lw + ow > inner + 0.5 && line && !noWrap(e)) end(); line = Math.max(line, oh); lw += ow; } else { end(); w = Math.max(w, ow); h += oh; }
    }
    end(); return { w, h };
  }
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  // ---- grid: columns and rows of px, auto, fr and minmax(), named areas, repeat(), and one row that flows sideways
  function tracks(v, room, gap, e) {
    const out = []; if (!v || v === "none") return out;
    for (const w of words(v)) {
      const r = w.match(/^repeat\(\s*([^,]+),(.*)\)$/s);
      if (r) { const T = tracks(r[2], room, gap, e); const n = /auto/.test(r[1]) ? Math.max(1, Math.floor((room + gap) / (sum(T.map((t) => t.lo ?? 0)) + gap * T.length))) : +r[1]; for (let i = 0; i < n; i++) out.push(...T.map((t) => Object.assign({}, t))); continue; }
      const m = w.match(/^minmax\((.*)\)$/s); let [a, b] = m ? splitTop(m[1], ",").map((x) => x.trim()) : [w, w]; const fr = /^[\d.]+fr$/.test(b) ? parseFloat(b) : 0;
      out.push({ lo: m || !fr ? len(a, room, S, e.fs) : null, hi: fr ? null : len(b, room, S, e.fs), fr });
    }
    return out;
  }
  function grid(e, K, inner, ih) {
    const cg = num(e, "column-gap", inner), rg = num(e, "row-gap", inner), side = /column/.test(e.cs["grid-auto-flow"] || "");
    let T = tracks(e.cs["grid-template-columns"], inner, cg, e), R = tracks(e.cs["grid-template-rows"], ih ?? 0, rg, e); const AR = {}; let named = 0;
    if (e.cs["grid-template-areas"] && e.cs["grid-template-areas"] !== "none") [...e.cs["grid-template-areas"].matchAll(/"([^"]*)"|'([^']*)'/g)].forEach((m, r) => { named = r + 1; words(m[1] ?? m[2]).forEach((n, c) => { if (n === ".") return; const a = AR[n] || (AR[n] = { c, r, c2: c, r2: r }); a.c2 = Math.max(a.c2, c); a.r2 = Math.max(a.r2, r); }); });
    const cells = [], busy = new Set(); let c = 0, r = 0; const nc = side ? K.length : Math.max(1, T.length); if (side) { const t = tracks(e.cs["grid-auto-columns"] || "auto", inner, cg, e)[0]; while (T.length < K.length) T.push(Object.assign({}, t)); } if (!T.length) T = [{ lo: null, hi: null, fr: 0 }];
    for (const k of K) {
      const a = k.tag && AR[(k.cs["grid-area"] || "").trim()]; if (a) { cells.push({ k, c: a.c, r: a.r, c2: a.c2, r2: a.r2 }); continue; }
      const whole = k.tag && /1\s*\/\s*-1/.test(k.cs["grid-column"] || ""); if (whole && c) { c = 0; r++; } while (busy.has(c + "," + r)) if (++c >= nc) { c = 0; r++; }
      const y = named && !Object.keys(AR).length ? r : named ? named + r : r; cells.push({ k, c, r: y, c2: whole ? nc - 1 : c, r2: y }); busy.add(c + "," + r); if (whole) c = nc; if (++c >= nc) { c = 0; r++; }
    }
    const span = (t, a, b, g) => { let s = g * (b - a); for (let i = a; i <= b; i++) s += t[i]; return s; };
    const wide = (k, w) => (k.text != null ? text(k, w, e).w : (() => { const s = size(k, w); return s.w + s.b.ml + s.b.mr; })());
    const cols = T.map((t, i) => { if (t.lo != null) return t.lo; return Math.max(0, ...cells.filter((x) => x.c === i && x.c2 === i).map((x) => (x.k.text != null ? 0 : minW(x.k, inner) + box(x.k, inner).pl + box(x.k, inner).pr))); });
    let free = inner - cg * (T.length - 1) - sum(cols);
    T.forEach((t, i) => { if (t.fr || free <= 0) return; const want = t.hi != null ? t.hi : Math.max(0, ...cells.filter((x) => x.c === i && x.c2 === i).map((x) => wide(x.k, inner))); const add = Math.max(0, Math.min(free, want - cols[i])); cols[i] += add; free -= add; });
    if (T.some((t) => t.fr)) { let set = T.map((t) => !t.fr); for (let n = 0; n < 6; n++) { const room = inner - cg * (T.length - 1) - sum(cols.filter((x, i) => set[i])), f = sum(T.map((t, i) => (set[i] ? 0 : t.fr))); if (!f) break; const bad = T.findIndex((t, i) => !set[i] && room * t.fr / f < cols[i] - 0.01); if (bad >= 0) { set[bad] = true; continue; } T.forEach((t, i) => { if (!set[i]) cols[i] = Math.max(0, room * t.fr / f); }); break; } }
    else if (free > 0 && !/center|start|end|between/.test(e.cs["justify-content"] || "")) { const au = T.map((t, i) => (t.lo == null && t.hi == null ? i : -1)).filter((i) => i >= 0); au.forEach((i) => { cols[i] += free / au.length; }); }
    const nr = Math.max(R.length, ...cells.map((x) => x.r2 + 1)); while (R.length < nr) R.push({ lo: null, hi: null, fr: 0 });
    const high = (x) => { const w = span(cols, x.c, x.c2, cg); if (x.k.text != null) return text(x.k, w, e).h; const s = size(x.k, w); const h = stretchW(x.k, s, w, e) ? size2(x.k, w - s.b.ml - s.b.mr, s) : s.h; return h + s.b.mt + s.b.mb; };
    const rows = R.map((t, i) => t.lo != null && t.hi != null && !t.fr ? Math.max(t.lo, t.hi) : t.fr && ih != null ? t.lo ?? 0 : Math.max(t.lo ?? 0, 0, ...cells.filter((x) => x.r === i && x.r2 === i).map(high)));
    for (const x of cells) if (x.r2 > x.r) {      // (over several rows: the last of them that has no size of its own takes what is missing; a row of fr takes it by itself)
      const T2 = R.slice(x.r, x.r2 + 1), miss = high(x) - span(rows, x.r, x.r2, rg), at = T2.map((t) => t.hi == null).lastIndexOf(true); if (miss > 0 && at >= 0 && !(ih != null && T2.some((t) => t.fr))) rows[x.r + at] += miss;
    }
    if (ih != null) { const left = ih - rg * (nr - 1) - sum(rows), f = sum(R.map((t) => t.fr)); if (left > 0 && f) R.forEach((t, i) => { if (t.fr) rows[i] += left * t.fr / f; }); else if (left > 0 && !/start|end|center/.test(e.cs["align-content"] || "")) { const au = R.map((t, i) => (t.lo == null && t.hi == null ? i : -1)).filter((i) => i >= 0); au.forEach((i) => { rows[i] += left / au.length; }); } }
    return { cols, rows, cells, cg, rg, span };
  }
  const alignOf = (k, e, own, all) => (k.tag && k.cs[own] && k.cs[own] !== "auto" ? k.cs[own] : e.cs[all] || "stretch");
  const stretchW = (k, s, w, e) => k.tag && s.auto && !/center|start|end/.test(alignOf(k, e, "justify-self", "justify-items"));
  const size2 = (k, w, s) => (s.tall ? Math.max(content(k, w - s.b.pl - s.b.pr).h + s.b.pt + s.b.pb, num(k, "min-height", S.h), k.cs["aspect-ratio"] && k.cs["aspect-ratio"] !== "auto" ? (([x, y]) => w / (parseFloat(x) / (parseFloat(y) || 1)))(k.cs["aspect-ratio"].split("/")) : 0) : s.h);
  function placeGrid(e, K, inner, x0, y0, ih, P) {
    const g = grid(e, K, inner, ih), W = sum(g.cols) + g.cg * (g.cols.length - 1), j = e.cs["justify-content"] || "", ox = /center/.test(j) ? (inner - W) / 2 : /end/.test(j) ? inner - W : 0;
    const at = (t, i, gap) => { let s = 0; for (let n = 0; n < i; n++) s += t[n] + gap; return s; };
    for (const c of g.cells) {
      const w = g.span(g.cols, c.c, c.c2, g.cg), h = g.span(g.rows, c.r, c.r2, g.rg), x = x0 + ox + at(g.cols, c.c, g.cg), y = y0 + at(g.rows, c.r, g.rg);
      if (c.k.text != null) { const t = text(c.k, w, e); P(c.k, x, y, t.w, t.h); continue; }
      const s = size(c.k, w, h), jj = alignOf(c.k, e, "justify-self", "justify-items"), aa = alignOf(c.k, e, "align-self", "align-items");
      if (stretchW(c.k, s, w, e)) { s.w = lim(c.k, w - s.b.ml - s.b.mr, w, 0); s.h = size2(c.k, s.w, s); } const loose = !/center|start|end/.test(aa) && s.tall && !(c.k.cs["aspect-ratio"] && c.k.cs["aspect-ratio"] !== "auto"); if (loose) s.h = h - s.b.mt - s.b.mb;
      const fx = /center/.test(jj) ? (w - s.w) / 2 : /end/.test(jj) ? w - s.w - s.b.mr : s.b.ml, fy = /center/.test(aa) ? (h - s.h) / 2 : /end/.test(aa) ? h - s.h - s.b.mb : s.b.mt; P(c.k, x + fx, y + fy, s.w, s.h);
    }
  }
  // ---- flex: measured without P, placed with it
  function flex(e, K, inner, x0, y0, ih, P) {
    const dir = e.cs["flex-direction"] || "row", row = /^row/.test(dir), wrap = /^wrap/.test(e.cs["flex-wrap"] || ""), back = e.cs["flex-wrap"] === "wrap-reverse", cg = num(e, "column-gap", inner), rg = num(e, "row-gap", inner), g = row ? cg : rg;
    const it = K.map((k, i) => { if (k.text != null) { const t = text(k, inner, e); return { k, i, o: 0, w: t.w, h: t.h, b: { ml: 0, mr: 0, mt: 0, mb: 0 } }; } const s = size(k, inner, ih), fb = (k.cs.flex || "").match(/^[\d.]+\s+[\d.]+\s+(.+)$/), ba = len(fb ? fb[1] : k.cs["flex-basis"], row ? inner : ih ?? S.h, S, k.fs); if (ba != null && row) { s.w = lim(k, ba, inner, 0); s.auto = false; } return Object.assign(s, { k, i, o: parseInt(k.cs.order || 0) }); }).sort((a, b) => a.o - b.o || a.i - b.i);
    const main = (z) => (row ? z.w + z.b.ml + z.b.mr : z.h + z.b.mt + z.b.mb), cross = (z) => (row ? z.h + z.b.mt + z.b.mb : z.w + z.b.ml + z.b.mr);
    const limit = row ? inner : Math.min(ih ?? 1e9, L(e, "max-height", S.h) ?? 1e9, L(e, "height", S.h) ?? 1e9), lines = [[]]; let m = 0;
    for (const z of it) { const k = main(z); if (wrap && lines[lines.length - 1].length && m + g + k > limit + 0.5) { lines.push([]); m = 0; } m += (lines[lines.length - 1].length ? g : 0) + k; lines[lines.length - 1].push(z); }
    const ls = lines.map((l) => ({ l, m: sum(l.map(main)) + g * (l.length - 1), c: Math.max(0, ...l.map(cross)) })), gap2 = row ? rg : cg, M = Math.max(...ls.map((z) => z.m)), C = sum(ls.map((z) => z.c)) + gap2 * (ls.length - 1);
    if (!P) return row ? { w: M, h: C } : { w: C, h: M };
    let at = back ? (row ? y0 + (ih ?? C) : x0 + inner) : row ? y0 : x0;
    for (const z of ls) {
      if (back) at -= z.c; const room = (row ? inner : ih) - z.m; const grow = z.l.filter((y) => y.k.tag && (parseFloat(y.k.cs["flex-grow"]) > 0 || /^[1-9]/.test(y.k.cs.flex || "")));
      if (room > 0 && grow.length) { for (const y of grow) if (row) y.w += room / grow.length; else y.h += room / grow.length; z.m += room; }
      if (row && room < 0) { const sh = z.l.filter((y) => y.k.tag && y.k.cs["flex-shrink"] !== "0" && !/^(\d+ 0|none)/.test(y.k.cs.flex || "") && !L(y.k, "min-width", inner)), tot = sum(sh.map((y) => y.w)); if (tot > 0) { for (const y of sh) y.w += room * y.w / tot; z.m += room; } }
      const rm = (row ? inner : ih) - z.m, j = e.cs["justify-content"] || "flex-start", rev = /reverse/.test(dir); let p = /center/.test(j) ? rm / 2 : /end/.test(j) ? rm : 0, sp = 0;
      if (/between/.test(j) && z.l.length > 1) sp = rm / (z.l.length - 1); else if (/around|evenly/.test(j)) { p = rm / (z.l.length * 2); sp = rm / z.l.length; } if (rev) p = /center/.test(j) ? rm / 2 : /end/.test(j) ? 0 : rm;
      const cc = ls.length > 1 ? z.c : wrap || back ? Math.max(z.c, row ? ih : inner) : row ? ih : inner;      // (one line that does not wrap is as high as its box: what is larger hangs over at both ends)
      for (const y of rev ? z.l.slice().reverse() : z.l) {
        const al = alignOf(y.k, e, "align-self", "align-items"), sz = cross(y), off = /center/.test(al) ? (cc - sz) / 2 : /end/.test(al) ? cc - sz : 0;
        if (row) { if (al === "stretch" && y.k.tag && !L(y.k, "height", ih)) y.h = cc - y.b.mt - y.b.mb; P(y.k, x0 + p + y.b.ml, at + off + y.b.mt, y.w, y.h); }
        else { if (al === "stretch" && y.k.tag && y.auto) y.w = lim(y.k, cc - y.b.ml - y.b.mr, cc, 0); P(y.k, at + off + y.b.ml, y0 + p + y.b.mt, y.w, y.h); } p += main(y) + g + sp;
      }
      if (back) at -= gap2; else at += z.c + gap2;
    }
  }
  function place(e, x, y, w, h, cb) {
    if (e.text != null) { e.r = { l: x, t: y, r: x + w, b: y + h }; return; }
    let tx = 0, ty = 0; const tf = (e.cs.transform || "") + (e.cs.translate && e.cs.translate !== "none" ? " translate(" + e.cs.translate.replace(/\s+/, ",") + ")" : "");
    for (const m of tf.matchAll(/translate(X|Y|3d)?\(((?:[^()]|\([^()]*\))*)\)/g)) { const a = splitTop(m[2], ","); if (m[1] === "Y") ty += len(a[0], h, S, e.fs) || 0; else { tx += len(a[0], w, S, e.fs) || 0; if (m[1] !== "X" && a[1]) ty += len(a[1], h, S, e.fs) || 0; } }
    x += tx; y += ty; e.r = { l: x, t: y, r: x + w, b: y + h }; const sc = tf.match(/scale\(([\d.]+)\)/);
    if (sc && +sc[1] !== 1) { const k = +sc[1], cx = x + w / 2, cy = y + h / 2; e.r = { l: cx - w * k / 2, r: cx + w * k / 2, t: cy - h * k / 2, b: cy + h * k / 2 }; }
    const holds = /^(relative|absolute|fixed|sticky)$/.test(e.cs.position || "") || (e.cs.transform && e.cs.transform !== "none") ? e.r : cb, b = box(e, w), ix = x + b.pl, iy = y + b.pt, iw = w - b.pl - b.pr, ih = h - b.pt - b.pb, K = flow(e), P = (k, kx, ky, kw, kh) => place(k, kx, ky, kw, kh, holds);
    if (isFlex(e)) flex(e, K, iw, ix, iy, ih, P); else if (isGrid(e)) placeGrid(e, K, iw, ix, iy, ih, P);
    else {
      let cy = iy, lx = 0, lh = 0, line = [];
      const end = () => { if (!line.length) return; const ta = e.cs["text-align"], off = ta === "center" ? (iw - lx) / 2 : /right|end/.test(ta || "") ? iw - lx : 0; for (const z of line) P(z.k, ix + off + z.x + z.ml, cy + z.mt + (lh - z.oh) / 2, z.w, z.h); cy += lh; line = []; lx = 0; lh = 0; };
      const mid = e.tag === "button" && !L(e, "height", 0) ? Math.max(0, (ih - content(e, iw).h) / 2) : e.tag === "button" ? Math.max(0, (ih - content(e, iw).h) / 2) : 0; cy += mid;
      for (const k of K) {
        if (k.text != null) { const t = text(k, iw, e); if (t.lines > 1) { end(); P(k, ix, cy, t.w, t.h); cy += t.h; } else { if (lx + t.w > iw + 0.5 && line.length) end(); line.push({ k, x: lx, w: t.w, h: t.h, oh: t.h, ml: 0, mt: 0 }); lx += t.w; lh = Math.max(lh, t.h); } continue; }
        const s = size(k, iw, /%/.test(k.cs.height || "") ? ih : undefined), ow = s.w + s.b.ml + s.b.mr, oh = s.h + s.b.mt + s.b.mb;
        if (inl(k)) { if (lx + ow > iw + 0.5 && line.length && !noWrap(e)) end(); line.push({ k, x: lx, w: s.w, h: s.h, oh, ml: s.b.ml, mt: s.b.mt }); lx += ow; lh = Math.max(lh, oh); continue; }
        end(); let kw = s.auto && !/^table/.test(k.cs.display || "") ? lim(k, iw - s.b.ml - s.b.mr, iw, 0) : s.w; const kh = kw !== s.w ? size2(k, kw, s) : s.h, a = /auto/;
        P(k, ix + (a.test(k.cs["margin-left"] || "") ? (a.test(k.cs["margin-right"] || "") ? (iw - kw) / 2 : iw - kw) : s.b.ml), cy + s.b.mt, kw, kh); cy += kh + s.b.mt + s.b.mb;
      }
      end();
    }
    for (const k of e.kids) if (k.tag && !gone(k) && outOf(k)) absolute(k, k.cs.position === "fixed" ? { l: 0, t: 0, r: S.w, b: S.h } : holds);
  }
  function absolute(k, cb) {
    const W = cb.r - cb.l, H = cb.b - cb.t, l = L(k, "left", W), r = L(k, "right", W), t = L(k, "top", H), b = L(k, "bottom", H), wide = L(k, "width", W) == null;
    const s = size(k, W - (l != null && wide ? l : 0) - (r != null && l == null ? r : 0), H); let { w, h } = s;
    if (l != null && r != null && wide) w = lim(k, W - l - r - s.b.ml - s.b.mr, W, 0); if (t != null && b != null && L(k, "height", H) == null) h = H - t - b - s.b.mt - s.b.mb;
    place(k, l != null ? cb.l + l + s.b.ml : r != null ? cb.r - r - w - s.b.mr : cb.l + s.b.ml, t != null ? cb.t + t + s.b.mt : b != null ? cb.b - b - h - s.b.mb : cb.t + s.b.mt, w, h, cb);
  }
  place(root.kids[0].kids.find((k) => k.tag === "body"), 0, 0, S.w, S.h, { l: 0, t: 0, r: S.w, b: S.h });
  for (const e of all(root, (x) => x.tag && x.r && x.cs.position === "sticky" && L(x, "bottom", 0) != null)) {      // (kept at the foot of what scrolls)
    let u = e.up; while (u && u.r && !/auto|scroll/.test((u.cs.overflow || "") + (u.cs["overflow-y"] || ""))) u = u.up; if (!u || !u.r) continue;
    const d = u.r.b - L(e, "bottom", 0) - e.r.b; if (d < 0) all(e, (x) => x.r).forEach((x) => { x.r.t += d; x.r.b += d; });
  }
  return root;
}
export const seen = (e) => { for (let u = e; u && u.tag !== "#"; u = u.up) { if (u.text != null) continue; if (!u.cs || u.cs.display === "none" || parseFloat(u.cs.opacity ?? 1) <= 0.02) return false; } return (e.cs.visibility || "visible") === "visible" && !!e.r; };

// ------------------------------------------------------------ the phones
const P0 = { top: 0, bottom: 0, left: 0, right: 0 };
export const PHONES = {
  "SE 375x547": { w: 375, h: 547, safe: P0 }, "390x664": { w: 390, h: 664, safe: P0 }, "390x760": { w: 390, h: 760, safe: P0 }, "390x844 app": { w: 390, h: 844, safe: { top: 47, bottom: 34, left: 0, right: 0 } },
  "side 852x340": { w: 852, h: 340, safe: { top: 0, bottom: 21, left: 59, right: 59 } }, "side 812x325": { w: 812, h: 325, safe: { top: 0, bottom: 21, left: 50, right: 50 } }, "side SE 667x331": { w: 667, h: 331, safe: P0 },
};
const PLAY = "touch touch-tidy state-playing mode-city wanted-stars-v2 notis-v2 campaign-build";
// one glass. The loop is systems/touch.js syncTouchFloor: it measures the bar and the buttons and writes --tb-lift, --sv-right, --sv-bottom and --tv-lift
export function build(html, S, cls = "", body = PLAY) {
  const root = tree(`<html><body class="${body} ${cls}">${html}</body></html>`), H = root.kids[0], clean = (e) => { e.mem = null; e.r = null; e.kids.forEach(clean); };
  const mk = (v) => { H.st = Object.entries(v).map(([k, x]) => [k, x, false]); clean(root); return layout(style(root, S), S); };
  let v = {}, lift = 0, tvl = 0; mk(v); if (!/state-playing/.test(body)) return root;
  const vis = (e) => (e && seen(e) && e.r.r > e.r.l && e.r.b > e.r.t ? e.r : null), id = (s) => vis(q(root, s)[0]);
  for (let n = 0; n < 4; n++) {
    const hb = id("#hotbar"); let cl = 1e9, cr = -1e9, cb = -1e9;
    if (!/tveh-on/.test(cls)) for (const e of (q(root, "#tbtns")[0] || { kids: [] }).kids) { const r = e.tag && vis(e); if (r) { cl = Math.min(cl, r.l); cr = Math.max(cr, r.r); cb = Math.max(cb, r.b); } }
    const have = cl < cr; let up = 0; if (have && hb && hb.r > cl - 6 && hb.l < cr + 6) up = Math.max(0, Math.round(S.h - hb.t + 10 - (S.h - cb - lift)));
    let bottom = hb ? Math.round(S.h - hb.t + 12) : 0; const sv = id("#survVerbs"), st = id("#tstick"); if (sv && st && !q(root, "#survVerbs")[0].cls.includes("wc") && sv.l < st.l + (st.r - st.l) * 0.7 && sv.r > st.l) bottom = Math.max(bottom, Math.round(S.h - st.t + 8));
    if (hb && /tveh-on/.test(cls) && q(root, "#tveh:not(.tv-deck)")[0]) { let bb = -1, ll = 1e9; for (const e of q(root, "#tvBtns .tvbtn, #tvDial")) { const r = vis(e); if (r) { bb = Math.max(bb, r.b); ll = Math.min(ll, r.l); } } if (bb > 0 && hb.r > ll - 6) tvl = Math.max(0, Math.round(bb + tvl - hb.t + 8)); }
    // the one place of every word (systems/touch.js syncWords asks the same function)
    const R = (e) => { const r = vis(e); return r ? { x: r.l, y: r.t, w: r.r - r.l, h: r.b - r.t } : null; }, one = (s) => R(q(root, s)[0]), seat = /tveh-on/.test(cls), ex = q(root, "#tExit")[0], exr = ex && ex.r && ex.r.r > ex.r.l ? { x: ex.r.l, y: ex.r.t, w: ex.r.r - ex.r.l, h: ex.r.b - ex.r.t } : null;
    const wp = TL.wordPlace({ W: S.w, H: S.h, fire: seat ? null : one("#tfire"), deck: seat ? ["#tveh .tvbtn", "#tvDial", "#tvStores"].flatMap((s) => q(root, s)).map(R).filter(Boolean) : null, exit: exr, bar: one("#hotbar") }); root.words = wp;
    const w = { "--tb-lift": up + "px", "--tv-lift": tvl + "px", "--wc-right": S.w - wp.x + "px", "--wc-bottom": S.h - wp.y + "px" }; if (have) w["--sv-right"] = Math.round(Math.max(112, S.w - cl + 12)) + "px"; if (bottom) w["--sv-bottom"] = "max(" + bottom + "px, 34px)";
    if (JSON.stringify(w) === JSON.stringify(v)) break; lift = up; v = w; mk(v);
  }
  return root;
}

// ------------------------------------------------------------ the game's own markup
let PAGE = null;
function page(id) {      // the element with this id, as index.html writes it
  if (!PAGE) { const s = rd("index.html"); PAGE = s.slice(s.indexOf("<body")).replace(/<!--[\s\S]*?-->/g, "").replace(/<script[\s\S]*?<\/script>/g, ""); }
  const i = PAGE.lastIndexOf("<", PAGE.indexOf('id="' + id + '"')), tag = PAGE.slice(i + 1).match(/^\w+/)[0], re = new RegExp("<(/?)" + tag + "\\b", "g"); re.lastIndex = i; let d = 0, m;
  while ((m = re.exec(PAGE))) { d += m[1] ? -1 : 1; if (!d) return PAGE.slice(i, PAGE.indexOf(">", m.index) + 1); } return "";
}
const until = (t, i) => { let d = 0, s = ""; for (let j = i; j < t.length; j++) { const c = t[j]; if (s) { if (c === "\\") j++; else if (c === s) s = ""; } else if (c === "/" && t[j + 1] === "/") j = t.indexOf("\n", j); else if (/["'`]/.test(c)) s = c; else if (/[([{]/.test(c)) d++; else if (/[)\]}]/.test(c)) d--; else if (c === ";" && d <= 0) return t.slice(i, j); } return t.slice(i); };
const written = (f, mark) => { const t = rd(f), i = t.indexOf(mark); return i < 0 ? "" : lits(until(t, i + mark.length)); };      // the html (or css) a script joins together after these words
function cssOf(f, id) { const t = rd(f), i = t.indexOf('id = "' + id + '"'), j = i < 0 ? -1 : t.slice(i).search(/cssText\s*=/); return j < 0 ? "" : lits(until(t, t.indexOf("=", i + j) + 1)).replace(/"/g, "'"); }
const DEATHCARD = `<div id="deathCard" style="display:flex"><div class="dc-who"><b>Lieutenant Marcus Montgomery</b><span>Secret Service  ·  M4 Carbine  ·  headshot  ·  134 m</span></div><div class="dc-do"><button type="button">Replay</button><button type="button">Watch</button><button type="button" class="dc-go">Respawn</button></div></div>`;
const inl = (f, id, html, more = "display:block") => `<div id="${id}" style="${cssOf(f, id)};${more}">${html}</div>`;
const TL = (() => { const m = { exports: {} }; Function("module", "exports", rd("src/systems/touch_layout.js"))(m, m.exports); return m.exports; })();

const HUD = (o = {}) => `<button id="hudPauseBtn"><i></i><i></i></button><div id="cityHud" style="position:fixed;inset:0;pointer-events:none;z-index:20;display:block"><div id="cHud" style="position:absolute;inset:0"><div id="cTopRight" style="position:absolute;top:var(--hud-pad-t);right:var(--hud-pad-r);text-align:right"><div class="rest" id="cCash" style="position:relative;display:inline-block"><div id="cMoney">${o.cash || "$2,700"}</div><div id="cDelta"></div></div><div id="cStarsWrap" class="${o.stars ? "on rest" : ""}"><b class="on">*</b><b>*</b><b>*</b><b>*</b><b>*</b></div></div>${o.obj ? `<div id="cObj" class="rest on">${o.obj}</div>` : ""}<canvas id="cRadar" width="190" height="190"></canvas></div></div>`;
const THUMBS = (o = {}) => `<div id="touch" style="display:block"><div id="tstick" class="tfixed"><div id="tknob"></div></div><div id="tbtns" class="tslide"><button class="tbtn tbig tfire" id="tfire"></button><button class="tbtn tjump" id="tjump"></button>${o.gun ? `<button class="tbtn tsm" id="tswap"></button><button class="tbtn tsm" id="treload"></button>` : ""}<button class="tbtn tsm" id="taim"></button>${o.scope ? `` : ""}</div></div>`;
const BAR = (n) => `<div id="hotbar" style="--hb-n:${n};display:flex">${Array.from({ length: n }, (_, i) => `<div class="hb ${i ? "" : "on"}"></div>`).join("")}</div>`;
const foot = (o = {}) => HUD(o) + THUMBS(o) + BAR(o.bar || 2);
// (the column of the words, systems/handverbs.js: three at the most, the likeliest first, and that is the lowest)
const DOCK = (L, name, say) => `<div id="survVerbs" class="show wc">${L.map((t) => `<button class="svbtn${t === "More" ? " more" : ""}">${say ? `<span class="say">${t}</span>` : t}</button>`).join("")}${name ? `<div class="sv-who">${name}</div>` : ""}</div>`;
const CINE = (A, near = 1) => { const L = A.length > 2 ? A : A.length > 1 ? ["", A[0], A[1]] : A, row = [0, 1, 2].filter((i) => L[i]); return `<section id="cinePrompt" class="cine-prompt show ready" data-input="touch"><div class="cine-deck">${["up", "left", "right"].map((d, i) => `<button class="cine-ans ${L[i] ? "" : "empty"}" data-slot="${d}" data-row="${row.indexOf(i)}">${L[i] || ""}</button>`).join("")}</div><div class="cine-timer"><i></i></div><p class="cine-sub empty"></p></section>`; };
const EXIT = (t, x, y) => `<button id="tExit" style="left:${x}px;top:${y}px">${t}</button>`;
const FEED = (n) => `<div id="cityKillFeed">${`<div class="kf"><span class="kf-by">Marcus Webb</span><span class="kf-v">shot</span><span class="kf-t">Dana Okafor</span></div>`.repeat(n)}</div>`;
const PICK = (n) => `<div id="pickupFeed">${["9mm ammo", "Bolt cutters", "Gold watch"].slice(0, n).map((t) => `<div class="pnRow in"><span class="pnName">${t}</span><span class="pnX">x3</span></div>`).join("")}</div>`;
const WAY = `<div id="waypointGuide" class="panel show"><span id="waypointArrow">*</span><span id="waypointDist">1.2 km</span></div>`;
const CARGO = () => inl("src/city/gigs.js", "cityGigBar", `<div style="display:flex;justify-content:space-between;margin-bottom:3px"><div style="font-size:11px">CARGO 86%</div><div style="font-size:11px">x3</div></div><div style="height:10px"></div>`);
const LIMIT = `<div id="cFuelRow"><span id="cFuelTag">FUEL</span></div><div id="cFuel"><div id="cFuelF"></div></div>`;
const pill = (id, t, c) => `<button type="button" id="${id}" class="tvbtn ${c}">${t}</button>`;
const AVOID = ["#tstick", "#hotbar", "#hudPauseBtn", "#cRadar", "#cTopRight"];
const rects = (T, L) => L.flatMap((s) => q(T, s)).filter((e) => seen(e) && e.r.r > e.r.l).map((e) => ({ x: Math.round(e.r.l), y: Math.round(e.r.t), w: Math.round(e.r.r - e.r.l), h: Math.round(e.r.b - e.r.t) }));
const slot = (T, S, w, h, L) => TL.exitSlot({ W: S.w, H: S.h, size: { w, h }, gap: 12, cluster: rects(T, L), avoid: rects(T, AVOID), margin: { top: 12, right: 12, bottom: 12, left: 12 } });
const DECK = { steerL: ["tvLeft", "LEFT", "tv-big tv-steer"], steerR: ["tvRight", "RIGHT", "tv-big tv-steer"], brake: ["tvCarBrake", "BRAKE", "tv-pedal tv-brake"], gas: ["tvGas", "GAS", "tv-pedal tv-gas"], tilt: ["tvTilt", "TILT OFF", "tv-sm tv-tilt"], seat: ["tvSeat", "SEAT", "tv-sm"], view: ["tvView", "VIEW", "tv-sm"], lamps: ["tvLamps", "LIGHTS", "tv-sm tv-tilt"], horn: ["tvHorn", "HORN", "tv-sm"], fire: ["tvFire", "", "tv-fire"], take: ["tvSeat", "TAKE THE WHEEL", "tv-big tv-go"], pwrUp: ["tvUp", "", "tv-ico tv-go"], pwrDn: ["tvDown", "", "tv-ico"], bomb: ["tvBomb", "", "tv-ico tv-round"], flare: ["tvFlare", "", "tv-ico tv-round"] };
function deck(kind, has, S, o = {}) {      // a car, the back seat, an aircraft: placed by systems/touch_layout.js
  const cls = "tveh-on " + (kind === "drive" ? "tveh-car" : kind === "pax" ? "tveh-pax" : ""), base = HUD(o) + THUMBS() + BAR(o.bar || 3), present = {}; for (const k of has.split(" ")) present[k] = 1;
  const out = TL.deck({ W: S.w, H: S.h, safe: S.safe, present, avoid: rects(build(base, S, cls), AVOID), kind, stores: o.stores || 0, sizes: present.cluster ? { cluster: { w: 136, h: 80 } } : null }); let h = "", ex = "";
  for (const id in out.rects) {
    const r = out.rects[id], st = `position:fixed;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
    if (id === "exit") ex += EXIT(o.exit || "GET OUT", Math.round(r.x + r.w - 136), Math.round(r.y + r.h - 56)); else if (id === "cluster") ex += `<div id="cCluster" class="handoff" style="display:block;left:${r.x}px;top:${r.y}px;right:auto;bottom:auto">${LIMIT}</div>`;
    else if (id === "dial") h += `<canvas id="tvDial" width="256" height="256" style="${st}"></canvas>`; else if (id === "stores") h += `<div id="tvStores" class="tv-stores" style="${st}"></div>`; else if (DECK[id]) h += `<button id="${DECK[id][0]}" class="tvbtn ${DECK[id][2]}" style="${st}">${DECK[id][1]}</button>`;
  }
  if (present.cluster && !out.rects.cluster) ex += `<div id="cCluster" class="handoff" style="display:block">${LIMIT}</div>`;
  return [base + `<div id="tveh" class="tv-deck" style="display:block;--tvs:${out.s}">${h}</div>` + ex + (o.more || ""), cls + " " + (o.cls || "")];
}
function vehicle(btns, S, o = {}) {      // a boat, a tank, a parachute: the row the style sheet places
  const base = HUD(o) + THUMBS() + BAR(3) + `<div id="tveh" style="display:block"><canvas id="tvDial" width="256" height="256"></canvas><div id="tvAux"></div><div id="tvBtns">${btns}</div></div>`; let ex = "";
  if (o.exit) { const s = slot(build(base, S, "tveh-on"), S, 136, 56, ["#tveh .tvbtn", "#tveh #tvDial"]); if (s) ex = EXIT(o.exit, s.x, s.y); } return [base + ex + (o.more || ""), "tveh-on"];
}
const standing = (S, o, word) => { const b = foot(o), s = slot(build(b, S), S, 121, 54, ["#tbtns .tbtn"]); return [b + (s ? EXIT(word, s.x, s.y) : "")]; };
const LIFT = (N, S) => { const h = S.h, room = h - (h < 480 ? 141 : 314), fit = Math.max(2, Math.floor((room + 7) / 49)), cols = Math.min(5, Math.ceil(N / fit)), rows = Math.ceil(N / cols), b = rows <= fit ? 42 : Math.round(Math.max(26, Math.min(40, (room + 7) / rows - 7))); return `<div id="liftPanel" class="on right" style="--b:${b}px"><div class="lpd">3</div><div class="lpg" style="grid-template-columns:repeat(${cols},auto)">${Array.from({ length: rows * cols }, (_, i) => `<div class="lpc">${i < N ? `<button>${N - i}</button>` : ""}</div>`).join("")}</div></div>`; };
const drive = "steerL steerR brake gas seat horn dial exit";      // (tilt, view and lights stand in the settings)

// ---- THE STATES: name -> [html, more classes on <body>, the classes of <body> if it is not the running game]
const TITLE = (mode) => `touch touch-tidy ${mode}`, HIDE = (h, id) => h.replace(new RegExp(`(<div id="${id}" class="screen) hidden`), "$1");
const pick = (h, id) => h.replace(/origin-btn active/, "origin-btn").replace(new RegExp(`class="origin-btn( [\\w-]+)?" type="button" data-origin="${id}"`), `class="origin-btn$1 active" type="button" data-origin="${id}"`);
const PLANES = ["B-2 SPIRIT", "B-52", "F-35", "AH-64 Apache", "UH-60 Black Hawk", "A400M", "Airliner", "Private Jet"];
const PHONE = (screen, banner) => written("src/city/campaign_ui.js", "root.innerHTML =").replace(/^/, `<div id="campaignPhone" class="campaign-phone-layer open">`).replace("<main class='campaign-phone-screen'>", "$&" + screen).replace("campaign-noti-banner'", banner ? "campaign-noti-banner in'" : "campaign-noti-banner'") + "</div>";
export const STATES = {
  "title, Gang Life": () => [page("title"), "", TITLE("mode-city")],
  "title, the Pilot and his aircraft": () => [pick(page("title"), "pilot").replace(/(id="originPlaneWrap"[^>]*) style="display:none"/, "$1").replace(/(<div id="originPlaneSelect"[^>]*>)/, "$1" + PLANES.map((n, i) => `<button type="button" class="origin-plane-btn${i ? "" : " active"}">${n}</button>`).join("")), "", TITLE("mode-city")],
  "title, Frontier": () => [page("title").replace(/GANG <span class="z">LIFE<\/span>/, 'FRONT<span class="z">IER</span>').replace("Make money any way you can. Cops escalate to five stars.", "A coach puts you down by the road with forty dollars. It will be dark at eight.").replace("Open-world crime", "SIXTEEN TOWNS / ONE LIFE").replace(/<button class="origin-btn[^>]*data-origin="(?!exec|pilot)\w+"[\s\S]*?<\/button>/g, "").replace("The Executive", "The Settler"), "", TITLE("mode-city")],
  "title, Prison Escape": () => [page("title"), "", TITLE("")],
  "title, Gun Game": () => [page("title").replace(/(<div id="gungameMapSelect"[^>]*>)/, "$1" + ["Refinery", "Old Town"].map((n, i) => `<button type="button" class="gg-map-btn${i ? "" : " active"}"><span>${n}</span><small>Close and loud</small></button>`).join("")), "", TITLE("mode-gungame")],
  "title, Shark Sim": () => [page("title").replace(/<\/div>\s*$/, `<div id="sharkTitle"><div class="st-head"><div class="st-mark">SHARK SIM</div><div class="st-tag">You are the shark</div><div class="st-ladder">${["Bull shark", "Hammerhead", "Great white", "Megalodon"].map((n, i) => `<span${i === 3 ? ' class="st-top"' : ""}>${n}</span>`).join("<i>›</i>")}</div></div><div class="st-mid"><button class="st-play">Play</button><div class="st-quality"><span>Graphics</span><div class="st-seg"><button>Fast</button><button class="active">Medium</button><button>Best</button></div></div></div><div class="st-foot"><div class="st-keys"><span class="st-k st-touch"><kbd>Stick</kbd><span>swim, rim to lunge</span></span><span class="st-k st-touch"><kbd>Rise / Dive</kbd><span>the two buttons</span></span><span class="st-k"><kbd>Bite</kbd><span>automatic. Eat or starve</span></span></div><div class="st-more on"><span>More games</span>${["Gang Life", "Prison Escape", "Disaster Survival", "Gun Game", "The Isles", "NPC War", "Desert Warlord", "Bomb Survivor"].map((n) => `<button>${n}</button>`).join("")}</div></div></div></div>`), "", TITLE("mode-survival mode-sharksim")],
  "title, Disaster Survival": () => [page("title"), "", TITLE("mode-survival")],
  "pause": () => [HUD({}) + BAR(3) + HIDE(page("pause"), "pause").replace(/(id="resumeBtn">Resume<\/button>)/, `$1<button id="settingsOpenBtn" class="btn">Settings</button>`), "", TITLE("mode-city")],
  "pause, with another life waiting": () => [HUD({}) + BAR(3) + HIDE(page("pause"), "pause").replace(/(id="resumeBtn">Resume<\/button>)/, `$1<button id="settingsOpenBtn" class="btn">Settings</button><button id="pauseLivesBtn" class="btn">Another life</button>`), "", TITLE("mode-city")],
  "another life": () => [foot({}) + inl("src/city/origins.js", "originWheel", `<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px"><b>SWITCH CHARACTER</b><button style="min-height:44px;padding:0 16px;margin:-6px -6px 0 0;border:1px solid #333c4b;font:inherit">Close</button></div>` + ["The Executive", "The Pilot", "The Racer", "The Captain", "The President", "The Hustler", "The Debtor", "The Marked"].map((n, i) => `<button data-char="${i}" style="display:flex;align-items:center;gap:10px;width:100%;margin:5px 0;padding:9px 11px;border:1px solid #333c4b;font:inherit;text-align:left"><span style="font-size:20px">*</span><span style="flex:1"><b>${n}</b><br><span style="font-weight:500;font-size:12px">Money, a tower, and a way down</span></span><span style="font-size:12px">$12,400</span></button>`).join(""))],
  "pause, Shark Sim": () => [HIDE(page("pause"), "pause").replace(/(id="resumeBtn">Resume<\/button>)/, `$1<button id="settingsOpenBtn" class="btn">Settings</button><button id="sharkRestartBtn" class="btn">Restart</button>`), "", TITLE("mode-survival mode-sharksim")],
  "settings": () => { const row = (id, l) => `<div class="stg-row"><label for="${id}">${l}</label><input type="range" id="${id}"><span class="stg-val">Balanced (capped)</span></div>`; const h = written("src/systems/settings.js", "panel.innerHTML =").replace("<div class='stg-note' id='stgQualityNote'>", row("stgQuality", "Quality tier") + "$&Hosting multiplayer caps the top tier at Balanced right now.").replace("Close <b>[Esc]</b>", "Tap <b>Done</b> to close"); return [`<div id="settingsPanel" style="display:block">${h}</div>`, "", TITLE("mode-city")]; },
  "end of the prison": () => [HIDE(page("escEnd"), "escEnd").replace(/id="escEndLine">/, "$&The door was open. Nobody came after you, that night or the next.").replace(/(id="escEndAgain"[^>]*>Play Again<\/button>)/, `$1<button id="backToStreetsBtn" class="btn" type="button">Back to the Streets</button>`), "", TITLE("")],
  "disaster, you won": () => [HIDE(page("survwin"), "survwin"), "", TITLE("mode-survival")],
  "disaster, you lost": () => [HIDE(page("survlose"), "survlose"), "", TITLE("mode-survival")],
  "Gun Game, the table": () => [HIDE(page("survwin"), "survwin").replace(/(<\/div>\s*)(<button class="btn" id="survAgainBtn")/, `$1<div class="gg-standings">${Array.from({ length: 7 }, (_, i) => `<div class="gg-row${i === 6 ? " you gap" : ""}"><span class="gg-pl">${i + 1}</span><span class="gg-nm">Marcus Webb</span><span class="gg-mini">${"<i></i>".repeat(12)}</span><span class="gg-k">9</span></div>`).join("")}</div>$2`), "", TITLE("mode-gungame")],
  "game over": () => [inl("src/city/death.js", "cityGameOver", written("src/city/death.js", "goCard.innerHTML =").replace(/(id='cityGameOverSub'[^>]*>)/, "$1Shot by Lieutenant Marcus Montgomery. Your story ends here."), "display:flex"), "", TITLE("mode-city")],
  "dead": () => [HUD({ stars: 1 }) + inl("src/city/death.js", "cityWasted", `<div style="font-size:clamp(54px,12vw,140px);font-weight:700;letter-spacing:4px">WASTED</div>`, "display:flex") + DEATHCARD, "", PLAY + " city-dead"],
  "dead, watching him": () => [HUD({}) + DEATHCARD.replace(/(<\/span>)/, `$1<i class="dc-hp"><u style="width:60%;background:#6fd36a"></u></i>`).replace(/<button[^>]*>Watch<\/button>/, ""), "", PLAY + " city-dead"],
  "dead, the replay": () => [HUD({}) + `<div id="killReplay" style="display:flex"><div><b>Lieutenant Montgomery</b><span>Secret Service  ·  M4 Carbine  ·  headshot  ·  134 m</span></div><button type="button">Skip</button></div>`, "", PLAY + " city-dead"],
  "on foot": () => [foot({ stars: 1, obj: "Take the post to Rivergate before eight" }) + FEED(2) + PICK(3)],
  "on foot, a full bag, rich": () => [foot({ stars: 1, bar: 9, cash: "$12,480,300" }) + FEED(3) + PICK(3)],
  "on foot, armed": () => [foot({ gun: 1, scope: 1, stars: 1, bar: 7 }) + FEED(2) + PICK(2)],
  "armed, and somebody asks": () => [foot({ gun: 1, scope: 1, stars: 1, bar: 7 }) + CINE(["Do it", "Take her alive", "Let her go home"], 0), "cine-prompt-open"],
  "somebody asks, and you draw your gun": () => [foot({ gun: 1, scope: 1, stars: 1, bar: 7 }) + CINE(["If they come for me, help me", "Money for the treasury", "Nothing at all, thank you"]), "cine-prompt-open"],
  "somebody asks, a full bag": () => [foot({ stars: 1, bar: 9 }) + CINE(["Do it", "Take her alive", "Let her go home"]), "cine-prompt-open"],
  "somebody asks, one answer": () => [foot({}) + CINE(["Understood"]), "cine-prompt-open"],
  "a man's verbs, a full bag": () => [foot({ bar: 9 }) + DOCK(["Grab", "Shove", "Tackle"], "Marcus Webb")],
  "somebody asks, three long answers": () => [foot({ stars: 1 }) + CINE(["If they come for me, help me", "Money for the treasury", "Nothing at all, thank you"]), "cine-prompt-open"],
  "the room by the week": () => [foot({}) + DOCK(["Take it", "Buy it", "Not today"], "Mrs. Marek", 1)],
  "on the bank's steps": () => [foot({}) + DOCK(["What thing?", "Your wife should know about Thursdays"], "Martin Crewe", 1)],
  "before the casino": () => [foot({}) + DOCK(["Mrs. Ames kept your letter", "Here's twelve thousand", "Hand it over"], "Victor Sloan", 1)],
  "at the garages of the Bullring": () => [foot({}) + DOCK(["What do I do about him?", "How do you take turn two?"], "Walt Pryce", 1)],
  "rent day": () => [foot({}) + DOCK(["Pay $400", "Tomorrow", "I'm leaving"], "Mrs. Marek", 1)],
  "a man's verbs": () => [foot({}) + DOCK(["Grab", "Shove", "Tackle"], "Marcus Webb")],
  "at a counter": () => [foot({}) + DOCK(["Silver Chain $120", "Gold Watch $400", "More"], "Jeweler", 1)],
  "at a counter, a full bag": () => [foot({ bar: 9, stars: 1 }) + DOCK(["Silver Chain $120", "Gold Watch $400", "More"], "Jeweler", 1)],
  "a man before him": () => [foot({}) + DOCK(["Grab"], "Marcus Webb")],
  "a car door, and a man beside it": () => [foot({}) + DOCK(["Drive", "Grab"], "Marcus Webb")],
  "a gun on the grocer": () => [foot({ gun: 1, stars: 1, bar: 5 }) + DOCK(["Rob $450", "Extort"], "Mrs. Marek")],
  "a gun on the grocer, a rifle": () => [foot({ gun: 1, scope: 1, stars: 1, bar: 7 }) + DOCK(["Rob $450", "Extort"], "Mrs. Marek")],
  "a man in his hands": () => [foot({}) + DOCK(["Throw", "Drop", "More"], "Marcus Webb")],
  "at the pump": (S) => { const d = deck("drive", drive, S, { stars: 1 }); d[0] += DOCK(["Fill up $45"], "Pump"); return d; },
  "a man at the car's window": (S) => { const d = deck("drive", drive, S, { stars: 1 }); d[0] += DOCK(["Pay $120", "Say sorry", "More"], ""); return d; },
  "on a bench, tired": (S) => { const d = standing(S, {}, "STAND UP"); d[0] += DOCK(["Sleep here"], "The bench"); return d; },
  "at the President's desk": () => [foot({}) + DOCK(["Answer phone", "Folders 3", "More"], "")],
  "Frontier: two offers": () => [foot({}) + DOCK(["I can drive", "I have no car"], "A woman with a truck", 1)],
  "Frontier: two long offers": () => [foot({}) + DOCK(["Who pays around here?", "Your truck is outside"], "Nell", 1)],
  "Frontier: a load of powder": () => [foot({}) + DOCK(["Load 12, $1,344", "Take one, $112"], "Powder, $112 a crate", 1)],
  "Frontier: a crate in both arms": () => [foot({}) + DOCK(["Into the bed", "Put it down"], "A case of medicine", 1)],
  "Frontier: the longest word": () => [foot({}) + DOCK(["There will be a hole in your wall", "Something for a wall. $600"], "Prison officer", 1)],
  "Hands up, five stars, armed": () => [foot({ gun: 1, stars: 1, bar: 7 }) + DOCK(["Hands up"], "Soldiers", 0, 0) + FEED(3)],
  "waypoint on foot": () => [foot({}) + WAY],
  "a delivery on foot": () => [foot({}) + CARGO()],
  "driving": (S) => deck("drive", drive, S, { stars: 1, obj: "Drive her to Rivergate", more: FEED(2) }),
  "driving, gun in hand": (S) => deck("drive", drive + " fire", S, { stars: 1, bar: 7, more: PICK(2) }),
  "driving a delivery": (S) => deck("drive", drive, S, { more: CARGO() + WAY }),
  "driving, posted limit and fuel": (S) => deck("drive", drive + " cluster", S, { stars: 1, more: FEED(2) }),
  "riding, he asks where to": (S) => deck("pax", "take dial exit", S, { cls: "cine-prompt-open", more: CINE(["The Capitol", "Home"], 0) }),
  "helicopter, armed": (S) => deck("flight", "pwrUp pwrDn dial exit fire flare", S, { stars: 1 }),
  "bomber": (S) => deck("flight", "pwrUp pwrDn dial exit fire flare bomb stores", S, { stores: 4 }),
  "fighter, a missile on its way": (S) => { const d = deck("flight", "pwrUp pwrDn dial exit fire flare", S, { stars: 5 }); d[0] = d[0].replace(/(id="tvFlare" class="[^"]*)/, "$1 is-now").replace(/(id="tvFire" class="[^"]*)/, "$1 is-gun"); return d; },
  "falling": (S) => vehicle(pill("tvChute", "PULL", "tv-big tv-go"), S),
  "boat": (S) => vehicle(pill("tvBrake", "ASTERN", "tv-big tv-warn"), S, { exit: "GET UP", stars: 1 }),
  "tank": (S) => vehicle(pill("tvHoming", "HOMING", "tv-sm") + pill("tvFire", "", "tv-fire"), S, { exit: "CLIMB OUT", stars: 1 }),
  "rocket truck": (S) => vehicle(pill("tvTarget", "TARGET", "tv-sm tv-go") + pill("tvFire", "", "tv-fire"), S, { exit: "GET OUT", more: inl("src/city/militaryvehicles.js", "cityLauncherHud", "PATRIOT M903 * 4 PAC-3 * TARGET 1240m * READY * TAP FIRE") }),
  "swimming, at the quay": (S) => vehicle(pill("tvDive", "DIVE", "tv-big") + pill("tvRise", "RISE", "tv-big tv-go"), S, { more: DOCK(["Climb out"], "") }),
  "on a horse, armed": (S) => standing(S, { gun: 1, stars: 1, bar: 5 }, "GET OFF"),
  "sitting on a bench": (S) => standing(S, {}, "STAND UP"),
  "cuffed": () => [foot({ stars: 1 }), "cuffed"],
  "a lift, five floors": (S) => [foot({ gun: 1, bar: 5 }) + LIFT(5, S)],
  "a lift, sixteen floors": (S) => [foot({ gun: 1, bar: 5 }) + LIFT(16, S)],
  "the big map": () => [`<div id="fullMap"><div class="fullmap-shell panel"><canvas id="fullMapCanvas" width="960" height="620"></canvas><div class="fullmap-head"><div class="fullmap-titlechip"><b id="fullMapTitle">THE CITY OF LIBERTYVILLE</b><span id="fullMapPlaceHint">Tap to place a waypoint</span></div><button id="fullMapClose" type="button">Close</button></div><div id="fullMapZoom"><button id="fullMapZoomIn" type="button">+</button><button id="fullMapZoomOut" type="button">-</button></div><div class="fullmap-foot"><button id="fullMapKeyBtn" type="button" class="fullmap-keybtn">Key</button><span id="fullMapReadout">1.2 km north east, Rivergate</span><div class="fullmap-actions"><button id="fullMapLaunch" type="button" class="fullmap-launch">Launch Patriot</button><button id="fullMapClear" type="button" class="fullmap-clear">Clear waypoint</button></div></div></div></div>`, "full-map-open"],
  "contracts board": () => [HUD({}) + inl("src/city/contracts.js", "cityOrderBoard", `<div style="font-size:20px;margin-bottom:2px">Contracts</div>` + ["The Vipers", "The Cause"].map((f) => `<div style="margin:10px 0 4px;font-size:13px">${f} * Soldier</div>` + ["Collect from the laundromat on Fifth $1,200 Big Tony", "Bring a van to the docks tonight $3,400 Ada", "Somebody talks too much $5,000 Big Tony", "Watch the door at the club $800 Ada"].map((t) => `<div data-act="take" style="padding:8px 0;min-height:34px">${t}</div>`).join("") + `<div data-act="leave" style="padding:7px 0;min-height:30px;font-size:12px">Leave the ${f}</div>`).join("") + `<div data-act="close" style="margin-top:12px;padding:9px 0;min-height:34px;font-size:13px">Close</div>`)],
  "the Hitman's telephone, the job": () => [foot({ gun: 1, bar: 5 }) + PHONE(`<article class="campaign-mission-card"><div class="campaign-eyebrow">CURRENT CONTRACT</div><h2 class="campaign-title campaign-mission-title">The Man at Table Nine</h2><div class="campaign-mission-plate"><div class="campaign-mission-mug"><img width="92" height="112"></div><div class="campaign-mission-plate-side"><span class="campaign-plate-label">MARK</span><b class="campaign-plate-name">Victor Salazar</b><div class="campaign-plate-fact"><span>PLACE</span><b>The Meridian</b></div></div></div><p class="campaign-mission-brief">He eats alone at nine, back to the wall. Two men wait by the door and one more in the car outside.</p><div class="campaign-objectives"><div class="campaign-objective"><span class="campaign-objective-mark">*</span><span>Reach the Meridian before nine</span></div><div class="campaign-objective"><span class="campaign-objective-mark">*</span><span>Leave by the kitchen</span></div></div></article>`, 1), "campaign-phone-open campaign-active"],
};
// ---- WHAT STANDS ON THE GLASS: [selector, its name ("" = its own words), tap | word | sheet]
const ITEMS = [["#hudPauseBtn", "pause", "tap"], ["#cRadar", "radar", "tap"], ["#cMoney", "cash", "word"], ["#cStarsWrap", "stars", "word"], ["#cObj", "objective", "word"], ["#tstick", "stick", "tap"], ["#tbtns .tbtn", "", "tap"], ["#tveh .tvbtn", "", "tap"], ["#tvDial", "dial", "word"], ["#tvStores", "stores", "tap"], ["#tExit", "way out", "tap"], ["#hotbar .hb", "slot", "tap"], ["#survVerbs .svbtn", "", "tap"], ["#survVerbs .sv-who", "his name", "word"], [".cine-ans", "", "tap"], ["#cityKillFeed .kf", "who shot whom", "word"], ["#pickupFeed .pnRow", "picked up", "word"], ["#waypointGuide", "way arrow", "word"], ["#cityGigBar", "cargo bar", "word"], ["#cCluster", "limit and fuel", "word"], ["#cityLauncherHud", "launcher line", "word"], ["#citySwimPrompt .tpill", "climb out", "tap"], ["#cityWasted > div", "", "word"], ["#deathCard .dc-who", "who did it", "word"], ["#deathCard button", "", "tap"], ["#killReplay > div", "the replay", "word"], ["#killReplay button", "", "tap"], ["#cityGameOver > div", "", "word"], ["#cityGameOver button", "", "tap"], ["#fullMap button", "", "tap"], [".fullmap-titlechip", "map title", "word"], ["#fullMapReadout", "map readout", "word"], ["#cityOrderBoard", "board", "sheet"], ["#cityOrderBoard [data-act]", "", "tap"], ["#liftPanel button", "", "tap"],
  ["#title button", "", "tap"], ["#title summary", "", "tap"], ["#title .logo", "", "word"], ["#title .sub", "", "word"], ["#sharkTitle .st-mark", "", "word"], ["#sharkTitle .st-keys", "keys line", "word"], ["#pause .card-box", "card", "sheet"], ["#pause button", "", "tap"], ["#pause .logo", "", "word"], ["#escEnd button", "", "tap"], ["#escEnd .end-line", "his line", "word"], ["#survwin .card-box, #survlose .card-box", "card", "sheet"], ["#survwin button, #survlose button", "", "tap"], ["#survwin .logo, #survlose .logo", "", "word"], ["#originWheel", "card", "sheet"], ["#originWheel button", "", "tap"], ["#settingsPanel", "card", "sheet"], ["#settingsPanel .stg-title", "", "word"], ["#settingsPanel label, #settingsPanel input[type='range']", "setting", "tap"], ["#settingsPanel button", "", "tap"], [".campaign-phone-device", "handset", "sheet"], [".campaign-phone-close", "put away x", "tap"], [".campaign-phone-home", "home bar", "word"], [".campaign-phone-nav button", "", "tap"], [".campaign-noti-banner", "banner", "tap"], [".campaign-phone-app-title", "", "word"], [".campaign-phone-clock", "clock", "word"], [".campaign-phone-battery", "battery", "word"], [".campaign-mission-title", "", "word"]];
const NICE = { tfire: "FIRE", tjump: "jump", tswap: "swap", treload: "reload", taim: "aim", tvFire: "FIRE", tvUp: "power up", tvDown: "power down", tvBomb: "bomb", tvFlare: "flares", tvView: "VIEW" };
// what must be on the glass without a scroll
const FIRST = /^\[(Close|Another life|Play|Resume|Settings|Restart|Try Again|Main Menu|Done|START A NEW LIFE|Play Again|Back to the Streets)\]$/;

const W = (r) => Math.round(r.r - r.l), H = (r) => Math.round(r.b - r.t), AT = (r) => [r.l, r.t].map(Math.round).join(",") + "," + W(r) + "," + H(r);
const zOf = (e) => { let z = 0; for (let u = e; u && u.tag && u.tag !== "body"; u = u.up) if (u.cs["z-index"] && u.cs["z-index"] !== "auto") z = parseFloat(u.cs["z-index"]) || 0; return z; };      // (the outermost box that has a height of its own)
export function look(name, S, add) {
  const [html, cls, body] = STATES[name](S), T = build(html + (add ? `<div id="glassAdd" style="position:static">${add}</div>` : ""), S, cls || "", body || PLAY), L = [];
  const put = (e, n, k) => {
    if (!seen(e) || e.r.r - e.r.l < 1 || e.r.b - e.r.t < 1) return; let v = { ...e.r }, cut = 0, roll = 0, page = 0, sheet = null;
    for (let u = e.up; u && u.tag !== "#" && u.tag !== "html" && u.tag !== "body"; u = u.up) { if (L.some((x) => x.k === "sheet" && x.e === u)) sheet = u; const o = (u.cs.overflow || "") + " " + (u.cs["overflow-y"] || "") + " " + (u.cs["overflow-x"] || ""); if (!u.r || !/auto|scroll|hidden/.test(o)) { if (u.cs.position === "fixed") break; continue; } const b0 = v.b - v.t; v = { l: Math.max(v.l, u.r.l), t: Math.max(v.t, u.r.t), r: Math.min(v.r, u.r.r), b: Math.min(v.b, u.r.b) }; if (/auto|scroll/.test(o)) { page = 1; if (v.b - v.t < b0 - 4 || v.r - v.l < 4) roll = 1; } else if ((v.b - v.t < b0 - 4 || v.r - v.l < 4) && !roll) cut = 1; if (u.cs.position === "fixed") break; }
    L.push({ n: n || NICE[e.id] || "[" + words1(e).slice(0, 26) + "]", k, r: e.r, v, cut, roll: roll || (page && (e.r.b > S.h + 0.5 || e.r.r > S.w + 0.5 || e.r.l < -0.5) ? 1 : 0), page, stick: e.cs.position === "sticky", e, sheet: sheet || (k === "sheet" ? e : null), z: zOf(e) });
  };
  for (const [s, n, k] of ITEMS) for (const e of q(T, s)) put(e, n, k);
  if (add) for (const e of (q(T, "#glassAdd")[0] || { kids: [] }).kids) if (e.tag) put(e, "YOURS " + (e.id || words1(e).slice(0, 20)), e.tag === "button" || q(e.up, "button").length ? "tap" : "word");
  return { L, T };
}
export function faults(name, S, add) {
  const { L } = look(name, S, add), out = [], s = S.safe, say = (k, a, t) => out.push([k, a, t]);
  L.forEach((a, i) => {
    const r = a.r, small = Math.min(W(r), H(r)) < 40, scrolled = a.roll;
    if (a.k === "sheet") { if (r.t < -0.5 || r.b > S.h + 0.5 || r.l < -0.5 || r.r > S.w + 0.5) say(5, a.n + " larger than the glass", AT(r)); return; }
    if (a.cut) say(5, a.n + " cut off", AT(r)); else if (scrolled) { if (FIRST.test(a.n)) say(5, a.n + " only after a scroll", Math.round(r.b - S.h) + " px lower"); }
    else if (r.l < -0.5 || r.t < -0.5 || r.r > S.w + 0.5 || r.b > S.h + 0.5) say(5, a.n + " off the glass", AT(r));
    else if (r.t < s.top - 4 || r.b > S.h - s.bottom + 4 || (!a.page && (r.l < s.left - 1 || r.r > S.w - s.right + 1))) say(a.k === "tap" ? 3 : 2, a.n + " in the notch or home bar", AT(r));
    if (a.k === "tap" && small && a.n !== "radar") say(1, a.n + " small", W(r) + "x" + H(r));
    if (scrolled || a.cut) return;
    for (let j = i + 1; j < L.length; j++) {
      const b = L[j]; if (b.k === "sheet" || b.roll || b.cut || a.stick !== b.stick) continue; const w = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l), h = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t); if (w <= 3 || h <= 3) continue;
      if (q(a.e, "*").includes(b.e) || (a.n === "slot" && b.n === "slot") || /cityWasted/.test(a.e.up.id + b.e.up.id) || (a.sheet !== b.sheet && (a.sheet ? a.z >= b.z : b.z >= a.z)) || (/stick|radar/.test(a.n + b.n) && w * h < 120)) continue; if (/stick/.test(a.n + b.n) && /slot/.test(a.n + b.n) && h < 16) continue;
      if (a.n === "banner" || b.n === "banner") continue;      // (it drops over the page, and goes)
      say(a.k === "tap" && b.k === "tap" ? 4 : a.k === "word" && b.k === "word" ? 2 : 3, a.n + " on " + b.n, Math.round(w) + "x" + Math.round(h));
    }
  });
  return out;
}

// ------------------------------------------------------------ asked from the command line
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const A = process.argv.slice(2), opt = (k) => { const i = A.indexOf(k); if (i < 0) return null; const v = A[i + 1]; A.splice(i, 2); return v; }, flag = (k) => { const i = A.indexOf(k); if (i < 0) return false; A.splice(i, 1); return true; };
  const on = opt("--on"), why = opt("--why"), sheet = opt("--css"), show = flag("--show"), far = A[A.indexOf("--reach") + 1], reach = flag("--reach"), list = flag("--list"); let add = opt("--add"); const t0 = Date.now();
  if (reach && /^\d+$/.test(far || "")) A.splice(A.indexOf(far), 1); const FAR = reach && /^\d+$/.test(far || "") ? +far : 260;
  if (sheet) SHEETS.push(readFileSync(sheet, "utf8"));
  if (list) { console.log("STATES\n  " + Object.keys(STATES).join("\n  ") + "\nPHONES\n  " + Object.keys(PHONES).join("\n  ")); process.exit(0); }
  const file = add && add.match(/^(src\/[\w/]+\.js)#([\w-]+)$/); if (file) { const css = cssOf(file[1], file[2]); if (!css) { console.log("no cssText for " + file[2] + " in " + file[1]); process.exit(1); } add = `<div id="${file[2]}" style="${css};display:block">Your words here</div>`; }
  const want = A[0] ? new RegExp(A[0], "i") : null, names = Object.keys(STATES).filter((n) => !want || want.test(n)), phones = Object.keys(PHONES).filter((p) => !on || p.toLowerCase().includes(on.toLowerCase())); if (!names.length || !phones.length) { console.log("nothing by that name; ask --list"); process.exit(1); }
  if (why) for (const n of names) for (const p of phones) for (const e of q(look(n, PHONES[p], add).T, why)) { console.log(p + " | " + n + " | " + (e.r ? AT(e.r) : "not drawn")); for (const k in e.pick) if (!/^(background|color|box-shadow|text-shadow|transition|cursor|border-color|font-family)/.test(k)) console.log("   " + (k + ": " + e.pick[k].v + " ").padEnd(64) + (e.pick[k].r ? e.pick[k].r.from + "  " + e.pick[k].r.sel : "")); }
  else if (show) for (const n of names) for (const p of phones) console.log(p + " | " + n + "\n   " + look(n, PHONES[p], add).L.map((x) => x.n + " " + AT(x.r) + (x.roll ? " (scroll)" : "")).join("  "));
  else if (reach) {
    const G = {}; for (const n of names) for (const p of phones) { const S = PHONES[p]; for (const x of look(n, S, add).L) { if (x.k !== "tap" || x.roll || /^(pause|radar|stick|slot)$/.test(x.n)) continue; const y = (x.r.t + x.r.b) / 2, d = Math.round(Math.min(Math.hypot(x.r.l, S.h - y), Math.hypot(S.w - x.r.r, S.h - y))); if (d > FAR) { const g = G[x.n + " | " + n] || (G[x.n + " | " + n] = {}); g[p] = Math.max(g[p] || 0, d); } } }
    console.log("px from the nearer lower corner, over " + FAR + ":"); for (const k of Object.keys(G).sort((a, b) => Math.max(...Object.values(G[b])) - Math.max(...Object.values(G[a])))) console.log("  " + k.padEnd(60) + Object.entries(G[k]).map(([p, d]) => p + ": " + d).join("; "));
  } else {
    const G = new Map(); for (const n of names) for (const p of phones) for (const [k, a, t] of faults(n, PHONES[p], add)) { if (add && !/YOURS/.test(a)) continue; if (!G.has(k + a)) G.set(k + a, { k, a, ph: {}, st: new Set() }); const g = G.get(k + a); if (!(parseFloat(g.ph[p]) >= parseFloat(t))) g.ph[p] = t; g.st.add(n); }
    const L = [...G.values()].sort((x, y) => y.k - x.k || Object.keys(y.ph).length - Object.keys(x.ph).length); for (const g of L) console.log(g.k + "  " + g.a.padEnd(46) + Object.entries(g.ph).map(([p, t]) => p + ": " + t).join("; ") + "  | " + [...g.st].slice(0, 3).join(", ") + (g.st.size > 3 ? " and " + (g.st.size - 3) + " more" : ""));
    console.log((L.length || "no") + " kinds of fault in " + names.length + " states on " + phones.length + " phones, " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
  }
}

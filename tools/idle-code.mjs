/* CODE THAT IS DONE IS PUT AWAY (the release build; tools/build-web-release.mjs calls it).

   Safari never lets go of what it compiled. A function that has run 34 times, or looped 500, gets machine code and a
   record for every place that reads a property or calls, and those stay as long as the page does, run or not: the
   builders of the world ran once behind the loading screen, and their code weighed as much as the game that came
   after (measured in jsc with the whole game: tools/code-weight.mjs).

   What does go is code whose functions are gone. So a function the game stops using (tools/idle-code.json, made by
   code-weight.mjs from a run of the game) is not run where it stands. In its place stands a short one of the same
   name; the first call makes the real one from its own text, in the same closure, and it is kept for as long as it is
   called. Every TURN seconds the page sweeps: what was not called for a whole turn is let go, text, code, records and
   all, and is made again if it is ever asked for. Nothing that lives in the closure moves: the same names, the same
   values.

   The text is compiled by a direct eval, which is the one way to make code inside a closure that exists already. It
   stands in a function of its own, called once a making: Safari keeps what an eval made with the function that
   called it, and that one is rarely warm, so it goes too.

   Which functions may stand like this is read from the code, not trusted to the list: no `this`, `arguments`,
   `super` or `new.target` of their own, no name from a block around them, and never called with `new`. */
import { createHash } from "node:crypto";
import { parseAst } from "rollup/parseAst";

export const TURN = 30;                         // seconds between sweeps: a function goes after 30 to 60 without a call
const MIN = 400;                                // letters; a shorter one weighs no more than what would stand for it
const FN = /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/;
const EVAL = "__cbzEval";                       // (the minifier must not see an eval: it would leave every name of the file long)
export const PAGE = `<script>(function(w){var L=w.__cbzIdle=[];setInterval(function(){for(var i=0;i<L.length;i++)L[i]()},${TURN}e3)})(window)</script>`;

const kids = (n, f) => { for (const k in n) { const v = n[k]; if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === "string") f(x, k); } else if (v && typeof v.type === "string") f(v, k); } };
const ids = (p, out = []) => {                   // the names a pattern makes
  if (!p) return out;
  if (p.type === "Identifier") out.push(p);
  else if (p.type === "ObjectPattern") for (const q of p.properties) ids(q.type === "RestElement" ? q.argument : q.value, out);
  else if (p.type === "ArrayPattern") for (const q of p.elements) ids(q, out);
  else if (p.type === "AssignmentPattern") ids(p.left, out);
  else if (p.type === "RestElement") ids(p.argument, out);
  return out;
};

// every place that reads, calls or sets a name, and what the name is there: [{id, call, write, fn, b: {at, fn, kind, decl, sets}}]
// (fn: the scope of the function it stands in)
function places(ast) {
  const scope = (up, fn, node) => ({ up, fn, node, names: new Map() });
  const page = scope(null, true, { type: "Program", body: ast.body }), uses = [];

  const put = (s, name, kind, decl) => {
    const b = s.names.get(name);
    if (b) { b.kind = "many"; return b; }
    const n = { at: s, name, kind, sets: 0, decl }; s.names.set(name, n); return n;
  };
  // what a block or a body declares, known before anything in it is read
  const lexical = (list, s, body) => {
    for (const n of list) {
      if (n.type === "FunctionDeclaration") put(s, n.id.name, body ? "once" : "block", n);
      else if (n.type === "ClassDeclaration") put(s, n.id.name, "block");
      else if (n.type === "VariableDeclaration" && n.kind !== "var") for (const d of n.declarations) for (const id of ids(d.id)) put(s, id.name, body ? "once" : "block", n);
    }
  };
  const hoisted = (n, s, top) => {            // every var below, not into other functions; functions in blocks of sloppy code reach out too
    if (FN.test(n.type) || n.type.startsWith("Class")) return;
    if (n.type === "VariableDeclaration" && n.kind === "var") for (const d of n.declarations) for (const id of ids(d.id)) put(s, id.name, top.has(n) && n.declarations.length ? "once" : "many");
    if (!top.has(n) && (n.type === "BlockStatement" || n.type === "SwitchCase")) for (const q of n.body || n.consequent) if (q.type === "FunctionDeclaration") put(s, q.id.name, "many");
    kids(n, (q) => hoisted(q, s, top));
  };

  const pattern = (p, s, declares) => {        // a place that is written: names count as set, the rest is read
    if (!p) return;
    switch (p.type) {
      case "Identifier": uses.push({ id: p, s, write: declares ? 1 : 2 }); break;
      case "ObjectPattern": for (const q of p.properties) { if (q.type === "RestElement") pattern(q.argument, s, declares); else { if (q.computed) visit(q.key, s); pattern(q.value, s, declares); } } break;
      case "ArrayPattern": for (const q of p.elements) pattern(q, s, declares); break;
      case "AssignmentPattern": pattern(p.left, s, declares); visit(p.right, s); break;
      case "RestElement": pattern(p.argument, s, declares); break;
      default: visit(p, s);
    }
  };
  function func(n, s) {
    let o = s;
    if (n.type === "FunctionExpression" && n.id) { o = scope(s, false, n); put(o, n.id.name, "block"); }
    const a = scope(o, true, n);
    if (n.type !== "ArrowFunctionExpression") put(a, "arguments", "block");
    for (const p of n.params) for (const id of ids(p)) put(a, id.name, "param");
    for (const p of n.params) pattern(p, a, true);
    if (n.body.type !== "BlockStatement") { return visit(n.body, a); }
    lexical(n.body.body, a, true);
    const top = new Set(n.body.body);
    for (const q of n.body.body) hoisted(q, a, top);
    for (const q of n.body.body) visit(q, a);
  }
  function visit(n, s) {
    if (!n) return;
    if (FN.test(n.type)) return func(n, s);
    switch (n.type) {
      case "Identifier": uses.push({ id: n, s }); return;
      case "CallExpression": if (n.callee.type === "Identifier") uses.push({ id: n.callee, s, call: true }); else visit(n.callee, s); for (const q of n.arguments) visit(q, s); return;
      case "MemberExpression": visit(n.object, s); if (n.computed) visit(n.property, s); return;
      case "Property": if (n.computed) visit(n.key, s); if (n.shorthand) { uses.push({ id: n.value, s, short: true }); } else visit(n.value, s); return;
      case "MethodDefinition": case "PropertyDefinition": if (n.computed) visit(n.key, s);
        if (n.value) { if (FN.test(n.value.type)) visit(n.value, s); else { visit(n.value, scope(s, true, n)); } } return;
      case "StaticBlock": { const f = scope(s, true, n); lexical(n.body, f); for (const q of n.body) hoisted(q, f, new Set()); for (const q of n.body) visit(q, f); return; }
      case "ClassDeclaration": case "ClassExpression": { const c = scope(s, false, n); if (n.id) put(c, n.id.name, "block"); visit(n.superClass, c); for (const q of n.body.body) visit(q, c); return; }
      case "VariableDeclaration": for (const d of n.declarations) { pattern(d.id, s, true); visit(d.init, s); } return;
      case "AssignmentExpression": if (n.operator === "=") pattern(n.left, s); else if (n.left.type === "Identifier") uses.push({ id: n.left, s, write: 2 }); else visit(n.left, s); visit(n.right, s); return;
      case "UpdateExpression": if (n.argument.type === "Identifier") uses.push({ id: n.argument, s, write: 2 }); else visit(n.argument, s); return;
      case "BlockStatement": { const b = scope(s, false, n); lexical(n.body, b); for (const q of n.body) visit(q, b); return; }
      case "ForStatement": case "ForInStatement": case "ForOfStatement": { const b = scope(s, false, n), h = n.type === "ForStatement" ? n.init : n.left;
        if (h?.type === "VariableDeclaration") lexical([h], b);
        if (n.type === "ForStatement") { visit(h, b); visit(n.test, b); visit(n.update, b); }
        else { if (h.type === "VariableDeclaration") for (const d of h.declarations) { const k = uses.length; pattern(d.id, b, true); if (h.kind === "var") for (let i = k; i < uses.length; i++) if (uses[i].write) uses[i].write = 2; } else pattern(h, b); visit(n.right, b); }
        visit(n.body, b); return; }
      case "SwitchStatement": { visit(n.discriminant, s); const b = scope(s, false, n); for (const c of n.cases) lexical(c.consequent, b); for (const c of n.cases) { visit(c.test, b); for (const q of c.consequent) visit(q, b); } return; }
      case "CatchClause": { const b = scope(s, false, n); for (const id of ids(n.param)) put(b, id.name, "block"); pattern(n.param, b, true); visit(n.body, b); return; }
      case "LabeledStatement": visit(n.body, s); return;
      case "BreakStatement": case "ContinueStatement": return;
      case "WithStatement": throw new Error("with");
      default: kids(n, (q) => visit(q, s));
    }
  }
  const top = new Set(ast.body);
  for (const q of ast.body) { lexical([q], page, false); hoisted(q, page, new Set()); }
  for (const q of ast.body) visit(q, page);

  const find = (s, name) => { for (; s; s = s.up) { const b = s.names.get(name); if (b) return b; } return null; };
  const fnOf = (s) => { while (!s.fn) s = s.up; return s; };
  for (const u of uses) { u.b = find(u.s, u.id.name); u.fn = fnOf(u.s); if (u.b) u.b.fn ||= fnOf(u.b.at); if (u.b && u.write) { if (u.write === 2) u.b.sets = 9; else u.b.sets++; } }
  return uses;
}

/* The functions that stand directly in a module's closure, each with a name that lasts: its own, or that of the place
   it is put in, and a number if the name comes twice. null: not a closed module. */
export function standing(code) {
  const ast = parseAst(code), out = [], seen = new Map();
  const mods = [];
  for (const n of ast.body) {
    let c = n.type === "ExpressionStatement" ? n.expression : null;
    while (c && (c.type === "UnaryExpression" || c.type === "ParenthesizedExpression")) c = c.argument || c.expression;
    if (c?.type !== "CallExpression") continue;
    const f = c.callee.type === "MemberExpression" ? c.callee.object : c.callee;
    if (FN.test(f.type) && f.body.type === "BlockStatement" && !f.async && !f.generator) mods.push(f);
  }
  mods.forEach((mod, m) => {
    // blocks: the names of the blocks (and loops and catches) between the module's own body and the function
    const walk = (n, name, blocks, way) => {
      if (FN.test(n.type)) {
        const own = String(n.id?.name || name || "fn"), k = (seen.get(own) || 0) + 1; seen.set(own, k);
        out.push({ node: n, mod, m, key: k > 1 ? `${own}#${k}` : own, blocks, way });
        return;
      }
      if (n.type.startsWith("Class")) return;
      let b = blocks;
      if (n !== mod.body && /^(?:BlockStatement|SwitchStatement|For\w*Statement|CatchClause)$/.test(n.type)) {
        const names = [];
        const list = n.type === "BlockStatement" ? n.body : n.type === "SwitchStatement" ? n.cases.flatMap((c) => c.consequent) : n.type === "CatchClause" ? [] : [n.init || n.left].filter(Boolean);
        if (n.type === "CatchClause") names.push(...ids(n.param).map((q) => q.name));
        for (const q of list) { if (q.type === "VariableDeclaration" && q.kind !== "var") for (const d of q.declarations) names.push(...ids(d.id).map((q) => q.name)); else if (/^(?:Function|Class)Declaration$/.test(q.type)) names.push(q.id.name); }
        b = [...blocks, ...names];
      }
      kids(n, (q, k) => walk(q, n.type === "VariableDeclarator" && k === "init" ? n.id.name : n.type === "AssignmentExpression" && k === "right" ? n.left.property?.name || n.left.name : n.type === "Property" && k === "value" ? n.key.name || n.key.value : "", b, q === n.value && n.type === "Property" && (n.method || n.kind !== "init") ? (n.kind !== "init" || q.generator || q.async ? "key" : "method") : n.type === "Property" && k === "key" ? "key" : ""));
    };
    for (const q of mod.params) walk(q, "", ["\0params"], "");
    for (const q of mod.body.body) walk(q, "", [], "");
  });
  return { ast, out, mods };
}

// why a function cannot stand elsewhere, or "" (made: names called with new anywhere)
function unfit(f, made) {
  if (f.way === "key" || f.blocks.includes("\0params")) return "its place";
  const n = f.node; let why = "";
  if (n.type === "FunctionDeclaration" && f.blocks.length) return "in a block";
  if (made.has(n.id?.name) || (f.key !== "fn" && made.has(f.key.replace(/#\d+$/, "")))) return "new";
  const blocks = new Set(f.blocks);
  const own = (q, deep) => {
    if (why) return;
    if (q.type === "ThisExpression" || q.type === "Super" || q.type === "MetaProperty") { if (!deep) why = "this"; return; }
    if (q.type === "Identifier") { if (q.name === "arguments" && !deep) why = "arguments"; else if (blocks.has(q.name)) why = "a block's name"; else if (q.name === "eval") why = "eval"; else if (n.type === "FunctionExpression" && n.id && q.name === n.id.name) why = "its own name"; return; }
    const d = deep || q.type === "FunctionDeclaration" || q.type === "FunctionExpression" || q.type.startsWith("Class");
    kids(q, (x) => own(x, d));
  };
  for (const p of n.params) own(p, false);
  own(n.body, false);
  return why;
}

/* A BRANCH THAT IS NOT TAKEN is compiled with the function it stands in, and for good: half of a big function that
   runs every frame is for moments that are not now. Such a branch (on the list by what it says, as "{" and a hash) is
   put away like a function of its own. It gets the locals it reads as arguments, and hands back those it sets.

   parts: the branches that can go, outermost first, [{n, key, reads, writes, kind}]. Only what is the same by rule:
   nothing that leaves the branch but a return, no this, arguments, yield, var or named function; a local must not change behind the
   branch's back (no inner function sets it; one that an inner function keeps is set once), and one the branch sets is
   seen by no inner function, nor by a catch of the same function.

   And the rest of a function behind a way out: most of what runs every frame is a hook that looks whether there is
   anything to do, and leaves. What stands behind `if (...) return` is a part too; it ends the function, so what it
   sets and returns needs no handing back. */
const PART = 260;
const keyOf = (code, n) => "{" + createHash("sha1").update(code.slice(n.start, n.end)).digest("hex").slice(0, 8);
function parts(code, out, all) {
  const list = [], at = [...all].sort((a, b) => a.id.start - b.id.start);
  const from = (x) => { let lo = 0, hi = at.length; while (lo < hi) { const m = (lo + hi) >> 1; if (at[m].id.start < x) lo = m + 1; else hi = m; } return lo; };
  const inside = new Map(), first = new Map();    // binding -> what inner functions do with it; where it is first named
  for (const u of at) if (u.b && !first.has(u.b)) first.set(u.b, u.id.start);
  for (const u of all) if (u.b && u.fn !== u.b.fn) { const e = inside.get(u.b) || { set: false }; if (u.write) e.set = true; inside.set(u.b, e); }
  const judge = (n, mod, caught, kind) => {
    if (n.end - n.start < PART) return null;
    let ok = true, returns = 0;
    const look = (q, deep, loop, sw, labels) => {
      if (!ok) return;
      const t = q.type;
      if (t === "PrivateIdentifier") { ok = false; return; }
      if (t === "ThisExpression" || t === "Super" || t === "MetaProperty" || (t === "Identifier" && q.name === "arguments")) { if (deep < 2) ok = false; return; }
      if (!deep) {
        if (t === "YieldExpression" || t === "AwaitExpression" || (t === "ForOfStatement" && q.await) || (t === "VariableDeclaration" && q.kind === "var") || t === "FunctionDeclaration" || (t === "ClassDeclaration" && kind === "rest")) { ok = false; return; }
        if (t === "ReturnStatement") returns++;
        if (t === "BreakStatement" && (q.label ? !labels.includes(q.label.name) : !loop && !sw)) { ok = false; return; }
        if (t === "ContinueStatement" && (q.label ? !labels.includes(q.label.name) : !loop)) { ok = false; return; }
        if (t === "LabeledStatement") labels = [...labels, q.label.name];
      }
      const d = t === "ArrowFunctionExpression" ? Math.max(deep, 1) : FN.test(t) || t.startsWith("Class") ? 2 : deep;
      const l = loop || /^(?:For|While|DoWhile)/.test(t), w = sw || t === "SwitchStatement";
      kids(q, (x) => look(x, d, l, w, labels));
    };
    look(n, 0, false, false, []);
    if (!ok) return null;
    const reads = new Set(), writes = new Set();
    let here = null;                              // the function the branch stands in
    for (let i = from(n.start); i < at.length && at[i].id.start < n.end; i++) {
      const u = at[i], b = u.b; if (!b) continue;
      const q = b.at.node;
      if (q.start >= n.start && q.end <= n.end) continue;                         // its own
      if (q === mod || q.type === "Program") continue;                            // the module's, the page's
      if (kind === "rest" && b.decl?.type === "VariableDeclaration" && b.decl.start >= n.start && first.get(b) >= n.start) continue;
      if (b.name === "arguments" || b.kind === "many" && b.sets > 1) return null;
      if (b.decl ? b.decl.type !== "FunctionDeclaration" && b.decl.start >= n.start : false) return null;
      const inner = u.fn.node.start >= n.start && u.fn.node.end <= n.end;         // read by a function the branch makes
      if (!inner) here = u.fn;
      const once = b.sets <= 1;
      if (u.write) { if (inner || b.fn !== u.fn || inside.has(b)) return null; writes.add(b.name); }
      else if (!once && (inner || b.fn !== u.fn || inside.get(b)?.set)) return null;
      else if (inner && !b.decl && b.kind !== "param") return null;               // (it may be given its value later)
      reads.add(b.name);
    }
    if (writes.size && kind !== "rest" && (returns || caught || kind === "value")) return null;
    for (const w of writes) reads.add(w);
    if (reads.size > 14) return null;
    return { n, key: keyOf(code, n), reads: [...reads], writes: [...writes], returns, kind };
  };
  const leaves = (q) => q.type === "ReturnStatement" || q.type === "BlockStatement" && q.body.length && leaves(q.body[q.body.length - 1]);
  const walk = (n, mod, caught, f) => {
    const take = (q, kind) => { const p = q && judge(q, mod, caught, kind); if (p) { p.f = f; list.push(p); } };
    if (FN.test(n.type)) {
      caught = false;
      const l = n.body.body;
      if (Array.isArray(l)) for (let i = 0; i < l.length - 1; i++) if (l[i].type === "IfStatement" && (leaves(l[i].consequent) || l[i].alternate && leaves(l[i].alternate)) && !(n !== f.node && l.length === i + 2 && leaves(l[i + 1]) && l[i + 1].end - l[i + 1].start < 2 * PART))
        take({ type: "BlockStatement", start: l[i + 1].start, end: l[l.length - 1].end, body: l.slice(i + 1) }, "rest");
    }
    if (n.type === "IfStatement") { take(n.consequent, "statement"); if (n.alternate?.type !== "IfStatement") take(n.alternate, "statement"); }
    else if (n.type === "LogicalExpression") take(n.right, "value");
    else if (n.type === "ConditionalExpression") { take(n.consequent, "value"); take(n.alternate, "value"); }
    kids(n, (q) => walk(q, mod, caught || n.type === "TryStatement", f));
  };
  for (const f of out) if (f.node.end - f.node.start >= MIN) walk(f.node, f.mod, false, f);
  return list.sort((a, b) => a.n.start - b.n.start || b.n.end - a.n.end);
}

/* code of closed modules -> the same with the named functions put away. names: a Set of keys.

   A short helper is not worth a stand-in, and it is compiled for good like the rest. If it is on the list too, every
   function put away that calls it gets a copy of its own, in the text it is made from, and the one in the module is
   never run by them. It keeps nothing itself (what it changes is the module's), so which copy runs is all the same;
   that holds where it is only called, and only there is it copied. */
export function putAway(code, names) {
  if (!names?.size || /\bidle\$/.test(code)) return code;
  const { ast, out, mods } = standing(code), made = new Set();
  const news = (n) => { if (n.type === "NewExpression") { const c = n.callee; made.add(c.type === "MemberExpression" ? c.property.name : c.name); } kids(n, news); };
  news(ast);
  const long = (n) => n.end - n.start >= MIN, away = [], short = new Map();
  for (const f of out) if (names.has(f.key) && !unfit(f, made)) { if (long(f.node)) away.push(f); else if (f.node.type === "FunctionDeclaration") short.set(f.node, f); }
  const all = places(ast), gone = new Set(away.map((f) => f.node)), cut = [];
  let till = -1;
  for (const q of parts(code, out.filter((f) => !gone.has(f.node)), all)) if (names.has(q.key) && q.n.start >= till) { cut.push(q); till = q.n.end; }
  if (!away.length && !cut.length) return code;
  // who calls which short ones: [function that stands, its helper, only called]
  const calls = new Map(), owner = [...out].sort((a, b) => a.node.start - b.node.start);
  const ownerOf = (at) => { let lo = 0, hi = owner.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (owner[m].node.start <= at) lo = m; else hi = m - 1; } const f = owner[lo]; return f && f.node.start <= at && at < f.node.end ? f.node : null; };
  const sets = new Set();
  for (const u of all) {
    const h = u.b?.kind === "once" && short.has(u.b.decl) ? u.b.decl : null; if (!h) continue;
    if (u.write) { sets.add(h); continue; }
    const o = ownerOf(u.id.start); if (!o) continue;
    let m = calls.get(o); if (!m) calls.set(o, (m = new Map()));
    m.set(h, (m.get(h) ?? true) && !!u.call);
  }
  const helpers = (n) => {
    const got = new Set(), todo = [n];
    while (todo.length) for (const [h, only] of calls.get(todo.pop()) || []) if (only && !sets.has(h) && !got.has(h)) { got.add(h); todo.push(h); }
    // (one that is used as a value further down keeps the module's own for all)
    for (const q of [n, ...got]) for (const [h, only] of calls.get(q) || []) if (!only) got.delete(h);
    return [...got].sort((a, b) => a.start - b.start);
  };
  const edits = [], texts = mods.map(() => []);
  for (const f of away) {
    const n = f.node, i = texts[f.m].length, arrow = n.type === "ArrowFunctionExpression";
    // the one that stands takes as many arguments, by plain names
    const many = n.params.length, rest = many && n.params[many - 1].type === "RestElement";
    const args = n.params.map((p, k) => (rest && k === many - 1 ? "..." : "") + "a" + k).join(), call = `idle$get(${i})(${args})`;
    const takes = n.params.map((p, k) => (rest && k === many - 1 ? "..." : "") + "a" + k + (p.type === "AssignmentPattern" ? "=void 0" : "")).join();      // (its .length stays what it was)
    const text = f.way === "method" ? "function" + code.slice(n.start, n.end) : code.slice(n.start, n.end).replace(/^(async\s+)?function(\s*\*)?\s*[\w$]*/, "$1function$2");
    texts[f.m].push(`()=>{${helpers(n).map((h) => code.slice(h.start, h.end)).join("\n")};return ${text}}`);
    edits.push([n.start, n.end, n.type === "FunctionDeclaration" ? `function ${n.id.name}(${takes}){return ${call}}` : f.way === "method" ? `(${takes}){return ${call}}` : arrow ? `((${takes})=>${call})` : `function(${takes}){return ${call}}`]);
  }
  for (const { n, f, reads, writes, returns, kind } of cut) {
    const i = texts[f.m].length, t = code.slice(n.start, n.end), args = reads.join(), call = `idle$get(${i})(${args})`;
    const back = writes.length > 1 ? `[${writes.join()}]` : writes[0];
    if (kind === "rest") { texts[f.m].push(`()=>(${args})=>{${t}}`); edits.push([n.start, n.end, `return ${call}`]); continue; }
    texts[f.m].push(`()=>(${args})=>${kind === "value" ? `(${t})` : `{${t}${returns ? ";return idle$not" : back ? ";return " + back : ""}}`}`);
    edits.push([n.start, n.end, kind === "value" ? call : returns ? `{const idle$r=${call};if(idle$r!==idle$not)return idle$r}` : back ? `{${writes.length > 1 ? `(${back}=${call})` : `${back}=${call}`}}` : `{${call}}`]);
  }
  mods.forEach((mod, m) => {
    if (!texts[m].length) return;
    let at = mod.body.start + 1, pre = "";
    for (const q of mod.body.body) { if (q.directive === undefined) break; at = q.end; pre = ";"; }
    edits.push([at, at, pre + "var idle$now=[],idle$old=[],idle$not={};__cbzIdle.push(function(){idle$old=idle$now;idle$now=[]});" +
      "function idle$get(i){return idle$now[i]||idle$make(i)}function idle$make(i){return idle$now[i]=idle$old[i]||idle$eval('('+idle$text(i)+')()')}" +
      `function idle$eval(s){return ${EVAL}(s)}function idle$text(i){switch(i){${texts[m].map((t, i) => `case ${i}:return ${t};`).join("\n")}}}`]);
  });
  edits.sort((a, b) => a[0] - b[0]);
  let o = "", p = 0;
  for (const [a, b, t] of edits) { o += code.slice(p, a) + t; p = b; }
  return o + code.slice(p);
}
// (for the tools that look at the list)
export const branches = (code) => { const { ast, out } = standing(code); return parts(code, out, places(ast)); };
export const settle = (code) => code.replaceAll(EVAL + "(", "eval(");

/* A MODULE'S OWN LOOPS. The body of a module runs once, and it is long: every function and table of the file. One loop
   of 500 turns in it and Safari compiles all of it, for good (three.js: 3.2 MB of machine code for a table of 32,768
   numbers). So a loop that stands in a module's body runs in a function of its own. The names it makes are its own
   already (let, const); one that says var, return, this or arguments stays where it is. */
export function loopsAside(code) {
  const { mods } = standing(code), edits = [];
  const fits = (n, deep) => {
    if (/^(?:ReturnStatement|ThisExpression|MetaProperty|AwaitExpression|YieldExpression|Super)$/.test(n.type) || n.type === "Identifier" && n.name === "arguments" || n.type === "VariableDeclaration" && n.kind === "var" || (n.type === "FunctionDeclaration" && !deep)) return false;
    if (n.type === "FunctionExpression" || n.type === "FunctionDeclaration" || n.type.startsWith("Class")) return true;
    let ok = true; kids(n, (q) => { ok = ok && fits(q, deep || n.type === "BlockStatement"); }); return ok;
  };
  for (const m of mods) for (const n of m.body.body) if (/^(?:For|While|DoWhile)/.test(n.type) && !n.await && fits(n, false)) edits.push([n.start, ";(()=>{"], [n.end, "})();"]);
  let o = "", p = 0;
  for (const [a, t] of edits) { o += code.slice(p, a) + t; p = a; }
  return o + code.slice(p);
}

// the same code, counting (code-weight.mjs): of every standing function, how often it started, and how often anything in it started or looped
export function counted(code, path) {
  const starts = (n, t) => {
    const b = n.body; if (b.type !== "BlockStatement") return [b.start, `(${t},`];
    let at = b.start + 1, pre = ""; for (const q of b.body) { if (q.directive === undefined) break; at = q.end; pre = ";"; }
    return [at, pre + t + ";"];
  };
  const { ast, out } = standing(code), edits = [];
  for (const q of parts(code, out, places(ast))) {
    const t = `__cbzRuns[${2 * (counted.keys.push([path, q.key, q.f.key]) - 1)}]++`, { n } = q;
    if (q.kind === "rest") edits.push([n.start, t + ";"]);
    else if (q.kind === "value") edits.push([n.start, `(${t},`], [n.end, ")", n]); else edits.push([n.start, `{${t};`], [n.end, "}", n]);
    const made = (x) => { if (!FN.test(x.type)) return kids(x, made); edits.push(starts(x, t.replace(/\d+/, (k) => +k + 1))); if (x.body.type !== "BlockStatement") edits.push([x.body.end, ")", x.body]); };      // (a function it left behind is at work)
    made(n);
  }
  for (const f of out) {
    const k = 2 * (counted.keys.push([path, f.key]) - 1);
    const go = (n) => {
      const b = n.body, body = FN.test(n.type), loop = /^(?:For|While|DoWhile)/.test(n.type), t = `__cbzRuns[${n === f.node ? k : k + 1}]++`;
      let end = "";
      if (body) { edits.push(starts(n, t)); if (b.type !== "BlockStatement") end = ")"; }
      else if (loop && b.type === "BlockStatement") edits.push([b.start + 1, t + ";"]);
      else if (loop) { edits.push([b.start, `{${t};`]); end = "}"; }
      kids(n, go);
      if (end) edits.push([b.end, end, b]);
    };
    go(f.node);
  }
  // what ends at a letter comes before what starts there; of two that end together the inner one first, of two that start the outer
  const size = (e) => e[2] ? e[2].end - e[2].start : 0;
  edits.sort((a, b) => a[0] - b[0] || !!b[2] - !!a[2] || (a[2] ? size(a) - size(b) : 0));
  let o = "", p = 0;
  for (const [a, t] of edits) { o += code.slice(p, a) + t; p = a; }
  return o + code.slice(p);
}
counted.keys = [];
export const COUNTER = "<script>var __cbzRuns=new Uint32Array(8e5)</script>";

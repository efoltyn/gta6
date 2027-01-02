/* WHAT OUTLIVES ITS MAKER IS MADE OUTSIDE IT (the release build, before idle-code.mjs puts anything away).

   A builder runs once, and leaves a hook behind: a click, a tick, a door that opens. Safari keeps all the machine code
   of a text for as long as one function made in it lives, so the smallest hook kept its whole builder. Here the hook
   moves out, to the closure of the module:

     function build(a){const d=door(a); ...long...; d.open=function(){swing(d)}}
     function made$1f(d){return function(){swing(d)}}   function build(a){const d=door(a); ...long...; d.open=made$1f(d)}

   and the builder leaves nothing behind. What the hook reads from around it is given to it when it is made: as a value
   where that has its last value by then, else in a box that the builder and its hooks share (x -> x$box.v).

   A getter of an object goes too: the object is handed to what puts the getter on it. And a hook whose text three.js
   reads (idle-code.mjs, toldOf) says in its first line which one it is: outside, two that read differently by the
   names of what they took from around them could come to read the same.

   Only whole builders: if one of its hooks has to stay (it uses the builder's `this`, it is a class), the builder is
   kept anyway, and nothing in it is touched. */
import { createHash } from "node:crypto";
import { FN, HERE, SIGN, STAND, ids, kids, places, standing, toldOf, weight } from "./idle-code.mjs";

export function lift(code, note) {
  if (/\$box\b|\$was\b|\bmade\$|\bidle\$/.test(code)) return code;
  // (what moved out may be a builder itself)
  for (let round = 0, more = true; more && round < 8; round++) [code, more] = once(code, round, note);
  return code;
}

function once(code, round, note) {
  const { ast, out, mods } = standing(code);
  const roots = [];
  for (const f of out) {
    let n = f.node;
    if (round) { if (!/^made\$/.test(f.key)) continue; n = n.body.body[0].argument; }      // (what the last round moved out may be a builder too)
    if (weight(n, true) >= 2 * STAND) roots.push({ n, f });
  }
  if (!roots.length) return [code, false];
  const file = createHash("sha1").update(code).digest("hex"), told = toldOf(ast), all = places(ast).sort((a, b) => a.id.start - b.id.start), edits = [], texts = mods.map(() => new Map());
  const from = (x) => { let lo = 0, hi = all.length; while (lo < hi) { const m = (lo + hi) >> 1; if (all[m].id.start < x) lo = m + 1; else hi = m; } return lo; };
  for (const { n, f } of roots) {
    if (told.has(n) || told.has(f.node)) continue;
    const why = builder(code, n, f, all.slice(from(n.start), from(n.end)), told, edits, texts[f.m], file);
    if (why) note?.(why, f, n);
  }
  if (!edits.length) return [code, false];
  mods.forEach((mod, m) => {
    if (!texts[m].size) return;
    let at = mod.body.start + 1, pre = "";
    for (const q of mod.body.body) { if (q.directive === undefined) break; at = q.end; pre = ";"; }
    edits.push([at, at, pre + [...texts[m]].map(([name, t]) => t.replace("made$", name)).join("")]);
  });
  return [splice(code, 0, code.length, edits), texts.some((l) => l.more)];
}

const splice = (code, from, to, edits) => { let o = "", p = from; for (const [a, b, t] of edits.sort((a, b) => a[0] - b[0] || a[1] - b[1])) { if (a < p) throw new Error("two changes in one place"); o += code.slice(p, a) + t; p = b; } return o + code.slice(p, to); };

// one builder: its changes go to edits, the functions that move out to texts. What it says is why it was left alone.
function builder(code, root, f, uses, told, edits, texts, file) {
  const up = new Map(), made = [];                 // made: every function in it
  let why = "";
  const walk = (n, over) => {
    kids(n, (q, k) => { up.set(q, [n, k]); if (FN.test(q.type)) made.push(q); if (q.type.startsWith("Class")) why ||= "class"; if (q.type === "Identifier" && q.name === "eval") why ||= "eval"; walk(q); });
  };
  walk(root);
  if (!made.length || why) return made.length && why;
  const within = (q, n) => q.start >= n.start && q.end <= n.end;
  const first = (x) => { let lo = 0, hi = uses.length; while (lo < hi) { const m = (lo + hi) >> 1; if (uses[m].id.start < x) lo = m + 1; else hi = m; } return lo; };
  const usesIn = (n) => uses.slice(first(n.start), first(n.end));
  const named = new Map(), bound = new Map();      // function -> the name that holds it, and back
  for (const u of uses) {
    const b = u.b; if (!b) continue;
    if (b.decl?.type === "FunctionDeclaration" && b.decl !== root && within(b.decl, root)) { named.set(b.decl, b); bound.set(b, b.decl); }
    else if (u.write === 1) { const [d, k] = up.get(u.id) || []; if (d?.type === "VariableDeclarator" && k === "id" && d.init && FN.test(d.init.type) && b.sets <= 1) { named.set(d.init, b); bound.set(b, d.init); } }
  }
  const handed = (q) => { const [p, k] = up.get(q); return p.type === "CallExpression" && (k === "callee" || p.callee.type === "MemberExpression" && HERE.test(p.callee.property.name)); };
  // the ones that leave
  const away = new Set(), todo = [];
  const leave = (n) => { if (!away.has(n)) { away.add(n); todo.push(n); } };
  const asValue = new Set();
  for (const u of uses) if (u.b && !u.write && bound.has(u.b) && !handed(u.id)) asValue.add(bound.get(u.b));
  for (const n of made) {
    const [p, k] = up.get(n);
    if (named.has(n) ? asValue.has(n) : n.type === "FunctionDeclaration" ? false : !handed(n)) leave(n);
  }
  while (todo.length) { const n = todo.pop(); for (const u of usesIn(n)) if (bound.has(u.b) && bound.get(u.b) !== n && !within(bound.get(u.b), n)) leave(bound.get(u.b)); }
  const list = [...away].filter((n) => { for (let q = up.get(n)?.[0]; q && q !== root; q = up.get(q)?.[0]) if (away.has(q)) return false; return true; }).sort((a, b) => a.start - b.start);
  if (!list.length) return "";
  if (weight(root, true) - list.reduce((s, n) => s + weight(n, true), 0) < 2 * STAND) return "";

  // where a block's own names begin
  const top = (node) => {
    const b = FN.test(node.type) ? node.body : node; if (b.type !== "BlockStatement") return -1;
    let at = b.start + 1; for (const q of b.body) { if (q.directive === undefined) break; at = q.end; }
    return at;
  };
  const declarator = new Map(), others = new Map();   // name -> its `x = ...` in a let, const or var; name -> where else it stands
  for (const u of uses) {
    if (!u.b) continue;
    const [d, k] = up.get(u.id) || [];
    if (u.write === 1 && d?.type === "VariableDeclarator" && k === "id" && !declarator.has(u.b)) declarator.set(u.b, d); else (others.get(u.b) || others.set(u.b, []).get(u.b)).push(u);
  }
  const ready = (b) => b.ready >= 0 || b.decl || b.kind === "param" ? b.ready : declarator.has(b) ? declarator.get(b).end : b.at.node.type === "CatchClause" ? -1 : Infinity;

  // a var in a block that is written in one place, and that place is in no loop: from there on it is what a const is
  const settled = (b) => {
    if (b.decl || !declarator.get(b)?.init || !within(b.at.node, root) || (others.get(b) || []).some((u) => u.write)) return false;
    for (let q = declarator.get(b), k; q && q !== b.at.node; [q, k] = up.get(q) || []) if (/^(?:For|While|DoWhile)/.test(q.type) && k !== "init") return false;
    return true;
  };
  // the counter of a loop that only the loop itself moves on: one value a turn
  const turns = (b, n) => q0(b) && within(n, b.at.node.body) && (others.get(b) || []).every((u) => !u.write || within(u.id, b.at.node.update));
  const q0 = (b) => b.at.node.type === "ForStatement" && b.at.node.update && b.decl?.kind === "let";
  // what each one reads from around it, and when
  const makes = new Map(), boxes = new Map();
  const box = (b, early) => { boxes.set(b, boxes.get(b) || early); };
  for (const n of list) {
    const [p, k] = up.get(n), fn = n.type === "FunctionDeclaration", self = named.get(n);
    if (/^(?:Method|Property)Definition$/.test(p.type) || p.type === "Property" && (p.computed || k === "key" || p.method && n.async || p.kind !== "init" && up.get(p)[0].type !== "ObjectExpression")) return "a named place";
    if (p.type === "Property" && p.kind !== "init") { const l = up.get(p)[0].properties; if (l.some((q, i) => q !== p && (q.type === "SpreadElement" ? i > l.indexOf(p) : code.slice(q.key.start, q.key.end) === code.slice(p.key.start, p.key.end)))) return "a getter among others"; }
    if (n.start < (root.body.start)) return "in the arguments";
    if (fn && self?.kind !== "once" && self?.kind !== "block") return "declared twice";
    let bad = "";
    const look = (q, own) => {                      // (own: inside a function with a `this` of its own)
      if (q.type === "Super" || q.type === "MetaProperty" || q.type === "PrivateIdentifier") bad = "super";
      if (!own && (q.type === "ThisExpression" || q.type === "Identifier" && q.name === "arguments")) bad = "this";
      kids(q, (x) => look(x, own || FN.test(x.type) && x.type !== "ArrowFunctionExpression"));
    };
    look(n, n.type !== "ArrowFunctionExpression"); if (bad) return bad;
    const when = fn ? top(self.at.node) : n.start; if (when < 0) return "no block";
    const reads = new Map();
    for (const u of usesIn(n)) {
      const b = u.b; if (!b) continue;
      const q = b.at.node; if (q === f.mod || q.type === "Program" || within(q, n) || b === self && fn) continue;
      if (b.name === "arguments" || b.kind === "many" && !(settled(b) && ready(b) <= when) || q.type === "SwitchStatement") return "a var in a block";
      if (bound.has(b) && away.has(bound.get(b)) && bound.get(b).type === "FunctionDeclaration") { reads.set(b, false); continue; }
      const late = ready(b) > when;
      reads.set(b, false); if (late || b.sets > 1 && !turns(b, n)) box(b, late);
    }
    makes.set(n, { n, when, reads, fn, self });
  }
  // functions by declaration: each after the ones it reads; in a ring, a box
  const order = [], state = new Map();
  const put = (n) => {
    state.set(n, 1);
    for (const b of makes.get(n).reads.keys()) { const d = bound.get(b); if (!d || d.type !== "FunctionDeclaration" || !makes.has(d) || b.at !== makes.get(n).self.at) continue; if (!state.has(d)) put(d); else if (state.get(d) === 1) box(b, true); }
    state.set(n, 2); order.push(n);
  };
  for (const n of list) if (n.type === "FunctionDeclaration" && !state.has(n)) put(n);
  // (one a function of an outer block reads, or that is set again)
  for (const m of makes.values()) for (const b of m.reads.keys()) { const d = bound.get(b); if (d?.type === "FunctionDeclaration") { if (b.sets > 1) box(b, true); else if (!makes.has(d)) return "a function of a function"; else if (m.fn && m.self.at !== b.at && !(top(b.at.node) <= m.when)) box(b, true); } }

  const mine = [], starts = new Map();               // starts: what goes to the beginning of a block, boxes first
  const start = (node) => starts.get(node) || starts.set(node, [[], []]).get(node);
  for (const [b, hoist] of boxes) {
    const at = b.at.node, name = b.name; let early = hoist;
    if (!within(at, root)) return "changes outside";
    const d = declarator.get(b), fnd = bound.get(b)?.type === "FunctionDeclaration" ? bound.get(b) : null;
    if (b.kind === "param") {
      if (top(at) < 0) return "no block"; if ((others.get(b) || []).some((u) => u.id.start < at.body.start && u.write !== 1)) return "in the arguments";
      let uses_arguments = false; const look = (q) => { if (q.type === "Identifier" && q.name === "arguments") uses_arguments = true; if (!FN.test(q.type) || q.type === "ArrowFunctionExpression") kids(q, look); }; kids(at, look); if (uses_arguments) return "arguments";
      start(at)[0].push(`const ${name}$box={v:${name}};`);
    } else if (fnd) start(at)[0].push(`const ${name}$box={v:void 0};`);
    else if (d) {
      const [s] = up.get(d), [l, slot] = up.get(s); if (!/^(?:BlockStatement|StaticBlock)$/.test(l.type)) return "in the head of a loop";
      if (s.kind === "var" && (others.get(b) || []).some((u) => u.id.start < d.start)) early = true;
      if (early) {
        if (top(at) < 0) return "no block";
        start(at)[0].push(`const ${name}$box={v:void 0};`);
        mine.push([d.id.start, d.id.end, `${name}$was`]);
        if (d.init) mine.push([d.init.start, d.init.start, `${name}$box.v=`]); else if (s.kind !== "var") mine.push([d.id.end, d.id.end, `=${name}$box.v=void 0`]);
      } else { mine.push([d.id.start, d.id.end, `${name}$box`]); mine.push(d.init ? [d.init.start, d.init.start, "{v:"] : [d.id.end, d.id.end, "={v:void 0}"]); if (d.init) mine.push([d.init.end, d.init.end, "}", d.init]); }
    } else return "a pattern";
    for (const u of others.get(b) || []) {
      if (b.kind === "param" && u.id.start < at.body.start) continue;
      if (fnd && within(u.id, fnd)) continue;
      const [p, k] = up.get(u.id); let t = `${name}$box.v`;
      if (p.type === "VariableDeclarator" && k === "id") return "declared twice";
      if (p.type === "Property" && p.shorthand) t = `${name}:${t}`;
      else if (p.type === "AssignmentPattern" && k === "left" && up.get(p)[0].type === "Property" && up.get(p)[0].shorthand) t = `${name}:${t}`;
      else if (p.type === "CallExpression" && k === "callee" || p.type === "TaggedTemplateExpression" && k === "tag") t = `(0,${t})`;
      mine.push([u.id.start, u.id.end, t]);
    }
  }
  const inner = (n) => mine.filter((e) => e[0] >= n.start && e[1] <= n.end), outer = mine.filter((e) => !list.some((n) => e[0] >= n.start && e[1] <= n.end && !(e[3] === n) && !(e[0] === e[1] && e[0] === n.start)));
  const apart = (q) => /[\w$]/.test(code[q.start - 1]) ? " " : "";      // (return(x)=>..., return{get a(){...}})
  const puts = new Map();                           // object -> the getters it is given from outside
  const tidy = (l) => l.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const n of list) {
    const m = makes.get(n), [p, k] = up.get(n);
    const given = [...m.reads.keys()].map((b) => boxes.has(b) ? `${b.name}$box` : b.name).join();
    const changes = inner(n).filter((e) => !(e[0] === e[1] && (e[0] === n.start || e[0] === n.end)));
    if (told.has(n) && !SIGN.test(n.body.body?.[0]?.directive)) {
      const sign = `"made ${createHash("sha1").update(`${file} ${n.start}`).digest("hex").slice(0, 8)}";`;
      if (n.body.type === "BlockStatement") changes.push([n.body.start + 1, n.body.start + 1, sign]); else changes.push([n.body.start, n.body.start, `{${sign}return `], [n.body.end, n.body.end, "}"]);
    }
    const body = splice(code, n.start, n.end, tidy(changes));
    const put_on = p.type === "Property" && p.kind !== "init", method = p.type === "Property" && p.method, text = method ? `function${n.generator ? "*" : ""}${body}` : body;
    const key = put_on && code.slice(p.key.start, p.key.end);
    const t = put_on ? `function made$(made$o${given && "," + given}){return Object.defineProperty(made$o,${p.key.type === "Identifier" ? JSON.stringify(key) : key},Object.getOwnPropertyDescriptor({${p.kind} ${key}${body}},${p.key.type === "Identifier" ? JSON.stringify(key) : key}))}`
      : `function made$(${given}){return ${text}}`, name = "made$" + createHash("sha1").update(t).digest("hex").slice(0, 8);
    texts.set(name, t); if (!texts.more && weight(n, true) >= 2 * STAND) texts.more = made.some((q) => q !== n && within(q, n));
    const call = `${apart(n)}${name}(${given})`;
    if (put_on) { const o = up.get(p)[0], l = puts.get(o) || puts.set(o, []).get(o); l.push({ key, kind: p.kind, p, head: name + "(", tail: (given && "," + given) + ")" }); continue; }
    if (m.fn) { outer.push([n.start, n.end, ""]); m.text = boxes.has(m.self) ? `${m.self.name}$box.v=${call};` : `const ${m.self.name}=${call};`; }
    else if (method) outer.push([p.start, p.end, `${code.slice(p.key.start, p.key.end)}:${call}`]);
    else outer.push([n.start, n.end, call, n]);
  }
  for (const [o, l] of puts) {
    for (const q of l) outer.push([q.p.start, q.p.end, `${q.key}:void 0`]);
    outer.push([o.start, o.start, apart(o) + l.map((q) => q.head).join("")], [o.end, o.end, l.reverse().map((q) => q.tail).join(""), o, -1]);
  }
  for (const n of order) start(makes.get(n).self.at.node)[1].push(makes.get(n).text);
  for (const [node, [a, b]] of starts) { const at = top(node), body = FN.test(node.type) ? node.body : node; outer.push([at, at, (at > body.start + 1 ? ";" : "") + a.join("") + b.join("")]); }
  // (at one place: what is put in before what is changed there, and the end of one before the start of the next)
  const rank = (e) => e[4] ? -1 : e[2] === "}" ? 0 : e[0] === e[1] ? 1 : 2;
  outer.sort((a, b) => a[0] - b[0] || rank(a) - rank(b));
  edits.push([root.start, root.end, splice2(code, root.start, root.end, outer)]);
  return "";
}
const splice2 = (code, from, to, edits) => { let o = "", p = from; for (const [a, b, t] of edits) { if (a < p) throw new Error(`two changes in one place: ${code.slice(a - 30, b + 30)}`); o += code.slice(p, a) + t; p = b; } return o + code.slice(p, to); };

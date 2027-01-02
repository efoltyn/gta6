/* CODE THAT IS DONE IS PUT AWAY (the release build; tools/build-web-release.mjs calls it).

   Safari never lets go of what it compiled. A function that has run 34 times, or looped 500, gets machine code and a
   record for every place that reads a property or calls, and those stay as long as the page does, run or not: the
   builders of the world ran once behind the loading screen, and their code weighed as much as the game that came
   after (measured in jsc with the whole game: tools/jsc-page.js).

   What does go is code whose functions are gone. So a function the game stops using (tools/idle-code.json, made by
   idle-code-list.mjs from runs of the game) is not run where it stands. In its place stands a short one of the same
   name; the first call makes the real one from its own text, in the same closure, and it is kept for as long as it is
   called. What stands is itself one function for all that take as many arguments (STAND-INS, below). Every TURN seconds the page sweeps: what was not called for a whole turn is let go, text, code, records and
   all, and is made again if it is ever asked for. Nothing that lives in the closure moves: the same names, the same
   values.

   The text is compiled by a direct eval, which is the one way to make code inside a closure that exists already. Safari
   keeps the first 64 texts of an eval with the function that called it, and that one lives as long as its file: nothing
   put away ever went, until the texts were written so that it keeps none (0?()=>0``: below, where the file's side is made).

   Which functions may stand like this is read from the code, not trusted to the list: no `arguments`,
   `super` or `new.target` of their own, no name from a block around them, and never called with `new`. */
import { createHash } from "node:crypto";
import { parseAst } from "rollup/parseAst";

/* Seconds a sweep takes to come round: TURN in play; BUILDING while the load screen is up and for AFTER seconds more. A few
   files every half second, never all in one frame. At its turn a text goes
     if it was not called since the turn before. Most of what has run since the start was once for a while: a shot, a car, a
       part of the city that came near. It kept its machine code for a minute, and there was always a next one;
     or if it is called so seldom (SELDOM times a turn) that it does better without machine code. Safari compiles a function
       at its 34th call, however long that took, and then the code stays; made again before that (YOUNG) it is run from its
       text for ever. Not one with a loop in it: that one is compiled for the loop, and would be each time.
   To make a text again takes time, and a fight that goes on after a pause would ask for hundreds in one frame. So what
   comes back in play has to rest twice as long as the time before until it goes again (up to AGAIN times): what was needed
   once is gone in seconds, and what is needed now and then is soon left alone.

   Machine code does not move, and a page of 16 KB stays for the one small piece in it that lives. What the game compiles
   as it starts to play lies wherever there was room: with the builders still there that was in between them and behind
   them, in the part of Safari's code pool that is far from the rest, where each jump needs a record of its own (WebKit,
   ExecutableAllocator.cpp: 112 MB a region). And what was let go is only gone with the next full collection, which is
   left to chance. So it is asked for when it counts: every EACH seconds of the load screen, when the world has been built
   (CBZ.loopHold goes), before play compiles its own, and once when the start is over. What asks is a frame that goes:
   Safari brings its next full collection forward then (WindowProxy.cpp, GCController::garbageCollectSoon), a tenth of the
   heap a time. */
/* WHAT A SHOT NEEDS IS MADE BEFORE IT (tools/ready-code.json, made by ready-code-list.mjs). The first shot after a quiet
   minute asked for four hundred texts in one frame, the round that landed for two hundred more: half of what a shot took. So
   the game says each frame whether there is a gun in the hand (__cbzReady, systems/fpsmode.js). If so those texts are made
   again at leisure, AHEAD letters a frame, and called once for nothing (__cbzDry: each returns at its first word), because
   Safari writes the bytecode of a function at its first call, and that is more than half of the work. What is ready stays while
   the gun is out, as long as it has no machine code; what has some goes at its turn like the rest, and is made ready again. */
const AHEAD = 5000, DRY = "__cbzDry", GUARD = `if(${DRY})return;`;
const TURN = 4, BUILDING = 3, AFTER = 15, EACH = 5, SELDOM = 24, YOUNG = 30, GROUP = 16, AGAIN = 5, MOST = 1 << 18;
const LOOP = /\b(?:for|while)\b|\.(?:forEach|map|filter|some|every|find|findIndex|reduce|sort|traverse|from)\(/;
const LIGHT = 200;                              // weight; what is lighter stays as it is
const MIN = 400;                                // letters; a helper shorter than this is copied to the ones put away that call it
export const FN = /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/;
// what a function is handed to that is done with it on return
export const HERE = /^(?:forEach|map|filter|find|findIndex|findLast|findLastIndex|some|every|reduce|reduceRight|sort|toSorted|flatMap|from|replace|replaceAll|traverse|traverseVisible|traverseAncestors)$/;
const EVAL = "__cbzEval";                       // (the minifier must not see an eval: it would leave every name of the file long)
/* The page's side. __cbzGet(i): the function text i makes, made if it is not there. One for all files: it runs for every
   call of anything put away, and one of its own in each of a thousand files was a megabyte of machine code. Each file
   says which texts are its own and how one of them is made. */
/* STAND-INS. Each used to be a function of its own, and Safari keeps of every function that ran once a kilobyte of records,
   and three if it is called often: with ten thousand of them that was more than some of the code they stood for. What
   differs between two is only the number of the text. So all that take as many arguments are one function, made again
   with another number: 64 bytes each, one machine code, and called from many places it is four times as fast. Those with a
   name in the module come to it as its last parameters, there from the first line on like the function itself was.
   c says which: the arguments, those from the first with a default on (they do not count in .length), and this. */
const STANDS = `function(c){for(var k=c>>1&31,d=k-(c>>6),a=[],p=[],i=0;i<k;i++)a.push("a"+i),p.push("a"+i+(i<d?"":"=void 0"));return"return function(i){return function("+p+"){n[i]++;return(now[i]||make(i))"+(c&1?".call("+["this"].concat(a):"("+a)+")}}"}`;
const LIST = `function(s){for(var a=s.split(" "),o=[],i=0;i<a.length;i+=2)o.push(w.__cbzStand(+a[i],+a[i+1]));return o}`;
const page = (TURN, BUILDING, AFTER, EACH, SELDOM, YOUNG) => `var ${DRY}=0;const __cbzGet=(function(w){var now=[],by=[],soon=[],ahead=[],at=0,armed=0,n=new Uint32Array(${MOST}),was=new Uint32Array(${MOST}),rest=new Uint8Array(${MOST}),came=new Uint8Array(${MOST}),play=0,L=w.__cbzIdle=[],k=0,due=0,end=0,held=0,start=0,last=0;
function sweep(n){for(due+=n;due>=1;due--){if(++k>=L.length)k=0;L[k]&&L[k]()}}
function collect(){last=performance.now();for(var b=document.body,i=b?0:12;i<12;i++){var f=document.createElement("iframe");f.style.display="none";b.appendChild(f);f.contentWindow&&f.contentWindow.name;f.remove()}}
setInterval(function(){var t=performance.now(),C=w.CBZ||{},l=C.loadScreen,up=!!(l&&l.up&&l.up()),h=C.loopHold;if(!end||up)end=t+${AFTER}e3;play=C.game&&C.game.state==="playing"&&!up;
if(held&&!h&&C.city&&C.city.built){sweep(2*L.length);collect();start=1}else if(up&&t-last>${EACH}e3)collect();held=h;
if(start&&!up&&t>end){start=0;sweep(L.length);collect()}
sweep(L.length/(t<end?${BUILDING * 2}:${TURN * 2}))},500);
w.__cbzTexts=function(a,m,loops,text,run,ready){var i=now.length,q=[text,run];for(;i<a+m;i++){now.push(null);by.push(null)}for(i=a;i<a+m;i++)by[i]=q;
if(ready)for(i=a;i<a+m;i++)if(+ready[i-a]){soon[i]=+ready[i-a];ahead.push(i)}
L.push(function(){for(var i=a,c;i<a+m;i++)if(now[i]){c=n[i]-was[i];if(c)rest[i]=0;else if(armed&&soon[i]&&n[i]<(loops[i-a]==="1"?1:34))continue;if(c?came[i]<3&&c<${SELDOM}&&n[i]+c>${YOUNG}&&loops[i-a]!=="1":++rest[i]>>came[i]){now[i]=null;if(soon[i])at=0}was[i]=n[i]}})};
w.__cbzReady=function(on){if(!on){armed=at=0;return}if(!armed){armed=1;ahead.sort(function(a,b){return (soon[a]-1)%3-(soon[b]-1)%3||a-b})}for(var s=${AHEAD};at<ahead.length&&s>0;at++)if(!now[ahead[at]])s-=first(ahead[at])};
function first(i){var q=by[i],s=""+q[0](i),f=now[i]=q[1]("(0?()=>0\`\`:"+s+")()"),r;n[i]=was[i]=rest[i]=0;if(soon[i]<4){${DRY}=1;try{r=f();r&&r.next&&r.next()}catch(e){}${DRY}=0}return s.length}
function make(i){var q=by[i];if(play&&n[i]>1&&came[i]<${AGAIN})came[i]++;n[i]=1;was[i]=rest[i]=0;return now[i]=q[1]("(0?()=>0\`\`:"+q[0](i)+")()")}
var S=[];w.__cbzStand=function(i,c){return(S[c]||(S[c]=Function("n","now","make",(${STANDS})(c))(n,now,make)))(i)};
w.__cbzStands=${LIST};
return function(i){n[i]++;return now[i]||make(i)}})(window)`.replace(/\n/g,"");
export const PAGE = `<script>${page(TURN, BUILDING, AFTER, EACH, SELDOM, YOUNG)}</script>`;
/* For a file that is fetched by itself (src/units): it also runs on a page without the above, and makes what it needs there
   once. */
export const ALONE = `typeof __cbzGet>"u"&&function(w){var now=[],by=[];w.__cbzTexts=function(a,m,loops,text,run){for(var i=a;i<a+m;i++)by[i]=[text,run]};w.__cbzGet=function(i){return now[i]||(now[i]=by[i][1]("(0?()=>0\`\`:"+by[i][0](i)+")()"))};w.__cbzStand=function(i,c){return Object.defineProperty(function(...a){return w.__cbzGet(i).apply(this,a)},"length",{value:(c>>1&31)-(c>>6)})};w.__cbzStands=${LIST}}(window);`;

export const kids = (n, f) => { for (const k in n) { const v = n[k]; if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === "string") f(x, k); } else if (v && typeof v.type === "string") f(v, k); } };
export const ids = (p, out = []) => {                   // the names a pattern makes
  if (!p) return out;
  if (p.type === "Identifier") out.push(p);
  else if (p.type === "ObjectPattern") for (const q of p.properties) ids(q.type === "RestElement" ? q.argument : q.value, out);
  else if (p.type === "ArrayPattern") for (const q of p.elements) ids(q, out);
  else if (p.type === "AssignmentPattern") ids(p.left, out);
  else if (p.type === "RestElement") ids(p.argument, out);
  return out;
};

/* What a piece weighs as Safari's first machine code, in bytes: one more place of each kind, measured in jsc by the
   compiler's own report. What stands for a piece weighs STAND; only what weighs clearly more is worth putting away. */
export const STAND = 420;
const WEIGHS = { CallExpression: 140, NewExpression: 177, MemberExpression: 115, BinaryExpression: 150, AssignmentExpression: 60, UpdateExpression: 60, LogicalExpression: 69, ConditionalExpression: 69, IfStatement: 69, ObjectExpression: 300, ArrayExpression: 69, UnaryExpression: 36, TemplateLiteral: 200, ForStatement: 60, ForOfStatement: 600, ForInStatement: 400 };
export const weight = (n, all) => { let w = 0; const go = (q) => { if (FN.test(q.type)) { w += 110; if (!all) return; } w += WEIGHS[q.type] || 0; kids(q, go); }; kids(n, go); return w; };

// every place that reads, calls or sets a name, and what the name is there: [{id, call, write, fn, b: {at, fn, kind, decl, sets, ready}}]
// (fn: the scope of the function it stands in; ready: from where in the text it has its value)
export function places(ast) {
  const scope = (up, fn, node) => ({ up, fn, node, names: new Map() });
  const page = scope(null, true, { type: "Program", body: ast.body }), uses = [];

  const put = (s, name, kind, decl, ready = -1) => {
    const b = s.names.get(name);
    if (b) { b.kind = "many"; return b; }
    const n = { at: s, name, kind, sets: 0, decl, ready }; s.names.set(name, n); return n;
  };
  // what a block or a body declares, known before anything in it is read
  const lexical = (list, s, body) => {
    for (const n of list) {
      if (n.type === "FunctionDeclaration") put(s, n.id.name, body ? "once" : "block", n);
      else if (n.type === "ClassDeclaration") put(s, n.id.name, "block", undefined, n.end);
      else if (n.type === "VariableDeclaration" && n.kind !== "var") for (const d of n.declarations) for (const id of ids(d.id)) put(s, id.name, body ? "once" : "block", n, d.end);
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
  const mods = [], runs = [];
  // (a file of two modules comes here as one statement, the calls joined by a comma)
  for (const n of ast.body) for (let c of n.type !== "ExpressionStatement" ? [] : n.expression.type === "SequenceExpression" ? n.expression.expressions : [n.expression]) {
    while (c && (c.type === "UnaryExpression" || c.type === "ParenthesizedExpression")) c = c.argument || c.expression;
    if (c?.type !== "CallExpression") continue;
    const f = c.callee.type === "MemberExpression" ? c.callee.object : c.callee;
    if (FN.test(f.type) && f.body.type === "BlockStatement" && !f.async && !f.generator) { mods.push(f); runs.push(c); }
  }
  mods.forEach((mod, m) => {
    const strict = mod.body.body.some((q) => q.directive === "use strict");
    // blocks: the names of the blocks (and loops and catches) between the module's own body and the function
    const walk = (n, name, blocks, way) => {
      if (FN.test(n.type)) {
        const own = String(n.id?.name || name || "fn"), k = (seen.get(own) || 0) + 1; seen.set(own, k);
        out.push({ node: n, mod, m, key: k > 1 ? `${own}#${k}` : own, blocks, way });
        return;
      }
      // the methods of a class: what reads them by name finds the one that stands. (A class is strict, whatever is around it)
      if (n.type.startsWith("Class")) {
        const own = n.id?.name || name, b = n.type === "ClassExpression" && n.id ? [...blocks, own] : blocks;
        if (strict && own) for (const q of n.body.body) if (q.type === "MethodDefinition" && q.kind === "method" && !q.computed && q.key.type === "Identifier") {
          const as = `${own}.${q.static ? "static." : ""}${q.key.name}`, k = (seen.get(as) || 0) + 1; seen.set(as, k);
          out.push({ node: q.value, mod, m, key: k > 1 ? `${as}#${k}` : as, blocks: b, way: q.value.async ? "key" : q.value.generator ? "steps" : "method" });
        }
        return;
      }
      let b = blocks;
      if (n !== mod.body && /^(?:BlockStatement|SwitchStatement|For\w*Statement|CatchClause)$/.test(n.type)) {
        const names = [];
        const list = n.type === "BlockStatement" ? n.body : n.type === "SwitchStatement" ? n.cases.flatMap((c) => c.consequent) : n.type === "CatchClause" ? [] : [n.init || n.left].filter(Boolean);
        if (n.type === "CatchClause") names.push(...ids(n.param).map((q) => q.name));
        for (const q of list) { if (q.type === "VariableDeclaration" && q.kind !== "var") for (const d of q.declarations) names.push(...ids(d.id).map((q) => q.name)); else if (/^(?:Function|Class)Declaration$/.test(q.type)) names.push(q.id.name); }
        b = [...blocks, ...names];
      }
      kids(n, (q, k) => walk(q, n.type === "VariableDeclarator" && k === "init" ? n.id.name : n.type === "AssignmentExpression" && k === "right" ? n.left.property?.name || n.left.name : n.type === "Property" && k === "value" ? n.key.name || n.key.value : "", b, q === n.value && n.type === "Property" && (n.method || n.kind !== "init") ? (n.kind !== "init" || q.async ? "key" : q.generator ? "steps" : "method") : n.type === "Property" && k === "key" ? "key" : ""));
    };
    for (const q of mod.params) walk(q, "", ["\0params"], "");
    for (const q of mod.body.body) walk(q, "", [], "");
  });
  return { ast, out, mods, runs };
}

/* Functions whose text somebody reads. three.js knows a changed shader by the text of its onBeforeCompile: two of
   those must never read the same, nor one of them read new; and city/carinstances.js looks in it for a word. Everything
   inside them stays too. A hook comes there by many ways (a choice of three, a maker of hooks, a variable, a helper in
   another file), so whatever speaks of a shader's text is one, however it gets there. And idle-lift.mjs signs the ones
   it moves (SIGN): out there they no longer have the name they are known by. */
export const SIGN = /^made [0-9a-f]{8}$/;
const TEXT = /^(?:onBeforeCompile|customProgramCacheKey)$/, SHADER = /^(?:vertexShader|fragmentShader)$/;
export function toldOf(ast) {
  const names = new Set(), told = new Set(), all = [], vars = [];
  const say = (n) => {
    if (!n) return;
    if (FN.test(n.type)) told.add(n);
    else if (n.type === "Identifier") names.add(n.name);
    else if (n.type === "MemberExpression") { if (!n.computed) names.add(n.property.name); }
    else if (n.type === "ConditionalExpression") { say(n.consequent); say(n.alternate); }
    else if (n.type === "LogicalExpression") { say(n.left); say(n.right); }
    else if (n.type === "AssignmentExpression") say(n.right);
    else if (n.type === "SequenceExpression") say(n.expressions.at(-1));
    else if (n.type === "CallExpression") say(n.callee);      // (a maker of hooks: what it makes stands in it)
  };
  const walk = (n, up, slot, over) => {
    if (FN.test(n.type)) { over = over.concat(n); all.push([n, n.id?.name || (up.type === "VariableDeclarator" ? up.id.name : up.type === "AssignmentExpression" ? up.left.property?.name || up.left.name : up.type === "Property" && slot === "value" ? up.key.name || up.key.value : "")]); }
    if (FN.test(n.type) && n.body.type === "BlockStatement" && SIGN.test(n.body.body[0]?.directive)) told.add(n);
    if (n.type === "AssignmentExpression" && TEXT.test(n.left.property?.name)) say(n.right);
    else if (n.type === "Property" && TEXT.test(n.key.name)) say(n.value);
    else if (n.type === "MemberExpression" && n.property.name === "toString") say(n.object);
    else if (n.type === "MemberExpression" && SHADER.test(n.property.name) && over.length) told.add(over.at(-1));
    else if (n.type === "CallExpression" && n.callee.name === "String") say(n.arguments[0]);
    else if (n.type === "CallExpression" && n.arguments.some((q) => q.type === "Literal" && TEXT.test(q.value))) n.arguments.forEach(say);
    if (n.type === "VariableDeclarator" && n.id.type === "Identifier" && n.init) vars.push([n.id.name, n.init]);
    else if (n.type === "AssignmentExpression" && n.left.type === "Identifier") vars.push([n.left.name, n.right]);
    kids(n, (q, k) => walk(q, n, k, over));
  };
  walk(ast, ast, "", []);
  for (let was = -1; was !== names.size;) { was = names.size; for (const [name, v] of vars) if (names.has(name)) say(v); }
  // (and city/mansions.js looks in the text of a house's plan, in whatever file it is, for the cloths it names)
  for (const [n, name] of all) if (names.has(name) || name === "build" && n.generator) told.add(n);
  return told;
}
// names called with new (or built upon) in a file, by the last word of each: new a.b.C() says C
function newsOf(ast, to = new Set()) {
  const say = (n) => {
    if (n.type === "Identifier") to.add(n.name);
    else if (n.type === "MemberExpression") to.add(n.computed ? String(n.property.value) : n.property.name);
    else if (n.type === "ConditionalExpression") { say(n.consequent); say(n.alternate); }
    else if (n.type === "LogicalExpression") { say(n.left); say(n.right); }
  };
  const go = (n) => {
    if (n.type === "NewExpression") say(n.callee);
    else if (n.type.startsWith("Class") && n.superClass) say(n.superClass);
    else if (n.type === "MemberExpression" && n.property.name === "prototype") say(n.object);
    kids(n, go);
  };
  go(ast); return to;
}
export const newNames = (code, to) => newsOf(parseAst(code), to);

// why a function cannot stand elsewhere, or "" (made: names called with new anywhere)
function unfit(f, made) {
  if (f.way === "key" || f.blocks.includes("\0params")) return "its place";
  const n = f.node; let why = "";
  if (n.type === "FunctionDeclaration" && f.blocks.length) return "in a block";
  if (made.has(n.id?.name) || (f.key !== "fn" && made.has(f.key.replace(/#\d+$/, "")))) return "new";
  const blocks = new Set(f.blocks);
  const own = (q, deep) => {
    if (why) return;
    if (q.type === "ThisExpression" && n.type !== "ArrowFunctionExpression") { if (!deep) f.self = true; return; }
    if (q.type === "PrivateIdentifier") { why = "private"; return; }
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
   nothing that leaves the branch but a return, a continue or a break, no arguments, yield, var or named function; a
   local must not change behind the branch's back (no inner function sets it; one that an inner function keeps is set
   once), and one the branch sets is seen by no inner function, nor by a catch of the same function.

   And the rest of a function behind a way out: most of what runs every frame is a hook that looks whether there is
   anything to do, and leaves. What stands behind `if (...) return` is a part too; it ends the function, so what it
   sets and returns needs no handing back. So is what stands behind a way out of any block, and the body of a loop
   over things there are none of now (its `continue` is a return there).

   And a function that another one makes (a hook, a part of a factory that hands out an object of them): what it keeps
   from around it is given to it with each call, so only where all of that has one value for good, set before the
   function can be called.

   kind: value, statement, rest (of a function), loop (the body of one, or the rest of it), function; seq: several
   statements. made: names called with new. told: functions whose text is read. */
const keyOf = (code, n) => "{" + createHash("sha1").update(code.slice(n.start, n.end)).digest("hex").slice(0, 8);
function parts(code, out, all, made, told, least = 2 * STAND) {
  const list = [], at = [...all].sort((a, b) => a.id.start - b.id.start);
  const from = (x) => { let lo = 0, hi = at.length; while (lo < hi) { const m = (lo + hi) >> 1; if (at[m].id.start < x) lo = m + 1; else hi = m; } return lo; };
  const inside = new Map(), first = new Map();    // binding -> what inner functions do with it; where it is first named
  for (const u of at) if (u.b && !first.has(u.b)) first.set(u.b, u.id.start);
  for (const u of all) if (u.b && u.fn !== u.b.fn) { const e = inside.get(u.b) || { set: false }; if (u.write) e.set = true; inside.set(u.b, e); }
  /* When a function can first be called, as a place in the text of the function it stands in: where it is made, and not
     before the first place that names it. A place inside another function is worth what that one is. */
  const fnOf = (q) => { while (q && !q.fn) q = q.up; return q; };
  const named = new Map(), mentions = new Map(), scopeOf = new Map();     // function -> its binding; binding -> the places that name it
  for (const u of at) {
    for (let q = u.fn; q && !scopeOf.has(q.node); q = fnOf(q.up)) scopeOf.set(q.node, q);
    const b = u.b; if (!b) continue;
    if (u.write && b.decl?.type === "VariableDeclaration") { for (const d of b.decl.declarations) if (d.id === u.id && d.init && FN.test(d.init.type)) named.set(d.init, b); continue; }
    if (b.decl?.type === "FunctionDeclaration") named.set(b.decl, b);
    (mentions.get(b) || mentions.set(b, []).get(b)).push(u);
  }
  const climb = (q, pos, to, seen) => { for (; q && q !== to; q = fnOf(q.up)) pos = called(q.node, seen); return pos; };
  const called = (f, seen = new Set()) => {
    const b = named.get(f), made_at = f.type === "FunctionDeclaration" ? -1 : f.start;
    if (!b || b.kind !== "once" || b.sets > 1) return made_at;
    if (seen.has(f)) return Infinity;
    seen.add(f);
    let r = Infinity;
    for (const u of mentions.get(b) || []) if (u.id.start < f.start || u.id.start >= f.end) r = Math.min(r, climb(u.fn, u.id.start, fnOf(b.at), seen));
    seen.delete(f);
    return Math.max(r, made_at);
  };
  // values that nobody looks at: `a && (x = 1, y = 2)` is how the minifier writes an if
  const unused = new WeakSet(), lost = (q) => { unused.add(q); if (q.type === "SequenceExpression") q.expressions.forEach(lost); else if (q.type === "LogicalExpression") lost(q.right); else if (q.type === "ConditionalExpression") { lost(q.consequent); lost(q.alternate); } };
  const judge = (n, mod, caught, kind, seq) => {
    const fun = kind === "function";
    if (weight(n, fun) < (fun ? 1.5 : 1) * least) return null;
    let ok = true, returns = 0;
    let self = false;
    const turns = [], stops = [], gives = [];     // its `continue`s, `break`s and `return`s
    const look = (q, deep, loop, sw, labels) => {
      if (!ok) return;
      const t = q.type;
      if (t === "PrivateIdentifier") { ok = false; return; }
      if (t === "ThisExpression") { if (deep < 2) { self = true; if (fun && n.type === "ArrowFunctionExpression") ok = false; } return; }
      if (t === "Super" || t === "MetaProperty" || (t === "Identifier" && q.name === "arguments")) { if (deep < 2) ok = false; return; }
      if (!deep && !fun) {
        if (t === "YieldExpression" || t === "AwaitExpression" || (t === "ForOfStatement" && q.await) || (t === "VariableDeclaration" && q.kind === "var") || t === "FunctionDeclaration" || (t === "ClassDeclaration" && seq)) { ok = false; return; }
        if (t === "ReturnStatement") { returns++; gives.push(q); }
        if (t === "BreakStatement" && (q.label ? !labels.includes(q.label.name) : !loop && !sw)) { if (q.label) ok = false; stops.push(q); return; }
        if (t === "ContinueStatement" && (q.label ? !labels.includes(q.label.name) : !loop)) { if (q.label) ok = false; turns.push(q); return; }
        if (t === "LabeledStatement") labels = [...labels, q.label.name];
      }
      const d = t === "ArrowFunctionExpression" ? Math.max(deep, 1) : FN.test(t) || t.startsWith("Class") ? 2 : deep;
      const l = loop || /^(?:For|While|DoWhile)/.test(t), w = sw || t === "SwitchStatement";
      kids(q, (x) => look(x, d, l, w, labels));
    };
    if (fun) kids(n, (q) => look(q, 0, false, false, [])); else look(n, 0, false, false, []);
    if (!ok) return null;
    const reads = new Set(), writes = new Set();
    const home = fun && scopeOf.get(n), when = fun && called(n);
    for (let i = from(n.start); i < at.length && at[i].id.start < n.end; i++) {
      const u = at[i], b = u.b; if (!b) continue;
      const q = b.at.node;
      if (q === n && !b.at.fn && fun) return null;                                // a function that calls itself by its own name
      if (q.start >= n.start && q.end <= n.end) continue;                         // its own
      if (q === mod || q.type === "Program") continue;                            // the module's, the page's
      if (seq && b.decl?.type === "VariableDeclaration" && b.decl.start >= n.start && b.decl.end <= n.end && first.get(b) >= n.start) continue;
      if (b.name === "arguments" || b.kind === "many" && b.sets > 1) return null;
      if (!fun && b.ready > n.start) return null;
      const inner = u.fn.node.start >= n.start && u.fn.node.end <= n.end;         // read by a function the branch makes
      if (fun && b !== named.get(n) && b.ready > climb(fnOf(home.up), when, b.fn)) return null;
      const once = b.sets <= 1;
      if (u.write) { if (inner || b.fn !== u.fn || inside.has(b)) return null; writes.add(b.name); }
      else if (!once && (inner || b.fn !== u.fn || inside.get(b)?.set)) return null;
      else if (inner && !b.decl && b.kind !== "param") return null;               // (it may be given its value later)
      reads.add(b.name);
    }
    if (writes.size && kind !== "rest" && (caught || kind === "value" && !unused.has(n))) return null;
    if (fun && [...reads].some((r) => home?.names.has(r))) return null;
    for (const w of writes) reads.add(w);
    if (reads.size > Math.min(60, Math.max(14, weight(n, true) / 150))) return null;      // (each is handed over twice)
    return { n, key: keyOf(code, n), reads: [...reads], writes: [...writes], returns, kind, seq, turns, stops, gives, self };
  };
  const leaves = (q) => /^(?:Return|Continue|Break|Throw)Statement$/.test(q.type) || q.type === "BlockStatement" && q.body.length && leaves(q.body[q.body.length - 1]);
  // a function inside another, where a plain one of the same name can stand for it
  const inner = (n, mod, f, up, slot) => {
    if (told.has(n) || slot === "key" || /^(?:Method|Property)Definition$/.test(up.type)) return;
    const prop = up.type === "Property", way = prop && up.method ? n.generator ? "steps" : "method" : "";
    if (prop && (up.kind !== "init" || up.method && n.async)) return;
    const name = n.id?.name || (prop ? up.key.name || up.key.value : up.type === "VariableDeclarator" ? up.id.name : up.type === "AssignmentExpression" ? up.left.property?.name || up.left.name : "");
    if (name && made.has(name)) return;
    if (n.type === "FunctionDeclaration" && named.get(n)?.kind !== "once") return;
    if (n.params.some((q) => q.type !== "Identifier")) { const own = new Set(n.body.type === "BlockStatement" ? n.body.body.flatMap((q) => q.type === "VariableDeclaration" ? q.declarations.flatMap((d) => ids(d.id).map((i) => i.name)) : q.id ? [q.id.name] : []) : []); let bad = false; const look = (q) => { if (q.type === "Identifier" && own.has(q.name)) bad = true; kids(q, look); }; n.params.forEach(look); if (bad || n.body.body?.[0]?.directive !== undefined) return; }
    const p = judge(n, mod, false, "function"); if (p) { p.f = f; p.way = way; list.push(p); }
  };
  const walk = (n, mod, caught, f, at_body, up, slot) => {
    if (told.has(n)) return;
    if (FN.test(n.type) && n !== f.node) inner(n, mod, f, up, slot);
    const take = (q, kind, seq) => { const p = q && judge(q, mod, caught, kind, seq); if (p) { p.f = f; list.push(p); } };
    // what stands behind a way out of a block
    const behind = (l, kind) => { for (let i = 0; i < l.length - 1; i++) if (l[i].type === "IfStatement" && (leaves(l[i].consequent) || l[i].alternate && leaves(l[i].alternate))) take({ type: "BlockStatement", start: l[i + 1].start, end: l[l.length - 1].end, body: l.slice(i + 1) }, kind, true); };
    const loop = /^(?:For|While|DoWhile)/.test(n.type);
    if (FN.test(n.type)) { caught = false; if (n.body.type === "BlockStatement") behind(n.body.body, "rest"); }
    else if (loop) { take(n.body, "loop"); if (n.body.type === "BlockStatement") behind(n.body.body, "loop"); }
    else if (n.type === "BlockStatement" && !at_body) behind(n.body, "statement");
    if (n.type === "ExpressionStatement") lost(n.expression); else if (n.type === "SequenceExpression") n.expressions.slice(0, -1).forEach(lost);
    if (n.type === "IfStatement") { take(n.consequent, "statement"); if (n.alternate?.type !== "IfStatement") take(n.alternate, "statement"); }
    else if (n.type === "LogicalExpression") take(n.right, "value");
    else if (n.type === "ConditionalExpression") { take(n.consequent, "value"); take(n.alternate, "value"); }
    kids(n, (q, k) => walk(q, mod, caught || n.type === "TryStatement", f, (loop || FN.test(n.type)) && q === n.body, n, k));
  };
  for (const f of out) if (weight(f.node, true) >= least) walk(f.node, f.mod, false, f);
  return list.sort((a, b) => a.n.start - b.n.start || b.n.end - a.n.end);
}

/* code of closed modules -> the same with the named functions put away. names: a Set of keys. base: the number of its
   first text (putAway.next: that of the next file's).

   A short helper that is called a great many times while the world is built is better off without a stand-in ("~" on the
   list): every function put away that calls it gets a copy of its own, in the text it is made from, and the one in the module is
   never run by them. It keeps nothing itself (what it changes is the module's), so which copy runs is all the same;
   that holds where it is only called, and only there is it copied. (Not what idle-lift.mjs moved out: that is out so
   that the one put away leaves nothing behind. And not one that makes functions: what it made would keep the whole text it
   was copied to. Half a megabyte of airport hung on the one that says "paint me again later".) */
const leaving = (n) => { let r = false; kids(n, function look(q, k) { if (r) return; const on = (x) => kids(x, (y, j) => { if (FN.test(y.type) && !(x.type === "CallExpression" && (j === "callee" || x.callee.type === "MemberExpression" && HERE.test(x.callee.property.name)))) r = true; on(y); }); if (FN.test(q.type)) r = true; on(q); }); return r; };
// (ready: a file's three lists in ready-code.json. Every text says which it is on, 1 to 3, and 4 to 6 if it must not be called for nothing; 0: none)
export function putAway(code, names, base = 0, news, least, ready) {
  putAway.next = base;
  if (!names?.size || /\bidle\$/.test(code)) return code;
  const { ast, out, mods, runs } = standing(code), made = new Set([...newsOf(ast), ...news || []]), told = toldOf(ast);
  const long = (n) => n.end - n.start >= MIN, away = [], short = new Map();
  for (const f of out) if ((names.has(f.key) || names.has("~" + f.key)) && !told.has(f.node) && !unfit(f, made)) { if (names.has(f.key) && weight(f.node, true) >= (least ?? LIGHT)) away.push(f); if (names.has("~" + f.key) && !long(f.node) && f.node.type === "FunctionDeclaration" && !/^made\$/.test(f.key) && !leaving(f.node)) short.set(f.node, f); }
  const all = places(ast), gone = new Map(away.map((f) => [f.node, []])), cut = [], values = new Set();
  let till = -1;
  for (const q of parts(code, out, all, made, told, least)) {
    // (one that is put away goes whole; but what a big one makes may outlive it, and would keep all its code)
    const l = gone.get(q.f.node) || cut;
    if (!names.has(q.key) || q.n.start < till || l !== cut && (q.kind !== "function" || weight(q.f.node, true) < (least ?? 24 * STAND))) continue;
    l.push(q); till = q.n.end;
  }
  if (!away.length && !cut.length) return code;
  // who calls which short ones: [function that stands, its helper, only called]
  const calls = new Map(), owner = [...out].sort((a, b) => a.node.start - b.node.start);
  const ownerOf = (at) => { let lo = 0, hi = owner.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (owner[m].node.start <= at) lo = m; else hi = m - 1; } const f = owner[lo]; return f && f.node.start <= at && at < f.node.end ? f.node : null; };
  const sets = new Set();
  for (const u of all) {
    const h = u.b?.kind === "once" && short.has(u.b.decl) ? u.b.decl : null; if (!h) continue;
    if (u.write) { sets.add(h); continue; }
    const o = ownerOf(u.id.start); if (!o || !u.call) values.add(h); if (!o) continue;
    let m = calls.get(o); if (!m) calls.set(o, (m = new Map()));
    m.set(h, (m.get(h) ?? true) && !!u.call);
  }
  // (a short one that only those put away call is never run where it stands: they have their own)
  const from = new Map(), known = new Map();
  for (const [o, m] of calls) for (const h of m.keys()) (from.get(h) || from.set(h, []).get(h)).push(o);
  const runsHere = (h) => {
    if (known.has(h)) return known.get(h);
    known.set(h, false);
    const r = values.has(h) || sets.has(h) || (from.get(h) || []).some((o) => o !== h && !gone.has(o) && (!short.has(o) || runsHere(o)));
    known.set(h, r); return r;
  };
  for (let i = away.length - 1; i >= 0; i--) if (short.has(away[i].node) && !runsHere(away[i].node)) { gone.delete(away[i].node); away.splice(i, 1); }
  const helpers = (n) => {
    const got = new Set(), todo = [n];
    while (todo.length) for (const [h, only] of calls.get(todo.pop()) || []) if (only && !sets.has(h) && !got.has(h)) { got.add(h); todo.push(h); }
    // (one that is used as a value further down keeps the module's own for all)
    for (const q of [n, ...got]) for (const [h, only] of calls.get(q) || []) if (!only) got.delete(h);
    return [...got].sort((a, b) => a.start - b.start);
  };
  /* Every text has a number of its own in the whole game (base: where this file's begin), and what stands for it says
     it: two functions that read differently must not come to read the same. */
  const texts = [], of = mods.map(() => []), wanted = [];
  const want = (key) => 1 + (ready || []).findIndex((l) => l.includes(key));
  // (what its arguments are given when there are none must do nothing)
  const idles = (n) => { let ok = true; const look = (q) => { if (/^(?:Call|New|Assignment|Update|TaggedTemplate|Yield|Await)Expression$/.test(q.type)) ok = false; kids(q, look); }; n.params.forEach(look); return ok && n.body.type === "BlockStatement" && n.body.body[0]?.directive === undefined; };
  const keep = (m, text, is = 0) => { wanted.push(is); of[m].push(texts.length); return `__cbzGet(${base + texts.push(text) - 1})`; };
  const splice = (from, to, edits) => { let o = "", p = from; for (const [a, b, t] of edits.sort((a, b) => a[0] - b[0])) { o += code.slice(p, a) + t; p = b; } return o + code.slice(p, to); };
  // the function that stands: as many arguments, and the same .length. One of its own only where it has more to hand over, or the place asks for it
  const named = mods.map(() => []);
  const stand = (n, way, get, self, first = [], f) => {
    const k = n.params.length, d = n.params.findIndex((q) => q.type === "AssignmentPattern");
    if (!way && !first.length && k < 32 && !n.params.some((q) => q.type === "RestElement") && !(self && n.type === "ArrowFunctionExpression") && (f || n.type !== "FunctionDeclaration")) {
      const i = get.slice(9, -1), c = ((d < 0 ? 0 : k - d) * 32 + k) * 2 + (self ? 1 : 0);
      if (n.type !== "FunctionDeclaration") return [n.start, n.end, `__cbzStand(${i},${c})`];
      named[f.m].push([n.id.name, i, c]); return [n.start, n.end, ""];
    }
    const a = n.params.map((q, k) => (q.type === "RestElement" ? "..." : "") + "idle$" + k), takes = n.params.map((q, k) => a[k] + (q.type === "AssignmentPattern" ? "=void 0" : "")).join();
    const call = `${way === "steps" ? "yield* " : ""}${get}${self ? ".call(this" + (first.length + a.length ? "," : "") : "("}${[...first, ...a].join()})`;
    return [n.start, n.end, n.type === "FunctionDeclaration" ? `function ${n.id.name}(${takes}){return ${call}}` : way ? `(${takes}){return ${call}}` : n.type === "ArrowFunctionExpression" ? `((${takes})=>${call})` : `function(${takes}){return ${call}}`];
  };
  const edit = ({ n, f, key, reads, writes, returns, kind, turns, stops, gives, way, self }) => {
    const is = want(key), word = is ? GUARD : "";
    if (kind === "function") {
      const dry = is && idles(n), given = [...reads, ...n.params.map((q) => code.slice(q.start, q.end))].join(), body = dry ? "{" + GUARD + code.slice(n.body.start + 1, n.body.end) : code.slice(n.body.start, n.body.end), a = n.async ? "async " : "";
      return stand(n, way, keep(f.m, n.type !== "ArrowFunctionExpression" ? `${a}function${n.generator ? "*" : ""}(${given})${body}` : `${a}(${given})=>${n.body.type === "BlockStatement" ? body : `(${body})`}`, !is || dry ? is : is + 3), self, reads);
    }
    const args = reads.join(), call = (body) => keep(f.m, self ? `function(${args}){${word}${body}}` : `(${args})=>{${word}${body}}`, is) + (self ? `.call(this${args && "," + args})` : `(${args})`);
    const back = writes.length > 1 ? `[${writes.join()}]` : writes[0], t = code.slice(n.start, n.end);
    if (kind === "value") {
      if (writes.length) return [n.start, n.end, `(${back}=${call(`(${t});return ${back}`)})`];
      return [n.start, n.end, keep(f.m, self ? `function(${args}){${word}return (${t})}` : is ? `(${args})=>{${word}return (${t})}` : `(${args})=>(${t})`, is) + (self ? `.call(this${args && "," + args})` : `(${args})`)];
    }
    if (kind === "rest") return [n.start, n.end, `return ${call(t)}`];
    // how it ended: by itself, or with the loop around it going on or over, or with the function
    const on = kind === "loop" ? [] : turns, ways = returns || on.length || stops.length, all = ways && writes.length;
    const end = all ? (k, v) => `return[${k},${v},${writes.join()}];` : (k, v) => k === 3 ? "" : ways ? `return ${["idle$not", "idle$next", "idle$stop"][k]};` : back ? `return ${back};` : "return;";
    const cuts = [...turns.map((q) => [q.start, q.end, end(kind === "loop" ? 0 : 1, 0)]), ...stops.map((q) => [q.start, q.end, end(2, 0)])];
    if (all) for (const q of gives) cuts.push([q.start, q.end, end(3, q.argument ? `(${code.slice(q.argument.start, q.argument.end)})` : "void 0")]);
    const body = splice(n.start, n.end, cuts) + (ways || back ? "\n;" + end(0, 0) : ""), made = call(body);
    const go = on.length && "continue", stop = stops.length && "break";
    if (all) return [n.start, n.end, `{const idle$r=${made};${writes.map((w, i) => `${w}=idle$r[${i + 2}];`).join("")}${[[1, go], [2, stop], [3, returns && "return idle$r[1]"]].filter((q) => q[1]).map(([k, q]) => `if(idle$r[0]===${k})${q};`).join("")}}`];
    if (ways) return [n.start, n.end, `{const idle$r=${made};${go ? `if(idle$r===idle$next)${go};` : ""}${stop ? `if(idle$r===idle$stop)${stop};` : ""}${returns ? "if(idle$r!==idle$not)return idle$r" : ""}}`];
    return [n.start, n.end, back ? `{${writes.length > 1 ? `(${back}=${made})` : `${back}=${made}`}}` : `{${made}}`];
  };
  const whole = (f) => {
    const n = f.node, is = want(f.key), dry = is && idles(n), t = splice(n.start, n.end, [...dry ? [[n.body.start + 1, n.body.start + 1, GUARD]] : [], ...gone.get(n).map(edit)]);
    const text = f.way ? (f.way === "steps" ? "function*" : "function") + t : t.replace(/^(async\s+)?function(\s*\*)?\s*[\w$]*/, "$1function$2"), own = helpers(n).map((h) => code.slice(h.start, h.end));
    return stand(n, f.way, keep(f.m, own.length ? `(()=>{${own.join("\n")};return ${text}})()` : text, !is || dry ? is : is + 3), f.self, [], f);
  };
  const edits = [];
  mods.forEach((mod, m) => {
    for (const q of cut) if (q.f.m === m) edits.push(edit(q));
    for (const f of away) if (f.m === m) edits.push(whole(f));
  });
  mods.forEach((mod, m) => {
    if (!of[m].length) return;
    if (named[m].length) {
      const i = code.lastIndexOf(")", mod.body.start), c = runs[m], j = c.end - 1;
      edits.push([i, i, (mod.params.length ? "," : "") + named[m].map((q) => q[0]).join()], [j, j, (c.arguments.length ? "," : "") + `...__cbzStands("${named[m].map((q) => q[1] + " " + q[2]).join(" ")}")`]);
    }
    let at = mod.body.start + 1, pre = "";
    for (const q of mod.body.body) { if (q.directive === undefined) break; at = q.end; pre = ";"; }
    /* (the texts of one module stand together: numbered as they are written, one module after the other)
       The 0`` is there for Safari. A function keeps the first 64 texts it gave to eval, with all that was compiled from
       them, for as long as it lives itself: what was put away never went. Only a text with a tagged template in it is not
       kept (WebKit: DirectEvalCodeCache.cpp, NoEvalCacheFeature in Parser.cpp). It stands in a function that is never
       called: the parser still sees it, and no bytecode or template object is made for it (1 KB less for every function
       made, measured in jsc). */
    /* (the texts stand in groups: what Safari makes ready for a function counts every function written in it, called or not) */
    const say = (l) => `{switch(i){${l.map((i) => `case ${base + i}:return ()=>${texts[i]};`).join("\n")}}}`, groups = [];
    for (let i = 0; i < of[m].length; i += GROUP) groups.push(of[m].slice(i, i + GROUP));
    edits.push([at, at, pre + `var idle$not={},idle$next={},idle$stop={};__cbzTexts(${base + of[m][0]},${of[m].length},"${of[m].map((i) => LOOP.test(texts[i]) ? 1 : 0).join("")}",idle$text,idle$eval${of[m].some((i) => wanted[i]) ? `,"${of[m].map((i) => wanted[i]).join("")}"` : ""});` +
      `function idle$eval(s){return ${EVAL}(s)}` + (groups.length === 1 ? `function idle$text(i)${say(groups[0])}`
        : groups.map((l, k) => `function idle$text${k}(i)${say(l)}`).join("") + `function idle$text(i){switch((i-${base + of[m][0]})/${GROUP}|0){${groups.map((l, k) => `case ${k}:return idle$text${k}(i);`).join("")}}}`)]);
  });
  putAway.next = base + texts.length;
  return splice(0, code.length, edits);
}
// (for the tools that look at the list)
export const branches = (code, least) => { const { ast, out } = standing(code); return parts(code, out, places(ast), newsOf(ast), toldOf(ast), least); };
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

/* A MODULE'S OWN const AND let BECOME var. Each time a text is made into a function, Safari first gathers every const and
   let of the scopes around it, whether the text names them or not (it has to know what may not be read yet): with 300 of
   them that is 98 millionths of a second, with var 17. And every function written beside them keeps a record of them, run
   or not. At the top of a module, where no loop goes round, the two words mean the same, but for a name that is read before
   its line, which is an error in the one and undefined in the other. (A function in a block would reach out to a var of its
   name, in sloppy code: there the word stays.) */
export function plainVars(code) {
  const { mods } = standing(code), edits = [];
  for (const m of mods) {
    const blocks = new Set(), look = (n) => { if (FN.test(n.type)) return; if (n.type === "FunctionDeclaration") return; kids(n, (q) => { if (q.type === "FunctionDeclaration") blocks.add(q.id.name); else look(q); }); };
    for (const q of m.body.body) if (q.type !== "FunctionDeclaration") look(q);
    for (const q of m.body.body) if (q.type === "VariableDeclaration" && /^(?:const|let)$/.test(q.kind) && !q.declarations.some((d) => ids(d.id).some((i) => blocks.has(i.name)))) edits.push([q.start, q.start + q.kind.length]);
  }
  let o = "", p = 0;
  for (const [a, b] of edits.sort((a, b) => a[0] - b[0])) { o += code.slice(p, a) + "var"; p = b; }
  return o + code.slice(p);
}

// the same code, counting (idle-code-list.mjs): of every standing function, how often it started, and how often anything in it started or looped
export function counted(code, path) {
  const starts = (n, t) => {
    const b = n.body; if (b.type !== "BlockStatement") return [b.start, `(${t},`];
    let at = b.start + 1, pre = ""; for (const q of b.body) { if (q.directive === undefined) break; at = q.end; pre = ";"; }
    return [at, pre + t + ";"];
  };
  const { ast, out } = standing(code), edits = [];
  for (const q of parts(code, out, places(ast), newsOf(ast), toldOf(ast))) {
    const t = `__cbzRuns[${2 * (counted.keys.push([path, q.key, q.f.key]) - 1)}]++`, { n } = q;
    if (q.kind === "function") { edits.push(starts(n, t)); if (n.body.type !== "BlockStatement") edits.push([n.body.end, ")", n.body]); continue; }
    if (q.seq) edits.push([n.start, t + ";"]);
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
export const COUNTER = "<script>var __cbzRuns=new Uint32Array(2e6)</script>";

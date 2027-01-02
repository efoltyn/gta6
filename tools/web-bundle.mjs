/* A PUBLISHED PAGE'S SCRIPTS, JOINED. tools/build-web-release.mjs calls it; the source has
   no build step and none is wanted there.

   gang-city.html asked for 926 scripts. GitHub Pages lets a browser keep a file for ten
   minutes, so every later visit asked 926 times "still the same?" before the game could
   start, and a first visit was 926 small answers. Joined in their own order they are a
   dozen files. What a file could tell apart from its neighbours stays as it was:

     its own tag    code reads where it was loaded from off document.currentScript.src
                    (city/worldmap.js names every land builder by it), and later off
                    document.scripts (core/bakecache.js: the key of the shipped terrain is
                    the src of every terrain script, in order). Each file gets a tag made
                    for it, with its src and a type no browser runs or fetches, standing
                    in the page while its code runs and after.
     its own fall   a script that throws does not stop the next one: every file is in a
                    try of its own, and what it threw is thrown again on the page's own
                    account (window.onerror, the console).
     its own rules  a "use strict" at the head of a file, or a name declared at its top,
                    would hold for its neighbours: such a file is left out, with its own
                    tag, in its place (today there is none: every module is a closure).

   A run ends at an inline script, at a tag that carries anything besides its src, at a
   vendored file, and after a file that writes a tag of its own (core/slice.js, whose
   manifest has to be there before the next script). The cuts between the bundles are
   made on the full list of index.html, not on a page's, so two pages that keep the same
   scripts (Gang City and Frontier) share the same files. */
import { createHash } from "node:crypto";
import { parseAst } from "rollup/parseAst";

const TAG = /<script\b([^>]*)><\/script>/g, SRC = /^\s*src="([^"]+)"\s*$/;
export const TARGET = 2.2e6;                  // about this many characters a bundle

/* A CALL OF Math.max IS TWO LOOKUPS. Safari keeps a record, a profile and machine code for every place that reads a
   property, and a joined page has 33,000 places that read one of Math in code that has run (Gang City; Frontier
   22,000): about a kilobyte each once warm, for an answer that never changes. So the page names them once, as
   constants before the first bundle, and the bundles call those (measured in jsc: 1.9 KB a place -> 0.9, and
   warm in half the time). PI is written out. Math.random stays: city/peds.js and systems/wildfire.js put their
   own in its place for a while. Code that is sent to a worker as text has no such page: see STAYS. */
const FIXED = { Math: "abs acos asin atan atan2 ceil cos exp floor fround hypot imul log max min pow round sign sin sqrt tan trunc", Array: "isArray", Number: "isFinite", Object: "assign create keys" };
const fixed = Object.entries(FIXED).flatMap(([o, l]) => l.split(" ").map((k) => [`${o}.${k}`, `${o}$${k}`]));
export const CONSTANTS = { ...Object.fromEntries(fixed), "Math.PI": String(Math.PI) };      // (esbuild's define: a name of the file's own is left alone)
export const STAYS = /\b(?:Worker|Blob|eval)\b|\b(?:Math|Array|Number|Object)\$/;
/* TWO OF THEM ARE WRITTEN OUT. Math.hypot and Math.atan2 are calls out of the script into the engine, 12.6 and 32.7 ns each
   in jsc, and a street of 240 people asks for tens of thousands a frame. A square root and the arc tangent of one number are
   not: 1.7 and 17 ns. The answers are the same but for the last digit, which Chrome and Safari never had alike either.
   What these do not cover (an empty value, a number too great or small to square) goes to the engine's own. */
export const WRITTEN = {
  "Math.hypot": "((H,Q)=>function(a,b,c){const n=arguments.length;if(n===2){const s=a*a+b*b;if(s>1e-280&&s<1e280)return Q(s);return a===0&&b===0?0:H(a,b)}if(n===3){const s=a*a+b*b+c*c;if(s>1e-280&&s<1e280)return Q(s);return a===0&&b===0&&c===0?0:H(a,b,c)}return H.apply(null,arguments)})(Math.hypot,Math.sqrt)",
  "Math.atan2": "((A,T,P)=>function(y,x){if(y>0||y<0){const r=y/x;if(x>0){if(r===r)return T(r)}else if(x<0&&r===r)return y>0?T(r)+P:T(r)-P}else if(y===0&&x>0)return y;return A(y,x)})(Math.atan2,Math.atan,Math.PI)",
};
const NAMED = `<script>const ${fixed.map(([a, b]) => b + "=" + (WRITTEN[a] || a)).join()};</script>`;

// a file that may share a block with others
export function joinable(code) {
  for (const n of parseAst(code).body) if (/Declaration$/.test(n.type) || n.directive) return false;
  return true;
}
const HEAD = (n) => `/* ${n} */(function(){var D=document,R=D.currentScript,I=[];window.__cbzFile=function(s){var t=D.createElement("script");t.type="text/x-bundled";t.setAttribute("src",s);(D.head||D.documentElement).appendChild(t);I[0]=t;};window.__cbzThrow=function(e){setTimeout(function(){throw e;},0);};Object.defineProperty(D,"currentScript",{configurable:true,get:function(){return I[0]||R;}});})();\n`;
const FOOT = `\ndelete document.currentScript;delete window.__cbzFile;delete window.__cbzThrow;\n`;
/* A FILE THAT DOES NOT ARRIVE. One lost bundle is seventy scripts: the page went on without them, into a
   menu whose PLAY led to no world, and said nothing (seen in a weighing of release 35: law.js was missing).
   So behind every script that is fetched stands one line that asks whether it came. If not, it is asked for
   again in the same place, before the next one runs (the parser waits for what is written here), and after
   three times the page stops and says so, instead of starting half a game. A bundle says itself that it ran
   to its end (cut short, it does not parse and says nothing); the rest is known by its error event. */
const GOT = `<script>(function(w){var have=w.__cbzHave={},n={};w.__cbzLost=0;w.__cbzGot=function(u,k){if(k?have[k]:!w.__cbzLost)return;w.__cbzLost=0;n[u]=(n[u]||0)+1;if(n[u]<4){document.write('<script src="'+u+(u.indexOf("?")<0?"?":"&")+"again="+n[u]+'" onerror="__cbzLost=1"><\\/script><script>__cbzGot("'+u+'","'+k+'")<\\/script>');return;}w.CBZ?.playLog?.log("loadFail",n[u]);w.stop();var d=document.createElement("div");d.id="cbzHalf";d.style.cssText="position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;padding:24px;background:#0b0d10;color:#fff;font:600 19px/1.45 Fredoka,Arial,sans-serif;text-align:center";d.innerHTML='<div>Part of the game did not arrive.<br>Check your connection and try again.</div><button style="font:700 19px/1 Fredoka,Arial,sans-serif;padding:17px 34px;border:0;border-radius:999px;background:#39d16a;color:#06210f">Try again</button>';d.lastChild.onclick=function(){w.CBZ?.playLog?.log("retry");location.reload();};(document.body||document.documentElement).appendChild(d);};})(window)</script>`;
const guarded = (html, page) => { let first = true; return html.replace(TAG, (all, attrs) => { const s = SRC.exec(attrs); if (!s) return all;
  const u = s[1], k = /^bundles\//.test(u) ? u.replace(/[?#].*$/, "") : "", t = `<script src="${u}" onerror="__cbzLost=1"></script><script>__cbzGot("${u}","${k}")</script>`; if (!first) return t; first = false; return NAMED + page + GOT + t; }); };
export function bundleText(name, parts) {
  return HEAD(name) + parts.map(([src, code]) => `__cbzFile(${JSON.stringify(src)});try{\n${code.replace(/\n?\/\/# sourceMappingURL=.*$/, "")}\n}catch(e){__cbzThrow(e)}`).join("\n") + `\n__cbzHave[${JSON.stringify(name)}]=1;` + FOOT;
}

/* The cuts: which bundle each script of the full list belongs to, by the size of what is
   published. order: every src path of index.html (no ?v=), size(path) in characters. */
export function cutsOf(order, size, separate) {
  const of = new Map(); let k = 0, n = 0;
  for (const p of order) {
    // Leave a boundary on both sides even when a page omits this script.
    if (separate?.has(p)) { of.set(p, k + 1); k += 2; n = 0; continue; }
    const s = size(p);
    if (n && n + s > TARGET * 1.15) { k++; n = 0; }
    of.set(p, k); n += s;
  }
  return of;
}

/* html -> html with bundles. code(path) gives a file's published text (null: leave its tag),
   put(rel, text) writes a bundle and returns nothing, shared: hash -> path, kept between pages,
   page: what stands before the first script. */
export function bundlePage(html, slug, { cuts, code, put, shared, page = "", dir = "bundles" }) {
  const T = []; let m; TAG.lastIndex = 0;
  while ((m = TAG.exec(html))) { const s = SRC.exec(m[1]); T.push({ a: m.index, b: TAG.lastIndex, src: s ? s[1] : null }); }
  const runs = []; let run = null, end = -1, count = 0;
  const close = () => { run = null; };
  for (const t of T) {
    const p = t.src && t.src.replace(/[?#].*$/, ""), c = p && !/\/vendor\//.test(p) && !/^[a-z]+:|^\/\//.test(p) ? code(p) : null;
    if (c == null || !joinable(c)) { close(); end = t.b; continue; }
    if (run && (cuts.get(p) !== run.cut || html.slice(end, t.a).trim())) close();
    if (!run) runs.push((run = { cut: cuts.get(p), a: t.a, parts: [], tags: [] }));
    run.parts.push([t.src, c]); run.tags.push([t.a, t.b]); end = t.b;
    if (/\bdocument\.write\b/.test(c)) close();
  }
  let out = "", at = 0, n = 0; const files = [];
  for (const r of runs) {
    if (r.parts.length < 2) continue;                           // (one script alone keeps its tag)
    const h = createHash("sha256").update(bundleText("", r.parts)).digest("hex").slice(0, 12);
    let rel = shared.get(h);
    if (!rel) { rel = `${dir}/${slug}-${String(++n).padStart(2, "0")}.js`; put(rel, bundleText(rel, r.parts)); shared.set(h, rel); }
    files.push(rel); count += r.parts.length;
    out += html.slice(at, r.a) + `<script src="${rel}?v=${h}"></script>`; at = r.tags[r.tags.length - 1][1];
  }
  return { html: guarded(out + html.slice(at), page), files, joined: count, tags: T.length };
}

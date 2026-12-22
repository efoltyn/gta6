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

// a file that may share a block with others
export function joinable(code) {
  for (const n of parseAst(code).body) if (/Declaration$/.test(n.type) || n.directive) return false;
  return true;
}
const HEAD = (n) => `/* ${n} */(function(){var D=document,R=D.currentScript,I=[];window.__cbzFile=function(s){var t=D.createElement("script");t.type="text/x-bundled";t.setAttribute("src",s);(D.head||D.documentElement).appendChild(t);I[0]=t;};window.__cbzThrow=function(e){setTimeout(function(){throw e;},0);};Object.defineProperty(D,"currentScript",{configurable:true,get:function(){return I[0]||R;}});})();\n`;
const FOOT = `\ndelete document.currentScript;delete window.__cbzFile;delete window.__cbzThrow;\n`;
export function bundleText(name, parts) {
  return HEAD(name) + parts.map(([src, code]) => `__cbzFile(${JSON.stringify(src)});try{\n${code.replace(/\n?\/\/# sourceMappingURL=.*$/, "")}\n}catch(e){__cbzThrow(e)}`).join("\n") + FOOT;
}

/* The cuts: which bundle each script of the full list belongs to, by the size of what is
   published. order: every src path of index.html (no ?v=), size(path) in characters. */
export function cutsOf(order, size) {
  const of = new Map(); let k = 0, n = 0;
  for (const p of order) { const s = size(p); if (n && n + s > TARGET * 1.15) { k++; n = 0; } of.set(p, k); n += s; }
  return of;
}

/* html -> html with bundles. code(path) gives a file's published text (null: leave its tag),
   put(rel, text) writes a bundle and returns nothing, shared: hash -> path, kept between pages. */
export function bundlePage(html, slug, { cuts, code, put, shared, dir = "bundles" }) {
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
    const body = r.parts.map((q) => q.join("\u0000")).join("\u0001"), h = createHash("sha256").update(body).digest("hex").slice(0, 12);
    let rel = shared.get(h);
    if (!rel) { rel = `${dir}/${slug}-${String(++n).padStart(2, "0")}.js`; put(rel, bundleText(rel, r.parts)); shared.set(h, rel); }
    files.push(rel); count += r.parts.length;
    out += html.slice(at, r.a) + `<script src="${rel}?v=${h}"></script>`; at = r.tags[r.tags.length - 1][1];
  }
  return { html: out + html.slice(at), files, joined: count, tags: T.length };
}

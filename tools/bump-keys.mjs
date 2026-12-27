#!/usr/bin/env node
/* tools/bump-keys.mjs — a changed file gets a new ?v= everywhere it is asked for.

   A page asks for src/x.js?v=key; a phone that has that key keeps its copy. So
   a file that changed under an old key may not reach a returning player.

     node tools/bump-keys.mjs <since-ref> <new-key> [--check]
   Rewrites the key of every src/ and css/ file changed since the ref, in every
   page and script that names it. --check only lists the stale ones (exit 1). */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("..", import.meta.url)));      // (from any folder)
const [ref, key] = process.argv.slice(2), check = process.argv.includes("--check");
if (!ref || !key) { console.error("usage: bump-keys.mjs <since-ref> <new-key> [--check]"); process.exit(2); }
const sh = (c) => execSync(c, { maxBuffer: 1 << 28 }).toString().split("\n").filter(Boolean);
const changed = sh(`git diff --name-only ${ref} -- src css`).filter((f) => /\.(js|css)$/.test(f));
/* A loader hands its OWN key on to files it fetches later, so when one of those
   changed the loader needs a new key too, though its text is the same.       */
const PULLS = {
  "src/city/army.js": /^src\/(battle|units)\//,          // every battle and unit file, in Gang City and the disaster page
  "src/core/loadscreen.js": /^src\/workers\/loadscene/,  // the thread that draws the loading screens
  "src/core/studio.js": /^src\//,                        // every file of the pages in games/
};
for (const [loader, re] of Object.entries(PULLS)) if (!changed.includes(loader) && changed.some((f) => re.test(f))) changed.push(loader);
const old = (f) => { try { return execSync(`git show ${ref}:${f}`, { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).toString(); } catch (e) { return ""; } };
const pages = sh("git ls-files '*.html' 'src/*.js'").filter((f) => !/vendor/.test(f));
let stale = 0, wrote = 0;
for (const p of pages) {
  let s; try { s = readFileSync(p, "utf8"); } catch (e) { continue; }
  if (!s.includes("?v=")) continue;
  const was = old(p); let t = s;
  for (const f of changed) {
    const re = new RegExp("(" + f.replace(/[.]/g, "\\.") + "\\?v=)([A-Za-z0-9_.-]+)", "g");
    t = t.replace(re, (m, a, v) => { if (v === key || !was.includes(a + v)) return m; stale++; if (check) console.log("stale", p, a + v); return a + key; });
  }
  if (t !== s && !check) { writeFileSync(p, t); wrote++; }
}
console.log(`${changed.length} changed files, ${stale} stale keys${check ? "" : `, rewrote ${wrote} pages`}`);
process.exit(check && stale ? 1 : 0);

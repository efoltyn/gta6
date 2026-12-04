#!/usr/bin/env node
/* Old code finder: which code in the game was last written by a model older
   than Opus 5.5 / Fable 5.2, and has not been rewritten since.

   How it decides, line by line:
   - Every commit says who wrote it in its Co-Authored-By trailer
     ("Claude Fable 5", "Claude Opus 5.5 (1M context)", ...).
   - `git blame -w -M -C` gives, for each line still in HEAD, the commit that
     last changed it (whitespace ignored, moved and copied lines followed back
     to where they were written).
   - A line is OLD when that commit is by Opus 4.8, Fable 5, Opus 5, Fable 5.1
     or plain "Claude", or has no trailer and is dated before the first
     Opus 5.5 / Fable 5.2 commit. It is NEW when the commit is by Opus 5.5 or
     Fable 5.2, or has no trailer and is dated after that.
   - Mechanical sweeps that rewrote old lines without rethinking them are
     skipped, so the line keeps its real author (MECHANICAL below; add more
     with --ignore <sha>).

   It then rolls lines up into files and features, marks what Gang City loads
   (from tools/mode-slices.mjs), lists files no page loads, and counts the
   coding habits old code has more of, plus the CBZ names only old code uses
   (systems no new model has touched).

   Usage:
     node tools/old-code.mjs                 # writes docs/old-code/
     node tools/old-code.mjs --out DIR       # somewhere else
     node tools/old-code.mjs --ignore <sha>  # skip another sweep commit
     node tools/old-code.mjs --file src/race/race_track.js   # one file, per-line
*/
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { dropSetForMode } from './mode-slices.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argVal = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(ROOT, argVal('--out', 'docs/old-code'));
const ONE_FILE = argVal('--file', null);

const NEW_MODELS = /Opus 5\.5|Fable 5\.2/;
// Commits that rewrote lines mechanically; blame looks through them.
const MECHANICAL = [
  '053013b2', // three r128 -> r187 API migration across 109 files
];
for (let i = 0; i < args.length; i++) if (args[i] === '--ignore') MECHANICAL.push(args[i + 1]);

const git = (a, opts = {}) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 30, ...opts });

// ---- commits -> model -------------------------------------------------------
const commits = new Map();
{
  const raw = git(['log', '--format=%H%x1f%aI%x1f%(trailers:key=Co-Authored-By,valueonly,separator=%x1d)%x1f%s%x1e', 'HEAD']);
  for (const rec of raw.split('\x1e')) {
    const r = rec.replace(/^\n+/, '');
    if (!r) continue;
    const [sha, date, trailers, subject] = r.split('\x1f');
    const first = (trailers || '').split('\x1d').map(s => s.trim()).find(s => /claude/i.test(s)) || '';
    const model = first.replace(/\s*<.*$/, '').replace(/\s*\(1M context\)/, '').replace(/^Claude\s*/, '').trim() || (first ? 'Claude' : '');
    commits.set(sha, { sha, date, model, subject: subject || '' });
  }
}
let CUTOFF = null;
for (const c of commits.values()) if (c.model && NEW_MODELS.test(c.model) && (!CUTOFF || c.date < CUTOFF)) CUTOFF = c.date;
const cutoffMs = Date.parse(CUTOFF);
for (const c of commits.values()) {
  if (c.model) c.old = !NEW_MODELS.test(c.model);
  else { c.old = Date.parse(c.date) < cutoffMs; c.model = c.old ? 'untagged (before)' : 'untagged (after)'; }
}
const ignoreFile = path.join(os.tmpdir(), `old-code-ignore-${process.pid}.txt`);
writeFileSync(ignoreFile, MECHANICAL.map(s => git(['rev-parse', s]).trim()).join('\n') + '\n');

// ---- which files ------------------------------------------------------------
const indexHtml = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const loaded = [...indexHtml.matchAll(/<script\s+src="(src\/[^"?]+)/g)].map(m => m[1]);
const loadedSet = new Set(loaded);
const cityDrop = dropSetForMode('city', loaded, ROOT);
const files = git(['ls-files', 'src', 'css'])
  .split('\n')
  .filter(f => /\.(js|css|html)$/.test(f) && !f.startsWith('src/vendor/'));
// Any page that loads a file (index.html, disaster.html, games/*.html, lab.html, ...)
const pageOf = new Map();
for (const page of git(['ls-files', '*.html', 'games/*.html']).split('\n').filter(Boolean)) {
  const html = readFileSync(path.join(ROOT, page), 'utf8');
  // <script src>, <link href>, and script lists in the page's own code
  // ("warlord/core.js" relative to src/, as games/warlord.html loads them)
  const seen = new Set();
  for (const m of html.matchAll(/["']([\w./-]+\.(?:js|css))(?:\?[^"']*)?["']/g)) {
    for (const f of [path.normalize(path.join(path.dirname(page), m[1])), path.normalize(m[1]), path.normalize('src/' + m[1])]) {
      if (seen.has(f) || !existsSync(path.join(ROOT, f))) continue;
      seen.add(f);
      if (!pageOf.has(f)) pageOf.set(f, []);
      pageOf.get(f).push(page);
    }
  }
}
// Files no page loads but game code still names outside a comment (workers,
// lab kits, lazy loads). Mentions in comments and tools/ do not keep a file alive.
const named = (f) => {
  let out = '';
  try { out = git(['grep', '-n', '-F', path.basename(f), '--', 'src', '*.html', 'games', 'css', 'tools']); } catch { return []; }
  const by = new Set();
  for (const l of out.split('\n')) {
    const m = l.match(/^([^:]+):\d+:(.*)$/);
    if (m && m[1] !== f && !/^\s*(\/\/|\/\*|\*|<!--)/.test(m[2])) by.add(m[1]);
  }
  return [...by];
};

// ---- blame ------------------------------------------------------------------
function blame(file) {
  return new Promise((resolve) => {
    const p = spawn('git', ['blame', '-w', '-M', '-C', '--line-porcelain', '--ignore-revs-file', ignoreFile, 'HEAD', '--', file], { cwd: ROOT });
    const chunks = [];
    p.stdout.on('data', d => chunks.push(d));
    p.on('close', () => {
      const lines = [];
      let sha = null;
      for (const l of Buffer.concat(chunks).toString('utf8').split('\n')) {
        if (/^[0-9a-f]{40} /.test(l)) sha = l.slice(0, 40);
        else if (l.startsWith('\t')) lines.push({ sha, text: l.slice(1) });
      }
      resolve(lines);
    });
  });
}
async function blameAll(list) {
  const out = new Map();
  let next = 0, done = 0;
  const workers = Array.from({ length: Math.max(2, os.cpus().length) }, async () => {
    while (next < list.length) {
      const f = list[next++];
      out.set(f, await blame(f));
      if (++done % 100 === 0) process.stderr.write(`  blamed ${done}/${list.length}\n`);
    }
  });
  await Promise.all(workers);
  return out;
}

const isComment = (t) => /^\s*(\/\/|\/\*|\*|\*\/)/.test(t);
const short = (d) => d.slice(0, 10);

if (ONE_FILE) {
  const lines = await blame(ONE_FILE);
  lines.forEach((l, i) => {
    const c = commits.get(l.sha) || { model: '?', old: true, date: '?' };
    console.log(`${String(i + 1).padStart(5)} ${c.old ? 'OLD' : 'new'} ${c.model.padEnd(17)} ${short(c.date)} ${l.text}`);
  });
  process.exit(0);
}

process.stderr.write(`blaming ${files.length} files (cutoff ${CUTOFF})\n`);
const blamed = await blameAll(files);

// ---- per file ---------------------------------------------------------------
function header(file) {
  let src;
  try { src = readFileSync(path.join(ROOT, file), 'utf8'); } catch { return ''; }
  const head = src.split('\n').slice(0, 40);
  const text = [];
  let inBlock = false;
  for (const l of head) {
    const t = l.trim();
    if (!inBlock && /^\/\*/.test(t)) { inBlock = true; text.push(t.replace(/^\/\*+\s*/, '').replace(/\*\/.*$/, '')); if (/\*\//.test(t)) break; continue; }
    if (inBlock) { if (/\*\//.test(t)) { text.push(t.replace(/\*\/.*$/, '').replace(/^\*\s?/, '')); break; } text.push(t.replace(/^\*\s?/, '')); continue; }
    if (/^\/\//.test(t)) { text.push(t.replace(/^\/\/+\s*/, '')); continue; }
    if (text.length && t) break;
  }
  let s = text.join(' ').replace(/\s+/g, ' ').replace(/^[-=#\s]+/, '').trim();
  s = s.replace(/^(src\/)?[\w/.-]+\.(js|css)\s*[-:—]+\s*/i, '');
  const m = s.match(/^(.{20,160}?[.;:])(\s|$)/);
  s = m ? m[1] : s.slice(0, 160);
  return s.replace(/\|/g, '/');
}

const rows = [];
for (const f of files) {
  const lines = blamed.get(f) || [];
  const byModel = {};
  let total = 0, old = 0, oldCode = 0, code = 0, newest = '', oldest = '9', newestNew = '';
  for (const l of lines) {
    if (!l.text.trim()) continue;
    const c = commits.get(l.sha);
    if (!c) continue;
    total++;
    byModel[c.model] = (byModel[c.model] || 0) + 1;
    const comment = isComment(l.text);
    if (!comment) code++;
    if (c.old) { old++; if (!comment) oldCode++; }
    if (c.date > newest) newest = c.date;
    if (c.date < oldest) oldest = c.date;
    if (!c.old && c.date > newestNew) newestNew = c.date;
  }
  if (!total) continue;
  const birthModel = (() => {
    // whoever wrote the oldest surviving line
    let best = null;
    for (const l of lines) { const c = commits.get(l.sha); if (c && (!best || c.date < best.date)) best = c; }
    return best ? best.model : '';
  })();
  const topModel = Object.entries(byModel).sort((a, b) => b[1] - a[1])[0][0];
  rows.push({
    file: f, total, old, pctOld: old / total, code, oldCode,
    pctOldCode: code ? oldCode / code : 0,
    topModel, birthModel, oldest: short(oldest), newest: short(newest), newestNew: newestNew ? short(newestNew) : '',
    loaded: loadedSet.has(f) || f.startsWith('css/'),
    pages: pageOf.get(f) || [],
    city: (loadedSet.has(f) && !cityDrop.has(f)) || (f.startsWith('css/') && (pageOf.get(f) || []).includes('index.html')),
    byModel, desc: header(f),
  });
}

// ---- features: group files that belong together -----------------------------
const BIG_DIRS = new Set(['src/city', 'src/systems', 'src/world', 'src/core', 'src/entities', 'src', 'css', 'src/units/species', 'src/lab/kits']);
const prefixCount = {};
const stem = (f) => path.basename(f).replace(/\.(js|css|html)$/, '');
const pre = (f) => stem(f).split(/[_-]/)[0];
for (const r of rows) { const k = path.dirname(r.file) + '/' + pre(r.file); prefixCount[k] = (prefixCount[k] || 0) + 1; }
function featureOf(f) {
  const dir = path.dirname(f);
  if (dir === 'src/city/wildlife') return 'city/wildlife';
  if (dir.startsWith('src/') && !BIG_DIRS.has(dir)) return dir.slice(4);
  const p = pre(f);
  const k = dir + '/' + p;
  const d = dir === 'src' ? 'src' : dir.replace(/^src\//, '');
  if (d === 'city' && p === 'wildlife') return 'city/wildlife';
  return prefixCount[k] >= 2 ? `${d}/${p}*` : `${d}/${stem(f)}`;
}
const features = new Map();
for (const r of rows) {
  const k = featureOf(r.file);
  r.feature = k;
  let g = features.get(k);
  if (!g) features.set(k, g = { feature: k, files: [], total: 0, old: 0, city: false, loaded: false, byModel: {}, newestNew: '' });
  g.files.push(r);
  g.total += r.total; g.old += r.old;
  g.city = g.city || r.city; g.loaded = g.loaded || r.loaded;
  for (const [m, n] of Object.entries(r.byModel)) g.byModel[m] = (g.byModel[m] || 0) + n;
  if (r.newestNew > g.newestNew) g.newestNew = r.newestNew;
}
for (const g of features.values()) {
  g.pctOld = g.old / g.total;
  g.topModel = Object.entries(g.byModel).sort((a, b) => b[1] - a[1])[0][0];
  g.files.sort((a, b) => b.old - a.old);
  g.desc = g.files[0].desc;
}

// ---- fingerprints: what old code looks like ---------------------------------
const PATTERNS = [
  ['`var` declarations', /\bvar\s+\w/],
  ['`function (` anonymous functions', /\bfunction\s*\(/],
  ['`.forEach(` loops', /\.forEach\(/],
  ['`Math.random()` (unseeded)', /Math\.random\(\)/],
  ['`setTimeout` / `setInterval`', /\bset(Timeout|Interval)\(/],
  ['`innerHTML =`', /\.innerHTML\s*[+]?=/],
  ['`console.log`', /console\.log\(/],
  ['`new THREE.` inside a line (allocation)', /new THREE\./],
  ['`.clone()`', /\.clone\(\)/],
  ['`document.createElement`', /document\.createElement\(/],
  ['`try {`', /\btry\s*\{/],
  ['`catch (e) {}` (silent catch)', /catch\s*(\(\w*\))?\s*\{\s*\}/],
  ['`== null` / `!= null`', /[!=]=\s*null\b/],
  ['`typeof x === "undefined"`', /typeof\s+[\w.]+\s*[!=]==?\s*["']undefined["']/],
  ['`CBZ.surv` (Disaster Island state)', /CBZ\.surv\b/],
  ['`window.CBZ`', /window\.CBZ\b/],
  ['magic hex colours `0x......`', /0x[0-9a-fA-F]{6}\b/],
  ['decorative banner comments `// ====` / `// ----`', /\/\/\s*[=\-]{4,}/],
  ['`// TODO` / `FIXME` / `HACK`', /\b(TODO|FIXME|HACK|XXX)\b/],
  ['`CONFIG.` / `CFG.` flags', /\b(CONFIG|CFG)\.[A-Z_]{3,}/],
  ['`MeshStandardMaterial`', /MeshStandardMaterial/],
  ['`MeshLambertMaterial`', /MeshLambertMaterial/],
  ['`BoxGeometry`', /BoxGeometry/],
  ['`.traverse(`', /\.traverse\(/],
  ['`async` / `await`', /\b(async|await)\b/],
  ['optional chaining `?.`', /\?\.[\w[(]/],
  ['`??` nullish', /\?\?/],
  ['`const {` destructuring', /\b(const|let)\s*[{[]/],
  ['template strings', /`[^`]*\$\{/],
];
const pat = PATTERNS.map(([label, re]) => ({ label, re, old: 0, nw: 0 }));
const ident = new Map(); // CBZ.name -> {old, nw, files:Set}
let oldLines = 0, newLines = 0;
for (const [f, lines] of blamed) {
  for (const l of lines) {
    const t = l.text;
    if (!t.trim()) continue;
    const c = commits.get(l.sha);
    if (!c) continue;
    if (c.old) oldLines++; else newLines++;
    for (const p of pat) if (p.re.test(t)) c.old ? p.old++ : p.nw++;
    for (const m of t.matchAll(/\bCBZ\.([A-Za-z_$][\w$]*)/g)) {
      let e = ident.get(m[1]);
      if (!e) ident.set(m[1], e = { name: m[1], old: 0, nw: 0, files: new Set() });
      c.old ? e.old++ : e.nw++;
      e.files.add(f);
    }
  }
}
for (const p of pat) { p.oldRate = p.old / oldLines * 1000; p.newRate = p.nw / newLines * 1000; p.ratio = (p.oldRate + 0.01) / (p.newRate + 0.01); }
pat.sort((a, b) => b.ratio - a.ratio);
const oldOnlyApis = [...ident.values()].filter(e => e.old >= 8 && e.nw === 0).sort((a, b) => b.old - a.old);
const mostlyOldApis = [...ident.values()].filter(e => e.old + e.nw >= 30 && e.nw > 0 && e.old / (e.old + e.nw) >= 0.9).sort((a, b) => b.old - a.old);

// Habits alone cannot date a file: a scored-by-habit pass flagged city/dossier.js,
// the building facades and city/president_game.js as old, and
// `git blame -C -C -C` (copies searched across every commit) showed they are new
// Opus 5.5 code written in the old style. So blame by model is the test; the
// habit table only says what old code tends to look like when reading it.

// Not loaded by any page: who still names it in code.
for (const r of rows) r.namedBy = r.pages.length ? [] : named(r.file);

// ---- write ------------------------------------------------------------------
mkdirSync(OUT, { recursive: true });
const pct = (x) => `${Math.round(x * 100)}%`;
const num = (n) => n.toLocaleString('en-US');
const models = (bm) => Object.entries(bm).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m, n]) => `${m} ${num(n)}`).join(', ');
const T = rows.reduce((a, r) => (a.total += r.total, a.old += r.old, a), { total: 0, old: 0 });
const city = rows.filter(r => r.city);
const C = city.reduce((a, r) => (a.total += r.total, a.old += r.old, a), { total: 0, old: 0 });
const allModels = {};
for (const r of rows) for (const [m, n] of Object.entries(r.byModel)) allModels[m] = (allModels[m] || 0) + n;
const cityModels = {};
for (const r of city) for (const [m, n] of Object.entries(r.byModel)) cityModels[m] = (cityModels[m] || 0) + n;

const md = [];
const head = git(['rev-parse', '--short', 'HEAD']).trim();
md.push(`# Old code in the game`, '');
md.push(`Made by \`node tools/old-code.mjs\` at ${head}. A line is **old** when the commit that last changed it was by Opus 4.8, Fable 5, Opus 5, Fable 5.1 or plain Claude, or carries no model tag and is dated before ${short(CUTOFF)} (the first Opus 5.5 commit). Blank lines are not counted. Mechanical sweeps skipped: ${MECHANICAL.join(', ')}.`, '');
md.push(`## Totals`, '');
md.push(`| | lines | old | old share |`, `|---|---:|---:|---:|`);
md.push(`| Whole game (src + css, no vendor) | ${num(T.total)} | ${num(T.old)} | ${pct(T.old / T.total)} |`);
md.push(`| Gang City (what gang-city.html loads) | ${num(C.total)} | ${num(C.old)} | ${pct(C.old / C.total)} |`, '');
md.push(`Who last wrote the lines Gang City runs:`, '');
md.push(`| model | lines | share |`, `|---|---:|---:|`);
for (const [m, n] of Object.entries(cityModels).sort((a, b) => b[1] - a[1])) md.push(`| ${m} | ${num(n)} | ${pct(n / C.total)} |`);
md.push('');
const fullyOld = city.filter(r => r.pctOld >= 0.95);
const mostlyOld = city.filter(r => r.pctOld >= 0.6 && r.pctOld < 0.95);
md.push(`Gang City files: ${num(city.length)}. Untouched since the old models (95%+ old): **${fullyOld.length}** files, ${num(fullyOld.reduce((a, r) => a + r.total, 0))} lines. Mostly old (60-95%): **${mostlyOld.length}** files, ${num(mostlyOld.reduce((a, r) => a + r.total, 0))} lines.`, '');

const featRows = (list) => {
  md.push(`| feature | what it is | files | lines | old | old share | mostly by | last new-model edit |`, `|---|---|---:|---:|---:|---:|---|---|`);
  for (const g of list) md.push(`| ${g.feature} | ${g.desc.slice(0, 110)} | ${g.files.length} | ${num(g.total)} | ${num(g.old)} | ${pct(g.pctOld)} | ${g.topModel} | ${g.newestNew || 'never'} |`);
  md.push('');
};
const cityFeats = [...features.values()].filter(g => g.city);
md.push(`## Gang City features that are still old code`, '');
md.push(`Features (files grouped by folder or name prefix) Gang City loads, at least half old, biggest old line count first.`, '');
featRows(cityFeats.filter(g => g.pctOld >= 0.5).sort((a, b) => b.old - a.old));
md.push(`## Gang City features mostly rewritten by the new models`, '');
featRows(cityFeats.filter(g => g.pctOld < 0.5).sort((a, b) => b.total - a.total));
md.push(`## Old features outside Gang City`, '');
md.push(`Other modes and side pages. "used by" is the pages that load it.`, '');
md.push(`| feature | what it is | files | lines | old share | mostly by | used by |`, `|---|---|---:|---:|---:|---|---|`);
const usedBy = (g) => {
  const p = new Set(g.files.flatMap(r => r.pages));
  return p.size ? [...p].slice(0, 3).join(', ') + (p.size > 3 ? ` +${p.size - 3}` : '') : 'no page';
};
for (const g of [...features.values()].filter(g => !g.city && g.pctOld >= 0.5).sort((a, b) => b.old - a.old))
  md.push(`| ${g.feature} | ${g.desc.slice(0, 110)} | ${g.files.length} | ${num(g.total)} | ${pct(g.pctOld)} | ${g.topModel} | ${usedBy(g)} |`);
md.push('');
const noPage = rows.filter(r => !r.pages.length).sort((a, b) => b.total - a.total);
md.push(`## Files no page loads`, '');
md.push(`${noPage.length} files, ${num(noPage.reduce((a, r) => a + r.total, 0))} lines. "named by" is code (not comments) that still mentions the file: a worker, a lazy load (NPC War units load on demand through units/manifest.js and lab/deps.json, Gang City's wars included) or a tool. **nothing** means no code mentions it at all.`, '');
md.push(`| file | what it is | lines | old share | mostly by | named by |`, `|---|---|---:|---:|---|---|`);
for (const r of noPage) md.push(`| ${r.file} | ${r.desc.slice(0, 90)} | ${num(r.total)} | ${pct(r.pctOld)} | ${r.topModel} | ${r.namedBy.length ? r.namedBy.slice(0, 2).join(', ') + (r.namedBy.length > 2 ? ` +${r.namedBy.length - 2}` : '') : '**nothing**'} |`);
md.push('');

md.push(`## Every Gang City file, oldest first`, '');
md.push(`Sorted by old line count. "first written" is the model behind the oldest line still in the file.`, '');
md.push(`| file | what it is | lines | old | old share | first written | mostly by | last new-model edit |`, `|---|---|---:|---:|---:|---|---|---|`);
for (const r of city.filter(r => r.old > 0).sort((a, b) => b.old - a.old))
  md.push(`| ${r.file} | ${r.desc.slice(0, 90)} | ${num(r.total)} | ${num(r.old)} | ${pct(r.pctOld)} | ${r.birthModel} | ${r.topModel} | ${r.newestNew || 'never'} |`);
md.push('');

md.push(`## What old code looks like (habits)`, '');
md.push(`Each habit's rate per 1,000 lines in old lines vs new lines across the whole game. Above 1x means old code does it more. Useful when reading, not as a test: new files written in the old style (city/dossier.js, the building facades) score as old here, and \`git blame -C -C -C\` shows they are new.`, '');
md.push(`| habit | old per 1k | new per 1k | old vs new |`, `|---|---:|---:|---:|`);
for (const p of pat) md.push(`| ${p.label} | ${p.oldRate.toFixed(1)} | ${p.newRate.toFixed(1)} | ${p.ratio.toFixed(1)}x |`);
md.push('');
md.push(`### CBZ names only old code uses`, '');
md.push(`Shared names (\`CBZ.x\`) that appear 8+ times in old lines and never in a new line: systems no new model has touched.`, '');
md.push(`| name | old uses | files |`, `|---|---:|---|`);
for (const e of oldOnlyApis.slice(0, 120)) md.push(`| CBZ.${e.name} | ${e.old} | ${[...e.files].slice(0, 4).map(f => f.replace(/^src\//, '')).join(', ')}${e.files.size > 4 ? ` +${e.files.size - 4}` : ''} |`);
md.push('');
md.push(`### CBZ names that are 90%+ old`, '');
md.push(`| name | old uses | new uses | files |`, `|---|---:|---:|---:|`);
for (const e of mostlyOldApis.slice(0, 80)) md.push(`| CBZ.${e.name} | ${e.old} | ${e.nw} | ${e.files.size} |`);
md.push('');

md.push(`## Whole game by model`, '');
md.push(`| model | lines | share |`, `|---|---:|---:|`);
for (const [m, n] of Object.entries(allModels).sort((a, b) => b[1] - a[1])) md.push(`| ${m} | ${num(n)} | ${pct(n / T.total)} |`);
md.push('');
md.push(`## Look at one file line by line`, '', '```', 'node tools/old-code.mjs --file src/race/race_track.js', '```', '');
md.push(`Prints each line with OLD/new, the model and the date. \`docs/old-code/files.csv\` has every file with all columns for sorting.`, '');
writeFileSync(path.join(OUT, 'README.md'), md.join('\n'));

const csvq = (s) => `"${String(s).replace(/"/g, '""')}"`;
const csv = ['file,feature,gang_city,pages,named_by,lines,old_lines,old_share,code_lines,old_code_lines,first_written_by,mostly_by,oldest_line,newest_line,last_new_model_edit,models,what_it_is'];
for (const r of rows.sort((a, b) => b.old - a.old))
  csv.push([r.file, r.feature, r.city ? 1 : 0, r.pages.join(' '), r.namedBy.join(' '), r.total, r.old, r.pctOld.toFixed(3), r.code, r.oldCode, r.birthModel, r.topModel, r.oldest, r.newest, r.newestNew, models(r.byModel), r.desc].map(csvq).join(','));
writeFileSync(path.join(OUT, 'files.csv'), csv.join('\n') + '\n');
process.stderr.write(`wrote ${path.relative(ROOT, OUT)}/README.md and files.csv\n`);

#!/usr/bin/env node
/* tools/gl-state-check.mjs — NOBODY CHANGES GL STATE BEHIND THREE'S BACK.

   three (r187) caches pixelStorei: it skips a call that would repeat the value
   it last set. A raw gl.pixelStorei leaves that cache wrong, and the next
   canvas texture goes up with the wrong flip: the in-game phone was upside
   down after a new person had been packed (2026-12-22, phones only).
   Use renderer.state.pixelStorei. exit 0 = ok                             */
import { execSync } from "node:child_process";
const hits = execSync("git grep -nE '(^|[^.A-Za-z_])(gl|ctx|context|_gl)\\.pixelStorei\\(' -- 'src/*.js' ':!src/vendor' || true").toString().split("\n").filter((l) => l && !/^\S+:\s*(\/\/|\*)/.test(l) && !/\bown context\b/.test(l));
for (const h of hits) console.log("RAW  " + h.slice(0, 160));
console.log(hits.length ? `FAIL ${hits.length} raw pixelStorei calls` : "ok   every pixelStorei goes through renderer.state");
process.exit(hits.length ? 1 : 0);

Build what I ask for. You may also do extra work you decide is worth doing;
do both. When it is all done, merge it into the newest main and publish the live
site from main. Never ask me whether to: finished work goes live. Never
force-push. (Build: `node tools/build-web-release.mjs --source <clean worktree of
origin/main> --out <empty dir> --portal`, committed on top of `gh-pages`;
`release-manifest.json` says which commit is live.)

## this codebase is not a bible

This overrides any default instinct to match surrounding code style, follow existing
patterns, or treat the current implementation as intentional.

This repo is one person's project, written almost entirely by AI across many sessions.
It is not a company codebase. There is no team, no style guide, and no house rules.
A lot of what's in here is an accident that got copied forward.

Read the existing code for exactly one reason: to know what already exists, so you don't
build a second version of something that's already here, or stand up a new system that
runs in parallel with an old one nobody turned off. Duplication and drift are the real
dangers. Search before you build.

Do NOT read it to learn "how we do things here." There is no we. If the existing approach
is bad, replace it. If a file is a mess, rewrite it. If a pattern is dumb, don't match it —
matching it just spreads the damage. "The rest of the file does it this way" is not an
argument. Consistency with bad code is not a virtue.

Bias toward changing things. Deleting code is a real fix. Rewriting a subsystem is allowed
without asking first. Don't preserve something just because it's already there, and don't
ask permission to fix something you can plainly see is wrong — do it, then tell me what you
changed and why.

If you think the way I built something is wrong, say so directly and fix it. Don't work
around it to stay consistent with it.


<!-- harness:pointer -->
Harness contract: **/Users/elifoltyn/harness/AGENTS.md** — read it first. It lists the
tools available on this machine and the finish-line rule: a task that changes
anything ends with an artifact on disk, not a prose summary.

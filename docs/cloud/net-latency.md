# Multiplayer latency

Branch `cloud/net-latency`. First batch (two desktops, Gang City) is live; this is the second, on `d4f8d9f`.

## Changed
- `src/net/rooms.js:1559` The host's quick channels live in a worker. Guests' positions, shots and hits go straight on to the others; the page's long frame is not waited for. No browser support: as before. From six players: as before.
- `rooms.js:1949` The sure channel goes at an even pace, long words in pieces. Bursts (the nations' sync, 24 KB) had kept the host's steps off the line for half a second.
- `rooms.js:741` Damage gets a further copy after 85 ms.
- `src/net/net.js:445` On foot up to 130 ms of travel is made up for (was 80), cars 160 (was 120).
- `tools/net/lag.mjs --pair guest,guest2`; `bench.mjs` rig `slow`, `--who driver`, `--nohand`.

## Numbers (p50/p90/p99, ms)
Real Chromium, rooms.js without the game, 50+0-20 ms each leg, 2 % loss, guest to guest, before > after:
- host stuck 100 of 110 ms: 164/205/220 > 112/125/133
- 24 KB bursts: 117/225/387 > 113/126/138
- hits: p99 331 > 221 (600 each)
- line dead 6 s and 14 s in a burst: all 336 words came once, in order

Frontier, three phone pages, after, 13-15 s each:

| | told | off, cm |
|---|---|---|
| host by guest, foot | 66/129/159 (p99 400 before pacing) | 4/17/41 |
| guest by host, foot | 70/87/143 | 4/20/42 |
| guest by guest, host stuck 100 of 160 ms, foot | 119/135/149 | 5/25/44 |
| the same, cars | 118/133/145 | 7/35/133 |

`bench.mjs` (counted clock), three phones, mean error: 21.9 > 13.6 cm; host slow 26.3 > 13.5; 75 ms line 41.5 > 25.5. Two phones: unchanged.

## The guest's car, 30 ms late
Not the net: it is the host's own work on the picture. By the beat the picture is drawn for, the car is 0 ms late and 4/7/15 cm off. The host sees himself by the same beat, so I did not draw the car further ahead. `lag.mjs` shows both.

## Worse
Three phones, the mover himself stuttering: mean error 27.6 > 20.4 cm, but unevenness 0.58 > 0.66, steps back 2.8 > 3.7 %.

## Unproven
- Safari and iPhone: whether they give a channel to a worker. If refused, the old way runs; if taken and faulty, nothing here would show it.
- Real phones: these were phone pages in desktop Chromium, undrawn.
- Frontier before/after as a pair: only "after", one run each.
- Two players in different buildings: not tried; no rule here looks at distance.
- Four to eight players, Gang City again, release build, repo suites (not run, as asked).

## Left
A stuttering player's own steps are told once a picture. People and their health still wait for the host's frame.

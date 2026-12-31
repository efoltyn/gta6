# Multiplayer latency

Second batch, on `d4f8d9f`.

## Changed
- `src/net/rooms.js:1559` The host's quick channels live in a worker. Guests' positions, shots and hits go straight on to the others, whatever frame the page is in. Without browser support, or from six players: as before.
- `rooms.js:1949` The sure channel goes at an even pace, long words in pieces. Bursts (nations, 24 KB) had held up the host's steps for half a second.
- `rooms.js:741` Damage gets a further copy after 85 ms.
- `src/net/net.js:445` On foot up to 130 ms of travel is made up for (was 80), cars 160 (was 120).

## Numbers (p50/p90/p99, ms)
Chromium, rooms.js alone, 50+0-20 ms a leg, 2 % loss, guest to guest, before > after:
- host stuck 100 of 110 ms: 164/205/220 > 112/125/133
- 24 KB bursts: 117/225/387 > 113/126/138
- hits: p99 331 > 221 (600 each)
- line dead 6 or 14 s: all 336 words came once, in order

Frontier, three phone pages, after, 13-15 s each:

| | told | off, cm |
|---|---|---|
| host by guest, foot | 66/129/159 (p99 400 before pacing) | 4/17/41 |
| guest by host, foot | 70/87/143 | 4/20/42 |
| guest by guest, host stuck 100 of 160 ms, foot | 119/135/149 | 5/25/44 |
| same, cars | 118/133/145 | 7/35/133 |

`bench.mjs` (counted clock), three phones, mean error: 21.9 > 13.6 cm; host slow 26.3 > 13.5; 75 ms line 41.5 > 25.5. Two phones: unchanged.

## The guest's car, 30 ms late
Not the net but the host's own work on the picture. By the picture's beat the car is 0 ms late and 4/7/15 cm off. He sees himself by the same beat, so it is not drawn further ahead.

## Worse
Three phones, the mover stuttering: mean error 27.6 > 20.4 cm, but unevenness 0.58 > 0.66, steps back 2.8 > 3.7 %.

## Unproven
- Safari, iPhone: whether a worker takes the channel. If refused, the old way runs; if taken and faulty, I would not have seen it.
- Real phones: these were phone pages in Chromium, undrawn.
- Frontier: "after" only, one run each.
- Two players in different buildings: not tried; nothing here looks at distance.
- Four to eight players, Gang City, release build, repo suites.

## Left
A stuttering player's own steps are told once a picture. People still wait for the host's frame.

# Phone prompts: "Turn your phone sideways" and "Swipe up"

![every card, and every game played upright](sheet.jpg)

Two full-screen cards for phones, in `src/core/phoneprompts.js` and `css/phone_prompts.css`. Each page loads them with one `<script>` tag, placed right after `core/nozoom.js`.

## Turn your phone sideways: only on games that break upright
Every game was played upright on an emulated iPhone. The middle row of the sheet shows each one.

| Card | Why |
|---|---|
| **Shark Sim** | The shark is long and sideways; upright, its head is off the screen. |
| **Bomb Survivor** | The flight controls stack over the view. |
| **Bullring** | A race through a letterbox: you can't see the corner ahead. |
| **Dead Water** | The dive HUD panels run into each other. |
| **NPC War** | The battle shrinks to a strip of dots under the buttons. |

**No card:**
- **Gang Life, Cell Block Z, Disaster, Gun Game and The Isles** share a touch layout built for an upright phone.
- **Warlord and President** have their own portrait layouts.

**How a game opts in:**
- A hub mode: `SIDEWAYS` in `phoneprompts.js`.
- A `games/*.html` page: `data-sideways` on its script tag.

**When the card shows on one of those games:**
- It shows while the game runs, on a phone held upright, and the game pauses underneath.
- The hub title is exempt, because it has a portrait layout. Shark Sim has no title tap: it launches straight into play, so its card arrives with the first frame.

**Rotation-lock help:**
- iOS: tap the **lock** in Control Center.
- Android: turn on **Auto-rotate**. Android also gets **PLAY FULL SCREEN**, which locks landscape.

## Swipe up (iPhone Safari, phone sideways, bars showing)
- **Why:** Safari's bars take about 28% of a sideways phone; that's measured from the SKRAP reference screenshot.
- **How the swipe works:** while the card is up, the page can scroll. The swipe collapses the bars, then the card removes itself and locks the page again.
- **For good:** Share, then **Add to Home Screen**. The pages carry the `apple-mobile-web-app` tags and a per-game icon, so the home-screen launch opens with no browser bar.
- **NOT NOW** is remembered on that phone permanently, so a player who doesn't care is asked once.
- **Never shows:**
  - upright;
  - mid-game (it asks once on arrival);
  - on desktop or tablet;
  - in the App Store apps;
  - in a home-screen launch.

## Verified
`node tools/phone-prompts-check.mjs --hub` runs 35 checks, and all pass. They cover:
- the cards on the games that need them, and their absence on Warlord, President and Gang Life upright, with Gang Life still playing;
- Shark Sim's card and the pause under it;
- the swipe card's scroll and release;
- NOT NOW;
- Android;
- iPad and desktop.

The App Store bundle (`tools/build-ios.mjs`) and the minified web release were built and checked.

Real iOS Safari was not available here; the bar collapse is tested by resizing the viewport the way Safari does.

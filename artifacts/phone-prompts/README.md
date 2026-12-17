# Phone prompts: "Turn your phone sideways" and "Swipe up"

![every card](sheet.jpg)

Two full-screen cards for phones, in `src/core/phoneprompts.js` and `css/phone_prompts.css`. Each page loads them with one `<script>` tag, placed right after `core/nozoom.js`. They are on `index.html`, on `disaster.html` (generated from `index.html`), and on the six standalone games in `games/`.

## Turn your phone sideways
- **When it shows:** on a phone held upright while a game is running.
  - The hub title is exempt, because it already has a real portrait layout. The card appears when you press PLAY.
  - The standalone games in `games/` show it any time the phone is upright.
- **The game pauses underneath it** (`CBZ.pauseGame`). When the phone turns, the pause card is waiting.
- **What it shows:**
  - the game's own wordmark (the hub's `.logo` for the selected mode);
  - a phone outline in the game's accent colour, holding the game's key art on its side;
  - the phone turns itself so the art comes upright.
- **Rotation-lock help:**
  - iOS: swipe down from the top right corner and tap the **lock**.
  - Android: turn on **Auto-rotate**. Android also gets **PLAY FULL SCREEN**, which goes full screen and locks landscape, so a locked phone just plays.

## Swipe up (iPhone browser, landscape, not installed)
- **When it shows:** Safari's bars are up, i.e. the window is more than 40 px shorter than the screen's short side.
- **How the swipe works:**
  - The page is normally locked against scrolling.
  - While the card is up it becomes scrollable (`html.pp-scroll`), so the swipe collapses Safari's bars.
  - The card notices `innerHeight` growing, takes itself down, and locks the page again.
- **For good:** Share, then **Add to Home Screen**. Every page carries the `apple-mobile-web-app` tags, so the home-screen icon opens with no browser chrome.
- **Home-screen icon:** each game gets its own, from `assets/app/`. On the hub it follows the selected mode.
- **NOT NOW** dismisses the card for the browser session.
- **Never interrupts play:** it asks once on arrival. If the bars come back mid-game, it waits for the pause card or the title.
- **Never shows** on a desktop, on a tablet, in the App Store shells (Capacitor), or in a home-screen launch.

## Colour
The per-game accent moved from `#title` onto `body` in `css/title_hub.css`. That makes it one palette for the whole page: orange for the prison, gold for Gang Life, red for Disaster, blue for Shark Sim, green for Gun Game. Pages outside the hub use Gang Life gold.

## Verified
`node tools/phone-prompts-check.mjs --hub` runs 31 checks on emulated iPhone, Android, iPad and desktop. All 31 pass. The `--hub` run boots Gang Life, plays, turns the phone upright, and confirms the pause. The run checks:
- the cards themselves;
- that the swipe card scrolls the page and then gives the gestures back;
- NOT NOW persistence;
- the per-game icons, wordmarks and accents.

Three builds were also tested:
- **App Store bundle** (`tools/build-ios.mjs`): it now ships the stylesheet. Before this change it only copied CSS that a `<link>` names.
- **Minified web release** (`tools/build-web-release.mjs`): Shark Sim's card shows in its blue.
- **`disaster.html`**: regenerated, and `--check` passes.

Real iOS Safari was not available here. The bar collapse is tested by resizing the viewport the way Safari does.

/* THE CHART. slug = page name; mode = index.html mode lock; page = a standalone
   page copied as-is. hook = the one line under the title. heavy = a warning on
   the card, because Gang City builds a 25 km world before it draws a frame.
   id = the game's name in the counters (src/core/playcounts.js); art: its
   picture is the menu's, assets/keyart/<id>.jpg, else assets/portal/<slug>.jpg. */
export const GAMES=[
  {slug:'the-isles', id:'archipelago', art:true,        mode:'archipelago', name:'The Isles',        hook:'Sail between five islands and explore their ports.', desc:'Five islands kilometres apart on one sea: real shops, banks with vaults, police, hotels, night, and people who react to what they see. Fly or sail between them.'},
  {slug:'shark-sim', id:'sharksim', art:true,        mode:'sharksim', name:'Shark Sim',          hook:'Eat. Grow. Become the megalodon.', desc:'Become the shark. Hunt, grow, evolve into a megalodon, and survive the orca pod. Play free in your browser.'},
  {slug:'disaster-survival', id:'survival', art:true,mode:'survival', name:'Disaster Survival',  hook:'100 on an island. One disaster. Last one alive.', desc:'A hundred survivors on a procedurally generated island. A tsunami, a volcano, a quake, a wildfire or a nuke. Be the last one standing.'},
  {slug:'prison-escape', id:'escape', art:true,    mode:'escape',   name:'Prison Escape',      hook:'Get the key, slip past the guards and escape Cell Block Z.', desc:'Inmate or cop in a working prison: cells, yard, corridors, contraband, guards with tasers. Escape, or keep them in.'},
  {slug:'gang-city', id:'city', art:true,        mode:'city',     name:'Gang City',          hook:'Work the streets, get behind the wheel and take over turf.', desc:'An open city with gangs, cops, cars, planes and boats. Pick a story and take over.', heavy:true},
  {slug:'frontier', id:'frontier', mode:'city', cbz:{FRONTIER:true}, name:'Frontier', hook:'Buy land. Build the skyline. Drive across a country.', desc:'From alpine passes to desert towns and offshore estates. Live, trade, steal or build your own tower in an open world.', heavy:true},
  {slug:'stick-city', id:'stickcity',       mode:'city', cbz:{STICK_LOOK:true}, name:'Stick City', hook:'Everyone is a stickman. The hat is who you are.', desc:'Gang City as black stick figures: the gangs wear their colours, the cops wear the cap, the general wears the braid. Knock a hat off and wear it.', heavy:true},
  {slug:'gun-game', id:'gungame', art:true,        mode:'gungame',  name:'Gun Game',           hook:'Every kill climbs the ladder. The last rung is fists.', desc:'Weapon-ladder deathmatch on picked maps. Every kill climbs the ladder; the final rung is bare fists.'},
  {slug:'npc-war', id:'npcwar', art:true,          page:'games/battle.html',        name:'NPC War',        hook:'Build two armies, watch them clash or take control of a fighter.', desc:'Two armies of any size fight with the city\'s own combat brain while you fly the camera and run the clock.'},
  {slug:'bomb-survivor', id:'bombsurvivor', art:true,    page:'games/bomb-survivor.html', name:'Bomb Survivor',  hook:'Bomb the harbor tonight. Live in it tomorrow.', desc:'One heavy bomber and her crew over a defended city, then the next night in the streets you hit: man the flak, dig neighbors out, see the dawn.'},
  {slug:'desert-warlord', id:'warlord', art:true,   page:'games/warlord.html',       name:'Desert Warlord', hook:'Recruit a desert army. Every fighter you lose stays behind.', desc:'The men of NPC War, but they are yours: paid for or frightened into joining, and the ones who die stay dead.'},
  {slug:'president', id:'president', art:true,        page:'games/president.html',     name:'President',      hook:'One office. The whole world. Stay in power.', desc:'Run a country from one desk: the budget, the bond market, tariffs, wars and elections are one connected world, and every order goes through a person who can refuse it.'},
  {slug:'bullring', id:'race', art:true,         page:'games/race.html',          name:'Bullring',       hook:'Ten stock cars. A half-mile bowl. Under the lights.', desc:'A night stock car race on a banked concrete short track: ten cars, drafting, contact, and a crowd on every side.'},
  {slug:'dead-water', id:'deadwater', art:true, file:'ocean', page:'games/ocean.html', name:'Dead Water', hook:'Dive the wrecks. Haul up what you find. Something is listening.', desc:'A salvage boat, a partner on deck and wrecks full of things worth raising. Watch your air, keep quiet, and bring it home to sell.'},
];

// The catalog and links come from the release builder. Spotlight and library
// share each game's photograph so switching between them costs no extra bytes.
const genres = {
  'the-isles': 'Open world', 'shark-sim': 'Survival', 'disaster-survival': 'Survival',
  'prison-escape': 'Action', 'gang-city': 'Open world', 'frontier': 'Open world', 'stick-city': 'Open world',
  'gun-game': 'Action', 'npc-war': 'Strategy', 'bomb-survivor': 'Action',
  'desert-warlord': 'Strategy', president: 'Strategy', bullring: 'Racing', 'dead-water': 'Survival',
};
const features = [
  ['disaster-survival', 'Disaster', 'Survival', 'When the sea rises, the high ground gets crowded. Find shelter and outlast the island.'],
  ['prison-escape', 'Prison', 'Escape', 'Find the keys. Get into the armory. Choose your way out of Cell Block Z.'],
  ['npc-war', 'NPC', 'War', 'Choose two armies, follow the battle and take control of a soldier on the field.'],
];
const href = g => g.page || g.slug + '.html';
// the picture of a card and of the spotlight
export const pictureOf = g => g.art ? 'assets/keyart/' + (g.file || g.id) + '.jpg' : 'assets/portal/' + g.slug + '.jpg';
const cardPicture = (g, src) => g.art && src === pictureOf(g)
  ? `src="${src.replace('keyart/', 'keyart/thumb/')}" srcset="${src.replace('keyart/', 'keyart/thumb/')} 512w, ${src} 1600w" sizes="(max-width:680px) 92vw, (max-width:950px) 30vw, 340px"` : `src="${src}"`;

export function renderPortal(games, images) {
  const slides = features.map(([slug, first, last, copy], i) => {
    const g = games.find(game => game.slug === slug);
    return `<article class="slide"${i ? ' hidden' : ''}>
      <img class="scene" src="${images[slug]}" alt="" ${i ? '' : 'fetchpriority="high"'}>
      <div class="shade"></div><div class="feature-copy">
        <p class="eyebrow">Spotlight <span>/</span> ${genres[slug]}</p>
        <h2>${first} <strong>${last}</strong></h2><p class="intro">${copy}</p><p class="counts" data-count="${g.id}" hidden></p>
        <a class="play" aria-label="Play ${g.name}" href="${href(g)}"><i></i> Play game</a>
      </div></article>`;
  }).join('');
  const cards = games.map(g => `<a class="card" data-genre="${genres[g.slug]}" href="${href(g)}">
    <div class="frame"><img loading="lazy" width="960" height="540" ${cardPicture(g, images[g.slug])} alt=""></div>
    <div class="info"><span class="genre">${genres[g.slug]}${g.heavy ? ' · Desktop · 30 s load' : ''}</span>
    <h3>${g.name} <span aria-hidden="true">↗</span></h3><p>${g.hook}</p><p class="counts" data-count="${g.id}" hidden></p></div></a>`).join('');
  const options = ['All', ...new Set(Object.values(genres))].map((name,i) =>
    `<button type="button" aria-pressed="${!i}" data-filter="${name}">${name}</button>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#111415"><title>Play Arcade — Browser games</title>
<meta name="description" content="Play Disaster Survival, Prison Escape, NPC War and ${games.length - 3} more free browser games.">
<link rel="stylesheet" href="css/fonts.css"><link rel="stylesheet" href="css/portal.css">
</head><body><header><div class="bar"><a class="brand" href="./" aria-label="Play Arcade home"><i></i>PLAY<span>ARCADE</span></a>
<nav aria-label="Main navigation"><a href="#spotlight">Spotlight</a><a href="#library">Game library</a></nav></div></header>
<main><section id="spotlight" aria-label="Featured games"><h1 class="sr">Play Arcade</h1>${slides}
<div class="controls" hidden><button aria-label="Previous featured game">←</button><output aria-live="polite">01 / 03</output><button aria-label="Next featured game">→</button></div></section>
<section id="library"><div class="library-head"><h2>Game library</h2><p id="playingNow" class="live" hidden></p><div class="filters" role="group" aria-label="Filter games by genre" hidden>${options}</div></div><div class="grid">${cards}</div></section></main>
<footer><span>Play Arcade</span><a href="#spotlight">Back to top ↑</a></footer>
<script>
const slides = Array.from(document.querySelectorAll('.slide'));
let active = 0;
const controls = document.querySelector('.controls');
controls.hidden = false;
controls.querySelectorAll('button').forEach((button, i) => button.onclick = () => {
  slides[active].hidden = true;
  active = (active + (i ? 1 : -1) + slides.length) % slides.length;
  slides[active].hidden = false;
  controls.querySelector('output').textContent = '0' + (active + 1) + ' / 03';
});
const filters = document.querySelector('.filters');
filters.hidden = false;
filters.addEventListener('click', event => {
  const current = event.target.closest('[data-filter]');
  if (!current) return;
  filters.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === current));
  document.querySelectorAll('.card').forEach(card => card.hidden = current.dataset.filter !== 'All' && card.dataset.genre !== current.dataset.filter);
});
/* HOW MANY: src/core/playcounts.js asks for the numbers of whatever this page
   calls its menu, the first in the order first. What is not known is not shown. */
(function () {
  const lines = Array.from(document.querySelectorAll('[data-count]')), total = document.getElementById('playingNow');
  const near = n => { const r = n.getBoundingClientRect(); return r.width ? Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) : 1e9; };
  const say = (n, one, more) => window.CBZ.playCounts.short(n) + ' ' + (n === 1 ? one : more);
  window.CBZ = { menu: {
    open: () => true, game: () => null,
    order: () => [...new Set(lines.map(n => [near(n), n.dataset.count]).sort((a, b) => a[0] - b[0]).map(e => e[1]))],
    paint: () => {
      const C = window.CBZ.playCounts; if (!C) return;
      let all = 0; const seen = {};
      lines.forEach(n => {
        const id = n.dataset.count, c = C.read(id), key = [c.now, c.plays, c.views].join();
        if (!seen[id]) { seen[id] = 1; all += c.now || 0; }
        if (n._is === key) return; n._is = key;
        n.hidden = !c.now && !c.plays && !c.views;
        n.innerHTML = (c.now ? '<b class="live">' + say(c.now, 'playing', 'playing') + '</b>' : '') + (c.plays ? '<b>' + say(c.plays, 'play', 'plays') + '</b>' : '') + (c.views ? '<b>' + say(c.views, 'view', 'views') + '</b>' : '');
      });
      total.hidden = !all; if (all) total.textContent = say(all, 'person playing now', 'people playing now');
    } } };
})();
</script><script src="src/core/playcounts.js" defer></script></body></html>`;
}

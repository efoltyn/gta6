/* ============================================================
   systems/title_hub.js — the front door's flow: in fast, out clean,
   and it remembers where you were.

   1. REMEMBERS. The game you last PLAYED (not merely clicked) is written
      to localStorage under "cbz.hub.last". src/config.js reads it at boot,
      so the menu reopens on that game and it is one tap from PLAY. The
      three games that live on their own pages (NPC War, Desert Warlord,
      Bomb Survivor) are recorded when their tile is pressed, and their
      tile wears the LAST PLAYED tag when you come back.
   2. WAY OUT. #pauseMenuBtn (pause card) and #escEndMenu (the prison's
      end screen) return to the menu. Before this the only road from a
      running game to any other game was reloading the page. PLAY from the
      menu is a normal start (startRunPresented resets the run), exactly
      what the disaster result cards' Main Menu has always done.
   3. ENTER PLAYS on the menu when nothing is focused.
   4. HERO SWAP. Picking a tile fades the new game's key art in instead of
      cutting to it (css/title_hub.css .hub-swap).
   5. PAUSE BUTTON. The one touch pause (#hudPauseBtn), top-left, in every
      game on this page. See the block at the bottom.

   Every hook is by id; nothing here moves DOM that other code addresses.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const g = CBZ.game;
  const KEY = "cbz.hub.last";

  function save(id) { try { if (id) localStorage.setItem(KEY, id); } catch (e) {} }
  function load() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }

  const title = document.getElementById("title");
  const rail = document.getElementById("modeSelect");

  function markLast() {
    if (!rail) return;
    const last = load();
    rail.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("is-last", !!last && b.dataset.mode === last));
  }
  CBZ.titleHubLast = load;

  // PLAY — capture phase, so the record is written before startRun takes the
  // thread for a 30 s city build. state.js binds both click and pointerup.
  const play = document.getElementById("playBtn");
  if (play) {
    const rec = () => { if (g.state === "title") save(g.mode); };
    play.addEventListener("click", rec, true);
    play.addEventListener("pointerup", rec, true);
  }

  if (rail) {
    rail.addEventListener("click", (e) => {
      const b = e.target.closest ? e.target.closest(".mode-btn") : null;
      if (!b) return;
      // a launcher navigates away in state.js's own click handler; record first
      if (b.dataset.href) { save(b.dataset.mode); return; }
      // The tile that is ALREADY selected does nothing. Without this, tapping
      // the lit Gang Life tile ran setMode("city") again, and an unbuilt city
      // answers that with a 30 s world build behind the boot meter.
      if (b.dataset.mode === g.mode) { e.stopPropagation(); return; }
      if (!title) return;
      title.classList.remove("hub-swap");
      void title.offsetWidth;            // restart the fade
      title.classList.add("hub-swap");
    }, true);
  }
  markLast();

  // ENTER PLAYS. On the menu with nothing focused (a focused button already
  // activates itself on Enter), Enter is PLAY: remembered game, one key.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.repeat || g.state !== "title") return;
    if (!title || title.classList.contains("hidden")) return;
    const a = document.activeElement;
    if (a && a !== document.body && /^(BUTTON|INPUT|TEXTAREA|SELECT|SUMMARY|A)$/.test(a.tagName)) return;
    if (play) { e.preventDefault(); play.click(); }
  });

  function toMenu(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!CBZ.setState) return;
    if (CBZ.settingsOpen) return;
    CBZ.setState("title");
    markLast();
  }
  ["pauseMenuBtn", "escEndMenu"].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.addEventListener("click", toMenu);
  });
  // the disaster result cards already had Main Menu; keep the tag fresh there too
  ["survMenuBtn", "loseMenuBtn"].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.addEventListener("click", markLast);
  });

  /* 5. THE PAUSE BUTTON. ONE button for every game on this page (Gang Life,
     prison, Survival, Gun Game, Shark Sim, and every city sub-mode), in ONE
     place: the TOP-LEFT corner, 12 px in, clear of the notch. It opens the
     ONE pause card above (#pause: Resume, Settings, Main Menu, plus whatever
     a mode slots in, like Shark Sim's Restart).

     Before this only Shark Sim had a touch pause (its own #sharkPauseBtn),
     the prison hid one inside the Plan panel, and Gang Life, Survival and
     Gun Game had none: on a phone they could not be stopped at all. Every
     mode's top-left HUD now starts BELOW or BESIDE this button (the jail
     minimap at top:64, the city radar moved to top:64 in css/mobile.css,
     the prison Plan chip and Gun Game's health plate step right of it).

     Touch only: a keyboard pauses with Esc, and on desktop the cursor is
     locked while playing, so a button there could never be clicked. The
     pause itself is setState("paused"), the same one Esc and the gamepad's
     START use, so each mode's freeze (core/loop.js's playing gate, audio,
     Shark Sim's clock) happens exactly as it always did. No pointer lock is
     touched here: on touch there is none, so nothing joins camera.js's
     exemption list. */
  function pauseGame() {
    if (g.state !== "playing" || !CBZ.setState) return false;
    if (CBZ.settingsOpen) return false;
    // a death / arrest cinematic owns the screen; camera.js's pointer-lock
    // pause skips these for the same reason
    if (g.busted || (CBZ.cityCam && CBZ.cityCam.death)) return false;
    if (g.mode === "city" && CBZ.player && CBZ.player.dead) return false;
    // Shark Sim's death replay owns the screen; the disaster game's ghost
    // camera (systems/spectator.js) can be watched for as long as you like,
    // so it has to be pausable: that card is the way to the main menu
    if (CBZ.surv && CBZ.surv.spectating && g.mode !== "survival") return false;
    CBZ.setState("paused");
    return true;
  }
  CBZ.pauseGame = pauseGame;

  function buildPauseBtn() {
    if (document.getElementById("hudPauseBtn")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.id = "hudPauseBtn";
    b.setAttribute("aria-label", "Pause");
    b.innerHTML = "<i></i><i></i>";
    const go = function (e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      pauseGame();
    };
    // touchstart, not click: touch.js owns window-level touches for the stick
    // and a click would arrive ~300 ms late (or never, after preventDefault)
    b.addEventListener("touchstart", go, { passive: false });
    b.addEventListener("click", go);
    document.body.appendChild(b);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildPauseBtn);
  else buildPauseBtn();
})();

// The editor exists only while the player asks for it. Use the city's portrait
// queue, with one outstanding request and no render loop of our own.
(function (C) {
  "use strict";
  const button=document.getElementById("customizePlayer");
  if(!C) return;
  const g=C.game, world=C.FRONTIER?"Frontier":"Gang City";
  const country=document.getElementById("customizeCountry");
  if (country) country.addEventListener("click",()=>{
    if(g.cityOrigin==="president" && C.countrySetup) C.countrySetup.open();
  });
  if (!button || !C.playerLookOptions || C.STICK_LOOK) { if(button) button.hidden=true; return; }
  const key="cbz.reopen."+world;
  function resume(){
    try {
      const pick=JSON.parse(sessionStorage.getItem(key)); sessionStorage.removeItem(key);
      if (!pick || g.mode!=="city" || g.cityOriginPicked) return;
      if(pick.plane && C.setCityOriginPlane) C.setCityOriginPlane(pick.plane);
      if(pick.boat && C.setCityOriginBoat) C.setCityOriginBoat(pick.boat);
      C.setCityOrigin(pick.id,pick.picked);
      if(pick.planePicked) g.cityOriginPlanePicked=true;
    } catch (_) {}
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",resume,{once:true}); else resume();

  button.addEventListener("click",()=>{
    if(g.mode!=="city" || g.state!=="title") return;
    const choices=C.playerLookChoices(), female=C.getPlayerBuild()==="f";
    const initial=C.readPlayerLook() || [female?1:0,2,female?9:0,1,0,1,0,0,0];
    // (a save from before there were faces: the one his skin gives him, by name)
    const FIRST=3, roots=C.faces?C.faces.HER:[];
    if(initial[6]<FIRST && roots.length) initial[6]=FIRST+Math.max(0,roots.indexOf(C.playerLookOptions(initial).heritage));
    let draft=initial.slice(), frame="bust", timer, request=0, busy=false;
    const dialog=document.createElement("dialog");
    dialog.id="lookEditor";
    dialog.setAttribute("aria-labelledby","lookTitle");
    dialog.innerHTML='<header><h2 id="lookTitle">Create your player</h2><button type="button" data-close>Cancel</button></header>'+
      '<section><aside><div class="portrait"><img alt="Character preview" hidden><span role="status">Preparing portrait…</span></div><button type="button" data-frame>Show body</button></aside>'+
      '<div class="features"><div id="careerBuild"></div></div></section><footer><button type="button" data-shuffle>Shuffle</button><button type="button" data-save>Save &amp; reload</button></footer>';
    const el=s=>dialog.querySelector(s), image=el("img"), status=el('[role="status"]');
    const names=["Body","Skin tone","Haircut","Hair color","Facial hair","Eye color","Heritage","Face"];
    const labels=[["Male","Female"],null,["Short","Buzz","Crop","Curly","Afro","Locs","Bob","Bun","Ponytail","Long","Pigtails",
      "Fade","Swept over","Slicked back","Messy","Cornrows","Receding","Balding","Long, straight","Waves","Long curls","Braids","Pixie","Low ponytail","Low bun"],null,
      ["Clean shave","Stubble","Moustache","Goatee","Boxed","Full beard","Handlebar"],["Dark brown","Brown","Hazel","Green","Blue","Grey","Amber"],
      choices[6].map(id=>typeof id==="string"?(C.HERITAGE&&C.HERITAGE[id]?C.HERITAGE[id].name.replace(/ \(.*/,""):id):null),choices[7].map(k=>"Face "+(k+1))];
    const controls=[], swatches=[];
    for(const i of [0,1,2,3,4,5,6,7]){
      const field=document.createElement("div");
      const name=document.createElement("label");
      name.id="lookLabel"+i; name.textContent=names[i];
      field.appendChild(name); el(".features").appendChild(field);
      if(!labels[i]){
        const row=document.createElement("div"); row.className="swatches";
        row.setAttribute("role","group"); row.setAttribute("aria-labelledby",name.id);
        field.appendChild(row);
        choices[i].forEach((hex,k)=>{
          const sw=document.createElement("button");
          sw.type="button";
          sw.style.setProperty("--tone","#"+hex.toString(16).padStart(6,"0"));
          sw.setAttribute("aria-label",i===1?"Skin tone "+(k+1):["Black","Brown","Chestnut","Copper","Blond","Silver","White","Violet","Teal","Rose"][k]);
          sw.onclick=()=>{draft[i]=k; update();};
          row.appendChild(sw); swatches.push({sw,i,k});
        });
      } else {
        const sel=document.createElement("select"); controls[i]=sel;
        name.htmlFor=sel.id="lookChoice"+i;
        labels[i].forEach((label,k)=>{if(label)sel.add(new Option(label,k));});
        sel.onchange=()=>{draft[i]=Number(sel.value);update();};
        field.appendChild(sel);
      }
    }
    function preview(){
      if(!dialog.open || busy) return;
      if(!C.cityMugshotOrder){status.textContent="Preview unavailable";return;}
      busy=true;
      const k=request, spec=C.playerLookOptions(draft);
      spec.playerLook=draft.slice();
      Object.assign(spec,C.careerBuild?.preview());
      C.cityMugshotOrder(spec,{w:252,h:308,frame}).ask(url=>{
        busy=false;
        if(!dialog.open) return;
        if(k!==request){preview();return;}
        status.textContent=url?"":"Preview unavailable";
        image.hidden=!url;
        if(url) image.src=url;
      });
    }
    function update(){
      controls.forEach((sel,i)=>{sel.value=String(draft[i]);});
      controls[4].parentNode.hidden=!!draft[0];
      for(const {sw,i,k} of swatches) sw.setAttribute("aria-pressed",String(draft[i]===k));
      request++;
      clearTimeout(timer);
      timer=setTimeout(preview,100);
    }
    el("[data-shuffle]").onclick=()=>{draft=choices.map((a,i)=>i<names.length?Math.floor(Math.random()*a.length):0);
      // (skin and hair that go with whose face it is)
      if(roots.length){draft[6]=FIRST+Math.floor(Math.random()*roots.length);const H=C.HERITAGE&&C.HERITAGE[roots[draft[6]-FIRST]],near=(row,hex)=>{let b=0,d=1e9;row.forEach((x,k)=>{const e=Math.abs((x>>16&255)-(hex>>16&255))+Math.abs((x>>8&255)-(hex>>8&255))+Math.abs((x&255)-(hex&255));if(e<d){d=e;b=k;}});return b;},one=L=>L[Math.floor(Math.random()*L.length)];
        if(H){draft[1]=near(choices[1],one(H.skins));draft[3]=near(choices[3],one(H.hair));}}
      update();};
    el("[data-frame]").onclick=e=>{frame=frame==="body"?"bust":"body"; e.currentTarget.textContent=frame==="body"?"Show face":"Show body";update();};
    el("#careerBuild").addEventListener("input",()=>{
      frame="body";
      el("[data-frame]").textContent="Show face";
      update();
    });
    el("[data-close]").onclick=()=>dialog.close();
    el("[data-save]").onclick=()=>{
      if(!C.savePlayerLook(draft) || (C.careerBuild && !C.careerBuild.save())){status.textContent="Storage unavailable. Check site permissions.";return;}
      // Arm, clothing, face and equipment bindings all hold the original
      // player mesh. Rebuild once, keeping the chosen story and vehicle.
      try {sessionStorage.setItem(key,JSON.stringify({id:g.cityOrigin,picked:!!g.cityOriginPicked,plane:g.cityOriginPlane,planePicked:!!g.cityOriginPlanePicked,boat:g.cityOriginBoat}));} catch(_){}
      const url=new URL(location.href);
      if(!C.START_MODE || url.searchParams.has("mode")) url.searchParams.set("mode","city");
      if(url.href===location.href) location.reload(); else location.replace(url.href);
    };
    dialog.addEventListener("keydown",e=>e.stopPropagation());
    // Keep the global stick and camera handlers off native selects and sliders.
    for (const k of ["touchstart","touchmove","touchend","touchcancel"])
      dialog.addEventListener(k,e=>e.stopPropagation(),{passive:true});
    dialog.onclose=()=>{clearTimeout(timer);dialog.remove();button.focus();};
    document.body.appendChild(dialog);dialog.showModal();
    C.careerBuild?.mount();
    if (!C.cityMugshotOrder && document.readyState==="loading")
      document.addEventListener("DOMContentLoaded",()=>{if(dialog.open) update();},{once:true});
    update();
  });
})(window.CBZ);

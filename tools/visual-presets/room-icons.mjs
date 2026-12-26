// Compare the desktop studio with shipped photos at HUD size and enlarged.
async function stage() {
  const C = window.CBZ;
  C.net.joining = "guest";
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const photos = () => [C.itemIconGun("pistol"), C.itemIconGun("taser"),
    C.flashlightThumbnail(), C.itemIcon("Keycard", {})];
  photos();
  await wait(500);
  const deadline = performance.now() + 75000;
  while (C.iconStudio.pending() && performance.now() < deadline) await wait(150);
  const urls = photos();
  const board = document.createElement("div");
  board.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#182030;display:grid;place-items:center;grid-template-columns:repeat(4,1fr)";
  document.body.appendChild(board);
  for (const width of [34, 140]) for (const src of urls) {
    const img = new Image(width,width);
    img.src = src;
    board.appendChild(img);
    await img.decode();
  }
  const metrics = {photos:urls.filter(u=>u && !u.includes("svg")).length};
  window.__cbzVisualCompare = {render(){},metrics:()=>metrics};
  return {ok:metrics.photos===4,metrics};
}
export default {
  id:"room-icons",title:"Multiplayer inventory photos",
  description:"Pistol, taser, flashlight and keycard at HUD size and enlarged.",
  viewport:{width:800,height:420},
  readyExpression:"window.CBZ && CBZ.net && CBZ.itemIconGun && CBZ.buildFlashlight && CBZ.itemAsset && CBZ.flashlightThumbnail",
  urlParams:{mode:"city",seed:90210},stageTimeoutMs:95000,
  metrics:{photos:{label:"Photos"}}, subjects:[{id:"belt",label:"Equipment"}],stage
};

#!/usr/bin/env node
/* Standalone browser products from the shared engine.

     node tools/build-web-release.mjs --source <clean worktree> --out <empty dir> --mode sharksim
       one mode-locked page (index.html), no cross-promotion: the CrazyGames build.

     node tools/build-web-release.mjs --source <clean worktree> --out <empty dir> --portal [--thumbs <dir>]
       every game: one mode-locked page per mode (shark-sim.html, ...), the
       standalone pages under games/, and a portal index.html — the chart —
       whose thumbnails are ba covers from <thumbs>/<slug>.png (real footage,
       never art). Every page shares ONE copy of src/, css/ and assets/.

   Every script boundary and order is preserved; JS/CSS is whitespace-and-
   syntax minified only (HARNESS TRAP: identifier minification emitted helper
   names that COLLIDED across classic script tags). A sha256 manifest is
   written so `ship web` can verify every byte before it publishes.

   The pages of the city's engine (Gang City, Frontier, Stick City: 926 scripts
   each) ask for a dozen bundles instead, the same scripts joined in the same
   order (tools/web-bundle.mjs says how a file stays its own). --bundle none
   leaves every page its single scripts, --bundle all joins every mode's. */
import {readFileSync,writeFileSync,mkdirSync,readdirSync,copyFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {transform, transformSync} from 'esbuild';
import {GAMES,renderPortal,pictureOf} from './portal-view.mjs';
import {CITY_FAR_TABLES,FRONTIER_FAR_TABLES,pruneHtmlForMode} from './mode-slices.mjs';
import {bundlePage,cutsOf,joinable,CONSTANTS,STAYS} from './web-bundle.mjs';
import {putAway,loopsAside,plainVars,settle,counted,newNames,PAGE,ALONE,COUNTER} from './idle-code.mjs';
import {lift} from './idle-lift.mjs';

const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args=process.argv.slice(2);
const arg=(k,d)=>{const i=args.indexOf(k);return i<0?d:args[i+1];};
const has=(k)=>args.includes(k);
const source=path.resolve(arg('--source',ROOT));
const output=path.resolve(arg('--out',path.join(ROOT,'dist-web/shark-sim')));
const portal=has('--portal');
// The Capacitor payload stays local and does not target CrazyGames.
const app=has('--capacitor');
if(app && (portal || arg('--mode','')!=='frontier')) throw new Error('Use --capacitor with --mode frontier');
const thumbs=arg('--thumbs',null);

if(existsSync(output)&&readdirSync(output).length)throw new Error('Output must be empty; use a fresh release directory');
mkdirSync(output,{recursive:true});
const files=[];
const put=(rel,content)=>{const to=path.join(output,rel);mkdirSync(path.dirname(to),{recursive:true});writeFileSync(to,content);files.push(rel);};

/* ---- a mode-locked page out of index.html ---- */
const indexSrc=readFileSync(path.join(source,'index.html'),'utf8');
const sliceReport={};
function modePage(game,{home}){
  let html=indexSrc.replace('<title>Gang Life</title>',`<title>${game.name}</title>`);
  // Resolve the shared dev menu at build time, before even the first paint.
  const intro=/<template id="frontierIntro">([^]*?)<\/template>\s*<template id="cityIntro">([^]*?)<\/template>\s*<script id="chooseIntro">[^]*?<\/script>/;
  if(!intro.test(html))throw new Error("City intro markup changed");
  html=html.replace(intro,game.cbz?.FRONTIER?'$1':'$2');
  if(game.cbz?.FRONTIER){
    html=html.replaceAll('assets/app/icon-ganglife.png','assets/app/icon-frontier.png');
  }
  // HARNESS TRAP: set the mode before ANY game module, not merely config.js.
  // game.cbz: extra page switches set before any module (Stick City: STICK_LOOK)
  const boot=Object.assign({START_MODE:game.mode},game.cbz||{});
  if (game.mode==='city') boot.DIAGNOSTIC_BUILD=parseInt(execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).slice(0,10),16);
  html=html.replace('</head>',`<meta name="description" content="${game.desc.replace(/"/g,'&quot;')}">\n<script>window.CBZ=Object.assign(window.CBZ||{},${JSON.stringify(boot)});</script>\n</head>`);
  const begin=html.indexOf('<div class="origin-label mode-strip-label">');
  const end=html.indexOf('</button>\n    </div>',begin);
  if(begin<0||end<begin)throw new Error('More Games markup moved; update product packaging');
  html=html.slice(0,begin)+`<div id="modeSelect" class="mode-select" hidden><button class="mode-btn active" type="button" data-mode="${game.mode}">${game.name}</button></div>`+html.slice(end+'</button>\n    </div>'.length);
  // Keep portal navigation in the scrolling menu. A fixed overlay
  // covered the first line of the logo and leaked into paused maps.
  if(home){
    const slot='</div><!-- /.title-actions -->';
    if(!html.includes(slot))throw new Error('Title actions moved');
    html=html.replace(slot,'<a href="./" id="portalHome"><span aria-hidden="true">‹</span> All games</a>'+slot);
  }
  html=html.replace(/<!--[^]*?-->/g,'');
  // Gang City's page carries no Frontier tables: whoever asks it for Frontier by address gets Frontier's page.
  if(portal && game.slug==='gang-city' && !has('--no-prune'))
    html=html.replace('<head>',()=>'<head>\n<script>if(/[?&]frontier=1(&|$)/.test(location.search))location.replace("frontier.html"+location.search+location.hash)</script>');
  if(!has('--no-prune')){
    const res=pruneHtmlForMode(html,game.mode,{sourceRoot:source,frontier:game.cbz?.FRONTIER});
    html=res.html;
    sliceReport[game.slug]={mode:game.mode,kept:res.kept.length,dropped:res.dropped.length,keptMB:+(res.keptBytes/1e6).toFixed(2),droppedMB:+(res.droppedBytes/1e6).toFixed(2)};
    return {html,kept:new Set(res.kept)};
  }
  return {html,kept:null};
}

let standaloneKeep=null;
let standalonePage=null;
let product;
if(!portal){
  const mode=arg('--mode','sharksim');
  // --mode takes a mode or a slug (--mode stick-city: Gang City's mode with the stick switch)
  const game=GAMES.find(g=>g.slug===mode)||GAMES.find(g=>g.mode===mode);
  if(!game)throw new Error('Unsupported standalone mode '+mode);
  product=game.name;
  const built=modePage(game,{home:false});
  standalonePage=built.html;
  standaloneKeep=built.kept;
  if(game.cbz?.FRONTIER)put("assets/portal/frontier.jpg",readFileSync(path.join(source,"assets/portal/frontier.jpg")));
  // core/slice.js adds this script dynamically after the HTML dependency scan.
  if(game.mode==='city' && standaloneKeep?.has('src/core/slice.js')) standaloneKeep.add('src/city/slice_manifest.js');
}

/* ---- the shared tree, minified in place ---- */
/* ONE LETTER DOUBLES A FILE. A browser keeps a script's text for as long as the page lives, one byte a
   letter if every letter is plain, else two; Safari then keeps what came down the line beside it as well.
   esbuild writes every odd letter in a string as \uXXXX but leaves those in a pattern (/[–—·•]/) as they
   are: ten dashes in a bundle of 2.5 MB made it five. A pattern reads \uXXXX as the same letter, so they
   are written that way here too. String.raw is the one place where it would be another text: it stops the build. */
function plain(code,file){
  if(!/[^\x00-\x7f]/.test(code))return code;
  if(/String\.raw`[^`]*[^\x00-\x7f]/.test(code))throw new Error('an odd letter in String.raw: '+file);
  return code.replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
}
async function copyTree(rel){
  const from0=path.join(source,rel); if(!existsSync(from0))return;
  for(const e of readdirSync(from0,{withFileTypes:true})){
    const r=path.join(rel,e.name),from=path.join(source,r),to=path.join(output,r);
    if(!portal && (r==='assets/portal'||r==='css/portal.css'||r==='assets/catalog'))continue;
    if(standaloneKeep && r.startsWith('src/') && r.endsWith('.js') && !r.includes('/vendor/') && !r.startsWith('src/workers/') && !standaloneKeep.has(r))continue;   // (a worker is asked for by a script: no page names it)
    if(/^assets\/catalog\/contact-sheet-.*\.png$/.test(r))continue;
    if(e.name.startsWith('.')||e.name.endsWith('.orig')||e.name.endsWith('.map'))continue;
    if(e.isDirectory()){await copyTree(r);continue;}
    if(!e.isFile())continue;
    mkdirSync(path.dirname(to),{recursive:true});
    if(/\.(js|css)$/.test(r)&&!r.includes('/vendor/')){
      const result=await transform(readFileSync(from,'utf8'),{loader:r.endsWith('.css')?'css':'js',minifyWhitespace:true,minifySyntax:true,minifyIdentifiers:false,target:'safari15',legalComments:'eof'});
      writeFileSync(to,r.endsWith('.css')?result.code:plain(result.code,r));
    }else if(/vendor\/three\.[\w.]+\.js$/.test(r)&&!has('--all-code'))writeFileSync(to,loopsAside(readFileSync(from,'utf8')));
    else copyFileSync(from,to);
    files.push(r);
  }
}
for(const dir of ['src','css','assets'])await copyTree(dir);

/* ---- a page's scripts, joined ---- */
const bundling=arg('--bundle',app?'none':'city'),bundleReport={};
const shared=new Map(), compacted=new Map();let cuts=null;
// What a closed script that passed the bundle join check may have changed: the constants of the page
// (web-bundle.mjs, CONSTANTS), and in a long one the names of its locals. Never run the Safari lowering
// pass here: it can hoist helpers to page scope. Worker source and code inspecting function text stay intact.
// Functions the game is done with once the world stands are put away (idle-code.mjs, the list: idle-code.json), and
// what one of them leaves behind is made outside it (idle-lift.mjs).
// and what a shot needs is made ready again while a gun is out (ready-code.json).
const ready=JSON.parse(readFileSync(path.join(ROOT,'tools/ready-code.json'),'utf8'));
const idle=has('--all-code')||has('--count-runs')?{}:JSON.parse(readFileSync(path.join(ROOT,'tools/idle-code.json'),'utf8')), news=new Set();
for(const f of readdirSync(path.join(ROOT,'src'),{recursive:true}))if(f.endsWith('.js')&&!f.startsWith('vendor'))newNames(readFileSync(path.join(ROOT,'src',f),'utf8'),news);
let texts=0;
function away(js,p){
  if(has('--count-runs'))return counted(lift(js),p);
  if(has('--all-code'))return js;
  if(!idle[p])return plainVars(loopsAside(js));
  const o=putAway(lift(js),new Set(idle[p]),texts,news,undefined,ready[p]); texts=putAway.next;
  return plainVars(loopsAside(o));
}
function compact(p, read) {
  if (compacted.has(p)) return compacted.get(p);
  let js=read(p);
  if (js && !STAYS.test(js) && joinable(js)) {
    const out=plain(settle(transformSync(away(js,p),{loader:'js',target:'esnext',define:CONSTANTS,minifyIdentifiers:js.length>10000 && !has('--plain-names') && !/\btoString\b/.test(js),minifyWhitespace:true,legalComments:'eof'}).code),p);
    if (joinable(out)) js=out;
  }
  compacted.set(p,js);
  return js;
}
// The machines of war are fetched one by one when somebody needs them, and built once: put away like the rest. (Names and
// constants stay as they are: these files also run on pages of their own.)
function fetchedAlone(){
  for(const p of files.filter(p=>/^src\/units\/.*\.js$/.test(p))){
    const js=readFileSync(path.join(output,p),'utf8'), out=away(js,p);
    if(STAYS.test(js) || out===js)continue;
    if(has('--count-runs'))put('plain/'+p,js);
    writeFileSync(path.join(output,p),plain(settle(transformSync((/__cbzTexts/.test(out)?ALONE:'')+out,{loader:'js',target:'esnext',minifyWhitespace:true,legalComments:'eof'}).code),p));
  }
}
if(bundling!=='none' && !has('--no-compact'))fetchedAlone();
// Keep recovery independent of every network-loaded script, including the first
// bundle. On the portal the logger only runs for a returning game tab.
function recovery(html){
  const build=parseInt(execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).slice(0,10),16);
  const code=readFileSync(path.join(output,'src/core/playlog.js'),'utf8');
  if (/<\/script/i.test(code)) throw Error('Unsafe inline play log');
  return html.replace(/<meta charset="utf-8"\s*\/?>/i,'').replace(/<head>/i,()=>'<head><meta charset="UTF-8"><script>window.CBZ=window.CBZ||{};window.CBZ.DIAGNOSTIC_BUILD='+build+';'+code+'</script>');
}
function joined(game,html){
  if (portal && ['frontier','gang-city'].includes(game.slug))
    html=recovery(html.replace(/<script src="src\/core\/playlog\.js[^"]*"><\/script>/,''));

  if(bundling==='none'||(bundling!=='all'&&game.mode!==bundling))return html;
  const text=p=>{const f=path.join(output,p);return existsSync(f)?readFileSync(f,'utf8'):null;};
  if(!cuts){
    const order=[...new Set([...indexSrc.replace(/<!--[^]*?-->/g,'').matchAll(/<script\b[^>]*\bsrc="([^"?#]+)/g)].map(m=>m[1]))];
    // Keep identical bundle URLs around the tables that one world's page omits.
    cuts=cutsOf(order,p=>(text(p)||'').length,has('--no-prune')?null:new Set([...CITY_FAR_TABLES,...FRONTIER_FAR_TABLES]));
  }
  // The slice loader inserts this tag synchronously. Announce its exact URL
  // before the large bundles so it needn't wait behind them on a cold visit.
  if (game.mode==='city' && html.includes('src/core/slice.js')) {
    const manifest=text('src/core/slice.js').match(/src\/city\/slice_manifest\.js\?v=[\w+.-]+/);
    if (!manifest) throw new Error('Missing slice manifest URL');
    html=html.replace('<head>', '<head>\n<link rel="preload" as="script" href="'+manifest[0]+'">');
  }
  const code=game.mode==='city' && !has('--no-compact') ? p=>compact(p,text) : text;
  const r=bundlePage(html,game.slug,{cuts,code,put,shared,page:has('--count-runs')?COUNTER:PAGE});
  bundleReport[game.slug]={scripts:r.tags,joined:r.joined,bundles:r.files.length,MB:+(r.files.reduce((n,f)=>n+text(f).length,0)/1e6).toFixed(1)};
  return r.html;
}

if(!portal){
  put('index.html',joined(GAMES.find(g=>g.name===product)||{mode:'',slug:'game'},standalonePage));
}else{
  product='Play';
  for(const g of GAMES){
    if(g.mode)put(g.slug+'.html',joined(g,modePage(g,{home:true}).html));
  }
  // the standalone pages resolve the engine as ../src off their own script tag
  await copyTree('games');
  for(const g of GAMES){
    if(g.page&&!files.includes(g.page))throw new Error('standalone page missing from source: '+g.page);
    // (each of these has a way home of its own: the button that was put over them lay on their titles)
    if(g.page&&g.slug!=='dead-water'&&!readFileSync(path.join(output,g.page),'utf8').includes('href="../index.html"'))throw new Error('no way back to the front page: '+g.page);
  }
  // THE PRESIDENT'S DOOR opens the real engine (city/president_game.js): in
  // the portal the engine page is gang-city.html, not ../index.html (the chart)
  {
    const p=path.join(output,'games/president.html');
    if(existsSync(p)){
      const html=readFileSync(p,'utf8').replace('</head>','<script>window.CBZ=Object.assign(window.CBZ||{},{ENGINE_PAGE:"../gang-city.html"});</script>\n</head>');
      writeFileSync(p,html);
    }
  }
  // thumbnails: ba covers, 16:9, converted to 960x540 JPEG so the chart is light
  const thumbFor={};
  if(thumbs){
    for(const g of GAMES){
      const src=path.join(thumbs,g.slug+'.png');
      if(!existsSync(src))continue;
      const rel=path.join('thumbs',g.slug+'.jpg');
      mkdirSync(path.join(output,'thumbs'),{recursive:true});
      execFileSync('ffmpeg',['-v','error','-y','-i',src,'-vf','scale=960:540','-q:v','3',path.join(output,rel)]);
      files.push(rel); thumbFor[g.slug]=rel;
    }
  }
  for(const game of GAMES){
    if(thumbFor[game.slug])continue;
    const rel=pictureOf(game);
    if(!files.includes(rel))throw new Error('Missing portal photograph: '+rel);
    thumbFor[game.slug]=rel;
  }
  put('index.html',recovery(renderPortal(GAMES,thumbFor)));
  put('action-gallery.html',readFileSync(path.join(source,'action-gallery.html')));
}
if(has('--count-runs'))put('code-runs.json',JSON.stringify(counted.keys));
put('.nojekyll','');

const entries=files.map(file=>{const b=readFileSync(path.join(output,file));return{file,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')};});
const manifest={product,mode:portal?'portal':arg('--mode','sharksim'),sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).trim(),createdAt:new Date().toISOString(),fileCount:files.length,totalBytes:entries.reduce((n,e)=>n+e.bytes,0),slices:sliceReport,bundles:bundleReport,files:entries};
writeFileSync(path.join(output,'release-manifest.json'),JSON.stringify(manifest,null,2));
console.log(JSON.stringify({...manifest,files:undefined,output},null,2));
if(!portal&&!app&&(manifest.fileCount>1499||manifest.totalBytes>50*1024*1024))throw new Error('Exceeds CrazyGames Basic Launch package limits; do not submit');

#!/usr/bin/env node
// The native Gang Life shell uses the same gold Saetta as Gang City.
// Run after capturing the 1024 square with tools/action-art/plan.mjs.
// The marketing icon must be opaque. The launch canvas keeps the vehicle
// within the centre of the storyboard's landscape and portrait crops.
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../ios/App/App/Assets.xcassets/', import.meta.url));
const art = fileURLToPath(new URL('../assets/action/night-run.png', import.meta.url));
const icon = join(root, 'AppIcon.appiconset/AppIcon-512@2x.png');
const splash = join(root, 'Splash.imageset/splash-2732x2732.png');
function bake(target, filter) {
  execFileSync('ffmpeg', ['-loglevel','error','-y','-i',art,'-vf',filter,'-pix_fmt','rgb24','-frames:v','1',target]);
}
bake(icon,'scale=1024:1024:flags=lanczos');
bake(splash,'scale=768:768:flags=lanczos,pad=2732:2732:(ow-iw)/2:(oh-ih)/2:0x07090d');
for (const n of [1,2]) copyFileSync(splash, splash.replace('.png','-'+n+'.png'));

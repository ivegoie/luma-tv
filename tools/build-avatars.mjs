// Writes the ready-made ducks of ducks.js to assets/avatars/a1.svg … a12.svg, for the pages outside the app (/upoznaj/). Run after changing them: node tools/build-avatars.mjs
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
const D=createRequire(import.meta.url)('../ducks.js');
D.ready.forEach((duck,i)=>writeFileSync(new URL(`../assets/avatars/a${i+1}.svg`,import.meta.url),D.draw(duck)+'\n'));

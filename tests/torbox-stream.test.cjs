const test=require('node:test');const assert=require('node:assert');
const T=()=>require('../platforms/supabase/functions/profiles/torbox-stream.ts');

test('the Torrentio address gives the torrent and file, and nothing else passes for one',()=>{
  const {torrentioSource}=T(),hash='a'.repeat(40);
  assert.deepStrictEqual(torrentioSource(`https://torrentio.strem.fun/resolve/torbox/KEY123/${hash}/null/3/Show.S01E02.1080p.mkv`),{hash,name:'Show.S01E02.1080p.mkv'});
  assert.strictEqual(torrentioSource(`https://torrentio.strem.fun/resolve/realdebrid/KEY/${hash}/null/0/x.mkv`),null);
  assert.strictEqual(torrentioSource('https://example.test/video.mp4'),null);assert.strictEqual(torrentioSource('not a url'),null);
});

test('the named episode is picked from a season pack, a lone film without a name, and nothing is guessed',()=>{
  const {pickFile}=T(),files=[{id:0,name:'Pack/Show.S01E01.mkv',size:9},{id:1,name:'Pack/Show.S01E02.mkv',size:5},{id:2,name:'Pack/sample.txt',size:99}];
  assert.strictEqual(pickFile(files,'Show.S01E02.mkv').id,1);assert.strictEqual(pickFile([{id:7,name:'Season 1/01.mkv'},{id:8,name:'Season 2/01.mkv'}],'01.mkv'),null,'the same name in two seasons is not guessed');assert.strictEqual(pickFile(files,'Other.mkv'),null,'no guessing inside a season pack');assert.strictEqual(pickFile([{id:5,name:'Film.mkv',size:9},{id:6,name:'Film.sample.mkv',size:1}],'x').id,5);assert.strictEqual(pickFile([{id:3,name:'readme.nfo'}],''),null);
});

test('audio follows the wanted language and resolution only ever scales down',()=>{
  const {audioIndex,resolutionIndex}=T(),audios=[{language:'eng'},{language:'hrv'}];
  assert.strictEqual(audioIndex(audios,['hr']),1);assert.strictEqual(audioIndex(audios,['en']),0);assert.strictEqual(audioIndex(audios,[]),0);assert.strictEqual(audioIndex([{language:'ger'}],['hr']),0);
  assert.strictEqual(resolutionIndex(1080),5);assert.strictEqual(resolutionIndex(720),4);assert.strictEqual(resolutionIndex(2160),null);assert.strictEqual(resolutionIndex(undefined),null);assert.strictEqual(resolutionIndex(900),4);
});

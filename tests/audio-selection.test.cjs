const {test}=require('node:test');
const assert=require('node:assert/strict');
const E=require('../experience.js');
function entry(name,order=0){return {stream:{name},plan:{kind:'direct',url:'https://example.test/'+order},order};}
const aacOnly=type=>type.includes('mp4a.40.')?'probably':'';
test('unsupported movie audio loses to a playable source, without removing manual choices',()=>{
  const silent=entry('2160p DTS-HD MA',0),audible=entry('1080p AAC 2.0',1),input=[silent,audible];
  assert.deepEqual(E.rank(input,{canPlay:aacOnly}),[audible,silent]);
  assert.deepEqual(input,[silent,audible]);
});
test('highest resolution up to 4K wins when the device reports audio support',()=>{
  const items=[entry('1080p AAC',0),entry('2160p EAC3',1),entry('4320p AAC',2)];
  assert.deepEqual(E.rank(items,{canPlay:()=> 'probably'}),[items[1],items[0]]);
});
test('unknown audio labels are not treated as a confirmed incompatible codec',()=>{
  const items=[entry('1080p AAC',0),entry('2160p WEB-DL',1)];
  assert.equal(E.rank(items,{canPlay:aacOnly})[0],items[1]);
});
test('Dolby Digital Plus release labels are distinguished from AC3',()=>{
  for(const name of ['EAC3 5.1','E-AC-3','DDP5.1','DD+ 5.1','Dolby Digital Plus'])assert.deepEqual(E.audioCodecs({name}),['ec-3'],name);
  for(const name of ['AC3','AC-3','DD5.1','Dolby Digital'])assert.deepEqual(E.audioCodecs({name}),['ac-3'],name);
});
test('AAC, lossless audio and multiple track labels are recognized',()=>{
  assert.deepEqual(E.audioCodecs({name:'AAC2.0'}),['mp4a.40.2']);
  assert.deepEqual(E.audioCodecs({name:'HE-AAC'}),['mp4a.40.5']);
  assert.deepEqual(E.audioCodecs({behaviorHints:{filename:'Film.TrueHD.7.1.DTS-HD.AAC.mkv'}}),['mlpa','dtsl','mp4a.40.2']);
  assert.deepEqual(E.audioCodecs({name:'Atmos 5.1 2160p'}),[]);
});
test('legacy negative capability answers and thrown probes do not count as support',()=>{
  const items=[entry('2160p DTS',0),entry('1080p AAC',1)];
  for(const unsupported of ['no',false])assert.equal(E.rank(items,{canPlay:type=>type.includes('mp4a')?'maybe':unsupported})[0],items[1]);
  assert.equal(E.rank(items,{canPlay:type=>{if(type.includes('dts'))throw Error('Unsupported probe');return 'probably';}})[0],items[1]);
});
test('capability calls are cached within one ranking, not across different devices',()=>{
  const items=Array.from({length:20},(_,i)=>entry(i%2?'2160p DTS':'1080p AAC',i)),calls=[];
  E.rank(items,{canPlay:type=>{calls.push(type);return aacOnly(type);}});
  assert.equal(new Set(calls).size,calls.length);
  assert.equal(E.rank(items,{canPlay:()=> 'probably'})[0].stream.name,'2160p DTS');
});
test('without a capability probe, selection retains the existing quality preference',()=>{
  const items=[entry('1080p AAC',0),entry('2160p EAC3',1)];assert.equal(E.rank(items)[0],items[1]);
});
test('The Day of the Jackal original English outranks and flags Russian-only dubs',()=>{
  const ru=entry('The Day of the Jackal 2160p AAC RUS DUB',0),en=entry('The Day of the Jackal 1080p AAC ENG',1),options={meta:{language:'English'},audioLanguage:'original',tv:true,canPlay:()=> 'probably'};
  assert.equal(E.rank([ru,en],options)[0],en);assert.equal(E.sourceIssue(ru.stream,options),'Drugi jezik zvuka');
});
test('original-language preference keeps Japanese and Russian originals',()=>{
  assert.equal(E.sourceIssue({name:'Film.JPN.AAC'},{meta:{originalLanguage:'ja'}}),'');
  assert.equal(E.sourceIssue({name:'Film.RUS.AAC'},{meta:{language:'Russian'}}),'');
  assert.equal(E.sourceIssue({name:'Film.ENG.DUB.AAC'},{meta:{language:'Japanese'}}),'Drugi jezik zvuka');
});
test('subtitle languages do not masquerade as audio and unknown language is not guessed',()=>{
  assert.deepEqual(E.audioLanguages({name:'1080p AAC',description:'Subtitles: RUS, ENG'}),[]);
  assert.equal(E.sourceIssue({name:'Film RUS AAC'},{meta:{name:'Unknown language'}}),'');
  assert.equal(E.sourceIssue({name:'Film ENG+RUS AAC'},{meta:{language:'English'}}),'');
});
test('TV safety prefers AAC 1080p over an expensive 4K remux, even if the API reports support',()=>{
  const large=entry('Warfare 2160p REMUX TrueHD 65 GB',0),small=entry('Warfare 1080p H264 AAC 2 GB',1);
  assert.equal(E.rank([large,small],{tv:true,compatibility:true,canPlay:()=> 'probably'})[0],small);
});
test('track selection chooses original audio and preserves an explicitly chosen track',()=>{
  const tracks=[{language:'rus',enabled:true},{language:'eng',enabled:false},{language:'eng',label:'Audio description'}];
  assert.equal(E.selectAudio(tracks,{language:'English'},'original'),1);
  assert.equal(E.selectAudio(tracks,{language:'Russian'},'original'),0);
  assert.equal(E.selectAudio(tracks,{},'original'),0);
});
test('weak connection ranking prefers a smaller compatible source over a huge 1080p release',()=>{const large=entry('1080p AAC 12 GB',0),small=entry('1080p AAC 1.5 GB',1);assert.equal(E.rank([large,small],{lowData:true,maxQuality:1080,meta:{runtime:'120 min'},canPlay:aacOnly})[0],small);assert.equal(E.rank([large,small],{maxQuality:1080,canPlay:aacOnly})[0],large);});
test('weak mode still favours playable original audio and keeps torrent sources available',()=>{const dubbed=entry('1080p AAC RUS 100 MB',0),original=entry('720p AAC ENG 1 GB',1),torrent=entry('720p AAC ENG 500 MB',2);torrent.plan.kind='torrent';const result=E.rank([dubbed,original,torrent],{lowData:true,meta:{originalLanguage:'en',runtime:'90 min'},canPlay:aacOnly});assert.equal(result[0],original);assert.ok(result.includes(torrent));});
test('bitrate estimates only use reported runtime and sizes',()=>{assert.equal(E.runtimeSeconds({runtime:'1h 45m'}),6300);assert.equal(E.runtimeSeconds({runtime:'120 min'}),7200);assert.equal(E.runtimeSeconds({runtime:'unknown'}),0);assert.ok(E.networkCost({name:'1080p 10 GB'},{lowData:true,meta:{runtime:'120 min'}})>E.networkCost({name:'1080p 1 GB'},{lowData:true,meta:{runtime:'120 min'}}));});

test('bandwidth savings never outrank known audio incompatibility',()=>{const silent=entry('720p DTS-HD 100 MB',0),audible=entry('1080p AAC 80 GB',1);assert.equal(E.rank([silent,audible],{lowData:true,downlink:1,meta:{runtime:'90 min'},canPlay:aacOnly})[0],audible);});
test('automatic compatibility check excludes labelled unsupported codecs and keeps unknown sources eligible',()=>{assert.match(E.compatibilityIssue({name:'1080p DTS-HD'},{canPlay:aacOnly}),/Zvuk/);assert.equal(E.compatibilityIssue({name:'1080p AAC'},{canPlay:aacOnly}),'');assert.equal(E.compatibilityIssue({name:'1080p WEB-DL'},{canPlay:()=>''}),'');assert.equal(E.compatibilityIssue({name:'1080p DTS'},{canPlay:aacOnly,compatibility:false}),'');});
test('a requested Croatian dub outranks better-quality sources, and without one the usual order stays',()=>{
  const en4k=entry('Zootopia 2016 2160p WEB-DL AAC ENG',0),plain=entry('Zootopia 2016 1080p BluRay AAC',1),hr=entry('Zootropola.(2016).1080p.x265.crtani.film.hrvatski.sink\n🇭🇷',2),sync=entry('Snježno.Kraljevstvo.HDTV.1080p.HR.Sync.x264',3),base={meta:{language:'English'},audioLanguage:'original',tv:true,canPlay:()=> 'probably'};
  assert.deepEqual(E.audioLanguages(hr.stream),['hr']);assert.deepEqual(E.audioLanguages(sync.stream),['hr']);
  assert.equal(E.rank([en4k,plain,hr],{...base,dub:'hr'})[0],hr);assert.equal(E.sourceIssue(hr.stream,{...base,dub:'hr'}),'');assert.equal(E.sourceIssue(hr.stream,base),'Drugi jezik zvuka');
  assert.equal(E.rank([en4k,plain,hr],base)[0],en4k);assert.deepEqual(E.rank([en4k,plain],{...base,dub:'hr'}),E.rank([en4k,plain],base));
  assert.equal(E.selectAudio([{language:'en',label:'English',enabled:true},{language:'hr',label:'Hrvatski'}],{language:'English'},'hr'),1);assert.equal(E.selectAudio([{language:'en',label:'English',enabled:true},{language:'hr',label:'Hrvatski'}],{language:'English'},'original'),0);
});
test('audio tracks are named in full in Croatian, from codes or English words',()=>{assert.equal(E.languageName('AR'),'Arapski');assert.equal(E.languageName('en'),'Engleski');assert.equal(E.languageName('English'),'Engleski');assert.equal(E.languageName('hrv'),'Hrvatski');assert.equal(E.languageName('zz-nonsense'),'');assert.equal(E.languageName(''),'');});
test('a bare HR in a release name is not Croatian audio, while the word or flag is',()=>{const langs=name=>E.audioLanguages({name});assert.ok(!langs('Planet.Earth.S01.1080i.BluRay.REMUX.VC-1.DTS-HR.5.1-NOGRP').includes('hr'));assert.ok(!langs('[HR] Jujutsu Kaisen S01E01 [Web 1080p HEVC] HR-RG').includes('hr'));assert.ok(langs('Klaus.(2019).1080p.crtani.film.hrvatski.sink').includes('hr'));assert.ok(langs('Film 1080p\n🇭🇷').includes('hr'));assert.ok(langs('Movie.2020.HRV.1080p').includes('hr'));});
test('a Serbian dub carrying the Croatian flag is Serbian, not Croatian',()=>{const langs=E.audioLanguages({title:'Lisica.i.Pas.(1981).1080p.x265.crtani.film.srpski.sink\n👤 1 💾 2.6 GB\n🇭🇷'});assert.ok(langs.includes('sr'));assert.ok(!langs.includes('hr'));assert.ok(E.audioLanguages({title:'Klaus.(2019).crtani.film.hrvatski.sink\n🇭🇷'}).includes('hr'));assert.equal(E.languageName('sr'),'Srpski');});
test('with several dub languages wanted, Croatian beats Bosnian beats Serbian, and any of them beats none',()=>{const sr=entry('Lisica.i.Pas.1080p.crtani.film.srpski.sink',0),bs=entry('Film.1080p.bosanski.sink',1),hr=entry('Film.1080p.hrvatski.sink',2),en=entry('Film 2160p WEB-DL AAC ENG',3),o={meta:{language:'English'},audioLanguage:'original',dub:['hr','bs','sr'],tv:true,canPlay:()=> 'probably'};assert.deepEqual(E.audioLanguages(bs.stream),['bs']);assert.deepEqual(E.rank([en,sr,bs,hr],o).map(e=>e.order),[2,1,0,3]);assert.equal(E.rank([en,sr],o)[0],sr);assert.equal(E.sourceIssue(sr.stream,o),'');assert.equal(E.selectAudio([{language:'en',enabled:true},{language:'sr'},{language:'hr'}],{language:'English'},['hr','bs','sr']),2);assert.equal(E.selectAudio([{language:'en',enabled:true},{language:'sr'}],{language:'English'},['hr','bs','sr']),1);});
test('only a file named as a dub counts as dubbed: not a subtitle flag, not a multi-language pack',()=>{const D=['hr','bs','sr'],d=title=>E.dubbedIn({title},D);assert.deepEqual(d('Harry Potter and the Deathly Hallows Part 2 (2011) DVDRip XviD (HR-sub.).avi\n🇭🇷'),[]);assert.deepEqual(d('Hoppers.2026.1080p.DSNP.WEB-DL.DD+.5.1.H.265-TRB\n🇭🇷'),[]);assert.deepEqual(d('Sonic 2020 1080p NF WEB-DL\n🇬🇧 / 🇯🇵 / 🇭🇷'),[]);assert.deepEqual(d('Sonic.Super.Jez.(2020).1080p.crtani.film.hrvatski.sink\n🇭🇷'),['hr']);assert.deepEqual(d('Lisica.i.Pas.(1981).crtani.film.srpski.sink\n🇭🇷'),['sr']);assert.deepEqual(d('Snježno.Kraljevstvo.HDTV.1080p.HR.Sync.x264'),['hr']);});
test('the third automatic episode in a row waits for the viewer, and any input starts the count again',()=>{const g=E.autoplayGuard(3);assert.equal(g.next(),true);assert.equal(g.next(),true);assert.equal(g.next(),false);g.reset();assert.equal(g.next(),true);});
test('after a source has crashed the device, plain H.264 is picked before HEVC, and HEVC still plays when nothing else exists',()=>{
  const X=require('../experience.js'),entry=(name,i)=>({stream:{name},plan:{kind:'direct',url:'https://x/'+i},addon:'T',order:i});
  const list=['Film 2160p x265 10bit AAC','Film 1080p HEVC AAC','Film 1080p AAC','Film 1080p x264 DDP5.1','Film 720p H.264 AAC'].map(entry),names=(l,safe)=>X.rank(l,{tv:true,safe,canPlay:()=>true}).map(e=>e.stream.name);
  assert.equal(names(list,false)[0],'Film 2160p x265 10bit AAC');
  const safe=names(list,true);assert.match(safe[0],/264/);assert.match(safe[1],/264/);assert.equal(safe[2],'Film 1080p AAC');
  assert.equal(names(list.slice(0,2),true).length,2);
});
test('a file TorBox still has to download goes after every file it already holds',()=>{
  const waiting=entry('[TB download] Torrentio\n4k',0),ready=entry('[TB+] Torrentio\n720p',1);
  assert.deepEqual(E.rank([waiting,ready],{canPlay:aacOnly}),[ready,waiting]);
});
test('once this device has played a source in silence, a source that names AAC goes before one that names no audio',()=>{
  const unnamed=entry('Film 1080p WEB-DL x264',0),aac=entry('Film 1080p WEB-DL x264 AAC',1);
  assert.deepEqual(E.rank([unnamed,aac],{canPlay:aacOnly}),[unnamed,aac]);
  assert.deepEqual(E.rank([unnamed,aac],{canPlay:aacOnly,quietAudio:true}),[aac,unnamed]);
});
test('a source reads as quality, size, codecs and languages, and says whether TorBox has it ready',()=>{
  const a=E.sourceLabel({name:'[TB+] Torrentio\n4k HDR',title:'Iron Man (2008) (2160p BluRay x265 HEVC 10bit AAC 7.1 Tigole) [QxR]\n👤 22 💾 5.42 GB ⚙️ 1337x\n🇬🇧 / 🇮🇹'});
  assert.deepEqual(a,{title:'4K HDR',ready:true,details:['5.4 GB','HEVC','AAC 7.1','Engleski, Talijanski'],file:'Iron Man (2008) (2160p BluRay x265 HEVC 10bit AAC 7.1 Tigole) [QxR]'});
  const b=E.sourceLabel({name:'[TB download] Torrentio\n1080p',title:'Film.2010.1080p.WEB-DL.DDP5.1.H.264\n👤 4 💾 12.6 GB'});
  assert.equal(b.ready,false);assert.deepEqual(b.details,['13 GB','H.264','Dolby Digital+ 5.1']);
});
test('shared reports: a source others found broken drops back, one that played comes first, and the viewer key never enters the key',()=>{
  const hash='a'.repeat(40),other='b'.repeat(40);
  const broken={stream:{name:'2160p',infoHash:hash,fileIdx:1},plan:{kind:'direct',url:'https://x.test/1'}};
  const good={stream:{name:'1080p',url:'https://torrentio.test/resolve/torbox/SECRETKEY/'+other+'/null/0/f.mkv'},plan:{kind:'direct',url:'https://x.test/2'}};
  assert.equal(E.sourceKey(broken.stream),hash+':1');
  assert.equal(E.sourceKey(good.stream),other);
  assert.equal(E.healthKey(good.stream,true),other+'@tv');
  const now=Date.now(),health={[hash+':1@tv']:{ok:0,bad:3,lastBad:now},[other+'@tv']:{ok:2,bad:0,lastBad:0}};
  assert.equal(E.healthVerdict(health[hash+':1@tv'],now),-1);
  assert.equal(E.healthVerdict({ok:0,bad:3,lastBad:now-30*86400000},now),0);
  assert.equal(E.healthVerdict(health[other+'@tv'],now),1);
  assert.deepEqual(E.rank([broken,good],{tv:true,health}),[good,broken]);
});

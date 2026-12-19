const test=require('node:test'),assert=require('node:assert/strict'),S=require('../subtitles.js');
// subtitles.js treats a file with fewer than 5 cues as an error message, so fixtures carry four late filler cues.
const PAD=[1,2,3,4].map(n=>`\n${n+100}\n00:10:0${n},000 --> 00:10:0${n},500\n.\n`).join('');
test('Croatian aliases and region variants do not match neighbouring languages',()=>{for(const lang of ['hr','hrv','hr-HR','hr_HR','Croatian','Hrvatski','cro'])assert.equal(S.isCroatian(lang),true);for(const lang of ['sr','srp','bs','bos','eng'])assert.equal(S.isCroatian(lang,'Hrvatski'),false);assert.equal(S.isCroatian('und','Hrvatski [CC]'),true);for(const lang of ['hrv #1 original','hrv #1 25→23.976','hrv translated'])assert.equal(S.isCroatian(lang),true);for(const lang of ['hrx','srp #1 original','hungarian'])assert.equal(S.isCroatian(lang),false);});
test('SRT conversion preserves Croatian, multiline cues and millisecond timing',()=>{assert.equal(S.toVTT('\uFEFF1\r\n00:00:01,125 --> 00:00:03,875\r\nČekaj, Đuro!\r\n<i>Želim još.</i>\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\n<font color="red">Što?</font>'),'WEBVTT\n\n00:00:01.125 --> 00:00:03.875\nČekaj, Đuro!\n<i>Želim još.</i>\n\n00:00:04.000 --> 00:00:06.000\nŠto?\n');});
test('VTT is accepted without extension and invalid/oversized subtitle bodies rejected',()=>{const v='WEBVTT\n\n00:00.000 --> 00:03.000\nHello\n';assert.equal(S.toVTT(v),v);assert.throws(()=>S.toVTT('<html>error</html>'));assert.throws(()=>S.toVTT('a'.repeat(2000001)));assert.throws(()=>S.toVTT('[Script Info]\nTitle: ASS'));});
test('only real file metadata is sent as subtitle extras',()=>{assert.deepEqual(S.extras({infoHash:'a'.repeat(40)}),{});assert.deepEqual(S.extras({behaviorHints:{videoHash:'0123456789abcdef',videoSize:1234,filename:'A S01E02.mkv'}}),{videoHash:'0123456789abcdef',videoSize:'1234',filename:'A S01E02.mkv'});assert.deepEqual(S.extras({behaviorHints:{videoHash:'invalid',videoSize:-1}}),{});});
function fixture(preferred='hr'){const list=[],listeners={};list.addEventListener=(n,f)=>listeners[n]=f;list.removeEventListener=()=>{};const video={textTracks:list,addEventListener(){},removeEventListener(){}};let view;const controller=S.create({video,preferred,protocol:'https:',onChange:v=>view=v});const track=(language,label)=>({kind:'subtitles',language,label,mode:'disabled'});return {controller,list,track,view:()=>view};}
test('native Croatian autoselects; manual English and off survive later tracks',()=>{const f=fixture();f.list.push(f.track('eng','English'),f.track('hrv','Croatian'));f.controller.refresh();assert.equal(f.list[1].mode,'showing');f.controller.select('native-0');f.list.push(f.track('hr','Hrvatski'));f.controller.refresh();assert.equal(f.list[0].mode,'showing');assert.equal(f.list[2].mode,'disabled');f.controller.select('off');f.controller.refresh();assert.ok(f.list.every(t=>t.mode==='disabled'));f.controller.select('auto');assert.equal(f.list[1].mode,'showing');f.controller.destroy();});
test('off preference does not select late Croatian, HLS can be selected automatically',()=>{const f=fixture('off');const hls={subtitleTracks:[{name:'English',lang:'eng'},{name:'Hrvatski',lang:'hr'}],subtitleTrack:-1,subtitleDisplay:false};f.controller.setHls(hls);assert.equal(hls.subtitleTrack,-1);f.controller.select('auto');assert.equal(hls.subtitleTrack,1);assert.equal(hls.subtitleDisplay,true);f.controller.select('off');assert.equal(hls.subtitleTrack,-1);f.controller.destroy();});
test('no Croatian never silently falls back to English; blocked URLs stay out of picker',()=>{const f=fixture();f.list.push(f.track('eng','English'));f.controller.add([{lang:'hrv',url:'http://insecure.test/sub'},{lang:'hrv',url:'javascript:alert(1)'},{lang:'hrv',url:'https://user:password@example.test/sub'}],'Addon');assert.equal(f.view().selected,null);assert.equal(f.view().choices.length,1);f.controller.destroy();});
test('failed subtitle providers finish loading without breaking playback',async()=>{const f=fixture();f.controller.providers([Promise.reject(new Error('offline'))]);await new Promise(r=>setImmediate(r));assert.equal(f.view().loading,false);assert.equal(f.view().failedProviders,1);f.controller.destroy();});
test('auto mode disables an unwanted default native/HLS English track',()=>{const f=fixture();const en=f.track('en','English');en.mode='showing';f.list.push(en);const hls={subtitleTracks:[{name:'English',lang:'en'}],subtitleTrack:0,subtitleDisplay:true};f.controller.setHls(hls);assert.equal(hls.subtitleTrack,-1);assert.equal(en.mode,'disabled');f.controller.destroy();});
test('cue position clears player controls and restores the original layout when they hide',()=>{const f=fixture(),hr=f.track('hr','Hrvatski'),cue={line:'auto',snapToLines:true,lineAlign:'start'};hr.activeCues=[cue];f.list.push(hr);f.controller.refresh();assert.equal(cue.line,76);assert.equal(cue.snapToLines,false);f.controller.setControlsVisible(false);assert.deepEqual(cue,{line:'auto',snapToLines:true,lineAlign:'start'});f.controller.destroy();});
test('native subtitles can be raised above the measured timeline controls',()=>{const f=fixture(),hr=f.track('hr','Hrvatski'),cue={line:'auto',snapToLines:true,lineAlign:'start'};hr.activeCues=[cue];f.list.push(hr);f.controller.refresh();f.controller.setControlsVisible(true,65);assert.equal(cue.line,65);f.controller.destroy();});
test('external Croatian subtitles display without blob URLs or a native track loader',async()=>{
  const list=[],events={};list.addEventListener=()=>{};list.removeEventListener=()=>{};
  const video={currentTime:1,textTracks:list,addEventListener:(n,f)=>events[n]=f,removeEventListener(){}},shown=[];let view;
  const controller=S.create({video,preferred:'hr',protocol:'https:',onChange:v=>view=v,onCue:t=>shown.push(t),loadText:url=>url.endsWith('/bad')?Promise.reject(Error('Missing')):Promise.resolve('1\n00:00:00,000 --> 00:00:03,000\nČekaj, Đuro!\n'+PAD)});
  controller.add([{lang:'hrv',url:'https://example.test/bad'},{lang:'hrv',url:'https://example.test/hr'}],'Test');
  await new Promise(r=>setImmediate(r));assert.equal(shown.at(-1),'Čekaj, Đuro!');assert.equal(view.selected,'external-1');assert.equal(view.error,'');
  video.currentTime=5;events.timeupdate();assert.equal(shown.at(-1),'');video.currentTime=1;events.seeked();assert.equal(shown.at(-1),'Čekaj, Đuro!');
  controller.select('off');assert.equal(shown.at(-1),'');controller.destroy();
});
test('VTT cue lookup handles overlapping cues, seeking backwards and empty translations',()=>{
  const cues=S.parseCues('WEBVTT\n\n00:00.000 --> 00:10.000\nPrvi\n\n00:03.000 --> 00:05.000\nDrugi\n');
  assert.equal(S.cueText(cues,4),'Prvi\nDrugi');assert.equal(S.cueText(cues,8),'Prvi');assert.equal(S.cueText(cues,1),'Prvi');assert.equal(S.cueText(cues,10),'');assert.throws(()=>S.parseCues('WEBVTT\n\n'));
});
test('ASS dialogue converts to timed text without expensive styling or drawing',()=>{
  const text='[Script Info]\nTitle: Test\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.25,0:00:03.50,Default,,0,0,0,,{\\i1}Čekaj, Đuro!\\NJoš malo.\n';
  const cues=S.parseCues(text);assert.equal(cues[0].start,1.25);assert.equal(cues[0].end,3.5);assert.equal(cues[0].text,'Čekaj, Đuro!\nJoš malo.');
});
test('subtitle release matching favours the actual file over another cut or source',()=>{
  const context={stream:{behaviorHints:{filename:'Warfare.2025.1080p.WEB-DL-FLUX.mkv'}},meta:{name:'Warfare'},videoId:'tt31434639'};
  assert.ok(S.matchScore({movieReleaseName:'Warfare.2025.1080p.WEB-DL-FLUX'},context)>S.matchScore({movieReleaseName:'Warfare.2025.BluRay-OTHER'},context));
  const hash={stream:{behaviorHints:{videoHash:'0123456789abcdef'}}};assert.equal(S.matchScore({videoHash:'0123456789abcdef'},hash),1200);assert.equal(S.matchScore({videoHash:'ffffffffffffffff'},hash),-1000);
});
test('The 100 subtitles for another episode cannot be auto selected',()=>{
  const context={videoId:'tt2661044:3:16',stream:{behaviorHints:{filename:'The.100.S03E16.WEB-DL.mkv'}},meta:{name:'The 100'}};
  assert.equal(S.matchScore({movieReleaseName:'The.100.S03E15.WEB-DL'},context),-1000);
  assert.ok(S.matchScore({movieReleaseName:'The.100.S03E16.WEB-DL'},context)>0);
});
function externalFixture(){const list=[],events={};list.addEventListener=()=>{};list.removeEventListener=()=>{};const video={textTracks:list,currentTime:2,addEventListener:(n,f)=>events[n]=f,removeEventListener(){}};let view,text='';const controller=S.create({video,stream:{behaviorHints:{filename:'Warfare.2025.1080p.WEB-DL-FLUX.mkv'}},meta:{name:'Warfare'},videoId:'tt31434639',preferred:'hr',protocol:'https:',loadText:()=>Promise.resolve('1\n00:00:01,000 --> 00:00:04,000\nČekaj.\n'+PAD),onChange:v=>view=v,onCue:t=>text=t});return {controller,video,events,view:()=>view,text:()=>text};}
test('a late matching release replaces a generic first response, while manual selection is retained',async()=>{
  const f=externalFixture();f.controller.add([{lang:'hr',url:'https://test.example/generic'}],'Fast');await new Promise(r=>setImmediate(r));assert.equal(f.view().selected,'external-0');
  f.controller.add([{lang:'hr',url:'https://test.example/exact',movieReleaseName:'Warfare.2025.1080p.WEB-DL-FLUX'}],'Later');await new Promise(r=>setImmediate(r));assert.equal(f.view().selected,'external-1');
  f.controller.select('external-0');await new Promise(r=>setImmediate(r));f.controller.refresh();assert.equal(f.view().selected,'external-0');f.controller.destroy();
});
test('positive timing delays external subtitles and negative timing displays them earlier',async()=>{
  const f=externalFixture();f.controller.add([{lang:'hr',url:'https://test.example/sub'}],'Test');await new Promise(r=>setImmediate(r));assert.equal(f.text(),'Čekaj.');
  f.controller.setOffset(2);assert.equal(f.text(),'');assert.equal(f.view().offset,2);assert.equal(f.view().automatic,false);
  f.video.currentTime=.75;f.controller.setOffset(-.5);assert.equal(f.text(),'Čekaj.');f.controller.setOffset(0);assert.equal(f.text(),'');f.controller.select('off');assert.equal(f.view().offset,0);f.controller.destroy();
});
test('a timing adjustment locks the chosen subtitle against late automatic changes',async()=>{
  const f=externalFixture();f.controller.add([{lang:'hr',url:'https://test.example/generic'}],'Fast');await new Promise(r=>setImmediate(r));f.controller.setOffset(.5);
  f.controller.add([{lang:'hr',url:'https://test.example/exact',movieReleaseName:'Warfare.2025.1080p.WEB-DL-FLUX'}],'Later');await new Promise(r=>setImmediate(r));assert.equal(f.view().selected,'external-0');assert.equal(f.view().offset,.5);f.controller.destroy();
});
test('native cue shifts use original times, reset to zero and restore on close',()=>{
  const f=fixture(),hr=f.track('hr','Hrvatski'),cue={startTime:1,endTime:4};hr.cues=[cue];f.list.push(hr);f.controller.refresh();f.controller.setOffset(.5);assert.equal(cue.startTime,1.5);f.controller.setOffset(1);assert.equal(cue.startTime,2);assert.equal(cue.endTime,5);f.controller.setOffset(0);assert.equal(cue.startTime,1);f.controller.setOffset(-.5);f.controller.destroy();assert.equal(cue.startTime,1);assert.equal(cue.endTime,4);
});
test('timing updates also apply to newly loaded HLS subtitle fragments',()=>{
  const f=fixture(),hr=f.track('hr','Hrvatski'),first={startTime:1,endTime:4};hr.cues=[first];f.list.push(hr);const hls={subtitleTracks:[{name:'Hrvatski',lang:'hr'}],subtitleTrack:-1,subtitleDisplay:false};f.controller.setHls(hls);hr.mode='showing';f.controller.setOffset(.5);assert.equal(first.startTime,1.5);const next={startTime:5,endTime:8};hr.cues.push(next);f.controller.refresh();assert.equal(next.startTime,5.5);f.controller.destroy();assert.equal(next.startTime,5);
});
test('automatic mode picks an addon variant whose language field carries a note, best variant first',async()=>{const f=externalFixture();f.controller.add([{lang:'eng',url:'https://subs.example/en.srt'},{lang:'hrv translated',url:'https://subs.example/hr-auto.srt'},{lang:'hrv #1 original',url:'https://subs.example/hr-orig.srt'}],'SubSync');await new Promise(r=>setTimeout(r,5));const view=f.view(),picked=view.choices.find(c=>c.id===view.selected);assert.equal(picked.croatian,true);assert.match(picked.label,/hrv translated/);assert.equal(f.text(),'Čekaj.');f.controller.destroy();});
function timedSrt(ratio,offset,word){let t=20,seed=7,out='';const stamp=v=>{const ms=Math.round(v*1000),p=(n,w)=>String(n).padStart(w,'0');return p(Math.floor(ms/3600000),2)+':'+p(Math.floor(ms/60000)%60,2)+':'+p(Math.floor(ms/1000)%60,2)+','+p(ms%1000,3);};for(let i=1;i<=240;i++){seed=(seed*1103515245+12345)%2147483648;t+=2+seed%9000/1000;const start=t*ratio+offset;out+=i+'\n'+stamp(start)+' --> '+stamp(start+1.5)+'\n'+word+' '+i+'\n\n';}return out;}
test('align finds the speed ratio and delay between two subtitles of one film and stays unsure about unrelated ones',()=>{const base=S.parseCues(timedSrt(1,0,'a')),pal=S.parseCues(timedSrt(23.976/25,2.3,'b')),found=S.align(pal,base);assert.equal(found.ratio,25/23.976);assert.ok(Math.abs(found.offset+2.3*25/23.976)<.15,String(found.offset));assert.ok(found.score>.9&&found.margin>.4);const fixed=S.retime(pal,found.ratio,found.offset);assert.ok(Math.abs(fixed[200].start-base[200].start)<.15);const other=S.parseCues(timedSrt(1,0,'c').replace(/(\d\d):(\d\d):(\d\d),/g,(m,h,mi,s)=>h+':'+mi+':'+String((Number(s)*7+Number(mi)*3)%60).padStart(2,'0')+','));assert.ok(S.align(other,base).score<.45);});
function syncFixture(files){const list=[],events={};list.addEventListener=()=>{};list.removeEventListener=()=>{};const video={textTracks:list,currentTime:0,addEventListener:(n,f)=>events[n]=f,removeEventListener(){}};let view,text='';const controller=S.create({video,meta:{name:'Film'},videoId:'tt1',preferred:'hr',protocol:'https:',loadText:url=>Promise.resolve(files[url.split('/').pop()]),onChange:v=>view=v,onCue:t=>text=t});return {controller,video,events,view:()=>view,text:()=>text,wait:()=>new Promise(r=>setTimeout(r,20))};}
test('automatic mode retimes a drifting Croatian subtitle when two others agree, and a manual pick restores its own timing',async()=>{const base=S.parseCues(timedSrt(1,0,'x')),f=syncFixture({'hr.srt':timedSrt(23.976/25,2.3,'hr'),'en.srt':timedSrt(1,0,'en'),'sr.srt':timedSrt(1,.1,'sr'),'variant.srt':timedSrt(1.2,40,'v')});
  f.controller.add([{lang:'hrv',url:'https://s.example/hr.srt'},{lang:'eng #1 25→23.976',url:'https://s.example/variant.srt'},{lang:'eng',url:'https://s.example/en.srt'},{lang:'srp',url:'https://s.example/sr.srt'}],'Addon');await f.wait();
  assert.equal(f.view().synced,true);f.video.currentTime=base[100].start+.5;f.events.timeupdate();assert.equal(f.text(),'hr 101');
  f.controller.select(f.view().selected);await f.wait();assert.equal(f.view().synced,false);f.events.timeupdate();assert.notEqual(f.text(),'hr 101');f.controller.destroy();});
test('automatic mode leaves the timing alone when the other subtitles disagree or there is only one',async()=>{for(const files of [{'hr.srt':timedSrt(1,3,'hr'),'en.srt':timedSrt(1,0,'en'),'sr.srt':timedSrt(1,9,'sr')},{'hr.srt':timedSrt(1,3,'hr'),'en.srt':timedSrt(1,0,'en')}]){const f=syncFixture(files);f.controller.add(Object.keys(files).map(n=>({lang:{hr:'hrv',en:'eng',sr:'srp'}[n.slice(0,2)],url:'https://s.example/'+n})),'Addon');await f.wait();assert.equal(f.view().synced,false);f.controller.destroy();}});
test('automatic retiming can be switched off in settings',async()=>{const list=[],events={};list.addEventListener=()=>{};list.removeEventListener=()=>{};const video={textTracks:list,currentTime:0,addEventListener:(n,f)=>events[n]=f,removeEventListener(){}},files={'hr.srt':timedSrt(23.976/25,2.3,'hr'),'en.srt':timedSrt(1,0,'en'),'sr.srt':timedSrt(1,.1,'sr')};let view;const c=S.create({video,autosync:false,meta:{name:'Film'},videoId:'tt1',preferred:'hr',protocol:'https:',loadText:url=>Promise.resolve(files[url.split('/').pop()]),onChange:v=>view=v,onCue:()=>{}});c.add([{lang:'hrv',url:'https://s.example/hr.srt'},{lang:'eng',url:'https://s.example/en.srt'},{lang:'srp',url:'https://s.example/sr.srt'}],'Addon');await new Promise(r=>setTimeout(r,20));assert.equal(view.synced,false);c.destroy();});
test('with no Croatian anywhere, the best-fitting neighbouring-language subtitle is sent for translation once and the result is chosen',async()=>{
  const list=[];list.addEventListener=()=>{};list.removeEventListener=()=>{};const video={textTracks:list,currentTime:0,addEventListener(){},removeEventListener(){}},asked=[];let view;
  const c=S.create({video,stream:{behaviorHints:{filename:'Film.2026.1080p.WEB-DL-FLUX.mkv'}},meta:{name:'Film'},videoId:'tt1',preferred:'hr',protocol:'https:',onChange:v=>view=v,onCue(){},
    loadText:()=>Promise.resolve('WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nBok\n'+PAD),translate:(source,alive)=>{asked.push(source);assert.ok(alive());return Promise.resolve('https://cache.test/hr.vtt');}});
  c.providers([Promise.resolve({provider:'A',items:[{url:'https://s.test/en',lang:'eng',movieReleaseName:'Film.2026.1080p.WEB-DL-FLUX'},{url:'https://s.test/sr-other',lang:'srp',movieReleaseName:'Film.2026.720p.BluRay-OTHER'}]}),
    Promise.resolve({provider:'B',items:[{url:'https://s.test/sr',lang:'srp',movieReleaseName:'Film.2026.1080p.WEB-DL-FLUX'}]})]);
  for(let i=0;i<10;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(asked.length,1,'asked once');assert.deepEqual(asked[0].map(s=>s.url),['https://s.test/sr','https://s.test/sr-other','https://s.test/en'],'Serbian before English, the matching release before another one');
  assert.ok(view.choices.some(t=>t.label==='Hrvatski · Prijevod · ChillDuck'));c.destroy();
});
test('a Croatian subtitle from an addon means nothing is sent for translation',async()=>{
  const list=[];list.addEventListener=()=>{};list.removeEventListener=()=>{};const video={textTracks:list,currentTime:0,addEventListener(){},removeEventListener(){}};let asked=0;
  const c=S.create({video,meta:{name:'Film'},videoId:'tt1',preferred:'hr',protocol:'https:',onChange(){},onCue(){},loadText:()=>Promise.resolve('WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nBok\n'+PAD),translate:()=>{asked++;return Promise.resolve('x');}});
  c.providers([Promise.resolve({provider:'A',items:[{url:'https://s.test/hr',lang:'hrv'},{url:'https://s.test/en',lang:'eng'}]})]);for(let i=0;i<5;i++)await new Promise(r=>setTimeout(r,5));assert.equal(asked,0);c.destroy();
});
test('Croatian subtitles that all fail to load (SubSync translating on demand) lead to a LUMA translation',async()=>{
  const list=[];list.addEventListener=()=>{};list.removeEventListener=()=>{};const video={textTracks:list,currentTime:0,addEventListener(){},removeEventListener(){}},asked=[];let view;
  const c=S.create({video,meta:{name:'Film'},videoId:'tt1',preferred:'hr',protocol:'https:',onChange:v=>view=v,onCue(){},
    loadText:url=>url.includes('subsync')?Promise.reject(Error('Titlovi nisu dostupni.')):Promise.resolve('WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nBok\n'+PAD),translate:s=>{asked.push(s);return Promise.resolve('https://cache.test/hr.vtt');}});
  c.providers([Promise.resolve({provider:'SubSync',items:[{url:'https://subsync.test/1',lang:'hrv #1 original'},{url:'https://subsync.test/2',lang:'hrv #2'}]}),Promise.resolve({provider:'OpenSubtitles',items:[{url:'https://s.test/en',lang:'eng'}]})]);
  for(let i=0;i<30;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(asked.length,1);assert.deepEqual(asked[0].map(s=>s.url),['https://s.test/en'],'the failed Croatian ones are not sent as sources');
  assert.equal(view.label,'Prijevod');c.destroy();
});
test('a Croatian "subtitle" that is only an error message counts as missing and leads to a LUMA translation',async()=>{
  const list=[];list.addEventListener=()=>{};list.removeEventListener=()=>{};const video={textTracks:list,currentTime:0,addEventListener(){},removeEventListener(){}},asked=[];let view;
  const c=S.create({video,meta:{name:'Film'},videoId:'tt1',preferred:'hr',protocol:'https:',onChange:v=>view=v,onCue(){},
    loadText:url=>Promise.resolve(url.includes('subsync')?'1\n00:00:00,000 --> 00:59:00,000\nAPI trenutno onemogućen\n':'WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nBok\n'+PAD),translate:s=>{asked.push(s);return Promise.resolve('https://cache.test/hr.vtt');}});
  c.providers([Promise.resolve({provider:'SubSync',items:[{url:'https://subsync.test/1',lang:'hrv'}]}),Promise.resolve({provider:'OpenSubtitles',items:[{url:'https://s.test/en',lang:'eng'}]})]);
  for(let i=0;i<30;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(asked.length,1);assert.equal(view.label,'Prijevod');c.destroy();
});

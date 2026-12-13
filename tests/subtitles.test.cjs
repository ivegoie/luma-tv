const test=require('node:test'),assert=require('node:assert/strict'),S=require('../subtitles.js');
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
  const controller=S.create({video,preferred:'hr',protocol:'https:',onChange:v=>view=v,onCue:t=>shown.push(t),loadText:url=>url.endsWith('/bad')?Promise.reject(Error('Missing')):Promise.resolve('1\n00:00:00,000 --> 00:00:03,000\nČekaj, Đuro!\n')});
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
function externalFixture(){const list=[],events={};list.addEventListener=()=>{};list.removeEventListener=()=>{};const video={textTracks:list,currentTime:2,addEventListener:(n,f)=>events[n]=f,removeEventListener(){}};let view,text='';const controller=S.create({video,stream:{behaviorHints:{filename:'Warfare.2025.1080p.WEB-DL-FLUX.mkv'}},meta:{name:'Warfare'},videoId:'tt31434639',preferred:'hr',protocol:'https:',loadText:()=>Promise.resolve('1\n00:00:01,000 --> 00:00:04,000\nČekaj.\n'),onChange:v=>view=v,onCue:t=>text=t});return {controller,video,events,view:()=>view,text:()=>text};}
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

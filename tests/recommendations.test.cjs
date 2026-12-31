const test=require('node:test'),assert=require('node:assert/strict'),R=require('../recommendations.js');
test('genre names from addons are shown in Croatian and unknown ones are left as given',()=>{assert.equal(R.genreLabel('Sci-Fi'),'Znanstvena fantastika');assert.equal(R.genreLabel('Science Fiction'),'Znanstvena fantastika');assert.equal(R.genreLabel('Action & Adventure'),'Akcija i avantura');assert.equal(R.genreLabel('Action'),'Akcija');assert.equal(R.genreLabel('Bollywood'),'Bollywood');});
test('a title is offered in one row above the genres only; genre rows share titles and leave out the rows above',()=>{
  const store={read:(k,d)=>d,write:()=>{}},rec=R.create({store});
  // 120 animated comedies a viewer of animation would get at the top of every row, plus plain comedies and dramas
  const metas=[];for(let i=0;i<120;i++)metas.push({id:'tt1'+String(i).padStart(4,'0'),type:'movie',name:'Toon '+i,genres:['Animation','Comedy'],releaseInfo:String(1990+i%30),imdbRating:'7.5'});
  for(let i=0;i<40;i++)metas.push({id:'tt2'+String(i).padStart(4,'0'),type:'movie',name:'Laugh '+i,genres:['Comedy'],releaseInfo:String(1995+i%25),imdbRating:'6.5'});
  for(let i=0;i<40;i++)metas.push({id:'tt3'+String(i).padStart(4,'0'),type:'movie',name:'Tears '+i,genres:['Drama'],releaseInfo:String(1995+i%25),imdbRating:'7.0'});
  const rows=[{catalog:{id:'top',type:'movie'},items:metas}],watched=[{meta:{id:'tt9000001',type:'movie',name:'Seen toon',genres:['Animation','Comedy']},at:5}];
  const model=rec.build(rows,watched,null,{}),all=[model.recommended].concat(model.because.map(r=>r.items),[model.fresh,model.popular],model.genres.map(r=>r.items));
  const seen=new Map();all.slice(0,all.length-model.genres.length).forEach((items,row)=>items.forEach(m=>{assert.ok(!seen.has(m.id),m.name+' is in two rows');seen.set(m.id,row);}));
  model.genres.forEach(r=>r.items.forEach(m=>assert.ok(!seen.has(m.id),m.name+' is in a genre row and a row above it')));
  const comedy=model.genres.find(r=>r.genre==='comedy'),animation=model.genres.find(r=>r.genre==='animation');assert.ok(comedy&&comedy.items.length>=40,'comedy keeps the animated comedies the animation row also shows');assert.ok(animation&&comedy.items.some(m=>animation.items.includes(m)),'genre rows may share a title');
  assert.ok(model.genres.every(r=>r.items.length>=8));assert.ok(model.recommended.length>0);
  const opened=new Set();model.genres.forEach(r=>{const head=r.items.slice(0,8).map(m=>m.id);if(r.items.length>16)head.forEach(id=>assert.ok(!opened.has(id),'a title opens two genre rows'));head.forEach(id=>opened.add(id));});
});
test('a new episode is one released lately, after the last one watched',()=>{
  const day=864e5,now=Date.parse('2026-12-14'),iso=t=>new Date(t).toISOString(),videos=[{id:'s:1:1',season:1,episode:1,released:iso(now-400*day)},{id:'s:1:2',season:1,episode:2,released:iso(now-393*day)},{id:'s:2:1',season:2,episode:1,released:iso(now-5*day)},{id:'s:2:2',season:2,episode:2,released:iso(now+2*day)},{id:'s:0:1',season:0,episode:1,released:iso(now-day)}];
  assert.equal(R.newEpisode(videos,'s:1:2',now).id,'s:2:1');assert.equal(R.newEpisode(videos,'s:2:1',now),null,'an episode that is not out yet is not new');
  assert.equal(R.newEpisode(videos,'s:1:1',now),null,'the next episode of an old season is not news');
  assert.equal(R.comingEpisode(videos,'s:2:1',now).id,'s:2:2','the episode due in two days is on its way');assert.equal(R.comingEpisode(videos,'s:1:2',now),null,'an episode that is already out is not coming');assert.equal(R.comingEpisode(videos,'s:2:2',now),null);assert.equal(R.newEpisode(videos,'unknown',now),null);
});
test('similar titles share a genre, and shared cast and a close year rank higher',()=>{
  const meta={id:'tt1',type:'movie',name:'Elf',genres:['Comedy','Family'],cast:['Will Ferrell'],releaseInfo:'2003'},pool=[{id:'tt1',type:'movie',name:'Elf',genres:['Comedy']},{id:'tt2',type:'movie',name:'Old comedy',genres:['Comedy'],releaseInfo:'1950'},{id:'tt3',type:'movie',name:'Same actor',genres:['Comedy'],cast:['will ferrell'],releaseInfo:'2008'},{id:'tt4',type:'movie',name:'Horror',genres:['Horror'],releaseInfo:'2003'},{id:'tt3',type:'movie',name:'Same actor',genres:['Comedy']}];
  assert.deepEqual(R.similar(meta,pool,5).map(m=>m.id),['tt3','tt2']);
});
test('the year summary counts titles, hours, the leading genre and a face seen at least twice',()=>{
  const at=Date.parse('2026-06-01'),film=(id,genres,cast)=>({id,type:'movie',name:id,genres,cast}),show={id:'tt9',type:'series',name:'Show',genres:['Drama'],cast:['Ana']};
  const stats=R.yearStats([{meta:film('tt1',['Comedy'],['Ana','Ivo']),at,time:0,duration:7200,done:true},{meta:film('tt2',['Comedy'],['Ana']),at,time:1800,duration:6000},{meta:show,at,time:0,duration:3600,done:true},{meta:show,at,time:1800,duration:3600},{meta:film('tt3',['Horror'],[]),at:Date.parse('2025-06-01'),time:0,duration:7200,done:true}],2026);
  assert.deepEqual([stats.titles,stats.films,stats.series,stats.hours,stats.genre,stats.actor],[3,2,1,4,'Komedija','Ana']);assert.equal(stats.top[0].id,'tt1');
  assert.equal(R.yearStats([],2026).titles,0);
});
test('running times are read as minutes',()=>{assert.deepEqual(['97 min','1h 37min','2h','',undefined,'N/A'].map(R.runtimeMinutes),[97,97,120,0,0,0]);});
test('a film for two: what both want comes first, what either refuses never shows',()=>{
  const f=(id,genres,imdbRating)=>({id,type:'movie',name:id,genres,imdbRating});
  const pool=[f('tt1',['Comedy'],'8.5'),f('tt2',['Action','Comedy'],'6.9'),f('tt3',['Action','Horror'],'9.0'),f('tt4',['Action'],'7.4'),f('tt5',['Drama'],'9.3'),f('tt2',['Action','Comedy'],'6.9')];
  const picks=R.together(pool,[{want:['comedy'],veto:['horror']},{want:['action','adventure'],veto:[]}]);
  assert.deepEqual(picks.map(e=>e.meta.id+':'+e.fits),['tt2:2','tt1:1','tt4:1']); // the action comedy leads despite its lower rating; the horror and the unrelated drama are out
  assert.deepEqual(R.together(pool,[{want:['horror'],veto:[]},{want:['comedy'],veto:['horror']}]).map(e=>e.meta.id),['tt1','tt2']); // one refuses what the other wants: only the other half is left
  assert.deepEqual(R.together([],[{want:['comedy']},{want:['action']}]),[]);
});
test('a genre row grows past its first 200 titles by what the viewer asked to load',()=>{
  const rec=R.create({store:{read:(k,d)=>d,write:()=>{}}}),metas=[];for(let i=0;i<400;i++)metas.push({id:'tt4'+String(i).padStart(4,'0'),type:'movie',name:'Scare '+i,genres:['Horror'],releaseInfo:'2001',imdbRating:'6.0'});
  const rows=[{catalog:{id:'horror',type:'movie'},items:metas}],size=more=>rec.build(rows,[],null,{},null,more).genres.find(r=>r.genre==='horror').items.length;
  assert.equal(size(),200);assert.equal(size({horror:100}),300);assert.equal(size({horror:1000}),400-18*3,'never past what the catalogue gave, minus the rows above');
});
test('Popularno is never a row of two when the rows above took the few loaded titles',()=>{
  const rec=R.create({store:{read:(k,d)=>d,write:()=>{}}}),metas=[];for(let i=0;i<40;i++)metas.push({id:'tt4'+String(i).padStart(4,'0'),type:'movie',name:'Hit '+i,genres:['Action'],releaseInfo:String(2000+i%26),imdbRating:'7'});
  const model=rec.build([{catalog:{id:'top',type:'movie'},items:metas}],[],null,{});
  assert.ok(model.popular.length>=12,'popular has '+model.popular.length);assert.ok(model.fresh.length>=12);assert.equal(model.popular[0].id,'tt40000','it starts with the most popular');
});

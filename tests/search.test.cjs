const {test}=require('node:test'),assert=require('node:assert/strict'),S=require('../search.js'),C=require('../core.js');
const meta=(id,name,type='movie',extra={})=>({id,type,name,...extra});
test('Hardcore Henry is first even when earlier providers return unrelated popular titles',()=>{
  const target=meta('tt3072482','Hardcore Henry','movie',{releaseInfo:'2016'}),rows=[{items:[meta('tt1','Coraline'),meta('tt2','Old Henry'),meta('tt3','Project Power')]},{items:[meta('tt4','Hardcore'),target,meta('tt5','Henry V')]}];
  const found=S.rank(rows,'Hardcore Henry');assert.equal(found[0],target);assert.ok(!found.some(m=>['Coraline','Project Power'].includes(m.name)));
});
test('matches are merged across providers and duplicates keep useful posters',()=>{
  const empty=meta('tt1','Hardcore Henry'),rich=meta('tt1','Hardcore Henry','movie',{poster:'https://example.test/poster.jpg'});
  assert.deepEqual(S.rank([{items:[empty]},{items:[rich]}],'hardcore henry'),[rich]);
});
test('case, accents, punctuation, original titles and aliases are searchable',()=>{
  assert.ok(S.score(meta('a','Amélie'),'amelie'));assert.ok(S.score(meta('a','Spider-Man'),'spider man'));
  assert.ok(S.score(C.cleanMeta(meta('a','Lokalizirani naziv','movie',{originalTitle:'Hardcore Henry'})),'Hardcore Henry'));
  assert.ok(S.score(C.cleanMeta(meta('a','Local','movie',{aliases:['Hardcore Henry']})),'Hardcore Henry'));
});
test('year suffix narrows matching without breaking a numeric movie title',()=>{
  assert.ok(S.score(meta('a','Hardcore Henry','movie',{releaseInfo:'2016'}),'Hardcore Henry 2016'));
  assert.equal(S.score(meta('a','Hardcore Henry','movie',{releaseInfo:'2016'}),'Hardcore Henry 1990'),0);
  assert.ok(S.score(meta('a','1917'),'1917'));
});
test('small title typos work without accepting completely unrelated recommendations',()=>{
  assert.ok(S.score(meta('a','Hardcore Henry'),'Hardcor Henry'));
  assert.equal(S.score(meta('a','Project Power'),'Hardcore Henry'),0);
});
test('exact series matches rank ahead of partial movie titles',()=>{
  const series=meta('series','The 100','series'),film=meta('movie','The 100 Days');assert.equal(S.rank([{items:[film,series]}],'The 100')[0],series);
});
test('search planning reserves the built-in catalogue and shares the request budget',()=>{
  const noisy={url:'https://noisy.test/manifest.json',manifest:{id:'noisy',resources:['catalog'],types:['movie'],catalogs:Array.from({length:40},(_,i)=>({id:'list'+i,type:'movie',extra:[{name:'search'}]}))}},cinemeta={url:C.DEFAULT_ADDON,manifest:{id:'luma.catalog',resources:['catalog'],types:['movie','series'],catalogs:[{id:'top',type:'movie',extra:[{name:'search'}]},{id:'top',type:'series',extra:[{name:'search'}]}]}};
  const jobs=S.jobs([noisy,cinemeta],'Hardcore Henry');assert.equal(jobs.length,24);assert.equal(jobs[0].addon,cinemeta);assert.equal(jobs.filter(j=>j.addon===cinemeta).length,2);assert.ok(jobs.every(j=>j.extra.search==='Hardcore Henry'));
});
test('search does not request catalogs that do not declare search support',()=>{
  assert.deepEqual(S.jobs([{url:C.DEFAULT_ADDON,manifest:{resources:['catalog'],types:['movie'],catalogs:[{id:'year',type:'movie',extra:[{name:'genre',isRequired:true,options:['2026']}]}]}}],'Henry'),[]);
});
test('five-second debounce survives a view rebind, cancels old input, and supports explicit submit',()=>{
  let now=0,id=0;const jobs=new Map(),calls=[],clock={setTimeout:(fn,delay)=>{jobs.set(++id,{fn,at:now+delay});return id;},clearTimeout:i=>jobs.delete(i)},d=S.debounce({...clock,submit:q=>calls.push(q)});
  const advance=ms=>{now+=ms;for(const [i,j] of [...jobs])if(j.at<=now){jobs.delete(i);j.fn();}};
  d.input('Hardcore');advance(4000);assert.equal(d.pending(),true);d.input('Hardcore Henry');advance(4999);assert.deepEqual(calls,[]);advance(1);assert.deepEqual(calls,['Hardcore Henry']);d.input('Other');d.cancel();advance(6000);assert.equal(calls.length,1);d.flush('The 100');assert.equal(calls.at(-1),'The 100');
});
test('actor names find films without requiring the actor name in the title',()=>{
  const mask=meta('tt0110475','The Mask','movie',{cast:['Jim Carrey','Cameron Diaz']}),happy=meta('tt0116483','Happy Gilmore','movie',{cast:['Adam Sandler']}),unrelated=meta('other','Other','movie',{description:'A documentary about Jim Carrey',cast:['Someone Else']});
  assert.deepEqual(S.rank([{items:[unrelated,happy,mask]}],'jim carrey'),[mask]);
  assert.deepEqual(S.rank([{items:[mask,happy]}],'ADAM SANDLER'),[happy]);
  assert.ok(S.score(mask,'Carrey'));assert.ok(S.score(mask,'Jim Carr'));assert.equal(S.score(meta('x','Other','movie',{cast:['Jim Smith','Tim Carrey']}),'Jim Carrey'),0);
});
test('actor matches respect release years and exact movie names still rank first',()=>{
  const exact=meta('a','Jim Carrey'),mask=meta('b','The Mask','movie',{cast:['Jim Carrey'],releaseInfo:'1994'});
  assert.deepEqual(S.rank([{items:[mask,exact]}],'Jim Carrey'),[exact,mask]);
  assert.ok(S.score(mask,'Jim Carrey 1994'));assert.equal(S.score(mask,'Jim Carrey 2000'),0);
  assert.ok(S.score(meta('c','Film','movie',{cast:[{name:'Penélope Cruz'}]}),'penelope cruz'));
});
const settle=async check=>{const deadline=Date.now()+1500;while(!check()){assert.ok(Date.now()<deadline,'cast search settled');await new Promise(r=>setTimeout(r,2));}};
const searchRow=()=>({addon:{url:'https://addon.test/manifest.json',manifest:{id:'luma.catalog'}},items:[]});
test('catalog previews are enriched progressively and only verified matching cast is admitted',async()=>{
  const row=searchRow(),calls=[];let changed=0;
  const search=S.createCastSearch({query:'Jim Carrey',get:async url=>{calls.push(url);return {meta:meta(url,url==='mask'?'The Mask':'Other','movie',{cast:[url==='mask'?'Jim Carrey':'Other Actor']})};},providers:m=>[m.id],changed:()=>changed++});
  search.add(row,[meta('mask','The Mask'),meta('other','Other'),meta('inline','Inline','movie',{cast:['Other Actor']}),meta('title','Jim Carrey')]);
  await settle(()=>!search.pending());assert.deepEqual(calls.sort(),['mask','other']);assert.deepEqual(row.items.map(m=>m.name),['The Mask']);assert.equal(row.items[0]._source,row.addon.url);assert.equal(changed,2);
});
test('repeated previews share a lookup and missing metadata falls back without accepting another title',async()=>{
  const row=searchRow(),calls=[];
  const search=S.createCastSearch({query:'Jim Carrey',get:async url=>{calls.push(url);return {meta:meta(url==='first'?'wrong':'mask','The Mask','movie',{cast:['Jim Carrey']})};},providers:()=>['first','second']});
  search.add(row,[meta('mask','The Mask'),meta('mask','The Mask')]);search.add(searchRow(),[meta('mask','The Mask')]);
  await settle(()=>!search.pending());assert.deepEqual(calls,['first','second']);assert.equal(row.items.length,1);assert.equal(row.items[0].id,'mask');
});
test('cast lookups enforce a total request budget and bounded concurrency including fallbacks',async()=>{
  const row=searchRow();let calls=0,active=0,peak=0;
  const search=S.createCastSearch({query:'Adam Sandler',limit:3,concurrency:1,providers:m=>[m.id,m.id+'-fallback'],get:async()=>{calls++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,2));active--;throw Error('Unavailable');}});
  search.add(row,Array.from({length:50},(_,i)=>meta('id'+i,'Film '+i)));await settle(()=>!search.pending());assert.equal(calls,3);assert.equal(peak,1);assert.deepEqual(row.items,[]);
});
test('changing a query or account discards late cast replies and queued lookups',async()=>{
  const row=searchRow();let valid=true,reply,calls=0,changes=0;
  const search=S.createCastSearch({query:'Jim Carrey',concurrency:1,valid:()=>valid,providers:m=>[m.id],changed:()=>changes++,get:()=>{calls++;return new Promise(r=>reply=r);}});
  search.add(row,[meta('mask','The Mask'),meta('other','Other')]);await settle(()=>!!reply);valid=false;reply({meta:meta('mask','The Mask','movie',{cast:['Jim Carrey']})});await settle(()=>!search.pending());assert.equal(calls,1);assert.equal(changes,0);assert.deepEqual(row.items,[]);
});
test('a franchise query follows the catalog order, keeps part-title sequels and pins one exact title first',()=>{
  const names=['Furious 7','Fast & Furious 6','Fast & Furious','The Fast and the Furious','2 Fast 2 Furious','Fast X','Fast and Furious','Fast Five','Coraline'],items=names.map((n,i)=>meta('tt'+i,n,'movie',{releaseInfo:n==='Fast and Furious'?'1939':'2009'}));
  const found=S.rank([{items}],'Fast and Furious').map(m=>m.name);
  assert.deepEqual(found,['Fast & Furious','Furious 7','Fast & Furious 6','The Fast and the Furious','2 Fast 2 Furious','Fast X','Fast and Furious','Fast Five']);
  assert.equal(S.score(meta('x','Breakfast Club'),'Fast and Furious'),0);});
test('a catalog position given for the full answer outranks the order among matches',()=>{const a=meta('tt1','Home Alone'),b=meta('tt2','A Girl Walks Home Alone at Night'),c=meta('tt3','Home Alone 2');assert.deepEqual(S.rank([{items:[a,c]},{items:[b],place:{tt2:7}}],'Home Alone').map(m=>m.id),['tt1','tt3','tt2']);});
test('a number that is part of the title is not a year filter, and đ folds to d',()=>{assert.ok(S.score(meta('a','Blade Runner 2049',undefined,{releaseInfo:'2017'}),'blade runner 2049')>=10000);assert.equal(S.score(meta('b','Hardcore Henry',undefined,{releaseInfo:'2015'}),'hardcore henry 1990'),0);assert.ok(S.score(meta('c','Đuka Begović'),'duka')>0);});

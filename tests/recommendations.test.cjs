const test=require('node:test'),assert=require('node:assert/strict'),R=require('../recommendations.js');
test('genre names from addons are shown in Croatian and unknown ones are left as given',()=>{assert.equal(R.genreLabel('Sci-Fi'),'Znanstvena fantastika');assert.equal(R.genreLabel('Science Fiction'),'Znanstvena fantastika');assert.equal(R.genreLabel('Action & Adventure'),'Akcija i avantura');assert.equal(R.genreLabel('Action'),'Akcija');assert.equal(R.genreLabel('Bollywood'),'Bollywood');});
test('a title is offered in one row only, and genre rows fill up with what the rows above left',()=>{
  const store={read:(k,d)=>d,write:()=>{}},rec=R.create({store});
  // 60 animated comedies a viewer of animation would get at the top of every row, plus plain comedies and dramas
  const metas=[];for(let i=0;i<60;i++)metas.push({id:'tt1'+String(i).padStart(4,'0'),type:'movie',name:'Toon '+i,genres:['Animation','Comedy'],releaseInfo:String(1990+i%30),imdbRating:'7.5'});
  for(let i=0;i<40;i++)metas.push({id:'tt2'+String(i).padStart(4,'0'),type:'movie',name:'Laugh '+i,genres:['Comedy'],releaseInfo:String(1995+i%25),imdbRating:'6.5'});
  for(let i=0;i<40;i++)metas.push({id:'tt3'+String(i).padStart(4,'0'),type:'movie',name:'Tears '+i,genres:['Drama'],releaseInfo:String(1995+i%25),imdbRating:'7.0'});
  const rows=[{catalog:{id:'top',type:'movie'},items:metas}],watched=[{meta:{id:'tt9000001',type:'movie',name:'Seen toon',genres:['Animation','Comedy']},at:5}];
  const model=rec.build(rows,watched,null,{}),all=[model.recommended].concat(model.because.map(r=>r.items),[model.fresh,model.popular],model.genres.map(r=>r.items));
  const seen=new Map();all.forEach((items,row)=>items.forEach(m=>{assert.ok(!seen.has(m.id),m.name+' is in two rows');seen.set(m.id,row);}));
  const comedy=model.genres.find(r=>r.genre==='comedy');assert.ok(comedy&&comedy.items.length>=4,'the comedy row still has enough titles');
  assert.ok(model.genres.every(r=>r.items.length>=4));assert.ok(model.recommended.length>0);
});

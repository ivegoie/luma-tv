const test=require('node:test'),assert=require('node:assert/strict'),I=require('../intro.js');
const parts=I.scene({centre:2.3,half:6,letters:[[1.4,0],[2,0],[2.5,0]]}),get=n=>parts.find(p=>p.name===n);
const nums=s=>s.match(/-?\d+(\.\d+)?/g).map(Number);
test('every layer of the opening ends exactly where the finished logo has it, so nothing jumps when the scene is over',()=>{
  for(const p of parts.filter(p=>p.to===I.times.end&&p.frames[0].transform&&!p.name.startsWith('.intro-back'))){const [x,y,r,sx,sy]=nums(p.frames.at(-1).transform);
    assert.ok(Math.abs(x)<.01&&Math.abs(y)<.01,p.name+' place');assert.ok(Math.abs(Math.sin(r*Math.PI/180))<.01,p.name+' turn');assert.ok(Math.abs(sx-1)<.01&&Math.abs(sy-1)<.01,p.name+' size');}
});
test('the opening only moves transform and opacity, with real numbers, inside its own length',()=>{
  for(const p of parts){assert.ok(p.from>=0&&p.to<=I.times.end&&p.to>p.from,p.name);for(const f of p.frames){assert.deepEqual(Object.keys(f).filter(k=>k!=='transform'&&k!=='opacity'),[]);assert.doesNotMatch(JSON.stringify(f),/NaN|null|Infinity/);}}
});
test('the duck swims in at a steady pace instead of darting, and comes from outside the screen',()=>{
  const p=get('.intro-duck'),x=p.frames.map(f=>nums(f.transform)[0]),at=t=>x[Math.round(t*40)],way=at(1.25)-at(0);
  assert.ok(x[0]<2.3-6-1.4);assert.ok((at(.3)-at(0))/way<.5);assert.ok((at(.6)-at(0))/way<.8);
});

const test=require('node:test'),assert=require('node:assert/strict'),D=require('../ducks.js');
test('every choice of every part draws a complete duck with no broken numbers',()=>{
  D.parts.forEach((_,part)=>D.names(part).forEach((name,value)=>{const v=[0,0,0,2,0,1,5,0];v[part]=value;assert.deepEqual(D.clean(v),v);const svg=D.draw(v);assert.match(svg,/^<svg.*<\/svg>$/);assert.doesNotMatch(svg,/undefined|NaN|null/,name);assert.equal((svg.match(/<g/g)||[]).length,(svg.match(/<\/g>/g)||[]).length,name);}));
});
test('the ready-made ducks are twelve, valid and all different; a random one is always valid',()=>{
  assert.equal(D.ready.length,12);D.ready.forEach(v=>assert.ok(D.clean(v)));assert.equal(new Set(D.ready.map(String)).size,12);for(let i=0;i<200;i++)assert.ok(D.clean(D.random()));
});
test('a saved duck that is not one is refused, so it never reaches the drawing',()=>{
  for(const bad of [null,undefined,'x',[],[0,0,0],[0,0,0,0,0,0,0,99],[0,0,0,0,0,0,0,-1],[0,0,0,0,0,0,0,1.5],[0,0,0,0,0,0,0,'"/><script>'],{length:8}])assert.equal(D.clean(bad),null);
});

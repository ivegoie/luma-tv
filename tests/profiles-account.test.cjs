const test=require('node:test');const assert=require('node:assert');
const A=()=>require('../platforms/supabase/functions/profiles/account.ts');

test('a TorBox user maps to one fixed account that reveals nothing of their number',async()=>{
  const {accountOf}=A();const a=await accountOf(123),b=await accountOf('123'),c=await accountOf(124);
  assert.match(a,/^tb:[0-9a-f]{32}$/);assert.strictEqual(a,b);assert.notStrictEqual(a,c);assert.ok(!a.includes('123'));
});

test('every sign-in gets its own random session, kept only as a hash',async()=>{
  const {newSession,isSession,sessionHash,deviceLabel}=A();const a=newSession(),b=newSession();
  assert.ok(isSession(a));assert.notStrictEqual(a,b);assert.ok(!isSession('0'.repeat(64)));assert.ok(!isSession(a+'0'));
  const h=await sessionHash(a);assert.match(h,/^[0-9a-f]{64}$/);assert.strictEqual(h,await sessionHash(a));assert.notStrictEqual(h,await sessionHash(b));assert.ok(!h.includes(a.slice(3)));
  assert.strictEqual(deviceLabel('TV'),'TV');assert.strictEqual(deviceLabel(''),'Uređaj');assert.strictEqual(deviceLabel(5),'Uređaj');assert.strictEqual(deviceLabel('<b>x</b>'),'bx/b');assert.strictEqual(deviceLabel('x'.repeat(90)).length,40);
});

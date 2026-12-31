const test=require('node:test');const assert=require('node:assert');
const A=()=>require('../platforms/supabase/functions/profiles/account.ts');

test('a TorBox user maps to one fixed account that reveals nothing of their number',async()=>{
  const {accountOf}=A();const a=await accountOf(123),b=await accountOf('123'),c=await accountOf(124);
  assert.match(a,/^tb:[0-9a-f]{32}$/);assert.strictEqual(a,b);assert.notStrictEqual(a,c);assert.ok(!a.includes('123'));
});

test('a session opens only its own account and only with the server key',async()=>{
  const {accountOf,sessionOf,sameText}=A();const a=await accountOf(1),b=await accountOf(2);
  const s=await sessionOf(a,'server-key');
  assert.match(s,/^[0-9a-f]{64}$/);assert.ok(sameText(s,await sessionOf(a,'server-key')));
  assert.ok(!sameText(s,await sessionOf(b,'server-key')));assert.ok(!sameText(s,await sessionOf(a,'other-key')));assert.ok(!sameText(s,s.slice(1)));
});

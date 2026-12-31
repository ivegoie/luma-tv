const {test}=require('node:test'),assert=require('node:assert/strict'),R=require('../runtime.js');
test('a resumed app reloads only for a new build it has not already tried',()=>{assert.equal(R.shouldReload('abc','def',null),true);assert.equal(R.shouldReload('abc','abc',null),false);assert.equal(R.shouldReload('abc','def','def'),false);assert.equal(R.shouldReload('abc',undefined,null),false);});

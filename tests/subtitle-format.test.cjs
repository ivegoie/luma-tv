// Runs where Node can load TypeScript (22.18+); the deploy runner's Node may be older, and then this is skipped rather than failing the deploy.
const test=require('node:test'),assert=require('node:assert/strict'),ts=!!(process.features&&process.features.typescript);
test('a translated subtitle keeps every source time, and a cue the translation missed keeps its source text',{skip:!ts&&'needs Node with TypeScript support'},()=>{
  const F=require('../platforms/supabase/functions/profiles/subtitle-format.ts');
  const srt='\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Hello there.</i>\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,250 X1:0\r\nTwo\r\nlines\r\n\r\n3\r\nbroken --> block\r\nno times\r\n\r\n4\r\n01:02:03,004 --> 01:02:05,000\r\nLast\r\n';
  const cues=F.parseCues(srt);assert.equal(cues.length,3);assert.deepEqual(cues[0],{start:1.5,end:3,text:'Hello there.'});assert.equal(cues[1].text,'Two\nlines');assert.equal(cues[2].start,3723.004);
  const parts=F.chunks(cues,2);assert.deepEqual(parts.map(p=>p.length),[2,1]);
  const vtt=F.toVTT(cues,['Bok.','Dva\nretka',undefined]);
  assert.ok(vtt.startsWith('WEBVTT\n\n00:00:01.500 --> 00:00:03.000\nBok.\n\n'));assert.ok(vtt.includes('00:00:04.000 --> 00:00:06.250\nDva\nretka'));assert.ok(vtt.includes('01:02:03.004 --> 01:02:05.000\nLast\n'));
  assert.equal(F.parseCues(vtt).length,3,'the output reads back');
  assert.equal(F.parseCues('WEBVTT\n\n00:01.000 --> 00:02.000\nshort stamps\n')[0].start,1);
});

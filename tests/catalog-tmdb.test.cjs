// Runs where Node can load TypeScript (22.18+), like subtitle-format.test.cjs.
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../core.js'),ts=!!(process.features&&process.features.typescript);
const skip=!ts&&'needs Node with TypeScript support';
const T=()=>require('../platforms/supabase/functions/catalog/tmdb.ts');

test('the catalogue manifest is one the app accepts, with the rows it names and a year list for "Novo"',{skip},()=>{
  const m=C.validateManifest(T().manifest(new Date('2026-12-30')));
  assert.equal(m.id,'luma.catalog');assert.ok(C.supports(m,'meta','series','tt0903747'));assert.ok(C.supports(m,'meta','movie','tmdb:120'));
  const year=m.catalogs.find(c=>c.type==='movie'&&c.id==='year');assert.deepEqual(C.catalogArgs(year),{genre:'2026'});
  assert.deepEqual(C.catalogArgs(m.catalogs.find(c=>c.id==='top'),'matrix'),{search:'matrix'});
});

test('addresses the app builds are read back into catalogue, type, id and extras',{skip},()=>{
  const base='https://x.test/functions/v1/catalog/manifest.json',u=new URL(C.resourceURL(base,'catalog','movie','top',{genre:'Science Fiction',skip:40}));
  const path=u.pathname.replace(/^(\/functions\/v1)?\/catalog(?=\/)/,'');
  assert.deepEqual(T().route(path),{resource:'catalog',kind:'movie',id:'top',extra:{genre:'Science Fiction',skip:'40'}});
  assert.deepEqual(T().route(new URL(C.resourceURL(base,'meta','movie','tmdb:120')).pathname.replace(/^(\/functions\/v1)?\/catalog(?=\/)/,'')),{resource:'meta',kind:'movie',id:'tmdb:120',extra:{}});
  assert.equal(T().route('/stream/movie/tt1.json'),null);
});

test('list queries follow the rows, and an unknown genre or catalogue asks for nothing',{skip},()=>{
  const q=T().listQuery('series','imdbRating',{genre:'Sci-Fi & Fantasy'});assert.equal(q.path,'/discover/tv');assert.equal(q.params.with_genres,'10765');assert.equal(q.params.sort_by,'vote_average.desc');
  assert.equal(T().listQuery('movie','year',{genre:'2025'}).params.primary_release_year,'2025');
  assert.equal(T().listQuery('movie','top',{search:'dune'}).path,'/search/movie');
  assert.equal(T().listQuery('series','week',{}).path,'/trending/tv/week');assert.equal(T().listQuery('series','upcoming',{}),null);
  {const u=T().listQuery('movie','upcoming',{}).params,today=new Date().toISOString().slice(0,10);assert.ok(u['primary_release_date.gte']>today);assert.ok(!('primary_release_date.lte' in u)||u['primary_release_date.lte']>u['primary_release_date.gte']);}
  assert.equal(T().listQuery('movie','top',{genre:'Nope'}),null);assert.equal(T().listQuery('movie','last-videos',{}),null);
});

test('a full series entry keeps IMDb episode ids, years, cast photos and trailers the app reads',{skip},()=>{
  const d={id:1396,name:'Breaking Bad',first_air_date:'2008-01-20',last_air_date:'2013-09-29',status:'Ended',poster_path:'/p.jpg',backdrop_path:'/b.jpg',vote_average:8.93,episode_run_time:[47],genres:[{name:'Drama'},{name:'Crime'}],
    credits:{cast:[{name:'Bryan Cranston',character:'Walter White',profile_path:'/c.jpg'}],crew:[{job:'Director',department:'Directing',name:'Vince Gilligan'}]},
    images:{logos:[{iso_639_1:'de',file_path:'/de.png'},{iso_639_1:'en',file_path:'/en.png'}]},videos:{results:[{site:'YouTube',type:'Teaser',key:'aaaaaaaaaaa'},{site:'YouTube',type:'Trailer',key:'HhesaQXLuRY'},{site:'Vimeo',type:'Trailer',key:'x'}]}};
  const m=C.cleanMeta(T().fullMeta('series',d,'tt0903747',[{episodes:[{season_number:1,episode_number:2,name:"Cat's in the Bag...",air_date:'2008-01-27',still_path:'/s.jpg'}]}]));
  assert.equal(m.id,'tt0903747');assert.equal(m.releaseInfo,'2008–2013');assert.equal(m.runtime,'47 min');assert.equal(m.imdbRating,'8.9');assert.equal(m.logo,'https://image.tmdb.org/t/p/w500/en.png');
  assert.deepEqual(m.cast,['Bryan Cranston']);assert.equal(m.trailers[0].ytId,'HhesaQXLuRY');
  assert.equal(m.videos[0].id,'tt0903747:1:2');assert.equal(m.videos[0].released,'2008-01-27T00:00:00.000Z');assert.equal(m.videos[0].thumbnail,'https://image.tmdb.org/t/p/w300/s.jpg');
});

test('a film lists the other films of its collection as tmdb ids, and a running series has an open year range',{skip},()=>{
  const film=T().fullMeta('movie',{id:120,title:'The Fellowship of the Ring',release_date:'2001-12-18',runtime:179},'tt0120737',[],[{id:120,title:'The Fellowship of the Ring'},{id:121,title:'The Two Towers'}]);
  assert.deepEqual(film.links,[{name:'The Two Towers',category:'Collection',url:'tmdb:121'}]);assert.equal(film.behaviorHints.defaultVideoId,'tt0120737');
  assert.equal(T().fullMeta('series',{id:1,name:'S',first_air_date:'2024-05-01',status:'Returning Series'},'tt1').releaseInfo,'2024–');
  const row=T().listItem('movie',{id:603,title:'The Matrix',release_date:'1999-03-31',genre_ids:[28,878],poster_path:'/m.jpg',vote_average:8.2},'tt0133093');
  assert.deepEqual(row.genres,['Action','Science Fiction']);assert.equal(row.releaseInfo,'1999');assert.equal(row.poster,'https://image.tmdb.org/t/p/w500/m.jpg');
});

const L=()=>require('../platforms/supabase/functions/catalog/titlovi.ts');
test('titlovi.com results become subtitle entries for the right episode, a season pack points at its episode',{skip},()=>{
  const v=L().video('tt0903747:2:7');assert.deepEqual(v,{imdb:'tt0903747',season:2,episode:7});assert.equal(L().video('tt1:x'),null);
  const out=L().items([{Id:1,Type:1,Lang:'Hrvatski',Season:2,Episode:7,Release:'Breaking.Bad.S02E07.720p.BluRay-DEMAND'},{Id:2,Type:1,Lang:'English',Season:2,Episode:0},{Id:3,Type:1,Lang:'Hrvatski',Season:2,Episode:8},{Id:4,Type:1,Lang:'Deutsch',Season:2,Episode:7},{Id:1,Type:1,Lang:'Hrvatski',Season:2,Episode:7}],v,'https://x.test/file');
  assert.deepEqual(out.map(s=>s.url),['https://x.test/file/1/1.srt','https://x.test/file/1/2/2/7.srt']);
  assert.equal(out[0].lang,'hrv');assert.equal(out[1].lang,'eng');assert.equal(out[1].episode,undefined);assert.equal(out[0].releaseName,'Breaking.Bad.S02E07.720p.BluRay-DEMAND');
  assert.deepEqual(L().fileRoute('/file/1/2/2/7.srt'),{type:1,id:2,season:2,episode:7});assert.equal(L().fileRoute('/file/1/../x.srt'),null);
});
test('the file inside an archive is the episode asked for, or the first subtitle',{skip},()=>{
  const names=['__MACOSX/x.srt','Show.S02E06.srt','Show.S02E07.720p.srt','Show.2x17.srt','readme.nfo'];
  assert.equal(L().pick(names,2,7),'Show.S02E07.720p.srt');assert.equal(L().pick(names,2,17),'Show.2x17.srt');assert.equal(L().pick(names,3,1),null);assert.equal(L().pick(['Show.S01E02.sub','Show.S01E02.srt'],1,2),'Show.S01E02.srt');
  assert.equal(L().pick(['a.nfo','Film.1999.srt']),'Film.1999.srt');assert.equal(L().pick(['a.nfo']),null);
});
test('only a file with cue times counts as a subtitle',{skip},()=>{
  const b=s=>new TextEncoder().encode(s);assert.equal(L().isSubtitle(b('Wrong parameters.')),false);const cue='1\r\n00:00:01,000 --> 00:00:02,000\r\nBok\r\n\r\n';assert.equal(L().isSubtitle(b(cue.repeat(40))),true);assert.equal(L().isSubtitle(b(cue)),false);assert.equal(L().isSubtitle(b(('1\r\n00:00:01,000 --> 00:00:09,000\r\nKoristiš plugin koji nije podržan. titlovi_titl_plugin_message\r\n\r\n').repeat(20))),false);
});
test('a Windows-1250 subtitle becomes UTF-8, a UTF-8 one loses only its BOM',{skip},()=>{
  const d=b=>new TextDecoder().decode(L().utf8(b));
  assert.equal(d(new Uint8Array([0x9a,0x9e,0xe8,0xe6,0xf0])),'šžčćđ');
  assert.equal(d(new Uint8Array([0xef,0xbb,0xbf,...new TextEncoder().encode('Đuro')])),'Đuro');
});
test("TMDB's recommendations travel with a title as row entries the app can show",{skip},()=>{
  const {fullMeta,listItem}=T(),pick=listItem('movie',{id:157336,title:'Interstellar',poster_path:'/i.jpg',release_date:'2014-11-05',genre_ids:[878]},'tt0816692');
  const m=fullMeta('movie',{id:27205,title:'Inception',release_date:'2010-07-15'},'tt1375666',[],[],[pick]);
  const shown=C.cleanMeta(m.app_extras.recommendations[0]);
  assert.equal(shown.id,'tt0816692');assert.equal(shown.name,'Interstellar');assert.deepEqual(shown.genres,['Science Fiction']);
  assert.deepEqual(fullMeta('movie',{id:1,title:'X'},'tt1').app_extras.recommendations,[]);
});

test('an Apple trailer is matched by title and year, plays before YouTube, and the app sees it as HLS',{skip},async()=>{
  const A=require('../platforms/supabase/functions/catalog/apple.ts'),at=y=>Date.UTC(y,5,1);
  const items=[{type:'MovieBundle',id:'b',title:'Dune',releaseDate:at(2021)},{type:'Movie',id:'old',title:'Dune',releaseDate:at(1984)},{type:'Movie',id:'new',title:'Dune',releaseDate:at(2021)}];
  assert.equal(A.pickMovie(items,'Dune',2021).id,'new');assert.equal(A.pickMovie(items,'Dune',1984).id,'old');assert.equal(A.pickMovie(items,'Dune',2000),null);
  const hls='https://play-edge.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/playlist.m3u8?id=1';
  assert.equal(A.trailerUrl({data:{content:{backgroundVideo:{assets:{hlsUrl:hls}}}}}),hls);
  assert.equal(A.trailerUrl({data:{playables:{p:{itunesMediaApiData:{movieClips:[{title:'Trailer',hlsUrl:hls}]}}}}}),hls);
  assert.equal(A.trailerUrl({data:{content:{backgroundVideo:{assets:{hlsUrl:'https://evil.test/x.m3u8'}}}}}),null);
  const meta=T().fullMeta('movie',{id:1,title:'Dune',release_date:'2021-09-15',videos:{results:[{site:'YouTube',type:'Trailer',key:'abcdefghijk'}]}},'tt1160419',[],[],[],hls);
  const sources=C.trailerSources(meta);assert.equal(sources[0].kind,'video');assert.equal(sources[0].url,hls);assert.ok(sources.some(s=>s.kind==='youtube'));
  assert.equal(C.playbackPlan(sources[0],{},'https:').hls,true);
  assert.equal(await A.appleTrailer('',2021),null);
});

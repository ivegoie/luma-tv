/* Recommendations use watched titles and configured catalogs. No separate profile service. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'));else root.LumaRecommendations=factory(root.LumaCore);}(typeof window!=='undefined'?window:this,function(C){
  'use strict';
  var labels={action:'Akcija',adventure:'Avantura',animation:'Animacija',biography:'Biografski',comedy:'Komedija',crime:'Kriminalistički',documentary:'Dokumentarci',drama:'Drama',family:'Obiteljski',fantasy:'Fantazija',history:'Povijesni',horror:'Horor',music:'Glazbeni',musical:'Mjuzikli',mystery:'Misterij',news:'Vijesti',realitytv:'Reality',romance:'Romantika',scifi:'Znanstvena fantastika',short:'Kratki filmovi',sport:'Sport',thriller:'Trileri',war:'Ratni',western:'Vesterni',kids:'Dječji',reality:'Reality',talkshow:'Talk show',gameshow:'Kvizovi',filmnoir:'Film noir',tvmovie:'TV film',soap:'Sapunice',actionadventure:'Akcija i avantura',warpolitics:'Rat i politika',anime:'Anime',adult:'Za odrasle'};
  var ALIAS={action:'actionadventure',war:'warpolitics'}; // TMDB names these genres differently for series
  function genreKey(value){var k=String(value||'').toLowerCase().replace(/[^a-z0-9čćžšđ]/g,'');return k==='sciencefiction'||k==='scififantasy'?'scifi':k;}
  function genres(meta){return (meta&&meta.genres||[]).map(genreKey).filter(Boolean);}
  function genreLabel(value){return labels[genreKey(value)]||String(value);}
  function year(meta){var match=String(meta.releaseInfo||'').match(/(?:19|20)\d{2}/);return match?Number(match[0]):0;}
  function create(options){var metadata=Object.create(null),store=options.store,cleaned=new WeakMap();
    // A row keeps its title objects between builds, so each is cleaned once (cleanMeta checks every image address, the costliest step of a build).
    function clean(raw){var m=cleaned.get(raw);if(m===undefined){m=C.cleanMeta(raw);cleaned.set(raw,m);}return m;}
    function enrich(meta){var m=C.cleanMeta(meta);if(!m)return;var keys=Object.keys(metadata);if(keys.length>=100&&!metadata[C.key(m)])delete metadata[keys[0]];metadata[C.key(m)]=m;}
    // skip(meta): titles this page has no place for (cartoons outside Djeca). They are left out of every row and do not shape the viewer's taste there.
    // more: genre key -> titles the viewer asked for beyond a genre row's first 200 (Učitaj još).
    function build(rows,watched,type,opinions,skip,more){opinions=opinions||{};more=more||{};
      var pool=[],byKey=Object.create(null),seen=Object.create(null),profile=Object.create(null),types=Object.create(null),frequency=Object.create(null),currentYear=new Date().getFullYear();
      rows.forEach(function(row){(row.items||[]).forEach(function(raw){var m=metadata[C.key(raw)]||raw;if(!m||m._sample||['movie','series'].indexOf(m.type)<0)return;var key=C.key(m),old=byKey[key];if(old){if(!old.genres.length&&m.genres.length)old.genres=m.genres.slice();if(!old.background&&m.background)old.background=m.background;return;}if(pool.length>=5000)return;m=clean(m);if(skip&&skip(m))return;byKey[key]=m;pool.push(m);});});
      var seeds=[];(watched||[]).slice().sort(function(a,b){return (Number(b.at)||0)-(Number(a.at)||0);}).forEach(function(entry){if(!entry.meta||entry.meta._sample||entry.meta.id==='custom-direct')return;var key=C.key(entry.meta);if(seen[key])return;seen[key]=true;var m=metadata[key]||byKey[key]||entry.meta;if(skip&&skip(m))return;seeds.push({meta:m,at:entry.at});});seeds=seeds.slice(0,30);
      seeds.forEach(function(seed,i){var weight=1/(1+i*.2);genres(seed.meta).forEach(function(k){profile[k]=(profile[k]||0)+weight;});types[seed.meta.type]=(types[seed.meta.type]||0)+weight;});
      Object.keys(opinions).forEach(function(key){var vote=opinions[key];if(!vote||vote.value!==1||!vote.meta)return;var meta=metadata[key]||byKey[key]||vote.meta;if(skip&&skip(meta))return;genres(meta).forEach(function(k){profile[k]=(profile[k]||0)+1.8;});types[meta.type]=(types[meta.type]||0)+.8;});
      pool.forEach(function(m){genres(m).forEach(function(k){frequency[k]=(frequency[k]||0)+1;});});
      function eligible(m){return (!type||m.type===type)&&year(m)<=currentYear&&!(opinions[C.key(m)]&&opinions[C.key(m)].value===-1);}
      var scores=new Map(); // sorts ask for a title's score at every comparison; it cannot change within one build
      function score(m){var value=scores.get(m);if(value!==undefined)return value;value=0;genres(m).forEach(function(k){value+=(profile[k]||0)*8/Math.sqrt(frequency[k]||1);});value+=(types[m.type]||0)*.15+(parseFloat(m.imdbRating)||0)*.07;scores.set(m,value);return value;}
      var available=pool.filter(eligible),unwatched=available.filter(function(m){return !seen[C.key(m)];}),recommended=unwatched.slice().sort(function(a,b){return score(b)-score(a);});
      var popular=[];rows.filter(function(row){return !row._discoveryGenre&&/^(top|popular|trending)$/i.test(row.catalog&&row.catalog.id||'');}).forEach(function(row){popular=popular.concat(row.items||[]);});popular=C.uniqueMetas(popular).filter(eligible);if(!popular.length)popular=available.slice();
      if(!Object.keys(profile).length){var order=Object.create(null);popular.forEach(function(m,i){order[C.key(m)]=i;});recommended.sort(function(a,b){return (order[C.key(a)]==null?9999:order[C.key(a)])-(order[C.key(b)]==null?9999:order[C.key(b)]);});}
      var because=[];seeds.some(function(seed){var wanted=genres(seed.meta);if(!wanted.length)return false;var items=unwatched.filter(function(m){return genres(m).some(function(k){return wanted.indexOf(k)>=0;});}).sort(function(a,b){function related(m){return genres(m).filter(function(k){return wanted.indexOf(k)>=0;}).length+(m.type===seed.meta.type ? 0.3 : 0)+score(m)*.1;}return related(b)-related(a);});if(items.length>=3)because.push({title:'Jer si gledao '+seed.meta.name,items:items,id:'because-'+because.length});return because.length>=2;});
      var grouped=Object.create(null),names=Object.create(null);available.forEach(function(m){(m.genres||[]).forEach(function(label){var key=genreKey(label);if(!key)return;if(!grouped[key]){grouped[key]=[];names[key]=label;}grouped[key].push(m);});});
      // A title is offered in one row only. Rows are filled top to bottom in the order the pages show them (recommended, "because you
      // watched", new, popular, then genres by the viewer's taste), each taking what the rows above left; a row too thin to show gives its titles back.
      // Three screens' worth (18) in the rows above the genres, so they do not empty them (an empty genre row never shows, so never loads its catalogue); a genre row has its own catalogue pages behind it (app.js prepareDiscovery) and takes up to 200.
      // Genre rows share titles among themselves (an action thriller is in both): taking turns left the later genres four titles or none.
      var taken=Object.create(null);function claim(list,limit,least,share){var out=[];for(var i=0;i<list.length&&out.length<limit;i++){if(!taken[C.key(list[i])])out.push(list[i]);}if(out.length<(least||1))return [];if(!share)out.forEach(function(m){taken[C.key(m)]=true;});return out;}
      var recommendedRow=claim(recommended,18);because=because.map(function(row){row.items=claim(row.items,12,3);return row;}).filter(function(row){return row.items.length;});
      // Novo and Popularno draw on the same few catalogues as the rows above, and early on only a page or two of them has loaded: when fewer
      // than twelve titles are left for them, they show their own best ones again rather than a row of two.
      var freshList=available.filter(function(m){return year(m)>0;}).sort(function(a,b){return year(b)-year(a)||(parseFloat(b.imdbRating)||0)-(parseFloat(a.imdbRating)||0);});
      var freshRow=claim(freshList,18,12);if(!freshRow.length)freshRow=freshList.slice(0,18);var popularRow=claim(popular,18,12);if(!popularRow.length)popularRow=popular.slice(0,18);
      var genreRows=[],lead=Object.create(null);Object.keys(grouped).filter(function(k){return grouped[k].length>=3;}).sort(function(a,b){return (profile[b]||0)-(profile[a]||0)||grouped[b].length-grouped[a].length;}).forEach(function(k){if(genreRows.length>=20)return;var items=claim(grouped[k].slice().sort(function(a,b){return score(b)-score(a);}),200+(more[k]||0),8,true);
        // The rows stand one under another, so a title already leading an earlier genre row moves back in this one instead of opening it too.
        items=items.filter(function(m){return !lead[C.key(m)];}).concat(items.filter(function(m){return lead[C.key(m)];}));items.slice(0,8).forEach(function(m){lead[C.key(m)]=true;});if(items.length)genreRows.push({id:'genre-'+k,genre:k,title:genreLabel(names[k]),items:items});});
      return {pool:available,recommended:recommendedRow,because:because,fresh:freshRow,popular:popularRow,genres:genreRows,seeds:seeds,preferredGenres:Object.keys(profile).sort(function(a,b){return profile[b]-profile[a];})};
    }
    function pickHero(items,scope){var candidates=C.uniqueMetas(items).filter(function(m){return !m._sample&&(m.background||m.poster);}).slice(0,80);if(!candidates.length)return null;var key='hero-seen:'+scope,previous=store.read(key,[]);if(!Array.isArray(previous))previous=[];previous=previous.filter(function(v){return typeof v==='string';}).slice(-40);var last=previous[previous.length-1],fresh=candidates.filter(function(m){return previous.indexOf(C.key(m))<0;});
      if(!fresh.length){fresh=candidates.filter(function(m){return C.key(m)!==last;});previous=last?[last]:[];}if(!fresh.length)fresh=candidates;var selected=fresh[Math.floor(Math.random()*Math.min(fresh.length,24))];previous.push(C.key(selected));store.write(key,previous.slice(-40));return selected;
    }
    function genreJobs(addons,model,options){options=options||{};var limit=options.limit||8;var preferred=model.preferredGenres.concat(['action','comedy','drama','scifi','thriller','animation','horror','documentary']),wanted=[];preferred.forEach(function(k){if(wanted.indexOf(k)<0)wanted.push(k);});var catalogs=[];
      addons.slice().sort(function(a,b){return Number(b.manifest.id==='luma.catalog')-Number(a.manifest.id==='luma.catalog');}).forEach(function(addon){(addon.manifest.catalogs||[]).forEach(function(catalog){var field=C.extras(catalog).filter(function(e){return e.name==='genre'&&Array.isArray(e.options)&&e.options.length;})[0],args=C.catalogArgs(catalog);if(field&&args!==null&&['movie','series'].indexOf(catalog.type)>=0)catalogs.push({addon:addon,catalog:catalog,args:args,field:field});});});
      if(options.genre)wanted=[options.genre];var jobs=[],urls=Object.create(null);wanted.some(function(k){['movie','series'].forEach(function(type){if(jobs.length>=limit)return;function fits(v){var g=genreKey(v);return g===k||ALIAS[k]===g;}var choice=catalogs.filter(function(row){return row.catalog.type===type&&row.field.options.some(fits);})[0];if(!choice)return;var option=choice.field.options.filter(fits)[0],extra=Object.assign({},choice.args,{genre:option}),url=C.resourceURL(choice.addon.url,'catalog',type,choice.catalog.id,extra);if(urls[url])return;urls[url]=true;jobs.push({addon:choice.addon,catalog:choice.catalog,extra:extra,url:url,_discoveryGenre:k});});return jobs.length>=limit;});return jobs;
    }
    return {enrich:enrich,build:build,pickHero:pickHero,genreJobs:genreJobs};
  }
  // The episode right after the last watched one, when it came out in the last `days` days; null otherwise.
  function newEpisode(videos,lastId,now,days){var list=(videos||[]).filter(function(v){return v&&v.season>0&&v.released;}).sort(function(a,b){return a.season-b.season||a.episode-b.episode;}),at=-1;list.forEach(function(v,i){if(v.id===lastId)at=i;});if(at<0)return null;
    var next=list[at+1],t=next?Date.parse(next.released):NaN;return t<=now&&t>=now-(days||45)*864e5?next:null;} // a viewer who is seasons behind is not waiting for news
  // Minutes from a running time as catalogues write it: "97 min", "1h 37min", "2h".
  function runtimeMinutes(value){var text=String(value||''),h=text.match(/(\d+)\s*h/i),m=text.match(/(\d+)\s*min/i);return (h?Number(h[1])*60:0)+(m?Number(m[1]):0);}
  // The episode right after the last watched one, when it is due within `days` days.
  function comingEpisode(videos,lastId,now,days){var list=(videos||[]).filter(function(v){return v&&v.season>0&&v.released;}).sort(function(a,b){return a.season-b.season||a.episode-b.episode;}),at=-1;list.forEach(function(v,i){if(v.id===lastId)at=i;});var next=at<0?null:list[at+1],t=next?Date.parse(next.released):NaN;return t>now&&t<=now+(days||60)*864e5?next:null;}
  // Titles from `pool` closest to `meta`: shared genres and cast count for, distance in years counts against.
  function similar(meta,pool,limit){var mine=genres(meta),cast=(meta.cast||[]).map(function(n){return String(n).toLowerCase();}),seen=Object.create(null),at=year(meta);seen[C.key(meta)]=true;
    return (pool||[]).map(function(m){if(!m||seen[C.key(m)])return null;seen[C.key(m)]=true;var g=genres(m).filter(function(k){return mine.indexOf(k)>=0;}).length;if(!g)return null;
      var c=(m.cast||[]).filter(function(n){return cast.indexOf(String(n).toLowerCase())>=0;}).length,y=year(m);return {meta:m,score:g*3+c*4-(at&&y?Math.abs(at-y)/8:1)};}).filter(Boolean).sort(function(a,b){return b.score-a.score;}).slice(0,limit||12).map(function(e){return e.meta;});}
  // What one calendar year of watching adds up to. `entries` are history records: {meta,at,time,duration,done}.
  function yearStats(entries,yearNumber){var titles=Object.create(null),seconds=0;(entries||[]).forEach(function(h){if(!h||!h.meta||h.meta._sample||h.manual||new Date(h.at).getFullYear()!==yearNumber)return;var s=Math.max(0,Number(h.done?h.duration||h.time:h.time)||0),key=C.key(h.meta);seconds+=s;if(!titles[key])titles[key]={meta:h.meta,seconds:0};titles[key].seconds+=s;});
    var list=Object.keys(titles).map(function(k){return titles[k];}).sort(function(a,b){return b.seconds-a.seconds;});
    function most(values,least){var count=Object.create(null),best='';values.forEach(function(v){count[v]=(count[v]||0)+1;if(!best||count[v]>count[best])best=v;});return best&&count[best]>=least?best:'';}
    var genreKeys=[],people=[];list.forEach(function(e){genres(e.meta).forEach(function(k){genreKeys.push(k);});(e.meta.cast||[]).slice(0,4).forEach(function(n){people.push(String(n));});});var top=most(genreKeys,1);
    return {titles:list.length,films:list.filter(function(e){return e.meta.type==='movie';}).length,series:list.filter(function(e){return e.meta.type==='series';}).length,hours:Math.round(seconds/3600),genre:top?genreLabel(top):'',actor:most(people,2),top:list.slice(0,6).map(function(e){return e.meta;})};}
  // One film for several viewers. Each names the genres they want and the ones they refuse tonight. A film anyone refuses is out; the rest
  // come back with how many viewers they suit, those that suit everyone first and the better rated first within that.
  function together(pool,viewers){var seen=Object.create(null);
    return (pool||[]).map(function(m){var keys=(m.genres||m.genre||[]).map(genreKey),key=C.key(m);if(seen[key]||viewers.some(function(v){return (v.veto||[]).some(function(k){return keys.indexOf(k)>=0;});}))return null;seen[key]=true;
      var fits=viewers.filter(function(v){return (v.want||[]).some(function(k){return keys.indexOf(k)>=0;});}).length;return fits?{meta:m,fits:fits,rating:parseFloat(m.imdbRating)||6}:null;})
      .filter(Boolean).sort(function(a,b){return b.fits-a.fits||b.rating-a.rating;});}
  return {create:create,genreKey:genreKey,genreLabel:genreLabel,runtimeMinutes:runtimeMinutes,newEpisode:newEpisode,comingEpisode:comingEpisode,similar:similar,yearStats:yearStats,together:together};
}));

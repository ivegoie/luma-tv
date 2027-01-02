/* Search verifies title or cast matches; unrelated popular rows stay excluded. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'));else root.LumaSearch=factory(root.LumaCore);}(typeof window!=='undefined'?window:this,function(C){
  'use strict';
  function normalize(value){var s=String(value||'').toLowerCase().replace(/đ/g,'d');if(s.normalize)s=s.normalize('NFKD');return s.replace(/[\u0300-\u036f]/g,'').replace(/['’]/g,'').replace(/[^a-z0-9\u00c0-\u02ff\u0370-\u052f\u0590-\u06ff\u0900-\u1fff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g,' ').trim().replace(/\s+/g,' ');}
  function distance(a,b,limit){if(Math.abs(a.length-b.length)>limit)return limit+1;var previous=[],i,j;for(j=0;j<=b.length;j++)previous[j]=j;for(i=1;i<=a.length;i++){var next=[i],least=i;for(j=1;j<=b.length;j++){next[j]=Math.min(next[j-1]+1,previous[j]+1,previous[j-1]+Number(a[i-1]!==b[j-1]));least=Math.min(least,next[j]);}if(least>limit)return limit+1;previous=next;}return previous[b.length];}
  var STOP=/^(the|a|an|of|and|or|in|on|to)$/;
  // "Fast & Furious" and "The Fast and the Furious" are the title people mean by "fast and furious": compare without the filler words.
  function core(text){var kept=text.split(' ').filter(function(p){return !STOP.test(p);});return kept.length?kept.join(' '):text;}
  function score(meta,query){var q=normalize(query),year='',parts=q.split(' ');if(parts.length>1){var years=parts.filter(function(p){return /^(18|19|20)\d{2}$/.test(p);});
      // "Blade Runner 2049", "Wonder Woman 1984": a number that is part of the title is not a year filter
      var inTitle=years.length===1&&[meta.name,meta.originalTitle,meta.original_name].concat(Array.isArray(meta.aliases)?meta.aliases:[]).some(function(n){return (' '+normalize(n)+' ').indexOf(' '+years[0]+' ')>=0;});
      if(years.length===1&&!inTitle){year=years[0];q=parts.filter(function(p){return p!==year;}).join(' ');}}
    if(!q)return 0;var qc=core(q),release=String(meta.releaseInfo||meta.year||'');if(year&&release&&release.indexOf(year)<0)return 0;
    var names=[meta.name,meta.originalTitle,meta.original_name].concat(Array.isArray(meta.aliases)?meta.aliases:[]),best=0;
    names.slice(0,12).forEach(function(name){var n=normalize(name);if(!n)return;var nc=core(n);if(n===q||nc===qc){best=Math.max(best,10000);return;}if(n.indexOf(q+' ')===0||nc.indexOf(qc+' ')===0){best=Math.max(best,8500);return;}
      var tokens=q.split(' ').filter(function(p){return !/^(the|a|an|of|and|or|in|on|to)$/.test(p);});if(!tokens.length)tokens=q.split(' ');var words=n.split(' '),all=tokens.every(function(t){return words.some(function(w){return w===t||t.length>=3&&w.indexOf(t)===0;});});
      if(all){best=Math.max(best,6000-Math.max(0,words.length-tokens.length)*10);return;}
      if(q.length>=4&&q.length<=100&&n.length<=100&&distance(q,n,q.length>=8?2:1)<=(q.length>=8?2:1)){best=Math.max(best,4000);return;}
      // A title sharing only some of the words still belongs when the catalog returned it for this query: "Furious 7", "Fast Five".
      var hits=tokens.filter(function(t){return t.length>=3&&words.some(function(w){return w===t||w.indexOf(t)===0;});}).length;if(tokens.length>1&&hits)best=Math.max(best,2000+Math.round(1500*hits/tokens.length));
    });
    if(q.length>=3&&q.length<=120)C.castNames(meta).forEach(function(name){var n=normalize(name),tokens=q.split(' '),words=n.split(' ');if(n===q){best=Math.max(best,9000);return;}if(tokens.every(function(t){return words.some(function(w){return w===t||t.length>=3&&w.indexOf(t)===0;});}))best=Math.max(best,tokens.length>1?8800:7800);});
    return best+(best&&year&&release.indexOf(year)>=0?100:0);
  }
  // The catalog's own order carries popularity, which a title comparison cannot know, so it leads. The one exception:
  // the best exact title of each type is pinned first, so typing a full name always finds that film.
  function rank(rows,query){var items=[],seen=Object.create(null),pinned=Object.create(null);
    rows.forEach(function(row){var place=0;(row.items||[]).forEach(function(meta){var value=score(meta,query);if(!value)return;var listed=row.place&&row.place[meta.id],at=listed==null?place++:listed,key=C.key(meta),previous=seen[key];
      if(previous){previous.place=Math.min(previous.place,at);if(value>previous.score||value===previous.score&&!previous.meta.poster&&meta.poster){previous.meta=meta;previous.score=value;}return;}
      var item={meta:meta,score:value,place:at,order:items.length};seen[key]=item;items.push(item);});});
    function byPlace(a,b){return a.place-b.place||b.score-a.score||a.order-b.order;}
    items.sort(byPlace).forEach(function(i){if(i.score>=10000&&!pinned[i.meta.type]){pinned[i.meta.type]=true;i.pin=true;}});
    return items.sort(function(a,b){return Number(!!b.pin)-Number(!!a.pin)||byPlace(a,b);}).slice(0,120).map(function(i){return i.meta;});}
  function jobs(addons,query){var buckets=addons.slice().sort(function(a,b){return Number(b.manifest.id==='luma.catalog')-Number(a.manifest.id==='luma.catalog');}).map(function(a){var seen=Object.create(null),rows=[];(a.manifest.catalogs||[]).forEach(function(c){var extra=C.catalogArgs(c,query);if(extra===null||!C.supports(a.manifest,'catalog',c.type,c.id))return;var key=c.type+':'+c.id;if(seen[key])return;seen[key]=true;rows.push({addon:a,catalog:c,extra:extra});});return rows;});var out=[],round=0;while(out.length<24&&buckets.some(function(b){return b.length>round;})){buckets.forEach(function(b){if(out.length<24&&b[round])out.push(b[round]);});round++;}return out;}
  function createCastSearch(options){
    var queue=[],seen=Object.create(null),active=0,requests=0,timer=null,limit=options.limit||24,concurrency=options.concurrency||2;
    function valid(){return !options.valid||options.valid();}
    function changed(){if(valid()&&options.changed)options.changed();}
    function pump(){
      timer=null;if(!valid()){queue=[];return;}
      queue.sort(function(a,b){return a.priority-b.priority;});
      while(queue.length&&active<concurrency&&requests<limit){
        var item=queue.shift();active++;
        (function(candidate){
          function next(index){
            if(!valid()||requests>=limit||index>=candidate.urls.length)return Promise.resolve();
            requests++;
            return Promise.resolve().then(function(){return options.get(candidate.urls[index]);}).then(function(data){
              if(!valid())return;var raw=data&&data.meta,m=C.cleanMeta(raw,candidate.row.addon.url);
              if(!m||m.id!==candidate.meta.id||m.type!==candidate.meta.type)return next(index+1);
              if(score(m,options.query)>0){if(!m.poster)m.poster=candidate.meta.poster;if(!m.background)m.background=candidate.meta.background;candidate.row.items.push(m);return;}
              if(!m.cast.length)return next(index+1);
            },function(){return next(index+1);});
          }
          next(0).then(function(){active--;pump();changed();});
        }(item));
      }
      if(requests>=limit)queue=[];
    }
    return {
      add:function(row,raw){
        if(!valid()||normalize(options.query).length<3||normalize(options.query).length>120)return;
        C.uniqueMetas(raw,row.addon.url).forEach(function(meta){
          if(['movie','series'].indexOf(meta.type)<0||score(meta,options.query)>0||meta.cast.length||seen[C.key(meta)]||queue.length>=48||requests>=limit)return;
          var urls=options.providers(meta,row).slice(0,2);if(!urls.length)return;
          seen[C.key(meta)]=true;queue.push({meta:meta,row:row,urls:urls,priority:row.addon.manifest.id==='luma.catalog'?0:1});
        });
        if(queue.length&&timer===null)timer=setTimeout(pump,0);
      },
      pending:function(){return active+queue.length;}
    };
  }
  function debounce(options){var timer=null,value='',set=options.setTimeout||setTimeout,clear=options.clearTimeout||clearTimeout;function cancel(){clear(timer);timer=null;}return {input:function(query){cancel();value=query;if(query)timer=set(function(){timer=null;options.submit(value);},options.delay||5000);},flush:function(query){cancel();value=query;options.submit(value);},pending:function(){return timer!=null;},cancel:cancel};}
  return {normalize:normalize,score:score,rank:rank,jobs:jobs,createCastSearch:createCastSearch,debounce:debounce};
}));

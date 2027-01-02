/* Device preferences are isolated by profile. Stream URLs are never persisted. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'));else root.LumaExperience=factory(root.LumaCore);}(typeof window!=='undefined'?window:this,function(C){
  'use strict';
  function quality(stream){var text=[stream.name,stream.description,stream.title,stream.behaviorHints&&stream.behaviorHints.filename].join(' ').slice(0,4000);if(/4320|\b8k\b/i.test(text))return 4320;if(/2160|\b4k\b|\buhd\b/i.test(text))return 2160;if(/1080/i.test(text))return 1080;if(/720/i.test(text))return 720;if(/480/i.test(text))return 480;return 0;}
  // Release labels are hints, not proof of the tracks inside the file. Never block manual selection.
  function audioCodecs(stream){var text=[stream.name,stream.title,stream.description,stream.behaviorHints&&stream.behaviorHints.filename].join(' ').slice(0,4000),out=[];
    if(/\b(?:true[ ._-]?hd|mlpa)\b/i.test(text))out.push('mlpa');
    if(/\bdts(?:[ ._-]?(?:hd|ma|x))?\b/i.test(text))out.push(/\bdts[ ._-]?hd\b/i.test(text)?'dtsl':'dtsc');
    if(/\b(?:e[ ._-]?ac[ ._-]?3|ddp)(?=\W|\d|$)|\bdd\+|\bdolby[ ._-]?digital[ ._-]?plus\b/i.test(text))out.push('ec-3');
    else if(/\b(?:ac[ ._-]?3|dd)(?=\W|\d|$)|\bdolby[ ._-]?digital\b/i.test(text))out.push('ac-3');
    if(/\b(?:he[ ._-]?)?aac(?=\W|\d|$)|\bmp4a\.40\./i.test(text))out.push(/\bhe[ ._-]?aac\b/i.test(text)?'mp4a.40.5':'mp4a.40.2');
    if(/\bopus\b/i.test(text))out.push('opus');if(/\bflac\b/i.test(text))out.push('flac');return out;}
  function language(value){
    var v=String(value||'').toLowerCase().trim().replace(/_/g,'-'),aliases={eng:'en',english:'en',hrv:'hr',cro:'hr',croatian:'hr',hrvatski:'hr',srp:'sr',serbian:'sr',srpski:'sr',bos:'bs',bosnian:'bs',bosanski:'bs',rus:'ru',russian:'ru',jpn:'ja',japanese:'ja',kor:'ko',korean:'ko',fre:'fr',fra:'fr',french:'fr',ger:'de',deu:'de',german:'de',spa:'es',spanish:'es',ita:'it',italian:'it',por:'pt',portuguese:'pt',hin:'hi',hindi:'hi',chi:'zh',zho:'zh',chinese:'zh',ara:'ar',arabic:'ar',tur:'tr',turkish:'tr',pol:'pl',polish:'pl',ukr:'uk',ukrainian:'uk',swe:'sv',swedish:'sv',dan:'da',danish:'da',nor:'no',norwegian:'no',dut:'nl',nld:'nl',dutch:'nl',tha:'th',thai:'th',ind:'id',indonesian:'id'};
    v=v.split(/[,;/]/)[0].trim();return aliases[v]||(/^[a-z]{2}(?:-[a-z]{2})?$/.test(v)?v.slice(0,2):'');
  }
  var NAMES={hr:'Hrvatski',en:'Engleski',sr:'Srpski',bs:'Bosanski',sl:'Slovenski',mk:'Makedonski',de:'Njemački',fr:'Francuski',it:'Talijanski',es:'Španjolski',pt:'Portugalski',ru:'Ruski',uk:'Ukrajinski',pl:'Poljski',cs:'Češki',sk:'Slovački',hu:'Mađarski',ro:'Rumunjski',bg:'Bugarski',el:'Grčki',tr:'Turski',ar:'Arapski',he:'Hebrejski',hi:'Hindski',ja:'Japanski',ko:'Korejski',zh:'Kineski',nl:'Nizozemski',sv:'Švedski',no:'Norveški',da:'Danski',fi:'Finski',sq:'Albanski',th:'Tajlandski',vi:'Vijetnamski',id:'Indonezijski'};
  // Full Croatian name for a track's language code ("AR" -> "Arapski"). The table covers TVs without Intl.DisplayNames.
  function languageName(value){var raw=String(value||'').trim().toLowerCase(),code=language(raw)||(/^[a-z]{3}$/.test(raw)?raw:'');if(!code)return '';if(NAMES[code])return NAMES[code];
    try{var name=new Intl.DisplayNames(['hr'],{type:'language'}).of(code);if(name&&name.toLowerCase()!==code)return name.charAt(0).toUpperCase()+name.slice(1);}catch(_){}return '';}
  function originalLanguage(meta){return language(meta&&(meta.originalLanguage||meta.original_language||meta.language));}
  function streamText(stream){return [stream.name,stream.title,stream.description,stream.behaviorHints&&stream.behaviorHints.filename].join('\n').slice(0,6000);}
  function audioLanguages(stream){
    var out=[],h=stream.behaviorHints||{};function add(value){var l=language(value);if(l&&out.indexOf(l)<0)out.push(l);}
    [].concat(stream.audioLanguages||[],stream.language||[],h.audioLanguages||[]).slice(0,20).forEach(add);
    var text=streamText(stream).split('\n').filter(function(line){return !/\b(?:subtitles?|subs|titlovi)\s*[:：]|💬/i.test(line);}).join('\n');
    var hints={en:/\b(?:ENG|English)\b|🇬🇧|🇺🇸/i,ru:/\b(?:RUS|Russian)\b|🇷🇺|русский|русская|русское/i,ja:/\b(?:JPN|Japanese)\b|🇯🇵/i,ko:/\b(?:KOR|Korean)\b|🇰🇷/i,fr:/\b(?:FRE|FRA|French)\b|🇫🇷/i,de:/\b(?:GER|DEU|German)\b|🇩🇪/i,es:/\b(?:SPA|Spanish|Castellano|Latino)\b|🇪🇸/i,it:/\b(?:ITA|Italian)\b|🇮🇹/i,pt:/\b(?:POR|Portuguese|Dublado)\b|🇵🇹|🇧🇷/i,hi:/\b(?:HIN|Hindi)\b|🇮🇳/i,zh:/\b(?:CHI|ZHO|Chinese|Mandarin)\b|🇨🇳/i,hr:/\b(?:HRV|Croatian|Hrvatski|sinkroniz\w*|HR[ ._-]?(?:Sync|Sink|Dub))\b|🇭🇷/i,sr:/\b(?:SRP|Serbian|srpski|sinhroniz\w*)\b|🇷🇸/i,bs:/\b(?:BOS|Bosnian|bosanski)\b|🇧🇦/i,pl:/\b(?:POL|Polish)\b|🇵🇱/i,tr:/\b(?:TUR|Turkish)\b|🇹🇷/i,uk:/\b(?:UKR|Ukrainian)\b|🇺🇦/i};
    Object.keys(hints).forEach(function(l){if(hints[l].test(text))add(l);});
    // Source lists put the Croatian flag on Serbian and Bosnian dubs too ("crtani.film.srpski.sink"); the name decides.
    if((out.indexOf('sr')>=0||out.indexOf('bs')>=0)&&!/\b(?:HRV|Croatian|hrvatski)\b/i.test(text))out=out.filter(function(l){return l!=='hr';});
    var tokens=text.match(/(?:^|[.\[\](+ /_-])(?:EN|RU|JA|KO|FR|DE|ES|PT|HI|ZH|PL|TR)(?=$|[.\[\]) +/_-])/g)||[]; // no bare HR (DTS-HR audio or a release group), UK (The.Office.UK) or IT (The.IT.Crowd): titles, not languages
    tokens.forEach(function(token){add(token.replace(/[^A-Z]/g,''));});return out;
  }
  // Which of the wanted languages a file is really dubbed in. A flag alone is not proof: source lists also flag subtitle languages
  // ("HR-sub") and the tracks of multi-language packs. The name has to say it is a dub ("hrvatski.sink", "HR.Sync", "sinhronizovano").
  function dubbedIn(stream,wanted){var text=streamText(stream),langs=audioLanguages(stream),own=langs.filter(function(l){return wanted.indexOf(l)>=0;});
    if(!own.length||!/sin[kh]roniz|\bsink\b|\bsync\b|\bdub(?:bed)?\b/i.test(text))return [];
    var named=/(?:hrvatski|srpski|bosanski|\bhrv|\bsrp|\bbos|\bHR|\bSR|\bBS)[ ._-]?(?:sink|sync|sin[kh]roniz\w*|dub)|sin[kh]roniz\w*[ ._-]?(?:na[ ._-]?)?(?:hrvatski|srpski|bosanski)/i.test(text);
    return named||own.length===langs.length?own:[];}
  function sourceIssue(stream,options){
    options=options||{};var text=streamText(stream),langs=audioLanguages(stream),wanted=options.audioLanguage==='en'?'en':originalLanguage(options.meta),original=/\b(?:original[ ._-]?audio|original|orig|OV)\b/i.test(text),dubbed=/\b(?:dubbed|dubbing|dub|dublado|MVO|DVO|AVO)\b|дубляж|дублирован|озвуч/i.test(text);
    if(/\b(?:HDCAM|CAMRIP|TELESYNC|HDTS|TSRIP|SCREENER|DVDSCR)\b/i.test(text))return 'Snimka iz kina';
    if(options.dub&&dubbedIn(stream,[].concat(options.dub)).length)return ''; // the dub the viewer asked for is not "another language"
    if(wanted&&langs.length&&langs.indexOf(wanted)<0&&!original)return 'Drugi jezik zvuka';
    if(!wanted&&dubbed&&!original)return 'Sinkronizirani zvuk';return '';
  }
  function compatibilityIssue(stream,options){if(!options||options.compatibility===false||!options.canPlay)return '';function supported(type){try{var v=options.canPlay(type);return v===true||v==='maybe'||v==='probably';}catch(_){return false;}}var codecs=audioCodecs(stream),text=streamText(stream);if(codecs.length&&!codecs.some(function(c){return supported('audio/mp4; codecs="'+c+'"')||c==='opus'&&supported('audio/webm; codecs="opus"')||c==='flac'&&supported('audio/flac');}))return 'Zvuk možda nije podržan';if(/\b(?:hevc|h[ ._-]?265|x265)\b/i.test(text)&&!supported('video/mp4; codecs="hvc1.1.6.L153.B0"')&&!supported('video/mp4; codecs="hev1.1.6.L153.B0"'))return 'Video možda nije podržan';if(/\bav1\b/i.test(text)&&!supported('video/mp4; codecs="av01.0.08M.08"'))return 'Video možda nije podržan';return '';}
  function sizeBytes(stream){var n=Number(stream.behaviorHints&&stream.behaviorHints.videoSize);if(isFinite(n)&&n>0)return n;var m=/(\d+(?:[.,]\d+)?)\s*(GiB|GB|MiB|MB)\b/i.exec(streamText(stream));return m?Number(m[1].replace(',','.'))*Math.pow(1024,/^G/i.test(m[2])?3:2):0;}
  // What a person picks a source by, in plain words, instead of the addon's raw lines with emoji and flags.
  function sourceLabel(stream){var text=streamText(stream),q=quality(stream),gb=sizeBytes(stream)/Math.pow(1024,3),names={mlpa:'Dolby TrueHD',dtsl:'DTS-HD',dtsc:'DTS','ec-3':'Dolby Digital+','ac-3':'Dolby Digital','mp4a.40.2':'AAC','mp4a.40.5':'AAC',opus:'Opus'},audio=audioCodecs(stream).map(function(c){return names[c];}).filter(Boolean)[0]||'',ch=/(?:^|[^\d.])([2-7]\.1)(?!\d)/.exec(text),name=String(stream.name||'');
    var title=(q===4320?'8K':q===2160?'4K':q?q+'p':'Nepoznata kvaliteta')+(/dolby[ ._-]?vision|\bDV\b/i.test(text)?' Dolby Vision':/\bHDR/i.test(text)?' HDR':'');
    var video=/\b(?:x265|h\.?265|hevc)\b/i.test(text)?'HEVC':/\bav1\b/i.test(text)?'AV1':/\b(?:x264|h\.?264|avc)\b/i.test(text)?'H.264':'';
    var langs=audioLanguages(stream).map(languageName).filter(Boolean).slice(0,3);
    var details=[gb>0?(gb<10?gb.toFixed(1):Math.round(gb))+' GB':'',video,audio&&audio+(ch?' '+ch[1]:''),langs.join(', ')].filter(Boolean);
    var file=String(stream.behaviorHints&&stream.behaviorHints.filename||String(stream.title||stream.description||'').split('\n')[0]).slice(0,200);
    return {title:title,ready:/\[(?:TB|RD|AD|PM|DL)\+\]/.test(name)?true:/\[(?:TB|RD|AD|PM|DL) download\]/i.test(name)?false:null,details:details,file:file};}
  // A source as every device names it: the torrent's hash and the file in it. Never the address, which holds the viewer's TorBox key.
  function sourceKey(stream){stream=stream||{};var hash=String(stream.infoHash||(/\/([a-f0-9]{40})(?=\/|$)/i.exec(String(stream.url||''))||[])[1]||'').toLowerCase();if(!/^[a-f0-9]{40}$/.test(hash))return '';var h=stream.behaviorHints||{},file=stream.fileIdx!=null?String(stream.fileIdx):String(h.filename||'').replace(/[^\w.\-]/g,'_').slice(0,80);return hash+(file?':'+file:'');}
  // Shared reports are kept apart for TVs and browsers: a file one decodes can be silent or refused in the other.
  function healthKey(stream,tv){var k=sourceKey(stream);return k?k+(tv?'@tv':'@web'):'';}
  // What other devices reported: -1 failed again and again lately (left out), 1 played well (first), 0 unknown or mixed.
  function healthVerdict(h,now){if(!h)return 0;now=now||Date.now();if(h.bad>=2&&h.bad>h.ok*2&&h.lastBad&&now-h.lastBad<14*86400000)return -1;return h.ok>=1&&h.ok>=h.bad?1:0;}
  function runtimeSeconds(meta){var text=String(meta&&meta.runtime||''),hours=/(\d+(?:[.,]\d+)?)\s*(?:h|sati?)/i.exec(text),mins=/(\d+(?:[.,]\d+)?)\s*(?:m|min|minute?)/i.exec(text);if(hours||mins)return (hours?Number(hours[1].replace(',','.'))*3600:0)+(mins?Number(mins[1].replace(',','.'))*60:0);return 0;}
  function networkCost(stream,options){if(!options.lowData)return 0;var size=sizeBytes(stream),seconds=runtimeSeconds(options.meta);if(!size)return 2;var mbps=seconds?size*8/seconds/1000000:0,budget=options.downlink>0?Math.max(.4,options.downlink*.65):3;return mbps?Math.min(30,mbps/budget*5):Math.min(30,size/(1024*1024*1024)*3);}
  function selectAudio(tracks,meta,preference){var wants=[].concat(preference&&preference!=='original'?preference:originalLanguage(meta)||[]),best=-1,i;function spoken(t){var label=t.label||t.name||'';return language(t.language||t.lang)||language(label)||audioLanguages({name:label})[0];}
    for(var w=0;w<wants.length;w++)for(i=0;i<tracks.length;i++)if(spoken(tracks[i])===wants[w]&&!/description|commentary|audio ?description/i.test(tracks[i].label||tracks[i].name||''))return i;
    for(i=0;i<tracks.length;i++)if(best<0&&/\b(original|orig)\b/i.test(tracks[i].label||tracks[i].name||''))best=i;if(best>=0)return best;for(var j=0;j<tracks.length;j++)if(tracks[j].enabled)return j;return tracks.length?0:-1;}
  function rank(entries,options){options=options||{};var max=options.maxQuality||2160,support=Object.create(null),costs=new WeakMap();function canPlay(type){if(!options.canPlay)return true;if(!(type in support)){var value;try{value=options.canPlay(type);}catch(_){value='';}support[type]=value===true||value==='probably'||value==='maybe';}return support[type];}
    function cost(entry){if(costs.has(entry))return costs.get(entry);var text=streamText(entry.stream),cost=entry.plan.kind==='torrent'?100:0,codecs=audioCodecs(entry.stream);if(entry.stream.behaviorHints&&entry.stream.behaviorHints.notWebReady)cost+=8;
      if(sourceIssue(entry.stream,options))cost+=500;
      // Torrentio marks a file TorBox already holds "[TB+]" and one it would first have to download "[TB download]": that one cannot start now.
      if(/\[[A-Z]{2,3} download\]/i.test(String(entry.stream.name||''))){var seeds=/\uD83D\uDC64\s*(\d+)/.exec(String(entry.stream.title||entry.stream.description||''));cost+=200+(seeds?Math.max(0,10-Number(seeds[1]))*4:40);} // to download first: the more seeders, the sooner it starts
      var dubs=[].concat(options.dub||[]);if(dubs.length){var spoken=dubbedIn(entry.stream,dubs),choice=-1;dubs.forEach(function(d,i){if(choice<0&&spoken.indexOf(d)>=0)choice=i;});cost+=choice<0?1000:choice*20;} // a requested dub outranks quality; with none available the order is unchanged
      if(codecs.length&&options.canPlay&&!codecs.some(function(codec){return canPlay('audio/mp4; codecs="'+codec+'"')||(codec==='opus'&&canPlay('audio/webm; codecs="opus"'))||(codec==='flac'&&canPlay('audio/flac'));}))cost+=60;
      var verdict=options.health?healthVerdict(options.health[healthKey(entry.stream,options.tv)]):0;if(verdict>0)cost-=30;else if(verdict<0)cost+=400; // what other devices found
      if(options.quietAudio&&!codecs.length)cost+=40; // this device played a source in silence: a name that does not say AAC is a gamble
      if(/\b(?:hevc|h[ ._-]?265|x265)\b/i.test(text)&&!canPlay('video/mp4; codecs="hvc1.1.6.L153.B0"'))cost+=40;
      if(/\bav1\b/i.test(text)&&!canPlay('video/mp4; codecs="av01.0.08M.08"'))cost+=40;
      if(/\b(?:dv|dolby[ ._-]?vision|truehd|dts[ ._-]?hd)\b/i.test(text))cost+=2;
      if(options.tv&&options.compatibility!==false){if(!codecs.length)cost+=3;if(codecs.length&&!codecs.some(function(c){return /^mp4a/.test(c);}))cost+=6;if(/\b(?:remux|bdremux)\b/i.test(text))cost+=12;var size=sizeBytes(entry.stream);if(size>25*1024*1024*1024)cost+=10;else if(size>12*1024*1024*1024)cost+=3;}
      // This device's browser has died on a source before: prefer plain H.264, whatever codecs it claims. Still only an order, so a film with nothing else plays.
      if(options.safe){if(!/\b(?:[xh][ ._-]?264|avc)\b/i.test(text))cost+=30;if(/\b(?:hevc|[xh][ ._-]?265|av1|10[ ._-]?bit|hdr(?:10)?\+?|dv|dolby[ ._-]?vision|(?:bd)?remux)\b/i.test(text))cost+=30;}
      cost+=networkCost(entry.stream,options);costs.set(entry,cost);return cost;}
    return entries.filter(function(e){return e&&e.plan&&!e.plan.error&&quality(e.stream)<=max;}).slice().sort(function(a,b){return cost(a)-cost(b)||quality(b.stream)-quality(a.stream)||Number(b.addon===options.preferredAddon)-Number(a.addon===options.preferredAddon)||a.order-b.order;});
  }
  function nextEpisode(meta,id){if(meta.type!=='series')return null;var list=(meta.videos||[]).filter(function(e){return Number(e.season)>0&&Number(e.episode)>0;}).slice().sort(function(a,b){return Number(a.season)-Number(b.season)||Number(a.episode)-Number(b.episode);}),index=list.findIndex(function(e){return e.id===id;});if(index<0)return null;for(var i=index+1;i<list.length;i++){var e=list[i];if(e.available===false||e.released&&isFinite(Date.parse(e.released))&&Date.parse(e.released)>Date.now())return null;return e;}return null;}
  function create(options){var scope='',data=null;function read(){var current=String(options.scope());if(scope!==current||!data){scope=current;data=options.store.read('experience:'+scope,{});if(!data||typeof data!=='object'||Array.isArray(data))data={};if(!Array.isArray(data.order))data.order=[];if(!Array.isArray(data.hidden))data.hidden=[];if(!data.ratings||typeof data.ratings!=='object'||Array.isArray(data.ratings))data.ratings={};if(!data.labels||typeof data.labels!=='object')data.labels={};}return data;}function save(){options.store.write('experience:'+scope,data);}
    function opinions(){return read().ratings;}
    function rating(meta){var v=opinions()[C.key(meta)];return v&&v.value===1?1:v&&v.value===-1?-1:0;}
    function rate(meta,value){var d=read(),key=C.key(meta);if(rating(meta)===value)value=0;if(!value)d.ratings[key]={value:0,at:Date.now()}; /* kept, so another device's older vote does not return */else d.ratings[key]={value:value,at:Date.now(),meta:{id:meta.id,type:meta.type,name:meta.name,genres:(meta.genres||[]).slice(0,5),poster:meta.poster||'',background:meta.background||''}};var keys=Object.keys(d.ratings).sort(function(a,b){return d.ratings[b].at-d.ratings[a].at;});keys.slice(300).forEach(function(k){delete d.ratings[k];});save();return value;}
    return {opinions:opinions,rating:rating,rate:rate,reload:function(){data=null;},preferredAddon:function(){return String(read().preferredAddon||'');},rememberAddon:function(name){read().preferredAddon=String(name||'').slice(0,200);save();}};
  }
  // "Still watching?": automatic next-episode starts are counted, and after `limit` in a row with no key press or touch the next one waits for the viewer.
  function autoplayGuard(limit){var count=0;return {next:function(){return ++count<limit;},reset:function(){count=0;}};}
  return {autoplayGuard:autoplayGuard,create:create,rank:rank,quality:quality,audioCodecs:audioCodecs,language:language,languageName:languageName,originalLanguage:originalLanguage,audioLanguages:audioLanguages,dubbedIn:dubbedIn,sourceIssue:sourceIssue,compatibilityIssue:compatibilityIssue,selectAudio:selectAudio,sizeBytes:sizeBytes,sourceLabel:sourceLabel,sourceKey:sourceKey,healthKey:healthKey,healthVerdict:healthVerdict,networkCost:networkCost,runtimeSeconds:runtimeSeconds,nextEpisode:nextEpisode};
}));

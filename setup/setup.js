(function(){
  'use strict';
  var data=null,platform=null,index=0;
  var ICONS={tv:'<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>',web:'<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2.5 19h19"/>'};
  function byId(id){return document.getElementById(id);}
  function reveal(n){n.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}
  function node(tag,copy,className){var n=document.createElement(tag);if(copy)n.textContent=copy;if(className)n.className=className;return n;}
  function icon(name){var s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.innerHTML=ICONS[name];return s;}
  function route(){return platform.routes.both;}
  function choose(id,scroll){platform=data.platforms.find(function(p){return p.id===id;});if(!platform)return;index=0;history.replaceState(null,'','#'+id);byId('guide').hidden=false;document.querySelectorAll('.system').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.platform===id));});render();if(scroll)reveal(byId('guide'));}
  function go(i){index=i;render();byId('step').focus({preventScroll:true});if(window.matchMedia('(max-width: 700px)').matches)reveal(byId('step'));}
  function render(){
    var r=route(),s=r.steps[index];
    byId('guide-title').textContent=platform.title;byId('guide-status').textContent=r.status;byId('route').textContent=r.description;
    byId('step-count').textContent='Korak '+(index+1)+' od '+r.steps.length;byId('step-title').textContent=s.title;byId('step-body').textContent=s.body;byId('step-note').textContent=s.note||'';byId('step-type').textContent=s.type||''; // an address to type on the TV, set large
    // The step list doubles as progress: done steps are ticked, the current one is lit, any can be opened.
    var list=byId('step-list');list.textContent='';r.steps.forEach(function(step,i){var li=node('li'),b=node('button','','step-link'+(i<index?' done':''));b.type='button';if(i===index)b.setAttribute('aria-current','step');b.appendChild(node('span',String(i+1),'step-dot'));b.appendChild(node('span',step.title));b.addEventListener('click',function(){go(i);});li.appendChild(b);list.appendChild(li);});
    // Real screens of what the TV or phone shows at this step; a tap opens one full size.
    var pics=byId('step-images');pics.textContent='';(s.images||[]).forEach(function(i){var img=node('img','',i.width>i.height?'tv':'phone');img.src=i.src;img.width=i.width;img.height=i.height;img.alt=i.alt;img.loading='lazy';img.decoding='async';var big=node('a','',img.className);big.href=i.src;big.target='_blank';big.rel='noopener';big.setAttribute('aria-label','Otvori sliku u punoj veličini: '+i.alt);big.appendChild(img);pics.appendChild(big);});
    var actions=byId('step-actions');actions.textContent='';(s.actions||[]).forEach(function(a){
      if(a.copy){var b=node('button',a.label);b.type='button';b.addEventListener('click',function(){if(!navigator.clipboard){b.textContent=a.copy;return;}navigator.clipboard.writeText(a.copy).then(function(){b.textContent='Kopirano';setTimeout(function(){b.textContent=a.label;},2000);},function(){b.textContent=a.copy;});});actions.appendChild(b);}
      else if(a.href){var link=node('a',a.label);link.href=a.href;link.target='_blank';link.rel='noopener noreferrer';actions.appendChild(link);}
    });
    byId('previous').disabled=index===0;byId('next-label').textContent=index===r.steps.length-1?'Gotovo':'Dalje';
    var refs=byId('references');refs.textContent='';(platform.references||[]).forEach(function(a){var link=node('a',a.label);link.href=a.href;link.target='_blank';link.rel='noopener noreferrer';refs.appendChild(link);});
  }
  function selectSystems(){reveal(byId('systems'));var current=document.querySelector('.system[aria-pressed=true]');if(current)current.focus({preventScroll:true});}
  byId('change-system').addEventListener('click',selectSystems);
  byId('previous').addEventListener('click',function(){if(index)go(index-1);});
  byId('next').addEventListener('click',function(){if(!platform)return;if(index===route().steps.length-1){selectSystems();return;}go(index+1);});
  fetch('guides.json?v=12').then(function(r){if(!r.ok)throw Error();return r.json();}).then(function(value){data=value;var d=new Date(data.updated);byId('updated').textContent='Ažurirano '+d.getDate()+'. '+(d.getMonth()+1)+'. '+d.getFullYear()+'.';data.platforms.forEach(function(p){var b=node('button','','system');b.type='button';b.dataset.platform=p.id;b.setAttribute('aria-pressed','false');b.appendChild(icon(p.id==='web'?'web':'tv'));b.appendChild(node('strong',p.title));b.appendChild(node('span',p.brand,'system-brand'));b.appendChild(node('span',p.summary,'system-status'));b.addEventListener('click',function(){choose(p.id,true);});byId('systems').appendChild(b);});if(location.hash)choose(location.hash.slice(1),false);}).catch(function(){byId('systems').appendChild(node('p','Upute se ne mogu učitati. Osvježi stranicu.'));});
}());

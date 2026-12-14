(function(){
  'use strict';
  // "Tko gleda?" works like LUMA's own profile picker: the faces are tabs, left and right move between them as on the remote, and the
  // chosen face's evening shows below. Without this script every evening is simply listed in turn, each face a link to its own.
  var faces=document.getElementById('faces'),tabs=[].slice.call(faces.querySelectorAll('.face')),stories=document.querySelector('.stories');
  if(!tabs.length||!stories)return;
  faces.setAttribute('role','tablist');faces.classList.add('is-live');stories.classList.add('is-live');
  tabs.forEach(function(tab,i){var panel=document.getElementById(tab.dataset.panel);tab.id='face-'+tab.dataset.panel;tab.setAttribute('role','tab');tab.setAttribute('aria-controls',panel.id);panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);panel.tabIndex=-1;
    tab.addEventListener('click',function(e){e.preventDefault();select(i,true);});
    tab.addEventListener('keydown',function(e){var step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(e.key==='Home')step=-i;if(e.key==='End')step=tabs.length-1-i;if(step===undefined)return;e.preventDefault();var next=(i+step+tabs.length)%tabs.length;select(next,false);tabs[next].focus();});});
  function select(index,fromPress){tabs.forEach(function(tab,i){var on=i===index,panel=document.getElementById(tab.dataset.panel);tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;
      if(on&&panel.hidden){panel.hidden=false;panel.classList.remove('is-entering');void panel.offsetWidth;panel.classList.add('is-entering');}else if(!on)panel.hidden=true;});
    // A press on a face takes the visitor to that face's evening when it is out of sight; arrows only change it in place.
    if(fromPress){var panel=document.getElementById(tabs[index].dataset.panel),r=panel.getBoundingClientRect();if(r.top>innerHeight*.75)panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});}}
  var start=tabs.findIndex?tabs.findIndex(function(t){return '#'+t.dataset.panel===location.hash;}):-1;select(start>0?start:0,false);
}());

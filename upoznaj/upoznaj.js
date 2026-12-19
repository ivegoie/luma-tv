(function(){
  'use strict';
  // Over the stories the header's links give way to the four faces, and the face whose evening is on screen gets ChillDuck's white ring.
  // Without this script the faces at the top are plain links to each story and the header keeps its links.
  var top=document.querySelector('.top'),faces=[].slice.call(document.querySelectorAll('#faces .face')),stories=[].slice.call(document.querySelectorAll('.story'));
  if(!top||!faces.length||!stories.length||!('IntersectionObserver' in window))return;
  var mini=document.createElement('nav');mini.className='mini';mini.setAttribute('aria-label','Tko gleda');
  faces.forEach(function(face){var a=document.createElement('a'),pic=face.querySelector('.avatar.pair>span:last-child')||face.querySelector('.avatar');
    a.href=face.getAttribute('href');a.setAttribute('aria-label',face.querySelector('b').textContent);var dot=pic.cloneNode(true);dot.className='avatar '+[].slice.call(pic.classList).filter(function(c){return /^c-/.test(c);}).join(' ');a.appendChild(dot);mini.appendChild(a);});
  top.insertBefore(mini,top.querySelector('.button'));top.classList.add('has-mini');
  var links=[].slice.call(mini.querySelectorAll('a')),seen={};
  function mark(id){links.forEach(function(a){a.setAttribute('aria-current',String(a.getAttribute('href')==='#'+id));});}
  var io=new IntersectionObserver(function(entries){entries.forEach(function(e){seen[e.target.id]=e.isIntersecting?e.intersectionRatio:0;});
    var best=null;stories.forEach(function(s){if((seen[s.id]||0)>0&&(!best||seen[s.id]>seen[best]))best=s.id;});
    document.documentElement.classList.toggle('in-stories',!!best);if(best)mark(best);},{threshold:[0,.25,.5,.75,1],rootMargin:'-80px 0px -30% 0px'});
  stories.forEach(function(s){io.observe(s);});
}());

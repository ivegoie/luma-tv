/* Motion for the remote and the mouse: none. Focus, scrolling, rows, layers and artwork change at once, on TVs and in browsers alike;
   the few transitions that stay (player controls, the opening, seasonal touches) are CSS. The API stays so callers need not change. */
(function(root){
  'use strict';
  var lite=root.LumaPlayback&&root.LumaPlayback.isTV(root.navigator&&root.navigator.userAgent);
  if(lite&&root.document)root.document.documentElement.classList.add('tv-lite');
  function none(){return null;}
  function scrollFocus(node){if(!node)return false;var container=node.closest('.layer')||node.closest('.screen');if(!container)return false;if(container.classList.contains('player'))return true;
    try{node.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});}catch(_){node.scrollIntoView(false);}return true;}
  function background(hero,value){var art=hero&&hero.querySelector('.hero-art');if(art&&art.style.backgroundImage!==value)art.style.backgroundImage=value;}
  // The banner trailer is a CSS class (.hero-trailer-full).
  function heroPlayback(hero,playing){if(hero)hero.classList.toggle('hero-trailer-full',!!playing);}
  root.LumaMotion={prepare:none,enter:none,leave:function(node,done){if(node)done();},layout:function(container,change){change();},settleLayout:none,scrollFocus:scrollFocus,page:none,reveal:none,items:none,background:background,heroPlayback:heroPlayback,reduced:function(){return true;},lite:!!lite,
    playback:function(value){if(root.document)root.document.body.classList.toggle('is-playing',!!value);}};
}(window));

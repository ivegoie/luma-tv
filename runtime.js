/* Runtime helpers shared by the app. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.LumaRuntime=factory();}(typeof window!=='undefined'?window:this,function(){
  'use strict';
  // tried = build we already reloaded for; stops a reload loop while a cached index.html is still the old one.
  function shouldReload(current,latest,tried){return !!latest&&latest!==current&&latest!==tried;}
  return {shouldReload:shouldReload};
}));

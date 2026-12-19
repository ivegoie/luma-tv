/* The opening scene: the duck paddles in with its sunglasses pushed up on its head, glances up at them, nods them down over its eyes and quacks out the name.
   Movement is simulated with springs and gravity, sampled into keyframes and handed to the browser's compositor (transform and opacity on whole
   layers), so it stays smooth while the app is still loading behind it. The page's resting state is the finished logo: with no animation, nothing is missing. */
(function(root){
  'use strict';
  // Seconds into the scene. The sound is built from these: after a change run tools/build-intro-sound.mjs.
  var T={stop:1.25,nod:2.2,hit:2.4,quack:2.8,end:3.9},U=1.5/64,BIG=2.2; // U: 1/64 of the mark's square, in em
  function clamp(v){return v<0?0:v>1?1:v;}
  // A value pulled towards a target that changes over time; kicks add speed at a moment. Returns value(t).
  function spring(k,c,marks,kicks){var h=1/480,x=marks[0][1],v=0,out=[],m=0,j=0,goal=x;kicks=kicks||[];
    for(var i=0;i<=T.end*480+480;i++){var t=i*h;while(m<marks.length&&marks[m][0]<=t)goal=marks[m++][1];while(j<kicks.length&&kicks[j][0]<=t)v+=kicks[j++][1];if(i%4===0)out.push(x);v+=(k*(goal-x)-c*v)*h;x+=v*h;}
    return function(t){var p=Math.max(0,t)*120,n=Math.min(out.length-2,Math.floor(p));return out[n]+(out[n+1]-out[n])*Math.min(1,p-n);};}
  function move(x,y,rotate,sx,sy){return 'translate('+x.toFixed(4)+'em,'+y.toFixed(4)+'em) rotate('+(rotate||0).toFixed(2)+'deg) scale('+(sx==null?1:sx).toFixed(4)+','+(sy==null?sx==null?1:sx:sy).toFixed(4)+')';}

  // g, in em from the middle of the logo's duck: centre = middle of the screen, half = half the screen's width, letters = [x,y] of each letter.
  function scene(g){
    var swim=function(t){return 1-clamp(t/T.stop);},stroke=function(t,shift){return Math.sin(t*2*Math.PI*2.1+(shift||0))*Math.pow(swim(t),.6);},q=T.quack;
    var away=spring(150,23,[[0,1],[q+.1,0]]),lean=spring(120,9,[[0,-3],[T.stop-.25,0]],[[T.stop-.12,38],[T.hit,14]]),dip=spring(150,10,[[0,0],[q-.1,.05],[q,0]],[[T.hit,.5]]),squash=spring(420,17,[[0,0],[q-.12,.11],[q,-.05],[q+.2,0]],[[T.hit,.7],[q+.36,1.3]]);
    var nod=spring(260,21,[[0,0],[1.5,-4],[T.nod-.16,-13],[T.nod,17],[T.hit+.02,-5],[q,-12],[q+.24,0]]),duckHead=spring(380,24,[[0,0],[T.nod-.16,-1],[T.nod,2.4],[T.hit+.02,0]]);
    var lookX=spring(700,46,[[0,1.2],[1.3,0],[1.5,.5],[1.82,0]]),lookY=spring(700,46,[[0,0],[1.5,-2.2],[1.82,0]]),lid=spring(1500,70,[[0,0],[1.34,1],[1.42,0],[1.84,.5]]);
    var jaw=spring(1100,42,[[0,0],[q,30],[q+.22,0]]),wing=spring(420,20,[[0,0],[q,-34],[q+.1,8],[q+.2,-20],[q+.3,0]]);
    // How far up the head the sunglasses sit: 1 is pushed up, 0 is over the eyes. They ride along, slip on the nod and bump into place.
    var ride=spring(300,16,[[0,0]],[[T.stop-.12,-.5],[T.nod-.12,.5]]),bump=spring(700,24,[[0,0]],[[T.hit,1.6]]);
    function up(t){var u=clamp((t-T.nod-.03)/(T.hit-T.nod-.03));return t<T.hit?(1+ride(t))*(1-u*u):bump(t);}
    function x(t){return g.centre*away(t)-(g.half+1.7)*Math.pow(swim(t),1.9)+.07*stroke(t);}
    function size(t){return 1+(BIG-1)*away(t);}
    function hop(t){var u=(t-q)/.36;return u>0&&u<1?-.3*4*u*(1-u):0;}
    function bob(t){return .022*Math.sin(t*5.2)*clamp((q-.15-t)/.3);}
    function glide(a,b,t){var u=clamp((t-a)/(b-a));return u*u*(3-2*u);}
    var parts=[];
    function part(name,from,to,frame){var n=Math.max(2,Math.round((to-from)*40)),frames=[];for(var i=0;i<=n;i++)frames.push(frame(from+(to-from)*i/n));parts.push({name:name,from:from,to:to,frames:frames});}
    part('.intro-duck',0,T.end,function(t){return {transform:move(x(t),0,0,size(t))};});
    part('.duck',0,T.end,function(t){var s=squash(t);return {transform:move(0,dip(t)*.5+bob(t)+hop(t),lean(t)+2.6*stroke(t,1),1+s,1-s)};});
    part('.duck-wing',0,T.end,function(t){return {transform:move(0,0,-wing(t)*.35-3*stroke(t,2))};});
    part('.duck-head',0,T.end,function(t){return {transform:move(.035*stroke(t,2.4),duckHead(t)*U,nod(t)-lean(t)*.5)};});
    part('.duck-jaw',0,T.end,function(t){var open=Math.max(0,jaw(t));return {opacity:open>.4?1:0,transform:move(0,0,open)};});
    part('.duck-eye',0,T.hit+.1,function(){return {opacity:1};});
    part('.duck-pupil',0,T.hit+.1,function(t){return {opacity:1,transform:move(lookX(t)*U,lookY(t)*U)};});
    part('.duck-lid',0,T.hit+.1,function(t){return {opacity:1,transform:'scaleY('+Math.max(.001,Math.min(1.04,lid(t))).toFixed(3)+')'};});
    part('.duck-glasses',0,T.end,function(t){var p=up(t);return {transform:move(-3.4*p*U,-8*p*U,-35*p)};});
    part('.duck-shadow',0,T.hit+.1,function(t){return {opacity:glide(T.hit-.06,T.hit+.1,t)};});
    part('.duck-rim',0,T.hit+.15,function(t){return {opacity:1-glide(T.hit-.1,T.hit+.15,t)};});
    part('.duck-star',T.hit+.04,T.hit+.46,function(t){var u=(t-T.hit-.04)/.42;return {opacity:Math.sin(Math.PI*u),transform:move(0,0,90*u,.3+.7*Math.sin(Math.PI*u))};});
    part('.intro-far',0,q+.4,function(t){return {opacity:glide(0,.4,t)-glide(q,q+.4,t)};});
    part('.intro-pool',0,q+.4,function(t){return {opacity:glide(0,.12,t)-glide(q,q+.3,t)};});
    part('.intro-far u',0,q+.4,function(t){return {transform:move(.16*t,0)};});
    part('.intro-wave',0,q+.4,function(t){return {transform:move(-.26*t,(dip(t)-.02)*.12)};});
    part('.intro-shine',0,q+.4,function(t){return {transform:move(x(t)-g.centre,0,0,1+.07*Math.sin(t*7)+dip(t)*1.5,1)};});
    part('.intro-back i',q-.05,T.end,function(t){var u=clamp((t-q+.05)/.22);return {opacity:u-.75*glide(q+.2,T.end,t),transform:'scale('+(.55+.5*(1-Math.pow(1-u,3))+.35*glide(q,T.end,t)).toFixed(3)+')'};});
    // Drops: thrown up from the water line, gone once they fall back under it.
    for(var i=0;i<8;i++)(function(i,at,power){var side=i%2?1:-1,vx=side*(.9+.5*((i*7)%4)/3),vy=-power*(.75+.25*((i*5)%3)),from=side*(.5+.11*(i*3%4));
      part('.intro-drops i:nth-child('+(i+1)+')',at,at+.6,function(t){var s=t-at,y=vy*s+4.6*s*s;return {opacity:s>0&&y<.04?1:0,transform:move(from+vx*s,y,0,1-.5*s/.6)};});})(i,q,1.9);
    // The name leaves the open beak last letter first, so the letters never cross on the way to their places.
    (g.letters||[]).forEach(function(to,i){var at=q+.05+(g.letters.length-1-i)*.032,fx=x(at)+29*U*size(at)-to[0],fy=hop(at)*size(at)-11*U*size(at)-to[1],go=spring(200,23,[[0,0],[.0001,1]]);
      part('letter:'+i,at,T.end,function(t){var p=go(t-at);return {opacity:clamp((t-at)/.05),transform:move(fx*(1-p),fy*(1-p)-.16*Math.sin(Math.PI*clamp(p)),0,.22+.78*p)};});});
    return parts;
  }

  // Starts the scene on #intro and returns the animation that lasts as long as the scene. Null when the browser cannot play it; the logo then simply stands there.
  function play(intro){
    var b=intro.querySelector('b'),duck=intro.querySelector('.duck'),name=intro.querySelector('em');if(!duck||!duck.animate)return null;var stage=null;
    var letters=Array.prototype.slice.call(name.querySelectorAll('svg'));
    var em=parseFloat(root.getComputedStyle(b).fontSize),d=duck.getBoundingClientRect(),m=b.getBoundingClientRect(),cx=d.left+d.width/2,cy=d.top+d.height/2;
    scene({centre:(m.left+m.width/2-cx)/em,half:root.innerWidth/2/em,letters:letters.map(function(u){var r=u.getBoundingClientRect();return [(r.left+r.width/2-cx)/em,(r.top+r.height/2-cy)/em];})}).forEach(function(p){
      var node=p.name.indexOf('letter:')===0?letters[+p.name.slice(7)]:intro.querySelector(p.name);if(!node)return;var a=node.animate(p.frames,{duration:(p.to-p.from)*1000,delay:p.from*1000,fill:'backwards',easing:'linear'});stage=stage||a;});
    return stage;
  }
  root.LumaIntro={play:play,scene:scene,times:T};
})(typeof window==='undefined'?globalThis:window);
if(typeof module!=='undefined')module.exports=globalThis.LumaIntro;

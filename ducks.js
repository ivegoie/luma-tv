/* Profile ducks. A duck is eight numbers (which feathers, eyes, glasses, hat, hat colour, clothes, clothes colour, background), drawn here as an SVG.
   Twelve are ready made; the rest a viewer puts together. These are characters of their own: the ChillDuck logo is never drawn from here. */
(function(root){
  'use strict';
  // [middle, light, dark, bill light, bill, bill dark]
  var BILL=['#FFA54A','#FB7F1E','#C64D08'];
  var FEATHERS=[['Žuta','#FFCB2E','#FFE77A','#EFA20F'],['Bijela','#F1EEE6','#FFFFFF','#CFC9BC'],['Smeđa','#A9764C','#CF9F76','#7C5030'],['Divlja patka','#1F8F62','#49BE8C','#146446'],['Crna','#434959','#6B7286','#2A2E3B'],['Roza','#F59AB8','#FFCBDB','#D96C92'],['Plava','#5FB4EA','#A5DBFB','#3585C0'],['Mint','#72D2AC','#B2F0D6','#3FA07B'],['Ljubičasta','#A688E8','#CFBCFA','#7A59C6'],['Narančasta','#F4893B','#FFBA83','#CC5F16']];
  var COLOURS=[['Crvena','#E0453F','#AE2B2B'],['Narančasta','#F08A34','#C46314'],['Žuta','#F6C133','#CC9310'],['Zelena','#3FA56B','#27774A'],['Tirkizna','#2FA7A7','#1B7778'],['Plava','#3F74E0','#2850AB'],['Ljubičasta','#8059D6','#5B39A8'],['Roza','#EC7BA4','#C2507B'],['Bijela','#F5F3EE','#CBC6BA'],['Crna','#2B303F','#161A25'],['Smeđa','#7A4A2C','#54301B']];
  var GROUNDS=[['Petrolej','#2F7F86'],['Med','#E9B23C'],['Plava','#3F6FE0'],['Malina','#E0607A'],['Ljubičasta','#7459D9'],['Marelica','#E07A3A'],['Zelena','#3AA675'],['Pijesak','#F0D9A8'],['Roza','#F3B7C4'],['Noć','#2C4A7A'],['Mora','#3AA6A0'],['Cigla','#C8473F']];
  var EYES=['Budne','Pospane','Sretne','Namig','Trepavice','Pogled sa strane'],GLASSES=['Bez naočala','Sunčane','Okrugle','Srca','3D za kino','Zvijezde','Skijaške','Monokl'];
  var HATS=['Bez kape','Čuperak','Šilterica','Zimska kapa','Kruna','Slušalice','Mašna','Cilindar','Kaubojski šešir','Rođendanska kapa','Kuharska kapa','Beretka','Kovrče','Kikice','Duga kosa'],CLOTHES=['Bez odjeće','Majica','Hudica','Smoking','Šal','Mornarska majica','Dolčevita','Plašt junaka','Havajska košulja','Kolut za plivanje'];
  var PARTS=[['Boja',FEATHERS],['Oči',EYES],['Naočale',GLASSES],['Kapa',HATS],['Boja kape',COLOURS],['Odjeća',CLOTHES],['Boja odjeće',COLOURS],['Pozadina',GROUNDS]];
  var READY=[[0,0,1,0,0,2,9,0],[5,4,0,6,0,1,8,1],[3,0,0,5,9,0,0,2],[1,4,2,6,9,6,3,3],[0,0,0,2,0,2,2,4],[1,1,2,11,10,4,0,5],[2,2,0,12,9,8,3,6],[0,3,0,3,5,4,5,7],[4,0,0,14,9,1,4,8],[9,5,2,1,0,5,5,9],[7,2,0,13,2,1,6,10],[6,1,1,7,9,3,9,11]];

  function path(d,fill,more){return '<path d="'+d+'" fill="'+fill+'"'+(more||'')+'/>';}
  function line(d,stroke,width,more){return '<path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round"'+(more||'')+'/>';}
  function dot(x,y,r,fill,more){return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"'+(more||'')+'/>';}
  function oval(x,y,rx,ry,fill,more){return '<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+fill+'"'+(more||'')+'/>';}
  function star(x,y,r,fill){var d='';for(var i=0;i<10;i++){var a=Math.PI*i/5-Math.PI/2,q=i%2?r*.48:r;d+=(i?'L':'M')+(x+q*Math.cos(a)).toFixed(1)+' '+(y+q*Math.sin(a)).toFixed(1);}return path(d+'Z',fill,' stroke="'+fill+'" stroke-width="'+(r*.28).toFixed(1)+'" stroke-linejoin="round"');}
  function heart(x,y,s,fill){return path('M0 8C-11 1-10-8-4.600-8-2-8-.6-6.600 0-5 .6-6.600 2-8 4.600-8 10-8 11 1 0 8Z',fill,' transform="translate('+x+' '+y+') scale('+s+')"');}
  function both(svg){return svg+'<g transform="matrix(-1 0 0 1 96 0)">'+svg+'</g>';}
  var BODY='M48 65C70 65 87 78 90 100 93 123 76 137 48 137S3 123 6 100C9 78 26 65 48 65Z',HEAD='M48 16C63.500 16 73 27.500 73 42.500 73 57.500 62.500 67 48 67S23 57.500 23 42.500C23 27.500 32.500 16 48 16Z',INK='#161A25';

  function eyes(kind,f){var arc='M33 40.500q5.200-6.600 10.400 0',open=function(dx){return oval(38.200,38.500,5.400,6.700,'#fff')+dot(39+dx,39,3.700,INK)+dot(40.300+dx,37.300,1.250,'#fff');};
    if(kind===2)return both(line(arc,INK,2.600));
    if(kind===3)return open(0)+'<g transform="matrix(-1 0 0 1 96 0)">'+line(arc,INK,2.600)+'</g>';
    if(kind===5)return open(1.800)+'<g transform="translate(19.600 0)">'+open(1.800)+'</g>';
    var eye=open(0);if(kind===1)eye+=path('M32.200 39.200C32 33.500 34.500 31 38.200 31S44.400 33.500 44.200 39.200Z',f[3])+line('M32.200 39.200H44.200',INK,1.500);
    if(kind===4)eye+=line('M33.600 34.600 30.800 32.600M32.600 37.600 29.400 36.900M35.700 32.400 34 29.700',INK,1.700);
    return both(eye);}
  function glasses(kind){
    if(kind===1)return path('M23.500 31H72.500V35.500H71C71.500 43.500 67 48 60.500 48S50.300 43.800 50 37.500Q48 35.800 46 37.500C45.700 43.800 42 48 35.500 48S24.500 43.500 25 35.500H23.500Z','url(#g)',' stroke="#0E121D" stroke-width="1" stroke-linejoin="round"')+path('M30.500 35.500H34.500L30.800 43 28.600 40.500ZM55.500 35.500H59.500L55.800 43 53.600 40.500Z','#fff',' fill-opacity=".9"');
    if(kind===2)return both(dot(37.700,38.600,9,'#fff',' fill-opacity=".2" stroke="'+INK+'" stroke-width="2.400"')+line('M28.700 37 23.800 35.500',INK,2.200))+line('M46.600 37.500q1.400-1.200 2.800 0',INK,2.400);
    if(kind===3)return line('M44 36h8M28 35.500l-4.500-1',INK,2)+line('M68 35.500l4.500-1',INK,2)+heart(37,38.800,1.120,'#E8415A')+heart(59,38.800,1.120,'#E8415A')+line('M31.500 35.200q1-2.400 3.200-2.200M53.500 35.200q1-2.400 3.200-2.200','#fff',1.600,' stroke-opacity=".85"');
    if(kind===4)return path('M23.500 30.500H72.500V45Q72.500 48 69.500 48H54.500Q52 48 51 45.500 48 41.500 45 45.500 44 48 41.500 48H26.500Q23.500 48 23.500 45Z','#F7F5F0',' stroke="#CBC6BA" stroke-width=".8"')+'<rect x="27" y="34" width="16.500" height="10.500" rx="2" fill="#E5393F"/><rect x="52.500" y="34" width="16.500" height="10.500" rx="2" fill="#1FA9DE"/>'+path('M29.500 35.500h4l-3 6h-2ZM55 35.500h4l-3 6h-2Z','#fff',' fill-opacity=".45"');
    if(kind===5)return line('M44 37h8M28 36l-4.500-1.200M68 36l4.500-1.200',INK,2)+star(37,39,10,'#7A4FE0')+star(59,39,10,'#7A4FE0')+star(37,39,5.600,'#E9DDFF')+star(59,39,5.600,'#E9DDFF');
    if(kind===6)return path('M22.800 33 73.200 33 73.200 41 22.800 41Z','#2B303F')+path('M33 28.500H63C69 28.500 71.500 32.500 71.500 38S68.500 48 62.500 48C56 48 53 43.800 48 43.800S40 48 33.500 48 24.500 43.500 24.500 38 27 28.500 33 28.500Z','url(#s)',' stroke="#F5F3EE" stroke-width="2.200"')+path('M31 32.500H38L31.500 42Q28.500 40.500 28.600 37.500 28.700 34 31 32.500Z','#fff',' fill-opacity=".55"');
    if(kind===7)return dot(57.800,38.600,9.200,'#fff',' fill-opacity=".25" stroke="#E3B23A" stroke-width="2.400"')+line('M66 43C70 50 70 58 66.500 68','#E3B23A',1.300);
    return '';}
  // What sits behind the head, then what sits on it.
  function hatBack(kind,c){if(kind===14)return path('M20 44C17 22 30 9 48 9S79 22 76 44V68C76 74 68 76 62 72H34C28 76 20 74 20 68Z',c[2]);if(kind===13)return both(path('M26 33C14 27 6 34 8 45 9 53 14 58 19 57 24 55 22 46 27 41Z',c[1])+path('M12 40C12 47 14 52 18 54','none',' stroke="'+c[2]+'" stroke-width="1.500" stroke-linecap="round"'));if(kind===12)return [[26,24],[21,34],[21,45],[70,24],[75,34],[75,45]].map(function(p){return dot(p[0],p[1],8.500,c[2]);}).join('');return '';}
  function hat(kind,c,f){var C=c[1],D=c[2];
    if(kind===1)return path('M47 19C45 10 39 6.500 33 7.500 38 10 39.500 14 41 20ZM53 19C53 12 57 8 62 8.500 59 11 58 15 57 20Z',f[3])+path('M44 18.500C43.500 8 48 2.500 54.500 2 51.500 7 52 12 53 18.500Z',f[1]);
    if(kind===2)return path('M24.500 30C24 16 34 8.500 48 8.500S72 16 71.500 30Z',C)+path('M48 8.500C56 10 60.500 18 61 29H35C35.500 18 40 10 48 8.500Z',D,' fill-opacity=".35"')+path('M19 31.500C28 24.500 68 24.500 77 31.500 79 34 76.500 35.600 73.500 34.600 60 30.500 36 30.500 22.500 34.600 19.500 35.600 17 34 19 31.500Z',D)+dot(48,8.500,2.200,D);
    if(kind===3)return path('M25 29C24.500 14.500 34 7.500 48 7.500S71.500 14.500 71 29Z',C)+line('M37 11.500C34 16 33.500 22 34 27M48 8V27M59 11.500C62 16 62.500 22 62 27',D,1.800,' stroke-opacity=".6"')+'<rect x="22" y="23.500" width="52" height="8.500" rx="4.200" fill="'+D+'"/>'+dot(48,6,5.500,'#F5F3EE');
    if(kind===4)return path('M29 27 26.500 9 37.500 17 48 5 58.500 17 69.500 9 67 27C61 24.500 35 24.500 29 27Z','#F8C53A',' stroke="#D3930F" stroke-width="1.200" stroke-linejoin="round"')+dot(26.500,8.500,2.500,C)+dot(48,4.800,2.800,C)+dot(69.500,8.500,2.500,C)+dot(48,19.500,2.600,C)+dot(37.500,21,1.800,'#fff')+dot(58.500,21,1.800,'#fff');
    if(kind===5)return line('M22.500 40C20.500 20 32 10 48 10S75.500 20 73.500 40',D,4.200)+both('<rect x="15.500" y="33" width="11.500" height="19" rx="5.500" fill="'+C+'"/><rect x="23.500" y="34.500" width="4.500" height="16" rx="2.200" fill="'+D+'"/>');
    if(kind===6)return '<g transform="rotate(14 60 17)">'+path('M60 17C52 7 45.500 8 45.500 17S52 27 60 17ZM60 17C68 7 74.500 8 74.500 17S68 27 60 17Z',C)+line('M56 16 50.500 13.500M56 18.500 51 20.500M64 16 69.500 13.500M64 18.500 69 20.500',D,1.500)+'<rect x="56.500" y="12.800" width="7" height="8.600" rx="2.600" fill="'+D+'"/></g>';
    if(kind===7)return '<g transform="translate(0 2)">'+path('M33 24 31.500 2C40-.5 56-.5 64.500 2L63 24Z',C)+path('M32.600 17.500C42 20 54 20 63.400 17.500L63 24.500H33Z',C==='#E0453F'?'#F5F3EE':'#E0453F')+oval(48,25,27,4.600,D)+oval(48,24,15.200,2.200,C)+'</g>';
    if(kind===8)return path('M33 25C32 10 37 4.500 42.500 6.500 46 8 50 8 53.500 6.500 59 4.500 64 10 63 25Z',C)+path('M33 20.500C42 23.500 54 23.500 63 20.500V25.500H33Z',D)+path('M12 21C19 25.500 31 23.500 48 23.500S77 25.500 84 21C83 30 68 32.500 48 32.500S13 30 12 21Z',C)+line('M13.500 23.500C19 30 33 31 48 31S77 30 82.500 23.500',D,1.500,' stroke-opacity=".7"');
    if(kind===9)return path('M48 0 64 27C56 30 40 30 32 27Z',C)+path('M43.500 7.500 54.800 11.500 57 15.200 41 10.500ZM38.200 16.500 61 22 63.200 25.700 36 19.700Z','#F5F3EE',' fill-opacity=".9"')+dot(48,2,4,'#F6C133');
    if(kind===10)return path('M31 26C23 24 20 10 31 8.500 33.500 1 45-1 48 4 52-1 63.500 1 65.500 8.500 76 10 73 24 65 26Z','#FBFAF6')+path('M30.500 21H65.500L64.500 31C56 28.500 40 28.500 31.500 31Z','#E4E0D6')+line('M41 20C40.500 16 39.500 14 38 12M55 20C55.500 16 56.500 14 58 12','#D5D0C3',1.600);
    if(kind===11)return path('M23 25C18 11 33 5 52 6S80 18 72 25C62 30 32 30 23 25Z',C)+path('M25.500 25.500C36 21.500 60 21.500 70.500 25.500 69 30.500 27 30.500 25.500 25.500Z',D)+line('M54 6.500 57 1.500',D,2.600);
    if(kind===12)return [[30,21],[38,14],[48,11.500],[58,14],[66,21],[43,20],[54,20]].map(function(p,i){return dot(p[0],p[1],i>4?7:8,i>4?D:C)+line('M'+(p[0]-3)+' '+(p[1]+1)+'a3.200 3.200 0 1 1 3.200 2.600',i>4?C:D,1.300,' stroke-opacity=".7"');}).join('');
    if(kind===13)return path('M23.500 36C23 19 33 11.500 48 11.500S73 19 72.500 36C68 26 60 22.500 48 21 36 22.500 28 26 23.500 36Z',C)+line('M48 12V20.500',D,1.500)+both(dot(24.500,35.500,3.600,'#E0453F'));
    if(kind===14)return path('M21.500 46C19 22 32 10 48 10S77 22 74.500 46C73 37 70 32 66 29.500H30C26 32 23 37 21.500 46Z',C)+line('M36 14C32 18 30 23 30 28M60 14C64 18 66 23 66 28',D,1.400,' stroke-opacity=".7"');
    return '';}
  // Pictures end at the chest (y 98), so every detail sits above that.
  function cut(svg){return '<g clip-path="url(#b)">'+svg+'</g>';}
  function cloth(C){return cut('<path d="M-5 60H101V140H-5Z" fill="'+C+'"/>');}
  function collar(D){return cut(path('M29 60C30 79 66 79 67 60Z',D)+path('M33 60C34 75.500 62 75.500 63 60Z','url(#f)'));}
  function clothesBack(kind,c){if(kind===7)return path('M28 64C10 70-1 90-3 132H99C97 90 86 70 68 64Z',c[1]);if(kind===2)return path('M22 70C17 56 30 50 48 50S79 56 74 70C71 80 25 80 22 70Z',c[2]);return '';}
  function clothes(kind,c,f){var C=c[1],D=c[2],pale=c===COLOURS[8],red=c===COLOURS[0],cord=pale?INK:'#F5F3EE';
    if(kind===1)return cloth(C)+collar(D)+path('M44 80.500V92Q44 93.500 45.300 92.700L55 87.200Q56 86.300 55 85.500L45.300 79.800Q44 79 44 80.500Z',cord);
    if(kind===2)return cloth(C)+path('M27 67C29 84 67 84 69 67 74 74 68 88 48 88S22 74 27 67Z',D)+line('M42 84.500V92M54 84.500V90.500',cord,1.800)+dot(42,93,1.600,cord)+dot(54,91.500,1.600,cord);
    if(kind===3){var tie=red?INK:'#E0453F';return cloth(C)+path('M35 65 48 111 61 65Z','#FBFAF6')+path('M35 64.500 27.500 73 33 79 30.500 82.500 48 112 39 78ZM61 64.500 68.500 73 63 79 65.500 82.500 48 112 57 78Z',D)+path('M48 77 38.500 71.500Q37.500 77 38.500 82.500ZM48 77 57.500 71.500Q58.500 77 57.500 82.500Z',tie,' stroke="'+tie+'" stroke-width="2" stroke-linejoin="round"')+dot(48,77,2.600,red?'#2B303F':'#AE2B2B')+dot(48,86,1.400,INK)+dot(48,92.500,1.400,INK);}
    if(kind===4)return path('M56 76H69L70 112H57Z',D)+path('M22 66C30 56 66 56 74 66 78 74 73 81 66 83 55 86.500 41 86.500 30 83 23 81 18 74 22 66Z',C)+line('M30 71C29 75 30 79 32 82M42 74C41 78 41.500 82 42.500 85M55 74C56 78 55.500 82 54.500 85M66.500 71C68 75 67 79 65 82',D,1.700,' stroke-opacity=".7"');
    if(kind===5){var sea=pale?'#3F74E0':C;return cloth('#F8F6F0')+cut('<path d="M-5 78Q48 84 101 78M-5 87.500Q48 93.500 101 87.500M-5 97Q48 103 101 97" fill="none" stroke="'+sea+'" stroke-width="4"/>')+collar(sea);}
    if(kind===6)return cloth(C)+path('M29 60C38 55 58 55 67 60L69 76C58 83.500 38 83.500 27 76Z',C)+line('M27 76.500C38 84 58 84 69 76.500',D,2.400)+line('M35 70V78M41.500 72V80.500M48 72.500V81M54.500 72V80.500M61 70V78',D,1.500,' stroke-opacity=".6"');
    if(kind===7)return path('M23 67C31 59 65 59 73 67 70 77 60 82 48 82S26 77 23 67Z',C)+line('M24 69C29 77.500 38 81 48 81S67 77.500 72 69',D,1.600,' stroke-opacity=".7"')+dot(48,87,6.500,'#F8C53A',' stroke="#D3930F" stroke-width="1.300"')+star(48,87.300,3.600,D);
    if(kind===8)return cloth(C)+[[33,90],[63,88],[17.500,87],[78,85]].map(function(p){var o='';for(var i=0;i<5;i++)o+=dot((p[0]+2.700*Math.cos(i*1.257)).toFixed(1),(p[1]+2.700*Math.sin(i*1.257)).toFixed(1),2.100,pale?'#EC7BA4':'#fff');return o+dot(p[0],p[1],1.600,'#F6C133');}).join('')+path('M36 65 48 90 60 65Z','url(#f)')+line('M48 90V122',D,1.500)+path('M36 64.500 25.500 72.500 38 85 48 91ZM60 64.500 70.500 72.500 58 85 48 91Z',D);
    if(kind===9)return '<clipPath id="r"><ellipse cx="48" cy="84" rx="45" ry="11.500"/></clipPath><g clip-path="url(#r)">'+path('M0 70H96V100H0Z',C)+path('M3 70H20L17 100H3ZM93 70H76L79 100H93ZM38 70H58L61 100H35Z',pale?'#E0453F':'#F8F6F0')+path('M0 87Q48 101 96 87V100H0Z','#000',' fill-opacity=".14"')+'</g><clipPath id="u"><path d="M0 0H96V76H86C86 80 69 83 48 83S10 80 10 76H0Z"/></clipPath><g clip-path="url(#u)">'+path(BODY,'url(#f)')+line('M10 76C10 80 27 82.500 48 82.500S86 80 86 76',f[3],2)+'</g>'+both(path('M23 71C13 70 6 75 4 82 11 86 21 84 29 77Z',f[1])+line('M4 82C11 86 21 84 29 77',f[3],1.500));
    return '';}

  function clean(v){if(!Array.isArray(v)||v.length!==PARTS.length)return null;for(var i=0;i<v.length;i++)if(typeof v[i]!=='number'||v[i]%1||v[i]<0||v[i]>=PARTS[i][1].length)return null;return v.slice();}
  // `view` (a viewBox) shows only a part of the duck, without its background: the choices in the duck maker.
  function draw(v,view){var f=FEATHERS[v[0]],mallard=v[0]===3,h=COLOURS[v[4]],c=COLOURS[v[6]],bill=mallard||v[0]===9?['#FFE27A','#F4BE2C','#B97F0C']:BILL,chest=mallard?['','#B9A488','#D8C8AF','#8B765B']:f;
    function shade(id,a,b,d,x,y,r){return '<radialGradient id="'+id+'" gradientUnits="userSpaceOnUse" cx="'+x+'" cy="'+y+'" r="'+r+'"><stop offset="0" stop-color="'+a+'"/><stop offset=".5" stop-color="'+b+'"/><stop offset="1" stop-color="'+d+'"/></radialGradient>';}
    function fall(id,stops,y1,y2){return '<linearGradient id="'+id+'" gradientUnits="userSpaceOnUse" x1="0" y1="'+y1+'" x2="0" y2="'+y2+'">'+stops.map(function(s,i){return '<stop offset="'+i/(stops.length-1)+'" stop-color="'+s+'"/>';}).join('')+'</linearGradient>';}
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+(view||'0 0 96 96')+'"><defs>'+shade('h',f[2],f[1],f[3],39,29,46)+shade('f',chest[2],chest[1],chest[3],34,76,74)+'<clipPath id="b"><path d="'+BODY+'"/></clipPath>'+fall('k',[bill[0],bill[1]],44,57)+fall('g',['#465068','#1F2638','#0E121D'],31,48)+fall('s',['#FF8A3C','#C94F9A','#3F62D8'],29,48)+'</defs>'+(view?'':'<rect width="96" height="96" fill="'+GROUNDS[v[7]][1]+'"/>')+'<g transform="translate(3.900 7.800) scale(.92)">'
      +clothesBack(v[5],c)+hatBack(v[3],h)+path(BODY,'url(#f)')
      +(mallard&&v[5]===0?cut(path('M22 60H74C74 80 22 80 22 60Z','#F5F3EE')):'')+clothes(v[5],c,chest)+cut(oval(48,66,22,5.500,'#000',' fill-opacity=".13"'))+path(HEAD,'url(#h)')
      +both(oval(29.500,49.500,4.600,3.200,'#F0553F',' fill-opacity=".28"'))+eyes(v[1],f)
      +path('M39 55.500C42 63.500 54 63.500 57 55.500Z',bill[2])+path('M33.500 50.500C37 45.500 42 44.500 48 46.500 54 44.500 59 45.500 62.500 50.500 66 55.500 62 59.500 56 58 51 56.800 45 56.800 40 58 34 59.500 30 55.500 33.500 50.500Z','url(#k)')+both(oval(44.300,50.300,1.300,.9,bill[2]))
      +hat(v[3],h,f)+glasses(v[2])+'</g></svg>';}
  var made={};
  function uri(v,view){var key=v.join('.')+(view||'');return made[key]=made[key]||'data:image/svg+xml,'+encodeURIComponent(draw(v,view));}
  function random(){return PARTS.map(function(p){return Math.floor(Math.random()*p[1].length);});}
  // Colours come as [name, colour], everything else as a plain name.
  function names(part){return PARTS[part][1].map(function(o){return Array.isArray(o)?o[0]:o;});}
  root.LumaDucks={ready:READY,parts:PARTS.map(function(p){return p[0];}),names:names,colours:COLOURS.map(function(c){return c[1];}),grounds:GROUNDS.map(function(g){return g[1];}),clean:clean,draw:draw,uri:uri,random:random};
})(typeof window==='undefined'?globalThis:window);
if(typeof module!=='undefined')module.exports=globalThis.LumaDucks;

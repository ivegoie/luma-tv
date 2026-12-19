// Builds assets/sounds/intro.mp3, the sound of the opening: near silence, one real quack, then one deep strike as the name stands.
// Its moments come from intro.js, so picture and sound stay together. Run after changing the timing there: node tools/build-intro-sound.mjs [output]   (needs ffmpeg)
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const {times:T}=createRequire(import.meta.url)('../intro.js');
const R=44100,LENGTH=T.end+1.9,N=LENGTH*R|0,TAU=Math.PI*2,STRIKE=T.quack+.5,E=Math.exp,sin=x=>Math.sin(TAU*x);
let seed=7;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2147483648-1;};
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const dry=[new Float32Array(N),new Float32Array(N)],wet=new Float32Array(N);
function add(at,length,gain,pan,echo,sample){const from=Math.round(at*R),n=Math.round(length*R),l=gain*Math.cos((pan+1)*Math.PI/4),r=gain*Math.sin((pan+1)*Math.PI/4);
  for(let i=0;i<n&&from+i<N;i++){const v=sample(i/R,i)*smooth((length-i/R)/.02);dry[0][from+i]+=v*l;dry[1][from+i]+=v*r;wet[from+i]+=v*gain*echo;}}
const lowpass=()=>{let y=0;return(x,freq)=>y+=(x-y)*(1-E(-TAU*freq/R));};
function resonator(){let a=0,b=0;return(x,freq,width)=>{const q=E(-Math.PI*width/R),y=x*(1-q)*1.6+2*q*Math.cos(TAU*freq/R)*a-q*q*b;b=a;a=y;return y;};}
function ffmpeg(args,input){const run=spawnSync('ffmpeg',['-hide_banner',...args],{input,maxBuffer:1<<26});if(run.status)throw Error(String(run.stderr||run.error));return run;}

// Moving water is hundreds of small ringing bubbles, thrown up by every paddle stroke, over a faint wash.
{const until=T.nod+.4,a=lowpass(),b=lowpass(),push=t=>t<T.stop+.05?.3+.7*Math.max(0,Math.sin(t*TAU*2.1-.6)):.22;
  add(0,until,.132,-.15,.25,t=>b(a(rnd(),700),1100)*smooth(t/.3)*smooth((until-t)/.6)*push(t));
  for(let t=.02;t<until-.2;t+=.011){const u=rnd(),p=push(t)*smooth((until-t)/.7);if(Math.abs(rnd())>p)continue;const f=380*E(1.7*Math.abs(u)),k=f*.045+14,pan=Math.max(-.8,Math.min(.8,-.8+t*.65+rnd()*.35));
    add(t,Math.min(.12,5/k),.06*p*(420/f)**.35*(.4+.6*Math.abs(rnd())),pan,.35,x=>sin(f*x*(1+x*2.2))*E(-x*k)*smooth(x/.0015));}}
// The sunglasses click into place and glint.
{const a=resonator(),b=resonator();add(T.hit,.09,.4,.1,.35,t=>{const x=t<.0025?rnd():0;return a(x,1850,160)*1.5+b(x,820,120)*1.6+.16*sin(190*t)*E(-t*60);});}
[2217,2960,3520,4435].forEach((f,i)=>add(T.hit+.05+i*.034,.9,.03,.15+i*.12,1,t=>smooth(t/.004)*sin(f*t)*E(-t*6.5)));
// The quack is a real one, public domain (CC0): https://freesound.org/people/Mikes-MultiMedia/sounds/418509/ Only the rumble under it and the silence after it go.
{const raw=ffmpeg(['-v','error','-i',fileURLToPath(new URL('quack.mp3',import.meta.url)),'-af','highpass=f=170:p=2','-f','f32le','-ar',R,'-ac',1,'-']).stdout,duck=new Float32Array(new Uint8Array(raw).buffer),top=duck.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
  add(T.quack,.22,1.5,.05,.6,(t,i)=>duck[i]/top*smooth((.22-t)/.08));}
// A breath in, then the strike: a deep drum, a puff of air and a low D chord that slowly lets go.
{const l=lowpass();add(STRIKE-.35,.35,.5,0,.6,t=>l(rnd(),300+3500*(t/.35)**2)*(t/.35)**3);}
add(STRIKE,2.5,.6,0,.35,t=>Math.sin(TAU*(41*t+16*(1-E(-t*22))/2.2))*E(-t*2.1)*smooth(t/.003));
{const l=lowpass();add(STRIKE,.5,.6,0,.9,t=>l(rnd(),1800*E(-t*14)+90)*E(-t*9));}
[[38,.17,0],[45,.12,-.3],[50,.11,.3],[57,.07,-.4],[62,.05,.4],[66,.04,0]].forEach(([note,gain,pan])=>[-.09,.08].forEach(off=>{const f=440*2**((note+off-69)/12);
  add(STRIKE,2.42,gain,pan,.7,t=>{const open=1.5+9*smooth(t/.03)*E(-t*2.5);let s=0;for(let k=1;k<=16&&k*f<9000;k++)s+=Math.sin(TAU*k*f*t+k*.7)/k*E(-k/open);return s*smooth(t/.015)*smooth((2.42-t)/.12)*E(-t*1.1);});}));

// One large room around everything: four delays feeding each other. Then an even loudness, with the peaks held.
const size=[1423,1789,2179,2633].map(n=>({b:new Float32Array(n),i:0,f:0})),pcm=Buffer.alloc(N*8),as=['-f','f32le','-ar',R,'-ac',2,'-i','-'];
for(let n=0;n<N;n++){const o=size.map(d=>d.b[d.i]),sum=(o[0]+o[1]+o[2]+o[3])/2,room=[o[0]+o[2],o[1]+o[3]];size.forEach((d,k)=>{d.f+=((o[k]-sum)-d.f)*.45;d.b[d.i]=wet[n]*.4+d.f*.9;d.i=(d.i+1)%d.b.length;});
  for(const c of [0,1])pcm.writeFloatLE((dry[c][n]+room[c]*.5)*smooth((N-n)/(R*.4)),n*8+c*4);}
const loud=+String(ffmpeg([...as,'-af','ebur128','-f','null','-'],pcm).stderr).match(/I:\s+-?[\d.]+ LUFS/g).at(-1).match(/-?[\d.]+/)[0];
const out=process.argv[2]||fileURLToPath(new URL('../assets/sounds/intro.mp3',import.meta.url));
ffmpeg(['-v','error','-y',...as,'-af',`volume=${-17-loud}dB,alimiter=limit=0.84:attack=2:release=60:level=0`,'-b:a','128k','-map_metadata','-1',out],pcm);
console.log(out,LENGTH.toFixed(2)+' s');

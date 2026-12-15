let preloadPromise;
const assetRevision=new URL(import.meta.url).searchParams.get('v');
function asset(path,base){const url=new URL(path,base);if(assetRevision)url.searchParams.set('v',assetRevision);return url}
export function prefetchSpin(base){
 if(!preloadPromise)preloadPromise=new Promise(resolve=>{
  const image=new Image();
  image.onload=()=>resolve(image);
  image.onerror=()=>{preloadPromise=null;resolve(null)};
  image.src=asset('rotation.webp',base);
 });
 return preloadPromise;
}
export function initSpin(root=document,base=new URL('.',import.meta.url)){
const canvas=root.querySelector('#car'),ctx=canvas.getContext('2d',{alpha:false}),poster=root.querySelector('#poster'),status=root.querySelector('#loading'),detail=root.querySelector('#detail'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
const count=72,maxDecoded=24,maxPending=4,cache=new Map(),pending=new Map(),failedFrames=new Set();
let index=45,zoom=1,center={x:.5,y:.5},engaged=false,pointers=new Map(),pinch=null,motion=0,viewPosition=45,inertia=0,velocity=0,lastMove=0,displayPosition=45,paintedFrame=null,suspended=false,raf=0,lastRender=0,dirty=true,atlas=null,paintedPreview=false;
prefetchSpin(base).then(image=>{atlas=image;dirty=true;render()});
const wrap=n=>(Math.round(n)%count+count)%count;
const delta=(to,from)=>(to-from+108)%72-36;
function trim(){
 while(cache.size>maxDecoded){
  const victim=[...cache.keys()].find(n=>n!==paintedFrame&&n!==wrap(viewPosition)&&n!==45);
  if(victim===undefined)return;
  cache.get(victim).close();cache.delete(victim);
 }
}
function frame(n,priority){
 if(cache.has(n)||pending.has(n)||failedFrames.has(n)||pending.size>=maxPending)return;
 const controller=new AbortController();
 pending.set(n,controller);
 (async()=>{
  try{
   const response=await fetch(asset('scan-frames/'+String(n).padStart(2,'0')+'.webp',base),{signal:controller.signal,priority,cache:'force-cache'});
   if(!response.ok)throw Error('No se pudo cargar esa vista');
   const blob=await response.blob();
   const image=typeof createImageBitmap==='function'?await createImageBitmap(blob):await new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(blob),img=new Image();
    img.onload=()=>{URL.revokeObjectURL(url);img.close=()=>{};resolve(img)};
    img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Imagen no disponible'))};img.src=url;
   });
   if(controller.signal.aborted){image.close();return}
   cache.set(n,image);trim();
  }catch{
   if(!controller.signal.aborted)failedFrames.add(n);
  }finally{
   if(pending.get(n)===controller)pending.delete(n);
   render();
  }
 })();
}
function warm(target,direction){
 const wanted=[target,...(direction?[1,2,-1,3,-2,4,5,-3,6].map(n=>wrap(target+n*direction)):[1,-1,2,-2,3,-3,4,-4,5,-5,6,-6].map(n=>wrap(target+n)))];
 if(!cache.has(target)&&!pending.has(target)&&!failedFrames.has(target)&&pending.size>=maxPending){
  const victim=[...pending.keys()].sort((a,b)=>Math.abs(delta(target,b))-Math.abs(delta(target,a)))[0];
  if(Math.abs(delta(target,victim))>=5){pending.get(victim).abort();pending.delete(victim)}
 }
 for(const [i,n] of wanted.entries())frame(n,i===0?'high':'low');
}
function geometry(){const w=canvas.width,h=canvas.height,base=w/960,z=base*zoom;return {z,x:w/2-center.x*960*z,y:h/2-center.y*540*z}}
function paint(n,preview){
 const image=preview?atlas:cache.get(n);if(!image||!canvas.width||!canvas.height)return;
 if(!preview){cache.delete(n);cache.set(n,image)}
 const p=geometry();ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);
 if(preview)ctx.drawImage(image,(n%8)*448,Math.floor(n/8)*252,448,252,p.x,p.y,960*p.z,540*p.z);
 else ctx.drawImage(image,p.x,p.y,960*p.z,540*p.z);
 paintedFrame=n;paintedPreview=preview;detail.hidden=engaged;if(engaged)poster.hidden=true;
}
function render(){
 if(!suspended&&!raf)raf=requestAnimationFrame(draw);
}
function draw(now){
 raf=0;if(suspended)return;
 const dt=Math.min(32,lastRender?now-lastRender:16.7);lastRender=now;
 const difference=delta(viewPosition,displayPosition),dir=Math.sign(difference);
 const next=Math.abs(difference)<.18||pointers.size>0||reduced.matches?viewPosition:(displayPosition+dir*Math.min(Math.abs(difference),Math.max(.7,Math.abs(difference)*.45)*dt/16.7)+72)%72;
 const n=wrap(next),target=wrap(viewPosition);
 const moving=!!inertia||(pointers.size>0&&zoom<=1.05)||Math.abs(delta(viewPosition,next))>.18;
 if(atlas){if(!moving||zoom>1.05){frame(n,'high');if(n===45)warm(n,0)}}
 else warm(n,dir||Math.sign(velocity));
 const preview=!!atlas&&(moving&&zoom<=1.05||!cache.has(n));
 const available=preview||cache.has(n);
 if(available){
  displayPosition=next;
  if(n!==paintedFrame||preview!==paintedPreview||dirty||(engaged&&!poster.hidden))paint(n,preview);
  dirty=false;status.textContent='';
 }else if(failedFrames.has(n)){
  if(cache.has(target)){displayPosition=viewPosition;paint(target)}
  else if(failedFrames.has(target)){viewPosition=displayPosition;index=wrap(displayPosition);status.textContent='No se pudo cargar la vista. Intenta girar de nuevo.'}
 }else if(dirty&&paintedFrame!==null){paint(paintedFrame,paintedPreview);dirty=false}
 if(available&&Math.abs(delta(viewPosition,displayPosition))>.02)render();
}
function stopInertia(){cancelAnimationFrame(inertia);inertia=0;velocity=0}
function dragBy(amount){engage();zoom=1;center={x:.5,y:.5};viewPosition=(viewPosition+amount+7200)%72;index=wrap(viewPosition);render()}
function finishRotation(){viewPosition=wrap(viewPosition);index=viewPosition;render()}
function coast(){if(matchMedia('(prefers-reduced-motion: reduce)').matches||Math.abs(velocity)<.002){finishRotation();return;}let time=performance.now();const step=now=>{const dt=Math.min(32,now-time);time=now;velocity*=Math.pow(.87,dt/16.67);dragBy(velocity*dt);if(Math.abs(velocity)>.0008)inertia=requestAnimationFrame(step);else{inertia=0;finishRotation()}};inertia=requestAnimationFrame(step)}
function engage(){suspended=false;engaged=true;dirty=true}
function rotate(amount){stopInertia();++motion;engage();zoom=1;center={x:.5,y:.5};index=wrap(index+amount);viewPosition=index;root.querySelector('#detail').textContent='Desliza para girar';render()}
function setZoom(value){stopInertia();viewPosition=wrap(displayPosition);index=viewPosition;engage();const next=Math.max(1,Math.min(3.5,value));if(next<zoom&&zoom>1){const scale=(next-1)/(zoom-1);center={x:.5+(center.x-.5)*scale,y:.5+(center.y-.5)*scale}}zoom=next;render()}
function reset(){suspended=false;stopInertia();++motion;index=45;viewPosition=45;displayPosition=45;zoom=1;center={x:.5,y:.5};engaged=false;dirty=true;poster.hidden=false;root.querySelector('#detail').hidden=false;root.querySelector('#detail').textContent='Desliza para girar';render()}
// Internal return to the shared master before changing experience; no pose controls.
async function centerCamera(){
 stopInertia();const ticket=++motion;engage();const oldZoom=zoom,oldCenter={...center};
 for(let step=1;step<=12;step++){if(ticket!==motion)return false;const t=step/12,e=t*t*(3-2*t);zoom=oldZoom+(1-oldZoom)*e;dirty=true;center={x:oldCenter.x+(.5-oldCenter.x)*e,y:oldCenter.y+(.5-oldCenter.y)*e};render();await new Promise(r=>setTimeout(r,16))}
 index=45;viewPosition=45;render();const deadline=performance.now()+10000;
 while(Math.abs((45-displayPosition+108)%72-36)>.02){if(ticket!==motion||performance.now()>deadline)return false;await new Promise(r=>setTimeout(r,16))}
 return true;
}
canvas.onpointerdown=e=>{stopInertia();lastMove=performance.now();failedFrames.clear();++motion;canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});pinch=null;};
canvas.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const [a,b]=[...pointers.values()],distance=Math.hypot(a.x-b.x,a.y-b.y);velocity=0;if(pinch)setZoom(zoom*distance/pinch);pinch=distance;return;}pinch=null;const dx=e.clientX-old.x,dy=e.clientY-old.y;if(zoom>1.05){const rect=canvas.getBoundingClientRect(),p=geometry();center.x=Math.max(0,Math.min(1,center.x-dx/rect.width*canvas.width/(960*p.z)));center.y=Math.max(0,Math.min(1,center.y-dy/rect.height*canvas.height/(540*p.z)));engage();render();}else{const now=performance.now(),dt=Math.max(8,now-lastMove);velocity=Math.max(-.045,Math.min(.045,-dx/6.5/dt));lastMove=now;dragBy(-dx/6.5)}};
canvas.addEventListener('pointerup',e=>{pointers.delete(e.pointerId);pinch=null;if(pointers.size===0&&zoom<=1.05){if(performance.now()-lastMove>100)velocity=0;coast()}});
for(const name of ['pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>{pointers.delete(e.pointerId);pinch=null;if(name==='pointercancel'){stopInertia();if(zoom<=1.05)finishRotation()}});

canvas.onkeydown=e=>{if(['ArrowLeft','ArrowRight','+','-','Home','Escape'].includes(e.key))e.preventDefault();if(e.key==='ArrowLeft')rotate(-1);if(e.key==='ArrowRight')rotate(1);if(e.key==='+')setZoom(zoom+.25);if(e.key==='-')setZoom(zoom-.25);if(e.key==='Home'||e.key==='Escape')centerCamera()};
canvas.addEventListener('wheel',event=>{if(event.ctrlKey){event.preventDefault();setZoom(zoom*Math.exp(-event.deltaY*.01))}},{passive:false});
new ResizeObserver(()=>{
 const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
 if(!w||!h||(w===canvas.width&&h===canvas.height))return;
 canvas.width=w;canvas.height=h;dirty=true;render();
}).observe(canvas);
window.addEventListener('pagehide',event=>{
 if(event.persisted)return;
 for(const controller of pending.values())controller.abort();
 pending.clear();for(const image of cache.values())image.close();cache.clear();
});
window.tasmanSpin={reset,center:centerCamera,stop:()=>{
 ++motion;suspended=true;viewPosition=displayPosition;stopInertia();pointers.clear();pinch=null;cancelAnimationFrame(raf);raf=0;
 for(const controller of pending.values())controller.abort();pending.clear();
},getState:()=>({index:wrap(displayPosition),desiredIndex:index,viewPosition,displayPosition,renderMode:'whole-frame',zoom,center:{...center},atlasReady:!!atlas,usingPreview:paintedPreview,decodedFrames:cache.size,pendingFrames:pending.size,engaged,isCoasting:!!inertia,cameraAtRest:!inertia&&Math.abs(delta(viewPosition,displayPosition))<.02})};
reset();

return window.tasmanSpin;
}
if(!document.querySelector('#campaign'))initSpin();

const assetRevision=new URL(import.meta.url).searchParams.get('v');
const normalized=n=>(Math.round(n)%72+72)%72;
const introFrame=45;
const anchors=[0,-4,4,-8,8,-24,24,36,-16,16,-32,32,-12,12,-20,20,-28,28].map(n=>normalized(introFrame+n));
const warmed=new Map(),warming=new Map();
let preloader=null;
function asset(path,base){const url=new URL(path,base);if(assetRevision)url.searchParams.set('v',assetRevision);return url}
function urlFor(n,base){return asset('intro-v1/'+String(n).padStart(2,'0')+'.webp',base)}
export function prefetchSpin(base){
 if(preloader||navigator.connection?.saveData||/^(slow-)?2g$/.test(navigator.connection?.effectiveType||''))return preloader;
 const queue=[introFrame,normalized(introFrame-1),normalized(introFrame+1),normalized(introFrame-3),normalized(introFrame+3)];
 const worker=async()=>{while(queue.length&&!document.hidden){
  const n=queue.shift(), key=urlFor(n,base).href;
  const work=(async()=>{try{
   const response=await fetch(key,{priority:'low',cache:'force-cache'});
   if(response.ok){const blob=await response.blob();warmed.set(key,blob);return blob}
  }catch{}})();
  warming.set(key,work);
  await work;warming.delete(key);
 }};
 return preloader=Promise.all([worker(),worker()]);
}
export function initSpin(root=document,base=new URL('.',import.meta.url),{onGestureFrame=()=>{}}={}){
const canvas=root.querySelector('#car'),ctx=canvas.getContext('2d',{alpha:false}),poster=root.querySelector('#poster'),status=root.querySelector('#loading'),detail=root.querySelector('#detail'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
const count=72,maxDecoded=26,maxPending=4,cache=new Map(),pending=new Map(),failedFrames=new Set();
let index=45,zoom=1,center={x:.5,y:.5},engaged=false,pointers=new Map(),pinch=null,motion=0,viewPosition=45,inertia=0,velocity=0,lastMove=0,displayPosition=45,paintedFrame=null,suspended=false,raf=0,lastRender=0,dirty=true,anchorCursor=0,preservePose=false,gesturePainted=false;
const wrap=n=>(Math.round(n)%count+count)%count;
const delta=(to,from)=>(to-from+108)%72-36;
function trim(){
 while(cache.size>maxDecoded){
  const victim=[...cache.keys()].find(n=>n!==paintedFrame&&n!==wrap(viewPosition)&&!anchors.includes(n));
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
   const url=urlFor(n,base).href;
   let blob=warmed.get(url)||await warming.get(url);
   if(controller.signal.aborted)return;
   if(!blob){
    const response=await fetch(url,{signal:controller.signal,priority,cache:'force-cache'});
    if(!response.ok)throw Error('No se pudo cargar esa vista');
    blob=await response.blob();
   }
   warmed.delete(url);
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
 // Reserve two slots for the exact angle and the next likely angle.
 frame(target,'high');
 if(direction){frame(wrap(target+2*direction),'high');frame(wrap(target+direction),'low')}
 const idle=!pointers.size&&!inertia;
 if(idle){
  while(pending.size<maxPending&&anchorCursor<anchors.length){const n=anchors[anchorCursor++];frame(n,'low')}
 }else if(pending.size<maxPending){
  const n=anchors.find(n=>!cache.has(n)&&!pending.has(n)&&warmed.has(urlFor(n,base).href));
  if(n!==undefined)frame(n,'low');
 }
}
function geometry(){const w=canvas.width,h=canvas.height,base=w/960,z=base*zoom;return {z,x:w/2-center.x*960*z,y:h/2-center.y*540*z}}
function paint(n){
 const image=cache.get(n);if(!image||!canvas.width||!canvas.height)return;
 cache.delete(n);cache.set(n,image);
 const p=geometry();ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,p.x,p.y,960*p.z,540*p.z);
 paintedFrame=n;detail.hidden=engaged||preservePose;if(engaged||preservePose)poster.hidden=true;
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
 warm(n,dir||Math.sign(velocity));
 const exact=cache.has(n);
 const near=exact?n:[...cache.keys()].reduce((best,i)=>best===null||Math.abs(delta(i,n))<Math.abs(delta(best,n))?i:best,null);
 if(near!==null){
  displayPosition=next;
  const backward=dir&&paintedFrame!==null&&dir*delta(near,paintedFrame)<0&&pointers.size>0;
  if(!backward&&(near!==paintedFrame||dirty||(engaged&&!poster.hidden)))paint(near);
  dirty=false;status.textContent='';
  if(preservePose&&engaged&&!gesturePainted&&paintedFrame!==null&&Math.abs(delta(paintedFrame,target))<=3){
   gesturePainted=true;preservePose=false;onGestureFrame({index:paintedFrame});
  }
 }else if(failedFrames.has(n)){
  status.textContent='No se pudo cargar la vista. Intenta girar de nuevo.';
 }
 if((exact||near!==null)&&Math.abs(delta(viewPosition,displayPosition))>.02)render();
 if(n!==target&&pending.size<maxPending)frame(target,'high');
}
function stopInertia(){cancelAnimationFrame(inertia);inertia=0;velocity=0}
function dragBy(amount){engage();zoom=1;center={x:.5,y:.5};viewPosition=(viewPosition+amount+7200)%72;index=wrap(viewPosition);render()}
function finishRotation(){viewPosition=wrap(viewPosition);index=viewPosition;render()}
function coast(){if(matchMedia('(prefers-reduced-motion: reduce)').matches||Math.abs(velocity)<.002){finishRotation();return;}let time=performance.now();const step=now=>{const dt=Math.min(32,now-time);time=now;velocity*=Math.pow(.87,dt/16.67);dragBy(velocity*dt);if(Math.abs(velocity)>.0008)inertia=requestAnimationFrame(step);else{inertia=0;finishRotation()}};inertia=requestAnimationFrame(step)}
function engage(){suspended=false;engaged=true;dirty=true}
function rotate(amount){stopInertia();++motion;engage();zoom=1;center={x:.5,y:.5};index=wrap(index+amount);viewPosition=index;root.querySelector('#detail').textContent='Desliza para girar';render()}
function setZoom(value){stopInertia();viewPosition=wrap(displayPosition);index=viewPosition;engage();const next=Math.max(1,Math.min(3.5,value));if(next<zoom&&zoom>1){const scale=(next-1)/(zoom-1);center={x:.5+(center.x-.5)*scale,y:.5+(center.y-.5)*scale}}zoom=next;render()}
function reset({startAt=introFrame,preservePose:hold=false}={}){
 suspended=false;stopInertia();++motion;
 index=viewPosition=displayPosition=wrap(startAt);zoom=1;center={x:.5,y:.5};
 engaged=false;preservePose=hold;gesturePainted=false;dirty=true;
 poster.hidden=hold;detail.hidden=hold;detail.textContent='Desliza para girar';render();
}
// Internal return to the shared master before changing experience; no pose controls.
async function centerCamera(){
 stopInertia();const ticket=++motion;engage();const oldZoom=zoom,oldCenter={...center};
 for(let step=1;step<=12;step++){if(ticket!==motion)return false;const t=step/12,e=t*t*(3-2*t);zoom=oldZoom+(1-oldZoom)*e;dirty=true;center={x:oldCenter.x+(.5-oldCenter.x)*e,y:oldCenter.y+(.5-oldCenter.y)*e};render();await new Promise(r=>setTimeout(r,16))}
 index=45;viewPosition=45;render();const deadline=performance.now()+10000;
 while(Math.abs((45-displayPosition+108)%72-36)>.02){if(ticket!==motion||performance.now()>deadline)return false;await new Promise(r=>setTimeout(r,16))}
 return true;
}
canvas.onpointerdown=e=>{stopInertia();lastMove=performance.now();failedFrames.clear();++motion;canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});pinch=null;};
canvas.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId);if(preservePose&&!engaged&&pointers.size===1&&Math.hypot(e.clientX-old.x,e.clientY-old.y)<5)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const [a,b]=[...pointers.values()],distance=Math.hypot(a.x-b.x,a.y-b.y);velocity=0;if(pinch===null){pinch=distance;return}if(preservePose&&!engaged&&Math.abs(distance-pinch)<5)return;setZoom(zoom*distance/pinch);pinch=distance;return;}pinch=null;const dx=e.clientX-old.x,dy=e.clientY-old.y;if(zoom>1.05){const rect=canvas.getBoundingClientRect(),p=geometry();center.x=Math.max(0,Math.min(1,center.x-dx/rect.width*canvas.width/(960*p.z)));center.y=Math.max(0,Math.min(1,center.y-dy/rect.height*canvas.height/(540*p.z)));engage();render();}else{const now=performance.now(),dt=Math.max(8,now-lastMove);velocity=Math.max(-.045,Math.min(.045,-dx/6.5/dt));lastMove=now;dragBy(-dx/6.5)}};
canvas.addEventListener('pointerup',e=>{pointers.delete(e.pointerId);pinch=null;if(pointers.size===0&&zoom<=1.05){if(performance.now()-lastMove>100)velocity=0;if(!preservePose||engaged)coast()}});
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
 ++motion;suspended=true;viewPosition=displayPosition;anchorCursor=0;stopInertia();pointers.clear();pinch=null;cancelAnimationFrame(raf);raf=0;
 for(const controller of pending.values())controller.abort();pending.clear();
},getState:()=>({index:paintedFrame??wrap(displayPosition),desiredIndex:index,viewPosition,displayPosition,renderMode:'whole-frame',zoom,center:{...center},exactAngle:paintedFrame===wrap(displayPosition),decodedFrames:cache.size,pendingFrames:pending.size,engaged,isCoasting:!!inertia,cameraAtRest:!inertia&&Math.abs(delta(viewPosition,displayPosition))<.02})};
reset();

return window.tasmanSpin;
}
if(!document.querySelector('#campaign'))initSpin();

import {mediaSources} from './media-sources.js?v=tasman-carga-278cd9ed2852';
import {createImpactHaptics} from './haptics.js?v=tasman-final-d47c30d06e68';
import {mediaCues} from './media-cues.js?v=tasman-final-d47c30d06e68';
import {initSpin,prefetchSpin} from './spin/spin.js?v=tasman-final-d47c30d06e68';
const $=s=>document.querySelector(s),panel=$('#panel'),status=$('#status'),visited=new Set();let video=$('#film');let state='entry',current=null,muted=false,needsAudioGesture=false,impactFired=false,skipped=false,lastMediaTime=0,spin=null,frameCallback=null,playToken=0,spinPreloaded=false,navigation=0;const IMPACT=mediaCues.introImpactSeconds,haptics=createImpactHaptics();let waitingForIntroTouch=false,splashTimer=null,splashFadeTimer=null;const splashDuration=3000;let splashStartedAt=null,introStartedAt=null;
const missions=[{id:'xtrek',name:'X-TREK · Modo Roca',value:'X-TREK',unit:'+ Modo Roca',text:'Control y apoyos en terreno rocoso.',chips:'4WD 4L · e-LD · Ground View Monitor'},{id:'vadeo',name:'Vadeo',value:'800',unit:'mm',text:'Capacidad de vadeo según versión y condiciones.',chips:'A 7 km/h · Toma de aire elevada'},{id:'storm',name:'Control de estabilidad',value:'ESC',unit:'Control electrónico de estabilidad',text:'Ayuda a recuperar la trayectoria cuando se detecta pérdida de estabilidad.',chips:'Curva · Control de estabilidad'},{id:'cargo',name:'Carga en la paila',value:'1,2',unit:'toneladas',text:'Carga útil de hasta 1,2 t según versión.',chips:'Rieles ajustables · Gradas laterales'},{id:'trailer',name:'Remolque',value:'3.500',unit:'kg',text:'Con control integrado de freno de remolque.',chips:'Enganche · Conjunto en marcha'},{id:'interior',name:'Interior y tecnología',value:'5',unit:'asistentes ADAS',text:'Cabina original, panel panorámico y dos cargadores inalámbricos.',chips:'LFA 2 · FCA 2 · SCC · SVM 360° · BVM'}];
const missionLabels={xtrek:'X-TREK',vadeo:'Vadeo',storm:'Estabilidad',cargo:'Carga',trailer:'Remolque',interior:'Interior'};
function missionIcon(id){const shapes={xtrek:'<path d="m3 19 6-12 4 7 3-10 6 15H3Z"/>',vadeo:'<path d="M3 7q3-4 6 0t6 0t6 0M3 13q3-4 6 0t6 0t6 0M3 19q3-4 6 0t6 0t6 0"/>',storm:'<path d="m6 10 2-5h8l2 5M5 10h14v7H5zM8 17v3m8-3v3M8 13h1m6 0h1M2 5 1 8m21-3-1 3"/>',cargo:'<path d="m12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5M12 13v9"/>',trailer:'<path d="M3 6h14v11H3zM17 13h5v4h-3"/><circle cx="6" cy="19" r="2"/><circle cx="14" cy="19" r="2"/>',interior:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="m4 8 6 3m10-3-6 3m-2 3v7"/>'};return `<svg class="mission-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[id]}</svg>`}
function setState(next){state=next;document.body.dataset.state=next;status.textContent='';if(next!=='splash'){clearTimeout(splashTimer);clearTimeout(splashFadeTimer);$('#splash').hidden=true;$('#campaign').inert=false}}
function cancelHaptic(){haptics.cancel();$('#scene').classList.remove('intro-impact')}
function checkImpact(time){if(state!=='intro'||skipped||impactFired||video.paused||video.seeking)return;if(lastMediaTime<IMPACT&&time>=IMPACT){impactFired=true;haptics.impact(time);if(!matchMedia('(prefers-reduced-motion: reduce)').matches){$('#scene').classList.remove('intro-impact');void $('#scene').offsetWidth;$('#scene').classList.add('intro-impact')}}lastMediaTime=time}
let trailerHandoff=null;
function alignTrailer(time){
 if(!trailerHandoff)return;
 const t=Math.max(0,Math.min(1,time,(19.8-time)/.8));
 const easing=t*t*(3-2*t);
 const offset=trailerHandoff.offset*(video.clientWidth/trailerHandoff.width)*(1-easing);
 video.style.objectPosition=`50% calc(50% + ${offset}px)`;
}
function tick(_,metadata){checkImpact(metadata.mediaTime);alignTrailer(metadata.mediaTime);if(state==='intro'&&metadata.mediaTime>=13.5&&!spinPreloaded){spinPreloaded=true;prefetchSpin(new URL('./spin/',import.meta.url))}if(state==='intro'&&metadata.mediaTime>=mediaCues.introHandoffSeconds)showStudio();frameCallback=video.requestVideoFrameCallback(tick)}
if('requestVideoFrameCallback'in video)frameCallback=video.requestVideoFrameCallback(tick);else video.addEventListener('timeupdate',()=>{checkImpact(video.currentTime);alignTrailer(video.currentTime);if(state==='intro'&&video.currentTime>=mediaCues.introHandoffSeconds)showStudio()});
const videoPool=new Map([['intro',video]]);
let warmupStarted=false;
let introMediaReady=null;
const startButton=$('#start-video');
function hideStartButton(){startButton.hidden=true}
function offerStart(){if(['intro','mission'].includes(state)){startButton.textContent=state==='intro'?'Iniciar experiencia':'Reproducir video';startButton.hidden=false}}
async function loadIntro(element){
 try{
  const response=await fetch(mediaSource('intro'),{cache:'force-cache',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Intro HTTP '+response.status);
  const bytes=await response.blob();if(bytes.size<1024)throw Error('Intro incompleta');
  element.src=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
 }catch{element.src=mediaSource('intro')}
 element.preload='auto';element.dataset.prepared='true';element.load();
}
startButton.addEventListener('click',()=>{
 hideStartButton();
 if(state==='splash'){intro();return}
 if(!['intro','mission'].includes(state))return;
 if(video.readyState===0)video.load();
 video.muted=muted;
 video.play().catch(()=>{video.muted=true;video.play().catch(offerStart)});
});
function mediaSource(scene){return new URL(mediaSources[scene].file,import.meta.url).href}
function bindVideo(element,scene){
 element.addEventListener('pause',()=>{if(element===video)cancelHaptic()});
 element.addEventListener('seeking',()=>{if(element===video)cancelHaptic()});
 element.addEventListener('seeked',()=>{if(element===video){lastMediaTime=element.currentTime;if(lastMediaTime>=IMPACT)impactFired=true}});
 element.addEventListener('volumechange',()=>{if(element===video)syncSpeaker()});
 element.addEventListener('playing',()=>{if(element===video){hideStartButton();status.textContent='';if(scene==='intro')warmMissions()}});
 element.onended=()=>{if(element!==video)return;if(state==='intro')showStudio();else if(state==='mission'){visited.add(missions[current].id);menu()}};
 element.onerror=()=>{if(element===video&&element.getAttribute('src'))status.textContent='No se pudo cargar el video. Revisa tu conexión y toca el video para reintentar.'};
 element.addEventListener('pointerdown',()=>{if(element!==video||!['intro','mission'].includes(state))return;if(element.error)element.load();if(element.paused)element.play().catch(()=>{})});
}
function pooledVideo(scene){
 if(videoPool.has(scene))return videoPool.get(scene);
 const element=document.createElement('video');element.playsInline=true;element.preload='none';element.hidden=true;element.poster=new URL('media/scan-handoff.webp',import.meta.url).href;
 element.dataset.scene=scene;element.src=mediaSource(scene);bindVideo(element,scene);$('#scene').append(element);videoPool.set(scene,element);return element;
}
function prepareVideo(scene){const element=pooledVideo(scene);element.preload='auto';if(!element.dataset.prepared){element.dataset.prepared='true';if(!element.getAttribute('src'))element.src=mediaSource(scene);element.load()}return element}
function warmMissions(){
 if(warmupStarted||document.hidden)return;warmupStarted=true;
 const queue=missions.map(m=>m.id);
 const worker=async()=>{while(queue.length){
  if(document.hidden){await new Promise(resolve=>{const visible=()=>{if(!document.hidden){document.removeEventListener('visibilitychange',visible);resolve()}};document.addEventListener('visibilitychange',visible)})}
  const element=prepareVideo(queue.shift());
  await new Promise(resolve=>{let timer;const ready=()=>{clearTimeout(timer);element.removeEventListener('canplay',ready);element.removeEventListener('error',ready);resolve()};if(element.readyState>=3)return resolve();element.addEventListener('canplay',ready,{once:true});element.addEventListener('error',ready,{once:true});timer=setTimeout(ready,6000)});
  // Retain the playable buffer; let the browser limit further background traffic.
  if(element!==video)element.preload='metadata';
 }};void worker();void worker();
}
function activateVideo(scene){
 const next=prepareVideo(scene);if(next===video)return;
 if(frameCallback!==null&&video.cancelVideoFrameCallback)video.cancelVideoFrameCallback(frameCallback);
 video.pause();video.hidden=true;video.removeAttribute('id');video=next;video.id='film';
 if('requestVideoFrameCallback'in video)frameCallback=video.requestVideoFrameCallback(tick);
 else video.addEventListener('timeupdate',()=>{if(next===video){checkImpact(video.currentTime);alignTrailer(video.currentTime)}});
}
bindVideo(video,'intro');
function stop({keepMedia=false}={}){hideStartButton();waitingForIntroTouch=false;spin?.stop();++playToken;video.pause();cancelHaptic();video.hidden=true;if(trailerHandoff){video.setAttribute('poster',trailerHandoff.poster);trailerHandoff=null;video.style.removeProperty('object-position')}// Keep source and buffered bytes for the next visit.
}
function showStudio(){++navigation;stop();warmMissions();setState('studio');$('#hero').hidden=true;$('#explorer').hidden=false;if(!spin)spin=initSpin($('#explorer'),new URL('./spin/',import.meta.url));else spin.reset();panel.innerHTML='<button class="primary" id="open-menu">EXPLORAR LAS EXPERIENCIAS</button>';$('#open-menu').onclick=menu}
async function centerCamera(){const camera=spin?.getState();if(camera&&(Math.abs((camera.displayPosition-45+108)%72-36)>.02||camera.zoom>1.01||!camera.cameraAtRest))return await spin.center();return true}
async function menu(){warmMissions();const ticket=++navigation;if(state==='studio'&&!(await centerCamera()))return;if(ticket!==navigation)return;stop();setState('menu');$('#hero').hidden=true;$('#explorer').hidden=false;if(!spin)spin=initSpin($('#explorer'),new URL('./spin/',import.meta.url));else spin.reset();panel.innerHTML='<h2>¿Qué quieres explorar?</h2><div class="grid">'+missions.map((m,i)=>`<button data-mission="${i}" aria-label="${m.name}${visited.has(m.id)?' · Explorada':''}" class="${visited.has(m.id)?'is-visited':''}">${missionIcon(m.id)}<span class="mission-label"><span class="card-number">0${i+1}</span><span class="card-name">${missionLabels[m.id]}</span></span></button>`).join('')+'</div>';for(const b of panel.querySelectorAll('[data-mission]')){b.onclick=()=>mission(+b.dataset.mission);for(const event of ['pointerenter','focus','pointerdown'])b.addEventListener(event,()=>prepareVideo(missions[+b.dataset.mission].id),{passive:true})}}
function syncSpeaker(){const quiet=video.muted;const button=$('#sound-toggle');button.dataset.muted=String(quiet);button.setAttribute('aria-label',quiet?'Activar sonido':'Silenciar sonido');button.setAttribute('aria-pressed',String(!quiet))}

$('#sound-toggle').onclick=()=>{muted=!video.muted;video.muted=muted;needsAudioGesture=false;syncSpeaker()};
syncSpeaker();
async function play(scene, studioBounds){
 const token=++playToken;if(scene==='intro'&&introMediaReady){video.hidden=false;await introMediaReady;if(token!==playToken)return}activateVideo(scene);const playingVideo=video;video.hidden=false;$('#hero').hidden=true;$('#explorer').hidden=true;video.controls=false;video.muted=muted;
 if(studioBounds?.width){
  const bounds=video.getBoundingClientRect();
  trailerHandoff={offset:(studioBounds.top+studioBounds.bottom-bounds.top-bounds.bottom)/2,width:bounds.width,poster:video.getAttribute('poster')};
  video.poster=new URL('media/master.webp',import.meta.url).href;
  alignTrailer(0);
 }
 if(video.currentTime>.01)video.currentTime=0;
 const watchdog=setTimeout(()=>{if(token===playToken&&playingVideo.currentTime===0)offerStart()},3500);
 try{
  try{await playingVideo.play()}catch(error){if(token!==playToken)return;if(error.name!=='NotAllowedError')throw error;needsAudioGesture=true;playingVideo.muted=true;await playingVideo.play()}
  if(token!==playToken){if(playingVideo!==video)playingVideo.pause();return}
  needsAudioGesture=false;hideStartButton();
 }catch{if(token===playToken)offerStart()}
 finally{clearTimeout(watchdog)}
}

function intro(){++navigation;const fromSplash=state==='splash';if(fromSplash)introStartedAt=performance.now();stop({keepMedia:fromSplash});setState('intro');current=null;impactFired=false;skipped=false;lastMediaTime=0;panel.innerHTML='<p class="eyebrow">KIA TASMAN</p><h1>Explora lo que te mueve.</h1><p>Descubre cada detalle.</p>';play('intro')}
async function mission(i){const ticket=++navigation;if((state==='studio'||state==='menu')&&!(await centerCamera()))return;if(ticket!==navigation)return;const m=missions[i];const studioBounds=m.id==='trailer'?$('#car').getBoundingClientRect():null;stop();current=i;setState('mission');panel.innerHTML=`<p class="eyebrow">${String(i+1).padStart(2,'0')} / 06 · ${m.name}</p><h2 class="value">${m.value} <small>${m.unit}</small></h2><p>${m.text}</p><p class="chips">${m.chips}</p>`;play(m.id,studioBounds)}

let resumeOnVisible=false;
document.addEventListener('visibilitychange',()=>{if(document.hidden){resumeOnVisible=!video.paused;video.pause();cancelHaptic()}else if(resumeOnVisible&&['intro','mission'].includes(state)){resumeOnVisible=false;video.play().catch(()=>{video.muted=true;video.play().catch(()=>{})})}});
function splash(){
 ++navigation;stop();setState('splash');splashStartedAt=performance.now();$('#splash').hidden=false;$('#splash').classList.remove('fading');$('#campaign').inert=true;$('#hero').hidden=true;$('#explorer').hidden=true;
 introMediaReady=loadIntro(video);
 splashFadeTimer=setTimeout(()=>{if(state==='splash')$('#splash').classList.add('fading')},splashDuration-300);
 splashTimer=setTimeout(()=>{if(state==='splash')intro()},splashDuration);
}
// Plain-text instruction only on the splash. Any optional touch primes audio.
$('#splash').addEventListener('pointerdown',()=>{if(state!=='splash')return;muted=false;needsAudioGesture=false;intro()});
async function loadBookingContact() {
 const response = await fetch(new URL('./contacto.txt', import.meta.url), {cache:'no-cache'});
 if (!response.ok) return;
 const number = (await response.text()).replace(/[\s().-]/g, '').replace(/^\+/, '');
 if (!/^[1-9]\d{6,14}$/.test(number)) return;

 const link = $('#book-drive');
 const destination = new URL(number, 'https://wa.me/');
 destination.searchParams.set('text', link.dataset.message);
 link.href = destination.href;
 $('#booking').hidden = false;
}

loadBookingContact().catch(() => {});
splash();
window.__tasmanExperience={enter:intro,skipIntro:()=>{skipped=true;showStudio()},menu,showMission:mission,getState:()=>({state,current,splashDurationMs:splashDuration,splashStartedAt,introStartedAt,impactAt:IMPACT,completed:[...visited],impactFired,videoTime:video.currentTime,muted:video.muted,userMuted:muted,waitingForIntroTouch,haptics:haptics.getState(),audioNeedsGesture:needsAudioGesture,mediaVersions:mediaSources,bufferedVideos:[...videoPool].map(([scene,element])=>({scene,readyState:element.readyState,buffered:element.buffered.length?element.buffered.end(0):0})),spin:spin?.getState()})};

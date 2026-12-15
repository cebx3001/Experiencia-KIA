import {mediaSources} from './media-sources.js?v=tasman-entrega-aprobada-v2';
import {createImpactHaptics} from './haptics.js?v=tasman-final-d47c30d06e68';
import {mediaCues} from './media-cues.js?v=tasman-final-d47c30d06e68';
import {initSpin,prefetchSpin} from './spin/spin.js?v=kia-giro-fiel-v2';
const $=s=>document.querySelector(s),panel=$('#panel'),status=$('#status'),visited=new Set(),video=$('#film');let state='entry',current=null,muted=false,needsAudioGesture=false,impactFired=false,lastMediaTime=0,spin=null,frameCallback=null,playToken=0,navigation=0,spinPreloaded=false;const IMPACT=mediaCues.introImpactSeconds,EXPLORE_AFTER_LANDING=IMPACT+.4,haptics=createImpactHaptics();let waitingForIntroTouch=false,splashTimer=null,splashFadeTimer=null;const splashDuration=3000;let splashStartedAt=null,introStartedAt=null;
const missions=[{"id":"xtrek","name":"Bloqueo del diferencial","value":"Bloqueo","unit":"del diferencial","text":"Única en su segmento con bloqueo mecánico del diferencial, optimiza la tracción al permitir que ambas ruedas del eje giren a la misma velocidad, facilitando la conducción en terrenos difíciles","chips":"Bloqueo mecánico del diferencial"},{"id":"vadeo","name":"Vadeo","value":"800","unit":"mm","text":"Capacidad de vadeo según versión y condiciones.","chips":"A 7 km/h · Toma de aire elevada"},{"id":"cargo","name":"Carga en el balde","value":"1.2","unit":"toneladas","text":"Carga útil de hasta 1.2 t según versión.","chips":"Rieles ajustables · Gradas laterales"},{"id":"trailer","name":"Remolque","value":"3.5T*","unit":"","text":"Con control integrado de freno de remolque. *Capacidad según versión y condiciones.","chips":"Enganche · Casa rodante"},{"id":"interior","name":"Interior y tecnología","value":"Interior","unit":"y tecnología","text":"Arranca con un toque, carga tu celular sin cables y asegura la camioneta al estacionar.","chips":"Botón de encendido · Cargador inalámbrico · Freno de mano electrónico"}];
const missionLabels={xtrek:'Bloqueo del diferencial',vadeo:'Vadeo',cargo:'Carga',trailer:'Remolque',interior:'Interior'};
function missionIcon(id){const shapes={xtrek:'<path d="m3 19 6-12 4 7 3-10 6 15H3Z"/>',vadeo:'<path d="M3 7q3-4 6 0t6 0t6 0M3 13q3-4 6 0t6 0t6 0M3 19q3-4 6 0t6 0t6 0"/>',storm:'<path d="m6 10 2-5h8l2 5M5 10h14v7H5zM8 17v3m8-3v3M8 13h1m6 0h1M2 5 1 8m21-3-1 3"/>',cargo:'<path d="m12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5M12 13v9"/>',trailer:'<path d="M3 6h14v11H3zM17 13h5v4h-3"/><circle cx="6" cy="19" r="2"/><circle cx="14" cy="19" r="2"/>',interior:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="m4 8 6 3m10-3-6 3m-2 3v7"/>'};return `<svg class="mission-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[id]}</svg>`}
function setState(next){state=next;document.body.dataset.state=next;status.textContent='';introTapZone.hidden=true;exploreButton.hidden=next!=='studio';explorePosition.hidden=next!=='intro'&&next!=='studio';if(next!=='splash'){clearTimeout(splashTimer);clearTimeout(splashFadeTimer);$('#splash').hidden=true;$('#campaign').inert=false}}
function cancelHaptic(){haptics.cancel();$('#scene').classList.remove('intro-impact')}
function checkImpact(time){if(state!=='intro'||impactFired||video.paused||video.seeking)return;if(lastMediaTime<IMPACT&&time>=IMPACT){impactFired=true;haptics.impact(time);if(!matchMedia('(prefers-reduced-motion: reduce)').matches){$('#scene').classList.remove('intro-impact');void $('#scene').offsetWidth;$('#scene').classList.add('intro-impact')}}lastMediaTime=time}
let trailerHandoff=null;
function alignTrailer(time){
 if(!trailerHandoff)return;
 const t=Math.max(0,Math.min(1,time,(19.8-time)/.8));
 const easing=t*t*(3-2*t);
 const offset=trailerHandoff.offset*(video.clientWidth/trailerHandoff.width)*(1-easing);
 video.style.objectPosition=`50% calc(50% + ${offset}px)`;
}
const startButton=$('#start-video'),exploreButton=$('#explore-experiences'),introTapZone=$('#intro-tap-zone'),explorePosition=$('#explore-position');
const openingPoster=video.getAttribute('poster');
const scenePoster=new URL('media/scan-handoff.webp',import.meta.url).href;
let activeScene=null,mediaEpoch=0,resumeOnVisible=false;
let enteredExperience=false;
const returnPose=$('#return-pose');
function captureReturnPose(){
 if(state!=='mission'||!activeScene||video.readyState<2||!video.videoWidth||!video.videoHeight)return false;
 const w=video.videoWidth,h=video.videoHeight;
 // The portrait videos have black headroom and footroom. Keep the whole truck
 // at native size, framing only that center band in the shorter menu scene.
 const height=h>w?Math.min(h,Math.round(w*2/3)):h;
 try{
  if(returnPose.width!==w||returnPose.height!==height){returnPose.width=w;returnPose.height=height}
  returnPose.getContext('2d',{alpha:false}).drawImage(video,0,Math.round((h-height)/2),w,height,0,0,w,height);
  returnPose.dataset.scene=activeScene;
  returnPose.setAttribute('aria-label','Kia Tasman · '+missions[current].name);
  return true;
 }catch{return false}
}
function setMenuVehicle(){
 const explorer=$('#explorer');
 if(enteredExperience){
  explorer.hidden=true;
  explorer.classList.remove('handoff','revealing');
  const stillReady=!!returnPose.dataset.scene;
  returnPose.hidden=!stillReady;
  $('#hero').hidden=stillReady;
  return;
 }
 returnPose.hidden=true;$('#hero').hidden=true;explorer.hidden=false;
 if($('#poster').dataset.src&&!$('#poster').getAttribute('src'))$('#poster').src=$('#poster').dataset.src;
 if(!spin)spin=initSpin(explorer,new URL('./spin/',import.meta.url));else spin.reset();
}
function inPlayback(){return (activeScene==='intro'&&state==='intro')||(state==='mission'&&activeScene===missions[current]?.id)}
function hideStartButton(){startButton.hidden=true}
function offerStart(){if(inPlayback()){startButton.textContent=state==='intro'?'Reproducir intro':'Reproducir video';startButton.hidden=false}}
function mediaSource(scene){return new URL(mediaSources[scene].file,import.meta.url).href}
video.addEventListener('loadedmetadata',()=>{video.style.objectFit=video.videoWidth>video.videoHeight?'contain':'cover'});
function onVideoFrame(time){
 if(!inPlayback())return;
 checkImpact(time);alignTrailer(time);
 if(state==='mission'&&Number.isFinite(video.duration)&&time>=video.duration-.13)captureReturnPose();
 if(state!=='intro')return;
 // Landing unlocks the button, without interrupting the intro or its filmed orbit.
 if(time>=EXPLORE_AFTER_LANDING&&!video.seeking){exploreButton.hidden=false;introTapZone.hidden=false;}
 if(time>=2&&video.readyState>=3&&!spinPreloaded){spinPreloaded=true;prefetchSpin(new URL('./spin/',import.meta.url))}
}
function watchVideoFrames(){
 if(!video.requestVideoFrameCallback||frameCallback!==null)return;
 const epoch=mediaEpoch;
 function tick(_,metadata){
  if(epoch!==mediaEpoch)return;
  frameCallback=null;
  onVideoFrame(metadata.mediaTime);
  if(epoch===mediaEpoch&&inPlayback())frameCallback=video.requestVideoFrameCallback(tick);
 }
 frameCallback=video.requestVideoFrameCallback(tick);
}
if(!video.requestVideoFrameCallback)video.addEventListener('timeupdate',()=>onVideoFrame(video.currentTime));

function activateVideo(scene){
 if(activeScene===scene)return;
 ++mediaEpoch;
 activeScene=scene;
 video.preload='auto';
 video.poster=scene==='intro'?openingPoster:scenePoster;
 video.src=mediaSource(scene);
 video.load();
}
function stop({keepMedia=false}={}){
 hideStartButton();waitingForIntroTouch=false;resumeOnVisible=false;spin?.stop();++playToken;
 video.pause();cancelHaptic();video.hidden=true;
 if(frameCallback!==null){video.cancelVideoFrameCallback?.(frameCallback);frameCallback=null}
 if(trailerHandoff){
  video.setAttribute('poster',trailerHandoff.poster);trailerHandoff=null;
  video.style.removeProperty('object-position');
 }
 if(!keepMedia&&activeScene!==null){
  ++mediaEpoch;activeScene=null;
  // Reset resource selection to abort the old load and release its decoder and buffer.
  video.preload='none';video.removeAttribute('src');video.load();
 }
}
async function requestPlayback({restoreSound=true,retry=false}={}){
 if(!inPlayback())return;
 const token=++playToken;
 if(retry&&video.error)video.load();
 if(restoreSound){video.muted=muted;needsAudioGesture=false}
 watchVideoFrames();
 const watchdog=setTimeout(()=>{if(token===playToken&&inPlayback()&&(video.paused||video.currentTime===0))offerStart()},3500);
 try{
  try{await video.play()}catch(error){
   if(token!==playToken||error.name!=='NotAllowedError')throw error;
   needsAudioGesture=!muted;video.muted=true;await video.play();
  }
  if(token===playToken)hideStartButton();
 }catch{if(token===playToken)offerStart()}
 finally{clearTimeout(watchdog)}
}
startButton.addEventListener('click',()=>{
 hideStartButton();
 if(state==='splash'){intro();return}
 void requestPlayback({retry:true});
});
video.addEventListener('pause',cancelHaptic);
video.addEventListener('seeking',cancelHaptic);
video.addEventListener('seeked',()=>{if(state==='intro'){lastMediaTime=video.currentTime;if(lastMediaTime>=IMPACT)impactFired=true}});
video.addEventListener('volumechange',syncSpeaker);
video.addEventListener('playing',()=>{if(inPlayback()){hideStartButton();status.textContent=''}});
video.addEventListener('ended',()=>{
 if(!inPlayback()||!video.ended)return;
 if(state==='intro')showStudio();
 else{captureReturnPose();visited.add(activeScene);void menu()}
});
video.addEventListener('error',()=>{
 if(!inPlayback()||!video.error)return;
 status.textContent=state==='intro'?'No se pudo cargar la intro. Toca «Reproducir intro» para reintentar.':'No se pudo cargar el video. Revisa tu conexión y toca el video para reintentar.';
 offerStart();
});
video.addEventListener('pointerdown',()=>{if(state==='mission'&&(video.paused||video.error))void requestPlayback({retry:true})});
function showStudio(){returnPose.hidden=true;++navigation;stop();setState('studio');$('#hero').hidden=true;$('#explorer').hidden=false;if(!spin)spin=initSpin($('#explorer'),new URL('./spin/',import.meta.url));else spin.reset();panel.replaceChildren()}
async function centerCamera(){const camera=spin?.getState();if(camera&&(Math.abs((camera.displayPosition-45+108)%72-36)>.02||camera.zoom>1.01||!camera.cameraAtRest))return await spin.center();return true}
async function menu(){++navigation;stop();setState('menu');setMenuVehicle();panel.innerHTML='<h2 id="menu-title" tabindex="-1">¿Qué quieres explorar?</h2><div class="grid">'+missions.map((m,i)=>`<button data-mission="${i}" aria-label="${m.name}${visited.has(m.id)?' · Explorada':''}" class="${visited.has(m.id)?'is-visited':''}">${missionIcon(m.id)}<span class="mission-label"><span class="card-number">0${i+1}</span><span class="card-name">${missionLabels[m.id]}</span></span></button>`).join('')+'</div>';for(const b of panel.querySelectorAll('[data-mission]'))b.onclick=()=>mission(+b.dataset.mission)}
function syncSpeaker(){const quiet=video.muted;const button=$('#sound-toggle');button.dataset.muted=String(quiet);button.setAttribute('aria-label',quiet?'Activar sonido':'Silenciar sonido');button.setAttribute('aria-pressed',String(!quiet))}

$('#sound-toggle').onclick=()=>{muted=!video.muted;video.muted=muted;needsAudioGesture=false;syncSpeaker()};
syncSpeaker();
function play(scene,studioBounds){
 returnPose.hidden=true;
 activateVideo(scene);video.hidden=false;$('#hero').hidden=true;$('#explorer').hidden=true;video.controls=false;
 if(studioBounds?.width){
  const bounds=video.getBoundingClientRect();
  trailerHandoff={offset:(studioBounds.top+studioBounds.bottom-bounds.top-bounds.bottom)/2,width:bounds.width,poster:video.getAttribute('poster')};
  video.poster=new URL('media/master.webp',import.meta.url).href;
  alignTrailer(0);
 }
 if(video.currentTime>.01)video.currentTime=0;
 void requestPlayback();
}

function intro(){++navigation;enteredExperience=false;returnPose.hidden=true;delete returnPose.dataset.scene;returnPose.width=1;returnPose.height=1;const fromSplash=state==='splash';if(fromSplash)introStartedAt=performance.now();stop({keepMedia:fromSplash});setState('intro');current=null;impactFired=false;lastMediaTime=0;panel.innerHTML='<p class="eyebrow">KIA TASMAN</p><h1>Explora lo que te mueve.</h1><p>Descubre cada detalle.</p>';play('intro')}
async function mission(i){const ticket=++navigation;if(!enteredExperience&&(state==='studio'||state==='menu'))await centerCamera();if(ticket!==navigation)return;const m=missions[i];const studioBounds=m.id==='trailer'&&!enteredExperience?$('#car').getBoundingClientRect():null;enteredExperience=true;stop();current=i;setState('mission');panel.innerHTML=`<p class="eyebrow">${String(i+1).padStart(2,'0')} / ${String(missions.length).padStart(2,'0')} · ${m.name}</p><h2 class="value">${m.value} <small>${m.unit}</small></h2><p>${m.text}</p><p class="chips">${m.chips}</p>`;play(m.id,studioBounds)}

document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  resumeOnVisible=inPlayback()&&!video.paused;video.pause();cancelHaptic();
 }else if(resumeOnVisible){
  resumeOnVisible=false;void requestPlayback({restoreSound:false});
 }
});
function splash(){
 ++navigation;stop();setState('splash');splashStartedAt=performance.now();$('#splash').hidden=false;$('#splash').classList.remove('fading');$('#campaign').inert=true;$('#hero').hidden=true;$('#explorer').hidden=true;
 activateVideo('intro');
 splashFadeTimer=setTimeout(()=>{if(state==='splash')$('#splash').classList.add('fading')},splashDuration-300);
 splashTimer=setTimeout(()=>{if(state==='splash')intro()},splashDuration);
}
// The stage is a shortcut only after the landing and only while the intro is playing.
exploreButton.addEventListener('click',async event=>{
 if(exploreButton.hidden||(state!=='intro'&&state!=='studio'))return;
 await menu();
 if(event.detail===0&&state==='menu')$('#menu-title')?.focus({preventScroll:true});
});
introTapZone.addEventListener('click',()=>{
 if(state==='intro'&&!introTapZone.hidden)void menu();
});
$('#splash-audio-hint').addEventListener('click',()=>{if(state==='splash'){muted=false;needsAudioGesture=false;intro()}});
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
window.__tasmanExperience={enter:intro,menu:()=>{if(state!=='splash'&&state!=='intro')return menu()},showMission:i=>{if(state!=='splash'&&state!=='intro')return mission(i)},getState:()=>({state,current,returnPose:returnPose.hidden?null:returnPose.dataset.scene,canSpin:!enteredExperience&&(state==='studio'||state==='menu'),splashDurationMs:splashDuration,splashStartedAt,introStartedAt,impactAt:IMPACT,exploreAfterLandingAt:EXPLORE_AFTER_LANDING,completed:[...visited],impactFired,videoTime:video.currentTime,muted:video.muted,userMuted:muted,waitingForIntroTouch,haptics:haptics.getState(),audioNeedsGesture:needsAudioGesture,mediaVersions:mediaSources,bufferedVideos:activeScene?[{scene:activeScene,readyState:video.readyState,buffered:video.buffered.length?video.buffered.end(0):0}]:[],spin:spin?.getState()})};

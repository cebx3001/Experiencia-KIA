import {mediaSources} from './media-sources.js?v=tasman-porton-aprobado-v3';
import {createImpactHaptics} from './haptics.js?v=tasman-final-d47c30d06e68';
import {mediaCues} from './media-cues.js?v=tasman-final-d47c30d06e68';
import {initSpin,prefetchSpin} from './spin/spin.js?v=tasman-continuidad-intro-v1';
const $=s=>document.querySelector(s),panel=$('#panel'),status=$('#status'),visited=new Set(),video=$('#film');let state='entry',current=null,muted=false,needsAudioGesture=false,impactFired=false,lastMediaTime=0,spin=null,frameCallback=null,playToken=0,navigation=0,spinPreloaded=false;const IMPACT=mediaCues.introImpactSeconds,EXPLORE_AFTER_LANDING=IMPACT+.4,haptics=createImpactHaptics();let waitingForIntroTouch=false,splashTimer=null,splashFadeTimer=null;const splashDuration=3000;let splashStartedAt=null,introStartedAt=null;
const missions=[{"id":"xtrek","name":"Bloqueo del diferencial","value":"Bloqueo","unit":"del diferencial","text":"Única en su segmento con bloqueo mecánico del diferencial, optimiza la tracción al permitir que ambas ruedas del eje giren a la misma velocidad, facilitando la conducción en terrenos difíciles","chips":"Bloqueo mecánico del diferencial"},{"id":"vadeo","name":"Vadeo","value":"800","unit":"mm","text":"Capacidad de vadeo según versión y condiciones.","chips":"A 7 km/h · Toma de aire elevada"},{"id":"cargo","name":"Carga en el balde","value":"1.2","unit":"toneladas","text":"Carga útil de hasta 1.2 t según versión.","chips":"Rieles ajustables · Gradas laterales"},{"id":"trailer","name":"Remolque","value":"3.5T*","unit":"","text":"Con control integrado de freno de remolque. *Capacidad según versión y condiciones.","chips":"Enganche · Casa rodante"},{"id":"interior","name":"Interior y tecnología","value":"Interior","unit":"y tecnología","text":"Arranca con un toque, carga tu celular sin cables y asegura la camioneta al estacionar.","chips":"Botón de encendido · Cargador inalámbrico · Freno de mano electrónico"}];
const missionLabels={xtrek:'Bloqueo del diferencial',vadeo:'Vadeo',cargo:'Carga',trailer:'Remolque',interior:'Interior'};
function missionIcon(id){const shapes={xtrek:'<path d="m3 19 6-12 4 7 3-10 6 15H3Z"/>',vadeo:'<path d="M3 7q3-4 6 0t6 0t6 0M3 13q3-4 6 0t6 0t6 0M3 19q3-4 6 0t6 0t6 0"/>',storm:'<path d="m6 10 2-5h8l2 5M5 10h14v7H5zM8 17v3m8-3v3M8 13h1m6 0h1M2 5 1 8m21-3-1 3"/>',cargo:'<path d="m12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5M12 13v9"/>',trailer:'<path d="M3 6h14v11H3zM17 13h5v4h-3"/><circle cx="6" cy="19" r="2"/><circle cx="14" cy="19" r="2"/>',interior:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="m4 8 6 3m10-3-6 3m-2 3v7"/>'};return `<svg class="mission-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[id]}</svg>`}
function setState(next,{holdLayout=false,introMenu=false}={}){
 state=next;
 if(!holdLayout){
  document.body.dataset.state=next;
  document.body.toggleAttribute('data-intro-menu',introMenu);
  if(next!=='mission'&&document.body.hasAttribute('data-sky-leaving')){
   document.body.removeAttribute('data-sky-leaving');
   studioSky.style.removeProperty('height');
  }
  introChoices.hidden=!introMenu;
  panel.inert=explorePosition.inert=introMenu;
  explorePosition.hidden=!introMenu&&next!=='intro';
 }
 status.textContent='';introTapZone.hidden=true;exploreButton.hidden=true;
 if(next!=='splash'){clearTimeout(splashTimer);clearTimeout(splashFadeTimer);$('#splash').hidden=true;$('#campaign').inert=false}
}
function cancelHaptic(){haptics.cancel();$('#scene').classList.remove('intro-impact')}
function checkImpact(time){if(state!=='intro'||impactFired||video.paused||video.seeking)return;if(lastMediaTime<IMPACT&&time>=IMPACT){impactFired=true;haptics.impact(time);if(!matchMedia('(prefers-reduced-motion: reduce)').matches){$('#scene').classList.remove('intro-impact');void $('#scene').offsetWidth;$('#scene').classList.add('intro-impact')}}lastMediaTime=time}
const startButton=$('#start-video'),exploreButton=$('#explore-experiences'),introTapZone=$('#intro-tap-zone'),explorePosition=$('#explore-position'),introChoices=$('#intro-choices');
const openingPoster=video.getAttribute('poster');
let activeScene=null,mediaEpoch=0,resumeOnVisible=false;
let enteredExperience=false;
const returnPose=$('#return-pose');
function captureIntroPose(){
 if(state!=='intro'||activeScene!=='intro'||video.readyState<2||!video.videoWidth||!video.videoHeight)return false;
 try{
  returnPose.width=video.videoWidth;returnPose.height=video.videoHeight;
  returnPose.getContext('2d',{alpha:false}).drawImage(video,0,0);
  returnPose.dataset.scene='intro';
  returnPose.setAttribute('aria-label','Kia Tasman');
  return true;
 }catch{return false}
}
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
let returnFade=null;
const SPIN_BASE=new URL('./spin/',import.meta.url);
const INTRO_ANGLE=45;
const RETURN_ANGLES={xtrek:46,trailer:46};
function resetReturnFade(){
 returnFade?.cancel();returnFade=null;
}
function fadeReturnPose(){
 if(returnPose.hidden||returnFade||(state!=='menu'&&state!=='studio'))return;
 if(reducedMotion.matches||!returnPose.animate){returnPose.hidden=true;return}
 const fade=returnPose.animate([{opacity:1},{opacity:0}],{duration:180,easing:'ease-out',fill:'forwards'});
 returnFade=fade;
 fade.onfinish=()=>{if(returnFade===fade){returnPose.hidden=true;resetReturnFade()}};
}
function setMenuVehicle(){
 resetReturnFade();
 const stillReady=!!returnPose.dataset.scene&&(enteredExperience||returnPose.dataset.scene==='intro');
 returnPose.hidden=!stillReady;
 hero.hidden=true;explorer.hidden=false;
 if(!spin)spin=initSpin(explorer,SPIN_BASE,{onGestureFrame:fadeReturnPose});
 // Begin each return at its matched angle, or the Intro’s approved hero angle.
 const resumeAngle=stillReady?(RETURN_ANGLES[returnPose.dataset.scene]??INTRO_ANGLE):INTRO_ANGLE;
 spin.reset({startAt:resumeAngle,preservePose:stillReady});
}
const stage=$('#scene'),explorer=$('#explorer'),hero=$('#hero');
let bridge=null,stageMotion=null;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
function clearStageMotion(){
 const old=stageMotion;stageMotion=null;
 old?.cancel();
 stage.classList.remove('bridge-sizing');
 stage.style.removeProperty('height');
}
function easeStageHeight(from){
 clearStageMotion();
 if(reducedMotion.matches||!stage.animate||!from)return;
 const to=stage.getBoundingClientRect().height;
 if(Math.abs(to-from)<1)return;
 stage.classList.add('bridge-sizing');
 stage.style.height=`${to}px`;
 const moving=stage.animate([{height:`${from}px`},{height:`${to}px`}],{duration:270,easing:'cubic-bezier(.2,.7,.25,1)'});
 stageMotion=moving;
 moving.onfinish=()=>{if(stageMotion===moving)clearStageMotion()};
}
function clearBridge({hide=false}={}){
 const previous=bridge;bridge=null;
 if(!previous)return;
 previous.animation?.cancel();
 if(previous.held){previous.held.classList.remove('bridge-hold');if(hide)previous.held.hidden=true}
 stage.removeAttribute('aria-busy');
 $('#control-dock [data-pending]')?.removeAttribute('data-pending');
}
function revealMission(){
 const pending=bridge;
 if(!pending||pending.revealed||pending.epoch!==mediaEpoch||video.readyState<2||!video.videoWidth)return;
 pending.revealed=true;
 const previousHeight=stage.getBoundingClientRect().height;
 setState('mission');
 pending.renderPanel();
 if(pending.held&&!reducedMotion.matches&&pending.held.animate){
  const fade=pending.held.animate([{opacity:1},{opacity:0}],{duration:150,easing:'ease-out',fill:'forwards'});
  pending.animation=fade;
  // Compose both layers in the same box first, then ease to the new layout.
  if(stage.animate){
   const to=stage.getBoundingClientRect().height;
   clearStageMotion();
   if(Math.abs(to-previousHeight)>=1){
    stage.classList.add('bridge-sizing');stage.style.height=`${to}px`;
    const moving=stage.animate([{height:`${previousHeight}px`,offset:0},{height:`${previousHeight}px`,offset:150/420,easing:'cubic-bezier(.2,.7,.25,1)'},{height:`${to}px`,offset:1}],{duration:420});
    stageMotion=moving;moving.onfinish=()=>{if(stageMotion===moving)clearStageMotion()};
   }
  }
  fade.onfinish=()=>{if(bridge===pending)clearBridge({hide:true})};
 }else clearBridge({hide:true});
}
function inPlayback(){return (activeScene==='intro'&&state==='intro')||(state==='mission'&&activeScene===missions[current]?.id)}
function hideStartButton(){startButton.hidden=true}
function offerStart(){if(inPlayback()){startButton.textContent=state==='intro'?'Reproducir intro':'Reproducir video';startButton.hidden=false}}
function mediaSource(scene){return new URL(mediaSources[scene].file,import.meta.url).href}
video.addEventListener('loadedmetadata',()=>{video.style.objectFit=video.videoWidth>video.videoHeight?'contain':'cover'});
function onVideoFrame(time){
 if(!inPlayback())return;
 if(state==='intro')syncSky(time);
 checkImpact(time);
 if(state==='mission')revealMission();
 if(state==='mission'&&Number.isFinite(video.duration)&&time>=video.duration-.13)captureReturnPose();
 if(state!=='intro')return;
 // Landing unlocks the button, without interrupting the intro or its filmed orbit.
 if(time>=EXPLORE_AFTER_LANDING&&!video.seeking){exploreButton.hidden=false;introTapZone.hidden=false;}
 if(time>=2&&video.readyState>=3&&video.buffered.length&&video.buffered.end(video.buffered.length-1)-time>=4&&!spinPreloaded){spinPreloaded=true;prefetchSpin(SPIN_BASE)}
}
const studioSky=$('#studio-sky');
let skyStrength=-1;
function syncSky(time){
 const next=Math.max(0,Math.min(1,time-IMPACT));
 if(next!==skyStrength){skyStrength=next;studioSky.style.setProperty('--sky-opacity',String(next))}
}
video.addEventListener('seeked',()=>{if(state==='intro')syncSky(video.currentTime)});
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
 if(scene==='intro')video.poster=openingPoster;else video.removeAttribute('poster');
 video.src=mediaSource(scene);
 video.load();
}
function stop({keepMedia=false}={}){
 clearBridge();clearStageMotion();resetReturnFade();
 hideStartButton();waitingForIntroTouch=false;resumeOnVisible=false;spin?.stop();++playToken;
 video.pause();cancelHaptic();video.hidden=true;
 if(frameCallback!==null){video.cancelVideoFrameCallback?.(frameCallback);frameCallback=null}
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
video.addEventListener('playing',()=>{if(inPlayback()){hideStartButton();status.textContent='';if(!video.requestVideoFrameCallback&&bridge){const epoch=mediaEpoch;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(epoch===mediaEpoch)revealMission()}))}}});
video.addEventListener('ended',()=>{
 if(!inPlayback()||!video.ended)return;
 if(state==='intro')void menu();
 else{captureReturnPose();visited.add(activeScene);void menu()}
});
video.addEventListener('error',()=>{
 if(!inPlayback()||!video.error)return;
 status.textContent=state==='intro'?'No se pudo cargar la intro. Toca «Reproducir intro» para reintentar.':'No se pudo cargar el video. Revisa tu conexión y toca el video para reintentar.';
 offerStart();
});
video.addEventListener('pointerdown',()=>{if(state==='mission'&&(video.paused||video.error))void requestPlayback({retry:true})});
async function centerCamera(){const camera=spin?.getState();if(camera&&(Math.abs((camera.displayPosition-45+108)%72-36)>.02||camera.zoom>1.01||!camera.cameraAtRest))return await spin.center();return true}
function renderMenu(target,{heading=true}={}){
 target.innerHTML=(heading?'<h2 id="menu-title" tabindex="-1">¿Qué quieres explorar?</h2>':'')+'<div class="grid">'+missions.map((m,i)=>`<button data-mission="${i}" aria-label="${m.name}${visited.has(m.id)?' · Explorada':''}" class="${visited.has(m.id)?'is-visited':''}">${missionIcon(m.id)}<span class="mission-label"><span class="card-number">0${i+1}</span><span class="card-name">${missionLabels[m.id]}</span></span></button>`).join('')+'</div>';
 if(target===introChoices){const wrap=document.createElement('div');wrap.className='grid-container';wrap.append(...target.childNodes);target.append(wrap);}
 for(const b of target.querySelectorAll('[data-mission]'))b.onclick=()=>mission(+b.dataset.mission);
}
async function menu(){
 const fromIntro=state==='intro';
 const from=state==='mission'?stage.getBoundingClientRect().height:0;
 const earlySky=fromIntro?Math.max(0,Math.min(1,video.currentTime-IMPACT)):1;
 if(fromIntro)captureIntroPose();
 ++navigation;stop();setState('menu',{introMenu:fromIntro});setMenuVehicle();
 if(fromIntro){
  renderMenu(introChoices);
  if(earlySky<1&&!reducedMotion.matches)studioSky.animate([{opacity:earlySky},{opacity:1}],{duration:Math.max(100,1000*(1-earlySky)),easing:'linear'});
 }
 else{introChoices.replaceChildren();renderMenu(panel);easeStageHeight(from)}
}
function syncSpeaker(){const quiet=video.muted;const button=$('#sound-toggle');button.dataset.muted=String(quiet);button.setAttribute('aria-label',quiet?'Activar sonido':'Silenciar sonido');button.setAttribute('aria-pressed',String(!quiet))}

$('#sound-toggle').onclick=()=>{muted=!video.muted;video.muted=muted;needsAudioGesture=false;syncSpeaker()};
syncSpeaker();
function play(scene){
 activateVideo(scene);video.hidden=false;video.controls=false;
 if(scene==='intro'){returnPose.hidden=true;hero.hidden=true;explorer.hidden=true}
 if(video.currentTime>.01)video.currentTime=0;
 void requestPlayback();
}

function intro(){++navigation;enteredExperience=false;returnPose.hidden=true;delete returnPose.dataset.scene;returnPose.width=1;returnPose.height=1;const fromSplash=state==='splash';if(fromSplash)introStartedAt=performance.now();stop({keepMedia:fromSplash});setState('intro');syncSky(0);current=null;impactFired=false;lastMediaTime=0;panel.innerHTML='<p class="eyebrow">KIA TASMAN</p><h1>Explora lo que te mueve.</h1><p>Descubre cada detalle.</p>';play('intro')}
async function mission(i){
 const m=missions[i];if(!m)return;
 const ticket=++navigation;
 if(document.body.dataset.state==='menu'&&!document.body.hasAttribute('data-sky-leaving')){
  // Fade on the click, independent of the camera reset or the video's first frame.
  studioSky.style.height=`${studioSky.getBoundingClientRect().height}px`;
  document.body.setAttribute('data-sky-leaving','');
 }
 if(!enteredExperience&&(state==='studio'||state==='menu')&&returnPose.hidden)await centerCamera();
 if(ticket!==navigation)return;
 const held=[returnPose,explorer,hero].find(el=>!el.hidden)??null;
 if(held===returnPose)explorer.hidden=true;
 enteredExperience=true;stop();current=i;setState('mission',{holdLayout:!!held});
 const renderPanel=()=>{panel.innerHTML=`<p class="eyebrow">${String(i+1).padStart(2,'0')} / ${String(missions.length).padStart(2,'0')} · ${m.name}</p><h2 class="value">${m.value} <small>${m.unit}</small></h2><p>${m.text}</p><p class="chips">${m.chips}</p>`};
 if(held){held.classList.add('bridge-hold');stage.setAttribute('aria-busy','true');document.querySelector(`body[data-intro-menu] #intro-choices [data-mission="${i}"], body:not([data-intro-menu]) #panel [data-mission="${i}"]`)?.setAttribute('data-pending','true');bridge={held,epoch:mediaEpoch+1,renderPanel,revealed:false}}
 else renderPanel();

 play(m.id);
}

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
 if(exploreButton.hidden||state!=='intro')return;
 await menu();
 if(event.detail===0&&state==='menu')introChoices.querySelector('button')?.focus({preventScroll:true});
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
window.__tasmanExperience={enter:intro,menu:()=>{if(state!=='splash'&&state!=='intro')return menu()},showMission:i=>{if(state!=='splash'&&state!=='intro')return mission(i)},getState:()=>({state,current,openingVideo:!!bridge&&!bridge.revealed,returnPose:returnPose.hidden?null:returnPose.dataset.scene,canSpin:state==='studio'||state==='menu',splashDurationMs:splashDuration,splashStartedAt,introStartedAt,impactAt:IMPACT,exploreAfterLandingAt:EXPLORE_AFTER_LANDING,completed:[...visited],impactFired,videoTime:video.currentTime,muted:video.muted,userMuted:muted,waitingForIntroTouch,haptics:haptics.getState(),audioNeedsGesture:needsAudioGesture,mediaVersions:mediaSources,bufferedVideos:activeScene?[{scene:activeScene,readyState:video.readyState,buffered:video.buffered.length?video.buffered.end(0):0}]:[],spin:spin?.getState()})};

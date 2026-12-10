import {createImpactHaptics} from './haptics.js?v=tasman-final-d47c30d06e68';
import {mediaCues} from './media-cues.js?v=tasman-final-d47c30d06e68';
import {initSpin,prefetchSpin} from './spin/spin.js?v=tasman-final-d47c30d06e68';
const $=s=>document.querySelector(s),video=$('#film'),panel=$('#panel'),status=$('#status'),visited=new Set();let state='entry',current=null,muted=false,needsAudioGesture=false,impactFired=false,skipped=false,lastMediaTime=0,spin=null,frameCallback=null,playToken=0,spinPreloaded=false,navigation=0;const IMPACT=mediaCues.introImpactSeconds,haptics=createImpactHaptics();let waitingForIntroTouch=false,splashTimer=null,splashFadeTimer=null;const splashDuration=3000;let splashStartedAt=null,introStartedAt=null;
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
video.addEventListener('pause',cancelHaptic);video.addEventListener('seeking',cancelHaptic);video.addEventListener('seeked',()=>{lastMediaTime=video.currentTime;if(lastMediaTime>=IMPACT)impactFired=true});
function stop({keepMedia=false}={}){waitingForIntroTouch=false;spin?.stop();++playToken;video.pause();cancelHaptic();video.hidden=true;if(trailerHandoff){video.setAttribute('poster',trailerHandoff.poster);trailerHandoff=null;video.style.removeProperty('object-position')}if(!keepMedia){video.removeAttribute('src');video.load()}}
function showStudio(){++navigation;stop();setState('studio');$('#hero').hidden=true;$('#explorer').hidden=false;if(!spin)spin=initSpin($('#explorer'),new URL('./spin/',import.meta.url));else spin.reset();panel.innerHTML='<button class="primary" id="open-menu">EXPLORAR LAS EXPERIENCIAS</button>';$('#open-menu').onclick=menu}
async function centerCamera(){const camera=spin?.getState();if(camera&&(Math.abs((camera.displayPosition-45+108)%72-36)>.02||camera.zoom>1.01||!camera.cameraAtRest))return await spin.center();return true}
async function menu(){const ticket=++navigation;if(state==='studio'&&!(await centerCamera()))return;if(ticket!==navigation)return;stop();setState('menu');$('#hero').hidden=true;$('#explorer').hidden=false;if(!spin)spin=initSpin($('#explorer'),new URL('./spin/',import.meta.url));else spin.reset();panel.innerHTML='<h2>¿Qué quieres explorar?</h2><div class="grid">'+missions.map((m,i)=>`<button data-mission="${i}" aria-label="${m.name}${visited.has(m.id)?' · Explorada':''}" class="${visited.has(m.id)?'is-visited':''}">${missionIcon(m.id)}<span class="mission-label"><span class="card-number">0${i+1}</span><span class="card-name">${missionLabels[m.id]}</span></span></button>`).join('')+'</div>';for(const b of panel.querySelectorAll('[data-mission]'))b.onclick=()=>mission(+b.dataset.mission)}
function syncSpeaker(){const quiet=video.muted;const button=$('#sound-toggle');button.dataset.muted=String(quiet);button.setAttribute('aria-label',quiet?'Activar sonido':'Silenciar sonido');button.setAttribute('aria-pressed',String(!quiet))}
video.addEventListener('volumechange',syncSpeaker);
$('#sound-toggle').onclick=()=>{muted=!video.muted;video.muted=muted;needsAudioGesture=false;syncSpeaker()};
syncSpeaker();
async function play(scene, studioBounds){
 const token=++playToken;video.hidden=false;$('#hero').hidden=true;$('#explorer').hidden=true;video.controls=false;video.muted=muted;
 if(studioBounds?.width){
  const bounds=video.getBoundingClientRect();
  trailerHandoff={offset:(studioBounds.top+studioBounds.bottom-bounds.top-bounds.bottom)/2,width:bounds.width,poster:video.getAttribute('poster')};
  video.poster=new URL('media/master.webp',import.meta.url).href;
  alignTrailer(0);
 }
 const source=new URL(`media/${scene}.mp4?v=tasman-final-d47c30d06e68`,import.meta.url).href;if(video.src!==source){video.src=source;video.load()}
 try{await video.play();if(token!==playToken){video.pause();return}needsAudioGesture=false;}
 catch(error){if(token!==playToken)return;if(error.name==='NotAllowedError'){needsAudioGesture=true;video.muted=true;status.textContent='';video.play().catch(()=>{if(token===playToken)status.textContent='Toca el video para continuar.'})}else status.textContent='Toca el video para continuar.'}
}

function intro(){++navigation;const fromSplash=state==='splash';if(fromSplash)introStartedAt=performance.now();stop({keepMedia:fromSplash});setState('intro');current=null;impactFired=false;skipped=false;lastMediaTime=0;panel.innerHTML='<p class="eyebrow">KIA TASMAN</p><h1>Explora lo que te mueve.</h1><p>Descubre cada detalle.</p>';play('intro')}
async function mission(i){const ticket=++navigation;if((state==='studio'||state==='menu')&&!(await centerCamera()))return;if(ticket!==navigation)return;const m=missions[i];const studioBounds=m.id==='trailer'?$('#car').getBoundingClientRect():null;stop();current=i;setState('mission');panel.innerHTML=`<p class="eyebrow">${String(i+1).padStart(2,'0')} / 06 · ${m.name}</p><h2 class="value">${m.value} <small>${m.unit}</small></h2><p>${m.text}</p><p class="chips">${m.chips}</p>`;play(m.id,studioBounds)}
video.onended=()=>{if(state==='intro'){showStudio()}else if(state==='mission'){visited.add(missions[current].id);menu()}};
video.onerror=()=>{if(video.getAttribute('src'))status.textContent='No se pudo cargar el video. Revisa tu conexión y toca el video para reintentar.'};
video.addEventListener('pointerdown',()=>{if(video.error&&['intro','mission'].includes(state)){video.load();video.play().catch(()=>{})}else if(video.paused&&['intro','mission'].includes(state))video.play().catch(()=>{})});
let resumeOnVisible=false;
document.addEventListener('visibilitychange',()=>{if(document.hidden){resumeOnVisible=!video.paused;video.pause();cancelHaptic()}else if(resumeOnVisible&&['intro','mission'].includes(state)){resumeOnVisible=false;video.play().catch(()=>{video.muted=true;video.play().catch(()=>{})})}});
function splash(){
 ++navigation;stop();setState('splash');splashStartedAt=performance.now();$('#splash').hidden=false;$('#splash').classList.remove('fading');$('#campaign').inert=true;$('#hero').hidden=true;$('#explorer').hidden=true;
 video.preload='auto';video.src=new URL('media/intro.mp4?v=tasman-final-d47c30d06e68',import.meta.url).href;video.load();
 splashFadeTimer=setTimeout(()=>{if(state==='splash')$('#splash').classList.add('fading')},splashDuration-300);
 splashTimer=setTimeout(()=>{if(state==='splash')intro()},splashDuration);
}
// Plain-text instruction only on the splash. Any optional touch primes audio.
$('#splash').addEventListener('pointerdown',()=>{if(state!=='splash')return;muted=false;video.muted=false;needsAudioGesture=false;video.play().then(()=>{if(state==='splash'){video.pause();video.currentTime=0;$('#splash-audio-hint').textContent='Sonido activado'}}).catch(()=>{})});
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
window.__tasmanExperience={enter:intro,skipIntro:()=>{skipped=true;showStudio()},menu,showMission:mission,getState:()=>({state,current,splashDurationMs:splashDuration,splashStartedAt,introStartedAt,impactAt:IMPACT,completed:[...visited],impactFired,videoTime:video.currentTime,muted:video.muted,userMuted:muted,waitingForIntroTouch,haptics:haptics.getState(),audioNeedsGesture:needsAudioGesture,spin:spin?.getState()})};

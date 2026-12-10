const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const ids=['intro','xtrek','vadeo','storm','cargo','trailer','interior'];
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME || (process.env.CI?'/usr/bin/google-chrome':'/usr/bin/chromium'),args:['--no-sandbox']});
try{
for(const [label,options] of [['mobile',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}],['desktop',{viewport:{width:1280,height:800}}]]){
const page=await browser.newPage(options);
const errors=[];const requests=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(/\.mp4(?:\?|$)/.test(r.url()))requests.push(r.url());});
await page.goto(process.env.TASMAN_URL,{waitUntil:'domcontentloaded'});
async function waitClip(scene){
 await page.waitForFunction(id=>{const v=document.querySelector('#film');return v.currentSrc.includes('/media/'+id+'.')&&v.currentTime>.2&&!v.paused&&v.videoWidth===720&&v.videoHeight===1280&&Math.abs(v.duration-20)<.06},scene);
 assert.equal(await page.locator('video').count(),1);
}
if(label==='mobile') await page.locator('#splash').tap();
await waitClip('intro');
assert.ok(requests.every(u=>u.includes('/media/intro.')),requests.join('\n'));
await page.locator('#film').evaluate(v=>v.playbackRate=4);
await page.waitForFunction(()=>window.__tasmanExperience.getState().state==='studio');
assert.equal(await page.locator('#film').getAttribute('src'),null);
await page.locator('#open-menu').click();
for(const [i,scene] of ids.slice(1).entries()){
 await page.locator('[data-mission="'+i+'"]').click();
 await waitClip(scene);
 await page.locator('#film').evaluate(v=>v.playbackRate=4);
 await page.waitForFunction(id=>{const s=window.__tasmanExperience.getState();return s.state==='menu'&&s.completed.includes(id)},scene);
 assert.equal(await page.locator('#film').getAttribute('src'),null);
}
assert.deepEqual(errors,[]);
console.log(label, '7/7; handoffs; single element; no background MP4 requests');
await page.close();
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

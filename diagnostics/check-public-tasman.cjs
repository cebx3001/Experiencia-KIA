const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const scenes = ['xtrek', 'vadeo', 'storm', 'cargo', 'trailer', 'interior'];
(async () => {
  const url = process.env.TASMAN_URL || 'https://cebx3001.github.io/Experiencia-KIA/experiencia/?v=tasmanscan20261208';
  if (process.env.CI) {
    let deployed = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      const probe = new URL(url);
      probe.searchParams.set('check', String(Date.now()));
      const response = await fetch(probe, {signal: AbortSignal.timeout(15000)});
      if (response.ok && (await response.text()).includes('app.js?v=tasmanscan20261208')) {
        deployed = true;
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
    assert(deployed, 'La versión esperada todavía no está disponible en Pages');
  }
  const browser = await chromium.launch({ channel: process.env.CI ? 'chrome' : undefined, executablePath: process.env.CI ? undefined : '/usr/bin/chromium' });
  try {
    const results = [];
    for (const [name, dimensions] of [
      ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
      ['desktop', { viewport: { width: 1280, height: 800 } }],
    ]) {
      const page = await browser.newPage(dimensions);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => {
        if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(`${response.status()} ${response.url()}`);
      });
      await page.addInitScript(() => {
        window.mediaErrors = [];
        document.addEventListener('error', event => {
          if (event.target instanceof HTMLVideoElement) window.mediaErrors.push(event.target.error.message);
        }, true);
      });
      page.setDefaultTimeout(45000);
      await page.goto(url, {waitUntil: 'domcontentloaded'});
      const film = page.locator('#film');
      const waitForPlayback = scene => page.waitForFunction(expected => {
        const video = document.querySelector('#film');
        return new URL(video.currentSrc).pathname.endsWith(`/media/${expected}.mp4`) &&
          video.currentTime > .1 && !video.paused && video.videoWidth === 720 &&
          video.videoHeight === 1280 && Math.abs(video.duration - 20) < .05;
      }, scene);
      await page.screenshot({path:'public-intro-'+name+'.png'});
      await waitForPlayback('intro');
      console.log(name, 'intro playing');
      await page.screenshot({path:'public-playing-'+name+'.png'});
      await film.evaluate(video => { video.playbackRate = 4; });
      await page.waitForFunction(() => window.__tasmanExperience.getState().state === 'studio');
      await page.waitForFunction(() => window.tasmanSpin.getState().decodedFrames >= 1);
      await page.waitForFunction(() => new URL(document.querySelector('#book-drive').href).pathname === '/593999157077');
      if (name === 'mobile') {
        const canvas = page.locator('#car');
        const touch = await page.context().newCDPSession(page);
        const box = await canvas.boundingBox();
        const y = Math.round(box.y + box.height / 2);
        const x = Math.round(box.x + box.width * .7);
        await touch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x,y}]});
        for (let delta = 15; delta <= 90; delta += 15) {
          await touch.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:x-delta,y}]});
          await page.waitForTimeout(25);
        }
        await touch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        await page.waitForFunction(() => window.tasmanSpin.getState().index !== 45);
        await canvas.focus();
        await canvas.press('Home');
        await page.waitForFunction(() => window.tasmanSpin.getState().index === 45 &&
          window.tasmanSpin.getState().cameraAtRest);
        for (let step = 1; step <= 72; ++step) {
          await canvas.press('ArrowRight');
          await page.waitForFunction(expected => window.tasmanSpin.getState().index === expected &&
            window.tasmanSpin.getState().cameraAtRest, (45 + step) % 72);
        }
        await canvas.press('+');
        await page.waitForFunction(() => window.tasmanSpin.getState().zoom > 1);
      }

      await page.locator('#open-menu').click();
      for (const [index, scene] of scenes.entries()) {
        await page.locator(`[data-mission="${index}"]`).click();
        await waitForPlayback(scene); console.log(name, scene, 'playing');
        await film.evaluate(video => { video.playbackRate = 4; });
        await page.waitForFunction(expected => {
          const state = window.__tasmanExperience.getState();
          return state.state === 'menu' && state.completed.includes(expected);
        }, scene);
      }
      assert.deepEqual(await page.evaluate(() => window.__tasmanExperience.getState().completed), scenes);
      assert.deepEqual(await page.evaluate(() => window.mediaErrors), []);
      assert.deepEqual(errors, []);
      results.push({name, introHandoff: true, completed: scenes, mediaErrors: errors});
      await page.close();
    }
    console.log(JSON.stringify({passed: true, browser: 'Chromium', results}, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

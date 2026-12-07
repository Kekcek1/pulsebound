const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = path.join(__dirname, 'tmp');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function clickStage(page) {
    const box = await page.evaluate(() => {
        const r = document.getElementById('stage').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height * 0.55 };
    });
    await page.mouse.click(box.x, box.y);
}

(async () => {
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: 'new',
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1', '--hide-scrollbars'],
        defaultViewport: { width: 1366, height: 768, deviceScaleFactor: 1 }
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));

    await page.goto('http://127.0.0.1:8123/?lang=ru&auth=1&debug=1', { waitUntil: 'networkidle0' });
    await page.evaluate(() => { localStorage.clear(); localStorage.removeItem('pb_mock_cloud_v1'); localStorage.removeItem('pb_mock_best'); });
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(1300);
    console.log('boot:', await page.evaluate(() => ({ state: PB.Game.state, overlay: PB.UI.currentOverlay, sdk: PB.SDK.available, lang: PB.I18n.lang })));
    await page.click('#btn-play');
    await sleep(1200);
    console.log('tutorial start:', await page.evaluate(() => ({ state: PB.Game.state, tut: PB.Game.tutorial && PB.Game.tutorial.stage, gate: !!PB.Game.tutorial.gate, hint: document.getElementById('tutorial-text').textContent })));
    await clickStage(page);
    await sleep(700);
    console.log('after switch1:', await page.evaluate(() => ({ stage: PB.Game.tutorial && PB.Game.tutorial.stage, lane: PB.Game.player.lane, gate: !!PB.Game.tutorial.gate, hint: document.getElementById('tutorial-text').textContent })));
    await sleep(1200);
    await clickStage(page);
    await sleep(700);
    console.log('after switch2:', await page.evaluate(() => ({ stage: PB.Game.tutorial && PB.Game.tutorial.stage, lane: PB.Game.player.lane, orbs: PB.Game.orbs.length, flow: PB.Game.flow, hint: document.getElementById('tutorial-text').textContent })));
    await sleep(2500);
    console.log('tutorial later:', await page.evaluate(() => ({ stage: PB.Game.tutorial && PB.Game.tutorial.stage, flow: PB.Game.flow, over: PB.Game.overdriveT, orbs: PB.Game.orbs.length, score: PB.Game.stats().score, tutorialDone: PB.Storage.state.tutorialDone })));
    await page.screenshot({ path: path.join(OUT, 'tutorial-late.png') });
    await page.evaluate(() => { PB.Game.invulnT = 999; });
    await sleep(3200);
    console.log('after tutorial:', await page.evaluate(() => ({ state: PB.Game.state, tutorial: !!PB.Game.tutorial, done: PB.Storage.state.tutorialDone, score: PB.Game.stats().score, sector: PB.Game.sector, hint: document.getElementById('tutorial-hint').className })));
    await page.evaluate(() => { PB.Game.invulnT = 999; });
    await page.screenshot({ path: path.join(OUT, 'game-normal.png') });

    // Pause and resume.
    await page.keyboard.press('Escape');
    await sleep(300);
    console.log('paused:', await page.evaluate(() => ({ state: PB.Game.state, overlay: PB.UI.currentOverlay, pause: document.getElementById('overlay-pause').className })));
    await page.screenshot({ path: path.join(OUT, 'pause.png') });
    await page.click('[data-action="resume"]');
    await sleep(400);
    console.log('resumed:', await page.evaluate(() => ({ state: PB.Game.state, overlay: PB.UI.currentOverlay })));

    // Set score and die.
    await page.evaluate(() => { window.__pbDebug.setScore(1888); window.__pbDebug.kill(); });
    await sleep(2200);
    console.log('gameover:', await page.evaluate(() => ({ state: PB.Game.state, overlay: PB.UI.currentOverlay, score: document.getElementById('result-score').textContent, dust: document.getElementById('result-dust').textContent, revive: document.getElementById('btn-revive').className, double: document.getElementById('btn-double').className, runRecorded: PB.UI.runRecorded, saved: PB.Storage.state.best })));
    await page.screenshot({ path: path.join(OUT, 'gameover.png') });

    // Rewarded revive.
    await page.click('#btn-revive');
    await sleep(1200);
    console.log('revived:', await page.evaluate(() => ({ state: PB.Game.state, overlay: PB.UI.currentOverlay, runRecorded: PB.UI.runRecorded, best: PB.Storage.state.best, dust: PB.Storage.state.dust, revived: PB.Game.run && PB.Game.run.revived })));
    await page.screenshot({ path: path.join(OUT, 'revived.png') });
    await page.evaluate(() => { window.__pbDebug.setScore(2444); window.__pbDebug.kill(); });
    await sleep(2200);
    console.log('gameover2:', await page.evaluate(() => ({ state: PB.Game.state, revive: document.getElementById('btn-revive').className, double: document.getElementById('btn-double').className, score: document.getElementById('result-score').textContent, dust: document.getElementById('result-dust').textContent, best: PB.Storage.state.best })));
    await page.click('#btn-double');
    await sleep(1200);
    console.log('doubled:', await page.evaluate(() => ({ dust: PB.Storage.state.dust, doubled: PB.UI.doubled, resultDust: document.getElementById('result-dust').textContent, button: document.getElementById('btn-double').className })));

    // Menu and overlays.
    await page.click('[data-action="quit-to-menu"]');
    await sleep(500);
    console.log('menu:', await page.evaluate(() => ({ state: PB.Game.state, screen: PB.UI.screen, best: PB.Storage.state.best, dust: PB.Storage.state.dust, runs: PB.Storage.state.runs })));
    await page.screenshot({ path: path.join(OUT, 'menu-after.png') });
    await page.evaluate(() => { window.__pbDebug.addDust(5000); });
    await page.click('[data-action="open-missions"]');
    await sleep(300);
    await page.screenshot({ path: path.join(OUT, 'missions.png') });
    console.log('missions:', await page.evaluate(() => ({ count: document.querySelectorAll('.mission-card').length, bonus: !!document.querySelector('.bonus-card'), reset: document.getElementById('missions-reset').textContent })));
    await page.click('#overlay-missions .close-btn');
    await page.click('[data-action="open-daily"]');
    await sleep(300);
    await page.screenshot({ path: path.join(OUT, 'daily.png') });
    await page.click('#overlay-daily .close-btn');
    await page.click('[data-action="open-shop"]');
    await sleep(500);
    await page.screenshot({ path: path.join(OUT, 'shop.png') });
    console.log('shop:', await page.evaluate(() => ({ cards: document.querySelectorAll('.skin-card').length, action: document.getElementById('btn-skin-action').textContent, price: document.getElementById('skin-price').textContent })));
    await page.click('.skin-card[data-id="solaris"]');
    await sleep(200);
    await page.click('#btn-skin-action');
    await sleep(400);
    console.log('bought:', await page.evaluate(() => ({ owned: PB.Storage.state.owned, equipped: PB.Storage.state.equipped, dust: PB.Storage.state.dust })));
    await page.click('#overlay-shop .close-btn');
    await page.click('[data-action="open-rating"]');
    await sleep(900);
    await page.screenshot({ path: path.join(OUT, 'rating.png') });
    console.log('rating:', await page.evaluate(() => ({ rows: document.querySelectorAll('.leader-row').length, auth: document.getElementById('auth-box').className, name: document.querySelector('.leader-name') && document.querySelector('.leader-name').textContent })));
    await page.click('[data-tab="me"]');
    await sleep(200);
    await page.screenshot({ path: path.join(OUT, 'rating-me.png') });
    await page.click('#overlay-rating .close-btn');
    await page.click('[data-action="open-settings"]');
    await sleep(200);
    await page.screenshot({ path: path.join(OUT, 'settings.png') });
    console.log('settings:', await page.evaluate(() => ({ langButtons: document.querySelectorAll('.lang-btn').length, sound: PB.Storage.state.sound, effects: PB.Storage.state.effects })));
    await page.click('[data-action="set-lang"][data-lang="en"]');
    await sleep(300);
    console.log('english:', await page.evaluate(() => ({ lang: PB.I18n.lang, play: document.querySelector('.btn-play span').textContent, missions: document.querySelector('[data-action="open-missions"] .menu-card-label').textContent })));
    await page.screenshot({ path: path.join(OUT, 'settings-en.png') });
    await page.click('#overlay-settings .close-btn');
    await sleep(200);
    await page.screenshot({ path: path.join(OUT, 'menu-en.png') });

    console.log('errors:', errors);
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });


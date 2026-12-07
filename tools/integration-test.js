const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = path.join(__dirname, 'tmp');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
const failures = [];

function check(name, condition, extra) {
    if (condition) {
        passed++;
        console.log('PASS', name);
    } else {
        failed++;
        failures.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
        console.log('FAIL', name, extra !== undefined ? extra : '');
    }
}

(async () => {
    if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: 'new',
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
        defaultViewport: { width: 1366, height: 768, deviceScaleFactor: 1 }
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));

    await page.goto('http://127.0.0.1:8123/?lang=ru&auth=1&debug=1', { waitUntil: 'networkidle0' });
    await page.evaluate(() => {
        localStorage.clear();
        localStorage.removeItem('pb_mock_cloud_v1');
        localStorage.removeItem('pb_mock_best');
    });
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(1400);

    let state = await page.evaluate(() => ({
        bootHidden: document.getElementById('boot').classList.contains('is-hidden'),
        menuVisible: !document.getElementById('screen-menu').classList.contains('is-hidden'),
        sdk: PB.SDK.available,
        lang: PB.I18n.lang,
        log: (window.__mockSdk.log || []).map(x => x.method)
    }));
    check('menu is visible after boot', state.menuVisible && state.bootHidden, state);
    check('SDK initialized', state.sdk, state);
    check('LoadingAPI.ready called', state.log.indexOf('LoadingAPI.ready') >= 0, state.log);
    check('Russian language detected from SDK', state.lang === 'ru', state.lang);

    // Start a normal (non-tutorial) run.
    await page.evaluate(() => {
        PB.Storage.state.tutorialDone = true;
        PB.Storage.saveLocal();
        window.__bot = setInterval(() => {
            const g = PB.Game;
            if (!g || g.state !== 'playing' || !g.run) return;
            const danger = g.obstacles.find(o => {
                const d = o.angle - g.player.angle;
                return !o.dead && !o.passed && d > 0 && d < 0.85 && o.lane === g.player.lane;
            });
            if (danger) g.switchLane();
        }, 30);
    });
    await page.click('#btn-play');
    await sleep(600);
    state = await page.evaluate(() => ({ state: PB.Game.state, tutorial: !!PB.Game.tutorial, hint: document.getElementById('game-hint').className, hud: document.getElementById('hud').className, log: window.__mockSdk.log.map(x => x.method) }));
    check('run starts in playing state', state.state === 'playing', state);
    check('tutorial is skipped for returning player', state.tutorial === false, state);
    check('GameplayAPI.start called', state.log.indexOf('GameplayAPI.start') >= 0, state.log);
    check('audio context created', await page.evaluate(() => !!PB.Audio.ctx));

    await sleep(6500);
    state = await page.evaluate(() => ({ state: PB.Game.state, stats: PB.Game.stats(), obstacles: PB.Game.obstacles.length, orbs: PB.Game.orbs.length, score: document.getElementById('hud-score').textContent }));
    check('survives 6.5s with auto-pilot', state.state === 'playing', state);
    check('score grows', state.stats.score > 100, state.stats);
    check('obstacles are spawned', state.obstacles > 0, state);
    await page.screenshot({ path: path.join(OUT, 'integration-game.png') });

    // Pause/resume.
    await page.evaluate(() => clearInterval(window.__bot));
    await page.keyboard.press('Escape');
    await sleep(250);
    state = await page.evaluate(() => ({ state: PB.Game.state, overlay: PB.UI.currentOverlay, log: window.__mockSdk.log.map(x => x.method) }));
    check('Escape pauses the game', state.state === 'paused' && state.overlay === 'overlay-pause', state);
    check('GameplayAPI.stop called on pause', state.log.lastIndexOf('GameplayAPI.stop') > state.log.lastIndexOf('GameplayAPI.start'), state.log);
    await page.click('#overlay-pause [data-action="resume"]');
    await sleep(300);
    check('resume returns to playing', await page.evaluate(() => PB.Game.state === 'playing'));

    // Death + result.
    await page.evaluate(() => { window.__pbDebug.setScore(1234); window.__pbDebug.kill(); });
    await sleep(2100);
    state = await page.evaluate(() => ({
        state: PB.Game.state,
        overlay: PB.UI.currentOverlay,
        result: document.getElementById('result-score').textContent,
        best: PB.Storage.state.best,
        dust: PB.Storage.state.dust,
        dustText: document.getElementById('result-dust').textContent,
        runRecorded: PB.UI.runRecorded
    }));
    check('game over overlay appears', state.state === 'over' && state.overlay === 'overlay-over', state);
    check('run result is saved', state.runRecorded && state.best === 1234, state);
    check('dust is awarded', state.dust > 0 && state.dustText.indexOf('+') === 0, state);
    await page.screenshot({ path: path.join(OUT, 'integration-over.png') });

    // Restart twice to trigger the 3rd-run interstitial.
    await page.click('#btn-again');
    await sleep(500);
    check('again starts a new run', await page.evaluate(() => PB.Game.state === 'playing'));
    await page.evaluate(() => { window.__pbDebug.setScore(800); window.__pbDebug.kill(); });
    await sleep(2100);
    await page.click('#btn-again');
    await sleep(500);
    await page.evaluate(() => { window.__pbDebug.setScore(910); window.__pbDebug.kill(); });
    await sleep(2100);
    const beforeAd = await page.evaluate(() => window.__mockSdk.log.length);
    await page.click('#btn-again');
    await sleep(1200);
    state = await page.evaluate(() => ({ state: PB.Game.state, calls: window.__mockSdk.log.filter(x => x.method === 'adv.showFullscreenAdv').length, runs: PB.Storage.state.runs }));
    check('interstitial is shown on the 3rd run', state.calls > 0, state);
    check('new run starts after interstitial', state.state === 'playing', state);
    check('runs counter is correct', state.runs === 3, state.runs);
    check('SDK log grew during interstitial', (await page.evaluate(() => window.__mockSdk.log.length)) > beforeAd);

    // Revive flow.
    await page.evaluate(() => { window.__pbDebug.setScore(1500); window.__pbDebug.kill(); });
    await sleep(2200);
    await page.click('#btn-revive');
    await sleep(900);
    state = await page.evaluate(() => ({ state: PB.Game.state, overlay: PB.UI.currentOverlay, revived: PB.Game.run && PB.Game.run.revived, runRecorded: PB.UI.runRecorded, best: PB.Storage.state.best, dust: PB.Storage.state.dust }));
    check('rewarded revive resumes the run', state.state === 'playing' && state.overlay === null && state.revived === true, state);
    check('revive rollback keeps the score record', state.best >= 1500, state);
    check('revive rollback restores the run counters', state.runRecorded === false, state);
    await page.evaluate(() => { window.__pbDebug.setScore(2600); window.__pbDebug.kill(); });
    await sleep(2200);
    state = await page.evaluate(() => ({ state: PB.Game.state, reviveHidden: document.getElementById('btn-revive').classList.contains('is-hidden'), doubleVisible: !document.getElementById('btn-double').classList.contains('is-hidden'), best: PB.Storage.state.best }));
    check('second death offers double dust, not a second revive', state.reviveHidden && state.doubleVisible, state);
    check('final score becomes the record', state.best === 2600, state);
    const dustBeforeDouble = await page.evaluate(() => PB.Storage.state.dust);
    await page.click('#btn-double');
    await sleep(900);
    state = await page.evaluate(() => ({ dust: PB.Storage.state.dust, doubled: PB.UI.doubled, text: document.getElementById('result-dust').textContent }));
    check('rewarded double dust works', state.doubled && state.dust > dustBeforeDouble, state);
    await page.click('#overlay-over [data-action="quit-to-menu"]');
    await sleep(400);

    // Missions.
    await page.evaluate(() => {
        window.__pbDebug.addDust(3000);
        const m = PB.Storage.ensureMissions();
        m.list.forEach(it => { m.progress[it.id] = it.target; });
        PB.Storage.saveLocal();
        PB.UI.refreshMenu();
        PB.UI.openMissions();
    });
    await sleep(300);
    state = await page.evaluate(() => ({ cards: document.querySelectorAll('.mission-card').length, claims: document.querySelectorAll('.mission-claim[data-action="claim-mission"]').length, bonus: !!document.querySelector('.bonus-card') }));
    check('three mission cards render', state.cards === 3 && state.claims === 3, state);
    check('mission bonus card renders', state.bonus, state);
    const dustBeforeMissions = await page.evaluate(() => PB.Storage.state.dust);
    for (let i = 0; i < 3; i++) {
        await page.evaluate(() => {
            const b = document.querySelector('.mission-claim[data-action="claim-mission"]');
            if (b) b.click();
        });
        await sleep(250);
    }
    state = await page.evaluate(() => ({ dust: PB.Storage.state.dust, claimed: document.querySelectorAll('.mission-claim.is-claimed').length, bonusReady: !!document.querySelector('.mission-claim[data-action="claim-bonus"]') }));
    check('mission rewards can be claimed', state.dust >= dustBeforeMissions + 150 && state.claimed >= 3, state);
    check('bonus unlocks after all missions', state.bonusReady, state);
    await page.click('.mission-claim[data-action="claim-bonus"]');
    await sleep(300);
    check('all-mission bonus is claimed', await page.evaluate(() => PB.Storage.state.missions.bonusClaimed === true));
    await page.click('#overlay-missions .close-btn');

    // Daily.
    await page.click('[data-action="open-daily"]');
    await sleep(200);
    const dustBeforeDaily = await page.evaluate(() => PB.Storage.state.dust);
    await page.click('#btn-daily-claim');
    await sleep(400);
    state = await page.evaluate(() => ({ dust: PB.Storage.state.dust, claimed: PB.Storage.state.daily.last, streak: PB.Storage.state.daily.streak, btn: document.getElementById('btn-daily-claim').disabled }));
    check('daily gift adds dust', state.dust > dustBeforeDaily, state);
    check('daily gift is marked claimed', !!state.claimed && state.streak === 1 && state.btn, state);
    await page.screenshot({ path: path.join(OUT, 'integration-daily.png') });
    await page.click('#overlay-daily .close-btn');

    // Shop purchase and equip.
    await page.click('[data-action="open-shop"]');
    await sleep(400);
    await page.click('.skin-card[data-id="solaris"]');
    await sleep(100);
    await page.click('#btn-skin-action');
    await sleep(400);
    state = await page.evaluate(() => ({ owned: PB.Storage.state.owned.slice(), equipped: PB.Storage.state.equipped, skin: PB.Game.skin.id }));
    check('skin purchase persists and equips', state.owned.indexOf('solaris') >= 0 && state.equipped === 'solaris' && state.skin === 'solaris', state);
    await page.screenshot({ path: path.join(OUT, 'integration-shop.png') });
    await page.click('#overlay-shop .close-btn');

    // Language change and persistence.
    await page.click('[data-action="open-settings"]');
    await sleep(200);
    await page.click('[data-action="set-lang"][data-lang="en"]');
    await sleep(300);
    state = await page.evaluate(() => ({ lang: PB.I18n.lang, stored: PB.Storage.state.lang, play: document.querySelector('.btn-play span').textContent }));
    check('manual language switch works', state.lang === 'en' && state.stored === 'en' && state.play === 'Play', state);
    await page.click('#overlay-settings .close-btn');

    // Local/cloud persistence across reload.
    const beforeReload = await page.evaluate(() => ({ best: PB.Storage.state.best, dust: PB.Storage.state.dust, runs: PB.Storage.state.runs, owned: PB.Storage.state.owned.slice(), lang: PB.Storage.state.lang, cloud: window.__mockSdk.readCloud() }));
    check('cloud save contains the progress key', beforeReload.cloud && beforeReload.cloud.pb_save_v1 && beforeReload.cloud.pb_save_v1.best === beforeReload.best, { best: beforeReload.best, cloud: beforeReload.cloud });
    await sleep(2500);
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(1500);
    state = await page.evaluate(() => ({ best: PB.Storage.state.best, dust: PB.Storage.state.dust, owned: PB.Storage.state.owned.slice(), equipped: PB.Storage.state.equipped, lang: PB.I18n.lang, play: document.querySelector('.btn-play span').textContent }));
    check('best score survives reload', state.best === beforeReload.best, { before: beforeReload.best, after: state.best });
    check('dust survives reload', state.dust === beforeReload.dust, { before: beforeReload.dust, after: state.dust });
    check('owned skin survives reload', state.owned.indexOf('solaris') >= 0 && state.equipped === 'solaris', state);
    check('manual language survives reload', state.lang === 'en' && state.play === 'Play', state);

    // SDK pause/resume (platform events) should freeze and resume a run.
    await page.evaluate(() => { PB.Storage.state.tutorialDone = true; PB.Storage.saveLocal(); });
    await page.click('#btn-play');
    await sleep(400);
    await page.evaluate(() => window.__mockSdk.pause());
    await sleep(200);
    state = await page.evaluate(() => ({ state: PB.Game.state, overlay: PB.UI.currentOverlay, reason: PB.UI.pauseReason }));
    check('platform pause stops gameplay without a menu', state.state === 'paused' && !state.overlay && state.reason === 'sdk', state);
    await page.evaluate(() => window.__mockSdk.resume());
    await sleep(300);
    check('platform resume continues the run', await page.evaluate(() => PB.Game.state === 'playing'));

    // Visibility pause.
    await page.evaluate(() => PB.UI.systemPause());
    await sleep(200);
    check('system pause shows the pause panel', await page.evaluate(() => PB.Game.state === 'paused' && PB.UI.currentOverlay === 'overlay-pause'));
    await page.click('#overlay-pause [data-action="resume"]');
    await sleep(200);
    await page.evaluate(() => PB.UI.quitToMenu());
    await sleep(300);

    // Auth flow on a guest page.
    const guest = await browser.newPage();
    guest.on('console', m => { if (m.type() === 'error') errors.push('guest console: ' + m.text()); });
    guest.on('pageerror', e => errors.push('guest pageerror: ' + e.message));
    await guest.goto('http://127.0.0.1:8123/?lang=ru&auth=0&debug=1', { waitUntil: 'networkidle0' });
    await sleep(1400);
    await guest.click('[data-action="open-rating"]');
    await sleep(700);
    let g = await guest.evaluate(() => ({ authVisible: !document.getElementById('auth-box').classList.contains('is-hidden'), rows: document.querySelectorAll('.leader-row').length, authorized: PB.SDK.isAuthorized() }));
    check('guest sees the sign-in offer', g.authVisible && !g.authorized, g);
    await guest.click('#auth-box [data-action="login"]');
    await sleep(1200);
    g = await guest.evaluate(() => ({ authVisible: !document.getElementById('auth-box').classList.contains('is-hidden'), authorized: PB.SDK.isAuthorized(), dialog: window.__mockSdk.log.some(x => x.method === 'auth.openAuthDialog') }));
    check('Yandex ID sign-in works', g.authorized && !g.authVisible && g.dialog, g);
    await guest.screenshot({ path: path.join(OUT, 'integration-rating-auth.png') });
    await guest.close();

    // Frame rate sample.
    const fps = await page.evaluate(() => new Promise(resolve => {
        let frames = 0;
        const start = performance.now();
        function tick(now) {
            frames++;
            if (now - start >= 1500) resolve(frames / ((now - start) / 1000));
            else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
    }));
    check('render loop runs at a healthy rate', fps > 40, Math.round(fps));

    check('no console/page errors', errors.length === 0, errors);

    const report = { passed, failed, failures, errors, fps: Math.round(fps), finishedAt: new Date().toISOString() };
    fs.writeFileSync(path.join(OUT, 'integration-report.json'), JSON.stringify(report, null, 2));
    console.log('\nRESULT:', passed, 'passed,', failed, 'failed');
    if (errors.length) console.log('ERRORS:', errors);
    await browser.close();
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

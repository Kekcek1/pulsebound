const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = path.join(__dirname, 'tmp');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: 'new',
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--force-device-scale-factor=1'],
        defaultViewport: null
    });
    const errors = [];

    async function run(width, height, name) {
        const page = await browser.newPage();
        await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        page.on('console', m => { if (m.type() === 'error') errors.push(name + ' console: ' + m.text()); });
        page.on('pageerror', e => errors.push(name + ' pageerror: ' + e.message));
        await page.goto('http://127.0.0.1:8123/?lang=ru&auth=1&debug=1', { waitUntil: 'networkidle0' });
        await page.evaluate(() => { localStorage.clear(); localStorage.removeItem('pb_mock_cloud_v1'); localStorage.removeItem('pb_mock_best'); });
        await page.reload({ waitUntil: 'networkidle0' });
        await sleep(1400);
        const metrics = await page.evaluate(() => {
            const stage = document.getElementById('stage').getBoundingClientRect();
            const menu = document.querySelector('.menu-content').getBoundingClientRect();
            return {
                stage: { w: stage.width, h: stage.height, x: stage.x, y: stage.y },
                menu: { top: menu.top, bottom: menu.bottom, height: menu.height },
                scroll: { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight },
                viewport: { w: innerWidth, h: innerHeight },
                overflows: Array.from(document.querySelectorAll('#screen-menu *')).filter(el => {
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > stage.bottom + 1);
                }).slice(0, 8).map(el => el.id || el.className || el.tagName)
            };
        });
        console.log(name, metrics);
        await page.screenshot({ path: path.join(OUT, name + '-menu.png') });
        await page.tap('#btn-play');
        await sleep(1200);
        await page.screenshot({ path: path.join(OUT, name + '-game.png') });
        const game = await page.evaluate(() => ({ state: PB.Game.state, stage: document.getElementById('stage').getBoundingClientRect().toJSON(), score: PB.Game.stats().score, hint: document.getElementById('tutorial-text').textContent }));
        console.log(name, 'game', game);
        // Open menu again by completing tutorial via debug, then quit.
        await page.evaluate(() => { if (PB.Game.tutorial) { PB.Game.finishTutorial(); } });
        await sleep(400);
        await page.evaluate(() => { PB.Game.invulnT = 999; });
        await page.evaluate(() => { PB.Game.pause(); PB.UI.quitToMenu(); });
        await sleep(300);
        await page.evaluate(() => { window.__pbDebug.addDust(1000); });
        await page.tap('[data-action="open-shop"]');
        await sleep(500);
        await page.screenshot({ path: path.join(OUT, name + '-shop.png') });
        const shop = await page.evaluate(() => {
            const p = document.querySelector('#overlay-shop .panel');
            const r = p.getBoundingClientRect();
            return { panel: { top: r.top, bottom: r.bottom, h: r.height }, scrollable: p.scrollHeight > p.clientHeight + 2, cards: document.querySelectorAll('.skin-card').length };
        });
        console.log(name, 'shop', shop);
        await page.tap('#overlay-shop .close-btn');
        await page.tap('[data-action="open-rating"]');
        await sleep(700);
        await page.screenshot({ path: path.join(OUT, name + '-rating.png') });
        await page.tap('[data-tab="me"]');
        await sleep(200);
        await page.screenshot({ path: path.join(OUT, name + '-rating-me.png') });
        await page.tap('#overlay-rating .close-btn');
        await page.tap('[data-action="open-settings"]');
        await sleep(300);
        await page.screenshot({ path: path.join(OUT, name + '-settings.png') });
        const settings = await page.evaluate(() => {
            const p = document.querySelector('#overlay-settings .panel');
            const r = p.getBoundingClientRect();
            return { panel: { top: r.top, bottom: r.bottom, h: r.height }, scrollable: p.scrollHeight > p.clientHeight + 2 };
        });
        console.log(name, 'settings', settings);
        await page.close();
    }

    await run(390, 844, 'mobile-390x844');
    await run(844, 390, 'landscape-844x390');
    await run(360, 640, 'mobile-360x640');
    console.log('errors:', errors);
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

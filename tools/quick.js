const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT = path.join(__dirname, 'tmp');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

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
    page.on('requestfailed', r => errors.push('requestfailed: ' + r.url() + ' ' + (r.failure() && r.failure().errorText)));
    await page.goto('http://127.0.0.1:8123/?lang=ru&auth=1&debug=1', { waitUntil: 'networkidle0', timeout: 30000 });
    await new Promise(r => setTimeout(r, 1800));
    await page.screenshot({ path: path.join(OUT, 'menu-1366.png') });
    console.log('menu visible:', await page.evaluate(() => ({
        boot: document.getElementById('boot').className,
        menu: document.getElementById('screen-menu').className,
        state: PB.Game.state,
        sdk: PB.SDK.available,
        log: (window.__mockSdk && window.__mockSdk.log || []).map(x => x.method)
    })));
    await page.click('#btn-play');
    await new Promise(r => setTimeout(r, 1300));
    await page.screenshot({ path: path.join(OUT, 'game-1366.png') });
    console.log('game:', await page.evaluate(() => ({
        state: PB.Game.state,
        stats: PB.Game.stats(),
        obstacles: PB.Game.obstacles.length,
        orbs: PB.Game.orbs.length,
        tutorial: !!PB.Game.tutorial,
        hint: document.getElementById('tutorial-hint').className,
        hintText: document.getElementById('tutorial-text').textContent,
        sdk: (window.__mockSdk && window.__mockSdk.log || []).map(x => x.method)
    })));
    await new Promise(r => setTimeout(r, 2800));
    console.log('after 4s:', await page.evaluate(() => ({ state: PB.Game.state, stats: PB.Game.stats(), overlay: document.getElementById('overlay-over').className })));
    await page.screenshot({ path: path.join(OUT, 'after-4s.png') });
    console.log('errors:', errors);
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

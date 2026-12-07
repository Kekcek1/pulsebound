const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = path.resolve(__dirname, '..');
const STORE = path.join(ROOT, 'store');
const SHOTS = path.join(STORE, 'screenshots');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function ensure(dir) { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); }

function verify(file, w, h) {
    const png = PNG.sync.read(fs.readFileSync(file));
    const ok = png.width === w && png.height === h;
    console.log((ok ? 'OK  ' : 'BAD ') + path.basename(file) + ' ' + png.width + 'x' + png.height);
    return ok;
}

async function promo(browser) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1 });
    await page.goto('file:///' + path.join(__dirname, 'promo.html').replace(/\\/g, '/'), { waitUntil: 'load' });
    await sleep(300);
    const ids = [
        ['icon', 512, 512, 'icon-512.png'],
        ['cover', 800, 470, 'cover-800x470.png'],
        ['hero', 1560, 520, 'hero-1560x520.png']
    ];
    for (const [id, w, h, file] of ids) {
        await page.evaluate((id) => {
            for (const other of ['icon', 'cover', 'hero']) {
                document.getElementById(other).style.display = other === id ? 'block' : 'none';
            }
        }, id);
        await sleep(120);
        const el = await page.$('#' + id);
        await el.screenshot({ path: path.join(STORE, file) });
        verify(path.join(STORE, file), w, h);
    }
    await page.close();
}

async function gameShots(browser, width, height, dpr, prefix, count) {
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: dpr, isMobile: dpr > 1, hasTouch: dpr > 1 });
    await page.goto('http://127.0.0.1:8123/?lang=ru&auth=1&debug=1', { waitUntil: 'networkidle0' });
    await page.evaluate(() => {
        localStorage.clear();
        localStorage.removeItem('pb_mock_cloud_v1');
        PB.Storage.state.tutorialDone = true;
        PB.Storage.state.best = 12480;
        PB.Storage.state.dust = 2350;
        PB.Storage.state.runs = 17;
        PB.Storage.state.totalDust = 4120;
        PB.Storage.state.totalOrbs = 348;
        PB.Storage.state.totalTime = 1460;
        PB.Storage.state.maxSector = 6;
        PB.Storage.state.bestCombo = 5;
        PB.Storage.saveLocal();
    });
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(1300);
    await page.click('#btn-play');
    await page.evaluate(() => {
        window.__shotBot = setInterval(() => {
            const g = PB.Game;
            if (!g || g.state !== 'playing' || !g.run) return;
            const danger = g.obstacles.filter(o => {
                const d = o.angle - g.player.angle;
                return !o.dead && !o.passed && d > 0 && d < 1.05 && o.lane === g.player.lane;
            }).sort((a, b) => a.angle - b.angle)[0];
            if (danger) {
                const other = g.obstacles.some(o => {
                    const d = o.angle - g.player.angle;
                    return !o.dead && !o.passed && Math.abs(d) < 0.35 && o.lane !== g.player.lane;
                });
                if (!other) g.switchLane();
            }
        }, 25);
    });
    await sleep(7200);
    await page.screenshot({ path: path.join(SHOTS, prefix + '-01.png') });
    verify(path.join(SHOTS, prefix + '-01.png'), width * dpr, height * dpr);

    // Overdrive moment.
    await page.evaluate(() => { PB.Game.flow = 0.999; });
    await page.evaluate(() => { if (PB.Game.flow >= 0.99) PB.Game.startOverdrive(); });
    await sleep(550);
    await page.screenshot({ path: path.join(SHOTS, prefix + '-02.png') });
    verify(path.join(SHOTS, prefix + '-02.png'), width * dpr, height * dpr);

    // Later sector (palette variety).
    if (count > 2) {
        await sleep(9000);
        await page.screenshot({ path: path.join(SHOTS, prefix + '-03.png') });
        verify(path.join(SHOTS, prefix + '-03.png'), width * dpr, height * dpr);
    }
    const stats = await page.evaluate(() => ({ stats: PB.Game.stats(), state: PB.Game.state, sector: PB.Game.sector }));
    console.log(prefix, stats);
    await page.close();
}

(async () => {
    ensure(STORE);
    ensure(SHOTS);
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: 'new',
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
        defaultViewport: null
    });
    await promo(browser);
    await gameShots(browser, 1600, 900, 1, 'desktop', 3);
    await gameShots(browser, 450, 800, 2, 'mobile', 3);
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

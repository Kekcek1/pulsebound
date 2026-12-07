/* Extract the release ZIP and smoke-test it through a local server. */
const fs = require('fs');
const path = require('path');
const http = require('http');
const AdmZip = require('adm-zip');
const puppeteer = require('puppeteer-core');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = path.resolve(__dirname, '..');
const ZIP = path.join(ROOT, 'dist', 'pulsebound-1.0.0.zip');
const EXTRACT = path.join(__dirname, 'tmp', 'archive-check-' + Date.now());
const PORT = 31781;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function mime(name) {
    const ext = path.extname(name).toLowerCase();
    return {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png'
    }[ext] || 'application/octet-stream';
}

(async () => {
    fs.mkdirSync(EXTRACT, { recursive: true });
    new AdmZip(ZIP).extractAllTo(EXTRACT, true);
    if (!fs.existsSync(path.join(EXTRACT, 'index.html'))) throw new Error('index.html missing from archive');

    const server = http.createServer((req, res) => {
        let pathname = decodeURIComponent(req.url.split('?')[0]);
        if (pathname === '/sdk.js') {
            res.writeHead(200, { 'Content-Type': mime('sdk.js'), 'Cache-Control': 'no-store' });
            return res.end(fs.readFileSync(path.join(__dirname, 'sdk-mock.js')));
        }
        if (pathname === '/') pathname = '/index.html';
        const file = path.resolve(EXTRACT, '.' + pathname);
        if (!file.startsWith(EXTRACT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
            res.writeHead(404); return res.end('not found');
        }
        res.writeHead(200, { 'Content-Type': mime(file), 'Cache-Control': 'no-store' });
        res.end(fs.readFileSync(file));
    });
    await new Promise(r => server.listen(PORT, '127.0.0.1', r));

    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: 'new',
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
        defaultViewport: { width: 1366, height: 768 }
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    await page.goto('http://127.0.0.1:' + PORT + '/?lang=ru&auth=1&debug=1', { waitUntil: 'networkidle0' });
    await sleep(1400);
    const before = await page.evaluate(() => ({
        menu: !document.getElementById('screen-menu').classList.contains('is-hidden'),
        boot: document.getElementById('boot').classList.contains('is-hidden'),
        sdk: PB.SDK.available,
        log: window.__mockSdk.log.map(x => x.method),
        title: document.title,
        lang: PB.I18n.lang
    }));
    await page.click('#btn-play');
    await sleep(900);
    await page.evaluate(() => { PB.Game.invulnT = 999; PB.Game.run.score = 500; PB.Game.die(); });
    await sleep(2200);
    const after = await page.evaluate(() => ({
        state: PB.Game.state,
        overlay: PB.UI.currentOverlay,
        best: PB.Storage.state.best,
        scoreText: document.getElementById('result-score').textContent,
        log: window.__mockSdk.log.map(x => x.method)
    }));
    await browser.close();
    await new Promise(r => server.close(r));

    const result = { zip: ZIP, extract: EXTRACT, before, after, errors, ok: before.menu && before.sdk && after.overlay === 'overlay-over' && errors.length === 0 };
    fs.writeFileSync(path.join(ROOT, 'tools', 'tmp', 'archive-report.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });

const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ffmpeg = require('ffmpeg-static');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = path.resolve(__dirname, '..');
const FRAMES = path.join(__dirname, 'tmp', 'video-frames-' + Date.now());
const OUTDIR = path.join(ROOT, 'store', 'video');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    fs.mkdirSync(FRAMES, { recursive: true });
    fs.mkdirSync(OUTDIR, { recursive: true });

    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: 'new',
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'],
        defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 }
    });
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:8123/?lang=ru&auth=1&debug=1', { waitUntil: 'networkidle0' });
    await page.evaluate(() => {
        localStorage.clear();
        localStorage.removeItem('pb_mock_cloud_v1');
        PB.Storage.state.tutorialDone = true;
        PB.Storage.state.best = 12480;
        PB.Storage.state.dust = 2350;
        PB.Storage.state.runs = 17;
        PB.Storage.saveLocal();
    });
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(1300);

    const client = await page.target().createCDPSession();
    const saved = [];
    let frameIndex = 0;
    let written = 0;
    client.on('Page.screencastFrame', async (event) => {
        const idx = frameIndex++;
        try {
            await client.send('Page.screencastFrameAck', { sessionId: event.sessionId });
        } catch (e) { /* ignore */ }
        if (idx % 2 !== 0) return;
        const file = 'frame-' + String(written).padStart(5, '0') + '.jpg';
        fs.writeFileSync(path.join(FRAMES, file), Buffer.from(event.data, 'base64'));
        saved.push({ file: file, at: Date.now() });
        written++;
    });
    await client.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 86,
        maxWidth: 1280,
        maxHeight: 720,
        everyNthFrame: 1
    });

    await sleep(800);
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
    await sleep(4800);
    await page.evaluate(() => { PB.Game.startOverdrive(); });
    await sleep(5200);
    await page.evaluate(() => { PB.Game.startOverdrive(); });
    await sleep(5300);

    await client.send('Page.stopScreencast').catch(() => {});
    await browser.close();

    if (!saved.length) throw new Error('No screencast frames captured');
    const total = Math.max(0.1, (saved[saved.length - 1].at - saved[0].at) / 1000);
    const lines = [];
    for (let i = 0; i < saved.length; i++) {
        const next = saved[i + 1];
        const d = next ? Math.max(0.01, (next.at - saved[i].at) / 1000) : 0.08;
        lines.push("file '" + saved[i].file + "'");
        lines.push('duration ' + d.toFixed(4));
    }
    // Repeat the last file so the concat demuxer keeps the final duration.
    lines.push("file '" + saved[saved.length - 1].file + "'");
    fs.writeFileSync(path.join(FRAMES, 'list.txt'), lines.join('\n'));
    console.log('frames:', saved.length, 'capture seconds:', total.toFixed(2));

    const outFile = path.join(OUTDIR, 'pulsebound-trailer.mp4');
    execFileSync(ffmpeg, [
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', path.join(FRAMES, 'list.txt'),
        '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '20',
        '-movflags', '+faststart',
        outFile
    ], { stdio: 'inherit' });
    console.log('video:', outFile);
})().catch(e => { console.error(e); process.exit(1); });

const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = path.resolve(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const js = ['i18n.js', 'storage.js', 'audio.js', 'sdk.js', 'game.js', 'ui.js', 'main.js']
    .map(f => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n');

const keys = new Set();
for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) keys.add(m[1]);
for (const m of js.matchAll(/\bt\('([A-Za-z0-9_.]+)'/g)) keys.add(m[1]);
for (const m of js.matchAll(/PB\.I18n\.t\('([A-Za-z0-9_.]+)'/g)) keys.add(m[1]);
for (const m of js.matchAll(/titleKey:\s*'([^']+)'/g)) keys.add(m[1]);

(async () => {
    const browser = await puppeteer.launch({
        executablePath: CHROME,
        headless: 'new',
        args: ['--no-sandbox', '--hide-scrollbars'],
        defaultViewport: { width: 1366, height: 768 }
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:8123/?lang=ru&auth=1&debug=1', { waitUntil: 'networkidle0' });
    await sleep(1300);

    const result = await page.evaluate((keyList) => {
        const out = { missing: {}, rawNodes: [], untranslated: {}, placeholderLeft: {} };
        for (const lang of ['ru', 'en', 'tr']) {
            PB.I18n.setManual(lang);
            out.missing[lang] = [];
            out.placeholderLeft[lang] = [];
            for (const key of keyList) {
                const val = PB.I18n.t(key);
                if (val === key) out.missing[lang].push(key);
                if (/\{[a-zA-Z_]+\}/.test(val)) out.placeholderLeft[lang].push(key + ' => ' + val);
            }
        }
        PB.I18n.setManual('ru');
        PB.I18n.apply();
        for (const node of document.querySelectorAll('[data-i18n]')) {
            const key = node.getAttribute('data-i18n');
            const val = PB.I18n.t(key);
            if (node.textContent.trim() === key && val === key) out.rawNodes.push(key);
            if (node.textContent.trim() === key && val !== key) out.rawNodes.push(key + ' (not applied)');
        }
        return out;
    }, Array.from(keys));
    console.log(JSON.stringify(result, null, 2));
    console.log('keys checked:', keys.size);
    console.log('errors:', errors);
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

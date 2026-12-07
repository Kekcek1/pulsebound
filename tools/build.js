/* Builds the Yandex Games archive from production files only. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');

const ROOT = path.resolve(__dirname, '..');
const VERSION = '1.0.0';
const STAGE = path.join(__dirname, 'tmp', 'build-' + Date.now());
const OUT_DIR = path.join(ROOT, 'dist');
const ZIP_PATH = path.join(OUT_DIR, 'pulsebound-' + VERSION + '.zip');
const PRODUCTION = ['index.html', 'css', 'js', 'assets'];

function copyRecursive(src, dst) {
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
        fs.mkdirSync(dst, { recursive: true });
        for (const name of fs.readdirSync(src)) {
            if (name === '__pycache__' || name === '.DS_Store') continue;
            copyRecursive(path.join(src, name), path.join(dst, name));
        }
    } else {
        fs.copyFileSync(src, dst);
    }
}

function walk(dir, prefix, out) {
    for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        const rel = prefix ? prefix + '/' + name : name;
        const stat = fs.statSync(full);
        if (stat.isDirectory()) walk(full, rel, out);
        else out.push({ rel, size: stat.size });
    }
    return out;
}

fs.mkdirSync(STAGE, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
for (const item of PRODUCTION) {
    copyRecursive(path.join(ROOT, item), path.join(STAGE, item));
}

const files = walk(STAGE, '', []).sort((a, b) => a.rel.localeCompare(b.rel));
const problems = [];
let total = 0;
for (const file of files) {
    total += file.size;
    if (/\s/.test(file.rel)) problems.push('space in filename: ' + file.rel);
    if (/[^\x00-\x7F]/.test(file.rel)) problems.push('non-ASCII filename: ' + file.rel);
    if (file.rel.split('/').some(part => part.startsWith('.'))) problems.push('hidden file: ' + file.rel);
}
if (!files.some(f => f.rel === 'index.html')) problems.push('index.html is not at archive root');
if (total > 100 * 1024 * 1024) problems.push('uncompressed size exceeds 100 MB: ' + total);
if (problems.length) {
    console.error('BUILD FAILED');
    problems.forEach(p => console.error(' - ' + p));
    process.exit(1);
}

const zip = new AdmZip();
zip.addLocalFolder(STAGE);
zip.writeZip(ZIP_PATH);

const check = new AdmZip(ZIP_PATH);
const entries = check.getEntries().map(e => e.entryName);
const expected = files.map(f => f.rel).sort();
const actual = entries.filter(n => !n.endsWith('/')).sort();
const missing = expected.filter(n => actual.indexOf(n) < 0);
const extra = actual.filter(n => expected.indexOf(n) < 0);
if (missing.length || extra.length) {
    console.error('ZIP VERIFICATION FAILED', { missing, extra });
    process.exit(1);
}

const hash = crypto.createHash('sha256').update(fs.readFileSync(ZIP_PATH)).digest('hex');
fs.writeFileSync(path.join(OUT_DIR, 'SHA256.txt'), hash + '  pulsebound-' + VERSION + '.zip\n');
const report = {
    version: VERSION,
    archive: path.basename(ZIP_PATH),
    bytes: fs.statSync(ZIP_PATH).size,
    uncompressedBytes: total,
    files: files.length,
    sha256: hash,
    entries: actual,
    builtAt: new Date().toISOString()
};
fs.writeFileSync(path.join(OUT_DIR, 'archive-report.json'), JSON.stringify(report, null, 2));
console.log('OK archive:', ZIP_PATH);
console.log('files:', files.length, 'uncompressed:', total, 'zip:', report.bytes);
console.log('sha256:', hash);
console.log('index.html at root:', actual.indexOf('index.html') >= 0);

/* Tiny static server for local testing. Serves the mock SDK at /sdk.js. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8123);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8'
};

function send(res, code, type, body) {
    res.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'X-Content-Type-Options': 'nosniff'
    });
    res.end(body);
}

const server = http.createServer((req, res) => {
    const parsed = url.parse(req.url);
    let pathname = decodeURIComponent(parsed.pathname || '/');

    if (pathname === '/sdk.js') {
        return send(res, 200, MIME['.js'], fs.readFileSync(path.join(__dirname, 'sdk-mock.js')));
    }
    if (pathname === '/favicon.ico') {
        return send(res, 200, MIME['.svg'], fs.readFileSync(path.join(ROOT, 'assets', 'favicon.svg')));
    }
    if (pathname === '/' || pathname === '') pathname = '/index.html';

    const filePath = path.resolve(ROOT, '.' + pathname);
    if (!filePath.startsWith(ROOT)) return send(res, 403, MIME['.txt'], 'Forbidden');
    fs.readFile(filePath, (err, data) => {
        if (err) {
            return send(res, 404, MIME['.txt'], 'Not found: ' + pathname);
        }
        const ext = path.extname(filePath).toLowerCase();
        send(res, 200, MIME[ext] || 'application/octet-stream', data);
    });
});

server.listen(PORT, '127.0.0.1', () => {
    console.log('Pulsebound test server: http://127.0.0.1:' + PORT + '/');
});

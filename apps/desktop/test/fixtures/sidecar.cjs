// A tiny sidecar for supervisor integration tests: /health needs the launch token.
const http = require('http');
const port = Number(process.env.PORT);
const token = process.env.DOZU_LAUNCH_TOKEN;
const crashAfter = Number(process.env.FIXTURE_CRASH_AFTER_MS || 0);
const srv = http.createServer((req, res) => {
    if (req.url === '/health' && req.headers['x-dozu-launch-token'] === token) { res.statusCode = 200; return res.end('ok'); }
    res.statusCode = 401; res.end();
});
srv.listen(port, '127.0.0.1', () => { if (crashAfter) setTimeout(() => process.exit(3), crashAfter); });

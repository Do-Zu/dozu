const http = require('node:http');

function request(origin, route, method = 'GET', headers = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request(new URL(route, origin), { method, headers, agent: false }, (response) => {
            let body = '';
            response.setEncoding('utf8');
            response.on('data', (chunk) => {
                body += chunk;
                if (body.length > 8192) req.destroy(new Error('Local service response is too large.'));
            });
            response.on('error', reject);
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
        });
        const timer = setTimeout(() => req.destroy(new Error('Local service request timed out.')), 5000);
        req.on('close', () => clearTimeout(timer));
        req.on('error', reject);
        req.end();
    });
}

module.exports = { request };

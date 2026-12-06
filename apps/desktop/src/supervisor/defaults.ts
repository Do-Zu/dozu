import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import type { SupervisorDeps } from './types';

export const LOOPBACK = '127.0.0.1';

export function findFreePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.on('error', reject);
        srv.listen(0, LOOPBACK, () => {
            const addr = srv.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            srv.close(() => (port ? resolve(port) : reject(new Error('no port assigned'))));
        });
    });
}

export function probeHttp(url: string, tokenHeader: string, token: string): Promise<boolean> {
    return new Promise((resolve) => {
        const req = http.get(url, { headers: { [tokenHeader]: token }, timeout: 1500 }, (res) => {
            res.resume();
            resolve(res.statusCode === 200);
        });
        req.on('timeout', () => req.destroy());
        req.on('error', () => resolve(false));
    });
}

export const defaultDeps: SupervisorDeps = {
    findFreePort,
    createToken: () => crypto.randomBytes(32).toString('hex'),
    probe: probeHttp,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

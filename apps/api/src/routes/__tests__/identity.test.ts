import fs from 'node:fs';
import path from 'node:path';

/**
 * ADR 0001: every request is the Learner's. That identity comes from `authMiddleware`, which each route module
 * mounts; there is no global `/api` identity shim any more, so a route that reads `req.currentUser` must mount it.
 * These checks read the sources because every handler is wrapped by `globalAsyncHandler`, which hides which
 * function a route was given.
 */
const SRC = path.resolve(__dirname, '../..');
const ROUTES = path.join(SRC, 'routes');
const read = (file: string) => fs.readFileSync(file, 'utf8');

/** Route modules that serve no Learner data and so never ask who is calling. */
const PUBLIC_ROUTE_MODULES: Record<string, string[]> = {
    'demo/demo.routes.ts': ['controllers/demo.controller.ts'],
    'sse/sse.routes.ts': ['controllers/sse'],
    'embedding/embedding.route.ts': ['controllers/embedding'],
};

const routeModules = (dir = ROUTES): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === '__tests__' ? [] : routeModules(full);
        const isRoute = /\.routes?\.ts$/.test(entry.name) && !['api.routes.ts', 'register.routes.ts'].includes(entry.name);
        return isRoute ? [full] : [];
    });

const relative = (file: string) => path.relative(ROUTES, file).split(path.sep).join('/');

const sourcesUnder = (target: string): string[] => {
    const full = path.join(SRC, target);
    if (fs.statSync(full).isFile()) return [full];
    return fs
        .readdirSync(full, { withFileTypes: true })
        .flatMap(entry => sourcesUnder(path.join(target, entry.name)))
        .filter(file => file.endsWith('.ts'));
};

describe('identity without a global shim', () => {
    it('the entry point mounts no identity middleware of its own', () => {
        const entry = read(path.join(SRC, 'index.ts'));

        expect(entry).not.toMatch(/learnerIdentity/);
    });

    it('there is one identity middleware, authMiddleware, and no second copy of it', () => {
        expect(fs.existsSync(path.join(SRC, 'desktop/learnerIdentity.middleware.ts'))).toBe(false);
        expect(read(path.join(SRC, 'middleware/auth.middleware.ts'))).toMatch(/export const authMiddleware: RequestHandler/);
    });

    it('every route module except the public ones applies authMiddleware to all its routes', () => {
        const withoutAuth = routeModules()
            .filter(file => !(relative(file) in PUBLIC_ROUTE_MODULES))
            .filter(file => {
                const source = read(file);
                if (/\.use\(\s*authMiddleware\s*[,)]/.test(source)) return false;
                // Per-route use: every verb call must carry it.
                const verbCalls = source.match(/router\.(get|post|put|patch|delete)\(/g) ?? [];
                const guardedCalls = source.match(/router\.(get|post|put|patch|delete)\([^;]*?authMiddleware/gs) ?? [];
                return verbCalls.length === 0 || guardedCalls.length !== verbCalls.length;
            })
            .map(relative);

        expect(withoutAuth).toEqual([]);
    });

    it('the public route modules never read who is calling', () => {
        const readers = Object.entries(PUBLIC_ROUTE_MODULES).flatMap(([routeModule, controllers]) =>
            [path.join('routes', routeModule), ...controllers].flatMap(sourcesUnder).filter(file => {
                const source = read(file);
                return /currentUser|getUserIdFromRequest/.test(source);
            })
        );

        expect(readers.map(file => path.relative(SRC, file))).toEqual([]);
    });
});

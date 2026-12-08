/* eslint-disable no-undef */
import { createHealthHandler, createReadiness } from '../readiness';

const call = (handler: ReturnType<typeof createHealthHandler>) => {
    const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    handler({} as never, res, jest.fn());
    return { code: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
};

describe('Local Service readiness (/health)', () => {
    it('is 503 while the database is not yet open and migrated', () => {
        const readiness = createReadiness({ desktop: true });
        expect(call(createHealthHandler(readiness))).toMatchObject({ code: 503, body: { status: 'starting' } });
    });

    it('is 200 once the database is open and migrated', () => {
        const readiness = createReadiness({ desktop: true });
        readiness.markDatabaseReady();
        expect(call(createHealthHandler(readiness))).toMatchObject({
            code: 200,
            body: { status: 'success', ready: true, database: 'ready' },
        });
    });

    it('is 503 again after the database is closed for shutdown', () => {
        const readiness = createReadiness({ desktop: true });
        readiness.markDatabaseReady();
        readiness.markDatabaseClosed();
        expect(call(createHealthHandler(readiness)).code).toBe(503);
    });

    it('keeps the Website behaviour: always 200 with the original body, no desktop database to wait for', () => {
        const readiness = createReadiness({ desktop: false });
        expect(call(createHealthHandler(readiness))).toMatchObject({
            code: 200,
            body: { message: 'Hello, World!', code: 200, status: 'success' },
        });
        expect(call(createHealthHandler(readiness)).body).not.toHaveProperty('database');
    });

    it('runs onReady callbacks once the database is ready, and at once when it already is', () => {
        const readiness = createReadiness({ desktop: true });
        const early = jest.fn();
        readiness.onReady(early);
        expect(early).not.toHaveBeenCalled();
        readiness.markDatabaseReady();
        expect(early).toHaveBeenCalledTimes(1);
        const late = jest.fn();
        readiness.onReady(late);
        expect(late).toHaveBeenCalledTimes(1);
        expect(createReadiness({ desktop: false }).onReady(late)).toBeUndefined();
        expect(late).toHaveBeenCalledTimes(2);
    });
});

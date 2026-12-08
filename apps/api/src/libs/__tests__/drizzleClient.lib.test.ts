const info = jest.fn();
const error = jest.fn();

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info, error, warn: jest.fn(), debug: jest.fn() },
}));

describe('drizzleClient', () => {
    it('initializes without logging the circular db object', async () => {
        const { db, closeDb } = await import('@/libs/drizzleClient.lib');

        expect(db()).toBeDefined();

        expect(error).not.toHaveBeenCalled();
        // The logger serializes its metadata as JSON; a circular value throws there.
        for (const call of info.mock.calls) {
            expect(() => JSON.stringify(call[1])).not.toThrow();
        }
        await closeDb();
    });
});

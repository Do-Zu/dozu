import { launchTokenSocketGuard } from '../socket.io';

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const socket = (handshake: { auth?: Record<string, unknown>; headers?: Record<string, string> }) =>
    ({ handshake: { auth: {}, headers: {}, ...handshake } }) as any;
const run = (env: NodeJS.ProcessEnv, handshake: Parameters<typeof socket>[0]) => {
    const next = jest.fn();
    launchTokenSocketGuard(env)(socket(handshake), next);
    return next;
};

describe('launchTokenSocketGuard', () => {
    const env = { DOZU_DESKTOP: '1', DOZU_LAUNCH_TOKEN: 'secret' };

    it('rejects a connection without the token or with a wrong one', () => {
        expect(run(env, {}).mock.calls[0][0]).toBeInstanceOf(Error);
        expect(run(env, { auth: { launchToken: 'nope' } }).mock.calls[0][0]).toBeInstanceOf(Error);
        expect(run(env, { auth: { launchToken: ['secret'] } }).mock.calls[0][0]).toBeInstanceOf(Error);
    });

    it('accepts the token in the handshake auth or in the header', () => {
        expect(run(env, { auth: { launchToken: 'secret' } })).toHaveBeenCalledWith();
        expect(run(env, { headers: { 'x-dozu-launch-token': 'secret' } })).toHaveBeenCalledWith();
    });

    it('lets every connection through in the Website build, refuses all in a Desktop App without a token', () => {
        expect(run({}, {})).toHaveBeenCalledWith();
        expect(run({ DOZU_DESKTOP: '1' }, {}).mock.calls[0][0]).toBeInstanceOf(Error);
    });
});

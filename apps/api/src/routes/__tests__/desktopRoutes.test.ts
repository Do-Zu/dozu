jest.setTimeout(120_000);

// nanoid ships as ESM only, which Jest cannot load; the class routes import it and nothing here calls it.
jest.mock('nanoid', () => ({ nanoid: () => 'id', customAlphabet: () => () => 'id' }));

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const ENV_KEYS = ['DOZU_DESKTOP', 'DOZU_DATA_DIR'] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
    ENV_KEYS.forEach(key => {
        saved[key] = process.env[key];
        delete process.env[key];
    });
});

afterEach(() => {
    ENV_KEYS.forEach(key => {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
    });
});

/** Paths of every router the API mounts, loaded fresh under the env a test set up (each route module registers itself on import). */
const mountedPaths = (): string[] => {
    let paths: string[] = [];
    jest.isolateModules(() => {
        require('@/routes/api.routes');
        const { getRoutes } = require('@/routes/register.routes');
        paths = getRoutes().map((route: { path: string }) => route.path);
    });
    return paths;
};

/** What ADR 0001 removes for the Learner: accounts and tokens, roles, classes and class work, plans and payments. */
const ACCOUNT_AND_MULTI_USER_PREFIXES = [
    '/auth',
    '/admin',
    '/teacher-requests',
    '/classes',
    '/enrollments',
    '/assignments',
    '/learning-material',
    '/quiz-class',
    '/student/class-quiz',
    '/teacher/class-quiz',
    '/subscription',
    '/payment',
];

const startsWithAny = (path: string, prefixes: string[]) =>
    prefixes.some(prefix => path === prefix || path.startsWith(`${prefix}/`));

describe('routes the Local Service mounts', () => {
    it('in the Desktop App leaves out sign-in, tokens, roles, classes, subscriptions and payments', () => {
        process.env.DOZU_DESKTOP = '1';

        const paths = mountedPaths();

        expect(paths.filter(path => startsWithAny(path, ACCOUNT_AND_MULTI_USER_PREFIXES))).toEqual([]);
    });

    it('in the Desktop App still mounts what the Learner studies with', () => {
        process.env.DOZU_DESKTOP = '1';

        const paths = mountedPaths();

        expect(paths).toEqual(
            expect.arrayContaining(['/topics', '/flashcards', '/profile', '/onboarding', '/anki_settings'])
        );
    });

    it('in the Website still mounts all of them (the Website keeps its accounts)', () => {
        const paths = mountedPaths();

        const missing = ACCOUNT_AND_MULTI_USER_PREFIXES.filter(prefix => !paths.some(path => startsWithAny(path, [prefix])));
        expect(missing).toEqual([]);
    });
});

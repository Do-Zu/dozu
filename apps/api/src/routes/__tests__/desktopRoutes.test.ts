jest.setTimeout(120_000);

// nanoid ships as ESM only, which Jest cannot load; the route modules import it and nothing here calls it.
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

/** What ADR 0001 removes: accounts and tokens, roles, classes and class work, plans and payments. The account code lives in apps/api/archive; the class code is deleted. */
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
    it.each([
        ['the Desktop App', { DOZU_DESKTOP: '1' }],
        ['the Website build, which runs on the same Local Service', {}],
    ])('in %s leaves out sign-in, tokens, roles, classes, subscriptions and payments', (_label, env) => {
        Object.assign(process.env, env);

        const paths = mountedPaths();

        expect(paths.filter(path => startsWithAny(path, ACCOUNT_AND_MULTI_USER_PREFIXES))).toEqual([]);
    });

    it('still mounts what the Learner studies with', () => {
        const paths = mountedPaths();

        expect(paths).toEqual(
            expect.arrayContaining(['/topics', '/flashcards', '/profile', '/onboarding', '/anki_settings', '/learner'])
        );
    });
});

import { describe, expect, it } from 'vitest';
import { launchConfigFor, NO_LAUNCH_CONFIG } from '../src/window/launch-config';

const base = { isMainFrame: true, apiBase: 'http://127.0.0.1:5000', token: 'sekret' };

describe('launch config handed to the preload', () => {
    it('gives the address and token to the app://dozu top frame', () => {
        expect(launchConfigFor({ ...base, frameUrl: 'app://dozu/en/home' })).toEqual({ apiBase: base.apiBase, launchToken: 'sekret' });
    });

    it('gives it to the dev UI origin only when one is configured', () => {
        const dev = 'http://localhost:3000';
        expect(launchConfigFor({ ...base, frameUrl: 'http://localhost:3000/en', devUiUrl: dev }).launchToken).toBe('sekret');
        expect(launchConfigFor({ ...base, frameUrl: 'http://localhost:3000/en' })).toEqual(NO_LAUNCH_CONFIG);
        expect(launchConfigFor({ ...base, frameUrl: 'http://localhost:30001/', devUiUrl: dev })).toEqual(NO_LAUNCH_CONFIG);
    });

    it('never gives it to a subframe, another site, the error page or an unknown sender', () => {
        expect(launchConfigFor({ ...base, isMainFrame: false, frameUrl: 'app://dozu/en' })).toEqual(NO_LAUNCH_CONFIG);
        expect(launchConfigFor({ ...base, frameUrl: 'https://evil.example/' })).toEqual(NO_LAUNCH_CONFIG);
        expect(launchConfigFor({ ...base, frameUrl: 'app://dozu.evil.example/' })).toEqual(NO_LAUNCH_CONFIG);
        expect(launchConfigFor({ ...base, frameUrl: 'data:text/html,<p>error</p>' })).toEqual(NO_LAUNCH_CONFIG);
        expect(launchConfigFor({ ...base, frameUrl: undefined })).toEqual(NO_LAUNCH_CONFIG);
    });

    it('gives nothing before the Local Service is up', () => {
        expect(launchConfigFor({ ...base, apiBase: '', frameUrl: 'app://dozu/en' })).toEqual(NO_LAUNCH_CONFIG);
        expect(launchConfigFor({ ...base, token: '', frameUrl: 'app://dozu/en' })).toEqual(NO_LAUNCH_CONFIG);
    });
});

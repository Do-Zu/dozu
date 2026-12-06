import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { platformFor } from '../src/platform';
import { LocaleStore } from '../src/settings/locale-store';

describe('platform layer', () => {
    const win = platformFor('win32');
    it('puts Windows data in an absolute per-user Dozu folder, Unicode intact', () => {
        const dir = win.resolveDataDir({ appDataPath: 'C:\\Users\\Nguyễn Văn Ánh\\AppData\\Roaming', homeDir: 'C:\\Users\\x' });
        expect(dir).toBe('C:\\Users\\Nguyễn Văn Ánh\\AppData\\Roaming\\Dozu');
        expect(path.win32.isAbsolute(dir)).toBe(true);
    });
    it('honours an absolute DOZU_DATA_DIR override and rejects a relative one', () => {
        expect(win.resolveDataDir({ appDataPath: 'C:\\a', homeDir: '', override: 'D:\\dữ liệu\\dozu' })).toBe('D:\\dữ liệu\\dozu');
        expect(() => win.resolveDataDir({ appDataPath: 'C:\\a', homeDir: '', override: 'relative\\dir' })).toThrow(/absolute/);
        expect(() => win.resolveDataDir({ appDataPath: 'C:\\a', homeDir: '', override: '\\rooted-no-drive' })).toThrow(/absolute/);
    });
    it('has posix variants behind the same interface', () => {
        expect(platformFor('linux').resolveDataDir({ appDataPath: '/home/u/.config', homeDir: '/home/u' })).toBe('/home/u/.config/Dozu');
        expect(platformFor('darwin').quitWhenAllWindowsClosed).toBe(false);
    });
});

describe('locale store', () => {
    const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-locale-'));
    it('defaults, persists across instances, ignores unknown locales', () => {
        const dir = tmp();
        const a = new LocaleStore(dir, ['en', 'vi'], 'en');
        expect(a.get()).toBe('en');
        expect(a.set('fr')).toBe(false);
        expect(a.set('vi')).toBe(true);
        expect(new LocaleStore(dir, ['en', 'vi'], 'en').get()).toBe('vi');
    });
    it('survives a corrupt settings file and keeps other keys', () => {
        const dir = tmp();
        fs.writeFileSync(path.join(dir, 'settings.json'), '{not json');
        const s = new LocaleStore(dir, ['en', 'vi'], 'en');
        expect(s.get()).toBe('en');
        fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ theme: 'dark', locale: 'vi' }));
        const s2 = new LocaleStore(dir, ['en', 'vi'], 'en');
        s2.set('en');
        expect(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'))).toEqual({ theme: 'dark', locale: 'en' });
    });
});

import fs from 'node:fs';
import path from 'node:path';

/** The Learner's UI language, stored in <dataDir>/settings.json. Read on every locale-less request. */
export class LocaleStore {
    private locale: string;
    private readonly file: string;

    constructor(
        dataDir: string,
        private readonly locales: readonly string[],
        private readonly defaultLocale: string,
    ) {
        this.file = path.join(dataDir, 'settings.json');
        this.locale = this.load();
    }

    get(): string {
        return this.locale;
    }

    /** Persists the choice. Unknown locales are ignored. Returns true if the value changed. */
    set(locale: string): boolean {
        if (!this.locales.includes(locale) || locale === this.locale) return false;
        this.locale = locale;
        this.save();
        return true;
    }

    private load(): string {
        try {
            const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as { locale?: unknown };
            if (typeof raw.locale === 'string' && this.locales.includes(raw.locale)) return raw.locale;
        } catch {
            // missing or unreadable settings fall back to the default
        }
        return this.defaultLocale;
    }

    private save() {
        let existing: Record<string, unknown> = {};
        try {
            existing = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        } catch {
            // start fresh
        }
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ ...existing, locale: this.locale }, null, 2), 'utf8');
        fs.renameSync(tmp, this.file); // atomic replace, so a crash never leaves half a file
    }
}

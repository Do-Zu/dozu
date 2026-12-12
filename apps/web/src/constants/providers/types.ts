/** How the Learner connects: an API key, the address of a local runner, or signing in (Desktop App only). */
export type ProviderAuthMode = 'api-key' | 'local' | 'sign-in';

/** How one Provider looks in Settings. One file per Provider in this folder, plus one line in `./index.ts`. */
export interface ProviderPreset {
    id: string;
    /** The kind the Local Service knows this Provider by (apps/api/src/ai/providers). */
    kind: string;
    /** Brand name: shown as is, not translated. */
    displayName: string;
    /** Pre-filled address for local runners. Others have a fixed address, so it is null. */
    defaultBaseUrl: string | null;
    authMode: ProviderAuthMode;
    /** Key inside the `providers` i18n namespace with a one-line hint about where to get the key or address. */
    docsHintKey: string;
    /** Key of something the Learner must read before connecting, shown as a warning. */
    warningKey?: string;
    /** Where the Learner sees what this connection has used, when the Provider has such a page. */
    manageUsageUrl?: string;
    /** For a Provider whose use the Learner must be told about: a notice after signing in and a label on the card. */
    planNotice?: { titleKey: string; bodyKey: string; badgeKey: string };
}

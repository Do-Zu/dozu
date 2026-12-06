export interface PlatformInputs {
    /** Per-user application data folder, e.g. %APPDATA% (Electron app.getPath('appData')). */
    appDataPath: string;
    homeDir: string;
    /** DOZU_DATA_DIR from the environment, if the developer set one. */
    override?: string;
}

/** Everything OS-specific lives behind this interface (ADR 0004). */
export interface PlatformLayer {
    readonly id: 'win32' | 'darwin' | 'linux';
    /** Absolute per-user folder that holds all Learner data. */
    resolveDataDir(input: PlatformInputs): string;
    /** Single-instance and shutdown details that differ per OS. */
    readonly quitWhenAllWindowsClosed: boolean;
}

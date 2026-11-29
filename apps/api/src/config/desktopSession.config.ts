const readLoopbackOrigin = (value: string | undefined): string => {
    const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value ?? '');
    if (!match || Number(match[1]) > 65535 || Number(match[1]) === 80
        || value !== `http://127.0.0.1:${match[1]}`) {
        throw new Error('Desktop session requires a canonical DOZU_DESKTOP_UI_ORIGIN');
    }
    return value;
};

export const readDesktopSessionConfig = () => {
    const capability = process.env.DOZU_DESKTOP_BOOTSTRAP_TOKEN;
    if (!capability || capability.length !== 43 || !/^[A-Za-z0-9_-]+$/.test(capability)) {
        throw new Error('Desktop session requires a 32-byte base64url bootstrap token');
    }
    return {
        uiOrigin: readLoopbackOrigin(process.env.DOZU_DESKTOP_UI_ORIGIN),
        capability,
    };
};

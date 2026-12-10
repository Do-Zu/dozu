import { isAllowedNavigation } from './navigation';

export interface LaunchConfig {
    apiBase: string;
    launchToken: string;
}

export const NO_LAUNCH_CONFIG: LaunchConfig = { apiBase: '', launchToken: '' };

/**
 * What the preload may learn about the Local Service. The launch token is handed to the Dozu UI (the app://dozu
 * pages, or the dev UI) in the top frame only, over IPC: not on the renderer's command line (visible to every local
 * process) and not to an embedded iframe, the error screen or anything the Learner navigated to.
 */
export function launchConfigFor(args: {
    frameUrl: string | undefined;
    isMainFrame: boolean;
    devUiUrl?: string;
    apiBase: string;
    token: string;
}): LaunchConfig {
    if (!args.isMainFrame || !args.frameUrl || !args.apiBase || !args.token) return NO_LAUNCH_CONFIG;
    if (!isAllowedNavigation(args.frameUrl, args.devUiUrl)) return NO_LAUNCH_CONFIG;
    return { apiBase: args.apiBase, launchToken: args.token };
}

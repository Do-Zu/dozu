import { chatgptSignIn } from './chatgpt';
import { copilotSignIn } from './copilot';
import type { SignInProvider } from './types';

export * from './types';

/** Every sign-in the Desktop App offers. One line per Provider. */
export const SIGN_IN_PROVIDERS: readonly SignInProvider[] = [chatgptSignIn, copilotSignIn].filter(
    (provider): provider is SignInProvider => provider !== null,
);

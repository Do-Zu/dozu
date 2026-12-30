import { act, createElement, type FC, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';

/**
 * Runs a game's context provider, with its effects and state updates, in the node test environment.
 * The probe renders nothing, so React only needs a container it can attach listeners to.
 */
export function mountContext<T>(
    provider: (props: { topicId: string; children: ReactNode }) => ReactNode,
    useValue: () => T,
    topicId: string,
) {
    const addEventListener = () => undefined;
    const document = { nodeType: 9, addEventListener, activeElement: null };
    vi.stubGlobal('window', { document, ['HTMLIFrameElement']: class {} });
    vi.stubGlobal('document', document);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

    let value!: T;
    const Probe = () => {
        value = useValue();
        return null;
    };

    // react-dom itself, not Testing Library: the effects only run when mounting is inside act
    // eslint-disable-next-line testing-library/no-unnecessary-act
    act(() => {
        const container = { nodeType: 1, tagName: 'DIV', ownerDocument: document, addEventListener };
        createRoot(container as unknown as Element).render(
            createElement(provider as FC<{ topicId: string }>, { topicId }, createElement(Probe)),
        );
    });

    return {
        get current() {
            return value;
        },
    };
}

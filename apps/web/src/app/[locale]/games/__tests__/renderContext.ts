import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';

/**
 * Runs a game's context provider, with its effects and state updates, in the node test environment.
 * The probe renders nothing, so React only needs a container it can attach listeners to.
 */
export function renderContext<T>(Provider: (props: any) => ReactNode, useValue: () => T, topicId: string) {
    const document = { nodeType: 9, addEventListener() {}, activeElement: null };
    vi.stubGlobal('window', { document, HTMLIFrameElement: class {} });
    vi.stubGlobal('document', document);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

    let value!: T;
    const Probe = () => {
        value = useValue();
        return null;
    };

    let root!: Root;
    act(() => {
        const container = { nodeType: 1, tagName: 'DIV', ownerDocument: document, addEventListener() {} };
        root = createRoot(container as unknown as Element);
        root.render(createElement(Provider, { topicId }, createElement(Probe)));
    });

    return {
        get current() {
            return value;
        },
        unmount: () => act(() => root.unmount()),
    };
}

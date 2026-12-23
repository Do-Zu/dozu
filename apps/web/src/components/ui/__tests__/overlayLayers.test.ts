import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// Radix keeps its stack of open layers in the module, so two copies of these packages are two stacks that do not
// know of each other: Escape in a list closes the panel behind it, and the page stays unclickable.
const SHARED = ['@radix-ui/react-dismissable-layer', '@radix-ui/react-focus-scope', '@radix-ui/react-focus-guards'];

/** The files each shared package resolves to, following the chain of packages an overlay is built from. */
const layersOf = (chain: string[]) => {
    const from = chain.reduce((parent, name) => createRequire(parent).resolve(name), import.meta.url);
    return SHARED.map((name) => createRequire(from).resolve(name));
};

describe('the overlays that open over the side sheets', () => {
    const sheet = layersOf(['@radix-ui/react-dialog']);

    it.each([
        ['the model list', ['@radix-ui/react-select']],
        ['a confirm', ['@radix-ui/react-alert-dialog', '@radix-ui/react-dialog']],
        ['a menu', ['@radix-ui/react-dropdown-menu', '@radix-ui/react-menu']],
    ])('share the layer stack with %s', (_name, chain) => {
        expect(layersOf(chain)).toEqual(sheet);
    });
});

import { describe, expect, it } from 'vitest';

import { cn } from '@/lib/utils';

describe('cn', () => {
    it.each(['text-2xs', 'text-sm-compact', 'text-md'])('keeps %s next to a text colour', (size) => {
        expect(cn(size, 'text-muted-foreground')).toBe(`${size} text-muted-foreground`);
    });

    it('lets a later font size replace a custom one', () => {
        expect(cn('text-sm-compact', 'text-lg')).toBe('text-lg');
        expect(cn('text-sm', 'text-sm-compact')).toBe('text-sm-compact');
    });

    it('treats the new colour names as colours', () => {
        expect(cn('text-muted-foreground', 'text-subtle-foreground')).toBe('text-subtle-foreground');
        expect(cn('text-md', 'text-success-text')).toBe('text-md text-success-text');
    });
});

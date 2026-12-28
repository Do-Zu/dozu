import type { ItemColor } from './types';

/**
 * The learner's four colours. The first is the default and follows the theme, as text must. The other three are the
 * same in both themes, picked so that each is at least 3.5:1 against the light page and the dark page.
 */
export const ITEM_COLOR_VALUE: Record<ItemColor, string> = {
    ink: 'hsl(var(--foreground))',
    blue: '#2F7BF2',
    amber: '#B7791F',
    green: '#1A9A4B',
};

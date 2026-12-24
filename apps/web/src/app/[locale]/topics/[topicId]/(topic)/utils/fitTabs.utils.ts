/** How much each tab shows, from the most to the least. */
export const TAB_FITS = ['full', 'names', 'active', 'icons'] as const;

export type TabFit = (typeof TAB_FITS)[number];

interface FittingBar {
    dataset: DOMStringMap;
    scrollWidth: number;
    clientWidth: number;
}

/**
 * Sets `data-fit` to the fullest way the tabs fit their bar. Measured rather than fixed widths, since names
 * differ in length between languages. Reading scrollWidth lays the bar out again after each try.
 */
export function fitTabs(bar: FittingBar): TabFit {
    const fits = (fit: TabFit) => {
        bar.dataset.fit = fit;
        return bar.scrollWidth <= bar.clientWidth;
    };
    // when not even icons fit, the last one tried stays: icons
    return TAB_FITS.find(fits) ?? 'icons';
}

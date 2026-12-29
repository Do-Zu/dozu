/** Sizes as the voice screens show them. A download and a disk are counted in thousands, memory as Windows counts it. */
export const megabytes = (bytes: number): string => `${Math.round(bytes / 1e6)} MB`;

export function diskSize(bytes: number, locale: string): string {
    if (bytes < 1e9) return megabytes(bytes);
    const gb = bytes / 1e9;
    return `${gb.toLocaleString(locale, { maximumFractionDigits: gb < 10 ? 1 : 0 })} GB`;
}

export const memorySize = (bytes: number, locale: string): string =>
    `${(bytes / 2 ** 30).toLocaleString(locale, { maximumFractionDigits: bytes < 10 * 2 ** 30 ? 1 : 0 })} GB`;

/** "About 3 GB": the measured figure is a round one in thousands. */
export const roundGigabytes = (bytes: number): string => `${Math.round(bytes / 1e9)} GB`;

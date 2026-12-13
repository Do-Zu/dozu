// YouTube refuses to play an embed that arrives without a Referer ("Error 153"), and Chromium sends none
// from a page at app://dozu. YouTube asks apps to identify themselves with their app id as an https Referer.

export const YOUTUBE_EMBED_URLS = ['https://www.youtube.com/embed/*'];
export const APP_REFERER = 'https://io.github.do-zu.dozu/';

export function withAppReferer(headers: Record<string, string>): Record<string, string> {
    if (Object.keys(headers).some((name) => name.toLowerCase() === 'referer')) return headers;
    return { ...headers, Referer: APP_REFERER };
}

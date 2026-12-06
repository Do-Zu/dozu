'use client';
// PROTOTYPE shim. In the static export every dynamic segment is prerendered with the
// placeholder "_", so Next's own useParams() returns "_". The real value is in the URL.
import { useParams as nextUseParams, usePathname } from 'next/navigation';

const PATTERNS: RegExp[] = [
    /^\/[^/]+\/quiz\/(?<topicId>[^/]+)\/history\/(?<quizResultId>[^/]+)/,
    /^\/[^/]+\/quiz\/(?<topicId>[^/]+)\/result\/(?<quizResultId>[^/]+)/,
    /^\/[^/]+\/quiz\/(?<topicId>(?!local)[^/]+)/,
    /^\/[^/]+\/topics\/(?<topicId>[^/]+)/,
    /^\/[^/]+\/mindmap\/nodes\/(?<id>[^/]+)/,
    /^\/[^/]+\/mindmap\/view\/(?<topicId>[^/]+)/,
    /^\/[^/]+\/mindmap\/(?<topicId>(?!nodes|view)[^/]+)/,
    /^\/[^/]+\/feynman\/(?<topicId>[^/]+)/,
    /^\/[^/]+\/question\/edit\/(?<topicId>[^/]+)/,
    /^\/[^/]+\/class-based\/(?<id>[^/]+)/,
    /^\/[^/]+\/teacher\/class-based\/(?<id>[^/]+)/,
];

export function useParams<T extends Record<string, string | string[]> = Record<string, string>>(): T {
    const fromNext = nextUseParams() as Record<string, string | string[]>;
    // usePathname() is reactive and already reflects a client-side navigation target;
    // window.location is only updated after commit, so it is stale during that render.
    const path = usePathname() || '';
    for (const re of PATTERNS) {
        const m = re.exec(path);
        if (m?.groups) {
            const merged = { ...fromNext };
            for (const [k, v] of Object.entries(m.groups)) if (v !== undefined) merged[k] = decodeURIComponent(v);
            return merged as T;
        }
    }
    return fromNext as T;
}

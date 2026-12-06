'use client';
// Desktop build only. In the static export every dynamic segment is prerendered with the
// placeholder "_", so Next's useParams() returns "_". The real value is in the URL (ADR 0009).
import { useParams as nextUseParams, usePathname } from 'next/navigation';

// [pattern, names of the captured groups]
const PATTERNS: [RegExp, string[]][] = [
    [/^\/[^/]+\/quiz\/([^/]+)\/history\/([^/]+)/, ['topicId', 'quizResultId']],
    [/^\/[^/]+\/quiz\/([^/]+)\/result\/([^/]+)/, ['topicId', 'quizResultId']],
    [/^\/[^/]+\/quiz\/((?!local)[^/]+)/, ['topicId']],
    [/^\/[^/]+\/topics\/([^/]+)/, ['topicId']],
    [/^\/[^/]+\/mindmap\/nodes\/([^/]+)/, ['id']],
    [/^\/[^/]+\/mindmap\/view\/([^/]+)/, ['topicId']],
    [/^\/[^/]+\/mindmap\/((?!nodes|view)[^/]+)/, ['topicId']],
    [/^\/[^/]+\/feynman\/([^/]+)/, ['topicId']],
    [/^\/[^/]+\/question\/edit\/([^/]+)/, ['topicId']],
];

export function useParams<T extends Record<string, string | string[]> = Record<string, string>>(): T {
    const fromNext = nextUseParams() as Record<string, string | string[]>;
    // usePathname() is reactive and already reflects a client-side navigation target
    const path = usePathname() || '';
    for (const [re, names] of PATTERNS) {
        const m = re.exec(path);
        if (m) {
            const merged = { ...fromNext };
            names.forEach((name, i) => {
                if (m[i + 1] !== undefined) merged[name] = decodeURIComponent(m[i + 1]);
            });
            return merged as T;
        }
    }
    return fromNext as T;
}

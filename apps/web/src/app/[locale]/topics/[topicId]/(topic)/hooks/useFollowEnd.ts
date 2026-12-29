import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { isNearEnd } from '../utils/followEnd.utils';

/**
 * Keeps the end of a scrolling area in view while its content grows (an answer streaming in), but only for a reader who is
 * at the end: someone who has scrolled up is left where they are. `follow` puts the reader back at the end (they just sent
 * something) and `showStart` shows the start (feedback has just arrived at the top).
 */
export function useFollowEnd(region: RefObject<HTMLElement | null>, content: RefObject<HTMLElement | null>) {
    const atEnd = useRef(true);

    const toEnd = useCallback(() => {
        const el = region.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [region]);

    useEffect(() => {
        const el = region.current;
        const inner = content.current;
        if (!el) return;
        const onScroll = () => {
            atEnd.current = isNearEnd(el);
        };
        el.addEventListener('scroll', onScroll, { passive: true });
        toEnd();
        let observer: ResizeObserver | undefined;
        if (inner && typeof ResizeObserver !== 'undefined') {
            observer = new ResizeObserver(() => {
                if (atEnd.current) toEnd();
            });
            observer.observe(inner);
        }
        return () => {
            el.removeEventListener('scroll', onScroll);
            observer?.disconnect();
        };
    }, [region, content, toEnd]);

    const follow = useCallback(() => {
        atEnd.current = true;
        toEnd();
    }, [toEnd]);

    const showStart = useCallback(() => {
        const el = region.current;
        if (!el) return;
        atEnd.current = false;
        el.scrollTop = 0;
    }, [region]);

    return { follow, showStart };
}
